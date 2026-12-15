import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { getSessionUser, toSafeUser, isUserAdminLocked } from "@/lib/auth";
import { isDemoMode } from "@/lib/desktop-storage";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const userCount = await DBStore.countUsers();
    const initialized = userCount > 0;
    const settings = await DBStore.getSettings();

    let currentUser = null;
    let adminLocked = false;

    if (initialized) {
      const user = await getSessionUser(req);
      if (user) {
        if (user.registerId) {
          const reg = await DBStore.getRegisterById(user.registerId);
          user.registerName = reg ? reg.name : undefined;
        }
        currentUser = toSafeUser(user);
        if (user.role === "ADMIN") {
          adminLocked = isUserAdminLocked(user, req);
        }
      }
    }

    const demoMode = isDemoMode();
    const res = NextResponse.json({
      success: true,
      initialized,
      userCount,
      user: currentUser,
      adminLocked,
      settings,
      demoMode,
      demoDbPath: demoMode ? "scratch/presentation_demo/pos_store.demo.db" : null,
    });

    res.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    res.headers.set("Pragma", "no-cache");
    res.headers.set("Expires", "0");

    return res;
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
