import type { NutritionGoalKey, NutritionProfile, UserProfile } from "../types";
import {
  ACTIVITY_OPTIONS,
  calculateNutritionTargets,
  getActivityMultiplierForKey,
  inferNutritionGoal,
  resolveActivityKey,
  type ActivityLevelKey,
  type NutritionPaceKey,
  type NutritionTargetsInput,
} from "./nutritionTargets";

export {
  ACTIVITY_OPTIONS,
  calculateNutritionTargets,
  type ActivityLevelKey,
  type NutritionPaceKey,
  type NutritionTargetsInput,
};

export const NATURAL_STAPLE_FOODS: Array<{ id: string; label: string }> = [
  { id: "rice", label: "Rice" },
  { id: "beans", label: "Beans" },
  { id: "yam", label: "Yam" },
  { id: "plantain", label: "Plantain" },
  { id: "sweet potato", label: "Sweet Potato" },
  { id: "oats", label: "Oats" },
  { id: "eggs", label: "Eggs" },
  { id: "chicken", label: "Chicken" },
  { id: "fish", label: "Fish" },
  { id: "beef", label: "Beef" },
  { id: "vegetables", label: "Vegetables" },
  { id: "fruits", label: "Fruits" },
  { id: "nuts", label: "Nuts" },
  { id: "milk", label: "Milk" },
  { id: "yoghurt", label: "Yoghurt" },
];

export function inferGoalFromFitnessGoals(fitnessGoals?: string): NutritionGoalKey {
  return inferNutritionGoal(null, fitnessGoals) || "maintain";
}

export function resolveActivityMultiplier(activityLevel?: string): number {
  const key = resolveActivityKey(activityLevel);
  return key ? getActivityMultiplierForKey(key) : 1.55;
}

export interface CalculateNutritionInput {
  weightKg?: number;
  heightCm?: number;
  age?: number;
  gender?: string;
  activityLevel?: string;
  goal?: NutritionGoalKey;
  fitnessGoals?: string;
  pace?: NutritionPaceKey;
  stapleFoods?: string[];
  mealsPerDay?: number;
}

/**
 * Returns strict targets if complete, or null if required fields are missing.
 */
export function calculateNutritionProfileOrNull(
  input: CalculateNutritionInput
): NutritionProfile | null {
  return calculateNutritionTargets({
    weightKg: input.weightKg,
    heightCm: input.heightCm,
    age: input.age,
    gender: input.gender,
    activityLevel: input.activityLevel,
    goal: input.goal,
    fitnessGoals: input.fitnessGoals,
    pace: input.pace,
    stapleFoods: input.stapleFoods,
    mealsPerDay: input.mealsPerDay,
  });
}

/**
 * Computes calorie, macro, and hydration targets using Mifflin-St Jeor BMR.
 * Delegates to calculateNutritionTargets when inputs are complete.
 * Protein = 1.8 g/kg, Fat = 25% of calories, Carbs = remainder, Water = 35 ml/kg.
 */
export function calculateNutritionProfile(input: CalculateNutritionInput): NutritionProfile {
  const exact = calculateNutritionTargets({
    weightKg: input.weightKg,
    heightCm: input.heightCm,
    age: input.age,
    gender: input.gender,
    activityLevel: input.activityLevel || "moderate",
    goal: input.goal || inferGoalFromFitnessGoals(input.fitnessGoals),
    fitnessGoals: input.fitnessGoals,
    pace: input.pace,
    stapleFoods: input.stapleFoods,
    mealsPerDay: input.mealsPerDay,
  });
  if (exact) return exact;

  const safeWeight =
    typeof input.weightKg === "number" && input.weightKg >= 30 && input.weightKg <= 250
      ? input.weightKg
      : 75;
  const safeHeight =
    typeof input.heightCm === "number" && input.heightCm >= 120 && input.heightCm <= 230
      ? input.heightCm
      : 175;
  const safeAge =
    typeof input.age === "number" && input.age >= 12 && input.age <= 100
      ? input.age
      : 25;

  const isFemale = (input.gender || "").toLowerCase().includes("female");
  const sOffset = isFemale ? -161 : 5;
  const bmr = Math.round(10 * safeWeight + 6.25 * safeHeight - 5 * safeAge + sOffset);
  const multiplier = resolveActivityMultiplier(input.activityLevel);
  const tdee = Math.round(bmr * multiplier);

  const goal = input.goal || inferGoalFromFitnessGoals(input.fitnessGoals);
  const goalOffset = goal === "lose" ? -500 : goal === "gain" ? 300 : 0;
  const calorieFloor = isFemale ? 1200 : 1500;
  const calorieTarget = Math.max(calorieFloor, Math.round(tdee + goalOffset));

  const proteinTargetG = Math.round(1.8 * safeWeight);
  const fatTargetG = Math.round((calorieTarget * 0.25) / 9);
  const remainingKcal = calorieTarget - proteinTargetG * 4 - fatTargetG * 9;
  const carbsTargetG = Math.max(50, Math.round(remainingKcal / 4));

  const waterTargetMl = Math.round(safeWeight * 35);
  const waterTargetGlasses = Math.max(6, Math.round(waterTargetMl / 250));

  const mealsPerDay = Math.max(
    2,
    Math.min(5, Math.round(Number(input.mealsPerDay) || 3))
  );

  return {
    goal,
    calorieTarget,
    proteinTargetG,
    carbsTargetG,
    fatTargetG,
    waterTargetMl,
    waterTargetGlasses,
    stapleFoods: Array.isArray(input.stapleFoods) ? input.stapleFoods : [],
    mealsPerDay,
    bmr,
    tdee,
    updatedAt: new Date().toISOString(),
  };
}

export function recalculateNutritionProfileForUser(
  user: Partial<UserProfile>,
  nextWeightKg?: number,
  overrides?: Partial<CalculateNutritionInput>
): NutritionProfile {
  const existing = user.nutritionProfile;
  const exact = calculateNutritionTargets({
    weightKg: nextWeightKg ?? user.weight,
    heightCm: overrides?.heightCm ?? user.height,
    age: overrides?.age ?? user.age,
    dateOfBirth: user.dateOfBirth,
    gender: overrides?.gender ?? user.gender,
    activityLevel: overrides?.activityLevel ?? user.activityLevel ?? "moderate",
    goal:
      overrides?.goal ??
      existing?.goal ??
      inferNutritionGoal(null, overrides?.fitnessGoals ?? user.fitnessGoals) ??
      "maintain",
    fitnessGoals: overrides?.fitnessGoals ?? user.fitnessGoals,
    pace: overrides?.pace ?? user.goalPace,
    stapleFoods: overrides?.stapleFoods ?? existing?.stapleFoods ?? [],
    mealsPerDay: overrides?.mealsPerDay ?? existing?.mealsPerDay ?? 3,
  });
  if (exact) return exact;

  return calculateNutritionProfile({
    weightKg: nextWeightKg ?? user.weight ?? 75,
    heightCm: overrides?.heightCm ?? user.height ?? 175,
    age: overrides?.age ?? user.age ?? 25,
    gender: overrides?.gender ?? user.gender ?? "Male",
    activityLevel: overrides?.activityLevel ?? user.activityLevel,
    goal: overrides?.goal ?? existing?.goal ?? inferGoalFromFitnessGoals(overrides?.fitnessGoals ?? user.fitnessGoals),
    fitnessGoals: overrides?.fitnessGoals ?? user.fitnessGoals,
    pace: overrides?.pace ?? user.goalPace,
    stapleFoods: overrides?.stapleFoods ?? existing?.stapleFoods ?? [],
    mealsPerDay: overrides?.mealsPerDay ?? existing?.mealsPerDay ?? 3,
  });
}
