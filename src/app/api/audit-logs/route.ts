import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Audit jurnalini faqat Administrator ko‘ra oladi", locked: error?.locked },
        { status: error?.status || 403 }
      );
    }

    const logs = await DBStore.getAuditLogs();
    return NextResponse.json({ success: true, logs });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
