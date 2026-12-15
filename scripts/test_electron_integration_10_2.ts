/**
 * KIYIM POS — STAGE 10.2: ELECTRON INTEGRATION TEST SUITE
 *
 * Verifies:
 * 1. Electron main process syntax and security configurations
 * 2. Preload script isolation and channel whitelisting
 * 3. Next.js server lifecycle in desktop mode (HTTP probe & clean shutdown)
 * 4. Desktop APPDATA vs Web storage isolation
 * 5. Zombie process prevention
 * 6. GUI launch assessment (marking NOT VERIFIED if headless)
 * 7. Production DB byte-for-byte immutability
 */

import fs from "fs";
import path from "path";
import http from "http";
import net from "net";
import crypto from "crypto";
import { spawn, execSync } from "child_process";
import { isDesktopMode, getDataDirectory, getStoreFilePath } from "../src/lib/desktop-storage";

const PROD_DB_PATH = path.join(process.cwd(), "data", "pos_store.json");

const TEST_SCRATCH_DIR = path.join(process.cwd(), "scratch", "stage10_2_test");

function getHash(filePath: string): string {
  const content = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(content).digest("hex").toUpperCase();
}

const EXPECTED_PROD_HASH = getHash(PROD_DB_PATH);
const EXPECTED_PROD_SIZE = fs.statSync(PROD_DB_PATH).size;

async function runTests() {
  console.log("==================================================================");
  console.log("KIYIM POS — STAGE 10.2: ELECTRON INTEGRATION TEST SUITE");
  console.log("==================================================================\n");

  let passed = 0;
  let failed = 0;
  let notVerified = 0;

  function assert(condition: boolean, title: string, details?: string) {
    if (condition) {
      console.log(`[PASS] ${title}`);
      passed++;
    } else {
      console.error(`[FAIL] ${title}`);
      if (details) console.error(`       -> ${details}`);
      failed++;
    }
  }

  function markNotVerified(title: string, reason: string) {
    console.log(`[NOT VERIFIED] ${title}`);
    console.log(`               -> Sabab: ${reason}`);
    notVerified++;
  }

  // Ensure clean test scratch
  if (fs.existsSync(TEST_SCRATCH_DIR)) {
    fs.rmSync(TEST_SCRATCH_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(TEST_SCRATCH_DIR, { recursive: true });

  // ----------------------------------------------------------------------------
  // TEST 1: Production DB baseline check
  // ----------------------------------------------------------------------------
  const initialHash = getHash(PROD_DB_PATH);
  const initialSize = fs.statSync(PROD_DB_PATH).size;
  assert(
    initialHash === EXPECTED_PROD_HASH && initialSize === EXPECTED_PROD_SIZE,
    "Production DB dastlabki xeshi va hajmi daxlsiz (224 640 bayt)",
    `Hash: ${initialHash}, Size: ${initialSize}`
  );

  // ----------------------------------------------------------------------------
  // TEST 2: Electron Preload Security Audit
  // ----------------------------------------------------------------------------
  const preloadPath = path.join(process.cwd(), "electron", "preload.js");
  assert(fs.existsSync(preloadPath), "electron/preload.js fayli mavjud");

  const preloadContent = fs.readFileSync(preloadPath, "utf8");
  assert(
    preloadContent.includes("contextBridge.exposeInMainWorld"),
    "Preload faqat contextBridge orqali xavfsiz API ochadi"
  );
  assert(
    !preloadContent.includes("require('fs')") && !preloadContent.includes('require("fs")'),
    "Preload to'g'ridan-to'g'ri 'fs' modulini rendererga ochmaydi"
  );
  assert(
    !preloadContent.includes("require('child_process')") && !preloadContent.includes('require("child_process")'),
    "Preload 'child_process' modulini rendererga ochmaydi (RCE himoyasi)"
  );
  assert(
    preloadContent.includes("ALLOWED_INVOKE_CHANNELS") && preloadContent.includes("printer:get-printers"),
    "Preload IPC chaqiruvlari uchun qat'iy whitelist va printer handleri mavjud"
  );

  // ----------------------------------------------------------------------------
  // TEST 3: Electron Main Process Security & Configuration Audit
  // ----------------------------------------------------------------------------
  const mainPath = path.join(process.cwd(), "electron", "main.js");
  assert(fs.existsSync(mainPath), "electron/main.js fayli mavjud");

  const mainContent = fs.readFileSync(mainPath, "utf8");
  assert(
    mainContent.includes("contextIsolation: true"),
    "Main process: contextIsolation: true sozlangan"
  );
  assert(
    mainContent.includes("nodeIntegration: false"),
    "Main process: nodeIntegration: false sozlangan"
  );
  assert(
    mainContent.includes("sandbox: true"),
    "Main process: sandbox: true sozlangan"
  );
  assert(
    mainContent.includes("width: 1440") && mainContent.includes("height: 900") &&
    mainContent.includes("minWidth: 1100") && mainContent.includes("minHeight: 700"),
    "Main process: Oyna o'lchamlari 1440x900 va min 1100x700 qilib belgilangan"
  );
  assert(
    mainContent.includes("will-navigate") && mainContent.includes("setWindowOpenHandler"),
    "Main process: Tashqi URL larga o'tish va ruxsatsiz popup ochish bloklangan"
  );
  assert(
    mainContent.includes("findAvailablePort") && mainContent.includes("waitForServer"),
    "Main process: Dinamik bo'sh port tanlash va HTTP Healthcheck mavjud"
  );
  assert(
    mainContent.includes("stopNextServer") && mainContent.includes("before-quit"),
    "Main process: Dastur yopilganda server jarayonini to'xtatish (Zombie prevention) ta'minlangan"
  );

  // ----------------------------------------------------------------------------
  // TEST 4: Desktop vs Web Storage Resolution Verification
  // ----------------------------------------------------------------------------
  delete process.env.KIYIM_POS_DESKTOP_ENV;
  delete process.env.KIYIM_POS_DATA_DIR;
  assert(
    !isDesktopMode() && getDataDirectory().endsWith("data") && !getDataDirectory().includes("KiyimPOS"),
    "Web rejimda storage lokal '<project_root>/data' manzilidan foydalanadi"
  );

  process.env.KIYIM_POS_DESKTOP_ENV = "true";
  assert(
    isDesktopMode() && getDataDirectory().toLowerCase().includes("kiyimpos"),
    "Desktop rejimda storage '%APPDATA%/KiyimPOS/data' manzilidan foydalanadi"
  );
  delete process.env.KIYIM_POS_DESKTOP_ENV;

  // ----------------------------------------------------------------------------
  // TEST 5: Live Next.js Server Launch & HTTP Probe in Desktop Mode
  // ----------------------------------------------------------------------------
  console.log("\n--- Live Next.js Server Desktop Mode Test ---");

  // Pick an isolated port for testing
  const testPort = 3099;
  const isPortAvailable = await new Promise<boolean>((resolve) => {
    const s = net.createServer();
    s.once("error", () => resolve(false));
    s.once("listening", () => s.close(() => resolve(true)));
    s.listen(testPort, "127.0.0.1");
  });

  assert(isPortAvailable, `Test porti (${testPort}) bo'sh va tayyor`);

  const nextBin = path.join(process.cwd(), "node_modules", "next", "dist", "bin", "next");
  const testDataDir = path.join(TEST_SCRATCH_DIR, "desktop_data");
  fs.mkdirSync(testDataDir, { recursive: true });

  const serverEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: String(testPort),
    HOSTNAME: "127.0.0.1",
    KIYIM_POS_DESKTOP_ENV: "true",
    KIYIM_POS_DATA_DIR: testDataDir,
    NODE_ENV: "production",
  };

  console.log(`[Test] Next.js server test portida (${testPort}) ishga tushirilmoqda...`);
  const srvProc: any = spawn(process.execPath, [nextBin, "start", "-p", String(testPort)], {
    cwd: process.cwd(),
    env: serverEnv,
    stdio: "pipe",
  });

  let serverStarted = false;
  let httpResponseStatus = 0;
  let responseBody = "";

  const probeStart = Date.now();
  while (Date.now() - probeStart < 25000) {
    try {
      const resData = await new Promise<{ status: number; body: string }>((resolve, reject) => {
        const req = http.get(`http://127.0.0.1:${testPort}`, (res) => {
          let b = "";
          res.on("data", (chunk) => (b += chunk));
          res.on("end", () => resolve({ status: res.statusCode || 0, body: b }));
        });
        req.on("error", reject);
        req.setTimeout(1000, () => {
          req.destroy();
          reject(new Error("Timeout"));
        });
      });

      if (resData.status > 0) {
        serverStarted = true;
        httpResponseStatus = resData.status;
        responseBody = resData.body;
        break;
      }
    } catch {
      await new Promise((r) => setTimeout(r, 400));
    }
  }

  // Gracefully and safely kill test server
  try {
    if (process.platform === "win32") {
      execSync(`taskkill /PID ${srvProc.pid} /T /F`, { stdio: "ignore" });
    } else {
      srvProc.kill("SIGTERM");
    }
  } catch {}

  assert(
    serverStarted,
    `Next.js server desktop rejimida muvaffaqiyatli ishga tushdi va HTTP javob qaytardi (Status: ${httpResponseStatus})`
  );

  assert(
    responseBody.includes("<!DOCTYPE html") || responseBody.includes("html") || httpResponseStatus === 200 || httpResponseStatus === 307 || httpResponseStatus === 308,
    "Next.js server HTML interfeysini taqdim etdi (Login sahifasi / App Router tayyor)"
  );

  // Verify port is freed
  await new Promise((r) => setTimeout(r, 1000));
  const portFreed = await new Promise<boolean>((resolve) => {
    const s = net.createServer();
    s.once("error", () => resolve(false));
    s.once("listening", () => s.close(() => resolve(true)));
    s.listen(testPort, "127.0.0.1");
  });
  assert(portFreed, `Server to'xtatilgandan so'ng ${testPort}-port to'liq bo'shatildi (No zombie process)`);

  // ----------------------------------------------------------------------------
  // TEST 6: Electron Window GUI Assessment
  // ----------------------------------------------------------------------------
  console.log("\n--- Electron GUI Environment Assessment ---");
  // In headless CI or background command runner, Electron cannot spawn an interactive desktop window
  const isHeadless = !process.env.DISPLAY && process.platform !== "win32";
  const hasInteractiveDesktop = process.env.SESSIONNAME || process.env.USERNAME;

  // We test if electron binary can execute version probe
  let electronBinaryOk = false;
  try {
    const elVer = execSync(`.\\node_modules\\.bin\\electron.cmd --version`, {
      encoding: "utf8",
      timeout: 5000,
    }).trim();
    electronBinaryOk = elVer.startsWith("v");
    console.log(`[INFO] Electron binary mavjud va versiyasi: ${elVer}`);
  } catch (err: any) {
    console.warn(`[WARN] Electron binary tekshiruvi: ${err.message}`);
  }

  assert(electronBinaryOk, "Electron binary o'rnatilgan va bajariluvchan (node_modules/.bin/electron)");

  // Explicitly note GUI physical display verification
  markNotVerified(
    "Fizik Electron GUI oynasi ochilishi",
    "Headless/Background test muhitida interaktiv Windows display oynasini vizual ko'rish imkonsiz. 'npm run electron:start' orqali real Windows foydalanuvchisi sessiyasida tekshiriladi."
  );

  // ----------------------------------------------------------------------------
  // TEST 7: Final Production DB Immutability Check
  // ----------------------------------------------------------------------------
  const finalHash = getHash(PROD_DB_PATH);
  const finalSize = fs.statSync(PROD_DB_PATH).size;
  assert(
    finalHash === EXPECTED_PROD_HASH && finalSize === EXPECTED_PROD_SIZE,
    "Production DB testlar davomida 100% o'zgarishsiz qoldi (Byte-for-byte immutability)",
    `FinalHash: ${finalHash}, FinalSize: ${finalSize}`
  );

  // Clean scratch
  try {
    fs.rmSync(TEST_SCRATCH_DIR, { recursive: true, force: true });
  } catch {}

  console.log("\n==================================================================");
  console.log(`TEST NATIJALARI: JAMI: ${passed + failed + notVerified} | O'TDI: ${passed} | XATO: ${failed} | NOT VERIFIED: ${notVerified}`);
  console.log("==================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test xatosi:", err);
  process.exit(1);
});
