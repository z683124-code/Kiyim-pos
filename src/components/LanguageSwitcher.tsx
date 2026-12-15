"use client";

import React from "react";
import { useLanguage } from "@/lib/i18n/context";
import { Locale } from "@/lib/i18n/dictionaries";

interface LanguageSwitcherProps {
  variant?: "dark" | "light";
  compact?: boolean;
}

export default function LanguageSwitcher({
  variant = "dark",
  compact = false,
}: LanguageSwitcherProps) {
  const { locale, setLocale } = useLanguage();

  const containerCls =
    variant === "dark"
      ? "inline-flex items-center bg-slate-800/90 border border-slate-700/80 rounded-xl p-0.5"
      : "inline-flex items-center bg-slate-100 border border-slate-200 rounded-xl p-0.5";

  const getBtnCls = (target: Locale) => {
    const active = locale === target;
    if (variant === "dark") {
      return active
        ? "bg-blue-600 text-white shadow-sm"
        : "text-slate-300 hover:text-white";
    }
    return active
      ? "bg-white text-slate-900 shadow-sm"
      : "text-slate-600 hover:text-slate-900";
  };

  return (
    <div className={containerCls} role="group" aria-label="Language switcher">
      <button
        type="button"
        onClick={() => setLocale("uz")}
        data-testid="lang-btn-uz"
        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1 ${getBtnCls("uz")}`}
      >
        <span>🇺🇿</span>
        <span>{compact ? "UZ" : "O‘zbek tili"}</span>
      </button>
      <button
        type="button"
        onClick={() => setLocale("ru")}
        data-testid="lang-btn-ru"
        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1 ${getBtnCls("ru")}`}
      >
        <span>🇷🇺</span>
        <span>{compact ? "RU" : "Русский язык"}</span>
      </button>
    </div>
  );
}
