import { CANONICAL_EXERCISES } from "./canonicalExercises";

export interface Exercise {
  id: string;
  name: string;
  muscleGroups: string[];
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  instructions: string[];
  formInstructions?: string;
  equipment: string[];
  category: string;
  categories: string[];
  commonMistakes?: string[];
  safetyTips?: string[];
  alternativeExercises?: string[];
  progressionVariations?: string[];
  isPremium: boolean;
  isCustom?: boolean;
  youtubeVideoId?: string;
  
  // Real Biomechanical coaching fields
  startingPosition?: string;
  movementExecution?: string;
  finishingPosition?: string;
  regressionVariations?: string[];
  musclesWorked?: string[];
  gifUrl: string; // HD professional fitness loop / video url
  maleGifUrl?: string;
  femaleGifUrl?: string;
  maleMediaType?: "image" | "video";
  femaleMediaType?: "image" | "video";
  customMediaType?: "image" | "video";
  customMediaUrl?: string;
  description?: string;
  imageUrl?: string;
  duration?: string;
  tags?: string[];

  // Detailed Coaching Parameters
  breathingInstructions?: string;
  recommendedSetsReps?: string;
  benefits?: string[];
  trainingRecommendations?: string;

  // Curated Refactoring Fields
  bodyPart?: string;
  recommendedSets?: string;
  recommendedReps?: string;
  restTime?: string;
  restSeconds?: number;
  caloriesBurned?: number;
  trainerTips?: string;
  safetyNotes?: string;
  variations?: string[];

  // ALEXFITNESSHUB Intelligent Program Categorization & Classification
  secondaryMuscles?: string[];
  exerciseType?: string;
  genderSuitability?: "Unisex" | "Women" | "Men";
  locationSuitability?: "Gym" | "Home" | "Both";
  goals?: string[];
  programAssignments?: string[];
  womenCategories?: string[];
  homeCategories?: string[];
  durationMinutes?: number;

  // Duplicate prevention & lifecycle metadata
  gifHash?: string;
  sha256?: string;
  isSaving?: boolean;
  isHidden?: boolean;
  hidden?: boolean;
  isArchived?: boolean;
  archived?: boolean;
  isDeleted?: boolean;
  deleted?: boolean;
  isGenerated?: boolean;
  generated?: boolean;
  status?: string;
  source?: string;
}

import { resolveAuthenticExercise } from "./authoritativeExerciseMap";

export function resolveGenderExerciseMedia(
  exercise: {
    maleGifUrl?: string;
    femaleGifUrl?: string;
    maleMediaType?: "image" | "video";
    femaleMediaType?: "image" | "video";
    customMediaUrl?: string;
    gifUrl?: string;
    imageUrl?: string;
    customMediaType?: "image" | "video";
  } | null | undefined,
  gender?: string | null
): { url: string; mediaType: "image" | "video"; variant: "male" | "female" | "default" } {
  if (!exercise) return { url: "", mediaType: "image", variant: "default" };
  const norm = String(gender || "").trim().toLowerCase();
  const maleUrl = String(exercise.maleGifUrl || "").trim();
  const femaleUrl = String(exercise.femaleGifUrl || "").trim();
  const fallbackUrl = String(exercise.customMediaUrl || exercise.gifUrl || exercise.imageUrl || "").trim();
  const fallbackType: "image" | "video" = exercise.customMediaType === "video" ? "video" : "image";

  if ((norm === "female" || norm === "woman" || norm === "women") && femaleUrl) {
    return {
      url: femaleUrl,
      mediaType: exercise.femaleMediaType === "video" ? "video" : fallbackType,
      variant: "female"
    };
  }
  if ((norm === "male" || norm === "man" || norm === "men") && maleUrl) {
    return {
      url: maleUrl,
      mediaType: exercise.maleMediaType === "video" ? "video" : fallbackType,
      variant: "male"
    };
  }
  return {
    url: fallbackUrl || maleUrl || femaleUrl,
    mediaType: fallbackType,
    variant: "default"
  };
}

export function getExerciseGifUrl(name: string = "", category: string = "", _usedGifs?: Set<string>): string {
  if (!name) return "";
  const auth = resolveAuthenticExercise(name, "", category);
  return auth?.gifUrl || "";
}

export interface Program {
  id: string;
  name: string;
  category: "Home Workout Programs" | "Men's Programs" | "Women's Programs" | "Calisthenics Programs" | "Training Styles";
  description: string;
  duration: string;
  difficulty: "Beginner" | "Intermediate" | "Advanced";
  searchTags: string[];
  imageUrl: string;
  isPremium: boolean;
  schedule: {
    day: string;
    focus: string;
    exercises: string[]; // exercise names or IDs
    mealPlan?: string;  // Shred, Bulk, or Lean meal plans
  }[];
}

export const BACKUP_EXERCISE_MEDIA = {
  chest: "",
  back: "",
  shoulders: "",
  arms: "",
  core: "",
  legs: "",
  neck: "",
  cardio: "",
  mobility: ""
};

export const REAL_EXERCISE_MEDIA = {
  chest: "",
  back: "",
  shoulders: "",
  arms: "",
  core: "",
  legs: "",
  neck: "",
  cardio: "",
  mobility: ""
};

export function determineCategories(
  name: string,
  primary: string = "",
  secondary: string[] = [],
  equipment: string[] = [],
  difficulty: string = "Intermediate",
  originalCategories: string[] = []
): string[] {
  const cats: string[] = [];
  const nameL = (name || "").toLowerCase();
  const primaryL = (primary || "").toLowerCase();
  const secondaryL = (secondary || []).map(s => s.toLowerCase());
  const allMuscles = [primaryL, ...secondaryL];

  // Chest
  if (
    allMuscles.some(m => m.includes("chest") || m.includes("pectoral")) ||
    nameL.includes("bench press") ||
    nameL.includes("chest press") ||
    nameL.includes("pushup") ||
    nameL.includes("push up") ||
    nameL.includes("pec deck") ||
    nameL.includes("crossover") ||
    (nameL.includes("fly") && !nameL.includes("rear delt")) ||
    (nameL.includes("dip") && (nameL.includes("chest") || nameL === "dips"))
  ) {
    cats.push("Chest");
  }

  // Back & Lats
  if (
    allMuscles.some(m => m.includes("back") || m.includes("lat") || m.includes("traps") || m.includes("rhomboid")) ||
    (nameL.includes("row") && !nameL.includes("upright row") && !nameL.includes("rowing machine")) ||
    nameL.includes("pullup") ||
    nameL.includes("pull-up") ||
    nameL.includes("pull up") ||
    nameL.includes("pulldown") ||
    nameL.includes("deadlift") ||
    nameL.includes("latissimus")
  ) {
    cats.push("Back");
  }

  // Shoulders / Deltoids
  if (
    allMuscles.some(m => m.includes("shoulder") || m.includes("delt") || m.includes("trapezius")) ||
    nameL.includes("overhead press") ||
    nameL.includes("shoulder press") ||
    nameL.includes("military press") ||
    nameL.includes("arnold press") ||
    nameL.includes("lateral raise") ||
    nameL.includes("front raise") ||
    nameL.includes("rear delt") ||
    nameL.includes("face pull") ||
    nameL.includes("shrug")
  ) {
    cats.push("Shoulders");
  }

  // Biceps
  if (
    allMuscles.some(m => m.includes("bicep")) ||
    (nameL.includes("curl") && !nameL.includes("leg curl") && !nameL.includes("hamstring") && !nameL.includes("wrist"))
  ) {
    cats.push("Biceps");
  }

  // Triceps
  if (
    allMuscles.some(m => m.includes("tricep")) ||
    nameL.includes("pushdown") ||
    nameL.includes("skull crusher") ||
    nameL.includes("kickback") ||
    (nameL.includes("dip") && !nameL.includes("hip dip")) ||
    nameL.includes("close grip bench")
  ) {
    cats.push("Triceps");
  }

  // Legs, Quads, Hamstrings, Glutes, Calves
  if (
    allMuscles.some(m => m.includes("leg") || m.includes("quad") || m.includes("hamstring") || m.includes("glute") || m.includes("calf") || m.includes("calves")) ||
    nameL.includes("squat") ||
    nameL.includes("lunge") ||
    nameL.includes("leg press") ||
    nameL.includes("leg curl") ||
    nameL.includes("leg extension") ||
    nameL.includes("hip thrust") ||
    nameL.includes("glute bridge") ||
    nameL.includes("calf raise")
  ) {
    cats.push("Legs");
  }

  // Core & Abs
  if (
    allMuscles.some(m => m.includes("core") || m.includes("abs") || m.includes("oblique")) ||
    nameL.includes("plank") ||
    nameL.includes("crunch") ||
    nameL.includes("sit up") ||
    nameL.includes("situp") ||
    nameL.includes("leg raise") ||
    nameL.includes("russian twist") ||
    nameL.includes("dead bug")
  ) {
    cats.push("Core");
    cats.push("Abs");
  }

  // Cardio
  if (
    allMuscles.some(m => m.includes("cardio")) ||
    nameL.includes("run") ||
    nameL.includes("sprint") ||
    nameL.includes("walk") ||
    nameL.includes("jump rope") ||
    nameL.includes("hiit") ||
    nameL.includes("burpee") ||
    nameL.includes("jumping jack") ||
    nameL.includes("mountain climber")
  ) {
    cats.push("Cardio");
  }

  // Mobility
  if (
    allMuscles.some(m => m.includes("mobility") || m.includes("stretch")) ||
    nameL.includes("stretch") ||
    nameL.includes("mobility") ||
    nameL.includes("warmup") ||
    nameL.includes("warm up") ||
    nameL.includes("cooldown") ||
    nameL.includes("recovery")
  ) {
    cats.push("Mobility");
  }

  // Include difficulty
  if (difficulty) cats.push(difficulty);

  // Maintain original categories if present
  originalCategories.forEach(c => {
    if (c && !cats.includes(c)) cats.push(c);
  });

  return Array.from(new Set(cats));
}

// Authentic Canonical Baseline Exercise Pool:
// Admin modifications and additions in fit_exercises take precedence.
export const EXERCISES: Exercise[] = CANONICAL_EXERCISES;

export const PROGRAMS: Program[] = [
  {
    id: "immortal_90",
    name: "90 Immortal Challenge",
    category: "Men's Programs",
    description: "Designed specifically for men. Strict 7-day cyclical split repeating continuously across all 90 days with heavy compound lifts, sarcoplasmic volume, and dedicated cardio.",
    duration: "90 Days",
    difficulty: "Advanced",
    searchTags: ["immortal", "hypertrophy", "muscle building", "chest", "back", "legs"],
    imageUrl: "/assets/programs/immortal-90-day.jpg",
    isPremium: true,
    schedule: [
      { day: "Day 1", focus: "Monday: Push (Chest, shoulders and triceps)", exercises: ["Barbell Flat Bench Press", "Incline Dumbbell Bench Press", "Incline Barbell Bench Press", "Dumbbell Overhead Shoulder Press", "Standing Dumbbell Lateral Raises"] },
      { day: "Day 2", focus: "Tuesday: Pull (Back, rear delts and biceps)", exercises: ["Barbell Bent-Over Row", "Lat Pulldown (Wide Grip)", "Seated Cable Row", "Bodyweight Pull-Ups", "Standing Dumbbell Biceps Curls", "Incline Dumbbell Hammer Curls"] },
      { day: "Day 3", focus: "Wednesday: Legs + Core (Quads, hamstrings, glutes, calves and abs)", exercises: ["Barbell Back Squat", "Romanian Deadlift (RDL)", "Dumbbell Walking Lunges", "45-Degree Leg Press Machine", "Standing Calf Raises", "Isometric Forearm Plank", "Hanging Knee / Leg Raises"] },
      { day: "Day 4", focus: "Thursday: Cardio + Mobility (Running, conditioning and mobility)", exercises: ["5 to 10 KM Aerobic Running or Walking", "Downward Dog to Cobra Flow", "Cat-Cow Dynamic Spine Flow", "World's Greatest Thoracic Stretch", "Child's Pose Deep Breathing Reset"] },
      { day: "Day 5", focus: "Friday: Upper Body (Chest, back, shoulders and arms)", exercises: ["Incline Dumbbell Bench Press", "Barbell Bent-Over Row", "Barbell Flat Bench Press", "Lat Pulldown (Wide Grip)", "Standing Dumbbell Lateral Raises", "Standing Dumbbell Biceps Curls", "Triceps Cable Rope Pushdown"] },
      { day: "Day 6", focus: "Saturday: Athletic Conditioning + Core (Functional movements, conditioning and abdominal work)", exercises: ["Full Body Conditioning Burpees", "High-Tempo Mountain Climbers", "Seated Russian Twists", "Bicycle Crunches", "Isometric Forearm Plank", "Bodyweight Deep Air Squats"] },
      { day: "Day 7", focus: "Sunday: Recovery (Recovery & System Reset)", exercises: ["Child's Pose Deep Breathing Reset", "Cat-Cow Dynamic Spine Flow", "Supine Figure-4 Glute Stretch", "Standing Quadriceps & Hip Stretch", "Downward Dog to Cobra Flow"] }
    ]
  },
  {
    id: "women_confidence",
    name: "180 Women Confidence Challenge",
    category: "Women's Programs",
    description: "Designed for women. Continuous 7-day split repeating across 180 days: glute shaping, posture correction, waist sculpting, and toned athletic curves.",
    duration: "180 Days",
    difficulty: "Intermediate",
    searchTags: ["women", "glutes", "confidence", "toning", "curves", "sculpt"],
    imageUrl: "/assets/programs/women-confidence.jpg",
    isPremium: true,
    schedule: [
      { day: "Day 1", focus: "Monday: Glutes + Hamstrings", exercises: ["Supine Kinetic Glute Bridges", "Bodyweight Dynamic Walking Lunges", "Bodyweight Deep Air Squats", "Bodyweight Bulgarian Split Squats", "Supine Figure-4 Glute Stretch"] },
      { day: "Day 2", focus: "Tuesday: Upper Body + Core", exercises: ["Incline Calisthenic Push-Ups", "Chair / Bench Triceps Dips", "Isometric Forearm Plank", "Bicycle Crunches", "Cat-Cow Dynamic Spine Flow"] },
      { day: "Day 3", focus: "Wednesday: Quads + Glutes", exercises: ["Bodyweight Deep Air Squats", "Isometric Quad Wall Sit", "Supine Kinetic Glute Bridges", "Standing Bodyweight Calf Raises", "Standing Quadriceps & Hip Stretch"] },
      { day: "Day 4", focus: "Thursday: Cardio + Core + Mobility", exercises: ["5 to 10 KM Aerobic Running or Walking", "High-Tempo Mountain Climbers", "Isometric Forearm Plank", "Child's Pose Deep Breathing Reset"] },
      { day: "Day 5", focus: "Friday: Glutes + Full Lower Body", exercises: ["Supine Kinetic Glute Bridges", "Bodyweight Dynamic Walking Lunges", "Bodyweight Deep Air Squats", "Bodyweight Bulgarian Split Squats", "Supine Figure-4 Glute Stretch"] },
      { day: "Day 6", focus: "Saturday: Full Body Conditioning", exercises: ["Full Body Conditioning Burpees", "High-Tempo Mountain Climbers", "Bicycle Crunches", "Isometric Forearm Plank"] },
      { day: "Day 7", focus: "Sunday: Recovery & Restorative Stretches", exercises: ["Child's Pose Deep Breathing Reset", "Cat-Cow Dynamic Spine Flow", "Supine Figure-4 Glute Stretch", "Standing Quadriceps & Hip Stretch"] }
    ]
  },
  {
    id: "belly_fat_shred",
    name: "5-Month Belly Fat Shred System",
    category: "Home Workout Programs",
    description: "Continuous 7-day repeating split designed to incinerate visceral belly fat, tone the core, and elevate metabolic conditioning across 140 days.",
    duration: "140 Days",
    difficulty: "Beginner",
    searchTags: ["belly fat", "shred", "core", "abs", "fat loss", "cardio"],
    imageUrl: "/assets/programs/belly-fat-shred.jpg",
    isPremium: true,
    schedule: [
      { day: "Day 1", focus: "Monday: Full Body + Core", exercises: ["Isometric Forearm Plank", "Bicycle Crunches", "Bodyweight Deep Air Squats", "Strict Calisthenic Push-Ups", "High-Tempo Mountain Climbers"] },
      { day: "Day 2", focus: "Tuesday: Cardio + Abs", exercises: ["5 to 10 KM Aerobic Running or Walking", "Seated Russian Twists", "Bicycle Crunches", "Isometric Forearm Plank"] },
      { day: "Day 3", focus: "Wednesday: Full Body Strength", exercises: ["Bodyweight Deep Air Squats", "Strict Calisthenic Push-Ups", "Chair / Bench Triceps Dips", "Bodyweight Dynamic Walking Lunges", "Isometric Forearm Plank"] },
      { day: "Day 4", focus: "Thursday: Cardio + Core", exercises: ["High-Tempo Mountain Climbers", "Seated Russian Twists", "Bicycle Crunches", "Isometric Forearm Plank", "5 to 10 KM Aerobic Running or Walking"] },
      { day: "Day 5", focus: "Friday: Full Body Conditioning", exercises: ["Full Body Conditioning Burpees", "High-Tempo Mountain Climbers", "Bodyweight Deep Air Squats", "Strict Calisthenic Push-Ups"] },
      { day: "Day 6", focus: "Saturday: Walking + Mobility (5-10 KM Brisk Walk)", exercises: ["5 to 10 KM Aerobic Running or Walking", "Downward Dog to Cobra Flow", "Cat-Cow Dynamic Spine Flow", "Standing Quadriceps & Hip Stretch"] },
      { day: "Day 7", focus: "Sunday: Recovery & Parasympathetic Reset", exercises: ["Child's Pose Deep Breathing Reset", "Cat-Cow Dynamic Spine Flow", "Supine Figure-4 Glute Stretch", "Downward Dog to Cobra Flow"] }
    ]
  },
  {
    id: "home_180",
    name: "180 Days Home Workout",
    category: "Home Workout Programs",
    description: "Zero and minimal equipment calisthenics, core armor, and functional conditioning repeating continuously across 180 days with dedicated tracks for Men and Women.",
    duration: "180 Days",
    difficulty: "Beginner",
    searchTags: ["home", "bodyweight", "calisthenics", "180 days", "no equipment"],
    imageUrl: "/assets/programs/home-workout-180-day.jpg",
    isPremium: false,
    schedule: [
      { day: "Day 1", focus: "Monday: Upper Body Push & Calisthenics", exercises: ["Strict Calisthenic Push-Ups", "Incline Calisthenic Push-Ups", "Decline Upper Chest Push-Ups", "Close-Grip Diamond Push-Ups", "Chair / Bench Triceps Dips"] },
      { day: "Day 2", focus: "Tuesday: Core & Abs Shred", exercises: ["Isometric Forearm Plank", "Bicycle Crunches", "Seated Russian Twists", "High-Tempo Mountain Climbers"] },
      { day: "Day 3", focus: "Wednesday: Lower Body & Legs", exercises: ["Bodyweight Deep Air Squats", "Bodyweight Dynamic Walking Lunges", "Isometric Quad Wall Sit", "Standing Bodyweight Calf Raises", "Supine Kinetic Glute Bridges"] },
      { day: "Day 4", focus: "Thursday: Cardio + Mobility (5-10 KM Run/Walk)", exercises: ["5 to 10 KM Aerobic Running or Walking", "Downward Dog to Cobra Flow", "Cat-Cow Dynamic Spine Flow", "Standing Quadriceps & Hip Stretch"] },
      { day: "Day 5", focus: "Friday: Upper Body Pull & Back", exercises: ["Bodyweight Pull-Ups", "Incline Calisthenic Push-Ups", "Cat-Cow Dynamic Spine Flow", "Downward Dog to Cobra Flow"] },
      { day: "Day 6", focus: "Saturday: Athletic Full Body Conditioning", exercises: ["Full Body Conditioning Burpees", "High-Tempo Mountain Climbers", "Bodyweight Deep Air Squats", "Isometric Forearm Plank"] },
      { day: "Day 7", focus: "Sunday: Recovery & Joint Mobility", exercises: ["Child's Pose Deep Breathing Reset", "Cat-Cow Dynamic Spine Flow", "Supine Figure-4 Glute Stretch", "Standing Quadriceps & Hip Stretch"] }
    ]
  },
  {
    id: "posture_vitality",
    name: "Posture Correction Challenge",
    category: "Training Styles",
    description: "Continuous 7-day cyclical split reversing slouching, forward neck tilt, and lower back tightness with clinical mobility and spinal stabilization.",
    duration: "60 Days",
    difficulty: "Beginner",
    searchTags: ["posture", "mobility", "spine", "vitality", "alignment"],
    imageUrl: "/assets/programs/programs-academy.jpg",
    isPremium: true,
    schedule: [
      { day: "Day 1", focus: "Monday: Upper Back + Shoulder Mobility", exercises: ["Cat-Cow Dynamic Spine Flow", "World's Greatest Thoracic Stretch", "Downward Dog to Cobra Flow", "Child's Pose Deep Breathing Reset"] },
      { day: "Day 2", focus: "Tuesday: Core Stability + Hip Mobility", exercises: ["Isometric Forearm Plank", "Supine Figure-4 Glute Stretch", "Standing Quadriceps & Hip Stretch", "Cat-Cow Dynamic Spine Flow"] },
      { day: "Day 3", focus: "Wednesday: Full Body Posture Training", exercises: ["Cat-Cow Dynamic Spine Flow", "Downward Dog to Cobra Flow", "World's Greatest Thoracic Stretch", "Isometric Forearm Plank"] },
      { day: "Day 4", focus: "Thursday: Recovery Mobility", exercises: ["Child's Pose Deep Breathing Reset", "Standing Quadriceps & Hip Stretch", "Supine Figure-4 Glute Stretch"] },
      { day: "Day 5", focus: "Friday: Upper Back + Core", exercises: ["Cat-Cow Dynamic Spine Flow", "Isometric Forearm Plank", "Downward Dog to Cobra Flow"] },
      { day: "Day 6", focus: "Saturday: Full Body Mobility + Stability", exercises: ["World's Greatest Thoracic Stretch", "Isometric Forearm Plank", "Supine Figure-4 Glute Stretch"] },
      { day: "Day 7", focus: "Sunday: Recovery & Decompression", exercises: ["Child's Pose Deep Breathing Reset", "Cat-Cow Dynamic Spine Flow"] }
    ]
  },
  {
    id: "lifestyle_academy",
    name: "Lifestyle Fitness Academy",
    category: "Training Styles",
    description: "Counteract prolonged sitting and desk work with clinical mobility, brisk walking, and functional strength designed for modern lifestyle athletes.",
    duration: "90 Days",
    difficulty: "Beginner",
    searchTags: ["lifestyle", "desk", "wellness", "longevity", "mobility"],
    imageUrl: "/assets/programs/hybrid-warrior-180.jpg",
    isPremium: false,
    schedule: [
      { day: "Day 1", focus: "Monday: Posture Alignment & Posterior Chain", exercises: ["Cat-Cow Dynamic Spine Flow", "World's Greatest Thoracic Stretch", "Downward Dog to Cobra Flow", "Isometric Forearm Plank"] },
      { day: "Day 2", focus: "Tuesday: Hip Flexor Decompression & Reset", exercises: ["Supine Figure-4 Glute Stretch", "Standing Quadriceps & Hip Stretch", "Isometric Quad Wall Sit"] },
      { day: "Day 3", focus: "Wednesday: Aerobic Circulation & Brisk Walking", exercises: ["5 to 10 KM Aerobic Running or Walking", "Child's Pose Deep Breathing Reset", "Cat-Cow Dynamic Spine Flow"] },
      { day: "Day 4", focus: "Thursday: Chest Opening & Anterior Mobility", exercises: ["Downward Dog to Cobra Flow", "World's Greatest Thoracic Stretch", "Child's Pose Deep Breathing Reset"] },
      { day: "Day 5", focus: "Friday: Spinal Decompression & Core Stability", exercises: ["Isometric Forearm Plank", "Bicycle Crunches", "Cat-Cow Dynamic Spine Flow"] },
      { day: "Day 6", focus: "Saturday: Glute Activation & Kinetic Chain", exercises: ["Supine Kinetic Glute Bridges", "Bodyweight Deep Air Squats", "Bodyweight Dynamic Walking Lunges"] },
      { day: "Day 7", focus: "Sunday: Restorative Mobility & Rest", exercises: ["Child's Pose Deep Breathing Reset", "Cat-Cow Dynamic Spine Flow", "Supine Figure-4 Glute Stretch"] }
    ]
  }
];

export const MUSCLE_GROUPS = [
  "Chest", "Back", "Shoulders", "Biceps", "Triceps", "Forearms", "Legs", "Quadriceps", "Hamstrings", "Glutes", "Calves", "Core", "Abs", "Obliques", "Cardio", "Full Body", "Mobility"
];

export const WORKOUT_CATEGORIES = [
  "Chest",
  "Back",
  "Shoulders",
  "Biceps",
  "Triceps",
  "Forearms",
  "Legs",
  "Glutes",
  "Core & Abs",
  "Cardio",
  "HIIT & Fat Burning",
  "Gym Workouts",
  "Home Workouts",
  "Calisthenics Workouts",
  "Military Style Fitness",
  "Women Confidence Program",
  "Stretching & Mobility",
  "Mobility & Recovery",
  "Full Body"
];

/**
 * Authentic Pre-Workout Dynamic Stretch & Mobility Workouts.
 * Every daily workout begins with 2 prescribed stretch workouts with full GIF demonstrations.
 * Fully editable and customizable by Admin.
 */
export const AUTHENTIC_STRETCH_EXERCISES: Exercise[] = [];
