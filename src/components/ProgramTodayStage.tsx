import React from "react";
import { Dumbbell, MessageSquare, Play, Sparkles, CheckCircle2, Lock } from "lucide-react";
import { triggerHaptic } from "../platform/nativeBridge";
import ProgramCooldownWaitingScreen from "./ProgramCooldownWaitingScreen";
import RestDayCard from "./RestDayCard";
import CardioDayCard from "./CardioDayCard";
import UnassignedDayCard from "./UnassignedDayCard";

export interface ProgramTodayStageProps {
  programId: string;
  programName: string;
  dayNumber: number;
  totalDays?: number;
  weekdayLabel?: string;
  dateKey?: string;
  exerciseCount: number;
  isCompleted?: boolean;
  isUpcoming?: boolean;
  /** Opens the full-screen GIF workout player */
  onStartWorkout?: () => void;
  /** Opens the AI Coach screen */
  onChatWithCoach?: () => void;
  /** Optional Men/Women track toggle */
  track?: "Men" | "Women";
  onTrackChange?: (track: "Men" | "Women") => void;
  /** Strict post-completion midnight lock */
  isLockedCooldown?: boolean;
  completedDay?: number;
  nextDay?: number;
  nextUnlockAt?: number;
  onUnlocked?: () => void;
  /** Special day types */
  isRestDay?: boolean;
  restNotes?: string;
  isCardioOnly?: boolean;
  cardioDistanceKm?: number;
  cardioNotes?: string;
  isCombined?: boolean;
  combinedCardioDone?: boolean;
  onFinishCardio?: () => void;
  onCompleteSpecialDay?: () => void;
  /** Customizer callback when unassigned */
  onCustomizeSchedule?: () => void;
  /** Next training day metadata for rest/unassigned cards */
  nextTrainingWeekdayLabel?: string | null;
  nextTrainingDateKey?: string | null;
  /** Concise custom AI coach copy */
  coachDescription?: string;
  /** Optional compact override button label */
  startLabel?: string;
  /** Quick link to Progress hub (kept subtle) */
  onOpenProgress?: () => void;
}

/**
 * Shared single-screen (no-scroll) Challenge & Program launch stage.
 * Displays ONLY today's Guided Workout Player launcher card and the
 * AI Personal Trainer Assist card (or the single active Rest / Cardio /
 * Cooldown lock screen when applicable).
 */
export default function ProgramTodayStage({
  programId,
  programName,
  dayNumber,
  totalDays,
  weekdayLabel,
  dateKey,
  exerciseCount,
  isCompleted = false,
  isUpcoming = false,
  onStartWorkout,
  onChatWithCoach,
  track,
  onTrackChange,
  isLockedCooldown = false,
  completedDay = dayNumber,
  nextDay,
  nextUnlockAt = 0,
  onUnlocked,
  isRestDay = false,
  restNotes,
  isCardioOnly = false,
  cardioDistanceKm = 5,
  cardioNotes,
  isCombined = false,
  combinedCardioDone = false,
  onFinishCardio,
  onCompleteSpecialDay,
  onCustomizeSchedule,
  nextTrainingWeekdayLabel,
  nextTrainingDateKey,
  coachDescription,
  startLabel
}: ProgramTodayStageProps) {
  const handleStart = () => {
    void triggerHaptic("medium");
    onStartWorkout?.();
  };

  const handleCoach = () => {
    void triggerHaptic("light");
    onChatWithCoach?.();
  };

  const formattedDayHeader = [
    `DAY ${dayNumber}`,
    weekdayLabel ? weekdayLabel.toUpperCase() : null
  ]
    .filter(Boolean)
    .join(" · ");

  // Outer wrapper sized strictly to fit one mobile screen with NO scroll
  const shellClass =
    "w-full max-w-lg mx-auto px-3.5 sm:px-5 min-h-[calc(100dvh-var(--header-h,3.75rem)-var(--nav-h,3.75rem)-var(--safe-top,0px)-var(--safe-bottom,0px)-1rem)] flex flex-col justify-center gap-4 py-3 text-left select-none";

  // 1. Strict Cooldown Lock — ONLY Workout Complete + countdown to 00:00
  if (isLockedCooldown) {
    return (
      <div className={shellClass}>
        <ProgramCooldownWaitingScreen
          programId={programId}
          programName={programName}
          completedDay={completedDay}
          nextDay={nextDay}
          nextUnlockAt={nextUnlockAt}
          onUnlocked={onUnlocked}
        />
      </div>
    );
  }

  // 2. Rest Day — ONLY Rest screen
  if (isRestDay) {
    return (
      <div className={shellClass}>
        <RestDayCard
          programId={programId}
          programName={programName}
          dayNumber={dayNumber}
          totalDays={totalDays}
          weekdayLabel={weekdayLabel || "Today"}
          dateKey={dateKey || ""}
          restNotes={restNotes}
          nextTrainingWeekdayLabel={nextTrainingWeekdayLabel}
          nextTrainingDateKey={nextTrainingDateKey}
          isCompleted={isCompleted}
          onComplete={onCompleteSpecialDay || (() => {})}
        />
      </div>
    );
  }

  // 3. Cardio-Only Day — clean cardio image + Finish Cardio
  if (isCardioOnly && !isCombined) {
    return (
      <div className={shellClass}>
        <CardioDayCard
          programId={programId}
          programName={programName}
          dayNumber={dayNumber}
          totalDays={totalDays}
          distanceKm={cardioDistanceKm}
          notes={cardioNotes}
          isCompleted={isCompleted}
          onComplete={onCompleteSpecialDay || (() => {})}
        />
      </div>
    );
  }

  const renderCoachCard = () => (
    <div className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-6 shadow-sm flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="h-11 w-11 rounded-2xl bg-[var(--accent-gold)]/15 border border-[var(--accent-gold)]/30 text-[var(--gold-text)] flex items-center justify-center shrink-0">
          <Sparkles className="w-5 h-5" />
        </div>
        {isCompleted && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--success)]/15 border border-[var(--success)]/35 text-[var(--success)] text-[10px] font-black uppercase tracking-wider shrink-0">
            <CheckCircle2 className="w-3 h-3" />
            <span>Done</span>
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        <h3 className="text-base sm:text-lg font-black uppercase tracking-tight text-[var(--fg)] leading-tight">
          AI Personal Trainer Assist
        </h3>
        <p className="text-xs sm:text-[13px] text-[var(--fg-muted)] leading-relaxed font-medium">
          {coachDescription ||
            `Need a modification, macro advice, or custom guidance for today's ${programName} session? Chat with your AI coach using your real progress metrics.`}
        </p>
      </div>

      <button
        type="button"
        onClick={handleCoach}
        disabled={!onChatWithCoach}
        className="w-full min-h-[48px] bg-[var(--primary)] hover:opacity-90 active:scale-[0.99] text-white font-black uppercase tracking-wider text-xs sm:text-[13px] rounded-2xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 touch-manipulation"
      >
        <MessageSquare className="w-4 h-4 shrink-0" />
        <span>Chat with AI Coach</span>
      </button>
    </div>
  );

  // 4. Combined Cardio + Strength Day
  if (isCombined) {
    return (
      <div className={shellClass}>
        <CardioDayCard
          programId={programId}
          programName={programName}
          dayNumber={dayNumber}
          totalDays={totalDays}
          mode="combined"
          cardioDone={combinedCardioDone}
          onFinishCardio={onFinishCardio || (() => {})}
          onStartWorkout={handleStart}
          startWorkoutLabel={startLabel || (isCompleted ? "Replay Workout" : "Start Workout")}
        />
        {renderCoachCard()}
      </div>
    );
  }

  // 5. Unassigned day (zero exercises scheduled)
  if (exerciseCount <= 0) {
    return (
      <div className={shellClass}>
        <UnassignedDayCard
          programName={programName}
          dayNumber={dayNumber}
          totalDays={totalDays}
          weekdayLabel={weekdayLabel || "Today"}
          dateKey={dateKey || ""}
          nextTrainingWeekdayLabel={nextTrainingWeekdayLabel}
          nextTrainingDateKey={nextTrainingDateKey}
          onCustomizeSchedule={onCustomizeSchedule}
        />
        {renderCoachCard()}
      </div>
    );
  }

  // 6. Standard Training Day — EXACT match to user's screenshot (2 crisp cards, NO scroll)
  return (
    <div className={shellClass}>
      {/* Top Card: Guided Workout Player Launcher */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Dumbbell className="w-4 h-4 text-[var(--primary)] shrink-0" />
            <span className="text-[11px] font-black uppercase tracking-wider text-[var(--fg-muted)] truncate">
              Guided Workout Player ({exerciseCount}{" "}
              {exerciseCount === 1 ? "Exercise" : "Exercises"})
            </span>
          </div>

          {track && onTrackChange && (
            <div className="flex items-center gap-0.5 p-0.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] shrink-0">
              {(["Men", "Women"] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => onTrackChange(opt)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition cursor-pointer ${
                    track === opt
                      ? "bg-[var(--primary)] text-white"
                      : "text-[var(--fg-muted)]"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-4 sm:p-5 space-y-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                {formattedDayHeader}
              </p>
              {isUpcoming && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-500 text-[10px] font-black uppercase tracking-wider">
                  Upcoming
                </span>
              )}
            </div>
            <p className="text-sm sm:text-base font-black text-[var(--fg)] leading-snug">
              {isUpcoming
                ? `${exerciseCount} ${exerciseCount === 1 ? "exercise" : "exercises"} scheduled. Unlocks on ${weekdayLabel || "scheduled day"}.`
                : `${exerciseCount} ${exerciseCount === 1 ? "exercise" : "exercises"} ready in full-screen view.`}
            </p>
          </div>

          <button
            type="button"
            onClick={isUpcoming ? undefined : handleStart}
            disabled={isUpcoming}
            className={`w-full min-h-[50px] px-6 py-3.5 rounded-2xl text-xs sm:text-[13px] font-black uppercase tracking-wider shadow-md flex items-center justify-center gap-2 transition touch-manipulation ${
              isUpcoming
                ? "bg-[var(--surface)] border border-[var(--line)] text-[var(--fg-muted)] cursor-not-allowed opacity-75"
                : "bg-[var(--primary)] hover:opacity-90 active:scale-[0.99] text-white cursor-pointer"
            }`}
          >
            {isUpcoming ? (
              <>
                <Lock className="w-4 h-4 shrink-0" />
                <span>Upcoming Session</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current shrink-0" />
                <span>
                  {startLabel || (isCompleted ? "Replay Workout" : "Start Workout")}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Bottom Card: AI Personal Trainer Assist */}
      {renderCoachCard()}
    </div>
  );
}
