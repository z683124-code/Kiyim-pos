import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { ReturnRecord, ReturnItem, ReturnStockCondition, RefundMethod, PaymentMethod } from "@/types";

export const dynamic = "force-dynamic";

let globalReturnLock: Promise<any> = Promise.resolve();

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz" },
        { status: error?.status || 401 }
      );
    }

    if (user.role === "TOVAR_QABUL_QILUVCHI") {
      return NextResponse.json(
        { success: false, error: "Tovar qabul qiluvchi xodimga qaytarishlar bo‘limi yopiq" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const saleId = searchParams.get("saleId") || undefined;
    const dateFrom = searchParams.get("dateFrom") || undefined;
    const dateTo = searchParams.get("dateTo") || undefined;
    const cashierIdParam = searchParams.get("cashierId") || undefined;
    const includeTest = searchParams.get("includeTest") === "true";

    let cashierIdFilter: string | undefined = undefined;
    if (user.role === "KASSIR") {
      cashierIdFilter = user._id;
    } else if (user.role === "ADMIN" && cashierIdParam) {
      cashierIdFilter = cashierIdParam;
    }

    const returns = await DBStore.getReturns({
      saleId,
      dateFrom,
      dateTo,
      cashierId: cashierIdFilter,
      includeTest,
    });

    return NextResponse.json({ success: true, returns });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz" },
        { status: error?.status || 401 }
      );
    }

    if (user.role === "TOVAR_QABUL_QILUVCHI") {
      return NextResponse.json(
        { success: false, error: "Tovar qabul qiluvchi mahsulotni qaytarish amalini bajara olmaydi" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      saleId,
      receiptNumber,
      items,
      refundMethod = "Naqd",
      refundReference,
      clientReturnId,
      generalReason = "Mijoz fikrini o‘zgartirdi",
    } = body;

    // 1. Idempotency Check (Replay Protection)
    if (clientReturnId && typeof clientReturnId === "string" && clientReturnId.trim()) {
      const existing = await DBStore.getReturnByClientReturnId(clientReturnId.trim());
      if (existing) {
        return NextResponse.json({
          success: true,
          message: "Qaytarish amali allaqachon bajarilgan (Idempotent takror)",
          returnRecord: existing,
          isIdempotentReplay: true,
        });
      }
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, error: "Qaytariladigan mahsulotlar ro‘yxati bo‘sh bo‘lishi mumkin emas" },
        { status: 400 }
      );
    }

    // Critical section with mutex lock to prevent race conditions during returns
    const currentTicket = (async () => {
      await globalReturnLock;

      // 2. Original sale lookup
      let sale = null;
      if (saleId) {
        sale = await DBStore.getSaleById(saleId);
      }
      if (!sale && receiptNumber) {
        const allSales = await DBStore.getSales();
        sale = allSales.find((s) => s.receiptNumber.toLowerCase() === receiptNumber.toLowerCase().trim()) || null;
      }

      if (!sale) {
        return { error: "Sotuv cheki topilmadi! Iltimos, chek raqamini to‘g‘ri kiriting.", status: 404 };
      }

      // Role check: Kassir faqat o'z kassasidagi cheklarni qaytara oladi,
      // AGAR kassalararo qaytarish ruxsati (global settings VA individual user) yoqilmagan bo'lsa
      const isCrossRegister = Boolean(user.role === "KASSIR" && user.registerId && sale.registerId !== user.registerId);
      if (isCrossRegister) {
        const settings = await DBStore.getSettings();
        const globalAllowed = settings.allowCashierCrossRegisterReturns === true;
        const userAllowed = user.canCrossRegisterReturn === true;

        if (!globalAllowed) {
          return {
            error: "Xavfsizlik: Do‘konda kassalararo qaytarish taqiqlangan! (Global sozlama o‘chirilgan)",
            status: 403,
          };
        }

        if (!userAllowed) {
          return {
            error: "Xavfsizlik: Sizda boshqa kassaning chekini qaytarish huquqi yo‘q! (Faqat ruxsat berilgan kassirlar uchun)",
            status: 403,
          };
        }
      }

      // 3. Fetch previous returns for this sale to compute already returned quantities
      const prevReturns = await DBStore.getReturnsBySaleId(sale._id);
      const returnedMap = new Map<string, number>();
      for (const ret of prevReturns) {
        for (const it of ret.items) {
          returnedMap.set(it.productId, (returnedMap.get(it.productId) || 0) + it.returnQty);
        }
      }

      // 4. Validate items and compute accurate refund amounts
      const returnItems: ReturnItem[] = [];
      let totalRefundAmount = 0;

      for (const reqItem of items) {
        const soldItem = sale.items.find((si) => si.productId === reqItem.productId);
        if (!soldItem) {
          return {
            error: `Chekda bunday mahsulot topilmadi: ${reqItem.name || reqItem.productId}`,
            status: 400,
          };
        }

        const returnQty = Number(reqItem.returnQty || 0);
        if (returnQty <= 0) {
          return { error: `Qaytarish miqdori 0 dan katta bo‘lishi kerak: ${soldItem.name}`, status: 400 };
        }

        const alreadyReturned = returnedMap.get(soldItem.productId) || 0;
        const availableReturnQty = soldItem.qty - alreadyReturned;

        if (returnQty > availableReturnQty) {
          return {
            error: `Ortiqcha qaytarish taqiqlanadi! "${soldItem.name}" (${soldItem.size}/${soldItem.color}): sotilgan ${soldItem.qty} dona, avval qaytarilgan ${alreadyReturned} dona, qolgan qaytarish limiti ${availableReturnQty} dona, so‘ralgan ${returnQty} dona.`,
            status: 400,
          };
        }

        // Proportional refund calculation after discounts
        const itemShareOfSubtotal = sale.subtotal > 0 ? soldItem.total / sale.subtotal : 1 / sale.items.length;
        const itemDiscount = Math.round((sale.discount || 0) * itemShareOfSubtotal);
        const effectiveItemTotal = Math.max(0, soldItem.total - itemDiscount);
        const refundUnitAmount = Math.round(effectiveItemTotal / soldItem.qty);
        const refundTotalAmount = refundUnitAmount * returnQty;

        totalRefundAmount += refundTotalAmount;

        const condition: ReturnStockCondition = reqItem.condition || "RESTOCKED";
        const reason = reqItem.reason || generalReason;
        const note = reqItem.note ? String(reqItem.note).trim() : undefined;

        returnItems.push({
          productId: soldItem.productId,
          name: soldItem.name,
          sku: soldItem.sku,
          barcode: soldItem.barcode,
          size: soldItem.size,
          color: soldItem.color,
          price: soldItem.price,
          costPrice: soldItem.costPrice,
          soldQty: soldItem.qty,
          returnQty,
          refundUnitAmount,
          refundTotalAmount,
          condition,
          reason,
          note,
        });
      }

      // 5. Generate return record
      const returnNumber = "RET-" + Math.floor(100000 + Math.random() * 900000);
      const now = new Date().toISOString();

      // Determine processing register and shift
      // Qaytarish pulini amalda qaytarayotgan kassa beradi!
      const currentRegisterId = (user.role === "KASSIR" && user.registerId) ? user.registerId : sale.registerId;
      let currentRegisterName = sale.registerName;
      if (currentRegisterId !== sale.registerId) {
        const reg = await DBStore.getRegisterById(currentRegisterId);
        if (reg) currentRegisterName = reg.name;
      }

      // Auto-detect active cash shift for this cashier on CURRENT processing register
      let activeShiftId: string | undefined = body.shiftId ? String(body.shiftId).trim() : undefined;
      if (!activeShiftId) {
        const activeShift = await DBStore.getOpenShiftForCashier(user._id, currentRegisterId);
        if (activeShift) {
          activeShiftId = activeShift._id;
        }
      } else {
        const targetShift = await DBStore.getShiftById(activeShiftId);
        if (targetShift && targetShift.status === "closed") {
          return {
            error: `Xavfsizlik: Biriktirilgan kassa smenasi (${targetShift.shiftNumber}) allaqachon yopilgan! Yopilgan smenada qaytarish amalini bajarish taqiqlanadi.`,
            status: 400,
          };
        }
      }

      const returnRecord: ReturnRecord = {
        _id: "ret_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
        returnNumber,
        saleId: sale._id,
        saleReceiptNumber: sale.receiptNumber,
        registerId: currentRegisterId, // Pul berayotgan kassa!
        registerName: currentRegisterName,
        saleRegisterId: sale.registerId, // Asl savdo qilingan kassa
        saleRegisterName: sale.registerName,
        isCrossRegister,
        cashierId: user._id,
        cashierName: user.name,
        items: returnItems,
        totalRefundAmount,
        refundMethod: refundMethod as RefundMethod,
        refundStatus: "completed",
        refundReference: refundReference ? String(refundReference).trim() : undefined,
        originalPaymentType: sale.paymentType,
        generalReason: String(generalReason || "Mijoz talabi").trim(),
        shiftId: activeShiftId,
        clientReturnId: clientReturnId ? String(clientReturnId).trim() : undefined,
        isTest: (sale.isTest || body.isTest || process.env.KIYIM_POS_TEST_ENV === "true") ? true : undefined,
        createdAt: now,
      };

      // 6. Update inventory stock and write immutable inventory ledger entries
      for (const it of returnItems) {
        if (it.condition === "RESTOCKED") {
          // Sotishga yaroqli tovar -> ombor qoldig'i oshadi, sotilgan kamayadi
          await DBStore.recordStockMovement({
            productId: it.productId,
            delta: it.returnQty,
            soldDelta: -it.returnQty,
            movementType: "RETURN",
            reason: `Mijoz qaytardi (Yaroqli tovar): ${returnNumber} (Chek: ${sale.receiptNumber})`,
            referenceId: returnNumber,
            userId: user._id,
            userName: user.name,
            userRole: user.role,
          });
        } else if (it.condition === "DEFECTIVE") {
          // Nuqsonli tovar -> aktiv omborga qaytmaydi, balki nuqsonli tovar hisobiga qo'shiladi
          await DBStore.recordStockMovement({
            productId: it.productId,
            delta: 0,
            soldDelta: -it.returnQty,
            defectiveDelta: it.returnQty,
            movementType: "RETURN",
            reason: `Mijoz qaytardi (Nuqsonli tovar): ${returnNumber} (Chek: ${sale.receiptNumber})`,
            referenceId: returnNumber,
            userId: user._id,
            userName: user.name,
            userRole: user.role,
          });
        } else if (it.condition === "QUARANTINE") {
          // Tekshiruvda / Karantin tovar -> vaqtinchalik karantinga olinadi
          await DBStore.recordStockMovement({
            productId: it.productId,
            delta: 0,
            soldDelta: -it.returnQty,
            quarantineDelta: it.returnQty,
            movementType: "RETURN",
            reason: `Mijoz qaytardi (Karantin/Tekshiruv): ${returnNumber} (Chek: ${sale.receiptNumber})`,
            referenceId: returnNumber,
            userId: user._id,
            userName: user.name,
            userRole: user.role,
          });
        }
      }

      await DBStore.createReturn(returnRecord);

      if (activeShiftId) {
        await DBStore.calculateShiftTotals(activeShiftId);
      }

      return { returnRecord };
    })();

    globalReturnLock = currentTicket.catch(() => {});
    const executionResult = await currentTicket;

    if (executionResult.error) {
      return NextResponse.json({ success: false, error: executionResult.error }, { status: executionResult.status });
    }

    const returnRecord = executionResult.returnRecord!;

    const crossNotice = returnRecord.isCrossRegister
      ? ` [KASSALARARO: Asl kassa ${returnRecord.saleRegisterName} -> Pul bergan kassa ${returnRecord.registerName}]`
      : "";

    // Audit Log
    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: `MAHSULOT QAYTARILDI: ${returnRecord.returnNumber} (Chek: ${returnRecord.saleReceiptNumber}) [${returnRecord.refundMethod}]${crossNotice}`,
      entity: "return",
      entityId: returnRecord._id,
      newValue: {
        returnNumber: returnRecord.returnNumber,
        saleReceiptNumber: returnRecord.saleReceiptNumber,
        totalRefundAmount: returnRecord.totalRefundAmount,
        refundMethod: returnRecord.refundMethod,
        itemsCount: returnRecord.items.reduce((s, i) => s + i.returnQty, 0),
        conditions: returnRecord.items.map((i) => `${i.name} (${i.condition})`),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Mahsulot muvaffaqiyatli qaytarildi (${returnRecord.returnNumber})`,
      returnRecord,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
