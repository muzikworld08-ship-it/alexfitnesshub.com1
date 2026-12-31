import React, { useState, useEffect } from "react";
import { auth } from "./lib/firebase";
import ErrorBoundary, { SectionErrorBoundary } from "./components/ErrorBoundary";
import { AppProvider, useApp, checkIsUserPremium, isEmailAdmin } from "./context/AppContext";
import {
  doesUserNeedOnboarding,
  getPostOnboardingDestination,
  resolveAndConsumeAttemptedView,
  resolveGuardedNavigation,
  setUpgradeNoticeReason,
} from "./utils/accessControl";
import Navbar from "./components/Navbar";
import GlobalSkeletonLoader, { DashboardSkeleton, CardGridSkeleton, ListSkeleton } from "./components/SkeletonLoader";
import { WorkoutTimerProvider, useWorkoutTimer } from "./context/WorkoutTimerContext";
import { StoreProvider, useStore } from "./context/StoreContext";
import {
  PATH_TO_VIEW_MAP,
  VIEW_TO_PATH_MAP,
  isKnownView,
  isModuleShellView,
  isModuleSubRoutePath,
  resolveViewFromPath
} from "./constants/routes";
import { BRAND_CONTACTS } from "./constants/socialLinks";
import { lazyWithRetry } from "./utils/lazyWithRetry";
import { safeScrollToTop, safeStorageGet, safeStorageSet, safeStorageRemove } from "./utils/iosCompat";
import AppLoader from "./components/AppLoader";
import Logo from "./components/Logo";
import { usePullToRefresh } from "./hooks/usePullToRefresh";
import { RefreshCw, Sparkles } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { resetWorkoutFocusActive } from "./utils/workoutFocusSignal";
import { isCapacitorNative, getNativePlatform } from "./platform/apiClient";
import { exitCapacitorApp } from "./platform/nativeBridge";
import {
  consumeNextNavigationReplace,
  dismissTopOverlay,
  HARDWARE_BACK_EVENT,
  markNextNavigationReplace,
  registerOverlayBackHandler,
  REQUEST_BACK_EVENT,
} from "./utils/backNavigation";
import { getPrimaryTabIndex, useNavPreview } from "./utils/navPreview";
import { useTabSwipeNavigation } from "./hooks/useTabSwipeNavigation";
import { prefetchCoreRoutes } from "./utils/routePrefetch";

// Lazy-load secondary overlays & store modals so they don't bloat the initial entry bundle
const DailyNotificationController = lazyWithRetry(() => import("./components/DailyNotificationController"), "DailyNotificationController");
const ProductDetailModal = lazyWithRetry(() => import("./components/store/ProductDetailModal").then(m => ({ default: m.ProductDetailModal })), "ProductDetailModal");
const CartDrawer = lazyWithRetry(() => import("./components/store/CartDrawer").then(m => ({ default: m.CartDrawer })), "CartDrawer");
const CartAddedToast = lazyWithRetry(() => import("./components/store/CartAddedToast").then(m => ({ default: m.CartAddedToast })), "CartAddedToast");
const CheckoutModal = lazyWithRetry(() => import("./components/store/CheckoutModal").then(m => ({ default: m.CheckoutModal })), "CheckoutModal");
const FloatingWorkoutTimerOverlay = lazyWithRetry(() => import("./components/FloatingWorkoutTimerOverlay"), "FloatingWorkoutTimerOverlay");
const MobileBottomNav = lazyWithRetry(() => import("./components/MobileBottomNav"), "MobileBottomNav");
const ChatEdgeTab = lazyWithRetry(() => import("./components/ChatEdgeTab"), "ChatEdgeTab");
const OfflineIndicator = lazyWithRetry(() => import("./components/OfflineIndicator").then(m => ({ default: m.OfflineIndicator })), "OfflineIndicator");
const SwUpdateToast = lazyWithRetry(() => import("./components/SwUpdateToast").then(m => ({ default: m.SwUpdateToast })), "SwUpdateToast");
const InstallAppSheet = lazyWithRetry(() => import("./components/InstallAppSheet"), "InstallAppSheet");
const InstallAppPage = lazyWithRetry(() => import("./components/InstallAppPage"), "InstallAppPage");
const ForegroundNotificationToast = lazyWithRetry(() => import("./components/ForegroundNotificationToast"), "ForegroundNotificationToast");
import SocialLinksBar from "./components/SocialLinksBar";
import AppScreen from "./components/AppScreen";
const QuickInspectorModal = lazyWithRetry(() => import("./components/QuickInspectorModal"), "QuickInspectorModal");

// Lazy-load heavy views with automatic retry to drastically reduce initial bundle size and prevent chunk-load errors
const HomeView = lazyWithRetry(() => import("./components/HomeView"), "HomeView");
const EducationView = lazyWithRetry(() => import("./components/EducationView"), "EducationView");
const WorkoutLibrary = lazyWithRetry(() => import("./components/WorkoutLibrary"), "WorkoutLibrary");
const AdminWorkoutEditor = lazyWithRetry(() => import("./components/admin/AdminWorkoutEditor"), "AdminWorkoutEditor");
const CoachView = lazyWithRetry(() => import("./components/CoachView"), "CoachView");
const AdminDashboard = lazyWithRetry(() => import("./components/AdminDashboard"), "AdminDashboard");
const OnboardingWizard = lazyWithRetry(() => import("./components/OnboardingWizard"), "OnboardingWizard");
const OnboardingFlow = lazyWithRetry(() => import("./components/onboarding/OnboardingFlow"), "OnboardingFlow");
const AuthModal = lazyWithRetry(() => import("./components/AuthModal"), "AuthModal");
const AuthView = lazyWithRetry(() => import("./components/AuthView"), "AuthView");
const NutritionView = lazyWithRetry(() => import("./components/NutritionView"), "NutritionView");
const CommunityView = lazyWithRetry(() => import("./components/CommunityView"), "CommunityView");
const SuccessView = lazyWithRetry(() => import("./components/SuccessView"), "SuccessView");
const SavedExercisesView = lazyWithRetry(() => import("./components/SavedExercisesView"), "SavedExercisesView");
const WorkoutVideos = lazyWithRetry(() => import("./components/WorkoutVideos"), "WorkoutVideos");
const DailyPlanView = lazyWithRetry(() => import("./components/DailyPlanView"), "DailyPlanView");
const DashboardView = lazyWithRetry(() => import("./components/DashboardView"), "DashboardView");
const ProgressTrackerView = lazyWithRetry(() => import("./components/ProgressTrackerView"), "ProgressTrackerView");
const PaymentSuccessView = lazyWithRetry(() => import("./components/PaymentSuccessView"), "PaymentSuccessView");
const FitnessChallenges = lazyWithRetry(() => import("./components/FitnessChallenges"), "FitnessChallenges");
const BellyFatShredView = lazyWithRetry(() => import("./components/BellyFatShredView"), "BellyFatShredView");
const LifestyleFitnessAcademy = lazyWithRetry(() => import("./components/LifestyleFitnessAcademy"), "LifestyleFitnessAcademy");
const WomenConfidenceProgram = lazyWithRetry(() => import("./components/WomenConfidenceProgram"), "WomenConfidenceProgram");
const HomeWorkoutChallengeView = lazyWithRetry(() => import("./components/HomeWorkoutChallengeView"), "HomeWorkoutChallengeView");
const BodyStatsCalculatorView = lazyWithRetry(() => import("./components/BodyStatsCalculatorView"), "BodyStatsCalculatorView");
const PricingView = lazyWithRetry(() => import("./components/PricingView"), "PricingView");
const StoreView = lazyWithRetry(() => import("./components/StoreView"), "StoreView");
const ProductDetailView = lazyWithRetry(() => import("./components/ProductDetailView").then(m => ({ default: m.ProductDetailView })), "ProductDetailView");
const PremiumUpgradeModal = lazyWithRetry(() => import("./components/PremiumUpgradeModal"), "PremiumUpgradeModal");
const AdminWorkoutChallengeEngine = lazyWithRetry(() => import("./components/admin/AdminWorkoutChallengeEngine"), "AdminWorkoutChallengeEngine");
const PrintablePdfStoreView = lazyWithRetry(() => import("./components/pdf/PrintablePdfStoreView").then(m => ({ default: m.PrintablePdfStoreView })), "PrintablePdfStoreView");
const PdfProductDetailView = lazyWithRetry(() => import("./components/pdf/PdfProductDetailView").then(m => ({ default: m.PdfProductDetailView })), "PdfProductDetailView");
const PdfDownloadSuccessView = lazyWithRetry(() => import("./components/pdf/PdfDownloadSuccessView").then(m => ({ default: m.PdfDownloadSuccessView })), "PdfDownloadSuccessView");
const MyDigitalProductsView = lazyWithRetry(() => import("./components/pdf/MyDigitalProductsView").then(m => ({ default: m.MyDigitalProductsView })), "MyDigitalProductsView");
const SettingsView = lazyWithRetry(() => import("./components/SettingsView"), "SettingsView");
const ProfileView = lazyWithRetry(() => import("./components/ProfileView"), "ProfileView");
const CardioView = lazyWithRetry(() => import("./components/CardioView"), "CardioView");
const StrengthCenterView = lazyWithRetry(() => import("./components/strength/StrengthCenterView"), "StrengthCenterView");
const WorkoutsModuleView = lazyWithRetry(() => import("./components/WorkoutsModuleView"), "WorkoutsModuleView");
const CustomProgramDetailView = lazyWithRetry(() => import("./components/CustomProgramDetailView"), "CustomProgramDetailView");
const HybridWarrior180View = lazyWithRetry(() => import("./components/HybridWarrior180View"), "HybridWarrior180View");
const GenderSelectionModal = lazyWithRetry(() => import("./components/GenderSelectionModal"), "GenderSelectionModal");
const NotFoundView = lazyWithRetry(() => import("./components/NotFoundView"), "NotFoundView");
const SocialPostComposerModal = lazyWithRetry(
  () => import("./components/social/SocialPostComposerModal").then(m => ({ default: m.SocialPostComposerModal })),
  "SocialPostComposerModal"
);



function WorkoutTimerFloatingMount({ currentView }: { currentView: string }) {
  const { isActive: isTimerActive, guidedSession } = useWorkoutTimer();
  if ((!isTimerActive && !guidedSession) || currentView === "admin") return null;
  return (
    <React.Suspense fallback={null}>
      <FloatingWorkoutTimerOverlay />
    </React.Suspense>
  );
}

function FitnessAppContent() {
  const { 
    user, 
    loading, 
    profileLoaded,
    isBlockedUser, 
    authDatabaseError, 
    setAuthDatabaseError,
    currentView,
    setView,
    replaceView
  } = useApp();

  const {
    selectedProductForDetail,
    setSelectedProductForDetail,
    isCartOpen,
    setIsCartOpen,
    isCheckoutOpen,
    setIsCheckoutOpen,
    lastAddedItem
  } = useStore();
  const shouldReduceMotion = useReducedMotion();
  const isNewNavEnabled = useNavPreview();
  const [navDirection, setNavDirection] = useState<1 | -1>(1);
  const [showBackExitToast, setShowBackExitToast] = useState(false);
  const [hasOpenedCart, setHasOpenedCart] = useState(false);
  const [hasOpenedCheckout, setHasOpenedCheckout] = useState(false);
  useEffect(() => {
    if (isCartOpen) setHasOpenedCart(true);
  }, [isCartOpen]);
  useEffect(() => {
    if (isCheckoutOpen) setHasOpenedCheckout(true);
  }, [isCheckoutOpen]);
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.search.includes("contrast=")) {
      import("./utils/contrastChecker").then((m) => m.mountContrastCheckerIfRequested());
    }
  }, []);
  const [selectedPdfProductId, setSelectedPdfProductId] = useState<string>("afh-journal-weight-loss");
  const [pdfSuccessOrderId, setPdfSuccessOrderId] = useState<string>("");
  const [pdfSuccessReference, setPdfSuccessReference] = useState<string>("");

  const renderSkeletonForView = (view: string) => {
    if (["dashboard", "weekly-reports", "daily-habit-tracker", "daily-calibration-desk", "handbook", "weight-trajectory"].includes(view)) {
      return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full mt-4">
          <DashboardSkeleton />
        </div>
      );
    }
    if (["library", "saved-exercises", "workout-videos", "education"].includes(view)) {
      return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full space-y-6 mt-4">
          <div className="space-y-2 pb-4">
            <div className="h-6 w-48 rounded bg-[#E5E5E5] dark:bg-[#262626] animate-pulse" />
            <div className="h-4 w-96 max-w-full rounded bg-[#E5E5E5] dark:bg-[#262626] animate-pulse" />
          </div>
          <CardGridSkeleton count={3} />
        </div>
      );
    }
    if (["community", "challenges", "training-hub"].includes(view)) {
      return (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 w-full space-y-6 mt-4">
          <div className="space-y-2 pb-4">
            <div className="h-6 w-48 rounded bg-[#E5E5E5] dark:bg-[#262626] animate-pulse" />
            <div className="h-4 w-96 max-w-full rounded bg-[#E5E5E5] dark:bg-[#262626] animate-pulse" />
          </div>
          <ListSkeleton count={4} />
        </div>
      );
    }
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full mt-4">
        <DashboardSkeleton />
      </div>
    );
  };

  // AppLoader controls initial boot splash (min 800ms), auth restoration, and major program transitions
  const MAJOR_PROGRAM_VIEWS = React.useMemo(
    () =>
      new Set([
        "challenges",
        "training-hub",
        "immortal-90",
        "immortal_90",
        "90-day-immortal",
        "90_day_immortal",
        "home-workout-challenge",
        "180-day-challenge",
        "home-challenge",
        "women-confidence",
        "belly-fat-shred",
        "hybrid-warrior-180",
        "hybrid_warrior_180",
        "hybrid-warrior",
        "lifestyle-academy",
        "daily-plan",
        "admin",
      ]),
    []
  );
  const [isInitialBootLoader, setIsInitialBootLoader] = useState(true);
  const [isBootLoaderTimedOut, setIsBootLoaderTimedOut] = useState(false);
  const [isRouteTransitionLoader, setIsRouteTransitionLoader] = useState(false);
  const didCompleteInitialBootRef = React.useRef<boolean>(false);
  const prevMajorViewRef = React.useRef<string>(currentView);

  useEffect(() => {
    if (!loading && (!user || profileLoaded)) {
      didCompleteInitialBootRef.current = true;
      setIsInitialBootLoader(false);
    } else if (!loading) {
      setIsInitialBootLoader(false);
    }
  }, [loading, user, profileLoaded]);

  useEffect(() => {
    if (!isInitialBootLoader) return;
    const safetyTimer = window.setTimeout(() => {
      didCompleteInitialBootRef.current = true;
      setIsInitialBootLoader(false);
    }, 800);
    return () => window.clearTimeout(safetyTimer);
  }, [isInitialBootLoader]);

  const isBootBlocking =
    !didCompleteInitialBootRef.current &&
    (isInitialBootLoader || loading || Boolean(user && !profileLoaded));

  useEffect(() => {
    if (!isBootBlocking) {
      didCompleteInitialBootRef.current = true;
      return;
    }
    const hardTimeout = window.setTimeout(() => {
      didCompleteInitialBootRef.current = true;
      setIsBootLoaderTimedOut(true);
      setIsInitialBootLoader(false);
    }, 1200);
    return () => window.clearTimeout(hardTimeout);
  }, [isBootBlocking]);

  useEffect(() => {
    prevMajorViewRef.current = currentView;
    setIsRouteTransitionLoader(false);
  }, [currentView]);

  const { pullDistance, isRefreshing } = usePullToRefresh({
    enabled: currentView !== "admin",
    onRefresh: () => {
      window.dispatchEvent(new CustomEvent("afh:pull-refresh", { detail: { view: currentView } }));
      import("./utils/imageCache").then((m) => m.preloadCriticalFitnessAssets());
    },
  });

  // Warm critical media cache & prefetch core navigation chunks during idle time for instant tab switching
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    import("./utils/imageCache").then((m) => m.preloadCriticalFitnessAssets());

    const runPrefetch = () => {
      prefetchCoreRoutes();
    };

    const ric = (window as any).requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => number) | undefined;
    if (typeof ric === "function") {
      const id = ric(runPrefetch, { timeout: 2000 });
      return () => {
        try {
          (window as any).cancelIdleCallback?.(id);
        } catch {}
      };
    }
    const t = window.setTimeout(runPrefetch, 900);
    return () => window.clearTimeout(t);
  }, []);

  // Global offline-run auto-sync & restart recovery check
  const [unfinishedCardioPrompt, setUnfinishedCardioPrompt] = useState<{
    id: string;
    label: string;
    distanceKm: number;
    pointsCount: number;
  } | null>(null);

  React.useEffect(() => {
    if (!user?.uid) return;
    let cancelled = false;

    const runAutoSync = async () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      try {
        const { flushPendingCardioSyncQueue } = await import("./services/cardioService");
        const res = await flushPendingCardioSyncQueue(user.uid);
        if (res.flushedCount > 0 && typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("afh:cardio-updated"));
        }
      } catch {
        // Silent auto-retry next online/foreground transition
      }
    };

    const checkUnfinishedRun = async () => {
      try {
        const [{ loadActiveCardioDraftAsync }, { getActivityConfig }] = await Promise.all([
          import("./platform/nativeLocation"),
          import("./utils/cardioAnalytics")
        ]);
        const draft = await loadActiveCardioDraftAsync(user.uid);
        if (cancelled || !draft) return;
        setUnfinishedCardioPrompt({
          id: draft.id,
          label: getActivityConfig(draft.activityType).label,
          distanceKm: draft.distanceKm,
          pointsCount: draft.points.length
        });
      } catch {
        // ignore
      }
    };

    void runAutoSync();
    void checkUnfinishedRun();

    const onOnline = () => void runAutoSync();
    const onNativeNetwork = (ev: Event) => {
      const detail = (ev as CustomEvent<{ connected?: boolean }>).detail;
      if (detail?.connected) void runAutoSync();
    };
    const onAppState = (ev: Event) => {
      const detail = (ev as CustomEvent<{ isActive?: boolean }>).detail;
      if (detail?.isActive) {
        void runAutoSync();
      }
    };
    const onVisChange = () => {
      if (document.visibilityState === "visible") {
        void runAutoSync();
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("afh:network-status", onNativeNetwork as EventListener);
    window.addEventListener("afh:app-state-change", onAppState as EventListener);
    document.addEventListener("visibilitychange", onVisChange);
    return () => {
      cancelled = true;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("afh:network-status", onNativeNetwork as EventListener);
      window.removeEventListener("afh:app-state-change", onAppState as EventListener);
      document.removeEventListener("visibilitychange", onVisChange);
    };
  }, [user?.uid]);

  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isQuickInspectorOpen, setIsQuickInspectorOpen] = useState(false);

  useEffect(() => {
    const handleOpenInspector = () => setIsQuickInspectorOpen(true);
    window.addEventListener("afh:open-quick-inspector", handleOpenInspector);
    return () => window.removeEventListener("afh:open-quick-inspector", handleOpenInspector);
  }, []);

  // Refactored Auth Sync: Track previous uid to trigger redirect immediately on login/logout
  const prevUserUid = React.useRef<string | undefined>(undefined);
  const isInitialMount = React.useRef<boolean>(true);

  React.useEffect(() => {
    if (loading || (user && !profileLoaded)) return;
    const currentUid = user?.uid;
    const needsOnboarding = doesUserNeedOnboarding(user, profileLoaded);

    if (isInitialMount.current) {
      isInitialMount.current = false;
      prevUserUid.current = currentUid;
      if (currentUid) {
        setIsAuthOpen(false);
        const isAuthEntryView = currentView === "login" || currentView === "signin" || currentView === "signup" || currentView === "register" || currentView === "auth" || !currentView;
        if (needsOnboarding && currentView !== "onboarding" && currentView !== "start") {
          setView("onboarding");
        } else if (isAuthEntryView) {
          setView(resolveAndConsumeAttemptedView(user, "home"));
        }
      }
      return;
    }

    const previousUid = prevUserUid.current;
    prevUserUid.current = currentUid;

    // Transition: Logged out -> Logged in
    if (currentUid && !previousUid) {
      setIsAuthOpen(false);
      const isEntryOrAuthView = currentView === "home" || currentView === "login" || currentView === "signin" || currentView === "signup" || currentView === "register" || currentView === "auth" || !currentView;
      if (needsOnboarding && currentView !== "start") {
        setView("onboarding");
      } else if (isEntryOrAuthView) {
        const nextView = resolveAndConsumeAttemptedView(user, "home");
        setView(nextView);
      }
    } else if (!currentUid && previousUid) {
      // Transition: Logged in -> Logged out
      setIsAuthOpen(false);
      setView("home");
    }
  }, [user, loading, profileLoaded, currentView, setView]);

  // Handle explicit /login, /signin, /signup routing triggers and global onboarding gate
  React.useEffect(() => {
    if (loading || (user && !profileLoaded)) return;
    const needsOnboarding = doesUserNeedOnboarding(user, profileLoaded);

    if (needsOnboarding && currentView !== "onboarding" && currentView !== "start") {
      setView("onboarding");
      return;
    }

    if (currentView === "login" || currentView === "signin" || currentView === "signup" || currentView === "register" || currentView === "auth") {
      if (user) {
        setIsAuthOpen(false);
        if (needsOnboarding) {
          setView("onboarding");
        } else {
          setView(resolveAndConsumeAttemptedView(user, "home"));
        }
      } else {
        setIsAuthOpen(false);
      }
    } else if (currentView === "onboarding") {
      if (!user) {
        safeStorageSet("fit_attempted_view", "onboarding");
        setView("home");
        if (typeof window !== "undefined") {
          window.setTimeout(() => {
            window.dispatchEvent(new CustomEvent("afh:open-get-started-auth", { detail: { mode: "signup" } }));
          }, 40);
        }
      } else if (!needsOnboarding) {
        setView(getPostOnboardingDestination(user));
      }
    }
  }, [currentView, user, loading, profileLoaded, setView]);

  // Shared Route Guard for guests and free-tier users
  React.useEffect(() => {
    if (loading || (user && !profileLoaded)) return;
    const decision = resolveGuardedNavigation(currentView, user, { allowPaywallTab: true });

    if (decision.redirectedToAuth) {
      safeStorageSet("fit_attempted_view", currentView);
      setView("home");
      if (typeof window !== "undefined") {
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent("afh:open-get-started-auth", { detail: { mode: "signin" } }));
        }, 40);
      }
      return;
    }

    if (decision.redirectedToPricing && decision.gatedFeatureLabel) {
      setUpgradeNoticeReason(decision.gatedFeatureLabel);
      setPremiumModalFeatureName(decision.gatedFeatureLabel);
      setView("pricing");
    }
  }, [user, currentView, loading, profileLoaded, setView]);

  // View history stack + history index refs for browser & Capacitor back navigation
  const viewStackRef = React.useRef<string[]>([currentView]);
  const historyIndexRef = React.useRef<number>(0);
  const isNavigatingHistoryRef = React.useRef<boolean>(false);
  const didInitHistoryRef = React.useRef<boolean>(false);
  const lastBackPressTimeRef = React.useRef<number>(0);
  const exitToastTimerRef = React.useRef<number | null>(null);

  const currentViewRef = React.useRef<string>(currentView);
  const handleAppBackRef = React.useRef<() => void>(() => {});
  React.useEffect(() => {
    currentViewRef.current = currentView;
  }, [currentView]);

  // Initialize history state on mount (preserve search/query params for payment verification callbacks)
  React.useEffect(() => {
    if (typeof window !== "undefined" && window.history) {
      let bootView = currentView;
      const isBareRoot =
        (window.location.pathname === "/" || window.location.pathname === "") &&
        !window.location.search &&
        !window.location.hash;
      if (isBareRoot && bootView === "home") {
        try {
          const savedLastView =
            sessionStorage.getItem("afh_last_active_view") ||
            localStorage.getItem("afh_last_active_view") ||
            "";
          const skipRestore = new Set([
            "",
            "home",
            "login",
            "signin",
            "signup",
            "register",
            "auth",
            "onboarding",
            "start",
            "payment-success",
            "pdf-download-success",
          ]);
          if (savedLastView && !skipRestore.has(savedLastView) && isKnownView(savedLastView)) {
            bootView = savedLastView;
            setView(savedLastView);
          }
        } catch {}
      }
      const targetPath =
        isBareRoot && bootView !== "home"
          ? VIEW_TO_PATH_MAP[bootView] || "/"
          : window.location.pathname + window.location.search + window.location.hash;
      window.history.replaceState(
        { view: bootView, afhIndex: 0 },
        "",
        targetPath
      );
      viewStackRef.current = [bootView];
      historyIndexRef.current = 0;
      didInitHistoryRef.current = true;
    }
  }, []);

  // Keep viewStack, window.history, and window.location.pathname synced with currentView
  React.useEffect(() => {
    resetWorkoutFocusActive();
    if (!didInitHistoryRef.current) return;

    if (isNavigatingHistoryRef.current) {
      isNavigatingHistoryRef.current = false;
      return;
    }

    const canonicalPath = VIEW_TO_PATH_MAP[currentView] || "/";
    const currentPath = window.location.pathname;
    const preserveModulePath =
      isModuleSubRoutePath(currentPath) && resolveViewFromPath(currentPath) === currentView;
    const targetPath = preserveModulePath ? currentPath : canonicalPath;
    const replaceMeta = consumeNextNavigationReplace();

    const currentUrlSuffix =
      currentPath === targetPath
        ? window.location.search + window.location.hash
        : "";

    if (replaceMeta?.replace) {
      setNavDirection(replaceMeta.direction);
      const transientAuthViews = new Set([
        "login",
        "signin",
        "signup",
        "register",
        "auth",
        "onboarding",
      ]);
      if (transientAuthViews.has(currentView)) {
        const idx = Math.max(0, viewStackRef.current.length - 1);
        viewStackRef.current[idx] = currentView;
        historyIndexRef.current = idx;
      } else {
        // After login, onboarding, or logout: replace stack root so Back never returns to login or onboarding
        viewStackRef.current = [currentView];
        historyIndexRef.current = 0;
      }
      window.history.replaceState(
        { view: currentView, afhIndex: historyIndexRef.current },
        "",
        targetPath + currentUrlSuffix
      );
      return;
    }

    const stack = viewStackRef.current;
    if (stack[stack.length - 1] !== currentView) {
      const prevView = stack[stack.length - 1];
      const prevTabIdx = prevView ? getPrimaryTabIndex(prevView) : -1;
      const nextTabIdx = getPrimaryTabIndex(currentView);
      if (prevTabIdx !== -1 && nextTabIdx !== -1 && prevTabIdx !== nextTabIdx) {
        setNavDirection(nextTabIdx > prevTabIdx ? 1 : -1);
      } else {
        setNavDirection(1);
      }
      stack.push(currentView);
      if (stack.length > 50) stack.shift();
      const nextIdx = stack.length - 1;
      historyIndexRef.current = nextIdx;
      window.history.pushState({ view: currentView, afhIndex: nextIdx }, "", targetPath + currentUrlSuffix);
    } else if (window.location.pathname !== targetPath || window.history.state?.view !== currentView) {
      window.history.replaceState(
        { view: currentView, afhIndex: historyIndexRef.current },
        "",
        targetPath + currentUrlSuffix
      );
    }

    // Persist last active safe route for page refresh and PWA resume
    const nonPersistable = new Set([
      "login",
      "signin",
      "signup",
      "register",
      "auth",
      "onboarding",
      "start",
      "payment-success",
      "pdf-download-success",
    ]);
    if (!nonPersistable.has(currentView)) {
      try {
        sessionStorage.setItem("afh_last_active_view", currentView);
        localStorage.setItem("afh_last_active_view", currentView);
      } catch {}
    }
  }, [currentView]);

  const preserveSavedScrollRef = React.useRef<boolean>(true);

  // Persist & restore per-view scroll position across refreshes and browser Back/Forward via sessionStorage
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const storageKey = `afh_scroll_${currentView}`;
    const shouldRestore = preserveSavedScrollRef.current;
    preserveSavedScrollRef.current = false;

    let restored = false;
    if (shouldRestore) {
      try {
        const savedY = Number(sessionStorage.getItem(storageKey));
        if (Number.isFinite(savedY) && savedY > 0) {
          window.setTimeout(() => {
            window.scrollTo({ top: savedY, behavior: "auto" });
          }, 120);
          restored = true;
        }
      } catch {}
    }

    let timer: number | null = null;
    const onScroll = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        try {
          sessionStorage.setItem(storageKey, String(Math.round(window.scrollY)));
        } catch {}
      }, 150);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      if (!restored || window.scrollY > 0) {
        try {
          sessionStorage.setItem(storageKey, String(Math.round(window.scrollY)));
        } catch {}
      }
    };
  }, [currentView]);

  const handleAppBack = React.useCallback(() => {
    // 1. Close open sheet / menu / cart drawer / lightbox / auth sheet first
    if (dismissTopOverlay()) {
      return;
    }

    const stack = viewStackRef.current;
    // 2. Pop previous page in viewStack if available
    if (stack.length > 1) {
      setNavDirection(-1);
      const browserIdx =
        typeof window !== "undefined" ? window.history.state?.afhIndex : undefined;
      if (typeof browserIdx === "number" && browserIdx > 0) {
        window.history.back();
        return;
      }
      stack.pop();
      const previousView = stack[stack.length - 1] || "home";
      historyIndexRef.current = Math.max(0, stack.length - 1);
      isNavigatingHistoryRef.current = true;
      if (typeof window !== "undefined" && window.history) {
        window.history.replaceState(
          { view: previousView, afhIndex: historyIndexRef.current },
          "",
          VIEW_TO_PATH_MAP[previousView] || "/"
        );
      }
      setView(previousView);
      return;
    }

    // 3. No previous page: return to home (logged in) or welcome screen (logged out)
    if (currentView !== "home") {
      markNextNavigationReplace(-1);
      setNavDirection(-1);
      setView("home");
      return;
    }

    // 4. Root page with no history on Android: Press back again to exit
    if (isCapacitorNative() && getNativePlatform() === "android") {
      const now = Date.now();
      if (now - lastBackPressTimeRef.current < 2000) {
        void exitCapacitorApp();
      } else {
        lastBackPressTimeRef.current = now;
        setShowBackExitToast(true);
        if (exitToastTimerRef.current) {
          window.clearTimeout(exitToastTimerRef.current);
        }
        exitToastTimerRef.current = window.setTimeout(() => {
          setShowBackExitToast(false);
        }, 2000);
      }
    }
  }, [currentView, setView]);

  React.useEffect(() => {
    handleAppBackRef.current = handleAppBack;
  }, [handleAppBack]);

  // Listen once to popstate, header/hardware back events, and custom deep-link navigation (no listener churn)
  React.useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      const activeView = currentViewRef.current;
      // If an overlay (or active workout leave dialog) is open during browser/swipe back, handle it first
      if (dismissTopOverlay()) {
        const currentPath = window.location.pathname;
        const preserveModulePath =
          isModuleSubRoutePath(currentPath) && resolveViewFromPath(currentPath) === activeView;
        const targetPath = preserveModulePath ? currentPath : VIEW_TO_PATH_MAP[activeView] || "/";
        window.history.pushState(
          { view: activeView, afhIndex: historyIndexRef.current },
          "",
          targetPath + (preserveModulePath ? window.location.search + window.location.hash : "")
        );
        return;
      }

      isNavigatingHistoryRef.current = true;
      preserveSavedScrollRef.current = true;
      const incomingIdx =
        typeof event.state?.afhIndex === "number"
          ? event.state.afhIndex
          : Math.max(0, historyIndexRef.current - 1);
      const isForwardHistory = incomingIdx > historyIndexRef.current;
      setNavDirection(isForwardHistory ? 1 : -1);

      const resolvedFromPath = resolveViewFromPath(window.location.pathname);
      let targetView =
        (event.state && typeof event.state.view === "string" && event.state.view) ||
        resolvedFromPath ||
        "";

      const stack = viewStackRef.current;
      if (!targetView && stack.length > 1) {
        stack.pop();
        targetView = stack[stack.length - 1] || "home";
      } else if (!isForwardHistory && stack.length > 1) {
        stack.pop();
        if (!targetView) {
          targetView = stack[stack.length - 1] || "home";
        } else if (stack[stack.length - 1] !== targetView) {
          stack[stack.length - 1] = targetView;
        }
      } else if (isForwardHistory && targetView) {
        if (stack[stack.length - 1] !== targetView) {
          stack.push(targetView);
        }
      }

      if (!targetView) {
        targetView = "home";
      }

      historyIndexRef.current = Math.max(0, stack.length - 1);
      setView(targetView);
    };

    const handleBackRequest = () => {
      handleAppBackRef.current();
    };

    const handleCustomNav = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail) {
        setNavDirection(1);
        setView(detail);
      }
    };

    window.addEventListener("popstate", handlePopState);
    window.addEventListener(REQUEST_BACK_EVENT, handleBackRequest);
    window.addEventListener(HARDWARE_BACK_EVENT, handleBackRequest);
    window.addEventListener("fit-navigate-view", handleCustomNav);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener(REQUEST_BACK_EVENT, handleBackRequest);
      window.removeEventListener(HARDWARE_BACK_EVENT, handleBackRequest);
      window.removeEventListener("fit-navigate-view", handleCustomNav);
    };
  }, [setView]);

  // Global Scroll Restoration Solution
  React.useEffect(() => {
    (window as any).openLiveSupportChat = () => {
      console.log("Live Support Chat has been deactivated by customer request.");
    };

    if (typeof window !== "undefined" && window.history && "scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
  }, []);

  // Perform instant scroll to top on programmatic forward route changes when no saved scroll is restoring
  React.useLayoutEffect(() => {
    if (!preserveSavedScrollRef.current) {
      safeScrollToTop();
    }
  }, [currentView]);

  const [isPremiumModalOpen, setIsPremiumModalOpen] = useState(false);
  const [premiumModalFeatureName, setPremiumModalFeatureName] = useState("Premium Feature");

  // Register root-managed drawers & modals with overlay back stack so Back closes them first
  React.useEffect(() => {
    if (!isCheckoutOpen) return;
    return registerOverlayBackHandler("checkout-modal", () => {
      setIsCheckoutOpen(false);
      return true;
    });
  }, [isCheckoutOpen, setIsCheckoutOpen]);

  React.useEffect(() => {
    if (!isCartOpen) return;
    return registerOverlayBackHandler("cart-drawer", () => {
      setIsCartOpen(false);
      return true;
    });
  }, [isCartOpen, setIsCartOpen]);

  React.useEffect(() => {
    if (!selectedProductForDetail || currentView === "product-detail") return;
    return registerOverlayBackHandler("product-detail-modal", () => {
      setSelectedProductForDetail(null);
      return true;
    });
  }, [selectedProductForDetail, currentView, setSelectedProductForDetail]);

  React.useEffect(() => {
    if (!isAuthOpen) return;
    return registerOverlayBackHandler("auth-modal", () => {
      setIsAuthOpen(false);
      return true;
    });
  }, [isAuthOpen]);

  React.useEffect(() => {
    if (!isPremiumModalOpen) return;
    return registerOverlayBackHandler("premium-modal", () => {
      setIsPremiumModalOpen(false);
      return true;
    });
  }, [isPremiumModalOpen]);

  // Reliable pricing navigation to dedicated PricingView
  const navigateToPricing = () => {
    setIsPremiumModalOpen(false);
    setNavDirection(1);
    setView("pricing");
  };

  // Protected navigation handler
  const handleSetView = React.useCallback((targetView: string) => {
    let resolvedView = targetView;
    if (targetView.startsWith("/")) {
      if (isModuleSubRoutePath(targetView)) {
        resolvedView = resolveViewFromPath(targetView.split("?")[0].split("#")[0]);
      } else {
        const cleanPath = targetView.split("?")[0].split("#")[0];
        resolvedView = PATH_TO_VIEW_MAP[cleanPath] || resolveViewFromPath(cleanPath);
      }
    } else if (!isKnownView(resolvedView)) {
      resolvedView = "not-found";
    }

    if (resolvedView === "pricing") {
      setIsPremiumModalOpen(false);
      setView("pricing");
      safeScrollToTop();
      return;
    }

    const decision = resolveGuardedNavigation(resolvedView, user, { allowPaywallTab: true });

    if (decision.redirectedToAuth) {
      safeStorageSet("fit_attempted_view", resolvedView);
      setIsAuthOpen(false);
      setView("home");
      if (typeof window !== "undefined") {
        window.setTimeout(() => {
          window.dispatchEvent(new CustomEvent("afh:open-get-started-auth", { detail: { mode: "signin" } }));
        }, 40);
      }
      safeScrollToTop();
      return;
    }

    if (decision.redirectedToPricing && decision.gatedFeatureLabel) {
      setUpgradeNoticeReason(decision.gatedFeatureLabel);
      setPremiumModalFeatureName(decision.gatedFeatureLabel);
      setView("pricing");
      safeScrollToTop();
      return;
    }

    const fromTabIdx = getPrimaryTabIndex(currentView);
    const toTabIdx = getPrimaryTabIndex(decision.targetView);
    const isTabSwitch =
      fromTabIdx !== -1 &&
      toTabIdx !== -1 &&
      (["home", "challenges", "training-hub", "nutrition", "cardio", "profile"].includes(decision.targetView));

    if (typeof window !== "undefined" && decision.targetView !== currentView) {
      try {
        sessionStorage.setItem(`afh_scroll_${currentView}`, String(Math.round(window.scrollY)));
      } catch {}
      preserveSavedScrollRef.current = isTabSwitch;
    }

    if (fromTabIdx !== -1 && toTabIdx !== -1 && fromTabIdx !== toTabIdx) {
      setNavDirection(toTabIdx > fromTabIdx ? 1 : -1);
    }

    setView(decision.targetView);
    if (!isTabSwitch) {
      safeScrollToTop();
    }
  }, [user, currentView, setView]);

  const handleSwipeTab = React.useCallback(
    (targetTabView: string, dir: 1 | -1) => {
      setNavDirection(dir);
      handleSetView(targetTabView);
    },
    [handleSetView]
  );

  const mainSwipeRef = useTabSwipeNavigation({
    enabled: isNewNavEnabled,
    isAuthenticated: Boolean(user),
    currentView,
    onNavigateTab: handleSwipeTab
  });



  if (isBlockedUser) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F7F7] dark:bg-[#0A0A0A] text-[#171717] dark:text-white p-6 font-sans select-none">
        <div
          className="w-full max-w-md bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-2xl p-8 shadow-2xl text-center space-y-6 animate-scale-in"
        >
          <div className="flex justify-center">
            <Logo size="md" showFullEmblemOnly />
          </div>
          
          <div className="space-y-2">
            <h2 className="text-2xl font-bold font-display tracking-tight text-[#E10600] uppercase">Account Suspended</h2>
            <p className="text-sm text-[#666666] dark:text-slate-400 leading-relaxed">
              Your AlexFitnessHub Athlete profile has been suspended by an administrator. Access to workouts, AI calibration, and community channels is currently restricted.
            </p>
          </div>

          <div className="h-[1px] bg-[#E5E5E5] dark:bg-slate-800 w-full" />

          <div className="space-y-4 text-left">
            <h3 className="text-xs font-bold text-[#666666] dark:text-slate-400 uppercase tracking-wider">Coach Alex Support Desk</h3>
            
            <div className="space-y-3">
              <a 
                href="mailto:alexfitnesshub@gmail.com" 
                className="flex items-center gap-3 p-3 rounded-lg bg-[#F7F7F7] dark:bg-slate-950 border border-[#E5E5E5] dark:border-slate-800 hover:border-red-500/30 hover:bg-[#EFEFEF] dark:hover:bg-slate-900 transition-all duration-200"
              >
                <div className="p-2 rounded bg-white dark:bg-slate-900 border border-[#E5E5E5] dark:border-slate-800">
                  <svg className="w-4 h-4 text-[#666666] dark:text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-bold text-[#666666] dark:text-slate-500">Email Address</div>
                  <div className="text-xs font-mono text-[#171717] dark:text-slate-200">alexfitnesshub@gmail.com</div>
                </div>
              </a>

              <a 
                href={BRAND_CONTACTS.whatsapp.url} 
                target="_blank" 
                rel="noopener noreferrer"
                className="flex items-center gap-3 p-3 rounded-lg bg-[#F7F7F7] dark:bg-slate-950 border border-[#E5E5E5] dark:border-slate-800 hover:border-emerald-500/30 hover:bg-[#EFEFEF] dark:hover:bg-slate-900 transition-all duration-200"
              >
                <div className="p-2 rounded bg-white dark:bg-slate-900 border border-[#E5E5E5] dark:border-slate-800">
                  <svg className="w-4 h-4 text-emerald-500" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L0 24l6.335-1.662c1.746.953 3.71 1.458 5.705 1.459h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                  </svg>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-bold text-[#666666] dark:text-slate-500">WhatsApp Desktop / Mobile</div>
                  <div className="text-xs font-mono text-[#171717] dark:text-slate-200">{BRAND_CONTACTS.whatsapp.formatted}</div>
                </div>
              </a>

              <div 
                className="flex items-center gap-3 p-3 rounded-lg bg-[#F7F7F7] dark:bg-slate-950 border border-[#E5E5E5] dark:border-slate-800"
              >
                <div className="p-2 rounded bg-white dark:bg-slate-900 border border-[#E5E5E5] dark:border-slate-800">
                  <svg className="w-4 h-4 text-[#666666] dark:text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.94.725l.548 2.2a1 1 0 01-.321.988l-1.305.98a10.582 10.582 0 004.872 4.872l.98-1.305a1 1 0 01.988-.321l2.2.548a1 1 0 01.725.94V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-bold text-[#666666] dark:text-slate-500">Phone Hotline</div>
                  <div className="text-xs font-mono text-[#171717] dark:text-slate-200">{BRAND_CONTACTS.whatsapp.formatted}</div>
                </div>
              </div>

              <div className="pt-2">
                <span className="text-[10px] uppercase tracking-wider font-bold text-[#666666] dark:text-slate-500 block mb-2">Connect (@alex.fitnesshub)</span>
                <SocialLinksBar />
              </div>

            </div>
          </div>

          <div className="pt-2">
            <button 
              onClick={() => {
                try {
                  localStorage.removeItem("fit_saved_email");
                  localStorage.removeItem("fit_saved_password");
                  localStorage.removeItem("fit_active_uid");
                } catch(e){}
                window.location.reload();
              }}
              className="w-full py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold transition-all duration-200"
            >
              Sign Out & Reload
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (authDatabaseError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F7F7] dark:bg-[#0A0A0A] text-[#171717] dark:text-white p-6 font-sans">
        <div
          className="w-full max-w-md bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-2xl p-8 shadow-2xl text-center space-y-6 animate-scale-in"
        >
          <div className="flex justify-center">
            <Logo size="md" showFullEmblemOnly />
          </div>
          
          <div className="space-y-2">
            <h2 className="text-2xl font-bold font-display tracking-tight text-[#E10600] uppercase">Connection Notice</h2>
            <p className="text-sm text-[#666666] dark:text-slate-400 leading-relaxed">
              {authDatabaseError}
            </p>
          </div>

          <div className="pt-2 flex gap-4">
            <button 
              onClick={() => {
                setAuthDatabaseError(null);
              }}
              className="flex-1 py-3 bg-[#171717] dark:bg-slate-800 hover:bg-neutral-800 dark:hover:bg-slate-700 text-white rounded-xl font-bold transition-all duration-200"
            >
              Continue Offline
            </button>
            <button 
              onClick={() => {
                window.location.reload();
              }}
              className="flex-1 py-3 bg-[#D32F2F] hover:bg-[#B71C1C] text-white rounded-xl font-bold transition-all duration-200"
            >
              Retry Connection
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isAuthFullView = ["login", "signin", "signup", "register", "auth"].includes(currentView);
  const isGuestWelcomeView = !user && currentView === "home";
  const usesModuleShell = isModuleShellView(currentView);
  const isStartFlowView = currentView === "start";
  const isCoachFullView = currentView === "coach";
  const isAdminUser = Boolean(user?.role === "admin" || (user?.email && isEmailAdmin(user.email)));
  const hideBottomClearance =
    currentView === "admin" ||
    currentView === "onboarding" ||
    isStartFlowView ||
    isCoachFullView ||
    isAuthFullView ||
    isGuestWelcomeView ||
    usesModuleShell;

  return (
    <div className="relative isolate min-h-screen w-full max-w-full overflow-x-clip bg-[#F7F7F7] dark:bg-[#050505] text-[#171717] dark:text-white transition-colors duration-200">
      <AppLoader
        visible={(isBootBlocking && !isBootLoaderTimedOut) || isRouteTransitionLoader}
        minDisplayMs={120}
        fadeOutMs={180}
        message={
          loading || (user && !profileLoaded)
            ? "Restoring profile..."
            : isRouteTransitionLoader
              ? "Opening session..."
              : "Starting..."
        }
      />

      {(pullDistance > 10 || isRefreshing) && (
        <div
          aria-hidden="true"
          className="md:hidden fixed left-1/2 -translate-x-1/2 z-50 pointer-events-none flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white dark:bg-[#101014] border border-[#E5E5E5] dark:border-white/10 shadow-lg text-xs font-bold text-[#171717] dark:text-white"
          style={{
            top: `calc(var(--afh-header-h, 3.75rem) + var(--safe-top, env(safe-area-inset-top, 0px)) + ${Math.round(Math.min(24, pullDistance * 0.35))}px)`,
          }}
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#E53935] ${isRefreshing ? "animate-spin" : ""}`} />
          <span>{isRefreshing ? "Refreshing..." : "Release to refresh"}</span>
        </div>
      )}
      
      {/* Dynamic Header Navbar navigation (omitted on admin, full-screen auth views, Get Started screen, /start onboarding, full-screen Coach Aura, and ModuleShell views) */}
      {currentView !== "admin" && !isAuthFullView && !isGuestWelcomeView && !usesModuleShell && !isStartFlowView && !isCoachFullView && (
        <Navbar 
          currentView={currentView} 
          setView={handleSetView} 
          onOpenAuth={() => handleSetView("login")}
          onBack={handleAppBack}
        />
      )}

      {/* Main Switchboard Route Mounting with directional slide transition (~250ms, reduced-motion safe) */}
      <main
        ref={mainSwipeRef}
        className="min-h-screen w-full max-w-full flex flex-col justify-start overflow-x-clip relative"
        style={{
          paddingTop:
            currentView === "admin" || isAuthFullView || isGuestWelcomeView || usesModuleShell || isStartFlowView || isCoachFullView
              ? "0px"
              : "calc(var(--afh-header-h, 3.75rem) + var(--safe-top, env(safe-area-inset-top, 0px)))",
          paddingBottom: hideBottomClearance
            ? "0px"
            : "calc(var(--afh-bottom-clearance, 5.75rem) + var(--safe-bottom, env(safe-area-inset-bottom, 0px)))"
        }}
      >
        <AnimatePresence custom={navDirection} initial={false} mode="popLayout">
          <AppScreen
            key={currentView}
            view={currentView}
            direction={navDirection}
            reducedMotion={Boolean(shouldReduceMotion)}
            slideTabs={true}
          >
            <SectionErrorBoundary key={currentView} resetKey={currentView} fallbackTitle="Something went wrong">
              <React.Suspense fallback={renderSkeletonForView(currentView)}>
              {currentView === "home" && (
                <HomeView setView={handleSetView} onOpenAuth={() => handleSetView("login")} />
              )}
              {currentView === "education" && (
                <EducationView setView={handleSetView} onOpenAuth={() => handleSetView("login")} />
              )}
              {currentView === "onboarding" && (
                <OnboardingWizard />
              )}
              {currentView === "start" && (
                <OnboardingFlow
                  onExitToHome={() => handleSetView("home")}
                  onLoginClick={() => handleSetView("login")}
                  onFinishOnboarding={(dest) => handleSetView(dest)}
                />
              )}
              {currentView === "payment-success" && (
                <PaymentSuccessView />
              )}
              {currentView === "library" && (
                <WorkoutLibrary setView={handleSetView} />
              )}
              {currentView === "workout-generator" && (
                isAdminUser ? (
                  <AdminWorkoutEditor />
                ) : (
                  <WorkoutLibrary setView={handleSetView} />
                )
              )}
              {currentView === "nutrition" && (
                <NutritionView setView={handleSetView} />
              )}
              {currentView === "daily-plan" && (
                <DailyPlanView />
              )}
              {["dashboard", "weekly-reports", "daily-habit-tracker", "daily-calibration-desk", "handbook", "weight-trajectory"].includes(currentView) && (
                <DashboardView activeView={currentView} setView={handleSetView} />
              )}
              {["progress-tracker", "tracker", "activity-tracker"].includes(currentView) && (
                <ProgressTrackerView setView={handleSetView} />
              )}
              {currentView === "coach" && (
                <CoachView />
              )}
              {currentView === "community" && (
                <CommunityView />
              )}
              {currentView === "success-stories" && (
                <SuccessView />
              )}
              {currentView === "saved-exercises" && (
                <SavedExercisesView setView={handleSetView} />
              )}
              {currentView === "workout-videos" && (
                <WorkoutVideos />
              )}
              {currentView === "belly-fat-shred" && (
                <BellyFatShredView />
              )}
              {currentView === "women-confidence" && (
                <WomenConfidenceProgram />
              )}
              {["challenges", "training-hub"].includes(currentView) && (
                <WorkoutsModuleView setView={handleSetView} />
              )}
              {currentView === "custom-program" && (
                <CustomProgramDetailView setView={handleSetView} />
              )}
              {currentView === "free-workout" && (
                <CustomProgramDetailView setView={handleSetView} forcedProgramId="free_foundation_workout" />
              )}
              {["immortal-90", "immortal_90", "90-day-immortal", "90_day_immortal", "immortal", "immortal-challenge", "flagship-90", "posture-vitality", "posture_vitality", "posture-challenge", "posture-correction", "posture"].includes(currentView) && (
                <FitnessChallenges initialChallengeId={currentView.includes("posture") ? "posture_vitality" : "immortal_90"} />
              )}
              {["challenge-engine", "workout-engine", "admin-challenge-engine"].includes(currentView) && (
                (user?.role === "admin" || (user?.email && isEmailAdmin(user.email))) ? (
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 w-full">
                    <AdminWorkoutChallengeEngine />
                  </div>
                ) : (
                  <FitnessChallenges />
                )
              )}
              {["home-workout-challenge", "180-day-challenge", "home-challenge"].includes(currentView) && (
                <HomeWorkoutChallengeView />
              )}
              {["hybrid-warrior-180", "hybrid_warrior_180", "hybrid-warrior"].includes(currentView) && (
                <HybridWarrior180View />
              )}
              {currentView === "lifestyle-academy" && (
                <LifestyleFitnessAcademy />
              )}
              {currentView === "pricing" && (
                <PricingView setView={handleSetView} onOpenAuth={() => handleSetView("login")} />
              )}
              {["bmiCalculator", "calculator", "body-calculator", "macro-calculator", "body-stats", "body-stats-calculator", "bmi-calculator", "assessment", "physique-assessment"].includes(currentView) && (
                <BodyStatsCalculatorView />
              )}
              {["login", "signin", "signup", "register", "auth"].includes(currentView) && (
                <AuthView initialMode={currentView === "signup" || currentView === "register" ? "signup" : "signin"} />
              )}

              {currentView === "store" && (
                <StoreView setView={handleSetView} onOpenAuth={() => handleSetView("login")} />
              )}

              {currentView === "product-detail" && (
                <ProductDetailView setView={handleSetView} />
              )}

              {["printable-pdfs", "printable", "printables", "pdf", "pdfs", "journals"].includes(currentView) && (
                <PrintablePdfStoreView 
                  onSelectProduct={(id) => {
                    setSelectedPdfProductId(id);
                    handleSetView("printable-pdf-detail");
                  }}
                  onNavigateMyProducts={() => handleSetView("my-digital-products")}
                />
              )}

              {currentView === "printable-pdf-detail" && (
                <PdfProductDetailView 
                  productId={selectedPdfProductId}
                  onBack={() => handleSetView("printable-pdfs")}
                  onOrderSuccess={(orderId, ref) => {
                    setPdfSuccessOrderId(orderId);
                    setPdfSuccessReference(ref);
                    handleSetView("printable-pdf-success");
                  }}
                />
              )}

              {["printable-pdf-success", "printable-pdfs/success"].includes(currentView) && (
                <PdfDownloadSuccessView 
                  orderId={pdfSuccessOrderId}
                  reference={pdfSuccessReference}
                  onNavigateHome={() => handleSetView("home")}
                  onNavigateStore={() => handleSetView("printable-pdfs")}
                  onNavigateMyProducts={() => handleSetView("my-digital-products")}
                />
              )}

              {["my-digital-products", "digital-products", "my-pdfs"].includes(currentView) && (
                <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 w-full">
                  <MyDigitalProductsView onNavigateStore={() => handleSetView("printable-pdfs")} />
                </div>
              )}

              {["settings", "preferences"].includes(currentView) && (
                <SettingsView setView={handleSetView} />
              )}

              {["profile", "account"].includes(currentView) && (
                <ProfileView setView={handleSetView} />
              )}

              {currentView === "cardio" && (
                <CardioView setView={handleSetView} />
              )}

              {currentView === "strength" && (
                <StrengthCenterView />
              )}

              {currentView === "install" && (
                <InstallAppPage setView={handleSetView} />
              )}

              {currentView === "admin" && (
                isAdminUser ? (
                  <AdminDashboard />
                ) : (
                  <HomeView setView={handleSetView} onOpenAuth={() => handleSetView("login")} />
                )
              )}

              {/* Friendly error / not-found fallback so broken routes never go blank */}
              {(currentView === "not-found" ||
                !isKnownView(currentView)) && (
                <NotFoundView setView={handleSetView} onBack={handleAppBack} />
              )}
              </React.Suspense>
            </SectionErrorBoundary>
          </AppScreen>
        </AnimatePresence>
      </main>

      {/* Auth State Modal (only fetched/mounted when opened) */}
      {isAuthOpen && (
        <React.Suspense fallback={null}>
          <AuthModal 
            isOpen={isAuthOpen} 
            onClose={() => setIsAuthOpen(false)} 
          />
        </React.Suspense>
      )}

      {/* Marketing Testimonial Popup removed for clean native-app experience */}

      {/* Official Merchandise & Store Modals (Only fetched/mounted on interaction) */}
      {selectedProductForDetail && currentView !== "product-detail" && (
        <React.Suspense fallback={null}>
          <ProductDetailModal
            product={selectedProductForDetail}
            onClose={() => setSelectedProductForDetail(null)}
          />
        </React.Suspense>
      )}

      {(isCartOpen || hasOpenedCart) && (
        <React.Suspense fallback={null}>
          <CartDrawer />
        </React.Suspense>
      )}

      {lastAddedItem && (
        <React.Suspense fallback={null}>
          <CartAddedToast />
        </React.Suspense>
      )}

      {(isCheckoutOpen || hasOpenedCheckout) && (
        <React.Suspense fallback={null}>
          <CheckoutModal />
        </React.Suspense>
      )}

      {/* Daily Reminders & System Compliance Alerts Desk */}
      <React.Suspense fallback={null}>
        <DailyNotificationController />
      </React.Suspense>

      {/* Premium Upgrade Modal Screen */}
      {isPremiumModalOpen && (
        <React.Suspense fallback={null}>
          <PremiumUpgradeModal 
            isOpen={isPremiumModalOpen} 
            onClose={() => setIsPremiumModalOpen(false)} 
            featureName={premiumModalFeatureName} 
            onUpgrade={navigateToPricing} 
          />
        </React.Suspense>
      )}

      {/* Persistent Floating Workout Rest Timer Overlay (Isolated so timer ticks don't re-render root app) */}
      <WorkoutTimerFloatingMount currentView={currentView} />

      {/* Mobile-Only Floating Bottom Dock & Quick-Action Sheet (excluded during onboarding and full-screen Coach Aura) */}
      {!isStartFlowView && !isCoachFullView && currentView !== "onboarding" && (
        <React.Suspense fallback={null}>
          <MobileBottomNav currentView={currentView} setView={handleSetView} />
        </React.Suspense>
      )}

      {/* Global Social Post Composer launched from + button or Home feed */}
      {user && !isStartFlowView && currentView !== "onboarding" && (
        <React.Suspense fallback={null}>
          <SocialPostComposerModal
            onPostCreated={() => {
              try {
                sessionStorage.removeItem("afh_scroll_home");
              } catch {}
              if (currentView !== "home") {
                handleSetView("home");
              } else {
                safeScrollToTop();
              }
            }}
          />
        </React.Suspense>
      )}

      {/* Floating chat edge tab hidden during onboarding, full-screen Coach Aura, and challenge/program screens where AI Coach card is built-in */}
      {!isStartFlowView &&
        !isCoachFullView &&
        currentView !== "onboarding" &&
        ![
        "immortal-90", "immortal_90", "90-day-immortal", "90_day_immortal", "immortal", "immortal-challenge", "flagship-90",
        "posture-vitality", "posture_vitality", "posture-challenge", "posture-correction", "posture",
        "home-workout-challenge", "180-day-challenge", "home-challenge",
        "belly-fat-shred", "women-confidence", "hybrid-warrior-180", "hybrid_warrior_180", "hybrid-warrior",
        "lifestyle-academy", "custom-program", "free-workout", "daily-plan"
      ].includes(currentView) && (
        <React.Suspense fallback={null}>
          <ChatEdgeTab currentView={currentView} />
        </React.Suspense>
      )}

      {/* Android Root Double-Back Exit Toast */}
      <AnimatePresence>
        {showBackExitToast && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            role="status"
            aria-live="polite"
            className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[90] px-4 py-2 rounded-full bg-[#121216]/95 border border-white/15 text-white text-xs font-semibold shadow-2xl whitespace-nowrap"
          >
            Press back again to exit
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global Unfinished Run Recovery Prompt (when reopened outside /cardio) */}
      {unfinishedCardioPrompt && currentView !== "cardio" && !isStartFlowView && currentView !== "onboarding" && (
        <div className="fixed bottom-20 sm:bottom-6 inset-x-3 sm:left-auto sm:right-4 sm:max-w-sm z-[85] p-3.5 rounded-2xl bg-[#111116]/95 border border-amber-500/50 text-white shadow-2xl backdrop-blur-md space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                Unfinished {unfinishedCardioPrompt.label} Saved
              </div>
              <p className="text-xs text-neutral-300">
                {unfinishedCardioPrompt.distanceKm.toFixed(2)} km · {unfinishedCardioPrompt.pointsCount} GPS pts ready
              </p>
            </div>
            <button
              type="button"
              onClick={() => setUnfinishedCardioPrompt(null)}
              aria-label="Dismiss run recovery prompt"
              className="text-xs text-neutral-400 hover:text-white px-1.5 py-0.5 cursor-pointer"
            >
              ✕
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                try {
                  sessionStorage.setItem("afh_cardio_recovery_action", "resume");
                } catch {}
                setUnfinishedCardioPrompt(null);
                handleSetView("cardio");
              }}
              className="flex-1 min-h-[38px] rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase cursor-pointer"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  sessionStorage.setItem("afh_cardio_recovery_action", "finish");
                } catch {}
                setUnfinishedCardioPrompt(null);
                handleSetView("cardio");
              }}
              className="flex-1 min-h-[38px] rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-black uppercase cursor-pointer"
            >
              Finish
            </button>
          </div>
        </div>
      )}

      {/* Network Connectivity & PWA Offline Status Indicator */}
      <React.Suspense fallback={null}>
        <OfflineIndicator />
        <SwUpdateToast />
        <InstallAppSheet setView={handleSetView} />
        <ForegroundNotificationToast setView={handleSetView} />
        {!isStartFlowView && currentView !== "onboarding" && <GenderSelectionModal />}
      </React.Suspense>

      {/* Quick Inspector Modal ("Show Me" in front of me) */}
      {isQuickInspectorOpen && (
        <React.Suspense fallback={null}>
          <QuickInspectorModal
            open={isQuickInspectorOpen}
            onClose={() => setIsQuickInspectorOpen(false)}
            setView={handleSetView}
          />
        </React.Suspense>
      )}

      {/* Floating "Show Me" Edge Tab (clearly separated above Tawk.to chat button) */}
      {user && !isStartFlowView && !isCoachFullView && !["login", "signin", "signup", "register", "auth", "onboarding", "start", "admin", "coach"].includes(currentView) && (
        <button
          type="button"
          onClick={() => setIsQuickInspectorOpen(true)}
          aria-label="Show Me Overview"
          title="Show Me Overview"
          data-edge-tab="show-me"
          className="fixed right-0 z-20 w-[28px] h-[56px] rounded-[28px_0_0_28px] bg-[#141418] text-amber-400 border border-r-0 border-amber-400/50 shadow-md flex flex-col items-center justify-center gap-1 hover:bg-[#1E1E24] active:scale-95 transition cursor-pointer"
          style={{
            bottom: "calc(var(--nav-h, 3.75rem) + var(--safe-bottom, env(safe-area-inset-bottom, 0px)) + 9.5rem)"
          }}
        >
          <Sparkles className="w-4 h-4 text-amber-400" strokeWidth={2.2} />
        </button>
      )}

    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <StoreProvider>
          <WorkoutTimerProvider>
            <FitnessAppContent />
          </WorkoutTimerProvider>
        </StoreProvider>
      </AppProvider>
    </ErrorBoundary>
  );
}
