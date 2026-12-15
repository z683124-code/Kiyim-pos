/**
 * KIYIM POS — ADMIN CASHIER REGISTRATION FIX TEST SUITE
 *
 * Verifies:
 * 1. Admin creates Cashier with real email, phone, permanent password & confirmation
 * 2. Permanent password properly bcrypt-hashed, mustChangePassword: false
 * 3. Cashier login with email and permanent password succeeds
 * 4. Email case-insensitivity and whitespace trimming
 * 5. Wrong password rejected (401)
 * 6. Duplicate email rejected (400)
 * 7. Password mismatch rejected (400)
 * 8. Invalid email format rejected (400)
 * 9. Non-admin access rejected (403)
 * 10. Existing Admin login remains functional
 * 11. Passwords never leaked to logs, audit, or response
 * 12. Production DB byte-for-byte immutability
 */

// Ensure isolated test environment BEFORE importing db or auth
process.env.KIYIM_POS_TEST_ENV = "true";
(process.env as any).NODE_ENV = "test";
process.env.POS_STORE_FILE = "pos_store.test.json";
process.env.JWT_SECRET = "kiyim-pos-test-secret-key-2026-cashier-reg-fix";

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { NextRequest } from "next/server";
import { getDataFilePath, DBStore } from "../src/lib/db";
import { hashPassword, comparePassword, createAccessToken, hashRefreshToken, toSafeUser } from "../src/lib/auth";
import { POST as registerHandler } from "../src/app/api/auth/register/route";
import { POST as usersHandler, GET as usersGetHandler } from "../src/app/api/users/route";
import { POST as loginHandler } from "../src/app/api/auth/login/route";
import { User, ShiftStatus } from "../src/types";

const green = (s: string) => `\x1b[32m✔ [PASS] ${s}\x1b[0m`;
const red = (s: string) => `\x1b[31m✖ [FAIL] ${s}\x1b[0m`;
const cyan = (s: string) => `\x1b[36mℹ ${s}\x1b[0m`;

const ROOT = path.resolve(__dirname, "..");
const PROD_DB = path.join(ROOT, "data", "pos_store.json");

function getHash(filePath: string): string {
  const content = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(content).digest("hex").toUpperCase();
}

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

async function runTests() {
  console.log("=================================================================");
  console.log("KIYIM POS — ADMIN CASHIER REGISTRATION FIX TEST SUITE");
  console.log("=================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(title: string, condition: boolean, detail?: string) {
    if (condition) {
      console.log(green(`${title} ${detail ? "-> " + detail : ""}`));
      passed++;
    } else {
      console.error(red(`${title} ${detail ? "-> " + detail : ""}`));
      failed++;
    }
  }

  // 1. Production DB baseline check
  const initialHash = getHash(PROD_DB);
  const initialSize = fs.statSync(PROD_DB).size;
  console.log(cyan(`Baseline Production DB Hash: ${initialHash} (${initialSize} bytes)`));
  assert("Production DB daxlsiz va mavjud", initialSize > 0 && initialHash.length === 64);

  // Setup isolated test database with baseline users
  console.log(cyan("\n--- Setting up isolated test store ---"));
  const now = new Date().toISOString();
  const adminPassHash = await hashPassword("AdminPass123!");
  const dummyTokenHash = hashRefreshToken("dummy_refresh_token_test");

  const testAdmin: User = {
    _id: "user_test_admin_001",
    name: "Do'kon Egasi (Admin)",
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

  const testStorePath = getDataFilePath();
  const initialTestData = {
    users: [testAdmin],
    registers: [
      { _id: "reg_1", name: "Kassa 1", code: "K1", status: "ACTIVE" },
      { _id: "reg_2", name: "Kassa 2", code: "K2", status: "ACTIVE" },
    ],
    products: [],
    sales: [],
    goods_receipts: [],
    audit_logs: [],
    settings: { storeName: "KIYIM POS Test Store" },
    discounts: [],
    parked_carts: [],
    inventory_ledger: [],
    returns: [],
    write_offs: [],
    shifts: [],
  };

  fs.writeFileSync(testStorePath, JSON.stringify(initialTestData, null, 2), "utf8");
  console.log(green("Isolated test DB populated: " + testStorePath));

  const adminToken = createAccessToken(toSafeUser(testAdmin));

  // TEST 1: Admin creates new Cashier with real email and permanent password
  console.log(cyan("\n--- TEST 1: Admin creates Cashier with real email & permanent password ---"));
  const cashierEmail = "nodira.kassir@kiyimpos.uz";
  const cashierPermanentPass = "NodiraSecurePass2026!";
  const req1 = makeRequest("http://localhost:3000/api/users", "POST", {
    name: "Nodira Karimova",
    email: cashierEmail,
    phone: "+998901112233",
    role: "KASSIR",
    registerId: "reg_1",
    password: cashierPermanentPass,
    confirmPassword: cashierPermanentPass,
  }, adminToken);

  const res1 = await usersHandler(req1);
  const data1 = await res1.json();
  assert(
    "Test 1: Admin yangi Kassirni haqiqiy email va parol bilan muvaffaqiyatli yaratdi",
    res1.status === 200 && data1.success === true && data1.user.role === "KASSIR",
    `Status: ${res1.status}, ID: ${data1.user?._id}`
  );

  // Check user state in DB
  const createdUser = await DBStore.getUserByEmail(cashierEmail);
  assert(
    "Test 1.1: Yaratilgan kassir doimiy paroli saqlandi (mustChangePassword: false)",
    createdUser !== null && createdUser.mustChangePassword === false
  );
  assert(
    "Test 1.2: Parol ochiq matnda saqlanmadi va xavfsiz bcrypt hash qilindi",
    createdUser !== null &&
    createdUser.passwordHash !== cashierPermanentPass &&
    createdUser.passwordHash.startsWith("$2")
  );
  assert(
    "Test 1.3: API javobida va foydalanuvchi obyektida ochiq parol yoki hash yo'q",
    data1.user.passwordHash === undefined && data1.user.password === undefined
  );
  assert(
    "Test 1.4: Yangi yaratilgan xodim email OTP tasdig'idan o'tmaguncha isEmailVerified: false",
    createdUser !== null && createdUser.isEmailVerified === false
  );

  // TEST 2: Cashier logs in with email and permanent password
  console.log(cyan("\n--- TEST 2: Cashier logs in with email & permanent password ---"));
  const req2 = makeRequest("http://localhost:3000/api/auth/login", "POST", {
    login: cashierEmail,
    password: cashierPermanentPass,
  });
  const res2 = await loginHandler(req2);
  const data2 = await res2.json();
  assert(
    "Test 2: Yangi kassir email va doimiy parol bilan tizimga muvaffaqiyatli kirdi",
    res2.status === 200 && data2.success === true && data2.redirectTo === "/cashier",
    `Status: ${res2.status}, Redirect: ${data2.redirectTo}`
  );
  assert(
    "Test 2.1: Login javobida mustChangePassword: false qaytarildi",
    data2.mustChangePassword === false
  );

  // TEST 3: Case-insensitive email and whitespace trimming on login
  console.log(cyan("\n--- TEST 3: Case-insensitive email & whitespace trimming ---"));
  const mixedEmailLogin = `   ${cashierEmail.toUpperCase()}   `;
  const req3 = makeRequest("http://localhost:3000/api/auth/login", "POST", {
    login: mixedEmailLogin,
    password: cashierPermanentPass,
  });
  const res3 = await loginHandler(req3);
  const data3 = await res3.json();
  assert(
    "Test 3: Katta harflar va bo'shliqlar (whitespace) bilan kiritilgan email orqali ham login muvaffaqiyatli",
    res3.status === 200 && data3.success === true
  );

  // TEST 4: Wrong password rejected
  console.log(cyan("\n--- TEST 4: Wrong password rejection ---"));
  const req4 = makeRequest("http://localhost:3000/api/auth/login", "POST", {
    login: cashierEmail,
    password: "WrongPassword999!",
  });
  const res4 = await loginHandler(req4);
  const data4 = await res4.json();
  assert(
    "Test 4: Noto'g'ri parol bilan kirish urinishi 401 bilan rad etildi",
    res4.status === 401 && data4.success === false,
    `Status: ${res4.status}, Error: ${data4.error}`
  );

  // TEST 5: Duplicate email rejected
  console.log(cyan("\n--- TEST 5: Duplicate email rejection ---"));
  const req5 = makeRequest("http://localhost:3000/api/users", "POST", {
    name: "Ikkinchi Kassir",
    email: cashierEmail.toUpperCase(), // duplicate case-insensitive
    phone: "+998909998877",
    role: "KASSIR",
    registerId: "reg_2",
    password: "NewPassword123!",
    confirmPassword: "NewPassword123!",
  }, adminToken);
  const res5 = await usersHandler(req5);
  const data5 = await res5.json();
  assert(
    "Test 5: Mavjud email bilan ikkinchi hisob yaratish rad etildi (400)",
    res5.status === 400 && data5.success === false,
    `Status: ${res5.status}, Error: ${data5.error}`
  );

  // TEST 6: Password confirmation mismatch rejected
  console.log(cyan("\n--- TEST 6: Password confirmation mismatch ---"));
  const req6 = makeRequest("http://localhost:3000/api/users", "POST", {
    name: "Mismatch Kassir",
    email: "mismatch@kiyimpos.uz",
    phone: "+998905554433",
    role: "KASSIR",
    registerId: "reg_1",
    password: "Password123!",
    confirmPassword: "DifferentPassword456!",
  }, adminToken);
  const res6 = await usersHandler(req6);
  const data6 = await res6.json();
  assert(
    "Test 6: Parol tasdig'i mos kelmaganda yaratish rad etildi (400)",
    res6.status === 400 && data6.success === false,
    `Status: ${res6.status}, Error: ${data6.error}`
  );

  // TEST 7: Invalid email format rejected
  console.log(cyan("\n--- TEST 7: Invalid email format rejection ---"));
  const req7 = makeRequest("http://localhost:3000/api/users", "POST", {
    name: "Invalid Email Kassir",
    email: "notanemailaddress",
    phone: "+998905554433",
    role: "KASSIR",
    registerId: "reg_1",
    password: "Password123!",
    confirmPassword: "Password123!",
  }, adminToken);
  const res7 = await usersHandler(req7);
  const data7 = await res7.json();
  assert(
    "Test 7: Noto'g'ri formatdagi email rad etildi (400)",
    res7.status === 400 && data7.success === false,
    `Status: ${res7.status}, Error: ${data7.error}`
  );

  // TEST 8: Unauthenticated user creation rejected
  console.log(cyan("\n--- TEST 8: Unauthenticated user creation rejection ---"));
  const req8 = makeRequest("http://localhost:3000/api/users", "POST", {
    name: "Unauthorized Staff",
    email: "unauth@kiyimpos.uz",
    phone: "+998905554433",
    role: "KASSIR",
    registerId: "reg_1",
    password: "Password123!",
    confirmPassword: "Password123!",
  });
  const res8 = await usersHandler(req8);
  const data8 = await res8.json();
  assert(
    "Test 8: Ruxsatsiz foydalanuvchi xodim yarata olmaydi (401/403)",
    (res8.status === 401 || res8.status === 403) && data8.success === false,
    `Status: ${res8.status}`
  );

  // TEST 9: Existing Admin login remains functional
  console.log(cyan("\n--- TEST 9: Existing Admin login remains functional ---"));
  const req9 = makeRequest("http://localhost:3000/api/auth/login", "POST", {
    login: "admin@kiyimpos.uz",
    password: "AdminPass123!",
  });
  const res9 = await loginHandler(req9);
  const data9 = await res9.json();
  assert(
    "Test 9: Mavjud Admin login qilishda davom etadi",
    res9.status === 200 && data9.success === true && data9.redirectTo === "/admin",
    `Status: ${res9.status}, Role: ${data9.user?.role}`
  );

  // TEST 10: Audit Log Security (No passwords in logs)
  console.log(cyan("\n--- TEST 10: Audit log security check ---"));
  const logs = await DBStore.getAuditLogs();
  const staffLog = logs.find(l => l.entity === "user" && l.newValue?.email === cashierEmail);
  assert(
    "Test 10: Audit logda yaratilgan xodim qayd etildi",
    staffLog !== undefined
  );
  assert(
    "Test 10.1: Audit logda ochiq parol ham, passwordHash ham saqlanmadi (Hech qachon sizdirilmaydi)",
    staffLog?.newValue?.password === undefined && staffLog?.newValue?.passwordHash === undefined
  );

  // Clean up isolated test store
  if (fs.existsSync(testStorePath)) fs.unlinkSync(testStorePath);
  const testStoreBak = testStorePath + ".bak";
  if (fs.existsSync(testStoreBak)) fs.unlinkSync(testStoreBak);
  console.log(green("Isolated test DB and BAK cleaned up."));

  // TEST 11: Production DB byte-for-byte immutability check
  console.log(cyan("\n--- TEST 11: Production DB Immutability Verification ---"));
  const finalHash = getHash(PROD_DB);
  const finalSize = fs.statSync(PROD_DB).size;
  assert(
    "Test 11: Production DB barcha testlar davomida 100% daxlsiz qoldi (Byte-for-byte immutability)",
    finalHash === initialHash && finalSize === initialSize,
    `Initial: ${initialHash} (${initialSize}b) | Final: ${finalHash} (${finalSize}b)`
  );

  console.log("\n=================================================================");
  console.log(`TEST SUMMARY: JAMI: ${passed + failed} | O'TDI: ${passed} | XATO: ${failed}`);
  console.log("=================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error(red("FATAL ERROR IN TEST SUITE:"), err);
  process.exit(1);
});
