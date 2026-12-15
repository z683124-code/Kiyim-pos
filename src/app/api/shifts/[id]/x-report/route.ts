import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { XReport } from "@/types";

export const dynamic = "force-dynamic";

// GET /api/shifts/[id]/x-report — Oraliq X-Hisobotini generatsiya qilish
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    const { id } = await params;
    let shift = await DBStore.getShiftById(id);
    if (!shift) {
      return NextResponse.json({ success: false, error: "Smena topilmadi" }, { status: 404 });
    }

    // Xavfsizlik: Kassir faqat o'z smenasining X-hisobotini ola oladi
    if (user.role === "KASSIR" && shift.cashierId !== user._id) {
      return NextResponse.json(
        { success: false, error: "Xavfsizlik: Boshqa kassirning X-hisobotini ko‘rish taqiqlangan!" },
        { status: 403 }
      );
    }

    // Real-time server hisobini yangilaymiz
    const refreshed = await DBStore.calculateShiftTotals(shift._id);
    if (refreshed) shift = refreshed;

    const xReport: XReport = {
      reportType: "X_REPORT",
      generatedAt: new Date().toISOString(),
      shiftId: shift._id,
      shiftNumber: shift.shiftNumber,
      registerId: shift.registerId,
      registerName: shift.registerName,
      cashierId: shift.cashierId,
      cashierName: shift.cashierName,
      openedAt: shift.openedAt,
      initialCash: shift.initialCash,

      totalSalesCount: shift.totalSalesCount,
      grossSalesAmount: shift.totalSalesAmount,
      totalDiscountsAmount: shift.totalDiscountsAmount,

      byPaymentMethod: {
        cash: shift.cashSalesAmount,
        card: shift.cardSalesAmount,
        click: shift.clickSalesAmount,
        payme: shift.paymeSalesAmount,
        split: shift.splitSalesAmount,
      },

      totalReturnsCount: shift.totalReturnsCount,
      totalReturnsAmount: shift.totalReturnsAmount,
      returnsByPaymentMethod: {
        cash: shift.cashReturnsAmount,
        card: shift.cardReturnsAmount,
        click: shift.clickReturnsAmount,
        payme: shift.paymeReturnsAmount,
      },

      netRevenue: shift.netRevenue,
      currentExpectedCash: shift.expectedCash,
      cashIn: shift.cashIn || 0,
      cashOut: shift.cashOut || 0,
      cashOperations: shift.cashOperations || [],
      isTest: shift.isTest || false,
    };

    return NextResponse.json({ success: true, xReport, report: xReport });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
