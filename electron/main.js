// ==============================================================================
// KIYIM POS — ELECTRON MAIN PROCESS CONTROLLER
// Stage 10.2: Desktop Architecture & Next.js Server Integration
// ==============================================================================

const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("path");
const http = require("http");
const net = require("net");
const { spawn, execSync } = require("child_process");
const fs = require("fs");

let mainWindow = null;
let serverProcess = null;
let activePort = 3000;
let isQuitting = false;

// ------------------------------------------------------------------------------
// 1. Data & Config Directories Preparation
// ------------------------------------------------------------------------------
function prepareDesktopDirectories() {
  const appData =
    process.env.APPDATA ||
    (process.env.USERPROFILE
      ? path.join(process.env.USERPROFILE, "AppData", "Roaming")
      : null) ||
    (process.env.HOME ? path.join(process.env.HOME, ".config") : null);

  if (appData) {
    const kiyimDataDir = path.join(appData, "KiyimPOS", "data");
    const kiyimConfigDir = path.join(appData, "KiyimPOS", "config");
    const kiyimLogDir = path.join(appData, "KiyimPOS", "logs");

    if (!fs.existsSync(kiyimDataDir)) fs.mkdirSync(kiyimDataDir, { recursive: true });
    if (!fs.existsSync(kiyimConfigDir)) fs.mkdirSync(kiyimConfigDir, { recursive: true });
    if (!fs.existsSync(kiyimLogDir)) fs.mkdirSync(kiyimLogDir, { recursive: true });
  }
}

// ------------------------------------------------------------------------------
// 2. Safe Dynamic Port Selection (Conflict Prevention)
// ------------------------------------------------------------------------------
function checkPortAvailable(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", (err) => {
      if (err.code === "EADDRINUSE") {
        resolve(false);
      } else {
        resolve(false);
      }
    });
    server.once("listening", () => {
      server.close(() => resolve(true));
    });
    server.listen(port, "127.0.0.1");
  });
}

async function findAvailablePort(startPort = 3000, maxAttempts = 10) {
  for (let p = startPort; p < startPort + maxAttempts; p++) {
    const isAvail = await checkPortAvailable(p);
    if (isAvail) return p;
  }
  return null;
}

// ------------------------------------------------------------------------------
// 3. HTTP Server Healthcheck Polling
// ------------------------------------------------------------------------------
function waitForServer(port, timeoutMs = 30000) {
  const url = `http://127.0.0.1:${port}`;
  const startTime = Date.now();

  return new Promise((resolve, reject) => {
    const check = () => {
      if (Date.now() - startTime > timeoutMs) {
        return reject(new Error(`Server ${timeoutMs / 1000} soniya ichida javob bermadi (${url})`));
      }

      const req = http.get(url, (res) => {
        // Any HTTP response (200, 302, 307, 308) confirms server is live
        resolve(true);
      });

      req.on("error", () => {
        setTimeout(check, 300);
      });

      req.setTimeout(1500, () => {
        req.destroy();
        setTimeout(check, 300);
      });
    };

    check();
  });
}

// ------------------------------------------------------------------------------
// 4. Next.js Server Lifecycle Management
// ------------------------------------------------------------------------------
function findStandaloneServerPath() {
  const isPackaged = app.isPackaged;
  if (isPackaged) {
    const candidatePaths = [
      path.join(process.resourcesPath, "app.asar.unpacked", ".next", "standalone", "server.js"),
      path.join(process.resourcesPath, "app", ".next", "standalone", "server.js"),
      path.join(process.resourcesPath, ".next", "standalone", "server.js"),
    ];
    for (const p of candidatePaths) {
      if (fs.existsSync(p)) return p;
    }
  }

  const localStandalone = path.resolve(__dirname, "..", ".next", "standalone", "server.js");
  if (fs.existsSync(localStandalone)) {
    return localStandalone;
  }

  return null;
}

function startNextServer(port) {
  const projectRoot = path.resolve(__dirname, "..");
  const isDev = process.env.NODE_ENV === "development" || process.argv.includes("--dev");

  const env = {
    ...process.env,
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
    KIYIM_POS_DESKTOP_ENV: "true",
    NODE_ENV: isDev ? "development" : "production",
  };

  const standaloneServer = !isDev ? findStandaloneServerPath() : null;

  if (standaloneServer) {
    console.log(`[Electron Main] Next.js standalone server ishga tushirilmoqda (Port: ${port}, Path: ${standaloneServer})...`);

    const serverCwd = path.dirname(standaloneServer);

    serverProcess = spawn(process.execPath, [standaloneServer], {
      cwd: serverCwd,
      env: {
        ...env,
        ELECTRON_RUN_AS_NODE: "1",
      },
      stdio: "pipe",
      detached: false,
    });
  } else {
    const nextBin = path.join(
      projectRoot,
      "node_modules",
      "next",
      "dist",
      "bin",
      "next"
    );

    const args = isDev ? ["dev", "-p", String(port)] : ["start", "-p", String(port)];

    console.log(`[Electron Main] Next.js CLI orqali server ishga tushirilmoqda (Port: ${port}, Mode: ${env.NODE_ENV})...`);

    serverProcess = spawn(process.execPath, [nextBin, ...args], {
      cwd: projectRoot,
      env,
      stdio: "pipe",
      detached: false,
    });
  }

  serverProcess.stdout.on("data", (data) => {
    const msg = data.toString();
    if (process.env.DEBUG_ELECTRON) console.log(`[NextServer] ${msg.trim()}`);
  });

  serverProcess.stderr.on("data", (data) => {
    const msg = data.toString();
    console.error(`[NextServer Error] ${msg.trim()}`);
  });

  serverProcess.on("exit", (code, signal) => {
    console.log(`[NextServer] Jarayon to'xtadi (Code: ${code}, Signal: ${signal})`);
    serverProcess = null;
    if (!isQuitting && mainWindow && !mainWindow.isDestroyed()) {
      dialog.showErrorBox(
        "KIYIM POS — Server To'xtadi",
        "Kassa server jarayoni kutilmaganda to'xtadi. Iltimos dasturni qayta ishga tushiring."
      );
    }
  });

  return serverProcess;
}

function stopNextServer() {
  if (!serverProcess) return;

  const pid = serverProcess.pid;
  console.log(`[Electron Main] Next.js server jarayoni to'xtatilmoqda (PID: ${pid})...`);

  try {
    if (process.platform === "win32") {
      execSync(`taskkill /PID ${pid} /T /F`, { stdio: "ignore" });
    } else {
      serverProcess.kill("SIGTERM");
    }
  } catch (err) {
    // Process might already be dead
  }

  serverProcess = null;
}

// ------------------------------------------------------------------------------
// 5. Electron Window Creation & Security Policies
// ------------------------------------------------------------------------------
async function createMainWindow(port) {
  const iconPath = path.join(__dirname, "..", "build-assets", "icon.ico");

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    autoHideMenuBar: true,
    title: "KIYIM POS — Kassa va Savdo Tizimi",
    backgroundColor: "#f5f6f8",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  // Strict Navigation Security: prevent navigating to external URLs
  mainWindow.webContents.on("will-navigate", (event, navigationUrl) => {
    const parsed = new URL(navigationUrl);
    if (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
      event.preventDefault();
      console.warn(`[Security] Noma'lum tashqi sahifaga o'tish bloklandi: ${navigationUrl}`);
    }
  });

  // Strict Popup Security: disallow unvetted window popups
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    console.warn(`[Security] Yangi oyna ochish urinishi bloklandi: ${url}`);
    return { action: "deny" };
  });

  const appUrl = `http://127.0.0.1:${port}`;
  await mainWindow.loadURL(appUrl);

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

// ------------------------------------------------------------------------------
// 6. Whitelisted IPC Handlers (Window Control & Stage 10.3 Hardware Preparation)
// ------------------------------------------------------------------------------
function registerIpcHandlers() {
  ipcMain.on("app:minimize", () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
  });

  ipcMain.on("app:maximize", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    }
  });

  ipcMain.on("app:close", () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
  });

  ipcMain.handle("app:get-version", () => app.getVersion());
  ipcMain.handle("app:get-platform", () => process.platform);
  ipcMain.handle("app:get-status", () => ({
    isReady: true,
    port: activePort,
    desktopMode: true,
  }));

  // Hardware Printer Handlers (Stage 10.3 Silent Thermal Printing)
  ipcMain.handle("printer:get-printers", async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return [];
    try {
      let rawPrinters = [];
      if (typeof mainWindow.webContents.getPrintersAsync === "function") {
        rawPrinters = await mainWindow.webContents.getPrintersAsync();
      } else if (typeof mainWindow.webContents.getPrinters === "function") {
        rawPrinters = mainWindow.webContents.getPrinters();
      }

      return rawPrinters.map((p) => ({
        name: p.name,
        displayName: p.displayName || p.name,
        description: p.description || "",
        status: p.status || 0,
        isDefault: Boolean(p.isDefault),
      }));
    } catch (err) {
      console.error("[Printer IPC] Printerlarni aniqlashda xatolik:", err);
      return [];
    }
  });

  ipcMain.handle("printer:get-default-printer", async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return null;
    try {
      let rawPrinters = [];
      if (typeof mainWindow.webContents.getPrintersAsync === "function") {
        rawPrinters = await mainWindow.webContents.getPrintersAsync();
      } else if (typeof mainWindow.webContents.getPrinters === "function") {
        rawPrinters = mainWindow.webContents.getPrinters();
      }

      const defaultPrinter = rawPrinters.find((p) => p.isDefault) || rawPrinters[0] || null;
      if (!defaultPrinter) return null;

      return {
        name: defaultPrinter.name,
        displayName: defaultPrinter.displayName || defaultPrinter.name,
        description: defaultPrinter.description || "",
        status: defaultPrinter.status || 0,
        isDefault: Boolean(defaultPrinter.isDefault),
      };
    } catch (err) {
      console.error("[Printer IPC] Birlamchi printerni aniqlashda xatolik:", err);
      return null;
    }
  });

  ipcMain.handle("printer:silent-print", async (event, options = {}) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { success: false, error: "Asosiy oyna mavjud emas" };
    }

    try {
      let availablePrinters = [];
      if (typeof mainWindow.webContents.getPrintersAsync === "function") {
        availablePrinters = await mainWindow.webContents.getPrintersAsync();
      } else if (typeof mainWindow.webContents.getPrinters === "function") {
        availablePrinters = mainWindow.webContents.getPrinters();
      }

      let targetDevice = options.deviceName ? options.deviceName.trim() : "";

      // If no specific printer is requested, resolve to default printer
      if (!targetDevice) {
        const def = availablePrinters.find((p) => p.isDefault) || availablePrinters[0];
        if (def) {
          targetDevice = def.name;
        }
      }

      // If specific printer was requested, check that it exists in the system
      if (targetDevice && availablePrinters.length > 0) {
        const exists = availablePrinters.some(
          (p) => p.name.toLowerCase() === targetDevice.toLowerCase()
        );
        if (!exists) {
          return {
            success: false,
            error: `Tanlangan printer ("${targetDevice}") tizimda topilmadi yoki o'chirilgan.`,
            availablePrinters: availablePrinters.map((p) => p.name),
          };
        }
      }

      // Configure Electron print options for thermal receipt paper
      const is58mm = options.paperWidth === "58mm";
      const printOptions = {
        silent: options.silent !== false,
        printBackground: true,
        deviceName: targetDevice,
        color: false, // Monochrome thermal receipt
        margins: { marginType: "none" },
        copies: options.copies || 1,
      };

      // Set custom thermal roll size in microns if supported
      if (is58mm) {
        printOptions.pageSize = { width: 58000, height: 297000 };
      } else {
        printOptions.pageSize = { width: 80000, height: 297000 };
      }

      return new Promise((resolve) => {
        mainWindow.webContents.print(printOptions, (success, failureReason) => {
          if (!success) {
            let userMessage = "Chop etishda xatolik yuz berdi";
            if (failureReason === "cancelled") {
              userMessage = "Chop etish foydalanuvchi tomonidan bekor qilindi";
            } else if (failureReason === "invalid-device") {
              userMessage = `Printer qurilmasi ("${targetDevice}") yaroqsiz yoki javob bermayapti`;
            } else if (failureReason) {
              userMessage = `Printer xatosi: ${failureReason}`;
            }

            resolve({
              success: false,
              error: userMessage,
              rawError: failureReason,
              deviceName: targetDevice,
            });
          } else {
            resolve({
              success: true,
              deviceName: targetDevice,
              paperWidth: options.paperWidth || "80mm",
              timestamp: new Date().toISOString(),
            });
          }
        });
      });
    } catch (err) {
      console.error("[Printer IPC Error]", err);
      return {
        success: false,
        error: `Kutilmagan printer xatosi: ${err.message}`,
      };
    }
  });
}

// ------------------------------------------------------------------------------
// 7. Application Lifecycle & Startup Sequence
// ------------------------------------------------------------------------------
app.on("ready", async () => {
  try {
    prepareDesktopDirectories();
    registerIpcHandlers();

    // 1. Port selection
    activePort = await findAvailablePort(3000, 10);
    if (!activePort) {
      dialog.showErrorBox(
        "Port Xatosi",
        "KIYIM POS uchun bo'sh tarmoq porti (3000-3009) topilmadi. Iltimos boshqa dasturlarni yoping."
      );
      app.quit();
      return;
    }

    // 2. Start Next.js Server
    startNextServer(activePort);

    // 3. Wait for Healthcheck
    console.log(`[Electron Main] Server javobi kutilmoqda (Port: ${activePort})...`);
    await waitForServer(activePort, 35000);
    console.log(`[Electron Main] Server tayyor bo'ldi. Oyna ochilmoqda...`);

    // 4. Create and show Window
    await createMainWindow(activePort);
  } catch (err) {
    console.error("[Electron Main Error]", err);
    dialog.showErrorBox(
      "KIYIM POS — Ishga Tushish Xatosi",
      `Dasturni ishga tushirishda xatolik yuz berdi:\n${err.message}`
    );
    stopNextServer();
    app.quit();
  }
});

// App Quit Hooks
app.on("before-quit", () => {
  isQuitting = true;
  stopNextServer();
});

app.on("window-all-closed", () => {
  isQuitting = true;
  stopNextServer();
  if (process.platform !== "darwin") {
    app.quit();
  }
});

process.on("exit", () => {
  stopNextServer();
});

process.on("SIGINT", () => {
  stopNextServer();
  process.exit(0);
});

process.on("SIGTERM", () => {
  stopNextServer();
  process.exit(0);
});
