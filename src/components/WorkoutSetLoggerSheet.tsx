import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Dumbbell,
  Flame,
  Minus,
  Plus,
  Timer,
  Trophy,
  Utensils,
  X,
} from "lucide-react";
import ExerciseInfoSheet from "./ExerciseInfoSheet";
import { triggerHaptic } from "../platform/nativeBridge";
import { playRestBeep, playRestCompletionSound } from "../utils/restTimerAudio";
import {
  computeLiveWorkoutTotals,
  evaluateSetPR,
  findLocalExercisePR,
  findLocalLastSets,
  saveExercisePR,
  saveLastExerciseSets,
  type ExercisePRRecord,
  type LastExerciseSetsRecord,
  type SetLogEntry,
} from "../services/workoutFeedbackService";

interface WorkoutSetLoggerSheetProps {
  open: boolean;
  onClose: () => void;
  userId?: string;
  exerciseId: string;
  exerciseName: string;
  targetSets: number;
  targetRepsLabel: string;
  isDurationMode: boolean;
  restSeconds: number;
  initialSets?: SetLogEntry[];
  sessionElapsedSec?: number;
  sessionVolumeKg?: number;
  sessionSetsCompleted?: number;
  isLastExercise?: boolean;
  onSetsChange: (sets: SetLogEntry[]) => void;
  onNextExercise?: () => void;
  onGoToNutrition?: () => void;
}

function parseInitialNumber(label: string, fallback: number): number {
  const m = String(label || "").match(/\d+/);
  if (!m) return fallback;
  const n = parseInt(m[0], 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function buildPrefilledSets(params: {
  initialSets?: SetLogEntry[];
  lastRecord?: LastExerciseSetsRecord;
  defaultSetsCount: number;
  defaultValue: number;
  isDurationMode: boolean;
}): SetLogEntry[] {
  if (params.initialSets && params.initialSets.length > 0) {
    return params.initialSets.map((s, idx) => ({
      ...s,
      setNumber: s.setNumber || idx + 1,
      setType: s.setType === "warmup" ? "warmup" : "working",
    }));
  }

  const prevSets = params.lastRecord?.sets;
  if (Array.isArray(prevSets) && prevSets.length > 0) {
    const count = Math.min(8, Math.max(params.defaultSetsCount, prevSets.length));
    return Array.from({ length: count }, (_, idx) => {
      const prev = prevSets[idx] || prevSets[prevSets.length - 1];
      return {
        setNumber: idx + 1,
        setType: prev?.setType === "warmup" ? "warmup" : "working",
        weightKg: Math.max(0, Number(prev?.weightKg) || 0),
        reps: params.isDurationMode ? 0 : Math.max(0, Number(prev?.reps) || params.defaultValue),
        durationSec: params.isDurationMode ? Math.max(0, Number(prev?.durationSec) || params.defaultValue) : 0,
        completed: false,
        isPR: false,
      };
    });
  }

  return Array.from({ length: params.defaultSetsCount }, (_, idx) => ({
    setNumber: idx + 1,
    setType: "working",
    weightKg: 0,
    reps: params.isDurationMode ? 0 : params.defaultValue,
    durationSec: params.isDurationMode ? params.defaultValue : 0,
    completed: false,
    isPR: false,
  }));
}

export default function WorkoutSetLoggerSheet({
  open,
  onClose,
  userId,
  exerciseId,
  exerciseName,
  targetSets,
  targetRepsLabel,
  isDurationMode,
  restSeconds,
  initialSets,
  sessionElapsedSec,
  sessionVolumeKg,
  sessionSetsCompleted,
  isLastExercise = false,
  onSetsChange,
  onNextExercise,
  onGoToNutrition,
}: WorkoutSetLoggerSheetProps) {
  const defaultSetsCount = Math.min(8, Math.max(1, Number(targetSets) || 3));
  const defaultValue = parseInitialNumber(
    targetRepsLabel,
    isDurationMode ? 45 : 10
  );
  const safeRestDefault = Math.max(15, Math.min(600, Math.round(restSeconds || 60)));

  const [lastRecord, setLastRecord] = useState<LastExerciseSetsRecord | undefined>(() =>
    findLocalLastSets(userId, exerciseId)
  );

  const [sets, setSets] = useState<SetLogEntry[]>(() =>
    buildPrefilledSets({
      initialSets,
      lastRecord,
      defaultSetsCount,
      defaultValue,
      isDurationMode,
    })
  );

  const [restRemaining, setRestRemaining] = useState<number>(0);
  const [restTotal, setRestTotal] = useState<number>(safeRestDefault);
  const [localElapsedSec, setLocalElapsedSec] = useState<number>(0);
  const [prBannerText, setPrBannerText] = useState<string | null>(null);
  const [isSavedView, setIsSavedView] = useState<boolean>(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [currentPR, setCurrentPR] = useState<ExercisePRRecord | undefined>(() =>
    findLocalExercisePR(userId, exerciseId)
  );
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const foundPR = findLocalExercisePR(userId, exerciseId);
    const foundLast = findLocalLastSets(userId, exerciseId);
    setCurrentPR(foundPR);
    setLastRecord(foundLast);
    setSets(
      buildPrefilledSets({
        initialSets,
        lastRecord: foundLast,
        defaultSetsCount,
        defaultValue,
        isDurationMode,
      })
    );
    setPrBannerText(null);
    setIsSavedView(false);
    setSaveNotice(null);
    setRestTotal(safeRestDefault);
  }, [open, exerciseId, userId, defaultSetsCount, defaultValue, isDurationMode, safeRestDefault]);

  useEffect(() => {
    if (!open || typeof sessionElapsedSec === "number") return;
    const id = window.setInterval(() => {
      setLocalElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, sessionElapsedSec]);

  useEffect(() => {
    if (restRemaining <= 0) {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    timerRef.current = window.setInterval(() => {
      setRestRemaining((prev) => {
        if (prev <= 4 && prev > 1) {
          playRestBeep(880, 140);
        }
        if (prev <= 1) {
          playRestCompletionSound();
          void triggerHaptic("medium");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [restRemaining > 0]);

  const commitSets = (next: SetLogEntry[]) => {
    setSets(next);
    onSetsChange(next);
  };

  const evaluateAndPersistPR = (
    row: SetLogEntry,
    basePR: ExercisePRRecord | undefined
  ): { isPR: boolean; updatedPR: ExercisePRRecord | undefined; banner: string | null } => {
    const effectiveSetType = row.setType === "warmup" ? "warmup" : "working";
    const result = evaluateSetPR({
      previous: basePR,
      weightKg: row.weightKg,
      reps: row.reps,
      durationSec: row.durationSec,
      isDurationMode,
      setType: effectiveSetType,
    });

    if (effectiveSetType !== "working") {
      return { isPR: false, updatedPR: basePR, banner: null };
    }

    let updatedPR = basePR;
    const hasBetterNumbers =
      result.nextRecord.bestWeightKg > (basePR?.bestWeightKg || 0) ||
      result.nextRecord.bestRepsAtWeight > (basePR?.bestRepsAtWeight || 0) ||
      result.nextRecord.bestDurationSec > (basePR?.bestDurationSec || 0) ||
      result.nextRecord.bestVolumeKg > (basePR?.bestVolumeKg || 0);

    if (hasBetterNumbers) {
      updatedPR = {
        exerciseId,
        exerciseName,
        ...result.nextRecord,
        updatedAt: new Date().toISOString(),
      };
      void saveExercisePR(userId, updatedPR);
    }

    const banner = result.isPR
      ? isDurationMode
        ? `New PR: ${row.durationSec}s`
        : row.weightKg > 0
          ? `New PR: ${row.weightKg} kg × ${row.reps}`
          : `New PR: ${row.reps} reps`
      : null;

    return { isPR: result.isPR, updatedPR, banner };
  };

  const startRestCountdown = () => {
    setRestTotal(safeRestDefault);
    setRestRemaining(safeRestDefault);
  };

  const handleFieldChange = (
    idx: number,
    field: "weightKg" | "reps" | "durationSec",
    raw: string
  ) => {
    const num = Math.max(0, Number(raw) || 0);
    const next = sets.map((s, i) =>
      i === idx ? { ...s, [field]: num } : s
    );
    commitSets(next);
  };

  const handleToggleSetType = (idx: number) => {
    const next = sets.map((s, i) => {
      if (i !== idx) return s;
      const nextType = s.setType === "warmup" ? "working" : "warmup";
      return {
        ...s,
        setType: nextType as "warmup" | "working",
        isPR: nextType === "warmup" ? false : s.isPR,
      };
    });
    commitSets(next);
  };

  const handleToggleDone = async (idx: number) => {
    const row = sets[idx];
    if (!row) return;
    const willComplete = !row.completed;
    let markedPR = false;

    if (willComplete) {
      void triggerHaptic("light");
      const prEval = evaluateAndPersistPR(row, currentPR);
      if (prEval.updatedPR !== currentPR) {
        setCurrentPR(prEval.updatedPR);
      }
      if (prEval.isPR && prEval.banner) {
        markedPR = true;
        void triggerHaptic("medium");
        setPrBannerText(prEval.banner);
      }
      startRestCountdown();
    }

    const next = sets.map((s, i) =>
      i === idx ? { ...s, completed: willComplete, isPR: willComplete ? markedPR : false } : s
    );
    commitSets(next);
    if (willComplete) {
      void saveLastExerciseSets(userId, exerciseId, exerciseName, next);
    }
  };

  const handleAddSet = (type: "warmup" | "working" = "working") => {
    const last = sets[sets.length - 1];
    const next: SetLogEntry[] = [
      ...sets,
      {
        setNumber: sets.length + 1,
        setType: type,
        weightKg: type === "warmup" ? Math.round(((last?.weightKg || 0) * 0.5) * 2) / 2 : last?.weightKg || 0,
        reps: isDurationMode ? 0 : last?.reps || defaultValue,
        durationSec: isDurationMode ? last?.durationSec || defaultValue : 0,
        completed: false,
        isPR: false,
      },
    ];
    commitSets(next);
  };

  const handleRemoveLastSet = () => {
    if (sets.length <= 1) return;
    commitSets(sets.slice(0, -1));
  };

  const persistSnapshotAndClose = () => {
    if (sets.some((s) => s.weightKg > 0 || s.reps > 0 || s.durationSec > 0)) {
      void saveLastExerciseSets(userId, exerciseId, exerciseName, sets);
    }
    onClose();
  };

  const handleSaveExercise = () => {
    // Auto-check sets that have logged values if the athlete didn't tap individual checkboxes yet
    const hasAnyChecked = sets.some((s) => s.completed);
    let workingPR = currentPR;
    let latestBanner = prBannerText;

    const nextSets = sets.map((s) => {
      const hasInput = isDurationMode ? s.durationSec > 0 : s.reps > 0 || s.weightKg > 0;
      const shouldComplete = hasAnyChecked ? s.completed : hasInput;
      if (shouldComplete && !s.completed) {
        const prEval = evaluateAndPersistPR({ ...s, completed: true }, workingPR);
        workingPR = prEval.updatedPR;
        if (prEval.banner) latestBanner = prEval.banner;
        return { ...s, completed: true, isPR: prEval.isPR };
      }
      return s;
    });

    if (workingPR !== currentPR) {
      setCurrentPR(workingPR);
    }
    if (latestBanner) {
      setPrBannerText(latestBanner);
    }

    commitSets(nextSets);
    void saveLastExerciseSets(userId, exerciseId, exerciseName, nextSets);
    void triggerHaptic("medium");
    startRestCountdown();
    setSaveNotice("Saved — rest timer started");
    setIsSavedView(true);
  };

  const totals = useMemo(() => computeLiveWorkoutTotals(sets), [sets]);
  const displayElapsed = typeof sessionElapsedSec === "number" ? sessionElapsedSec : localElapsedSec;
  const displaySessionVolume =
    typeof sessionVolumeKg === "number"
      ? Math.max(sessionVolumeKg, totals.totalVolumeKg)
      : totals.totalVolumeKg;
  const displaySessionSetsDone =
    typeof sessionSetsCompleted === "number"
      ? Math.max(sessionSetsCompleted, totals.totalSetsCompleted)
      : totals.totalSetsCompleted;

  const workingOrdinalMap = useMemo(() => {
    let workingIndex = 0;
    return sets.map((s) => {
      if (s.setType === "warmup") return "W";
      workingIndex += 1;
      return String(workingIndex);
    });
  }, [sets]);

  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  const prefillHint = useMemo(() => {
    if (!lastRecord?.sets?.length) return null;
    const sample = lastRecord.sets.find((s) => s.setType === "working") || lastRecord.sets[0];
    if (!sample) return null;
    if (isDurationMode) return sample.durationSec > 0 ? `Last: ${sample.durationSec}s` : null;
    if (sample.weightKg > 0) return `Last: ${sample.weightKg} kg × ${sample.reps}`;
    if (sample.reps > 0) return `Last: ${sample.reps} reps`;
    return null;
  }, [lastRecord, isDurationMode]);

  const restPercent =
    restTotal > 0 ? Math.max(0, Math.min(100, Math.round((restRemaining / restTotal) * 100))) : 0;

  return (
    <ExerciseInfoSheet
      open={open}
      title={isSavedView ? "Workout Status Saved" : isDurationMode ? "Log Duration Sets" : "Log Sets & Weight"}
      subtitle={`${exerciseName} · ${totals.workingSetsCompleted} working${totals.warmupSetsCompleted > 0 ? `, ${totals.warmupSetsCompleted} warm-up` : ""}`}
      onClose={persistSnapshotAndClose}
    >
      <div className="space-y-3 pb-2">
        {/* Live Workout HUD: Elapsed Time, Total Weight Lifted, Sets Completed */}
        <div
          data-testid="live-workout-hud"
          className="grid grid-cols-3 gap-2 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-2.5"
        >
          <div className="text-center min-w-0">
            <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase text-[var(--fg-muted)]">
              <Timer className="w-3 h-3 text-[var(--primary)] shrink-0" />
              <span>Time</span>
            </div>
            <div className="text-sm font-extrabold font-mono text-[var(--fg)] tabular-nums mt-0.5">
              {formatClock(displayElapsed)}
            </div>
          </div>
          <div className="text-center min-w-0 border-x border-[var(--line)]">
            <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase text-[var(--fg-muted)]">
              <Dumbbell className="w-3 h-3 text-[var(--primary)] shrink-0" />
              <span>Lifted</span>
            </div>
            <div className="text-sm font-extrabold font-mono text-[var(--fg)] tabular-nums mt-0.5">
              {totals.totalVolumeKg.toLocaleString()} kg
            </div>
            {displaySessionVolume > totals.totalVolumeKg && (
              <div className="text-[9px] font-mono text-[var(--fg-muted)] tabular-nums leading-none mt-0.5">
                Total {displaySessionVolume.toLocaleString()} kg
              </div>
            )}
          </div>
          <div className="text-center min-w-0">
            <div className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase text-[var(--fg-muted)]">
              <Flame className="w-3 h-3 text-amber-500 shrink-0" />
              <span>Sets Done</span>
            </div>
            <div className="text-sm font-extrabold font-mono text-[var(--fg)] tabular-nums mt-0.5">
              {totals.totalSetsCompleted}/{sets.length}
            </div>
            {displaySessionSetsDone > totals.totalSetsCompleted && (
              <div className="text-[9px] font-mono text-[var(--fg-muted)] tabular-nums leading-none mt-0.5">
                Session {displaySessionSetsDone}
              </div>
            )}
          </div>
        </div>

        {/* Live PR toast */}
        {prBannerText && (
          <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3 py-2 flex items-center justify-between gap-2 text-xs font-bold text-amber-700 dark:text-amber-300">
            <span className="flex items-center gap-1.5">
              <Trophy className="w-4 h-4 shrink-0" />
              {prBannerText}
            </span>
            <button
              type="button"
              onClick={() => setPrBannerText(null)}
              aria-label="Dismiss PR notice"
              className="p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {isSavedView ? (
          <div data-testid="exercise-saved-countdown-panel" className="space-y-3">
            <div className="rounded-2xl bg-[var(--success)]/10 border border-[var(--success)]/35 p-3.5 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--success)]/20 text-[var(--success)] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-black uppercase tracking-wider text-[var(--success)]">
                  {saveNotice || "Exercise Saved"}
                </p>
                <p className="text-xs text-[var(--fg)] font-semibold mt-0.5 truncate">
                  {totals.workingSetsCompleted} working
                  {totals.warmupSetsCompleted > 0 ? ` · ${totals.warmupSetsCompleted} warm-up` : ""}
                  {!isDurationMode && totals.totalVolumeKg > 0
                    ? ` · ${totals.totalVolumeKg.toLocaleString()} kg lifted`
                    : ""}
                </p>
              </div>
            </div>

            {/* Live Rest / Next-Exercise Countdown */}
            <div
              data-testid="saved-rest-countdown"
              className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-4 text-center space-y-2.5"
            >
              <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--primary)]">
                <Timer className={`w-3.5 h-3.5 ${restRemaining > 0 ? "animate-pulse" : ""}`} />
                <span>{restRemaining > 0 ? "Rest Countdown" : "Rest Complete — Ready"}</span>
              </div>
              <div className="text-4xl font-mono font-black text-[var(--fg)] tabular-nums leading-none">
                {formatClock(restRemaining)}
              </div>
              <div className="h-1.5 w-full rounded-full bg-[var(--surface)] overflow-hidden">
                <div
                  className="h-full bg-[var(--primary)] transition-all duration-300"
                  style={{ width: `${restPercent}%` }}
                />
              </div>
              <div className="flex items-center justify-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setRestRemaining((r) => Math.max(0, r - 15))}
                  className="min-h-[34px] px-3 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-[11px] font-bold text-[var(--fg)] cursor-pointer"
                >
                  -15s
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextTotal = Math.min(600, Math.max(restTotal, restRemaining + 15));
                    setRestTotal(nextTotal);
                    setRestRemaining((r) => Math.min(600, r + 15));
                  }}
                  className="min-h-[34px] px-3 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-[11px] font-bold text-[var(--fg)] cursor-pointer"
                >
                  +15s
                </button>
                {restRemaining > 0 ? (
                  <button
                    type="button"
                    onClick={() => setRestRemaining(0)}
                    className="min-h-[34px] px-3 rounded-lg bg-[var(--primary)] text-white text-[11px] font-bold uppercase cursor-pointer"
                  >
                    Skip
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startRestCountdown}
                    className="min-h-[34px] px-3 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-[11px] font-bold text-[var(--fg)] cursor-pointer"
                  >
                    Restart
                  </button>
                )}
              </div>
            </div>

            {/* Action Buttons: Next Exercise + Go to Nutrition + Edit Sets */}
            <div className="space-y-2">
              {onNextExercise && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNextExercise();
                  }}
                  className="w-full min-h-[46px] rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
                >
                  <span>{isLastExercise ? "Finish Workout" : "Next Exercise"}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {onGoToNutrition && (
                <button
                  type="button"
                  data-testid="logger-go-to-nutrition-btn"
                  onClick={() => {
                    onClose();
                    onGoToNutrition();
                  }}
                  className="w-full min-h-[44px] rounded-xl bg-[#168447] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
                >
                  <Utensils className="w-4 h-4" />
                  <span>Go to Nutrition</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsSavedView(false)}
                className="w-full min-h-[40px] rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] text-xs font-bold cursor-pointer"
              >
                Edit Logged Sets
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Previous PR & Last Session Pre-fill Summary */}
            {((currentPR && (currentPR.bestWeightKg > 0 || currentPR.bestRepsAtWeight > 0 || currentPR.bestDurationSec > 0)) || prefillHint) && (
              <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--fg-muted)] min-w-0">
                  <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span className="truncate">
                    {currentPR && (currentPR.bestWeightKg > 0 || currentPR.bestRepsAtWeight > 0 || currentPR.bestDurationSec > 0)
                      ? `PR: ${
                          isDurationMode
                            ? `${currentPR.bestDurationSec}s`
                            : currentPR.bestWeightKg > 0
                              ? `${currentPR.bestWeightKg} kg × ${currentPR.bestRepsAtWeight}`
                              : `${currentPR.bestRepsAtWeight} reps`
                        }`
                      : "Pre-filled from last workout"}
                  </span>
                </div>
                {prefillHint && (
                  <span className="font-mono font-bold text-[var(--fg)] tabular-nums shrink-0 text-[11px]">
                    {prefillHint}
                  </span>
                )}
              </div>
            )}

            {/* Auto Rest Timer Bar */}
            {restRemaining > 0 && (
              <div
                data-testid="auto-rest-timer-bar"
                className="rounded-2xl bg-[var(--primary)]/10 border border-[var(--primary)]/35 px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Timer className="w-4 h-4 text-[var(--primary)] shrink-0 animate-pulse" />
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)] leading-none">
                      Rest Timer
                    </div>
                    <div className="text-lg font-mono font-extrabold text-[var(--fg)] tabular-nums leading-tight">
                      {formatClock(restRemaining)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setRestRemaining((r) => Math.max(0, r - 15))}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-[11px] font-bold text-[var(--fg)] cursor-pointer"
                  >
                    -15s
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestRemaining((r) => Math.min(600, r + 15))}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-[11px] font-bold text-[var(--fg)] cursor-pointer"
                  >
                    +15s
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestRemaining(0)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[var(--primary)] text-white text-[11px] font-bold uppercase cursor-pointer"
                  >
                    Skip
                  </button>
                </div>
              </div>
            )}

            {/* Table Header */}
            <div
              className={`grid gap-2 px-1 text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)] ${
                isDurationMode
                  ? "grid-cols-[48px_minmax(0,1fr)_52px]"
                  : "grid-cols-[44px_minmax(0,1fr)_minmax(0,1fr)_52px]"
              }`}
            >
              <span title="Tap badge to toggle Warm-up (W) or Working set">Type</span>
              {isDurationMode ? (
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Duration (sec)
                </span>
              ) : (
                <>
                  <span>Weight (kg)</span>
                  <span>Reps</span>
                </>
              )}
              <span className="text-center">Done</span>
            </div>

            {/* Set Rows */}
            <div className="space-y-2">
              {sets.map((row, idx) => {
                const isWarmup = row.setType === "warmup";
                return (
                  <div
                    key={row.setNumber}
                    className={`grid gap-2 items-center rounded-xl border p-2 transition-colors ${
                      isDurationMode
                        ? "grid-cols-[48px_minmax(0,1fr)_52px]"
                        : "grid-cols-[44px_minmax(0,1fr)_minmax(0,1fr)_52px]"
                    } ${
                      row.completed
                        ? isWarmup
                          ? "bg-amber-500/10 border-amber-500/35"
                          : "bg-[var(--success)]/10 border-[var(--success)]/35"
                        : isWarmup
                          ? "bg-amber-500/5 border-amber-500/30"
                          : "bg-[var(--surface-2)] border-[var(--line)]"
                    }`}
                  >
                    <div className="flex flex-col items-center justify-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => handleToggleSetType(idx)}
                        aria-label={isWarmup ? `Set ${row.setNumber} warm-up (tap for working)` : `Set ${row.setNumber} working (tap for warm-up)`}
                        title="Tap to switch Warm-up (W) / Working set"
                        className={`w-8 h-8 rounded-lg border text-xs font-extrabold font-mono tabular-nums cursor-pointer transition ${
                          isWarmup
                            ? "bg-amber-500/20 border-amber-500/50 text-amber-700 dark:text-amber-300"
                            : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg)]"
                        }`}
                      >
                        {workingOrdinalMap[idx]}
                      </button>
                      {isWarmup ? (
                        <span className="text-[8px] font-bold uppercase text-amber-700 dark:text-amber-300">
                          Warm
                        </span>
                      ) : row.isPR ? (
                        <span className="text-[8px] font-bold uppercase text-amber-600 dark:text-amber-400">
                          PR
                        </span>
                      ) : null}
                    </div>

                    {isDurationMode ? (
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={7200}
                        value={row.durationSec === 0 ? "" : row.durationSec}
                        placeholder={String(defaultValue)}
                        onChange={(e) =>
                          handleFieldChange(idx, "durationSec", e.target.value)
                        }
                        className="w-full min-h-[40px] px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-sm font-mono font-bold text-[var(--fg)] tabular-nums focus:outline-none focus:border-[var(--primary)]"
                      />
                    ) : (
                      <>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={500}
                          step="0.5"
                          value={row.weightKg === 0 ? "" : row.weightKg}
                          placeholder="0"
                          onChange={(e) =>
                            handleFieldChange(idx, "weightKg", e.target.value)
                          }
                          className="w-full min-h-[40px] px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-sm font-mono font-bold text-[var(--fg)] tabular-nums focus:outline-none focus:border-[var(--primary)]"
                        />
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={500}
                          value={row.reps === 0 ? "" : row.reps}
                          placeholder={String(defaultValue)}
                          onChange={(e) =>
                            handleFieldChange(idx, "reps", e.target.value)
                          }
                          className="w-full min-h-[40px] px-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-sm font-mono font-bold text-[var(--fg)] tabular-nums focus:outline-none focus:border-[var(--primary)]"
                        />
                      </>
                    )}

                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={row.completed}
                      aria-label={`Mark set ${row.setNumber} complete`}
                      onClick={() => void handleToggleDone(idx)}
                      className={`w-11 h-10 mx-auto rounded-xl border flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                        row.completed
                          ? isWarmup
                            ? "bg-amber-500 border-amber-500 text-white"
                            : "bg-[var(--success)] border-[var(--success)] text-white"
                          : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg-muted)] hover:border-[var(--primary)]"
                      }`}
                    >
                      <Check className="w-4 h-4 stroke-[3]" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Add Warm-up / Working / Remove Controls */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleAddSet("warmup")}
                className="min-h-[40px] px-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-800 dark:text-amber-300 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer hover:bg-amber-500/20 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Warm-up</span>
              </button>
              <button
                type="button"
                onClick={() => handleAddSet("working")}
                className="flex-1 min-h-[40px] rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer hover:border-[var(--primary)]"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Working Set</span>
              </button>
              <button
                type="button"
                disabled={sets.length <= 1}
                onClick={handleRemoveLastSet}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg-muted)] text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 shrink-0"
                aria-label="Remove last set"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              data-testid="save-exercise-sets-btn"
              onClick={handleSaveExercise}
              className="w-full min-h-[46px] rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider cursor-pointer active:scale-[0.99] flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Save &amp; Start Rest Countdown</span>
            </button>
          </>
        )}
      </div>
    </ExerciseInfoSheet>
  );
}
