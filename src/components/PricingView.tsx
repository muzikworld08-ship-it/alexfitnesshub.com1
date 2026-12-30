import React, { useState, useEffect, useMemo } from "react";
import {
  Shield, Check, ArrowLeft, Crown, X, AlertCircle, Lock
} from "lucide-react";
import Logo from "./Logo";
import { useApp, checkIsUserPremium } from "../context/AppContext";
import { getFirebaseIdToken } from "../lib/firebase";
import { launchPaystackCheckout } from "../utils/paystackCheckout";
import { getNativePlatform, isCapacitorNative } from "../platform/apiClient";
import { safeStorageGet, safeStorageRemove } from "../utils/iosCompat";
import { resolvePostUpgradeDestination } from "../utils/trainingRecommendationEngine";
import { triggerAppBack } from "../utils/backNavigation";
import {
  getNativeStoreOfferings,
  isNativeIapConfigured,
  type NativeBillingPlan,
  type NativeOfferingPackageInfo
} from "../platform/nativeBilling";
import {
  DEFAULT_SUBSCRIPTION_PRICING_NGN,
  formatNGN,
  getSubscriptionPricingBreakdown,
  normalizeSubscriptionPricing,
  type SubscriptionDurationMonths,
  type SubscriptionPricingMap
} from "../constants/subscriptionPlans";

interface PricingViewProps {
  setView: (view: string) => void;
  onOpenAuth: () => void;
}

const PRIMARY_PLAN_DURATIONS: SubscriptionDurationMonths[] = [12, 6, 1];
const WEEKS_BY_MONTHS: Record<number, number> = {
  12: 52,
  6: 26,
  1: 52 / 12,
  2: 52 / 6,
  3: 13,
  4: 52 / 3,
  5: (5 * 52) / 12
};

const INCLUDED_FEATURES = [
  "Personal workout plan",
  "Meal plans & macro targets",
  "Full exercise library & swaps",
  "Challenges & progress tracking",
  "24/7 AI Nutrition & Fitness Coach",
  "Complete 1,200+ Slow-Mo Drill Library"
];

export default function PricingView({ setView, onOpenAuth }: PricingViewProps) {
  const { user, syncNativeIapSubscription } = useApp();
  const isPremium = checkIsUserPremium(user);
  const isNativeDevice = isCapacitorNative();
  const nativePlatform = getNativePlatform();
  const nativeIapReady = isNativeIapConfigured();

  const [pricing, setPricing] = useState<SubscriptionPricingMap>({
    ...DEFAULT_SUBSCRIPTION_PRICING_NGN
  });
  const [selectedMonths, setSelectedMonths] = useState<SubscriptionDurationMonths>(12);
  const [showAllDurations, setShowAllDurations] = useState(false);
  const [submittingPlan, setSubmittingPlan] = useState<string | null>(null);
  const [activePaymentModal, setActivePaymentModal] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [restoreFeedback, setRestoreFeedback] = useState<string | null>(null);
  const [isRestoringPurchases, setIsRestoringPurchases] = useState(false);
  const [nativeOfferings, setNativeOfferings] = useState<Partial<Record<NativeBillingPlan, NativeOfferingPackageInfo>>>({});
  const [upgradeReason, setUpgradeReason] = useState<string | null>(() => {
    return typeof window !== "undefined" ? localStorage.getItem("fit_upgrade_reason") : null;
  });

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    const syncReason = () => {
      const reason = localStorage.getItem("fit_upgrade_reason");
      if (reason) setUpgradeReason(reason);
    };
    syncReason();
    window.addEventListener("afh:upgrade_reason_updated", syncReason);

    fetch("/api/payments/plans")
      .then((res) => res.json())
      .then((data) => {
        if (data?.pricing) {
          setPricing(normalizeSubscriptionPricing(data.pricing));
        }
      })
      .catch(() => {});

    if (nativeIapReady) {
      getNativeStoreOfferings(user?.uid)
        .then((offerings) => {
          if (offerings && Object.keys(offerings).length > 0) {
            setNativeOfferings(offerings);
          }
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener("afh:upgrade_reason_updated", syncReason);
    };
  }, [nativeIapReady, user?.uid]);

  const planCards = useMemo(() => {
    const list = showAllDurations
      ? ([12, 6, 5, 4, 3, 2, 1] as SubscriptionDurationMonths[])
      : PRIMARY_PLAN_DURATIONS;

    return list.map((months) => {
      const bd = getSubscriptionPricingBreakdown(months, pricing);
      const weeks = WEEKS_BY_MONTHS[months] || (months * 52) / 12;
      const perWeek = Math.round((bd.finalAmount / weeks) * 100) / 100;
      const title =
        months === 12
          ? "Yearly"
          : months === 1
            ? "Monthly"
            : `${months} Months`;
      return {
        months,
        title,
        perWeek,
        ...bd
      };
    });
  }, [pricing, showAllDurations]);

  const activeCard = planCards.find((c) => c.months === selectedMonths) || planCards[0];

  const handleInitiatePayment = async (planType?: "yearly" | "multi" | "monthly", overrideMonths?: number) => {
    if (!user) {
      onOpenAuth();
      return;
    }

    const effectiveMonths = overrideMonths ?? selectedMonths;
    const resolvedPlan: "yearly" | "multi" =
      planType === "yearly" || effectiveMonths === 12 ? "yearly" : "multi";

    setCheckoutError(null);
    setRestoreFeedback(null);
    setActivePaymentModal(resolvedPlan);
    setSubmittingPlan(`${effectiveMonths}`);

    if (nativeIapReady) {
      try {
        const iapResult = await syncNativeIapSubscription({ plan: resolvedPlan, restoreOnly: false });
        if (iapResult.cancelled) {
          setSubmittingPlan(null);
          setActivePaymentModal(null);
          return;
        }
        if (iapResult.restored && iapResult.profile) {
          setSubmittingPlan(null);
          setActivePaymentModal(null);
          const attempted = safeStorageGet("fit_attempted_view");
          safeStorageRemove("fit_attempted_view");
          setView(resolvePostUpgradeDestination(attempted));
          return;
        }
        throw new Error("Store purchase did not activate entitlement. Try 'Restore Purchases' below.");
      } catch (err: any) {
        console.error("Native store billing error:", err);
        setCheckoutError(err?.message || "Unable to complete store purchase right now.");
        setSubmittingPlan(null);
        return;
      }
    }

    try {
      const idToken = await getFirebaseIdToken().catch(() => null);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;

      const res = await fetch("/api/payments/initialize", {
        method: "POST",
        headers,
        body: JSON.stringify({
          plan: resolvedPlan,
          email: user.email,
          userId: user.uid,
          months: effectiveMonths
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success || !data.authorization_url) {
        throw new Error(data.error || "Unable to initialize secure transaction with Paystack.");
      }

      await launchPaystackCheckout({
        authorizationUrl: data.authorization_url,
        accessCode: data.access_code,
        reference: data.reference,
        onSuccess: (verifiedRef) => {
          const nextPath = `/payment/success?reference=${encodeURIComponent(verifiedRef)}`;
          if (isCapacitorNative()) {
            window.history.replaceState({ view: "payment-success" }, "", nextPath);
            window.dispatchEvent(new CustomEvent("fit-navigate-view", { detail: "payment-success" }));
            return;
          }
          window.location.assign(nextPath);
        },
        onCancel: () => {
          setSubmittingPlan(null);
          setActivePaymentModal(null);
        }
      });
    } catch (err: any) {
      console.error("Error initiating checkout:", err);
      setCheckoutError(err.message || "Failed to initialize secure checkout. Please try again.");
      setSubmittingPlan(null);
    }
  };

  const handleCheckoutClick = () => {
    if (selectedMonths === 12) {
      void handleInitiatePayment("yearly");
    } else if (selectedMonths === 1) {
      void handleInitiatePayment("monthly", 1);
    } else {
      void handleInitiatePayment("multi", selectedMonths);
    }
  };

  const handleRestoreStorePurchases = async () => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setCheckoutError(null);
    setRestoreFeedback(null);
    if (!nativeIapReady) {
      setRestoreFeedback(
        nativePlatform === "ios"
          ? "App Store Restore activates once StoreKit keys are configured in your native build."
          : "Google Play Restore activates once Billing keys are configured in your native build."
      );
      return;
    }
    setIsRestoringPurchases(true);
    try {
      const result = await syncNativeIapSubscription({ restoreOnly: true });
      setRestoreFeedback(
        result.restored
          ? "Previous store subscription restored and unlocked!"
          : "No active App Store or Google Play subscription was found for this account."
      );
    } catch (err: any) {
      setCheckoutError(err?.message || "Failed to restore store purchases.");
    } finally {
      setIsRestoringPurchases(false);
    }
  };

  const handleClose = () => {
    localStorage.removeItem("fit_upgrade_reason");
    if (user && !isPremium) {
      setView("cardio");
      return;
    }
    triggerAppBack();
  };

  return (
    <div
      id="unified-pricing-screen"
      className="min-h-[100dvh] w-full bg-[var(--bg)] text-[var(--fg)] flex flex-col font-sans pb-12"
    >
      {/* Top Header Bar */}
      <header
        className="w-full max-w-lg mx-auto px-4 pt-3 pb-2 flex items-center justify-between"
        style={{ paddingTop: "calc(var(--safe-top, env(safe-area-inset-top, 0px)) + 0.75rem)" }}
      >
        <button
          type="button"
          onClick={handleClose}
          aria-label="Back"
          className="w-10 h-10 rounded-full border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--fg-muted)] hover:text-[var(--fg)] flex items-center justify-center cursor-pointer active:scale-95 transition"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <Logo variant="gold" size="sm" showText={true} showSubtext={false} />

        <button
          type="button"
          onClick={handleClose}
          aria-label="Close"
          className="w-10 h-10 rounded-full border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--fg-muted)] hover:text-[var(--fg)] flex items-center justify-center cursor-pointer active:scale-95 transition"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-lg mx-auto px-4 pt-2 pb-6 flex flex-col gap-5">
        {/* Active subscription status if user already upgraded */}
        {isPremium && user && (
          <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 flex items-center gap-3">
            <div className="p-2 rounded-xl bg-emerald-600 text-white shrink-0">
              <Crown className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-black uppercase text-emerald-700 dark:text-emerald-400">
                Active Elite Member
              </h4>
              <p className="text-[11px] text-[var(--fg-muted)] truncate">
                Expires:{" "}
                {user.subscriptionExpiry
                  ? new Date(user.subscriptionExpiry).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric"
                    })
                  : "Active Unlimited"}
              </p>
            </div>
          </div>
        )}

        {/* Upgrade reason notice banner */}
        {upgradeReason && !isPremium && (
          <div className="p-3.5 rounded-2xl bg-[#E10600] text-white shadow-md flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-1.5 rounded-lg bg-black/25 shrink-0">
                <Crown className="w-4 h-4 text-[#F4D06F]" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-black uppercase truncate">
                  Unlock {upgradeReason}
                </h4>
                <p className="text-[10px] text-white/90 leading-tight">
                  Choose any plan below for instant Elite access.
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss banner"
              onClick={() => {
                localStorage.removeItem("fit_upgrade_reason");
                setUpgradeReason(null);
              }}
              className="p-1 rounded-lg bg-black/20 hover:bg-black/35 text-white shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Hero offer block matching post-signup preference */}
        <div className="text-center space-y-1.5 pt-1">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[var(--primary)]">
            Membership plans
          </p>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-[var(--fg)] leading-tight text-balance">
            Save up to <span className="text-[var(--primary)]">10%</span>
          </h1>
          <p className="text-xs sm:text-sm text-[var(--fg-muted)] leading-snug max-w-sm mx-auto">
            5% off 6 months and 10% off 1 full year. Personal workouts, nutrition tools &amp; AI Coach included.
          </p>
        </div>

        {/* Stacked Radio-Card Pricing List */}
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
                  id={`pricing-plan-${card.months}m`}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={`SELECT PLAN ${card.title}`}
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

        {/* Toggle to view intermediate durations (2, 3, 4, 5 months) */}
        <div className="text-center pt-0.5">
          <button
            type="button"
            onClick={() => setShowAllDurations(!showAllDurations)}
            className="text-[11px] font-bold text-[var(--fg-muted)] hover:text-[var(--fg)] underline underline-offset-4 cursor-pointer transition"
          >
            {showAllDurations ? "Show flagship plans only" : "View all durations (1 to 12 months)"}
          </button>
        </div>

        {/* 2-Column Features Checklist */}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-4 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
          {INCLUDED_FEATURES.map((feat) => (
            <div key={feat} className="flex items-center gap-2 text-xs sm:text-[13px] text-[var(--fg)]">
              <Check className="w-4 h-4 text-[var(--success)] stroke-[3] shrink-0" />
              <span className="leading-snug font-semibold">{feat}</span>
            </div>
          ))}
        </div>

        {/* Secure Billing Guarantee */}
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] font-medium text-[var(--fg-muted)] text-center px-2">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            {nativeIapReady ? "App Store / Google Play" : "Secure Paystack payment"}
          </span>
          <span aria-hidden="true">·</span>
          <span>No auto-renewal</span>
          <span aria-hidden="true">·</span>
          <span>One-time billing</span>
        </div>

        {/* Native IAP Store Restore */}
        {isNativeDevice && (
          <button
            type="button"
            onClick={() => void handleRestoreStorePurchases()}
            disabled={isRestoringPurchases}
            className="w-full min-h-[40px] rounded-xl border border-[var(--line)] bg-[var(--surface)] text-xs font-bold text-[var(--fg)] cursor-pointer disabled:opacity-50"
          >
            {isRestoringPurchases
              ? "Restoring..."
              : nativePlatform === "ios"
                ? "Restore App Store Purchases"
                : "Restore Google Play Purchases"}
          </button>
        )}

        {restoreFeedback && (
          <div className="p-2.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[11px] text-[var(--fg)] text-center">
            {restoreFeedback}
          </div>
        )}

        {checkoutError && (
          <div
            role="alert"
            className="rounded-2xl border border-[var(--danger)]/50 bg-[var(--danger)]/10 px-4 py-3 flex items-start gap-2.5 text-xs font-semibold text-[var(--fg)] leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" />
            <span>{checkoutError}</span>
          </div>
        )}
      </main>

      {/* Sticky Bottom Checkout Footer */}
      <footer
        className="sticky bottom-0 z-30 w-full bg-[var(--bg)] border-t border-[var(--line)]/70 shadow-lg"
        style={{
          paddingBottom: "calc(var(--safe-bottom, env(safe-area-inset-bottom, 0px)) + 0.875rem)"
        }}
      >
        <div className="max-w-lg mx-auto px-4 pt-3 flex flex-col gap-2">
          <button
            id="pricing-cta-btn"
            type="button"
            disabled={submittingPlan !== null}
            onClick={handleCheckoutClick}
            aria-label={`SELECT PLAN ${activeCard.title}`}
            className="w-full min-h-[54px] px-6 rounded-2xl bg-[var(--primary)] hover:bg-[#c62828] text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] transition disabled:opacity-60 shadow-sm"
          >
            {submittingPlan !== null ? (
              <span className="w-5 h-5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
            ) : (
              <span>
                {activeCard.discountPct > 0
                  ? `CLAIM ${activeCard.discountPct}% OFF · ${activeCard.title.toUpperCase()}`
                  : `SELECT PLAN · ${activeCard.title.toUpperCase()}`}
              </span>
            )}
          </button>

          <p className="text-center text-[11px] font-medium text-[var(--fg-muted)] tabular-nums">
            {formatNGN(activeCard.finalAmount)} billed once for {activeCard.months}{" "}
            {activeCard.months === 1 ? "month" : "months"}
          </p>

          <button
            id="pricing-free-btn"
            type="button"
            disabled={submittingPlan !== null}
            onClick={() => (user && !isPremium ? setView("cardio") : handleClose())}
            className="w-full min-h-[44px] px-4 rounded-xl text-sm font-bold text-[var(--fg-muted)] hover:text-[var(--fg)] underline underline-offset-4 cursor-pointer transition"
          >
            {user && !isPremium ? "Open free Cardio Center only" : "Back to app"}
          </button>
        </div>
      </footer>

      {/* Payment Processing Modal */}
      {activePaymentModal && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden shadow-2xl">
            <div className="bg-[var(--surface-2)] px-4 py-3.5 flex items-center justify-between border-b border-[var(--line)]">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#E10600]" />
                <span className="text-xs font-black uppercase text-[var(--fg)]">
                  {nativeIapReady ? "Store Billing" : "Paystack Secure Checkout"}
                </span>
              </div>
              {checkoutError && (
                <button
                  type="button"
                  onClick={() => {
                    setActivePaymentModal(null);
                    setSubmittingPlan(null);
                    setCheckoutError(null);
                  }}
                  className="p-1.5 rounded-full bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="p-5 space-y-4 text-xs">
              {checkoutError ? (
                <>
                  <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/40 text-red-700 dark:text-red-300 font-semibold">
                    {checkoutError}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePaymentModal(null);
                      setSubmittingPlan(null);
                      setCheckoutError(null);
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-[#E10600] text-white font-black uppercase cursor-pointer"
                  >
                    Return to plans
                  </button>
                </>
              ) : (
                <div className="py-4 text-center space-y-3">
                  <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-[#E10600] border-t-transparent" />
                  <p className="font-black uppercase text-[var(--fg)]">
                    Preparing {activeCard.title} Plan ({formatNGN(activeCard.finalAmount)})
                  </p>
                  <p className="text-[var(--fg-muted)]">
                    Redirecting to encrypted checkout...
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
