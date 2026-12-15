import React, { useEffect, useState } from "react";
import {
  Activity,
  BookOpen,
  FileText,
  Footprints,
  Home,
  LogIn,
  ShoppingBag,
  Trophy,
  User as UserIcon
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { triggerHaptic } from "../platform/nativeBridge";
import { safeScrollToTop } from "../utils/iosCompat";
import { syncTawkMobileLauncherPosition } from "../utils/tawkMobilePosition";
import {
  CARDIO_LIVE_EVENT,
  WORKOUT_FOCUS_EVENT,
  isCardioLiveActive,
  isWorkoutFocusActive
} from "../utils/workoutFocusSignal";

interface MobileBottomNavProps {
  currentView: string;
  setView: (view: string) => void;
}

const AUTH_VIEWS = new Set([
  "login",
  "signin",
  "signup",
  "register",
  "auth"
]);

const HIDDEN_VIEWS = new Set([
  "admin",
  "onboarding",
  "login",
  "signin",
  "signup",
  "register",
  "auth",
  "payment-success",
  "store",
  "product-detail",
  "printable-pdfs",
  "printable",
  "printables",
  "pdf",
  "pdfs",
  "journals",
  "printable-pdf-detail",
  "printable-pdf-success",
  "printable-pdfs/success"
]);

const WORKOUT_VIEWS = new Set([
  "library",
  "workout-videos",
  "saved-exercises",
  "challenges",
  "immortal-90",
  "immortal_90",
  "90-day-immortal",
  "90_day_immortal",
  "immortal",
  "immortal-challenge",
  "flagship-90",
  "posture-vitality",
  "posture_vitality",
  "posture-challenge",
  "posture-correction",
  "posture",
  "challenge-engine",
  "workout-engine",
  "admin-challenge-engine",
  "home-workout-challenge",
  "180-day-challenge",
  "home-challenge",
  "women-confidence",
  "belly-fat-shred",
  "hybrid-warrior-180",
  "hybrid_warrior_180",
  "hybrid-warrior",
  "custom-program",
  "lifestyle-academy",
  "daily-plan"
]);

const CARDIO_VIEWS = new Set(["cardio"]);

const PROGRESS_VIEWS = new Set([
  "progress-tracker",
  "tracker",
  "activity-tracker",
  "weight-trajectory",
  "weekly-reports",
  "daily-habit-tracker",
  "daily-calibration-desk"
]);

const PROFILE_VIEWS = new Set([
  "profile",
  "account",
  "dashboard",
  "settings",
  "preferences",
  "handbook",
  "nutrition",
  "coach",
  "bmiCalculator",
  "my-digital-products",
  "pricing",
  "community",
  "success-stories"
]);

const STORE_VIEWS = new Set(["store", "product-detail"]);
const JOURNAL_VIEWS = new Set([
  "printable-pdfs",
  "printable",
  "printables",
  "pdf",
  "pdfs",
  "journals",
  "printable-pdf-detail"
]);

export default function MobileBottomNav({ currentView, setView }: MobileBottomNavProps) {
  const { user } = useApp();
  const [isWorkoutActive, setIsWorkoutActive] = useState<boolean>(() => isWorkoutFocusActive());
  const [isCardioLive, setIsCardioLive] = useState<boolean>(() => isCardioLiveActive());

  useEffect(() => {
    const syncFocus = () => {
      setIsWorkoutActive(isWorkoutFocusActive());
    };
    const syncCardio = () => {
      setIsCardioLive(isCardioLiveActive());
    };
    syncFocus();
    syncCardio();
    window.addEventListener(WORKOUT_FOCUS_EVENT, syncFocus as EventListener);
    window.addEventListener(CARDIO_LIVE_EVENT, syncCardio as EventListener);
    return () => {
      window.removeEventListener(WORKOUT_FOCUS_EVENT, syncFocus as EventListener);
      window.removeEventListener(CARDIO_LIVE_EVENT, syncCardio as EventListener);
    };
  }, []);

  const isGuestWelcome = !user && currentView === "home";
  const isHidden = HIDDEN_VIEWS.has(currentView) || isGuestWelcome || isWorkoutActive;
  const shouldHideTawkWidget = AUTH_VIEWS.has(currentView) || isCardioLive || isWorkoutActive;

  useEffect(() => {
    const isMobileNavVisible = !isHidden;
    let isChatMaximized = false;
    let isSyncing = false;

    const runSync = () => {
      if (isSyncing) return;
      isSyncing = true;
      try {
        const win = window as Window & {
          Tawk_API?: {
            hideWidget?: () => void;
            showWidget?: () => void;
          };
        };
        if (shouldHideTawkWidget) {
          try {
            win.Tawk_API?.hideWidget?.();
          } catch {
            // Ignore Tawk API state errors
          }
        } else {
          try {
            win.Tawk_API?.showWidget?.();
          } catch {
            // Ignore Tawk API state errors
          }
        }

        syncTawkMobileLauncherPosition({
          isMobileNavVisible,
          isChatMaximized,
          isQuickSheetOpen: false,
          isWorkoutActive,
          isHiddenScreen: shouldHideTawkWidget
        });
      } finally {
        isSyncing = false;
      }
    };

    runSync();

    const win = window as Window & {
      Tawk_API?: {
        onLoad?: () => void;
        onChatMaximized?: () => void;
        onChatMinimized?: () => void;
        onChatHidden?: () => void;
        isChatMaximized?: () => boolean;
      };
    };

    const tawkApi = (win.Tawk_API = win.Tawk_API || {});
    if (typeof tawkApi.isChatMaximized === "function") {
      try {
        isChatMaximized = Boolean(tawkApi.isChatMaximized());
      } catch {
        // Ignore third-party Tawk getter failures
      }
    }

    const prevOnLoad = tawkApi.onLoad;
    const prevOnMax = tawkApi.onChatMaximized;
    const prevOnMin = tawkApi.onChatMinimized;
    const prevOnHidden = tawkApi.onChatHidden;

    const handleTawkLoad = () => {
      if (typeof prevOnLoad === "function") prevOnLoad();
      runSync();
    };
    const handleTawkMax = () => {
      isChatMaximized = true;
      if (typeof prevOnMax === "function") prevOnMax();
      runSync();
    };
    const handleTawkMin = () => {
      isChatMaximized = false;
      if (typeof prevOnMin === "function") prevOnMin();
      runSync();
    };
    const handleTawkHidden = () => {
      isChatMaximized = false;
      if (typeof prevOnHidden === "function") prevOnHidden();
      runSync();
    };

    tawkApi.onLoad = handleTawkLoad;
    tawkApi.onChatMaximized = handleTawkMax;
    tawkApi.onChatMinimized = handleTawkMin;
    tawkApi.onChatHidden = handleTawkHidden;

    let observer: MutationObserver | null = null;
    if (typeof MutationObserver !== "undefined" && document.body) {
      observer = new MutationObserver(() => {
        runSync();
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["style", "class"]
      });
    }

    window.addEventListener("resize", runSync, { passive: true });
    window.addEventListener("orientationchange", runSync, { passive: true });

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", runSync);
      window.removeEventListener("orientationchange", runSync);
      if (tawkApi.onLoad === handleTawkLoad) tawkApi.onLoad = prevOnLoad;
      if (tawkApi.onChatMaximized === handleTawkMax) tawkApi.onChatMaximized = prevOnMax;
      if (tawkApi.onChatMinimized === handleTawkMin) tawkApi.onChatMinimized = prevOnMin;
      if (tawkApi.onChatHidden === handleTawkHidden) tawkApi.onChatHidden = prevOnHidden;
      syncTawkMobileLauncherPosition({
        isMobileNavVisible: false,
        isChatMaximized: false,
        isQuickSheetOpen: false,
        isWorkoutActive: false,
        isHiddenScreen: false
      });
    };
  }, [isHidden, isWorkoutActive, shouldHideTawkWidget]);

  if (isHidden) {
    return null;
  }

  const navigateTo = (targetView: string) => {
    void triggerHaptic("light");
    setView(targetView);
    safeScrollToTop();
  };

  if (!user) {
    const publicActiveTab =
      currentView === "education"
        ? "education"
        : STORE_VIEWS.has(currentView)
          ? "store"
          : JOURNAL_VIEWS.has(currentView)
            ? "journal"
            : AUTH_VIEWS.has(currentView)
              ? "signin"
              : "home";

    const publicTabs = [
      { id: "home", label: "Home", view: "home", icon: Home },
      { id: "store", label: "Store", view: "store", icon: ShoppingBag },
      { id: "journal", label: "Journal", view: "printable-pdfs", icon: FileText },
      { id: "education", label: "Education", view: "education", icon: BookOpen },
      { id: "signin", label: "Sign In", view: "login", icon: LogIn }
    ];

    return (
      <nav
        aria-label="Public Bottom Navigation"
        className="fixed inset-x-0 bottom-0 z-30 bg-white/92 dark:bg-[#0A0A0A]/90 backdrop-blur-xl border-t border-[#E5E5E5] dark:border-white/10 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] dark:shadow-[0_-8px_28px_rgba(0,0,0,0.65)] transition-colors"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
      >
        <div className="max-w-lg mx-auto h-[60px] px-1 grid grid-cols-5 items-center">
          {publicTabs.map((tab) => {
            const IconComp = tab.icon;
            const isActive = publicActiveTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateTo(tab.view)}
                aria-current={isActive ? "page" : undefined}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E53935] cursor-pointer ${
                  isActive ? "bg-[#E53935]/10 shadow-[0_0_16px_rgba(229,57,53,0.22)]" : ""
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-3 h-[2px] rounded-full bg-[#E53935] shadow-[0_0_8px_#E53935]"
                  />
                )}
                <IconComp
                  className={`w-[20px] h-[20px] transition-colors ${
                    isActive ? "text-[#E53935]" : "text-[#666666] dark:text-[#A3A3A3]"
                  }`}
                />
                <span
                  className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
                    isActive
                      ? "font-bold text-[#E53935]"
                      : "font-medium text-[#666666] dark:text-[#A3A3A3]"
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    );
  }

  const activeTabId =
    currentView === "home"
      ? "home"
      : WORKOUT_VIEWS.has(currentView)
        ? "challenges"
        : PROGRESS_VIEWS.has(currentView)
          ? "progress"
          : CARDIO_VIEWS.has(currentView)
            ? "cardio"
            : PROFILE_VIEWS.has(currentView)
              ? "profile"
              : "home";

  return (
    <nav
      aria-label="Primary Bottom Navigation"
      className="fixed inset-x-0 bottom-0 z-30 bg-white/92 dark:bg-[#0A0A0A]/90 backdrop-blur-xl border-t border-[#E5E5E5] dark:border-white/10 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] dark:shadow-[0_-8px_28px_rgba(0,0,0,0.65)] transition-colors"
      style={{
        paddingBottom: "env(safe-area-inset-bottom, 0px)"
      }}
    >
      <div className="max-w-lg mx-auto h-[60px] px-1 grid grid-cols-5 items-center">
        {/* 1. Home */}
        <button
          type="button"
          onClick={() => navigateTo("home")}
          aria-current={activeTabId === "home" ? "page" : undefined}
          className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E53935] cursor-pointer ${
            activeTabId === "home" ? "bg-[#E53935]/10 shadow-[0_0_16px_rgba(229,57,53,0.22)]" : ""
          }`}
        >
          {activeTabId === "home" && (
            <span
              aria-hidden="true"
              className="absolute top-0 inset-x-3 h-[2px] rounded-full bg-[#E53935] shadow-[0_0_8px_#E53935]"
            />
          )}
          <Home
            className={`w-[20px] h-[20px] transition-colors ${
              activeTabId === "home" ? "text-[#E53935]" : "text-[#666666] dark:text-[#A3A3A3]"
            }`}
          />
          <span
            className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
              activeTabId === "home"
                ? "font-bold text-[#E53935]"
                : "font-medium text-[#666666] dark:text-[#A3A3A3]"
            }`}
          >
            Home
          </span>
        </button>

        {/* 2. Challenges */}
        <button
          type="button"
          onClick={() => navigateTo("challenges")}
          aria-current={activeTabId === "challenges" ? "page" : undefined}
          className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E53935] cursor-pointer ${
            activeTabId === "challenges" ? "bg-[#E53935]/10 shadow-[0_0_16px_rgba(229,57,53,0.22)]" : ""
          }`}
        >
          {activeTabId === "challenges" && (
            <span
              aria-hidden="true"
              className="absolute top-0 inset-x-3 h-[2px] rounded-full bg-[#E53935] shadow-[0_0_8px_#E53935]"
            />
          )}
          <Trophy
            className={`w-[20px] h-[20px] transition-colors ${
              activeTabId === "challenges" ? "text-[#E53935]" : "text-[#666666] dark:text-[#A3A3A3]"
            }`}
          />
          <span
            className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
              activeTabId === "challenges"
                ? "font-bold text-[#E53935]"
                : "font-medium text-[#666666] dark:text-[#A3A3A3]"
            }`}
          >
            Challenges
          </span>
        </button>

        {/* 3. Progress */}
        <button
          type="button"
          onClick={() => navigateTo("progress-tracker")}
          aria-current={activeTabId === "progress" ? "page" : undefined}
          className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E53935] cursor-pointer ${
            activeTabId === "progress" ? "bg-[#E53935]/10 shadow-[0_0_16px_rgba(229,57,53,0.22)]" : ""
          }`}
        >
          {activeTabId === "progress" && (
            <span
              aria-hidden="true"
              className="absolute top-0 inset-x-3 h-[2px] rounded-full bg-[#E53935] shadow-[0_0_8px_#E53935]"
            />
          )}
          <Activity
            className={`w-[20px] h-[20px] transition-colors ${
              activeTabId === "progress" ? "text-[#E53935]" : "text-[#666666] dark:text-[#A3A3A3]"
            }`}
          />
          <span
            className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
              activeTabId === "progress"
                ? "font-bold text-[#E53935]"
                : "font-medium text-[#666666] dark:text-[#A3A3A3]"
            }`}
          >
            Progress
          </span>
        </button>

        {/* 4. Cardio */}
        <button
          type="button"
          onClick={() => navigateTo("cardio")}
          aria-current={activeTabId === "cardio" ? "page" : undefined}
          className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E53935] cursor-pointer ${
            activeTabId === "cardio" ? "bg-[#E53935]/10 shadow-[0_0_16px_rgba(229,57,53,0.22)]" : ""
          }`}
        >
          {activeTabId === "cardio" && (
            <span
              aria-hidden="true"
              className="absolute top-0 inset-x-3 h-[2px] rounded-full bg-[#E53935] shadow-[0_0_8px_#E53935]"
            />
          )}
          <Footprints
            className={`w-[20px] h-[20px] transition-colors ${
              activeTabId === "cardio" ? "text-[#E53935]" : "text-[#666666] dark:text-[#A3A3A3]"
            }`}
          />
          <span
            className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
              activeTabId === "cardio"
                ? "font-bold text-[#E53935]"
                : "font-medium text-[#666666] dark:text-[#A3A3A3]"
            }`}
          >
            Cardio
          </span>
        </button>

        {/* 5. Profile */}
        <button
          type="button"
          onClick={() => navigateTo("profile")}
          aria-current={activeTabId === "profile" ? "page" : undefined}
          className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E53935] cursor-pointer ${
            activeTabId === "profile" ? "bg-[#E53935]/10 shadow-[0_0_16px_rgba(229,57,53,0.22)]" : ""
          }`}
        >
          {activeTabId === "profile" && (
            <span
              aria-hidden="true"
              className="absolute top-0 inset-x-3 h-[2px] rounded-full bg-[#E53935] shadow-[0_0_8px_#E53935]"
            />
          )}
          {user?.photoURL && user.photoURL.trim() !== "" ? (
            <img
              src={user.photoURL}
              alt={user.displayName || "Profile"}
              referrerPolicy="no-referrer"
              className={`w-5 h-5 rounded-full object-cover border ${
                activeTabId === "profile"
                  ? "border-[#E53935] ring-2 ring-[#E53935]/30"
                  : "border-[#E5E5E5] dark:border-white/20"
              }`}
            />
          ) : user ? (
            <span
              className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center ${
                activeTabId === "profile"
                  ? "bg-[#E53935] text-white"
                  : "bg-[#F7F7F7] dark:bg-white/10 text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-white/15"
              }`}
            >
              {(user.displayName || user.email || "A").charAt(0).toUpperCase()}
            </span>
          ) : (
            <UserIcon
              className={`w-[20px] h-[20px] transition-colors ${
                activeTabId === "profile" ? "text-[#E53935]" : "text-[#666666] dark:text-[#A3A3A3]"
              }`}
            />
          )}
          <span
            className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
              activeTabId === "profile"
                ? "font-bold text-[#E53935]"
                : "font-medium text-[#666666] dark:text-[#A3A3A3]"
            }`}
          >
            Profile
          </span>
        </button>
      </div>
    </nav>
  );
}
