import React, { useEffect, useState } from "react";
import {
  Activity,
  Apple,
  ChevronRight,
  Dumbbell,
  Flame,
  Home,
  LayoutList,
  PlayCircle,
  Plus,
  Sparkles,
  Trophy,
  User as UserIcon,
  X
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useApp } from "../context/AppContext";
import { triggerHaptic } from "../platform/nativeBridge";
import { safeScrollToTop } from "../utils/iosCompat";
import { syncTawkMobileLauncherPosition } from "../utils/tawkMobilePosition";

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
  "workout-generator"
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
  "dashboard",
  "progress-tracker",
  "tracker",
  "activity-tracker",
  "weekly-reports",
  "daily-habit-tracker",
  "daily-calibration-desk",
  "handbook",
  "weight-trajectory",
  "nutrition",
  "coach",
  "bmiCalculator",
  "my-digital-products",
  "pricing",
  "settings"
]);

export default function MobileBottomNav({ currentView, setView }: MobileBottomNavProps) {
  const { user } = useApp();
  const [isQuickSheetOpen, setIsQuickSheetOpen] = useState(false);

  useEffect(() => {
    setIsQuickSheetOpen(false);
  }, [currentView]);

  useEffect(() => {
    if (!isQuickSheetOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsQuickSheetOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isQuickSheetOpen]);

  useEffect(() => {
    const isMobileNavVisible = !HIDDEN_VIEWS.has(currentView);
    let isChatMaximized = false;
    let isSyncing = false;

    const runSync = () => {
      if (isSyncing) return;
      isSyncing = true;
      try {
        syncTawkMobileLauncherPosition({
          isMobileNavVisible,
          isChatMaximized,
          isQuickSheetOpen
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
        isQuickSheetOpen: false
      });
    };
  }, [currentView, isQuickSheetOpen]);

  if (HIDDEN_VIEWS.has(currentView)) {
    return null;
  }

  const navigateTo = (targetView: string) => {
    void triggerHaptic("light");
    setIsQuickSheetOpen(false);
    setView(targetView);
    safeScrollToTop();
  };

  const activeTabId =
    currentView === "home"
      ? "home"
      : currentView === "community"
        ? "feed"
        : WORKOUT_VIEWS.has(currentView)
          ? "workouts"
          : CHALLENGE_VIEWS.has(currentView)
            ? "challenges"
            : PROFILE_VIEWS.has(currentView)
              ? "profile"
              : "home";

  const quickActions = [
    {
      id: "quick-daily-plan",
      title: "Start Today's Workout",
      subtitle: "Open your active daily schedule and drills",
      icon: Dumbbell,
      target: "daily-plan",
      accentClass: "bg-[#E10600] text-white"
    },
    {
      id: "quick-progress",
      title: "Log Weight & Activity",
      subtitle: "Record sessions, weigh-ins, and Apple Health sync",
      icon: Activity,
      target: "progress-tracker",
      accentClass: "bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-[#303030] text-[#D4AF37]"
    },
    {
      id: "quick-nutrition",
      title: "Snap Meal & Macros",
      subtitle: "Analyze food photos and daily protein targets",
      icon: Apple,
      target: "nutrition",
      accentClass: "bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white"
    },
    {
      id: "quick-coach",
      title: "Ask AI Fitness Coach",
      subtitle: "Get form, recovery, and macro adjustments",
      icon: Sparkles,
      target: "coach",
      accentClass: "bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-[#303030] text-[#E10600]"
    },
    {
      id: "quick-challenges",
      title: "90-Day & 180-Day Challenges",
      subtitle: "Browse structured strength and shred programs",
      icon: Flame,
      target: "challenges",
      accentClass: "bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-[#303030] text-[#D4AF37]"
    }
  ];

  return (
    <>
      {/* Mobile-Only Floating Bottom Dock + Red Quick-Action FAB */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="md:hidden fixed inset-x-0 z-30 px-3 pointer-events-none"
        style={{
          bottom: "max(10px, env(safe-area-inset-bottom, 10px))"
        }}
      >
        <div className="relative max-w-md mx-auto">
          {/* Floating Circular Red Quick-Action Button */}
          <button
            type="button"
            onClick={() => {
              void triggerHaptic("medium");
              setIsQuickSheetOpen((prev) => !prev);
            }}
            aria-label={isQuickSheetOpen ? "Close quick actions" : "Open quick workout actions"}
            aria-expanded={isQuickSheetOpen}
            className={`pointer-events-auto absolute -top-14 right-1 w-12 h-12 rounded-full flex items-center justify-center shadow-[0_8px_22px_rgba(225,6,0,0.4)] border border-white/25 transition-transform duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E10600] cursor-pointer ${
              isQuickSheetOpen
                ? "bg-[#171717] dark:bg-[#1C1C1C] text-[#D4AF37] rotate-45"
                : "bg-[#E10600] hover:bg-[#B80500] text-white"
            }`}
          >
            <Plus className="w-5 h-5 stroke-[2.5]" />
          </button>

          {/* Adaptive Light/Dark Floating Navigation Bar */}
          <div className="pointer-events-auto bg-white/95 dark:bg-[#141414]/95 backdrop-blur-md border border-[#E5E5E5] dark:border-[#303030] rounded-[24px] shadow-[0_12px_32px_rgba(0,0,0,0.14)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.65)] px-1.5 h-[56px] grid grid-cols-5 items-center transition-colors">
            {/* 1. Home */}
            <button
              type="button"
              onClick={() => navigateTo("home")}
              aria-current={activeTabId === "home" ? "page" : undefined}
              className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E10600] cursor-pointer"
            >
              <Home
                className={`w-[19px] h-[19px] transition-colors ${
                  activeTabId === "home"
                    ? "text-[#E10600] fill-[#E10600]/15"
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

            {/* 2. Feed */}
            <button
              type="button"
              onClick={() => navigateTo("community")}
              aria-current={activeTabId === "feed" ? "page" : undefined}
              className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E10600] cursor-pointer"
            >
              <LayoutList
                className={`w-[19px] h-[19px] transition-colors ${
                  activeTabId === "feed" ? "text-[#E10600]" : "text-[#666666] dark:text-[#BDBDBD]"
                }`}
              />
              <span
                className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
                  activeTabId === "feed"
                    ? "font-bold text-[#E10600]"
                    : "font-medium text-[#666666] dark:text-[#BDBDBD]"
                }`}
              >
                Feed
              </span>
            </button>

            {/* 3. Workouts */}
            <button
              type="button"
              onClick={() => navigateTo("library")}
              aria-current={activeTabId === "workouts" ? "page" : undefined}
              className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E10600] cursor-pointer"
            >
              <PlayCircle
                className={`w-[19px] h-[19px] transition-colors ${
                  activeTabId === "workouts"
                    ? "text-[#E10600] fill-[#E10600]/15"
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

            {/* 4. Challenges */}
            <button
              type="button"
              onClick={() => navigateTo("challenges")}
              aria-current={activeTabId === "challenges" ? "page" : undefined}
              className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E10600] cursor-pointer"
            >
              <Trophy
                className={`w-[19px] h-[19px] transition-colors ${
                  activeTabId === "challenges"
                    ? "text-[#B58F1D] dark:text-[#D4AF37] fill-[#D4AF37]/15"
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
              onClick={() => navigateTo(user ? "dashboard" : "login")}
              aria-current={activeTabId === "profile" ? "page" : undefined}
              className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E10600] cursor-pointer"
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
                  className={`w-[19px] h-[19px] transition-colors ${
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
        </div>
      </nav>

      {/* Mobile Quick-Action Bottom Sheet */}
      <AnimatePresence>
        {isQuickSheetOpen && (
          <div className="md:hidden fixed inset-0 z-[120] flex flex-col justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setIsQuickSheetOpen(false)}
              className="absolute inset-0 bg-black/70 backdrop-blur-xs"
            />
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              role="dialog"
              aria-modal="true"
              aria-label="Quick Workout Actions"
              className="relative w-full bg-white dark:bg-[#1C1C1C] text-[#171717] dark:text-white rounded-t-3xl border-t border-[#E5E5E5] dark:border-[#303030] shadow-2xl px-4 pt-2"
              style={{
                paddingBottom: "max(1.5rem, env(safe-area-inset-bottom, 1.5rem))"
              }}
            >
              {/* Centered Drag Handle */}
              <div className="w-10 h-1.5 bg-neutral-300 dark:bg-neutral-700 rounded-full mx-auto my-2.5" />

              <div className="flex items-center justify-between pb-3 border-b border-[#E5E5E5] dark:border-[#303030]">
                <div>
                  <h3 className="text-base font-bold text-[#171717] dark:text-white tracking-tight">
                    Quick Training Actions
                  </h3>
                  <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
                    Jump straight into a workout, nutrition check, or metric log
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsQuickSheetOpen(false)}
                  aria-label="Close quick actions"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-neutral-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="py-2 divide-y divide-[#E5E5E5] dark:divide-[#303030]">
                {quickActions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      onClick={() => {
                        if (action.id === "quick-daily-plan") {
                          try {
                            window.sessionStorage.setItem("afh_focus_gif_player", "1");
                          } catch {}
                        }
                        navigateTo(action.target);
                      }}
                      className="w-full min-h-[58px] py-2.5 px-2 flex items-center gap-3.5 text-left rounded-xl hover:bg-[#F7F7F7] dark:hover:bg-[#242424] active:scale-[0.99] transition cursor-pointer"
                    >
                      <span
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${action.accentClass}`}
                      >
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-[#171717] dark:text-white truncate">
                          {action.title}
                        </span>
                        <span className="block text-xs text-[#666666] dark:text-[#BDBDBD] truncate">
                          {action.subtitle}
                        </span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-[#666666] dark:text-neutral-500 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
