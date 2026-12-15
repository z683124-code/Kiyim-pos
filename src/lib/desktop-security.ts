import fs from "fs";
import path from "path";
import crypto from "crypto";

/**
 * Returns the directory used for desktop configuration and machine secrets.
 */
export function getDesktopConfigDirectory(): string {
  if (process.env.KIYIM_POS_CONFIG_DIR && process.env.KIYIM_POS_CONFIG_DIR.trim() !== "") {
    return path.resolve(process.env.KIYIM_POS_CONFIG_DIR.trim());
  }

  const appData =
    process.env.APPDATA ||
    (process.env.USERPROFILE
      ? path.join(process.env.USERPROFILE, "AppData", "Roaming")
      : null) ||
    (process.env.HOME
      ? path.join(process.env.HOME, ".config")
      : null);

  if (appData) {
    return path.join(appData, "KiyimPOS", "config");
  }

  return path.join(process.cwd(), "config");
}

/**
 * Resolves or generates a persistent, machine-local secret key for JWT/HMAC in Desktop mode.
 * CRITICAL RULE:
 * A new secret is NEVER randomly generated on every app restart!
 * Doing so would invalidate active cashier/admin sessions every time the application is closed.
 *
 * Execution flow:
 * 1. If process.env.JWT_SECRET is explicitly set -> uses it immediately.
 * 2. If config/.desktop_secret exists -> reads the stored persistent key.
 * 3. If file does not exist -> generates a cryptographically secure 256-bit random string,
 *    persists it to %APPDATA%\KiyimPOS\config\.desktop_secret, and returns it.
 */
export function getOrGeneratePersistentDesktopSecret(customPath?: string): string {
  // 1. Explicit environment variable takes precedence
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim() !== "") {
    return process.env.JWT_SECRET.trim();
  }

  const secretPath = customPath || path.join(getDesktopConfigDirectory(), ".desktop_secret");

  // 2. Read existing persistent secret
  if (fs.existsSync(secretPath)) {
    try {
      const stored = fs.readFileSync(secretPath, "utf8").trim();
      if (stored && stored.length >= 32) {
        return stored;
      }
    } catch (err: any) {
      console.warn(`[DesktopSecurity] .desktop_secret faylini o'qishda xatolik: ${err.message}`);
    }
  }

  // 3. Generate a new cryptographically secure 256-bit key
  const newSecret = crypto.randomBytes(32).toString("hex");

  try {
    const parentDir = path.dirname(secretPath);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
    fs.writeFileSync(secretPath, newSecret, { encoding: "utf8", mode: 0o600 });
  } catch (err: any) {
    console.error(`[DesktopSecurity] Yangi persistent secretni saqlashda xatolik: ${err.message}`);
  }

  return newSecret;
}

/**
 * Computes an HMAC-SHA256 signature for database content integrity verification.
 * Protects against offline manual tampering with JSON data outside the POS application.
 */
export function computeStoreHMAC(dataString: string, secretKey: string): string {
  return crypto.createHmac("sha256", secretKey).update(dataString, "utf8").digest("hex");
}

/**
 * Constant-time HMAC comparison to prevent timing attacks.
 */
export function verifyStoreHMAC(
  dataString: string,
  expectedHmac: string,
  secretKey: string
): boolean {
  if (!expectedHmac || typeof expectedHmac !== "string") return false;
  const actualHmac = computeStoreHMAC(dataString, secretKey);

  try {
    const actualBuf = Buffer.from(actualHmac, "hex");
    const expectedBuf = Buffer.from(expectedHmac, "hex");
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

/**
 * Windows DPAPI (Data Protection API) Architecture Specification:
 *
 * In production Windows Desktop environments, the persistent secret should be encrypted
 * using the logged-in Windows user's master key via CryptProtectData.
 * This guarantees that only processes running under the same Windows user account
 * can decrypt the master secret.
 */
export interface WindowsDPAPISpecification {
  algorithm: "DPAPI_CRYPT_PROTECT_DATA";
  scope: "CurrentUser";
  backupPolicy: "Tied to Windows user profile credentials";
  keyEntropy: string; // Additional secondary salt
}

export const WINDOWS_DPAPI_SPEC: WindowsDPAPISpecification = {
  algorithm: "DPAPI_CRYPT_PROTECT_DATA",
  scope: "CurrentUser",
  backupPolicy: "Tied to Windows user profile credentials",
  keyEntropy: "KiyimPOS-Entropy-Salt-2026",
};

/**
 * Electron IPC Security Configuration Requirements.
 * Enforces the Principle of Least Privilege across Desktop renderer & main processes.
 */
export const ELECTRON_SECURITY_REQUIREMENTS = {
  // 1. Context Isolation prevents renderer scripts from accessing Node.js internals
  contextIsolation: true,

  // 2. Disabling Node integration eliminates Remote Code Execution (RCE) vectors via XSS
  nodeIntegration: false,

  // 3. Sandboxing isolates renderer processes within OS-level security boundaries
  sandbox: true,

  // 4. Same-origin and web security enabled
  webSecurity: true,

  // 5. Authorized IPC channels whitelist
  authorizedChannels: [
    "printer:get-printers",
    "printer:silent-print",
    "app:get-version",
    "app:close",
    "app:minimize",
    "license:get-hwid",
  ] as const,
};
