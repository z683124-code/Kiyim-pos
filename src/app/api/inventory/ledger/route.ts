import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    if (user.role === "KASSIR") {
      return NextResponse.json(
        { success: false, error: "Xavfsizlik: Kassirlarga ombor harakatlari (Ledger) jurnalini ko‘rish taqiqlangan!" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const productId = searchParams.get("productId") || undefined;
    const movementType = searchParams.get("movementType") || undefined;
    const dateFrom = searchParams.get("dateFrom") || undefined;
    const dateTo = searchParams.get("dateTo") || undefined;
    const userId = searchParams.get("userId") || undefined;

    const entries = await DBStore.getInventoryLedger({
      productId,
      movementType,
      dateFrom,
      dateTo,
      userId,
    });

    const totalMovements = entries.length;
    const totalPositiveQty = entries
      .filter((e) => e.changeQty > 0)
      .reduce((s, e) => s + e.changeQty, 0);
    const totalNegativeQty = entries
      .filter((e) => e.changeQty < 0)
      .reduce((s, e) => s + Math.abs(e.changeQty), 0);

    const byType = {
      GOODS_RECEIPT: entries.filter((e) => e.movementType === "GOODS_RECEIPT").length,
      SALE: entries.filter((e) => e.movementType === "SALE").length,
      RETURN: entries.filter((e) => e.movementType === "RETURN").length,
      WRITE_OFF: entries.filter((e) => e.movementType === "WRITE_OFF").length,
      STOCK_ADJUSTMENT: entries.filter((e) => e.movementType === "STOCK_ADJUSTMENT").length,
      TRANSFER: entries.filter((e) => e.movementType === "TRANSFER").length,
    };

    return NextResponse.json({
      success: true,
      stats: {
        totalMovements,
        totalPositiveQty,
        totalNegativeQty,
        byType,
      },
      entries,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
