import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { CashShiftOperation } from "@/types";

export const dynamic = "force-dynamic";

let globalShiftCloseLock: Promise<any> = Promise.resolve();

// GET /api/shifts/[id] — Bitta smena ma'lumotlarini olish (real-time qayta hisoblangan holatda)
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

    // Xavfsizlik: Kassir faqat o'z smenasini ko'ra oladi!
    if (user.role === "KASSIR" && shift.cashierId !== user._id) {
      return NextResponse.json(
        { success: false, error: "Xavfsizlik: Siz boshqa kassirning smena ma'lumotlarini ko‘ra olmaysiz!" },
        { status: 403 }
      );
    }

    // Ochiq smena bo'lsa, real-time sotuvlar va qaytarishlar bo'yicha hisobni yangilaymiz
    if (shift.status === "open") {
      shift = await DBStore.calculateShiftTotals(shift._id);
    }

    return NextResponse.json({ success: true, shift });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// PATCH /api/shifts/[id] — Smenani yopish yoki naqd pul kiritish/chiqarish (Inkassatsiya)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    const { id } = await params;
    const body = await req.json();
    const {
      action = "close",
      actualCash,
      differenceNote,
      closeNote,
      cashInAmount,
      cashOutAmount,
      clientShiftId,
    } = body;

    // Mutex lock to prevent concurrent double-close or race condition
    const currentTicket = (async () => {
      await globalShiftCloseLock;

      const shift = await DBStore.getShiftById(id);
      if (!shift) {
        return { error: "Smena topilmadi", status: 404 };
      }

      // Xavfsizlik: Kassir faqat o'zining smenasini yopa oladi
      if (user.role === "KASSIR" && shift.cashierId !== user._id) {
        return {
          error: "Xavfsizlik: Siz faqat o‘zingiz ochgan smenani yopishingiz mumkin!",
          status: 403,
        };
      }

      // 1. Agar smena allaqachon yopilgan bo'lsa
      if (shift.status === "closed") {
        // Idempotency: agar xuddi shu clientShiftId yoki yopish so'rovi qayta yuborilgan bo'lsa
        if (clientShiftId && shift.clientShiftId === clientShiftId) {
          return { shift, isIdempotentReplay: true };
        }
        return {
          error: "Ushbu kassa smenasi allaqachon yopilgan! Yopilgan smenani qayta o‘zgartirish yoki qayta yopish qat’iyan taqiqlangan.",
          status: 400,
        };
      }

      // 2. SMENANI YOPISH (Z-HISOBOT GENERATSIYASI)
      if (action === "close" || action === "closeShift") {
        if (actualCash === undefined || actualCash === null || isNaN(Number(actualCash)) || Number(actualCash) < 0) {
          return {
            error: "Kassadagi haqiqiy naqd pul miqdori (actualCash) to‘g‘ri kiritilishi shart!",
            status: 400,
          };
        }

        const actualCashNum = Number(actualCash);

        // Server-side barcha savdo va qaytarishlar hisobini 100% ishonchli yangilash
        const recalculatedShift = await DBStore.calculateShiftTotals(shift._id);
        if (!recalculatedShift) {
          return { error: "Smena hisob-kitoblarini yangilashda xatolik", status: 500 };
        }

        const expectedCash = recalculatedShift.expectedCash;
        const difference = actualCashNum - expectedCash;

        // Agar hisoblangan va sanalgan summa o'rtasida farq bo'lsa, izoh MAJBURIY!
        if (Math.abs(difference) > 0) {
          if (!differenceNote || !String(differenceNote).trim()) {
            return {
              error: `Kassadagi naqd pulda farq mavjud (Farq: ${difference.toLocaleString()} so‘m). Qoidaga muvofiq, farq sababi bo‘yicha tushuntirish izohi (differenceNote) kiritilishi majburiy!`,
              status: 400,
            };
          }
        }

        const zReportNumber = "Z-" + Math.floor(1000 + Math.random() * 9000);
        const now = new Date().toISOString();

        const closedShift = await DBStore.updateShift(shift._id, {
          status: "closed",
          closedAt: now,
          actualCash: actualCashNum,
          difference,
          differenceNote: differenceNote ? String(differenceNote).trim() : undefined,
          closeNote: closeNote ? String(closeNote).trim() : undefined,
          zReportNumber,
          zReportGeneratedAt: now,
        });

        if (!closedShift) {
          return { error: "Smenani yangilashda xatolik yuz berdi", status: 500 };
        }

        // Audit Log
        await DBStore.logAudit({
          userId: user._id,
          userName: user.name,
          userRole: user.role,
          action: `KASSA SMENASI YOPILDI: ${closedShift.shiftNumber} (Z-Hisobot: ${zReportNumber}) - Farq: ${difference} so'm`,
          entity: "shift",
          entityId: closedShift._id,
          newValue: {
            shiftNumber: closedShift.shiftNumber,
            zReportNumber,
            totalSalesAmount: closedShift.totalSalesAmount,
            totalReturnsAmount: closedShift.totalReturnsAmount,
            expectedCash,
            actualCash: actualCashNum,
            difference,
            differenceNote,
            closedAt: now,
          },
        });

        return { shift: closedShift, zReportNumber };
      }

      // 3. NAQD PUL KIRITISH YOKI CHIQARISH (CASH IN / CASH OUT)
      if (action === "cash_in") {
        const amt = Number(cashInAmount || 0);
        if (amt <= 0) return { error: "Kiritiladigan naqd pul miqdori 0 dan katta bo‘lishi shart", status: 400 };
        const reason = body.reason ? String(body.reason).trim() : (body.note ? String(body.note).trim() : "Qo‘shimcha naqd pul kiritish");
        const now = new Date().toISOString();
        const opId = "csho_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6);
        const newOp: CashShiftOperation = {
          id: opId,
          type: "CASH_IN",
          amount: amt,
          reason,
          timestamp: now,
          userId: user._id,
          userName: user.name,
        };
        const currentOps = Array.isArray(shift.cashOperations) ? [...shift.cashOperations] : [];
        currentOps.push(newOp);

        const updated = await DBStore.updateShift(shift._id, {
          cashIn: (shift.cashIn || 0) + amt,
          expectedCash: shift.expectedCash + amt,
          cashOperations: currentOps,
        });
        await DBStore.calculateShiftTotals(shift._id);

        // Audit Log
        await DBStore.logAudit({
          userId: user._id,
          userName: user.name,
          userRole: user.role,
          action: `NAQD PUL KIRITILDI (Cash In): +${amt} so'm (${shift.shiftNumber}) - Sabab: ${reason}`,
          entity: "shift",
          entityId: shift._id,
          newValue: {
            shiftNumber: shift.shiftNumber,
            type: "CASH_IN",
            amount: amt,
            reason,
            newExpectedCash: shift.expectedCash + amt,
          },
        });

        return { shift: updated };
      }

      if (action === "cash_out") {
        const amt = Number(cashOutAmount || 0);
        if (amt <= 0) return { error: "Chiqariladigan naqd pul miqdori 0 dan katta bo‘lishi shart", status: 400 };
        if (amt > shift.expectedCash) {
          return { error: `Kassada yetarli naqd pul yo‘q! Mavjud: ${shift.expectedCash.toLocaleString()} so‘m`, status: 400 };
        }
        const reason = body.reason ? String(body.reason).trim() : (body.note ? String(body.note).trim() : "Inkassatsiya / xarajat");
        const now = new Date().toISOString();
        const opId = "csho_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6);
        const newOp: CashShiftOperation = {
          id: opId,
          type: "CASH_OUT",
          amount: amt,
          reason,
          timestamp: now,
          userId: user._id,
          userName: user.name,
        };
        const currentOps = Array.isArray(shift.cashOperations) ? [...shift.cashOperations] : [];
        currentOps.push(newOp);

        const updated = await DBStore.updateShift(shift._id, {
          cashOut: (shift.cashOut || 0) + amt,
          expectedCash: shift.expectedCash - amt,
          cashOperations: currentOps,
        });
        await DBStore.calculateShiftTotals(shift._id);

        // Audit Log
        await DBStore.logAudit({
          userId: user._id,
          userName: user.name,
          userRole: user.role,
          action: `NAQD PUL CHIQARILDI (Cash Out): -${amt} so'm (${shift.shiftNumber}) - Sabab: ${reason}`,
          entity: "shift",
          entityId: shift._id,
          newValue: {
            shiftNumber: shift.shiftNumber,
            type: "CASH_OUT",
            amount: amt,
            reason,
            newExpectedCash: shift.expectedCash - amt,
          },
        });

        return { shift: updated };
      }

      return { error: "Noto‘g‘ri amal (action)", status: 400 };
    })();

    globalShiftCloseLock = currentTicket.catch(() => {});
    const executionResult = await currentTicket;

    if (executionResult.error) {
      return NextResponse.json({ success: false, error: executionResult.error }, { status: executionResult.status });
    }

    return NextResponse.json({
      success: true,
      message: executionResult.zReportNumber
        ? `Kassa smenasi muvaffaqiyatli yopildi. Z-Hisobot: ${executionResult.zReportNumber}`
        : "Smena ma'lumotlari muvaffaqiyatli yangilandi",
      shift: executionResult.shift,
      zReportNumber: executionResult.zReportNumber,
      isIdempotentReplay: executionResult.isIdempotentReplay,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
