import type { AiChallengeConfig, ChallengeMode } from "../types/aiChallenge";
import type { ContentAudience } from "../utils/audienceFilter";

export type ProgramEnvironment = "home" | "gym" | "both";
export type FreeWorkoutTrackKey = "men_home" | "men_gym" | "women_home" | "women_gym";

export interface ProgramCatalogEntry {
  id: string;
  programId: string;
  progressKey: string;
  title: string;
  shortDescription: string;
  description: string;
  duration: string;
  totalDays: number;
  difficulty: string;
  category: string;
  environment?: ProgramEnvironment;
  audience?: ContentAudience;
  audienceNeedsReview?: boolean;
  isPremium: boolean;
  published: boolean;
  sortOrder: number;
  thumbnailUrl: string;
  heroImageUrl: string;
  thumbnailDeleted?: boolean;
  heroImageDeleted?: boolean;
  thumbnailStoragePath?: string;
  heroImageStoragePath?: string;
  routeView: string;
  isCoreFlagship: boolean;
  catalogGroup?: "challenge" | "academy";
  customWorkouts?: any[];
  aiRulesEnabled?: boolean;
  challengeMode?: ChallengeMode;
  aiConfig?: AiChallengeConfig;
  updatedAt?: string;
}

export const FREE_FOUNDATION_TRACK_WORKOUTS: Record<FreeWorkoutTrackKey, any[]> = {
  men_home: [
    {
      id: "free_mh_day_1",
      dayNumber: 1,
      title: "Day 1: Men's Home Upper Push & Core",
      focus: "Chest, Shoulders & Core (Home)",
      duration: "25 min",
      notes: "Zero-equipment bodyweight foundation designed for home strength and upper-body control.",
      exercises: [
        { id: "fmh_1", name: "Push-Ups", sets: "3 Sets", reps: "12-15 reps", restTime: "45s", targetMuscle: "Chest, Triceps", equipment: "Bodyweight" },
        { id: "fmh_2", name: "Pike Push-Ups", sets: "3 Sets", reps: "8-10 reps", restTime: "60s", targetMuscle: "Shoulders, Triceps", equipment: "Bodyweight" },
        { id: "fmh_3", name: "Diamond Push-Ups", sets: "3 Sets", reps: "8-12 reps", restTime: "45s", targetMuscle: "Triceps, Chest", equipment: "Bodyweight" },
        { id: "fmh_4", name: "Forearm Plank Hold", sets: "3 Sets", reps: "40 sec", restTime: "45s", targetMuscle: "Abs, Core", equipment: "Bodyweight" }
      ]
    },
    {
      id: "free_mh_day_2",
      dayNumber: 2,
      title: "Day 2: Men's Home Lower Body Power",
      focus: "Legs & Athletic Stamina (Home)",
      duration: "25 min",
      notes: "Slow down each lowering phase to build leg strength without gym machines.",
      exercises: [
        { id: "fmh_5", name: "Bodyweight Squats", sets: "4 Sets", reps: "15-20 reps", restTime: "45s", targetMuscle: "Quads, Glutes", equipment: "Bodyweight" },
        { id: "fmh_6", name: "Alternating Reverse Lunges", sets: "3 Sets", reps: "12/leg", restTime: "45s", targetMuscle: "Quads, Hamstrings, Glutes", equipment: "Bodyweight" },
        { id: "fmh_7", name: "Standing Calf Raises", sets: "3 Sets", reps: "20 reps", restTime: "30s", targetMuscle: "Calves", equipment: "Bodyweight" },
        { id: "fmh_8", name: "Controlled Mountain Climbers", sets: "3 Sets", reps: "35 sec", restTime: "45s", targetMuscle: "Core, Abs", equipment: "Bodyweight" }
      ]
    },
    {
      id: "free_mh_day_3",
      dayNumber: 3,
      title: "Day 3: Men's Home Back, Pull & Conditioning",
      focus: "Back Posture & Fat Burn (Home)",
      duration: "25 min",
      notes: "Use a sturdy table or floor towel slides to reinforce upper back posture.",
      exercises: [
        { id: "fmh_9", name: "Table Inverted Row", sets: "3 Sets", reps: "8-12 reps", restTime: "60s", targetMuscle: "Upper Back, Biceps, Lats", equipment: "Sturdy Table" },
        { id: "fmh_10", name: "Superman Back Extensions", sets: "3 Sets", reps: "15 reps", restTime: "40s", targetMuscle: "Lower Back, Glutes", equipment: "Bodyweight" },
        { id: "fmh_11", name: "Jumping Jacks", sets: "3 Sets", reps: "45 sec", restTime: "30s", targetMuscle: "Full Body", equipment: "Bodyweight" },
        { id: "fmh_12", name: "Dead Bug Core Bracing", sets: "3 Sets", reps: "12 reps", restTime: "40s", targetMuscle: "Abs, Core", equipment: "Bodyweight" }
      ]
    }
  ],
  men_gym: [
    {
      id: "free_mg_day_1",
      dayNumber: 1,
      title: "Day 1: Men's Gym Push Foundation",
      focus: "Chest, Shoulders & Triceps (Gym)",
      duration: "35 min",
      notes: "Controlled progressive overload with foundational free-weight gym movements.",
      exercises: [
        { id: "fmg_1", name: "Dumbbell Bench Press", sets: "3 Sets", reps: "10-12 reps", restTime: "60s", targetMuscle: "Chest, Triceps, Shoulders", equipment: "Dumbbells, Bench" },
        { id: "fmg_2", name: "Seated Dumbbell Shoulder Press", sets: "3 Sets", reps: "10 reps", restTime: "60s", targetMuscle: "Shoulders, Triceps", equipment: "Dumbbells, Bench" },
        { id: "fmg_3", name: "Dumbbell Lateral Raise", sets: "3 Sets", reps: "12-15 reps", restTime: "45s", targetMuscle: "Shoulders", equipment: "Dumbbells" },
        { id: "fmg_4", name: "Cable Tricep Pushdown", sets: "3 Sets", reps: "12-15 reps", restTime: "45s", targetMuscle: "Triceps", equipment: "Cable Machine" }
      ]
    },
    {
      id: "free_mg_day_2",
      dayNumber: 2,
      title: "Day 2: Men's Gym Pull Foundation",
      focus: "Back & Biceps (Gym)",
      duration: "35 min",
      notes: "Drive elbows down and back on every pulling rep to protect the shoulders.",
      exercises: [
        { id: "fmg_5", name: "Lat Pulldown", sets: "3 Sets", reps: "10-12 reps", restTime: "60s", targetMuscle: "Lats, Upper Back, Biceps", equipment: "Cable Machine" },
        { id: "fmg_6", name: "Seated Cable Row", sets: "3 Sets", reps: "10-12 reps", restTime: "60s", targetMuscle: "Upper Back, Lats, Biceps", equipment: "Cable Machine" },
        { id: "fmg_7", name: "Dumbbell Bicep Curl", sets: "3 Sets", reps: "12 reps", restTime: "45s", targetMuscle: "Biceps, Forearms", equipment: "Dumbbells" },
        { id: "fmg_8", name: "Hanging Knee Raises", sets: "3 Sets", reps: "12 reps", restTime: "45s", targetMuscle: "Abs, Core", equipment: "Pull-Up Bar" }
      ]
    },
    {
      id: "free_mg_day_3",
      dayNumber: 3,
      title: "Day 3: Men's Gym Lower Body Strength",
      focus: "Quads, Hamstrings & Calves (Gym)",
      duration: "35 min",
      notes: "Keep your spine neutral and brace your core before every squat or hinge.",
      exercises: [
        { id: "fmg_9", name: "Goblet Squat", sets: "3 Sets", reps: "12 reps", restTime: "60s", targetMuscle: "Quads, Glutes, Core", equipment: "Dumbbell" },
        { id: "fmg_10", name: "Dumbbell Romanian Deadlift", sets: "3 Sets", reps: "10-12 reps", restTime: "60s", targetMuscle: "Hamstrings, Glutes, Lower Back", equipment: "Dumbbells" },
        { id: "fmg_11", name: "Leg Press or Walking Lunges", sets: "3 Sets", reps: "12 reps", restTime: "60s", targetMuscle: "Quads, Glutes", equipment: "Leg Press Machine" },
        { id: "fmg_12", name: "Standing Calf Raises", sets: "3 Sets", reps: "15-20 reps", restTime: "40s", targetMuscle: "Calves", equipment: "Dumbbells" }
      ]
    }
  ],
  women_home: [
    {
      id: "free_wh_day_1",
      dayNumber: 1,
      title: "Day 1: Women's Home Glute & Core Sculpt",
      focus: "Glutes, Lower Body & Waist (Home)",
      duration: "25 min",
      notes: "Equipment-free sculpting focused on glute activation, posture, and core stability.",
      exercises: [
        { id: "fwh_1", name: "Glute Bridges", sets: "3 Sets", reps: "15-20 reps", restTime: "45s", targetMuscle: "Glutes, Hamstrings", equipment: "Bodyweight" },
        { id: "fwh_2", name: "Bodyweight Squats", sets: "3 Sets", reps: "15 reps", restTime: "45s", targetMuscle: "Glutes, Quads", equipment: "Bodyweight" },
        { id: "fwh_3", name: "Alternating Reverse Lunges", sets: "3 Sets", reps: "10/leg", restTime: "45s", targetMuscle: "Glutes, Quads, Hamstrings", equipment: "Bodyweight" },
        { id: "fwh_4", name: "Dead Bug Core Bracing", sets: "3 Sets", reps: "12 reps", restTime: "40s", targetMuscle: "Abs, Core", equipment: "Bodyweight" }
      ]
    },
    {
      id: "free_wh_day_2",
      dayNumber: 2,
      title: "Day 2: Women's Home Posture & Upper Tone",
      focus: "Upper Body, Back & Arms (Home)",
      duration: "20 min",
      notes: "Light, controlled movements to strengthen shoulders, arms, and spinal posture.",
      exercises: [
        { id: "fwh_5", name: "Incline or Knee Push-Ups", sets: "3 Sets", reps: "10-12 reps", restTime: "45s", targetMuscle: "Chest, Shoulders, Triceps", equipment: "Bodyweight" },
        { id: "fwh_6", name: "Bird-Dog Hold", sets: "3 Sets", reps: "10/side", restTime: "40s", targetMuscle: "Lower Back, Core, Glutes", equipment: "Bodyweight" },
        { id: "fwh_7", name: "Superman Back Extensions", sets: "3 Sets", reps: "12-15 reps", restTime: "40s", targetMuscle: "Upper Back, Lower Back", equipment: "Bodyweight" },
        { id: "fwh_8", name: "Forearm Plank Hold", sets: "3 Sets", reps: "30-40 sec", restTime: "45s", targetMuscle: "Core, Abs", equipment: "Bodyweight" }
      ]
    },
    {
      id: "free_wh_day_3",
      dayNumber: 3,
      title: "Day 3: Women's Home Tone & Energy Flow",
      focus: "Full Body & Low-Impact Cardio (Home)",
      duration: "25 min",
      notes: "Steady low-impact pace to elevate heart rate, build stamina, and stay mobile.",
      exercises: [
        { id: "fwh_9", name: "Jumping Jacks", sets: "3 Sets", reps: "40 sec", restTime: "30s", targetMuscle: "Full Body", equipment: "Bodyweight" },
        { id: "fwh_10", name: "Standing Calf Raises", sets: "3 Sets", reps: "20 reps", restTime: "30s", targetMuscle: "Calves", equipment: "Bodyweight" },
        { id: "fwh_11", name: "Controlled Mountain Climbers", sets: "3 Sets", reps: "30 sec", restTime: "45s", targetMuscle: "Abs, Core", equipment: "Bodyweight" },
        { id: "fwh_12", name: "Cat-Cow Thoracic Mobility", sets: "2 Sets", reps: "60 sec", restTime: "30s", targetMuscle: "Lower Back, Upper Back", equipment: "Mat / Bodyweight" }
      ]
    }
  ],
  women_gym: [
    {
      id: "free_wg_day_1",
      dayNumber: 1,
      title: "Day 1: Women's Gym Glute & Lower Sculpt",
      focus: "Glutes, Hamstrings & Legs (Gym)",
      duration: "35 min",
      notes: "Foundational gym sculpting built around smooth tempo and strong glute lockouts.",
      exercises: [
        { id: "fwg_1", name: "Dumbbell Hip Thrust", sets: "3 Sets", reps: "12-15 reps", restTime: "60s", targetMuscle: "Glutes, Hamstrings", equipment: "Dumbbell, Bench" },
        { id: "fwg_2", name: "Goblet Squat", sets: "3 Sets", reps: "12 reps", restTime: "60s", targetMuscle: "Quads, Glutes", equipment: "Dumbbell" },
        { id: "fwg_3", name: "Dumbbell Romanian Deadlift", sets: "3 Sets", reps: "12 reps", restTime: "60s", targetMuscle: "Hamstrings, Glutes", equipment: "Dumbbells" },
        { id: "fwg_4", name: "Cable Glute Kickbacks", sets: "3 Sets", reps: "12/leg", restTime: "45s", targetMuscle: "Glutes", equipment: "Cable Machine" }
      ]
    },
    {
      id: "free_wg_day_2",
      dayNumber: 2,
      title: "Day 2: Women's Gym Upper Posture & Arms",
      focus: "Back, Shoulders & Arms (Gym)",
      duration: "30 min",
      notes: "Focus on pulling shoulder blades back and down for clean upright posture.",
      exercises: [
        { id: "fwg_5", name: "Lat Pulldown", sets: "3 Sets", reps: "12 reps", restTime: "60s", targetMuscle: "Lats, Upper Back", equipment: "Cable Machine" },
        { id: "fwg_6", name: "Seated Cable Row", sets: "3 Sets", reps: "12 reps", restTime: "60s", targetMuscle: "Upper Back, Biceps", equipment: "Cable Machine" },
        { id: "fwg_7", name: "Dumbbell Lateral Raise", sets: "3 Sets", reps: "12-15 reps", restTime: "45s", targetMuscle: "Shoulders", equipment: "Dumbbells" },
        { id: "fwg_8", name: "Cable Tricep Pushdown", sets: "3 Sets", reps: "12 reps", restTime: "45s", targetMuscle: "Triceps", equipment: "Cable Machine" }
      ]
    },
    {
      id: "free_wg_day_3",
      dayNumber: 3,
      title: "Day 3: Women's Gym Core & Full-Body Tone",
      focus: "Legs, Core & Conditioning (Gym)",
      duration: "30 min",
      notes: "Finish strong with balanced lower-body stability and focused core control.",
      exercises: [
        { id: "fwg_9", name: "Dumbbell Walking Lunges", sets: "3 Sets", reps: "10/leg", restTime: "60s", targetMuscle: "Glutes, Quads", equipment: "Dumbbells" },
        { id: "fwg_10", name: "Dumbbell Chest Press", sets: "3 Sets", reps: "12 reps", restTime: "60s", targetMuscle: "Chest, Shoulders", equipment: "Dumbbells, Bench" },
        { id: "fwg_11", name: "Cable Woodchoppers", sets: "3 Sets", reps: "12/side", restTime: "45s", targetMuscle: "Obliques, Core", equipment: "Cable Machine" },
        { id: "fwg_12", name: "Forearm Plank Hold", sets: "3 Sets", reps: "40 sec", restTime: "45s", targetMuscle: "Abs, Core", equipment: "Mat" }
      ]
    }
  ]
};

export const CORE_PROGRAM_CATALOG_UI: ProgramCatalogEntry[] = [
  {
    id: "immortal_90",
    programId: "immortal_90",
    progressKey: "90_day_immortal",
    title: "Immortal 90-Day Challenge",
    shortDescription: "Flagship 90-day hypertrophy, strength and performance challenge.",
    description:
      "Flagship 90-day hypertrophy, strength and performance challenge. Structured strength splits, progressive overload, and guided daily workouts.",
    duration: "90 Days",
    totalDays: 90,
    difficulty: "All Levels",
    category: "Elite Transformation",
    environment: "gym",
    audience: "Male",
    isPremium: true,
    published: true,
    sortOrder: 1,
    thumbnailUrl: "/assets/programs/immortal-90-day.jpg",
    heroImageUrl: "/assets/programs/immortal-90-day.jpg",
    routeView: "immortal-90",
    isCoreFlagship: true,
    catalogGroup: "challenge",
  },
  {
    id: "home_180",
    programId: "home_180",
    progressKey: "home_180",
    title: "180 Day Home Workout Challenge",
    shortDescription: "Structured bodyweight training and home fitness progression.",
    description:
      "Structured bodyweight training and home fitness progression. Train from home with zero equipment required across progressive 6-month cycles.",
    duration: "180 Days",
    totalDays: 180,
    difficulty: "Beginner–Advanced",
    category: "Home Bodyweight",
    environment: "home",
    audience: "Everyone",
    isPremium: true,
    published: true,
    sortOrder: 2,
    thumbnailUrl: "/assets/programs/home-workout-180-day.jpg",
    heroImageUrl: "/assets/programs/home-workout-180-day.jpg",
    routeView: "home-workout-challenge",
    isCoreFlagship: true,
    catalogGroup: "challenge",
  },
  {
    id: "women_confidence",
    programId: "women_confidence",
    progressKey: "women_confidence",
    title: "Women Confidence Program",
    shortDescription: "Progressive strength and fitness training for women.",
    description:
      "Progressive strength and fitness training for women. Sculpt lower-body power, posture, and sustainable athletic confidence step by step.",
    duration: "180 Days",
    totalDays: 180,
    difficulty: "All Levels",
    category: "Gym",
    environment: "gym",
    audience: "Female",
    isPremium: true,
    published: true,
    sortOrder: 3,
    thumbnailUrl: "/assets/programs/women-confidence.jpg",
    heroImageUrl: "/assets/programs/women-confidence.jpg",
    routeView: "women-confidence",
    isCoreFlagship: true,
    catalogGroup: "challenge",
  },
  {
    id: "belly_fat_shred",
    programId: "belly_fat_shred",
    progressKey: "belly_fat_shred",
    title: "Belly Fat Shred System",
    shortDescription: "Structured core training and cardiovascular fitness program.",
    description:
      "Structured core training and cardiovascular fitness program. Combine targeted core circuits, metabolic conditioning, and daily nutrition discipline.",
    duration: "150 Days",
    totalDays: 150,
    difficulty: "Intermediate",
    category: "Core & Conditioning",
    environment: "both",
    audience: "Everyone",
    isPremium: true,
    published: true,
    sortOrder: 4,
    thumbnailUrl: "/assets/programs/belly-fat-shred.jpg",
    heroImageUrl: "/assets/programs/belly-fat-shred.jpg",
    routeView: "belly-fat-shred",
    isCoreFlagship: true,
    catalogGroup: "challenge",
  },
  {
    id: "hybrid_warrior_180",
    programId: "hybrid_warrior_180",
    progressKey: "hybrid_warrior_180",
    title: "Hybrid Warrior 180",
    shortDescription: "180-day Boxing, Strength, Calisthenics & Conditioning challenge.",
    description:
      "180-day multi-discipline combat & strength challenge combining boxing drills, compound strength, calisthenics progressions, and metabolic conditioning.",
    duration: "180 Days",
    totalDays: 180,
    difficulty: "All Levels",
    category: "Combat & Hybrid Athlete",
    environment: "gym",
    audience: "Male",
    isPremium: true,
    published: true,
    sortOrder: 5,
    thumbnailUrl: "/assets/programs/hybrid-warrior-180.jpg",
    heroImageUrl: "/assets/programs/hybrid-warrior-180.jpg",
    routeView: "hybrid-warrior-180",
    isCoreFlagship: true,
    catalogGroup: "challenge",
  },
  {
    id: "challenge_slot_6",
    programId: "challenge_slot_6",
    progressKey: "challenge_slot_6",
    title: "Challenge Slot 6",
    shortDescription: "",
    description: "",
    duration: "30 Days",
    totalDays: 30,
    difficulty: "All Levels",
    category: "Custom Challenge",
    environment: "both",
    isPremium: true,
    published: false,
    sortOrder: 6,
    thumbnailUrl: "/assets/programs/programs-academy.jpg",
    heroImageUrl: "/assets/programs/programs-academy.jpg",
    routeView: "custom-program:challenge_slot_6",
    isCoreFlagship: false,
    catalogGroup: "challenge",
    customWorkouts: [],
  },
  {
    id: "lifestyle_academy",
    programId: "lifestyle_academy",
    progressKey: "lifestyle_academy",
    title: "Programs & Academy",
    shortDescription: "Structured workout programs, training plans and fitness education.",
    description:
      "Structured workout programs, training plans and fitness education. Master technique fundamentals, joint longevity, and sustainable weekly training.",
    duration: "12 Weeks",
    totalDays: 84,
    difficulty: "All Levels",
    category: "Education & Technique",
    environment: "both",
    audience: "Everyone",
    isPremium: true,
    published: true,
    sortOrder: 99,
    thumbnailUrl: "/assets/programs/programs-academy.jpg",
    heroImageUrl: "/assets/programs/programs-academy.jpg",
    routeView: "lifestyle-academy",
    isCoreFlagship: true,
    catalogGroup: "academy",
  },
  {
    id: "posture_vitality",
    programId: "posture_vitality",
    progressKey: "posture_vitality",
    title: "Posture Correction Challenge",
    shortDescription: "Spinal decompression, shoulder alignment, and desk posture restoration.",
    description:
      "Structured 30-day corrective mobility and deep-core alignment protocol engineered for spinal decompression, joint longevity, and upright posture.",
    duration: "30-Day Cycle",
    totalDays: 30,
    difficulty: "All Levels",
    category: "Mobility & Recovery",
    environment: "both",
    audience: "Everyone",
    isPremium: true,
    published: true,
    sortOrder: 98,
    thumbnailUrl: "/assets/programs/home-workout-180-day.jpg",
    heroImageUrl: "/assets/programs/home-workout-180-day.jpg",
    routeView: "posture-vitality",
    isCoreFlagship: true,
    catalogGroup: "academy",
  },
  {
    id: "free_foundation_workout",
    programId: "free_foundation_workout",
    progressKey: "free_foundation_workout",
    title: "Free Foundation Workout",
    shortDescription: "Complimentary Home & Gym workouts tailored for Men and Women.",
    description:
      "Start building consistency with dedicated Men & Women free workouts structured separately for Home bodyweight training and Gym equipment.",
    duration: "7-Day Cycle",
    totalDays: 7,
    difficulty: "Beginner",
    category: "Free Foundation",
    environment: "both",
    audience: "Everyone",
    isPremium: false,
    published: true,
    sortOrder: 100,
    thumbnailUrl: "/assets/programs/belly-fat-shred.jpg",
    heroImageUrl: "/assets/programs/belly-fat-shred.jpg",
    routeView: "free-workout",
    isCoreFlagship: false,
    catalogGroup: "academy",
    customWorkouts: FREE_FOUNDATION_TRACK_WORKOUTS.men_home,
  },
];

export const FREE_FOUNDATION_PROGRAM: ProgramCatalogEntry =
  CORE_PROGRAM_CATALOG_UI.find((p) => p.id === "free_foundation_workout")!;

const CORE_ALIAS_MAP: Record<string, string> = {
  "90_day_immortal": "immortal_90",
  "immortal_90": "immortal_90",
  "immortal-90": "immortal_90",
  "immortal": "immortal_90",
  "home_180": "home_180",
  "home_workout_challenge": "home_180",
  "home-workout-challenge": "home_180",
  "home_180_women": "home_180",
  "women_confidence": "women_confidence",
  "women-confidence": "women_confidence",
  "belly_fat_shred": "belly_fat_shred",
  "belly-fat-shred": "belly_fat_shred",
  "hybrid_warrior_180": "hybrid_warrior_180",
  "hybrid-warrior-180": "hybrid_warrior_180",
  "hybrid_warrior": "hybrid_warrior_180",
  "challenge_slot_6": "challenge_slot_6",
  "challenge-slot-6": "challenge_slot_6",
  "slot_6": "challenge_slot_6",
  "lifestyle_academy": "lifestyle_academy",
  "lifestyle-academy": "lifestyle_academy",
  "programs_academy": "lifestyle_academy",
  "posture_vitality": "posture_vitality",
  "posture-vitality": "posture_vitality",
  "posture-correction": "posture_vitality",
  "posture_correction": "posture_vitality",
  "posture-challenge": "posture_vitality",
  "free_foundation_workout": "free_foundation_workout",
  "free-workout": "free_foundation_workout",
};

export function normalizeProgramCatalogKey(rawId?: string): string {
  const key = String(rawId || "").trim().toLowerCase();
  return CORE_ALIAS_MAP[key] || String(rawId || "").trim();
}

export function getCoreProgramCatalogEntry(rawId?: string): ProgramCatalogEntry {
  const normalized = normalizeProgramCatalogKey(rawId);
  return (
    CORE_PROGRAM_CATALOG_UI.find((p) => p.id === normalized || p.programId === normalized) ||
    CORE_PROGRAM_CATALOG_UI[0]
  );
}

/**
 * Returns true if the URL points to an ephemeral local `/assets/sha256_*` backup file
 * that may not survive server restarts / deployments.
 */
export function isEphemeralServerAssetUrl(url?: string | null): boolean {
  const clean = String(url || "").trim();
  return /^\/assets\/sha256_/i.test(clean);
}

const PROGRAM_POSTER_BY_KEY: Record<string, string> = {
  immortal_90: "/assets/programs/immortal-90-day.jpg",
  home_180: "/assets/programs/home-workout-180-day.jpg",
  women_confidence: "/assets/programs/women-confidence.jpg",
  belly_fat_shred: "/assets/programs/belly-fat-shred.jpg",
  hybrid_warrior_180: "/assets/programs/hybrid-warrior-180.jpg",
  lifestyle_academy: "/assets/programs/programs-academy.jpg",
  posture_vitality: "/assets/programs/home-workout-180-day.jpg",
  free_foundation_workout: "/assets/programs/belly-fat-shred.jpg",
};

/**
 * Resolves built-in local poster artwork for programs unless an admin explicitly
 * deleted that image slot in Firestore (marked via thumbnailDeleted / heroImageDeleted).
 */
export function getProgramFallbackArtwork(
  entryOrId?:
    | (Pick<ProgramCatalogEntry, "id" | "programId" | "title" | "category" | "environment" | "audience"> & {
        thumbnailDeleted?: boolean;
        heroImageDeleted?: boolean;
      })
    | string
    | null,
  slot: "thumbnail" | "hero" = "thumbnail"
): string {
  if (!entryOrId) return "";
  if (typeof entryOrId === "object") {
    if (slot === "hero" && entryOrId.heroImageDeleted) return "";
    if (slot === "thumbnail" && entryOrId.thumbnailDeleted) return "";
  }
  const rawId = typeof entryOrId === "string" ? entryOrId : entryOrId.id || entryOrId.programId || "";
  const norm = normalizeProgramCatalogKey(rawId);
  if (PROGRAM_POSTER_BY_KEY[norm]) return PROGRAM_POSTER_BY_KEY[norm];

  const metaText =
    typeof entryOrId === "object"
      ? `${entryOrId.title || ""} ${entryOrId.category || ""} ${entryOrId.environment || ""} ${entryOrId.audience || ""}`.toLowerCase()
      : String(entryOrId).toLowerCase();
  if (/women|female|glute|confidence/.test(metaText)) return "/assets/programs/women-confidence.jpg";
  if (/home|bodyweight|posture|mobility/.test(metaText)) return "/assets/programs/home-workout-180-day.jpg";
  if (/hybrid|combat|boxing|warrior/.test(metaText)) return "/assets/programs/hybrid-warrior-180.jpg";
  if (/belly|shred|cardio|core|free/.test(metaText)) return "/assets/programs/belly-fat-shred.jpg";
  return "/assets/programs/programs-academy.jpg";
}
