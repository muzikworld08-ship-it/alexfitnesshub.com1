import React, { useMemo, useState, useEffect, Suspense } from "react";
import { useApp } from "../context/AppContext";
import {
  ArrowRight, ChevronRight, Dumbbell, ShoppingBag, FileText, Play, Trophy, Download, LogIn, X
} from "lucide-react";
import MorningWorkoutBanner from "./MorningWorkoutBanner";
import { GymPageBackdrop } from "./GymBackgroundStage";
import { formatAthleteHandle } from "../utils/username";
import { hasPaidAccess } from "../utils/accessControl";
import Logo from "./Logo";
import PWAInstallButton from "./PWAInstallButton";
import BodyNeedsCard from "./coach/BodyNeedsCard";
import PlanChangeCoachNotice from "./PlanChangeCoachNotice";
import HomeWeeklySummaryCard from "./home/HomeWeeklySummaryCard";
import DailyRingsCard from "./home/DailyRingsCard";
import type { ProgramProgressItem } from "../types";

const LoginVideoBackground = React.lazy(() => import("./auth/LoginVideoBackground"));
const AuthSlideUpSheet = React.lazy(() => import("./auth/AuthSlideUpSheet"));

interface HomeViewProps {
  setView: (view: string) => void;
  onOpenAuth: () => void;
}

const AthleteGreetingCard = React.memo(function AthleteGreetingCard({
  athleteHandle,
  fitnessGoals,
  photoURL,
  avatarInitial,
  isPrem,
  onOpenProfile,
}: {
  athleteHandle: string;
  fitnessGoals?: string;
  photoURL?: string | null;
  avatarInitial: string;
  isPrem: boolean;
  onOpenProfile: () => void;
}) {
  return (
    <section className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-4 flex items-center justify-between gap-3">
      <div className="min-w-0 space-y-0.5">
        <h1 className="text-[20px] font-bold tracking-tight text-[var(--text)] dark:text-white truncate">
          Welcome back, {athleteHandle}
        </h1>
        <p className="text-xs text-[var(--text-muted)] dark:text-[#A3A3A3] truncate">
          {fitnessGoals || "Ready for today's focused training session."}
        </p>
      </div>

      <button
        type="button"
        onClick={onOpenProfile}
        aria-label="Open athlete profile"
        className="shrink-0 flex items-center gap-2.5 p-1.5 pr-3 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.06] border border-[var(--border)] dark:border-white/12 hover:border-[#E53935]/60 transition cursor-pointer"
      >
        {photoURL ? (
          <img
            src={photoURL}
            alt={athleteHandle}
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl object-cover border border-[#E53935]"
          />
        ) : (
          <div className="w-10 h-10 rounded-xl bg-[#E53935] text-white flex items-center justify-center font-black text-sm uppercase">
            {avatarInitial}
          </div>
        )}
        <div className="hidden sm:block text-left">
          <span className="text-xs font-bold text-[var(--text)] dark:text-white block leading-tight">
            Profile
          </span>
          <span className="text-[10px] text-[var(--text-muted)] dark:text-[#A3A3A3] block leading-tight">
            {isPrem ? "Premium" : "Free Tier"}
          </span>
        </div>
      </button>
    </section>
  );
});

const TodaysWorkoutCard = React.memo(function TodaysWorkoutCard({
  todayProgramLabel,
  todayTargetTitle,
  primaryActiveProgram,
  isPrem,
  onContinue,
}: {
  todayProgramLabel: string;
  todayTargetTitle: string;
  primaryActiveProgram: ProgramProgressItem | null;
  isPrem: boolean;
  onContinue: () => void;
}) {
  return (
    <section className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#D50000] dark:text-[#E53935]">
            Today&apos;s Workout
          </span>
          <h2 className="text-lg font-bold tracking-tight text-[var(--text)] dark:text-white truncate">
            {todayProgramLabel}
          </h2>
          <p className="text-xs text-[var(--text-muted)] dark:text-[#A3A3A3] truncate">
            {(() => {
              const cleaned = String(todayTargetTitle || "").replace(/^(?:day\s+\d+\s*[:·-]\s*)+/i, "").trim();
              const dayNum = primaryActiveProgram?.currentDay || 1;
              if (!primaryActiveProgram) return cleaned || todayTargetTitle;
              return cleaned ? `Day ${dayNum}: ${cleaned}` : `Day ${dayNum}`;
            })()}
          </p>
        </div>

        <button
          type="button"
          onClick={onContinue}
          className="afh-btn-red-glow min-h-[46px] px-5 py-2.5 rounded-xl text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
        >
          <Play className="w-4 h-4 fill-white" />
          <span>{isPrem ? "Continue Workout" : "Start Free Workout"}</span>
        </button>
      </div>

      {primaryActiveProgram && (
        <div className="space-y-1.5 pt-2 border-t border-[var(--border)] dark:border-white/10">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-[var(--text-muted)] dark:text-[#A3A3A3] font-semibold">
              Active Challenge Progress
            </span>
            <span className="font-black text-[var(--text)] dark:text-white tabular-nums">
              {Math.round(primaryActiveProgram.progressPercent || 0)}%
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[var(--surface-2)] dark:bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#E53935] rounded-full transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(4, primaryActiveProgram.progressPercent || 0))}%` }}
            />
          </div>
        </div>
      )}
    </section>
  );
});

const StatsSummaryRow = React.memo(function StatsSummaryRow({
  totalLoggedWorkouts,
  recentCardioCount,
  latestWeight,
  setView,
}: {
  totalLoggedWorkouts: number;
  recentCardioCount: number;
  latestWeight?: number | string | null;
  setView: (v: string) => void;
}) {
  return (
    <section className="grid grid-cols-3 gap-3">
      <button
        type="button"
        onClick={() => setView("progress-tracker")}
        className="p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E53935]/50 text-left transition cursor-pointer"
      >
        <span className="text-[10px] font-mono font-bold uppercase text-[var(--text-muted)] dark:text-[#A3A3A3] block">
          Completed Drills
        </span>
        <span className="text-xl font-black font-mono text-[var(--text)] dark:text-white tabular-nums mt-0.5 block">
          {totalLoggedWorkouts}
        </span>
      </button>

      <button
        type="button"
        onClick={() => setView("cardio")}
        className="p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E53935]/50 text-left transition cursor-pointer"
      >
        <span className="text-[10px] font-mono font-bold uppercase text-[var(--text-muted)] dark:text-[#A3A3A3] block">
          Cardio Logs
        </span>
        <span className="text-xl font-black font-mono text-[var(--text)] dark:text-white tabular-nums mt-0.5 block">
          {recentCardioCount}
        </span>
      </button>

      <button
        type="button"
        onClick={() => setView("progress-tracker")}
        className="p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E53935]/50 text-left transition cursor-pointer"
      >
        <span className="text-[10px] font-mono font-bold uppercase text-[var(--text-muted)] dark:text-[#A3A3A3] block">
          Current Weight
        </span>
        <span className="text-xl font-black font-mono text-[var(--text)] dark:text-white tabular-nums mt-0.5 block">
          {latestWeight ? `${latestWeight} kg` : "—"}
        </span>
      </button>
    </section>
  );
});

const MyProgramsSection = React.memo(function MyProgramsSection({
  programs,
  isPrem,
  setView,
}: {
  programs: ProgramProgressItem[];
  isPrem: boolean;
  setView: (v: string) => void;
}) {
  const visible = isPrem
    ? programs.slice(0, 2)
    : programs.filter((p) => String(p.programId || "").startsWith("free_")).slice(0, 2);

  return (
    <section className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Trophy className="w-4 h-4 text-[#8A6508] dark:text-[#D4AF37] shrink-0" />
          <h2 className="text-sm font-bold text-[var(--text)] dark:text-white truncate">My Programs</h2>
        </div>
        <button
          type="button"
          onClick={() => setView("training-hub")}
          className="text-xs font-bold text-[#D50000] dark:text-[#E53935] hover:text-[#B71C1C] dark:hover:text-[#ff605d] flex items-center gap-0.5 shrink-0 cursor-pointer"
        >
          <span>Training Hub</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.03] border border-dashed border-[var(--border)] dark:border-white/10 p-3.5 flex items-center justify-between gap-3">
          <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-snug">
            {isPrem
              ? "Explore your personalized Training Hub to pick a program."
              : "See your personalized recommendation, start Free Workout, or explore Premium plans."}
          </p>
          <button
            type="button"
            onClick={() => setView("training-hub")}
            className="shrink-0 min-h-[36px] px-3.5 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.08] hover:bg-neutral-200/70 dark:hover:bg-white/[0.14] border border-[var(--border)] dark:border-white/15 text-xs font-bold text-[var(--text)] dark:text-white cursor-pointer"
          >
            Training Hub
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {visible.map((prog) => {
            const pct = Math.min(100, Math.max(0, Math.round(prog.progressPercent || 0)));
            return (
              <button
                key={prog.programId}
                type="button"
                onClick={() => setView(prog.viewName || "challenges")}
                className="p-3.5 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.04] hover:bg-neutral-200/70 dark:hover:bg-white/[0.07] border border-[var(--border)] dark:border-white/10 hover:border-[#E53935]/50 text-left space-y-2 transition cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[var(--text)] dark:text-white line-clamp-1">
                      {prog.programTitle}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] dark:text-neutral-300 mt-0.5">
                      Day {prog.currentDay || 1}
                    </div>
                  </div>
                  <span className="text-xs font-bold text-[var(--text)] dark:text-white tabular-nums shrink-0">
                    {pct}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-neutral-300/70 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#E53935] rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
});

const ResourceShortcutsRow = React.memo(function ResourceShortcutsRow({
  setView,
}: {
  setView: (v: string) => void;
}) {
  return (
    <section className="grid grid-cols-3 gap-2.5 pb-4">
      <button
        type="button"
        onClick={() => setView("library")}
        data-testid="home-exercise-library-shortcut"
        className="p-3 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E53935]/50 flex items-center justify-between gap-1.5 text-left cursor-pointer"
      >
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase text-[var(--text)] dark:text-white truncate">Library</div>
          <div className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 truncate hidden sm:block">Browse exercises</div>
        </div>
        <Dumbbell className="w-4 h-4 text-[#D50000] dark:text-[#E53935] shrink-0" />
      </button>

      <button
        type="button"
        onClick={() => setView("store")}
        className="p-3 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E53935]/50 flex items-center justify-between gap-1.5 text-left cursor-pointer"
      >
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase text-[var(--text)] dark:text-white truncate">Store</div>
          <div className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 truncate hidden sm:block">Gear &amp; apparel</div>
        </div>
        <ShoppingBag className="w-4 h-4 text-[#D50000] dark:text-[#E53935] shrink-0" />
      </button>

      <button
        type="button"
        onClick={() => setView("printable-pdfs")}
        className="p-3 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#D4AF37]/50 flex items-center justify-between gap-1.5 text-left cursor-pointer"
      >
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase text-[var(--text)] dark:text-white truncate">PDFs</div>
          <div className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 truncate hidden sm:block">Printable logs</div>
        </div>
        <FileText className="w-4 h-4 text-[#8A6508] dark:text-[#D4AF37] shrink-0" />
      </button>
    </section>
  );
});

function HomeView({ setView }: HomeViewProps) {
  const {
    user,
    weightLogs,
    activityLogs,
    getActiveEnrolledPrograms,
  } = useApp();

  const [isAuthSheetOpen, setIsAuthSheetOpen] = useState(false);
  const [authSheetMode, setAuthSheetMode] = useState<"signin" | "signup">("signin");
  const [installCardDismissed, setInstallCardDismissed] = useState(() => {
    try {
      return localStorage.getItem("afh_home_pwa_dismissed") === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (user) {
      setIsAuthSheetOpen(false);
      return;
    }
    const handleOpenAuthSheet = (e: Event) => {
      const detail = (e as CustomEvent<{ mode?: "signin" | "signup" }>).detail;
      setAuthSheetMode(detail?.mode === "signup" ? "signup" : "signin");
      setIsAuthSheetOpen(true);
    };
    window.addEventListener("afh:open-get-started-auth", handleOpenAuthSheet);
    return () => {
      window.removeEventListener("afh:open-get-started-auth", handleOpenAuthSheet);
    };
  }, [user]);

  const activeJoinedPrograms = useMemo(() => {
    return (getActiveEnrolledPrograms ? getActiveEnrolledPrograms() : []).filter((p) =>
      Boolean(
        p &&
          p.enrolled &&
          (p.hasJoined ||
            p.enrolledByUser ||
            (p.completedWorkoutIds && p.completedWorkoutIds.length > 0) ||
            (p.progressPercent && p.progressPercent > 0))
      )
    );
  }, [getActiveEnrolledPrograms]);

  const primaryActiveProgram = activeJoinedPrograms[0] || null;
  const athleteHandle = formatAthleteHandle(user, "Athlete");
  const avatarInitial = (user?.username || user?.displayName || user?.email || "A")
    .replace(/^@+/, "")
    .charAt(0) || "A";
  const totalLoggedWorkouts = activityLogs?.length || 0;
  const latestWeight =
    weightLogs && weightLogs.length > 0
      ? weightLogs[weightLogs.length - 1]?.weight
      : user?.weight;

  const recentCardioCount = useMemo(() => {
    try {
      const saved = localStorage.getItem(`alexfit_cardio_logs_${user?.uid || "guest"}`);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  }, [user?.uid]);

  if (user) {
    const isPrem = hasPaidAccess(user);
    const activeForTier = isPrem
      ? primaryActiveProgram
      : activeJoinedPrograms.find((p) => String(p.programId || "").startsWith("free_")) || null;
    const todayTargetTitle = activeForTier
      ? activeForTier.lastStoppedWorkoutName || `Day ${activeForTier.currentDay || 1}`
      : !isPrem
        ? "Bodyweight Fundamentals · Day 1"
        : "Today's Scheduled Training";
    const todayProgramLabel = activeForTier
      ? activeForTier.programTitle
      : !isPrem
        ? "Free Foundation Workout"
        : "My Daily Plan";
    const continueView = !isPrem
      ? (activeForTier?.viewName || "free-workout")
      : (activeForTier?.viewName || "training-hub");

    return (
      <div
        id="home-view-root"
        className="min-h-screen w-full max-w-5xl mx-auto px-4 py-4 space-y-3 text-[var(--text)] dark:text-white font-sans bg-[var(--background)] dark:bg-[#050505]"
      >
        <GymPageBackdrop tone="obsidian" />

        <MorningWorkoutBanner
          onNavigateToProgram={(progId) => {
            if (!isPrem) {
              setView("free-workout");
              return;
            }
            if (progId === "belly_fat_shred") setView("belly-fat-shred");
            else if (progId === "lifestyle_academy") setView("lifestyle-academy");
            else if (progId === "women_confidence_180") setView("women-confidence");
            else setView("home-workout-challenge");
          }}
        />

        <AthleteGreetingCard
          athleteHandle={athleteHandle}
          fitnessGoals={user.fitnessGoals}
          photoURL={user.photoURL}
          avatarInitial={avatarInitial}
          isPrem={isPrem}
          onOpenProfile={() => setView("profile")}
        />

        <PlanChangeCoachNotice
          userId={user.uid}
          onOpenCoach={() => setView("coach")}
        />

        <HomeWeeklySummaryCard
          userId={user.uid}
          activityLogs={activityLogs || []}
          onOpenCardio={() => setView("cardio")}
        />

        <DailyRingsCard
          userId={user.uid}
          calorieTarget={(user as any)?.nutritionProfile?.calorieTarget || 2100}
          activityLogs={activityLogs || []}
          onOpenNutrition={() => setView("nutrition")}
        />

        <BodyNeedsCard
          compact
          input={{
            sessionsLast7Days: Array.isArray(activityLogs) ? Math.min(14, activityLogs.length) : 0,
            loggedDaysWindow: 7,
          }}
          onAskCoach={() => setView("coach")}
        />

        <TodaysWorkoutCard
          todayProgramLabel={todayProgramLabel}
          todayTargetTitle={todayTargetTitle}
          primaryActiveProgram={activeForTier}
          isPrem={isPrem}
          onContinue={() => {
            try {
              window.sessionStorage.setItem("afh_focus_gif_player", "1");
            } catch {}
            setView(continueView);
          }}
        />

        <StatsSummaryRow
          totalLoggedWorkouts={totalLoggedWorkouts}
          recentCardioCount={recentCardioCount}
          latestWeight={latestWeight}
          setView={setView}
        />

        {totalLoggedWorkouts >= 1 && !installCardDismissed && (
          <div className="relative">
            <PWAInstallButton variant="banner" />
            <button
              type="button"
              onClick={() => {
                setInstallCardDismissed(true);
                try {
                  localStorage.setItem("afh_home_pwa_dismissed", "1");
                } catch {}
              }}
              aria-label="Dismiss install card"
              className="absolute top-2 right-2 p-1 rounded-lg text-[#A3A3A3] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <MyProgramsSection
          programs={activeJoinedPrograms}
          isPrem={isPrem}
          setView={setView}
        />

        <ResourceShortcutsRow setView={setView} />
      </div>
    );
  }

  // GET STARTED SCREEN (Logged-Out Visitors Only — 100dvh zero-scroll, looping video + embedded auth sheet)
  return (
    <div
      id="home-view-root"
      className="relative h-[100dvh] w-full overflow-hidden overscroll-none bg-[#050505] text-white flex flex-col justify-between select-none font-sans"
    >
      <Suspense fallback={<div className="absolute inset-0 bg-[#050505]" aria-hidden="true" />}>
        <LoginVideoBackground />
      </Suspense>

      {/* Dark overlay for strong legibility over looping video */}
      <div className="absolute inset-0 z-[1] bg-gradient-to-b from-black/55 via-black/35 to-black/85 pointer-events-none" aria-hidden="true" />

      {/* Top: Centered Logo + small top-right download icon (no menu button) */}
      <header
        className="relative z-10 w-full px-5 flex items-center justify-center shrink-0"
        style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 1rem)" }}
      >
        <Logo variant="gold" size="sm" showText={true} showSubtext={false} />
        <button
          type="button"
          onClick={() => {
            window.dispatchEvent(new CustomEvent("afh:open-install-sheet"));
          }}
          aria-label="Install app"
          title="Install app"
          className="absolute right-4 bottom-0 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 border border-[var(--border)] dark:border-white/20 text-white flex items-center justify-center backdrop-blur-md transition active:scale-95 cursor-pointer"
        >
          <Download className="w-4 h-4 text-[#F4D06F]" />
        </button>
      </header>

      {/* Center: Headline + GET STARTED Crimson CTA */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center px-5 max-w-md mx-auto w-full text-center gap-3">
        <div className="space-y-2">
          <h1
            className="font-heading font-extrabold text-[clamp(2rem,8vw,3rem)] leading-[1.02] tracking-[-0.025em] uppercase text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.88)]"
          >
            ALEX<span className="text-[#E53935]">FITNESS</span>HUB
          </h1>
          <p
            className="font-sans text-[clamp(0.95rem,3.6vw,1.2rem)] font-bold uppercase tracking-[0.12em] text-white/95 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]"
          >
            Built for consistency
          </p>
          <p
            className="font-sans text-xs sm:text-sm font-semibold uppercase tracking-[0.22em] text-[#F4D06F] drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]"
          >
            Train smart
          </p>
        </div>

        <button
          id="get-started-cta-btn"
          type="button"
          onClick={() => setView("start")}
          className="w-full max-w-[320px] min-h-[52px] py-3 px-6 rounded-full afh-btn-red-glow flex items-center justify-center gap-3 text-base sm:text-lg font-black italic uppercase tracking-wider text-white cursor-pointer active:scale-[0.98] transition-transform"
        >
          <span>GET STARTED</span>
          <span className="w-7 h-7 rounded-full bg-white text-[#E53935] flex items-center justify-center shadow-sm">
            <ArrowRight className="w-4 h-4 stroke-[3]" />
          </span>
        </button>
      </div>

      {/* Bottom: 3 Large Icon Tiles — Store, PDF Journal, Sign In (>=14px labels) */}
      <div
        className="relative z-10 w-full max-w-md mx-auto px-4 shrink-0"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1.15rem)" }}
      >
        <div className="grid grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => setView("store")}
            title="ALEXFITNESSHUB Store"
            aria-label="ALEXFITNESSHUB Store"
            className="min-h-[96px] p-3 rounded-2xl bg-[#0D0D12]/85 hover:bg-[#15151D] border border-[var(--border)] dark:border-white/15 hover:border-[#E53935]/70 backdrop-blur-md flex flex-col items-center justify-center gap-2 text-center cursor-pointer active:scale-[0.97] transition"
          >
            <span className="w-11 h-11 rounded-xl bg-[#E53935]/15 border border-[#E53935]/40 text-[#E53935] flex items-center justify-center">
              <ShoppingBag className="w-5 h-5" />
            </span>
            <span className="text-[14px] font-bold text-white leading-tight whitespace-nowrap">
              Store
            </span>
          </button>

          <button
            type="button"
            onClick={() => setView("printable-pdfs")}
            title="ALEXFITNESSHUB Printable PDF Journal"
            aria-label="ALEXFITNESSHUB Printable PDF Journal"
            className="min-h-[96px] p-3 rounded-2xl bg-[#0D0D12]/85 hover:bg-[#15151D] border border-[var(--border)] dark:border-white/15 hover:border-[#D4AF37]/70 backdrop-blur-md flex flex-col items-center justify-center gap-2 text-center cursor-pointer active:scale-[0.97] transition"
          >
            <span className="w-11 h-11 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#F4D06F] flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </span>
            <span className="text-[14px] font-bold text-white leading-tight whitespace-nowrap">
              PDF Journal
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAuthSheetMode("signin");
              setIsAuthSheetOpen(true);
            }}
            className="min-h-[96px] p-3 rounded-2xl bg-[#0D0D12]/85 hover:bg-[#15151D] border border-[var(--border)] dark:border-white/15 hover:border-[#E53935]/70 backdrop-blur-md flex flex-col items-center justify-center gap-2 text-center cursor-pointer active:scale-[0.97] transition"
          >
            <span className="w-11 h-11 rounded-xl bg-white/10 border border-[var(--border)] dark:border-white/20 text-white flex items-center justify-center">
              <LogIn className="w-5 h-5" />
            </span>
            <span className="text-[14px] font-bold text-white leading-tight whitespace-nowrap">
              Sign In
            </span>
          </button>
        </div>

        {/* Explore Education quick action */}
        <div className="text-center pt-2">
          <button
            type="button"
            onClick={() => setView("education")}
            aria-label="Explore Education"
            className="text-xs font-semibold text-white/70 hover:text-white underline underline-offset-4 cursor-pointer transition"
          >
            Explore Education &amp; Workout Guides
          </button>
        </div>
      </div>

      {/* Embedded Auth Bottom Sheet (LOG IN / CREATE ACCOUNT with looping video behind) */}
      {isAuthSheetOpen && (
        <Suspense fallback={null}>
          <AuthSlideUpSheet
            isOpen={isAuthSheetOpen}
            onClose={() => setIsAuthSheetOpen(false)}
            initialMode={authSheetMode}
          />
        </Suspense>
      )}
    </div>
  );
}

export default React.memo(HomeView);
