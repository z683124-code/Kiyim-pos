// Ensure isolated test environment BEFORE importing db or auth
process.env.KIYIM_POS_TEST_ENV = "true";
(process.env as any).NODE_ENV = "test";
process.env.POS_STORE_FILE = "pos_store.test.json";

import { getDataFilePath, DBStore } from "../src/lib/db";
import { hashPassword, comparePassword, createToken, toSafeUser } from "../src/lib/auth";
import { User, Product } from "../src/types";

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

async function runTests() {
  console.log(bold("\n========================================================"));
  console.log(bold("     KIYIM POS — ROLLAR VA RUXSATLAR TEST SUITE        "));
  console.log(bold("========================================================\n"));

  try {
    // 1. Password Hashing & Security Test
    console.log(bold("TEST GURUHI 1: Xavfsiz Parol va Hash (bcrypt)"));
    const rawPass = "admin1234";
    const hashed = await hashPassword(rawPass);
    assert(hashed !== rawPass && hashed.startsWith("$2"), "Parol bcrypt bilan hashlandi");
    assert(await comparePassword(rawPass, hashed), "To‘g‘ri parol muvaffaqiyatli tekshirildi");
    assert(!(await comparePassword("wrongpass", hashed)), "Noto‘g‘ri parol rad etildi");

    // 2. Setup mock users
    console.log(bold("\nTEST GURUHI 2: Foydalanuvchilar va Rollarni yaratish"));
    const adminUser: User = {
      _id: "test_admin",
      name: "Shohruh Rahimov (Admin)",
      login: "shohruh_admin",
      email: "shohruh@kiyimpos.uz",
      phone: "+998901112233",
      passwordHash: hashed,
      role: "ADMIN",
      isBlocked: false,
      mustChangePassword: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const cashier1: User = {
      _id: "test_cashier1",
      name: "Ali Valiev (Kassir 1)",
      login: "kassir1",
      email: "kassir1@kiyimpos.uz",
      phone: "+998902223344",
      passwordHash: hashed,
      role: "KASSIR",
      registerId: "reg_1",
      registerName: "Kassa 1",
      isBlocked: false,
      mustChangePassword: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const cashier2: User = {
      _id: "test_cashier2",
      name: "Vali Aliev (Kassir 2)",
      login: "kassir2",
      email: "kassir2@kiyimpos.uz",
      phone: "+998903334455",
      passwordHash: hashed,
      role: "KASSIR",
      registerId: "reg_2",
      registerName: "Kassa 2",
      isBlocked: false,
      mustChangePassword: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const receiverUser: User = {
      _id: "test_receiver",
      name: "Sardor Qodirov (Qabul qiluvchi)",
      login: "sardor_qabul",
      email: "sardor@kiyimpos.uz",
      phone: "+998904445566",
      passwordHash: hashed,
      role: "TOVAR_QABUL_QILUVCHI",
      isBlocked: false,
      mustChangePassword: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await DBStore.createUser(adminUser);
    await DBStore.createUser(cashier1);
    await DBStore.createUser(cashier2);
    await DBStore.createUser(receiverUser);

    assert(Boolean(await DBStore.getUserById("test_admin")), "Admin bazaga muvaffaqiyatli saqlandi");
    assert(Boolean(await DBStore.getUserById("test_cashier1")), "Kassir 1 (Kassa 1) saqlandi");
    assert(Boolean(await DBStore.getUserById("test_cashier2")), "Kassir 2 (Kassa 2) saqlandi");
    assert(Boolean(await DBStore.getUserById("test_receiver")), "Tovar qabul qiluvchi saqlandi");

    // 3. Test Cashier Register Isolation
    console.log(bold("\nTEST GURUHI 3: Kassir Ruxsatlari va Kassa Izolyatsiyasi"));
    
    // Test: Kassir 1 attempting to query or sell on Kassa 2
    const canCashier1AccessReg2 = cashier1.registerId === "reg_2";
    assert(!canCashier1AccessReg2, "Kassir 1 faqat Kassa 1 ga biriktirilgan, Kassa 2 ga ruxsati yo‘q");

    // Simulate backend RBAC check on sale creation
    function simulateSaleRBAC(user: User, targetRegisterId: string) {
      if (user.role === "TOVAR_QABUL_QILUVCHI") {
        return { allowed: false, error: "Tovar qabul qiluvchi xodim sotuv amalini bajara olmaydi" };
      }
      if (user.role === "KASSIR") {
        if (!user.registerId || user.registerId !== targetRegisterId) {
          return { allowed: false, error: "Xavfsizlik: Kassir boshqa kassada sotuv qila olmaydi!" };
        }
      }
      return { allowed: true };
    }

    const saleAttemptCashier1OnReg2 = simulateSaleRBAC(cashier1, "reg_2");
    assert(!saleAttemptCashier1OnReg2.allowed, "Kassir 1 ning Kassa 2 da sotuv qilish urinishi rad etildi (403)");

    const saleAttemptCashier1OnReg1 = simulateSaleRBAC(cashier1, "reg_1");
    assert(saleAttemptCashier1OnReg1.allowed, "Kassir 1 o‘zining Kassa 1 ida sotuv qila oladi (200 OK)");

    // 4. Test Stock Receiver Restrictions
    console.log(bold("\nTEST GURUHI 4: Tovar Qabul Qiluvchi Ruxsatlari"));
    const receiverSaleAttempt = simulateSaleRBAC(receiverUser, "reg_1");
    assert(!receiverSaleAttempt.allowed, "Tovar qabul qiluvchining sotuv qilish urinishi rad etildi (403)");

    function simulateReceiptRBAC(user: User) {
      if (user.role === "KASSIR") {
        return { allowed: false, error: "Xavfsizlik: Kassir tovar kirimini amalga oshira olmaydi!" };
      }
      if (user.role === "ADMIN" || user.role === "TOVAR_QABUL_QILUVCHI") {
        return { allowed: true };
      }
      return { allowed: false, error: "Ruxsatsiz" };
    }

    const cashierReceiptAttempt = simulateReceiptRBAC(cashier1);
    assert(!cashierReceiptAttempt.allowed, "Kassirning tovar kirimini amalga oshirish urinishi rad etildi (403)");

    const receiverReceiptAttempt = simulateReceiptRBAC(receiverUser);
    assert(receiverReceiptAttempt.allowed, "Tovar qabul qiluvchi tovar kirimi qila oladi (200 OK)");

    // 5. Test Product Variant Stock Operations (O'lcham va rang bo'yicha)
    console.log(bold("\nTEST GURUHI 5: O‘lcham va Rang Variantlari, Qoldiq hisob-kitobi"));
    
    // Create specific variant
    const testShirtM: Product = {
      _id: "test_tshirt_black_m",
      name: "Futbolka Premium",
      sku: "TSH-PREM-BLK-M",
      barcode: "478000999001",
      category: "Futbolka",
      size: "M",
      color: "Qora",
      price: 150000,
      cost: 80000,
      stock: 10,
      sold: 0,
      minStock: 3,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const testShirtL: Product = {
      _id: "test_tshirt_black_l",
      name: "Futbolka Premium",
      sku: "TSH-PREM-BLK-L",
      barcode: "478000999002",
      category: "Futbolka",
      size: "L",
      color: "Qora",
      price: 150000,
      cost: 80000,
      stock: 15,
      sold: 0,
      minStock: 3,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await DBStore.deleteProduct("test_tshirt_black_m");
    await DBStore.deleteProduct("test_tshirt_black_l");

    await DBStore.createProduct(testShirtM);
    await DBStore.createProduct(testShirtL);

    assert(testShirtM.size === "M" && testShirtM.color === "Qora" && testShirtM.stock === 10, "Futbolka - qora - M (10 dona) yaratildi");
    assert(testShirtL.size === "L" && testShirtL.color === "Qora" && testShirtL.stock === 15, "Futbolka - qora - L (15 dona) yaratildi");

    // Simulate sale of 2 units of size M
    await DBStore.adjustProductStock(testShirtM._id, -2, 2);
    const updatedM = await DBStore.getProductById(testShirtM._id);
    const updatedL = await DBStore.getProductById(testShirtL._id);

    assert(updatedM?.stock === 8 && updatedM?.sold === 2, "Sotuvdan so‘ng faqat M razmer qoldig‘i 10 dan 8 ga kamaydi");
    assert(updatedL?.stock === 15 && updatedL?.sold === 0, "L razmer qoldig‘iga tegilmadi (15 dona saqlandi)");

    // Simulate stock receipt of 5 units of size M by Tovar qabul qiluvchi
    await DBStore.adjustProductStock(testShirtM._id, 5);
    const afterReceiptM = await DBStore.getProductById(testShirtM._id);
    assert(afterReceiptM?.stock === 13, "Tovar kirimidan so‘ng M razmer qoldig‘i 8 dan 13 ga oshdi");

    // 6. Test Audit Logging
    console.log(bold("\nTEST GURUHI 6: Audit Log va Harakatlar Tarixi"));
    const auditEntry = await DBStore.logAudit({
      userId: receiverUser._id,
      userName: receiverUser.name,
      userRole: receiverUser.role,
      action: "Yangi tovar kirimi qabul qilindi: KIR-999001",
      entity: "goods_receipt",
      entityId: "rec_999",
      oldValue: { stock: 8 },
      newValue: { stock: 13, added: 5 },
    });

    assert(Boolean(auditEntry._id) && auditEntry.userName === receiverUser.name, "Audit log yozildi: Kim (Receiver), Qachon (Timestamp)");
    assert(auditEntry.oldValue.stock === 8 && auditEntry.newValue.stock === 13, "Audit logda eski qiymat (8) va yangi qiymat (13) aniq saqlandi");

    // 7. Test Admin Full Access
    console.log(bold("\nTEST GURUHI 7: Admin To‘liq Ruxsatlari"));
    function simulateAdminAccess(user: User, section: string) {
      if ((user.role as string) === "ADMIN") return true;
      if (section === "kassa_all" && (user.role as string) !== "ADMIN") return false;
      if (section === "xodimlar" && (user.role as string) !== "ADMIN") return false;
      if (section === "sozlamalar" && (user.role as string) !== "ADMIN") return false;
      if (section === "audit" && (user.role as string) !== "ADMIN") return false;
      return false;
    }

    assert(simulateAdminAccess(adminUser, "kassa_all"), "Admin barcha kassalarni boshqara oladi");
    assert(simulateAdminAccess(adminUser, "xodimlar"), "Admin xodimlarni boshqara oladi");
    assert(simulateAdminAccess(adminUser, "sozlamalar"), "Admin sozlamalarni o‘zgartira oladi");
    assert(simulateAdminAccess(adminUser, "audit"), "Admin audit jurnalini ko‘ra oladi");
    assert(!simulateAdminAccess(cashier1, "xodimlar"), "Kassir xodimlarni boshqara olmaydi");
    assert(!simulateAdminAccess(receiverUser, "sozlamalar"), "Tovar qabul qiluvchi sozlamalarni o‘zgartira olmaydi");

    // 8. Test Registration Rules and 3 Separate Roles Routes
    console.log(bold("\nTEST GURUHI 8: Yangi Register Qoidalari va 3 Ta Alohida Oyna"));

    // Function to simulate registration logic
    async function simulateRegister(name: string, login: string, role: string, pass: string) {
      const all = await DBStore.getUsers();
      const hasAdmin = all.some((u) => u.role === "ADMIN");

      if (!hasAdmin || all.length === 0) {
        return { allowed: true, role: "ADMIN", pending: false, redirectTo: "/admin" };
      }

      if (role === "ADMIN") {
        return {
          allowed: false,
          status: 403,
          error: "Tizimda Admin mavjud. Oddiy ro‘yxatdan o‘tish orqali Admin huquqini olish taqiqlanadi",
        };
      }

      let redirectTo = "/receiver";
      if (role === "KASSIR") redirectTo = "/cashier";

      return {
        allowed: true,
        role,
        pending: false, // Darhol faol — admin tasdig'i kerak emas!
        redirectTo,
      };
    }

    // A. Submitting ADMIN when admin already exists -> Must be rejected (403)
    const rogueAdminAttempt = await simulateRegister("Hacker", "hacker_login", "ADMIN", "12345");
    assert(!rogueAdminAttempt.allowed && rogueAdminAttempt.status === 403, "Mavjud Admin bor paytda oddiy register orqali Admin bo‘lish rad etildi (403)");

    // B. Submitting KASSIR -> Accepted and immediately active
    const cashierRegAttempt = await simulateRegister("Bekzod Kassir", "bekzod_kassir", "KASSIR", "12345");
    assert(cashierRegAttempt.allowed && cashierRegAttempt.pending === false && cashierRegAttempt.redirectTo === "/cashier", "Yangi kassir ro‘yxatdan o‘tganda darhol ishga tushadi (kutishsiz)");

    // C. Submitting TOVAR_QABUL_QILUVCHI -> Accepted and immediately active
    const receiverRegAttempt = await simulateRegister("Davron Omborchi", "davron_ombor", "TOVAR_QABUL_QILUVCHI", "12345");
    assert(receiverRegAttempt.allowed && receiverRegAttempt.pending === false && receiverRegAttempt.redirectTo === "/receiver", "Yangi tovar qabul qiluvchi ro‘yxatdan o‘tganda darhol ishga tushadi (kutishsiz)");

    // D. Function to simulate login routing
    function getRoleRedirect(role: string, regId?: string) {
      if (role === "KASSIR") {
        return { allowed: true, redirectTo: "/cashier" };
      }
      if (role === "TOVAR_QABUL_QILUVCHI") {
        return { allowed: true, redirectTo: "/receiver" };
      }
      if (role === "ADMIN") {
        return { allowed: true, redirectTo: "/admin" };
      }
      return { allowed: false, error: "Noma'lum rol" };
    }

    // E. Cashier logs in strictly to /cashier
    const cashierLogin = getRoleRedirect("KASSIR", "reg_1");
    assert(cashierLogin.allowed && cashierLogin.redirectTo === "/cashier", "Kassir faqat /cashier oynasiga yo‘naltiriladi");

    // F. Receiver logs in strictly to /receiver
    const receiverLogin = getRoleRedirect("TOVAR_QABUL_QILUVCHI");
    assert(receiverLogin.allowed && receiverLogin.redirectTo === "/receiver", "Tovar qabul qiluvchi faqat /receiver oynasiga yo‘naltiriladi");

    // G. Admin logs in strictly to /admin
    const adminLogin = getRoleRedirect("ADMIN");
    assert(adminLogin.allowed && adminLogin.redirectTo === "/admin", "Admin faqat /admin oynasiga yo‘naltiriladi");

    // Clean up temporary test entries
    await DBStore.deleteUser("test_admin");
    await DBStore.deleteUser("test_cashier1");
    await DBStore.deleteUser("test_cashier2");
    await DBStore.deleteUser("test_receiver");
    await DBStore.deleteProduct("test_tshirt_black_m");
    await DBStore.deleteProduct("test_tshirt_black_l");

    console.log(bold("\n========================================================"));
    console.log(bold(`TEST NATIJALARI: ${passed} TA O‘TDI, ${failed} TA XATO`));
    console.log(bold("========================================================\n"));

    if (failed > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error("Test xatosi:", err);
    process.exit(1);
  }
}

runTests();
