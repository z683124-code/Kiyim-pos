import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !user) {
      return NextResponse.json(
        {
          success: false,
          error: error?.message || "Inventarizatsiya qoldiqlarini faqat Administrator yangilay oladi",
          locked: error?.locked,
        },
        { status: error?.status || 403 }
      );
    }

    const body = await req.json();
    const { productId, actualStock, note } = body;

    const target = await DBStore.getProductById(productId);
    if (!target) {
      return NextResponse.json({ success: false, error: "Mahsulot topilmadi" }, { status: 404 });
    }

    const counted = Number(actualStock);
    if (isNaN(counted) || counted < 0) {
      return NextResponse.json({ success: false, error: "Haqiqiy qoldiq 0 yoki musbat son bo‘lishi kerak" }, { status: 400 });
    }

    const oldStock = target.stock;
    const updated = await DBStore.updateProduct(productId, { stock: counted });

    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: "ADMIN",
      action: `Inventarizatsiya: ${target.name} (${target.sku}) qoldig‘i to‘g‘rilandi`,
      entity: "inventory",
      entityId: productId,
      oldValue: { stock: oldStock },
      newValue: { stock: counted, difference: counted - oldStock, note: note || "Qoldiq tekshirildi" },
    });

    return NextResponse.json({
      success: true,
      message: `Qoldiq muvaffaqiyatli yangilandi: ${oldStock} -> ${counted} dona`,
      product: updated,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
