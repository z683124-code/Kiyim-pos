import crypto from "crypto";
import { BonusCard } from "@/types";

export const BONUS_EARN_RATE = 0.05; // 5%
export const BONUS_MAX_REDEEM_SHARE = 0.5; // 50%
export const STAMPS_PER_FREE_ITEM = 10; // Har 10 ta mos xariddan keyin 11-bepul

/**
 * Computes Luhn check digit for a 15-digit numeric string.
 */
export function computeLuhnCheckDigit(digits15: string): string {
  if (!/^\d{15}$/.test(digits15)) {
    throw new Error("Luhn nazorat raqami uchun aniq 15 ta raqam kerak");
  }
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = Number(digits15[14 - i]);
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return String((10 - (sum % 10)) % 10);
}

/**
 * Validates a 16-digit card number using the Luhn algorithm.
 */
export function isValidLuhn16(cardNumber: string): boolean {
  const clean = normalizeCardNumber(cardNumber);
  if (!/^\d{16}$/.test(clean)) return false;
  return clean[15] === computeLuhnCheckDigit(clean.slice(0, 15));
}

export function normalizeCardNumber(input: string): string {
  return String(input || "").replace(/\D/g, "");
}

export function formatCardNumber(card16: string): string {
  const clean = normalizeCardNumber(card16);
  if (clean.length !== 16) return card16;
  return clean.replace(/(\d{4})(?=\d)/g, "$1 ");
}

/**
 * Generates a cryptographically random, Luhn-valid, unique 16-digit card number.
 */
export function generateUnique16DigitCard(
  existingCardNumbers: Set<string>,
  prefix = "7700"
): string {
  if (!/^\d{4,6}$/.test(prefix)) {
    throw new Error("Karta prefiksi 4-6 ta raqamdan iborat bo'lishi kerak");
  }

  const bodyLen = 15 - prefix.length;
  for (let attempt = 0; attempt < 40; attempt++) {
    let body = "";
    for (let i = 0; i < bodyLen; i++) {
      body += String(crypto.randomInt(0, 10));
    }
    const base15 = prefix + body;
    const candidate = base15 + computeLuhnCheckDigit(base15);
    if (!existingCardNumbers.has(candidate)) {
      return candidate;
    }
  }

  throw new Error("Noyob 16 xonali karta raqami yaratib bo'lmadi (urinishlar tugadi)");
}

export interface BonusCalcItem {
  productId: string;
  name: string;
  price: number; // integer so'm
  qty: number;
  isBonusStampEligible?: boolean;
}

export interface BonusCalcResult {
  subtotal: number;
  existingDiscount: number;
  freeItemCount: number;
  freeItemDiscount: number;
  payableAfterFreeAndDiscount: number;
  maxBonusAllowed: number;
  bonusUsed: number;
  totalPaid: number;
  bonusEarned: number;
  stampsBefore: number;
  stampsSpent: number;
  stampsAdded: number;
  stampsAfter: number;
  stampsDelta: number;
  newBonusBalance: number;
}

/**
 * Server-side integer-so'm bonus & 11th-free-item calculation.
 * - Only items with isBonusStampEligible=true count for 11th-free-item.
 * - Buying 10 eligible items in a single receipt counts as 1 purchase (+1 stamp), NOT 10 purchases.
 * - When stampCount >= 10, 1 eligible item per 10 stamps is granted free (spending 10 stamps each).
 * - Bonus redeem is capped at 50% of payableAfterFreeAndDiscount and <= card.bonusBalance.
 * - 5% bonus is earned ONLY on totalPaid (money actually paid, excluding bonusUsed & freeItemDiscount).
 */
export function calculateBonusForSale(params: {
  items: BonusCalcItem[];
  card: BonusCard;
  existingDiscount?: number;
  requestedBonus?: number;
}): BonusCalcResult {
  const { items, card } = params;
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Savat bo‘sh bo‘lishi mumkin emas");
  }
  if (!card || !card.isActive) {
    throw new Error("Bonus karta topilmadi yoki faol emas");
  }

  let subtotal = 0;
  const eligibleUnitPrices: number[] = [];

  for (const item of items) {
    const qty = Math.floor(Number(item.qty || 0));
    const price = Math.round(Number(item.price || 0));
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Mahsulot soni noto‘g‘ri: ${item.name}`);
    }
    if (!Number.isFinite(price) || price < 0) {
      throw new Error(`Mahsulot narxi noto‘g‘ri: ${item.name}`);
    }
    subtotal += price * qty;
    if (item.isBonusStampEligible) {
      for (let i = 0; i < qty; i++) {
        eligibleUnitPrices.push(price);
      }
    }
  }

  const existingDiscount = Math.max(0, Math.round(Number(params.existingDiscount || 0)));

  // 11th free item calculation
  const stampsBefore = Math.max(0, Math.floor(Number(card.stampCount || 0)));
  let freeItemCount = 0;
  let freeItemDiscount = 0;

  if (stampsBefore >= STAMPS_PER_FREE_ITEM && eligibleUnitPrices.length > 0) {
    const maxRewardsAvailable = Math.floor(stampsBefore / STAMPS_PER_FREE_ITEM);
    freeItemCount = Math.min(maxRewardsAvailable, eligibleUnitPrices.length);
    // Deterministic: sort ascending so free reward applies fairly
    const sorted = [...eligibleUnitPrices].sort((a, b) => a - b);
    for (let i = 0; i < freeItemCount; i++) {
      freeItemDiscount += sorted[i];
    }
  }

  // Cap freeItemDiscount so total discounts never exceed subtotal
  const remainingAfterExistingDiscount = Math.max(0, subtotal - existingDiscount);
  if (freeItemDiscount > remainingAfterExistingDiscount) {
    freeItemDiscount = remainingAfterExistingDiscount;
  }

  const stampsSpent = freeItemCount * STAMPS_PER_FREE_ITEM;
  const hasPaidEligibleUnit = eligibleUnitPrices.length > freeItemCount;
  const stampsAdded = hasPaidEligibleUnit ? 1 : 0;
  const stampsAfter = stampsBefore - stampsSpent + stampsAdded;
  const stampsDelta = stampsAfter - stampsBefore;

  const payableAfterFreeAndDiscount = Math.max(0, subtotal - existingDiscount - freeItemDiscount);
  const maxBonusAllowed = Math.floor(payableAfterFreeAndDiscount * BONUS_MAX_REDEEM_SHARE);

  const reqBonus = Math.floor(Number(params.requestedBonus || 0));
  if (!Number.isFinite(reqBonus) || reqBonus < 0) {
    throw new Error("Ishlatiladigan bonus manfiy bo‘lishi mumkin emas");
  }
  const currentBalance = Math.max(0, Math.floor(Number(card.bonusBalance || 0)));
  if (reqBonus > currentBalance) {
    throw new Error(`Bonus balansida yetarli mablag‘ yo‘q (Mavjud: ${currentBalance.toLocaleString()} so‘m)`);
  }
  if (reqBonus > maxBonusAllowed) {
    throw new Error(
      `Bonusni xarid summasining maksimal 50% igacha (${maxBonusAllowed.toLocaleString()} so‘m) ishlatish mumkin`
    );
  }

  const bonusUsed = reqBonus;
  const totalPaid = payableAfterFreeAndDiscount - bonusUsed;
  const bonusEarned = Math.floor(totalPaid * BONUS_EARN_RATE);
  const newBonusBalance = currentBalance - bonusUsed + bonusEarned;

  return {
    subtotal,
    existingDiscount,
    freeItemCount,
    freeItemDiscount,
    payableAfterFreeAndDiscount,
    maxBonusAllowed,
    bonusUsed,
    totalPaid,
    bonusEarned,
    stampsBefore,
    stampsSpent,
    stampsAdded,
    stampsAfter,
    stampsDelta,
    newBonusBalance,
  };
}
