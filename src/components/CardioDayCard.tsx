import React, { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Clock, Pause, Play } from "lucide-react";
import { recordDailyWorkoutCompletion } from "../utils/programWaitManager";
import { useCardioDayImageUrl } from "../services/cardioDayMediaService";
import { useApp } from "../context/AppContext";
import {
  autoLogProgramActivity,
  buildAutoActivityKey,
  dispatchNextWorkoutPrepared,
  hasAutoActivityLogged,
} from "../utils/autoActivityLogger";
import { getLocalDateKey, resolveUserTimeZone } from "../utils/timezone";

interface CardioDayCardProps {
  programId: string;
  programName: string;
  dayNumber: number;
  totalDays?: number;
  isCompleted?: boolean;
  /** Keep backwards-compatible props optional so existing callers compile cleanly. */
  distanceKm?: number;
  accentColor?: string;
  notes?: string;
  /** Optional session countdown duration in seconds (defaults to 20 min = 1200s). */
  durationSeconds?: number;
  /**
   * "cardio-only": finishing cardio completes the day and prepares the next workout.
   * "combined": finishing cardio marks cardio complete, then Start Workout opens assigned exercises.
   */
  mode?: "cardio-only" | "combined";
  /** Optional external completion state for the cardio portion on combined days. */
  cardioDone?: boolean;
  /** Fired when cardio finishes on a combined day (does not complete the whole day). */
  onFinishCardio?: () => void;
  /** Fired when user taps Start Workout on a combined day to open assigned exercises in full-screen. */
  onStartWorkout?: () => void;
  /** Label for the Start Workout button on combined days. */
  startWorkoutLabel?: string;
  /** Fired when cardio completes on a cardio-only day. */
  onComplete?: () => void;
}

function formatSessionTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

const DEFAULT_CARDIO_COUNTDOWN_SECONDS = 20 * 60;

export default function CardioDayCard({
  programId,
  programName,
  dayNumber,
  totalDays,
  isCompleted = false,
  durationSeconds = DEFAULT_CARDIO_COUNTDOWN_SECONDS,
  mode = "cardio-only",
  cardioDone,
  onFinishCardio,
  onStartWorkout,
  startWorkoutLabel = "Start Workout",
  onComplete,
}: CardioDayCardProps) {
  const { user, logWorkoutCompletion, prepareNextProgramWorkout } = useApp();
  const activeTimeZone = resolveUserTimeZone(user?.timeZone);
  const todayDateKey = getLocalDateKey(new Date(), activeTimeZone);
  const globalCardioImage = useCardioDayImageUrl();
  const [imgSrc, setImgSrc] = useState<string>(globalCardioImage);

  const safeDurationSec = Math.max(1, Math.floor(Number(durationSeconds) || DEFAULT_CARDIO_COUNTDOWN_SECONDS));
  const dedupeKey = buildAutoActivityKey({
    userId: user?.uid || "guest",
    programId,
    activityType: "cardio",
    dayNumber,
    dateKey: todayDateKey,
  });

  const [localDone, setLocalDone] = useState<boolean>(
    mode === "combined"
      ? Boolean(cardioDone || hasAutoActivityLogged(dedupeKey))
      : Boolean(isCompleted || hasAutoActivityLogged(dedupeKey))
  );
  const [remainingSec, setRemainingSec] = useState<number>(safeDurationSec);
  const [timerPaused, setTimerPaused] = useState<boolean>(false);
  const finalizedRef = useRef<boolean>(false);

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const onFinishCardioRef = useRef(onFinishCardio);
  onFinishCardioRef.current = onFinishCardio;

  useEffect(() => {
    setImgSrc(globalCardioImage || "");
  }, [globalCardioImage]);

  useEffect(() => {
    const alreadyDone =
      mode === "combined"
        ? Boolean(cardioDone || hasAutoActivityLogged(dedupeKey))
        : Boolean(isCompleted || hasAutoActivityLogged(dedupeKey));
    setLocalDone(alreadyDone);
    finalizedRef.current = alreadyDone;
    setRemainingSec(safeDurationSec);
    setTimerPaused(false);
  }, [mode, cardioDone, isCompleted, dayNumber, dedupeKey, safeDurationSec]);

  const isFinished =
    mode === "combined"
      ? Boolean(cardioDone ?? localDone)
      : Boolean(isCompleted || localDone);

  const finalizeCardioSession = useCallback(() => {
    if (finalizedRef.current || isFinished) return;
    finalizedRef.current = true;
    setLocalDone(true);
    setRemainingSec(0);

    const minutesLogged = Math.max(1, Math.round(safeDurationSec / 60));
    const estCalories = Math.max(80, minutesLogged * 9);

    autoLogProgramActivity({
      userId: user?.uid || "guest",
      programId,
      programName,
      activityType: "cardio",
      dayNumber,
      dateKey: todayDateKey,
      timeZone: activeTimeZone,
      durationMinutes: minutesLogged,
      caloriesBurned: estCalories,
      notes: `Cardio Day ${dayNumber} completed (${minutesLogged} min) — ${programName}`,
      onLogToAppContext: async (record) => {
        if (!user?.uid) return;
        await logWorkoutCompletion(
          `cardio_${programId}_day_${dayNumber}`,
          minutesLogged,
          0,
          record.notes,
          {
            id: record.docId,
            skipEmail: false,
            exerciseName: `${programName} · Day ${dayNumber} Cardio`,
            date: record.loggedAt,
          }
        );
      },
    });

    if (mode === "combined") {
      onFinishCardioRef.current?.();
      return;
    }

    recordDailyWorkoutCompletion(programId, dayNumber, activeTimeZone);
    const nextDay = totalDays && totalDays > 0 ? Math.min(totalDays, dayNumber + 1) : dayNumber + 1;
    prepareNextProgramWorkout(programId, dayNumber, totalDays);
    dispatchNextWorkoutPrepared({ programId, completedDay: dayNumber, nextDay, totalDays });
    onCompleteRef.current?.();
  }, [
    isFinished,
    safeDurationSec,
    user?.uid,
    programId,
    programName,
    dayNumber,
    todayDateKey,
    activeTimeZone,
    logWorkoutCompletion,
    mode,
    totalDays,
    prepareNextProgramWorkout,
  ]);

  // Automatic cardio countdown started when opening an uncompleted cardio session
  useEffect(() => {
    if (isFinished || timerPaused) return;
    const intervalId = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(intervalId);
          window.setTimeout(() => finalizeCardioSession(), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [isFinished, timerPaused, finalizeCardioSession]);

  return (
    <div
      id={`cardio-day-card-day-${dayNumber}`}
      className="w-full max-w-2xl mx-auto rounded-2xl overflow-hidden border border-[var(--line)] bg-[var(--surface)] shadow-sm"
    >
      {/* Clean cardio image area — blank placeholder if none exists */}
      <div className="w-full bg-[var(--bg)]">
        {imgSrc ? (
          <img
            src={imgSrc}
            alt={`Cardio Day ${dayNumber}`}
            className="w-full h-auto block object-cover"
            referrerPolicy="no-referrer"
            onError={() => setImgSrc("")}
          />
        ) : (
          <div
            aria-label={`Cardio Day ${dayNumber} placeholder`}
            className="w-full aspect-video bg-[var(--surface-2)]"
          />
        )}
      </div>

      {/* Automatic session countdown (logs cardio automatically when timer hits 00:00) */}
      {!isFinished && (
        <div className="px-4 pt-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-4 h-4 text-[var(--primary)] shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-wider text-[var(--fg-muted)] leading-none">
                Auto-logs when finished
              </p>
              <p
                data-testid="cardio-countdown-display"
                className="text-lg font-black font-mono tabular-nums text-[var(--fg)] leading-tight mt-0.5"
              >
                {formatSessionTimer(remainingSec)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTimerPaused((p) => !p)}
            className="min-h-[38px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            {timerPaused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{timerPaused ? "Resume" : "Pause"}</span>
          </button>
        </div>
      )}

      {/* Action area below the image */}
      <div className="p-4 flex flex-col sm:flex-row gap-2.5">
        <button
          type="button"
          onClick={finalizeCardioSession}
          disabled={isFinished}
          className={`flex-1 min-h-[48px] px-5 py-3 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition ${
            isFinished
              ? "bg-[var(--success)] text-white cursor-default"
              : "bg-[var(--primary)] hover:opacity-90 text-white cursor-pointer active:scale-[0.98]"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            {isFinished
              ? mode === "combined"
                ? "Cardio Logged Automatically"
                : "Cardio Completed"
              : "Finish Cardio Now"}
          </span>
        </button>

        {mode === "combined" && onStartWorkout && (
          <button
            type="button"
            onClick={onStartWorkout}
            disabled={!isFinished}
            className={`flex-1 min-h-[48px] px-5 py-3 rounded-xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition border ${
              isFinished
                ? "bg-[var(--surface-2)] hover:opacity-90 text-[var(--fg)] border-[var(--primary)] cursor-pointer active:scale-[0.98]"
                : "bg-[var(--surface-2)] text-[var(--fg-muted)] border-[var(--line)] opacity-55 cursor-not-allowed"
            }`}
          >
            <Play className="w-4 h-4 shrink-0 fill-current" />
            <span>{startWorkoutLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
}
