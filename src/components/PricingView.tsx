import React, { useState, useEffect } from "react";
import {
  Shield, CheckCircle, ArrowRight, Crown, X, ChevronDown, ChevronUp, AlertCircle, Check, Lock
} from "lucide-react";
import { motion } from "motion/react";
import { useApp, checkIsUserPremium } from "../context/AppContext";
import { getFirebaseIdToken } from "../lib/firebase";
import { launchPaystackCheckout } from "../utils/paystackCheckout";
import { getNativePlatform, isCapacitorNative } from "../platform/apiClient";
import { safeStorageGet, safeStorageRemove } from "../utils/iosCompat";
import { resolvePostUpgradeDestination } from "../utils/trainingRecommendationEngine";
import { GymPageBackdrop } from "./GymBackgroundStage";
import {
  getNativeStoreOfferings,
  isNativeIapConfigured,
  type NativeBillingPlan,
  type NativeOfferingPackageInfo
} from "../platform/nativeBilling";
import {
  DEFAULT_SUBSCRIPTION_PRICING_NGN,
  SUBSCRIPTION_PLAN_DURATIONS,
  formatNGN,
  getMonthlyEquivalentNGN,
  getSavingsVsBaseRateNGN,
  getSubscriptionPricingBreakdown,
  normalizeSubscriptionPricing,
  type SubscriptionDurationMonths,
  type SubscriptionPricingMap
} from "../constants/subscriptionPlans";

interface PricingViewProps {
  setView: (view: string) => void;
  onOpenAuth: () => void;
}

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
  const [submittingPlan, setSubmittingPlan] = useState<string | null>(null);
  const [activePaymentModal, setActivePaymentModal] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [restoreFeedback, setRestoreFeedback] = useState<string | null>(null);
  const [isRestoringPurchases, setIsRestoringPurchases] = useState(false);
  const [nativeOfferings, setNativeOfferings] = useState<Partial<Record<NativeBillingPlan, NativeOfferingPackageInfo>>>({});
  const [openFAQ, setOpenFAQ] = useState<number | null>(null);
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
      .catch(() => {
        // Keep shared defaults if offline
      });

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

  useEffect(() => {
    if (activePaymentModal) {
      const originalStyle = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalStyle;
      };
    }
  }, [activePaymentModal]);

  const handleInitiatePayment = async (months: SubscriptionDurationMonths) => {
    if (!user) {
      onOpenAuth();
      return;
    }

    const plan: "yearly" | "multi" = months === 12 ? "yearly" : "multi";
    setCheckoutError(null);
    setRestoreFeedback(null);
    setActivePaymentModal(plan);
    setSubmittingPlan(`${months}`);

    if (nativeIapReady) {
      try {
        const iapResult = await syncNativeIapSubscription({ plan, restoreOnly: false });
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
          plan,
          email: user.email,
          userId: user.uid,
          months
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

  const activeBreakdown = getSubscriptionPricingBreakdown(selectedMonths, pricing);
  const activeAmountNGN = activeBreakdown.finalAmount;
  const activeDisplayAmount =
    selectedMonths === 12 && nativeIapReady && nativeOfferings.yearly?.priceString
      ? nativeOfferings.yearly.priceString
      : selectedMonths !== 12 && nativeIapReady && nativeOfferings.multi?.priceString
        ? nativeOfferings.multi.priceString
        : formatNGN(activeAmountNGN);

  const activeSavings = { saved: activeBreakdown.saved, pct: activeBreakdown.discountPct };

  const comparisonRows: { label: string; free: string; premium: string; freeIncluded: boolean }[] = [
    {
      label: "Free Workout Programs & Designated Free Challenges",
      free: "Included Free",
      premium: "All Programs & Challenges",
      freeIncluded: true
    },
    {
      label: "Full Cardio Center, Live GPS Tracking & Community Feed",
      free: "Included Free",
      premium: "Included Free",
      freeIncluded: true
    },
    {
      label: "YouTube Workout & Educational Video Library",
      free: "Included Free",
      premium: "Included Free",
      freeIncluded: true
    },
    {
      label: "Basic Workout History & Progress Tracking",
      free: "Included Free",
      premium: "Full Analytics & PR Board",
      freeIncluded: true
    },
    {
      label: "Basic Nutrition Guides & Educational Content",
      free: "Included Free",
      premium: "Full Suite + AI Meal Coach",
      freeIncluded: true
    },
    {
      label: "All Premium Multi-Day Challenges (Beginner / Int / Adv)",
      free: "Browse Only",
      premium: "Full Access",
      freeIncluded: false
    },
    {
      label: "Interactive Nutrition Tracker, Diary, Charts & Barcode",
      free: "Locked",
      premium: "Unlimited Access",
      freeIncluded: false
    },
    {
      label: "24/7 AI Coach & Personalized Daily Calibrations",
      free: "Locked",
      premium: "Unlimited Access",
      freeIncluded: false
    },
    {
      label: "Complete 1,200+ Slow-Mo Exercise Library",
      free: "Free Starter Drills",
      premium: "Full Vault Access",
      freeIncluded: false
    }
  ];

  const faqsList = [
    {
      q: "What stays free forever on AlexFitnessHub?",
      a: "Cardio Center with live GPS route tracking, the community cardio feed, YouTube workout and educational videos, designated free workout programs and challenges, basic workout history and progress tracking, and basic nutrition guides remain free for every account."
    },
    {
      q: "What plan durations are available?",
      a: `You can choose 1, 2, 3, 4, 5, 6, or 12 months upfront starting from ${formatNGN(pricing[1])}/month. Choose 6 months to save 5% (${formatNGN(pricing[6])}) or 12 months Annual to save 10% (${formatNGN(pricing[12])}) with zero hidden recurring charges on Paystack.`
    },
    {
      q: "Is Paystack checkout secure?",
      a: "Yes. Every transaction is initialized and verified server-side via Paystack using the authoritative plan price. We never store your card or bank details."
    },
    {
      q: "Can I renew or extend before my membership ends?",
      a: "Yes. Renewing adds your new duration directly onto your existing expiry date so you never lose active days."
    }
  ];

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--fg)] pb-28">
      <GymPageBackdrop tone="obsidian" />
      <div className="max-w-5xl mx-auto px-4 pt-4 pb-3 space-y-5 relative z-10">
        <header className="afh-card rounded-2xl p-4 sm:p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--header-color)]">
                Membership Plans
              </h1>
              <p className="text-xs text-[var(--fg-muted)] mt-0.5">
                Start free with Cardio, GPS, YouTube videos &amp; guides — upgrade anytime for all programs, full Nutrition tools, and AI Coach.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/50 px-3 py-1 text-[11px] font-black text-[#8B6B00] dark:text-[#F4D06F]">
              <Crown className="w-3.5 h-3.5" />
              Annual {formatNGN(pricing[12])}
            </span>
          </div>

          {isPremium && user && (
            <div className="mt-2 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-emerald-600 text-white shrink-0">
                <Crown className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400">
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
        </header>

        {upgradeReason && !isPremium && (
          <div className="p-4 rounded-2xl bg-[#E10600] text-white shadow-md flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-black/25 shrink-0">
                <Crown className="w-5 h-5 text-[#F4D06F]" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-black uppercase truncate">
                  Unlock {upgradeReason}
                </h4>
                <p className="text-[11px] text-white/90 mt-0.5">
                  Choose any plan below (1, 2, 3, 4, 5, 6, or 12 months) for instant Elite access.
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
              className="p-1.5 rounded-lg bg-black/20 hover:bg-black/35 text-white shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 7 Duration Plan Cards (1, 2, 3, 4, 5, 6, 12 Months) */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-black uppercase tracking-wider text-[var(--header-color)]">
              Choose Your Plan Duration
            </h2>
            <span className="text-[11px] font-semibold text-[var(--fg-muted)]">
              Base {formatNGN(pricing[1])}/mo • One-time Paystack payment
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {SUBSCRIPTION_PLAN_DURATIONS.map((months) => {
              const isSelected = selectedMonths === months;
              const isAnnual = months === 12;
              const bd = getSubscriptionPricingBreakdown(months, pricing);

              return (
                <motion.button
                  key={months}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setSelectedMonths(months)}
                  className={`relative text-left rounded-2xl p-4 border-2 transition cursor-pointer flex flex-col justify-between gap-2 min-h-[136px] ${
                    isAnnual ? "col-span-2 sm:col-span-1 lg:col-span-2" : ""
                  } ${
                    isSelected
                      ? isAnnual
                        ? "border-[#D4AF37] bg-[#D4AF37]/12 shadow-md"
                        : "border-[#E10600] bg-[#E10600]/8 dark:bg-[#E10600]/12 shadow-md"
                      : isAnnual
                        ? "border-[#D4AF37]/60 bg-[var(--surface)] hover:border-[#D4AF37]"
                        : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--fg-muted)]"
                  }`}
                >
                  {isAnnual && (
                    <span className="absolute -top-2.5 right-3 rounded-full bg-[#D4AF37] text-black text-[9px] font-black uppercase tracking-wider px-2.5 py-0.5 shadow-xs">
                      Best Value · Save {bd.discountPct}%
                    </span>
                  )}

                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-black uppercase text-[var(--fg-muted)]">
                        {isAnnual
                          ? "12 Months · Annual"
                          : months === 1
                            ? "1 Month"
                            : `${months} Months`}
                      </span>
                      {isSelected && (
                        <CheckCircle
                          className={`w-4 h-4 shrink-0 ${
                            isAnnual ? "text-[#9A7B1C] dark:text-[#F4D06F]" : "text-[#E10600]"
                          }`}
                        />
                      )}
                    </div>
                    {bd.saved > 0 && (
                      <div className="text-[11px] text-[var(--fg-muted)] line-through tabular-nums mt-1">
                        {formatNGN(bd.regularTotal)}
                      </div>
                    )}
                    <div className="text-lg sm:text-xl font-black text-[var(--fg)] mt-0.5 tabular-nums">
                      {formatNGN(bd.finalAmount)}
                    </div>
                    <div className="text-[11px] text-[var(--fg-muted)] font-semibold tabular-nums">
                      {formatNGN(bd.monthlyEquivalent)} / month
                    </div>
                  </div>

                  {bd.discountPct > 0 ? (
                    <span className="inline-block w-fit text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                      Save {bd.discountPct}% ({formatNGN(bd.saved)})
                    </span>
                  ) : (
                    <span className="inline-block w-fit text-[10px] font-semibold text-[var(--fg-muted)]">
                      Standard rate
                    </span>
                  )}
                </motion.button>
              );
            })}
          </div>
        </section>

        {/* Checkout Summary Card */}
        <section className="afh-card rounded-3xl p-5 sm:p-6 grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-3">
            <h3 className="text-base font-black uppercase text-[var(--header-color)] flex items-center gap-2">
              <Crown className="w-4 h-4 text-[#D4AF37]" />
              Everything Unlocked With Elite
            </h3>
            <div className="grid sm:grid-cols-2 gap-2.5 text-xs text-[var(--fg)]">
              {[
                "All Premium Multi-Day Challenges",
                "Beginner, Intermediate & Advanced Tracks",
                "Full Nutrition Diary, Charts & Barcode",
                "24/7 AI Nutrition & Fitness Coach",
                "Complete 1,200+ Slow-Mo Drill Library",
                "Advanced Body Metrics & PR Analytics"
              ].map((item) => (
                <div key={item} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#168447] dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span className="font-medium">{item}</span>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-[var(--fg-muted)] pt-1">
              Note: Cardio Center, GPS tracking, YouTube workout &amp; educational videos, free programs, basic progress tracking, and basic nutrition guides remain free even without upgrading.
            </p>
          </div>

          <div className="lg:col-span-5 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between text-xs text-[var(--fg-muted)]">
              <span>Selected Duration</span>
              <span className="font-black text-[var(--fg)] uppercase">
                {selectedMonths === 12
                  ? "12 Months (Annual)"
                  : selectedMonths === 1
                    ? "1 Month"
                    : `${selectedMonths} Months`}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-[var(--fg-muted)]">
              <span>Original Amount</span>
              <span className={`font-bold tabular-nums ${activeSavings.saved > 0 ? "line-through text-[var(--fg-muted)]" : "text-[var(--fg)]"}`}>
                {formatNGN(activeBreakdown.regularTotal)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-[var(--fg-muted)]">
              <span>Monthly Equivalent</span>
              <span className="font-bold text-[var(--fg)] tabular-nums">
                {formatNGN(activeBreakdown.monthlyEquivalent)}/mo
              </span>
            </div>
            {activeSavings.saved > 0 && (
              <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400 font-bold">
                <span>Discount ({activeSavings.pct}% off)</span>
                <span className="tabular-nums">-{formatNGN(activeSavings.saved)}</span>
              </div>
            )}
            <div className="pt-2.5 border-t border-dashed border-[var(--line)] flex items-center justify-between">
              <span className="text-xs font-black uppercase text-[var(--fg)]">Final Payable Today</span>
              <span className="text-lg font-black text-[#E10600] tabular-nums">{activeDisplayAmount}</span>
            </div>

            <button
              type="button"
              disabled={submittingPlan !== null}
              onClick={() => void handleInitiatePayment(selectedMonths)}
              className="w-full min-h-[48px] py-3 rounded-xl bg-[#E10600] hover:bg-[#C00500] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {submittingPlan ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>{nativeIapReady ? "Connecting Store..." : "Opening Paystack..."}</span>
                </>
              ) : (
                <>
                  <span>
                    {nativeIapReady
                      ? nativePlatform === "ios"
                        ? "Subscribe via App Store"
                        : "Subscribe via Google Play"
                      : `Continue to Paystack (${activeDisplayAmount})`}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            <div className="flex items-center gap-2 text-[10px] text-[var(--fg-muted)]">
              <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                {nativeIapReady
                  ? "Managed securely through your device app store."
                  : "Verified server-side with Paystack encrypted checkout."}
              </span>
            </div>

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
              <div className="p-2.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[11px] text-[var(--fg)]">
                {restoreFeedback}
              </div>
            )}

            {checkoutError && (
              <div className="p-2.5 rounded-xl border border-red-500/40 bg-red-500/10 text-[11px] text-red-700 dark:text-red-300 flex items-center gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{checkoutError}</span>
              </div>
            )}
          </div>
        </section>

        {/* Free vs Elite Comparison Table */}
        <section className="space-y-3">
          <h3 className="text-lg font-black uppercase text-[var(--header-color)]">
            Free vs. Elite Premium
          </h3>
          <div className="overflow-x-auto afh-card rounded-2xl">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-[var(--surface-2)] border-b border-[var(--line)] text-[var(--fg-muted)] uppercase font-black">
                  <th className="p-3.5">Feature</th>
                  <th className="p-3.5 text-center">Free</th>
                  <th className="p-3.5 text-center text-[#E10600]">Elite</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {comparisonRows.map((row) => (
                  <tr key={row.label}>
                    <td className="p-3.5 font-semibold text-[var(--fg)]">{row.label}</td>
                    <td className="p-3.5 text-center">
                      {row.freeIncluded ? (
                        <span className="inline-flex items-center gap-1 font-bold text-[#168447] dark:text-emerald-400">
                          <Check className="w-3.5 h-3.5" />
                          {row.free}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[var(--fg-muted)]">
                          <Lock className="w-3 h-3" />
                          {row.free}
                        </span>
                      )}
                    </td>
                    <td className="p-3.5 text-center font-bold text-[#168447] dark:text-emerald-400">
                      {row.premium}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* FAQs */}
        <section className="space-y-2.5 max-w-3xl">
          <h3 className="text-lg font-black uppercase text-[var(--header-color)]">
            Frequently Asked Questions
          </h3>
          {faqsList.map((item, idx) => (
            <div key={item.q} className="afh-card rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setOpenFAQ(openFAQ === idx ? null : idx)}
                className="w-full text-left p-4 flex items-center justify-between gap-3 text-xs font-bold text-[var(--fg)] cursor-pointer"
              >
                <span>{item.q}</span>
                {openFAQ === idx ? (
                  <ChevronUp className="w-4 h-4 text-[#E10600] shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
                )}
              </button>
              {openFAQ === idx && (
                <div className="px-4 pb-4 pt-2 border-t border-[var(--line)] text-xs text-[var(--fg-muted)] leading-relaxed">
                  {item.a}
                </div>
              )}
            </div>
          ))}
        </section>
      </div>

      {/* Payment Modal */}
      {activePaymentModal && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl afh-card overflow-hidden shadow-2xl">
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
                    Preparing {selectedMonths}-Month Elite Plan ({activeDisplayAmount})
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
