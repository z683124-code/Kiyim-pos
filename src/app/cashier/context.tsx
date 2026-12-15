"use client";

import { createContext, useContext } from "react";
import { SafeUser, CashShift } from "@/types";

export interface CashierContextType {
  user: SafeUser;
  refreshUserData: () => Promise<void>;
  currentTab: "pos" | "sales" | "returns" | "balance" | "reports" | "bonus_cards";
  setCurrentTab: (tab: "pos" | "sales" | "returns" | "balance" | "reports" | "bonus_cards") => void;
  activeShift: CashShift | null;
  loadingShift: boolean;
  refreshActiveShift: () => Promise<CashShift | null>;
  openShiftModalOpen: boolean;
  setOpenShiftModalOpen: (open: boolean) => void;
  closeShiftModalOpen: boolean;
  setCloseShiftModalOpen: (open: boolean) => void;
}

export const CashierContext = createContext<CashierContextType | null>(null);

export function useCashier() {
  const ctx = useContext(CashierContext);
  if (!ctx) throw new Error("useCashier must be used within CashierLayout");
  return ctx;
}
