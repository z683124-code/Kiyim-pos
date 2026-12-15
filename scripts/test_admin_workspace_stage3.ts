import fs from "fs";
import path from "path";
import crypto from "crypto";
import { NextRequest } from "next/server";

const TEST_DIR = path.resolve(process.cwd(), "scratch", "stage3_test");
fs.mkdirSync(TEST_DIR, { recursive: true });
for (const f of fs.readdirSync(TEST_DIR)) {
  try {
    fs.unlinkSync(path.join(TEST_DIR, f));
  } catch {}
}

process.env.KIYIM_POS_TEST_ENV = "true";
process.env.KIYIM_POS_DATA_DIR = "scratch/stage3_test";
process.env.POS_SQLITE_FILE = "pos_store.stage3_test.db";
process.env.POS_STORE_FILE = "pos_store.stage3_test.json";

import { DBStore } from "../src/lib/db";
import { createAccessToken, hashPassword, toSafeUser } from "../src/lib/auth";
import { middleware } from "../src/middleware";
import { GET as shiftsGet, POST as shiftsPost } from "../src/app/api/shifts/route";
import { GET as salesGet, POST as salesPost } from "../src/app/api/sales/route";
import { POST as receiptsPost } from "../src/app/api/goods-receipts/route";

function sha256(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex").toUpperCase();
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`[PASS] ${msg}`);
}

function authReq(url: string, token: string, method = "GET", body?: any): NextRequest {
  const req = new NextRequest(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      Cookie: `kiyim_pos_token=${token}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return req;
}

async function main() {
  const prodDb = path.join(process.cwd(), "data", "pos_store.db");
  const prodWal = path.join(process.cwd(), "data", "pos_store.db-wal");
  const prodJson = path.join(process.cwd(), "data", "pos_store.json");

  const hDbBefore = sha256(prodDb);
  const hWalBefore = sha256(prodWal);
  const hJsonBefore = sha256(prodJson);

  const now = new Date().toISOString();
  const pwHash = await hashPassword("TestPass123!");

  // Seed isolated test DB with Admin, Cashier (reg_1), Receiver, and 2 Registers
  const admUser = await DBStore.createUser({
    _id: "adm_s3",
    name: "Stage3 Admin",
    login: "adm_s3@test.uz",
    email: "adm_s3@test.uz",
    passwordHash: pwHash,
    role: "ADMIN",
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    refreshTokenHash: "test_refresh_hash_adm",
    adminUnlockedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  const kasUser = await DBStore.createUser({
    _id: "kas_s3",
    name: "Stage3 Kassir",
    login: "kas_s3@test.uz",
    email: "kas_s3@test.uz",
    passwordHash: pwHash,
    role: "KASSIR",
    registerId: "reg_1",
    registerName: "Asosiy kassa #1",
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    refreshTokenHash: "test_refresh_hash_kas",
    createdAt: now,
    updatedAt: now,
  });

  const recUser = await DBStore.createUser({
    _id: "rec_s3",
    name: "Stage3 Receiver",
    login: "rec_s3@test.uz",
    email: "rec_s3@test.uz",
    passwordHash: pwHash,
    role: "TOVAR_QABUL_QILUVCHI",
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    refreshTokenHash: "test_refresh_hash_rec",
    createdAt: now,
    updatedAt: now,
  });

  await DBStore.createProduct({
    _id: "prod_s3",
    name: "Stage3 Kurtka",
    sku: "S3-001",
    barcode: "478000999001",
    category: "Kurtka",
    size: "L",
    color: "Qora",
    cost: 100000,
    price: 200000,
    stock: 10,
    sold: 0,
    minStock: 2,
    createdAt: now,
    updatedAt: now,
  });

  const adminToken = createAccessToken(toSafeUser(admUser));
  const cashierToken = createAccessToken(toSafeUser(kasUser));
  const receiverToken = createAccessToken(toSafeUser(recUser));

  // 1. Middleware checks
  const mwAdminCashier = await middleware(authReq("http://localhost:3000/cashier", adminToken));
  assert(mwAdminCashier.status === 200, "Middleware: ADMIN /cashier ga kira oladi");

  const mwAdminReceiver = await middleware(authReq("http://localhost:3000/receiver", adminToken));
  assert(mwAdminReceiver.status === 200, "Middleware: ADMIN /receiver ga kira oladi");

  const mwAdminBack = await middleware(authReq("http://localhost:3000/admin", adminToken));
  assert(mwAdminBack.status === 200, "Middleware: ADMIN /admin ga qaytib kira oladi");

  const mwCashierAdmin = await middleware(authReq("http://localhost:3000/admin", cashierToken));
  assert(mwCashierAdmin.status === 307, "Middleware: KASSIR /admin ga kira olmaydi (307 redirect)");

  const mwRecAdmin = await middleware(authReq("http://localhost:3000/admin", receiverToken));
  assert(mwRecAdmin.status === 307, "Middleware: TOVAR_QABUL_QILUVCHI /admin ga kira olmaydi (307 redirect)");

  const mwRecCashier = await middleware(authReq("http://localhost:3000/cashier", receiverToken));
  assert(mwRecCashier.status === 307, "Middleware: TOVAR_QABUL_QILUVCHI /cashier ga kira olmaydi (307 redirect)");

  // 2. Invalid registerId rejection
  const badShiftRes = await shiftsPost(
    authReq("http://localhost:3000/api/shifts", adminToken, "POST", {
      initialCash: 0,
      registerId: "reg_invalid_999",
    })
  );
  const badShiftBody = await badShiftRes.json();
  assert(badShiftRes.status === 400, `Noto'g'ri registerId bilan smena ochish rad etildi (got ${badShiftRes.status}: ${JSON.stringify(badShiftBody)})`);

  const badSaleRes = await salesPost(
    authReq("http://localhost:3000/api/sales", adminToken, "POST", {
      items: [{ productId: "prod_s3", qty: 1 }],
      paymentType: "Naqd",
      paymentDetails: { cashGiven: 200000 },
      registerId: "reg_invalid_999",
    })
  );
  assert(badSaleRes.status === 400, "Noto'g'ri registerId bilan sotuv rad etildi (400)");

  // 3. KASSIR cross-register protection
  const kasCrossShift = await shiftsPost(
    authReq("http://localhost:3000/api/shifts", cashierToken, "POST", {
      initialCash: 0,
      registerId: "reg_2",
    })
  );
  assert(kasCrossShift.status === 403, "KASSIR boshqa kassada (reg_2) smena ocha olmaydi (403)");

  const kasCrossSale = await salesPost(
    authReq("http://localhost:3000/api/sales", cashierToken, "POST", {
      items: [{ productId: "prod_s3", qty: 1 }],
      paymentType: "Naqd",
      paymentDetails: { cashGiven: 200000 },
      registerId: "reg_2",
    })
  );
  assert(kasCrossSale.status === 403, "KASSIR boshqa kassada (reg_2) sotuv qila olmaydi (403)");

  const kasCrossRead = await salesGet(authReq("http://localhost:3000/api/sales?registerId=reg_2", cashierToken));
  assert(kasCrossRead.status === 403, "KASSIR boshqa kassa (reg_2) sotuvlarini ko'ra olmaydi (403)");

  // 4. ADMIN opens shift & creates sale on selected register reg_2
  const regs = await DBStore.getRegisters();
  const targetRegId = regs[1]?._id || regs[0]._id;

  const admShiftRes = await shiftsPost(
    authReq("http://localhost:3000/api/shifts", adminToken, "POST", {
      initialCash: 50000,
      registerId: targetRegId,
    })
  );
  const admShiftJson = await admShiftRes.json();
  assert(
    admShiftRes.status === 200 && admShiftJson.shift?.registerId === targetRegId,
    `ADMIN tanlangan kassa (${targetRegId}) uchun smena ochdi`
  );

  const admShiftGet = await shiftsGet(
    authReq(`http://localhost:3000/api/shifts?status=open&registerId=${targetRegId}`, adminToken)
  );
  const admShiftGetJson = await admShiftGet.json();
  assert(
    admShiftGet.status === 200 && admShiftGetJson.currentOpenShift?._id === admShiftJson.shift._id,
    `ADMIN tanlangan kassaning ochiq smenasini oldi (${targetRegId})`
  );

  const admSaleRes = await salesPost(
    authReq("http://localhost:3000/api/sales", adminToken, "POST", {
      items: [{ productId: "prod_s3", qty: 1 }],
      paymentType: "Naqd",
      paymentDetails: { cashGiven: 200000 },
      registerId: targetRegId,
    })
  );
  const admSaleJson = await admSaleRes.json();
  assert(
    admSaleRes.status === 200 && admSaleJson.sale?.registerId === targetRegId,
    `ADMIN tanlangan kassa (${targetRegId}) da sotuv amalga oshirdi`
  );

  // 5. ADMIN warehouse goods receipt
  const admRecRes = await receiptsPost(
    authReq("http://localhost:3000/api/goods-receipts", adminToken, "POST", {
      supplier: "Test Supplier",
      invoiceNumber: "INV-S3-01",
      items: [{ name: "Stage3 Kurtka", sku: "S3-001", barcode: "478000999001", size: "L", color: "Qora", qty: 2, costPrice: 100000 }],
    })
  );
  assert(admRecRes.status === 200, "ADMIN omborga tovar kirimi qila oladi");

  // 6. UI checks for return-to-admin & auto-lock preservation
  const adminLayout = fs.readFileSync(path.join(process.cwd(), "src/app/admin/layout.tsx"), "utf8");
  const cashierLayout = fs.readFileSync(path.join(process.cwd(), "src/app/cashier/layout.tsx"), "utf8");
  const receiverLayout = fs.readFileSync(path.join(process.cwd(), "src/app/receiver/layout.tsx"), "utf8");
  assert(adminLayout.includes("INACTIVITY_LIMIT_SECONDS = 30"), "Admin 30 soniyalik auto-lock saqlangan");
  assert(
    cashierLayout.includes("Admin panelga qaytish") || cashierLayout.includes("admin.switch.backToAdmin"),
    "Kassada Admin panelga qaytish tugmasi mavjud"
  );
  assert(
    receiverLayout.includes("Admin panelga qaytish") || receiverLayout.includes("admin.switch.backToAdmin"),
    "Omborda Admin panelga qaytish tugmasi mavjud"
  );

  // 7. Production DB immutability
  assert(sha256(prodDb) === hDbBefore, `data/pos_store.db SHA-256 o'zgarmadi: ${hDbBefore}`);
  assert(sha256(prodWal) === hWalBefore, `data/pos_store.db-wal SHA-256 o'zgarmadi: ${hWalBefore}`);
  assert(sha256(prodJson) === hJsonBefore, `data/pos_store.json SHA-256 o'zgarmadi: ${hJsonBefore}`);

  console.log("\nSTAGE 3 ADMIN WORKSPACE ACCESS BARCHA TESTLARI MUVAFFAQIYATLI O'TDI!");
}

main().catch((err) => {
  console.error("XATO:", err);
  process.exit(1);
});
