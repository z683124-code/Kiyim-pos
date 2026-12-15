"use client";

import { useState, useEffect, useRef } from "react";
import { X, PauseCircle, ShoppingBag, Check } from "lucide-react";
import { money } from "@/lib/format";
import { useLanguage } from "@/lib/i18n/context";

interface ParkCartModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (name: string, note: string) => Promise<void>;
  itemsCount: number;
  subtotal: number;
}

export default function ParkCartModal({
  isOpen,
  onClose,
  onConfirm,
  itemsCount,
  subtotal,
}: ParkCartModalProps) {
  const { t, locale } = useLanguage();
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setName("");
      setNote("");
      setSaving(false);
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (saving) return;

    try {
      setSaving(true);
      await onConfirm(name.trim(), note.trim());
      onClose();
    } catch (err) {
      console.error("Park cart error", err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-4 bg-emerald-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
              <PauseCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">{t("park.title")}</h3>
              <p className="text-[11px] text-emerald-200">{t("park.subtitle")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-emerald-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Savat haqida qisqacha ma'lumot */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-slate-700">
              <ShoppingBag className="w-4 h-4 text-emerald-600" />
              <span>{t("park.itemsCount")}</span>
              <strong className="text-slate-900">{itemsCount} {t("common.pcs")}</strong>
            </div>
            <div className="text-right">
              <span className="text-slate-500 block text-[10px]">{t("park.totalSum")}</span>
              <strong className="text-emerald-700 font-extrabold">{money(subtotal, locale)}</strong>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {t("park.customerName")}
            </label>
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("park.customerPlaceholder")}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {t("park.noteLabel")}
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("park.notePlaceholder")}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 shadow-xs"
            />
          </div>

          {/* Action buttons */}
          <div className="pt-2 flex gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs transition cursor-pointer"
            >
              Bekor qilish (Esc)
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition flex items-center justify-center gap-1.5 shadow-md shadow-emerald-600/20 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? "Saqlanmoqda..." : "Saqlash (Enter)"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
