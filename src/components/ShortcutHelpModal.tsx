"use client";

import { X, Keyboard, Command } from "lucide-react";
import { useLanguage } from "@/lib/i18n/context";

interface ShortcutHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ShortcutHelpModal({ isOpen, onClose }: ShortcutHelpModalProps) {
  const { t } = useLanguage();
  if (!isOpen) return null;

  const shortcuts = [
    {
      key: "F2",
      label: "Mahsulot qidiruvi",
      description: "Qidiruv maydoniga fokus beradi va kursorni joylaydi",
      category: "Asosiy",
    },
    {
      key: "F4",
      label: "To‘lov oynasi",
      description: "Savatda tovar bo‘lsa, darhol to‘lov oynasini ochadi",
      category: "Asosiy",
    },
    {
      key: "F8",
      label: "Savatni saqlash (Hold/Park)",
      description: "Amaldagi savatni vaqtincha saqlab, yangi mijozga xizmat ko‘rsatish",
      category: "Savat",
    },
    {
      key: "F9",
      label: "Saqlangan savatlar ro‘yxati",
      description: "Oldin saqlangan savatlarni ko‘rish va qayta tiklash oynasi",
      category: "Savat",
    },
    {
      key: "Delete",
      label: "Tovarni savatdan o‘chirish",
      description: "Savatda tanlangan yoki oxirgi qo‘shilgan mahsulotni olib tashlaydi",
      category: "Savat",
    },
    {
      key: "Escape",
      label: "Oynani yopish",
      description: "Har qanday ochiq modal yoki yordamchi oynani bekor qilib yopadi",
      category: "Navigatsiya",
    },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Keyboard className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold">{t("shortcut.title")}</h3>
              <p className="text-[11px] text-slate-400">{t("shortcut.subtitle")}</p>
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

        {/* Shortcuts list */}
        <div className="p-4 divide-y divide-slate-100 max-h-[70vh] overflow-y-auto space-y-1">
          {shortcuts.map((s) => (
            <div key={s.key} className="py-2.5 flex items-center justify-between gap-3">
              <div className="flex-1">
                <div className="text-xs font-bold text-slate-800">{s.label}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{s.description}</div>
              </div>
              <div className="shrink-0">
                <kbd className="px-2.5 py-1 bg-slate-100 border border-slate-300 rounded-lg text-xs font-bold font-mono text-slate-800 shadow-xs">
                  {s.key}
                </kbd>
              </div>
            </div>
          ))}
        </div>

        {/* Footer info */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 text-center text-xs text-slate-500 flex items-center justify-center gap-1.5">
          <Command className="w-3.5 h-3.5 text-slate-400" />
          <span>{t("shortcut.footer")}</span>
        </div>
      </div>
    </div>
  );
}
