const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    loadDB: () => ipcRenderer.invoke('load-db'),
    saveDB: (data) => ipcRenderer.invoke('save-db', data)
});

window.addEventListener('DOMContentLoaded', () => {
  console.log('Electron Preload Script Loaded');
});
