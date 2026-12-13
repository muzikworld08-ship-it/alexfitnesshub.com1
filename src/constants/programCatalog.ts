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
    isPremium: false,
    published: true,
    sortOrder: 2,
    thumbnailUrl: "/assets/programs/home-workout-180-day.jpg",
    heroImageUrl: "/assets/programs/home-workout-180-day.jpg",
    routeView: "home-workout-challenge",
    isCoreFlagship: true,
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
    isPremium: false,
    published: true,
    sortOrder: 3,
    thumbnailUrl: "/assets/programs/women-confidence.jpg",
    heroImageUrl: "/assets/programs/women-confidence.jpg",
    routeView: "women-confidence",
    isCoreFlagship: true,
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
    isPremium: false,
    published: true,
    sortOrder: 5,
    thumbnailUrl: "/assets/programs/programs-academy.jpg",
    heroImageUrl: "/assets/programs/programs-academy.jpg",
    routeView: "lifestyle-academy",
    isCoreFlagship: true,
  },
];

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
  "lifestyle_academy": "lifestyle_academy",
  "lifestyle-academy": "lifestyle_academy",
  "programs_academy": "lifestyle_academy",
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
