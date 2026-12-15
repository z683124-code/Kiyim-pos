import crypto from "crypto";

// In-memory verification code store with expiry, single-use and rate limiting
export interface VerificationRecord {
  code: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
  requestCountWindow: number;
  windowStartTime: number;
}

const verificationStore = new Map<string, VerificationRecord>();

const CODE_TTL_MS = 5 * 60 * 1000; // 5 minutes validity
const RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds minimum between consecutive sends
const MAX_ATTEMPTS = 5; // Max 5 invalid verification attempts
const MAX_REQUESTS_PER_WINDOW = 5; // Max 5 OTP requests per email in window
const REQUEST_WINDOW_MS = 15 * 60 * 1000; // 15 minutes abuse protection window

// Cryptographically secure 6-digit numeric OTP generator
export function generateVerificationCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function setVerificationCode(
  email: string,
  code: string
): { success: boolean; error?: string; cooldownRemaining?: number; statusCode?: number } {
  const cleanEmail = email.trim().toLowerCase();
  const now = Date.now();
  const existing = verificationStore.get(cleanEmail);

  if (existing) {
    // 1. Throttle / Cooldown between consecutive sends (60s)
    if (now - existing.lastSentAt < RESEND_COOLDOWN_MS) {
      const remaining = Math.ceil((RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
      return {
        success: false,
        error: `Takroriy kod yuborishdan oldin ${remaining} soniya kuting.`,
        cooldownRemaining: remaining,
        statusCode: 429,
      };
    }

    // 2. Window-based abuse limit (max 5 requests per 15 minutes)
    if (now - existing.windowStartTime < REQUEST_WINDOW_MS) {
      if (existing.requestCountWindow >= MAX_REQUESTS_PER_WINDOW) {
        return {
          success: false,
          error: "Ushbu email manziliga juda ko‘p kod yuborildi. Xavfsizlik maqsadida 15 daqiqadan so‘ng qayta urinib ko‘ring.",
          statusCode: 429,
        };
      }
      existing.requestCountWindow += 1;
    } else {
      existing.windowStartTime = now;
      existing.requestCountWindow = 1;
    }

    existing.code = code;
    existing.expiresAt = now + CODE_TTL_MS;
    existing.lastSentAt = now;
    existing.attempts = 0;
    return { success: true };
  }

  verificationStore.set(cleanEmail, {
    code,
    expiresAt: now + CODE_TTL_MS,
    lastSentAt: now,
    attempts: 0,
    requestCountWindow: 1,
    windowStartTime: now,
  });

  return { success: true };
}

export function verifyCode(
  email: string,
  inputCode: string
): {
  valid: boolean;
  error?: string;
  statusCode?: number;
} {
  const cleanEmail = email.trim().toLowerCase();
  const now = Date.now();
  const record = verificationStore.get(cleanEmail);

  if (!record) {
    return {
      valid: false,
      error: "Ushbu email uchun tasdiqlash kodi topilmadi yoki allaqachon ishlatilgan. Iltimos, yangi kod so‘rang.",
      statusCode: 400,
    };
  }

  if (now > record.expiresAt) {
    verificationStore.delete(cleanEmail);
    return {
      valid: false,
      error: "Tasdiqlash kodining amal qilish muddati tugagan (5 daqiqa). Iltimos, qaytadan yangi kod so‘rang.",
      statusCode: 400,
    };
  }

  if (record.attempts >= MAX_ATTEMPTS) {
    verificationStore.delete(cleanEmail);
    return {
      valid: false,
      error: "Juda ko‘p noto‘g‘ri urinishlar qilindi. Ushbu kod bekor qilindi. Iltimos, yangi kod so‘rang.",
      statusCode: 429,
    };
  }

  if (record.code !== inputCode.trim()) {
    record.attempts += 1;
    if (record.attempts >= MAX_ATTEMPTS) {
      verificationStore.delete(cleanEmail);
      return {
        valid: false,
        error: "Juda ko‘p noto‘g‘ri urinishlar qilindi. Ushbu kod bekor qilindi. Iltimos, yangi kod so‘rang.",
        statusCode: 429,
      };
    }
    const remaining = MAX_ATTEMPTS - record.attempts;
    return {
      valid: false,
      error: `Kiritilgan 6 xonali kod noto‘g‘ri. Qolgan urinishlar soni: ${remaining}`,
      statusCode: 400,
    };
  }

  // Single-use: Once verified, delete immediately so it cannot be used a second time!
  verificationStore.delete(cleanEmail);
  return { valid: true };
}

export function isEmailVerifiedLocally(email: string): boolean {
  return false;
}
