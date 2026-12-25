import React, { useEffect, useState } from "react";
import {
  Activity,
  BookOpen,
  Dumbbell,
  FileText,
  Footprints,
  Home,
  LogIn,
  Plus,
  ShoppingBag,
  Trophy,
  User as UserIcon,
  Utensils,
  X
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { isModuleShellView } from "../constants/routes";
import { useAuthUser } from "../context/AppContext";
import { triggerHaptic } from "../platform/nativeBridge";
import { registerOverlayBackHandler } from "../utils/backNavigation";
import { safeScrollToTop } from "../utils/iosCompat";
import { useNavPreview } from "../utils/navPreview";
import {
  CAMERA_ACTIVE_EVENT,
  WORKOUT_FOCUS_EVENT,
  isCameraActive,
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
  "start",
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
  "training-hub",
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
  "free-workout",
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

const NUTRITION_VIEWS = new Set(["nutrition"]);

const PROFILE_VIEWS = new Set([
  "profile",
  "account",
  "dashboard",
  "settings",
  "preferences",
  "handbook",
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

function MobileBottomNav({ currentView, setView }: MobileBottomNavProps) {
  const { user } = useAuthUser();
  const isNewNav = useNavPreview();
  const shouldReduceMotion = useReducedMotion();
  const [quickOpen, setQuickOpen] = useState(false);
  const [isWorkoutActive, setIsWorkoutActive] = useState<boolean>(() => isWorkoutFocusActive());
  const [isCameraOpen, setIsCameraOpen] = useState<boolean>(() => isCameraActive());

  useEffect(() => {
    const syncFocus = () => setIsWorkoutActive(isWorkoutFocusActive());
    const syncCamera = () => setIsCameraOpen(isCameraActive());
    syncFocus();
    syncCamera();
    window.addEventListener(WORKOUT_FOCUS_EVENT, syncFocus as EventListener);
    window.addEventListener(CAMERA_ACTIVE_EVENT, syncCamera as EventListener);
    return () => {
      window.removeEventListener(WORKOUT_FOCUS_EVENT, syncFocus as EventListener);
      window.removeEventListener(CAMERA_ACTIVE_EVENT, syncCamera as EventListener);
    };
  }, []);

  // Ensure Android / hardware Back closes the quick-action sheet before popping routes
  useEffect(() => {
    if (!quickOpen) return;
    return registerOverlayBackHandler("bottom-nav-quick-actions", () => {
      setQuickOpen(false);
      return true;
    });
  }, [quickOpen]);

  // Close sheet on route change
  useEffect(() => {
    setQuickOpen(false);
  }, [currentView]);

  const isStartPath =
    typeof window !== "undefined" &&
    window.location.pathname.replace(/\/+$/, "").startsWith("/start");
  const isGuestWelcome = !user && currentView === "home";
  const isHidden =
    HIDDEN_VIEWS.has(currentView) ||
    isStartPath ||
    isModuleShellView(currentView) ||
    isGuestWelcome ||
    isWorkoutActive ||
    isCameraOpen;

  if (isHidden) {
    return null;
  }

  const navigateTo = (targetView: string) => {
    void triggerHaptic("light");
    setQuickOpen(false);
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
        className="fixed inset-x-0 bottom-0 z-30 bg-[var(--nav)] border-t border-[var(--line)] shadow-[0_-4px_18px_rgba(0,0,0,0.08)]"
        style={{ paddingBottom: "var(--safe-bottom, env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="max-w-lg mx-auto h-[var(--nav-h,60px)] px-1 grid grid-cols-5 items-center">
          {publicTabs.map((tab) => {
            const IconComp = tab.icon;
            const isActive = publicActiveTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateTo(tab.view)}
                aria-current={isActive ? "page" : undefined}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 rounded-xl transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-[var(--nav-active)] cursor-pointer ${
                  isActive ? "bg-[var(--nav-active)]/10" : ""
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-3 h-[2px] rounded-full bg-[var(--nav-active)]"
                  />
                )}
                <IconComp
                  className={`w-[20px] h-[20px] transition-colors ${
                    isActive ? "text-[var(--nav-active)]" : "text-[var(--fg-muted)]"
                  }`}
                />
                <span
                  className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
                    isActive
                      ? "font-bold text-[var(--nav-active)]"
                      : "font-medium text-[var(--fg-muted)]"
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
          : NUTRITION_VIEWS.has(currentView)
            ? "nutrition"
            : CARDIO_VIEWS.has(currentView)
              ? "cardio"
              : PROFILE_VIEWS.has(currentView)
                ? "profile"
                : "home";

  const renderTabGlow = (id: string) =>
    activeTabId === id ? (
      <span
        aria-hidden="true"
        className="absolute top-0 inset-x-1.5 h-[2px] rounded-full bg-[var(--nav-active)]"
      />
    ) : null;

  const getTabCls = (id: string) =>
    `relative min-w-0 min-h-[48px] px-0.5 flex flex-col items-center justify-center gap-1 rounded-xl transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-[var(--nav-active)] cursor-pointer ${
      activeTabId === id ? "bg-[var(--nav-active)]/10" : ""
    }`;

  const getLabelCls = (id: string) =>
    `text-[10px] leading-none tracking-[-0.02em] whitespace-nowrap ${
      activeTabId === id
        ? "font-bold text-[var(--nav-active)]"
        : "font-medium text-[var(--fg-muted)]"
    }`;

  const getIconCls = (id: string) =>
    `w-[18px] h-[18px] shrink-0 transition-colors ${
      activeTabId === id ? "text-[var(--nav-active)]" : "text-[var(--fg-muted)]"
    }`;

  const renderProfileAvatar = (sizeCls: string) => {
    if (user?.photoURL && user.photoURL.trim() !== "") {
      return (
        <img
          src={user.photoURL}
          alt={user.displayName || "Profile"}
          referrerPolicy="no-referrer"
          className={`${sizeCls} rounded-full object-cover border shrink-0 ${
            activeTabId === "profile"
              ? "border-[var(--nav-active)] ring-2 ring-[var(--nav-active)]/30"
              : "border-[var(--line)]"
          }`}
        />
      );
    }
    if (user) {
      return (
        <span
          className={`${sizeCls} rounded-full text-[9px] font-bold flex items-center justify-center shrink-0 ${
            activeTabId === "profile"
              ? "bg-[var(--nav-active)] text-[var(--accent-contrast)]"
              : "bg-[var(--surface-2)] text-[var(--fg)] border border-[var(--line)]"
          }`}
        >
          {(user.displayName || user.email || "A").charAt(0).toUpperCase()}
        </span>
      );
    }
    return <UserIcon className={getIconCls("profile")} />;
  };

  if (isNewNav) {
    const newTabCls = (id: string) =>
      `relative min-w-0 min-h-[48px] px-0.5 flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-[var(--nav-active)] cursor-pointer ${
        activeTabId === id ? "text-[var(--nav-active)]" : "text-[var(--fg-muted)]"
      }`;

    const newLabelCls = (id: string) =>
      `text-[9.5px] sm:text-[10px] leading-none tracking-[-0.03em] whitespace-nowrap truncate max-w-full ${
        activeTabId === id
          ? "font-bold text-[var(--nav-active)]"
          : "font-medium text-[var(--fg-muted)]"
      }`;

    const quickActions = [
      {
        id: "start-workout",
        label: "Start Workout",
        subtitle: "Open your training programs & today's session",
        view: "challenges",
        icon: Dumbbell
      },
      {
        id: "log-meal",
        label: "Log Meal",
        subtitle: "Track calories, protein, carbs, and fats",
        view: "nutrition",
        icon: Utensils
      },
      {
        id: "record-cardio",
        label: "Record Cardio",
        subtitle: "Start a run, walk, ride, or outdoor route",
        view: "cardio",
        icon: Footprints
      }
    ];

    return (
      <>
        <AnimatePresence>
          {quickOpen && (
            <>
              <motion.div
                key="quick-scrim"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: shouldReduceMotion ? 0.01 : 0.16 }}
                onClick={() => setQuickOpen(false)}
                aria-hidden="true"
                className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px]"
              />
              <motion.div
                key="quick-sheet"
                role="dialog"
                aria-modal="true"
                aria-label="Quick Actions"
                data-no-tab-swipe="true"
                initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 28, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 22, scale: 0.96 }}
                transition={{ duration: shouldReduceMotion ? 0.01 : 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="fixed inset-x-3 z-50 max-w-md mx-auto rounded-3xl bg-[var(--surface)] border border-[var(--line)] shadow-2xl p-3 space-y-2"
                style={{
                  bottom: "calc(var(--nav-h, 60px) + var(--safe-bottom, env(safe-area-inset-bottom, 0px)) + 2.5rem)"
                }}
              >
                <div className="flex items-center justify-between px-2 pt-1 pb-1.5 border-b border-[var(--line)]">
                  <span className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
                    Quick Action
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuickOpen(false)}
                    aria-label="Close quick actions"
                    className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--surface-2)] text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-1.5">
                  {quickActions.map((action) => {
                    const IconComp = action.icon;
                    return (
                      <button
                        key={action.id}
                        type="button"
                        onClick={() => navigateTo(action.view)}
                        className="w-full min-h-[54px] px-3 py-2.5 rounded-2xl bg-[var(--surface-2)] hover:bg-[var(--primary)]/10 border border-[var(--line)] hover:border-[var(--primary)]/40 flex items-center gap-3 text-left transition cursor-pointer active:scale-[0.99]"
                      >
                        <span className="w-10 h-10 rounded-xl bg-[var(--primary)] text-[var(--accent-contrast)] flex items-center justify-center shrink-0">
                          <IconComp className="w-5 h-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-bold text-[var(--fg)] leading-tight">
                            {action.label}
                          </span>
                          <span className="block text-[11px] text-[var(--fg-muted)] leading-snug truncate">
                            {action.subtitle}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        <nav
          aria-label="Primary Bottom Navigation (Preview)"
          data-no-tab-swipe="true"
          className="fixed inset-x-0 bottom-0 z-40 pointer-events-none px-2.5 sm:px-4"
          style={{
            paddingBottom: "calc(var(--safe-bottom, env(safe-area-inset-bottom, 0px)) + 0.5rem)"
          }}
        >
          <div className="pointer-events-auto relative max-w-lg mx-auto h-[var(--nav-h,60px)] rounded-[28px] bg-[var(--nav)]/95 backdrop-blur-xl border border-[var(--line)] shadow-[0_8px_28px_rgba(0,0,0,0.18)] px-1.5 grid grid-cols-[1fr_1fr_1fr_58px_1fr_1fr_1fr] items-center">
            {/* Left 3: Home, Challenges, Progress */}
            <button
              type="button"
              onClick={() => navigateTo("home")}
              aria-current={activeTabId === "home" ? "page" : undefined}
              className={newTabCls("home")}
            >
              <Home className={getIconCls("home")} />
              <span className={newLabelCls("home")}>Home</span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo("challenges")}
              aria-current={activeTabId === "challenges" ? "page" : undefined}
              className={newTabCls("challenges")}
            >
              <Trophy className={getIconCls("challenges")} />
              <span className={newLabelCls("challenges")}>Challenges</span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo("progress-tracker")}
              aria-current={activeTabId === "progress" ? "page" : undefined}
              className={newTabCls("progress")}
            >
              <Activity className={getIconCls("progress")} />
              <span className={newLabelCls("progress")}>Progress</span>
            </button>

            {/* Center raised + button */}
            <div className="relative flex items-center justify-center">
              <button
                type="button"
                aria-label={quickOpen ? "Close quick actions" : "Open quick actions"}
                aria-expanded={quickOpen}
                onClick={() => {
                  void triggerHaptic("light");
                  setQuickOpen((prev) => !prev);
                }}
                className="w-[54px] h-[54px] -mt-7 rounded-full bg-[var(--primary)] text-[var(--accent-contrast)] border-[4px] border-[var(--bg)] shadow-[0_10px_24px_rgba(0,0,0,0.28)] flex items-center justify-center transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] cursor-pointer"
              >
                <Plus
                  className={`w-6 h-6 stroke-[2.5] transition-transform duration-200 ${
                    quickOpen ? "rotate-45" : ""
                  }`}
                />
              </button>
            </div>

            {/* Right 3: Nutrition, Cardio, Profile */}
            <button
              type="button"
              onClick={() => navigateTo("nutrition")}
              aria-current={activeTabId === "nutrition" ? "page" : undefined}
              className={newTabCls("nutrition")}
            >
              <Utensils className={getIconCls("nutrition")} />
              <span className={newLabelCls("nutrition")}>Nutrition</span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo("cardio")}
              aria-current={activeTabId === "cardio" ? "page" : undefined}
              className={newTabCls("cardio")}
            >
              <Footprints className={getIconCls("cardio")} />
              <span className={newLabelCls("cardio")}>Cardio</span>
            </button>

            <button
              type="button"
              onClick={() => navigateTo("profile")}
              aria-current={activeTabId === "profile" ? "page" : undefined}
              className={newTabCls("profile")}
            >
              {renderProfileAvatar("w-[19px] h-[19px]")}
              <span className={newLabelCls("profile")}>Profile</span>
            </button>
          </div>
        </nav>
      </>
    );
  }

  return (
    <nav
      aria-label="Primary Bottom Navigation"
      className="fixed inset-x-0 bottom-0 z-30 bg-[var(--nav)] border-t border-[var(--line)] shadow-[0_-4px_18px_rgba(0,0,0,0.08)]"
      style={{
        paddingBottom: "var(--safe-bottom, env(safe-area-inset-bottom, 0px))"
      }}
    >
      <div className="max-w-lg mx-auto h-[var(--nav-h,60px)] px-0.5 grid grid-cols-6 items-center">
        {/* 1. Home */}
        <button
          type="button"
          onClick={() => navigateTo("home")}
          aria-current={activeTabId === "home" ? "page" : undefined}
          className={getTabCls("home")}
        >
          {renderTabGlow("home")}
          <Home className={getIconCls("home")} />
          <span className={getLabelCls("home")}>Home</span>
        </button>

        {/* 2. Challenges */}
        <button
          type="button"
          onClick={() => navigateTo("challenges")}
          aria-current={activeTabId === "challenges" ? "page" : undefined}
          className={getTabCls("challenges")}
        >
          {renderTabGlow("challenges")}
          <Trophy className={getIconCls("challenges")} />
          <span className={getLabelCls("challenges")}>Challenges</span>
        </button>

        {/* 3. Progress */}
        <button
          type="button"
          onClick={() => navigateTo("progress-tracker")}
          aria-current={activeTabId === "progress" ? "page" : undefined}
          className={getTabCls("progress")}
        >
          {renderTabGlow("progress")}
          <Activity className={getIconCls("progress")} />
          <span className={getLabelCls("progress")}>Progress</span>
        </button>

        {/* 4. Nutrition */}
        <button
          type="button"
          onClick={() => navigateTo("nutrition")}
          aria-current={activeTabId === "nutrition" ? "page" : undefined}
          className={getTabCls("nutrition")}
        >
          {renderTabGlow("nutrition")}
          <Utensils className={getIconCls("nutrition")} />
          <span className={getLabelCls("nutrition")}>Nutrition</span>
        </button>

        {/* 5. Cardio */}
        <button
          type="button"
          onClick={() => navigateTo("cardio")}
          aria-current={activeTabId === "cardio" ? "page" : undefined}
          className={getTabCls("cardio")}
        >
          {renderTabGlow("cardio")}
          <Footprints className={getIconCls("cardio")} />
          <span className={getLabelCls("cardio")}>Cardio</span>
        </button>

        {/* 6. Profile */}
        <button
          type="button"
          onClick={() => navigateTo("profile")}
          aria-current={activeTabId === "profile" ? "page" : undefined}
          className={getTabCls("profile")}
        >
          {renderTabGlow("profile")}
          {renderProfileAvatar("w-[18px] h-[18px]")}
          <span className={getLabelCls("profile")}>Profile</span>
        </button>
      </div>
    </nav>
  );
}

export default React.memo(MobileBottomNav);
