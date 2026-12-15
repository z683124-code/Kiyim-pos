import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { calculateBonusForSale, normalizeCardNumber, BonusCalcResult } from "@/lib/bonus";
import { Sale, SaleItem, Product, PaymentMethod, PaymentStatus, SalePaymentDetails, BonusCard, BonusTransaction } from "@/types";

export const dynamic = "force-dynamic";

// In-memory lock to guarantee concurrency-safe atomic stock checks and deductions
let globalSaleLock: Promise<any> = Promise.resolve();

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    // Role Security: Tovar qabul qiluvchi cannot view sales
    if (user.role === "TOVAR_QABUL_QILUVCHI") {
      return NextResponse.json(
        {
          success: false,
          error: "Ruxsat etilmagan: Tovar qabul qiluvchi xodim sotuvlar bo‘limiga kira olmaydi.",
        },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const receiptNumber = searchParams.get("receiptNumber");
    const requestedRegisterId = searchParams.get("registerId");
    const includeTest = searchParams.get("includeTest") === "true";

    // 1. Single Receipt Lookup (for Returns or Verification across registers)
    if (receiptNumber && receiptNumber.trim()) {
      const q = receiptNumber.trim().toLowerCase();
      const allSales = await DBStore.getSales(undefined, { includeTest: true });
      const matched = allSales.find(
        (s) => s.receiptNumber.toLowerCase() === q || s._id.toLowerCase() === q
      );

      if (!matched) {
        return NextResponse.json(
          { success: false, error: `"${receiptNumber}" raqamli sotuv cheki topilmadi.` },
          { status: 404 }
        );
      }

      const isCrossRegister = user.role === "KASSIR" && matched.registerId !== user.registerId;
      if (isCrossRegister) {
        const settings = await DBStore.getSettings();
        const globalAllowed = settings.allowCashierCrossRegisterReturns === true;
        const userAllowed = user.canCrossRegisterReturn === true;
        const canCrossReturn = globalAllowed && userAllowed;

        let reason: string | undefined = undefined;
        if (!globalAllowed) {
          reason = "Do‘konda kassalararo qaytarish o‘chirilgan (Global sozlama)";
        } else if (!userAllowed) {
          reason = "Sizda boshqa kassaning chekini qaytarish huquqi yo‘q (Faqat ruxsat berilgan kassirlar uchun)";
        }

        return NextResponse.json({
          success: true,
          sale: matched,
          isCrossRegister: true,
          originalRegisterId: matched.registerId,
          originalRegisterName: matched.registerName,
          canCrossReturn,
          reason,
        });
      }

      return NextResponse.json({
        success: true,
        sale: matched,
        isCrossRegister: false,
        canCrossReturn: true,
      });
    }

    let filterRegisterId: string | undefined = undefined;

    // Role Security: Kassir can ONLY view their assigned register
    if (user.role === "KASSIR") {
      if (!user.registerId) {
        return NextResponse.json(
          { success: false, error: "Sizga hech qanday kassa biriktirilmagan" },
          { status: 403 }
        );
      }
      if (requestedRegisterId && requestedRegisterId !== user.registerId) {
        return NextResponse.json(
          {
            success: false,
            error: "Xavfsizlik: Siz boshqa kassaning sotuvlarini ko‘ra olmaysiz!",
          },
          { status: 403 }
        );
      }
      filterRegisterId = user.registerId;
    } else if (user.role === "ADMIN") {
      if (requestedRegisterId && requestedRegisterId !== "all") {
        const reg = await DBStore.getRegisterById(requestedRegisterId);
        if (!reg) {
          return NextResponse.json(
            { success: false, error: `Tanlangan kassa (${requestedRegisterId}) mavjud emas` },
            { status: 400 }
          );
        }
        filterRegisterId = requestedRegisterId;
      }
    }

    const sales = await DBStore.getSales(filterRegisterId, { includeTest });
    return NextResponse.json({ success: true, sales });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json({ success: false, error: error?.message || "Ruxsatsiz" }, { status: error?.status || 401 });
    }

    // Role Security: Tovar qabul qiluvchi cannot sell
    if (user.role === "TOVAR_QABUL_QILUVCHI") {
      return NextResponse.json(
        {
          success: false,
          error: "Xavfsizlik: Tovar qabul qiluvchi xodim sotuv amalini bajara olmaydi!",
        },
        { status: 403 }
      );
    }

    const body = await req.json();
    const {
      items,
      discount = 0,
      discountId,
      discountReason,
      paymentType: rawPaymentType = "Naqd",
      paymentDetails: rawPaymentDetails,
      clientSaleId,
      registerId,
      bonusCardNumber: rawBonusCardNumber,
      requestedBonus: rawRequestedBonus = 0,
    } = body;

    // 1. Idempotency Check (Replay Protection)
    if (clientSaleId && typeof clientSaleId === "string" && clientSaleId.trim()) {
      const existingSale = await DBStore.getSaleByClientSaleId(clientSaleId.trim());
      if (existingSale) {
        return NextResponse.json({
          success: true,
          message: "Sotuv allaqachon amalga oshirilgan (Idempotent takror)",
          sale: existingSale,
          isIdempotentReplay: true,
        });
      }
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ success: false, error: "Savat bo‘sh bo‘lishi mumkin emas" }, { status: 400 });
    }

    if (body.isTest || req.headers.get("x-test-mode") === "true") {
      if (process.env.KIYIM_POS_TEST_ENV !== "true" && process.env.NODE_ENV !== "test") {
        return NextResponse.json(
          { success: false, error: "Xavfsizlik: Ishlab chiqarish (Production) bazasida test savdolarini yaratish taqiqlangan! Test muhitidan (pos_store.test.json) foydalaning." },
          { status: 403 }
        );
      }
    }

    let finalRegisterId = registerId;
    let registerName = "Kassa 1";

    if (user.role === "KASSIR") {
      if (!user.registerId) {
        return NextResponse.json(
          { success: false, error: "Kassirga kassa biriktirilmagan" },
          { status: 403 }
        );
      }
      if (registerId && registerId !== user.registerId) {
        return NextResponse.json(
          {
            success: false,
            error: "Xavfsizlik: Kassir boshqa kassada sotuv qila olmaydi!",
          },
          { status: 403 }
        );
      }
      finalRegisterId = user.registerId;
    }

    const targetRegister = await DBStore.getRegisterById(finalRegisterId || "reg_1");
    if (!targetRegister) {
      return NextResponse.json(
        { success: false, error: `Tanlangan kassa (${finalRegisterId || "reg_1"}) mavjud emas` },
        { status: 400 }
      );
    }
    registerName = targetRegister.name;
    finalRegisterId = targetRegister._id;

    // Normalize payment type
    let paymentType: PaymentMethod = rawPaymentType as PaymentMethod;
    const validPaymentMethods: PaymentMethod[] = [
      "Naqd",
      "Naqd pul",
      "Plastik karta",
      "Click",
      "Payme",
      "Click / Payme",
      "Aralash to‘lov",
    ];
    if (!validPaymentMethods.includes(paymentType)) {
      return NextResponse.json(
        { success: false, error: `Noto‘g‘ri to‘lov turi: ${paymentType}` },
        { status: 400 }
      );
    }

    // Execute verification, payment validation, and stock deduction sequentially within atomic critical section
    const currentTicket = (async () => {
      await globalSaleLock;

      // Concurrency-safe idempotency check inside globalSaleLock
      if (clientSaleId && typeof clientSaleId === "string" && clientSaleId.trim()) {
        const existingInLock = await DBStore.getSaleByClientSaleId(clientSaleId.trim());
        if (existingInLock) {
          return { saleRecord: existingInLock, isIdempotentReplay: true };
        }
      }

      // Verify stock availability and build sale items
      const saleItems: SaleItem[] = [];
      const productMap = new Map<string, Product>();
      let calculatedSubtotal = 0;

      for (const item of items) {
        const product = await DBStore.getProductById(item.productId);
        if (!product) {
          return { error: `Mahsulot topilmadi: ${item.name || item.productId}`, status: 400 };
        }

        const qty = Number(item.qty || 1);
        if (qty <= 0) {
          return { error: "Mahsulot soni 0 dan katta bo‘lishi kerak", status: 400 };
        }

        if (product.stock < qty) {
          return {
            error: `Omborda yetarli qoldiq yo‘q: ${product.name} (${product.size}, ${product.color}). Mavjud: ${product.stock} dona, so‘ralgan: ${qty} dona.`,
            status: 400,
          };
        }

        productMap.set(product._id, product);
        const lineTotal = product.price * qty;
        calculatedSubtotal += lineTotal;

        saleItems.push({
          productId: product._id,
          name: product.name,
          sku: product.sku,
          barcode: product.barcode,
          size: product.size,
          color: product.color,
          price: product.price,
          costPrice: product.cost,
          qty,
          total: lineTotal,
        });
      }

      // ==========================================
      // PROFESSIONAL SERVER-SIDE CHEGIRMA TEKSHIRUVI
      // ==========================================
      let finalDiscountNum = 0;
      let appliedDiscountId: string | undefined = undefined;
      let appliedDiscountName: string | undefined = undefined;
      let appliedDiscountType: "PROMO" | "MANUAL_CASHIER" | "ADMIN_OVERRIDE" | undefined = undefined;
      let appliedAuthorId: string | undefined = undefined;
      let appliedAuthorName: string | undefined = undefined;

      const requestedDiscountNum = Math.max(0, Number(discount || 0));

      if (discountId) {
        // 1. Admin tomonidan yaratilgan rasmiy chegirma qo'llanilmoqda
        const promo = await DBStore.getDiscountById(discountId);
        if (!promo || !promo.isActive) {
          return { error: "Tanlangan chegirma topilmadi yoki admin tomonidan o‘chirilgan", status: 400 };
        }

        if (promo.minOrderAmount && calculatedSubtotal < promo.minOrderAmount) {
          return {
            error: `"${promo.name}" chegirmasi faqat minimal ${promo.minOrderAmount.toLocaleString()} so‘mlik xaridlarga amal qiladi`,
            status: 400,
          };
        }

        // Chegirma ruxsat etilgan tovarlar summasi
        const applicableItems = saleItems.filter((it) => {
          const pr = productMap.get(it.productId);
          if (pr && pr.allowDiscount === false) return false;
          if (promo.excludedProductIds && promo.excludedProductIds.includes(it.productId)) return false;
          return true;
        });

        const applicableSubtotal = applicableItems.reduce((acc, it) => acc + it.total, 0);

        if (applicableSubtotal <= 0) {
          return { error: "Savatdagi mahsulotlarga chegirma qo‘llash taqiqlangan", status: 400 };
        }

        if (promo.type === "PERCENT") {
          finalDiscountNum = Math.round((applicableSubtotal * promo.value) / 100);
          if (promo.maxDiscountAmount && finalDiscountNum > promo.maxDiscountAmount) {
            finalDiscountNum = promo.maxDiscountAmount;
          }
        } else {
          finalDiscountNum = Math.min(applicableSubtotal, promo.value);
        }

        appliedDiscountId = promo._id;
        appliedDiscountName = promo.name;
        appliedDiscountType = "PROMO";
        appliedAuthorId = promo.createdBy || user._id;
        appliedAuthorName = promo.createdByName || "Admin";
      } else if (requestedDiscountNum > 0) {
        // 2. Kassir qo'lda kiritgan chegirma tekshiruvi
        const settings = await DBStore.getSettings();

        // Admin o'z savdolariga to'liq huquqqa ega
        if (user.role === "ADMIN") {
          finalDiscountNum = Math.min(calculatedSubtotal, requestedDiscountNum);
          appliedDiscountName = "Admin maxsus chegirmasi";
          appliedDiscountType = "ADMIN_OVERRIDE";
          appliedAuthorId = user._id;
          appliedAuthorName = user.name;
        } else {
          // Kassir uchun qat'iy nazorat va limit
          if (!settings.allowCashierDiscount) {
            return {
              error: "Kassirlarga o‘zboshimchalik bilan chegirma berish taqiqlangan! Faqat Admin tasdiqlagan chegirmalarni tanlang.",
              status: 403,
            };
          }

          // Chegirmaga ruxsat berilgan tovarlar summasini hisoblash
          const eligibleSubtotal = saleItems
            .filter((it) => productMap.get(it.productId)?.allowDiscount !== false)
            .reduce((acc, it) => acc + it.total, 0);

          if (eligibleSubtotal <= 0) {
            return { error: "Savatdagi tovarlarga chegirma berish taqiqlangan", status: 400 };
          }

          const maxPercent = settings.maxCashierDiscountPercent || 10;
          const maxFixed = settings.maxCashierDiscountFixed || 50000;
          const maxAllowed = Math.min(Math.round((eligibleSubtotal * maxPercent) / 100), maxFixed);

          if (requestedDiscountNum > maxAllowed) {
            return {
              error: `Chegirma kassir limitidan oshib ketdi! Ruxsat etilgan chegirma: ko‘pi bilan ${maxPercent}% (maksimal ${maxAllowed.toLocaleString()} so‘m)`,
              status: 400,
            };
          }

          finalDiscountNum = requestedDiscountNum;
          appliedDiscountName = "Kassir qo‘lda bergan chegirma";
          appliedDiscountType = "MANUAL_CASHIER";
          appliedAuthorId = user._id;
          appliedAuthorName = user.name;
        }
      }

      finalDiscountNum = Math.min(calculatedSubtotal, Math.max(0, finalDiscountNum));

      // ==========================================
      // BONUS KARTA VA 11-BEPUL HISOB-KITOBI
      // ==========================================
      let bonusCard: BonusCard | null = null;
      let bonusCalc: BonusCalcResult | null = null;
      const cleanCardNumber = normalizeCardNumber(rawBonusCardNumber || "");
      const requestedBonusNum = Math.floor(Number(rawRequestedBonus || 0));

      if (cleanCardNumber) {
        bonusCard = await DBStore.getBonusCardByNumber(cleanCardNumber);
        if (!bonusCard || !bonusCard.isActive) {
          return { error: "Bonus karta topilmadi yoki faol emas", status: 400 };
        }
        try {
          bonusCalc = calculateBonusForSale({
            items: saleItems.map((it) => ({
              productId: it.productId,
              name: it.name,
              price: it.price,
              qty: it.qty,
              isBonusStampEligible: Boolean(productMap.get(it.productId)?.isBonusStampEligible),
            })),
            card: bonusCard,
            existingDiscount: finalDiscountNum,
            requestedBonus: requestedBonusNum,
          });
        } catch (bonusErr: any) {
          return { error: bonusErr.message || "Bonus hisob-kitobida xatolik", status: 400 };
        }
      } else if (requestedBonusNum > 0) {
        return { error: "Bonus ishlatish uchun bonus karta raqamini kiriting", status: 400 };
      }

      const finalTotal = bonusCalc
        ? bonusCalc.totalPaid
        : Math.max(0, calculatedSubtotal - finalDiscountNum);

      // ==========================================
      // PROFESSIONAL SERVER-SIDE TO'LOV TEKSHIRUVI
      // ==========================================
      const paymentDetails: SalePaymentDetails = {
        isSandbox: rawPaymentDetails?.isSandbox ?? true,
        paymentNote: rawPaymentDetails?.paymentNote,
      };

      // 1. NAQD PUL TEKSHIRUVI
      if (paymentType === "Naqd" || paymentType === "Naqd pul") {
        const rawCashGiven = rawPaymentDetails?.cashGiven ?? body.cashGiven;
        if (rawCashGiven === undefined || rawCashGiven === null || isNaN(Number(rawCashGiven))) {
          return {
            error: "Mijoz bergan naqd pul miqdori (cashGiven) kiritilishi shart!",
            status: 400,
          };
        }

        const cashGiven = Number(rawCashGiven);
        if (cashGiven < finalTotal) {
          return {
            error: `Mijoz bergan summa yetarli emas! To‘lov summasi: ${finalTotal.toLocaleString()} so‘m, berildi: ${cashGiven.toLocaleString()} so‘m`,
            status: 400,
          };
        }

        paymentDetails.cashGiven = cashGiven;
        paymentDetails.changeReturned = Math.max(0, cashGiven - finalTotal);
      }

      // 2. PLASTIK KARTA / TERMINAL TEKSHIRUVI
      else if (paymentType === "Plastik karta") {
        const confirmed = rawPaymentDetails?.terminalOperatorConfirmed;
        if (confirmed !== true) {
          return {
            error: "Bank kartasi orqali to‘lov terminalda tasdiqlanishi shart! (terminalOperatorConfirmed: true)",
            status: 400,
          };
        }

        paymentDetails.terminalOperatorConfirmed = true;
        paymentDetails.cardApprovalCode = rawPaymentDetails?.cardApprovalCode || "TERM-" + Math.floor(100000 + Math.random() * 900000);
      }

      // 3. CLICK / PAYME ONLAYN TO'LOV TEKSHIRUVI
      else if (paymentType === "Click" || paymentType === "Payme" || paymentType === "Click / Payme") {
        const isProdEnv = process.env.NODE_ENV === "production";
        const isSandboxAllowed = !isProdEnv && (process.env.PAYMENT_SANDBOX_ENABLED === "true" || process.env.KIYIM_POS_TEST_ENV === "true");

        if (isProdEnv && (body.is_sandbox || body.isSandbox)) {
          return {
            error: "Xavfsizlik: Ishlab chiqarish rejimida sandbox to‘lov yuborish qat'iyan taqiqlangan!",
            status: 400,
          };
        }

        paymentDetails.isSandbox = isSandboxAllowed;
        if (paymentType === "Click") {
          paymentDetails.clickTransId = rawPaymentDetails?.clickTransId || "CLK_SIM_" + Date.now();
        } else if (paymentType === "Payme") {
          paymentDetails.paymeTransId = rawPaymentDetails?.paymeTransId || "PAY_SIM_" + Date.now();
        } else {
          paymentDetails.clickTransId = rawPaymentDetails?.clickTransId || "ONLINE_SIM_" + Date.now();
        }
      }

      // 4. ARALASH TO'LOV (SPLIT PAYMENT) TEKSHIRUVI
      else if (paymentType === "Aralash to‘lov") {
        const splitBreakdown = rawPaymentDetails?.splitBreakdown;
        if (!splitBreakdown || !Array.isArray(splitBreakdown) || splitBreakdown.length < 2) {
          return {
            error: "Aralash to‘lovda kamida 2 ta to‘lov usuli (splitBreakdown) ko‘rsatilishi shart!",
            status: 400,
          };
        }

        let splitSum = 0;
        let cashPortion = 0;

        for (const part of splitBreakdown) {
          const amt = Number(part.amount || 0);
          if (amt <= 0) {
            return {
              error: `Aralash to‘lov qismi "${part.method}" summasi 0 dan katta bo‘lishi kerak`,
              status: 400,
            };
          }
          splitSum += amt;
          if (part.method === "Naqd") {
            cashPortion += amt;
          }
        }

        if (Math.round(splitSum) !== Math.round(finalTotal)) {
          return {
            error: `Aralash to‘lov summasi noto‘g‘ri! Bo‘lingan summalar yig‘indisi (${splitSum.toLocaleString()} so‘m) yakuniy savdo summasiga (${finalTotal.toLocaleString()} so‘m) teng bo‘lishi shart!`,
            status: 400,
          };
        }

        // Agar naqd pul qismi bo'lsa, mijoz bergan naqd pul yetarliligi tekshiriladi
        if (cashPortion > 0) {
          const cashGivenForSplit = rawPaymentDetails?.cashGiven !== undefined ? Number(rawPaymentDetails.cashGiven) : cashPortion;
          if (cashGivenForSplit < cashPortion) {
            return {
              error: `Aralash to‘lovdagi naqd qism uchun berilgan summa yetarli emas! Naqd qismi: ${cashPortion.toLocaleString()} so‘m, berildi: ${cashGivenForSplit.toLocaleString()} so‘m`,
              status: 400,
            };
          }
          paymentDetails.cashGiven = cashGivenForSplit;
          paymentDetails.changeReturned = Math.max(0, cashGivenForSplit - cashPortion);
        }

        paymentDetails.splitBreakdown = splitBreakdown;
      }

      const receiptNum = "CHK-" + Math.floor(100000 + Math.random() * 900000);
      const now = new Date().toISOString();

      // Auto-detect active cash shift for this cashier & register
      let activeShiftId: string | undefined = body.shiftId ? String(body.shiftId).trim() : undefined;
      if (!activeShiftId) {
        const activeShift =
          (await DBStore.getOpenShiftForCashier(user._id, finalRegisterId || "reg_1")) ||
          (user.role === "ADMIN" ? await DBStore.getOpenShiftForRegister(finalRegisterId || "reg_1") : null);
        if (activeShift) {
          activeShiftId = activeShift._id;
        }
      } else {
        const targetShift = await DBStore.getShiftById(activeShiftId);
        if (targetShift && targetShift.status === "closed") {
          return {
            error: `Xavfsizlik: Biriktirilgan kassa smenasi (${targetShift.shiftNumber}) allaqachon yopilgan! Yopilgan smenada yangi savdo amalga oshirish taqiqlanadi.`,
            status: 400,
          };
        }
      }

      const saleRecord: Sale = {
        _id: "sale_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
        receiptNumber: receiptNum,
        registerId: finalRegisterId || "reg_1",
        registerName,
        cashierId: user._id,
        cashierName: user.name,
        items: saleItems,
        subtotal: calculatedSubtotal,
        discount: finalDiscountNum,
        discountId: appliedDiscountId,
        discountName: appliedDiscountName,
        discountType: appliedDiscountType,
        discountAuthorId: appliedAuthorId,
        discountAuthorName: appliedAuthorName,
        discountReason: discountReason ? String(discountReason).trim() : undefined,
        total: finalTotal,
        paymentType,
        paymentStatus: "paid",
        paymentDetails,
        isReprint: false,
        reprintCount: 0,
        shiftId: activeShiftId,
        clientSaleId: clientSaleId ? String(clientSaleId).trim() : undefined,
        ...(bonusCard && bonusCalc
          ? {
              bonusCardId: bonusCard._id,
              bonusCardNumber: bonusCard.cardNumber,
              bonusUsed: bonusCalc.bonusUsed,
              bonusEarned: bonusCalc.bonusEarned,
              freeItemCount: bonusCalc.freeItemCount,
              freeItemDiscount: bonusCalc.freeItemDiscount,
            }
          : {}),
        isTest: (body.isTest || process.env.KIYIM_POS_TEST_ENV === "true") ? true : undefined,
        createdAt: now,
      };

      // Auto decrement stock for each exact variant and increment sold count ONLY after valid payment!
      for (const item of saleItems) {
        await DBStore.recordStockMovement({
          productId: item.productId,
          delta: -item.qty,
          soldDelta: item.qty,
          movementType: "SALE",
          reason: `Sotuv cheki: ${receiptNum}`,
          referenceId: receiptNum,
          userId: user._id,
          userName: user.name,
          userRole: user.role,
        });
      }

      await DBStore.createSale(saleRecord);

      if (bonusCard && bonusCalc) {
        const bonusTxs: BonusTransaction[] = [];
        let runningBal = bonusCard.bonusBalance;

        if (bonusCalc.freeItemCount > 0) {
          bonusTxs.push({
            _id: "btx_" + crypto.randomUUID(),
            cardId: bonusCard._id,
            cardNumber: bonusCard.cardNumber,
            saleId: saleRecord._id,
            receiptNumber: receiptNum,
            type: "FREE_11TH",
            amount: bonusCalc.freeItemDiscount,
            stampsDelta: -bonusCalc.stampsSpent,
            balanceAfter: runningBal,
            note: `${bonusCalc.freeItemCount} ta 11-mahsulot bepul berildi`,
            cashierId: user._id,
            cashierName: user.name,
            createdAt: now,
          });
        }

        if (bonusCalc.bonusUsed > 0) {
          runningBal -= bonusCalc.bonusUsed;
          bonusTxs.push({
            _id: "btx_" + crypto.randomUUID(),
            cardId: bonusCard._id,
            cardNumber: bonusCard.cardNumber,
            saleId: saleRecord._id,
            receiptNumber: receiptNum,
            type: "REDEEM",
            amount: -bonusCalc.bonusUsed,
            stampsDelta: 0,
            balanceAfter: runningBal,
            note: `Chek ${receiptNum} uchun bonus ishlatildi`,
            cashierId: user._id,
            cashierName: user.name,
            createdAt: now,
          });
        }

        if (bonusCalc.bonusEarned > 0 || bonusCalc.stampsAdded > 0) {
          runningBal += bonusCalc.bonusEarned;
          bonusTxs.push({
            _id: "btx_" + crypto.randomUUID(),
            cardId: bonusCard._id,
            cardNumber: bonusCard.cardNumber,
            saleId: saleRecord._id,
            receiptNumber: receiptNum,
            type: "EARN",
            amount: bonusCalc.bonusEarned,
            stampsDelta: bonusCalc.stampsAdded,
            balanceAfter: runningBal,
            note: `Chek ${receiptNum} dan 5% bonus yig'ildi`,
            cashierId: user._id,
            cashierName: user.name,
            createdAt: now,
          });
        }

        await DBStore.recordBonusSale({
          cardId: bonusCard._id,
          newBonusBalance: bonusCalc.newBonusBalance,
          newStampCount: bonusCalc.stampsAfter,
          totalPaid: bonusCalc.totalPaid,
          transactions: bonusTxs,
          updatedAt: now,
        });
      }

      // Smena hisoblarini yangilash
      if (activeShiftId) {
        await DBStore.calculateShiftTotals(activeShiftId);
      }

      return { saleRecord };
    })();

    globalSaleLock = currentTicket.catch(() => {});
    const executionResult = await currentTicket;

    if (executionResult.error) {
      return NextResponse.json({ success: false, error: executionResult.error }, { status: executionResult.status });
    }

    if ((executionResult as any).isIdempotentReplay) {
      return NextResponse.json({
        success: true,
        message: "Sotuv allaqachon amalga oshirilgan (Idempotent takror)",
        sale: executionResult.saleRecord,
        isIdempotentReplay: true,
      });
    }

    const saleRecord = executionResult.saleRecord!;

    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: `Yangi sotuv amalga oshirildi: ${saleRecord.receiptNumber} (${saleRecord.registerName}) [${saleRecord.paymentType}]`,
      entity: "sale",
      entityId: saleRecord._id,
      newValue: {
        receiptNumber: saleRecord.receiptNumber,
        registerName: saleRecord.registerName,
        total: saleRecord.total,
        paymentType: saleRecord.paymentType,
        paymentStatus: saleRecord.paymentStatus,
        paymentDetails: saleRecord.paymentDetails,
        discount: saleRecord.discount,
        discountName: saleRecord.discountName,
        itemsCount: saleRecord.items.reduce((s: number, x: any) => s + x.qty, 0),
        clientSaleId: saleRecord.clientSaleId,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Sotuv va to‘lov muvaffaqiyatli yakunlandi",
      sale: saleRecord,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
