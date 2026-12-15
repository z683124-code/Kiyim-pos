import fs from "fs";
import path from "path";
import crypto from "crypto";
import { NextRequest } from "next/server";

process.env.KIYIM_POS_DEMO_MODE = "true";

import { getSqliteDatabase, getSqliteFilePath, exportSqliteToJson } from "../src/lib/sqlite-store";
import { DBStore } from "../src/lib/db";
import { POST as registerPost } from "../src/app/api/auth/register/route";

function sha256(filePath: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex").toUpperCase();
}

function assert(cond: boolean, msg: string) {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${msg}`);
  }
  console.log(`[PASS] ${msg}`);
}

async function main() {
  const prodDb = path.join(process.cwd(), "data", "pos_store.db");
  const prodJson = path.join(process.cwd(), "data", "pos_store.json");

  const baseDbHash = sha256(prodDb);
  const baseJsonHash = sha256(prodJson);

  // 1. Initialize pristine presentation demo DB
  const demoDbPath = getSqliteFilePath();
  assert(
    demoDbPath.endsWith(path.join("scratch", "presentation_demo", "pos_store.demo.db")),
    `Demo baza manzili to'g'ri tanlandi: ${demoDbPath}`
  );
  assert(!demoDbPath.includes(`${path.sep}data${path.sep}`), "Production data/ papkasi bilan aloqasi yo'q");

  const db = getSqliteDatabase();
  const store = exportSqliteToJson(db);

  const totalStock = store.products.reduce(
    (sum, p) => sum + (Number(p.stock) || 0),
    0
  );

  assert(store.sales.length === 0, "Boshlang'ich sotuvlar: 0");
  assert(store.users.length === 0, "Boshlang'ich kassirlar/foydalanuvchilar: 0");
  assert(store.products.length === 0, "Boshlang'ich mahsulotlar: 0");
  assert(totalStock === 0, "Boshlang'ich ombor qoldig'i: 0");
  assert(store.returns.length === 0, "Boshlang'ich qaytarishlar: 0");
  assert(store.write_offs.length === 0, "Boshlang'ich hisobdan chiqarishlar: 0");
  assert(store.shifts.length === 0, "Boshlang'ich smenalar: 0");
  assert(store.discounts.length === 0, "Boshlang'ich chegirmalar: 0");
  assert(store.inventory_ledger.length === 0, "Boshlang'ich kassa/ombor operatsiyalari: 0");
  assert(
    store.audit_logs.length === 1 && store.audit_logs[0].action === "STORE_INITIALIZED",
    "Audit log: faqat tizim boshlang'ich yozuvi (STORE_INITIALIZED)"
  );

  // 2. Test Admin registration + Cashier/Product/Sale flow on isolated temporary copy
  const tempDbName = "pos_store.demo_flow_test.db";
  const tempDbPath = path.join(path.dirname(demoDbPath), tempDbName);
  for (const suffix of ["", "-wal", "-shm"]) {
    if (fs.existsSync(tempDbPath + suffix)) fs.unlinkSync(tempDbPath + suffix);
  }
  process.env.POS_SQLITE_FILE = tempDbName;

  // Register first Admin via /api/auth/register
  const adminReq = new NextRequest("http://localhost:3005/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Demo Admin",
      email: "admin@demo.uz",
      phone: "+998901234567",
      role: "ADMIN",
      password: "DemoPassword123!",
      confirmPassword: "DemoPassword123!",
    }),
  });
  const adminRes = await registerPost(adminReq);
  const adminJson = await adminRes.json();
  assert(adminRes.status === 200 && adminJson.success === true, "Birinchi Admin muvaffaqiyatli ro'yxatdan o'tdi");
  assert(adminJson.user?.role === "ADMIN", "Birinchi foydalanuvchi roli ADMIN");

  const storedAdmin = await DBStore.getUserByEmail("admin@demo.uz");
  assert(
    Boolean(storedAdmin && storedAdmin.passwordHash && storedAdmin.passwordHash !== "DemoPassword123!"),
    "Admin paroli xavfsiz bcrypt hash bilan saqlandi"
  );

  // Second unauthenticated user trying to register as ADMIN must be blocked (403)
  const secondReq = new NextRequest("http://localhost:3005/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Begona User",
      email: "user2@demo.uz",
      phone: "+998909998877",
      role: "ADMIN",
      password: "UserPassword123!",
      confirmPassword: "UserPassword123!",
    }),
  });
  const secondRes = await registerPost(secondReq);
  assert(secondRes.status === 403, "Birinchi admindan so'ng oddiy foydalanuvchi admin bo'lib ro'yxatdan o'ta olmaydi (403)");

  // Create Cashier, Product, Shift, and Sale in isolated temp demo DB
  const now = new Date().toISOString();
  await DBStore.createUser({
    _id: "cashier_demo_1",
    name: "Demo Kassir",
    login: "kassir@demo.uz",
    email: "kassir@demo.uz",
    phone: "+998901112233",
    passwordHash: storedAdmin!.passwordHash,
    role: "KASSIR",
    registerId: "reg_1",
    registerName: "Asosiy kassa #1",
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    createdAt: now,
    updatedAt: now,
  });

  const prod = await DBStore.createProduct({
    _id: "prod_demo_1",
    name: "Demo Ko'ylak",
    sku: "DEMO-001",
    barcode: "200000000001",
    category: "Ko'ylak",
    size: "L",
    color: "Qora",
    cost: 80000,
    price: 150000,
    stock: 10,
    sold: 0,
    minStock: 2,
    createdAt: now,
    updatedAt: now,
  });

  const shift = await DBStore.createShift({
    _id: "shift_demo_1",
    shiftNumber: "SM-DEMO-1",
    registerId: "reg_1",
    registerName: "Asosiy kassa #1",
    cashierId: "cashier_demo_1",
    cashierName: "Demo Kassir",
    status: "open",
    initialCash: 0,
    openedAt: now,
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
    expectedCash: 0,
    createdAt: now,
  });

  await DBStore.createSale({
    _id: "sale_demo_1",
    receiptNumber: "CHK-DEMO-1",
    registerId: "reg_1",
    registerName: "Asosiy kassa #1",
    cashierId: "cashier_demo_1",
    cashierName: "Demo Kassir",
    shiftId: shift._id,
    items: [
      {
        productId: prod._id,
        name: prod.name,
        sku: prod.sku,
        barcode: prod.barcode,
        size: prod.size,
        color: prod.color,
        price: prod.price,
        qty: 1,
        total: prod.price,
      },
    ],
    subtotal: 150000,
    discount: 0,
    total: 150000,
    paymentType: "Naqd",
    createdAt: now,
  });

  const flowUsers = await DBStore.getUsers();
  const flowProducts = await DBStore.getProducts();
  const flowSales = await DBStore.getSales();
  assert(flowUsers.length === 2, "Demo oqimi: Admin + Kassir yaratildi (2 ta)");
  assert(flowProducts.length === 1, "Demo oqimi: Mahsulot qo'shildi (1 ta)");
  assert(flowSales.length === 1, "Demo oqimi: Sotuv amalga oshirildi (1 ta)");

  // Clean up temporary flow test DB files (try/catch for Windows open handle)
  delete process.env.POS_SQLITE_FILE;
  try {
    getSqliteDatabase().close();
  } catch {}
  for (const suffix of ["", "-wal", "-shm"]) {
    try {
      if (fs.existsSync(tempDbPath + suffix)) fs.unlinkSync(tempDbPath + suffix);
    } catch {}
  }

  // 3. Final Production DB immutability verification
  const endDbHash = sha256(prodDb);
  const endJsonHash = sha256(prodJson);
  assert(baseDbHash === endDbHash, `data/pos_store.db SHA-256 o'zgarmadi: ${endDbHash}`);
  assert(baseJsonHash === endJsonHash, `data/pos_store.json SHA-256 o'zgarmadi: ${endJsonHash}`);

  console.log("\nBARCHA PRESENTATION DEMO TEKSHIRUVLARI MUVAFFAQIYATLI O'TDI!");
}

main().catch((err) => {
  console.error("XATO:", err);
  process.exit(1);
});
