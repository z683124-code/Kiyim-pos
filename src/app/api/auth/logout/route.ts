import { NextRequest, NextResponse } from "next/server";
import { removeAuthCookies, getSessionUser } from "@/lib/auth";
import { DBStore } from "@/lib/db";
import { isDemoReadOnly } from "@/lib/demo-guard";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser(req);
    if (user && !isDemoReadOnly()) {
      // Invalidate refresh token and admin active state on server
      await DBStore.updateUser(user._id, {
        refreshTokenHash: undefined,
        prevRefreshTokenHash: undefined,
        adminUnlockedAt: undefined,
      });
      await DBStore.logAudit({
        userId: user._id,
        userName: user.name,
        userRole: user.role,
        action: `Tizimdan muvaffaqiyatli chiqdi (${user.role}). Sessiya va tokenlar bekor qilindi.`,
        entity: "auth",
        entityId: user._id,
      });
    }

    const response = NextResponse.json({
      success: true,
      message: "Tizimdan muvaffaqiyatli chiqildi. Barcha sessiyalar tozalandi.",
    });

    response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    response.headers.set("Pragma", "no-cache");
    response.headers.set("Expires", "0");

    return removeAuthCookies(response);
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
