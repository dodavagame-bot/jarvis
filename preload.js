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
  getMemory: () => ipcRenderer.invoke('jarvis:get-memory'),
  addFact: fact => ipcRenderer.invoke('jarvis:add-fact', fact),
  clearMemory: () => ipcRenderer.invoke('jarvis:clear-memory'),
  chat: userText => ipcRenderer.invoke('jarvis:chat', userText),
  vision: (imageBase64, question, userText) =>
    ipcRenderer.invoke('jarvis:vision', imageBase64, question, userText),
  onAction: cb => ipcRenderer.on('jarvis:action', (_e, label) => cb(label))
});
