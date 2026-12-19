import React, { useMemo, useState, useEffect, Suspense } from "react";
import { useApp } from "../context/AppContext";
import {
  ArrowRight, Activity, Sparkles, Dumbbell,
  ChevronRight, ShoppingBag, FileText, Play, Trophy, Lock, X
} from "lucide-react";
import MorningWorkoutBanner from "./MorningWorkoutBanner";
import { GymPageBackdrop } from "./GymBackgroundStage";
import { formatAthleteHandle } from "../utils/username";
import { hasPaidAccess, redirectToUpgradePricing } from "../utils/accessControl";
import Logo from "./Logo";
import PWAInstallButton from "./PWAInstallButton";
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
    <section className="bg-[#111116] border border-white/10 rounded-2xl p-4 flex items-center justify-between gap-3">
      <div className="min-w-0 space-y-0.5">
        <h1 className="text-[20px] font-bold tracking-tight text-white truncate">
          Welcome back, {athleteHandle}
        </h1>
        <p className="text-xs text-[#A3A3A3] truncate">
          {fitnessGoals || "Ready for today's focused training session."}
        </p>
      </div>

      <button
        type="button"
        onClick={onOpenProfile}
        aria-label="Open athlete profile"
        className="shrink-0 flex items-center gap-2.5 p-1.5 pr-3 rounded-xl bg-white/[0.06] border border-white/12 hover:border-[#E53935]/60 transition cursor-pointer"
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
          <span className="text-xs font-bold text-white block leading-tight">
            Profile
          </span>
          <span className="text-[10px] text-[#A3A3A3] block leading-tight">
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
    <section className="bg-[#111116] border border-white/10 rounded-2xl p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#E53935]">
            Today&apos;s Workout
          </span>
          <h2 className="text-lg font-bold tracking-tight text-white truncate">
            {todayProgramLabel}
          </h2>
          <p className="text-xs text-[#A3A3A3] truncate">
            {todayTargetTitle}
            {primaryActiveProgram ? ` · Day ${primaryActiveProgram.currentDay || 1}` : ""}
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
        <div className="space-y-1.5 pt-2 border-t border-white/10">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-[#A3A3A3] font-semibold">
              Active Challenge Progress
            </span>
            <span className="font-black text-white tabular-nums">
              {Math.round(primaryActiveProgram.progressPercent || 0)}%
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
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
        className="p-3.5 rounded-2xl bg-[#111116] border border-white/10 hover:border-[#E53935]/50 text-left transition cursor-pointer"
      >
        <span className="text-[10px] font-mono font-bold uppercase text-[#A3A3A3] block">
          Completed Drills
        </span>
        <span className="text-xl font-black font-mono text-white tabular-nums mt-0.5 block">
          {totalLoggedWorkouts}
        </span>
      </button>

      <button
        type="button"
        onClick={() => setView("cardio")}
        className="p-3.5 rounded-2xl bg-[#111116] border border-white/10 hover:border-[#E53935]/50 text-left transition cursor-pointer"
      >
        <span className="text-[10px] font-mono font-bold uppercase text-[#A3A3A3] block">
          Cardio Logs
        </span>
        <span className="text-xl font-black font-mono text-white tabular-nums mt-0.5 block">
          {recentCardioCount}
        </span>
      </button>

      <button
        type="button"
        onClick={() => setView("progress-tracker")}
        className="p-3.5 rounded-2xl bg-[#111116] border border-white/10 hover:border-[#E53935]/50 text-left transition cursor-pointer"
      >
        <span className="text-[10px] font-mono font-bold uppercase text-[#A3A3A3] block">
          Current Weight
        </span>
        <span className="text-xl font-black font-mono text-white tabular-nums mt-0.5 block">
          {latestWeight ? `${latestWeight} kg` : "—"}
        </span>
      </button>
    </section>
  );
});

const QUICK_ACTION_ITEMS = [
  {
    title: "Challenges Hub",
    subtitle: "90-Day & active splits",
    icon: Trophy,
    target: "challenges"
  },
  {
    title: "Cardio Center",
    subtitle: "Run, Walk, Ride GPS",
    icon: Activity,
    target: "cardio"
  },
  {
    title: "Workout Library",
    subtitle: "Muscle & GIF directory",
    icon: Dumbbell,
    target: "library"
  },
  {
    title: "AI Coach",
    subtitle: "Form & meal advice",
    icon: Sparkles,
    target: "coach"
  }
];

const QuickActionsGrid = React.memo(function QuickActionsGrid({
  setView,
}: {
  setView: (v: string) => void;
}) {
  return (
    <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {QUICK_ACTION_ITEMS.map((card) => {
        const IconComp = card.icon;
        return (
          <button
            key={card.target}
            type="button"
            onClick={() => setView(card.target)}
            className="p-3.5 rounded-2xl bg-[#111116] border border-white/10 hover:border-[#E53935]/60 text-left space-y-2 transition cursor-pointer"
          >
            <span className="w-9 h-9 rounded-xl bg-white/[0.06] border border-white/12 text-[#E53935] flex items-center justify-center">
              <IconComp className="w-4 h-4" />
            </span>
            <div>
              <div className="text-xs font-bold uppercase text-white">
                {card.title}
              </div>
              <div className="text-[11px] text-[#A3A3A3] mt-0.5">
                {card.subtitle}
              </div>
            </div>
          </button>
        );
      })}
    </section>
  );
});

const ResourceShortcutsRow = React.memo(function ResourceShortcutsRow({
  setView,
  isPrem,
}: {
  setView: (v: string) => void;
  isPrem: boolean;
}) {
  return (
    <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 pb-4">
      <button
        type="button"
        onClick={() => setView(isPrem ? "daily-plan" : "free-workout")}
        className="p-3.5 rounded-2xl bg-[#111116] border border-white/10 hover:border-[#E53935]/50 flex items-center justify-between gap-3 text-left cursor-pointer"
      >
        <div>
          <div className="text-xs font-bold uppercase text-white">
            {isPrem ? "My Daily Plan" : "Free Foundation Workout"}
          </div>
          <div className="text-[11px] text-[#A3A3A3]">
            {isPrem ? "Today's personalized drills" : "3 full bodyweight sessions · Free"}
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-[#E53935] shrink-0" />
      </button>

      <button
        type="button"
        onClick={() => setView("store")}
        className="p-3.5 rounded-2xl bg-[#111116] border border-white/10 hover:border-[#E53935]/50 flex items-center justify-between gap-3 text-left cursor-pointer"
      >
        <div>
          <div className="text-xs font-bold uppercase text-white">Official Gear Store</div>
          <div className="text-[11px] text-[#A3A3A3]">Apparel &amp; pump covers</div>
        </div>
        <ShoppingBag className="w-4 h-4 text-[#E53935] shrink-0" />
      </button>

      <button
        type="button"
        onClick={() => setView("printable-pdfs")}
        className="p-3.5 rounded-2xl bg-[#111116] border border-white/10 hover:border-[#E53935]/50 flex items-center justify-between gap-3 text-left cursor-pointer"
      >
        <div>
          <div className="text-xs font-bold uppercase text-white">Printable PDFs</div>
          <div className="text-[11px] text-[#A3A3A3]">Training &amp; meal journals</div>
        </div>
        <FileText className="w-4 h-4 text-[#D4AF37] shrink-0" />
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
    const todayTargetTitle = !isPrem
      ? "Bodyweight Fundamentals · Day 1"
      : primaryActiveProgram
      ? primaryActiveProgram.lastStoppedWorkoutName || `Day ${primaryActiveProgram.currentDay || 1}`
      : "Today's Scheduled Training";
    const todayProgramLabel = !isPrem
      ? "Free Foundation Workout"
      : primaryActiveProgram
      ? primaryActiveProgram.programTitle
      : "My Daily Plan";
    const continueView = !isPrem ? "free-workout" : (primaryActiveProgram?.viewName || "daily-plan");

    return (
      <div
        id="home-view-root"
        className="min-h-screen w-full max-w-5xl mx-auto px-4 py-4 space-y-3 text-white font-sans bg-[#050505]"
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

        <TodaysWorkoutCard
          todayProgramLabel={todayProgramLabel}
          todayTargetTitle={todayTargetTitle}
          primaryActiveProgram={isPrem ? primaryActiveProgram : null}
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

        <QuickActionsGrid setView={setView} />

        <ResourceShortcutsRow setView={setView} isPrem={isPrem} />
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

      {/* Top: Centered Logo + ALEXFITNESSHUB (no Menu, no Sign In, no Settings) */}
      <header
        className="relative z-10 w-full px-5 flex items-center justify-center shrink-0"
        style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 1rem)" }}
      >
        <Logo variant="gold" size="sm" showText={true} showSubtext={false} />
      </header>

      {/* Center: Headline + GET STARTED Crimson CTA */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center px-5 max-w-md mx-auto w-full text-center gap-3">
        <div className="space-y-2">
          <h1
            className="text-[clamp(2.4rem,9vw,3.5rem)] leading-[0.95] tracking-[0.08em] uppercase text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.88)]"
            style={{ fontFamily: "'Bebas Neue', 'Roboto Condensed', sans-serif" }}
          >
            ALEX<span className="text-[#E53935]">FITNESS</span>HUB
          </h1>
          <p
            className="text-[clamp(1.05rem,4vw,1.35rem)] font-bold uppercase tracking-[0.14em] text-white/95 drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]"
            style={{ fontFamily: "'Space Grotesk', sans-serif" }}
          >
            Built for consistency
          </p>
          <p
            className="text-xs sm:text-sm font-semibold uppercase tracking-[0.26em] text-[#F4D06F] drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]"
            style={{ fontFamily: "'Space Grotesk', sans-serif" }}
          >
            Train smart
          </p>
        </div>

        <button
          id="get-started-cta-btn"
          type="button"
          onClick={() => {
            setAuthSheetMode("signin");
            setIsAuthSheetOpen(true);
          }}
          className="w-full max-w-[320px] min-h-[52px] py-3 px-6 rounded-full afh-btn-red-glow flex items-center justify-center gap-3 text-base sm:text-lg font-black italic uppercase tracking-wider text-white cursor-pointer active:scale-[0.98] transition-transform"
        >
          <span>GET STARTED</span>
          <span className="w-7 h-7 rounded-full bg-white text-[#E53935] flex items-center justify-center shadow-sm">
            <ArrowRight className="w-4 h-4 stroke-[3]" />
          </span>
        </button>
      </div>

      {/* Bottom: Store & PDF Journal Quick-Access Tiles */}
      <div
        className="relative z-10 w-full max-w-[360px] mx-auto px-5 shrink-0"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 1rem)" }}
      >
        <div className="grid grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={() => setView("store")}
            className="group flex flex-col items-center text-center cursor-pointer active:scale-[0.97] transition-transform focus:outline-none"
          >
            <div className="w-[clamp(96px,25vw,136px)] aspect-square rounded-[22px] overflow-hidden border border-[#E53935]/60 group-hover:border-[#E53935] shadow-[0_0_24px_rgba(229,57,53,0.3)] bg-[#0E0E12]">
              <img
                src="/images/get-started-store-icon.jpg"
                alt="ALEXFITNESSHUB Store"
                decoding="async"
                className="w-full h-full object-cover"
                loading="eager"
              />
            </div>
            <span className="mt-2 text-xs sm:text-sm font-black uppercase tracking-wide text-white leading-none">
              STORE
            </span>
            <span className="mt-1 text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-300 leading-none">
              <span className="text-[#E53935]">ALEXFITNESS</span>HUB
            </span>
          </button>

          <button
            type="button"
            onClick={() => setView("printable-pdfs")}
            className="group flex flex-col items-center text-center cursor-pointer active:scale-[0.97] transition-transform focus:outline-none"
          >
            <div className="w-[clamp(96px,25vw,136px)] aspect-square rounded-[22px] overflow-hidden border border-[#E53935]/60 group-hover:border-[#E53935] shadow-[0_0_24px_rgba(229,57,53,0.3)] bg-[#0E0E12]">
              <img
                src="/images/get-started-journal-icon.jpg"
                alt="ALEXFITNESSHUB PDF Journal"
                decoding="async"
                className="w-full h-full object-cover"
                loading="eager"
              />
            </div>
            <span className="mt-2 text-xs sm:text-sm font-black uppercase tracking-wide text-white leading-none">
              PDF JOURNAL
            </span>
            <span className="mt-1 text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-300 leading-none">
              <span className="text-[#E53935]">ALEXFITNESS</span>HUB
            </span>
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
