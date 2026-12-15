import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { calculateBonusForSale, normalizeCardNumber } from "@/lib/bonus";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["ADMIN", "KASSIR"]);
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz" },
        { status: error?.status || 401 }
      );
    }

    const body = await req.json();
    const items = Array.isArray(body.items) ? body.items : [];
    const bonusCardNumber = normalizeCardNumber(body.bonusCardNumber || "");
    const existingDiscount = Math.max(0, Math.round(Number(body.existingDiscount || 0)));
    const requestedBonus = Math.floor(Number(body.requestedBonus || 0));

    if (items.length === 0) {
      return NextResponse.json({ success: false, error: "Savat bo‘sh" }, { status: 400 });
    }
    if (!bonusCardNumber) {
      return NextResponse.json({ success: false, error: "Karta raqami kiritilmagan" }, { status: 400 });
    }

    const card = await DBStore.getBonusCardByNumber(bonusCardNumber);
    if (!card || !card.isActive) {
      return NextResponse.json({ success: false, error: "Bonus karta topilmadi yoki faol emas" }, { status: 404 });
    }

    const resolvedItems = [];
    for (const item of items) {
      const product = await DBStore.getProductById(item.productId);
      if (!product) {
        return NextResponse.json({ success: false, error: `Mahsulot topilmadi: ${item.productId}` }, { status: 400 });
      }
      resolvedItems.push({
        productId: product._id,
        name: product.name,
        price: product.price,
        qty: Number(item.qty || 1),
        isBonusStampEligible: Boolean(product.isBonusStampEligible),
      });
    }

    const preview = calculateBonusForSale({
      items: resolvedItems,
      card,
      existingDiscount,
      requestedBonus,
    });

    return NextResponse.json({
      success: true,
      card,
      preview,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 400 });
  }
}
