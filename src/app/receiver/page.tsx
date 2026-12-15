"use client";

import { useEffect, useState, useMemo, useRef } from "react";
import {
  Package,
  Plus,
  Trash2,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  FileText,
  FileCheck2,
  Boxes,
  Eye,
  RefreshCw,
  Search,
  Tag,
  ArrowRight,
  Shirt,
  Sparkles,
} from "lucide-react";
import { Product, GoodsReceipt, GoodsReceiptItem } from "@/types";
import { useReceiver } from "./context";
import { money as formatMoney, formatDateTime as fmtDateTime, formatDate as fmtDate } from "@/lib/format";
import { fetchWithAuth } from "@/lib/api-client";
import { useLanguage } from "@/lib/i18n/context";

interface DraftItem {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  category: string;
  color: string;
  size: string;
  qty: number;
  costPrice: number;
  price: number;
}

export default function ReceiverPage() {
  const { t, locale } = useLanguage();
  const money = (n: number | undefined | null) => formatMoney(n, locale);
  const formatDate = (d: string | undefined | null) => fmtDate(d, locale);
  const formatDateTime = (d: string | undefined | null) => fmtDateTime(d, locale);
  const { user, currentTab, setCurrentTab } = useReceiver();

  // Core Data
  const [products, setProducts] = useState<Product[]>([]);
  const [goodsReceipts, setGoodsReceipts] = useState<GoodsReceipt[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingReceipts, setLoadingReceipts] = useState(false);

  // New Intake Document State
  const [docNumber, setDocNumber] = useState(`KIR-${Date.now().toString().slice(-6)}`);
  const [supplier, setSupplier] = useState("");
  const [note, setNote] = useState("");
  const [draftItems, setDraftItems] = useState<DraftItem[]>([]);

  // Manual Item Form
  const [itemName, setItemName] = useState("");
  const [itemSku, setItemSku] = useState("");
  const [itemBarcode, setItemBarcode] = useState("");
  const [itemCategory, setItemCategory] = useState("Futbolka");
  const [itemColor, setItemColor] = useState("Qora");
  const [itemSize, setItemSize] = useState("M");
  const [itemQty, setItemQty] = useState<string>("10");
  const [itemCost, setItemCost] = useState<string>("70000");
  const [itemPrice, setItemPrice] = useState<string>("120000");

  // Excel Import State
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [excelPreview, setExcelPreview] = useState<DraftItem[]>([]);
  const [showExcelModal, setShowExcelModal] = useState(false);

  // Status & Feedback
  const [intakeSuccessMsg, setIntakeSuccessMsg] = useState("");
  const [intakeErrorMsg, setIntakeErrorMsg] = useState("");
  const [submittingIntake, setSubmittingIntake] = useState(false);

  // Warehouse Stock Filter State
  const [stockSearch, setStockSearch] = useState("");
  const [stockCategory, setStockCategory] = useState("Barchasi");

  // Selected Receipt Modal
  const [selectedReceipt, setSelectedReceipt] = useState<GoodsReceipt | null>(null);

  // Fetch Products & Receipts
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

  const fetchReceipts = async () => {
    try {
      setLoadingReceipts(true);
      const res = await fetchWithAuth("/api/goods-receipts");
      const data = await res.json();
      if (data.success) {
        setGoodsReceipts(data.goodsReceipts || []);
      }
    } catch (err) {
      console.error("Error fetching goods receipts", err);
    } finally {
      setLoadingReceipts(false);
    }
  };

  useEffect(() => {
    fetchProducts();
    fetchReceipts();
  }, []);

  // Quick auto-generate SKU and Barcode
  const generateSkuAndBarcode = () => {
    const cleanName = itemName.trim() || "KIYIM";
    const prefix = cleanName.slice(0, 3).toUpperCase();
    const randNum = Math.floor(1000 + Math.random() * 9000);
    const newSku = `${prefix}-${randNum}-${itemColor.slice(0, 3).toUpperCase()}-${itemSize}`;
    const newBarcode = `478${Math.floor(100000000 + Math.random() * 900000000)}`;

    setItemSku(newSku);
    setItemBarcode(newBarcode);
  };

  // Add Item to Document
  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    setIntakeErrorMsg("");
    setIntakeSuccessMsg("");

    if (!itemName.trim()) {
      setIntakeErrorMsg("Mahsulot nomini kiriting");
      return;
    }

    const qty = parseInt(itemQty, 10);
    if (isNaN(qty) || qty <= 0) {
      setIntakeErrorMsg("Mahsulot miqdorini to‘g‘ri kiriting");
      return;
    }

    const costPrice = parseFloat(itemCost) || 0;
    const price = parseFloat(itemPrice) || Math.round(costPrice * 1.5);

    const generatedSku = itemSku.trim() || `SKU-${Date.now().toString().slice(-4)}-${itemSize}`;
    const generatedBarcode = itemBarcode.trim() || `478000${Math.floor(100000 + Math.random() * 900000)}`;

    const newItem: DraftItem = {
      id: "item_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
      name: itemName.trim(),
      sku: generatedSku.toUpperCase(),
      barcode: generatedBarcode,
      category: itemCategory,
      color: itemColor,
      size: itemSize,
      qty,
      costPrice,
      price,
    };

    setDraftItems((prev) => [newItem, ...prev]);

    // Reset item specific fields
    setItemName("");
    setItemSku("");
    setItemBarcode("");
  };

  const removeDraftItem = (id: string) => {
    setDraftItems((prev) => prev.filter((it) => it.id !== id));
  };

  // Excel File Parsing (via secure server-side preview endpoint)
  const handleExcelFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (fileInputRef.current) fileInputRef.current.value = "";

    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      alert("Faqat .xlsx formatidagi Excel fayllar qo‘llab-quvvatlanadi.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      alert("Fayl hajmi 10 MB dan oshmasligi kerak.");
      return;
    }

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetchWithAuth("/api/excel/preview-receipt", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        alert(data.error || "Excel faylni o‘qishda xatolik yuz berdi");
        return;
      }

      if (!Array.isArray(data.items) || data.items.length === 0) {
        alert("Excel faylda qatorlar topilmadi");
        return;
      }

      setExcelPreview(data.items);
      setShowExcelModal(true);
    } catch (err: any) {
      alert("Excel faylni o‘qishda xatolik: " + (err?.message || "Tarmoq xatosi"));
    }
  };

  const applyExcelImport = () => {
    setDraftItems((prev) => [...excelPreview, ...prev]);
    setShowExcelModal(false);
    setExcelPreview([]);
  };

  // Submit Goods Receipt to Server
  const handleConfirmIntake = async () => {
    if (draftItems.length === 0) {
      setIntakeErrorMsg("Hujjatda tovarlar mavjud emas!");
      return;
    }

    setSubmittingIntake(true);
    setIntakeErrorMsg("");
    setIntakeSuccessMsg("");

    try {
      const itemsPayload = draftItems.map((it) => ({
        name: it.name,
        sku: it.sku,
        barcode: it.barcode,
        category: it.category,
        color: it.color,
        size: it.size,
        qty: it.qty,
        costPrice: it.costPrice,
        price: it.price,
      }));

      const res = await fetchWithAuth("/api/goods-receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          docNumber: docNumber.trim(),
          supplier: supplier.trim() || "Umumiy yetkazib beruvchi",
          note: note.trim(),
          items: itemsPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setIntakeErrorMsg(data.error || "Tovar kirimini saqlashda xatolik yuz berdi");
        return;
      }

      // Success
      setIntakeSuccessMsg(
        `Kirim hujjati (${docNumber}) muvaffaqiyatli tasdiqlandi! Jami ${data.goodsReceipt?.totalItems || draftItems.reduce((s, i) => s + i.qty, 0)} dona tovar ombor qoldig‘iga qo‘shildi.`
      );

      // Reset Form
      setDocNumber(`KIR-${Date.now().toString().slice(-6)}`);
      setSupplier("");
      setNote("");
      setDraftItems([]);

      // Refresh Data
      fetchProducts();
      fetchReceipts();
    } catch (err: any) {
      setIntakeErrorMsg(err.message || "Server bilan aloqa uzildi");
    } finally {
      setSubmittingIntake(false);
    }
  };

  // Warehouse Stock Filter
  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return ["Barchasi", ...Array.from(set)];
  }, [products]);

  const filteredStock = useMemo(() => {
    return products.filter((p) => {
      const matchCat = stockCategory === "Barchasi" || p.category === stockCategory;
      const s = stockSearch.toLowerCase().trim();
      const matchSearch =
        !s ||
        p.name.toLowerCase().includes(s) ||
        p.sku.toLowerCase().includes(s) ||
        p.barcode.includes(s) ||
        p.color.toLowerCase().includes(s) ||
        p.size.toLowerCase().includes(s);
      return matchCat && matchSearch;
    });
  }, [products, stockCategory, stockSearch]);

  const totalStockItems = useMemo(() => {
    return products.reduce((acc, p) => acc + p.stock, 0);
  }, [products]);

  // Export functions
  const handleExportStock = () => {
    window.location.href = "/api/excel/export?type=products";
  };

  const handleExportReceipt = (receiptId: string) => {
    window.location.href = `/api/excel/export?type=receipt&receiptId=${receiptId}`;
  };

  return (
    <div className="h-[calc(100vh-65px)] flex flex-col p-3 sm:p-4 max-w-[1700px] mx-auto w-full">
      {/* TAB 1: TOVAR QABUL QILISH */}
      {currentTab === "receive" && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 h-full overflow-hidden">
          {/* Chap tomon: Yangi Kirim Hujjati va Kiritish Formasi (5 ustun) */}
          <div className="lg:col-span-5 flex flex-col h-full bg-white rounded-2xl shadow-sm border border-slate-200 overflow-y-auto p-4 space-y-4">
            {/* Hujjat ma'lumotlari */}
            <div className="border-b border-slate-200 pb-3">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <FileText className="w-4 h-4 text-purple-600" />
                Yangi Kirim Hujjati
              </h3>
              <div className="grid grid-cols-2 gap-2 mt-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Hujjat №:
                  </label>
                  <input
                    type="text"
                    value={docNumber}
                    onChange={(e) => setDocNumber(e.target.value)}
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Yetkazib beruvchi:
                  </label>
                  <input
                    type="text"
                    value={supplier}
                    onChange={(e) => setSupplier(e.target.value)}
                    placeholder="Masalan: Turkiya Tekstil MCHJ"
                    className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Excel Fayldan Import Tugmasi */}
            <div className="bg-purple-50/70 border border-purple-200 rounded-xl p-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-purple-900 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-purple-700" />
                  Excel fayldan tovarlarni yuklash
                </div>
                <div className="text-[10px] text-purple-600 mt-0.5">
                  .xlsx formatdagi yuk xatini avtomatik kiritish
                </div>
              </div>
              <input
                type="file"
                ref={fileInputRef}
                accept=".xlsx"
                onChange={handleExcelFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold shadow-sm transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" /> Fayl tanlash
              </button>
            </div>

            {/* Qo'lda Tovar Kiritish Formasi */}
            <form onSubmit={handleAddItem} className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1">
                  <Plus className="w-4 h-4 text-purple-600" /> Qo‘lda tovar kiritish
                </span>
                <button
                  type="button"
                  onClick={generateSkuAndBarcode}
                  className="text-[11px] font-semibold text-purple-600 hover:text-purple-700 flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" /> SKU & Shtrix-kod generatsiya
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Mahsulot nomi <span className="text-red-500">*</span>:
                </label>
                <input
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="Masalan: Oversize paxta futbolka"
                  className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs focus:ring-1 focus:ring-purple-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Artikul (SKU):</label>
                  <input
                    type="text"
                    value={itemSku}
                    onChange={(e) => setItemSku(e.target.value)}
                    placeholder="TSH-001-BLK-M"
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Shtrix-kod:</label>
                  <input
                    type="text"
                    value={itemBarcode}
                    onChange={(e) => setItemBarcode(e.target.value)}
                    placeholder="478000..."
                    className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Kategoriya:</label>
                  <select
                    value={itemCategory}
                    onChange={(e) => setItemCategory(e.target.value)}
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                  >
                    <option value="Futbolka">Futbolka</option>
                    <option value="Shim">Shim / Jinsi</option>
                    <option value="Ko‘ylak">Ko‘ylak</option>
                    <option value="Hudi">Hudi / Sviter</option>
                    <option value="Kurtka">Kurtka / Palto</option>
                    <option value="Sport">Sport kiyimi</option>
                    <option value="Boshqa">Boshqa</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Rang:</label>
                  <input
                    type="text"
                    value={itemColor}
                    onChange={(e) => setItemColor(e.target.value)}
                    placeholder="Qora, Oq..."
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">O‘lcham:</label>
                  <input
                    type="text"
                    value={itemSize}
                    onChange={(e) => setItemSize(e.target.value)}
                    placeholder="S, M, L, XL, 32..."
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Miqdor (dona) <span className="text-red-500">*</span>:
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={itemQty}
                    onChange={(e) => setItemQty(e.target.value)}
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Tannarx (so‘m):</label>
                  <input
                    type="number"
                    step="1000"
                    value={itemCost}
                    onChange={(e) => setItemCost(e.target.value)}
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Sotuv narxi:</label>
                  <input
                    type="number"
                    step="1000"
                    value={itemPrice}
                    onChange={(e) => setItemPrice(e.target.value)}
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-emerald-700"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-purple-700 hover:bg-purple-600 text-white font-bold text-xs shadow-md shadow-purple-700/20 transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Hujjat ro‘yxatiga qo‘shish</span>
              </button>
            </form>
          </div>

          {/* O'ng tomon: Hujjatdagi Tovarlar Ro'yxati va Tasdiqlash (7 ustun) */}
          <div className="lg:col-span-7 flex flex-col h-full bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-800">
                  Kirim Hujjatidagi Tovarlar ({draftItems.length} ta pozitsiya)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Jami miqdor:{" "}
                  <strong className="text-purple-700">
                    {draftItems.reduce((acc, i) => acc + i.qty, 0)} dona
                  </strong>
                </p>
              </div>

              {draftItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDraftItems([])}
                  className="text-xs text-red-600 hover:text-red-700 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Barchasini tozalash
                </button>
              )}
            </div>

            {/* Notifications */}
            {intakeErrorMsg && (
              <div className="p-3 bg-red-50 border-b border-red-200 text-red-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {intakeErrorMsg}
              </div>
            )}
            {intakeSuccessMsg && (
              <div className="p-3 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-600" />
                {intakeSuccessMsg}
              </div>
            )}

            {/* Items table */}
            <div className="flex-1 overflow-y-auto">
              {draftItems.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-400 p-6 text-center">
                  <Package className="w-12 h-12 stroke-[1.5] text-slate-300 mb-2" />
                  <p className="text-sm font-semibold">Hujjatda hali tovarlar yo‘q</p>
                  <p className="text-xs text-slate-400 mt-1 max-w-sm">
                    Chap tomondan tovarlarni qo‘lda kiriting yoki Excel fayl yuklang
                  </p>
                </div>
              ) : (
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-100 text-slate-600 uppercase font-semibold sticky top-0">
                    <tr>
                      <th className="p-2.5">№</th>
                      <th className="p-2.5">Mahsulot nomi</th>
                      <th className="p-2.5">SKU / Shtrix-kod</th>
                      <th className="p-2.5">Rang/O‘lcham</th>
                      <th className="p-2.5">Miqdor</th>
                      <th className="p-2.5">Tannarx</th>
                      <th className="p-2.5">Sotuv narxi</th>
                      <th className="p-2.5 text-right">O‘chirish</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draftItems.map((item, idx) => (
                      <tr key={item.id} className="hover:bg-slate-50 transition">
                        <td className="p-2.5 text-slate-400">{idx + 1}</td>
                        <td className="p-2.5 font-bold text-slate-800">{item.name}</td>
                        <td className="p-2.5 font-mono text-[11px] text-slate-500">
                          <div>{item.sku}</div>
                          <div className="text-[10px] text-slate-400">{item.barcode}</div>
                        </td>
                        <td className="p-2.5">
                          <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 font-bold border border-purple-200 text-[10px] mr-1">
                            {item.size}
                          </span>
                          <span className="text-slate-600">{item.color}</span>
                        </td>
                        <td className="p-2.5 font-extrabold text-purple-900">{item.qty} dona</td>
                        <td className="p-2.5 text-slate-600">{money(item.costPrice)}</td>
                        <td className="p-2.5 font-bold text-emerald-700">{money(item.price)}</td>
                        <td className="p-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => removeDraftItem(item.id)}
                            className="text-slate-400 hover:text-red-600 p-1 rounded cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Pastki Tasdiqlash Paneli */}
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs text-slate-500">Qabul qilinayotgan jami tovar:</div>
                <div className="text-lg font-extrabold text-purple-900">
                  {draftItems.reduce((s, i) => s + i.qty, 0)} dona tovar
                </div>
              </div>

              <button
                type="button"
                disabled={draftItems.length === 0 || submittingIntake}
                onClick={handleConfirmIntake}
                className="py-3 px-6 rounded-xl bg-purple-700 hover:bg-purple-600 text-white font-extrabold text-sm shadow-lg shadow-purple-700/30 transition flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {submittingIntake ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <CheckCircle2 className="w-5 h-5" />
                    <span>KIRIMNI TASDIQLASH VA OMBORGA KIRITISH</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: OMBOR QOLDIG'I */}
      {currentTab === "stock" && (
        <div className="flex-1 bg-white rounded-2xl shadow-sm border border-slate-200 flex flex-col overflow-hidden">
          <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <Boxes className="w-5 h-5 text-purple-600" />
                {t("receiver.tab.stock")} ({totalStockItems} {t("common.pcs")})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Barcha tovarlar, ranglari va o‘lchamlari bo‘yicha aniq ombor hisobi
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportStock}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                <Download className="w-4 h-4" /> Excel yuklab olish (Eksport)
              </button>
            </div>
          </div>

          {/* Qidiruv va toifa filtri */}
          <div className="p-3 border-b border-slate-200 flex flex-wrap items-center gap-2 bg-white">
            <div className="flex-1 min-w-[240px] relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                <Search className="w-4 h-4" />
              </div>
              <input
                type="text"
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                placeholder="Mahsulot nomi, artikuli, shtrix-kodi yoki rangi..."
                className="w-full pl-9 pr-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs focus:ring-1 focus:ring-purple-500"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setStockCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                    stockCategory === cat
                      ? "bg-purple-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Tovarlar Jadvali */}
          <div className="flex-1 overflow-y-auto">
            {loadingProducts ? (
              <div className="h-64 flex items-center justify-center text-slate-400 text-sm">
                Ombor tovarlari yuklanmoqda...
              </div>
            ) : filteredStock.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-slate-400">
                <Boxes className="w-12 h-12 stroke-[1.5] text-slate-300 mb-2" />
                <p className="text-sm font-semibold">Bunday tovar topilmadi</p>
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-600 uppercase font-semibold sticky top-0">
                  <tr>
                    <th className="p-3">№</th>
                    <th className="p-3">Mahsulot nomi</th>
                    <th className="p-3">Kategoriya</th>
                    <th className="p-3">Artikul (SKU)</th>
                    <th className="p-3">Shtrix-kod</th>
                    <th className="p-3">O‘lcham</th>
                    <th className="p-3">Rang</th>
                    <th className="p-3">Tannarx</th>
                    <th className="p-3">Sotuv narxi</th>
                    <th className="p-3">{t("table.stock")}</th>
                    <th className="p-3">Holat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStock.map((p, idx) => (
                    <tr key={p._id} className="hover:bg-slate-50 transition">
                      <td className="p-3 text-slate-400">{idx + 1}</td>
                      <td className="p-3 font-bold text-slate-800">{p.name}</td>
                      <td className="p-3 text-slate-600">{p.category}</td>
                      <td className="p-3 font-mono text-[11px] text-slate-600">{p.sku}</td>
                      <td className="p-3 font-mono text-[11px] text-slate-600">{p.barcode}</td>
                      <td className="p-3 font-bold text-purple-700">{p.size}</td>
                      <td className="p-3 text-slate-700">{p.color}</td>
                      <td className="p-3 text-slate-500">{money(p.cost)}</td>
                      <td className="p-3 font-extrabold text-slate-900">{money(p.price)}</td>
                      <td className="p-3 font-extrabold text-base text-purple-900">{p.stock} dona</td>
                      <td className="p-3">
                        {p.stock <= 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700">
                            Qolmagan
                          </span>
                        ) : p.stock <= 5 ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700">
                            Kam qolgan
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                            Yetarli
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: KIRIMLAR TARIXI */}
      {currentTab === "history" && (
        <div className="flex-1 bg-white rounded-2xl shadow-sm border border-slate-200 flex flex-col overflow-hidden">
          <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-800 flex items-center gap-2">
                <FileCheck2 className="w-5 h-5 text-purple-600" />
                Tovar Kirimlari Tarixi ({goodsReceipts.length} ta hujjat)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Barcha tasdiqlangan tovar qabul qilish hujjatlari arxivi
              </p>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loadingReceipts ? (
              <div className="h-64 flex items-center justify-center text-slate-400 text-sm">
                Kirimlar tarixi yuklanmoqda...
              </div>
            ) : goodsReceipts.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-slate-400">
                <FileCheck2 className="w-12 h-12 stroke-[1.5] text-slate-300 mb-2" />
                <p className="text-sm font-semibold">Hali hech qanday kirim hujjati mavjud emas</p>
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-600 uppercase font-semibold sticky top-0">
                  <tr>
                    <th className="p-3">Hujjat №</th>
                    <th className="p-3">Sana va vaqt</th>
                    <th className="p-3">Yetkazib beruvchi</th>
                    <th className="p-3">Qabul qiluvchi xodim</th>
                    <th className="p-3">Tovarlar soni</th>
                    <th className="p-3">Holati</th>
                    <th className="p-3 text-right">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {goodsReceipts.map((gr) => (
                    <tr key={gr._id} className="hover:bg-slate-50 transition">
                      <td className="p-3 font-mono font-bold text-purple-900">{gr.docNumber}</td>
                      <td className="p-3 text-slate-600">{formatDateTime(gr.createdAt)}</td>
                      <td className="p-3 font-medium text-slate-800">{gr.supplier || "Ko‘rsatilmagan"}</td>
                      <td className="p-3 text-slate-700">{gr.receiverName}</td>
                      <td className="p-3 font-extrabold text-purple-900">{gr.totalItems} dona</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          Tasdiqlangan
                        </span>
                      </td>
                      <td className="p-3 text-right space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedReceipt(gr)}
                          className="px-2.5 py-1 bg-purple-50 text-purple-700 hover:bg-purple-100 rounded-lg font-bold text-xs inline-flex items-center gap-1 transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" /> Ko‘rish
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportReceipt(gr._id)}
                          className="px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg font-bold text-xs inline-flex items-center gap-1 transition cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" /> Excel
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

      {/* EXCEL IMPORT PREVIEW MODALI */}
      {showExcelModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 flex flex-col max-h-[85vh]">
            <h3 className="text-base font-bold text-slate-800 mb-2">
              Excel fayldan o‘qilgan tovarlar ({excelPreview.length} ta pozitsiya)
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Ushbu tovarlar joriy kirim hujjatingizga qo‘shiladi.
            </p>

            <div className="flex-1 overflow-y-auto border border-slate-200 rounded-xl mb-4">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-600 uppercase font-semibold sticky top-0">
                  <tr>
                    <th className="p-2">Nomi</th>
                    <th className="p-2">SKU</th>
                    <th className="p-2">O‘lcham</th>
                    <th className="p-2">Rang</th>
                    <th className="p-2">Miqdor</th>
                    <th className="p-2">Tannarx</th>
                    <th className="p-2">Sotish narxi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {excelPreview.map((item, idx) => (
                    <tr key={idx}>
                      <td className="p-2 font-bold">{item.name}</td>
                      <td className="p-2 font-mono text-[11px]">{item.sku}</td>
                      <td className="p-2 font-bold">{item.size}</td>
                      <td className="p-2">{item.color}</td>
                      <td className="p-2 font-extrabold text-purple-900">{item.qty} dona</td>
                      <td className="p-2">{money(item.costPrice)}</td>
                      <td className="p-2 font-bold text-emerald-700">{money(item.price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowExcelModal(false)}
                className="py-2 px-4 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                onClick={applyExcelImport}
                className="py-2 px-5 rounded-xl bg-purple-700 hover:bg-purple-600 text-white text-xs font-bold shadow transition cursor-pointer"
              >
                Hujjatga qo‘shish ({excelPreview.reduce((s, i) => s + i.qty, 0)} dona)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KIRIM HUJJATINI BATAFSIL KO'RISH MODALI */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-3">
              <div>
                <h3 className="text-base font-bold text-slate-800">
                  Kirim Hujjati: {selectedReceipt.docNumber}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Yetkazib beruvchi: <strong>{selectedReceipt.supplier || "Ko‘rsatilmagan"}</strong> | Qabul qildi:{" "}
                  <strong>{selectedReceipt.receiverName}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="text-slate-400 hover:text-slate-600 text-lg font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto border border-slate-200 rounded-xl mb-4">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-600 uppercase font-semibold sticky top-0">
                  <tr>
                    <th className="p-2.5">№</th>
                    <th className="p-2.5">Mahsulot</th>
                    <th className="p-2.5">SKU / Shtrix-kod</th>
                    <th className="p-2.5">O‘lcham / Rang</th>
                    <th className="p-2.5">Miqdor</th>
                    <th className="p-2.5">Tannarx</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedReceipt.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="p-2.5 text-slate-400">{idx + 1}</td>
                      <td className="p-2.5 font-bold text-slate-800">{it.name}</td>
                      <td className="p-2.5 font-mono text-[11px] text-slate-500">
                        <div>{it.sku}</div>
                        <div className="text-[10px] text-slate-400">{it.barcode}</div>
                      </td>
                      <td className="p-2.5">
                        <span className="font-bold text-purple-700">{it.size}</span> / {it.color}
                      </td>
                      <td className="p-2.5 font-extrabold text-purple-900">{it.qty} dona</td>
                      <td className="p-2.5 text-slate-600">{money(it.costPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200">
              <div className="text-xs font-bold text-slate-700">
                Jami qabul qilingan: {selectedReceipt.totalItems} dona
              </div>
              <button
                type="button"
                onClick={() => handleExportReceipt(selectedReceipt._id)}
                className="py-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow transition cursor-pointer"
              >
                <Download className="w-4 h-4" /> Excel yuklab olish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
