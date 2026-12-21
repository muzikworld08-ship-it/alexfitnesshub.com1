import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Dumbbell,
  Flame,
  Info,
  Lightbulb,
  Maximize2,
  Minimize2,
  Play,
  Repeat,
  RotateCcw,
  Sliders,
  Target,
  Trophy,
  Weight,
  Wrench
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { useWorkoutTimer } from "../context/WorkoutTimerContext";
import { normalizeCategoryId, resolveExerciseRestSeconds } from "../services/timerSettingsService";
import type { TrainingCategoryId } from "../types/timer";
import { UnifiedExerciseMedia } from "./UnifiedExerciseMedia";
import Logo from "./Logo";
import {
  SequentialWorkoutExercise,
  WorkoutPlayerState,
  createWorkoutPlayerState,
  formatInstructionsList,
  getWorkoutPlayerProgressPercent,
  goToNextWorkoutExercise,
  goToPreviousWorkoutExercise,
  resolveTargetMuscleLabel,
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

export interface SequentialWorkoutPlayerProps<T extends SequentialWorkoutExercise> {
  exercises: T[];
  workoutTitle: string;
  subtitle?: string;
  workoutKey?: string | number;
  activeIndex?: number;
  onActiveIndexChange?: (nextIndex: number) => void;
  onReturnToSummary?: () => void;
  onCompleteWorkout?: () => void;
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
  completeWorkoutLabel = "Complete Workout",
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
  backToChallengeLabel = "Back to Challenge",
  phaseLabel,
  dayLabel,
  workoutFocus,
  workoutDescription,
  estimatedDuration,
  estimatedCalories,
  cardioAssignment
}: SequentialWorkoutPlayerProps<T>) {
  const effectiveCardioAssignment = useMemo(() => {
    if (cardioAssignment !== undefined) return cardioAssignment;
    return resolveDayCardioAssignment(programId, dayNumber);
  }, [cardioAssignment, programId, dayNumber]);
  const { user } = useApp();
  const { startGuidedWorkout, globalTimerSettings } = useWorkoutTimer();
  const safeExercises = Array.isArray(exercises) ? exercises : [];
  const totalExercises = safeExercises.length;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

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
  const [isFullscreenFocus, setIsFullscreenFocus] = useState<boolean>(defaultFocusMode);

  // "How to Perform" starts open by default; the remaining 4 start collapsed and reset on every exercise change
  const [showInstructionsPanel, setShowInstructionsPanel] = useState(true);
  const [showTipPanel, setShowTipPanel] = useState(false);
  const [showEquipmentPanel, setShowEquipmentPanel] = useState(false);
  const [showModificationsPanel, setShowModificationsPanel] = useState(false);
  const [showExtraInfoPanel, setShowExtraInfoPanel] = useState(false);

  const resetAccordionPanels = () => {
    setShowInstructionsPanel(true);
    setShowTipPanel(false);
    setShowEquipmentPanel(false);
    setShowModificationsPanel(false);
    setShowExtraInfoPanel(false);
  };

  useEffect(() => {
    resetAccordionPanels();
  }, [playerState.currentIndex, workoutKey]);

  useEffect(() => {
    setPlayerState(createWorkoutPlayerState(totalExercises, 0));
    resetAccordionPanels();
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
    return () => {
      setWorkoutFocusActive(false);
    };
  }, [isPlayerSessionActive]);

  // Preload the next exercise GIF/image cleanly when advancing
  useEffect(() => {
    if (typeof window === "undefined" || totalExercises <= 1) return;
    const nextIdx = playerState.currentIndex + 1;
    if (nextIdx >= totalExercises) return;
    const nextEx = safeExercises[nextIdx];
    if (!nextEx) return;
    const nextRawUrl =
      nextEx.mediaUrl !== undefined
        ? nextEx.mediaUrl
        : nextEx.gifUrl;
    if (!nextRawUrl || typeof nextRawUrl !== "string") return;
    const trimmed = nextRawUrl.trim();
    if (!trimmed || ["none", "deleted", "null"].includes(trimmed.toLowerCase())) return;
    if (/\.(mp4|webm|mov)(\?|$)/i.test(trimmed)) return;
    const resolvedNextUrl = resolveAdminMediaUrl(trimmed) || trimmed;
    const img = new Image();
    img.decoding = "async";
    img.src = resolvedNextUrl;
  }, [playerState.currentIndex, totalExercises, safeExercises]);

  useEffect(() => {
    if (!isFullscreenFocus) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const unregister = registerOverlayBackHandler("workout-fullscreen-focus", () => {
      setIsFullscreenFocus(false);
      return true;
    });
    return () => {
      unregister();
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreenFocus]);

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

  const scrollPlayerIntoView = () => {
    if (typeof window === "undefined" || !containerRef.current || isFullscreenFocus) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.top < 0 || rect.top > window.innerHeight * 0.45) {
      containerRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  const handlePrevious = () => {
    resetAccordionPanels();
    const next = goToPreviousWorkoutExercise(playerState);
    setPlayerState(next);
    if (onActiveIndexChange) {
      onActiveIndexChange(next.currentIndex);
    }
    scrollPlayerIntoView();
  };

  const handleNext = () => {
    resetAccordionPanels();
    const next = goToNextWorkoutExercise(playerState);
    setPlayerState(next);
    if (!next.isCompletedView && onActiveIndexChange) {
      onActiveIndexChange(next.currentIndex);
    }
    scrollPlayerIntoView();
  };

  const handleReturnToSummary = () => {
    resetAccordionPanels();
    const next = returnToWorkoutSummary(playerState);
    setPlayerState(next);
    if (onActiveIndexChange) {
      onActiveIndexChange(next.currentIndex);
    }
    if (onReturnToSummary) {
      onReturnToSummary();
    } else {
      scrollPlayerIntoView();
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
    if (Math.abs(dx) < 58 || dy > 48) return;
    if (dx < 0) {
      handleNext();
    } else if (playerState.currentIndex > 0) {
      handlePrevious();
    }
  };

  const progressPercent = useMemo(
    () => getWorkoutPlayerProgressPercent(playerState),
    [playerState]
  );

  const resolvedDayIndicator = dayLabel || (dayNumber ? `Day ${dayNumber}` : undefined);
  const resolvedFocusTitle = workoutFocus || workoutTitle;
  const resolvedDescription = workoutDescription || subtitle;
  const hasCompactWorkoutHeader = Boolean(
    onBackToChallenge ||
      phaseLabel ||
      resolvedDayIndicator ||
      estimatedDuration ||
      estimatedCalories ||
      workoutDescription
  );

  if (totalExercises === 0) {
    return (
      <div
        ref={containerRef}
        className="relative z-10 bg-[var(--surface)] text-[var(--fg)] border border-[var(--line)] rounded-2xl sm:rounded-3xl p-5 sm:p-10 text-center space-y-4 w-full max-w-3xl mx-auto overflow-hidden shadow-lg"
      >
        {onBackToChallenge && (
          <div className="flex justify-start">
            <button
              type="button"
              onClick={onBackToChallenge}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] hover:border-[#E10600] text-xs font-bold uppercase tracking-wider text-[var(--fg)] inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#E10600]" />
              <span>{backToChallengeLabel}</span>
            </button>
          </div>
        )}
        <div className="flex justify-center">
          <Logo size="md" variant="gold" showFullEmblemOnly />
        </div>
        <h3 className="text-base sm:text-lg font-black uppercase tracking-tight text-[var(--header-color)]">
          {emptyTitle}
        </h3>
        <p className="text-xs sm:text-sm text-[var(--fg-muted)] max-w-md mx-auto leading-relaxed">
          {emptyMessage}
        </p>
      </div>
    );
  }

  // Workout Completion Screen after final exercise
  if (playerState.isCompletedView) {
    return (
      <div
        ref={containerRef}
        data-testid="workout-player-completion"
        className={`${
          isFullscreenFocus
            ? "fixed inset-0 z-[70] overflow-y-auto flex flex-col justify-center p-3 sm:p-8"
            : "relative z-10 scroll-mt-[calc(var(--afh-header-h,4rem)+0.75rem)] mb-20 sm:mb-8 rounded-2xl sm:rounded-3xl p-5 sm:p-10 border border-[var(--line)] shadow-lg max-w-3xl mx-auto"
        } bg-[var(--surface)] text-[var(--fg)] w-full min-w-0 overflow-hidden space-y-6`}
      >
        <div className="max-w-3xl mx-auto w-full space-y-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              <span className="text-[#E10600]">Workout Complete</span>
              <span className="tabular-nums">
                {totalExercises} of {totalExercises}
              </span>
            </div>
            <div className="w-full h-1.5 bg-[var(--line)] rounded-full overflow-hidden">
              <div className="h-full bg-[#E10600] rounded-full w-full transition-all duration-300" />
            </div>
          </div>

          <div className="py-4 sm:py-6 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-[#E10600]/12 border border-[#E10600]/35 text-[#E10600] flex items-center justify-center mx-auto">
              <Trophy className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h3 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-[var(--header-color)]">
                {workoutTitle}
              </h3>
              <p className="text-sm text-[var(--fg-muted)] max-w-lg mx-auto leading-relaxed">
                You completed all {totalExercises}{" "}
                {totalExercises === 1 ? "exercise" : "exercises"} in sequence.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-4 border-t border-[var(--line)]">
            <button
              type="button"
              onClick={handlePrevious}
              className="min-h-[48px] px-5 py-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--line)] text-[var(--fg)] text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer touch-manipulation"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous Workout</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setIsFullscreenFocus(false);
                handleReturnToSummary();
              }}
              className="min-h-[48px] px-6 py-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--line)] text-[var(--fg)] text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer touch-manipulation"
            >
              <RotateCcw className="w-4 h-4 text-[#E10600]" />
              <span>Return to Workout Summary</span>
            </button>

            {onCompleteWorkout && (
              <button
                type="button"
                onClick={() => {
                  setIsFullscreenFocus(false);
                  onCompleteWorkout();
                }}
                className={`min-h-[48px] px-6 py-3 rounded-2xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer touch-manipulation shadow-lg ${
                  isWorkoutCompleted
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : "bg-[#E10600] hover:bg-[#C40500] text-white"
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isWorkoutCompleted ? "Workout Completed" : completeWorkoutLabel}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const currentIndex = Math.min(playerState.currentIndex, totalExercises - 1);
  const currentExercise = safeExercises[currentIndex];
  const displayName = currentExercise.name || currentExercise.exerciseName || `Exercise ${currentIndex + 1}`;
  const muscleLabel = resolveTargetMuscleLabel(currentExercise);
  const instructionsList = formatInstructionsList(currentExercise.instructions);
  const savedFormInstructions = sanitizeFormInstructions(currentExercise.formInstructions);
  const rawMedia =
    currentExercise.mediaUrl !== undefined
      ? currentExercise.mediaUrl
      : currentExercise.gifUrl;

  const hasSets =
    currentExercise.sets !== undefined &&
    currentExercise.sets !== null &&
    String(currentExercise.sets).trim() !== "";
  const hasReps =
    currentExercise.reps !== undefined &&
    currentExercise.reps !== null &&
    String(currentExercise.reps).trim() !== "";
  const hasRest =
    (typeof currentExercise.restSeconds === "number" && currentExercise.restSeconds > 0) ||
    (currentExercise.restTime !== undefined && String(currentExercise.restTime).trim() !== "") ||
    (currentExercise.rest !== undefined &&
      currentExercise.rest !== null &&
      String(currentExercise.rest).trim() !== "");

  const effectiveCategory = programCategory || timerCategory;

  const resolvedRestLabel = (() => {
    const resolvedCat = normalizeCategoryId(effectiveCategory || subtitle || workoutTitle);
    const secs = resolveExerciseRestSeconds(
      {
        restSeconds: currentExercise.restSeconds,
        restTime: currentExercise.restTime,
        rest: currentExercise.rest,
      },
      resolvedCat,
      globalTimerSettings
    );
    return currentExercise.restTime || currentExercise.rest || `${secs}s`;
  })();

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
        muscleGroups: ex.muscleGroups,
      })),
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
      ? currentExercise.regressionVariations.map((r) => `Easier Option: ${r}`)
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
    ...(currentExercise.notes ? [`Note: ${currentExercise.notes}`] : [])
  ];

  const commonMistakesList = Array.isArray(currentExercise.commonMistakes)
    ? currentExercise.commonMistakes.filter(Boolean)
    : [];

  const recommendedLoadText =
    currentExercise.recommendedLoad || currentExercise.loadGuidance || "";

  const difficultyLabel = (currentExercise.difficulty || "ALL LEVELS").toUpperCase();

  // Collapsed 1-line previews for all 5 coaching accordions
  const howToPreview =
    instructionsList[0] ||
    savedFormInstructions ||
    "Maintain controlled tempo and full range of motion.";
  const tipPreview =
    currentExercise.tip || "Keep core braced and move through clean joint alignment.";
  const equipmentPreview = equipmentText || "Bodyweight / Standard Training Floor";
  const modificationsPreview =
    modificationItems[0] || "Adjust tempo, reduce load, or scale range of motion as needed.";
  const extraInfoPreview =
    additionalInfoItems[0] || "Inhale during lowering phase, exhale powerfully on concentric effort.";

  const muscleChips = muscleLabel
    ? muscleLabel
        .split(/[,/&•]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const setsMetricValue = hasSets
    ? String(currentExercise.sets).replace(/\s*sets?$/i, "").trim() || String(currentExercise.sets)
    : "—";
  const repsMetricValue = hasReps ? String(currentExercise.reps).trim() : "—";

  return (
    <div
      ref={containerRef}
      data-testid="sequential-workout-player"
      className={`${
        isFullscreenFocus
          ? "fixed inset-0 z-[70] overflow-y-auto p-2.5 sm:p-5 flex flex-col items-center bg-[var(--bg)]"
          : "relative z-10 scroll-mt-[calc(var(--afh-header-h,4rem)+0.75rem)] mb-4 rounded-2xl border border-[var(--line)] shadow-lg bg-[var(--surface)] max-w-3xl mx-auto"
      } text-[var(--fg)] w-full min-w-0 overflow-x-hidden`}
    >
      <div
        className={
          isFullscreenFocus
            ? "w-full max-w-3xl my-auto rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-2xl overflow-hidden"
            : "w-full mx-auto"
        }
      >
        {/* A. COMPACT WORKOUT HEADER */}
        {hasCompactWorkoutHeader && (
          <div
            data-testid="compact-workout-header"
            className="px-3.5 py-2.5 sm:px-5 sm:py-3 border-b border-[var(--line)] bg-[var(--surface-2)] space-y-1.5 rounded-t-2xl"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                {onBackToChallenge && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsFullscreenFocus(false);
                      onBackToChallenge();
                    }}
                    className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:border-[#E10600] text-[11px] font-black uppercase tracking-wider text-[var(--fg)] inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 text-[#E10600]" />
                    <span>{backToChallengeLabel}</span>
                  </button>
                )}

                {phaseLabel && (
                  <span className="px-2 py-0.5 rounded-md bg-[#E10600]/12 border border-[#E10600]/35 text-[#E10600] text-[10px] font-mono font-black uppercase tracking-widest">
                    {phaseLabel}
                  </span>
                )}
              </div>

              {(resolvedDayIndicator || estimatedDuration || estimatedCalories) && (
                <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono font-bold text-[var(--fg-muted)]">
                  {resolvedDayIndicator && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] tabular-nums">
                      <Calendar className="w-3 h-3 text-[#E10600]" />
                      <span>{resolvedDayIndicator}</span>
                    </span>
                  )}
                  {estimatedDuration && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] tabular-nums">
                      <Clock className="w-3 h-3 text-amber-500" />
                      <span>{estimatedDuration}</span>
                    </span>
                  )}
                  {estimatedCalories && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] tabular-nums">
                      <Flame className="w-3 h-3 text-amber-500" />
                      <span>{estimatedCalories}</span>
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="min-w-0 space-y-0.5">
              <h2 className="text-sm sm:text-base font-black uppercase tracking-tight text-[var(--header-color)] line-clamp-2">
                {resolvedFocusTitle}
              </h2>
              {resolvedDescription && (
                <p className="text-[11px] sm:text-xs text-[var(--fg-muted)] line-clamp-2 leading-snug">
                  {resolvedDescription}
                </p>
              )}
            </div>
          </div>
        )}

        {/* COMPACT VERTICAL WORKOUT PLAYER */}
        <div
          className={`p-3.5 sm:p-5 space-y-3 ${
            isFullscreenFocus
              ? "pb-6"
              : "pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] sm:pb-6"
          }`}
        >
          {/* 1. HEADER ROW: N OF M, difficulty level, progress %, expand button */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--line)]">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="w-6 h-6 rounded-md bg-[#E10600]/12 border border-[#E10600]/35 text-[#E10600] flex items-center justify-center shrink-0">
                <Dumbbell className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] sm:text-xs font-mono font-black uppercase tracking-wider text-[#E10600] tabular-nums whitespace-nowrap">
                  {currentIndex + 1} OF {totalExercises}
                </div>
                {(currentExercise.sectionLabel || subtitle || workoutTitle) && (
                  <div className="text-[10px] sm:text-[11px] text-[var(--fg-muted)] font-semibold truncate">
                    {currentExercise.sectionLabel || subtitle || workoutTitle}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 text-[9px] sm:text-[10px] font-mono font-black uppercase text-[var(--fg)] px-2 py-1 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]">
                <BarChart3 className="w-3 h-3 text-amber-500" />
                <span className="whitespace-nowrap">{difficultyLabel}</span>
              </span>
              <span className="px-2 py-0.5 rounded-full border border-amber-500/60 bg-[var(--surface-2)] text-amber-600 dark:text-[#D4AF37] text-[10px] sm:text-[11px] font-mono font-black tabular-nums">
                {progressPercent}%
              </span>
              <button
                type="button"
                onClick={() => setIsFullscreenFocus((v) => !v)}
                aria-label={isFullscreenFocus ? "Exit focused workout view" : "Expand focused workout view"}
                title={isFullscreenFocus ? "Exit Focus Mode" : "Distraction-Free Focus Mode"}
                className="min-w-[36px] min-h-[36px] px-2 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] hover:border-[#E10600] text-[var(--fg)] flex items-center justify-center cursor-pointer transition"
              >
                {isFullscreenFocus ? (
                  <Minimize2 className="w-4 h-4 text-[#E10600]" />
                ) : (
                  <Maximize2 className="w-4 h-4 text-amber-600 dark:text-[#D4AF37]" />
                )}
              </button>
            </div>
          </div>

          {/* 2. EXERCISE NAME */}
          <h3 className="w-full text-lg sm:text-2xl font-black uppercase tracking-tight text-[var(--fg)] leading-snug line-clamp-2 break-words">
            {displayName}
          </h3>

          {/* 3. TARGET MUSCLE CHIPS */}
          {muscleChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" data-testid="target-muscle-chips">
              {muscleChips.map((muscle, idx) => (
                <span
                  key={`${muscle}-${idx}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border border-[#E10600]/35 bg-[var(--surface-2)] text-[10px] font-mono font-black uppercase tracking-wider text-[var(--fg)]"
                >
                  <Target className="w-3 h-3 text-[#E10600] shrink-0" />
                  <span>{muscle}</span>
                </span>
              ))}
            </div>
          )}

          {/* 4. 4:3 FULL-WIDTH MEDIA PANEL */}
          <div
            onTouchStart={handleMediaTouchStart}
            onTouchEnd={handleMediaTouchEnd}
            data-testid="workout-player-media"
            className="w-full aspect-[4/3] rounded-2xl bg-white border border-[var(--line)] overflow-hidden relative flex items-center justify-center shadow-sm"
          >
            <UnifiedExerciseMedia
              key={`${currentExercise.id || displayName}-${currentIndex}`}
              exerciseId={currentExercise.id}
              exerciseName={displayName}
              mediaUrl={rawMedia}
              fitContainer={true}
              className="w-full h-full object-contain workout-gif-display"
              mediaScaleClassName="scale-110"
              stageBackgroundClassName="!bg-white"
              aspectRatio="4/3"
              priority={true}
              fallbackType="dumbbell"
              showInteractiveControls={true}
            />
          </div>

          {/* 5. COMPACT SETS / REPS / REST STRIP */}
          <div
            data-testid="workout-metrics-strip"
            className="w-full bg-[var(--surface-2)] border border-[var(--line)] rounded-2xl grid grid-cols-3 divide-x divide-[var(--line)] overflow-hidden"
          >
            <div className="py-2 px-2 text-center flex flex-col items-center justify-center min-w-0">
              <span className="text-base sm:text-lg font-black text-[var(--fg)] font-mono tabular-nums leading-tight break-words">
                {setsMetricValue}
              </span>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--fg-muted)] mt-0.5">
                SETS
              </span>
            </div>

            <div className="py-2 px-2 text-center flex flex-col items-center justify-center min-w-0">
              <span className="text-base sm:text-lg font-black text-[var(--fg)] font-mono tabular-nums leading-tight break-words">
                {repsMetricValue}
              </span>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--fg-muted)] mt-0.5">
                REPS
              </span>
            </div>

            <div className="py-2 px-2 text-center flex flex-col items-center justify-center min-w-0">
              <span className="text-base sm:text-lg font-black text-[#E10600] font-mono tabular-nums leading-tight break-words">
                {hasRest || resolvedRestLabel ? resolvedRestLabel : "60s"}
              </span>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--fg-muted)] mt-0.5">
                REST
              </span>
            </div>
          </div>

          {/* 6. PROMINENT PREVIOUS / NEXT WORKOUT / N of M NAVIGATION */}
          <div
            data-testid="workout-player-nav"
            className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1.5 sm:gap-2.5"
          >
            <button
              type="button"
              onClick={handlePrevious}
              disabled={currentIndex === 0}
              className="min-h-[44px] px-2.5 sm:px-3.5 py-2 rounded-full border border-[var(--line)] bg-[var(--surface-2)] hover:bg-[var(--line)] text-[var(--fg)] text-[11px] sm:text-xs font-black uppercase tracking-wide flex items-center justify-center gap-1 transition disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer touch-manipulation whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Previous</span>
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="min-h-[46px] min-w-0 px-3 sm:px-5 py-2 rounded-full bg-[#E10600] hover:bg-[#C40500] active:scale-[0.99] text-white text-[11px] sm:text-xs font-black uppercase tracking-wide shadow-md shadow-red-600/20 flex items-center justify-center gap-1 transition cursor-pointer touch-manipulation whitespace-nowrap"
            >
              <span>NEXT WORKOUT</span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            </button>

            <div className="min-h-[44px] px-2.5 sm:px-3.5 rounded-full border border-amber-500/50 bg-[var(--surface-2)] flex items-center justify-center gap-1 text-[11px] sm:text-xs font-mono font-black text-[var(--fg)] tabular-nums shrink-0 whitespace-nowrap">
              <Trophy className="w-3 h-3 text-amber-500 shrink-0" />
              <span>
                {currentIndex + 1} of {totalExercises}
              </span>
            </div>
          </div>

          {/* 7. SIDE-BY-SIDE SWAP DRILL & MARK DONE BUTTONS */}
          {renderHeaderActions && (
            <div
              data-testid="workout-header-actions-row"
              className="grid grid-cols-2 gap-2.5 [&>*]:w-full [&>*]:min-h-[42px] [&>*]:justify-center [&>*:only-child]:col-span-2"
            >
              {renderHeaderActions(currentExercise, currentIndex)}
            </div>
          )}

          {/* 7B. INTEGRATED CARDIO TRACKER CARD (only when admin enables cardio for this day) */}
          {effectiveCardioAssignment?.enabled === true && (() => {
            const sportMap: Record<string, { activityType: CardioActivityType; sportLabel: string; modeLabel: "Outdoor GPS" | "Indoor Timer" }> = {
              run: { activityType: "running", sportLabel: "Run", modeLabel: "Outdoor GPS" },
              walk: { activityType: "walking", sportLabel: "Walk", modeLabel: "Outdoor GPS" },
              ride: { activityType: "cycling", sportLabel: "Ride", modeLabel: "Outdoor GPS" },
              indoor: { activityType: "cardio_intervals", sportLabel: "Indoor Cardio", modeLabel: "Indoor Timer" }
            };
            const mapped = sportMap[effectiveCardioAssignment.sport] || sportMap.walk;
            const exerciseCardioKey = `${String(workoutKey || workoutTitle)}_day_cardio`;
            const loggedRecord = loggedCardioByKey[exerciseCardioKey];
            return (
              <div
                data-testid="workout-cardio-launcher-card"
                className="rounded-2xl bg-[var(--surface-2)] border border-[#E10600]/35 p-3.5 sm:p-4 space-y-2.5 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-[#E10600]/12 border border-[#E10600]/35 text-[#E10600] flex items-center justify-center shrink-0">
                      {mapped.modeLabel === "Outdoor GPS" ? (
                        <Compass className="w-4 h-4" />
                      ) : (
                        <Activity className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono font-black uppercase tracking-wider text-[var(--fg)] truncate">
                        {mapped.sportLabel} · {mapped.modeLabel}
                      </div>
                      <div className="text-[10px] font-mono text-[var(--fg-muted)]">
                        {[
                          effectiveCardioAssignment.targetMinutes ? `Target ${effectiveCardioAssignment.targetMinutes} min` : null,
                          effectiveCardioAssignment.targetDistanceKm ? `${effectiveCardioAssignment.targetDistanceKm} km` : null,
                          effectiveCardioAssignment.notes || null
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Assigned day cardio synced to Progress"}
                      </div>
                    </div>
                  </div>
                  {loggedRecord && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-600/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-mono font-bold">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>
                        {loggedRecord.distanceKm > 0
                          ? `${loggedRecord.distanceKm.toFixed(2)} km · `
                          : ""}
                        {formatDurationClock(loggedRecord.movingTimeSec)}
                      </span>
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setCardioTrackerOpen(true)}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E10600] hover:bg-[#C40500] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer shadow-md"
                >
                  <Activity className="w-4 h-4 shrink-0" />
                  <span>{loggedRecord ? "Cardio Completed · Track Again" : "Start Cardio"}</span>
                </button>
              </div>
            );
          })()}

          {/* 8. GUIDED TIMER & AUTO-REST CTA */}
          <button
            type="button"
            onClick={handleLaunchGuidedTimer}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] hover:bg-[var(--line)] border border-[#E10600]/45 text-[var(--fg)] text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Play className="w-4 h-4 text-[#E10600] fill-current shrink-0" />
            <span>START GUIDED TIMER &amp; AUTO-REST</span>
          </button>

          {savedFormInstructions && (
            <div
              data-testid="form-instructions-box"
              className="rounded-2xl bg-[var(--surface-2)] border border-[#E10600]/30 px-3.5 py-2.5 space-y-1"
            >
              <h4 className="text-[10px] font-mono font-black uppercase tracking-widest text-amber-600 dark:text-[#D4AF37]">
                {PUBLIC_INSTRUCTIONS_HEADING}
              </h4>
              <p className="text-xs text-[var(--fg)] leading-snug whitespace-pre-line break-words font-medium">
                {savedFormInstructions}
              </p>
            </div>
          )}

          {/* 9. DIRECTIONS ACCORDIONS */}
          <div className="space-y-2" data-testid="workout-coaching-sections">
            {/* 1. HOW TO PERFORM */}
            <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] overflow-hidden">
              <button
                type="button"
                aria-expanded={showInstructionsPanel}
                onClick={() => setShowInstructionsPanel((prev) => !prev)}
                className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--line)]/60 transition"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-mono font-black uppercase tracking-wider text-[var(--header-color)] block">
                      HOW TO PERFORM
                    </span>
                    {!showInstructionsPanel && (
                      <p className="text-[11px] text-[var(--fg-muted)] leading-tight truncate">
                        {howToPreview}
                      </p>
                    )}
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[var(--fg-muted)] shrink-0 transition-transform ${
                    showInstructionsPanel ? "rotate-180" : ""
                  }`}
                />
              </button>
              {showInstructionsPanel && (
                <div className="px-3.5 pb-3 pt-2.5 border-t border-[var(--line)]">
                  {instructionsList.length > 0 ? (
                    <ol className="space-y-2 text-xs text-[var(--fg)] leading-relaxed">
                      {instructionsList.map((step, idx) => (
                        <li key={idx} className="flex items-start gap-2.5">
                          <span className="w-5 h-5 rounded-full bg-[var(--surface)] border border-[var(--line)] text-[#E10600] font-mono font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            {idx + 1}
                          </span>
                          <span className="break-words">{step}</span>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
                      {howToPreview}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* 2. COACHING TIP */}
            <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] overflow-hidden">
              <button
                type="button"
                aria-expanded={showTipPanel}
                onClick={() => setShowTipPanel((prev) => !prev)}
                className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--line)]/60 transition"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Target className="w-3.5 h-3.5 text-[#E10600] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-mono font-black uppercase tracking-wider text-[var(--header-color)] block">
                      COACHING TIP
                    </span>
                    {!showTipPanel && (
                      <p className="text-[11px] text-[var(--fg-muted)] leading-tight truncate">
                        {tipPreview}
                      </p>
                    )}
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[var(--fg-muted)] shrink-0 transition-transform ${
                    showTipPanel ? "rotate-180" : ""
                  }`}
                />
              </button>
              {showTipPanel && (
                <div className="px-3.5 pb-3 pt-2.5 border-t border-[var(--line)] text-xs text-[var(--fg)] leading-relaxed break-words">
                  {tipPreview}
                </div>
              )}
            </div>

            {/* 3. EQUIPMENT */}
            <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] overflow-hidden">
              <button
                type="button"
                aria-expanded={showEquipmentPanel}
                onClick={() => setShowEquipmentPanel((v) => !v)}
                className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--line)]/60 transition"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Wrench className="w-3.5 h-3.5 text-[#E10600] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-mono font-black uppercase tracking-wider text-[var(--fg)] block">
                      EQUIPMENT
                    </span>
                    {!showEquipmentPanel && (
                      <p className="text-[11px] text-[var(--fg-muted)] leading-tight truncate">
                        {equipmentPreview}
                      </p>
                    )}
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[var(--fg-muted)] shrink-0 transition-transform ${
                    showEquipmentPanel ? "rotate-180" : ""
                  }`}
                />
              </button>
              {showEquipmentPanel && (
                <div className="px-3.5 pb-3 pt-2.5 border-t border-[var(--line)] text-xs text-[var(--fg-muted)]">
                  {equipmentPreview}
                </div>
              )}
            </div>

            {/* 4. EXERCISE MODIFICATIONS */}
            <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] overflow-hidden">
              <button
                type="button"
                aria-expanded={showModificationsPanel}
                onClick={() => setShowModificationsPanel((v) => !v)}
                className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--line)]/60 transition"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Sliders className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-mono font-black uppercase tracking-wider text-[var(--fg)] block">
                      EXERCISE MODIFICATIONS
                    </span>
                    {!showModificationsPanel && (
                      <p className="text-[11px] text-[var(--fg-muted)] leading-tight truncate">
                        {modificationsPreview}
                      </p>
                    )}
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[var(--fg-muted)] shrink-0 transition-transform ${
                    showModificationsPanel ? "rotate-180" : ""
                  }`}
                />
              </button>
              {showModificationsPanel && (
                <div className="px-3.5 pb-3 pt-2.5 border-t border-[var(--line)] text-xs text-[var(--fg-muted)] space-y-1">
                  {modificationItems.length > 0 ? (
                    modificationItems.map((line, i) => <p key={i}>{line}</p>)
                  ) : (
                    <p>{modificationsPreview}</p>
                  )}
                </div>
              )}
            </div>

            {/* 5. ADDITIONAL COACHING INFORMATION */}
            <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] overflow-hidden">
              <button
                type="button"
                aria-expanded={showExtraInfoPanel}
                onClick={() => setShowExtraInfoPanel((v) => !v)}
                className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--line)]/60 transition"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Info className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[10px] font-mono font-black uppercase tracking-wider text-[var(--fg)] block">
                      ADDITIONAL COACHING INFORMATION
                    </span>
                    {!showExtraInfoPanel && (
                      <p className="text-[11px] text-[var(--fg-muted)] leading-tight truncate">
                        {extraInfoPreview}
                      </p>
                    )}
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-[var(--fg-muted)] shrink-0 transition-transform ${
                    showExtraInfoPanel ? "rotate-180" : ""
                  }`}
                />
              </button>
              {showExtraInfoPanel && (
                <div className="px-3.5 pb-3 pt-2.5 border-t border-[var(--line)] text-xs text-[var(--fg-muted)] space-y-1">
                  {additionalInfoItems.length > 0 ? (
                    additionalInfoItems.map((line, i) => <p key={i}>{line}</p>)
                  ) : (
                    <p>{extraInfoPreview}</p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Recommended Load & Common Mistakes to Avoid Cards */}
          {(recommendedLoadText || commonMistakesList.length > 0) && (
            <div
              data-testid="compact-exercise-details"
              className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5"
            >
              {recommendedLoadText && (
                <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] px-3.5 py-2.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono font-black uppercase tracking-wider text-amber-600 dark:text-[#D4AF37]">
                    <Weight className="w-3.5 h-3.5 shrink-0" />
                    <span>Recommended Load</span>
                  </div>
                  <p className="text-xs text-[var(--fg)] leading-snug break-words">
                    {recommendedLoadText}
                  </p>
                </div>
              )}

              {commonMistakesList.length > 0 && (
                <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] px-3.5 py-2.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono font-black uppercase tracking-wider text-[#E10600]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Common Mistakes to Avoid</span>
                  </div>
                  <p className="text-xs text-[var(--fg-muted)] leading-snug break-words">
                    {commonMistakesList.join(" • ")}
                  </p>
                </div>
              )}
            </div>
          )}

          {renderExtraDetails && renderExtraDetails(currentExercise, currentIndex)}

          {/* 10. FINISH DAY WORKOUT CTA (clear of bottom nav) */}
          {onCompleteWorkout && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsFullscreenFocus(false);
                  onCompleteWorkout();
                }}
                className={`w-full min-h-[50px] px-6 py-3.5 rounded-2xl text-xs sm:text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer touch-manipulation shadow-lg active:scale-[0.99] ${
                  isWorkoutCompleted
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                    : "bg-[#E10600] hover:bg-[#C40500] text-white"
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{isWorkoutCompleted ? "Workout Completed" : completeWorkoutLabel}</span>
              </button>
            </div>
          )}
        </div>
      </div>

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
              exerciseName: effectiveCardioAssignment.notes || `${effectiveCardioAssignment.sport.toUpperCase()} Cardio`,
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
    </div>
  );
}

export default SequentialWorkoutPlayer;
