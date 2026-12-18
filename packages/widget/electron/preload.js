'use strict';
const { contextBridge, ipcRenderer } = require('electron');

// Minimal, explicit surface for the page: hide the window, and report how many sessions wait for the user / are active.
contextBridge.exposeInMainWorld('agentTowerShell', {
  hide: () => ipcRenderer.send('agent-tower:hide'),
  connect: () => ipcRenderer.send('agent-tower:connect'),
  setMode: (mode) => ipcRenderer.send('agent-tower:mode', mode),
  setActivity: (waiting, active) => ipcRenderer.send('agent-tower:activity', { waiting, active }),
});
