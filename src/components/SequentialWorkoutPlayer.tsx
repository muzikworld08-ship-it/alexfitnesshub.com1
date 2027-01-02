import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Dumbbell,
  MoreHorizontal,
  Play,
  Repeat,
  SkipForward,
  Sparkles,
  Lock,
  Timer,
  Trophy
} from "lucide-react";
import { hasPaidAccess } from "../utils/accessControl";
import { useApp } from "../context/AppContext";
import { useWorkoutTimer } from "../context/WorkoutTimerContext";
import { normalizeCategoryId, resolveExerciseRestSeconds } from "../services/timerSettingsService";
import type { TrainingCategoryId } from "../types/timer";
import { UnifiedExerciseMedia } from "./UnifiedExerciseMedia";
import ExerciseInfoSheet from "./ExerciseInfoSheet";
import Logo from "./Logo";
import {
  SequentialWorkoutExercise,
  WorkoutPlayerState,
  createWorkoutPlayerState,
  formatInstructionsList,
  getWorkoutPlayerProgressPercent,
  goToNextWorkoutExercise,
  goToPreviousWorkoutExercise,
  returnToWorkoutSummary,
  markExerciseDone,
  getCompletedExerciseCount,
  getSkippedExerciseCount,
  canCompleteWorkoutSession,
  buildWorkoutSessionStats,
  computeElapsedSessionSeconds,
  getUnfinishedWorkoutDraftKey,
  saveUnfinishedWorkoutDraft,
  loadUnfinishedWorkoutDraft,
  clearUnfinishedWorkoutDraft,
  type UnfinishedWorkoutDraft
} from "../utils/sequentialWorkoutPlayer";
import { PUBLIC_INSTRUCTIONS_HEADING, sanitizeFormInstructions } from "../utils/formInstructions";
import { setWorkoutFocusActive } from "../utils/workoutFocusSignal";
import { registerOverlayBackHandler } from "../utils/backNavigation";
import { resolveAdminMediaUrl } from "../lib/mediaStorage";
import { resolveDayCardioAssignment } from "../utils/scheduleOverridesStore";
import { buildDefaultPaceProfile, formatDurationClock } from "../utils/cardioAnalytics";
import {
  getCachedCardioActivities,
  loadCardioPaceProfile,
  saveCardioActivityIdempotent
} from "../services/cardioService";
import type { CardioActivityRecord, CardioActivityType, CardioCompletionDraft, CardioPaceProfile } from "../types/cardio";
import type { DayCardioAssignment } from "../types/challengeEngine";
import { formatAthleteHandle } from "../utils/username";
import LiveCardioTrackerModal from "./cardio/LiveCardioTrackerModal";
import ActivityCompletionSheet from "./cardio/ActivityCompletionSheet";
import WorkoutSetLoggerSheet from "./WorkoutSetLoggerSheet";
import { detectWorkoutType } from "../utils/dynamicWorkoutEngine";
import { useWorkoutLoggerPreview } from "../utils/workoutLoggerPreview";
import type { SetLogEntry } from "../services/workoutFeedbackService";
import {
  WORKOUT_DIFFICULTY_RATINGS,
  formatWorkoutDuration,
  type WorkoutDifficultyRating,
} from "../utils/challengeScheduleLock";
import {
  findPrescribedExercise,
  normalizeWorkoutLevel,
  requestAndSaveWorkoutDayPrescription,
  resolveTargetMuscleGroups,
  type AiWorkoutDayPlan,
} from "../services/aiWorkoutPrescriptionService";

type InfoSheetId =
  | null
  | "details"
  | "how-to"
  | "tip"
  | "equipment"
  | "modifications"
  | "more";

export interface SequentialWorkoutPlayerProps<T extends SequentialWorkoutExercise> {
  exercises: T[];
  workoutTitle: string;
  subtitle?: string;
  workoutKey?: string | number;
  activeIndex?: number;
  onActiveIndexChange?: (nextIndex: number) => void;
  onReturnToSummary?: () => void;
  onCompleteWorkout?: (payload?: {
    difficultyRating?: WorkoutDifficultyRating;
    durationSeconds?: number;
    exercisesCompleted?: number;
    setLogsByExercise?: Record<string, SetLogEntry[]>;
  }) => void | Promise<void>;
  completeWorkoutLabel?: string;
  isWorkoutCompleted?: boolean;
  emptyTitle?: string;
  emptyMessage?: string;
  renderHeaderActions?: (exercise: T, index: number) => React.ReactNode;
  renderExtraDetails?: (exercise: T, index: number) => React.ReactNode;
  defaultFocusMode?: boolean;
  programCategory?: TrainingCategoryId | string;
  timerCategory?: TrainingCategoryId | string;
  programId?: string;
  dayNumber?: number;
  dayId?: string;
  workoutId?: string;
  onCardioExerciseCompleted?: (
    exercise: T,
    index: number,
    activity: CardioActivityRecord
  ) => void;
  onWorkoutCardioLogged?: (activity: CardioActivityRecord) => void;
  onBackToChallenge?: () => void;
  backToChallengeLabel?: string;
  phaseLabel?: string;
  dayLabel?: string;
  workoutFocus?: string;
  workoutDescription?: string;
  estimatedDuration?: string;
  estimatedCalories?: string;
  cardioAssignment?: DayCardioAssignment | null;
  nextWorkoutLabel?: string;
  caloriesBurned?: number;
  exercisesCompletedCount?: number;
  streakCount?: number;
  onOpenCoach?: () => void;
  onExerciseCompleted?: (exercise: T, index: number) => void;
}

export function SequentialWorkoutPlayer<T extends SequentialWorkoutExercise>({
  exercises,
  workoutTitle,
  subtitle,
  workoutKey,
  activeIndex,
  onActiveIndexChange,
  onReturnToSummary,
  onCompleteWorkout,
  completeWorkoutLabel = "Finish Workout",
  isWorkoutCompleted = false,
  emptyTitle = "No Exercises Assigned",
  emptyMessage = "Exercises for this workout will appear here once configured.",
  renderHeaderActions,
  renderExtraDetails,
  defaultFocusMode = false,
  programCategory,
  timerCategory,
  programId,
  dayNumber,
  dayId,
  workoutId,
  onCardioExerciseCompleted,
  onWorkoutCardioLogged,
  onBackToChallenge,
  backToChallengeLabel = "Back",
  dayLabel,
  workoutDescription,
  cardioAssignment,
  nextWorkoutLabel,
  caloriesBurned,
  exercisesCompletedCount,
  streakCount,
  onOpenCoach,
  onExerciseCompleted
}: SequentialWorkoutPlayerProps<T>) {
  const effectiveCardioAssignment = useMemo(() => {
    if (cardioAssignment !== undefined) return cardioAssignment;
    return resolveDayCardioAssignment(programId, dayNumber);
  }, [cardioAssignment, programId, dayNumber]);

  const { user, setView } = useApp();
  const workoutLoggerEnabled = useWorkoutLoggerPreview();
  const { startGuidedWorkout, globalTimerSettings } = useWorkoutTimer();
  const safeExercises = Array.isArray(exercises) ? exercises : [];
  const totalExercises = safeExercises.length;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const [setLoggerOpen, setSetLoggerOpen] = useState(false);
  const [selectedDifficulty, setSelectedDifficulty] = useState<WorkoutDifficultyRating | null>(null);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const [completedIndices, setCompletedIndices] = useState<number[]>(() =>
    safeExercises
      .map((ex, i) => (ex?.isCompleted ? i : -1))
      .filter((i) => i >= 0)
  );
  const [setLogsByExercise, setSetLogsByExercise] = useState<Record<string, SetLogEntry[]>>({});
  const [skippedIndices, setSkippedIndices] = useState<number[]>([]);
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [pendingResumeDraft, setPendingResumeDraft] = useState<UnfinishedWorkoutDraft | null>(null);
  const sessionStartMsRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef<number>(0);
  const completionSubmitLockRef = useRef<boolean>(false);

  const effectiveWorkoutKey = String(workoutKey ?? `${programId || "prog"}_${dayId || dayNumber || workoutTitle}`);
  const draftStorageKey = useMemo(
    () => getUnfinishedWorkoutDraftKey(user?.uid, effectiveWorkoutKey),
    [user?.uid, effectiveWorkoutKey]
  );

  // Per-workout-day Groq AI sets, reps & minute-based timers (saved per workout day so users wait less)
  const userAiLevel = useMemo(
    () => normalizeWorkoutLevel(user?.fitnessLevel),
    [user?.fitnessLevel]
  );
  const [aiPrescriptionPlan, setAiPrescriptionPlan] = useState<AiWorkoutDayPlan | null>(null);
  const [aiPrescriptionLoading, setAiPrescriptionLoading] = useState(false);
  const [aiPrescriptionError, setAiPrescriptionError] = useState<string | null>(null);
  const [aiRefreshNonce, setAiRefreshNonce] = useState(0);

  const aiExerciseSignature = useMemo(
    () =>
      safeExercises
        .map((ex, idx) => `${ex.id || idx}:${ex.name || ex.exerciseName || ""}`)
        .join("|"),
    [safeExercises]
  );

  useEffect(() => {
    if (safeExercises.length === 0) return;
    let active = true;
    const isForceRefresh = aiRefreshNonce > 0;
    setAiPrescriptionLoading(true);
    setAiPrescriptionError(null);

    const payloadExercises = safeExercises.map((ex, idx) => ({
      id: String(ex.id || `ex_${idx}`),
      name: String(ex.name || ex.exerciseName || `Exercise ${idx + 1}`),
      muscleGroups: resolveTargetMuscleGroups({
        muscleGroups: ex.muscleGroups,
        targetMuscles: ex.targetMuscles,
        workoutTitle,
        name: ex.name || ex.exerciseName,
      }),
      category: String(ex.category || programCategory || timerCategory || ""),
      isTimeBased: detectWorkoutType(
        String(ex.name || ex.exerciseName || ""),
        String(ex.reps || ex.duration || "")
      ) === "time",
    }));

    requestAndSaveWorkoutDayPrescription({
      uid: user?.uid,
      workoutDayKey: effectiveWorkoutKey,
      workoutTitle,
      level: userAiLevel,
      exercises: payloadExercises,
      forceRefresh: isForceRefresh,
    })
      .then((plan) => {
        if (active) {
          setAiPrescriptionPlan(plan);
          setAiPrescriptionError(null);
        }
      })
      .catch((err: any) => {
        if (active) {
          setAiPrescriptionPlan(null);
          setAiPrescriptionError(
            err?.message || "Could not load AI sets, reps & timers. Tap Retry AI."
          );
        }
      })
      .finally(() => {
        if (active) setAiPrescriptionLoading(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveWorkoutKey, userAiLevel, user?.uid, aiExerciseSignature, aiRefreshNonce]);

  const loggerSummary = useMemo(() => {
    let setsLogged = 0;
    let totalVolumeKg = 0;
    let prsHit = 0;
    Object.values(setLogsByExercise).forEach((rows) => {
      rows.forEach((r) => {
        if (r.completed) {
          setsLogged += 1;
          if (r.weightKg > 0 && r.reps > 0) {
            totalVolumeKg += r.weightKg * r.reps;
          }
          if (r.isPR) prsHit += 1;
        }
      });
    });
    return { setsLogged, totalVolumeKg: Math.round(totalVolumeKg), prsHit };
  }, [setLogsByExercise]);

  useEffect(() => {
    const existingDraft = !isWorkoutCompleted ? loadUnfinishedWorkoutDraft(draftStorageKey) : null;
    if (existingDraft && existingDraft.totalExercises === totalExercises && totalExercises > 0) {
      setPendingResumeDraft(existingDraft);
    } else {
      setPendingResumeDraft(null);
    }
    accumulatedMsRef.current = 0;
    sessionStartMsRef.current = Date.now();
    completionSubmitLockRef.current = false;
    setSessionElapsedSec(0);
    setSkippedIndices([]);
    setSelectedDifficulty(null);
    setCompletionError(null);
    setLeaveConfirmOpen(false);
    setCompletedIndices(
      safeExercises
        .map((ex, i) => (ex?.isCompleted ? i : -1))
        .filter((i) => i >= 0)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workoutKey, draftStorageKey]);

  const [cardioTrackerOpen, setCardioTrackerOpen] = useState(false);
  const [cardioCompletionDraft, setCardioCompletionDraft] = useState<CardioCompletionDraft | null>(null);
  const [loggedCardioByKey, setLoggedCardioByKey] = useState<Record<string, CardioActivityRecord>>({});
  const [cardioPaceProfile, setCardioPaceProfile] = useState<CardioPaceProfile>(() =>
    buildDefaultPaceProfile(user?.uid || "guest")
  );

  useEffect(() => {
    let active = true;
    if (!cardioTrackerOpen && !cardioCompletionDraft) return;
    loadCardioPaceProfile(user?.uid)
      .then((prof) => {
        if (active) setCardioPaceProfile(prof);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.uid, cardioTrackerOpen, cardioCompletionDraft]);

  const [playerState, setPlayerState] = useState<WorkoutPlayerState>(() =>
    createWorkoutPlayerState(totalExercises, activeIndex ?? 0)
  );
  const [isFullscreenFocus, setIsFullscreenFocus] = useState<boolean>(
    Boolean(defaultFocusMode || onBackToChallenge)
  );
  const [activeSheet, setActiveSheet] = useState<InfoSheetId>(null);
  const [isSavingCompletion, setIsSavingCompletion] = useState(false);

  useEffect(() => {
    if (onBackToChallenge) {
      setIsFullscreenFocus(true);
    }
  }, [onBackToChallenge]);

  useEffect(() => {
    setActiveSheet(null);
  }, [playerState.currentIndex, workoutKey]);

  useEffect(() => {
    setPlayerState(createWorkoutPlayerState(totalExercises, 0));
    setActiveSheet(null);
    setIsSavingCompletion(false);
    if (onActiveIndexChange) {
      onActiveIndexChange(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workoutKey]);

  useEffect(() => {
    setPlayerState((prev) => {
      if (prev.totalExercises === totalExercises) {
        return prev;
      }
      if (totalExercises === 0) {
        return createWorkoutPlayerState(0, 0);
      }
      const clampedIndex = Math.min(prev.currentIndex, totalExercises - 1);
      return {
        currentIndex: clampedIndex,
        isCompletedView: prev.isCompletedView && totalExercises > 0,
        totalExercises
      };
    });
  }, [totalExercises]);

  const isPlayerSessionActive = totalExercises > 0 && !playerState.isCompletedView && !pendingResumeDraft;
  useEffect(() => {
    if (!isPlayerSessionActive) return;
    setWorkoutFocusActive(true);
    if (!sessionStartMsRef.current) {
      sessionStartMsRef.current = Date.now();
    }
    const syncClock = () => {
      setSessionElapsedSec(
        computeElapsedSessionSeconds(sessionStartMsRef.current, accumulatedMsRef.current, Date.now())
      );
    };
    syncClock();
    const tick = window.setInterval(syncClock, 1000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") syncClock();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisibility);
      if (sessionStartMsRef.current) {
        accumulatedMsRef.current += Math.max(0, Date.now() - sessionStartMsRef.current);
        sessionStartMsRef.current = null;
      }
      setWorkoutFocusActive(false);
    };
  }, [isPlayerSessionActive]);

  // Persist unfinished progress automatically so leaving/backgrounding/refreshing resumes right where stopped
  useEffect(() => {
    if (!isPlayerSessionActive || isWorkoutCompleted) return;
    const persistDraftNow = (force = false) => {
      const elapsedNow =
        accumulatedMsRef.current +
        (sessionStartMsRef.current ? Math.max(0, Date.now() - sessionStartMsRef.current) : 0);
      const hasProgress =
        force ||
        completedIndices.length > 0 ||
        skippedIndices.length > 0 ||
        playerState.currentIndex > 0 ||
        Object.keys(setLogsByExercise).length > 0 ||
        elapsedNow >= 1000;
      if (!hasProgress) return;
      const currentEx = safeExercises[playerState.currentIndex];
      const activeGif = currentEx
        ? String(currentEx.mediaUrl !== undefined ? currentEx.mediaUrl : currentEx.gifUrl || "")
        : undefined;
      saveUnfinishedWorkoutDraft(draftStorageKey, {
        workoutKey: effectiveWorkoutKey,
        programId,
        dayId,
        dayNumber,
        workoutTitle,
        currentIndex: playerState.currentIndex,
        completedIndices,
        skippedIndices,
        elapsedMs: elapsedNow,
        totalExercises,
        activeGifUrl: activeGif || undefined,
        setLogsByExercise: Object.keys(setLogsByExercise).length > 0 ? setLogsByExercise : undefined,
        savedAt: new Date().toISOString(),
      });
    };

    persistDraftNow(false);

    const onVisibilityOrHide = () => {
      if (document.visibilityState === "hidden") {
        persistDraftNow(true);
      }
    };
    const onPageHide = () => persistDraftNow(true);
    document.addEventListener("visibilitychange", onVisibilityOrHide);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityOrHide);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onPageHide);
    };
  }, [
    isPlayerSessionActive,
    isWorkoutCompleted,
    completedIndices,
    skippedIndices,
    playerState.currentIndex,
    sessionElapsedSec,
    setLogsByExercise,
    draftStorageKey,
    effectiveWorkoutKey,
    programId,
    dayId,
    dayNumber,
    workoutTitle,
    totalExercises,
    safeExercises,
  ]);

  // Preload next 2 exercise GIF/images early so transitions feel instant
  useEffect(() => {
    if (typeof window === "undefined" || totalExercises <= 1) return;
    for (const offset of [1, 2]) {
      const nextIdx = playerState.currentIndex + offset;
      if (nextIdx >= totalExercises) continue;
      const nextEx = safeExercises[nextIdx];
      if (!nextEx) continue;
      const nextRawUrl = nextEx.mediaUrl !== undefined ? nextEx.mediaUrl : nextEx.gifUrl;
      if (!nextRawUrl || typeof nextRawUrl !== "string") continue;
      const trimmed = nextRawUrl.trim();
      if (!trimmed || ["none", "deleted", "null"].includes(trimmed.toLowerCase())) continue;
      if (/\.(mp4|webm|mov)(\?|$)/i.test(trimmed)) continue;
      const resolvedNextUrl = resolveAdminMediaUrl(trimmed) || trimmed;
      const img = new Image();
      img.decoding = "async";
      img.src = resolvedNextUrl;
    }
  }, [playerState.currentIndex, totalExercises, safeExercises]);

  const hasActiveSessionProgress =
    !playerState.isCompletedView &&
    (completedIndices.length > 0 ||
      skippedIndices.length > 0 ||
      playerState.currentIndex > 0 ||
      sessionElapsedSec >= 10);

  const requestLeaveWorkout = () => {
    if (hasActiveSessionProgress) {
      setLeaveConfirmOpen(true);
      return;
    }
    setIsFullscreenFocus(false);
    onBackToChallenge?.();
  };

  // Lock page scrolling while in single-screen exercise mode
  useEffect(() => {
    if (!isFullscreenFocus) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const unregister = registerOverlayBackHandler("workout-fullscreen-focus", () => {
      if (leaveConfirmOpen) {
        setLeaveConfirmOpen(false);
        return true;
      }
      if (pendingResumeDraft) {
        setPendingResumeDraft(null);
        setIsFullscreenFocus(false);
        onBackToChallenge?.();
        return true;
      }
      if (hasActiveSessionProgress) {
        setLeaveConfirmOpen(true);
        return true;
      }
      if (onBackToChallenge) {
        onBackToChallenge();
      } else {
        setIsFullscreenFocus(false);
      }
      return true;
    });
    return () => {
      unregister();
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreenFocus, onBackToChallenge, hasActiveSessionProgress, leaveConfirmOpen, pendingResumeDraft]);

  useEffect(() => {
    if (typeof activeIndex === "number" && Number.isFinite(activeIndex)) {
      setPlayerState((prev) => {
        if (prev.currentIndex === activeIndex && !prev.isCompletedView) {
          return prev;
        }
        const bounded =
          totalExercises > 0
            ? Math.min(Math.max(0, Math.floor(activeIndex)), totalExercises - 1)
            : 0;
        return {
          ...prev,
          currentIndex: bounded,
          isCompletedView: false,
          totalExercises
        };
      });
    }
  }, [activeIndex, totalExercises]);

  const handlePrevious = () => {
    setActiveSheet(null);
    const next = goToPreviousWorkoutExercise(playerState);
    setPlayerState(next);
    if (onActiveIndexChange) {
      onActiveIndexChange(next.currentIndex);
    }
  };

  const handleNext = () => {
    setActiveSheet(null);
    const next = goToNextWorkoutExercise(playerState);
    setPlayerState(next);
    if (!next.isCompletedView && onActiveIndexChange) {
      onActiveIndexChange(next.currentIndex);
    }
  };

  const handleReturnToSummary = () => {
    setActiveSheet(null);
    const next = returnToWorkoutSummary(playerState);
    setPlayerState(next);
    if (onActiveIndexChange) {
      onActiveIndexChange(next.currentIndex);
    }
    if (onReturnToSummary) {
      onReturnToSummary();
    }
  };

  const handleMediaTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleMediaTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = Math.abs(e.changedTouches[0].clientY - start.y);
    if (Math.abs(dx) < 52 || dy > 48) return;
    if (dx < 0) {
      if (playerState.currentIndex < totalExercises - 1) {
        handleNext();
      }
    } else if (playerState.currentIndex > 0) {
      handlePrevious();
    }
  };

  const progressPercent = useMemo(
    () => getWorkoutPlayerProgressPercent(playerState),
    [playerState]
  );

  const resolvedDayIndicator = dayLabel || (dayNumber ? `Day ${dayNumber}` : undefined);

  if (totalExercises === 0) {
    return (
      <div
        ref={containerRef}
        className="relative z-10 bg-[var(--surface)] text-[var(--fg)] border border-[var(--line)] rounded-2xl p-6 text-center space-y-4 w-full max-w-xl mx-auto shadow-sm"
      >
        {onBackToChallenge && (
          <div className="flex justify-start">
            <button
              type="button"
              onClick={onBackToChallenge}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] text-xs font-bold uppercase tracking-wider text-[var(--fg)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[var(--primary)]" />
              <span>{backToChallengeLabel}</span>
            </button>
          </div>
        )}
        <div className="flex justify-center">
          <Logo size="md" variant="gold" showFullEmblemOnly />
        </div>
        <h3 className="text-base font-black uppercase tracking-tight text-[var(--fg)]">
          {emptyTitle}
        </h3>
        <p className="text-xs text-[var(--fg-muted)] max-w-sm mx-auto leading-relaxed">
          {emptyMessage}
        </p>
      </div>
    );
  }

  // Workout completion screen: skipped exercises are never counted
  if (playerState.isCompletedView) {
    const completedCount = getCompletedExerciseCount(completedIndices, totalExercises);
    const skippedCount = getSkippedExerciseCount(completedIndices, totalExercises);
    const hasCompletedAny = canCompleteWorkoutSession(completedIndices, totalExercises);
    const durationText = formatWorkoutDuration(sessionElapsedSec);
    const dayBadgeText = hasCompletedAny
      ? dayNumber
        ? `Day ${dayNumber} Complete`
        : "Workout Complete"
      : "No Exercises Done";

    return (
      <div
        ref={containerRef}
        data-testid="workout-player-completion"
        className={`${
          isFullscreenFocus
            ? "fixed inset-0 z-[70] h-[100dvh] flex flex-col justify-center overflow-y-auto px-4"
            : "relative z-10 rounded-3xl p-5 sm:p-6 border border-white/10 max-w-xl mx-auto"
        } bg-[#09090B] text-white w-full`}
        style={
          isFullscreenFocus
            ? {
                paddingTop: "calc(var(--safe-top, env(safe-area-inset-top, 0px)) + 1rem)",
                paddingBottom: "calc(var(--safe-bottom, env(safe-area-inset-bottom, 0px)) + 1rem)"
              }
            : undefined
        }
      >
        <div className="max-w-md mx-auto w-full space-y-5 text-center">
          <div className="flex flex-col items-center gap-2">
            <div className="h-1 w-16 rounded-full bg-[#E10600]" />
            <div className="flex items-center gap-2">
              <Logo size="sm" variant="gold" showFullEmblemOnly />
              <span className="text-xs font-black uppercase tracking-[0.22em] text-white">
                ALEXFITNESSHUB
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <div
              className={`w-16 h-16 rounded-2xl border flex items-center justify-center mx-auto shadow-lg ${
                hasCompletedAny
                  ? "bg-[var(--success)]/15 border-[var(--success)]/50 text-[var(--success)]"
                  : "bg-[#E10600]/20 border-[#E10600]/50 text-[#E10600]"
              }`}
            >
              {hasCompletedAny ? <Trophy className="w-8 h-8" /> : <AlertTriangle className="w-8 h-8" />}
            </div>
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#E10600]">
              {dayBadgeText}
            </p>
            <h3 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-white">
              {hasCompletedAny ? "Great Work!" : "Workout Not Counted"}
            </h3>
            <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
              {hasCompletedAny
                ? skippedCount > 0
                  ? `${completedCount} of ${totalExercises} exercises done (${skippedCount} skipped and not counted).`
                  : `All ${completedCount} exercises completed.`
                : "You skipped every exercise. Finish at least 1 exercise to count this workout."}
            </p>
          </div>

          {/* Completion Summary Metrics */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-white/5 border border-white/10 px-2 py-3 text-center">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Done
              </span>
              <span className="block text-base font-black text-white tabular-nums mt-0.5">
                {completedCount}/{totalExercises}
              </span>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 px-2 py-3 text-center">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Skipped
              </span>
              <span className="block text-base font-black text-white tabular-nums mt-0.5">
                {skippedCount}
              </span>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 px-2 py-3 text-center">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Time
              </span>
              <span className="block text-base font-black text-white tabular-nums mt-0.5">
                {durationText}
              </span>
            </div>
          </div>

          {hasCompletedAny && (
            <div className="rounded-2xl bg-white/5 border border-white/12 p-4 space-y-3 text-left">
              <p className="text-sm font-black text-white text-center">
                How did your workout feel today?
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {WORKOUT_DIFFICULTY_RATINGS.map((rating, idx) => {
                  const isSelected = selectedDifficulty === rating;
                  const isLastOdd = idx === WORKOUT_DIFFICULTY_RATINGS.length - 1;
                  return (
                    <button
                      key={rating}
                      type="button"
                      data-testid={`feedback-rating-${rating.toLowerCase().replace(/\s+/g, "-")}`}
                      onClick={() => {
                        setSelectedDifficulty(rating);
                        setCompletionError(null);
                      }}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-black uppercase tracking-wider transition cursor-pointer ${
                        isLastOdd ? "sm:col-span-2" : ""
                      } ${
                        isSelected
                          ? "bg-[#E10600] border-[#E10600] text-white shadow-md"
                          : "bg-black/40 border-white/15 text-neutral-200 hover:border-white/40"
                      }`}
                    >
                      {rating}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {completionError && (
            <div className="rounded-xl bg-[#E10600]/15 border border-[#E10600]/50 px-3 py-2 text-xs font-semibold text-red-200">
              {completionError}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            {hasCompletedAny && onCompleteWorkout && (
              <button
                type="button"
                disabled={isSavingCompletion || !selectedDifficulty}
                onClick={async () => {
                  if (completionSubmitLockRef.current || isSavingCompletion) return;
                  if (!selectedDifficulty) {
                    setCompletionError("Please select how your workout felt before continuing.");
                    return;
                  }
                  completionSubmitLockRef.current = true;
                  setCompletionError(null);
                  setIsSavingCompletion(true);
                  const accurateDurationSec = Math.max(
                    1,
                    computeElapsedSessionSeconds(
                      sessionStartMsRef.current,
                      accumulatedMsRef.current,
                      Date.now()
                    )
                  );
                  try {
                    await onCompleteWorkout({
                      difficultyRating: selectedDifficulty,
                      durationSeconds: accurateDurationSec,
                      exercisesCompleted: completedCount,
                      setLogsByExercise,
                    });
                    clearUnfinishedWorkoutDraft(draftStorageKey);
                    setIsFullscreenFocus(false);
                  } catch (err: any) {
                    completionSubmitLockRef.current = false;
                    setCompletionError(
                      err?.message || "Could not save your workout completion. Please tap retry."
                    );
                  } finally {
                    setIsSavingCompletion(false);
                  }
                }}
                className="w-full min-h-[52px] px-6 py-3 rounded-2xl bg-[#E10600] hover:bg-[#c50500] disabled:opacity-50 text-white text-xs sm:text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-lg"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isSavingCompletion
                    ? "Saving..."
                    : selectedDifficulty
                    ? "Finish & Return"
                    : "Select Feedback to Save"}
                </span>
              </button>
            )}

            {!hasCompletedAny && onBackToChallenge && (
              <button
                type="button"
                onClick={() => {
                  clearUnfinishedWorkoutDraft(draftStorageKey);
                  setIsFullscreenFocus(false);
                  onBackToChallenge();
                }}
                className="w-full min-h-[46px] px-4 rounded-xl bg-white/10 border border-white/20 text-white text-xs font-black uppercase tracking-wider cursor-pointer hover:bg-white/15"
              >
                Return to Challenge
              </button>
            )}

            <button
              type="button"
              onClick={handlePrevious}
              className="w-full min-h-[42px] px-3 rounded-xl border border-white/15 bg-white/5 text-neutral-200 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer hover:bg-white/10"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Back to Last Exercise</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentIndex = Math.min(playerState.currentIndex, totalExercises - 1);
  const isLastExercise = currentIndex >= totalExercises - 1;
  const currentExercise = safeExercises[currentIndex];
  const displayName =
    currentExercise.name || currentExercise.exerciseName || `Exercise ${currentIndex + 1}`;
  const instructionsList = formatInstructionsList(currentExercise.instructions);
  const savedFormInstructions = sanitizeFormInstructions(currentExercise.formInstructions);
  const rawMedia =
    currentExercise.mediaUrl !== undefined ? currentExercise.mediaUrl : currentExercise.gifUrl;

  const hasSets =
    currentExercise.sets !== undefined &&
    currentExercise.sets !== null &&
    String(currentExercise.sets).trim() !== "";
  const hasReps =
    currentExercise.reps !== undefined &&
    currentExercise.reps !== null &&
    String(currentExercise.reps).trim() !== "";

  const aiCurrentRx = useMemo(
    () => findPrescribedExercise(aiPrescriptionPlan, currentExercise.id, displayName),
    [aiPrescriptionPlan, currentExercise.id, displayName]
  );

  const targetMuscleList = useMemo(
    () =>
      resolveTargetMuscleGroups({
        muscleGroups: currentExercise.muscleGroups,
        targetMuscles: currentExercise.targetMuscles,
        workoutTitle,
        name: displayName,
      }),
    [currentExercise.muscleGroups, currentExercise.targetMuscles, workoutTitle, displayName]
  );

  const effectiveCategory = programCategory || timerCategory;
  const resolvedRestSeconds = (() => {
    if (aiCurrentRx?.restSeconds) return aiCurrentRx.restSeconds;
    const resolvedCat = normalizeCategoryId(effectiveCategory || subtitle || workoutTitle);
    return resolveExerciseRestSeconds(
      {
        restSeconds: currentExercise.restSeconds,
        restTime: currentExercise.restTime,
        rest: currentExercise.rest
      },
      resolvedCat,
      globalTimerSettings
    );
  })();
  const resolvedRestLabel = aiCurrentRx?.restLabel || `${resolvedRestSeconds}s`;

  const exerciseCategoryLower = String(
    (currentExercise as any).category || effectiveCategory || ""
  ).toLowerCase();
  const isCardioOrTimeExercise =
    Boolean(aiCurrentRx?.timerSeconds) ||
    exerciseCategoryLower.includes("cardio") ||
    detectWorkoutType(
      displayName,
      String(aiCurrentRx?.durationLabel || currentExercise.reps || currentExercise.duration || "")
    ) === "time";
  const currentExerciseKey = String(currentExercise.id || displayName);
  const currentExerciseLogs = setLogsByExercise[currentExerciseKey] || [];
  const currentCompletedSetsCount = currentExerciseLogs.filter((s) => s.completed).length;
  const currentExerciseVolumeKg = Math.round(
    currentExerciseLogs.reduce(
      (acc, s) => acc + (s.completed && s.weightKg > 0 && s.reps > 0 ? s.weightKg * s.reps : 0),
      0
    )
  );
  const currentExerciseHasPR = currentExerciseLogs.some((s) => s.completed && s.isPR);

  const handleLaunchGuidedTimer = () => {
    if (safeExercises.length === 0) return;
    const resolvedCat = normalizeCategoryId(effectiveCategory || subtitle || workoutTitle);
    startGuidedWorkout({
      title: workoutTitle,
      category: resolvedCat,
      programId,
      dayNumber,
      startIndex: currentIndex,
      exercises: safeExercises.map((ex, idx) => {
        const exName = ex.name || ex.exerciseName || `Exercise ${idx + 1}`;
        const rx = findPrescribedExercise(aiPrescriptionPlan, ex.id, exName);
        return {
          id: ex.id,
          name: exName,
          sets: rx?.sets ?? (typeof ex.sets === "number" ? ex.sets : parseInt(String(ex.sets || "0"), 10) || 1),
          reps: rx?.durationLabel || rx?.reps || ex.reps,
          restSeconds: rx?.restSeconds ?? ex.restSeconds,
          restTime: rx?.restLabel || ex.restTime,
          rest: rx?.restLabel || ex.rest,
          gifUrl: ex.gifUrl,
          mediaUrl: ex.mediaUrl,
          mediaType: ex.mediaType,
          muscleGroups: resolveTargetMuscleGroups({
            muscleGroups: ex.muscleGroups,
            targetMuscles: ex.targetMuscles,
            workoutTitle,
            name: exName,
          }),
        };
      }),
    });
  };

  const equipmentText = Array.isArray(currentExercise.equipment)
    ? currentExercise.equipment.filter(Boolean).join(", ")
    : typeof currentExercise.equipment === "string"
      ? currentExercise.equipment.trim()
      : "";

  const modificationItems = [
    ...(Array.isArray(currentExercise.alternativeExercises)
      ? currentExercise.alternativeExercises.map((a) => `Alternative: ${a}`)
      : []),
    ...(Array.isArray(currentExercise.regressionVariations)
      ? currentExercise.regressionVariations.map((r) => `Easier option: ${r}`)
      : []),
    ...(Array.isArray(currentExercise.progressionVariations)
      ? currentExercise.progressionVariations.map((p) => `Progression: ${p}`)
      : [])
  ];

  const additionalInfoItems = [
    ...(currentExercise.breathingInstructions
      ? [`Breathing: ${currentExercise.breathingInstructions}`]
      : []),
    ...(Array.isArray(currentExercise.safetyTips)
      ? currentExercise.safetyTips.map((s) => `Safety: ${s}`)
      : []),
    ...(currentExercise.notes ? [`Note: ${currentExercise.notes}`] : []),
    ...(workoutDescription ? [`Session: ${workoutDescription}`] : [])
  ];

  const commonMistakesList = Array.isArray(currentExercise.commonMistakes)
    ? currentExercise.commonMistakes.filter(Boolean)
    : [];

  const recommendedLoadText =
    currentExercise.recommendedLoad || currentExercise.loadGuidance || "";
  const difficultyLabel = (currentExercise.difficulty || "All Levels").trim();

  const howToPreview =
    instructionsList[0] ||
    savedFormInstructions ||
    "Maintain controlled tempo and full range of motion.";
  const tipPreview =
    currentExercise.tip || "Keep core braced and move with clean joint alignment.";
  const equipmentPreview = equipmentText || "Bodyweight / training floor";

  // Prioritize Groq AI level-based prescriptions — do NOT silently substitute default sets/reps when AI is loading/unavailable
  const setsMetricValue = aiCurrentRx
    ? String(aiCurrentRx.sets)
    : aiPrescriptionLoading
      ? "…"
      : "—";
  const repsMetricValue = aiCurrentRx
    ? aiCurrentRx.durationLabel || aiCurrentRx.reps
    : aiPrescriptionLoading
      ? "…"
      : "—";

  const activeCardioKey = `${String(workoutKey || workoutTitle)}_day_cardio`;
  const loggedCardioRecord = loggedCardioByKey[activeCardioKey];
  const hasCardioAssigned = effectiveCardioAssignment?.enabled === true;

  const isCurrentExerciseDone = completedIndices.includes(currentIndex);
  const sessionStats = buildWorkoutSessionStats(
    completedIndices,
    skippedIndices,
    totalExercises,
    sessionElapsedSec
  );
  const doneCountSoFar = sessionStats.completed;

  const handleMarkDoneAndAdvance = () => {
    setActiveSheet(null);
    const updatedDone = markExerciseDone(completedIndices, currentIndex, totalExercises);
    setCompletedIndices(updatedDone);
    setSkippedIndices((prev) => prev.filter((i) => i !== currentIndex));
    onExerciseCompleted?.(currentExercise, currentIndex);

    if (isLastExercise) {
      setPlayerState({
        currentIndex: totalExercises - 1,
        isCompletedView: true,
        totalExercises
      });
      return;
    }
    handleNext();
  };

  const handleSkipExercise = () => {
    setActiveSheet(null);
    if (!completedIndices.includes(currentIndex)) {
      setSkippedIndices((prev) => (prev.includes(currentIndex) ? prev : [...prev, currentIndex]));
    }
    if (isLastExercise) {
      setPlayerState({
        currentIndex: totalExercises - 1,
        isCompletedView: true,
        totalExercises
      });
      return;
    }
    handleNext();
  };

  return (
    <div
      ref={containerRef}
      data-testid="sequential-workout-player"
      className={
        isFullscreenFocus
          ? "fixed inset-0 z-[70] h-[100dvh] w-full max-w-full overflow-hidden flex flex-col bg-[var(--background)] text-[var(--fg)]"
          : "relative z-10 w-full max-w-xl mx-auto rounded-2xl border border-[var(--line)] bg-[var(--surface)] text-[var(--fg)] overflow-hidden flex flex-col h-[calc(100dvh-10rem)] min-h-[520px] max-h-[760px] shadow-sm"
      }
      style={
        isFullscreenFocus
          ? {
              paddingTop: "var(--safe-top, env(safe-area-inset-top, 0px))",
              paddingBottom: "var(--safe-bottom, env(safe-area-inset-bottom, 0px))"
            }
          : undefined
      }
    >
      {/* 1. COMPACT SINGLE-LINE HEADER */}
      <header
        data-testid="compact-workout-header"
        className="shrink-0 bg-[var(--header)] text-white px-2.5 h-12 flex items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {onBackToChallenge ? (
            <button
              type="button"
              onClick={requestLeaveWorkout}
              aria-label={backToChallengeLabel}
              className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 text-white" />
            </button>
          ) : (
            <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center shrink-0">
              <Dumbbell className="w-4 h-4 text-white" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-black tracking-tight truncate leading-tight">
              {displayName}
            </h2>
            <p className="text-[10px] font-medium text-white/85 truncate leading-tight">
              {[
                resolvedDayIndicator,
                `${currentIndex + 1}/${totalExercises}`,
                `${sessionStats.completed} done`,
                sessionStats.skipped > 0 ? `${sessionStats.skipped} skip` : "",
                `${sessionStats.remaining} left`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            data-testid="workout-player-live-timer"
            className="px-2 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10px] font-mono font-bold tabular-nums whitespace-nowrap"
            title="Live session time"
          >
            {formatDurationClock(sessionElapsedSec)}
          </span>
          <button
            type="button"
            onClick={() => setActiveSheet("more")}
            aria-label="More exercise options"
            data-testid="workout-player-more-btn"
            className="min-h-[32px] px-2.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <MoreHorizontal className="w-3.5 h-3.5" />
            <span>More</span>
          </button>
        </div>
      </header>

      {/* Progress Hairline */}
      <div className="shrink-0 h-1 w-full bg-[var(--line)]">
        <div
          className="h-full bg-[var(--primary)] transition-all duration-200"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* 2. FLEXIBLE, CONSISTENTLY SIZED ANIMATION STAGE */}
      <div className="flex-1 min-h-0 px-3 pt-2 pb-1.5 flex items-center justify-center max-w-xl mx-auto w-full">
        <div
          onTouchStart={handleMediaTouchStart}
          onTouchEnd={handleMediaTouchEnd}
          data-testid="workout-player-media"
          className="w-full h-full max-h-[440px] rounded-2xl bg-white border border-[var(--line)] overflow-hidden relative flex items-center justify-center shadow-xs"
        >
          <UnifiedExerciseMedia
            key={`${currentExercise.id || displayName}-${currentIndex}`}
            exerciseId={currentExercise.id}
            exerciseName={displayName}
            mediaUrl={rawMedia}
            fitContainer={true}
            className="w-full h-full object-contain workout-gif-display"
            mediaScaleClassName="scale-100"
            stageBackgroundClassName="!bg-white"
            priority={true}
            fallbackType="dumbbell"
            showInteractiveControls={false}
          />
          {isCurrentExerciseDone && (
            <span className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-[var(--success)] text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shadow">
              <CheckCircle2 className="w-3 h-3" />
              Done
            </span>
          )}
        </div>
      </div>

      {/* 3. TARGET MUSCLES + AI PRESCRIPTION CONTROLS: SETS/REPS + TIMER + DONE */}
      <div className="shrink-0 px-3 pb-3 pt-1.5 space-y-2 max-w-xl mx-auto w-full">
        {/* Target Muscle Groups & AI Level Indicator */}
        <div
          data-testid="workout-target-muscles"
          className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] px-1"
        >
          <p className="font-semibold text-[var(--fg-muted)] truncate">
            <span className="uppercase tracking-wider text-[10px] font-bold text-[var(--primary)] mr-1">
              Target:
            </span>
            <span className="text-[var(--fg)] font-bold">
              {targetMuscleList.length > 0 ? targetMuscleList.join(" · ") : workoutTitle}
            </span>
          </p>
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)] shrink-0">
            <Sparkles className="w-3 h-3 text-[var(--primary)]" />
            <span>
              {aiPrescriptionLoading
                ? "AI tuning…"
                : aiCurrentRx
                  ? `AI · ${aiPrescriptionPlan?.level || userAiLevel}`
                  : `AI · ${userAiLevel}`}
            </span>
          </span>
        </div>

        {/* Friendly fallback guidance + retry when AI tuning is unavailable */}
        {aiPrescriptionError && !aiPrescriptionLoading && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 flex items-center justify-between gap-2.5">
            <div className="min-w-0 space-y-0.5">
              <p className="text-[10px] font-black uppercase tracking-wider text-amber-500">
                Standard Targets Active
              </p>
              <p className="text-[11px] font-medium text-[var(--fg)] leading-snug line-clamp-2">
                {aiPrescriptionError}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAiRefreshNonce((n) => n + 1)}
              className="shrink-0 min-h-[38px] px-3 rounded-xl bg-[var(--primary)] text-white text-[10px] font-black uppercase tracking-wider cursor-pointer active:scale-95 transition"
            >
              Retry AI
            </button>
          </div>
        )}

        <div
          data-testid="workout-metrics-strip"
          className="grid grid-cols-3 gap-2"
        >
          <div className="rounded-xl bg-[var(--surface)] border border-[var(--line)] py-2 px-2 text-center min-w-0">
            <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              <Dumbbell className="w-3 h-3 text-[var(--primary)]" />
              <span>Sets</span>
            </div>
            <div className="text-base font-black text-[var(--fg)] font-mono tabular-nums leading-tight truncate">
              {setsMetricValue}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--surface)] border border-[var(--line)] py-2 px-2 text-center min-w-0">
            <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              {isCardioOrTimeExercise ? (
                <>
                  <Clock className="w-3 h-3 text-[var(--primary)]" />
                  <span>Duration</span>
                </>
              ) : (
                <>
                  <Repeat className="w-3 h-3 text-[var(--primary)]" />
                  <span>Reps</span>
                </>
              )}
            </div>
            <div className="text-sm sm:text-base font-black text-[var(--fg)] font-mono tabular-nums leading-tight truncate">
              {repsMetricValue}
            </div>
          </div>

          <button
            type="button"
            onClick={handleLaunchGuidedTimer}
            className="rounded-xl bg-[var(--surface)] border border-[var(--primary)] py-2 px-2 text-center min-w-0 cursor-pointer hover:bg-[var(--primary)]/5"
          >
            <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--primary)]">
              <Play className="w-3 h-3 fill-current" />
              <span>Rest Timer</span>
            </div>
            <div className="text-sm font-black text-[var(--fg)] font-mono tabular-nums leading-tight truncate">
              {aiCurrentRx ? resolvedRestLabel : aiPrescriptionLoading ? "…" : resolvedRestLabel}
            </div>
          </button>
        </div>

        {aiCurrentRx?.coachingCue && (
          <p className="text-[11px] text-[var(--fg-muted)] px-1 truncate">
            {aiCurrentRx.coachingCue}
          </p>
        )}

        {/* Bottom Prev / Skip / Done */}
        <div
          data-testid="workout-player-nav"
          className="grid grid-cols-[auto_auto_minmax(0,1fr)] gap-2"
        >
          <button
            type="button"
            onClick={handlePrevious}
            disabled={currentIndex === 0}
            aria-label="Previous exercise"
            className="min-h-[48px] px-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--fg)] text-xs font-bold flex items-center justify-center gap-1 transition disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 shrink-0" />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={handleSkipExercise}
            aria-label="Skip exercise without counting"
            data-testid="workout-player-skip-btn"
            className="min-h-[48px] px-3 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] text-[var(--fg-muted)] hover:text-[var(--fg)] text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer"
          >
            <SkipForward className="w-3.5 h-3.5 shrink-0" />
            <span>Skip</span>
          </button>

          <button
            type="button"
            onClick={handleMarkDoneAndAdvance}
            data-testid="workout-player-done-btn"
            className="min-h-[48px] px-4 rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer shadow-md"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{isLastExercise ? "Done & Finish" : "Done"}</span>
          </button>
        </div>
      </div>

      {/* UNIFIED "MORE" SHEET — instructions, coaching tip, equipment, sets logger, cardio, AI Coach */}
      <ExerciseInfoSheet
        open={activeSheet !== null}
        title="More"
        subtitle={displayName}
        onClose={() => setActiveSheet(null)}
      >
        <div className="space-y-4">
          {/* Quick Actions inside More */}
          <div className="grid grid-cols-2 gap-2">
            {workoutLoggerEnabled && (
              <button
                type="button"
                data-testid="workout-player-log-sets-btn"
                onClick={() => {
                  setActiveSheet(null);
                  setSetLoggerOpen(true);
                }}
                className="min-h-[42px] px-3 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] text-[var(--fg)] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Timer className="w-3.5 h-3.5 text-[var(--primary)]" />
                <span>
                  {currentCompletedSetsCount > 0 ? `${currentCompletedSetsCount} Sets Logged` : "Log Sets"}
                </span>
              </button>
            )}

            <button
              type="button"
              data-testid="workout-player-ai-coach-btn"
              onClick={() => {
                setActiveSheet(null);
                setIsFullscreenFocus(false);
                if (onOpenCoach) {
                  onOpenCoach();
                } else {
                  setView("coach");
                }
              }}
              className="min-h-[42px] px-3 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] text-[var(--fg)] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {hasPaidAccess(user) ? (
                <Sparkles className="w-3.5 h-3.5 text-[var(--primary)]" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
              )}
              <span>AI Coach</span>
            </button>
          </div>

          {hasCardioAssigned && effectiveCardioAssignment && (
            <button
              type="button"
              onClick={() => {
                setActiveSheet(null);
                setCardioTrackerOpen(true);
              }}
              className="w-full min-h-[42px] rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              {loggedCardioRecord
                ? `Cardio Logged (${formatDurationClock(loggedCardioRecord.movingTimeSec)})`
                : `Start Assigned ${effectiveCardioAssignment.sport.toUpperCase()} Cardio`}
            </button>
          )}

          {renderHeaderActions && (
            <div className="space-y-2">{renderHeaderActions(currentExercise, currentIndex)}</div>
          )}

          <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3 space-y-1.5 text-xs">
            {targetMuscleList.length > 0 && (
              <div>
                <span className="font-semibold text-[var(--fg-muted)]">Target Muscles: </span>
                <span className="font-bold text-[var(--fg)]">{targetMuscleList.join(", ")}</span>
              </div>
            )}
            <div>
              <span className="font-semibold text-[var(--fg-muted)]">Level (Groq AI): </span>
              <span className="font-bold text-[var(--fg)] capitalize">{userAiLevel}</span>
            </div>
            <div>
              <span className="font-semibold text-[var(--fg-muted)]">Difficulty: </span>
              <span className="font-bold text-[var(--fg)]">{difficultyLabel}</span>
            </div>
            <div>
              <span className="font-semibold text-[var(--fg-muted)]">Equipment: </span>
              <span className="font-bold text-[var(--fg)]">{equipmentPreview}</span>
            </div>
            {recommendedLoadText && (
              <div>
                <span className="font-semibold text-[var(--fg-muted)]">Load: </span>
                <span className="font-bold text-[var(--fg)]">{recommendedLoadText}</span>
              </div>
            )}
            <button
              type="button"
              disabled={aiPrescriptionLoading}
              onClick={() => setAiRefreshNonce((n) => n + 1)}
              className="mt-2 w-full min-h-[38px] rounded-xl bg-[var(--surface)] border border-[var(--primary)]/50 text-xs font-bold text-[var(--primary)] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{aiPrescriptionLoading ? "Refreshing AI plan…" : "Refresh AI Sets & Timers"}</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <h4 className="text-[11px] font-black uppercase tracking-wider text-[var(--fg-muted)]">
              How to Perform
            </h4>
            {instructionsList.length > 0 ? (
              <ol className="space-y-1.5 text-xs text-[var(--fg)] leading-relaxed list-decimal pl-4">
                {instructionsList.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            ) : (
              <p className="text-xs text-[var(--fg-muted)] leading-relaxed">{howToPreview}</p>
            )}
          </div>

          <div className="space-y-1">
            <h4 className="text-[11px] font-black uppercase tracking-wider text-[var(--fg-muted)]">
              Coaching Tip
            </h4>
            <p className="text-xs text-[var(--fg)] leading-relaxed">{tipPreview}</p>
          </div>

          {savedFormInstructions && (
            <div className="space-y-1">
              <h4 className="text-[11px] font-black uppercase tracking-wider text-[var(--primary)]">
                {PUBLIC_INSTRUCTIONS_HEADING}
              </h4>
              <p className="text-xs text-[var(--fg)] whitespace-pre-line leading-relaxed">
                {savedFormInstructions}
              </p>
            </div>
          )}

          {modificationItems.length > 0 && (
            <div className="space-y-1.5">
              <h4 className="text-[11px] font-black uppercase tracking-wider text-[var(--fg-muted)]">
                Modifications
              </h4>
              {modificationItems.map((line, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] px-3 py-2 text-xs text-[var(--fg)]"
                >
                  {line}
                </div>
              ))}
            </div>
          )}

          {commonMistakesList.length > 0 && (
            <div className="space-y-1">
              <h4 className="text-[11px] font-black uppercase tracking-wider text-[var(--primary)]">
                Common Mistakes
              </h4>
              <ul className="list-disc pl-4 space-y-1 text-xs text-[var(--fg-muted)]">
                {commonMistakesList.map((m, idx) => (
                  <li key={idx}>{m}</li>
                ))}
              </ul>
            </div>
          )}

          {additionalInfoItems.length > 0 && (
            <div className="space-y-1.5">
              {additionalInfoItems.map((line, idx) => (
                <p key={idx} className="text-xs text-[var(--fg-muted)]">
                  {line}
                </p>
              ))}
            </div>
          )}

          {renderExtraDetails && renderExtraDetails(currentExercise, currentIndex)}
        </div>
      </ExerciseInfoSheet>

      {cardioTrackerOpen && effectiveCardioAssignment?.enabled === true && (() => {
        const sportToType: Record<string, CardioActivityType> = {
          run: "running",
          walk: "walking",
          ride: "cycling",
          indoor: "cardio_intervals"
        };
        const resolvedWorkoutId =
          workoutId || String(workoutKey || currentExercise.id || "workout_cardio");
        const resolvedDayId = dayId || (dayNumber ? `day_${dayNumber}` : undefined);
        return (
          <LiveCardioTrackerModal
            uid={user?.uid}
            userWeightKg={user?.weight || 72}
            initialActivityType={sportToType[effectiveCardioAssignment.sport] || "walking"}
            workoutContext={{
              workoutId: resolvedWorkoutId,
              programId,
              dayId: resolvedDayId,
              exerciseName:
                effectiveCardioAssignment.notes ||
                `${effectiveCardioAssignment.sport.toUpperCase()} Cardio`,
              plannedMinutes: effectiveCardioAssignment.targetMinutes,
              plannedDistanceKm: effectiveCardioAssignment.targetDistanceKm
            }}
            onFinishSession={(completion) => {
              setCardioTrackerOpen(false);
              setCardioCompletionDraft(completion);
            }}
            onDiscard={() => {
              setCardioTrackerOpen(false);
            }}
          />
        );
      })()}

      {cardioCompletionDraft && (
        <ActivityCompletionSheet
          uid={user?.uid || "guest"}
          userDisplayName={formatAthleteHandle(user, "ALEXFITNESSHUB Athlete")}
          userUsername={user?.username}
          userPhotoUrl={user?.photoURL}
          userWeightKg={user?.weight || 72}
          draft={cardioCompletionDraft}
          paceProfile={cardioPaceProfile}
          existingHistory={getCachedCardioActivities(user?.uid)}
          onSaveActivity={async (record, routePoints) => {
            const enrichedRecord: CardioActivityRecord = {
              ...record,
              workoutId:
                record.workoutId ||
                workoutId ||
                String(workoutKey || currentExercise.id || "workout_cardio"),
              programId: record.programId || programId,
              dayId: record.dayId || dayId || (dayNumber ? `day_${dayNumber}` : undefined),
              userUsername: record.userUsername || user?.username
            };
            const saveRes = await saveCardioActivityIdempotent(enrichedRecord, routePoints);
            const saved = saveRes.record || enrichedRecord;
            const exerciseCardioKey = `${String(workoutKey || workoutTitle)}_day_cardio`;
            setLoggedCardioByKey((prev) => ({
              ...prev,
              [exerciseCardioKey]: saved
            }));
            setCardioCompletionDraft(null);
            if (typeof window !== "undefined") {
              window.dispatchEvent(
                new CustomEvent("afh:workout-cardio-completed", { detail: saved })
              );
            }
            setCompletedIndices((prev) => markExerciseDone(prev, currentIndex, totalExercises));
            onCardioExerciseCompleted?.(currentExercise, currentIndex, saved);
            onWorkoutCardioLogged?.(saved);
          }}
          onCancelDiscard={() => {
            setCardioCompletionDraft(null);
          }}
        />
      )}

      {workoutLoggerEnabled && (
        <WorkoutSetLoggerSheet
          open={setLoggerOpen}
          onClose={() => setSetLoggerOpen(false)}
          userId={user?.uid}
          exerciseId={currentExerciseKey}
          exerciseName={displayName}
          targetSets={
            typeof currentExercise.sets === "number"
              ? currentExercise.sets
              : parseInt(String(currentExercise.sets || "3"), 10) || 3
          }
          targetRepsLabel={
            isCardioOrTimeExercise && currentExercise.duration && !hasReps
              ? String(currentExercise.duration)
              : repsMetricValue
          }
          isDurationMode={isCardioOrTimeExercise}
          restSeconds={resolvedRestSeconds}
          initialSets={currentExerciseLogs}
          sessionElapsedSec={sessionElapsedSec}
          sessionVolumeKg={loggerSummary.totalVolumeKg}
          sessionSetsCompleted={loggerSummary.setsLogged}
          isLastExercise={isLastExercise}
          onNextExercise={handleMarkDoneAndAdvance}
          onGoToNutrition={() => {
            setIsFullscreenFocus(false);
            setView("nutrition");
          }}
          onSetsChange={(next) => {
            setSetLogsByExercise((prev) => ({
              ...prev,
              [currentExerciseKey]: next,
            }));
            if (next.some((s) => s.completed)) {
              setCompletedIndices((prev) => markExerciseDone(prev, currentIndex, totalExercises));
            }
          }}
        />
      )}

      {/* Unfinished Workout Resume Prompt */}
      {pendingResumeDraft && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[95] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-3xl border border-[var(--line)] bg-[var(--surface)] text-[var(--fg)] p-5 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <p className="text-[10px] font-black uppercase tracking-widest text-[var(--primary)]">
                Unfinished Workout Found
              </p>
              <h3 className="text-lg font-black leading-tight">
                Continue where you stopped?
              </h3>
              <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
                Exercise {Math.min(pendingResumeDraft.currentIndex + 1, totalExercises)} of {totalExercises} ·{" "}
                {pendingResumeDraft.completedIndices.length} done ·{" "}
                {formatDurationClock(Math.floor(pendingResumeDraft.elapsedMs / 1000))} elapsed
              </p>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  const boundedIdx = Math.min(Math.max(0, pendingResumeDraft.currentIndex), totalExercises - 1);
                  setCompletedIndices(pendingResumeDraft.completedIndices);
                  setSkippedIndices(pendingResumeDraft.skippedIndices);
                  if (pendingResumeDraft.setLogsByExercise && typeof pendingResumeDraft.setLogsByExercise === "object") {
                    setSetLogsByExercise(pendingResumeDraft.setLogsByExercise as Record<string, SetLogEntry[]>);
                  }
                  accumulatedMsRef.current = pendingResumeDraft.elapsedMs;
                  sessionStartMsRef.current = Date.now();
                  setSessionElapsedSec(Math.floor(pendingResumeDraft.elapsedMs / 1000));
                  setPlayerState({
                    currentIndex: boundedIdx,
                    isCompletedView: false,
                    totalExercises,
                  });
                  onActiveIndexChange?.(boundedIdx);
                  setPendingResumeDraft(null);
                }}
                className="w-full min-h-[46px] rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                Resume Workout
              </button>
              <button
                type="button"
                onClick={() => {
                  clearUnfinishedWorkoutDraft(draftStorageKey);
                  accumulatedMsRef.current = 0;
                  sessionStartMsRef.current = Date.now();
                  setSessionElapsedSec(0);
                  setCompletedIndices([]);
                  setSkippedIndices([]);
                  setPlayerState(createWorkoutPlayerState(totalExercises, 0));
                  onActiveIndexChange?.(0);
                  setPendingResumeDraft(null);
                }}
                className="w-full min-h-[42px] rounded-xl border border-[var(--line)] bg-[var(--surface-2)] text-[var(--fg)] text-xs font-bold cursor-pointer"
              >
                Start Fresh
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Leave Active Workout Confirmation Modal */}
      {leaveConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[95] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-3xl border border-[var(--line)] bg-[var(--surface)] text-[var(--fg)] p-5 space-y-4 shadow-2xl">
            <div className="space-y-1">
              <p className="text-[10px] font-black uppercase tracking-widest text-[var(--primary)]">
                Workout In Progress
              </p>
              <h3 className="text-lg font-black leading-tight">
                Leave this workout?
              </h3>
              <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
                {sessionStats.completed} done · {sessionStats.skipped} skipped · {sessionStats.remaining} left. Save your progress so you can resume right where you stopped.
              </p>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  setLeaveConfirmOpen(false);
                }}
                className="w-full min-h-[46px] rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                Keep Working Out
              </button>
              <button
                type="button"
                onClick={() => {
                  saveUnfinishedWorkoutDraft(draftStorageKey, {
                    workoutKey: effectiveWorkoutKey,
                    programId,
                    dayId,
                    dayNumber,
                    workoutTitle,
                    currentIndex: playerState.currentIndex,
                    completedIndices,
                    skippedIndices,
                    elapsedMs:
                      accumulatedMsRef.current +
                      (sessionStartMsRef.current ? Math.max(0, Date.now() - sessionStartMsRef.current) : 0),
                    totalExercises,
                    savedAt: new Date().toISOString(),
                  });
                  setLeaveConfirmOpen(false);
                  setIsFullscreenFocus(false);
                  onBackToChallenge?.();
                }}
                className="w-full min-h-[42px] rounded-xl border border-[var(--line)] bg-[var(--surface-2)] text-[var(--fg)] text-xs font-bold cursor-pointer"
              >
                Save &amp; Resume Later
              </button>
              <button
                type="button"
                onClick={() => {
                  clearUnfinishedWorkoutDraft(draftStorageKey);
                  setLeaveConfirmOpen(false);
                  setIsFullscreenFocus(false);
                  onBackToChallenge?.();
                }}
                className="w-full min-h-[40px] rounded-xl text-[var(--danger,#ef4444)] text-xs font-bold cursor-pointer hover:bg-red-500/10"
              >
                Discard &amp; Exit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SequentialWorkoutPlayer;
