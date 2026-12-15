import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { checkAuth, comparePassword, hashPassword } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { user, error } = await checkAuth(req);
    if (error || !user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Ruxsatsiz" },
        { status: error?.status || 401 }
      );
    }

    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Noto‘g‘ri so‘rov formati (JSON kutilmoqda)" },
        { status: 400 }
      );
    }

    const { currentPassword, newPassword, confirmPassword } = body || {};

    // 1. Yangi parol mavjudligi va formati tekshiruvi
    if (!newPassword || typeof newPassword !== "string" || !newPassword.trim()) {
      return NextResponse.json(
        { success: false, error: "Yangi parolni kiriting" },
        { status: 400 }
      );
    }

    // 2. Yangi parol uzunligi (Kamida 8 belgi talabi)
    if (newPassword.length < 8) {
      return NextResponse.json(
        { success: false, error: "Yangi parol kamida 8 belgidan iborat bo‘lishi kerak" },
        { status: 400 }
      );
    }

    // 3. Parollarning o'zaro mosligi tekshiruvi
    if (!confirmPassword || typeof confirmPassword !== "string") {
      return NextResponse.json(
        { success: false, error: "Parol tasdig‘ini kiriting" },
        { status: 400 }
      );
    }

    if (newPassword !== confirmPassword) {
      return NextResponse.json(
        { success: false, error: "Yangi parollar mos kelmadi" },
        { status: 400 }
      );
    }

    // 4. Amaldagi parol tekshiruvi:
    // Agar mustChangePassword === false bo'lsa, currentPassword majburiy bo'lishi SHART!
    if (!user.mustChangePassword) {
      if (!currentPassword || typeof currentPassword !== "string" || !currentPassword.trim()) {
        return NextResponse.json(
          { success: false, error: "Amaldagi parol kiritilishi shart" },
          { status: 400 }
        );
      }

      const isMatch = await comparePassword(currentPassword, user.passwordHash);
      if (!isMatch) {
        return NextResponse.json(
          { success: false, error: "Amaldagi parol noto‘g‘ri" },
          { status: 400 }
        );
      }
    } else {
      // mustChangePassword === true (Majburiy parol almashtirish holati)
      // Agar amaldagi parol kiritilgan bo'lsa, uni ham tekshiramiz
      if (currentPassword && typeof currentPassword === "string" && currentPassword.trim()) {
        const isMatch = await comparePassword(currentPassword, user.passwordHash);
        if (!isMatch) {
          return NextResponse.json(
            { success: false, error: "Amaldagi (vaqtinchalik) parol noto‘g‘ri" },
            { status: 400 }
          );
        }
      }
    }

    const newHash = await hashPassword(newPassword);
    await DBStore.updateUser(user._id, {
      passwordHash: newHash,
      mustChangePassword: false,
    });

    await DBStore.logAudit({
      userId: user._id,
      userName: user.name,
      userRole: user.role,
      action: user.mustChangePassword
        ? "Vaqtinchalik parolni doimiy parolga muvaffaqiyatli almashtirdi"
        : "Parolini muvaffaqiyatli yangiladi",
      entity: "user",
      entityId: user._id,
    });

    return NextResponse.json({
      success: true,
      message: "Parol muvaffaqiyatli yangilandi",
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
