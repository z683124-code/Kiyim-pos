import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { DBStore } from "@/lib/db";
import { checkAuth } from "@/lib/auth";
import { generateUnique16DigitCard, normalizeCardNumber, isValidLuhn16 } from "@/lib/bonus";
import { BonusCard } from "@/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["ADMIN", "KASSIR"]);
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz" },
        { status: error?.status || 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const cardParam = searchParams.get("card");
    const q = (searchParams.get("q") || "").trim();

    if (cardParam) {
      const clean = normalizeCardNumber(cardParam);
      if (clean.length !== 16 || !isValidLuhn16(clean)) {
        return NextResponse.json(
          { success: false, error: "16 xonali karta raqami noto‘g‘ri" },
          { status: 400 }
        );
      }
      const card = await DBStore.getBonusCardByNumber(clean);
      if (!card) {
        return NextResponse.json(
          { success: false, error: "Ushbu karta raqami bo‘yicha mijoz topilmadi" },
          { status: 404 }
        );
      }
      return NextResponse.json({ success: true, card });
    }

    const allCards = await DBStore.getBonusCards();
    if (q) {
      const lower = q.toLowerCase();
      const digits = normalizeCardNumber(q);
      const filtered = allCards.filter(
        (c) =>
          c.customerName.toLowerCase().includes(lower) ||
          (c.phone && c.phone.toLowerCase().includes(lower)) ||
          (digits.length > 0 && c.cardNumber.includes(digits))
      );
      return NextResponse.json({ success: true, cards: filtered });
    }

    return NextResponse.json({ success: true, cards: allCards });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["ADMIN", "KASSIR"]);
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz" },
        { status: error?.status || 401 }
      );
    }

    const body = await req.json();
    const customerName = String(body.customerName || "").trim();
    const phone = body.phone ? String(body.phone).trim() : undefined;
    const telegramId = body.telegramId ? String(body.telegramId).trim() : undefined;

    if (!customerName || customerName.length < 2) {
      return NextResponse.json(
        { success: false, error: "Mijoz ism-familiyasini kiriting (kamida 2 belgi)" },
        { status: 400 }
      );
    }

    const existingCards = await DBStore.getBonusCards();

    if (telegramId && existingCards.some((c) => c.telegramId === telegramId)) {
      return NextResponse.json(
        { success: false, error: "Ushbu Telegram foydalanuvchisi uchun karta allaqachon mavjud" },
        { status: 409 }
      );
    }

    if (phone) {
      const rawDigits = phone.replace(/\D/g, "");
      const normPhone = rawDigits.length === 9 ? "998" + rawDigits : rawDigits;
      if (
        normPhone.length >= 9 &&
        existingCards.some((c) => {
          if (!c.phone) return false;
          const d = c.phone.replace(/\D/g, "");
          return (d.length === 9 ? "998" + d : d) === normPhone;
        })
      ) {
        return NextResponse.json(
          { success: false, error: "Ushbu telefon raqami bilan bonus karta allaqachon mavjud" },
          { status: 409 }
        );
      }
    }

    const existingNumbers = new Set(existingCards.map((c) => c.cardNumber));
    const cardNumber = generateUnique16DigitCard(existingNumbers);
    const now = new Date().toISOString();

    const newCard: BonusCard = {
      _id: "bc_" + crypto.randomUUID(),
      cardNumber,
      customerName,
      ...(phone ? { phone } : {}),
      ...(telegramId ? { telegramId } : {}),
      bonusBalance: 0,
      stampCount: 0,
      totalSpent: 0,
      totalPurchases: 0,
      isActive: true,
      createdBy: user._id,
      createdAt: now,
      updatedAt: now,
    };

    await DBStore.createBonusCard(newCard);

    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: `Yangi 16 xonali bonus karta yaratildi: ${cardNumber} (${customerName})`,
      entity: "bonus_card",
      entityId: newCard._id,
      newValue: { cardNumber, customerName, phone },
    });

    return NextResponse.json({ success: true, card: newCard }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
