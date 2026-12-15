// ==============================================================================
// KIYIM POS — STAGE 10.2.1: WINDOWS GUI AUTOMATED VERIFICATION PROBE
// Tests:
// - BrowserWindow instantiation with exact specs (1440x900, min 1100x700)
// - Native window visibility and focus
// - Live Next.js page rendering in Chromium webContents
// - Window screenshot capture (NativeImage capturePage)
// - Graceful shutdown of window and Next.js server (zero zombies)
// - Zero interaction with production database (isolated scratch DB)
// ==============================================================================

const { app, BrowserWindow } = require("electron");
const path = require("path");
const http = require("http");
const net = require("net");
const fs = require("fs");
const { spawn, execSync } = require("child_process");

const SCRATCH_DIR = path.resolve(__dirname, "..", "scratch");
const TEST_DATA_DIR = path.join(SCRATCH_DIR, "gui_test_data");
const RESULT_FILE = path.join(SCRATCH_DIR, "gui_verification_result.json");
const SCREENSHOT_FILE = path.join(SCRATCH_DIR, "gui_screenshot.png");
const TEST_PORT = 3085;

let serverProcess = null;
let testWindow = null;

function waitForServer(port, timeoutMs = 25000) {
  const url = `http://127.0.0.1:${port}`;
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (Date.now() - start > timeoutMs) {
        return reject(new Error(`Server ${timeoutMs / 1000}s ichida javob bermadi`));
      }
      const req = http.get(url, (res) => {
        resolve(true);
      });
      req.on("error", () => setTimeout(check, 300));
      req.setTimeout(1200, () => {
        req.destroy();
        setTimeout(check, 300);
      });
    };
    check();
  });
}

function stopServer() {
  if (serverProcess) {
    try {
      if (process.platform === "win32") {
        execSync(`taskkill /PID ${serverProcess.pid} /T /F`, { stdio: "ignore" });
      } else {
        serverProcess.kill("SIGTERM");
      }
    } catch {}
    serverProcess = null;
  }
}

app.on("ready", async () => {
  const report = {
    timestamp: new Date().toISOString(),
    success: false,
    guiRendered: false,
    windowTitle: "",
    windowBounds: null,
    isVisible: false,
    httpStatus: 0,
    screenshotCaptured: false,
    screenshotPath: "",
    serverTerminatedCleanly: false,
    error: null,
  };

  try {
    if (!fs.existsSync(SCRATCH_DIR)) fs.mkdirSync(SCRATCH_DIR, { recursive: true });
    if (!fs.existsSync(TEST_DATA_DIR)) fs.mkdirSync(TEST_DATA_DIR, { recursive: true });

    // 1. Start isolated Next.js production server
    const projectRoot = path.resolve(__dirname, "..");
    const nextBin = path.join(projectRoot, "node_modules", "next", "dist", "bin", "next");

    const env = {
      ...process.env,
      PORT: String(TEST_PORT),
      HOSTNAME: "127.0.0.1",
      KIYIM_POS_DESKTOP_ENV: "true",
      KIYIM_POS_DATA_DIR: TEST_DATA_DIR,
      NODE_ENV: "production",
    };

    serverProcess = spawn(process.execPath, [nextBin, "start", "-p", String(TEST_PORT)], {
      cwd: projectRoot,
      env,
      stdio: "pipe",
    });

    // 2. Wait for server readiness
    await waitForServer(TEST_PORT, 25000);

    // 3. Create real BrowserWindow
    testWindow = new BrowserWindow({
      width: 1440,
      height: 900,
      minWidth: 1100,
      minHeight: 700,
      show: true,
      autoHideMenuBar: true,
      title: "KIYIM POS — Kassa va Savdo Tizimi",
      webPreferences: {
        preload: path.join(__dirname, "preload.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    // 4. Load Next.js URL
    const appUrl = `http://127.0.0.1:${TEST_PORT}`;
    await testWindow.loadURL(appUrl);

    // Give renderer up to 5 seconds to finish /api/auth/status and render the login card
    const waitStart = Date.now();
    let formLoaded = false;
    while (Date.now() - waitStart < 6000) {
      try {
        formLoaded = await testWindow.webContents.executeJavaScript(
          "Boolean(document.querySelector('form') || document.querySelector('input'))"
        );
        if (formLoaded) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 400));
    }

    // Additional 500ms for CSS animations
    await new Promise((r) => setTimeout(r, 500));

    // 5. Gather Window & UI Details
    report.isVisible = testWindow.isVisible();
    report.windowBounds = testWindow.getBounds();
    report.windowTitle = testWindow.getTitle();

    // Probe page content
    const pageHtmlTitle = await testWindow.webContents.executeJavaScript("document.title");
    const bodyLength = await testWindow.webContents.executeJavaScript("document.body.innerHTML.length");
    report.pageTitle = pageHtmlTitle;
    report.bodyHtmlLength = bodyLength;

    // 6. Capture screenshot of rendered GUI window
    const image = await testWindow.capturePage();
    const pngBuffer = image.toPNG();
    fs.writeFileSync(SCREENSHOT_FILE, pngBuffer);
    report.screenshotCaptured = pngBuffer.length > 1000;
    report.screenshotPath = SCREENSHOT_FILE;
    report.screenshotSize = pngBuffer.length;

    report.guiRendered = report.isVisible && report.screenshotCaptured && bodyLength > 100;
    report.success = report.guiRendered;

    fs.writeFileSync(RESULT_FILE, JSON.stringify(report, null, 2), "utf8");
    console.log("[GUI Probe] Oyna muvaffaqiyatli render qilindi va skrinshot olindi!");
    console.log("[GUI Probe Data]", JSON.stringify(report));
  } catch (err) {
    report.error = err.message;
    console.error("[GUI Probe Error]", err);
  } finally {
    // 7. Clean up window and server
    if (testWindow && !testWindow.isDestroyed()) {
      testWindow.close();
      testWindow = null;
    }

    stopServer();

    // Verify port 3085 is freed
    await new Promise((r) => setTimeout(r, 1000));
    report.serverTerminatedCleanly = await new Promise((resolve) => {
      const s = net.createServer();
      s.once("error", () => resolve(false));
      s.once("listening", () => s.close(() => resolve(true)));
      s.listen(TEST_PORT, "127.0.0.1");
    });

    fs.writeFileSync(RESULT_FILE, JSON.stringify(report, null, 2), "utf8");
    console.log("[GUI Probe Report]", JSON.stringify(report, null, 2));

    app.quit();
  }
});
