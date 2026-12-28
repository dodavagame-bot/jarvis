'use strict';
// Exercise the shipped greeting and command paths. A separate imitation of
// localGreeting cannot catch an accidental unconditional return in renderer.js.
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
const backend=part(M,'let greetedOnceMain=', 'function plainChatError(');
const events=[];
const mock={
  busy:false, speaking:false, API:{chat:async()=>({text:'Not much. What about you?'}),cancelTurn(){}}, window:{jarvisState:{set(){}}}, hideInfo(){}, offlineReply(){return null;}, isWeatherQuestion(){return false;}, showReply(){}, showAction(){}, showClock(){}, streamFinish(t){events.push(['speech',t]);}, addr(){return '';},
  speak:s=>events.push(['speech',s]),
  openInsidePanel:(name,url)=>events.push(['panel',name,url]),
  openManyPanels:names=>events.push(['panels',names.join(',')]),
  riseShow:kind=>events.push(['rise',kind]),
  enterPanelMode(){}, findPanel(){return null;},
  showResearch:q=>events.push(['research',q]),
  stopSpeakingNow(){throw Error('Unexpected interruption');}
};
const app=vm.createContext(mock);
vm.runInContext(logic+backend,app,{filename:'jarvis-routing.js',timeout:2000});
const first=app.localGreeting('Hello, Jarvis!');
ok('first hello normal',/Hey, I am here/.test(first));
const secondHello=app.localGreeting('hello'),thirdHello=app.localGreeting('hey');
ok('second hello is short and does not restart the greeting',secondHello.length>0&&secondHello.length<50&&!/hello|good evening|how are you/i.test(secondHello));
ok('third hello varied',thirdHello && thirdHello!==secondHello && !/how are you/i.test(thirdHello));
for(const t of ['open TikTok','open YouTube','what is the news','tell me a joke','Why is the sky blue?','how many monitors do I have?']){
  ok('falls through to command or chat: '+t,app.localGreeting(t)===''&&app.greetingReply(t)==='');
}
ok('positive response goes to brain',app.localGreeting("I'm good")===''&&app.greetingReply("I'm good")==='');
ok('topic change reachable',app.localGreeting("Let's talk about cars").includes('cars'));
ok('negative response reachable',app.localGreeting("I am sad").includes('sorry'));
ok('main greets once',/Hey, I am here/.test(app.greetingReply('hello'))&&!/Hey, I am here/.test(app.greetingReply('hello')));
function run(text){events.length=0;app.askJarvis(text);return events;}
ok('command before small talk',run('hello, open TikTok')[0][1]==='tiktok');
ok('spoken app name',run('Hey Jarvis, open You Tube.')[0][1]==='youtube');
ok('multiple apps',run('Open TikTok and YouTube')[0][1]==='tiktok,youtube');
ok('short greeting after a command',run('Hello Jarvis')[0][0]==='speech'&&!/How are you/.test(events[0][1]));
ok('conversation stays out of research',app.localGreeting("What's up?")===''&&app.riseCommand("What's up?")===false);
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
app.APP_URLS={youtube:'https://www.youtube.com',tiktok:'https://www.tiktok.com'};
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
ok('brain no re-greet',P.includes('Never repeat a greeting'));
ok('family ring is wired to Electron',M.includes("ipcMain.handle('jarvis:family-ring'") &&
  read('preload.js').includes("ipcRenderer.invoke('jarvis:family-ring'"));
ok('version 2.25.0',JSON.parse(read('package.json')).version==='2.25.0');
console.log(pass+'/'+(pass+fail)+' routing checks');
if(fail)process.exitCode=1;
