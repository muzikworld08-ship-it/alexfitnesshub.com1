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
  Lightbulb,
  Repeat,
  RotateCcw,
  Target,
  Trophy
} from "lucide-react";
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
  renderExtraDetails
}: SequentialWorkoutPlayerProps<T>) {
  const safeExercises = Array.isArray(exercises) ? exercises : [];
  const totalExercises = safeExercises.length;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const [playerState, setPlayerState] = useState<WorkoutPlayerState>(() =>
    createWorkoutPlayerState(totalExercises, activeIndex ?? 0)
  );
  const [showInstructionsPanel, setShowInstructionsPanel] = useState(false);
  const [showTipPanel, setShowTipPanel] = useState(false);

  // Reset to Exercise 1 whenever the workoutKey (day, program, track, or tab) changes
  useEffect(() => {
    setPlayerState(createWorkoutPlayerState(totalExercises, 0));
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
    if (typeof window === "undefined" || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.top < 0 || rect.top > window.innerHeight * 0.45) {
      containerRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  const handlePrevious = () => {
    const next = goToPreviousWorkoutExercise(playerState);
    setPlayerState(next);
    if (onActiveIndexChange) {
      onActiveIndexChange(next.currentIndex);
    }
    scrollPlayerIntoView();
  };

  const handleNext = () => {
    const next = goToNextWorkoutExercise(playerState);
    setPlayerState(next);
    if (!next.isCompletedView && onActiveIndexChange) {
      onActiveIndexChange(next.currentIndex);
    }
    scrollPlayerIntoView();
  };

  const handleReturnToSummary = () => {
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

  // Workout Completion Screen after final exercise
  if (playerState.isCompletedView) {
    return (
      <div
        ref={containerRef}
        data-testid="workout-player-completion"
        className="relative z-10 bg-white dark:bg-neutral-950 text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-6 sm:p-10 shadow-2xl w-full max-w-full min-w-0 overflow-hidden space-y-6"
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-mono font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD]">
            <span className="text-[#E53935]">Workout Complete</span>
            <span className="tabular-nums">
              {totalExercises} / {totalExercises} Exercises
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
              You have reviewed all {totalExercises}{" "}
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
            <span>Previous</span>
          </button>

          <button
            type="button"
            onClick={handleReturnToSummary}
            className="min-h-[48px] px-6 py-3 rounded-2xl border border-[#E5E5E5] dark:border-[#303030] bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#EAEAEA] dark:hover:bg-[#1C1C1C] text-[#171717] dark:text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer touch-manipulation"
          >
            <RotateCcw className="w-4 h-4 text-[#E53935]" />
            <span>Return to Workout Summary</span>
          </button>

          {onCompleteWorkout && (
            <button
              type="button"
              onClick={onCompleteWorkout}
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
    currentExercise.rest !== undefined &&
    currentExercise.rest !== null &&
    String(currentExercise.rest).trim() !== "";

  const difficultyLabel = (currentExercise.difficulty || "ALL LEVELS").toUpperCase();

  return (
    <div
      ref={containerRef}
      data-testid="sequential-workout-player"
      className="relative z-10 bg-white dark:bg-neutral-950 text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-[#303030] rounded-2xl shadow-2xl w-full max-w-full min-w-0 overflow-hidden"
    >
      {/* Top Meta + Exercise Title Block */}
      <div className="px-3 pt-3 pb-2.5 sm:px-5 sm:pt-4 sm:pb-3 space-y-2">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#E5E5E5] dark:border-[#303030]">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="w-6 h-6 rounded-md bg-[#E10600]/12 border border-[#E10600]/40 text-[#E53935] flex items-center justify-center shrink-0">
              <Calendar className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] sm:text-xs font-mono font-black uppercase tracking-wider text-[#E53935] tabular-nums whitespace-nowrap truncate">
                EXERCISE {String(currentIndex + 1).padStart(2, "0")} OF {String(totalExercises).padStart(2, "0")}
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

      {/* ENLARGED FULL-WIDTH (100%) ASPECT-PRESERVED GIF SHOWCASE — ZERO INTERNAL PADDING OR CLIPPING */}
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

      {/* Unified Full-Width 3-Segment Sets / Reps / Rest Strip Directly Beneath Enlarged GIF */}
      {(hasSets || hasReps || hasRest) && (
        <div className="w-full bg-[#F7F7F7] dark:bg-[#141414] border-b border-[#E5E5E5] dark:border-[#303030] grid grid-cols-3 divide-x divide-[#E53935]/70 overflow-hidden">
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
                {hasRest ? currentExercise.rest : "—"}
              </span>
            </div>
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD] mt-0.5">
              REST
            </span>
          </div>
        </div>
      )}

      {/* Lower Controls, Instructions & Coaching Details */}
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

        {(instructionsList.length > 0 || currentExercise.tip) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {instructionsList.length > 0 && (
              <div className="rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowInstructionsPanel((prev) => !prev)}
                  className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#EAEAEA] dark:hover:bg-[#1C1C1C] transition"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <Lightbulb className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <span className="text-[9px] font-mono font-black uppercase tracking-wider text-[#D4AF37] block">
                        HOW TO PERFORM
                      </span>
                      <p className={`text-[11px] text-[#171717] dark:text-neutral-200 leading-tight break-words ${showInstructionsPanel ? "" : "truncate"}`}>
                        {instructionsList[0]}
                      </p>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#666666] dark:text-[#BDBDBD] shrink-0 transition-transform ${
                      showInstructionsPanel ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {showInstructionsPanel && instructionsList.length > 1 && (
                  <ol className="px-3 pb-2.5 pt-1.5 border-t border-[#E5E5E5] dark:border-[#303030] space-y-1.5 text-[11px] text-[#171717] dark:text-neutral-200 leading-snug">
                    {instructionsList.slice(1).map((step, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="w-4 h-4 rounded-full bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-[#E53935] font-mono font-bold text-[9px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                          {idx + 2}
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
                  onClick={() => setShowTipPanel((prev) => !prev)}
                  className="w-full min-h-[44px] px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#EAEAEA] dark:hover:bg-[#1C1C1C] transition"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <Target className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <span className="text-[9px] font-mono font-black uppercase tracking-wider text-[#D4AF37] block">
                        COACHING TIP
                      </span>
                      <p className={`text-[11px] text-[#666666] dark:text-[#BDBDBD] leading-tight break-words ${showTipPanel ? "" : "truncate"}`}>
                        {currentExercise.tip}
                      </p>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#666666] dark:text-[#BDBDBD] shrink-0 transition-transform ${
                      showTipPanel ? "rotate-180" : ""
                    }`}
                  />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Single-Row Bottom Action Bar: PREV | NEXT WORKOUT | Trophy Progress */}
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handlePrevious}
            disabled={currentIndex === 0}
            className="min-h-[44px] px-3 sm:px-4 py-2 rounded-full border border-[#D4AF37]/60 bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#EAEAEA] dark:hover:bg-[#1C1C1C] text-[#171717] dark:text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1 transition disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer touch-manipulation"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous</span>
          </button>

          <button
            type="button"
            onClick={handleNext}
            className="min-h-[44px] px-3 sm:px-6 py-2 rounded-full bg-[#E10600] hover:bg-[#C40500] active:scale-[0.99] text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-red-600/25 flex items-center justify-center gap-1.5 transition cursor-pointer touch-manipulation"
          >
            <span>NEXT WORKOUT</span>
            <ChevronRight className="w-4 h-4" />
          </button>

          <div className="min-h-[44px] px-2.5 sm:px-3 rounded-full border border-[#D4AF37]/60 bg-[#F7F7F7] dark:bg-[#141414] flex items-center justify-center gap-1 text-xs font-mono font-black text-[#171717] dark:text-white tabular-nums shrink-0">
            <Trophy className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>
              {currentIndex + 1}/{totalExercises}
            </span>
          </div>
        </div>

        {renderExtraDetails && renderExtraDetails(currentExercise, currentIndex)}
      </div>
    </div>
  );
}

export default SequentialWorkoutPlayer;
