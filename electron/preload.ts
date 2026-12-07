import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("dabotDesktop", {
  isElectron: true,
  platform: process.platform,
  minimize: () => ipcRenderer.invoke("window:minimize"),
  maximize: () => ipcRenderer.invoke("window:maximize"),
  close: () => ipcRenderer.invoke("window:close"),
  isMaximized: () => ipcRenderer.invoke("window:isMaximized"),
  getBackendUrl: () => ipcRenderer.invoke("app:getBackendUrl"),
});
