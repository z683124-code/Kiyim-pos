"use client";

import { createContext, useContext } from "react";
import { SafeUser } from "@/types";

export type AdminSection =
  | "kassa"
  | "ombor"
  | "staff"
  | "reports"
  | "audit"
  | "settings";

export type AdminTab =
  | "stats"
  | "kassa_analytics"
  | "kassa_reports"
  | "ombor_analytics"
  | "registers"
  | "cashiers"
  | "receivers"
  | "products"
  | "categories"
  | "discounts"
  | "inventory"
  | "intakes"
  | "returns"
  | "write_offs"
  | "ledger"
  | "shifts"
  | "analytics"
  | "sales"
  | "reports"
  | "staff"
  | "audit"
  | "settings";

export const KASSA_SUB_TABS: AdminTab[] = [
  "kassa_analytics",
  "registers",
  "cashiers",
  "sales",
  "discounts",
  "returns",
  "shifts",
  "kassa_reports",
];

export const OMBOR_SUB_TABS: AdminTab[] = [
  "ombor_analytics",
  "receivers",
  "products",
  "inventory",
  "categories",
  "intakes",
  "ledger",
  "write_offs",
];

export function getSectionForTab(tab: AdminTab): AdminSection {
  if (KASSA_SUB_TABS.includes(tab)) return "kassa";
  if (OMBOR_SUB_TABS.includes(tab)) return "ombor";
  if (tab === "staff") return "staff";
  if (tab === "reports" || tab === "stats" || tab === "analytics") return "reports";
  if (tab === "audit") return "audit";
  if (tab === "settings") return "settings";
  return "kassa";
}

export interface AdminContextType {
  user: SafeUser;
  refreshUserData: () => Promise<void>;
  currentTab: AdminTab;
  setCurrentTab: (tab: AdminTab) => void;
  currentSection: AdminSection;
  pendingCount: number;
  setPendingCount: (n: number) => void;
  lockAdminPanel: () => void;
  showTestData: boolean;
  setShowTestData: (v: boolean) => void;
}

export const AdminContext = createContext<AdminContextType | null>(null);

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error("useAdmin must be used within AdminLayout");
  return ctx;
}
