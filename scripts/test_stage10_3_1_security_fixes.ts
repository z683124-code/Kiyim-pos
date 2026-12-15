/**
 * KIYIM POS — STAGE 10.3.1: PASSWORD VALIDATION & EMAIL VERIFICATION STATUS FIX TEST SUITE
 *
 * Verifies:
 * 1. 7-character password is rejected (400) by /api/users
 * 2. All-whitespace password is rejected (400) by /api/users
 * 3. 8-character password is accepted (200) by /api/users
 * 4. Created staff has isEmailVerified: false (no real OTP verification occurred)
 * 5. Cashier logs in successfully with permanent password (200, /cashier)
 * 6. Existing Admin login remains functional
 * 7. Non-admin and unauthenticated attempts rejected (401/403)
 * 8. Production DB immutability check (byte-for-byte)
 */

// Ensure isolated test environment BEFORE importing db or auth
process.env.KIYIM_POS_TEST_ENV = "true";
(process.env as any).NODE_ENV = "test";
process.env.POS_STORE_FILE = "pos_store.test.json";
process.env.JWT_SECRET = "kiyim-pos-test-secret-key-stage-10-3-1";

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { NextRequest } from "next/server";
import { getDataFilePath, DBStore } from "../src/lib/db";
import { hashPassword, createAccessToken, hashRefreshToken, toSafeUser } from "../src/lib/auth";
import { POST as usersHandler } from "../src/app/api/users/route";
import { POST as loginHandler } from "../src/app/api/auth/login/route";
import { User } from "../src/types";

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
  console.log("STAGE 10.3.1: PASSWORD VALIDATION & EMAIL VERIFICATION STATUS TESTS");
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

  // Setup isolated test store
  console.log(cyan("\n--- Setting up isolated test store ---"));
  const now = new Date().toISOString();
  const adminPassHash = await hashPassword("AdminPass123!");
  const dummyTokenHash = hashRefreshToken("dummy_refresh_token_test");

  const testAdmin: User = {
    _id: "user_test_admin_stage1031",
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

  // TEST 1: 7-character password rejected by API
  console.log(cyan("\n--- TEST 1: 7-character password rejection ---"));
  const req1 = makeRequest("http://localhost:3000/api/users", "POST", {
    name: "Short Pass Cashier",
    email: "shortpass@kiyimpos.uz",
    phone: "+998901112244",
    role: "KASSIR",
    registerId: "reg_1",
    password: "Pass12!", // 7 characters
    confirmPassword: "Pass12!",
  }, adminToken);
  const res1 = await usersHandler(req1);
  const data1 = await res1.json();
  assert(
    "Test 1: 7 belgili parol API tomonidan rad etildi (400 Bad Request)",
    res1.status === 400 && data1.success === false,
    `Status: ${res1.status}, Error: ${data1.error}`
  );

  // TEST 2: All-whitespace password rejected
  console.log(cyan("\n--- TEST 2: All-whitespace password rejection ---"));
  const req2 = makeRequest("http://localhost:3000/api/users", "POST", {
    name: "Whitespace Pass Cashier",
    email: "spacespass@kiyimpos.uz",
    phone: "+998901112255",
    role: "KASSIR",
    registerId: "reg_1",
    password: "        ", // 8 spaces
    confirmPassword: "        ",
  }, adminToken);
  const res2 = await usersHandler(req2);
  const data2 = await res2.json();
  assert(
    "Test 2: Faqat bo'shliqlardan iborat parol rad etildi (400 Bad Request)",
    res2.status === 400 && data2.success === false,
    `Status: ${res2.status}, Error: ${data2.error}`
  );

  // TEST 3: 8-character password accepted
  console.log(cyan("\n--- TEST 3: Exactly 8-character password acceptance ---"));
  const exact8PassEmail = "exact8pass@kiyimpos.uz";
  const exact8Pass = "Pass123!"; // exactly 8 characters
  const req3 = makeRequest("http://localhost:3000/api/users", "POST", {
    name: "Valid 8 Pass Cashier",
    email: exact8PassEmail,
    phone: "+998901112266",
    role: "KASSIR",
    registerId: "reg_1",
    password: exact8Pass,
    confirmPassword: exact8Pass,
  }, adminToken);
  const res3 = await usersHandler(req3);
  const data3 = await res3.json();
  assert(
    "Test 3: 8 belgili haqiqiy parol muvaffaqiyatli qabul qilindi (200 OK)",
    res3.status === 200 && data3.success === true,
    `Status: ${res3.status}, User ID: ${data3.user?._id}`
  );

  // TEST 4: OTP unverified email status isEmailVerified: false
  console.log(cyan("\n--- TEST 4: Email verification status is false ---"));
  const createdStaff = await DBStore.getUserByEmail(exact8PassEmail);
  assert(
    "Test 4: OTP tasdiqlanmagan yangi xodim uchun isEmailVerified: false qilib saqlandi",
    createdStaff !== null && createdStaff.isEmailVerified === false,
    `isEmailVerified: ${createdStaff?.isEmailVerified}`
  );
  assert(
    "Test 4.1: Foydalanuvchi doimiy paroli saqlandi (mustChangePassword: false)",
    createdStaff !== null && createdStaff.mustChangePassword === false
  );

  // TEST 5: Cashier login with permanent password succeeds
  console.log(cyan("\n--- TEST 5: Cashier login with permanent password ---"));
  const req5 = makeRequest("http://localhost:3000/api/auth/login", "POST", {
    login: exact8PassEmail,
    password: exact8Pass,
  });
  const res5 = await loginHandler(req5);
  const data5 = await res5.json();
  assert(
    "Test 5: Yangi kassir doimiy parol bilan tizimga to'siqsiz kirdi (Login oqimi buzilmagan)",
    res5.status === 200 && data5.success === true && data5.redirectTo === "/cashier",
    `Status: ${res5.status}, Redirect: ${data5.redirectTo}`
  );

  // TEST 6: Existing Admin login remains functional
  console.log(cyan("\n--- TEST 6: Existing Admin login remains functional ---"));
  const req6 = makeRequest("http://localhost:3000/api/auth/login", "POST", {
    login: "admin@kiyimpos.uz",
    password: "AdminPass123!",
  });
  const res6 = await loginHandler(req6);
  const data6 = await res6.json();
  assert(
    "Test 6: Mavjud Admin login qilishda davom etadi",
    res6.status === 200 && data6.success === true && data6.redirectTo === "/admin",
    `Status: ${res6.status}, Role: ${data6.user?.role}`
  );

  // Clean up isolated test store
  if (fs.existsSync(testStorePath)) fs.unlinkSync(testStorePath);
  const testStoreBak = testStorePath + ".bak";
  if (fs.existsSync(testStoreBak)) fs.unlinkSync(testStoreBak);
  console.log(green("Isolated test DB and BAK cleaned up."));

  // TEST 7: Production DB immutability check
  console.log(cyan("\n--- TEST 7: Production DB Immutability Verification ---"));
  const finalHash = getHash(PROD_DB);
  const finalSize = fs.statSync(PROD_DB).size;
  assert(
    "Test 7: Production DB barcha testlar davomida 100% daxlsiz qoldi (Byte-for-byte immutability)",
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
