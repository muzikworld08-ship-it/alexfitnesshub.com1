import React from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
  Flame,
  Maximize2,
  Pause,
  Play,
  SkipForward,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useWorkoutTimer } from "../context/WorkoutTimerContext";
import { UnifiedExerciseMedia } from "./UnifiedExerciseMedia";
import { resolveExerciseRestSeconds } from "../services/timerSettingsService";

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const UniversalWorkoutTimer: React.FC = () => {
  const {
    guidedSession,
    guidedSecondsRemaining,
    guidedPhaseDuration,
    guidedElapsedSeconds,
    globalTimerSettings,
    soundEnabled,
    toggleSound,
    completeGuidedSet,
    toggleGuidedPause,
    skipGuidedRest,
    addGuidedRestSeconds,
    nextGuidedExercise,
    prevGuidedExercise,
    stopGuidedSession,
    setGuidedMinimized,
    setGuidedFullscreen,
  } = useWorkoutTimer();

  if (!guidedSession) return null;

  const {
    workoutTitle,
    category,
    exercises,
    currentExerciseIndex,
    currentSet,
    phase,
    isPaused,
    isMinimized,
    completedSetsCount,
    workMode,
  } = guidedSession;

  const currentExercise = exercises[currentExerciseIndex];
  const nextExerciseObj = exercises[currentExerciseIndex + 1] || null;
  const totalExercises = exercises.length;
  const targetSets = Math.max(1, Number(currentExercise?.sets) || 3);
  const resolvedRestSec = resolveExerciseRestSeconds(
    currentExercise,
    category,
    globalTimerSettings
  );

  // Circular SVG geometry
  const radius = 86;
  const circumference = 2 * Math.PI * radius;
  const isCountdownPhase =
    phase === "rest" || phase === "prep" || (phase === "work" && workMode === "countdown");
  const ratio =
    isCountdownPhase && guidedPhaseDuration > 0
      ? Math.max(0, Math.min(1, guidedSecondsRemaining / guidedPhaseDuration))
      : 1;
  const strokeDashoffset = circumference * (1 - ratio);

  const ringStrokeClass =
    phase === "rest"
      ? "stroke-[#22C55E]"
      : phase === "prep"
      ? "stroke-amber-400"
      : "stroke-[#E10600]";

  const phaseLabel = isPaused
    ? "PAUSED"
    : phase === "rest"
    ? "AUTOMATIC REST"
    : phase === "prep"
    ? "GET READY"
    : phase === "completed"
    ? "SESSION COMPLETE"
    : "ACTIVE SET";

  // ===================== MINIMIZED BAR DOCKED ABOVE MOBILE BOTTOM NAV =====================
  if (isMinimized && phase !== "completed") {
    return (
      <div
        data-testid="universal-timer-minimized-bar"
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] left-3 right-3 sm:left-auto sm:right-6 sm:w-[390px] z-40 rounded-2xl bg-white/95 dark:bg-[#151515]/95 border border-[#E5E5E5] dark:border-[#2A2A2A] shadow-2xl backdrop-blur-xl px-3.5 py-2.5 flex items-center justify-between gap-2.5"
      >
        <button
          type="button"
          onClick={() => setGuidedFullscreen(true)}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
        >
          <span
            className={`w-2.5 h-2.5 rounded-full shrink-0 ${
              isPaused
                ? "bg-amber-400"
                : phase === "rest"
                ? "bg-[#22C55E] animate-pulse"
                : "bg-[#E10600] animate-pulse"
            }`}
          />
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-black uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD] truncate">
              {phaseLabel} · Set {currentSet}/{targetSets}
            </div>
            <div className="text-xs font-black text-[#171717] dark:text-white truncate">
              {currentExercise?.name || workoutTitle}
            </div>
          </div>
          <span
            className={`font-mono text-base font-black tabular-nums shrink-0 ${
              phase === "rest" ? "text-[#22C55E]" : "text-[#E10600]"
            }`}
          >
            {isCountdownPhase
              ? formatClock(guidedSecondsRemaining)
              : formatClock(guidedElapsedSeconds)}
          </span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleGuidedPause}
            aria-label={isPaused ? "Resume timer" : "Pause timer"}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-[#F7F7F7] dark:bg-[#191919] border border-[#E5E5E5] dark:border-[#2A2A2A] text-[#171717] dark:text-white flex items-center justify-center cursor-pointer"
          >
            {isPaused ? <Play className="w-4 h-4 fill-current" /> : <Pause className="w-4 h-4" />}
          </button>

          {phase === "rest" ? (
            <button
              type="button"
              onClick={skipGuidedRest}
              className="min-h-[40px] px-3 rounded-xl bg-[#22C55E] hover:bg-emerald-600 text-white text-[11px] font-black uppercase tracking-wider whitespace-nowrap cursor-pointer"
            >
              Skip
            </button>
          ) : (
            <button
              type="button"
              onClick={completeGuidedSet}
              className="min-h-[40px] px-3 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-[11px] font-black uppercase tracking-wider whitespace-nowrap cursor-pointer"
            >
              Done Set
            </button>
          )}

          <button
            type="button"
            onClick={() => setGuidedFullscreen(true)}
            aria-label="Expand workout timer"
            className="min-w-[40px] min-h-[40px] rounded-xl bg-[#F7F7F7] dark:bg-[#191919] border border-[#E5E5E5] dark:border-[#2A2A2A] text-[#171717] dark:text-white flex items-center justify-center cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // ===================== FULLSCREEN FOCUS MODE =====================
  return (
    <div
      data-testid="universal-workout-timer-fullscreen"
      role="dialog"
      aria-label="Universal Workout & Rest Timer"
      className="fixed inset-0 z-[80] bg-[#F7F7F7] dark:bg-[#080808] text-[#171717] dark:text-white flex flex-col overflow-y-auto"
      style={{
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      {/* Top Bar */}
      <header className="px-4 py-3 border-b border-[#E5E5E5] dark:border-[#2A2A2A] bg-white dark:bg-[#151515] flex items-center justify-between gap-3 shrink-0">
        <button
          type="button"
          onClick={() => setGuidedMinimized(true)}
          aria-label="Minimize timer"
          className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#191919] border border-[#E5E5E5] dark:border-[#2A2A2A] text-[#171717] dark:text-white inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer"
        >
          <ChevronDown className="w-4 h-4" />
          <span className="hidden sm:inline">Minimize</span>
        </button>

        <div className="min-w-0 flex-1 text-center">
          <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#E10600] truncate">
            {workoutTitle}
          </div>
          <div className="text-xs font-bold text-[#666666] dark:text-[#BDBDBD] tabular-nums">
            Exercise {currentExerciseIndex + 1} of {totalExercises} · Elapsed{" "}
            {formatClock(guidedElapsedSeconds)}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundEnabled ? "Mute timer alerts" : "Enable timer alerts"}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F7F7F7] dark:bg-[#191919] border border-[#E5E5E5] dark:border-[#2A2A2A] text-[#171717] dark:text-white flex items-center justify-center cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-[#666666]" />}
          </button>

          <button
            type="button"
            onClick={() => stopGuidedSession(true)}
            aria-label="Close workout timer"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F7F7F7] dark:bg-[#191919] border border-[#E5E5E5] dark:border-[#2A2A2A] text-[#666666] dark:text-[#BDBDBD] hover:text-[#E10600] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content Body */}
      <div className="flex-1 w-full max-w-xl mx-auto px-4 py-5 flex flex-col justify-between gap-5">
        {phase === "completed" ? (
          <div className="my-auto rounded-3xl bg-white dark:bg-[#191919] border border-[#E5E5E5] dark:border-[#2A2A2A] p-6 sm:p-8 text-center space-y-5 shadow-xl">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#22C55E]/15 border border-[var(--border)] dark:border-[#22C55E]/40 text-[#22C55E] flex items-center justify-center">
              <Trophy className="w-8 h-8" />
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-black uppercase tracking-[0.2em] text-[#22C55E]">
                Workout Recorded
              </div>
              <h2 className="text-2xl font-black uppercase tracking-tight text-[#171717] dark:text-white">
                {workoutTitle}
              </h2>
              <p className="text-sm text-[#666666] dark:text-[#BDBDBD]">
                Great work! Your guided training metrics have been logged.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 pt-2">
              <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#151515] border border-[#E5E5E5] dark:border-[#2A2A2A]">
                <div className="text-[10px] font-bold uppercase text-[#666666] dark:text-[#BDBDBD]">
                  Duration
                </div>
                <div className="text-lg font-black font-mono tabular-nums mt-0.5">
                  {formatClock(guidedElapsedSeconds)}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#151515] border border-[#E5E5E5] dark:border-[#2A2A2A]">
                <div className="text-[10px] font-bold uppercase text-[#666666] dark:text-[#BDBDBD]">
                  Sets Done
                </div>
                <div className="text-lg font-black font-mono text-[#E10600] tabular-nums mt-0.5">
                  {completedSetsCount}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#151515] border border-[#E5E5E5] dark:border-[#2A2A2A]">
                <div className="text-[10px] font-bold uppercase text-[#666666] dark:text-[#BDBDBD]">
                  Drills
                </div>
                <div className="text-lg font-black font-mono text-[#22C55E] tabular-nums mt-0.5">
                  {totalExercises}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => stopGuidedSession(false)}
              className="w-full min-h-[50px] rounded-2xl bg-[#E10600] hover:bg-[#c50500] text-white text-sm font-black uppercase tracking-wider cursor-pointer"
            >
              Finish &amp; Return
            </button>
          </div>
        ) : (
          <>
            {/* Active Exercise Header Card */}
            <div className="rounded-3xl bg-white dark:bg-[#191919] border border-[#E5E5E5] dark:border-[#2A2A2A] p-4 flex items-center gap-3.5 shadow-sm">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-[var(--surface)] dark:bg-[#151515] border border-[#E5E5E5] dark:border-[#2A2A2A] shrink-0 flex items-center justify-center">
                {currentExercise?.mediaUrl || currentExercise?.gifUrl ? (
                  <UnifiedExerciseMedia
                    exerciseId={currentExercise.id}
                    exerciseName={currentExercise.name}
                    mediaUrl={currentExercise.mediaUrl ?? currentExercise.gifUrl}
                    fitContainer
                    priority
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Dumbbell className="w-7 h-7 text-[#E10600]" />
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider">
                  <span
                    className={
                      phase === "rest"
                        ? "text-[#22C55E]"
                        : phase === "prep"
                        ? "text-amber-500"
                        : "text-[#E10600]"
                    }
                  >
                    {phaseLabel}
                  </span>
                  <span className="text-[#666666] dark:text-[#BDBDBD]">
                    · Set {currentSet} of {targetSets}
                  </span>
                </div>

                <h2 className="text-lg sm:text-xl font-black uppercase tracking-tight text-[#171717] dark:text-white truncate">
                  {currentExercise?.name}
                </h2>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-semibold text-[#666666] dark:text-[#BDBDBD]">
                  {currentExercise?.reps && (
                    <span className="inline-flex items-center gap-1">
                      <Flame className="w-3.5 h-3.5 text-[#E10600]" />
                      {currentExercise.reps}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#22C55E]" />
                    Rest: {resolvedRestSec}s
                  </span>
                </div>
              </div>
            </div>

            {/* Central Circular Countdown / Active Ring */}
            <div className="flex flex-col items-center justify-center py-2">
              <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 200 200">
                  <circle
                    cx="100"
                    cy="100"
                    r={radius}
                    className="stroke-[#E5E5E5] dark:stroke-[#2A2A2A]"
                    strokeWidth="12"
                    fill="transparent"
                  />
                  <circle
                    cx="100"
                    cy="100"
                    r={radius}
                    className={`transition-all duration-300 ease-linear ${ringStrokeClass}`}
                    strokeWidth="12"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    strokeLinecap="round"
                    fill="transparent"
                  />
                </svg>

                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                  <span className="text-[11px] font-black uppercase tracking-[0.18em] text-[#666666] dark:text-[#BDBDBD]">
                    {phase === "rest"
                      ? "Rest Timer"
                      : phase === "prep"
                      ? "Prepare"
                      : workMode === "countdown"
                      ? "Work Left"
                      : "Session Time"}
                  </span>
                  <span className="font-mono text-5xl sm:text-6xl font-black tracking-tight tabular-nums text-[#171717] dark:text-white mt-1">
                    {isCountdownPhase
                      ? formatClock(guidedSecondsRemaining)
                      : formatClock(guidedElapsedSeconds)}
                  </span>
                  {phase === "rest" && (
                    <span className="text-xs font-bold text-[#22C55E] mt-1 truncate max-w-full">
                      {currentSet < targetSets
                        ? `Up Next: Set ${currentSet + 1}/${targetSets}`
                        : nextExerciseObj
                        ? `Next: ${nextExerciseObj.name}`
                        : "Final Stretch"}
                    </span>
                  )}
                </div>
              </div>

              {/* Rest Time Adjustment Strip during Rest */}
              {phase === "rest" && (
                <div className="flex items-center justify-center gap-2 mt-3">
                  {[-15, 15, 30].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => addGuidedRestSeconds(delta)}
                      className="min-h-[42px] px-4 rounded-xl bg-white dark:bg-[#191919] border border-[#E5E5E5] dark:border-[#2A2A2A] hover:border-[#22C55E] text-xs font-mono font-black text-[#171717] dark:text-white cursor-pointer"
                    >
                      {delta > 0 ? `+${delta}s` : `${delta}s`}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Primary Athlete Controls */}
            <div className="space-y-2.5 pb-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {phase === "rest" ? (
                  <button
                    type="button"
                    onClick={skipGuidedRest}
                    className="min-h-[52px] px-5 rounded-2xl bg-[#22C55E] hover:bg-emerald-600 text-white text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4 fill-current" />
                    <span>Skip Rest &amp; Start</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={completeGuidedSet}
                    className="min-h-[52px] px-5 rounded-2xl bg-[#E10600] hover:bg-[#c50500] text-white text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {currentSet >= targetSets && currentExerciseIndex >= totalExercises - 1
                        ? "Finish Workout"
                        : "Complete Set"}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={toggleGuidedPause}
                  className={`min-h-[52px] px-5 rounded-2xl border text-sm font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer ${
                    isPaused
                      ? "bg-amber-500 border-amber-500 text-black"
                      : "bg-white dark:bg-[#191919] border-[#E5E5E5] dark:border-[#2A2A2A] text-[#171717] dark:text-white"
                  }`}
                >
                  {isPaused ? (
                    <>
                      <Play className="w-4 h-4 fill-current" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-4 h-4" />
                      <span>Pause</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={currentExerciseIndex === 0}
                  onClick={prevGuidedExercise}
                  className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#151515] border border-[#E5E5E5] dark:border-[#2A2A2A] disabled:opacity-40 text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Previous Drill</span>
                </button>

                <button
                  type="button"
                  onClick={nextGuidedExercise}
                  className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#151515] border border-[#E5E5E5] dark:border-[#2A2A2A] text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <span>
                    {currentExerciseIndex >= totalExercises - 1 ? "Complete Session" : "Next Drill"}
                  </span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default UniversalWorkoutTimer;
