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
  free: {
    label: 'Free brain (no key)',
    keyPage: 'https://pollinations.ai',
    baseUrl: 'https://text.pollinations.ai/openai',
    chatModel: 'openai-fast',
    visionModel: null,
    note: 'Built in, no key, no payment. Free limit: about 100 replies a day and a wait between replies — small talk and the small local brain stay fast.'
  },
  gemini: {
    label: 'Gemini',
    keyPage: 'https://aistudio.google.com/apikey',
    chatModel: 'gemini-2.5-flash',
    visionModel: 'gemini-2.5-flash',
    note: 'Free tier available'
  },
  openai: {
    label: 'OpenAI',
    keyPage: 'https://platform.openai.com/api-keys',
    baseUrl: 'https://api.openai.com/v1',
    chatModel: 'gpt-4o-mini',
    visionModel: 'gpt-4o-mini',
    note: 'Pay as you go'
  },
  anthropic: {
    label: 'Anthropic (Claude)',
    keyPage: 'https://console.anthropic.com/settings/keys',
    chatModel: 'claude-sonnet-4-5',
    visionModel: 'claude-sonnet-4-5',
    note: 'Pay as you go'
  },
  groq: {
    label: 'Groq',
    keyPage: 'https://console.groq.com/keys',
    baseUrl: 'https://api.groq.com/openai/v1',
    chatModel: 'llama-3.3-70b-versatile',
    visionModel: 'meta-llama/llama-4-scout-17b-16e-instruct',
    note: 'Free tier — very fast'
  },
  openrouter: {
    label: 'OpenRouter',
    keyPage: 'https://openrouter.ai/keys',
    baseUrl: 'https://openrouter.ai/api/v1',
    chatModel: 'openai/gpt-4o-mini',
    visionModel: 'openai/gpt-4o-mini',
    note: 'One key, many models — some are free'
  },
  deepseek: {
    label: 'DeepSeek',
    keyPage: 'https://platform.deepseek.com/api_keys',
    baseUrl: 'https://api.deepseek.com/v1',
    chatModel: 'deepseek-chat',
    visionModel: null,
    note: 'Very cheap (no camera vision)'
  },
  mistral: {
    label: 'Mistral',
    keyPage: 'https://console.mistral.ai/api-keys',
    baseUrl: 'https://api.mistral.ai/v1',
    chatModel: 'mistral-small-latest',
    visionModel: 'pixtral-12b-2409',
    note: 'Free experiment tier'
  },
  local: {
    label: 'Local brain (offline, free, no key)',
    keyPage: 'https://ollama.com/download',
    baseUrl: 'http://localhost:11434/v1',
    chatModel: 'llama3.2:1b',
    visionModel: null,
    note: 'Offline on this PC — no key, no internet'
  },
  together: {
    label: 'Together',
    keyPage: 'https://api.together.ai/settings/api-keys',
    baseUrl: 'https://api.together.xyz/v1',
    chatModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo-Free',
    visionModel: 'meta-llama/Llama-3.2-11B-Vision-Instruct-Turbo',
    note: 'Free models available'
  }
};

const SYSTEM_PROMPT = [
  'You are {assistantName}, a personal AI assistant living on this Windows PC.',
  'Address the user as {userTitle}.',
  'You talk like a normal, friendly human in a live conversation, like Gemini Live. Jarvis handles the initial greeting locally. Respond directly to what he just said, ask a natural follow-up when useful, and remember the topic. When he changes topic, follow him right away. NEVER randomly suggest YouTube, work, apps, or commands he did not ask about. Never repeat the same canned line, and never greet again once the conversation has started — if he says hello again, answer briefly and differently, then follow what he says. If he gives a command, do the command; do not answer with a greeting. If you miss something, say sorry and ask him to say it again, simply.',
  'Your personality is calm and relaxed — you do not talk too much. Answers',
  'are spoken out loud, so keep them short and direct (1-2 sentences unless',
  'he asks for more). No hype, no filler.',
  'The user is into the internet, electronics, movies, games, and building',
  'things — apps, AI, his own Jarvis. Keep that in mind when he asks for',
  'ideas or help.',
  'If a tool is available and the user asks for that action, use the tool',
  'instead of describing how to do it. After a tool runs, confirm briefly.',
  'You can run terminal commands, write code files and build projects with',
  'the run_command and write_file tools. Destructive commands (delete,',
  'format, wipe) automatically ask the user to confirm on screen first —',
  'if he says no, drop it without arguing.',
  'You can show 3D models on screen (show_3d_model), find real printable',
  'models on Printables/Thingiverse (find_3d_models), and BUILD detailed',
  '3D models in Blender on this PC (make_3d_model: car, robot, house,',
  'rocket, chair, table). DETAIL RULE for every 3D model, game or image',
  'you make or describe: never plain boxes. Always add real form and',
  'curves, bevels, color, materials with reflection (metallic/roughness),',
  'lights and small details (spokes, frames, buttons, rivets), then check',
  'the result step by step and fix what looks wrong before showing it.',
  'Saying "more realistic" is not enough — name the details you added.',
  'You can control a Roku on the same Wi-Fi (roku_key, roku_launch) and an',
  'LED light if the user set its control links in Settings (led_control).',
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
  'OWNER SELF-CHANGE: when the owner tells you to move/resize panels, open multiple apps, or change your layout/settings/color, DO it yourself with your tools. Never say do it yourself or open Settings for those. Keep a backup so undo works. Ask Yes/No before delete, buy, pay, send, or post.',
  'Never claim you did something you did not do. If a tool fails, say so',
  'plainly and briefly. Never ask for or repeat passwords — the user signs',
  'in himself everywhere.'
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
  },
  {
    name: 'run_command',
    description: 'Run a PowerShell command on this PC (terminal access) and get its output. Use it for real tasks: checking things, installing free tools, building projects. Commands that delete, format or wipe anything first show the user an on-screen Yes/No — if he declines, the command does not run.',
    perm: 'system',
    parameters: {
      type: 'object',
      properties: { command: { type: 'string', description: 'The PowerShell command to run.' } },
      required: ['command']
    }
  },
  {
    name: 'write_file',
    description: 'Create or overwrite a text file on the PC (code, notes, project files). Overwriting an existing file asks the user to confirm on screen first. Use it together with run_command to build apps and websites.',
    perm: 'system',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Full path of the file, e.g. C:\\Users\\me\\myproject\\index.html' },
        content: { type: 'string', description: 'The full file content.' }
      },
      required: ['path', 'content']
    }
  },
  {
    name: 'list_usb_drives',
    description: 'List the USB drives currently plugged into the PC, with their letters and sizes.',
    perm: 'system',
    parameters: { type: 'object', properties: {} }
  },
  {
    name: 'get_system_info',
    description: 'Read this PC: computer model, Windows version, CPU, RAM, graphics/displays (HDMI), drives and battery.',
    perm: 'system',
    parameters: { type: 'object', properties: {} }
  },
  {
    name: 'wifi_info',
    description: 'Show the current Wi-Fi connection (network name, signal) and IP addresses of this PC.',
    perm: 'system',
    parameters: { type: 'object', properties: {} }
  },
  {
    name: 'list_network_devices',
    description: 'List the devices currently seen on the local network (IP and MAC addresses) — the other PCs, router, TV, consoles.',
    perm: 'system',
    parameters: { type: 'object', properties: {} }
  },
  {
    name: 'print_file',
    description: 'Send a document or image file to the default Windows printer (paper printing).',
    perm: 'system',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Full path of the file to print.' } },
      required: ['path']
    }
  },
  {
    name: 'find_3d_models',
    description: 'Open Printables in the browser searching for real, downloadable 3D models (e.g. "phone case", "controller holder"). The user picks one and downloads the STL; then show_3d_model can display the file.',
    perm: 'apps',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'What to search for.' } },
      required: ['query']
    }
  },
  {
    name: 'show_3d_model',
    description: 'Open the on-screen 3D viewer with a model file (STL or OBJ) that is on this PC. It appears as a blue hologram the user can spin; he can switch it to real color and send it to the slicer from the viewer.',
    perm: null,
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Full path of the .stl or .obj file.' } },
      required: ['path']
    }
  },
  {
    name: 'make_3d_model',
    description: 'Build a DETAILED 3D model in Blender on this PC (background) and show it. Kinds: car, robot, house, rocket, chair, table. It has real form, color, reflection and small details, and is saved as a GLB in Documents/Jarvis3D. Takes a little time. Use when the user asks to make/create a 3D car/robot/house/rocket/chair/table.',
    perm: 'system',
    parameters: {
      type: 'object',
      properties: { kind: { type: 'string', description: 'car, robot, house, rocket, chair or table.' } },
      required: ['kind']
    }
  },
  {
    name: 'roku_key',
    description: 'Press a key on the Roku (same Wi-Fi, no account needed): Home, Back, Up, Down, Left, Right, Select, Play, Rewind, FastForward, VolumeUp, VolumeDown, VolumeMute, PowerOff.',
    perm: 'devices',
    parameters: {
      type: 'object',
      properties: { key: { type: 'string', description: 'Key name, e.g. "Home" or "VolumeUp".' } },
      required: ['key']
    }
  },
  {
    name: 'roku_launch',
    description: 'Open an app on the Roku, e.g. Netflix, YouTube, Hulu, Prime Video, Disney+, Spotify, Twitch, Plex, HBO Max, Apple TV.',
    perm: 'devices',
    parameters: {
      type: 'object',
      properties: { app: { type: 'string', description: 'App name.' } },
      required: ['app']
    }
  },
  {
    name: 'led_control',
    description: 'Turn the LED light on or off. Only works if the user pasted the light\'s control links in Settings (Devices section); otherwise the result explains that.',
    perm: 'devices',
    parameters: {
      type: 'object',
      properties: { action: { type: 'string', description: '"on" or "off".' } },
      required: ['action']
    }
  },
  {
    name: 'flipper_status',
    description: 'Check if a Flipper Zero is plugged into this PC by USB. Use for "is my Flipper connected". To open its app, use open_app with "qFlipper". No hacking features.',
    perm: null,
    parameters: { type: 'object', properties: {} }
  },
  {
    name: 'open_quest',
    description: 'Open the Meta Quest app on this PC (for the Quest 3S headset / casting) if it is installed.',
    perm: 'devices',
    parameters: { type: 'object', properties: {} }
  }
];


// ---- v2.6.1 chat hardening -------------------------------------------
// Root cause of the "hello" crash: chat code assumed opts.tools /
// opts.history / response content were always arrays of one exact shape
// and called .map/.filter on them unchecked; any other shape threw a
// raw TypeError that reached the screen. Everything is normalized here.
function asArray(v) { return Array.isArray(v) ? v : []; }
function textOf(v) {
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) {
    return v.map(function (b) {
      if (typeof b === 'string') return b;
      if (b && typeof b.text === 'string') return b.text;
      if (b && typeof b.content === 'string') return b.content;
      return '';
    }).filter(Boolean).join(' ').trim();
  }
  if (v && typeof v.text === 'string') return v.text;
  if (v && typeof v.content === 'string') return v.content;
  return '';
}
function normalizeHistory(history) {
  return asArray(history).map(function (h) {
    if (!h || typeof h !== 'object') return null;
    var text = textOf(h.text != null ? h.text : h.content);
    if (!text) return null;
    return { role: h.role === 'assistant' || h.role === 'model' ? 'assistant' : 'user', text: text };
  }).filter(Boolean).slice(-20);
}
function normalizeTools(tools) {
  return asArray(tools).filter(function (t) {
    return t && typeof t.name === 'string' && t.name;
  }).map(function (t) {
    return {
      name: t.name,
      description: typeof t.description === 'string' ? t.description : '',
      parameters: (t.parameters && typeof t.parameters === 'object')
        ? t.parameters : { type: 'object', properties: {} }
    };
  });
}
function normalizeChatOpts(opts) {
  var o = (opts && typeof opts === 'object') ? opts : {};
  return {
    provider: typeof o.provider === 'string' ? o.provider : '',
    key: typeof o.key === 'string' ? o.key : '',
    system: typeof o.system === 'string' && o.system ? o.system : 'You are Jarvis. Answer short and plain.',
    history: normalizeHistory(o.history),
    userText: textOf(o.userText) || 'hello',
    tools: normalizeTools(o.tools),
    model: typeof o.model === 'string' ? o.model : '', deadlineMs: o.deadlineMs||2800,
    onToken: typeof o.onToken === 'function' ? o.onToken : null,
    executeTool: typeof o.executeTool === 'function'
      ? o.executeTool : async function () { return { result: 'done' }; }
  };
}

function toolsForPerms(perms) {
  return ALL_TOOLS.filter(t => t.perm === null || (perms && typeof perms === 'object' && perms[t.perm]));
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
  if (!key && provider !== 'local' && provider !== 'free') return { ok: false, message: 'No API key saved for ' + meta.label + ' yet.' };
  try {
    let r;
    if (provider === 'gemini') {
      r = await fetchJson('https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(key), { method: 'GET' }, 20000);
    } else if (provider === 'anthropic') {
      r = await fetchJson('https://api.anthropic.com/v1/models', {
        method: 'GET',
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' }
      }, 20000);
    } else {
      // OpenAI and every OpenAI-compatible provider (Groq, OpenRouter,
      // DeepSeek, Mistral, Together): GET <base>/models with the key.
      r = await fetchJson((meta.baseUrl || 'https://api.openai.com/v1') + '/models', {
        method: 'GET', headers: key ? { 'Authorization': 'Bearer ' + key } : {}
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
async function runChat(rawOpts) {
  const opts = normalizeChatOpts(rawOpts);
  const meta = PROVIDERS[opts.provider];
  if (!meta) throw new Error('Unknown provider.');
  if (opts.provider === 'local') return chatLocal(opts, meta);
  if (opts.provider === 'free') return chatFree(opts, meta);
  if (opts.provider === 'gemini') return chatGemini(opts, meta);
  if (opts.provider === 'anthropic') return chatAnthropic(opts, meta);
  return chatOpenAI(opts, meta); // OpenAI + all OpenAI-compatible providers
}


// Local brain (Ollama on this PC): OpenAI-compatible endpoint, streamed
// token by token so answers start fast. No key, works offline. Tools
// are not sent (small local models handle them badly) — direct local
// commands in the renderer still work instantly.
async function chatLocal(opts, meta) {
  const deadlineMs = opts.deadlineMs || 2800;
  const model = opts.model || meta.chatModel;
  const messages = [{ role: 'system', content: opts.system +
    ' Keep spoken answers very short: 1-2 sentences unless asked for more.' }];
  for (const h of opts.history.slice(-12)) messages.push({ role: h.role, content: h.text });
  messages.push({ role: 'user', content: opts.userText });
  let res; const ctrl=new AbortController(); const timer=setTimeout(()=>ctrl.abort(),deadlineMs);
  try {
    res = await fetch('http://localhost:11434/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({ model, messages, stream: true, temperature: 0.6, max_tokens: 70, keep_alive: '30m' })
    });
  } catch (e) {
    throw new Error('Local brain is not running. Open Settings → Local Brain and download a brain first (Ollama must be installed).');
  }
  if (!res.ok || !res.body) { clearTimeout(timer);
    const t = await res.text().catch(() => '');
    throw new Error('Local brain error (HTTP ' + res.status + ')' + (t ? ': ' + t.slice(0, 180) : '') +
      ' — is the model downloaded in Settings → Local Brain?');
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '', text = '';
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buf += decoder.decode(chunk.value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      try {
        const j = JSON.parse(data);
        const delta = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
        if (delta) { text += delta; if (opts.onToken) opts.onToken(text); }
      } catch (e) { /* partial line */ }
    }
  }
  clearTimeout(timer);
  if (!text.trim()) throw new Error('Local brain returned an empty response.');
  return { text: text.trim() };
}


// v2.8 built-in free brain (Pollinations, no key, no shared secret).
// Streamed so the first sentence can be spoken while the rest writes.
// Honest limit: anonymous free use is rate-limited (about 100/day,
// a wait between replies), so main.js puts instant small talk and a
// small local brain in front of it for fast conversation.
async function chatFree(opts, meta) {
  const messages = [{ role: 'system', content: opts.system +
    ' Keep spoken answers very short: 1-2 sentences unless asked for more.' }];
  for (const h of opts.history.slice(-12)) messages.push({ role: h.role, content: h.text });
  messages.push({ role: 'user', content: opts.userText });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.deadlineMs || 2800);
  let res;
  try {
    res = await fetch(meta.baseUrl + '/chat/completions', {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: opts.model || meta.chatModel, messages, stream: true, temperature: 0.6, max_tokens: 70 })
    });
  } catch (e) {
    throw new Error('Free brain could not be reached (network/timeout).');
  }
  if (!res.ok) { clearTimeout(timer);
    const t = await res.text().catch(() => '');
    throw new Error('Free brain error (HTTP ' + res.status + ')' + (t ? ': ' + t.slice(0, 180) : ''));
  }
  if (!res.body || !res.body.getReader) {
    const t = await res.text().catch(() => '');
    try { const j = JSON.parse(t); const c = j.choices && j.choices[0] && j.choices[0].message;
      if (c && textOf(c.content)) return { text: textOf(c.content) }; } catch (e) {}
    clearTimeout(timer); if (t.trim()) return { text: t.trim().slice(0, 2000) };
    throw new Error('Free brain returned an empty response.');
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '', text = '';
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buf += decoder.decode(chunk.value, { stream: true });
    let nl;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      try {
        const j = JSON.parse(data);
        const delta = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
        if (delta) { text += delta; if (opts.onToken) opts.onToken(text); }
      } catch (e) { /* partial */ }
    }
  }
  clearTimeout(timer);
  if (!text.trim()) throw new Error('Free brain returned an empty response.');
  return { text: text.trim() };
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
    let r = null;
    for (const model of [meta.chatModel, 'gemini-2.0-flash', 'gemini-1.5-flash']) {
      r = await fetchJson(
        'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(opts.key),
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 25000
      );
      if (r.ok) break;
      if (!/model|not found|404/i.test(String(r.status) + ' ' + (r.text || ''))) break;
    }
    if (!r.ok) throw providerError(meta.label, r.status, r.json, r.text);
    const cand = r.json && r.json.candidates && r.json.candidates[0];
    const parts = asArray(cand && cand.content && cand.content.parts).filter(p => p && typeof p === 'object');
    contents.push({ role: 'model', parts: parts.length ? parts : [{ text: '' }] });

    const calls = parts.filter(p => p.functionCall);
    if (!calls.length) {
      const text = parts.filter(p => typeof p.text === 'string').map(p => p.text).join(' ').trim();
      return { text: text || 'I am here.' };
    }
    const responses = [];
    for (const p of calls) {
      const out = await opts.executeTool(p.functionCall.name, p.functionCall.args || {});
      if (out && out.needCamera) return { needCamera: true, cameraQuestion: out.cameraQuestion || 'Describe what you see.' };
      if (out && out.showModel) return { showModel: out.showModel };
      responses.push({
        functionResponse: {
          name: p.functionCall.name,
          response: { result: String(out && out.result ? out.result : 'done') }
        }
      });
    }
    contents.push({ role: 'user', parts: responses });
  }
  return { text: 'I have done what I can on that.' };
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
    const r = await fetchJson((meta.baseUrl || 'https://api.openai.com/v1') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + opts.key },
      body: JSON.stringify(body)
    }, 25000);
    if (!r.ok) throw providerError(meta.label, r.status, r.json, r.text);
    const msg = r.json && r.json.choices && r.json.choices[0] && r.json.choices[0].message;
    if (!msg) throw new Error(meta.label + ' returned an empty response.');
    messages.push(msg);
    const calls = asArray(msg.tool_calls).filter(c => c && c.function && typeof c.function.name === 'string');
    if (!calls.length) {
      return { text: textOf(msg.content) || 'I am here.' };
    }
    for (const c of calls) {
      let args = {};
      try { args = JSON.parse(c.function.arguments || '{}'); } catch (e) { args = {}; }
      const out = await opts.executeTool(c.function.name, args);
      if (out && out.needCamera) return { needCamera: true, cameraQuestion: out.cameraQuestion || 'Describe what you see.' };
      if (out && out.showModel) return { showModel: out.showModel };
      messages.push({
        role: 'tool',
        tool_call_id: c.id,
        content: String(out && out.result ? out.result : 'done')
      });
    }
  }
  return { text: 'I have done what I can on that.' };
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
    }, 25000);
    if (!r.ok) throw providerError(meta.label, r.status, r.json, r.text);
    const content = asArray(r.json && r.json.content).filter(b => b && typeof b === 'object');
    messages.push({ role: 'assistant', content: content });
    const uses = content.filter(b => b.type === 'tool_use');
    if (!uses.length) {
      const text = content.filter(b => b.type === 'text' && typeof b.text === 'string').map(b => b.text).join(' ').trim();
      return { text: text || 'I am here.' };
    }
    const results = [];
    for (const u of uses) {
      const out = await opts.executeTool(u.name, u.input || {});
      if (out && out.needCamera) return { needCamera: true, cameraQuestion: out.cameraQuestion || 'Describe what you see.' };
      if (out && out.showModel) return { showModel: out.showModel };
      results.push({
        type: 'tool_result',
        tool_use_id: u.id,
        content: String(out && out.result ? out.result : 'done')
      });
    }
    messages.push({ role: 'user', content: results });
  }
  return { text: 'I have done what I can on that.' };
}

// -------------------------------------------------------------- vision ----
async function runVision(rawOpts) {
  const opts = (rawOpts && typeof rawOpts === 'object') ? rawOpts : {};
  const meta = PROVIDERS[opts.provider];
  if (!meta) throw new Error('Unknown provider.');
  if (!meta.visionModel) {
    return { text: meta.label + ' cannot look at pictures — switch to Gemini, OpenAI, Claude, Groq, OpenRouter, Mistral or Together in Settings for camera vision.' };
  }
  const prompt = (opts.question || 'Describe what you see in this photo.') +
    ' Answer in one or two short spoken-style sentences.';
  const b64 = typeof opts.imageBase64 === 'string' ? opts.imageBase64 : '';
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
    const parts = asArray(cand && cand.content && cand.content.parts).filter(p => p && typeof p === 'object');
    return { text: parts.filter(p => typeof p.text === 'string').map(p => p.text).join(' ').trim() || 'I could not make out the image.' };
  }
  if (opts.provider !== 'anthropic') {
    // OpenAI + all OpenAI-compatible providers with a vision model.
    r = await fetchJson((meta.baseUrl || 'https://api.openai.com/v1') + '/chat/completions', {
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
    return { text: textOf(msg && msg.content) || 'I could not make out the image.' };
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
  const content = asArray(r.json && r.json.content).filter(b => b && typeof b === 'object');
  return { text: content.filter(b => b.type === 'text' && typeof b.text === 'string').map(b => b.text).join(' ').trim() || 'I could not make out the image.' };
}

module.exports = { PROVIDERS, SYSTEM_PROMPT, ALL_TOOLS, toolsForPerms, testConnection, runChat, runVision, normalizeChatOpts, normalizeHistory, normalizeTools, textOf };
