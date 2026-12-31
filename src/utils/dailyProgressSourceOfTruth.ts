import type { ActivityLog, NutritionProfile, ProgramProgressItem, UserProfile, WeightGoalLog } from "../types";
import type { CardioActivityRecord } from "../types/cardio";
import type { ProgramCatalogEntry } from "../constants/programCatalog";
import { CORE_PROGRAM_CATALOG_UI } from "../constants/programCatalog";
import { getLocalDateKey, resolveUserTimeZone } from "./timezone";
import { calculateConsistencyStreak } from "./streakManager";
import { addDaysToDateKey, readLocalNutritionEntries, saveNutritionEntry, type NutritionEntry } from "../services/nutritionService";
import { getCachedCardioActivities } from "../services/cardioService";
import { calculateNutritionProfileOrNull } from "./nutritionCalculator";
import { resolveSingleActiveChallenge } from "./trainingRecommendationEngine";
import { hasPaidAccess } from "./accessControl";

export const DAILY_PROGRESS_UPDATED_EVENT = "afh:daily-progress-updated";

export function dispatchDailyProgressUpdated(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(DAILY_PROGRESS_UPDATED_EVENT));
  } catch {}
}

export interface UnifiedWeeklySummary {
  win: string;
  toImprove: string;
  workoutsThisWeek: number;
  mealDaysThisWeek: number;
  hydratedDaysThisWeek: number;
}

export interface UnifiedDailySnapshot {
  todayKey: string;
  streakDays: number;
  bestStreakDays: number;
  workoutDoneToday: boolean;
  mealsLoggedToday: number;
  mealsGoalHit: boolean;
  waterMl: number;
  waterTargetMl: number;
  waterGlasses: number;
  waterGoalGlasses: number;
  waterGoalHit: boolean;
  caloriesIn: number;
  calorieTarget: number;
  caloriesRemaining: number;
  caloriesBurnedToday: number;
  currentWeightKg: number | null;
  targetWeightKg: number | null;
  activePlanCompletedDays: number;
  activePlanTotalDays: number;
  activePlanPct: number;
  weeklySummary: UnifiedWeeklySummary;
}

export interface UnifiedDailySnapshotInput {
  user?: UserProfile | null;
  activityLogs?: ActivityLog[];
  weightLogs?: WeightGoalLog[];
  nutritionEntries?: NutritionEntry[];
  cardioActivities?: CardioActivityRecord[];
  nutritionProfile?: NutritionProfile | null;
  programs?: ProgramCatalogEntry[];
  programProgress?: Record<string, ProgramProgressItem>;
  activeProgramId?: string | null;
  isPaidMember?: boolean;
  referenceDate?: Date;
}

function toLocalKeyFromRecord(raw: unknown, timeZone: string): string {
  if (!raw) return "";
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return "";
  return getLocalDateKey(parsed, timeZone);
}

export function resolveCanonicalWeightKg(
  user?: UserProfile | null,
  weightLogs: WeightGoalLog[] = [],
  nutritionEntries: NutritionEntry[] = []
): number | null {
  interface WeightCandidate {
    weightKg: number;
    timestamp: number;
  }
  const candidates: WeightCandidate[] = [];

  // 1. Profile weight
  const profileWeight = Number(user?.weight);
  if (Number.isFinite(profileWeight) && profileWeight > 0) {
    const rawUpdated = (user as any)?.updatedAt || (user as any)?.createdAt;
    const ts = rawUpdated ? new Date(rawUpdated).getTime() : 1;
    candidates.push({
      weightKg: profileWeight,
      timestamp: Number.isNaN(ts) ? 1 : ts,
    });
  }

  // 2. Weight logs
  if (Array.isArray(weightLogs)) {
    for (const w of weightLogs) {
      const val = Number(w.weight ?? (w as any).weightKg);
      if (Number.isFinite(val) && val > 0) {
        const ts = w.date ? new Date(w.date).getTime() : 0;
        candidates.push({
          weightKg: val,
          timestamp: Number.isNaN(ts) ? 0 : ts,
        });
      }
    }
  }

  // 3. Nutrition diary weight entries
  if (Array.isArray(nutritionEntries)) {
    for (const e of nutritionEntries) {
      if (e.type === "weight") {
        const val = Number((e as any).weightKg ?? (e as any).value ?? e.calories);
        if (Number.isFinite(val) && val > 0 && val < 500) {
          const ts = (e as any).createdAt
            ? new Date((e as any).createdAt).getTime()
            : e.date
            ? new Date(e.date).getTime()
            : 0;
          candidates.push({
            weightKg: val,
            timestamp: Number.isNaN(ts) ? 0 : ts,
          });
        }
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.timestamp - a.timestamp);
  return Math.round(candidates[0].weightKg * 10) / 10;
}

export function resolveCanonicalCalorieAndWaterTargets(
  user?: UserProfile | null,
  explicitProfile?: NutritionProfile | null
): { calorieTarget: number; waterTargetMl: number; waterGoalGlasses: number } {
  const np =
    explicitProfile ||
    user?.nutritionProfile ||
    calculateNutritionProfileOrNull(user || undefined);

  const calorieTarget =
    np && Number(np.calorieTarget) > 0 ? Math.round(Number(np.calorieTarget)) : 2000;
  const rawWaterMl =
    np && Number(np.waterTargetMl) > 0 ? Math.round(Number(np.waterTargetMl)) : 2000;
  const waterGoalGlasses = Math.max(6, Math.round(rawWaterMl / 250));
  const waterTargetMl = waterGoalGlasses * 250;
  return { calorieTarget, waterTargetMl, waterGoalGlasses };
}

export function computeWeeklySummaryFromLogs(params: {
  todayKey: string;
  timeZone: string;
  workoutDoneDates: Set<string>;
  nutritionEntries: NutritionEntry[];
  waterGoalGlasses: number;
}): UnifiedWeeklySummary {
  const { todayKey, workoutDoneDates, nutritionEntries, waterGoalGlasses } = params;
  const last7Keys: string[] = [];
  for (let i = 6; i >= 0; i--) {
    last7Keys.push(addDaysToDateKey(todayKey, -i));
  }
  const last7Set = new Set(last7Keys);

  let workoutsThisWeek = 0;
  last7Keys.forEach((k) => {
    if (workoutDoneDates.has(k)) workoutsThisWeek += 1;
  });

  const mealDates = new Set<string>();
  const waterMlByDay = new Map<string, number>();

  nutritionEntries.forEach((entry) => {
    const dk = String(entry.date || "").slice(0, 10);
    if (!last7Set.has(dk)) return;
    if (entry.type === "food" || !entry.type) {
      mealDates.add(dk);
    } else if (entry.type === "water") {
      const ml = Math.max(0, Math.round(Number(entry.waterMl) || (Number(entry.waterGlasses) || 0) * 250));
      waterMlByDay.set(dk, (waterMlByDay.get(dk) || 0) + ml);
    }
  });

  const mealDaysThisWeek = mealDates.size;
  const targetMlForWin = Math.max(1500, Math.round(waterGoalGlasses * 250 * 0.75));
  let hydratedDaysThisWeek = 0;
  waterMlByDay.forEach((ml) => {
    if (ml >= targetMlForWin) hydratedDaysThisWeek += 1;
  });

  // One clear win
  let win = "Start today's workout to build your first win this week.";
  if (workoutsThisWeek >= 4) {
    win = `${workoutsThisWeek} workouts finished this week`;
  } else if (mealDaysThisWeek >= 4) {
    win = `Logged meals on ${mealDaysThisWeek} days this week`;
  } else if (hydratedDaysThisWeek >= 4) {
    win = `Hit daily water target on ${hydratedDaysThisWeek} days`;
  } else if (workoutsThisWeek >= 1) {
    win = `${workoutsThisWeek} workout${workoutsThisWeek === 1 ? "" : "s"} completed this week`;
  } else if (mealDaysThisWeek >= 1) {
    win = `Tracked nutrition on ${mealDaysThisWeek} day${mealDaysThisWeek === 1 ? "" : "s"} this week`;
  } else if (hydratedDaysThisWeek >= 1) {
    win = `Hit hydration target on ${hydratedDaysThisWeek} day${hydratedDaysThisWeek === 1 ? "" : "s"}`;
  }

  // One thing to improve
  let toImprove = "Keep showing up daily to lock in momentum.";
  if (workoutsThisWeek < 3) {
    const needed = Math.max(1, 3 - workoutsThisWeek);
    toImprove = `Complete ${needed} more workout${needed === 1 ? "" : "s"} this week`;
  } else if (hydratedDaysThisWeek < 5) {
    toImprove = `Reach ${waterGoalGlasses} glasses of water more consistently`;
  } else if (mealDaysThisWeek < 5) {
    toImprove = "Log at least 1 meal daily for steady nutrition";
  }

  return {
    win,
    toImprove,
    workoutsThisWeek,
    mealDaysThisWeek,
    hydratedDaysThisWeek
  };
}

export function getUnifiedDailySnapshot(
  input: UnifiedDailySnapshotInput
): UnifiedDailySnapshot {
  const user = input.user || null;
  const uid = user?.uid || "guest";
  const timeZone = resolveUserTimeZone(user?.timeZone);
  const now = input.referenceDate || new Date();
  const todayKey = getLocalDateKey(now, timeZone);

  const activityLogs = Array.isArray(input.activityLogs) ? input.activityLogs : [];
  const weightLogs = Array.isArray(input.weightLogs) ? input.weightLogs : [];
  const cardioActivities = Array.isArray(input.cardioActivities)
    ? input.cardioActivities
    : getCachedCardioActivities(uid);
  const nutritionEntries = Array.isArray(input.nutritionEntries)
    ? input.nutritionEntries
    : readLocalNutritionEntries(uid);

  // Build unified workout/cardio date logs (skip entries that explicitly had 0 exercises completed)
  const validActivityDates: Array<{ date: string }> = [];
  const workoutDoneDates = new Set<string>();

  activityLogs.forEach((log) => {
    const exercisesDone = (log as any)?.exercisesCompleted;
    if (typeof exercisesDone === "number" && exercisesDone <= 0) return;
    const dk = toLocalKeyFromRecord(log.date, timeZone);
    if (dk) {
      validActivityDates.push({ date: dk });
      workoutDoneDates.add(dk);
    }
  });

  cardioActivities.forEach((cardio) => {
    if ((cardio as any)?.discarded) return;
    const dk = toLocalKeyFromRecord(cardio.date || cardio.startTime, timeZone);
    if (dk) {
      validActivityDates.push({ date: dk });
      workoutDoneDates.add(dk);
    }
  });

  const streakData = calculateConsistencyStreak(validActivityDates);
  const workoutDoneToday = workoutDoneDates.has(todayKey);

  // Food, active burn, & water for today from nutrition entries + cardio/workouts
  let caloriesIn = 0;
  let mealsLoggedToday = 0;
  let nutritionWaterMl = 0;
  let nutritionWaterGlasses = 0;
  let nutritionExerciseBurn = 0;

  nutritionEntries.forEach((entry) => {
    if (String(entry.date || "").slice(0, 10) !== todayKey) return;
    if (entry.type === "food" || !entry.type) {
      caloriesIn += Math.max(0, Math.round(Number(entry.calories) || 0));
      mealsLoggedToday += 1;
    } else if (entry.type === "water") {
      const ml = Math.round(Number(entry.waterMl) || (Number(entry.waterGlasses) || 0) * 250);
      const gl = Number(entry.waterGlasses) || Math.round(ml / 250);
      nutritionWaterMl += ml;
      nutritionWaterGlasses += gl;
    } else if (entry.type === "exercise") {
      nutritionExerciseBurn += Math.max(0, Math.round(Number(entry.calories) || 0));
    }
  });

  // Cardio + workout burns today
  let activityBurnToday = 0;
  activityLogs.forEach((log) => {
    if (toLocalKeyFromRecord(log.date, timeZone) !== todayKey) return;
    const exercisesDone = (log as any)?.exercisesCompleted;
    if (typeof exercisesDone === "number" && exercisesDone <= 0) return;
    const cals = Number((log as any)?.caloriesBurned);
    activityBurnToday += Number.isFinite(cals) && cals > 0 ? Math.round(cals) : 250;
  });
  cardioActivities.forEach((cardio) => {
    if (toLocalKeyFromRecord(cardio.date || cardio.startTime, timeZone) !== todayKey) return;
    activityBurnToday += Math.max(0, Math.round(Number(cardio.caloriesBurned) || 0));
  });

  const caloriesBurnedToday = Math.max(nutritionExerciseBurn, activityBurnToday);

  const { calorieTarget, waterTargetMl, waterGoalGlasses } =
    resolveCanonicalCalorieAndWaterTargets(user, input.nutritionProfile);

  // Reconcile water cleanly between nutrition entries and user profile hydration counter
  const profileWaterMl =
    user?.waterLastLogged === todayKey && typeof user.waterIntakeToday === "number"
      ? Math.max(0, Math.round(user.waterIntakeToday))
      : 0;
  const resolvedWaterMl =
    nutritionWaterMl > 0 || nutritionEntries.some((e) => e.type === "water" && String(e.date || "").slice(0, 10) === todayKey)
      ? Math.max(0, nutritionWaterMl)
      : profileWaterMl;
  const resolvedWaterGlasses =
    nutritionWaterGlasses > 0
      ? Math.max(0, Math.round(nutritionWaterGlasses))
      : Math.max(0, Math.round(resolvedWaterMl / 250));

  const currentWeightKg = resolveCanonicalWeightKg(user, weightLogs, nutritionEntries);
  const rawTargetWeight = Number(user?.targetWeight);
  const targetWeightKg =
    Number.isFinite(rawTargetWeight) && rawTargetWeight > 0
      ? Math.round(rawTargetWeight * 10) / 10
      : null;

  const singleActive = resolveSingleActiveChallenge({
    user,
    programs:
      Array.isArray(input.programs) && input.programs.length > 0
        ? input.programs
        : CORE_PROGRAM_CATALOG_UI,
    programProgress: input.programProgress || {},
    activeProgramId: input.activeProgramId ?? null,
    isPaidMember:
      typeof input.isPaidMember === "boolean"
        ? input.isPaidMember
        : hasPaidAccess(user)
  });
  const activePlanTotalDays = Math.max(1, Number(singleActive.program.totalDays) || 30);
  const completedIdsCount = singleActive.progress?.completedWorkoutIds?.length || 0;
  const activePlanCompletedDays = Math.min(activePlanTotalDays, completedIdsCount);
  const activePlanPct = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        typeof singleActive.progress?.progressPercent === "number"
          ? singleActive.progress.progressPercent
          : (activePlanCompletedDays / activePlanTotalDays) * 100
      )
    )
  );

  const weeklySummary = computeWeeklySummaryFromLogs({
    todayKey,
    timeZone,
    workoutDoneDates,
    nutritionEntries,
    waterGoalGlasses
  });

  return {
    todayKey,
    streakDays: streakData.currentStreak,
    bestStreakDays: Math.max(streakData.currentStreak, streakData.longestStreak),
    workoutDoneToday,
    mealsLoggedToday,
    mealsGoalHit: mealsLoggedToday >= 1,
    waterMl: resolvedWaterMl,
    waterTargetMl,
    waterGlasses: resolvedWaterGlasses,
    waterGoalGlasses,
    waterGoalHit: resolvedWaterGlasses >= waterGoalGlasses,
    caloriesIn: Math.round(caloriesIn),
    calorieTarget,
    caloriesRemaining: Math.max(0, Math.round(calorieTarget - caloriesIn)),
    caloriesBurnedToday,
    currentWeightKg,
    targetWeightKg,
    activePlanCompletedDays,
    activePlanTotalDays,
    activePlanPct,
    weeklySummary
  };
}

/**
 * Logs water through BOTH nutrition entries and UserProfile hydration tracker
 * so every screen (Home, Nutrition, Progress, Profile) always shows matching water totals.
 */
export async function logUnifiedWater(params: {
  uid: string;
  dateKey: string;
  deltaGlasses: number;
  updateWaterIntake?: (amountMl: number) => Promise<void>;
}): Promise<void> {
  const { uid, dateKey, deltaGlasses, updateWaterIntake } = params;
  if (!deltaGlasses) return;
  const amountMl = deltaGlasses * 250;
  await saveNutritionEntry(uid || "guest", {
    type: "water",
    date: dateKey,
    waterGlasses: deltaGlasses,
    waterMl: amountMl
  });
  if (updateWaterIntake) {
    await updateWaterIntake(amountMl).catch(() => {});
  }
  dispatchDailyProgressUpdated();
}
