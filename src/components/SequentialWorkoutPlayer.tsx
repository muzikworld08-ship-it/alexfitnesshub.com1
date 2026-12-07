import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  RotateCcw,
  Trophy
} from "lucide-react";
import { UnifiedExerciseMedia } from "./UnifiedExerciseMedia";
import { CloudSyncStatusBadge } from "./CloudSyncStatusBadge";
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

  const [playerState, setPlayerState] = useState<WorkoutPlayerState>(() =>
    createWorkoutPlayerState(totalExercises, activeIndex ?? 0)
  );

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

  const progressPercent = useMemo(
    () => getWorkoutPlayerProgressPercent(playerState),
    [playerState]
  );

  if (totalExercises === 0) {
    return (
      <div
        ref={containerRef}
        className="bg-neutral-950 text-white border border-neutral-800 rounded-3xl p-6 sm:p-10 text-center space-y-3 w-full max-w-full overflow-hidden"
      >
        <div className="w-12 h-12 rounded-2xl bg-neutral-900 border border-neutral-800 flex items-center justify-center mx-auto">
          <Dumbbell className="w-6 h-6 text-[#E53935]" />
        </div>
        <h3 className="text-base sm:text-lg font-black uppercase tracking-tight text-white">
          {emptyTitle}
        </h3>
        <p className="text-xs sm:text-sm text-neutral-400 max-w-md mx-auto leading-relaxed">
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
        className="bg-neutral-950 text-white border border-neutral-800 rounded-3xl p-6 sm:p-10 shadow-2xl w-full max-w-full min-w-0 overflow-hidden space-y-6"
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-mono font-bold uppercase tracking-wider text-neutral-400">
            <span className="text-[#E53935]">Workout Complete</span>
            <span className="tabular-nums">
              {totalExercises} / {totalExercises} Exercises
            </span>
          </div>
          <div className="w-full h-1.5 bg-neutral-800 rounded-full overflow-hidden">
            <div className="h-full bg-[#E53935] rounded-full w-full transition-all duration-300" />
          </div>
        </div>

        <div className="py-4 sm:py-6 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-[#E53935]/15 border border-[#E53935]/30 text-[#E53935] flex items-center justify-center mx-auto">
            <Trophy className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <h3 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-white">
              {workoutTitle}
            </h3>
            <p className="text-sm text-neutral-300 max-w-lg mx-auto leading-relaxed">
              You have reviewed all {totalExercises}{" "}
              {totalExercises === 1 ? "exercise" : "exercises"} in sequence.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-4 border-t border-neutral-800">
          <button
            type="button"
            onClick={handlePrevious}
            className="min-h-[48px] px-5 py-3 rounded-2xl border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer touch-manipulation"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous</span>
          </button>

          <button
            type="button"
            onClick={handleReturnToSummary}
            className="min-h-[48px] px-6 py-3 rounded-2xl border border-neutral-600 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer touch-manipulation"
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
                  : "bg-[#E53935] hover:bg-[#D32F2F] text-white"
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

  return (
    <div
      ref={containerRef}
      data-testid="sequential-workout-player"
      className="bg-neutral-950 text-white border border-neutral-800 rounded-3xl p-4 sm:p-6 lg:p-8 shadow-2xl w-full max-w-full min-w-0 overflow-hidden space-y-5 sm:space-y-6"
    >
      {/* Top Bar: Exercise Number, Title & Progress Indicator */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-wider">
              <span className="text-[#E53935] tabular-nums">
                Exercise {String(currentIndex + 1).padStart(2, "0")} of{" "}
                {String(totalExercises).padStart(2, "0")}
              </span>
              {currentExercise.sectionLabel && (
                <>
                  <span className="text-neutral-600">/</span>
                  <span className="text-neutral-300 truncate">
                    {currentExercise.sectionLabel}
                  </span>
                </>
              )}
              {subtitle && !currentExercise.sectionLabel && (
                <>
                  <span className="text-neutral-600">/</span>
                  <span className="text-neutral-400 truncate">{subtitle}</span>
                </>
              )}
            </div>
            <p className="text-xs text-neutral-400 font-semibold truncate mt-0.5">
              {workoutTitle}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <CloudSyncStatusBadge compact />
            {renderHeaderActions && renderHeaderActions(currentExercise, currentIndex)}
          </div>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400 tabular-nums">
            <span>Progress</span>
            <span className="text-[#D4AF37] font-bold">{progressPercent}%</span>
          </div>
          <div className="w-full h-1.5 bg-neutral-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#E53935] rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Exercise Title & Target Muscle Group */}
      <div className="space-y-1.5 border-t border-neutral-800/90 pt-4">
        <h3 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-white break-words leading-snug">
          {displayName}
        </h3>
        {muscleLabel && (
          <p className="text-xs font-mono font-bold uppercase tracking-wider text-[#D4AF37]">
            Target Muscle: <span className="text-neutral-200">{muscleLabel}</span>
          </p>
        )}
      </div>

      {/* Large Responsive Aspect-Preserved Media Stage */}
      <div className="w-full rounded-[18px] bg-[#111] border border-neutral-800 overflow-hidden flex items-center justify-center p-1 sm:p-2 min-h-[280px] sm:min-h-[380px] lg:min-h-[440px]">
        <UnifiedExerciseMedia
          key={`${currentExercise.id || displayName}-${currentIndex}`}
          exerciseId={currentExercise.id}
          exerciseName={displayName}
          mediaUrl={rawMedia}
          className="w-full min-h-[270px] sm:min-h-[370px] lg:min-h-[430px] max-h-[62vh] object-contain workout-gif-display"
          priority={true}
          fallbackType="dumbbell"
          showInteractiveControls={true}
        />
      </div>

      {/* Admin-Managed Verbatim Form & Equipment Instructions */}
      {savedFormInstructions && (
        <div
          data-testid="form-instructions-box"
          className="rounded-2xl bg-[#121216] border border-[#E53935]/40 p-4 sm:p-5 space-y-2"
        >
          <h4 className="text-[11px] font-mono font-black uppercase tracking-widest text-[#D4AF37]">
            {PUBLIC_INSTRUCTIONS_HEADING}
          </h4>
          <p className="text-xs sm:text-sm text-white leading-relaxed whitespace-pre-line break-words font-medium">
            {savedFormInstructions}
          </p>
        </div>
      )}

      {/* Sets, Repetitions, and Rest Duration */}
      {(hasSets || hasReps || hasRest) && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {hasSets && (
            <div className="p-3.5 rounded-2xl bg-neutral-900 border border-neutral-800 text-center sm:text-left">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400 block">
                Sets
              </span>
              <span className="text-sm sm:text-base font-black text-white font-mono tabular-nums mt-0.5 block">
                {String(currentExercise.sets)}
              </span>
            </div>
          )}

          {hasReps && (
            <div className="p-3.5 rounded-2xl bg-neutral-900 border border-neutral-800 text-center sm:text-left">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400 block">
                Repetitions / Target
              </span>
              <span className="text-sm sm:text-base font-black text-white font-mono tabular-nums mt-0.5 block">
                {currentExercise.reps}
              </span>
            </div>
          )}

          {hasRest && (
            <div className="p-3.5 rounded-2xl bg-neutral-900 border border-neutral-800 text-center sm:text-left">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400 block">
                Rest Duration
              </span>
              <span className="text-sm sm:text-base font-black text-[#E53935] font-mono tabular-nums mt-0.5 block">
                {currentExercise.rest}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Instructions & Training Tip */}
      {(instructionsList.length > 0 || currentExercise.tip) && (
        <div className="space-y-3 bg-neutral-900/70 border border-neutral-800 rounded-2xl p-4 sm:p-5">
          {instructionsList.length > 0 && (
            <div className="space-y-2">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-400 block">
                Exercise Instructions
              </span>
              {instructionsList.length === 1 ? (
                <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed break-words">
                  {instructionsList[0]}
                </p>
              ) : (
                <ol className="space-y-2 text-xs sm:text-sm text-neutral-200 leading-relaxed">
                  {instructionsList.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="w-5 h-5 rounded-full bg-neutral-800 border border-neutral-700 text-[#E53935] font-mono font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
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
            <div
              className={`${
                instructionsList.length > 0 ? "pt-3 border-t border-neutral-800" : ""
              } space-y-1`}
            >
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#E53935] block">
                Training Tip
              </span>
              <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed break-words">
                {currentExercise.tip}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Optional Program-Specific Callouts (e.g. Safety Tip, Mistake, Equipment) */}
      {renderExtraDetails && renderExtraDetails(currentExercise, currentIndex)}

      {/* Bottom Previous / Next Navigation Bar */}
      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t border-neutral-800">
        <button
          type="button"
          onClick={handlePrevious}
          disabled={currentIndex === 0}
          className="min-h-[48px] px-5 py-3 rounded-2xl border border-neutral-700 bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer touch-manipulation"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Previous</span>
        </button>

        <div className="text-center text-xs font-mono text-neutral-400 tabular-nums py-1">
          {currentIndex + 1} / {totalExercises}
        </div>

        <button
          type="button"
          onClick={handleNext}
          className="min-h-[48px] px-6 py-3 rounded-2xl bg-[#E53935] hover:bg-[#D32F2F] active:scale-[0.99] text-white text-xs sm:text-sm font-black uppercase tracking-wider shadow-lg shadow-red-600/20 flex items-center justify-center gap-2 transition cursor-pointer touch-manipulation"
        >
          <span>NEXT WORKOUT</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export default SequentialWorkoutPlayer;
