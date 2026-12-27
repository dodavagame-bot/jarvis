# Jarvis v2.9.0

One built-in free brain for everybody — no brain picker, no API key boxes, no local-brain section in Settings. Busy brain switches/retries inside, never shows a busy message. Natural Kokoro man voice downloads automatically in background, Piper fallback until ready. Test voice button only.

# Jarvis — Live AI Assistant (Windows, Linux/Chromebook, Mac)

**v2.8.0:** built-in free brain, no API key for anybody (Pollinations; honest limit ~100 replies/day + wait between replies), instant small talk, streamed sentence-by-sentence speech, brain auto-switch never dead-ends (Gemini model fallback → saved-key brains → small fast local Qwen preferred over slow 14B → free brain), Refresh monitors pops second screen immediately, voice "call me in 5 minutes" free ring. **v2.7.0:** everything automatic (listening + human voice download themselves, headphone mic auto), brain auto-retry, simple Settings, small top text, smaller pulsing circle, Rise particle human/objects, news panels, open apps inside Jarvis panel, vision highlight. **v2.6.4:** Chromebook fix — download is now a .deb (ChromeOS installs it by double-click in Linux apps; the old .AppImage said "file type is not supported"); Mac .dmg is now universal (Intel + Apple silicon, one file). Still only 3 downloads. **v2.6.3:** microphone fix (pick headphone mic, Test mic with live level + heard words, plain Windows-privacy errors, "Listening… / I heard: …" on main screen, free local Whisper ears download ~151 MB, no key; auto-listen only after mic works), Kali ISO download removed, MIT LICENSE + SignPath signing prep, short app description. **v2.6.2:** own human voice (Piper, free forever, no API key/payment, 10 man voices, only chosen downloads ~86 MB first time, offline after; ElevenLabs extra only), second screen never auto-opens (Allow switch; opens only on command/project). **v2.6.1:** urgent chat fix ("hello" always answered, plain errors, no raw code), simple Settings (Brain/Voice/Connections, rest collapsed; Skills + 3D Maker sections removed, commands still work), deepest natural voice defaults. **v2.6.0:** Blender 3D Maker (detailed car/robot/house/rocket/chair/table built in background Blender, GLB to Documents/Jarvis3D, shown on second screen; asks Yes/No before free install), Skills catalog + search + "what skills do you have" (real skills only, honest count), detail rule in the brain (form/color/reflection, never plain boxes). **v2.5.3:** professional second-monitor 3D sports car (no boxy robot), big VOICE section right after AI Brain with always-visible ElevenLabs key box + Test voice, silent alerts by default (Speak alerts toggle OFF). v2.5.2: one Shopify connect, "I signed in ✓" fallback, Meta Horizon never auto-opens, clearer labels. v2.5.1: 8 more Connections (Shopify, WhatsApp, Telegram,
Discord, Spotify, Twitch, GitHub, Amazon) with in-app
Connect/Disconnect, Shopify shirt-design help, Meta Quest real
connect check + 30-second watch, free "call me" ringing your other
Jarvis (no Google Voice popup), "see my screen" vision, and
installed-games list/open (Steam/Epic/Start Menu; playing for you
is not ready yet).

**v2.5.0:** second-monitor dashboard (clock/weather/PC stats/3D),
monitor/TV names, 3D viewer for STL/OBJ/GLB + built-in car/robot/
heart/house, Wi-Fi scan with Roku control, Flipper Bluetooth check,
free offline **Local Brain** downloads (Small ~1.3 GB to Biggest
~43 GB, honest RAM warnings), background tray mode, video clips,
and installers for Windows (.exe), Linux/Chromebook (.deb)
and Mac (.dmg, unsigned). iOS: no app yet (Apple charges yearly).

A full-screen Windows desktop app: a detailed red-pink HUD emblem on a
completely black screen (with a faint grid of squares behind it), wired to
a real AI brain you choose — Gemini, OpenAI, or Claude — with a natural
speaking voice, long-term memory, camera vision, and (only if you enable
them) PC control powers.

Built to the reference look Dodava picked,
with **JARVIS** in red stylized lettering in the center.

## The look

- Pure black background + a faint, slowly drifting grid
  (rgba(255,255,255,0.05) lines — barely visible on purpose).
- The emblem is built in layers: a neon core tube with baked bloom
  (#FF2D55 → #FF5C8A), an inner echo tube and thin rings, faint crosshair,
  corner brackets — plus two counter-rotating detail layers: broken
  white/red-pink arc segments with node dots and a red tick ring, and a
  120-notch degree ring with tiny numerals, a dashed ring, and satellite
  HUD marks (dots, double-dashes, squares) floating outside.
- The detail layers are **pre-rendered once** to offscreen canvases; each
  frame only rotates/scales them, so it stays at full detail without
  costing frames.

## It's live — four states

| State | Behavior |
|---|---|
| **idle** | Slow breathing pulse, gentle rotation. |
| **listening** | Pulses with your real voice via the microphone (WebAudio analyser). Falls back to a gentle breath if the mic is off — never a dead screen. |
| **thinking** | Faster counter-rotation + shimmer while the AI works. |
| **talking** | Heartbeat (double-thump) pulse — ring and JARVIS lettering swell together while he speaks. |

Ask **"what time is it"** (voice or typed) and a big clock + date pops up
above the ring while he answers, then fades.

## The brain

- **Settings** (gear, bottom right) → pick **Gemini / OpenAI / Claude**,
  paste an API key, **Test connection**. "Get an API key" opens the
  provider's official page in your browser:
  Gemini → aistudio.google.com/apikey ·
  OpenAI → platform.openai.com/api-keys ·
  Anthropic → console.anthropic.com/settings/keys
- Keys are encrypted with Electron **safeStorage** (Windows DPAPI) and
  stored in `userData/config.json`. They are never written to this
  project, never logged, and never exposed to the renderer — all provider
  calls happen in the main process (`providers.js`).
- **Chat**: type in the bottom bar, or press **Mic** and talk.
  Speech recognition is attempted honestly — in Electron it may be
  unavailable (Google's speech service needs a Google API key); when it
  is, the mic still animates the ring and typing always works.
- **Voice**: the most natural `speechSynthesis` voice is picked by
  default (Microsoft Aria/Jenny/Guy, Google US English preferred);
  change voice/speed/pitch in Settings.
- **Memory**: `userData/memory.json` — conversation history (last 60
  entries kept, last 20 used as context) + a facts list. "Remember …"
  saves a fact instantly; the AI can also save facts with its
  `remember_fact` tool, and facts are fed back into its system prompt.
  Because memory lives in userData, **app updates never erase it**.
- **No key saved?** Jarvis still opens, looks alive, and answers
  time/date offline — and politely tells you to add a key in Settings.

## PC control (Settings toggles, all OFF by default)

Implemented in the main process via short PowerShell helpers
(`control.js`) — a small, fixed tool set the AI may call:

- `open_app` / `open_url` (toggle: **Open apps**)
- `type_text` / `press_key` (SendKeys) / `mouse_move` / `mouse_click`
  (user32 SetCursorPos/mouse_event) (toggle: **Mouse & keyboard**)
- `request_camera` (toggle: **Camera**) — the renderer captures one
  webcam frame (small preview shown, nothing recorded/saved) and the
  selected provider's vision model describes it.
- Always available: `get_time`, `remember_fact`.

There is deliberately **no shell tool and no file-deletion tool** — the
AI can never run arbitrary commands. Every control action is flashed on
screen ("Opening Chrome…") while it happens.

## Files

- `main.js` — Electron window, encrypted config store, memory store, IPC,
  tool execution. (Also holds a dev-only screenshot hook: set
  `JARVIS_CAPTURE_DIR` + `JARVIS_SCENARIO` = idle|settings|clock|talking|icon.)
- `preload.js` — the only renderer↔main bridge (`window.jarvis`).
- `providers.js` — Gemini / OpenAI / Anthropic: test, chat with tools, vision.
- `control.js` — PowerShell PC-control helpers (Windows).
- `index.html` — screen layout: canvas, clock overlay, chat bar, camera
  preview, settings panel, memory viewer.
- `renderer.js` — the emblem, states, mic, TTS, chat flow, settings wiring.
- `build/icon.png` — app/installer icon (the detailed emblem on black,
  rendered from the app itself).
- `preview/` — verification screenshots from the real app (headless Electron).
- `.github/workflows/build-windows.yml` — Windows installer build + release.

## Run it (developer)

```powershell
npm install
npm start
```

## Build the Windows installer

The `.exe` is built by GitHub Actions on a Windows runner (same pattern
as the App Church project) — it cannot be built in a Linux VM:

1. Push this project to the GitHub repo **`dodavagame-bot/jarvis`**
   (if the repo gets a different name, update the `publish` block in
   `package.json` and the alias link comment in the workflow).
2. The **Build Windows Installer** workflow runs automatically on pushes
   that touch the app files, or start it manually (workflow_dispatch).
3. It builds with electron-builder (`npm run dist:win -- --publish never`)
   and publishes to the GitHub Release for the `package.json` version:
   - `Jarvis-Setup-v2.0.0.exe` — the real NSIS installer
   - `latest.yml` / `latest-mac.yml` / `latest-linux.yml` — tiny text
     files the in-app Upgrade button needs; people
     only download the 3 installers (.exe / universal .dmg / .deb). No duplicate alias, no
     blockmaps. GitHub itself adds Source code zip/tar.gz to every
     release — that part cannot be turned off.

Installing puts a desktop shortcut named **Jarvis** on the desktop.

## Status / honesty box

Verified in headless Electron on Linux (see `preview/v2-*.png`): the main
screen, the detailed emblem up close, the settings panel, the clock
overlay, and the no-key startup path (the app reaches the main screen
with zero errors and no key saved).

Still needs Dodava's Windows PC to prove:

- The installer `.exe` itself (built by GitHub Actions after publishing).
- A real API call with his own key (Test connection / first chat).
- Microphone, camera, and `speechSynthesis` voices on his hardware
  (headless Linux has none of these).
- Speech recognition availability inside Electron on Windows.
- PowerShell mouse/keyboard control on Windows (returns "only works on
  Windows" when run elsewhere, by design).
- The Anthropic model name in `providers.js` (`claude-sonnet-4-5`) —
  if Anthropic has renamed it by install time, the Test connection error
  message will say so and it's a one-line fix.


## Safety — is Jarvis a virus?

No. Jarvis is open source (MIT License, see `LICENSE`) and built in
public by GitHub Actions from this repo, so anyone can read the code
that goes into the installer. It has no hidden downloads: the only
downloads are ones you tap Yes for (free voice, free listening ears,
Blender, local brain), all from official sites, and no API key or
password is built into the app.

Windows may still warn ("virus detection" / SmartScreen) because the
installer is not code-signed yet — a new app with no signature looks
unknown to Windows even when it is clean. Download only from this
repo's Releases page, then in Chrome click **Keep**, and on the blue
Windows screen click **More info → Run anyway**.

Free signing prep (SignPath Foundation signs open-source projects for
free): the workflow already has a signing step that runs only when
the repo secrets `SIGNPATH_API_TOKEN`, `SIGNPATH_ORGANIZATION_ID`,
`SIGNPATH_PROJECT_SLUG`, `SIGNPATH_SIGNING_POLICY_SLUG` and
`SIGNPATH_ARTIFACT_CONFIGURATION_SLUG` exist. Until SignPath approves
the project and those secrets are added, builds stay unsigned and
nothing breaks.

Brain: one built-in brain, no API key. If Ollama is running, qwen3:4b downloads in background (2.5 GB) for fast local answers.
