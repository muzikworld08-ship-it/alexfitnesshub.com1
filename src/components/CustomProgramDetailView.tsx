import React, { useMemo, useState } from "react";
import { ArrowLeft, CheckCircle2, Dumbbell, Lock, Play, Sparkles, AlertCircle, RefreshCw } from "lucide-react";
import { useApp } from "../context/AppContext";
import { useProgramCatalog } from "../hooks/useProgramCatalog";
import { ProgramHeroBanner } from "./ProgramHeroBanner";
import { ProgramHeroSkeleton } from "./SkeletonLoader";
import { UnifiedExerciseMedia } from "./UnifiedExerciseMedia";
import { useWorkoutTimer } from "../context/WorkoutTimerContext";
import { SequentialWorkoutPlayer } from "./SequentialWorkoutPlayer";
import type { SequentialWorkoutExercise } from "../utils/sequentialWorkoutPlayer";
import { hasPaidAccess, isFreeProgramId, redirectToUpgradePricing } from "../utils/accessControl";
import { getScheduleOverrides, subscribeScheduleOverrides } from "../utils/scheduleOverridesStore";
import { triggerAppBack } from "../utils/backNavigation";
import ProgramCooldownWaitingScreen from "./ProgramCooldownWaitingScreen";
import { getProgramWaitState, recordDailyWorkoutCompletionAsync } from "../utils/programWaitManager";
import { getUserTimeZone, msUntilNextMidnight } from "../utils/timezone";
import { FREE_FOUNDATION_TRACK_WORKOUTS, type FreeWorkoutTrackKey } from "../constants/programCatalog";

const SELECTED_CUSTOM_PROGRAM_KEY = "afh_selected_custom_program_id";

export function CustomProgramDetailView({
  setView: propSetView,
  forcedProgramId,
}: { setView?: (v: string) => void; forcedProgramId?: string } = {}) {
  const {
    user,
    setView: ctxSetView,
    programProgress,
    enrollProgram,
    markProgramWorkoutComplete,
  } = useApp();
  const setView = propSetView || ctxSetView;

  const { programs, loading, error, retry } = useProgramCatalog(false);
  const { startGuidedWorkout } = useWorkoutTimer();
  const [enrolling, setEnrolling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [completingDayId, setCompletingDayId] = useState<string | null>(null);
  const [activeWorkoutSessionId, setActiveWorkoutSessionId] = useState<string | null>(null);
  const [scheduleOverrides, setScheduleOverrides] = useState<Record<string, any>>(() =>
    getScheduleOverrides()
  );

  React.useEffect(() => {
    return subscribeScheduleOverrides((updated) => {
      if (updated && typeof updated === "object") {
        setScheduleOverrides(updated);
      }
    });
  }, []);

  const selectedProgramId = useMemo(() => {
    if (forcedProgramId && forcedProgramId.trim()) return forcedProgramId.trim();
    try {
      const fromUrl = new URLSearchParams(window.location.search).get("id");
      if (fromUrl && fromUrl.trim()) return fromUrl.trim();
      return (
        window.sessionStorage.getItem(SELECTED_CUSTOM_PROGRAM_KEY) ||
        window.localStorage.getItem(SELECTED_CUSTOM_PROGRAM_KEY) ||
        ""
      );
    } catch {
      return "";
    }
  }, [forcedProgramId]);

  const entry = useMemo(() => {
    if (!selectedProgramId) {
      return programs.find((p) => !p.isCoreFlagship) || programs[0] || null;
    }
    return (
      programs.find((p) => p.id === selectedProgramId || p.programId === selectedProgramId) ||
      null
    );
  }, [programs, selectedProgramId]);

  const progress = entry
    ? programProgress?.[entry.progressKey] || programProgress?.[entry.id]
    : undefined;

  const isPaidMember = hasPaidAccess(user);
  const isFreeEntry = Boolean(entry && isFreeProgramId(entry.id));
  const isLocked = Boolean(entry && !isFreeEntry && entry.isPremium && !isPaidMember);
  const completedIds = progress?.completedWorkoutIds || [];
  const programKey = entry?.progressKey || entry?.id || "";
  const activeTimeZone = getUserTimeZone(user?.timeZone);
  const [unlockTick, setUnlockTick] = useState(0);

  React.useEffect(() => {
    const refresh = () => setUnlockTick((t) => t + 1);
    const ms = msUntilNextMidnight(Date.now(), activeTimeZone);
    const timer = window.setTimeout(refresh, Math.max(1000, ms + 100));
    const onVis = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", refresh);
    };
  }, [activeTimeZone, unlockTick]);

  const waitState = useMemo(() => {
    if (!programKey) return null;
    void unlockTick;
    return getProgramWaitState(programKey, activeTimeZone);
  }, [programKey, activeTimeZone, unlockTick]);

  const userGenderTrack: "men" | "women" = useMemo(() => {
    const g = String((user as any)?.gender || "").toLowerCase().trim();
    return g === "female" || g === "woman" || g === "f" ? "women" : "men";
  }, [user]);

  const userDefaultEnv: "home" | "gym" = useMemo(() => {
    const loc = String((user as any)?.trainingLocation || (user as any)?.workoutLocation || "").toLowerCase().trim();
    return loc.includes("gym") ? "gym" : "home";
  }, [user]);

  const [freeEnvOverride, setFreeEnvOverride] = useState<"home" | "gym" | null>(null);
  const activeFreeEnv: "home" | "gym" = freeEnvOverride || userDefaultEnv;
  const freeTrackKey: FreeWorkoutTrackKey = `${userGenderTrack}_${activeFreeEnv}` as FreeWorkoutTrackKey;

  const workoutItems = useMemo(() => {
    if (!entry) return [];
    const isFreeFoundation = entry.id === "free_foundation_workout" || entry.programId === "free_foundation_workout";
    const overrideEntry = isFreeFoundation
      ? scheduleOverrides?.[`free_foundation_workout_${userGenderTrack}_${activeFreeEnv}`] ||
        scheduleOverrides?.[`free_foundation_workout_${userGenderTrack}`] ||
        scheduleOverrides?.[entry.id] ||
        scheduleOverrides?.[entry.programId]
      : scheduleOverrides?.[`${entry.id}_${userGenderTrack}`] ||
        scheduleOverrides?.[entry.id] ||
        scheduleOverrides?.[entry.programId];

    if (overrideEntry && typeof overrideEntry === "object") {
      const overrideKeys = Object.keys(overrideEntry)
        .filter((k) => overrideEntry[k] && Array.isArray(overrideEntry[k].exercises) && overrideEntry[k].exercises.length > 0)
        .sort((a, b) => Number(a.replace(/\D/g, "") || 0) - Number(b.replace(/\D/g, "") || 0));
      if (overrideKeys.length > 0) {
        return overrideKeys.map((k, idx) => {
          const item = overrideEntry[k];
          const dayNum = Number(item.dayNumber || k.replace(/\D/g, "") || idx + 1);
          return {
            id: String(item.id || `${entry.id}_${userGenderTrack}_${activeFreeEnv}_day_${dayNum}`),
            dayNumber: dayNum,
            title: String(item.dayTitle || item.title || `Day ${dayNum} Training Session`),
            focus: String(item.focus || entry.category || "Full Body"),
            duration: String(item.estimatedMinutes ? `${item.estimatedMinutes} min` : item.duration || "30 min"),
            exercises: Array.isArray(item.exercises) ? item.exercises : [],
            notes: String(item.notes || ""),
            cardio: item.cardio || null,
          };
        });
      }
    }

    if (isFreeFoundation) {
      const trackSessions = FREE_FOUNDATION_TRACK_WORKOUTS[freeTrackKey] || FREE_FOUNDATION_TRACK_WORKOUTS.men_home;
      return trackSessions.map((w: any, idx: number) => ({
        id: String(w.id || `free_${freeTrackKey}_day_${idx + 1}`),
        dayNumber: Number(w.dayNumber || idx + 1),
        title: String(w.title || `Day ${idx + 1} Session`),
        focus: String(w.focus || "Foundation"),
        duration: String(w.duration || "25 min"),
        exercises: Array.isArray(w.exercises) ? w.exercises : [],
        notes: String(w.notes || ""),
        cardio: w.cardio || null,
      }));
    }

    if (Array.isArray(entry.customWorkouts) && entry.customWorkouts.length > 0) {
      return entry.customWorkouts.map((w: any, idx: number) => ({
        id: String(w.id || `${entry.id}_day_${idx + 1}`),
        dayNumber: Number(w.dayNumber || idx + 1),
        title: String(w.title || w.name || `Day ${idx + 1} Training Session`),
        focus: String(w.focus || w.category || entry.category || "Full Body"),
        duration: String(w.duration || "35 min"),
        exercises: Array.isArray(w.exercises) ? w.exercises : [],
        notes: String(w.notes || w.description || ""),
        cardio: w.cardio || null,
      }));
    }
    // Strict Empty Initial Policy: never synthesize dummy sessions when admin has not assigned workouts
    return [];
  }, [entry, scheduleOverrides, userGenderTrack, activeFreeEnv, freeTrackKey]);

  const handleBackNavigation = () => {
    if (isFreeEntry && !isPaidMember) {
      triggerAppBack();
      return;
    }
    setView("challenges");
  };

  const handlePrimaryCta = async () => {
    if (!entry) return;
    setActionError(null);

    if (!user) {
      setView("login");
      return;
    }
    if (isLocked) {
      redirectToUpgradePricing(entry.title, setView);
      return;
    }

    if (!progress?.enrolled) {
      setEnrolling(true);
      try {
        await enrollProgram(entry.progressKey || entry.id, {
          programId: entry.progressKey || entry.id,
          programTitle: entry.title,
          category: entry.category,
          imageUrl: entry.thumbnailUrl || entry.heroImageUrl,
          viewName: "custom-program",
          totalWorkouts: Math.max(workoutItems.length, entry.totalDays || 10),
          currentDay: 1,
        });
      } catch (err: any) {
        setActionError(err?.message || "Could not enroll in this program right now. Please try again.");
      } finally {
        setEnrolling(false);
      }
      return;
    }

    const nextSession =
      workoutItems.find((s) => !completedIds.includes(s.id) && s.exercises.length > 0) ||
      workoutItems.find((s) => s.exercises.length > 0);
    if (nextSession) {
      setActiveWorkoutSessionId(nextSession.id);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    const listEl = document.getElementById("custom-program-schedule");
    if (listEl) {
      listEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleToggleDayComplete = async (workoutId: string, dayNumber: number, title: string) => {
    if (!entry) return;
    if (!user) {
      setView("login");
      return;
    }
    if (isLocked) {
      setView("pricing");
      return;
    }

    setCompletingDayId(workoutId);
    setActionError(null);
    try {
      await markProgramWorkoutComplete(
        entry.progressKey || entry.id,
        workoutId,
        title,
        Math.min(entry.totalDays || 30, dayNumber + 1),
        Math.ceil(dayNumber / 7)
      );
      await recordDailyWorkoutCompletionAsync({
        programId: entry.progressKey || entry.id,
        completedDay: dayNumber,
        userEmail: user.email,
        timeZone: activeTimeZone
      });
      setUnlockTick((t) => t + 1);
    } catch (err: any) {
      setActionError(err?.message || "Unable to save completion to your profile. Please retry.");
    } finally {
      setCompletingDayId(null);
    }
  };

  if (loading && !entry) {
    return (
      <div className="min-h-screen bg-[var(--background)] dark:bg-[#0A0A0A] text-[var(--text)] dark:text-white px-3 sm:px-6 lg:px-8 py-6 max-w-5xl mx-auto">
        <ProgramHeroSkeleton />
      </div>
    );
  }

  if (error && !entry) {
    return (
      <div className="min-h-screen bg-[var(--background)] dark:bg-[#0A0A0A] text-[var(--text)] dark:text-white px-4 py-10 max-w-3xl mx-auto">
        <div className="rounded-3xl border border-red-500/30 bg-[var(--surface)] dark:bg-[#141414] p-6 sm:p-8 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-[#E10600] mx-auto" />
          <h2 className="text-xl font-black uppercase text-[var(--text)] dark:text-white">
            Could Not Load Program
          </h2>
          <p className="text-sm text-[var(--text-muted)] dark:text-neutral-400">{error}</p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={retry}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Retry
            </button>
            <button
              type="button"
              onClick={() => setView("challenges")}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#222222] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Challenges
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!entry) {
    return (
      <div className="min-h-screen bg-[var(--background)] dark:bg-[#0A0A0A] text-[var(--text)] dark:text-white px-4 py-12 max-w-3xl mx-auto">
        <div className="rounded-3xl border border-[var(--border)] dark:border-[#242424] bg-[var(--surface)] dark:bg-[#141414] p-8 text-center space-y-4">
          <Sparkles className="w-10 h-10 text-[#E10600] mx-auto" />
          <h2 className="text-xl font-black uppercase text-[var(--text)] dark:text-white">
            Program Not Found
          </h2>
          <p className="text-sm text-[var(--text-muted)] dark:text-neutral-400">
            This challenge may have been unpublished or moved. Browse all active challenges below.
          </p>
          <button
            type="button"
            onClick={() => setView("challenges")}
            className="min-h-[44px] px-5 py-3 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Challenges
          </button>
        </div>
      </div>
    );
  }

  const activeSession = activeWorkoutSessionId
    ? workoutItems.find((w) => w.id === activeWorkoutSessionId) || null
    : null;

  if (activeSession && activeSession.exercises.length > 0) {
    const playerExercises: SequentialWorkoutExercise[] = activeSession.exercises.map((ex: any, idx: number) => ({
      id: String(ex.id || `${activeSession.id}_ex_${idx}`),
      name: String(ex.name || ex.exerciseName || `Exercise ${idx + 1}`),
      mediaUrl: ex.gifUrl || ex.mediaUrl || "",
      muscleGroups: Array.isArray(ex.muscleGroups)
        ? ex.muscleGroups
        : Array.isArray(ex.muscleGroup)
        ? ex.muscleGroup
        : ex.targetMuscle
        ? [String(ex.targetMuscle)]
        : undefined,
      sets: ex.sets ? (typeof ex.sets === "number" ? `${ex.sets} Sets` : ex.sets) : "3 Sets",
      reps: ex.reps || "12 reps",
      rest: ex.restTime || ex.rest || (ex.restSeconds ? `${ex.restSeconds}s` : "60s"),
      instructions: ex.instructions,
      formInstructions: ex.formInstructions,
      equipment: ex.equipment,
      difficulty: entry.difficulty,
      tip: ex.tip || ex.coachingCue,
    }));

    return (
      <div className="min-h-screen bg-[var(--background)] dark:bg-[#0A0A0A] text-[var(--text)] dark:text-white px-2 sm:px-6 lg:px-8 py-4 sm:py-6 max-w-6xl mx-auto">
        <SequentialWorkoutPlayer
          workoutKey={`custom-${entry.id}-${activeSession.id}`}
          programId={entry.progressKey || entry.id}
          workoutTitle={activeSession.title}
          subtitle={`Day ${activeSession.dayNumber} · ${activeSession.focus}`}
          dayNumber={activeSession.dayNumber}
          onBackToChallenge={() => setActiveWorkoutSessionId(null)}
          backToChallengeLabel="Back to Program"
          phaseLabel={entry.category}
          dayLabel={`Day ${activeSession.dayNumber} of ${workoutItems.length}`}
          workoutFocus={activeSession.focus}
          workoutDescription={activeSession.notes}
          estimatedDuration={activeSession.duration}
          exercises={playerExercises}
          cardioAssignment={activeSession.cardio}
          isWorkoutCompleted={completedIds.includes(activeSession.id)}
          completeWorkoutLabel={`Finish Day ${activeSession.dayNumber}`}
          onCompleteWorkout={async () => {
            await handleToggleDayComplete(activeSession.id, activeSession.dayNumber, activeSession.title);
            setActiveWorkoutSessionId(null);
          }}
          onReturnToSummary={() => {
            setActiveWorkoutSessionId(null);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--background)] dark:bg-[#0A0A0A] text-[var(--text)] dark:text-white px-2 sm:px-6 lg:px-8 py-4 sm:py-8 max-w-5xl mx-auto space-y-5 sm:space-y-6">
      <ProgramHeroBanner
        title={entry.title}
        shortDescription={entry.shortDescription || entry.description}
        heroImageUrl={entry.heroImageUrl || entry.thumbnailUrl}
        fallbackImageUrl={entry.thumbnailUrl || ""}
        duration={entry.duration}
        difficulty={entry.difficulty}
        isPremium={!isFreeEntry && entry.isPremium}
        enrolled={Boolean(progress?.enrolled)}
        currentDay={progress?.currentDay || 1}
        progressPercent={progress?.progressPercent || 0}
        onBackToChallenges={handleBackNavigation}
        onPrimaryCta={handlePrimaryCta}
        primaryCtaLabel={progress?.enrolled && workoutItems.some((s) => s.exercises.length > 0) ? "Start Workout" : undefined}
        ctaLoading={enrolling}
        ctaError={actionError}
      />

      {/* Overview Card */}
      <section className="rounded-2xl border border-[var(--border)] dark:border-[#242424] bg-[var(--surface)] dark:bg-[#141414] p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text)] dark:text-white">
            Program Overview
          </h2>
          <span className="text-xs font-semibold text-[var(--text-muted)] dark:text-neutral-400">
            {entry.category}
          </span>
        </div>
        <p className="text-sm text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">
          {entry.description}
        </p>

        {isLocked && (
          <div className="mt-3 rounded-xl border border-[#D4AF37]/35 bg-[#D4AF37]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
              <p className="text-xs text-[#222222] dark:text-neutral-200 font-medium">
                {user
                  ? "This is a Premium challenge. Upgrade your membership to unlock all daily workouts."
                  : "Sign in or upgrade to Premium to unlock and track this challenge."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setView(user ? "pricing" : "login")}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider shrink-0"
            >
              {user ? "Unlock Premium" : "Sign In"}
            </button>
          </div>
        )}
      </section>

      {/* Isolated Program Schedule */}
      <section id="custom-program-schedule" className="space-y-3">
        {(entry.id === "free_foundation_workout" || entry.programId === "free_foundation_workout") && (
          <div className="rounded-2xl border border-[var(--border)] dark:border-[#242424] bg-[var(--surface)] dark:bg-[#141414] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-[var(--fg)] dark:text-white">
                {userGenderTrack === "women" ? "Women's" : "Men's"} Free Workout Track
              </span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300">
                {userGenderTrack === "women" ? "Women" : "Men"} • {activeFreeEnv === "home" ? "Home" : "Gym"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setFreeEnvOverride("home")}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider border transition cursor-pointer ${
                  activeFreeEnv === "home"
                    ? "bg-[#E10600] text-white border-[#E10600] shadow-md shadow-[#E10600]/25"
                    : "bg-[var(--surface-2)] dark:bg-[#1B1B1F] text-[var(--fg-muted)] dark:text-neutral-300 border-[var(--line)] dark:border-white/10"
                }`}
              >
                Home Workout
              </button>
              <button
                type="button"
                onClick={() => setFreeEnvOverride("gym")}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider border transition cursor-pointer ${
                  activeFreeEnv === "gym"
                    ? "bg-[#E10600] text-white border-[#E10600] shadow-md shadow-[#E10600]/25"
                    : "bg-[var(--surface-2)] dark:bg-[#1B1B1F] text-[var(--fg-muted)] dark:text-neutral-300 border-[var(--line)] dark:border-white/10"
                }`}
              >
                Gym Workout
              </button>
            </div>
          </div>
        )}
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white flex items-center gap-2">
            <Dumbbell className="w-4 h-4 text-[#E10600]" />
            <span>Training Schedule ({workoutItems.length} Sessions)</span>
          </h2>
          <span className="text-xs font-semibold text-[#555555] dark:text-neutral-400">
            {completedIds.length} Completed
          </span>
        </div>

        <div className="space-y-2.5">
          {workoutItems.length === 0 ? (
            <div className="rounded-2xl border border-[#E5E5E5] dark:border-[#2A2A2A] bg-white dark:bg-[#191919] p-6 sm:p-8 text-center space-y-2">
              <Dumbbell className="w-8 h-8 text-[#E10600] mx-auto" />
              <h3 className="text-sm font-black uppercase tracking-wider text-[#171717] dark:text-white">
                No Workouts Published Yet
              </h3>
              <p className="text-xs text-[#666666] dark:text-[#BDBDBD] max-w-md mx-auto">
                Your coach has not added daily sessions or exercise drills to this challenge slot yet.
              </p>
            </div>
          ) : (() => {
            const firstUncompleted = workoutItems.find((w) => !completedIds.includes(w.id));
            const activeDayNumber = firstUncompleted ? firstUncompleted.dayNumber : Number.MAX_SAFE_INTEGER;
            const isCoolingDown = Boolean(waitState?.isWaiting && waitState.completedDay > 0);
            return (
              <>
                {isCoolingDown && waitState && (
                  <ProgramCooldownWaitingScreen
                    programId={programKey}
                    programName={entry.title}
                    completedDay={waitState.completedDay}
                    nextUnlockAt={waitState.nextUnlockAt}
                    onUnlocked={() => setUnlockTick((t) => t + 1)}
                  />
                )}
                {workoutItems.map((session) => {
                  const isDone = completedIds.includes(session.id);
                  const isFutureLocked =
                    session.dayNumber > activeDayNumber ||
                    (isCoolingDown && session.dayNumber >= activeDayNumber && !isDone);
                  const isSaving = completingDayId === session.id;

                  if (isFutureLocked) {
                    return (
                      <div
                        key={session.id}
                        aria-disabled="true"
                        className="rounded-2xl border border-[var(--border)] dark:border-white/10 bg-[var(--surface-2)] dark:bg-[#111116]/70 px-4 py-3.5 flex items-center justify-between gap-3 opacity-75 select-none"
                      >
                        <div className="flex items-center gap-2.5 text-sm font-bold text-[var(--text-muted)] dark:text-[#A3A3A3]">
                          <Lock className="w-4 h-4 shrink-0" />
                          <span>Day {session.dayNumber}</span>
                        </div>
                        <span className="text-[11px] font-semibold text-[#737373]">Locked</span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={session.id}
                      className="rounded-2xl border border-black/10 dark:border-[#242424] bg-white dark:bg-[#141414] p-4 flex flex-col gap-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[#E10600]">
                            Day {session.dayNumber} · {session.focus} · {session.duration}
                          </div>
                          <h3 className="text-sm sm:text-base font-bold text-[#171717] dark:text-white">
                            {session.title}
                          </h3>
                          {session.notes && (
                            <p className="text-xs text-[#555555] dark:text-neutral-400 line-clamp-2">
                              {session.notes}
                            </p>
                          )}
                          {session.cardio?.enabled === true && (
                            <p className="text-[11px] font-bold text-[#E10600]">
                              Cardio assigned: {session.cardio.sport.toUpperCase()} · {session.cardio.targetMinutes} min
                              {session.cardio.targetDistanceKm ? ` · ${session.cardio.targetDistanceKm} km` : ""}
                            </p>
                          )}
                        </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!isLocked && Array.isArray(session.exercises) && session.exercises.length > 0 && (
                        <>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveWorkoutSessionId(session.id);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          <span>Start Workout</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            startGuidedWorkout({
                              title: session.title,
                              category: entry.category || "home_workout",
                              programId: entry.id,
                              dayNumber: session.dayNumber,
                              exercises: session.exercises.map((ex: any, idx: number) => ({
                                id: ex.id || `${session.id}_ex_${idx}`,
                                name: String(ex.name || ex.exerciseName || `Exercise ${idx + 1}`),
                                sets: Number(ex.sets) || 3,
                                reps: ex.reps,
                                restSeconds:
                                  typeof ex.restSeconds === "number" ? ex.restSeconds : undefined,
                                restTime: ex.restTime || ex.rest,
                                gifUrl: ex.gifUrl || ex.mediaUrl,
                                mediaUrl: ex.mediaUrl || ex.gifUrl,
                              })),
                            })
                          }
                          className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#151515] dark:bg-[#222222] border border-[#E10600]/50 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 text-[#E10600] fill-current" />
                          <span>Timer</span>
                        </button>
                        </>
                      )}

                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleToggleDayComplete(session.id, session.dayNumber, session.title)}
                        className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                          isDone
                            ? "bg-emerald-600/15 text-emerald-500 border border-emerald-500/35"
                            : isLocked
                            ? "bg-neutral-200 dark:bg-[#222222] text-[#333333] dark:text-neutral-300"
                            : "bg-[#E10600] hover:bg-[#c50500] text-white"
                        }`}
                      >
                        {isDone ? (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Completed</span>
                          </>
                        ) : isLocked ? (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            <span>Unlock</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>{isSaving ? "Saving..." : "Mark Complete"}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {Array.isArray(session.exercises) && session.exercises.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-black/5 dark:border-white/5">
                      {session.exercises.map((ex: any, exIdx: number) => (
                        <div
                          key={`${session.id}_ex_${exIdx}`}
                          className="flex items-center gap-3 p-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1C]"
                        >
                          <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 bg-black/20">
                            <UnifiedExerciseMedia
                              exerciseName={String(ex.name || ex.exerciseName || "Exercise")}
                              mediaUrl={ex.gifUrl || ex.mediaUrl}
                              fitContainer
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#171717] dark:text-white truncate">
                              {ex.name || ex.exerciseName || "Exercise"}
                            </p>
                            <p className="text-[11px] text-[#555555] dark:text-neutral-400">
                              {ex.sets ? `${ex.sets} sets` : "3 sets"} · {ex.reps || "12 reps"}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                    </div>
                  );
                })}
              </>
            );
          })()}
        </div>
      </section>
    </div>
  );
}

export default CustomProgramDetailView;
