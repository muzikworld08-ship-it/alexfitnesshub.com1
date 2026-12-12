import React, { useState, useEffect, useMemo } from "react";
import { useApp, isEmailAdmin, checkIsUserPremium } from "../context/AppContext";
import {
  Menu, X, Shield, Lock, Award, ChevronDown, Calendar, Flame,
  Dumbbell, Sparkles, BookOpen, Activity, Heart, Users, Video,
  BarChart3, Calculator, Crown, Star, ArrowRight,
  ShoppingBag, FileText, Repeat, Settings, Search, Footprints,
  User as UserIcon, Home, Bookmark
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import Logo from "./Logo";
import { OptimizedImage } from "./OptimizedImage";
import { PWAInstallButton } from "./PWAInstallButton";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { safeScrollToTop } from "../utils/iosCompat";
import SocialLinksBar from "./SocialLinksBar";
import { BRAND_CONTACTS } from "../constants/socialLinks";

interface NavbarProps {
  currentView: string;
  setView: (view: string) => void;
  onOpenAuth: () => void;
}

type DrawerCategoryId =
  | "training-programs"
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
  { id: "training-programs", title: "Training Programs" },
  { id: "workout-library", title: "Workout Library" },
  { id: "performance-progress", title: "Performance and Progress" },
  { id: "cardio-daily", title: "Cardio and Daily Planning" },
  { id: "community-stories", title: "Community and Transformation" },
  { id: "membership-account", title: "Membership and Account" },
  { id: "settings-admin", title: "Settings and Administration" }
];

export default function Navbar({ currentView, setView }: NavbarProps) {
  const { user } = useApp();
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [menuSearch, setMenuSearch] = useState("");
  const [expandedCategories, setExpandedCategories] = useState<Record<DrawerCategoryId, boolean>>({
    "training-programs": true,
    "workout-library": false,
    "performance-progress": true,
    "cardio-daily": false,
    "community-stories": false,
    "membership-account": false,
    "settings-admin": false
  });

  const isPremium = checkIsUserPremium(user);
  const isAdmin = Boolean(user?.role === "admin" || (user?.email && isEmailAdmin(user.email)));
  const [upgradeToast, setUpgradeToast] = useState<{ message: string; visible: boolean } | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!isMenuOpen) {
      setMenuSearch("");
    }
  }, [isMenuOpen]);

  const handleCustomNav = (targetView: string, _subview?: string, elementId?: string) => {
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

  const toggleCategory = (catId: DrawerCategoryId) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [catId]: !prev[catId]
    }));
  };

  // Canonical grouped menu items preserving every feature across the platform
  const drawerMenuItems: DrawerMenuItem[] = useMemo(() => [
    // 1. Training Programs
    { id: "challenges", label: "Immortal 90-Day Challenge", desc: "Flagship 90-day hypertrophy, strength & 7-day split protocol", icon: Award, category: "training-programs", isHighlight: true },
    { id: "home-workout-challenge", label: "180 Day Home Workout Challenge", desc: "Zero equipment bodyweight transformation & 5KM cardio", icon: Dumbbell, category: "training-programs" },
    { id: "women-confidence", label: "Women Confidence Program", desc: "Full 180-Day progressive transformation", icon: Heart, category: "training-programs" },
    { id: "belly-fat-shred", label: "Belly Fat Shred System", desc: "5-Month core & metabolic shredding protocol", icon: Flame, category: "training-programs" },
    { id: "lifestyle-academy", label: "Programs & Academy", desc: "12-Week structured physique splits", icon: BookOpen, category: "training-programs" },

    // 2. Workout Library
    { id: "library", label: "Workout Library & Drills", desc: "Full exercise directory with kinetic specs", icon: Activity, category: "workout-library" },
    { id: "workout-videos", label: "Exercise Video Vault", desc: "HD form demonstrations & workouts", icon: Video, category: "workout-library" },
    { id: "saved-exercises", label: "Saved Exercises", desc: "Your bookmarked drills and movements", icon: Bookmark, category: "workout-library" },

    // 3. Performance and Progress
    { id: "progress-tracker", label: "Progress & Activity Tracker", desc: "Workouts, cardio, body measurements & weekly reports", icon: Activity, category: "performance-progress" },
    { id: "dashboard", label: "Athlete Performance Desk", desc: "Your metrics, streaks & performance reports", icon: Shield, category: "performance-progress" },
    { id: "weight-trajectory", label: "Weight Trajectory Logs", desc: "Biometric weigh-in graph & checkpoints", icon: BarChart3, category: "performance-progress" },
    { id: "daily-calibration-desk", label: "Biometric Calibration Desk", desc: "Hydration, calories & sleep targets", icon: Calculator, category: "performance-progress" },
    { id: "bmiCalculator", label: "Body Stats & Macro Calculator", desc: "Calculate BMI, daily calories & lean mass targets", icon: Calculator, category: "performance-progress" },

    // 4. Cardio and Daily Planning
    { id: "cardio", label: "Dedicated Cardio Center", desc: "Track running, walking, cycling & HIIT intervals", icon: Footprints, category: "cardio-daily" },
    { id: "daily-plan", label: "My Daily Plan", desc: "Personalized daily schedule & drills", icon: Calendar, category: "cardio-daily" },
    { id: "nutrition", label: "Nutrition & Meal Matrix", desc: "Macro calibrator & localized diet plans", icon: Heart, category: "cardio-daily" },
    { id: "coach", label: "AI Fitness Coach", desc: "Personalized Gemini AI consultations", icon: Sparkles, category: "cardio-daily" },

    // 5. Community and Transformation
    { id: "home", label: "Home Page", desc: "Personalized dashboard & platform overview", icon: Home, category: "community-stories" },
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

  const renderItemButton = (item: DrawerMenuItem) => {
    const IconComp = item.icon;
    const isCurrent = currentView === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleCustomNav(item.id)}
        className={`w-full min-h-[48px] flex items-center gap-3 p-2.5 rounded-xl text-left transition-all cursor-pointer border ${
          isCurrent
            ? "bg-[#E10600]/10 dark:bg-[#E10600]/15 border-[#E10600] text-[#171717] dark:text-white shadow-2xs font-bold"
            : item.isHighlight
              ? "bg-gradient-to-r from-[#E10600]/10 via-white to-white dark:from-[#E10600]/15 dark:via-[#1C1C1C] dark:to-[#1C1C1C] border-[#D4AF37]/50 hover:border-[#D4AF37] text-[#171717] dark:text-white shadow-2xs"
              : "bg-white dark:bg-[#1C1C1C] hover:bg-[#EFEFEF] dark:hover:bg-[#242424] border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-neutral-100"
        }`}
      >
        <span
          className={`p-2 rounded-lg shrink-0 ${
            item.id === "pricing"
              ? "text-white bg-[#E10600]"
              : "text-[#E10600] bg-[#F7F7F7] dark:bg-[#0A0A0A] border border-[#E5E5E5] dark:border-[#303030]"
          }`}
        >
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
          <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] truncate mt-0.5 font-sans">
            {item.desc}
          </p>
        </div>
        <ArrowRight
          className={`w-3.5 h-3.5 shrink-0 transition-transform ${
            isCurrent ? "text-[#E10600] translate-x-0.5" : "text-[#666666] dark:text-neutral-500"
          }`}
        />
      </button>
    );
  };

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

          <div className="flex-1" />

          {/* Right Control Bar */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {!user ? (
              <button
                type="button"
                onClick={() => handleCustomNav("login")}
                className="bg-[#E10600] hover:bg-[#B80500] text-white text-[11px] sm:text-[13px] font-bold uppercase tracking-wider px-3 sm:px-5 py-2 min-h-[44px] rounded-[10px] transition-all duration-200 cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Sign In</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleCustomNav("profile")}
                className="bg-[#F7F7F7] dark:bg-[#1C1C1C] hover:bg-[#EFEFEF] dark:hover:bg-[#262626] text-[#171717] dark:text-white text-[11px] sm:text-[12px] font-bold px-2.5 sm:px-3 py-1.5 min-h-[44px] rounded-xl transition-all flex items-center gap-2 border border-[#E5E5E5] dark:border-[#303030] hover:border-[#D4AF37]/60 cursor-pointer"
                title="Open Athlete Profile & Account"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || "Athlete"}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover border border-[#E10600]"
                  />
                ) : (
                  <div className="w-6 h-6 rounded-full bg-[#E10600] text-white flex items-center justify-center text-[10px] font-black uppercase">
                    {(user.displayName || user.email || "A").charAt(0)}
                  </div>
                )}
                <span className="hidden sm:inline-block max-w-[100px] truncate text-[#171717] dark:text-neutral-200">
                  {user.displayName?.split(" ")[0] || "Athlete"}
                </span>
              </button>
            )}

            <button
              id="top-hamburger-menu-button"
              type="button"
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

      {/* ORGANIZED 7-CATEGORY SLIDE-OVER ATHLETE MENU */}
      <AnimatePresence>
        {isMenuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMenuOpen(false)}
              className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs transition-opacity"
            />

            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 right-0 z-50 w-full max-w-sm sm:max-w-md bg-[#F7F7F7] dark:bg-[#141414] text-[#171717] dark:text-white shadow-2xl border-l border-[#E5E5E5] dark:border-[#303030] flex flex-col justify-between overflow-hidden will-change-transform"
              style={{
                paddingTop: "env(safe-area-inset-top, 0px)",
                paddingBottom: "env(safe-area-inset-bottom, 0px)"
              }}
            >
              {/* Drawer Top Header */}
              <div className="p-4 border-b border-[#E5E5E5] dark:border-[#303030] flex items-center justify-between bg-white dark:bg-[#0A0A0A]">
                <Logo size="sm" showText={true} showSubtext={false} />
                <button
                  type="button"
                  onClick={() => setIsMenuOpen(false)}
                  className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600] text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white transition-all cursor-pointer shadow-xs"
                  aria-label="Close Hamburger Menu"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Compact Profile Card + Search Field */}
              <div className="px-4 pt-3.5 pb-2.5 space-y-2.5 border-b border-[#E5E5E5] dark:border-[#303030] bg-white/80 dark:bg-[#16161A]">
                {user ? (
                  <div className="p-3 bg-[#F7F7F7] dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#D4AF37]/30 rounded-2xl flex items-center justify-between gap-2.5">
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
                          width={72}
                          height={72}
                          className="w-9 h-9 rounded-full object-cover border-2 border-[#E10600] shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-[#E10600] text-white flex items-center justify-center font-black text-xs uppercase shrink-0">
                          {user.displayName ? user.displayName[0] : (user.email ? user.email[0] : "A")}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-[#171717] dark:text-white truncate">
                          {user.displayName || user.email || "Athlete"}
                        </h4>
                        <div className="mt-0.5">
                          {isPremium ? (
                            <span className="inline-flex items-center gap-1 text-[9px] font-mono font-black uppercase tracking-wider text-[#9A7B1C] dark:text-[#F4D06F] bg-[#D4AF37]/15 px-1.5 py-0.5 rounded border border-[#D4AF37]/35">
                              <Crown className="w-2.5 h-2.5 text-[#D4AF37]" /> Premium Athlete
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[9px] font-mono font-black uppercase tracking-wider text-[#666666] dark:text-neutral-300 bg-white dark:bg-neutral-800 px-1.5 py-0.5 rounded border border-[#E5E5E5] dark:border-neutral-700">
                              Free Tier Athlete
                            </span>
                          )}
                        </div>
                      </div>
                    </button>

                    {!isPremium && (
                      <button
                        type="button"
                        onClick={() => handleCustomNav("pricing")}
                        className="shrink-0 bg-[#E10600] hover:bg-[#B80500] text-white text-[10px] font-black uppercase tracking-wider px-2.5 py-1.5 rounded-lg transition-all cursor-pointer"
                      >
                        Upgrade
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="p-3 bg-[#F7F7F7] dark:bg-[#1C1C1C] border border-[#E10600]/30 rounded-2xl flex items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <h4 className="text-xs font-black uppercase text-[#171717] dark:text-white">
                        Join AlexFitnessHub
                      </h4>
                      <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] truncate">
                        Sign in for guided workouts &amp; cloud sync.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        setView("login");
                      }}
                      className="bg-[#E10600] hover:bg-[#B80500] text-white text-[11px] font-black uppercase tracking-wider px-3 py-2 min-h-[40px] rounded-xl shrink-0 flex items-center gap-1 cursor-pointer"
                    >
                      <Lock className="w-3 h-3" />
                      <span>Sign In</span>
                    </button>
                  </div>
                )}

                {/* Menu Search Bar */}
                <div className="relative">
                  <Search className="w-4 h-4 text-[#666666] dark:text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                    placeholder="Search workouts, progress, programs, settings..."
                    aria-label="Search navigation menu"
                    className="w-full min-h-[42px] pl-9 pr-8 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#0E0E12] border border-[#E5E5E5] dark:border-[#303030] text-xs text-[#171717] dark:text-white placeholder:text-[#777777] dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E10600]"
                  />
                  {menuSearch && (
                    <button
                      type="button"
                      onClick={() => setMenuSearch("")}
                      aria-label="Clear menu search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Expandable 7 Category Sections */}
              <div className="p-4 overflow-y-auto flex-1 space-y-2.5 custom-scrollbar">
                {normalizedSearch ? (
                  filteredItems.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#666666] dark:text-neutral-400 px-1">
                        {filteredItems.length} matching destinations
                      </p>
                      {filteredItems.map(renderItemButton)}
                    </div>
                  ) : (
                    <div className="p-6 text-center rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
                      <p className="text-xs font-bold text-[#171717] dark:text-white">
                        No matching menu destinations
                      </p>
                      <p className="text-[11px] text-[#666666] dark:text-neutral-400 mt-1">
                        Try searching for workouts, cardio, tracker, profile, or pricing.
                      </p>
                    </div>
                  )
                ) : (
                  DRAWER_CATEGORIES.map((category) => {
                    const itemsInCat = drawerMenuItems.filter((i) => i.category === category.id);
                    if (itemsInCat.length === 0) return null;
                    const isOpen = expandedCategories[category.id];
                    const hasActiveChild = itemsInCat.some((i) => i.id === currentView);
                    return (
                      <div
                        key={category.id}
                        className="rounded-2xl border border-[#E5E5E5] dark:border-[#303030] bg-white/75 dark:bg-[#18181D] overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => toggleCategory(category.id)}
                          aria-expanded={isOpen}
                          className="w-full min-h-[46px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#EFEFEF]/60 dark:hover:bg-[#222229] transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[11px] font-black uppercase tracking-wider text-[#171717] dark:text-white truncate">
                              {category.title}
                            </span>
                            {hasActiveChild && (
                              <span className="w-1.5 h-1.5 rounded-full bg-[#E10600] shrink-0" />
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400 tabular-nums">
                              {itemsInCat.length}
                            </span>
                            <ChevronDown
                              className={`w-4 h-4 text-[#666666] dark:text-neutral-400 transition-transform duration-150 ${
                                isOpen ? "rotate-180 text-[#E10600]" : ""
                              }`}
                            />
                          </div>
                        </button>

                        {isOpen && (
                          <div className="px-2 pb-2.5 pt-1 space-y-1.5 border-t border-[#E5E5E5] dark:border-[#2C2C34]">
                            {itemsInCat.map(renderItemButton)}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* In-App Mobile PWA Install Prompt (disappears when installed) */}
              {!isInstalled && (isInstallable || isIOS) && (
                <div className="px-4 py-2.5 border-t border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#1C1C1C]">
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

              {/* Compact Footer: Social Handles & WhatsApp (Reset & Sign Out moved to Profile/Settings) */}
              <div className="px-4 py-3 border-t border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#0A0A0A] space-y-2">
                <div className="flex items-center justify-between px-0.5">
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
              type="button"
              onClick={() => setUpgradeToast(null)}
              className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-400 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
