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
    const { user, error } = await checkAuth(req, ["KASSIR", "ADMIN"]);
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz" },
        { status: error?.status || 401 }
      );
    }

    const cart = await DBStore.getParkedCartById(id);
    if (!cart) {
      return NextResponse.json(
        { success: false, error: "Saqlangan savat topilmadi" },
        { status: 404 }
      );
    }

    // Cashier isolation check: Kassir faqat o'zi saqlagan savatni ko'ra oladi
    if (user.role === "KASSIR" && cart.cashierId !== user._id) {
      return NextResponse.json(
        { success: false, error: "Ushbu savatga kirish huquqingiz yo‘q" },
        { status: 403 }
      );
    }

    // Live inventory check for items
    const stockStatus: Record<string, { currentStock: number; isAvailable: boolean }> = {};
    for (const item of cart.items) {
      const prod = await DBStore.getProductById(item.productId);
      const currentStock = prod ? prod.stock : 0;
      stockStatus[item.productId] = {
        currentStock,
        isAvailable: currentStock >= item.qty,
      };
    }

    return NextResponse.json({
      success: true,
      parkedCart: cart,
      stockStatus,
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
    const { user, error } = await checkAuth(req, ["KASSIR", "ADMIN"]);
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz" },
        { status: error?.status || 401 }
      );
    }

    const cart = await DBStore.getParkedCartById(id);
    if (!cart) {
      return NextResponse.json(
        { success: false, error: "Saqlangan savat topilmadi" },
        { status: 404 }
      );
    }

    // Cashier isolation check
    if (user.role === "KASSIR" && cart.cashierId !== user._id) {
      return NextResponse.json(
        { success: false, error: "Boshqa kassirning savatini o‘chirish mumkin emas" },
        { status: 403 }
      );
    }

    await DBStore.deleteParkedCart(id);

    // Audit log
    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: "DELETE_PARKED_CART",
      entity: "cart",
      entityId: id,
      oldValue: {
        name: cart.name,
        subtotal: cart.subtotal,
        itemsCount: cart.items.length,
      },
    });

    return NextResponse.json({ success: true, message: "Saqlangan savat o‘chirildi" });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
