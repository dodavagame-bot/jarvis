'use strict';
// v2.16 voice regression: updates must not mess the voice.
const fs=require('fs');const r=fs.readFileSync(__dirname+'/renderer.js','utf8');
const m=fs.readFileSync(__dirname+'/main.js','utf8');const h=fs.readFileSync(__dirname+'/index.html','utf8');
const p=fs.readFileSync(__dirname+'/providers.js','utf8');const pkg=require(__dirname+'/package.json');
let n=0;function ok(c,name){n++;if(!c){console.error('FAIL',name);process.exit(1);}console.log('ok',name);}
ok(pkg.version==='2.26.0','version');
ok(!h.includes('kokoroVoiceSelect')&&r.includes('am_michael'),'voice automatic Michael no picker');
ok(h.includes('vibSelect'),'vibration stays');
ok(!h.includes('piperVoiceSelect'),'voice controls removed');
ok(r.includes("voice:d.voice||'am_michael'")&&r.includes('voice:kv,speed:ks'),'chosen voice reaches Kokoro worker');
ok(r.includes('API.saveVoice(v)') && r.includes('s.voice && s.voice.kokoroVoice'),'saved voice survives a Settings reload');
ok(m.includes('kokoroVoice:')&&m.includes("'am_michael'"),'choice persisted+whitelisted in main');
ok(!r.includes("rate: rateRange ? (parseFloat(rateRange.value)||0.95) : 0.95"),'absent controls cannot wipe rate');
ok(r.includes('tried.kokoro = true')&&r.includes('tried.piper = true'),'each voice tried once, no silent loop');
ok(r.includes('silentFor > 450')&&m.includes('setTimeout(stop,firstMs)')&&r.includes('voiceDeadline-Date.now()'),'first audio and streaming use separate deadlines');
ok(r.includes('rate: 1.06')&&r.includes('speed:ks'),'slightly faster default without pitch shifting');
ok(h.includes('id="btnUpdate"')&&h.includes('id="updateVersion"')&&h.includes('id="updateStatus"'),'update action and status');
ok(h.indexOf('id="btnUpdate"')<h.indexOf('id="vibSelect"'),'update stays in header');
ok(r.includes('API.checkUpdate')&&m.includes("ipcMain.handle('jarvis:check-update'")&&m.includes('quitAndInstall'),'button checks/downloads/installs');
ok(m.includes('autoInstallOnAppQuit = true')&&m.includes('checkUpdatesQuiet'),'auto-update kept');
ok(r.includes('signalVoice(true)')&&r.includes('withinSpeechBudget(wait,')&&r.includes('my===speakToken'),'first voice load respects interruptions');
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
  let audioCount=0,played=0,piperCalls=0,boot;
  // Exercise the actual utility-process conversion using generated test samples.
  const speech=fs.readFileSync(path.join(__dirname,'piper.js'),'utf8');
  const encode=vm.runInNewContext(speech.slice(speech.indexOf('function speechWav('),speech.indexOf('function startSpeechEngine'))+';speechWav',{Buffer});
  const base64=encode(new Float32Array([0,.12,-.31,.22,0]),24000);
  const bytes=Buffer.from(base64,'base64');
  ok(bytes.toString('ascii',0,4)==='RIFF' && bytes.readUInt32LE(24)===24000 && bytes.length===54,'local 24 kHz PCM output');
  assert.throws(()=>encode(new Float32Array(20),24000),/Silent/);
  const c={Blob,atob,speaking:false,busy:false,window:{jarvisState:{set:s=>events.push(s)}},setTimeout:noop,clearTimeout:noop,
    voiceCfg:{kokoroVoice:'am_michael',rate:1.06},URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL:noop},
    API:{kokoro:async task=>{if(task.type==='load')return new Promise(r=>boot=r);calls.push(task);return{ok:true,base64};},
      ttsPiper:async()=>{piperCalls++;return {ok:true,base64};}},
    Audio:class{pause(){} async play(){audioCount++;this.onplay();queueMicrotask(()=>this.onended?.());}}};
  vm.runInNewContext(code,c);
  c.loadKokoro();c.speak('How is your day?',()=>played++);await tick();
  ok(audioCount===0 && piperCalls===0,'no backup playback during neural warm-up');
  boot({ok:true});await tick();
  ok(calls.length===1 && calls[0].voice==='am_michael' && calls[0].speed===1.06 && played===1,'Michael reaches the speech process');
  c.speak('How is your day?');await tick();
  ok(calls.length===1 && audioCount===2,'cached speech starts without repeated generation');
  for(const id of ids){
    c.voiceCfg.kokoroVoice=id;c.voiceCfg.rate=1.12;
    c.speak('Testing pace.');await tick();
    assert.equal(calls.at(-1).voice,id);assert.equal(calls.at(-1).speed,1.12);
  }
  const long='This is my first sentence. There is a second sentence, and it should be prepared while the first is speaking. Here is the end.';
  const pos=calls.length;c.speak(long,()=>played++);await tick();
  ok(calls.slice(pos).map(v=>v.text).join(' ')===long && played===2,'no missing, reordered or duplicated text');
  let release;c.API.kokoro=()=>new Promise(resolve=>release=resolve);
  const count=audioCount;c.speak('Discard this phrase on interruption.');c.speakToken++;
  release({ok:true,base64});await tick();
  ok(audioCount===count,'cancelled speech cannot play');
  const spoken=[];
  const synth=c.window.speechSynthesis={cancel:noop,getVoices:()=>[],speak:u=>{spoken.push(u);u.onstart();u.onend();}};
  c.SpeechSynthesisUtterance=class{constructor(t){this.text=t;}};
  c.kokoroLoading=true;c.kokoroReady=false;c.appState={};
  c.speak('Fast response.',()=>played++);
  ok(spoken.length===0,'no bad backup voice while Michael loads (v2.26)');
  c.speakToken++;c.speak('Fast response.',()=>played++,true);
  ok(spoken[0]?.text==='Fast response.' && played===3 && !piperCalls,'system voice only when forced/after neural failure');
  synth.getVoices=()=>[{name:'Microsoft Guy',localService:false,lang:'en-US'},{name:'Microsoft David',localService:true,lang:'en-US'}];
  c.loadVoices();c.speak('One more response.',null,true);
  ok(spoken.at(-1).voice.name==='Microsoft David','prefer an installed male voice over a remote one');
  const oldCount=audioCount;
  synth.speak=u=>u.onerror();
  c.API.ttsPiper=async()=>{piperCalls++;return {ok:true,base64};};
  c.speak('Retry a failed system voice.',null,true);await tick();
  ok(piperCalls===1 && audioCount===oldCount+1,'system voice errors fall back once to an actual WAV');
  c.rememberPlayback('It was a wonderful trip.');
  ok(c.playbackEcho('It was a wonderful trip!',Date.now()) && !c.playbackEcho('Tell me more.',Date.now()),'reject the spoken echo, retain new speech');
  ok(!c.playbackEcho('It was a wonderful trip.',0) && !c.playbackEcho('It was a wonderful trip.',Date.now()+20000),'typed text and later repetitions are not blocked');
  console.log(n+'/'+n+' voice regression checks pass');
})().catch(e=>{console.error(e);process.exitCode=1;});
