import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { isDemoReadOnly } from "@/lib/demo-guard";
import {
  getSessionUser,
  comparePassword,
  setAdminActiveCookie,
  checkRateLimit,
  recordFailedAttempt,
  clearRateLimit,
  getClientIp,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rateKey = `admin_unlock_${ip}`;
    const rateCheck = checkRateLimit(rateKey, 5, 60 * 1000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `Juda ko‘p urinishlar bo‘ldi. Iltimos ${rateCheck.retryAfter || 60} soniyadan keyin qayta urinib ko‘ring.`,
        },
        { status: 429 }
      );
    }

    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json(
        { success: false, error: "Sessiya topilmadi. Qayta login qiling." },
        { status: 401 }
      );
    }

    if (user.role !== "ADMIN") {
      return NextResponse.json(
        { success: false, error: "Ushbu amal faqat Administrator uchun." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { password } = body;

    if (!password) {
      return NextResponse.json(
        { success: false, error: "Parolni kiriting" },
        { status: 400 }
      );
    }

    const isValid = await comparePassword(password, user.passwordHash);
    if (!isValid) {
      recordFailedAttempt(rateKey);
      return NextResponse.json(
        { success: false, error: "Kiritilgan parol noto‘g‘ri" },
        { status: 401 }
      );
    }

    clearRateLimit(rateKey);

    // Update server-side activity timestamp (skipped in Demo Read-Only mode)
    const now = new Date().toISOString();
    if (!isDemoReadOnly()) {
      await DBStore.updateUser(user._id, { adminUnlockedAt: now });

      await DBStore.logAudit({
        userId: user._id,
        userName: user.name,
        userRole: "ADMIN",
        action: "Admin paneli parol orqali qulfdan chiqarildi (Re-authentication unlock).",
        entity: "auth",
        entityId: user._id,
      });
    }

    const response = NextResponse.json({
      success: true,
      message: "Admin paneli muvaffaqiyatli qulfdan chiqarildi",
      adminUnlockedAt: now,
    });

    response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
    setAdminActiveCookie(response);

    return response;
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
