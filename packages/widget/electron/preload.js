'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// Minimal, explicit surface for the page: hide the window, and report how many sessions wait for the user / are active.
contextBridge.exposeInMainWorld('agentTowerShell', {
  request: (route, method, body) => ipcRenderer.invoke('agent-tower:request', route, method, body),
  watch: (callback) => {
    ipcRenderer.on('agent-tower:snapshot', (_event, state) => callback(state));
    ipcRenderer.send('agent-tower:watch');
  },
  hide: () => ipcRenderer.send('agent-tower:hide'),
  connect: () => ipcRenderer.send('agent-tower:connect'),
  setMode: (mode) => ipcRenderer.send('agent-tower:mode', mode),
  setActivity: (waiting, active) => ipcRenderer.send('agent-tower:activity', { waiting, active }),
});
