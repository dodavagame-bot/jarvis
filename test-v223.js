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
ok(JSON.parse(fs.readFileSync('package.json')).version==='2.26.0','version');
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
async function checkMicSelection(){
  let devices=[],active,blocked='',failures=0,chosen='',saved='',denied=false;
  const selections=[],ended=[];
  const element=()=>({style:{},children:[],listeners:{},set textContent(t){this.children=[];this.txt=t;},
    get textContent(){return this.txt;},appendChild(s){this.children.push(s);},
    addEventListener(k,f){this.listeners[k]=f;},setAttribute(k,x){this[k]=x;}});
  const view={},get=id=>view[id]||(view[id]=element());
  const make=(id,label,group,kind='audioinput')=>({deviceId:id,label,groupId:group,kind});
  const virtual=make('vr','Headset Microphone (Oculus Virtual Audio Device)','v');
  const alias=make('default','Default - '+virtual.label,'v');
  const internal=make('laptop','Microphone Array','m');
  const wired=make('usb','USB Audio Device','w');
  const hp=make('out','Headphones (USB Audio)','w','audiooutput');
  const headset=make('jack','Headset Mic (Realtek)','h');
  const media={enumerateDevices:async()=>devices,addEventListener:k=>{},
    getUserMedia:async({audio})=>{
      var id=audio.deviceId&&audio.deviceId.exact;selections.push(id);
      if(denied)throw Object.assign(Error('denied'),{name:'NotAllowedError'});
      if(blocked && blocked===id){failures++;throw Object.assign(Error('busy'),{name:'NotReadableError'});}
      const dev=devices.find(d=>d.deviceId===id);
      const live={label:dev.label,readyState:'live',getSettings:()=>({deviceId:id}),
        stop(){ended.push(id);this.readyState='ended';}};
      return {getTracks:()=>[live],getAudioTracks:()=>[live]};
    }};
  let sample=0;
  const ac=class{constructor(){this.state='suspended';}async resume(){this.state='running';}
    createMediaStreamSource(s){active=s.getAudioTracks()[0].label;return {connect:noop,disconnect:noop};}
    createAnalyser(){return {getFloatTimeDomainData(data){data.fill(sample);}};}};
  const m={document:{getElementById:get,createElement:element},window:{AudioContext:ac},
    API:{saveMic:async id=>({micId:saved=id})},navigator:{mediaDevices:media},vadStopSegment:noop,
    setTimeout:noop,clearTimeout:noop,micNotice(t){chosen=t;},startAutoListen(){return m.prepareMic();},
    autoListenWanted:true};
  vm.runInNewContext(part('  var micSource=','  // --- free local ears')+
    part("  if(micSelect)micSelect.addEventListener", '  // A display or camera change')+
    part('  function displayLevel(', '  function finishMicTest('),m);
  devices=[alias,virtual];
  ok(!await m.prepareMic() && !selections.length && /physical/.test(chosen),'Oculus alone and Windows default are never selected');
  devices.push(internal);
  ok(await m.prepareMic() && selections.at(-1)==='laptop' && m.audioCtx.state==='running','real mic wins over Oculus headset and resumes');
  devices.push(wired,hp);
  ok(await m.prepareMic() && selections.at(-1)==='usb' && ended.includes('laptop'),'paired physical headphone mic switches automatically');
  const sel=get('micSelect');
  ok(sel.children.some(c=>c.value==='vr' && !c.disabled) && sel.children.some(c=>c.children.some(o=>o.disabled && /Headphones/.test(o.textContent))),'inputs plus headphone outputs are visible');
  devices.push(headset);await m.prepareMic();
  ok(selections.at(-1)==='jack' && ended.includes('usb'),'new headset takes priority in Auto');
  sel.value='vr';sel.listeners.change();await tick();
  ok(saved==='vr' && selections.at(-1)==='vr' && active===virtual.label,'virtual input requires explicit opt-in');
  devices=[alias,internal,headset];await m.prepareMic();
  ok(!m.micStream && !m.micWorks && /disconnected/.test(chosen),'absent manual choice never opens the default');
  sel.value='';sel.listeners.change();await tick();
  ok(saved==='' && selections.at(-1)==='jack','switch back to Auto');
  m.stopMicStream();blocked='jack';devices.push(virtual);
  ok(await m.prepareMic() && failures===1 && selections.at(-1)==='laptop','unavailable physical headset falls back to physical mic only');
  const before=selections.length;await m.prepareMic();
  ok(selections.length===before,'other device refreshes preserve the stream');
  m.displayLevel(m.readMic());const zero=get('micMeter')['aria-valuenow'];
  sample=.075;m.displayLevel(m.readMic());
  ok(zero==='0' && +get('micMeter')['aria-valuenow']>10 && parseInt(get('micLevelBar').style.width)>0,'real analyser samples drive both meter width and accessibility');
  m.stopMicStream();denied=true;
  ok(!await m.prepareMic() && /blocked/.test(chosen) && !selections.includes(undefined),'denied mic permission does not open an unchecked default');
  denied=false;blocked='';m.rejectedMicId='';
  devices=[make('real','Microphone Array','m')];
  media.getUserMedia=async()=>{const t={label:virtual.label,readyState:'live',getSettings:()=>({deviceId:'vr'}),stop(){ended.push('mismatch');}};
    return {getTracks:()=>[t],getAudioTracks:()=>[t]};};
  ok(!await m.prepareMic() && ended.at(-1)==='mismatch' && !m.micStream,'a driver returning Oculus for a physical request is rejected');
  let probes=0;
  devices=[make('','','')];
  media.getUserMedia=async()=>{
    probes++;devices=[alias,virtual];
    const t={label:virtual.label,stop(){ended.push('permission');}};
    return {getTracks:()=>[t],getAudioTracks:()=>[t]};};
  ok(!await m.prepareMic() && probes===1 && ended.at(-1)==='permission' && !m.micStream,'unlabelled permission stream is released without recognition');
}
(async()=>{
 await checkMicSelection();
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
