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
  busy:false, speaking:false, API:{}, window:{}, hideInfo(){},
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
ok('first hello full greeting',/How are you/.test(first));
ok('second hello short',app.localGreeting('hello')==='Hello, sir. I am here.');
ok('third hello varied',app.localGreeting('hey')==='Hey, sir. What would you like to do?');
for(const t of ['open TikTok','open YouTube','what is the news','tell me a joke','Why is the sky blue?','how many monitors do I have?']){
  ok('falls through to command or chat: '+t,app.localGreeting(t)===''&&app.greetingReply(t)==='');
}
ok('positive response matches only itself',/glad/.test(app.localGreeting("I'm good")));
ok('topic change reachable',app.localGreeting("Let's talk about cars").includes('cars'));
ok('negative response reachable',app.localGreeting("I am sad").includes('sorry'));
ok('main greets once',/How are you/.test(app.greetingReply('hello'))&&!/How are you/.test(app.greetingReply('hello')));
function run(text){events.length=0;app.askJarvis(text);return events;}
ok('command before small talk',run('hello, open TikTok')[0][1]==='tiktok');
ok('spoken app name',run('Hey Jarvis, open You Tube.')[0][1]==='youtube');
ok('multiple apps',run('Open TikTok and YouTube')[0][1]==='tiktok,youtube');
ok('short greeting after a command',run('Hello Jarvis')[0][0]==='speech'&&!/How are you/.test(events[0][1]));
ok('conversation stays out of research',run("What's up?")[0][0]==='speech');
ok('Rise',run('Jarvis rise')[0][0]==='rise');
ok('research',run('Research Saturn')[0][0]==='research');
ok('address before map',run('find Tampa airport on the map')[0][2].endsWith('tampa%20airport'));
ok('brain no re-greet',P.includes('never greet again'));
ok('family ring is wired to Electron',M.includes("ipcMain.handle('jarvis:family-ring'") &&
  read('preload.js').includes("ipcRenderer.invoke('jarvis:family-ring'"));
ok('version 2.21.0',JSON.parse(read('package.json')).version==='2.21.0');
console.log(pass+'/'+(pass+fail)+' routing checks');
if(fail)process.exitCode=1;
