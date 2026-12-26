'use strict';
/*
 * Jarvis — main process.
 *
 * Stores (both in Electron userData, so app updates never erase them):
 *   config.json — provider choice, voice choice, permission toggles, and
 *                 API keys encrypted with safeStorage (DPAPI on Windows).
 *                 Keys are NEVER written to the project folder or the zip,
 *                 never logged, and never sent to the renderer.
 *   memory.json — conversation history + saved facts + a dated daily
 *                 log of what was talked about / learned.
 *
 * Screenshot verification hook (development only): when the env vars
 * JARVIS_CAPTURE_DIR and JARVIS_SCENARIO are set, the app opens windowed,
 * runs one scenario (idle | settings | clock | answer | cards |
 * weather | camera) and saves a PNG.
 */
const { app, BrowserWindow, ipcMain, shell, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const providers = require('./providers');
const control = require('./control');

// electron-updater powers the in-app Upgrade button. Guarded so the app
// (and the headless screenshot runs) still works where the package is not
// installed; in the packaged build it is always present.
let autoUpdater = null;
try {
  autoUpdater = require('electron-updater').autoUpdater;
} catch (e) {
  autoUpdater = null;
}

const CAPTURE_DIR = process.env.JARVIS_CAPTURE_DIR || '';
const SCENARIO = process.env.JARVIS_SCENARIO || '';

let win = null;

// ------------------------------------------------------------ stores ----
function userFile(name) {
  return path.join(app.getPath('userData'), name);
}

function readJson(file, fallback) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch (e) {
    return fallback;
  }
}

function writeJson(file, obj) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(obj, null, 2), 'utf8');
  } catch (e) {
    console.error('Jarvis: failed to write ' + file + ': ' + e.message);
  }
}

const DEFAULT_CONFIG = {
  provider: 'gemini',
  keys: {}, // provider -> { enc: base64 } or { plain: base64 } fallback
  voice: { name: '', rate: 0.98, pitch: 1.0 },
  // v2.1: Dodava's direct instruction — "I give him permission for
  // everything." All three toggles start ON (still switchable in Settings).
  perms: { control: true, camera: true, apps: true },
  city: 'Tampa',
  permsMigratedV21: true
};

let permMigrationDone = false;
function loadConfig() {
  const cfg = readJson(userFile('config.json'), null);
  if (!cfg) return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  const out = {
    provider: cfg.provider || 'gemini',
    keys: cfg.keys && typeof cfg.keys === 'object' ? cfg.keys : {},
    voice: Object.assign({}, DEFAULT_CONFIG.voice, cfg.voice || {}),
    perms: Object.assign({}, DEFAULT_CONFIG.perms, cfg.perms || {}),
    city: typeof cfg.city === 'string' && cfg.city.trim() ? cfg.city : 'Tampa',
    permsMigratedV21: !!cfg.permsMigratedV21
  };
  // One-time v2.1 migration: configs saved by v2.0 stored the permissions
  // OFF. His instruction for v2.1 is that they start ON, so flip them once;
  // after that, whatever he sets in Settings is what persists.
  if (!out.permsMigratedV21) {
    out.perms = { control: true, camera: true, apps: true };
    out.permsMigratedV21 = true;
    if (!permMigrationDone) {
      permMigrationDone = true;
      writeJson(userFile('config.json'), out);
    }
  }
  return out;
}

function saveConfig(cfg) {
  writeJson(userFile('config.json'), cfg);
}

function encryptKey(plain) {
  if (safeStorage && safeStorage.isEncryptionAvailable()) {
    return { enc: safeStorage.encryptString(plain).toString('base64') };
  }
  // Fallback only when OS encryption is unavailable (never on normal
  // Windows installs): base64 so the key is at least not plain-readable.
  return { plain: Buffer.from(plain, 'utf8').toString('base64') };
}

function decryptKey(entry) {
  if (!entry) return '';
  try {
    if (entry.enc) return safeStorage.decryptString(Buffer.from(entry.enc, 'base64'));
    if (entry.plain) return Buffer.from(entry.plain, 'base64').toString('utf8');
  } catch (e) {
    console.error('Jarvis: could not decrypt a stored key.');
  }
  return '';
}

function loadMemory() {
  const mem = readJson(userFile('memory.json'), null);
  return {
    facts: mem && Array.isArray(mem.facts) ? mem.facts.slice(0, 200) : [],
    history: mem && Array.isArray(mem.history) ? mem.history.slice(-60) : [],
    log: mem && Array.isArray(mem.log) ? mem.log.slice(-120) : []
  };
}

function saveMemory(mem) {
  writeJson(userFile('memory.json'), {
    facts: (mem.facts || []).slice(0, 200),
    history: (mem.history || []).slice(-60),
    log: (mem.log || []).slice(-120)
  });
}

function publicState() {
  const cfg = loadConfig();
  const mem = loadMemory();
  return {
    provider: cfg.provider,
    version: app.getVersion(),
    city: cfg.city,
    hasKey: {
      gemini: !!decryptKey(cfg.keys.gemini),
      openai: !!decryptKey(cfg.keys.openai),
      anthropic: !!decryptKey(cfg.keys.anthropic)
    },
    voice: cfg.voice,
    perms: cfg.perms,
    memory: { facts: mem.facts.length, history: mem.history.length, log: mem.log.length }
  };
}

// A compact "what I know about Dodava" profile, rebuilt from memory on
// every call and included in the system prompt for every provider.
function systemPromptWithMemory() {
  const mem = loadMemory();
  let s = providers.SYSTEM_PROMPT;
  const sections = [];
  if (mem.facts.length) {
    sections.push('Facts and preferences you remember:\n' +
      mem.facts.map(f => '- ' + f).join('\n'));
  }
  if (mem.log.length) {
    sections.push('Recent days — what you and he talked about / learned:\n' +
      mem.log.slice(-4).map(e => '- ' + e.date + ': ' + e.summary).join('\n'));
  }
  if (sections.length) {
    s += '\n\nWhat you know about the user (from your memory — use it ' +
      'naturally, do not recite it back as a list):\n' + sections.join('\n\n');
  }
  return s;
}

// ---------------------------------------------------------- learning ---
// After each turn, pull durable facts/preferences out of what the user
// said and keep a dated daily-log summary, so Jarvis learns every day.
function cleanFactText(s) {
  return String(s || '').trim().replace(/\s+/g, ' ').replace(/[.!\s]+$/, '');
}

function extractFacts(text) {
  const t = String(text || '');
  const out = [];
  let m;
  if ((m = t.match(/\bmy name is\s+([A-Za-z][A-Za-z' -]{0,40})/i))) {
    out.push('His name is ' + cleanFactText(m[1]) + '.');
  }
  if ((m = t.match(/\bi (?:really )?(?:like|love|enjoy)\s+([^.!?]{2,60})/i))) {
    out.push('He likes ' + cleanFactText(m[1]) + '.');
  }
  if ((m = t.match(/\bmy favou?rite\s+([A-Za-z ]{2,30})\s+is\s+([^.!?]{2,40})/i))) {
    out.push('His favorite ' + cleanFactText(m[1]) + ' is ' + cleanFactText(m[2]) + '.');
  }
  if ((m = t.match(/\bi (?:go to|attend)\s+([A-Za-z][A-Za-z' .-]{2,50})/i))) {
    out.push('He goes to ' + cleanFactText(m[1]) + '.');
  }
  if ((m = t.match(/\bi live in\s+([A-Za-z][A-Za-z' .-]{2,40})/i))) {
    out.push('He lives in ' + cleanFactText(m[1]) + '.');
  }
  if ((m = t.match(/\bi(?:'m| am) working on\s+([^.!?]{2,60})/i))) {
    out.push('He is working on ' + cleanFactText(m[1]) + '.');
  }
  if ((m = t.match(/\bi(?:'m| am) building\s+([^.!?]{2,60})/i))) {
    out.push('He is building ' + cleanFactText(m[1]) + '.');
  }
  return out;
}

function addFactsDeduped(mem, facts) {
  let changed = false;
  for (const f of facts) {
    if (f && !mem.facts.some(x => x.toLowerCase() === f.toLowerCase())) {
      mem.facts.push(f);
      changed = true;
    }
  }
  return changed;
}

function appendDailyLog(mem, summary) {
  const today = new Date().toISOString().slice(0, 10);
  const last = mem.log[mem.log.length - 1];
  if (last && last.date === today && last.summary === summary) return false;
  mem.log.push({ date: today, summary: summary });
  return true;
}

// Facts only (used even when no AI key is set, so learning never waits).
function learnFactsOnly(userText) {
  const facts = extractFacts(userText);
  if (!facts.length) return;
  const mem = loadMemory();
  if (addFactsDeduped(mem, facts)) saveMemory(mem);
}

// Facts + the daily log entry for a completed conversation turn.
function learnFromTurn(userText, replyText) {
  const mem = loadMemory();
  let changed = addFactsDeduped(mem, extractFacts(userText));
  const summary = 'Talked about "' + String(userText || '').slice(0, 70) +
    '" — answered: "' + String(replyText || '').slice(0, 70) + '"';
  if (appendDailyLog(mem, summary)) changed = true;
  if (changed) saveMemory(mem);
}

// ------------------------------------------------------------- tools ----
function notifyAction(label) {
  if (win && !win.isDestroyed()) win.webContents.send('jarvis:action', label);
}

// Tell the renderer Jarvis is working the PC: the emblem docks into the
// mini corner mode until the turn's reply has been spoken.
function notifyMini(on) {
  if (win && !win.isDestroyed()) win.webContents.send('jarvis:mini', !!on);
}

async function executeTool(name, args, cfg) {
  const perms = cfg.perms;
  const deny = tool => ({ result: 'The user has not enabled permission for ' + tool + '. Tell him it can be turned on in Settings.' });
  switch (name) {
    case 'get_time': {
      const now = new Date();
      return {
        result: 'It is ' + now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) +
          ' on ' + now.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) + '.'
      };
    }
    case 'remember_fact': {
      const fact = String(args.fact || '').trim();
      if (!fact) return { result: 'Nothing was given to remember.' };
      const mem = loadMemory();
      if (!mem.facts.some(f => f.toLowerCase() === fact.toLowerCase())) {
        mem.facts.push(fact);
        saveMemory(mem);
      }
      return { result: 'Saved to memory: ' + fact };
    }
    case 'open_app': {
      if (!perms.apps) return deny('opening apps');
      notifyMini(true);
      notifyAction('Opening ' + String(args.app || 'app') + '…');
      const r = await control.openApp(args.app);
      return { result: r.result };
    }
    case 'open_url': {
      if (!perms.apps) return deny('opening apps');
      notifyMini(true);
      notifyAction('Opening web page…');
      const r = await control.openUrl(args.url);
      return { result: r.result };
    }
    case 'type_text': {
      if (!perms.control) return deny('mouse & keyboard control');
      notifyMini(true);
      notifyAction('Typing…');
      const r = await control.typeText(args.text);
      return { result: r.result };
    }
    case 'press_key': {
      if (!perms.control) return deny('mouse & keyboard control');
      notifyMini(true);
      notifyAction('Pressing keys…');
      const r = await control.pressKey(args.keys);
      return { result: r.result };
    }
    case 'mouse_move': {
      if (!perms.control) return deny('mouse & keyboard control');
      notifyMini(true);
      notifyAction('Moving mouse…');
      const r = await control.mouseMove(args.x, args.y);
      return { result: r.result };
    }
    case 'mouse_click': {
      if (!perms.control) return deny('mouse & keyboard control');
      notifyMini(true);
      notifyAction('Clicking…');
      const r = await control.mouseClick(args.x, args.y, args.button);
      return { result: r.result };
    }
    case 'request_camera': {
      if (!perms.camera) return deny('the camera');
      return { needCamera: true, cameraQuestion: String(args.question || 'Describe what you see.') };
    }
    default:
      return { result: 'Unknown tool: ' + name };
  }
}

// --------------------------------------------------------------- IPC ----
ipcMain.handle('jarvis:get-state', () => publicState());

ipcMain.handle('jarvis:set-provider', (_e, provider) => {
  if (!providers.PROVIDERS[provider]) return publicState();
  const cfg = loadConfig();
  cfg.provider = provider;
  saveConfig(cfg);
  return publicState();
});

ipcMain.handle('jarvis:save-key', (_e, provider, key) => {
  if (!providers.PROVIDERS[provider]) return { ok: false, message: 'Unknown provider.' };
  const cfg = loadConfig();
  const k = String(key || '').trim();
  if (k) cfg.keys[provider] = encryptKey(k);
  else delete cfg.keys[provider];
  saveConfig(cfg);
  return { ok: true, state: publicState() };
});

ipcMain.handle('jarvis:open-key-page', (_e, provider) => {
  const meta = providers.PROVIDERS[provider];
  if (meta) shell.openExternal(meta.keyPage);
  return { ok: !!meta };
});

ipcMain.handle('jarvis:test-connection', async (_e, provider) => {
  const cfg = loadConfig();
  const key = decryptKey(cfg.keys[provider]);
  return providers.testConnection(provider, key);
});

ipcMain.handle('jarvis:save-voice', (_e, voice) => {
  const cfg = loadConfig();
  cfg.voice = {
    name: String((voice && voice.name) || ''),
    rate: Math.min(1.5, Math.max(0.6, Number(voice && voice.rate) || 0.98)),
    pitch: Math.min(1.4, Math.max(0.5, Number(voice && voice.pitch) || 1.0))
  };
  saveConfig(cfg);
  return publicState();
});

ipcMain.handle('jarvis:set-city', (_e, city) => {
  const cfg = loadConfig();
  cfg.city = String(city || '').trim() || 'Tampa';
  saveConfig(cfg);
  return publicState();
});

// Direct "open X" from a chat message — no AI key needed. Known site
// names go to the browser; anything else is tried as a PC app.
const KNOWN_SITES = {
  youtube: 'https://youtube.com',
  google: 'https://google.com',
  gmail: 'https://mail.google.com',
  github: 'https://github.com',
  twitch: 'https://twitch.tv',
  roblox: 'https://roblox.com',
  spotify: 'https://open.spotify.com',
  netflix: 'https://netflix.com',
  facebook: 'https://facebook.com',
  instagram: 'https://instagram.com',
  tiktok: 'https://tiktok.com',
  reddit: 'https://reddit.com',
  amazon: 'https://amazon.com',
  wikipedia: 'https://wikipedia.org'
};

ipcMain.handle('jarvis:open', async (_e, target) => {
  const cfg = loadConfig();
  const t = String(target || '').trim();
  if (!t) return { result: 'Nothing to open, sir.' };
  if (!cfg.perms.apps) {
    return { result: 'Opening apps is turned off — you can turn it on in Settings, sir.' };
  }
  notifyMini(true);
  notifyAction('Opening ' + t + '…');
  const key = t.toLowerCase().replace(/[.!\s]+$/, '');
  if (KNOWN_SITES[key]) {
    const r = await control.openUrl(KNOWN_SITES[key]);
    return { result: r.result };
  }
  if (/^https?:\/\//i.test(t) || /^[\w-]+(\.[\w-]+)+/.test(t)) {
    const url = /^https?:\/\//i.test(t) ? t : 'https://' + t;
    const r = await control.openUrl(url);
    return { result: r.result };
  }
  const r = await control.openApp(t);
  return { result: r.result };
});

ipcMain.handle('jarvis:save-perms', (_e, perms) => {
  const cfg = loadConfig();
  cfg.perms = {
    control: !!(perms && perms.control),
    camera: !!(perms && perms.camera),
    apps: !!(perms && perms.apps)
  };
  saveConfig(cfg);
  return publicState();
});

ipcMain.handle('jarvis:get-memory', () => {
  const mem = loadMemory();
  return { facts: mem.facts, historyCount: mem.history.length };
});

ipcMain.handle('jarvis:add-fact', (_e, fact) => {
  const f = String(fact || '').trim();
  if (f) {
    const mem = loadMemory();
    let changed = addFactsDeduped(mem, [f]);
    if (appendDailyLog(mem, 'Learned a new fact: ' + f)) changed = true;
    if (changed) saveMemory(mem);
  }
  return publicState();
});

ipcMain.handle('jarvis:clear-memory', () => {
  saveMemory({ facts: [], history: [], log: [] });
  return publicState();
});

ipcMain.handle('jarvis:chat', async (_e, userText) => {
  const cfg = loadConfig();
  // Learning runs even without a key: facts he states are always saved.
  learnFactsOnly(String(userText || ''));
  const key = decryptKey(cfg.keys[cfg.provider]);
  if (!key) return { noKey: true };
  const history = loadMemory().history.slice(-20);
  const tools = providers.toolsForPerms(cfg.perms);
  const result = await providers.runChat({
    provider: cfg.provider,
    key: key,
    system: systemPromptWithMemory(),
    history: history,
    userText: String(userText || ''),
    executeTool: (name, args) => executeTool(name, args, cfg)
  });
  if (result.needCamera) {
    return { needCamera: true, cameraQuestion: result.cameraQuestion, pendingUserText: String(userText || '') };
  }
  learnFromTurn(String(userText || ''), result.text);
  const mem = loadMemory();
  mem.history.push({ role: 'user', text: String(userText || ''), ts: Date.now() });
  mem.history.push({ role: 'assistant', text: result.text, ts: Date.now() });
  saveMemory(mem);
  return { text: result.text };
});

ipcMain.handle('jarvis:vision', async (_e, imageBase64, question, userText) => {
  const cfg = loadConfig();
  const key = decryptKey(cfg.keys[cfg.provider]);
  if (!key) return { noKey: true };
  const result = await providers.runVision({
    provider: cfg.provider,
    key: key,
    imageBase64: String(imageBase64 || ''),
    question: String(question || 'Describe what you see.')
  });
  if (userText) learnFromTurn(String(userText), result.text);
  const mem = loadMemory();
  if (userText) mem.history.push({ role: 'user', text: String(userText), ts: Date.now() });
  mem.history.push({ role: 'assistant', text: result.text, ts: Date.now() });
  saveMemory(mem);
  return { text: result.text };
});

// ------------------------------------------------------------ updater --
// The Upgrade button: check GitHub releases (dodavagame-bot/jarvis) for a
// newer version; download it and install with quitAndInstall. Also one
// silent auto-check shortly after startup so the button lights up when
// an update is waiting.
let manualUpdateCheck = false;
let pendingUpdateInfo = null;

function sendUpdateStatus(st) {
  if (win && !win.isDestroyed()) win.webContents.send('jarvis:update-status', st);
}

function setupUpdater() {
  if (!autoUpdater || CAPTURE_DIR) return;
  try {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('update-available', info => {
      pendingUpdateInfo = info || null;
      sendUpdateStatus({ phase: 'available', version: info && info.version });
    });
    autoUpdater.on('update-not-available', () => {
      if (manualUpdateCheck) {
        manualUpdateCheck = false;
        sendUpdateStatus({ phase: 'none' });
      }
    });
    autoUpdater.on('download-progress', p => {
      sendUpdateStatus({ phase: 'downloading', percent: p && p.percent });
    });
    autoUpdater.on('update-downloaded', () => {
      sendUpdateStatus({ phase: 'downloaded' });
      setTimeout(() => {
        try { autoUpdater.quitAndInstall(); } catch (e) { /* ignore */ }
      }, 1600);
    });
    autoUpdater.on('error', err => {
      manualUpdateCheck = false;
      sendUpdateStatus({ phase: 'error', message: String((err && err.message) || err) });
    });
  } catch (e) {
    console.error('Jarvis: updater setup failed: ' + e.message);
  }
}

ipcMain.handle('jarvis:upgrade', async () => {
  if (!autoUpdater) return { ok: false };
  try {
    if (pendingUpdateInfo) {
      sendUpdateStatus({ phase: 'downloading', percent: 0 });
      await autoUpdater.downloadUpdate();
      return { ok: true };
    }
    manualUpdateCheck = true;
    sendUpdateStatus({ phase: 'checking' });
    await autoUpdater.checkForUpdates();
    return { ok: true };
  } catch (e) {
    manualUpdateCheck = false;
    sendUpdateStatus({ phase: 'error', message: String((e && e.message) || e) });
    return { ok: false };
  }
});

// Camera mode from the renderer: the Scan / Close buttons must stay
// clickable, so the window must NOT be click-through while the feed is
// up — but it stays on top. (Leaving camera mode also exits mini mode,
// which restores the normal window state.)
ipcMain.on('jarvis:set-camera-mode', (_e, on) => {
  if (!win || win.isDestroyed()) return;
  try {
    if (on) {
      win.setIgnoreMouseEvents(false);
      win.setAlwaysOnTop(true, 'screen-saver');
    }
  } catch (e) { /* older platforms */ }
});

// Mini mode from the renderer: click-through + stay on top while docked.
ipcMain.on('jarvis:set-mini', (_e, on) => {
  if (!win || win.isDestroyed()) return;
  try {
    win.setIgnoreMouseEvents(!!on, { forward: true });
    if (on) win.setAlwaysOnTop(true, 'screen-saver');
    else win.setAlwaysOnTop(false);
  } catch (e) { /* older platforms */ }
});

// ------------------------------------------------------------ window ----
function createWindow() {
  const capture = !!CAPTURE_DIR;
  const iconShot = capture && SCENARIO === 'icon';
  win = new BrowserWindow({
    fullscreen: !capture,
    width: capture ? (iconShot ? 512 : 1280) : undefined,
    height: capture ? (iconShot ? 512 : 800) : undefined,
    frame: false,
    autoHideMenuBar: true,
    // Transparent so mini (working) mode can show the desktop everywhere
    // except the docked mini emblem; the page itself paints pure black
    // in normal mode.
    transparent: true,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  if (iconShot) {
    win.loadFile(path.join(__dirname, 'index.html'), { query: { icon: '1', state: 'idle' } });
  } else {
    win.loadFile(path.join(__dirname, 'index.html'));
  }
  win.once('ready-to-show', () => win.show());

  if (!capture) {
    setupUpdater();
    // One silent auto-check so the Upgrade button lights up on its own
    // when a newer version is waiting.
    setTimeout(() => {
      if (autoUpdater) {
        try {
          const p = autoUpdater.checkForUpdates();
          if (p && p.catch) p.catch(() => { /* offline etc. — stay silent */ });
        } catch (e) { /* not packaged / offline — stay silent */ }
      }
    }, 7000);
  }

  if (capture) {
    win.webContents.on('console-message', (_e, level, message) => {
      console.log('[renderer console ' + level + '] ' + message);
    });
    win.webContents.once('did-finish-load', () => {
      setTimeout(() => runCaptureScenario(), 1400);
    });
  }

  // Esc leaves full screen (second Esc quits); F11 toggles full screen.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen());
      event.preventDefault();
    } else if (input.key === 'Escape') {
      if (win.isFullScreen()) win.setFullScreen(false);
      else app.quit();
      event.preventDefault();
    }
  });

  win.on('closed', () => { win = null; });
}

async function runCaptureScenario() {
  try {
    if (SCENARIO === 'settings') {
      await win.webContents.executeJavaScript('window.jarvisDebug && window.jarvisDebug.openSettings()');
    } else if (SCENARIO === 'clock') {
      await win.webContents.executeJavaScript('window.jarvisDebug && window.jarvisDebug.showClock()');
    } else if (SCENARIO === 'answer' || SCENARIO === 'cards') {
      await win.webContents.executeJavaScript('window.jarvisDebug && window.jarvisDebug.showAnswer()');
    } else if (SCENARIO === 'weather') {
      await win.webContents.executeJavaScript('window.jarvisDebug && window.jarvisDebug.showWeather()');
    } else if (SCENARIO === 'camera') {
      await win.webContents.executeJavaScript('window.jarvisDebug && window.jarvisDebug.showCamera()');
    } else if (SCENARIO === 'talking') {
      await win.webContents.executeJavaScript("window.jarvisState && window.jarvisState.set('talking')");
    }
    await new Promise(r => setTimeout(r, (SCENARIO === 'clock') ? 1200 : 1800));
    const img = await win.webContents.capturePage();
    const file = SCENARIO === 'icon'
      ? path.join(__dirname, 'build', 'icon.png')
      : path.join(CAPTURE_DIR, 'v2.2-' + (SCENARIO || 'idle') + '.png');
    fs.mkdirSync(CAPTURE_DIR, { recursive: true });
    fs.writeFileSync(file, img.toPNG());
    console.log('CAPTURED ' + file);
  } catch (e) {
    console.error('CAPTURE FAILED: ' + e.message);
  }
  app.quit();
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => app.quit());
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
