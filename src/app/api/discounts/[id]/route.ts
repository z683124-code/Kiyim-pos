import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user: admin, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !admin) {
      return NextResponse.json(
        { success: false, error: error?.message || "Faqat Administrator chegirmani o‘zgartira oladi", locked: error?.locked },
        { status: error?.status || 403 }
      );
    }

    const existing = await DBStore.getDiscountById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: "Chegirma topilmadi" }, { status: 404 });
    }

    const body = await req.json();
    const { name, code, type, value, minOrderAmount, maxDiscountAmount, excludedProductIds, isActive } = body;

    const updates: any = {};
    if (name !== undefined) updates.name = String(name).trim();
    if (code !== undefined) updates.code = code ? String(code).trim().toUpperCase() : undefined;
    if (type !== undefined) updates.type = type === "PERCENT" ? "PERCENT" : "FIXED";
    if (value !== undefined) {
      const v = Number(value);
      if (isNaN(v) || v <= 0) {
        return NextResponse.json({ success: false, error: "Chegirma qiymati musbat son bo‘lishi kerak" }, { status: 400 });
      }
      updates.value = v;
    }
    if (minOrderAmount !== undefined) updates.minOrderAmount = minOrderAmount ? Number(minOrderAmount) : undefined;
    if (maxDiscountAmount !== undefined) updates.maxDiscountAmount = maxDiscountAmount ? Number(maxDiscountAmount) : undefined;
    if (excludedProductIds !== undefined) updates.excludedProductIds = Array.isArray(excludedProductIds) ? excludedProductIds : [];
    if (isActive !== undefined) updates.isActive = Boolean(isActive);

    const updated = await DBStore.updateDiscount(id, updates);

    await DBStore.logAudit({
      userId: admin._id,
      userName: admin.name,
      userRole: "ADMIN",
      action: `Chegirma o‘zgartirildi: "${existing.name}"`,
      entity: "discount",
      entityId: id,
      oldValue: existing,
      newValue: updated,
    });

    return NextResponse.json({
      success: true,
      message: "Chegirma muvaffaqiyatli yangilandi",
      discount: updated,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user: admin, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !admin) {
      return NextResponse.json(
        { success: false, error: error?.message || "Faqat Administrator chegirmani o‘chira oladi", locked: error?.locked },
        { status: error?.status || 403 }
      );
    }

    const existing = await DBStore.getDiscountById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: "Chegirma topilmadi" }, { status: 404 });
    }

    await DBStore.deleteDiscount(id);

    await DBStore.logAudit({
      userId: admin._id,
      userName: admin.name,
      userRole: "ADMIN",
      action: `Chegirma o‘chirildi: "${existing.name}"`,
      entity: "discount",
      entityId: id,
      oldValue: existing,
    });

    return NextResponse.json({
      success: true,
      message: "Chegirma muvaffaqiyatli o‘chirildi",
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
