import type { RankingMetric, StrengthExercise } from "../types/strength";

export const DAILY_SUBMISSION_LIMIT = 5;

/** Epley estimated 1RM formula. Returns rounded kg. */
export function calculateEstimated1RM(weightKg: number, reps: number): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return 0;
  const r = Math.max(1, Math.min(30, Math.round(reps || 1)));
  if (r === 1) return Math.round(weightKg * 10) / 10;
  return Math.round(weightKg * (1 + r / 30) * 10) / 10;
}

/** Overall strength score = (Bench 1RM + Squat 1RM + Deadlift 1RM) / bodyweightKg. */
export function calculateOverallStrengthScore(
  bench1RM: number,
  squat1RM: number,
  deadlift1RM: number,
  bodyweightKg: number
): number {
  if (!Number.isFinite(bodyweightKg) || bodyweightKg < 25) return 0;
  const total = Math.max(0, bench1RM) + Math.max(0, squat1RM) + Math.max(0, deadlift1RM);
  if (total <= 0) return 0;
  return Math.round((total / bodyweightKg) * 100) / 100;
}

export function formatDurationSeconds(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

export function computeRecordScore(params: {
  exercise: StrengthExercise;
  weightKg?: number | null;
  reps?: number | null;
  durationSec?: number | null;
}): { score: number; estimated1RM: number | null; displayValue: string; flaggedImplausible: boolean } {
  const { exercise, weightKg = 0, reps = 0, durationSec = 0 } = params;
  const w = Number(weightKg) || 0;
  const r = Number(reps) || 0;
  const d = Number(durationSec) || 0;

  let score = 0;
  let estimated1RM: number | null = null;
  let displayValue = "";
  let flaggedImplausible = false;

  if (exercise.metric === "1rm") {
    estimated1RM = calculateEstimated1RM(w, r || 1);
    score = estimated1RM;
    displayValue = `${estimated1RM.toFixed(1)} kg est. 1RM`;
    if (w > 450 || estimated1RM > 550) flaggedImplausible = true;
  } else if (exercise.metric === "reps") {
    score = Math.max(0, Math.round(r));
    displayValue = `${score} reps`;
    if (score > 250) flaggedImplausible = true;
  } else if (exercise.metric === "weight_reps") {
    score = Math.round(Math.max(0, w) * Math.max(1, r));
    displayValue = `${w} kg × ${Math.max(1, Math.round(r))}`;
    if (w > 400 || r > 150) flaggedImplausible = true;
  } else if (exercise.metric === "skips") {
    score = Math.max(0, Math.round(r));
    displayValue = `${score} skips`;
    if (score > 650) flaggedImplausible = true;
  } else if (exercise.metric === "time_asc") {
    if (exercise.id === "ex_plank_hold") {
      score = Math.max(0, Math.round(d));
      displayValue = `${formatDurationSeconds(d)} hold`;
      if (d > 3600) flaggedImplausible = true;
    } else {
      // Lower time is better; store negative or raw seconds?
      // Use positive inverse score (100000 - sec) so ORDER BY score DESC ranks fastest first!
      const sec = Math.max(1, Math.round(d));
      score = Math.max(1, 100000 - sec);
      displayValue = formatDurationSeconds(sec);
      if (exercise.id === "ex_run_5k" && sec < 750) flaggedImplausible = true;
      if (exercise.id === "ex_row_2k" && sec < 320) flaggedImplausible = true;
      if (exercise.id === "ex_cycle_20k" && sec < 1200) flaggedImplausible = true;
    }
  }

  return { score, estimated1RM, displayValue, flaggedImplausible };
}

export function buildDedupeKey(
  userId: string,
  exerciseId: string,
  dateKey: string,
  score: number
): string {
  return `${userId}_${exerciseId}_${dateKey}_${Math.round(score * 10)}`;
}

export function isEvidenceRequired(
  exercise: StrengthExercise,
  weightKg?: number | null,
  reps?: number | null
): boolean {
  const thresh = exercise.evidenceThreshold;
  if (!thresh) return false;
  if (exercise.metric === "1rm") return (Number(weightKg) || 0) >= thresh;
  if (exercise.metric === "reps") return (Number(reps) || 0) >= thresh;
  return false;
}

export function isLowerTimeMetric(metric: RankingMetric, exerciseId: string): boolean {
  return metric === "time_asc" && exerciseId !== "ex_plank_hold";
}
