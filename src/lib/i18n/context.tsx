"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { dictionaries, Locale, TranslationKey, uzDictionary } from "./dictionaries";

export const LOCALE_STORAGE_KEY = "kiyim_pos_locale";

export type TranslationParams = Record<string, string | number>;

export interface LanguageContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  t: (
    key: TranslationKey | string,
    paramsOrFallback?: TranslationParams | string,
    fallbackUz?: string
  ) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function resolveTranslation(
  locale: Locale,
  key: string,
  paramsOrFallback?: TranslationParams | string,
  fallbackUz?: string
): string {
  const params =
    paramsOrFallback && typeof paramsOrFallback === "object" ? paramsOrFallback : undefined;
  const fallback =
    typeof paramsOrFallback === "string" ? paramsOrFallback : fallbackUz;

  let template: string | undefined;

  const activeDict = dictionaries[locale];
  if (activeDict && Object.prototype.hasOwnProperty.call(activeDict, key)) {
    const val = activeDict[key];
    if (typeof val === "string" && val.length > 0) {
      template = val;
    }
  }

  // Safe fallback to Uzbek dictionary
  if (!template) {
    const uzVal = (uzDictionary as Record<string, string>)[key];
    if (typeof uzVal === "string" && uzVal.length > 0) {
      template = uzVal;
    }
  }

  // Never show raw technical key if fallback is provided
  let result = template || fallback || key;

  if (params) {
    for (const [pKey, pVal] of Object.entries(params)) {
      result = result.replaceAll(`{${pKey}}`, String(pVal));
    }
  }

  return result;
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("uz");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved === "uz" || saved === "ru") {
        setLocaleState(saved);
        document.documentElement.lang = saved;
      } else {
        document.documentElement.lang = "uz";
      }
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
      document.documentElement.lang = next;
    } catch {
      // Ignore storage errors
    }
  }, []);

  const t = useCallback(
    (
      key: TranslationKey | string,
      paramsOrFallback?: TranslationParams | string,
      fallbackUz?: string
    ) => resolveTranslation(locale, key, paramsOrFallback, fallbackUz),
    [locale]
  );

  return (
    <LanguageContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      locale: "uz",
      setLocale: () => {},
      t: (key, paramsOrFallback, fallbackUz) =>
        resolveTranslation("uz", key, paramsOrFallback, fallbackUz),
    };
  }
  return ctx;
}
