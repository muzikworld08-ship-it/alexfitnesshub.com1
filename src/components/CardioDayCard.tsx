import React, { useEffect, useState } from "react";
import { CheckCircle2, Play } from "lucide-react";
import { recordDailyWorkoutCompletion } from "../utils/programWaitManager";
import { useCardioDayImageUrl } from "../services/cardioDayMediaService";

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
  /**
   * "cardio-only": Finish Cardio completes the day.
   * "combined": Finish Cardio marks cardio complete, then Start Workout opens the assigned exercises.
   */
  mode?: "cardio-only" | "combined";
  /** Optional external completion state for the cardio portion on combined days. */
  cardioDone?: boolean;
  /** Fired when user taps Finish Cardio on a combined day (does not complete the whole day). */
  onFinishCardio?: () => void;
  /** Fired when user taps Start Workout on a combined day to open assigned exercises in full-screen. */
  onStartWorkout?: () => void;
  /** Label for the Start Workout button on combined days. */
  startWorkoutLabel?: string;
  /** Fired when user taps Finish Cardio on a cardio-only day. */
  onComplete?: () => void;
}

export default function CardioDayCard({
  programId,
  dayNumber,
  isCompleted = false,
  mode = "cardio-only",
  cardioDone,
  onFinishCardio,
  onStartWorkout,
  startWorkoutLabel = "Start Workout",
  onComplete,
}: CardioDayCardProps) {
  const globalCardioImage = useCardioDayImageUrl();
  const [imgSrc, setImgSrc] = useState<string>(globalCardioImage);
  const [localDone, setLocalDone] = useState<boolean>(
    mode === "combined" ? Boolean(cardioDone) : Boolean(isCompleted)
  );

  useEffect(() => {
    setImgSrc(globalCardioImage || "");
  }, [globalCardioImage]);

  useEffect(() => {
    setLocalDone(mode === "combined" ? Boolean(cardioDone) : Boolean(isCompleted));
  }, [mode, cardioDone, isCompleted, dayNumber]);

  const isFinished = mode === "combined" ? Boolean(cardioDone ?? localDone) : Boolean(isCompleted || localDone);

  const handleFinishCardio = () => {
    if (isFinished) return;
    setLocalDone(true);
    if (mode === "combined") {
      if (onFinishCardio) onFinishCardio();
      return;
    }
    recordDailyWorkoutCompletion(programId, dayNumber);
    if (onComplete) {
      onComplete();
    }
  };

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

      {/* Action area below the image */}
      <div className="p-4 flex flex-col sm:flex-row gap-2.5">
        <button
          type="button"
          onClick={handleFinishCardio}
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
                ? "Cardio Done"
                : "Cardio Completed"
              : "Finish Cardio"}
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
