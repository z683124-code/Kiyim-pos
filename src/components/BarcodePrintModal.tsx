"use client";

import React, { useState } from "react";
import { X, Printer, Copy, Check, Tag } from "lucide-react";
import { Product } from "@/types";
import { money } from "@/lib/format";
import BarcodeRenderer from "./BarcodeRenderer";
import { useLanguage } from "@/lib/i18n/context";

interface BarcodePrintModalProps {
  product: Product;
  onClose: () => void;
}

export default function BarcodePrintModal({ product, onClose }: BarcodePrintModalProps) {
  const { t, locale } = useLanguage();
  const [printFormat, setPrintFormat] = useState<"58mm" | "a4">("58mm");
  const [copies, setCopies] = useState<number>(printFormat === "58mm" ? 1 : 12);
  const [copied, setCopied] = useState(false);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(product.barcode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      {/* Modal Dialog */}
      <div className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Printer className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">{t("barcode.title")}</h3>
              <p className="text-[11px] text-slate-500">{t("barcode.subtitle")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Print Settings */}
        <div className="py-3 border-b border-slate-200 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">{t("barcode.formatLabel")}</label>
              <select
                value={printFormat}
                onChange={(e) => {
                  const fmt = e.target.value as "58mm" | "a4";
                  setPrintFormat(fmt);
                  setCopies(fmt === "58mm" ? 1 : 12);
                }}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-bold bg-white"
              >
                <option value="58mm">58mm Termal Printer (Yagona yorliq)</option>
                <option value="a4">A4 Format (Stikerlar to‘plami)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">{t("barcode.copiesLabel")}</label>
              <input
                type="number"
                min="1"
                max={printFormat === "58mm" ? 50 : 40}
                value={copies}
                onChange={(e) => setCopies(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-bold"
              />
            </div>
          </div>

          <div className="flex items-center justify-between text-xs bg-slate-50 p-2 rounded-lg border border-slate-200">
            <span className="text-slate-600 font-mono text-[11px]">Shtrix-kod: <strong>{product.barcode}</strong></span>
            <button
              type="button"
              onClick={handleCopyCode}
              className="text-[11px] font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? t("barcode.copied") : t("barcode.copy")}
            </button>
          </div>
        </div>

        {/* Preview Area */}
        <div className="flex-1 overflow-y-auto py-4">
          <div className="text-[10px] font-bold uppercase text-slate-400 tracking-wider mb-2 text-center">
            {t("barcode.preview")}
          </div>

          {printFormat === "58mm" ? (
            /* 58mm Thermal Single Label */
            <div
              id="printable-barcode-area"
              className="mx-auto w-[200px] p-3 border-2 border-dashed border-slate-300 rounded-xl bg-white text-center text-slate-900 shadow-xs print:w-[54mm] print:border-none print:shadow-none print:p-1"
            >
              <div className="text-[11px] font-black tracking-tight uppercase truncate">
                {product.name}
              </div>
              <div className="text-[10px] text-slate-600 font-bold mt-0.5">
                O‘lcham: <span className="text-black">{product.size}</span> | Rang: <span className="text-black">{product.color}</span>
              </div>
              <div className="my-2 flex justify-center">
                <BarcodeRenderer value={product.barcode} height={45} width="95%" />
              </div>
              <div className="text-xs font-extrabold text-emerald-800">
                {money(product.price, locale)}
              </div>
              <div className="text-[9px] text-slate-400 font-mono mt-0.5">
                SKU: {product.sku}
              </div>
            </div>
          ) : (
            /* A4 Sheet Grid */
            <div
              id="printable-barcode-area"
              className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-2 bg-slate-100 rounded-xl border border-slate-200 print:grid-cols-3 print:gap-3 print:bg-white print:border-none"
            >
              {Array.from({ length: copies }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-white p-2 rounded-lg border border-slate-300 text-center text-slate-900 flex flex-col justify-between"
                >
                  <div className="text-[10px] font-black uppercase truncate">{product.name}</div>
                  <div className="text-[9px] text-slate-600 font-semibold">
                    {product.size} / {product.color}
                  </div>
                  <div className="my-1.5 flex justify-center">
                    <BarcodeRenderer value={product.barcode} height={35} width="100%" />
                  </div>
                  <div className="text-[11px] font-extrabold text-emerald-700">{money(product.price, locale)}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="pt-3 border-t border-slate-200 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {t("common.close")}
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Chop etish ({copies} ta)</span>
          </button>
        </div>
      </div>

      {/* Print Specific Stylesheet */}
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-barcode-area,
          #printable-barcode-area * {
            visibility: visible;
          }
          #printable-barcode-area {
            position: fixed;
            left: 0;
            top: 0;
            margin: 0;
            padding: 2mm;
            background: white !important;
          }
        }
      `}</style>
    </div>
  );
}
