import React, { useMemo, useState } from "react";
import {
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  Dumbbell,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  Utensils,
  X,
} from "lucide-react";
import {
  evaluateSetPR,
  findLocalExercisePR,
  findLocalLastSets,
  saveExercisePR,
  saveLastExerciseSets,
  saveWorkoutFeedback,
  type MusclePumpLevel,
  type SetLogEntry,
  type SorenessLevel,
  type WorkloadLevel,
} from "../services/workoutFeedbackService";
import { formatLocalTime } from "../services/dateTimeService";
import { getNextLocalMidnightMs, getUserTimeZone } from "../utils/timezone";
import { triggerHaptic } from "../platform/nativeBridge";

export interface PostWorkoutExerciseSummary {
  id: string;
  name: string;
  targetSets: number;
  targetReps: string;
  muscleGroup?: string;
}

export interface PostWorkoutPreFillPayload {
  title: string;
  workoutType: string;
  tonnageKg?: number;
  timeHours?: number;
  timeMinutes?: number;
  personalRecords: Array<{ exerciseName: string; oneRmKg: number }>;
  captionHint?: string;
}

interface PostWorkoutCheckInModalProps {
  open: boolean;
  userId: string;
  userTimeZone?: string;
  programId: string;
  programTitle: string;
  dayNumber: number;
  workoutTitle: string;
  durationSeconds: number;
  exercises: PostWorkoutExerciseSummary[];
  initialSetLogs?: Record<string, SetLogEntry[]>;
  initialDifficultyRating?: string;
  unlockAtMs?: number;
  onShareToFeed: (payload: PostWorkoutPreFillPayload) => void;
  onOpenNutrition: () => void;
  onClose: () => void;
}

interface EditableSetRow {
  weightKg: string;
  reps: string;
}

const FEELING_OPTIONS: Array<{
  id: WorkloadLevel;
  label: string;
  sub: string;
}> = [
  { id: "too_easy", label: "Easy & Energized", sub: "Could push heavier next time" },
  { id: "just_right", label: "Strong & Dialed In", sub: "Solid challenge, felt great" },
  { id: "hard", label: "Tough & Rewarding", sub: "Worked hard, good fatigue" },
  { id: "too_hard", label: "Exhausted", sub: "Need extra recovery today" },
];

const SORENESS_OPTIONS: Array<{ id: SorenessLevel; label: string }> = [
  { id: "none", label: "Fresh" },
  { id: "mild", label: "Light" },
  { id: "moderate", label: "Moderate" },
  { id: "high", label: "Very Sore" },
];

const PUMP_OPTIONS: Array<{ id: MusclePumpLevel; label: string }> = [
  { id: "low", label: "Light" },
  { id: "good", label: "Good" },
  { id: "great", label: "Great" },
  { id: "strong", label: "Insane" },
];

function parseTargetCount(raw: string | number, fallback: number): number {
  const m = String(raw || "").match(/\d+/);
  if (!m) return fallback;
  const n = parseInt(m[0], 10);
  return Number.isFinite(n) && n > 0 ? Math.min(8, n) : fallback;
}

export const PostWorkoutCheckInModal: React.FC<PostWorkoutCheckInModalProps> = ({
  open,
  userId,
  userTimeZone,
  programId,
  programTitle,
  dayNumber,
  workoutTitle,
  durationSeconds,
  exercises,
  initialSetLogs,
  initialDifficultyRating,
  unlockAtMs,
  onShareToFeed,
  onOpenNutrition,
  onClose,
}) => {
  const tz = getUserTimeZone(userTimeZone);
  const effectiveUnlockMs = useMemo(
    () => (unlockAtMs && unlockAtMs > Date.now() ? unlockAtMs : getNextLocalMidnightMs(Date.now(), tz)),
    [unlockAtMs, tz]
  );

  const [step, setStep] = useState<"log" | "feel" | "share">("log");
  const [savingSets, setSavingSets] = useState(false);
  const [savingFeel, setSavingFeel] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [rowsByExercise, setRowsByExercise] = useState<Record<string, EditableSetRow[]>>(() => {
    const out: Record<string, EditableSetRow[]> = {};
    exercises.forEach((ex) => {
      const pre = initialSetLogs?.[ex.id] || initialSetLogs?.[ex.name];
      if (Array.isArray(pre) && pre.length > 0) {
        out[ex.id] = pre.map((s) => ({
          weightKg: s.weightKg > 0 ? String(s.weightKg) : "",
          reps: s.reps > 0 ? String(s.reps) : "",
        }));
        return;
      }
      const prev = findLocalLastSets(userId, ex.id) || findLocalLastSets(userId, ex.name);
      const count = Math.max(1, parseTargetCount(ex.targetSets, 3));
      const defaultReps = parseTargetCount(ex.targetReps, 10);
      out[ex.id] = Array.from({ length: count }, (_, idx) => {
        const lastSet = prev?.sets?.[idx] || prev?.sets?.[0];
        return {
          weightKg: lastSet && lastSet.weightKg > 0 ? String(lastSet.weightKg) : "",
          reps:
            lastSet && lastSet.reps > 0
              ? String(lastSet.reps)
              : String(defaultReps),
        };
      });
    });
    return out;
  });

  const [workload, setWorkload] = useState<WorkloadLevel>(() => {
    const lower = String(initialDifficultyRating || "").toLowerCase();
    if (lower.includes("easy")) return "too_easy";
    if (lower.includes("hard") || lower.includes("tough")) return "hard";
    return "just_right";
  });
  const [soreness, setSoreness] = useState<SorenessLevel>("mild");
  const [pump, setPump] = useState<MusclePumpLevel>("good");
  const [feelingNote, setFeelingNote] = useState("");
  const [savedSummary, setSavedSummary] = useState<{
    tonnageKg: number;
    prs: Array<{ exerciseName: string; oneRmKg: number }>;
  }>({ tonnageKg: 0, prs: [] });

  if (!open) return null;

  const computedLiveTonnage = Math.round(
    Object.values(rowsByExercise).reduce((sum, rows) => {
      return (
        sum +
        rows.reduce((rSum, row) => {
          const w = parseFloat(row.weightKg);
          const r = parseInt(row.reps, 10);
          if (Number.isFinite(w) && w > 0 && Number.isFinite(r) && r > 0) {
            return rSum + w * r;
          }
          return rSum;
        }, 0)
      );
    }, 0)
  );

  const totalMinutes = Math.max(1, Math.round(durationSeconds / 60));
  const timeHours = Math.floor(totalMinutes / 60);
  const timeMinutes = totalMinutes % 60;
  const unlockDate = Number.isFinite(effectiveUnlockMs) && effectiveUnlockMs > 0 ? new Date(effectiveUnlockMs) : null;
  const unlockLabel = unlockDate && !Number.isNaN(unlockDate.getTime()) ? formatLocalTime(unlockDate.toISOString()) : "Midnight";

  const handleUpdateRow = (exId: string, idx: number, field: keyof EditableSetRow, val: string) => {
    const cleaned = val.replace(field === "weightKg" ? /[^0-9.]/g : /[^0-9]/g, "");
    setRowsByExercise((prev) => ({
      ...prev,
      [exId]: (prev[exId] || []).map((row, i) => (i === idx ? { ...row, [field]: cleaned } : row)),
    }));
  };

  const handleAddSet = (exId: string) => {
    setRowsByExercise((prev) => {
      const current = prev[exId] || [];
      if (current.length >= 10) return prev;
      const last = current[current.length - 1];
      return {
        ...prev,
        [exId]: [...current, { weightKg: last?.weightKg || "", reps: last?.reps || "10" }],
      };
    });
  };

  const handleRemoveSet = (exId: string, idx: number) => {
    setRowsByExercise((prev) => {
      const current = prev[exId] || [];
      if (current.length <= 1) return prev;
      return {
        ...prev,
        [exId]: current.filter((_, i) => i !== idx),
      };
    });
  };

  const handleSaveSetsAndContinue = async () => {
    setSavingSets(true);
    setErrorMsg(null);
    let totalTonnage = 0;
    const hitPRs: Array<{ exerciseName: string; oneRmKg: number }> = [];

    try {
      await Promise.allSettled(
        exercises.map(async (ex) => {
          const rows = rowsByExercise[ex.id] || [];
          const normalizedSets: SetLogEntry[] = rows
            .map((row, idx) => {
              const weightKg = Math.max(0, parseFloat(row.weightKg) || 0);
              const reps = Math.max(0, parseInt(row.reps, 10) || 0);
              if (weightKg <= 0 && reps <= 0) return null;
              if (weightKg > 0 && reps > 0) {
                totalTonnage += weightKg * reps;
              }
              return {
                setNumber: idx + 1,
                setType: "working" as const,
                weightKg,
                reps,
                durationSec: 0,
                completed: true,
                isPR: false,
              };
            })
            .filter(Boolean) as SetLogEntry[];

          if (normalizedSets.length === 0) return;

          const existingPR = findLocalExercisePR(userId, ex.id) || findLocalExercisePR(userId, ex.name);
          let bestEstimated1Rm = 0;
          let bestVolume = existingPR?.bestVolumeKg || 0;
          let bestWeight = existingPR?.bestWeightKg || 0;
          let bestRepsAtWeight = existingPR?.bestRepsAtWeight || 0;
          for (const s of normalizedSets) {
            if (s.weightKg > 0 && s.reps > 0) {
              const prEval = evaluateSetPR({
                previous: existingPR,
                weightKg: s.weightKg,
                reps: s.reps,
                durationSec: 0,
                isDurationMode: false,
                setType: s.setType,
              });
              const est1Rm = s.reps === 1 ? s.weightKg : Math.round(s.weightKg * (1 + s.reps / 30) * 10) / 10;
              if (prEval.isPR && est1Rm > bestEstimated1Rm) {
                bestEstimated1Rm = est1Rm;
                bestWeight = prEval.nextRecord.bestWeightKg;
                bestRepsAtWeight = prEval.nextRecord.bestRepsAtWeight;
                bestVolume = prEval.nextRecord.bestVolumeKg;
              }
            }
          }

          if (bestEstimated1Rm > 0) {
            hitPRs.push({ exerciseName: ex.name, oneRmKg: bestEstimated1Rm });
            await saveExercisePR(userId, {
              exerciseId: ex.id,
              exerciseName: ex.name,
              bestWeightKg: bestWeight,
              bestRepsAtWeight,
              bestDurationSec: 0,
              bestVolumeKg: bestVolume,
              updatedAt: new Date().toISOString(),
            });
          }

          await saveLastExerciseSets(userId, ex.id, ex.name, normalizedSets);
        })
      );

      setSavedSummary({ tonnageKg: Math.round(totalTonnage), prs: hitPRs });
      void triggerHaptic("light");
      setStep("feel");
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not save your sets right now. You can continue.");
      setStep("feel");
    } finally {
      setSavingSets(false);
    }
  };

  const handleSaveFeelingAndContinue = async () => {
    setSavingFeel(true);
    setErrorMsg(null);
    const totalSetsCount = Object.values(rowsByExercise).reduce((acc, r) => acc + r.length, 0);
    try {
      await saveWorkoutFeedback({
        userId,
        programId,
        dayNumber,
        workoutTitle,
        soreness,
        jointPain: "none",
        joints: [],
        pump,
        workload,
        note: feelingNote.trim().slice(0, 300),
        setsLogged: totalSetsCount,
        totalVolumeKg: savedSummary.tonnageKg || computedLiveTonnage,
        prsHit: savedSummary.prs.length,
      });
      void triggerHaptic("medium");
      setStep("share");
    } catch (err: any) {
      setErrorMsg(err?.message || "Feedback saved locally.");
      setStep("share");
    } finally {
      setSavingFeel(false);
    }
  };

  const buildSharePayload = (): PostWorkoutPreFillPayload => ({
    title: workoutTitle || `Day ${dayNumber} Workout`,
    workoutType: "Strength",
    tonnageKg: savedSummary.tonnageKg > 0 ? savedSummary.tonnageKg : computedLiveTonnage > 0 ? computedLiveTonnage : undefined,
    timeHours: timeHours > 0 ? timeHours : undefined,
    timeMinutes: timeMinutes > 0 || timeHours === 0 ? timeMinutes : undefined,
    personalRecords: savedSummary.prs,
    captionHint: feelingNote.trim()
      ? feelingNote.trim()
      : `Finished Day ${dayNumber} of ${programTitle}!`,
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#1E1E20] border border-white/10 text-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 pt-4 pb-3 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-widest text-[#F5A623] flex items-center gap-1.5">
              {step === "log" ? (
                <>
                  <Dumbbell className="w-3.5 h-3.5" />
                  <span>Step 1 of 3 · Log Workout</span>
                </>
              ) : step === "feel" ? (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Step 2 of 3 · How You Feel</span>
                </>
              ) : (
                <>
                  <Trophy className="w-3.5 h-3.5" />
                  <span>Step 3 of 3 · Share &amp; Refuel</span>
                </>
              )}
            </p>
            <h2 className="text-base sm:text-lg font-black text-white truncate mt-0.5">
              {step === "log"
                ? "Add Your Sets, Reps & Weights"
                : step === "feel"
                ? "How Did Today's Workout Feel?"
                : "Today's Workout Is Locked Until 12:00 AM"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close post-workout check-in"
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-[#8E8E93] hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Progress indicator bar */}
          <div className="grid grid-cols-3 gap-1.5">
            <div className={`h-1 rounded-full ${step === "log" || step === "feel" || step === "share" ? "bg-[#E10600]" : "bg-white/15"}`} />
            <div className={`h-1 rounded-full ${step === "feel" || step === "share" ? "bg-[#E10600]" : "bg-white/15"}`} />
            <div className={`h-1 rounded-full ${step === "share" ? "bg-[#F5A623]" : "bg-white/15"}`} />
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-[#E10600]/15 border border-[#E10600]/40 px-3 py-2 text-xs text-red-200">
              {errorMsg}
            </div>
          )}

          {step === "log" && (
            <div className="space-y-3">
              <div className="rounded-2xl bg-[#121214] border border-white/10 px-4 py-3 flex items-center justify-between text-xs">
                <span className="text-[#8E8E93]">Live Tonnage</span>
                <span className="font-black text-white tabular-nums">
                  {computedLiveTonnage.toLocaleString()} <span className="text-[#8E8E93] font-semibold">kg</span>
                </span>
              </div>

              {exercises.map((ex) => {
                const rows = rowsByExercise[ex.id] || [];
                return (
                  <div
                    key={ex.id}
                    className="rounded-2xl bg-[#141416] border border-white/10 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-black text-white leading-snug">{ex.name}</p>
                        <p className="text-[11px] text-[#8E8E93]">
                          Target: {ex.targetSets} sets · {ex.targetReps}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddSet(ex.id)}
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Set</span>
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <div className="grid grid-cols-[28px_1fr_1fr_28px] gap-2 text-[10px] font-bold uppercase tracking-wider text-[#8E8E93] px-1">
                        <span>#</span>
                        <span>Weight (kg)</span>
                        <span>Reps</span>
                        <span />
                      </div>
                      {rows.map((row, idx) => (
                        <div key={idx} className="grid grid-cols-[28px_1fr_1fr_28px] gap-2 items-center">
                          <span className="text-xs font-black text-[#8E8E93] text-center tabular-nums">
                            {idx + 1}
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="0"
                            value={row.weightKg}
                            onChange={(e) => handleUpdateRow(ex.id, idx, "weightKg", e.target.value)}
                            className="w-full h-9 px-2.5 rounded-xl bg-[#1E1E20] border border-white/15 text-sm font-bold text-white tabular-nums focus:outline-none focus:border-[#E10600]"
                          />
                          <input
                            type="text"
                            inputMode="numeric"
                            placeholder="10"
                            value={row.reps}
                            onChange={(e) => handleUpdateRow(ex.id, idx, "reps", e.target.value)}
                            className="w-full h-9 px-2.5 rounded-xl bg-[#1E1E20] border border-white/15 text-sm font-bold text-white tabular-nums focus:outline-none focus:border-[#E10600]"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveSet(ex.id, idx)}
                            disabled={rows.length <= 1}
                            aria-label="Remove set"
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8E8E93] hover:text-[#E10600] disabled:opacity-25 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {step === "feel" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#8E8E93]">
                  Overall Workout Feeling
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {FEELING_OPTIONS.map((opt) => {
                    const active = workload === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setWorkload(opt.id)}
                        className={`w-full text-left px-4 py-3 rounded-2xl border transition cursor-pointer ${
                          active
                            ? "bg-[#E10600]/20 border-[#E10600] text-white"
                            : "bg-[#141416] border-white/10 text-white hover:border-white/25"
                        }`}
                      >
                        <p className="text-sm font-black">{opt.label}</p>
                        <p className="text-[11px] text-[#8E8E93] mt-0.5">{opt.sub}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#8E8E93]">
                  Muscle Soreness
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {SORENESS_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSoreness(opt.id)}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-bold cursor-pointer transition ${
                        soreness === opt.id
                          ? "bg-[#E10600] border-[#E10600] text-white"
                          : "bg-[#141416] border-white/10 text-[#8E8E93]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider text-[#8E8E93]">
                  Muscle Pump
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {PUMP_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPump(opt.id)}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-bold cursor-pointer transition ${
                        pump === opt.id
                          ? "bg-[#F5A623] border-[#F5A623] text-black"
                          : "bg-[#141416] border-white/10 text-[#8E8E93]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-[#8E8E93]">
                  Quick Note (optional)
                </label>
                <textarea
                  rows={2}
                  value={feelingNote}
                  onChange={(e) => setFeelingNote(e.target.value)}
                  placeholder="How did your energy and form feel today?"
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#141416] border border-white/15 text-sm text-white placeholder-[#8E8E93] focus:outline-none focus:border-[#E10600] resize-none"
                />
              </div>
            </div>
          )}

          {step === "share" && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-[#121214] border border-white/10 p-4 text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-[#E10600]/15 border border-[#E10600]/40 text-[#E10600] flex items-center justify-center mx-auto">
                  <Lock className="w-6 h-6" />
                </div>
                <p className="text-sm font-black text-white">
                  Workout Complete &amp; Locked
                </p>
                <p className="text-xs text-[#8E8E93] leading-relaxed">
                  Great session! Your next workout opens automatically at{" "}
                  <span className="text-white font-bold">12:00 AM</span>{" "}
                  ({unlockLabel}).
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl bg-[#141416] border border-white/10 p-3 text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93]">
                    Duration
                  </p>
                  <p className="text-lg font-black text-white tabular-nums mt-0.5 flex items-center justify-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#E10600]" />
                    <span>
                      {timeHours > 0 ? `${timeHours}h ${timeMinutes}m` : `${timeMinutes}m`}
                    </span>
                  </p>
                </div>
                <div className="rounded-2xl bg-[#141416] border border-white/10 p-3 text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#8E8E93]">
                    Tonnage Logged
                  </p>
                  <p className="text-lg font-black text-white tabular-nums mt-0.5">
                    {(savedSummary.tonnageKg || computedLiveTonnage).toLocaleString()}{" "}
                    <span className="text-xs font-semibold text-[#8E8E93]">kg</span>
                  </p>
                </div>
              </div>

              {savedSummary.prs.length > 0 && (
                <div className="rounded-2xl bg-[#F5A623]/10 border border-[#F5A623]/35 p-3 space-y-1.5">
                  <p className="text-[11px] font-black uppercase tracking-wider text-[#F5A623] flex items-center gap-1.5">
                    <Trophy className="w-3.5 h-3.5" />
                    <span>
                      {savedSummary.prs.length === 1
                        ? "New Personal Record"
                        : `${savedSummary.prs.length} New Personal Records`}
                    </span>
                  </p>
                  {savedSummary.prs.map((pr, i) => (
                    <div key={i} className="flex items-center justify-between text-xs">
                      <span className="font-bold text-white">{pr.exerciseName}</span>
                      <span className="font-black text-[#F5A623] tabular-nums">
                        {pr.oneRmKg} kg est. 1RM
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <p className="text-xs font-bold text-center text-[#8E8E93]">
                Want to share today&apos;s workout or refuel now?
              </p>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => onShareToFeed(buildSharePayload())}
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer shadow-lg"
                >
                  <Camera className="w-4 h-4" />
                  <span>Post Photo to Feed</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenNutrition}
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-[#141416] hover:bg-white/10 border border-white/15 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Utensils className="w-4 h-4 text-[#F5A623]" />
                  <span>Go to Nutrition</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-[#18181A] shrink-0">
          {step === "log" && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep("feel")}
                className="min-h-[44px] px-4 rounded-xl border border-white/15 text-xs font-bold text-[#8E8E93] hover:text-white cursor-pointer"
              >
                Skip
              </button>
              <button
                type="button"
                disabled={savingSets}
                onClick={() => void handleSaveSetsAndContinue()}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{savingSets ? "Saving..." : "Save & Continue"}</span>
              </button>
            </div>
          )}
          {step === "feel" && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep("log")}
                className="min-h-[44px] px-4 rounded-xl border border-white/15 text-xs font-bold text-[#8E8E93] hover:text-white cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                disabled={savingFeel}
                onClick={() => void handleSaveFeelingAndContinue()}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <span>{savingFeel ? "Saving..." : "Continue"}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
          {step === "share" && (
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              Done for Today
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default PostWorkoutCheckInModal;
