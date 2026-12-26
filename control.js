'use strict';
/*
 * control.js — PC control helpers for Jarvis (main process, Windows).
 *
 * Everything runs through short PowerShell commands. The tool set is
 * deliberately small and safe: open apps/URLs, type text, press keys,
 * move/click the mouse. There is NO shell-command tool and NO file
 * deletion — the AI can never run arbitrary commands.
 *
 * On non-Windows platforms every function returns a clear failure string
 * (used by the headless verification on Linux).
 */
const { execFile } = require('child_process');
const { shell } = require('electron');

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
  'visual studio code': 'code'
};

async function openApp(name) {
  const raw = String(name || '').trim();
  if (!raw) return { ok: false, result: 'No app name was given.' };
  const key = raw.toLowerCase();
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

module.exports = { openApp, openUrl, typeText, pressKey, mouseMove, mouseClick };
