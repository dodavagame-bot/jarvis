# Jarvis v2.27.0

## What is new
- Chat never unavailable while the local model sets up: free cloud brain answers first (two free models tried), local Qwen sets up silently in the background and is only used when fully ready. The "chat unavailable while the local model sets up" line is removed.
- Voice locked to Michael (Kokoro), same voice and speed every sentence. No flipping to system/Piper/bad voice. If Michael is loading, speech waits/queues; if it truly fails, one plain text notice, no bad voice.
- Kept from v2.26: normal conversation no repeated greeting, headphone/mic list with Auto preferring real headset, test mic bar, echo filter, simple Settings, Update button top of Settings.

## Checks
Code tests only. Real mic/headphones/voice still need testing on Nemour's Windows PC.
