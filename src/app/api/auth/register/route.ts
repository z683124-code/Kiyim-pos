import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { isDemoMode } from "@/lib/desktop-storage";
import { isDemoReadOnly } from "@/lib/demo-guard";
import {
  hashPassword,
  createAccessToken,
  createRefreshToken,
  hashRefreshToken,
  toSafeUser,
  setAuthCookies,
  setAdminActiveCookie,
  checkAuth,
} from "@/lib/auth";
import { User, UserRole } from "@/types";

export const dynamic = "force-dynamic";

// Standard Email & Phone Validators
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PHONE_REGEX = /^\+?[0-9]{9,15}$/;

export async function POST(req: NextRequest) {
  try {
    // Demo rejimida ochiq ro'yxatdan o'tish va birinchi Admin bo'lib olish qat'iyan taqiqlangan
    if (isDemoMode() || isDemoReadOnly()) {
      return NextResponse.json(
        {
          success: false,
          error: "Demo rejimida ro‘yxatdan o‘tish o‘chirilgan. Tayyor demo akkauntlardan foydalaning.",
        },
        { status: 403 }
      );
    }

    const body = await req.json();
    const { name, email, phone, role, password, confirmPassword } = body;

    // 1. Ism tekshiruvi
    if (!name || name.trim().length < 2) {
      return NextResponse.json(
        { success: false, error: "Ism va familiyangizni to‘liq kiriting (kamida 2 belgi)" },
        { status: 400 }
      );
    }

    // 2. Email tekshiruvi va formati
    const cleanEmail = (email || "").trim().toLowerCase();
    if (!cleanEmail) {
      return NextResponse.json(
        { success: false, error: "Email manzilingizni kiriting" },
        { status: 400 }
      );
    }
    if (!EMAIL_REGEX.test(cleanEmail)) {
      return NextResponse.json(
        { success: false, error: "Email formati noto‘g‘ri (masalan: foydalanuvchi@mail.uz)" },
        { status: 400 }
      );
    }

    // 3. Telefon raqami tekshiruvi va formati
    const rawPhone = (phone || "").trim();
    const cleanDigits = rawPhone.replace(/\D/g, "");
    if (!rawPhone || cleanDigits.length < 9) {
      return NextResponse.json(
        { success: false, error: "Telefon raqamingizni to‘liq kiriting (kamida 9 ta raqam)" },
        { status: 400 }
      );
    }
    const normalizedPhone = rawPhone.startsWith("+") ? "+" + cleanDigits : (cleanDigits.length === 9 ? "+998" + cleanDigits : "+" + cleanDigits);
    if (!PHONE_REGEX.test(normalizedPhone)) {
      return NextResponse.json(
        { success: false, error: "Telefon raqami formati noto‘g‘ri" },
        { status: 400 }
      );
    }

    // 4. Rol tekshiruvi
    if (!role || (role !== "ADMIN" && role !== "KASSIR" && role !== "TOVAR_QABUL_QILUVCHI")) {
      return NextResponse.json(
        { success: false, error: "Iltimos, to‘g‘ri rolni tanlang (ADMIN, KASSIR yoki TOVAR QABUL QILUVCHI)" },
        { status: 400 }
      );
    }

    // 5. Parol uzunligi (Kamida 8 belgi talabi)
    if (!password || password.length < 8) {
      return NextResponse.json(
        { success: false, error: "Parol kamida 8 belgidan iborat bo‘lishi kerak" },
        { status: 400 }
      );
    }

    if (password !== confirmPassword) {
      return NextResponse.json(
        { success: false, error: "Kiritilgan parollar bir-biriga mos kelmadi" },
        { status: 400 }
      );
    }

    // 6. Unikallik tekshiruvlari (Email va Telefon unikal bo'lishi SHART)
    const existingByEmail = await DBStore.getUserByEmail(cleanEmail);
    if (existingByEmail) {
      return NextResponse.json(
        { success: false, error: "Ushbu email manzili bilan akkaunt allaqachon mavjud" },
        { status: 400 }
      );
    }

    const existingByPhone = await DBStore.getUserByPhone(normalizedPhone);
    if (existingByPhone) {
      return NextResponse.json(
        { success: false, error: "Ushbu telefon raqami bilan akkaunt allaqachon mavjud" },
        { status: 400 }
      );
    }

    const allUsers = await DBStore.getUsers();
    const hasAdmin = allUsers.some((u) => u.role === "ADMIN");

    // XAVFSIZLIK: Agar tizimda Admin allaqachon mavjud bo'lsa, ochiq (public) ro'yxatdan o'tish BUTUNLAY YOPILGAN!
    // Yangi xodimlarni (Kassir va Tovar qabul qiluvchi) faqat autentifikatsiyadan o'tgan Admin yarata oladi.
    if (hasAdmin && allUsers.length > 0) {
      const { user: authUser, error: authError } = await checkAuth(req, ["ADMIN"]);
      if (authError || !authUser || authUser.role !== "ADMIN") {
        return NextResponse.json(
          {
            success: false,
            error: "Ochiq ro‘yxatdan o‘tish yopilgan. Yangi xodimlar (Kassir va Tovar qabul qiluvchi) hisobini faqat do‘kon ma'muri (Admin) yarata oladi.",
          },
          { status: 403 }
        );
      }
    }

    // Login maydoni sifatida email tanlanadi
    const cleanLogin = cleanEmail;
    const existingByLogin = allUsers.find(u => u.login.toLowerCase() === cleanLogin);
    if (existingByLogin) {
      return NextResponse.json(
        { success: false, error: "Ushbu login band" },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(password);
    const now = new Date().toISOString();

    // 7. Birinchi foydalanuvchi qoidasi: Faqat birinchi ro'yxatdan o'tgan odam ADMIN bo'ladi
    if (!hasAdmin || allUsers.length === 0) {
      const firstAdminId = "user_" + Date.now();
      const rawRefreshToken = createRefreshToken({ _id: firstAdminId, role: "ADMIN" });
      const refreshTokenHash = hashRefreshToken(rawRefreshToken);

      const firstAdmin: User = {
        _id: firstAdminId,
        name: name.trim(),
        login: cleanLogin,
        email: cleanEmail,
        phone: normalizedPhone,
        passwordHash,
        role: "ADMIN",
        isBlocked: false,
        isPendingApproval: false,
        mustChangePassword: false,
        refreshTokenHash,
        adminUnlockedAt: now,
        createdAt: now,
        updatedAt: now,
      };

      await DBStore.createUser(firstAdmin);

      await DBStore.logAudit({
        userId: firstAdmin._id,
        userName: firstAdmin.name,
        userRole: "ADMIN",
        action: "Tizim birinchi marta ishga tushirildi. Birinchi Do‘kon Egasi (Admin) ro‘yxatdan o‘tdi.",
        entity: "auth",
        entityId: firstAdmin._id,
        newValue: { login: firstAdmin.login, email: cleanEmail, phone: normalizedPhone, role: "ADMIN" },
      });

      const safe = toSafeUser(firstAdmin);
      const accessToken = createAccessToken(safe);

      const response = NextResponse.json({
        success: true,
        message: "Tizimning birinchi foydalanuvchisi (Do‘kon Egasi - Admin) sifatida muvaffaqiyatli ro‘yxatdan o‘tdingiz!",
        user: safe,
        token: accessToken,
        redirectTo: "/admin",
      });

      setAuthCookies(response, accessToken, rawRefreshToken);
      setAdminActiveCookie(response);
      return response;
    }

    // 8. Admin mavjud bo‘lganda keyingi foydalanuvchilar o‘zicha Admin bo‘lolmaydi
    if (role === "ADMIN") {
      return NextResponse.json(
        {
          success: false,
          error:
            "Xavfsizlik: Tizimda Do‘kon Egasi (Admin) allaqachon mavjud! Oddiy ro‘yxatdan o‘tish orqali Admin huquqini olish taqiqlanadi. Yangi Admin faqat mavjud Admin tomonidan tayinlanishi mumkin.",
        },
        { status: 403 }
      );
    }

    // 9. Kassir yoki Tovar qabul qiluvchi yaratish
    let assignedRegisterId: string | undefined = undefined;
    let assignedRegisterName: string | undefined = undefined;
    let redirectTo = "/cashier";

    if (role === "KASSIR") {
      const registers = await DBStore.getRegisters();
      const chosenReg = (body.registerId && registers.find(r => r._id === body.registerId)) || registers[0] || { _id: "reg_1", name: "Kassa 1" };
      assignedRegisterId = chosenReg._id;
      assignedRegisterName = chosenReg.name;
      redirectTo = "/cashier";
    } else if (role === "TOVAR_QABUL_QILUVCHI") {
      redirectTo = "/receiver";
    }

    const newStaffId = "user_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6);

    const newStaff: User = {
      _id: newStaffId,
      name: name.trim(),
      login: cleanLogin,
      email: cleanEmail,
      phone: normalizedPhone,
      passwordHash,
      role: role as UserRole,
      registerId: assignedRegisterId,
      registerName: assignedRegisterName,
      isBlocked: false,
      isPendingApproval: false, // Admin tomonidan yaratilgani uchun darhol faol
      mustChangePassword: false,
      createdAt: now,
      updatedAt: now,
    };

    await DBStore.createUser(newStaff);

    await DBStore.logAudit({
      userId: newStaff._id,
      userName: newStaff.name,
      userRole: newStaff.role,
      action: `Admin tomonidan yangi xodim yaratildi (${newStaff.role}: ${newStaff.name})`,
      entity: "auth",
      entityId: newStaff._id,
      newValue: { email: newStaff.email, phone: newStaff.phone, role: newStaff.role },
    });

    const safe = toSafeUser(newStaff);

    return NextResponse.json({
      success: true,
      message: `Admin tomonidan yangi ${role === "KASSIR" ? "Kassir" : "Tovar qabul qiluvchi"} (${newStaff.name}) muvaffaqiyatli yaratildi.`,
      user: safe,
      redirectTo: redirectTo,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
