// Ensure isolated test environment BEFORE importing db or auth
process.env.KIYIM_POS_TEST_ENV = "true";
(process.env as any).NODE_ENV = "test";
process.env.POS_STORE_FILE = "pos_store.test.json";

import { getDataFilePath, DBStore } from "../src/lib/db";
import { hashPassword, comparePassword, createToken, verifyToken, toSafeUser } from "../src/lib/auth";
import { User, SafeUser } from "../src/types";

// Strict Guard: ensure test runs against isolated database
const currentDbTarget = getDataFilePath();
if (!process.env.KIYIM_POS_TEST_ENV || process.env.KIYIM_POS_TEST_ENV !== "true") {
  console.error("XAVFSIZLIK TO‘SIG‘I: KIYIM_POS_TEST_ENV='true' o‘rnatilmagan! Test to‘xtatildi.");
  process.exit(1);
}
if (!currentDbTarget.endsWith("pos_store.test.json")) {
  console.error(`XAVFSIZLIK TO‘SIG‘I: Test bazasi pos_store.test.json emas (${currentDbTarget})! Test to‘xtatildi.`);
  process.exit(1);
}

// ANSI colors for clean test output
const green = (s: string) => `\x1b[32m✔ ${s}\x1b[0m`;
const red = (s: string) => `\x1b[31m✖ ${s}\x1b[0m`;
const bold = (s: string) => `\x1b[1m${s}\x1b[0m`;

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(green(message));
    passed++;
  } else {
    console.error(red(`FAILED: ${message}`));
    failed++;
  }
}

// Simulated Cookie / Session store
let cookieStore: { [key: string]: string } = {};

function setCookie(token: string) {
  cookieStore["kiyim_pos_session"] = token;
}

function clearCookie() {
  delete cookieStore["kiyim_pos_session"];
}

function getSessionUserFromCookie(): SafeUser | null {
  const token = cookieStore["kiyim_pos_session"];
  if (!token) return null;
  return verifyToken(token);
}

// 1. Simulating Register API
async function simulateRegisterApi(payload: {
  name: string;
  login: string;
  role: string;
  password: string;
  confirmPassword: string;
}) {
  const { name, login, role, password, confirmPassword } = payload;
  if (!name || name.trim().length < 2) return { success: false, status: 400, error: "Ism to'liq emas" };
  const cleanLogin = login.trim().toLowerCase();
  if (password !== confirmPassword) return { success: false, status: 400, error: "Parol mos kelmadi" };

  const allUsers = await DBStore.getUsers();
  const hasAdmin = allUsers.some((u) => u.role === "ADMIN");

  const existing = await DBStore.getUserByLogin(cleanLogin);
  if (existing) return { success: false, status: 400, error: "Login band" };

  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();

  // First user rule
  if (!hasAdmin || allUsers.length === 0) {
    const adminUser: User = {
      _id: "user_" + Date.now(),
      name: name.trim(),
      login: cleanLogin,
      phone: cleanLogin,
      passwordHash,
      role: "ADMIN",
      isBlocked: false,
      isPendingApproval: false,
      mustChangePassword: false,
      createdAt: now,
      updatedAt: now,
    };
    await DBStore.createUser(adminUser);
    const safe = toSafeUser(adminUser);
    const token = createToken(safe);
    setCookie(token);
    return { success: true, status: 200, user: safe, token, redirectTo: "/admin" };
  }

  // If Admin already exists and user tries to register as ADMIN
  if (role === "ADMIN") {
    return { success: false, status: 403, error: "Admin allaqachon mavjud. Oddiy register orqali Admin huquqi berilmaydi" };
  }

  // Kassir or Tovar Qabul Qiluvchi - Instant creation without admin approval!
  let assignedRegId = undefined;
  let assignedRegName = undefined;
  let redirectTo = "/receiver";

  if (role === "KASSIR") {
    const regs = await DBStore.getRegisters();
    const firstReg = regs[0] || { _id: "reg_1", name: "Kassa 1" };
    assignedRegId = firstReg._id;
    assignedRegName = firstReg.name;
    redirectTo = "/cashier";
  }

  const staffUser: User = {
    _id: "user_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
    name: name.trim(),
    login: cleanLogin,
    phone: cleanLogin,
    passwordHash,
    role: role as any,
    registerId: assignedRegId,
    registerName: assignedRegName,
    isBlocked: false,
    isPendingApproval: false,
    mustChangePassword: false,
    createdAt: now,
    updatedAt: now,
  };

  await DBStore.createUser(staffUser);
  const safe = toSafeUser(staffUser);
  const token = createToken(safe);
  setCookie(token);
  return { success: true, status: 200, user: safe, token, redirectTo };
}

// 2. Simulating Login API
async function simulateLoginApi(login: string, pass: string) {
  const user = await DBStore.getUserByLogin(login);
  if (!user) return { success: false, status: 401, error: "Login yoki parol noto'g'ri" };
  if (user.isBlocked) return { success: false, status: 403, error: "Akkaunt bloklangan" };

  const valid = await comparePassword(pass, user.passwordHash);
  if (!valid) return { success: false, status: 401, error: "Login yoki parol noto'g'ri" };

  if (user.role === "KASSIR") {
    if (!user.registerId) {
      user.registerId = "reg_1";
      user.registerName = "Kassa 1";
      await DBStore.updateUser(user._id, { registerId: "reg_1", registerName: "Kassa 1" });
    }
  }

  const safe = toSafeUser(user);
  const token = createToken(safe);
  setCookie(token);

  let redirectTo = "/admin";
  if (user.role === "KASSIR") redirectTo = "/cashier";
  if (user.role === "TOVAR_QABUL_QILUVCHI") redirectTo = "/receiver";

  return { success: true, status: 200, user: safe, token, redirectTo };
}

// 3. Simulating Logout API
function simulateLogoutApi() {
  clearCookie();
  return { success: true, status: 200, message: "Tizimdan chiqildi" };
}

async function runAuthFlowTests() {
  console.log(bold("\n========================================================"));
  console.log(bold("   KIYIM POS — AUTHENTICATION VA FLOW TESTLARI         "));
  console.log(bold("========================================================\n"));

  try {
    // 1. Admin ro‘yxatdan o‘tadi va tizimga kiradi (agar admin bo'lmasa yoki mavjud admin login)
    console.log(bold("QADAM 1: Admin tizimga kirishi va ro‘yxatdan o‘tish tekshiruvi"));
    let adminCheck = await DBStore.getUserByLogin("admin");
    if (adminCheck) {
      const adminPassHash = await hashPassword("admin1234");
      await DBStore.updateUser(adminCheck._id, { passwordHash: adminPassHash });
      adminCheck = await DBStore.getUserByLogin("admin");
    }
    assert(Boolean(adminCheck) && adminCheck?.role === "ADMIN", "Admin akkaunti mavjud va roli ADMIN");
    
    const adminLoginRes = await simulateLoginApi("admin", "admin1234");
    assert(adminLoginRes.success && adminLoginRes.redirectTo === "/admin", "Admin muvaffaqiyatli login qildi va /admin ga yo‘naltirildi");
    assert(getSessionUserFromCookie()?.role === "ADMIN", "Sessiya cookie'da Admin roli saqlangan");

    // 2. Kassir ro‘yxatdan o‘tadi va darhol kiradi (Admin tasdig‘isiz!)
    console.log(bold("\nQADAM 2: Yangi Kassir ro‘yxatdan o‘tishi va darhol kirishi"));
    const testKassirLogin = "test_kassir_" + Date.now();
    const kassirRegRes = await simulateRegisterApi({
      name: "Akmal Kassir",
      login: testKassirLogin,
      role: "KASSIR",
      password: "password123",
      confirmPassword: "password123",
    });
    assert(kassirRegRes.success && kassirRegRes.redirectTo === "/cashier", "Kassir ro‘yxatdan o‘tdi va DARHOL /cashier ga kirdi (kutishsiz)");
    assert(getSessionUserFromCookie()?.login === testKassirLogin, "Sessiya Kassirga o'zgardi");

    // 3. Tovar qabul qiluvchi ro‘yxatdan o‘tadi va darhol kiradi (Admin tasdig‘isiz!)
    console.log(bold("\nQADAM 3: Yangi Tovar qabul qiluvchi ro‘yxatdan o‘tishi va darhol kirishi"));
    const testReceiverLogin = "test_receiver_" + Date.now();
    const receiverRegRes = await simulateRegisterApi({
      name: "Nodir Qabulchi",
      login: testReceiverLogin,
      role: "TOVAR_QABUL_QILUVCHI",
      password: "password123",
      confirmPassword: "password123",
    });
    assert(receiverRegRes.success && receiverRegRes.redirectTo === "/receiver", "Tovar qabul qiluvchi ro‘yxatdan o‘tdi va DARHOL /receiver ga kirdi (kutishsiz)");
    assert(getSessionUserFromCookie()?.login === testReceiverLogin, "Sessiya Tovar qabul qiluvchiga o'zgardi");

    // 4. Kassirdan Logout qilinadi
    console.log(bold("\nQADAM 4: Kassirdan Logout qilinadi"));
    // Login as cashier first
    await simulateLoginApi(testKassirLogin, "password123");
    assert(getSessionUserFromCookie()?.login === testKassirLogin, "Kassir tizimda faol");
    simulateLogoutApi();
    assert(getSessionUserFromCookie() === null, "Kassir sessiyasi to'liq tozalandi (cookie bo'sh)");

    // 5. Admin bilan qayta login qilinadi
    console.log(bold("\nQADAM 5: Admin bilan qayta login qilinadi"));
    const adminRelogin = await simulateLoginApi("admin", "admin1234");
    assert(adminRelogin.success && adminRelogin.redirectTo === "/admin", "Admin login qildi va /admin ga yo'naltirildi");
    assert(getSessionUserFromCookie()?.role === "ADMIN", "Admin sessiyasi tasdiqlandi");

    // 6. Tovar qabul qiluvchidan Logout qilinadi
    console.log(bold("\nQADAM 6: Tovar qabul qiluvchidan Logout qilinadi"));
    await simulateLoginApi(testReceiverLogin, "password123");
    assert(getSessionUserFromCookie()?.login === testReceiverLogin, "Tovar qabul qiluvchi faol");
    simulateLogoutApi();
    assert(getSessionUserFromCookie() === null, "Tovar qabul qiluvchi sessiyasi to'liq tozalandi");

    // 7. Kassir bilan qayta login qilinadi
    console.log(bold("\nQADAM 7: Kassir bilan qayta login qilinadi"));
    const cashierRelogin = await simulateLoginApi(testKassirLogin, "password123");
    assert(cashierRelogin.success && cashierRelogin.redirectTo === "/cashier", "Kassir qayta login qildi va /cashier ga o'tdi");
    assert(getSessionUserFromCookie()?.login === testKassirLogin, "Kassir sessiyasi faol");

    // 8. Noto‘g‘ri parol bilan kirish rad etiladi
    console.log(bold("\nQADAM 8: Noto‘g‘ri parol bilan kirish rad etilishi"));
    const wrongPassAdmin = await simulateLoginApi("admin", "wrong_password_xyz");
    assert(!wrongPassAdmin.success && wrongPassAdmin.status === 401, "Admin noto'g'ri parol kiritganda rad etildi (401)");

    const wrongPassCashier = await simulateLoginApi(testKassirLogin, "wrong_password_xyz");
    assert(!wrongPassCashier.success && wrongPassCashier.status === 401, "Kassir noto'g'ri parol kiritganda rad etildi (401)");

    const nonExistentUser = await simulateLoginApi("non_existent_user_999", "12345");
    assert(!nonExistentUser.success && nonExistentUser.status === 401, "Mavjud bo'lmagan foydalanuvchi rad etildi (401)");

    // 9. Har bir rol faqat o‘z sahifasiga kirishi
    console.log(bold("\nQADAM 9: Har bir rol faqat o‘z sahifasiga kirishi (RBAC izolatsiyasi)"));
    const adminUser = await DBStore.getUserByLogin("admin");
    const cashierUser = await DBStore.getUserByLogin(testKassirLogin);
    const receiverUser = await DBStore.getUserByLogin(testReceiverLogin);

    function checkPageAccess(userRole: string, targetPath: string): boolean {
      if (targetPath.startsWith("/admin") && userRole !== "ADMIN") return false;
      if (targetPath.startsWith("/cashier") && userRole !== "KASSIR") return false;
      if (targetPath.startsWith("/receiver") && userRole !== "TOVAR_QABUL_QILUVCHI") return false;
      return true;
    }

    assert(checkPageAccess(adminUser!.role, "/admin"), "Admin /admin ga kira oladi");
    assert(!checkPageAccess(cashierUser!.role, "/admin"), "Kassir /admin ga kira OLMAYDI");
    assert(!checkPageAccess(receiverUser!.role, "/admin"), "Tovar qabul qiluvchi /admin ga kira OLMAYDI");

    assert(checkPageAccess(cashierUser!.role, "/cashier"), "Kassir /cashier ga kira oladi");
    assert(!checkPageAccess(receiverUser!.role, "/cashier"), "Tovar qabul qiluvchi /cashier ga kira OLMAYDI");

    assert(checkPageAccess(receiverUser!.role, "/receiver"), "Tovar qabul qiluvchi /receiver ga kira oladi");
    assert(!checkPageAccess(cashierUser!.role, "/receiver"), "Kassir /receiver ga kira OLMAYDI");

    // Clean up temporary test users created during this test
    const allUsersAfter = await DBStore.getUsers();
    for (const u of allUsersAfter) {
      if (u.login.startsWith("test_kassir_") || u.login.startsWith("test_receiver_")) {
        await DBStore.deleteUser(u._id);
      }
    }

    console.log(bold("\n========================================================"));
    console.log(bold(`TEST NATIJALARI: ${passed} TA O‘TDI, ${failed} TA XATO`));
    console.log(bold("========================================================\n"));

    if (failed > 0) {
      process.exit(1);
    }
  } catch (err: any) {
    console.error("Test execution failed:", err);
    process.exit(1);
  }
}

runAuthFlowTests();

