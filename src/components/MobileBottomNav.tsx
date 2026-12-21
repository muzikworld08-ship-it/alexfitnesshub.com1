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
  User as UserIcon,
  Utensils
} from "lucide-react";
import { useAuthUser } from "../context/AppContext";
import { triggerHaptic } from "../platform/nativeBridge";
import { safeScrollToTop } from "../utils/iosCompat";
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

  const isGuestWelcome = !user && currentView === "home";
  const isHidden =
    HIDDEN_VIEWS.has(currentView) ||
    isGuestWelcome ||
    isWorkoutActive ||
    isCameraOpen;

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
        className="fixed inset-x-0 bottom-0 z-30 bg-[var(--surface)] dark:bg-[#08080B] border-t border-[var(--border)] dark:border-white/10 shadow-[0_-4px_18px_rgba(0,0,0,0.08)] dark:shadow-[0_-6px_24px_rgba(0,0,0,0.6)]"
        style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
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
                    isActive ? "text-[#D50000] dark:text-[#E53935]" : "text-[var(--text-muted)] dark:text-neutral-400"
                  }`}
                />
                <span
                  className={`text-[10px] leading-none tracking-tight whitespace-nowrap ${
                    isActive
                      ? "font-bold text-[#D50000] dark:text-[#E53935]"
                      : "font-medium text-[var(--text-muted)] dark:text-neutral-400"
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
        className="absolute top-0 inset-x-1.5 h-[2px] rounded-full bg-[#E53935] shadow-[0_0_8px_#E53935]"
      />
    ) : null;

  const getTabCls = (id: string) =>
    `relative min-w-0 min-h-[48px] px-0.5 flex flex-col items-center justify-center gap-1 rounded-xl transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-[#E53935] cursor-pointer ${
      activeTabId === id ? "bg-[#E53935]/10 shadow-[0_0_16px_rgba(229,57,53,0.22)]" : ""
    }`;

  const getLabelCls = (id: string) =>
    `text-[10px] leading-none tracking-[-0.02em] whitespace-nowrap ${
      activeTabId === id
        ? "font-bold text-[#D50000] dark:text-[#E53935]"
        : "font-medium text-[var(--text-muted)] dark:text-neutral-400"
    }`;

  const getIconCls = (id: string) =>
    `w-[18px] h-[18px] shrink-0 transition-colors ${
      activeTabId === id ? "text-[#D50000] dark:text-[#E53935]" : "text-[var(--text-muted)] dark:text-neutral-400"
    }`;

  return (
    <nav
      aria-label="Primary Bottom Navigation"
      className="fixed inset-x-0 bottom-0 z-30 bg-[var(--surface)] dark:bg-[#08080B] border-t border-[var(--border)] dark:border-white/10 shadow-[0_-4px_18px_rgba(0,0,0,0.08)] dark:shadow-[0_-6px_24px_rgba(0,0,0,0.6)]"
      style={{
        paddingBottom: "env(safe-area-inset-bottom, 0px)"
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
          {user?.photoURL && user.photoURL.trim() !== "" ? (
            <img
              src={user.photoURL}
              alt={user.displayName || "Profile"}
              referrerPolicy="no-referrer"
              className={`w-[18px] h-[18px] rounded-full object-cover border shrink-0 ${
                activeTabId === "profile"
                  ? "border-[#E53935] ring-2 ring-[#E53935]/30"
                  : "border-[#E5E5E5] dark:border-white/20"
              }`}
            />
          ) : user ? (
            <span
              className={`w-[18px] h-[18px] rounded-full text-[9px] font-bold flex items-center justify-center shrink-0 ${
                activeTabId === "profile"
                  ? "bg-[#E53935] text-white"
                  : "bg-[#F7F7F7] dark:bg-white/10 text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-white/15"
              }`}
            >
              {(user.displayName || user.email || "A").charAt(0).toUpperCase()}
            </span>
          ) : (
            <UserIcon className={getIconCls("profile")} />
          )}
          <span className={getLabelCls("profile")}>Profile</span>
        </button>
      </div>
    </nav>
  );
}

export default React.memo(MobileBottomNav);
