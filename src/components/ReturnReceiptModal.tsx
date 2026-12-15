"use client";

import React, { useState } from "react";
import { ReturnRecord } from "@/types";
import { Printer, X, RotateCcw } from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";
import { money as formatMoney, formatDateTime as fmtDateTime } from "@/lib/format";

interface ReturnReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  returnRecord: ReturnRecord | null;
}

export default function ReturnReceiptModal({
  isOpen,
  onClose,
  returnRecord,
}: ReturnReceiptModalProps) {
  const { t, locale } = useLanguage();
  const [paperWidth, setPaperWidth] = useState<"58mm" | "80mm">("80mm");

  if (!isOpen || !returnRecord) return null;

  const money = (val: number) => formatMoney(val, locale);
  const formatDateTime = (iso: string) => fmtDateTime(iso, locale);

  const conditionLabels: Record<string, string> = {
    RESTOCKED: "Sotishga yaroqli (Omborga)",
    DEFECTIVE: "Nuqsonli (Brak)",
    QUARANTINE: "Tekshiruvda (Karantin)",
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          .return-receipt-container,
          .return-receipt-container * {
            visibility: visible;
          }
          .return-receipt-container {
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
        {/* Top bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50 no-print">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-5 h-5 text-rose-600" />
            <h3 className="text-sm font-bold text-slate-800">
              {t("modal.returnReceipt")} ({paperWidth})
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex bg-slate-200 p-0.5 rounded-lg text-xs font-semibold">
              <button
                type="button"
                onClick={() => setPaperWidth("58mm")}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  paperWidth === "58mm" ? "bg-white text-rose-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                58 mm
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth("80mm")}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  paperWidth === "80mm" ? "bg-white text-rose-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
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

        {/* Paper receipt container */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100 flex flex-col items-center">
          <div
            className={`return-receipt-container bg-white shadow-md border border-slate-300 p-4 font-mono text-slate-900 leading-tight transition-all duration-150 ${
              paperWidth === "58mm" ? "w-[280px] text-[11px]" : "w-[380px] text-[12px]"
            }`}
          >
            {/* Header */}
            <div className="text-center pb-2">
              <h2 className="font-extrabold text-base tracking-tight uppercase">KIYIM POS STORE</h2>
              <p className="text-[10px] text-slate-600">Toshkent sh., Chilonzor tumani</p>
              <div className="my-2 p-1 border border-black text-center font-black text-xs uppercase bg-rose-50/40">
                *** MAHSULOT QAYTARISH HUJJATI ***
              </div>
            </div>

            <div className="border-t border-dashed border-slate-400 my-1.5" />

            {/* Meta */}
            <div className="text-[10px] space-y-0.5 py-1">
              <div className="flex justify-between font-bold">
                <span>Hujjat №:</span>
                <span>{returnRecord.returnNumber}</span>
              </div>
              <div className="flex justify-between">
                <span>Asl Chek №:</span>
                <span className="font-bold">{returnRecord.saleReceiptNumber}</span>
              </div>
              <div className="flex justify-between">
                <span>Kassa:</span>
                <span>{returnRecord.registerName}</span>
              </div>
              <div className="flex justify-between">
                <span>Kassir:</span>
                <span>{returnRecord.cashierName}</span>
              </div>
              <div className="flex justify-between">
                <span>Sana va vaqt:</span>
                <span>{formatDateTime(returnRecord.createdAt)}</span>
              </div>
            </div>

            <div className="border-t border-dashed border-slate-400 my-1.5" />

            {/* Items */}
            <div className="font-bold text-[10px] pb-1 border-b border-slate-300 flex justify-between">
              <span>Qaytarilgan mahsulot</span>
              <span>Summa</span>
            </div>

            <div className="divide-y divide-dashed divide-slate-200 py-1 space-y-1.5">
              {returnRecord.items.map((item, idx) => (
                <div key={idx} className="pt-1 text-[11px]">
                  <div className="font-semibold text-slate-900">{item.name}</div>
                  <div className="flex justify-between text-[10px] text-slate-600">
                    <span>
                      {item.size} / {item.color} | {item.returnQty} dona × {money(item.refundUnitAmount)}
                    </span>
                    <span className="font-bold text-slate-900">{money(item.refundTotalAmount)}</span>
                  </div>
                  <div className="text-[9px] text-rose-700 italic">
                    Holati: {conditionLabels[item.condition] || item.condition}
                  </div>
                  {item.reason && (
                    <div className="text-[9px] text-slate-500">
                      Sabab: {item.reason}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="border-t border-dashed border-slate-400 my-2" />

            {/* Totals */}
            <div className="space-y-1 text-[11px]">
              <div className="border-t-2 border-slate-900 pt-1.5 flex justify-between font-black text-sm text-rose-900">
                <span>QAYTARILGAN SUMMA:</span>
                <span>{money(returnRecord.totalRefundAmount)}</span>
              </div>
              <div className="flex justify-between text-[10px] text-slate-700 pt-1">
                <span>Pul qaytarish usuli:</span>
                <span className="font-bold uppercase">{returnRecord.refundMethod}</span>
              </div>
              {returnRecord.refundReference && (
                <div className="flex justify-between text-[9px] text-slate-600">
                  <span>Tranzaksiya / Slip №:</span>
                  <span className="font-mono">{returnRecord.refundReference}</span>
                </div>
              )}
            </div>

            <div className="border-t border-dashed border-slate-400 my-2" />
            <div className="text-center text-[9px] text-slate-600 space-y-0.5 pt-1">
              <p className="font-bold uppercase tracking-wider text-[8px] text-slate-500">
                Fiskal chek emas, qaytarish ichki hujjati
              </p>
              <p className="text-[8px] text-slate-400 pt-1">KIYIM POS (O‘zbekiston)</p>
            </div>
          </div>
        </div>

        {/* Modal actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex gap-2.5 no-print">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 transition cursor-pointer"
          >
            {t("common.close")}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-md flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>{t("common.print")} ({paperWidth})</span>
          </button>
        </div>
      </div>
    </div>
  );
}
