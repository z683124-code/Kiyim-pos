
"use client";

import { useEffect, useState, useMemo } from "react";
import {
  LayoutDashboard,
  Store,
  CreditCard,
  Users,
  Package,
  Boxes,
  ArrowDownToLine,
  Receipt,
  BarChart3,
  UserCog,
  History,
  Settings,
  Plus,
  Pencil,
  Trash2,
  Lock,
  Unlock,
  CheckCircle2,
  AlertCircle,
  Search,
  Filter,
  Eye,
  Download,
  Shirt,
  DollarSign,
  TrendingUp,
  AlertTriangle,
  Printer,
  Sparkles,
  Tag,
  BadgePercent,
  Percent,
  ToggleLeft,
  ToggleRight,
  ShieldCheck,
  Check,
  RotateCcw,
  ClipboardList,
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  FileSpreadsheet,
  X,
  Clock,
  LineChart,
  Award,
} from "lucide-react";
import {
  Product,
  Sale,
  GoodsReceipt,
  Register,
  SafeUser,
  AuditLog,
  StoreSettings,
  UserRole,
  Discount,
  ReturnRecord,
  WriteOffRecord,
  InventoryLedgerEntry,
  WriteOffReason,
  ReturnStockCondition,
  CashShift,
  AnalyticsSummary,
} from "@/types";
import { useAdmin, AdminTab } from "./context";
import { money as formatMoney, formatDateTime as fmtDateTime, formatDate as fmtDate } from "@/lib/format";
import { fetchWithAuth } from "@/lib/api-client";
import BarcodePrintModal from "@/components/BarcodePrintModal";
import ShiftReportModal from "@/components/ShiftReportModal";
import { generateEAN13Barcode } from "@/lib/barcode";
import { useLanguage } from "@/lib/i18n/context";
import LanguageSwitcher from "@/components/LanguageSwitcher";

export default function AdminPage() {
  const { t, locale } = useLanguage();
  const money = (n: number | undefined | null) => formatMoney(n, locale);
  const formatDate = (d: string | undefined | null) => fmtDate(d, locale);
  const formatDateTime = (d: string | undefined | null) => fmtDateTime(d, locale);
  const { user, currentTab, setCurrentTab, setPendingCount, showTestData, setShowTestData } = useAdmin();
  const [auditSearch, setAuditSearch] = useState("");
  const [auditRoleFilter, setAuditRoleFilter] = useState<string>("ALL");
  const [reportDateFrom, setReportDateFrom] = useState("");
  const [reportDateTo, setReportDateTo] = useState("");

  // Core Data
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [registers, setRegisters] = useState<Register[]>([]);
  const [goodsReceipts, setGoodsReceipts] = useState<GoodsReceipt[]>([]);
  const [printingProduct, setPrintingProduct] = useState<Product | null>(null);
  const [staff, setStaff] = useState<SafeUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [settings, setSettings] = useState<StoreSettings>({
    storeName: "KIYIM STORE",
    lowStockThreshold: 5,
    showReceiptModal: true,
    currency: "so‘m",
  });

  // Stage 7: Kassa Smenalari va Analitika State
  const [shifts, setShifts] = useState<CashShift[]>([]);
  const [selectedShiftForReport, setSelectedShiftForReport] = useState<CashShift | null>(null);
  const [showShiftReportModal, setShowShiftReportModal] = useState(false);
  const [shiftFilterRegister, setShiftFilterRegister] = useState("ALL");
  const [shiftFilterStatus, setShiftFilterStatus] = useState<"ALL" | "open" | "closed">("ALL");

  const [analyticsPeriod, setAnalyticsPeriod] = useState<"today" | "week" | "month" | "all">("month");
  const [analyticsData, setAnalyticsData] = useState<AnalyticsSummary | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  // Product Modals
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prodForm, setProdForm] = useState({
    name: "",
    sku: "",
    barcode: "",
    category: "Futbolka",
    size: "M",
    color: "Qora",
    price: 120000,
    cost: 70000,
    stock: 10,
    minStock: 5,
    allowDiscount: true,
  });

  // Discounts State
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [discountHistory, setDiscountHistory] = useState<any[]>([]);
  const [discountSubTab, setDiscountSubTab] = useState<"active" | "limits" | "history">("active");
  const [showAddDiscountModal, setShowAddDiscountModal] = useState(false);
  const [editingDiscount, setEditingDiscount] = useState<Discount | null>(null);
  const [discountForm, setDiscountForm] = useState<{
    name: string;
    code: string;
    type: "PERCENT" | "FIXED";
    value: number;
    minOrderAmount: number;
    maxDiscountAmount: number;
    isActive: boolean;
  }>({
    name: "",
    code: "",
    type: "PERCENT",
    value: 10,
    minOrderAmount: 0,
    maxDiscountAmount: 0,
    isActive: true,
  });
  const [cashierLimits, setCashierLimits] = useState({
    allowCashierDiscount: false,
    maxCashierDiscountPercent: 10,
    maxCashierDiscountFixed: 50000,
  });

  // Register Modal
  const [showAddRegisterModal, setShowAddRegisterModal] = useState(false);
  const [regForm, setRegForm] = useState({ name: "", code: "", description: "" });

  // Staff Modals
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);
  const [staffForm, setStaffForm] = useState({
    name: "",
    email: "",
    phone: "",
    role: "KASSIR" as UserRole,
    registerId: "",
    password: "",
    confirmPassword: "",
  });
  const [showStaffPassword, setShowStaffPassword] = useState(false);

  // Approving Staff Modal
  const [approvingCashier, setApprovingCashier] = useState<SafeUser | null>(null);
  const [assignedRegForApproval, setAssignedRegForApproval] = useState("reg_1");

  // Receipt & Details Modal
  const [selectedReceipt, setSelectedReceipt] = useState<GoodsReceipt | null>(null);
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);

  // Returns, Write-Offs & Ledger State
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [writeOffs, setWriteOffs] = useState<WriteOffRecord[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<InventoryLedgerEntry[]>([]);
  const [ledgerStats, setLedgerStats] = useState<any>(null);
  const [selectedReturn, setSelectedReturn] = useState<ReturnRecord | null>(null);
  const [selectedWriteOff, setSelectedWriteOff] = useState<WriteOffRecord | null>(null);

  // Write-off form modal
  const [showAddWriteOffModal, setShowAddWriteOffModal] = useState(false);
  const [writeOffProductId, setWriteOffProductId] = useState("");
  const [writeOffQty, setWriteOffQty] = useState(1);
  const [writeOffReason, setWriteOffReason] = useState<WriteOffReason>("NUQSON");
  const [writeOffNote, setWriteOffNote] = useState("");
  const [submittingWriteOff, setSubmittingWriteOff] = useState(false);

  // Filters for ledger & returns
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState("all");
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [returnSearch, setReturnSearch] = useState("");
  const [returnMethodFilter, setReturnMethodFilter] = useState("all");

  // Filters
  const [salesRegisterFilter, setSalesRegisterFilter] = useState("all");
  const [productSearch, setProductSearch] = useState("");
  const [productCategoryFilter, setProductCategoryFilter] = useState("all");

  // Fetch all admin data
  const fetchData = async () => {
    try {
      setLoading(true);
      const [pRes, sRes, rRes, gRes, uRes, aRes, settRes, dRes, hRes, retRes, woRes, ledRes, shfRes, anRes] =
        await Promise.all([
          fetchWithAuth("/api/products"),
          fetchWithAuth(`/api/sales?includeTest=${showTestData}`),
          fetchWithAuth("/api/registers"),
          fetchWithAuth("/api/goods-receipts"),
          fetchWithAuth("/api/users"),
          fetchWithAuth("/api/audit-logs"),
          fetchWithAuth("/api/settings"),
          fetchWithAuth("/api/discounts"),
          fetchWithAuth("/api/discounts/history"),
          fetchWithAuth(`/api/returns?includeTest=${showTestData}`),
          fetchWithAuth("/api/write-offs"),
          fetchWithAuth("/api/inventory/ledger"),
          fetchWithAuth(`/api/shifts?includeTest=${showTestData}`),
          fetchWithAuth(`/api/analytics?period=month&includeTest=${showTestData}`),
        ]);

      const [pData, sData, rData, gData, uData, aData, settData, dData, hData, retData, woData, ledData, shfData, anData] =
        await Promise.all([
          pRes.json(),
          sRes.json(),
          rRes.json(),
          gRes.json(),
          uRes.json(),
          aRes.json(),
          settRes.json(),
          dRes.json(),
          hRes.json(),
          retRes.json(),
          woRes.json(),
          ledRes.json(),
          shfRes.json(),
          anRes.json(),
        ]);

      if (pData.success) setProducts(pData.products || []);
      if (sData.success) setSales(sData.sales || []);
      if (rData.success) setRegisters(rData.registers || []);
      if (gData.success) setGoodsReceipts(gData.goodsReceipts || []);
      if (uData.success) {
        const usersList: SafeUser[] = uData.users || [];
        setStaff(usersList);
        // Calculate pending registrations
        const pending = usersList.filter((u) => u.isPendingApproval);
        setPendingCount(pending.length);
      }
      if (aData.success) setAuditLogs(aData.logs || []);
      if (settData.success && settData.settings) {
        setSettings(settData.settings);
        setCashierLimits({
          allowCashierDiscount: settData.settings.allowCashierDiscount ?? false,
          maxCashierDiscountPercent: settData.settings.maxCashierDiscountPercent ?? 10,
          maxCashierDiscountFixed: settData.settings.maxCashierDiscountFixed ?? 50000,
        });
      }
      if (dData.success) setDiscounts(dData.discounts || []);
      if (hData.success) setDiscountHistory(hData.history || []);
      if (retData.success) setReturns(retData.returns || []);
      if (woData.success) setWriteOffs(woData.writeOffs || []);
      if (ledData.success) {
        setLedgerEntries(ledData.entries || []);
        setLedgerStats(ledData.stats || null);
      }
      if (shfData.success) setShifts(shfData.shifts || []);
      if (anData.success) setAnalyticsData(anData.summary || null);
    } catch (err: any) {
      console.error("Error loading admin data", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchAnalytics = async (period: "today" | "week" | "month" | "all") => {
    try {
      setLoadingAnalytics(true);
      const res = await fetchWithAuth(`/api/analytics?period=${period}&includeTest=${showTestData}`, { cache: "no-store" });
      const data = await res.json();
      if (data.success && data.summary) {
        setAnalyticsData(data.summary);
      }
    } catch (err) {
      console.error("Error fetching analytics", err);
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const handlePeriodChange = (period: "today" | "week" | "month" | "all") => {
    setAnalyticsPeriod(period);
    fetchAnalytics(period);
  };

  useEffect(() => {
    fetchData();
  }, [showTestData]);

  // Flash message helper
  const showNotice = (msg: string, isError = false) => {
    if (isError) {
      setErrorMessage(msg);
      setStatusMessage("");
    } else {
      setStatusMessage(msg);
      setErrorMessage("");
    }
    setTimeout(() => {
      setStatusMessage("");
      setErrorMessage("");
    }, 4000);
  };

  // Analytics & Stats
  const todayStr = new Date().toISOString().slice(0, 10);
  const todaySales = useMemo(() => sales.filter((s) => s.createdAt.startsWith(todayStr)), [sales, todayStr]);

  const todayRevenue = useMemo(() => todaySales.reduce((acc, s) => acc + s.total, 0), [todaySales]);
  const allTimeRevenue = useMemo(() => sales.reduce((acc, s) => acc + s.total, 0), [sales]);

  const filteredShifts = useMemo(() => {
    return shifts.filter((s) => {
      const matchReg = shiftFilterRegister === "ALL" || s.registerId === shiftFilterRegister;
      const matchStat = shiftFilterStatus === "ALL" || s.status === shiftFilterStatus;
      return matchReg && matchStat;
    });
  }, [shifts, shiftFilterRegister, shiftFilterStatus]);

  const topByQty = useMemo(() => {
    return [...(analyticsData?.topSellingProducts || [])]
      .sort((a, b) => b.soldQty - a.soldQty)
      .slice(0, 5);
  }, [analyticsData]);

  const topByProfit = useMemo(() => {
    return [...(analyticsData?.topSellingProducts || [])]
      .sort((a, b) => b.profit - a.profit)
      .slice(0, 5);
  }, [analyticsData]);

  const totalStockValuation = useMemo(
    () => products.reduce((acc, p) => acc + p.stock * p.price, 0),
    [products]
  );
  const totalCostValuation = useMemo(
    () => products.reduce((acc, p) => acc + p.stock * p.cost, 0),
    [products]
  );
  const estimatedGrossProfit = useMemo(() => {
    return sales.reduce((acc, s) => {
      // Approximate gross profit: items total price - items total cost
      const saleCost = s.items.reduce((cSum, it) => {
        const pr = products.find((p) => p._id === it.productId);
        return cSum + (pr ? pr.cost * it.qty : it.price * 0.6 * it.qty);
      }, 0);
      return acc + (s.total - saleCost);
    }, 0);
  }, [sales, products]);

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stock <= (settings.lowStockThreshold || 5)),
    [products, settings.lowStockThreshold]
  );

  // Grouped Staff
  const pendingStaff = useMemo(() => staff.filter((u) => u.isPendingApproval), [staff]);
  const cashiersList = useMemo(() => staff.filter((u) => u.role === "KASSIR" && !u.isPendingApproval), [staff]);
  const receiversList = useMemo(
    () => staff.filter((u) => u.role === "TOVAR_QABUL_QILUVCHI" && !u.isPendingApproval),
    [staff]
  );

  // ================= ACTIONS =================

  // Approve Pending User
  const handleApproveUser = async (userToApprove: SafeUser, regId?: string) => {
    try {
      const res = await fetchWithAuth(`/api/users/${userToApprove._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isPendingApproval: false,
          registerId: regId || userToApprove.registerId,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice(data.error || "Tasdiqlashda xatolik", true);
        return;
      }
      showNotice(`${userToApprove.name} muvaffaqiyatli tasdiqlandi!`);
      setApprovingCashier(null);
      fetchData();
    } catch (err: any) {
      showNotice(err.message, true);
    }
  };

  // Block / Unblock User
  const handleToggleBlock = async (targetUser: SafeUser) => {
    try {
      const res = await fetchWithAuth(`/api/users/${targetUser._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isBlocked: !targetUser.isBlocked }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice(data.error || "Xatolik", true);
        return;
      }
      showNotice(`${targetUser.name} holati o‘zgartirildi`);
      fetchData();
    } catch (err: any) {
      showNotice(err.message, true);
    }
  };

  // Toggle Cross-Register Return Permission for Cashier
  const handleToggleCrossRegisterReturn = async (targetUser: SafeUser) => {
    try {
      const res = await fetchWithAuth(`/api/users/${targetUser._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ canCrossRegisterReturn: !targetUser.canCrossRegisterReturn }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice(data.error || "Xatolik", true);
        return;
      }
      showNotice(`${targetUser.name} uchun kassalararo qaytarish huquqi o‘zgartirildi`);
      fetchData();
    } catch (err: any) {
      showNotice(err.message, true);
    }
  };

  // Delete User
  const handleDeleteUser = async (targetId: string, name: string) => {
    if (!confirm(`Haqiqatan ham "${name}" xodimini o‘chirmoqchimisiz?`)) return;
    try {
      const res = await fetchWithAuth(`/api/users/${targetId}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice(data.error || "O‘chirishda xatolik", true);
        return;
      }
      showNotice(`Xodim ${name} o‘chirildi`);
      fetchData();
    } catch (err: any) {
      showNotice(err.message, true);
    }
  };

  // Create Staff Directly
  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffForm.name || staffForm.name.trim().length < 2) {
      showNotice("Ism va familiyani to‘liq kiriting (kamida 2 ta belgi)", true);
      return;
    }
    const cleanEmail = (staffForm.email || "").trim().toLowerCase();
    const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      showNotice("Iltimos, to‘g‘ri formatdagi haqiqiy email manzilini kiriting (masalan: kassir@kiyimpos.uz)", true);
      return;
    }
    const cleanDigits = (staffForm.phone || "").replace(/\D/g, "");
    if (!staffForm.phone || cleanDigits.length < 9) {
      showNotice("Telefon raqamini to‘liq kiriting (kamida 9 ta raqam)", true);
      return;
    }
    if (!staffForm.password || staffForm.password.length < 8) {
      showNotice("Xavfsizlik talabi: Parol kamida 8 ta belgidan iborat bo‘lishi kerak", true);
      return;
    }
    if (staffForm.password !== staffForm.confirmPassword) {
      showNotice("Kiritilgan parollar bir-biriga mos kelmadi", true);
      return;
    }
    try {
      const res = await fetchWithAuth("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...staffForm,
          email: cleanEmail,
          login: cleanEmail,
          phone: staffForm.phone.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice(data.error || "Xodim yaratishda xatolik", true);
        return;
      }
      showNotice(`Yangi xodim ${staffForm.name} muvaffaqiyatli yaratildi!`);
      setShowAddStaffModal(false);
      setStaffForm({
        name: "",
        email: "",
        phone: "",
        role: "KASSIR",
        registerId: registers[0]?._id || "reg_1",
        password: "",
        confirmPassword: "",
      });
      fetchData();
    } catch (err: any) {
      showNotice(err.message, true);
    }
  };

  // Create Register
  const handleCreateRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetchWithAuth("/api/registers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(regForm),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice(data.error || "Kassa qo‘shishda xatolik", true);
        return;
      }
      showNotice(`Kassa ${regForm.name} yaratildi!`);
      setShowAddRegisterModal(false);
      setRegForm({ name: "", code: "", description: "" });
      fetchData();
    } catch (err: any) {
      showNotice(err.message, true);
    }
  };

  // Generate Unique Barcode
  const handleGenerateBarcode = async () => {
    try {
      const res = await fetchWithAuth("/api/products/generate-barcode", { method: "POST" });
      const data = await res.json();
      if (data.success && data.barcode) {
        setProdForm((prev) => ({ ...prev, barcode: data.barcode }));
        showNotice(`Yangi EAN-13 shtrix-kod yaratildi: ${data.barcode}`);
      } else {
        const fallback = generateEAN13Barcode();
        setProdForm((prev) => ({ ...prev, barcode: fallback }));
        showNotice(`Yangi shtrix-kod yaratildi: ${fallback}`);
      }
    } catch {
      const fallback = generateEAN13Barcode();
      setProdForm((prev) => ({ ...prev, barcode: fallback }));
      showNotice(`Yangi shtrix-kod yaratildi: ${fallback}`);
    }
  };

  // Add / Edit Product
  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingProduct) {
        const res = await fetchWithAuth(`/api/products/${editingProduct._id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(prodForm),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          showNotice(data.error || "Mahsulotni yangilashda xatolik", true);
          return;
        }
        showNotice(`Mahsulot yangilandi!`);
      } else {
        const res = await fetchWithAuth("/api/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(prodForm),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          showNotice(data.error || "Mahsulot qo‘shishda xatolik", true);
          return;
        }
        showNotice(`Yangi mahsulot qo‘shildi!`);
      }

      setShowAddProductModal(false);
      setEditingProduct(null);
      fetchData();
    } catch (err: any) {
      showNotice(err.message, true);
    }
  };

  // Delete Product
  const handleDeleteProduct = async (prodId: string, name: string) => {
    if (!confirm(`"${name}" mahsulotini o‘chirishni tasdiqlaysizmi?`)) return;
    try {
      const res = await fetchWithAuth(`/api/products/${prodId}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice(data.error || "O‘chirishda xatolik", true);
        return;
      }
      showNotice(`Mahsulot o‘chirildi`);
      fetchData();
    } catch (err: any) {
      showNotice(err.message, true);
    }
  };

  // Save Settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetchWithAuth("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice(data.error || "Sozlamalarni saqlashda xatolik", true);
        return;
      }
      showNotice("Do‘kon sozlamalari muvaffaqiyatli saqlandi!");
    } catch (err: any) {
      showNotice(err.message, true);
    }
  };

  // Add / Edit Discount
  const handleSaveDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        name: discountForm.name.trim(),
        code: discountForm.code ? discountForm.code.trim().toUpperCase() : undefined,
        type: discountForm.type,
        value: Number(discountForm.value),
        minOrderAmount: Number(discountForm.minOrderAmount) || 0,
        maxDiscountAmount: Number(discountForm.maxDiscountAmount) || 0,
        isActive: discountForm.isActive,
      };

      if (editingDiscount) {
        const res = await fetchWithAuth(`/api/discounts/${editingDiscount._id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          showNotice(data.error || "Chegirmani yangilashda xatolik", true);
          return;
        }
        showNotice("Chegirma muvaffaqiyatli yangilandi!");
      } else {
        const res = await fetchWithAuth("/api/discounts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          showNotice(data.error || "Chegirma yaratishda xatolik", true);
          return;
        }
        showNotice("Yangi chegirma muvaffaqiyatli yaratildi!");
      }

      setShowAddDiscountModal(false);
      setEditingDiscount(null);
      fetchData();
    } catch (err: any) {
      showNotice(err.message, true);
    }
  };

  // Toggle Discount Active
  const handleToggleDiscountActive = async (d: Discount) => {
    try {
      const res = await fetchWithAuth(`/api/discounts/${d._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !d.isActive }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice(data.error || "Chegirma holatini o‘zgartirishda xatolik", true);
        return;
      }
      showNotice(`"${d.name}" chegirmasi ${!d.isActive ? "yoqildi" : "o‘chirildi"}!`);
      fetchData();
    } catch (err: any) {
      showNotice(err.message, true);
    }
  };

  // Delete Discount
  const handleDeleteDiscount = async (d: Discount) => {
    if (!confirm(`"${d.name}" chegirmasini butunlay o‘chirishni tasdiqlaysizmi?`)) return;
    try {
      const res = await fetchWithAuth(`/api/discounts/${d._id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice(data.error || "Chegirmani o‘chirishda xatolik", true);
        return;
      }
      showNotice(`"${d.name}" chegirmasi o‘chirildi`);
      fetchData();
    } catch (err: any) {
      showNotice(err.message, true);
    }
  };

  // Save Cashier Discount Limits
  const handleSaveCashierLimits = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetchWithAuth("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allowCashierDiscount: Boolean(cashierLimits.allowCashierDiscount),
          maxCashierDiscountPercent: Math.max(0, Math.min(100, Number(cashierLimits.maxCashierDiscountPercent) || 0)),
          maxCashierDiscountFixed: Math.max(0, Number(cashierLimits.maxCashierDiscountFixed) || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice(data.error || "Cheklovlarni saqlashda xatolik", true);
        return;
      }
      showNotice("Kassirlar uchun chegirma qoidalari muvaffaqiyatli saqlandi!");
      fetchData();
    } catch (err: any) {
      showNotice(err.message, true);
    }
  };

  // Filtered sales
  const filteredSales = useMemo(() => {
    if (salesRegisterFilter === "all") return sales;
    return sales.filter((s) => s.registerId === salesRegisterFilter);
  }, [sales, salesRegisterFilter]);

  // Create Write-Off
  const handleCreateWriteOff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!writeOffProductId) {
      showNotice("Mahsulotni tanlang!", true);
      return;
    }
    const targetProd = products.find((p) => p._id === writeOffProductId);
    if (!targetProd) {
      showNotice("Mahsulot topilmadi!", true);
      return;
    }
    if (writeOffQty <= 0) {
      showNotice("Miqdor 1 dan kam bo‘lmasligi kerak!", true);
      return;
    }
    if (targetProd.stock < writeOffQty) {
      showNotice(`Omborda yetarli qoldiq yo‘q (Mavjud: ${targetProd.stock} dona)!`, true);
      return;
    }

    setSubmittingWriteOff(true);
    try {
      const clientWriteOffId = `wo_cli_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const res = await fetchWithAuth("/api/write-offs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientWriteOffId,
          reason: writeOffReason,
          generalNote: writeOffNote.trim() || undefined,
          items: [
            {
              productId: targetProd._id,
              quantity: writeOffQty,
              reason: writeOffReason,
              note: writeOffNote.trim() || undefined,
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice(data.error || "Hisobdan chiqarishda xatolik yuz berdi", true);
        return;
      }

      showNotice(`Mahsulot hisobdan chiqarildi (${data.writeOff.writeOffNumber})`);
      setShowAddWriteOffModal(false);
      setWriteOffProductId("");
      setWriteOffQty(1);
      setWriteOffNote("");
      fetchData();
    } catch (err: any) {
      showNotice(err.message || "Server bilan aloqa uzildi", true);
    } finally {
      setSubmittingWriteOff(false);
    }
  };

  // Filtered Returns
  const filteredReturns = useMemo(() => {
    return returns.filter((r) => {
      const q = returnSearch.toLowerCase().trim();
      const matchesSearch =
        !q ||
        r.returnNumber.toLowerCase().includes(q) ||
        (r.saleReceiptNumber && r.saleReceiptNumber.toLowerCase().includes(q)) ||
        (r.receiptNumber && r.receiptNumber.toLowerCase().includes(q)) ||
        (r.cashierName && r.cashierName.toLowerCase().includes(q));
      const matchesMethod = returnMethodFilter === "all" || r.refundMethod === returnMethodFilter;
      return matchesSearch && matchesMethod;
    });
  }, [returns, returnSearch, returnMethodFilter]);

  // Filtered Ledger Entries
  const filteredLedger = useMemo(() => {
    return ledgerEntries.filter((e) => {
      const matchesType = ledgerTypeFilter === "all" || e.movementType === ledgerTypeFilter;
      const q = ledgerSearch.toLowerCase().trim();
      const matchesSearch =
        !q ||
        e.productName.toLowerCase().includes(q) ||
        e.sku.toLowerCase().includes(q) ||
        (e.barcode && e.barcode.toLowerCase().includes(q)) ||
        (e.referenceId && e.referenceId.toLowerCase().includes(q)) ||
        (e.userName && e.userName.toLowerCase().includes(q));
      return matchesType && matchesSearch;
    });
  }, [ledgerEntries, ledgerTypeFilter, ledgerSearch]);

  // Categories breakdown
  const categoriesList = useMemo(() => {
    const catMap = new Map<string, { count: number; stock: number; costVal: number; retailVal: number }>();
    for (const p of products) {
      const cat = p.category || "Boshqa";
      const existing = catMap.get(cat) || { count: 0, stock: 0, costVal: 0, retailVal: 0 };
      existing.count += 1;
      existing.stock += p.stock;
      existing.costVal += p.stock * p.cost;
      existing.retailVal += p.stock * p.price;
      catMap.set(cat, existing);
    }
    return Array.from(catMap.entries()).map(([name, data]) => ({
      name,
      ...data,
      margin: data.retailVal - data.costVal,
    }));
  }, [products]);

  // Filtered products list
  const filteredProducts = useMemo(() => {
    let list = products;
    if (productCategoryFilter !== "all") {
      list = list.filter((p) => p.category === productCategoryFilter);
    }
    const s = productSearch.toLowerCase().trim();
    if (!s) return list;
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(s) ||
        p.sku.toLowerCase().includes(s) ||
        p.barcode.includes(s) ||
        p.color.toLowerCase().includes(s) ||
        p.size.toLowerCase().includes(s)
    );
  }, [products, productSearch, productCategoryFilter]);

  return (
    <div className="flex-1 p-4 md:p-6 space-y-6 max-w-[1700px] mx-auto w-full">
      {/* Top Notification Alerts */}
      {statusMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold flex items-center gap-2 shadow-sm animate-fadeIn">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-300 text-red-800 text-xs font-bold flex items-center gap-2 shadow-sm animate-fadeIn">
          <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
          {errorMessage}
        </div>
      )}

      {/* Test Data Isolation & Toggle Bar */}
      <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700">
            <Filter className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-900 flex items-center gap-2">
              <span>Biznes Ma’lumotlari Filtrlash Rejimi</span>
              {showTestData ? (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase bg-amber-100 text-amber-800 border border-amber-300">
                  ⚠️ Test Rejimi Faol (Test ma'lumotlari qo‘shilgan)
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  ✓ Toza Biznes Rejimi (Faqat haqiqiy ma'lumotlar)
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              {showTestData
                ? "Barcha haqiqiy va test savdolari, test smenalari va test qaytarishlari hisobotlarda ko‘rsatilmoqda."
                : "Standart holat: test savdolari va test smenalari hisobotlardan chiqarilgan. Haqiqiy moliyaviy ko‘rsatkichlar ko‘rsatilmoqda."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <label className="text-xs font-bold text-slate-700 cursor-pointer select-none" htmlFor="toggle-test-data">
            Test ma'lumotlarini ham ko'rsatish:
          </label>
          <button
            id="toggle-test-data"
            type="button"
            onClick={() => setShowTestData(!showTestData)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              showTestData ? "bg-amber-500" : "bg-slate-300"
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                showTestData ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>
      </div>

      {/* KASSA STATISTIKASI VA ANALITIKASI (Alohida Kassa Ko'rsatkichlari) */}
      {currentTab === "kassa_analytics" && (
        <div className="space-y-5" data-testid="kassa-analytics-view">
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-emerald-600" />
                {t("admin.kassa.title")}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{t("admin.kassa.subtitle")}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="bg-slate-100 p-1 rounded-xl flex text-xs font-bold border border-slate-200">
                {(["today", "week", "month", "all"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handlePeriodChange(p)}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                      analyticsPeriod === p ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {p === "today" ? t("common.today") : p === "week" ? "7 kun" : p === "month" ? "30 kun" : t("common.all")}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => window.open(`/api/excel/export?type=sales&includeTest=${showTestData}`, "_blank")}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {t("common.exportExcel")}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t("admin.kassa.grossSales")}</div>
              <div className="text-xl font-black text-slate-900 mt-1.5">{money(analyticsData?.grossRevenue || allTimeRevenue)}</div>
              <div className="text-[11px] text-slate-400 mt-1">{analyticsData?.totalSalesCount ?? sales.length} ta chek</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-xs">
              <div className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">{t("admin.kassa.netRevenue")}</div>
              <div className="text-xl font-black text-emerald-900 mt-1.5">{money(analyticsData?.netRevenue || allTimeRevenue)}</div>
              <div className="text-[11px] text-rose-600 mt-1">Qaytarish: -{money(analyticsData?.totalReturnsAmount || 0)}</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t("admin.kassa.avgCheck")}</div>
              <div className="text-xl font-black text-slate-900 mt-1.5">
                {money(
                  (analyticsData?.totalSalesCount || sales.length) > 0
                    ? Math.round((analyticsData?.grossRevenue || allTimeRevenue) / (analyticsData?.totalSalesCount || sales.length))
                    : 0
                )}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">{t("admin.menu.sales")}</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t("admin.kassa.openShifts")}</div>
              <div className="text-xl font-black text-blue-700 mt-1.5">{shifts.filter((s) => s.status === "open").length}</div>
              <div className="text-[11px] text-slate-400 mt-1">Jami smenalar: {shifts.length}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900 mb-3">{t("admin.kassa.byRegister")}</h3>
              <div className="space-y-2.5">
                {registers.map((r) => {
                  const regSales = sales.filter((s) => s.registerId === r._id);
                  const regSum = regSales.reduce((acc, s) => acc + s.total, 0);
                  return (
                    <div key={r._id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div>
                        <div className="text-xs font-bold text-slate-900">{r.name}</div>
                        <div className="text-[11px] text-slate-500">{regSales.length} ta sotuv</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-extrabold text-emerald-700">{money(regSum)}</span>
                        <button
                          type="button"
                          onClick={() => (window.location.href = `/cashier?registerId=${encodeURIComponent(r._id)}`)}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                        >
                          {t("admin.switch.enterRegister")} →
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs">
              <h3 className="text-sm font-bold text-slate-900 mb-3">{t("admin.kassa.byPayment")}</h3>
              <div className="space-y-2 text-xs">
                {["Naqd", "Plastik karta", "Click", "Payme", "Aralash to‘lov"].map((pm) => {
                  const sum = sales
                    .filter((s) => s.paymentType === pm || (pm === "Naqd" && s.paymentType === "Naqd pul"))
                    .reduce((acc, s) => acc + s.total, 0);
                  return (
                    <div key={pm} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                      <span className="font-semibold text-slate-700">{pm}</span>
                      <span className="font-extrabold text-slate-900">{money(sum)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* KASSA HISOBOTLARI SUB-TAB */}
      {currentTab === "kassa_reports" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-emerald-600" />
            {t("admin.reports.kassa")}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => window.open(`/api/excel/export?type=shifts&includeTest=${showTestData}`, "_blank")}
              className="p-4 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-left flex items-center justify-between cursor-pointer"
            >
              <div>
                <div className="text-xs font-bold text-slate-900">Kassa Smenalari (Z-hisobot)</div>
                <div className="text-[11px] text-slate-500">Excel eksport</div>
              </div>
              <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
            </button>
            <button
              type="button"
              onClick={() => window.open(`/api/excel/export?type=sales&includeTest=${showTestData}`, "_blank")}
              className="p-4 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-left flex items-center justify-between cursor-pointer"
            >
              <div>
                <div className="text-xs font-bold text-slate-900">Barcha Sotuvlar</div>
                <div className="text-[11px] text-slate-500">Excel eksport</div>
              </div>
              <FileSpreadsheet className="w-5 h-5 text-blue-600" />
            </button>
            <button
              type="button"
              onClick={() => window.open(`/api/excel/export?type=returns&includeTest=${showTestData}`, "_blank")}
              className="p-4 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-left flex items-center justify-between cursor-pointer"
            >
              <div>
                <div className="text-xs font-bold text-slate-900">Qaytarishlar (Vozvrat)</div>
                <div className="text-[11px] text-slate-500">Excel eksport</div>
              </div>
              <FileSpreadsheet className="w-5 h-5 text-rose-600" />
            </button>
          </div>
        </div>
      )}

      {/* OMBOR STATISTIKASI, KIRIM VA FOYDA (Alohida Ombor Ko'rsatkichlari) */}
      {currentTab === "ombor_analytics" && (
        <div className="space-y-5" data-testid="ombor-analytics-view">
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Boxes className="w-5 h-5 text-purple-600" />
                {t("admin.ombor.title")}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">{t("admin.ombor.subtitle")}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => (window.location.href = "/receiver")}
                className="px-3.5 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                {t("admin.switch.warehouse")} →
              </button>
              <button
                type="button"
                onClick={() => window.open("/api/excel/export?type=inventory", "_blank")}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {t("common.exportExcel")}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t("admin.ombor.costValuation")}</div>
              <div className="text-xl font-black text-slate-900 mt-1.5">
                {money(products.reduce((acc, p) => acc + p.cost * p.stock, 0))}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {products.reduce((acc, p) => acc + p.stock, 0)} {t("common.pcs")} ({products.length} SKU)
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t("admin.ombor.retailValuation")}</div>
              <div className="text-xl font-black text-purple-800 mt-1.5">{money(totalStockValuation)}</div>
              <div className="text-[11px] text-slate-400 mt-1">
                {t("admin.stats.lowStock")}: {products.filter((p) => p.stock <= (settings.lowStockThreshold || 5)).length}
              </div>
            </div>

            {/* Strictly separated: Expected Margin on unsold inventory */}
            <div className="bg-amber-50/50 p-4 rounded-2xl border border-amber-200 shadow-xs">
              <div className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">{t("admin.ombor.expectedMargin")}</div>
              <div className="text-xl font-black text-amber-950 mt-1.5">
                {money(products.reduce((acc, p) => acc + (p.price - p.cost) * p.stock, 0))}
              </div>
              <div className="text-[10px] text-amber-700 mt-1">{t("admin.ombor.expectedMarginHint")}</div>
            </div>

            {/* Strictly separated: Realized Gross Profit from actual sales */}
            <div className="bg-emerald-50/50 p-4 rounded-2xl border border-emerald-200 shadow-xs">
              <div className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">{t("admin.ombor.realizedProfit")}</div>
              <div className="text-xl font-black text-emerald-950 mt-1.5">
                {money(analyticsData?.grossProfit ?? estimatedGrossProfit)}
              </div>
              <div className="text-[10px] text-emerald-700 mt-1">{t("admin.ombor.realizedProfitHint")}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase">{t("admin.ombor.intakeDocs")}</div>
              <div className="text-2xl font-black text-slate-900 mt-1">{goodsReceipts.length} ta</div>
              <div className="text-[11px] text-slate-500 mt-1">{t("admin.ombor.intakeStats")}</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase">{t("admin.ombor.intakeUnits")}</div>
              <div className="text-2xl font-black text-purple-700 mt-1">
                {goodsReceipts.reduce((acc, g) => acc + (g.totalItems || 0), 0)} {t("common.pcs")}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Qiymati: {money(goodsReceipts.reduce((acc, g) => acc + (g.items || []).reduce((s, it) => s + (it.qty || 0) * (it.costPrice || 0), 0), 0))}
              </div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase">{t("admin.ombor.writeOffTotal")}</div>
              <div className="text-2xl font-black text-rose-700 mt-1">
                {money(writeOffs.reduce((acc, w) => acc + (w.totalCostAmount || 0), 0))}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">{writeOffs.length} ta dalolatnoma</div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 1: UMUMIY STATISTIKA */}
      {currentTab === "stats" && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">{t("admin.menu.stats")}</h2>
              <p className="text-xs text-slate-500 mt-0.5">Do‘konning barcha asosiy moliyaviy va ombor ko‘rsatkichlari</p>
            </div>
            <button
              type="button"
              onClick={fetchData}
              className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-bold shadow-xs transition cursor-pointer"
            >
              Ma’lumotlarni yangilash
            </button>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-bold uppercase tracking-wider">
                <span>Bugungi Tushum</span>
                <DollarSign className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-2xl font-extrabold text-emerald-700 mt-2">{money(todayRevenue)}</div>
              <div className="text-[11px] text-slate-400 mt-1">{todaySales.length} ta chek amalga oshirildi</div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-bold uppercase tracking-wider">
                <span>Umumiy Savdo</span>
                <TrendingUp className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-2xl font-extrabold text-slate-900 mt-2">{money(allTimeRevenue)}</div>
              <div className="text-[11px] text-slate-400 mt-1">Jami {sales.length} ta xarid</div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-bold uppercase tracking-wider">
                <span>Ombor Qiymati (Sotuvda)</span>
                <Boxes className="w-4 h-4 text-purple-600" />
              </div>
              <div className="text-2xl font-extrabold text-purple-900 mt-2">{money(totalStockValuation)}</div>
              <div className="text-[11px] text-slate-400 mt-1">
                Tannarx bo‘yicha: {money(totalCostValuation)}
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between text-slate-500 text-xs font-bold uppercase tracking-wider">
                <span>Kam Qolgan Tovarlar</span>
                <AlertTriangle className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-extrabold text-amber-600 mt-2">{lowStockProducts.length} ta</div>
              <div className="text-[11px] text-slate-400 mt-1">Chegara: {settings.lowStockThreshold} donadan kam</div>
            </div>
          </div>

          {/* Quick Info & Pending Approvals banner if any */}
          {pendingStaff.length > 0 && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center font-bold">
                  {pendingStaff.length}
                </div>
                <div>
                  <h4 className="text-xs font-bold text-amber-900">
                    Tasdiqlash kutilayotgan yangi ro‘yxatdan o‘tgan xodimlar mavjud!
                  </h4>
                  <p className="text-[11px] text-amber-700">
                    Xavfsizlik qoidalariga ko‘ra, ularning tizimga kirishini Admin tasdiqlashi lozim.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCurrentTab("staff")}
                className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
              >
                Xodimlarni ko‘rish va tasdiqlash
              </button>
            </div>
          )}

          {/* Two column grid: Active Registers & Low Stock */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Kassalar holati */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <Store className="w-4 h-4 text-blue-600" />
                  Kassalar Holati
                </h3>
                <button
                  type="button"
                  onClick={() => setCurrentTab("registers")}
                  className="text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  Barchasini boshqarish →
                </button>
              </div>

              <div className="space-y-3">
                {registers.map((r) => {
                  const regSales = todaySales.filter((s) => s.registerId === r._id);
                  const regTotal = regSales.reduce((acc, s) => acc + s.total, 0);
                  const assignedCashiers = cashiersList.filter((c) => c.registerId === r._id);

                  return (
                    <div
                      key={r._id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-bold text-xs text-slate-900">{r.name}</div>
                        <div className="text-[10px] text-slate-500 font-mono mt-0.5">
                          Kodi: {r.code} | Biriktirilgan:{" "}
                          <strong className="text-slate-700">
                            {assignedCashiers.map((c) => c.name).join(", ") || "Hali biriktirilmagan"}
                          </strong>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-extrabold text-emerald-700">{money(regTotal)}</div>
                        <div className="text-[10px] text-slate-400">{regSales.length} ta chek</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Kam qolgan tovarlar ogohlantirishi */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  Kam Qolgan Kiyimlar
                </h3>
                <button
                  type="button"
                  onClick={() => setCurrentTab("inventory")}
                  className="text-xs font-bold text-amber-600 hover:text-amber-700 cursor-pointer"
                >
                  Omborni ko‘rish →
                </button>
              </div>

              {lowStockProducts.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Barcha tovarlar zaxirasi yetarli miqdorda
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {lowStockProducts.map((p) => (
                    <div
                      key={p._id}
                      className="p-2.5 rounded-xl bg-amber-50/50 border border-amber-200 flex items-center justify-between"
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-800">{p.name}</div>
                        <div className="text-[10px] text-slate-500">
                          {p.size} / {p.color} ({p.sku})
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-200 text-amber-900">
                          {p.stock} dona qoldi
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: BARCHA KASSALAR */}
      {currentTab === "registers" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Store className="w-5 h-5 text-blue-600" />
                {t("admin.menu.registers")} ({registers.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Do‘kondagi barcha savdo nuqtalari va kassalarni boshqarish</p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddRegisterModal(true)}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Yangi kassa qo‘shish
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {registers.map((r) => {
              const regCashiers = cashiersList.filter((c) => c.registerId === r._id);
              const regSales = sales.filter((s) => s.registerId === r._id);
              const regTotal = regSales.reduce((acc, s) => acc + s.total, 0);

              return (
                <div key={r._id} className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-slate-900">{r.name}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                      Faol
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 space-y-1">
                    <div>
                      Kodi: <strong className="font-mono text-slate-800">{r.code}</strong>
                    </div>
                    <div>
                      Tavsif: <span className="text-slate-500">{r.description || "—"}</span>
                    </div>
                    <div>
                      Biriktirilgan kassirlar:{" "}
                      <strong className="text-slate-900">
                        {regCashiers.map((c) => c.name).join(", ") || "Hozircha yo‘q"}
                      </strong>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-xs text-slate-500">Jami savdo: </span>
                      <span className="text-xs font-extrabold text-emerald-700">{money(regTotal)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        window.location.href = `/cashier?registerId=${encodeURIComponent(r._id)}`;
                      }}
                      className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold transition cursor-pointer"
                    >
                      Kassaga kirish →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECTION 3: BARCHA KASSIRLAR */}
      {currentTab === "cashiers" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-emerald-600" />
                {t("admin.menu.cashiers")} ({cashiersList.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Har bir kassirga alohida kassa biriktirilgan. Kassirlar faqat o‘z kassasida ishlaydi.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setStaffForm({
                  name: "",
                  email: "",
                  phone: "",
                  role: "KASSIR",
                  registerId: registers[0]?._id || "reg_1",
                  password: "",
                  confirmPassword: "",
                });
                setShowAddStaffModal(true);
              }}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Yangi kassir qo‘shish
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                <tr>
                  <th className="p-3">Kassir Ismi</th>
                  <th className="p-3">Login / Tel</th>
                  <th className="p-3">Biriktirilgan Kassa</th>
                  <th className="p-3">Holati</th>
                  <th className="p-3">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cashiersList.map((c) => (
                  <tr key={c._id} className="hover:bg-slate-50 transition">
                    <td className="p-3 font-bold text-slate-800">{c.name}</td>
                    <td className="p-3 text-slate-600">{c.login}</td>
                    <td className="p-3">
                      <span className="font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                        {c.registerName || c.registerId || "Biriktirilmagan"}
                      </span>
                    </td>
                    <td className="p-3">
                      {c.isBlocked ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">
                          Bloklangan
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                          Faol
                        </span>
                      )}
                    </td>
                    <td className="p-3 space-x-2">
                      <button
                        type="button"
                        onClick={() => handleToggleCrossRegisterReturn(c)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                          c.canCrossRegisterReturn
                            ? "bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                        title="Kassalararo qaytarish huquqini yoqish yoki o‘chirish"
                      >
                        {c.canCrossRegisterReturn ? "✓ Kassalararo Ruxsat" : "+ Kassalararo Ruxsat"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleBlock(c)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                          c.isBlocked
                            ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "bg-amber-50 text-amber-700 hover:bg-amber-100"
                        }`}
                      >
                        {c.isBlocked ? "Faollashtirish" : "Bloklash"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteUser(c._id, c.name)}
                        className="px-2.5 py-1 bg-red-50 text-red-700 hover:bg-red-100 rounded-lg text-xs font-bold transition cursor-pointer"
                      >
                        O‘chirish
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 4: TOVAR QABUL QILUVCHILAR */}
      {currentTab === "receivers" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Package className="w-5 h-5 text-purple-600" />
                {t("admin.menu.receivers")} ({receiversList.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ombor xodimlari tovar kirimlarini qabul qilish va ombor qoldiqlarini kiritish bilan shug‘ullanadi
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setStaffForm({
                  name: "",
                  email: "",
                  phone: "",
                  role: "TOVAR_QABUL_QILUVCHI",
                  registerId: "",
                  password: "",
                  confirmPassword: "",
                });
                setShowAddStaffModal(true);
              }}
              className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Yangi tovar qabul qiluvchi qo‘shish
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                <tr>
                  <th className="p-3">Xodim Ismi</th>
                  <th className="p-3">Login / Tel</th>
                  <th className="p-3">Rol</th>
                  <th className="p-3">Holati</th>
                  <th className="p-3">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {receiversList.map((r) => (
                  <tr key={r._id} className="hover:bg-slate-50 transition">
                    <td className="p-3 font-bold text-slate-800">{r.name}</td>
                    <td className="p-3 text-slate-600">{r.login}</td>
                    <td className="p-3 font-semibold text-purple-800">Tovar Qabul Qiluvchi</td>
                    <td className="p-3">
                      {r.isBlocked ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">
                          Bloklangan
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                          Faol
                        </span>
                      )}
                    </td>
                    <td className="p-3 space-x-2">
                      <button
                        type="button"
                        onClick={() => handleToggleBlock(r)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                          r.isBlocked
                            ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "bg-amber-50 text-amber-700 hover:bg-amber-100"
                        }`}
                      >
                        {r.isBlocked ? "Faollashtirish" : "Bloklash"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteUser(r._id, r.name)}
                        className="px-2.5 py-1 bg-red-50 text-red-700 hover:bg-red-100 rounded-lg text-xs font-bold transition cursor-pointer"
                      >
                        O‘chirish
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 5: MAHSULOTLAR (KATALOG) */}
      {currentTab === "products" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Boxes className="w-5 h-5 text-blue-600" />
                {t("admin.menu.products")} ({products.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Kiyimlar, razmerlar, ranglar va narxlarni boshqarish</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingProduct(null);
                setProdForm({
                  name: "",
                  sku: "",
                  barcode: "",
                  category: "Futbolka",
                  size: "M",
                  color: "Qora",
                  price: 120000,
                  cost: 70000,
                  stock: 10,
                  minStock: 5,
                  allowDiscount: true,
                });
                setShowAddProductModal(true);
              }}
              className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Yangi tovar qo‘shish
            </button>
          </div>

          {/* Qidiruv va Kategoriya filtri */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Nomi, SKU yoki shtrix-kod bo‘yicha..."
                className="w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs"
              />
            </div>
            <select
              value={productCategoryFilter}
              onChange={(e) => setProductCategoryFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white text-slate-700 font-medium"
            >
              <option value="all">Barcha kategoriyalar ({products.length})</option>
              {categoriesList.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.count} ta tovar)
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                <tr>
                  <th className="p-2.5">Mahsulot Nomi</th>
                  <th className="p-2.5">SKU / Shtrix-kod</th>
                  <th className="p-2.5">Kategoriya</th>
                  <th className="p-2.5">O‘lcham / Rang</th>
                  <th className="p-2.5">Tannarx</th>
                  <th className="p-2.5">Sotuv Narxi</th>
                  <th className="p-2.5">Ombor Qoldig‘i</th>
                  <th className="p-2.5 text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-50 transition">
                    <td className="p-2.5 font-bold text-slate-900">
                      <div className="flex items-center gap-1.5">
                        <span>{p.name}</span>
                        {p.allowDiscount === false && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-red-100 text-red-700 border border-red-200">
                            Chegirmasiz
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-2.5 font-mono text-[11px] text-slate-500">
                      <div>{p.sku}</div>
                      <div className="text-[10px] text-slate-400">{p.barcode}</div>
                    </td>
                    <td className="p-2.5 text-slate-600">{p.category}</td>
                    <td className="p-2.5">
                      <span className="font-bold text-blue-700">{p.size}</span> / {p.color}
                    </td>
                    <td className="p-2.5 text-slate-500">{money(p.cost)}</td>
                    <td className="p-2.5 font-bold text-emerald-700">{money(p.price)}</td>
                    <td className="p-2.5 font-extrabold text-slate-900">{p.stock} dona</td>
                    <td className="p-2.5 text-right space-x-1">
                      <button
                        type="button"
                        onClick={() => setPrintingProduct(p)}
                        className="p-1 rounded text-slate-500 hover:text-emerald-600 hover:bg-slate-100 cursor-pointer"
                        title="Shtrix-kod yorlig‘ini chop etish"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProduct(p);
                          setProdForm({
                            name: p.name,
                            sku: p.sku,
                            barcode: p.barcode,
                            category: p.category,
                            size: p.size,
                            color: p.color,
                            price: p.price,
                            cost: p.cost,
                            stock: p.stock,
                            minStock: p.minStock || 5,
                            allowDiscount: p.allowDiscount !== false,
                          });
                          setShowAddProductModal(true);
                        }}
                        className="p-1 rounded text-slate-500 hover:text-blue-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(p._id, p.name)}
                        className="p-1 rounded text-slate-500 hover:text-red-600 hover:bg-slate-100 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 5B: KATEGORIYALAR */}
      {currentTab === "categories" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Tag className="w-5 h-5 text-indigo-600" />
                Mahsulot Kategoriyalari ({categoriesList.length} ta kategoriya)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Kategoriyalar bo‘yicha tovarlar soni, ombor qoldig‘i va kutilayotgan daromad tahlili
              </p>
            </div>
          </div>

          {/* Kategoriya Kartochkalari */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {categoriesList.map((cat) => (
              <div
                key={cat.name}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-indigo-300 hover:shadow-md transition space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-xs">
                      <Tag className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-sm">{cat.name}</h3>
                      <p className="text-[11px] text-slate-500">{cat.count} ta mahsulot turi</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProductCategoryFilter(cat.name);
                      setCurrentTab("products");
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg transition cursor-pointer"
                  >
                    Katalogda ko‘rish →
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 text-xs">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Ombordagi qoldiq:</span>
                    <span className="font-bold text-slate-800">{cat.stock} dona</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Tannarx qiymati:</span>
                    <span className="font-bold text-slate-800">{money(cat.costVal)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Sotuv qiymati:</span>
                    <span className="font-bold text-indigo-600">{money(cat.retailVal)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Kutilayotgan marja:</span>
                    <span className="font-bold text-emerald-600">+{money(cat.margin)}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Kategoriya umumiy jadvali */}
          <div className="overflow-x-auto pt-2">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                <tr>
                  <th className="p-2.5">Kategoriya Nomi</th>
                  <th className="p-2.5">Tovar Variantlari</th>
                  <th className="p-2.5">Jami Qoldiq</th>
                  <th className="p-2.5">Ombor Tannarxi</th>
                  <th className="p-2.5">Chakana Sotuv Qiymati</th>
                  <th className="p-2.5">Kutilayotgan Foyda</th>
                  <th className="p-2.5 text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categoriesList.map((cat) => (
                  <tr key={cat.name} className="hover:bg-slate-50 transition">
                    <td className="p-2.5 font-bold text-slate-900 flex items-center gap-2">
                      <Tag className="w-3.5 h-3.5 text-indigo-500" />
                      {cat.name}
                    </td>
                    <td className="p-2.5 text-slate-600">{cat.count} ta mahsulot</td>
                    <td className="p-2.5 font-bold text-slate-800">{cat.stock} dona</td>
                    <td className="p-2.5 text-slate-600 font-mono">{money(cat.costVal)}</td>
                    <td className="p-2.5 text-indigo-700 font-bold font-mono">{money(cat.retailVal)}</td>
                    <td className="p-2.5 text-emerald-600 font-bold font-mono">+{money(cat.margin)}</td>
                    <td className="p-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setProductCategoryFilter(cat.name);
                          setCurrentTab("products");
                        }}
                        className="text-indigo-600 hover:text-indigo-800 font-bold text-[11px] cursor-pointer"
                      >
                        Filtrlash
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 5C: CHEGIRMALAR VA AKSIYALAR BOSHQARUVI */}
      {currentTab === "discounts" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <BadgePercent className="w-5 h-5 text-emerald-600" />
                Chegirmalar va Aksiyalar Boshqaruvi
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Rasmiy aksiyalar, promokodlar, kassir chegirma limitlari va audit tarixi
              </p>
            </div>

            {discountSubTab === "active" && (
              <button
                type="button"
                onClick={() => {
                  setEditingDiscount(null);
                  setDiscountForm({
                    name: "",
                    code: "",
                    type: "PERCENT",
                    value: 10,
                    minOrderAmount: 0,
                    maxDiscountAmount: 0,
                    isActive: true,
                  });
                  setShowAddDiscountModal(true);
                }}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Yangi aksiya / chegirma yaratish
              </button>
            )}
          </div>

          {/* Sub-tab Switcher */}
          <div className="flex border-b border-slate-200 gap-2">
            <button
              type="button"
              onClick={() => setDiscountSubTab("active")}
              className={`pb-3 px-3 text-xs font-bold transition flex items-center gap-2 cursor-pointer border-b-2 ${
                discountSubTab === "active"
                  ? "border-emerald-600 text-emerald-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Aksiyalar va Promokodlar</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-extrabold">
                {discounts.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDiscountSubTab("limits")}
              className={`pb-3 px-3 text-xs font-bold transition flex items-center gap-2 cursor-pointer border-b-2 ${
                discountSubTab === "limits"
                  ? "border-emerald-600 text-emerald-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Kassir Chegirma Limitlari</span>
            </button>

            <button
              type="button"
              onClick={() => setDiscountSubTab("history")}
              className={`pb-3 px-3 text-xs font-bold transition flex items-center gap-2 cursor-pointer border-b-2 ${
                discountSubTab === "history"
                  ? "border-emerald-600 text-emerald-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Chegirmalar Tarixi va Auditi</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-100 text-slate-700 font-extrabold">
                {discountHistory.length}
              </span>
            </button>
          </div>

          {/* SUB-TAB 1: AKSIYALAR VA PROMOKODLAR */}
          {discountSubTab === "active" && (
            <div className="space-y-4">
              {discounts.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  <BadgePercent className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-700">Hozircha hech qanday chegirma yoki aksiya yaratilmagan</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Do‘konda foizli yoki aniq summadagi aksiyalar yaratish uchun yuqoridagi tugmani bosing
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                      <tr>
                        <th className="p-3">Aksiya / Chegirma</th>
                        <th className="p-3">Kodi (Promokod)</th>
                        <th className="p-3">Turi & Qiymati</th>
                        <th className="p-3">Min. Xarid</th>
                        <th className="p-3">Maks. Chegirma</th>
                        <th className="p-3">Holati</th>
                        <th className="p-3 text-right">Amallar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {discounts.map((d) => (
                        <tr key={d._id} className="hover:bg-slate-50 transition">
                          <td className="p-3 font-bold text-slate-900">
                            <div className="flex items-center gap-2">
                              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                              <span>{d.name}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">Yaratgan: {d.createdByName || "Admin"}</div>
                          </td>
                          <td className="p-3 font-mono font-bold text-indigo-700">
                            {d.code ? (
                              <span className="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200">
                                {d.code}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-normal">—</span>
                            )}
                          </td>
                          <td className="p-3 font-extrabold text-slate-800">
                            {d.type === "PERCENT" ? (
                              <span className="text-emerald-700">{d.value}%</span>
                            ) : (
                              <span className="text-blue-700">{money(d.value)}</span>
                            )}
                          </td>
                          <td className="p-3 text-slate-600">
                            {d.minOrderAmount && d.minOrderAmount > 0 ? money(d.minOrderAmount) : "Cheklovsiz"}
                          </td>
                          <td className="p-3 text-slate-600">
                            {d.maxDiscountAmount && d.maxDiscountAmount > 0 ? money(d.maxDiscountAmount) : "Cheklovsiz"}
                          </td>
                          <td className="p-3">
                            <button
                              type="button"
                              onClick={() => handleToggleDiscountActive(d)}
                              className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
                                d.isActive
                                  ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                                  : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${d.isActive ? "bg-emerald-600" : "bg-slate-400"}`}
                              ></span>
                              {d.isActive ? "Faol" : "Nofaol"}
                            </button>
                          </td>
                          <td className="p-3 text-right space-x-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDiscount(d);
                                setDiscountForm({
                                  name: d.name,
                                  code: d.code || "",
                                  type: d.type,
                                  value: d.value,
                                  minOrderAmount: d.minOrderAmount || 0,
                                  maxDiscountAmount: d.maxDiscountAmount || 0,
                                  isActive: d.isActive,
                                });
                                setShowAddDiscountModal(true);
                              }}
                              className="p-1 rounded text-slate-500 hover:text-blue-600 hover:bg-slate-100 cursor-pointer"
                              title="Tahrirlash"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDiscount(d)}
                              className="p-1 rounded text-slate-500 hover:text-red-600 hover:bg-slate-100 cursor-pointer"
                              title="O‘chirish"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB 2: KASSIR CHEGIRMA LIMITLARI */}
          {discountSubTab === "limits" && (
            <div className="max-w-2xl bg-slate-50 p-6 rounded-2xl border border-slate-200 space-y-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  Kassir Chegirma Ruxsati va Limitlari
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Ushbu qoidalar kassir sotuv terminalida mustaqil (ixtiyoriy) chegirma bera olishi yoki olmasligini qat'iy nazorat qiladi.
                </p>
              </div>

              <form onSubmit={handleSaveCashierLimits} className="space-y-4">
                <div className="p-4 bg-white rounded-xl border border-slate-200 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-slate-900">Kassirlarga ixtiyoriy chegirmaga ruxsat berish</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Agar o‘chirilsa, kassir terminalida ixtiyoriy chegirma kiritish maydoni butunlay bloklanadi.
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cashierLimits.allowCashierDiscount}
                      onChange={(e) =>
                        setCashierLimits({ ...cashierLimits, allowCashierDiscount: e.target.checked })
                      }
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>

                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 gap-4 transition-opacity ${
                    cashierLimits.allowCashierDiscount ? "opacity-100" : "opacity-40 pointer-events-none"
                  }`}
                >
                  <div className="bg-white p-4 rounded-xl border border-slate-200">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Maksimal Chegirma Foizi (%):
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={cashierLimits.maxCashierDiscountPercent}
                      onChange={(e) =>
                        setCashierLimits({
                          ...cashierLimits,
                          maxCashierDiscountPercent: parseInt(e.target.value, 10) || 0,
                        })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">Kassir savdo summasidan ko‘pi bilan necha foiz chegirma bera oladi</p>
                  </div>

                  <div className="bg-white p-4 rounded-xl border border-slate-200">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Maksimal Chegirma Summasi (so‘m):
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="5000"
                      value={cashierLimits.maxCashierDiscountFixed}
                      onChange={(e) =>
                        setCashierLimits({
                          ...cashierLimits,
                          maxCashierDiscountFixed: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs font-bold"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">Har qanday sharoitda chekdagi chegirma summasining yuqori chegarasi</p>
                  </div>
                </div>

                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Server darajasidagi xavfsizlik:</span> Cheklovlar to‘g‘ridan-to‘g‘ri API backend tekshiruvidan o‘tadi. Kassir frontend orqali narxni o‘zgartirib yoki so‘rovni buzib kiritishga urinishlarida so‘rov rad etiladi (HTTP 400/403).
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition cursor-pointer"
                >
                  Chegirma Qoidalarini Saqlash
                </button>
              </form>
            </div>
          )}

          {/* SUB-TAB 3: CHEGIRMALAR TARIXI VA AUDITI */}
          {discountSubTab === "history" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>Jami chegirmali cheklar: <strong>{discountHistory.length} ta</strong></span>
                <span>Umumiy berilgan chegirmalar summasi: <strong className="text-red-600">{money(discountHistory.reduce((acc, h) => acc + (h.discount || 0), 0))}</strong></span>
              </div>

              {discountHistory.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                  <History className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-700">Hozircha hech qanday chegirmali sotuv amalga oshirilmagan</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                      <tr>
                        <th className="p-3">Sana & Vaqt</th>
                        <th className="p-3">Chek №</th>
                        <th className="p-3">Kassa & Kassir</th>
                        <th className="p-3">Chegirma Nomi / Turi</th>
                        <th className="p-3">Kim Bergan</th>
                        <th className="p-3">Oraliq Summa</th>
                        <th className="p-3 text-red-600">Chegirma</th>
                        <th className="p-3">Yakuniy To‘lov</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {discountHistory.map((item, idx) => (
                        <tr key={idx} className="hover:bg-slate-50 transition">
                          <td className="p-3 font-mono text-slate-500">{formatDateTime(item.createdAt)}</td>
                          <td className="p-3 font-bold text-slate-900">{item.receiptNumber}</td>
                          <td className="p-3">
                            <div className="font-semibold text-slate-800">{item.cashierName}</div>
                            <div className="text-[10px] text-slate-400">{item.registerName}</div>
                          </td>
                          <td className="p-3">
                            <span className="font-bold text-emerald-800">{item.discountName}</span>
                            {item.discountType && (
                              <span className="block text-[10px] text-slate-400">{item.discountType}</span>
                            )}
                          </td>
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border">
                              {item.discountAuthorName || item.cashierName}
                            </span>
                          </td>
                          <td className="p-3 text-slate-600 font-mono">{money(item.subtotal)}</td>
                          <td className="p-3 font-bold text-red-600 font-mono">- {money(item.discount)}</td>
                          <td className="p-3 font-extrabold text-emerald-700 font-mono">{money(item.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* SECTION 6: OMBOR */}
      {currentTab === "inventory" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Boxes className="w-5 h-5 text-purple-600" />
                Markaziy Ombor Hisobi
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Jami kiyimlar: {products.reduce((acc, p) => acc + p.stock, 0)} dona | Jami qiymati:{" "}
                {money(totalStockValuation)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => (window.location.href = "/api/excel/export?type=products")}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
            >
              <Download className="w-4 h-4" /> Excel hisobot
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                <tr>
                  <th className="p-3">{t("table.name")}</th>
                  <th className="p-3">SKU</th>
                  <th className="p-3">{t("table.sizeColor")}</th>
                  <th className="p-3">{t("table.stock")}</th>
                  <th className="p-3">{t("table.cost")}</th>
                  <th className="p-3">{t("table.price")}</th>
                  <th className="p-3">{t("table.status")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-50 transition">
                    <td className="p-3 font-bold text-slate-800">{p.name}</td>
                    <td className="p-3 font-mono text-slate-500">{p.sku}</td>
                    <td className="p-3">
                      <span className="font-bold text-purple-700">{p.size}</span> / {p.color}
                    </td>
                    <td className="p-3 font-extrabold text-sm text-slate-900">{p.stock} dona</td>
                    <td className="p-3 text-slate-600">{money(p.cost * p.stock)}</td>
                    <td className="p-3 font-bold text-emerald-700">{money(p.price * p.stock)}</td>
                    <td className="p-3">
                      {p.stock <= 0 ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">
                          {t("status.outOfStock")}
                        </span>
                      ) : p.stock <= (settings.lowStockThreshold || 5) ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700">
                          {t("status.lowStock")}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                          {t("status.inStock")}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 7: TOVAR KIRIMI */}
      {currentTab === "intakes" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ArrowDownToLine className="w-5 h-5 text-purple-600" />
                Tovar Kirimi Hujjatlari ({goodsReceipts.length} ta)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Tovar qabul qiluvchilar kiritgan barcha kirim hujjatlari</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                <tr>
                  <th className="p-3">Hujjat №</th>
                  <th className="p-3">Sana</th>
                  <th className="p-3">Yetkazib beruvchi</th>
                  <th className="p-3">Qabul qiluvchi</th>
                  <th className="p-3">Tovarlar soni</th>
                  <th className="p-3 text-right">Amal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {goodsReceipts.map((gr) => (
                  <tr key={gr._id} className="hover:bg-slate-50 transition">
                    <td className="p-3 font-mono font-bold text-purple-900">{gr.docNumber}</td>
                    <td className="p-3 text-slate-600">{formatDateTime(gr.createdAt)}</td>
                    <td className="p-3 font-medium text-slate-800">{gr.supplier || "—"}</td>
                    <td className="p-3 text-slate-700">{gr.receiverName}</td>
                    <td className="p-3 font-bold text-purple-900">{gr.totalItems} dona</td>
                    <td className="p-3 text-right space-x-1">
                      <button
                        type="button"
                        onClick={() => setSelectedReceipt(gr)}
                        className="px-2.5 py-1 bg-purple-50 text-purple-700 hover:bg-purple-100 rounded-lg font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> Ko‘rish
                      </button>
                      <button
                        type="button"
                        onClick={() => (window.location.href = `/api/excel/export?type=receipt&receiptId=${gr._id}`)}
                        className="px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" /> Excel
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION: QAYTARISHLAR (VOZVRAT) */}
      {currentTab === "returns" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <RotateCcw className="w-5 h-5 text-rose-600" />
                Qaytarishlar Jurnali (Vozvrat) ({filteredReturns.length} ta hujjat)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Kassirlar tomonidan amalga oshirilgan tovar qaytarishlari va mijozga qaytarilgan mablag‘lar
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => (window.location.href = `/api/excel/export?type=returns&includeTest=${showTestData}`)}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <Download className="w-4 h-4" /> Excel hisobot
              </button>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Qaytarish №, chek № yoki kassir..."
                value={returnSearch}
                onChange={(e) => setReturnSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-rose-500"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">To‘lov usuli:</span>
              <select
                value={returnMethodFilter}
                onChange={(e) => setReturnMethodFilter(e.target.value)}
                className="text-xs font-semibold py-1.5 px-2.5 bg-white border border-slate-300 rounded-lg"
              >
                <option value="all">Barchasi</option>
                <option value="Naqd">Naqd</option>
                <option value="Plastik karta">Plastik karta</option>
                <option value="Click">Click</option>
                <option value="Payme">Payme</option>
              </select>
            </div>
          </div>

          {/* Table */}
          {filteredReturns.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
              <RotateCcw className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-bold text-slate-700">Hech qanday qaytarish hujjati topilmadi</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                  <tr>
                    <th className="p-3">Hujjat №</th>
                    <th className="p-3">Chek №</th>
                    <th className="p-3">Sana & Vaqt</th>
                    <th className="p-3">Kassir & Kassa</th>
                    <th className="p-3">Tovarlar</th>
                    <th className="p-3">Qaytarilgan Summa</th>
                    <th className="p-3">Usuli</th>
                    <th className="p-3 text-right">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReturns.map((ret) => (
                    <tr key={ret._id} className="hover:bg-slate-50 transition">
                      <td className="p-3 font-mono font-bold text-rose-700">
                        <div className="flex items-center gap-1.5">
                          <span>{ret.returnNumber}</span>
                          {ret.isTest && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-amber-100 text-amber-800 border border-amber-300">
                              TEST
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-3 font-semibold text-slate-800">
                        {ret.saleReceiptNumber || ret.receiptNumber}
                      </td>
                      <td className="p-3 text-slate-500 font-mono">{formatDateTime(ret.createdAt)}</td>
                      <td className="p-3">
                        <div className="font-semibold text-slate-800">{ret.cashierName}</div>
                        <div className="text-[10px] text-slate-400">{ret.registerName || ret.registerId}</div>
                      </td>
                      <td className="p-3 text-slate-700">
                        {ret.items.reduce((s, i) => s + i.returnQty, 0)} dona ({ret.items.length} xil)
                      </td>
                      <td className="p-3 font-bold text-rose-700">{money(ret.totalRefundAmount)}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium text-[11px] border">
                          {ret.refundMethod}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedReturn(ret)}
                          className="px-2.5 py-1 bg-rose-50 text-rose-700 hover:bg-rose-100 rounded-lg font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" /> Tafsilot
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION: HISOBDAN CHIQARISH (WRITE-OFF) */}
      {currentTab === "write_offs" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Trash2 className="w-5 h-5 text-red-600" />
                Yaroqsiz Tovarlarni Hisobdan Chiqarish ({writeOffs.length} ta hujjat)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Nuqsonli (brak), shikastlangan, eskirgan yoki yo‘qolgan mahsulotlarni ombordan rasmiy chiqarish
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => (window.location.href = "/api/excel/export?type=write_offs")}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <Download className="w-4 h-4" /> Excel hisobot
              </button>
              <button
                type="button"
                onClick={() => {
                  setWriteOffProductId(products[0]?._id || "");
                  setWriteOffQty(1);
                  setWriteOffReason("NUQSON");
                  setWriteOffNote("");
                  setShowAddWriteOffModal(true);
                }}
                className="px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Yangi hisobdan chiqarish
              </button>
            </div>
          </div>

          {/* Table */}
          {writeOffs.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
              <Trash2 className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-bold text-slate-700">Hozircha hech qanday tovar hisobdan chiqarilmagan</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                  <tr>
                    <th className="p-3">Hujjat №</th>
                    <th className="p-3">Sana & Vaqt</th>
                    <th className="p-3">Mas'ul Shaxs</th>
                    <th className="p-3">Sabab</th>
                    <th className="p-3">Tovarlar Soni</th>
                    <th className="p-3">Zarar (Tannarx bo‘yicha)</th>
                    <th className="p-3 text-right">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {writeOffs.map((wo) => (
                    <tr key={wo._id} className="hover:bg-slate-50 transition">
                      <td className="p-3 font-mono font-bold text-red-700">
                        {wo.docNumber || wo.writeOffNumber}
                      </td>
                      <td className="p-3 text-slate-500 font-mono">{formatDateTime(wo.createdAt)}</td>
                      <td className="p-3">
                        <div className="font-semibold text-slate-800">{wo.authorName || wo.userName}</div>
                        <div className="text-[10px] text-slate-400">{wo.authorRole || wo.userRole}</div>
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 font-semibold text-[11px] border border-red-200">
                          {wo.generalReason || wo.reason}
                        </span>
                      </td>
                      <td className="p-3 font-bold text-slate-800">
                        {wo.totalItemsCount ?? wo.totalQuantity} dona
                      </td>
                      <td className="p-3 font-bold text-red-600">
                        {money(wo.totalCostAmount ?? wo.totalCost ?? 0)}
                      </td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedWriteOff(wo)}
                          className="px-2.5 py-1 bg-red-50 text-red-700 hover:bg-red-100 rounded-lg font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" /> Tafsilot
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION: OMBOR HARAKATLARI (INVENTORY LEDGER) */}
      {currentTab === "ledger" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ClipboardList className="w-5 h-5 text-indigo-600" />
                Ombor Harakatlari Jurnali (Inventory Ledger)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ombordagi har bir dona tovar o‘zgarishining o‘zgarmas (immutable) auditi va tarixi
              </p>
            </div>

            <button
              type="button"
              onClick={() => (window.location.href = "/api/excel/export?type=ledger")}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
            >
              <Download className="w-4 h-4" /> Excel hisobot
            </button>
          </div>

          {/* Stats Badges */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
              <div className="text-[11px] text-slate-500 font-semibold">Jami Yozuvlar</div>
              <div className="text-xl font-extrabold text-slate-800 mt-1">{ledgerEntries.length}</div>
            </div>
            <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200">
              <div className="text-[11px] text-emerald-700 font-semibold">Kirimlar</div>
              <div className="text-xl font-extrabold text-emerald-800 mt-1">
                {ledgerStats?.byType?.GOODS_RECEIPT || 0}
              </div>
            </div>
            <div className="bg-blue-50 p-3 rounded-xl border border-blue-200">
              <div className="text-[11px] text-blue-700 font-semibold">Sotuvlar</div>
              <div className="text-xl font-extrabold text-blue-800 mt-1">
                {ledgerStats?.byType?.SALE || 0}
              </div>
            </div>
            <div className="bg-rose-50 p-3 rounded-xl border border-rose-200">
              <div className="text-[11px] text-rose-700 font-semibold">Qaytarishlar</div>
              <div className="text-xl font-extrabold text-rose-800 mt-1">
                {ledgerStats?.byType?.RETURN || 0}
              </div>
            </div>
            <div className="bg-amber-50 p-3 rounded-xl border border-amber-200">
              <div className="text-[11px] text-amber-700 font-semibold">Hisobdan chiqarish</div>
              <div className="text-xl font-extrabold text-amber-800 mt-1">
                {ledgerStats?.byType?.WRITE_OFF || 0}
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Mahsulot nomi, SKU, shtrix-kod, hujjat № yoki xodim..."
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Harakat turi:</span>
              <select
                value={ledgerTypeFilter}
                onChange={(e) => setLedgerTypeFilter(e.target.value)}
                className="text-xs font-semibold py-1.5 px-2.5 bg-white border border-slate-300 rounded-lg"
              >
                <option value="all">Barchasi</option>
                <option value="GOODS_RECEIPT">Kirim (GOODS_RECEIPT)</option>
                <option value="SALE">Sotuv (SALE)</option>
                <option value="RETURN">Qaytarish (RETURN)</option>
                <option value="WRITE_OFF">Hisobdan chiqarish (WRITE_OFF)</option>
                <option value="STOCK_ADJUSTMENT">Tuzatish (ADJUSTMENT)</option>
              </select>
            </div>
          </div>

          {/* Ledger Table */}
          {filteredLedger.length === 0 ? (
            <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200">
              <ClipboardList className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-bold text-slate-700">Hozircha hech qanday ombor harakati yozuvi topilmadi</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                  <tr>
                    <th className="p-3">Sana & Vaqt</th>
                    <th className="p-3">Harakat Turi</th>
                    <th className="p-3">Mahsulot & SKU</th>
                    <th className="p-3 text-center">Avvalgi</th>
                    <th className="p-3 text-center">O‘zgarish</th>
                    <th className="p-3 text-center">Yangi</th>
                    <th className="p-3">Hujjat / Asos</th>
                    <th className="p-3">Mas'ul Shaxs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLedger.map((entry) => (
                    <tr key={entry._id} className="hover:bg-slate-50 transition">
                      <td className="p-3 text-slate-500 font-mono">{formatDateTime(entry.createdAt)}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                            entry.movementType === "GOODS_RECEIPT"
                              ? "bg-emerald-100 text-emerald-800"
                              : entry.movementType === "SALE"
                              ? "bg-blue-100 text-blue-800"
                              : entry.movementType === "RETURN"
                              ? "bg-rose-100 text-rose-800"
                              : entry.movementType === "WRITE_OFF"
                              ? "bg-red-100 text-red-800"
                              : "bg-purple-100 text-purple-800"
                          }`}
                        >
                          {entry.movementType}
                        </span>
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-slate-800">{entry.productName}</div>
                        <div className="text-[10px] text-slate-400">
                          SKU: {entry.sku} | {entry.size} / {entry.color}
                        </div>
                      </td>
                      <td className="p-3 text-center font-mono text-slate-600">{entry.previousStock}</td>
                      <td className="p-3 text-center font-mono font-bold">
                        <span
                          className={
                            entry.changeQty > 0
                              ? "text-emerald-600"
                              : entry.changeQty < 0
                              ? "text-rose-600"
                              : "text-slate-600"
                          }
                        >
                          {entry.changeQty > 0 ? `+${entry.changeQty}` : entry.changeQty}
                        </span>
                      </td>
                      <td className="p-3 text-center font-mono font-extrabold text-slate-900">{entry.newStock}</td>
                      <td className="p-3">
                        <div className="font-mono font-semibold text-slate-700">{entry.referenceId || "—"}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[150px]">{entry.reason}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-slate-800">{entry.userName}</div>
                        <div className="text-[10px] text-slate-400">{entry.userRole}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION 7.1: KASSA SMENALARI (SHIFTS & Z-REPORTS) */}
      {currentTab === "shifts" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-5 h-5 text-indigo-600" />
                Kassa Smenalari va Z-Hisobotlar ({filteredShifts.length} ta)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Barcha kassa smenalari, naqd pul harakati va arxivlangan Z-hisobotlar jurnali
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Register filter */}
              <select
                value={shiftFilterRegister}
                onChange={(e) => setShiftFilterRegister(e.target.value)}
                className="text-xs bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-medium"
              >
                <option value="ALL">Barcha kassalar</option>
                {registers.map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.name}
                  </option>
                ))}
              </select>

              {/* Status filter */}
              <select
                value={shiftFilterStatus}
                onChange={(e) => setShiftFilterStatus(e.target.value as any)}
                className="text-xs bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-medium"
              >
                <option value="ALL">Barcha holatlar</option>
                <option value="open">Faqat Ochiq</option>
                <option value="closed">Faqat Yopiq</option>
              </select>

              <button
                type="button"
                onClick={fetchData}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Yangilash
              </button>

              <button
                type="button"
                onClick={() => window.open(`/api/excel/export?type=shifts&includeTest=${showTestData}`, "_blank")}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Excel Eksport
              </button>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
              <span className="text-[11px] text-slate-500 block font-medium">Jami smenalar</span>
              <span className="text-lg font-black text-slate-900">{shifts.length} ta</span>
            </div>
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
              <span className="text-[11px] text-emerald-700 block font-medium">Faol (ochiq)</span>
              <span className="text-lg font-black text-emerald-900">
                {shifts.filter((s) => s.status === "open").length} ta
              </span>
            </div>
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl">
              <span className="text-[11px] text-blue-700 block font-medium">Yopilgan smenalar</span>
              <span className="text-lg font-black text-blue-900">
                {shifts.filter((s) => s.status === "closed").length} ta
              </span>
            </div>
            <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl">
              <span className="text-[11px] text-indigo-700 block font-medium">Jami savdo</span>
              <span className="text-lg font-black text-indigo-900">
                {money(shifts.reduce((acc, s) => acc + (s.totalSalesAmount || 0), 0))}
              </span>
            </div>
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl">
              <span className="text-[11px] text-rose-700 block font-medium">Jami Kamomad</span>
              <span className="text-lg font-black text-rose-900">
                -{money(shifts.filter((s) => s.status === "closed" && (s.difference || 0) < 0).reduce((acc, s) => acc + Math.abs(s.difference || 0), 0))}
              </span>
            </div>
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl">
              <span className="text-[11px] text-amber-700 block font-medium">Jami Ortiqchalik</span>
              <span className="text-lg font-black text-amber-900">
                +{money(shifts.filter((s) => s.status === "closed" && (s.difference || 0) > 0).reduce((acc, s) => acc + (s.difference || 0), 0))}
              </span>
            </div>
          </div>

          {/* Shifts Table */}
          {filteredShifts.length === 0 ? (
            <div className="py-12 text-center text-slate-400 text-xs">
              Kassa smenalari topilmadi.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-[11px] text-slate-500 uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-3">Smena / Z-Hisobot</th>
                    <th className="py-3 px-3">Kassa & Kassir</th>
                    <th className="py-3 px-3">Vaqt (Ochilgan / Yopilgan)</th>
                    <th className="py-3 px-3">Holat</th>
                    <th className="py-3 px-3">Boshlang‘ich</th>
                    <th className="py-3 px-3">Sotuvlar</th>
                    <th className="py-3 px-3">Sof tushum</th>
                    <th className="py-3 px-3">Kutilgan naqd</th>
                    <th className="py-3 px-3">Sanalgan naqd</th>
                    <th className="py-3 px-3">Farq</th>
                    <th className="py-3 px-3 text-right">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredShifts.map((s) => (
                    <tr key={s._id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3 px-3 font-bold text-slate-900">
                        <div className="flex items-center gap-1.5">
                          <span>{s.shiftNumber}</span>
                          {s.isTest && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-amber-100 text-amber-800 border border-amber-300">
                              TEST
                            </span>
                          )}
                        </div>
                        {s.zReportNumber && (
                          <div className="text-[10px] text-amber-700 font-extrabold">{s.zReportNumber}</div>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-800">{s.registerName}</div>
                        <div className="text-[10px] text-slate-500">{s.cashierName}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-800">{formatDateTime(s.openedAt)}</div>
                        <div className="text-[10px] text-slate-400">
                          {s.closedAt ? formatDateTime(s.closedAt) : "Hali yopilmagan"}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            s.status === "open"
                              ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                              : "bg-slate-100 text-slate-700 border border-slate-300"
                          }`}
                        >
                          {s.status === "open" ? "Ochiq" : "Yopiq"}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-medium">{money(s.initialCash)}</td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900">{money(s.totalSalesAmount)}</div>
                        <div className="text-[10px] text-slate-500">{s.totalSalesCount} ta chek</div>
                      </td>
                      <td className="py-3 px-3 font-extrabold text-emerald-700">{money(s.netRevenue)}</td>
                      <td className="py-3 px-3 font-semibold text-slate-800">{money(s.expectedCash)}</td>
                      <td className="py-3 px-3 font-bold text-slate-900">
                        {s.actualCash !== undefined ? money(s.actualCash) : "—"}
                      </td>
                      <td className="py-3 px-3">
                        {s.difference !== undefined ? (
                          <div>
                            <span
                              className={`font-black ${
                                s.difference === 0
                                  ? "text-emerald-700"
                                  : s.difference < 0
                                  ? "text-rose-700"
                                  : "text-amber-700"
                              }`}
                            >
                              {s.difference > 0 ? `+${money(s.difference)}` : money(s.difference)}
                            </span>
                            {s.differenceNote && (
                              <div className="text-[10px] text-slate-500 max-w-[130px] truncate" title={s.differenceNote}>
                                {s.differenceNote}
                              </div>
                            )}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedShiftForReport(s);
                              setShowShiftReportModal(true);
                            }}
                            className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition cursor-pointer"
                          >
                            {s.status === "closed" ? "Z-Hisobot" : "X-Hisobot"}
                          </button>
                          {s.status === "closed" && (
                            <button
                              type="button"
                              onClick={() => window.open(`/api/excel/export?type=z_report&shiftId=${s._id}`, "_blank")}
                              title="Excel Z-Hisobot"
                              className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg transition cursor-pointer"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION 7.2: PROFESSIONAL ANALITIKA VA FOYDA */}
      {currentTab === "analytics" && (
        <div className="space-y-5">
          {/* Header & Period Bar */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <LineChart className="w-5 h-5 text-emerald-600" />
                Do‘kon Moliyaviy Analitikasi va Sof Foyda
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Daromad, tannarx (COGS), yalpi foyda marjasi, tovarlar aylanishi va xodimlar samaradorligi
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Period Selector Tabs */}
              <div className="bg-slate-100 p-1 rounded-xl flex text-xs font-bold border border-slate-200">
                <button
                  type="button"
                  onClick={() => handlePeriodChange("today")}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    analyticsPeriod === "today" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Bugun
                </button>
                <button
                  type="button"
                  onClick={() => handlePeriodChange("week")}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    analyticsPeriod === "week" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  7 kun
                </button>
                <button
                  type="button"
                  onClick={() => handlePeriodChange("month")}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    analyticsPeriod === "month" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  30 kun
                </button>
                <button
                  type="button"
                  onClick={() => handlePeriodChange("all")}
                  className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                    analyticsPeriod === "all" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Barcha davr
                </button>
              </div>

              <button
                type="button"
                onClick={() => fetchAnalytics(analyticsPeriod)}
                disabled={loadingAnalytics}
                className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition cursor-pointer"
                title="Yangilash"
              >
                <RefreshCw className={`w-4 h-4 ${loadingAnalytics ? "animate-spin" : ""}`} />
              </button>

              <button
                type="button"
                onClick={() => window.open(`/api/excel/export?type=analytics&period=${analyticsPeriod}&includeTest=${showTestData}`, "_blank")}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Excel Eksport
              </button>
            </div>
          </div>

          {/* KPI CARDS (6 CARDS) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
            {/* 1. Brutto Tushum */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Brutto Savdo</div>
              <div className="text-xl font-black text-slate-900 mt-1.5">
                {money(analyticsData?.grossRevenue || 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {analyticsData?.totalSalesCount || 0} ta operatsiya
              </div>
            </div>

            {/* 2. Sof Tushum */}
            <div className="bg-white p-4 rounded-2xl border border-blue-200 bg-blue-50/20 shadow-xs">
              <div className="text-[11px] font-bold text-blue-700 uppercase tracking-wider">Sof Tushum (Net)</div>
              <div className="text-xl font-black text-blue-900 mt-1.5">
                {money(analyticsData?.netRevenue || 0)}
              </div>
              <div className="text-[11px] text-blue-600 mt-1">
                Qaytarish: -{money(analyticsData?.totalReturnsAmount || 0)}
              </div>
            </div>

            {/* 3. Tannarx (COGS) */}
            <div className="bg-white p-4 rounded-2xl border border-amber-200 bg-amber-50/20 shadow-xs">
              <div className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">Tannarx (COGS)</div>
              <div className="text-xl font-black text-amber-900 mt-1.5">
                {money(analyticsData?.cogs || 0)}
              </div>
              <div className="text-[11px] text-amber-600 mt-1">
                Sotilgan tovarlar tannarxi
              </div>
            </div>

            {/* 4. Sof Yalpi Foyda */}
            <div className="bg-white p-4 rounded-2xl border border-emerald-300 bg-emerald-50/40 shadow-xs">
              <div className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">Sof Yalpi Foyda</div>
              <div className="text-xl font-black text-emerald-700 mt-1.5">
                {money(analyticsData?.grossProfit || 0)}
              </div>
              <div className="text-[11px] text-emerald-600 font-semibold mt-1">
                Sof tushum - Tannarx
              </div>
            </div>

            {/* 5. Marja % */}
            <div className="bg-white p-4 rounded-2xl border border-purple-200 bg-purple-50/20 shadow-xs">
              <div className="text-[11px] font-bold text-purple-700 uppercase tracking-wider">Rentabellik (Marja)</div>
              <div className="text-xl font-black text-purple-900 mt-1.5">
                {(analyticsData?.profitMarginPercent || 0).toFixed(1)}%
              </div>
              <div className="text-[11px] text-purple-600 mt-1">
                Foyda / Sof tushum ulushi
              </div>
            </div>

            {/* 6. O'rtacha Chek */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">O‘rtacha Chek</div>
              <div className="text-xl font-black text-slate-900 mt-1.5">
                {money(analyticsData?.averageCheck || 0)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                Bitta chek o‘rtacha qiymati
              </div>
            </div>
          </div>

          {/* PAYMENT METHODS BREAKDOWN */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
              To‘lov Usullari Taqsimoti
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                <div className="text-[11px] font-bold text-emerald-800">Naqd pul</div>
                <div className="text-base font-extrabold text-emerald-950 mt-1">
                  {money(analyticsData?.paymentBreakdown.cash?.amount || 0)}
                </div>
              </div>
              <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl">
                <div className="text-[11px] font-bold text-indigo-800">Plastik karta</div>
                <div className="text-base font-extrabold text-indigo-950 mt-1">
                  {money(analyticsData?.paymentBreakdown.card?.amount || 0)}
                </div>
              </div>
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl">
                <div className="text-[11px] font-bold text-blue-800">Click to‘lov</div>
                <div className="text-base font-extrabold text-blue-950 mt-1">
                  {money(analyticsData?.paymentBreakdown.click?.amount || 0)}
                </div>
              </div>
              <div className="p-3 bg-purple-50 border border-purple-200 rounded-xl">
                <div className="text-[11px] font-bold text-purple-800">Payme to‘lov</div>
                <div className="text-base font-extrabold text-purple-950 mt-1">
                  {money(analyticsData?.paymentBreakdown.payme?.amount || 0)}
                </div>
              </div>
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl">
                <div className="text-[11px] font-bold text-amber-800">Aralash (Split)</div>
                <div className="text-base font-extrabold text-amber-950 mt-1">
                  {money(analyticsData?.paymentBreakdown.split?.amount || 0)}
                </div>
              </div>
            </div>
          </div>

          {/* SHIFT & CASH RECONCILIATION SUMMARY */}
          {analyticsData?.shiftSummary && (
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3 flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-600" />
                Kassa Smenalari va Intizom Analitikasi (Davr Bo‘yicha)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  <div className="text-[11px] font-bold text-slate-600">Yopilgan Smenalar</div>
                  <div className="text-base font-extrabold text-slate-900 mt-1">
                    {analyticsData.shiftSummary.closedShiftsCount} ta
                  </div>
                </div>
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <div className="text-[11px] font-bold text-emerald-800">Ochiq Smenalar</div>
                  <div className="text-base font-extrabold text-emerald-950 mt-1">
                    {analyticsData.shiftSummary.openShiftsCount} ta
                  </div>
                </div>
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl">
                  <div className="text-[11px] font-bold text-rose-800">Jami Kamomad (Shortage)</div>
                  <div className="text-base font-extrabold text-rose-700 mt-1">
                    -{money(analyticsData.shiftSummary.totalShortage)}
                  </div>
                </div>
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl">
                  <div className="text-[11px] font-bold text-amber-800">Jami Ortiqchalik (Surplus)</div>
                  <div className="text-base font-extrabold text-amber-800 mt-1">
                    +{money(analyticsData.shiftSummary.totalSurplus)}
                  </div>
                </div>
                <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl">
                  <div className="text-[11px] font-bold text-indigo-800">Kassa Sof Farqi</div>
                  <div className={`text-base font-black mt-1 ${
                    analyticsData.shiftSummary.netDifference === 0
                      ? "text-slate-900"
                      : analyticsData.shiftSummary.netDifference < 0
                      ? "text-rose-700"
                      : "text-amber-800"
                  }`}>
                    {analyticsData.shiftSummary.netDifference > 0 ? "+" : ""}
                    {money(analyticsData.shiftSummary.netDifference)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TOP PRODUCTS: VOLUME vs PROFIT (2 COLUMNS) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Top by Qty */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Award className="w-4 h-4 text-emerald-600" />
                Eng Ko‘p Sotilgan Mahsulotlar (Hajm Bo‘yicha TOP)
              </h3>
              {topByQty.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-xs">Ma’lumot mavjud emas</div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs text-slate-700">
                    <thead className="bg-slate-50 text-[10px] text-slate-500 uppercase tracking-wider border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">#</th>
                        <th className="py-2.5 px-3">Mahsulot</th>
                        <th className="py-2.5 px-3 text-center">Sotildi</th>
                        <th className="py-2.5 px-3 text-right">Tushum</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {topByQty.map((item, idx) => (
                        <tr key={item.productId} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-bold text-slate-400">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900">
                            <div>{item.name}</div>
                            <div className="text-[10px] text-slate-400">SKU: {item.sku}</div>
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-emerald-700">{item.soldQty} dona</td>
                          <td className="py-2.5 px-3 text-right font-extrabold text-slate-900">
                            {money(item.revenue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Top by Profit */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-indigo-600" />
                Eng Katta Foyda Keltirgan Mahsulotlar (Foyda Bo‘yicha TOP)
              </h3>
              {topByProfit.length === 0 ? (
                <div className="py-8 text-center text-slate-400 text-xs">Ma’lumot mavjud emas</div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs text-slate-700">
                    <thead className="bg-slate-50 text-[10px] text-slate-500 uppercase tracking-wider border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">#</th>
                        <th className="py-2.5 px-3">Mahsulot</th>
                        <th className="py-2.5 px-3 text-center">Sotildi</th>
                        <th className="py-2.5 px-3 text-right">Keltirilgan Foyda</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {topByProfit.map((item, idx) => (
                        <tr key={item.productId} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-bold text-slate-400">{idx + 1}</td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900">
                            <div>{item.name}</div>
                            <div className="text-[10px] text-slate-400">SKU: {item.sku}</div>
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-slate-700">{item.soldQty} dona</td>
                          <td className="py-2.5 px-3 text-right font-black text-emerald-700">
                            +{money(item.profit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* SLOW MOVING PRODUCTS (DEAD STOCK) */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  Sust Aylanyotgan / Qotib Qolgan Mahsulotlar (Dead Stock)
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Omborda qoldig‘i ko‘p bo‘lib, sotuvi sust bo‘lgan mahsulotlar (chegirma yoki aksiya o‘tkazish tavsiya etiladi)
                </p>
              </div>
            </div>

            {!analyticsData?.slowMovingProducts || analyticsData.slowMovingProducts.length === 0 ? (
              <div className="py-8 text-center text-slate-400 text-xs">Sust mahsulotlar aniqlanmadi</div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[10px] text-slate-500 uppercase tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Mahsulot nomi</th>
                      <th className="py-2.5 px-3">SKU</th>
                      <th className="py-2.5 px-3 text-center">Ombordagi Qoldiq</th>
                      <th className="py-2.5 px-3 text-center">Davr Ichida Sotildi</th>
                      <th className="py-2.5 px-3 text-right">Tavsiya</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analyticsData.slowMovingProducts.map((p) => (
                      <tr key={p.productId} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-bold text-slate-900">{p.name}</td>
                        <td className="py-2.5 px-3 text-slate-500 font-mono">{p.sku}</td>
                        <td className="py-2.5 px-3 text-center font-bold text-amber-800">{p.currentStock} dona</td>
                        <td className="py-2.5 px-3 text-center font-semibold text-slate-600">{p.soldQty} dona</td>
                        <td className="py-2.5 px-3 text-right">
                          <span className="px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-full text-[10px] font-bold">
                            Aksiya / Chegirma tavsiya
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* CASHIER PERFORMANCE RANKINGS */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <Users className="w-4 h-4 text-blue-600" />
              Kassirlar Samaradorligi va Unumdorligi
            </h3>
            {!analyticsData?.cashierPerformance || analyticsData.cashierPerformance.length === 0 ? (
              <div className="py-8 text-center text-slate-400 text-xs">Kassirlar faoliyati aniqlanmadi</div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[10px] text-slate-500 uppercase tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Kassir Ismi</th>
                      <th className="py-2.5 px-3 text-center">Savdolar Soni</th>
                      <th className="py-2.5 px-3">Jami Savdo Summasi</th>
                      <th className="py-2.5 px-3 text-center">Qaytarishlar (Vozvrat)</th>
                      <th className="py-2.5 px-3 text-right">O‘rtacha Chek</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analyticsData.cashierPerformance.map((c) => (
                      <tr key={c.cashierId} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-bold text-slate-900">{c.cashierName}</td>
                        <td className="py-2.5 px-3 text-center font-bold text-slate-700">{c.salesCount} ta</td>
                        <td className="py-2.5 px-3 font-extrabold text-emerald-700">{money(c.totalRevenue)}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="text-rose-700 font-semibold">{c.returnsCount} ta</span>
                          <span className="text-[10px] text-slate-400 block">({money(c.returnsAmount)})</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-black text-slate-800">
                          {money(c.averageCheck)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SECTION 8: BARCHA SOTUVLAR */}
      {currentTab === "sales" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Receipt className="w-5 h-5 text-emerald-600" />
                Barcha Sotuvlar ({filteredSales.length} ta chek)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Barcha kassalar va kassirlarning umumiy savdo jurnali</p>
            </div>

            {/* Filter by Register & Excel Export */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">Kassa bo‘yicha filter:</span>
              <select
                value={salesRegisterFilter}
                onChange={(e) => setSalesRegisterFilter(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-xl text-xs font-bold bg-white"
              >
                <option value="all">Barcha kassalar</option>
                {registers.map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => window.open(`/api/excel/export?type=sales&includeTest=${showTestData}`, "_blank")}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                Excel Eksport
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                <tr>
                  <th className="p-3">Chek №</th>
                  <th className="p-3">Kassa</th>
                  <th className="p-3">Kassir</th>
                  <th className="p-3">Sana va Vaqt</th>
                  <th className="p-3">To‘lov turi</th>
                  <th className="p-3">Tovarlar soni</th>
                  <th className="p-3">Jami summa</th>
                  <th className="p-3 text-right">Chek</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSales.map((s) => (
                  <tr key={s._id} className="hover:bg-slate-50 transition">
                    <td className="p-3 font-mono font-bold text-emerald-800">
                      <div className="flex items-center gap-1.5">
                        <span>{s.receiptNumber}</span>
                        {s.isTest && (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-amber-100 text-amber-800 border border-amber-300">
                            TEST
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-3 font-bold text-slate-800">{s.registerName}</td>
                    <td className="p-3 text-slate-700">{s.cashierName}</td>
                    <td className="p-3 text-slate-600">{formatDateTime(s.createdAt)}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                        {s.paymentType}
                      </span>
                    </td>
                    <td className="p-3 text-slate-700">
                      {s.items.reduce((acc, it) => acc + it.qty, 0)} dona
                    </td>
                    <td className="p-3 font-extrabold text-slate-900">{money(s.total)}</td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedSale(s)}
                        className="px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" /> Chek
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 9: HISOBOTLAR */}
      {currentTab === "reports" && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <BarChart3 className="w-5 h-5 text-blue-600" />
                  {t("admin.reports.general")}
                </h2>
                <p className="text-xs text-slate-500">Do‘kon daromadlari, kassa va ombor hisobotlari hamda Excel eksport</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="date"
                  value={reportDateFrom}
                  onChange={(e) => setReportDateFrom(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-xl bg-white"
                  title={t("admin.reports.dateFrom")}
                />
                <span className="text-slate-400">—</span>
                <input
                  type="date"
                  value={reportDateTo}
                  onChange={(e) => setReportDateTo(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-xl bg-white"
                  title={t("admin.reports.dateTo")}
                />
                {(reportDateFrom || reportDateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setReportDateFrom("");
                      setReportDateTo("");
                    }}
                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold text-slate-700 cursor-pointer"
                  >
                    {t("admin.reports.resetFilter")}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-xs font-bold text-slate-500 uppercase">Jami Tushum</div>
                <div className="text-2xl font-extrabold text-slate-900 mt-2">{money(allTimeRevenue)}</div>
              </div>

              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="text-xs font-bold text-emerald-800 uppercase">Taxminiy Sof Foyda</div>
                <div className="text-2xl font-extrabold text-emerald-900 mt-2">{money(estimatedGrossProfit)}</div>
                <div className="text-[11px] text-emerald-700 mt-1">Savdo - Tannarx hisobida</div>
              </div>

              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200">
                <div className="text-xs font-bold text-blue-800 uppercase">Jami Sotilgan Kiyimlar</div>
                <div className="text-2xl font-extrabold text-blue-900 mt-2">
                  {sales.reduce((acc, s) => acc + s.items.reduce((iAcc, it) => iAcc + it.qty, 0), 0)} dona
                </div>
              </div>
            </div>

            {/* Professional Excel Eksport Markazi */}
            <div className="mt-6 pt-5 border-t border-slate-200">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
                Excel Eksport va Buxgalteriya Hujjatlari Markazi
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() => window.open(`/api/excel/export?type=shifts&includeTest=${showTestData}`, "_blank")}
                  className="p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-left transition cursor-pointer flex items-center justify-between"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900">Kassa Smenalari</div>
                    <div className="text-[10px] text-slate-500">Z-hisobotlar va kassa balansi</div>
                  </div>
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                </button>

                <button
                  type="button"
                  onClick={() => window.open(`/api/excel/export?type=analytics&period=month&includeTest=${showTestData}`, "_blank")}
                  className="p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-left transition cursor-pointer flex items-center justify-between"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900">Moliyaviy Analitika</div>
                    <div className="text-[10px] text-slate-500">Tannarx, marja va sof foyda</div>
                  </div>
                  <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
                </button>

                <button
                  type="button"
                  onClick={() => window.open("/api/excel/export?type=inventory", "_blank")}
                  className="p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-left transition cursor-pointer flex items-center justify-between"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900">Ombor Qoldiqlari</div>
                    <div className="text-[10px] text-slate-500">Qoldiqlar va tannarx bahosi</div>
                  </div>
                  <FileSpreadsheet className="w-5 h-5 text-amber-600" />
                </button>

                <button
                  type="button"
                  onClick={() => window.open("/api/excel/export?type=ledger", "_blank")}
                  className="p-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-left transition cursor-pointer flex items-center justify-between"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900">Ombor Harakatlari (Ledger)</div>
                    <div className="text-[10px] text-slate-500">Barcha kirim, chiqim tarixi</div>
                  </div>
                  <FileSpreadsheet className="w-5 h-5 text-blue-600" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 10: XODIMLARNI BOSHQARISH */}
      {currentTab === "staff" && (
        <div className="space-y-6">
          {/* 1. KUTILAYOTGAN RO'YXATDAN O'TISHLAR (PENDING APPROVALS) */}
          <div className="bg-white rounded-2xl p-5 border border-amber-300 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-amber-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <UserCog className="w-5 h-5 text-amber-600" />
                  Tasdiqlash Kutilayotgan Ro‘yxatdan O‘tganlar ({pendingStaff.length} ta)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Xavfsizlik talabi: Yangi xodimlarni Admin tasdiqlashi (va kassirga kassa biriktirishi) shart!
                </p>
              </div>
            </div>

            {pendingStaff.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                Ayni paytda tasdiqlash kutilayotgan arizalar yo‘q
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-amber-50 text-amber-900 uppercase font-semibold">
                    <tr>
                      <th className="p-3">Ism va Familiya</th>
                      <th className="p-3">Login / Tel</th>
                      <th className="p-3">So‘ralgan Rol</th>
                      <th className="p-3">Sana</th>
                      <th className="p-3 text-right">Tasdiqlash amali</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100">
                    {pendingStaff.map((u) => (
                      <tr key={u._id} className="hover:bg-amber-50/40 transition">
                        <td className="p-3 font-bold text-slate-900">{u.name}</td>
                        <td className="p-3 text-slate-600">{u.login}</td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              u.role === "KASSIR"
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-purple-100 text-purple-800"
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="p-3 text-slate-500">{formatDate(u.createdAt)}</td>
                        <td className="p-3 text-right space-x-2">
                          {u.role === "KASSIR" ? (
                            <button
                              type="button"
                              onClick={() => {
                                setApprovingCashier(u);
                                setAssignedRegForApproval(registers[0]?._id || "reg_1");
                              }}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs transition cursor-pointer"
                            >
                              Kassa biriktirish & Tasdiqlash
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleApproveUser(u)}
                              className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-bold text-xs transition cursor-pointer"
                            >
                              Tasdiqlash
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u._id, u.name)}
                            className="px-3 py-1.5 bg-red-50 text-red-700 hover:bg-red-100 rounded-lg font-bold text-xs transition cursor-pointer"
                          >
                            Rad etish
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 2. BARCHA FAOL XODIMLAR RO'YXATI */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-5 h-5 text-blue-600" />
                  Barcha Xodimlar ({staff.length} ta)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Admin, kassirlar va tovar qabul qiluvchilar ro‘yxati</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setStaffForm({
                    name: "",
                    email: "",
                    phone: "",
                    role: "KASSIR",
                    registerId: registers[0]?._id || "reg_1",
                    password: "",
                    confirmPassword: "",
                  });
                  setShowAddStaffModal(true);
                }}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <Plus className="w-4 h-4" /> To‘g‘ridan-to‘g‘ri xodim qo‘shish
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                  <tr>
                    <th className="p-3">Ism va Familiya</th>
                    <th className="p-3">Login / Tel</th>
                    <th className="p-3">Rol</th>
                    <th className="p-3">Biriktirilgan Kassa</th>
                    <th className="p-3">Holati</th>
                    <th className="p-3 text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {staff.map((u) => (
                    <tr key={u._id} className="hover:bg-slate-50 transition">
                      <td className="p-3 font-bold text-slate-900">{u.name}</td>
                      <td className="p-3 text-slate-600">{u.login}</td>
                      <td className="p-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            u.role === "ADMIN"
                              ? "bg-blue-100 text-blue-800"
                              : u.role === "KASSIR"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-purple-100 text-purple-800"
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="p-3">
                        {u.role === "KASSIR" ? (
                          <span className="font-bold text-slate-800">
                            {u.registerName || u.registerId || "Biriktirilmagan"}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="p-3">
                        {u.isPendingApproval ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            Tasdiq kutilmoqda
                          </span>
                        ) : u.isBlocked ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">
                            Bloklangan
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                            Faol
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-right space-x-1.5">
                        {u._id !== user._id && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleBlock(u)}
                              className={`px-2 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                                u.isBlocked
                                  ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                  : "bg-amber-50 text-amber-700 hover:bg-amber-100"
                              }`}
                            >
                              {u.isBlocked ? "Faollashtirish" : "Bloklash"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(u._id, u.name)}
                              className="px-2 py-1 bg-red-50 text-red-700 hover:bg-red-100 rounded-lg text-xs font-bold transition cursor-pointer"
                            >
                              O‘chirish
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 11: AUDIT TARIXI */}
      {currentTab === "audit" && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <History className="w-5 h-5 text-blue-600" />
                {t("admin.section.audit")} ({auditLogs.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Tizimda kim, qachon va qanday amal bajarganligi to‘liq qayd etiladi</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder={t("admin.audit.searchPlaceholder")}
                className="px-3 py-1.5 border border-slate-300 rounded-xl text-xs min-w-[220px]"
              />
              <select
                value={auditRoleFilter}
                onChange={(e) => setAuditRoleFilter(e.target.value)}
                className="px-3 py-1.5 border border-slate-300 rounded-xl text-xs bg-white font-semibold"
              >
                <option value="ALL">{t("admin.audit.allRoles")}</option>
                <option value="ADMIN">ADMIN</option>
                <option value="KASSIR">KASSIR</option>
                <option value="TOVAR_QABUL_QILUVCHI">TOVAR_QABUL_QILUVCHI</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                <tr>
                  <th className="p-3">{t("table.time")}</th>
                  <th className="p-3">{t("table.user")}</th>
                  <th className="p-3">{t("table.role")}</th>
                  <th className="p-3">{t("table.action")}</th>
                  <th className="p-3">{t("table.section")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs
                  .filter((log) => {
                    if (auditRoleFilter !== "ALL" && log.userRole !== auditRoleFilter) return false;
                    if (auditSearch.trim()) {
                      const q = auditSearch.trim().toLowerCase();
                      return (
                        log.userName.toLowerCase().includes(q) ||
                        log.action.toLowerCase().includes(q) ||
                        log.entity.toLowerCase().includes(q)
                      );
                    }
                    return true;
                  })
                  .map((log) => (
                  <tr key={log._id} className="hover:bg-slate-50 transition">
                    <td className="p-3 font-mono text-slate-500">{formatDateTime(log.timestamp)}</td>
                    <td className="p-3 font-bold text-slate-800">{log.userName}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-800 border">
                        {log.userRole}
                      </span>
                    </td>
                    <td className="p-3 font-medium text-slate-900">{log.action}</td>
                    <td className="p-3 font-mono text-slate-500">{log.entity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 12: SOZLAMALAR */}
      {currentTab === "settings" && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs max-w-xl">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-1">
                <Settings className="w-5 h-5 text-blue-600" />
                {t("admin.section.settings")}
              </h2>
              <p className="text-xs text-slate-500">Tizim parametrlari, til va ogohlantirish chegaralarini belgilash</p>
            </div>
          </div>

          <div className="mb-5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
            <span className="text-xs font-bold text-slate-700">{t("admin.settings.language")}:</span>
            <LanguageSwitcher variant="light" />
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Do‘kon Nomi:</label>
              <input
                type="text"
                required
                value={settings.storeName}
                onChange={(e) => setSettings({ ...settings, storeName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Valyuta belgisi:</label>
              <input
                type="text"
                required
                value={settings.currency}
                onChange={(e) => setSettings({ ...settings, currency: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Kam qolgan tovar chegarasi (dona):
              </label>
              <input
                type="number"
                min="1"
                required
                value={settings.lowStockThreshold}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    lowStockThreshold: parseInt(e.target.value, 10) || 5,
                  })
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
              />
            </div>

            {/* Kassalararo Qaytarish Global Sozlamasi */}
            <div className="pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between">
                <div>
                  <label className="block text-xs font-semibold text-slate-800">
                    Kassalararo qaytarishga ruxsat (Global):
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Kassirlar boshqa kassadan sotilgan cheklarni qaytara olishi uchun do‘kon ruxsati
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.allowCashierCrossRegisterReturns)}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        allowCashierCrossRegisterReturns: e.target.checked,
                      })
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md transition cursor-pointer"
            >
              Sozlamalarni saqlash
            </button>
          </form>
        </div>
      )}

      {/* MODAL: KASSIRNI TASDIQLASH VA KASSA BIRIKTIRISH */}
      {approvingCashier && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 mb-1">Kassirni Tasdiqlash</h3>
            <p className="text-xs text-slate-500 mb-4">
              Xodim: <strong className="text-slate-800">{approvingCashier.name}</strong> ({approvingCashier.login})
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Biriktiriladigan Kassani tanlang:
                </label>
                <select
                  value={assignedRegForApproval}
                  onChange={(e) => setAssignedRegForApproval(e.target.value)}
                  className="w-full p-2.5 border border-slate-300 rounded-xl text-xs font-bold bg-white"
                >
                  {registers.map((r) => (
                    <option key={r._id} value={r._id}>
                      {r.name} ({r.code})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  Kassir faqat ushbu tanlangan kassada savdo qila oladi.
                </p>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setApprovingCashier(null)}
                  className="flex-1 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="button"
                  onClick={() => handleApproveUser(approvingCashier, assignedRegForApproval)}
                  className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow transition cursor-pointer"
                >
                  Tasdiqlash
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: YANGI TOVAR QO'SHISH / TAHRIRLASH */}
      {showAddProductModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-bold text-slate-900 mb-3">
              {editingProduct ? t("modal.editProduct") : t("modal.addProduct")}
            </h3>

            <form onSubmit={handleSaveProduct} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">{t("table.name")}:</label>
                <input
                  type="text"
                  required
                  value={prodForm.name}
                  onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                  placeholder="Klassik futbolka"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">SKU:</label>
                  <input
                    type="text"
                    required
                    value={prodForm.sku}
                    onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-slate-700">Shtrix-kod:</label>
                    <button
                      type="button"
                      onClick={handleGenerateBarcode}
                      className="text-[10px] text-blue-600 hover:text-blue-700 font-bold flex items-center gap-0.5 cursor-pointer"
                      title="Yangi unikal EAN-13 shtrix-kod yaratish"
                    >
                      <Sparkles className="w-3 h-3 text-blue-600" /> Avto-kod
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={prodForm.barcode}
                    onChange={(e) => setProdForm({ ...prodForm, barcode: e.target.value })}
                    placeholder="478000..."
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Kategoriya:</label>
                  <input
                    type="text"
                    value={prodForm.category}
                    onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">O‘lcham:</label>
                  <input
                    type="text"
                    value={prodForm.size}
                    onChange={(e) => setProdForm({ ...prodForm, size: e.target.value })}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Rang:</label>
                  <input
                    type="text"
                    value={prodForm.color}
                    onChange={(e) => setProdForm({ ...prodForm, color: e.target.value })}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Tannarx:</label>
                  <input
                    type="number"
                    value={prodForm.cost}
                    onChange={(e) => setProdForm({ ...prodForm, cost: parseFloat(e.target.value) || 0 })}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Sotuv narxi:</label>
                  <input
                    type="number"
                    value={prodForm.price}
                    onChange={(e) => setProdForm({ ...prodForm, price: parseFloat(e.target.value) || 0 })}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs font-bold text-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Qoldiq:</label>
                  <input
                    type="number"
                    value={prodForm.stock}
                    onChange={(e) => setProdForm({ ...prodForm, stock: parseInt(e.target.value, 10) || 0 })}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs font-bold"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={prodForm.allowDiscount}
                    onChange={(e) => setProdForm({ ...prodForm, allowDiscount: e.target.checked })}
                    className="w-4 h-4 mt-0.5 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-800">Chegirmalarga ruxsat berish</span>
                    <p className="text-[10px] text-slate-400">
                      Agar o‘chirilsa, bu mahsulotga do‘kon aksiyalari yoki kassir chegirmalari umuman qo‘llanilmaydi (narx to‘liq saqlanadi).
                    </p>
                  </div>
                </label>
              </div>

              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddProductModal(false)}
                  className="flex-1 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow transition cursor-pointer"
                >
                  Saqlash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: TO'G'RIDAN-TO'G'RI XODIM YARATISH */}
      {showAddStaffModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 mb-3">{t("modal.addStaff")}</h3>

            <form onSubmit={handleCreateStaff} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">{t("auth.fullName")}:</label>
                <input
                  type="text"
                  required
                  value={staffForm.name}
                  onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                  placeholder="Ali Valiev"
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Haqiqiy Email: <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={staffForm.email}
                    onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                    placeholder="kassir@kiyimpos.uz"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Telefon: <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={staffForm.phone}
                    onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                    placeholder="+998 90 123 45 67"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Rolni tanlang:</label>
                <select
                  value={staffForm.role}
                  onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value as UserRole })}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs font-bold"
                >
                  <option value="KASSIR">KASSIR (Kassa & Savdo)</option>
                  <option value="TOVAR_QABUL_QILUVCHI">TOVAR QABUL QILUVCHI (Ombor)</option>
                  <option value="ADMIN">ADMIN (Do‘kon Egasi)</option>
                </select>
              </div>

              {staffForm.role === "KASSIR" && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Biriktiriladigan Kassa:
                  </label>
                  <select
                    value={staffForm.registerId}
                    onChange={(e) => setStaffForm({ ...staffForm, registerId: e.target.value })}
                    className="w-full p-2 border border-slate-300 rounded-lg text-xs font-bold"
                  >
                    {registers.map((r) => (
                      <option key={r._id} value={r._id}>
                        {r.name} ({r.code})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Parol: <span className="text-red-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowStaffPassword(!showStaffPassword)}
                      className="text-[10px] text-blue-600 hover:text-blue-800 font-medium cursor-pointer"
                    >
                      {showStaffPassword ? "Yashirish" : "Ko‘rish"}
                    </button>
                  </div>
                  <input
                    type={showStaffPassword ? "text" : "password"}
                    required
                    value={staffForm.password}
                    onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                    placeholder="Kamida 8 ta belgi"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Parolni tasdiqlash: <span className="text-red-500">*</span>
                  </label>
                  <input
                    type={showStaffPassword ? "text" : "password"}
                    required
                    value={staffForm.confirmPassword}
                    onChange={(e) => setStaffForm({ ...staffForm, confirmPassword: e.target.value })}
                    placeholder="Parolni qayta kiriting"
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddStaffModal(false)}
                  className="flex-1 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow transition cursor-pointer"
                >
                  Yaratish
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CHEKNI KO'RISH */}
      {selectedSale && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200">
            <div className="font-mono text-xs border-b border-dashed border-slate-300 pb-3 mb-3">
              <div className="text-center font-bold text-sm">KIYIM STORE</div>
              <div className="text-center text-[10px] text-slate-500">Sotuv cheki nusxasi</div>

              <div className="mt-2 text-[10px] space-y-0.5 border-t border-b border-dashed border-slate-200 py-1">
                <div>Chek: {selectedSale.receiptNumber}</div>
                <div>Kassa: {selectedSale.registerName}</div>
                <div>Kassir: {selectedSale.cashierName}</div>
                <div>Sana: {formatDateTime(selectedSale.createdAt)}</div>
              </div>

              <div className="mt-2 space-y-1">
                {selectedSale.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between">
                    <div>
                      {it.name} ({it.size}/{it.color}) x{it.qty}
                    </div>
                    <div className="font-bold">{money(it.total)}</div>
                  </div>
                ))}
              </div>

              <div className="mt-2 pt-2 border-t border-slate-200 flex justify-between font-bold text-sm">
                <span>JAMI:</span>
                <span>{money(selectedSale.total)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedSale(null)}
              className="w-full py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 cursor-pointer"
            >
              Yopish
            </button>
          </div>
        </div>
      )}

      {/* MODAL: CHEGIRMA QO'SHISH / TAHRIRLASH */}
      {showAddDiscountModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900 mb-1">
              {editingDiscount ? "Chegirmani Tahrirlash" : "Yangi Chegirma / Aksiya Yaratish"}
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Kassirlar savdo vaqtida ushbu rasmiy chegirmalarni xaridorlarga qo‘llashi mumkin
            </p>

            <form onSubmit={handleSaveDiscount} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Chegirma Nomi:</label>
                <input
                  type="text"
                  required
                  placeholder="Yozgi aksiya 15%"
                  value={discountForm.name}
                  onChange={(e) => setDiscountForm({ ...discountForm, name: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-bold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Chegirma Turi:</label>
                  <select
                    value={discountForm.type}
                    onChange={(e) =>
                      setDiscountForm({ ...discountForm, type: e.target.value as "PERCENT" | "FIXED" })
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs font-bold bg-white"
                  >
                    <option value="PERCENT">Foizli (%)</option>
                    <option value="FIXED">Aniq summa (so‘m)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Qiymati ({discountForm.type === "PERCENT" ? "%" : "so‘m"}):
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={discountForm.type === "PERCENT" ? 100 : undefined}
                    required
                    value={discountForm.value}
                    onChange={(e) =>
                      setDiscountForm({ ...discountForm, value: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-bold text-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Promokod (Ixtiyoriy):
                </label>
                <input
                  type="text"
                  placeholder="YOZ15"
                  value={discountForm.code}
                  onChange={(e) => setDiscountForm({ ...discountForm, code: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                />
                <p className="text-[10px] text-slate-400 mt-0.5">Kassir yoki mijoz ushbu kod orqali chegirmadan foydalanishi mumkin</p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Min. Xarid Summasi:
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="5000"
                    placeholder="0 = cheklovsiz"
                    value={discountForm.minOrderAmount || ""}
                    onChange={(e) =>
                      setDiscountForm({ ...discountForm, minOrderAmount: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Maks. Chegirma:
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="5000"
                    placeholder="0 = cheklovsiz"
                    value={discountForm.maxDiscountAmount || ""}
                    onChange={(e) =>
                      setDiscountForm({ ...discountForm, maxDiscountAmount: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="pt-2">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={discountForm.isActive}
                    onChange={(e) => setDiscountForm({ ...discountForm, isActive: e.target.checked })}
                    className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span className="text-xs font-bold text-slate-800">Ushbu chegirma hozir faol bo‘lsin</span>
                </label>
              </div>

              <div className="flex gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddDiscountModal(false)}
                  className="flex-1 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow transition cursor-pointer"
                >
                  Saqlash
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: SHTRIX-KOD YORLIG'INI CHOP ETISH */}
      {printingProduct && (
        <BarcodePrintModal
          product={printingProduct}
          onClose={() => setPrintingProduct(null)}
        />
      )}

      {/* MODAL: YANGI HISOBDAN CHIQARISH */}
      {showAddWriteOffModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-red-600" />
                Tovarni Hisobdan Chiqarish (Write-Off)
              </h3>
              <button
                type="button"
                onClick={() => setShowAddWriteOffModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateWriteOff} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mahsulotni tanlang *
                </label>
                <select
                  value={writeOffProductId}
                  onChange={(e) => setWriteOffProductId(e.target.value)}
                  required
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-medium bg-white focus:ring-2 focus:ring-red-500"
                >
                  <option value="">-- Mahsulotni tanlang --</option>
                  {products.map((p) => (
                    <option key={p._id} value={p._id} disabled={p.stock <= 0}>
                      {p.name} ({p.size} / {p.color}) — Qoldiq: {p.stock} dona | Tannarx: {money(p.cost)}
                    </option>
                  ))}
                </select>
              </div>

              {writeOffProductId && (
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs">
                  {(() => {
                    const sel = products.find((p) => p._id === writeOffProductId);
                    if (!sel) return null;
                    return (
                      <div className="space-y-1">
                        <div className="font-bold text-slate-800">{sel.name}</div>
                        <div className="text-slate-500">
                          SKU: {sel.sku} | Shtrix-kod: {sel.barcode || "—"}
                        </div>
                        <div className="flex items-center justify-between text-slate-700 pt-1 border-t border-slate-200 mt-1">
                          <span>Mavjud ombor qoldig‘i:</span>
                          <strong className="text-sm font-extrabold text-slate-900">{sel.stock} dona</strong>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Miqdor (dona) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={products.find((p) => p._id === writeOffProductId)?.stock || 1}
                    value={writeOffQty}
                    onChange={(e) => setWriteOffQty(Math.max(1, parseInt(e.target.value) || 1))}
                    required
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Hisobdan chiqarish sababi *
                  </label>
                  <select
                    value={writeOffReason}
                    onChange={(e) => setWriteOffReason(e.target.value as WriteOffReason)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold bg-white"
                  >
                    <option value="NUQSON">Ishlab chiqarish nuqsoni (Brak)</option>
                    <option value="SHIKASTLANGAN">Shikastlangan / Yirtilgan</option>
                    <option value="YOQOLGAN">Yo‘qolgan / O‘g‘irlangan</option>
                    <option value="YAROQSIZ">Eskirgan / Yaroqsiz</option>
                    <option value="INVENTARIZATSIYA_FARQI">Inventarizatsiya kamomadi</option>
                    <option value="BOSHQA">Boshqa sabab</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Izoh yoki dalolatnoma (ixtiyoriy)
                </label>
                <textarea
                  rows={2}
                  placeholder="Sabab tafsilotlari yoki akt raqami..."
                  value={writeOffNote}
                  onChange={(e) => setWriteOffNote(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
                />
              </div>

              <div className="flex gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddWriteOffModal(false)}
                  className="flex-1 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={submittingWriteOff || !writeOffProductId}
                  className="flex-1 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold shadow transition cursor-pointer"
                >
                  {submittingWriteOff ? "Chiqarilmoqda..." : "Hisobdan chiqarish"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: QAYTARISH HUJJATI TAFSILOTLARI */}
      {selectedReturn && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div>
                <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-rose-600" />
                  Qaytarish Hujjati: {selectedReturn.returnNumber}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Chek: <strong>{selectedReturn.saleReceiptNumber || selectedReturn.receiptNumber}</strong> | Sana: {formatDateTime(selectedReturn.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReturn(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200 mb-4 text-xs">
              <div>
                <div className="text-slate-500 text-[10px]">Kassir:</div>
                <div className="font-bold text-slate-800">{selectedReturn.cashierName}</div>
              </div>
              <div>
                <div className="text-slate-500 text-[10px]">Kassa:</div>
                <div className="font-bold text-slate-800">{selectedReturn.registerName || selectedReturn.registerId}</div>
              </div>
              <div>
                <div className="text-slate-500 text-[10px]">Qaytarish Usuli:</div>
                <div className="font-bold text-slate-800">{selectedReturn.refundMethod}</div>
              </div>
              <div>
                <div className="text-slate-500 text-[10px]">Jami Qaytarildi:</div>
                <div className="font-extrabold text-rose-700">{money(selectedReturn.totalRefundAmount)}</div>
              </div>
            </div>

            {selectedReturn.refundReference && (
              <div className="mb-4 p-2.5 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900">
                <strong>Terminal RRN / Slip:</strong> {selectedReturn.refundReference}
              </div>
            )}

            <div className="space-y-2 mb-4">
              <div className="text-xs font-bold text-slate-700">Qaytarilgan mahsulotlar:</div>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                    <tr>
                      <th className="p-2.5">Nomi</th>
                      <th className="p-2.5">O‘lcham / Rang</th>
                      <th className="p-2.5 text-center">Miqdor</th>
                      <th className="p-2.5 text-right">Qaytarilgan Narx</th>
                      <th className="p-2.5">Omborga Holati</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedReturn.items.map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2.5 font-bold text-slate-800">{it.name}</td>
                        <td className="p-2.5 text-slate-600">{it.size} / {it.color}</td>
                        <td className="p-2.5 text-center font-bold">{it.returnQty} dona</td>
                        <td className="p-2.5 text-right font-bold text-rose-700">
                          {money((it.refundUnitAmount ?? it.refundPrice ?? 0) * it.returnQty)}
                        </td>
                        <td className="p-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              it.condition === "RESTOCKED"
                                ? "bg-emerald-100 text-emerald-800"
                                : it.condition === "DEFECTIVE"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {it.condition}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedReturn(null)}
                className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: HISOBDAN CHIQARISH TAFSILOTLARI */}
      {selectedWriteOff && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div>
                <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-red-600" />
                  Hisobdan Chiqarish Hujjati: {selectedWriteOff.docNumber || selectedWriteOff.writeOffNumber}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Sana: {formatDateTime(selectedWriteOff.createdAt)} | Mas'ul: <strong>{selectedWriteOff.authorName || selectedWriteOff.userName}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedWriteOff(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200 mb-4 text-xs">
              <div>
                <div className="text-slate-500 text-[10px]">Mas'ul Xodim:</div>
                <div className="font-bold text-slate-800">{selectedWriteOff.authorName || selectedWriteOff.userName}</div>
              </div>
              <div>
                <div className="text-slate-500 text-[10px]">Roli:</div>
                <div className="font-bold text-slate-800">{selectedWriteOff.authorRole || selectedWriteOff.userRole}</div>
              </div>
              <div>
                <div className="text-slate-500 text-[10px]">Jami Tovarlar:</div>
                <div className="font-bold text-slate-800">{selectedWriteOff.totalItemsCount ?? selectedWriteOff.totalQuantity} dona</div>
              </div>
              <div>
                <div className="text-slate-500 text-[10px]">Tannarx Zarari:</div>
                <div className="font-extrabold text-red-700">{money(selectedWriteOff.totalCostAmount ?? selectedWriteOff.totalCost ?? 0)}</div>
              </div>
            </div>

            {(selectedWriteOff.note || selectedWriteOff.generalNote) && (
              <div className="mb-4 p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                <strong>Izoh / Dalolatnoma:</strong> {selectedWriteOff.note || selectedWriteOff.generalNote}
              </div>
            )}

            <div className="space-y-2 mb-4">
              <div className="text-xs font-bold text-slate-700">Chiqarilgan mahsulotlar:</div>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-600 uppercase font-semibold">
                    <tr>
                      <th className="p-2.5">Nomi & SKU</th>
                      <th className="p-2.5">O‘lcham / Rang</th>
                      <th className="p-2.5 text-center">Miqdor</th>
                      <th className="p-2.5 text-right">Tannarxi</th>
                      <th className="p-2.5">Sabab</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedWriteOff.items.map((it, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2.5">
                          <div className="font-bold text-slate-800">{it.name}</div>
                          <div className="text-[10px] text-slate-400">SKU: {it.sku}</div>
                        </td>
                        <td className="p-2.5 text-slate-600">{it.size} / {it.color}</td>
                        <td className="p-2.5 text-center font-bold text-red-700">{it.qty ?? it.quantity} dona</td>
                        <td className="p-2.5 text-right font-bold text-slate-800">{money((it.costPrice ?? it.cost ?? 0) * (it.qty ?? it.quantity ?? 1))}</td>
                        <td className="p-2.5 text-slate-700 font-medium">{it.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSelectedWriteOff(null)}
                className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Smena Z-Hisobot / X-Hisobot Termal Modali */}
      <ShiftReportModal
        isOpen={showShiftReportModal}
        onClose={() => {
          setShowShiftReportModal(false);
          setSelectedShiftForReport(null);
        }}
        report={selectedShiftForReport}
        reportType={selectedShiftForReport?.status === "closed" ? "Z" : "X"}
      />
    </div>
  );
}

