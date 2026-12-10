import React, { useState, useEffect } from "react";
import { useApp, isEmailAdmin, checkIsUserPremium } from "../context/AppContext";
import { 
  Menu, X, Shield, Lock, Award, ChevronDown, Calendar, Flame, 
  Dumbbell, Sparkles, BookOpen, Activity, Heart, Users, Video, 
  Bookmark, BarChart3, Calculator, Crown, Star, ArrowRight, LogOut,
  ShoppingBag, RotateCcw, Bell, BellRing, Mail, Clock, FileText,
  Layers, Repeat, Trophy
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import Logo from "./Logo";
import { OptimizedImage } from "./OptimizedImage";
import { PWAInstallButton } from "./PWAInstallButton";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { safeScrollToTop } from "../utils/iosCompat";
import { useStore } from "../context/StoreContext";
import WorkoutReminderModal from "./WorkoutReminderModal";
import { 
  getSavedReminderSchedule, 
  saveReminderSchedule, 
  formatTime12Hour, 
  requestNotificationPermission, 
  getNotificationPermission, 
  REMINDER_SCHEDULE_EVENT, 
  WorkoutReminderSchedule 
} from "../utils/pushNotificationService";
import SocialLinksBar from "./SocialLinksBar";
import { BRAND_CONTACTS } from "../constants/socialLinks";
import ThemeModeSelector from "./ThemeModeSelector";

interface NavbarProps {
  currentView: string;
  setView: (view: string) => void;
  onOpenAuth: () => void;
}

export default function Navbar({ currentView, setView, onOpenAuth }: NavbarProps) {
  const { user, logout, resetAllSettings } = useApp();
  const { cartCount, setIsCartOpen } = useStore();
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isReminderModalOpen, setIsReminderModalOpen] = useState(false);
  const [reminderSchedule, setReminderSchedule] = useState<WorkoutReminderSchedule>(() => getSavedReminderSchedule());
  const [notificationPerm, setNotificationPerm] = useState<string>(() => getNotificationPermission());

  const isPremium = checkIsUserPremium(user);
  const [upgradeToast, setUpgradeToast] = useState<{ message: string; visible: boolean } | null>(null);

  // Sync reminder schedule and permission
  useEffect(() => {
    const handleScheduleUpdate = () => {
      setReminderSchedule(getSavedReminderSchedule());
      setNotificationPerm(getNotificationPermission());
    };
    window.addEventListener(REMINDER_SCHEDULE_EVENT, handleScheduleUpdate);
    window.addEventListener("focus", handleScheduleUpdate);
    return () => {
      window.removeEventListener(REMINDER_SCHEDULE_EVENT, handleScheduleUpdate);
      window.removeEventListener("focus", handleScheduleUpdate);
    };
  }, []);

  // Keyboard ESC listener to close drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const PREMIUM_PROGRAMS_MAP: Record<string, string> = {
    "challenges": "Immortal 90-Day Challenge",
    "immortal_90": "Immortal 90-Day Challenge",
    "immortal-90": "Immortal 90-Day Challenge",
    "challenge-engine": "Challenge Engine Hub",
    "home-workout-challenge": "180 Day Home Workout Challenge",
    "180-day-challenge": "180 Day Home Workout Challenge",
    "home-challenge": "180 Day Home Workout Challenge",
    "women-confidence": "Women Confidence Program",
    "belly-fat-shred": "Belly Fat Shred System",
    "posture-vitality": "Posture Correction Challenge",
    "posture_vitality": "Posture Correction Challenge",
    "daily-plan": "My Daily Plan",
    "coach": "AI Fitness Coach",
    "dashboard": "Athlete Performance Desk",
    "weight-trajectory": "Weight Trajectory Logs",
    "daily-calibration-desk": "Biometric Calibration Desk",
    "saved-exercises": "Saved Drills & Workouts",
    "weekly-reports": "Weekly Progress Reports",
    "handbook": "Athlete Handbook",
    "workout-generator": "Workout Management Desk"
  };

  const GUEST_PROTECTED_VIEWS: string[] = [
    // Keep open access for challenge programs and performance desks
  ];

  const handleCustomNav = (targetView: string, subview?: string, elementId?: string) => {
    setIsMenuOpen(false);
    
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

  // Unified single drawer menu items rearranged in exact requested architecture
  const drawerMenuItems = [
    { id: "challenges", label: "Immortal 90-Day Challenge", desc: "Flagship 90-day hypertrophy, strength & 7-day split protocol", icon: Award, color: "text-red-600 bg-red-50", isHighlight: true },
    { id: "dashboard", label: "Athlete Performance Desk", desc: "Your metrics, streaks & performance reports", icon: Shield, color: "text-sky-600 bg-sky-50" },
    { id: "home-workout-challenge", label: "180 Day Home Workout Challenge", desc: "Zero equipment bodyweight transformation & 5KM cardio", icon: Dumbbell, color: "text-amber-600 bg-amber-50" },
    { id: "daily-plan", label: "My Daily Plan", desc: "Personalized daily schedule & drills", icon: Calendar, color: "text-red-600 bg-red-50" },
    { id: "women-confidence", label: "Women Confidence Program", desc: "Full 180-Day progressive transformation", icon: Heart, color: "text-rose-600 bg-rose-50" },
    { id: "belly-fat-shred", label: "Belly Fat Shred System", desc: "5-Month core & metabolic shredding protocol", icon: Flame, color: "text-orange-600 bg-orange-50" },
    { id: "lifestyle-academy", label: "Programs & Academy", desc: "12-Week structured physique splits", icon: BookOpen, color: "text-blue-600 bg-blue-50" },
    { id: "progress-tracker", label: "Progress & Activity Tracker", desc: "Workouts, cardio, water intake, meals & 7-day reports", icon: Activity, color: "text-emerald-600 bg-emerald-50" },
    { id: "store", label: "ALEXFITNESSHUB Store", desc: "Premium fitness apparel, pump covers & collections", icon: ShoppingBag, color: "text-red-600 bg-red-50" },
    { id: "printable-pdfs", label: "Printable PDFs & Journals", desc: "Digital fitness workbooks, meal planners & guides", icon: FileText, color: "text-red-600 bg-red-50" },
    { id: "coach", label: "AI Fitness Coach", desc: "Personalized Gemini AI consultations", icon: Sparkles, color: "text-indigo-600 bg-indigo-50" },
    { id: "home", label: "Home Page", desc: "Main portal, workout search & preview", icon: Dumbbell, color: "text-red-500 bg-red-50" },
    { id: "library", label: "Workout Library & Drills", desc: "Full exercise directory with kinetic specs", icon: Activity, color: "text-emerald-600 bg-emerald-50" },
    { id: "workout-videos", label: "Exercise Video Vault", desc: "HD form demonstrations & workouts", icon: Video, color: "text-purple-600 bg-purple-50" },
    { id: "nutrition", label: "Nutrition & Meal Matrix", desc: "Macro calibrator & localized diet plans", icon: Heart, color: "text-rose-600 bg-rose-50" },
    { id: "weight-trajectory", label: "Weight Trajectory Logs", desc: "Biometric weigh-in graph & checkpoints", icon: BarChart3, color: "text-emerald-600 bg-emerald-50" },
    { id: "daily-calibration-desk", label: "Biometric Calibration Desk", desc: "Hydration, calories & sleep targets", icon: Calculator, color: "text-indigo-600 bg-indigo-50" },
    { id: "community", label: "Community Arena", desc: "Share updates & connect with athletes", icon: Users, color: "text-teal-600 bg-teal-50" },
    { id: "success-stories", label: "Transformation Stories", desc: "Verified athlete before/after reviews", icon: Star, color: "text-yellow-600 bg-yellow-50" },
    { id: "pricing", label: "Membership Plans", desc: "Full athlete training memberships", icon: Crown, color: "text-white bg-gradient-to-r from-red-600 to-rose-600" },
    ...((user?.role === "admin" || (user?.email && isEmailAdmin(user.email))) ? [
      { id: "admin", label: "Admin Management Console", desc: "System settings, analytics & user controls", icon: Shield, color: "text-red-700 bg-red-100" },
      { id: "challenge-engine", label: "Challenge Engine Architect", desc: "Manage 90-Day & all program vertical splits, tiers & drills", icon: Repeat, color: "text-amber-700 bg-amber-100" }
    ] : [
      { id: "challenge-engine", label: "Challenge Engine Hub", desc: "All challenge programs, protocols & workout architect", icon: Layers, color: "text-indigo-600 bg-indigo-50" }
    ])
  ];

  return (
    <>
      {/* Unified Sticky Top Horizontal Navigation Header */}
      <header
        className="fixed top-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0A0A0A]/95 backdrop-blur-md border-b border-[#E5E5E5] dark:border-[#303030] shadow-sm dark:shadow-lg flex items-center w-full max-w-full transition-colors"
        style={{
          paddingTop: "env(safe-area-inset-top, 0px)",
          height: "calc(var(--afh-header-h, 3.5rem) + env(safe-area-inset-top, 0px))"
        }}
      >
        <div className="max-w-[1400px] mx-auto w-full px-3 sm:px-6 flex items-center justify-between h-14 md:h-20 gap-2 sm:gap-4 overflow-hidden min-w-0">
          
          {/* Logo Left */}
          <div className="flex items-center shrink-0">
            <a
              href="#home"
              onClick={(e) => {
                e.preventDefault();
                handleCustomNav("home");
              }}
              className="flex items-center select-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#E10600] rounded-lg"
              aria-label="AlexFitnessHub Home View"
            >
              <Logo size="sm" showText={true} showSubtext={false} hideTextOnMobile={false} />
            </a>
          </div>

          {/* Flexible spacer between logo and controls */}
          <div className="flex-1" />

          {/* Right Control Bar (Only Sign In / Profile and Hamburger Menu button) */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {!user ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleCustomNav("login")}
                  className="bg-[#E10600] hover:bg-[#B80500] text-white text-[11px] sm:text-[13px] font-bold uppercase tracking-wider px-3 sm:px-5 py-2 min-h-[44px] rounded-[10px] transition-all duration-250 cursor-pointer flex items-center gap-1.5 shadow-sm"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Sign In</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleCustomNav("progress-tracker")}
                  className="bg-[#F7F7F7] dark:bg-[#1C1C1C] hover:bg-[#EFEFEF] dark:hover:bg-[#262626] text-[#171717] dark:text-white text-[11px] sm:text-[12px] font-bold px-3 py-1.5 min-h-[44px] rounded-xl transition-all flex items-center gap-2 border border-[#E5E5E5] dark:border-[#303030] hover:border-[#D4AF37]/60 cursor-pointer"
                  title="My Progress & Activity Record"
                >
                  <div className="w-6 h-6 rounded-full bg-[#E10600] text-white flex items-center justify-center text-[10px] font-black uppercase">
                    {(user.displayName || user.email || "A").charAt(0)}
                  </div>
                  <span className="hidden sm:inline-block max-w-[100px] truncate text-[#171717] dark:text-neutral-200">
                    {user.displayName?.split(" ")[0] || "Athlete"}
                  </span>
                </button>
              </div>
            )}

            {/* PRIMARY TOP HAMBURGER MENU BUTTON - VISIBLE, PROMINENT & UNCLIPPED */}
            <button
              id="top-hamburger-menu-button"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className={`px-2.5 py-1.5 sm:px-4 sm:py-2.5 min-h-[44px] rounded-xl border transition-all duration-200 cursor-pointer flex items-center justify-center gap-1.5 sm:gap-2 shrink-0 z-20 shadow-sm ${
                isMenuOpen 
                  ? "bg-[#E10600] text-white border-[#E10600] shadow-md ring-2 ring-[#E10600]/40" 
                  : "bg-[#F7F7F7] dark:bg-[#1C1C1C] hover:bg-[#EFEFEF] dark:hover:bg-[#262626] text-[#171717] dark:text-white border-[#E5E5E5] dark:border-[#303030] hover:border-[#D4AF37]/60"
              }`}
              aria-label="Toggle Navigation Hamburger Drawer Menu"
              title="Open Navigation Menu"
            >
              {isMenuOpen ? (
                <>
                  <X className="w-5 h-5 stroke-[2.5]" />
                  <span className="text-[11px] sm:text-xs font-black uppercase tracking-wider">CLOSE</span>
                </>
              ) : (
                <>
                  <Menu className="w-5 h-5 stroke-[2.5] text-[#D4AF37]" />
                  <span className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white">MENU</span>
                </>
              )}
            </button>
          </div>

        </div>
      </header>

      {/* FULL-FEATURED SLIDE-OVER HAMBURGER DRAWER */}
      <AnimatePresence>
        {isMenuOpen && (
          <>
            {/* Dark Backdrop Overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMenuOpen(false)}
              className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs transition-opacity"
            />

            {/* Slide-out Drawer Panel (Unified across mobile, tablet and desktop) */}
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 right-0 z-50 w-full max-w-sm sm:max-w-md lg:max-w-lg bg-[#F7F7F7] dark:bg-[#141414] text-[#171717] dark:text-white shadow-2xl border-l border-[#E5E5E5] dark:border-[#303030] flex flex-col justify-between overflow-hidden will-change-transform"
              style={{
                paddingTop: "env(safe-area-inset-top, 0px)",
                paddingBottom: "env(safe-area-inset-bottom, 0px)"
              }}
            >
              {/* Drawer Top Header */}
              <div className="p-4 sm:p-5 border-b border-[#E5E5E5] dark:border-[#303030] flex items-center justify-between bg-white dark:bg-[#0A0A0A]">
                <div className="flex items-center gap-2">
                  <Logo size="sm" showText={true} showSubtext={false} />
                </div>
                <button
                  onClick={() => setIsMenuOpen(false)}
                  className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600] text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white transition-all cursor-pointer shadow-xs"
                  aria-label="Close Hamburger Menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* User Account / Membership Status Header Card */}
              <div className="px-4 sm:px-5 pt-4 space-y-3">
                {user ? (
                  <div className="p-3.5 bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#D4AF37]/30 rounded-2xl text-[#171717] dark:text-white shadow-sm flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {user.photoURL && user.photoURL.trim() !== "" ? (
                        <OptimizedImage 
                          src={user.photoURL} 
                          alt={user.displayName || "User"} 
                          priority={true}
                          loading="eager"
                          fetchPriority="high"
                          width={80}
                          height={80}
                          className="w-10 h-10 rounded-full object-cover border-2 border-[#E10600]" 
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-[#E10600] text-white flex items-center justify-center font-black text-sm uppercase">
                          {user.displayName ? user.displayName[0] : (user.email ? user.email[0] : "A")}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-[#171717] dark:text-white truncate">
                          {user.displayName || user.email || "Athlete"}
                        </h4>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {user.subscriptionStatus === "premium" || user.role === "admin" ? (
                            <span className="inline-flex items-center gap-1 text-[9px] font-mono font-black uppercase tracking-wider text-[#9A7B1C] dark:text-[#F4D06F] bg-[#D4AF37]/15 px-2 py-0.5 rounded-md border border-[#D4AF37]/35">
                              <Crown className="w-2.5 h-2.5 text-[#D4AF37]" /> Premium Athlete
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[9px] font-mono font-black uppercase tracking-wider text-[#666666] dark:text-neutral-300 bg-[#F7F7F7] dark:bg-neutral-800 px-2 py-0.5 rounded-md border border-[#E5E5E5] dark:border-neutral-700">
                              Free Tier Athlete
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {user.subscriptionStatus !== "premium" && user.role !== "admin" && (
                      <button
                        onClick={() => handleCustomNav("pricing")}
                        className="shrink-0 bg-[#E10600] hover:bg-[#B80500] text-white text-[10px] font-black uppercase tracking-wider px-3 py-2 rounded-lg transition-all cursor-pointer"
                      >
                        Upgrade
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="p-4 bg-white dark:bg-[#1C1C1C] border border-[#E10600]/30 rounded-2xl flex items-center justify-between gap-3 shadow-xs">
                    <div>
                      <h4 className="text-xs font-black uppercase text-[#171717] dark:text-white tracking-tight">
                        Join AlexFitnessHub
                      </h4>
                      <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] mt-0.5">
                        Unlock custom workouts, AI coach &amp; daily plans.
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        setIsMenuOpen(false);
                        setView("login");
                      }}
                      className="bg-[#E10600] hover:bg-[#B80500] text-white text-[11px] font-black uppercase tracking-wider px-3.5 py-2 min-h-[40px] rounded-xl transition-all shadow-xs shrink-0 flex items-center gap-1 cursor-pointer"
                    >
                      <Lock className="w-3 h-3" />
                      Sign In
                    </button>
                  </div>
                )}

                {/* Appearance Mode Switcher (System / Light / Dark) */}
                <ThemeModeSelector compact />
              </div>

              {/* NOTIFICATION SETTINGS CARD IN HAMBURGER DRAWER */}
              <div className="px-4 sm:px-5 pt-3">
                <div className="p-3.5 bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#D4AF37]/30 rounded-2xl shadow-2xs">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-[#D4AF37] text-black flex items-center justify-center shadow-2xs shrink-0">
                        <BellRing className="w-4 h-4 animate-pulse" />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-xs font-black uppercase text-[#171717] dark:text-white tracking-tight">
                            Workout Notifications
                          </h4>
                          {reminderSchedule.enabled ? (
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-neutral-400 dark:bg-neutral-600" />
                          )}
                        </div>
                        <p className="text-[10px] text-[#666666] dark:text-[#BDBDBD] mt-0.5">
                          {reminderSchedule.enabled 
                            ? `Active at ${formatTime12Hour(reminderSchedule.scheduledTime)}` 
                            : "Alerts & Dispatches Off"}
                        </p>
                      </div>
                    </div>

                    {/* Quick Toggle Switch */}
                    <button
                      type="button"
                      onClick={async () => {
                        if (!reminderSchedule.enabled && notificationPerm !== "granted") {
                          const perm = await requestNotificationPermission();
                          setNotificationPerm(perm);
                          if (perm !== "granted") {
                            setIsReminderModalOpen(true);
                            return;
                          }
                        }
                        const updated = { ...reminderSchedule, enabled: !reminderSchedule.enabled };
                        setReminderSchedule(updated);
                        await saveReminderSchedule(updated, user?.uid);
                      }}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                        reminderSchedule.enabled ? "bg-emerald-600" : "bg-neutral-300 dark:bg-neutral-700"
                      }`}
                      aria-label="Toggle workout reminders"
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-2xs ring-0 transition duration-200 ease-in-out ${
                          reminderSchedule.enabled ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  {/* Email & Settings action bar */}
                  <div className="mt-2.5 pt-2 border-t border-[#E5E5E5] dark:border-[#303030] flex items-center justify-between text-[10px] text-[#666666] dark:text-[#BDBDBD]">
                    <span className="flex items-center gap-1 truncate max-w-[200px]" title={user?.email || reminderSchedule.notificationEmail || "Direct to Email"}>
                      <Mail className="w-3 h-3 text-[#E10600] shrink-0" />
                      <span className="truncate">
                        Email: {reminderSchedule.emailNotificationsEnabled !== false ? (user?.email || reminderSchedule.notificationEmail || "Active") : "Muted"}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        setIsReminderModalOpen(true);
                      }}
                      className="text-[#9A7B1C] dark:text-[#D4AF37] hover:text-[#785E12] dark:hover:text-[#F4D06F] font-bold uppercase tracking-wider text-[10px] cursor-pointer hover:underline shrink-0"
                    >
                      Settings &rarr;
                    </button>
                  </div>
                </div>
              </div>

              {/* Scrollable Single Navigation Section */}
              <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-3 custom-scrollbar">
                <div className="flex items-center justify-between px-1 pb-1">
                  <h5 className="text-[10px] font-mono font-black uppercase tracking-widest text-[#E10600]">
                    {isPremium ? "ATHLETE PLATFORM MENU" : "EXPLORE ALEXFITNESSHUB"}
                  </h5>
                  <span className="text-[9px] font-mono font-bold text-[#666666] dark:text-neutral-400">
                    {drawerMenuItems.length} items
                  </span>
                </div>

                <div className="grid gap-1.5">
                  {drawerMenuItems.map((item: any) => {
                    const IconComp = item.icon;
                    const isCurrent = currentView === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          if (item.id === "notification-settings") {
                            setIsMenuOpen(false);
                            setIsReminderModalOpen(true);
                          } else {
                            handleCustomNav(item.id);
                          }
                        }}
                        className={`w-full min-h-[50px] flex items-center gap-3 p-2.5 rounded-xl text-left transition-all cursor-pointer border ${
                          isCurrent 
                            ? "bg-[#E10600]/10 dark:bg-[#E10600]/15 border-[#E10600] text-[#171717] dark:text-white shadow-2xs font-bold" 
                            : item.isHighlight
                              ? "bg-gradient-to-r from-[#E10600]/10 via-white to-white dark:from-[#E10600]/15 dark:via-[#1C1C1C] dark:to-[#1C1C1C] border-[#D4AF37]/50 hover:border-[#D4AF37] text-[#171717] dark:text-white shadow-2xs"
                              : "bg-white dark:bg-[#1C1C1C] hover:bg-[#EFEFEF] dark:hover:bg-[#242424] border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-neutral-100"
                        }`}
                      >
                        <span className={`p-2 rounded-lg shrink-0 ${item.id === "pricing" ? "text-white bg-[#E10600]" : "text-[#E10600] bg-[#F7F7F7] dark:bg-[#0A0A0A] border border-[#E5E5E5] dark:border-[#303030]"}`}>
                          <IconComp className="w-4 h-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-xs font-bold uppercase tracking-tight truncate text-[#171717] dark:text-white">
                              {item.label}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {item.isProBadge && !isPremium && (
                                <span className="inline-flex items-center gap-0.5 text-[8px] font-mono font-black uppercase text-[#9A7B1C] dark:text-[#F4D06F] bg-[#D4AF37]/15 border border-[#D4AF37]/35 px-1.5 py-0.5 rounded">
                                  <Crown className="w-2.5 h-2.5 text-[#D4AF37]" /> PRO
                                </span>
                              )}
                              {isCurrent && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#E10600] shrink-0" />
                              )}
                            </div>
                          </div>
                          <p className="text-[10px] text-[#666666] dark:text-[#BDBDBD] truncate mt-0.5 font-sans">
                            {item.desc}
                          </p>
                        </div>
                        <ArrowRight className={`w-3.5 h-3.5 shrink-0 transition-transform ${isCurrent ? "text-[#E10600] translate-x-0.5" : "text-[#666666] dark:text-neutral-500"}`} />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* In-App Mobile PWA Install Prompt (disappears completely when installed) */}
              {!isInstalled && (isInstallable || isIOS) && (
                <div className="px-4 py-3 border-t border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#1C1C1C]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <img src="/icons/icon-192.png" alt="AFH" className="w-8 h-8 rounded-lg shadow-2xs" />
                      <div>
                        <span className="text-[11px] font-black uppercase text-[#171717] dark:text-white block leading-tight">Install AFH App</span>
                        <span className="text-[10px] text-[#666666] dark:text-[#BDBDBD] block leading-tight">Instant 1-tap home screen access</span>
                      </div>
                    </div>
                    <PWAInstallButton variant="compact" />
                  </div>
                </div>
              )}

              {/* Drawer Bottom Footer */}
              <div className="p-4 border-t border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#0A0A0A] flex flex-col gap-2.5">
                {/* Official Social Links & Community */}
                <div className="pt-0.5">
                  <div className="flex items-center justify-between mb-1.5 px-0.5">
                    <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#BDBDBD] tracking-wider">
                      Follow @alexfitnesshub
                    </span>
                    <a
                      href={BRAND_CONTACTS.whatsapp.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                    >
                      WhatsApp: {BRAND_CONTACTS.whatsapp.formatted}
                    </a>
                  </div>
                  <SocialLinksBar variant="auto" className="justify-between" />
                </div>

                <button
                  onClick={async () => {
                    setIsMenuOpen(false);
                    await resetAllSettings();
                  }}
                  className="w-full min-h-[42px] flex items-center justify-center gap-2 py-2 px-3 bg-[#F7F7F7] dark:bg-[#1C1C1C] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/50 text-[#171717] dark:text-neutral-200 rounded-xl text-[11px] font-bold uppercase tracking-wider transition-all cursor-pointer shadow-xs"
                  title="Reset filters and app preferences to start fresh without deleting user data"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#E10600]" />
                  <span>Reset Settings &amp; Start New</span>
                </button>

                {user ? (
                  <button
                    onClick={() => {
                      setIsMenuOpen(false);
                      logout();
                      setView("home");
                    }}
                    className="w-full min-h-[42px] flex items-center justify-center gap-2 py-2 px-4 bg-[#F7F7F7] dark:bg-[#1C1C1C] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-[#303030] text-[#666666] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer shadow-xs"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out of Account</span>
                  </button>
                ) : (
                  <div className="text-center w-full pt-1">
                    <p className="text-[10px] text-[#666666] dark:text-neutral-400 font-medium">
                      AlexFitnessHub • Premium Kinesiology &amp; Fitness System
                    </p>
                  </div>
                )}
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
            className="fixed top-16 md:top-22 left-1/2 -translate-x-1/2 z-50 max-w-md w-[calc(100%-2rem)] bg-slate-950 text-white border-2 border-red-500 rounded-2xl shadow-2xl p-4 flex items-center gap-3.5"
          >
            <div className="p-2 rounded-xl bg-red-600/20 border border-red-500/40 text-red-400 shrink-0">
              <Crown className="w-5 h-5 text-amber-400" />
            </div>
            <div className="min-w-0 flex-1">
              <h5 className="text-xs font-black uppercase tracking-tight text-white flex items-center gap-1">
                <span>AlexFitnessHub Premium</span>
                <span className="text-[9px] font-mono bg-red-500/30 text-red-300 px-1.5 py-0.2 rounded border border-red-500/40">VIP</span>
              </h5>
              <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                {upgradeToast.message}
              </p>
            </div>
            <button
              onClick={() => setUpgradeToast(null)}
              className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-400 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Daily Workout Reminder & Notification Settings Modal */}
      <WorkoutReminderModal
        isOpen={isReminderModalOpen}
        onClose={() => setIsReminderModalOpen(false)}
      />
    </>
  );
}

