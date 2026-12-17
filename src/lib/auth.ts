import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "./db";
import { SafeUser, User, UserRole } from "@/types";
import { isDesktopMode } from "./desktop-storage";
import { getOrGeneratePersistentDesktopSecret } from "./desktop-security";
import { isDemoReadOnly, isAllowedInDemoReadOnly } from "./demo-guard";

// Security Environment Checks
const isProd = process.env.NODE_ENV === "production";
const desktopMode = isDesktopMode();

export const JWT_SECRET =
  process.env.JWT_SECRET ||
  (desktopMode
    ? getOrGeneratePersistentDesktopSecret()
    : isProd
    ? (() => {
        throw new Error("CRITICAL: JWT_SECRET environment variable is missing in production!");
      })()
    : "kiyim-pos-secure-jwt-secret-2026-development-only");

export const JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ||
  (desktopMode
    ? getOrGeneratePersistentDesktopSecret() + "_refresh"
    : isProd
    ? (() => {
        throw new Error("CRITICAL: JWT_REFRESH_SECRET environment variable is missing in production!");
      })()
    : "kiyim-pos-secure-jwt-refresh-secret-2026-development-only");

export const COOKIE_NAME = "kiyim_pos_token";
export const LEGACY_COOKIE_NAME = "kiyim_pos_session";
export const REFRESH_COOKIE_NAME = "kiyim_pos_refresh";
export const ADMIN_ACTIVE_COOKIE = "kiyim_pos_admin_active";

export const ACCESS_TOKEN_EXPIRY = "15m";
export const REFRESH_TOKEN_EXPIRY = "7d";
export const ADMIN_LOCK_TIMEOUT_SECONDS = 30; // 30 seconds inactivity for Admin

// Rate limiter memory store
interface RateLimitEntry {
  attempts: number;
  firstAttempt: number;
  blockedUntil?: number;
}
const rateLimitMap = new Map<string, RateLimitEntry>();

export function checkRateLimit(
  key: string,
  maxAttempts = 5,
  windowMs = 60 * 1000
): { allowed: boolean; retryAfter?: number } {
  const now = Date.now();
  const entry = rateLimitMap.get(key);

  if (!entry) return { allowed: true };

  if (entry.blockedUntil && entry.blockedUntil > now) {
    return {
      allowed: false,
      retryAfter: Math.ceil((entry.blockedUntil - now) / 1000),
    };
  }

  // If window expired, reset
  if (now - entry.firstAttempt > windowMs) {
    rateLimitMap.delete(key);
    return { allowed: true };
  }

  if (entry.attempts >= maxAttempts) {
    entry.blockedUntil = now + windowMs;
    return {
      allowed: false,
      retryAfter: Math.ceil(windowMs / 1000),
    };
  }

  return { allowed: true };
}

export function recordFailedAttempt(key: string, maxAttempts = 5, windowMs = 60 * 1000): void {
  const now = Date.now();
  const entry = rateLimitMap.get(key);
  if (!entry || now - entry.firstAttempt > windowMs) {
    rateLimitMap.set(key, { attempts: 1, firstAttempt: now });
  } else {
    entry.attempts += 1;
    if (entry.attempts >= maxAttempts) {
      entry.blockedUntil = now + windowMs;
    }
  }
}

export function clearRateLimit(key: string): void {
  rateLimitMap.delete(key);
}

export function getClientIp(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "127.0.0.1"
  );
}

// Password operations
export async function hashPassword(password: string): Promise<string> {
  return await bcrypt.hash(password, 10);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return await bcrypt.compare(password, hash);
}

// Refresh token hashing
export function hashRefreshToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// Token generation
export function createAccessToken(payload: SafeUser): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: ACCESS_TOKEN_EXPIRY });
}

export function createRefreshToken(payload: { _id: string; role: UserRole }): string {
  return jwt.sign(
    { _id: payload._id, role: payload.role, jti: crypto.randomUUID() },
    JWT_REFRESH_SECRET,
    { expiresIn: REFRESH_TOKEN_EXPIRY }
  );
}

// Backwards-compatible alias
export function createToken(payload: SafeUser): string {
  return createAccessToken(payload);
}

export function verifyAccessToken(token: string): SafeUser | null {
  try {
    return jwt.verify(token, JWT_SECRET) as SafeUser;
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token: string): { _id: string; role: UserRole } | null {
  try {
    return jwt.verify(token, JWT_REFRESH_SECRET) as { _id: string; role: UserRole };
  } catch {
    return null;
  }
}

export function verifyToken(token: string): SafeUser | null {
  return verifyAccessToken(token);
}

export function toSafeUser(user: User): SafeUser {
  const { passwordHash, refreshTokenHash, prevRefreshTokenHash, verificationCode, ...safe } = user;
  return safe;
}

// Session resolution
export async function getSessionUser(req: NextRequest): Promise<User | null> {
  let token = req.cookies.get(COOKIE_NAME)?.value || req.cookies.get(LEGACY_COOKIE_NAME)?.value;
  if (!token) {
    const authHeader = req.headers.get("authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.substring(7).trim();
    }
  }

  if (!token) return null;

  const decoded = verifyAccessToken(token);
  if (!decoded || !decoded._id) return null;

  const user = await DBStore.getUserById(decoded._id);
  if (!user || user.isBlocked || user.isPendingApproval) return null;
  if (!isDemoReadOnly() && !user.refreshTokenHash) return null;

  return user;
}

// Admin 30-Second Inactivity Lock Check
export function isUserAdminLocked(user: User, req?: NextRequest): boolean {
  if (user.role !== "ADMIN") return false;

  // In Demo Read-Only mode, DB adminUnlockedAt is not mutated; rely on signed/httpOnly active cookie
  if (isDemoReadOnly()) {
    const activeCookie = req?.cookies.get(ADMIN_ACTIVE_COOKIE)?.value;
    if (!activeCookie) return true;
    const ts = Number(activeCookie);
    return isNaN(ts) || Date.now() - ts >= ADMIN_LOCK_TIMEOUT_SECONDS * 1000;
  }

  // 1. Server-side DB timestamp is the primary authoritative source of truth
  if (!user.adminUnlockedAt) return true;

  const lastActive = new Date(user.adminUnlockedAt).getTime();
  if (isNaN(lastActive) || Date.now() - lastActive >= ADMIN_LOCK_TIMEOUT_SECONDS * 1000) {
    return true;
  }

  // 2. If request cookie is checked, verify it hasn't expired either
  if (req) {
    const activeCookie = req.cookies.get(ADMIN_ACTIVE_COOKIE)?.value;
    if (activeCookie) {
      const ts = Number(activeCookie);
      if (!isNaN(ts) && Date.now() - ts >= ADMIN_LOCK_TIMEOUT_SECONDS * 1000) {
        return true;
      }
    }
  }

  return false;
}

export async function checkAuth(
  req: NextRequest,
  allowedRoles?: UserRole[],
  options?: { requireAdminUnlocked?: boolean }
): Promise<{ user: User | null; error?: { status: number; message: string; locked?: boolean } }> {
  if (isDemoReadOnly() && !isAllowedInDemoReadOnly(req.method, req.nextUrl?.pathname || "")) {
    return {
      user: null,
      error: {
        status: 403,
        message: "Demo rejimida ma'lumotlarni o'zgartirish yoki o'chirish taqiqlangan (Read-Only)",
      },
    };
  }

  const user = await getSessionUser(req);
  if (!user) {
    return {
      user: null,
      error: { status: 401, message: "Tizimga kirilmagan yoki sessiya muddati tugagan" },
    };
  }

  if (user.isBlocked) {
    return {
      user: null,
      error: { status: 403, message: "Ushbu foydalanuvchi akkaunti bloklangan" },
    };
  }

  if (user.isPendingApproval) {
    return {
      user: null,
      error: { status: 403, message: "Akkaunt do‘kon ma’muriyati tomonidan tasdiqlanishi kutilmoqda" },
    };
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return {
      user,
      error: {
        status: 403,
        message: `Ruxsat berilmagan. Ushbu amal faqat quyidagi rollarga ruxsat etilgan: ${allowedRoles.join(", ")}`,
      },
    };
  }

  if (user.role === "ADMIN" && options?.requireAdminUnlocked && isUserAdminLocked(user, req)) {
    return {
      user,
      error: {
        status: 423,
        locked: true,
        message: "Admin paneli 30 soniya harakatsizlik sababli qulflangan. Iltimos, parolni kiriting.",
      },
    };
  }

  return { user };
}

// Cookie management
export function setAuthCookies(
  res: NextResponse,
  accessToken: string,
  refreshToken?: string
): NextResponse {
  const isSecure = process.env.NODE_ENV === "production";

  // Access Token (15 mins)
  res.cookies.set({
    name: COOKIE_NAME,
    value: accessToken,
    httpOnly: true,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
    maxAge: 15 * 60,
  });

  // Legacy cookie for seamless backwards compatibility
  res.cookies.set({
    name: LEGACY_COOKIE_NAME,
    value: accessToken,
    httpOnly: true,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
    maxAge: 15 * 60,
  });

  // Refresh Token (7 days)
  if (refreshToken) {
    res.cookies.set({
      name: REFRESH_COOKIE_NAME,
      value: refreshToken,
      httpOnly: true,
      secure: isSecure,
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });
  }

  return res;
}

export function setSessionCookie(res: NextResponse, token: string): NextResponse {
  return setAuthCookies(res, token);
}

export function setAdminActiveCookie(res: NextResponse): NextResponse {
  res.cookies.set({
    name: ADMIN_ACTIVE_COOKIE,
    value: String(Date.now()),
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ADMIN_LOCK_TIMEOUT_SECONDS,
  });
  return res;
}

export function removeAuthCookies(res: NextResponse): NextResponse {
  const isSecure = process.env.NODE_ENV === "production";
  const cookieNames = [COOKIE_NAME, LEGACY_COOKIE_NAME, REFRESH_COOKIE_NAME, ADMIN_ACTIVE_COOKIE];

  for (const name of cookieNames) {
    res.cookies.set({
      name,
      value: "",
      httpOnly: true,
      secure: isSecure,
      sameSite: "lax",
      path: "/",
      expires: new Date(0),
      maxAge: 0,
    });
    try {
      res.cookies.delete(name);
    } catch {}
  }
  return res;
}

export function removeSessionCookie(res: NextResponse): NextResponse {
  return removeAuthCookies(res);
}
