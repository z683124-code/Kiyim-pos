import type { Locale } from "./i18n/dictionaries";

export const money = (
  n: number | undefined | null,
  locale: Locale = "uz"
): string => {
  const suffix = locale === "ru" ? " сум" : " so‘m";
  const intlLocale = locale === "ru" ? "ru-RU" : "uz-UZ";
  if (n === undefined || n === null || isNaN(n)) return `0${suffix}`;
  return new Intl.NumberFormat(intlLocale).format(Math.round(n)) + suffix;
};

export const formatDate = (
  d: string | undefined | null,
  locale: Locale = "uz"
): string => {
  if (!d) return "-";
  const intlLocale = locale === "ru" ? "ru-RU" : "uz-UZ";
  try {
    return new Date(d).toLocaleDateString(intlLocale, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return d;
  }
};

export const formatDateTime = (
  d: string | undefined | null,
  locale: Locale = "uz"
): string => {
  if (!d) return "-";
  const intlLocale = locale === "ru" ? "ru-RU" : "uz-UZ";
  try {
    return new Date(d).toLocaleString(intlLocale, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return d;
  }
};
