export type OnboardingInjuryId =
  | "knee_pain"
  | "upper_back_pain"
  | "lower_back_pain"
  | "elbow_pain"
  | "none";

export interface InjuryFilterRule {
  id: Exclude<OnboardingInjuryId, "none">;
  label: string;
  keywords: string[];
  reason: string;
}

export const INJURY_FILTER_RULES: InjuryFilterRule[] = [
  {
    id: "knee_pain",
    label: "Knee pain",
    keywords: [
      "deep squat",
      "jump squat",
      "box jump",
      "jumping lunge",
      "split squat",
      "bulgarian",
      "lunge",
      "pistol squat",
      "burpee",
      "tuck jump",
      "broad jump",
      "plyo",
      "jump rope",
      "jumping jack",
      "high knee",
      "wall sit",
      "squat jump",
      "knee tuck jump",
      "sissy squat",
    ],
    reason: "May place extra load on the knees",
  },
  {
    id: "lower_back_pain",
    label: "Lower back pain",
    keywords: [
      "deadlift",
      "good morning",
      "barbell row",
      "bent over row",
      "bent-over row",
      "superman",
      "back extension",
      "hyperextension",
      "kettlebell swing",
      "romanian",
      "rdl",
      "stiff leg",
      "back squat",
      "overhead squat",
      "clean and",
      "snatch",
    ],
    reason: "May place extra load on the lower back",
  },
  {
    id: "upper_back_pain",
    label: "Upper back pain",
    keywords: [
      "heavy row",
      "barbell row",
      "pendlay",
      "t-bar row",
      "pull-up",
      "pullup",
      "pull up",
      "chin-up",
      "chinup",
      "chin up",
      "muscle-up",
      "inverted row",
      "face pull",
      "upright row",
      "shrug",
      "lat pulldown",
    ],
    reason: "May place extra load on the upper back",
  },
  {
    id: "elbow_pain",
    label: "Elbow pain",
    keywords: [
      "dip",
      "skull crusher",
      "skullcrusher",
      "lying tricep",
      "overhead tricep",
      "jm press",
      "preacher curl",
      "close grip bench",
      "close-grip bench",
      "diamond push",
      "tricep extension",
      "ez bar curl",
      "upright row",
    ],
    reason: "May place extra load on the elbows",
  },
];

export interface InjuryCheckableExercise {
  name?: string;
  exerciseName?: string;
  category?: string;
  muscleGroups?: string[] | string;
  muscleGroup?: string[] | string;
  description?: string;
}

export function normalizeUserInjuries(raw: unknown): Exclude<OnboardingInjuryId, "none">[] {
  if (!Array.isArray(raw)) return [];
  const validIds = new Set<string>(INJURY_FILTER_RULES.map((r) => r.id));
  const out: Exclude<OnboardingInjuryId, "none">[] = [];
  for (const item of raw) {
    const val = String(item || "").trim().toLowerCase();
    if (val === "none") return [];
    if (validIds.has(val) && !out.includes(val as Exclude<OnboardingInjuryId, "none">)) {
      out.push(val as Exclude<OnboardingInjuryId, "none">);
    }
  }
  return out;
}

/**
 * Returns the first matching injury rule warning for an exercise, or null if clear.
 */
export function getExerciseInjuryWarning(
  exercise: InjuryCheckableExercise | null | undefined,
  injuries: unknown
): InjuryFilterRule | null {
  if (!exercise) return null;
  const active = normalizeUserInjuries(injuries);
  if (active.length === 0) return null;

  const text = [
    exercise.name,
    exercise.exerciseName,
    exercise.category,
    exercise.description,
    Array.isArray(exercise.muscleGroups) ? exercise.muscleGroups.join(" ") : exercise.muscleGroups,
    Array.isArray(exercise.muscleGroup) ? exercise.muscleGroup.join(" ") : exercise.muscleGroup,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  for (const rule of INJURY_FILTER_RULES) {
    if (!active.includes(rule.id)) continue;
    if (rule.keywords.some((kw) => text.includes(kw))) {
      return rule;
    }
  }
  return null;
}

/**
 * Filters a list of exercises to avoid drills that clearly load the user's reported injury areas.
 * If filtering removes every drill in a session, returns the original list so the user is never left with an empty screen.
 */
export function filterExercisesForInjuries<T extends InjuryCheckableExercise>(
  exercises: T[],
  injuries: unknown
): T[] {
  const active = normalizeUserInjuries(injuries);
  if (active.length === 0 || !Array.isArray(exercises) || exercises.length === 0) {
    return exercises;
  }
  const safe = exercises.filter((ex) => getExerciseInjuryWarning(ex, active) === null);
  return safe.length > 0 ? safe : exercises;
}
