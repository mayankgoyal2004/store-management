// Context bridge for settings window

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("printService", {
  getConfig: () => ipcRenderer.invoke("get-config"),
  getPrinters: () => ipcRenderer.invoke("get-printers"),
  saveConfig: (cfg) => ipcRenderer.invoke("save-config", cfg),
  testPrint: (opts) => ipcRenderer.invoke("test-print", opts),
});
