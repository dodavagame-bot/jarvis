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
    assert.strictEqual(r.text, 'I am here.');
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
    assert.strictEqual(r.text, 'I am here.');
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
  console.log('test-chat: ALL PASS');
})().catch(e => { console.error('test-chat FAIL:', e); process.exit(1); });
