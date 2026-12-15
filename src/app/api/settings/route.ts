import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const settings = await DBStore.getSettings();
    return NextResponse.json({ success: true, settings });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Sozlamalarni faqat Administrator o‘zgartira oladi", locked: error?.locked },
        { status: error?.status || 403 }
      );
    }

    const body = await req.json();
    const oldSettings = await DBStore.getSettings();
    const updated = await DBStore.updateSettings(body);

    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: "ADMIN",
      action: "Do‘kon sozlamalari yangilandi",
      entity: "settings",
      oldValue: oldSettings,
      newValue: updated,
    });

    return NextResponse.json({
      success: true,
      message: "Sozlamalar saqlandi",
      settings: updated,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
