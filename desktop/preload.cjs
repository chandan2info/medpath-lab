const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('medpathDesktop', Object.freeze({
  getRuntimeInfo: () => ipcRenderer.invoke('medpath:runtime-info'),
  restoreStagedBackup: stagedFileName =>
    ipcRenderer.invoke('medpath:restore-staged-backup', stagedFileName)
}));
