import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { ZReport } from "@/types";

export const dynamic = "force-dynamic";

// GET /api/shifts/[id]/z-report — Yakuniy Z-Hisobotini olish
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    const { id } = await params;
    const shift = await DBStore.getShiftById(id);
    if (!shift) {
      return NextResponse.json({ success: false, error: "Smena topilmadi" }, { status: 404 });
    }

    // Xavfsizlik: Kassir faqat o'z smenasining Z-hisobotini ko'ra oladi
    if (user.role === "KASSIR" && shift.cashierId !== user._id) {
      return NextResponse.json(
        { success: false, error: "Xavfsizlik: Boshqa kassirning Z-hisobotini ko‘rish taqiqlangan!" },
        { status: 403 }
      );
    }

    if (shift.status !== "closed" || !shift.closedAt) {
      return NextResponse.json(
        {
          success: false,
          error: "Z-Hisobot faqat smena to‘liq yopilgandan so‘ng shakllantiriladi! Ochiq smena uchun oraliq X-Hisobotini oling.",
        },
        { status: 400 }
      );
    }

    const zReport: ZReport = {
      reportType: "Z_REPORT",
      zReportNumber: shift.zReportNumber || "Z-0001",
      generatedAt: shift.zReportGeneratedAt || shift.closedAt,
      shiftId: shift._id,
      shiftNumber: shift.shiftNumber,
      registerId: shift.registerId,
      registerName: shift.registerName,
      cashierId: shift.cashierId,
      cashierName: shift.cashierName,
      openedAt: shift.openedAt,
      closedAt: shift.closedAt,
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
      expectedCash: shift.expectedCash,
      actualCash: shift.actualCash || 0,
      difference: shift.difference || 0,
      differenceNote: shift.differenceNote,
      closeNote: shift.closeNote,
      cashIn: shift.cashIn || 0,
      cashOut: shift.cashOut || 0,
      cashOperations: shift.cashOperations || [],
      isTest: shift.isTest || false,
    };

    return NextResponse.json({ success: true, zReport, report: zReport });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
