import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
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
  Wrench
} from "lucide-react";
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
  programId?: string;
  dayNumber?: number;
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
  programId,
  dayNumber
}: SequentialWorkoutPlayerProps<T>) {
  const { startGuidedWorkout, globalTimerSettings } = useWorkoutTimer();
  const safeExercises = Array.isArray(exercises) ? exercises : [];
  const totalExercises = safeExercises.length;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const [playerState, setPlayerState] = useState<WorkoutPlayerState>(() =>
    createWorkoutPlayerState(totalExercises, activeIndex ?? 0)
  );
  const [isFullscreenFocus, setIsFullscreenFocus] = useState<boolean>(defaultFocusMode);

  // All expandable guidance & secondary accordions start collapsed and reset on every exercise change
  const [showInstructionsPanel, setShowInstructionsPanel] = useState(false);
  const [showTipPanel, setShowTipPanel] = useState(false);
  const [showEquipmentPanel, setShowEquipmentPanel] = useState(false);
  const [showModificationsPanel, setShowModificationsPanel] = useState(false);
  const [showExtraInfoPanel, setShowExtraInfoPanel] = useState(false);

  const resetAccordionPanels = () => {
    setShowInstructionsPanel(false);
    setShowTipPanel(false);
    setShowEquipmentPanel(false);
    setShowModificationsPanel(false);
    setShowExtraInfoPanel(false);
  };

  // Reset accordion panels whenever workout index or workoutKey changes
  useEffect(() => {
    resetAccordionPanels();
  }, [playerState.currentIndex, workoutKey]);

  // Reset to Exercise 1 whenever the workoutKey (day, program, track, or tab) changes
  useEffect(() => {
    setPlayerState(createWorkoutPlayerState(totalExercises, 0));
    resetAccordionPanels();
    if (onActiveIndexChange) {
      onActiveIndexChange(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workoutKey]);

  // Keep totalExercises synced safely if drills are dynamically updated without forcing index out of bounds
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

  // Lock body scroll only when user opens full distraction-free workout overlay
  useEffect(() => {
    if (!isFullscreenFocus) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isFullscreenFocus]);

  // Sync external controlled index if parent updates it explicitly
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

  if (totalExercises === 0) {
    return (
      <div
        ref={containerRef}
        className="relative z-10 bg-white dark:bg-neutral-950 text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-6 sm:p-10 text-center space-y-4 w-full max-w-full overflow-hidden shadow-lg"
      >
        <div className="flex justify-center">
          <Logo size="md" showFullEmblemOnly />
        </div>
        <h3 className="text-base sm:text-lg font-black uppercase tracking-tight text-[#E10600]">
          {emptyTitle}
        </h3>
        <p className="text-xs sm:text-sm text-[#666666] dark:text-[#BDBDBD] max-w-md mx-auto leading-relaxed">
          {emptyMessage}
        </p>
      </div>
    );
  }

  // Section H: Workout Completion Screen after final exercise
  if (playerState.isCompletedView) {
    return (
      <div
        ref={containerRef}
        data-testid="workout-player-completion"
        className={`${
          isFullscreenFocus
            ? "fixed inset-0 z-[70] overflow-y-auto flex flex-col justify-center p-4 sm:p-8"
            : "relative z-10 scroll-mt-[calc(var(--afh-header-h,4rem)+0.75rem)] mb-20 md:mb-2 rounded-3xl p-6 sm:p-10 border border-[#E5E5E5] dark:border-[#303030] shadow-2xl"
        } bg-white dark:bg-neutral-950 text-[#171717] dark:text-white w-full max-w-full min-w-0 overflow-hidden space-y-6`}
      >
        <div className="max-w-3xl mx-auto w-full space-y-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD]">
              <span className="text-[#E53935]">Workout Complete</span>
              <span className="tabular-nums">
                {totalExercises} of {totalExercises}
              </span>
            </div>
            <div className="w-full h-1.5 bg-[#E5E5E5] dark:bg-[#303030] rounded-full overflow-hidden">
              <div className="h-full bg-[#E10600] rounded-full w-full transition-all duration-300" />
            </div>
          </div>

          <div className="py-4 sm:py-6 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-[#E10600]/10 border border-[#E10600]/30 text-[#E10600] flex items-center justify-center mx-auto">
              <Trophy className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h3 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-[#171717] dark:text-white">
                {workoutTitle}
              </h3>
              <p className="text-sm text-[#666666] dark:text-[#BDBDBD] max-w-lg mx-auto leading-relaxed">
                You completed all {totalExercises}{" "}
                {totalExercises === 1 ? "exercise" : "exercises"} in sequence.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-4 border-t border-[#E5E5E5] dark:border-[#303030]">
            <button
              type="button"
              onClick={handlePrevious}
              className="min-h-[48px] px-5 py-3 rounded-2xl border border-[#E5E5E5] dark:border-[#303030] bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#EAEAEA] dark:hover:bg-[#1C1C1C] text-[#171717] dark:text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer touch-manipulation"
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
              className="min-h-[48px] px-6 py-3 rounded-2xl border border-[#E5E5E5] dark:border-[#303030] bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#EAEAEA] dark:hover:bg-[#1C1C1C] text-[#171717] dark:text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer touch-manipulation"
            >
              <RotateCcw className="w-4 h-4 text-[#E53935]" />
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

  const resolvedRestLabel = (() => {
    const resolvedCat = normalizeCategoryId(programCategory || subtitle || workoutTitle);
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
    const resolvedCat = normalizeCategoryId(programCategory || subtitle || workoutTitle);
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
    ...(Array.isArray(currentExercise.commonMistakes)
      ? currentExercise.commonMistakes.map((m) => `Avoid: ${m}`)
      : []),
    ...(Array.isArray(currentExercise.safetyTips)
      ? currentExercise.safetyTips.map((s) => `Safety: ${s}`)
      : []),
    ...(currentExercise.notes ? [`Note: ${currentExercise.notes}`] : [])
  ];

  const difficultyLabel = (currentExercise.difficulty || "ALL LEVELS").toUpperCase();

  return (
    <div
      ref={containerRef}
      data-testid="sequential-workout-player"
      className={`${
        isFullscreenFocus
          ? "fixed inset-0 z-[70] overflow-y-auto p-3 sm:p-6 flex flex-col items-center"
          : "relative z-10 scroll-mt-[calc(var(--afh-header-h,4rem)+0.75rem)] mb-20 md:mb-2 rounded-2xl border border-[#E5E5E5] dark:border-[#303030] shadow-2xl"
      } bg-white dark:bg-neutral-950 text-[#171717] dark:text-white w-full max-w-full min-w-0`}
    >
      <div className={isFullscreenFocus ? "w-full max-w-3xl my-auto rounded-2xl border border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-neutral-950 shadow-2xl overflow-hidden" : "w-full"}>
        {/* Section A: Compact Header — Exercise Name, Muscle Group, Count, Focus Toggle */}
        <div className="px-3 pt-3 pb-2.5 sm:px-5 sm:pt-4 sm:pb-3 space-y-2">
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#E5E5E5] dark:border-[#303030]">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="w-6 h-6 rounded-md bg-[#E10600]/12 border border-[#E10600]/40 text-[#E53935] flex items-center justify-center shrink-0">
                <Calendar className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] sm:text-xs font-mono font-black uppercase tracking-wider text-[#E53935] tabular-nums whitespace-nowrap truncate">
                  {currentIndex + 1} of {totalExercises}
                </div>
                <div className="text-[10px] sm:text-[11px] text-[#666666] dark:text-[#BDBDBD] font-semibold truncate">
                  {currentExercise.sectionLabel || subtitle || workoutTitle}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono font-black uppercase text-[#171717] dark:text-white px-2 py-0.5 rounded-lg bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030]">
                <BarChart3 className="w-3 h-3 text-[#D4AF37]" />
                <span>{difficultyLabel}</span>
              </span>
              <span className="px-2 py-0.5 rounded-full border border-[#D4AF37]/70 bg-[#0A0A0A] text-[#D4AF37] text-[10px] sm:text-[11px] font-mono font-black tabular-nums">
                {progressPercent}%
              </span>
              <button
                type="button"
                onClick={() => setIsFullscreenFocus((v) => !v)}
                aria-label={isFullscreenFocus ? "Exit focused workout view" : "Expand focused workout view"}
                title={isFullscreenFocus ? "Exit Focus Mode" : "Distraction-Free Focus Mode"}
                className="min-w-[36px] min-h-[36px] px-2 rounded-lg bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600] text-[#171717] dark:text-white flex items-center justify-center cursor-pointer transition"
              >
                {isFullscreenFocus ? (
                  <Minimize2 className="w-3.5 h-3.5 text-[#E10600]" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                )}
              </button>
            </div>
          </div>

          <div className="w-full space-y-1.5">
            <h3 className="w-full text-base sm:text-xl font-black uppercase tracking-tight text-[#171717] dark:text-white leading-tight break-words">
              {displayName}
            </h3>
            {(muscleLabel || renderHeaderActions) && (
              <div className="w-full flex items-center justify-between gap-2 flex-wrap">
                {muscleLabel ? (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border border-[#E10600]/60 bg-[#F7F7F7] dark:bg-[#141414] text-[10px] font-mono font-black uppercase tracking-wider text-[#171717] dark:text-white max-w-full">
                    <Dumbbell className="w-3 h-3 text-[#E53935] shrink-0" />
                    <span className="truncate">{muscleLabel}</span>
                  </div>
                ) : (
                  <span />
                )}

                {renderHeaderActions && (
                  <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                    {renderHeaderActions(currentExercise, currentIndex)}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Section B: Enlarged Horizontal GIF Area */}
        <div
          onTouchStart={handleMediaTouchStart}
          onTouchEnd={handleMediaTouchEnd}
          className="w-full bg-white dark:bg-[#141414] border-y border-[#E5E5E5] dark:border-[#303030] overflow-hidden flex items-center justify-center"
        >
          <UnifiedExerciseMedia
            key={`${currentExercise.id || displayName}-${currentIndex}`}
            exerciseId={currentExercise.id}
            exerciseName={displayName}
            mediaUrl={rawMedia}
            className="w-full h-full object-contain workout-gif-display"
            aspectRatio="showcase"
            priority={true}
            fallbackType="dumbbell"
            showInteractiveControls={true}
          />
        </div>

        {/* Section C: Workout Parameter Strip — 3 Compact Blocks */}
        {(hasSets || hasReps || hasRest) && (
          <div className="w-full bg-[#F7F7F7] dark:bg-[#141414] border-b border-[#E5E5E5] dark:border-[#303030] grid grid-cols-3 divide-x divide-[#E5E5E5] dark:divide-[#303030] overflow-hidden">
            <div className="py-2.5 px-2 text-center flex flex-col items-center justify-center">
              <div className="flex items-center justify-center gap-1">
                <Dumbbell className="w-3.5 h-3.5 text-[#666666] dark:text-[#BDBDBD] shrink-0" />
                <span className="text-sm sm:text-base font-black text-[#171717] dark:text-white font-mono tabular-nums leading-tight truncate">
                  {hasSets ? String(currentExercise.sets) : "—"}
                </span>
              </div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD] mt-0.5">
                SETS
              </span>
            </div>

            <div className="py-2.5 px-2 text-center flex flex-col items-center justify-center">
              <div className="flex items-center justify-center gap-1">
                <Repeat className="w-3.5 h-3.5 text-[#666666] dark:text-[#BDBDBD] shrink-0" />
                <span className="text-sm sm:text-base font-black text-[#171717] dark:text-white font-mono tabular-nums leading-tight truncate">
                  {hasReps ? currentExercise.reps : "—"}
                </span>
              </div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD] mt-0.5">
                REPS
              </span>
            </div>

            <div className="py-2.5 px-2 text-center flex flex-col items-center justify-center">
              <div className="flex items-center justify-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#666666] dark:text-[#BDBDBD] shrink-0" />
                <span className="text-sm sm:text-base font-black text-[#E53935] font-mono tabular-nums leading-tight truncate">
                  {resolvedRestLabel}
                </span>
              </div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD] mt-0.5">
                REST TIME
              </span>
            </div>
          </div>
        )}

        {/* Guided Timer & Automatic Rest Bar */}
        <div className="px-3 pt-2.5 sm:px-5">
          <button
            type="button"
            onClick={handleLaunchGuidedTimer}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#151515] dark:bg-[#191919] hover:bg-black dark:hover:bg-[#242424] border border-[#E10600]/55 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer shadow-sm"
          >
            <Play className="w-4 h-4 text-[#E10600] fill-current shrink-0" />
            <span>Start Guided Timer &amp; Auto-Rest</span>
          </button>
        </div>

        {/* Section D, E, G: Collapsible Guidance, Navigation, and Secondary Details */}
        <div className="px-3 py-3 sm:px-5 sm:py-4 space-y-2.5">
          {savedFormInstructions && (
            <div
              data-testid="form-instructions-box"
              className="rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1C] border border-[#E53935]/40 px-3 py-2.5 space-y-0.5"
            >
              <h4 className="text-[10px] font-mono font-black uppercase tracking-widest text-[#D4AF37]">
                {PUBLIC_INSTRUCTIONS_HEADING}
              </h4>
              <p className="text-xs text-[#171717] dark:text-white leading-snug whitespace-pre-line break-words font-medium">
                {savedFormInstructions}
              </p>
            </div>
          )}

          {/* Section D: Primary Guidance (Collapsed by Default, Opens on Click) */}
          {(instructionsList.length > 0 || currentExercise.tip) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {instructionsList.length > 0 && (
                <div className="rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={showInstructionsPanel}
                    onClick={() => setShowInstructionsPanel((prev) => !prev)}
                    className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#EAEAEA] dark:hover:bg-[#1C1C1C] transition"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <Lightbulb className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <span className="text-[10px] font-mono font-black uppercase tracking-wider text-[#B58F1D] dark:text-[#D4AF37] block">
                          How to Perform
                        </span>
                        {!showInstructionsPanel && (
                          <p className="text-[11px] text-[#666666] dark:text-neutral-300 leading-tight truncate">
                            {instructionsList[0]}
                          </p>
                        )}
                      </div>
                    </div>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-[#666666] dark:text-[#BDBDBD] shrink-0 transition-transform ${
                        showInstructionsPanel ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {showInstructionsPanel && (
                    <ol className="px-3 pb-3 pt-2 border-t border-[#E5E5E5] dark:border-[#303030] space-y-1.5 text-xs text-[#171717] dark:text-neutral-200 leading-relaxed">
                      {instructionsList.map((step, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="w-4 h-4 rounded-full bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-[#E53935] font-mono font-bold text-[9px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                            {idx + 1}
                          </span>
                          <span className="break-words">{step}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}

              {currentExercise.tip && (
                <div className="rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={showTipPanel}
                    onClick={() => setShowTipPanel((prev) => !prev)}
                    className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#EAEAEA] dark:hover:bg-[#1C1C1C] transition"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <Target className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <span className="text-[10px] font-mono font-black uppercase tracking-wider text-[#B58F1D] dark:text-[#D4AF37] block">
                          Coaching Tip
                        </span>
                        {!showTipPanel && (
                          <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] leading-tight truncate">
                            {currentExercise.tip}
                          </p>
                        )}
                      </div>
                    </div>
                    <ChevronDown
                      className={`w-3.5 h-3.5 text-[#666666] dark:text-[#BDBDBD] shrink-0 transition-transform ${
                        showTipPanel ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {showTipPanel && (
                    <div className="px-3 pb-3 pt-2 border-t border-[#E5E5E5] dark:border-[#303030] text-xs text-[#171717] dark:text-neutral-200 leading-relaxed break-words">
                      {currentExercise.tip}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section E: Navigation Controls — Previous Workout | Next Workout | Position */}
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handlePrevious}
              disabled={currentIndex === 0}
              className="min-h-[44px] px-3 sm:px-4 py-2 rounded-full border border-[#D4AF37]/60 bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#EAEAEA] dark:hover:bg-[#1C1C1C] text-[#171717] dark:text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1 transition disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer touch-manipulation"
            >
              <ChevronLeft className="w-4 h-4" />
              <span className="hidden xs:inline">Previous Workout</span>
              <span className="xs:hidden">Previous</span>
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="min-h-[44px] px-3 sm:px-6 py-2 rounded-full bg-[#E10600] hover:bg-[#C40500] active:scale-[0.99] text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-red-600/25 flex items-center justify-center gap-1.5 transition cursor-pointer touch-manipulation"
            >
              <span>NEXT WORKOUT</span>
              <ChevronRight className="w-4 h-4" />
            </button>

            <div className="min-h-[44px] px-2.5 sm:px-3 rounded-full border border-[#D4AF37]/60 bg-[#F7F7F7] dark:bg-[#141414] flex items-center justify-center gap-1 text-xs font-mono font-black text-[#171717] dark:text-white tabular-nums shrink-0 whitespace-nowrap">
              <Trophy className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>
                {currentIndex + 1} of {totalExercises}
              </span>
            </div>
          </div>

          {/* Section G: Secondary Collapsible Information (Collapsed by Default, Auto-Reset on Navigation) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
            {/* Equipment */}
            <div className="rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] overflow-hidden">
              <button
                type="button"
                aria-expanded={showEquipmentPanel}
                onClick={() => setShowEquipmentPanel((v) => !v)}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#EAEAEA] dark:hover:bg-[#1C1C1C] transition"
              >
                <span className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-[#171717] dark:text-white">
                  <Wrench className="w-3.5 h-3.5 text-[#E10600] shrink-0" />
                  <span>Equipment</span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#666666] dark:text-[#BDBDBD] transition-transform ${
                    showEquipmentPanel ? "rotate-180" : ""
                  }`}
                />
              </button>
              {showEquipmentPanel && (
                <div className="px-3 pb-3 pt-2 border-t border-[#E5E5E5] dark:border-[#303030] text-xs text-[#666666] dark:text-[#BDBDBD]">
                  {equipmentText || "Bodyweight / Standard Training Floor"}
                </div>
              )}
            </div>

            {/* Exercise Modifications */}
            <div className="rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] overflow-hidden">
              <button
                type="button"
                aria-expanded={showModificationsPanel}
                onClick={() => setShowModificationsPanel((v) => !v)}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#EAEAEA] dark:hover:bg-[#1C1C1C] transition"
              >
                <span className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-[#171717] dark:text-white">
                  <Sliders className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                  <span>Exercise Modifications</span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#666666] dark:text-[#BDBDBD] transition-transform ${
                    showModificationsPanel ? "rotate-180" : ""
                  }`}
                />
              </button>
              {showModificationsPanel && (
                <div className="px-3 pb-3 pt-2 border-t border-[#E5E5E5] dark:border-[#303030] text-xs text-[#666666] dark:text-[#BDBDBD] space-y-1">
                  {modificationItems.length > 0 ? (
                    modificationItems.map((line, i) => <p key={i}>{line}</p>)
                  ) : (
                    <p>Adjust tempo, reduce load, or narrow range of motion as needed.</p>
                  )}
                </div>
              )}
            </div>

            {/* Additional Coaching Information */}
            <div className="rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] overflow-hidden">
              <button
                type="button"
                aria-expanded={showExtraInfoPanel}
                onClick={() => setShowExtraInfoPanel((v) => !v)}
                className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#EAEAEA] dark:hover:bg-[#1C1C1C] transition"
              >
                <span className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-[#171717] dark:text-white">
                  <Info className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  <span>Additional Coaching Information</span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-[#666666] dark:text-[#BDBDBD] transition-transform ${
                    showExtraInfoPanel ? "rotate-180" : ""
                  }`}
                />
              </button>
              {showExtraInfoPanel && (
                <div className="px-3 pb-3 pt-2 border-t border-[#E5E5E5] dark:border-[#303030] text-xs text-[#666666] dark:text-[#BDBDBD] space-y-1">
                  {additionalInfoItems.length > 0 ? (
                    additionalInfoItems.map((line, i) => <p key={i}>{line}</p>)
                  ) : (
                    <p>Inhale during the lowering phase, exhale powerfully on concentric effort.</p>
                  )}
                </div>
              )}
            </div>
          </div>

          {renderExtraDetails && renderExtraDetails(currentExercise, currentIndex)}
        </div>
      </div>
    </div>
  );
}

export default SequentialWorkoutPlayer;
