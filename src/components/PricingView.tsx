import React, { useState, useEffect } from "react";
import { 
  Shield, CheckCircle, ArrowRight, Zap, Crown, 
  Clock, X, Lock, Sparkles, HelpCircle, ChevronDown, ChevronUp, AlertCircle
} from "lucide-react";
import { motion } from "motion/react";
import { useApp, checkIsUserPremium } from "../context/AppContext";
import { getFirebaseIdToken } from "../lib/firebase";
import { launchPaystackCheckout } from "../utils/paystackCheckout";
import { getNativePlatform, isCapacitorNative } from "../platform/apiClient";
import { GymPageBackdrop, GymHeroBackdrop } from "./GymBackgroundStage";
import {
  getNativeStoreOfferings,
  isNativeIapConfigured,
  type NativeBillingPlan,
  type NativeOfferingPackageInfo
} from "../platform/nativeBilling";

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

  const [selectedPlan, setSelectedPlan] = useState<"monthly" | "volume" | "annual">("volume");
  const [selectedMonths, setSelectedMonths] = useState(3);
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
    const reason = localStorage.getItem("fit_upgrade_reason");
    if (reason) {
      setUpgradeReason(reason);
    }
    if (nativeIapReady) {
      getNativeStoreOfferings(user?.uid).then((offerings) => {
        if (offerings && Object.keys(offerings).length > 0) {
          setNativeOfferings(offerings);
        }
      }).catch(() => {});
    }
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

  const handleInitiatePayment = async (plan: "monthly" | "yearly" | "multi", customMonths?: number) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    
    setCheckoutError(null);
    setRestoreFeedback(null);
    setActivePaymentModal(plan);
    setSubmittingPlan(plan);

    // Native App Store (StoreKit) / Google Play Billing flow when configured for native release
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
          setView("dashboard");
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

    const activeMonths = customMonths || (plan === "multi" ? selectedMonths : undefined);

    try {
      const idToken = await getFirebaseIdToken().catch(() => null);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }

      // 1. Initialize checkout session securely on the backend server
      const res = await fetch("/api/payments/initialize", {
        method: "POST",
        headers,
        body: JSON.stringify({
          plan,
          email: user.email,
          userId: user.uid,
          months: activeMonths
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
      setCheckoutError(err.message || "Failed to initialize secure checkout. Please try again or contact support.");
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
          ? "App Store Restore activates once RevenueCat StoreKit keys are added to your native build."
          : "Google Play Restore activates once RevenueCat Billing keys are added to your native build."
      );
      return;
    }
    setIsRestoringPurchases(true);
    try {
      const result = await syncNativeIapSubscription({ restoreOnly: true });
      if (result.restored) {
        setRestoreFeedback("Previous store subscription restored and unlocked!");
      } else {
        setRestoreFeedback("No active App Store or Google Play subscription was found for this account.");
      }
    } catch (err: any) {
      setCheckoutError(err?.message || "Failed to restore store purchases.");
    } finally {
      setIsRestoringPurchases(false);
    }
  };

  const selectedNativeKey: NativeBillingPlan =
    selectedPlan === "monthly" ? "monthly" : selectedPlan === "annual" ? "yearly" : "multi";
  const activeNativeOffering = nativeIapReady ? nativeOfferings[selectedNativeKey] : undefined;

  const getDueTodayAmount = () => {
    if (selectedPlan === "monthly") return (nativeIapReady && nativeOfferings.monthly?.priceString) || "₦19,999";
    if (selectedPlan === "annual") return (nativeIapReady && nativeOfferings.yearly?.priceString) || "₦215,989";
    if (nativeIapReady && nativeOfferings.multi?.priceString) return nativeOfferings.multi.priceString;
    if (selectedMonths === 2) return "₦35,999";
    if (selectedMonths === 3) return "₦49,999";
    if (selectedMonths === 4) return "₦63,999";
    if (selectedMonths === 5) return "₦77,999";
    if (selectedMonths === 6) return "₦89,999";
    return "₦49,999";
  };

  const getModalPayableAmount = (planModal: string | null) => {
    if (planModal === "yearly") return (nativeIapReady && nativeOfferings.yearly?.priceString) || "₦215,989";
    if (planModal === "multi") {
      if (nativeIapReady && nativeOfferings.multi?.priceString) return nativeOfferings.multi.priceString;
      if (selectedMonths === 2) return "₦35,999";
      if (selectedMonths === 3) return "₦49,999";
      if (selectedMonths === 4) return "₦63,999";
      if (selectedMonths === 5) return "₦77,999";
      return "₦89,999";
    }
    return (nativeIapReady && nativeOfferings.monthly?.priceString) || "₦19,999";
  };

  const getSubtotalAmount = () => {
    if (selectedPlan === "monthly") return "₦19,999";
    if (selectedPlan === "annual") return "₦239,988";
    return `₦${(19999 * selectedMonths).toLocaleString()}`;
  };

  const getDiscountAmount = () => {
    if (selectedPlan === "monthly") return "₦0";
    if (selectedPlan === "annual") return "-₦23,999 (10% Off)";
    if (selectedMonths === 2) return "-₦3,999 (10% Off)";
    if (selectedMonths === 3) return "-₦9,998 (17% Off)";
    if (selectedMonths === 4) return "-₦15,997 (20% Off)";
    if (selectedMonths === 5) return "-₦21,996 (22% Off)";
    if (selectedMonths === 6) return "-₦29,995 (25% Off)";
    return "₦0";
  };

  const faqsList = [
    {
      q: "What is the difference between Free and Premium memberships?",
      a: "Free members have access to basic bodyweight movements and sample routines. Premium members unlock our full 1,200+ scientific exercise library with 0.5x Slow-Motion kinetic breakdowns, 3s eccentric tempo coaching, AI kinesiology calibrations, 90-Day Transformation Challenges, and personalized macronutrient matrices."
    },
    nativeIapReady
      ? {
          q: "How do App Store and Google Play subscriptions renew and cancel?",
          a: "Store subscriptions renew automatically at the end of each billing period unless auto-renew is turned off at least 24 hours before renewal. You can manage or cancel anytime from your Apple ID Account Settings or Google Play Subscriptions."
        }
      : {
          q: "How does the flexible multi-month volume discount work?",
          a: "You choose your exact commitment from 2 to 6 months upfront. The longer the duration, the greater the compounding discount (up to 25% off the standard monthly rate), with zero hidden recurring fees or cancellation lock-ins."
        },
    nativeIapReady
      ? {
          q: "How are store payments secured and restored on a new device?",
          a: "All native purchases are processed directly through Apple App Store (StoreKit) or Google Play Billing. If you reinstall the app or switch phones, tap 'Restore Purchases' on the Pricing screen while signed into the same store account."
        }
      : {
          q: "Is Paystack payment secure and encrypted?",
          a: "Yes. All transactions are routed directly through Paystack with bank-grade 256-bit SSL encryption. We never store or view your debit/credit card or banking credentials."
        },
    {
      q: "Can I renew or upgrade my plan before it expires?",
      a: "Yes! If you are already a member, renewing or purchasing another tier adds the new duration directly on top of your existing expiration date without losing any active days."
    },
    {
      q: "What is your 14-day refund guarantee?",
      a: nativeIapReady
        ? "Web purchases carry our 14-day refund promise. Purchases completed via Apple App Store or Google Play follow Apple or Google store refund policies directly."
        : "If you join AlexFitnessHub Premium and feel the kinesiology guides, nutritional systems, or AI calibrations haven't significantly elevated your workouts, contact us within 14 days for a prompt, hassle-free reimbursement."
    }
  ];

  return (
    <div className="min-h-screen bg-transparent text-[#171717] dark:text-white pb-24">
      <GymPageBackdrop />
      {/* Hero Header Section */}
      <div className="bg-gradient-to-b from-[#121216] via-black to-black text-white pt-12 pb-20 px-4 sm:px-6 lg:px-8 border-b border-[#E5E5E5] dark:border-neutral-800 relative overflow-hidden">
        <GymHeroBackdrop opacityClassName="opacity-30" overlayClassName="bg-gradient-to-b from-[#121216]/85 via-black/75 to-black" />
        <div className="absolute top-0 right-0 w-96 h-96 bg-[#E53935]/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-4xl mx-auto text-center space-y-4 relative z-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-[#D4AF37] text-[10px] font-mono font-black uppercase tracking-widest">
            <Crown className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>MEMBERSHIP TIERS</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-display font-black tracking-tight uppercase text-white">
            CHOOSE YOUR <span className="text-[#E53935]">TRAINING TIER</span>
          </h1>

          <p className="text-xs sm:text-base text-neutral-300 max-w-2xl mx-auto leading-relaxed font-sans">
            Unlock the entire AlexFitnessHub ecosystem with premium slow-mo kinesiologist guides, macro calculations, and unlimited AI Coach calibrations.
          </p>

          {/* Active Subscription Status Callout if User is Already Premium */}
          {isPremium && user && (
            <div className="mt-6 p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 max-w-lg mx-auto flex items-center justify-between gap-4 text-left">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-emerald-500 text-black font-black">
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-black uppercase text-emerald-400">
                    Active Premium Athlete
                  </h4>
                  <p className="text-[11px] text-neutral-300 font-sans">
                    Expires: {user.subscriptionExpiry ? new Date(user.subscriptionExpiry).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "Active Unlimited"}
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-mono font-bold uppercase bg-emerald-500/20 text-emerald-300 px-2.5 py-1 rounded-lg">
                Tier Verified
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Main Pricing Matrix Section */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-8 relative z-20">
        
        {/* Dynamic Upgrade Reason Callout Banner for redirected users */}
        {upgradeReason && !isPremium && (
          <div className="mb-8 p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-[#E53935] via-[#D32F2F] to-[#B71C1C] text-white shadow-xl flex items-center justify-between gap-4 max-w-2xl mx-auto border border-red-400/50">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-2.5 rounded-xl bg-black/30 text-white shrink-0 shadow-inner">
                <Crown className="w-5 h-5 text-[#D4AF37]" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs sm:text-sm font-black uppercase tracking-tight truncate">
                  Upgrade to Unlock {upgradeReason}
                </h4>
                <p className="text-[11px] sm:text-xs text-red-100 mt-0.5">
                  Exclusive premium training program. Select a plan below to activate instant full access!
                </p>
              </div>
            </div>
            <button
              onClick={() => {
                localStorage.removeItem("fit_upgrade_reason");
                setUpgradeReason(null);
              }}
              className="p-1.5 rounded-lg bg-black/20 hover:bg-black/40 text-white transition-colors shrink-0 cursor-pointer"
              title="Dismiss banner"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Plan Category Quick Selection Tabs */}
        <div className="flex flex-wrap justify-center gap-2 max-w-xl mx-auto mb-10 p-1.5 bg-white dark:bg-[#121216] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 shadow-lg">
          <button
            onClick={() => setSelectedPlan("monthly")}
            className={`flex-1 min-w-[130px] min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-sans font-black uppercase tracking-wider transition-all duration-300 cursor-pointer ${
              selectedPlan === "monthly"
                ? "bg-[#E53935] text-white shadow-md"
                : "text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white bg-transparent"
            }`}
          >
            Monthly Starter
          </button>
          <button
            onClick={() => setSelectedPlan("volume")}
            className={`flex-1 min-w-[130px] min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-sans font-black uppercase tracking-wider transition-all duration-300 cursor-pointer ${
              selectedPlan === "volume"
                ? "bg-[#E53935] text-white shadow-md"
                : "text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white bg-transparent"
            }`}
          >
            2-6 Mo. Volume Selection
          </button>
          <button
            onClick={() => setSelectedPlan("annual")}
            className={`flex-1 min-w-[130px] min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-sans font-black uppercase tracking-wider transition-all duration-300 cursor-pointer ${
              selectedPlan === "annual"
                ? "bg-[#D4AF37] text-black shadow-md"
                : "text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white bg-transparent"
            }`}
          >
            VIP Elite Club (Annual)
          </button>
        </div>

        {/* 3-Tier Grid */}
        <div className="grid md:grid-cols-3 gap-8 items-stretch max-w-6xl mx-auto mb-12">
          
          {/* TIER 1: MONTHLY */}
          <motion.div 
            whileHover={{ y: -4 }}
            onClick={() => setSelectedPlan("monthly")}
            className={`p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#121216] border flex flex-col justify-between cursor-pointer transition-all duration-300 relative shadow-lg ${
              selectedPlan === "monthly" 
                ? "border-2 border-[#E53935] ring-4 ring-[#E53935]/15 shadow-2xl" 
                : "border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
            }`}
          >
            <div className="text-left">
              <span className="text-[9px] font-sans font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#444444] dark:text-neutral-300">
                MONTHLY STARTER
              </span>
              <div className="mt-4">
                <span className="text-3xl font-display font-black text-[#171717] dark:text-white">
                  {(nativeIapReady && nativeOfferings.monthly?.priceString) || "₦19,999"}
                </span>
                <span className="text-[#666666] dark:text-neutral-400 text-[10px] ml-1">/ 1 Month</span>
              </div>
              <p className="text-[11px] text-[#555555] dark:text-neutral-400 mt-3 leading-relaxed font-sans font-medium">
                Full 1-month Premium Athlete access with unhindered workouts, slow-mo guides, and AI coaching.
              </p>
              <div className="mt-5 border-t border-[#E5E5E5] dark:border-neutral-800 pt-4 space-y-2.5 text-[11px] text-[#333333] dark:text-neutral-200 font-medium">
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-3.5 h-3.5 text-[#E53935] shrink-0" />
                  Complete 1,200+ Exercise Library
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-3.5 h-3.5 text-[#E53935] shrink-0" />
                  Interactive Calorie Calibrator
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-3.5 h-3.5 text-[#E53935] shrink-0" />
                  HD Slow-Mo Biomechanics & Eccentrics
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-3.5 h-3.5 text-[#E53935] shrink-0" />
                  Unlimited AI Coach Calibrations
                </div>
              </div>
            </div>
            <div className="mt-6">
              <button
                type="button"
                disabled={submittingPlan !== null}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPlan("monthly");
                  handleInitiatePayment("monthly", 1);
                }}
                className={`w-full min-h-[44px] py-3 text-center font-sans font-black text-xs uppercase tracking-wider rounded-xl transition-all duration-200 cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 ${
                  selectedPlan === "monthly"
                    ? "bg-[#E53935] hover:bg-[#D32F2F] text-white shadow-md"
                    : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white hover:bg-[#E53935] hover:text-white border border-[#E5E5E5] dark:border-neutral-700 hover:border-[#E53935]"
                }`}
              >
                {submittingPlan === "monthly" ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    <span>PROCESSING...</span>
                  </>
                ) : (
                  <>
                    <span>SELECT PLAN</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </motion.div>

          {/* TIER 2: VOLUME SELECTION (2 - 6 Months) */}
          <motion.div 
            whileHover={{ y: -4 }}
            onClick={() => setSelectedPlan("volume")}
            className={`p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#121216] border flex flex-col justify-between cursor-pointer transition-all duration-300 relative shadow-lg ${
              selectedPlan === "volume" 
                ? "border-2 border-[#E53935] ring-4 ring-[#E53935]/15 shadow-2xl" 
                : "border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
            }`}
          >
            <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#E53935] text-white text-[8px] font-sans font-black uppercase tracking-wider px-3 py-1 rounded-full z-10 shadow-sm">
              POPULAR VOLUME CHOICE
            </div>
            <div className="text-left">
              <span className="text-[9px] font-sans font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#E53935]/15 border border-[#E53935]/30 text-[#E53935]">
                FLEXIBLE VOLUME
              </span>
              
              {/* Dynamic Price Display */}
              <div className="mt-4">
                <span className="text-3xl font-display font-black text-[#171717] dark:text-white">
                  {nativeIapReady && nativeOfferings.multi?.priceString ? (
                    nativeOfferings.multi.priceString
                  ) : (
                    <>
                      {selectedMonths === 2 && "₦35,999"}
                      {selectedMonths === 3 && "₦49,999"}
                      {selectedMonths === 4 && "₦63,999"}
                      {selectedMonths === 5 && "₦77,999"}
                      {selectedMonths === 6 && "₦89,999"}
                    </>
                  )}
                </span>
                <span className="text-[#666666] dark:text-neutral-400 text-[10px] ml-1">
                  / {nativeIapReady ? "3 Months" : `${selectedMonths} Months`}
                </span>
                
                {/* Saving Badge */}
                <div className="mt-1">
                  <span className="text-[10px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-mono font-bold px-2 py-0.5 rounded inline-block">
                    {nativeIapReady ? (
                      "Quarterly Store Plan · Best Value"
                    ) : (
                      <>
                        {selectedMonths === 2 && "Save ₦3,999 (10% Off)"}
                        {selectedMonths === 3 && "Save ₦9,998 (17% Off)"}
                        {selectedMonths === 4 && "Save ₦15,997 (20% Off)"}
                        {selectedMonths === 5 && "Save ₦21,996 (22% Off)"}
                        {selectedMonths === 6 && "Save ₦29,995 (25% Off)"}
                      </>
                    )}
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-[#555555] dark:text-neutral-400 mt-3 leading-relaxed font-sans font-medium">
                {nativeIapReady
                  ? "Quarterly 3-month store subscription with full coaching programs, biomechanics playback, and nutrition calibration."
                  : "Unlock dynamic, high-volume duration plans with compounding package savings to match your exact transformation goal."}
              </p>

              {/* Interactive Dynamic Controls (Paystack Multi-Month Duration Selector) */}
              {!nativeIapReady && (
                <div className="mt-4 p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                  <span className="text-[9px] font-sans font-extrabold text-[#666666] dark:text-neutral-400 uppercase block tracking-wider text-center">
                    SELECT COMMITMENT DURATION
                  </span>
                  
                  {/* Row of Buttons */}
                  <div className="grid grid-cols-5 gap-1.5">
                    {[2, 3, 4, 5, 6].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedMonths(m);
                          setSelectedPlan("volume");
                        }}
                        className={`py-2 min-h-[40px] rounded-xl text-xs font-sans font-black transition-all cursor-pointer ${
                          selectedMonths === m && selectedPlan === "volume"
                            ? "bg-[#E53935] text-white shadow-sm scale-105"
                            : "bg-white dark:bg-[#0B0B0F] text-[#333333] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                        }`}
                      >
                        {m}M
                      </button>
                    ))}
                  </div>

                  {/* Range Slider */}
                  <div className="pt-1.5">
                    <input
                      type="range"
                      min="2"
                      max="6"
                      value={selectedMonths}
                      onChange={(e) => {
                        setSelectedMonths(parseInt(e.target.value));
                        setSelectedPlan("volume");
                      }}
                      className="w-full accent-[#E53935] cursor-pointer bg-[#E5E5E5] dark:bg-neutral-800 h-1.5 rounded-lg appearance-none"
                    />
                    <div className="flex justify-between text-[8px] font-mono font-bold text-[#777777] dark:text-neutral-500 mt-1">
                      <span>2 MO</span>
                      <span>3 MO</span>
                      <span>4 MO</span>
                      <span>5 MO</span>
                      <span>6 MO</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="mt-5 border-t border-[#E5E5E5] dark:border-neutral-800 pt-4 space-y-2.5 text-[11px] text-[#333333] dark:text-neutral-200 font-medium">
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-3.5 h-3.5 text-[#E53935] shrink-0" />
                  All 8 Flagship Structured Programs
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-3.5 h-3.5 text-[#E53935] shrink-0" />
                  Interactive Calorie & Macro Matrix
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-3.5 h-3.5 text-[#E53935] shrink-0" />
                  HD slow-mo guides & 3s Eccentric coaching
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-3.5 h-3.5 text-[#E53935] shrink-0" />
                  Full Biometrics Tracking & Progress Reports
                </div>
              </div>
            </div>
            <div className="mt-6">
              <button
                type="button"
                disabled={submittingPlan !== null}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPlan("volume");
                  handleInitiatePayment("multi", selectedMonths);
                }}
                className={`w-full min-h-[44px] py-3 text-center font-sans font-black text-xs uppercase tracking-wider rounded-xl transition-all duration-200 cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 ${
                  selectedPlan === "volume"
                    ? "bg-[#E53935] hover:bg-[#D32F2F] text-white shadow-md"
                    : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white hover:bg-[#E53935] hover:text-white border border-[#E5E5E5] dark:border-neutral-700 hover:border-[#E53935]"
                }`}
              >
                {submittingPlan === "multi" ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    <span>PROCESSING...</span>
                  </>
                ) : (
                  <>
                    <span>SELECT PLAN ({nativeIapReady ? "3M" : `${selectedMonths}M`})</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </motion.div>

          {/* TIER 3: ANNUAL PLAN */}
          <motion.div 
            whileHover={{ y: -4 }}
            onClick={() => setSelectedPlan("annual")}
            className={`p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#121216] border flex flex-col justify-between cursor-pointer transition-all duration-300 relative shadow-lg ${
              selectedPlan === "annual" 
                ? "border-2 border-[#D4AF37] ring-4 ring-[#D4AF37]/15 shadow-2xl" 
                : "border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
            }`}
          >
            <div className="absolute -top-3 right-4 bg-[#D4AF37] text-black text-[8px] font-sans font-black uppercase tracking-wider px-2.5 py-1 rounded-full z-10 shadow-sm">
              MAXIMUM SAVINGS (10% OFF)
            </div>
            <div className="text-left">
              <span className="text-[9px] font-sans font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-[#9A7B1C] dark:text-[#D4AF37] font-extrabold">
                VIP ELITE CLUB
              </span>
              <div className="mt-4">
                <span className="text-3xl font-display font-black text-[#171717] dark:text-white">
                  {(nativeIapReady && nativeOfferings.yearly?.priceString) || "₦215,989"}
                </span>
                <span className="text-[#666666] dark:text-neutral-400 text-[10px] ml-1">/ 12 Months</span>
              </div>
              <p className="text-[11px] text-[#555555] dark:text-neutral-400 mt-3 leading-relaxed font-sans font-medium">
                Uncapped 365-day premium access for serious athletes establishing permanent high physical performance.
              </p>
              <div className="mt-5 border-t border-[#E5E5E5] dark:border-neutral-800 pt-4 space-y-2.5 text-[11px] text-[#333333] dark:text-neutral-200 font-medium">
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-3.5 h-3.5 text-[#9A7B1C] dark:text-[#D4AF37] shrink-0" />
                  Complete 1,200+ Exercise Video Vault
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-3.5 h-3.5 text-[#9A7B1C] dark:text-[#D4AF37] shrink-0" />
                  All Current & Future Curriculums
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-3.5 h-3.5 text-[#9A7B1C] dark:text-[#D4AF37] shrink-0" />
                  Unlimited AI Kinesiology Coach Chats
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle className="w-3.5 h-3.5 text-[#9A7B1C] dark:text-[#D4AF37] shrink-0" />
                  VIP Digital Onboarding & Priority Sync
                </div>
              </div>
            </div>
            <div className="mt-6">
              <button
                type="button"
                disabled={submittingPlan !== null}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPlan("annual");
                  handleInitiatePayment("yearly");
                }}
                className={`w-full min-h-[44px] py-3 text-center font-sans font-black text-xs uppercase tracking-wider rounded-xl transition-all duration-200 cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 ${
                  selectedPlan === "annual"
                    ? "bg-[#D4AF37] hover:bg-[#F4D06F] text-black shadow-md"
                    : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#9A7B1C] dark:text-[#D4AF37] hover:bg-[#D4AF37] hover:text-black border border-[#D4AF37]/40"
                }`}
              >
                {submittingPlan === "yearly" ? (
                  <>
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    <span>PROCESSING...</span>
                  </>
                ) : (
                  <>
                    <span>SELECT PLAN (12M VIP)</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </motion.div>

        </div>

        {/* Dynamic Billing Summary & Secure Checkout Panel */}
        <div className="grid lg:grid-cols-12 gap-8 items-start max-w-6xl mx-auto mb-16 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 p-6 sm:p-8 shadow-2xl">
          
          {/* Left: Premium Benefits Checklist */}
          <div className="lg:col-span-7 space-y-6 text-left">
            <div>
              <h3 className="text-lg font-display font-black text-[#171717] dark:text-white uppercase flex items-center gap-2">
                <Crown className="w-5 h-5 text-[#D4AF37]" />
                Premium Elite Athlete Benefits
              </h3>
              <p className="text-xs text-[#666666] dark:text-neutral-400 mt-1 font-sans">
                Here is why upgrading to premium makes your physical transformation rapid and predictable:
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 text-xs font-medium text-[#444444] dark:text-neutral-300">
              <div className="space-y-3">
                <div className="flex gap-2.5 items-start">
                  <Zap className="w-4 h-4 text-[#E53935] shrink-0 mt-0.5" />
                  <span><strong className="text-[#171717] dark:text-white">1,200+ Guides</strong>: Anatomical, high-contrast, looping video loops.</span>
                </div>
                <div className="flex gap-2.5 items-start">
                  <Zap className="w-4 h-4 text-[#E53935] shrink-0 mt-0.5" />
                  <span><strong className="text-[#171717] dark:text-white">0.5x Slow-Motion</strong>: Complete biomechanical visual form feedback.</span>
                </div>
                <div className="flex gap-2.5 items-start">
                  <Zap className="w-4 h-4 text-[#E53935] shrink-0 mt-0.5" />
                  <span><strong className="text-[#171717] dark:text-white">3s Eccentric Coaching</strong>: Maximum muscle fiber tension recruitment.</span>
                </div>
              </div>
              <div className="space-y-3">
                <div className="flex gap-2.5 items-start">
                  <Zap className="w-4 h-4 text-[#E53935] shrink-0 mt-0.5" />
                  <span><strong className="text-[#171717] dark:text-white">AI Nutrition Matrix</strong>: High protein staple foods & macros calibration.</span>
                </div>
                <div className="flex gap-2.5 items-start">
                  <Zap className="w-4 h-4 text-[#E53935] shrink-0 mt-0.5" />
                  <span><strong className="text-[#171717] dark:text-white">Continuous AI Coach</strong>: Direct 24/7 access to live kinesiology advice.</span>
                </div>
                <div className="flex gap-2.5 items-start">
                  <Zap className="w-4 h-4 text-[#E53935] shrink-0 mt-0.5" />
                  <span><strong className="text-[#171717] dark:text-white">Athlete Performance Desk</strong>: Persistent weight trajectory & habit tracking.</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Dynamic Billing Summary & Paystack Action */}
          <div className="lg:col-span-5 bg-[#F7F7F7] dark:bg-[#18181D] rounded-2xl p-6 border border-[#E5E5E5] dark:border-neutral-800 space-y-4 text-left">
            <div>
              <span className="text-[9px] font-mono font-black text-emerald-700 dark:text-emerald-400 bg-emerald-500/15 px-2.5 py-1 rounded-md uppercase">
                ✓ SECURE SUBSCRIPTION CHECKOUT
              </span>
              <h4 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase mt-2.5">
                Billing Summary
              </h4>
            </div>

            {/* Dynamic Summary Values */}
            <div className="space-y-2.5 border-b border-[#E5E5E5] dark:border-neutral-800 pb-4 text-xs font-semibold text-[#555555] dark:text-neutral-400">
              <div className="flex justify-between">
                <span>Selected Plan:</span>
                <span className="text-[#171717] dark:text-white font-extrabold uppercase">
                  {selectedPlan === "monthly" && "Monthly Starter (1 Month)"}
                  {selectedPlan === "volume" &&
                    (nativeIapReady ? "Quarterly Volume (3 Months)" : `Volume Selection (${selectedMonths} Months)`)}
                  {selectedPlan === "annual" && "VIP Elite Club (12 Months)"}
                </span>
              </div>
              {!activeNativeOffering?.priceString && (
                <>
                  <div className="flex justify-between">
                    <span>Subtotal Cost:</span>
                    <span className="line-through text-[#888888] dark:text-neutral-500">
                      {getSubtotalAmount()}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                    <span>Package Discount:</span>
                    <span className="font-bold">
                      {getDiscountAmount()}
                    </span>
                  </div>
                </>
              )}
              <div className="flex justify-between text-[#171717] dark:text-white text-sm font-black pt-2 border-t border-dashed border-[#D5D5D5] dark:border-neutral-700">
                <span>DUE TODAY:</span>
                <span className="text-base text-[#E53935]">
                  {getDueTodayAmount()}
                </span>
              </div>
            </div>

            {/* Payment Gateway Notice */}
            <div className="flex items-center gap-2.5 bg-emerald-500/10 p-3 rounded-xl border border-emerald-500/20 text-[10px] text-emerald-800 dark:text-emerald-200 font-medium">
              <Shield className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                {nativeIapReady
                  ? nativePlatform === "ios"
                    ? "Billed securely through your Apple ID via App Store In-App Purchase. Manage or cancel anytime in iOS Settings."
                    : "Billed securely through Google Play Billing. Manage or cancel anytime in Google Play Subscriptions."
                  : "Billed securely via Paystack. Your details are encrypted with bank-level protocol protections. Premium benefits activate instantly upon completion."}
              </span>
            </div>

            {/* Checkout CTA */}
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => {
                if (selectedPlan === "monthly") {
                  handleInitiatePayment("monthly", 1);
                } else if (selectedPlan === "volume") {
                  handleInitiatePayment("multi", selectedMonths);
                } else if (selectedPlan === "annual") {
                  handleInitiatePayment("yearly");
                }
              }}
              disabled={submittingPlan !== null}
              className="w-full min-h-[48px] py-4 bg-[#E53935] hover:bg-[#D32F2F] text-white font-sans font-black text-xs uppercase tracking-wider rounded-xl transition shadow-lg flex items-center justify-center gap-2 cursor-pointer border-0 disabled:opacity-50"
            >
              {submittingPlan ? (
                <span className="flex items-center gap-2">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>{nativeIapReady ? "CONTACTING STORE BILLING..." : "CONTACTING PAYSTACK GATEWAY..."}</span>
                </span>
              ) : (
                <>
                  <span>
                    {nativeIapReady
                      ? nativePlatform === "ios"
                        ? "SUBSCRIBE WITH APPLE PAY / STORE"
                        : "SUBSCRIBE WITH GOOGLE PLAY"
                      : "ACTIVATE PREMIUM ACCESS NOW"}
                  </span>
                  <ArrowRight className="w-4 h-4 text-white" />
                </>
              )}
            </motion.button>

            {isNativeDevice && (
              <button
                type="button"
                onClick={handleRestoreStorePurchases}
                disabled={isRestoringPurchases}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-white dark:bg-[#0B0B0F] hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 font-sans font-bold text-[11px] uppercase tracking-wider transition cursor-pointer disabled:opacity-50"
              >
                {isRestoringPurchases
                  ? "Restoring Store Purchases..."
                  : nativePlatform === "ios"
                    ? "Restore App Store Purchases"
                    : "Restore Google Play Purchases"}
              </button>
            )}

            {restoreFeedback && (
              <div className="p-3 rounded-xl bg-white dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-neutral-200 text-[11px] font-semibold">
                {restoreFeedback}
              </div>
            )}

            {checkoutError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-[#E53935]/40 text-red-700 dark:text-red-300 text-[11px] font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-[#E53935]" />
                <span>{checkoutError}</span>
              </div>
            )}
          </div>

        </div>

        {/* Pricing Feature Comparison Grid */}
        <div className="max-w-5xl mx-auto mb-16 space-y-4 text-center">
          <span className="text-[10px] font-mono font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase tracking-widest block">
            DETAILED PROTOCOL COMPARISON
          </span>
          <h3 className="text-xl sm:text-2xl font-display font-black uppercase text-[#171717] dark:text-white">
            FREE ATHLETE VS. PREMIUM ELITE
          </h3>
          <div className="overflow-x-auto rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 shadow-lg bg-white dark:bg-[#121216] text-[#333333] dark:text-neutral-200 text-xs text-left">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-[#F7F7F7] dark:bg-[#18181D] text-[#555555] dark:text-neutral-400 font-sans font-bold uppercase tracking-wider border-b border-[#E5E5E5] dark:border-neutral-800">
                  <th className="p-4">FEATURING PROTOCOLS</th>
                  <th className="p-4 text-center">FREE ATHLETE</th>
                  <th className="p-4 text-center text-[#E53935] font-black">PREMIUM ELITE ATHLETE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5] dark:divide-neutral-800 font-medium">
                <tr>
                  <td className="p-4 font-bold text-[#171717] dark:text-white">1,200+ Visual Exercise Database</td>
                  <td className="p-4 text-center text-[#666666] dark:text-neutral-400">Basic Guides Only</td>
                  <td className="p-4 text-center text-emerald-600 dark:text-emerald-400 font-bold">✓ Unrestricted Access</td>
                </tr>
                <tr>
                  <td className="p-4 font-bold text-[#171717] dark:text-white">0.5x Slow-Motion Biomechanics</td>
                  <td className="p-4 text-center text-[#777777] dark:text-neutral-500">❌ Locked</td>
                  <td className="p-4 text-center text-emerald-600 dark:text-emerald-400 font-bold">✓ Complete Loop Playback</td>
                </tr>
                <tr>
                  <td className="p-4 font-bold text-[#171717] dark:text-white">3s Eccentric & Slow-Negative Guides</td>
                  <td className="p-4 text-center text-[#777777] dark:text-neutral-500">❌ Locked</td>
                  <td className="p-4 text-center text-emerald-600 dark:text-emerald-400 font-bold">✓ All Movements Enabled</td>
                </tr>
                <tr>
                  <td className="p-4 font-bold text-[#171717] dark:text-white">AI Progressive Nutrient Calibrator</td>
                  <td className="p-4 text-center text-[#666666] dark:text-neutral-400">Standard Calculator</td>
                  <td className="p-4 text-center text-emerald-600 dark:text-emerald-400 font-bold">✓ Daily Micro-Adjustments</td>
                </tr>
                <tr>
                  <td className="p-4 font-bold text-[#171717] dark:text-white">Uncapped Live AI Coach Chat</td>
                  <td className="p-4 text-center text-[#777777] dark:text-neutral-500">❌ Locked</td>
                  <td className="p-4 text-center text-emerald-600 dark:text-emerald-400 font-bold">✓ Unlimited Calibrations</td>
                </tr>
                <tr>
                  <td className="p-4 font-bold text-[#171717] dark:text-white">Transformation Progress Dashboard</td>
                  <td className="p-4 text-center text-[#777777] dark:text-neutral-500">❌ Locked</td>
                  <td className="p-4 text-center text-emerald-600 dark:text-emerald-400 font-bold">✓ Persistent Logs & Milestones</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* 100% Risk-Free 14-Day Refund Guarantee Callout */}
        <div className="max-w-xl mx-auto p-6 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-center flex flex-col items-center shadow-lg mb-20">
          <Shield className="w-10 h-10 text-[#9A7B1C] dark:text-[#D4AF37] mb-3" />
          <h4 className="text-sm font-sans font-black uppercase tracking-wider text-[#171717] dark:text-white">
            100% Risk-Free 14-Day Refund Promise
          </h4>
          <p className="text-xs text-[#555555] dark:text-neutral-400 mt-2 leading-relaxed font-sans max-w-md">
            Try AlexFitnessHub Premium with total peace of mind. If our workout tracking or AI kinesiology coaching does not upgrade your daily routine, request reimbursement within 14 days for rapid, secure processing.
          </p>
        </div>

        {/* FAQ Accordion Section */}
        <div className="max-w-3xl mx-auto space-y-4 text-left">
          <div className="text-center space-y-2 mb-8">
            <span className="text-[10px] font-mono font-black uppercase text-[#E53935] tracking-widest">
              COMMON INQUIRIES
            </span>
            <h3 className="text-2xl font-display font-black uppercase text-[#171717] dark:text-white">
              MEMBERSHIP & BILLING FAQS
            </h3>
          </div>

          {faqsList.map((item, idx) => (
            <div 
              key={idx} 
              className="overflow-hidden rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#121216] shadow-xs"
            >
              <button
                type="button"
                onClick={() => setOpenFAQ(openFAQ === idx ? null : idx)}
                className="w-full text-left p-5 flex items-center justify-between gap-4 font-sans font-bold text-[#171717] dark:text-white text-xs uppercase cursor-pointer"
              >
                <span>{item.q}</span>
                {openFAQ === idx ? (
                  <ChevronUp className="w-4 h-4 text-[#E53935] shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#666666] dark:text-neutral-500 shrink-0" />
                )}
              </button>
              {openFAQ === idx && (
                <div className="px-5 pb-5 text-xs text-[#444444] dark:text-neutral-300 font-sans leading-relaxed border-t border-[#E5E5E5] dark:border-neutral-800 pt-3">
                  {item.a}
                </div>
              )}
            </div>
          ))}
        </div>

      </div>

      {/* Paystack Gateway Loading / Error Modal */}
      {activePaymentModal && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/80 p-4 pb-24 sm:pb-4 backdrop-blur-md overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden shadow-2xl relative text-[#171717] dark:text-white">
            
            <div className="bg-[#F7F7F7] dark:bg-[#18181D] p-5 flex items-center justify-between border-b border-[#E5E5E5] dark:border-neutral-800">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-[#E53935] fill-[#E53935]" />
                <span className="font-display font-black tracking-wider text-xs uppercase text-[#171717] dark:text-white">
                  {nativeIapReady
                    ? nativePlatform === "ios"
                      ? "APP STORE SECURE BILLING"
                      : "GOOGLE PLAY SECURE BILLING"
                    : "PAYSTACK SECURE GATEWAY"}
                </span>
              </div>
              {checkoutError && (
                <button 
                  onClick={() => {
                    setActivePaymentModal(null);
                    setSubmittingPlan(null);
                    setCheckoutError(null);
                  }} 
                  className="p-1.5 rounded-full bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-[#444444] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white transition-colors border-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            
            <div className="p-6 space-y-6 text-xs font-sans">
              {checkoutError ? (
                <div className="space-y-4 py-4 text-left">
                  <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/50 border border-[#E53935]/40 text-red-700 dark:text-red-200 leading-relaxed font-sans font-semibold">
                    <strong className="text-sm font-bold block mb-1 text-red-800 dark:text-red-300">Initialization Failed</strong>
                    {checkoutError}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActivePaymentModal(null);
                      setSubmittingPlan(null);
                      setCheckoutError(null);
                    }}
                    className="w-full min-h-[44px] py-3 bg-[#E53935] hover:bg-[#D32F2F] text-white font-sans font-bold text-xs uppercase rounded-xl transition duration-200 cursor-pointer border-0 shadow-sm"
                  >
                    Return to pricing plans
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="flex flex-col items-center justify-center space-y-4 text-center py-4">
                    <div className="h-12 w-12 animate-spin rounded-full border-4 border-[#E53935] border-t-transparent" />
                    <div className="space-y-1">
                      <h3 className="text-base font-black text-[#171717] dark:text-white tracking-tight uppercase">
                        ALEXFITNESSHUB SECURE CONSOLE
                      </h3>
                      <p className="text-[10px] text-[#666666] dark:text-neutral-400 uppercase tracking-widest font-mono font-bold">
                        {nativeIapReady
                          ? nativePlatform === "ios"
                            ? "CONNECTING TO APPLE APP STORE"
                            : "CONNECTING TO GOOGLE PLAY BILLING"
                          : "INITIALIZING PAYSTACK CHECKOUT GATEWAY"}
                      </p>
                    </div>
                  </div>
 
                  <div className="rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] p-4 border border-[#E5E5E5] dark:border-neutral-800 space-y-3 text-left shadow-xs">
                    <div className="flex justify-between items-center py-1.5 border-b border-[#E5E5E5] dark:border-neutral-800 font-mono text-[10px] text-[#666666] dark:text-neutral-400 font-bold">
                      <span>SECURE PROTOCOL</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold uppercase">● CONNECTED</span>
                    </div>
                    
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-[#666666] dark:text-neutral-400 font-mono text-[10px] uppercase font-semibold">ATHLETE:</span>
                      <span className="font-bold text-[#171717] dark:text-white">{user?.email}</span>
                    </div>
 
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-[#666666] dark:text-neutral-400 font-mono text-[10px] uppercase font-semibold">MEMBERSHIP LEVEL:</span>
                      <span className="font-bold text-[#E53935] uppercase">
                        {activePaymentModal === "yearly" 
                          ? "VIP Elite Club (12M)" 
                          : activePaymentModal === "multi" 
                          ? (nativeIapReady ? "Quarterly Volume (3M)" : `Flexible Volume (${selectedMonths}M)`) 
                          : "Monthly Starter (1M)"}
                      </span>
                    </div>
 
                    <div className="flex justify-between items-center text-xs pt-1 border-t border-[#E5E5E5] dark:border-neutral-800 font-bold text-[#171717] dark:text-white">
                      <span>TOTAL PAYABLE:</span>
                      <span className="text-sm text-[#E53935]">
                        {getModalPayableAmount(activePaymentModal)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
