import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { isDemoReadOnly } from "@/lib/demo-guard";
import {
  REFRESH_COOKIE_NAME,
  verifyRefreshToken,
  hashRefreshToken,
  createAccessToken,
  createRefreshToken,
  toSafeUser,
  setAuthCookies,
  removeAuthCookies,
} from "@/lib/auth";
import { SafeUser } from "@/types";

export const dynamic = "force-dynamic";

// Concurrency-safe single-flight promise map per user ID
interface RotationResult {
  status: number;
  body: any;
  tokens?: {
    accessToken: string;
    refreshToken: string;
  };
}

const inFlightRefreshes = new Map<string, Promise<RotationResult>>();

// Cache of immediate previous rotations to provide strict, idempotent responses
// for in-flight concurrent requests within a tight 5-second window
interface CachedRotation {
  accessToken: string;
  refreshToken: string;
  userSafe: SafeUser;
  rotatedAt: number;
}
const recentRotations = new Map<string, CachedRotation>();
const CONCURRENCY_WINDOW_MS = 5000; // 5 seconds strict idempotency window

function pruneRecentRotations() {
  const now = Date.now();
  for (const [k, v] of recentRotations.entries()) {
    if (now - v.rotatedAt > 15000) {
      recentRotations.delete(k);
    }
  }
}

export async function POST(req: NextRequest) {
  try {
    const refreshToken = req.cookies.get(REFRESH_COOKIE_NAME)?.value;

    if (!refreshToken) {
      return NextResponse.json(
        { success: false, error: "Refresh token topilmadi" },
        { status: 401 }
      );
    }

    // 1. Verify token signature
    const decoded = verifyRefreshToken(refreshToken);
    if (!decoded || !decoded._id) {
      const res = NextResponse.json(
        { success: false, error: "Refresh token yaroqsiz yoki muddati o‘tgan" },
        { status: 401 }
      );
      return removeAuthCookies(res);
    }

    const userId = decoded._id;

    // Demo Read-Only mode: stateless refresh without DB writes and without extending refresh token expiry
    if (isDemoReadOnly()) {
      const demoUser = await DBStore.getUserById(userId);
      if (!demoUser || demoUser.isBlocked || demoUser.isPendingApproval || decoded.role !== demoUser.role) {
        const res = NextResponse.json(
          { success: false, error: "Foydalanuvchi topilmadi yoki bloklangan" },
          { status: 401 }
        );
        return removeAuthCookies(res);
      }

      const safe = toSafeUser(demoUser);
      const newAccessToken = createAccessToken(safe);
      const res = NextResponse.json({
        success: true,
        message: "Token muvaffaqiyatli yangilandi (Demo)",
        user: safe,
        token: newAccessToken,
      });
      res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
      // Update access token cookies only; keep original refresh token expiry intact
      setAuthCookies(res, newAccessToken);
      return res;
    }

    // 2. Server-side single-flight mutex: if a refresh for this user is currently in flight, wait for it
    const existingPromise = inFlightRefreshes.get(userId);
    if (existingPromise) {
      const result = await existingPromise;
      const res = NextResponse.json(result.body, { status: result.status });
      res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
      if (result.tokens) {
        setAuthCookies(res, result.tokens.accessToken, result.tokens.refreshToken);
      } else if (result.status === 401) {
        removeAuthCookies(res);
      }
      return res;
    }

    // 3. Process the refresh with concurrency protection
    const rotationPromise = (async (): Promise<RotationResult> => {
      pruneRecentRotations();

      const user = await DBStore.getUserById(userId);
      if (!user || user.isBlocked || !user.refreshTokenHash) {
        return {
          status: 401,
          body: { success: false, error: "Foydalanuvchi topilmadi yoki token bekor qilingan" },
        };
      }

      const incomingHash = hashRefreshToken(refreshToken);

      // Check for in-flight idempotent replay (e.g. from parallel browser tabs within 5 seconds)
      if (user.prevRefreshTokenHash && incomingHash === user.prevRefreshTokenHash) {
        const elapsed = user.prevRotatedAt
          ? Date.now() - new Date(user.prevRotatedAt).getTime()
          : Infinity;

        if (elapsed < CONCURRENCY_WINDOW_MS) {
          const cached = recentRotations.get(incomingHash);
          const safe = toSafeUser(user);
          const accessToken = cached?.accessToken || createAccessToken(safe);
          const nextRefresh = cached?.refreshToken || "";

          return {
            status: 200,
            body: {
              success: true,
              message: "Token yangilandi (idempotent concurrent replay)",
              user: safe,
              token: accessToken,
            },
            tokens: nextRefresh
              ? { accessToken, refreshToken: nextRefresh }
              : undefined,
          };
        }
      }

      // Check if this matches current valid refreshTokenHash
      if (incomingHash === user.refreshTokenHash) {
        const newRefreshToken = createRefreshToken({ _id: user._id, role: user.role });
        const newRefreshTokenHash = hashRefreshToken(newRefreshToken);
        const nowIso = new Date().toISOString();

        // Atomically update DB with new token hash and record previous hash
        await DBStore.updateUserRefreshToken(
          user._id,
          newRefreshTokenHash,
          incomingHash,
          nowIso
        );

        const safe = toSafeUser(user);
        const newAccessToken = createAccessToken(safe);

        recentRotations.set(incomingHash, {
          accessToken: newAccessToken,
          refreshToken: newRefreshToken,
          userSafe: safe,
          rotatedAt: Date.now(),
        });

        return {
          status: 200,
          body: {
            success: true,
            message: "Token muvaffaqiyatli yangilandi",
            user: safe,
            token: newAccessToken,
          },
          tokens: {
            accessToken: newAccessToken,
            refreshToken: newRefreshToken,
          },
        };
      }

      // If hash did not match current, and was not within the 5s in-flight window:
      // THIS IS A REPLAY / REUSE ATTACK! Revoke entire token family immediately.
      await DBStore.updateUserRefreshToken(user._id, null);
      recentRotations.delete(incomingHash);

      await DBStore.logAudit({
        userId: user._id,
        userName: user.name,
        userRole: user.role,
        action: "Xavfsizlik ogohlantirishi: Eski/o‘g‘irlangan refresh token qayta ishlatilishiga urinish aniqlandi! Barcha sessiyalar bekor qilindi.",
        entity: "auth",
        entityId: user._id,
      });

      return {
        status: 401,
        body: {
          success: false,
          error: "Xavfsizlik: Token nomuvofiqligi aniqlandi. Barcha sessiyalar bekor qilindi. Qayta login qiling.",
        },
      };
    })();

    inFlightRefreshes.set(userId, rotationPromise);

    let result: RotationResult;
    try {
      result = await rotationPromise;
    } finally {
      inFlightRefreshes.delete(userId);
    }

    const response = NextResponse.json(result.body, { status: result.status });
    response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");

    if (result.tokens) {
      setAuthCookies(response, result.tokens.accessToken, result.tokens.refreshToken);
    } else if (result.status === 401) {
      removeAuthCookies(response);
    }

    return response;
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
