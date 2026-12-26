export type ChallengeMode = "manual" | "ai_personalized";

export type AiChallengeLevel = "beginner" | "intermediate" | "advanced";

export type AiExerciseSelectionMode = "all_approved" | "allowlist_only";

export interface AiChallengeConfig {
  enabled: boolean;
  objective: string;
  supportedLevels: AiChallengeLevel[];
  allowedEquipment: string[];
  exerciseCategories: string[];
  weeklyFrequencyMin: number;
  weeklyFrequencyMax: number;
  sessionDurationMinutes: number;
  cardioRequirements: string;
  recoveryRequirements: string;
  challengeInstructions: string;
  exerciseRestrictions: string;
  progressionRules: string;
  exerciseSelectionMode: AiExerciseSelectionMode;
  approvedExerciseIds: string[];
  excludedExerciseIds: string[];
  requireAdminReview: boolean;
  updatedAt?: string;
}

export interface AiPlanVersionEntry {
  version: number;
  summary: string;
  updatedBy: string;
  updatedAt: string;
  note?: string;
}

export const AI_CHALLENGE_EQUIPMENT_OPTIONS = [
  "bodyweight",
  "dumbbells",
  "barbell",
  "kettlebell",
  "resistance bands",
  "pull-up bar",
  "bench",
  "cable",
  "machine",
  "yoga mat",
] as const;

export const AI_CHALLENGE_CATEGORY_OPTIONS = [
  "Strength",
  "Hypertrophy",
  "Full Body",
  "Upper Body",
  "Lower Body",
  "Core",
  "Cardio",
  "HIIT",
  "Mobility",
  "Glutes",
  "Back",
  "Chest",
  "Shoulders",
  "Arms",
] as const;

export const AI_CHALLENGE_LEVEL_OPTIONS: AiChallengeLevel[] = [
  "beginner",
  "intermediate",
  "advanced",
];

export function createDefaultAiChallengeConfig(): AiChallengeConfig {
  return {
    enabled: false,
    objective: "Build strength, stamina, and consistency tailored to the athlete's equipment and schedule.",
    supportedLevels: ["beginner", "intermediate", "advanced"],
    allowedEquipment: ["bodyweight", "dumbbells"],
    exerciseCategories: ["Full Body", "Strength", "Core", "Cardio"],
    weeklyFrequencyMin: 3,
    weeklyFrequencyMax: 5,
    sessionDurationMinutes: 40,
    cardioRequirements: "Include 1–2 low-to-moderate intensity cardio or conditioning sessions weekly.",
    recoveryRequirements: "Schedule at least 2 recovery/rest days per week and avoid stacking heavy lower-body days back to back.",
    challengeInstructions: "Follow progressive overload safely and maintain controlled form across every working set.",
    exerciseRestrictions: "",
    progressionRules: "Week 1 establishes baseline form; gradually add reps, sets, or load across subsequent weeks while respecting recovery.",
    exerciseSelectionMode: "all_approved",
    approvedExerciseIds: [],
    excludedExerciseIds: [],
    requireAdminReview: false,
  };
}

function cleanStringArray(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of value) {
    const clean = String(raw || "").trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

export function normalizeAiChallengeConfig(raw?: Partial<AiChallengeConfig> | null): AiChallengeConfig {
  const base = createDefaultAiChallengeConfig();
  if (!raw || typeof raw !== "object") return base;

  const validLevels = new Set<AiChallengeLevel>(AI_CHALLENGE_LEVEL_OPTIONS);
  const rawLevels = Array.isArray(raw.supportedLevels)
    ? raw.supportedLevels
        .map((l) => String(l || "").trim().toLowerCase() as AiChallengeLevel)
        .filter((l) => validLevels.has(l))
    : [];

  const freqMin = clampInt(raw.weeklyFrequencyMin, 1, 7, base.weeklyFrequencyMin);
  const freqMax = Math.max(freqMin, clampInt(raw.weeklyFrequencyMax, 1, 7, base.weeklyFrequencyMax));

  return {
    enabled: raw.enabled === true,
    objective: String(raw.objective ?? base.objective).trim().slice(0, 400),
    supportedLevels: rawLevels.length > 0 ? Array.from(new Set(rawLevels)) : base.supportedLevels,
    allowedEquipment: cleanStringArray(raw.allowedEquipment, 20, 40).map((s) => s.toLowerCase()),
    exerciseCategories: cleanStringArray(raw.exerciseCategories, 20, 40),
    weeklyFrequencyMin: freqMin,
    weeklyFrequencyMax: freqMax,
    sessionDurationMinutes: clampInt(raw.sessionDurationMinutes, 10, 180, base.sessionDurationMinutes),
    cardioRequirements: String(raw.cardioRequirements ?? base.cardioRequirements).trim().slice(0, 400),
    recoveryRequirements: String(raw.recoveryRequirements ?? base.recoveryRequirements).trim().slice(0, 400),
    challengeInstructions: String(raw.challengeInstructions ?? base.challengeInstructions).trim().slice(0, 800),
    exerciseRestrictions: String(raw.exerciseRestrictions ?? "").trim().slice(0, 600),
    progressionRules: String(raw.progressionRules ?? base.progressionRules).trim().slice(0, 600),
    exerciseSelectionMode:
      raw.exerciseSelectionMode === "allowlist_only" ? "allowlist_only" : "all_approved",
    approvedExerciseIds: cleanStringArray(raw.approvedExerciseIds, 300, 120),
    excludedExerciseIds: cleanStringArray(raw.excludedExerciseIds, 300, 120),
    requireAdminReview: raw.requireAdminReview === true,
    ...(typeof raw.updatedAt === "string" && raw.updatedAt.trim() ? { updatedAt: raw.updatedAt.trim() } : {}),
  };
}

export function normalizeChallengeMode(raw: unknown): ChallengeMode {
  return raw === "ai_personalized" ? "ai_personalized" : "manual";
}
