"use client";

import React, { useMemo } from "react";
import { encodeCode128B } from "@/lib/barcode";

interface BarcodeRendererProps {
  value: string;
  width?: number | string;
  height?: number;
  showText?: boolean;
  className?: string;
}

export default function BarcodeRenderer({
  value,
  width = "100%",
  height = 50,
  showText = true,
  className = "",
}: BarcodeRendererProps) {
  const cleanValue = (value || "").trim();

  const { binary, totalModules } = useMemo(() => {
    if (!cleanValue) return { binary: "", totalModules: 100 };
    const bin = encodeCode128B(cleanValue);
    return { binary: bin, totalModules: bin.length + 20 }; // +20 for quiet zones
  }, [cleanValue]);

  const pathD = useMemo(() => {
    if (!binary) return "";
    const quietZone = 10;
    let d = "";
    let inBar = false;
    let barStart = 0;

    for (let i = 0; i < binary.length; i++) {
      if (binary[i] === "1" && !inBar) {
        inBar = true;
        barStart = i + quietZone;
      } else if (binary[i] === "0" && inBar) {
        inBar = false;
        const barWidth = i + quietZone - barStart;
        d += `M${barStart},0 h${barWidth} v${height} h-${barWidth} Z `;
      }
    }
    if (inBar) {
      const barWidth = binary.length + quietZone - barStart;
      d += `M${barStart},0 h${barWidth} v${height} h-${barWidth} Z `;
    }
    return d;
  }, [binary, height]);

  if (!cleanValue) {
    return <div className="text-xs text-slate-400 font-mono">Shtrix-kod yo‘q</div>;
  }

  return (
    <div className={`flex flex-col items-center justify-center ${className}`}>
      <svg
        viewBox={`0 0 ${totalModules} ${height}`}
        preserveAspectRatio="none"
        style={{ width, height: `${height}px`, display: "block" }}
        className="overflow-visible"
      >
        <rect width={totalModules} height={height} fill="#ffffff" />
        <path d={pathD} fill="#000000" />
      </svg>
      {showText && (
        <span className="font-mono text-[11px] font-bold text-slate-800 tracking-wider mt-1 select-all">
          {cleanValue}
        </span>
      )}
    </div>
  );
}
