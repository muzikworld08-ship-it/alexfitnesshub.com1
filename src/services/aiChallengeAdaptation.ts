import type { AiPlanVersionEntry } from "../types/aiChallenge";
import type { AiWorkoutPlanDoc } from "./aiWorkoutRulesService";
import type { EligibleExerciseRecord } from "./aiExerciseLibraryMatcher";

export interface WeeklyCompletionStat {
  weekNumber: number;
  totalTrainingDays: number;
  completedTrainingDays: number;
  completionPercent: number;
  isComplete: boolean;
}

function defaultSessionId(programId: string, weekNumber: number, dayNumber: number): string {
  const safeProg = String(programId || "challenge")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_");
  return `aich_${safeProg}_w${Math.max(1, weekNumber)}_d${Math.max(1, dayNumber)}`;
}

/**
 * Computes accurate per-week and overall completion stats strictly across training days (recovery days excluded from denominator).
 */
export function computeWeeklyCompletionStats(
  weeks: AiWorkoutPlanDoc[],
  completedIds: string[],
  sessionIdBuilder: (programId: string, weekNumber: number, dayNumber: number) => string = defaultSessionId
): {
  perWeek: WeeklyCompletionStat[];
  totalTrainingDays: number;
  completedTrainingDays: number;
  overallPercent: number;
} {
  const doneSet = new Set(completedIds);
  const sorted = weeks
    .slice()
    .sort((a, b) => (Number(a.weekNumber) || 1) - (Number(b.weekNumber) || 1));

  let totalTrainingDays = 0;
  let completedTrainingDays = 0;
  const perWeek: WeeklyCompletionStat[] = sorted.map((w) => {
    const wk = Math.max(1, Math.round(Number(w.weekNumber) || 1));
    const trainingDays = (Array.isArray(w.days) ? w.days : []).filter(
      (d) => d.isRecoveryDay !== true && Array.isArray(d.drills) && d.drills.length > 0
    );
    const doneCount = trainingDays.filter((d) =>
      doneSet.has(sessionIdBuilder(w.programId, wk, Number(d.dayNumber) || 1))
    ).length;

    totalTrainingDays += trainingDays.length;
    completedTrainingDays += doneCount;

    const pct =
      trainingDays.length > 0 ? Math.round((doneCount / trainingDays.length) * 100) : 0;
    return {
      weekNumber: wk,
      totalTrainingDays: trainingDays.length,
      completedTrainingDays: doneCount,
      completionPercent: pct,
      isComplete: trainingDays.length > 0 && doneCount >= trainingDays.length,
    };
  });

  const overallPercent =
    totalTrainingDays > 0
      ? Math.round((completedTrainingDays / totalTrainingDays) * 100)
      : 0;

  return {
    perWeek,
    totalTrainingDays,
    completedTrainingDays,
    overallPercent,
  };
}

/**
 * Replaces a single drill on an uncompleted day using a verified real-GIF exercise from Stage 3 pool.
 * Increments programme version and appends versionHistory without altering completed history.
 */
export function applyDrillSubstitutionToWeekPlan(params: {
  weekPlan: AiWorkoutPlanDoc;
  dayNumber: number;
  oldExerciseId: string;
  replacement: EligibleExerciseRecord;
  updatedBy: string;
  note?: string;
}): {
  ok: boolean;
  updatedPlan?: AiWorkoutPlanDoc;
  oldExerciseName?: string;
  error?: string;
} {
  const { weekPlan, dayNumber, oldExerciseId, replacement, updatedBy, note } = params;
  if (!replacement?.id || !replacement?.gifUrl) {
    return { ok: false, error: "Replacement exercise must have a verified GIF demonstration." };
  }

  let found = false;
  let oldExerciseName = "";
  const nowIso = new Date().toISOString();

  const updatedDays = (Array.isArray(weekPlan.days) ? weekPlan.days : []).map((d) => {
    if (Number(d.dayNumber) !== Number(dayNumber) || d.isRecoveryDay) return d;

    const alreadyInDay = d.drills.some(
      (drill) =>
        drill.exerciseId.toLowerCase() === replacement.id.toLowerCase() &&
        drill.exerciseId.toLowerCase() !== oldExerciseId.toLowerCase()
    );
    if (alreadyInDay) {
      return d;
    }

    const drills = d.drills.map((drill) => {
      if (drill.exerciseId !== oldExerciseId) return drill;
      found = true;
      oldExerciseName = drill.exerciseName;
      return {
        ...drill,
        exerciseId: replacement.id,
        exerciseName: replacement.name,
        equipment: replacement.equipment,
        muscleGroup: replacement.muscleGroup,
        gifUrl: replacement.gifUrl,
        note: note
          ? note.slice(0, 200)
          : `Swapped for ${drill.exerciseName} to better match your preferences.`,
      };
    });

    return { ...d, drills };
  });

  if (!found) {
    return {
      ok: false,
      error: "Could not swap this exercise (it may already be in this workout day or not found).",
    };
  }

  const nextVersion = Math.max(1, Math.round(Number(weekPlan.version) || 1)) + 1;
  const entry: AiPlanVersionEntry = {
    version: nextVersion,
    summary: `Day ${dayNumber}: ${oldExerciseName} → ${replacement.name}`,
    updatedBy: String(updatedBy || "member").slice(0, 128),
    updatedAt: nowIso,
    ...(note ? { note: note.slice(0, 200) } : {}),
  };

  const nextHistory = [
    entry,
    ...(Array.isArray(weekPlan.versionHistory) ? weekPlan.versionHistory : []),
  ].slice(0, 20);

  return {
    ok: true,
    oldExerciseName,
    updatedPlan: {
      ...weekPlan,
      days: updatedDays,
      version: nextVersion,
      versionHistory: nextHistory,
      updatedAt: nowIso,
    },
  };
}

/**
 * Merges a newly adapted weekly AI plan while strictly preserving every already-completed day verbatim.
 * Increments version and appends versionHistory entry explaining the adaptation.
 */
export function mergeAdaptedWeekPreservingCompletedDays(params: {
  existingWeek: AiWorkoutPlanDoc;
  adaptedWeek: AiWorkoutPlanDoc;
  completedIds: string[];
  updatedBy: string;
  adaptationSummary: string;
  sessionIdBuilder?: (programId: string, weekNumber: number, dayNumber: number) => string;
}): AiWorkoutPlanDoc {
  const { existingWeek, adaptedWeek, completedIds, updatedBy, adaptationSummary } = params;
  const buildId = params.sessionIdBuilder || defaultSessionId;
  const doneSet = new Set(completedIds);
  const wk = Math.max(1, Math.round(Number(existingWeek.weekNumber) || 1));

  const existingByDay = new Map<number, AiWorkoutPlanDoc["days"][number]>();
  for (const d of existingWeek.days || []) {
    existingByDay.set(Number(d.dayNumber), d);
  }

  const mergedDays = (adaptedWeek.days || []).map((newDay) => {
    const dayNum = Number(newDay.dayNumber);
    const sid = buildId(existingWeek.programId, wk, dayNum);
    if (doneSet.has(sid) && existingByDay.has(dayNum)) {
      return existingByDay.get(dayNum)!;
    }
    return newDay;
  });

  const nowIso = new Date().toISOString();
  const nextVersion = Math.max(1, Math.round(Number(existingWeek.version) || 1)) + 1;
  const preservedCount = mergedDays.filter((d) =>
    doneSet.has(buildId(existingWeek.programId, wk, Number(d.dayNumber)))
  ).length;

  const entry: AiPlanVersionEntry = {
    version: nextVersion,
    summary: adaptationSummary.slice(0, 180),
    updatedBy: String(updatedBy || "member").slice(0, 128),
    updatedAt: nowIso,
    ...(preservedCount > 0
      ? { note: `Preserved ${preservedCount} completed day(s) unchanged.` }
      : {}),
  };

  return {
    ...adaptedWeek,
    planId: existingWeek.planId,
    createdAt: existingWeek.createdAt,
    days: mergedDays,
    trainingDayCount: mergedDays.filter((d) => !d.isRecoveryDay && d.drills.length > 0).length,
    recoveryDayCount: mergedDays.filter((d) => d.isRecoveryDay).length,
    version: nextVersion,
    versionHistory: [
      entry,
      ...(Array.isArray(existingWeek.versionHistory) ? existingWeek.versionHistory : []),
    ].slice(0, 20),
    updatedAt: nowIso,
  };
}
