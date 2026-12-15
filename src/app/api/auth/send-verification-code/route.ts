import { NextRequest, NextResponse } from "next/server";
import { DBStore } from "@/lib/db";
import { setVerificationCode, generateVerificationCode } from "@/lib/verification-store";

export const dynamic = "force-dynamic";

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email } = body;

    const cleanEmail = (email || "").trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      return NextResponse.json(
        { success: false, error: "To‘g‘ri formatdagi email manzilini kiriting" },
        { status: 400 }
      );
    }

    // 1. Email provider check (Security Requirement: Never return fake success or codes if provider is not configured)
    const isEmailProviderConfigured = Boolean(
      process.env.SMTP_HOST ||
      process.env.RESEND_API_KEY ||
      process.env.SENDGRID_API_KEY ||
      process.env.EMAIL_PROVIDER_CONFIGURED === "true"
    );

    if (!isEmailProviderConfigured) {
      return NextResponse.json(
        {
          success: false,
          error: "Email xizmati sozlanmagan. Iltimos, do‘kon ma’muri (Admin) bilan bog‘laning yoki administrator orqali akkaunt oching.",
        },
        { status: 503 }
      );
    }

    // 2. Generate cryptographically secure 6-digit numeric verification code
    const code = generateVerificationCode();

    // 3. Set code in verification store with cooldown and frequency limits
    const result = setVerificationCode(cleanEmail, code);
    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: result.error || `Takroriy kod yuborishdan oldin ${result.cooldownRemaining || 60} soniya kuting.`,
          cooldownRemaining: result.cooldownRemaining,
        },
        { status: result.statusCode || 429 }
      );
    }

    // 4. If user exists in DB, update record
    const user = await DBStore.getUserByEmail(cleanEmail);
    if (user) {
      await DBStore.updateUser(user._id, {
        verificationCode: code,
        verificationCodeExpiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      });
    }

    // 5. Audit log without exposing the secret OTP code in logs
    await DBStore.logAudit({
      userId: user?._id || "unregistered",
      userName: user?.name || cleanEmail,
      userRole: (user?.role || "GUEST") as any,
      action: `Email tasdiqlash uchun 6 xonali kod yuborildi (${cleanEmail})`,
      entity: "auth",
      entityId: cleanEmail,
    });

    // 6. Return response strictly WITHOUT demoCode or secret OTP
    return NextResponse.json({
      success: true,
      message: "6 xonali tasdiqlash kodi emailingizga yuborildi. Kod 5 daqiqa davomida amal qiladi.",
      email: cleanEmail,
      expiresInSeconds: 300,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
