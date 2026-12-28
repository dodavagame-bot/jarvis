# Jarvis v2.22.0

ChatGPT's v2.20.1 fixes checked and merged on top of v2.21 (ring phone,
ears/voice auto-setup kept). Features added:

- Big Update button at the very top of Settings: shows your version,
  tap to check, download percent shows, tap Install update and Jarvis
  restarts with the new version. Auto-update on open is kept too.
- Voice test fixed: Test voice / picking a man voice waits for the
  best relaxing man voice instead of speaking the backup voice while
  it loads, so choices sound like themselves. Choice stays saved.

- Commands first: a normal question no longer opens research panels.
  Greeting once, then normal varied talk. Talk over Jarvis and the old
  answer is cancelled for real.
- Voice: Michael default of 12 man voices, choice never wiped by an
  update. Kokoro + Piper backup share one time budget. Faster ears:
  whisper uses more threads, transcribes while you talk.
- No API-key boxes, no ElevenLabs key path. Free brain or local model.
  Screen vision uses a free local vision model (say "set up local
  vision") instead of asking for a key. Computer agent: practice /
  single-player only, asks before typing, honest stops.
- Keyboard by voice: "press enter", "type ..." (never passwords).
- Rise: left-hand particle spiral. Research cards show real results
  with scores, click to zoom. Panels: close one, voice size, undo.
- Family QR: better Wi-Fi pick, Stop sharing clears location, GPS
  time separate from contact time, ring STOP really dismisses.
- Second screen: actions need your request + confirmation back.
  Refresh monitors / turning it on still pops it on the other monitor.
- Undo restores theme/brain/learned fact/layout, one step.
- Mac mic/camera permission text added. Test script added.

Honest: 2-3 second answer is a target, not proven on your PC yet.
Local vision model is a separate free download when you ask.

# Jarvis v2.20.1

This patch updates the existing Jarvis source and keeps the same app ID and user profile.

- Commands have priority. A normal question no longer opens research tabs. The first greeting is separate from follow-up replies.
- Michael remains the default among 12 Kokoro voices. The voice worker and the offline backup share a time budget. Speech recognition can process earlier sections while recording continues.
- Rise uses a left-hand particle spiral. Research cards show actual retrieved results and scores. Panels support individual close, voice sizing and undo.
- Second-display actions require a request and a matching confirmation. The jet wings, tire placement and model cleanup are corrected.
- Family sharing separates GPS time from contact time. Stop sharing clears the location. Stopping a ring dismisses the current request.
- Screen analysis uses an optional local vision model. Game automation is limited to practice and menus. School sign-in and submission stay with the student.
- Saved model, memory and theme changes support one-step undo. Update checks stay automatic.
- The downloads page reads the attached release filenames, including the Chromebook Terminal command.

The 2–3 second response is a target. Speech downloads, the online service and local hardware affect timing. Windows device testing, actual game launches and release builds are separate from automated checks.

## Earlier releases

# Jarvis v2.20.0

- FIXED greeting loop: a missing brace made EVERY sentence answer
  "Good evening, sir. How are you doing today?..." and blocked
  commands like "open TikTok". That bug is gone.
- Full greeting once per session only. Say hello again and Jarvis
  answers short and different ("Hello, sir. I am here."), never the
  same long greeting again and again.
- Commands first: "hello, open TikTok" opens TikTok. Actions always
  win over small talk.
- Normal varied conversation: brain never greets again mid-talk and
  never answers a command with a greeting.
- Kept: realistic relaxing man voice, streaming ears, barge-in,
  Family QR/ring/map, research panels, games, school, auto-update.
  Free, no shared API key inside the app.

# Jarvis v2.19.0

- Normal human conversation like Gemini Live: say "hello" and Jarvis
  says "Good evening, sir. How are you doing today? What did you do
  today?" — natural follow-up questions, topic change when you say
  "let's talk about...", remembers the conversation. No more random
  "open YouTube / working today" lines he was never asked about.
- Streaming ears: talk for a whole minute and Jarvis transcribes in
  chunks WHILE you talk, so he answers 2-3 seconds after you stop —
  not a delay as long as your talk.
- Barge-in: talk over Jarvis and he stops and listens to you.
- Voice: realistic relaxing man (Michael default, 12 man voices in
  Settings), replies are never cut short anymore, greeting voice is
  warmed up in the background so hello answers fast. Free, no API
  key inside the app (a shared key in a public app can be stolen and
  the owner would pay — Jarvis stays free for everybody).
- Family ring: say "ring Mom phone" or tap Ring phone in Settings →
  Family. The saved phone rings loud and vibrates for one minute.
  Honest limit: their family page must be open on that phone, same
  Wi-Fi. Map: "find Tampa airport on the map" opens a big map panel
  for any address or place; "track Mom/Dad" still works.
- Skills brain: new real skills (normal conversation, interrupt,
  ring lost phone, track family map, map address search) added to
  the skills list; learning/memory kept.
- Kept v2.18: Huw research white panels, no X buttons, self-upgrade/
  learn, games, school Canvas, house devices, Family QR, Rise,
  multiple apps, auto-update, Chromebook terminal install.

# Jarvis v2.18.0

- Huw research workspace: say "research Meta Quest" — white rectangles
  horizontal, vertical and square: chart, picture, information, news,
  YouTube and TikTok panels. Click a card or say "click the middle one"
  to zoom the chart big. NO X buttons on panels — Jarvis closes them
  himself when you say "close everything".
- Self-upgrade and learning: "upgrade yourself", "learn new stuff
  today" (then daily, only because you told him), "make your brain
  bigger" — backup kept, say "undo". Bigger brain is slower; voice
  and 3-4 second answers stay first.
- Games: "open GTA 5", "open War Thunder and test a jet" — opens the
  game, then mouse/keyboard step by step in test flight / single
  player. Honest: not smooth 60 FPS human play; online level grinding
  can ban the account, so Jarvis will not cheat online.
- House devices: "find all my devices" — monitors, Wi-Fi devices,
  Roku/PS4/Fire Stick, headset mic, LED through Flipper.
- School: "open Canvas" (you sign in yourself, password never seen or
  saved), "help my homework", "write an essay about…" — drafts in
  Word/PowerPoint with you, never submits graded work for you.
- Family QR in Settings: Mom/Dad scan, type name, tap I agree
  themselves; new QR every Jarvis open; each install has its own
  family list. Say "track Mom" / "track Dad" for a big Google Map
  panel with moving/stopped. Location only while their page is open;
  phone browsers may block GPS on the local page, then check-in only.
- Kept: 12 relaxing man voices, 3-4s answers, small white panels,
  multiple apps, move/resize voice, Rise, auto-update, Chromebook
  terminal install.

# Jarvis v2.17.0

- Panels smaller + left-top (TikTok 300x520, was big middle 430x780), not blocking your view. White border + small white grid squares ONLY, never blue, even when you change Jarvis color.
- Logo goes bottom-right and stays there when a panel/app opens; mouse can still click/drag panels. "Close everything" = all panels close, logo back to normal.
- Open multiple apps at the same time: "open TikTok, Instagram and YouTube" = 3 panels together. Jarvis never says do it yourself / open Settings for panels or layout.
- Voice move/resize any panel: "move it left/right/top/bottom", "make it smaller/bigger", "move TikTok to the right". Layout saves.
- News/company: "news today" or "what happened at <company>" = many panels/cards from everywhere, vertical + horizontal sizes, with images.
- Self-change: owner tells Jarvis, Jarvis changes himself — move/resize/color/layout/settings applied now, backup kept, say "undo" to go back. No Muse needed. Honest limit: delete/buy/send/post still asks Yes/No first; unknown code requests are saved in Jarvis with backup, not run blind.
- Keeps v2.16: 12 free man voices (Michael relaxing default), answer target 3-4 seconds, hello fast, Rise/close, computer agent, auto-update no Upgrade button, PS4/Fire/Roku, second monitor, Chromebook terminal install.
Honest untested on his Windows PC: multi-panel layout, drag, topic panels. Code/mock checked only (test-panels.js 22/22, test-voice.js 12/12).

# Jarvis v2.16.0

- Voice choices in Settings: 12 free human man voices (Michael relaxing normal man = default/best, Adam, Echo, Eric, Liam, Puck, Fenrir, Daniel, George, Lewis, Fable, Onyx deep) + offline backup man voice picker + speaking speed (Calm / Normal a little faster / Fast). Pick one, tap Test voice, choice saves on this PC.
- Man voice relaxing/normal, not too deep, not girl/robot. No API key, no payment (Nuance-style human voice, free inside Jarvis).
- Updates must not mess voice: chosen voice/speed persisted + whitelisted, absent/hidden controls can no longer wipe rate/name, Kokoro->Piper->Windows fallback each tried once (no silent loop), test-voice.js regression checks.
- Faster answer target 3-4 seconds (was 5-6): silence wait 650->450ms, recorder/transcribe handoff cut, brain deadline 2.8->2.1s, shorter answers, talking starts at first clause sooner, voice timeouts cut, Kokoro loads sooner. Speaks a little faster (1.06).
- Keeps all v2.15: hello fast/no silent hang, headphone mic, slow-water circle + 10 styles, Rise + close it, TikTok box/scroll, Settings closes/logo bottom-right/no white bar, computer agent, auto-update no Upgrade button, PS4/Fire/Roku, second monitor, Chromebook terminal install.
Honest untested on his Windows PC: real 3-4s, which man voice he likes best. Code/mock checked only.

# Jarvis v2.15.0

- HELLO FIXED: say or type hello, Jarvis answers hello back right away (target under 3 seconds), no brain/network wait. Root causes fixed: voice download no longer blocks speaking, Kokoro failure no longer loops in silence, hung brain/voice/mic auto-reset by watchdog, busy never silently ignores you.
- Voice always falls back: Kokoro man voice -> Piper -> Windows voice, each with a short timeout, never 30-60 seconds of silence. Hello phrase pre-cached.
- Headphone mic auto-detect: prefers headset mic, re-detects on plug/unplug/mute, dead saved mic forgotten, mic open/transcribe timeouts, listening restarts by itself.
- Circle middle improved: slow water boop with pause between, water ripples spreading out, soft inner glow; moves mainly when you talk, gentle when Jarvis talks, animation error can never freeze it. 10 vibration styles kept.
- Rise: just say "rise", blue points pop and form the human. Say "close it" or "clear the screen" and Rise + everything closes, circle comes back.
- TikTok two ways: "open TikTok on the screen" = tall vertical rectangle inside Jarvis, say "scroll down/up" or "next video". "Open the TikTok app" = real TikTok app on Windows.
- Keeps v2.14: Settings closes when website/app opens, small logo bottom-right, no white top bar, screen vision + mouse click, computer-use agent, auto-update (no Upgrade button), PS4/Fire Stick/Roku, second monitor.
Honest untested on his Windows PC: real hello seconds, headphone mic, TikTok scroll inside panel, TikTok app installed or not. Code/mock checked only.

# Jarvis v2.14.0

- Settings closes when a website/app opens; small logo bottom-right only, Settings never opens/blocks there. X/Esc always work.
- No white top title bar: frameless dark windows, Esc closes site window. No white scrollbar.
- Jarvis sees full screen (docks first, async, no freeze), left/right mouse click control. Online-game anti-cheat warning kept.
- Computer-use agent: tell Jarvis a laptop task or "set up <game> settings" — sees screen, mouse/keyboard, verifies each step (max 12), asks Yes/No before delete/buy/send/post, no online cheating. Needs vision brain key for planning; free brain honest stop.
- Keeps auto-update (no Upgrade button), slow-water circle + 10 styles, Rise, fast answer target, PS4/Fire/Roku, second monitor.

# Jarvis v2.14.0
- No Upgrade button. Updates check + download on open, install on close/reopen by themselves.
- Faster: silence wait 1400->650ms, brain hard deadline 2.8s race (free + warm small Qwen local), short answers, talk starts at first clause, Kokoro voice in a worker (circle cannot freeze), 2.2s voice fallback to Piper. Target answer start 3-5s.
- Circle: slow water-speaker boop (not heartbeat), thin white/pink Huw arcs, slow 3D turn, moves mainly when you talk, gentle when Jarvis talks, never stops. Settings: 10 vibration styles, default Slow water speaker.
- Rise: type box hides, blue points pop from left and spin into blue/orange human, no writing, "go back to normal" returns.
- PS4: "connect to my PlayStation 4" scans Wi-Fi (UDP discovery + LAN scan), finds IP, honest one-time Remote Play pairing code needed for control. No API key exists.
- Fire Stick: scan Wi-Fi / ADB port, connect, "open Netflix on Fire Stick", "Fire Stick home" (ADB debugging + Allow on TV may be needed, said plainly).
- Roku: finds itself by scan if IP missing; "open Netflix" / home / close TV work by voice.
- Second screen confirms model really loaded back to Jarvis; "zoom in/out", "stop spinning", "spin again".
- Daily briefing never talks over you. No Listening/reply/token writing. One brain, Kokoro man, jet second monitor, Chromebook Linux-files terminal install kept.
- ChatGPT zip NOT used/installed; only good ideas taken (warm Qwen, Kokoro worker, no token text, zoom/stop, second-screen confirm, no briefing talk-over). Unknown-license GLB models not copied.
Honest untested on Windows/PS4/Fire Stick: real answer seconds, Kokoro worker on his PC, PS4 discovery/pairing, Fire Stick ADB Allow, auto-update install on reopen. Code/mock checked only.

# Jarvis v2.12.0
- FAST: answer target 3-5s. Free fast brain + local brain race together, hard deadline, no 32s chain, no Ollama wait.
- No Listening label, no reply writing. Just talk, Jarvis answers. Circle flat idle, opens/turns 3D rings + vibrates like speaker talking, stops quiet, never freezes (30fps always).
- Second monitor: "replace the car with a jet" works, "put X on second screen", "open YouTube on second screen". Detailed fighter jet model (canopy, wings, engines, missiles, flame), detailed car tires/spokes/lights.
- Workspace popups: picture of cat/Iron Man, time, storage left, weather, news. "Clear workspace" removes them. Highlight object red box (camera).
- Chromebook: double-click .deb no longer supported by Google. Download page now: Linux on, move .deb to Linux files, Terminal sudo apt install ./file.deb.
- One built-in brain, no API key UI, Kokoro man voice, simple Settings unchanged.
Honest untested on Windows PC: real answer seconds on his internet/PC, Kokoro freeze, second-monitor jet, Chromebook terminal install. Code/mock checked only.

# Jarvis v2.10.0
- Less freezing/fan: animation slows while voice/brain works, voice chunks smaller + cached, downloads staggered.
- Say rise anywhere: 'before you close the TV can you rise' = rise, then Roku home. 'Close the TV' = Roku home.
- Faster replies: talking starts sooner while answer writes.

# Jarvis v2.9.0

One built-in free brain for everybody — no brain picker, no API key boxes, no local-brain section in Settings. Busy brain switches/retries inside, never shows a busy message. Natural Kokoro man voice downloads automatically in background, Piper fallback until ready. Test voice button only.

# Jarvis v2.8.0 — free brain, no key, fast talk

**Plain:** No API key anymore. Jarvis has a built-in free brain for
everybody. Say hello — instant. Ask something — he starts talking
while the answer is still writing. If one brain fails he switches
by himself. Never "that brain model did not work" dead end.

| You said | Fix |
|---|---|
| Brain model did not work (photo), Gemini not working | Gemini new model + auto model fallback, then auto-switch: other saved-key brains → small local brain → built-in free brain |
| I don't want to put API key anymore, for all people | Built-in Free brain (Pollinations, no key, no payment, no shared secret key in the app — a shared key would be stolen and billed). Keys are extra option only |
| Answer fast, 1-2 seconds, normal conversation | Small talk instant local; streamed answers spoken sentence by sentence as written; short history |
| Downloading Qwen 14B | Honest: 14B is slow on a weak PC. Small/Small+ Qwen 3B is preferred automatically for fast talking; 14B only after free brain |
| Refresh monitor, no second screen pop | Refresh monitors now pops second screen on other monitor immediately; turning Allow ON pops it too. Still never pops by itself at open |
| Call me in 5 minutes, no Settings buttons, no payment | Voice: "call me in 5 minutes" / "call me on WhatsApp in five minutes" / "cancel call". Rings WhatsApp/Telegram/other Jarvis free. Honest: Jarvis must stay open; a real phone line costs money, so no fake promise |

**Free brain honest limit:** about 100 replies a day per internet
connection and a wait between replies (free service rule). That is
why small talk is instant and the small local brain is fastest for
talking a lot. No key can fix a free limit without payment.

Test: Upgrade → say "hello, how are you doing today" (instant) →
ask a real question (starts talking fast) → Settings → Refresh
monitors (second screen pops) → say "call me in 1 minute".

Honest untested on Windows PC: free brain speed/limit on his
internet, local Qwen speed, second screen pop on his monitors,
WhatsApp/Telegram ring timing.

# Jarvis v2.7.0 — everything automatic + Rise

**Plain:** Open Jarvis. Listening and human voice download by themselves in the background — no buttons, no Yes/No. Headphone mic found by itself. Just talk.

| You said | Fix |
|---|---|
| Still cannot listen, download listening button | Whisper + Piper auto-download on open, retry 3x, small top status only |
| Headphones must connect automatically | Headset mic preferred, devicechange reconnect |
| Something went wrong in my brain | One auto-retry, plain specific errors, greeting/local commands no key, all 9 providers mocked-tested |
| Voice robot/bad | Piper Ryan default auto, retry before Windows fallback, no silent fallback card |
| Settings airplane, 100 buttons | Only Brain key, Voice pick, Test mic, Connections visible; rest collapsed/hidden |
| Big writing box middle | Small text at top only, circle stays |
| Circle vibrate like heart, smaller, turning | Smaller circle, 3D turning rings, pulse with mic + speaking, stops quiet |
| Rise human / show gun / mask | Particles form blue/orange human or turning object; hologram image fallback; "go back to normal" |
| News panels | News cards pop up left |
| Open inside Jarvis vs real app | "open YouTube inside Jarvis" = panel; "open YouTube on my laptop" = real app |
| Highlight pumpkin | Camera + brain vision box (needs brain key, plain if no key) |

Test: Upgrade → wait top status "Listening ready" → say hello → say "Jarvis rise" → "show me a mask" → "go back to normal" → "what is the news today" → "open YouTube inside Jarvis".

Honest untested on Windows PC: auto downloads, headphone mic, Piper sound, Rise look, webview panel login, vision highlight box.

# Jarvis v2.6.4 — Release Notes

Chromebook + Mac download fix. Main screen and simple Settings
unchanged. Still only 3 downloads: Windows .exe, Mac .dmg,
Chromebook/Linux .deb.

## Breaks you reported → fixes
- **"Chromebook says file type is not supported."** ChromeOS cannot
  open the old Linux .AppImage file. Now the Chromebook/Linux
  download is a **.deb** file, the kind ChromeOS installs:
  1. Settings → Advanced → Developers → Linux → Turn on.
  2. Click **Download for Chromebook / Linux**.
  3. Files → Downloads → double-click the .deb → **Install**.
  A school Chromebook may block Linux. If Linux is blocked, Jarvis
  cannot install on that Chromebook — use the Windows PC instead.
  For a new version, download the new .deb and install it the
  same way (safest on Chromebook).
- **Mac check:** the old Mac file was Apple-silicon only, so an
  Intel Mac could not open it. Now one **universal** .dmg works on
  Intel and Apple silicon Macs. First open: right-click Jarvis →
  Open (unsigned, macOS asks once).

Test path (Chromebook): turn on Linux → download .deb →
double-click → Install → open Jarvis from the Linux apps folder →
type hello.

Honest untested note: .deb and universal .dmg build settings and
all checks ran on the build machine (Linux). The real .deb install
on his Chromebook and the universal .dmg on a Mac still need a
real test after publishing. Chromebook .deb is for Intel/AMD (x64)
Chromebooks; ARM Chromebooks are not covered by this one file.

---

# Jarvis v2.6.3 — Release Notes

Microphone fix + safer download. Main screen and simple Settings
unchanged (Microphone lives inside Voice).

## Breaks you reported → fixes
- **"Headphones mic connected, I say hello, nothing works."**
  Windows Privacy showed Jarvis already using the mic, so permission
  was fine — the old voice-words loop failed silently. Now:
  - Settings → Voice → **Microphone**: pick your headphone mic
    (headset mics are picked automatically the first time), tap
    **Refresh mic list**, tap **Test mic** and say hello. The level
    bar moves and Jarvis shows the exact words he heard.
  - **Download listening (free)**: Jarvis gets his own ears
    (Whisper, free open source, about 151 MB once, no key, no
    payment, works offline). After that, just talk — the main
    screen shows **"Listening…"** and **"I heard: hello"**, and he
    answers. Ears pause while he talks, then come back.
  - If the chosen mic disappears, Jarvis retries with the default
    mic and says so. If Windows blocks the mic, he says exactly
    which Windows switch to turn on (Settings → Privacy & security
    → Microphone). No more silent nothing.
  - Auto-listen starts only after the mic really works.
- **"Friend download says virus detection."** No virus: the app is
  open source and built in public, but Windows warns about new
  unsigned apps. This version removes the Kali ISO download (the
  kind of thing antivirus hates), adds the MIT `LICENSE`, a README
  safety section, and free SignPath signing prep in the build
  workflow (signing turns on once SignPath approves the project).
  Until then: download only from GitHub Releases, click **Keep**,
  then **More info → Run anyway**.
- **Huge app description in the Windows list** → now just
  "Jarvis - live AI assistant".
- **Release page cleaned:** only 3 downloads — Windows .exe, Mac
  .dmg, Linux .AppImage. Duplicate Jarvis-Setup.exe and blockmaps
  removed. The tiny latest.yml / latest-mac.yml / latest-linux.yml
  text files stay because the Upgrade button needs them; ignore
  them. GitHub adds Source code zip/tar.gz by itself and does not
  let us turn that off.

Test path: Upgrade → Settings → Voice → Microphone → pick headphone
mic → Download listening (free) → Test mic → say hello → close
Settings → say hello again.

Honest untested note: mic/ears code, chat test and all checks ran
on the build machine (Linux), not on his Windows PC. The Whisper
download, headphone mic level, heard words and hello answer still
need his Windows test after Upgrade.

---

# Jarvis v2.6.2 — Release Notes

Jarvis has his OWN human voice. Second screen never pops up alone.
Includes the v2.6.1 chat fix (typing "hello" always answered).
Main screen unchanged. Settings stays simple.

## New in v2.6.2
- **Human voice, free forever, NO API key, NO payment.** Jarvis
  uses Piper, free open-source voice that runs on this PC.
  Settings → VOICE: pick one of **10 man voices** (Ryan natural
  recommended, Danny, Bryce, Joe, John, Kusal, Norman, Sam,
  HFC Male, Reza — natural, not too deep), tap
  **Download / Use this voice**, tap **Test voice**.
  Only the chosen voice downloads: about 86 MB the first time
  (voice program ~22 MB + voice ~61 MB), about 61 MB for another
  voice later. After that it works offline forever.
- **First speak asks Yes/No** before downloading. No = normal
  Windows voice, no nagging; Settings can download any time.
  Download or voice failure honestly falls back to normal voice.
- **Same voice everywhere:** typed chat replies and mic-talk
  replies both speak with the human voice.
- **ElevenLabs is only an extra option** now, collapsed in
  Settings. You do not need it and it may ask for payment —
  the free human voice needs no key at all. No key is built
  into the app, for anyone.
- **Second screen NEVER pops up by itself** — not when Jarvis
  opens, not when a monitor is plugged in. The Settings switch
  is now "Allow second screen" (permission only). It opens only
  when you say "open second screen" / "show 3D car on the second
  screen", or a project/Blender build sends a model there.
  Say "close second screen" to close it.

Honest untested note: the Ryan voice download + speaking was
tested live outside the app (real WAV made, pinned voice version
v1.0.0 because today's voice files crash this Piper program);
all 10 voice files were checked to exist. The full download,
voice sound and second screen on his Windows PC still need his
test after Upgrade. Code + chat test checked 10+ times.

---

# Jarvis v2.6.1 — Release Notes

URGENT chat fix + simple Settings. Main screen unchanged.

## Fixed in v2.6.1
- **Typing "hello" works.** It showed a CONNECTION error with raw
  code words ("Cannot read properties of undefined (reading
  'map')"). Cause: the chat code assumed the tools list, history
  and AI reply always had one exact shape and used .map on them
  without checking. Now every chat shape is checked first
  (empty history, no tools, text or block replies, Claude /
  Gemini / OpenAI-style answers), with a simulation test
  (test-chat.js) covering those shapes.
- **Hello always gets an answer** — even with no brain key or a
  broken connection, Jarvis says hello back. Other chat problems
  now show plain words ("My brain key did not work… tap Test
  connection"), never raw error code.
- **Simple Settings.** The Skills section and the 3D Maker
  section are REMOVED from Settings. Settings now shows only
  AI Brain, Voice and Connections; everything else is collapsed
  under "More settings" (tap to open). Blender still works by
  voice/type in the background ("make a detailed 3D car in
  Blender") and the skills still work by command ("what skills
  do you have") — they are just not in Settings. The second
  monitor screen only opens when 2 or more monitors/TVs are
  connected.
- **Better normal voice.** Jarvis now picks the deepest natural
  English man voice Windows offers, a little slower and deeper
  (speed 0.95, pitch 0.9). An old auto-picked woman voice is
  replaced once if a deep voice exists. For the real human
  voice, Settings → Voice has simple 1-2-3 steps to get your
  own free ElevenLabs key — each person uses their own key,
  like a password; no key is built into the app.

Honest untested note: checked in code + chat simulation 3
times; the real voice on his Windows PC and a live brain reply
still need his test after Upgrade.

---

# Jarvis v2.6.0 — Release Notes

3D Maker + Skills update. Main screen design unchanged.
Detail rule: no plain boxes — real form, color, reflection
and little details, checked step by step.

## New in v2.6.0
- **3D Maker (Blender).** Jarvis finds Blender on this PC
  (Program Files, Steam, PATH) and runs it in the background
  to build a DETAILED model: "make a detailed 3D car in
  Blender" (also robot, house, rocket, chair, table). Real
  form with bevels and smooth shading, colored materials with
  metallic/roughness reflection, emissive lights, small parts
  (rim spokes, window frames, rivets, tuft buttons), ground
  disc and studio lights. Saved as GLB + .blend in
  Documents → Jarvis3D, then shown on the second screen
  (say "on the big screen" for the main monitor). Progress
  card while it builds; it can take a little time on a weak
  PC. If Blender is not installed, Jarvis asks Yes/No before
  installing it free with winget; if you say No, he honestly
  shows the built-in detailed model instead — never a fake
  render. Settings → 3D Maker (Blender): status, Open
  Blender, Install Blender (free), one-tap model buttons.
- **Skills.** Settings → Skills lists every real skill Jarvis
  can do, grouped (3D Maker, Voice, Brain, Connections,
  Home, Games, Business, Computer, Info, Video, Friends),
  each with what it does and an example command. Search box,
  honest count shown in the app, tap a skill to put its
  command in the type bar. Say "what skills do you have" or
  "use skill LED red". Only real, working skills are listed —
  no fake thousand. More skills are added every update.
- **Detail rule in the brain.** When Jarvis makes or describes
  a 3D model, game or image, he must add form, curves,
  bevels, color, reflection, lights and small details, then
  check and fix step by step. "More realistic" alone is not
  enough — he names the details added.
- The AI brain also got a make_3d_model tool, and the viewer
  accepts GLB from the brain path too.

Honest untested note: Blender build was code-checked and the
generated Blender Python was syntax-checked, but a real Blender
run on a Windows PC (install detection, build time on a weak
PC, GLB look on the second monitor) still needs testing on
the real machine.

# Jarvis v2.5.3 — Release Notes

Fix update from the second-monitor photo test. Main screen
design unchanged. Time / weather / CPU / memory on the second
monitor stay exactly as liked.

## Fixed in v2.5.3
- **Second monitor looks professional now.** The boxy white
  robot is gone as the default. Default 3D is a detailed red
  sports car: sleek curved body, glass cabin, wheels with rims
  and spokes, headlights, taillight bar, spoiler, mirrors,
  pink accents, ground shadow + grid, slow spin. Say "show me
  a 3D robot" and the robot is rounded too — round head, glowing
  eyes, smile, ears. Status text on the second screen is
  smaller and shorter, no huge paragraph.
- **VOICE section is big and easy to find.** Settings order is
  now AI Brain, then **VOICE — make Jarvis sound human** right
  under it. The ElevenLabs voice key box is ALWAYS visible
  (before, it hid behind the voice-type picker, so it looked
  like there was no voice key at all). Simple steps 1-2-3,
  Get a free ElevenLabs key, Save voice key, Test voice, and
  the human voice picker. Saving the key turns the human
  voice ON by itself.
- **Alerts are quiet now.** A new Wi-Fi device, Quest found,
  and similar alerts show a card only — Jarvis does not say
  them out loud. New Settings toggle "Speak alerts" starts
  OFF; turn it on only if you want spoken alerts.
- Still verified: Meta Horizon never auto-opens, one Shopify
  connect row, Settings X sticks to the top.

Honest note: checked three times in code (syntax, IDs,
duplicate buttons, alert paths, Horizon launch paths). The
car look, ElevenLabs voice with a real key, and silent alerts
still need one test on the real Windows PC.

# Jarvis v2.5.2 — Release Notes

Fix update from real testing. Main screen design unchanged.

## Fixed in v2.5.2
- **Meta Horizon no longer opens by itself.** The Quest watcher
  check was launching the Horizon app every 30 seconds — fixed.
  Watching/checking is silent now (USB/ADB/process only). Horizon
  opens only when you say "open Meta" or tap Open Meta Horizon app.
- **One Shopify only.** The Business section no longer looks like a
  second Shopify. Shopify connects in the one Shopify row in
  Connections; the Business button says "Open my Shopify store"
  when connected, or tells you to use Connect above.
- **Shopify Connect now flips to Disconnect.** Detection covers
  any admin.shopify.com page, your store's /admin page, signed-in
  accounts pages and Shopify cookies; Jarvis also watches the
  Google sign-in popup and does a final check when you close the
  window right after signing in.
- **"I signed in ✓" button** next to every Connect button: if you
  signed in but it still says Connect, tap it and Jarvis marks it
  Connected. Disconnect still signs you out for real.
- Clearer words: "Username of Jarvis on my phone / other PC (for
  Call me). Leave empty if you have only one Jarvis."
- Clearer voice names: "Normal voice (free, already on this PC)"
  and "Human voice ElevenLabs (free key)".
- Clearer switch: "Open Jarvis when PC turns on".

Honest note: checked in code (syntax, duplicate buttons/IDs,
watcher launch paths); the Shopify Google sign-in flip and the
silent Quest watch still need one test on the real Windows PC.

# Jarvis v2.5.1 — Release Notes

More connections people actually use, a real Meta Quest connect
check, free "call me" that rings your other Jarvis, screen vision,
and your installed games list. Main screen design unchanged.

## NEW in v2.5.1

### Connections: 8 more (Settings → Connections)
- Shopify, WhatsApp, Telegram, Discord, Spotify, Twitch, GitHub
  and Amazon join Instagram/TikTok/YouTube/X/Facebook/Gmail/
  Calendar. Same rule: Connect opens the real login inside Jarvis,
  you sign in yourself, button becomes Disconnect, Reconnect /
  switch account changes email/username. Jarvis never sees or
  types your password. WhatsApp/Telegram sign in by QR code from
  your phone, like their web versions.
- Say "open Discord", "open Shopify", "open WhatsApp" and it opens
  inside Jarvis, already signed in.

### Business — Shopify (Settings)
- "Design a shirt" (or say "design a shirt for racing") makes a
  design idea + a copy-paste image prompt, saved to memory.
  Buttons open Shopify and Printify.
- Honest limit: really selling needs an adult's payment setup
  (real ID + bank) in Shopify. Jarvis never buys anything without
  your Yes.

### Meta Quest real connect (Settings → Devices)
- "Connect Meta Quest" really looks for the headset: USB device,
  ADB device list, Meta Horizon Link installed/running, and your
  Wi-Fi. It says Connected (and how) or Not found (and what to do)
  — it does not just open the app.
- "Watch for my Quest" checks lightly every 30 seconds and tells
  you when the headset turns on and connects.
- Honest limit: deeper control needs Developer Mode (Meta Horizon
  phone app) + ADB, and tapping Allow inside the headset. Normal
  Link/casting does not.

### Call Me Free (Settings) — Google Voice popup removed
- Say "call me": Jarvis rings your other Jarvis (phone/second PC)
  free — ring sound, call card, and his voice. Save that Jarvis's
  Friends Talk username in Settings; both must add each other.
- Or connect WhatsApp/Telegram and save your number: Jarvis opens
  your chat ready, you tap the call button (the apps do not let
  Jarvis press call himself).
- Small honest note: a real phone number still costs money every
  month. There is no free real number.

### See my screen
- Say "see my screen" or "what do I click": one screenshot, only
  when you ask, never saved. Jarvis answers in simple words and
  speaks it. Needs a vision brain key (free Gemini key works);
  if your current brain cannot see, Jarvis uses another saved
  vision key, and says so honestly if none is saved.

### My Games (Settings)
- Finds installed Steam, Epic and Start Menu games. "What games
  do I have?" lists them; "open War Thunder" / "play <game>"
  launches it.
- Honest limit: Jarvis playing for you is NOT in this update —
  that is the big research step. Online games can ban accounts
  for bot play, so we start safe.

## Honest untested note
Built and code-checked (syntax, wiring, parsers). Not yet tested
on a real Windows PC: the 8 new logins' Connected detection
(especially WhatsApp/Telegram QR sign-in), Quest USB/ADB/Wi-Fi
detection with a real Quest 3S, the ringing call between two
Jarvis installs, screen-vision screenshot quality, and Steam/Epic
game lists on a real library. Tell Jarvis what breaks.

---

# Jarvis v2.5.0 — Release Notes

The big one: second-monitor dashboard, monitor/TV names, real 3D
models (STL/OBJ/GLB + built-in car/robot/heart/house), Wi-Fi scan
with Roku control, Flipper Bluetooth check, free offline Local Brain
downloads, background tray mode, video clips, and downloads for
Windows + Linux/Chromebook + Mac.

## NEW in v2.5.0

### Second monitor screen (Settings → Second Monitor)
- Only for people with 2 monitors/TVs. The second screen is
  DIFFERENT from the main one: big clock and date, weather for your
  city, PC CPU/memory bars, a status line, and a 3D model area.
- Say "open 3D car on the second screen" or "on the big screen" —
  Jarvis puts the model where you asked. Plugging/unplugging HDMI
  is detected automatically.

### Monitor / TV names
- Settings lists both screens with their real names from HDMI
  (for example "Monitor 1: SAMSUNG — 1920x1080 (main)"), and
  "what monitors do I have?" answers with the names. If Windows
  will not give a name, Jarvis says so honestly.

### 3D viewer, bigger
- Opens STL, OBJ, GLB and embedded GLTF files (file picker or
  drag & drop onto Jarvis). Built-in models with no download:
  sports car, robot, heart, house — tap the buttons or say
  "show me a 3D car". Works on the main screen or second screen.

### Scan my Wi-Fi + Roku control
- Settings → Wi-Fi & Roku, or say "scan my Wi-Fi". Jarvis finds the
  devices on YOUR OWN network (router, Roku, TVs, phones, PCs) with
  IP, name and type. Discovery only — he never reads or guesses
  passwords or keys.
- A found Roku is saved automatically: "open YouTube on Roku",
  "pause Roku", "Roku volume up", plus remote buttons in Settings.
- "Open router page" opens the real gateway over plain http, so
  Spectrum routers stop showing "your connection is private".
  If it asks for a password, you type it yourself.

### Flipper Zero Bluetooth check
- Connect Flipper Zero now also reports Bluetooth: paired or not.
  Honest: LED infrared sending still needs the USB cable.

### Local Brain — offline, free, no key (Settings → Local Brain)
- Download a brain onto this PC and Jarvis thinks offline:
  Small ~1.3 GB (llama3.2:1b, best for a weak PC), Small+ ~2 GB,
  Medium ~5 GB, Big ~9 GB, Bigger ~20 GB, Biggest ~43 GB.
  RAM needed is shown honestly before you download, free disk
  space is checked, downloads ask Yes/No and show progress.
- Uses Ollama (free engine; Jarvis asks before installing it).
  Answers stream in fast and stay short. Delete button frees space.

### Background mode
- Jarvis can live in the tray (icon near the clock) and keep
  listening with auto-listen on. "Go to background" hides him;
  click the tray icon to bring him back; Quit is in its menu.
- Optional: start Jarvis with Windows (Settings toggle).

### Video clips
- "Record a clip" records your screen (10 seconds, or say a
  length) and saves it in Videos → Jarvis. "Make a video about …"
  makes a simple slideshow video with big captions. Honest limit:
  simple recordings (WebM plays in Chrome/VLC) — for streaming,
  "open OBS" still works.

### Downloads for Windows, Linux/Chromebook and Mac
- Every release now has three files: Windows installer (.exe),
  Linux/Chromebook (.AppImage — turn on Linux apps on the
  Chromebook first), and Mac (.dmg, unsigned: first open,
  right-click → Open). iPhone/iPad has no app yet — Apple charges
  developers every year.

### Kept from before
- Settings X stays on top while scrolling (v2.4.2 fix, re-checked).
- Connect/Disconnect accounts, human voice option, Friends Talk,
  LED via Flipper, phone-number section, auto-listen, auto-upgrade.
  Each install keeps its own data, keys and memory on that PC only.

### Honest untested note
Built and code-checked, but the new parts need a real Windows PC
with two monitors, a Roku and a Flipper to prove: second-screen
placement, EDID monitor names, Wi-Fi scan results, Roku commands,
Ollama install/download/chat, tray behavior, screen recording,
and the Linux/Mac builds on real machines. Report what breaks and
it gets fixed in the next update.

---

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

## v2.11.0
- Smart local brain qwen3:4b (2.5 GB) auto-downloads in background if Ollama is running; used first when ready, free cloud brain covers until then. One brain, no key, no picker.
