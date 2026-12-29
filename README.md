# Jarvis v2.26.0

This is the source for Dodava's existing Electron app. The application ID stays `com.dodava.jarvis`. Use the same Windows account to keep the installed app's profile. Keep a copy of your previous source before replacing it.

## Run the source

1. Quit Jarvis from the tray. Extract the entire ZIP, including the hidden `.github` folder if you are preparing a release.
2. Open Terminal in the extracted `jarvis-app-v224` folder containing `package.json`. With Node.js and npm installed, run these commands in order.

```sh
npm install
npm test
npm start
```

3. Allow microphone access. In the existing **Settings** microphone row, leave **Auto** on to prefer physical headsets or choose an input by name. The list also identifies playback-only headphones. Auto skips virtual inputs, including Oculus. A manually selected input stays selected until you return to Auto. Reconnect it if it becomes unavailable.
4. Click **Test microphone** and say “hello”. The bar should move with your voice even while Whisper is downloading. Test words stay in the diagnostic and do not run commands.
5. Say “Hello”, “I’m good” and then tell Jarvis about your day. Say “I watched something on TikTok” to check that the panel stays closed. Say “Open TikTok” to open it. Quit from the tray when background mode is enabled.

## Voice and conversation

- Michael remains the default Kokoro voice. Jarvis can speak through the system voice while Kokoro prepares or when synthesis takes too long. It prefers a local male English voice and can use the system default or Piper if needed. Keep optional npm dependencies enabled.
- The twelve available voice names are Michael, Adam, Echo, Eric, Liam, Puck, Fenrir, Onyx, Daniel, George, Lewis and Fable. Say “Use the Michael voice”, “Speak a little faster” or “Speak normally”. Saved choices take priority over defaults. Settings has no voice or model picker.
- Whisper processes English speech locally in short segments. Windows x64 can download whisper.cpp and its model automatically. On macOS or Linux, install the whisper.cpp executable named `whisper-cli` first, for example in `/usr/local/bin`, then restart Jarvis. On ChromeOS, enable microphone access for Linux apps. A headset reduces feedback when interrupting a reply.
- Direct requests use local controls. Conversation uses the same chat path for greetings, feelings and follow-up questions. The new prompt starts without the previous version's scripted replies. Saved preferences remain. Up to six recent exchanges from this version are used as context.
- Free online chat sends your question, recent conversation and relevant saved preferences to Pollinations. Avoid sharing sensitive information. Access requires no shared key. Service availability and response times vary.
- If free chat fails without a usable local model, Jarvis uses the existing Transformers dependency to prepare a small CPU backup in a separate process. The first download of [Qwen2.5 0.5B Instruct](https://huggingface.co/onnx-community/Qwen2.5-0.5B-Instruct/tree/main/onnx) needs internet and about 512 MB for the model plus tokenizer files. It is cached in the Jarvis profile. Wait for setup and ask again. Messages sent while setup is unavailable are not replayed. An explicitly selected Ollama model keeps chat local.
- Optional local tools respond to “Install Ollama”, “Download local brain” and “Set up local vision”. The fast local model is Qwen 2.5 1.5B. “Bigger brain” requests a larger model and needs extra storage and RAM. “Learn that I like astronomy” saves a note. “Undo last change” restores a supported saved change. It cannot uninstall downloads or revert an app release.

## Using Jarvis

- Say “Rise”, name a supported shape, then say “Clear screen”. Try “Research Meta Quest 3S”. Click the middle of a research panel to enlarge it.
- Say “Open TikTok”, “Scroll down”, “Move TikTok left”, “Make TikTok bigger”, “Close TikTok” or “Close everything”. Panels use web apps. “Open TikTok app” requests the installed app on Windows. Sign in yourself on the service's own page.
- Connect a second display in extended mode. Say “Show a car on the second monitor”, “Replace it with a jet”, “Zoom in”, “Stop spinning” or “Open YouTube on the second monitor”. The two built-in models use local geometry. Clicking **Refresh monitors** explicitly requests the second display. Just opening Settings leaves it alone.
- In **Family**, use **Refresh** to redraw the current pairing code or **New QR** to invalidate the old invitation. The phone must be on the same trusted Wi-Fi and its owner must agree. Keep the phone page open for live location and ringing. GPS depends on browser permissions and may be blocked on local HTTP pages. Check the timestamp before relying on a location. Use **Stop** to silence ringing or **Stop sharing** to end sharing.
- Computer controls require the right foreground window and OS permissions. Check the target before sending clicks or keys. Game tools assist with launch, settings and single-player practice. They do not play online matches for you. Device discovery does not grant control of a console, TV or headset. Some devices require separate pairing or setup.
- Sign in to Canvas or Clever yourself. Use the school tools for explanations, outlines and drafts. Review and submit your own work.

## Installers and updates

This ZIP is source. To build locally after installing dependencies, run the matching command on the target platform. The output goes into `dist`.

| Host | Command |
| --- | --- |
| Windows x64 | `npm run dist:win -- --publish never` |
| macOS | `npm run dist:mac -- --publish never` |
| Linux x64 | `npm run dist:linux -- --publish never` |

On an Intel or AMD Chromebook with Linux enabled, move the released Debian package into **Linux files**. Open Terminal there and run the matching version's command.

```sh
sudo apt install ./Jarvis-Chromebook-Linux-v2.26.0.deb
```

For installed Windows copies, **Settings → Update** checks for published releases. Quit fully and reopen after a download if prompted. A window hidden in the tray is still running. On Mac and Linux, use the matching release download when an automatic update is unavailable.

For the release maintainer, review the files together and stage `package.json` last. Keep the release version at 2.26.0 only if it has not yet been published. Test a clean install and an upgrade before distributing binaries. The seven test suites use fixtures for online services, hardware and audio. They cannot establish live latency, subjective voice quality or compatibility with a particular device.

## License

The app uses the MIT license in `LICENSE`. Third-party engines, downloaded models and external services retain their own terms.
