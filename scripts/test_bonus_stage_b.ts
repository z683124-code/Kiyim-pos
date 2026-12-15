import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";

const testDir = path.resolve(process.cwd(), "scratch", "test_bonus_stage_b");
process.env.KIYIM_POS_TEST_ENV = "true";
process.env.KIYIM_POS_DATA_DIR = "scratch/test_bonus_stage_b";
process.env.POS_SQLITE_FILE = "pos_store.test.db";
process.env.POS_STORE_FILE = "pos_store.test.json";

import { closeSqliteDatabase, getSqliteDatabase } from "../src/lib/sqlite-store";
import { DBStore } from "../src/lib/db";
import { createAccessToken, hashPassword, hashRefreshToken, COOKIE_NAME } from "../src/lib/auth";
import { isValidLuhn16, generateUnique16DigitCard } from "../src/lib/bonus";
import { GET as bonusCardsGet, POST as bonusCardsPost } from "../src/app/api/bonus-cards/route";
import { GET as bonusCardDetailGet } from "../src/app/api/bonus-cards/[id]/route";
import { POST as bonusPreviewPost } from "../src/app/api/sales/bonus-preview/route";
import { POST as salesPost } from "../src/app/api/sales/route";
import { Product, Register, User } from "../src/types";

function cleanTestDir() {
  closeSqliteDatabase();
  if (fs.existsSync(testDir)) {
    fs.rmSync(testDir, { recursive: true, force: true });
  }
}

function makeNextReq(url: string, opts: { method?: string; body?: any; token?: string } = {}): NextRequest {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.token) {
    headers["cookie"] = `${COOKIE_NAME}=${opts.token}`;
    headers["authorization"] = `Bearer ${opts.token}`;
  }
  return new NextRequest(`http://localhost:3000${url}`, {
    method: opts.method || "GET",
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
}

async function run() {
  cleanTestDir();
  fs.mkdirSync(testDir, { recursive: true });
  getSqliteDatabase();

  const now = new Date().toISOString();
  const pwHash = await hashPassword("TestPass123");
  const rtHash = hashRefreshToken("test-refresh-token");

  const reg1: Register = { _id: "reg_1", name: "Kassa 1", code: "KAS-1", status: "active", createdAt: now };
  void reg1;

  const admin: User = {
    _id: "u_admin", name: "Admin", login: "admin", passwordHash: pwHash, role: "ADMIN",
    isBlocked: false, mustChangePassword: false, refreshTokenHash: rtHash, adminUnlockedAt: now, createdAt: now, updatedAt: now,
  };
  const cashier: User = {
    _id: "u_cashier", name: "Kassir", login: "kassir", passwordHash: pwHash, role: "KASSIR",
    registerId: "reg_1", registerName: "Kassa 1",
    isBlocked: false, mustChangePassword: false, refreshTokenHash: rtHash, createdAt: now, updatedAt: now,
  };
  const receiver: User = {
    _id: "u_receiver", name: "Omborchi", login: "receiver", passwordHash: pwHash, role: "TOVAR_QABUL_QILUVCHI",
    isBlocked: false, mustChangePassword: false, refreshTokenHash: rtHash, createdAt: now, updatedAt: now,
  };
  await DBStore.createUser(admin);
  await DBStore.createUser(cashier);
  await DBStore.createUser(receiver);

  const adminToken = createAccessToken({ _id: admin._id, name: admin.name, login: admin.login, role: "ADMIN", isBlocked: false, mustChangePassword: false, createdAt: now, updatedAt: now });
  const cashierToken = createAccessToken({ _id: cashier._id, name: cashier.name, login: cashier.login, role: "KASSIR", registerId: "reg_1", isBlocked: false, mustChangePassword: false, createdAt: now, updatedAt: now });
  const receiverToken = createAccessToken({ _id: receiver._id, name: receiver.name, login: receiver.login, role: "TOVAR_QABUL_QILUVCHI", isBlocked: false, mustChangePassword: false, createdAt: now, updatedAt: now });

  const somsaEligible: Product = {
    _id: "p_somsa", name: "Go'shtli somsa", sku: "SMS-1", barcode: "4789990001",
    category: "Somsa", size: "Std", color: "Std", price: 10000, cost: 5000,
    stock: 200, sold: 0, minStock: 5, isBonusStampEligible: true, createdAt: now, updatedAt: now,
  };
  const choyNotEligible: Product = {
    _id: "p_choy", name: "Ko'k choy", sku: "CHY-1", barcode: "4789990002",
    category: "Ichimlik", size: "Std", color: "Std", price: 4000, cost: 1500,
    stock: 200, sold: 0, minStock: 5, isBonusStampEligible: false, createdAt: now, updatedAt: now,
  };
  await DBStore.createProduct(somsaEligible);
  await DBStore.createProduct(choyNotEligible);

  console.log("=== STAGE B: ISOLATED BONUS & SALES API TESTS ===");

  // 11. RBAC checks
  assert.equal((await bonusCardsGet(makeNextReq("/api/bonus-cards"))).status, 401);
  assert.equal((await bonusCardsGet(makeNextReq("/api/bonus-cards", { token: receiverToken }))).status, 403);
  assert.equal((await bonusCardsPost(makeNextReq("/api/bonus-cards", { method: "POST", token: receiverToken, body: { customerName: "X" } }))).status, 403);
  assert.equal((await bonusPreviewPost(makeNextReq("/api/sales/bonus-preview", { method: "POST", token: receiverToken, body: {} }))).status, 403);
  assert.equal((await bonusCardsGet(makeNextReq("/api/bonus-cards", { token: adminToken }))).status, 200);
  console.log("[PASS] 11. RBAC (ADMIN/KASSIR allowed, TOVAR_QABUL_QILUVCHI -> 403, unauth -> 401)");

  // 1. 16-digit card creation & Luhn validation
  const createRes = await bonusCardsPost(
    makeNextReq("/api/bonus-cards", {
      method: "POST",
      token: cashierToken,
      body: { customerName: "Dilshod Karimov", phone: "+998901112233", telegramId: "tg_1001" },
    })
  );
  assert.equal(createRes.status, 201);
  const { card } = await createRes.json();
  assert.equal(card.cardNumber.length, 16);
  assert.equal(isValidLuhn16(card.cardNumber), true);
  console.log(`[PASS] 1. 16-digit Luhn card created (${card.cardNumber})`);

  // 2. Duplicate card rejection (telegramId & phone) + generator collision retry
  const dupTg = await bonusCardsPost(makeNextReq("/api/bonus-cards", { method: "POST", token: cashierToken, body: { customerName: "Dup", telegramId: "tg_1001" } }));
  assert.equal(dupTg.status, 409);
  const dupPhone = await bonusCardsPost(makeNextReq("/api/bonus-cards", { method: "POST", token: cashierToken, body: { customerName: "Dup", phone: "901112233" } }));
  assert.equal(dupPhone.status, 409);
  const genSet = new Set<string>([card.cardNumber]);
  const secondCard = generateUnique16DigitCard(genSet);
  assert.notEqual(secondCard, card.cardNumber);
  console.log("[PASS] 2. Duplicate card rejected & generator collision-safe");

  // 3. Card search (?card=, ?q=, [id])
  const searchByCard = await bonusCardsGet(makeNextReq(`/api/bonus-cards?card=${card.cardNumber}`, { token: cashierToken }));
  assert.equal(searchByCard.status, 200);
  const searchByQ = await bonusCardsGet(makeNextReq("/api/bonus-cards?q=Dilshod", { token: cashierToken }));
  assert.equal((await searchByQ.json()).cards.length, 1);
  console.log("[PASS] 3. Card search by number and name verified");

  // 8. Legacy sale WITHOUT bonus card (unchanged)
  const legacyRes = await salesPost(
    makeNextReq("/api/sales", {
      method: "POST",
      token: cashierToken,
      body: {
        items: [{ productId: "p_choy", qty: 2 }],
        paymentType: "Naqd",
        paymentDetails: { cashGiven: 8000 },
        clientSaleId: "legacy_sale_1",
      },
    })
  );
  assert.equal(legacyRes.status, 200);
  const legacyData = await legacyRes.json();
  assert.equal(legacyData.sale.total, 8000);
  assert.equal(legacyData.sale.bonusCardId, undefined);
  console.log("[PASS] 8. Legacy sale without bonus card unchanged");

  // 4. 5% bonus calculation & 10 items in 1 receipt = 1 stamp (NOT 10 stamps!)
  const preview10 = await bonusPreviewPost(
    makeNextReq("/api/sales/bonus-preview", {
      method: "POST",
      token: cashierToken,
      body: { items: [{ productId: "p_somsa", qty: 10 }], bonusCardNumber: card.cardNumber, requestedBonus: 0 },
    })
  );
  const p10Data = await preview10.json();
  assert.equal(p10Data.preview.subtotal, 100000);
  assert.equal(p10Data.preview.bonusEarned, 5000);
  assert.equal(p10Data.preview.stampsAdded, 1); // 10 items in 1 receipt = 1 purchase!

  const sale1Res = await salesPost(
    makeNextReq("/api/sales", {
      method: "POST",
      token: cashierToken,
      body: {
        items: [{ productId: "p_somsa", qty: 10 }],
        bonusCardNumber: card.cardNumber,
        requestedBonus: 0,
        paymentType: "Naqd",
        paymentDetails: { cashGiven: 100000 },
        clientSaleId: "bonus_sale_1",
      },
    })
  );
  assert.equal(sale1Res.status, 200);
  let updatedCard = await DBStore.getBonusCardByNumber(card.cardNumber);
  assert.equal(updatedCard?.bonusBalance, 5000);
  assert.equal(updatedCard?.stampCount, 1);
  console.log("[PASS] 4. 5% bonus earn (5,000) & 10 items = 1 stamp verified");

  // 9. clientSaleId idempotency (replay must NOT double-award bonus)
  const replayRes = await salesPost(
    makeNextReq("/api/sales", {
      method: "POST",
      token: cashierToken,
      body: {
        items: [{ productId: "p_somsa", qty: 10 }],
        bonusCardNumber: card.cardNumber,
        requestedBonus: 0,
        paymentType: "Naqd",
        paymentDetails: { cashGiven: 100000 },
        clientSaleId: "bonus_sale_1",
      },
    })
  );
  assert.equal((await replayRes.json()).isIdempotentReplay, true);
  updatedCard = await DBStore.getBonusCardByNumber(card.cardNumber);
  assert.equal(updatedCard?.bonusBalance, 5000);
  assert.equal(updatedCard?.stampCount, 1);
  console.log("[PASS] 9. clientSaleId idempotency (no double bonus) verified");

  // 5 & 6. 50% bonus limit & exceeding balance rejection
  const over50Res = await salesPost(
    makeNextReq("/api/sales", {
      method: "POST",
      token: cashierToken,
      body: {
        items: [{ productId: "p_choy", qty: 1 }], // 4,000 -> max 50% = 2,000
        bonusCardNumber: card.cardNumber,
        requestedBonus: 3000,
        paymentType: "Naqd",
        paymentDetails: { cashGiven: 1000 },
      },
    })
  );
  assert.equal(over50Res.status, 400);

  const overBalanceRes = await salesPost(
    makeNextReq("/api/sales", {
      method: "POST",
      token: cashierToken,
      body: {
        items: [{ productId: "p_somsa", qty: 2 }], // 20,000 -> max 50% = 10,000, but balance is 5,000
        bonusCardNumber: card.cardNumber,
        requestedBonus: 6000,
        paymentType: "Naqd",
        paymentDetails: { cashGiven: 14000 },
      },
    })
  );
  assert.equal(overBalanceRes.status, 400);

  // Valid redeem: 2,000 on 4,000 choy -> totalPaid = 2,000 -> bonusEarned = 100 (5% of 2,000), choy is NOT eligible for stamps!
  const validRedeemRes = await salesPost(
    makeNextReq("/api/sales", {
      method: "POST",
      token: cashierToken,
      body: {
        items: [{ productId: "p_choy", qty: 1 }],
        bonusCardNumber: card.cardNumber,
        requestedBonus: 2000,
        paymentType: "Naqd",
        paymentDetails: { cashGiven: 2000 },
        clientSaleId: "bonus_redeem_1",
      },
    })
  );
  assert.equal(validRedeemRes.status, 200);
  updatedCard = await DBStore.getBonusCardByNumber(card.cardNumber);
  assert.equal(updatedCard?.bonusBalance, 3100); // 5000 - 2000 + 100
  assert.equal(updatedCard?.stampCount, 1); // choy did NOT add stamp
  console.log("[PASS] 5 & 6. 50% limit, over-balance rejection & non-bonus-on-bonus verified");

  // 12. Rollback check (insufficient cashGiven -> card balance & stamps unchanged)
  const badCashRes = await salesPost(
    makeNextReq("/api/sales", {
      method: "POST",
      token: cashierToken,
      body: {
        items: [{ productId: "p_somsa", qty: 1 }],
        bonusCardNumber: card.cardNumber,
        requestedBonus: 1000,
        paymentType: "Naqd",
        paymentDetails: { cashGiven: 100 }, // insufficient
        clientSaleId: "bad_cash_1",
      },
    })
  );
  assert.equal(badCashRes.status, 400);
  updatedCard = await DBStore.getBonusCardByNumber(card.cardNumber);
  assert.equal(updatedCard?.bonusBalance, 3100);
  assert.equal(updatedCard?.stampCount, 1);
  console.log("[PASS] 12. Failed sale rollback (card balance & stamps untouched) verified");

  // 7. 11th free somsa after 10 eligible purchases (currently stampCount = 1, do 9 more eligible purchases)
  for (let i = 2; i <= 10; i++) {
    const r = await salesPost(
      makeNextReq("/api/sales", {
        method: "POST",
        token: cashierToken,
        body: {
          items: [{ productId: "p_somsa", qty: 1 }],
          bonusCardNumber: card.cardNumber,
          requestedBonus: 0,
          paymentType: "Naqd",
          paymentDetails: { cashGiven: 10000 },
          clientSaleId: `stamp_sale_${i}`,
        },
      })
    );
    assert.equal(r.status, 200);
  }
  updatedCard = await DBStore.getBonusCardByNumber(card.cardNumber);
  assert.equal(updatedCard?.stampCount, 10);

  // 11th eligible purchase: 1 somsa -> FREE!
  const free11Res = await salesPost(
    makeNextReq("/api/sales", {
      method: "POST",
      token: cashierToken,
      body: {
        items: [{ productId: "p_somsa", qty: 1 }],
        bonusCardNumber: card.cardNumber,
        requestedBonus: 0,
        paymentType: "Naqd",
        paymentDetails: { cashGiven: 0 },
        clientSaleId: "stamp_sale_11",
      },
    })
  );
  assert.equal(free11Res.status, 200);
  const free11Data = await free11Res.json();
  assert.equal(free11Data.sale.freeItemCount, 1);
  assert.equal(free11Data.sale.freeItemDiscount, 10000);
  assert.equal(free11Data.sale.total, 0);
  updatedCard = await DBStore.getBonusCardByNumber(card.cardNumber);
  assert.equal(updatedCard?.stampCount, 0);
  console.log("[PASS] 7. 11th free somsa awarded & 10 stamps spent verified");

  // 10. Concurrent requests with same clientSaleId (must produce only 1 sale!)
  const [c1, c2] = await Promise.all([
    salesPost(makeNextReq("/api/sales", {
      method: "POST", token: cashierToken,
      body: { items: [{ productId: "p_somsa", qty: 1 }], bonusCardNumber: card.cardNumber, paymentType: "Naqd", paymentDetails: { cashGiven: 10000 }, clientSaleId: "conc_1" },
    })),
    salesPost(makeNextReq("/api/sales", {
      method: "POST", token: cashierToken,
      body: { items: [{ productId: "p_somsa", qty: 1 }], bonusCardNumber: card.cardNumber, paymentType: "Naqd", paymentDetails: { cashGiven: 10000 }, clientSaleId: "conc_1" },
    })),
  ]);
  assert.equal(c1.status, 200);
  assert.equal(c2.status, 200);
  const concSales = (await DBStore.getSales(undefined, { includeTest: true })).filter((s) => s.clientSaleId === "conc_1");
  assert.equal(concSales.length, 1);

  // Verify detail endpoint [id]
  const detailRes = await bonusCardDetailGet(makeNextReq(`/api/bonus-cards/${card._id}`, { token: cashierToken }), {
    params: Promise.resolve({ id: card._id }),
  });
  const detailData = await detailRes.json();
  assert.equal(detailData.success, true);
  assert.ok(detailData.sales.length >= 12);
  assert.ok(detailData.transactions.length >= 12);
  console.log("[PASS] 10. Concurrent idempotency & card detail history verified");

  cleanTestDir();
  console.log("=== ALL STAGE B TESTS PASSED ===");
}

run().catch((err) => {
  console.error("STAGE B TEST FAILED:", err);
  cleanTestDir();
  process.exit(1);
});
