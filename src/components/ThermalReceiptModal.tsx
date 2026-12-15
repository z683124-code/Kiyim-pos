"use client";

import React, { useState, useEffect } from "react";
import { Sale } from "@/types";
import { useLanguage } from "@/lib/i18n/context";
import { money as formatMoney, formatDateTime as fmtDateTime } from "@/lib/format";
import {
  Printer,
  X,
  RefreshCw,
  Eye,
  FileText,
  CheckCircle2,
  AlertCircle,
  Check,
  Loader2,
  HardDrive,
} from "lucide-react";

interface ThermalReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  sale: Sale | null;
  onReprintSuccess?: (updatedSale: Sale) => void;
}

interface InstalledPrinter {
  name: string;
  displayName?: string;
  isDefault: boolean;
  description?: string;
}

export default function ThermalReceiptModal({
  isOpen,
  onClose,
  sale: initialSale,
  onReprintSuccess,
}: ThermalReceiptModalProps) {
  const { t, locale } = useLanguage();
  const [sale, setSale] = useState<Sale | null>(initialSale);
  const [paperWidth, setPaperWidth] = useState<"58mm" | "80mm">("80mm");
  const [showRawEscPos, setShowRawEscPos] = useState(false);
  const [reprinting, setReprinting] = useState(false);

  // Desktop Silent Printing State (Stage 10.3)
  const [isDesktop, setIsDesktop] = useState(false);
  const [printers, setPrinters] = useState<InstalledPrinter[]>([]);
  const [selectedPrinter, setSelectedPrinter] = useState<string>("");
  const [isPrinting, setIsPrinting] = useState(false);
  const [printFeedback, setPrintFeedback] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);

  // Sync state if initialSale changes
  React.useEffect(() => {
    setSale(initialSale);
    setPrintFeedback(null);
  }, [initialSale]);

  // Detect Electron Desktop environment and load installed Windows printers
  useEffect(() => {
    if (!isOpen) return;

    if (typeof window !== "undefined" && Boolean((window as any).electronAPI?.isDesktop)) {
      setIsDesktop(true);

      if (typeof (window as any).electronAPI.getPrinters === "function") {
        (window as any).electronAPI
          .getPrinters()
          .then((printerList: InstalledPrinter[]) => {
            if (Array.isArray(printerList) && printerList.length > 0) {
              setPrinters(printerList);
              const def = printerList.find((p) => p.isDefault) || printerList[0];
              if (def) setSelectedPrinter(def.name);
            } else {
              setPrinters([]);
            }
          })
          .catch((err: any) => {
            console.warn("[ThermalModal] Printerlar ro'yxatini yuklashda xatolik:", err);
          });
      }
    }
  }, [isOpen]);

  if (!isOpen || !sale) return null;

  const money = (val: number) => formatMoney(val, locale);
  const formatDateTime = (iso: string) => fmtDateTime(iso, locale);

  const isDuplicate = !!sale.isReprint || (sale.reprintCount || 0) > 0;

  // Unified Print Executor: Silent Print in Desktop, window.print() in Web
  const executePrint = async (isReprintMode: boolean = false) => {
    setPrintFeedback(null);

    // 1. Electron Desktop Mode: Silent Direct Print
    if (isDesktop && typeof (window as any).electronAPI?.silentPrint === "function") {
      try {
        setIsPrinting(true);
        const res = await (window as any).electronAPI.silentPrint({
          deviceName: selectedPrinter,
          paperWidth,
          silent: true,
        });

        if (res && res.success) {
          setPrintFeedback({
            type: "success",
            message: `Chek muvaffaqiyatli chop etildi (${res.deviceName || selectedPrinter || "Birlamchi printer"})`,
          });
          setTimeout(() => setPrintFeedback(null), 4000);
        } else {
          setPrintFeedback({
            type: "error",
            message: res?.error || "Printerga yuborishda xatolik yuz berdi",
          });
        }
      } catch (err: any) {
        setPrintFeedback({
          type: "error",
          message: `Kutilmagan printer xatosi: ${err.message || "Printerga ulanib bo‘lmadi"}`,
        });
      } finally {
        setIsPrinting(false);
      }
      return;
    }

    // 2. Web Mode Fallback: Native Browser Print Dialog
    window.print();
  };

  // Handle reprint action (registers reprint in database and increments counter)
  const handleReprint = async () => {
    try {
      setReprinting(true);
      const res = await fetch(`/api/sales/${sale._id}/reprint`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.success && data.sale) {
        setSale(data.sale);
        if (onReprintSuccess) {
          onReprintSuccess(data.sale);
        }
      }
      setTimeout(() => {
        executePrint(true);
      }, 100);
    } catch (err) {
      console.error("Reprint error:", err);
      executePrint(true);
    } finally {
      setReprinting(false);
    }
  };

  const handleNormalPrint = () => {
    executePrint(false);
  };

  // Generate simulated ESC/POS raw command buffer preview
  const generateEscPosPreview = () => {
    const widthCols = paperWidth === "58mm" ? 32 : 48;
    const divider = "-".repeat(widthCols);
    const doubleDivider = "=".repeat(widthCols);

    let output = "";
    output += "[INIT: ESC @]\n";
    output += "[ALIGN_CENTER: ESC a 1]\n";
    output += "[DOUBLE_HEIGHT: GS ! 0x11] KIYIM POS STORE [NORMAL]\n";
    output += "Toshkent sh., Chilonzor\n";
    output += "Tel: +998 71 200-00-00\n";
    output += divider + "\n";

    if (isDuplicate) {
      output += "[INVERT: GS B 1] *** DUBLIKAT CHEK *** [NORMAL]\n";
      output += `Nusxa: ${sale.reprintCount || 1}-marta\n`;
      output += `Qayta vaqt: ${formatDateTime(sale.lastReprintedAt || new Date().toISOString())}\n`;
      output += divider + "\n";
    }

    output += `[ALIGN_LEFT: ESC a 0]Chek: ${sale.receiptNumber}\n`;
    output += `Kassa: ${sale.registerName}  Kassir: ${sale.cashierName}\n`;
    output += `Sana: ${formatDateTime(sale.createdAt)}\n`;
    output += divider + "\n";
    output += paperWidth === "58mm" ? "NOMI / SONI               SUMMA\n" : "TOVAR NOMI              SONI    NARXI      SUMMA\n";
    output += divider + "\n";

    sale.items.forEach((item) => {
      if (paperWidth === "58mm") {
        output += `${item.name.substring(0, 18)} (${item.size}/${item.color})\n`;
        output += `  ${item.qty} x ${item.price.toLocaleString()} = ${item.total.toLocaleString()} so'm\n`;
      } else {
        const nameCol = item.name.substring(0, 20).padEnd(22);
        const qtyCol = String(item.qty).padEnd(6);
        const priceCol = item.price.toLocaleString().padEnd(10);
        const totalCol = item.total.toLocaleString();
        output += `${nameCol}${qtyCol}${priceCol}${totalCol}\n`;
      }
    });

    output += divider + "\n";
    output += `Oraliq summa: ${sale.subtotal.toLocaleString()} so'm\n`;
    if (sale.discount > 0) {
      output += `Chegirma: -${sale.discount.toLocaleString()} so'm (${sale.discountName || "Aksiya"})\n`;
    }
    output += doubleDivider + "\n";
    output += `[BOLD: ESC E 1]JAMI TO'LOV: ${sale.total.toLocaleString()} so'm[NORMAL]\n`;
    output += `To'lov turi: ${sale.paymentType}\n`;

    if (sale.paymentDetails?.splitBreakdown) {
      output += "  Aralash to'lov taqsimoti:\n";
      sale.paymentDetails.splitBreakdown.forEach((p) => {
        output += `    - ${p.method}: ${p.amount.toLocaleString()} so'm\n`;
      });
    }

    if (sale.paymentDetails?.cashGiven) {
      output += `  Mijoz berdi: ${sale.paymentDetails.cashGiven.toLocaleString()} so'm\n`;
      output += `  Qaytim: ${(sale.paymentDetails.changeReturned || 0).toLocaleString()} so'm\n`;
    }

    if (sale.paymentDetails?.cardApprovalCode) {
      output += `  Terminal RRN: ${sale.paymentDetails.cardApprovalCode} [TASDIQLANGAN]\n`;
    }

    output += doubleDivider + "\n";
    output += "[ALIGN_CENTER: ESC a 1]\n";
    output += "Fiskal chek emas, do'kon ichki cheki\n";
    output += "Xaridingiz uchun tashakkur!\n";
    output += "[FEED: ESC d 3]\n";
    output += "[CUT_PAPER: GS V 0x42 0x00]\n";

    return output;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          .thermal-print-container,
          .thermal-print-container * {
            visibility: visible;
          }
          .thermal-print-container {
            position: absolute;
            left: 0;
            top: 0;
            width: ${paperWidth === "58mm" ? "58mm" : "80mm"} !important;
            max-width: ${paperWidth === "58mm" ? "58mm" : "80mm"} !important;
            margin: 0 !important;
            padding: 4mm !important;
            background: #ffffff !important;
            color: #000000 !important;
            font-family: monospace !important;
            box-shadow: none !important;
            border: none !important;
          }
          .no-print {
            display: none !important;
          }
          @page {
            size: ${paperWidth === "58mm" ? "58mm auto" : "80mm auto"};
            margin: 0;
          }
        }
      `}</style>

      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50 no-print">
          <div className="flex items-center gap-2">
            <Printer className="w-5 h-5 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-800">
              {t("modal.thermalReceipt")} ({paperWidth})
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {/* Paper Width Toggle */}
            <div className="flex bg-slate-200 p-0.5 rounded-lg text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPaperWidth("58mm")}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  paperWidth === "58mm" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                58 mm
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth("80mm")}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  paperWidth === "80mm" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                80 mm
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Desktop Printer Selector Bar (Stage 10.3) */}
        {isDesktop && (
          <div className="px-5 py-2.5 bg-emerald-50/70 border-b border-emerald-200/70 flex flex-wrap items-center justify-between gap-2 text-xs no-print">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <HardDrive className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="font-semibold text-slate-700">Printer:</span>
              <select
                value={selectedPrinter}
                onChange={(e) => setSelectedPrinter(e.target.value)}
                className="bg-white border border-emerald-300 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer flex-1"
              >
                {printers.length > 0 ? (
                  printers.map((p, idx) => (
                    <option key={idx} value={p.name}>
                      {p.name} {p.isDefault ? "(Birlamchi)" : ""}
                    </option>
                  ))
                ) : (
                  <option value="">Printer topilmadi (Standart printer)</option>
                )}
              </select>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 bg-emerald-100/70 px-2 py-0.5 rounded-md shrink-0">
              <Check className="w-3 h-3" />
              <span>Silent Print faol</span>
            </div>
          </div>
        )}

        {/* Print Feedback Banner (Success / Error Alert) */}
        {printFeedback && (
          <div
            className={`mx-5 mt-3 p-3 rounded-xl text-xs font-semibold flex items-center justify-between no-print ${
              printFeedback.type === "success"
                ? "bg-emerald-100 border border-emerald-300 text-emerald-950"
                : "bg-rose-100 border border-rose-300 text-rose-950"
            }`}
          >
            <div className="flex items-center gap-2">
              {printFeedback.type === "success" ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
              )}
              <span>{printFeedback.message}</span>
            </div>

            {printFeedback.type === "error" && (
              <button
                type="button"
                onClick={() => window.print()}
                className="text-[11px] underline font-bold text-rose-900 hover:text-black ml-2 cursor-pointer"
              >
                Brauzer orqali chiqarish
              </button>
            )}
          </div>
        )}

        {/* Modal Content / Receipt Visualizer */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100 flex flex-col items-center">
          {/* Duplicate Banner Status */}
          {isDuplicate && (
            <div className="w-full mb-3 p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-amber-900 text-xs flex items-center justify-between no-print">
              <span className="font-bold flex items-center gap-1.5">
                <RefreshCw className="w-4 h-4 text-amber-600" />
                DUBLIKAT CHEK ({sale.reprintCount || 1}-marta)
              </span>
              <span className="text-[11px] text-amber-700">
                {sale.lastReprintedAt ? formatDateTime(sale.lastReprintedAt) : "Hozir"}
              </span>
            </div>
          )}

          {/* Thermal Receipt Paper Card */}
          <div
            className={`thermal-print-container bg-white shadow-md border border-slate-300 p-4 font-mono text-slate-900 leading-tight transition-all duration-150 ${
              paperWidth === "58mm" ? "w-[280px] text-[11px]" : "w-[380px] text-[12px]"
            }`}
          >
            {/* Header */}
            <div className="text-center pb-2">
              <h2 className="font-extrabold text-base tracking-tight uppercase">KIYIM POS STORE</h2>
              <p className="text-[10px] text-slate-600">Toshkent sh., Chilonzor tumani</p>
              <p className="text-[10px] text-slate-600">Tel: +998 71 200-00-00</p>
            </div>

            <div className="border-t border-dashed border-slate-400 my-2" />

            {/* DUPLICATE WATERMARK STAMP */}
            {isDuplicate && (
              <div className="my-2 p-1.5 border-2 border-dashed border-black text-center bg-yellow-50/50">
                <div className="font-black text-xs tracking-wider uppercase">
                  *** DUBLIKAT CHEK ***
                </div>
                <div className="text-[9px] font-bold mt-0.5">
                  QAYTA CHOP ETILGAN NUSXA №{sale.reprintCount || 1}
                </div>
                <div className="text-[8px] text-slate-600">
                  {formatDateTime(sale.lastReprintedAt || new Date().toISOString())}
                </div>
              </div>
            )}

            {/* Meta Info */}
            <div className="text-[10px] space-y-0.5 py-1">
              <div className="flex justify-between">
                <span>Chek raqami:</span>
                <span className="font-bold">{sale.receiptNumber}</span>
              </div>
              <div className="flex justify-between">
                <span>Kassa / Filial:</span>
                <span>{sale.registerName}</span>
              </div>
              <div className="flex justify-between">
                <span>Kassir:</span>
                <span>{sale.cashierName}</span>
              </div>
              <div className="flex justify-between">
                <span>Sana va vaqt:</span>
                <span>{formatDateTime(sale.createdAt)}</span>
              </div>
            </div>

            <div className="border-t border-dashed border-slate-400 my-2" />

            {/* Table Header */}
            <div className="font-bold text-[10px] pb-1 border-b border-slate-300 flex justify-between">
              <span>Mahsulot</span>
              <span>Jami</span>
            </div>

            {/* Item Rows */}
            <div className="divide-y divide-dashed divide-slate-200 py-1 space-y-1.5">
              {sale.items.map((item, idx) => (
                <div key={idx} className="pt-1 text-[11px]">
                  <div className="font-semibold text-slate-900">{item.name}</div>
                  <div className="flex justify-between text-[10px] text-slate-600">
                    <span>
                      {item.size} / {item.color} | {item.qty} dona × {money(item.price)}
                    </span>
                    <span className="font-bold text-slate-900">{money(item.total)}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-dashed border-slate-400 my-2" />

            {/* Calculations */}
            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between text-slate-600">
                <span>Oraliq summa:</span>
                <span>{money(sale.subtotal)}</span>
              </div>

              {sale.discount > 0 && (
                <div className="flex justify-between text-emerald-800 font-semibold">
                  <span>Chegirma ({sale.discountName || "Aksiya"}):</span>
                  <span>- {money(sale.discount)}</span>
                </div>
              )}

              <div className="border-t-2 border-slate-900 pt-1.5 flex justify-between font-black text-sm text-slate-950">
                <span>JAMI TO‘LOV:</span>
                <span>{money(sale.total)}</span>
              </div>
            </div>

            <div className="border-t border-dashed border-slate-400 my-2" />

            {/* Payment Details */}
            <div className="text-[10px] space-y-1 bg-slate-50 p-2 rounded border border-slate-200">
              <div className="flex justify-between font-bold">
                <span>To‘lov usuli:</span>
                <span className="uppercase">{sale.paymentType}</span>
              </div>

              {/* Split Breakdown */}
              {sale.paymentType === "Aralash to‘lov" && sale.paymentDetails?.splitBreakdown && (
                <div className="pt-1 border-t border-slate-200 space-y-0.5">
                  <div className="font-semibold text-slate-700">Taqsimot:</div>
                  {sale.paymentDetails.splitBreakdown.map((part, pIdx) => (
                    <div key={pIdx} className="flex justify-between pl-2 text-slate-600">
                      <span>• {part.method}:</span>
                      <span className="font-medium">{money(part.amount)}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Cash given & change */}
              {sale.paymentDetails?.cashGiven !== undefined && (
                <div className="pt-1 border-t border-slate-200 space-y-0.5">
                  <div className="flex justify-between">
                    <span>Mijoz bergan summa:</span>
                    <span>{money(sale.paymentDetails.cashGiven)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>Qaytim:</span>
                    <span>{money(sale.paymentDetails.changeReturned || 0)}</span>
                  </div>
                </div>
              )}

              {/* Card Terminal Info */}
              {sale.paymentDetails?.cardApprovalCode && (
                <div className="flex justify-between text-[9px] text-slate-600">
                  <span>Terminal slip/RRN:</span>
                  <span className="font-mono font-bold">{sale.paymentDetails.cardApprovalCode}</span>
                </div>
              )}

              {/* Online Payment info */}
              {(sale.paymentDetails?.clickTransId || sale.paymentDetails?.paymeTransId) && (
                <div className="flex justify-between text-[9px] text-slate-600">
                  <span>Tranzaksiya ID:</span>
                  <span className="font-mono">
                    {sale.paymentDetails?.clickTransId || sale.paymentDetails?.paymeTransId}
                  </span>
                </div>
              )}
            </div>

            {/* Legal Disclaimer & Footer */}
            <div className="border-t border-dashed border-slate-400 my-2" />
            <div className="text-center text-[9px] text-slate-600 space-y-0.5 pt-1">
              <p className="font-bold uppercase tracking-wider text-[8px] text-slate-500">
                Fiskal chek emas, do‘kon ichki cheki
              </p>
              <p>Xaridingiz uchun tashakkur!</p>
              <p className="text-[8px] text-slate-400 pt-1">KIYIM POS v5.0 (O‘zbekiston)</p>
            </div>
          </div>

          {/* Raw ESC/POS Command Inspection (Dev/Tech Mode) */}
          <div className="w-full mt-4 no-print">
            <button
              type="button"
              onClick={() => setShowRawEscPos(!showRawEscPos)}
              className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1.5 mx-auto font-medium cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              {showRawEscPos ? "ESC/POS buyruqlarini yashirish" : "ESC/POS Termal Bayt/Buyruqlarini ko‘rish"}
            </button>

            {showRawEscPos && (
              <div className="mt-2 p-3 bg-slate-900 text-emerald-400 font-mono text-[10px] rounded-xl overflow-x-auto max-h-48 border border-slate-800">
                <pre>{generateEscPosPreview()}</pre>
              </div>
            )}
          </div>
        </div>

        {/* Modal Actions Footer */}
        <div className="px-5 py-4 border-t border-slate-200 bg-white flex flex-wrap gap-2.5 no-print">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 transition cursor-pointer"
          >
            {t("common.close")}
          </button>

          <button
            type="button"
            disabled={reprinting || isPrinting}
            onClick={handleReprint}
            className="flex-1 py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-md shadow-amber-500/20 flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${reprinting ? "animate-spin" : ""}`} />
            <span>{t("modal.reprintDuplicate")}</span>
          </button>

          <button
            type="button"
            disabled={isPrinting || reprinting}
            onClick={handleNormalPrint}
            className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md shadow-emerald-600/20 flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
          >
            {isPrinting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Yuborilmoqda...</span>
              </>
            ) : (
              <>
                <Printer className="w-4 h-4" />
                <span>Chop etish ({paperWidth})</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
