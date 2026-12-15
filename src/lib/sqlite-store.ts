// ==============================================================================
// KIYIM POS — PRODUCTION SQLITE STORAGE ENGINE
// Driver: node:sqlite DatabaseSync (Node.js 22+ / Electron 45+)
// Pragmas: WAL mode, synchronous = FULL, foreign_keys = ON, busy_timeout = 5000ms
// ==============================================================================

import { DatabaseSync } from "node:sqlite";
import fs from "fs";
import path from "path";
import {
  isDesktopMode,
  isDemoMode,
  getDataDirectory,
  getStoreFilePath,
  generateCleanCustomerStore,
} from "./desktop-storage";
import {
  LocalStoreData,
  defaultRegisters,
  defaultProducts,
  defaultSettings,
} from "./db-defaults";
import {
  User,
  Register,
  Product,
  Sale,
  GoodsReceipt,
  AuditLog,
  StoreSettings,
  Discount,
  ParkedCart,
  ReturnRecord,
  WriteOffRecord,
  InventoryLedgerEntry,
  CashShift,
  BonusCard,
  BonusTransaction,
} from "@/types";

let sqliteInstance: DatabaseSync | null = null;
let sqliteDbPath: string | null = null;

export function isTestExecutionMode(): boolean {
  return (
    process.env.KIYIM_POS_TEST_ENV === "true" ||
    process.env.NODE_ENV === "test" ||
    (typeof process !== "undefined" &&
      Array.isArray(process.argv) &&
      process.argv.some(
        (arg) =>
          arg.includes("test_") ||
          arg.includes(".test.") ||
          arg.includes("scripts/test") ||
          arg.includes("scripts\\test")
      ))
  );
}

export function getSqliteFilePath(): string {
  const baseDir = getDataDirectory();

  if (isDemoMode()) {
    return path.join(baseDir, process.env.POS_SQLITE_FILE || "pos_store.demo.db");
  }

  if (isTestExecutionMode()) {
    return path.join(baseDir, process.env.POS_SQLITE_FILE || "pos_store.test.db");
  }

  if (process.env.POS_SQLITE_FILE) {
    return path.join(baseDir, process.env.POS_SQLITE_FILE);
  }

  return path.join(baseDir, "pos_store.db");
}

export function isSqliteAvailable(): boolean {
  try {
    return typeof DatabaseSync === "function";
  } catch {
    return false;
  }
}

const SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS users (
    _id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    login TEXT UNIQUE NOT NULL,
    email TEXT,
    phone TEXT,
    passwordHash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('ADMIN', 'KASSIR', 'TOVAR_QABUL_QILUVCHI')),
    registerId TEXT,
    registerName TEXT,
    canCrossRegisterReturn INTEGER DEFAULT 0,
    isBlocked INTEGER DEFAULT 0,
    isPendingApproval INTEGER DEFAULT 0,
    mustChangePassword INTEGER DEFAULT 0,
    refreshTokenHash TEXT,
    prevRefreshTokenHash TEXT,
    prevRotatedAt TEXT,
    adminUnlockedAt TEXT,
    isEmailVerified INTEGER DEFAULT 0,
    verificationCode TEXT,
    verificationCodeExpiresAt TEXT,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS registers (
    _id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    code TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL,
    description TEXT,
    createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
    _id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    sku TEXT UNIQUE NOT NULL,
    barcode TEXT UNIQUE NOT NULL,
    category TEXT NOT NULL,
    size TEXT NOT NULL,
    color TEXT NOT NULL,
    price REAL NOT NULL,
    cost REAL NOT NULL DEFAULT 0,
    stock INTEGER NOT NULL DEFAULT 0,
    defectiveStock INTEGER DEFAULT 0,
    quarantineStock INTEGER DEFAULT 0,
    sold INTEGER NOT NULL DEFAULT 0,
    minStock INTEGER NOT NULL DEFAULT 5,
    allowDiscount INTEGER DEFAULT 1,
    isBonusStampEligible INTEGER DEFAULT 0,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shifts (
    _id TEXT PRIMARY KEY NOT NULL,
    shiftNumber TEXT UNIQUE NOT NULL,
    registerId TEXT NOT NULL,
    registerName TEXT NOT NULL,
    cashierId TEXT NOT NULL,
    cashierName TEXT NOT NULL,
    openedAt TEXT NOT NULL,
    closedAt TEXT,
    status TEXT NOT NULL CHECK(status IN ('open', 'closed')),
    initialCash REAL NOT NULL DEFAULT 0,
    totalSalesCount INTEGER DEFAULT 0,
    totalSalesAmount REAL DEFAULT 0,
    cashSalesAmount REAL DEFAULT 0,
    cardSalesAmount REAL DEFAULT 0,
    clickSalesAmount REAL DEFAULT 0,
    paymeSalesAmount REAL DEFAULT 0,
    splitSalesAmount REAL DEFAULT 0,
    totalReturnsCount INTEGER DEFAULT 0,
    totalReturnsAmount REAL DEFAULT 0,
    cashReturnsAmount REAL DEFAULT 0,
    cardReturnsAmount REAL DEFAULT 0,
    clickReturnsAmount REAL DEFAULT 0,
    paymeReturnsAmount REAL DEFAULT 0,
    totalDiscountsAmount REAL DEFAULT 0,
    netRevenue REAL DEFAULT 0,
    cashIn REAL DEFAULT 0,
    cashOut REAL DEFAULT 0,
    cashOperations TEXT,
    expectedCash REAL NOT NULL DEFAULT 0,
    actualCash REAL,
    difference REAL,
    differenceNote TEXT,
    closeNote TEXT,
    zReportNumber TEXT,
    zReportGeneratedAt TEXT,
    clientShiftId TEXT,
    isTest INTEGER DEFAULT 0,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales (
    _id TEXT PRIMARY KEY NOT NULL,
    receiptNumber TEXT UNIQUE NOT NULL,
    registerId TEXT NOT NULL,
    registerName TEXT NOT NULL,
    cashierId TEXT NOT NULL,
    cashierName TEXT NOT NULL,
    items TEXT NOT NULL,
    subtotal REAL NOT NULL,
    discount REAL NOT NULL DEFAULT 0,
    discountId TEXT,
    discountName TEXT,
    discountType TEXT,
    discountAuthorId TEXT,
    discountAuthorName TEXT,
    discountReason TEXT,
    total REAL NOT NULL,
    paymentType TEXT NOT NULL,
    paymentStatus TEXT DEFAULT 'paid',
    paymentDetails TEXT,
    isReprint INTEGER DEFAULT 0,
    reprintCount INTEGER DEFAULT 0,
    lastReprintedAt TEXT,
    shiftId TEXT,
    clientSaleId TEXT,
    isTest INTEGER DEFAULT 0,
    createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS returns (
    _id TEXT PRIMARY KEY NOT NULL,
    returnNumber TEXT UNIQUE NOT NULL,
    saleId TEXT NOT NULL,
    saleReceiptNumber TEXT NOT NULL,
    receiptNumber TEXT,
    registerId TEXT NOT NULL,
    registerName TEXT NOT NULL,
    saleRegisterId TEXT,
    saleRegisterName TEXT,
    isCrossRegister INTEGER DEFAULT 0,
    cashierId TEXT NOT NULL,
    cashierName TEXT NOT NULL,
    items TEXT NOT NULL,
    totalRefundAmount REAL NOT NULL,
    refundMethod TEXT NOT NULL,
    refundStatus TEXT NOT NULL DEFAULT 'completed',
    refundReference TEXT,
    originalPaymentType TEXT NOT NULL,
    generalReason TEXT NOT NULL,
    shiftId TEXT,
    clientReturnId TEXT,
    isTest INTEGER DEFAULT 0,
    createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS goods_receipts (
    _id TEXT PRIMARY KEY NOT NULL,
    docNumber TEXT UNIQUE NOT NULL,
    invoiceNumber TEXT,
    supplier TEXT,
    receiverId TEXT NOT NULL,
    receiverName TEXT NOT NULL,
    items TEXT NOT NULL,
    totalItems INTEGER NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('confirmed', 'corrected')),
    note TEXT,
    createdAt TEXT NOT NULL,
    corrections TEXT
);

CREATE TABLE IF NOT EXISTS audit_logs (
    _id TEXT PRIMARY KEY NOT NULL,
    userId TEXT NOT NULL,
    userName TEXT NOT NULL,
    userRole TEXT NOT NULL,
    action TEXT NOT NULL,
    entity TEXT NOT NULL,
    entityId TEXT,
    oldValue TEXT,
    newValue TEXT,
    timestamp TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS discounts (
    _id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    code TEXT,
    type TEXT NOT NULL CHECK(type IN ('PERCENT', 'FIXED')),
    value REAL NOT NULL,
    minOrderAmount REAL DEFAULT 0,
    maxDiscountAmount REAL,
    excludedProductIds TEXT,
    isActive INTEGER DEFAULT 1,
    createdBy TEXT,
    createdByName TEXT,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS parked_carts (
    _id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    note TEXT,
    registerId TEXT NOT NULL,
    registerName TEXT NOT NULL,
    cashierId TEXT NOT NULL,
    cashierName TEXT NOT NULL,
    items TEXT NOT NULL,
    subtotal REAL NOT NULL,
    discountMode TEXT DEFAULT 'none',
    selectedPromoId TEXT,
    manualDiscountSum REAL DEFAULT 0,
    createdAt TEXT NOT NULL,
    updatedAt TEXT
);

CREATE TABLE IF NOT EXISTS inventory_ledger (
    _id TEXT PRIMARY KEY NOT NULL,
    productId TEXT NOT NULL,
    productName TEXT NOT NULL,
    sku TEXT NOT NULL,
    barcode TEXT NOT NULL,
    size TEXT NOT NULL,
    color TEXT NOT NULL,
    previousStock INTEGER NOT NULL,
    changeQty INTEGER NOT NULL,
    newStock INTEGER NOT NULL,
    movementType TEXT NOT NULL,
    reason TEXT NOT NULL,
    referenceId TEXT NOT NULL,
    userId TEXT NOT NULL,
    userName TEXT NOT NULL,
    userRole TEXT NOT NULL,
    createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS write_offs (
    _id TEXT PRIMARY KEY NOT NULL,
    docNumber TEXT UNIQUE NOT NULL,
    items TEXT NOT NULL,
    totalItemsCount INTEGER NOT NULL,
    totalCostAmount REAL NOT NULL,
    generalReason TEXT NOT NULL,
    note TEXT,
    authorId TEXT NOT NULL,
    authorName TEXT NOT NULL,
    authorRole TEXT NOT NULL,
    clientWriteOffId TEXT,
    createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bonus_cards (
    _id TEXT PRIMARY KEY NOT NULL,
    cardNumber TEXT UNIQUE NOT NULL,
    customerName TEXT NOT NULL,
    phone TEXT,
    telegramId TEXT UNIQUE,
    bonusBalance REAL NOT NULL DEFAULT 0,
    stampCount INTEGER NOT NULL DEFAULT 0,
    totalSpent REAL NOT NULL DEFAULT 0,
    totalPurchases INTEGER NOT NULL DEFAULT 0,
    isActive INTEGER NOT NULL DEFAULT 1,
    createdBy TEXT,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bonus_transactions (
    _id TEXT PRIMARY KEY NOT NULL,
    cardId TEXT NOT NULL,
    cardNumber TEXT NOT NULL,
    saleId TEXT,
    receiptNumber TEXT,
    type TEXT NOT NULL CHECK(type IN ('EARN', 'REDEEM', 'FREE_11TH', 'ADJUST')),
    amount REAL NOT NULL,
    stampsDelta INTEGER NOT NULL DEFAULT 0,
    balanceAfter REAL NOT NULL,
    note TEXT,
    cashierId TEXT,
    cashierName TEXT,
    createdAt TEXT NOT NULL,
    FOREIGN KEY(cardId) REFERENCES bonus_cards(_id)
);

CREATE INDEX IF NOT EXISTS idx_products_barcode ON products(barcode);
CREATE INDEX IF NOT EXISTS idx_products_sku ON products(sku);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_sales_registerId ON sales(registerId);
CREATE INDEX IF NOT EXISTS idx_sales_cashierId ON sales(cashierId);
CREATE INDEX IF NOT EXISTS idx_sales_shiftId ON sales(shiftId);
CREATE INDEX IF NOT EXISTS idx_sales_createdAt ON sales(createdAt);
CREATE INDEX IF NOT EXISTS idx_returns_saleId ON returns(saleId);
CREATE INDEX IF NOT EXISTS idx_returns_shiftId ON returns(shiftId);
CREATE INDEX IF NOT EXISTS idx_returns_registerId ON returns(registerId);
CREATE INDEX IF NOT EXISTS idx_shifts_cashierId ON shifts(cashierId);
CREATE INDEX IF NOT EXISTS idx_shifts_registerId ON shifts(registerId);
CREATE INDEX IF NOT EXISTS idx_shifts_status ON shifts(status);
CREATE INDEX IF NOT EXISTS idx_ledger_productId ON inventory_ledger(productId);
CREATE INDEX IF NOT EXISTS idx_ledger_movementType ON inventory_ledger(movementType);
CREATE INDEX IF NOT EXISTS idx_ledger_createdAt ON inventory_ledger(createdAt);
CREATE INDEX IF NOT EXISTS idx_bonus_cards_cardNumber ON bonus_cards(cardNumber);
CREATE INDEX IF NOT EXISTS idx_bonus_cards_telegramId ON bonus_cards(telegramId);
CREATE INDEX IF NOT EXISTS idx_bonus_tx_cardId ON bonus_transactions(cardId);
CREATE INDEX IF NOT EXISTS idx_bonus_tx_saleId ON bonus_transactions(saleId);
CREATE INDEX IF NOT EXISTS idx_bonus_tx_createdAt ON bonus_transactions(createdAt);
`;

function ensureBonusSchemaColumns(db: DatabaseSync): void {
  const prodCols = (db.prepare("PRAGMA table_info(products)").all() as any[]).map((c) => c.name);
  if (!prodCols.includes("isBonusStampEligible")) {
    db.exec("ALTER TABLE products ADD COLUMN isBonusStampEligible INTEGER DEFAULT 0;");
  }

  const saleCols = (db.prepare("PRAGMA table_info(sales)").all() as any[]).map((c) => c.name);
  const saleMigrations: Array<[string, string]> = [
    ["bonusCardId", "ALTER TABLE sales ADD COLUMN bonusCardId TEXT;"],
    ["bonusCardNumber", "ALTER TABLE sales ADD COLUMN bonusCardNumber TEXT;"],
    ["bonusUsed", "ALTER TABLE sales ADD COLUMN bonusUsed REAL DEFAULT 0;"],
    ["bonusEarned", "ALTER TABLE sales ADD COLUMN bonusEarned REAL DEFAULT 0;"],
    ["freeItemCount", "ALTER TABLE sales ADD COLUMN freeItemCount INTEGER DEFAULT 0;"],
    ["freeItemDiscount", "ALTER TABLE sales ADD COLUMN freeItemDiscount REAL DEFAULT 0;"],
  ];
  for (const [col, sql] of saleMigrations) {
    if (!saleCols.includes(col)) {
      db.exec(sql);
    }
  }
}

export function getSqliteDatabase(): DatabaseSync {
  const targetPath = getSqliteFilePath();
  const inTestMode = isTestExecutionMode();
  let jsonPath = getStoreFilePath();
  if (!fs.existsSync(jsonPath)) {
    const altJson = path.join(getDataDirectory(), "pos_store.json");
    if (fs.existsSync(altJson)) {
      jsonPath = altJson;
    }
  }

  if (sqliteInstance && sqliteDbPath === targetPath) {
    // STRICT ISOLATION: mtimeMs auto-sync from JSON is ONLY allowed in test mode.
    // In production, SQLite is the sole authoritative database and is NEVER overwritten by JSON.
    if (inTestMode && fs.existsSync(jsonPath) && fs.existsSync(targetPath)) {
      try {
        const jsonMtime = fs.statSync(jsonPath).mtimeMs;
        const dbMtime = fs.statSync(targetPath).mtimeMs;
        if (jsonMtime > dbMtime + 50) {
          const jsonContent = fs.readFileSync(jsonPath, "utf-8");
          const parsed: LocalStoreData = JSON.parse(jsonContent);
          saveStoreToSqlite(parsed, sqliteInstance);
          fs.utimesSync(targetPath, new Date(), new Date(jsonMtime));
        }
      } catch {}
    }
    return sqliteInstance;
  }

  const baseDir = path.dirname(targetPath);
  if (!fs.existsSync(baseDir)) {
    fs.mkdirSync(baseDir, { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = FULL;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec("PRAGMA foreign_keys = ON;");

  // Create tables and indexes
  db.exec(SCHEMA_DDL);
  ensureBonusSchemaColumns(db);

  // Check if tables are empty (one-time initial migration)
  const userCount = (db.prepare("SELECT COUNT(*) as cnt FROM users").get() as any)?.cnt ?? 0;
  const regCount = (db.prepare("SELECT COUNT(*) as cnt FROM registers").get() as any)?.cnt ?? 0;

  const isTargetDbEmpty = userCount === 0 && regCount === 0;
  let isJsonNewerInTest = false;
  if (inTestMode) {
    try {
      if (fs.existsSync(jsonPath) && fs.existsSync(targetPath)) {
        isJsonNewerInTest = fs.statSync(jsonPath).mtimeMs > fs.statSync(targetPath).mtimeMs + 50;
      }
    } catch {}
  }

  if ((isTargetDbEmpty || isJsonNewerInTest) && !isDemoMode() && fs.existsSync(jsonPath)) {
    try {
      console.log(`[SQLiteStore] Initializing/syncing from ${jsonPath}...`);
      const jsonContent = fs.readFileSync(jsonPath, "utf-8");
      const parsed: LocalStoreData = JSON.parse(jsonContent);
      saveStoreToSqlite(parsed, db);
      if (inTestMode) {
        fs.utimesSync(targetPath, new Date(), new Date(fs.statSync(jsonPath).mtimeMs));
      }
      console.log(`[SQLiteStore] Idempotent sync completed: all entities imported into SQLite.`);
    } catch (err: any) {
      console.error(`[SQLiteStore] Sync error:`, err.message);
    }
  } else if (isTargetDbEmpty && (isDesktopMode() || isDemoMode())) {
    // Clean customer / presentation demo installation (0 users, 0 products, 0 sales)
    const clean = generateCleanCustomerStore();
    saveStoreToSqlite(clean, db);
  } else if (isTargetDbEmpty) {
    // Fallback default seed
    const init: LocalStoreData = {
      users: [],
      registers: defaultRegisters,
      products: defaultProducts,
      sales: [],
      goods_receipts: [],
      audit_logs: [],
      settings: defaultSettings,
      discounts: [],
      parked_carts: [],
      returns: [],
      write_offs: [],
      inventory_ledger: [],
      shifts: [],
    };
    saveStoreToSqlite(init, db);
  }

  sqliteInstance = db;
  sqliteDbPath = targetPath;
  return db;
}

export function closeSqliteDatabase(): void {
  if (sqliteInstance) {
    try {
      sqliteInstance.close();
    } catch {}
    sqliteInstance = null;
    sqliteDbPath = null;
  }
}

export function exportSqliteToJson(db?: DatabaseSync): LocalStoreData {
  const conn = db || getSqliteDatabase();

  // 1. Users
  const usersRaw = conn.prepare("SELECT * FROM users ORDER BY _id").all() as any[];
  const users: User[] = usersRaw.map((u) => ({
    _id: u._id,
    name: u.name,
    login: u.login,
    ...(u.email !== null ? { email: u.email } : {}),
    ...(u.phone !== null ? { phone: u.phone } : {}),
    passwordHash: u.passwordHash,
    role: u.role,
    ...(u.registerId !== null ? { registerId: u.registerId } : {}),
    ...(u.registerName !== null ? { registerName: u.registerName } : {}),
    ...(u.canCrossRegisterReturn !== null ? { canCrossRegisterReturn: Boolean(u.canCrossRegisterReturn) } : {}),
    isBlocked: Boolean(u.isBlocked),
    ...(u.isPendingApproval !== null ? { isPendingApproval: Boolean(u.isPendingApproval) } : {}),
    mustChangePassword: Boolean(u.mustChangePassword),
    ...(u.refreshTokenHash !== null ? { refreshTokenHash: u.refreshTokenHash } : {}),
    ...(u.prevRefreshTokenHash !== null ? { prevRefreshTokenHash: u.prevRefreshTokenHash } : {}),
    ...(u.prevRotatedAt !== null ? { prevRotatedAt: u.prevRotatedAt } : {}),
    ...(u.adminUnlockedAt !== null ? { adminUnlockedAt: u.adminUnlockedAt } : {}),
    ...(u.isEmailVerified !== null ? { isEmailVerified: Boolean(u.isEmailVerified) } : {}),
    ...(u.verificationCode !== null ? { verificationCode: u.verificationCode } : {}),
    ...(u.verificationCodeExpiresAt !== null ? { verificationCodeExpiresAt: u.verificationCodeExpiresAt } : {}),
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  }));

  // 2. Registers
  const registersRaw = conn.prepare("SELECT * FROM registers ORDER BY _id").all() as any[];
  const registers: Register[] = registersRaw.map((r) => ({
    _id: r._id,
    name: r.name,
    code: r.code,
    status: r.status,
    ...(r.description !== null ? { description: r.description } : {}),
    createdAt: r.createdAt,
  }));

  // 3. Products
  const productsRaw = conn.prepare("SELECT * FROM products ORDER BY _id").all() as any[];
  const products: Product[] = productsRaw.map((p) => ({
    _id: p._id,
    name: p.name,
    sku: p.sku,
    barcode: p.barcode,
    category: p.category,
    size: p.size,
    color: p.color,
    price: p.price,
    cost: p.cost,
    stock: p.stock,
    sold: p.sold,
    minStock: p.minStock,
    ...(p.allowDiscount !== null ? { allowDiscount: Boolean(p.allowDiscount) } : {}),
    ...(p.isBonusStampEligible !== null && p.isBonusStampEligible !== undefined ? { isBonusStampEligible: Boolean(p.isBonusStampEligible) } : {}),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    ...(p.defectiveStock !== null ? { defectiveStock: p.defectiveStock } : {}),
    ...(p.quarantineStock !== null ? { quarantineStock: p.quarantineStock } : {}),
  }));

  // 4. Shifts
  const shiftsRaw = conn.prepare("SELECT * FROM shifts ORDER BY _id").all() as any[];
  const shifts: CashShift[] = shiftsRaw.map((s) => ({
    _id: s._id,
    shiftNumber: s.shiftNumber,
    registerId: s.registerId,
    registerName: s.registerName,
    cashierId: s.cashierId,
    cashierName: s.cashierName,
    openedAt: s.openedAt,
    status: s.status,
    initialCash: s.initialCash,
    totalSalesCount: s.totalSalesCount,
    totalSalesAmount: s.totalSalesAmount,
    cashSalesAmount: s.cashSalesAmount,
    cardSalesAmount: s.cardSalesAmount,
    clickSalesAmount: s.clickSalesAmount,
    paymeSalesAmount: s.paymeSalesAmount,
    splitSalesAmount: s.splitSalesAmount,
    totalReturnsCount: s.totalReturnsCount,
    totalReturnsAmount: s.totalReturnsAmount,
    cashReturnsAmount: s.cashReturnsAmount,
    cardReturnsAmount: s.cardReturnsAmount,
    clickReturnsAmount: s.clickReturnsAmount,
    paymeReturnsAmount: s.paymeReturnsAmount,
    totalDiscountsAmount: s.totalDiscountsAmount,
    netRevenue: s.netRevenue,
    cashIn: s.cashIn,
    cashOut: s.cashOut,
    expectedCash: s.expectedCash,
    ...(s.closedAt !== null ? { closedAt: s.closedAt } : {}),
    ...(s.actualCash !== null ? { actualCash: s.actualCash } : {}),
    ...(s.difference !== null ? { difference: s.difference } : {}),
    ...(s.differenceNote !== null ? { differenceNote: s.differenceNote } : {}),
    ...(s.closeNote !== null ? { closeNote: s.closeNote } : {}),
    ...(s.zReportNumber !== null ? { zReportNumber: s.zReportNumber } : {}),
    ...(s.zReportGeneratedAt !== null ? { zReportGeneratedAt: s.zReportGeneratedAt } : {}),
    ...(s.clientShiftId !== null ? { clientShiftId: s.clientShiftId } : {}),
    ...(s.isTest !== null ? { isTest: Boolean(s.isTest) } : {}),
    ...(s.cashOperations !== null ? { cashOperations: JSON.parse(s.cashOperations) } : {}),
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  }));

  // 5. Sales
  const salesRaw = conn.prepare("SELECT * FROM sales ORDER BY _id").all() as any[];
  const sales: Sale[] = salesRaw.map((sl) => ({
    _id: sl._id,
    receiptNumber: sl.receiptNumber,
    registerId: sl.registerId,
    registerName: sl.registerName,
    cashierId: sl.cashierId,
    cashierName: sl.cashierName,
    items: JSON.parse(sl.items || "[]"),
    subtotal: sl.subtotal,
    discount: sl.discount,
    ...(sl.discountId !== null ? { discountId: sl.discountId } : {}),
    ...(sl.discountName !== null ? { discountName: sl.discountName } : {}),
    ...(sl.discountType !== null ? { discountType: sl.discountType } : {}),
    ...(sl.discountAuthorId !== null ? { discountAuthorId: sl.discountAuthorId } : {}),
    ...(sl.discountAuthorName !== null ? { discountAuthorName: sl.discountAuthorName } : {}),
    ...(sl.discountReason !== null ? { discountReason: sl.discountReason } : {}),
    total: sl.total,
    paymentType: sl.paymentType,
    ...(sl.paymentStatus !== null ? { paymentStatus: sl.paymentStatus } : {}),
    ...(sl.paymentDetails !== null ? { paymentDetails: JSON.parse(sl.paymentDetails) } : {}),
    ...(sl.isReprint !== null ? { isReprint: Boolean(sl.isReprint) } : {}),
    ...(sl.reprintCount !== null ? { reprintCount: sl.reprintCount } : {}),
    ...(sl.lastReprintedAt !== null ? { lastReprintedAt: sl.lastReprintedAt } : {}),
    ...(sl.shiftId !== null ? { shiftId: sl.shiftId } : {}),
    ...(sl.clientSaleId !== null ? { clientSaleId: sl.clientSaleId } : {}),
    ...(sl.isTest !== null ? { isTest: Boolean(sl.isTest) } : {}),
    ...(sl.bonusCardId !== null && sl.bonusCardId !== undefined ? { bonusCardId: sl.bonusCardId } : {}),
    ...(sl.bonusCardNumber !== null && sl.bonusCardNumber !== undefined ? { bonusCardNumber: sl.bonusCardNumber } : {}),
    ...(sl.bonusUsed !== null && sl.bonusUsed !== undefined ? { bonusUsed: sl.bonusUsed } : {}),
    ...(sl.bonusEarned !== null && sl.bonusEarned !== undefined ? { bonusEarned: sl.bonusEarned } : {}),
    ...(sl.freeItemCount !== null && sl.freeItemCount !== undefined ? { freeItemCount: sl.freeItemCount } : {}),
    ...(sl.freeItemDiscount !== null && sl.freeItemDiscount !== undefined ? { freeItemDiscount: sl.freeItemDiscount } : {}),
    createdAt: sl.createdAt,
  }));

  // 6. Returns
  const returnsRaw = conn.prepare("SELECT * FROM returns ORDER BY _id").all() as any[];
  const returns: ReturnRecord[] = returnsRaw.map((r) => ({
    _id: r._id,
    returnNumber: r.returnNumber,
    saleId: r.saleId,
    saleReceiptNumber: r.saleReceiptNumber,
    ...(r.receiptNumber !== null ? { receiptNumber: r.receiptNumber } : {}),
    registerId: r.registerId,
    registerName: r.registerName,
    ...(r.saleRegisterId !== null ? { saleRegisterId: r.saleRegisterId } : {}),
    ...(r.saleRegisterName !== null ? { saleRegisterName: r.saleRegisterName } : {}),
    ...(r.isCrossRegister !== null ? { isCrossRegister: Boolean(r.isCrossRegister) } : {}),
    cashierId: r.cashierId,
    cashierName: r.cashierName,
    items: JSON.parse(r.items || "[]"),
    totalRefundAmount: r.totalRefundAmount,
    refundMethod: r.refundMethod,
    refundStatus: r.refundStatus,
    ...(r.refundReference !== null ? { refundReference: r.refundReference } : {}),
    originalPaymentType: r.originalPaymentType,
    generalReason: r.generalReason,
    ...(r.shiftId !== null ? { shiftId: r.shiftId } : {}),
    ...(r.clientReturnId !== null ? { clientReturnId: r.clientReturnId } : {}),
    ...(r.isTest !== null ? { isTest: Boolean(r.isTest) } : {}),
    createdAt: r.createdAt,
  }));

  // 7. Goods Receipts
  const grRaw = conn.prepare("SELECT * FROM goods_receipts ORDER BY _id").all() as any[];
  const goods_receipts: GoodsReceipt[] = grRaw.map((g) => ({
    _id: g._id,
    docNumber: g.docNumber,
    ...(g.invoiceNumber !== null ? { invoiceNumber: g.invoiceNumber } : {}),
    ...(g.supplier !== null ? { supplier: g.supplier } : {}),
    receiverId: g.receiverId,
    receiverName: g.receiverName,
    items: JSON.parse(g.items || "[]"),
    totalItems: g.totalItems,
    status: g.status,
    ...(g.note !== null ? { note: g.note } : {}),
    createdAt: g.createdAt,
    ...(g.corrections !== null ? { corrections: JSON.parse(g.corrections) } : { corrections: [] }),
  }));

  // 8. Audit Logs
  const auditRaw = conn.prepare("SELECT * FROM audit_logs ORDER BY timestamp").all() as any[];
  const audit_logs: AuditLog[] = auditRaw.map((a) => ({
    _id: a._id,
    userId: a.userId,
    userName: a.userName,
    userRole: a.userRole,
    action: a.action,
    entity: a.entity,
    ...(a.entityId !== null ? { entityId: a.entityId } : {}),
    ...(a.oldValue !== null ? { oldValue: JSON.parse(a.oldValue) } : {}),
    ...(a.newValue !== null ? { newValue: JSON.parse(a.newValue) } : {}),
    timestamp: a.timestamp,
  }));

  // 9. Settings
  const settingsRow = conn.prepare("SELECT value FROM settings WHERE key = 'store_settings'").get() as any;
  const settings: StoreSettings = settingsRow ? JSON.parse(settingsRow.value) : defaultSettings;

  // 10. Discounts
  const discountsRaw = conn.prepare("SELECT * FROM discounts ORDER BY _id").all() as any[];
  const discounts: Discount[] = discountsRaw.map((d) => ({
    _id: d._id,
    name: d.name,
    ...(d.code !== null ? { code: d.code } : {}),
    type: d.type,
    value: d.value,
    minOrderAmount: d.minOrderAmount,
    ...(d.maxDiscountAmount !== null ? { maxDiscountAmount: d.maxDiscountAmount } : {}),
    ...(d.excludedProductIds !== null ? { excludedProductIds: JSON.parse(d.excludedProductIds) } : {}),
    isActive: Boolean(d.isActive),
    ...(d.createdBy !== null ? { createdBy: d.createdBy } : {}),
    ...(d.createdByName !== null ? { createdByName: d.createdByName } : {}),
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  }));

  // 11. Inventory Ledger
  const ledgerRaw = conn.prepare("SELECT * FROM inventory_ledger ORDER BY createdAt").all() as any[];
  const inventory_ledger: InventoryLedgerEntry[] = ledgerRaw.map((l) => ({
    _id: l._id,
    productId: l.productId,
    productName: l.productName,
    sku: l.sku,
    barcode: l.barcode,
    size: l.size,
    color: l.color,
    previousStock: l.previousStock,
    changeQty: l.changeQty,
    newStock: l.newStock,
    movementType: l.movementType,
    reason: l.reason,
    referenceId: l.referenceId,
    userId: l.userId,
    userName: l.userName,
    userRole: l.userRole,
    createdAt: l.createdAt,
  }));

  // 12. Write-offs
  const writeOffsRaw = conn.prepare("SELECT * FROM write_offs ORDER BY _id").all() as any[];
  const write_offs: WriteOffRecord[] = writeOffsRaw.map((w) => ({
    _id: w._id,
    docNumber: w.docNumber,
    items: JSON.parse(w.items || "[]"),
    totalItemsCount: w.totalItemsCount,
    totalCostAmount: w.totalCostAmount,
    generalReason: w.generalReason,
    ...(w.note !== null ? { note: w.note } : {}),
    authorId: w.authorId,
    authorName: w.authorName,
    authorRole: w.authorRole,
    ...(w.clientWriteOffId !== null ? { clientWriteOffId: w.clientWriteOffId } : {}),
    createdAt: w.createdAt,
  }));

  // 13. Parked Carts
  const parkedRaw = conn.prepare("SELECT * FROM parked_carts ORDER BY _id").all() as any[];
  const parked_carts: ParkedCart[] = parkedRaw.map((c) => ({
    _id: c._id,
    name: c.name,
    ...(c.note !== null ? { note: c.note } : {}),
    registerId: c.registerId,
    registerName: c.registerName,
    cashierId: c.cashierId,
    cashierName: c.cashierName,
    items: JSON.parse(c.items || "[]"),
    subtotal: c.subtotal,
    discountMode: c.discountMode,
    ...(c.selectedPromoId !== null ? { selectedPromoId: c.selectedPromoId } : {}),
    manualDiscountSum: c.manualDiscountSum,
    createdAt: c.createdAt,
    ...(c.updatedAt !== null ? { updatedAt: c.updatedAt } : {}),
  }));

  // 14. Bonus Cards
  const bonusCardsRaw = conn.prepare("SELECT * FROM bonus_cards ORDER BY createdAt DESC").all() as any[];
  const bonus_cards: BonusCard[] = bonusCardsRaw.map((bc) => ({
    _id: bc._id,
    cardNumber: bc.cardNumber,
    customerName: bc.customerName,
    ...(bc.phone !== null ? { phone: bc.phone } : {}),
    ...(bc.telegramId !== null ? { telegramId: bc.telegramId } : {}),
    bonusBalance: bc.bonusBalance ?? 0,
    stampCount: bc.stampCount ?? 0,
    totalSpent: bc.totalSpent ?? 0,
    totalPurchases: bc.totalPurchases ?? 0,
    isActive: Boolean(bc.isActive),
    ...(bc.createdBy !== null ? { createdBy: bc.createdBy } : {}),
    createdAt: bc.createdAt,
    updatedAt: bc.updatedAt,
  }));

  // 15. Bonus Transactions
  const bonusTxRaw = conn.prepare("SELECT * FROM bonus_transactions ORDER BY createdAt DESC").all() as any[];
  const bonus_transactions: BonusTransaction[] = bonusTxRaw.map((bt) => ({
    _id: bt._id,
    cardId: bt.cardId,
    cardNumber: bt.cardNumber,
    ...(bt.saleId !== null ? { saleId: bt.saleId } : {}),
    ...(bt.receiptNumber !== null ? { receiptNumber: bt.receiptNumber } : {}),
    type: bt.type,
    amount: bt.amount ?? 0,
    stampsDelta: bt.stampsDelta ?? 0,
    balanceAfter: bt.balanceAfter ?? 0,
    ...(bt.note !== null ? { note: bt.note } : {}),
    ...(bt.cashierId !== null ? { cashierId: bt.cashierId } : {}),
    ...(bt.cashierName !== null ? { cashierName: bt.cashierName } : {}),
    createdAt: bt.createdAt,
  }));

  return {
    users,
    registers,
    products,
    sales,
    goods_receipts,
    audit_logs,
    settings,
    discounts,
    parked_carts,
    inventory_ledger,
    returns,
    write_offs,
    shifts,
    bonus_cards,
    bonus_transactions,
  };
}

export function saveStoreToSqlite(store: LocalStoreData, db?: DatabaseSync): void {
  const conn = db || getSqliteDatabase();

  if (isTestExecutionMode() && !db) {
    const activeTarget = path.normalize(getSqliteFilePath()).toLowerCase();
    const prodSqlite = path.normalize(path.join(process.cwd(), "data", "pos_store.db")).toLowerCase();
    if (activeTarget === prodSqlite) {
      throw new Error(
        "XAVFSIZLIK TO‘SIG‘I: Test jarayonida production SQLite bazasiga (pos_store.db) yozish mutlaqo taqiqlangan!"
      );
    }
  }

  conn.exec("PRAGMA foreign_keys = OFF;");
  conn.exec("BEGIN IMMEDIATE TRANSACTION;");

  try {
    const tables = [
      "bonus_transactions", "bonus_cards",
      "users", "registers", "products", "shifts", "sales", "returns",
      "goods_receipts", "audit_logs", "settings", "discounts",
      "inventory_ledger", "write_offs", "parked_carts"
    ];
    for (const t of tables) {
      conn.exec(`DELETE FROM ${t};`);
    }

    // 1. Users
    const insU = conn.prepare("INSERT INTO users VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const u of store.users || []) {
      insU.run(
        u._id, u.name, u.login, u.email ?? null, u.phone ?? null, u.passwordHash ?? "", u.role ?? "KASSIR",
        u.registerId ?? null, u.registerName ?? null, u.canCrossRegisterReturn !== undefined ? (u.canCrossRegisterReturn ? 1 : 0) : null,
        u.isBlocked ? 1 : 0, u.isPendingApproval !== undefined ? (u.isPendingApproval ? 1 : 0) : null,
        u.mustChangePassword ? 1 : 0, u.refreshTokenHash ?? null, u.prevRefreshTokenHash ?? null,
        u.prevRotatedAt ?? null, u.adminUnlockedAt ?? null, u.isEmailVerified !== undefined ? (u.isEmailVerified ? 1 : 0) : null,
        u.verificationCode ?? null, u.verificationCodeExpiresAt ?? null, u.createdAt ?? new Date().toISOString(), u.updatedAt ?? new Date().toISOString()
      );
    }

    // 2. Registers
    const insR = conn.prepare("INSERT INTO registers VALUES (?,?,?,?,?,?)");
    for (const r of store.registers || []) {
      insR.run(r._id, r.name, r.code, r.status ? r.status.toLowerCase() : "active", r.description ?? null, r.createdAt ?? new Date().toISOString());
    }

    // 3. Products (explicit columns for ALTER TABLE safety)
    const insP = conn.prepare(`INSERT INTO products (
      _id, name, sku, barcode, category, size, color, price, cost,
      stock, defectiveStock, quarantineStock, sold, minStock, allowDiscount,
      isBonusStampEligible, createdAt, updatedAt
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const p of store.products || []) {
      insP.run(
        p._id, p.name, p.sku, p.barcode, p.category, p.size, p.color, p.price ?? 0, p.cost ?? 0,
        p.stock ?? 0, p.defectiveStock ?? null, p.quarantineStock ?? null, p.sold ?? 0, p.minStock ?? 5,
        p.allowDiscount !== undefined ? (p.allowDiscount ? 1 : 0) : null,
        p.isBonusStampEligible !== undefined ? (p.isBonusStampEligible ? 1 : 0) : 0,
        p.createdAt ?? new Date().toISOString(), p.updatedAt ?? new Date().toISOString()
      );
    }

    // 4. Shifts
    const insS = conn.prepare("INSERT INTO shifts VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const s of store.shifts || []) {
      insS.run(
        s._id, s.shiftNumber, s.registerId, s.registerName, s.cashierId, s.cashierName, s.openedAt, s.closedAt ?? null,
        s.status, s.initialCash ?? 0, s.totalSalesCount ?? 0, s.totalSalesAmount ?? 0, s.cashSalesAmount ?? 0, s.cardSalesAmount ?? 0,
        s.clickSalesAmount ?? 0, s.paymeSalesAmount ?? 0, s.splitSalesAmount ?? 0, s.totalReturnsCount ?? 0, s.totalReturnsAmount ?? 0,
        s.cashReturnsAmount ?? 0, s.cardReturnsAmount ?? 0, s.clickReturnsAmount ?? 0, s.paymeReturnsAmount ?? 0, s.totalDiscountsAmount ?? 0,
        s.netRevenue ?? 0, s.cashIn ?? 0, s.cashOut ?? 0, s.cashOperations ? JSON.stringify(s.cashOperations) : null,
        s.expectedCash ?? 0, s.actualCash ?? null, s.difference ?? null, s.differenceNote ?? null,
        s.closeNote ?? null, s.zReportNumber ?? null, s.zReportGeneratedAt ?? null, s.clientShiftId ?? null,
        s.isTest !== undefined ? (s.isTest ? 1 : 0) : null, s.createdAt || s.openedAt, s.updatedAt || s.openedAt
      );
    }

    // 5. Sales (explicit columns for ALTER TABLE safety)
    const insSale = conn.prepare(`INSERT INTO sales (
      _id, receiptNumber, registerId, registerName, cashierId, cashierName, items,
      subtotal, discount, discountId, discountName, discountType,
      discountAuthorId, discountAuthorName, discountReason, total,
      paymentType, paymentStatus, paymentDetails, isReprint, reprintCount, lastReprintedAt,
      shiftId, clientSaleId, isTest, bonusCardId, bonusCardNumber,
      bonusUsed, bonusEarned, freeItemCount, freeItemDiscount, createdAt
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const s of store.sales || []) {
      insSale.run(
        s._id, s.receiptNumber, s.registerId, s.registerName, s.cashierId, s.cashierName, JSON.stringify(s.items || []),
        s.subtotal ?? 0, s.discount ?? 0, s.discountId ?? null, s.discountName ?? null, s.discountType ?? null,
        s.discountAuthorId ?? null, s.discountAuthorName ?? null, s.discountReason ?? null, s.total ?? 0,
        s.paymentType, s.paymentStatus ?? null, s.paymentDetails ? JSON.stringify(s.paymentDetails) : null,
        s.isReprint !== undefined ? (s.isReprint ? 1 : 0) : null, s.reprintCount ?? null, s.lastReprintedAt ?? null,
        s.shiftId ?? null, s.clientSaleId ?? null, s.isTest !== undefined ? (s.isTest ? 1 : 0) : null,
        s.bonusCardId ?? null, s.bonusCardNumber ?? null, s.bonusUsed ?? 0, s.bonusEarned ?? 0,
        s.freeItemCount ?? 0, s.freeItemDiscount ?? 0, s.createdAt
      );
    }

    // 6. Returns
    const insRet = conn.prepare("INSERT INTO returns VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const r of store.returns || []) {
      insRet.run(
        r._id, r.returnNumber, r.saleId, r.saleReceiptNumber, r.receiptNumber ?? null,
        r.registerId, r.registerName, r.saleRegisterId ?? null, r.saleRegisterName ?? null,
        r.isCrossRegister !== undefined ? (r.isCrossRegister ? 1 : 0) : null, r.cashierId, r.cashierName,
        JSON.stringify(r.items || []), r.totalRefundAmount ?? 0, r.refundMethod, r.refundStatus,
        r.refundReference ?? null, r.originalPaymentType, r.generalReason, r.shiftId ?? null,
        r.clientReturnId ?? null, r.isTest !== undefined ? (r.isTest ? 1 : 0) : null, r.createdAt
      );
    }

    // 7. Goods receipts
    const insGR = conn.prepare("INSERT INTO goods_receipts VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const g of store.goods_receipts || []) {
      insGR.run(
        g._id, g.docNumber, g.invoiceNumber ?? null, g.supplier ?? null, g.receiverId, g.receiverName,
        JSON.stringify(g.items || []), g.totalItems ?? 0, g.status, g.note ?? null, g.createdAt,
        g.corrections ? JSON.stringify(g.corrections) : null
      );
    }

    // 8. Audit logs
    const insAud = conn.prepare("INSERT INTO audit_logs VALUES (?,?,?,?,?,?,?,?,?,?)");
    for (const a of store.audit_logs || []) {
      insAud.run(
        a._id, a.userId, a.userName, a.userRole, a.action, a.entity, a.entityId ?? null,
        a.oldValue ? JSON.stringify(a.oldValue) : null, a.newValue ? JSON.stringify(a.newValue) : null, a.timestamp
      );
    }

    // 9. Settings
    conn.prepare("INSERT INTO settings VALUES (?,?)").run("store_settings", JSON.stringify(store.settings || {}));

    // 10. Discounts
    const insD = conn.prepare("INSERT INTO discounts VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const d of store.discounts || []) {
      insD.run(
        d._id, d.name, d.code ?? null, d.type, d.value, d.minOrderAmount ?? 0, d.maxDiscountAmount ?? null,
        d.excludedProductIds ? JSON.stringify(d.excludedProductIds) : null, d.isActive ? 1 : 0,
        d.createdBy ?? null, d.createdByName ?? null, d.createdAt, d.updatedAt
      );
    }

    // 11. Inventory ledger
    const insL = conn.prepare("INSERT INTO inventory_ledger VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const l of store.inventory_ledger || []) {
      insL.run(
        l._id, l.productId, l.productName, l.sku, l.barcode, l.size, l.color, l.previousStock,
        l.changeQty, l.newStock, l.movementType, l.reason, l.referenceId, l.userId, l.userName, l.userRole, l.createdAt
      );
    }

    // 12. Write offs
    const insWO = conn.prepare("INSERT INTO write_offs VALUES (?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const w of store.write_offs || []) {
      insWO.run(
        w._id, w.docNumber, JSON.stringify(w.items || []), w.totalItemsCount ?? 0, w.totalCostAmount ?? 0,
        w.generalReason, w.note ?? null, w.authorId, w.authorName, w.authorRole, w.clientWriteOffId ?? null, w.createdAt
      );
    }

    // 13. Parked carts
    const insPC = conn.prepare("INSERT INTO parked_carts VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const c of store.parked_carts || []) {
      insPC.run(
        c._id, c.name, c.note ?? null, c.registerId, c.registerName, c.cashierId, c.cashierName,
        JSON.stringify(c.items || []), c.subtotal ?? 0, c.discountMode ?? "none", c.selectedPromoId ?? null,
        c.manualDiscountSum ?? 0, c.createdAt, c.updatedAt ?? null
      );
    }

    // 14. Bonus Cards
    const insBC = conn.prepare(`INSERT INTO bonus_cards (
      _id, cardNumber, customerName, phone, telegramId, bonusBalance, stampCount,
      totalSpent, totalPurchases, isActive, createdBy, createdAt, updatedAt
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const bc of store.bonus_cards || []) {
      insBC.run(
        bc._id, bc.cardNumber, bc.customerName, bc.phone ?? null, bc.telegramId ?? null,
        bc.bonusBalance ?? 0, bc.stampCount ?? 0, bc.totalSpent ?? 0, bc.totalPurchases ?? 0,
        bc.isActive !== undefined ? (bc.isActive ? 1 : 0) : 1, bc.createdBy ?? null,
        bc.createdAt ?? new Date().toISOString(), bc.updatedAt ?? new Date().toISOString()
      );
    }

    // 15. Bonus Transactions
    const insBT = conn.prepare(`INSERT INTO bonus_transactions (
      _id, cardId, cardNumber, saleId, receiptNumber, type, amount, stampsDelta,
      balanceAfter, note, cashierId, cashierName, createdAt
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    for (const bt of store.bonus_transactions || []) {
      insBT.run(
        bt._id, bt.cardId, bt.cardNumber, bt.saleId ?? null, bt.receiptNumber ?? null,
        bt.type, bt.amount ?? 0, bt.stampsDelta ?? 0, bt.balanceAfter ?? 0,
        bt.note ?? null, bt.cashierId ?? null, bt.cashierName ?? null,
        bt.createdAt ?? new Date().toISOString()
      );
    }

    conn.exec("COMMIT;");
  } catch (err) {
    conn.exec("ROLLBACK;");
    throw err;
  } finally {
    conn.exec("PRAGMA foreign_keys = ON;");
  }
}
