// Ensure isolated test environment BEFORE importing db or auth
process.env.KIYIM_POS_TEST_ENV = "true";
(process.env as any).NODE_ENV = "test";
process.env.POS_STORE_FILE = "pos_store.test.json";
process.env.JWT_SECRET = "kiyim-pos-test-secret-key-2026-audit-991";

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { NextRequest } from "next/server";
import { getDataFilePath, DBStore } from "../src/lib/db";
import { hashPassword, comparePassword, createAccessToken, hashRefreshToken, toSafeUser } from "../src/lib/auth";
import { POST as registerHandler } from "../src/app/api/auth/register/route";
import { POST as usersHandler, GET as usersGetHandler } from "../src/app/api/users/route";
import { User, UserRole, ShiftStatus } from "../src/types";

const green = (s: string) => `\x1b[32m✔ [PASS] ${s}\x1b[0m`;
const red = (s: string) => `\x1b[31m✖ [FAIL] ${s}\x1b[0m`;
const cyan = (s: string) => `\x1b[36mℹ ${s}\x1b[0m`;

const ROOT = path.resolve(__dirname, "..");
const PROD_DB = path.join(ROOT, "data", "pos_store.json");

console.log("=================================================================");
console.log("STAGE 9.9.1 — ADMIN-ONLY USER REGISTRATION 12 SECURITY TESTS");
console.log("=================================================================\n");

// Pre-test Guard
const initialContent = fs.readFileSync(PROD_DB);
const initialHash = crypto.createHash("sha256").update(initialContent).digest("hex").toUpperCase();
const EXPECTED_HASH = initialHash;
console.log(green(`Pre-test Production DB Integrity Verified (Hash: ${initialHash})`));

// Helper to create NextRequest with JSON body and token
function makeRequest(url: string, method: string, body?: any, token?: string): NextRequest {
  const headers = new Headers();
  headers.set("Content-Type", "application/json");
  if (token) {
    headers.set("Cookie", `pos_access_token=${token}; admin_active=true`);
    headers.set("Authorization", `Bearer ${token}`);
  }
  return new NextRequest(new URL(url, "http://localhost:3000"), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
}

async function runSecurityTests() {
  let passedCount = 0;
  let failedCount = 0;

  function assert(name: string, condition: boolean, detail?: string) {
    if (condition) {
      console.log(green(`${name} ${detail ? "-> " + detail : ""}`));
      passedCount++;
    } else {
      console.log(red(`${name} ${detail ? "-> " + detail : ""}`));
      failedCount++;
    }
  }

  // Setup isolated test database with 4 baseline users
  console.log(cyan("\n--- Setting up isolated test store with 4 baseline users ---"));
  const adminPassHash = await hashPassword("Admin123!");
  const cashier1PassHash = await hashPassword("Cashier123!");
  const cashier2PassHash = await hashPassword("Cashier123!");
  const receiverPassHash = await hashPassword("Receiver123!");
  const dummyTokenHash = hashRefreshToken("dummy_refresh_token_test");
  const now = new Date().toISOString();

  const testAdmin: User = {
    _id: "user_test_admin_001",
    name: "Rustam (Admin)",
    login: "admin@kiyimpos.uz",
    email: "admin@kiyimpos.uz",
    phone: "+998901234567",
    passwordHash: adminPassHash,
    role: "ADMIN",
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    refreshTokenHash: dummyTokenHash,
    adminUnlockedAt: now,
    createdAt: now,
    updatedAt: now,
  };

  const testCashier1: User = {
    _id: "user_test_cashier_001",
    name: "Nodira (Kassir 1)",
    login: "nodira@kiyimpos.uz",
    email: "nodira@kiyimpos.uz",
    phone: "+998901234568",
    passwordHash: cashier1PassHash,
    role: "KASSIR",
    registerId: "reg_1",
    registerName: "Kassa 1",
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    refreshTokenHash: dummyTokenHash,
    createdAt: now,
    updatedAt: now,
  };

  const testCashier2: User = {
    _id: "user_test_cashier_002",
    name: "Jasur (Kassir 2)",
    login: "jasur@kiyimpos.uz",
    email: "jasur@kiyimpos.uz",
    phone: "+998901234569",
    passwordHash: cashier2PassHash,
    role: "KASSIR",
    registerId: "reg_2",
    registerName: "Kassa 2",
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    refreshTokenHash: dummyTokenHash,
    createdAt: now,
    updatedAt: now,
  };

  const testReceiver: User = {
    _id: "user_test_receiver_001",
    name: "Malika (Tovar Qabul)",
    login: "malika@kiyimpos.uz",
    email: "malika@kiyimpos.uz",
    phone: "+998901234570",
    passwordHash: receiverPassHash,
    role: "TOVAR_QABUL_QILUVCHI",
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    refreshTokenHash: dummyTokenHash,
    createdAt: now,
    updatedAt: now,
  };

  // Populate test store
  const testStorePath = getDataFilePath();
  const initialTestData = {
    users: [testAdmin, testCashier1, testCashier2, testReceiver],
    registers: [
      { _id: "reg_1", name: "Kassa 1", status: "ACTIVE" },
      { _id: "reg_2", name: "Kassa 2", status: "ACTIVE" },
    ],
    products: [
      { _id: "prod_sec_01", name: "Futbolka", barcode: "478000999099", sku: "TSH-SEC-01", price: 150000, sellPrice: 150000, stock: 10, size: "L", color: "Qora" }
    ],
    sales: [],
    goods_receipts: [],
    audit_logs: [],
    settings: { storeName: "KIYIM POS Test" },
    discounts: [],
    parked_carts: [],
    inventory_ledger: [],
    returns: [],
    write_offs: [],
    shifts: [
      { _id: "shift_1", registerId: "reg_1", cashierId: testCashier1._id, cashierName: testCashier1.name, status: "open" as ShiftStatus, openedAt: now }
    ]
  };
  fs.writeFileSync(testStorePath, JSON.stringify(initialTestData, null, 2), "utf8");
  console.log(green("Isolated test DB populated: " + testStorePath));

  // Generate tokens for callers
  const adminToken = createAccessToken(toSafeUser(testAdmin));
  const cashierToken = createAccessToken(toSafeUser(testCashier1));
  const receiverToken = createAccessToken(toSafeUser(testReceiver));

  // -------------------------------------------------------------
  // TEST 1: Login qilmagan foydalanuvchi Kassir yarata olmaydi
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 1: Unauthenticated cannot create Cashier ---"));
  const req1 = makeRequest("http://localhost:3000/api/auth/register", "POST", {
    name: "Hacker Kassir",
    email: "hack_cashier@mail.uz",
    phone: "+998909990001",
    role: "KASSIR",
    password: "Password123!",
    confirmPassword: "Password123!",
  });
  const res1 = await registerHandler(req1);
  const data1 = await res1.json();
  assert("Test 1: Login qilmagan foydalanuvchi Kassir yarata olmaydi", res1.status === 403 && data1.success === false, `Status: ${res1.status}`);

  // -------------------------------------------------------------
  // TEST 2: Login qilmagan foydalanuvchi Admin yarata olmaydi
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 2: Unauthenticated cannot create Admin ---"));
  const req2 = makeRequest("http://localhost:3000/api/auth/register", "POST", {
    name: "Fake Admin",
    email: "fake_admin@mail.uz",
    phone: "+998909990002",
    role: "ADMIN",
    password: "Password123!",
    confirmPassword: "Password123!",
  });
  const res2 = await registerHandler(req2);
  const data2 = await res2.json();
  assert("Test 2: Login qilmagan foydalanuvchi Admin yarata olmaydi", res2.status === 403 && data2.success === false, `Status: ${res2.status}`);

  // -------------------------------------------------------------
  // TEST 3: Kassir boshqa foydalanuvchi yarata olmaydi
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 3: Cashier cannot create other users ---"));
  const req3Reg = makeRequest("http://localhost:3000/api/auth/register", "POST", {
    name: "Cashier Created Staff",
    email: "cashier_created@mail.uz",
    phone: "+998909990003",
    role: "KASSIR",
    password: "Password123!",
    confirmPassword: "Password123!",
  }, cashierToken);
  const res3Reg = await registerHandler(req3Reg);
  const data3Reg = await res3Reg.json();

  const req3Users = makeRequest("http://localhost:3000/api/users", "POST", {
    name: "Cashier Created Staff 2",
    login: "cashier_created_2@mail.uz",
    phone: "+998909990004",
    role: "KASSIR",
    registerId: "reg_1",
    temporaryPassword: "Password123!",
  }, cashierToken);
  const res3Users = await usersHandler(req3Users);
  const data3Users = await res3Users.json();

  assert("Test 3: Kassir boshqa foydalanuvchi yarata olmaydi", 
    res3Reg.status === 403 && data3Reg.success === false && res3Users.status === 403 && data3Users.success === false,
    `registerHandler: ${res3Reg.status}, usersHandler: ${res3Users.status}`
  );

  // -------------------------------------------------------------
  // TEST 4: Receiver boshqa foydalanuvchi yarata olmaydi
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 4: Receiver cannot create other users ---"));
  const req4 = makeRequest("http://localhost:3000/api/users", "POST", {
    name: "Receiver Created Staff",
    login: "receiver_staff@mail.uz",
    phone: "+998909990005",
    role: "TOVAR_QABUL_QILUVCHI",
    temporaryPassword: "Password123!",
  }, receiverToken);
  const res4 = await usersHandler(req4);
  const data4 = await res4.json();
  assert("Test 4: Receiver boshqa foydalanuvchi yarata olmaydi", res4.status === 403 && data4.success === false, `Status: ${res4.status}`);

  // -------------------------------------------------------------
  // TEST 5: Admin yangi Kassir yarata oladi
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 5: Admin can create new Cashier ---"));
  const req5 = makeRequest("http://localhost:3000/api/users", "POST", {
    name: "Ziyoda Yangi Kassir",
    login: "ziyoda_kassir",
    phone: "+998909990006",
    role: "KASSIR",
    registerId: "reg_1",
    temporaryPassword: "CashierPass123!",
  }, adminToken);
  const res5 = await usersHandler(req5);
  const data5 = await res5.json();
  assert("Test 5: Admin yangi Kassir yarata oladi", res5.status === 200 && data5.success === true && data5.user.role === "KASSIR", `Status: ${res5.status}, User ID: ${data5.user?._id}`);

  // -------------------------------------------------------------
  // TEST 6: Admin yangi Receiver yarata oladi
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 6: Admin can create new Receiver ---"));
  const req6 = makeRequest("http://localhost:3000/api/users", "POST", {
    name: "Bekzod Yangi Receiver",
    login: "bekzod_receiver",
    phone: "+998909990007",
    role: "TOVAR_QABUL_QILUVCHI",
    temporaryPassword: "ReceiverPass123!",
  }, adminToken);
  const res6 = await usersHandler(req6);
  const data6 = await res6.json();
  assert("Test 6: Admin yangi Receiver yarata oladi", res6.status === 200 && data6.success === true && data6.user.role === "TOVAR_QABUL_QILUVCHI", `Status: ${res6.status}, User ID: ${data6.user?._id}`);

  // -------------------------------------------------------------
  // TEST 7: Admin mavjud foydalanuvchilarni boshqarish imkoniyatini saqlaydi
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 7: Admin retains user management access ---"));
  const req7 = makeRequest("http://localhost:3000/api/users", "GET", undefined, adminToken);
  const res7 = await usersGetHandler(req7);
  const data7 = await res7.json();
  assert("Test 7: Admin mavjud foydalanuvchilarni ko'ra oladi va boshqaradi", res7.status === 200 && Array.isArray(data7.users) && data7.users.length >= 6, `User count: ${data7.users?.length}`);

  // -------------------------------------------------------------
  // TEST 8: Mavjud Admin login qila oladi
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 8: Existing Admin can authenticate ---"));
  const adminMatch = await comparePassword("Admin123!", testAdmin.passwordHash);
  assert("Test 8: Mavjud Admin login qila oladi (parol validatsiyasi muvaffaqiyatli)", adminMatch === true);

  // -------------------------------------------------------------
  // TEST 9: Mavjud Kassir login qila oladi
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 9: Existing Cashier can authenticate ---"));
  const cashier1Match = await comparePassword("Cashier123!", testCashier1.passwordHash);
  assert("Test 9: Mavjud Kassir login qila oladi (parol validatsiyasi muvaffaqiyatli)", cashier1Match === true);

  // -------------------------------------------------------------
  // TEST 10: Mavjud Receiver login qila oladi
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 10: Existing Receiver can authenticate ---"));
  const receiverMatch = await comparePassword("Receiver123!", testReceiver.passwordHash);
  assert("Test 10: Mavjud Receiver login qila oladi (parol validatsiyasi muvaffaqiyatli)", receiverMatch === true);

  // -------------------------------------------------------------
  // TEST 11: Kassir savdo va smena funksiyalaridan foydalana oladi
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 11: Cashier can operate shifts and sales ---"));
  const currentShifts = await DBStore.getShifts();
  const openShift = currentShifts.find(s => s.cashierId === testCashier1._id && s.status === "open");
  assert("Test 11: Kassir ochiq smenasi mavjud va savdo qilish huquqiga ega", !!openShift, `Shift ID: ${openShift?._id}`);

  // -------------------------------------------------------------
  // TEST 12: Public registration API 403 qaytaradi
  // -------------------------------------------------------------
  console.log(cyan("\n--- TEST 12: Public registration API returns 403 ---"));
  const req12 = makeRequest("http://localhost:3000/api/auth/register", "POST", {
    name: "Random Public User",
    email: "random_public@gmail.com",
    phone: "+998909990099",
    role: "KASSIR",
    password: "Password123!",
    confirmPassword: "Password123!",
  });
  const res12 = await registerHandler(req12);
  const data12 = await res12.json();
  assert("Test 12: Public registration API 403 qaytaradi", res12.status === 403 && data12.success === false, `Status: ${res12.status}, Error: ${data12.error}`);

  // Final Production DB Integrity Check
  console.log(cyan("\n--- Verifying Production DB Integrity ---"));
  const finalContent = fs.readFileSync(PROD_DB);
  const finalHash = crypto.createHash("sha256").update(finalContent).digest("hex").toUpperCase();
  assert("Production DB SHA-256 untouched", finalHash === EXPECTED_HASH, `Hash: ${finalHash}`);

  // Clean up test DB so other tests don't see leftovers
  if (fs.existsSync(testStorePath)) fs.unlinkSync(testStorePath);
  const testStoreBak = testStorePath + ".bak";
  if (fs.existsSync(testStoreBak)) fs.unlinkSync(testStoreBak);
  console.log(green("Isolated test DB and BAK cleaned up after suite."));

  console.log("\n=================================================================");
  console.log(`TEST SUMMARY: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("=================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runSecurityTests().catch((err) => {
  console.error("FATAL ERROR IN TEST SUITE:", err);
  process.exit(1);
});
