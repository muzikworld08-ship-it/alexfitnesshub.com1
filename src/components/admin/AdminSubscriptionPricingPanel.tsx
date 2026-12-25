import React, { useEffect, useState } from "react";
import { Check, Crown, Loader2, RefreshCw, Save } from "lucide-react";
import { getFirebaseIdToken } from "../../lib/firebase";
import {
  DEFAULT_SUBSCRIPTION_PRICING_NGN,
  SUBSCRIPTION_PLAN_DURATIONS,
  formatNGN,
  getMonthlyEquivalentNGN,
  normalizeSubscriptionPricing,
  type SubscriptionDurationMonths,
  type SubscriptionPricingMap
} from "../../constants/subscriptionPlans";

export default function AdminSubscriptionPricingPanel() {
  const [pricing, setPricing] = useState<SubscriptionPricingMap>({
    ...DEFAULT_SUBSCRIPTION_PRICING_NGN
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadPlans = async () => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/payments/plans");
      const data = await res.json();
      if (data?.pricing) {
        setPricing(normalizeSubscriptionPricing(data.pricing));
      }
    } catch {
      setMessage({ type: "err", text: "Could not load saved pricing. Showing defaults." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPlans();
  }, []);

  const updatePrice = (months: SubscriptionDurationMonths, raw: string) => {
    const cleaned = raw.replace(/[^0-9.]/g, "");
    const parts = cleaned.split(".");
    const normalizedStr = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join("")}` : cleaned;
    const value = normalizedStr ? Number(normalizedStr) : 0;
    const rounded = Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
    setPricing((prev) => ({ ...prev, [months]: rounded }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      for (const m of SUBSCRIPTION_PLAN_DURATIONS) {
        const val = Number(pricing[m]);
        if (!Number.isFinite(val) || val < 500 || val > 10_000_000) {
          setMessage({
            type: "err",
            text: `Enter a valid amount (₦500–₦10,000,000) for the ${m}-month plan.`
          });
          setSaving(false);
          return;
        }
      }

      const token = await getFirebaseIdToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch("/api/admin/subscription-plans", {
        method: "PUT",
        headers,
        body: JSON.stringify({ pricing })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data?.error || "Failed to save subscription pricing.");
      }
      setPricing(normalizeSubscriptionPricing(data.pricing));
      setMessage({
        type: "ok",
        text: "Subscription pricing saved and enforced across checkout and verification."
      });
    } catch (err: any) {
      setMessage({ type: "err", text: err?.message || "Failed to update pricing." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-8 space-y-5 shadow-xs"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <h3 className="text-base font-black uppercase text-[var(--header-color)] flex items-center gap-2">
            <Crown className="w-5 h-5 text-[#D4AF37]" />
            Subscription Plan Pricing (NGN)
          </h3>
          <p className="text-xs text-[var(--fg-muted)] mt-1">
            Control all 7 durations (1, 2, 3, 4, 5, 6, and 12 months). Saved prices apply immediately to Pricing and server-side Paystack kobo verification.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadPlans()}
          disabled={loading || saving}
          className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] text-xs font-bold text-[var(--fg)] flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Reload
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {SUBSCRIPTION_PLAN_DURATIONS.map((months) => {
          const isAnnual = months === 12;
          const amount = pricing[months] || 0;
          return (
            <div
              key={months}
              className={`rounded-2xl border p-4 space-y-2 ${
                isAnnual
                  ? "border-[#D4AF37] bg-[#D4AF37]/10"
                  : "border-[var(--line)] bg-[var(--surface-2)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={`admin-plan-${months}`}
                  className="text-xs font-black uppercase text-[var(--fg)]"
                >
                  {isAnnual ? "12 Months (Annual)" : `${months} Months`}
                </label>
                {isAnnual && (
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-[#D4AF37] text-black">
                    Best Value
                  </span>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black text-[var(--fg-muted)]">
                  ₦
                </span>
                <input
                  id={`admin-plan-${months}`}
                  type="text"
                  inputMode="decimal"
                  value={amount > 0 ? String(amount) : ""}
                  onChange={(e) => updatePrice(months, e.target.value)}
                  className="w-full min-h-[42px] pl-7 pr-3 rounded-xl afh-input font-mono font-bold text-sm"
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--fg-muted)]">
                <span>Display: {formatNGN(amount)}</span>
                <span>{formatNGN(getMonthlyEquivalentNGN(amount, months))}/mo</span>
              </div>
            </div>
          );
        })}
      </div>

      {message && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
            message.type === "ok"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
              : "bg-red-500/10 border-red-500/30 text-red-700 dark:text-red-300"
          }`}
        >
          {message.type === "ok" && <Check className="w-4 h-4 shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={() => setPricing({ ...DEFAULT_SUBSCRIPTION_PRICING_NGN })}
          className="text-xs font-bold text-[var(--fg-muted)] hover:text-[var(--fg)] underline cursor-pointer"
        >
          Reset to defaults (₦9,999/mo · 5% off 6M · 10% off 12M)
        </button>
        <button
          type="submit"
          disabled={saving || loading}
          className="min-h-[42px] px-5 py-2.5 rounded-xl bg-[#E10600] hover:bg-[#C00500] text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>{saving ? "Saving..." : "Save Plan Prices"}</span>
        </button>
      </div>
    </form>
  );
}
