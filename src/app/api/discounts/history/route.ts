import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { user: admin, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !admin) {
      return NextResponse.json(
        { success: false, error: error?.message || "Faqat Administrator chegirma tarixini ko‘ra oladi", locked: error?.locked },
        { status: error?.status || 403 }
      );
    }

    const allSales = await DBStore.getSales();
    const discountSales = allSales
      .filter((s) => s.discount && s.discount > 0)
      .map((s) => ({
        saleId: s._id,
        receiptNumber: s.receiptNumber,
        registerId: s.registerId,
        registerName: s.registerName,
        cashierId: s.cashierId,
        cashierName: s.cashierName,
        subtotal: s.subtotal,
        discount: s.discount,
        discountId: s.discountId,
        discountName: s.discountName || "Qo‘lda kiritilgan chegirma",
        discountType: s.discountType || (s.discountId ? "PROMO" : "MANUAL_CASHIER"),
        discountAuthorId: s.discountAuthorId || s.cashierId,
        discountAuthorName: s.discountAuthorName || s.cashierName,
        discountReason: s.discountReason,
        total: s.total,
        paymentType: s.paymentType,
        createdAt: s.createdAt,
      }))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const totalDiscountGiven = discountSales.reduce((acc, s) => acc + s.discount, 0);
    const totalSalesWithDiscount = discountSales.length;

    return NextResponse.json({
      success: true,
      summary: {
        totalDiscountGiven,
        totalSalesWithDiscount,
      },
      history: discountSales,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
