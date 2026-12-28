'use strict';
/*
 * whisper.js — Jarvis's own ears. Free forever, NO API key, NO payment.
 * whisper.cpp (free open source) turns speech into words ON this PC,
 * offline after one download. Electron's built-in speech recognition
 * needs a Google key and fails silently in most Electron apps — that
 * is why saying "hello" did nothing. This replaces it for real.
 *
 * One-time download (only after the user taps Yes):
 *   - whisper.cpp Windows program ~9 MB (official GitHub release
 *     ggml-org/whisper.cpp, whisper-bin-x64.zip)
 *   - base.en ears model ~142 MB (Hugging Face ggerganov/whisper.cpp)
 * Total about 151 MB, stored in Electron userData/whisper.
 * Windows only for now; other systems keep typing + mic level.
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const { spawn } = require('child_process');

const MODEL_NAME = 'ggml-base.en.bin';
const MODEL_URL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/' + MODEL_NAME;
const FALLBACK_ZIP = 'https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip';
const DOWNLOAD_MB = 151;

function paths(userDataDir) {
  const root = path.join(userDataDir, 'whisper');
  return {
    root: root,
    binDir: path.join(root, 'Release'),
    exe: path.join(root, 'Release', 'whisper-cli.exe'),
    exeAlt: path.join(root, 'whisper-cli.exe'),
    model: path.join(root, MODEL_NAME)
  };
}
function fileOk(p, min) { try { return fs.statSync(p).size >= (min || 1); } catch (e) { return false; } }
function exePath(p) {
  if(process.platform==='win32')return fileOk(p.exe,100000)?p.exe:fileOk(p.exeAlt,100000)?p.exeAlt:'';
  const dirs=['/opt/homebrew/bin','/usr/local/bin','/usr/bin',path.join(require('os').homedir(),'.local','bin'),p.root];
  for(const dir of dirs){
    const file=path.join(dir,'whisper-cli');
    try{fs.accessSync(file,fs.constants.X_OK);if(fs.statSync(file).isFile())return file;}catch(e){}
  }
  return '';
}

function status(userDataDir) {
  const p = paths(userDataDir);
  const supported=process.platform==='win32' || !!exePath(p);
  const installed = supported && !!exePath(p) && fileOk(p.model, 100000000);
  return {
    installed: installed,
    supported: supported,
    downloadMb: DOWNLOAD_MB,
    message: installed
      ? 'Listening is ready on this PC. Free forever, no key, works offline.'
      : supported
        ? 'Listening is not downloaded yet. One free download, about ' + DOWNLOAD_MB +
          ' MB, then Jarvis hears you offline forever. No key, no payment.'
        : 'Install whisper-cli to enable offline voice input on this platform.'
  };
}

function download(url, dest, onProgress) {
  return new Promise((resolve, reject) => {
    const tmp = dest + '.part';
    const get = (u, hops) => {
      if (hops > 8) { reject(new Error('Too many redirects.')); return; }
      https.get(u, { headers: { 'User-Agent': 'Jarvis' } }, res => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          get(new URL(res.headers.location, u).toString(), hops + 1);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error('Download failed (HTTP ' + res.statusCode + ').'));
          return;
        }
        const total = Number(res.headers['content-length']) || 0;
        let got = 0;
        const out = fs.createWriteStream(tmp);
        res.on('data', c => {
          got += c.length;
          if (onProgress && total) onProgress(Math.min(1, got / total));
        });
        res.pipe(out);
        out.on('finish', () => out.close(() => {
          try { fs.renameSync(tmp, dest); resolve(got); } catch (e) { reject(e); }
        }));
        out.on('error', reject);
        res.on('error', reject);
      }).on('error', reject);
    };
    get(url, 0);
  });
}

function run(cmd, args, opts) {
  opts={...opts,windowsHide:true};
  return new Promise(resolve => {
    let out = '', err = '', child;
    try { child = spawn(cmd, args, opts || {}); }
    catch (e) { resolve({ ok: false, out: '', err: e.message }); return; }
    const timer = setTimeout(() => { try { child.kill(); } catch (e) {} }, (opts && opts.timeoutMs) || 120000);
    if (child.stdout) child.stdout.on('data', d => { out += d; });
    if (child.stderr) child.stderr.on('data', d => { err += d; });
    child.on('error', e => { clearTimeout(timer); resolve({ ok: false, out: out, err: err + e.message }); });
    child.on('close', code => { clearTimeout(timer); resolve({ ok: code === 0, code: code, out: out, err: err }); });
  });
}

// Find whisper-bin-x64.zip in the newest ggml-org release that has it.
function latestZipUrl() {
  return new Promise(resolve => {
    https.get('https://api.github.com/repos/ggml-org/whisper.cpp/releases?per_page=10',
      { headers: { 'User-Agent': 'Jarvis', Accept: 'application/vnd.github+json' } }, res => {
        let body = '';
        res.on('data', c => { body += c; });
        res.on('end', () => {
          try {
            const rels = JSON.parse(body);
            for (const rel of rels) {
              const asset = (rel.assets || []).find(a => a.name === 'whisper-bin-x64.zip');
              if (asset) { resolve(asset.browser_download_url); return; }
            }
          } catch (e) { /* fall through */ }
          resolve(FALLBACK_ZIP);
        });
      }).on('error', () => resolve(FALLBACK_ZIP));
  });
}

let installing = false;
async function install(userDataDir, onProgress) {
  const say = t => { if (onProgress) onProgress(t); };
  if (installing) return { ok: false, message: 'Listening is already downloading. Wait for it to finish.' };
  const p=paths(userDataDir);
  if(process.platform!=='win32'&&!exePath(p))return {ok:false,message:'Install whisper-cli and restart to enable speech input.'};
  installing = true;
  try {
    fs.mkdirSync(p.root, { recursive: true });
    if (!exePath(p)) {
      say('Downloading the free listening program (about 9 MB)…');
      const archive = path.join(p.root, 'whisper-bin-x64.zip');
      await download(await latestZipUrl(), archive,
        f => say('Downloading the free listening program… ' + Math.round(f * 100) + '%'));
      say('Opening the listening program…');
      const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        'Expand-Archive -LiteralPath "' + archive + '" -DestinationPath "' + p.root + '" -Force'],
        { timeoutMs: 180000, windowsHide:true });
      try { fs.unlinkSync(archive); } catch (e) {}
      if (!r.ok || !exePath(p)) {
        return { ok: false, message: 'The listening program downloaded but would not open. Check the internet and try again in Settings, Voice, Microphone.' };
      }
    }
    if (!fileOk(p.model, 100000000)) {
      say('Downloading Jarvis ears (about 142 MB)…');
      await download(MODEL_URL, p.model,
        f => say('Downloading Jarvis ears… ' + Math.round(f * 100) + '%'));
    }
    if (!status(userDataDir).installed) {
      return { ok: false, message: 'The listening download did not finish clean. Try again in Settings, Voice, Microphone.' };
    }
    say('Listening ready. Say hello.');
    return { ok: true, message: 'Listening is ready. Free forever, no key. Say hello and Jarvis answers.' };
  } catch (e) {
    return { ok: false, message: 'The listening download failed: ' + e.message + ' Check the internet and try again in Settings, Voice, Microphone.' };
  } finally {
    installing = false;
  }
}

let seq = 0;
// wavBase64: 16 kHz mono 16-bit WAV made in the renderer.
async function transcribe(userDataDir, wavBase64) {
  const p = paths(userDataDir);
  if (!status(userDataDir).installed) {
    return { ok: false, notInstalled: true, message: 'Listening is still setting up in the background. Wait a little, then say hello again.' };
  }
  const buf = Buffer.from(String(wavBase64 || ''), 'base64');
  if (buf.length < 4000 || buf.length > 8 * 1024 * 1024) {
    return { ok: false, message: 'That was too short to hear. Say it again a little louder.' };
  }
  const wav = path.join(p.root, 'hear-' + process.pid + '-' + (++seq) + '.wav');
  try {
    await fs.promises.writeFile(wav, buf);
    const exe = exePath(p);
    const threads = Math.max(1, Math.min(4, require('os').cpus().length - 1));
    const r = await run(exe, ['-m', p.model, '-f', wav, '-nt', '-np', '-l', 'en', '-t', String(threads), '-bs', '1', '-bo', '1'],
      { cwd: path.dirname(exe), windowsHide:true, timeoutMs: 8000 });
    const text = String(r.out || '')
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!r.ok && !text) {
      return { ok: false, message: 'Jarvis ears could not read that sound. Try again, or type instead.' };
    }
    return { ok: true, text: text };
  } finally {
    await fs.promises.unlink(wav).catch(() => {});
  }
}

module.exports = { status, install, transcribe, paths, DOWNLOAD_MB, MODEL_NAME };
