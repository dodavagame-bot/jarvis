'use strict';
// Exercise the actual renderer, including conversation versus command intent.
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
let pass=0,fail=0;
const ok=(name,value)=>{console.log((value?'PASS ':'FAIL ')+name);value?pass++:fail++;};
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const R=read('renderer.js'),M=read('main.js'),P=read('providers.js');
function part(source,from,to){
  const i=source.indexOf(from),j=source.indexOf(to,i+1);
  if(i<0||j<i)throw Error('Could not locate '+from);
  return source.slice(i,j);
}
const logic=part(R,'  function riseCommand(text)',"  document.addEventListener('click',function(e){ // click a research card")+
  part(R,'  var streamSpoken =','  function sendChat()');
const events=[];
const mock={
  busy:false,speaking:false,API:{chat:(t,turn)=>{events.push(['chat',t]);return new Promise(()=>{});},
    closeApp:(n)=>{events.push(['closeapp',n]);return Promise.resolve({ok:true});},
    addFact:()=>{}},
  window:{jarvisState:{set(){}}},hideInfo(){},showAction(){},setTimeout(){},clearTimeout(){},
  speak:s=>events.push(['speech',s]),showReply:()=>{},myFriends:()=>['alex'],
  addr:function(){return ', sir';},
  offlineReply:()=>null,isWeatherQuestion:()=>false,viewerEl:{classList:{contains:()=>false}},
  tellFriend:(who,t)=>events.push(['tell',who,t]),
  openInsidePanel:(name,url)=>events.push(['panel',name,url]),
  openManyPanels:names=>events.push(['panels',names.join(',')]),
  riseShow:kind=>events.push(['rise',kind]),rise:{on:false},
  enterPanelMode(){}, findPanel(){return null;},panels:{},
  dockForExternal:()=>{},
  showResearch:q=>events.push(['research',q]),
  stopSpeakingNow(){mock.busy=false;mock.streamActive=mock.speaking=mock.streamSpeaking=false;}
};
const app=vm.createContext(mock);
vm.runInContext(logic,app,{filename:'jarvis-routing.js',timeout:2000});
app.APP_URLS={youtube:'https://www.youtube.com',tiktok:'https://www.tiktok.com'};
function run(text){events.length=0;app.askJarvis(text);return events;}
for(const t of [
  "I'm good",'I’m fine, thanks','Not great','I am sad','How are you?',
  'What’s up?', "Let's talk about cars", 'Tell me why jets fly','Tell me more about that',
  'We went to the park yesterday','What about the second one?', 'Tell everyone about physics',
  'YouTube','TikTok app','I saw that on TikTok','I can open YouTube myself',
  'Open YouTube but not TikTok', 'Please don’t open TikTok','Never open YouTube','Can you not open TikTok?',
  'What happens when I open YouTube?', 'What does "open YouTube" mean?',
  'How do I open TikTok?', 'Show me how to open TikTok','Why do prices rise?',
  'What if I say Jarvis rise?', 'I said close everything','I can see my screen',
  'My Roku is at home', 'What is a camera?', 'I wish I could open settings',
  'When I say call my phone, what happens?', 'I love my games','Can you explain 3D models?',
  'How did you know the time?', 'My storage is full', 'I will connect my PS4 tomorrow',
  'How do I turn off the camera?', 'Why did you open the second monitor?'
]){
  const got=run(t);
  ok('conversation with no action: '+t,got.length===1 && got[0][0]==='chat' && got[0][1]===t);
}
ok('command before small talk',run('hello, open TikTok')[0][1]==='tiktok');
ok('spoken app name',run('Hey Jarvis, open You Tube.')[0][1]==='youtube');
ok('polite command',run('Jarvis, could you please open Tik Tok?')[0][1]==='tiktok');
ok('explicit request',run('I want you to open YouTube')[0][1]==='youtube');
ok('multiple apps',run('Open TikTok and YouTube')[0][1]==='tiktok,youtube');
ok('hello answered normally, never missed',(function(){var e=run('hello');return e.length===1&&e[0][0]==='speech'&&/^Hello/i.test(e[0][1])&&!/missed/i.test(e[0][1]);})());
ok('hi answered normally',(function(){var e=run('hi');return e.length===1&&e[0][0]==='speech'&&/^Hello/i.test(e[0][1]);})());
ok('close instagram closes instagram only, tiktok stays open',(function(){
  events.length=0;
  app.askJarvis('close instagram');
  var closed=events.some(function(ev){return ev[0]==='closeapp'&&ev[1]==='instagram';});
  var tiktok=events.some(function(ev){return ev[1]==='tiktok';});
  return closed&&!tiktok;
})());

ok('explicit friend message',run('tell alex see you soon')[0][0]==='tell');
ok('friend label',run('tell my brother hi')[0][1]==='brother');
ok('Rise',run('Jarvis rise')[0][0]==='rise');
ok('research',run('Research Saturn')[0][0]==='research');
ok('address before map',run('find Tampa airport on the map')[0][2].endsWith('tampa%20airport'));
ok('normal question does not launch research',app.riseCommand('What is a nebula?')===false);
ok('ordinary cost question stays in conversation',app.riseCommand('How much is a car?')===false);
ok('non-command rise word',app.riseCommand('Why do prices rise?')===false);
const dispatched=[];
app.API.secondModel=async data=>{dispatched.push(data);return {ok:true,confirmed:true,message:'Confirmed.'};};
app.API.closeSecond=async()=>{dispatched.push('close');return{ok:true};};
app.API.openApp=async name=>{dispatched.push(name);return{ok:true};};
app.dockForExternal=()=>{};
run('open Tik Tok app');ok('native TikTok distinct from panel',dispatched.pop()==='TikTok');
run('open YouTube on my second monitor');ok('send to second display first',dispatched.pop().app==='youtube');
run('put the car on second screen');ok('second model',dispatched.pop().sample==='car');
run('replace car with jet');ok('replacement chooses jet',dispatched.pop().sample==='jet');
run('stop spinning on the second monitor');ok('stop confirmed on secondary display',dispatched.pop().action==='stopSpin');
run('close second screen');ok('close secondary only',dispatched.pop()==='close');
const points=vm.runInNewContext(part(R,'  function shapePoints(kind)','  function riseShow(')+';shapePoints');
ok('human torso formed by multiple particle rows',points('human').length>2300);
ok('distinct jet outline',points('jet').length>800 && points('car').length>500);
ok('greeting control moved to one place',P.includes('hello && !alreadyGreeted') && !R.includes('function localGreeting'));
ok('family ring is wired to Electron',M.includes("ipcMain.handle('jarvis:family-ring'") &&
  read('preload.js').includes("ipcRenderer.invoke('jarvis:family-ring'"));
ok('version 2.29.0',JSON.parse(read('package.json')).version==='2.29.0');
console.log(pass+'/'+(pass+fail)+' routing checks');
if(fail)process.exitCode=1;
