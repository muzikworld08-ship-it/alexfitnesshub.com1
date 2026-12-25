import { Exercise } from "../data/exercises";
import { ChallengeExerciseItem, DayWorkoutMeta, DayExecutionPlan } from "../types/challengeEngine";
import { isWomenWorkoutEligibleExercise, isExplicitlyMarkedWomenWorkout } from "../data/womenConfidenceProgramData";
import { sanitizeFormInstructions } from "./formInstructions";

/**
 * Checks whether an exercise is primarily a Chest movement.
 */
export function isChestExercise(name: string, category: string, muscleGroups: string[] = []): boolean {
  const n = (name || "").toLowerCase();
  const c = (category || "").toLowerCase();
  const mg = muscleGroups.map(m => (m || "").toLowerCase());
  if (c.includes("chest") || c.includes("pec")) return true;
  if (mg.some(m => m.includes("chest") || m.includes("pec"))) return true;
  if (n.includes("bench press") || n.includes("chest press") || n.includes("incline press") || 
      n.includes("decline press") || n.includes("flat bench") || n.includes("pushup") || 
      n.includes("push up") || n.includes("push-up") || n.includes("pec fly") || 
      n.includes("pec deck") || n.includes("chest fly") || n.includes("svend press") || 
      n.includes("cable crossover") || n.includes("dumbbell fly") || n.includes("dumbbell bench") ||
      n.includes("incline dumbbell") || n.includes("decline dumbbell")) {
    return true;
  }
  return false;
}

/**
 * Checks whether an exercise is primarily a Back movement.
 */
export function isBackExercise(name: string, category: string, muscleGroups: string[] = []): boolean {
  const n = (name || "").toLowerCase();
  const c = (category || "").toLowerCase();
  const mg = muscleGroups.map(m => (m || "").toLowerCase());
  if (c.includes("back") || c.includes("lat") || c.includes("trap") || c.includes("rhomboid")) return true;
  if (mg.some(m => m.includes("back") || m.includes("lat") || m.includes("trap") || m.includes("rhomboid"))) return true;
  if (n.includes("row") || n.includes("pulldown") || n.includes("pull up") || 
      n.includes("pullup") || n.includes("pull-up") || n.includes("chin up") || 
      n.includes("chinup") || n.includes("chin-up") || n.includes("deadlift") || 
      n.includes("lat ") || n.includes("lats") || n.includes("shrug") || 
      n.includes("face pull") || n.includes("hyperextension") || n.includes("back extension") ||
      n.includes("t-bar row") || n.includes("seated cable row") || n.includes("bent over row")) {
    return true;
  }
  return false;
}

/**
 * Checks whether an exercise is primarily a Biceps movement.
 */
export function isBicepsExercise(name: string, category: string, muscleGroups: string[] = []): boolean {
  const n = (name || "").toLowerCase();
  const c = (category || "").toLowerCase();
  const mg = muscleGroups.map(m => (m || "").toLowerCase());
  if (c.includes("bicep") || c === "arms") return true;
  if (mg.some(m => m.includes("bicep"))) return true;
  if (n.includes("curl") && !n.includes("leg curl") && !n.includes("hamstring curl")) return true;
  if (n.includes("bicep") || n.includes("preacher") || n.includes("hammer curl") || 
      n.includes("concentration curl") || n.includes("spider curl") || n.includes("incline curl")) {
    return true;
  }
  return false;
}

/**
 * Checks whether an exercise is primarily a Triceps movement.
 */
export function isTricepsExercise(name: string, category: string, muscleGroups: string[] = []): boolean {
  const n = (name || "").toLowerCase();
  const c = (category || "").toLowerCase();
  const mg = muscleGroups.map(m => (m || "").toLowerCase());
  if (c.includes("tricep")) return true;
  if (mg.some(m => m.includes("tricep"))) return true;
  if (n.includes("tricep") || n.includes("pushdown") || n.includes("skull crusher") || 
      n.includes("kickback") || (n.includes("dip") && !n.includes("hip dip")) || 
      n.includes("overhead tricep") || n.includes("close grip bench") || n.includes("rope pushdown")) {
    return true;
  }
  return false;
}

/**
 * Checks whether an exercise is primarily a Leg / Lower Body movement.
 */
export function isLegExercise(name: string, category: string, muscleGroups: string[] = []): boolean {
  const n = (name || "").toLowerCase();
  const c = (category || "").toLowerCase();
  const mg = muscleGroups.map(m => (m || "").toLowerCase());
  if (c.includes("leg") || c.includes("quad") || c.includes("hamstring") || c.includes("calf") || c.includes("calves") || c.includes("glute")) return true;
  if (mg.some(m => m.includes("leg") || m.includes("quad") || m.includes("hamstring") || m.includes("calf") || m.includes("calves") || m.includes("glute"))) return true;
  if (n.includes("squat") || n.includes("lunge") || n.includes("leg press") || 
      n.includes("leg extension") || n.includes("leg curl") || n.includes("calf raise") || 
      n.includes("step up") || n.includes("hip thrust") || n.includes("glute bridge") || 
      n.includes("romanian deadlift") || n.includes("rdl") || n.includes("hack squat") || 
      n.includes("wall sit") || n.includes("split squat") || n.includes("goblet squat")) {
    return true;
  }
  return false;
}

/**
 * Checks whether an exercise is primarily a Shoulder movement.
 */
export function isShoulderExercise(name: string, category: string, muscleGroups: string[] = []): boolean {
  const n = (name || "").toLowerCase();
  const c = (category || "").toLowerCase();
  const mg = muscleGroups.map(m => (m || "").toLowerCase());
  if (c.includes("shoulder") || c.includes("delt")) return true;
  if (mg.some(m => m.includes("shoulder") || m.includes("delt"))) return true;
  if (n.includes("overhead press") || n.includes("shoulder press") || n.includes("lateral raise") ||
      n.includes("front raise") || n.includes("arnold press") || n.includes("military press") ||
      n.includes("rear delt") || n.includes("upright row") || n.includes("face pull")) {
    return true;
  }
  return false;
}

/**
 * Checks whether an exercise is primarily a Core / Abs movement.
 */
export function isCoreExercise(name: string, category: string, muscleGroups: string[] = []): boolean {
  const n = (name || "").toLowerCase();
  const c = (category || "").toLowerCase();
  const mg = muscleGroups.map(m => (m || "").toLowerCase());
  if (c.includes("core") || c.includes("abs") || c.includes("abdom") || c.includes("oblique")) return true;
  if (mg.some(m => m.includes("core") || m.includes("abs") || m.includes("abdom") || m.includes("oblique"))) return true;
  if (n.includes("plank") || n.includes("crunch") || n.includes("sit up") || 
      n.includes("sit-up") || n.includes("dead bug") || n.includes("russian twist") || 
      n.includes("bicycle crunch") || n.includes("hollow body") || n.includes("flutter kick") || 
      n.includes("leg raise") || n.includes("ab rollout") || n.includes("vacuum") || 
      n.includes("mountain climber") || n.includes("hanging leg raise")) {
    return true;
  }
  return false;
}

/**
 * Detects whether an exercise counts by TIME (e.g. 45s countdown) or REPS (e.g. 10-12 reps).
 */
export function detectWorkoutType(name: string = "", repsOrDuration: string = ""): "time" | "reps" {
  const n = (name || "").toLowerCase().trim();
  const r = (repsOrDuration || "").toLowerCase().trim();

  // If rep string explicitly says "reps" or "rep" without seconds
  if ((r.includes("rep") || r.includes("reps")) && !r.includes("sec") && !r.includes("s set") && !r.includes("s hold")) {
    return "reps";
  }

  // Explicit time indicators in reps/duration text
  if (
    r.includes("sec") || 
    r.includes("s set") || 
    r.includes("s hold") || 
    r.endsWith("s") || 
    r.includes("min") || 
    r.includes("continuous") || 
    r.includes("km") ||
    r.includes("hold")
  ) {
    return "time";
  }

  // Keywords that are fundamentally duration/time based
  const timeKeywords = [
    "plank", "wall sit", "hold", "hang", "jumping jack", "jump rope", "rope jump", "skipping",
    "high knees", "mountain climber", "running", "walking", "treadmill", "treadmil", "jogging", "sprint",
    "elliptical", "cycling", "stationary bike", "air bike", "assault bike", "rower", "rowing machine",
    "stair climber", "stairmaster", "cardio", "battle rope", "butt kick", "bear crawl", "flutter kick", "vacuum",
    "dead bug hold", "hollow body", "hollow hold", "l-sit", "static hold", "stretch", "plyo jack",
    "cat-cow", "child's pose", "bridge hold", "aerobic", "liss", "hiit interval"
  ];

  for (const kw of timeKeywords) {
    if (n.includes(kw)) {
      return "time";
    }
  }

  return "reps";
}

/**
 * Strict validator: Does this exercise authentically belong to the split targets?
 * Completely eliminates cross-contamination:
 * - On Back & Biceps day, Chest exercises (Bench Press, Incline Press, Pushups) and Leg exercises (Squats, Lunges) DISAPPEAR.
 * - On Chest & Triceps day, Back and Leg exercises DISAPPEAR.
 * - On Leg day, Chest and Back exercises DISAPPEAR.
 */
export function isExerciseBelongingToSplit(
  ex: Exercise | ChallengeExerciseItem | any,
  targets: string[],
  categoryTitle: string = ""
): boolean {
  if (!ex) return false;
  const name = (ex.name || ex.exerciseName || "").trim();
  const category = (ex.category || "").trim();
  const muscleGroups = Array.isArray(ex.muscleGroups) 
    ? ex.muscleGroups 
    : Array.isArray(ex.muscleGroup) 
      ? ex.muscleGroup 
      : [String(ex.muscleGroup || ex.category || "")];

  const targetLower = targets.map(t => t.toLowerCase().trim());
  const titleLower = categoryTitle.toLowerCase().trim();

  const allowsChest = targetLower.some(t => t.includes("chest") || t.includes("pec")) || titleLower.includes("chest") || titleLower.includes("push") || titleLower.includes("upper body");
  const allowsBack = targetLower.some(t => t.includes("back") || t.includes("lat") || t.includes("rhomboid") || t.includes("trap")) || titleLower.includes("back") || titleLower.includes("pull") || titleLower.includes("upper body");
  const allowsBiceps = targetLower.some(t => t.includes("bicep")) || titleLower.includes("bicep") || titleLower.includes("pull") || titleLower.includes("upper body");
  const allowsTriceps = targetLower.some(t => t.includes("tricep")) || titleLower.includes("tricep") || titleLower.includes("push") || titleLower.includes("upper body");
  const allowsShoulders = targetLower.some(t => t.includes("shoulder") || t.includes("delt")) || titleLower.includes("shoulder") || titleLower.includes("push") || titleLower.includes("upper body") || titleLower.includes("pull");
  const allowsLegs = targetLower.some(t => t.includes("leg") || t.includes("quad") || t.includes("hamstring") || t.includes("glute") || t.includes("calf") || t.includes("calves") || t.includes("lower body")) || titleLower.includes("leg") || titleLower.includes("glute") || titleLower.includes("quad") || titleLower.includes("hamstring");
  const allowsCore = targetLower.some(t => t.includes("core") || t.includes("abs") || t.includes("abdom") || t.includes("oblique")) || titleLower.includes("core") || titleLower.includes("abs");
  const allowsPosture = targetLower.some(t => t.includes("posture") || t.includes("spine") || t.includes("scapular") || t.includes("thoracic") || t.includes("mobility")) || titleLower.includes("posture") || titleLower.includes("mobility");
  const isFullBody = targetLower.some(t => t.includes("full body") || t.includes("conditioning") || t.includes("strength") || t.includes("functional")) || titleLower.includes("full body") || titleLower.includes("conditioning");
  const isPureCardio = (targetLower.some(t => t.includes("cardio") || t.includes("running") || t.includes("walking")) || titleLower.includes("cardio") || titleLower.includes("walking")) && !allowsChest && !allowsBack && !allowsLegs;

  const hasChest = isChestExercise(name, category, muscleGroups);
  const hasBack = isBackExercise(name, category, muscleGroups);
  const hasBiceps = isBicepsExercise(name, category, muscleGroups);
  const hasTriceps = isTricepsExercise(name, category, muscleGroups);
  const hasLegs = isLegExercise(name, category, muscleGroups);
  const hasShoulders = isShoulderExercise(name, category, muscleGroups);
  const hasCore = isCoreExercise(name, category, muscleGroups);

  // If split allows full body / functional conditioning
  if (isFullBody) {
    return true;
  }

  // Pure Cardio / Walking day: no heavy bench or barbell compound movements
  if (isPureCardio) {
    if (hasChest || hasBack) return false;
    if (hasLegs && !name.toLowerCase().includes("walk") && !name.toLowerCase().includes("run") && !name.toLowerCase().includes("jump") && !name.toLowerCase().includes("lunge")) {
      return false;
    }
    return true;
  }

  // Push Day: Chest, Shoulders, Triceps (Strictly NO Back, NO Legs)
  if (allowsChest && allowsShoulders && allowsTriceps && !allowsBack && !allowsLegs) {
    if (hasBack || hasLegs) return false;
    return hasChest || hasShoulders || hasTriceps;
  }

  // Pull Day: Back, Rear Delts, Biceps (Strictly NO Chest, NO Legs)
  if (allowsBack && allowsBiceps && !allowsChest && !allowsLegs) {
    if (hasChest || hasLegs) return false;
    return hasBack || hasBiceps || hasShoulders;
  }

  // Legs + Core: Quads, Hamstrings, Glutes, Calves, Abs (Strictly NO Chest, NO Back)
  if (allowsLegs && allowsCore && !allowsChest && !allowsBack) {
    if (hasChest || hasBack) return false;
    return hasLegs || hasCore;
  }

  // Upper Body: Chest, Back, Shoulders, Arms (Strictly NO Legs)
  if (allowsChest && allowsBack && !allowsLegs) {
    if (hasLegs) return false;
    return hasChest || hasBack || hasShoulders || hasBiceps || hasTriceps;
  }

  // Glutes / Lower Body only: Strictly NO Chest or Back
  if (allowsLegs && !allowsChest && !allowsBack) {
    if (hasChest || hasBack) return false;
    return hasLegs || (allowsCore && hasCore);
  }

  // Upper Body + Core only: Strictly NO Legs
  if ((allowsChest || allowsBack || allowsShoulders) && allowsCore && !allowsLegs) {
    if (hasLegs) return false;
    return hasChest || hasBack || hasShoulders || hasBiceps || hasTriceps || hasCore;
  }

  // Posture & Mobility: Allow Upper Back, Scapulars, Core, Mobility
  if (allowsPosture) {
    if (hasLegs && !name.toLowerCase().includes("hip") && !name.toLowerCase().includes("squat hold") && !name.toLowerCase().includes("bridge")) return false;
    return true;
  }

  // Fallback to intelligent categorization
  return matchesTargetCategories(ex as Exercise, targets);
}

/**
 * Intelligent categorization and muscle matching helper.
 * When an admin adds an exercise (e.g. "Bench Press" with category "Chest"),
 * this engine automatically maps it to every program, split, and challenge day where that muscle/category appears.
 */
export function matchesTargetCategories(ex: Exercise, targets: string[]): boolean {
  if (!ex || !targets || targets.length === 0) return false;

  const targetSet = targets.map(t => t.toLowerCase().trim());
  const exCat = (ex.category || "").toLowerCase().trim();
  const exCats = (ex.categories || []).map(c => c.toLowerCase().trim());
  const exMuscles = (ex.muscleGroups || []).map(m => m.toLowerCase().trim());
  const exSecondary = (ex.secondaryMuscles || []).map(s => s.toLowerCase().trim());
  const exWorked = (ex.musclesWorked || []).map(w => w.toLowerCase().trim());
  const exName = (ex.name || "").toLowerCase().trim();

  const isBackDayOnly = targetSet.some(t => t.includes("back") || t.includes("bicep")) && !targetSet.some(t => t.includes("chest") || t.includes("leg"));
  const isChestDayOnly = targetSet.some(t => t.includes("chest") || t.includes("tricep")) && !targetSet.some(t => t.includes("back") || t.includes("leg"));

  // Strictly prevent chest or leg moves on back-only day
  if (isBackDayOnly && (isChestExercise(exName, exCat, exMuscles) || isLegExercise(exName, exCat, exMuscles))) {
    return false;
  }
  // Strictly prevent back or leg moves on chest-only day
  if (isChestDayOnly && (isBackExercise(exName, exCat, exMuscles) || isLegExercise(exName, exCat, exMuscles))) {
    return false;
  }

  const allExAttributes = new Set([
    exCat,
    ...exCats,
    ...exMuscles,
    ...exSecondary,
    ...exWorked
  ]);

  // Check direct matches
  for (const t of targetSet) {
    if (allExAttributes.has(t)) return true;

    // Substring matches in category, name, or muscle
    if (exCat.includes(t)) return true;
    if (exCats.some(c => c.includes(t))) return true;
    if (exMuscles.some(m => m.includes(t))) return true;

    // Semantic aliases
    if (t === "chest" && (exName.includes("bench") || exName.includes("pushup") || exName.includes("push up") || exName.includes("pec"))) return true;
    if (t === "triceps" && (exName.includes("tricep") || exName.includes("pushdown") || exName.includes("dip") || exName.includes("skull crusher"))) return true;
    if (t === "back" && (exName.includes("row") || exName.includes("pullup") || exName.includes("pull up") || exName.includes("pulldown") || exName.includes("lat") || exName.includes("deadlift"))) return true;
    if (t === "biceps" && (exName.includes("curl") || exName.includes("bicep"))) return true;
    if (t === "shoulders" && (exName.includes("overhead press") || exName.includes("shoulder press") || exName.includes("lateral raise") || exName.includes("delt"))) return true;
    if (t === "legs" && (exName.includes("squat") || exName.includes("lunge") || exName.includes("leg press") || exName.includes("hamstring") || exName.includes("quad") || exName.includes("calf") || exName.includes("calves"))) return true;
    if (t === "glutes" && (exName.includes("glute") || exName.includes("hip thrust") || exName.includes("squat") || exName.includes("lunge") || exName.includes("bridge"))) return true;
    if ((t === "core" || t === "abs") && (exName.includes("plank") || exName.includes("crunch") || exName.includes("sit up") || exName.includes("dead bug") || exName.includes("twist"))) return true;
    if (t === "cardio" && (exName.includes("run") || exName.includes("walk") || exName.includes("jump rope") || exName.includes("hiit") || exName.includes("burpee") || exName.includes("climber"))) return true;
    if (t === "mobility" && (exName.includes("stretch") || exName.includes("mobility") || exName.includes("yoga") || exName.includes("cat-cow") || exName.includes("reach"))) return true;
  }

  return false;
}

/**
 * Strict validator to determine whether an exercise is appropriate for home workouts.
 * Enforces zero-equipment, bodyweight, or home-accessible items only.
 * Strictly prevents barbell, dumbbell, cable, machine, and gym equipment exercises from entering home programs.
 */
export function isHomeEligibleExercise(ex: Exercise): boolean {
  if (!ex) return false;

  const name = (ex.name || "").toLowerCase().trim();
  const desc = (ex.description || "").toLowerCase().trim();
  const category = (ex.category || "").toLowerCase().trim();
  const location = (ex.locationSuitability || "").toLowerCase().trim();
  
  // Array of equipment items
  const equipment = (
    Array.isArray(ex.equipment) ? ex.equipment : [String(ex.equipment || "")]
  ).map(e => e.toLowerCase().trim());

  // 1. Explicit gym location requirement
  if (location === "gym") {
    return false;
  }

  // 2. Prohibited equipment and keywords for home workouts (barbells, dumbbells, machines, etc.)
  const prohibitedGymEquipment = [
    "barbell",
    "dumbbell",
    "dumbbells",
    "dumbell",
    "db ",
    " db",
    "bb ",
    " bb",
    "(db)",
    "(bb)",
    "kettlebell",
    "cable",
    "cables",
    "pulley",
    "machine",
    "smith machine",
    "leg press",
    "hack squat",
    "pec deck",
    "lat pulldown",
    "pulldown",
    "leg extension",
    "leg curl machine",
    "ez bar",
    "ez-bar",
    "t-bar",
    "landmine",
    "trap bar",
    "bench press",
    "preacher bench",
    "preacher curl",
    "plate",
    "weight plate",
    "plates",
    "rack",
    "squat rack",
    "incline bench press",
    "decline bench press"
  ];

  // Prohibited words in exercise name
  for (const kw of prohibitedGymEquipment) {
    if (name.includes(kw)) {
      return false;
    }
  }

  // Prohibited equipment listed in exercise
  for (const eq of equipment) {
    for (const kw of prohibitedGymEquipment) {
      if (eq.includes(kw)) {
        return false;
      }
    }
  }

  // If equipment explicitly says gym
  if (equipment.some(e => e === "gym" || e.includes("gym equipment"))) {
    return false;
  }

  // Check description if equipment is empty
  if (equipment.length === 0 || equipment.includes("none")) {
    for (const kw of prohibitedGymEquipment) {
      if (desc.includes(kw)) {
        return false;
      }
    }
  }

  // Category "Gym Workouts" cannot enter home workout program unless explicitly tagged Home/Both and Bodyweight
  if (category === "gym workouts") {
    const isExplicitlyHome = location === "home" || location === "both";
    const hasZeroEquip = equipment.some(e => e.includes("bodyweight") || e.includes("zero") || e === "none");
    if (!isExplicitlyHome || !hasZeroEquip) {
      return false;
    }
  }

  return true;
}

/**
 * Filter exercises matching a list of target categories or muscle groups.
 * Optionally enforces home-only eligibility.
 */
export function filterExercisesForSplit(
  exercises: Exercise[], 
  targets: string[],
  options?: { requireHomeOnly?: boolean }
): Exercise[] {
  const seen = new Set<string>();
  const results: Exercise[] = [];

  for (const ex of exercises) {
    if (!ex || !ex.id) continue;
    const cleanId = ex.id.toLowerCase().trim();
    if (seen.has(cleanId)) continue;

    // Strict filter for home workouts if required
    if (options?.requireHomeOnly && !isHomeEligibleExercise(ex)) {
      continue;
    }

    if (matchesTargetCategories(ex, targets)) {
      seen.add(cleanId);
      results.push(ex);
    }
  }

  return results;
}

/**
 * Convert an Exercise to ChallengeExerciseItem for display in challenge and program engines.
 */
export function exerciseToChallengeItem(
  ex: Exercise,
  programId: string,
  dayNumber: number,
  index: number,
  overrideSets?: number | string,
  overrideReps?: string
): ChallengeExerciseItem {
  const sets = overrideSets !== undefined ? Number(overrideSets) || 3 : Number(ex.recommendedSets) || 3;
  const reps = overrideReps || ex.recommendedReps || "10-12 reps";
  const mediaUrl = ex.customMediaUrl || ex.gifUrl || ex.imageUrl || "";
  const workoutType = detectWorkoutType(ex.name, reps);

  return {
    id: `${programId}_d${dayNumber}_${ex.id || index + 1}`,
    exerciseId: ex.id,
    programId: programId as any,
    programName: programId,
    dayNumber,
    category: ex.category || "General Strength",
    muscleGroup: ex.muscleGroups && ex.muscleGroups.length > 0 ? ex.muscleGroups : [ex.category || "Full Body"],
    exerciseName: ex.name,
    equipment: ex.equipment && ex.equipment.length > 0 ? (Array.isArray(ex.equipment) ? ex.equipment : [String(ex.equipment)]) : ["Bodyweight"],
    difficulty: ex.difficulty || "Intermediate",
    sets: sets,
    reps: reps,
    duration: ex.duration || (workoutType === "time" ? "45s set" : "3-4 Sets"),
    workoutType: workoutType,
    isTimeBased: workoutType === "time",
    isRepBased: workoutType === "reps",
    instructions: ex.instructions && ex.instructions.length > 0 ? ex.instructions : [
      `Set up your starting position for ${ex.name}.`,
      `Execute deliberate contraction through the target range of motion.`,
      `Squeeze at peak contraction and return under control.`
    ],
    formInstructions: sanitizeFormInstructions(ex.formInstructions),
    restTime: ex.restTime || "60s",
    ...(typeof ex.restSeconds === "number" && ex.restSeconds > 0
      ? { restSeconds: ex.restSeconds }
      : {}),
    gifUrl: mediaUrl,
    imageUrl: mediaUrl,
    customMediaUrl: mediaUrl,
    coachingCues: ex.movementExecution
      ? [ex.movementExecution]
      : ex.trainerTips
        ? [ex.trainerTips]
        : ["Maintain rigid core stability and steady breathing."]
  };
}

export interface SplitDefinition {
  categoryTitle: string;
  targetMuscles: string[];
  isCardioOnly?: boolean;
  isRestDay?: boolean;
  cardioDistance?: string;
}

/**
 * 7-Day Continuous Repeating Split Definitions for programs.
 * Accurately implements the newly restructured split cadence for:
 * 1. 90 Immortal Challenge (Target: Men)
 * 2. 180 Women Confidence Challenge (Target: Women)
 * 3. Belly Fat Shred (Target: Men & Women)
 * 4. 180 Days Home Workout (Target: Men & Women with separate tracks)
 * 5. Posture Correction Challenge (Target: Men & Women)
 */
export const PROGRAM_SPLIT_DEFINITIONS: Record<string, (cycleDay: number, track?: string) => SplitDefinition> = {
  immortal_90: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Push", targetMuscles: ["Chest", "Shoulders", "Triceps"] };
      case 2:
        return { categoryTitle: "Tuesday: Pull", targetMuscles: ["Back", "Rear Delts", "Biceps"] };
      case 3:
        return { categoryTitle: "Wednesday: Legs + Core", targetMuscles: ["Quadriceps", "Hamstrings", "Glutes", "Calves", "Core", "Abs"] };
      case 4:
        return { categoryTitle: "Thursday: Cardio + Mobility", targetMuscles: ["Cardio", "Running", "Conditioning", "Mobility"], isCardioOnly: true, cardioDistance: "5 to 10 KM" };
      case 5:
        return { categoryTitle: "Friday: Upper Body", targetMuscles: ["Chest", "Back", "Shoulders", "Arms", "Biceps", "Triceps"] };
      case 6:
        return { categoryTitle: "Saturday: Athletic Conditioning + Core", targetMuscles: ["Functional", "Conditioning", "Core", "Abs", "Cardio"] };
      case 7:
      default:
        return { categoryTitle: "Sunday: Recovery", targetMuscles: ["Recovery", "Mobility", "Stretching"], isRestDay: true };
    }
  },
  women_confidence: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Glutes + Hamstrings", targetMuscles: ["Glutes", "Hamstrings", "Lower Body", "Hips"] };
      case 2:
        return { categoryTitle: "Tuesday: Upper Body + Core", targetMuscles: ["Upper Body", "Back", "Shoulders", "Arms", "Core", "Abs"] };
      case 3:
        return { categoryTitle: "Wednesday: Quads + Glutes", targetMuscles: ["Quadriceps", "Glutes", "Legs", "Lower Body"] };
      case 4:
        return { categoryTitle: "Thursday: Cardio + Core + Mobility", targetMuscles: ["Cardio", "Core", "Abs", "Mobility", "Walking"] };
      case 5:
        return { categoryTitle: "Friday: Glutes + Full Lower Body", targetMuscles: ["Glutes", "Hamstrings", "Quadriceps", "Calves", "Lower Body"] };
      case 6:
        return { categoryTitle: "Saturday: Full Body Conditioning", targetMuscles: ["Full Body", "Conditioning", "Cardio", "Tone"] };
      case 7:
      default:
        return { categoryTitle: "Sunday: Recovery", targetMuscles: ["Recovery", "Mobility", "Stretching", "Rest"], isRestDay: true };
    }
  },
  belly_fat_shred: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Full Body + Core", targetMuscles: ["Full Body", "Core", "Abs", "Chest", "Legs"] };
      case 2:
        return { categoryTitle: "Tuesday: Cardio + Abs", targetMuscles: ["Cardio", "HIIT", "Abs", "Core", "Running"] };
      case 3:
        return { categoryTitle: "Wednesday: Full Body Strength", targetMuscles: ["Full Body", "Back", "Chest", "Legs", "Strength"] };
      case 4:
        return { categoryTitle: "Thursday: Cardio + Core", targetMuscles: ["Cardio", "Core", "Abs", "Transverse Abdominis"] };
      case 5:
        return { categoryTitle: "Friday: Full Body Conditioning", targetMuscles: ["Full Body", "Conditioning", "HIIT", "Cardio"] };
      case 6:
        return { categoryTitle: "Saturday: Walking + Mobility", targetMuscles: ["Walking", "Cardio", "Mobility", "Joints"], isCardioOnly: true, cardioDistance: "5 to 10 KM Brisk Walk" };
      case 7:
      default:
        return { categoryTitle: "Sunday: Recovery", targetMuscles: ["Recovery", "Mobility", "Active Reset"], isRestDay: true };
    }
  },
  home_180: (cycleDay: number, track?: string) => {
    const isWomenTrack = (track || "").toLowerCase() === "women" || (track || "").toLowerCase() === "female";
    if (isWomenTrack) {
      switch (cycleDay) {
        case 1:
          return { categoryTitle: "Monday: Glutes + Hamstrings", targetMuscles: ["Glutes", "Hamstrings", "Lower Body"] };
        case 2:
          return { categoryTitle: "Tuesday: Upper Body Tone + Core", targetMuscles: ["Upper Body", "Back", "Shoulders", "Core", "Abs"] };
        case 3:
          return { categoryTitle: "Wednesday: Quads + Glutes", targetMuscles: ["Quadriceps", "Glutes", "Lower Body"] };
        case 4:
          return { categoryTitle: "Thursday: Cardio + Core + Mobility", targetMuscles: ["Cardio", "Core", "Abs", "Mobility", "Walking"] };
        case 5:
          return { categoryTitle: "Friday: Glutes + Full Lower Body", targetMuscles: ["Glutes", "Full Lower Body", "Hamstrings", "Quads", "Calves"] };
        case 6:
          return { categoryTitle: "Saturday: Full Body Conditioning", targetMuscles: ["Full Body", "Conditioning", "Cardio"] };
        case 7:
        default:
          return { categoryTitle: "Sunday: Recovery", targetMuscles: ["Recovery", "Mobility", "Stretching"], isRestDay: true };
      }
    } else {
      // Men Track (Default)
      switch (cycleDay) {
        case 1:
          return { categoryTitle: "Monday: Upper Body Push & Calisthenics", targetMuscles: ["Chest", "Shoulders", "Triceps", "Upper Body"] };
        case 2:
          return { categoryTitle: "Tuesday: Core & Abs Shred", targetMuscles: ["Core", "Abs", "Obliques"] };
        case 3:
          return { categoryTitle: "Wednesday: Lower Body & Legs", targetMuscles: ["Legs", "Quadriceps", "Hamstrings", "Calves"] };
        case 4:
          return { categoryTitle: "Thursday: Cardio + Mobility", targetMuscles: ["Cardio", "Running", "Mobility", "Conditioning"] };
        case 5:
          return { categoryTitle: "Friday: Upper Body Pull & Back", targetMuscles: ["Back", "Biceps", "Upper Body"] };
        case 6:
          return { categoryTitle: "Saturday: Athletic Full Body Conditioning", targetMuscles: ["Full Body", "Cardio", "Conditioning"] };
        case 7:
        default:
          return { categoryTitle: "Sunday: Recovery", targetMuscles: ["Recovery", "Mobility", "Stretching"], isRestDay: true };
      }
    }
  },
  home_180_women: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Glutes + Hamstrings", targetMuscles: ["Glutes", "Hamstrings", "Lower Body"] };
      case 2:
        return { categoryTitle: "Tuesday: Upper Body Tone + Core", targetMuscles: ["Upper Body", "Back", "Shoulders", "Core", "Abs"] };
      case 3:
        return { categoryTitle: "Wednesday: Quads + Glutes", targetMuscles: ["Quadriceps", "Glutes", "Lower Body"] };
      case 4:
        return { categoryTitle: "Thursday: Cardio + Core + Mobility", targetMuscles: ["Cardio", "Core", "Abs", "Mobility", "Walking"] };
      case 5:
        return { categoryTitle: "Friday: Glutes + Full Lower Body", targetMuscles: ["Glutes", "Full Lower Body", "Hamstrings", "Quads", "Calves"] };
      case 6:
        return { categoryTitle: "Saturday: Full Body Conditioning", targetMuscles: ["Full Body", "Conditioning", "Cardio"] };
      case 7:
      default:
        return { categoryTitle: "Sunday: Recovery", targetMuscles: ["Recovery", "Mobility", "Stretching"], isRestDay: true };
    }
  },
  posture_vitality: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Upper Back + Shoulder Mobility", targetMuscles: ["Upper Back", "Shoulders", "Mobility", "Scapular", "Thoracic"] };
      case 2:
        return { categoryTitle: "Tuesday: Core Stability + Hip Mobility", targetMuscles: ["Core", "Hips", "Pelvic", "Abs", "Mobility"] };
      case 3:
        return { categoryTitle: "Wednesday: Full Body Posture Training", targetMuscles: ["Posture", "Spine", "Full Body", "Alignment", "Posterior Chain"] };
      case 4:
        return { categoryTitle: "Thursday: Recovery Mobility", targetMuscles: ["Recovery", "Mobility", "Stretching", "Joints"], isRestDay: true };
      case 5:
        return { categoryTitle: "Friday: Upper Back + Core", targetMuscles: ["Upper Back", "Core", "Abs", "Scapular", "Spine"] };
      case 6:
        return { categoryTitle: "Saturday: Full Body Mobility + Stability", targetMuscles: ["Full Body", "Mobility", "Stability", "Balance"] };
      case 7:
      default:
        return { categoryTitle: "Sunday: Recovery", targetMuscles: ["Recovery", "Rest", "Mobility", "Breathing"], isRestDay: true };
    }
  },
  lifestyle_academy: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Posture Alignment & Posterior Chain", targetMuscles: ["Upper Back", "Shoulders", "Mobility"] };
      case 2:
        return { categoryTitle: "Tuesday: Hip Flexor Decompression & Reset", targetMuscles: ["Hips", "Glutes", "Mobility"] };
      case 3:
        return { categoryTitle: "Wednesday: Aerobic Circulation & Brisk Walking", targetMuscles: ["Cardio", "Walking"], isCardioOnly: true, cardioDistance: "5 to 10 KM" };
      case 4:
        return { categoryTitle: "Thursday: Chest Opening & Anterior Mobility", targetMuscles: ["Chest", "Shoulders", "Mobility"] };
      case 5:
        return { categoryTitle: "Friday: Spinal Decompression & Core Stability", targetMuscles: ["Core", "Spine", "Abs"] };
      case 6:
        return { categoryTitle: "Saturday: Glute Activation & Kinetic Chain", targetMuscles: ["Glutes", "Legs", "Hamstrings"] };
      case 7:
      default:
        return { categoryTitle: "Sunday: Restorative Mobility & Rest", targetMuscles: ["Recovery", "Mobility"], isRestDay: true };
    }
  },
  lean_muscle: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Chest & Triceps Hypertrophy", targetMuscles: ["Chest", "Triceps"] };
      case 2:
        return { categoryTitle: "Tuesday: Back & Biceps Overload", targetMuscles: ["Back", "Biceps"] };
      case 3:
        return { categoryTitle: "Wednesday: Quads, Hamstrings & Abs", targetMuscles: ["Quadriceps", "Hamstrings", "Glutes", "Abs"] };
      case 4:
        return { categoryTitle: "Thursday: Deltoids, Traps & Lateral Shoulders", targetMuscles: ["Shoulders", "Deltoids", "Traps"] };
      case 5:
        return { categoryTitle: "Friday: Upper Body Compound Overload", targetMuscles: ["Chest", "Back", "Arms", "Biceps", "Triceps"] };
      case 6:
        return { categoryTitle: "Saturday: Legs & Core Power", targetMuscles: ["Legs", "Calves", "Core", "Abs"] };
      case 7:
      default:
        return { categoryTitle: "Sunday: System Recovery & Mobility", targetMuscles: ["Recovery", "Mobility"], isRestDay: true };
    }
  },
  fat_burning: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: HIIT Cardio Intervals", targetMuscles: ["Cardio", "HIIT", "Core"], isCardioOnly: true, cardioDistance: "HIIT Cardio Intervals" };
      case 2:
        return { categoryTitle: "Tuesday: Lower Body Tone & Conditioning", targetMuscles: ["Quadriceps", "Hamstrings", "Glutes", "Calves"] };
      case 3:
        return { categoryTitle: "Wednesday: Aerobic Calorie Burn", targetMuscles: ["Cardio", "Running"], isCardioOnly: true, cardioDistance: "5.0 - 10.0 KM" };
      case 4:
        return { categoryTitle: "Thursday: Upper Body Circuit", targetMuscles: ["Chest", "Back", "Shoulders", "Arms"] };
      case 5:
        return { categoryTitle: "Friday: Full Body Shred", targetMuscles: ["Full Body", "HIIT", "Conditioning"] };
      case 6:
        return { categoryTitle: "Saturday: HIIT Endurance & Mobility", targetMuscles: ["Cardio", "Mobility", "Core"] };
      case 7:
      default:
        return { categoryTitle: "Sunday: Recovery", targetMuscles: ["Recovery", "Rest"], isRestDay: true };
    }
  },
  body_transformation: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Upper Body Strength", targetMuscles: ["Chest", "Back", "Shoulders"] };
      case 2:
        return { categoryTitle: "Tuesday: Lower Body Strength", targetMuscles: ["Quadriceps", "Hamstrings", "Glutes"] };
      case 3:
        return { categoryTitle: "Wednesday: Core Armor & Mobility", targetMuscles: ["Core", "Abs", "Mobility"] };
      case 4:
        return { categoryTitle: "Thursday: Full Body Hypertrophy", targetMuscles: ["Full Body", "Chest", "Back", "Legs"] };
      case 5:
        return { categoryTitle: "Friday: HIIT Conditioning & Stamina", targetMuscles: ["Cardio", "HIIT", "Conditioning"] };
      case 6:
        return { categoryTitle: "Saturday: Core & Athletic Conditioning", targetMuscles: ["Core", "Abs", "Full Body"] };
      case 7:
      default:
        return { categoryTitle: "Sunday: Recovery", targetMuscles: ["Recovery", "Rest"], isRestDay: true };
    }
  },
  athletic_performance: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Plyometrics & Sprint Speed", targetMuscles: ["Legs", "Calves", "Agility"] };
      case 2:
        return { categoryTitle: "Tuesday: Lower Body Explosive Power", targetMuscles: ["Quadriceps", "Glutes", "Hamstrings"] };
      case 3:
        return { categoryTitle: "Wednesday: Aerobic Capacity & Conditioning", targetMuscles: ["Cardio", "Stamina"], isCardioOnly: true, cardioDistance: "5.0 - 8.0 KM" };
      case 4:
        return { categoryTitle: "Thursday: Upper Body Rotational Power", targetMuscles: ["Chest", "Back", "Shoulders"] };
      case 5:
        return { categoryTitle: "Friday: Agility Vectors & Deep Core", targetMuscles: ["Core", "Abs", "Agility"] };
      case 6:
        return { categoryTitle: "Saturday: Endurance Running & Mobility", targetMuscles: ["Cardio", "Running", "Mobility"], isCardioOnly: true, cardioDistance: "5.0 - 10.0 KM" };
      case 7:
      default:
        return { categoryTitle: "Sunday: Athletic System Reset", targetMuscles: ["Recovery", "Rest"], isRestDay: true };
    }
  },
  strength_challenge: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Heavy Squats & Lower Body", targetMuscles: ["Quadriceps", "Glutes", "Hamstrings", "Calves"] };
      case 2:
        return { categoryTitle: "Tuesday: Heavy Bench Press & Chest", targetMuscles: ["Chest", "Triceps", "Shoulders"] };
      case 3:
        return { categoryTitle: "Wednesday: Active Recovery & Joint Mobility", targetMuscles: ["Mobility", "Recovery"], isRestDay: true };
      case 4:
        return { categoryTitle: "Thursday: Deadlifts & Posterior Chain", targetMuscles: ["Back", "Lats", "Hamstrings", "Traps"] };
      case 5:
        return { categoryTitle: "Friday: Overhead Press & Shoulders", targetMuscles: ["Shoulders", "Deltoids", "Triceps"] };
      case 6:
        return { categoryTitle: "Saturday: Heavy Bracing & Core Citadel", targetMuscles: ["Core", "Abs", "Lower Back"] };
      case 7:
      default:
        return { categoryTitle: "Sunday: Recovery & Central Nervous Reset", targetMuscles: ["Recovery", "Rest"], isRestDay: true };
    }
  },
  home_fitness: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Bodyweight Push & Full Body", targetMuscles: ["Chest", "Legs", "Core"] };
      case 2:
        return { categoryTitle: "Tuesday: Core Armor & Spinal Mobility", targetMuscles: ["Core", "Abs", "Mobility"] };
      case 3:
        return { categoryTitle: "Wednesday: Calisthenics HIIT Cardio", targetMuscles: ["Cardio", "HIIT", "Calisthenics"] };
      case 4:
        return { categoryTitle: "Thursday: Bodyweight Upper Body & Posture", targetMuscles: ["Chest", "Back", "Shoulders", "Triceps"] };
      case 5:
        return { categoryTitle: "Friday: Bodyweight Lower Body & Legs", targetMuscles: ["Quadriceps", "Glutes", "Hamstrings", "Calves"] };
      case 6:
        return { categoryTitle: "Saturday: Home Conditioning & Tone", targetMuscles: ["Full Body", "Core", "Conditioning"] };
      case 7:
      default:
        return { categoryTitle: "Sunday: Rest & Mobility", targetMuscles: ["Recovery", "Rest"], isRestDay: true };
    }
  },
  six_pack_core: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Upper Abs & Oblique Definition", targetMuscles: ["Upper Abs", "Obliques", "Core"] };
      case 2:
        return { categoryTitle: "Tuesday: Lower Abs & Deep Pelvic Floor", targetMuscles: ["Lower Abs", "Transverse Core", "Abs"] };
      case 3:
        return { categoryTitle: "Wednesday: Cardio Burn & Core Endurance", targetMuscles: ["Cardio", "Abs", "Core"], isCardioOnly: true, cardioDistance: "Cardio + Abs Burn" };
      case 4:
        return { categoryTitle: "Thursday: Isometric Planks & Bracing", targetMuscles: ["Core", "Transverse Abdominis", "Stability"] };
      case 5:
        return { categoryTitle: "Friday: Rotational Core & Obliques", targetMuscles: ["Obliques", "Rotational Core", "Abs"] };
      case 6:
        return { categoryTitle: "Saturday: Full Core Citadel Circuit", targetMuscles: ["Abs", "Core", "Conditioning"] };
      case 7:
      default:
        return { categoryTitle: "Sunday: Abdominal Recovery & Mobility", targetMuscles: ["Recovery", "Rest"], isRestDay: true };
    }
  },
  cardio_calisthenics: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Calisthenics Push & Dynamic Volume", targetMuscles: ["Chest", "Shoulders", "Triceps", "Calisthenics"] };
      case 2:
        return { categoryTitle: "Tuesday: Tactical Running & Cardio Test", targetMuscles: ["Cardio", "Running"], isCardioOnly: true, cardioDistance: "5.0 - 10.0 KM" };
      case 3:
        return { categoryTitle: "Wednesday: Calisthenics Pull & Back Armor", targetMuscles: ["Back", "Biceps", "Pull Ups", "Calisthenics"] };
      case 4:
        return { categoryTitle: "Thursday: Tactical Ruck & Core Bracing", targetMuscles: ["Core", "Abs", "Back", "Walking"], isCardioOnly: true, cardioDistance: "5.0 - 10.0 KM Ruck" };
      case 5:
        return { categoryTitle: "Friday: Calisthenics Lower Body Power", targetMuscles: ["Quadriceps", "Hamstrings", "Calves", "Glutes"] };
      case 6:
        return { categoryTitle: "Saturday: Military Fitness Benchmark", targetMuscles: ["Full Body", "Conditioning", "Cardio"] };
      case 7:
      default:
        return { categoryTitle: "Sunday: Rest & Regenerative Mobility", targetMuscles: ["Recovery", "Mobility"], isRestDay: true };
    }
  },
  gym_hypertrophy: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Chest Hypertrophy & Density", targetMuscles: ["Chest", "Triceps"] };
      case 2:
        return { categoryTitle: "Tuesday: Lat Width & Back Thickness", targetMuscles: ["Back", "Biceps"] };
      case 3:
        return { categoryTitle: "Wednesday: Quad & Hamstring Growth", targetMuscles: ["Quadriceps", "Hamstrings", "Calves"] };
      case 4:
        return { categoryTitle: "Thursday: Shoulder Cannonball Delts", targetMuscles: ["Shoulders", "Traps"] };
      case 5:
        return { categoryTitle: "Friday: Arms & Arm Armor", targetMuscles: ["Biceps", "Triceps", "Forearms"] };
      case 6:
        return { categoryTitle: "Saturday: Full Body Hypertrophy Circuit", targetMuscles: ["Full Body", "Core"] };
      case 7:
      default:
        return { categoryTitle: "Sunday: Muscular Recovery", targetMuscles: ["Recovery", "Rest"], isRestDay: true };
    }
  },
  hybrid_warrior_180: (cycleDay: number) => {
    switch (cycleDay) {
      case 1:
        return { categoryTitle: "Monday: Boxing Footwork & Upper Push", targetMuscles: ["Boxing", "Shoulders", "Chest", "Core"] };
      case 2:
        return { categoryTitle: "Tuesday: Pull Strength & Guard Stamina", targetMuscles: ["Back", "Biceps", "Calisthenics"] };
      case 3:
        return { categoryTitle: "Wednesday: Explosive Legs & Bag Rounds", targetMuscles: ["Legs", "Plyometrics", "Conditioning"] };
      case 4:
        return { categoryTitle: "Thursday: Aerobic Engine & Mobility", targetMuscles: ["Cardio", "Running", "Mobility"], isCardioOnly: true, cardioDistance: "5.0 - 8.0 KM" };
      case 5:
        return { categoryTitle: "Friday: Hybrid Strength & Rotational Core", targetMuscles: ["Full Body", "Core", "Shoulders"] };
      case 6:
        return { categoryTitle: "Saturday: Combat Intervals & Conditioning", targetMuscles: ["HIIT", "Boxing", "Conditioning"] };
      case 7:
      default:
        return { categoryTitle: "Sunday: Active Recovery & Mobility", targetMuscles: ["Recovery", "Mobility"], isRestDay: true };
    }
  },
  challenge_slot_6: (cycleDay: number) => {
    switch (cycleDay) {
      case 7:
        return { categoryTitle: "Sunday: Recovery", targetMuscles: ["Recovery", "Rest"], isRestDay: true };
      default:
        return { categoryTitle: `Day Cycle ${cycleDay}: Unassigned Slot`, targetMuscles: [] };
    }
  }
};

/**
 * Universal dynamic workout resolver.
 * Gathers exercises that the admin has added to the active library and maps them to the appropriate program day.
 */
export function buildDynamicDayPlan(
  programId: string,
  dayNumber: number,
  allExercises: Exercise[],
  track?: string
): DayExecutionPlan {
  const safeDay = Math.max(1, Number(dayNumber) || 1);
  const cycleDay = ((safeDay - 1) % 7) + 1;
  const programKey = (programId || "immortal_90").toLowerCase().replace(/[^a-z0-9_]/g, "_");

  // Dynamic split resolver for standard programs or custom challenges
  const splitResolver = PROGRAM_SPLIT_DEFINITIONS[programKey] || ((cDay: number) => {
    const defaultSplits: Record<number, SplitDefinition> = {
      1: { categoryTitle: `Monday: Split 1 - Strength & Hypertrophy`, targetMuscles: ["Chest", "Shoulders", "Triceps"] },
      2: { categoryTitle: `Tuesday: Split 2 - Pull & Core Power`, targetMuscles: ["Back", "Biceps", "Core"] },
      3: { categoryTitle: `Wednesday: Split 3 - Lower Body & Legs`, targetMuscles: ["Quadriceps", "Hamstrings", "Glutes", "Calves"] },
      4: { categoryTitle: `Thursday: Split 4 - Cardio & Conditioning`, targetMuscles: ["Cardio", "Stamina", "Mobility"], isCardioOnly: true, cardioDistance: "5.0 - 10.0 KM" },
      5: { categoryTitle: `Friday: Split 5 - Upper Body Power`, targetMuscles: ["Chest", "Back", "Shoulders", "Arms"] },
      6: { categoryTitle: `Saturday: Split 6 - Athletic Full Body`, targetMuscles: ["Full Body", "Conditioning", "Core"] },
      7: { categoryTitle: `Sunday: Recovery & System Reset`, targetMuscles: ["Recovery", "Mobility", "Stretching"], isRestDay: true }
    };
    return defaultSplits[cDay] || defaultSplits[1];
  });
  const splitDef = splitResolver(cycleDay, track);

  const isHomeProgram = programKey.includes("home") || programKey === "home_180";
  const isWomenProgram = programKey.includes("women") || programKey === "women_confidence" || track === "women";
  
  let eligibleExercises = allExercises;
  if (isWomenProgram) {
    eligibleExercises = allExercises.filter(isWomenWorkoutEligibleExercise);
  } else {
    // Strictly enforce: workouts assigned as female ONLY appear in Women Confidence Program!
    eligibleExercises = allExercises.filter(ex => !isExplicitlyMarkedWomenWorkout(ex));
  }

  let matchedExercises = filterExercisesForSplit(eligibleExercises, splitDef.targetMuscles, { requireHomeOnly: isHomeProgram });
  const isBeginnerTier = (track || "").toLowerCase().includes("beg") || (typeof window !== "undefined" && (window.localStorage?.getItem("fit_athlete_fitness_level") || window.localStorage?.getItem("fit_user_fitness_level") || "").includes("beg"));
  if (isBeginnerTier) {
    matchedExercises = [...matchedExercises].sort((a, b) => {
      const aBeg = a.difficulty === "Beginner" ? 1 : 0;
      const bBeg = b.difficulty === "Beginner" ? 1 : 0;
      return bBeg - aBeg;
    });
  }
  const isStrictEmptyProgram =
    programKey === "hybrid_warrior_180" || programKey === "challenge_slot_6";

  // Enforce strict maximum of 10 workouts daily. Zero weightlifting drills on cardio, rest, or unpopulated strict-empty days.
  const challengeItems = (splitDef.isCardioOnly || splitDef.isRestDay || isStrictEmptyProgram)
    ? []
    : matchedExercises.slice(0, 10).map((ex, idx) =>
        exerciseToChallengeItem(ex, programId, safeDay, idx)
      );

  const meta: DayWorkoutMeta = {
    dayNumber: safeDay,
    programId: programId as any,
    title: `Day ${safeDay}: ${splitDef.categoryTitle}`,
    category: splitDef.categoryTitle,
    targetMuscles: splitDef.targetMuscles,
    estimatedDuration: splitDef.isCardioOnly ? "50-70 mins" : splitDef.isRestDay ? "20 mins" : "45-60 mins",
    estimatedCalories: splitDef.isCardioOnly ? 500 : splitDef.isRestDay ? 100 : 480,
    isRestDay: !!splitDef.isRestDay,
    isCardioOnly: !!splitDef.isCardioOnly,
    cardioDistance: splitDef.cardioDistance,
    guidelines: [
      `Focus: ${splitDef.categoryTitle}.`,
      "Strict form and progressive overload on all working sets.",
      "Rest adequately between sets and follow the prescribed routine."
    ],
    coachingNotes: `${splitDef.categoryTitle} - execute with intention and discipline.`
  };

  return {
    meta,
    exercises: challengeItems
  };
}

/**
 * Purges every exercise that does not authentically belong to this split's category/muscles,
 * and resets or refills the day with strictly authentic matching exercises from the library.
 * e.g. on Back & Biceps Day, Flat Bench Press is purged, leaving ONLY Back and Biceps exercises.
 * Strictly guarantees maximum 10 workouts daily.
 */
export function purgeMismatchedExercisesFromRoutine(
  currentExercises: ChallengeExerciseItem[],
  targetMuscles: string[],
  categoryTitle: string,
  availableLibraryExercises: Exercise[],
  programId: string,
  dayNumber: number
): {
  cleanedExercises: ChallengeExerciseItem[];
  removedNames: string[];
  addedNames: string[];
} {
  const removedNames: string[] = [];
  const keptExercises: ChallengeExerciseItem[] = [];
  const seenKept = new Set<string>();

  for (const item of currentExercises) {
    const name = (item.exerciseName || item.name || "").trim();
    if (!name) continue;
    const belongs = isExerciseBelongingToSplit(item, targetMuscles, categoryTitle);
    if (!belongs) {
      removedNames.push(name);
    } else {
      const lower = name.toLowerCase();
      if (!seenKept.has(lower)) {
        seenKept.add(lower);
        keptExercises.push(item);
      }
    }
  }

  // Strictly enforce user directive: do NOT add any additional exercises by yourself, only what admin adds
  const addedNames: string[] = [];

  // Preserve all kept exercises without arbitrary truncation
  return {
    cleanedExercises: keptExercises,
    removedNames,
    addedNames
  };
}

/**
 * Universal One-Click Reset & Clean utility across ALL programs.
 * Scans every program in PROGRAM_SPLIT_DEFINITIONS and resets every day:
 * - On Back & Biceps day, any Chest or Leg exercises immediately disappear.
 * - On Chest & Triceps day, any Back or Leg exercises immediately disappear.
 * - Caps every day at maximum 10 workouts daily.
 */
export function resetAndCleanAllProgramSplits(
  allExercises: Exercise[],
  currentOverrides: Record<string, any> = {}
): {
  updatedOverrides: Record<string, any>;
  stats: {
    totalProgramsCleaned: number;
    totalDaysReset: number;
    totalMismatchesRemoved: number;
    removedDetails: { programId: string; day: number; removed: string[] }[];
  };
} {
  const updatedOverrides: Record<string, any> = { ...currentOverrides };
  const removedDetails: { programId: string; day: number; removed: string[] }[] = [];
  let totalDaysReset = 0;
  let totalMismatchesRemoved = 0;

  const programIds = Object.keys(PROGRAM_SPLIT_DEFINITIONS);

  for (const progId of programIds) {
    if (!updatedOverrides[progId]) updatedOverrides[progId] = {};
    const splitResolver = PROGRAM_SPLIT_DEFINITIONS[progId];

    for (let cDay = 1; cDay <= 7; cDay++) {
      totalDaysReset++;
      const splitDef = splitResolver(cDay);
      const isHome = progId.includes("home");

      // Resolve base dynamic exercises
      const dynamicPlan = buildDynamicDayPlan(progId, cDay, allExercises);
      
      const existingOverride = updatedOverrides[progId][String(cDay)] || updatedOverrides[progId][`cycle_${cDay}`];
      const existingList: ChallengeExerciseItem[] = (existingOverride && Array.isArray(existingOverride.exercises) && existingOverride.exercises.length > 0)
        ? existingOverride.exercises
        : dynamicPlan.exercises;

      const result = purgeMismatchedExercisesFromRoutine(
        existingList,
        splitDef.targetMuscles,
        splitDef.categoryTitle,
        allExercises,
        progId,
        cDay
      );

      if (result.removedNames.length > 0) {
        totalMismatchesRemoved += result.removedNames.length;
        removedDetails.push({
          programId: progId,
          day: cDay,
          removed: result.removedNames
        });
      }

      const dayPayload = {
        title: splitDef.categoryTitle,
        category: splitDef.categoryTitle,
        focus: splitDef.categoryTitle,
        targetMuscles: splitDef.targetMuscles,
        isCardioOnly: !!splitDef.isCardioOnly,
        isRestDay: !!splitDef.isRestDay,
        cardioDistance: splitDef.cardioDistance || (splitDef.isCardioOnly ? "5 to 10 KM" : undefined),
        exercises: (splitDef.isCardioOnly || splitDef.isRestDay) ? [] : result.cleanedExercises,
        updatedAt: new Date().toISOString()
      };

      updatedOverrides[progId][String(cDay)] = dayPayload;
      updatedOverrides[progId][`cycle_${cDay}`] = dayPayload;
    }
  }

  return {
    updatedOverrides,
    stats: {
      totalProgramsCleaned: programIds.length,
      totalDaysReset,
      totalMismatchesRemoved,
      removedDetails
    }
  };
}

/**
 * Retrieve targeted dynamic warm-up / pre-workout mobility stretches for a workout day.
 */
export function getPreWorkoutStretchesForDay(
  targets: string[] = [], 
  exercises: Exercise[] = [], 
  limit: number = 2
): Exercise[] {
  if (!exercises || exercises.length === 0) return [];
  
  const stretchingPool = exercises.filter(e => {
    const cat = (e.category || "").toLowerCase();
    const name = (e.name || "").toLowerCase();
    return (
      cat.includes("stretch") || 
      cat.includes("warm") || 
      cat.includes("mobility") || 
      name.includes("stretch") || 
      name.includes("mobility")
    );
  });

  const matched = stretchingPool.filter(e => matchesTargetCategories(e, targets));
  const pool = matched.length >= limit ? matched : (stretchingPool.length > 0 ? stretchingPool : exercises);
  return pool.slice(0, limit);
}
