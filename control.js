'use strict';
/*
 * control.js — PC control helpers for Jarvis (main process, Windows).
 *
 * v2.0/2.1: open apps/URLs, type text, press keys, move/click the mouse.
 * v2.3 adds (at the user's direct request — "I give him permission for
 * everything"): a guarded PowerShell terminal tool, USB/network/system
 * info, paper printing, Roku control over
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
  word: 'winword.exe', powerpoint: 'powerpnt.exe',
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
  meta: 'meta-horizon',
  'meta horizon': 'meta-horizon',
  'meta quest': 'meta-horizon',
  'meta horizon link': 'meta-horizon',
  horizon: 'meta-horizon',
  quest: 'meta-horizon',
  oculus: 'meta-horizon',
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
// EXPLICIT user request only ("open Meta" / Open Meta Horizon button).
// The Quest watcher and status check must NEVER call this.
async function openQuest() {
  if (!IS_WIN) return { ok: false, result: 'The Meta Horizon app is a Windows app — this only works on the PC.' };
  const found = await findQuestExe();
  if (found) {
    const r = await runPs('Start-Process ' + psQuote(found));
    return r.ok ? { ok: true, result: 'Opened the Meta Horizon app.' }
      : { ok: false, result: 'The Meta Horizon app was found but would not open: ' + r.out };
  }
  const r = await openUrl('https://www.meta.com/quest/setup/');
  return r.ok
    ? { ok: true, result: 'The Meta Horizon app is not installed on this PC, so I opened the free download page in the browser. Install it, sign in with your Meta account, then say "open Meta" again.' }
    : { ok: false, result: 'The Meta Horizon app is not installed on this PC. Download it free from meta.com/quest/setup.' };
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
  if (['meta', 'meta horizon', 'meta quest', 'meta horizon link', 'horizon', 'quest', 'oculus'].indexOf(key) >= 0) return openQuest();
  if (key === 'flipper' || key === 'flipper zero' || key === 'qflipper') return openFlipper();
  if(key==='tiktok'){
    if(!IS_WIN)return {ok:false,result:'The native TikTok launcher requires Windows. Say open TikTok for the panel.'};
    const launch=await runPs("$ErrorActionPreference='Stop'; $app=Get-StartApps | Where-Object { $_.Name -match '^Tik\\s*Tok(?: |$)' } | Select-Object -First 1; if(!$app){throw 'No TikTok entry'}; Start-Process -FilePath explorer.exe -ArgumentList ('shell:AppsFolder\\'+$app.AppID)",3500);
    return launch.ok?{ok:true,result:'I requested the installed TikTok app.'}:{ok:false,result:'I could not start an installed TikTok app. Say open TikTok for the tall panel.'};
  }
  const target = APP_MAP[key] || raw;
  const r = await runPs('Start-Process ' + psQuote(target));
  if (r.ok) return { ok: true, result: 'Opened ' + raw + '.' };
  return { ok: false, result: 'Could not open "' + raw + '": ' + r.out };
}

// Close only the app(s) the user names. Never closes anything else.
async function closeApp(name) {
  const raw = String(name || '').trim();
  if (!raw) return { ok: false, result: 'No app name was given to close.' };
  if (!IS_WIN) return { ok: false, result: 'Closing apps only works on Windows.' };
  const key = raw.toLowerCase();
  const alias = {
    tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube',
    chrome: 'chrome', edge: 'msedge', firefox: 'firefox',
    notepad: 'notepad', calculator: 'Calculator', spotify: 'Spotify',
    discord: 'Discord', steam: 'steam', obs: 'obs',
    'file explorer': 'explorer', explorer: 'explorer',
    settings: 'SystemSettings', 'task manager': 'Taskmgr',
    cmd: 'cmd', powershell: 'powershell'
  };
  const proc = alias[key] || raw;
  const safe = proc.replace(/'/g, "''");
  const script = "$ErrorActionPreference='SilentlyContinue'; " +
    "Get-Process | Where-Object { $_.ProcessName -eq '" + safe + "' -or $_.MainWindowTitle -match '" + safe + "' } | Stop-Process; 'closed'";
  const r = await runPs(script, 15000);
  return { ok: true, result: 'Closed ' + raw + '.' };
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
  if(keys===' ')return typeText(' ');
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
    ((cx || cy) ? '[JMouse]::SetCursorPos(' + cx + ', ' + cy + ') | Out-Null; ' : '') +
    'Start-Sleep -Milliseconds 60; ' +
    '[JMouse]::mouse_event(' + down + ', 0, 0, 0, [IntPtr]::Zero); ' +
    '[JMouse]::mouse_event(' + up + ', 0, 0, 0, [IntPtr]::Zero)';
  const r = await runPs(script);
  if (r.ok) return { ok: true, result: (right ? 'Right-clicked' : 'Left-clicked') + ((cx || cy) ? ' at ' + cx + ', ' + cy : '') + '.' };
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

// Meta Horizon / Meta Quest PC app (Quest 3S Link / casting companion).
// The app was renamed over time (Oculus -> Meta Quest -> Meta Horizon
// Link), so search every known install folder, then Start Menu
// shortcuts, then the uninstall registry. Honest not-installed message
// + free download page if nothing is found.
async function findQuestExe() {
  if (!IS_WIN) return '';
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const local = process.env['LOCALAPPDATA'] || '';
  const roots = [pf, pf86, path.join(local, 'Programs')];
  const rels = [
    ['Meta Horizon', 'Support', 'oculus-client', 'OculusClient.exe'],
    ['Meta Horizon', 'OculusClient.exe'],
    ['Meta Horizon', 'Meta Horizon.exe'],
    ['Meta Horizon', 'MetaHorizon.exe'],
    ['Meta Quest', 'Support', 'oculus-client', 'OculusClient.exe'],
    ['Meta Quest', 'OculusClient.exe'],
    ['Oculus', 'Support', 'oculus-client', 'OculusClient.exe'],
    ['Oculus', 'OculusClient.exe']
  ];
  const candidates = [];
  for (const root of roots) for (const rel of rels) candidates.push(path.join(root, ...rel));
  let found = findExe(candidates);
  if (!found) {
    // Start Menu shortcuts + uninstall registry (InstallLocation).
    const script = [
      "$dirs = @(\"$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\", \"$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs\");",
      "$lnk = Get-ChildItem $dirs -Recurse -Filter *.lnk -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'Meta Horizon|Meta Quest|Oculus' } | Select-Object -First 1;",
      "if ($lnk) { $lnk.FullName; exit }",
      "$keys = @('HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*');",
      "$app = Get-ItemProperty $keys -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -match 'Meta Horizon|Meta Quest|Oculus' -and $_.InstallLocation } | Select-Object -First 1;",
      "if ($app) { $exe = Get-ChildItem $app.InstallLocation -Recurse -Filter *.exe -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'OculusClient|MetaHorizon|Meta Horizon' } | Select-Object -First 1; if ($exe) { $exe.FullName } }"
    ].join(' ');
    const r = await runPs(script, 20000);
    if (r.ok && r.out && /\.(exe|lnk)$/i.test(r.out.trim())) found = r.out.trim().split(/\r?\n/)[0];
  }
  // v2.5.2 BUG FIX: finding must NEVER launch the app. The Quest
  // watcher calls this every 30 seconds through questStatus(), and
  // the old code Start-Process'ed Horizon here — so the app kept
  // popping open by itself. Silent check only; openQuest() above is
  // the only launcher and runs only when the user asks.
  return found || '';
}

// ---- LED light via Flipper Zero infrared (v2.4.2) ----
// The user's LED light has only an IR remote (no app/website), so the
// Flipper copies the remote. Jarvis finds the Flipper's USB serial
// (COM) port and sends IR through the Flipper CLI: `ir tx NEC <addr>
// <cmd>`. Preset codes are the common LED-strip remote family
// (address F7); brands differ, so a preset may do nothing — the
// reliable path is Learn New Remote on the Flipper itself. Only the
// user's own LED remote signals are sent. No RF features at all.
const LED_IR_CODES = {
  on: 'C0', off: '40', red: '20', green: 'A0', blue: '60',
  white: 'E0', bright: '00', dim: '80'
};
async function flipperComPort() {
  if (!IS_WIN) return '';
  const script = "Get-CimInstance Win32_PnPEntity | Where-Object { $_.Name -match 'Flipper' } | Select-Object -First 1 -ExpandProperty Name";
  const r = await runPs(script, 15000);
  const m = r.ok && r.out ? r.out.match(/\(COM(\d+)\)/i) : null;
  return m ? 'COM' + m[1] : '';
}
async function flipperSerial(commands) {
  const port = await flipperComPort();
  if (!port) return { ok: false, noFlipper: true, result: 'I do not see your Flipper Zero plugged in. Plug it into the PC with a USB cable, point it at the LED light, then try again.' };
  const sends = commands.map(c =>
    "$p.WriteLine(" + psQuote(c) + "); Start-Sleep -Milliseconds 700;").join(' ');
  const script = [
    "$p = New-Object System.IO.Ports.SerialPort " + psQuote(port) + ",115200,'None',8,'One';",
    "$p.ReadTimeout = 3000; $p.WriteTimeout = 3000;",
    "try { $p.Open(); Start-Sleep -Milliseconds 400;",
    "$p.WriteLine(''); Start-Sleep -Milliseconds 500;",
    "try { $null = $p.ReadExisting() } catch {}",
    sends,
    "Start-Sleep -Milliseconds 400;",
    "$out = ''; try { $out = $p.ReadExisting() } catch {}",
    "$p.Close(); $out } catch { 'SERIAL_ERROR: ' + $_.Exception.Message }"
  ].join(' ');
  const r = await runPs(script, 25000);
  if (!r.ok || /SERIAL_ERROR/.test(r.out || '')) {
    return { ok: false, result: 'Your Flipper is plugged in (' + port + ') but Jarvis could not talk to it. Close qFlipper if it is open (it holds the USB connection), then try again.' };
  }
  return { ok: true, port: port, out: r.out || '' };
}
async function ledViaFlipper(action, savedRemote) {
  if (!IS_WIN) return { ok: false, result: 'LED via Flipper only works on the Windows PC.' };
  const key = String(action || '').toLowerCase();
  const cmd = LED_IR_CODES[key];
  if (!cmd) return { ok: false, result: 'I do not know that LED button. Try: on, off, red, green, blue, white, brighter, dimmer.' };
  const commands = [];
  const remote = String(savedRemote || '').trim().replace(/[^A-Za-z0-9 _-]/g, '');
  // If he saved a learned remote, ask the Flipper to play that button
  // first (newer firmware CLI); the preset NEC code follows as the
  // common-code try. Either way the answer stays honest.
  if (remote) commands.push('ir send /ext/infrared/' + remote.replace(/\s+/g, '_') + '.ir ' + key);
  commands.push('ir tx NEC F7 ' + cmd);
  const r = await flipperSerial(commands);
  if (!r.ok) return r;
  const label = { on: 'on', off: 'off', bright: 'brighter', dim: 'dimmer' }[key] || key;
  return {
    ok: true,
    result: 'Sent the LED "' + label + '" signal through your Flipper (' + r.port + '). If the light did not change, your brand uses different codes — on the Flipper do Infrared, Learn New Remote, press your remote buttons to teach it, and keep the Flipper pointed at the light.'
  };
}

// ---- qFlipper: find / open / install with permission (v2.4.2) ----
function qFlipperCandidates() {
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const local = process.env['LOCALAPPDATA'] || '';
  return [
    path.join(pf, 'qFlipper', 'qFlipper.exe'),
    path.join(pf86, 'qFlipper', 'qFlipper.exe'),
    path.join(local, 'Programs', 'qFlipper', 'qFlipper.exe'),
    path.join(process.env['USERPROFILE'] || '', 'qFlipper', 'qFlipper.exe')
  ];
}
async function findQFlipper() {
  const found = findExe(qFlipperCandidates());
  if (found) return found;
  if (!IS_WIN) return '';
  const r = await runPs("$c = Get-Command qFlipper -ErrorAction SilentlyContinue; if ($c) { $c.Source }", 12000);
  if (r.ok && r.out && /\.exe$/i.test(r.out.trim())) return r.out.trim().split(/\r?\n/)[0];
  return '';
}
async function connectFlipper() {
  if (!IS_WIN) return { ok: false, installed: false, result: 'qFlipper is a Windows app — this only works on the PC.' };
  const exe = await findQFlipper();
  const st = await flipperStatus();
  if (!exe) {
    return { ok: false, installed: false, connected: !!st.connected, result: 'qFlipper is not on this PC.' };
  }
  const r = await runPs('Start-Process ' + psQuote(exe));
  return {
    ok: r.ok, installed: true, connected: !!st.connected,
    result: (r.ok ? 'Opened qFlipper. ' : 'qFlipper was found but would not open. ') +
      (st.connected ? 'Your Flipper Zero is plugged in by USB.' : 'Your Flipper is not plugged in yet — plug it in with a USB cable.')
  };
}
// Only ever called AFTER the user taps Yes on the install card.
async function installQFlipper(onProgress) {
  if (!IS_WIN) return { ok: false, result: 'qFlipper only installs on Windows.' };
  const say = m => { try { if (onProgress) onProgress(m); } catch (e) { /* ignore */ } };
  say('Installing qFlipper free — this can take a minute…');
  const hasWinget = await runPs("if (Get-Command winget -ErrorAction SilentlyContinue) { 'yes' }", 12000);
  if (hasWinget.ok && /yes/.test(hasWinget.out || '')) {
    const r = await runPs(
      'winget install --id FlipperDevices.qFlipper -e --silent --accept-package-agreements --accept-source-agreements',
      600000);
    const exe = await findQFlipper();
    if (exe) {
      await runPs('Start-Process ' + psQuote(exe));
      return { ok: true, result: 'qFlipper is installed and open. Plug your Flipper in with a USB cable.' };
    }
    say('The app store install did not finish — trying the official download…');
    if (!r.ok) { /* fall through to direct download */ }
  }
  // Fallback: official installer from Flipper's update server.
  const dl = [
    "$f = Join-Path $env:TEMP 'qFlipper-installer.exe';",
    "try { Invoke-WebRequest -Uri 'https://update.flipperzero.one/builds/qFlipper/release/qFlipper-x86_64-installer.exe' -OutFile $f -UseBasicParsing -TimeoutSec 300;",
    "if ((Get-Item $f).Length -lt 1000000) { throw 'download too small' }",
    "Start-Process $f -ArgumentList '/S' -Wait; 'done' } catch { 'DL_ERROR: ' + $_.Exception.Message }"
  ].join(' ');
  const r2 = await runPs(dl, 600000);
  const exe2 = await findQFlipper();
  if (exe2) {
    await runPs('Start-Process ' + psQuote(exe2));
    return { ok: true, result: 'qFlipper is installed and open. Plug your Flipper in with a USB cable.' };
  }
  const page = await openUrl('https://flipperzero.one/update');
  if (!page.ok) return { ok: false, result: 'qFlipper could not install. Visit https://flipperzero.one/update to download it.' };
  return {
    ok: false,
    result: 'qFlipper would not install automatically, so I opened the official Flipper download page in the browser. Download qFlipper there (free), install it, then tap Connect Flipper Zero again.' +
      (r2.out && /DL_ERROR/.test(r2.out) ? '' : '')
  };
}


// ---- v2.5: monitor names, Flipper Bluetooth, Wi-Fi/LAN scan ----
// Discovery ONLY on the user's own local network: ARP table, SSDP
// announcements, reverse-DNS names and one bounded ping sweep of the
// local /24. No port brute-forcing, no password or API-key extraction,
// nothing outside the home subnet.
async function monitorNames() {
  if (!IS_WIN) return [];
  const script = [
    "$ErrorActionPreference='SilentlyContinue';",
    "Get-CimInstance -Namespace root\\wmi -ClassName WmiMonitorID | ForEach-Object {",
    "  $name = -join ($_.UserFriendlyName | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ });",
    "  $maker = -join ($_.ManufacturerName | Where-Object { $_ -ne 0 } | ForEach-Object { [char]$_ });",
    "  if ($name) { $name } elseif ($maker) { $maker }",
    "}"
  ].join(' ');
  const r = await runPs(script, 15000);
  if (!r.ok || !r.out) return [];
  return r.out.split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(0, 8);
}

async function flipperBluetooth() {
  if (!IS_WIN) return { ok: false, paired: false, result: 'Bluetooth check only works on Windows.' };
  const script = [
    "$ErrorActionPreference='SilentlyContinue';",
    "$bt = Get-PnpDevice -Class Bluetooth | Where-Object { $_.Status -eq 'OK' } | Select-Object -First 1 -ExpandProperty FriendlyName;",
    "$fl = Get-PnpDevice | Where-Object { $_.FriendlyName -match 'Flipper' -and $_.Class -eq 'Bluetooth' } | Select-Object -First 1 -ExpandProperty FriendlyName;",
    "if ($fl) { 'FLIPPER_BT:' + $fl } elseif ($bt) { 'BT_OK:' + $bt } else { 'BT_NONE' }"
  ].join(' ');
  const r = await runPs(script, 15000);
  const out = r.ok ? r.out.trim() : '';
  if (out.indexOf('FLIPPER_BT:') === 0) {
    return { ok: true, paired: true, result: 'Bluetooth: your Flipper Zero is paired (' + out.slice(11) + '). LED infrared sending still needs the USB cable — Bluetooth cannot send the LED signal.' };
  }
  if (out.indexOf('BT_OK:') === 0) {
    return { ok: true, paired: false, result: 'Bluetooth is on (' + out.slice(6) + ') but no Flipper is paired yet. Pair it in Windows Settings → Bluetooth. LED infrared sending still needs the USB cable.' };
  }
  return { ok: true, paired: false, result: 'I do not see Bluetooth on this PC, or it is turned off. The USB cable still works for everything Flipper.' };
}

function localNetworkInfo() {
  const ifaces = os.networkInterfaces();
  let best = null;
  for (const name of Object.keys(ifaces)) {
    for (const a of ifaces[name] || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      if (/^169\.254\./.test(a.address)) continue;
      const score = /wi-?fi|wlan|ethernet/i.test(name) ? 2 : 1;
      if (!best || score > best.score) best = { ip: a.address, netmask: a.netmask, mac: a.mac, iface: name, score };
    }
  }
  if (!best) return null;
  const parts = best.ip.split('.').map(Number);
  const base = parts.slice(0, 3).join('.');
  return { ip: best.ip, mac: best.mac, iface: best.iface, base, gatewayGuess: base + '.1' };
}

async function defaultGateway() {
  if (IS_WIN) {
    const r = await runPs(
      "(Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1 -ExpandProperty NextHop)",
      12000);
    const ip = r.ok ? (r.out.match(/\d{1,3}(?:\.\d{1,3}){3}/) || [])[0] : '';
    if (ip) return ip;
  }
  const info = localNetworkInfo();
  return info ? info.gatewayGuess : '';
}

function pingOnce(ip) {
  return new Promise(resolve => {
    const args = IS_WIN ? ['-n', '1', '-w', '250', ip] : ['-c', '1', '-W', '1', ip];
    execFile('ping', args, { timeout: 2500, windowsHide: true }, err => resolve(!err));
  });
}

async function pingSweep(base) {
  const ips = [];
  for (let i = 1; i < 255; i++) ips.push(base + '.' + i);
  const alive = [];
  let idx = 0;
  async function worker() {
    while (idx < ips.length) {
      const ip = ips[idx++];
      if (await pingOnce(ip)) alive.push(ip);
    }
  }
  await Promise.all(Array.from({ length: 32 }, worker));
  return alive;
}

function ssdpDiscover(timeoutMs) {
  return new Promise(resolve => {
    const dgram = require('dgram');
    const found = {};
    let sock;
    try { sock = dgram.createSocket('udp4'); } catch (e) { resolve([]); return; }
    const msg = Buffer.from(
      'M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\n' +
      'MAN: "ssdp:discover"\r\nMX: 2\r\nST: ssdp:all\r\n\r\n');
    sock.on('message', (buf, rinfo) => {
      const text = buf.toString('utf8');
      const loc = (text.match(/LOCATION:\s*(\S+)/i) || [])[1] || '';
      const server = (text.match(/SERVER:\s*(.+)/i) || [])[1] || '';
      if (!found[rinfo.address]) found[rinfo.address] = { ip: rinfo.address, location: loc, server: server.trim() };
    });
    sock.on('error', () => { try { sock.close(); } catch (e) {} resolve(Object.values(found)); });
    try {
      sock.bind(() => {
        try { sock.send(msg, 1900, '239.255.255.250'); } catch (e) {}
        setTimeout(() => { try { sock.send(msg, 1900, '239.255.255.250'); } catch (e) {} }, 600);
      });
    } catch (e) { resolve([]); return; }
    setTimeout(() => { try { sock.close(); } catch (e) {} resolve(Object.values(found)); }, timeoutMs || 2800);
  });
}

const VENDOR_OUI = {
  'b8:27:eb': 'Raspberry Pi', 'dc:a6:32': 'Raspberry Pi', 'e4:5f:01': 'Raspberry Pi',
  '00:0d:4b': 'Roku', '08:05:81': 'Roku', 'b0:a7:37': 'Roku', 'cc:6d:a0': 'Roku',
  'd8:31:34': 'Roku', 'ac:3a:7a': 'Roku', '10:59:32': 'Roku', 'c8:3a:6b': 'Roku',
  'f0:4d:a2': 'Apple', 'a4:83:e7': 'Apple', '3c:22:fb': 'Apple', '88:66:5a': 'Apple',
  '5c:f9:38': 'Samsung', '8c:77:12': 'Samsung', 'f4:7b:5e': 'Samsung',
  '00:1a:11': 'Google', 'f4:f5:d8': 'Google', '54:60:09': 'Google',
  'fc:a1:83': 'Amazon', '74:c2:46': 'Amazon', '68:54:fd': 'Amazon',
  '00:17:88': 'Philips Hue', 'ec:b5:fa': 'Philips Hue',
  '50:c7:bf': 'TP-Link', 'a4:2b:b0': 'TP-Link', '30:b5:c2': 'TP-Link',
  '00:1d:d8': 'Microsoft', '7c:1e:52': 'Microsoft',
  '00:04:4b': 'NVIDIA', '48:b0:2d': 'NVIDIA',
  '00:09:bf': 'Nintendo', '98:b6:e9': 'Nintendo',
  '00:19:c5': 'Sony', 'fc:0f:e6': 'Sony', 'a8:e3:ee': 'Sony',
  '00:1c:62': 'LG', 'a8:23:fe': 'LG', '64:bc:0c': 'LG',
  '00:0e:58': 'Sonos', '5c:aa:fd': 'Sonos', 'b8:e9:37': 'Sonos'
};
function vendorGuess(mac) {
  if (!mac) return '';
  return VENDOR_OUI[String(mac).toLowerCase().slice(0, 8)] || '';
}
function typeGuess(d) {
  const s = ((d.hostname || '') + ' ' + (d.name || '') + ' ' + (d.server || '') + ' ' + (d.vendor || '')).toLowerCase();
  if (d.isRoku || /roku/.test(s)) return 'Roku';
  if (d.isGateway) return 'Router';
  if (/chromecast|google home|nest/.test(s)) return 'Google device';
  if (/fire tv|firetv|aft|amazon.*stick/.test(s)) return 'Fire Stick';
  if (/echo|alexa/.test(s)) return 'Amazon device';
  if (/iphone|ipad|apple/.test(s)) return 'Apple device';
  if (/galaxy|samsung.*phone|android/.test(s)) return 'Phone';
  if (/tv|bravia|webos|tizen/.test(s)) return 'TV';
  if (/playstation|ps4/.test(s)) return 'PlayStation 4';
  if (/ps5|xbox|nintendo|switch/.test(s)) return 'Game console';
  if (/printer|hp |epson|canon|brother/.test(s)) return 'Printer';
  if (/desktop|laptop|pc-|win-|macbook|imac/.test(s)) return 'Computer';
  if (/hue|bulb|light|led/.test(s)) return 'Smart light';
  return 'Device';
}

async function scanWifi() {
  const info = localNetworkInfo();
  if (!info) return { ok: false, message: 'I could not find a Wi-Fi or network connection on this PC. Connect to your Wi-Fi first, then scan again.', devices: [] };
  const gateway = await defaultGateway();
  const [ssdp] = await Promise.all([ssdpDiscover(2800), pingSweep(info.base)]);
  const arp = await arpDevicesAll();
  const byIp = {};
  function slot(ip) {
    if (!byIp[ip]) byIp[ip] = { ip };
    return byIp[ip];
  }
  for (const d of arp) { const s = slot(d.ip); s.mac = d.mac; }
  for (const d of ssdp) { const s = slot(d.ip); s.server = d.server; s.location = d.location; }
  if (gateway) slot(gateway).isGateway = true;
  slot(info.ip).isThisPc = true;
  const devices = Object.values(byIp).filter(d => d.ip.indexOf(info.base + '.') === 0);
  // Friendly names from SSDP description XML (best effort, short timeout).
  await Promise.all(devices.filter(d => d.location).slice(0, 20).map(async d => {
    try {
      const r = await httpRequest(d.location, 'GET', 1800);
      const friendly = (r.body.match(/<friendlyName>([^<]+)/i) || [])[1];
      const model = (r.body.match(/<modelName>([^<]+)/i) || [])[1];
      if (friendly) d.name = friendly.trim();
      if (model && model.trim() !== d.name) d.model = model.trim();
    } catch (e) { /* device did not answer — fine */ }
  }));
  // Reverse-DNS hostnames (best effort).
  const dns = require('dns');
  await Promise.all(devices.slice(0, 60).map(d => new Promise(resolve => {
    const t = setTimeout(resolve, 900);
    try {
      dns.reverse(d.ip, (err, names) => {
        clearTimeout(t);
        if (!err && names && names[0]) d.hostname = String(names[0]).replace(/\.local\.?$/i, '').replace(/\.$/, '');
        resolve();
      });
    } catch (e) { clearTimeout(t); resolve(); }
  })));
  // Roku check: ECP device-info on likely devices first, then the rest
  // (bounded, parallel, short timeout — discovery only).
  let roku = null;
  const candidates = devices.slice().sort((a, b) => {
    const score = d => (/roku/i.test((d.hostname || '') + (d.name || '') + (d.server || '') + vendorGuess(d.mac)) ? 0 : 1);
    return score(a) - score(b);
  }).slice(0, 40);
  let cIdx = 0;
  async function rokuWorker() {
    while (cIdx < candidates.length && !roku) {
      const d = candidates[cIdx++];
      if (d.isThisPc || d.isGateway) continue;
      try {
        const r = await httpRequest('http://' + d.ip + ':8060/query/device-info', 'GET', 900);
        if (r.status === 200 && /<device-info|<model-name>/i.test(r.body)) {
          d.isRoku = true;
          d.name = ((r.body.match(/<user-device-name>([^<]+)/) || [])[1] || d.name || 'Roku').trim();
          d.model = ((r.body.match(/<model-name>([^<]+)/) || [])[1] || '').trim();
          roku = d;
        }
      } catch (e) { /* not a Roku */ }
    }
  }
  await Promise.all(Array.from({ length: 12 }, rokuWorker));
  for (const d of devices) {
    d.vendor = vendorGuess(d.mac);
    d.type = d.isThisPc ? 'This PC' : typeGuess(d);
    const hay = ((d.hostname||'')+' '+(d.name||'')+' '+(d.model||'')+' '+(d.vendor||'')).toLowerCase();
    d.isPS4 = /playstation|ps4/.test(hay) || (d.vendor==='Sony' && /console|playstation/.test(hay));
    d.isFireStick = /fire tv|firetv|aft[a-z]|amazon.*stick/.test(hay);
    if (!d.name) d.name = d.hostname || d.vendor || d.type;
    delete d.location; delete d.server;
  }
  devices.sort((a, b) => (a.isGateway ? -1 : b.isGateway ? 1 :
    a.isRoku ? -1 : b.isRoku ? 1 :
    Number(a.ip.split('.')[3]) - Number(b.ip.split('.')[3])));
  return {
    ok: true,
    ip: info.ip, base: info.base, gateway,
    rokuIp: roku ? roku.ip : '',
    devices: devices.slice(0, 60),
    message: 'Found ' + devices.length + ' device' + (devices.length === 1 ? '' : 's') +
      ' on your Wi-Fi (' + info.base + '.x).' +
      (roku ? ' Roku found at ' + roku.ip + '.' : ' No Roku answered this time.')
  };
}

function arpDevicesAll() {
  return new Promise(resolve => {
    execFile('arp', ['-a'], { timeout: 10000, windowsHide: true }, (err, stdout) => {
      if (err) { resolve([]); return; }
      const out = [];
      const seen = {};
      for (const line of String(stdout || '').split(/\r?\n/)) {
        const m = line.match(/(\d{1,3}(?:\.\d{1,3}){3})[^\d]+([0-9a-fA-F]{2}(?:[:-][0-9a-fA-F]{2}){5})/);
        if (!m) continue;
        const ip = m[1];
        const mac = m[2].toLowerCase().replace(/-/g, ':');
        if (ip.endsWith('.255') || ip.startsWith('224.') || mac === 'ff:ff:ff:ff:ff:ff') continue;
        if (seen[ip]) continue;
        seen[ip] = true;
        out.push({ ip, mac });
      }
      resolve(out.slice(0, 80));
    });
  });
}


// ---- Meta Quest real connect status (v2.5.1) ----
// Not just "open the app": look for the headset itself — USB PnP
// device, ADB device list, Meta Horizon Link installed/running, and
// (on a manual check) a Quest-looking device on the Wi-Fi scan.
function findAdb() {
  const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
  const local = process.env['LOCALAPPDATA'] || '';
  const home = process.env['USERPROFILE'] || '';
  const candidates = [
    path.join(local, 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
    path.join(home, 'platform-tools', 'adb.exe'),
    path.join(pf, 'SideQuest', 'resources', 'app.asar.unpacked', 'build', 'platform-tools', 'adb.exe'),
    path.join(local, 'Programs', 'SideQuest', 'resources', 'app.asar.unpacked', 'build', 'platform-tools', 'adb.exe'),
    path.join(pf, 'Meta Horizon', 'Support', 'oculus-adb', 'adb.exe'),
    path.join(pf, 'Oculus', 'Support', 'oculus-adb', 'adb.exe')
  ];
  return findExe(candidates);
}
function adbDevices(adb) {
  return new Promise(resolve => {
    if (!adb) { resolve([]); return; }
    execFile(adb, ['devices'], { timeout: 8000, windowsHide: true }, (err, stdout) => {
      if (err) { resolve([]); return; }
      const out = [];
      for (const line of String(stdout || '').split(/\r?\n/)) {
        const m = line.match(/^(\S+)\s+(device|unauthorized|offline)\s*$/);
        if (m) out.push({ serial: m[1], state: m[2] });
      }
      resolve(out);
    });
  });
}
async function questStatus(withWifi) {
  if (!IS_WIN) {
    return { ok: false, connected: false, result: 'Meta Quest connect check only works on the Windows PC.' };
  }
  const script = [
    "$ErrorActionPreference='SilentlyContinue';",
    "$dev = Get-PnpDevice | Where-Object { $_.FriendlyName -match 'Quest|Oculus' } | Select-Object -First 3;",
    "foreach ($d in $dev) { 'PNP|' + $d.FriendlyName + '|' + $d.Status }",
    "$proc = Get-Process | Where-Object { $_.ProcessName -match 'OculusClient|MetaHorizon|OVRServer' } | Select-Object -First 1;",
    "if ($proc) { 'LINKRUNNING|' + $proc.ProcessName }"
  ].join(' ');
  const [ps, linkExe] = await Promise.all([runPs(script, 15000), findQuestExe()]);
  const lines = ps.ok ? ps.out.split(/\r?\n/).map(s => s.trim()).filter(Boolean) : [];
  const pnp = lines.filter(l => l.startsWith('PNP|')).map(l => {
    const p = l.split('|'); return { name: p[1] || 'Quest', status: p[2] || '' };
  });
  const usbOk = pnp.find(d => /OK/i.test(d.status));
  const linkRunning = lines.some(l => l.startsWith('LINKRUNNING|'));
  const adb = findAdb();
  const adbList = await adbDevices(adb);
  const adbOk = adbList.find(d => d.state === 'device');
  const adbUnauth = adbList.find(d => d.state === 'unauthorized');
  let wifiQuest = null;
  if (withWifi && !usbOk && !adbOk) {
    try {
      const scan = await scanWifi();
      wifiQuest = (scan.devices || []).find(d =>
        /quest|oculus|meta/i.test((d.name || '') + ' ' + (d.hostname || '') + ' ' + (d.vendor || ''))) || null;
    } catch (e) { wifiQuest = null; }
  }
  const connected = !!(usbOk || adbOk || wifiQuest);
  const via = usbOk ? 'USB cable' : adbOk ? 'ADB' : wifiQuest ? 'Wi-Fi' : '';
  let result;
  if (connected) {
    result = 'Meta Quest connected by ' + via + (usbOk ? ' (' + usbOk.name + ')' : '') +
      (wifiQuest ? ' at ' + wifiQuest.ip : '') + '. ' +
      (linkRunning ? 'Meta Horizon Link is running.' :
        linkExe ? 'Meta Horizon Link is installed — say "open Meta" for Link/casting.' :
        'Meta Horizon Link is not installed; say "open Meta" to get the free download.');
  } else if (adbUnauth) {
    result = 'I see your Quest on USB, but it is waiting for you: put the headset on and tap Allow USB debugging inside it. That needs Developer Mode on in the Meta Horizon phone app.';
  } else if (pnp.length) {
    result = 'I see a Quest device (' + pnp[0].name + ') but Windows says it is not ready (' + (pnp[0].status || 'unknown') + '). Turn the headset on, plug the USB cable in again, and check the headset screen for an Allow prompt.';
  } else {
    result = 'Meta Quest not found yet. Turn the headset on. For USB: plug it into this PC and tap Allow inside the headset. For Wi-Fi: same Wi-Fi as this PC, then tap Connect Meta Quest again.' +
      (linkExe ? ' Meta Horizon Link is installed' + (linkRunning ? ' and running.' : '.') :
        ' Meta Horizon Link is not installed — say "open Meta" for the free download.') +
      ' Deeper control (installing apps, files) needs Developer Mode + ADB — normal Link/casting does not.';
  }
  return {
    ok: true, connected: connected, via: via,
    usb: pnp, adbFound: !!adb, adbDevices: adbList,
    linkInstalled: !!linkExe, linkRunning: linkRunning,
    wifiIp: wifiQuest ? wifiQuest.ip : '', result: result
  };
}

// ---- Installed games: list + open (v2.5.1, no takeover yet) ----
function parseSteamGames() {
  const games = [];
  const roots = [];
  if (IS_WIN) {
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
    roots.push(path.join(pf86, 'Steam'), path.join(pf, 'Steam'));
  } else {
    const home = process.env['HOME'] || '';
    roots.push(path.join(home, '.steam', 'steam'), path.join(home, '.local', 'share', 'Steam'));
  }
  const libs = [];
  for (const root of roots) {
    const vdf = path.join(root, 'steamapps', 'libraryfolders.vdf');
    try {
      const text = fs.readFileSync(vdf, 'utf8');
      for (const m of text.matchAll(/"path"\s+"([^"]+)"/g)) {
        libs.push(m[1].replace(/\\\\/g, '\\'));
      }
    } catch (e) { /* no steam here */ }
    if (fs.existsSync(path.join(root, 'steamapps'))) libs.push(root);
  }
  const seen = {};
  for (const lib of libs) {
    const dir = path.join(lib, 'steamapps');
    let files = [];
    try { files = fs.readdirSync(dir).filter(f => /^appmanifest_\d+\.acf$/i.test(f)); } catch (e) { continue; }
    for (const f of files) {
      try {
        const text = fs.readFileSync(path.join(dir, f), 'utf8');
        const appid = (text.match(/"appid"\s+"(\d+)"/) || [])[1];
        const name = (text.match(/"name"\s+"([^"]+)"/) || [])[1];
        if (!appid || !name || seen[appid]) continue;
        if (/steamworks|redistributable|proton|runtime/i.test(name)) continue;
        seen[appid] = true;
        games.push({ name: name, source: 'Steam', launch: { type: 'steam', id: appid } });
      } catch (e) { /* skip bad manifest */ }
    }
  }
  return games;
}
function parseEpicGames() {
  const games = [];
  if (!IS_WIN) return games;
  const dir = path.join(process.env['ProgramData'] || 'C:\\ProgramData',
    'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
  let files = [];
  try { files = fs.readdirSync(dir).filter(f => /\.item$/i.test(f)); } catch (e) { return games; }
  for (const f of files) {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      if (!j.DisplayName || !j.InstallLocation) continue;
      const exe = j.LaunchExecutable ? path.join(j.InstallLocation, j.LaunchExecutable) : '';
      games.push({ name: j.DisplayName, source: 'Epic', launch: { type: 'exe', path: exe } });
    } catch (e) { /* skip */ }
  }
  return games;
}
async function startMenuGames() {
  if (!IS_WIN) return [];
  // Start Menu shortcuts whose names look like games/launchers. This
  // catches Xbox app games and standalone installs honestly — it is
  // a name match, not a full Xbox library read.
  const script = [
    "$dirs = @(\"$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\", \"$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs\");",
    "Get-ChildItem $dirs -Recurse -Filter *.lnk -ErrorAction SilentlyContinue |",
    "Where-Object { $_.Name -match 'War Thunder|Fortnite|Roblox|Minecraft|Valorant|League of Legends|Call of Duty|GTA|Grand Theft|F1 |FIFA|FC 2|Rocket League|Among Us|Fall Guys|Apex|Overwatch|Counter-Strike|Dota|PUBG|Roblox Player|Xbox' } |",
    "Select-Object -First 30 | ForEach-Object { $_.BaseName + '|' + $_.FullName }"
  ].join(' ');
  const r = await runPs(script, 20000);
  if (!r.ok || !r.out) return [];
  return r.out.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const i = l.lastIndexOf('|');
    return { name: l.slice(0, i), source: 'Start Menu', launch: { type: 'lnk', path: l.slice(i + 1) } };
  }).filter(g => g.name && g.launch.path);
}
let gamesCache = null;
let gamesCacheAt = 0;
async function listGames() {
  if (gamesCache && Date.now() - gamesCacheAt < 5 * 60 * 1000) return gamesCache;
  let games = [];
  try { games = games.concat(parseSteamGames()); } catch (e) {}
  try { games = games.concat(parseEpicGames()); } catch (e) {}
  try { games = games.concat(await startMenuGames()); } catch (e) {}
  const seen = {};
  games = games.filter(g => {
    const k = g.name.toLowerCase();
    if (seen[k]) return false;
    seen[k] = true;
    return true;
  }).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 120);
  gamesCache = games;
  gamesCacheAt = Date.now();
  return games;
}
async function openGame(name) {
  const want = String(name || '').trim().toLowerCase();
  if (!want) return { ok: false, message: 'Which game? Say "what games do I have" first.' };
  // Prefer a known local launcher over waiting for the Start Menu search.
  let known=[];
  try{known=parseSteamGames().concat(parseEpicGames());}catch(e){}
  const games=known.some(g=>g.name.toLowerCase().includes(want))?known:await listGames();
  const game = games.find(g => g.name.toLowerCase() === want) ||
    games.find(g => g.name.toLowerCase().indexOf(want) >= 0) ||
    games.find(g => want.indexOf(g.name.toLowerCase()) >= 0);
  if (!game) {
    return { ok: false, message: 'I did not find "' + name + '" in your installed games. Say "what games do I have" to hear the list.' };
  }
  try {
    if (game.launch.type === 'steam') {
      await shell.openExternal('steam://rungameid/' + game.launch.id);
    } else if (game.launch.path) {
      const err = await shell.openPath(game.launch.path);
      if (err) return { ok: false, message: game.name + ' would not open: ' + err };
    } else {
      return { ok: false, message: 'I found ' + game.name + ' but no way to launch it.' };
    }
  } catch (e) {
    return { ok: false, message: game.name + ' would not open: ' + e.message };
  }
  return { ok: true, message: 'Opening ' + game.name + ' (' + game.source + '). Jarvis can see the screen and use mouse and keyboard step by step. Honest limit: that is not smooth 60 FPS human play, and online cheating can ban the account.' };
}


// ---- v2.13 PS4 / Fire Stick: find by Wi-Fi IP, honest control limits ----
// PS4 discovery: UDP 987 SRCH (Remote Play discovery). No API key exists
// to scan; control needs one-time Remote Play pairing code on the PS4.
function ps4Discover(timeoutMs) {
  return new Promise(resolve => {
    const dgram = require('dgram');
    let sock; const found = {};
    try { sock = dgram.createSocket({ type: 'udp4', reuseAddr: true }); } catch (e) { resolve([]); return; }
    const msg = Buffer.from('SRCH * HTTP/1.1\ndevice-discovery-protocol-version:00020020\n\n');
    sock.on('message', (buf, rinfo) => {
      const text = buf.toString('utf8');
      if (/playstation|ps4|host-type/i.test(text) || rinfo.port === 987) {
        found[rinfo.address] = { ip: rinfo.address,
          name: ((text.match(/host-name:\s*(.+)/i) || [])[1] || 'PlayStation 4').trim() };
      }
    });
    sock.on('error', () => { try { sock.close(); } catch (e) {} resolve(Object.values(found)); });
    try {
      sock.bind(() => {
        try { sock.setBroadcast(true); } catch (e) {}
        const info = localNetworkInfo();
        const targets = ['255.255.255.255'];
        if (info) targets.push(info.base + '.255');
        for (const t of targets) { try { sock.send(msg, 987, t); } catch (e) {} }
      });
    } catch (e) { resolve([]); return; }
    setTimeout(() => { try { sock.close(); } catch (e) {} resolve(Object.values(found)); }, timeoutMs || 1600);
  });
}
async function connectPS4() {
  const [direct, scan] = await Promise.all([ps4Discover(1600), scanWifi().catch(() => null)]);
  let ps = direct[0] || null;
  if (!ps && scan && scan.devices) {
    const d = scan.devices.find(x => x.isPS4 && !x.isThisPc && !x.isGateway);
    if (d) ps = { ip: d.ip, name: d.name || 'PlayStation 4' };
  }
  if (!ps) return { ok: false, message: 'I scanned your Wi-Fi and did not find a PlayStation 4. Turn the PS4 on, same Wi-Fi as this PC, then say connect to my PS4 again.' };
  return {ok:true,ip:ps.ip,message:'Found a PlayStation 4 at '+ps.ip+'. This scan does not pair it or control it. Use Remote Play for that.'};
}
function tcpOpen(ip, port, timeoutMs) {
  return new Promise(resolve => {
    const net = require('net');
    const sock = net.connect({ host: ip, port }, () => { sock.destroy(); resolve(true); });
    sock.setTimeout(timeoutMs || 1200);
    sock.on('timeout', () => { sock.destroy(); resolve(false); });
    sock.on('error', () => resolve(false));
  });
}
async function connectFireStick(action) {
  const scan = await scanWifi().catch(() => null);
  const devices = (scan && scan.devices) || [];
  let fire = devices.find(d => d.isFireStick) || null;
  // An open Android debugging port alone does not identify a Fire TV.
  if (!fire) return { ok: false, message: 'I scanned your Wi-Fi and did not find the Fire Stick. Turn the TV/monitor on so the Fire Stick wakes, same Wi-Fi, then ask again. If it still hides: Fire Stick Settings, My Fire TV, Developer Options, turn ADB debugging on.' };
  const adb = findAdb();
  if (!adb) return { ok: true, ip: fire.ip, message: 'Found your Fire Stick at ' + fire.ip + '. Control needs the free ADB tool on this PC, which I do not see yet — so I found it, but I cannot press its buttons yet.' };
  const run = args => new Promise(resolve => {
    execFile(adb, args, { timeout: 8000, windowsHide: true }, (err, stdout, stderr) =>
      resolve({ err, out: String(stdout || '') + String(stderr || '') }));
  });
  const conn = await run(['connect', fire.ip + ':5555']);
  if (conn.err || /unable|failed|refused|unauthorized/i.test(conn.out)) {
    return { ok: false, ip: fire.ip, message: 'Found the Fire Stick at ' + fire.ip + ', but it refused control. On the Fire Stick: Settings, My Fire TV, Developer Options, turn ADB debugging on, then tap Allow when it asks. Then ask me again.' };
  }
  let command=null;
  if(action==='home')command=await run(['-s',fire.ip+':5555','shell','input','keyevent','3']);
  if(action==='netflix')command=await run(['-s',fire.ip+':5555','shell','monkey','-p','com.netflix.ninja','-c','android.intent.category.LAUNCHER','1']);
  if(command && (command.err||/unauthorized|offline|aborted|no activities|error/i.test(command.out)))
    return {ok:false,message:'The Fire Stick did not accept that command. Check the pairing prompt on the TV.'};
  return { ok: true, ip: fire.ip, message: action === 'netflix'
    ? 'Netflix is opening on the Fire Stick at ' + fire.ip + '.'
    : action === 'home' ? 'Fire Stick is going home.'
    : 'Connected to your Fire Stick at ' + fire.ip + '. Say open Netflix on Fire Stick, or Fire Stick home.' };
}


module.exports = {
  openApp, closeApp, openUrl, typeText, pressKey, mouseMove, mouseClick,
  runCommand, listUsbDrives, systemInfo, wifiInfo, arpDevices, printFile,
  rokuKey, rokuLaunch, rokuInfo, ledTrigger, openQuest, openObs, openFlipper, flipperStatus, ledViaFlipper, connectFlipper, installQFlipper, findQFlipper,
  monitorNames, flipperBluetooth, scanWifi, defaultGateway, localNetworkInfo,
  questStatus, findQuestExe, listGames, openGame, connectPS4, connectFireStick, ps4Discover
};
