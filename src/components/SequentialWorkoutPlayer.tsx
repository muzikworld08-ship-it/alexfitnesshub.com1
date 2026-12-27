import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Compass,
  Dumbbell,
  Info,
  Lightbulb,
  Lock,
  Maximize2,
  Minimize2,
  Play,
  Repeat,
  RotateCcw,
  Sliders,
  Sparkles,
  Target,
  Timer,
  Trophy,
  Weight,
  Wrench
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
  returnToWorkoutSummary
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
  onOpenCoach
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
  const [visitedIndices, setVisitedIndices] = useState<number[]>([0]);
  const [setLogsByExercise, setSetLogsByExercise] = useState<Record<string, SetLogEntry[]>>({});
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);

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
    setSessionElapsedSec(0);
    setSelectedDifficulty(null);
    setCompletionError(null);
    setVisitedIndices([0]);
  }, [workoutKey]);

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
  // Active workout sessions with a back callback automatically lock to a single non-scrolling phone screen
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
    setVisitedIndices((prev) =>
      prev.includes(playerState.currentIndex) ? prev : [...prev, playerState.currentIndex]
    );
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

  const isPlayerSessionActive = totalExercises > 0 && !playerState.isCompletedView;
  useEffect(() => {
    if (!isPlayerSessionActive) return;
    setWorkoutFocusActive(true);
    const tick = window.setInterval(() => {
      setSessionElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => {
      window.clearInterval(tick);
      setWorkoutFocusActive(false);
    };
  }, [isPlayerSessionActive]);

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

  // Lock page scrolling while in single-screen exercise mode
  useEffect(() => {
    if (!isFullscreenFocus) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const unregister = registerOverlayBackHandler("workout-fullscreen-focus", () => {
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
  }, [isFullscreenFocus, onBackToChallenge]);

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

  // Workout Congratulations & Post-Workout Difficulty Feedback Screen (no separate review step)
  if (playerState.isCompletedView) {
    const completedCount = exercisesCompletedCount ?? totalExercises;
    const durationText = formatWorkoutDuration(sessionElapsedSec);
    const dayBadgeText = dayNumber ? `Day ${dayNumber} Complete` : "Workout Complete";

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
          {/* ALEXFITNESSHUB Brand Header */}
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
            <div className="w-16 h-16 rounded-2xl bg-[#E10600]/20 border border-[#E10600]/50 text-[#E10600] flex items-center justify-center mx-auto shadow-lg">
              <Trophy className="w-8 h-8" />
            </div>
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#E10600]">
              {dayBadgeText}
            </p>
            <h3 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-white">
              Congratulations!
            </h3>
            <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
              Every rep you just finished moved you closer to a stronger, more disciplined you. Keep showing up.
            </p>
          </div>

          {/* Completion Summary Metrics */}
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-white/5 border border-white/10 px-2 py-3 text-center">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Day
              </span>
              <span className="block text-base font-black text-white tabular-nums mt-0.5">
                {dayNumber ? `Day ${dayNumber}` : "Done"}
              </span>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 px-2 py-3 text-center">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Exercises
              </span>
              <span className="block text-base font-black text-white tabular-nums mt-0.5">
                {completedCount}
              </span>
            </div>
            <div className="rounded-2xl bg-white/5 border border-white/10 px-2 py-3 text-center">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Duration
              </span>
              <span className="block text-base font-black text-white tabular-nums mt-0.5">
                {durationText}
              </span>
            </div>
          </div>

          {/* Simple Post-Workout Feedback Question */}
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

          {completionError && (
            <div className="rounded-xl bg-[#E10600]/15 border border-[#E10600]/50 px-3 py-2 text-xs font-semibold text-red-200">
              {completionError}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            {onCompleteWorkout && (
              <button
                type="button"
                disabled={isSavingCompletion || !selectedDifficulty}
                onClick={async () => {
                  if (isSavingCompletion) return;
                  if (!selectedDifficulty) {
                    setCompletionError("Please select how your workout felt before continuing.");
                    return;
                  }
                  setCompletionError(null);
                  setIsSavingCompletion(true);
                  try {
                    await onCompleteWorkout({
                      difficultyRating: selectedDifficulty,
                      durationSeconds: Math.max(60, sessionElapsedSec),
                      exercisesCompleted: completedCount,
                    });
                    setIsFullscreenFocus(false);
                  } catch (err: any) {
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
                    ? "Save & View Next Workout"
                    : "Select Feedback to Continue"}
                </span>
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

  const effectiveCategory = programCategory || timerCategory;
  const resolvedRestSeconds = (() => {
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
  const resolvedRestLabel = currentExercise.restTime || currentExercise.rest || `${resolvedRestSeconds}s`;

  const exerciseCategoryLower = String(
    (currentExercise as any).category || effectiveCategory || ""
  ).toLowerCase();
  const isCardioOrTimeExercise =
    exerciseCategoryLower.includes("cardio") ||
    detectWorkoutType(
      displayName,
      String(currentExercise.reps || currentExercise.duration || "")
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
      exercises: safeExercises.map((ex, idx) => ({
        id: ex.id,
        name: ex.name || ex.exerciseName || `Exercise ${idx + 1}`,
        sets:
          typeof ex.sets === "number"
            ? ex.sets
            : parseInt(String(ex.sets || "3"), 10) || 3,
        reps: ex.reps,
        restSeconds: ex.restSeconds,
        restTime: ex.restTime,
        rest: ex.rest,
        gifUrl: ex.gifUrl,
        mediaUrl: ex.mediaUrl,
        mediaType: ex.mediaType,
        muscleGroups: ex.muscleGroups
      }))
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

  const setsMetricValue = hasSets
    ? String(currentExercise.sets).replace(/\s*sets?$/i, "").trim() || String(currentExercise.sets)
    : "—";
  const repsMetricValue = hasReps ? String(currentExercise.reps).trim() : "—";

  const infoSheetButtons: {
    id: Exclude<InfoSheetId, null>;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "details", label: "Details", icon: ClipboardList },
    { id: "how-to", label: "How To", icon: Lightbulb },
    { id: "tip", label: "Tip", icon: Target },
    { id: "equipment", label: "Equipment", icon: Wrench },
    { id: "modifications", label: "Modify", icon: Sliders },
    { id: "more", label: "More Info", icon: Info }
  ];

  const activeCardioKey = `${String(workoutKey || workoutTitle)}_day_cardio`;
  const loggedCardioRecord = loggedCardioByKey[activeCardioKey];
  const hasCardioAssigned = effectiveCardioAssignment?.enabled === true;

  const sheetTitleMap: Record<Exclude<InfoSheetId, null>, string> = {
    details: "Workout Details",
    "how-to": "How to Perform",
    tip: "Coaching Tip",
    equipment: "Equipment",
    modifications: "Modifications",
    more: "More Info"
  };

  const handlePrimaryRightAction = () => {
    setActiveSheet(null);
    if (isLastExercise) {
      const nextVisited = visitedIndices.includes(currentIndex)
        ? visitedIndices
        : [...visitedIndices, currentIndex];
      const missingCount = Math.max(0, totalExercises - nextVisited.length);
      if (missingCount > 0) {
        // Jump to the first unvisited exercise so users cannot skip required exercises
        for (let i = 0; i < totalExercises; i++) {
          if (!nextVisited.includes(i)) {
            setPlayerState({
              currentIndex: i,
              isCompletedView: false,
              totalExercises
            });
            if (onActiveIndexChange) onActiveIndexChange(i);
            return;
          }
        }
      }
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
              onClick={() => {
                setIsFullscreenFocus(false);
                onBackToChallenge();
              }}
              aria-label={backToChallengeLabel}
              className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-white" />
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
              {[resolvedDayIndicator, `${currentIndex + 1} of ${totalExercises}`]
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
          {loggerSummary.setsLogged > 0 && (
            <span
              data-testid="workout-player-live-volume"
              className="inline-flex px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-[10px] font-mono font-bold tabular-nums whitespace-nowrap"
              title="Total weight lifted & sets completed"
            >
              {loggerSummary.totalVolumeKg}kg · {loggerSummary.setsLogged}s
            </span>
          )}
          <span className="px-2 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10px] font-mono font-bold tabular-nums whitespace-nowrap">
            {currentIndex + 1}/{totalExercises}
          </span>
          {!onBackToChallenge && (
            <button
              type="button"
              onClick={() => setIsFullscreenFocus((v) => !v)}
              aria-label={isFullscreenFocus ? "Exit full screen" : "Open full screen"}
              className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center cursor-pointer"
            >
              {isFullscreenFocus ? (
                <Minimize2 className="w-3.5 h-3.5 text-white" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 text-white" />
              )}
            </button>
          )}
        </div>
      </header>

      {/* Progress Hairline */}
      <div className="shrink-0 h-1 w-full bg-[var(--line)]">
        <div
          className="h-full bg-[var(--primary)] transition-all duration-200"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* 2. FLEXIBLE GIF STAGE (absorbs remaining height so nothing scrolls) */}
      <div className="flex-1 min-h-0 px-3 pt-2.5 pb-1.5 flex flex-col gap-1 max-w-xl mx-auto w-full">
        <div
          onTouchStart={handleMediaTouchStart}
          onTouchEnd={handleMediaTouchEnd}
          data-testid="workout-player-media"
          className="flex-1 min-h-0 w-full rounded-2xl bg-white border border-[var(--line)] overflow-hidden relative flex items-center justify-center shadow-xs"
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
        </div>

        <div
          className="shrink-0 flex items-center justify-center gap-1.5 text-[10px] font-semibold text-[var(--fg-muted)] select-none"
          aria-label="Swipe hint"
        >
          <ChevronLeft className="w-3 h-3 text-[var(--primary)] shrink-0" />
          <span>
            {totalExercises > 1
              ? "Swipe left or right to switch exercise"
              : "Single drill for this session"}
          </span>
          <ChevronRight className="w-3 h-3 text-[var(--primary)] shrink-0" />
        </div>
      </div>

      {/* 3. FIXED COMPACT CONTROLS (Metrics + 6 Bottom-Sheet Triggers + Actions + Nav) */}
      <div className="shrink-0 px-3 pb-2.5 pt-1 space-y-2 max-w-xl mx-auto w-full">
        {/* Compact Sets / Reps / Rest Strip */}
        <div
          data-testid="workout-metrics-strip"
          className="grid grid-cols-3 gap-2"
        >
          <div className="rounded-xl bg-[var(--surface)] border border-[var(--line)] py-1.5 px-2 text-center min-w-0">
            <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              <Dumbbell className="w-3 h-3 text-[var(--primary)]" />
              <span>Sets</span>
            </div>
            <div className="text-base font-black text-[var(--fg)] font-mono tabular-nums leading-tight truncate">
              {setsMetricValue}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--surface)] border border-[var(--line)] py-1.5 px-2 text-center min-w-0">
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
            <div className="text-base font-black text-[var(--fg)] font-mono tabular-nums leading-tight truncate">
              {isCardioOrTimeExercise && currentExercise.duration && !hasReps
                ? String(currentExercise.duration).trim()
                : repsMetricValue}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--surface)] border border-[var(--line)] py-1.5 px-2 text-center min-w-0">
            <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              <Timer className="w-3 h-3 text-[var(--primary)]" />
              <span>Rest</span>
            </div>
            <div className="text-base font-black text-[var(--fg)] font-mono tabular-nums leading-tight truncate">
              {resolvedRestLabel}
            </div>
          </div>
        </div>

        {/* 6 Pop-up Bottom Sheet Triggers (2 rows × 3 columns) */}
        <div
          data-testid="workout-coaching-sections"
          className="grid grid-cols-3 gap-1.5"
        >
          {infoSheetButtons.map((btn) => {
            const IconComp = btn.icon;
            const isOpen = activeSheet === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setActiveSheet(btn.id)}
                className={`min-h-[38px] px-2 py-1.5 rounded-xl border text-[10px] font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                  isOpen
                    ? "bg-[var(--primary)] border-[var(--primary)] text-white"
                    : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg)] hover:border-[var(--primary)]"
                }`}
              >
                <IconComp className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{btn.label}</span>
              </button>
            );
          })}
        </div>

        {/* Guided Timer + Optional Log Sets / Cardio Row */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleLaunchGuidedTimer}
            className="flex-1 min-h-[40px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--primary)] text-[var(--fg)] text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 text-[var(--primary)] fill-current shrink-0" />
            <span className="truncate">Timer</span>
          </button>

          {workoutLoggerEnabled && (
            <button
              type="button"
              data-testid="workout-player-log-sets-btn"
              onClick={() => setSetLoggerOpen(true)}
              className={`flex-1 min-h-[40px] px-3 rounded-xl border text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer ${
                currentCompletedSetsCount > 0
                  ? "bg-[var(--success)]/15 border-[var(--success)]/40 text-[var(--success)]"
                  : "bg-[var(--primary)]/10 border-[var(--primary)]/40 text-[var(--primary)] hover:bg-[var(--primary)]/15"
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {currentCompletedSetsCount > 0
                  ? `${currentCompletedSetsCount} Sets${currentExerciseVolumeKg > 0 ? ` · ${currentExerciseVolumeKg.toLocaleString()}kg` : ""}${currentExerciseHasPR ? " · PR" : ""}`
                  : "Log Sets"}
              </span>
            </button>
          )}

          {hasCardioAssigned && (
            <button
              type="button"
              onClick={() => setCardioTrackerOpen(true)}
              className={`min-h-[40px] px-3 rounded-xl border text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shrink-0 cursor-pointer ${
                loggedCardioRecord
                  ? "bg-[var(--success)]/15 border-[var(--success)]/35 text-[var(--success)]"
                  : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg)]"
              }`}
            >
              <Activity className="w-3.5 h-3.5 shrink-0" />
              <span>{loggedCardioRecord ? "Cardio Done" : "Cardio"}</span>
            </button>
          )}

          <button
            type="button"
            data-testid="workout-player-ai-coach-btn"
            onClick={() => {
              setIsFullscreenFocus(false);
              if (onOpenCoach) {
                onOpenCoach();
              } else {
                setView("coach");
              }
            }}
            className="min-h-[40px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] text-[var(--fg)] text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            title={hasPaidAccess(user) ? "Open AI Coach" : "Premium Feature · AI Coach"}
          >
            {hasPaidAccess(user) ? (
              <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-[var(--fg-muted)] shrink-0" />
            )}
            <span>AI Coach</span>
          </button>
        </div>

        {renderHeaderActions && (
          <div
            data-testid="workout-header-actions-row"
            className="grid grid-cols-2 gap-2 [&>*]:w-full [&>*]:min-h-[38px] [&>*]:text-[11px] [&>*]:py-1 [&>*]:justify-center [&>*]:rounded-xl [&>*:only-child]:col-span-2"
          >
            {renderHeaderActions(currentExercise, currentIndex)}
          </div>
        )}

        {/* Bottom Prev / Next (or Finish ONLY on the last exercise) */}
        <div
          data-testid="workout-player-nav"
          className="grid grid-cols-[1fr_1.4fr] gap-2"
        >
          <button
            type="button"
            onClick={handlePrevious}
            disabled={currentIndex === 0}
            className="min-h-[44px] px-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--fg)] text-xs font-bold flex items-center justify-center gap-1 transition disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 shrink-0" />
            <span>Previous</span>
          </button>

          <button
            type="button"
            onClick={handlePrimaryRightAction}
            className={`min-h-[44px] px-4 rounded-xl text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer ${
              isLastExercise
                ? "bg-[var(--success)] hover:opacity-90"
                : "bg-[var(--primary)] hover:opacity-90"
            }`}
          >
            {isLastExercise ? (
              <>
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{isWorkoutCompleted ? "Done" : "Finish Workout"}</span>
              </>
            ) : (
              <>
                <span>Next Exercise</span>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* POP-UP BOTTOM SHEET FOR ALL 6 COACHING SECTIONS */}
      <ExerciseInfoSheet
        open={activeSheet !== null}
        title={activeSheet ? sheetTitleMap[activeSheet] : ""}
        subtitle={displayName}
        onClose={() => setActiveSheet(null)}
      >
        {activeSheet === "details" && (
          <div className="space-y-3">
            <div className="grid grid-cols-[108px_minmax(0,1fr)] items-center gap-2 text-xs">
              <span className="text-[var(--fg-muted)] font-semibold">Difficulty</span>
              <span className="font-bold text-[var(--fg)]">{difficultyLabel}</span>
            </div>
            <div className="grid grid-cols-[108px_minmax(0,1fr)] items-start gap-2 text-xs">
              <span className="text-[var(--fg-muted)] font-semibold">Equipment</span>
              <span className="font-bold text-[var(--fg)]">{equipmentPreview}</span>
            </div>
            <div className="grid grid-cols-[108px_minmax(0,1fr)] items-start gap-2 text-xs">
              <span className="text-[var(--fg-muted)] font-semibold">Prescription</span>
              <span className="font-bold text-[var(--fg)]">
                {setsMetricValue} sets × {repsMetricValue} · Rest {resolvedRestLabel}
              </span>
            </div>
            {recommendedLoadText && (
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-black uppercase text-[var(--warning)]">
                  <Weight className="w-3.5 h-3.5" />
                  <span>Recommended Load</span>
                </div>
                <p className="text-xs text-[var(--fg)]">{recommendedLoadText}</p>
              </div>
            )}
            {savedFormInstructions && (
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3 space-y-1">
                <p className="text-[11px] font-black uppercase text-[var(--primary)]">
                  {PUBLIC_INSTRUCTIONS_HEADING}
                </p>
                <p className="text-xs text-[var(--fg)] whitespace-pre-line leading-relaxed">
                  {savedFormInstructions}
                </p>
              </div>
            )}
            {commonMistakesList.length > 0 && (
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-black uppercase text-[var(--danger)]">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Common Mistakes</span>
                </div>
                <ul className="list-disc pl-4 space-y-1 text-xs text-[var(--fg-muted)]">
                  {commonMistakesList.map((m, idx) => (
                    <li key={idx}>{m}</li>
                  ))}
                </ul>
              </div>
            )}
            {hasCardioAssigned && effectiveCardioAssignment && (
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--fg)]">
                  <Compass className="w-4 h-4 text-[var(--primary)]" />
                  <span>
                    Assigned Cardio: {effectiveCardioAssignment.sport.toUpperCase()}
                    {effectiveCardioAssignment.targetMinutes
                      ? ` · ${effectiveCardioAssignment.targetMinutes} min`
                      : ""}
                    {effectiveCardioAssignment.targetDistanceKm
                      ? ` · ${effectiveCardioAssignment.targetDistanceKm} km`
                      : ""}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveSheet(null);
                    setCardioTrackerOpen(true);
                  }}
                  className="w-full min-h-[40px] rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
                >
                  {loggedCardioRecord
                    ? `Track Again (${formatDurationClock(loggedCardioRecord.movingTimeSec)})`
                    : "Start Cardio"}
                </button>
              </div>
            )}
          </div>
        )}

        {activeSheet === "how-to" && (
          <div className="space-y-3">
            {instructionsList.length > 0 ? (
              <ol className="space-y-2.5 text-sm leading-relaxed">
                {instructionsList.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-[var(--surface-2)] border border-[var(--line)] text-[var(--primary)] font-mono font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="text-[var(--fg)]">{step}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-[var(--fg-muted)] leading-relaxed">{howToPreview}</p>
            )}
          </div>
        )}

        {activeSheet === "tip" && (
          <p className="text-sm text-[var(--fg)] leading-relaxed">{tipPreview}</p>
        )}

        {activeSheet === "equipment" && (
          <p className="text-sm text-[var(--fg)] leading-relaxed">{equipmentPreview}</p>
        )}

        {activeSheet === "modifications" && (
          <div className="space-y-2">
            {modificationItems.length > 0 ? (
              modificationItems.map((line, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] px-3 py-2.5 text-xs text-[var(--fg)]"
                >
                  {line}
                </div>
              ))
            ) : (
              <p className="text-sm text-[var(--fg-muted)] leading-relaxed">
                Adjust tempo, reduce load, or limit range of motion to match your level today.
              </p>
            )}
          </div>
        )}

        {activeSheet === "more" && (
          <div className="space-y-2.5">
            {additionalInfoItems.length > 0 ? (
              additionalInfoItems.map((line, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] px-3 py-2.5 text-xs text-[var(--fg)]"
                >
                  {line}
                </div>
              ))
            ) : (
              <p className="text-sm text-[var(--fg-muted)] leading-relaxed">
                Inhale during the lowering phase and exhale smoothly through the effort phase. Stop if you feel sharp joint pain.
              </p>
            )}
            {renderExtraDetails && renderExtraDetails(currentExercise, currentIndex)}
          </div>
        )}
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
          onNextExercise={handlePrimaryRightAction}
          onGoToNutrition={() => {
            setIsFullscreenFocus(false);
            setView("nutrition");
          }}
          onSetsChange={(next) =>
            setSetLogsByExercise((prev) => ({
              ...prev,
              [currentExerciseKey]: next,
            }))
          }
        />
      )}
    </div>
  );
}

export default SequentialWorkoutPlayer;
