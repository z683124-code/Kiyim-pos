import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    if (user.role === "TOVAR_QABUL_QILUVCHI") {
      // Tovar qabul qiluvchi: sees inventory and receipts report only
      const receipts = await DBStore.getGoodsReceipts();
      const products = await DBStore.getProducts();

      const totalReceivedUnits = receipts.reduce((s, r) => s + r.totalItems, 0);
      const totalInventoryUnits = products.reduce((s, p) => s + p.stock, 0);
      const lowStockCount = products.filter(p => p.stock <= 5).length;

      return NextResponse.json({
        success: true,
        role: user.role,
        summary: {
          totalReceiptsCount: receipts.length,
          totalReceivedUnits,
          totalInventoryUnits,
          lowStockCount,
        },
      });
    }

    const { searchParams } = new URL(req.url);
    const range = searchParams.get("range") || "Bugun";
    const dateFromParam = searchParams.get("dateFrom");
    const dateToParam = searchParams.get("dateTo");
    const includeTest = searchParams.get("includeTest") === "true";

    let sales = await DBStore.getSales(undefined, { includeTest });
    let returns = await DBStore.getReturns({ includeTest });
    const registers = await DBStore.getRegisters();

    // Kassir is strictly scoped to their own account & register!
    if (user.role === "KASSIR") {
      sales = sales.filter(s => s.cashierId === user._id);
      returns = returns.filter(r => r.cashierId === user._id);
    }

    // Accurate local timezone boundary calculation
    const now = new Date();
    let fromTime: number;
    let toTime: number;

    if (dateFromParam && dateToParam) {
      fromTime = new Date(dateFromParam).getTime();
      toTime = new Date(dateToParam).getTime();
    } else if (range === "Bugun" || range === "Kunlik") {
      fromTime = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
      toTime = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
    } else if (range === "7 kun" || range === "Haftalik") {
      fromTime = now.getTime() - 7 * 24 * 60 * 60 * 1000;
      toTime = now.getTime();
    } else if (range === "30 kun" || range === "Oylik") {
      fromTime = now.getTime() - 30 * 24 * 60 * 60 * 1000;
      toTime = now.getTime();
    } else {
      fromTime = 0;
      toTime = Infinity;
    }

    sales = sales.filter(s => {
      const t = new Date(s.createdAt).getTime();
      return t >= fromTime && t <= toTime;
    });

    returns = returns.filter(r => {
      const t = new Date(r.createdAt).getTime();
      return t >= fromTime && t <= toTime;
    });

    const products = await DBStore.getProducts();
    const productCostMap = new Map(products.map(p => [p._id, p.cost]));

    const totalRevenue = sales.reduce((s, x) => s + x.total, 0);
    const totalDiscounts = sales.reduce((s, x) => s + (x.discount || 0), 0);
    const totalChecks = sales.length;
    const totalItemsSold = sales.reduce((s, x) => s + x.items.reduce((acc, it) => acc + it.qty, 0), 0);
    const totalReturnsCount = returns.length;
    const totalReturnsAmount = returns.reduce((s, r) => s + r.totalRefundAmount, 0);
    const netRevenue = Math.max(0, totalRevenue - totalReturnsAmount);

    let totalCostOfGoodsSold = 0;
    for (const s of sales) {
      for (const it of s.items) {
        const unitCost = it.costPrice !== undefined ? it.costPrice : (productCostMap.get(it.productId) || it.price * 0.6);
        totalCostOfGoodsSold += unitCost * it.qty;
      }
    }
    const netProfit = netRevenue - totalCostOfGoodsSold;

    // Payment breakdowns
    let cashTotal = 0;
    let cardTotal = 0;
    let clickTotal = 0;
    let paymeTotal = 0;
    let onlineTotal = 0;
    let mixedTotal = 0;

    for (const s of sales) {
      const pType = (s.paymentType as string) || "";
      if (pType === "Naqd" || pType === "Naqd pul") {
        cashTotal += s.total;
      } else if (pType === "Plastik karta") {
        cardTotal += s.total;
      } else if (pType === "Click") {
        clickTotal += s.total;
        onlineTotal += s.total;
      } else if (pType === "Payme") {
        paymeTotal += s.total;
        onlineTotal += s.total;
      } else if (pType === "Click / Payme") {
        onlineTotal += s.total;
      } else if (pType === "Aralash to‘lov" || pType === "Aralash") {
        mixedTotal += s.total;
      }
    }

    // Register breakdown (for Admin only, or single register for cashier)
    const registerBreakdown: Record<string, { name: string; total: number; checks: number }> = {};
    for (const s of sales) {
      if (!registerBreakdown[s.registerId]) {
        registerBreakdown[s.registerId] = {
          name: s.registerName || s.registerId,
          total: 0,
          checks: 0,
        };
      }
      registerBreakdown[s.registerId].total += s.total;
      registerBreakdown[s.registerId].checks += 1;
    }

    // Cashier breakdown (Admin sees all; cashier only sees themselves)
    const cashierBreakdown: Record<string, { cashierId: string; cashierName: string; totalRevenue: number; checksCount: number }> = {};
    for (const s of sales) {
      const cId = s.cashierId || "unknown";
      if (!cashierBreakdown[cId]) {
        cashierBreakdown[cId] = {
          cashierId: cId,
          cashierName: s.cashierName || "Kassir",
          totalRevenue: 0,
          checksCount: 0,
        };
      }
      cashierBreakdown[cId].totalRevenue += s.total;
      cashierBreakdown[cId].checksCount += 1;
    }

    return NextResponse.json({
      success: true,
      role: user.role,
      summary: {
        totalRevenue,
        netRevenue,
        totalDiscounts,
        totalReturnsCount,
        totalReturnsAmount,
        totalChecks,
        totalItemsSold,
        totalCost: totalCostOfGoodsSold,
        totalCostOfGoodsSold,
        netProfit,
        payments: {
          cashTotal,
          cardTotal,
          clickTotal,
          paymeTotal,
          onlineTotal,
          mixedTotal,
        },
        paymentBreakdown: {
          cashTotal,
          cardTotal,
          clickTotal,
          paymeTotal,
          onlineTotal,
          mixedTotal,
        },
        range,
      },
      payments: {
        cashTotal,
        cardTotal,
        clickTotal,
        paymeTotal,
        onlineTotal,
        mixedTotal,
      },
      registerBreakdown: Object.values(registerBreakdown),
      cashierBreakdown: Object.values(cashierBreakdown),
      recentSales: sales.slice(0, 15),
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
