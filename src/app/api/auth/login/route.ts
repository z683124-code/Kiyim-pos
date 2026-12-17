import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { isDemoReadOnly } from "@/lib/demo-guard";
import {
  comparePassword,
  createAccessToken,
  createRefreshToken,
  hashRefreshToken,
  toSafeUser,
  setAuthCookies,
  setAdminActiveCookie,
  checkRateLimit,
  recordFailedAttempt,
  clearRateLimit,
  getClientIp,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const body = await req.json();
    const { login, password } = body;

    const rateLimitKey = `login_${ip}`;
    const rateCheck = checkRateLimit(rateLimitKey, 5, 60 * 1000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `Juda ko‘p noto‘g‘ri urinishlar bo‘ldi. Xavfsizlik maqsadida iltimos ${rateCheck.retryAfter || 60} soniyadan keyin qayta urinib ko‘ring.`,
        },
        { status: 429 }
      );
    }

    if (!login || !password) {
      return NextResponse.json(
        { success: false, error: "Email/telefon raqami va parolni kiriting" },
        { status: 400 }
      );
    }

    const clean = String(login).trim();
    // Foydalanuvchini email, telefon yoki login orqali topish
    const user = await DBStore.getUserByIdentifier(clean);

    if (!user) {
      recordFailedAttempt(rateLimitKey);
      return NextResponse.json(
        { success: false, error: "Email/telefon raqami yoki parol noto‘g‘ri" },
        { status: 401 }
      );
    }

    if (user.isBlocked) {
      return NextResponse.json(
        { success: false, error: "Ushbu akkaunt ma’muriyat tomonidan bloklangan" },
        { status: 403 }
      );
    }

    // Security: Block login if user is still pending Admin approval
    if (user.isPendingApproval) {
      return NextResponse.json(
        {
          success: false,
          error: "Akkauntingiz hali do‘kon ma’muriyati (Admin) tomonidan tasdiqlanmagan. Iltimos, administrator tasdiqlashini kuting.",
        },
        { status: 403 }
      );
    }

    const isValid = await comparePassword(password, user.passwordHash);
    if (!isValid) {
      recordFailedAttempt(rateLimitKey);
      return NextResponse.json(
        { success: false, error: "Email/telefon raqami yoki parol noto‘g‘ri" },
        { status: 401 }
      );
    }

    // Muvaffaqiyatli kirish bo'lganda rate limitni tozalash
    clearRateLimit(rateLimitKey);

    // Kassir kassa tekshiruvi
    if (user.role === "KASSIR") {
      if (!user.registerId) {
        const registers = await DBStore.getRegisters();
        const firstReg = registers[0] || { _id: "reg_1", name: "Kassa 1" };
        user.registerId = firstReg._id;
        user.registerName = firstReg.name;
        if (!isDemoReadOnly()) {
          await DBStore.updateUser(user._id, {
            registerId: user.registerId,
            registerName: user.registerName,
          });
        }
      } else {
        const reg = await DBStore.getRegisterById(user.registerId);
        user.registerName = reg ? reg.name : undefined;
      }
    }

    // Refresh Token Rotation: yangi refresh token yaratib, serverda hash holatida saqlash
    const rawRefreshToken = createRefreshToken({ _id: user._id, role: user.role });
    const refreshTokenHash = hashRefreshToken(rawRefreshToken);

    const now = new Date().toISOString();
    const updates: any = { refreshTokenHash };

    // Agar ADMIN bo'lsa, 30 soniyalik qulflash timerini yangilash
    if (user.role === "ADMIN") {
      updates.adminUnlockedAt = now;
      user.adminUnlockedAt = now;
    }

    if (!isDemoReadOnly()) {
      await DBStore.updateUser(user._id, updates);
    }

    const safe = toSafeUser(user);
    const accessToken = createAccessToken(safe);

    let redirectTo = "/admin";
    if (user.role === "KASSIR") redirectTo = "/cashier";
    if (user.role === "TOVAR_QABUL_QILUVCHI") redirectTo = "/receiver";

    if (!isDemoReadOnly()) {
      await DBStore.logAudit({
        userId: user._id,
        userName: user.name,
        userRole: user.role,
        action: `Tizimga muvaffaqiyatli kirdi (${user.role})`,
        entity: "auth",
        entityId: user._id,
      });
    }

    const response = NextResponse.json({
      success: true,
      message: "Tizimga muvaffaqiyatli kirdingiz",
      user: safe,
      token: accessToken,
      redirectTo,
      mustChangePassword: user.mustChangePassword,
    });

    response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    response.headers.set("Pragma", "no-cache");
    response.headers.set("Expires", "0");

    setAuthCookies(response, accessToken, rawRefreshToken);
    if (user.role === "ADMIN") {
      setAdminActiveCookie(response);
    }

    return response;
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
