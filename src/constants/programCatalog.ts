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
  isPremium: boolean;
  published: boolean;
  sortOrder: number;
  thumbnailUrl: string;
  heroImageUrl: string;
  routeView: string;
  isCoreFlagship: boolean;
  catalogGroup?: "challenge" | "academy";
  customWorkouts?: any[];
  updatedAt?: string;
}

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
    category: "Strength & Tone",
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
    isPremium: true,
    published: false,
    sortOrder: 6,
    thumbnailUrl: "",
    heroImageUrl: "",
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
    id: "free_foundation_workout",
    programId: "free_foundation_workout",
    progressKey: "free_foundation_workout",
    title: "Free Foundation Workout",
    shortDescription: "Complimentary full-body bodyweight sessions open to every member.",
    description:
      "Start building consistency with guided bodyweight sessions engineered for zero-equipment home or outdoor training.",
    duration: "7-Day Cycle",
    totalDays: 7,
    difficulty: "Beginner",
    category: "Free Bodyweight Foundation",
    isPremium: false,
    published: true,
    sortOrder: 100,
    thumbnailUrl: "/assets/programs/home-workout-180-day.jpg",
    heroImageUrl: "/assets/programs/home-workout-180-day.jpg",
    routeView: "free-workout",
    isCoreFlagship: false,
    catalogGroup: "academy",
    customWorkouts: [
      {
        id: "free_day_1",
        dayNumber: 1,
        title: "Day 1: Full-Body Bodyweight Ignition",
        focus: "Full Body & Core",
        duration: "25 min",
        notes: "Focus on clean form and steady breathing throughout every rep.",
        exercises: [
          { id: "free_ex_jumping_jacks", name: "Jumping Jacks", sets: "3 Sets", reps: "40 sec", restTime: "30s", targetMuscle: "Full Body" },
          { id: "free_ex_bodyweight_squats", name: "Bodyweight Squats", sets: "3 Sets", reps: "15 reps", restTime: "45s", targetMuscle: "Legs" },
          { id: "free_ex_pushups", name: "Incline or Knee Push-Ups", sets: "3 Sets", reps: "10-12 reps", restTime: "45s", targetMuscle: "Chest" },
          { id: "free_ex_plank", name: "Forearm Plank Hold", sets: "3 Sets", reps: "30 sec", restTime: "45s", targetMuscle: "Core" }
        ]
      },
      {
        id: "free_day_2",
        dayNumber: 2,
        title: "Day 2: Mobility & Core Control",
        focus: "Core & Posture",
        duration: "20 min",
        notes: "Pair this session with a 20-minute outdoor brisk walk in the Cardio Center.",
        exercises: [
          { id: "free_ex_glute_bridge", name: "Glute Bridges", sets: "3 Sets", reps: "15 reps", restTime: "40s", targetMuscle: "Glutes" },
          { id: "free_ex_bird_dog", name: "Bird-Dog Hold", sets: "3 Sets", reps: "10/side", restTime: "40s", targetMuscle: "Back" },
          { id: "free_ex_dead_bug", name: "Dead Bug Core Bracing", sets: "3 Sets", reps: "12 reps", restTime: "40s", targetMuscle: "Abs" },
          { id: "free_ex_cat_cow", name: "Cat-Cow Thoracic Mobility", sets: "2 Sets", reps: "60 sec", restTime: "30s", targetMuscle: "Mobility" }
        ]
      },
      {
        id: "free_day_3",
        dayNumber: 3,
        title: "Day 3: Lower Body & Stamina Builder",
        focus: "Legs & Conditioning",
        duration: "25 min",
        notes: "Keep your chest lifted and control every descent.",
        exercises: [
          { id: "free_ex_reverse_lunge", name: "Alternating Reverse Lunges", sets: "3 Sets", reps: "10/leg", restTime: "45s", targetMuscle: "Legs" },
          { id: "free_ex_calf_raises", name: "Standing Calf Raises", sets: "3 Sets", reps: "20 reps", restTime: "30s", targetMuscle: "Calves" },
          { id: "free_ex_mountain_climbers", name: "Controlled Mountain Climbers", sets: "3 Sets", reps: "30 sec", restTime: "45s", targetMuscle: "Core" }
        ]
      }
    ],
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
