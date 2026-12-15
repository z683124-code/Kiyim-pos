"use client";

import { useEffect, useState, useMemo, useRef } from "react";
import {
  Search,
  ScanBarcode,
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  CreditCard,
  Banknote,
  Smartphone,
  CheckCircle2,
  Printer,
  X,
  Clock,
  Shirt,
  Calendar,
  AlertCircle,
  Receipt,
  RotateCcw,
  History,
  FileText,
  Tag,
  ArrowRight,
  BadgePercent,
  Percent,
  ShieldAlert,
  ShieldCheck,
  Camera,
  Sparkles,
  Zap,
  PauseCircle,
  Layers,
  HelpCircle,
  Keyboard,
} from "lucide-react";
import {
  Product,
  Sale,
  SaleItem,
  Discount,
  StoreSettings,
  ParkedCart,
  PaymentMethod,
  SplitPaymentDetail,
  ReturnRecord,
  ReturnItem,
  ReturnStockCondition,
  RefundMethod,
  CashShift,
  XReport,
  ZReport,
  BonusCard,
} from "@/types";
import { useCashier } from "./context";
import { money as formatMoney, formatDateTime as fmtDateTime, formatDate as fmtDate } from "@/lib/format";
import { fetchWithAuth } from "@/lib/api-client";
import BonusCardsTab from "@/components/BonusCardsTab";
import CameraQRScanner from "@/components/CameraQRScanner";
import ShortcutHelpModal from "@/components/ShortcutHelpModal";
import ParkCartModal from "@/components/ParkCartModal";
import ParkedCartsListModal from "@/components/ParkedCartsListModal";
import ThermalReceiptModal from "@/components/ThermalReceiptModal";
import ReturnReceiptModal from "@/components/ReturnReceiptModal";
import ShiftReportModal from "@/components/ShiftReportModal";
import { parseScannerInput, playAudioFeedback } from "@/lib/barcode";
import { useLanguage } from "@/lib/i18n/context";

export default function CashierPage() {
  const { t, locale } = useLanguage();
  const money = (n: number | undefined | null) => formatMoney(n, locale);
  const formatDate = (d: string | undefined | null) => fmtDate(d, locale);
  const formatDateTime = (d: string | undefined | null) => fmtDateTime(d, locale);
  const {
    user,
    currentTab,
    setCurrentTab,
    activeShift,
    loadingShift,
    refreshActiveShift,
    setOpenShiftModalOpen,
    setCloseShiftModalOpen,
  } = useCashier();

  // Core Data
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [storeSettings, setStoreSettings] = useState<StoreSettings | null>(null);
  const [cashierShifts, setCashierShifts] = useState<CashShift[]>([]);
  const [loadingShifts, setLoadingShifts] = useState(false);
  const [selectedShiftForReport, setSelectedShiftForReport] = useState<CashShift | null>(null);
  const [shiftReportType, setShiftReportType] = useState<"X" | "Z">("Z");
  const [showShiftReportModal, setShowShiftReportModal] = useState(false);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingSales, setLoadingSales] = useState(false);

  // POS State
  const [search, setSearch] = useState("");
  const [barcodeInput, setBarcodeInput] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("Barchasi");
  const [cart, setCart] = useState<{ product: Product; qty: number }[]>([]);
  
  // Professional Barcode & Scanner State
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [lastScannedProduct, setLastScannedProduct] = useState<Product | null>(null);
  const [scanNotice, setScanNotice] = useState<{ type: "success" | "limit" | "error"; text: string } | null>(null);
  const [isScannerActive] = useState(true);
  const scanBufferRef = useRef<string>("");
  const lastKeyTimeRef = useRef<number>(0);

  // Professional Discount Management State
  const [discountMode, setDiscountMode] = useState<"none" | "promo" | "manual">("none");
  const [selectedPromoId, setSelectedPromoId] = useState<string>("");
  const [manualDiscountSum, setManualDiscountSum] = useState<number>(0);

  // Bonus Card POS Integration State
  const [bonusCardInput, setBonusCardInput] = useState<string>("");
  const [selectedBonusCard, setSelectedBonusCard] = useState<BonusCard | null>(null);
  const [bonusCardError, setBonusCardError] = useState<string>("");
  const [lookingUpBonusCard, setLookingUpBonusCard] = useState<boolean>(false);
  const [requestedBonus, setRequestedBonus] = useState<number>(0);
  const [bonusPreview, setBonusPreview] = useState<{
    freeItemCount: number;
    freeItemDiscount: number;
    maxBonusAllowed: number;
    bonusUsed: number;
    totalPaid: number;
    bonusEarned: number;
  } | null>(null);
  const [bonusPreviewError, setBonusPreviewError] = useState<string>("");
  const [loadingBonusPreview, setLoadingBonusPreview] = useState<boolean>(false);

  // Payment Modal State
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentType, setPaymentType] = useState<PaymentMethod>("Naqd");
  const [cashGiven, setCashGiven] = useState<string>("");
  const [submittingSale, setSubmittingSale] = useState(false);
  const [saleError, setSaleError] = useState("");
  const [cardOperatorConfirmed, setCardOperatorConfirmed] = useState(false);
  const [cardApprovalCode, setCardApprovalCode] = useState("");
  const [splitCash, setSplitCash] = useState<string>("");
  const [splitCard, setSplitCard] = useState<string>("");
  const [splitClick, setSplitClick] = useState<string>("");
  const [splitPayme, setSplitPayme] = useState<string>("");
  const [clientSaleId, setClientSaleId] = useState<string>("");

  // Receipt Modal State
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);
  const [showThermalReceiptModal, setShowThermalReceiptModal] = useState(false);
  const [selectedSaleForThermal, setSelectedSaleForThermal] = useState<Sale | null>(null);

  // Returns (Mahsulotni Qaytarish) State
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [loadingReturns, setLoadingReturns] = useState(false);
  const [returnSearchQuery, setReturnSearchQuery] = useState("");
  const [searchingReturnSale, setSearchingReturnSale] = useState(false);
  const [foundSaleForReturn, setFoundSaleForReturn] = useState<Sale | null>(null);
  const [saleReturnsHistory, setSaleReturnsHistory] = useState<ReturnRecord[]>([]);
  const [selectedReturnItems, setSelectedReturnItems] = useState<
    Record<
      string,
      {
        selected: boolean;
        returnQty: number;
        maxAvailable: number;
        alreadyReturned: number;
        condition: ReturnStockCondition;
        reason: string;
        note: string;
      }
    >
  >({});
  const [returnRefundMethod, setReturnRefundMethod] = useState<RefundMethod>("Naqd");
  const [returnRefundRef, setReturnRefundRef] = useState("");
  const [returnGeneralReason, setReturnGeneralReason] = useState("Mijoz fikrini o‘zgartirdi");
  const [submittingReturn, setSubmittingReturn] = useState(false);
  const [returnError, setReturnError] = useState("");
  const [returnSuccessMsg, setReturnSuccessMsg] = useState("");
  const [completedReturnRecord, setCompletedReturnRecord] = useState<ReturnRecord | null>(null);
  const [showReturnReceiptModal, setShowReturnReceiptModal] = useState(false);
  const [isCrossRegisterReturn, setIsCrossRegisterReturn] = useState(false);
  const [crossRegisterSaleInfo, setCrossRegisterSaleInfo] = useState<{ originalRegisterId: string; originalRegisterName: string } | null>(null);

  // Parked Carts (Hold / Park) & Shortcuts State
  const [parkedCarts, setParkedCarts] = useState<ParkedCart[]>([]);
  const [loadingParkedCarts, setLoadingParkedCarts] = useState(false);
  const [showParkModal, setShowParkModal] = useState(false);
  const [showParkedListModal, setShowParkedListModal] = useState(false);
  const [showShortcutHelp, setShowShortcutHelp] = useState(false);
  const [selectedCartProductId, setSelectedCartProductId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Fetch Products
  const fetchProducts = async () => {
    try {
      setLoadingProducts(true);
      const res = await fetchWithAuth("/api/products");
      const data = await res.json();
      if (data.success) {
        setProducts(data.products || []);
      }
    } catch (err) {
      console.error("Error fetching products", err);
    } finally {
      setLoadingProducts(false);
    }
  };

  // Fetch Cashier's Sales (Isolated to user's registerId)
  const fetchMySales = async () => {
    if (!user.registerId) return;
    try {
      setLoadingSales(true);
      const res = await fetchWithAuth(`/api/sales?registerId=${user.registerId}`);
      const data = await res.json();
      if (data.success) {
        setSales(data.sales || []);
      }
    } catch (err) {
      console.error("Error fetching cashier sales", err);
    } finally {
      setLoadingSales(false);
    }
  };

  // Fetch Discounts & Store Settings
  const fetchDiscountsAndSettings = async () => {
    try {
      const [dRes, sRes] = await Promise.all([
        fetchWithAuth("/api/discounts"),
        fetchWithAuth("/api/settings"),
      ]);
      const [dData, sData] = await Promise.all([dRes.json(), sRes.json()]);
      if (dData.success) setDiscounts(dData.discounts || []);
      if (sData.success && sData.settings) setStoreSettings(sData.settings);
    } catch (err) {
      console.error("Error fetching discounts or settings", err);
    }
  };

  // Fetch Parked Carts (Hold / Park)
  const fetchParkedCarts = async () => {
    try {
      setLoadingParkedCarts(true);
      const res = await fetchWithAuth("/api/parked-carts");
      const data = await res.json();
      if (data.success) {
        setParkedCarts(data.parkedCarts || []);
      }
    } catch (err) {
      console.error("Error fetching parked carts", err);
    } finally {
      setLoadingParkedCarts(false);
    }
  };

  // Fetch Returns
  const fetchMyReturns = async () => {
    try {
      setLoadingReturns(true);
      const res = await fetchWithAuth("/api/returns");
      const data = await res.json();
      if (data.success) {
        setReturns(data.returns || []);
      }
    } catch (err) {
      console.error("Error fetching cashier returns", err);
    } finally {
      setLoadingReturns(false);
    }
  };

  // Fetch Cashier's Shifts
  const fetchMyShifts = async () => {
    try {
      setLoadingShifts(true);
      const res = await fetchWithAuth("/api/shifts", { cache: "no-store" });
      const data = await res.json();
      if (data.success && Array.isArray(data.shifts)) {
        setCashierShifts(data.shifts);
      }
    } catch (err) {
      console.error("Error fetching cashier shifts", err);
    } finally {
      setLoadingShifts(false);
    }
  };

  useEffect(() => {
    fetchProducts();
    fetchMySales();
    fetchDiscountsAndSettings();
    fetchParkedCarts();
    fetchMyReturns();
    fetchMyShifts();
  }, [user.registerId]);

  // Categories list
  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ["Barchasi", ...Array.from(set)];
  }, [products]);

  // Filtered Products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchCat = selectedCategory === "Barchasi" || p.category === selectedCategory;
      const s = search.toLowerCase().trim();
      const matchSearch =
        !s ||
        p.name.toLowerCase().includes(s) ||
        p.sku.toLowerCase().includes(s) ||
        p.barcode.includes(s) ||
        p.color.toLowerCase().includes(s) ||
        p.size.toLowerCase().includes(s);
      return matchCat && matchSearch;
    });
  }, [products, selectedCategory, search]);

  // Add to cart
  const addToCart = (product: Product) => {
    if (product.stock <= 0) return;

    setCart((prev) => {
      const existing = prev.find((item) => item.product._id === product._id);
      if (existing) {
        if (existing.qty >= product.stock) return prev; // Cannot exceed stock
        return prev.map((item) =>
          item.product._id === product._id ? { ...item, qty: item.qty + 1 } : item
        );
      }
      return [...prev, { product, qty: 1 }];
    });
  };

  // Notice & Audio Feedback
  const showScanNotice = (type: "success" | "limit" | "error", text: string) => {
    setScanNotice({ type, text });
    playAudioFeedback(type);
    setTimeout(() => {
      setScanNotice((prev) => (prev?.text === text ? null : prev));
    }, 3200);
  };

  // Professional Barcode & QR Processing
  const handleProcessBarcode = async (rawCode: string) => {
    const code = parseScannerInput(rawCode);
    if (!code) return;

    // 1. Check local products state first
    let matched = products.find(
      (p) => p.barcode === code || p.sku.toUpperCase() === code.toUpperCase()
    );

    // 2. If not found locally, query dedicated endpoint
    if (!matched) {
      try {
        const res = await fetchWithAuth(`/api/products/barcode/${encodeURIComponent(code)}`);
        const data = await res.json();
        if (data.success && data.product) {
          matched = data.product;
          setProducts((prev) => {
            if (prev.some((p) => p._id === data.product._id)) return prev;
            return [data.product, ...prev];
          });
        }
      } catch (err) {
        console.error("Barcode lookup error", err);
      }
    }

    if (!matched) {
      showScanNotice("error", `Shtrix-kod: "${code}" bo‘yicha tovar topilmadi!`);
      return;
    }

    if (matched.stock <= 0) {
      showScanNotice("error", `"${matched.name}" omborda qolmagan (0 dona)!`);
      return;
    }

    const inCart = cart.find((item) => item.product._id === matched._id);
    if (inCart && inCart.qty >= matched.stock) {
      showScanNotice(
        "limit",
        `"${matched.name}" bo‘yicha qoldiq yetarli emas (Maksimal: ${matched.stock} dona)!`
      );
      return;
    }

    // Add to cart & visual/audio feedback
    addToCart(matched);
    setLastScannedProduct(matched);
    showScanNotice(
      "success",
      `"${matched.name}" (${matched.size} / ${matched.color}) savatga qo‘shildi!`
    );
  };

  // Barcode scanner auto-submit handler
  const handleBarcodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = barcodeInput.trim();
    if (!code) return;
    handleProcessBarcode(code);
    setBarcodeInput("");
  };

  // Park current cart
  const handleParkCurrentCart = async (name: string, note: string) => {
    if (cart.length === 0) {
      showScanNotice("limit", "Savat bo‘sh! Saqlash uchun kamida 1 ta tovar qo‘shing.");
      return;
    }

    try {
      const payload = {
        name,
        note,
        items: cart.map((item) => ({
          productId: item.product._id,
          qty: item.qty,
        })),
        discountMode,
        selectedPromoId,
        manualDiscountSum,
      };

      const res = await fetchWithAuth("/api/parked-carts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (data.success && data.parkedCart) {
        setParkedCarts((prev) => [data.parkedCart, ...prev]);
        clearCart();
        showScanNotice("success", `Savat muvaffaqiyatli saqlandi! (${data.parkedCart.name})`);
      } else {
        showScanNotice("error", data.error || "Savatni saqlashda xatolik yuz berdi");
      }
    } catch (err: any) {
      showScanNotice("error", "Server bilan aloqa xatosi: " + err.message);
    }
  };

  // Restore parked cart
  const handleRestoreParkedCart = async (parkedCart: ParkedCart) => {
    try {
      const res = await fetchWithAuth(`/api/parked-carts/${parkedCart._id}`);
      const data = await res.json();

      if (!data.success || !data.parkedCart) {
        showScanNotice("error", data.error || "Savat ma'lumotlarini yuklab bo‘lmadi");
        return;
      }

      const restoredCartItems: { product: Product; qty: number }[] = [];
      const adjustments: string[] = [];

      for (const item of parkedCart.items) {
        let liveProd = products.find((p) => p._id === item.productId);
        if (!liveProd) {
          const pRes = await fetchWithAuth(`/api/products/${item.productId}`);
          const pData = await pRes.json();
          if (pData.success) liveProd = pData.product;
        }

        if (!liveProd || liveProd.stock <= 0) {
          adjustments.push(`"${item.name}" omborda qolmaganligi sababli o‘chirildi`);
          continue;
        }

        let targetQty = item.qty;
        if (targetQty > liveProd.stock) {
          targetQty = liveProd.stock;
          adjustments.push(`"${item.name}" qoldig‘i kamayganligi sababli ${targetQty} dona qilindi`);
        }

        restoredCartItems.push({
          product: liveProd,
          qty: targetQty,
        });
      }

      if (restoredCartItems.length === 0) {
        showScanNotice("error", "Ushbu savatdagi tovarlarning barchasi omborda tugagan!");
        return;
      }

      setCart(restoredCartItems);
      setDiscountMode(parkedCart.discountMode || "none");
      setSelectedPromoId(parkedCart.selectedPromoId || "");
      setManualDiscountSum(parkedCart.manualDiscountSum || 0);

      // Remove from parked carts
      await fetchWithAuth(`/api/parked-carts/${parkedCart._id}`, { method: "DELETE" });
      setParkedCarts((prev) => prev.filter((c) => c._id !== parkedCart._id));

      if (adjustments.length > 0) {
        alert("Diqqat! Saqlangan savat tiklandi, ammo ayrim qoldiqlar o‘zgargan:\n\n• " + adjustments.join("\n• "));
      }

      showScanNotice("success", `"${parkedCart.name}" savati tiklandi! (${restoredCartItems.length} ta tovar)`);
    } catch (err: any) {
      showScanNotice("error", "Savatni tiklashda xatolik: " + err.message);
    }
  };

  // Delete parked cart
  const handleDeleteParkedCart = async (cartId: string) => {
    try {
      const res = await fetchWithAuth(`/api/parked-carts/${cartId}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        setParkedCarts((prev) => prev.filter((c) => c._id !== cartId));
        showScanNotice("limit", "Saqlangan savat bekor qilindi");
      } else {
        showScanNotice("error", data.error || "O‘chirishda xatolik");
      }
    } catch (err: any) {
      showScanNotice("error", "Server bilan aloqa xatosi: " + err.message);
    }
  };

  // Global Keyboard Shortcuts (F2, F4, F8, F9, F1, Esc, Del) & USB HID Scanner Keydown Listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement?.tagName || "").toLowerCase();
      const activeType = ((document.activeElement as HTMLInputElement)?.type || "").toLowerCase();
      const isInputFocused =
        activeTag === "textarea" || (activeTag === "input" && activeType !== "checkbox" && activeType !== "radio");

      // 1. ESCAPE: Closes open modal
      if (e.key === "Escape") {
        if (showShortcutHelp) { e.preventDefault(); setShowShortcutHelp(false); return; }
        if (showParkModal) { e.preventDefault(); setShowParkModal(false); return; }
        if (showParkedListModal) { e.preventDefault(); setShowParkedListModal(false); return; }
        if (showCameraModal) { e.preventDefault(); setShowCameraModal(false); return; }
        if (showPaymentModal) { e.preventDefault(); setShowPaymentModal(false); return; }
        if (showThermalReceiptModal) { e.preventDefault(); setShowThermalReceiptModal(false); return; }
        if (showReturnReceiptModal) { e.preventDefault(); setShowReturnReceiptModal(false); return; }
        if (completedSale) { e.preventDefault(); setCompletedSale(null); return; }
        return;
      }

      // If a blocking modal is open, don't execute POS action shortcuts
      const isAnyModalOpen =
        showShortcutHelp || showParkModal || showParkedListModal || showCameraModal || showPaymentModal || showThermalReceiptModal || showReturnReceiptModal || completedSale;

      if (isAnyModalOpen) return;

      // 2. F2: Focus Product Search Input
      if (e.key === "F2") {
        e.preventDefault();
        if (currentTab !== "pos") setCurrentTab("pos");
        setTimeout(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }, 50);
        return;
      }

      // 3. F4: Open Payment Modal
      if (e.key === "F4") {
        e.preventDefault();
        if (cart.length > 0) {
          handleOpenCheckout();
        } else {
          showScanNotice("limit", "Savat bo‘sh! To‘lovga o‘tish uchun avval mahsulot qo‘shing.");
        }
        return;
      }

      // 4. F8: Hold / Park Current Cart
      if (e.key === "F8") {
        e.preventDefault();
        if (cart.length > 0) {
          setShowParkModal(true);
        } else {
          showScanNotice("limit", "Savat bo‘sh! Saqlash uchun kamida 1 ta mahsulot qo‘shing.");
        }
        return;
      }

      // 5. F9: Open Parked Carts List
      if (e.key === "F9") {
        e.preventDefault();
        fetchParkedCarts();
        setShowParkedListModal(true);
        return;
      }

      // 6. F1: Help / Shortcuts Guide
      if (e.key === "F1") {
        e.preventDefault();
        setShowShortcutHelp(true);
        return;
      }

      // 7. DELETE: Remove selected item from cart (ONLY when NOT focused in text input!)
      if (e.key === "Delete") {
        if (!isInputFocused && cart.length > 0) {
          e.preventDefault();
          const targetId = selectedCartProductId || cart[cart.length - 1].product._id;
          const targetItem = cart.find((c) => c.product._id === targetId);
          removeFromCart(targetId);
          if (selectedCartProductId === targetId) {
            setSelectedCartProductId(null);
          }
          if (targetItem) {
            showScanNotice("limit", `"${targetItem.product.name}" savatdan olib tashlandi.`);
          }
          return;
        }
      }

      // 8. USB HID Barcode Scanner Keydown Handling
      const now = Date.now();
      const timeDiff = now - lastKeyTimeRef.current;
      lastKeyTimeRef.current = now;

      // Enter key indicates end of USB scanner transmission
      if (e.key === "Enter") {
        if (scanBufferRef.current.length >= 3) {
          const scanned = scanBufferRef.current;
          scanBufferRef.current = "";
          e.preventDefault();
          handleProcessBarcode(scanned);
          return;
        }
        scanBufferRef.current = "";
        return;
      }

      // If user is focused on a normal input field and typing at human speed (> 75ms)
      if (isInputFocused && timeDiff > 75 && scanBufferRef.current.length === 0) {
        return;
      }

      // Only capture printable single characters
      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (timeDiff < 75 || scanBufferRef.current.length > 0) {
          scanBufferRef.current += e.key;
        } else {
          scanBufferRef.current = e.key;
        }

        // Auto reset buffer if scanner stalls
        setTimeout(() => {
          if (Date.now() - lastKeyTimeRef.current >= 150) {
            scanBufferRef.current = "";
          }
        }, 160);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    showShortcutHelp,
    showParkModal,
    showParkedListModal,
    showCameraModal,
    showPaymentModal,
    showThermalReceiptModal,
    showReturnReceiptModal,
    completedSale,
    cart,
    selectedCartProductId,
    currentTab,
  ]);

  // Cart quantity controls
  const updateQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product._id === productId) {
            const newQty = item.qty + delta;
            if (newQty <= 0) return null;
            if (newQty > item.product.stock) return item;
            return { ...item, qty: newQty };
          }
          return item;
        })
        .filter(Boolean) as { product: Product; qty: number }[]
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.product._id !== productId));
  };

  const clearCart = () => {
    setCart([]);
    setDiscountMode("none");
    setSelectedPromoId("");
    setManualDiscountSum(0);
    setBonusCardInput("");
    setSelectedBonusCard(null);
    setBonusCardError("");
    setRequestedBonus(0);
    setBonusPreview(null);
    setBonusPreviewError("");
    setSaleError("");
  };

  const handleLookupBonusCard = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = bonusCardInput.replace(/\D/g, "");
    if (clean.length !== 16) {
      setBonusCardError("16 xonali karta raqamini to‘liq kiriting");
      return;
    }
    setLookingUpBonusCard(true);
    setBonusCardError("");
    try {
      const res = await fetchWithAuth(`/api/bonus-cards?card=${clean}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.success || !data.card) {
        setSelectedBonusCard(null);
        setRequestedBonus(0);
        setBonusPreview(null);
        setBonusCardError(data.error || "Bonus karta topilmadi");
        return;
      }
      setSelectedBonusCard(data.card);
      setRequestedBonus(0);
    } catch {
      setBonusCardError("Kartani tekshirishda server xatosi");
    } finally {
      setLookingUpBonusCard(false);
    }
  };

  const clearBonusCard = () => {
    setBonusCardInput("");
    setSelectedBonusCard(null);
    setBonusCardError("");
    setRequestedBonus(0);
    setBonusPreview(null);
    setBonusPreviewError("");
  };

  // Cart Calculations
  const subtotal = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.product.price * item.qty, 0);
  }, [cart]);

  // Eligible Subtotal (only products that allow discounts)
  const eligibleSubtotal = useMemo(() => {
    return cart.reduce((sum, item) => {
      if (item.product.allowDiscount === false) return sum;
      return sum + item.product.price * item.qty;
    }, 0);
  }, [cart]);

  const selectedPromo = useMemo(() => {
    return discounts.find((d) => d._id === selectedPromoId) || null;
  }, [discounts, selectedPromoId]);

  // Server-aligned Discount Calculation
  const calculatedDiscount = useMemo(() => {
    if (cart.length === 0 || discountMode === "none") return 0;

    if (discountMode === "promo" && selectedPromo) {
      if (selectedPromo.minOrderAmount && subtotal < selectedPromo.minOrderAmount) {
        return 0;
      }
      let disc = 0;
      if (selectedPromo.type === "PERCENT") {
        disc = Math.round((eligibleSubtotal * selectedPromo.value) / 100);
      } else {
        disc = Math.min(eligibleSubtotal, selectedPromo.value);
      }
      if (selectedPromo.maxDiscountAmount && selectedPromo.maxDiscountAmount > 0) {
        disc = Math.min(disc, selectedPromo.maxDiscountAmount);
      }
      return Math.max(0, disc);
    }

    if (discountMode === "manual") {
      if (!storeSettings?.allowCashierDiscount) return 0;
      const maxPercent = storeSettings.maxCashierDiscountPercent || 10;
      const maxFixed = storeSettings.maxCashierDiscountFixed || 50000;
      const maxAllowed = Math.min((subtotal * maxPercent) / 100, maxFixed);
      return Math.max(0, Math.min(manualDiscountSum, maxAllowed));
    }

    return 0;
  }, [discountMode, selectedPromo, subtotal, eligibleSubtotal, manualDiscountSum, storeSettings, cart.length]);

  const grandTotal = useMemo(() => {
    if (bonusPreview) return bonusPreview.totalPaid;
    return Math.max(0, subtotal - calculatedDiscount);
  }, [subtotal, calculatedDiscount, bonusPreview]);

  useEffect(() => {
    if (!selectedBonusCard || cart.length === 0) {
      setBonusPreview(null);
      setBonusPreviewError("");
      return;
    }
    let cancelled = false;
    setLoadingBonusPreview(true);
    fetchWithAuth("/api/sales/bonus-preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: cart.map((i) => ({ productId: i.product._id, qty: i.qty })),
        bonusCardNumber: selectedBonusCard.cardNumber,
        existingDiscount: calculatedDiscount,
        requestedBonus,
      }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data.success && data.preview) {
          setBonusPreview(data.preview);
          setBonusPreviewError("");
        } else {
          setBonusPreviewError(data.error || "Bonus hisoblashda xatolik");
        }
      })
      .catch(() => {
        if (!cancelled) setBonusPreviewError("Server bilan aloqa xatosi");
      })
      .finally(() => {
        if (!cancelled) setLoadingBonusPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cart, selectedBonusCard, requestedBonus, calculatedDiscount]);

  // Open checkout modal
  const handleOpenCheckout = () => {
    if (cart.length === 0) return;
    setCashGiven(grandTotal.toString());
    setCardOperatorConfirmed(false);
    setCardApprovalCode("");
    setSplitCash(grandTotal.toString());
    setSplitCard("0");
    setSplitClick("0");
    setSplitPayme("0");
    setClientSaleId(`sale_client_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`);
    setSaleError("");
    setShowPaymentModal(true);
  };

  // Calculate change
  const numericCashGiven = parseFloat(cashGiven) || 0;
  const changeToReturn = Math.max(0, numericCashGiven - grandTotal);

  // Split sums
  const numSplitCash = parseFloat(splitCash) || 0;
  const numSplitCard = parseFloat(splitCard) || 0;
  const numSplitClick = parseFloat(splitClick) || 0;
  const numSplitPayme = parseFloat(splitPayme) || 0;
  const totalSplitSum = numSplitCash + numSplitCard + numSplitClick + numSplitPayme;
  const splitDiff = grandTotal - totalSplitSum;

  // Submit Sale
  const handleCompleteSale = async () => {
    if (cart.length === 0) return;
    setSubmittingSale(true);
    setSaleError("");

    try {
      // Build paymentDetails
      const paymentDetailsPayload: any = {
        isSandbox: true,
      };

      if (paymentType === "Naqd" || paymentType === "Naqd pul") {
        if (numericCashGiven < grandTotal) {
          setSaleError(`Mijoz bergan summa yetarli emas! Jami: ${money(grandTotal)}, berildi: ${money(numericCashGiven)}`);
          setSubmittingSale(false);
          return;
        }
        paymentDetailsPayload.cashGiven = numericCashGiven;
        paymentDetailsPayload.changeReturned = changeToReturn;
      } else if (paymentType === "Plastik karta") {
        if (!cardOperatorConfirmed) {
          setSaleError("Bank terminalidan to‘lov tasdiqlanganini belgilang!");
          setSubmittingSale(false);
          return;
        }
        paymentDetailsPayload.terminalOperatorConfirmed = true;
        paymentDetailsPayload.cardApprovalCode = cardApprovalCode.trim() || undefined;
      } else if (paymentType === "Click") {
        paymentDetailsPayload.clickTransId = "CLK_" + Date.now();
      } else if (paymentType === "Payme") {
        paymentDetailsPayload.paymeTransId = "PAY_" + Date.now();
      } else if (paymentType === "Click / Payme") {
        paymentDetailsPayload.clickTransId = "ONLINE_" + Date.now();
      } else if (paymentType === "Aralash to‘lov") {
        if (Math.round(totalSplitSum) !== Math.round(grandTotal)) {
          setSaleError(`Aralash to‘lov qismlari yig‘indisi (${money(totalSplitSum)}) jami summaga (${money(grandTotal)}) teng bo‘lishi shart!`);
          setSubmittingSale(false);
          return;
        }

        const breakdown: SplitPaymentDetail[] = [];
        if (numSplitCash > 0) breakdown.push({ method: "Naqd", amount: numSplitCash });
        if (numSplitCard > 0) breakdown.push({ method: "Plastik karta", amount: numSplitCard });
        if (numSplitClick > 0) breakdown.push({ method: "Click", amount: numSplitClick });
        if (numSplitPayme > 0) breakdown.push({ method: "Payme", amount: numSplitPayme });

        if (breakdown.length < 2) {
          setSaleError("Aralash to‘lovda kamida 2 ta to‘lov usulini ko‘rsating!");
          setSubmittingSale(false);
          return;
        }

        if (numSplitCard > 0 && !cardOperatorConfirmed) {
          setSaleError("Aralash to‘lovdagi karta qismi uchun terminal tasdiqlanishi shart!");
          setSubmittingSale(false);
          return;
        }

        paymentDetailsPayload.splitBreakdown = breakdown;
        if (numSplitCash > 0) {
          paymentDetailsPayload.cashGiven = numericCashGiven >= numSplitCash ? numericCashGiven : numSplitCash;
          paymentDetailsPayload.changeReturned = Math.max(0, paymentDetailsPayload.cashGiven - numSplitCash);
        }
        if (numSplitCard > 0) {
          paymentDetailsPayload.terminalOperatorConfirmed = true;
          paymentDetailsPayload.cardApprovalCode = cardApprovalCode.trim() || undefined;
        }
      }

      const itemsPayload: SaleItem[] = cart.map((item) => ({
        productId: item.product._id,
        name: item.product.name,
        sku: item.product.sku,
        barcode: item.product.barcode,
        size: item.product.size,
        color: item.product.color,
        price: item.product.price,
        qty: item.qty,
        total: item.product.price * item.qty,
      }));

      const res = await fetchWithAuth("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: itemsPayload,
          discount: calculatedDiscount,
          discountId: discountMode === "promo" && selectedPromoId ? selectedPromoId : undefined,
          discountReason: discountMode === "manual" ? "Kassir ixtiyoriy chegirmasi" : undefined,
          paymentType,
          paymentDetails: paymentDetailsPayload,
          clientSaleId: clientSaleId || undefined,
          registerId: user.registerId,
          bonusCardNumber: selectedBonusCard?.cardNumber || undefined,
          requestedBonus: selectedBonusCard ? requestedBonus : 0,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setSaleError(data.error || "Sotuvni amalga oshirishda xatolik yuz berdi");
        return;
      }

      // Success
      setCompletedSale(data.sale);
      setSelectedSaleForThermal(data.sale);
      setShowThermalReceiptModal(true);
      setShowPaymentModal(false);
      clearCart();
      fetchProducts(); // update stock
      fetchMySales(); // update cashier sales
      refreshActiveShift(); // update active shift totals
      fetchMyShifts(); // update cashier shifts list
    } catch (err: any) {
      setSaleError(err.message || "Server bilan aloqa uzildi");
    } finally {
      setSubmittingSale(false);
    }
  };

  // Today's Sales Calculation
  const todayStr = new Date().toISOString().slice(0, 10);
  const todaySales = useMemo(() => {
    return sales.filter((s) => s.createdAt.startsWith(todayStr));
  }, [sales, todayStr]);

  const todayCashTotal = useMemo(() => {
    return todaySales
      .filter((s) => s.paymentType === "Naqd")
      .reduce((sum, s) => sum + s.total, 0);
  }, [todaySales]);

  const todayCardTotal = useMemo(() => {
    return todaySales
      .filter((s) => s.paymentType === "Plastik karta")
      .reduce((sum, s) => sum + s.total, 0);
  }, [todaySales]);

  const todayOnlineTotal = useMemo(() => {
    return todaySales
      .filter((s) => s.paymentType === "Click / Payme")
      .reduce((sum, s) => sum + s.total, 0);
  }, [todaySales]);

  const todayMixedTotal = useMemo(() => {
    return todaySales
      .filter((s) => s.paymentType === "Aralash to‘lov")
      .reduce((sum, s) => sum + s.total, 0);
  }, [todaySales]);

  const todayGrandTotal = useMemo(() => {
    return todaySales.reduce((sum, s) => sum + s.total, 0);
  }, [todaySales]);

  // Search sale for return
  const handleSearchSaleForReturn = async (queryOverride?: string) => {
    const q = (queryOverride || returnSearchQuery).trim();
    if (!q) return;

    setSearchingReturnSale(true);
    setReturnError("");
    setReturnSuccessMsg("");
    setFoundSaleForReturn(null);
    setSaleReturnsHistory([]);
    setSelectedReturnItems({});
    setIsCrossRegisterReturn(false);
    setCrossRegisterSaleInfo(null);

    try {
      const lookupRes = await fetchWithAuth(`/api/sales?receiptNumber=${encodeURIComponent(q)}`);
      const lookupData = await lookupRes.json();

      if (!lookupRes.ok || !lookupData.success || !lookupData.sale) {
        setReturnError(lookupData.error || `"${q}" raqamli sotuv cheki topilmadi.`);
        setSearchingReturnSale(false);
        return;
      }

      if (lookupData.isCrossRegister && !lookupData.canCrossReturn) {
        setReturnError(
          `Ushbu chek boshqa kassaga (${lookupData.originalRegisterName}) tegishli! ` +
          (lookupData.reason || "Kassalararo qaytarish huquqi mavjud emas.")
        );
        setSearchingReturnSale(false);
        return;
      }

      const matched: Sale = lookupData.sale;
      setIsCrossRegisterReturn(Boolean(lookupData.isCrossRegister));
      setCrossRegisterSaleInfo(lookupData.isCrossRegister ? {
        originalRegisterId: lookupData.originalRegisterId,
        originalRegisterName: lookupData.originalRegisterName,
      } : null);

      const retRes = await fetchWithAuth(`/api/returns?saleId=${matched._id}`);
      const retData = await retRes.json();
      const prevReturns: ReturnRecord[] = retData.returns || [];

      const returnedMap: Record<string, number> = {};
      prevReturns.forEach((ret) => {
        ret.items.forEach((it) => {
          returnedMap[it.productId] = (returnedMap[it.productId] || 0) + it.returnQty;
        });
      });

      const itemStates: Record<string, any> = {};
      matched.items.forEach((it) => {
        const already = returnedMap[it.productId] || 0;
        const available = Math.max(0, it.qty - already);
        itemStates[it.productId] = {
          selected: available > 0,
          returnQty: available > 0 ? 1 : 0,
          maxAvailable: available,
          alreadyReturned: already,
          condition: "RESTOCKED" as ReturnStockCondition,
          reason: "Mijoz fikrini o‘zgartirdi",
          note: "",
        };
      });

      setFoundSaleForReturn(matched);
      setSaleReturnsHistory(prevReturns);
      setSelectedReturnItems(itemStates);
      setReturnRefundMethod(
        matched.paymentType === "Plastik karta"
          ? "Plastik karta"
          : matched.paymentType === "Click"
          ? "Click"
          : matched.paymentType === "Payme"
          ? "Payme"
          : "Naqd"
      );
    } catch (err: any) {
      setReturnError("Qidirishda xatolik: " + err.message);
    } finally {
      setSearchingReturnSale(false);
    }
  };

  // Live return summary calculation
  const returnSummary = useMemo(() => {
    if (!foundSaleForReturn) return { itemsCount: 0, totalRefund: 0 };
    let itemsCount = 0;
    let totalRefund = 0;

    foundSaleForReturn.items.forEach((it) => {
      const state = selectedReturnItems[it.productId];
      if (state && state.selected && state.returnQty > 0) {
        itemsCount += state.returnQty;
        const ratio = foundSaleForReturn.subtotal > 0 ? it.total / foundSaleForReturn.subtotal : 1 / foundSaleForReturn.items.length;
        const discountPortion = Math.round((foundSaleForReturn.discount || 0) * ratio);
        const netItemTotal = Math.max(0, it.total - discountPortion);
        const unitRefund = Math.round(netItemTotal / it.qty);
        totalRefund += unitRefund * state.returnQty;
      }
    });

    return { itemsCount, totalRefund };
  }, [foundSaleForReturn, selectedReturnItems]);

  // Submit Return
  const handleProcessReturn = async () => {
    if (!foundSaleForReturn) return;
    setSubmittingReturn(true);
    setReturnError("");
    setReturnSuccessMsg("");

    try {
      const returnItemsPayload = foundSaleForReturn.items
        .filter((it) => selectedReturnItems[it.productId]?.selected && selectedReturnItems[it.productId]?.returnQty > 0)
        .map((it) => ({
          productId: it.productId,
          returnQty: selectedReturnItems[it.productId].returnQty,
          condition: selectedReturnItems[it.productId].condition,
          reason: selectedReturnItems[it.productId].reason,
          note: selectedReturnItems[it.productId].note,
        }));

      if (returnItemsPayload.length === 0) {
        setReturnError("Qaytarish uchun kamida bitta mahsulotni tanlang!");
        setSubmittingReturn(false);
        return;
      }

      const clientReturnId = `ret_cli_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

      const res = await fetchWithAuth("/api/returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          saleId: foundSaleForReturn._id,
          receiptNumber: foundSaleForReturn.receiptNumber,
          items: returnItemsPayload,
          refundMethod: returnRefundMethod,
          refundReference: returnRefundRef.trim() || undefined,
          generalReason: returnGeneralReason,
          clientReturnId,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setReturnError(data.error || "Qaytarish amalini bajarishda xatolik yuz berdi");
        return;
      }

      // Success
      setCompletedReturnRecord(data.returnRecord);
      setShowReturnReceiptModal(true);
      setReturnSuccessMsg(`Mahsulotlar muvaffaqiyatli qaytarildi (${data.returnRecord.returnNumber})`);
      setFoundSaleForReturn(null);
      setSelectedReturnItems({});
      setReturnSearchQuery("");
      fetchProducts(); // update stock
      fetchMyReturns(); // update cashier returns list
      refreshActiveShift(); // update active shift totals
      fetchMyShifts(); // update cashier shifts list
    } catch (err: any) {
      setReturnError(err.message || "Server bilan aloqa uzildi");
    } finally {
      setSubmittingReturn(false);
    }
  };

  return (
    <div className="h-[calc(100vh-65px)] flex flex-col p-3 sm:p-4 max-w-[1700px] mx-auto w-full">
      {/* TAB 1: POS / SOTUV TERMINALI */}
      {currentTab === "pos" && (
        <div className="flex-1 flex flex-col h-full overflow-hidden">
          {!activeShift && !loadingShift && (
            <div className="mb-2 p-3 bg-amber-500/10 border border-amber-500/40 rounded-xl flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 text-amber-900 text-xs">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>Kassa smenasi hali ochilmagan!</strong> Savdolarni to‘g‘ri hisoblash va kassa g‘aladonini nazorat qilish uchun avval smenani oching.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpenShiftModalOpen(true)}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg shadow transition cursor-pointer shrink-0"
              >
                Smenani ochish
              </button>
            </div>
          )}
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 h-full overflow-hidden">
          {/* Chap tomon: Tovarlar vitrinasi va Qidiruv (7 ustun) */}
          <div className="lg:col-span-7 flex flex-col h-full bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            {/* Qidiruv, Skaner va Kamera boshqaruvi */}
            <div className="p-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-2">
              {/* Skaner Holati indikatori */}
              <div
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold shrink-0"
                title="USB HID shtrix-kod skaneri ulangan va har qanday holatda to‘g‘ridan-to‘g‘ri skanerlashga tayyor"
              >
                <Zap className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
                <span>USB Skaner faol</span>
              </div>

              {/* Shtrix-kod kiritish / qo'lda yoki skanerdan */}
              <form onSubmit={handleBarcodeSubmit} className="flex-1 min-w-[200px] relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-emerald-600">
                  <ScanBarcode className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  placeholder="Shtrix-kod skaneri yoki kodi + Enter..."
                  className="w-full pl-9 pr-3 py-2 bg-white border border-emerald-300 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
                />
              </form>

              {/* Kamera orqali QR / Shtrix-kod skanerlash tugmasi */}
              <button
                type="button"
                onClick={() => setShowCameraModal(true)}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer shrink-0"
                title="Mobil yoki noutbuk kamerasi orqali QR / Shtrix-kod skanerlash"
              >
                <Camera className="w-4 h-4 text-emerald-400" />
                <span className="hidden sm:inline">Kamera QR</span>
              </button>

              {/* Mahsulot nomi bo'yicha qidiruv (F2) */}
              <div className="flex-1 min-w-[180px] relative">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                  <Search className="w-4 h-4" />
                </div>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("cashier.searchPlaceholder")}
                  className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-sm"
                />
              </div>

              {/* Tezkor Tugmalar Yordami (F1 / Shortcuts) */}
              <button
                type="button"
                onClick={() => setShowShortcutHelp(true)}
                className="px-2.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1.5 shadow-2xs transition cursor-pointer shrink-0"
                title="Kassir tezkor tugmalari qo‘llanmasi (F1)"
              >
                <Keyboard className="w-4 h-4 text-emerald-600" />
                <span className="hidden xl:inline text-[11px]">Shortcuts</span>
              </button>
            </div>

            {/* Skaner Bildirishnomasi (Toast xabar) */}
            {scanNotice && (
              <div
                className={`px-3 py-2 text-xs font-bold flex items-center justify-between gap-2 border-b transition-all ${
                  scanNotice.type === "success"
                    ? "bg-emerald-600 text-white border-emerald-700"
                    : scanNotice.type === "limit"
                    ? "bg-amber-500 text-white border-amber-600"
                    : "bg-red-600 text-white border-red-700"
                }`}
              >
                <div className="flex items-center gap-2">
                  {scanNotice.type === "success" ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{scanNotice.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setScanNotice(null)}
                  className="text-white/80 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Oxirgi skanerlangan tovar chizig'i */}
            {lastScannedProduct && (
              <div className="px-3 py-1.5 bg-emerald-50/70 border-b border-emerald-100 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-emerald-950 truncate">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="font-semibold text-slate-600">Oxirgi skaner:</span>
                  <span className="font-bold truncate">{lastScannedProduct.name}</span>
                  <span className="text-[11px] text-emerald-700 shrink-0 font-medium">
                    ({lastScannedProduct.size} / {lastScannedProduct.color})
                  </span>
                </div>
                <span className="font-extrabold text-emerald-700 shrink-0 ml-2">
                  {money(lastScannedProduct.price)}
                </span>
              </div>
            )}

            {/* Kategoriya teglari */}
            <div className="px-3 py-2 border-b border-slate-200 bg-white flex items-center gap-1.5 overflow-x-auto scrollbar-none">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    selectedCategory === cat
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Mahsulotlar vitrinasi (Kiyim kartochkalari) */}
            <div className="flex-1 overflow-y-auto p-3">
              {loadingProducts ? (
                <div className="h-full flex items-center justify-center text-slate-400 text-sm">
                  Mahsulotlar yuklanmoqda...
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-400">
                  <Shirt className="w-12 h-12 stroke-[1.5] text-slate-300 mb-2" />
                  <p className="text-sm font-medium">Bunday mahsulot topilmadi</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
                  {filteredProducts.map((p) => {
                    const isOutOfStock = p.stock <= 0;
                    const inCartCount = cart.find((c) => c.product._id === p._id)?.qty || 0;

                    return (
                      <button
                        key={p._id}
                        type="button"
                        disabled={isOutOfStock}
                        onClick={() => addToCart(p)}
                        className={`text-left p-3 rounded-xl border transition flex flex-col justify-between relative cursor-pointer group ${
                          isOutOfStock
                            ? "bg-slate-100 border-slate-200 opacity-60 cursor-not-allowed"
                            : "bg-white border-slate-200 hover:border-emerald-500 hover:shadow-md active:scale-[0.98]"
                        }`}
                      >
                        {inCartCount > 0 && (
                          <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-extrabold flex items-center justify-center shadow">
                            {inCartCount}
                          </div>
                        )}

                        <div>
                          <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                            <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                              {p.size}
                            </span>
                            <span className="text-[11px] font-medium text-slate-500">
                              {p.color}
                            </span>
                            {p.allowDiscount === false && (
                              <span className="text-[9px] font-extrabold px-1 py-0.2 rounded bg-red-50 text-red-700 border border-red-200">
                                Chegirmasiz
                              </span>
                            )}
                          </div>

                          <h4 className="text-xs font-bold text-slate-800 line-clamp-2 group-hover:text-emerald-700">
                            {p.name}
                          </h4>
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5">{p.sku}</div>
                        </div>

                        <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between">
                          <div className="text-xs font-extrabold text-emerald-700">
                            {money(p.price)}
                          </div>
                          <div
                            className={`text-[10px] font-semibold ${
                              isOutOfStock
                                ? "text-red-500"
                                : p.stock <= 5
                                ? "text-amber-600"
                                : "text-slate-500"
                            }`}
                          >
                            {isOutOfStock ? "Tugagan" : `${p.stock} dona`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* O'ng tomon: Savat va To'lov hisoblagich (5 ustun) */}
          <div className="lg:col-span-5 flex flex-col h-full bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            {/* Savat sarlavhasi va Hold/Park boshqaruvi */}
            <div className="p-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-800">
                  Xaridor Savati ({cart.reduce((s, i) => s + i.qty, 0)} ta)
                </h3>
              </div>

              <div className="flex items-center gap-1.5">
                {/* F8: Hold / Park Tugmasi */}
                <button
                  type="button"
                  onClick={() => {
                    if (cart.length === 0) {
                      showScanNotice("limit", "Savat bo‘sh! Saqlash uchun kamida 1 ta tovar qo‘shing.");
                      return;
                    }
                    setShowParkModal(true);
                  }}
                  disabled={cart.length === 0}
                  className="text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2 py-1 rounded-lg flex items-center gap-1 cursor-pointer disabled:opacity-40 transition"
                  title="Amaldagi savatni vaqtincha saqlash (F8)"
                >
                  <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
                  <span className="hidden sm:inline">Saqlash</span>
                  <kbd className="px-1 py-0.2 bg-white/70 border border-amber-300 rounded text-[10px] font-mono">F8</kbd>
                </button>

                {/* F9: Saqlangan Savatlar Ro'yxati Tugmasi */}
                <button
                  type="button"
                  onClick={() => {
                    fetchParkedCarts();
                    setShowParkedListModal(true);
                  }}
                  className="text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 px-2 py-1 rounded-lg flex items-center gap-1.5 cursor-pointer transition relative"
                  title="Saqlangan savatlar ro‘yxati (F9)"
                >
                  <Layers className="w-3.5 h-3.5 text-slate-600" />
                  <span className="hidden sm:inline">Savatlar</span>
                  <kbd className="px-1 py-0.2 bg-slate-100 border border-slate-300 rounded text-[10px] font-mono">F9</kbd>
                  {parkedCarts.length > 0 && (
                    <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs">
                      {parkedCarts.length}
                    </span>
                  )}
                </button>

                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={clearCart}
                    className="text-xs font-medium text-red-600 hover:text-red-700 p-1 rounded cursor-pointer"
                    title="Savatni tozalash"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Savatdagi tovarlar ro'yxati */}
            <div className="flex-1 overflow-y-auto p-3 divide-y divide-slate-100">
              {cart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-400">
                  <ShoppingBag className="w-12 h-12 stroke-[1.5] text-slate-300 mb-2" />
                  <p className="text-sm font-semibold">{t("cashier.emptyCart")}</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Chap tomondan mahsulotni tanlang yoki shtrix-kodni skanerlang
                  </p>
                </div>
              ) : (
                cart.map(({ product, qty }) => {
                  const isSelected = selectedCartProductId === product._id;
                  return (
                    <div
                      key={product._id}
                      onClick={() => setSelectedCartProductId(product._id)}
                      className={`py-2 px-2 rounded-xl transition flex items-center justify-between gap-2 cursor-pointer ${
                        isSelected
                          ? "bg-emerald-50 border border-emerald-300 shadow-2xs"
                          : "hover:bg-slate-50 border border-transparent"
                      }`}
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-800 truncate">{product.name}</span>
                          {isSelected && (
                            <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-200 text-emerald-900">
                              Tanlangan [Del]
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                          <span className="font-semibold text-emerald-700">{money(product.price)}</span>
                          <span>•</span>
                          <span>O‘lcham: {product.size}</span>
                          <span>•</span>
                          <span>Rang: {product.color}</span>
                        </div>
                      </div>

                      {/* Miqdor tugmalari */}
                      <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => updateQty(product._id, -1)}
                          className="w-6 h-6 rounded flex items-center justify-center bg-white text-slate-700 shadow-sm hover:bg-slate-200 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-7 text-center text-xs font-bold text-slate-900">{qty}</span>
                        <button
                          type="button"
                          onClick={() => updateQty(product._id, 1)}
                          disabled={qty >= product.stock}
                          className="w-6 h-6 rounded flex items-center justify-center bg-white text-slate-700 shadow-sm hover:bg-slate-200 disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="text-right w-20">
                        <div className="text-xs font-extrabold text-slate-900">
                          {money(product.price * qty)}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeFromCart(product._id);
                          if (selectedCartProductId === product._id) {
                            setSelectedCartProductId(null);
                          }
                        }}
                        className="text-slate-400 hover:text-red-500 p-1 rounded cursor-pointer"
                        title="O‘chirish (Delete)"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            {/* Hisob-kitob va To'lov bloki */}
            <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-3">
              {/* Oraliq summa */}
              <div className="flex justify-between text-xs text-slate-600">
                <span>Oraliq summa:</span>
                <span className="font-bold">{money(subtotal)}</span>
              </div>

              {/* Chegirma Tanlash (Admin Nazorati ostida) */}
              <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <BadgePercent className="w-4 h-4 text-emerald-600" />
                    Chegirma:
                  </span>
                  {discountMode !== "none" && (
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountMode("none");
                        setSelectedPromoId("");
                        setManualDiscountSum(0);
                      }}
                      className="text-[10px] text-red-600 hover:underline cursor-pointer font-bold"
                    >
                      Bekor qilish
                    </button>
                  )}
                </div>

                <select
                  value={discountMode === "promo" ? `promo_${selectedPromoId}` : discountMode}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "none") {
                      setDiscountMode("none");
                      setSelectedPromoId("");
                      setManualDiscountSum(0);
                    } else if (val.startsWith("promo_")) {
                      setDiscountMode("promo");
                      setSelectedPromoId(val.replace("promo_", ""));
                      setManualDiscountSum(0);
                    } else if (val === "manual") {
                      setDiscountMode("manual");
                      setSelectedPromoId("");
                    }
                  }}
                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  <option value="none">Chegirmasiz (0%)</option>
                  {discounts.length > 0 && (
                    <optgroup label="Rasmiy Do‘kon Aksiyalari">
                      {discounts.map((d) => (
                        <option key={d._id} value={`promo_${d._id}`}>
                          {d.name} ({d.type === "PERCENT" ? `${d.value}%` : money(d.value)})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {storeSettings?.allowCashierDiscount ? (
                    <option value="manual">
                      Ixtiyoriy kassir chegirmasi (Maks. {storeSettings.maxCashierDiscountPercent || 10}%)
                    </option>
                  ) : null}
                </select>

                {/* Promo tafsilotlari */}
                {discountMode === "promo" && selectedPromo && (
                  <div className="p-2 bg-emerald-50 rounded-lg border border-emerald-200 text-[11px] text-emerald-900 space-y-0.5">
                    <div className="font-bold flex items-center justify-between">
                      <span>{selectedPromo.name}</span>
                      <span>{selectedPromo.type === "PERCENT" ? `${selectedPromo.value}%` : money(selectedPromo.value)}</span>
                    </div>
                    {selectedPromo.minOrderAmount && selectedPromo.minOrderAmount > 0 ? (
                      <div className={subtotal < selectedPromo.minOrderAmount ? "text-amber-700 font-bold" : "text-emerald-700"}>
                        Min. xarid: {money(selectedPromo.minOrderAmount)}
                        {subtotal < selectedPromo.minOrderAmount && " (Hozircha yetarli emas!)"}
                      </div>
                    ) : null}
                    {selectedPromo.maxDiscountAmount && selectedPromo.maxDiscountAmount > 0 ? (
                      <div className="text-slate-500">
                        Maks. chegirma: {money(selectedPromo.maxDiscountAmount)}
                      </div>
                    ) : null}
                  </div>
                )}

                {/* Ixtiyoriy kassir chegirmasi kiritish */}
                {discountMode === "manual" && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-600">Chegirma summasi:</span>
                      <span className="text-[10px] text-slate-400 font-medium">
                        Maks: {money(Math.min((subtotal * (storeSettings?.maxCashierDiscountPercent || 10)) / 100, storeSettings?.maxCashierDiscountFixed || 50000))}
                      </span>
                    </div>
                    <input
                      type="number"
                      min="0"
                      step="1000"
                      value={manualDiscountSum === 0 ? "" : manualDiscountSum}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value) || 0;
                        const maxPercent = storeSettings?.maxCashierDiscountPercent || 10;
                        const maxFixed = storeSettings?.maxCashierDiscountFixed || 50000;
                        const maxAllowed = Math.min((subtotal * maxPercent) / 100, maxFixed);
                        setManualDiscountSum(Math.min(val, maxAllowed));
                      }}
                      placeholder="0"
                      className="w-full px-2.5 py-1 text-right text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 font-bold text-slate-800"
                    />
                  </div>
                )}

                {/* Kassir chegirmasi taqiqlanganligi haqida ogohlantirish */}
                {!storeSettings?.allowCashierDiscount && discountMode === "none" && (
                  <div className="flex items-center gap-1 text-[10px] text-slate-400">
                    <ShieldAlert className="w-3 h-3 text-slate-400 flex-shrink-0" />
                    <span>Ixtiyoriy chegirmalar Admin tomonidan taqiqlangan</span>
                  </div>
                )}

                {/* Chegirmasiz tovarlar haqida bildirishnoma */}
                {cart.some((i) => i.product.allowDiscount === false) && calculatedDiscount > 0 && (
                  <div className="text-[10px] text-amber-600 bg-amber-50 p-1 rounded border border-amber-200">
                    * Ayrim tovarlar chegirmasiz toifaga kiradi va chegirilmadi
                  </div>
                )}
              </div>

              {calculatedDiscount > 0 && (
                <div className="flex justify-between text-xs text-red-600 font-bold">
                  <span>Berilgan chegirma:</span>
                  <span>- {money(calculatedDiscount)}</span>
                </div>
              )}

              {/* Bonus Karta Integratsiyasi */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-amber-900 flex items-center gap-1">
                    <CreditCard className="w-3.5 h-3.5" />
                    Bonus karta (16 raqam)
                  </span>
                  {selectedBonusCard && (
                    <button
                      type="button"
                      onClick={clearBonusCard}
                      className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Tozalash
                    </button>
                  )}
                </div>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={bonusCardInput}
                    onChange={(e) => setBonusCardInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleLookupBonusCard();
                      }
                    }}
                    placeholder="7700 0000 0000 0000"
                    maxLength={19}
                    className="flex-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-mono focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={lookingUpBonusCard}
                    onClick={() => handleLookupBonusCard()}
                    className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
                  >
                    {lookingUpBonusCard ? "..." : "Topish"}
                  </button>
                </div>

                {bonusCardError && (
                  <div className="text-[11px] font-semibold text-rose-600">{bonusCardError}</div>
                )}

                {selectedBonusCard && (
                  <div className="rounded-lg bg-white p-2 border border-amber-200 space-y-1.5 text-[11px]">
                    <div className="flex justify-between font-bold text-slate-800">
                      <span>{selectedBonusCard.customerName}</span>
                      <span className="text-emerald-700">Balans: {money(selectedBonusCard.bonusBalance)}</span>
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-500">
                      <span>
                        11-bepul:{" "}
                        <strong className="text-amber-700">
                          {selectedBonusCard.stampCount >= 10
                            ? "Keyingi mos mahsulot BEPUL!"
                            : `${selectedBonusCard.stampCount}/10`}
                        </strong>
                      </span>
                      {bonusPreview && (
                        <span>Max 50%: {money(Math.min(bonusPreview.maxBonusAllowed, selectedBonusCard.bonusBalance))}</span>
                      )}
                    </div>

                    {selectedBonusCard.bonusBalance > 0 && bonusPreview && bonusPreview.maxBonusAllowed > 0 && (
                      <div className="flex items-center gap-1.5 pt-1">
                        <input
                          type="number"
                          min={0}
                          max={Math.min(bonusPreview.maxBonusAllowed, selectedBonusCard.bonusBalance)}
                          step={500}
                          value={requestedBonus === 0 ? "" : requestedBonus}
                          onChange={(e) => {
                            const maxAllowed = Math.min(bonusPreview.maxBonusAllowed, selectedBonusCard.bonusBalance);
                            const v = Math.max(0, Math.min(maxAllowed, Math.floor(Number(e.target.value) || 0)));
                            setRequestedBonus(v);
                          }}
                          placeholder="Ishlatiladigan bonus"
                          className="flex-1 rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold text-slate-800 focus:border-emerald-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setRequestedBonus(Math.min(bonusPreview.maxBonusAllowed, selectedBonusCard.bonusBalance))
                          }
                          className="rounded-lg bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800 hover:bg-amber-200 cursor-pointer"
                        >
                          Max
                        </button>
                      </div>
                    )}

                    {loadingBonusPreview && (
                      <div className="text-[10px] text-slate-400">Server hisoblamoqda...</div>
                    )}
                    {bonusPreviewError && (
                      <div className="text-[10px] font-semibold text-rose-600">{bonusPreviewError}</div>
                    )}
                    {bonusPreview && (
                      <div className="space-y-0.5 pt-1 border-t border-slate-100 text-[11px]">
                        {bonusPreview.freeItemCount > 0 && (
                          <div className="flex justify-between font-bold text-emerald-700">
                            <span>11-bepul chegirma ({bonusPreview.freeItemCount}):</span>
                            <span>- {money(bonusPreview.freeItemDiscount)}</span>
                          </div>
                        )}
                        {bonusPreview.bonusUsed > 0 && (
                          <div className="flex justify-between font-bold text-amber-700">
                            <span>Bonusdan to‘lov:</span>
                            <span>- {money(bonusPreview.bonusUsed)}</span>
                          </div>
                        )}
                        <div className="flex justify-between font-semibold text-emerald-700">
                          <span>Yangi bonus (5%):</span>
                          <span>+ {money(bonusPreview.bonusEarned)}</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Tezkor klaviatura yordam chizig'i */}
              <div className="px-2 py-1 bg-slate-100 rounded-lg flex items-center justify-between text-[10px] text-slate-500 font-medium">
                <div className="flex items-center gap-2 flex-wrap">
                  <span><kbd className="font-bold font-mono text-slate-700 bg-white px-1 py-0.2 rounded border border-slate-300">F2</kbd> Qidiruv</span>
                  <span><kbd className="font-bold font-mono text-slate-700 bg-white px-1 py-0.2 rounded border border-slate-300">F4</kbd> To‘lov</span>
                  <span><kbd className="font-bold font-mono text-slate-700 bg-white px-1 py-0.2 rounded border border-slate-300">F8</kbd> Saqlash</span>
                  <span><kbd className="font-bold font-mono text-slate-700 bg-white px-1 py-0.2 rounded border border-slate-300">F9</kbd> Savatlar</span>
                  <span><kbd className="font-bold font-mono text-slate-700 bg-white px-1 py-0.2 rounded border border-slate-300">Del</kbd> O‘chirish</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowShortcutHelp(true)}
                  className="text-emerald-700 hover:text-emerald-800 font-bold flex items-center gap-0.5 cursor-pointer ml-1"
                  title="Shortcuts qo‘llanmasi (F1)"
                >
                  <HelpCircle className="w-3 h-3" />
                  <span>Yordam</span>
                </button>
              </div>

              {/* Jami to'lov */}
              <div className="pt-2 border-t border-slate-200 flex justify-between items-center">
                <span className="text-sm font-bold text-slate-800">JAMI TO‘LOV:</span>
                <span className="text-xl font-extrabold text-emerald-700">{money(grandTotal)}</span>
              </div>

              {/* To'lov tugmasi */}
              <button
                type="button"
                disabled={cart.length === 0}
                onClick={handleOpenCheckout}
                className="w-full py-3 px-4 rounded-xl text-sm font-extrabold text-white bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] shadow-lg shadow-emerald-600/30 transition flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <CreditCard className="w-5 h-5" />
                <span>{t("cashier.checkout").toUpperCase()} (F4) ({money(grandTotal)})</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* TAB 2: BUGUNGI SOTUVLARIM */}
      {currentTab === "sales" && (
        <div className="flex-1 bg-white rounded-2xl shadow-sm border border-slate-200 flex flex-col overflow-hidden">
          <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <Receipt className="w-5 h-5 text-emerald-600" />
                {t("cashier.todaySales")} — {user.registerName || user.registerId}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Faqat ushbu kassada bugun amalga oshirilgan savdolar ro‘yxati
              </p>
            </div>

            <div className="text-right">
              <div className="text-xs text-slate-500">Bugungi umumiy savdo:</div>
              <div className="text-lg font-extrabold text-emerald-700">{money(todayGrandTotal)}</div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loadingSales ? (
              <div className="h-64 flex items-center justify-center text-slate-400 text-sm">
                Sotuvlar yuklanmoqda...
              </div>
            ) : todaySales.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-slate-400">
                <Receipt className="w-12 h-12 stroke-[1.5] text-slate-300 mb-2" />
                <p className="text-sm font-semibold">Bugun hali hech qanday sotuv amalga oshirilmadi</p>
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-600 uppercase font-semibold sticky top-0">
                  <tr>
                    <th className="p-3">Chek №</th>
                    <th className="p-3">Vaqt</th>
                    <th className="p-3">Tovarlar soni</th>
                    <th className="p-3">To‘lov turi</th>
                    <th className="p-3">Chegirma</th>
                    <th className="p-3">Jami summa</th>
                    <th className="p-3 text-right">Amal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {todaySales.map((s) => (
                    <tr key={s._id} className="hover:bg-slate-50 transition">
                      <td className="p-3 font-mono font-bold text-emerald-800">{s.receiptNumber}</td>
                      <td className="p-3 text-slate-600">{formatDateTime(s.createdAt)}</td>
                      <td className="p-3 font-medium text-slate-700">
                        {s.items.reduce((acc, item) => acc + item.qty, 0)} dona
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-full font-bold text-[10px] bg-slate-100 text-slate-800 border border-slate-200">
                          {s.paymentType}
                        </span>
                      </td>
                      <td className="p-3 text-slate-500">{money(s.discount)}</td>
                      <td className="p-3 font-extrabold text-slate-900">{money(s.total)}</td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSaleForThermal(s);
                            setShowThermalReceiptModal(true);
                          }}
                          className="px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg font-bold text-xs inline-flex items-center gap-1 transition cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Chek</span>
                          {((s.reprintCount || 0) > 0 || s.isReprint) && (
                            <span className="ml-1 px-1.5 py-0.2 bg-amber-100 border border-amber-300 text-amber-800 rounded text-[9px] font-black">
                              Dublikat ({s.reprintCount || 1})
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setCurrentTab("returns");
                            setReturnSearchQuery(s.receiptNumber);
                            handleSearchSaleForReturn(s.receiptNumber);
                          }}
                          className="ml-1.5 px-2.5 py-1 bg-rose-50 text-rose-700 hover:bg-rose-100 rounded-lg font-bold text-xs inline-flex items-center gap-1 transition cursor-pointer"
                          title="Ushbu chek bo‘yicha tovar qaytarish (Vozvrat)"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Vozvrat</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB: MAHSULOTLARNI QAYTARISH (VOZVRAT) */}
      {currentTab === "returns" && (
        <div className="flex-1 max-w-5xl mx-auto w-full space-y-4 overflow-y-auto pb-8">
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                  <RotateCcw className="w-5 h-5 text-rose-600" />
                  Mahsulotni Qaytarish (Vozvrat)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mijoz cheki yoki savdo raqami orqali xaridni toping va tovarlarni omborga qaytaring.
                </p>
              </div>

              {foundSaleForReturn && (
                <button
                  type="button"
                  onClick={() => {
                    setFoundSaleForReturn(null);
                    setSelectedReturnItems({});
                    setReturnError("");
                    setReturnSuccessMsg("");
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
                >
                  Yangi Qidiruv
                </button>
              )}
            </div>

            {/* Qidiruv formasi */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSearchSaleForReturn();
              }}
              className="flex flex-wrap sm:flex-nowrap gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Chek raqami (masalan: CHK-123456) yoki savdo ID kiriting..."
                  value={returnSearchQuery}
                  onChange={(e) => setReturnSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-rose-500 focus:bg-white transition"
                />
              </div>
              <button
                type="submit"
                disabled={searchingReturnSale || !returnSearchQuery.trim()}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition flex items-center gap-2 cursor-pointer shrink-0"
              >
                {searchingReturnSale ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Qidirilmoqda...</span>
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    <span>Chekni Qidirish</span>
                  </>
                )}
              </button>
            </form>

            {/* Error & Success Messages */}
            {returnError && (
              <div className="mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-medium flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{returnError}</span>
              </div>
            )}
            {returnSuccessMsg && (
              <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{returnSuccessMsg}</span>
              </div>
            )}
          </div>

          {/* Topilgan Chek tafsilotlari va Mahsulotlar */}
          {foundSaleForReturn && (
            <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-5">
              {/* Chek Asosiy Ma'lumotlari */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-base text-slate-800">
                      Chek: {foundSaleForReturn.receiptNumber}
                    </span>
                    <span className="text-[11px] bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full font-semibold">
                      {foundSaleForReturn.paymentType}
                    </span>
                    {isCrossRegisterReturn && crossRegisterSaleInfo && (
                      <span className="text-[10px] bg-blue-100 text-blue-800 border border-blue-300 px-2 py-0.5 rounded-full font-extrabold">
                        Kassalararo Qaytarish (Asl kassa: {crossRegisterSaleInfo.originalRegisterName})
                      </span>
                    )}
                  </div>
                  {isCrossRegisterReturn && crossRegisterSaleInfo && (
                    <div className="text-[11px] text-blue-700 bg-blue-50 border border-blue-200 rounded-lg p-2 font-medium">
                      ℹ️ Diqqat: Asl savdo <strong>{crossRegisterSaleInfo.originalRegisterName}</strong> orqali amalga oshirilgan. Qaytarilgan mablag‘ sizning amaldagi kassangiz (<strong>{user?.registerName}</strong>) hisobidan beriladi va bugungi smenangizdan ayiriladi.
                    </div>
                  )}
                  <div className="text-xs text-slate-500">
                    Sana: <strong>{formatDateTime(foundSaleForReturn.createdAt)}</strong> | Kassir:{" "}
                    <strong>{foundSaleForReturn.cashierName}</strong> | Kassa:{" "}
                    <strong>{foundSaleForReturn.registerName || foundSaleForReturn.registerId}</strong>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs text-slate-500">Asl Savdo Summasi:</div>
                  <div className="text-lg font-extrabold text-slate-900">
                    {money(foundSaleForReturn.total)}
                  </div>
                  {foundSaleForReturn.discount > 0 && (
                    <div className="text-[11px] text-amber-700 font-semibold">
                      Chegirma berilgan: -{money(foundSaleForReturn.discount)}
                    </div>
                  )}
                </div>
              </div>

              {/* Avvalgi Qaytarishlar Tarixi Ogohlantirishi */}
              {saleReturnsHistory.length > 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong>Diqqat:</strong> Ushbu chek bo‘yicha avval{" "}
                    <strong>{saleReturnsHistory.length} marta</strong> qaytarish amali bajarilgan (
                    {saleReturnsHistory.map((r) => r.returnNumber).join(", ")}). Faqat qolgan mahsulotlar qaytarilishi mumkin.
                  </div>
                </div>
              )}

              {/* Tovarlar Ro'yxati */}
              <div>
                <h3 className="text-sm font-bold text-slate-800 mb-2">Qaytariladigan mahsulotlarni tanlang:</h3>
                <div className="space-y-3">
                  {foundSaleForReturn.items.map((item) => {
                    const state = selectedReturnItems[item.productId];
                    const isFullyReturned = !state || state.maxAvailable <= 0;

                    return (
                      <div
                        key={item.productId}
                        className={`p-4 rounded-xl border transition ${
                          isFullyReturned
                            ? "bg-slate-100 border-slate-200 opacity-60"
                            : state?.selected
                            ? "bg-rose-50/50 border-rose-300 ring-1 ring-rose-200"
                            : "bg-white border-slate-200 hover:border-slate-300"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          {/* Checkbox va Tovar Nomi */}
                          <div className="flex items-start gap-3">
                            <input
                              type="checkbox"
                              disabled={isFullyReturned}
                              checked={state?.selected || false}
                              onChange={(e) => {
                                setSelectedReturnItems((prev) => ({
                                  ...prev,
                                  [item.productId]: {
                                    ...prev[item.productId],
                                    selected: e.target.checked,
                                  },
                                }));
                              }}
                              className="mt-1 w-4 h-4 text-rose-600 rounded border-slate-300 focus:ring-rose-500 cursor-pointer disabled:cursor-not-allowed"
                            />
                            <div>
                              <div className="font-bold text-sm text-slate-800">{item.name}</div>
                              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                                <span>O‘lcham: <strong>{item.size}</strong></span>
                                <span>•</span>
                                <span>Rang: <strong>{item.color}</strong></span>
                                <span>•</span>
                                <span>Shtrix-kod: <strong>{item.barcode || "—"}</strong></span>
                              </div>
                              <div className="text-xs text-slate-600 mt-1">
                                Sotilgan: <strong>{item.qty} dona</strong> | Donasi: <strong>{money(item.price)}</strong>
                                {state && state.alreadyReturned > 0 && (
                                  <span className="text-rose-600 ml-2">
                                    (Qaytarilgan: {state.alreadyReturned} dona)
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Miqdor va Qaytarish Holati */}
                          <div className="flex items-center gap-3">
                            {isFullyReturned ? (
                              <span className="px-3 py-1 bg-slate-200 text-slate-600 text-xs font-bold rounded-lg">
                                To‘liq qaytarilgan
                              </span>
                            ) : (
                              <div className="flex items-center gap-2">
                                <span className="text-xs text-slate-500">Qaytarish miqdori:</span>
                                <div className="flex items-center border border-slate-300 rounded-lg bg-white overflow-hidden">
                                  <button
                                    type="button"
                                    disabled={!state?.selected || (state?.returnQty || 1) <= 1}
                                    onClick={() => {
                                      setSelectedReturnItems((prev) => ({
                                        ...prev,
                                        [item.productId]: {
                                          ...prev[item.productId],
                                          returnQty: Math.max(1, prev[item.productId].returnQty - 1),
                                        },
                                      }));
                                    }}
                                    className="p-1.5 hover:bg-slate-100 disabled:opacity-40 text-slate-600 cursor-pointer"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="w-10 text-center text-sm font-bold text-slate-800">
                                    {state?.returnQty || 0}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={!state?.selected || (state?.returnQty || 0) >= (state?.maxAvailable || 1)}
                                    onClick={() => {
                                      setSelectedReturnItems((prev) => ({
                                        ...prev,
                                        [item.productId]: {
                                          ...prev[item.productId],
                                          returnQty: Math.min(
                                            prev[item.productId].maxAvailable,
                                            prev[item.productId].returnQty + 1
                                          ),
                                        },
                                      }));
                                    }}
                                    className="p-1.5 hover:bg-slate-100 disabled:opacity-40 text-slate-600 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                <span className="text-[11px] text-slate-400">
                                  / {state?.maxAvailable} dona
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Holat va Sabab (Faqat tanlangan bo'lsa) */}
                        {state?.selected && !isFullyReturned && (
                          <div className="mt-3 pt-3 border-t border-rose-200/60 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Tovar holati (Omborga yo‘naltirish):
                              </label>
                              <select
                                value={state.condition}
                                onChange={(e) => {
                                  setSelectedReturnItems((prev) => ({
                                    ...prev,
                                    [item.productId]: {
                                      ...prev[item.productId],
                                      condition: e.target.value as ReturnStockCondition,
                                    },
                                  }));
                                }}
                                className="w-full text-xs py-1.5 px-2 bg-white border border-slate-300 rounded-lg focus:ring-1 focus:ring-rose-500"
                              >
                                <option value="RESTOCKED">Omborga qaytarish (Yaroqli / Sotuvga)</option>
                                <option value="DEFECTIVE">Nuqsonli tovar (Brak omboriga)</option>
                                <option value="QUARANTINE">Karantin / Ekspertiza</option>
                              </select>
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Qaytarish sababi:
                              </label>
                              <select
                                value={state.reason}
                                onChange={(e) => {
                                  setSelectedReturnItems((prev) => ({
                                    ...prev,
                                    [item.productId]: {
                                      ...prev[item.productId],
                                      reason: e.target.value,
                                    },
                                  }));
                                }}
                                className="w-full text-xs py-1.5 px-2 bg-white border border-slate-300 rounded-lg focus:ring-1 focus:ring-rose-500"
                              >
                                <option value="Mijoz fikrini o‘zgartirdi">Mijoz fikrini o‘zgartirdi</option>
                                <option value="O‘lcham mos kelmadi">O‘lcham mos kelmadi</option>
                                <option value="Nuqsonli mahsulot">Nuqsonli mahsulot</option>
                                <option value="Noto‘g‘ri mahsulot">Noto‘g‘ri mahsulot</option>
                                <option value="Boshqa sabab">Boshqa sabab</option>
                              </select>
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Izoh (ixtiyoriy):
                              </label>
                              <input
                                type="text"
                                placeholder="Qo‘shimcha tafsilot..."
                                value={state.note}
                                onChange={(e) => {
                                  setSelectedReturnItems((prev) => ({
                                    ...prev,
                                    [item.productId]: {
                                      ...prev[item.productId],
                                      note: e.target.value,
                                    },
                                  }));
                                }}
                                className="w-full text-xs py-1.5 px-2 bg-white border border-slate-300 rounded-lg focus:ring-1 focus:ring-rose-500"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* To'lovni Qaytarish va Tasdiqlash Bloki */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex flex-col md:flex-row items-center justify-between gap-4">
                <div className="w-full md:w-auto flex flex-wrap items-center gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Mablag‘ni qaytarish usuli:
                    </label>
                    <select
                      value={returnRefundMethod}
                      onChange={(e) => setReturnRefundMethod(e.target.value as RefundMethod)}
                      className="text-xs font-semibold py-2 px-3 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500"
                    >
                      <option value="Naqd">Naqd Pul</option>
                      <option value="Plastik karta">Plastik Karta (Terminal)</option>
                      <option value="Click">Click</option>
                      <option value="Payme">Payme</option>
                    </select>
                  </div>

                  {returnRefundMethod === "Plastik karta" && (
                    <div className="flex-1 min-w-[200px]">
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        Terminal cheki / RRN raqami:
                      </label>
                      <input
                        type="text"
                        placeholder="RRN / Slip raqami..."
                        value={returnRefundRef}
                        onChange={(e) => setReturnRefundRef(e.target.value)}
                        className="w-full text-xs py-2 px-3 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500"
                      />
                    </div>
                  )}
                </div>

                <div className="w-full md:w-auto flex items-center justify-between md:justify-end gap-5">
                  <div className="text-right">
                    <div className="text-xs text-slate-500">
                      Qaytariladigan tovarlar: <strong>{returnSummary.itemsCount} dona</strong>
                    </div>
                    <div className="text-xl font-extrabold text-rose-700">
                      {money(returnSummary.totalRefund)}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      (Chegirmalar hisobga olingan)
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={returnSummary.itemsCount === 0 || submittingReturn}
                    onClick={handleProcessReturn}
                    className="px-6 py-3 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-md transition flex items-center gap-2 cursor-pointer"
                  >
                    {submittingReturn ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Rasmiylashtirilmoqda...</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw className="w-4 h-4" />
                        <span>Qaytarishni Tasdiqlash</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Kassirning Bugungi Qaytarishlari Tarixi */}
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200">
            <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
              <History className="w-4 h-4 text-slate-500" />
              Mening Qaytarishlarim Tarixi ({returns.length} ta hujjat)
            </h3>

            {loadingReturns ? (
              <div className="p-8 text-center text-slate-400 text-xs">Yuklanmoqda...</div>
            ) : returns.length === 0 ? (
              <div className="p-6 text-center text-slate-400 text-xs">
                Hozircha hech qanday mahsulot qaytarilmagan.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3">Hujjat №</th>
                      <th className="py-2.5 px-3">Chek №</th>
                      <th className="py-2.5 px-3">Sana</th>
                      <th className="py-2.5 px-3">Tovarlar</th>
                      <th className="py-2.5 px-3">Qaytarilgan Summa</th>
                      <th className="py-2.5 px-3">Usuli</th>
                      <th className="py-2.5 px-3 text-right">Amal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {returns.map((ret) => (
                      <tr key={ret._id} className="hover:bg-slate-50/80">
                        <td className="py-3 px-3 font-bold text-rose-700">{ret.returnNumber}</td>
                        <td className="py-3 px-3 font-semibold text-slate-700">
                          {ret.saleReceiptNumber || ret.receiptNumber}
                        </td>
                        <td className="py-3 px-3 text-slate-500">{formatDateTime(ret.createdAt)}</td>
                        <td className="py-3 px-3 text-slate-600">
                          {ret.items.reduce((s, i) => s + i.returnQty, 0)} dona ({ret.items.length} xil)
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-800">{money(ret.totalRefundAmount)}</td>
                        <td className="py-3 px-3">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium text-[11px]">
                            {ret.refundMethod}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setCompletedReturnRecord(ret);
                              setShowReturnReceiptModal(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5 text-slate-600" />
                            <span>Chek</span>
                          </button>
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

      {/* TAB 3: O'Z KASSASINING QOLDIG'I (SMENA VA G'ALADON) */}
      {currentTab === "balance" && (
        <div className="flex-1 max-w-5xl mx-auto w-full space-y-4 overflow-y-auto">
          {activeShift ? (
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-6">
              {/* Smena Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping"></span>
                    <h2 className="text-lg font-black text-slate-800">
                      Faol Smena: <span className="text-emerald-700">{activeShift.shiftNumber}</span>
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                      OCHIQ
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Kassa: <strong className="text-slate-700">{user.registerName || user.registerId}</strong> | Kassir:{" "}
                    <strong className="text-slate-700">{user.name}</strong> | Ochilgan:{" "}
                    <strong>{formatDateTime(activeShift.openedAt)}</strong>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedShiftForReport(activeShift);
                      setShiftReportType("X");
                      setShowShiftReportModal(true);
                    }}
                    className="px-3.5 py-2 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-emerald-600" />
                    <span>Oraliq X-Hisobot</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCloseShiftModalOpen(true)}
                    className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-black flex items-center gap-1.5 shadow transition cursor-pointer"
                  >
                    <span>Smenani yopish (Z-Hisobot)</span>
                  </button>
                </div>
              </div>

              {/* Asosiy ko'rsatkichlar kartalari */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Kassadagi kutilayotgan naqd */}
                <div className="bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl p-4">
                  <div className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
                    G‘aladonda Kutilayotgan Naqd
                  </div>
                  <div className="text-2xl font-black text-emerald-900 mt-2">
                    {money(activeShift.expectedCash)}
                  </div>
                  <div className="text-[11px] text-emerald-700 mt-1">
                    Boshlang‘ich ({money(activeShift.initialCash)}) + Naqd tushum
                  </div>
                </div>

                {/* Sof Tushum */}
                <div className="bg-gradient-to-br from-blue-50 to-indigo-50 border border-blue-200 rounded-2xl p-4">
                  <div className="text-[11px] font-bold text-blue-800 uppercase tracking-wider">
                    Smena Sof Tushumi (Net)
                  </div>
                  <div className="text-2xl font-black text-blue-900 mt-2">
                    {money(activeShift.netRevenue)}
                  </div>
                  <div className="text-[11px] text-blue-700 mt-1">
                    Sotuvlar - Qaytarishlar
                  </div>
                </div>

                {/* Jami Sotuvlar Summasi */}
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                  <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                    Brutto Sotuvlar Jami
                  </div>
                  <div className="text-2xl font-black text-slate-900 mt-2">
                    {money(activeShift.totalSalesAmount)}
                  </div>
                  <div className="text-[11px] text-slate-600 mt-1">
                    {activeShift.totalSalesCount} ta muvaffaqiyatli savdo
                  </div>
                </div>

                {/* Qaytarishlar (Returns) */}
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4">
                  <div className="text-[11px] font-bold text-rose-800 uppercase tracking-wider">
                    Qaytarishlar (Vozvrat)
                  </div>
                  <div className="text-2xl font-black text-rose-900 mt-2">
                    {money(activeShift.totalReturnsAmount)}
                  </div>
                  <div className="text-[11px] text-rose-700 mt-1">
                    {activeShift.totalReturnsCount} ta qaytarish amalga oshirildi
                  </div>
                </div>
              </div>

              {/* To'lov turlari bo'yicha tushum taqsimoti */}
              <div>
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
                  To‘lov Turlari Bo‘yicha Smena Tushumi
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                    <span className="text-[11px] text-slate-500 block">Naqd pul</span>
                    <span className="text-base font-extrabold text-slate-900">{money(activeShift.cashSalesAmount)}</span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                    <span className="text-[11px] text-slate-500 block">Plastik karta</span>
                    <span className="text-base font-extrabold text-slate-900">{money(activeShift.cardSalesAmount)}</span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                    <span className="text-[11px] text-slate-500 block">Click to‘lov</span>
                    <span className="text-base font-extrabold text-slate-900">{money(activeShift.clickSalesAmount)}</span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                    <span className="text-[11px] text-slate-500 block">Payme to‘lov</span>
                    <span className="text-base font-extrabold text-slate-900">{money(activeShift.paymeSalesAmount)}</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl p-8 text-center border border-slate-200 shadow-sm space-y-4">
              <div className="w-14 h-14 bg-amber-50 text-amber-600 rounded-2xl flex items-center justify-center mx-auto">
                <AlertCircle className="w-7 h-7" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Kassa smenasi ochilmagan</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                  Kassada savdo qilish va g‘aladondagi mablag‘larni to‘g‘ri hisoblash uchun smenani oching.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenShiftModalOpen(true)}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer"
              >
                Yangi Smenani Ochish
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: O'Z KASSASINING HISOBOTLARI (SMENA TARIXI VA Z-REPORT) */}
      {currentTab === "reports" && (
        <div className="flex-1 max-w-5xl mx-auto w-full space-y-4 overflow-y-auto">
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-800">Kassa Smenalari Tarixi va Z-Hisobotlar</h2>
                <p className="text-xs text-slate-500">
                  Kassa: <strong className="text-slate-700">{user.registerName || user.registerId}</strong> | Kassir:{" "}
                  <strong className="text-slate-700">{user.name}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={fetchMyShifts}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer"
              >
                Yangilash
              </button>
            </div>

            {loadingShifts ? (
              <div className="py-12 text-center text-slate-400 text-xs">Smenalar tarixi yuklanmoqda...</div>
            ) : cashierShifts.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs">Hozircha smenalar mavjud emas.</div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[11px] text-slate-500 uppercase tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Smena №</th>
                      <th className="py-3 px-4">Vaqt (Ochilgan - Yopilgan)</th>
                      <th className="py-3 px-4">Holat</th>
                      <th className="py-3 px-4">Boshlang‘ich</th>
                      <th className="py-3 px-4">Sotuvlar</th>
                      <th className="py-3 px-4">Sof tushum</th>
                      <th className="py-3 px-4">Kutilgan naqd</th>
                      <th className="py-3 px-4">Sanalgan naqd</th>
                      <th className="py-3 px-4">Farq</th>
                      <th className="py-3 px-4 text-right">Amal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cashierShifts.map((shift) => (
                      <tr key={shift._id} className="hover:bg-slate-50/80 transition">
                        <td className="py-3 px-4 font-bold text-slate-900">{shift.shiftNumber}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-800">{formatDateTime(shift.openedAt)}</div>
                          <div className="text-[10px] text-slate-400">
                            {shift.closedAt ? formatDateTime(shift.closedAt) : "Hali yopilmagan"}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              shift.status === "open"
                                ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                                : "bg-slate-100 text-slate-700 border border-slate-300"
                            }`}
                          >
                            {shift.status === "open" ? "Ochiq" : "Yopiq"}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-medium">{money(shift.initialCash)}</td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{money(shift.totalSalesAmount)}</div>
                          <div className="text-[10px] text-slate-500">{shift.totalSalesCount} ta savdo</div>
                        </td>
                        <td className="py-3 px-4 font-extrabold text-emerald-700">{money(shift.netRevenue)}</td>
                        <td className="py-3 px-4 font-semibold text-slate-800">{money(shift.expectedCash)}</td>
                        <td className="py-3 px-4 font-bold text-slate-900">
                          {shift.actualCash !== undefined ? money(shift.actualCash) : "—"}
                        </td>
                        <td className="py-3 px-4">
                          {shift.difference !== undefined ? (
                            <span
                              className={`font-bold ${
                                shift.difference === 0
                                  ? "text-emerald-700"
                                  : shift.difference < 0
                                  ? "text-rose-700"
                                  : "text-amber-700"
                              }`}
                            >
                              {shift.difference > 0 ? `+${money(shift.difference)}` : money(shift.difference)}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedShiftForReport(shift);
                              setShiftReportType(shift.status === "closed" ? "Z" : "X");
                              setShowShiftReportModal(true);
                            }}
                            className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold transition cursor-pointer"
                          >
                            {shift.status === "closed" ? "Z-Hisobot" : "X-Hisobot"}
                          </button>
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

      {/* TO'LOV MODALI */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150 max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-bold text-slate-800">To‘lovni amalga oshirish</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 pr-1 space-y-4 pt-3">
              {saleError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{saleError}</span>
                </div>
              )}

              {/* Jami to'lov summasi */}
              <div className="text-center p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                <div className="text-[11px] text-emerald-800 uppercase font-bold tracking-wider">
                  Yakuniy to‘lov summasi:
                </div>
                <div className="text-3xl font-black text-emerald-900 mt-1">{money(grandTotal)}</div>
                {calculatedDiscount > 0 && (
                  <div className="text-[11px] text-emerald-700 mt-0.5">
                    Chegirma: -{money(calculatedDiscount)} ({selectedPromo?.name || "Kassir chegirmasi"})
                  </div>
                )}
              </div>

              {/* To'lov usullari tugmalari */}
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1.5">To‘lov usulini tanlang:</label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPaymentType("Naqd")}
                    className={`p-2 rounded-xl border text-center transition flex flex-col items-center gap-1 cursor-pointer ${
                      paymentType === "Naqd"
                        ? "bg-emerald-50 border-emerald-500 text-emerald-800 ring-2 ring-emerald-500 font-bold"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <Banknote className="w-4 h-4" />
                    <span className="text-[11px]">Naqd</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentType("Plastik karta")}
                    className={`p-2 rounded-xl border text-center transition flex flex-col items-center gap-1 cursor-pointer ${
                      paymentType === "Plastik karta"
                        ? "bg-blue-50 border-blue-500 text-blue-800 ring-2 ring-blue-500 font-bold"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    <span className="text-[11px]">Terminal</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentType("Click")}
                    className={`p-2 rounded-xl border text-center transition flex flex-col items-center gap-1 cursor-pointer ${
                      paymentType === "Click"
                        ? "bg-cyan-50 border-cyan-500 text-cyan-800 ring-2 ring-cyan-500 font-bold"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <Smartphone className="w-4 h-4" />
                    <span className="text-[11px]">Click</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentType("Payme")}
                    className={`p-2 rounded-xl border text-center transition flex flex-col items-center gap-1 cursor-pointer ${
                      paymentType === "Payme"
                        ? "bg-teal-50 border-teal-500 text-teal-800 ring-2 ring-teal-500 font-bold"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <Zap className="w-4 h-4" />
                    <span className="text-[11px]">Payme</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentType("Aralash to‘lov")}
                    className={`p-2 rounded-xl border text-center transition flex flex-col items-center gap-1 cursor-pointer ${
                      paymentType === "Aralash to‘lov"
                        ? "bg-amber-50 border-amber-500 text-amber-800 ring-2 ring-amber-500 font-bold"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <Tag className="w-4 h-4" />
                    <span className="text-[11px]">Aralash</span>
                  </button>
                </div>
              </div>

              {/* 1. NAQD PUL BLOKI */}
              {paymentType === "Naqd" && (
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-slate-700">Mijoz bergan summa:</label>
                    <input
                      type="number"
                      step="1000"
                      value={cashGiven}
                      onChange={(e) => setCashGiven(e.target.value)}
                      className="w-40 px-3 py-1.5 text-right text-sm font-bold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      placeholder="0"
                    />
                  </div>

                  {/* Tezkor kupyuralar */}
                  <div className="grid grid-cols-4 gap-1.5 pt-1">
                    {[50000, 100000, 200000].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setCashGiven(val.toString())}
                        className="py-1 text-[11px] font-bold bg-white border border-slate-200 hover:bg-slate-100 rounded text-slate-700 cursor-pointer text-center"
                      >
                        {new Intl.NumberFormat("uz-UZ").format(val)}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setCashGiven(grandTotal.toString())}
                      className="py-1 text-[11px] font-bold bg-emerald-100 border border-emerald-300 text-emerald-800 rounded cursor-pointer text-center"
                    >
                      Aniq summa
                    </button>
                  </div>

                  <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-xs">
                    <span className="text-slate-600 font-medium">Qaytim berilishi kerak:</span>
                    <span
                      className={`text-sm font-black ${
                        numericCashGiven < grandTotal
                          ? "text-red-600"
                          : changeToReturn > 0
                          ? "text-emerald-700"
                          : "text-slate-700"
                      }`}
                    >
                      {numericCashGiven < grandTotal ? `Yetishmaydi: ${money(grandTotal - numericCashGiven)}` : money(changeToReturn)}
                    </span>
                  </div>
                </div>
              )}

              {/* 2. PLASTIK KARTA / TERMINAL BLOKI */}
              {paymentType === "Plastik karta" && (
                <div className="p-3 bg-blue-50/60 rounded-xl border border-blue-200 space-y-3 text-xs">
                  <div className="flex items-start gap-2 text-blue-900">
                    <CreditCard className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
                    <p className="text-[11px] leading-relaxed">
                      Mijoz bank kartasini (Humo / Uzcard / Visa / Mastercard) jismoniy terminalga taqdim etadi. Terminalda to‘lov amalga oshirilgach, quyidagi tasdiqni belgilang.
                    </p>
                  </div>

                  <label className="flex items-center gap-2.5 p-2 bg-white rounded-lg border border-blue-300 cursor-pointer hover:bg-blue-50/50">
                    <input
                      type="checkbox"
                      checked={cardOperatorConfirmed}
                      onChange={(e) => setCardOperatorConfirmed(e.target.checked)}
                      className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500 cursor-pointer"
                    />
                    <span className="font-bold text-slate-800 text-xs">
                      Terminaldan chek chiqdi va to‘lov muvaffaqiyatli o‘tdi
                    </span>
                  </label>

                  <div>
                    <label className="text-[11px] text-slate-600 font-medium block mb-1">
                      Terminal slip/RRN raqami (ixtiyoriy):
                    </label>
                    <input
                      type="text"
                      value={cardApprovalCode}
                      onChange={(e) => setCardApprovalCode(e.target.value)}
                      placeholder="Masalan: RRN-982341"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                    />
                  </div>
                </div>
              )}

              {/* 3. CLICK BLOKI */}
              {paymentType === "Click" && (
                <div className="p-3 bg-cyan-50/70 rounded-xl border border-cyan-200 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-cyan-900 flex items-center gap-1.5">
                      <Smartphone className="w-4 h-4 text-cyan-600" /> Click QR Onlayn To‘lov
                    </span>
                    <span className="px-2 py-0.5 bg-cyan-100 text-cyan-800 text-[10px] font-extrabold rounded-full border border-cyan-300">
                      Sandbox Simulator Faol
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Mijoz do‘konning Click QR-kodini skanerlaydi. Integratsiya qilingan Click Merchant API orqali so‘rov avtomatik tekshiriladi va savdoga biriktiriladi.
                  </p>
                  <div className="p-2 bg-white rounded-lg border border-cyan-200 text-[10px] font-mono text-cyan-800">
                    Simulyatsiya ID: CLK_{Date.now().toString().slice(-6)}
                  </div>
                </div>
              )}

              {/* 4. PAYME BLOKI */}
              {paymentType === "Payme" && (
                <div className="p-3 bg-teal-50/70 rounded-xl border border-teal-200 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-teal-900 flex items-center gap-1.5">
                      <Zap className="w-4 h-4 text-teal-600" /> Payme JSON-RPC 2.0 To‘lov
                    </span>
                    <span className="px-2 py-0.5 bg-teal-100 text-teal-800 text-[10px] font-extrabold rounded-full border border-teal-300">
                      Sandbox Simulator Faol
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Mijoz Payme ilovasi orqali to‘lov qiladi. Payme webhook orqali tranzaksiya holati tekshirilib, savdo avtomatik yakunlanadi.
                  </p>
                  <div className="p-2 bg-white rounded-lg border border-teal-200 text-[10px] font-mono text-teal-800">
                    Simulyatsiya ID: PAY_{Date.now().toString().slice(-6)}
                  </div>
                </div>
              )}

              {/* 5. ARALASH TO'LOV (SPLIT PAYMENT) BLOKI */}
              {paymentType === "Aralash to‘lov" && (
                <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-200 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-900 flex items-center gap-1.5">
                      <Tag className="w-4 h-4 text-amber-600" /> Aralash To‘lov Taqsimoti
                    </span>
                    <span className="text-[10px] text-slate-600">Kamida 2 ta usul</span>
                  </div>

                  {/* Input rows */}
                  <div className="space-y-2 bg-white p-2.5 rounded-xl border border-amber-200">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700 w-24 flex items-center gap-1">
                        <Banknote className="w-3.5 h-3.5 text-emerald-600" /> Naqd pul:
                      </span>
                      <input
                        type="number"
                        step="1000"
                        value={splitCash}
                        onChange={(e) => setSplitCash(e.target.value)}
                        className="flex-1 px-2.5 py-1 text-right text-xs font-bold border border-slate-300 rounded-lg focus:ring-1 focus:ring-amber-500"
                        placeholder="0"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700 w-24 flex items-center gap-1">
                        <CreditCard className="w-3.5 h-3.5 text-blue-600" /> Karta:
                      </span>
                      <input
                        type="number"
                        step="1000"
                        value={splitCard}
                        onChange={(e) => setSplitCard(e.target.value)}
                        className="flex-1 px-2.5 py-1 text-right text-xs font-bold border border-slate-300 rounded-lg focus:ring-1 focus:ring-amber-500"
                        placeholder="0"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700 w-24 flex items-center gap-1">
                        <Smartphone className="w-3.5 h-3.5 text-cyan-600" /> Click:
                      </span>
                      <input
                        type="number"
                        step="1000"
                        value={splitClick}
                        onChange={(e) => setSplitClick(e.target.value)}
                        className="flex-1 px-2.5 py-1 text-right text-xs font-bold border border-slate-300 rounded-lg focus:ring-1 focus:ring-amber-500"
                        placeholder="0"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-700 w-24 flex items-center gap-1">
                        <Zap className="w-3.5 h-3.5 text-teal-600" /> Payme:
                      </span>
                      <input
                        type="number"
                        step="1000"
                        value={splitPayme}
                        onChange={(e) => setSplitPayme(e.target.value)}
                        className="flex-1 px-2.5 py-1 text-right text-xs font-bold border border-slate-300 rounded-lg focus:ring-1 focus:ring-amber-500"
                        placeholder="0"
                      />
                    </div>
                  </div>

                  {/* Aralash hisob-kitob holati */}
                  <div className="p-2.5 rounded-lg border bg-white flex justify-between items-center text-xs">
                    <div>
                      <div className="text-slate-500 text-[10px]">Kiritilgan jami summa:</div>
                      <div className="font-extrabold text-slate-800">{money(totalSplitSum)}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-slate-500 text-[10px]">Taqsimot farqi:</div>
                      <div
                        className={`font-black ${
                          Math.round(splitDiff) === 0 ? "text-emerald-600" : "text-red-600"
                        }`}
                      >
                        {Math.round(splitDiff) === 0 ? "0 so‘m (To‘liq teng)" : money(splitDiff)}
                      </div>
                    </div>
                  </div>

                  {/* Karta tasdig'i agar karta summasi > 0 */}
                  {numSplitCard > 0 && (
                    <label className="flex items-center gap-2 p-2 bg-blue-50/70 rounded-lg border border-blue-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cardOperatorConfirmed}
                        onChange={(e) => setCardOperatorConfirmed(e.target.checked)}
                        className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500 cursor-pointer"
                      />
                      <span className="font-semibold text-slate-800 text-[11px]">
                        Karta qismi ({money(numSplitCard)}) terminaldan tasdiqlandi
                      </span>
                    </label>
                  )}
                </div>
              )}
            </div>

            {/* Sotuvni yakunlash tugmasi */}
            <div className="mt-4 pt-3 border-t border-slate-200 flex gap-2">
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>

              <button
                type="button"
                disabled={
                  submittingSale ||
                  (paymentType === "Naqd" && numericCashGiven < grandTotal) ||
                  (paymentType === "Plastik karta" && !cardOperatorConfirmed) ||
                  (paymentType === "Aralash to‘lov" &&
                    (Math.round(totalSplitSum) !== Math.round(grandTotal) ||
                      (numSplitCard > 0 && !cardOperatorConfirmed)))
                }
                onClick={handleCompleteSale}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {submittingSale ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Sotuvni tasdiqlash</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PROFESSIONAL TERMAL CHEK MODALI (58mm & 80mm & DUBLIKAT) */}
      <ThermalReceiptModal
        isOpen={showThermalReceiptModal}
        onClose={() => {
          setShowThermalReceiptModal(false);
          setSelectedSaleForThermal(null);
        }}
        sale={selectedSaleForThermal || completedSale}
        onReprintSuccess={(updated) => {
          setCompletedSale(updated);
          setSelectedSaleForThermal(updated);
          fetchMySales();
        }}
      />

      {/* Kamera orqali QR & Shtrix-kod skanerlash modali */}
      <CameraQRScanner
        isOpen={showCameraModal}
        onClose={() => setShowCameraModal(false)}
        onScanSuccess={(scannedCode) => {
          handleProcessBarcode(scannedCode);
        }}
      />

      {/* Tezkor Tugmalar (Shortcuts) Yordamchi Modali */}
      <ShortcutHelpModal
        isOpen={showShortcutHelp}
        onClose={() => setShowShortcutHelp(false)}
      />

      {/* Savatni Vaqtincha Saqlash (Hold/Park) Modali */}
      <ParkCartModal
        isOpen={showParkModal}
        onClose={() => setShowParkModal(false)}
        onConfirm={handleParkCurrentCart}
        itemsCount={cart.reduce((s, i) => s + i.qty, 0)}
        subtotal={subtotal}
      />

      {/* TAB 6: BONUS KARTALAR */}
      {currentTab === "bonus_cards" && <BonusCardsTab />}

      {/* Saqlangan Savatlar Ro'yxati (Hold List) Modali */}
      <ParkedCartsListModal
        isOpen={showParkedListModal}
        onClose={() => setShowParkedListModal(false)}
        parkedCarts={parkedCarts}
        onRestore={handleRestoreParkedCart}
        onDelete={handleDeleteParkedCart}
        activeCartHasItems={cart.length > 0}
      />

      {/* Mahsulot Qaytarish (Vozvrat) Cheki Modali */}
      <ReturnReceiptModal
        isOpen={showReturnReceiptModal}
        onClose={() => setShowReturnReceiptModal(false)}
        returnRecord={completedReturnRecord}
      />

      {/* Smena Z-Hisobot / X-Hisobot Termal Modali */}
      <ShiftReportModal
        isOpen={showShiftReportModal}
        onClose={() => {
          setShowShiftReportModal(false);
          setSelectedShiftForReport(null);
        }}
        report={selectedShiftForReport}
        reportType={shiftReportType}
      />
    </div>
  );
}

