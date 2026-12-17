import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { getSessionUser, setAdminActiveCookie, isUserAdminLocked } from "@/lib/auth";
import { isDemoReadOnly } from "@/lib/demo-guard";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser(req);
    if (!user || user.role !== "ADMIN") {
      return NextResponse.json({ success: false, error: "Ruxsatsiz" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));

    // Admin qo'lda yoki 30 soniyalik taymer orqali qulflanishi
    if (body.forceLock) {
      const lockedTime = new Date(0).toISOString();
      if (!isDemoReadOnly()) {
        await DBStore.updateUser(user._id, { adminUnlockedAt: lockedTime });
      }
      const res = NextResponse.json({ success: true, adminLocked: true, locked: true });
      res.cookies.delete("kiyim_pos_admin_active");
      return res;
    }

    // Agar admin allaqachon qulflangan bo'lsa, heartbeat qabul qilinmaydi (parol kiritilishi shart)
    if (isUserAdminLocked(user, req)) {
      return NextResponse.json(
        { success: false, locked: true, error: "Admin paneli qulflangan. Parol kiritish talab etiladi." },
        { status: 423 }
      );
    }

    const now = new Date().toISOString();
    if (!isDemoReadOnly()) {
      await DBStore.updateUser(user._id, { adminUnlockedAt: now });
    }

    const res = NextResponse.json({ success: true, activeAt: now });
    res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
    setAdminActiveCookie(res);

    return res;
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
