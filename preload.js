'use strict';
/*
 * preload.js — the ONLY bridge between the renderer and the main process.
 * Exposes a small, explicit API as window.jarvis. No keys ever cross this
 * bridge (the renderer can save a key and ask whether one exists, but can
 * never read one back). No passwords of any kind cross it either.
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jarvis', {
  getState: () => ipcRenderer.invoke('jarvis:get-state'),
  setProvider: provider => ipcRenderer.invoke('jarvis:set-provider', provider),
  saveKey: (provider, key) => ipcRenderer.invoke('jarvis:save-key', provider, key),
  openKeyPage: provider => ipcRenderer.invoke('jarvis:open-key-page', provider),
  testConnection: provider => ipcRenderer.invoke('jarvis:test-connection', provider),
  saveVoice: voice => ipcRenderer.invoke('jarvis:save-voice', voice),
  savePerms: perms => ipcRenderer.invoke('jarvis:save-perms', perms),
  setCity: city => ipcRenderer.invoke('jarvis:set-city', city),
  openTarget: target => ipcRenderer.invoke('jarvis:open', target),
  upgrade: () => ipcRenderer.invoke('jarvis:upgrade'),
  setMini: on => ipcRenderer.send('jarvis:set-mini', !!on),
  setCameraMode: on => ipcRenderer.send('jarvis:set-camera-mode', !!on),
  onUpdateStatus: cb => ipcRenderer.on('jarvis:update-status', (_e, st) => cb(st)),
  onMini: cb => ipcRenderer.on('jarvis:mini', (_e, on) => cb(!!on)),
  getMemory: () => ipcRenderer.invoke('jarvis:get-memory'),
  addFact: fact => ipcRenderer.invoke('jarvis:add-fact', fact),
  clearMemory: () => ipcRenderer.invoke('jarvis:clear-memory'),
  chat: userText => ipcRenderer.invoke('jarvis:chat', userText),
  vision: (imageBase64, question, userText) =>
    ipcRenderer.invoke('jarvis:vision', imageBase64, question, userText),
  onAction: cb => ipcRenderer.on('jarvis:action', (_e, label) => cb(label)),

  // ---- v2.3 ----
  saveSetup: setup => ipcRenderer.invoke('jarvis:save-setup', setup),
  saveTalk: amount => ipcRenderer.invoke('jarvis:save-talk', amount),
  saveTheme: theme => ipcRenderer.invoke('jarvis:save-theme', theme),
  pickBgImage: () => ipcRenderer.invoke('jarvis:pick-bg-image'),
  saveDevices: dev => ipcRenderer.invoke('jarvis:save-devices', dev),
  rokuTest: () => ipcRenderer.invoke('jarvis:roku-test'),
  pickFolder: () => ipcRenderer.invoke('jarvis:pick-folder'),
  openConnect: site => ipcRenderer.invoke('jarvis:open-connect', site),
  disconnectConnect: site => ipcRenderer.invoke('jarvis:disconnect-connect', site),
  reconnectConnect: site => ipcRenderer.invoke('jarvis:reconnect-connect', site),
  onConnections: cb => ipcRenderer.on('jarvis:connections', (_e, st) => cb(st)),
  saveCamera: deviceId => ipcRenderer.invoke('jarvis:save-camera', deviceId),
  openRouter: () => ipcRenderer.invoke('jarvis:open-router'),
  openQuest: () => ipcRenderer.invoke('jarvis:open-quest'),
  pickModel: () => ipcRenderer.invoke('jarvis:pick-model'),
  readModel: p => ipcRenderer.invoke('jarvis:read-model', p),
  sendToSlicer: p => ipcRenderer.invoke('jarvis:send-to-slicer', p),
  debugSample: () => ipcRenderer.invoke('jarvis:debug-sample'),
  onConfirmRequest: cb => ipcRenderer.on('jarvis:confirm-request', (_e, req) => cb(req)),
  confirmAnswer: (id, yes) => ipcRenderer.send('jarvis:confirm-answer', id, !!yes),
  onDeviceAlert: cb => ipcRenderer.on('jarvis:device-alert', (_e, dev) => cb(dev)),
  // ---- v2.4 ----
  saveAutoListen: on => ipcRenderer.invoke('jarvis:save-auto-listen', !!on),
  saveFriends: f => ipcRenderer.invoke('jarvis:save-friends', f),
  flipperStatus: () => ipcRenderer.invoke('jarvis:flipper-status'),
  // ---- v2.4.2 ----
  saveElevenKey: key => ipcRenderer.invoke('jarvis:save-eleven-key', key),
  openElevenKeyPage: () => ipcRenderer.invoke('jarvis:open-eleven-key-page'),
  ttsEleven: text => ipcRenderer.invoke('jarvis:tts-eleven', text),
  savePhone: number => ipcRenderer.invoke('jarvis:save-phone', number),
  openGoogleVoice: () => ipcRenderer.invoke('jarvis:open-google-voice'),
  callMe: () => ipcRenderer.invoke('jarvis:call-me'),
  saveLedRemote: name => ipcRenderer.invoke('jarvis:save-led-remote', name),
  ledFlipper: action => ipcRenderer.invoke('jarvis:led-flipper', action),
  connectFlipper: () => ipcRenderer.invoke('jarvis:connect-flipper'),
  // ---- v2.5 ----
  getDisplays: () => ipcRenderer.invoke('jarvis:get-displays'),
  saveSecondMonitor: on => ipcRenderer.invoke('jarvis:save-second-monitor', !!on),
  secondModel: payload => ipcRenderer.invoke('jarvis:second-model', payload),
  onSecondModel: cb => ipcRenderer.on('jarvis:second-model', (_e, p) => cb(p)),
  onSecondStatus: cb => ipcRenderer.on('jarvis:second-status', (_e, t) => cb(t)),
  systemStats: () => ipcRenderer.invoke('jarvis:system-stats'),
  scanWifi: () => ipcRenderer.invoke('jarvis:scan-wifi'),
  rokuControl: action => ipcRenderer.invoke('jarvis:roku-control', action),
  flipperBluetooth: () => ipcRenderer.invoke('jarvis:flipper-bluetooth'),
  ollamaStatus: () => ipcRenderer.invoke('jarvis:ollama-status'),
  ollamaInstall: () => ipcRenderer.invoke('jarvis:ollama-install'),
  ollamaPull: model => ipcRenderer.invoke('jarvis:ollama-pull', model),
  ollamaSelect: model => ipcRenderer.invoke('jarvis:ollama-select', model),
  ollamaDelete: model => ipcRenderer.invoke('jarvis:ollama-delete', model),
  onOllamaProgress: cb => ipcRenderer.on('jarvis:ollama-progress', (_e, p) => cb(p)),
  onChatToken: cb => ipcRenderer.on('jarvis:chat-token', (_e, t) => cb(t)),
  saveBackground: opts => ipcRenderer.invoke('jarvis:save-background', opts),
  minimizeTray: () => ipcRenderer.invoke('jarvis:minimize-tray'),
  desktopSource: () => ipcRenderer.invoke('jarvis:desktop-source'),
  saveClip: payload => ipcRenderer.invoke('jarvis:save-clip', payload)
});
