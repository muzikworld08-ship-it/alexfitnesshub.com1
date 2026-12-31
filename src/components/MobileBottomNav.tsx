import React, { useEffect, useState } from "react";
import {
  BookOpen,
  Dumbbell,
  FileText,
  Footprints,
  Home,
  LogIn,
  ShoppingBag,
  User as UserIcon,
  Utensils
} from "lucide-react";
import { useAuthUser } from "../context/AppContext";
import { safeScrollToTop } from "../utils/iosCompat";
import {
  CAMERA_ACTIVE_EVENT,
  CARDIO_LIVE_EVENT,
  WORKOUT_FOCUS_EVENT,
  isCameraActive,
  isCardioLiveActive,
  isWorkoutFocusActive
} from "../utils/workoutFocusSignal";
import UnifiedBottomNav, { type UnifiedNavItem } from "./UnifiedBottomNav";

interface MobileBottomNavProps {
  currentView: string;
  setView: (view: string) => void;
}

const AUTH_VIEWS = new Set(["login", "signin", "signup", "register", "auth"]);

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
  "progress-tracker",
  "tracker",
  "activity-tracker",
  "strength",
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
  "calculator",
  "my-digital-products",
  "pricing",
  "community",
  "success-stories",
  "weight-trajectory",
  "weekly-reports",
  "daily-habit-tracker",
  "daily-calibration-desk"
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
  const [isCardioLive, setIsCardioLive] = useState<boolean>(() => isCardioLiveActive());

  useEffect(() => {
    const syncFocus = () => setIsWorkoutActive(isWorkoutFocusActive());
    const syncCamera = () => setIsCameraOpen(isCameraActive());
    const syncCardio = () => setIsCardioLive(isCardioLiveActive());
    syncFocus();
    syncCamera();
    syncCardio();
    window.addEventListener(WORKOUT_FOCUS_EVENT, syncFocus as EventListener);
    window.addEventListener(CAMERA_ACTIVE_EVENT, syncCamera as EventListener);
    window.addEventListener(CARDIO_LIVE_EVENT, syncCardio as EventListener);
    return () => {
      window.removeEventListener(WORKOUT_FOCUS_EVENT, syncFocus as EventListener);
      window.removeEventListener(CAMERA_ACTIVE_EVENT, syncCamera as EventListener);
      window.removeEventListener(CARDIO_LIVE_EVENT, syncCardio as EventListener);
    };
  }, []);

  const isStartPath =
    typeof window !== "undefined" &&
    window.location.pathname.replace(/\/+$/, "").startsWith("/start");
  const isGuestWelcome = !user && currentView === "home";
  const isHidden =
    HIDDEN_VIEWS.has(currentView) ||
    isStartPath ||
    isGuestWelcome ||
    isWorkoutActive ||
    isCameraOpen ||
    isCardioLive;

  if (isHidden) {
    return null;
  }

  const navigateTo = (targetView: string, currentActiveTabId?: string) => {
    if (currentActiveTabId && targetView === currentActiveTabId && currentView === targetView) {
      safeScrollToTop();
      return;
    }
    setView(targetView);
  };

  if (!user) {
    const publicActiveTab =
      currentView === "education"
        ? "education"
        : STORE_VIEWS.has(currentView)
          ? "store"
          : JOURNAL_VIEWS.has(currentView)
            ? "printable-pdfs"
            : AUTH_VIEWS.has(currentView)
              ? "login"
              : "home";

    const publicTabs: UnifiedNavItem[] = [
      { id: "home", label: "Home", icon: Home },
      { id: "store", label: "Store", icon: ShoppingBag },
      { id: "printable-pdfs", label: "Journal", icon: FileText },
      { id: "education", label: "Education", icon: BookOpen },
      { id: "login", label: "Sign In", icon: LogIn }
    ];

    return (
      <UnifiedBottomNav
        items={publicTabs}
        activeId={publicActiveTab}
        onNavigate={(item) => navigateTo(item.id, publicActiveTab)}
        ariaLabel="Public Bottom Navigation"
        zIndexClass="z-40"
      />
    );
  }

  const activeTabId =
    currentView === "home"
      ? "home"
      : WORKOUT_VIEWS.has(currentView)
        ? "challenges"
        : NUTRITION_VIEWS.has(currentView)
          ? "nutrition"
          : CARDIO_VIEWS.has(currentView)
            ? "cardio"
            : PROFILE_VIEWS.has(currentView)
              ? "profile"
              : "home";

  const avatarIconNode =
    user.photoURL && user.photoURL.trim() !== "" ? (
      <img
        src={user.photoURL}
        alt={user.displayName || "Profile"}
        referrerPolicy="no-referrer"
        className={`w-[20px] h-[20px] rounded-full object-cover border shrink-0 ${
          activeTabId === "profile"
            ? "border-[var(--nav-active)] ring-2 ring-[var(--nav-active)]/30"
            : "border-[var(--line)]"
        }`}
      />
    ) : undefined;

  const mainTabs: UnifiedNavItem[] = [
    { id: "home", label: "Home", icon: Home },
    { id: "challenges", label: "Workout", icon: Dumbbell },
    { id: "nutrition", label: "Nutrition", icon: Utensils },
    { id: "cardio", label: "Cardio", icon: Footprints },
    { id: "profile", label: "Profile", icon: UserIcon, customIconNode: avatarIconNode }
  ];

  return (
    <UnifiedBottomNav
      items={mainTabs}
      activeId={activeTabId}
      onNavigate={(item) => navigateTo(item.id, activeTabId)}
      ariaLabel="Main Bottom Navigation"
      zIndexClass="z-40"
    />
  );
}

export default React.memo(MobileBottomNav);
