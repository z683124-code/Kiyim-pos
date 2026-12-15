// ==============================================================================
// KIYIM POS — ELECTRON SECURE PRELOAD SCRIPT
// Security Enforcements:
// - contextIsolation: true (isolates renderer context from Node.js)
// - nodeIntegration: false (disables require/process in renderer)
// - sandbox: true (sandboxes browser window)
// ==============================================================================

const { contextBridge, ipcRenderer } = require("electron");

// Whitelisted IPC invocation channels
const ALLOWED_INVOKE_CHANNELS = new Set([
  "app:get-version",
  "app:get-platform",
  "app:get-status",
  "printer:get-printers",
  "printer:get-default-printer",
  "printer:silent-print",
]);

// Whitelisted IPC send channels
const ALLOWED_SEND_CHANNELS = new Set([
  "app:minimize",
  "app:maximize",
  "app:close",
]);

contextBridge.exposeInMainWorld("electronAPI", {
  isDesktop: true,
  platform: process.platform,

  // Window control actions
  minimize: () => {
    ipcRenderer.send("app:minimize");
  },
  maximize: () => {
    ipcRenderer.send("app:maximize");
  },
  close: () => {
    ipcRenderer.send("app:close");
  },

  // App information
  getVersion: async () => {
    return ipcRenderer.invoke("app:get-version");
  },
  getPlatform: async () => {
    return ipcRenderer.invoke("app:get-platform");
  },
  getStatus: async () => {
    return ipcRenderer.invoke("app:get-status");
  },

  // Printer support (Stage 10.3 Silent Printing)
  getPrinters: async () => {
    return ipcRenderer.invoke("printer:get-printers");
  },
  getDefaultPrinter: async () => {
    return ipcRenderer.invoke("printer:get-default-printer");
  },
  silentPrint: async (options) => {
    return ipcRenderer.invoke("printer:silent-print", options);
  },
});
