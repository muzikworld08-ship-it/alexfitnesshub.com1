import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, Lock, X } from "lucide-react";
import Logo from "../Logo";
import { useApp } from "../../context/AppContext";
import { getFirebaseIdToken } from "../../lib/firebase";
import { launchPaystackCheckout } from "../../utils/paystackCheckout";
import { isCapacitorNative } from "../../platform/apiClient";
import {
  DEFAULT_SUBSCRIPTION_PRICING_NGN,
  formatNGN,
  getSubscriptionPricingBreakdown,
  normalizeSubscriptionPricing,
  type SubscriptionDurationMonths,
  type SubscriptionPricingMap,
} from "../../constants/subscriptionPlans";

const POST_SIGNUP_DURATIONS: SubscriptionDurationMonths[] = [12, 6, 1];
const WEEKS_BY_MONTHS: Record<number, number> = {
  12: 52,
  6: 26,
  1: 52 / 12,
};

interface OnboardingPricingScreenProps {
  onContinueFree: () => void;
  onPaymentSuccess?: () => void;
}

const INCLUDED_FEATURES = [
  "Personal workout plan",
  "Meal plans & macro targets",
  "Full exercise library & swaps",
  "Challenges & progress tracking",
];

export default function OnboardingPricingScreen({
  onContinueFree,
  onPaymentSuccess,
}: OnboardingPricingScreenProps) {
  const { user } = useApp();
  const [pricing, setPricing] = useState<SubscriptionPricingMap>({
    ...DEFAULT_SUBSCRIPTION_PRICING_NGN,
  });
  const [selectedMonths, setSelectedMonths] = useState<SubscriptionDurationMonths>(12);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Fetch live subscription pricing from server so amounts match Paystack verification
  useEffect(() => {
    let active = true;
    fetch("/api/payments/plans")
      .then((res) => res.json())
      .then((data) => {
        if (active && data?.pricing) {
          setPricing(normalizeSubscriptionPricing(data.pricing));
        }
      })
      .catch(() => {
        // Fallback to shared defaults if offline
      });
    return () => {
      active = false;
    };
  }, []);

  const planCards = useMemo(() => {
    return POST_SIGNUP_DURATIONS.map((months) => {
      const bd = getSubscriptionPricingBreakdown(months, pricing);
      const weeks = WEEKS_BY_MONTHS[months] || (months * 52) / 12;
      const perWeek = Math.round((bd.finalAmount / weeks) * 100) / 100;
      const title =
        months === 12
          ? "Yearly"
          : months === 6
            ? "6 months"
            : "Monthly";
      return {
        months,
        title,
        perWeek,
        ...bd,
      };
    });
  }, [pricing]);

  const activeCard =
    planCards.find((c) => c.months === selectedMonths) || planCards[0];

  const handleCheckout = async () => {
    if (!user?.email || !user?.uid) {
      setError("Please sign in to continue to payment.");
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const plan: "yearly" | "multi" = selectedMonths === 12 ? "yearly" : "multi";
      const idToken = await getFirebaseIdToken().catch(() => null);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;

      const res = await fetch("/api/payments/initialize", {
        method: "POST",
        headers,
        body: JSON.stringify({
          plan,
          email: user.email,
          userId: user.uid,
          months: selectedMonths,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.authorization_url) {
        throw new Error(
          data.error || "Unable to start secure payment with Paystack."
        );
      }

      await launchPaystackCheckout({
        authorizationUrl: data.authorization_url,
        accessCode: data.access_code,
        reference: data.reference,
        onSuccess: (verifiedRef) => {
          const nextPath = `/payment/success?reference=${encodeURIComponent(verifiedRef)}`;
          if (onPaymentSuccess) {
            onPaymentSuccess();
          }
          if (isCapacitorNative()) {
            window.history.replaceState({ view: "payment-success" }, "", nextPath);
            window.dispatchEvent(
              new CustomEvent("fit-navigate-view", { detail: "payment-success" })
            );
            return;
          }
          window.location.assign(nextPath);
        },
        onCancel: () => {
          setSubmitting(false);
        },
      });
    } catch (err) {
      setError(
        (err as { message?: string })?.message ||
          "Could not start checkout. Please try again or continue with the free version."
      );
      setSubmitting(false);
    }
  };

  return (
    <div
      id="onboarding-pricing-screen"
      className="min-h-[100dvh] w-full bg-[var(--bg)] text-[var(--fg)] flex flex-col"
    >
      {/* Top Bar */}
      <header
        className="w-full max-w-lg mx-auto px-4 pt-3 pb-1 flex items-center justify-between"
        style={{ paddingTop: "calc(var(--safe-top, env(safe-area-inset-top, 0px)) + 0.75rem)" }}
      >
        <div className="w-11" aria-hidden="true" />
        <Logo variant="gold" size="sm" showText={true} showSubtext={false} />
        <button
          id="onboarding-pricing-skip-icon"
          type="button"
          onClick={onContinueFree}
          aria-label="Skip and continue with free version"
          className="w-11 h-11 rounded-full border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--fg-muted)] hover:text-[var(--fg)] flex items-center justify-center cursor-pointer active:scale-95 transition"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-lg mx-auto px-4 pt-3 pb-6 flex flex-col gap-5">
        {/* Hero offer block matching reference screenshot */}
        <div className="text-center space-y-2">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[var(--primary)]">
            Membership plans
          </p>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-[var(--fg)] leading-tight text-balance">
            Save up to <span className="text-[var(--primary)]">10%</span>
          </h1>
          <p className="text-sm text-[var(--fg-muted)] leading-snug max-w-sm mx-auto">
            5% off 6 months and 10% off 1 full year. Personal workouts and meal plans included.
          </p>
        </div>

        {/* Stacked Radio-Card Pricing List (Yearly 10%, 6 months 5%, Monthly) */}
        <div
          className="flex flex-col gap-3"
          role="radiogroup"
          aria-label="Choose a subscription plan"
        >
          {planCards.map((card) => {
            const selected = selectedMonths === card.months;
            const isBestDeal = card.months === 12;

            return (
              <div key={card.months} className="relative pt-2.5">
                {isBestDeal && (
                  <span className="absolute top-0 left-4 z-10 px-2.5 py-0.5 rounded-md bg-[var(--primary)] text-white text-[10px] font-black uppercase tracking-wider shadow-xs">
                    Best Deal
                  </span>
                )}

                <button
                  id={`onboarding-plan-${card.months}m`}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setSelectedMonths(card.months)}
                  className={`w-full min-h-[86px] px-4 py-4 rounded-2xl border-2 text-left flex items-center gap-3.5 transition duration-150 cursor-pointer active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-[var(--primary)] ${
                    selected
                      ? "bg-[var(--surface)] border-[var(--fg)] shadow-sm"
                      : "bg-[var(--surface)] border-[var(--line)] hover:border-[var(--fg-muted)]"
                  }`}
                >
                  {/* Radio indicator */}
                  <span
                    aria-hidden="true"
                    className={`w-6 h-6 rounded-full border-2 shrink-0 flex items-center justify-center transition-colors ${
                      selected
                        ? "border-[var(--fg)] bg-transparent"
                        : "border-[var(--line)] bg-transparent"
                    }`}
                  >
                    {selected && (
                      <span className="w-3 h-3 rounded-full bg-[var(--fg)]" />
                    )}
                  </span>

                  {/* Left: Plan title & total */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[17px] font-black text-[var(--fg)] leading-none">
                        {card.title}
                      </span>
                      {card.discountPct > 0 && (
                        <span className="text-[11px] font-extrabold text-[var(--success)]">
                          Save {card.discountPct}%
                        </span>
                      )}
                    </div>

                    <div className="flex items-baseline gap-2 flex-wrap tabular-nums">
                      {card.discountPct > 0 && (
                        <span className="text-xs font-semibold text-[var(--fg-muted)] line-through">
                          {formatNGN(card.regularTotal)}
                        </span>
                      )}
                      <span className="text-sm font-extrabold text-[var(--fg)]">
                        {formatNGN(card.finalAmount)}
                      </span>
                    </div>
                  </div>

                  {/* Right: Per-week equivalent */}
                  <div className="text-right shrink-0 tabular-nums">
                    <span className="block text-[17px] font-black text-[var(--fg)] leading-tight">
                      {formatNGN(card.perWeek)}
                    </span>
                    <span className="block text-[11px] font-semibold text-[var(--fg-muted)]">
                      per week
                    </span>
                  </div>
                </button>
              </div>
            );
          })}
        </div>

        {/* 2-Column Features Checklist matching reference screenshot */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-4 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
          {INCLUDED_FEATURES.map((feat) => (
            <div key={feat} className="flex items-center gap-2 text-xs sm:text-[13px] text-[var(--fg)]">
              <Check className="w-4 h-4 text-[var(--success)] stroke-[3] shrink-0" />
              <span className="leading-snug font-semibold">{feat}</span>
            </div>
          ))}
        </div>

        {/* Honest Paystack billing note */}
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] font-medium text-[var(--fg-muted)] text-center px-2">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            Secure Paystack payment
          </span>
          <span aria-hidden="true">·</span>
          <span>No auto-renewal</span>
          <span aria-hidden="true">·</span>
          <span>One-time billing</span>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-[var(--danger)]/50 bg-[var(--danger)]/10 px-4 py-3 flex items-start gap-2.5 text-xs font-semibold text-[var(--fg)] leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </main>

      {/* Bottom CTAs */}
      <footer
        className="sticky bottom-0 z-30 w-full bg-[var(--bg)] border-t border-[var(--line)]/70"
        style={{
          paddingBottom: "calc(var(--safe-bottom, env(safe-area-inset-bottom, 0px)) + 0.875rem)",
        }}
      >
        <div className="max-w-lg mx-auto px-4 pt-3 flex flex-col gap-2">
          <button
            id="onboarding-pricing-cta-btn"
            type="button"
            disabled={submitting}
            onClick={handleCheckout}
            className="w-full min-h-[54px] px-6 rounded-2xl bg-[var(--primary)] text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] transition disabled:opacity-60 shadow-sm"
          >
            {submitting ? (
              <span className="w-5 h-5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
            ) : (
              <span>
                {activeCard.discountPct > 0
                  ? `CLAIM ${activeCard.discountPct}% OFF · ${activeCard.title.toUpperCase()}`
                  : `CONTINUE WITH ${activeCard.title.toUpperCase()}`}
              </span>
            )}
          </button>

          <p className="text-center text-[11px] font-medium text-[var(--fg-muted)] tabular-nums">
            {formatNGN(activeCard.finalAmount)} billed once for {activeCard.months}{" "}
            {activeCard.months === 1 ? "month" : "months"}
          </p>

          <button
            id="onboarding-pricing-free-btn"
            type="button"
            disabled={submitting}
            onClick={onContinueFree}
            className="w-full min-h-[44px] px-4 rounded-xl text-sm font-bold text-[var(--fg-muted)] hover:text-[var(--fg)] underline underline-offset-4 cursor-pointer transition"
          >
            Continue with free version
          </button>
        </div>
      </footer>
    </div>
  );
}
