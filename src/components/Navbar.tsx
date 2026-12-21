import React, { useState, useEffect, useMemo } from "react";
import { useApp, isEmailAdmin, checkIsUserPremium } from "../context/AppContext";
import { hasPaidAccess, redirectToUpgradePricing } from "../utils/accessControl";
import {
  LayoutGrid, X, Shield, Lock, ChevronLeft, Calendar,
  Sparkles, BookOpen, Activity, Heart, Users, Video,
  BarChart3, Calculator, Crown, Star, Dumbbell,
  ShoppingBag, FileText, Repeat, Settings, Search, Footprints,
  User as UserIcon, Home, Bookmark, Bell, Trophy, CheckCircle2, Circle, Clock
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import Logo from "./Logo";
import { OptimizedImage } from "./OptimizedImage";
import { PWAInstallButton } from "./PWAInstallButton";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { safeScrollToTop, safeStorageGet, safeStorageSet } from "../utils/iosCompat";
import SocialLinksBar from "./SocialLinksBar";
import { BRAND_CONTACTS } from "../constants/socialLinks";
import { getAllScheduledMorningNotifications } from "../utils/notificationScheduler";
import { getSavedReminderSchedule, formatTime12Hour, REMINDER_SCHEDULE_EVENT } from "../utils/pushNotificationService";
import { registerOverlayBackHandler, triggerAppBack } from "../utils/backNavigation";
import { formatAthleteHandle } from "../utils/username";
import { OFFICIAL_GYM_BG_URL, OFFICIAL_GYM_LANDSCAPE_FALLBACK_URL } from "../constants/branding";
import {
  loadNotificationHistory,
  markNotificationRead,
  NotificationHistoryItem
} from "../services/fcmNotificationService";
import { resolveViewFromPath } from "../constants/routes";

interface NavbarProps {
  currentView: string;
  setView: (view: string) => void;
  onOpenAuth: () => void;
  onBack?: () => void;
}

type DrawerCategoryId =
  | "workout-library"
  | "performance-progress"
  | "cardio-daily"
  | "community-stories"
  | "membership-account"
  | "settings-admin";

interface DrawerMenuItem {
  id: string;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  category: DrawerCategoryId;
  isHighlight?: boolean;
  isProBadge?: boolean;
  adminOnly?: boolean;
}

const DRAWER_CATEGORIES: { id: DrawerCategoryId; title: string }[] = [
  { id: "workout-library", title: "Workout Library" },
  { id: "performance-progress", title: "Performance and Progress" },
  { id: "cardio-daily", title: "Cardio and Daily Planning" },
  { id: "community-stories", title: "Community and Transformation" },
  { id: "membership-account", title: "Membership and Account" },
  { id: "settings-admin", title: "Settings and Administration" }
];

interface ReminderTaskItem {
  id: string;
  text: string;
  done: boolean;
  category: string;
}

const DEFAULT_DAILY_REMINDER_TASKS: ReminderTaskItem[] = [
  { id: "task-workout", text: "Complete today's workout session", done: false, category: "Workout" },
  { id: "task-hydration", text: "Hydrate: Log at least 3.0L of pure water", done: false, category: "Hydration" },
  { id: "task-protein", text: "Log meal macros: Aim for 1.8g of protein per kg", done: false, category: "Nutrition" },
  { id: "task-weight", text: "Register morning weight in telemetry logs", done: false, category: "Tracking" },
];

function readTodayReminderTasks(): ReminderTaskItem[] {
  try {
    const saved = safeStorageGet("alexfit_daily_tasks_state");
    const lastSavedDate = safeStorageGet("alexfit_daily_tasks_date");
    const todayStr = new Date().toDateString();
    if (saved && lastSavedDate === todayStr) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Fallback to default tasks
  }
  return DEFAULT_DAILY_REMINDER_TASKS;
}

export default function Navbar({ currentView, setView, onBack }: NavbarProps) {
  const { user } = useApp();
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isRemindersOpen, setIsRemindersOpen] = useState(false);
  const [menuSearch, setMenuSearch] = useState("");
  const [reminderTasks, setReminderTasks] = useState<ReminderTaskItem[]>(() => readTodayReminderTasks());
  const [scheduledCount, setScheduledCount] = useState<number>(0);
  const [scheduleTimeLabel, setScheduleTimeLabel] = useState<string>(() =>
    formatTime12Hour(getSavedReminderSchedule().scheduledTime)
  );
  const [inboxItems, setInboxItems] = useState<NotificationHistoryItem[]>([]);

  const isPremium = checkIsUserPremium(user);
  const isAdmin = Boolean(user?.role === "admin" || (user?.email && isEmailAdmin(user.email)));
  const [upgradeToast, setUpgradeToast] = useState<{ message: string; visible: boolean } | null>(null);

  const isPublicWelcomeHeader = !user && currentView === "home";
  const STORE_AND_PDF_VIEWS = useMemo(
    () =>
      new Set([
        "education",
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
        "printable-pdfs/success",
      ]),
    []
  );
  const isCleanStoreOrPdfHeader = STORE_AND_PDF_VIEWS.has(currentView);
  const isDarkForcedHeader = useMemo(() => {
    const FORCE_DARK_VIEWS = new Set([
      "challenges",
      "library",
      "workout-videos",
      "saved-exercises",
      "workout-generator",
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
      "nutrition",
      "lifestyle-academy",
      "daily-plan",
      "workout-engine",
    ]);
    return FORCE_DARK_VIEWS.has(currentView) || currentView.startsWith("custom-program");
  }, [currentView]);

  // Refresh reminder badge count from existing reminder/task state (no new backend)
  useEffect(() => {
    const syncReminders = () => {
      setReminderTasks(readTodayReminderTasks());
      const morningMap = getAllScheduledMorningNotifications();
      const morningKeys = Object.keys(morningMap);
      const sched = getSavedReminderSchedule();
      setScheduleTimeLabel(formatTime12Hour(sched.scheduledTime));
      setScheduledCount(morningKeys.length + (sched.enabled ? 1 : 0));
    };
    syncReminders();
    window.addEventListener(REMINDER_SCHEDULE_EVENT, syncReminders);
    window.addEventListener("storage", syncReminders);
    return () => {
      window.removeEventListener(REMINDER_SCHEDULE_EVENT, syncReminders);
      window.removeEventListener("storage", syncReminders);
    };
  }, [currentView, isRemindersOpen]);

  const toggleReminderTask = (taskId: string) => {
    setReminderTasks((prev) => {
      const next = prev.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t));
      safeStorageSet("alexfit_daily_tasks_state", JSON.stringify(next));
      safeStorageSet("alexfit_daily_tasks_date", new Date().toDateString());
      return next;
    });
  };

  useEffect(() => {
    if (!user?.uid) {
      setInboxItems([]);
      return;
    }
    let active = true;
    loadNotificationHistory(user.uid, 20).then((items) => {
      if (active) setInboxItems(items);
    });
    return () => {
      active = false;
    };
  }, [user?.uid, isRemindersOpen]);

  const unreadInboxCount = inboxItems.filter((item) =>
    item.readStatus ? item.readStatus !== "read" : !item.read && !item.readAt
  ).length;
  const pendingRemindersCount =
    unreadInboxCount + reminderTasks.filter((t) => !t.done).length + (scheduledCount > 0 ? 1 : 0);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMenuOpen(false);
        setIsRemindersOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!isRemindersOpen) return;
    return registerOverlayBackHandler("navbar-reminders", () => {
      setIsRemindersOpen(false);
      return true;
    });
  }, [isRemindersOpen]);

  useEffect(() => {
    if (!isMenuOpen) return;
    return registerOverlayBackHandler("navbar-menu", () => {
      setIsMenuOpen(false);
      return true;
    });
  }, [isMenuOpen]);

  useEffect(() => {
    if (!isMenuOpen) {
      setMenuSearch("");
    }
  }, [isMenuOpen]);

  const handleCustomNav = (targetView: string, _subview?: string, elementId?: string) => {
    setIsMenuOpen(false);
    setIsRemindersOpen(false);

    if (targetView === "pricing") {
      setView("pricing");
      safeScrollToTop();
      return;
    }

    setView(targetView);

    if (elementId) {
      setTimeout(() => {
        const el = document.getElementById(elementId);
        if (el) {
          try {
            el.scrollIntoView({ behavior: "smooth", block: "start" });
          } catch {
            el.scrollIntoView(true);
          }
        }
      }, 50);
    } else {
      safeScrollToTop();
    }
  };

  // Canonical grouped menu items (keeps Challenges shortcut in MENU sheet per section 4.5)
  const drawerMenuItems: DrawerMenuItem[] = useMemo(() => [
    // 1. Workout Library & Programs
    { id: "free-workout", label: "Free Foundation Workout", desc: "3 full bodyweight sessions included free", icon: Dumbbell, category: "workout-library", isHighlight: true },
    { id: "challenges", label: "Challenges Hub", desc: "90-Day Immortal, 180-Day Home & active challenges", icon: Trophy, category: "workout-library", isHighlight: true },
    { id: "library", label: "Workout Library & Drills", desc: "Full exercise directory with form guides", icon: Activity, category: "workout-library" },
    { id: "lifestyle-academy", label: "Programs & Academy", desc: "Structured fitness courses, posture & daily habits", icon: BookOpen, category: "workout-library" },
    { id: "workout-videos", label: "Exercise Video Vault", desc: "HD form demonstrations & workouts", icon: Video, category: "workout-library" },
    { id: "saved-exercises", label: "Saved Exercises", desc: "Your bookmarked drills and movements", icon: Bookmark, category: "workout-library" },

    // 3. Performance and Progress
    { id: "progress-tracker", label: "Progress & Activity Tracker", desc: "Workouts, cardio, body measurements & weekly reports", icon: Activity, category: "performance-progress" },
    { id: "dashboard", label: "Athlete Performance Desk", desc: "Your metrics, streaks & performance reports", icon: Shield, category: "performance-progress" },
    { id: "weight-trajectory", label: "Weight Trajectory Logs", desc: "Biometric weigh-in graph & checkpoints", icon: BarChart3, category: "performance-progress" },
    { id: "daily-calibration-desk", label: "Biometric Calibration Desk", desc: "Hydration, calories & sleep targets", icon: Calculator, category: "performance-progress" },
    { id: "bmiCalculator", label: "Body Stats & Macro Calculator", desc: "Calculate BMI, daily calories & lean mass targets", icon: Calculator, category: "performance-progress" },

    // 4. Cardio and Daily Planning
    { id: "cardio", label: "Cardio Center & GPS Tracker", desc: "Live GPS routes, pace zones, personal records & sharing", icon: Footprints, category: "cardio-daily" },
    { id: "daily-plan", label: "My Daily Plan", desc: "Personalized daily schedule & drills", icon: Calendar, category: "cardio-daily" },
    { id: "nutrition", label: "Nutrition & Meal Matrix", desc: "Macro calibrator & localized diet plans", icon: Heart, category: "cardio-daily" },
    { id: "coach", label: "24/7 AI Nutrition & Fitness Coach", desc: "Personalized AI meal, allergy & workout advice", icon: Sparkles, category: "cardio-daily" },

    // 5. Community and Transformation
    { id: "home", label: "Home Page", desc: "Personalized dashboard & platform overview", icon: Home, category: "community-stories" },
    { id: "education", label: "Education & Training Hub", desc: "Programs showcase, video guides, fat-loss science & reviews", icon: BookOpen, category: "community-stories" },
    { id: "community", label: "Community Arena", desc: "Share updates & connect with athletes", icon: Users, category: "community-stories" },
    { id: "success-stories", label: "Transformation Stories", desc: "Verified athlete before/after reviews", icon: Star, category: "community-stories" },

    // 6. Membership and Account
    { id: "profile", label: "My Athlete Profile", desc: "Profile photo, stats, coach & account controls", icon: UserIcon, category: "membership-account" },
    { id: "pricing", label: "Membership Plans", desc: "Full athlete training memberships", icon: Crown, category: "membership-account" },
    { id: "store", label: "ALEXFITNESSHUB Store", desc: "Premium fitness apparel, pump covers & collections", icon: ShoppingBag, category: "membership-account" },
    { id: "printable-pdfs", label: "Printable PDFs & Journals", desc: "Digital fitness workbooks, meal planners & guides", icon: FileText, category: "membership-account" },
    { id: "my-digital-products", label: "My Digital Products", desc: "Access your purchased fitness PDFs & journals", icon: BookOpen, category: "membership-account" },

    // 7. Settings and Administration
    { id: "settings", label: "App Settings & Notifications", desc: "Theme appearance (Dark, Light, System) & workout reminders", icon: Settings, category: "settings-admin" },
    ...(isAdmin
      ? [
          { id: "admin", label: "Admin Management Console", desc: "System settings, analytics & user controls", icon: Shield, category: "settings-admin" as const, adminOnly: true },
          { id: "challenge-engine", label: "Challenge Engine Architect", desc: "Manage 90-Day & all program vertical splits, tiers & drills", icon: Repeat, category: "settings-admin" as const, adminOnly: true }
        ]
      : [])
  ], [isAdmin]);

  const normalizedSearch = menuSearch.trim().toLowerCase();

  const filteredItems = useMemo(() => {
    if (!normalizedSearch) return drawerMenuItems;
    return drawerMenuItems.filter(
      (item) =>
        item.label.toLowerCase().includes(normalizedSearch) ||
        item.desc.toLowerCase().includes(normalizedSearch) ||
        item.id.toLowerCase().includes(normalizedSearch)
    );
  }, [drawerMenuItems, normalizedSearch]);

  const QUICK_DOCK_ITEMS = useMemo(
    () => [
      { id: "library", label: "Workouts", icon: Dumbbell },
      { id: "lifestyle-academy", label: "Programs", icon: BookOpen },
      { id: "nutrition", label: "Nutrition", icon: Heart },
      { id: "workout-videos", label: "Videos", icon: Video },
      { id: "settings", label: "Settings", icon: Settings }
    ],
    []
  );

  const QUICK_DOCK_IDS = useMemo(
    () => new Set(QUICK_DOCK_ITEMS.map((item) => item.id)),
    [QUICK_DOCK_ITEMS]
  );

  const SHORT_TILE_LABELS: Record<string, string> = useMemo(
    () => ({
      "free-workout": "Free Workout",
      challenges: "Challenges",
      library: "Workouts",
      "lifestyle-academy": "Programs",
      "workout-videos": "Videos",
      "saved-exercises": "Saved",
      "progress-tracker": "Progress",
      dashboard: "Desk",
      "weight-trajectory": "Weight",
      "daily-calibration-desk": "Calibration",
      bmiCalculator: "BMI & Macros",
      cardio: "Cardio GPS",
      "daily-plan": "Daily Plan",
      nutrition: "Nutrition",
      coach: "Coach",
      home: "Home",
      education: "Education",
      community: "Community",
      "success-stories": "Stories",
      profile: "Profile",
      pricing: "Plans",
      store: "Store",
      "printable-pdfs": "PDFs",
      "my-digital-products": "My PDFs",
      settings: "Settings",
      admin: "Admin",
      "challenge-engine": "Engine"
    }),
    []
  );

  const renderItemTile = (item: DrawerMenuItem) => {
    const IconComp = item.icon;
    const isCurrent = currentView === item.id;
    const tileLabel = SHORT_TILE_LABELS[item.id] || item.label;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleCustomNav(item.id)}
        title={item.label}
        className={`relative min-h-[78px] p-2.5 rounded-2xl flex flex-col items-center justify-center gap-1.5 text-center transition-all active:scale-[0.97] cursor-pointer border backdrop-blur-md ${
          isCurrent
            ? "bg-[#D50000]/10 dark:bg-[#E53935]/18 border-[#D50000] dark:border-[#E53935] text-[var(--text)] dark:text-white shadow-[0_0_16px_rgba(213,0,0,0.18)] dark:shadow-[0_0_16px_rgba(229,57,53,0.28)]"
            : item.isHighlight
              ? "bg-[var(--surface-2)] dark:bg-white/[0.06] border-[#B48811]/45 dark:border-[#D4AF37]/45 hover:border-[#B48811] dark:hover:border-[#D4AF37] text-[var(--text)] dark:text-white"
              : "bg-[var(--surface-2)] dark:bg-white/[0.04] hover:bg-neutral-200/70 dark:hover:bg-white/[0.09] border-[var(--border)] dark:border-white/12 hover:border-[#D50000]/55 dark:hover:border-[#E53935]/55 text-[var(--text)] dark:text-neutral-100"
        }`}
      >
        <span
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
            isCurrent || item.id === "pricing"
              ? "bg-[#D50000] dark:bg-[#E53935] border-[#D50000] dark:border-[#E53935] text-white"
              : "bg-[var(--surface)] dark:bg-black/45 border-[var(--border)] dark:border-white/12 text-[#D50000] dark:text-[#E53935]"
          }`}
        >
          <IconComp className="w-4 h-4" />
        </span>
        <span className="text-[11px] font-bold leading-tight text-center text-[var(--text)] dark:text-white line-clamp-2 break-words">
          {tileLabel}
        </span>
      </button>
    );
  };

  return (
    <>
      {/* iPhone top safe-area strip stays dark in both themes */}
      {!isPublicWelcomeHeader && (
        <div
          aria-hidden="true"
          className="fixed top-0 left-0 right-0 z-40 bg-[#050505] pointer-events-none"
          style={{ height: "env(safe-area-inset-top, 0px)" }}
        />
      )}
      <header
        className={`fixed top-0 left-0 right-0 z-30 flex items-center w-full max-w-full transition-colors ${
          isPublicWelcomeHeader
            ? "bg-transparent border-b border-transparent text-white"
            : "bg-[var(--surface)] dark:bg-[#08080B] border-b border-[var(--border)] dark:border-white/10 shadow-[0_2px_12px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_rgba(0,0,0,0.55)] text-[var(--text)] dark:text-white"
        }`}
        style={{
          paddingTop: "env(safe-area-inset-top, 0px)",
          height: "calc(var(--header-h, 3.75rem) + env(safe-area-inset-top, 0px))"
        }}
      >
        <div className="max-w-[1400px] mx-auto w-full px-2.5 sm:px-6 flex items-center justify-between h-[var(--header-h,3.75rem)] gap-1.5 min-w-0">
          {/* Far Left: Back Button + Gold AF Logo Mark */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink">
            {!isPublicWelcomeHeader && (
              <button
                type="button"
                onClick={() => (onBack ? onBack() : triggerAppBack())}
                aria-label="Go back"
                title="Back"
                className="w-9 h-9 sm:w-10 sm:h-10 min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0 bg-[var(--surface-2)] dark:bg-white/[0.08] hover:bg-[#E3E3E7] dark:hover:bg-white/[0.16] border border-[var(--border)] dark:border-white/15 text-[var(--text)] dark:text-white"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <a
              href="#home"
              onClick={(e) => {
                e.preventDefault();
                handleCustomNav("home");
              }}
              className="flex items-center select-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#E53935] rounded-lg min-w-0"
              aria-label="AlexFitnessHub Home View"
            >
              <Logo
                variant="gold"
                size="sm"
                showText={false}
                showSubtext={false}
                hideTextOnMobile={true}
              />
            </a>
          </div>

          {/* Right Control Bar — state-dependent */}
          {!isCleanStoreOrPdfHeader && !isPublicWelcomeHeader && (
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {!user ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleCustomNav("login")}
                    className="afh-btn-red-glow text-white text-[11px] font-bold uppercase tracking-wider px-3 h-9 sm:h-10 rounded-full transition-all duration-150 cursor-pointer flex items-center gap-1 shrink-0"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Sign In</span>
                  </button>
                  <button
                    id="top-hamburger-menu-button"
                    type="button"
                    onClick={() => setIsMenuOpen(!isMenuOpen)}
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border transition-all duration-150 cursor-pointer flex items-center justify-center shrink-0 ${
                      isMenuOpen
                        ? "bg-[#E53935] text-white border-[#E53935]"
                        : "bg-[var(--surface-2)] dark:bg-white/[0.08] hover:bg-[#E3E3E7] dark:hover:bg-white/[0.14] text-[var(--text)] dark:text-white border-[var(--border)] dark:border-white/15"
                    }`}
                    aria-label="Open Menu"
                    title="Menu"
                  >
                    {isMenuOpen ? (
                      <X className="w-4 h-4 stroke-[2.5]" />
                    ) : (
                      <LayoutGrid className="w-4 h-4 text-[#D4AF37]" />
                    )}
                  </button>
                </>
              ) : (
                <>
                  {/* Notification Bell */}
                  <button
                    type="button"
                    onClick={() => setIsRemindersOpen(true)}
                    aria-label="Open Today's Reminders"
                    title="Notifications"
                    className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-[var(--border)] dark:border-white/15 bg-[var(--surface-2)] dark:bg-white/[0.08] hover:bg-[#E3E3E7] dark:hover:bg-white/[0.14] text-[var(--text)] dark:text-white flex items-center justify-center transition-all cursor-pointer shrink-0"
                  >
                    <Bell className="w-4 h-4" />
                    {pendingRemindersCount > 0 && (
                      <span className="absolute top-0.5 right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#E53935] text-white text-[9px] font-black leading-none tabular-nums flex items-center justify-center">
                        {pendingRemindersCount > 9 ? "9+" : pendingRemindersCount}
                      </span>
                    )}
                  </button>

                  {/* Avatar Icon (clean circle, fits 320px comfortably) */}
                  <button
                    id="header-profile-chip"
                    type="button"
                    onClick={() => handleCustomNav("profile")}
                    aria-label="Open Athlete Profile"
                    title={user.username ? `@${user.username}` : user.displayName || "Profile"}
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full border flex items-center justify-center transition-all cursor-pointer shrink-0 overflow-hidden ${
                      currentView === "profile"
                        ? "border-[#E53935] ring-2 ring-[#E53935]/40"
                        : "border-white/20 hover:border-white/40 bg-white/[0.08]"
                    }`}
                  >
                    {user.photoURL && user.photoURL.trim() !== "" ? (
                      <img
                        src={user.photoURL}
                        alt={user.username ? `@${user.username}` : user.displayName || "Athlete"}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="w-full h-full bg-[#E53935] text-white text-xs font-black uppercase flex items-center justify-center">
                        {(user.username || user.displayName || user.email || "A").replace(/^@+/, "").charAt(0).toUpperCase() || "A"}
                      </span>
                    )}
                  </button>

                  {/* Grid Menu Icon (no MENU text) */}
                  <button
                    id="top-hamburger-menu-button"
                    type="button"
                    onClick={() => setIsMenuOpen(!isMenuOpen)}
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl border transition-all duration-150 cursor-pointer flex items-center justify-center shrink-0 ${
                      isMenuOpen
                        ? "bg-[#E53935] text-white border-[#E53935]"
                        : "bg-[var(--surface-2)] dark:bg-white/[0.08] hover:bg-[#E3E3E7] dark:hover:bg-white/[0.14] text-[var(--text)] dark:text-white border-[var(--border)] dark:border-white/15"
                    }`}
                    aria-label={isMenuOpen ? "Close Menu" : "Open Menu"}
                    title={isMenuOpen ? "Close" : "Menu"}
                  >
                    {isMenuOpen ? (
                      <X className="w-4 h-4 stroke-[2.5]" />
                    ) : (
                      <LayoutGrid className="w-4 h-4 text-[#D4AF37]" />
                    )}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      {/* TODAY'S REMINDERS SHEET (Triggered by Logged-in Bell Badge — Uses Existing Reminder State, Zero New Backend) */}
      <AnimatePresence>
        {isRemindersOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsRemindersOpen(false)}
              className="fixed inset-0 z-[59] bg-black/75 backdrop-blur-xs"
            />
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-x-0 bottom-0 sm:inset-auto sm:top-20 sm:right-6 z-[60] w-full sm:max-w-md bg-white dark:bg-[#0E0E12] text-[#171717] dark:text-white rounded-t-3xl sm:rounded-3xl border border-[#E5E5E5] dark:border-white/10 shadow-2xl overflow-hidden"
              style={{
                paddingBottom: "max(1rem, env(safe-area-inset-bottom, 0px))"
              }}
            >
              <div className="w-10 h-1 rounded-full bg-neutral-300 dark:bg-white/20 mx-auto mt-2.5 sm:hidden" />
              <div className="px-5 py-4 border-b border-[#E5E5E5] dark:border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#E53935]/15 border border-[#E53935]/30 flex items-center justify-center text-[#E53935]">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-tight text-[#171717] dark:text-white">
                      Today&apos;s Reminders
                    </h3>
                    <p className="text-[11px] text-[#666666] dark:text-[#A3A3A3] flex items-center gap-1">
                      <Clock className="w-3 h-3 text-[#D4AF37]" />
                      Daily schedule: {scheduleTimeLabel}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRemindersOpen(false)}
                  aria-label="Close Reminders"
                  className="w-10 h-10 rounded-xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 flex items-center justify-center text-[#666666] dark:text-[#A3A3A3] hover:text-[#171717] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 max-h-[60dvh] overflow-y-auto space-y-2.5">
                {inboxItems.length > 0 && (
                  <div className="space-y-2 pb-2 mb-2 border-b border-[#E5E5E5] dark:border-white/10">
                    <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#666666] dark:text-[#A3A3A3]">
                      Messages ({unreadInboxCount} unread)
                    </p>
                    {inboxItems.slice(0, 6).map((msg) => {
                      const isUnread = msg.readStatus
                        ? msg.readStatus !== "read"
                        : !msg.read && !msg.readAt;
                      return (
                        <button
                          key={msg.id}
                          type="button"
                          onClick={() => {
                            if (isUnread) {
                              setInboxItems((prev) =>
                                prev.map((item) =>
                                  item.id === msg.id
                                    ? {
                                        ...item,
                                        readStatus: "read",
                                        read: true,
                                        readAt: new Date().toISOString()
                                      }
                                    : item
                                )
                              );
                              void markNotificationRead(msg.id);
                            }
                            if (msg.url) {
                              try {
                                const parsed = new URL(msg.url, window.location.origin);
                                const viewParam = parsed.searchParams.get("view");
                                handleCustomNav(viewParam || resolveViewFromPath(parsed.pathname));
                              } catch {
                                handleCustomNav("home");
                              }
                            }
                          }}
                          className={`w-full p-3 rounded-2xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                            isUnread
                              ? "bg-[#E53935]/10 border-[#E53935]/40"
                              : "bg-[#F7F7F7] dark:bg-white/[0.04] border-[#E5E5E5] dark:border-white/10"
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                              isUnread ? "bg-[#E53935]" : "bg-transparent"
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-[#171717] dark:text-white truncate">
                              {msg.title}
                            </p>
                            <p className="text-xs text-[#666666] dark:text-neutral-300 mt-0.5 line-clamp-2">
                              {msg.body}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {reminderTasks.map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => toggleReminderTask(task.id)}
                    className={`w-full p-3 rounded-2xl border text-left flex items-start gap-3 transition-all cursor-pointer ${
                      task.done
                        ? "bg-[#F7F7F7] dark:bg-white/[0.03] border-[#E5E5E5] dark:border-white/5 opacity-60"
                        : "bg-[#F7F7F7] dark:bg-white/[0.05] border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935]/60"
                    }`}
                  >
                    {task.done ? (
                      <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-4 h-4 text-[#A3A3A3] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-[#E53935]">
                        {task.category}
                      </span>
                      <p className={`text-xs font-medium leading-snug ${task.done ? "line-through text-[#666666] dark:text-[#A3A3A3]" : "text-[#171717] dark:text-white"}`}>
                        {task.text}
                      </p>
                    </div>
                  </button>
                ))}
              </div>

              <div className="px-4 pt-2 pb-1 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCustomNav("settings")}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 text-xs font-bold uppercase tracking-wider text-[#171717] dark:text-white hover:border-[#E53935]/50 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Settings className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>Reminder Settings</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleCustomNav(hasPaidAccess(user) ? "challenges" : "free-workout");
                  }}
                  className="flex-1 min-h-[44px] rounded-xl afh-btn-red-glow text-xs font-bold uppercase tracking-wider text-white cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Trophy className="w-3.5 h-3.5" />
                  <span>{hasPaidAccess(user) ? "Start Workout" : "Free Workout"}</span>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* SLIDE-OVER ATHLETE MENU (Theme-Adaptive Surface + Dark Obsidian Backdrop in Dark Mode) */}
      <AnimatePresence>
        {isMenuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMenuOpen(false)}
              className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 backdrop-blur-xs transition-opacity"
            />

            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 right-0 z-50 w-full max-w-sm sm:max-w-md bg-[var(--surface)] dark:bg-[#07070A] text-[var(--text)] dark:text-white shadow-2xl border-l border-[var(--border)] dark:border-white/12 flex flex-col justify-between overflow-hidden will-change-transform"
              style={{
                paddingTop: "env(safe-area-inset-top, 0px)",
                paddingBottom: "env(safe-area-inset-bottom, 0px)"
              }}
            >
              {/* Atmospheric Blurred Gym Backdrop (subtle in light, vivid in dark) */}
              <div aria-hidden="true" className="absolute inset-0 pointer-events-none select-none overflow-hidden">
                <img
                  src={OFFICIAL_GYM_BG_URL}
                  alt=""
                  loading="eager"
                  decoding="async"
                  onError={(e) => {
                    const img = e.currentTarget as HTMLImageElement;
                    if (!img.dataset.fallbackApplied) {
                      img.dataset.fallbackApplied = "1";
                      img.src = OFFICIAL_GYM_LANDSCAPE_FALLBACK_URL;
                    }
                  }}
                  className="w-full h-full object-cover object-center opacity-[0.04] dark:opacity-[0.22] blur-md scale-110"
                />
                <div className="hidden dark:block absolute inset-0 bg-gradient-to-b from-[#07070A]/88 via-[#07070A]/82 to-[#050507]/95" />
                <div
                  className="hidden dark:block absolute inset-0"
                  style={{
                    backgroundImage:
                      "repeating-linear-gradient(135deg, rgba(229,57,53,0.11) 0px, rgba(229,57,53,0.11) 2px, transparent 2px, transparent 68px), radial-gradient(circle at 86% 10%, rgba(229,57,53,0.22), transparent 52%)"
                  }}
                />
              </div>

              {/* Drawer Top Header (Gold Logo) */}
              <div className="relative z-10 p-4 border-b border-[var(--border)] dark:border-white/10 flex items-center justify-between bg-[var(--surface)]/92 dark:bg-black/50 backdrop-blur-md">
                <Logo variant="gold" size="sm" showText={true} showSubtext={false} />
                <button
                  type="button"
                  onClick={() => setIsMenuOpen(false)}
                  className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.06] border border-[var(--border)] dark:border-white/15 hover:border-[#D50000] dark:hover:border-[#E53935] text-[var(--text-muted)] dark:text-neutral-300 hover:text-[var(--text)] dark:hover:text-white transition-all cursor-pointer shadow-xs"
                  aria-label="Close Hamburger Menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Athlete Header Card + Search Field */}
              <div className="relative z-10 px-4 pt-3.5 pb-3 space-y-2.5 border-b border-[var(--border)] dark:border-white/10 bg-[var(--background)]/75 dark:bg-black/35 backdrop-blur-md">
                {user ? (
                  <div className="p-3 bg-[var(--surface)] dark:bg-white/[0.06] border border-[var(--border)] dark:border-white/12 rounded-2xl flex items-center justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleCustomNav("profile")}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {user.photoURL && user.photoURL.trim() !== "" ? (
                        <OptimizedImage
                          src={user.photoURL}
                          alt={user.displayName || "User"}
                          priority={true}
                          loading="eager"
                          fetchPriority="high"
                          width={96}
                          height={96}
                          className="w-12 h-12 rounded-full object-cover border-2 border-[#D50000] dark:border-[#E53935] shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full bg-[#D50000] dark:bg-[#E53935] text-white flex items-center justify-center font-black text-base uppercase shrink-0">
                          {(user.username || user.displayName || user.email || "A").replace(/^@+/, "")[0] || "A"}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold text-[var(--text)] dark:text-white truncate">
                          {formatAthleteHandle(user, "Athlete")}
                        </h4>
                        <div className="mt-1">
                          {hasPaidAccess(user) ? (
                            <span className="inline-flex items-center gap-1 h-[24px] px-2.5 text-[11px] font-bold leading-none whitespace-nowrap text-[#8A6508] dark:text-[#F4D06F] bg-[#D4AF37]/15 rounded-full border border-[#B48811]/40 dark:border-[#D4AF37]/40">
                              <Crown className="w-3 h-3 text-[#8A6508] dark:text-[#D4AF37]" /> Premium
                            </span>
                          ) : (
                            <span className="inline-flex items-center h-[24px] px-2.5 text-[11px] font-semibold leading-none whitespace-nowrap text-[var(--text-muted)] dark:text-neutral-300 bg-[var(--surface-2)] dark:bg-white/[0.06] rounded-full border border-[var(--border)] dark:border-white/12">
                              Free
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    {!isPremium && (
                      <button
                        type="button"
                        onClick={() => handleCustomNav("pricing")}
                        className="shrink-0 bg-[#D50000] dark:bg-[#E53935] hover:bg-[#B71C1C] dark:hover:bg-[#D50000] text-white text-[10px] font-black uppercase tracking-wider px-2.5 py-1.5 rounded-lg transition-all cursor-pointer"
                      >
                        Upgrade
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="p-3 bg-[var(--surface)] dark:bg-white/[0.06] border border-[#D50000]/35 dark:border-[#E53935]/35 rounded-2xl flex items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <h4 className="text-xs font-black uppercase text-[var(--text)] dark:text-white">
                        Join AlexFitnessHub
                      </h4>
                      <p className="text-[11px] text-[var(--text-muted)] dark:text-neutral-300 truncate">
                        Sign in for guided workouts &amp; cloud sync.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        setView("login");
                      }}
                      className="afh-btn-red-glow text-white text-[11px] font-black uppercase tracking-wider px-3 py-2 min-h-[40px] rounded-xl shrink-0 flex items-center gap-1 cursor-pointer"
                    >
                      <Lock className="w-3 h-3" />
                      <span>Sign In</span>
                    </button>
                  </div>
                )}

                {/* Menu Search Bar */}
                <div className="relative">
                  <Search className="w-4 h-4 text-[var(--text-muted)] dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    placeholder="Search workouts, progress, programs, settings..."
                    aria-label="Search navigation menu"
                    className="w-full min-h-[42px] pl-9 pr-8 py-2 rounded-xl bg-[var(--surface)] dark:bg-white/[0.06] border border-[var(--border)] dark:border-white/12 text-xs text-[var(--text)] dark:text-white placeholder:text-[var(--text-muted)] dark:placeholder:text-neutral-400 focus:outline-none focus:border-[#D50000] dark:focus:border-[#E53935]"
                  />
                  {menuSearch && (
                    <button
                      type="button"
                      onClick={() => setMenuSearch("")}
                      aria-label="Clear menu search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--text-muted)] dark:text-neutral-400 hover:text-[var(--text)] dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable Quick Dock + 3-Column Icon Grid */}
              <div className="relative z-10 p-4 overflow-y-auto flex-1 space-y-4 custom-scrollbar">
                {normalizedSearch ? (
                  filteredItems.length > 0 ? (
                    <div className="space-y-2.5">
                      <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] dark:text-neutral-400 px-1">
                        {filteredItems.length} matching destinations
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {filteredItems.map(renderItemTile)}
                      </div>
                    </div>
                  ) : (
                    <div className="p-6 text-center rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.05] border border-[var(--border)] dark:border-white/10">
                      <p className="text-xs font-bold text-[var(--text)] dark:text-white">
                        No matching menu destinations
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 mt-1">
                        Try searching for workouts, cardio, tracker, profile, or pricing.
                      </p>
                    </div>
                  )
                ) : (
                  <>
                    {/* Top 3-Column Quick Icon Grid (first visible without scroll) */}
                    <div
                      aria-label="Quick navigation grid"
                      className="grid grid-cols-3 gap-2"
                    >
                      {QUICK_DOCK_ITEMS.map((dockItem) => {
                        const DockIcon = dockItem.icon;
                        const isActive = currentView === dockItem.id;
                        return (
                          <button
                            key={dockItem.id}
                            type="button"
                            onClick={() => handleCustomNav(dockItem.id)}
                            className={`min-h-[72px] rounded-2xl flex flex-col items-center justify-center gap-1.5 p-2 text-center transition-all active:scale-95 cursor-pointer border ${
                              isActive
                                ? "bg-[#D50000]/10 dark:bg-[#E53935]/20 border-[#D50000] dark:border-[#E53935] text-[var(--text)] dark:text-white shadow-[0_0_12px_rgba(213,0,0,0.2)] dark:shadow-[0_0_12px_rgba(229,57,53,0.3)]"
                                : "bg-[var(--surface-2)] dark:bg-white/[0.06] hover:bg-neutral-200/70 dark:hover:bg-white/[0.1] border-[var(--border)] dark:border-white/12 text-[var(--text)] dark:text-neutral-100"
                            }`}
                          >
                            <span
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                                isActive
                                  ? "bg-[#D50000] dark:bg-[#E53935] border-[#D50000] dark:border-[#E53935] text-white"
                                  : "bg-[var(--surface)] dark:bg-black/45 border-[var(--border)] dark:border-white/12 text-[#D50000] dark:text-[#E53935]"
                              }`}
                            >
                              <DockIcon className="w-4 h-4" />
                            </span>
                            <span className="text-[11px] font-bold leading-tight whitespace-nowrap text-[var(--text)] dark:text-white">
                              {dockItem.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Categorized 3-Column Icon Grids */}
                    {DRAWER_CATEGORIES.map((category) => {
                      const itemsInCat = drawerMenuItems.filter(
                        (i) => i.category === category.id && !QUICK_DOCK_IDS.has(i.id)
                      );
                      if (itemsInCat.length === 0) return null;
                      return (
                        <section key={category.id} className="space-y-2">
                          <h3 className="text-[10px] font-mono font-black uppercase tracking-[0.16em] text-[var(--text-muted)] dark:text-neutral-400 px-1">
                            {category.title}
                          </h3>
                          <div className="grid grid-cols-3 gap-2">
                            {itemsInCat.map(renderItemTile)}
                          </div>
                        </section>
                      );
                    })}
                  </>
                )}
              </div>

              {/* In-App Mobile PWA Install Prompt */}
              {!isInstalled && (
                <div className="relative z-10 px-4 py-2.5 border-t border-[var(--border)] dark:border-white/10 bg-[var(--background)]/85 dark:bg-black/55 backdrop-blur-md">
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      window.dispatchEvent(new CustomEvent("afh:open-install-sheet"));
                    }}
                    className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img src="/icons/icon-192.png" alt="AFH" className="w-8 h-8 rounded-lg shadow-2xs shrink-0" />
                      <div className="min-w-0">
                        <span className="text-[11px] font-black uppercase text-[var(--text)] dark:text-white block leading-tight truncate">Install app</span>
                        <span className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 block leading-tight truncate">1-tap Home Screen access</span>
                      </div>
                    </div>
                    <span className="shrink-0 min-h-[34px] px-3 rounded-lg bg-[#D50000] dark:bg-[#E53935] hover:bg-[#B71C1C] dark:hover:bg-[#c62828] text-white text-[11px] font-bold uppercase tracking-wider flex items-center justify-center">
                      Install
                    </span>
                  </button>
                </div>
              )}

              {/* Compact Footer: Social Handles & WhatsApp */}
              <div className="relative z-10 px-4 py-3 border-t border-[var(--border)] dark:border-white/10 bg-[var(--surface)]/95 dark:bg-black/65 backdrop-blur-md space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[10px] font-mono font-bold uppercase text-[var(--text-muted)] dark:text-neutral-400 tracking-wider">
                    Follow @alexfitnesshub
                  </span>
                  <a
                    href={BRAND_CONTACTS.whatsapp.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    WhatsApp: {BRAND_CONTACTS.whatsapp.formatted}
                  </a>
                </div>
                <SocialLinksBar variant="auto" className="justify-between" />
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Instant Upgrade Toast Notification */}
      <AnimatePresence>
        {upgradeToast && (
          <motion.div
            initial={{ opacity: 0, y: -40, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="fixed top-16 md:top-22 left-1/2 -translate-x-1/2 z-50 max-w-md w-[calc(100%-2rem)] bg-[var(--surface)] dark:bg-[#0A0A0A] text-[var(--text)] dark:text-white border border-[#D50000] dark:border-[#E53935] rounded-2xl shadow-2xl p-4 flex items-center gap-3.5"
          >
            <div className="p-2 rounded-xl bg-[#D50000]/12 dark:bg-[#E53935]/20 border border-[#D50000]/35 dark:border-[#E53935]/40 text-[#D50000] dark:text-red-400 shrink-0">
              <Crown className="w-5 h-5 text-[#8A6508] dark:text-[#D4AF37]" />
            </div>
            <div className="min-w-0 flex-1">
              <h5 className="text-xs font-black uppercase tracking-tight text-[var(--text)] dark:text-white flex items-center gap-1">
                <span>AlexFitnessHub Premium</span>
                <span className="text-[9px] font-mono bg-[#D50000]/15 dark:bg-[#E53935]/30 text-[#B71C1C] dark:text-red-300 px-1.5 py-0.2 rounded border border-[#D50000]/35 dark:border-[#E53935]/40">VIP</span>
              </h5>
              <p className="text-[11px] text-[var(--text-muted)] dark:text-[#A3A3A3] mt-0.5 leading-snug">
                {upgradeToast.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setUpgradeToast(null)}
              className="p-1 rounded-lg bg-[var(--surface-2)] dark:bg-white/10 hover:bg-neutral-200 dark:hover:bg-white/20 text-[var(--text-muted)] dark:text-neutral-400 hover:text-[var(--text)] dark:hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
