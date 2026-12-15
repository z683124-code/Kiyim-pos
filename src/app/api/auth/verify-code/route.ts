import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { verifyCode } from "@/lib/verification-store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, code } = body;

    const cleanEmail = (email || "").trim().toLowerCase();
    const cleanCode = (code || "").trim();

    if (!cleanEmail) {
      return NextResponse.json({ success: false, error: "Email manzilingizni kiriting" }, { status: 400 });
    }

    if (!cleanCode || cleanCode.length !== 6 || !/^\d{6}$/.test(cleanCode)) {
      return NextResponse.json(
        { success: false, error: "Tasdiqlash kodi 6 ta raqamdan iborat bo‘lishi kerak" },
        { status: 400 }
      );
    }

    const verificationResult = verifyCode(cleanEmail, cleanCode);
    if (!verificationResult.valid) {
      return NextResponse.json(
        { success: false, error: verificationResult.error },
        { status: verificationResult.statusCode || 400 }
      );
    }

    // Mark email as verified if user already exists
    const user = await DBStore.getUserByEmail(cleanEmail);
    if (user) {
      await DBStore.updateUser(user._id, {
        isEmailVerified: true,
        verificationCode: undefined,
        verificationCodeExpiresAt: undefined,
      });

      await DBStore.logAudit({
        userId: user._id,
        userName: user.name,
        userRole: user.role,
        action: `Email manzili muvaffaqiyatli tasdiqlandi: ${cleanEmail}`,
        entity: "auth",
        entityId: user._id,
      });
    }

    return NextResponse.json({
      success: true,
      message: "Email manzili muvaffaqiyatli tasdiqlandi!",
      email: cleanEmail,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
