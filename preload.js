'use strict';
/*
 * preload.js — the ONLY bridge between the renderer and the main process.
 * Exposes a small, explicit API as window.jarvis. No keys ever cross this
 * bridge (the renderer can save a key and ask whether one exists, but can
 * never read one back).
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
  onAction: cb => ipcRenderer.on('jarvis:action', (_e, label) => cb(label))
});
