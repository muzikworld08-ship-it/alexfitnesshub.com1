import React, { useMemo } from "react";
import { useApp } from "../context/AppContext";
import {
  ArrowRight, Activity, Sparkles, Dumbbell, BookOpen,
  ChevronRight, ShoppingBag, FileText, Play, Trophy
} from "lucide-react";
import { OptimizedImage } from "./OptimizedImage";
import MorningWorkoutBanner from "./MorningWorkoutBanner";
import { GymPageBackdrop } from "./GymBackgroundStage";
import { formatAthleteHandle } from "../utils/username";

interface HomeViewProps {
  setView: (view: string) => void;
  onOpenAuth: () => void;
}

export default function HomeView({ setView }: HomeViewProps) {
  const {
    user,
    weightLogs,
    activityLogs,
    getActiveEnrolledPrograms,
  } = useApp();

  const activeJoinedPrograms = (getActiveEnrolledPrograms ? getActiveEnrolledPrograms() : []).filter((p) =>
    Boolean(
      p &&
        p.enrolled &&
        (p.hasJoined ||
          p.enrolledByUser ||
          (p.completedWorkoutIds && p.completedWorkoutIds.length > 0) ||
          (p.progressPercent && p.progressPercent > 0))
    )
  );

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
    const isPrem = user.subscriptionStatus === "premium" || user.role === "admin" || Boolean(user.isPremium);
    const todayTargetTitle = primaryActiveProgram
      ? primaryActiveProgram.lastStoppedWorkoutName || `Day ${primaryActiveProgram.currentDay || 1}`
      : "Today's Scheduled Training";
    const todayProgramLabel = primaryActiveProgram
      ? primaryActiveProgram.programTitle
      : "My Daily Plan";
    const continueView = primaryActiveProgram?.viewName || "daily-plan";

    return (
      <div
        id="home-view-root"
        className="min-h-screen w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5 text-[#171717] dark:text-white font-sans"
      >
        <GymPageBackdrop tone="adaptive" />

        <MorningWorkoutBanner
          onNavigateToProgram={(progId) => {
            if (progId === "belly_fat_shred") setView("belly-fat-shred");
            else if (progId === "lifestyle_academy") setView("lifestyle-academy");
            else if (progId === "women_confidence_180") setView("women-confidence");
            else setView("home-workout-challenge");
          }}
        />

        {/* 1. Personalized Greeting + Profile Shortcut */}
        <section className="bg-white/95 dark:bg-white/[0.04] dark:backdrop-blur-md border border-[#E5E5E5] dark:border-white/10 rounded-3xl p-4 sm:p-6 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#E53935] block">
              {isPrem ? "Premium Athlete Workspace" : "Athlete Home"}
            </span>
            <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-[#171717] dark:text-white truncate">
              Welcome back, {athleteHandle}
            </h1>
            <p className="text-xs text-[#666666] dark:text-[#A3A3A3] truncate">
              {user.fitnessGoals || "Ready for today's focused training session."}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setView("profile")}
            aria-label="Open athlete profile"
            className="shrink-0 flex items-center gap-2.5 p-1.5 pr-3 rounded-2xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/12 hover:border-[#E53935]/60 transition cursor-pointer"
          >
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={athleteHandle}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-xl object-cover border border-[#E53935]"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-[#E53935] text-white flex items-center justify-center font-black text-sm uppercase">
                {avatarInitial}
              </div>
            )}
            <div className="hidden sm:block text-left">
              <span className="text-xs font-bold text-[#171717] dark:text-white block leading-tight">
                Profile
              </span>
              <span className="text-[10px] text-[#666666] dark:text-[#A3A3A3] block leading-tight">
                {isPrem ? "Premium" : "Free Tier"}
              </span>
            </div>
          </button>
        </section>

        {/* 2. Today's Assigned Activity + Direct Continue Workout Action */}
        <section className="bg-white/95 dark:bg-white/[0.04] dark:backdrop-blur-md border border-[#E5E5E5] dark:border-white/10 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#B58F1D] dark:text-[#D4AF37]">
                Today&apos;s Assigned Workout
              </span>
              <h2 className="text-lg sm:text-xl font-black uppercase tracking-tight text-[#171717] dark:text-white truncate">
                {todayProgramLabel}
              </h2>
              <p className="text-xs sm:text-sm text-[#666666] dark:text-[#A3A3A3] truncate">
                {todayTargetTitle}
                {primaryActiveProgram ? ` · Day ${primaryActiveProgram.currentDay || 1}` : ""}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                try {
                  window.sessionStorage.setItem("afh_focus_gif_player", "1");
                } catch {}
                setView(continueView);
              }}
              className="afh-btn-red-glow min-h-[48px] px-6 py-3 rounded-2xl text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>Continue Workout</span>
            </button>
          </div>

          {primaryActiveProgram && (
            <div className="space-y-1.5 pt-2 border-t border-[#E5E5E5] dark:border-white/10">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-[#666666] dark:text-[#A3A3A3] font-semibold">
                  Active Challenge Progress
                </span>
                <span className="font-black text-[#171717] dark:text-white tabular-nums">
                  {Math.round(primaryActiveProgram.progressPercent || 0)}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#F1F1F4] dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#E53935] rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(4, primaryActiveProgram.progressPercent || 0))}%` }}
                />
              </div>
            </div>
          )}
        </section>

        {/* 3. Small Transformation Progress Indicator (Real Data Only) */}
        <section className="grid grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => setView("progress-tracker")}
            className="p-3.5 sm:p-4 rounded-2xl bg-white/95 dark:bg-white/[0.04] dark:backdrop-blur-md border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935]/50 text-left transition cursor-pointer"
          >
            <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#A3A3A3] block">
              Completed Drills
            </span>
            <span className="text-xl sm:text-2xl font-black font-mono text-[#171717] dark:text-white tabular-nums mt-0.5 block">
              {totalLoggedWorkouts}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setView("cardio")}
            className="p-3.5 sm:p-4 rounded-2xl bg-white/95 dark:bg-white/[0.04] dark:backdrop-blur-md border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935]/50 text-left transition cursor-pointer"
          >
            <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#A3A3A3] block">
              Cardio Logs
            </span>
            <span className="text-xl sm:text-2xl font-black font-mono text-[#171717] dark:text-white tabular-nums mt-0.5 block">
              {recentCardioCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setView("progress-tracker")}
            className="p-3.5 sm:p-4 rounded-2xl bg-white/95 dark:bg-white/[0.04] dark:backdrop-blur-md border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935]/50 text-left transition cursor-pointer"
          >
            <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#A3A3A3] block">
              Current Weight
            </span>
            <span className="text-xl sm:text-2xl font-black font-mono text-[#171717] dark:text-white tabular-nums mt-0.5 block">
              {latestWeight ? `${latestWeight} kg` : "—"}
            </span>
          </button>
        </section>

        {/* 4. Focused Quick Actions */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            {
              title: "Challenges Hub",
              subtitle: "90-Day & active splits",
              icon: Trophy,
              target: "challenges"
            },
            {
              title: "Cardio Center",
              subtitle: "Run, Walk, HIIT timer",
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
          ].map((card) => {
            const IconComp = card.icon;
            return (
              <button
                key={card.target}
                type="button"
                onClick={() => setView(card.target)}
                className="p-4 rounded-2xl bg-white/95 dark:bg-white/[0.04] dark:backdrop-blur-md border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935]/60 text-left space-y-2 transition cursor-pointer"
              >
                <span className="w-9 h-9 rounded-xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/12 text-[#E53935] flex items-center justify-center">
                  <IconComp className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-xs font-black uppercase text-[#171717] dark:text-white">
                    {card.title}
                  </div>
                  <div className="text-[11px] text-[#666666] dark:text-[#A3A3A3] mt-0.5">
                    {card.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </section>

        {/* 5. Store, Printable PDFs & Daily Plan Shortcuts */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 pb-4">
          <button
            type="button"
            onClick={() => setView("daily-plan")}
            className="p-4 rounded-2xl bg-white/95 dark:bg-white/[0.04] dark:backdrop-blur-md border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935]/50 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div>
              <div className="text-xs font-black uppercase text-[#171717] dark:text-white">My Daily Plan</div>
              <div className="text-[11px] text-[#666666] dark:text-[#A3A3A3]">Today&apos;s personalized drills</div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#E53935] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setView("store")}
            className="p-4 rounded-2xl bg-white/95 dark:bg-white/[0.04] dark:backdrop-blur-md border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935]/50 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div>
              <div className="text-xs font-black uppercase text-[#171717] dark:text-white">Official Gear Store</div>
              <div className="text-[11px] text-[#666666] dark:text-[#A3A3A3]">Apparel &amp; pump covers</div>
            </div>
            <ShoppingBag className="w-4 h-4 text-[#E53935] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setView("printable-pdfs")}
            className="p-4 rounded-2xl bg-white/95 dark:bg-white/[0.04] dark:backdrop-blur-md border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935]/50 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div>
              <div className="text-xs font-black uppercase text-[#171717] dark:text-white">Printable PDFs</div>
              <div className="text-[11px] text-[#666666] dark:text-[#A3A3A3]">Training &amp; meal journals</div>
            </div>
            <FileText className="w-4 h-4 text-[#D4AF37] shrink-0" />
          </button>
        </section>
      </div>
    );
  }

  // PUBLIC WELCOME SCREEN (Logged-Out Visitors Only — Section 4.1 & Reference B)
  return (
    <div
      id="home-view-root"
      className="relative min-h-[100dvh] w-full bg-[#F7F7F7] dark:bg-[#050505] text-[#171717] dark:text-white flex flex-col justify-between overflow-x-clip font-sans"
    >
      {/* Top Full-Bleed Coaches Hero Stage with guaranteed clearance below fixed header */}
      <div
        className="relative w-full min-h-[340px] sm:min-h-[410px] flex flex-col justify-end overflow-hidden bg-gradient-to-br from-[#181820] via-[#0B0B0F] to-[#050505]"
        style={{
          paddingTop: "calc(var(--afh-header-h, 3.75rem) + env(safe-area-inset-top, 0px) + 1rem)"
        }}
      >
        <div className="absolute inset-0">
          <OptimizedImage
            src="/images/welcome-hero.jpg"
            fallbackSrc=""
            alt="AlexFitnessHub Coaches"
            width={1200}
            height={1400}
            priority={true}
            loading="eager"
            fetchPriority="high"
            showSkeleton={false}
            imgClassName="object-cover"
            imgStyle={{ objectPosition: "70% top" }}
            className="w-full h-full"
          />
        </div>

        {/* Ambient red glow accents */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(circle_at_85%_20%,rgba(229,57,53,0.28),transparent_48%)] pointer-events-none"
        />
        {/* Left dark gradient so headline stays readable over coaches' background */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#050505] via-[#050505]/75 to-transparent pointer-events-none"
        />
        {/* Bottom blend into page background */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#F7F7F7] via-[#F7F7F7]/65 dark:from-[#050505] dark:via-[#050505]/80 to-transparent pointer-events-none"
        />

        {/* Hero Headline Block (left column, guaranteed clearance below fixed header at 360px/390px/430px) */}
        <div className="relative z-10 w-full px-4 sm:px-6 pb-5 max-w-lg mx-auto">
          <div className="max-w-[74%] sm:max-w-[68%] text-left space-y-1">
            <h1 className="font-sans font-black tracking-tight leading-[1.06] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]">
              <span className="block text-[19px] sm:text-2xl text-white">
                Your Fitness
              </span>
              <span className="block text-[19px] sm:text-2xl text-white">
                Journey to a
              </span>
              <span className="block text-[32px] sm:text-[38px] leading-[0.98] mt-0.5 text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)]">
                Healthier,
              </span>
              <span className="block text-[21px] sm:text-2xl text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
                Stronger You
              </span>
              <span className="inline-block text-[28px] sm:text-[32px] italic font-black text-[#E53935] mt-0.5 drop-shadow-[0_2px_12px_rgba(0,0,0,0.7)]">
                Starts Here!
              </span>
            </h1>
            <div className="w-36 h-[3px] rounded-full bg-gradient-to-r from-[#E53935] to-transparent" />
          </div>
        </div>
      </div>

      {/* Middle & Bottom Section: Tagline, 2 Showcase Cards, Explore Education Link & GET STARTED Pill */}
      <div
        className="relative z-10 flex-1 w-full max-w-lg mx-auto px-4 sm:px-6 pt-2 pb-6 flex flex-col justify-between gap-4"
        style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom, 0px))" }}
      >
        {/* Tagline */}
        <div className="flex items-center justify-center gap-2 text-xs sm:text-sm font-bold tracking-wide text-[#171717] dark:text-white">
          <span>Train</span>
          <span className="w-1.5 h-1.5 rounded-full bg-[#E53935]" aria-hidden="true" />
          <span>Transform</span>
          <span className="w-1.5 h-1.5 rounded-full bg-[#E53935]" aria-hidden="true" />
          <span>Thrive</span>
        </div>

        {/* ONLY Two Large Tappable Cards in Reference (B) Program Card Style */}
        <div className="grid grid-cols-1 gap-3.5">
          {/* Card 1: ALEXFITNESSHUB Store */}
          <button
            type="button"
            onClick={() => setView("store")}
            className="group relative w-full min-h-[144px] sm:min-h-[156px] h-auto rounded-2xl overflow-hidden bg-white dark:bg-[#101014] border border-[#E5E5E5] dark:border-white/12 hover:border-[#E53935]/70 shadow-xl text-left transition-all cursor-pointer afh-card-select-none"
          >
            {/* Right Half Image with Gradient Blending Left */}
            <div className="absolute inset-y-0 right-0 w-[56%] overflow-hidden">
              <OptimizedImage
                src="/images/cards/store.jpg"
                fallbackSrc=""
                alt="ALEXFITNESSHUB Store"
                width={800}
                height={500}
                priority={true}
                loading="eager"
                fetchPriority="high"
                showSkeleton={false}
                imgClassName="object-cover"
                className="w-full h-full"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-white via-white/75 dark:from-[#101014] dark:via-[#101014]/70 to-transparent pointer-events-none"
              />
            </div>

            {/* Subtle Crimson Edge Glow */}
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-[#E53935]/70 via-[#E53935]/30 to-transparent pointer-events-none"
            />

            <div className="relative z-10 h-full p-4 sm:p-5 flex flex-col justify-between gap-2 max-w-[70%] sm:max-w-[66%]">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-mono font-black uppercase tracking-wider text-[#E53935]">
                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                <span>OFFICIAL GEAR</span>
              </div>
              <div>
                <h2 className="text-base sm:text-xl font-black uppercase tracking-tight leading-tight text-[#171717] dark:text-white whitespace-normal break-words">
                  ALEXFITNESSHUB Store
                </h2>
                <p className="text-xs text-[#666666] dark:text-[#A3A3A3] mt-1 leading-snug">
                  Apparel, pump covers &amp; squat-proof essentials.
                </p>
              </div>
            </div>
          </button>

          {/* Card 2: ALEXFITNESSHUB Printable PDF Journal */}
          <button
            type="button"
            onClick={() => setView("printable-pdfs")}
            className="group relative w-full min-h-[144px] sm:min-h-[156px] h-auto rounded-2xl overflow-hidden bg-white dark:bg-[#101014] border border-[#E5E5E5] dark:border-white/12 hover:border-[#E53935]/70 shadow-xl text-left transition-all cursor-pointer afh-card-select-none"
          >
            {/* Right Half Image with Gradient Blending Left */}
            <div className="absolute inset-y-0 right-0 w-[56%] overflow-hidden">
              <OptimizedImage
                src="/images/cards/printable-journal.jpg"
                fallbackSrc=""
                alt="ALEXFITNESSHUB Printable PDF Journal"
                width={800}
                height={500}
                priority={true}
                loading="eager"
                fetchPriority="high"
                showSkeleton={false}
                imgClassName="object-cover"
                className="w-full h-full"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-white via-white/75 dark:from-[#101014] dark:via-[#101014]/70 to-transparent pointer-events-none"
              />
            </div>

            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-[#D4AF37]/70 via-[#E53935]/30 to-transparent pointer-events-none"
            />

            <div className="relative z-10 h-full p-4 sm:p-5 flex flex-col justify-between gap-2 max-w-[70%] sm:max-w-[66%]">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-mono font-black uppercase tracking-wider text-[#9A7B1C] dark:text-[#D4AF37]">
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>PRINTABLE STATIONERY</span>
              </div>
              <div>
                <h2 className="text-base sm:text-xl font-black uppercase tracking-tight leading-tight text-[#171717] dark:text-white whitespace-normal break-words">
                  ALEXFITNESSHUB Printable PDF Journal
                </h2>
                <p className="text-xs text-[#666666] dark:text-[#A3A3A3] mt-1 leading-snug">
                  Printable workout trackers &amp; meal planners.
                </p>
              </div>
            </div>
          </button>
        </div>

        {/* Small Explore Education Text Link + Large Red GET STARTED Pill CTA */}
        <div className="space-y-3 pt-1 text-center">
          <div>
            <button
              type="button"
              onClick={() => setView("education")}
              className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#666666] dark:text-[#A3A3A3] hover:text-[#E53935] dark:hover:text-white underline underline-offset-4 transition-colors cursor-pointer py-1 px-2"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#E53935]" />
              <span>Explore Education</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setView("login")}
            className="w-full min-h-[56px] py-3.5 px-6 rounded-full afh-btn-red-glow flex items-center justify-center gap-3 text-lg sm:text-xl font-black italic uppercase tracking-wider text-white cursor-pointer"
          >
            <span>GET STARTED</span>
            <span className="w-8 h-8 rounded-full bg-white text-[#E53935] flex items-center justify-center shadow-sm">
              <ArrowRight className="w-4 h-4 stroke-[3]" />
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
