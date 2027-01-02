import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Award,
  Bell,
  BookOpen,
  Bookmark,
  Calculator,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  Dumbbell,
  Flame,
  Footprints,
  HeartPulse,
  HelpCircle,
  History,
  Home,
  LayoutGrid,
  Lock,
  Medal,
  Play,
  Shield,
  Sparkles,
  Trophy,
  Video
} from "lucide-react";
import ModuleShell, {
  ModuleShellSkeleton,
  syncModuleRouteUrl,
  type ModuleNavItem
} from "./ModuleShell";
import TrainingHubView from "./TrainingHubView";
import StrengthCenterView from "./strength/StrengthCenterView";
import ProgressTrackerView from "./ProgressTrackerView";
import ProgramThumbnailImage from "./ProgramThumbnailImage";
import AssignedAiPlanCard from "./workouts/AssignedAiPlanCard";
import { doc, setDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { isEmailAdmin, useApp } from "../context/AppContext";
import {
  fetchPublishedAiWorkoutPlansForUser,
  type AiWorkoutPlanDoc
} from "../services/aiWorkoutRulesService";
import { useProgramCatalog } from "../hooks/useProgramCatalog";
import {
  FREE_FOUNDATION_PROGRAM,
  getProgramFallbackArtwork,
  type ProgramCatalogEntry
} from "../constants/programCatalog";
import { hasPaidAccess, redirectToUpgradePricing } from "../utils/accessControl";
import PremiumPaywall from "./PremiumPaywall";
import { resolveSingleActiveChallenge } from "../utils/trainingRecommendationEngine";
import ChallengePlanWizardModal from "./ChallengePlanWizardModal";
import {
  DAILY_PROGRESS_UPDATED_EVENT,
  getUnifiedDailySnapshot
} from "../utils/dailyProgressSourceOfTruth";
import HomeDailyCheckCard from "./home/HomeDailyCheckCard";
import { PROGRAM_UNLOCKED_EVENT, getProgramWaitState } from "../utils/programWaitManager";
import { NEXT_WORKOUT_READY_EVENT } from "../utils/autoActivityLogger";
import { getLocalDateKey, getUserTimeZone } from "../utils/timezone";
import { registerOverlayBackHandler, triggerAppBack } from "../utils/backNavigation";
import { triggerHaptic } from "../platform/nativeBridge";

type WorkoutsTabId = "today" | "programs" | "strength" | "progress" | "more";

const WORKOUTS_NAV_ITEMS: ModuleNavItem[] = [
  { id: "today", label: "Today", icon: CalendarCheck, route: "/workouts/today" },
  { id: "programs", label: "Plan", icon: Trophy, route: "/workouts/programs" },
  { id: "progress", label: "Progress", icon: Activity, route: "/workouts/progress" },
  { id: "more", label: "More", icon: LayoutGrid, route: "/workouts/more" }
];

const TAB_ORDER: Record<WorkoutsTabId, number> = {
  today: 0,
  programs: 1,
  strength: 2,
  progress: 3,
  more: 4
};

const TAB_META: Record<WorkoutsTabId, { title: string; subtitle: string }> = {
  today: { title: "Today", subtitle: "Your workout plan & streak" },
  programs: { title: "Training Hub", subtitle: "Personalized recommendations & programs" },
  strength: { title: "Strength Rankings", subtitle: "Leaderboards, badges & PRs" },
  progress: { title: "Progress", subtitle: "Training history & habits" },
  more: { title: "More Workouts", subtitle: "Library, videos & tools" }
};

function resolveTabFromPathname(pathname: string): WorkoutsTabId {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/")
      ? pathname.slice(0, -1)
      : pathname;

  if (normalized === "/workouts/today" || normalized === "/workouts") {
    return "today";
  }
  if (normalized === "/workouts/programs" || normalized === "/training-hub" || normalized === "/training") {
    return "programs";
  }
  if (normalized === "/workouts/strength" || normalized === "/workouts/rankings") {
    return "strength";
  }
  if (normalized === "/workouts/progress") {
    return "progress";
  }
  if (normalized === "/workouts/more") {
    return "more";
  }
  // Default when entering via the main Challenges / Training Hub route
  return "programs";
}

function isProgramFreeEntry(entry: ProgramCatalogEntry): boolean {
  return (
    entry.isPremium === false ||
    entry.id === FREE_FOUNDATION_PROGRAM.id ||
    entry.id.startsWith("free_") ||
    entry.routeView === "free-workout"
  );
}

interface WorkoutsModuleViewProps {
  setView: (view: string) => void;
}

export default function WorkoutsModuleView({ setView }: WorkoutsModuleViewProps) {
  const { user, programProgress, activeProgramId, activityLogs } = useApp();
  const { programs, loading: catalogLoading } = useProgramCatalog(false);
  const [activeTab, setActiveTab] = useState<WorkoutsTabId>(() => {
    if (typeof window === "undefined") return "programs";
    const norm = window.location.pathname.replace(/\/+$/, "");
    if (norm.startsWith("/workouts")) {
      return resolveTabFromPathname(norm);
    }
    try {
      const saved = window.sessionStorage.getItem("afh_subtab_workouts") as WorkoutsTabId | null;
      if (saved && saved in TAB_ORDER) return saved;
    } catch {}
    return resolveTabFromPathname(window.location.pathname);
  });
  const [slideDir, setSlideDir] = useState<number>(1);
  const [, setCooldownTick] = useState(0);
  const [progressTick, setProgressTick] = useState(0);
  const [showPlanWizard, setShowPlanWizard] = useState(false);
  const [coachPlans, setCoachPlans] = useState<AiWorkoutPlanDoc[]>([]);
  const [selectedPlanMode, setSelectedPlanMode] = useState<"my_plan" | "coach_plan">(() => {
    if (typeof window === "undefined") return "my_plan";
    try {
      const uid = user?.uid || "guest";
      const saved = window.localStorage.getItem(`afh_today_plan_mode_${uid}`);
      if (saved === "coach_plan" || saved === "my_plan") return saved;
    } catch {}
    return "my_plan";
  });

  // Restore user's remembered switch preference when user profile loads (never auto-switch on new coach plan)
  useEffect(() => {
    if (!user?.uid) return;
    try {
      const savedLocal = window.localStorage.getItem(`afh_today_plan_mode_${user.uid}`);
      if (savedLocal === "coach_plan" || savedLocal === "my_plan") {
        setSelectedPlanMode(savedLocal);
        return;
      }
    } catch {}
    const remoteChoice = (user as any)?.todayWorkoutPlanView;
    if (remoteChoice === "coach_plan" || remoteChoice === "my_plan") {
      setSelectedPlanMode(remoteChoice);
      try {
        window.localStorage.setItem(`afh_today_plan_mode_${user.uid}`, remoteChoice);
      } catch {}
    } else {
      setSelectedPlanMode("my_plan");
    }
  }, [user?.uid]);

  // Fetch published coach-assigned plans without ever changing selectedPlanMode
  useEffect(() => {
    let cancelled = false;
    if (!user?.uid) {
      setCoachPlans([]);
      return;
    }
    fetchPublishedAiWorkoutPlansForUser(user.uid)
      .then((list) => {
        if (!cancelled) setCoachPlans(list);
      })
      .catch(() => {
        if (!cancelled) setCoachPlans([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  const hasCoachPlan = coachPlans.length > 0;
  const effectivePlanMode: "my_plan" | "coach_plan" =
    hasCoachPlan && selectedPlanMode === "coach_plan" ? "coach_plan" : "my_plan";

  const handleSelectPlanMode = useCallback(
    (mode: "my_plan" | "coach_plan") => {
      setSelectedPlanMode(mode);
      const uid = user?.uid;
      if (!uid) return;
      try {
        window.localStorage.setItem(`afh_today_plan_mode_${uid}`, mode);
      } catch {}
      setDoc(
        doc(db, "users", uid),
        { todayWorkoutPlanView: mode },
        { merge: true }
      ).catch(() => {
        // Non-blocking: local choice is already saved
      });
    },
    [user?.uid]
  );

  useEffect(() => {
    const bump = () => setProgressTick((n) => n + 1);
    window.addEventListener(DAILY_PROGRESS_UPDATED_EVENT, bump);
    return () => window.removeEventListener(DAILY_PROGRESS_UPDATED_EVENT, bump);
  }, []);

  useEffect(() => {
    if (!showPlanWizard) return;
    return registerOverlayBackHandler("workouts-plan-wizard", () => {
      setShowPlanWizard(false);
      return true;
    });
  }, [showPlanWizard]);

  useEffect(() => {
    if (activeTab === "programs") return;
    return registerOverlayBackHandler("workouts-subtab", () => {
      setSlideDir(TAB_ORDER.programs >= TAB_ORDER[activeTab] ? 1 : -1);
      setActiveTab("programs");
      try {
        window.sessionStorage.setItem("afh_subtab_workouts", "programs");
      } catch {}
      syncModuleRouteUrl("/workouts/programs", { view: "challenges", workoutsTab: "programs" }, true);
      return true;
    });
  }, [activeTab]);

  // Sync tab on browser Back/Forward inside /workouts/*
  useEffect(() => {
    const onPopState = () => {
      const nextTab = resolveTabFromPathname(window.location.pathname);
      setActiveTab((prev) => {
        if (prev !== nextTab) {
          setSlideDir(TAB_ORDER[nextTab] >= TAB_ORDER[prev] ? 1 : -1);
        }
        return nextTab;
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Restore saved sub-tab scroll position when switching between Workouts sections
  useEffect(() => {
    if (typeof window === "undefined") return;
    const key = `afh_scroll_workouts_${activeTab}`;
    try {
      const savedY = Number(window.sessionStorage.getItem(key));
      if (Number.isFinite(savedY) && savedY > 0) {
        const t = window.setTimeout(() => window.scrollTo({ top: savedY, behavior: "auto" }), 90);
        return () => window.clearTimeout(t);
      }
    } catch {}
    return undefined;
  }, [activeTab]);

  // Tick countdown display and react immediately to auto-unlock while viewing Today tab
  useEffect(() => {
    if (activeTab !== "today") return;
    const refresh = () => setCooldownTick((t) => t + 1);
    const timer = window.setInterval(refresh, 1000);
    const onVis = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", refresh);
    window.addEventListener(PROGRAM_UNLOCKED_EVENT, refresh);
    window.addEventListener(NEXT_WORKOUT_READY_EVENT, refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(PROGRAM_UNLOCKED_EVENT, refresh);
      window.removeEventListener(NEXT_WORKOUT_READY_EVENT, refresh);
    };
  }, [activeTab]);

  const handleTabNavigate = useCallback(
    (item: ModuleNavItem) => {
      if (item.id === "main-home") {
        setView("home");
        return;
      }
      const nextTab = item.id as WorkoutsTabId;
      if (nextTab === activeTab) {
        if (typeof window !== "undefined") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem(`afh_scroll_workouts_${activeTab}`, String(Math.round(window.scrollY)));
          window.sessionStorage.setItem("afh_subtab_workouts", nextTab);
        } catch {}
      }
      setSlideDir(TAB_ORDER[nextTab] >= TAB_ORDER[activeTab] ? 1 : -1);
      setActiveTab(nextTab);
      syncModuleRouteUrl(item.route, { view: "challenges", workoutsTab: nextTab }, true);
    },
    [activeTab, setView]
  );

  const switchToTab = useCallback(
    (tabId: WorkoutsTabId) => {
      const target = WORKOUTS_NAV_ITEMS.find((item) => item.id === tabId);
      if (target) {
        handleTabNavigate(target);
      }
    },
    [handleTabNavigate]
  );

  const handleOpenProgram = useCallback(
    (entry: ProgramCatalogEntry) => {
      void triggerHaptic("light");
      if (entry.routeView === "free-workout") {
        setView("free-workout");
        return;
      }
      if (!entry.isCoreFlagship || entry.routeView.startsWith("custom-program:")) {
        try {
          window.sessionStorage.setItem("afh_selected_custom_program_id", entry.id);
          window.localStorage.setItem("afh_selected_custom_program_id", entry.id);
        } catch {
          // Ignore storage restrictions
        }
        setView("custom-program");
        return;
      }
      setView(entry.routeView);
    },
    [setView]
  );

  const isPaidMember = hasPaidAccess(user);
  const timeZone = getUserTimeZone(user?.timeZone);

  const todayDateKey = useMemo(() => getLocalDateKey(new Date(), timeZone), [timeZone]);
  const todayLogsCount = useMemo(() => {
    return activityLogs.filter((log) => {
      if (!log?.date) return false;
      const d = new Date(log.date);
      if (Number.isNaN(d.getTime())) return false;
      return getLocalDateKey(d, timeZone) === todayDateKey;
    }).length;
  }, [activityLogs, todayDateKey, timeZone]);

  const unifiedSnapshot = useMemo(
    () =>
      getUnifiedDailySnapshot({
        user,
        activityLogs,
        programs,
        programProgress,
        activeProgramId,
        isPaidMember
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, activityLogs, programs, programProgress, activeProgramId, isPaidMember, progressTick]
  );

  const streakData = useMemo(
    () => ({
      currentStreak: unifiedSnapshot.streakDays,
      longestStreak: unifiedSnapshot.bestStreakDays,
      isTodayCompleted: unifiedSnapshot.workoutDoneToday
    }),
    [unifiedSnapshot]
  );

  const isAdmin = Boolean(
    user?.role === "admin" || (user?.email && isEmailAdmin(user.email))
  );

  const singleActive = useMemo(
    () =>
      resolveSingleActiveChallenge({
        user,
        programs,
        programProgress,
        activeProgramId,
        isPaidMember
      }),
    [user, programs, programProgress, activeProgramId, isPaidMember]
  );
  const enrolledPrograms = useMemo(() => [singleActive.program], [singleActive.program]);

  const formattedTodayLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        weekday: "long",
        month: "short",
        day: "numeric",
        timeZone
      }).format(new Date());
    } catch {
      return "Today";
    }
  }, [timeZone]);

  // Read real Daily Lifestyle Checklist & 5 KM cardio progress from existing challenge storage
  const challengeSnapshot = useMemo(() => {
    if (typeof window === "undefined") {
      return { checklistDone: 0, checklistTotal: 4, hasChecklistData: false, cardioCount: 0, hasCardioProgram: false };
    }
    try {
      const uidKey = user?.uid || "guest";
      const raw =
        window.localStorage.getItem(`fit_home_challenge_${uidKey}`) ||
        window.localStorage.getItem("fit_home_challenge_state");
      const parsed = raw ? JSON.parse(raw) : null;
      const todayHabits = parsed?.lifestyleChecklist?.[todayDateKey] || null;
      const habits = todayHabits
        ? [
            Boolean(todayHabits.walkAfterMeals),
            Boolean(todayHabits.noEatingAfter730PM),
            Boolean(todayHabits.water3Liters),
            Boolean(todayHabits.sleep8Hours)
          ]
        : [false, false, false, false];
      const checklistDone = habits.filter(Boolean).length;
      const cardioCount = Array.isArray(parsed?.cardioLogs) ? parsed.cardioLogs.length : 0;
      const hasCardioProgram = enrolledPrograms.some((p) => {
        const key = `${p.id} ${p.routeView} ${p.title}`.toLowerCase();
        return (
          key.includes("home_workout") ||
          key.includes("home-workout") ||
          key.includes("home-challenge") ||
          key.includes("180") ||
          key.includes("5km") ||
          key.includes("5 km")
        );
      });
      return {
        checklistDone,
        checklistTotal: 4,
        hasChecklistData: Boolean(todayHabits),
        cardioCount,
        hasCardioProgram
      };
    } catch {
      return { checklistDone: 0, checklistTotal: 4, hasChecklistData: false, cardioCount: 0, hasCardioProgram: false };
    }
  }, [user?.uid, todayDateKey, enrolledPrograms]);

  const moreLinks = useMemo(
    () => [
      {
        id: "free-workout",
        title: "Free Foundation Workout",
        description: "Always-free home & gym starter plan",
        icon: Sparkles,
        badge: "Free"
      },
      {
        id: "daily-plan",
        title: "Daily Lifestyle Checklist",
        description: "Daily schedule, hydration, cut-off time & walking",
        icon: CalendarCheck
      },
      {
        id: "tab:progress",
        title: "Workout History",
        description: "Completed sessions, streaks & calendar",
        icon: History
      },
      {
        id: "daily-habit-tracker",
        title: "Achievements & Rewards",
        description: "View your habit streaks, milestones & badges",
        icon: Award
      },
      {
        id: "library",
        title: "Exercise Library & Drills",
        description: "Browse movements & animated form drills",
        icon: Dumbbell
      },
      {
        id: "workout-videos",
        title: "Workout Videos",
        description: "Guided training videos and demos",
        icon: Video
      },
      {
        id: "saved-exercises",
        title: "Saved Exercises",
        description: "Your bookmarked exercises",
        icon: Bookmark
      },
      {
        id: "bmiCalculator",
        title: "Body Stats Calculator",
        description: "Check BMI and daily estimates",
        icon: Calculator
      },
      {
        id: "settings",
        title: "Workout Reminders",
        description: "Configure workout alerts & theme appearance",
        icon: Bell
      },
      {
        id: "education",
        title: "Help & Training Guides",
        description: "Read guides, form tips & program instructions",
        icon: HelpCircle
      },
      {
        id: "coach",
        title: "AI Coach",
        description: "Your personal training assistant — form, swaps & recovery",
        icon: isPaidMember ? HeartPulse : Lock,
        badge: isPaidMember ? "Premium" : "Locked · Premium"
      },
      ...(isAdmin
        ? [
            {
              id: "admin:programs",
              title: "Programs & Challenges Manager",
              description: "Admin shortcut to edit catalog, schedules & publish state",
              icon: Shield,
              badge: "Admin"
            }
          ]
        : [])
    ],
    [isAdmin, isPaidMember]
  );

  const meta = TAB_META[activeTab];

  if (!isPaidMember) {
    return (
      <div className="min-h-screen w-full max-w-2xl mx-auto px-4 py-6">
        <PremiumPaywall
          title="Unlock Workouts & Training Hub"
          subtitle="Subscribe from ₦6,999/month for personalized programs, daily checklists, exercise library, and progress tracking. Cardio Center remains free for everyone."
          badge="Premium Members Only"
          benefits={[
            "Structured home & gym transformation plans",
            "Daily workout schedule, streaks & cooldown tracking",
            "Full exercise library & animated form drills",
            "Strength rankings, PRs & progress history"
          ]}
          onSubscribe={() => redirectToUpgradePricing("Workouts & Training Hub", setView)}
          onMaybeLater={() => setView("cardio")}
          secondaryAction={{
            label: "Open Free Cardio Center",
            onClick: () => setView("cardio")
          }}
        />
      </div>
    );
  }

  return (
    <ModuleShell
      title={meta.title}
      subtitle={meta.subtitle}
      onBackToMain={() => {
        if (activeTab !== "today") {
          setActiveTab("today");
          syncModuleRouteUrl("/workouts/today", { view: "challenges", workoutsTab: "today" }, true);
          return;
        }
        triggerAppBack();
      }}
      backLabel={activeTab !== "today" ? "Back to Workouts" : "Back to previous screen"}
      navItems={WORKOUTS_NAV_ITEMS}
      activeId={activeTab}
      onNavigate={handleTabNavigate}
      transitionKey={activeTab}
      direction={slideDir}
      loading={activeTab === "today" && catalogLoading && enrolledPrograms.length === 0}
      skeleton={<ModuleShellSkeleton />}
    >
      {/* TODAY */}
      {activeTab === "today" && (
        <div className="max-w-3xl mx-auto w-full px-4 py-4 space-y-4">
          {/* Date & Real Streak Summary */}
          <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  {formattedTodayLabel}
                </p>
                <h2 className="text-lg font-black tracking-tight text-[var(--fg)] mt-0.5">
                  {streakData.isTodayCompleted
                    ? "Great work today"
                    : "Ready for today’s session"}
                </h2>
              </div>
              <span className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--surface-2)] border border-[var(--line)] text-xs font-black text-[var(--fg)]">
                <Flame className="w-3.5 h-3.5 text-[var(--primary)]" />
                <span>{streakData.currentStreak}d streak</span>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  Active
                </p>
                <p className="text-lg font-black text-[var(--fg)] tabular-nums leading-tight mt-0.5">
                  {enrolledPrograms.length}
                </p>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  Logged Today
                </p>
                <p className="text-lg font-black text-[var(--fg)] tabular-nums leading-tight mt-0.5">
                  {todayLogsCount}
                </p>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  Best Streak
                </p>
                <p className="text-lg font-black text-[var(--fg)] tabular-nums leading-tight mt-0.5">
                  {streakData.longestStreak}d
                </p>
              </div>
            </div>
          </section>

          {/* Switch shown ONLY when a coach has assigned a plan; defaults to My Plan */}
          {hasCoachPlan && (
            <div
              role="tablist"
              aria-label="Workout plan switcher"
              className="grid grid-cols-2 p-1 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)]"
            >
              <button
                type="button"
                role="tab"
                id="today-plan-switch-my"
                aria-selected={effectivePlanMode === "my_plan"}
                onClick={() => handleSelectPlanMode("my_plan")}
                className={`min-h-[42px] rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer ${
                  effectivePlanMode === "my_plan"
                    ? "bg-[var(--primary)] text-white shadow-sm"
                    : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                My Plan
              </button>
              <button
                type="button"
                role="tab"
                id="today-plan-switch-coach"
                aria-selected={effectivePlanMode === "coach_plan"}
                onClick={() => handleSelectPlanMode("coach_plan")}
                className={`min-h-[42px] rounded-xl text-xs font-black uppercase tracking-wider transition cursor-pointer ${
                  effectivePlanMode === "coach_plan"
                    ? "bg-[var(--primary)] text-white shadow-sm"
                    : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                Coach Plan
              </button>
            </div>
          )}

          {/* Coach Assigned Plan — hidden completely unless user selects "Coach Plan" */}
          {effectivePlanMode === "coach_plan" && (
            <AssignedAiPlanCard
              plans={coachPlans}
              onStartPlanDay={(plan) => {
                try {
                  window.sessionStorage.setItem("afh_selected_custom_program_id", plan.programId);
                  window.localStorage.setItem("afh_selected_custom_program_id", plan.programId);
                } catch {}
                setView("custom-program");
              }}
              onCoachDayCompleted={() => setProgressTick((n) => n + 1)}
            />
          )}

          {/* Main Workout Plan (My Plan — default) */}
          {effectivePlanMode === "my_plan" && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h3 className="text-xs font-black uppercase tracking-wider text-[var(--fg-muted)]">
                {singleActive.isSafeBeginnerFallback ? "Safe Beginner Plan" : "My Active Plan"}
              </h3>
              <button
                type="button"
                onClick={() => setShowPlanWizard(true)}
                className="text-xs font-bold text-[var(--primary)] hover:underline cursor-pointer"
              >
                Change my plan
              </button>
            </div>

            {(() => {
              const program = singleActive.program;
              const progress = singleActive.progress;
              const pct = Math.min(100, Math.max(0, Math.round(progress?.progressPercent || 0)));
              const currentDay = Math.max(1, progress?.currentDay || 1);
              const waitState = getProgramWaitState(
                program.progressKey || program.id,
                user?.timeZone
              );

              return (
                <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3 shadow-xs">
                  <div className="flex items-center gap-3">
                    <ProgramThumbnailImage
                      src={program.thumbnailUrl}
                      fallbackSrc={getProgramFallbackArtwork(program, "thumbnail")}
                      alt={program.title}
                      sizeClassName="w-16 h-16"
                    />
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-black uppercase tracking-tight text-[var(--fg)] line-clamp-2 leading-snug">
                        {program.title}
                      </h4>
                      <p className="text-[11px] font-bold text-[var(--fg-muted)] mt-0.5">
                        {progress ? `Day ${currentDay} · ${pct}% done` : `${program.duration} plan`}
                      </p>
                      {progress && (
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-[var(--line)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-[var(--fg-muted)] leading-relaxed bg-[var(--surface-2)] rounded-xl px-3 py-2">
                    <span className="font-bold text-[var(--fg)]">Why this fits you: </span>
                    {singleActive.whyThisFitsYou}
                  </p>

                  {waitState.isWaiting ? (
                    <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] px-3 py-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Clock className="w-4 h-4 text-[var(--success)] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--fg)] truncate">
                            Workout done for today
                          </p>
                          <p className="text-[11px] text-[var(--fg-muted)] truncate">
                            Next unlocks in {waitState.remainingFormatted}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenProgram(program)}
                        className="shrink-0 min-h-[36px] px-3 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] text-[11px] font-bold cursor-pointer"
                      >
                        View
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleOpenProgram(program)}
                      className="w-full min-h-[46px] rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>
                        {progress ? `Start Workout · Day ${currentDay}` : "Start Plan"}
                      </span>
                    </button>
                  )}
                </div>
              );
            })()}
          </section>
          )}

          {/* Today's Checklist & Weekly Summary (moved from Home feed to Workout page) */}
          <HomeDailyCheckCard setView={setView} />

          {/* Today's Daily Lifestyle Checklist Score */}
          <button
            type="button"
            onClick={() =>
              setView(
                challengeSnapshot.hasCardioProgram ? "home-workout-challenge" : "daily-plan"
              )
            }
            className="w-full rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] shadow-xs"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5 text-[var(--success)]" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  Daily Lifestyle Checklist
                </p>
                <p className="text-sm font-black text-[var(--fg)] tabular-nums">
                  {challengeSnapshot.checklistDone}/{challengeSnapshot.checklistTotal} completed today
                </p>
                <p className="text-[11px] text-[var(--fg-muted)] truncate">
                  {challengeSnapshot.hasChecklistData
                    ? "Tap to update water, walk, cut-off time & sleep"
                    : "Not logged yet today — tap to check in"}
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[var(--fg-muted)] shrink-0" />
          </button>

          {/* 5 KM Run / Walk Card (only when active program includes it) */}
          {challengeSnapshot.hasCardioProgram && (
            <button
              type="button"
              onClick={() => setView("home-workout-challenge")}
              className="w-full rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] shadow-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center shrink-0">
                  <Footprints className="w-5 h-5 text-[var(--primary)]" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                    5 KM Run / Walk
                  </p>
                  <p className="text-sm font-black text-[var(--fg)] tabular-nums">
                    {challengeSnapshot.cardioCount} session{challengeSnapshot.cardioCount === 1 ? "" : "s"} logged
                  </p>
                  <p className="text-[11px] text-[var(--fg-muted)] truncate">
                    Log your scheduled 5 KM brisk walk or run
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[var(--fg-muted)] shrink-0" />
            </button>
          )}

          {/* Quick link to Daily Plan */}
          <button
            type="button"
            onClick={() => setView("daily-plan")}
            className="w-full rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-3.5 flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] shadow-xs"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5 text-[var(--success)]" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-black text-[var(--fg)] truncate">
                  Open Daily Plan
                </p>
                <p className="text-[11px] text-[var(--fg-muted)] truncate">
                  View your full daily training &amp; habit schedule
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[var(--fg-muted)] shrink-0" />
          </button>

          {/* AI COACH Entry Card */}
          <button
            type="button"
            data-testid="challenge-dashboard-ai-coach-card"
            onClick={() => setView("coach")}
            className="w-full rounded-2xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] p-3.5 flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] shadow-xs transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[var(--primary)]/10 border border-[var(--primary)]/25 flex items-center justify-center shrink-0">
                {isPaidMember ? (
                  <Sparkles className="w-5 h-5 text-[var(--primary)]" />
                ) : (
                  <Lock className="w-5 h-5 text-[var(--fg-muted)]" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
                    AI COACH
                  </p>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${
                      isPaidMember
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    }`}
                  >
                    {isPaidMember ? "Premium Active" : "Premium Feature"}
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-[var(--fg-muted)] truncate">
                  Your personal training assistant — workout tweaks, form &amp; recovery guidance
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-[var(--fg-muted)] shrink-0" />
          </button>
        </div>
      )}

      {/* TRAINING HUB / PROGRAMS */}
      {activeTab === "programs" && (
        <TrainingHubView embedded setView={setView} />
      )}

      {/* STRENGTH RANKINGS */}
      {activeTab === "strength" && (
        <StrengthCenterView embedded />
      )}

      {/* PROGRESS */}
      {activeTab === "progress" && (
        <ProgressTrackerView embedded setView={setView} />
      )}

      {/* MORE */}
      {activeTab === "more" && (
        <div className="max-w-3xl mx-auto w-full px-4 py-4 space-y-2.5">
          {moreLinks.map((item) => {
            const IconComp = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  void triggerHaptic("light");
                  if (item.id === "tab:progress") {
                    switchToTab("progress");
                    return;
                  }
                  if (item.id === "admin:programs") {
                    try {
                      window.sessionStorage.setItem("afh_admin_initial_tab", "programs");
                    } catch {
                      // Ignore storage restrictions
                    }
                    setView("admin");
                    return;
                  }
                  setView(item.id);
                }}
                className="w-full min-h-[60px] rounded-2xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer active:scale-[0.99] shadow-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center shrink-0">
                    <IconComp className="w-5 h-5 text-[var(--primary)]" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-black text-[var(--fg)] truncate">
                        {item.title}
                      </span>
                      {item.badge && (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--success)]/15 border border-[var(--success)]/35 text-[var(--success)] text-[10px] font-black shrink-0">
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--fg-muted)] truncate">
                      {item.description}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-5 h-5 text-[var(--fg-muted)] shrink-0" />
              </button>
            );
          })}
        </div>
      )}
      <ChallengePlanWizardModal
        open={showPlanWizard}
        mode="change"
        onClose={() => setShowPlanWizard(false)}
      />
    </ModuleShell>
  );
}
