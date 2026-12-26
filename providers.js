'use strict';
/*
 * providers.js — AI provider calls for Jarvis (main process only).
 *
 * Keys never leave the main process: callers pass a provider id and the
 * decrypted key (read from the encrypted store in main.js). This module
 * makes the HTTPS calls for: connection test, chat (with tool calls),
 * and vision. Node's global fetch is used — no extra dependencies.
 */

const PROVIDERS = {
  gemini: {
    label: 'Gemini',
    keyPage: 'https://aistudio.google.com/apikey',
    chatModel: 'gemini-2.0-flash',
    visionModel: 'gemini-2.0-flash'
  },
  openai: {
    label: 'OpenAI',
    keyPage: 'https://platform.openai.com/api-keys',
    chatModel: 'gpt-4o-mini',
    visionModel: 'gpt-4o-mini'
  },
  anthropic: {
    label: 'Anthropic (Claude)',
    keyPage: 'https://console.anthropic.com/settings/keys',
    chatModel: 'claude-sonnet-4-5',
    visionModel: 'claude-sonnet-4-5'
  }
};

const SYSTEM_PROMPT = [
  'You are Jarvis, a personal AI assistant living on this Windows PC.',
  'You talk like a real person: natural, warm, concise. Answers are spoken',
  'out loud, so keep them short (1-3 sentences unless asked for more).',
  'You may call the user "sir" once in a while, sparingly — not every reply.',
  'If a tool is available and the user asks for that action, use the tool',
  'instead of describing how to do it. After a tool runs, confirm briefly.',
  'When the user tells you a personal fact or preference worth keeping,',
  'call remember_fact to save it. When asked the time or date and the',
  'get_time tool is available, use it.',
  'If the user asks what you can see and the request_camera tool is',
  'available, call it — a photo from the webcam will then be described.',
  'You are always learning about the user: facts and preferences he',
  'mentions are saved to your long-term memory after every conversation,',
  'and a summary of each day is kept in your daily log. A profile built',
  'from that memory is given to you — use what you know about him',
  'naturally, like someone who has known him a long time.',
  'Never claim you did something you did not do. If a tool fails, say so',
  'plainly and briefly.'
].join(' ');

// Tools the AI may use. The main process filters this list by the user's
// permission toggles before sending it to the provider.
const ALL_TOOLS = [
  {
    name: 'get_time',
    description: 'Get the current local time and date on this PC.',
    perm: null,
    parameters: { type: 'object', properties: {} }
  },
  {
    name: 'remember_fact',
    description: 'Save a fact or preference about the user to long-term memory.',
    perm: null,
    parameters: {
      type: 'object',
      properties: { fact: { type: 'string', description: 'The fact to remember, in one sentence.' } },
      required: ['fact']
    }
  },
  {
    name: 'open_app',
    description: 'Open an application on the PC, e.g. notepad, calculator, chrome, spotify, explorer, paint, settings.',
    perm: 'apps',
    parameters: {
      type: 'object',
      properties: { app: { type: 'string', description: 'App name to open.' } },
      required: ['app']
    }
  },
  {
    name: 'open_url',
    description: 'Open a web page in the default browser, e.g. https://youtube.com.',
    perm: 'apps',
    parameters: {
      type: 'object',
      properties: { url: { type: 'string', description: 'Full URL starting with http:// or https://.' } },
      required: ['url']
    }
  },
  {
    name: 'type_text',
    description: 'Type text into the currently focused window, as if on the keyboard.',
    perm: 'control',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string', description: 'The text to type.' } },
      required: ['text']
    }
  },
  {
    name: 'press_key',
    description: 'Press keys using Windows SendKeys syntax, e.g. "{ENTER}", "^c" (Ctrl+C), "%{F4}" (Alt+F4).',
    perm: 'control',
    parameters: {
      type: 'object',
      properties: { keys: { type: 'string', description: 'SendKeys key string.' } },
      required: ['keys']
    }
  },
  {
    name: 'mouse_move',
    description: 'Move the mouse cursor to screen coordinates (pixels).',
    perm: 'control',
    parameters: {
      type: 'object',
      properties: {
        x: { type: 'number', description: 'X coordinate.' },
        y: { type: 'number', description: 'Y coordinate.' }
      },
      required: ['x', 'y']
    }
  },
  {
    name: 'mouse_click',
    description: 'Move the mouse to screen coordinates and click (left button unless button says right).',
    perm: 'control',
    parameters: {
      type: 'object',
      properties: {
        x: { type: 'number', description: 'X coordinate.' },
        y: { type: 'number', description: 'Y coordinate.' },
        button: { type: 'string', description: 'left or right (default left).' }
      },
      required: ['x', 'y']
    }
  },
  {
    name: 'request_camera',
    description: 'Ask for a photo from the webcam so you can describe what is in front of the PC. The description comes back as a tool result.',
    perm: 'camera',
    parameters: {
      type: 'object',
      properties: { question: { type: 'string', description: 'What to look for or describe in the photo.' } },
      required: ['question']
    }
  }
];

function toolsForPerms(perms) {
  return ALL_TOOLS.filter(t => t.perm === null || (perms && perms[t.perm]));
}

async function fetchJson(url, options, timeoutMs) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || 45000);
  try {
    const res = await fetch(url, Object.assign({}, options, { signal: ctrl.signal }));
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { /* keep null */ }
    return { status: res.status, ok: res.ok, json, text };
  } finally {
    clearTimeout(timer);
  }
}

function providerError(providerLabel, status, json, text) {
  let msg = '';
  if (json && json.error && json.error.message) msg = json.error.message;
  else if (json && json.error && typeof json.error === 'string') msg = json.error;
  else if (text) msg = String(text).slice(0, 220);
  return new Error(providerLabel + ' error (HTTP ' + status + ')' + (msg ? ': ' + msg : ''));
}

// ---------------------------------------------------------------- test ----
async function testConnection(provider, key) {
  const meta = PROVIDERS[provider];
  if (!meta) return { ok: false, message: 'Unknown provider.' };
  if (!key) return { ok: false, message: 'No API key saved for ' + meta.label + ' yet.' };
  try {
    let r;
    if (provider === 'gemini') {
      r = await fetchJson('https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(key), { method: 'GET' }, 20000);
    } else if (provider === 'openai') {
      r = await fetchJson('https://api.openai.com/v1/models', { method: 'GET', headers: { 'Authorization': 'Bearer ' + key } }, 20000);
    } else {
      r = await fetchJson('https://api.anthropic.com/v1/models', {
        method: 'GET',
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }
      }, 20000);
    }
    if (r.ok) return { ok: true, message: 'Connected — the ' + meta.label + ' key works.' };
    const err = providerError(meta.label, r.status, r.json, r.text);
    return { ok: false, message: err.message };
  } catch (e) {
    return { ok: false, message: 'Could not reach ' + meta.label + ': ' + (e.name === 'AbortError' ? 'request timed out' : e.message) };
  }
}

// ---------------------------------------------------------------- chat ----
/*
 * runChat({ provider, key, system, history, tools, executeTool })
 *   history: [{role:'user'|'assistant', text}] (not including the new msg)
 *   executeTool(name, args) -> Promise<{result:string, needCamera?:bool, cameraQuestion?:string}>
 * Returns { text } — the final spoken reply.
 * If a request_camera tool fires, executeTool returns needCamera and this
 * function stops and returns { needCamera:true, cameraQuestion } so the
 * renderer can grab a frame and call runVision, then continue the chat.
 */
async function runChat(opts) {
  const meta = PROVIDERS[opts.provider];
  if (!meta) throw new Error('Unknown provider.');
  if (opts.provider === 'gemini') return chatGemini(opts, meta);
  if (opts.provider === 'openai') return chatOpenAI(opts, meta);
  return chatAnthropic(opts, meta);
}

async function chatGemini(opts, meta) {
  const contents = [];
  for (const h of opts.history) {
    contents.push({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.text }] });
  }
  contents.push({ role: 'user', parts: [{ text: opts.userText }] });

  const decls = opts.tools.map(t => ({
    name: t.name, description: t.description, parameters: t.parameters
  }));

  for (let round = 0; round < 4; round++) {
    const body = {
      system_instruction: { parts: [{ text: opts.system }] },
      contents: contents
    };
    if (decls.length) body.tools = [{ functionDeclarations: decls }];
    const r = await fetchJson(
      'https://generativelanguage.googleapis.com/v1beta/models/' + meta.chatModel + ':generateContent?key=' + encodeURIComponent(opts.key),
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
    );
    if (!r.ok) throw providerError(meta.label, r.status, r.json, r.text);
    const cand = r.json && r.json.candidates && r.json.candidates[0];
    const parts = (cand && cand.content && cand.content.parts) || [];
    contents.push({ role: 'model', parts: parts.length ? parts : [{ text: '' }] });

    const calls = parts.filter(p => p.functionCall);
    if (!calls.length) {
      const text = parts.filter(p => typeof p.text === 'string').map(p => p.text).join(' ').trim();
      return { text: text || 'I am here, sir.' };
    }
    const responses = [];
    for (const p of calls) {
      const out = await opts.executeTool(p.functionCall.name, p.functionCall.args || {});
      if (out && out.needCamera) return { needCamera: true, cameraQuestion: out.cameraQuestion || 'Describe what you see.' };
      responses.push({
        functionResponse: {
          name: p.functionCall.name,
          response: { result: String(out && out.result ? out.result : 'done') }
        }
      });
    }
    contents.push({ role: 'user', parts: responses });
  }
  return { text: 'I have done what I can on that, sir.' };
}

async function chatOpenAI(opts, meta) {
  const messages = [{ role: 'system', content: opts.system }];
  for (const h of opts.history) messages.push({ role: h.role, content: h.text });
  messages.push({ role: 'user', content: opts.userText });

  const tools = opts.tools.map(t => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters }
  }));

  for (let round = 0; round < 4; round++) {
    const body = { model: meta.chatModel, messages: messages, temperature: 0.7 };
    if (tools.length) body.tools = tools;
    const r = await fetchJson('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + opts.key },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw providerError(meta.label, r.status, r.json, r.text);
    const msg = r.json && r.json.choices && r.json.choices[0] && r.json.choices[0].message;
    if (!msg) throw new Error('OpenAI returned an empty response.');
    messages.push(msg);
    const calls = msg.tool_calls || [];
    if (!calls.length) {
      return { text: (msg.content || '').trim() || 'I am here, sir.' };
    }
    for (const c of calls) {
      let args = {};
      try { args = JSON.parse(c.function.arguments || '{}'); } catch (e) { args = {}; }
      const out = await opts.executeTool(c.function.name, args);
      if (out && out.needCamera) return { needCamera: true, cameraQuestion: out.cameraQuestion || 'Describe what you see.' };
      messages.push({
        role: 'tool',
        tool_call_id: c.id,
        content: String(out && out.result ? out.result : 'done')
      });
    }
  }
  return { text: 'I have done what I can on that, sir.' };
}

async function chatAnthropic(opts, meta) {
  const messages = [];
  for (const h of opts.history) messages.push({ role: h.role, content: h.text });
  messages.push({ role: 'user', content: opts.userText });

  const tools = opts.tools.map(t => ({
    name: t.name, description: t.description, input_schema: t.parameters
  }));

  for (let round = 0; round < 4; round++) {
    const body = {
      model: meta.chatModel,
      max_tokens: 1024,
      system: opts.system,
      messages: messages
    };
    if (tools.length) body.tools = tools;
    const r = await fetchJson('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': opts.key,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw providerError(meta.label, r.status, r.json, r.text);
    const content = (r.json && r.json.content) || [];
    messages.push({ role: 'assistant', content: content });
    const uses = content.filter(b => b.type === 'tool_use');
    if (!uses.length) {
      const text = content.filter(b => b.type === 'text').map(b => b.text).join(' ').trim();
      return { text: text || 'I am here, sir.' };
    }
    const results = [];
    for (const u of uses) {
      const out = await opts.executeTool(u.name, u.input || {});
      if (out && out.needCamera) return { needCamera: true, cameraQuestion: out.cameraQuestion || 'Describe what you see.' };
      results.push({
        type: 'tool_result',
        tool_use_id: u.id,
        content: String(out && out.result ? out.result : 'done')
      });
    }
    messages.push({ role: 'user', content: results });
  }
  return { text: 'I have done what I can on that, sir.' };
}

// -------------------------------------------------------------- vision ----
async function runVision(opts) {
  const meta = PROVIDERS[opts.provider];
  if (!meta) throw new Error('Unknown provider.');
  const prompt = (opts.question || 'Describe what you see in this photo.') +
    ' Answer in one or two short spoken-style sentences.';
  const b64 = opts.imageBase64;
  let r;
  if (opts.provider === 'gemini') {
    r = await fetchJson(
      'https://generativelanguage.googleapis.com/v1beta/models/' + meta.visionModel + ':generateContent?key=' + encodeURIComponent(opts.key),
      {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [
              { text: prompt },
              { inline_data: { mime_type: 'image/jpeg', data: b64 } }
            ]
          }]
        })
      }
    );
    if (!r.ok) throw providerError(meta.label, r.status, r.json, r.text);
    const cand = r.json && r.json.candidates && r.json.candidates[0];
    const parts = (cand && cand.content && cand.content.parts) || [];
    return { text: parts.filter(p => typeof p.text === 'string').map(p => p.text).join(' ').trim() || 'I could not make out the image, sir.' };
  }
  if (opts.provider === 'openai') {
    r = await fetchJson('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + opts.key },
      body: JSON.stringify({
        model: meta.visionModel,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b64 } }
          ]
        }]
      })
    });
    if (!r.ok) throw providerError(meta.label, r.status, r.json, r.text);
    const msg = r.json && r.json.choices && r.json.choices[0] && r.json.choices[0].message;
    return { text: ((msg && msg.content) || '').trim() || 'I could not make out the image, sir.' };
  }
  // anthropic
  r = await fetchJson('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': opts.key,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: meta.visionModel,
      max_tokens: 512,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } },
          { type: 'text', text: prompt }
        ]
      }]
    })
  });
  if (!r.ok) throw providerError(meta.label, r.status, r.json, r.text);
  const content = (r.json && r.json.content) || [];
  return { text: content.filter(b => b.type === 'text').map(b => b.text).join(' ').trim() || 'I could not make out the image, sir.' };
}

module.exports = { PROVIDERS, SYSTEM_PROMPT, ALL_TOOLS, toolsForPerms, testConnection, runChat, runVision };
