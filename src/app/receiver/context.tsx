"use client";

import { createContext, useContext } from "react";
import { SafeUser } from "@/types";

export interface ReceiverContextType {
  user: SafeUser;
  refreshUserData: () => Promise<void>;
  currentTab: "receive" | "stock" | "history";
  setCurrentTab: (tab: "receive" | "stock" | "history") => void;
}

export const ReceiverContext = createContext<ReceiverContextType | null>(null);

export function useReceiver() {
  const ctx = useContext(ReceiverContext);
  if (!ctx) throw new Error("useReceiver must be used within ReceiverLayout");
  return ctx;
}
