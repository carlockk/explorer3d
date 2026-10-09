const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getHomePath: () => ipcRenderer.invoke('get-home-path'),
  getNavigationRoots: () => ipcRenderer.invoke('get-navigation-roots'),
  readDir: (path) => ipcRenderer.invoke('read-dir', path),
  openFile: (path) => ipcRenderer.invoke('open-file', path),
  getFileIcon: (path) => ipcRenderer.invoke('get-file-icon', path),
  getParentPath: (path) => ipcRenderer.invoke('get-parent-path', path)
});
