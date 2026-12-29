'use strict';
/*
 * Local speech. Electron starts the Kokoro engine in its own process.
 * The separate Piper download is the offline backup. Model files live
 * in the app profile, outside the installation directory.
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const { spawn } = require('child_process');

const PIPER_RELEASE = '2023.11.14-2';
// 10 man voices to choose from. Only the chosen one downloads
// (about 61 MB each) — never all ten. Natural, not too deep.
const VOICES = [
  { id: 'ryan',      name: 'Ryan',      desc: 'natural man (recommended)', file: 'en_US-ryan-medium',         dir: 'ryan/medium' },
  { id: 'danny',     name: 'Danny',     desc: 'young friendly man',        file: 'en_US-danny-low',           dir: 'danny/low' },
  { id: 'bryce',     name: 'Bryce',     desc: 'clear man',                 file: 'en_US-bryce-medium',        dir: 'bryce/medium' },
  { id: 'joe',       name: 'Joe',       desc: 'warm man',                  file: 'en_US-joe-medium',          dir: 'joe/medium' },
  { id: 'john',      name: 'John',      desc: 'calm man',                  file: 'en_US-john-medium',         dir: 'john/medium' },
  { id: 'kusal',     name: 'Kusal',     desc: 'soft man',                  file: 'en_US-kusal-medium',        dir: 'kusal/medium' },
  { id: 'norman',    name: 'Norman',    desc: 'older man',                 file: 'en_US-norman-medium',       dir: 'norman/medium' },
  { id: 'sam',       name: 'Sam',       desc: 'relaxed man',               file: 'en_US-sam-medium',          dir: 'sam/medium' },
  { id: 'hfc_male',  name: 'HFC Male',  desc: 'strong man',                file: 'en_US-hfc_male-medium',     dir: 'hfc_male/medium' },
  { id: 'reza',      name: 'Reza',      desc: 'smooth man',                file: 'en_US-reza_ibrahim-medium', dir: 'reza_ibrahim/medium' }
];
const VOICE_BASE = 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_US/';
function voiceById(id) {
  for (const v of VOICES) if (v.id === id) return v;
  return VOICES[0];
}
const DOWNLOAD_MB = 86; // honest total: ~22 MB program + ~61 MB voice + config

function assetFor(platform, arch) {
  if (platform === 'win32') return 'piper_windows_amd64.zip';
  if (platform === 'darwin') return arch === 'arm64' ? 'piper_macos_aarch64.tar.gz' : 'piper_macos_x64.tar.gz';
  if (platform === 'linux') return arch === 'arm64' ? 'piper_linux_aarch64.tar.gz' : 'piper_linux_x86_64.tar.gz';
  return null;
}

function paths(userDataDir, voiceId) {
  const root = path.join(userDataDir, 'piper');
  const exeName = process.platform === 'win32' ? 'piper.exe' : 'piper';
  const v = voiceById(voiceId);
  return {
    root: root,
    binDir: path.join(root, 'piper'),
    exe: path.join(root, 'piper', exeName),
    voice: v,
    model: path.join(root, v.file + '.onnx'),
    modelJson: path.join(root, v.file + '.onnx.json')
  };
}

function fileOk(p, minBytes) {
  try { return fs.statSync(p).size >= (minBytes || 1); } catch (e) { return false; }
}

function status(userDataDir, voiceId) {
  const p = paths(userDataDir, voiceId);
  const programReady = fileOk(p.exe, 100000);
  const installed = programReady && fileOk(p.model, 10000000) && fileOk(p.modelJson, 100);
  const downloaded = VOICES.filter(v => {
    const q = paths(userDataDir, v.id);
    return fileOk(q.model, 10000000) && fileOk(q.modelJson, 100);
  }).map(v => v.id);
  return {
    installed: installed,
    programReady: programReady,
    supported: !!assetFor(process.platform, process.arch),
    voiceId: p.voice.id,
    voice: p.voice.name + ' — ' + p.voice.desc,
    voices: VOICES.map(v => ({ id: v.id, name: v.name, desc: v.desc,
      downloaded: downloaded.indexOf(v.id) >= 0 })),
    downloaded: downloaded,
    downloadMb: programReady ? 61 : DOWNLOAD_MB,
    message: installed
      ? p.voice.name + ' voice is ready on this PC. Free forever, no key, works offline.'
      : p.voice.name + ' voice is not downloaded yet. One free download, about ' +
        (programReady ? 61 : DOWNLOAD_MB) + ' MB, then it works offline forever. No key, no payment.'
  };
}

// Download one file, following redirects (GitHub/Hugging Face both
// redirect to a CDN). Progress callback gets 0..1 when size is known.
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
        out.on('finish', () => {
          out.close(() => {
            try { fs.renameSync(tmp, dest); resolve(got); }
            catch (e) { reject(e); }
          });
        });
        out.on('error', reject);
        res.on('error', reject);
      }).on('error', reject);
    };
    get(url, 0);
  });
}

function run(cmd, args, opts) {
  return new Promise(resolve => {
    let out = '', err = '';
    let child;
    try { child = spawn(cmd, args, opts || {}); }
    catch (e) { resolve({ ok: false, out: '', err: e.message }); return; }
    const timer = setTimeout(() => { try { child.kill(); } catch (e) {} }, (opts && opts.timeoutMs) || 120000);
    if (child.stdout) child.stdout.on('data', d => { out += d; });
    if (child.stderr) child.stderr.on('data', d => { err += d; });
    child.on('error', e => { clearTimeout(timer); resolve({ ok: false, out: out, err: err + e.message }); });
    child.on('close', code => { clearTimeout(timer); resolve({ ok: code === 0, code: code, out: out, err: err }); });
    if (opts && opts.input != null && child.stdin) {
      child.stdin.write(opts.input);
      child.stdin.end();
    }
  });
}

let installing = false;
async function install(userDataDir, onProgress, voiceId) {
  const say = t => { if (onProgress) onProgress(t); };
  if (installing) return { ok: false, message: 'The human voice is already downloading. Wait for it to finish.' };
  const asset = assetFor(process.platform, process.arch);
  if (!asset) return { ok: false, message: 'The free human voice is not available for this kind of computer yet. The normal voice still works.' };
  const p = paths(userDataDir, voiceId);
  installing = true;
  try {
    fs.mkdirSync(p.root, { recursive: true });
    if (!fileOk(p.exe, 100000)) {
      say('Downloading the free voice program (about 22 MB)…');
      const archive = path.join(p.root, asset);
      await download('https://github.com/rhasspy/piper/releases/download/' +
        PIPER_RELEASE + '/' + asset, archive,
        f => say('Downloading the free voice program… ' + Math.round(f * 100) + '%'));
      say('Opening the voice program…');
      let r;
      if (process.platform === 'win32') {
        r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
          'Expand-Archive -LiteralPath "' + archive + '" -DestinationPath "' + p.root + '" -Force'],
          { timeoutMs: 180000 });
      } else {
        r = await run('tar', ['-xzf', archive, '-C', p.root], { timeoutMs: 180000 });
      }
      try { fs.unlinkSync(archive); } catch (e) {}
      if (!r.ok || !fileOk(p.exe, 100000)) {
        return { ok: false, message: 'The backup speech program could not start. Check the download and reopen Jarvis.' };
      }
      if (process.platform !== 'win32') { try { fs.chmodSync(p.exe, 0o755); } catch (e) {} }
    }
    if (!fileOk(p.model, 10000000)) {
      say('Downloading the ' + p.voice.name + ' man voice (about 61 MB)…');
      await download(VOICE_BASE + p.voice.dir + '/' + p.voice.file + '.onnx', p.model,
        f => say('Downloading the ' + p.voice.name + ' man voice… ' + Math.round(f * 100) + '%'));
    }
    if (!fileOk(p.modelJson, 100)) {
      await download(VOICE_BASE + p.voice.dir + '/' + p.voice.file + '.onnx.json', p.modelJson, null);
    }
    const st = status(userDataDir, p.voice.id);
    if (!st.installed) {
      return { ok: false, message: 'The voice download did not finish clean. Jarvis retries by himself.' };
    }
    say('Human voice ready.');
    return { ok: true, message: p.voice.name + ' voice is ready. Free forever, no key. Jarvis will sound human now.' };
  } catch (e) {
    return { ok: false, message: 'The voice download failed: ' + e.message + ' Check your internet connection and reopen Jarvis.' };
  } finally {
    installing = false;
  }
}

let synthSeq = 0;
async function synthesize(userDataDir, text, rate, voiceId) {
  const p = paths(userDataDir, voiceId);
  const clean = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
  if (!clean) return { ok: false, message: 'Nothing to say.' };
  if (!status(userDataDir, p.voice.id).installed) {
    return { ok: false, notInstalled: true, message: 'The human voice is not downloaded yet.' };
  }
  const wav = path.join(p.root, 'say-' + process.pid + '-' + (++synthSeq) + '.wav');
  // Piper length_scale: bigger = slower. rate 0.95 -> about 1.05.
  const lengthScale = Math.min(1.6, Math.max(0.6, 1 / (Number(rate) || 1.06)));
  const r = await run(p.exe, [
    '--model', p.model,
    '--output_file', wav,
    '--length_scale', lengthScale.toFixed(2),
    '--sentence_silence', '0.15'
  ], { input: clean + '\n', cwd: p.binDir, timeoutMs: 15000 });
  try {
    if (!r.ok || !fileOk(wav, 1000)) {
      return { ok: false, message: 'The human voice could not speak that. Using the normal voice.' };
    }
    const buf = await fs.promises.readFile(wav);
    return { ok: true, base64: buf.toString('base64'), mime: 'audio/wav' };
  } finally {
    await fs.promises.unlink(wav).catch(()=>{});
  }
}

// Generate a mono WAV off the UI thread. Keep a little air around words,
// but trim long leading / trailing padding between streamed sentences.
function speechWav(samples, sampleRate){
  if(!samples || !samples.length || samples.length>sampleRate*45)throw Error('No usable speech');
  let a=0,b=samples.length;
  while(a<b && Math.abs(samples[a])<.001)a++;
  while(b>a && Math.abs(samples[b-1])<.001)b--;
  if(a===b)throw Error('Silent speech');
  a=Math.max(0,a-Math.round(sampleRate*.025));
  b=Math.min(samples.length,b+Math.round(sampleRate*.095));
  const n=b-a, wav=Buffer.alloc(44+n*2);
  wav.write('RIFF',0);wav.writeUInt32LE(36+n*2,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(sampleRate,24);wav.writeUInt32LE(2*sampleRate,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(n*2,40);
  for(let i=0;i<n;i++){
    const value=Math.min(1,Math.max(-1,samples[a+i]));
    wav.writeInt16LE(Math.round(value*(value<0?32768:32767)),44+i*2);
  }
  return wav.toString('base64');
}
function startSpeechEngine(port){
  let model,queue=Promise.resolve();
  async function runJob(task){
    if(task.type==='load'){
      const runtime=require('@huggingface/transformers');
      const {KokoroTTS}=require('kokoro-js');
      await fs.promises.mkdir(task.cache,{recursive:true});
      runtime.env.cacheDir=task.cache;
      runtime.env.allowLocalModels=false;
      runtime.env.useFSCache=true;
      model=await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{
        dtype:'q8',device:'cpu',cache_dir:task.cache
      });
      port.postMessage({id:task.id,ok:true});return;
    }
    if(!model || task.expires<Date.now())throw Error('Expired voice request');
    const speech=await model.generate(task.text,{voice:task.voice,speed:task.speed});
    const base64=speechWav(speech.audio,speech.sampling_rate||24000);
    port.postMessage({id:task.id,ok:true,base64});
  }
  port.on('message',event=>{
    const task=event.data;
    queue=queue.then(()=>runJob(task)).catch(()=>port.postMessage({id:task.id,ok:false}));
  });
}
if(process.parentPort)startSpeechEngine(process.parentPort);

module.exports = { status, install, synthesize, paths, assetFor, voiceById, VOICES, DOWNLOAD_MB };
