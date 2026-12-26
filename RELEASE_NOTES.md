# Jarvis v2.2.0

Built from Dodava's reference screenshots of the ROSE videos (creator
huwprosser) — the white info cards, the multi-card research display, and
the camera scan mode below are modeled on what he pointed at.

## Info cards — white, like the reference

- The rose info panel is gone. Answers now appear as **ROSE-style white
  cards**: thin **white border**, see-through black background, **white
  text**, squared corners, and a small caps header line at the top of
  each card (for example `WEATHER // TAMPA, FLORIDA` or `TIME`).
- **No close button anywhere.** Jarvis dismisses the cards himself — a
  few seconds after he finishes speaking the answer, or when you ask
  something new.
- The main screen is unchanged: rose emblem, red script "Jarvis", black
  screen with the faint grid. Only the info cards went white-on-black.

## More than one card

- When an answer has parts, Jarvis shows **several cards at once** on
  the black screen, like the research dashboard in the reference:
  - **Weather** — main card with the conditions and temperature, plus a
    `DETAILS` side card: high/low, rain chance, humidity, wind.
  - **Time** — one card with the big clock (same behavior, white now).
  - **General answers** — the reply in the main card; if it contains a
    list or distinct sections, the rest goes into a `// DETAILS` (or
    `// MORE`) side card.
- The layout is fixed and simple — no generated layouts — and all cards
  fade in and out together while the emblem stays hidden.

## Camera mode — new

- Say or type **"activate the camera"**, **"scan this"**, **"look at
  this"** or **"what is this"** — or use Settings → "Look through the
  camera" — and Jarvis goes into camera mode:
  - The **camera feed fills the screen**.
  - The emblem **shrinks to the mini corner** (bottom-right), still
    spinning, exactly like when he is working the PC.
  - He **auto-scans once** about a second after the view opens, and
    there is a **Scan** button in the camera view to scan again.
  - A scan sends one frame to your AI provider with "What is this
    object/device? What can it connect to?" — the answer appears in a
    **white card over the camera view** and is spoken out loud.
  - **"Close camera"** (say it, type it, or tap the button) stops the
    camera and brings the emblem back to the center.
- If no API key is set, the camera view still opens — the scan card
  honestly says a key is needed in Settings before he can identify
  things. **Frames are never saved to disk.**

## Your data stays yours

- **Everything personal lives only on your own PC**, in the app's
  private data folder (Electron `userData`): your API keys (encrypted
  with Windows safe storage), your settings, and Jarvis's memory of
  **you**.
- Nothing about you is inside the app itself. **Anyone who installs
  Jarvis starts with their own empty memory and their own settings on
  their own computer** — a friend who downloads Jarvis gets a fresh
  Jarvis who learns about *them*, never your data.
- The only place your words ever go is the AI provider **you** picked
  (Gemini, OpenAI, or Claude), using **your** key. Weather goes to
  Open-Meteo (city name only, no key, no account).

## Unchanged from v2.1.0

Smaller emblem with no square frame and no status text, script wordmark,
transparent answers behavior (now white cards), real Open-Meteo weather
with no key, the natural-voice picker, the learning brain (facts + daily
log + profile), the Upgrade button with in-app updates, permissions
starting ON (your word — still switchable in Settings), Settings gear
top-right, Look/Mic inside Settings, mini mode while Jarvis works the
PC, and the safe PowerShell tool set (no shell commands, no file
deletion, ever).
