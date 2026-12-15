import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { Discount, DiscountType } from "@/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    const allDiscounts = await DBStore.getDiscounts();

    // Kassir faqat faol chegirmalarni ko'radi
    if (user.role === "KASSIR") {
      const active = allDiscounts.filter((d) => d.isActive);
      return NextResponse.json({ success: true, discounts: active });
    }

    // Admin barcha chegirmalarni ko'radi
    return NextResponse.json({ success: true, discounts: allDiscounts });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user: admin, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !admin) {
      return NextResponse.json(
        { success: false, error: error?.message || "Faqat Administrator chegirma yarata oladi", locked: error?.locked },
        { status: error?.status || 403 }
      );
    }

    const body = await req.json();
    const { name, code, type, value, minOrderAmount, maxDiscountAmount, excludedProductIds, isActive } = body;

    if (!name || typeof name !== "string" || name.trim().length < 2) {
      return NextResponse.json({ success: false, error: "Chegirma nomini to‘liq kiriting (kamida 2 belgi)" }, { status: 400 });
    }

    const discountType: DiscountType = type === "PERCENT" ? "PERCENT" : "FIXED";
    const numValue = Number(value);

    if (isNaN(numValue) || numValue <= 0) {
      return NextResponse.json({ success: false, error: "Chegirma qiymati 0 dan katta bo‘lishi kerak" }, { status: 400 });
    }

    if (discountType === "PERCENT" && (numValue < 1 || numValue > 100)) {
      return NextResponse.json({ success: false, error: "Foizli chegirma 1% dan 100% gacha bo‘lishi shart" }, { status: 400 });
    }

    // Unikal promo-kod tekshiruvi (agar ko'rsatilgan bo'lsa)
    const cleanCode = code ? String(code).trim().toUpperCase() : undefined;
    if (cleanCode) {
      const existing = await DBStore.getDiscountByCode(cleanCode);
      if (existing) {
        return NextResponse.json({ success: false, error: `"${cleanCode}" promo-kodi bilan chegirma allaqachon mavjud` }, { status: 400 });
      }
    }

    const now = new Date().toISOString();
    const newDiscount: Discount = {
      _id: "disc_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      name: name.trim(),
      code: cleanCode,
      type: discountType,
      value: numValue,
      minOrderAmount: minOrderAmount ? Number(minOrderAmount) : undefined,
      maxDiscountAmount: maxDiscountAmount ? Number(maxDiscountAmount) : undefined,
      excludedProductIds: Array.isArray(excludedProductIds) ? excludedProductIds : [],
      isActive: isActive !== false,
      createdBy: admin._id,
      createdByName: admin.name,
      createdAt: now,
      updatedAt: now,
    };

    await DBStore.createDiscount(newDiscount);

    await DBStore.logAudit({
      userId: admin._id,
      userName: admin.name,
      userRole: "ADMIN",
      action: `Yangi chegirma yaratildi: "${newDiscount.name}" (${discountType === "PERCENT" ? `${numValue}%` : `${numValue} so‘m`})`,
      entity: "discount",
      entityId: newDiscount._id,
      newValue: newDiscount,
    });

    return NextResponse.json({
      success: true,
      message: "Yangi chegirma muvaffaqiyatli yaratildi",
      discount: newDiscount,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
