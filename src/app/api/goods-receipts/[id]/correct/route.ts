import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { GoodsReceiptCorrection } from "@/types";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user, error } = await checkAuth(req, ["ADMIN", "TOVAR_QABUL_QILUVCHI"]);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 403 });
    }

    const receipt = await DBStore.getGoodsReceiptById(id);
    if (!receipt) {
      return NextResponse.json({ success: false, error: "Kirim hujjati topilmadi" }, { status: 404 });
    }

    const body = await req.json();
    const { reason, items: newItems } = body;

    if (!reason || reason.trim().length < 3) {
      return NextResponse.json({ success: false, error: "Tuzatish sababini to‘liq kiriting" }, { status: 400 });
    }

    if (!newItems || !Array.isArray(newItems) || newItems.length === 0) {
      return NextResponse.json({ success: false, error: "Tuzatilgan tovarlar ro‘yxatini kiriting" }, { status: 400 });
    }

    const oldItems = [...receipt.items];

    // Calculate stock deltas for each product
    // Map existing products in old items:
    const oldQtyMap = new Map<string, number>();
    for (const oldIt of oldItems) {
      if (oldIt.productId) {
        oldQtyMap.set(oldIt.productId, (oldQtyMap.get(oldIt.productId) || 0) + Number(oldIt.qty));
      }
    }

    const newQtyMap = new Map<string, number>();
    for (const newIt of newItems) {
      if (newIt.productId) {
        newQtyMap.set(newIt.productId, (newQtyMap.get(newIt.productId) || 0) + Number(newIt.qty));
      }
    }

    // Apply adjustments
    const allProductIds = Array.from(new Set([...oldQtyMap.keys(), ...newQtyMap.keys()]));
    for (const pId of allProductIds) {
      const oldQ = oldQtyMap.get(pId) || 0;
      const newQ = newQtyMap.get(pId) || 0;
      const delta = newQ - oldQ;
      if (delta !== 0) {
        await DBStore.adjustProductStock(pId, delta);
      }
    }

    const correctionRecord: GoodsReceiptCorrection = {
      correctedBy: `${user.name} (${user.role})`,
      correctedAt: new Date().toISOString(),
      reason: reason.trim(),
      oldItems,
      newItems,
    };

    const newTotalItems = newItems.reduce((s: number, x: any) => s + Number(x.qty || 0), 0);

    const updated = await DBStore.updateGoodsReceipt(id, {
      items: newItems,
      totalItems: newTotalItems,
      status: "corrected",
      corrections: [...(receipt.corrections || []), correctionRecord],
    });

    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: `Kirim hujjatiga tuzatish kiritildi: ${receipt.docNumber}`,
      entity: "goods_receipt",
      entityId: id,
      oldValue: { totalItems: receipt.totalItems, items: oldItems },
      newValue: { totalItems: newTotalItems, items: newItems, reason: reason.trim() },
    });

    return NextResponse.json({
      success: true,
      message: "Tuzatish kiritildi va ombor qoldiqlari yangilandi. Barcha o‘zgarishlar audit tarixida saqlandi.",
      receipt: updated,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
