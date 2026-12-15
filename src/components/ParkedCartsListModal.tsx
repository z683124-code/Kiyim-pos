"use client";

import { useState } from "react";
import {
  X,
  Layers,
  RotateCcw,
  Trash2,
  Clock,
  AlertTriangle,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { ParkedCart } from "@/types";
import { money, formatDateTime } from "@/lib/format";
import { useLanguage } from "@/lib/i18n/context";

interface ParkedCartsListModalProps {
  isOpen: boolean;
  onClose: () => void;
  parkedCarts: ParkedCart[];
  onRestore: (cart: ParkedCart) => Promise<void>;
  onDelete: (cartId: string) => Promise<void>;
  activeCartHasItems: boolean;
}

export default function ParkedCartsListModal({
  isOpen,
  onClose,
  parkedCarts,
  onRestore,
  onDelete,
  activeCartHasItems,
}: ParkedCartsListModalProps) {
  const { t, locale } = useLanguage();
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleRestoreClick = async (cart: ParkedCart) => {
    if (activeCartHasItems) {
      const confirmSwap = window.confirm(
        "Amaldagi savatda tovarlar mavjud!\n\nSaqlangan savatni tiklasangiz, amaldagi savatdagi tovarlar almashtiriladi. Davom ettirasizmi?\n(Maslahat: avval amaldagi savatni F8 orqali saqlab qo‘yishingiz mumkin)"
      );
      if (!confirmSwap) return;
    }

    try {
      setRestoringId(cart._id);
      await onRestore(cart);
      onClose();
    } catch (err) {
      console.error("Restore cart error", err);
    } finally {
      setRestoringId(null);
    }
  };

  const handleDeleteClick = async (cartId: string) => {
    try {
      setDeletingId(cartId);
      await onDelete(cartId);
      setConfirmDeleteId(null);
    } catch (err) {
      console.error("Delete parked cart error", err);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold">{t("parkList.title")}</h3>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  {t("admin.itemsCount", { count: parkedCarts.length })}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">{t("parkList.subtitle")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content / Carts List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {parkedCarts.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400">
              <ShoppingBag className="w-12 h-12 stroke-[1.5] text-slate-300 mb-2" />
              <p className="text-sm font-bold text-slate-600">{t("parkList.empty")}</p>
              <p className="text-xs text-slate-400 mt-1 text-center max-w-xs">
                Mijoz navbatdan chetlashganda klaviaturadan <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded text-[11px] font-mono text-slate-700">F8</kbd> tugmasini bosib savatni saqlab qo‘yishingiz mumkin.
              </p>
            </div>
          ) : (
            parkedCarts.map((cart) => {
              const totalItems = cart.items.reduce((s, i) => s + i.qty, 0);
              const isDeleting = deletingId === cart._id;
              const isRestoring = restoringId === cart._id;
              const isConfirming = confirmDeleteId === cart._id;

              return (
                <div
                  key={cart._id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-emerald-300 hover:shadow-sm transition flex flex-col gap-2.5"
                >
                  {/* Top info */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-800">{cart.name}</span>
                        <span className="text-[11px] text-slate-500 font-medium">
                          ({totalItems} dona tovar)
                        </span>
                      </div>
                      {cart.note && (
                        <p className="text-xs text-slate-600 mt-0.5 italic bg-amber-50 text-amber-800 px-2 py-0.5 rounded border border-amber-200 inline-block">
                          Izoh: {cart.note}
                        </p>
                      )}
                      <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-1">
                        <Clock className="w-3 h-3" />
                        <span>{formatDateTime(cart.createdAt)}</span>
                        <span>•</span>
                        <span>Kassa: {cart.registerName || cart.registerId}</span>
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-sm font-extrabold text-emerald-700">
                        {money(cart.subtotal)}
                      </div>
                      {cart.discountMode !== "none" && (
                        <span className="text-[10px] text-emerald-600 font-bold bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                          Chegirmali
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Items snapshot previews */}
                  <div className="bg-slate-50 rounded-lg p-2 flex flex-wrap gap-1.5 text-[11px] text-slate-700">
                    {cart.items.map((it, idx) => (
                      <span
                        key={idx}
                        className="bg-white px-2 py-0.5 rounded border border-slate-200 flex items-center gap-1 shadow-2xs"
                      >
                        <span className="font-semibold text-slate-800">{it.name}</span>
                        <span className="text-slate-500">
                          ({it.size}/{it.color})
                        </span>
                        <span className="font-extrabold text-emerald-700">×{it.qty}</span>
                      </span>
                    ))}
                  </div>

                  {/* Actions */}
                  <div className="pt-1 flex items-center justify-between border-t border-slate-100">
                    {isConfirming ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-red-600 font-bold flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" /> O‘chirilsinmi?
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteClick(cart._id)}
                          disabled={isDeleting}
                          className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg cursor-pointer transition"
                        >
                          Ha, o‘chirish
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold rounded-lg cursor-pointer transition"
                        >
                          Yo‘q
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(cart._id)}
                        className="text-xs text-slate-400 hover:text-red-600 flex items-center gap-1 p-1 rounded transition cursor-pointer"
                        title="Savatni bekor qilish / o‘chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Bekor qilish</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleRestoreClick(cart)}
                      disabled={isRestoring || isDeleting}
                      className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm shadow-emerald-600/20 transition cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{isRestoring ? "Tiklanmoqda..." : "Savatni Tiklash"}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <span>Savat tiklanganda tovarlar ombor qoldig‘i bilan solishtiriladi</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 bg-white border border-slate-300 rounded-lg font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Yopish (Esc)
          </button>
        </div>
      </div>
    </div>
  );
}
