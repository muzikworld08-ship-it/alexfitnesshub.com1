import type { UserProfile } from "../types";
import type { AiChallengeConfig, AiChallengeLevel } from "../types/aiChallenge";
import {
  hydrateVerifiedAiDrills,
  type EligibleExerciseRecord,
  type HydratedAiDrill,
} from "./aiExerciseLibraryMatcher";

export interface UserChallengePreferences {
  level: AiChallengeLevel;
  location: "home" | "gym" | "both";
  equipment: string[];
  daysPerWeek: number;
  sessionDurationMinutes: number;
  injuries: string[];
  goal: string;
  cardioPreference: "run" | "walk" | "ride" | "none";
}

export type MissingPrefField =
  | "level"
  | "location"
  | "equipment"
  | "daysPerWeek"
  | "sessionDurationMinutes"
  | "goal";

export interface DerivedPreferencesResult {
  preferences: UserChallengePreferences;
  missingFields: MissingPrefField[];
  constraintsApplied: string[];
}

export interface ValidatedWeekDay {
  dayNumber: number; // Global challenge day (e.g. 1..90)
  dayOfWeekIndex: number; // 1..7 inside this week
  title: string;
  focus: string;
  isRecoveryDay: boolean;
  recoveryNotes?: string;
  drills: HydratedAiDrill[];
}

export interface ValidatedWeekPlanResult {
  ok: boolean;
  error?: string;
  title: string;
  summary: string;
  weekNumber: number;
  days: ValidatedWeekDay[];
  trainingDayCount: number;
  recoveryDayCount: number;
  droppedUnverifiedCount: number;
}

function normalizeLevel(raw: unknown): AiChallengeLevel | null {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return null;
  if (s.includes("adv")) return "advanced";
  if (s.includes("int")) return "intermediate";
  if (s.includes("beg") || s.includes("new") || s.includes("start")) return "beginner";
  return null;
}

function parseSessionMinutes(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return Math.round(raw);
  const str = String(raw || "").trim();
  if (!str) return null;
  const match = str.match(/(\d{2,3})/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) && n >= 10 && n <= 180 ? n : null;
}

function extractProfileEquipment(profile?: Partial<UserProfile> | null): {
  list: string[];
  explicitlyKnown: boolean;
} {
  if (!profile) return { list: [], explicitlyKnown: false };
  if (profile.noEquipment === true) {
    return { list: [], explicitlyKnown: true };
  }
  if (Array.isArray(profile.equipment) && profile.equipment.length > 0) {
    return {
      list: Array.from(
        new Set(profile.equipment.map((e) => String(e || "").trim().toLowerCase()).filter(Boolean))
      ),
      explicitlyKnown: true,
    };
  }
  if (typeof profile.availableEquipment === "string" && profile.availableEquipment.trim()) {
    const lower = profile.availableEquipment.trim().toLowerCase();
    if (lower === "none" || lower === "no equipment" || lower === "bodyweight only") {
      return { list: [], explicitlyKnown: true };
    }
    return {
      list: Array.from(
        new Set(lower.split(/[,;/]+/).map((e) => e.trim()).filter(Boolean))
      ),
      explicitlyKnown: true,
    };
  }
  return { list: [], explicitlyKnown: false };
}

/**
 * Reuses existing UserProfile onboarding values, flags only missing preferences,
 * and applies admin challenge configuration as the primary constraint.
 */
export function deriveUserChallengePreferences(
  profile: Partial<UserProfile> | null | undefined,
  challengeEnvironment: "home" | "gym" | "both" = "both",
  aiConfig?: Partial<AiChallengeConfig> | null
): DerivedPreferencesResult {
  const missingFields: MissingPrefField[] = [];
  const constraintsApplied: string[] = [];

  // 1. Level
  const supportedLevels: AiChallengeLevel[] =
    Array.isArray(aiConfig?.supportedLevels) && aiConfig!.supportedLevels!.length > 0
      ? aiConfig!.supportedLevels!
      : ["beginner", "intermediate", "advanced"];

  const rawLevel = normalizeLevel(profile?.fitnessLevel || profile?.workoutExperience);
  let level: AiChallengeLevel = rawLevel || supportedLevels[0];
  if (!rawLevel) missingFields.push("level");
  if (!supportedLevels.includes(level)) {
    level = supportedLevels[0];
    constraintsApplied.push(`Level adjusted to ${level} per challenge rules.`);
  }

  // 2. Location (admin environment is primary constraint)
  const rawLocStr = String(profile?.trainingLocation || profile?.trainingPreferences?.trainingLocation || "")
    .trim()
    .toLowerCase();
  const profileLoc: "home" | "gym" | null =
    rawLocStr === "home" ? "home" : rawLocStr === "gym" ? "gym" : null;

  let location: "home" | "gym" | "both";
  if (challengeEnvironment === "home") {
    location = "home";
    if (profileLoc && profileLoc !== "home") {
      constraintsApplied.push("Location locked to Home per challenge rules.");
    }
  } else if (challengeEnvironment === "gym") {
    location = "gym";
    if (profileLoc && profileLoc !== "gym") {
      constraintsApplied.push("Location locked to Gym per challenge rules.");
    }
  } else if (profileLoc) {
    location = profileLoc;
  } else {
    location = "home";
    missingFields.push("location");
  }

  // 3. Equipment
  const { list: profileEq, explicitlyKnown } = extractProfileEquipment(profile);
  const adminAllowed = Array.isArray(aiConfig?.allowedEquipment)
    ? aiConfig!.allowedEquipment!.map((e) => e.trim().toLowerCase()).filter(Boolean)
    : [];

  let equipment = profileEq;
  if (!explicitlyKnown && location === "home") {
    missingFields.push("equipment");
  }
  if (adminAllowed.length > 0 && equipment.length > 0) {
    const intersected = equipment.filter((eq) =>
      adminAllowed.some((ae) => ae === eq || ae.includes(eq) || eq.includes(ae))
    );
    if (intersected.length !== equipment.length) {
      constraintsApplied.push("Equipment filtered to match challenge equipment rules.");
    }
    equipment = intersected;
  }

  // 4. Days per week
  const minFreq = Math.max(1, Math.min(7, Number(aiConfig?.weeklyFrequencyMin) || 3));
  const maxFreq = Math.max(minFreq, Math.min(7, Number(aiConfig?.weeklyFrequencyMax) || 5));
  const rawDays = Number(
    profile?.daysPerWeek ||
      profile?.preferredTrainingDays ||
      profile?.availableDays ||
      profile?.workoutAvailability?.daysPerWeek
  );
  let daysPerWeek = Number.isFinite(rawDays) && rawDays >= 1 && rawDays <= 7 ? Math.round(rawDays) : minFreq;
  if (!(Number.isFinite(rawDays) && rawDays >= 1 && rawDays <= 7)) {
    missingFields.push("daysPerWeek");
  } else if (daysPerWeek < minFreq || daysPerWeek > maxFreq) {
    daysPerWeek = Math.max(minFreq, Math.min(maxFreq, daysPerWeek));
    constraintsApplied.push(`Weekly days adjusted to ${daysPerWeek} (${minFreq}–${maxFreq} allowed).`);
  }

  // 5. Session duration
  const adminSession = Number(aiConfig?.sessionDurationMinutes) || 40;
  const profileSession = parseSessionMinutes(
    profile?.sessionLength || profile?.trainingPreferences?.sessionLength || profile?.workoutAvailability?.sessionLength
  );
  const sessionDurationMinutes = profileSession || adminSession;
  if (!profileSession) missingFields.push("sessionDurationMinutes");

  // 6. Goal
  const profileGoal = String(profile?.fitnessGoals || "").trim();
  const goal = profileGoal || String(aiConfig?.objective || "General strength and conditioning").trim();
  if (!profileGoal) missingFields.push("goal");

  // 7. Injuries & cardio preference
  const injuries = Array.from(
    new Set(
      [
        ...(Array.isArray(profile?.injuries) ? profile!.injuries! : []),
        ...(Array.isArray(profile?.trainingPreferences?.injuries) ? profile!.trainingPreferences!.injuries! : []),
      ]
        .map((i) => String(i || "").trim().toLowerCase())
        .filter((i) => i && i !== "none")
    )
  );

  const cardioRaw = String(profile?.cardioPreference || "walk").trim().toLowerCase();
  const cardioPreference: "run" | "walk" | "ride" | "none" =
    cardioRaw === "run" || cardioRaw === "ride" || cardioRaw === "none" ? cardioRaw : "walk";

  return {
    preferences: {
      level,
      location,
      equipment,
      daysPerWeek,
      sessionDurationMinutes,
      injuries,
      goal: goal.slice(0, 160),
      cardioPreference,
    },
    missingFields,
    constraintsApplied,
  };
}

/**
 * Deterministic ID per user challenge week so repeated Join taps never create duplicate weekly blocks.
 */
export function buildWeeklyBlockPlanId(
  programId: string,
  level: AiChallengeLevel,
  weekNumber: number
): string {
  const safeProg = String(programId || "challenge")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 56);
  const safeWeek = Math.max(1, Math.round(Number(weekNumber) || 1));
  return `aich_${safeProg}_${level}_w${safeWeek}`;
}

export function computeTotalWeeks(totalDays: number): number {
  const safeDays = Math.max(1, Math.min(366, Math.round(Number(totalDays) || 30)));
  return Math.max(1, Math.ceil(safeDays / 7));
}

export function isWeekGenerationNeeded(
  weekNumber: number,
  completedWeeks: number[] | undefined
): boolean {
  const safeWeek = Math.max(1, Math.round(Number(weekNumber) || 1));
  if (!Array.isArray(completedWeeks)) return true;
  return !completedWeeks.includes(safeWeek);
}

/**
 * Strict server-side validator & real-GIF hydrator for a single Gemini-generated weekly block.
 * Rejects malformed/empty plans and guarantees every training drill comes strictly from eligibleMap.
 */
export function validateAndNormalizeWeekPlanResponse(
  rawParsed: any,
  params: {
    weekNumber: number;
    totalDays: number;
    programTitle: string;
    level: AiChallengeLevel;
    eligibleMap: Map<string, EligibleExerciseRecord>;
    minDrillsPerDay?: number;
    maxDrillsPerDay?: number;
    topUpShortDaysFromPool?: boolean;
  }
): ValidatedWeekPlanResult {
  const safeWeek = Math.max(1, Math.round(params.weekNumber || 1));
  const startGlobalDay = (safeWeek - 1) * 7 + 1;
  const remainingDays = Math.max(1, Math.min(7, Math.max(1, params.totalDays) - startGlobalDay + 1));
  const maxDrills = Math.max(7, Math.min(10, Math.round(params.maxDrillsPerDay || 10)));
  const minDrills = Math.max(1, Math.min(maxDrills, Math.round(params.minDrillsPerDay || 7)));
  const allEligibleList = Array.from(params.eligibleMap.values());

  if (!rawParsed || typeof rawParsed !== "object" || !Array.isArray(rawParsed.days)) {
    return {
      ok: false,
      error: "AI response did not contain a valid weekly schedule array.",
      title: "",
      summary: "",
      weekNumber: safeWeek,
      days: [],
      trainingDayCount: 0,
      recoveryDayCount: 0,
      droppedUnverifiedCount: 0,
    };
  }

  let droppedUnverifiedCount = 0;
  let trainingDayCount = 0;
  let recoveryDayCount = 0;
  const days: ValidatedWeekDay[] = [];
  let prevDayIds = new Set<string>();
  const weeklyUsageCount = new Map<string, number>();

  for (let i = 0; i < remainingDays; i++) {
    const rawDay = rawParsed.days[i];
    const dayOfWeekIndex = i + 1;
    const globalDayNumber = startGlobalDay + i;

    if (!rawDay || typeof rawDay !== "object") {
      days.push({
        dayNumber: globalDayNumber,
        dayOfWeekIndex,
        title: `Day ${globalDayNumber}: Recovery & Mobility`,
        focus: "Active Recovery",
        isRecoveryDay: true,
        recoveryNotes: "Light walking, stretching, and hydration.",
        drills: [],
      });
      recoveryDayCount += 1;
      continue;
    }

    const dayTitleStr = String(rawDay.title || rawDay.dayTitle || "").trim();
    const dayFocusStr = String(rawDay.focus || "").trim();
    const isRecovery =
      rawDay.isRecoveryDay === true ||
      rawDay.isRestDay === true ||
      /\brest\b|\brecovery\b/i.test(dayFocusStr) ||
      /\brest\s*day\b/i.test(dayTitleStr);
    if (isRecovery) {
      days.push({
        dayNumber: globalDayNumber,
        dayOfWeekIndex,
        title: (dayTitleStr || `Day ${globalDayNumber}: Recovery Day`).slice(0, 80),
        focus: (dayFocusStr || "Recovery & Mobility").slice(0, 80),
        isRecoveryDay: true,
        recoveryNotes: String(rawDay.recoveryNotes || "Prioritize sleep, hydration, and light mobility.").slice(0, 220),
        drills: [],
      });
      recoveryDayCount += 1;
      continue;
    }

    const rawDrills = Array.isArray(rawDay.drills) ? rawDay.drills : [];
    const hydrated = hydrateVerifiedAiDrills(
      rawDrills,
      params.eligibleMap,
      maxDrills
    );
    droppedUnverifiedCount += hydrated.droppedIds.length;

    const finalDrills = [...hydrated.drills];

    // If caller opted in and pool has verified GIF exercises, top up days under minDrills (7)
    // while strictly avoiding duplicates inside the day and prioritizing exercises NOT used yesterday.
    if (params.topUpShortDaysFromPool && finalDrills.length > 0 && finalDrills.length < minDrills && allEligibleList.length > 0) {
      const usedToday = new Set(finalDrills.map((d) => d.exerciseId));
      const dayFocusLower = `${String(rawDay.title || "")} ${String(rawDay.focus || "")}`.toLowerCase();
      const focusTokens = dayFocusLower
        .split(/[^a-z]+/)
        .filter((tok) => tok.length >= 3 && !["day", "workout", "training", "session", "and", "the", "with"].includes(tok));

      const candidates = allEligibleList
        .filter((rec) => !usedToday.has(rec.id) && rec.gifUrl && /^https?:\/\//i.test(rec.gifUrl))
        .sort((a, b) => {
          const aUsedPrev = prevDayIds.has(a.id) ? 1 : 0;
          const bUsedPrev = prevDayIds.has(b.id) ? 1 : 0;
          if (aUsedPrev !== bUsedPrev) return aUsedPrev - bUsedPrev;

          const aFreq = weeklyUsageCount.get(a.id) || 0;
          const bFreq = weeklyUsageCount.get(b.id) || 0;
          if (aFreq !== bFreq) return aFreq - bFreq;

          const aText = `${a.muscleGroup} ${a.category} ${a.name}`.toLowerCase();
          const bText = `${b.muscleGroup} ${b.category} ${b.name}`.toLowerCase();
          const aMatch = focusTokens.some((tok) => aText.includes(tok)) ? 1 : 0;
          const bMatch = focusTokens.some((tok) => bText.includes(tok)) ? 1 : 0;
          if (aMatch !== bMatch) return bMatch - aMatch;
          return a.name.localeCompare(b.name);
        });

      const defaultSets = params.level === "advanced" ? 4 : params.level === "intermediate" ? 3 : 3;
      const defaultRest = params.level === "beginner" ? 60 : 75;
      for (const cand of candidates) {
        if (finalDrills.length >= minDrills) break;
        if (usedToday.has(cand.id)) continue;
        usedToday.add(cand.id);
        finalDrills.push({
          exerciseId: cand.id,
          exerciseName: cand.name,
          equipment: cand.equipment,
          muscleGroup: cand.muscleGroup,
          gifUrl: cand.gifUrl,
          imageUrl: cand.imageUrl,
          sets: defaultSets,
          reps: cand.recommendedReps || "10-12",
          restSeconds: cand.restSeconds || defaultRest,
          note: "",
        });
      }
    }

    if (finalDrills.length === 0) {
      // Never save a broken empty training day; skip or fail if all training days end up empty
      continue;
    }

    prevDayIds = new Set(finalDrills.map((d) => d.exerciseId));
    for (const dr of finalDrills) {
      weeklyUsageCount.set(dr.exerciseId, (weeklyUsageCount.get(dr.exerciseId) || 0) + 1);
    }

    trainingDayCount += 1;
    days.push({
      dayNumber: globalDayNumber,
      dayOfWeekIndex,
      title: String(rawDay.title || `Day ${globalDayNumber} Training`).slice(0, 80),
      focus: String(rawDay.focus || "Full Body").slice(0, 80),
      isRecoveryDay: false,
      drills: finalDrills,
    });
  }

  if (trainingDayCount === 0) {
    return {
      ok: false,
      error: "Generated week did not contain any verified exercises with valid GIF demonstrations from your library.",
      title: "",
      summary: "",
      weekNumber: safeWeek,
      days: [],
      trainingDayCount: 0,
      recoveryDayCount,
      droppedUnverifiedCount,
    };
  }

  return {
    ok: true,
    title: String(rawParsed.title || `${params.programTitle} — Week ${safeWeek} (${params.level})`).slice(0, 120),
    summary: String(rawParsed.summary || `Personalized Week ${safeWeek} plan built from verified library exercises.`).slice(0, 400),
    weekNumber: safeWeek,
    days,
    trainingDayCount,
    recoveryDayCount,
    droppedUnverifiedCount,
  };
}
