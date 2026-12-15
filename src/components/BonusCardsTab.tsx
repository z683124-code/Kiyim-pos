"use client";

import { useEffect, useState, useCallback } from "react";
import {
  CreditCard,
  PlusCircle,
  Search,
  Gift,
  History,
  Receipt,
  UserCheck,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  X,
} from "lucide-react";
import { BonusCard, BonusTransaction, Sale } from "@/types";
import { fetchWithAuth } from "@/lib/api-client";
import { money as formatMoney, formatDateTime } from "@/lib/format";
import { useLanguage } from "@/lib/i18n/context";

function formatCard16(cardNumber: string): string {
  const clean = String(cardNumber || "").replace(/\D/g, "");
  return clean.replace(/(\d{4})(?=\d)/g, "$1 ");
}

export default function BonusCardsTab() {
  const { locale } = useLanguage();
  const money = (v: number | undefined | null) => formatMoney(v, locale);

  const [cards, setCards] = useState<BonusCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Search
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);

  // Create form
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [creating, setCreating] = useState(false);

  // Selected card details
  const [selectedCard, setSelectedCard] = useState<BonusCard | null>(null);
  const [cardSales, setCardSales] = useState<Sale[]>([]);
  const [cardTxs, setCardTxs] = useState<BonusTransaction[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const loadCards = useCallback(async (query = "") => {
    try {
      setLoading(true);
      setError("");
      const trimmed = query.trim();
      const digitsOnly = trimmed.replace(/\D/g, "");
      let url = "/api/bonus-cards";
      if (digitsOnly.length === 16 && /^[0-9\s-]+$/.test(trimmed)) {
        url = `/api/bonus-cards?card=${digitsOnly}`;
      } else if (trimmed) {
        url = `/api/bonus-cards?q=${encodeURIComponent(trimmed)}`;
      }

      const res = await fetchWithAuth(url, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "Kartalarni yuklashda xatolik");
        if (res.status === 404) setCards([]);
        return;
      }

      if (data.card) {
        setCards([data.card]);
      } else {
        setCards(Array.isArray(data.cards) ? data.cards : []);
      }
    } catch (err: any) {
      setError(err.message || "Server bilan aloqa xatosi");
    } finally {
      setLoading(false);
      setSearching(false);
    }
  }, []);

  useEffect(() => {
    loadCards();
  }, [loadCards]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setSearching(true);
    setSuccessMsg("");
    await loadCards(searchQuery);
  }

  async function handleCreateCard(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    setError("");
    setSuccessMsg("");
    setCreating(true);
    try {
      const res = await fetchWithAuth("/api/bonus-cards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: customerName.trim(),
          phone: phone.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "Karta yaratishda xatolik");
        return;
      }

      setSuccessMsg(
        `Yangi bonus karta yaratildi: ${formatCard16(data.card.cardNumber)} (${data.card.customerName})`
      );
      setCustomerName("");
      setPhone("");
      await loadCards(searchQuery);
      await openCardDetail(data.card._id);
    } catch (err: any) {
      setError(err.message || "Server bilan aloqa xatosi");
    } finally {
      setCreating(false);
    }
  }

  async function openCardDetail(cardId: string) {
    setLoadingDetail(true);
    setError("");
    try {
      const res = await fetchWithAuth(`/api/bonus-cards/${cardId}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "Karta tafsilotlarini yuklashda xatolik");
        return;
      }
      setSelectedCard(data.card);
      setCardSales(Array.isArray(data.sales) ? data.sales : []);
      setCardTxs(Array.isArray(data.transactions) ? data.transactions : []);
    } catch (err: any) {
      setError(err.message || "Server bilan aloqa xatosi");
    } finally {
      setLoadingDetail(false);
    }
  }

  return (
    <div className="flex-1 flex flex-col gap-4 p-4 bg-slate-100 overflow-y-auto">
      {/* Top Alerts */}
      {error && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError("")} className="text-rose-500 hover:text-rose-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {successMsg}
          </span>
          <button type="button" onClick={() => setSuccessMsg("")} className="text-emerald-600 hover:text-emerald-800 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Create Card + Cards List */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          {/* Create Form */}
          <form
            onSubmit={handleCreateCard}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3">
              <PlusCircle className="w-4 h-4 text-emerald-600" />
              Yangi mijoz uchun 16 xonali bonus karta yaratish
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                minLength={2}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Mijoz ism-familiyasi *"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
              />
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Telefon (+998901234567)"
                className="rounded-xl border border-slate-300 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={creating || customerName.trim().length < 2}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer transition flex items-center justify-center gap-1.5"
              >
                <CreditCard className="w-4 h-4" />
                {creating ? "Yaratilmoqda..." : "Karta yaratish"}
              </button>
            </div>
          </form>

          {/* Search & List */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex-1 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-amber-600" />
                Barcha bonus kartalar ({cards.length})
              </h2>
              <form onSubmit={handleSearch} className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="16 xonali karta, ism yoki telefon..."
                    className="w-60 rounded-xl border border-slate-300 py-1.5 pl-8 pr-3 text-xs focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching}
                  className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
                >
                  {searching ? "..." : "Qidirish"}
                </button>
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      loadCards("");
                    }}
                    className="rounded-xl border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Tozalash
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => loadCards(searchQuery)}
                  className="rounded-xl border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-50 cursor-pointer"
                  title="Yangilash"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                </button>
              </form>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs text-slate-400">Kartalar yuklanmoqda...</div>
            ) : cards.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">Bonus kartalar topilmadi</div>
            ) : (
              <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                {cards.map((c) => {
                  const isSelected = selectedCard?._id === c._id;
                  return (
                    <button
                      key={c._id}
                      type="button"
                      onClick={() => openCardDetail(c._id)}
                      className={`w-full text-left rounded-xl border p-3 transition cursor-pointer flex flex-wrap items-center justify-between gap-2 ${
                        isSelected
                          ? "border-emerald-500 bg-emerald-50/70 shadow-xs"
                          : "border-slate-200 bg-white hover:border-amber-300 hover:bg-amber-50/30"
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">{c.customerName}</span>
                          {c.phone && <span className="text-xs text-slate-500">{c.phone}</span>}
                        </div>
                        <div className="font-mono text-xs font-semibold text-amber-700 mt-0.5">
                          {formatCard16(c.cardNumber)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-xs font-extrabold text-emerald-700">
                          Balans: {money(c.bonusBalance)}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                          11-bepul: <span className="text-amber-700 font-bold">{c.stampCount} / 10</span> • {c.totalPurchases} xarid
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Selected Card Details, Sales & Bonus History */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col">
          {loadingDetail ? (
            <div className="py-16 text-center text-xs text-slate-400">Ma'lumotlar yuklanmoqda...</div>
          ) : !selectedCard ? (
            <div className="py-16 text-center text-xs text-slate-400">
              <UserCheck className="w-8 h-8 mx-auto mb-2 text-slate-300" />
              Balans, xaridlar va bonus tarixini ko‘rish uchun chapdan kartani tanlang.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Card Header */}
              <div className="rounded-xl bg-gradient-to-br from-slate-900 to-emerald-950 p-4 text-white">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-wider text-emerald-300 font-semibold">
                    KIYIM POS BONUS KARTA
                  </span>
                  <Gift className="w-5 h-5 text-amber-400" />
                </div>
                <div className="mt-2 font-mono text-lg font-extrabold tracking-widest text-amber-300">
                  {formatCard16(selectedCard.cardNumber)}
                </div>
                <div className="mt-3 flex items-end justify-between">
                  <div>
                    <div className="text-sm font-bold">{selectedCard.customerName}</div>
                    <div className="text-xs text-slate-300">{selectedCard.phone || "Telefon kiritilmagan"}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-emerald-300">Bonus balansi</div>
                    <div className="text-base font-extrabold text-white">{money(selectedCard.bonusBalance)}</div>
                  </div>
                </div>
                <div className="mt-3 pt-2.5 border-t border-white/15 flex items-center justify-between text-xs">
                  <span>
                    11-bepul aksiyasi:{" "}
                    <strong className="text-amber-300">
                      {selectedCard.stampCount >= 10
                        ? "Keyingi mos mahsulot BEPUL!"
                        : `${selectedCard.stampCount} / 10 xarid`}
                    </strong>
                  </span>
                  <span className="text-slate-300">Jami: {money(selectedCard.totalSpent)}</span>
                </div>
              </div>

              {/* Bonus Transactions History */}
              <div>
                <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5 mb-2">
                  <History className="w-3.5 h-3.5 text-amber-600" />
                  Bonus qo‘shish va ishlatish tarixi ({cardTxs.length})
                </h3>
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {cardTxs.map((tx) => (
                    <div
                      key={tx._id}
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-slate-800">
                          <span className="inline-block rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-mono mr-1.5">
                            {tx.type}
                          </span>
                          {tx.note || tx.receiptNumber || ""}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {formatDateTime(tx.createdAt, locale)}
                          {tx.stampsDelta !== 0 && ` • Stamp: ${tx.stampsDelta > 0 ? "+" : ""}${tx.stampsDelta}`}
                        </div>
                      </div>
                      <div className="text-right">
                        <div
                          className={`font-bold ${
                            tx.type === "REDEEM" ? "text-rose-600" : "text-emerald-700"
                          }`}
                        >
                          {tx.amount > 0 && tx.type !== "REDEEM" ? "+" : ""}
                          {money(tx.amount)}
                        </div>
                        <div className="text-[10px] text-slate-500">Balans: {money(tx.balanceAfter)}</div>
                      </div>
                    </div>
                  ))}
                  {cardTxs.length === 0 && (
                    <div className="py-4 text-center text-xs text-slate-400">Bonus operatsiyalari yo‘q</div>
                  )}
                </div>
              </div>

              {/* Purchase History */}
              <div>
                <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5 mb-2">
                  <Receipt className="w-3.5 h-3.5 text-emerald-600" />
                  Xaridlar tarixi ({cardSales.length})
                </h3>
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {cardSales.map((s) => (
                    <div
                      key={s._id}
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-2 text-xs"
                    >
                      <div>
                        <div className="font-mono font-bold text-slate-800">{s.receiptNumber}</div>
                        <div className="text-[10px] text-slate-400">{formatDateTime(s.createdAt, locale)}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-slate-900">{money(s.total)}</div>
                        <div className="text-[10px] text-emerald-700">
                          {s.bonusEarned ? `+${money(s.bonusEarned)}` : ""}
                          {s.bonusUsed ? ` • Ishlatildi: -${money(s.bonusUsed)}` : ""}
                        </div>
                      </div>
                    </div>
                  ))}
                  {cardSales.length === 0 && (
                    <div className="py-4 text-center text-xs text-slate-400">Xaridlar tarixi yo‘q</div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
