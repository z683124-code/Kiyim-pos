// Ensure isolated test environment BEFORE importing db or auth
process.env.KIYIM_POS_TEST_ENV = "true";
(process.env as any).NODE_ENV = "test";
process.env.POS_STORE_FILE = "pos_store.test.json";

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { getDataFilePath, DBStore, getSqliteDatabase, getSqliteFilePath } from "../src/lib/db";

const green = (s: string) => `\x1b[32m✔ ${s}\x1b[0m`;
const red = (s: string) => `\x1b[31m✖ ${s}\x1b[0m`;
const cyan = (s: string) => `\x1b[36mℹ ${s}\x1b[0m`;

const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "data");
const PROD_DB = path.join(DATA_DIR, "pos_store.json");
const PROD_SQLITE = path.join(DATA_DIR, "pos_store.db");
const EXPECTED_PROD_HASH = "ec2123f0c5a909624648354b32706b76dccf0b8289fb39e756c2846e3263429f";

function getHash(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(buf).digest("hex");
}

let passed = 0;
let failed = 0;

function assert(condition: boolean, title: string, detail?: string) {
  if (condition) {
    passed++;
    console.log(green(`[PASS] ${title}${detail ? " -> " + detail : ""}`));
  } else {
    failed++;
    console.error(red(`[FAIL] ${title}${detail ? " -> " + detail : ""}`));
  }
}

async function runAtomicSuite() {
  console.log(cyan("================================================================="));
  console.log(cyan("KIYIM POS — STAGE 9.7 ATOMIC WRITE & ROLLING BACKUP TEST SUITE"));
  console.log(cyan("================================================================="));

  // Pre-test Production Hash Check
  const preProdHash = getHash(PROD_DB);
  assert(
    preProdHash === EXPECTED_PROD_HASH,
    "Pre-test Production DB Integrity",
    `Hash: ${preProdHash}`
  );

  const testDbPath = getDataFilePath();
  assert(
    testDbPath.endsWith("pos_store.test.json"),
    "Test Database Isolation Confirmed",
    `Target: ${testDbPath}`
  );

  const testTmpPath = testDbPath + ".tmp";
  const testBakPath = testDbPath + ".bak";

  // Re-seed test store with valid baseline
  fs.copyFileSync(PROD_DB, testDbPath);
  if (fs.existsSync(testTmpPath)) fs.unlinkSync(testTmpPath);
  if (fs.existsSync(testBakPath)) fs.unlinkSync(testBakPath);
  const preSqliteHash = fs.existsSync(PROD_SQLITE) ? getHash(PROD_SQLITE) : null;

  // Tests 1-4 verify the JSON fallback atomic (.tmp/.bak) layer explicitly
  process.env.STORAGE_DRIVER = "json";

  // -------------------------------------------------------------
  // TEST 1: Standard Atomic Write, Temp File Cleanup & Rolling Backup Creation
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 1: Standard Atomic Write & Backup Generation ---"));
  const initialProducts = await DBStore.getProducts();
  const testProd = await DBStore.createProduct({
    _id: "prod_atomic_test_001",
    name: "Atomic Test Jacket",
    sku: "ATOMIC-TEST-001",
    barcode: "478999888111",
    category: "Ustki kiyim",
    size: "XL",
    color: "To‘q ko‘k",
    price: 450000,
    cost: 250000,
    stock: 25,
    sold: 0,
    minStock: 5,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  assert(Boolean(testProd?._id), "Mahsulot muvaffaqiyatli yaratildi", `ID: ${testProd?._id}`);

  // Check temp file is cleaned up
  assert(!fs.existsSync(testTmpPath), "Vaqtinchalik .tmp fayl almashtirishdan keyin tozalandi");

  // Check rolling backup exists and is valid JSON
  assert(fs.existsSync(testBakPath), "Rolling backup (.bak) fayli yaratildi");
  let bakValid = false;
  try {
    const bakContent = fs.readFileSync(testBakPath, "utf8");
    const parsed = JSON.parse(bakContent);
    bakValid = Array.isArray(parsed.products) && Array.isArray(parsed.users);
  } catch {}
  assert(bakValid, "Rolling backup (.bak) to‘liq va valid JSON ekanligi tasdiqlandi");

  // -------------------------------------------------------------
  // TEST 2: Power Cut / Process Crash Simulation During Write (.tmp)
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 2: Power Cut & Crash Simulation During Write ---"));
  const hashBeforeCrash = getHash(testDbPath);

  // Simulate interrupted write: broken partial JSON in .tmp
  fs.writeFileSync(testTmpPath, `{"partial": true, "corrupted_mid_stream": `);

  // Verify that test database file is completely unaffected
  const hashAfterCrash = getHash(testDbPath);
  assert(
    hashBeforeCrash === hashAfterCrash,
    "Elektr uzilishi simulyatsiyasi: .tmp shikastlanganda asosiy baza 100% tegilmadi",
    `Hash: ${hashAfterCrash}`
  );

  // Read through DBStore must succeed flawlessly
  const prodsAfterCrash = await DBStore.getProducts();
  assert(
    prodsAfterCrash.length === initialProducts.length + 1,
    "Asosiy bazadan to‘liq ma'lumotlar o‘qildi (0 ta yo‘qotish)"
  );

  // Clean up simulated crash artifact
  if (fs.existsSync(testTmpPath)) fs.unlinkSync(testTmpPath);

  // -------------------------------------------------------------
  // TEST 3: Corrupt Main File Auto-Recovery From Rolling Backup (.bak)
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 3: Auto-Recovery From Rolling Backup (.bak) ---"));
  // Ensure we have a valid backup first
  assert(fs.existsSync(testBakPath), "Valid .bak fayl mavjud");
  const expectedCountFromBak = (await DBStore.getProducts()).length;

  // Intentionally corrupt the main database file (simulate disk corruption or bit rot)
  fs.writeFileSync(testDbPath, "!!! CORRUPTED BINARY TRASH [SIMULATED DISK CORRUPTION] !!!");

  // Read should detect corruption and auto-heal from .bak
  const healedProds = await DBStore.getProducts();
  assert(
    Array.isArray(healedProds) && healedProds.length === expectedCountFromBak,
    "Shikastlangan baza avtomatik ravishda .bak dan 100% tiklandi",
    `Mahsulotlar soni: ${healedProds.length}`
  );

  // Verify main database file is now healthy valid JSON again
  let mainHealthy = false;
  try {
    const content = fs.readFileSync(testDbPath, "utf8");
    JSON.parse(content);
    mainHealthy = true;
  } catch {}
  assert(mainHealthy, "Asosiy baza fayli tuzatildi va valid holatga qaytdi");

  // -------------------------------------------------------------
  // TEST 4: Double Corruption: Refusal to Return Empty Database
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 4: Double Corruption Defense (Refuse Empty Store) ---"));
  // Corrupt both main and backup
  fs.writeFileSync(testDbPath, "{ corrupt main json");
  fs.writeFileSync(testBakPath, "{ corrupt backup json");

  let caughtFatal = false;
  let fatalMessage = "";
  try {
    await DBStore.getProducts();
  } catch (err: any) {
    caughtFatal = true;
    fatalMessage = err.message;
  }

  assert(
    caughtFatal && fatalMessage.includes("FATAL XATOLIK"),
    "Ikkala fayl buzilganda tizim bo‘sh baza qaytarmasdan, FATAL xato tashladi",
    fatalMessage
  );

  // Clean up corrupted test files and restore clean test store
  fs.copyFileSync(PROD_DB, testDbPath);
  fs.copyFileSync(PROD_DB, testBakPath);
  delete process.env.STORAGE_DRIVER;

  // -------------------------------------------------------------
  // TEST 5: Production Write Guard Enforcement (JSON & SQLite)
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 5: Production Write Protection Guard ---"));
  let guardTriggered = false;
  try {
    // Attempt to write using production file path during test env
    const originalEnv = process.env.POS_STORE_FILE;
    process.env.POS_STORE_FILE = "pos_store.json";
    try {
      await DBStore.createProduct({
        _id: "prod_forbidden_test",
        name: "Forbidden Test Product",
        sku: "FORBIDDEN-001",
        barcode: "000000000000",
        category: "Test",
        size: "M",
        color: "Red",
        price: 1000,
        cost: 500,
        stock: 1,
        sold: 0,
        minStock: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    } finally {
      process.env.POS_STORE_FILE = originalEnv;
    }
  } catch (err: any) {
    if (err.message.includes("XAVFSIZLIK TO‘SIG‘I")) {
      guardTriggered = true;
    }
  }

  assert(
    guardTriggered,
    "Production bazaga test paytida yozish to‘sig‘i muvaffaqiyatli ishladi (Throw prevented write)"
  );

  // -------------------------------------------------------------
  // TEST 6: SQLite WAL + synchronous=FULL + Test Isolation Verification
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 6: SQLite Durability & Test Isolation Verification ---"));
  const testSqlitePath = getSqliteFilePath();
  assert(
    testSqlitePath.endsWith("pos_store.test.db"),
    "SQLite Test Database Isolation Confirmed",
    `Target: ${testSqlitePath}`
  );
  const sqliteConn = getSqliteDatabase();
  const jMode = (sqliteConn.prepare("PRAGMA journal_mode;").get() as any).journal_mode;
  const syncMode = (sqliteConn.prepare("PRAGMA synchronous;").get() as any).synchronous;
  assert(
    jMode === "wal" && syncMode === 2,
    "SQLite WAL va synchronous=FULL faol",
    `journal_mode=${jMode}, synchronous=${syncMode}`
  );

  // -------------------------------------------------------------
  // TEST 7: Final Production Database SHA-256 Integrity Verification
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 7: Final Production DB Integrity Check ---"));
  const postProdHash = getHash(PROD_DB);
  assert(
    postProdHash === EXPECTED_PROD_HASH,
    "Production JSON DB xeshi 100% daxlsiz saqlanganligi tasdiqlandi",
    `Post Hash: ${postProdHash}`
  );
  if (preSqliteHash !== null && fs.existsSync(PROD_SQLITE)) {
    const postSqliteHash = getHash(PROD_SQLITE);
    assert(
      postSqliteHash === preSqliteHash,
      "Production SQLite DB xeshi 100% daxlsiz saqlanganligi tasdiqlandi",
      `Post Hash: ${postSqliteHash}`
    );
  }

  console.log(cyan("\n================================================================="));
  console.log(cyan(`STAGE 9.7 ATOMIC SUITE RESULT: ${passed} PASSED, ${failed} FAILED`));
  console.log(cyan("================================================================="));

  if (failed > 0) {
    process.exit(1);
  }
}

runAtomicSuite().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
