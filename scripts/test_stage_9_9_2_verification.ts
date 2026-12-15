// Ensure isolated test environment BEFORE importing db or auth
process.env.KIYIM_POS_TEST_ENV = "true";
(process.env as any).NODE_ENV = "test";
process.env.POS_STORE_FILE = "pos_store.test.json";
process.env.JWT_SECRET = "kiyim-pos-test-secret-key-2026-audit-992";

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { NextRequest } from "next/server";
import { getDataFilePath, DBStore } from "../src/lib/db";
import {
  hashPassword,
  createAccessToken,
  createRefreshToken,
  hashRefreshToken,
  toSafeUser,
  COOKIE_NAME,
  ADMIN_ACTIVE_COOKIE,
} from "../src/lib/auth";

import { POST as registerHandler } from "../src/app/api/auth/register/route";
import { POST as loginHandler } from "../src/app/api/auth/login/route";
import { POST as logoutHandler } from "../src/app/api/auth/logout/route";
import { GET as usersGetHandler, POST as usersPostHandler } from "../src/app/api/users/route";
import { GET as shiftsGetHandler, POST as shiftsPostHandler } from "../src/app/api/shifts/route";
import { GET as shiftIdGetHandler, PATCH as shiftIdPatchHandler } from "../src/app/api/shifts/[id]/route";
import { GET as barcodeGetHandler } from "../src/app/api/products/barcode/[code]/route";
import { GET as salesGetHandler, POST as salesPostHandler } from "../src/app/api/sales/route";
import { GET as analyticsGetHandler } from "../src/app/api/analytics/route";

import { User, ShiftStatus } from "../src/types";

const green = (s: string) => `\x1b[32m✔ [PASS] ${s}\x1b[0m`;
const red = (s: string) => `\x1b[31m✖ [FAIL] ${s}\x1b[0m`;
const cyan = (s: string) => `\x1b[36mℹ ${s}\x1b[0m`;
const bold = (s: string) => `\x1b[1m${s}\x1b[0m`;

const ROOT = path.resolve(__dirname, "..");
const PROD_DB = path.join(ROOT, "data", "pos_store.json");
const EXPECTED_HASH = "EC2123F0C5A909624648354B32706B76DCCF0B8289FB39E756C2846E3263429F";

console.log(bold("================================================================="));
console.log(bold("STAGE 9.9.2 — FINAL SECURITY & REGRESSION VERIFICATION"));
console.log(bold("=================================================================\n"));

// Pre-test Guard
const initialContent = fs.readFileSync(PROD_DB);
const initialHash = crypto.createHash("sha256").update(initialContent).digest("hex").toUpperCase();
if (initialHash !== EXPECTED_HASH) {
  console.error("FATAL: Production DB altered before test! Aborting.");
  process.exit(1);
}
console.log(green("Pre-test Production DB Integrity Verified"));
console.log(cyan("DB Baseline SHA-256: " + initialHash));

// Helper to create NextRequest with JSON body and token
function makeRequest(
  url: string,
  method: string,
  body?: any,
  options?: { token?: string; adminActive?: boolean; headers?: Record<string, string> }
): NextRequest {
  const headers = new Headers();
  headers.set("Content-Type", "application/json");

  const cookieParts: string[] = [];
  if (options?.token) {
    cookieParts.push(`${COOKIE_NAME}=${options.token}`);
    cookieParts.push(`kiyim_pos_session=${options.token}`);
    headers.set("Authorization", `Bearer ${options.token}`);
  }
  if (options?.adminActive) {
    cookieParts.push(`${ADMIN_ACTIVE_COOKIE}=${Date.now()}`);
  }
  if (cookieParts.length > 0) {
    headers.set("Cookie", cookieParts.join("; "));
  }

  if (options?.headers) {
    for (const [k, v] of Object.entries(options.headers)) {
      headers.set(k, v);
    }
  }

  return new NextRequest(new URL(url, "http://localhost:3000"), {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
}

interface TestResult {
  section: string;
  testId: string;
  name: string;
  method: string;
  status: "PASS" | "FAIL";
  details?: string;
}

const allResults: TestResult[] = [];

function assert(
  section: string,
  testId: string,
  name: string,
  method: string,
  condition: boolean,
  details?: string
) {
  if (condition) {
    console.log(green(`[${testId}] ${name} ${details ? "-> " + details : ""}`));
    allResults.push({ section, testId, name, method, status: "PASS", details });
  } else {
    console.error(red(`[${testId}] ${name} ${details ? "-> " + details : ""}`));
    allResults.push({ section, testId, name, method, status: "FAIL", details });
  }
}

async function runStage992Verification() {
  const testStorePath = getDataFilePath();

  // 1. Setup baseline users and store
  console.log(cyan("\n--- 0. Setting up isolated test store with baseline data ---"));
  const adminPassHash = await hashPassword("AdminPass123!");
  const cashierPassHash = await hashPassword("CashierPass123!");
  const receiverPassHash = await hashPassword("ReceiverPass123!");
  const rawAdminRefresh = createRefreshToken({ _id: "user_test_admin", role: "ADMIN" });
  const adminRefreshHash = hashRefreshToken(rawAdminRefresh);
  const rawCashierRefresh = createRefreshToken({ _id: "user_test_cashier", role: "KASSIR" });
  const cashierRefreshHash = hashRefreshToken(rawCashierRefresh);
  const rawReceiverRefresh = createRefreshToken({ _id: "user_test_receiver", role: "TOVAR_QABUL_QILUVCHI" });
  const receiverRefreshHash = hashRefreshToken(rawReceiverRefresh);
  const now = new Date().toISOString();

  const testAdmin: User = {
    _id: "user_test_admin",
    name: "Rustam (Admin)",
    login: "admin@kiyimpos.uz",
    email: "admin@kiyimpos.uz",
    phone: "+998901111111",
    passwordHash: adminPassHash,
    role: "ADMIN",
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    refreshTokenHash: adminRefreshHash,
    adminUnlockedAt: now,
    createdAt: now,
    updatedAt: now,
  };

  const testCashier: User = {
    _id: "user_test_cashier",
    name: "Nodira (Kassir)",
    login: "nodira@kiyimpos.uz",
    email: "nodira@kiyimpos.uz",
    phone: "+998902222222",
    passwordHash: cashierPassHash,
    role: "KASSIR",
    registerId: "reg_1",
    registerName: "Kassa 1",
    canCrossRegisterReturn: true,
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    refreshTokenHash: cashierRefreshHash,
    createdAt: now,
    updatedAt: now,
  };

  const testReceiver: User = {
    _id: "user_test_receiver",
    name: "Malika (Tovar Qabul)",
    login: "malika@kiyimpos.uz",
    email: "malika@kiyimpos.uz",
    phone: "+998903333333",
    passwordHash: receiverPassHash,
    role: "TOVAR_QABUL_QILUVCHI",
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    refreshTokenHash: receiverRefreshHash,
    createdAt: now,
    updatedAt: now,
  };

  const testProduct = {
    _id: "prod_test_001",
    name: "Klassik Erkaklar Ko'ylagi",
    sku: "SHIRT-CLS-01",
    barcode: "478000999001",
    category: "Ko'ylaklar",
    size: "L",
    color: "Oq",
    price: 150000,
    cost: 90000,
    stock: 20,
    sold: 5,
    minStock: 3,
    createdAt: now,
    updatedAt: now,
  };

  const initialTestData = {
    users: [testAdmin, testCashier, testReceiver],
    registers: [
      { _id: "reg_1", name: "Kassa 1", code: "K-01", status: "active", createdAt: now },
      { _id: "reg_2", name: "Kassa 2", code: "K-02", status: "active", createdAt: now },
    ],
    products: [testProduct],
    sales: [],
    goods_receipts: [],
    audit_logs: [],
    settings: {
      storeName: "KIYIM POS Test",
      lowStockThreshold: 5,
      showReceiptModal: true,
      currency: "so'm",
      allowCashierCrossRegisterReturns: true,
    },
    discounts: [],
    parked_carts: [],
    inventory_ledger: [],
    returns: [],
    write_offs: [],
    shifts: [],
  };

  fs.writeFileSync(testStorePath, JSON.stringify(initialTestData, null, 2), "utf8");
  console.log(green("Isolated test DB populated: " + testStorePath));

  // Access tokens for test users
  const adminToken = createAccessToken(toSafeUser(testAdmin));
  const cashierToken = createAccessToken(toSafeUser(testCashier));
  const receiverToken = createAccessToken(toSafeUser(testReceiver));

  // =========================================================================
  // 1. REGISTRATION SECURITY
  // =========================================================================
  console.log(cyan("\n--- 1. REGISTRATION SECURITY TESTS ---"));

  // 1.1 Anonim foydalanuvchi Kassir yarata olmaydi
  const req1_1 = makeRequest("http://localhost:3000/api/auth/register", "POST", {
    name: "Anon Kassir",
    email: "anon_cashier_1@test.uz",
    phone: "+998901110001",
    password: "Password123!",
    confirmPassword: "Password123!",
    role: "KASSIR",
  });
  const res1_1 = await registerHandler(req1_1);
  assert(
    "REGISTRATION SECURITY",
    "SEC-01",
    "Anonim foydalanuvchi Kassir yarata olmaydi",
    "POST /api/auth/register (Anonim)",
    res1_1.status === 403,
    `Status: ${res1_1.status}`
  );

  // 1.2 Anonim foydalanuvchi Receiver yarata olmaydi
  const req1_2 = makeRequest("http://localhost:3000/api/auth/register", "POST", {
    name: "Anon Receiver",
    email: "anon_receiver_1@test.uz",
    phone: "+998901110002",
    password: "Password123!",
    confirmPassword: "Password123!",
    role: "TOVAR_QABUL_QILUVCHI",
  });
  const res1_2 = await registerHandler(req1_2);
  assert(
    "REGISTRATION SECURITY",
    "SEC-02",
    "Anonim foydalanuvchi Receiver yarata olmaydi",
    "POST /api/auth/register (Anonim)",
    res1_2.status === 403,
    `Status: ${res1_2.status}`
  );

  // 1.3 Anonim foydalanuvchi Admin yarata olmaydi
  const req1_3 = makeRequest("http://localhost:3000/api/auth/register", "POST", {
    name: "Anon Admin",
    email: "anon_admin_1@test.uz",
    phone: "+998901110003",
    password: "Password123!",
    confirmPassword: "Password123!",
    role: "ADMIN",
  });
  const res1_3 = await registerHandler(req1_3);
  assert(
    "REGISTRATION SECURITY",
    "SEC-03",
    "Anonim foydalanuvchi Admin yarata olmaydi",
    "POST /api/auth/register (Anonim)",
    res1_3.status === 403,
    `Status: ${res1_3.status}`
  );

  // 1.4 Kassir boshqa user yarata olmaydi
  const req1_4a = makeRequest(
    "http://localhost:3000/api/auth/register",
    "POST",
    {
      name: "Cashier Subuser",
      email: "cashier_sub_1@test.uz",
      phone: "+998901110004",
      password: "Password123!",
      confirmPassword: "Password123!",
      role: "KASSIR",
    },
    { token: cashierToken }
  );
  const res1_4a = await registerHandler(req1_4a);

  const req1_4b = makeRequest(
    "http://localhost:3000/api/users",
    "POST",
    {
      name: "Cashier Subuser 2",
      login: "cashier_sub_2",
      temporaryPassword: "Password123!",
      role: "KASSIR",
    },
    { token: cashierToken }
  );
  const res1_4b = await usersPostHandler(req1_4b);
  assert(
    "REGISTRATION SECURITY",
    "SEC-04",
    "Kassir boshqa user yarata olmaydi",
    "POST /api/auth/register (403) & POST /api/users (403)",
    res1_4a.status === 403 && res1_4b.status === 403,
    `registerHandler: ${res1_4a.status}, usersHandler: ${res1_4b.status}`
  );

  // 1.5 Receiver boshqa user yarata olmaydi
  const req1_5a = makeRequest(
    "http://localhost:3000/api/auth/register",
    "POST",
    {
      name: "Receiver Subuser",
      email: "receiver_sub_1@test.uz",
      phone: "+998901110005",
      password: "Password123!",
      confirmPassword: "Password123!",
      role: "TOVAR_QABUL_QILUVCHI",
    },
    { token: receiverToken }
  );
  const res1_5a = await registerHandler(req1_5a);

  const req1_5b = makeRequest(
    "http://localhost:3000/api/users",
    "POST",
    {
      name: "Receiver Subuser 2",
      login: "receiver_sub_2",
      temporaryPassword: "Password123!",
      role: "TOVAR_QABUL_QILUVCHI",
    },
    { token: receiverToken }
  );
  const res1_5b = await usersPostHandler(req1_5b);
  assert(
    "REGISTRATION SECURITY",
    "SEC-05",
    "Receiver boshqa user yarata olmaydi",
    "POST /api/auth/register (403) & POST /api/users (403)",
    res1_5a.status === 403 && res1_5b.status === 403,
    `registerHandler: ${res1_5a.status}, usersHandler: ${res1_5b.status}`
  );

  // 1.6 Admin yangi Kassir yarata oladi
  const req1_6 = makeRequest(
    "http://localhost:3000/api/users",
    "POST",
    {
      name: "Anvar Yangi Kassir",
      login: "anvar_cashier",
      phone: "+998904444444",
      temporaryPassword: "TempPassword123!",
      role: "KASSIR",
      registerId: "reg_2",
      canCrossRegisterReturn: false,
    },
    { token: adminToken, adminActive: true }
  );
  const res1_6 = await usersPostHandler(req1_6);
  const data1_6 = await res1_6.json();
  assert(
    "REGISTRATION SECURITY",
    "SEC-06",
    "Admin yangi Kassir yarata oladi",
    "POST /api/users (Admin + Unlocked)",
    res1_6.status === 200 && data1_6.success === true && data1_6.user?.role === "KASSIR",
    `Status: ${res1_6.status}, Created User ID: ${data1_6.user?._id}`
  );

  // 1.7 Admin yangi Receiver yarata oladi
  const req1_7 = makeRequest(
    "http://localhost:3000/api/users",
    "POST",
    {
      name: "Zuhra Yangi Receiver",
      login: "zuhra_receiver",
      phone: "+998905555555",
      temporaryPassword: "TempPassword123!",
      role: "TOVAR_QABUL_QILUVCHI",
    },
    { token: adminToken, adminActive: true }
  );
  const res1_7 = await usersPostHandler(req1_7);
  const data1_7 = await res1_7.json();
  assert(
    "REGISTRATION SECURITY",
    "SEC-07",
    "Admin yangi Receiver yarata oladi",
    "POST /api/users (Admin + Unlocked)",
    res1_7.status === 200 && data1_7.success === true && data1_7.user?.role === "TOVAR_QABUL_QILUVCHI",
    `Status: ${res1_7.status}, Created User ID: ${data1_7.user?._id}`
  );

  // 1.8 Oddiy Kassir Admin rolini o‘zlashtira olmaydi
  const req1_8a = makeRequest(
    "http://localhost:3000/api/users",
    "POST",
    {
      name: "Kassir Hijack Admin",
      login: "hijack_admin",
      temporaryPassword: "Password123!",
      role: "ADMIN",
    },
    { token: cashierToken }
  );
  const res1_8a = await usersPostHandler(req1_8a);

  const req1_8b = makeRequest(
    "http://localhost:3000/api/auth/register",
    "POST",
    {
      name: "Kassir Hijack Admin 2",
      email: "hijack_admin_2@test.uz",
      phone: "+998901110006",
      password: "Password123!",
      confirmPassword: "Password123!",
      role: "ADMIN",
    },
    { token: cashierToken }
  );
  const res1_8b = await registerHandler(req1_8b);
  assert(
    "REGISTRATION SECURITY",
    "SEC-08",
    "Oddiy Kassir Admin rolini o‘zlashtira olmaydi",
    "POST /api/users (403) & POST /api/auth/register (403)",
    res1_8a.status === 403 && res1_8b.status === 403,
    `usersPost: ${res1_8a.status}, registerPost: ${res1_8b.status}`
  );

  // 1.9 Soxta yoki muddati tugagan JWT bilan user yaratib bo‘lmaydi
  const fakeToken = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.fake_signature";
  const req1_9 = makeRequest(
    "http://localhost:3000/api/users",
    "POST",
    {
      name: "Fake Token User",
      login: "fake_token_user",
      temporaryPassword: "Password123!",
      role: "KASSIR",
    },
    { token: fakeToken }
  );
  const res1_9 = await usersPostHandler(req1_9);
  assert(
    "REGISTRATION SECURITY",
    "SEC-09",
    "Soxta yoki muddati tugagan JWT bilan user yaratib bo‘lmaydi",
    "POST /api/users (Fake Token -> 401)",
    res1_9.status === 401,
    `Status: ${res1_9.status}`
  );

  // 1.10 Admin unlock talabi tegishli API'da ishlaydi
  // Test: Admin token mavjud, lekin server adminUnlockedAt bo'sh
  await DBStore.updateUser(testAdmin._id, { adminUnlockedAt: undefined });
  const req1_10 = makeRequest(
    "http://localhost:3000/api/users",
    "POST",
    {
      name: "Locked Admin Staff",
      login: "locked_admin_staff",
      temporaryPassword: "Password123!",
      role: "KASSIR",
    },
    { token: adminToken, adminActive: false }
  );
  const res1_10 = await usersPostHandler(req1_10);
  const data1_10 = await res1_10.json();
  assert(
    "REGISTRATION SECURITY",
    "SEC-10",
    "Admin unlock talabi tegishli API'da ishlaydi",
    "POST /api/users (Locked Admin -> 423/403, locked: true)",
    (res1_10.status === 423 || res1_10.status === 403) && data1_10.locked === true,
    `Status: ${res1_10.status}, Locked: ${data1_10.locked}`
  );

  // Restore Admin unlocked status for next tests
  await DBStore.updateUser(testAdmin._id, { adminUnlockedAt: new Date().toISOString() });

  // =========================================================================
  // 2. AUTHENTICATION
  // =========================================================================
  console.log(cyan("\n--- 2. AUTHENTICATION TESTS ---"));

  // 2.1 Mavjud Admin login
  const req2_1 = makeRequest("http://localhost:3000/api/auth/login", "POST", {
    login: "admin@kiyimpos.uz",
    password: "AdminPass123!",
  });
  const res2_1 = await loginHandler(req2_1);
  const data2_1 = await res2_1.json();
  assert(
    "AUTHENTICATION",
    "AUTH-01",
    "Mavjud Admin login muvaffaqiyatli",
    "POST /api/auth/login (To'g'ri parol)",
    res2_1.status === 200 && data2_1.success === true && data2_1.redirectTo === "/admin",
    `Status: ${res2_1.status}, Redirect: ${data2_1.redirectTo}, Token: ${!!data2_1.token}`
  );

  // 2.2 Mavjud Kassir login
  const req2_2 = makeRequest("http://localhost:3000/api/auth/login", "POST", {
    login: "nodira@kiyimpos.uz",
    password: "CashierPass123!",
  });
  const res2_2 = await loginHandler(req2_2);
  const data2_2 = await res2_2.json();
  assert(
    "AUTHENTICATION",
    "AUTH-02",
    "Mavjud Kassir login muvaffaqiyatli",
    "POST /api/auth/login (To'g'ri parol)",
    res2_2.status === 200 && data2_2.success === true && data2_2.redirectTo === "/cashier",
    `Status: ${res2_2.status}, Redirect: ${data2_2.redirectTo}, Register: ${data2_2.user?.registerName}`
  );

  // 2.3 Mavjud Receiver login
  const req2_3 = makeRequest("http://localhost:3000/api/auth/login", "POST", {
    login: "malika@kiyimpos.uz",
    password: "ReceiverPass123!",
  });
  const res2_3 = await loginHandler(req2_3);
  const data2_3 = await res2_3.json();
  assert(
    "AUTHENTICATION",
    "AUTH-03",
    "Mavjud Receiver login muvaffaqiyatli",
    "POST /api/auth/login (To'g'ri parol)",
    res2_3.status === 200 && data2_3.success === true && data2_3.redirectTo === "/receiver",
    `Status: ${res2_3.status}, Redirect: ${data2_3.redirectTo}`
  );

  // 2.4 Noto‘g‘ri parol rad etilishi
  const req2_4 = makeRequest("http://localhost:3000/api/auth/login", "POST", {
    login: "admin@kiyimpos.uz",
    password: "WrongPassword999!",
  });
  const res2_4 = await loginHandler(req2_4);
  assert(
    "AUTHENTICATION",
    "AUTH-04",
    "Noto‘g‘ri parol rad etilishi",
    "POST /api/auth/login (Noto'g'ri parol -> 401)",
    res2_4.status === 401,
    `Status: ${res2_4.status}`
  );

  // 2.5 Logoutdan keyin sessiya bekor bo‘lishi
  const loggedAdminToken = data2_1.token;
  const req2_5_logout = makeRequest(
    "http://localhost:3000/api/auth/logout",
    "POST",
    {},
    { token: loggedAdminToken }
  );
  const res2_5_logout = await logoutHandler(req2_5_logout);
  const updatedAdmin = await DBStore.getUserById(testAdmin._id);
  const isRefreshTokenCleared = !updatedAdmin?.refreshTokenHash;

  // Logoutdan keyin himoyalangan API'ga kirish urinishi
  const req2_5_check = makeRequest(
    "http://localhost:3000/api/users",
    "GET",
    undefined,
    { token: loggedAdminToken, adminActive: true }
  );
  const res2_5_check = await usersGetHandler(req2_5_check);
  assert(
    "AUTHENTICATION",
    "AUTH-05",
    "Logoutdan keyin sessiya bekor bo‘lishi",
    "POST /api/auth/logout -> DB hash cleared & GET /api/users -> 401",
    res2_5_logout.status === 200 && isRefreshTokenCleared && res2_5_check.status === 401,
    `Logout: ${res2_5_logout.status}, DB Hash Cleared: ${isRefreshTokenCleared}, Post-logout API Status: ${res2_5_check.status}`
  );

  // 2.6 Login bo‘lmagan foydalanuvchining himoyalangan API'larga kira olmasligi
  const req2_6a = makeRequest("http://localhost:3000/api/shifts", "GET");
  const res2_6a = await shiftsGetHandler(req2_6a);

  const req2_6b = makeRequest("http://localhost:3000/api/users", "GET");
  const res2_6b = await usersGetHandler(req2_6b);
  assert(
    "AUTHENTICATION",
    "AUTH-06",
    "Login bo‘lmagan foydalanuvchi himoyalangan API'larga kira olmaydi",
    "GET /api/shifts (401) & GET /api/users (401)",
    res2_6a.status === 401 && res2_6b.status === 401,
    `shifts: ${res2_6a.status}, users: ${res2_6b.status}`
  );

  // Admin sessiyasini qayta tiklash
  await DBStore.updateUser(testAdmin._id, {
    refreshTokenHash: adminRefreshHash,
    adminUnlockedAt: new Date().toISOString(),
  });

  // =========================================================================
  // 3. CASHIER REGRESSION
  // =========================================================================
  console.log(cyan("\n--- 3. CASHIER REGRESSION TESTS ---"));

  // 3.1 Kassir login
  const req3_1 = makeRequest("http://localhost:3000/api/auth/login", "POST", {
    login: "nodira@kiyimpos.uz",
    password: "CashierPass123!",
  });
  const res3_1 = await loginHandler(req3_1);
  const data3_1 = await res3_1.json();
  const activeCashierToken = data3_1.token;
  assert(
    "CASHIER REGRESSION",
    "CASH-01",
    "Kassir login muvaffaqiyatli",
    "POST /api/auth/login",
    res3_1.status === 200 && !!activeCashierToken,
    `Status: ${res3_1.status}, Token mavjud: ${!!activeCashierToken}`
  );

  // 3.2 Smena ochish
  const req3_2 = makeRequest(
    "http://localhost:3000/api/shifts",
    "POST",
    {
      initialCash: 100000,
      registerId: "reg_1",
    },
    { token: activeCashierToken }
  );
  const res3_2 = await shiftsPostHandler(req3_2);
  const data3_2 = await res3_2.json();
  const createdShift = data3_2.shift;
  assert(
    "CASHIER REGRESSION",
    "CASH-02",
    "Smena ochish muvaffaqiyatli",
    "POST /api/shifts (initialCash: 100000)",
    res3_2.status === 200 && data3_2.success === true && createdShift?.status === "open",
    `Status: ${res3_2.status}, Shift #: ${createdShift?.shiftNumber}, Shift ID: ${createdShift?._id}`
  );

  // 3.3 Mahsulotni barcode orqali topish
  const req3_3 = makeRequest(
    "http://localhost:3000/api/products/barcode/478000999001",
    "GET",
    undefined,
    { token: activeCashierToken }
  );
  const res3_3 = await barcodeGetHandler(req3_3, {
    params: Promise.resolve({ code: "478000999001" }),
  });
  const data3_3 = await res3_3.json();
  const foundProduct = data3_3.product;
  assert(
    "CASHIER REGRESSION",
    "CASH-03",
    "Mahsulotni barcode orqali topish",
    "GET /api/products/barcode/478000999001",
    res3_3.status === 200 && data3_3.success === true && foundProduct?.barcode === "478000999001",
    `Status: ${res3_3.status}, Name: ${foundProduct?.name}, Price: ${foundProduct?.price}`
  );

  // 3.4 Test savdosi (cashGiven bilan to'g'ri naqd to'lov)
  const initialStock = foundProduct.stock; // 20
  const req3_4 = makeRequest(
    "http://localhost:3000/api/sales",
    "POST",
    {
      items: [
        {
          productId: foundProduct._id,
          name: foundProduct.name,
          sku: foundProduct.sku,
          barcode: foundProduct.barcode,
          size: foundProduct.size,
          color: foundProduct.color,
          price: foundProduct.price,
          qty: 1,
          total: foundProduct.price * 1,
        },
      ],
      paymentType: "Naqd",
      discount: 0,
      cashGiven: 150000,
      paymentDetails: {
        cashGiven: 150000,
        isSandbox: true,
      },
      clientSaleId: "test_sale_client_" + Date.now(),
    },
    { token: activeCashierToken }
  );
  const res3_4 = await salesPostHandler(req3_4);
  const data3_4 = await res3_4.json();
  const createdSale = data3_4.sale;
  assert(
    "CASHIER REGRESSION",
    "CASH-04",
    "Test savdosi muvaffaqiyatli",
    "POST /api/sales (1 dona Naqd savdo, cashGiven: 150000)",
    res3_4.status === 200 && data3_4.success === true && !!createdSale?.receiptNumber,
    `Status: ${res3_4.status}, Receipt #: ${createdSale?.receiptNumber}, Total: ${createdSale?.total}`
  );

  // 3.5 Savdodan keyin stock kamayishi
  const updatedProduct = await DBStore.getProductById(foundProduct._id);
  const finalStock = updatedProduct?.stock;
  assert(
    "CASHIER REGRESSION",
    "CASH-05",
    "Savdodan keyin stock kamayishi",
    `Avvalgi: ${initialStock} -> Yangi: ${finalStock} (Kutilgan: ${initialStock - 1})`,
    finalStock === initialStock - 1,
    `Initial: ${initialStock}, Final: ${finalStock}`
  );

  // 3.6 Chek ma'lumotlari to‘g‘riligi
  const isReceiptValid =
    createdSale &&
    typeof createdSale.receiptNumber === "string" &&
    createdSale.receiptNumber.startsWith("CHK-") &&
    createdSale.total === 150000 &&
    createdSale.items?.length === 1 &&
    createdSale.cashierName === testCashier.name;
  assert(
    "CASHIER REGRESSION",
    "CASH-06",
    "Chek ma'lumotlari to‘g‘ri shakllangan",
    "CHK-* raqam, to'lov summasi, kassir ismi va tovarlar to'liq",
    isReceiptValid,
    `Receipt: ${createdSale?.receiptNumber}, Total: ${createdSale?.total}, Cashier: ${createdSale?.cashierName}`
  );

  // 3.7 Smena yopish
  // expectedCash = initialCash (100000) + cashSales (150000) = 250000
  const req3_7 = makeRequest(
    `http://localhost:3000/api/shifts/${createdShift._id}`,
    "PATCH",
    {
      action: "close",
      actualCash: 250000,
      differenceNote: "Farq mavjud emas",
      closeNote: "Smena xatosiz yakunlandi",
    },
    { token: activeCashierToken }
  );
  const res3_7 = await shiftIdPatchHandler(req3_7, {
    params: Promise.resolve({ id: createdShift._id }),
  });
  const data3_7 = await res3_7.json();
  const closedShift = data3_7.shift;
  assert(
    "CASHIER REGRESSION",
    "CASH-07",
    "Smena yopish muvaffaqiyatli",
    "PATCH /api/shifts/[id] (status -> closed, Z-report)",
    res3_7.status === 200 &&
      data3_7.success === true &&
      closedShift?.status === "closed" &&
      !!closedShift?.zReportNumber,
    `Status: ${res3_7.status}, Shift Status: ${closedShift?.status}, Z-Report #: ${closedShift?.zReportNumber}`
  );

  // =========================================================================
  // 4. ADMIN REGRESSION
  // =========================================================================
  console.log(cyan("\n--- 4. ADMIN REGRESSION TESTS ---"));

  // 4.1 Admin login
  const req4_1 = makeRequest("http://localhost:3000/api/auth/login", "POST", {
    login: "admin@kiyimpos.uz",
    password: "AdminPass123!",
  });
  const res4_1 = await loginHandler(req4_1);
  const data4_1 = await res4_1.json();
  const activeAdminToken = data4_1.token;
  assert(
    "ADMIN REGRESSION",
    "ADM-01",
    "Admin login muvaffaqiyatli",
    "POST /api/auth/login",
    res4_1.status === 200 && !!activeAdminToken && data4_1.user?.role === "ADMIN",
    `Status: ${res4_1.status}, Role: ${data4_1.user?.role}`
  );

  // 4.2 Yangi Kassir yaratish
  const req4_2 = makeRequest(
    "http://localhost:3000/api/users",
    "POST",
    {
      name: "Sherzod Kassir 2",
      login: "sherzod_kassir",
      phone: "+998907777777",
      temporaryPassword: "Password123!",
      role: "KASSIR",
      registerId: "reg_1",
    },
    { token: activeAdminToken, adminActive: true }
  );
  const res4_2 = await usersPostHandler(req4_2);
  const data4_2 = await res4_2.json();
  assert(
    "ADMIN REGRESSION",
    "ADM-02",
    "Admin yangi Kassir yarata oladi",
    "POST /api/users (role: KASSIR)",
    res4_2.status === 200 && data4_2.success === true && data4_2.user?.role === "KASSIR",
    `Status: ${res4_2.status}, Created User: ${data4_2.user?.login}`
  );

  // 4.3 Yangi Receiver yaratish
  const req4_3 = makeRequest(
    "http://localhost:3000/api/users",
    "POST",
    {
      name: "Dilshod Receiver 2",
      login: "dilshod_receiver",
      phone: "+998908888888",
      temporaryPassword: "Password123!",
      role: "TOVAR_QABUL_QILUVCHI",
    },
    { token: activeAdminToken, adminActive: true }
  );
  const res4_3 = await usersPostHandler(req4_3);
  const data4_3 = await res4_3.json();
  assert(
    "ADMIN REGRESSION",
    "ADM-03",
    "Admin yangi Receiver yarata oladi",
    "POST /api/users (role: TOVAR_QABUL_QILUVCHI)",
    res4_3.status === 200 && data4_3.success === true && data4_3.user?.role === "TOVAR_QABUL_QILUVCHI",
    `Status: ${res4_3.status}, Created User: ${data4_3.user?.login}`
  );

  // 4.4 Xodimlar ro‘yxatini ko‘rish
  const req4_4 = makeRequest(
    "http://localhost:3000/api/users",
    "GET",
    undefined,
    { token: activeAdminToken, adminActive: true }
  );
  const res4_4 = await usersGetHandler(req4_4);
  const data4_4 = await res4_4.json();
  const staffList = data4_4.users || [];
  assert(
    "ADMIN REGRESSION",
    "ADM-04",
    "Xodimlar ro‘yxatini ko‘rish",
    "GET /api/users (Admin + Unlocked)",
    res4_4.status === 200 && data4_4.success === true && staffList.length >= 5,
    `Status: ${res4_4.status}, Total Staff Count: ${staffList.length}`
  );

  // 4.5 Admin funksiyalariga kirish (Analytics)
  const req4_5 = makeRequest(
    "http://localhost:3000/api/analytics?period=today",
    "GET",
    undefined,
    { token: activeAdminToken }
  );
  const res4_5 = await analyticsGetHandler(req4_5);
  const data4_5 = await res4_5.json();
  assert(
    "ADMIN REGRESSION",
    "ADM-05",
    "Admin funksiyalariga kirish (Analytics)",
    "GET /api/analytics",
    res4_5.status === 200 && data4_5.success === true && !!data4_5.summary,
    `Status: ${res4_5.status}, Revenue: ${data4_5.summary?.totalRevenue}, Sales Count: ${data4_5.summary?.totalSalesCount}`
  );

  // 4.6 Kassirning Admin API'lariga kira olmasligi
  const req4_6a = makeRequest(
    "http://localhost:3000/api/users",
    "GET",
    undefined,
    { token: activeCashierToken }
  );
  const res4_6a = await usersGetHandler(req4_6a);

  const req4_6b = makeRequest(
    "http://localhost:3000/api/analytics",
    "GET",
    undefined,
    { token: activeCashierToken }
  );
  const res4_6b = await analyticsGetHandler(req4_6b);
  assert(
    "ADMIN REGRESSION",
    "ADM-06",
    "Kassirning Admin API'lariga kira olmasligi",
    "GET /api/users (403) & GET /api/analytics (403)",
    res4_6a.status === 403 && res4_6b.status === 403,
    `usersGet: ${res4_6a.status}, analyticsGet: ${res4_6b.status}`
  );

  // =========================================================================
  // PRODUCTION DB INTEGRITY & CLEANUP
  // =========================================================================
  console.log(cyan("\n--- 5. VERIFYING PRODUCTION DB INTEGRITY & CLEANUP ---"));
  const finalContent = fs.readFileSync(PROD_DB);
  const finalHash = crypto.createHash("sha256").update(finalContent).digest("hex").toUpperCase();
  assert(
    "DATABASE INTEGRITY",
    "DB-01",
    "Production DB SHA-256 untouched",
    `Baseline: ${EXPECTED_HASH} === Final: ${finalHash}`,
    finalHash === EXPECTED_HASH,
    `Final Hash: ${finalHash}`
  );

  // Cleanup test DB
  if (fs.existsSync(testStorePath)) fs.unlinkSync(testStorePath);
  const testStoreBak = testStorePath + ".bak";
  if (fs.existsSync(testStoreBak)) fs.unlinkSync(testStoreBak);
  console.log(green("Isolated test DB and BAK cleaned up successfully."));

  // =========================================================================
  // SUMMARY TABLE
  // =========================================================================
  console.log(bold("\n================================================================="));
  console.log(bold("STAGE 9.9.2 TEST NATIJALARI YAKUNI"));
  console.log(bold("================================================================="));

  const total = allResults.length;
  const passedCount = allResults.filter(r => r.status === "PASS").length;
  const failedCount = allResults.filter(r => r.status === "FAIL").length;

  console.log(bold(`Jami testlar: ${total}`));
  console.log(green(`Muvaffaqiyatli o'tgan: ${passedCount}`));
  if (failedCount > 0) {
    console.error(red(`Muvaffaqiyatsiz: ${failedCount}`));
  } else {
    console.log(green(`Muvaffaqiyatsiz: 0`));
    console.log(bold("\n" + green("YAKUNIY QAROR: BARCHA TESTLAR 100% PASS")));
  }
  console.log(bold("=================================================================\n"));

  return { total, passedCount, failedCount, allResults };
}

runStage992Verification().catch(err => {
  console.error("UNHANDLED TEST EXCEPTION:", err);
  process.exit(1);
});
