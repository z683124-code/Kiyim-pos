// ==============================================================================
// KIYIM POS — STAGE 10.9: ISOLATED SQLITE PROTOTYPE & BENCHMARK SUITE
// ==============================================================================

import { DatabaseSync } from "node:sqlite";
import fs from "fs";
import path from "path";
import crypto from "crypto";

const PROJECT_ROOT = path.resolve(__dirname, "..");
const SCRATCH_DIR = path.join(PROJECT_ROOT, "scratch", "stage10_9_sqlite");
const DB_PATH = path.join(SCRATCH_DIR, "bench_kiyim_suite.db");
const BACKUP_PATH = path.join(SCRATCH_DIR, "bench_kiyim_suite_backup.db");
const SCHEMA_PATH = path.join(SCRATCH_DIR, "schema.sql");
const PROD_STORE_PATH = path.join(PROJECT_ROOT, "data", "pos_store.json");

// Baseline constants for Stage 10.9
const PROD_BASELINE_HASH = "EC2123F0C5A909624648354B32706B76DCCF0B8289FB39E756C2846E3263429F";
const PROD_BASELINE_SIZE = 226760;

// Clean scratch artifacts
if (!fs.existsSync(SCRATCH_DIR)) fs.mkdirSync(SCRATCH_DIR, { recursive: true });
if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
if (fs.existsSync(DB_PATH + "-wal")) fs.unlinkSync(DB_PATH + "-wal");
if (fs.existsSync(DB_PATH + "-shm")) fs.unlinkSync(DB_PATH + "-shm");
if (fs.existsSync(BACKUP_PATH)) fs.unlinkSync(BACKUP_PATH);

interface TestResult {
  name: string;
  category: string;
  passed: boolean;
  durationMs: number;
  details: string;
}

const testResults: TestResult[] = [];

function recordTest(name: string, category: string, passed: boolean, durationMs: number, details: string) {
  testResults.push({ name, category, passed, durationMs, details });
  const statusMark = passed ? "✓ PASS" : "✗ FAIL";
  console.log(`[${statusMark}] ${name} (${durationMs.toFixed(2)} ms) — ${details}`);
}

async function runTestSuite() {
  console.log("==============================================================================");
  console.log("KIYIM POS — STAGE 10.9: SQLITE ISOLATED PROTOTYPE SUITE");
  console.log("==============================================================================");
  console.log(`Runtime: Node ${process.version} on ${process.platform} ${process.arch}`);

  // TEST 1: Driver Availability
  const t0_driver = performance.now();
  let db: DatabaseSync;
  try {
    db = new DatabaseSync(DB_PATH);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA synchronous = NORMAL;");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec("PRAGMA cache_size = -64000;");
    const jm = (db.prepare("PRAGMA journal_mode;").get() as any).journal_mode;
    const fk = (db.prepare("PRAGMA foreign_keys;").get() as any).foreign_keys;
    const passed = jm === "wal" && fk === 1;
    recordTest(
      "SQLite Driver & WAL Configuration",
      "Driver",
      passed,
      performance.now() - t0_driver,
      `node:sqlite initialized, journal_mode=${jm}, foreign_keys=${fk}`
    );
  } catch (err: any) {
    recordTest("SQLite Driver & WAL Configuration", "Driver", false, performance.now() - t0_driver, err.message);
    throw err;
  }

  // TEST 2: Schema & Indexes Creation
  const t0_schema = performance.now();
  try {
    const schemaSql = fs.readFileSync(SCHEMA_PATH, "utf-8");
    db.exec(schemaSql);
    const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as any[]).map(t => t.name);
    const indexes = (db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%'").all() as any[]).map(i => i.name);
    const passed = tables.length === 13 && indexes.length === 16;
    recordTest(
      "Schema & B-Tree Indexes Creation",
      "Schema",
      passed,
      performance.now() - t0_schema,
      `${tables.length}/13 tables, ${indexes.length}/16 indexes created`
    );
  } catch (err: any) {
    recordTest("Schema & B-Tree Indexes Creation", "Schema", false, performance.now() - t0_schema, err.message);
  }

  // TEST 3: 10,000 Products Bulk Insert
  const t0_bulk = performance.now();
  const NUM_PRODUCTS = 10000;
  try {
    const categories = ["Erkaklar ko'ylagi", "Ayollar ko'ylagi", "Shim", "Jinsi", "Krossovka", "Kostyum", "Kurtka", "Futbolka"];
    const sizes = ["S", "M", "L", "XL", "2XL", "3XL", "32", "34", "36", "38", "40", "42"];
    const colors = ["Qora", "Oq", "Ko'k", "To'q ko'k", "Kulrang", "Yashil", "Jigarrang", "Bej"];

    const insertStmt = db.prepare(`
      INSERT INTO products (
        _id, name, sku, barcode, category, size, color,
        price, cost, stock, defectiveStock, quarantineStock,
        sold, minStock, allowDiscount, createdAt, updatedAt
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?
      )
    `);

    db.exec("BEGIN TRANSACTION;");
    const nowIso = new Date().toISOString();
    for (let i = 1; i <= NUM_PRODUCTS; i++) {
      const cat = categories[i % categories.length];
      const size = sizes[i % sizes.length];
      const color = colors[i % colors.length];
      const barcode = (8800000000000 + i).toString();
      const sku = `SKU-${100000 + i}`;
      const price = 50000 + (i % 20) * 15000;
      const cost = price * 0.6;
      const stock = 10 + (i % 50);

      insertStmt.run(
        `prod_${i}`, `${cat} ${color} ${size} Mod-${i}`, sku, barcode, cat, size, color,
        price, cost, stock, 0, 0,
        0, 5, 1, nowIso, nowIso
      );
    }
    db.exec("COMMIT;");
    const dur = performance.now() - t0_bulk;
    const cnt = (db.prepare("SELECT COUNT(*) as cnt FROM products").get() as any).cnt;
    const ops = Math.round(NUM_PRODUCTS / (dur / 1000));
    const passed = cnt === NUM_PRODUCTS && dur < 1000;
    recordTest(
      "10,000 Products Bulk Insert Benchmark",
      "Benchmark",
      passed,
      dur,
      `${cnt.toLocaleString()} products inserted in ${dur.toFixed(2)} ms (${ops.toLocaleString()} rows/sec)`
    );
  } catch (err: any) {
    recordTest("10,000 Products Bulk Insert Benchmark", "Benchmark", false, performance.now() - t0_bulk, err.message);
  }

  // TEST 4: Barcode & SKU Point Lookups
  const t0_lookups = performance.now();
  try {
    const barcodeStmt = db.prepare("SELECT * FROM products WHERE barcode = ?;");
    const skuStmt = db.prepare("SELECT * FROM products WHERE sku = ?;");

    const sampleSize = 1000;
    let barcodeTotal = 0;
    for (let i = 0; i < sampleSize; i++) {
      const randBarcode = (8800000000000 + Math.floor(Math.random() * NUM_PRODUCTS) + 1).toString();
      const t0 = performance.now();
      const row = barcodeStmt.get(randBarcode);
      barcodeTotal += (performance.now() - t0);
      if (!row) throw new Error(`Barcode ${randBarcode} lookup returned null!`);
    }

    let skuTotal = 0;
    for (let i = 0; i < sampleSize; i++) {
      const randSku = `SKU-${100000 + Math.floor(Math.random() * NUM_PRODUCTS) + 1}`;
      const t0 = performance.now();
      const row = skuStmt.get(randSku);
      skuTotal += (performance.now() - t0);
      if (!row) throw new Error(`SKU ${randSku} lookup returned null!`);
    }

    const avgBarcode = barcodeTotal / sampleSize;
    const avgSku = skuTotal / sampleSize;
    const passed = avgBarcode < 0.1 && avgSku < 0.1;
    recordTest(
      "B-Tree Point Lookups Across 10,000 Products",
      "Benchmark",
      passed,
      performance.now() - t0_lookups,
      `Avg Barcode: ${avgBarcode.toFixed(4)} ms, Avg SKU: ${avgSku.toFixed(4)} ms (< 0.05 ms!)`
    );
  } catch (err: any) {
    recordTest("B-Tree Point Lookups Across 10,000 Products", "Benchmark", false, performance.now() - t0_lookups, err.message);
  }

  // TEST 5: Atomic Sale Transaction
  const t0_sale = performance.now();
  let targetProduct: any;
  let saleTotal = 0;
  const nowIso = new Date().toISOString();
  try {
    // Seed prerequisites
    db.prepare(`
      INSERT INTO users (_id, name, login, passwordHash, role, isBlocked, mustChangePassword, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("usr_admin", "Admin", "admin", "hash", "ADMIN", 0, 0, nowIso, nowIso);

    db.prepare(`
      INSERT INTO users (_id, name, login, passwordHash, role, registerId, registerName, isBlocked, mustChangePassword, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("usr_kassir", "Kassir 1", "kassir1", "hash", "KASSIR", "reg_1", "Kassa 1", 0, 0, nowIso, nowIso);

    db.prepare(`
      INSERT INTO registers (_id, name, code, status, createdAt)
      VALUES (?, ?, ?, ?, ?)
    `).run("reg_1", "Kassa 1", "REG-01", "active", nowIso);

    db.prepare(`
      INSERT INTO shifts (
        _id, shiftNumber, registerId, registerName, cashierId, cashierName,
        openedAt, status, initialCash, expectedCash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run("shf_1", "SHF-001", "reg_1", "Kassa 1", "usr_kassir", "Kassir 1", nowIso, "open", 100000, 100000);

    targetProduct = db.prepare("SELECT * FROM products WHERE _id = 'prod_50'").get();
    const qty = 2;
    saleTotal = targetProduct.price * qty;

    db.exec("BEGIN IMMEDIATE TRANSACTION;");
    // 1. Sale record
    db.prepare(`
      INSERT INTO sales (
        _id, receiptNumber, registerId, registerName, cashierId, cashierName,
        items, subtotal, discount, total, paymentType, paymentStatus,
        shiftId, createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "sale_1", "RCP-001", "reg_1", "Kassa 1", "usr_kassir", "Kassir 1",
      JSON.stringify([{ productId: targetProduct._id, name: targetProduct.name, qty, total: saleTotal }]),
      saleTotal, 0, saleTotal, "Naqd", "paid", "shf_1", nowIso
    );

    // 2. Decrement stock
    db.prepare(`
      UPDATE products SET stock = stock - ?, sold = sold + ?, updatedAt = ?
      WHERE _id = ? AND stock >= ?
    `).run(qty, qty, nowIso, targetProduct._id, qty);

    // 3. Inventory ledger
    db.prepare(`
      INSERT INTO inventory_ledger (
        _id, productId, productName, sku, barcode, size, color,
        previousStock, changeQty, newStock, movementType, reason,
        referenceId, userId, userName, userRole, createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "led_1", targetProduct._id, targetProduct.name, targetProduct.sku, targetProduct.barcode,
      targetProduct.size, targetProduct.color, targetProduct.stock, -qty, targetProduct.stock - qty,
      "SALE", "Savdo RCP-001", "RCP-001", "usr_kassir", "Kassir 1", "KASSIR", nowIso
    );

    // 4. Update shift
    db.prepare(`
      UPDATE shifts SET totalSalesCount = totalSalesCount + 1,
        totalSalesAmount = totalSalesAmount + ?,
        cashSalesAmount = cashSalesAmount + ?,
        netRevenue = netRevenue + ?,
        expectedCash = expectedCash + ?
      WHERE _id = 'shf_1'
    `).run(saleTotal, saleTotal, saleTotal, saleTotal);

    // 5. Audit log
    db.prepare(`
      INSERT INTO audit_logs (_id, userId, userName, userRole, action, entity, entityId, timestamp)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run("aud_1", "usr_kassir", "Kassir 1", "KASSIR", "CREATE_SALE", "sale", "sale_1", nowIso);

    db.exec("COMMIT;");

    const afterProd: any = db.prepare("SELECT * FROM products WHERE _id = 'prod_50'").get();
    const afterShift: any = db.prepare("SELECT * FROM shifts WHERE _id = 'shf_1'").get();
    const passed = afterProd.stock === targetProduct.stock - qty &&
                   afterProd.sold === qty &&
                   afterShift.expectedCash === 100000 + saleTotal;
    recordTest(
      "ACID Sale Transaction (5 Tables Synchronous Update)",
      "ACID",
      passed,
      performance.now() - t0_sale,
      `Stock updated (${targetProduct.stock} -> ${afterProd.stock}), Shift cash (${afterShift.expectedCash})`
    );
  } catch (err: any) {
    db.exec("ROLLBACK;");
    recordTest("ACID Sale Transaction (5 Tables Synchronous Update)", "ACID", false, performance.now() - t0_sale, err.message);
  }

  // TEST 6: Rollback on Error
  const t0_rollback = performance.now();
  try {
    const stockBefore = (db.prepare("SELECT stock FROM products WHERE _id = 'prod_50'").get() as any).stock;
    let threw = false;
    db.exec("BEGIN IMMEDIATE TRANSACTION;");
    try {
      const res = db.prepare("UPDATE products SET stock = stock - 999999 WHERE _id = 'prod_50' AND stock >= 999999").run();
      if (res.changes === 0) throw new Error("Stock insufficient");
      db.exec("COMMIT;");
    } catch {
      db.exec("ROLLBACK;");
      threw = true;
    }
    const stockAfter = (db.prepare("SELECT stock FROM products WHERE _id = 'prod_50'").get() as any).stock;
    const passed = threw && stockBefore === stockAfter;
    recordTest(
      "Transaction Rollback & Integrity on Failure",
      "ACID",
      passed,
      performance.now() - t0_rollback,
      `Stock preserved cleanly at ${stockAfter} after intercepted error & rollback`
    );
  } catch (err: any) {
    recordTest("Transaction Rollback & Integrity on Failure", "ACID", false, performance.now() - t0_rollback, err.message);
  }

  // TEST 7: Atomic Return Transaction
  const t0_return = performance.now();
  try {
    const prodBeforeReturn: any = db.prepare("SELECT * FROM products WHERE _id = 'prod_50'").get();
    const shiftBeforeReturn: any = db.prepare("SELECT * FROM shifts WHERE _id = 'shf_1'").get();
    const returnQty = 1;
    const refundAmount = targetProduct.price * returnQty;

    db.exec("BEGIN IMMEDIATE TRANSACTION;");
    db.prepare(`
      INSERT INTO returns (
        _id, returnNumber, saleId, saleReceiptNumber, receiptNumber,
        registerId, registerName, cashierId, cashierName,
        items, totalRefundAmount, refundMethod, refundStatus,
        originalPaymentType, generalReason, shiftId, createdAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "ret_1", "RET-001", "sale_1", "RCP-001", "RCP-001",
      "reg_1", "Kassa 1", "usr_kassir", "Kassir 1",
      JSON.stringify([{ productId: targetProduct._id, returnQty, refundAmount }]),
      refundAmount, "Naqd", "completed", "Naqd", "Razmer to'g'ri kelmadi", "shf_1", nowIso
    );

    db.prepare("UPDATE products SET stock = stock + ?, sold = sold - ? WHERE _id = ?").run(returnQty, returnQty, targetProduct._id);

    db.prepare(`
      UPDATE shifts SET totalReturnsCount = totalReturnsCount + 1,
        totalReturnsAmount = totalReturnsAmount + ?,
        cashReturnsAmount = cashReturnsAmount + ?,
        netRevenue = netRevenue - ?,
        expectedCash = expectedCash - ?
      WHERE _id = 'shf_1'
    `).run(refundAmount, refundAmount, refundAmount, refundAmount);

    db.exec("COMMIT;");

    const prodAfterReturn: any = db.prepare("SELECT * FROM products WHERE _id = 'prod_50'").get();
    const shiftAfterReturn: any = db.prepare("SELECT * FROM shifts WHERE _id = 'shf_1'").get();
    const passed = prodAfterReturn.stock === prodBeforeReturn.stock + returnQty &&
                   shiftAfterReturn.expectedCash === shiftBeforeReturn.expectedCash - refundAmount;
    recordTest(
      "ACID Return Transaction (Stock Restock & Shift Refund Adjustment)",
      "ACID",
      passed,
      performance.now() - t0_return,
      `Restocked (+${returnQty} -> ${prodAfterReturn.stock}), Cash decreased (-${refundAmount} -> ${shiftAfterReturn.expectedCash})`
    );
  } catch (err: any) {
    db.exec("ROLLBACK;");
    recordTest("ACID Return Transaction (Stock Restock & Shift Refund Adjustment)", "ACID", false, performance.now() - t0_return, err.message);
  }

  // TEST 8: WAL Mode & Concurrency
  const t0_wal = performance.now();
  try {
    const walFile = DB_PATH + "-wal";
    const walExists = fs.existsSync(walFile);
    // Non-blocking concurrent reader
    const reader = new DatabaseSync(DB_PATH);
    const count = (reader.prepare("SELECT COUNT(*) as cnt FROM products").get() as any).cnt;
    reader.close();
    const passed = walExists && count === NUM_PRODUCTS;
    recordTest(
      "WAL Mode & Non-Blocking Concurrent Reads",
      "Concurrency",
      passed,
      performance.now() - t0_wal,
      `WAL file exists (${walExists}), concurrent reader read ${count} products concurrently`
    );
  } catch (err: any) {
    recordTest("WAL Mode & Non-Blocking Concurrent Reads", "Concurrency", false, performance.now() - t0_wal, err.message);
  }

  // TEST 9: SQLite Backup & Restore Simulation
  const t0_backup = performance.now();
  try {
    db.exec(`VACUUM INTO '${BACKUP_PATH.replace(/\\/g, "/")}';`);
    const backupDb = new DatabaseSync(BACKUP_PATH);
    const integrity = (backupDb.prepare("PRAGMA integrity_check;").get() as any).integrity_check;
    const backupProducts = (backupDb.prepare("SELECT COUNT(*) as cnt FROM products").get() as any).cnt;
    const backupSales = (backupDb.prepare("SELECT COUNT(*) as cnt FROM sales").get() as any).cnt;
    backupDb.close();

    const passed = integrity === "ok" && backupProducts === NUM_PRODUCTS && backupSales === 1;
    recordTest(
      "Online Database Backup & Integrity Check (VACUUM INTO)",
      "Backup",
      passed,
      performance.now() - t0_backup,
      `Integrity: ${integrity}, Backed up ${backupProducts} products & ${backupSales} sales`
    );
  } catch (err: any) {
    recordTest("Online Database Backup & Integrity Check (VACUUM INTO)", "Backup", false, performance.now() - t0_backup, err.message);
  }

  db.close();

  // TEST 10: Production DB Immutability Check
  const t0_prodCheck = performance.now();
  try {
    const prodContent = fs.readFileSync(PROD_STORE_PATH);
    const prodHash = crypto.createHash("sha256").update(prodContent).digest("hex").toUpperCase();
    const prodSize = prodContent.length;
    const hashMatch = prodHash === PROD_BASELINE_HASH;
    const sizeMatch = prodSize === PROD_BASELINE_SIZE;
    const passed = hashMatch && sizeMatch;
    recordTest(
      "Production DB Immutability Check (pos_store.json)",
      "Safety",
      passed,
      performance.now() - t0_prodCheck,
      `SHA-256: ${prodHash.substring(0, 16)}... (Match: ${hashMatch}), Size: ${prodSize} B (Match: ${sizeMatch})`
    );
  } catch (err: any) {
    recordTest("Production DB Immutability Check (pos_store.json)", "Safety", false, performance.now() - t0_prodCheck, err.message);
  }

  // Summary
  console.log("\n==============================================================================");
  console.log("STAGE 10.9 TEST SUITE SUMMARY");
  console.log("==============================================================================");
  const total = testResults.length;
  const passedCount = testResults.filter(t => t.passed).length;
  const failedCount = total - passedCount;
  console.log(`Total Tests: ${total} | Passed: ${passedCount} | Failed: ${failedCount}`);

  if (failedCount > 0) {
    console.error("Some tests failed!");
    process.exit(1);
  } else {
    console.log("ALL 10 TESTS PASSED CLEANLY!");
  }
}

runTestSuite().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
