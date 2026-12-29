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
import ProgramTodayStage from "./ProgramTodayStage";
import {
  PROGRAM_UNLOCKED_EVENT,
  getProgramWaitState,
  recordDailyWorkoutCompletionAsync
} from "../utils/programWaitManager";
import { getUserTimeZone, msUntilNextMidnight } from "../utils/timezone";
import { filterExercisesForInjuries } from "../utils/injuryFilter";
import { formatProgramStartDate, getProgramDayDateInfo, calculateCurrentChallengeDay } from "../utils/programDates";
import {
  ProgramChecklistPanel,
  ProgramStatsPanel,
  ProgramTabBar,
  ProgramTabPanel,
  type ProgramTabId
} from "./ProgramPageTabs";
import { FREE_FOUNDATION_TRACK_WORKOUTS, getProgramFallbackArtwork, normalizeProgramCatalogKey, type FreeWorkoutTrackKey } from "../constants/programCatalog";
import { resolvePrimaryActiveProgram } from "../utils/trainingRecommendationEngine";
import SwitchActiveProgramModal from "./SwitchActiveProgramModal";
import AiPersonalizedChallengeView from "./challenges/AiPersonalizedChallengeView";
import { completeChallengeDayOnServer } from "../services/aiChallengeService";
import type { WorkoutDifficultyRating } from "../utils/challengeScheduleLock";

const SELECTED_CUSTOM_PROGRAM_KEY = "afh_selected_custom_program_id";

export function CustomProgramDetailView({
  setView: propSetView,
  forcedProgramId,
}: { setView?: (v: string) => void; forcedProgramId?: string } = {}) {
  const {
    user,
    setView: ctxSetView,
    programProgress,
    activeProgramId,
    setActiveTrainingProgram,
    markProgramWorkoutComplete,
  } = useApp();
  const setView = propSetView || ctxSetView;

  const { programs, loading, error, retry } = useProgramCatalog(false);
  const { startGuidedWorkout } = useWorkoutTimer();
  const [enrolling, setEnrolling] = useState(false);
  const [showSwitchModal, setShowSwitchModal] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [completingDayId, setCompletingDayId] = useState<string | null>(null);
  const [activeWorkoutSessionId, setActiveWorkoutSessionId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ProgramTabId>("overview");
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
  const [optimisticCompletedIds, setOptimisticCompletedIds] = useState<string[]>([]);
  const completedIds = useMemo(() => {
    return Array.from(new Set([...(progress?.completedWorkoutIds || []), ...optimisticCompletedIds]));
  }, [progress?.completedWorkoutIds, optimisticCompletedIds]);
  const programKey = entry?.progressKey || entry?.id || "";
  const activeTimeZone = getUserTimeZone(user?.timeZone);
  const [unlockTick, setUnlockTick] = useState(0);

  const waitState = useMemo(() => {
    if (!programKey) return null;
    void unlockTick;
    return getProgramWaitState(programKey, activeTimeZone);
  }, [programKey, activeTimeZone, unlockTick]);

  const isCoolingDownWait = Boolean(waitState?.isWaiting && waitState.completedDay > 0);

  React.useEffect(() => {
    const refresh = () => setUnlockTick((t) => t + 1);
    const ms = msUntilNextMidnight(Date.now(), activeTimeZone);
    const timer = window.setTimeout(refresh, Math.max(250, ms + 100));
    const interval = isCoolingDownWait ? window.setInterval(refresh, 1000) : null;
    const onVis = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const onUnlockedEvent = () => refresh();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", refresh);
    window.addEventListener(PROGRAM_UNLOCKED_EVENT, onUnlockedEvent);
    return () => {
      window.clearTimeout(timer);
      if (interval !== null) window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(PROGRAM_UNLOCKED_EVENT, onUnlockedEvent);
    };
  }, [activeTimeZone, isCoolingDownWait]);

  const userGenderTrack: "men" | "women" = useMemo(() => {
    const track = String((user as any)?.workoutTrack || "").toLowerCase().trim();
    if (track === "female" || track === "women") return "women";
    if (track === "male" || track === "men") return "men";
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
    const userInjuries = (user as any)?.injuries;
    const isFreeFoundation = entry.id === "free_foundation_workout" || entry.programId === "free_foundation_workout";
    const overrideEntry = isFreeFoundation
      ? scheduleOverrides?.[`free_foundation_workout_${userGenderTrack}_${activeFreeEnv}`]
      : scheduleOverrides?.[`${entry.id}_${userGenderTrack}_${activeFreeEnv}`] ||
        scheduleOverrides?.[`${entry.id}_${userGenderTrack}`] ||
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
          const rawExercises = Array.isArray(item.exercises) ? item.exercises : [];
          return {
            id: String(item.id || `${entry.id}_${userGenderTrack}_${activeFreeEnv}_day_${dayNum}`),
            dayNumber: dayNum,
            title: String(item.dayTitle || item.title || `Day ${dayNum} Training Session`),
            focus: String(item.focus || entry.category || "Full Body"),
            duration: String(item.estimatedMinutes ? `${item.estimatedMinutes} min` : item.duration || "30 min"),
            exercises: filterExercisesForInjuries(rawExercises, userInjuries),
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
        exercises: filterExercisesForInjuries(Array.isArray(w.exercises) ? w.exercises : [], userInjuries),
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
        exercises: filterExercisesForInjuries(Array.isArray(w.exercises) ? w.exercises : [], userInjuries),
        notes: String(w.notes || w.description || ""),
        cardio: w.cardio || null,
      }));
    }
    // Strict Empty Initial Policy: never synthesize dummy sessions when admin has not assigned workouts
    return [];
  }, [entry, scheduleOverrides, userGenderTrack, activeFreeEnv, freeTrackKey, user]);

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

    const activePrimary = resolvePrimaryActiveProgram(programProgress, activeProgramId);
    const targetId = entry.progressKey || entry.id;
    const isDifferentActive = Boolean(
      activePrimary &&
        activePrimary.programId !== targetId &&
        normalizeProgramCatalogKey(activePrimary.programId) !== normalizeProgramCatalogKey(targetId)
    );

    if (!progress?.enrolled) {
      if (isDifferentActive) {
        setShowSwitchModal(true);
        return;
      }
      setEnrolling(true);
      try {
        await setActiveTrainingProgram(targetId, {
          programId: targetId,
          programTitle: entry.title,
          category: entry.category,
          imageUrl: entry.thumbnailUrl || entry.heroImageUrl,
          viewName: isFreeEntry ? "free-workout" : "custom-program",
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

    const isCoolingDownNow = Boolean(waitState?.isWaiting && waitState.completedDay > 0);
    if (isCoolingDownNow) {
      setActiveTab("schedule");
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

    setActiveTab("schedule");
  };

  const handleToggleDayComplete = async (
    workoutId: string,
    dayNumber: number,
    title: string,
    completionMeta?: {
      difficultyRating?: WorkoutDifficultyRating;
      durationSeconds?: number;
      exercisesCompleted?: number;
    }
  ) => {
    if (!entry) return;
    if (!user) {
      setView("login");
      return;
    }
    if (isLocked) {
      setView("pricing");
      return;
    }

    if (completionMeta && typeof completionMeta.exercisesCompleted === "number" && completionMeta.exercisesCompleted <= 0) {
      setActionError("Complete at least one exercise before marking this workout done.");
      return;
    }

    setCompletingDayId(workoutId);
    setActionError(null);
    try {
      const targetProgramKey = entry.progressKey || entry.id;
      if (completionMeta?.difficultyRating) {
        const serverRes = await completeChallengeDayOnServer({
          programId: targetProgramKey,
          dayNumber,
          workoutTitle: title,
          exercisesCompleted: completionMeta.exercisesCompleted || 0,
          durationSeconds: completionMeta.durationSeconds || 0,
          difficultyRating: completionMeta.difficultyRating,
          timeZone: activeTimeZone,
          scheduleDays: workoutItems.map((w) => ({
            dayNumber: w.dayNumber,
            isRestDay: !Array.isArray(w.exercises) || w.exercises.length === 0,
            title: w.title,
          })),
        });
        if (!serverRes.ok && serverRes.status && serverRes.status !== 409) {
          throw new Error(serverRes.error || "Could not record workout completion on server.");
        }
      }
      await markProgramWorkoutComplete(
        targetProgramKey,
        workoutId,
        title,
        Math.min(entry.totalDays || 30, dayNumber + 1),
        Math.ceil(dayNumber / 7)
      );
      await recordDailyWorkoutCompletionAsync({
        programId: targetProgramKey,
        completedDay: dayNumber,
        userEmail: user.email,
        timeZone: activeTimeZone
      });
      setOptimisticCompletedIds((prev) => (prev.includes(workoutId) ? prev : [...prev, workoutId]));
      setUnlockTick((t) => t + 1);
    } catch (err: any) {
      setActionError(err?.message || "Unable to save completion to your profile. Please retry.");
      throw err;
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

  if (entry.challengeMode === "ai_personalized") {
    return <AiPersonalizedChallengeView entry={entry} setView={setView} />;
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
          onCompleteWorkout={async (completionMeta) => {
            await handleToggleDayComplete(
              activeSession.id,
              activeSession.dayNumber,
              activeSession.title,
              completionMeta
            );
            setActiveTab("schedule");
            setActiveWorkoutSessionId(null);
            window.scrollTo({ top: 0, behavior: "auto" });
          }}
          onReturnToSummary={() => {
            setActiveWorkoutSessionId(null);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      </div>
    );
  }

  const isEnrolled = Boolean(progress?.enrolled);
  const enrolledAt = progress?.enrolledAt || null;
  const startDateLabel = isEnrolled ? formatProgramStartDate(enrolledAt, activeTimeZone) : null;
  const totalSessionsCount = Math.max(workoutItems.length, entry.totalDays || 0);
  const todayChallengeDay = isEnrolled && enrolledAt
    ? calculateCurrentChallengeDay(enrolledAt, activeTimeZone, Date.now(), totalSessionsCount || undefined)
    : 1;
  const firstUncompleted = workoutItems.find((w) => !completedIds.includes(w.id));
  // Strict real-date progression: do not unlock days beyond today's official calendar challenge day
  const activeDayNumber = isEnrolled
    ? Math.min(todayChallengeDay, firstUncompleted ? firstUncompleted.dayNumber : todayChallengeDay)
    : (firstUncompleted ? firstUncompleted.dayNumber : 1);
  const isCoolingDown = Boolean(waitState?.isWaiting && waitState.completedDay > 0);
  const resolvedProgressPct =
    typeof progress?.progressPercent === "number"
      ? progress.progressPercent
      : workoutItems.length > 0
      ? Math.round((completedIds.length / workoutItems.length) * 100)
      : 0;

  // Single-screen no-scroll launcher for enrolled or free programs
  if (!isLocked && (isEnrolled || isFreeEntry) && workoutItems.length > 0) {
    // Anchor today's session to the official calendar challenge day (never leap ahead to future days)
    const scheduledTodaySession = workoutItems.find((s) => s.dayNumber === todayChallengeDay);
    const nextSession =
      scheduledTodaySession ||
      workoutItems.find((s) => s.dayNumber <= todayChallengeDay && !completedIds.includes(s.id) && s.exercises.length > 0) ||
      workoutItems.find((s) => s.dayNumber <= todayChallengeDay && s.exercises.length > 0) ||
      workoutItems[0];
    const displayDayNum = nextSession?.dayNumber || todayChallengeDay;
    const isUpcomingSession = Boolean(isEnrolled && enrolledAt && displayDayNum > todayChallengeDay);
    const isRestDaySession = Boolean(nextSession && (!Array.isArray(nextSession.exercises) || nextSession.exercises.length === 0));
    const dateInfo = isEnrolled
      ? getProgramDayDateInfo(enrolledAt, displayDayNum, activeTimeZone)
      : null;
    const isCompletedToday = Boolean(nextSession && completedIds.includes(nextSession.id));
    return (
      <div className="min-h-[calc(100dvh-var(--header-h,3.75rem)-var(--nav-h,3.75rem)-var(--safe-top,0px)-var(--safe-bottom,0px))] w-full flex flex-col justify-center bg-[var(--background)] text-[var(--fg)]">
        <ProgramTodayStage
          programId={programKey || entry.id}
          programName={entry.title}
          dayNumber={displayDayNum}
          totalDays={totalSessionsCount || workoutItems.length}
          weekdayLabel={dateInfo?.weekday || undefined}
          dateKey={dateInfo?.dateKey || undefined}
          exerciseCount={nextSession?.exercises?.length || 0}
          isCompleted={isCompletedToday}
          isUpcoming={isUpcomingSession}
          isRestDay={isRestDaySession}
          restNotes={isRestDaySession ? (nextSession?.notes || "Active recovery, light stretching, and hydration today.") : undefined}
          isLockedCooldown={isCoolingDown && isCompletedToday}
          completedDay={waitState?.completedDay || displayDayNum}
          nextDay={waitState?.nextDay}
          nextUnlockAt={waitState?.nextUnlockAt || 0}
          onUnlocked={() => setUnlockTick((t) => t + 1)}
          onStartWorkout={() => {
            if (!isUpcomingSession && !isRestDaySession && nextSession && nextSession.exercises.length > 0) {
              setActiveWorkoutSessionId(nextSession.id);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }
          }}
          onChatWithCoach={() => setView("coach")}
          coachDescription={`Need a modification, form cue, or guidance for today's ${entry.title} session? Chat with your AI coach.`}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--fg)] px-3 sm:px-6 lg:px-8 py-4 sm:py-6 max-w-4xl mx-auto space-y-4">
      <ProgramHeroBanner
        title={entry.title}
        shortDescription={entry.shortDescription || entry.description}
        heroImageUrl={entry.heroImageUrl || entry.thumbnailUrl || getProgramFallbackArtwork(entry, "hero")}
        fallbackImageUrl={entry.thumbnailUrl || getProgramFallbackArtwork(entry, "hero")}
        duration={entry.duration}
        difficulty={entry.difficulty}
        isPremium={!isFreeEntry && entry.isPremium}
        enrolled={isEnrolled}
        currentDay={progress?.currentDay || 1}
        progressPercent={resolvedProgressPct}
        onBackToChallenges={handleBackNavigation}
        onPrimaryCta={handlePrimaryCta}
        primaryCtaLabel={
          isEnrolled
            ? isCoolingDown && waitState
              ? `Next Workout Unlocks in ${waitState.remainingFormatted}`
              : workoutItems.some((s) => s.exercises.length > 0)
              ? "Start Workout"
              : undefined
            : undefined
        }
        ctaLoading={enrolling}
        ctaError={actionError}
      />

      {/* 4-Tab Navigation: Overview | Schedule | Stats | Checklist */}
      <ProgramTabBar activeTab={activeTab} onChange={setActiveTab} />

      {/* OVERVIEW TAB */}
      {activeTab === "overview" && (
        <ProgramTabPanel panelKey="overview">
          <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-3 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-black uppercase tracking-wider text-[var(--fg)]">
                Program Overview
              </h2>
              <span className="text-xs font-semibold text-[var(--fg-muted)]">
                {entry.category}
              </span>
            </div>
            <p className="text-sm text-[var(--fg-muted)] leading-relaxed">
              {entry.description}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[var(--line)] text-xs">
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  Sessions
                </p>
                <p className="text-sm font-black text-[var(--fg)] mt-0.5 tabular-nums">
                  {workoutItems.length > 0 ? workoutItems.length : entry.totalDays || "—"}
                </p>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  Level
                </p>
                <p className="text-sm font-black text-[var(--fg)] mt-0.5 truncate">
                  {entry.difficulty}
                </p>
              </div>
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3 col-span-2 sm:col-span-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  Start Date
                </p>
                <p className="text-sm font-black text-[var(--fg)] mt-0.5 truncate">
                  {startDateLabel || "Not started"}
                </p>
              </div>
            </div>

            {isLocked && (
              <div className="mt-2 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
                  <p className="text-xs text-[var(--fg)] font-medium">
                    {user
                      ? "This is a Premium challenge. Upgrade your membership to unlock all daily workouts."
                      : "Sign in or upgrade to Premium to unlock and track this challenge."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setView(user ? "pricing" : "login")}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider shrink-0 cursor-pointer"
                >
                  {user ? "Unlock Premium" : "Sign In"}
                </button>
              </div>
            )}
          </section>

          {(entry.id === "free_foundation_workout" || entry.programId === "free_foundation_workout") && (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
                  {userGenderTrack === "women" ? "Women's" : "Men's"} Free Workout Track
                </span>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--success)]/15 border border-[var(--success)]/35 text-[var(--success)]">
                  {userGenderTrack === "women" ? "Women" : "Men"} • {activeFreeEnv === "home" ? "Home" : "Gym"}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setFreeEnvOverride("home")}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider border transition cursor-pointer ${
                    activeFreeEnv === "home"
                      ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                      : "bg-[var(--surface-2)] text-[var(--fg)] border-[var(--line)]"
                  }`}
                >
                  Home Workout
                </button>
                <button
                  type="button"
                  onClick={() => setFreeEnvOverride("gym")}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider border transition cursor-pointer ${
                    activeFreeEnv === "gym"
                      ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                      : "bg-[var(--surface-2)] text-[var(--fg)] border-[var(--line)]"
                  }`}
                >
                  Gym Workout
                </button>
              </div>
            </div>
          )}
        </ProgramTabPanel>
      )}

      {/* SCHEDULE TAB */}
      {activeTab === "schedule" && (
        <ProgramTabPanel panelKey="schedule">
          <section id="custom-program-schedule" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm sm:text-base font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
                <Dumbbell className="w-4 h-4 text-[var(--primary)]" />
                <span>Schedule ({workoutItems.length} Sessions)</span>
              </h2>
              <span className="text-xs font-semibold text-[var(--fg-muted)] tabular-nums">
                {completedIds.length} Completed
              </span>
            </div>

            {workoutItems.length === 0 ? (
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-8 text-center space-y-2">
                <Dumbbell className="w-8 h-8 text-[var(--primary)] mx-auto" />
                <h3 className="text-sm font-black uppercase tracking-wider text-[var(--fg)]">
                  No Workouts Published Yet
                </h3>
                <p className="text-xs text-[var(--fg-muted)] max-w-md mx-auto">
                  Your coach has not added daily sessions or exercise drills to this challenge slot yet.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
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
                  const isRestSession = !Array.isArray(session.exercises) || session.exercises.length === 0;
                  const isFutureLocked =
                    session.dayNumber > todayChallengeDay ||
                    session.dayNumber > activeDayNumber ||
                    (isCoolingDown && session.dayNumber >= activeDayNumber && !isDone);
                  const isSaving = completingDayId === session.id;
                  const dateInfo = isEnrolled
                    ? getProgramDayDateInfo(enrolledAt, session.dayNumber, activeTimeZone)
                    : null;

                  // Rest days display explicitly without Start Workout button
                  if (isRestSession && !isFutureLocked) {
                    return (
                      <div
                        key={session.id}
                        className="rounded-2xl border border-[var(--line)] bg-[var(--surface-2)]/70 px-4 py-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[var(--fg)] truncate">
                            Day {session.dayNumber} · Rest Day
                          </p>
                          {dateInfo && (
                            <p className="text-[11px] font-medium text-[var(--fg-muted)]">
                              {dateInfo.fullLabel}{dateInfo.isToday ? " (Today)" : ""}
                            </p>
                          )}
                        </div>
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)] shrink-0">
                          Recovery
                        </span>
                      </div>
                    );
                  }

                  // Hide next-day workout details while upcoming / cooling down
                  if (isFutureLocked) {
                    return (
                      <div
                        key={session.id}
                        aria-disabled="true"
                        className="rounded-2xl border border-[var(--line)] bg-[var(--surface-2)]/70 px-4 py-3.5 flex items-center justify-between gap-3 select-none"
                      >
                        <div className="flex items-center gap-2.5 text-sm font-bold text-[var(--fg-muted)] min-w-0">
                          <Lock className="w-4 h-4 shrink-0" />
                          <div className="min-w-0">
                            <p className="truncate">
                              Day {session.dayNumber}{isRestSession ? " · Rest Day" : ""}
                            </p>
                            {dateInfo && (
                              <p className="text-[11px] font-medium text-[var(--fg-subtle)]">
                                {dateInfo.fullLabel}
                              </p>
                            )}
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-amber-500 shrink-0">
                          {isCoolingDown && session.dayNumber === activeDayNumber
                            ? "Unlocks at 00:00"
                            : "Upcoming"}
                        </span>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={session.id}
                      className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 flex flex-col gap-3 shadow-xs"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--primary)]">
                            Day {session.dayNumber}
                            {dateInfo ? ` · ${dateInfo.fullLabel}` : ""}
                            {dateInfo?.isToday ? " (Today)" : ""}
                            {` · ${session.duration}`}
                          </div>
                          <h3 className="text-sm sm:text-base font-bold text-[var(--fg)]">
                            Day {session.dayNumber} Workout
                          </h3>
                          <p className="text-xs text-[var(--fg-muted)]">
                            Tap Start Workout to view today&apos;s exercises one step at a time.
                          </p>
                          {session.cardio?.enabled === true && (
                            <p className="text-[11px] font-bold text-[var(--primary)]">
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
                                className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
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
                                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Play className="w-3.5 h-3.5 text-[var(--primary)] fill-current" />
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
                                ? "bg-[var(--success)]/15 text-[var(--success)] border border-[var(--success)]/35"
                                : isLocked
                                ? "bg-[var(--surface-2)] text-[var(--fg)] border border-[var(--line)]"
                                : "bg-[var(--primary)] hover:opacity-90 text-white"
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

                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </ProgramTabPanel>
      )}

      {/* STATS TAB */}
      {activeTab === "stats" && (
        <ProgramTabPanel panelKey="stats">
          <ProgramStatsPanel
            totalSessions={totalSessionsCount}
            completedCount={completedIds.length}
            currentDay={progress?.currentDay || 1}
            progressPercent={resolvedProgressPct}
            enrolled={isEnrolled}
            enrolledAt={enrolledAt}
            timeZone={activeTimeZone}
            isCoolingDown={isCoolingDown}
            unlockCountdown={waitState?.remainingFormatted}
          />
        </ProgramTabPanel>
      )}

      {/* CHECKLIST TAB */}
      {activeTab === "checklist" && (
        <ProgramTabPanel panelKey="checklist">
          <ProgramChecklistPanel
            enrolled={isEnrolled}
            enrolledAt={enrolledAt}
            timeZone={activeTimeZone}
            savingId={completingDayId}
            items={workoutItems.map((session) => {
              const isDone = completedIds.includes(session.id);
              const isFutureLocked =
                session.dayNumber > activeDayNumber ||
                (isCoolingDown && session.dayNumber >= activeDayNumber && !isDone);
              return {
                id: session.id,
                dayNumber: session.dayNumber,
                title: isFutureLocked ? "Locked session" : session.title,
                completed: isDone,
                locked: isFutureLocked
              };
            })}
            onSelectDay={(item) => {
              if (item.locked) return;
              const match = workoutItems.find((w) => w.id === item.id);
              if (!match) return;
              if (!isLocked && match.exercises.length > 0 && !item.completed) {
                setActiveWorkoutSessionId(match.id);
                window.scrollTo({ top: 0, behavior: "smooth" });
              } else {
                setActiveTab("schedule");
              }
            }}
          />
        </ProgramTabPanel>
      )}

      {(() => {
        const currentPrimary = resolvePrimaryActiveProgram(programProgress, activeProgramId);
        const targetId = entry.progressKey || entry.id;
        return (
          <SwitchActiveProgramModal
            open={showSwitchModal}
            currentProgramTitle={currentPrimary?.programTitle || "Current Program"}
            currentProgramDay={currentPrimary?.currentDay || 1}
            currentProgramPercent={currentPrimary?.progressPercent || 0}
            nextProgramTitle={entry.title}
            nextProgramDuration={entry.duration}
            onCancel={() => setShowSwitchModal(false)}
            onConfirm={() => {
              setShowSwitchModal(false);
              setEnrolling(true);
              void setActiveTrainingProgram(targetId, {
                programId: targetId,
                programTitle: entry.title,
                category: entry.category,
                imageUrl: entry.thumbnailUrl || entry.heroImageUrl,
                viewName: isFreeEntry ? "free-workout" : "custom-program",
                totalWorkouts: Math.max(workoutItems.length, entry.totalDays || 10),
                currentDay: 1,
              })
                .catch((err: any) => {
                  setActionError(err?.message || "Could not switch active program.");
                })
                .finally(() => setEnrolling(false));
            }}
          />
        );
      })()}
    </div>
  );
}

export default CustomProgramDetailView;
