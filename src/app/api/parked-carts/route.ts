import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { ParkedCart, ParkedCartItem } from "@/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["KASSIR", "ADMIN"]);
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz" },
        { status: error?.status || 401 }
      );
    }

    // Cashier isolation: Kassir faqat o'zi saqlagan savatlarni ko'ra oladi
    const query: { cashierId?: string; registerId?: string } = {};
    if (user.role === "KASSIR") {
      query.cashierId = user._id;
    }

    const parkedCarts = await DBStore.getParkedCarts(query);

    return NextResponse.json({
      success: true,
      parkedCarts,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["KASSIR", "ADMIN"]);
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz" },
        { status: error?.status || 401 }
      );
    }

    const body = await req.json();
    const {
      name,
      note,
      items,
      discountMode,
      selectedPromoId,
      manualDiscountSum,
    } = body;

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, error: "Saqlash uchun savatda kamida bitta tovar bo‘lishi lozim" },
        { status: 400 }
      );
    }

    // Server-side validation of products and snapshot prices
    const validatedItems: ParkedCartItem[] = [];
    let calculatedSubtotal = 0;

    for (const item of items) {
      if (!item.productId || !item.qty || item.qty <= 0) {
        return NextResponse.json(
          { success: false, error: "Savatdagi mahsulot miqdori noto‘g‘ri" },
          { status: 400 }
        );
      }

      const product = await DBStore.getProductById(item.productId);
      if (!product) {
        return NextResponse.json(
          { success: false, error: `Mahsulot (ID: ${item.productId}) topilmadi` },
          { status: 404 }
        );
      }

      const itemTotal = product.price * item.qty;
      calculatedSubtotal += itemTotal;

      validatedItems.push({
        productId: product._id,
        name: product.name,
        sku: product.sku,
        barcode: product.barcode,
        size: product.size,
        color: product.color,
        price: product.price, // Server authoritative price!
        qty: item.qty,
        allowDiscount: product.allowDiscount !== false,
      });
    }

    const now = new Date().toISOString();
    const cartId = `parked_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const cartName = (name && String(name).trim()) || `Savat #${cartId.slice(-4).toUpperCase()}`;

    const newCart: ParkedCart = {
      _id: cartId,
      name: cartName,
      note: note ? String(note).trim() : undefined,
      registerId: user.registerId || "reg_1",
      registerName: user.registerName || "Kassa 1",
      cashierId: user._id,
      cashierName: user.name,
      items: validatedItems,
      subtotal: calculatedSubtotal,
      discountMode: discountMode || "none",
      selectedPromoId: selectedPromoId || undefined,
      manualDiscountSum: typeof manualDiscountSum === "number" ? manualDiscountSum : 0,
      createdAt: now,
      updatedAt: now,
    };

    await DBStore.createParkedCart(newCart);

    // Audit log
    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: "PARK_CART",
      entity: "cart",
      entityId: newCart._id,
      newValue: {
        name: newCart.name,
        itemsCount: newCart.items.length,
        subtotal: newCart.subtotal,
        registerId: newCart.registerId,
      },
    });

    return NextResponse.json({
      success: true,
      parkedCart: newCart,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
