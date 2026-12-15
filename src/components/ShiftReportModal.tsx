"use client";

import React, { useState } from "react";
import { CashShift, XReport, ZReport } from "@/types";
import { Printer, X, Eye, FileText, CheckCircle2, AlertTriangle, Clock } from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";
import { money as formatMoney, formatDateTime as fmtDateTime } from "@/lib/format";

interface ShiftReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: (XReport | ZReport | CashShift) | null;
  reportType: "X" | "Z";
}

export default function ShiftReportModal({
  isOpen,
  onClose,
  report,
  reportType,
}: ShiftReportModalProps) {
  const { t, locale } = useLanguage();
  const [paperWidth, setPaperWidth] = useState<"58mm" | "80mm">("80mm");
  const [showRawEscPos, setShowRawEscPos] = useState(false);

  if (!isOpen || !report) return null;

  const money = (val?: number) => formatMoney(val || 0, locale);
  const formatDateTime = (iso?: string) => (iso ? fmtDateTime(iso, locale) : "—");

  const isZ = reportType === "Z" || (report as any).reportType === "Z_REPORT" || (report as any).status === "closed";
  const title = isZ ? t("shiftReport.zTitle") : t("shiftReport.xTitle");

  const initialCash = (report as any).initialCash || 0;
  const totalSalesCount = (report as any).totalSalesCount || 0;
  const totalSalesAmount = (report as any).totalSalesAmount || (report as any).grossSalesAmount || 0;
  const cashSalesAmount = (report as any).cashSalesAmount || (report as any).byPaymentMethod?.cash || 0;
  const cardSalesAmount = (report as any).cardSalesAmount || (report as any).byPaymentMethod?.card || 0;
  const clickSalesAmount = (report as any).clickSalesAmount || (report as any).byPaymentMethod?.click || 0;
  const paymeSalesAmount = (report as any).paymeSalesAmount || (report as any).byPaymentMethod?.payme || 0;
  const splitSalesAmount = (report as any).splitSalesAmount || (report as any).byPaymentMethod?.split || 0;

  const totalReturnsCount = (report as any).totalReturnsCount || 0;
  const totalReturnsAmount = (report as any).totalReturnsAmount || 0;
  const cashReturnsAmount = (report as any).cashReturnsAmount || (report as any).returnsByPaymentMethod?.cash || 0;

  const totalDiscountsAmount = (report as any).totalDiscountsAmount || 0;
  const netRevenue = (report as any).netRevenue || 0;
  const cashIn = (report as any).cashIn || 0;
  const cashOut = (report as any).cashOut || 0;
  const cashOperations: any[] = (report as any).cashOperations || [];
  const expectedCash = (report as any).expectedCash || (report as any).currentExpectedCash || 0;
  const actualCash = (report as any).actualCash;
  const difference = (report as any).difference;
  const differenceNote = (report as any).differenceNote;
  const zReportNumber = (report as any).zReportNumber || (report as any).shiftNumber;
  const closedAt = (report as any).closedAt;

  // ESC/POS Command preview
  const generateEscPosPreview = () => {
    const widthCols = paperWidth === "58mm" ? 32 : 48;
    const divider = "-".repeat(widthCols);
    const doubleDivider = "=".repeat(widthCols);

    let output = "";
    output += "[INIT: ESC @]\n";
    output += "[ALIGN_CENTER: ESC a 1]\n";
    output += "[DOUBLE_HEIGHT: GS ! 0x11] KIYIM POS STORE [NORMAL]\n";
    output += `Toshkent sh., Chilonzor\n`;
    output += doubleDivider + "\n";
    output += `*** ${title} ***\n`;
    if (isZ && zReportNumber) {
      output += `HISOBOT №: ${zReportNumber}\n`;
    }
    output += `Smena №: ${report.shiftNumber}\n`;
    output += `Kassa: ${report.registerName}\n`;
    output += `Kassir: ${report.cashierName}\n`;
    output += `Ochilgan: ${formatDateTime(report.openedAt)}\n`;
    if (isZ && closedAt) {
      output += `Yopilgan: ${formatDateTime(closedAt)}\n`;
    }
    output += `Chop etilgan: ${formatDateTime(new Date().toISOString())}\n`;
    output += divider + "\n";
    output += `[ALIGN_LEFT: ESC a 0]\n`;
    output += `Boshlang'ich naqd: ${money(initialCash)}\n`;
    output += divider + "\n";
    output += `SOTUVLAR JAMI:    ${totalSalesCount} ta\n`;
    output += `SOTUV SUMMASI:    ${money(totalSalesAmount)}\n`;
    output += `  - Naqd:         ${money(cashSalesAmount)}\n`;
    output += `  - Plastik:      ${money(cardSalesAmount)}\n`;
    output += `  - Click:        ${money(clickSalesAmount)}\n`;
    output += `  - Payme:        ${money(paymeSalesAmount)}\n`;
    if (splitSalesAmount > 0) {
      output += `  - Aralash (Split): ${money(splitSalesAmount)}\n`;
    }
    output += divider + "\n";
    output += `QAYTARISHLAR:     ${totalReturnsCount} ta (-${money(totalReturnsAmount)})\n`;
    if (cashIn > 0) {
      output += `NAQD KIRITILDI (Cash In):   +${money(cashIn)}\n`;
    }
    if (cashOut > 0) {
      output += `NAQD CHIQARILDI (Cash Out): -${money(cashOut)}\n`;
    }
    output += `CHEGIRMALAR JAMI: ${money(totalDiscountsAmount)}\n`;
    output += doubleDivider + "\n";
    output += `SOF TUSHUM:       ${money(netRevenue)}\n`;
    output += doubleDivider + "\n";
    output += `KASSADA KUTILGAN NAQD: ${money(expectedCash)}\n`;
    if (isZ && actualCash !== undefined) {
      output += `KASSIR SANAGAN NAQD:   ${money(actualCash)}\n`;
      output += `FARQ (KAMOMAD/ORTIQCHA): ${money(difference)}\n`;
      if (differenceNote) {
        output += `Farq sababi: ${differenceNote}\n`;
      }
    }
    output += divider + "\n";
    output += `[ALIGN_CENTER: ESC a 1]\n`;
    output += `Rahmat! Tizim: KIYIM POS v2.0\n`;
    output += "[FEED_AND_CUT: GS V 66 0]\n";
    return output;
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
        {/* Header - Controls (Hidden during print) */}
        <div className="p-4 bg-slate-900 text-white flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-black uppercase tracking-wider ${
                isZ ? "bg-amber-500 text-slate-950" : "bg-emerald-500 text-white"
              }`}
            >
              {isZ ? "Z-Report" : "X-Report"}
            </span>
            <span className="text-xs text-slate-300 font-bold">{report.shiftNumber}</span>
          </div>

          <div className="flex items-center gap-2">
            {/* 58mm / 80mm toggle */}
            <div className="bg-slate-800 rounded-lg p-0.5 flex text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setPaperWidth("58mm")}
                className={`px-2 py-1 rounded transition ${
                  paperWidth === "58mm" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                58mm
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth("80mm")}
                className={`px-2 py-1 rounded transition ${
                  paperWidth === "80mm" ? "bg-emerald-600 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                80mm
              </button>
            </div>

            {/* Raw ESC/POS Toggle */}
            <button
              type="button"
              onClick={() => setShowRawEscPos(!showRawEscPos)}
              title="ESC/POS buyruqlarini ko'rish"
              className={`p-1.5 rounded-lg border transition ${
                showRawEscPos
                  ? "bg-amber-500/20 border-amber-500 text-amber-300"
                  : "bg-slate-800 border-slate-700 text-slate-400 hover:text-white"
              }`}
            >
              <FileText className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 bg-slate-100 max-h-[75vh] overflow-y-auto">
          {showRawEscPos ? (
            /* ESC/POS RAW COMMAND PREVIEW */
            <div className="bg-slate-950 text-emerald-400 p-4 rounded-xl font-mono text-xs overflow-x-auto border border-slate-800">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800 text-slate-400 text-[10px]">
                <span>ESC/POS Protocol Stream ({paperWidth})</span>
                <span className="text-emerald-500 font-bold">RAW BUFFER</span>
              </div>
              <pre className="whitespace-pre leading-relaxed">{generateEscPosPreview()}</pre>
            </div>
          ) : (
            /* THERMAL RECEIPT VISUAL PREVIEW */
            <div
              className={`mx-auto bg-white p-5 shadow-md border border-slate-300 font-mono text-slate-900 transition-all ${
                paperWidth === "58mm" ? "max-w-[270px] text-[11px]" : "max-w-[370px] text-xs"
              }`}
            >
              {(report as any).isTest && (
                <div className="mb-3 px-2 py-1 text-center bg-amber-100 border border-amber-300 text-amber-800 rounded text-[10px] font-black uppercase tracking-wider">
                  ⚠️ TEST SMENASI / SINOV HUJJATI (IS_TEST)
                </div>
              )}
              {/* Receipt Header */}
              <div className="text-center space-y-1 pb-3 border-b-2 border-dashed border-slate-400">
                <div className="text-base font-black tracking-wider uppercase">KIYIM POS STORE</div>
                <div className="text-[10px] text-slate-500">Toshkent sh., Chilonzor tumani</div>
                <div className="text-[10px] text-slate-500">Tel: +998 (71) 200-00-00</div>

                <div
                  className={`mt-2 py-1 px-2 font-black rounded text-[11px] uppercase ${
                    isZ ? "bg-amber-100 text-amber-900 border border-amber-300" : "bg-emerald-100 text-emerald-900 border border-emerald-300"
                  }`}
                >
                  *** {title} ***
                </div>
                {isZ && zReportNumber && (
                  <div className="font-bold text-[11px] text-slate-800">
                    Z-HISOBOT №: <span className="underline">{zReportNumber}</span>
                  </div>
                )}
              </div>

              {/* Meta Info */}
              <div className="py-2.5 space-y-1 text-[11px] border-b border-dashed border-slate-300">
                <div className="flex justify-between">
                  <span className="text-slate-500">Smena:</span>
                  <span className="font-bold">{report.shiftNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Kassa:</span>
                  <span className="font-semibold">{report.registerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Kassir:</span>
                  <span className="font-semibold">{report.cashierName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Ochilgan vaqti:</span>
                  <span>{formatDateTime(report.openedAt)}</span>
                </div>
                {isZ && closedAt && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Yopilgan vaqti:</span>
                    <span>{formatDateTime(closedAt)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Chop etildi:</span>
                  <span>{formatDateTime(new Date().toISOString())}</span>
                </div>
              </div>

              {/* Initial Cash */}
              <div className="py-2 border-b border-dashed border-slate-300">
                <div className="flex justify-between font-bold">
                  <span>Boshlang‘ich naqd pul:</span>
                  <span>{money(initialCash)}</span>
                </div>
              </div>

              {/* Sales Breakdown */}
              <div className="py-2 space-y-1 border-b border-dashed border-slate-300">
                <div className="flex justify-between font-bold text-slate-900">
                  <span>Sotuvlar soni:</span>
                  <span>{totalSalesCount} ta</span>
                </div>
                <div className="flex justify-between font-black text-slate-900">
                  <span>SOTUV JAMI:</span>
                  <span>{money(totalSalesAmount)}</span>
                </div>
                <div className="pl-2 space-y-0.5 text-slate-600 text-[10px]">
                  <div className="flex justify-between">
                    <span>- Naqd pul:</span>
                    <span className="font-semibold">{money(cashSalesAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>- Plastik karta:</span>
                    <span className="font-semibold">{money(cardSalesAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>- Click to‘lov:</span>
                    <span className="font-semibold">{money(clickSalesAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>- Payme to‘lov:</span>
                    <span className="font-semibold">{money(paymeSalesAmount)}</span>
                  </div>
                  {splitSalesAmount > 0 && (
                    <div className="flex justify-between">
                      <span>- Aralash (Split):</span>
                      <span className="font-semibold">{money(splitSalesAmount)}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Returns & Discounts */}
              <div className="py-2 space-y-1 border-b border-dashed border-slate-300">
                <div className="flex justify-between text-rose-700 font-semibold">
                  <span>Qaytarishlar ({totalReturnsCount} ta):</span>
                  <span>- {money(totalReturnsAmount)}</span>
                </div>
                {totalDiscountsAmount > 0 && (
                  <div className="flex justify-between text-indigo-700 font-semibold">
                    <span>Berilgan chegirmalar:</span>
                    <span>{money(totalDiscountsAmount)}</span>
                  </div>
                )}
              </div>

              {/* Net Revenue */}
              <div className="py-2.5 border-b-2 border-slate-800">
                <div className="flex justify-between items-center text-sm font-black">
                  <span>SOF TUSHUM:</span>
                  <span className="text-emerald-700">{money(netRevenue)}</span>
                </div>
              </div>

              {/* Drawer Cash Reconciliation */}
              <div className="py-2.5 space-y-1.5 border-b-2 border-dashed border-slate-400">
                <div className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">
                  Kassa g‘aladoni balansi:
                </div>
                <div className="space-y-0.5 text-[10px] text-slate-600">
                  <div className="flex justify-between">
                    <span>Boshlang‘ich naqd:</span>
                    <span className="font-semibold">{money(initialCash)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>+ Naqd savdo:</span>
                    <span className="font-semibold">+{money(cashSalesAmount)}</span>
                  </div>
                  {cashReturnsAmount > 0 && (
                    <div className="flex justify-between text-rose-700">
                      <span>- Naqd qaytarish:</span>
                      <span className="font-semibold">-{money(cashReturnsAmount)}</span>
                    </div>
                  )}
                  {cashIn > 0 && (
                    <div className="flex justify-between text-blue-700">
                      <span>+ Naqd kiritildi (Cash In):</span>
                      <span className="font-semibold">+{money(cashIn)}</span>
                    </div>
                  )}
                  {cashOut > 0 && (
                    <div className="flex justify-between text-amber-700">
                      <span>- Naqd chiqarildi (Cash Out):</span>
                      <span className="font-semibold">-{money(cashOut)}</span>
                    </div>
                  )}
                </div>
                <div className="flex justify-between font-bold pt-1 border-t border-slate-200">
                  <span>Kutilayotgan naqd:</span>
                  <span className="text-slate-900">{money(expectedCash)}</span>
                </div>

                {isZ && actualCash !== undefined && (
                  <>
                    <div className="flex justify-between font-bold text-slate-900">
                      <span>Haqiqiy sanalgan naqd:</span>
                      <span>{money(actualCash)}</span>
                    </div>

                    <div
                      className={`flex justify-between font-black p-1.5 rounded ${
                        (difference || 0) === 0
                          ? "bg-emerald-50 text-emerald-800"
                          : (difference || 0) < 0
                          ? "bg-rose-50 text-rose-700"
                          : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      <span>
                        Farq{" "}
                        {(difference || 0) === 0
                          ? "(Aniq)"
                          : (difference || 0) < 0
                          ? "(Kamomad)"
                          : "(Ortiqcha)"}
                        :
                      </span>
                      <span>
                        {(difference || 0) > 0 ? "+" : ""}
                        {money(difference || 0)}
                      </span>
                    </div>

                    {differenceNote && (
                      <div className="text-[10px] text-slate-600 bg-slate-50 p-2 rounded border border-slate-200">
                        <strong className="block text-slate-700">Farq sababi:</strong>
                        {differenceNote}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Cash Operations History */}
              {cashOperations.length > 0 && (
                <div className="py-2 space-y-1.5 border-b border-dashed border-slate-300">
                  <div className="text-[10px] uppercase font-bold text-slate-600 tracking-wider">
                    Naqd pul amallari tarixi ({cashOperations.length} ta):
                  </div>
                  <div className="space-y-1">
                    {cashOperations.map((op: any, i: number) => (
                      <div key={op.id || i} className="text-[10px] flex items-center justify-between p-1.5 rounded bg-slate-50 border border-slate-200">
                        <div>
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase mr-1.5 ${
                            op.type === "CASH_IN" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                          }`}>
                            {op.type === "CASH_IN" ? "+ Cash In" : "- Cash Out"}
                          </span>
                          <span className="text-slate-600">{op.reason}</span>
                        </div>
                        <div className="font-bold text-slate-900 text-right">
                          {op.type === "CASH_IN" ? "+" : "-"}{money(op.amount)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Receipt Footer */}
              <div className="text-center pt-3 space-y-1 text-[10px] text-slate-500">
                <div>*** FISKAL XOTIRA NAZORATI ***</div>
                <div>Kiyim POS v2.0 tizimi orqali shakllantirildi</div>
                <div className="font-bold text-slate-700">Do‘koningiz ravnaqini tilaymiz!</div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 bg-white border-t border-slate-200 flex items-center justify-between print:hidden">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Fiskal parametrlar to‘liq hisoblangan</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              Yopish
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-md transition cursor-pointer"
            >
              <Printer className="w-4 h-4 text-emerald-400" />
              Chop etish
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
