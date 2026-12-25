import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Clock,
  Minus,
  Plus,
  Timer,
  Trophy,
  X,
} from "lucide-react";
import ExerciseInfoSheet from "./ExerciseInfoSheet";
import { triggerHaptic } from "../platform/nativeBridge";
import {
  evaluateSetPR,
  loadLocalExercisePRs,
  saveExercisePR,
  type ExercisePRRecord,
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
  onSetsChange: (sets: SetLogEntry[]) => void;
}

function parseInitialNumber(label: string, fallback: number): number {
  const m = String(label || "").match(/\d+/);
  if (!m) return fallback;
  const n = parseInt(m[0], 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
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
  onSetsChange,
}: WorkoutSetLoggerSheetProps) {
  const defaultSetsCount = Math.min(8, Math.max(1, Number(targetSets) || 3));
  const defaultValue = parseInitialNumber(
    targetRepsLabel,
    isDurationMode ? 45 : 10
  );

  const [sets, setSets] = useState<SetLogEntry[]>(() => {
    if (initialSets && initialSets.length > 0) return initialSets;
    return Array.from({ length: defaultSetsCount }, (_, idx) => ({
      setNumber: idx + 1,
      weightKg: 0,
      reps: isDurationMode ? 0 : defaultValue,
      durationSec: isDurationMode ? defaultValue : 0,
      completed: false,
      isPR: false,
    }));
  });

  const [restRemaining, setRestRemaining] = useState<number>(0);
  const [prBannerText, setPrBannerText] = useState<string | null>(null);
  const [currentPR, setCurrentPR] = useState<ExercisePRRecord | undefined>(() => {
    const map = loadLocalExercisePRs(userId);
    return map[exerciseId] || undefined;
  });
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const map = loadLocalExercisePRs(userId);
    setCurrentPR(map[exerciseId] || undefined);
    if (initialSets && initialSets.length > 0) {
      setSets(initialSets);
    } else {
      setSets(
        Array.from({ length: defaultSetsCount }, (_, idx) => ({
          setNumber: idx + 1,
          weightKg: 0,
          reps: isDurationMode ? 0 : defaultValue,
          durationSec: isDurationMode ? defaultValue : 0,
          completed: false,
          isPR: false,
        }))
      );
    }
    setPrBannerText(null);
  }, [open, exerciseId, userId, defaultSetsCount, defaultValue, isDurationMode]);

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
        if (prev <= 1) {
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

  const handleToggleDone = async (idx: number) => {
    const row = sets[idx];
    if (!row) return;
    const willComplete = !row.completed;
    let markedPR = false;

    if (willComplete) {
      void triggerHaptic("light");
      const result = evaluateSetPR({
        previous: currentPR,
        weightKg: row.weightKg,
        reps: row.reps,
        durationSec: row.durationSec,
        isDurationMode,
      });

      const hasBetterNumbers =
        result.nextRecord.bestWeightKg > (currentPR?.bestWeightKg || 0) ||
        result.nextRecord.bestRepsAtWeight > (currentPR?.bestRepsAtWeight || 0) ||
        result.nextRecord.bestDurationSec > (currentPR?.bestDurationSec || 0) ||
        result.nextRecord.bestVolumeKg > (currentPR?.bestVolumeKg || 0);

      if (hasBetterNumbers) {
        const updatedRecord: ExercisePRRecord = {
          exerciseId,
          exerciseName,
          ...result.nextRecord,
          updatedAt: new Date().toISOString(),
        };
        setCurrentPR(updatedRecord);
        void saveExercisePR(userId, updatedRecord);
      }

      if (result.isPR) {
        markedPR = true;
        void triggerHaptic("medium");
        setPrBannerText(
          isDurationMode
            ? `New PR: ${row.durationSec}s`
            : row.weightKg > 0
              ? `New PR: ${row.weightKg} kg × ${row.reps}`
              : `New PR: ${row.reps} reps`
        );
      }

      // Auto-start rest timer when completing a set
      const safeRest = Math.max(15, Math.min(600, Math.round(restSeconds || 60)));
      setRestRemaining(safeRest);
    }

    const next = sets.map((s, i) =>
      i === idx ? { ...s, completed: willComplete, isPR: willComplete ? markedPR : false } : s
    );
    commitSets(next);
  };

  const handleAddSet = () => {
    const last = sets[sets.length - 1];
    const next = [
      ...sets,
      {
        setNumber: sets.length + 1,
        weightKg: last?.weightKg || 0,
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

  const completedCount = sets.filter((s) => s.completed).length;

  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  return (
    <ExerciseInfoSheet
      open={open}
      title={isDurationMode ? "Log Duration Sets" : "Log Sets & Weight"}
      subtitle={`${exerciseName} · ${completedCount}/${sets.length} done`}
      onClose={onClose}
    >
      <div className="space-y-3 pb-2">
        {/* Previous PR summary */}
        {currentPR && (currentPR.bestWeightKg > 0 || currentPR.bestRepsAtWeight > 0 || currentPR.bestDurationSec > 0) && (
          <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-[var(--fg-muted)]">
              <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>Personal Best</span>
            </div>
            <span className="font-mono font-black text-[var(--fg)] tabular-nums">
              {isDurationMode
                ? `${currentPR.bestDurationSec}s`
                : currentPR.bestWeightKg > 0
                  ? `${currentPR.bestWeightKg} kg × ${currentPR.bestRepsAtWeight}`
                  : `${currentPR.bestRepsAtWeight} reps`}
            </span>
          </div>
        )}

        {/* Live PR toast */}
        {prBannerText && (
          <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3 py-2 flex items-center justify-between gap-2 text-xs font-black text-amber-700 dark:text-amber-300">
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
                <div className="text-lg font-mono font-black text-[var(--fg)] tabular-nums leading-tight">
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
                className="min-h-[34px] px-2.5 rounded-lg bg-[var(--primary)] text-white text-[11px] font-black uppercase cursor-pointer"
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
              ? "grid-cols-[42px_minmax(0,1fr)_52px]"
              : "grid-cols-[36px_minmax(0,1fr)_minmax(0,1fr)_52px]"
          }`}
        >
          <span>Set</span>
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
          {sets.map((row, idx) => (
            <div
              key={row.setNumber}
              className={`grid gap-2 items-center rounded-xl border p-2 transition-colors ${
                isDurationMode
                  ? "grid-cols-[42px_minmax(0,1fr)_52px]"
                  : "grid-cols-[36px_minmax(0,1fr)_minmax(0,1fr)_52px]"
              } ${
                row.completed
                  ? "bg-[var(--success)]/10 border-[var(--success)]/35"
                  : "bg-[var(--surface-2)] border-[var(--line)]"
              }`}
            >
              <div className="flex flex-col items-center justify-center">
                <span className="text-xs font-mono font-black text-[var(--fg)] tabular-nums">
                  {row.setNumber}
                </span>
                {row.isPR && (
                  <span className="text-[8px] font-black uppercase text-amber-600 dark:text-amber-400">
                    PR
                  </span>
                )}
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
                    ? "bg-[var(--success)] border-[var(--success)] text-white"
                    : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg-muted)] hover:border-[var(--primary)]"
                }`}
              >
                <Check className="w-4 h-4 stroke-[3]" />
              </button>
            </div>
          ))}
        </div>

        {/* Add / Remove Set Controls */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={handleAddSet}
            className="flex-1 min-h-[40px] rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer hover:border-[var(--primary)]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Set</span>
          </button>
          <button
            type="button"
            disabled={sets.length <= 1}
            onClick={handleRemoveLastSet}
            className="min-h-[40px] px-3.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg-muted)] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Minus className="w-3.5 h-3.5" />
            <span>Remove</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider cursor-pointer active:scale-[0.99]"
        >
          Done Logging
        </button>
      </div>
    </ExerciseInfoSheet>
  );
}
