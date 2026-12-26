'use strict';
/*
 * Jarvis — main process.
 *
 * Stores (both in Electron userData, so app updates never erase them):
 *   config.json — provider choice, voice choice, permission toggles, and
 *                 API keys encrypted with safeStorage (DPAPI on Windows).
 *                 Keys are NEVER written to the project folder or the zip,
 *                 never logged, and never sent to the renderer.
 *   memory.json — conversation history + saved facts.
 *
 * Screenshot verification hook (development only): when the env vars
 * JARVIS_CAPTURE_DIR and JARVIS_SCENARIO are set, the app opens windowed,
 * runs one scenario (idle | settings | clock) and saves a PNG capture.
 */
const { app, BrowserWindow, ipcMain, shell, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const providers = require('./providers');
const control = require('./control');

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
  voice: { name: '', rate: 1.0, pitch: 0.9 },
  perms: { control: false, camera: false, apps: false }
};

function loadConfig() {
  const cfg = readJson(userFile('config.json'), null);
  if (!cfg) return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  return {
    provider: cfg.provider || 'gemini',
    keys: cfg.keys && typeof cfg.keys === 'object' ? cfg.keys : {},
    voice: Object.assign({}, DEFAULT_CONFIG.voice, cfg.voice || {}),
    perms: Object.assign({}, DEFAULT_CONFIG.perms, cfg.perms || {})
  };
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
    history: mem && Array.isArray(mem.history) ? mem.history.slice(-60) : []
  };
}

function saveMemory(mem) {
  writeJson(userFile('memory.json'), {
    facts: mem.facts.slice(0, 200),
    history: mem.history.slice(-60)
  });
}

function publicState() {
  const cfg = loadConfig();
  const mem = loadMemory();
  return {
    provider: cfg.provider,
    hasKey: {
      gemini: !!decryptKey(cfg.keys.gemini),
      openai: !!decryptKey(cfg.keys.openai),
      anthropic: !!decryptKey(cfg.keys.anthropic)
    },
    voice: cfg.voice,
    perms: cfg.perms,
    memory: { facts: mem.facts.length, history: mem.history.length }
  };
}

function systemPromptWithMemory() {
  const mem = loadMemory();
  let s = providers.SYSTEM_PROMPT;
  if (mem.facts.length) {
    s += '\n\nThings you remember about the user:\n' +
      mem.facts.map(f => '- ' + f).join('\n');
  }
  return s;
}

// ------------------------------------------------------------- tools ----
function notifyAction(label) {
  if (win && !win.isDestroyed()) win.webContents.send('jarvis:action', label);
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
      notifyAction('Opening ' + String(args.app || 'app') + '…');
      const r = await control.openApp(args.app);
      return { result: r.result };
    }
    case 'open_url': {
      if (!perms.apps) return deny('opening apps');
      notifyAction('Opening web page…');
      const r = await control.openUrl(args.url);
      return { result: r.result };
    }
    case 'type_text': {
      if (!perms.control) return deny('mouse & keyboard control');
      notifyAction('Typing…');
      const r = await control.typeText(args.text);
      return { result: r.result };
    }
    case 'press_key': {
      if (!perms.control) return deny('mouse & keyboard control');
      notifyAction('Pressing keys…');
      const r = await control.pressKey(args.keys);
      return { result: r.result };
    }
    case 'mouse_move': {
      if (!perms.control) return deny('mouse & keyboard control');
      notifyAction('Moving mouse…');
      const r = await control.mouseMove(args.x, args.y);
      return { result: r.result };
    }
    case 'mouse_click': {
      if (!perms.control) return deny('mouse & keyboard control');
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
    rate: Math.min(1.5, Math.max(0.6, Number(voice && voice.rate) || 1.0)),
    pitch: Math.min(1.4, Math.max(0.5, Number(voice && voice.pitch) || 0.9))
  };
  saveConfig(cfg);
  return publicState();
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
    if (!mem.facts.some(x => x.toLowerCase() === f.toLowerCase())) {
      mem.facts.push(f);
      saveMemory(mem);
    }
  }
  return publicState();
});

ipcMain.handle('jarvis:clear-memory', () => {
  saveMemory({ facts: [], history: [] });
  return publicState();
});

ipcMain.handle('jarvis:chat', async (_e, userText) => {
  const cfg = loadConfig();
  const key = decryptKey(cfg.keys[cfg.provider]);
  if (!key) return { noKey: true };
  const mem = loadMemory();
  const history = mem.history.slice(-20);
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
  const mem = loadMemory();
  if (userText) mem.history.push({ role: 'user', text: String(userText), ts: Date.now() });
  mem.history.push({ role: 'assistant', text: result.text, ts: Date.now() });
  saveMemory(mem);
  return { text: result.text };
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
    backgroundColor: '#000000',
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
    } else if (SCENARIO === 'talking') {
      await win.webContents.executeJavaScript("window.jarvisState && window.jarvisState.set('talking')");
    }
    await new Promise(r => setTimeout(r, SCENARIO === 'clock' ? 900 : 1800));
    const img = await win.webContents.capturePage();
    const file = SCENARIO === 'icon'
      ? path.join(__dirname, 'build', 'icon.png')
      : path.join(CAPTURE_DIR, 'v2-' + (SCENARIO || 'idle') + '.png');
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
