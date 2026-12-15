import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    const product = await DBStore.getProductById(id);
    if (!product) {
      return NextResponse.json({ success: false, error: "Mahsulot topilmadi" }, { status: 404 });
    }

    return NextResponse.json({ success: true, product });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user: admin, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !admin) {
      return NextResponse.json(
        {
          success: false,
          error: error?.message || "Faqat Administrator mahsulotni tahrirlay oladi",
          locked: error?.locked,
        },
        { status: error?.status || 403 }
      );
    }

    const existing = await DBStore.getProductById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: "Mahsulot topilmadi" }, { status: 404 });
    }

    const body = await req.json();
    const { name, price, cost, stock, category, size, color, barcode, minStock, allowDiscount } = body;

    const updates: any = {};
    const oldValues: any = {};
    const newValues: any = {};

    if (name !== undefined) {
      oldValues.name = existing.name;
      newValues.name = name;
      updates.name = name;
    }
    if (price !== undefined) {
      oldValues.price = existing.price;
      newValues.price = Number(price);
      updates.price = Number(price);
    }
    if (cost !== undefined) {
      oldValues.cost = existing.cost;
      newValues.cost = Number(cost);
      updates.cost = Number(cost);
    }
    if (stock !== undefined) {
      oldValues.stock = existing.stock;
      newValues.stock = Number(stock);
      updates.stock = Number(stock);
    }
    if (category !== undefined) updates.category = category;
    if (size !== undefined) updates.size = size;
    if (color !== undefined) updates.color = color;
    if (barcode !== undefined) {
      const cleanBarcode = String(barcode).trim();
      if (cleanBarcode) {
        const conflict = await DBStore.getProductByBarcode(cleanBarcode);
        if (conflict && conflict._id !== id) {
          return NextResponse.json(
            { success: false, error: `Ushbu shtrix-kod (${cleanBarcode}) allaqachon boshqa mahsulotga ("${conflict.name}") biriktirilgan` },
            { status: 400 }
          );
        }
      }
      updates.barcode = cleanBarcode;
      oldValues.barcode = existing.barcode;
      newValues.barcode = cleanBarcode;
    }
    if (minStock !== undefined) updates.minStock = Number(minStock);
    if (allowDiscount !== undefined) {
      oldValues.allowDiscount = existing.allowDiscount !== false;
      newValues.allowDiscount = Boolean(allowDiscount);
      updates.allowDiscount = Boolean(allowDiscount);
    }

    const updated = await DBStore.updateProduct(id, updates);

    await DBStore.logAudit({
      userId: admin._id,
      userName: admin.name,
      userRole: "ADMIN",
      action: `Mahsulot ma’lumotlari o‘zgartirildi: ${existing.name} (${existing.sku})`,
      entity: "product",
      entityId: id,
      oldValue: oldValues,
      newValue: newValues,
    });

    return NextResponse.json({
      success: true,
      message: "Mahsulot yangilandi",
      product: updated,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export const PUT = PATCH;

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { user: admin, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !admin) {
      return NextResponse.json(
        {
          success: false,
          error: error?.message || "Faqat Administrator mahsulotni o‘chira oladi",
          locked: error?.locked,
        },
        { status: error?.status || 403 }
      );
    }

    const existing = await DBStore.getProductById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: "Mahsulot topilmadi" }, { status: 404 });
    }

    await DBStore.deleteProduct(id);

    await DBStore.logAudit({
      userId: admin._id,
      userName: admin.name,
      userRole: "ADMIN",
      action: `Mahsulot o‘chirildi: ${existing.name} (${existing.sku})`,
      entity: "product",
      entityId: id,
      oldValue: { name: existing.name, sku: existing.sku, barcode: existing.barcode, price: existing.price },
    });

    return NextResponse.json({ success: true, message: "Mahsulot o‘chirildi" });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
