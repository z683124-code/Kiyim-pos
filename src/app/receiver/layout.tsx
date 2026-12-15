"use client";

import { useEffect, useState, createContext, useContext } from "react";
import { useRouter } from "next/navigation";
import {
  Package,
  Boxes,
  FileCheck2,
  LogOut,
  Warehouse,
  User,
  ArrowDownToLine,
  FileSpreadsheet,
} from "lucide-react";
import { SafeUser } from "@/types";
import { ReceiverContext } from "./context";
import { fetchWithAuth, startPreemptiveRefresh, stopPreemptiveRefresh } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import LanguageSwitcher from "@/components/LanguageSwitcher";

export default function ReceiverLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { t } = useLanguage();
  const [user, setUser] = useState<SafeUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentTab, setCurrentTab] = useState<"receive" | "stock" | "history">("receive");

  const checkUser = async () => {
    try {
      const res = await fetchWithAuth("/api/auth/status", { cache: "no-store" });
      const data = await res.json();
      if (!data.success || !data.user) {
        window.location.href = "/";
        return;
      }

      // Xavfsizlik: TOVAR_QABUL_QILUVCHI va ADMIN kirishi mumkin; KASSIR bloklanadi
      if (data.user.role !== "TOVAR_QABUL_QILUVCHI" && data.user.role !== "ADMIN") {
        if (data.user.role === "KASSIR") {
          window.location.href = "/cashier";
        } else {
          window.location.href = "/";
        }
        return;
      }

      setUser(data.user);
    } catch (err) {
      console.error("Receiver auth check error", err);
      window.location.href = "/";
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkUser();
    startPreemptiveRefresh();
    return () => {
      stopPreemptiveRefresh();
    };
  }, []);

  const handleLogout = async () => {
    try {
      await fetchWithAuth("/api/auth/logout", { method: "POST" });
    } catch {}
    window.location.href = "/";
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-purple-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-sm font-medium text-slate-300">Ombor moduli yuklanmoqda...</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <ReceiverContext.Provider
      value={{
        user,
        refreshUserData: checkUser,
        currentTab,
        setCurrentTab,
      }}
    >
      <div className="min-h-screen bg-slate-100 flex flex-col text-slate-900 font-sans">
        {/* TOVAR QABUL QILUVCHI ALOHIDA HEADER VA NAVIGATSIYA */}
        <header className="bg-purple-950 text-white shadow-md border-b border-purple-800 sticky top-0 z-30">
          <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            {/* Logo va Ombor Bo'limi */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-600 flex items-center justify-center text-white shadow-md shadow-purple-600/20">
                <Warehouse className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="font-extrabold text-base tracking-tight">KIYIM POS</h1>
                  <span className="text-xs bg-purple-800/80 px-2 py-0.5 rounded-full font-medium text-purple-200">
                    Ombor va Kirim
                  </span>
                </div>
                <div className="text-xs text-purple-300 flex items-center gap-1.5 mt-0.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span>Bo‘lim:</span>
                  <strong className="text-white">Markaziy Tovar Qabul Qilish</strong>
                </div>
              </div>
            </div>

            {/* Qabul Qiluvchi Navigatsiya Tugmalari */}
            <nav className="flex items-center gap-1 bg-purple-900/60 p-1 rounded-xl border border-purple-800/60">
              <button
                type="button"
                onClick={() => setCurrentTab("receive")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  currentTab === "receive"
                    ? "bg-purple-600 text-white shadow"
                    : "text-purple-200 hover:text-white hover:bg-purple-800/50"
                }`}
              >
                <ArrowDownToLine className="w-4 h-4" />
                {t("receiver.tab.receive")}
              </button>

              <button
                type="button"
                onClick={() => setCurrentTab("stock")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  currentTab === "stock"
                    ? "bg-purple-600 text-white shadow"
                    : "text-purple-200 hover:text-white hover:bg-purple-800/50"
                }`}
              >
                <Boxes className="w-4 h-4" />
                {t("receiver.tab.stock")}
              </button>

              <button
                type="button"
                onClick={() => setCurrentTab("history")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  currentTab === "history"
                    ? "bg-purple-600 text-white shadow"
                    : "text-purple-200 hover:text-white hover:bg-purple-800/50"
                }`}
              >
                <FileCheck2 className="w-4 h-4" />
                {t("receiver.tab.history")}
              </button>
            </nav>

            {/* Foydalanuvchi ma'lumoti va Chiqish */}
            <div className="flex items-center gap-3">
              {user.role === "ADMIN" && (
                <button
                  type="button"
                  onClick={() => {
                    window.location.href = "/admin";
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow transition cursor-pointer"
                >
                  ← {t("admin.switch.backToAdmin")}
                </button>
              )}
              <LanguageSwitcher variant="dark" compact />
              <div className="hidden sm:flex items-center gap-2 text-right">
                <div className="w-8 h-8 rounded-full bg-purple-800 border border-purple-600 flex items-center justify-center text-white text-xs font-bold">
                  {user.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="text-xs font-bold text-white leading-tight">{user.name}</div>
                  <div className="text-[10px] text-purple-300">{t("receiver.subtitle")}</div>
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

        {/* Asosiy Qabul Qiluvchi Kontenti */}
        <main className="flex-1 overflow-y-auto">
          {children}
        </main>
      </div>
    </ReceiverContext.Provider>
  );
}

