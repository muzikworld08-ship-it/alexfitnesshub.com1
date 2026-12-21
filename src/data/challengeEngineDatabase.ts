import { ProgramId, ProgramMetadata, ChallengeExerciseItem, DayWorkoutMeta, DayExecutionPlan } from "../types/challengeEngine";
import { Exercise, getExerciseGifUrl } from "./exercises";
import { buildDynamicDayPlan } from "../utils/dynamicWorkoutEngine";
import { isExplicitlyMarkedWomenWorkout } from "./womenConfidenceProgramData";
import { getCachedLevelDay, cloneDeep, toChallengeExerciseItem } from "../services/challengeLevelStorage";

// Clean, empty legacy pools to eliminate all old exercises and third-party GIFs
export const HOME_UPPER_BODY_EXERCISES: any[] = [];
export const HOME_LEGS_GLUTES_EXERCISES: any[] = [];
export const HOME_CARDIO_EXERCISES: any[] = [];
export const HOME_BACK_EXERCISES: any[] = [];
export const HOME_CORE_ABS_EXERCISES: any[] = [];
export const HOME_MOBILITY_EXERCISES: any[] = [];
export const HOME_180_EXERCISES_POOL: any[] = [];

export const BELLY_CORE_EXERCISES: any[] = [];
export const BELLY_HIIT_EXERCISES: any[] = [];
export const BELLY_CARDIO_EXERCISES: any[] = [];
export const BELLY_OBLIQUES_EXERCISES: any[] = [];
export const BELLY_CONDITIONING_EXERCISES: any[] = [];
export const BELLY_FAT_EXERCISES_POOL: any[] = [];

export const POSTURE_CORRECTION_EXERCISES: any[] = [];
export const POSTURE_CHEST_OPENING_EXERCISES: any[] = [];
export const POSTURE_HIP_MOBILITY_EXERCISES: any[] = [];
export const POSTURE_SPINAL_MOBILITY_EXERCISES: any[] = [];
export const POSTURE_GLUTE_ACTIVATION_EXERCISES: any[] = [];
export const POSTURE_DAILY_MOVEMENT_EXERCISES: any[] = [];
export const POSTURE_VITALITY_POOL: any[] = [];

export const IMMORTAL_CHEST_TRICEPS: ChallengeExerciseItem[] = [];
export const IMMORTAL_BACK_BICEPS: ChallengeExerciseItem[] = [];
export const IMMORTAL_CARDIO_MOBILITY: ChallengeExerciseItem[] = [];
export const IMMORTAL_LEGS_SHOULDERS: ChallengeExerciseItem[] = [];
export const IMMORTAL_CHEST_TRICEPS_FOREARMS: ChallengeExerciseItem[] = [];
export const IMMORTAL_BACK_BICEPS_CORE: ChallengeExerciseItem[] = [];
export const IMMORTAL_REST_RECOVERY: ChallengeExerciseItem[] = [];
export const IMMORTAL_PURE_LOWER_BODY: ChallengeExerciseItem[] = [];
export const IMMORTAL_CARDIO_RECOVERY: ChallengeExerciseItem[] = [];
export const IMMORTAL_BACK_BICEPS_FOREARMS: ChallengeExerciseItem[] = [];
export const IMMORTAL_LEGS_SHOULDERS_ABS: ChallengeExerciseItem[] = [];

// ============================================================================
// CHALLENGE PROGRAMS METADATA
// ============================================================================
export const CHALLENGE_PROGRAMS_METADATA: Record<ProgramId, ProgramMetadata> = {
  immortal_90: {
    id: "immortal_90",
    name: "90 Immortal Challenge",
    tagline: "Target: Men • Continuous 7-Day Push/Pull/Legs/Upper/Athletic Split",
    totalDays: 90,
    description: "Designed specifically for men. Strict 7-day cyclical split repeating continuously across all 90 days: Monday: Push (Chest, shoulders and triceps), Tuesday: Pull (Back, rear delts and biceps), Wednesday: Legs + Core (Quads, hamstrings, glutes, calves and abs), Thursday: Cardio + Mobility (Running, conditioning and mobility), Friday: Upper Body (Chest, back, shoulders and arms), Saturday: Athletic Conditioning + Core (Functional movements, conditioning and abdominal work), Sunday: Recovery.",
    accentColor: "from-amber-500 to-red-600",
    badge: "Immortal 90 Men",
    categories: [
      "Monday: Push",
      "Tuesday: Pull",
      "Wednesday: Legs + Core",
      "Thursday: Cardio + Mobility",
      "Friday: Upper Body",
      "Saturday: Athletic Conditioning + Core",
      "Sunday: Recovery"
    ],
    equipmentRequired: ["Barbell", "Dumbbells", "Cable Machine", "Bench", "Pull-up Bar"],
    coverImage: ""
  },
  home_180: {
    id: "home_180",
    name: "180 Days Home Workout",
    tagline: "Target: Men & Women • Separate Progressive Tracks",
    totalDays: 180,
    description: "180 days of progressive home-compatible training with dedicated separate workout tracks for Men and Women. Zero and minimal equipment calisthenics, glute shaping, and core armor repeating continuously.",
    accentColor: "from-emerald-500 to-teal-700",
    badge: "180 Days Home",
    categories: [
      "Upper Body Push",
      "Core & Abs",
      "Lower Body & Legs",
      "Cardio & Mobility",
      "Upper Body Pull",
      "Athletic Conditioning",
      "Recovery"
    ],
    equipmentRequired: ["Bodyweight", "Optional Resistance Bands", "Pull-up Bar", "Mat"],
    coverImage: ""
  },
  belly_fat_shred: {
    id: "belly_fat_shred",
    name: "Belly Fat Shred",
    tagline: "Target: Men & Women • Visceral Oxidation & Full Body Taper",
    totalDays: 140,
    description: "Target: Men and Women. Continuous 7-day repeating split: Monday: Full Body + Core, Tuesday: Cardio + Abs, Wednesday: Full Body Strength, Thursday: Cardio + Core, Friday: Full Body Conditioning, Saturday: Walking + Mobility, Sunday: Recovery.",
    accentColor: "from-rose-500 to-red-700",
    badge: "Belly Fat Shred",
    categories: [
      "Monday: Full Body + Core",
      "Tuesday: Cardio + Abs",
      "Wednesday: Full Body Strength",
      "Thursday: Cardio + Core",
      "Friday: Full Body Conditioning",
      "Saturday: Walking + Mobility",
      "Sunday: Recovery"
    ],
    equipmentRequired: ["Dumbbells", "Jump Rope", "Bodyweight", "Mat"],
    coverImage: ""
  },
  posture_vitality: {
    id: "posture_vitality",
    name: "Posture Correction Challenge",
    tagline: "Target: Men & Women • Continuous 7-Day Spinal Alignment",
    totalDays: 60,
    description: "Target: Men and Women. Continuous 7-day repeating split: Monday: Upper Back + Shoulder Mobility, Tuesday: Core Stability + Hip Mobility, Wednesday: Full Body Posture Training, Thursday: Recovery Mobility, Friday: Upper Back + Core, Saturday: Full Body Mobility + Stability, Sunday: Recovery.",
    accentColor: "from-cyan-500 to-blue-700",
    badge: "Posture Correction",
    categories: [
      "Monday: Upper Back + Shoulder Mobility",
      "Tuesday: Core Stability + Hip Mobility",
      "Wednesday: Full Body Posture Training",
      "Thursday: Recovery Mobility",
      "Friday: Upper Back + Core",
      "Saturday: Full Body Mobility + Stability",
      "Sunday: Recovery"
    ],
    equipmentRequired: ["Yoga Mat", "Foam Roller", "Resistance Band", "Bodyweight"],
    coverImage: ""
  },
  gym_hypertrophy: {
    id: "gym_hypertrophy",
    name: "Gym Hypertrophy & Muscle Density",
    tagline: "Heavy Mechanical Tension & Maximum Sarcoplasmic Growth",
    totalDays: 90,
    description: "Full commercial gym protocol with dedicated compound lifts, cables, and machine drop-sets for maximal hypertrophy.",
    accentColor: "from-orange-500 to-amber-700",
    badge: "Gym Hypertrophy",
    categories: [
      "Chest",
      "Back",
      "Legs",
      "Shoulders",
      "Arms"
    ],
    equipmentRequired: ["Full Commercial Gym"],
    coverImage: ""
  },
  cardio_calisthenics: {
    id: "cardio_calisthenics",
    name: "Cardio, Calisthenics & Military Fitness",
    tagline: "Bodyweight Mastery, Tactical Pushing & Combat Conditioning",
    totalDays: 60,
    description: "Military-inspired physical fitness test protocol combining bodyweight endurance with 5-10 KM ruck and tempo runs.",
    accentColor: "from-lime-500 to-emerald-800",
    badge: "Tactical Fitness",
    categories: [
      "Calisthenics",
      "Push Ups",
      "Pull Ups",
      "Running",
      "Core"
    ],
    equipmentRequired: ["Pull-up Bar", "Dip Bars", "Running Shoes"],
    coverImage: ""
  },
  women_confidence: {
    id: "women_confidence",
    name: "180 Women Confidence Challenge",
    tagline: "Target: Women • Continuous 7-Day Glute Shaping & Athletic Poise",
    totalDays: 180,
    description: "Target: Women. Continuous 7-day split repeating across 180 days: Monday: Glutes + Hamstrings, Tuesday: Upper Body + Core, Wednesday: Quads + Glutes, Thursday: Cardio + Core + Mobility, Friday: Glutes + Full Lower Body, Saturday: Full Body Conditioning, Sunday: Recovery.",
    accentColor: "from-pink-500 to-rose-600",
    badge: "Women Confidence",
    categories: [
      "Monday: Glutes + Hamstrings",
      "Tuesday: Upper Body + Core",
      "Wednesday: Quads + Glutes",
      "Thursday: Cardio + Core + Mobility",
      "Friday: Glutes + Full Lower Body",
      "Saturday: Full Body Conditioning",
      "Sunday: Recovery"
    ],
    equipmentRequired: ["Dumbbells", "Resistance Bands", "Yoga Mat"],
    coverImage: ""
  },
  lifestyle_academy: {
    id: "lifestyle_academy",
    name: "Lifestyle Fitness Academy",
    tagline: "Athletic Longevity, Functional Movement & Daily Wellness",
    totalDays: 90,
    description: "Counteract prolonged sitting and desk work with clinical mobility, brisk walking, and functional strength.",
    accentColor: "from-indigo-500 to-purple-700",
    badge: "Lifestyle Academy",
    categories: [
      "Posture Alignment",
      "Hip Decompression",
      "Cardio Walking",
      "Spinal Stability",
      "Restorative Mobility"
    ],
    equipmentRequired: ["Bodyweight", "Mat"],
    coverImage: ""
  },
  lean_muscle: {
    id: "lean_muscle",
    name: "90 Day Lean Muscle Challenge",
    tagline: "Hypertrophy, Progressive Overload & Lean Mass",
    totalDays: 90,
    description: "Build lean muscle definition, optimize progressive compound load, and improve body composition.",
    accentColor: "from-red-500 to-amber-600",
    badge: "Lean Muscle 90",
    categories: ["Chest & Triceps", "Back & Biceps", "Cardio & Mobility", "Legs & Shoulders", "Recovery"],
    equipmentRequired: ["Barbell", "Dumbbells", "Machines"],
    coverImage: ""
  },
  fat_burning: {
    id: "fat_burning",
    name: "90 Day Fat Burning Challenge",
    tagline: "Metabolic Conditioning & Caloric Expenditure",
    totalDays: 90,
    description: "High-efficiency metabolic conditioning designed to burn stubborn adipose tissue while preserving muscle.",
    accentColor: "from-orange-500 to-red-600",
    badge: "Fat Burning 90",
    categories: ["HIIT Cardio", "Lower Body Conditioning", "Aerobic Cardio", "Upper Body Circuit", "Full Body Shred"],
    equipmentRequired: ["Dumbbells", "Bodyweight", "Cardio"],
    coverImage: ""
  },
  body_transformation: {
    id: "body_transformation",
    name: "90 Day Body Transformation",
    tagline: "Full Recomposition Blueprint",
    totalDays: 90,
    description: "Simultaneously stimulate muscular development and systemic fat loss across 90 structured days.",
    accentColor: "from-purple-500 to-indigo-600",
    badge: "Transformation 90",
    categories: ["Upper Body Strength", "Lower Body Strength", "Core & Mobility", "Full Body Hypertrophy", "HIIT Cardio"],
    equipmentRequired: ["Dumbbells", "Barbell", "Bodyweight"],
    coverImage: ""
  },
  athletic_performance: {
    id: "athletic_performance",
    name: "90 Day Athletic Performance",
    tagline: "Speed, Power, Agility & Conditioning",
    totalDays: 90,
    description: "Enhance rate of force development, rotational power, agility vectors, and structural endurance.",
    accentColor: "from-cyan-500 to-blue-600",
    badge: "Athletic 90",
    categories: ["Plyometrics & Speed", "Lower Body Power", "Conditioning", "Upper Body Power", "Agility + Core"],
    equipmentRequired: ["Barbell", "Plyo Box", "Bodyweight"],
    coverImage: ""
  },
  strength_challenge: {
    id: "strength_challenge",
    name: "90 Day Strength Challenge",
    tagline: "Compound Strength & Barbell Overload",
    totalDays: 90,
    description: "Command major compound lifts and systematically overload neurological pathways.",
    accentColor: "from-yellow-600 to-amber-700",
    badge: "Strength 90",
    categories: ["Squats & Legs", "Bench Press & Chest", "Deadlifts & Back", "Overhead Press & Shoulders", "Heavy Bracing Core"],
    equipmentRequired: ["Barbell", "Squat Rack", "Bench"],
    coverImage: ""
  },
  home_fitness: {
    id: "home_fitness",
    name: "90 Day Home Fitness Challenge",
    tagline: "Bodyweight Progressions & Minimal Setup",
    totalDays: 90,
    description: "Train effectively at home using structured bodyweight progressions and conditioning.",
    accentColor: "from-emerald-500 to-teal-600",
    badge: "Home Fitness 90",
    categories: ["Bodyweight Full Body", "Core & Mobility", "Home HIIT Cardio", "Upper Body", "Lower Body"],
    equipmentRequired: ["Bodyweight", "Mat"],
    coverImage: ""
  },
  six_pack_core: {
    id: "six_pack_core",
    name: "90 Day Six Pack & Core Challenge",
    tagline: "Deep Core Stability & Abdominal Definition",
    totalDays: 90,
    description: "Build deep anterior and posterior core stability, define the abdominals, and strengthen bracing.",
    accentColor: "from-pink-500 to-rose-600",
    badge: "Six Pack Core 90",
    categories: ["Upper Abs + Obliques", "Lower Abs + Deep Core", "Cardio + Core Burn", "Planks & Isometrics", "Full Core Circuit"],
    equipmentRequired: ["Mat", "Bodyweight"],
    coverImage: ""
  },
  hybrid_warrior_180: {
    id: "hybrid_warrior_180",
    name: "Hybrid Warrior 180",
    tagline: "180-Day Boxing, Strength & Hybrid Endurance",
    totalDays: 180,
    description: "6-month combat conditioning, barbell power, and calisthenics hybrid training system. Unconfigured days remain empty until scheduled by Admin.",
    accentColor: "from-red-600 to-neutral-900",
    badge: "Hybrid Warrior 180",
    categories: ["Boxing Conditioning", "Strength Compound", "Calisthenics", "Core & Footwork", "Recovery"],
    equipmentRequired: ["Heavy Bag / Gloves", "Dumbbells", "Pull-up Bar", "Jump Rope"],
    coverImage: ""
  },
  challenge_slot_6: {
    id: "challenge_slot_6",
    name: "Challenge Slot 6",
    tagline: "Admin Configurable Empty Challenge Slot",
    totalDays: 30,
    description: "Reserved sixth challenge container initialized strictly empty until configured in Admin.",
    accentColor: "from-neutral-700 to-neutral-900",
    badge: "Slot 6",
    categories: [],
    equipmentRequired: [],
    coverImage: ""
  }
};

import { getScheduleOverrides } from "../utils/scheduleOverridesStore";
import { getCachedExerciseStorageTables } from "./authoritativeExerciseMap";
import { normalizeProgramId } from "../utils/programNormalization";
import { hasCustomExPrefix } from "../utils/exerciseHydration";
import { sanitizeFormInstructions } from "../utils/formInstructions";
import { findMatchingExercise } from "../utils/exerciseMatching";

export { normalizeProgramId };

/**
 * Retrieve active custom_ex_ exercises from memory or local cache cleanly without re-seeding defaults.
 */
export function getActiveExercisesFromStorage(): Exercise[] {
  if (typeof window === "undefined" || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem("fit_exercises");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const merged = new Map<string, Exercise>();
        parsed.forEach((e: any) => {
          if (e && hasCustomExPrefix(e.id, e)) {
            merged.set(e.id, e);
          }
        });
        return Array.from(merged.values());
      }
    }
  } catch (e) {}
  return [];
}

/**
 * Canonical day-entry resolver shared by both Admin Challenge Engine and Public Program Views.
 * Respects repeating `cycle_N` overrides unless an explicit `isOneOff: true` per-day override exists.
 */
export function resolveProgramDayOverride(progOverrides: Record<string, any> | undefined, dayNumber: number): any {
  if (!progOverrides || typeof progOverrides !== "object") return null;
  const safeDay = Math.max(1, Number(dayNumber) || 1);
  const cycleDay = ((safeDay - 1) % 7) + 1;
  const cycleOverride = progOverrides[`cycle_${cycleDay}`];
  const dayEntry = progOverrides[String(safeDay)];
  return (dayEntry && dayEntry.isOneOff === true) ? dayEntry : (cycleOverride || dayEntry || null);
}

export function resolveProgramOverridesObject(
  allOverrides: Record<string, any> | undefined,
  programId: string,
  track?: "men" | "women" | string,
  dayNumber?: number
): Record<string, any> | undefined {
  if (!allOverrides || typeof allOverrides !== "object") return undefined;
  const normId = normalizeProgramId(programId);
  const safeDay = Math.max(1, Number(dayNumber) || 1);
  const cycleDay = ((safeDay - 1) % 7) + 1;
  const baseTrackNormId = String(normId).replace(/_(women|men)$/i, "");
  const cleanTrack =
    typeof track === "string" && track.trim()
      ? (track.toLowerCase().includes("women") || track.toLowerCase().includes("female") ? "women" : "men")
      : undefined;
  const trackKey = cleanTrack ? `${baseTrackNormId}_${cleanTrack}` : null;
  const hasDayEntry = (obj: any) => Boolean(obj && typeof obj === "object" && (obj[String(safeDay)] || obj[`cycle_${cycleDay}`]));

  if (cleanTrack && trackKey && hasDayEntry(allOverrides[trackKey])) {
    return allOverrides[trackKey];
  }
  if (programId && hasDayEntry(allOverrides[programId])) {
    return allOverrides[programId];
  }
  if (normId !== programId && hasDayEntry(allOverrides[normId])) {
    return allOverrides[normId];
  }
  return (
    (cleanTrack && trackKey && allOverrides[trackKey]) ||
    allOverrides[programId] ||
    (normId !== programId ? allOverrides[normId] : undefined)
  );
}

const pickValidDrillMediaUrl = (val: any): string => {
  if (val === undefined || val === null) return "";
  const s = String(val).trim();
  const lower = s.toLowerCase();
  if (!s || lower === "none" || lower === "deleted" || lower === "null") return "";
  return s;
};

/**
 * Shared authoritative drill GIF resolver used by BOTH Admin Challenge Engine and Public Program views.
 * Guarantees what Admin saves/sees on a drill matches what public users see 1:1.
 */
export function resolveDrillGifUrl(
  ex: any,
  ovrObj: Record<string, any>,
  exsById: Map<string, any>,
  exercisesByLowerName: Map<string, any>,
  seenGifs?: Set<string>
): string {
  if (!ex) return "";
  const name = (ex.exerciseName || ex.name || "").trim();
  const lower = name.toLowerCase();

  const rawGifLower = String(ex.gifUrl || "").trim().toLowerCase();
  if (ex.gifClearedByAdmin === true || rawGifLower === "none" || rawGifLower === "deleted") {
    return "";
  }

  const drillExplicitMedia =
    pickValidDrillMediaUrl(ex.customMediaUrl) ||
    pickValidDrillMediaUrl(ex.gifUrl) ||
    pickValidDrillMediaUrl(ex.imageUrl);
  const drillUpdatedMs = ex.gifUpdatedAt ? Date.parse(String(ex.gifUpdatedAt)) : NaN;

  const o =
    ovrObj[ex.id] ||
    (ex.exerciseId ? ovrObj[ex.exerciseId] : undefined) ||
    ovrObj[name] ||
    ovrObj[lower] ||
    ovrObj[lower.replace(/_/g, " ")] ||
    ovrObj[lower.replace(/\s+/g, "_")];

  const ovrMedia = o
    ? (pickValidDrillMediaUrl(o.customMediaUrl) || pickValidDrillMediaUrl(o.gifUrl) || pickValidDrillMediaUrl(o.imageUrl))
    : "";
  const ovrUpdatedMs = o?.updatedAt ? Date.parse(String(o.updatedAt)) : NaN;

  const matched =
    (ex.exerciseId && exsById.get(ex.exerciseId)) ||
    (ex.id && exsById.get(ex.id)) ||
    exercisesByLowerName.get(lower) ||
    findMatchingExercise(Array.from(exsById.values()), ex.exerciseId || ex.id, name);
  const matchedMedia = matched
    ? (pickValidDrillMediaUrl(matched.customMediaUrl) || pickValidDrillMediaUrl(matched.gifUrl) || pickValidDrillMediaUrl(matched.imageUrl))
    : "";
  const matchedUpdatedMs = matched?.updatedAt ? Date.parse(String(matched.updatedAt)) : NaN;

  // Pick newer global media candidate between ovrObj override and catalog exercise entry
  let globalMedia = "";
  let globalUpdatedMs = NaN;
  if (ovrMedia && matchedMedia) {
    if (!isNaN(matchedUpdatedMs) && (isNaN(ovrUpdatedMs) || matchedUpdatedMs > ovrUpdatedMs)) {
      globalMedia = matchedMedia;
      globalUpdatedMs = matchedUpdatedMs;
    } else {
      globalMedia = ovrMedia;
      globalUpdatedMs = ovrUpdatedMs;
    }
  } else if (ovrMedia) {
    globalMedia = ovrMedia;
    globalUpdatedMs = ovrUpdatedMs;
  } else if (matchedMedia) {
    globalMedia = matchedMedia;
    globalUpdatedMs = matchedUpdatedMs;
  }

  let chosen = "";
  if (drillExplicitMedia && ex.customMediaUrl) {
    if (globalMedia && !isNaN(globalUpdatedMs) && !isNaN(drillUpdatedMs) && globalUpdatedMs > drillUpdatedMs) {
      chosen = globalMedia;
    } else {
      chosen = drillExplicitMedia;
    }
  } else if (globalMedia && (ovrMedia || (!isNaN(globalUpdatedMs) && !isNaN(drillUpdatedMs) && globalUpdatedMs > drillUpdatedMs) || !drillExplicitMedia)) {
    if (drillExplicitMedia && !isNaN(drillUpdatedMs) && (isNaN(globalUpdatedMs) || drillUpdatedMs >= globalUpdatedMs)) {
      chosen = drillExplicitMedia;
    } else {
      chosen = globalMedia;
    }
  } else if (drillExplicitMedia) {
    chosen = drillExplicitMedia;
  } else if (matchedMedia) {
    chosen = matchedMedia;
  } else if (ex.gifUrl === undefined && ex.customMediaUrl === undefined) {
    chosen = getExerciseGifUrl(name, ex.category, seenGifs);
  } else if (ex.gifUrl === "" && ex.addedByAdmin !== true) {
    chosen = getExerciseGifUrl(name, ex.category, seenGifs);
  }

  return chosen;
}

/**
 * Main dynamic challenge engine resolver.
 * Checks admin schedule overrides first (manifesting any additions/deletions by admin).
 * Falls back to dynamic assignment adhering to the restructured 7-day cyclical splits.
 */
export function getWorkoutForProgramAndDay(
  programId: string,
  dayNumber: number,
  customExercisesListOrTarget?: Exercise[] | string,
  trackOrUser?: "men" | "women" | any
): DayExecutionPlan {
  const normId = normalizeProgramId(programId);
  const safeDay = Math.max(1, Number(dayNumber) || 1);
  const track = typeof trackOrUser === "string"
    ? (trackOrUser.toLowerCase().includes("women") || trackOrUser.toLowerCase().includes("female") ? "women" : "men")
    : (trackOrUser?.track || (trackOrUser?.gender?.toLowerCase() === "female" ? "women" : undefined));

  // Determine requested fitness level: strictly "beginner" | "intermediate" | "advanced"
  const athleteLevelStr = (
    trackOrUser?.fitnessLevel || 
    trackOrUser?.difficulty || 
    trackOrUser?.workoutExperience ||
    (typeof customExercisesListOrTarget === "string" ? customExercisesListOrTarget : "") ||
    (typeof window !== "undefined" ? (window.localStorage?.getItem("fit_athlete_fitness_level") || window.localStorage?.getItem("fit_user_fitness_level") || "") : "")
  ).toLowerCase();

  let requestedTier: "beginner" | "intermediate" | "advanced" = "beginner";
  if (athleteLevelStr.includes("adv")) {
    requestedTier = "advanced";
  } else if (athleteLevelStr.includes("inter")) {
    requestedTier = "intermediate";
  } else {
    requestedTier = "beginner";
  }

  // 1a. Check NEW level-scoped drill storage FIRST: challenge_programs/{programId}/levels/{levelId}/days/{dayId}
  const levelStorageDay = getCachedLevelDay(programId, requestedTier, safeDay)
    || (normId !== programId ? getCachedLevelDay(normId, requestedTier, safeDay) : null);

  if (levelStorageDay) {
    const isRestLvl = Boolean(levelStorageDay.isRestDay);
    const isCardioLvl = Boolean(levelStorageDay.isCardioOnly);
    const rawLevelDrills = (!isRestLvl && !isCardioLvl && Array.isArray(levelStorageDay.exercises))
      ? cloneDeep(levelStorageDay.exercises)
      : [];
    const tierCapLvl = (requestedTier.charAt(0).toUpperCase() + requestedTier.slice(1)) as "Beginner" | "Intermediate" | "Advanced";
    const levelExercises: ChallengeExerciseItem[] = rawLevelDrills.map((ex: any) =>
      toChallengeExerciseItem(ex, normId, requestedTier, safeDay)
    );
    return {
      meta: {
        dayNumber: safeDay,
        programId: normId as any,
        title: levelStorageDay.title || `Day ${safeDay}: ${levelStorageDay.focus || "Targeted Split"}`,
        category: levelStorageDay.category || levelStorageDay.focus || "Targeted Split",
        difficulty: tierCapLvl,
        targetMuscles: Array.isArray(levelStorageDay.targetMuscles) && levelStorageDay.targetMuscles.length > 0
          ? cloneDeep(levelStorageDay.targetMuscles)
          : ["Full Body"],
        estimatedDuration: levelStorageDay.estimatedDuration || "45-60 mins",
        estimatedCalories: levelStorageDay.estimatedCalories || 480,
        isRestDay: isRestLvl,
        isCardioOnly: isCardioLvl,
        cardioDistance: levelStorageDay.cardioDistance,
        cardioType: levelStorageDay.cardioType,
        guidelines: Array.isArray(levelStorageDay.guidelines) && levelStorageDay.guidelines.length > 0
          ? cloneDeep(levelStorageDay.guidelines)
          : [
              `Focus: ${levelStorageDay.focus || "Workout Session"}.`,
              "Progressive overload and deliberate tempo on every set.",
              "Rest adequately between sets."
            ],
        coachingNotes: levelStorageDay.coachingNotes || `${levelStorageDay.focus || "Workout"} - execute with strict form.`
      },
      exercises: levelExercises
    };
  }

  // 1b. Legacy fallback ONLY when this level has no document in new storage yet (strictly isolated per level!)
  const allOverrides = getScheduleOverrides();
  const progOverrides = resolveProgramOverridesObject(allOverrides, programId, track, safeDay);

  if (progOverrides) {
    const dayOverride = resolveProgramDayOverride(progOverrides, safeDay);
    if (dayOverride) {
      const isRest = !!dayOverride.isRestDay;
      const isCardio = !!dayOverride.isCardioOnly;

      let chosenExercises: ChallengeExerciseItem[] = [];

      if (!isRest && !isCardio) {
        if (requestedTier === "advanced") {
          // Strictly isolate Advanced tier: NEVER fall back to beginner or general exercises
          if (Array.isArray(dayOverride.levels?.advanced)) {
            chosenExercises = cloneDeep(dayOverride.levels.advanced);
          } else if (Array.isArray(dayOverride.advancedExercises)) {
            chosenExercises = cloneDeep(dayOverride.advancedExercises);
          } else {
            chosenExercises = [];
          }
        } else if (requestedTier === "intermediate") {
          // Strictly isolate Intermediate tier: NEVER fall back to beginner or top-level exercises
          if (dayOverride.levels && "intermediate" in dayOverride.levels && Array.isArray(dayOverride.levels.intermediate)) {
            chosenExercises = cloneDeep(dayOverride.levels.intermediate);
          } else if (Array.isArray(dayOverride.intermediateExercises)) {
            chosenExercises = cloneDeep(dayOverride.intermediateExercises);
          } else {
            chosenExercises = [];
          }
        } else {
          // Beginner (own array first, top-level legacy exercises ONLY if no beginner level array exists)
          if (dayOverride.levels && "beginner" in dayOverride.levels && Array.isArray(dayOverride.levels.beginner)) {
            chosenExercises = cloneDeep(dayOverride.levels.beginner);
          } else if (Array.isArray(dayOverride.beginnerExercises)) {
            chosenExercises = cloneDeep(dayOverride.beginnerExercises);
          } else if (Array.isArray(dayOverride.exercises)) {
            chosenExercises = cloneDeep(dayOverride.exercises);
          } else {
            chosenExercises = [];
          }
        }
      }

      // If Admin explicitly added drills (addedByAdmin === true) in this list, exclude any leftover unadded legacy seed drills
      const hasAdminAddedDrills = Array.isArray(chosenExercises) && chosenExercises.some((d: any) => d && d.addedByAdmin === true);
      const effectiveChosenExercises = hasAdminAddedDrills
        ? chosenExercises.filter((d: any) => d && d.addedByAdmin === true)
        : chosenExercises;

      // Check cached global overrides, exercises, and deleted tables ONCE outside the drill loop
      const {
        deletedSet: deletedNamesSet,
        overridesObj: ovrObj,
        exercisesList: exsList,
        exercisesByLowerName
      } = getCachedExerciseStorageTables();
      const exsById = new Map<string, any>();
      for (const item of exsList) {
        if (item?.id) exsById.set(item.id, item);
      }

      // Deduplicate and sanitize drills to guarantee stable GIFs and correct tier difficulty
      const tierCapitalized = (requestedTier.charAt(0).toUpperCase() + requestedTier.slice(1)) as "Beginner" | "Intermediate" | "Advanced";
      const seenNames = new Set<string>();
      const seenGifs = new Set<string>();
      const sanitizedChosen: ChallengeExerciseItem[] = [];

      for (const ex of effectiveChosenExercises) {
        if (!ex) continue;
        const name = (ex.exerciseName || (ex as any).name || "").trim();
        if (!name) continue;
        const lower = name.toLowerCase();
        const exId = String(ex.id || (ex as any).exerciseId || "").toLowerCase().trim();

        // Omit if permanently deleted
        if (
          deletedNamesSet.has(lower) || 
          deletedNamesSet.has(lower.replace(/_/g, " ")) || 
          deletedNamesSet.has(lower.replace(/\s+/g, "_")) ||
          (exId && (deletedNamesSet.has(exId) || deletedNamesSet.has(exId.replace(/_/g, " ")) || deletedNamesSet.has(exId.replace(/\s+/g, "_"))))
        ) {
          continue;
        }

        if (seenNames.has(lower)) continue;
        seenNames.add(lower);

        const gif = resolveDrillGifUrl(ex, ovrObj, exsById, exercisesByLowerName, seenGifs);
        if (gif) {
          seenGifs.add(gif);
        }

        const matchedCatalogEntry =
          (ex.exerciseId && exsById.get(ex.exerciseId)) ||
          (ex.id && exsById.get(ex.id)) ||
          (ex.exerciseId && ovrObj[ex.exerciseId]) ||
          (ex.id && ovrObj[ex.id]) ||
          exercisesByLowerName.get(lower);

        const resolvedFormInstructions =
          sanitizeFormInstructions(ex.formInstructions) ||
          sanitizeFormInstructions(matchedCatalogEntry?.formInstructions);

        sanitizedChosen.push({
          ...ex,
          name,
          exerciseName: name,
          difficulty: tierCapitalized,
          sets: ex.sets || (requestedTier === "beginner" ? 3 : (requestedTier === "advanced" ? 4 : 3)),
          reps: ex.reps || (requestedTier === "beginner" ? "10-12 reps" : (requestedTier === "advanced" ? "6-8 heavy reps" : "8-10 reps")),
          restTime: ex.restTime || (requestedTier === "beginner" ? "60s" : (requestedTier === "advanced" ? "90s" : "45s")),
          ...(typeof ex.restSeconds === "number" && ex.restSeconds > 0
            ? { restSeconds: ex.restSeconds }
            : typeof matchedCatalogEntry?.restSeconds === "number" && matchedCatalogEntry.restSeconds > 0
            ? { restSeconds: matchedCatalogEntry.restSeconds }
            : {}),
          formInstructions: resolvedFormInstructions,
          gifUrl: gif,
          imageUrl: gif
        });
      }

      // Return configured admin override verbatim - NEVER invent or inject extra drills
      return {
        meta: {
          dayNumber: safeDay,
          programId: normId as any,
          title: dayOverride.title || `Day ${safeDay}: ${dayOverride.category || "Targeted Split"}`,
          category: dayOverride.category || "Targeted Split",
          difficulty: tierCapitalized,
          targetMuscles: dayOverride.targetMuscles || ["Full Body"],
          estimatedDuration: dayOverride.estimatedDuration || "45-60 mins",
          estimatedCalories: dayOverride.estimatedCalories || 480,
          isRestDay: isRest,
          isCardioOnly: isCardio,
          cardioDistance: dayOverride.cardioDistance,
          cardioType: dayOverride.cardioType,
          guidelines: dayOverride.guidelines || [
            `Focus: ${dayOverride.category || "Workout Session"}.`,
            "Progressive overload and deliberate tempo on every set.",
            "Rest adequately between sets."
          ],
          coachingNotes: dayOverride.coachingNotes || `${dayOverride.category || "Workout"} - execute with strict form.`
        },
        exercises: sanitizedChosen
      };
    }
  }

  const isStrictEmptyProgram =
    normId === "hybrid_warrior_180" || normId === "challenge_slot_6";

  // 2. Dynamic generation adhering to new split (strictly empty when unconfigured on new challenge slots)
  const tierCapitalizedDyn = (requestedTier.charAt(0).toUpperCase() + requestedTier.slice(1)) as "Beginner" | "Intermediate" | "Advanced";
  if (requestedTier === "advanced" || isStrictEmptyProgram) {
    const metaPlan = buildDynamicDayPlan(normId, safeDay, [], track);
    return {
      ...metaPlan,
      meta: {
        ...metaPlan.meta,
        difficulty: tierCapitalizedDyn
      },
      exercises: []
    };
  }

  let activeExercises = Array.isArray(customExercisesListOrTarget) && customExercisesListOrTarget.length > 0
    ? customExercisesListOrTarget
    : getActiveExercisesFromStorage();

  const isWomenTarget = normId === "women_confidence";
  if (!isWomenTarget) {
    // Workouts assigned as female ONLY appear in Women Confidence Program!
    activeExercises = activeExercises.filter(ex => !isExplicitlyMarkedWomenWorkout(ex));
  }

  const dynamicPlan = buildDynamicDayPlan(normId, safeDay, activeExercises, track);
  return {
    ...dynamicPlan,
    meta: {
      ...dynamicPlan.meta,
      difficulty: tierCapitalizedDyn
    }
  };
}

export default getWorkoutForProgramAndDay;
