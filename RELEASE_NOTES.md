# Jarvis v2.0.0

The full Jarvis: a live futuristic display AND a real AI assistant.

## The display

- Completely black full screen with a **faint grid of squares** behind
  everything (very dim white lines, slowly drifting — you only notice them
  if you look for them).
- Center: a **detailed rose-red HUD emblem** modeled on the ROSE reference —
  a glowing neon core tube (#FF2D55 → #FF5C8A) with real bloom, broken
  white/rose arc segments, a red tick ring, a 120-notch degree ring with
  tiny numerals, orbiting nodes, satellite HUD marks, a faint crosshair,
  and corner brackets.
- **JARVIS** in red stylized stretched lettering inside the ring (red
  gradient, not white, not plain capitals).
- The emblem is **live**: it breathes when idle, reacts to your voice
  through the mic when listening, spins faster when thinking, and pulses
  like a heartbeat — ring and lettering together — while Jarvis talks.
- Ask **"what time is it"** and a big clean clock (with the date under it)
  pops up on screen while Jarvis says it, then fades away.

## The brain (new in v2)

- **Settings** (gear button, bottom right): pick your AI — **Gemini,
  OpenAI, or Claude** — paste its API key, and Jarvis thinks with it.
  - "Get an API key" opens the provider's official key page in your browser.
  - "Test connection" makes one real check with the saved key and tells
    you honestly if it works.
  - Keys are **encrypted on this PC** (Windows safe storage) in the app's
    private data folder — never in the app files, never in this zip.
- Talk by **typing** (chat bar at the bottom) or by **voice** (Mic button;
  if Windows voice typing is unavailable, the mic still drives the ring
  and you can type — Jarvis never fakes it).
- **Natural voice**: Jarvis speaks with the most natural Windows voice
  available (Microsoft Aria/Jenny/Guy or Google US English preferred);
  you can pick any voice and adjust speed/pitch in Settings.
- **Memory**: Jarvis remembers conversations and facts ("remember …")
  across restarts — stored in a data file on this PC that app updates
  never erase. View or clear it in Settings.

## PC control (only if YOU turn it on in Settings — all off by default)

- **Open apps**: "open Chrome", "open YouTube" — apps and web pages.
- **Mouse & keyboard**: Jarvis can type, press keys, move and click the
  mouse when you ask. Small, safe tool set only: no shell commands, no
  file deletion, ever.
- **Camera**: ask "what do you see" and Jarvis looks through the webcam
  (small preview while active) and describes it using the AI's vision.
  Frames are never recorded or saved.

## No key yet?

Jarvis still opens, stays alive, and answers the time and date. Add a key
in Settings to unlock the full brain.

## Notes

- Installs with a desktop shortcut named **Jarvis**. Esc leaves full
  screen / quits, F11 toggles full screen. Demo keys 1–4 switch ring states.
- Lightweight: one canvas, pre-rendered emblem layers, capped resolution —
  built to stay smooth on modest PCs.
