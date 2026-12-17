import type { NutritionGoalKey, NutritionProfile } from "../types";

export type ActivityLevelKey =
  | "sedentary"
  | "light"
  | "moderate"
  | "very_active"
  | "extra_active";

export type NutritionPaceKey = "slow" | "steady" | "fast" | "gentle" | "focused";

export interface ActivityOption {
  key: ActivityLevelKey;
  label: string;
  multiplier: number;
  description: string;
}

export const ACTIVITY_OPTIONS: ActivityOption[] = [
  {
    key: "sedentary",
    label: "Sedentary",
    multiplier: 1.2,
    description: "Desk job, mostly sitting, little or no formal exercise",
  },
  {
    key: "light",
    label: "Lightly Active",
    multiplier: 1.375,
    description: "Light walking, daily errands, or 1–2 workouts per week",
  },
  {
    key: "moderate",
    label: "Moderately Active",
    multiplier: 1.55,
    description: "On your feet part of the day or 3–5 workouts per week",
  },
  {
    key: "very_active",
    label: "Very Active",
    multiplier: 1.725,
    description: "Daily intense training or active physical work",
  },
  {
    key: "extra_active",
    label: "Extra Active",
    multiplier: 1.9,
    description: "Hard physical labor or two-a-day athletic training",
  },
];

export interface NutritionTargetsInput {
  weightKg?: number | null;
  weight?: number | null;
  heightCm?: number | null;
  height?: number | null;
  age?: number | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  activityLevel?: string | null;
  goal?: NutritionGoalKey | null;
  fitnessGoals?: string | null;
  pace?: NutritionPaceKey | null;
  goalPace?: NutritionPaceKey | null;
  stapleFoods?: string[] | null;
  mealsPerDay?: number | null;
}

export interface CalculatedNutritionTargets extends NutritionProfile {
  activityKey: ActivityLevelKey;
  activityMultiplier: number;
  goalDelta: number;
  calorieFloor: number;
  equationSummary: string;
}

export function computeAgeFromDob(dob?: string | null): number | null {
  if (!dob || typeof dob !== "string") return null;
  const trimmed = dob.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - parsed.getFullYear();
  const monthDiff = today.getMonth() - parsed.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < parsed.getDate())) {
    age--;
  }
  if (!Number.isFinite(age) || age < 12 || age > 100) return null;
  return age;
}

export function resolveActivityKey(activityLevel?: string | null): ActivityLevelKey | null {
  const lvl = (activityLevel || "").trim().toLowerCase();
  if (!lvl) return null;
  if (lvl === "sedentary" || lvl.includes("sedentary")) return "sedentary";
  if (lvl === "light" || lvl.includes("light")) return "light";
  if (lvl === "moderate" || lvl.includes("moderate")) return "moderate";
  if (lvl === "very_active" || lvl.includes("very") || lvl === "heavy") return "very_active";
  if (lvl === "extra_active" || lvl.includes("extra") || lvl.includes("super") || lvl.includes("athlete")) {
    return "extra_active";
  }
  return null;
}

export function getActivityMultiplierForKey(key: ActivityLevelKey): number {
  const match = ACTIVITY_OPTIONS.find((item) => item.key === key);
  return match ? match.multiplier : 1.55;
}

export function inferNutritionGoal(
  explicitGoal?: NutritionGoalKey | null,
  fitnessGoals?: string | null
): NutritionGoalKey | null {
  if (explicitGoal === "lose" || explicitGoal === "maintain" || explicitGoal === "gain") {
    return explicitGoal;
  }
  const g = (fitnessGoals || "").trim().toLowerCase();
  if (!g) return null;
  if (
    g.includes("fat loss") ||
    g.includes("weight loss") ||
    g.includes("lose") ||
    g.includes("shred") ||
    g.includes("cut") ||
    g.includes("rapid_fat_loss") ||
    g.includes("fat_loss")
  ) {
    return "lose";
  }
  if (
    g.includes("weight gain") ||
    g.includes("muscle gain") ||
    g.includes("build muscle") ||
    g.includes("build_muscle") ||
    g.includes("lean muscle") ||
    g.includes("bulk") ||
    g.includes("gain") ||
    g.includes("strength") ||
    g.includes("hypertrophy")
  ) {
    return "gain";
  }
  if (
    g.includes("maintain") ||
    g.includes("recomp") ||
    g.includes("general") ||
    g.includes("endurance") ||
    g.includes("cardio") ||
    g.includes("posture") ||
    g.includes("health") ||
    g.includes("tone")
  ) {
    return "maintain";
  }
  return null;
}

/**
 * Calculates personalized daily Calorie, BMR, TDEE, Macro, and Water targets
 * using the Mifflin-St Jeor equation.
 *
 * Returns `null` whenever any required biometric/lifestyle input is missing or out of range
 * so callers never show fabricated placeholder calorie numbers for incomplete profiles.
 */
export function calculateNutritionTargets(
  profile?: NutritionTargetsInput | null
): CalculatedNutritionTargets | null {
  if (!profile) return null;

  const rawWeight = profile.weightKg ?? profile.weight;
  const rawHeight = profile.heightCm ?? profile.height;
  const rawAge = profile.age ?? computeAgeFromDob(profile.dateOfBirth);

  const weightKg = typeof rawWeight === "number" ? rawWeight : Number(rawWeight);
  const heightCm = typeof rawHeight === "number" ? rawHeight : Number(rawHeight);
  const age = typeof rawAge === "number" ? Math.floor(rawAge) : Math.floor(Number(rawAge));

  if (!Number.isFinite(weightKg) || weightKg < 30 || weightKg > 250) return null;
  if (!Number.isFinite(heightCm) || heightCm < 120 || heightCm > 230) return null;
  if (!Number.isFinite(age) || age < 12 || age > 100) return null;

  const genderRaw = (profile.gender || "").trim().toLowerCase();
  if (!genderRaw) return null;
  const isFemale = genderRaw.includes("female");
  const isMale = !isFemale && (genderRaw === "male" || genderRaw === "m" || genderRaw.includes("man"));
  const sOffset = isFemale ? -161 : isMale ? 5 : -78;

  const activityKey = resolveActivityKey(profile.activityLevel);
  if (!activityKey) return null;
  const activityMultiplier = getActivityMultiplierForKey(activityKey);

  const goal = inferNutritionGoal(profile.goal, profile.fitnessGoals);
  if (!goal) return null;

  const bmr = Math.round(10 * weightKg + 6.25 * heightCm - 5 * age + sOffset);
  const tdee = Math.round(bmr * activityMultiplier);

  const rawPace = profile.pace ?? profile.goalPace ?? "steady";
  const normalizedPace =
    rawPace === "slow" || rawPace === "gentle"
      ? "slow"
      : rawPace === "fast" || rawPace === "focused"
      ? "fast"
      : "steady";

  let goalDelta = 0;
  if (goal === "lose") {
    goalDelta = normalizedPace === "slow" ? -250 : normalizedPace === "fast" ? -750 : -500;
  } else if (goal === "gain") {
    goalDelta = normalizedPace === "slow" ? 200 : normalizedPace === "fast" ? 450 : 300;
  }

  const calorieFloor = isFemale ? 1200 : 1500;
  const calorieTarget = Math.max(calorieFloor, Math.round(tdee + goalDelta));

  const proteinTargetG = Math.round(1.8 * weightKg);
  const fatTargetG = Math.round((calorieTarget * 0.25) / 9);
  const remainingKcal = calorieTarget - proteinTargetG * 4 - fatTargetG * 9;
  const carbsTargetG = Math.max(50, Math.round(remainingKcal / 4));

  const waterTargetMl = Math.round(weightKg * 35);
  const waterTargetGlasses = Math.max(6, Math.round(waterTargetMl / 250));

  const mealsPerDay = Math.max(
    2,
    Math.min(5, Math.round(Number(profile.mealsPerDay) || 3))
  );

  const goalText =
    goalDelta === 0
      ? "0 kcal (maintenance)"
      : goalDelta < 0
      ? `${goalDelta} kcal (fat loss deficit)`
      : `+${goalDelta} kcal (muscle gain surplus)`;

  const equationSummary = `Mifflin-St Jeor BMR = (10 × ${weightKg.toFixed(1)} kg) + (6.25 × ${heightCm.toFixed(0)} cm) - (5 × ${age}) ${sOffset >= 0 ? `+ ${sOffset}` : `- ${Math.abs(sOffset)}`} = ${bmr} kcal/day. Maintenance TDEE = ${bmr} × ${activityMultiplier} = ${tdee} kcal/day. Target = ${tdee} ${goalText} → ${calorieTarget} kcal/day (floor ${calorieFloor} kcal). Protein = 1.8g/kg (${proteinTargetG}g), Fat = 25% calories (${fatTargetG}g), Carbs = remainder (${carbsTargetG}g), Water = 35ml/kg (${waterTargetMl} ml).`;

  return {
    goal,
    calorieTarget,
    proteinTargetG,
    carbsTargetG,
    fatTargetG,
    waterTargetMl,
    waterTargetGlasses,
    stapleFoods: Array.isArray(profile.stapleFoods) ? profile.stapleFoods : [],
    mealsPerDay,
    bmr,
    tdee,
    pace: normalizedPace,
    updatedAt: new Date().toISOString(),
    activityKey,
    activityMultiplier,
    goalDelta,
    calorieFloor,
    equationSummary,
  };
}

export function hasCompleteBiometricProfile(profile?: NutritionTargetsInput | null): boolean {
  return calculateNutritionTargets(profile) !== null;
}

export function lbsToKg(lbs: number): number {
  return Math.round((lbs / 2.2046226218) * 10) / 10;
}

export function kgToLbs(kg: number): number {
  return Math.round(kg * 2.2046226218 * 10) / 10;
}

export function feetInchesToCm(feet: number, inches: number): number {
  return Math.round((feet * 12 + inches) * 2.54);
}

export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const totalInches = Math.round(cm / 2.54);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return { feet, inches };
}
