import React, { useEffect, useState } from "react";
import {
  Activity,
  Home,
  PlayCircle,
  Trophy,
  User as UserIcon
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { triggerHaptic } from "../platform/nativeBridge";
import { safeScrollToTop } from "../utils/iosCompat";
import { syncTawkMobileLauncherPosition } from "../utils/tawkMobilePosition";
import { WORKOUT_FOCUS_EVENT, isWorkoutFocusActive } from "../utils/workoutFocusSignal";

interface MobileBottomNavProps {
  currentView: string;
  setView: (view: string) => void;
}

const HIDDEN_VIEWS = new Set([
  "admin",
  "onboarding",
  "login",
  "signin",
  "signup",
  "register",
  "auth",
  "payment-success",
  "printable-pdf-success"
]);

const WORKOUT_VIEWS = new Set([
  "library",
  "workout-videos",
  "daily-plan",
  "saved-exercises",
  "workout-generator",
  "cardio"
]);

const PROGRESS_VIEWS = new Set([
  "progress-tracker",
  "tracker",
  "activity-tracker",
  "weight-trajectory",
  "weekly-reports",
  "daily-habit-tracker",
  "daily-calibration-desk"
]);

const CHALLENGE_VIEWS = new Set([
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
  "lifestyle-academy"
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

export default function MobileBottomNav({ currentView, setView }: MobileBottomNavProps) {
  const { user } = useApp();
  const [isWorkoutActive, setIsWorkoutActive] = useState<boolean>(() => isWorkoutFocusActive());

  useEffect(() => {
    const syncFocus = () => {
      setIsWorkoutActive(isWorkoutFocusActive());
    };
    syncFocus();
    window.addEventListener(WORKOUT_FOCUS_EVENT, syncFocus as EventListener);
    return () => {
      window.removeEventListener(WORKOUT_FOCUS_EVENT, syncFocus as EventListener);
    };
  }, []);

  const isHidden = HIDDEN_VIEWS.has(currentView) || isWorkoutActive;

  useEffect(() => {
    const isMobileNavVisible = !isHidden;
    let isChatMaximized = false;
    let isSyncing = false;

    const runSync = () => {
      if (isSyncing) return;
      isSyncing = true;
      try {
        syncTawkMobileLauncherPosition({
          isMobileNavVisible,
          isChatMaximized,
          isQuickSheetOpen: false,
          isWorkoutActive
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
        isWorkoutActive: false
      });
    };
  }, [isHidden, isWorkoutActive]);

  if (isHidden) {
    return null;
  }

  const navigateTo = (targetView: string) => {
    void triggerHaptic("light");
    setView(targetView);
    safeScrollToTop();
  };

  const activeTabId =
    currentView === "home"
      ? "home"
      : WORKOUT_VIEWS.has(currentView)
        ? "workouts"
        : PROGRESS_VIEWS.has(currentView)
          ? "progress"
          : CHALLENGE_VIEWS.has(currentView)
            ? "challenges"
            : PROFILE_VIEWS.has(currentView)
              ? "profile"
              : "home";

  return (
    <nav
      aria-label="Mobile Bottom Navigation"
      className="md:hidden fixed inset-x-0 bottom-0 z-30 bg-white/95 dark:bg-[#111114]/95 backdrop-blur-md border-t border-[#E5E5E5] dark:border-[#2A2A30] shadow-[0_-4px_20px_rgba(0,0,0,0.06)] dark:shadow-[0_-6px_24px_rgba(0,0,0,0.45)] transition-colors"
      style={{
        paddingBottom: "env(safe-area-inset-bottom, 0px)"
      }}
    >
      <div className="max-w-lg mx-auto h-[60px] px-1.5 grid grid-cols-5 items-center">
        {/* 1. Home */}
        <button
          type="button"
          onClick={() => navigateTo("home")}
          aria-current={activeTabId === "home" ? "page" : undefined}
          className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E10600] cursor-pointer"
        >
          <Home
            className={`w-[20px] h-[20px] transition-colors ${
              activeTabId === "home"
                ? "text-[#E10600]"
                : "text-[#666666] dark:text-[#BDBDBD]"
            }`}
          />
          <span
            className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
              activeTabId === "home"
                ? "font-bold text-[#E10600]"
                : "font-medium text-[#666666] dark:text-[#BDBDBD]"
            }`}
          >
            Home
          </span>
        </button>

        {/* 2. Workouts */}
        <button
          type="button"
          onClick={() => navigateTo("library")}
          aria-current={activeTabId === "workouts" ? "page" : undefined}
          className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E10600] cursor-pointer"
        >
          <PlayCircle
            className={`w-[20px] h-[20px] transition-colors ${
              activeTabId === "workouts"
                ? "text-[#E10600]"
                : "text-[#666666] dark:text-[#BDBDBD]"
            }`}
          />
          <span
            className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
              activeTabId === "workouts"
                ? "font-bold text-[#E10600]"
                : "font-medium text-[#666666] dark:text-[#BDBDBD]"
            }`}
          >
            Workouts
          </span>
        </button>

        {/* 3. Progress */}
        <button
          type="button"
          onClick={() => navigateTo("progress-tracker")}
          aria-current={activeTabId === "progress" ? "page" : undefined}
          className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E10600] cursor-pointer"
        >
          <Activity
            className={`w-[20px] h-[20px] transition-colors ${
              activeTabId === "progress"
                ? "text-[#E10600]"
                : "text-[#666666] dark:text-[#BDBDBD]"
            }`}
          />
          <span
            className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
              activeTabId === "progress"
                ? "font-bold text-[#E10600]"
                : "font-medium text-[#666666] dark:text-[#BDBDBD]"
            }`}
          >
            Progress
          </span>
        </button>

        {/* 4. Challenges */}
        <button
          type="button"
          onClick={() => navigateTo("challenges")}
          aria-current={activeTabId === "challenges" ? "page" : undefined}
          className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E10600] cursor-pointer"
        >
          <Trophy
            className={`w-[20px] h-[20px] transition-colors ${
              activeTabId === "challenges"
                ? "text-[#B58F1D] dark:text-[#D4AF37]"
                : "text-[#666666] dark:text-[#BDBDBD]"
            }`}
          />
          <span
            className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
              activeTabId === "challenges"
                ? "font-bold text-[#B58F1D] dark:text-[#D4AF37]"
                : "font-medium text-[#666666] dark:text-[#BDBDBD]"
            }`}
          >
            Challenges
          </span>
        </button>

        {/* 5. Profile */}
        <button
          type="button"
          onClick={() => navigateTo(user ? "profile" : "login")}
          aria-current={activeTabId === "profile" ? "page" : undefined}
          className="min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E10600] cursor-pointer"
        >
          {user?.photoURL && user.photoURL.trim() !== "" ? (
            <img
              src={user.photoURL}
              alt={user.displayName || "Profile"}
              referrerPolicy="no-referrer"
              className={`w-5 h-5 rounded-full object-cover border ${
                activeTabId === "profile"
                  ? "border-[#E10600] ring-2 ring-[#E10600]/30"
                  : "border-[#E5E5E5] dark:border-neutral-600"
              }`}
            />
          ) : user ? (
            <span
              className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center ${
                activeTabId === "profile"
                  ? "bg-[#E10600] text-white"
                  : "bg-[#F7F7F7] dark:bg-neutral-800 text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-neutral-700"
              }`}
            >
              {(user.displayName || user.email || "A").charAt(0).toUpperCase()}
            </span>
          ) : (
            <UserIcon
              className={`w-[20px] h-[20px] transition-colors ${
                activeTabId === "profile" ? "text-[#E10600]" : "text-[#666666] dark:text-[#BDBDBD]"
              }`}
            />
          )}
          <span
            className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
              activeTabId === "profile"
                ? "font-bold text-[#E10600]"
                : "font-medium text-[#666666] dark:text-[#BDBDBD]"
            }`}
          >
            {user ? "Profile" : "Sign In"}
          </span>
        </button>
      </div>
    </nav>
  );
}
