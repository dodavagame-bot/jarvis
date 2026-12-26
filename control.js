'use strict';
/*
 * control.js — PC control helpers for Jarvis (main process, Windows).
 *
 * v2.0/2.1: open apps/URLs, type text, press keys, move/click the mouse.
 * v2.3 adds (at the user's direct request — "I give him permission for
 * everything"): a guarded PowerShell terminal tool, USB/network/system
 * info, paper printing, the Kali-USB preparation flow, Roku control over
 * Wi-Fi (ECP), a generic HTTP trigger for an LED light's control links,
 * and opening the Meta Quest app. The DESTRUCTIVE-command guard does NOT
 * live here: main.js checks every terminal command / file overwrite and
 * shows the user an on-screen Yes/No before anything dangerous runs.
 *
 * On non-Windows platforms every function returns a clear failure string
 * (used by the headless verification on Linux).
 */
const { execFile } = require('child_process');
const { shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const http = require('http');

const IS_WIN = process.platform === 'win32';

function psQuote(s) {
  return "'" + String(s).replace(/'/g, "''") + "'";
}

function runPs(script, timeoutMs) {
  return new Promise(resolve => {
    if (!IS_WIN) { resolve({ ok: false, out: 'PC control only works on Windows.' }); return; }
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      { timeout: timeoutMs || 12000, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) {
          const msg = String((stderr || err.message || 'PowerShell failed')).trim().slice(0, 240);
          resolve({ ok: false, out: msg || 'PowerShell failed.' });
        } else {
          resolve({ ok: true, out: String(stdout || '').trim() });
        }
      }
    );
  });
}

// Known app shortcuts → Start-Process targets. Anything else is tried as a
// plain Start-Process name and honestly reported if Windows can't find it.
const APP_MAP = {
  notepad: 'notepad',
  calculator: 'calc',
  calc: 'calc',
  paint: 'mspaint',
  explorer: 'explorer',
  'file explorer': 'explorer',
  chrome: 'chrome',
  'google chrome': 'chrome',
  edge: 'msedge',
  'microsoft edge': 'msedge',
  firefox: 'firefox',
  spotify: 'spotify',
  discord: 'discord',
  steam: 'steam',
  wordpad: 'write',
  settings: 'ms-settings:',
  'task manager': 'taskmgr',
  snipping: 'snippingtool',
  camera: 'microsoft.windows.camera:',
  photos: 'ms-photos:',
  store: 'ms-windows-store:',
  terminal: 'wt',
  'command prompt': 'cmd',
  cmd: 'cmd',
  powershell: 'powershell',
  vscode: 'code',
  'visual studio code': 'code',
  obs: 'obs64',
  'obs studio': 'obs64',
  qflipper: 'qFlipper',
  flipper: 'qFlipper',
  'flipper zero': 'qFlipper'
};

function findExe(candidates) {
  return candidates.find(p => { try { return p && fs.existsSync(p); } catch (e) { return false; } }) || '';
}
async function openKnownExe(raw, candidates, friendly, installHint) {
  if (!IS_WIN) return { ok: false, result: friendly + ' only opens on Windows.' };
  const found = findExe(candidates);
  if (found) {
    const r = await runPs('Start-Process ' + psQuote(found));
    return r.ok ? { ok: true, result: 'Opened ' + friendly + '.' }
      : { ok: false, result: friendly + ' was found but would not open: ' + r.out };
  }
  const r = await runPs('Start-Process ' + psQuote(raw));
  if (r.ok) return { ok: true, result: 'Opened ' + friendly + '.' };
  return { ok: false, result: friendly + ' was not found on this PC. ' + installHint };
}
async function openObs() {
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  return openKnownExe('obs64', [
    path.join(pf, 'obs-studio', 'bin', '64bit', 'obs64.exe'),
    path.join(pf86, 'obs-studio', 'bin', '32bit', 'obs32.exe'),
    path.join(process.env['LOCALAPPDATA'] || '', 'Programs', 'obs-studio', 'bin', '64bit', 'obs64.exe')
  ], 'OBS Studio', 'Install OBS Studio free from obsproject.com, then say "open OBS" again.');
}
async function openFlipper() {
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  return openKnownExe('qFlipper', [
    path.join(pf, 'qFlipper', 'qFlipper.exe'),
    path.join(process.env['LOCALAPPDATA'] || '', 'Programs', 'qFlipper', 'qFlipper.exe'),
    path.join(process.env['USERPROFILE'] || '', 'qFlipper', 'qFlipper.exe')
  ], 'qFlipper', 'Install qFlipper free from flipperzero.one, then say "open Flipper" again.');
}
async function flipperStatus() {
  if (!IS_WIN) return { ok: false, connected: false, result: 'Flipper check only works on Windows.' };
  const script = "Get-CimInstance Win32_PnPEntity | Where-Object { $_.Name -match 'Flipper' } | Select-Object -First 3 -ExpandProperty Name";
  const r = await runPs(script, 15000);
  const names = r.ok && r.out ? r.out.split(/\r?\n/).filter(Boolean) : [];
  if (names.length) return { ok: true, connected: true, result: 'Yes — your Flipper Zero is connected (' + names[0] + ').' };
  return { ok: true, connected: false, result: 'I do not see a Flipper Zero plugged in. Plug it in with a USB cable and ask me again.' };
}

async function openApp(name) {
  const raw = String(name || '').trim();
  if (!raw) return { ok: false, result: 'No app name was given.' };
  const key = raw.toLowerCase();
  if (key === 'obs' || key === 'obs studio') return openObs();
  if (key === 'flipper' || key === 'flipper zero' || key === 'qflipper') return openFlipper();
  const target = APP_MAP[key] || raw;
  const r = await runPs('Start-Process ' + psQuote(target));
  if (r.ok) return { ok: true, result: 'Opened ' + raw + '.' };
  return { ok: false, result: 'Could not open "' + raw + '": ' + r.out };
}

async function openUrl(url) {
  const u = String(url || '').trim();
  if (!/^https?:\/\//i.test(u)) return { ok: false, result: 'That is not a valid http(s) URL.' };
  try {
    await shell.openExternal(u);
    return { ok: true, result: 'Opened ' + u + ' in the browser.' };
  } catch (e) {
    return { ok: false, result: 'Could not open the URL: ' + e.message };
  }
}

const WINFORMS_PREAMBLE =
  "Add-Type -AssemblyName System.Windows.Forms; ";

async function typeText(text) {
  const t = String(text == null ? '' : text);
  if (!t) return { ok: false, result: 'No text was given to type.' };
  // SendKeys needs special characters escaped: + ^ % ~ ( ) { } [ ]
  const escaped = t.replace(/([+^%~(){}[\]])/g, '{$1}');
  const r = await runPs(WINFORMS_PREAMBLE + '[System.Windows.Forms.SendKeys]::SendWait(' + psQuote(escaped) + ')');
  if (r.ok) return { ok: true, result: 'Typed the text.' };
  return { ok: false, result: 'Typing failed: ' + r.out };
}

async function pressKey(keys) {
  const k = String(keys || '').trim();
  if (!k) return { ok: false, result: 'No keys were given.' };
  const r = await runPs(WINFORMS_PREAMBLE + '[System.Windows.Forms.SendKeys]::SendWait(' + psQuote(k) + ')');
  if (r.ok) return { ok: true, result: 'Pressed ' + k + '.' };
  return { ok: false, result: 'Key press failed: ' + r.out };
}

const USER32_PREAMBLE =
  "Add-Type -TypeDefinition '" +
  'using System; using System.Runtime.InteropServices; ' +
  'public class JMouse { ' +
  '[DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y); ' +
  '[DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, IntPtr e); ' +
  '}' + "'; ";

function clampCoord(v) {
  const n = Math.round(Number(v));
  if (!isFinite(n)) return 0;
  return Math.max(0, Math.min(20000, n));
}

async function mouseMove(x, y) {
  const cx = clampCoord(x), cy = clampCoord(y);
  const r = await runPs(USER32_PREAMBLE + '[JMouse]::SetCursorPos(' + cx + ', ' + cy + ') | Out-Null');
  if (r.ok) return { ok: true, result: 'Moved the mouse to ' + cx + ', ' + cy + '.' };
  return { ok: false, result: 'Mouse move failed: ' + r.out };
}

async function mouseClick(x, y, button) {
  const cx = clampCoord(x), cy = clampCoord(y);
  const right = String(button || 'left').toLowerCase() === 'right';
  const down = right ? '0x0008' : '0x0002';
  const up = right ? '0x0010' : '0x0004';
  const script = USER32_PREAMBLE +
    '[JMouse]::SetCursorPos(' + cx + ', ' + cy + ') | Out-Null; ' +
    'Start-Sleep -Milliseconds 60; ' +
    '[JMouse]::mouse_event(' + down + ', 0, 0, 0, [IntPtr]::Zero); ' +
    '[JMouse]::mouse_event(' + up + ', 0, 0, 0, [IntPtr]::Zero)';
  const r = await runPs(script);
  if (r.ok) return { ok: true, result: 'Clicked at ' + cx + ', ' + cy + '.' };
  return { ok: false, result: 'Mouse click failed: ' + r.out };
}

// ------------------------------------------------------------ v2.3 -----
// Terminal (guarded by main.js — destructive commands need the user's
// on-screen Yes before they ever reach this function).
async function runCommand(command) {
  const cmd = String(command || '').trim();
  if (!cmd) return { ok: false, result: 'No command was given.' };
  const r = await runPs(cmd, 60000);
  const out = (r.out || '').slice(0, 2200);
  if (r.ok) return { ok: true, result: 'Command ran.' + (out ? ' Output: ' + out : '') };
  return { ok: false, result: 'Command failed: ' + out };
}

async function listUsbDrives() {
  const script =
    "Get-CimInstance Win32_LogicalDisk -Filter \"DriveType=2\" | ForEach-Object { " +
    "'USB ' + $_.DeviceID + ' ' + $_.VolumeName + ' ' + [math]::Round($_.Size/1GB,1) + ' GB total, ' + " +
    "[math]::Round($_.FreeSpace/1GB,1) + ' GB free' }";
  const r = await runPs(script);
  if (!r.ok) return { ok: false, result: 'Could not list USB drives: ' + r.out };
  return { ok: true, result: r.out ? r.out : 'No USB drives are plugged in right now.' };
}

async function systemInfo() {
  const script = [
    "$cs = Get-CimInstance Win32_ComputerSystem",
    "$os2 = Get-CimInstance Win32_OperatingSystem",
    "$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1",
    "$gpu = Get-CimInstance Win32_VideoController | Select-Object -First 2",
    "$mon = Get-CimInstance Win32_DesktopMonitor | Select-Object -First 3",
    "$bat = Get-CimInstance Win32_Battery | Select-Object -First 1",
    "'Computer: ' + $cs.Manufacturer + ' ' + $cs.Model",
    "'Windows: ' + $os2.Caption + ' (' + $os2.Version + ')'",
    "'CPU: ' + $cpu.Name",
    "'RAM: ' + [math]::Round($cs.TotalPhysicalMemory/1GB,1) + ' GB'",
    "$gpu | ForEach-Object { 'Graphics/display adapter: ' + $_.Name + ' — current mode ' + $_.CurrentHorizontalResolution + 'x' + $_.CurrentVerticalResolution }",
    "$mon | ForEach-Object { 'Monitor: ' + $_.Name }",
    "Get-CimInstance Win32_LogicalDisk -Filter \"DriveType=3\" | ForEach-Object { 'Drive ' + $_.DeviceID + ' ' + [math]::Round($_.Size/1GB,1) + ' GB total, ' + [math]::Round($_.FreeSpace/1GB,1) + ' GB free' }",
    "if ($bat) { 'Battery: ' + $bat.EstimatedChargeRemaining + '%' }"
  ].join('; ');
  const r = await runPs(script, 20000);
  if (!r.ok) return { ok: false, result: 'Could not read system info: ' + r.out };
  return { ok: true, result: r.out || 'No system info came back.' };
}

async function wifiInfo() {
  const r = await runPs('netsh wlan show interfaces', 15000);
  let wifi = '';
  if (r.ok && r.out) {
    const keep = [];
    for (const line of r.out.split(/\r?\n/)) {
      if (/^\s*(Name|SSID|BSSID|Signal|Radio type|Channel|Receive rate|Transmit rate)\s*:/i.test(line)) {
        keep.push(line.trim());
      }
    }
    wifi = keep.join('\n');
  }
  const ip = await runPs(
    "Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | " +
    "ForEach-Object { 'IP: ' + $_.IPAddress + ' on ' + $_.InterfaceAlias }", 15000);
  const parts = [];
  if (wifi) parts.push(wifi);
  if (ip.ok && ip.out) parts.push(ip.out);
  if (!parts.length) return { ok: false, result: 'No Wi-Fi or network info could be read (the PC may be on Ethernet only, or Wi-Fi is off).' };
  return { ok: true, result: parts.join('\n') };
}

// Local-network device list from the ARP table → [{ip, mac}].
function arpDevices() {
  return new Promise(resolve => {
    if (!IS_WIN) { resolve([]); return; }
    execFile('arp', ['-a'], { timeout: 10000, windowsHide: true }, (err, stdout) => {
      if (err) { resolve([]); return; }
      const out = [];
      const seen = {};
      for (const line of String(stdout || '').split(/\r?\n/)) {
        const m = line.match(/(\d{1,3}(?:\.\d{1,3}){3})\s+([0-9a-fA-F]{2}(?:-[0-9a-fA-F]{2}){5})\s+/);
        if (!m) continue;
        const ip = m[1];
        const mac = m[2].toLowerCase().replace(/-/g, ':');
        if (ip.endsWith('.255') || ip.startsWith('224.') || mac === 'ff:ff:ff:ff:ff:ff') continue;
        if (seen[mac]) continue;
        seen[mac] = true;
        out.push({ ip, mac });
      }
      resolve(out.slice(0, 60));
    });
  });
}

async function printFile(filePath) {
  const p = String(filePath || '').trim();
  if (!p) return { ok: false, result: 'No file path was given to print.' };
  const r = await runPs('Start-Process -FilePath ' + psQuote(p) + ' -Verb Print', 15000);
  if (r.ok) return { ok: true, result: 'Sent ' + path.basename(p) + ' to the default printer.' };
  return { ok: false, result: 'Printing failed: ' + r.out };
}

// ------------------------------------------------------------- Kali ------
// Download the official Kali netinst ISO to Downloads (skips the download
// if it is already there), then open a flashing tool with it. The erase /
// write itself happens inside the flasher, where the user confirms again.
const KALI_URL = 'https://cdimage.kali.org/current/kali-linux-installer-netinst-amd64.iso';
const KALI_NAME = 'kali-linux-installer-netinst-amd64.iso';

function downloadHttps(url, dest, redirects) {
  return new Promise((resolve, reject) => {
    const left = redirects == null ? 5 : redirects;
    const req = https.get(url, { headers: { 'User-Agent': 'Jarvis' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (left <= 0) { reject(new Error('Too many redirects.')); return; }
        resolve(downloadHttps(res.headers.location, dest, left - 1));
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error('HTTP ' + res.statusCode));
        return;
      }
      const ws = fs.createWriteStream(dest);
      res.pipe(ws);
      ws.on('finish', () => ws.close(() => resolve(dest)));
      ws.on('error', reject);
    });
    req.setTimeout(120000, () => req.destroy(new Error('Download timed out.')));
    req.on('error', reject);
  });
}

async function prepareKali() {
  if (!IS_WIN) return { ok: false, result: 'USB preparation only works on Windows.' };
  const dest = path.join(os.homedir(), 'Downloads', KALI_NAME);
  try {
    if (!fs.existsSync(dest) || fs.statSync(dest).size < 100 * 1024 * 1024) {
      await downloadHttps(KALI_URL, dest);
    }
  } catch (e) {
    return { ok: false, result: 'The Kali ISO download failed: ' + e.message + ' Check the internet connection.' };
  }
  // Look for a flashing tool: Rufus (portable, often in Downloads) or
  // balenaEtcher. If neither exists, open the ISO in Explorer and say so.
  const dl = path.join(os.homedir(), 'Downloads');
  let flasher = '';
  try {
    const hit = fs.readdirSync(dl).find(f => /^rufus.*\.exe$/i.test(f));
    if (hit) flasher = path.join(dl, hit);
  } catch (e) { /* ignore */ }
  if (!flasher) {
    const etcherPaths = [
      path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'balenaEtcher', 'balenaEtcher.exe'),
      path.join(process.env['LOCALAPPDATA'] || '', 'Programs', 'balena-etcher', 'balenaEtcher.exe')
    ];
    flasher = etcherPaths.find(p => { try { return fs.existsSync(p); } catch (e) { return false; } }) || '';
  }
  if (flasher && /rufus/i.test(flasher)) {
    const r = await runPs('Start-Process ' + psQuote(flasher) + ' -ArgumentList ' +
      psQuote('-i ' + dest));
    if (r.ok) {
      return { ok: true, result: 'Kali ISO is ready and Rufus is open with it loaded. In Rufus: pick the USB drive, then press START — that is the step that erases the stick.' };
    }
    return { ok: false, result: 'The ISO is downloaded but Rufus would not open: ' + r.out };
  }
  if (flasher) {
    const r = await runPs('Start-Process ' + psQuote(flasher));
    if (r.ok) {
      return { ok: true, result: 'Kali ISO is downloaded to your Downloads folder and balenaEtcher is open. In Etcher: "Flash from file" → pick ' + KALI_NAME + ' → pick the USB → Flash.' };
    }
    return { ok: false, result: 'The ISO is downloaded but the flashing tool would not open: ' + r.out };
  }
  await runPs('Start-Process explorer.exe -ArgumentList ' + psQuote('/select,' + dest));
  return { ok: true, result: 'The Kali ISO is downloaded to your Downloads folder (' + KALI_NAME + '). No flashing tool (Rufus or balenaEtcher) was found on this PC — both are free; once one is installed, ask me again and I will open it with the ISO ready.' };
}

// ------------------------------------------------------------- Roku ------
// Roku External Control Protocol: plain HTTP on port 8060, same Wi-Fi,
// no account and no API key.
function httpRequest(url, method, timeoutMs) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.request(url, { method: method || 'GET', timeout: timeoutMs || 6000 }, res => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', reject);
    req.end();
  });
}

const ROKU_KEYS = ['Home', 'Back', 'Up', 'Down', 'Left', 'Right', 'Select', 'Play',
  'Rewind', 'FastForward', 'VolumeUp', 'VolumeDown', 'VolumeMute', 'PowerOff',
  'PowerOn', 'InstantReplay', 'Info', 'Backspace', 'Search', 'Enter'];
const ROKU_APPS = {
  'netflix': '12', 'youtube': '837', 'hulu': '2285', 'prime video': '13',
  'amazon prime': '13', 'disney+': '529969', 'disney plus': '529969',
  'spotify': '22297', 'twitch': '142551', 'plex': '13535', 'hbo max': '61322',
  'max': '61322', 'apple tv': '55198', 'peacock': '593099', 'paramount+': '31440',
  'roku channel': '151908'
};

async function rokuKey(ip, key) {
  const addr = String(ip || '').trim();
  if (!addr) return { ok: false, result: 'No Roku IP is set — add it in Settings, under Devices.' };
  const k = ROKU_KEYS.find(x => x.toLowerCase() === String(key || '').toLowerCase());
  if (!k) return { ok: false, result: 'Unknown Roku key "' + key + '". Keys: ' + ROKU_KEYS.join(', ') + '.' };
  try {
    await httpRequest('http://' + addr + ':8060/keypress/' + k, 'POST', 5000);
    return { ok: true, result: 'Roku: pressed ' + k + '.' };
  } catch (e) {
    return { ok: false, result: 'Could not reach the Roku at ' + addr + ': ' + e.message + '. Check it is on the same Wi-Fi and the IP in Settings is right.' };
  }
}

async function rokuLaunch(ip, appName) {
  const addr = String(ip || '').trim();
  if (!addr) return { ok: false, result: 'No Roku IP is set — add it in Settings, under Devices.' };
  const id = ROKU_APPS[String(appName || '').trim().toLowerCase()];
  if (!id) return { ok: false, result: 'I do not know the Roku app id for "' + appName + '". Known: ' + Object.keys(ROKU_APPS).join(', ') + '.' };
  try {
    await httpRequest('http://' + addr + ':8060/launch/' + id, 'POST', 5000);
    return { ok: true, result: 'Roku: opened ' + appName + '.' };
  } catch (e) {
    return { ok: false, result: 'Could not reach the Roku at ' + addr + ': ' + e.message };
  }
}

async function rokuInfo(ip) {
  const addr = String(ip || '').trim();
  if (!addr) return { ok: false, message: 'No Roku IP set yet.' };
  try {
    const r = await httpRequest('http://' + addr + ':8060/query/device-info', 'GET', 5000);
    const name = (r.body.match(/<model-name>([^<]+)/) || [])[1] || '';
    const nick = (r.body.match(/<user-device-name>([^<]+)/) || [])[1] || '';
    if (r.status === 200) return { ok: true, message: 'Roku found: ' + (nick || name || addr) + (name && nick ? ' (' + name + ')' : '') + ' at ' + addr + '.' };
    return { ok: false, message: 'The device at ' + addr + ' answered but does not look like a Roku (HTTP ' + r.status + ').' };
  } catch (e) {
    return { ok: false, message: 'Could not reach a Roku at ' + addr + ': ' + e.message };
  }
}

// LED light: only via control links the user pastes in Settings (some
// lights / smart plugs expose a simple on/off URL). No protocol is
// invented — without links, this honestly says so.
async function ledTrigger(url) {
  const u = String(url || '').trim();
  if (!u) return { ok: false, result: '' };
  try {
    const r = await httpRequest(u, 'GET', 6000);
    return { ok: r.status < 400, result: 'HTTP ' + r.status };
  } catch (e) {
    return { ok: false, result: e.message };
  }
}

// Meta Quest PC app (Quest 3S link / casting companion).
async function openQuest() {
  if (!IS_WIN) return { ok: false, result: 'The Meta Quest app is a Windows app — this only works on the PC.' };
  const candidates = [
    path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'Oculus', 'Support', 'oculus-client', 'OculusClient.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Oculus', 'Support', 'oculus-client', 'OculusClient.exe')
  ];
  const found = candidates.find(p => { try { return fs.existsSync(p); } catch (e) { return false; } });
  if (found) {
    const r = await runPs('Start-Process ' + psQuote(found));
    if (r.ok) return { ok: true, result: 'Opened the Meta Quest app.' };
    return { ok: false, result: 'The Meta Quest app was found but would not open: ' + r.out };
  }
  const r = await controlOpenUrlSafe('https://www.meta.com/quest/');
  return r.ok
    ? { ok: true, result: 'The Meta Quest PC app is not installed on this PC, so I opened the Quest page in the browser instead.' }
    : { ok: false, result: 'The Meta Quest PC app is not installed on this PC.' };
}
async function controlOpenUrlSafe(u) { return openUrl(u); }

module.exports = {
  openApp, openUrl, typeText, pressKey, mouseMove, mouseClick,
  runCommand, listUsbDrives, systemInfo, wifiInfo, arpDevices, printFile,
  prepareKali, rokuKey, rokuLaunch, rokuInfo, ledTrigger, openQuest, openObs, openFlipper, flipperStatus
};
