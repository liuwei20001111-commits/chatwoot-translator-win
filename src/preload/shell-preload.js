const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (partial) => ipcRenderer.invoke('save-config', partial),
  openSettings: () => ipcRenderer.send('open-settings'),
  reloadChatwoot: () => ipcRenderer.send('reload-chatwoot'),
  navBack: () => ipcRenderer.send('nav-back'),
  onConfigUpdated: (callback) => {
    ipcRenderer.on('config-updated', (_e, cfg) => callback(cfg));
  }
});
