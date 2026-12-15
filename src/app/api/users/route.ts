import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth, hashPassword, toSafeUser } from "@/lib/auth";
import { User } from "@/types";

export const dynamic = "force-dynamic";

// GET: Admin only - list all staff
export async function GET(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz", locked: error?.locked },
        { status: error?.status || 403 }
      );
    }

    const users = await DBStore.getUsers();
    const registers = await DBStore.getRegisters();
    const regMap = new Map(registers.map(r => [r._id, r.name]));

    const safeUsers = users.map(u => ({
      ...toSafeUser(u),
      registerName: u.registerId ? regMap.get(u.registerId) : undefined,
    }));

    return NextResponse.json({ success: true, users: safeUsers });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// POST: Admin only - create new employee (Kassir or Tovar qabul qiluvchi)
export async function POST(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req, ["ADMIN"], { requireAdminUnlocked: true });
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz", locked: error?.locked },
        { status: error?.status || 403 }
      );
    }

    const body = await req.json();
    const {
      name,
      login,
      email,
      phone,
      password,
      confirmPassword,
      temporaryPassword,
      role,
      registerId,
      canCrossRegisterReturn,
    } = body;

    // 1. Ism tekshiruvi
    if (!name || name.trim().length < 2) {
      return NextResponse.json({ success: false, error: "Xodim ism-familiyasini kiriting (kamida 2 belgi)" }, { status: 400 });
    }

    // 2. Email / Login tekshiruvi va normalizatsiyasi
    const rawEmail = (email || login || "").trim().toLowerCase();
    if (!rawEmail || rawEmail.length < 3) {
      return NextResponse.json({ success: false, error: "Haqiqiy email manzilini kiriting" }, { status: 400 });
    }

    const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (email) {
      if (!EMAIL_REGEX.test(email.trim().toLowerCase())) {
        return NextResponse.json({ success: false, error: "Email formati noto‘g‘ri (masalan: xodim@kiyimpos.uz)" }, { status: 400 });
      }
    } else if (rawEmail.includes("@") && !EMAIL_REGEX.test(rawEmail)) {
      return NextResponse.json({ success: false, error: "Email formati noto‘g‘ri (masalan: xodim@kiyimpos.uz)" }, { status: 400 });
    }

    const cleanEmail = rawEmail;
    const cleanLogin = rawEmail;

    // Email va Login unikalligini tekshirish (Case-insensitive)
    const existingByEmail = await DBStore.getUserByEmail(cleanEmail);
    if (existingByEmail) {
      return NextResponse.json({ success: false, error: "Ushbu email manzili bilan akkaunt allaqachon mavjud" }, { status: 400 });
    }

    const existingByLogin = await DBStore.getUserByLogin(cleanLogin);
    if (existingByLogin) {
      return NextResponse.json({ success: false, error: "Ushbu login/email bilan foydalanuvchi allaqachon mavjud" }, { status: 400 });
    }

    // 3. Telefon tekshiruvi va normalizatsiyasi
    const rawPhone = (phone || "").trim();
    let normalizedPhone: string | undefined = undefined;
    if (rawPhone) {
      const cleanDigits = rawPhone.replace(/\D/g, "");
      if (cleanDigits.length >= 9) {
        normalizedPhone = rawPhone.startsWith("+") ? "+" + cleanDigits : (cleanDigits.length === 9 ? "+998" + cleanDigits : "+" + cleanDigits);
        const existingByPhone = await DBStore.getUserByPhone(normalizedPhone);
        if (existingByPhone) {
          return NextResponse.json({ success: false, error: "Ushbu telefon raqami bilan akkaunt allaqachon mavjud" }, { status: 400 });
        }
      } else {
        return NextResponse.json({ success: false, error: "Telefon raqami kamida 9 ta raqamdan iborat bo‘lishi kerak" }, { status: 400 });
      }
    }

    // 4. Parol tekshiruvi (Haqiqiy doimiy parol - kamida 8 ta belgi, bo‘sh joylardan iborat bo‘lmasligi lozim)
    const passToUse = password || temporaryPassword;
    if (!passToUse || passToUse.trim().length < 8) {
      return NextResponse.json({ success: false, error: "Parol kamida 8 ta belgidan iborat bo‘lishi kerak" }, { status: 400 });
    }

    if (confirmPassword !== undefined && confirmPassword !== "" && passToUse !== confirmPassword) {
      return NextResponse.json({ success: false, error: "Kiritilgan parollar bir-biriga mos kelmadi" }, { status: 400 });
    }

    // 5. Rol tekshiruvi
    if (role !== "KASSIR" && role !== "TOVAR_QABUL_QILUVCHI" && role !== "ADMIN") {
      return NextResponse.json({ success: false, error: "Noto‘g‘ri rol tanlandi" }, { status: 400 });
    }

    let assignedRegisterId = registerId;
    let registerName: string | undefined = undefined;

    if (role === "KASSIR") {
      if (!registerId) {
        return NextResponse.json({ success: false, error: "Kassir uchun kassa biriktirilishi shart" }, { status: 400 });
      }
      const reg = await DBStore.getRegisterById(registerId);
      if (!reg) {
        return NextResponse.json({ success: false, error: "Tanlangan kassa topilmadi" }, { status: 400 });
      }
      registerName = reg.name;
    } else {
      assignedRegisterId = undefined;
    }

    // Xavfsiz bcrypt password hashing
    const passwordHash = await hashPassword(passToUse);
    const now = new Date().toISOString();

    const newStaff: User = {
      _id: "user_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      name: name.trim(),
      login: cleanLogin,
      email: cleanEmail,
      phone: normalizedPhone,
      passwordHash,
      role,
      registerId: assignedRegisterId,
      registerName,
      canCrossRegisterReturn: role === "KASSIR" ? Boolean(canCrossRegisterReturn) : undefined,
      isBlocked: false,
      isPendingApproval: false,
      mustChangePassword: false, // Foydalanuvchining o'zi doimiy ishlatadigan haqiqiy paroli
      isEmailVerified: false, // Yangi xodim haqiqiy OTP tasdig‘idan o‘tmaguncha false saqlanadi
      createdAt: now,
      updatedAt: now,
    };

    await DBStore.createUser(newStaff);

    // Xavfsizlik: Parol hech qachon audit logga yozilmaydi
    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: "ADMIN",
      action: `Yangi xodim yaratildi: ${newStaff.name} (${newStaff.role})`,
      entity: "user",
      entityId: newStaff._id,
      newValue: {
        name: newStaff.name,
        login: newStaff.login,
        email: newStaff.email,
        phone: newStaff.phone,
        role: newStaff.role,
        registerId: newStaff.registerId,
        registerName,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Yangi xodim (${newStaff.name}) muvaffaqiyatli yaratildi.`,
      user: toSafeUser(newStaff),
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
