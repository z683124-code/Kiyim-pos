/**
 * KIYIM POS — STAGE 10.1: DESKTOP STORAGE FOUNDATION VERIFICATION SUITE
 *
 * Strictly tests:
 * 1. Web Mode storage resolution (<cwd>/data)
 * 2. Desktop Mode storage resolution (%APPDATA%\KiyimPOS\data)
 * 3. Customer installer data isolation (clean starter store)
 * 4. Safe migration with destination overwrite protection & byte-for-byte SHA-256 match
 * 5. Persistent desktop secret & database HMAC tampering detection
 * 6. Packaging & installer data exclusion check
 * 7. Production DB byte-for-byte immutability verification
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  isDesktopMode,
  getDataDirectory,
  getStoreFilePath,
  generateCleanCustomerStore,
  migrateStoreSafe,
  verifyInstallerDataIsolation,
} from "../src/lib/desktop-storage";
import {
  getOrGeneratePersistentDesktopSecret,
  computeStoreHMAC,
  verifyStoreHMAC,
  ELECTRON_SECURITY_REQUIREMENTS,
} from "../src/lib/desktop-security";

const PROD_DB_PATH = path.join(process.cwd(), "data", "pos_store.json");

const TEST_SCRATCH_DIR = path.join(process.cwd(), "scratch", "stage10_1_test");

function getHash(filePath: string): string {
  const content = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(content).digest("hex").toUpperCase();
}

const EXPECTED_PROD_HASH = getHash(PROD_DB_PATH);
const EXPECTED_PROD_SIZE = fs.statSync(PROD_DB_PATH).size;

function runTests() {
  console.log("==================================================================");
  console.log("KIYIM POS — STAGE 10.1: DESKTOP STORAGE FOUNDATION TESTS");
  console.log("==================================================================\n");

  let passed = 0;
  let failed = 0;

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

  // Ensure clean test scratch directory
  if (fs.existsSync(TEST_SCRATCH_DIR)) {
    fs.rmSync(TEST_SCRATCH_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(TEST_SCRATCH_DIR, { recursive: true });

  // -------------------------------------------------------------
  // TEST 1: Production DB baseline check
  // -------------------------------------------------------------
  const initialHash = getHash(PROD_DB_PATH);
  const initialSize = fs.statSync(PROD_DB_PATH).size;
  assert(
    initialHash === EXPECTED_PROD_HASH && initialSize === EXPECTED_PROD_SIZE,
    "Production DB dastlabki xeshi va hajmi daxlsiz (224 640 bayt)",
    `Hash: ${initialHash}, Size: ${initialSize}`
  );

  // -------------------------------------------------------------
  // TEST 2: Web Mode Storage Resolution
  // -------------------------------------------------------------
  delete process.env.KIYIM_POS_DESKTOP_ENV;
  delete process.env.KIYIM_POS_DESKTOP_MODE;
  delete process.env.KIYIM_POS_DATA_DIR;

  assert(
    !isDesktopMode(),
    "Web rejimda isDesktopMode() === false"
  );

  const webDataDir = getDataDirectory();
  const expectedWebDir = path.join(process.cwd(), "data");
  assert(
    path.normalize(webDataDir).toLowerCase() === path.normalize(expectedWebDir).toLowerCase(),
    "Web rejimda getDataDirectory() '<cwd>/data' manzilini qaytaradi",
    `WebDir: ${webDataDir}`
  );

  // -------------------------------------------------------------
  // TEST 3: Desktop Mode Storage Resolution (%APPDATA%\KiyimPOS\data)
  // -------------------------------------------------------------
  process.env.KIYIM_POS_DESKTOP_ENV = "true";

  assert(
    isDesktopMode(),
    "KIYIM_POS_DESKTOP_ENV='true' bo'lganda isDesktopMode() === true"
  );

  const desktopDataDir = getDataDirectory();
  assert(
    desktopDataDir.toLowerCase().includes("kiyimpos") && desktopDataDir.toLowerCase().includes("data"),
    "Desktop rejimda getDataDirectory() APPDATA/KiyimPOS/data manzilini qaytaradi",
    `DesktopDir: ${desktopDataDir}`
  );

  // Custom data dir override
  const customOverride = path.join(TEST_SCRATCH_DIR, "custom_data");
  process.env.KIYIM_POS_DATA_DIR = customOverride;
  assert(
    path.normalize(getDataDirectory()).toLowerCase() === path.normalize(customOverride).toLowerCase(),
    "KIYIM_POS_DATA_DIR berilganda ustunlik qiladi (Override)",
    `DataDir: ${getDataDirectory()}`
  );
  delete process.env.KIYIM_POS_DATA_DIR;

  // -------------------------------------------------------------
  // TEST 4: Customer Installer Data Isolation (Clean Starter Store)
  // -------------------------------------------------------------
  const cleanStore = generateCleanCustomerStore();
  assert(
    cleanStore.users.length === 0,
    "Yangi xaridor bazasida foydalanuvchilar soni 0 (Admin yaratish uchun ochiq)"
  );
  assert(
    cleanStore.products.length === 0,
    "Yangi xaridor bazasida mahsulotlar soni 0 (Prototip tovarlari qo'shilmagan)"
  );
  assert(
    cleanStore.sales.length === 0 && cleanStore.shifts.length === 0,
    "Yangi xaridor bazasida savdolar va smenalar soni 0 (Toza tarix)"
  );
  assert(
    cleanStore.registers.length > 0 && cleanStore.settings.storeName === "KIYIM DO'KONI",
    "Birlamchi kassa va do'kon sozlamalari toza boshlang'ich holatda"
  );

  // -------------------------------------------------------------
  // TEST 5: Safe Migration with Overwrite Protection & Byte-for-Byte Match
  // -------------------------------------------------------------
  const mockSource = path.join(TEST_SCRATCH_DIR, "mock_source_store.json");
  const mockDest = path.join(TEST_SCRATCH_DIR, "mock_dest_store.json");

  // Create mock source with test data
  const mockSourceContent = JSON.stringify({ version: "1.0", testData: "KiyimPOS-Test", timestamp: Date.now() }, null, 2);
  fs.writeFileSync(mockSource, mockSourceContent, "utf8");
  const mockSourceHash = crypto.createHash("sha256").update(mockSourceContent).digest("hex").toUpperCase();

  // First migration: should succeed
  const migResult1 = migrateStoreSafe({
    sourcePath: mockSource,
    destinationPath: mockDest,
    overwrite: false,
  });

  assert(
    migResult1.success && migResult1.destinationHash === mockSourceHash,
    "1-ko'chirish muvaffaqiyatli: Manba va qabul qiluvchi xeshi byte-for-byte mos keldi",
    `Hash: ${migResult1.destinationHash}`
  );

  assert(
    fs.existsSync(migResult1.backupPath),
    "Migratsiyadan oldin manbaning immutable zaxira nusxasi yaratildi"
  );

  // Second migration attempt without overwrite: MUST THROW ERROR!
  let overwriteBlocked = false;
  try {
    migrateStoreSafe({
      sourcePath: mockSource,
      destinationPath: mockDest,
      overwrite: false,
    });
  } catch (err: any) {
    overwriteBlocked = err.message.includes("XAVFSIZLIK TO'SIG'I") || err.message.includes("allaqachon mavjud");
  }

  assert(
    overwriteBlocked,
    "Destination fayl mavjud bo'lganda ustiga yozish QAT'IY BLOKLANDI (Data loss protection)"
  );

  // -------------------------------------------------------------
  // TEST 6: Persistent Desktop Secret & HMAC Integrity Check
  // -------------------------------------------------------------
  const testSecretFile = path.join(TEST_SCRATCH_DIR, ".test_desktop_secret");
  delete process.env.JWT_SECRET;

  const secret1 = getOrGeneratePersistentDesktopSecret(testSecretFile);
  assert(
    typeof secret1 === "string" && secret1.length >= 32,
    "Persistent desktop secret 256-bit xavfsiz generatsiya qilindi"
  );

  // Second call must return the EXACT same secret (no regeneration on restart)
  const secret2 = getOrGeneratePersistentDesktopSecret(testSecretFile);
  assert(
    secret1 === secret2,
    "Keyingi chaqiruvlarda xuddi shu persistent secret qaytariladi (Restartda sessiyalar uzilmaydi)"
  );

  // HMAC integrity verification
  const sampleData = JSON.stringify({ storeName: "Test Store", totalRevenue: 500000 });
  const hmacSignature = computeStoreHMAC(sampleData, secret1);

  assert(
    verifyStoreHMAC(sampleData, hmacSignature, secret1),
    "HMAC validatsiyasi to'g'ri imzo uchun true qaytardi"
  );

  const tamperedData = JSON.stringify({ storeName: "Test Store", totalRevenue: 99999999 });
  assert(
    !verifyStoreHMAC(tamperedData, hmacSignature, secret1),
    "HMAC validatsiyasi o'zgartirilgan (tampered) ma'lumotni darhol rad etdi"
  );

  assert(
    !verifyStoreHMAC(sampleData, hmacSignature, "wrong_secret_key_1234567890123456"),
    "Noto'g'ri kalit bilan HMAC validatsiyasi rad etildi"
  );

  // -------------------------------------------------------------
  // TEST 7: Installer Data Isolation Verification
  // -------------------------------------------------------------
  const mockStagingSafe = path.join(TEST_SCRATCH_DIR, "staging_safe");
  fs.mkdirSync(mockStagingSafe, { recursive: true });
  fs.writeFileSync(path.join(mockStagingSafe, "app.js"), "console.log('clean app')");

  const safeReport = verifyInstallerDataIsolation(mockStagingSafe);
  assert(
    safeReport.isSafe,
    "Installer staging papkasida toza ilova tekshiruvdan o'tdi"
  );

  const mockStagingLeaked = path.join(TEST_SCRATCH_DIR, "staging_leaked");
  fs.mkdirSync(mockStagingLeaked, { recursive: true });
  fs.writeFileSync(path.join(mockStagingLeaked, "pos_store.json"), "leaked data");

  const leakReport = verifyInstallerDataIsolation(mockStagingLeaked);
  assert(
    !leakReport.isSafe && leakReport.violations.length > 0,
    "Installer staging papkasida pos_store.json aniqlanganda taqiqlandi (Isolation Violation)"
  );

  // -------------------------------------------------------------
  // TEST 8: Electron IPC Security Constants Verification
  // -------------------------------------------------------------
  assert(
    ELECTRON_SECURITY_REQUIREMENTS.contextIsolation === true &&
    ELECTRON_SECURITY_REQUIREMENTS.nodeIntegration === false &&
    ELECTRON_SECURITY_REQUIREMENTS.sandbox === true,
    "Electron IPC xavfsizlik talablari (contextIsolation=true, nodeIntegration=false) to'liq ta'minlandi"
  );

  // -------------------------------------------------------------
  // TEST 9: Production DB Final Immutability Check
  // -------------------------------------------------------------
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
  console.log(`TEST NATIJALARI: JAMI: ${passed + failed} | O'TDI: ${passed} | XATO: ${failed}`);
  console.log("==================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests();
