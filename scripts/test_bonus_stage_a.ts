import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const testDir = path.resolve(process.cwd(), "scratch", "test_bonus_stage_a");
process.env.KIYIM_POS_TEST_ENV = "true";
process.env.KIYIM_POS_DATA_DIR = "scratch/test_bonus_stage_a";
process.env.POS_SQLITE_FILE = "pos_store.test.db";
process.env.POS_STORE_FILE = "pos_store.test.json";

import {
  getSqliteDatabase,
  closeSqliteDatabase,
  exportSqliteToJson,
  saveStoreToSqlite,
  getSqliteFilePath,
} from "../src/lib/sqlite-store";
import { DBStore } from "../src/lib/db";
import { BonusCard, BonusTransaction } from "../src/types";

function cleanTestDir() {
  closeSqliteDatabase();
  if (fs.existsSync(testDir)) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
}

async function run() {
  cleanTestDir();
  fs.mkdirSync(testDir, { recursive: true });

  const dbPath = getSqliteFilePath();
  assert.ok(dbPath.includes("test_bonus_stage_a"), "Test DB must be isolated in scratch/test_bonus_stage_a");

  console.log("=== STAGE A: ISOLATED MIGRATION & DBSTORE TESTS ===");

  // 1. Create a legacy SQLite DB (without bonus_cards, bonus_transactions, or new columns)
  const legacyDb = new DatabaseSync(dbPath);
  legacyDb.exec(`
    CREATE TABLE users (_id TEXT PRIMARY KEY, name TEXT, login TEXT UNIQUE, email TEXT, phone TEXT, passwordHash TEXT, role TEXT, registerId TEXT, registerName TEXT, canCrossRegisterReturn INTEGER, isBlocked INTEGER, isPendingApproval INTEGER, mustChangePassword INTEGER, refreshTokenHash TEXT, prevRefreshTokenHash TEXT, prevRotatedAt TEXT, adminUnlockedAt TEXT, isEmailVerified INTEGER, verificationCode TEXT, verificationCodeExpiresAt TEXT, createdAt TEXT, updatedAt TEXT);
    CREATE TABLE registers (_id TEXT PRIMARY KEY, name TEXT, code TEXT UNIQUE, status TEXT, description TEXT, createdAt TEXT);
    CREATE TABLE products (_id TEXT PRIMARY KEY, name TEXT, sku TEXT UNIQUE, barcode TEXT UNIQUE, category TEXT, size TEXT, color TEXT, price REAL, cost REAL, stock INTEGER, defectiveStock INTEGER, quarantineStock INTEGER, sold INTEGER, minStock INTEGER, allowDiscount INTEGER, createdAt TEXT, updatedAt TEXT);
    CREATE TABLE shifts (_id TEXT PRIMARY KEY, shiftNumber TEXT UNIQUE, registerId TEXT, registerName TEXT, cashierId TEXT, cashierName TEXT, openedAt TEXT, closedAt TEXT, status TEXT, initialCash REAL, totalSalesCount INTEGER, totalSalesAmount REAL, cashSalesAmount REAL, cardSalesAmount REAL, clickSalesAmount REAL, paymeSalesAmount REAL, splitSalesAmount REAL, totalReturnsCount INTEGER, totalReturnsAmount REAL, cashReturnsAmount REAL, cardReturnsAmount REAL, clickReturnsAmount REAL, paymeReturnsAmount REAL, totalDiscountsAmount REAL, netRevenue REAL, cashIn REAL, cashOut REAL, cashOperations TEXT, expectedCash REAL, actualCash REAL, difference REAL, differenceNote TEXT, closeNote TEXT, zReportNumber TEXT, zReportGeneratedAt TEXT, clientShiftId TEXT, isTest INTEGER, createdAt TEXT, updatedAt TEXT);
    CREATE TABLE sales (_id TEXT PRIMARY KEY, receiptNumber TEXT UNIQUE, registerId TEXT, registerName TEXT, cashierId TEXT, cashierName TEXT, items TEXT, subtotal REAL, discount REAL, discountId TEXT, discountName TEXT, discountType TEXT, discountAuthorId TEXT, discountAuthorName TEXT, discountReason TEXT, total REAL, paymentType TEXT, paymentStatus TEXT, paymentDetails TEXT, isReprint INTEGER, reprintCount INTEGER, lastReprintedAt TEXT, shiftId TEXT, clientSaleId TEXT, isTest INTEGER, createdAt TEXT);
    CREATE TABLE returns (_id TEXT PRIMARY KEY, returnNumber TEXT UNIQUE, saleId TEXT, saleReceiptNumber TEXT, receiptNumber TEXT, registerId TEXT, registerName TEXT, saleRegisterId TEXT, saleRegisterName TEXT, isCrossRegister INTEGER, cashierId TEXT, cashierName TEXT, items TEXT, totalRefundAmount REAL, refundMethod TEXT, refundStatus TEXT, refundReference TEXT, originalPaymentType TEXT, generalReason TEXT, shiftId TEXT, clientReturnId TEXT, isTest INTEGER, createdAt TEXT);
    CREATE TABLE goods_receipts (_id TEXT PRIMARY KEY, docNumber TEXT UNIQUE, invoiceNumber TEXT, supplier TEXT, receiverId TEXT, receiverName TEXT, items TEXT, totalItems INTEGER, status TEXT, note TEXT, createdAt TEXT, corrections TEXT);
    CREATE TABLE audit_logs (_id TEXT PRIMARY KEY, userId TEXT, userName TEXT, userRole TEXT, action TEXT, entity TEXT, entityId TEXT, oldValue TEXT, newValue TEXT, timestamp TEXT);
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE discounts (_id TEXT PRIMARY KEY, name TEXT, code TEXT, type TEXT, value REAL, minOrderAmount REAL, maxDiscountAmount REAL, excludedProductIds TEXT, isActive INTEGER, createdBy TEXT, createdByName TEXT, createdAt TEXT, updatedAt TEXT);
    CREATE TABLE parked_carts (_id TEXT PRIMARY KEY, name TEXT, note TEXT, registerId TEXT, registerName TEXT, cashierId TEXT, cashierName TEXT, items TEXT, subtotal REAL, discountMode TEXT, selectedPromoId TEXT, manualDiscountSum REAL, createdAt TEXT, updatedAt TEXT);
    CREATE TABLE inventory_ledger (_id TEXT PRIMARY KEY, productId TEXT, productName TEXT, sku TEXT, barcode TEXT, size TEXT, color TEXT, previousStock INTEGER, changeQty INTEGER, newStock INTEGER, movementType TEXT, reason TEXT, referenceId TEXT, userId TEXT, userName TEXT, userRole TEXT, createdAt TEXT);
    CREATE TABLE write_offs (_id TEXT PRIMARY KEY, docNumber TEXT UNIQUE, items TEXT, totalItemsCount INTEGER, totalCostAmount REAL, generalReason TEXT, note TEXT, authorId TEXT, authorName TEXT, authorRole TEXT, clientWriteOffId TEXT, createdAt TEXT);
  `);
  legacyDb.prepare("INSERT INTO users (_id, name, login, passwordHash, role, isBlocked, mustChangePassword, createdAt, updatedAt) VALUES ('u1','Legacy Admin','admin','hash','ADMIN',0,0,'2026-01-01','2026-01-01')").run();
  legacyDb.prepare("INSERT INTO registers (_id, name, code, status, createdAt) VALUES ('reg_1','Kassa 1','KAS-1','active','2026-01-01')").run();
  legacyDb.prepare("INSERT INTO products (_id, name, sku, barcode, category, size, color, price, cost, stock, sold, minStock, createdAt, updatedAt) VALUES ('p1','Legacy Ko''ylak','SKU-1','4780001','Ko''ylak','M','Oq',150000,90000,10,0,2,'2026-01-01','2026-01-01')").run();
  legacyDb.prepare("INSERT INTO sales (_id, receiptNumber, registerId, registerName, cashierId, cashierName, items, subtotal, discount, total, paymentType, createdAt) VALUES ('s1','CHK-001','reg_1','Kassa 1','u1','Legacy Admin','[]',150000,0,150000,'Naqd','2026-01-01')").run();
  legacyDb.close();

  // 2. Open with getSqliteDatabase() -> triggers safe migration
  const migratedDb = getSqliteDatabase();

  const prodCols = (migratedDb.prepare("PRAGMA table_info(products)").all() as any[]).map((c) => c.name);
  assert.ok(prodCols.includes("isBonusStampEligible"), "products.isBonusStampEligible missing");

  const saleCols = (migratedDb.prepare("PRAGMA table_info(sales)").all() as any[]).map((c) => c.name);
  for (const col of ["bonusCardId", "bonusCardNumber", "bonusUsed", "bonusEarned", "freeItemCount", "freeItemDiscount"]) {
    assert.ok(saleCols.includes(col), `sales.${col} missing`);
  }

  const tables = (migratedDb.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as any[]).map((t) => t.name);
  assert.ok(tables.includes("bonus_cards"), "bonus_cards table missing");
  assert.ok(tables.includes("bonus_transactions"), "bonus_transactions table missing");

  // Verify existing legacy rows preserved
  assert.equal((migratedDb.prepare("SELECT COUNT(*) as c FROM users").get() as any).c, 1);
  assert.equal((migratedDb.prepare("SELECT COUNT(*) as c FROM products").get() as any).c, 1);
  assert.equal((migratedDb.prepare("SELECT COUNT(*) as c FROM sales").get() as any).c, 1);
  console.log("[PASS] 1. Legacy SQLite migration & existing data preservation verified");

  // 3. Test DBStore BonusCard CRUD & UNIQUE constraints
  const now = new Date().toISOString();
  const card: BonusCard = {
    _id: "bc_test_1",
    cardNumber: "7700123456789012",
    customerName: "Test Mijoz",
    phone: "+998901234567",
    telegramId: "tg_555001",
    bonusBalance: 5000,
    stampCount: 3,
    totalSpent: 100000,
    totalPurchases: 2,
    isActive: true,
    createdBy: "u1",
    createdAt: now,
    updatedAt: now,
  };

  await DBStore.createBonusCard(card);
  const allCards = await DBStore.getBonusCards();
  assert.equal(allCards.length, 1);
  assert.equal((await DBStore.getBonusCardByNumber("7700 1234 5678 9012"))?._id, "bc_test_1");
  assert.equal((await DBStore.getBonusCardByTelegramId("tg_555001"))?._id, "bc_test_1");

  await assert.rejects(() => DBStore.createBonusCard({ ...card, _id: "bc_dup_num", telegramId: "tg_other" }));
  await assert.rejects(() => DBStore.createBonusCard({ ...card, _id: "bc_dup_tg", cardNumber: "7700999988887777" }));
  console.log("[PASS] 2. DBStore BonusCard methods & uniqueness verified");

  // 4. Test saveStoreToSqlite + exportSqliteToJson roundtrip with BonusTransaction
  const exported = exportSqliteToJson(migratedDb);
  const tx: BonusTransaction = {
    _id: "btx_test_1",
    cardId: "bc_test_1",
    cardNumber: "7700123456789012",
    saleId: "s1",
    receiptNumber: "CHK-001",
    type: "EARN",
    amount: 5000,
    stampsDelta: 3,
    balanceAfter: 5000,
    note: "Test earn",
    cashierId: "u1",
    cashierName: "Legacy Admin",
    createdAt: now,
  };
  exported.bonus_transactions = [tx];
  saveStoreToSqlite(exported, migratedDb);

  const reExported = exportSqliteToJson(migratedDb);
  assert.equal(reExported.bonus_cards?.length, 1);
  assert.equal(reExported.bonus_transactions?.length, 1);
  assert.equal(reExported.bonus_transactions?.[0]._id, "btx_test_1");
  assert.equal(reExported.sales.length, 1);
  assert.equal(reExported.products.length, 1);
  console.log("[PASS] 3. SQLite DELETE/INSERT sync & JSON export roundtrip preserved bonus data");

  // Verify JSON file was written in isolated test dir
  const jsonTestPath = path.join(testDir, "pos_store.test.json");
  assert.ok(fs.existsSync(jsonTestPath), "pos_store.test.json must exist in test dir");
  const jsonData = JSON.parse(fs.readFileSync(jsonTestPath, "utf8"));
  assert.equal(jsonData.bonus_cards.length, 1);
  console.log("[PASS] 4. JSON / SQLite sync verified in isolated test directory");

  cleanTestDir();
  console.log("=== ALL STAGE A TESTS PASSED ===");
}

run().catch((err) => {
  console.error("STAGE A TEST FAILED:", err);
  cleanTestDir();
  process.exit(1);
});
