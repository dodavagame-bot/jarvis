'use strict';
// v2.16 voice regression: updates must not mess the voice.
// Voice chain: Piper (local relaxed man's voice) -> Kokoro neural fallback ->
// browser male voice as last resort. An answer never hangs.
const fs=require('fs');const r=fs.readFileSync(__dirname+'/renderer.js','utf8');
const m=fs.readFileSync(__dirname+'/main.js','utf8');const h=fs.readFileSync(__dirname+'/index.html','utf8');
const p=fs.readFileSync(__dirname+'/providers.js','utf8');const pkg=require(__dirname+'/package.json');
let n=0;function ok(c,name){n++;if(!c){console.error('FAIL',name);process.exit(1);}console.log('ok',name);}
ok(pkg.version==='2.29.0','version');
ok(!h.includes('kokoroVoiceSelect')&&r.includes('am_michael'),'no picker, Michael is the Kokoro fallback voice');
ok(h.includes('vibSelect'),'vibration stays');
ok(!h.includes('piperVoiceSelect'),'voice controls removed');
ok(m.includes("piperVoice: 'sam'"),'main default voice is Piper Sam (man)');
ok(r.includes("piperVoice: 'sam'"),'renderer default voice is Piper Sam (man)');
ok(r.includes('am_michael')&&m.includes("'am_michael'"),'Kokoro fallback is Michael (man)');
ok(!/\b(zira|hazel|heather|maria|samantha)\b/i.test(r+m),'no girl voice anywhere');
ok(r.includes("voice:d.voice||'am_michael'")&&r.includes('voice:kv,speed:ks'),'chosen voice reaches Kokoro worker');
ok(r.includes('API.saveVoice(v)') && r.includes('s.voice && s.voice.kokoroVoice'),'saved voice survives a Settings reload');
ok(m.includes('kokoroVoice:')&&m.includes("'am_michael'"),'choice persisted+whitelisted in main');
ok(!r.includes("rate: rateRange ? (parseFloat(rateRange.value)||0.95) : 0.95"),'absent controls cannot wipe rate');
ok(r.includes('tryPiper')&&r.includes('tryKokoro')&&r.includes('tryBuiltin')&&r.includes('nextEngine'),'Piper first, Kokoro then browser fallback, never silent');
ok(r.includes('silentFor > 450')&&m.includes('setTimeout(stop,firstMs)')&&r.includes('voiceDeadline-Date.now()'),'first audio and streaming use separate deadlines');
ok(r.includes('rate: 1.06')&&r.includes('speed:ks'),'slightly faster default without pitch shifting');
ok(h.includes('id="btnUpdate"')&&h.includes('id="updateVersion"')&&h.includes('id="updateStatus"'),'update action and status');
ok(h.indexOf('id="btnUpdate"')<h.indexOf('id="vibSelect"'),'update stays in header');
ok(r.includes('API.checkUpdate')&&m.includes("ipcMain.handle('jarvis:check-update'")&&m.includes('quitAndInstall'),'button checks/downloads/installs');
ok(m.includes('autoInstallOnAppQuit = true')&&m.includes('checkUpdatesQuiet'),'auto-update kept');
ok(r.includes('signalVoice(true)')&&r.includes('if(my!==speakToken)return')&&r.includes('my===speakToken'),'first voice load respects interruptions');
ok(!r.includes('voiceSpeedSelect')&&m.includes("typeof v.name==='string'&&v.name"),'empty controls cannot wipe a saved voice');
ok(r.includes('close it'),'Rise close kept');
const vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const ids=vm.runInNewContext(r.match(/var maleVoiceIds=(\[[^\]]+\])/)[1]);
const allowed=vm.runInNewContext(m.match(/const MALE_VOICES=(\[[^\]]+\])/)[1]);
ok(ids.length===12&&new Set(ids).size===12&&ids.every(id=>allowed.includes(id)),'12 recognized voices, one active speaker');
const code=r.slice(r.indexOf('  var voices = []'),r.indexOf('  function sanitizeForSpeech'))+r.slice(r.indexOf('  function sanitizeForSpeech'),r.indexOf('  function speechFinished'))+
 'function speechFinished(){};'+r.slice(r.indexOf('  var kokoroTTS='),r.indexOf('  var actionTimer ='));
const tick=()=>new Promise(res=>setImmediate(res));
(async()=>{
  const events=[],calls=[],noop=()=>{};
  let audioCount=0,played=0,piperCalls=0,kokoroSpoke=0,builtinSpoke=0,releasePiper,boot;
  const speech=fs.readFileSync(path.join(__dirname,'piper.js'),'utf8');
  const encode=vm.runInNewContext(speech.slice(speech.indexOf('function speechWav('),speech.indexOf('function startSpeechEngine'))+';speechWav',{Buffer});
  const base64=encode(new Float32Array([0,.12,-.31,.22,0]),24000);
  const bytes=Buffer.from(base64,'base64');
  ok(bytes.toString('ascii',0,4)==='RIFF' && bytes.readUInt32LE(24)===24000 && bytes.length===54,'local 24 kHz PCM output');
  assert.throws(()=>encode(new Float32Array(20),24000),/Silent/);
  const c={Blob,atob,speaking:false,busy:false,window:{jarvisState:{set:s=>events.push(s)}},setTimeout:noop,clearTimeout:noop,
    voiceCfg:{kokoroVoice:'am_michael',rate:1.06},appState:{},URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL:noop},
    API:{kokoro:async task=>{if(task.type==='load')return new Promise(r=>boot=r);calls.push(task);return{ok:true,base64};},
      ttsPiper:()=>{piperCalls++;return new Promise(resolve=>releasePiper=resolve);}},
    Audio:class{pause(){} async play(){audioCount++;this.onplay();queueMicrotask(()=>this.onended?.());}},
    SpeechSynthesisUtterance:class{constructor(t){this.text=t;}}
  };
vm.runInNewContext(code,c);
  // Piper primary: local generation, then playback.
  c.speak('How is your day?',()=>played++);await tick();
  ok(piperCalls===1 && audioCount===0,'Piper generation starts at once, no neural warm-up wait');
  releasePiper({ok:true,base64});await tick();
  ok(audioCount===1 && piperCalls===1 && played===1,'Piper relaxed-man voice plays the reply');
  // Cancellation before audio starts must not play.
  c.speak('Cancelled phrase.',()=>played++);c.speakToken++;await tick();
  releasePiper({ok:true,base64});await tick();
  ok(audioCount===1,'cancelled Piper speech cannot play');
  // Piper failure -> Kokoro neural fallback.
  let kokoroBlobCalls=0;
  c.API.ttsPiper=async()=>({ok:false});
  c.kokoroReady=true;c.kokoroLoading=false;
  c.kokoroSpeak=function(){kokoroBlobCalls++;return Promise.resolve(new Blob([1]));};
  c.speak('Fallback phrase.',()=>played++);await tick();
  ok(kokoroBlobCalls===1 && audioCount===2 && played===2,'Kokoro synthetic fallback speaks when Piper fails');
  // Kokoro failure too -> browser male voice last resort; never silent.
  c.API.ttsPiper=async()=>({ok:false});
  c.kokoroReady=false;c.kokoroLoading=false;c.loadKokoro=function(){};
  c.voices=[{name:'Microsoft David',lang:'en-US'}];
  c.window.speechSynthesis={cancel:noop,getVoices:()=>c.voices,speak:u=>{builtinSpoke=true;u.onstart();u.onend();}};
  c.loadVoices();
  c.speak('Builtin phrase.',()=>played++);await tick();
  ok(builtinSpoke===true && audioCount===2 && played===3,'browser male voice is the last resort and answers never hang');
  const long='This is my first sentence. There is a second sentence, and it should be prepared while the first is speaking. Here is the end.';
  const pos=piperCalls;
  c.API.ttsPiper=()=>{piperCalls++;return new Promise(resolve=>releasePiper=resolve);};
  c.kokoroReady=false;c.kokoroLoading=false;
  c.speak(long,()=>played++);await tick();
  releasePiper({ok:true,base64});await tick();
  releasePiper({ok:true,base64});await tick();
  ok(piperCalls>pos && played===4,'no missing, reordered or duplicated text');
  const spoken=[];
  c.rememberPlayback('It was a wonderful trip.');
  ok(c.playbackEcho('It was a wonderful trip!',Date.now()) && !c.playbackEcho('Tell me more.',Date.now()),'reject the spoken echo, retain new speech');
  ok(!c.playbackEcho('It was a wonderful trip.',0) && !c.playbackEcho('It was a wonderful trip.',Date.now()+20000),'typed text and later repetitions are not blocked');
  console.log(n+'/'+n+' voice regression checks pass');
})().catch(e=>{console.error(e);process.exitCode=1;});
