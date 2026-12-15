"use client";

import { useEffect, useState } from "react";
import {
  ShieldCheck,
  UserCheck,
  CreditCard,
  Package,
  Lock,
  User as UserIcon,
  Phone,
  Mail,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Store,
  ArrowRight,
  Sparkles,
} from "lucide-react";
import { SafeUser, UserRole } from "@/types";
import { useLanguage } from "@/lib/i18n/context";
import LanguageSwitcher from "@/components/LanguageSwitcher";

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

export default function AuthPage() {
  const { t } = useLanguage();
  // App initialization state
  const [loading, setLoading] = useState(true);
  const [hasAdmin, setHasAdmin] = useState(false);
  const [currentUser, setCurrentUser] = useState<SafeUser | null>(null);
  const [demoModeInfo, setDemoModeInfo] = useState<{ active: boolean; dbPath: string | null }>({
    active: false,
    dbPath: null,
  });

  // Auth mode: default "login" (public register is restricted to Admin)
  const [authMode, setAuthMode] = useState<"register" | "login" | "verify">("login");

  // Email Verification fields
  const [verifyEmail, setVerifyEmail] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [codeExpiresIn, setCodeExpiresIn] = useState(0);
  const [demoCodeHint, setDemoCodeHint] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);

  // Register form fields
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPhone, setRegPhone] = useState("+998 ");
  const [regRole, setRegRole] = useState<UserRole>("ADMIN");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Login form fields
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Status & Feedback
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Check current session
  useEffect(() => {
    async function checkStatus() {
      try {
        const res = await fetch("/api/auth/status", { cache: "no-store" });
        const data = await res.json();
        if (data.success) {
          setDemoModeInfo({
            active: Boolean(data.demoMode),
            dbPath: data.demoDbPath || null,
          });
          const adminExists = data.userCount > 0;
          setHasAdmin(adminExists);
          if (!adminExists) {
            setAuthMode("register"); // Tizimda hali Admin bo'lmasa, birinchi Adminni ro'yxatdan o'tkazish
          } else {
            setAuthMode("login");
          }
          if (data.user) {
            setCurrentUser(data.user);
            if (data.user.role === "ADMIN") {
              window.location.href = "/admin";
              return;
            } else if (data.user.role === "KASSIR") {
              window.location.href = "/cashier";
              return;
            } else if (data.user.role === "TOVAR_QABUL_QILUVCHI") {
              window.location.href = "/receiver";
              return;
            }
          }
        }
      } catch (err) {
        console.error("Status check failed", err);
      } finally {
        setLoading(false);
      }
    }
    checkStatus();
  }, []);

  // Cooldown countdown timer for OTP resend
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleSendVerificationCode = async (targetEmail?: string) => {
    const emailToSend = targetEmail || verifyEmail || regEmail;
    if (!emailToSend || !EMAIL_REGEX.test(emailToSend.trim())) {
      setErrorMsg("Iltimos, to‘g‘ri email manzilini kiriting!");
      return;
    }
    setErrorMsg("");
    setSuccessMsg("");
    setIsVerifying(true);
    try {
      const res = await fetch("/api/auth/send-verification-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailToSend.trim().toLowerCase() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "Kod yuborishda xatolik yuz berdi");
        if (data.retryAfter) setCooldown(data.retryAfter);
        return;
      }
      setCodeSent(true);
      setVerifyEmail(emailToSend.trim().toLowerCase());
      setCooldown(data.cooldown || 60);
      setCodeExpiresIn(data.expiresIn || 300);
      if (data.demoCode) {
        setDemoCodeHint(data.demoCode);
      }
      setSuccessMsg(`6 xonali tasdiqlash kodi ${emailToSend} manziliga yuborildi! (Amal qilish muddati: 5 daqiqa)`);
    } catch (err: any) {
      setErrorMsg(err.message || "Server bilan aloqa uzildi");
    } finally {
      setIsVerifying(false);
    }
  };

  const handleConfirmVerificationCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyCode.trim() || verifyCode.trim().length !== 6) {
      setErrorMsg("Iltimos, 6 xonali tasdiqlash kodini to‘liq kiriting");
      return;
    }
    setErrorMsg("");
    setSuccessMsg("");
    setIsVerifying(true);
    try {
      const res = await fetch("/api/auth/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: verifyEmail.trim().toLowerCase(),
          code: verifyCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "Kod noto‘g‘ri yoki muddati tugagan");
        return;
      }
      setSuccessMsg("Email muvaffaqiyatli tasdiqlandi! Endi tizimga bemalol kirishingiz mumkin.");
      setVerifyCode("");
      setDemoCodeHint("");
    } catch (err: any) {
      setErrorMsg(err.message || "Server bilan aloqa uzildi");
    } finally {
      setIsVerifying(false);
    }
  };

  // Handle Registration
  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (!regName.trim() || regName.trim().length < 2) {
      setErrorMsg("Ism va familiyangizni to‘liq kiriting (kamida 2 belgi)");
      return;
    }
    if (!regEmail.trim() || !EMAIL_REGEX.test(regEmail.trim())) {
      setErrorMsg("To‘g‘ri email manzilini kiriting (masalan: foydalanuvchi@mail.uz)");
      return;
    }
    const cleanPhoneDigits = regPhone.replace(/\D/g, "");
    if (cleanPhoneDigits.length < 9) {
      setErrorMsg("Telefon raqamingizni to‘liq kiriting (kamida 9 ta raqam)");
      return;
    }
    if (regPassword.length < 8) {
      setErrorMsg("Xavfsizlik talabi: Parol kamida 8 belgidan iborat bo‘lishi kerak");
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setErrorMsg("Kiritilgan parollar bir-biriga mos kelmadi");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: regName.trim(),
          email: regEmail.trim().toLowerCase(),
          phone: regPhone.trim(),
          role: regRole,
          password: regPassword,
          confirmPassword: regConfirmPassword,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "Ro‘yxatdan o‘tishda xatolik yuz berdi");
        return;
      }

      setSuccessMsg("Muvaffaqiyatli ro‘yxatdan o‘tdingiz! Yo‘naltirilmoqda...");
      const target =
        data.redirectTo ||
        (data.user?.role === "ADMIN"
          ? "/admin"
          : data.user?.role === "KASSIR"
          ? "/cashier"
          : "/receiver");
      window.location.href = target;
    } catch (err: any) {
      setErrorMsg(err.message || "Server bilan aloqa uzildi");
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Login
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (!loginUsername.trim() || !loginPassword) {
      setErrorMsg("Email yoki telefon raqamingiz va parolni to‘liq kiriting");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          login: loginUsername.trim(),
          password: loginPassword,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "Email/telefon raqami yoki parol noto‘g‘ri");
        return;
      }

      setSuccessMsg("Tizimga muvaffaqiyatli kirdingiz! Yo‘naltirilmoqda...");
      const target =
        data.redirectTo ||
        (data.user?.role === "ADMIN"
          ? "/admin"
          : data.user?.role === "KASSIR"
          ? "/cashier"
          : "/receiver");
      window.location.href = target;
    } catch (err: any) {
      setErrorMsg(err.message || "Server bilan aloqa uzildi");
    } finally {
      setSubmitting(false);
    }
  };

  // Fill quick demo account
  const fillDemo = (identifier: string, pass: string) => {
    setAuthMode("login");
    setLoginUsername(identifier);
    setLoginPassword(pass);
    setErrorMsg("");
    setSuccessMsg("");
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900 text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-sm font-medium text-slate-300">Tizim holati tekshirilmoqda...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-slate-100 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-end mb-3">
          <LanguageSwitcher variant="dark" />
        </div>
        {demoModeInfo.active && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs flex items-center justify-between gap-2">
            <span className="font-bold flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              {t("common.demoMode")}
            </span>
            <span className="font-mono text-[10px] text-amber-300/90 truncate">
              {demoModeInfo.dbPath || "scratch/presentation_demo/pos_store.demo.db"}
            </span>
          </div>
        )}
        {/* Brand Header */}
        <div className="flex items-center justify-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-violet-500 flex items-center justify-center text-white shadow-xl shadow-blue-500/20">
            <Store className="w-7 h-7" />
          </div>
          <div className="text-left">
            <h1 className="text-2xl font-black tracking-tight text-white flex items-center gap-2">
              KIYIM POS
              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30">
                PRO 2026
              </span>
            </h1>
            <p className="text-xs text-slate-400 font-medium">
              {t("auth.subtitle")}
            </p>
          </div>
        </div>

        {/* Tab Toggle: Login / Verification (Public Register is restricted when Admin exists) */}
        <div className={`mt-8 grid ${hasAdmin ? "grid-cols-2" : "grid-cols-3"} rounded-xl bg-slate-900/90 p-1 border border-slate-800 shadow-inner`}>
          {!hasAdmin && (
            <button
              type="button"
              onClick={() => {
                setAuthMode("register");
                setErrorMsg("");
                setSuccessMsg("");
              }}
              className={`py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                authMode === "register"
                  ? "bg-blue-600 text-white shadow-md shadow-blue-600/30"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {t("auth.registerTab")}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setAuthMode("login");
              setErrorMsg("");
              setSuccessMsg("");
            }}
            className={`py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer ${
              authMode === "login"
                ? "bg-blue-600 text-white shadow-md shadow-blue-600/30"
                : "text-slate-400 hover:text-white"
            }`}
          >
            {t("auth.loginTab")}
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode("verify");
              setErrorMsg("");
              setSuccessMsg("");
            }}
            className={`py-2 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer ${
              authMode === "verify"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/30"
                : "text-slate-400 hover:text-white"
            }`}
          >
            {t("auth.verifyTab")}
          </button>
        </div>

        {/* Main Card */}
        <div className="mt-6 bg-slate-800/90 border border-slate-700/80 backdrop-blur-xl rounded-2xl shadow-2xl p-6 sm:p-8">
          {/* Notifications */}
          {errorMsg && (
            <div className="mb-5 flex items-start gap-3 p-4 rounded-xl bg-red-500/15 border border-red-500/30 text-red-300 text-sm animate-fadeIn">
              <AlertCircle className="w-5 h-5 flex-shrink-0 text-red-400 mt-0.5" />
              <div className="leading-relaxed">{errorMsg}</div>
            </div>
          )}

          {successMsg && (
            <div className="mb-5 flex items-start gap-3 p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-sm animate-fadeIn">
              <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-400 mt-0.5" />
              <div className="leading-relaxed">{successMsg}</div>
            </div>
          )}

          {/* 1. REGISTER FORM (ONLY VISIBLE IF NO ADMIN EXISTS) */}
          {authMode === "register" && !hasAdmin && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div className="border-b border-slate-700/70 pb-3 mb-2">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-blue-400" />
                  Yangi hisob yaratish
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Unikal email va telefoningizni kiritib, rolingizni tanlang.
                </p>
              </div>

              {/* 1. Ism va familiya */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  1. Ism va Familiya <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <UserIcon className="w-5 h-5" />
                  </div>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Masalan: Jamshid Raximov"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm transition"
                  />
                </div>
              </div>

              {/* 2. Email manzili (Unikal) */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  2. Email Manzili (Unikal) <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Mail className="w-5 h-5" />
                  </div>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="admin@kiyimpos.uz"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm transition"
                  />
                </div>
              </div>

              {/* 3. Telefon raqami (Unikal) */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  3. Telefon Raqami (Unikal) <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Phone className="w-5 h-5" />
                  </div>
                  <input
                    type="text"
                    required
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="+998 90 123 45 67"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm transition"
                  />
                </div>
              </div>

              {/* 4. Rolni tanlash */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  4. Rolni tanlash <span className="text-red-400">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {/* ADMIN */}
                  <label
                    className={`cursor-pointer rounded-xl p-3 border text-center transition flex flex-col items-center gap-1 ${
                      regRole === "ADMIN"
                        ? "bg-blue-600/20 border-blue-500 text-white shadow-sm ring-1 ring-blue-500"
                        : "bg-slate-900/60 border-slate-700 text-slate-400 hover:border-slate-600"
                    }`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value="ADMIN"
                      checked={regRole === "ADMIN"}
                      onChange={() => setRegRole("ADMIN")}
                      className="sr-only"
                    />
                    <ShieldCheck className="w-5 h-5 text-blue-400" />
                    <span className="text-xs font-bold">ADMIN</span>
                    <span className="text-[10px] text-slate-400">Do‘kon egasi</span>
                  </label>

                  {/* KASSIR */}
                  <label
                    className={`cursor-pointer rounded-xl p-3 border text-center transition flex flex-col items-center gap-1 ${
                      regRole === "KASSIR"
                        ? "bg-emerald-600/20 border-emerald-500 text-white shadow-sm ring-1 ring-emerald-500"
                        : "bg-slate-900/60 border-slate-700 text-slate-400 hover:border-slate-600"
                    }`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value="KASSIR"
                      checked={regRole === "KASSIR"}
                      onChange={() => setRegRole("KASSIR")}
                      className="sr-only"
                    />
                    <CreditCard className="w-5 h-5 text-emerald-400" />
                    <span className="text-xs font-bold">KASSIR</span>
                    <span className="text-[10px] text-emerald-400 font-medium">Darhol kirish</span>
                  </label>

                  {/* TOVAR QABUL QILUVCHI */}
                  <label
                    className={`cursor-pointer rounded-xl p-3 border text-center transition flex flex-col items-center gap-1 ${
                      regRole === "TOVAR_QABUL_QILUVCHI"
                        ? "bg-purple-600/20 border-purple-500 text-white shadow-sm ring-1 ring-purple-500"
                        : "bg-slate-900/60 border-slate-700 text-slate-400 hover:border-slate-600"
                    }`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value="TOVAR_QABUL_QILUVCHI"
                      checked={regRole === "TOVAR_QABUL_QILUVCHI"}
                      onChange={() => setRegRole("TOVAR_QABUL_QILUVCHI")}
                      className="sr-only"
                    />
                    <Package className="w-5 h-5 text-purple-400" />
                    <span className="text-xs font-bold">QABUL QILUVCHI</span>
                    <span className="text-[10px] text-purple-400 font-medium">Darhol kirish</span>
                  </label>
                </div>

                {hasAdmin && regRole === "ADMIN" && (
                  <p className="mt-2 text-[11px] text-amber-400 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                    Tizimda Admin mavjud. Yangi Admin faqat mavjud Admin tomonidan tayinlanadi.
                  </p>
                )}
                {regRole !== "ADMIN" && (
                  <p className="mt-2 text-[11px] text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
                    Ro‘yxatdan o‘tgach, hech qanday kutishsiz darhol o‘z ishchi oynangiz ochiladi.
                  </p>
                )}
              </div>

              {/* 5. Yangi parol (Kamida 8 belgi) */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  5. Yangi parol (Kamida 8 belgi) <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Lock className="w-5 h-5" />
                  </div>
                  <input
                    type={showRegPassword ? "text" : "password"}
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Kamida 8 ta belgi..."
                    className="w-full pl-10 pr-10 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword(!showRegPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* 6. Parolni qayta kiriting */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  6. Parolni qayta kiriting <span className="text-red-400">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Lock className="w-5 h-5" />
                  </div>
                  <input
                    type={showRegPassword ? "text" : "password"}
                    required
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="Parolni takrorlang"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm transition"
                  />
                </div>
              </div>

              {/* 7. Register tugmasi */}
              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-4 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:ring-offset-slate-900 shadow-lg shadow-blue-600/30 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {submitting ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <span>Ro‘yxatdan o‘tish (Register)</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* 2. LOGIN FORM */}
          {authMode === "login" && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="border-b border-slate-700/70 pb-3 mb-2">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Lock className="w-5 h-5 text-indigo-400" />
                  Mavjud akkaunt bilan kirish
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Email yoki telefon raqamingiz orqali tizimga kiring.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Email yoki Telefon raqami
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <UserIcon className="w-5 h-5" />
                  </div>
                  <input
                    type="text"
                    required
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    placeholder="Masalan: kassir@kiyimpos.uz yoki admin@kiyimpos.uz"
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                  Parol
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <Lock className="w-5 h-5" />
                  </div>
                  <input
                    type={showLoginPassword ? "text" : "password"}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Parolingizni kiriting"
                    className="w-full pl-10 pr-10 py-2.5 bg-slate-900/80 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-sm transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword(!showLoginPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-4 flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-slate-900 shadow-lg shadow-indigo-600/30 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {submitting ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <span>Tizimga kirish</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
              {hasAdmin && (
                <p className="text-center text-xs text-slate-400 mt-4">
                  Yangi xodimlar (Kassir va Tovar qabul qiluvchi) hisobi faqat do‘kon ma'muri (Admin) tomonidan ochiladi.
                </p>
              )}
            </form>
          )}

          {/* 3. EMAIL VERIFICATION FORM (6-XONALI KOD) */}
          {authMode === "verify" && (
            <div className="space-y-4">
              <div className="border-b border-slate-700/70 pb-3 mb-2">
                <h2 className="text-lg font-bold text-white flex items-center gap-2">
                  <Mail className="w-5 h-5 text-indigo-400" />
                  Email manzilini 6 xonali kod bilan tasdiqlash
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Xavfsizlik talablariga muvofiq, emailingizga 5 daqiqalik bir martalik kod yuboriladi.
                </p>
              </div>

              {/* Step 1: Email kiritish va kod yuborish */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  Email manzili
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      type="email"
                      value={verifyEmail}
                      onChange={(e) => setVerifyEmail(e.target.value)}
                      placeholder="admin@kiyimpos.uz yoki emailingiz"
                      className="w-full pl-9 pr-3 py-2 bg-slate-900/80 border border-slate-700 rounded-xl text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 text-xs sm:text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={isVerifying || cooldown > 0}
                    onClick={() => handleSendVerificationCode()}
                    className="px-3 sm:px-4 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed transition shrink-0 cursor-pointer"
                  >
                    {cooldown > 0 ? `${cooldown}s kuting` : "Kod yuborish"}
                  </button>
                </div>
                {demoCodeHint && (
                  <div className="p-2.5 rounded-lg bg-indigo-950/60 border border-indigo-700/50 text-[11px] text-indigo-300 flex items-center justify-between">
                    <span>Demo rejimdagi tasdiqlash kodi:</span>
                    <span className="font-mono font-black text-amber-300 text-sm tracking-widest bg-indigo-900/80 px-2 py-0.5 rounded">
                      {demoCodeHint}
                    </span>
                  </div>
                )}
              </div>

              {/* Step 2: 6 xonali kodni kiritish va tasdiqlash */}
              <form onSubmit={handleConfirmVerificationCode} className="space-y-3 pt-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                    6 xonali tasdiqlash kodi
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="123456"
                    className="w-full text-center tracking-[0.5em] font-mono text-xl py-3 bg-slate-900/80 border border-slate-700 rounded-xl text-white placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Kod faqat 5 daqiqa davomida amal qiladi. Maksimal urinishlar: 5 ta.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={isVerifying || verifyCode.length !== 6}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-lg shadow-emerald-600/30 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isVerifying ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Kodni tekshirish va tasdiqlash</span>
                    </>
                  )}
                </button>
              </form>
            </div>
          )}

          {/* Quick Demo Fast-Test Switcher */}
          <div className="mt-6 pt-5 border-t border-slate-700/60">
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              Tezkor sinov akkauntlari (1-bosishda kiritish):
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => fillDemo("admin@kiyimpos.uz", "admin123456")}
                className="p-2 rounded-lg bg-blue-900/40 border border-blue-700/50 hover:bg-blue-800/60 text-left transition cursor-pointer"
              >
                <div className="font-bold text-blue-300">Admin</div>
                <div className="text-[10px] text-slate-400">admin@kiyimpos.uz</div>
              </button>

              <button
                type="button"
                onClick={() => fillDemo("kassir@kiyimpos.uz", "kassir123456")}
                className="p-2 rounded-lg bg-emerald-900/40 border border-emerald-700/50 hover:bg-emerald-800/60 text-left transition cursor-pointer"
              >
                <div className="font-bold text-emerald-300">Kassir</div>
                <div className="text-[10px] text-slate-400">kassir@kiyimpos.uz</div>
              </button>

              <button
                type="button"
                onClick={() => fillDemo("ombor@kiyimpos.uz", "ombor123456")}
                className="p-2 rounded-lg bg-purple-900/40 border border-purple-700/50 hover:bg-purple-800/60 text-left transition cursor-pointer"
              >
                <div className="font-bold text-purple-300">Qabul qiluvchi</div>
                <div className="text-[10px] text-slate-400">ombor@kiyimpos.uz</div>
              </button>
            </div>
          </div>
        </div>

        <p className="mt-6 text-center text-xs text-slate-500">
          KIYIM POS © 2026. Uchta mutlaqo alohida ishchi interfeysi va xavfsiz RBAC tizimi.
        </p>
      </div>
    </div>
  );
}
