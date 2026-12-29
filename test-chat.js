'use strict';
/* v2.6.1 chat simulation: payload shapes that used to crash with
 * "Cannot read properties of undefined (reading 'map')".
 * Run: node test-chat.js  (fetch is mocked, no network, no key). */
const assert = require('assert');
const providers = require('./providers');

let fetchImpl = null;
global.fetch = async (url, options) => fetchImpl(url, options);
function jsonRes(obj, ok = true, status = 200) {
  return { ok, status, text: async () => JSON.stringify(obj), body: null };
}

// Check the actual main-process conversation route, including its stream
// filter. Do not depend on an internet connection or send real user data.
async function testConversation(){
  const fs=require('node:fs'),vm=require('node:vm');
  const source=fs.readFileSync(__dirname+'/main.js','utf8');
  const snippet=source.slice(source.indexOf('let cpuProcess='),source.indexOf("ipcMain.handle('jarvis:vision'"));
  const requests=[],spoken=[],handlers={};
  const mem={facts:['likes flying'],history:[{role:'assistant',text:'Old setup pitch.'}]};
  const win={isDestroyed:()=>false,webContents:{send:(channel,text,turn)=>spoken.push({channel,text,turn})}};
  const cfg={provider:'free',localModel:'local-test'};
  const sandbox={providers,win,setTimeout,clearTimeout,AbortController,quitting:false,
    ipcMain:{handle:(name,cb)=>handlers[name]=cb,on:(name,cb)=>handlers[name]=cb},
    loadConfig:()=>cfg,loadMemory:()=>mem,saveMemory:()=>{},ollamaStatus:async()=>({models:[]}),
    systemPromptWithMemory:()=>providers.SYSTEM_PROMPT,app:{getPath:()=>''}};
  vm.runInNewContext(snippet,sandbox);
  const e={sender:win.webContents};
  let turn=0;
  const chat=async t=>handlers['jarvis:chat'](e,t,++turn);
  const reply=parts=>{
    fetchImpl=async(url,options)=>{
      requests.push(JSON.parse(options.body).messages);
      assert.strictEqual(options.headers.Authorization,undefined);
      return new Response(parts.map(s=>'data: '+JSON.stringify({choices:[{delta:{content:s}}]})+'\n').join('')+'data: [DONE]\n\n');
    };
  };
  reply(['Hey! ','How have you been?']);
  assert.equal((await chat('Hello, Jarvis!')).text,'Hey! How have you been?');
  assert.equal(requests[0].length,2);
  assert.match(requests[0][0].content,/first greeting/);
  reply(['Good evening, sir. ','How are you doing today? ','I can open You','Tube or TikTok. ','What made it a good day?']);
  assert.equal((await chat("I'm good")).text,'What made it a good day?');
  assert.match(requests.at(-1)[0].content,/follow-up/);
  assert.equal(requests.at(-1)[2].content,'Hey! How have you been?');
  assert(!spoken.some(s=>/evening|youtube|tiktok|how are you/i.test(s.text)));
  reply(['That sounds like a great first flight.']);
  await chat('I flew my first glider.');
  reply(['Hello, sir! ','How did the landing go?']);
  assert.equal((await chat('hello')).text,'How did the landing go?');
  assert(!requests.at(-1)[0].content.includes('first greeting'));
  reply(['A glider uses a long wing to make lift efficiently.']);
  await chat('Why does it have such long wings?');
  assert(requests.at(-1).some(m=>m.content==='I flew my first glider.'));
  assert(!mem.history.some(m=>/tiktok|youtube/i.test(m.text)));
  reply(['YouTube is a video platform. ','I can open YouTube.']);
  assert.equal((await chat('What is YouTube?')).text,'YouTube is a video platform.');
  reply(['YouTube and TikTok are supported.']);
  assert.equal((await chat('Which apps can you open?')).text,'YouTube and TikTok are supported.');
  reply(['Let’s talk about Saturn.']);
  await chat('Change the topic to Saturn.');
  assert(requests.at(-1).length<=14);
  assert.equal(requests.at(-1).at(-1).content,'Change the topic to Saturn.');
  const refusal=providers.conversation("Please don't open TikTok.",[],providers.SYSTEM_PROMPT,true);
  assert(!refusal.requested);
  assert.equal(providers.spokenAnswer('I can open TikTok. I understand.',refusal,true),'I understand.');
  const mood=providers.conversation("I’m good!",[],providers.SYSTEM_PROMPT,true);
  assert.equal(providers.spokenAnswer('Good evening sir, how are you, what did you do today? I can open YouTube or TikTok.',mood,true),'');
  assert.equal(providers.spokenAnswer('That sounds good. I can open You',mood,false),'That sounds good.');
  assert.equal(providers.spokenAnswer('Hi again! Glad to hear that. What made you smile?',mood,true),'What made you smile?');
  let attempts=0;
  fetchImpl=async()=>jsonRes({choices:[{message:{content:++attempts===1?'I can open TikTok.':'How did that feel?'}}]});
  assert.equal((await chat("I'm good")).text,'How did that feel?');
  assert.equal(attempts,2);
  const oldLength=mem.history.length;
  fetchImpl=async(url,opts)=>new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(Error('cancelled'))));
  const pending=chat('Discard this turn.');
  handlers['jarvis:cancel-turn'](e,turn);
  assert.equal((await pending).text,'');assert.equal(mem.history.length,oldLength);
  // Simulate the native CPU worker joining after the free service fails.
  let starts=0,webRequests=0,receive,post;
  const child={once(){},on:(evt,fn)=>{receive=fn;},kill(){},postMessage:req=>{post=req;}};
  sandbox.path=require('node:path');sandbox.__dirname=__dirname;
  sandbox.require=()=>({utilityProcess:{fork:()=>{starts++;return child;}}});
  sandbox.require.resolve=()=>true;
  sandbox.fs={promises:{writeFile:async()=>{}}};
  fetchImpl=async()=>{webRequests++;return jsonRes({},false,503);};
  const missing=await chat('A new topic.');
  assert(missing.text==='Sorry, I missed that. Say it again?' && !missing.unavailable && starts===1 && post.type==='load' && webRequests>=2); // v2.27 cloud first, silent local setup
  receive({ready:true});
  const recovered=chat('What is lift?');
  for(let i=0;i<50 && post.type!=='chat';i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(post.type,'chat');
  receive({id:post.id,partial:'Lift is a force.'});receive({id:post.id,text:'Lift is a force.'});
  assert.equal((await recovered).text,'Lift is a force.');
  const stale=chat('Cancel this.');
  const savedId=post.id;
  handlers['jarvis:cancel-turn'](e,turn);
  assert.equal((await stale).text,''); // v2.27 cancelled during cloud attempt
  cfg.provider='local';
  fetchImpl=async url=>jsonRes({choices:[{message:{content:'This was local.'}}]}); // v2.27 cloud first even if old local setting remains
  assert.equal((await chat('Use my local model')).text,'This was local.');
  const out=await handlers['jarvis:chat']({sender:{}},'Hi',++turn);
  assert.equal(out.text,'');
  assert.equal((await chat('   ')).text,'');
  console.log('Conversation IPC, context, greeting, interruption, filtered streaming and local-only checks pass');
}
async function testCPU(){
  const vm=require('node:vm'),out=[];
  let on,stopped=false;
  const port={on:(_,cb)=>on=cb,postMessage:m=>out.push(m)};
  const send=data=>on({data}),tick=()=>new Promise(res=>setImmediate(res));
  const fake={env:{},pipeline:async(task,name,opts)=>{
    assert.equal(task,'text-generation');assert.equal(opts.device,'cpu');assert(!opts.token);
    return async(messages,settings)=>{
      assert.equal(messages[0].role,'system');
      assert.equal(messages[1].content,'glider');
      assert.equal(messages.at(-1).content,'How does it turn?');
      settings.streamer.write('A banked wing redirects lift.');
      await tick();
      return [{generated_text:'A banked wing redirects lift.'}];
    };
  },InterruptableStoppingCriteria:class{interrupt(){stopped=true;}},
  TextStreamer:class{constructor(t,o){this.write=o.callback_function;}}};
  vm.runInNewContext('('+providers.runConversationWorker.toString()+')(port)',{port,require:name=>name==='node:fs'?{promises:{mkdir:async()=>{}}}:fake});
  send({type:'load',cache:'fixture'});await tick();assert(out[0].ready);
  const job={type:'chat',system:'dialogue',history:[{role:'user',text:'glider'}],userText:'How does it turn?',expires:Date.now()+5000};
  send({...job,id:1});await tick();send({type:'cancel',id:1});await tick();
  assert(stopped && !out.some(m=>m.text && m.id===1));
  send({...job,id:2});await tick();await tick();
  assert(out.some(m=>m.id===2 && m.partial));assert.equal(out.at(-1).text,'A banked wing redirects lift.');
}

(async () => {
  // normalize: empty / missing / wrong shapes
  assert.deepStrictEqual(providers.normalizeHistory(undefined), []);
  assert.deepStrictEqual(providers.normalizeHistory('nope'), []);
  assert.deepStrictEqual(providers.normalizeTools(undefined), []);
  assert.deepStrictEqual(
    providers.normalizeHistory([{ role: 'user', content: 'hi' },
      { role: 'assistant', content: [{ type: 'text', text: 'hello' }] },
      null, { role: 'user' }, 'junk']),
    [{ role: 'user', text: 'hi' }, { role: 'assistant', text: 'hello' }]);

  // Anthropic: no tools, empty history, string content reply
  fetchImpl = async (url, options) => {
    const body = JSON.parse(options.body);
    assert.strictEqual(body.tools, undefined);
    assert.deepStrictEqual(body.messages, [{ role: 'user', content: 'hello' }]);
    return jsonRes({ content: [{ type: 'text', text: 'Hello, Sir.' }] });
  };
  let r = await providers.runChat({ provider: 'anthropic', key: 'k', userText: 'hello' });
  assert.strictEqual(r.text, 'Hello, Sir.');

  // Anthropic: content missing / not array / blocks without text
  for (const content of [undefined, 'text', [null, { type: 'text' }, { type: 'text', text: 5 }]]) {
    fetchImpl = async () => jsonRes({ content });
    r = await providers.runChat({ provider: 'anthropic', key: 'k', userText: 'hello',
      history: undefined, tools: undefined });
    assert.deepStrictEqual(r,{text:'',unavailable:true});
  }

  // Anthropic tool_use round with executeTool missing -> defaults, no crash
  let round = 0;
  fetchImpl = async () => (++round === 1)
    ? jsonRes({ content: [{ type: 'tool_use', id: '1', name: 'get_time', input: {} }] })
    : jsonRes({ content: [{ type: 'text', text: 'Done.' }] });
  r = await providers.runChat({ provider: 'anthropic', key: 'k', userText: 'time?',
    tools: providers.toolsForPerms(null) });
  assert.strictEqual(r.text, 'Done.');

  // OpenAI-compatible: array content, tool_calls junk
  fetchImpl = async () => jsonRes({ choices: [{ message: {
    content: [{ type: 'text', text: 'Hello back.' }], tool_calls: 'junk' } }] });
  r = await providers.runChat({ provider: 'groq', key: 'k', userText: 'hello',
    history: [{ role: 'user', content: [{ text: 'earlier' }] }], tools: null });
  assert.strictEqual(r.text, 'Hello back.');

  // Gemini: candidates/parts missing shapes
  for (const payload of [{}, { candidates: [] }, { candidates: [{ content: {} }] },
      { candidates: [{ content: { parts: 'x' } }] }]) {
    fetchImpl = async () => jsonRes(payload);
    r = await providers.runChat({ provider: 'gemini', key: 'k', userText: 'hello' });
    assert.deepStrictEqual(r,{text:'',unavailable:true});
  }
  fetchImpl = async () => jsonRes({ candidates: [{ content: { parts: [{ text: 'Hi.' }] } }] });
  r = await providers.runChat({ provider: 'gemini', key: 'k', userText: 'hello', tools: [] });
  assert.strictEqual(r.text, 'Hi.');

  // totally empty opts -> plain error, not TypeError map
  await assert.rejects(() => providers.runChat(), /Unknown provider/);
  await assert.rejects(() => providers.runChat({ provider: 'nope' }), /Unknown provider/);

  // v2.7: every provider mocked
  for (const id of Object.keys(providers.PROVIDERS)) {
    fetchImpl = async () => (id === 'local' || id === 'free')
      ? { ok: true, status: 200, text: async () => '', body: { getReader: () => { let sent=false; return { read: async () => sent ? {done:true} : (sent=true,{done:false,value:new TextEncoder().encode('data: {"choices":[{"delta":{"content":"ok-local"}}]}\n')}) }; } } }
      : id === 'anthropic'
      ? jsonRes({ content: [{ type: 'text', text: 'ok-' + id }] })
      : id === 'gemini'
        ? jsonRes({ candidates: [{ content: { parts: [{ text: 'ok-' + id }] } }] })
        : jsonRes({ choices: [{ message: { content: 'ok-' + id } }] });
    r = await providers.runChat({ provider: id, key: 'k', userText: 'hello' });
    assert.strictEqual(r.text, (id === 'local' || id === 'free') ? 'ok-local' : 'ok-' + id, id);
  }
  // v2.8 free brain: streamed, no key, tokens cumulative
  let toks = [];
  fetchImpl = async (url, options) => {
    assert.ok(String(url).includes('pollinations'), url);
    assert.strictEqual(options.headers.Authorization, undefined);
    return { ok: true, status: 200, text: async () => '', body: { getReader: () => {
      const parts = ['data: {"choices":[{"delta":{"content":"Hello. "}}]}\n',
        'data: {"choices":[{"delta":{"content":"I am here."}}]}\n', 'data: [DONE]\n'];
      let i = 0;
      return { read: async () => i < parts.length
        ? { done: false, value: new TextEncoder().encode(parts[i++]) } : { done: true } };
    } } };
  };
  r = await providers.runChat({ provider: 'free', userText: 'hello', onToken: t => toks.push(t) });
  assert.strictEqual(r.text, 'Hello. I am here.');
  assert.strictEqual(toks[toks.length - 1], 'Hello. I am here.');
  // Anonymous endpoints can send one JSON message, an interrupted stream or a final line without LF.
  fetchImpl=async (url,opts)=>{
    assert.strictEqual(url,providers.PROVIDERS.free.baseUrl);
    assert.strictEqual(opts.headers.Authorization,undefined);
    return jsonRes({choices:[{message:{content:'A non-streamed answer.'}}]});
  };
  assert.strictEqual((await providers.runChat({provider:'free',userText:'Question'})).text,'A non-streamed answer.');
  fetchImpl=async()=>new Response('data: {"choices":[{"delta":{"content":"Last line."}}]}');
  assert.strictEqual((await providers.runChat({provider:'local',userText:'Question'})).text,'Last line.');
  fetchImpl=async()=>new Response('{"error":"busy"}');
  await assert.rejects(()=>providers.runChat({provider:'free',userText:'Question'}));
  fetchImpl=async (url,options)=>new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(Error('cancelled'))));
  const abort=new AbortController();
  const pending=providers.runChat({provider:'local',signal:abort.signal,userText:'Question'});
  abort.abort();
  await assert.rejects(pending,/cancelled/);
  // v2.8 Gemini model fallback: first model 404 -> next model answers
  let gCalls = 0;
  fetchImpl = async () => (++gCalls === 1)
    ? jsonRes({ error: { message: 'model not found' } }, false, 404)
    : jsonRes({ candidates: [{ content: { parts: [{ text: 'gemini-back' }] } }] });
  r = await providers.runChat({ provider: 'gemini', key: 'k', userText: 'hello' });
  assert.strictEqual(r.text, 'gemini-back');
  assert.strictEqual(gCalls, 2);
  // provider HTTP error is plain, carries status
  fetchImpl = async () => jsonRes({ error: { message: 'bad key' } }, false, 401);
  await assert.rejects(() => providers.runChat({ provider: 'openai', key: 'k', userText: 'hi' }), /HTTP 401/);
  await testConversation();await testCPU();
  console.log('test-chat: ALL PASS');
})().catch(e => { console.error('test-chat FAIL:', e); process.exit(1); });
