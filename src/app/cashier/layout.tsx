"use client";

import { useEffect, useState, createContext, useContext, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  CreditCard,
  LogOut,
  ShoppingBag,
  History,
  Wallet,
  FileText,
  User,
  ShieldAlert,
  Store,
  RotateCcw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Printer,
  X,
  PlusCircle,
  Power,
} from "lucide-react";
import { SafeUser, CashShift, XReport, ZReport, Register } from "@/types";
import { CashierContext } from "./context";
import { fetchWithAuth, startPreemptiveRefresh, stopPreemptiveRefresh } from "@/lib/api-client";
import ShiftReportModal from "@/components/ShiftReportModal";
import { useLanguage } from "@/lib/i18n/context";
import LanguageSwitcher from "@/components/LanguageSwitcher";

export default function CashierLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { t } = useLanguage();
  const [user, setUser] = useState<SafeUser | null>(null);
  const [adminRegisters, setAdminRegisters] = useState<Register[]>([]);
  const [selectedRegisterId, setSelectedRegisterId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [currentTab, setCurrentTab] = useState<"pos" | "sales" | "returns" | "balance" | "reports" | "bonus_cards">("pos");

  // Cash Shift State
  const [activeShift, setActiveShift] = useState<CashShift | null>(null);
  const [loadingShift, setLoadingShift] = useState(false);
  const [openShiftModalOpen, setOpenShiftModalOpen] = useState(false);
  const [closeShiftModalOpen, setCloseShiftModalOpen] = useState(false);

  // Open Shift Form State
  const [initialCashInput, setInitialCashInput] = useState<string>("0");
  const [openingShift, setOpeningShift] = useState(false);
  const [openShiftError, setOpenShiftError] = useState("");

  // Close Shift Form State
  const [actualCashInput, setActualCashInput] = useState<string>("");
  const [differenceNoteInput, setDifferenceNoteInput] = useState<string>("");
  const [closingShift, setClosingShift] = useState(false);
  const [closeShiftError, setCloseShiftError] = useState("");

  // Shift Report Modal State
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportData, setReportData] = useState<XReport | ZReport | CashShift | null>(null);
  const [reportType, setReportType] = useState<"X" | "Z">("X");
  const [loadingReport, setLoadingReport] = useState(false);

  const money = (val: number) => new Intl.NumberFormat("uz-UZ").format(val) + " so‘m";

  const refreshActiveShift = useCallback(async (overrideRegId?: string): Promise<CashShift | null> => {
    try {
      setLoadingShift(true);
      const regParam = overrideRegId || selectedRegisterId;
      const qs = regParam ? `status=open&registerId=${encodeURIComponent(regParam)}` : "status=open";
      const res = await fetchWithAuth(`/api/shifts?${qs}`, { cache: "no-store" });
      const data = await res.json();
      if (data.success && data.currentOpenShift) {
        setActiveShift(data.currentOpenShift);
        return data.currentOpenShift;
      } else if (data.success && Array.isArray(data.shifts) && data.shifts.length > 0 && !regParam) {
        setActiveShift(data.shifts[0]);
        return data.shifts[0];
      } else {
        setActiveShift(null);
        return null;
      }
    } catch (err) {
      console.error("Error refreshing active shift:", err);
      return null;
    } finally {
      setLoadingShift(false);
    }
  }, [selectedRegisterId]);

  const checkUser = async () => {
    try {
      const res = await fetchWithAuth("/api/auth/status", { cache: "no-store" });
      const data = await res.json();
      if (!data.success || !data.user) {
        window.location.href = "/";
        return;
      }

      // Xavfsizlik: KASSIR va ADMIN kirishi mumkin; TOVAR_QABUL_QILUVCHI bloklanadi
      if (data.user.role !== "KASSIR" && data.user.role !== "ADMIN") {
        if (data.user.role === "TOVAR_QABUL_QILUVCHI") {
          window.location.href = "/receiver";
        } else {
          window.location.href = "/";
        }
        return;
      }

      if (data.user.role === "ADMIN") {
        const regRes = await fetchWithAuth("/api/registers", { cache: "no-store" });
        const regData = await regRes.json();
        const regs: Register[] = Array.isArray(regData.registers) ? regData.registers : [];
        setAdminRegisters(regs);

        const urlParams = new URLSearchParams(window.location.search);
        const paramRegId = urlParams.get("registerId") || sessionStorage.getItem("kiyim_pos_admin_register_id") || "";
        const matched = regs.find((r) => r._id === paramRegId) || regs[0];
        if (matched) {
          setSelectedRegisterId(matched._id);
          sessionStorage.setItem("kiyim_pos_admin_register_id", matched._id);
          setUser({
            ...data.user,
            registerId: matched._id,
            registerName: matched.name,
          });
          await refreshActiveShift(matched._id);
        } else {
          setUser(data.user);
        }
      } else {
        setUser(data.user);
        await refreshActiveShift(data.user.registerId);
      }
    } catch (err) {
      console.error("Cashier auth check error", err);
      window.location.href = "/";
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkUser();
    refreshActiveShift();
    startPreemptiveRefresh();
    return () => {
      stopPreemptiveRefresh();
    };
  }, [refreshActiveShift]);

  const handleLogout = async () => {
    try {
      await fetchWithAuth("/api/auth/logout", { method: "POST" });
    } catch {}
    window.location.href = "/";
  };

  // Smenani ochish
  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setOpenShiftError("");
    const initialCash = parseFloat(initialCashInput.replace(/[^0-9.]/g, "") || "0");
    if (isNaN(initialCash) || initialCash < 0) {
      setOpenShiftError("Boshlang'ich naqd pul noto'g'ri kiritildi");
      return;
    }

    try {
      setOpeningShift(true);
      const res = await fetchWithAuth("/api/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          initialCash,
          registerId: user?.registerId,
          clientShiftId: `shf_open_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setOpenShiftError(data.error || "Smenani ochishda xatolik yuz berdi");
        return;
      }
      setActiveShift(data.shift);
      setOpenShiftModalOpen(false);
      setInitialCashInput("0");
    } catch (err: any) {
      setOpenShiftError(err.message || "Tarmoq xatosi");
    } finally {
      setOpeningShift(false);
    }
  };

  // Smenani yopish
  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setCloseShiftError("");
    if (!activeShift) return;

    const actualCash = parseFloat(actualCashInput.replace(/[^0-9.]/g, "") || "0");
    if (isNaN(actualCash) || actualCash < 0) {
      setCloseShiftError("Haqiqiy naqd pul miqdorini to'g'ri kiriting");
      return;
    }

    // Difference check
    const expected = activeShift.expectedCash || 0;
    const diff = actualCash - expected;
    if (diff !== 0 && !differenceNoteInput.trim()) {
      setCloseShiftError("Diqqat: Kassada farq (kamomad yoki ortiqcha) mavjud! Sababini kiritish majburiy.");
      return;
    }

    try {
      setClosingShift(true);
      const res = await fetchWithAuth(`/api/shifts/${activeShift._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "closeShift",
          actualCash,
          differenceNote: differenceNoteInput.trim(),
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setCloseShiftError(data.error || "Smenani yopishda xatolik yuz berdi");
        return;
      }

      setCloseShiftModalOpen(false);
      setActualCashInput("");
      setDifferenceNoteInput("");
      setActiveShift(null);

      // Show Z-Report
      if (data.zReport) {
        setReportData(data.zReport);
        setReportType("Z");
        setReportModalOpen(true);
      }
    } catch (err: any) {
      setCloseShiftError(err.message || "Tarmoq xatosi");
    } finally {
      setClosingShift(false);
    }
  };

  // X-Hisobotni olish va ko'rsatish
  const handleShowXReport = async () => {
    if (!activeShift) return;
    try {
      setLoadingReport(true);
      const res = await fetchWithAuth(`/api/shifts/${activeShift._id}/x-report`, { cache: "no-store" });
      const data = await res.json();
      if (data.success && data.report) {
        setReportData(data.report);
        setReportType("X");
        setReportModalOpen(true);
      }
    } catch (err) {
      console.error("Error fetching X report:", err);
    } finally {
      setLoadingReport(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-sm font-medium text-slate-300">Kassa terminali yuklanmoqda...</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  if (!user.registerId) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900 border border-amber-500/40 rounded-2xl p-6 text-center text-slate-200 shadow-2xl">
          <ShieldAlert className="w-16 h-16 text-amber-400 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-white mb-2">Kassa biriktirilmagan!</h2>
          <p className="text-sm text-slate-400 mb-6">
            Hurmatli <strong className="text-white">{user.name}</strong>, sizga tizim administratori tomonidan hali kassa biriktirilmagan.
            Iltimos, do‘kon administratori bilan bog‘laning.
          </p>
          <button
            onClick={handleLogout}
            className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-sm font-bold transition flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" /> Chiqish
          </button>
        </div>
      </div>
    );
  }

  const expectedCashForClosing = activeShift?.expectedCash || 0;
  const enteredActualCash = parseFloat(actualCashInput.replace(/[^0-9.]/g, "") || "0") || 0;
  const currentDiff = enteredActualCash - expectedCashForClosing;

  return (
    <CashierContext.Provider
      value={{
        user,
        refreshUserData: checkUser,
        currentTab,
        setCurrentTab,
        activeShift,
        loadingShift,
        refreshActiveShift,
        openShiftModalOpen,
        setOpenShiftModalOpen,
        closeShiftModalOpen,
        setCloseShiftModalOpen,
      }}
    >
      <div className="min-h-screen bg-slate-100 flex flex-col text-slate-900 font-sans">
        {/* KASSIR ALOHIDA HEADER VA NAVIGATSIYA */}
        <header className="bg-emerald-900 text-white shadow-md border-b border-emerald-800 sticky top-0 z-30">
          <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
            {/* Logo va Biriktirilgan Kassa */}
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500 flex items-center justify-center text-white shadow-md shadow-emerald-500/20">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-extrabold text-sm sm:text-base tracking-tight">KIYIM POS</h1>
                  <span className="text-[10px] bg-emerald-700/80 px-2 py-0.5 rounded-full font-bold text-emerald-200">
                    Kassir Paneli
                  </span>
                </div>
                <div className="text-[11px] text-emerald-200 flex items-center gap-1.5 mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span>Kassa:</span>
                  <strong className="text-white bg-emerald-800/80 px-1.5 py-0.2 rounded font-bold">
                    {user.registerName || user.registerId}
                  </strong>
                </div>
              </div>
            </div>

            {/* Smena Holati Indikatori va Amallar */}
            <div className="flex items-center gap-2">
              {activeShift ? (
                <div className="flex items-center gap-2 bg-emerald-950/80 border border-emerald-700/80 rounded-xl px-3 py-1.5 text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping"></span>
                    <span className="text-emerald-200 font-semibold hidden md:inline">Smena:</span>
                    <strong className="text-white font-extrabold">{activeShift.shiftNumber}</strong>
                  </div>

                  <div className="hidden lg:flex items-center gap-1 text-[11px] text-emerald-300 border-l border-emerald-800 pl-2">
                    <Clock className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{new Date(activeShift.openedAt).toLocaleTimeString("uz-UZ", { hour: "2-digit", minute: "2-digit" })}</span>
                  </div>

                  {/* X-Hisobot tugmasi */}
                  <button
                    type="button"
                    onClick={handleShowXReport}
                    disabled={loadingReport}
                    className="ml-1 px-2.5 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                    title="Oraliq X-Hisobotni ko'rish va chop etish"
                  >
                    <FileText className="w-3.5 h-3.5 text-emerald-200" />
                    <span>X-Hisobot</span>
                  </button>

                  {/* Smenani yopish tugmasi */}
                  <button
                    type="button"
                    onClick={() => {
                      setActualCashInput(String(activeShift.expectedCash || 0));
                      setDifferenceNoteInput("");
                      setCloseShiftError("");
                      setCloseShiftModalOpen(true);
                    }}
                    className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-[11px] font-black transition flex items-center gap-1 cursor-pointer"
                    title="Kassa smenasini yopish (Z-Hisobot)"
                  >
                    <Power className="w-3.5 h-3.5" />
                    <span>Smenani yopish</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 bg-rose-950/80 border border-rose-800 rounded-xl px-3 py-1.5 text-xs">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span>
                  <span className="text-rose-200 font-semibold">Smena yopiq</span>
                  <button
                    type="button"
                    onClick={() => {
                      setInitialCashInput("0");
                      setOpenShiftError("");
                      setOpenShiftModalOpen(true);
                    }}
                    className="ml-1 px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg text-[11px] font-black transition flex items-center gap-1 cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>Smenani ochish</span>
                  </button>
                </div>
              )}
            </div>

            {/* Kassir Navigatsiya Tugmalari */}
            <nav className="flex items-center gap-1 bg-emerald-950/60 p-1 rounded-xl border border-emerald-800/60">
              <button
                type="button"
                onClick={() => setCurrentTab("pos")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  currentTab === "pos"
                    ? "bg-emerald-600 text-white shadow"
                    : "text-emerald-200 hover:text-white hover:bg-emerald-800/50"
                }`}
              >
                <ShoppingBag className="w-4 h-4" />
                {t("cashier.tab.pos")}
              </button>

              <button
                type="button"
                onClick={() => setCurrentTab("sales")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  currentTab === "sales"
                    ? "bg-emerald-600 text-white shadow"
                    : "text-emerald-200 hover:text-white hover:bg-emerald-800/50"
                }`}
              >
                <History className="w-4 h-4" />
                {t("cashier.tab.sales")}
              </button>

              <button
                type="button"
                onClick={() => setCurrentTab("returns")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  currentTab === "returns"
                    ? "bg-rose-600 text-white shadow"
                    : "text-emerald-200 hover:text-white hover:bg-emerald-800/50"
                }`}
              >
                <RotateCcw className="w-4 h-4" />
                {t("cashier.tab.returns")}
              </button>

              <button
                type="button"
                onClick={() => setCurrentTab("balance")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  currentTab === "balance"
                    ? "bg-emerald-600 text-white shadow"
                    : "text-emerald-200 hover:text-white hover:bg-emerald-800/50"
                }`}
              >
                <Wallet className="w-4 h-4" />
                {t("cashier.tab.balance")}
              </button>

              <button
                type="button"
                onClick={() => setCurrentTab("reports")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  currentTab === "reports"
                    ? "bg-emerald-600 text-white shadow"
                    : "text-emerald-200 hover:text-white hover:bg-emerald-800/50"
                }`}
              >
                <FileText className="w-4 h-4" />
                {t("cashier.tab.reports")}
              </button>

              <button
                type="button"
                onClick={() => setCurrentTab("bonus_cards")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  currentTab === "bonus_cards"
                    ? "bg-amber-500 text-slate-950 shadow"
                    : "text-amber-200 hover:text-white hover:bg-emerald-800/50"
                }`}
              >
                <CreditCard className="w-4 h-4" />
                BONUS KARTALAR
              </button>
            </nav>

            {/* Foydalanuvchi ma'lumoti va Chiqish */}
            <div className="flex items-center gap-3">
              {user.role === "ADMIN" && (
                <>
                  {adminRegisters.length > 0 && (
                    <select
                      value={selectedRegisterId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        const found = adminRegisters.find((r) => r._id === nextId);
                        if (found) {
                          setSelectedRegisterId(found._id);
                          sessionStorage.setItem("kiyim_pos_admin_register_id", found._id);
                          setUser({ ...user, registerId: found._id, registerName: found.name });
                          refreshActiveShift(found._id);
                        }
                      }}
                      className="bg-emerald-900 border border-emerald-700 text-white text-xs font-bold rounded-lg px-2.5 py-1.5 cursor-pointer"
                      title="Kassani tanlash"
                    >
                      {adminRegisters.map((r) => (
                        <option key={r._id} value={r._id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      window.location.href = "/admin";
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow transition cursor-pointer"
                  >
                    ← {t("admin.switch.backToAdmin")}
                  </button>
                </>
              )}
              <LanguageSwitcher variant="dark" compact />
              <div className="hidden xl:flex items-center gap-2 text-right">
                <div className="w-8 h-8 rounded-full bg-emerald-800 border border-emerald-600 flex items-center justify-center text-white text-xs font-bold">
                  {user.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="text-xs font-bold text-white leading-tight">{user.name}</div>
                  <div className="text-[10px] text-emerald-300">Kassir</div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-rose-200 bg-rose-950/60 border border-rose-800/80 hover:bg-rose-900/80 hover:text-white transition cursor-pointer"
                title={t("common.logout")}
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">{t("common.logout")}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Asosiy Kassa Kontenti */}
        <main className="flex-1 overflow-y-auto">{children}</main>

        {/* ======================================================== */}
        {/* 1. SMENANI OCHISH MODALI */}
        {/* ======================================================== */}
        {openShiftModalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                    <Power className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-slate-900">Kassa Smenasini Ochish</h3>
                    <p className="text-xs text-slate-500">Kassir: {user.name} | Kassa: {user.registerName || user.registerId}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenShiftModalOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {openShiftError && (
                <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{openShiftError}</span>
                </div>
              )}

              <form onSubmit={handleOpenShift} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Kassadagi Boshlang‘ich Naqd Pul (so‘m)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    value={initialCashInput}
                    onChange={(e) => setInitialCashInput(e.target.value)}
                    placeholder="0"
                    autoFocus
                    required
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-xl text-lg font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    G‘aladonda smena boshida mavjud bo‘lgan naqd pul (mayda pullar) summasini kiriting.
                  </p>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setOpenShiftModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 transition cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="submit"
                    disabled={openingShift}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {openingShift ? "Ochilmoqda..." : "Smenani Boshlash"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* 2. SMENANI YOPISH (Z-HISOBOT) MODALI */}
        {/* ======================================================== */}
        {closeShiftModalOpen && activeShift && (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
                    <Power className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base text-slate-900">Smenani Yopish (Z-Hisobot)</h3>
                    <p className="text-xs text-slate-500">Smena №: {activeShift.shiftNumber} | Kassir: {activeShift.cashierName}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCloseShiftModalOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {closeShiftError && (
                <div className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{closeShiftError}</span>
                </div>
              )}

              {/* Tizim hisobi qisqacha kartasi */}
              <div className="mt-4 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs space-y-1.5">
                <div className="flex justify-between text-slate-600">
                  <span>Boshlang‘ich naqd:</span>
                  <span className="font-bold text-slate-800">{money(activeShift.initialCash)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Naqd sotuvlar:</span>
                  <span className="font-bold text-emerald-700">+{money(activeShift.cashSalesAmount)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Naqd qaytarishlar:</span>
                  <span className="font-bold text-rose-700">-{money(activeShift.cashReturnsAmount || 0)}</span>
                </div>
                <div className="pt-1.5 border-t border-slate-200 flex justify-between font-extrabold text-slate-900 text-sm">
                  <span>Kassada Kutilayotgan Naqd:</span>
                  <span className="text-blue-700">{money(expectedCashForClosing)}</span>
                </div>
              </div>

              <form onSubmit={handleCloseShift} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Haqiqiy Sanalgan Naqd Pul (so‘m)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    value={actualCashInput}
                    onChange={(e) => setActualCashInput(e.target.value)}
                    placeholder="0"
                    autoFocus
                    required
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-xl text-lg font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white"
                  />
                </div>

                {/* Jonli Farq Indikatori */}
                <div
                  className={`p-3 rounded-xl border text-xs flex items-center justify-between font-bold ${
                    currentDiff === 0
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : currentDiff < 0
                      ? "bg-rose-50 border-rose-200 text-rose-800"
                      : "bg-amber-50 border-amber-200 text-amber-900"
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    {currentDiff === 0 ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-rose-600" />
                    )}
                    <span>
                      {currentDiff === 0
                        ? "Hisob to‘liq to‘g‘ri (0 so‘m farq)"
                        : currentDiff < 0
                        ? `Kamomad aniqlandi: ${money(Math.abs(currentDiff))}`
                        : `Ortiqcha mablag‘: +${money(currentDiff)}`}
                    </span>
                  </div>
                  <span>{currentDiff > 0 ? `+${money(currentDiff)}` : money(currentDiff)}</span>
                </div>

                {/* Farq bo'lsa majburiy izoh */}
                {currentDiff !== 0 && (
                  <div>
                    <label className="block text-xs font-bold text-rose-700 uppercase tracking-wider mb-1.5">
                      Farq Sababi (Majburiy) *
                    </label>
                    <textarea
                      value={differenceNoteInput}
                      onChange={(e) => setDifferenceNoteInput(e.target.value)}
                      placeholder="Farq qayerdan kelib chiqqanini tushuntiring..."
                      rows={2}
                      required
                      className="w-full px-3 py-2 bg-rose-50/50 border border-rose-300 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                  </div>
                )}

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCloseShiftModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 transition cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="submit"
                    disabled={closingShift || (currentDiff !== 0 && !differenceNoteInput.trim())}
                    className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {closingShift ? "Yopilmoqda..." : "Smenani Yopish va Z-Hisobot Chiqarish"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ======================================================== */}
        {/* 3. X / Z HISOBOT TERMAL MODALI */}
        {/* ======================================================== */}
        <ShiftReportModal
          isOpen={reportModalOpen}
          onClose={() => setReportModalOpen(false)}
          report={reportData}
          reportType={reportType}
        />
      </div>
    </CashierContext.Provider>
  );
}
