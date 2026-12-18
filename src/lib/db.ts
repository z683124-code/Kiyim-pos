import { MongoClient, Db } from "mongodb";
import dns from "node:dns";
import fs from "fs";
import path from "path";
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
  InventoryLedgerMovementType,
  UserRole,
  CashShift,
  AnalyticsSummary,
  BonusCard,
  BonusTransaction,
} from "@/types";

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/kiyim_pos";
const DEFAULT_DB_NAME = "kiyim_pos";

function getMongoDbName(): string {
  const envName = process.env.MONGODB_DB_NAME;
  return envName && envName.trim() !== "" ? envName.trim() : DEFAULT_DB_NAME;
}

export function redactMongoErrorReason(rawMessage: string): string {
  return String(rawMessage || "Unknown error")
    .replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, "[REDACTED_URI]")
    .replace(/[a-z0-9._%+-]+:[^@\s]+@[^\s]+/gi, "[REDACTED_CREDS]")
    .replace(/[a-z0-9.-]+\.mongodb\.net(?::\d+)?/gi, "[REDACTED_HOST]")
    .replace(/\[(?:[0-9a-f:]+)\](?::\d+)?/gi, "[REDACTED_IP]")
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, "[REDACTED_IP]")
    .replace(/(?:[0-9a-f]{1,4}:){2,7}:?(?:[0-9a-f]{1,4}:?){1,6}/gi, "[REDACTED_IP]");
}

export interface SafeMongoServerDiag {
  type: string;
  error: {
    name: string;
    code: string | number;
    reason: string;
  } | null;
}

export interface SafeMongoDiagnostics {
  name: string;
  code: string | number;
  reason: string;
  cause: {
    name: string;
    code: string | number;
    reason: string;
  } | null;
  serversCount: number;
  servers: SafeMongoServerDiag[];
}

export function extractSafeMongoDiagnostics(err: any): SafeMongoDiagnostics {
  const causeRaw = err?.cause;
  const cause = causeRaw
    ? {
        name: String(causeRaw?.name || "Error"),
        code: causeRaw?.code ?? "NONE",
        reason: redactMongoErrorReason(String(causeRaw?.message || "Unknown cause")),
      }
    : null;

  const servers: SafeMongoServerDiag[] = [];
  const serversMap = err?.reason?.servers;
  if (serversMap && typeof serversMap.values === "function") {
    for (const srv of serversMap.values()) {
      const srvErr = srv?.error;
      servers.push({
        type: String(srv?.type || "Unknown"),
        error: srvErr
          ? {
              name: String(srvErr?.name || "Error"),
              code: srvErr?.code ?? "NONE",
              reason: redactMongoErrorReason(String(srvErr?.message || "Unknown server error")),
            }
          : null,
      });
    }
  }

  return {
    name: String(err?.name || "Error"),
    code: err?.code ?? "NONE",
    reason: redactMongoErrorReason(String(err?.message || "Unknown error")),
    cause,
    serversCount: servers.length,
    servers,
  };
}

let lastDnsDiagAt = 0;
const DNS_DIAG_COOLDOWN_MS = 30000;
const DNS_DIAG_TIMEOUT_MS = 3000;

export interface SafeDnsDiagnosticResult {
  skipped?: boolean;
  srvMs: number;
  srvCount: number;
  srvErrCode: string | null;
  txtMs: number;
  txtCount: number;
  txtErrCode: string | null;
}

export async function runSafeMongoDnsDiagnostic(
  uri: string,
  resolver: {
    resolveSrv: (name: string) => Promise<any[]>;
    resolveTxt: (name: string) => Promise<any[]>;
  } = dns.promises,
  options?: { bypassCooldown?: boolean; timeoutMs?: number }
): Promise<SafeDnsDiagnosticResult> {
  const now = Date.now();
  if (!options?.bypassCooldown && now - lastDnsDiagAt < DNS_DIAG_COOLDOWN_MS) {
    return { skipped: true, srvMs: 0, srvCount: 0, srvErrCode: null, txtMs: 0, txtCount: 0, txtErrCode: null };
  }
  if (!options?.bypassCooldown) {
    lastDnsDiagAt = now;
  }

  let host = "";
  try {
    if (uri.startsWith("mongodb+srv://")) {
      host = new URL(uri.replace("mongodb+srv://", "https://")).hostname;
    }
  } catch {
    host = "";
  }

  if (!host) {
    return { skipped: true, srvMs: 0, srvCount: 0, srvErrCode: "INVALID_SRV_URI", txtMs: 0, txtCount: 0, txtErrCode: "INVALID_SRV_URI" };
  }

  const timeoutMs = options?.timeoutMs ?? DNS_DIAG_TIMEOUT_MS;
  const withTimeout = <T,>(p: Promise<T>): Promise<T> =>
    Promise.race([
      p,
      new Promise<T>((_, rej) =>
        setTimeout(() => rej(Object.assign(new Error("DNS_TIMEOUT"), { code: "ETIMEOUT" })), timeoutMs)
      ),
    ]);

  const srvStart = Date.now();
  let srvCount = 0;
  let srvErrCode: string | null = null;
  try {
    const res = await withTimeout(resolver.resolveSrv(`_mongodb._tcp.${host}`));
    srvCount = Array.isArray(res) ? res.length : 0;
  } catch (e: any) {
    srvErrCode = String(e?.code || e?.name || "DNS_SRV_ERR");
  }
  const srvMs = Date.now() - srvStart;

  const txtStart = Date.now();
  let txtCount = 0;
  let txtErrCode: string | null = null;
  try {
    const res = await withTimeout(resolver.resolveTxt(host));
    txtCount = Array.isArray(res) ? res.length : 0;
  } catch (e: any) {
    txtErrCode = String(e?.code || e?.name || "DNS_TXT_ERR");
  }
  const txtMs = Date.now() - txtStart;

  return { srvMs, srvCount, srvErrCode, txtMs, txtCount, txtErrCode };
}

import { isDemoReadOnly, isVercelEnvironment } from "./demo-guard";

let mongoClient: MongoClient | null = null;
let mongoDb: Db | null = null;
let isMongoConnected = false;
let mongoConnectionAttempted = false;
let mongoConnectPromise: Promise<{ isMongoConnected: boolean; mongoDb: Db | null }> | null = null;

// Storage foundation (Desktop & Web modes)
import {
  isDesktopMode,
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
  isSqliteAvailable,
  getSqliteDatabase,
  getSqliteFilePath,
  exportSqliteToJson,
  saveStoreToSqlite,
} from "./sqlite-store";

export { isDesktopMode, getDataDirectory, isSqliteAvailable, getSqliteDatabase, getSqliteFilePath, exportSqliteToJson, saveStoreToSqlite };
export function getDataFilePath(): string {
  return getStoreFilePath();
}

function parseAndValidateStoreContent(content: string, sourceName: string): LocalStoreData {
  if (!content || typeof content !== "string" || !content.trim()) {
    throw new Error(`${sourceName}: Fayl bo‘sh yoki yaroqsiz formatda`);
  }
  const parsed = JSON.parse(content);
  if (!parsed || typeof parsed !== "object") {
    throw new Error(`${sourceName}: JSON ildiz obyekti emas`);
  }
  if (!Array.isArray(parsed.users) || !Array.isArray(parsed.products) || !Array.isArray(parsed.sales)) {
    throw new Error(`${sourceName}: Kritik jadvallar (users, products, sales) mavjud emas yoki massiv emas`);
  }
  if (!parsed.registers) parsed.registers = [];
  if (!parsed.goods_receipts) parsed.goods_receipts = [];
  if (!parsed.audit_logs) parsed.audit_logs = [];
  if (!parsed.discounts) parsed.discounts = [];
  if (!parsed.parked_carts) parsed.parked_carts = [];
  if (!parsed.returns) parsed.returns = [];
  if (!parsed.write_offs) parsed.write_offs = [];
  if (!parsed.inventory_ledger) parsed.inventory_ledger = [];
  if (!parsed.shifts) parsed.shifts = [];
  if (!parsed.bonus_cards) parsed.bonus_cards = [];
  if (!parsed.bonus_transactions) parsed.bonus_transactions = [];
  if (!parsed.settings) parsed.settings = defaultSettings;
  if (parsed.settings) {
    if (parsed.settings.allowCashierDiscount === undefined) parsed.settings.allowCashierDiscount = false;
    if (parsed.settings.maxCashierDiscountPercent === undefined) parsed.settings.maxCashierDiscountPercent = 10;
    if (parsed.settings.maxCashierDiscountFixed === undefined) parsed.settings.maxCashierDiscountFixed = 50000;
    if (parsed.settings.allowCashierCrossRegisterReturns === undefined) parsed.settings.allowCashierCrossRegisterReturns = false;
  }
  return parsed as LocalStoreData;
}

function readLocalStore(): LocalStoreData {
  if (process.env.STORAGE_DRIVER !== "json" && isSqliteAvailable()) {
    const sqliteDb = getSqliteDatabase();
    return exportSqliteToJson(sqliteDb);
  }

  const activeDataDir = getDataDirectory();
  if (!fs.existsSync(activeDataDir)) {
    fs.mkdirSync(activeDataDir, { recursive: true });
  }
  const targetFile = getDataFilePath();
  const bakFile = targetFile + ".bak";

  // 1. Agar targetFile mavjud bo'lmasa, lekin zaxira (.bak) mavjud bo'lsa -> zaxiradan tiklaymiz
  if (!fs.existsSync(targetFile)) {
    if (fs.existsSync(bakFile)) {
      try {
        const bakContent = fs.readFileSync(bakFile, "utf8");
        const restored = parseAndValidateStoreContent(bakContent, "Rolling Backup");
        console.warn(`[DBStore] DIQQAT: Asosiy baza (${targetFile}) topilmadi! Tizim zaxira nusxasidan (${bakFile}) avtomatik tiklandi.`);
        fs.copyFileSync(bakFile, targetFile);
        return restored;
      } catch (bakErr: any) {
        throw new Error(
          `FATAL XATOLIK: Asosiy baza (${targetFile}) topilmadi va zaxira nusxasi (${bakFile}) ham buzilgan (${bakErr.message})! Ma'lumotlar xavfsizligi uchun tizim to'xtatildi.`
        );
      }
    }

    // 2. Desktop Mode: Yangi xaridor o'rnatganda toza boshlang'ich baza yaratish (hech qachon eski production nusxasi ko'chirilmaydi)
    if (isDesktopMode()) {
      const cleanStore = generateCleanCustomerStore();
      writeLocalStore(cleanStore);
      return cleanStore;
    }

    // 3. Yangi o'rnatish holati (faqat na target, na backup mavjud bo'lganda)
    const prodStore = path.join(activeDataDir, "pos_store.json");
    if (targetFile.endsWith("pos_store.test.json") && fs.existsSync(prodStore)) {
      fs.copyFileSync(prodStore, targetFile);
      const testContent = fs.readFileSync(targetFile, "utf8");
      return parseAndValidateStoreContent(testContent, "Test Baseline");
    }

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
    writeLocalStore(init);
    return init;
  }

  // 3. targetFile mavjud bo'lsa, uni o'qish va validatsiya qilish
  try {
    const content = fs.readFileSync(targetFile, "utf8");
    return parseAndValidateStoreContent(content, "Asosiy Baza");
  } catch (readErr: any) {
    console.error(`[DBStore] DIQQAT: Asosiy baza (${targetFile}) shikastlangan yoki o‘qib bo‘lmadi:`, readErr.message);

    // 4. Asosiy baza shikastlangan bo'lsa, rolling backup mavjudligini tekshiramiz
    if (fs.existsSync(bakFile)) {
      try {
        const bakContent = fs.readFileSync(bakFile, "utf8");
        const restored = parseAndValidateStoreContent(bakContent, "Rolling Backup");
        console.warn(`[DBStore] MUVAFFAQIYAT: Shikastlangan baza o'rniga sog'lom zaxira nusxasi (${bakFile}) dan tiklandi.`);

        // Shikastlangan faylni tahlil uchun vaqt tamg'asi bilan arxivlaymiz
        try {
          fs.copyFileSync(targetFile, targetFile + `.corrupted_${Date.now()}`);
        } catch {}

        // Sog'lom zaxira bilan tiklaymiz
        fs.copyFileSync(bakFile, targetFile);
        return restored;
      } catch (bakErr: any) {
        console.error(`[DBStore] KRITIK: Zaxira nusxasi (${bakFile}) ham shikastlangan:`, bakErr.message);
      }
    }

    // 5. Agar zaxira bo'lmasa yoki u ham shikastlangan bo'lsa:
    // MUTLAQO BO'SH BAZA QAYTARILMAYDI! Tizim administrator xavfsizligi uchun xato tashlaydi
    throw new Error(
      `FATAL XATOLIK: Ma'lumotlar bazasi (${targetFile}) shikastlangan va sog‘lom zaxira nusxasi (backup) mavjud emas! Ma'lumotlar yo'qolishining oldini olish uchun yozuv to'xtatildi. Administrator zaxira nusxasini qo'lda tiklashi shart.`
    );
  }
}

function writeLocalStore(data: LocalStoreData) {
  const activeDataDir = getDataDirectory();
  if (!fs.existsSync(activeDataDir)) {
    fs.mkdirSync(activeDataDir, { recursive: true });
  }
  const targetFile = getDataFilePath();
  const tmpFile = targetFile + ".tmp";
  const bakFile = targetFile + ".bak";

  const isTestExecution =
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
      ));

  if (isTestExecution) {
    const normalizedTarget = path.normalize(targetFile).toLowerCase();
    const normalizedProd = path.normalize(path.join(activeDataDir, "pos_store.json")).toLowerCase();
    if (normalizedTarget === normalizedProd) {
      throw new Error(
        "XAVFSIZLIK TO‘SIG‘I: Test jarayonida production bazaga (pos_store.json) yozish mutlaqo taqiqlangan!"
      );
    }
  }

  // 1. Primary ACID storage: SQLite (WAL + synchronous = FULL)
  if (process.env.STORAGE_DRIVER !== "json" && isSqliteAvailable()) {
    const sqliteDb = getSqliteDatabase();
    saveStoreToSqlite(data, sqliteDb);
  }

  // 1. JSON serializatsiya
  const jsonString = JSON.stringify(data, null, 2);

  // 2. Vaqtinchalik .tmp faylga yozish va fsync orqali diskka to'liq tushirish
  const fd = fs.openSync(tmpFile, "w");
  try {
    fs.writeSync(fd, jsonString, 0, "utf8");
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }

  // 3. Yangi .tmp faylni qayta o'qib qat'iy validatsiyadan o'tkazish
  const tmpContent = fs.readFileSync(tmpFile, "utf8");
  parseAndValidateStoreContent(tmpContent, "Yozilayotgan .tmp");

  // 4. Rolling backup: agar mavjud targetFile sog'lom bo'lsa, almashtirishdan oldin .bak ga saqlaymiz
  if (fs.existsSync(targetFile)) {
    try {
      const currentTargetContent = fs.readFileSync(targetFile, "utf8");
      // Faqat validatsiyadan o'tgan sog'lom fayldan backup olinadi
      parseAndValidateStoreContent(currentTargetContent, "Current Target for Backup");
      fs.copyFileSync(targetFile, bakFile);
    } catch {
      // Agar mavjud targetFile allaqachon shikastlangan bo'lsa, mavjud .bak ni saqlab qolamiz (ustiga axlat yozmaymiz)
    }
  }

  // 5. Windows va NTFS ga mos xavfsiz atomik almashtirish
  try {
    fs.renameSync(tmpFile, targetFile);
  } catch (renameErr) {
    // Agar Windows fayl qulfi sababli renameSync vaqtinchalik xato bersa, copyFileSync orqali almashtiramiz
    try {
      fs.copyFileSync(tmpFile, targetFile);
      try {
        fs.unlinkSync(tmpFile);
      } catch {}
    } catch (copyErr) {
      throw new Error(
        `XAVFSIZLIK TO‘SIG‘I: Bazani xavfsiz almashtirishda xatolik: ${(renameErr as Error).message}; ${(copyErr as Error).message}`
      );
    }
  }

  // 6. Rolling backup: muvaffaqiyatli va validatsiyadan o'tgan yozuvdan so'ng zaxira nusxasini yangilash
  try {
    fs.copyFileSync(targetFile, bakFile);
  } catch {}
}

export async function getDatabase() {
  if (isMongoConnected && mongoDb) {
    return { isMongoConnected, mongoDb };
  }

  const isVercel = isVercelEnvironment();

  // Desktop / localhost: after one failed attempt, fall back to local SQLite/JSON
  if (!isVercel && mongoConnectionAttempted) {
    return { isMongoConnected: false, mongoDb: null };
  }

  // Single-flight lock: prevent parallel duplicate connections on concurrent requests
  if (mongoConnectPromise) {
    return mongoConnectPromise;
  }

  mongoConnectPromise = (async () => {
    const uri = process.env.MONGODB_URI || (isVercel ? "" : MONGODB_URI);

    if (isVercel && !uri) {
      throw new Error(
        "CRITICAL: Vercel muhitida MONGODB_URI sozlanmagan. SQLite/JSON fallback o‘chirilgan."
      );
    }

    const connectStartedAt = Date.now();
    const dbName = getMongoDbName();
    console.info(
      `[MongoDB] Connecting (db=${dbName}, vercel=${isVercel}, demoReadOnly=${isDemoReadOnly()})...`
    );

    try {
      const client = new MongoClient(uri, {
        serverSelectionTimeoutMS: 8000,
        connectTimeoutMS: 8000,
        family: 4,
      });
      await client.connect();
      const db = client.db(dbName);

      // Seed initial registers/products only in non-demo or non-read-only mode
      if (!isDemoReadOnly()) {
        const regCount = await db.collection("registers").countDocuments();
        if (regCount === 0) {
          await db.collection("registers").insertMany(defaultRegisters as any);
        }
        const prodCount = await db.collection("products").countDocuments();
        if (prodCount === 0) {
          await db.collection("products").insertMany(defaultProducts as any);
        }
        const settCount = await db.collection("settings").countDocuments();
        if (settCount === 0) {
          await db.collection("settings").insertOne({ _id: "global" as any, ...defaultSettings });
        }
        const userCount = await db.collection("users").countDocuments();
        if (userCount === 0 && !isVercel) {
          const localUsers = readLocalStore().users;
          if (localUsers.length > 0) {
            await db.collection("users").insertMany(localUsers as any);
          }
        }
      }

      mongoClient = client;
      mongoDb = db;
      isMongoConnected = true;
      mongoConnectionAttempted = true;
      console.info(
        `[MongoDB] Connected successfully (db=${dbName}, durationMs=${Date.now() - connectStartedAt})`
      );
      return { isMongoConnected: true, mongoDb: db };
    } catch (err: any) {
      isMongoConnected = false;
      mongoClient = null;
      mongoDb = null;

      const durationMs = Date.now() - connectStartedAt;
      const diag = extractSafeMongoDiagnostics(err);

      console.error(
        `[MongoDB] Connection failed (db=${dbName}, durationMs=${durationMs}, name=${diag.name}, code=${diag.code}, reason=${diag.reason}, serversCount=${diag.serversCount}, cause=${JSON.stringify(diag.cause)}, servers=${JSON.stringify(diag.servers)})`
      );

      if (process.env.MONGODB_DNS_DIAGNOSTIC === "true" && uri.startsWith("mongodb+srv://")) {
        try {
          const dnsDiag = await runSafeMongoDnsDiagnostic(uri);
          if (!dnsDiag.skipped) {
            console.info(`[MongoDB DNS Diag] ${JSON.stringify(dnsDiag)}`);
          }
        } catch {}
      }

      if (isVercel) {
        // On Vercel, NEVER cache failure permanently and NEVER fall back to SQLite/JSON
        throw new Error(
          `CRITICAL: Vercel muhitida MongoDB ga ulanib bo‘lmadi (code=${diag.code}, name=${diag.name}). SQLite/JSON fallback o‘chirilgan.`
        );
      }

      mongoConnectionAttempted = true;
      console.warn(
        "MongoDB connection failed or not running; falling back to high-performance local store engine.",
        diag.reason
      );
      return { isMongoConnected: false, mongoDb: null };
    }
  })();

  try {
    return await mongoConnectPromise;
  } finally {
    mongoConnectPromise = null;
  }
}

export class DBStore {
  static async getUsers(): Promise<User[]> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const docs = await mongoDb.collection("users").find({}).toArray();
      return docs.map(d => ({ ...d, _id: String(d._id) })) as unknown as User[];
    }
    return readLocalStore().users;
  }

  static async getUserById(id: string): Promise<User | null> {
    const users = await this.getUsers();
    return users.find(u => u._id === id) || null;
  }

  static async getUserByEmail(email: string): Promise<User | null> {
    const users = await this.getUsers();
    const clean = (email || "").trim().toLowerCase();
    if (!clean) return null;
    return users.find(u => (u.email && u.email.trim().toLowerCase() === clean) || (u.login && u.login.trim().toLowerCase() === clean)) || null;
  }

  static async getUserByPhone(phone: string): Promise<User | null> {
    const users = await this.getUsers();
    const clean = (phone || "").trim();
    if (!clean) return null;
    const digitsOnly = clean.replace(/\D/g, "");
    return (
      users.find((u) => {
        if (!u.phone) return false;
        if (u.phone.trim() === clean) return true;
        const uDigits = u.phone.replace(/\D/g, "");
        if (digitsOnly.length >= 9 && uDigits === digitsOnly) return true;
        if (digitsOnly.length >= 7 && (uDigits.endsWith(digitsOnly) || digitsOnly.endsWith(uDigits))) return true;
        return false;
      }) || null
    );
  }

  static async getUserByIdentifier(identifier: string): Promise<User | null> {
    const users = await this.getUsers();
    const clean = (identifier || "").trim().toLowerCase();
    if (!clean) return null;

    // 1. Check direct login match
    let matched = users.find(u => u.login && u.login.toLowerCase() === clean);
    if (matched) return matched;

    // 2. Check email match
    matched = users.find(u => u.email && u.email.toLowerCase() === clean);
    if (matched) return matched;

    // 3. Check phone match (digits normalization)
    const digitsOnly = clean.replace(/\D/g, "");
    if (digitsOnly.length >= 7) {
      matched = users.find((u) => {
        if (!u.phone) return false;
        const uDigits = u.phone.replace(/\D/g, "");
        return uDigits === digitsOnly || uDigits.endsWith(digitsOnly) || digitsOnly.endsWith(uDigits);
      });
      if (matched) return matched;
    }

    // 4. Fallback for administrator
    if (clean === "admin" || clean === "administrator") {
      matched = users.find((u) => u.role === "ADMIN");
    }

    return matched || null;
  }

  static async getUserByLogin(login: string): Promise<User | null> {
    return this.getUserByIdentifier(login);
  }

  static async updateUserRefreshToken(
    userId: string,
    refreshTokenHash: string | null,
    prevRefreshTokenHash?: string | null,
    prevRotatedAt?: string | null
  ): Promise<void> {
    if (!refreshTokenHash) {
      await this.updateUser(userId, {
        refreshTokenHash: undefined,
        prevRefreshTokenHash: undefined,
        prevRotatedAt: undefined,
      });
    } else {
      await this.updateUser(userId, {
        refreshTokenHash,
        prevRefreshTokenHash: prevRefreshTokenHash || undefined,
        prevRotatedAt: prevRotatedAt || undefined,
      });
    }
  }

  static async updateAdminActivity(userId: string): Promise<void> {
    await this.updateUser(userId, { adminUnlockedAt: new Date().toISOString() });
  }

  static async createUser(user: User): Promise<User> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("users").updateOne(
        { _id: user._id as any },
        { $set: user },
        { upsert: true }
      );
    }
    const store = readLocalStore();
    const existingIdx = store.users.findIndex(
      (u) => u._id === user._id || u.login.toLowerCase() === user.login.toLowerCase()
    );
    if (existingIdx !== -1) {
      store.users[existingIdx] = { ...store.users[existingIdx], ...user };
    } else {
      store.users.push(user);
    }
    writeLocalStore(store);
    return user;
  }

  static async updateUser(id: string, updates: Partial<User>): Promise<User | null> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("users").updateOne({ _id: id as any }, { $set: updates });
      const updated = await mongoDb.collection("users").findOne({ _id: id as any });
      return updated ? ({ ...updated, _id: String(updated._id) } as unknown as User) : null;
    }
    const store = readLocalStore();
    const idx = store.users.findIndex(u => u._id === id);
    if (idx === -1) return null;
    store.users[idx] = { ...store.users[idx], ...updates, updatedAt: new Date().toISOString() };
    writeLocalStore(store);
    return store.users[idx];
  }

  static async deleteUser(id: string): Promise<boolean> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const res = await mongoDb.collection("users").deleteOne({ _id: id as any });
      return res.deletedCount > 0;
    }
    const store = readLocalStore();
    const prevLen = store.users.length;
    store.users = store.users.filter(u => u._id !== id);
    writeLocalStore(store);
    return store.users.length < prevLen;
  }

  static async countUsers(): Promise<number> {
    const users = await this.getUsers();
    return users.length;
  }

  // Registers
  static async getRegisters(): Promise<Register[]> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const docs = await mongoDb.collection("registers").find({}).toArray();
      return docs.map(d => ({ ...d, _id: String(d._id) })) as unknown as Register[];
    }
    return readLocalStore().registers;
  }

  static async getRegisterById(id: string): Promise<Register | null> {
    const regs = await this.getRegisters();
    return regs.find(r => r._id === id) || null;
  }

  // Products
  static async getProducts(): Promise<Product[]> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const docs = await mongoDb.collection("products").find({}).toArray();
      return docs.map(d => ({ ...d, _id: String(d._id) })) as unknown as Product[];
    }
    return readLocalStore().products;
  }

  static async getProductById(id: string): Promise<Product | null> {
    const prods = await this.getProducts();
    return prods.find(p => p._id === id) || null;
  }

  static async getProductByBarcode(barcode: string): Promise<Product | null> {
    const prods = await this.getProducts();
    return prods.find(p => p.barcode === barcode.trim()) || null;
  }

  static async getProductBySku(sku: string): Promise<Product | null> {
    const prods = await this.getProducts();
    return prods.find(p => p.sku.toLowerCase() === sku.trim().toLowerCase()) || null;
  }

  static async findProductVariant(name: string, size: string, color: string): Promise<Product | null> {
    const prods = await this.getProducts();
    return prods.find(p => 
      p.name.trim().toLowerCase() === name.trim().toLowerCase() &&
      p.size.trim().toLowerCase() === size.trim().toLowerCase() &&
      p.color.trim().toLowerCase() === color.trim().toLowerCase()
    ) || null;
  }

  static async createProduct(product: Product): Promise<Product> {
    const existingById = await this.getProductById(product._id);
    if (existingById) {
      throw new Error(`Bunday ID li mahsulot allaqachon mavjud: ${product._id}`);
    }
    if (product.barcode && product.barcode.trim()) {
      const existingBarcode = await this.getProductByBarcode(product.barcode.trim());
      if (existingBarcode) {
        throw new Error(`Ushbu shtrix-kod (${product.barcode}) bilan mahsulot allaqachon mavjud: ${existingBarcode.name}`);
      }
    }
    if (product.sku && product.sku.trim()) {
      const existingSku = await this.getProductBySku(product.sku.trim());
      if (existingSku) {
        throw new Error(`Ushbu artikul (${product.sku}) bilan mahsulot allaqachon mavjud: ${existingSku.name}`);
      }
    }

    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("products").insertOne({ ...product, _id: product._id as any });
      return product;
    }
    const store = readLocalStore();
    store.products.unshift(product);
    writeLocalStore(store);
    return product;
  }

  static async updateProduct(id: string, updates: Partial<Product>): Promise<Product | null> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("products").updateOne({ _id: id as any }, { $set: updates });
      const updated = await mongoDb.collection("products").findOne({ _id: id as any });
      return updated ? ({ ...updated, _id: String(updated._id) } as unknown as Product) : null;
    }
    const store = readLocalStore();
    const idx = store.products.findIndex(p => p._id === id);
    if (idx === -1) return null;
    store.products[idx] = { ...store.products[idx], ...updates, updatedAt: new Date().toISOString() };
    writeLocalStore(store);
    return store.products[idx];
  }

  static async adjustProductStock(id: string, delta: number, soldDelta: number = 0): Promise<Product | null> {
    const prod = await this.getProductById(id);
    if (!prod) return null;
    const newStock = Math.max(0, prod.stock + delta);
    const newSold = Math.max(0, prod.sold + soldDelta);
    return await this.updateProduct(id, { stock: newStock, sold: newSold });
  }

  static async deleteProduct(id: string): Promise<boolean> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const res = await mongoDb.collection("products").deleteOne({ _id: id as any });
      return res.deletedCount > 0;
    }
    const store = readLocalStore();
    const prevLen = store.products.length;
    store.products = store.products.filter(p => p._id !== id);
    writeLocalStore(store);
    return store.products.length < prevLen;
  }

  // Sales
  static async getSales(registerId?: string, options?: { includeTest?: boolean }): Promise<Sale[]> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    let sales: Sale[] = [];
    if (isMongoConnected && mongoDb) {
      const query: any = registerId ? { registerId } : {};
      if (!options?.includeTest) {
        query.isTest = { $ne: true };
      }
      const docs = await mongoDb.collection("sales").find(query).sort({ createdAt: -1 }).toArray();
      sales = docs.map(d => ({ ...d, _id: String(d._id) })) as unknown as Sale[];
    } else {
      sales = readLocalStore().sales;
      if (registerId) {
        sales = sales.filter(s => s.registerId === registerId);
      }
      if (!options?.includeTest) {
        sales = sales.filter(s => s.isTest !== true);
      }
      sales.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return sales;
  }

  static async createSale(sale: Sale): Promise<Sale> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("sales").insertOne({ ...sale, _id: sale._id as any });
    } else {
      const store = readLocalStore();
      store.sales.unshift(sale);
      writeLocalStore(store);
    }
    return sale;
  }

  static async getSaleById(id: string): Promise<Sale | null> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const doc = await mongoDb.collection("sales").findOne({ _id: id as any });
      return doc ? ({ ...doc, _id: String(doc._id) } as unknown as Sale) : null;
    }
    const store = readLocalStore();
    return store.sales.find((s) => s._id === id) || null;
  }

  static async getSaleByClientSaleId(clientSaleId: string): Promise<Sale | null> {
    if (!clientSaleId) return null;
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const doc = await mongoDb.collection("sales").findOne({ clientSaleId: clientSaleId as any });
      return doc ? ({ ...doc, _id: String(doc._id) } as unknown as Sale) : null;
    }
    const store = readLocalStore();
    return store.sales.find((s) => s.clientSaleId === clientSaleId) || null;
  }

  static async updateSale(id: string, updates: Partial<Sale>): Promise<Sale | null> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("sales").updateOne({ _id: id as any }, { $set: updates });
      const doc = await mongoDb.collection("sales").findOne({ _id: id as any });
      return doc ? ({ ...doc, _id: String(doc._id) } as unknown as Sale) : null;
    }
    const store = readLocalStore();
    const idx = store.sales.findIndex((s) => s._id === id);
    if (idx === -1) return null;
    store.sales[idx] = { ...store.sales[idx], ...updates };
    writeLocalStore(store);
    return store.sales[idx];
  }

  // Goods Receipts
  static async getGoodsReceipts(): Promise<GoodsReceipt[]> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    let receipts: GoodsReceipt[] = [];
    if (isMongoConnected && mongoDb) {
      const docs = await mongoDb.collection("goods_receipts").find({}).sort({ createdAt: -1 }).toArray();
      receipts = docs.map(d => ({ ...d, _id: String(d._id) })) as unknown as GoodsReceipt[];
    } else {
      receipts = readLocalStore().goods_receipts;
      receipts.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return receipts;
  }

  static async getGoodsReceiptById(id: string): Promise<GoodsReceipt | null> {
    const receipts = await this.getGoodsReceipts();
    return receipts.find(r => r._id === id) || null;
  }

  static async createGoodsReceipt(receipt: GoodsReceipt): Promise<GoodsReceipt> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("goods_receipts").insertOne({ ...receipt, _id: receipt._id as any });
    } else {
      const store = readLocalStore();
      store.goods_receipts.unshift(receipt);
      writeLocalStore(store);
    }
    return receipt;
  }

  static async updateGoodsReceipt(id: string, updates: Partial<GoodsReceipt>): Promise<GoodsReceipt | null> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("goods_receipts").updateOne({ _id: id as any }, { $set: updates });
      const updated = await mongoDb.collection("goods_receipts").findOne({ _id: id as any });
      return updated ? ({ ...updated, _id: String(updated._id) } as unknown as GoodsReceipt) : null;
    }
    const store = readLocalStore();
    const idx = store.goods_receipts.findIndex(r => r._id === id);
    if (idx === -1) return null;
    store.goods_receipts[idx] = { ...store.goods_receipts[idx], ...updates };
    writeLocalStore(store);
    return store.goods_receipts[idx];
  }

  // Audit Logs
  static async getAuditLogs(): Promise<AuditLog[]> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    let logs: AuditLog[] = [];
    if (isMongoConnected && mongoDb) {
      const docs = await mongoDb.collection("audit_logs").find({}).sort({ timestamp: -1 }).limit(300).toArray();
      logs = docs.map(d => ({ ...d, _id: String(d._id) })) as unknown as AuditLog[];
    } else {
      logs = readLocalStore().audit_logs;
      logs.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    }
    return logs;
  }

  static async logAudit(entry: Omit<AuditLog, "_id" | "timestamp">): Promise<AuditLog> {
    const fullLog: AuditLog = {
      ...entry,
      _id: "log_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
      timestamp: new Date().toISOString(),
    };
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("audit_logs").insertOne({ ...fullLog, _id: fullLog._id as any });
    } else {
      const store = readLocalStore();
      store.audit_logs.unshift(fullLog);
      if (store.audit_logs.length > 1000) {
        store.audit_logs = store.audit_logs.slice(0, 1000);
      }
      writeLocalStore(store);
    }
    return fullLog;
  }

  // Settings
  static async getSettings(): Promise<StoreSettings> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const doc = await mongoDb.collection("settings").findOne({ _id: "global" as any });
      if (doc) {
        return {
          storeName: doc.storeName || defaultSettings.storeName,
          lowStockThreshold: doc.lowStockThreshold ?? defaultSettings.lowStockThreshold,
          showReceiptModal: doc.showReceiptModal ?? defaultSettings.showReceiptModal,
          currency: doc.currency || defaultSettings.currency,
        };
      }
    }
    return readLocalStore().settings;
  }

  static async updateSettings(updates: Partial<StoreSettings>): Promise<StoreSettings> {
    const current = await this.getSettings();
    const merged = { ...current, ...updates };
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("settings").updateOne(
        { _id: "global" as any },
        { $set: merged },
        { upsert: true }
      );
    } else {
      const store = readLocalStore();
      store.settings = merged;
      writeLocalStore(store);
    }
    return merged;
  }

  // Discounts
  static async getDiscounts(): Promise<Discount[]> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const docs = await mongoDb.collection("discounts").find({}).toArray();
      return docs.map((d) => ({ ...d, _id: String(d._id) })) as unknown as Discount[];
    }
    const store = readLocalStore();
    return store.discounts || [];
  }

  static async getDiscountById(id: string): Promise<Discount | null> {
    const discounts = await this.getDiscounts();
    return discounts.find((d) => d._id === id) || null;
  }

  static async getDiscountByCode(code: string): Promise<Discount | null> {
    const discounts = await this.getDiscounts();
    const clean = (code || "").trim().toUpperCase();
    if (!clean) return null;
    return discounts.find((d) => d.code && d.code.toUpperCase() === clean) || null;
  }

  static async createDiscount(discount: Discount): Promise<Discount> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("discounts").insertOne({ ...discount, _id: discount._id as any });
    } else {
      const store = readLocalStore();
      if (!store.discounts) store.discounts = [];
      store.discounts.push(discount);
      writeLocalStore(store);
    }
    return discount;
  }

  static async updateDiscount(id: string, updates: Partial<Discount>): Promise<Discount | null> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    const now = new Date().toISOString();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("discounts").updateOne({ _id: id as any }, { $set: { ...updates, updatedAt: now } });
      const doc = await mongoDb.collection("discounts").findOne({ _id: id as any });
      return doc ? ({ ...doc, _id: String(doc._id) } as unknown as Discount) : null;
    } else {
      const store = readLocalStore();
      if (!store.discounts) store.discounts = [];
      const idx = store.discounts.findIndex((d) => d._id === id);
      if (idx === -1) return null;
      store.discounts[idx] = { ...store.discounts[idx], ...updates, updatedAt: now };
      writeLocalStore(store);
      return store.discounts[idx];
    }
  }

  static async deleteDiscount(id: string): Promise<boolean> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const res = await mongoDb.collection("discounts").deleteOne({ _id: id as any });
      return (res.deletedCount || 0) > 0;
    } else {
      const store = readLocalStore();
      if (!store.discounts) store.discounts = [];
      const before = store.discounts.length;
      store.discounts = store.discounts.filter((d) => d._id !== id);
      writeLocalStore(store);
      return store.discounts.length < before;
    }
  }

  // Parked Carts (Hold / Park Carts)
  static async getParkedCarts(query?: { cashierId?: string; registerId?: string }): Promise<ParkedCart[]> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const filter: any = {};
      if (query?.cashierId) filter.cashierId = query.cashierId;
      if (query?.registerId) filter.registerId = query.registerId;
      const docs = await mongoDb.collection("parked_carts").find(filter).sort({ createdAt: -1 }).toArray();
      return docs.map((d) => ({ ...d, _id: String(d._id) })) as unknown as ParkedCart[];
    }
    const store = readLocalStore();
    let carts = store.parked_carts || [];
    if (query?.cashierId) {
      carts = carts.filter((c) => c.cashierId === query.cashierId);
    }
    if (query?.registerId) {
      carts = carts.filter((c) => c.registerId === query.registerId);
    }
    return carts.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  static async getParkedCartById(id: string): Promise<ParkedCart | null> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const doc = await mongoDb.collection("parked_carts").findOne({ _id: id as any });
      return doc ? ({ ...doc, _id: String(doc._id) } as unknown as ParkedCart) : null;
    }
    const store = readLocalStore();
    return (store.parked_carts || []).find((c) => c._id === id) || null;
  }

  static async createParkedCart(cart: ParkedCart): Promise<ParkedCart> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("parked_carts").insertOne({ ...cart, _id: cart._id as any });
    } else {
      const store = readLocalStore();
      if (!store.parked_carts) store.parked_carts = [];
      store.parked_carts.push(cart);
      writeLocalStore(store);
    }
    return cart;
  }

  static async updateParkedCart(id: string, updates: Partial<ParkedCart>): Promise<ParkedCart | null> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    const now = new Date().toISOString();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("parked_carts").updateOne({ _id: id as any }, { $set: { ...updates, updatedAt: now } });
      const doc = await mongoDb.collection("parked_carts").findOne({ _id: id as any });
      return doc ? ({ ...doc, _id: String(doc._id) } as unknown as ParkedCart) : null;
    } else {
      const store = readLocalStore();
      if (!store.parked_carts) store.parked_carts = [];
      const idx = store.parked_carts.findIndex((c) => c._id === id);
      if (idx === -1) return null;
      store.parked_carts[idx] = { ...store.parked_carts[idx], ...updates, updatedAt: now };
      writeLocalStore(store);
      return store.parked_carts[idx];
    }
  }

  static async deleteParkedCart(id: string): Promise<boolean> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const res = await mongoDb.collection("parked_carts").deleteOne({ _id: id as any });
      return (res.deletedCount || 0) > 0;
    } else {
      const store = readLocalStore();
      if (!store.parked_carts) store.parked_carts = [];
      const before = store.parked_carts.length;
      store.parked_carts = store.parked_carts.filter((c) => c._id !== id);
      writeLocalStore(store);
      return store.parked_carts.length < before;
    }
  }

  // ==========================================
  // STAGE 6: RETURNS
  // ==========================================
  static async getReturns(filter?: { saleId?: string; dateFrom?: string; dateTo?: string; cashierId?: string; includeTest?: boolean }): Promise<ReturnRecord[]> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    let returns: ReturnRecord[] = [];
    if (isMongoConnected && mongoDb) {
      const q: any = {};
      if (filter?.saleId) q.saleId = filter.saleId;
      if (filter?.cashierId) q.cashierId = filter.cashierId;
      if (!filter?.includeTest) q.isTest = { $ne: true };
      if (filter?.dateFrom || filter?.dateTo) {
        q.createdAt = {};
        if (filter.dateFrom) q.createdAt.$gte = filter.dateFrom;
        if (filter.dateTo) q.createdAt.$lte = filter.dateTo;
      }
      const docs = await mongoDb.collection("returns").find(q).sort({ createdAt: -1 }).toArray();
      returns = docs.map(d => ({ ...d, _id: String(d._id) })) as unknown as ReturnRecord[];
    } else {
      const store = readLocalStore();
      returns = [...(store.returns || [])];
      if (filter?.saleId) returns = returns.filter(r => r.saleId === filter.saleId);
      if (filter?.cashierId) returns = returns.filter(r => r.cashierId === filter.cashierId);
      if (!filter?.includeTest) returns = returns.filter(r => r.isTest !== true);
      if (filter?.dateFrom) returns = returns.filter(r => r.createdAt >= filter.dateFrom!);
      if (filter?.dateTo) returns = returns.filter(r => r.createdAt <= filter.dateTo!);
      returns.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return returns;
  }

  static async getReturnById(id: string): Promise<ReturnRecord | null> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const doc = await mongoDb.collection("returns").findOne({ _id: id as any });
      return doc ? ({ ...doc, _id: String(doc._id) } as unknown as ReturnRecord) : null;
    }
    const store = readLocalStore();
    return (store.returns || []).find((r) => r._id === id) || null;
  }

  static async getReturnByReturnNumber(returnNumber: string): Promise<ReturnRecord | null> {
    if (!returnNumber) return null;
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const doc = await mongoDb.collection("returns").findOne({ returnNumber: returnNumber as any });
      return doc ? ({ ...doc, _id: String(doc._id) } as unknown as ReturnRecord) : null;
    }
    const store = readLocalStore();
    return (store.returns || []).find((r) => r.returnNumber.toLowerCase() === returnNumber.toLowerCase()) || null;
  }

  static async getReturnByClientReturnId(clientReturnId: string): Promise<ReturnRecord | null> {
    if (!clientReturnId) return null;
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const doc = await mongoDb.collection("returns").findOne({ clientReturnId: clientReturnId as any });
      return doc ? ({ ...doc, _id: String(doc._id) } as unknown as ReturnRecord) : null;
    }
    const store = readLocalStore();
    return (store.returns || []).find((r) => r.clientReturnId === clientReturnId) || null;
  }

  static async getReturnsBySaleId(saleId: string): Promise<ReturnRecord[]> {
    return this.getReturns({ saleId });
  }

  static async createReturn(record: ReturnRecord): Promise<ReturnRecord> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("returns").insertOne({ ...record, _id: record._id as any });
    } else {
      const store = readLocalStore();
      if (!store.returns) store.returns = [];
      store.returns.unshift(record);
      writeLocalStore(store);
    }
    return record;
  }

  // ==========================================
  // STAGE 6: WRITE-OFFS (HISOBDAN CHIQARISH)
  // ==========================================
  static async getWriteOffs(filter?: { dateFrom?: string; dateTo?: string; authorId?: string }): Promise<WriteOffRecord[]> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    let records: WriteOffRecord[] = [];
    if (isMongoConnected && mongoDb) {
      const q: any = {};
      if (filter?.authorId) q.authorId = filter.authorId;
      if (filter?.dateFrom || filter?.dateTo) {
        q.createdAt = {};
        if (filter.dateFrom) q.createdAt.$gte = filter.dateFrom;
        if (filter.dateTo) q.createdAt.$lte = filter.dateTo;
      }
      const docs = await mongoDb.collection("write_offs").find(q).sort({ createdAt: -1 }).toArray();
      records = docs.map(d => ({ ...d, _id: String(d._id) })) as unknown as WriteOffRecord[];
    } else {
      const store = readLocalStore();
      records = [...(store.write_offs || [])];
      if (filter?.authorId) records = records.filter(w => w.authorId === filter.authorId);
      if (filter?.dateFrom) records = records.filter(w => w.createdAt >= filter.dateFrom!);
      if (filter?.dateTo) records = records.filter(w => w.createdAt <= filter.dateTo!);
      records.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return records;
  }

  static async getWriteOffById(id: string): Promise<WriteOffRecord | null> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const doc = await mongoDb.collection("write_offs").findOne({ _id: id as any });
      return doc ? ({ ...doc, _id: String(doc._id) } as unknown as WriteOffRecord) : null;
    }
    const store = readLocalStore();
    return (store.write_offs || []).find((w) => w._id === id) || null;
  }

  static async getWriteOffByClientWriteOffId(clientWriteOffId: string): Promise<WriteOffRecord | null> {
    if (!clientWriteOffId) return null;
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const doc = await mongoDb.collection("write_offs").findOne({ clientWriteOffId: clientWriteOffId as any });
      return doc ? ({ ...doc, _id: String(doc._id) } as unknown as WriteOffRecord) : null;
    }
    const store = readLocalStore();
    return (store.write_offs || []).find((w) => w.clientWriteOffId === clientWriteOffId) || null;
  }

  static async createWriteOff(record: WriteOffRecord): Promise<WriteOffRecord> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("write_offs").insertOne({ ...record, _id: record._id as any });
    } else {
      const store = readLocalStore();
      if (!store.write_offs) store.write_offs = [];
      store.write_offs.unshift(record);
      writeLocalStore(store);
    }
    return record;
  }

  // ==========================================
  // STAGE 6: INVENTORY LEDGER (OMBOR HARAKATLARI)
  // ==========================================
  static async getInventoryLedger(filter?: {
    productId?: string;
    movementType?: string;
    dateFrom?: string;
    dateTo?: string;
    userId?: string;
  }): Promise<InventoryLedgerEntry[]> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    let entries: InventoryLedgerEntry[] = [];
    if (isMongoConnected && mongoDb) {
      const q: any = {};
      if (filter?.productId) q.productId = filter.productId;
      if (filter?.movementType) q.movementType = filter.movementType;
      if (filter?.userId) q.userId = filter.userId;
      if (filter?.dateFrom || filter?.dateTo) {
        q.createdAt = {};
        if (filter.dateFrom) q.createdAt.$gte = filter.dateFrom;
        if (filter.dateTo) q.createdAt.$lte = filter.dateTo;
      }
      const docs = await mongoDb.collection("inventory_ledger").find(q).sort({ createdAt: -1 }).toArray();
      entries = docs.map(d => ({ ...d, _id: String(d._id) })) as unknown as InventoryLedgerEntry[];
    } else {
      const store = readLocalStore();
      entries = [...(store.inventory_ledger || [])];
      if (filter?.productId) entries = entries.filter(e => e.productId === filter.productId);
      if (filter?.movementType) entries = entries.filter(e => e.movementType === filter.movementType);
      if (filter?.userId) entries = entries.filter(e => e.userId === filter.userId);
      if (filter?.dateFrom) entries = entries.filter(e => e.createdAt >= filter.dateFrom!);
      if (filter?.dateTo) entries = entries.filter(e => e.createdAt <= filter.dateTo!);
      entries.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
    return entries;
  }

  static async createLedgerEntry(entry: Omit<InventoryLedgerEntry, "_id">): Promise<InventoryLedgerEntry> {
    const fullEntry: InventoryLedgerEntry = {
      ...entry,
      _id: "led_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
    };
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("inventory_ledger").insertOne({ ...fullEntry, _id: fullEntry._id as any });
    } else {
      const store = readLocalStore();
      if (!store.inventory_ledger) store.inventory_ledger = [];
      store.inventory_ledger.unshift(fullEntry);
      writeLocalStore(store);
    }
    return fullEntry;
  }

  // Atomically record stock movement and create ledger record
  static async recordStockMovement(params: {
    productId: string;
    delta: number;
    soldDelta?: number;
    defectiveDelta?: number;
    quarantineDelta?: number;
    movementType: InventoryLedgerMovementType;
    reason: string;
    referenceId: string;
    userId: string;
    userName: string;
    userRole: UserRole;
  }): Promise<{ product: Product; ledgerEntry: InventoryLedgerEntry } | null> {
    const prod = await this.getProductById(params.productId);
    if (!prod) return null;

    const previousStock = prod.stock;
    const newStock = Math.max(0, prod.stock + params.delta);
    const newSold = Math.max(0, (prod.sold || 0) + (params.soldDelta || 0));
    const newDefective = Math.max(0, (prod.defectiveStock || 0) + (params.defectiveDelta || 0));
    const newQuarantine = Math.max(0, (prod.quarantineStock || 0) + (params.quarantineDelta || 0));

    const updatedProduct = await this.updateProduct(params.productId, {
      stock: newStock,
      sold: newSold,
      defectiveStock: newDefective,
      quarantineStock: newQuarantine,
    });

    if (!updatedProduct) return null;

    const ledgerEntry = await this.createLedgerEntry({
      productId: prod._id,
      productName: prod.name,
      sku: prod.sku,
      barcode: prod.barcode,
      size: prod.size,
      color: prod.color,
      previousStock,
      changeQty: params.delta,
      newStock,
      movementType: params.movementType,
      reason: params.reason,
      referenceId: params.referenceId,
      userId: params.userId,
      userName: params.userName,
      userRole: params.userRole,
      createdAt: new Date().toISOString(),
    });

    return { product: updatedProduct, ledgerEntry };
  }

  // ==========================================
  // STAGE 7: KASSA SMENALARI & ANALITIKA
  // ==========================================

  static async getShifts(filter?: {
    cashierId?: string;
    registerId?: string;
    status?: "open" | "closed";
    dateFrom?: string;
    dateTo?: string;
    includeTest?: boolean;
  }): Promise<CashShift[]> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    let shifts: CashShift[] = [];
    if (isMongoConnected && mongoDb) {
      const q: any = {};
      if (filter?.cashierId) q.cashierId = filter.cashierId;
      if (filter?.registerId) q.registerId = filter.registerId;
      if (filter?.status) q.status = filter.status;
      if (!filter?.includeTest) q.isTest = { $ne: true };
      if (filter?.dateFrom || filter?.dateTo) {
        q.openedAt = {};
        if (filter.dateFrom) q.openedAt.$gte = filter.dateFrom;
        if (filter.dateTo) q.openedAt.$lte = filter.dateTo;
      }
      const raw = await mongoDb.collection("shifts").find(q).sort({ openedAt: -1 }).toArray();
      shifts = raw.map((r: any) => ({ ...r, _id: String(r._id) }));
    } else {
      const store = readLocalStore();
      shifts = [...(store.shifts || [])];
      if (filter?.cashierId) shifts = shifts.filter((s) => s.cashierId === filter.cashierId);
      if (filter?.registerId) shifts = shifts.filter((s) => s.registerId === filter.registerId);
      if (filter?.status) shifts = shifts.filter((s) => s.status === filter.status);
      if (!filter?.includeTest) shifts = shifts.filter((s) => s.isTest !== true);
      if (filter?.dateFrom) shifts = shifts.filter((s) => s.openedAt >= filter.dateFrom!);
      if (filter?.dateTo) shifts = shifts.filter((s) => s.openedAt <= filter.dateTo!);
      shifts.sort((a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime());
    }
    return shifts;
  }

  static async getShiftById(id: string): Promise<CashShift | null> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const found = await mongoDb.collection("shifts").findOne({ _id: id as any });
      return found ? ({ ...found, _id: String(found._id) } as unknown as CashShift) : null;
    }
    const store = readLocalStore();
    return (store.shifts || []).find((s) => s._id === id) || null;
  }

  static async getOpenShiftForCashier(cashierId: string, registerId?: string, includeTest?: boolean): Promise<CashShift | null> {
    const isTestEnv = includeTest ?? (process.env.KIYIM_POS_TEST_ENV === "true" || process.env.NODE_ENV === "test");
    const shifts = await this.getShifts({ cashierId, status: "open", includeTest: isTestEnv });
    if (registerId) {
      return shifts.find((s) => s.registerId === registerId) || null;
    }
    return shifts[0] || null;
  }

  static async getOpenShiftForRegister(registerId: string, includeTest?: boolean): Promise<CashShift | null> {
    const isTestEnv = includeTest ?? (process.env.KIYIM_POS_TEST_ENV === "true" || process.env.NODE_ENV === "test");
    const shifts = await this.getShifts({ registerId, status: "open", includeTest: isTestEnv });
    return shifts[0] || null;
  }

  static async getShiftByClientShiftId(clientShiftId: string): Promise<CashShift | null> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const found = await mongoDb.collection("shifts").findOne({ clientShiftId });
      return found ? ({ ...found, _id: String(found._id) } as unknown as CashShift) : null;
    }
    const store = readLocalStore();
    return (store.shifts || []).find((s) => s.clientShiftId === clientShiftId) || null;
  }

  static async createShift(shift: CashShift): Promise<CashShift> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("shifts").insertOne({ ...shift, _id: shift._id as any });
    } else {
      const store = readLocalStore();
      if (!store.shifts) store.shifts = [];
      store.shifts.unshift(shift);
      writeLocalStore(store);
    }
    return shift;
  }

  static async updateShift(id: string, updates: Partial<CashShift>): Promise<CashShift | null> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("shifts").updateOne(
        { _id: id as any },
        { $set: { ...updates, updatedAt: new Date().toISOString() } }
      );
      const updated = await mongoDb.collection("shifts").findOne({ _id: id as any });
      return updated ? ({ ...updated, _id: String(updated._id) } as unknown as CashShift) : null;
    }
    const store = readLocalStore();
    const idx = (store.shifts || []).findIndex((s) => s._id === id);
    if (idx === -1) return null;
    store.shifts[idx] = {
      ...store.shifts[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    writeLocalStore(store);
    return store.shifts[idx];
  }

  // Server-side recalculation of shift totals from sales and returns
  static async calculateShiftTotals(shiftId: string): Promise<CashShift | null> {
    const shift = await this.getShiftById(shiftId);
    if (!shift) return null;

    const allSales = await this.getSales(undefined, { includeTest: true });
    const allReturns = await this.getReturns({ includeTest: true });

    // Match sales explicitly by shiftId, or fallback to cashier + register within shift time range
    const shiftSales = allSales.filter((s) => {
      if (s.shiftId) return s.shiftId === shift._id;
      const sTime = new Date(s.createdAt).getTime();
      const oTime = new Date(shift.openedAt).getTime();
      const cTime = shift.closedAt ? new Date(shift.closedAt).getTime() : Date.now();
      return (
        s.cashierId === shift.cashierId &&
        s.registerId === shift.registerId &&
        sTime >= oTime &&
        sTime <= cTime
      );
    });

    const shiftReturns = allReturns.filter((r) => {
      if (r.shiftId) return r.shiftId === shift._id;
      const rTime = new Date(r.createdAt).getTime();
      const oTime = new Date(shift.openedAt).getTime();
      const cTime = shift.closedAt ? new Date(shift.closedAt).getTime() : Date.now();
      return (
        r.cashierId === shift.cashierId &&
        r.registerId === shift.registerId &&
        rTime >= oTime &&
        rTime <= cTime
      );
    });

    let cashSalesAmount = 0;
    let cardSalesAmount = 0;
    let clickSalesAmount = 0;
    let paymeSalesAmount = 0;
    let splitSalesAmount = 0;
    let totalSalesAmount = 0;
    let totalDiscountsAmount = 0;

    for (const sale of shiftSales) {
      totalSalesAmount += sale.total;
      totalDiscountsAmount += sale.discount || 0;

      if (sale.paymentType === "Naqd") {
        cashSalesAmount += sale.total;
      } else if (sale.paymentType === "Plastik karta") {
        cardSalesAmount += sale.total;
      } else if (sale.paymentType === "Click") {
        clickSalesAmount += sale.total;
      } else if (sale.paymentType === "Payme") {
        paymeSalesAmount += sale.total;
      } else if ((sale.paymentType as string) === "Aralash to‘lov" || (sale.paymentType as string) === "Aralash") {
        splitSalesAmount += sale.total;
        if (sale.paymentDetails?.splitBreakdown) {
          for (const sp of sale.paymentDetails.splitBreakdown) {
            if (sp.method === "Naqd") cashSalesAmount += sp.amount;
            else if (sp.method === "Plastik karta") cardSalesAmount += sp.amount;
            else if (sp.method === "Click") clickSalesAmount += sp.amount;
            else if (sp.method === "Payme") paymeSalesAmount += sp.amount;
          }
        }
      }
    }

    let cashReturnsAmount = 0;
    let cardReturnsAmount = 0;
    let clickReturnsAmount = 0;
    let paymeReturnsAmount = 0;
    let totalReturnsAmount = 0;

    for (const ret of shiftReturns) {
      totalReturnsAmount += ret.totalRefundAmount;
      const method = String(ret.refundMethod || "").toLowerCase();
      if (ret.refundMethod === "Naqd" || method === "naqd" || method === "cash") {
        cashReturnsAmount += ret.totalRefundAmount;
      } else if (ret.refundMethod === "Plastik karta" || method === "plastik karta" || method === "card") {
        cardReturnsAmount += ret.totalRefundAmount;
      } else if (ret.refundMethod === "Click" || method === "click") {
        clickReturnsAmount += ret.totalRefundAmount;
      } else if (ret.refundMethod === "Payme" || method === "payme") {
        paymeReturnsAmount += ret.totalRefundAmount;
      }
    }

    const netRevenue = Math.max(0, totalSalesAmount - totalReturnsAmount);
    const cashIn = shift.cashIn || 0;
    const cashOut = shift.cashOut || 0;
    const expectedCash = shift.initialCash + cashSalesAmount - cashReturnsAmount + cashIn - cashOut;

    const updates: Partial<CashShift> = {
      totalSalesCount: shiftSales.length,
      totalSalesAmount,
      cashSalesAmount,
      cardSalesAmount,
      clickSalesAmount,
      paymeSalesAmount,
      splitSalesAmount,
      totalReturnsCount: shiftReturns.length,
      totalReturnsAmount,
      cashReturnsAmount,
      cardReturnsAmount,
      clickReturnsAmount,
      paymeReturnsAmount,
      totalDiscountsAmount,
      netRevenue,
      expectedCash,
    };

    if (shift.actualCash !== undefined) {
      updates.difference = shift.actualCash - expectedCash;
    }

    return await this.updateShift(shift._id, updates);
  }

  // Professional Analytics Aggregation across all entities
  static async getAnalyticsSummary(params: { dateFrom: string; dateTo: string; includeTest?: boolean }): Promise<AnalyticsSummary> {
    const from = new Date(params.dateFrom).getTime();
    const to = new Date(params.dateTo).getTime();

    const [allSales, allReturns, allWriteOffs, allProducts, allUsers, allShifts] = await Promise.all([
      this.getSales(undefined, { includeTest: params.includeTest }),
      this.getReturns({ includeTest: params.includeTest }),
      this.getWriteOffs(),
      this.getProducts(),
      this.getUsers(),
      this.getShifts({ includeTest: params.includeTest ?? (process.env.KIYIM_POS_TEST_ENV === "true") }),
    ]);

    const periodSales = allSales.filter((s) => {
      const t = new Date(s.createdAt).getTime();
      return t >= from && t <= to;
    });

    const periodReturns = allReturns.filter((r) => {
      const t = new Date(r.createdAt).getTime();
      return t >= from && t <= to;
    });

    const periodWriteOffs = allWriteOffs.filter((w) => {
      const t = new Date(w.createdAt).getTime();
      return t >= from && t <= to;
    });

    const grossRevenue = periodSales.reduce((acc, s) => acc + s.total, 0);
    const totalDiscounts = periodSales.reduce((acc, s) => acc + (s.discount || 0), 0);
    const totalReturnsAmount = periodReturns.reduce((acc, r) => acc + r.totalRefundAmount, 0);
    const totalWriteOffsCost = periodWriteOffs.reduce((acc, w) => acc + (w.totalCostAmount ?? w.totalCost ?? 0), 0);
    const netRevenue = Math.max(0, grossRevenue - totalReturnsAmount);

    const prodMap = new Map(allProducts.map((p) => [p._id, p]));
    let cogs = 0;
    const productSoldStats: Record<string, { name: string; sku: string; category: string; qty: number; revenue: number; cost: number }> = {};

    for (const s of periodSales) {
      for (const it of s.items) {
        const prod = prodMap.get(it.productId);
        const unitCost = prod ? prod.cost : 0;
        const itemCost = unitCost * it.qty;
        cogs += itemCost;

        if (!productSoldStats[it.productId]) {
          productSoldStats[it.productId] = {
            name: it.name,
            sku: it.sku,
            category: prod?.category || "Boshqa",
            qty: 0,
            revenue: 0,
            cost: 0,
          };
        }
        productSoldStats[it.productId].qty += it.qty;
        productSoldStats[it.productId].revenue += it.total;
        productSoldStats[it.productId].cost += itemCost;
      }
    }

    const grossProfit = netRevenue - cogs;
    const profitMarginPercent = netRevenue > 0 ? Math.round((grossProfit / netRevenue) * 1000) / 10 : 0;
    const averageCheck = periodSales.length > 0 ? Math.round(netRevenue / periodSales.length) : 0;

    const paymentBreakdown = {
      cash: { amount: 0, count: 0, percent: 0 },
      card: { amount: 0, count: 0, percent: 0 },
      click: { amount: 0, count: 0, percent: 0 },
      payme: { amount: 0, count: 0, percent: 0 },
      split: { amount: 0, count: 0, percent: 0 },
    };

    for (const s of periodSales) {
      if (s.paymentType === "Naqd") {
        paymentBreakdown.cash.amount += s.total;
        paymentBreakdown.cash.count++;
      } else if (s.paymentType === "Plastik karta") {
        paymentBreakdown.card.amount += s.total;
        paymentBreakdown.card.count++;
      } else if (s.paymentType === "Click") {
        paymentBreakdown.click.amount += s.total;
        paymentBreakdown.click.count++;
      } else if (s.paymentType === "Payme") {
        paymentBreakdown.payme.amount += s.total;
        paymentBreakdown.payme.count++;
      } else {
        paymentBreakdown.split.amount += s.total;
        paymentBreakdown.split.count++;
      }
    }

    if (grossRevenue > 0) {
      paymentBreakdown.cash.percent = Math.round((paymentBreakdown.cash.amount / grossRevenue) * 100);
      paymentBreakdown.card.percent = Math.round((paymentBreakdown.card.amount / grossRevenue) * 100);
      paymentBreakdown.click.percent = Math.round((paymentBreakdown.click.amount / grossRevenue) * 100);
      paymentBreakdown.payme.percent = Math.round((paymentBreakdown.payme.amount / grossRevenue) * 100);
      paymentBreakdown.split.percent = Math.round((paymentBreakdown.split.amount / grossRevenue) * 100);
    }

    const topSellingProducts = Object.entries(productSoldStats)
      .map(([productId, st]) => ({
        productId,
        name: st.name,
        sku: st.sku,
        category: st.category,
        soldQty: st.qty,
        revenue: st.revenue,
        cost: st.cost,
        profit: st.revenue - st.cost,
      }))
      .sort((a, b) => b.soldQty - a.soldQty)
      .slice(0, 10);

    const slowMovingProducts = allProducts
      .map((p) => {
        const sold = productSoldStats[p._id]?.qty || 0;
        return {
          productId: p._id,
          name: p.name,
          sku: p.sku,
          currentStock: p.stock,
          soldQty: sold,
          stockValuation: p.stock * p.price,
        };
      })
      .sort((a, b) => a.soldQty - b.soldQty || b.currentStock - a.currentStock)
      .slice(0, 10);

    const cashierMap: Record<string, { name: string; salesCount: number; totalRevenue: number; returnsCount: number; returnsAmount: number }> = {};
    for (const u of allUsers.filter((u) => u.role === "KASSIR")) {
      cashierMap[u._id] = { name: u.name, salesCount: 0, totalRevenue: 0, returnsCount: 0, returnsAmount: 0 };
    }
    for (const s of periodSales) {
      if (!cashierMap[s.cashierId]) {
        cashierMap[s.cashierId] = { name: s.cashierName, salesCount: 0, totalRevenue: 0, returnsCount: 0, returnsAmount: 0 };
      }
      cashierMap[s.cashierId].salesCount++;
      cashierMap[s.cashierId].totalRevenue += s.total;
    }
    for (const r of periodReturns) {
      if (cashierMap[r.cashierId]) {
        cashierMap[r.cashierId].returnsCount++;
        cashierMap[r.cashierId].returnsAmount += r.totalRefundAmount;
      }
    }

    const cashierPerformance = Object.entries(cashierMap).map(([cashierId, st]) => ({
      cashierId,
      cashierName: st.name,
      salesCount: st.salesCount,
      totalRevenue: st.totalRevenue,
      returnsCount: st.returnsCount,
      returnsAmount: st.returnsAmount,
      averageCheck: st.salesCount > 0 ? Math.round(st.totalRevenue / st.salesCount) : 0,
    }));

    const timelineMap: Record<string, { date: string; salesCount: number; revenue: number; profit: number }> = {};
    for (const s of periodSales) {
      const d = s.createdAt.slice(0, 10);
      if (!timelineMap[d]) {
        timelineMap[d] = { date: d, salesCount: 0, revenue: 0, profit: 0 };
      }
      timelineMap[d].salesCount++;
      timelineMap[d].revenue += s.total;
      const sCost = s.items.reduce((acc, it) => acc + (prodMap.get(it.productId)?.cost || 0) * it.qty, 0);
      timelineMap[d].profit += s.total - sCost;
    }
    const timeline = Object.values(timelineMap).sort((a, b) => a.date.localeCompare(b.date));

    const lowStockCount = allProducts.filter((p) => p.stock <= 5).length;

    const periodShifts = allShifts.filter((sh) => {
      const openTime = new Date(sh.openedAt).getTime();
      const closeTime = sh.closedAt ? new Date(sh.closedAt).getTime() : openTime;
      return (openTime >= from && openTime <= to) || (closeTime >= from && closeTime <= to);
    });

    const openShiftsCount = periodShifts.filter((s) => s.status === "open").length;
    const closedShifts = periodShifts.filter((s) => s.status === "closed");
    const closedShiftsCount = closedShifts.length;

    let totalShortage = 0; // Jami kamomad (musbat qiymatda taqdim etiladi)
    let totalSurplus = 0;  // Jami ortiqchalik
    let netDifference = 0; // actualCash - expectedCash

    for (const sh of closedShifts) {
      const diff = sh.difference || 0;
      netDifference += diff;
      if (diff < 0) totalShortage += Math.abs(diff);
      else if (diff > 0) totalSurplus += diff;
    }

    const shiftSummary = {
      openShiftsCount,
      closedShiftsCount,
      totalShortage,
      totalSurplus,
      netDifference,
    };

    return {
      period: "custom",
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      totalSalesCount: periodSales.length,
      grossRevenue,
      totalDiscounts,
      totalReturnsCount: periodReturns.length,
      totalReturnsAmount,
      totalWriteOffsCount: periodWriteOffs.length,
      totalWriteOffsCost,
      netRevenue,
      cogs,
      grossProfit,
      profitMarginPercent,
      averageCheck,
      paymentBreakdown,
      topSellingProducts,
      slowMovingProducts,
      cashierPerformance,
      timeline,
      lowStockCount,
      shiftSummary,
    };
  }

  // ============================================================================
  // BONUS CARDS & TRANSACTIONS (Stage A)
  // ============================================================================
  static async getBonusCards(): Promise<BonusCard[]> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      const docs = await mongoDb.collection("bonus_cards").find({}).sort({ createdAt: -1 }).toArray();
      return docs.map((d) => ({ ...d, _id: String(d._id) })) as unknown as BonusCard[];
    }
    return readLocalStore().bonus_cards || [];
  }

  static async getBonusCardByNumber(cardNumber: string): Promise<BonusCard | null> {
    const clean = String(cardNumber || "").replace(/\D/g, "");
    if (!clean) return null;
    const cards = await this.getBonusCards();
    return cards.find((c) => c.cardNumber === clean) || null;
  }

  static async getBonusCardById(id: string): Promise<BonusCard | null> {
    if (!id) return null;
    const cards = await this.getBonusCards();
    return cards.find((c) => c._id === id) || null;
  }

  static async getBonusCardByTelegramId(telegramId: string): Promise<BonusCard | null> {
    const tg = String(telegramId || "").trim();
    if (!tg) return null;
    const cards = await this.getBonusCards();
    return cards.find((c) => c.telegramId === tg) || null;
  }

  static async createBonusCard(card: BonusCard): Promise<BonusCard> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("bonus_cards").insertOne(card as any);
      return card;
    }
    const store = readLocalStore();
    if (!store.bonus_cards) store.bonus_cards = [];
    if (store.bonus_cards.some((c) => c.cardNumber === card.cardNumber)) {
      throw new Error(`Ushbu karta raqami (${card.cardNumber}) allaqachon mavjud`);
    }
    if (card.telegramId && store.bonus_cards.some((c) => c.telegramId === card.telegramId)) {
      throw new Error(`Ushbu Telegram ID (${card.telegramId}) uchun karta allaqachon mavjud`);
    }
    store.bonus_cards.unshift(card);
    writeLocalStore(store);
    return card;
  }

  static async getBonusTransactions(cardId?: string, limit = 100): Promise<BonusTransaction[]> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    let list: BonusTransaction[];
    if (isMongoConnected && mongoDb) {
      const filter = cardId ? { cardId } : {};
      const docs = await mongoDb.collection("bonus_transactions").find(filter).sort({ createdAt: -1 }).limit(limit).toArray();
      list = docs.map((d) => ({ ...d, _id: String(d._id) })) as unknown as BonusTransaction[];
    } else {
      const all = readLocalStore().bonus_transactions || [];
      list = cardId ? all.filter((t) => t.cardId === cardId) : all;
    }
    return list.slice(0, limit);
  }

  static async recordBonusSale(params: {
    cardId: string;
    newBonusBalance: number;
    newStampCount: number;
    totalPaid: number;
    transactions: BonusTransaction[];
    updatedAt: string;
  }): Promise<BonusCard> {
    const { isMongoConnected, mongoDb } = await getDatabase();
    if (isMongoConnected && mongoDb) {
      await mongoDb.collection("bonus_cards").updateOne(
        { _id: params.cardId as any },
        {
          $set: {
            bonusBalance: params.newBonusBalance,
            stampCount: params.newStampCount,
            updatedAt: params.updatedAt,
          },
          $inc: {
            totalSpent: params.totalPaid,
            totalPurchases: 1,
          },
        }
      );
      if (params.transactions.length > 0) {
        await mongoDb.collection("bonus_transactions").insertMany(params.transactions as any);
      }
      const updated = await mongoDb.collection("bonus_cards").findOne({ _id: params.cardId as any });
      return { ...updated, _id: String(updated!._id) } as unknown as BonusCard;
    }

    const store = readLocalStore();
    if (!store.bonus_cards) store.bonus_cards = [];
    if (!store.bonus_transactions) store.bonus_transactions = [];

    const idx = store.bonus_cards.findIndex((c) => c._id === params.cardId);
    if (idx === -1) {
      throw new Error("Bonus karta topilmadi");
    }

    const card = store.bonus_cards[idx];
    const updatedCard: BonusCard = {
      ...card,
      bonusBalance: params.newBonusBalance,
      stampCount: params.newStampCount,
      totalSpent: (card.totalSpent || 0) + params.totalPaid,
      totalPurchases: (card.totalPurchases || 0) + 1,
      updatedAt: params.updatedAt,
    };
    store.bonus_cards[idx] = updatedCard;

    for (const tx of params.transactions) {
      store.bonus_transactions.unshift(tx);
    }

    writeLocalStore(store);
    return updatedCard;
  }
}
