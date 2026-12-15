import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { CashShift } from "@/types";

export const dynamic = "force-dynamic";

let globalShiftLock: Promise<any> = Promise.resolve();

// GET /api/shifts — Smenalar ro'yxatini olish
export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    const { searchParams } = new URL(req.url);
    const statusParam = searchParams.get("status") as "open" | "closed" | null;
    const registerIdParam = searchParams.get("registerId") || undefined;
    const cashierIdParam = searchParams.get("cashierId") || undefined;
    const dateFrom = searchParams.get("dateFrom") || undefined;
    const dateTo = searchParams.get("dateTo") || undefined;
    const includeTest = searchParams.get("includeTest") === "true";

    // Xavfsizlik & Rollar: Kassir faqat o'z smenalarini ko'ra oladi! Admin barchasini ko'radi.
    let cashierFilter = cashierIdParam;
    if (user.role === "KASSIR") {
      cashierFilter = user._id;
    }

    const shifts = await DBStore.getShifts({
      status: statusParam || undefined,
      registerId: registerIdParam,
      cashierId: cashierFilter,
      dateFrom,
      dateTo,
      includeTest,
    });

    // Also check if current user has an active open shift
    let currentOpenShift: CashShift | null = null;
    if (user.role === "KASSIR") {
      currentOpenShift = await DBStore.getOpenShiftForCashier(user._id, user.registerId);
      if (currentOpenShift) {
        currentOpenShift = await DBStore.calculateShiftTotals(currentOpenShift._id);
      }
    } else if (user.role === "ADMIN" && registerIdParam) {
      const reg = await DBStore.getRegisterById(registerIdParam);
      if (!reg) {
        return NextResponse.json({ success: false, error: "Tanlangan kassa topilmadi" }, { status: 400 });
      }
      currentOpenShift = await DBStore.getOpenShiftForRegister(registerIdParam);
      if (currentOpenShift) {
        currentOpenShift = await DBStore.calculateShiftTotals(currentOpenShift._id);
      }
    }

    return NextResponse.json({
      success: true,
      shifts,
      currentOpenShift,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// POST /api/shifts — Yangi kassa smenasini ochish
export async function POST(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    // Tovar qabul qiluvchilar smena ocha olmaydi
    if (user.role === "TOVAR_QABUL_QILUVCHI") {
      return NextResponse.json(
        { success: false, error: "Tovar qabul qiluvchilarga kassa smenasi ochish taqiqlangan" },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      initialCash = 0,
      registerId,
      clientShiftId,
    } = body;

    const initialCashNum = Number(initialCash);
    if (isNaN(initialCashNum) || initialCashNum < 0) {
      return NextResponse.json(
        { success: false, error: "Boshlang‘ich naqd pul miqdori 0 yoki undan katta bo‘lishi shart" },
        { status: 400 }
      );
    }

    if (body.isTest || req.headers.get("x-test-mode") === "true") {
      if (process.env.KIYIM_POS_TEST_ENV !== "true" && process.env.NODE_ENV !== "test") {
        return NextResponse.json(
          { success: false, error: "Xavfsizlik: Ishlab chiqarish (Production) bazasida test smenasi ochish taqiqlangan! Test muhitidan (pos_store.test.json) foydalaning." },
          { status: 403 }
        );
      }
    }

    if (user.role === "KASSIR") {
      if (!user.registerId) {
        return NextResponse.json(
          { success: false, error: "Kassirga kassa biriktirilmagan" },
          { status: 403 }
        );
      }
      if (registerId && registerId !== user.registerId) {
        return NextResponse.json(
          { success: false, error: "Xavfsizlik: Kassir boshqa kassada smena ocha olmaydi!" },
          { status: 403 }
        );
      }
    }

    const targetRegisterId = user.role === "KASSIR" ? user.registerId! : (registerId || "reg_1");
    const targetReg = await DBStore.getRegisterById(targetRegisterId);
    if (!targetReg) {
      return NextResponse.json(
        { success: false, error: `Tanlangan kassa (${targetRegisterId}) mavjud emas` },
        { status: 400 }
      );
    }

    // 1. Idempotency Check (Replay Protection)
    if (clientShiftId && typeof clientShiftId === "string" && clientShiftId.trim()) {
      const existing = await DBStore.getShiftByClientShiftId(clientShiftId.trim());
      if (existing) {
        return NextResponse.json({
          success: true,
          message: "Smena allaqachon ochilgan (Idempotent takror)",
          shift: existing,
          isIdempotentReplay: true,
        });
      }
    }

    // Critical section with mutex lock to prevent concurrent double-shift opening
    const currentTicket = (async () => {
      await globalShiftLock;

      // 2. Kassir yoki Kassa uchun ochiq smena mavjudligini qat'iy tekshirish
      const existingCashierShift = await DBStore.getOpenShiftForCashier(user._id);
      if (existingCashierShift) {
        return {
          error: `Sizda allaqachon ochiq smena mavjud (${existingCashierShift.shiftNumber}, ochilgan: ${new Date(existingCashierShift.openedAt).toLocaleTimeString()})! Yangi smena ochishdan oldin amaldagini yopishingiz kerak.`,
          status: 400,
        };
      }

      const existingRegisterShift = await DBStore.getOpenShiftForRegister(targetRegisterId);
      if (existingRegisterShift && existingRegisterShift.cashierId !== user._id) {
        return {
          error: `Ushbu kassa (${existingRegisterShift.registerName || targetRegisterId}) boshqa kassir (${existingRegisterShift.cashierName}) tomonidan band qilingan va smenasi ochiq!`,
          status: 400,
        };
      }

      // Kassa nomini aniqlash
      let registerName = user.registerName || "Kassa 1";
      const reg = await DBStore.getRegisterById(targetRegisterId);
      if (reg) registerName = reg.name;

      const shiftNumber = "SHF-" + Math.floor(1000 + Math.random() * 9000);
      const now = new Date().toISOString();

      const newShift: CashShift = {
        _id: "shf_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
        shiftNumber,
        registerId: targetRegisterId,
        registerName,
        cashierId: user._id,
        cashierName: user.name,
        openedAt: now,
        status: "open",
        initialCash: initialCashNum,
        totalSalesCount: 0,
        totalSalesAmount: 0,
        cashSalesAmount: 0,
        cardSalesAmount: 0,
        clickSalesAmount: 0,
        paymeSalesAmount: 0,
        splitSalesAmount: 0,
        totalReturnsCount: 0,
        totalReturnsAmount: 0,
        cashReturnsAmount: 0,
        cardReturnsAmount: 0,
        clickReturnsAmount: 0,
        paymeReturnsAmount: 0,
        totalDiscountsAmount: 0,
        netRevenue: 0,
        cashIn: 0,
        cashOut: 0,
        expectedCash: initialCashNum,
        clientShiftId: clientShiftId ? String(clientShiftId).trim() : undefined,
        isTest: (process.env.KIYIM_POS_TEST_ENV === "true" || body.isTest === true) ? true : undefined,
        createdAt: now,
      };

      await DBStore.createShift(newShift);

      // Audit Log
      await DBStore.logAudit({
        userId: user._id,
        userName: user.name,
        userRole: user.role,
        action: `KASSA SMENASI OCHILDI: ${newShift.shiftNumber} (${registerName}) - Boshlang'ich naqd: ${initialCashNum} so'm`,
        entity: "shift",
        entityId: newShift._id,
        newValue: {
          shiftNumber: newShift.shiftNumber,
          registerId: targetRegisterId,
          registerName,
          initialCash: initialCashNum,
          openedAt: now,
        },
      });

      return { shift: newShift };
    })();

    globalShiftLock = currentTicket.catch(() => {});
    const executionResult = await currentTicket;

    if (executionResult.error) {
      return NextResponse.json({ success: false, error: executionResult.error }, { status: executionResult.status });
    }

    return NextResponse.json({
      success: true,
      message: `Kassa smenasi muvaffaqiyatli ochildi (${executionResult.shift!.shiftNumber})`,
      shift: executionResult.shift,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
