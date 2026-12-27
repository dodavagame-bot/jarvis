# Jarvis v2.4.2 — Release Notes

Settings X fixed, Meta Horizon opens, real human voice option, honest
phone-number section, LED light through Flipper Zero, and a Connect
Flipper Zero button that asks before installing qFlipper.

## NEW in v2.4.2

### Settings X fixed
- The X button used to scroll away with the Settings page, so after
  scrolling down you could not close Settings and had to quit the
  app. Now the Settings header sticks to the top — the X is always
  visible and clickable. Esc also closes Settings first, and the
  gear button toggles it.

### Open Meta Horizon / Meta Quest
- Say "open Meta", "open Meta Horizon" or "open Meta Quest". Jarvis
  searches the Meta Horizon, Meta Quest and Oculus install folders,
  Start Menu shortcuts, and the Windows app registry.
- If the app is not installed, Jarvis honestly says so and opens the
  free download page (meta.com/quest/setup).

### Real human voice (Settings → Voice)
- New Voice type choice: Built-in Windows voice, or ElevenLabs human
  voice. Pick a human voice (Adam is deep and Jarvis-like) and Jarvis
  speaks a sample right away.
- Get a free ElevenLabs key, paste it in Settings — it is encrypted
  on this PC only, like the brain key. Free plan is about 10 minutes
  of talking a month; when it runs out Jarvis honestly falls back to
  the built-in voice. No key is ever put in the app files.
- Built-in voice auto-pick now also prefers the Microsoft Natural
  voices (Aria / Jenny / Guy / Andrew / Brian / Emma).

### Jarvis Phone Number (Settings)
- Honest: a real phone number costs money every month; there is no
  free real number. The free way is Google Voice — button opens
  voice.google.com, you sign in yourself and pick a free US number.
- Save the number in Settings, then say "call me": Google Voice
  opens ready to call your phone and you tap the call button.
  Jarvis cannot answer calls by himself and cannot call without you.

### LED light via Flipper Zero (Settings → Devices)
- For an LED light with only an IR remote: on the Flipper do
  Infrared → Learn New Remote and press your remote buttons, plug
  the Flipper into the PC by USB, then say "turn LED on", "LED red",
  "brighter" — or tap the preset buttons in Settings.
- Presets use common LED-strip infrared codes sent through the
  Flipper. Brands differ, so a preset may do nothing; the
  learn-remote way is the reliable one. Jarvis says honestly if the
  Flipper is not plugged in. Only your own LED remote signals.

### Connect Flipper Zero button (Settings → Devices)
- Checks if qFlipper is installed and if your Flipper is plugged in.
  Installed: opens qFlipper and reports USB status.
- Not installed: Jarvis asks Yes/No first — nothing installs without
  your Yes. On Yes he installs qFlipper free in the background
  (winget, or the official Flipper download), shows progress, then
  opens it. Honest error card if it fails.

### Honest testing note
- Code-checked (syntax, wiring, no password boxes except API keys).
  NOT yet tested on a real Windows PC: ElevenLabs voice with a real
  key, Meta Horizon launch, Flipper serial IR to a real LED light,
  and the qFlipper install. Please test and report what breaks.

# Jarvis v2.4.1 — Release Notes

Connections now really connect inside Jarvis, you hear each voice when
you pick it, and you can choose your camera.

## NEW in v2.4.1

### Connections really connect (Settings → Connections)
- Instagram, TikTok, YouTube, X, Facebook, Gmail and Google Calendar:
  tap Connect and the real login page opens inside a Jarvis window.
  You sign in yourself — Jarvis never sees or types your password, and
  there are no email/password boxes in Settings.
- When you are signed in, the button changes to **Disconnect** with
  "Connected ✓" next to the name. Disconnect signs that service out
  of Jarvis completely.
- **Reconnect / switch account** appears when connected: it clears
  the old sign-in and opens login again, so you can switch to a
  different email or username.
- Say "open Instagram", "open Gmail" or "open Calendar" and it opens
  inside Jarvis, already signed in. Not connected yet? It opens the
  login instead.
- Your sign-in stays in Jarvis on this PC only — a friend who installs
  Jarvis signs in with their own accounts. Honest note: background
  message/email alerts are still not promised; the apps only allow
  that through their own developer systems.
- Closing the login window before you finish signing in is fine — the
  button just stays on Connect.

### Hear the voice when you pick it (Settings → Voice)
- Pick a different voice and Jarvis speaks a sample right away:
  "Hello, I am Jarvis. This is my voice."
- Moving the Speed or Pitch sliders plays a sample too, so you can
  hear the change before you keep it.

### Choose your camera (Settings → Talk & Look)
- A camera list shows every camera connected to your laptop. Pick
  one and Jarvis uses it when you say "open camera".
- Plug in a new camera and tap "Refresh camera list". If your picked
  camera is unplugged, Jarvis falls back to the default camera.

## Still to prove on a real Windows PC
Signing in to each service inside Jarvis, Disconnect/Reconnect
switching accounts, the voice sample on your Windows voices, and the
camera list with your real cameras are verified by code here — final
proof is using them on the ThinkCentre. Tell Jarvis what breaks.

---

# Jarvis v2.4.0 — Release Notes

Jarvis now listens by himself, talks to your friends' Jarvis, and
upgrades himself. The screen stays simple — everything new is in Settings.

## NEW in v2.4.0

### Listens by itself
- The microphone turns on automatically when Jarvis opens. Just talk —
  no Settings button first. Turn it off in Settings → Talk & Look.
- Speech recognition starts by itself and restarts by itself when it
  stops. Honest note: if voice typing is not available inside the app
  on your PC, Jarvis says so once; the ring still reacts to your voice
  and typing always works.
- The camera does NOT stream in the background (privacy). Say
  "open camera" and it opens right away. Fixed: "open camera" used to
  open the Windows Camera app — now it opens Jarvis's camera.

### No more white scrollbar
- Settings is full black. You still scroll up and down, but the white
  bar on the side is gone.

### Friends Talk (Settings → Friends Talk)
- Every Jarvis gets its own username automatically (like robot-8f3k2a).
  Nobody else gets the same setup — your data stays on your PC, your
  friend's data stays on theirs, same app and same updates for everyone.
- Add your brother or friends by username; they add you back. Then say
  "tell my brother hey" and their Jarvis says it out loud on their
  computer, with a card on screen.
- Honest privacy note: messages go through a free public relay
  (HiveMQ). Only share your username with people you trust. Jarvis only
  accepts messages from usernames in your friends list.

### Upgrades and learning by itself
- Jarvis checks for a new version when he opens and once a day,
  downloads it in the background, and installs it when he restarts.
  The Upgrade button (bottom-left) still works any time.
- Every day he saves one learning note on your PC and shows a short
  daily briefing card the first time you open him that day.
- Honest line: Jarvis cannot invent brand-new features by himself.
  New features come in updates — and now he installs those updates
  by himself.

### Flipper Zero + OBS
- "Is my Flipper connected?" checks the USB devices for real.
  "Open Flipper" opens qFlipper if it is installed (free from
  flipperzero.one). No hacking features.
- "Open OBS" opens OBS Studio for streaming/clips if it is installed
  (free from obsproject.com), and honestly says so if it is not.

### Smoother and harder to crash
- 60 FPS means 60 pictures per second — smooth movement, for games
  and apps. The ring is lighter now (smaller render scale, pauses
  when hidden) so it stays smooth on a weak PC without crashing.
- Crash guard: if the screen part crashes, Jarvis reloads himself
  instead of dying.

### Connections (already in Settings, verified)
- Instagram, TikTok, YouTube, X, Facebook, Gmail and Google Calendar
  Connect buttons open the real login page in your browser. You sign
  in yourself — there are NO email/password boxes in Jarvis, and he
  never sees or types your password. Background message/email alerts
  are not promised; the apps only allow that through their own
  developer systems.

## Still to prove on a real Windows PC
Auto-listen with a real microphone, speech recognition inside the app,
Friends Talk between two real computers, Flipper detection with the
device plugged in, OBS launch, and the auto-update from v2.3.0.
Verified here by code checks and logic tests; final proof is your PC.

---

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
- **Emblem colors:** Red pink (default), Blue, White, Green, Purple, Orange.
- Dodava's red-pink setup stays the default for everyone.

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
