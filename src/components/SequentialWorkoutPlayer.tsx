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

  const progressPercent = useMemo(
    () => getWorkoutPlayerProgressPercent(playerState),
    [playerState]
  );

  if (totalExercises === 0) {
    return (
      <div
        ref={containerRef}
        className="relative z-10 bg-neutral-950 text-white border border-neutral-800 rounded-3xl p-6 sm:p-10 text-center space-y-3 w-full max-w-full overflow-hidden"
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
        className="relative z-10 bg-neutral-950 text-white border border-neutral-800 rounded-3xl p-6 sm:p-10 shadow-2xl w-full max-w-full min-w-0 overflow-hidden space-y-6"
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

  const difficultyLabel = (currentExercise.difficulty || "ALL LEVELS").toUpperCase();

  return (
    <div
      ref={containerRef}
      data-testid="sequential-workout-player"
      className="relative z-10 bg-neutral-950 text-white border border-neutral-800 rounded-2xl p-2.5 sm:p-4 shadow-2xl w-full max-w-full min-w-0 overflow-hidden space-y-2"
    >
      {/* Top Meta Bar: Exercise Counter, Difficulty & % Badge */}
      <div className="flex items-center justify-between gap-2 pb-1 border-b border-neutral-800/80">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-6 h-6 rounded-md bg-[#E53935]/15 border border-[#E53935]/40 text-[#E53935] flex items-center justify-center shrink-0">
            <Calendar className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] sm:text-xs font-mono font-black uppercase tracking-wider text-[#E53935] tabular-nums whitespace-nowrap truncate">
              EXERCISE {String(currentIndex + 1).padStart(2, "0")} OF {String(totalExercises).padStart(2, "0")}
            </div>
            <div className="text-[10px] sm:text-[11px] text-neutral-400 font-semibold truncate">
              {currentExercise.sectionLabel || subtitle || workoutTitle}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono font-black uppercase text-neutral-200 px-2 py-0.5 rounded-lg bg-[#16161B] border border-neutral-800">
            <BarChart3 className="w-3 h-3 text-[#D4AF37]" />
            <span>{difficultyLabel}</span>
          </span>
          <span className="px-2 py-0.5 rounded-full border border-[#D4AF37]/70 bg-black text-[#D4AF37] text-[10px] sm:text-[11px] font-mono font-black tabular-nums">
            {progressPercent}%
          </span>
        </div>
      </div>

      {/* Full-Width Horizontal Exercise Name + Target Muscle & Actions Strip */}
      <div className="w-full space-y-1.5">
        <h3 className="w-full text-base sm:text-xl font-black uppercase tracking-tight text-white leading-tight break-words">
          {displayName}
        </h3>
        {(muscleLabel || renderHeaderActions) && (
          <div className="w-full flex items-center justify-between gap-2 flex-wrap">
            {muscleLabel ? (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border border-[#E53935]/70 bg-[#16161B] text-[10px] font-mono font-black uppercase tracking-wider text-white max-w-full">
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

      {/* Compact Horizontal 16:9 Aspect-Preserved Media Showcase */}
      <div className="w-full aspect-video max-h-[185px] sm:max-h-[270px] lg:max-h-[320px] rounded-xl bg-[#111] border border-neutral-800 ring-1 ring-[#D4AF37]/30 overflow-hidden flex items-center justify-center">
        <UnifiedExerciseMedia
          key={`${currentExercise.id || displayName}-${currentIndex}`}
          exerciseId={currentExercise.id}
          exerciseName={displayName}
          mediaUrl={rawMedia}
          className="w-full h-full object-contain workout-gif-display"
          aspectRatio="16/9"
          priority={true}
          fallbackType="dumbbell"
          showInteractiveControls={true}
        />
      </div>

      {/* Unified 3-Segment Horizontal Sets / Reps / Rest Strip with Red Dividers */}
      {(hasSets || hasReps || hasRest) && (
        <div className="rounded-xl bg-[#16161B] border border-neutral-800 grid grid-cols-3 divide-x divide-[#E53935]/70 overflow-hidden">
          <div className="py-1.5 px-1.5 text-center flex flex-col items-center justify-center">
            <div className="flex items-center justify-center gap-1">
              <Dumbbell className="w-3 h-3 text-neutral-300 shrink-0" />
              <span className="text-xs sm:text-sm font-black text-white font-mono tabular-nums leading-tight truncate">
                {hasSets ? String(currentExercise.sets) : "—"}
              </span>
            </div>
            <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-neutral-400">
              SETS
            </span>
          </div>

          <div className="py-1.5 px-1.5 text-center flex flex-col items-center justify-center">
            <div className="flex items-center justify-center gap-1">
              <Repeat className="w-3 h-3 text-neutral-300 shrink-0" />
              <span className="text-xs sm:text-sm font-black text-white font-mono tabular-nums leading-tight truncate">
                {hasReps ? currentExercise.reps : "—"}
              </span>
            </div>
            <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-neutral-400">
              REPS
            </span>
          </div>

          <div className="py-1.5 px-1.5 text-center flex flex-col items-center justify-center">
            <div className="flex items-center justify-center gap-1">
              <Clock className="w-3 h-3 text-neutral-300 shrink-0" />
              <span className="text-xs sm:text-sm font-black text-[#E53935] font-mono tabular-nums leading-tight truncate">
                {hasRest ? currentExercise.rest : "—"}
              </span>
            </div>
            <span className="text-[9px] font-mono font-bold uppercase tracking-wider text-neutral-400">
              REST
            </span>
          </div>
        </div>
      )}

      {/* Admin-Managed Verbatim Form & Equipment Instructions (Visible Directly Below GIF/Metrics) */}
      {savedFormInstructions && (
        <div
          data-testid="form-instructions-box"
          className="rounded-xl bg-[#121216] border border-[#E53935]/40 px-2.5 py-2 space-y-0.5"
        >
          <h4 className="text-[10px] font-mono font-black uppercase tracking-widest text-[#D4AF37]">
            {PUBLIC_INSTRUCTIONS_HEADING}
          </h4>
          <p className="text-xs text-white leading-snug whitespace-pre-line break-words font-medium">
            {savedFormInstructions}
          </p>
        </div>
      )}

      {/* Compact Collapsible HOW TO PERFORM & COACHING TIP Rows (Zero Mobile Bloat) */}
      {(instructionsList.length > 0 || currentExercise.tip) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {instructionsList.length > 0 && (
            <div className="rounded-xl bg-[#16161B] border border-neutral-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowInstructionsPanel((prev) => !prev)}
                className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-neutral-900/60 transition"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Lightbulb className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[9px] font-mono font-black uppercase tracking-wider text-[#D4AF37] block">
                      HOW TO PERFORM
                    </span>
                    <p className={`text-[11px] text-neutral-200 leading-tight break-words ${showInstructionsPanel ? "" : "truncate"}`}>
                      {instructionsList[0]}
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-neutral-400 shrink-0 transition-transform ${
                    showInstructionsPanel ? "rotate-180" : ""
                  }`}
                />
              </button>

              {showInstructionsPanel && instructionsList.length > 1 && (
                <ol className="px-2.5 pb-2 pt-1 border-t border-neutral-800/80 space-y-1 text-[11px] text-neutral-200 leading-snug">
                  {instructionsList.slice(1).map((step, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="w-4 h-4 rounded-full bg-neutral-800 border border-neutral-700 text-[#E53935] font-mono font-bold text-[9px] flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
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
            <div className="rounded-xl bg-[#16161B] border border-neutral-800 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowTipPanel((prev) => !prev)}
                className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-neutral-900/60 transition"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Target className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[9px] font-mono font-black uppercase tracking-wider text-[#D4AF37] block">
                      COACHING TIP
                    </span>
                    <p className={`text-[11px] text-neutral-300 leading-tight break-words ${showTipPanel ? "" : "truncate"}`}>
                      {currentExercise.tip}
                    </p>
                  </div>
                </div>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-neutral-400 shrink-0 transition-transform ${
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
          className="min-h-[40px] px-3 sm:px-4 py-1.5 rounded-full border border-[#D4AF37]/60 bg-[#16161B] hover:bg-neutral-800 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1 transition disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer touch-manipulation"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Previous</span>
        </button>

        <button
          type="button"
          onClick={handleNext}
          className="min-h-[40px] px-3 sm:px-6 py-1.5 rounded-full bg-[#E53935] hover:bg-[#D32F2F] active:scale-[0.99] text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-red-600/25 flex items-center justify-center gap-1.5 transition cursor-pointer touch-manipulation"
        >
          <span>NEXT WORKOUT</span>
          <ChevronRight className="w-4 h-4" />
        </button>

        <div className="min-h-[40px] px-2.5 sm:px-3 rounded-full border border-[#D4AF37]/60 bg-[#16161B] flex items-center justify-center gap-1 text-xs font-mono font-black text-white tabular-nums shrink-0">
          <Trophy className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span>
            {currentIndex + 1}/{totalExercises}
          </span>
        </div>
      </div>

      {/* Optional Program-Specific Callouts (e.g. Safety Tip, Mistake, Equipment) */}
      {renderExtraDetails && renderExtraDetails(currentExercise, currentIndex)}
    </div>
  );
}

export default SequentialWorkoutPlayer;
