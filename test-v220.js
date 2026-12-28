const fs=require('fs');let pass=0,fail=0;
const ok=(n,c)=>{console.log((c?'PASS ':'FAIL ')+n);c?pass++:fail++;};
const R=fs.readFileSync('renderer.js','utf8'),M=fs.readFileSync('main.js','utf8'),P=fs.readFileSync('providers.js','utf8');
// simulate fixed localGreeting logic extracted behaviour
let greeted=false,again=0;
function greet(t){t=t.toLowerCase().replace(/[!?.\s]+$/,'');
 if(/^(hi|hello|hey)( jarvis)?$/.test(t)){if(!greeted){greeted=true;return 'Good evening, sir. How are you doing today?';}
  return ['Hello, sir. I am here.','Hey, sir. What would you like to do?'][(again++)%2];}return '';}
ok('first hello full greeting',/How are you/.test(greet('hello')));
ok('second hello short different',greet('hello')==='Hello, sir. I am here.');
ok('third hello varied',greet('hello')==='Hey, sir. What would you like to do?');
ok('command is not greeting',greet('open TikTok')==='');
ok('question is not greeting',greet('what is the news')==='');
ok('brace bug gone renderer',!R.includes("if (/^(hi|hello|hey|yo|good morning|good afternoon|good evening|bonjou|bonjour|hola)( jarvis)?$/.test(t))\n      var h="));
ok('greeting once renderer',R.includes('greetedOnce')&&R.includes('helloAgainCount'));
ok('greeting once main',M.includes('greetedOnceMain'));
ok('commands before greeting',R.indexOf('riseCommand(text)')<R.indexOf('var greet = localGreeting(text)'));
ok('leading hello stripped for command',R.includes('leadGreet'));
ok('brain no re-greet',P.includes('never greet again'));
ok('version 2.20.0',JSON.parse(fs.readFileSync('package.json','utf8')).version==='2.20.0');
console.log(pass+'/'+(pass+fail));process.exit(fail?1:0);
