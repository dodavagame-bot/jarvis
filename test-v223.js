'use strict';
const vm=require('node:vm'),fs=require('fs');const idx=fs.readFileSync('index.html','utf8'),r=fs.readFileSync('renderer.js','utf8');
let n=0,f=0;const ok=(c,m)=>{c?n++:(f++,console.log('FAIL',m))};
ok(!idx.includes('<h2>Voice</h2>')&&idx.includes('vibSelect'),'voice section gone vibration stays');
ok(!idx.includes('Business — design shirts')&&!idx.includes('shirtIdeaInput'),'business gone');
ok(idx.includes('#settings #btnUpdate{') && idx.includes('padding:3px 9px') && idx.indexOf('id="btnUpdate"')<idx.indexOf('id="vibSelect"'),'compact Update at the top');
ok(!idx.includes('type="password"')&&!idx.includes('type="email"')&&!idx.includes('id="kokoroVoiceSelect"'),'no credentials or picker');
ok(r.includes('signalVoice(true)')&&r.includes('withinSpeechBudget(wait,')&&!r.includes('tried.until = Math.max'),'voice load shares the first-audio deadline');
ok(!idx.includes('canvas id="familyQr"') && idx.includes('id="familyQr" hidden'),'no blank placeholder');
ok(r.includes('function prepareMic(')&&r.includes('wakeMicContext();'),'resume audio on a new test');
ok(JSON.parse(fs.readFileSync('package.json')).version==='2.24.0','version');
function part(a,b){
 const i=r.indexOf(a),j=r.indexOf(b,i+1);
 if(i<0 || j<i)throw Error('missing section '+a);
 return r.slice(i,j);
}
const elements={};
const el=id=>elements[id]||(elements[id]={style:{},listeners:{},setAttribute(k,v){this[k]=v;},addEventListener(k,v){this.listeners[k]=v;},appendChild(){},textContent:'',innerHTML:''});
const {qrMatrix}=require('./family');
const noop=()=>{},tick=()=>new Promise(res=>setImmediate(res));
let now=0,level=0,interval,stops=0,starts=0,automatic=0,serial=0;
const info=()=>({qr:qrMatrix('fixture-'+serial),devices:[],url:'http://127.0.0.1/pair?t='+serial});
const fixture={
 document:{getElementById:el},API:{familyInfo:async()=>info(),familyNewQr:async()=>{serial++;return info();}},
 window:{AudioContext:class{constructor(){this.state='running'}}},setTimeout:noop,clearTimeout:noop,setInterval:f=>interval=f,
 clearInterval:()=>interval=null,Date:class extends Date{static now(){return now;}},
 micTestMode:false,micStream:{getAudioTracks:()=>[{label:'Headset',readyState:'live'}]},micWorks:true,whisperReady:true,
 audioCtx:null,vadRecorder:null,vadSpeechAt:0,speaking:false,busy:false,streamActive:false,autoListenWanted:false,recog:null,
 wakeMicContext:noop,vadStopSegment:()=>{fixture.vadRecorder=null;},vadStartSegment:()=>{fixture.vadRecorder={};},
 startAutoListen:()=>automatic++,stopMicStream:()=>stops++,prepareMic:async()=>{starts++;return true;},readMic:()=>level
};
vm.runInNewContext(part('  var familyBox=',"  document.getElementById('btnSaveNames')")+
 part('  var micTestTimer=', '  // ---- devices ----')+
 part('  function micTestHeard(', '  // ------------------------------------------------------------ TTS'),fixture);
(async()=>{
 await tick();
 const qr=el('familyQr'),first=qr.innerHTML;
 ok(!qr.hidden&&first.includes('<svg')&&first.includes('<path fill="#000"'),'rendered QR contains black modules');
 el('btnFamilyQr').listeners.click();await tick();
 ok(qr.innerHTML!==first&&serial===1,'New QR replaces the image');
 fixture.API.familyInfo=async()=>{throw Error('offline')};
 el('btnFamilyRefresh').listeners.click();await tick();
 ok(qr.hidden && !el('btnFamilyRefresh').disabled && el('familyStatus').className.includes('bad'),'failed QR refresh leaves retry available');
 fixture.API.familyInfo=async()=>info();
 el('btnFamilyRefresh').listeners.click();await tick();
 ok(!qr.hidden&&serial===1,'Refresh recovers without expiring the code');
 const test=el('btnMicTest').listeners.click;
 await test();now=4300;interval();
 ok(!fixture.micTestMode&&stops===1&&/No sound/.test(el('micResult').textContent),'silent test releases microphone');
 await test();level=.28;now+=100;interval();
 ok(parseInt(el('micLevelBar').style.width)>0,'meter moves on sound');
 fixture.micTestHeard('open TikTok');
 ok(!fixture.micTestMode&&stops===2&&/open TikTok/.test(el('micResult').textContent),'test words are diagnostic only');
 fixture.autoListenWanted=true;await test();await test();
 ok(!fixture.micTestMode&&automatic===1,'stopping a test restores automatic listening');
 fixture.whisperReady=false;await test();now+=2000;interval();
 ok(!fixture.micTestMode&&automatic===2&&/Microphone works/.test(el('micResult').textContent),'mic can be tested while Whisper downloads');
 console.log(n+'/'+(n+f)+' settings checks pass');if(f)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
