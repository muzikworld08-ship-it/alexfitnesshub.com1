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
import { getSavedReminderSchedule, formatTime12Hour, REMINDER_SCHEDULE_EVENT } from "../utils/reminderScheduleUtils";
import { registerOverlayBackHandler, triggerAppBack } from "../utils/backNavigation";
import { formatAthleteHandle } from "../utils/username";
import { OFFICIAL_GYM_BG_URL, OFFICIAL_GYM_LANDSCAPE_FALLBACK_URL } from "../constants/branding";
import type { NotificationHistoryItem } from "../services/fcmNotificationService";
import type { CommunityNotification } from "../types";
import { subscribeAuthUid } from "../lib/firebase";
import {
  getLocalDateKey,
  resolveUserTimeZone,
  useLocalDateKey,
} from "../services/dateTimeService";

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

function readTodayReminderTasks(timeZone?: string | null): ReminderTaskItem[] {
  try {
    const saved = safeStorageGet("alexfit_daily_tasks_state");
    const lastSavedDate = safeStorageGet("alexfit_daily_tasks_date");
    const tz = resolveUserTimeZone(timeZone);
    const todayKey = getLocalDateKey(Date.now(), tz);
    // Support matching either new YYYY-MM-DD key or legacy toDateString on first transition only
    if (saved && (lastSavedDate === todayKey || lastSavedDate === new Date().toDateString())) {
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
  const liveDateKey = useLocalDateKey(user?.timeZone);
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isRemindersOpen, setIsRemindersOpen] = useState(false);
  const [menuSearch, setMenuSearch] = useState("");
  const [reminderTasks, setReminderTasks] = useState<ReminderTaskItem[]>(() =>
    readTodayReminderTasks(user?.timeZone)
  );
  const [scheduledCount, setScheduledCount] = useState<number>(0);
  const [scheduleTimeLabel, setScheduleTimeLabel] = useState<string>(() =>
    formatTime12Hour(getSavedReminderSchedule().scheduledTime)
  );
  const [inboxItems, setInboxItems] = useState<NotificationHistoryItem[]>([]);
  const [communityNotifs, setCommunityNotifs] = useState<CommunityNotification[]>([]);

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

  // Refresh reminder badge count from existing reminder/task state & reset cleanly on local midnight rollover
  useEffect(() => {
    const syncReminders = () => {
      setReminderTasks(readTodayReminderTasks(user?.timeZone));
      const sched = getSavedReminderSchedule();
      setScheduleTimeLabel(formatTime12Hour(sched.scheduledTime));
      import("../utils/notificationScheduler")
        .then(({ getAllScheduledMorningNotifications }) => {
          const morningMap = getAllScheduledMorningNotifications();
          const morningKeys = Object.keys(morningMap);
          setScheduledCount(morningKeys.length + (sched.enabled ? 1 : 0));
        })
        .catch(() => {
          setScheduledCount(sched.enabled ? 1 : 0);
        });
    };
    syncReminders();
    window.addEventListener(REMINDER_SCHEDULE_EVENT, syncReminders);
    window.addEventListener("storage", syncReminders);
    return () => {
      window.removeEventListener(REMINDER_SCHEDULE_EVENT, syncReminders);
      window.removeEventListener("storage", syncReminders);
    };
  }, [currentView, isRemindersOpen, liveDateKey, user?.timeZone]);

  const toggleReminderTask = (taskId: string) => {
    setReminderTasks((prev) => {
      const next = prev.map((t) => (t.id === taskId ? { ...t, done: !t.done } : t));
      safeStorageSet("alexfit_daily_tasks_state", JSON.stringify(next));
      safeStorageSet("alexfit_daily_tasks_date", getLocalDateKey(Date.now(), resolveUserTimeZone(user?.timeZone)));
      return next;
    });
  };

  useEffect(() => {
    if (!user?.uid) {
      setInboxItems([]);
      setCommunityNotifs([]);
      return;
    }
    let active = true;
    const unsubscribe = subscribeAuthUid((authUid) => {
      if (!active) return;
      if (!authUid || authUid !== user.uid) {
        setInboxItems([]);
        setCommunityNotifs([]);
        return;
      }
      import("../services/fcmNotificationService")
        .then(({ loadNotificationHistory }) => loadNotificationHistory(authUid, 20))
        .then((items) => {
          if (active) setInboxItems(items);
        })
        .catch(() => {});
      import("../services/communityService")
        .then(({ fetchUserNotifications }) => fetchUserNotifications(authUid))
        .then((items) => {
          if (active) setCommunityNotifs(items);
        })
        .catch(() => {});
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [user?.uid, isRemindersOpen]);

  const unreadInboxCount = inboxItems.filter((item) =>
    item.readStatus ? item.readStatus !== "read" : !item.read && !item.readAt
  ).length;
  const unreadCommunityCount = communityNotifs.filter((n) => !n.read).length;
  const pendingRemindersCount =
    unreadInboxCount + unreadCommunityCount + reminderTasks.filter((t) => !t.done).length + (scheduledCount > 0 ? 1 : 0);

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

  // Short, non-duplicate single-column menu list
  const drawerMenuItems: DrawerMenuItem[] = useMemo(() => [
    { id: "home", label: "Home", desc: "Today's plan & community feed", icon: Home, category: "community-stories" },
    { id: "challenges", label: "My Plan", desc: "Your matched workout plan", icon: Trophy, category: "workout-library", isHighlight: true },
    { id: "nutrition", label: "Nutrition", desc: "Log meals, water & local foods", icon: Heart, category: "cardio-daily" },
    { id: "cardio", label: "Cardio GPS", desc: "Track runs, walks & pace", icon: Footprints, category: "cardio-daily" },
    { id: "progress-tracker", label: "Progress", desc: "Streak, trends & weekly summary", icon: Activity, category: "performance-progress" },
    { id: "coach", label: "AI Coach", desc: "Ask about workouts or meals", icon: Sparkles, category: "cardio-daily" },
    { id: "store", label: "Store & PDFs", desc: "Gear, guides & digital journals", icon: ShoppingBag, category: "membership-account" },
    { id: "settings", label: "Settings", desc: "Theme, reminders & account", icon: Settings, category: "settings-admin" },
    { id: "profile", label: "Profile", desc: "Your stats, saved plans & membership", icon: UserIcon, category: "membership-account" },
    ...(isAdmin
      ? [
          { id: "admin", label: "Admin Console", desc: "Manage programs & members", icon: Shield, category: "settings-admin" as const, adminOnly: true }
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

  const renderMenuRow = (item: DrawerMenuItem) => {
    const IconComp = item.icon;
    const isCurrent =
      currentView === item.id ||
      (item.id === "store" && (currentView === "printable-pdfs" || currentView === "my-digital-products"));
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleCustomNav(item.id)}
        className={`w-full min-h-[58px] px-3.5 py-2.5 rounded-2xl flex items-center gap-3.5 text-left transition-colors active:scale-[0.99] cursor-pointer border ${
          isCurrent
            ? "bg-[#E10600]/10 border-[#E10600] text-[var(--fg)]"
            : "bg-[var(--surface)] hover:bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg)]"
        }`}
      >
        <span
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
            isCurrent
              ? "bg-[#E10600] text-white"
              : "bg-[var(--surface-2)] text-[#E10600]"
          }`}
        >
          <IconComp className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-tight text-[var(--fg)]">
            {item.label}
          </p>
          <p className="text-xs text-[var(--fg-muted)] leading-snug mt-0.5 truncate">
            {item.desc}
          </p>
        </div>
      </button>
    );
  };

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 z-30 flex flex-col justify-end w-full max-w-full transition-colors ${
          isPublicWelcomeHeader
            ? "bg-transparent border-b border-transparent text-white"
            : "bg-[var(--header)] border-b border-black/15 shadow-[0_2px_12px_rgba(0,0,0,0.16)] text-white"
        }`}
        style={{
          paddingTop: "var(--safe-top, env(safe-area-inset-top, 0px))",
          height: "calc(var(--header-h, 3.75rem) + var(--safe-top, env(safe-area-inset-top, 0px)))"
        }}
      >
        <div className="max-w-[1400px] mx-auto w-full px-2.5 sm:px-6 flex items-center justify-between h-[var(--header-h,3.75rem)] gap-1.5 min-w-0 shrink-0">
          {/* Far Left: Back Button + Gold AF Logo Mark */}
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink">
            {!isPublicWelcomeHeader && (
              <button
                type="button"
                onClick={() => (onBack ? onBack() : triggerAppBack())}
                aria-label="Go back"
                title="Back"
                className="w-9 h-9 sm:w-10 sm:h-10 min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0 bg-white/15 hover:bg-white/25 border border-white/25 text-white"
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
                        ? "bg-white text-[#111111] border-white"
                        : "bg-white/15 hover:bg-white/25 text-white border-white/25"
                    }`}
                    aria-label="Open Menu"
                    title="Menu"
                  >
                    {isMenuOpen ? (
                      <X className="w-4 h-4 stroke-[2.5]" />
                    ) : (
                      <LayoutGrid className="w-4 h-4 text-white" />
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
                    className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-white/25 bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-all cursor-pointer shrink-0"
                  >
                    <Bell className="w-4 h-4" />
                    {pendingRemindersCount > 0 && (
                      <span className="absolute top-0.5 right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#111111] border border-white/40 text-white text-[9px] font-black leading-none tabular-nums flex items-center justify-center">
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
                    className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full border-2 flex items-center justify-center transition-all cursor-pointer shrink-0 overflow-hidden ${
                      currentView === "profile"
                        ? "border-[#D4AF37] ring-2 ring-[#D4AF37]/40"
                        : "border-white/50 hover:border-white bg-white/15"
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
                      <span className="w-full h-full bg-white/20 text-white text-xs font-black uppercase flex items-center justify-center">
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
                        ? "bg-white text-[#111111] border-white"
                        : "bg-white/15 hover:bg-white/25 text-white border-white/25"
                    }`}
                    aria-label={isMenuOpen ? "Close Menu" : "Open Menu"}
                    title={isMenuOpen ? "Close" : "Menu"}
                  >
                    {isMenuOpen ? (
                      <X className="w-4 h-4 stroke-[2.5]" />
                    ) : (
                      <LayoutGrid className="w-4 h-4 text-white" />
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
                {communityNotifs.length > 0 && (
                  <div className="space-y-2 pb-2 mb-2 border-b border-[#E5E5E5] dark:border-white/10">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#666666] dark:text-[#A3A3A3]">
                        Community Activity ({unreadCommunityCount} unread)
                      </p>
                      {unreadCommunityCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCommunityNotifs((prev) => prev.map((n) => ({ ...n, read: true })));
                            void import("../services/communityService").then(({ markAllNotificationsAsRead }) =>
                              markAllNotificationsAsRead(communityNotifs)
                            );
                          }}
                          className="text-[10px] font-bold text-[#E10600] hover:underline cursor-pointer"
                        >
                          Mark all read
                        </button>
                      )}
                    </div>
                    {communityNotifs.slice(0, 10).map((notif) => {
                      const actionText =
                        notif.type === "like"
                          ? "liked your post"
                          : notif.type === "comment"
                          ? "commented on your post"
                          : notif.type === "reply"
                          ? "replied to your comment"
                          : notif.type === "repost"
                          ? "reposted your post"
                          : notif.type === "save"
                          ? "saved your post"
                          : notif.type === "share"
                          ? "shared your post"
                          : "started following you";
                      return (
                        <button
                          key={notif.id}
                          type="button"
                          onClick={() => {
                            if (!notif.read) {
                              setCommunityNotifs((prev) =>
                                prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
                              );
                              void import("../services/communityService").then(({ markNotificationAsRead }) =>
                                markNotificationAsRead(notif.id)
                              );
                            }
                            setIsRemindersOpen(false);
                            handleCustomNav("home");
                          }}
                          className={`w-full p-2.5 rounded-2xl border text-left flex items-start gap-2.5 transition cursor-pointer ${
                            !notif.read
                              ? "bg-[#E10600]/10 border-[#E10600]/40"
                              : "bg-[#F7F7F7] dark:bg-white/[0.04] border-[#E5E5E5] dark:border-white/10"
                          }`}
                        >
                          {notif.senderPhotoUrl ? (
                            <img
                              src={notif.senderPhotoUrl}
                              alt={notif.senderName}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover border border-[#E5E5E5] dark:border-white/10 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-[#E10600] text-white text-xs font-black flex items-center justify-center shrink-0">
                              {(notif.senderName || "A").charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs text-[#171717] dark:text-white leading-snug">
                              <strong>{notif.senderName}</strong> {actionText}
                            </p>
                            {(notif.commentText || notif.postSnippet) && (
                              <p className="text-[11px] text-[#666666] dark:text-neutral-400 truncate mt-0.5">
                                &ldquo;{notif.commentText || notif.postSnippet}&rdquo;
                              </p>
                            )}
                          </div>
                          {!notif.read && (
                            <span className="w-2 h-2 rounded-full bg-[#E10600] mt-2 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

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
                              void import("../services/fcmNotificationService").then(
                                ({ markNotificationRead }) => markNotificationRead(msg.id)
                              );
                            }
                            if (msg.url) {
                              void import("../services/fcmNotificationService").then(
                                ({ resolveNotificationTargetView }) =>
                                  handleCustomNav(resolveNotificationTargetView(msg.url, hasPaidAccess(user)))
                              );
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
                  <div className="h-11 px-3 bg-[var(--surface)] border border-[var(--line)] rounded-xl flex items-center justify-between gap-2.5">
                    {hasPaidAccess(user) ? (
                      <button
                        type="button"
                        onClick={() => handleCustomNav("profile")}
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-[#8A6508] dark:text-[#F4D06F] cursor-pointer"
                      >
                        <Crown className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span>Premium Athlete</span>
                      </button>
                    ) : (
                      <>
                        <span className="text-xs font-semibold text-[var(--fg-muted)]">
                          Free Plan
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCustomNav("pricing")}
                          className="shrink-0 bg-[var(--primary)] hover:opacity-90 text-white text-[11px] font-bold uppercase tracking-wider px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                        >
                          Upgrade to Premium
                        </button>
                      </>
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

              {/* Short Non-Duplicate Navigation List */}
              <div className="relative z-10 p-4 overflow-y-auto flex-1 space-y-2 custom-scrollbar">
                {filteredItems.length > 0 ? (
                  <nav aria-label="Main menu" className="space-y-2">
                    {filteredItems.map(renderMenuRow)}
                  </nav>
                ) : (
                  <div className="p-6 text-center rounded-2xl bg-[var(--surface-2)] border border-[var(--line)]">
                    <p className="text-sm font-bold text-[var(--fg)]">No match found</p>
                    <p className="text-xs text-[var(--fg-muted)] mt-1">
                      Try searching for Plan, Nutrition, Cardio, Progress, or Settings.
                    </p>
                  </div>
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
