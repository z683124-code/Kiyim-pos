import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { appendSanitizedSheet } from "@/lib/excel-security";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") || "products";
    const receiptId = searchParams.get("receiptId");
    const includeTest = searchParams.get("includeTest") === "true";

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "KIYIM POS";
    workbook.created = new Date();
    let filename = `kiyim_pos_${type}_${new Date().toISOString().slice(0, 10)}.xlsx`;

    if (type === "receipt") {
      if (user.role === "KASSIR") {
        return NextResponse.json({ success: false, error: "Kassirlar kirim hujjatlarini eksport qila olmaydi" }, { status: 403 });
      }
      if (!receiptId) {
        return NextResponse.json({ success: false, error: "Kirim hujjati ID si ko‘rsatilmadi" }, { status: 400 });
      }
      const receipt = await DBStore.getGoodsReceiptById(receiptId);
      if (!receipt) {
        return NextResponse.json({ success: false, error: "Kirim hujjati topilmadi" }, { status: 404 });
      }

      const rows = receipt.items.map((it, idx) => ({
        "№": idx + 1,
        "Mahsulot nomi": it.name,
        "SKU": it.sku,
        "Shtrix-kod": it.barcode,
        "Razmer": it.size,
        "Rang": it.color,
        "Qabul qilingan miqdor (dona)": it.qty,
        "Tannarx (so‘m)": it.costPrice || 0,
        "Jami summa (so‘m)": (it.costPrice || 0) * it.qty,
      }));

      appendSanitizedSheet(workbook, "Kirim Hujjati", rows);
      filename = `Kirim_${receipt.docNumber}.xlsx`;
    } else if (type === "products" || type === "inventory") {
      if (user.role !== "ADMIN" && user.role !== "TOVAR_QABUL_QILUVCHI") {
        return NextResponse.json({ success: false, error: "Faqat Admin va Tovar qabul qiluvchi mahsulotlarni eksport qila oladi" }, { status: 403 });
      }
      const products = await DBStore.getProducts();
      const rows = products.map((p, idx) => ({
        "№": idx + 1,
        "Mahsulot nomi": p.name,
        "Kategoriya": p.category,
        "SKU": p.sku,
        "Shtrix-kod": p.barcode,
        "Razmer": p.size,
        "Rang": p.color,
        "Sotuv narxi (so‘m)": p.price,
        "Tannarx (so‘m)": p.cost,
        "Ombordagi qoldiq (dona)": p.stock,
        "Sotilgan (dona)": p.sold,
      }));
      appendSanitizedSheet(workbook, "Mahsulotlar", rows);
      filename = `Mahsulotlar_${new Date().toISOString().slice(0, 10)}.xlsx`;
    } else if (type === "sales") {
      let sales = await DBStore.getSales(undefined, { includeTest });
      if (user.role === "KASSIR") {
        sales = sales.filter(s => s.registerId === user.registerId);
      } else if (user.role === "TOVAR_QABUL_QILUVCHI") {
        return NextResponse.json({ success: false, error: "Tovar qabul qiluvchiga sotuv ma’lumotlari yopiq" }, { status: 403 });
      }

      const rows = sales.map(s => ({
        "Chek raqami": s.receiptNumber,
        "Kassa": s.registerName,
        "Kassir": s.cashierName,
        "Sana va vaqt": new Date(s.createdAt).toLocaleString("uz-UZ"),
        "Jami summa (so‘m)": s.total,
        "Chegirma": s.discount,
        "To‘lov turi": s.paymentType,
        "Tovarlar soni": s.items.reduce((acc, x) => acc + x.qty, 0),
        "Tovarlar tavsifi": s.items.map(x => `${x.name} (${x.size}/${x.color}) x${x.qty}`).join("; "),
      }));
      appendSanitizedSheet(workbook, "Sotuvlar", rows);
      filename = `Sotuvlar_${new Date().toISOString().slice(0, 10)}.xlsx`;
    } else if (type === "returns") {
      let returns = await DBStore.getReturns({ includeTest });
      if (user.role === "KASSIR") {
        returns = returns.filter(r => r.cashierId === user._id || r.registerId === user.registerId);
      } else if (user.role === "TOVAR_QABUL_QILUVCHI") {
        return NextResponse.json({ success: false, error: "Tovar qabul qiluvchiga qaytarishlar ma’lumotlari yopiq" }, { status: 403 });
      }

      const rows = returns.map((r, idx) => ({
        "№": idx + 1,
        "Hujjat raqami": r.returnNumber,
        "Asl Chek raqami": r.saleReceiptNumber,
        "Kassa": r.registerName,
        "Kassir": r.cashierName,
        "Qaytarilgan summa (so‘m)": r.totalRefundAmount,
        "Pul qaytarish usuli": r.refundMethod,
        "Holati": r.refundStatus,
        "Umumiy sabab": r.generalReason,
        "Tovarlar soni": (r.items || []).reduce((acc, i) => acc + i.returnQty, 0),
        "Qaytarilgan tovarlar": (r.items || []).map(i => `${i.name} (${i.size}/${i.color}) x${i.returnQty} [${i.condition}]`).join("; "),
        "Sana va vaqt": new Date(r.createdAt).toLocaleString("uz-UZ"),
      }));
      appendSanitizedSheet(workbook, "Qaytarishlar", rows);
      filename = `Qaytarishlar_${new Date().toISOString().slice(0, 10)}.xlsx`;
    } else if (type === "write_offs") {
      if (user.role === "KASSIR") {
        return NextResponse.json({ success: false, error: "Kassirlar hisobdan chiqarish ma’lumotlarini eksport qila olmaydi" }, { status: 403 });
      }

      const writeOffs = await DBStore.getWriteOffs();
      const rows = writeOffs.map((w, idx) => ({
        "№": idx + 1,
        "Hujjat raqami": w.docNumber,
        "Jami tovarlar soni": w.totalItemsCount,
        "Jami tannarx summasi (so‘m)": w.totalCostAmount,
        "Asosiy sabab": w.generalReason,
        "Izoh": w.note || "-",
        "Mas’ul xodim": w.authorName,
        "Lavozim": w.authorRole,
        "Hisobdan chiqarilgan tovarlar": w.items.map(i => `${i.name} (${i.size}/${i.color}) x${i.qty} [${i.reason}]`).join("; "),
        "Sana va vaqt": new Date(w.createdAt).toLocaleString("uz-UZ"),
      }));
      appendSanitizedSheet(workbook, "Hisobdan chiqarish", rows);
      filename = `Hisobdan_chiqarish_${new Date().toISOString().slice(0, 10)}.xlsx`;
    } else if (type === "ledger") {
      if (user.role === "KASSIR") {
        return NextResponse.json({ success: false, error: "Kassirlar ombor harakatlari tarixini eksport qila olmaydi" }, { status: 403 });
      }

      const ledger = await DBStore.getInventoryLedger();
      const rows = ledger.map((l, idx) => ({
        "№": idx + 1,
        "Harakat turi": l.movementType,
        "Mahsulot nomi": l.productName,
        "SKU": l.sku,
        "Shtrix-kod": l.barcode,
        "Razmer": l.size,
        "Rang": l.color,
        "Oldingi qoldiq": l.previousStock,
        "O‘zgarish": l.changeQty > 0 ? `+${l.changeQty}` : l.changeQty,
        "Yangi qoldiq": l.newStock,
        "Harakat sababi": l.reason,
        "Hujjat / Chek №": l.referenceId,
        "Mas’ul xodim": l.userName,
        "Lavozim": l.userRole,
        "Sana va vaqt": new Date(l.createdAt).toLocaleString("uz-UZ"),
      }));
      appendSanitizedSheet(workbook, "Ombor harakatlari", rows);
      filename = `Ombor_harakatlari_Ledger_${new Date().toISOString().slice(0, 10)}.xlsx`;
    } else if (type === "shifts") {
      const cashierFilter = user.role === "KASSIR" ? user._id : undefined;
      const shifts = await DBStore.getShifts({ cashierId: cashierFilter, includeTest });
      const rows = shifts.map((s, idx) => ({
        "№": idx + 1,
        "Smena №": s.shiftNumber,
        "Kassa": s.registerName,
        "Kassir": s.cashierName,
        "Holat": s.status === "open" ? "Ochiq" : "Yopilgan",
        "Ochilgan vaqt": new Date(s.openedAt).toLocaleString("uz-UZ"),
        "Yopilgan vaqt": s.closedAt ? new Date(s.closedAt).toLocaleString("uz-UZ") : "-",
        "Boshlang‘ich naqd (so‘m)": s.initialCash,
        "Jami savdo (so‘m)": s.totalSalesAmount,
        "Naqd savdo (so‘m)": s.cashSalesAmount,
        "Karta savdo (so‘m)": s.cardSalesAmount,
        "Click savdo (so‘m)": s.clickSalesAmount,
        "Payme savdo (so‘m)": s.paymeSalesAmount,
        "Qaytarishlar (so‘m)": s.totalReturnsAmount,
        "Sof tushum (so‘m)": s.netRevenue,
        "Kutilgan naqd (so‘m)": s.expectedCash,
        "Haqiqiy naqd (so‘m)": s.actualCash ?? "-",
        "Farq (so‘m)": s.difference ?? "-",
        "Farq sababi": s.differenceNote || "-",
        "Z-Hisobot №": s.zReportNumber || "-",
      }));
      appendSanitizedSheet(workbook, "Kassa Smenalari", rows);
      filename = `Kassa_Smenalari_${new Date().toISOString().slice(0, 10)}.xlsx`;
    } else if (type === "z_report") {
      const shiftId = searchParams.get("shiftId");
      if (!shiftId) {
        return NextResponse.json({ success: false, error: "shiftId ko‘rsatilmadi" }, { status: 400 });
      }
      const shift = await DBStore.getShiftById(shiftId);
      if (!shift || shift.status !== "closed") {
        return NextResponse.json({ success: false, error: "Yopilgan smena topilmadi" }, { status: 404 });
      }
      if (user.role === "KASSIR" && shift.cashierId !== user._id) {
        return NextResponse.json({ success: false, error: "Ruxsat yo‘q" }, { status: 403 });
      }

      const summaryRows = [
        { "Ko‘rsatkich": "Z-Hisobot Raqami", "Qiymat": shift.zReportNumber || "Z-0001" },
        { "Ko‘rsatkich": "Smena Raqami", "Qiymat": shift.shiftNumber },
        { "Ko‘rsatkich": "Kassa", "Qiymat": shift.registerName },
        { "Ko‘rsatkich": "Kassir", "Qiymat": shift.cashierName },
        { "Ko‘rsatkich": "Ochilgan Sana & Vaqt", "Qiymat": new Date(shift.openedAt).toLocaleString("uz-UZ") },
        { "Ko‘rsatkich": "Yopilgan Sana & Vaqt", "Qiymat": shift.closedAt ? new Date(shift.closedAt).toLocaleString("uz-UZ") : "-" },
        { "Ko‘rsatkich": "Boshlang‘ich Naqd Pul", "Qiymat": shift.initialCash },
        { "Ko‘rsatkich": "Jami Savdolar Soni", "Qiymat": shift.totalSalesCount },
        { "Ko‘rsatkich": "Jami Savdolar Summasi", "Qiymat": shift.totalSalesAmount },
        { "Ko‘rsatkich": "Naqd Pul Savdosi", "Qiymat": shift.cashSalesAmount },
        { "Ko‘rsatkich": "Bank Kartasi Savdosi", "Qiymat": shift.cardSalesAmount },
        { "Ko‘rsatkich": "Click Savdosi", "Qiymat": shift.clickSalesAmount },
        { "Ko‘rsatkich": "Payme Savdosi", "Qiymat": shift.paymeSalesAmount },
        { "Ko‘rsatkich": "Qaytarishlar Soni", "Qiymat": shift.totalReturnsCount },
        { "Ko‘rsatkich": "Qaytarilgan Mablag‘lar", "Qiymat": shift.totalReturnsAmount },
        { "Ko‘rsatkich": "Berilgan Chegirmalar", "Qiymat": shift.totalDiscountsAmount },
        { "Ko‘rsatkich": "Sof Tushum", "Qiymat": shift.netRevenue },
        { "Ko‘rsatkich": "Kutilgan Naqd Pul", "Qiymat": shift.expectedCash },
        { "Ko‘rsatkich": "Kassada Sanalgan Naqd Pul", "Qiymat": shift.actualCash || 0 },
        { "Ko‘rsatkich": "Farq (Kamomad / Ortiqcha)", "Qiymat": shift.difference || 0 },
        { "Ko‘rsatkich": "Farq Sababi / Izoh", "Qiymat": shift.differenceNote || "-" },
      ];
      appendSanitizedSheet(workbook, "Z-Hisobot", summaryRows);
      filename = `Z_Hisobot_${shift.zReportNumber || shift.shiftNumber}.xlsx`;
    } else if (type === "analytics") {
      if (user.role !== "ADMIN") {
        return NextResponse.json({ success: false, error: "Faqat Admin analitikani eksport qila oladi" }, { status: 403 });
      }
      const dateFrom = searchParams.get("dateFrom") || new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
      const dateTo = searchParams.get("dateTo") || new Date().toISOString();

      const an = await DBStore.getAnalyticsSummary({ dateFrom, dateTo, includeTest });

      // Sheet 1: Asosiy Ko'rsatkichlar
      const mainRows = [
        { "Ko‘rsatkich": "Tahlil davri", "Qiymat": `${new Date(an.dateFrom).toLocaleDateString()} — ${new Date(an.dateTo).toLocaleDateString()}` },
        { "Ko‘rsatkich": "Jami cheklar soni", "Qiymat": an.totalSalesCount },
        { "Ko‘rsatkich": "Jami tushum (Gross Revenue)", "Qiymat": an.grossRevenue },
        { "Ko‘rsatkich": "Berilgan chegirmalar", "Qiymat": an.totalDiscounts },
        { "Ko‘rsatkich": "Qaytarilgan tovarlar soni", "Qiymat": an.totalReturnsCount },
        { "Ko‘rsatkich": "Qaytarilgan mablag‘lar", "Qiymat": an.totalReturnsAmount },
        { "Ko‘rsatkich": "Sof tushum (Net Revenue)", "Qiymat": an.netRevenue },
        { "Ko‘rsatkich": "Sotilgan tovarlar tannarxi (COGS)", "Qiymat": an.cogs },
        { "Ko‘rsatkich": "Yalpi foyda (Gross Profit)", "Qiymat": an.grossProfit },
        { "Ko‘rsatkich": "Rentabellik darajasi (%)", "Qiymat": `${an.profitMarginPercent}%` },
        { "Ko‘rsatkich": "O‘rtacha chek summasi", "Qiymat": an.averageCheck },
        { "Ko‘rsatkich": "Hisobdan chiqarishlar soni", "Qiymat": an.totalWriteOffsCount },
        { "Ko‘rsatkich": "Hisobdan chiqarish zarari", "Qiymat": an.totalWriteOffsCost },
      ];
      appendSanitizedSheet(workbook, "Umumiy Moliyaviy Holat", mainRows);

      // Sheet 2: Top Mahsulotlar
      const topRows = an.topSellingProducts.map((p, idx) => ({
        "№": idx + 1,
        "Mahsulot": p.name,
        "SKU": p.sku,
        "Kategoriya": p.category,
        "Sotilgan (dona)": p.soldQty,
        "Jami tushum (so‘m)": p.revenue,
        "Tannarx (so‘m)": p.cost,
        "Yalpi foyda (so‘m)": p.profit,
      }));
      appendSanitizedSheet(workbook, "Top Mahsulotlar", topRows);

      // Sheet 3: Kassirlar samaradorligi
      const cashierRows = an.cashierPerformance.map((c, idx) => ({
        "№": idx + 1,
        "Kassir": c.cashierName,
        "Cheklar soni": c.salesCount,
        "Jami savdo hajmi (so‘m)": c.totalRevenue,
        "O‘rtacha chek (so‘m)": c.averageCheck,
        "Qaytarishlar soni": c.returnsCount,
        "Qaytarilgan summa (so‘m)": c.returnsAmount,
      }));
      appendSanitizedSheet(workbook, "Kassirlar Samaradorligi", cashierRows);

      filename = `Analitika_${new Date().toISOString().slice(0, 10)}.xlsx`;
    } else {
      return NextResponse.json({ success: false, error: "Noto‘g‘ri eksport turi" }, { status: 400 });
    }

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    const buffer = Buffer.from(arrayBuffer);

    return new NextResponse(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch {
    return NextResponse.json({ success: false, error: "Excel eksport qilishda xatolik yuz berdi" }, { status: 500 });
  }
}
