import type { OnboardingInjuryId } from "../../utils/injuryFilter";
import {
  EMPTY_LIFESTYLE_HABITS,
  isLifestyleHabitsComplete,
  normalizeLifestyleHabits,
  type LifestyleHabits,
} from "../../constants/lifestyleHabits";

export const ONBOARDING_DRAFT_KEY = "afh_onboarding_draft";
export const ONBOARDING_TOTAL_STEPS = 18;

export const ONBOARDING_IMAGES = {
  male: "/assets/aistudio/file_000000009eb491f4b52bcc483a1aea0d_2821064a.png",
  female: "/assets/aistudio/Gemini_Generated_Image_ce7429c7a16e979f_826e5fec.jpeg",
} as const;

export type OnboardingGender = "male" | "female" | "prefer_not_to_say";
export type OnboardingTrackGender = "male" | "female";
export type OnboardingGoal = "lose_weight" | "gain_muscle" | "increase_strength";
export type OnboardingFitnessLevel = "Beginner" | "Intermediate" | "Advanced" | "Athlete";
export type OnboardingSessionLength = "10-15" | "20-30" | "30-40" | "40-60" | "auto";
export type OnboardingUnits = "metric" | "imperial";
export type OnboardingWaterIntake = "lt_1" | "1_to_2" | "2_to_3" | "gt_3";
export type OnboardingWaterReminders = "1h" | "2h" | "3h" | "morning_evening" | "none";
export type OnboardingDiet = "General" | "Mediterranean" | "Flexitarian" | "Vegetarian";
export type OnboardingPreferredTime = "Morning" | "Midday" | "Evening" | "No preference";
export type OnboardingLocation = "Home" | "Gym";
export type OnboardingNotificationChoice = "enabled" | "not_now" | "install_required";

export type TargetZoneId =
  | "traps"
  | "shoulders"
  | "arms"
  | "back"
  | "chest"
  | "abs"
  | "forearms"
  | "legs"
  | "full_body";

export interface TargetZonePoint {
  id: Exclude<TargetZoneId, "full_body">;
  label: string;
  side: "left" | "right";
  /** Percentage of cropped image width (0-100) */
  x: number;
  /** Percentage of cropped image height (0-100) */
  y: number;
  /** Vertical placement of the label button relative to container height (0-100) */
  labelY: number;
  /** Glow circle radius as percentage of container width */
  radiusPct: number;
}

/**
 * Editable starting positions (percentages of the top-78% cropped photo).
 * Use /start/4?calibrate=1 to drag points and copy updated coordinates.
 */
export const DEFAULT_TARGET_ZONE_POINTS: TargetZonePoint[] = [
  { id: "traps", label: "Traps", side: "left", x: 43, y: 17, labelY: 16, radiusPct: 8 },
  { id: "shoulders", label: "Shoulders", side: "left", x: 32, y: 22, labelY: 32, radiusPct: 9 },
  { id: "arms", label: "Arms", side: "left", x: 27, y: 31, labelY: 49, radiusPct: 9 },
  { id: "back", label: "Back", side: "left", x: 36, y: 33, labelY: 66, radiusPct: 10 },
  { id: "chest", label: "Chest", side: "right", x: 56, y: 25, labelY: 20, radiusPct: 10 },
  { id: "abs", label: "Abs", side: "right", x: 50, y: 35, labelY: 36, radiusPct: 10 },
  { id: "forearms", label: "Forearms", side: "right", x: 74, y: 41, labelY: 52, radiusPct: 8 },
  { id: "legs", label: "Legs", side: "right", x: 58, y: 60, labelY: 68, radiusPct: 13 },
];

export interface OnboardingDraft {
  currentStep: number;
  highestStep: number;
  gender?: OnboardingGender;
  /** Selected visual track (always male or female; chosen explicitly for prefer_not_to_say in step 4) */
  workoutTrack?: OnboardingTrackGender;
  goal?: OnboardingGoal;
  fitnessLevel?: OnboardingFitnessLevel;
  targetZones: TargetZoneId[];
  injuries: OnboardingInjuryId[];
  sessionLength?: OnboardingSessionLength;
  units: OnboardingUnits;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number;
  waterIntake?: OnboardingWaterIntake;
  waterReminders?: OnboardingWaterReminders;
  diet?: OnboardingDiet;
  daysPerWeek?: 3 | 4 | 5;
  preferredTime?: OnboardingPreferredTime;
  trainingLocation?: OnboardingLocation;
  equipment: string[];
  noEquipment?: boolean;
  name?: string;
  dateOfBirth?: string;
  age?: number;
  fitnessAge?: number;
  notificationsChoice?: OnboardingNotificationChoice;
  marketingOptIn?: boolean;
  lifestyleHabits: LifestyleHabits;
  updatedAt: string;
}

export const DEFAULT_ONBOARDING_DRAFT: OnboardingDraft = {
  currentStep: 1,
  highestStep: 1,
  targetZones: [],
  injuries: [],
  units: "metric",
  heightCm: 172,
  weightKg: 72,
  targetWeightKg: 68,
  equipment: [],
  lifestyleHabits: { ...EMPTY_LIFESTYLE_HABITS },
  updatedAt: new Date(0).toISOString(),
};

export function loadOnboardingDraft(): OnboardingDraft {
  if (typeof window === "undefined") return { ...DEFAULT_ONBOARDING_DRAFT };
  try {
    const raw = window.localStorage.getItem(ONBOARDING_DRAFT_KEY);
    if (!raw) return { ...DEFAULT_ONBOARDING_DRAFT };
    const parsed = JSON.parse(raw) as Partial<OnboardingDraft>;
    const safeStep = Number(parsed.currentStep);
    const safeHighest = Number(parsed.highestStep);
    return {
      ...DEFAULT_ONBOARDING_DRAFT,
      ...parsed,
      currentStep: Number.isFinite(safeStep)
        ? Math.max(1, Math.min(ONBOARDING_TOTAL_STEPS, Math.round(safeStep)))
        : 1,
      highestStep: Number.isFinite(safeHighest)
        ? Math.max(1, Math.min(ONBOARDING_TOTAL_STEPS, Math.round(safeHighest)))
        : 1,
      targetZones: Array.isArray(parsed.targetZones) ? parsed.targetZones : [],
      injuries: Array.isArray(parsed.injuries) ? parsed.injuries : [],
      equipment: Array.isArray(parsed.equipment) ? parsed.equipment : [],
      lifestyleHabits: normalizeLifestyleHabits(parsed.lifestyleHabits),
      units: parsed.units === "imperial" ? "imperial" : "metric",
      heightCm:
        typeof parsed.heightCm === "number" && parsed.heightCm >= 120 && parsed.heightCm <= 230
          ? parsed.heightCm
          : DEFAULT_ONBOARDING_DRAFT.heightCm,
      weightKg:
        typeof parsed.weightKg === "number" && parsed.weightKg >= 30 && parsed.weightKg <= 250
          ? parsed.weightKg
          : DEFAULT_ONBOARDING_DRAFT.weightKg,
      targetWeightKg:
        typeof parsed.targetWeightKg === "number" &&
        parsed.targetWeightKg >= 30 &&
        parsed.targetWeightKg <= 250
          ? parsed.targetWeightKg
          : DEFAULT_ONBOARDING_DRAFT.targetWeightKg,
    };
  } catch {
    return { ...DEFAULT_ONBOARDING_DRAFT };
  }
}

export function saveOnboardingDraft(draft: OnboardingDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      ONBOARDING_DRAFT_KEY,
      JSON.stringify({ ...draft, updatedAt: new Date().toISOString() })
    );
  } catch {
    // Ignore storage quota issues on restricted browsers
  }
}

export function clearOnboardingDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ONBOARDING_DRAFT_KEY);
  } catch {
    // Ignore
  }
}

export interface OnboardingGoalOption {
  id: OnboardingGoal;
  label: string;
  description: string;
  fitnessGoalLabel: string;
}

export const ONBOARDING_GOAL_OPTIONS: OnboardingGoalOption[] = [
  {
    id: "lose_weight",
    label: "Lose weight",
    description: "Drop body fat steadily while preserving muscle",
    fitnessGoalLabel: "Fat Loss",
  },
  {
    id: "gain_muscle",
    label: "Gain muscle",
    description: "Build lean muscle size with structured progressive sets",
    fitnessGoalLabel: "Muscle Gain",
  },
  {
    id: "increase_strength",
    label: "Increase strength",
    description: "Get stronger on core lifts and bodyweight movements",
    fitnessGoalLabel: "Increase Strength",
  },
];

export interface OnboardingLevelOption {
  id: OnboardingFitnessLevel;
  label: string;
  description: string;
  programLevel: "Beginner" | "Intermediate" | "Advanced";
}

export const ONBOARDING_LEVEL_OPTIONS: OnboardingLevelOption[] = [
  {
    id: "Beginner",
    label: "Beginner",
    description: "New to regular workouts or returning after a long break",
    programLevel: "Beginner",
  },
  {
    id: "Intermediate",
    label: "Intermediate",
    description: "Training consistently for several months with good form",
    programLevel: "Intermediate",
  },
  {
    id: "Advanced",
    label: "Advanced",
    description: "Confident with progressive overload and higher volume",
    programLevel: "Advanced",
  },
  {
    id: "Athlete",
    label: "Athlete",
    description: "Experienced competitor training at high intensity",
    programLevel: "Advanced",
  },
];

export const ONBOARDING_INJURY_OPTIONS: Array<{
  id: OnboardingInjuryId;
  label: string;
}> = [
  { id: "knee_pain", label: "Knee pain" },
  { id: "upper_back_pain", label: "Upper back pain" },
  { id: "lower_back_pain", label: "Lower back pain" },
  { id: "elbow_pain", label: "Elbow pain" },
  { id: "none", label: "None of these" },
];

export const ONBOARDING_SESSION_LENGTH_OPTIONS: Array<{
  id: OnboardingSessionLength;
  label: string;
  description: string;
}> = [
  { id: "10-15", label: "10–15 min", description: "Quick daily sessions" },
  { id: "20-30", label: "20–30 min", description: "Focused and efficient" },
  { id: "30-40", label: "30–40 min", description: "Balanced full sessions" },
  { id: "40-60", label: "40–60 min", description: "Extended strength training" },
  { id: "auto", label: "Let the app decide", description: "Tailored to your goal and level" },
];

export const HOME_EQUIPMENT_LIST: string[] = [
  "Dumbbells",
  "Resistance bands",
  "Pull-up bar",
  "Bench",
  "Kettlebell",
  "Barbell and plates",
  "Medicine ball",
  "Jump rope",
  "Yoga mat",
  "Chair",
  "Box or step",
  "Foam roller",
  "Ab wheel",
  "Push-up stands",
  "Stability ball",
];

export const GYM_EQUIPMENT_LIST: string[] = [
  "Barbell and plates",
  "Dumbbells",
  "Bench",
  "Smith machine",
  "Cable machine",
  "Lat pulldown",
  "Seated cable row",
  "Chest press machine",
  "Shoulder press machine",
  "Leg press",
  "Leg curl",
  "Leg extension",
  "Hip thrust machine",
  "Calf raise machine",
  "Pull-up bar",
  "Treadmill",
  "Stationary bike",
  "Rowing machine",
];

export function computeBmi(weightKg: number, heightCm: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(heightCm) || heightCm <= 0) return 0;
  const hM = heightCm / 100;
  return Math.round((weightKg / (hM * hM)) * 10) / 10;
}

export function minHealthyWeightForHeight(heightCm: number): number {
  const hM = heightCm / 100;
  return Math.ceil(18.5 * hM * hM * 10) / 10;
}

export interface TargetWeightValidation {
  valid: boolean;
  error: string | null;
  targetBmi: number;
  deltaKg: number;
}

export function validateTargetWeight(draft: OnboardingDraft): TargetWeightValidation {
  const { heightCm, weightKg, targetWeightKg, goal } = draft;
  const targetBmi = computeBmi(targetWeightKg, heightCm);
  const deltaKg = Math.round((targetWeightKg - weightKg) * 10) / 10;

  if (targetWeightKg < 30 || targetWeightKg > 250) {
    return {
      valid: false,
      error: "Enter a target weight between 30 kg and 250 kg.",
      targetBmi,
      deltaKg,
    };
  }
  if (targetBmi < 18.5) {
    const minKg = minHealthyWeightForHeight(heightCm);
    return {
      valid: false,
      error: `That target puts BMI under 18.5 (${targetBmi}). Choose at least ${minKg.toFixed(1)} kg for your height.`,
      targetBmi,
      deltaKg,
    };
  }
  if (goal === "lose_weight" && targetWeightKg >= weightKg) {
    return {
      valid: false,
      error: "For Lose weight, your target weight should be below your current weight.",
      targetBmi,
      deltaKg,
    };
  }
  if (goal === "gain_muscle" && targetWeightKg < weightKg) {
    return {
      valid: false,
      error: "For Gain muscle, your target weight should be at or above your current weight.",
      targetBmi,
      deltaKg,
    };
  }
  return { valid: true, error: null, targetBmi, deltaKg };
}

export function calculateFitnessAgeEstimate(
  age: number,
  fitnessLevel?: OnboardingFitnessLevel,
  daysPerWeek?: 3 | 4 | 5
): { fitnessAge: number; adjustment: number; comparison: "younger" | "older" | "close" } {
  const levelAdj =
    fitnessLevel === "Beginner"
      ? 3
      : fitnessLevel === "Advanced"
        ? -3
        : fitnessLevel === "Athlete"
          ? -5
          : 0;
  const freqAdj = daysPerWeek === 5 ? -2 : daysPerWeek === 4 ? -1 : 0;
  const rawAdj = levelAdj + freqAdj;
  const clampedAdj = Math.max(-8, Math.min(8, rawAdj));
  const fitnessAge = Math.max(13, Math.round(age + clampedAdj));
  const comparison =
    clampedAdj <= -2 ? "younger" : clampedAdj >= 2 ? "older" : "close";
  return { fitnessAge, adjustment: clampedAdj, comparison };
}

export function parseStartStepFromPath(pathname: string): number {
  const clean = pathname.replace(/\/+$/, "");
  const match = clean.match(/^\/start\/(\d{1,2})$/);
  if (!match) return 1;
  const n = Number(match[1]);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(ONBOARDING_TOTAL_STEPS, Math.round(n)));
}

export function resolveOnboardingTrack(draft: Pick<OnboardingDraft, "gender" | "workoutTrack">): OnboardingTrackGender {
  if (draft.gender === "female") return "female";
  if (draft.gender === "male") return "male";
  return draft.workoutTrack === "female" ? "female" : "male";
}

export function mapLevelToProgramLevel(level?: OnboardingFitnessLevel): "Beginner" | "Intermediate" | "Advanced" {
  if (level === "Intermediate") return "Intermediate";
  if (level === "Advanced" || level === "Athlete") return "Advanced";
  return "Beginner";
}

export interface OnboardingStepDefinition {
  id: number;
  key: string;
  title: string;
  subtitle?: string;
  /** Displayed as "Your plan is N% personalized" starting at step 2 */
  progressPct: number;
  validate: (draft: OnboardingDraft) => boolean;
}

export const ONBOARDING_STEPS: OnboardingStepDefinition[] = [
  {
    id: 1,
    key: "gender",
    title: "Select gender to start",
    subtitle: "Helps us tailor your workouts and nutrition estimates.",
    progressPct: 0,
    validate: (d) => Boolean(d.gender),
  },
  {
    id: 2,
    key: "goal",
    title: "What's your main goal?",
    subtitle: "We'll shape your weekly sessions around this focus.",
    progressPct: 9,
    validate: (d) => Boolean(d.goal),
  },
  {
    id: 3,
    key: "level",
    title: "What's your fitness level?",
    subtitle: "You can adjust your training difficulty anytime.",
    progressPct: 18,
    validate: (d) => Boolean(d.fitnessLevel),
  },
  {
    id: 4,
    key: "target_zones",
    title: "What are your target zones?",
    subtitle: "Choose all that apply",
    progressPct: 23,
    validate: (d) => d.targetZones.length > 0,
  },
  {
    id: 5,
    key: "injuries",
    title: "Any injuries or sensitive areas?",
    subtitle: "We'll avoid drills that clearly load these spots.",
    progressPct: 27,
    validate: (d) => d.injuries.length > 0,
  },
  {
    id: 6,
    key: "session_length",
    title: "How long should workouts be?",
    subtitle: "Pick what fits your normal day.",
    progressPct: 36,
    validate: (d) => Boolean(d.sessionLength),
  },
  {
    id: 7,
    key: "strength_info",
    title: "Why strength training matters",
    subtitle: "Consistent resistance training supports lifelong health.",
    progressPct: 41,
    validate: () => true,
  },
  {
    id: 8,
    key: "body_details",
    title: "Your body details",
    subtitle: "Slide the ruler to set your measurements.",
    progressPct: 45,
    validate: (d) =>
      d.heightCm >= 120 &&
      d.heightCm <= 230 &&
      d.weightKg >= 30 &&
      d.weightKg <= 250 &&
      validateTargetWeight(d).valid,
  },
  {
    id: 9,
    key: "water",
    title: "Water habits",
    subtitle: "Track hydration alongside your training.",
    progressPct: 59,
    validate: (d) => Boolean(d.waterIntake && d.waterReminders),
  },
  {
    id: 10,
    key: "diet",
    title: "Choose your eating style",
    subtitle: "You can change it anytime.",
    progressPct: 68,
    validate: (d) => Boolean(d.diet),
  },
  {
    id: 11,
    key: "schedule",
    title: "Your training schedule",
    subtitle: "Choose a pace you can stick with.",
    progressPct: 77,
    validate: (d) => Boolean(d.daysPerWeek && d.preferredTime),
  },
  {
    id: 12,
    key: "location_equipment",
    title: "Where do you train?",
    subtitle: "We'll match drills to what you have.",
    progressPct: 82,
    validate: (d) => Boolean(d.trainingLocation),
  },
  {
    id: 13,
    key: "identity_dob",
    title: "What's your name?",
    subtitle: "Used to personalize your plan and safety rules.",
    progressPct: 86,
    validate: (d) =>
      Boolean(d.name && d.name.trim().length > 0 && d.dateOfBirth && (d.age ?? 0) >= 13),
  },
  {
    id: 14,
    key: "fitness_age",
    title: "Your fitness age",
    subtitle: "Estimate based on your age and training habits.",
    progressPct: 91,
    validate: () => true,
  },
  {
    id: 15,
    key: "notifications",
    title: "Never miss a workout",
    subtitle: "Turn on reminders so consistency feels effortless.",
    progressPct: 95,
    validate: (d) => Boolean(d.notificationsChoice),
  },
  {
    id: 16,
    key: "lifestyle_habits",
    title: "Lifestyle & Daily Habits",
    subtitle: "Help your AI Coach give practical, supportive tips that fit your everyday routine.",
    progressPct: 98,
    validate: (d) => isLifestyleHabitsComplete(d.lifestyleHabits),
  },
  {
    id: 17,
    key: "building_plan",
    title: "Preparing your personalized setup",
    subtitle: "Matching your workouts, schedule, and nutrition targets.",
    progressPct: 100,
    validate: () => true,
  },
  {
    id: 18,
    key: "create_account",
    title: "Create your account",
    subtitle: "Save your plan and unlock your training dashboard.",
    progressPct: 100,
    validate: () => true,
  },
];
