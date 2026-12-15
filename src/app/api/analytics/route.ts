import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

// GET /api/analytics — Professional savdo, foyda va tovar analitikasi
export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    // Xavfsizlik: Faqat ADMIN ko'ra oladi
    if (user.role !== "ADMIN") {
      return NextResponse.json(
        { success: false, error: "Xavfsizlik: Do‘konning professional analitikasini faqat Admin ko‘ra oladi!" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const period = searchParams.get("period") || "month";
    const includeTest = searchParams.get("includeTest") === "true";
    let dateFrom = searchParams.get("dateFrom");
    let dateTo = searchParams.get("dateTo");

    const now = new Date();

    if (!dateFrom || !dateTo) {
      if (period === "today") {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
        dateFrom = start.toISOString();
        dateTo = end.toISOString();
      } else if (period === "week") {
        const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        dateFrom = start.toISOString();
        dateTo = now.toISOString();
      } else {
        // default: last 30 days
        const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        dateFrom = start.toISOString();
        dateTo = now.toISOString();
      }
    }

    const summary = await DBStore.getAnalyticsSummary({
      dateFrom,
      dateTo,
      includeTest,
    });
    summary.period = period as any;

    return NextResponse.json({
      success: true,
      analytics: summary,
      summary,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
