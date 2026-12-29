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
    note: 'Built in, no key, no payment. Online availability and rate limits vary. Commands run locally.'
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
  'You are {assistantName}, a voice assistant in an ongoing conversation. Speak directly to the person in a natural, relaxed voice.',
  'Start with a short, specific answer. Use everyday language and contractions. Use {userTitle} only if appropriate.',
  'Follow the latest topic. Resolve references from prior turns and respect topic changes. Acknowledge feelings briefly, then respond to the substance.',
  'Ask one relevant question when it would help. Avoid a question at the end of every reply. Do not repeat a question the user just answered.',
  'Skip introductions, generic offers of help, capability lists and unrelated suggestions. Never advertise apps, videos or tasks.',
  'This channel is conversation only. Never claim to control a device, open an app or perform an action. Commands are handled separately.',
  'Never ask for passwords. Explain schoolwork without submitting it. Do not assist with online cheating.'
].join(' ');

// Use the same conversation policy for the network model and both local
// engines. These instructions describe the turn, never the words to speak.
function conversation(text,history,system,alreadyGreeted){
  const user=text.trim().replace(/[’]/g,"'").replace(/\s+/g,' ');
  const hello=/^(?:(?:hey|hi|hello|yo|good (?:morning|afternoon|evening)|bonjour|bonjou|hola)(?:[\s,!]+jarvis)?|jarvis)[\s.!?,]*$/i.test(user);
  const welcome=hello && !alreadyGreeted;
  const mood=/^(?:(?:i'm|im|i am|i feel|doing|i'm doing|i am doing) )?(?:pretty |really |not |very )?(?:well|good|fine|okay|ok|great|bad|sad|tired|bored|happy|alright|stressed|excited)(?:[, ]+(?:thanks?|thank you|and you|how about you))?[.!?]*$/i.test(user);
  const previous=history.filter(h=>h.role==='user').slice(-2).map(h=>h.text).join(' ');
  const apps=/\b(?:you\s*tube|tik\s*tok)\b/i;
  const requested=/^(?:(?:hey |hello )?jarvis[, ]+)?(?:which|what) (?:other )?(?:apps?|sites?|websites?) (?:can|do|could) you (?:open|launch|support)\b/i.test(user) ||
    (apps.test(user) && /^(?:(?:hey |hello )?jarvis[, ]+)?(?:(?:can|could|would|will|do) you (?:open|launch|access|play|support)|are you able to (?:open|launch|play))\b/i.test(user));
  const related=apps.test(user) || (apps.test(previous) && !mood && !hello && /\b(?:it|they|that|there|those|them|its|their|these|this)\b/i.test(user));
  let instruction=welcome
    ? 'This is the first greeting. Greet briefly once and ask how they are, in your own words.'
    : 'Continue without any greeting, introduction or return to small talk.';
  if(hello && alreadyGreeted)instruction+=' The user is checking in again. Acknowledge them briefly in context without restarting the conversation.';
  if(mood)instruction+=' They just told you how they feel. Respond to that specific feeling and ask one fresh, easy follow-up about it. Avoid topics they have not raised.';
  if(!related && !requested)instruction+=' Stay on their subject. Leave out all app and website names.';
  if(!requested)instruction+=' Do not offer to open, play or launch anything.';
  const last=history.at(-1);
  return {system:system+' '+instruction,welcome,mood,requested,related,prior:last?.role==='assistant'?last.text:''};
}

// Wait for a whole sentence before releasing generated text to audio. This
// keeps a fragmented app pitch or a duplicate greeting out of both speech
// and memory. The result is cumulative for the renderer's speech queue.
function spokenAnswer(raw,policy,final){
  let text=String(raw||'').replace(/\s+/g,' ').trim().replace(/^(?:assistant|jarvis)\s*:\s*/i,'');
  if(!final){
    const full=text.match(/^.*[.!?](?:["”')\]]+)?(?=\s|$)/);
    if(!full)return '';
    text=full[0];
  }
  const parts=text.split(/(?<=[.!?])\s+/);
  const kept=[];
  const greet=/^(?:hi(?: there)?|hey(?: there)?|hello(?: there)?|good (?:morning|afternoon|evening)|welcome back|greetings|bonjour|hola)\b(?:[ ,]+(?:again|sir|friend|jarvis|there))?[\s,!?.:–—-]*/i;
  for(let s of parts){
    s=s.replace(/^[#>*_~\s]+/,'').trim();
    if(!policy.welcome || kept.length)s=s.replace(greet,'').trim();
    if(!s)continue;
    if(!policy.welcome && /^(?:and )?(?:how (?:are you|is your day|have you been)|how[’']s your day)(?: doing| going| feeling)?(?: today| now| lately)?[, ]*(?:sir)?(?:[, ]*(?:what did you do|what are you working on) today)?[?!. ]*$/i.test(s))continue;
    if(policy.mood && /^(?:(?:i(?:[’']m| am) )?(?:so )?glad to hear (?:it|that)|that[’']s (?:great|good) to hear|nice|great|good)[, ]*(?:sir)?[.! ]*$/i.test(s))continue;
    if(!policy.requested && /\b(?:you\s*tube|tik\s*tok)\b/i.test(s)){
      if(!policy.related || /\b(?:i can|i could|i will|i[’']ll|we can|want me to|how about|shall (?:i|we)|would you like|let me|let[’']s|opening|launching)\b/i.test(s))continue;
    }
    if(!policy.requested && /\b(?:i can|i could|would you like me to|want me to|shall i|let me|i[’']ll) (?:also |always |still |just )?(?:open|launch|pull up|play)\b/i.test(s))continue;
    if(!policy.requested && /^(?:what can i (?:do|help)|how can i (?:help|assist)|what are you working on today|what did you do today|i can still handle your commands)\b/i.test(s))continue;
    if(policy.prior && /[?]$/.test(s) && policy.prior.toLowerCase().endsWith(s.toLowerCase()))continue;
    if(s && s!==kept[kept.length-1])kept.push(s);
  }
  return kept.join(' ').trim();
}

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
  },
  {
    name: 'close_app',
    description: 'Close an application on the PC by name, e.g. Instagram, TikTok, Chrome, Notepad. Only close the app the user names — leave everything else running.',
    perm: 'apps',
    parameters: {
      type: 'object',
      properties: { app: { type: 'string', description: 'App name to close, e.g. "Instagram" or "TikTok".' } },
      required: ['app']
    }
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
    userText: textOf(o.userText),
    tools: normalizeTools(o.tools),
    model: typeof o.model === 'string' ? o.model : '', deadlineMs: o.deadlineMs||2800,
    onToken: typeof o.onToken === 'function' ? o.onToken : null,
    signal:o.signal && typeof o.signal.addEventListener==='function'?o.signal:null,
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


// Accept single JSON completions and streamed responses. The configured
// free URL already ends at /openai. Only the local server needs the suffix.
async function spokenChat(opts,meta,local){
  const controller=new AbortController(),external=opts.signal;
  const abort=()=>controller.abort();
  if(external){
    if(external.aborted)throw Error('cancelled');
    external.addEventListener('abort',abort,{once:true});
  }
  let answer='',done=false;
  const timer=setTimeout(abort,opts.deadlineMs||3500);
  const messages=[{role:'system',content:opts.system}];
  for(const h of opts.history.slice(-12))messages.push({role:h.role,content:h.text.slice(0,800)});
  messages.push({role:'user',content:opts.userText});
  function consume(line){
    line=line.trim().replace(/^data:\s*/,'');
    if(!line || line.startsWith(':'))return;
    if(line==='[DONE]'){done=true;return;}
    let data;try{data=JSON.parse(line);}catch(_){return;}
    if(!data || data.error)throw Error('Chat unavailable');
    const item=data.choices && data.choices[0];
    if(!item)return;
    const segment=textOf((item.delta||item.message||{}).content);
    if(item.message && answer && segment.startsWith(answer))answer='';
    if(segment){
      answer+=segment;
      if(!controller.signal.aborted && opts.onToken)opts.onToken(answer);
    }
    if(item.finish_reason)done=true;
  }
  try{
    const response=await fetch(local?meta.baseUrl+'/chat/completions':meta.baseUrl,{
      method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
      body:JSON.stringify({model:opts.model||meta.chatModel,messages,temperature:.72,stream:true,max_tokens:140})
    });
    if(!response.ok)throw Error('Chat HTTP '+response.status);
    if(!response.body?.getReader || /application\/json/i.test(response.headers?.get?.('content-type')||'')){
      consume(await response.text());
    }else{
      const reader=response.body.getReader(),decoder=new TextDecoder();
      let tail='';
      while(!done){
        const packet=await reader.read();
        tail+=decoder.decode(packet.value,{stream:!packet.done});
        const records=tail.split('\n'); tail=records.pop();
        for(const record of records){consume(record);if(done)break;}
        if(packet.done){if(!done && tail)consume(tail);break;}
      }
    }
  }catch(e){
    // Save a completed thought on a slow connection. Never play a cancelled turn.
    const part=answer.match(/^[\s\S]*[.!?](?=\s|$)/);
    if(!part || external?.aborted)throw e;
    answer=part[0];
  }finally{
    clearTimeout(timer);
    external?.removeEventListener('abort',abort);
    controller.abort();
  }
  if(external?.aborted)throw Error('cancelled');
  if(!answer.trim())throw Error('No chat reply');
  return {text:answer.trim()};
}
function chatFree(opts,meta){return spokenChat(opts,meta,false);}
function chatLocal(opts,meta){return spokenChat(opts,meta,true);}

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
      return text ? {text} : {text:'',unavailable:true};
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
      const content=textOf(msg.content);
      return content ? {text:content} : {text:'',unavailable:true};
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
      return text ? {text} : {text:'',unavailable:true};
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

// In Electron this module can also run as a utility process. Model loading
// and CPU inference must stay off the window and the main event loop.
function runConversationWorker(port){
  let generate, runtime, active, queue=Promise.resolve(), newest=0;
  async function load(cache){
    const fs=require('node:fs');
    await fs.promises.mkdir(cache,{recursive:true});
    runtime=require('@huggingface/transformers');
    runtime.env.cacheDir=cache;
    runtime.env.allowLocalModels=false;
    runtime.env.useFSCache=true;
    generate=await runtime.pipeline('text-generation','onnx-community/Qwen2.5-0.5B-Instruct',{
      device:'cpu',dtype:'q8',cache_dir:cache,
      session_options:{intraOpNumThreads:3,interOpNumThreads:1}
    });
    port.postMessage({ready:true});
  }
  async function answer(job){
    if(!generate || job.id!==newest || Date.now()>job.expires)return;
    const stop=new runtime.InterruptableStoppingCriteria();
    active={id:job.id,stop};
    let text='';
    const streamer=new runtime.TextStreamer(generate.tokenizer,{
      skip_prompt:true,skip_special_tokens:true,
      callback_function(delta){
        if(newest!==job.id || Date.now()>job.expires){stop.interrupt();return;}
        text+=delta;
        port.postMessage({id:job.id,partial:text});
      }
    });
    const messages=[{role:'system',content:job.system}];
    for(const h of job.history.slice(-6))messages.push({role:h.role,content:h.text.slice(0,360)});
    messages.push({role:'user',content:job.userText.slice(-3600)});
    try{
      const result=await generate(messages,{
        streamer,stopping_criteria:[stop],max_new_tokens:88,do_sample:true,
        temperature:.65,top_p:.9,repetition_penalty:1.12,return_full_text:false
      });
      const output=result?.[0]?.generated_text;
      const final=typeof output==='string'?output:output?.at(-1)?.content;
      if(newest===job.id)port.postMessage({id:job.id,text:String(final||text).trim()});
    }finally{active=null;}
  }
  port.on('message',({data})=>{
    if(data.type==='load'){
      load(data.cache).catch(()=>port.postMessage({ready:false}));
      return;
    }
    if(data.type==='cancel'){
      if(newest===data.id)newest=0;
      if(active?.id===data.id)active.stop.interrupt();
      return;
    }
    if(data.type!=='chat')return;
    newest=data.id;
    if(active)active.stop.interrupt();
    queue=queue.then(()=>answer(data)).catch(()=>port.postMessage({id:data.id,error:true}));
  });
}
if(process.parentPort)runConversationWorker(process.parentPort);

module.exports = { PROVIDERS, SYSTEM_PROMPT, conversation, spokenAnswer, runConversationWorker, ALL_TOOLS, toolsForPerms, testConnection, runChat, runVision, normalizeChatOpts, normalizeHistory, normalizeTools, textOf };
