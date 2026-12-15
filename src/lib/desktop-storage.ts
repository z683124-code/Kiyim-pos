import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  LocalStoreData,
  defaultRegisters,
  defaultSettings,
} from "./db-defaults";

/**
 * Checks whether the application is running in Desktop (Electron) mode.
 * Web mode remains the default unless explicitly activated via environment variables.
 */
export function isDesktopMode(): boolean {
  return (
    process.env.KIYIM_POS_DESKTOP_ENV === "true" ||
    process.env.KIYIM_POS_DESKTOP_MODE === "true"
  );
}

/**
 * Checks whether the application is running in Presentation Demo mode.
 * Demo mode strictly isolates all reads/writes to scratch/presentation_demo/.
 */
export function isDemoMode(): boolean {
  return process.env.KIYIM_POS_DEMO_MODE === "true";
}

/**
 * Resolves the root directory for database storage based on execution mode:
 * 0. Demo mode (highest isolation priority): <project_root>/scratch/presentation_demo
 * 1. Explicit override: KIYIM_POS_DATA_DIR (if set)
 * 2. Desktop mode: %APPDATA%\KiyimPOS\data (Windows) or ~/.config/KiyimPOS/data
 * 3. Web mode (default): <project_root>/data (100% backward compatible)
 */
export function getDataDirectory(): string {
  // 0. Strict Demo Mode isolation — never touch production data/ directory
  if (isDemoMode()) {
    return path.resolve(process.cwd(), "scratch", "presentation_demo");
  }

  // 1. Explicit override (highest priority)
  if (process.env.KIYIM_POS_DATA_DIR && process.env.KIYIM_POS_DATA_DIR.trim() !== "") {
    return path.resolve(process.cwd(), process.env.KIYIM_POS_DATA_DIR.trim());
  }

  // 2. Desktop mode: %APPDATA%\KiyimPOS\data
  if (isDesktopMode()) {
    const appData =
      process.env.APPDATA ||
      (process.env.USERPROFILE
        ? path.join(process.env.USERPROFILE, "AppData", "Roaming")
        : null) ||
      (process.env.HOME
        ? path.join(process.env.HOME, ".config")
        : null);

    if (appData) {
      return path.join(appData, "KiyimPOS", "data");
    }
  }

  // 3. Web mode default: <process.cwd()>/data
  return path.join(process.cwd(), "data");
}

/**
 * Resolves the full path to the JSON store file.
 */
export function getStoreFilePath(): string {
  const baseDir = getDataDirectory();

  if (isDemoMode()) {
    return path.join(baseDir, "pos_store.demo.json");
  }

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
    return path.join(baseDir, process.env.POS_STORE_FILE || "pos_store.test.json");
  }

  if (process.env.POS_STORE_FILE) {
    return path.join(baseDir, process.env.POS_STORE_FILE);
  }

  return path.join(baseDir, "pos_store.json");
}

/**
 * Generates a clean, pristine initial store structure for a new customer installation.
 * CRITICAL ISOLATION:
 * - 0 users: allows the new store owner to register as the first Admin during initial launch.
 * - 0 products: fresh catalog without existing prototype clothes/SKUs.
 * - 0 sales, 0 shifts, 0 goods receipts: clean operational slate.
 */
export function generateCleanCustomerStore(): LocalStoreData {
  return {
    users: [],
    registers: defaultRegisters,
    products: [],
    sales: [],
    goods_receipts: [],
    audit_logs: [
      {
        _id: "log_init_" + Date.now(),
        userId: "system",
        userName: "Tizim",
        userRole: "ADMIN",
        action: "STORE_INITIALIZED",
        entity: "settings",
        newValue: { message: "Yangi do'kon uchun toza boshlang'ich kassa bazasi yaratildi (Desktop Storage Foundation)" },
        timestamp: new Date().toISOString(),
      },
    ],
    settings: {
      ...defaultSettings,
      storeName: "KIYIM DO'KONI",
    },
    discounts: [],
    parked_carts: [],
    returns: [],
    write_offs: [],
    inventory_ledger: [],
    shifts: [],
  };
}

export interface MigrationResult {
  success: boolean;
  sourcePath: string;
  destinationPath: string;
  bytesCopied: number;
  sourceHash: string;
  destinationHash: string;
  backupPath: string;
  message: string;
}

/**
 * Safely migrates an existing web store database to the desktop APPDATA location.
 * STRICT SAFETY RULES:
 * 1. Checks if source file exists and calculates SHA-256.
 * 2. If destination file already exists and overwrite is false -> ABORTS to protect existing customer data.
 * 3. Creates an immutable timestamped backup of the source before writing anything.
 * 4. Writes to a temporary (.tmp) file, performs fsync, and renames atomically.
 * 5. Compares destination SHA-256 and byte size against source byte-for-byte.
 * 6. Never deletes or mutates the source file.
 */
export function migrateStoreSafe(options?: {
  sourcePath?: string;
  destinationPath?: string;
  overwrite?: boolean;
}): MigrationResult {
  const source = options?.sourcePath
    ? path.resolve(options.sourcePath)
    : path.join(process.cwd(), "data", "pos_store.json");

  const desktopDir = options?.destinationPath
    ? path.dirname(path.resolve(options.destinationPath))
    : getDataDirectory();

  const destination = options?.destinationPath
    ? path.resolve(options.destinationPath)
    : path.join(desktopDir, "pos_store.json");

  // 1. Verify source existence
  if (!fs.existsSync(source)) {
    throw new Error(`[MIGRATION XATOSI] Manba baza fayli topilmadi: ${source}`);
  }

  // 2. Prevent overwriting existing destination unless explicitly instructed
  if (fs.existsSync(destination) && !options?.overwrite) {
    throw new Error(
      `[XAVFSIZLIK TO'SIG'I] Maqsadli baza fayli allaqachon mavjud (${destination}). Ma'lumotlar yo'qolishining oldini olish uchun ustiga yozish taqiqlandi.`
    );
  }

  // 3. Compute source hash and size
  const sourceContent = fs.readFileSync(source);
  const sourceHash = crypto.createHash("sha256").update(sourceContent).digest("hex").toUpperCase();
  const sourceSize = sourceContent.length;

  // 4. Create immutable source backup before migration
  const sourceDir = path.dirname(source);
  const ts = new Date().toISOString().replace(/[-:T.]/g, "").slice(0, 15);
  const backupPath = path.join(sourceDir, `pos_store.migration_backup_${ts}.json`);

  if (fs.existsSync(backupPath)) {
    throw new Error(`[MIGRATION XATOSI] Zaxira fayli allaqachon mavjud: ${backupPath}`);
  }
  fs.copyFileSync(source, backupPath);

  // Verify backup integrity
  const backupContent = fs.readFileSync(backupPath);
  const backupHash = crypto.createHash("sha256").update(backupContent).digest("hex").toUpperCase();
  if (backupHash !== sourceHash || backupContent.length !== sourceSize) {
    fs.unlinkSync(backupPath);
    throw new Error("[MIGRATION XATOSI] Zaxira nusxa xeshi manba bilan mos kelmadi!");
  }

  // 5. Ensure destination directory exists
  const destDir = path.dirname(destination);
  if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
  }

  // 6. Write to destination via atomic .tmp file
  const tmpDest = destination + ".tmp";
  try {
    const fd = fs.openSync(tmpDest, "w");
    fs.writeSync(fd, sourceContent, 0, sourceContent.length, 0);
    fs.fsyncSync(fd);
    fs.closeSync(fd);

    // Atomically rename to final destination
    fs.renameSync(tmpDest, destination);
  } catch (err: any) {
    if (fs.existsSync(tmpDest)) {
      try {
        fs.unlinkSync(tmpDest);
      } catch {}
    }
    throw new Error(`[MIGRATION XATOSI] Faylni ko'chirishda xatolik yuz berdi: ${err.message}`);
  }

  // 7. Verify destination hash and length byte-for-byte
  const destContent = fs.readFileSync(destination);
  const destHash = crypto.createHash("sha256").update(destContent).digest("hex").toUpperCase();
  const destSize = destContent.length;

  if (destHash !== sourceHash || destSize !== sourceSize) {
    throw new Error(
      `[MIGRATION XATOSI] Ko'chirilgan fayl xeshi (${destHash}) manba xeshi (${sourceHash}) bilan mos kelmadi!`
    );
  }

  return {
    success: true,
    sourcePath: source,
    destinationPath: destination,
    bytesCopied: destSize,
    sourceHash,
    destinationHash: destHash,
    backupPath,
    message: "Baza muvaffaqiyatli, benuqson va xavfsiz ko'chirildi.",
  };
}

/**
 * Validates that an installer staging/distribution folder does NOT bundle production data.
 */
export function verifyInstallerDataIsolation(buildOutputDir: string): {
  isSafe: boolean;
  violations: string[];
} {
  const violations: string[] = [];

  const forbiddenFiles = [
    "pos_store.json",
    ".env.local",
    "pos_store.stage*.json",
    "pos_store.backup*.json",
  ];

  if (!fs.existsSync(buildOutputDir)) {
    return { isSafe: true, violations: [] };
  }

  function scanDir(dir: string) {
    const items = fs.readdirSync(dir, { withFileTypes: true });
    for (const item of items) {
      const fullPath = path.join(dir, item.name);
      if (item.isDirectory()) {
        if (item.name !== "node_modules") {
          scanDir(fullPath);
        }
      } else {
        for (const pattern of forbiddenFiles) {
          if (pattern.includes("*")) {
            const regex = new RegExp("^" + pattern.replace(/\*/g, ".*") + "$", "i");
            if (regex.test(item.name)) {
              violations.push(fullPath);
            }
          } else if (item.name.toLowerCase() === pattern.toLowerCase()) {
            violations.push(fullPath);
          }
        }
      }
    }
  }

  scanDir(buildOutputDir);

  return {
    isSafe: violations.length === 0,
    violations,
  };
}
