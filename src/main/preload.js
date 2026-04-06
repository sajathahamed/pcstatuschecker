const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("healthApi", {
  getInitialHealth: () => ipcRenderer.invoke("health:get-initial"),
  onHealthUpdate: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("health:update", listener);

    return () => ipcRenderer.removeListener("health:update", listener);
  },
  onDangerAlert: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("health:danger", listener);

    return () => ipcRenderer.removeListener("health:danger", listener);
  },
  setAutoStart: (enabled) => ipcRenderer.invoke("settings:auto-start", enabled)
});
