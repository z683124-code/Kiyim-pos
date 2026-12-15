"use client";

import { useEffect, useState, useRef, createContext, useContext } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Store,
  CreditCard,
  Package,
  Boxes,
  ArrowDownToLine,
  Receipt,
  BarChart3,
  UserCog,
  History,
  Settings,
  LogOut,
  ShieldCheck,
  Menu,
  X,
  Lock,
  Unlock,
  AlertTriangle,
  Eye,
  EyeOff,
  Clock,
  Tag,
  BadgePercent,
  RotateCcw,
  Trash2,
  ClipboardList,
  LineChart,
} from "lucide-react";
import { SafeUser } from "@/types";
import {
  AdminContext,
  AdminSection,
  AdminTab,
  KASSA_SUB_TABS,
  OMBOR_SUB_TABS,
  getSectionForTab,
} from "./context";
import { fetchWithAuth, startPreemptiveRefresh, stopPreemptiveRefresh } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";
import LanguageSwitcher from "@/components/LanguageSwitcher";

const INACTIVITY_LIMIT_SECONDS = 30; // 30 soniyalik qulflash

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { t } = useLanguage();
  const [user, setUser] = useState<SafeUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [currentTab, setCurrentTab] = useState<AdminTab>("kassa_analytics");
  const [pendingCount, setPendingCount] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showTestData, setShowTestData] = useState(false);
  const [demoModeInfo, setDemoModeInfo] = useState<{ active: boolean; dbPath: string | null }>({
    active: false,
    dbPath: null,
  });

  // 30 soniyalik qulflash holatlari
  const [isLocked, setIsLocked] = useState(false);
  const [secondsUntilLock, setSecondsUntilLock] = useState(INACTIVITY_LIMIT_SECONDS);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [showUnlockPassword, setShowUnlockPassword] = useState(false);
  const [unlockError, setUnlockError] = useState("");
  const [unlocking, setUnlocking] = useState(false);

  const lastActivityRef = useRef(Date.now());
  const lastHeartbeatRef = useRef(Date.now());

  const checkUser = async () => {
    try {
      const res = await fetchWithAuth("/api/auth/status", { cache: "no-store" });
      const data = await res.json();
      if (!data.success || !data.user) {
        window.location.href = "/";
        return;
      }

      // Xavfsizlik: Faqat ADMIN kirishi mumkin
      if (data.user.role !== "ADMIN") {
        if (data.user.role === "KASSIR") {
          window.location.href = "/cashier";
        } else if (data.user.role === "TOVAR_QABUL_QILUVCHI") {
          window.location.href = "/receiver";
        } else {
          window.location.href = "/";
        }
        return;
      }

      setUser(data.user);
      setDemoModeInfo({
        active: Boolean(data.demoMode),
        dbPath: data.demoDbPath || null,
      });
      if (data.adminLocked) {
        setIsLocked(true);
      }
    } catch (err) {
      console.error("Admin auth check error", err);
      window.location.href = "/";
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkUser();
    startPreemptiveRefresh();

    const handleAdminLockedEvent = () => {
      setIsLocked(true);
      setSecondsUntilLock(0);
    };
    window.addEventListener("kiyim_pos_admin_locked", handleAdminLockedEvent);

    return () => {
      stopPreemptiveRefresh();
      window.removeEventListener("kiyim_pos_admin_locked", handleAdminLockedEvent);
    };
  }, []);

  // 30 Soniyalik Harakatsizlikni Kuzatish (Inactivity Tracker)
  useEffect(() => {
    if (!user || isLocked) return;

    const resetActivity = () => {
      lastActivityRef.current = Date.now();
      setSecondsUntilLock(INACTIVITY_LIMIT_SECONDS);

      // Har 10 soniyada bir serverga heartbeat yuborish
      const now = Date.now();
      if (now - lastHeartbeatRef.current > 10000) {
        lastHeartbeatRef.current = now;
        fetch("/api/auth/admin-heartbeat", { method: "POST" }).catch(() => {});
      }
    };

    const activityEvents = ["mousemove", "keydown", "click", "scroll", "touchstart"];
    activityEvents.forEach((ev) => window.addEventListener(ev, resetActivity, { passive: true }));

    const timerInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - lastActivityRef.current) / 1000);
      const remaining = Math.max(0, INACTIVITY_LIMIT_SECONDS - elapsed);
      setSecondsUntilLock(remaining);

      if (remaining <= 0) {
        setIsLocked(true);
      }
    }, 1000);

    return () => {
      activityEvents.forEach((ev) => window.removeEventListener(ev, resetActivity));
      clearInterval(timerInterval);
    };
  }, [user, isLocked]);

  // Qulfdan chiqarish (Server-side re-authentication)
  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unlockPassword) {
      setUnlockError("Parolingizni kiriting");
      return;
    }

    setUnlocking(true);
    setUnlockError("");

    try {
      const res = await fetch("/api/auth/admin-unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: unlockPassword }),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        setUnlockError(data.error || "Kiritilgan parol noto‘g‘ri");
        return;
      }

      setIsLocked(false);
      setUnlockPassword("");
      setUnlockError("");
      lastActivityRef.current = Date.now();
      lastHeartbeatRef.current = Date.now();
      setSecondsUntilLock(INACTIVITY_LIMIT_SECONDS);
    } catch (err: any) {
      setUnlockError(err.message || "Server bilan aloqa uzildi");
    } finally {
      setUnlocking(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetchWithAuth("/api/auth/logout", { method: "POST" });
    } catch {}
    window.location.href = "/";
  };

  const lockAdminPanel = () => {
    setIsLocked(true);
    setSecondsUntilLock(0);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-sm font-medium text-slate-300">Admin boshqaruv paneli yuklanmoqda...</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  const currentSection = getSectionForTab(currentTab);

  const mainSections: {
    id: AdminSection;
    defaultTab: AdminTab;
    label: string;
    icon: any;
    badge?: number;
  }[] = [
    { id: "kassa", defaultTab: "kassa_analytics", label: t("admin.section.kassa"), icon: CreditCard },
    { id: "ombor", defaultTab: "ombor_analytics", label: t("admin.section.ombor"), icon: Boxes },
    { id: "staff", defaultTab: "staff", label: t("admin.section.staff"), icon: UserCog, badge: pendingCount },
    { id: "reports", defaultTab: "reports", label: t("admin.section.reports"), icon: BarChart3 },
    { id: "audit", defaultTab: "audit", label: t("admin.section.audit"), icon: History },
    { id: "settings", defaultTab: "settings", label: t("admin.section.settings"), icon: Settings },
  ];

  const activeSubTabs: AdminTab[] =
    currentSection === "kassa"
      ? KASSA_SUB_TABS
      : currentSection === "ombor"
      ? OMBOR_SUB_TABS
      : [];

  const getTabLabel = (tabId: AdminTab): string => {
    if (tabId === "kassa_reports") return t("admin.reports.kassa");
    return t(`admin.menu.${tabId}`);
  };

  return (
    <AdminContext.Provider
      value={{
        user,
        refreshUserData: checkUser,
        currentTab,
        setCurrentTab,
        currentSection,
        pendingCount,
        setPendingCount,
        lockAdminPanel,
        showTestData,
        setShowTestData,
      }}
    >
      <div className="min-h-screen bg-slate-100 flex flex-col md:flex-row text-slate-900 font-sans relative">
        {/* ======================================================== */}
        {/* 30 SONIYALIK QULFLANGAN ADMIN PANELI MODALI (UNCLOSABLE) */}
        {/* ======================================================== */}
        {isLocked && (
          <div className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-4">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl text-center text-white animate-in fade-in zoom-in-95 duration-200">
              <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Lock className="w-8 h-8 animate-pulse" />
              </div>

              <h2 className="text-xl font-black tracking-tight text-white mb-2">
                {t("admin.lockedTitle")}
              </h2>
              <p className="text-xs text-slate-400 mb-6 leading-relaxed">
                {t("admin.lockedDesc")}
              </p>

              <div className="bg-slate-800/80 rounded-2xl p-3 mb-6 border border-slate-700/60 flex items-center justify-between text-left">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-blue-600 flex items-center justify-center text-sm font-bold text-white shadow">
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white">{user.name}</div>
                    <div className="text-[11px] text-slate-400">{user.email || user.login}</div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30">
                  ADMIN
                </span>
              </div>

              {unlockError && (
                <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs flex items-center gap-2 text-left">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{unlockError}</span>
                </div>
              )}

              <form onSubmit={handleUnlock} className="space-y-4">
                <div className="relative text-left">
                  <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider mb-1.5">
                    Admin Paroli
                  </label>
                  <div className="relative">
                    <input
                      type={showUnlockPassword ? "text" : "password"}
                      value={unlockPassword}
                      onChange={(e) => setUnlockPassword(e.target.value)}
                      placeholder="Parolni kiriting..."
                      autoFocus
                      required
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 pr-10 transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowUnlockPassword(!showUnlockPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    >
                      {showUnlockPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={unlocking}
                  className="w-full py-3 px-4 rounded-xl font-bold text-sm bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-lg shadow-blue-600/30 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {unlocking ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <Unlock className="w-4 h-4" />
                      <span>Panelni Qulfdan Chiqarish</span>
                    </>
                  )}
                </button>
              </form>

              <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1.5 text-slate-500">
                  <Clock className="w-3.5 h-3.5" /> 30s Security Auto-Lock
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-rose-400 hover:text-rose-300 font-bold transition flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Akkauntdan chiqish</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Mobile Top Bar */}
        {demoModeInfo.active && (
          <div className="bg-amber-500 text-slate-950 px-4 py-1.5 text-xs font-bold flex items-center justify-between gap-2">
            <span>TAQDIMOT DEMO REJIMI — Production baza himoyalangan</span>
            <span className="font-mono text-[11px] opacity-85">
              {demoModeInfo.dbPath || "scratch/presentation_demo/pos_store.demo.db"}
            </span>
          </div>
        )}
        <div className="md:hidden bg-slate-900 text-white px-4 py-3 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-blue-400" />
            <span className="font-extrabold text-sm tracking-tight">KIYIM POS — ADMIN</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={lockAdminPanel}
              title="Panelni qulflash"
              className="p-1.5 rounded-lg bg-slate-800 text-amber-400 hover:bg-slate-700"
            >
              <Lock className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-1 rounded-lg text-slate-300 hover:text-white"
            >
              {sidebarOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* ADMIN ALOHIDA SIDEBAR */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-64 bg-slate-900 text-white flex flex-col transition-transform duration-200 ease-in-out md:static md:translate-x-0 ${
            sidebarOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          {/* Logo & Branding */}
          <div className="p-4 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h1 className="font-extrabold text-base tracking-tight text-white leading-tight">
                  KIYIM POS
                </h1>
                <p className="text-[11px] font-medium text-blue-400">Admin Boshqaruv Paneli</p>
              </div>
            </div>
          </div>

          {/* Admin User Card & 30s Lock Indicator */}
          <div className="p-3 mx-3 my-2 bg-slate-800/80 rounded-xl border border-slate-700/60">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center text-xs font-bold text-white shadow shrink-0">
                  {user.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{user.name}</div>
                  <div className="text-[10px] text-blue-300 font-semibold truncate">Do‘kon Egasi (Admin)</div>
                </div>
              </div>
              <button
                type="button"
                onClick={lockAdminPanel}
                title="Hozir qulflash"
                className="p-1.5 rounded-lg bg-slate-700/60 hover:bg-slate-700 text-amber-300 transition"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* 30s Security Countdown Bar */}
            <div className="bg-slate-900/60 rounded-lg px-2 py-1 flex items-center justify-between text-[10px] text-slate-400 border border-slate-800">
              <span className="flex items-center gap-1 text-slate-400">
                <Clock className="w-3 h-3 text-amber-400" />
                {t("admin.autoLock")}
              </span>
              <span className={`font-mono font-bold ${secondsUntilLock <= 5 ? "text-rose-400 animate-pulse" : "text-amber-400"}`}>
                {secondsUntilLock}s
              </span>
            </div>
          </div>

          {/* Navigation Items — 6 Main Sections */}
          <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5" data-testid="admin-sidebar-nav">
            {mainSections.map((sec) => {
              const Icon = sec.icon;
              const isActive = currentSection === sec.id;

              return (
                <button
                  key={sec.id}
                  type="button"
                  data-section={sec.id}
                  onClick={() => {
                    setCurrentTab(sec.defaultTab);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                    isActive
                      ? "bg-blue-600 text-white shadow-md shadow-blue-600/30"
                      : "text-slate-300 hover:text-white hover:bg-slate-800/60"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className={`w-4 h-4 ${isActive ? "text-white" : "text-slate-400"}`} />
                    <span>{sec.label}</span>
                  </div>

                  {sec.badge !== undefined && sec.badge > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500 text-slate-950 animate-pulse">
                      {sec.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Logout Button */}
          <div className="p-3 border-t border-slate-800">
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-rose-300 bg-rose-950/40 border border-rose-800/60 hover:bg-rose-900/60 hover:text-white transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{t("common.logoutAccount")}</span>
            </button>
          </div>
        </aside>

        {/* Backdrop for mobile */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 z-30 bg-black/50 backdrop-blur-xs md:hidden"
          />
        )}

        {/* Main Admin Content Area */}
        <main className="flex-1 flex flex-col h-screen overflow-y-auto bg-slate-50">
          <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 md:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider truncate">
                {mainSections.find((s) => s.id === currentSection)?.label || t("admin.panelTitle")}
              </span>
              <span className="text-slate-300">/</span>
              <span className="text-sm font-extrabold text-slate-900 truncate">
                {getTabLabel(currentTab)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  window.location.href = "/cashier";
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t("admin.switch.cashier")}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  window.location.href = "/receiver";
                }}
                className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <Package className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t("admin.switch.warehouse")}</span>
              </button>
              <LanguageSwitcher variant="light" />
            </div>
          </div>

          {activeSubTabs.length > 0 && (
            <div className="bg-white border-b border-slate-200 px-4 md:px-6 py-2 flex items-center gap-1.5 overflow-x-auto">
              {activeSubTabs.map((subId) => {
                const active = currentTab === subId;
                return (
                  <button
                    key={subId}
                    type="button"
                    data-subtab={subId}
                    onClick={() => setCurrentTab(subId)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                      active
                        ? currentSection === "kassa"
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "bg-purple-600 text-white shadow-xs"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                    }`}
                  >
                    {getTabLabel(subId)}
                  </button>
                );
              })}
            </div>
          )}

          {children}
        </main>
      </div>
    </AdminContext.Provider>
  );
}
