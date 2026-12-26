# Jarvis v2.3.0 — Release Notes

The big one: Jarvis learns your names, gains a 3D hologram viewer, more
brains, real terminal power (with a safety ask), and control of the house.

## NEW in v2.3.0 — everything that was added

### Setup wizard (first open)
- Jarvis asks two questions: **"What should I call you?"** (Sir / Boss /
  Bro / your own) and **"What should you call me?"** (Jarvis / Ultron /
  Robot / your own).
- The name you pick for him becomes the big name in the middle of the
  screen and the name he uses for himself. Then a "Setup complete" card —
  everything is ready on your laptop.
- Change either name any time in Settings → Names & Personality.

### 3D model viewer (his favorite part)
- Ask for a project ("give me a phone case project") and Jarvis searches
  **Printables** for a real model; or open any **STL/OBJ** file from the PC.
- The model appears as a **glowing blue blueprint hologram** — exactly
  like the reference videos — on the black screen. Drag to spin it 360°,
  scroll to zoom.
- One tap (or "turn it to real color") switches the same model to
  **solid real color**; also **Transparent** and **Cubes** styles.
- **Send to printer** opens your slicer (Bambu Studio / Cura /
  PrusaSlicer / OrcaSlicer) with the model loaded. Honest note: Jarvis
  works with real model files — what you see is what prints; a printable
  model can't be invented from words alone.

### More AI brains (Settings → AI Brain)
- Now **8 providers**: Gemini, OpenAI, Claude, **Groq** (free tier),
  **OpenRouter** (free models), **DeepSeek** (very cheap), **Mistral**,
  **Together** (free models). If one asks for a subscription, switch to
  one you can afford — each has its own key box, "Get an API key" button
  and Test connection.

### Connections (Settings → Connections)
- Connect buttons for **Instagram, TikTok, YouTube, X, Facebook, Gmail,
  Google Calendar**. Connect opens the real login page in your browser —
  you sign in yourself; Jarvis never sees or types your password. After
  that, "open Instagram / open TikTok" and he works the signed-in site
  with your mouse and keyboard.
- Honest scope: background message alerts are NOT included — the apps
  only allow that through their own developer systems, not a login.

### Terminal & system (new permission: Terminal & system)
- Jarvis can run **PowerShell commands**, write code files and build
  projects with you (Settings → Building picks the project folder).
- **Safety ask:** any command that deletes, formats or wipes — and any
  file overwrite — first shows an on-screen **Yes/No card**. No = it
  never runs.
- **USB:** "what's plugged in" lists USB drives. "Put Kali Linux on my
  USB" downloads the official Kali ISO and opens Rufus/Etcher with it
  ready — the erase step happens inside the flashing tool, confirmed by
  you there.
- **System info:** PC model, Windows, CPU, RAM, graphics/displays
  (HDMI), drives, battery — just ask.
- **Wi-Fi watcher:** if a new device joins your Wi-Fi, a card pops up
  and Jarvis tells you. Ask "what's on my network" for the device list.
- **Paper printing:** "print this file" sends documents/images to your
  default Windows printer.

### Home devices (new permission: Home devices)
- **Roku over Wi-Fi** — no account, no key: put the Roku's IP in
  Settings → Devices, then "Roku go home", "volume up", "open Netflix
  on the Roku". Power, arrows, OK, back, play, volume, app launching.
- **Meta Quest 3S:** "open Meta Quest" opens the Meta Quest PC app
  (Link/casting) if it's installed.
- **LED light:** if your light or smart plug gives you simple on/off
  web links, paste them in Settings → Devices and Jarvis switches it
  for real. If it only works in its phone app, the note field still
  records what you have — no fake protocol is invented.
- **Router:** Settings → Devices → "Open router page" opens your
  router's admin page (you sign in yourself).

### Make it yours (Settings → Appearance)
- **Backgrounds:** black + faint grid (default), plain black, **blue
  HUD**, or **your own picture** from the PC.
- **Emblem colors:** Rose (default), Blue, White, Green, Purple, Orange.
- Dodava's rose setup stays the default for everyone.

### Personality
- Calm and short by default — Jarvis doesn't talk too much. Settings →
  Names & Personality → **Talk amount**: Calm / Normal.
- He knows the vibe: internet, electronics, movies, games, building
  apps and AI.

### Your data stays yours
- Everything Jarvis learns and every setting lives in a private folder
  on YOUR PC only (Windows user data). Nothing about you is inside the
  app files. A friend who installs Jarvis starts with their own empty
  memory and their own setup wizard.

## Not in this version (on purpose)
- Jarvis having his own phone number / calling your phone — Dodava said
  "don't put it yet", so it is NOT built. It comes only when he says go.

## Still to prove on a real Windows PC
The installer, the wizard on first launch, Windows voices, mic/camera,
live provider calls with a real key, PowerShell tools, the Roku on a
real network, the Wi-Fi watcher, the Kali download/flasher handoff, and
the 3D viewer's slicer handoff are all verified by code + screenshots
here — final proof is using them on the ThinkCentre.
