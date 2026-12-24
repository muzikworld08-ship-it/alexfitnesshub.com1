import React, { useState, useEffect, useMemo, useRef } from "react";
import { useApp } from "../context/AppContext";
import { 
  Flame, Droplets, Trophy, CheckSquare, LineChart, Shield, Calendar, Play, 
  ChevronRight, Dumbbell, Activity, Compass, Info, Check, Plus, AlertCircle, 
  Trash2, Upload, Sparkles, RefreshCw, ChevronLeft, ArrowRight, Heart, Zap, Clock, Footprints, Settings, Bell, Apple, Ban,
  Pause, Award, Home, Lock, Camera
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { scrollToGifPlayer } from "../utils/scrollToGifPlayer";
import { LineChart as ReLineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar } from "recharts";
import { doc, getDoc } from "firebase/firestore";
import { db, handleFirestoreError, OperationType, isMockFirebase, auth, safeFirestoreSetDoc, getVerifiedFirebaseUid, waitForVerifiedFirebaseUid } from "../lib/firebase";
import { queueBellyFatShredReminderEmail } from "../lib/mailTriggers";
import WorkoutVisual from "./WorkoutVisual";
import { useCentralizedExercises } from "../hooks/useCentralizedExercises";
import { UnifiedExerciseMedia } from "./UnifiedExerciseMedia";
import { bellyFatCardioCircuit } from "../data/homeWorkouts";
import { resolveAuthenticExercise } from "../data/authoritativeExerciseMap";
import HomeWorkoutPlayer from "./HomeWorkoutPlayer";
import { SequentialWorkoutPlayer } from "./SequentialWorkoutPlayer";
import { SequentialWorkoutExercise } from "../utils/sequentialWorkoutPlayer";
import GlobalSkeletonLoader, { DashboardSkeleton } from "./SkeletonLoader";
import WorkoutCelebrationModal from "./WorkoutCelebrationModal";
import RestDayCard from "./RestDayCard";
import CardioDayCard from "./CardioDayCard";
import { useCombinedCardioDone } from "../services/cardioDayMediaService";
import ProgramCooldownWaitingScreen from "./ProgramCooldownWaitingScreen";
import ProgramTodayStage from "./ProgramTodayStage";
import { recordDailyWorkoutCompletion, getProgramWaitState } from "../utils/programWaitManager";
import { resolveAthleteTier } from "../utils/athleteContext";
import { cleanFirestoreData, getFirebaseIdToken } from "../lib/firebase";
import { 
  isChestExercise, 
  isBackExercise, 
  isBicepsExercise, 
  isLegExercise, 
  isCoreExercise,
  isExerciseBelongingToSplit,
  purgeMismatchedExercisesFromRoutine,
  PROGRAM_SPLIT_DEFINITIONS
} from "../utils/dynamicWorkoutEngine";
import { isEmailAdmin } from "../context/AppContext";
import { Exercise } from "../data/exercises";
import { ChallengeExerciseItem } from "../types/challengeEngine";
import { isExplicitlyMarkedWomenWorkout } from "../data/womenConfidenceProgramData";
import { getWorkoutForProgramAndDay, resolveProgramOverridesObject } from "../data/challengeEngineDatabase";
import { GymPageBackdrop } from "./GymBackgroundStage";
import { ProgramHeroBanner } from "./ProgramHeroBanner";
import { useProgramCatalog } from "../hooks/useProgramCatalog";
import { getScheduleOverrides, setScheduleOverridesFromAdmin, subscribeScheduleOverrides } from "../utils/scheduleOverridesStore";
import { resolveExerciseFormInstructions, sanitizeFormInstructions } from "../utils/formInstructions";
import { useUniversalProgramSchedule } from "../hooks/useUniversalProgramSchedule";
import { CloudSyncStatusBadge } from "./CloudSyncStatusBadge";
import { MemberScheduleCustomizer } from "./MemberScheduleCustomizer";
import UnassignedDayCard from "./UnassignedDayCard";
import { CameraCaptureModal } from "./CameraCaptureModal";
import { uploadMediaToCloud } from "../utils/mediaStorageService";

// High-fidelity local types
interface WeightEntry {
  date: string;
  value: number;
}

interface WaistEntry {
  date: string;
  value: number;
}

interface PhotoEntry {
  date: string;
  url: string;
  note: string;
}

interface DailyHabits {
  workout: boolean;
  run: boolean;
  water: boolean;
  lemonCucumber: boolean;
  mealWalks: { breakfast: boolean; lunch: boolean; dinner: boolean };
  healthyMeals: boolean;
  sleep: boolean;
  stretch: boolean;
}

interface BellyFatShredProgress {
  userId: string;
  currentWeek: number;
  currentDay: number;
  completedWorkouts: string[]; // e.g. "week_1_day_1"
  completedRuns: string[]; // e.g. "week_1_run_1"
  waterIntake: number; // in Liters, resets daily
  lastHydrationReset: string; // ISO date string
  hydrationHistory: Record<string, number>; // dateStr -> liters
  walkingHistory: Record<string, { breakfast: boolean; lunch: boolean; dinner: boolean }>; // dateStr -> walkStates
  nutritionChecklist: Record<string, { eatenHealthy: boolean; limitedAvoidFoods: boolean }>; // dateStr -> mealState
  weightHistory: WeightEntry[];
  waistHistory: WaistEntry[];
  progressPhotos: PhotoEntry[];
  achievements: string[];
  streaks: {
    workoutStreak: number;
    hydrationStreak: number;
    runningStreak: number;
  };
  lemonCucumberCompleted: string[]; // array of "week_W_L_D" or "dateStr"
  dailyChecklistHistory: Record<string, DailyHabits>; // dateStr -> habits
  reminders: {
    workout: boolean;
    water: boolean;
    running: boolean;
    meal: boolean;
    walk: boolean;
    hydration: boolean;
    lemonCucumber: boolean;
  };
}

// Helper to calculate daily score from habits
const calculateHabitScore = (habits: DailyHabits, isRunScheduled: boolean, isLemonScheduled: boolean): number => {
  let score = 0;
  let totalTasks = 6; // Workout, Water, MealWalks, HealthyMeals, Sleep, Stretch
  
  if (habits.workout) score += 15;
  if (habits.water) score += 15;
  if (habits.healthyMeals) score += 15;
  if (habits.sleep) score += 15;
  if (habits.stretch) score += 10;
  
  // Meal walks (3 meals)
  let walkCount = 0;
  if (habits.mealWalks.breakfast) walkCount++;
  if (habits.mealWalks.lunch) walkCount++;
  if (habits.mealWalks.dinner) walkCount++;
  score += walkCount * 5; // 15 max
  
  if (isRunScheduled) {
    totalTasks++;
    if (habits.run) score += 10;
  }
  
  if (isLemonScheduled) {
    totalTasks++;
    if (habits.lemonCucumber) score += 5;
  }
  
  // Scale to 100 max
  const maxPossible = 70 + (isRunScheduled ? 10 : 0) + (isLemonScheduled ? 5 : 0) + 15;
  return Math.round((score / maxPossible) * 100);
};

const mapDrillToLibraryName = (drill: string): string => {
  let name = drill;
  if (drill.includes(":")) {
    name = drill.split(":")[0].trim();
  } else if (drill.includes("—")) {
    name = drill.split("—")[0].trim();
  }
  name = name.replace(/\(.*\)/g, "").trim();
  const lower = name.toLowerCase();

  if (lower.includes("plank hold") || lower.includes("plank with shoulder")) return "Plank";
  if (lower.includes("side plank hold") || lower.includes("side plank")) return "Side Plank";
  if (lower.includes("rope jump") || lower.includes("jump rope")) return "Rope Jump";
  if (lower.includes("treadmill walk") || lower.includes("12-3-30") || lower.includes("incline walk")) return "12-3-30 Treadmill Walk";
  if (lower.includes("push-up") || lower.includes("push up") || lower.includes("pushups")) return "Push-ups";
  if (lower.includes("jump squat")) return "Jump Squats";
  if (lower.includes("goblet squat") || lower.includes("tempo squat")) return "Tempo Goblet Squat";
  if (lower.includes("squat")) return "Squats";
  if (lower.includes("reverse lunges") || lower.includes("lunges") || lower.includes("lunge")) return "Lunges";
  if (lower.includes("mountain climber")) return "Mountain Climbers";
  if (lower.includes("burpee") || lower.includes("burpees")) return "Burpees";
  if (lower.includes("jumping jack")) return "Jumping Jacks";
  if (lower.includes("high knee")) return "High Knees";
  if (lower.includes("bear crawl")) return "Bear Crawl";
  if (lower.includes("reverse crunch")) return "Reverse Crunch";
  if (lower.includes("russian twist")) return "Russian Twist";
  if (lower.includes("bicycle crunch")) return "Bicycle Crunch";
  if (lower.includes("dead bug")) return "Dead Bug";
  if (lower.includes("flutter kick")) return "Flutter Kicks";
  if (lower.includes("glute bridge") || lower.includes("glute bridges")) return "Glute Bridge & Isometric Hold";
  if (lower.includes("arm circles") || lower.includes("torso twists")) return "Active Arm Circles & Core Bracing";
  if (lower.includes("hip opener") || lower.includes("hip openers")) return "90/90 Active Hip Opener";
  if (lower.includes("cat-cow") || lower.includes("cat cow")) return "Primal Cat-Cow Spinal Waves";
  if (lower.includes("spiderman") || lower.includes("chest rotations")) return "World's Greatest Stretch Complex";
  if (lower.includes("cobra pose") || lower.includes("cobra")) return "Prone Cobra Chest Opener";
  if (lower.includes("hamstring stretch")) return "Full Posterior Muscle Release Stretch";
  if (lower.includes("child's pose") || lower.includes("deep breathing")) return "Deep Diaphragmatic Box Breathing";

  return name;
};

export interface ParsedDrill {
  raw: string;
  name: string;
  libName: string;
  prescription: string;
  intensity: string;
  muscles: string[];
  coachingCue: string;
  caloriesEst: string;
}

export const parseDrillDetails = (drill: string, sectionType: string): ParsedDrill => {
  let name = drill;
  let prescription = "";
  
  if (drill.includes(":")) {
    const parts = drill.split(":");
    name = parts[0].trim();
    prescription = parts.slice(1).join(":").trim();
  } else if (drill.includes("—")) {
    const parts = drill.split("—");
    name = parts[0].trim();
    prescription = parts.slice(1).join("—").trim();
  } else {
    name = drill;
    prescription = "Prescribed Protocol";
  }

  const cleanName = name.replace(/\(.*\)/g, "").trim();
  const libName = mapDrillToLibraryName(drill);
  const lower = drill.toLowerCase();

  let intensity = "High Intensity";
  let muscles = ["Abdominal Wall", "Core"];
  let coachingCue = "Engage deep transverse abdominis by drawing navel inward; maintain continuous rhythmic breathing.";
  let caloriesEst = "80-120 kcal";

  if (sectionType.includes("core") || sectionType.includes("01")) {
    intensity = "Deep Core Compression";
    muscles = ["Transverse Abdominis", "Obliques", "Rectus Abdominis"];
    coachingCue = "Tuck pelvis slightly to eliminate anterior pelvic tilt; actively compress core like a tight corset.";
    caloriesEst = "60-90 kcal";
  } else if (sectionType.includes("hiit") || sectionType.includes("02")) {
    intensity = "Anaerobic Burn";
    muscles = ["Cardiovascular", "Full Body", "Lower Abs"];
    coachingCue = "Push maximum explosive speed during work intervals to maximize excess post-exercise oxygen consumption (EPOC).";
    caloriesEst = "120-180 kcal";
  } else if (sectionType.includes("strength") || sectionType.includes("03")) {
    intensity = "Compound Strength";
    muscles = ["Quadriceps", "Glutes", "Pectorals", "Delts"];
    coachingCue = "Focus on full range of motion and deliberate 2-second eccentric lowering to recruit deep motor units.";
    caloriesEst = "100-150 kcal";
  } else if (sectionType.includes("fullBodyCircuit") || sectionType.includes("finisher") || sectionType.includes("04")) {
    intensity = "Peak Incline Finisher";
    muscles = ["Posterior Chain", "Core", "Calves", "Metabolic Engine"];
    coachingCue = "Lock into the target incline pace without resting hands on side rails to force continuous core stabilizing torque.";
    caloriesEst = "150-250 kcal";
  } else if (sectionType.includes("cooldown") || sectionType.includes("05")) {
    intensity = "Recovery Cooldown";
    muscles = ["Spine Decompression", "Hamstrings", "Hip Joint"];
    coachingCue = "Slow down breath cycle to 4-second inhales and 6-second exhales to flush lactic acid accumulation.";
    caloriesEst = "20-40 kcal";
  }

  // Movement-specific refined cues
  if (lower.includes("plank")) {
    muscles = ["Transverse Abdominis", "Shoulder Girdle", "Glutes"];
    coachingCue = "Squeeze glutes and press floor away through forearms; lock ribcage down without sagging hips.";
  } else if (lower.includes("dead bug")) {
    muscles = ["Deep Inner Core", "Lower Abdominals", "Hip Flexors"];
    coachingCue = "Press lumbar spine flat against the ground; slowly extend contralateral limbs with maximum control.";
  } else if (lower.includes("mountain climber")) {
    muscles = ["Rectus Abdominis", "Hip Flexors", "Anterior Deltoids", "Cardio"];
    coachingCue = "Drive knees straight toward chest without elevating hips above shoulder level.";
  } else if (lower.includes("burpee")) {
    muscles = ["Full Body", "Pectorals", "Quadriceps", "Aerobic Capacity"];
    coachingCue = "Land soft on balls of feet; explode upward into triple extension through hips, knees, and ankles.";
  } else if (lower.includes("12-3-30") || lower.includes("treadmill")) {
    muscles = ["Gluteal Complex", "Hamstrings", "Calves", "Metabolic Engine"];
    coachingCue = "Keep spine vertical at 12% incline; pump arms naturally and avoid gripping handles to force core stability.";
  } else if (lower.includes("squat")) {
    muscles = ["Quadriceps", "Gluteus Maximus", "Adductor Magnus"];
    coachingCue = "Push knees outward tracking over toes; sink hips below parallel while maintaining an upright posture.";
  } else if (lower.includes("push-up") || lower.includes("push up")) {
    muscles = ["Pectoralis Major", "Anterior Deltoids", "Triceps", "Core Bracing"];
    coachingCue = "Maintain a rigid plank; tuck elbows at 45-degrees and touch chest gently before pressing up.";
  } else if (lower.includes("russian twist")) {
    muscles = ["Internal & External Obliques", "Transverse Abdominis"];
    coachingCue = "Elevate feet slightly, keep spine neutral, and rotate torso through ribcage with a distinct 1s pause.";
  } else if (lower.includes("bicycle crunch")) {
    muscles = ["Obliques", "Upper/Lower Rectus Abdominis"];
    coachingCue = "Avoid pulling neck; rotate through thoracic spine with smooth 2-second extensions per side.";
  } else if (lower.includes("rope jump")) {
    muscles = ["Calves", "Forearms", "Cardiovascular Conditioning"];
    coachingCue = "Keep jumps low and bouncy on balls of feet; initiate circular rope torque purely from wrists.";
  } else if (lower.includes("bear crawl")) {
    muscles = ["Shoulder Girdle", "Deep Core Bracing", "Quadriceps"];
    coachingCue = "Hover knees 2 inches off floor with flat tabletop back; step opposing limbs in tight synchronization.";
  }

  return {
    raw: drill,
    name: cleanName,
    libName,
    prescription,
    intensity,
    muscles,
    coachingCue,
    caloriesEst
  };
};

// Dynamic workouts progression powered strictly by the authoritative Admin Dashboard Challenge Engine
const getWorkoutForWeekAndDay = (
  week: number, 
  dayNum: number,
  availableExercises: Exercise[] = [],
  _adminOverrides: Record<string, any> = {},
  userFitnessLevel?: string,
  track?: string
) => {
  const daySeq = (week - 1) * 7 + dayNum;
  const userLevel = userFitnessLevel
    ? resolveAthleteTier({ fitnessLevel: userFitnessLevel })
    : resolveAthleteTier(null);
  const isBeginner = userLevel === "beginner";
  const isAdvanced = userLevel === "advanced";
  const difficulty = isBeginner ? "Beginner" : isAdvanced ? "Advanced" : "Intermediate";

  // Muscle groups & themes progression
  const phase = week <= 4 ? "Phase 1: Foundational Core & Metabolic Prep" 
              : week <= 8 ? "Phase 2: HIIT Acceleration & Strength Base" 
              : week <= 12 ? "Phase 3: Progressive Resistance & Caloric Deficit Focus" 
              : week <= 16 ? "Phase 4: High-Velocity Metabolic Conditioning" 
              : "Phase 5: Peak Fat Shred & Sculpt Definition";

  // Delegate strictly to the authoritative Admin Dashboard Challenge Engine
  const enginePlan = getWorkoutForProgramAndDay(
    "belly_fat_shred", 
    daySeq, 
    availableExercises, 
    { fitnessLevel: userLevel, track }
  );

  const title = enginePlan.meta.title || `Day ${dayNum} Workout`;
  const isCardioDay = !!enginePlan.meta.isCardioOnly;
  const isRestDay = !!enginePlan.meta.isRestDay;
  const duration = typeof enginePlan.meta.estimatedDuration === "number" 
    ? `${enginePlan.meta.estimatedDuration} mins` 
    : String(enginePlan.meta.estimatedDuration || "45 mins");
  const calBurn = `${enginePlan.meta.estimatedCalories || 480} kcal estimated`;

  const exerciseMediaMap: Record<string, string> = {};
  const exerciseFormMap: Record<string, string> = {};
  const drills: string[] = [];
  const exercisesList: string[] = [];

  for (const ex of enginePlan.exercises) {
    const cleanName = (ex.exerciseName || (ex as any).name || "").trim();
    if (!cleanName) continue;
    const lower = cleanName.toLowerCase();
    if (ex.gifUrl !== undefined) {
      exerciseMediaMap[lower] = ex.gifUrl;
    }
    const sanitizedInstr = sanitizeFormInstructions((ex as any).formInstructions);
    if (sanitizedInstr) {
      exerciseFormMap[lower] = sanitizedInstr;
    }
    exercisesList.push(cleanName);
    const setsStr = ex.sets || 3;
    const repsStr = ex.reps || (isBeginner ? "10-12 reps" : "12-15 reps");
    drills.push(`${cleanName}: ${setsStr} sets x ${repsStr}`);
  }

  // Segment drills into main workout sections (Zero Warm-Up Policy for Belly Fat Shred)
  let coreDrills: string[] = [];
  let hiitDrills: string[] = [];
  let strengthDrills: string[] = [];
  const finisherDrills: string[] = [];
  let cooldownDrills: string[] = [];

  if (isCardioDay) {
    const dist = enginePlan.meta.cardioDistance || "5 to 10 KM";
    hiitDrills.push(`Cardio Assignment: ${dist} Aerobic Session (Zone 2)`);
    drills.forEach(d => {
      const lower = d.toLowerCase();
      if (lower.includes("stretch") || lower.includes("breathing") || lower.includes("reset")) {
        cooldownDrills.push(d);
      } else {
        coreDrills.push(d);
      }
    });
  } else if (isRestDay) {
    drills.forEach(d => cooldownDrills.push(d));
    if (enginePlan.exercises.length === 0 && cooldownDrills.length === 0) {
      cooldownDrills.push("Restorative Box Breathing Reset — 5 mins");
      cooldownDrills.push("Spine & Hip Decompression Flow — 10 mins");
    }
  } else {
    // Distribute actual admin/configured exercises across main training sections (no warm-up section)
    enginePlan.exercises.forEach(ex => {
      const cleanName = (ex.exerciseName || (ex as any).name || "").trim();
      if (!cleanName) return;
      const lower = cleanName.toLowerCase();
      const cat = (ex.category || "").toLowerCase();
      const presc = `${ex.sets || 3} sets x ${ex.reps || (isBeginner ? "10-12 reps" : "12 reps")}`;
      const drillStr = `${cleanName}: ${presc}`;

      if (cat.includes("core") || cat.includes("abs") || lower.includes("plank") || lower.includes("crunch") || lower.includes("twist")) {
        coreDrills.push(drillStr);
      } else if (cat.includes("hiit") || cat.includes("cardio") || lower.includes("burpee") || lower.includes("climber")) {
        hiitDrills.push(drillStr);
      } else if (lower.includes("stretch") || lower.includes("breathing") || lower.includes("reset")) {
        cooldownDrills.push(drillStr);
      } else {
        strengthDrills.push(drillStr);
      }
    });
  }

  return {
    phase,
    difficulty,
    duration,
    calBurn,
    title,
    warmup: [] as string[],
    core: coreDrills,
    hiit: hiitDrills,
    strength: strengthDrills,
    fullBodyCircuit: finisherDrills,
    cooldown: cooldownDrills,
    modifications: {
      beginner: "Scale cardio work-to-rest ratio. Use bodyweight and controlled cadence.",
      intermediate: "Add light dumbbells. Maintain steady pace at full duration.",
      advanced: "Increase dumbbell weights. Focus on explosive concentric tempo."
    },
    exercisesList: exercisesList.length > 0 ? exercisesList : drills.map(d => d.split(":")[0]),
    exerciseMediaMap,
    exerciseFormMap,
    isCardioDay,
    isRestDay
  };
};

interface BoldDrillCardProps {
  drill: string;
  sectionType: string;
  sectionTitle: string;
  stepNumber: string;
  drillIndex: number;
  isDark: boolean;
  isCompleted?: boolean;
  onToggleComplete?: () => void;
  accentColor?: string;
  customGifUrl?: string;
}

const BoldDrillCard: React.FC<BoldDrillCardProps> = React.memo(({
  drill,
  sectionType,
  sectionTitle,
  stepNumber,
  drillIndex,
  isDark,
  isCompleted,
  onToggleComplete,
  accentColor = "#D32F2F",
  customGifUrl
}) => {
  const details = React.useMemo(() => parseDrillDetails(drill, sectionType), [drill, sectionType]);
  const authentic = React.useMemo(() => resolveAuthenticExercise(details.libName || details.name, customGifUrl), [details.libName, details.name, customGifUrl]);
  const finalMediaUrl = customGifUrl !== undefined ? customGifUrl : authentic.gifUrl;

  return (
    <div
      className={`group relative rounded-3xl overflow-hidden border transition-all duration-300 hover:shadow-2xl flex flex-col justify-between ${
        isCompleted
          ? "bg-emerald-50 dark:bg-emerald-950/25 border-emerald-500/40"
          : "bg-white dark:bg-[#121216] border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50 shadow-sm dark:shadow-lg"
      }`}
    >
      {/* Frameless Edge-to-Edge Bold Media Header */}
      <div className="relative w-full aspect-[16/10] workout-media-frameless flex items-center justify-center overflow-hidden">
        <UnifiedExerciseMedia
          exerciseName={details.name || authentic.name}
          mediaUrl={finalMediaUrl}
          fallbackType="dumbbell"
          className="w-full h-full object-contain workout-gif-display workout-gif-bold group-hover:scale-105 transition-transform duration-500"
        />

        {/* Subtle Bottom Vignette */}
        <div className="workout-media-vignette" />

        {/* Top Badges */}
        <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2 z-10 pointer-events-none">
          <span className="workout-media-badge">
            {stepNumber} • {sectionTitle}
          </span>
          <span
            className={`text-[9px] font-mono font-bold uppercase tracking-wider px-2.5 py-1 rounded-full backdrop-blur-md shadow-sm ${
              isCompleted
                ? "bg-emerald-500 text-white font-black"
                : "bg-black/80 text-amber-400 border border-[var(--border)] dark:border-white/15"
            }`}
          >
            {isCompleted ? "✔ COMPLETED" : details.intensity}
          </span>
        </div>

        {/* Bottom Prescription & Calorie Overlay on Media */}
        <div className="absolute bottom-2.5 inset-x-3 flex items-end justify-between z-10 pointer-events-none">
          <div className="bg-black/80 backdrop-blur-md border border-[var(--border)] dark:border-white/15 px-3 py-1 rounded-xl max-w-[70%] truncate shadow-sm">
            <span className="text-[10px] font-mono font-bold text-white tracking-wide truncate block">
              ⏱ {details.prescription}
            </span>
          </div>
          <span className="text-[9px] font-mono font-bold text-emerald-400 bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-lg border border-emerald-500/20 shadow-sm shrink-0">
            🔥 {details.caloriesEst}
          </span>
        </div>
      </div>

      {/* Card Content */}
      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <h4
              className={`text-base sm:text-lg font-black uppercase font-display leading-tight tracking-tight ${
                isCompleted ? "text-emerald-700 dark:text-emerald-400" : "text-[#171717] dark:text-white"
              }`}
            >
              {authentic.name}
            </h4>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[9px] font-mono font-black uppercase tracking-wider text-[#8A6D12] dark:text-[#F4D06F] bg-[#D4AF37]/15 dark:bg-[#D4AF37]/10 px-2.5 py-0.5 rounded-full border border-[#D4AF37]/30">
              {authentic.name}
            </span>
            <span className="text-[9px] font-mono text-[#666666] dark:text-neutral-400 uppercase font-semibold">
              Drill #{drillIndex + 1}
            </span>
          </div>

          {/* Biomechanical Pro Coaching Cue */}
          <p className="text-xs leading-relaxed font-medium text-[#333333] dark:text-neutral-300">
            {details.coachingCue}
          </p>

          {/* Target Muscle Badges */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {details.muscles.map((m, idx) => (
              <span
                key={idx}
                className="text-[9px] font-mono font-semibold px-2 py-0.5 rounded-md bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-800"
              >
                {m}
              </span>
            ))}
          </div>
        </div>

        {/* Action Toggle */}
        <div className="pt-3 border-t border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-3">
          <span className="text-[10px] font-mono font-bold text-[#666666] dark:text-neutral-400 uppercase tracking-wide">
            Target Focus Drill
          </span>
          {onToggleComplete && (
            <button
              onClick={onToggleComplete}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-mono font-bold uppercase transition flex items-center gap-1.5 cursor-pointer shadow-sm touch-manipulation ${
                isCompleted
                  ? "bg-emerald-600 text-white hover:bg-emerald-700 shadow-emerald-500/20"
                  : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 hover:bg-[#E53935] hover:text-white border border-[#D4D4D4] dark:border-neutral-700"
              }`}
            >
              {isCompleted ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <Play className="w-3 h-3 fill-current" />}
              {isCompleted ? "Done" : "Check Off"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

export default function BellyFatShredView() {
  const { user, setView, theme, recordProgramStopPoint, markProgramWorkoutComplete } = useApp();
  const { exercises: centralizedExercises } = useCentralizedExercises();
  const [selectedTrack, setSelectedTrack] = useState<"Men" | "Women">(() => (
    user?.gender?.toLowerCase() === "female" ? "Women" : "Men"
  ));
  const [activeTab, setActiveTab] = useState<"dashboard" | "workouts" | "home-workouts" | "running" | "nutrition" | "analytics" | "coaching">("workouts");
  const [isPlayingHomeWorkout, setIsPlayingHomeWorkout] = useState(false);
  const hasAutoLedRef = useRef<boolean>(false);
  const [celebrationModalData, setCelebrationModalData] = useState<{
    isOpen: boolean;
    completedDay: number;
    totalDays: number;
    streakCount: number;
    caloriesBurned: number;
    exercisesCount: number;
  } | null>(null);
  const [favoriteExercises, setFavoriteExercises] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("alex_fitness_favorite_home_exercises");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isCircuitFavorited, setIsCircuitFavorited] = useState(() => {
    try {
      return localStorage.getItem("alex_fitness_circuit_favorited") === "true";
    } catch {
      return false;
    }
  });

  const toggleFavoriteExercise = (id: string) => {
    let next;
    if (favoriteExercises.includes(id)) {
      next = favoriteExercises.filter((x) => x !== id);
    } else {
      next = [...favoriteExercises, id];
    }
    setFavoriteExercises(next);
    localStorage.setItem("alex_fitness_favorite_home_exercises", JSON.stringify(next));
  };

  const toggleCircuitFavorite = () => {
    const next = !isCircuitFavorited;
    setIsCircuitFavorited(next);
    localStorage.setItem("alex_fitness_circuit_favorited", next ? "true" : "false");
  };

  // Keep position on activeTab change
  const [progress, setProgress] = useState<BellyFatShredProgress | null>(null);
  const [loadingDb, setLoadingDb] = useState(true);
  const [savingDb, setSavingDb] = useState(false);
  const [logWeightVal, setLogWeightVal] = useState("");
  const [logWaistVal, setLogWaistVal] = useState("");
  const [logPhotoUrl, setLogPhotoUrl] = useState("");

  // Program schedule overrides (synced with Admin Workout Challenge Engine)
  const [programScheduleOverrides, setProgramScheduleOverrides] = useState<Record<string, any>>(() => {
    return getScheduleOverrides();
  });

  useEffect(() => {
    const unsub = subscribeScheduleOverrides((updated) => {
      setProgramScheduleOverrides(updated);
    });
    return () => {
      unsub();
    };
  }, []);

  const isAdmin = Boolean(user?.role === "admin" || (user?.email && isEmailAdmin(user.email)));
  const [isPurgingSplit, setIsPurgingSplit] = useState(false);
  const [purgeSuccessMsg, setPurgeSuccessMsg] = useState<string | null>(null);
  const [shredNotice, setShredNotice] = useState<{ type: "info" | "success" | "error"; text: string } | null>(null);
  const [confirmRestartProgram, setConfirmRestartProgram] = useState(false);
  const [confirmQuitGuide, setConfirmQuitGuide] = useState(false);

  const handlePurgeMismatchedWorkouts = async () => {
    if (!progress) return;
    setIsPurgingSplit(true);
    try {
      const cycleDay = ((progress.currentDay - 1) % 7) + 1;
      const splitResolver = PROGRAM_SPLIT_DEFINITIONS["belly_fat_shred"];
      const splitDef = splitResolver 
        ? splitResolver(cycleDay) 
        : { categoryTitle: workoutInfo.title, targetMuscles: ["Core", "Abs"], isCardioOnly: false, cardioDistance: undefined };
      
      const daySeq = (progress.currentWeek - 1) * 7 + progress.currentDay;
      const dayKey = String(daySeq);
      const cycleKey = `cycle_${progress.currentDay}`;
      const trackKey = selectedTrack.toLowerCase();
      const targetProgKey = `belly_fat_shred_${trackKey}`;
      const bellyOverrides = resolveProgramOverridesObject(programScheduleOverrides, "belly_fat_shred", trackKey, daySeq) || {};
      const currentOverride = bellyOverrides[dayKey] || bellyOverrides[cycleKey];

      // Current items to audit
      const currentItems: ChallengeExerciseItem[] = (currentOverride && Array.isArray(currentOverride.exercises) && currentOverride.exercises.length > 0)
        ? currentOverride.exercises
        : workoutInfo.exercisesList.map((name: string, idx: number) => ({
            id: `bfs_${progress.currentDay}_${idx}`,
            exerciseName: name,
            category: splitDef.categoryTitle,
            targetMuscle: splitDef.targetMuscles[0] || "Core",
            sets: 3,
            reps: "12 reps",
            order: idx
          }));

      const result = purgeMismatchedExercisesFromRoutine(
        currentItems,
        splitDef.targetMuscles,
        splitDef.categoryTitle,
        centralizedExercises || [],
        "belly_fat_shred",
        progress.currentDay
      );

      const isCardioOnly = Boolean((splitDef as any)?.isCardioOnly);
      const cardioDistance = (splitDef as any)?.cardioDistance || (progress.currentDay === 3 || progress.currentDay === 7 ? "5 to 10 KM" : undefined);

      const updatedDayData = {
        ...(currentOverride || {}),
        title: splitDef.categoryTitle,
        category: splitDef.categoryTitle,
        focus: splitDef.categoryTitle,
        isCardioOnly,
        cardioDistance,
        exercises: result.cleanedExercises,
        updatedAt: new Date().toISOString()
      };

      const updatedAllBelly = {
        ...bellyOverrides,
        [dayKey]: updatedDayData,
        [cycleKey]: updatedDayData
      };

      const newAllOverrides = {
        ...programScheduleOverrides,
        [targetProgKey]: updatedAllBelly,
        ...(trackKey === "men" ? { belly_fat_shred: updatedAllBelly } : {})
      };

      setProgramScheduleOverrides(newAllOverrides);
      setScheduleOverridesFromAdmin(newAllOverrides);

      let cloudSaveFailed = false;
      try {
        const token = await getFirebaseIdToken();
        const saveHeaders: Record<string, string> = { "Content-Type": "application/json" };
        if (token) saveHeaders["Authorization"] = `Bearer ${token}`;
        const res = await fetch("/api/admin/programs/save-day-override", {
          method: "POST",
          headers: saveHeaders,
          body: JSON.stringify({
            programId: "belly_fat_shred",
            track: trackKey,
            targetProgramKey: targetProgKey,
            dayNumber: daySeq,
            dayOverride: updatedDayData,
            user: { email: user?.email, role: user?.role }
          })
        });
        const resData = await res.json().catch(() => ({}));
        if (!res.ok || resData?.cloudSaved === false) {
          cloudSaveFailed = true;
        }
      } catch (err) {
        cloudSaveFailed = true;
        console.warn("Server save error (cached locally):", err);
      }

      if (cloudSaveFailed) {
        setPurgeSuccessMsg("Saved on this server only. NOT permanent. Check Firestore quota/logs.");
      } else if (result.removedNames.length > 0) {
        setPurgeSuccessMsg(`🧹 Purged ${result.removedNames.length} mismatched workout(s): ${result.removedNames.join(", ")}. Split reset to strictly contain only valid ${splitDef.categoryTitle} exercises!`);
      } else {
        setPurgeSuccessMsg(`✨ Zero mismatched workouts found! Every drill in this split 100% authentically belongs to ${splitDef.categoryTitle}.`);
      }

      setTimeout(() => setPurgeSuccessMsg(null), 6000);
    } catch (err: any) {
      console.error("Purge error:", err);
      setShredNotice({ type: "error", text: "Error purging workouts: " + (err?.message || String(err)) });
    } finally {
      setIsPurgingSplit(false);
    }
  };
  const [logPhotoNote, setLogPhotoNote] = useState("");
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [showProgressCameraModal, setShowProgressCameraModal] = useState(false);
  const [currentDayTimer, setCurrentDayTimer] = useState<number | null>(null);
  const [timerActive, setTimerActive] = useState(false);
  const [premiumProgramContent, setPremiumProgramContent] = useState<any>(null);
  const [fetchingPremiumContent, setFetchingPremiumContent] = useState(false);

  // Interactive Daily Shred Guide Companion states
  const [activeGuideStep, setActiveGuideStep] = useState<number | null>(null);
  const [guideTimerSeconds, setGuideTimerSeconds] = useState<number>(0);
  const [guideTimerRunning, setGuideTimerRunning] = useState<boolean>(false);
  const [completedGuideDrills, setCompletedGuideDrills] = useState<Record<string, boolean>>({});
  const [workoutPlayerIndex, setWorkoutPlayerIndex] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(`fit_belly_ex_idx_${user?.uid || "guest"}`);
      const parsed = saved ? parseInt(saved, 10) : NaN;
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    } catch {
      return 0;
    }
  });
  const [guidePlayerIndex, setGuidePlayerIndex] = useState<number>(0);

  // Default weight / waist if history empty
  const defaultWeight = user?.weight || 80;
  const defaultWaist = 90;

  const [emailSending, setEmailSending] = useState(false);
  const [emailSuccess, setEmailSuccess] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  const handleSendBellyFatShredReminder = async () => {
    if (!user) return;
    setEmailSending(true);
    setEmailSuccess(null);
    setEmailError(null);
    try {
      await queueBellyFatShredReminderEmail(
        user.email,
        user.displayName || "Athlete",
        progress?.currentWeek || 1,
        progress?.currentDay || 1
      );
      setEmailSuccess("Success! An automated Belly Fat Shred reminder email has been queued in Firestore. The Mail Extension will dispatch it shortly.");
    } catch (err: any) {
      console.error("Error sending belly fat shred reminder email:", err);
      setEmailError(err.message || "Could not queue reminder email. Please check internet connection.");
    } finally {
      setEmailSending(false);
    }
  };

  const fetchProgramContent = async () => {
    if (!user) return;
    setFetchingPremiumContent(true);
    try {
      const token = auth?.currentUser ? await auth.currentUser.getIdToken() : null;
      if (!token) return;
      const res = await fetch("/api/premium/belly-fat-shred/content", {
        headers: {
          "Authorization": `Bearer ${token}`
        }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setPremiumProgramContent(data);
        }
      }
    } catch (e) {
      console.error("Error fetching premium program content:", e);
    } finally {
      setFetchingPremiumContent(false);
    }
  };

  useEffect(() => {
    if (user && (user.subscriptionStatus === "premium" || user.role === "admin")) {
      fetchProgramContent();
    }
  }, [user]);

  // Interactive Daily Shred Guide Companion stopwatch timer
  useEffect(() => {
    let interval: any = null;
    if (guideTimerRunning) {
      interval = setInterval(() => {
        setGuideTimerSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      if (interval) clearInterval(interval);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [guideTimerRunning]);

  // Generate today date string key
  const todayStr = new Date().toISOString().split("T")[0];

  useEffect(() => {
    loadUserData();
  }, [user?.uid]);

  const loadUserData = async () => {
    const uid = user?.uid || "guest";
    const localKey = `belly_fat_shred_progress_${uid}`;
    const cached = localStorage.getItem(localKey);
    let initialProgress: BellyFatShredProgress = {
      userId: uid,
      currentWeek: 1,
      currentDay: 1,
      completedWorkouts: [],
      completedRuns: [],
      waterIntake: 0,
      lastHydrationReset: todayStr,
      hydrationHistory: {},
      walkingHistory: {},
      nutritionChecklist: {},
      weightHistory: [
        { date: "2026-07-01", value: defaultWeight },
        { date: "2026-07-08", value: defaultWeight - 0.8 }
      ],
      waistHistory: [
        { date: "2026-07-01", value: defaultWaist },
        { date: "2026-07-08", value: defaultWaist - 0.5 }
      ],
      progressPhotos: [
        { date: "2026-07-01", url: "/images/belly-fat-shred-hero.png", note: "Initial transformation baseline" }
      ],
      achievements: ["welcomed_to_shred"],
      streaks: {
        workoutStreak: 0,
        hydrationStreak: 0,
        runningStreak: 0
      },
      lemonCucumberCompleted: [],
      dailyChecklistHistory: {},
      reminders: {
        workout: true,
        water: true,
        running: true,
        meal: true,
        walk: true,
        hydration: true,
        lemonCucumber: true
      }
    };

    if (cached) {
      try {
        initialProgress = JSON.parse(cached);
        setProgress(initialProgress);
        setLoadingDb(false);
      } catch (e) {
        console.warn("Could not parse cached program progress", e);
        setLoadingDb(true);
      }
    } else {
      setLoadingDb(true);
    }

    // 2. Firestore integration load (capped at 1500ms so startup never stalls)
    const authUid = !isMockFirebase ? await waitForVerifiedFirebaseUid(user?.uid) : null;
    if (authUid) {
      try {
        const docRef = doc(db, "belly_fat_shred_progress", authUid);
        const docSnap = await Promise.race([
          getDoc(docRef),
          new Promise<null>(resolve => setTimeout(() => resolve(null), 1500))
        ]);
        if (docSnap && docSnap.exists()) {
          const dbData = docSnap.data() as BellyFatShredProgress;
          initialProgress = { ...initialProgress, ...dbData };
        }
      } catch (err) {
        console.warn("Firestore progress load notice:", err);
      }
    }

    // Apply daily resets for hydration
    if (initialProgress.lastHydrationReset !== todayStr) {
      // Archive yesterday's water to history
      if (initialProgress.waterIntake > 0) {
        initialProgress.hydrationHistory[initialProgress.lastHydrationReset] = initialProgress.waterIntake;
      }
      initialProgress.waterIntake = 0;
      initialProgress.lastHydrationReset = todayStr;
      
      // Calculate hydration streak
      const targetWater = user?.gender?.toLowerCase() === "male" ? 4 : 3;
      let perfectStreak = initialProgress.streaks?.hydrationStreak || 0;
      // If yesterday was met, streak increment, else reset
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yesterdayStr = yesterday.toISOString().split("T")[0];
      const yesterdayAmount = initialProgress.hydrationHistory?.[yesterdayStr] || 0;
      if (yesterdayAmount >= targetWater) {
        perfectStreak += 1;
      }
      if (!initialProgress.streaks) {
        initialProgress.streaks = { workoutStreak: 0, hydrationStreak: 0, runningStreak: 0 };
      }
      initialProgress.streaks.hydrationStreak = perfectStreak;
    }

    setProgress(initialProgress);
    setLoadingDb(false);
  };

  // Land on the Challenge Overview page on open unless explicitly resuming straight to the GIF player
  useEffect(() => {
    if (hasAutoLedRef.current) return;
    if (loadingDb || !progress) return;
    hasAutoLedRef.current = true;
    setActiveTab("workouts");
    let shouldFocusPlayer = false;
    try {
      shouldFocusPlayer = window.sessionStorage.getItem("afh_focus_gif_player") === "1";
      window.sessionStorage.removeItem("afh_focus_gif_player");
    } catch {}
    if (shouldFocusPlayer) {
      scrollToGifPlayer("belly-gif-player-stage");
    }
  }, [loadingDb, Boolean(progress)]);

  // Sync stop point to central AppContext whenever week/day/exercise updates
  useEffect(() => {
    try {
      localStorage.setItem(`fit_belly_ex_idx_${user?.uid || "guest"}`, String(workoutPlayerIndex));
    } catch {}
    if (progress && recordProgramStopPoint) {
      const daySeq = (progress.currentWeek - 1) * 7 + progress.currentDay;
      const workoutName = `Day ${daySeq}: Core & Metabolic Shred`;
      const workoutId = `bf-d${daySeq}`;
      recordProgramStopPoint(
        "belly_fat_shred",
        workoutName,
        workoutId,
        progress.currentDay,
        progress.currentWeek,
        {
          currentWeek: progress.currentWeek,
          currentDay: progress.currentDay,
          completedCount: progress.completedWorkouts.length,
          currentWorkoutIndex: workoutPlayerIndex
        }
      );
    }
  }, [progress?.currentWeek, progress?.currentDay, progress?.completedWorkouts?.length, workoutPlayerIndex]);

  const syncProgress = async (updated: BellyFatShredProgress) => {
    if (!user?.uid || typeof user.uid !== "string" || !user.uid.trim()) return;
    setProgress(updated);
    localStorage.setItem(`belly_fat_shred_progress_${user.uid.trim()}`, JSON.stringify(updated));

    const authUid = !isMockFirebase ? getVerifiedFirebaseUid(user.uid) : null;
    if (authUid) {
      setSavingDb(true);
      try {
        const docRef = doc(db, "belly_fat_shred_progress", authUid);
        await safeFirestoreSetDoc(docRef, cleanFirestoreData(updated), { merge: true });
      } catch (err) {
        console.warn("Notice syncing belly fat progress:", err);
      } finally {
        setSavingDb(false);
      }
    }
  };

  const handleCompleteHomeWorkout = async (caloriesBurned: number, durationMinutes: number) => {
    if (!progress || !user) return;
    
    // Create copy of progress
    const updated = { ...progress };
    
    // Add workout completion key
    const wKey = `home_circuit_week_${progress.currentWeek}_day_${progress.currentDay}_${Date.now()}`;
    if (!updated.completedWorkouts.includes(wKey)) {
      updated.completedWorkouts.push(wKey);
    }
    
    // Update workout streaks
    if (!updated.streaks) {
      updated.streaks = { workoutStreak: 0, hydrationStreak: 0, runningStreak: 0 };
    }
    let currentStreak = updated.streaks.workoutStreak || 0;
    currentStreak += 1;
    updated.streaks.workoutStreak = currentStreak;
    
    // Unlock achievement badge
    if (!updated.achievements.includes("cardio_circuit_champion")) {
      updated.achievements.push("cardio_circuit_champion");
    }
    
    // Set daily checklist habit to completed
    const dayKey = todayStr;
    const currentHabits = updated.dailyChecklistHistory[dayKey] || {
      workout: false,
      run: false,
      water: false,
      lemonCucumber: false,
      mealWalks: { breakfast: false, lunch: false, dinner: false },
      healthyMeals: false,
      sleep: false,
      stretch: false,
    };
    currentHabits.workout = true;
    updated.dailyChecklistHistory[dayKey] = currentHabits;
    
    // Trigger progress update and synchronize to Firestore/LocalStorage
    setProgress(updated);
    await syncProgress(updated);
    recordCompletedDay({
      caloriesBurned,
      durationMinutes,
      dayNumber: (progress.currentWeek - 1) * 7 + progress.currentDay
    });
    
    setIsPlayingHomeWorkout(false);
  };

  // Active workout definition dynamically resolved BEFORE any conditional returns (preserves React hook order)
  const resolvedWeek = progress?.currentWeek || 1;
  const resolvedDay = progress?.currentDay || 1;
  const currentSeqDay = (resolvedWeek - 1) * 7 + resolvedDay;
  const bellyOverrides = resolveProgramOverridesObject(
    programScheduleOverrides,
    "belly_fat_shred",
    selectedTrack.toLowerCase(),
    currentSeqDay
  ) || {};
  const athleteLevel = resolveAthleteTier(user);
  const workoutInfo = useMemo(() => {
    return getWorkoutForWeekAndDay(
      resolvedWeek,
      resolvedDay,
      centralizedExercises,
      bellyOverrides,
      athleteLevel,
      selectedTrack.toLowerCase()
    );
  }, [resolvedWeek, resolvedDay, centralizedExercises, bellyOverrides, athleteLevel, selectedTrack]);

  const [customizerOpenTrigger, setCustomizerOpenTrigger] = useState(0);
  const [isWorkoutExecutionMode, setIsWorkoutExecutionMode] = useState(false);
  const {
    resolvedSchedule,
    memberState,
    isDayCompleted,
    savingPreferences,
    saveWeeklySchedulePreferences,
    recordCompletedDay,
    recordCompletedExercise
  } = useUniversalProgramSchedule({
    programId: "belly_fat_shred",
    dayNumber: currentSeqDay,
    track: selectedTrack.toLowerCase(),
    tier: athleteLevel as "beginner" | "intermediate" | "advanced"
  });
  const { cardioDone: combinedCardioDone, markCardioDone: markCombinedCardioDone } =
    useCombinedCardioDone("belly_fat_shred", currentSeqDay);

  const shredScheduleData = useMemo(() => {
    type ShredPlayerExercise = SequentialWorkoutExercise & {
      drillId: string;
      intensity: string;
      caloriesEst: string;
      sectionKey: string;
    };

    if (resolvedSchedule.isMemberCustomized && resolvedSchedule.workoutExercises.length > 0) {
      const customExercises: ShredPlayerExercise[] = resolvedSchedule.workoutExercises.map((ex, idx) => {
        const auth = resolveAuthenticExercise(ex.name, ex.gifUrl);
        return {
          id: ex.id || `bfs_custom_${idx}`,
          drillId: ex.id || `bfs_custom_${idx}`,
          name: auth.name,
          sectionLabel: resolvedSchedule.weekdayLabel || "Custom Day",
          sectionKey: "custom",
          sets: ex.sets ? `${ex.sets} sets` : undefined,
          reps: ex.reps || "12 reps",
          rest: ex.restTime || "60s",
          muscleGroups: ex.targetMuscle ? [ex.targetMuscle] : ["Full Body"],
          instructions: ex.instructions || "Execute movement with controlled tempo and strict core compression.",
          formInstructions:
            ex.formInstructions ||
            resolveExerciseFormInstructions(
              { id: ex.id, name: auth.name, exerciseName: ex.name },
              centralizedExercises
            ),
          mediaUrl: ex.gifUrl || auth.gifUrl,
          intensity: "Custom Protocol",
          caloriesEst: "100-150 kcal"
        };
      });
      return {
        exercises: customExercises,
        sections: [
          {
            key: "custom",
            title: resolvedSchedule.title,
            label: `${resolvedSchedule.weekdayLabel || "Custom"} Routine`,
            count: customExercises.length,
            startIndex: 0
          }
        ]
      };
    }

    const rawSections = [
      { key: "core", stepIndex: 0, title: "01. Midsection Compression", label: "01 • Midsection", drills: workoutInfo.core },
      { key: "hiit", stepIndex: 1, title: "02. Metabolic HIIT", label: "02 • HIIT Burn", drills: workoutInfo.hiit },
      { key: "strength", stepIndex: 2, title: "03. Compound Strength", label: "03 • Strength", drills: workoutInfo.strength },
      { key: "fullBodyCircuit", stepIndex: 3, title: "04. Finisher & 12-3-30", label: "04 • Finisher", drills: workoutInfo.fullBodyCircuit },
      { key: "cooldown", stepIndex: 4, title: "05. Recovery Cooldown", label: "05 • Cooldown", drills: workoutInfo.cooldown }
    ];

    const playerExercises: ShredPlayerExercise[] = [];
    const sections: Array<{ key: string; title: string; label: string; count: number; startIndex: number }> = [];

    for (const sec of rawSections) {
      if (!Array.isArray(sec.drills) || sec.drills.length === 0) continue;
      const startIndex = playerExercises.length;
      sections.push({
        key: sec.key,
        title: sec.title,
        label: sec.label,
        count: sec.drills.length,
        startIndex
      });
      sec.drills.forEach((drill, idx) => {
        const details = parseDrillDetails(drill, sec.key);
        const overrideUrl = workoutInfo.exerciseMediaMap?.[drill] || workoutInfo.exerciseMediaMap?.[details.name];
        const authentic = resolveAuthenticExercise(details.libName || details.name, overrideUrl);
        playerExercises.push({
          id: `step_${sec.stepIndex}_drill_${idx}`,
          drillId: `step_${sec.stepIndex}_drill_${idx}`,
          name: authentic.name,
          sectionLabel: sec.label,
          sectionKey: sec.key,
          reps: details.prescription,
          muscleGroups: details.muscles,
          instructions: details.coachingCue,
          formInstructions:
            (workoutInfo as any).exerciseFormMap?.[details.name.toLowerCase()] ||
            (workoutInfo as any).exerciseFormMap?.[(details.libName || "").toLowerCase()] ||
            resolveExerciseFormInstructions(
              { name: authentic.name, exerciseName: details.libName || details.name },
              centralizedExercises
            ),
          mediaUrl: overrideUrl !== undefined ? overrideUrl : authentic.gifUrl,
          intensity: details.intensity,
          caloriesEst: details.caloriesEst
        });
      });
    }

    return { exercises: playerExercises, sections };
  }, [workoutInfo, centralizedExercises, resolvedSchedule]);

  const isRunScheduled = resolvedSchedule.isCardioOnly || (!resolvedSchedule.isMemberCustomized && workoutInfo.isCardioDay);
  const isLemonScheduled = resolvedDay % 2 !== 0 && resolvedDay <= 5;

  const { programs: catalogPrograms } = useProgramCatalog(false);
  const shredCatalogEntry = catalogPrograms.find((p) => p.id === "belly_fat_shred");
  const isPremiumUser = user?.subscriptionStatus === "premium" || user?.role === "admin";

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F7F7F7] dark:bg-[#0A0A0A] px-3 sm:px-6 lg:px-8 py-6 text-[#171717] dark:text-white">
        <div className="max-w-5xl mx-auto space-y-6">
          <ProgramHeroBanner
            title={shredCatalogEntry?.title || "Belly Fat Shred System"}
            shortDescription={
              shredCatalogEntry?.shortDescription ||
              "Structured core training and cardiovascular fitness program."
            }
            heroImageUrl={shredCatalogEntry?.heroImageUrl || "/assets/programs/belly-fat-shred.jpg"}
            fallbackImageUrl="/assets/programs/belly-fat-shred.jpg"
            duration={shredCatalogEntry?.duration || "150 Days"}
            difficulty={shredCatalogEntry?.difficulty || "Intermediate"}
            isPremium={shredCatalogEntry?.isPremium ?? true}
            enrolled={false}
            onBackToChallenges={() => setView("challenges")}
            onPrimaryCta={() => setView("login")}
            primaryCtaLabel="Sign In to Enroll"
          />

          <div className="max-w-md mx-auto bg-white dark:bg-[#141414] border border-black/10 dark:border-[#242424] rounded-3xl p-7 text-center space-y-4">
            <AlertCircle className="w-10 h-10 text-[#E10600] mx-auto" />
            <h2 className="text-lg font-black font-sans uppercase">Member Account Required</h2>
            <p className="text-xs text-[#555555] dark:text-neutral-400">
              Sign in to unlock your daily core conditioning workouts, hydration tracker, and progress matrix.
            </p>
            <button
              type="button"
              onClick={() => setView("login")}
              className="min-h-[44px] w-full px-5 py-3 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider"
            >
              Sign In to Continue
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loadingDb || !progress) {
    return (
      <div className="min-h-screen bg-[#F7F7F7] dark:bg-black flex flex-col items-center justify-center text-[#171717] dark:text-white gap-3">
        <RefreshCw className="w-8 h-8 text-[#E53935] animate-spin" />
        <p className="text-xs font-mono tracking-widest text-[#555555] dark:text-neutral-400 uppercase">
          Synthesizing Transformational Matrix...
        </p>
      </div>
    );
  }

  // Get current day's checklist state
  const dailyHabitState = progress.dailyChecklistHistory[todayStr] || {
    workout: progress.completedWorkouts.includes(`week_${progress.currentWeek}_day_${progress.currentDay}`),
    run: progress.completedRuns.includes(`week_${progress.currentWeek}_run_${progress.currentDay}`),
    water: progress.waterIntake >= (user.gender?.toLowerCase() === "male" ? 4 : 3),
    lemonCucumber: progress.lemonCucumberCompleted.includes(`week_${progress.currentWeek}_day_${progress.currentDay}`),
    mealWalks: progress.walkingHistory[todayStr] || { breakfast: false, lunch: false, dinner: false },
    healthyMeals: progress.nutritionChecklist[todayStr]?.eatenHealthy || false,
    sleep: false,
    stretch: false
  };

  const dailyScore = calculateHabitScore(dailyHabitState, isRunScheduled, isLemonScheduled);

  // Overall calculations
  const totalWeeks = 20;
  const totalDays = 140; // 20 weeks * 7 days
  const elapsedDays = ((progress.currentWeek - 1) * 7) + progress.currentDay - 1;
  const daysRemaining = totalDays - elapsedDays;
  const totalCompletedWorkouts = progress.completedWorkouts.length;
  const totalCompletedRuns = progress.completedRuns.length;
  const completionPercentage = Math.min(100, Math.round((elapsedDays / totalDays) * 100));

  // Hydro limit
  const waterTarget = user.gender?.toLowerCase() === "male" ? 4 : 3;
  const hydrationPercentage = Math.min(100, Math.round((progress.waterIntake / waterTarget) * 100));

  // Run stats
  const totalKmCompleted = totalCompletedRuns * 5; // assumes 5km run average

  // Achievements evaluation
  const checkStreaksAndUnlock = (current: BellyFatShredProgress) => {
    const updatedAchievements = [...current.achievements];
    const totalDone = current.completedWorkouts.length;
    
    if (totalDone >= 7 && !updatedAchievements.includes("7_day_shredder")) {
      updatedAchievements.push("7_day_shredder");
    }
    if (totalDone >= 30 && !updatedAchievements.includes("30_day_shredder")) {
      updatedAchievements.push("30_day_shredder");
    }
    if (totalDone >= 60 && !updatedAchievements.includes("60_day_shredder")) {
      updatedAchievements.push("60_day_shredder");
    }
    if (totalDone >= 90 && !updatedAchievements.includes("90_day_shredder")) {
      updatedAchievements.push("90_day_shredder");
    }
    if (totalDone >= 120 && !updatedAchievements.includes("120_day_shredder")) {
      updatedAchievements.push("120_day_shredder");
    }
    if (totalDone >= 150 && !updatedAchievements.includes("150_day_veteran")) {
      updatedAchievements.push("150_day_veteran");
    }

    return updatedAchievements;
  };

  // Workout Completion
  const handleToggleWorkout = (skipCelebrationModal = false) => {
    const wKey = `week_${progress.currentWeek}_day_${progress.currentDay}`;
    let nextWorkouts = [...progress.completedWorkouts];
    let isCompleted = false;

    if (nextWorkouts.includes(wKey)) {
      nextWorkouts = nextWorkouts.filter(w => w !== wKey);
    } else {
      nextWorkouts.push(wKey);
      isCompleted = true;
    }

    // Update Daily habits
    const habitsHistory = { ...progress.dailyChecklistHistory };
    const todayHabits = habitsHistory[todayStr] || { ...dailyHabitState };
    todayHabits.workout = isCompleted;
    habitsHistory[todayStr] = todayHabits;

    // Workout Streaks Logic
    let nextWorkoutStreak = progress.streaks.workoutStreak;
    if (isCompleted) {
      nextWorkoutStreak += 1;
    } else if (nextWorkoutStreak > 0) {
      nextWorkoutStreak -= 1;
    }

    const updated = {
      ...progress,
      completedWorkouts: nextWorkouts,
      dailyChecklistHistory: habitsHistory,
      streaks: {
        ...progress.streaks,
        workoutStreak: nextWorkoutStreak
      }
    };
    updated.achievements = checkStreaksAndUnlock(updated);
    syncProgress(updated);

    if (isCompleted) {
      const daySeq = (progress.currentWeek - 1) * 7 + progress.currentDay;
      if (markProgramWorkoutComplete) {
        markProgramWorkoutComplete(
          "belly_fat_shred",
          wKey,
          daySeq,
          progress.currentDay,
          progress.currentWeek
        );
      }
      recordDailyWorkoutCompletion("belly_fat_shred", daySeq);
      recordCompletedDay({
        caloriesBurned: 380,
        durationMinutes: 45,
        dayNumber: daySeq
      });
      if (!skipCelebrationModal) {
        setCelebrationModalData({
          isOpen: true,
          completedDay: daySeq,
          totalDays: 140,
          streakCount: nextWorkoutStreak,
          caloriesBurned: 380,
          exercisesCount: 8
        });
      }
    }
  };

  // Run Completion
  const handleToggleRun = () => {
    const rKey = `week_${progress.currentWeek}_run_${progress.currentDay}`;
    let nextRuns = [...progress.completedRuns];
    let isCompleted = false;

    if (nextRuns.includes(rKey)) {
      nextRuns = nextRuns.filter(r => r !== rKey);
    } else {
      nextRuns.push(rKey);
      isCompleted = true;
    }

    // Update Daily habits
    const habitsHistory = { ...progress.dailyChecklistHistory };
    const todayHabits = habitsHistory[todayStr] || { ...dailyHabitState };
    todayHabits.run = isCompleted;
    habitsHistory[todayStr] = todayHabits;

    // Running Streak
    let nextRunningStreak = progress.streaks.runningStreak;
    if (isCompleted) nextRunningStreak += 1;

    const updated = {
      ...progress,
      completedRuns: nextRuns,
      dailyChecklistHistory: habitsHistory,
      streaks: {
        ...progress.streaks,
        runningStreak: nextRunningStreak
      }
    };
    syncProgress(updated);

    if (isCompleted) {
      const daySeq = ((progress.currentWeek - 1) * 7) + progress.currentDay;
      recordDailyWorkoutCompletion("belly_fat_shred", daySeq);
      recordCompletedDay({
        caloriesBurned: 420,
        durationMinutes: 40,
        dayNumber: daySeq
      });
      setCelebrationModalData({
        isOpen: true,
        completedDay: daySeq,
        totalDays: 140,
        streakCount: nextRunningStreak || 1,
        caloriesBurned: 420,
        exercisesCount: 1
      });
    }
  };

  // Lemon Water toggling
  const handleToggleLemonWater = () => {
    const lKey = `week_${progress.currentWeek}_day_${progress.currentDay}`;
    let nextLemons = [...progress.lemonCucumberCompleted];
    let isCompleted = false;

    if (nextLemons.includes(lKey)) {
      nextLemons = nextLemons.filter(l => l !== lKey);
    } else {
      nextLemons.push(lKey);
      isCompleted = true;
    }

    const habitsHistory = { ...progress.dailyChecklistHistory };
    const todayHabits = habitsHistory[todayStr] || { ...dailyHabitState };
    todayHabits.lemonCucumber = isCompleted;
    habitsHistory[todayStr] = todayHabits;

    const updated = {
      ...progress,
      lemonCucumberCompleted: nextLemons,
      dailyChecklistHistory: habitsHistory
    };
    syncProgress(updated);
  };

  // Water Drink Action
  const logWater = (amount: number) => {
    const nextWater = Math.max(0, parseFloat((progress.waterIntake + amount).toFixed(1)));
    
    const habitsHistory = { ...progress.dailyChecklistHistory };
    const todayHabits = habitsHistory[todayStr] || { ...dailyHabitState };
    todayHabits.water = nextWater >= waterTarget;
    habitsHistory[todayStr] = todayHabits;

    const hydroHistory = { ...progress.hydrationHistory };
    hydroHistory[todayStr] = nextWater;

    const updated = {
      ...progress,
      waterIntake: nextWater,
      hydrationHistory: hydroHistory,
      dailyChecklistHistory: habitsHistory
    };
    syncProgress(updated);
  };

  // Reset progress entirely to baseline (inline confirmation, no window.confirm)
  const handleRestartProgram = () => {
    if (!confirmRestartProgram) {
      setConfirmRestartProgram(true);
      return;
    }
    const restarted: BellyFatShredProgress = {
      userId: user.uid,
      currentWeek: 1,
      currentDay: 1,
      completedWorkouts: [],
      completedRuns: [],
      waterIntake: 0,
      lastHydrationReset: todayStr,
      hydrationHistory: {},
      walkingHistory: {},
      nutritionChecklist: {},
      weightHistory: [{ date: todayStr, value: defaultWeight }],
      waistHistory: [{ date: todayStr, value: defaultWaist }],
      progressPhotos: [],
      achievements: ["welcomed_to_shred"],
      streaks: { workoutStreak: 0, hydrationStreak: 0, runningStreak: 0 },
      lemonCucumberCompleted: [],
      dailyChecklistHistory: {},
      reminders: {
        workout: true,
        water: true,
        running: true,
        meal: true,
        walk: true,
        hydration: true,
        lemonCucumber: true
      }
    };
    syncProgress(restarted);
    setConfirmRestartProgram(false);
    setShredNotice({ type: "success", text: "Belly Fat Shred progress has been reset to Day 1." });
  };

  // Interactive Daily Shred Guide Companion Handlers (5 main sections, zero warm-up)
  const handleNextGuideStep = () => {
    if (activeGuideStep === null || !progress) return;
    
    if (activeGuideStep < 4) {
      setActiveGuideStep(activeGuideStep + 1);
    } else if (activeGuideStep === 4) {
      // Complete today's session
      const wKey = `week_${progress.currentWeek}_day_${progress.currentDay}`;
      if (!progress.completedWorkouts.includes(wKey)) {
        handleToggleWorkout();
      }
      setGuideTimerRunning(false);
      setActiveGuideStep(5);
    }
  };

  const handlePrevGuideStep = () => {
    if (activeGuideStep === null || activeGuideStep === 0) return;
    setActiveGuideStep(activeGuideStep - 1);
  };

  const handleToggleGuideDrill = (drillId: string, drillName?: string, repsCompleted?: string) => {
    setCompletedGuideDrills(prev => {
      const nextChecked = !prev[drillId];
      if (nextChecked) {
        recordCompletedExercise({
          id: drillId,
          name: drillName || drillId,
          repsCompleted: repsCompleted || undefined
        });
      }
      return {
        ...prev,
        [drillId]: nextChecked
      };
    });
  };

  // Daily Habits toggle
  const toggleDailyHabit = (key: keyof Omit<DailyHabits, "mealWalks">) => {
    const habitsHistory = { ...progress.dailyChecklistHistory };
    const todayHabits = habitsHistory[todayStr] || { ...dailyHabitState };
    
    // Toggle
    (todayHabits as any)[key] = !(todayHabits as any)[key];
    
    // Handle specific dual states
    if (key === "healthyMeals") {
      const nutritionMap = { ...progress.nutritionChecklist };
      nutritionMap[todayStr] = {
        eatenHealthy: todayHabits.healthyMeals,
        limitedAvoidFoods: nutritionMap[todayStr]?.limitedAvoidFoods || false
      };
      progress.nutritionChecklist = nutritionMap;
    }

    habitsHistory[todayStr] = todayHabits;
    const updated = {
      ...progress,
      dailyChecklistHistory: habitsHistory
    };
    syncProgress(updated);
  };

  // Meal Walks toggles
  const toggleMealWalk = (meal: "breakfast" | "lunch" | "dinner") => {
    const habitsHistory = { ...progress.dailyChecklistHistory };
    const todayHabits = habitsHistory[todayStr] || { ...dailyHabitState };
    
    const mealWalks = { ...todayHabits.mealWalks };
    mealWalks[meal] = !mealWalks[meal];
    todayHabits.mealWalks = mealWalks;

    const walkingMap = { ...progress.walkingHistory };
    walkingMap[todayStr] = mealWalks;

    habitsHistory[todayStr] = todayHabits;
    const updated = {
      ...progress,
      dailyChecklistHistory: habitsHistory,
      walkingHistory: walkingMap
    };
    syncProgress(updated);
  };

  // Next Day Progression (direct Day 1..140 sequence without weekly count locks)
  const handleNextDay = () => {
    let nextDay = progress.currentDay + 1;
    let nextWeek = progress.currentWeek;
    
    if (nextDay > 7) {
      nextDay = 1;
      nextWeek += 1;
    }

    if (nextWeek > 20) {
      setShredNotice({
        type: "success",
        text: "Incredible job! You have completed all 140 days of the 5-Month Belly Fat Shred Program."
      });
      return;
    }

    const updated = {
      ...progress,
      currentWeek: nextWeek,
      currentDay: nextDay
    };
    syncProgress(updated);
  };

  const handlePrevDay = () => {
    let prevDay = progress.currentDay - 1;
    let prevWeek = progress.currentWeek;

    if (prevDay < 1) {
      if (prevWeek > 1) {
        prevWeek -= 1;
        prevDay = 7;
      } else {
        return; // already at week 1 day 1
      }
    }

    const updated = {
      ...progress,
      currentWeek: prevWeek,
      currentDay: prevDay
    };
    syncProgress(updated);
  };

  const handleSelectWeek = (week: number) => {
    if (!progress || week < 1 || week > 20) return;
    const updated = {
      ...progress,
      currentWeek: week,
      currentDay: 1
    };
    syncProgress(updated);
  };

  const handleSelectDay = (day: number) => {
    if (!progress || day < 1 || day > 7) return;
    const updated = {
      ...progress,
      currentDay: day
    };
    syncProgress(updated);
  };

  // Add weight
  const handleLogWeight = () => {
    const parsed = parseFloat(logWeightVal);
    if (isNaN(parsed) || parsed <= 0) return;
    const nextWeightHistory = [...progress.weightHistory, { date: todayStr, value: parsed }];
    const updated = {
      ...progress,
      weightHistory: nextWeightHistory
    };
    syncProgress(updated);
    setLogWeightVal("");
    setShredNotice({ type: "success", text: `Weight (${parsed} kg) logged to your trajectory index.` });
  };

  // Add waist
  const handleLogWaist = () => {
    const parsed = parseFloat(logWaistVal);
    if (isNaN(parsed) || parsed <= 0) return;
    const nextWaistHistory = [...progress.waistHistory, { date: todayStr, value: parsed }];
    const updated = {
      ...progress,
      waistHistory: nextWaistHistory
    };
    syncProgress(updated);
    setLogWaistVal("");
    setShredNotice({ type: "success", text: `Waist measurement (${parsed} cm) logged to your metrics.` });
  };

  // Simulate progress photo uploading
  const handleLogPhoto = (e: React.FormEvent) => {
    e.preventDefault();
    if (!logPhotoUrl) return;
    const nextPhotos = [
      ...progress.progressPhotos,
      {
        date: todayStr,
        url: logPhotoUrl,
        note: logPhotoNote || "Transformation update"
      }
    ];
    const updated = {
      ...progress,
      progressPhotos: nextPhotos
    };
    syncProgress(updated);
    setLogPhotoUrl("");
    setLogPhotoNote("");
    setShowPhotoModal(false);
  };

  // Toggle Reminder Checkboxes
  const toggleReminder = (key: keyof BellyFatShredProgress["reminders"]) => {
    const nextReminders = { ...progress.reminders };
    nextReminders[key] = !nextReminders[key];
    const updated = {
      ...progress,
      reminders: nextReminders
    };
    syncProgress(updated);
  };

  // Static motivation messages matching current elapsed week
  const getMotivationalMessage = () => {
    const messages = [
      "Small actions every day create extraordinary results. Embrace the baseline phase.",
      "You are stronger than yesterday. Compound movements are training your metabolic engine.",
      "Discipline beats motivation. Sweat is just fat crying in silence.",
      "Consistency is the magic key. Spot reduction is a myth, but overall definition is inevitable.",
      "Caloric deficit combined with heavy resistance creates deep muscle tone.",
      "Hydration is fuel. Clean cucumber water optimizes hepatic detoxification pathways.",
      "Your abs are starting to tighten. Keep logging your steps and core compressions.",
      "Midpoint milestones! Complete every run to elevate aerobic threshold.",
      "Patience. Visceral fat is the first to form, but consistent deficit melts it permanently.",
      "Stay relentless. Your weekly performance score is setting high-altitude benchmarks.",
      "No shortcuts. Every burpee and treadmill step compounds into absolute luxury physics.",
      "Lean protein builds the scaffolding. Eliminate processed sugars, defend your discipline.",
      "70 days of deep commitment. Your waist measurements reflect supreme physical control.",
      "Sleep and recovery are non-negotiable. 8 hours of sleep regulates ghrelin and leptin.",
      "Advanced phase initiated. High power output intervals are pushing peak definitions.",
      "Defeat fatigue. You have unlocked ultimate cardiac resilience.",
      "The finish line is glowing. Your consistency score is elite.",
      "A complete abdominal sculpture is appearing. Keep drinking pure water and walking post-meal.",
      "Unbelievable stamina. You are operating at professional coach levels of performance.",
      "The 5-Month transformation is absolute. A testament to deep athletic discipline!"
    ];
    return messages[Math.min(messages.length - 1, progress.currentWeek - 1)];
  };

  const isDark = true;
  const cardBg = "bg-[var(--surface)] dark:bg-[#121216] border-[var(--border)] dark:border-neutral-800 text-[var(--text)] dark:text-white shadow-xl";
  const secondaryCardBg = "bg-[var(--surface)] dark:bg-[#18181D] border-[var(--border)] dark:border-neutral-800 text-neutral-100";
  const textPrimary = "text-white";
  const textSecondary = "text-[var(--text-muted)] dark:text-neutral-400";
  const borderCol = "border-[var(--border)] dark:border-neutral-800";
  const btnSecondary = "bg-[var(--surface)] dark:bg-[#18181D] hover:bg-neutral-800 text-neutral-200 border border-[var(--border)] dark:border-neutral-800";

  if (isPlayingHomeWorkout) {
    const allDrillStrings = [
      ...workoutInfo.core,
      ...workoutInfo.hiit,
      ...workoutInfo.strength,
      ...workoutInfo.fullBodyCircuit,
      ...workoutInfo.cooldown
    ];
    const playerExercises = allDrillStrings.map((raw, idx) => {
      const parsed = parseDrillDetails(raw, workoutInfo.title);
      return {
        id: `bfs_player_${idx}_${parsed.name.toLowerCase().replace(/[^a-z0-9]/g, "_")}`,
        name: parsed.name,
        mediaName: parsed.libName || parsed.name,
        duration: 30,
        instructions: [parsed.coachingCue || "Execute with strict control."],
        beginnerMod: "Maintain steady controlled tempo and breathe consistently.",
        advancedVar: "Increase tempo or resistance while maintaining strict posture.",
        safetyTips: ["Keep core braced and breathe steadily through every rep."],
        muscles: parsed.muscles,
        caloriesEst: parsed.caloriesEst || "10-15"
      };
    });
    return (
      <HomeWorkoutPlayer 
        exercises={playerExercises}
        title={workoutInfo.title}
        onClose={() => setIsPlayingHomeWorkout(false)}
        onComplete={(calories, duration) => handleCompleteHomeWorkout(calories, duration)}
      />
    );
  }

  if (!progress || loadingDb) {
    return (
      <div className="min-h-screen py-8 px-4 sm:px-6 lg:px-8 font-sans bg-[#F7F7F7] dark:bg-black text-[#171717] dark:text-white">
        <div className="max-w-5xl mx-auto mt-8">
          <DashboardSkeleton />
        </div>
      </div>
    );
  }

  const showFocusedShredPlayer = isWorkoutExecutionMode && activeTab === "workouts";
  const shouldShowShredStage = (): boolean => !showFocusedShredPlayer;

  if (shouldShowShredStage()) {
    const shredWait = getProgramWaitState("belly_fat_shred", user?.timeZone);
    const isShredStrictLocked = Boolean(
      shredWait.isWaiting && shredWait.completedDay > 0
    );
    const isShredRestDay =
      resolvedSchedule.isRestDay || (!resolvedSchedule.isMemberCustomized && workoutInfo.isRestDay);
    const isShredCardioOnly =
      resolvedSchedule.isCardioOnly || (!resolvedSchedule.isMemberCustomized && workoutInfo.isCardioDay);
    const dayKey = `week_${progress.currentWeek}_day_${progress.currentDay}`;
    return (
      <div className="min-h-[calc(100dvh-var(--header-h,3.75rem)-var(--nav-h,3.75rem)-var(--safe-top,0px)-var(--safe-bottom,0px))] w-full flex flex-col justify-center bg-transparent">
        <GymPageBackdrop tone="obsidian" />
        <ProgramTodayStage
          programId="belly_fat_shred"
          programName={shredCatalogEntry?.title || "Belly Fat Shred System"}
          dayNumber={currentSeqDay}
          totalDays={140}
          weekdayLabel={resolvedSchedule.weekdayLabel}
          dateKey={resolvedSchedule.dateKey}
          exerciseCount={shredScheduleData.exercises.length}
          isCompleted={progress.completedWorkouts.includes(dayKey) || isDayCompleted}
          track={selectedTrack}
          onTrackChange={setSelectedTrack}
          isLockedCooldown={isShredStrictLocked}
          completedDay={shredWait.completedDay}
          nextDay={shredWait.nextDay}
          nextUnlockAt={shredWait.nextUnlockAt}
          onUnlocked={() => setIsWorkoutExecutionMode(false)}
          isRestDay={isShredRestDay}
          restNotes={resolvedSchedule.notes}
          isCardioOnly={isShredCardioOnly}
          cardioDistanceKm={resolvedSchedule.cardioPlan?.distanceKm || 5}
          cardioNotes={resolvedSchedule.cardioPlan?.notes || resolvedSchedule.notes}
          isCombined={Boolean(resolvedSchedule.isCombined)}
          combinedCardioDone={combinedCardioDone}
          onFinishCardio={markCombinedCardioDone}
          onCompleteSpecialDay={() =>
            isShredCardioOnly ? handleToggleRun() : handleToggleWorkout()
          }
          onCustomizeSchedule={() => setCustomizerOpenTrigger((c) => c + 1)}
          nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
          nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
          onStartWorkout={() => {
            if (shredCatalogEntry?.isPremium && !isPremiumUser) {
              setView("pricing");
              return;
            }
            setActiveTab("workouts");
            setIsWorkoutExecutionMode(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onChatWithCoach={() => setView("coach")}
          coachDescription="Need a modification, macro target check, or fat-loss guidance for today's session? Chat with your AI coach using your progress metrics."
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen py-4 sm:py-8 px-2 sm:px-6 lg:px-8 font-sans w-full max-w-full overflow-x-hidden bg-transparent text-white space-y-5 sm:space-y-6">
      <GymPageBackdrop tone="obsidian" />

      {!showFocusedShredPlayer && (
        <>
      {/* Clean Unobstructed Program Hero Banner */}
      <div className="max-w-5xl mx-auto space-y-5">
        <ProgramHeroBanner
          title={shredCatalogEntry?.title || "Belly Fat Shred System"}
          shortDescription={
            shredCatalogEntry?.shortDescription ||
            "Structured core training and cardiovascular fitness program."
          }
          heroImageUrl={shredCatalogEntry?.heroImageUrl || "/assets/programs/belly-fat-shred.jpg"}
          fallbackImageUrl="/assets/programs/belly-fat-shred.jpg"
          duration={shredCatalogEntry?.duration || "150 Days"}
          difficulty={shredCatalogEntry?.difficulty || "Intermediate"}
          isPremium={shredCatalogEntry?.isPremium ?? true}
          enrolled={Boolean(progress)}
          currentDay={(progress.currentWeek - 1) * 7 + progress.currentDay}
          progressPercent={completionPercentage}
          onBackToChallenges={() => setView("challenges")}
          onPrimaryCta={() => {
            if (shredCatalogEntry?.isPremium && !isPremiumUser) {
              setView("pricing");
              return;
            }
            setActiveTab("workouts");
            setIsWorkoutExecutionMode(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          primaryCtaLabel={
            shredCatalogEntry?.isPremium && !isPremiumUser
              ? "Upgrade to Unlock"
              : `Start Workout • Day ${(progress.currentWeek - 1) * 7 + progress.currentDay}`
          }
        />

        {/* Controls & Compact Stats Bar */}
        <div className="rounded-3xl border border-[var(--border)] dark:border-[#242424] bg-[var(--surface)] dark:bg-[#141414] p-3.5 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[var(--surface-2)] dark:bg-black rounded-2xl border border-[var(--border)] dark:border-neutral-800">
              <button
                type="button"
                onClick={() => setSelectedTrack("Men")}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                  selectedTrack === "Men"
                    ? "bg-[#E10600] text-white shadow-xs"
                    : "text-[var(--text-muted)] dark:text-neutral-400 hover:text-white"
                }`}
              >
                Men Track
              </button>
              <button
                type="button"
                onClick={() => setSelectedTrack("Women")}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                  selectedTrack === "Women"
                    ? "bg-rose-600 text-white shadow-xs"
                    : "text-[var(--text-muted)] dark:text-neutral-400 hover:text-white"
                }`}
              >
                Women Track
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <CloudSyncStatusBadge compact />
              {!confirmRestartProgram ? (
                <button
                  onClick={handleRestartProgram}
                  className="min-h-[44px] px-4 py-2 border rounded-xl text-xs transition font-mono uppercase font-bold cursor-pointer bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E10600] hover:text-[#E10600]"
                >
                  Restart Program
                </button>
              ) : (
                <div className="flex items-center gap-2 bg-rose-950/80 border border-rose-500/40 px-3 py-1.5 rounded-xl">
                  <span className="text-[11px] font-bold text-rose-200">Reset all progress?</span>
                  <button
                    onClick={handleRestartProgram}
                    className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-[10px] font-black uppercase cursor-pointer"
                  >
                    Confirm Reset
                  </button>
                  <button
                    onClick={() => setConfirmRestartProgram(false)}
                    className="px-2.5 py-1 bg-neutral-800 hover:bg-neutral-700 text-[var(--text-muted)] dark:text-neutral-300 rounded-lg text-[10px] font-bold uppercase cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl border bg-[#F7F7F7] dark:bg-[#18181D] border-[#E5E5E5] dark:border-neutral-800">
              <span className="text-[10px] text-[#666666] dark:text-neutral-400 font-mono uppercase">Current Training Day</span>
              <div className="text-lg sm:text-xl font-black uppercase mt-1 text-[#171717] dark:text-white">
                Day {(progress.currentWeek - 1) * 7 + progress.currentDay} <span className="text-neutral-500 text-xs font-normal">/ 140</span>
              </div>
              <p className="text-[10px] text-[#E10600] font-semibold uppercase mt-1">{resolvedSchedule.weekdayLabel}</p>
            </div>

            <div className="p-3.5 rounded-2xl border bg-[#F7F7F7] dark:bg-[#18181D] border-[#E5E5E5] dark:border-neutral-800">
              <span className="text-[10px] text-[#666666] dark:text-neutral-400 font-mono uppercase">Program Completion</span>
              <div className="text-lg sm:text-xl font-black mt-1 text-[#171717] dark:text-white">
                {completionPercentage}%
              </div>
              <div className="w-full h-1.5 rounded-full mt-2 overflow-hidden bg-neutral-300 dark:bg-neutral-800">
                <div className="bg-[#E10600] h-full" style={{ width: `${completionPercentage}%` }}></div>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl border bg-[#F7F7F7] dark:bg-[#18181D] border-[#E5E5E5] dark:border-neutral-800">
              <span className="text-[10px] text-[#666666] dark:text-neutral-400 font-mono uppercase">Days Remaining</span>
              <div className="text-lg sm:text-xl font-black mt-1 text-[#171717] dark:text-white">
                {daysRemaining} <span className="text-xs text-neutral-500 font-normal">/ 140</span>
              </div>
              <p className="text-[10px] text-emerald-500 font-semibold uppercase mt-1">{elapsedDays} days completed</p>
            </div>

            <div className="p-3.5 rounded-2xl border bg-[#F7F7F7] dark:bg-[#18181D] border-[#E5E5E5] dark:border-neutral-800">
              <span className="text-[10px] text-[#666666] dark:text-neutral-400 font-mono uppercase">Daily Integrity</span>
              <div className="text-lg sm:text-xl font-black mt-1 text-[#171717] dark:text-white">
                {dailyScore} <span className="text-neutral-500 text-xs font-normal">/ 100</span>
              </div>
              <div className="w-full h-1.5 rounded-full mt-2 overflow-hidden bg-neutral-300 dark:bg-neutral-800">
                <div className="bg-emerald-500 h-full" style={{ width: `${dailyScore}%` }}></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Inline status notice (replaces blocking alerts) */}
      {shredNotice && (
        <div className={`max-w-5xl mx-auto mb-6 rounded-2xl p-4 border flex items-center justify-between gap-3 ${
          shredNotice.type === "error"
            ? "bg-rose-500/10 border-rose-500/30 text-rose-400"
            : shredNotice.type === "success"
            ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
            : "bg-amber-500/10 border-amber-500/30 text-amber-400"
        }`}>
          <span className="text-xs font-bold">{shredNotice.text}</span>
          <button
            onClick={() => setShredNotice(null)}
            className="text-[11px] font-mono font-bold uppercase opacity-80 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Daily Motivation Banner */}
      <div className="max-w-5xl mx-auto mb-8 bg-[var(--surface)] dark:bg-[#121216] border border-[#E53935]/30 rounded-2xl p-4 flex items-start gap-3">
        <Sparkles className="w-5 h-5 text-[#E53935] shrink-0 mt-0.5" />
        <div>
          <span className="text-[9px] font-mono font-black text-[#D4AF37] uppercase tracking-wider block">COACH BRIEFING:</span>
          <p className="text-xs font-medium italic mt-1 leading-relaxed text-[var(--text-muted)] dark:text-neutral-300">
            "{getMotivationalMessage()}"
          </p>
        </div>
      </div>

      {/* Main Switchboard Navigation Tabs */}
      <div className="max-w-5xl mx-auto mb-8 border-b border-[var(--border)] dark:border-neutral-800 overflow-x-auto flex gap-1 scrollbar-none">
        {[
          { id: "dashboard", label: "My Board", icon: Trophy },
          { id: "workouts", label: "Workouts", icon: Dumbbell },
          { id: "home-workouts", label: "Home Workout", icon: Home },
          { id: "running", label: "Cardio", icon: Footprints },
          { id: "nutrition", label: "Nutrition Guide", icon: Apple },
          { id: "analytics", label: "Analytics", icon: LineChart },
          { id: "coaching", label: "Reminders Desk", icon: Bell }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id as any);
                if (tab.id === "workouts") {
                  scrollToGifPlayer("belly-gif-player-stage");
                }
              }}
              className={`min-h-[44px] flex items-center gap-2 py-3 px-4 sm:px-5 text-xs font-black uppercase tracking-wider border-b-2 transition whitespace-nowrap cursor-pointer touch-manipulation ${
                isActive 
                  ? "border-[#E53935] text-[#E53935] bg-[#E53935]/10" 
                  : "border-transparent text-[var(--text-muted)] dark:text-neutral-400 hover:text-white"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
        </>
      )}

      {/* Switchboard Content Container */}
      <div className="max-w-5xl mx-auto min-h-[500px]">
        
        {/* TAB 1: THE ACTIVE BOARD & DAILY CHECKLIST */}
        {activeTab === "dashboard" && (
          <div className="grid lg:grid-cols-3 gap-8">
            
            
            {/* Left Column: Today's Action Center */}
            <div className="lg:col-span-2 space-y-8">
              
              {/* 5-Month Interactive Daily Shred Companion */}
              <div className={`border rounded-3xl p-6 shadow-lg relative overflow-hidden transition-all duration-300 ${
                activeGuideStep !== null ? "border-[#D32F2F]/40 ring-1 ring-[#D32F2F]/20" : ""
              } ${cardBg}`}>
                {/* Background glow when active */}
                {activeGuideStep !== null && (
                  <div className="absolute top-0 right-0 w-32 h-32 bg-[#D32F2F]/5 rounded-full blur-3xl pointer-events-none select-none" />
                )}

                {/* Header info */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4 mb-5 border-[#E5E5E5] dark:border-neutral-800">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-[#E53935]/15 text-[#E53935] animate-pulse">
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[9px] font-mono font-black text-[#E53935] tracking-wider uppercase">
                          5-Month Daily Companion
                        </span>
                        {activeGuideStep !== null && (
                          <span className="flex items-center gap-1 text-[8px] font-mono font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 px-1.5 py-0.5 rounded-full uppercase">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-ping" />
                            Active Play
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-black uppercase font-display tracking-tight text-[#171717] dark:text-white mt-0.5">
                        {activeGuideStep === null ? "Interactive Shred Assistant" : `Active Day Companion`}
                      </h3>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 font-mono text-xs">
                    <span className="text-[#555555] dark:text-neutral-400">Challenge Day:</span>
                    <span className="font-black px-2.5 py-1 rounded-lg bg-[#F7F7F7] dark:bg-[#18181D] text-[#E53935] border border-[#E5E5E5] dark:border-neutral-800">
                      Day {((progress.currentWeek - 1) * 7) + progress.currentDay} of 140
                    </span>
                  </div>
                </div>

                {activeGuideStep === null ? (
                  /* STEP NULL: WELCOME SCREEN */
                  <div className="space-y-4">
                    <p className="text-xs leading-relaxed text-[#333333] dark:text-neutral-300">
                      Welcome to your interactive workout companion! This smart assistant tracks your 
                      progression day-by-day through the entire 5-month challenge, breaking down today's compound core drills 
                      into guided, easy-to-complete steps. Click start to activate real-time tracking, guide timers, and visual milestones.
                    </p>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div className="p-3 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D]">
                        <span className="text-[9px] text-[#555555] dark:text-neutral-400 font-mono block uppercase">Phase</span>
                        <span className="text-xs font-black truncate block mt-0.5 text-[#171717] dark:text-white">
                          Month {Math.min(5, Math.ceil((((progress.currentWeek - 1) * 7) + progress.currentDay) / 28))} of 5
                        </span>
                      </div>
                      <div className="p-3 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D]">
                        <span className="text-[9px] text-[#555555] dark:text-neutral-400 font-mono block uppercase">Today's Focus</span>
                        <span className="text-xs font-black truncate block mt-0.5 text-[#171717] dark:text-white">
                          {workoutInfo.title}
                        </span>
                      </div>
                      <div className="p-3 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] col-span-2 sm:col-span-1">
                        <span className="text-[9px] text-[#555555] dark:text-neutral-400 font-mono block uppercase">Est. Calorie Burn</span>
                        <span className="text-xs font-black truncate block mt-0.5 text-[#8A6D12] dark:text-[#D4AF37]">
                          {workoutInfo.calBurn}
                        </span>
                      </div>
                    </div>

                    <div className="pt-2">
                      <button
                        onClick={() => {
                          setActiveGuideStep(0);
                          setGuideTimerSeconds(0);
                          setGuideTimerRunning(true);
                          setCompletedGuideDrills({});
                        }}
                        className="min-h-[44px] w-full py-3 px-5 rounded-2xl bg-[#E53935] hover:bg-[#C62828] text-white font-sans font-black text-xs uppercase tracking-widest shadow-lg shadow-[#E53935]/20 flex items-center justify-center gap-2 transition transform hover:scale-[1.01] active:scale-[0.99] cursor-pointer touch-manipulation"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        <span>Start Day {((progress.currentWeek - 1) * 7) + progress.currentDay} Guided Shred</span>
                      </button>
                    </div>
                  </div>
                ) : activeGuideStep === 5 ? (
                  /* STEP 5: CHALLENGE DAY COMPLETED */
                  <div className="text-center py-6 space-y-5">
                    <div className="w-16 h-16 mx-auto bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 rounded-full flex items-center justify-center animate-bounce">
                      <Trophy className="w-8 h-8" />
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] font-mono font-black text-emerald-700 dark:text-emerald-400 tracking-wider uppercase">
                        SESSION COMPLETED
                      </span>
                      <h4 className="text-xl font-black uppercase text-[#171717] dark:text-white">
                        Day {((progress.currentWeek - 1) * 7) + progress.currentDay} Shredded!
                      </h4>
                      <p className="text-xs text-[#555555] dark:text-neutral-400 max-w-sm mx-auto mt-1">
                        Incredible performance! You successfully completed all 5 functional training sections of today's belly fat shred.
                      </p>
                    </div>

                    <div className="w-full max-w-md mx-auto p-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
                      <div>
                        <span className="text-[8px] text-[#555555] dark:text-neutral-400 block font-mono uppercase">Time Spent</span>
                        <span className="text-sm font-black text-[#171717] dark:text-white mt-0.5 block">
                          {Math.floor(guideTimerSeconds / 60)}m {guideTimerSeconds % 60}s
                        </span>
                      </div>
                      <div>
                        <span className="text-[8px] text-[#555555] dark:text-neutral-400 block font-mono uppercase">Energy Burned</span>
                        <span className="text-sm font-black text-[#171717] dark:text-white mt-0.5 block">
                          {workoutInfo.calBurn.split(" ")[0]} kcal
                        </span>
                      </div>
                      <div>
                        <span className="text-[8px] text-[#555555] dark:text-neutral-400 block font-mono uppercase">Progression</span>
                        <span className="text-sm font-black text-[#171717] dark:text-white mt-0.5 block">
                          {Math.round(((((progress.currentWeek - 1) * 7) + progress.currentDay) / 140) * 100)}% Done
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
                      <button
                        onClick={() => {
                          handleNextDay();
                          setActiveGuideStep(null);
                        }}
                        className="min-h-[44px] flex-1 py-3 px-5 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center justify-center gap-2 touch-manipulation"
                      >
                        <span>Advance to Day {((progress.currentWeek - 1) * 7) + progress.currentDay + 1} ➜</span>
                      </button>
                      
                      <button
                        onClick={() => {
                          setActiveGuideStep(0);
                          setGuideTimerSeconds(0);
                          setGuideTimerRunning(true);
                          setCompletedGuideDrills({});
                        }}
                        className="min-h-[44px] py-3 px-5 border border-[#D4D4D4] dark:border-neutral-700 hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] text-[#171717] dark:text-neutral-200 rounded-xl text-xs font-bold uppercase transition cursor-pointer touch-manipulation"
                      >
                        Replay Session
                      </button>
                    </div>
                  </div>
                ) : (
                  /* STEPS 0 to 4: GUIDED COMPANION PLAYER (NO WARM-UP) */
                  <div className="space-y-5">
                    {/* Stepper progress indicator */}
                    <div className="grid grid-cols-5 gap-1 sm:gap-2 pb-2 border-b border-[#E5E5E5] dark:border-neutral-800">
                      {[
                        "Core",
                        "HIIT",
                        "Strength",
                        "Finisher",
                        "Cooldown"
                      ].map((name, index) => {
                        const isCurrent = activeGuideStep === index;
                        const isCompleted = activeGuideStep > index;
                        return (
                          <div key={name} className="text-center space-y-1">
                            <div className={`h-1.5 rounded-full transition-colors duration-300 ${
                              isCurrent ? "bg-[#E53935]" : isCompleted ? "bg-emerald-500" : "bg-[#E5E5E5] dark:bg-neutral-800"
                            }`} />
                            <span className={`hidden sm:inline-block text-[8px] font-bold uppercase ${
                              isCurrent ? "text-[#E53935]" : isCompleted ? "text-emerald-700 dark:text-emerald-400" : "text-[#666666] dark:text-neutral-500"
                            }`}>
                              {name}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Section title & timer display */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                      <div>
                        <span className="text-[9px] font-mono text-[#555555] dark:text-neutral-400 uppercase">
                          SECTION 0{activeGuideStep + 1} OF 05
                        </span>
                        <h4 className="text-sm font-black uppercase text-[#171717] dark:text-white leading-tight mt-0.5">
                          {activeGuideStep === 0 && "01. Midsection Compression"}
                          {activeGuideStep === 1 && "02. Metabolic HIIT"}
                          {activeGuideStep === 2 && "03. Compound Overload Strength"}
                          {activeGuideStep === 3 && "04. Full-Body Finisher & 12-3-30"}
                          {activeGuideStep === 4 && "05. Recovery Cooldown"}
                        </h4>
                        <span className="text-[10px] text-[#E53935] font-semibold mt-1 block">
                          {activeGuideStep === 0 && "Time target: 10 mins"}
                          {activeGuideStep === 1 && "Time target: 15-20 mins"}
                          {activeGuideStep === 2 && "Time target: 20 mins"}
                          {activeGuideStep === 3 && "Time target: 15-45 mins"}
                          {activeGuideStep === 4 && "Time target: 5 mins"}
                        </span>
                      </div>

                      {/* Active Stopwatch timer */}
                      <div className="flex items-center gap-3 bg-white dark:bg-black px-3.5 py-2 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 self-start sm:self-auto">
                        <Clock className="w-4 h-4 text-[#E53935]" />
                        <span className="text-sm font-mono font-black text-[#171717] dark:text-white min-w-[50px] text-center">
                          {Math.floor(guideTimerSeconds / 60).toString().padStart(2, "0")}:
                          {(guideTimerSeconds % 60).toString().padStart(2, "0")}
                        </span>
                        <button
                          onClick={() => setGuideTimerRunning(!guideTimerRunning)}
                          className="p-1.5 hover:bg-[#F2F2F2] dark:hover:bg-neutral-800 rounded-lg transition cursor-pointer"
                          title={guideTimerRunning ? "Pause Timer" : "Start Timer"}
                        >
                          {guideTimerRunning ? (
                            <Pause className="w-3.5 h-3.5 text-[#333333] dark:text-neutral-300" />
                          ) : (
                            <Play className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 fill-current" />
                          )}
                        </button>
                        <button
                          onClick={() => setGuideTimerSeconds(prev => prev + 60)}
                          className="text-[9px] font-mono font-bold text-[#E53935] hover:underline cursor-pointer"
                          title="Add 1 Minute"
                        >
                          +1M
                        </button>
                      </div>
                    </div>

                    {/* Drill Exercises checklist */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[9px] font-mono text-[#555555] dark:text-neutral-400 uppercase tracking-wider font-black block">
                          STEP DRILLS • TAP TO TOGGLE COMPLETE
                        </span>
                        <span className="text-[9px] font-mono text-[#E53935] uppercase font-bold">
                          Step {activeGuideStep + 1} of 5
                        </span>
                      </div>

                      <SequentialWorkoutPlayer
                        workoutKey={`belly-guide-${progress.currentWeek}-${progress.currentDay}-${activeGuideStep}-${selectedTrack}`}
                        programId="belly_fat_shred"
                        dayNumber={(progress.currentWeek - 1) * 7 + progress.currentDay}
                        dayId={`week_${progress.currentWeek}_day_${progress.currentDay}`}
                        onCardioExerciseCompleted={(ex) => {
                          if (!completedGuideDrills[ex.drillId]) {
                            handleToggleGuideDrill(ex.drillId, ex.name, ex.reps);
                          }
                        }}
                        timerCategory={
                          activeGuideStep === 0 ? "core_abs" :
                          activeGuideStep === 1 ? "cardio_intervals" :
                          activeGuideStep === 2 ? "bodybuilding" :
                          activeGuideStep === 3 ? "cardio_intervals" : "mobility"
                        }
                        workoutTitle={
                          activeGuideStep === 0 ? "01. Midsection Compression" :
                          activeGuideStep === 1 ? "02. Metabolic HIIT" :
                          activeGuideStep === 2 ? "03. Compound Strength" :
                          activeGuideStep === 3 ? "04. Finisher & 12-3-30" : "05. Recovery Cooldown"
                        }
                        subtitle={`Day ${(progress.currentWeek - 1) * 7 + progress.currentDay} of 140 • ${selectedTrack} Track`}
                        exercises={shredScheduleData.exercises.filter((ex) =>
                          ex.drillId.startsWith(`step_${activeGuideStep}_drill_`)
                        )}
                        activeIndex={guidePlayerIndex}
                        onActiveIndexChange={setGuidePlayerIndex}
                        renderHeaderActions={(ex) => {
                          const isChecked = !!completedGuideDrills[ex.drillId];
                          return (
                            <button
                              type="button"
                              onClick={() => handleToggleGuideDrill(ex.drillId, ex.name, ex.reps)}
                              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-[11px] font-mono font-bold uppercase transition flex items-center justify-center gap-1.5 cursor-pointer touch-manipulation border ${
                                isChecked
                                  ? "bg-emerald-600 border-emerald-500 text-white hover:bg-emerald-700"
                                  : "bg-[var(--surface)] dark:bg-[#1A1A20] border-[var(--border)] dark:border-neutral-700 text-neutral-100 hover:bg-[#E53935] hover:border-[#E53935] hover:text-white"
                              }`}
                            >
                              {isChecked ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <Play className="w-3 h-3 fill-current" />}
                              <span>{isChecked ? "Done" : "Check Off"}</span>
                            </button>
                          );
                        }}
                        renderExtraDetails={(ex) => (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <div className="p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#18181D] border border-[var(--border)] dark:border-neutral-800 flex items-center justify-between gap-2">
                              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] dark:text-neutral-400">
                                Intensity
                              </span>
                              <span className="font-bold text-amber-400 uppercase">{ex.intensity}</span>
                            </div>
                            <div className="p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#18181D] border border-[var(--border)] dark:border-neutral-800 flex items-center justify-between gap-2">
                              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] dark:text-neutral-400">
                                Est. Burn
                              </span>
                              <span className="font-bold text-emerald-400">{ex.caloriesEst}</span>
                            </div>
                          </div>
                        )}
                      />
                    </div>

                    {/* Next Section Upcoming Drills Preview Banner */}
                    {activeGuideStep < 4 && (() => {
                      const nextStep = activeGuideStep + 1;
                      const nextSectionName = nextStep === 1 ? "02. Metabolic HIIT" :
                                              nextStep === 2 ? "03. Compound Overload Strength" :
                                              nextStep === 3 ? "04. Full-Body Finisher & 12-3-30" : "05. Recovery Cooldown";
                      const nextDrills = nextStep === 1 ? workoutInfo.hiit :
                                         nextStep === 2 ? workoutInfo.strength :
                                         nextStep === 3 ? workoutInfo.fullBodyCircuit : workoutInfo.cooldown;
                      return (
                        <div className="p-4 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-left space-y-3">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="w-2 h-2 rounded-full bg-[#E53935] animate-pulse" />
                              <span className="text-[10px] font-mono font-black uppercase text-[#E53935] tracking-wider">
                                UP NEXT: SECTION 0{nextStep + 1}
                              </span>
                            </div>
                            <span className="text-[10px] font-mono text-[#555555] dark:text-neutral-400 font-bold">
                              {nextDrills.length} Upcoming Drills
                            </span>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-[#E5E5E5] dark:border-neutral-800 pt-2">
                            <div>
                              <h5 className="text-xs font-black uppercase text-[#171717] dark:text-white">
                                {nextSectionName}
                              </h5>
                              <p className="text-[11px] text-[#555555] dark:text-neutral-400 font-sans mt-0.5">
                                {nextStep === 1 && "Maximal oxygen uptake cardio intervals to trigger rapid lipid breakdown."}
                                {nextStep === 2 && "Heavy compound movements with 3s eccentric negatives to elevate metabolic burn."}
                                {nextStep === 3 && "Zone 2 aerobic endurance & incline treadmill steps to burn stubborn fat."}
                                {nextStep === 4 && "Full posterior chain release, slow breathing, and parasympathetic recovery."}
                              </p>
                            </div>
                          </div>

                          {/* Quick pill preview of upcoming exercises */}
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {nextDrills.map((drill, dIdx) => (
                              <span
                                key={dIdx}
                                className="px-2.5 py-1 rounded-lg bg-white dark:bg-black border border-[#E5E5E5] dark:border-neutral-800 text-[10px] font-medium text-[#333333] dark:text-neutral-300"
                              >
                                {drill.split(":")[0].replace(/\(.*\)/g, "").trim()}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Section Tip */}
                    <div className="p-3.5 rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 dark:bg-[#D4AF37]/5 text-[11px] leading-relaxed text-[#7A5E0B] dark:text-[#F4D06F] flex gap-2">
                      <span className="text-xs">💡</span>
                      <p>
                        <strong>Coaching Pro-tip:</strong> Maintain constant core compression. Squeeze your navel toward your spine during exertion. Focus on deep breathing to trigger metabolic pathways.
                      </p>
                    </div>

                    {/* Stepper buttons */}
                    <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#E5E5E5] dark:border-neutral-800">
                      <button
                        onClick={handlePrevGuideStep}
                        disabled={activeGuideStep === 0}
                        className={`min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer touch-manipulation ${
                          activeGuideStep === 0
                            ? "opacity-40 cursor-not-allowed bg-[#F2F2F2] dark:bg-[#18181D] text-neutral-500"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#ECECEC] dark:hover:bg-neutral-800 text-[#171717] dark:text-neutral-200 border border-[#E5E5E5] dark:border-neutral-800"
                        }`}
                      >
                        <ChevronLeft className="w-4 h-4" />
                        <span>Back</span>
                      </button>

                      <div className="flex gap-2">
                        {!confirmQuitGuide ? (
                          <button
                            onClick={() => setConfirmQuitGuide(true)}
                            className="min-h-[44px] px-3.5 py-2.5 rounded-xl text-xs font-bold border border-[#D4D4D4] dark:border-neutral-700 hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] text-[#333333] dark:text-neutral-300 transition cursor-pointer touch-manipulation"
                          >
                            Quit Session
                          </button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => {
                                setConfirmQuitGuide(false);
                                setActiveGuideStep(null);
                                setGuideTimerRunning(false);
                              }}
                              className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-black bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer"
                            >
                              Confirm Quit
                            </button>
                            <button
                              onClick={() => setConfirmQuitGuide(false)}
                              className="min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-bold border border-[#D4D4D4] dark:border-neutral-700 text-[#333333] dark:text-neutral-300 hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] transition cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        )}

                        <button
                          onClick={handleNextGuideStep}
                          className="min-h-[44px] py-2.5 px-5 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider transition cursor-pointer flex items-center gap-1.5 shadow-md shadow-[#E53935]/15 touch-manipulation"
                        >
                          <span>
                            {activeGuideStep === 4 ? "Finish Workout 🏁" : `Proceed to Section 0${activeGuideStep + 2} ➜`}
                          </span>
                          <ChevronRight className="w-4 h-4 stroke-[3]" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              
              {/* Day Switcher and Workout brief */}
              <div className={`border rounded-3xl p-6 shadow-md ${cardBg}`}>
                <div className={`flex items-center justify-between border-b pb-4 mb-4 ${borderCol}`}>
                  <div>
                    <span className="text-[9px] font-mono text-slate-500 uppercase">DAILY MATRIX</span>
                    <h2 className={`text-lg font-black uppercase font-display mt-0.5 ${textPrimary}`}>
                      Day {(progress.currentWeek - 1) * 7 + progress.currentDay} of 140
                    </h2>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={handlePrevDay} 
                      className={`p-2 rounded-xl transition cursor-pointer ${btnSecondary}`}
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className={`text-xs font-mono font-black px-2 ${isDark ? "text-slate-300" : "text-slate-800"}`}>
                      DAY {(progress.currentWeek - 1) * 7 + progress.currentDay} / 140
                    </span>
                  </div>
                </div>

                {/* Workout Briefing */}
                <div className="space-y-4">
                  <div className={`flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl border ${secondaryCardBg}`}>
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-[#D32F2F]/10 text-[#D32F2F] rounded-xl flex items-center justify-center font-bold">
                        {workoutInfo.difficulty === "Beginner" ? "B" : workoutInfo.difficulty === "Intermediate" ? "I" : "A"}
                      </div>
                      <div>
                        <span className="text-[9px] font-mono text-[#D32F2F] bg-[#D32F2F]/10 px-2 py-0.5 rounded uppercase">
                          {workoutInfo.phase}
                        </span>
                        <h3 className={`text-sm font-black uppercase mt-1 leading-tight ${textPrimary}`}>
                          {workoutInfo.title}
                        </h3>
                      </div>
                    </div>
                    
                    <div className="flex gap-4 text-xs">
                      <div>
                        <span className="text-[9px] text-slate-500 block font-mono uppercase">Duration</span>
                        <span className={`font-bold ${isDark ? "text-slate-200" : "text-slate-800"}`}>{workoutInfo.duration}</span>
                      </div>
                      <div>
                        <span className="text-[9px] text-slate-500 block font-mono uppercase">Difficulty</span>
                        <span className={`font-bold ${isDark ? "text-slate-200" : "text-slate-800"}`}>{workoutInfo.difficulty}</span>
                      </div>
                      <div>
                        <span className="text-[9px] text-slate-500 block font-mono uppercase">Burn</span>
                        <span className={`font-bold ${isDark ? "text-slate-200" : "text-slate-800"}`}>{workoutInfo.calBurn.split(" ")[0]} kcal</span>
                      </div>
                    </div>
                  </div>

                  <p className={`text-xs leading-relaxed font-sans ${textSecondary}`}>
                    Every training session is meticulously designed to create a total caloric deficit. 
                    This workout target includes <strong>{workoutInfo.exercisesList.join(", ")}</strong>, 
                    concluding with an incline interval walk to stimulate visceral fat mobilization.
                  </p>

                  <div className="flex gap-3 pt-2">
                    <button
                      onClick={() => handleToggleWorkout()}
                      className={`flex-1 py-3 px-5 rounded-xl font-sans font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer ${
                        dailyHabitState.workout
                          ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                          : "bg-[#D32F2F] hover:bg-[#B71C1C] text-white"
                      }`}
                    >
                      {dailyHabitState.workout ? (
                        <>
                          <Check className="w-4 h-4 stroke-[3]" />
                          <span>Workout Completed</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 fill-current" />
                          <span>Mark Workout Completed</span>
                        </>
                      )}
                    </button>

                    <button 
                      onClick={() => setActiveTab("workouts")} 
                      className="min-h-[44px] px-5 py-3 border text-xs font-bold uppercase tracking-wider rounded-xl transition cursor-pointer border-[#D4D4D4] dark:border-neutral-700 hover:border-[#D4AF37] text-[#171717] dark:text-neutral-200 bg-[#F7F7F7] dark:bg-[#18181D] touch-manipulation"
                    >
                      View Drills
                    </button>
                  </div>
                </div>
              </div>

              {/* Interactive Daily Habit Checklist */}
              <div className={`border rounded-3xl p-6 ${cardBg}`}>
                <div className={`flex items-center justify-between border-b pb-4 mb-6 ${borderCol}`}>
                  <div>
                    <span className="text-[9px] font-mono text-slate-500 uppercase">CALORIC DEFICIT LOGS</span>
                    <h2 className={`text-lg font-black uppercase font-display mt-0.5 ${textPrimary}`}>
                      Daily Checklist
                    </h2>
                  </div>
                  <span className="text-xs font-mono font-bold text-emerald-500 uppercase">
                    DAILY SCORE: {dailyScore}%
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  
                  {/* Workout Habit Card */}
                  <div 
                    onClick={() => handleToggleWorkout()}
                    className={`p-4 rounded-2xl border transition duration-150 cursor-pointer flex items-center justify-between select-none ${
                      dailyHabitState.workout 
                        ? (isDark ? "bg-emerald-950/20 border-emerald-500/30 text-emerald-400" : "bg-emerald-50 border-emerald-300 text-emerald-800") 
                        : (isDark ? "bg-[var(--surface)] dark:bg-slate-950 border-[var(--border)] dark:border-slate-800 text-slate-400 hover:border-slate-700" : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300")
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${dailyHabitState.workout ? "bg-emerald-500/10 text-emerald-500" : (isDark ? "bg-[var(--surface)] dark:bg-slate-900 text-slate-500" : "bg-slate-200 text-slate-400")}`}>
                        <Dumbbell className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black uppercase leading-tight">Workout Completed</h4>
                        <p className="text-[10px] text-slate-500 mt-0.5">Today's active session</p>
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded border flex items-center justify-center ${dailyHabitState.workout ? "border-emerald-500 bg-emerald-500 text-white" : (isDark ? "border-[var(--border)] dark:border-slate-700" : "border-slate-300")}`}>
                      {dailyHabitState.workout && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>

                  {/* 5KM Run Card */}
                  <div 
                    onClick={handleToggleRun}
                    className={`p-4 rounded-2xl border transition duration-150 cursor-pointer flex items-center justify-between select-none ${
                      dailyHabitState.run 
                        ? (isDark ? "bg-emerald-950/20 border-emerald-500/30 text-emerald-400" : "bg-emerald-50 border-emerald-300 text-emerald-800") 
                        : (isDark ? "bg-[var(--surface)] dark:bg-slate-950 border-[var(--border)] dark:border-slate-800 text-slate-400 hover:border-slate-700" : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300")
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${dailyHabitState.run ? "bg-emerald-500/10 text-emerald-500" : (isDark ? "bg-[var(--surface)] dark:bg-slate-900 text-slate-500" : "bg-slate-200 text-slate-400")}`}>
                        <Footprints className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black uppercase leading-tight">3-5 KM Run Plan</h4>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {isRunScheduled ? "⚡ Scheduled Today" : "Rest or Active Walk"}
                        </p>
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded border flex items-center justify-center ${dailyHabitState.run ? "border-emerald-500 bg-emerald-500 text-white" : (isDark ? "border-[var(--border)] dark:border-slate-700" : "border-slate-300")}`}>
                      {dailyHabitState.run && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>

                  {/* Hydration Card */}
                  <div 
                    onClick={() => logWater(1.0)}
                    className={`p-4 rounded-2xl border transition duration-150 cursor-pointer flex items-center justify-between select-none ${
                      dailyHabitState.water 
                        ? (isDark ? "bg-emerald-950/20 border-emerald-500/30 text-emerald-400" : "bg-emerald-50 border-emerald-300 text-emerald-800") 
                        : (isDark ? "bg-[var(--surface)] dark:bg-slate-950 border-[var(--border)] dark:border-slate-800 text-slate-400 hover:border-slate-700" : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300")
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${dailyHabitState.water ? "bg-emerald-500/10 text-emerald-500" : (isDark ? "bg-[var(--surface)] dark:bg-slate-900 text-slate-500" : "bg-slate-200 text-slate-400")}`}>
                        <Droplets className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black uppercase leading-tight">Drink Sufficient Water</h4>
                        <p className="text-[10px] text-slate-500 mt-0.5">{progress.waterIntake}L / {waterTarget}L Consumed</p>
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded border flex items-center justify-center ${dailyHabitState.water ? "border-emerald-500 bg-emerald-500 text-white" : (isDark ? "border-[var(--border)] dark:border-slate-700" : "border-slate-300")}`}>
                      {dailyHabitState.water && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>

                  {/* Cucumber Lemon Card */}
                  <div 
                    onClick={handleToggleLemonWater}
                    className={`p-4 rounded-2xl border transition duration-150 cursor-pointer flex items-center justify-between select-none ${
                      dailyHabitState.lemonCucumber 
                        ? (isDark ? "bg-emerald-950/20 border-emerald-500/30 text-emerald-400" : "bg-emerald-50 border-emerald-300 text-emerald-800") 
                        : (isDark ? "bg-[var(--surface)] dark:bg-slate-950 border-[var(--border)] dark:border-slate-800 text-slate-400 hover:border-slate-700" : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300")
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${dailyHabitState.lemonCucumber ? "bg-emerald-500/10 text-emerald-500" : (isDark ? "bg-[var(--surface)] dark:bg-slate-900 text-slate-500" : "bg-slate-200 text-slate-400")}`}>
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black uppercase leading-tight">Lemon Cucumber Routine</h4>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {isLemonScheduled ? "⚡ Scheduled Today" : "Bonus Hydration"}
                        </p>
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded border flex items-center justify-center ${dailyHabitState.lemonCucumber ? "border-emerald-500 bg-emerald-500 text-white" : (isDark ? "border-[var(--border)] dark:border-slate-700" : "border-slate-300")}`}>
                      {dailyHabitState.lemonCucumber && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>

                  {/* Healthy Meals */}
                  <div 
                    onClick={() => toggleDailyHabit("healthyMeals")}
                    className={`p-4 rounded-2xl border transition duration-150 cursor-pointer flex items-center justify-between select-none ${
                      dailyHabitState.healthyMeals 
                        ? (isDark ? "bg-emerald-950/20 border-emerald-500/30 text-emerald-400" : "bg-emerald-50 border-emerald-300 text-emerald-800") 
                        : (isDark ? "bg-[var(--surface)] dark:bg-slate-950 border-[var(--border)] dark:border-slate-800 text-slate-400 hover:border-slate-700" : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300")
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${dailyHabitState.healthyMeals ? "bg-emerald-500/10 text-emerald-500" : (isDark ? "bg-[var(--surface)] dark:bg-slate-900 text-slate-500" : "bg-slate-200 text-slate-400")}`}>
                        <Apple className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black uppercase leading-tight">Healthy Meals Only</h4>
                        <p className="text-[10px] text-slate-500 mt-0.5">Defended calorie-deficit plan</p>
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded border flex items-center justify-center ${dailyHabitState.healthyMeals ? "border-emerald-500 bg-emerald-500 text-white" : (isDark ? "border-[var(--border)] dark:border-slate-700" : "border-slate-300")}`}>
                      {dailyHabitState.healthyMeals && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>

                  {/* Sleep Habit */}
                  <div 
                    onClick={() => toggleDailyHabit("sleep")}
                    className={`p-4 rounded-2xl border transition duration-150 cursor-pointer flex items-center justify-between select-none ${
                      dailyHabitState.sleep 
                        ? (isDark ? "bg-emerald-950/20 border-emerald-500/30 text-emerald-400" : "bg-emerald-50 border-emerald-300 text-emerald-800") 
                        : (isDark ? "bg-[var(--surface)] dark:bg-slate-950 border-[var(--border)] dark:border-slate-800 text-slate-400 hover:border-slate-700" : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300")
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${dailyHabitState.sleep ? "bg-emerald-500/10 text-emerald-500" : (isDark ? "bg-[var(--surface)] dark:bg-slate-900 text-slate-500" : "bg-slate-200 text-slate-400")}`}>
                        <Clock className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black uppercase leading-tight">Sleep 7 - 9 Hours</h4>
                        <p className="text-[10px] text-slate-500 mt-0.5">Crucial for fat-burning hormones</p>
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded border flex items-center justify-center ${dailyHabitState.sleep ? "border-emerald-500 bg-emerald-500 text-white" : (isDark ? "border-[var(--border)] dark:border-slate-700" : "border-slate-300")}`}>
                      {dailyHabitState.sleep && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>

                  {/* Stretching completed */}
                  <div 
                    onClick={() => toggleDailyHabit("stretch")}
                    className={`p-4 rounded-2xl border transition duration-150 cursor-pointer flex items-center justify-between select-none ${
                      dailyHabitState.stretch 
                        ? (isDark ? "bg-emerald-950/20 border-emerald-500/30 text-emerald-400" : "bg-emerald-50 border-emerald-300 text-emerald-800") 
                        : (isDark ? "bg-[var(--surface)] dark:bg-slate-950 border-[var(--border)] dark:border-slate-800 text-slate-400 hover:border-slate-700" : "bg-slate-50 border-slate-200 text-slate-600 hover:border-slate-300")
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${dailyHabitState.stretch ? "bg-emerald-500/10 text-emerald-500" : (isDark ? "bg-[var(--surface)] dark:bg-slate-900 text-slate-500" : "bg-slate-200 text-slate-400")}`}>
                        <Activity className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black uppercase leading-tight">Mobility / Stretch</h4>
                        <p className="text-[10px] text-slate-500 mt-0.5">Soreness reduction and alignment</p>
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded border flex items-center justify-center ${dailyHabitState.stretch ? "border-emerald-500 bg-emerald-500 text-white" : (isDark ? "border-[var(--border)] dark:border-slate-700" : "border-slate-300")}`}>
                      {dailyHabitState.stretch && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </div>

                </div>

                {/* Sub-section: Walks After Meal Habits */}
                <div className={`mt-6 pt-6 border-t ${borderCol}`}>
                  <h3 className={`text-xs font-black uppercase tracking-wider mb-3 flex items-center gap-2 ${textPrimary}`}>
                    <Footprints className="w-4 h-4 text-[#D32F2F]" />
                    <span>Post-Meal Thermal Walks (10-20 mins)</span>
                  </h3>
                  
                  <div className="grid grid-cols-3 gap-3">
                    {["breakfast", "lunch", "dinner"].map((meal) => {
                      const done = (dailyHabitState.mealWalks as any)[meal];
                      return (
                        <button
                          key={meal}
                          onClick={() => toggleMealWalk(meal as any)}
                          className={`py-3 px-3 rounded-xl border text-[10px] font-bold uppercase tracking-wider transition cursor-pointer ${
                            done
                              ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-600"
                              : (isDark ? "bg-[var(--surface)] dark:bg-slate-950 border-[var(--border)] dark:border-slate-800 text-slate-400 hover:border-slate-700" : "bg-slate-100 border-slate-200 text-slate-600 hover:border-slate-300")
                          }`}
                        >
                          <span className="block font-black uppercase">{meal}</span>
                          <span className="text-[8px] font-normal text-slate-500 block mt-0.5">
                            {done ? "Completed" : "Not Done"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

              </div>

            </div>

            {/* Right Column: Hydration Dashboard & Streaks */}
            <div className="space-y-8">
              
              {/* Daily Hydration Progress Ring card */}
              <div className={`border rounded-3xl p-6 shadow-md text-center ${cardBg}`}>
                <span className="text-[9px] font-mono text-slate-500 uppercase tracking-widest block mb-1">HYDRATION TRACKER</span>
                <h3 className={`text-sm font-black uppercase font-display mb-4 ${textPrimary}`}>Daily Fluid Balance</h3>
                
                {/* SVG Progress Ring */}
                <div className="relative w-36 h-36 mx-auto mb-4 flex items-center justify-center">
                  <svg className="w-full h-full transform -rotate-90">
                    <circle cx="72" cy="72" r="60" className={`fill-none ${isDark ? "stroke-slate-800" : "stroke-slate-200"}`} strokeWidth="8" />
                    <circle 
                      cx="72" 
                      cy="72" 
                      r="60" 
                      className="stroke-[#D32F2F] fill-none transition-all duration-300" 
                      strokeWidth="8" 
                      strokeDasharray="377" 
                      strokeDashoffset={377 - (377 * hydrationPercentage) / 100}
                    />
                  </svg>
                  <div className="absolute flex flex-col items-center">
                    <span className={`text-3xl font-black ${textPrimary}`}>{progress.waterIntake}L</span>
                    <span className="text-[9px] text-slate-400 uppercase font-mono">Target {waterTarget}L</span>
                  </div>
                </div>

                <div className="flex gap-2 justify-center mb-6">
                  <button 
                    onClick={() => logWater(0.25)} 
                    className={`p-2 text-[10px] font-mono font-bold rounded-xl transition cursor-pointer ${btnSecondary}`}
                  >
                    +250ml
                  </button>
                  <button 
                    onClick={() => logWater(0.5)} 
                    className={`p-2 text-[10px] font-mono font-bold rounded-xl transition cursor-pointer ${btnSecondary}`}
                  >
                    +500ml
                  </button>
                  <button 
                    onClick={() => logWater(1.0)} 
                    className={`p-2 text-[10px] font-mono font-bold rounded-xl transition cursor-pointer ${btnSecondary}`}
                  >
                    +1.0L
                  </button>
                  <button 
                    onClick={() => logWater(-0.5)} 
                    className={`p-2 text-[10px] font-mono font-bold rounded-xl transition cursor-pointer ${isDark ? "bg-slate-800/50 hover:bg-slate-800 text-slate-500 hover:text-slate-300" : "bg-slate-200 hover:bg-slate-300 text-slate-500 hover:text-slate-800"}`}
                  >
                    -500ml
                  </button>
                </div>

                {/* Hydro stat summaries */}
                <div className={`grid grid-cols-2 gap-2 text-left pt-4 border-t ${borderCol}`}>
                  <div className={`p-3 rounded-xl border ${secondaryCardBg}`}>
                    <span className="text-[9px] text-slate-500 font-mono uppercase block">Perfect Streak</span>
                    <span className={`text-xs font-black uppercase ${textPrimary}`}>{progress.streaks.hydrationStreak} Days</span>
                  </div>
                  <div className={`p-3 rounded-xl border ${secondaryCardBg}`}>
                    <span className="text-[9px] text-slate-500 font-mono uppercase block">Lemon routine</span>
                    <span className={`text-xs font-black uppercase ${textPrimary}`}>{progress.lemonCucumberCompleted.length} Completed</span>
                  </div>
                </div>
              </div>

              {/* Lemon & Cucumber Water Routine Card */}
              <div className={`border rounded-3xl p-6 relative overflow-hidden ${cardBg}`}>
                <div className="absolute top-0 right-0 p-4 opacity-5 pointer-events-none">
                  <Sparkles className="w-16 h-16 text-emerald-400" />
                </div>
                
                <span className="text-[9px] font-mono text-emerald-500 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full uppercase tracking-wider inline-block">
                  CUCUMBER-LEMON DETOX DESK
                </span>
                
                <h4 className={`text-sm font-black uppercase mt-3 font-display ${textPrimary}`}>
                  Hydration Refresh Routine (Every 2–3 Days)
                </h4>
                
                <p className={`text-[11px] mt-2 leading-relaxed ${textSecondary}`}>
                  Combine <strong>2 Liters of water</strong> with fresh organic cucumber slices and fresh lemon slices. 
                  Let it sit overnight to infuse. Drink throughout the day to satisfy your hydration metrics.
                </p>

                  <div className={`p-3.5 rounded-2xl border mt-4 space-y-2 ${secondaryCardBg}`}>
                  <span className="text-[9px] text-[#555555] dark:text-neutral-400 font-mono uppercase block border-b pb-1.5 border-[#E5E5E5] dark:border-neutral-800">HYDRATION BENEFITS:</span>
                  <div className="flex gap-2 items-start text-[10px] text-[#333333] dark:text-neutral-300">
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>Supports Hydration:</strong> Encourages steady drinking patterns.</span>
                  </div>
                  <div className="flex gap-2 items-start text-[10px] text-[#333333] dark:text-neutral-300">
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>Refreshing Taste:</strong> Substitutes boring water with clean flavor notes.</span>
                  </div>
                  <div className="flex gap-2 items-start text-[10px] text-[#555555] dark:text-neutral-400 italic">
                    <Info className="w-3.5 h-3.5 text-[#8A6D12] dark:text-[#D4AF37] shrink-0 mt-0.5" />
                    <span>Note: This is not an active fat-burning potion. Overall caloric deficit is what triggers real abdominal fat mobilization.</span>
                  </div>
                </div>

                <button
                  onClick={handleToggleLemonWater}
                  className={`min-h-[44px] w-full py-3 rounded-xl text-xs font-black uppercase mt-4 tracking-wider flex items-center justify-center gap-2 transition cursor-pointer touch-manipulation ${
                    dailyHabitState.lemonCucumber
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#ECECEC] dark:hover:bg-neutral-800 text-[#171717] dark:text-neutral-200 border border-[#E5E5E5] dark:border-neutral-800"
                  }`}
                >
                  {dailyHabitState.lemonCucumber ? (
                    <>
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>Incline Infusion Logged</span>
                    </>
                  ) : (
                    <span>Check off Infusion Drank Today</span>
                  )}
                </button>
              </div>

              {/* Achievements & Badges checklist */}
              <div className={`border rounded-3xl p-6 ${cardBg}`}>
                <span className="text-[9px] font-mono text-[#555555] dark:text-neutral-400 uppercase tracking-widest block mb-1">STREAKS & GOALS</span>
                <h3 className={`text-sm font-black uppercase font-display mb-4 ${textPrimary}`}>Achievements</h3>
                
                <div className="space-y-3">
                  {[
                    { id: "welcomed_to_shred", title: "Shred Cadet", desc: "Initiate the 5-Month Program baseline", goal: 1 },
                    { id: "7_day_shredder", title: "Metabolic Crusader", desc: "Log 7 workouts of overall deficit", goal: 7 },
                    { id: "30_day_shredder", title: "Deficit General", desc: "Complete 30 progressive sessions", goal: 30 },
                    { id: "60_day_shredder", title: "Thermal Knight", desc: "Complete 60 workouts with post-walks", goal: 60 },
                    { id: "90_day_shredder", title: "Visceral Exorcist", desc: "Survive 90 high intensity drills", goal: 90 },
                    { id: "120_day_shredder", title: "Anatomy Alchemist", desc: "Synthesize 120 total workouts", goal: 120 },
                    { id: "150_day_veteran", title: "Belly Shred Elite", desc: "Complete 150 days of peak fat loss", goal: 150 }
                  ].map((ach) => {
                    const unlocked = progress.achievements.includes(ach.id);
                    return (
                      <div 
                        key={ach.id} 
                        className={`p-3 rounded-xl border flex items-center gap-3 transition ${
                          unlocked 
                            ? "bg-[#D4AF37]/10 border-[#D4AF37]/30 text-[#8A6D12] dark:text-[#F4D06F]" 
                            : "bg-[#F7F7F7] dark:bg-[#18181D] border-[#E5E5E5] dark:border-neutral-800 text-[#666666] dark:text-neutral-500"
                        }`}
                      >
                        <Trophy className={`w-5 h-5 ${unlocked ? "text-[#D4AF37] animate-pulse" : "text-neutral-400 dark:text-neutral-500"}`} />
                        <div>
                          <h5 className={`text-xs font-black uppercase leading-none ${unlocked ? "text-[#171717] dark:text-white" : "text-[#555555] dark:text-neutral-400"}`}>{ach.title}</h5>
                          <p className="text-[9px] text-[#666666] dark:text-neutral-500 mt-1 leading-tight">{ach.desc}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>

          </div>
        )}

        {/* TAB 2: DETAILED WORKOUT SCHEDULE */}
        {activeTab === "workouts" && (
          <div className="space-y-6">
            {!showFocusedShredPlayer && (
            <MemberScheduleCustomizer
              programName="5-Month Belly Fat Shred"
              weeklySchedule={memberState.weeklySchedule}
              enrollment={memberState.enrollment}
              saving={savingPreferences}
              externalOpenTrigger={customizerOpenTrigger}
              onSavePreferences={saveWeeklySchedulePreferences}
            />
            )}

            {/* 5-Hour Cooldown Recovery Guard */}
            {(() => {
              const currentDaySeq = (progress.currentWeek - 1) * 7 + progress.currentDay;
              const waitState = getProgramWaitState("belly_fat_shred");
              if (waitState.isWaiting && currentDaySeq > waitState.completedDay) {
                return (
                  <div className="space-y-3">
                    {showFocusedShredPlayer && (
                      <button
                        type="button"
                        onClick={() => setIsWorkoutExecutionMode(false)}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-xs font-bold text-[#171717] dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                        <span>Back to Challenge</span>
                      </button>
                    )}
                    <ProgramCooldownWaitingScreen
                      programId="belly_fat_shred"
                      programName="5-Month Belly Fat Shred Program"
                      completedDay={waitState.completedDay}
                      nextDay={waitState.nextDay}
                      nextUnlockAt={waitState.nextUnlockAt}
                      onReviewTodayWorkout={() => {
                        const prevWeek = Math.floor((waitState.completedDay - 1) / 7) + 1;
                        const prevDay = ((waitState.completedDay - 1) % 7) + 1;
                        setProgress(prev => (prev ? { ...prev, currentWeek: prevWeek, currentDay: prevDay } : null));
                      }}
                      onUnlocked={() => {
                        const nextWeek = Math.floor((waitState.nextDay - 1) / 7) + 1;
                        const nextDay = ((waitState.nextDay - 1) % 7) + 1;
                        setProgress(prev => (prev ? { ...prev, currentWeek: nextWeek, currentDay: nextDay } : null));
                      }}
                    />
                  </div>
                );
              }
              return null;
            })()}

            {/* 5-Month Phase & Week/Day Architecture Switcher */}
            {!showFocusedShredPlayer && (
            <div className={`border rounded-3xl p-4 sm:p-8 space-y-6 ${cardBg}`}>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="text-[9px] font-mono text-[#E53935] uppercase block tracking-widest font-black">
                      5-MONTH METABOLIC PROGRAMMING • COMPLETE ARCHITECTURE
                    </span>
                    <span className="text-[9px] font-mono font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 dark:bg-emerald-950/60 border border-emerald-500/30 px-2 py-0.5 rounded-md">
                      ✨ Synced with Admin Workout Library
                    </span>
                  </div>
                  <h2 className={`text-2xl sm:text-3xl font-black uppercase font-display tracking-tight ${textPrimary}`}>
                    {resolvedSchedule.isMemberCustomized ? resolvedSchedule.title : workoutInfo.title}
                  </h2>
                  <p className={`text-xs mt-1.5 max-w-2xl leading-relaxed ${textSecondary}`}>
                    Progressive 5-Month cycle designed to systematically mobilize stubborn visceral fat through compound resistance, metabolic intervals, and deep abdominal wall compression.
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
                  <div className="flex items-center gap-1 p-1 bg-[#F7F7F7] dark:bg-black rounded-2xl border border-[#E5E5E5] dark:border-neutral-800">
                    <button
                      type="button"
                      onClick={() => setSelectedTrack("Men")}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                        selectedTrack === "Men"
                          ? "bg-[#E53935] text-white shadow-xs"
                          : "text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                      }`}
                    >
                      Men Track
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedTrack("Women")}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                        selectedTrack === "Women"
                          ? "bg-rose-600 text-white shadow-xs"
                          : "text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                      }`}
                    >
                      Women Track
                    </button>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={handlePurgeMismatchedWorkouts}
                      disabled={isPurgingSplit}
                      className="min-h-[44px] px-4 py-3 rounded-2xl bg-[#D4AF37] hover:bg-[#F4D06F] text-black text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg transition cursor-pointer"
                      title="Purge every workout that does not belong to this day's category (e.g. flat bench press on back day) and reset with authentic matching exercises"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>{isPurgingSplit ? "Purging Split..." : "Purge Mismatched Workouts"}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsWorkoutExecutionMode(true);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="min-h-[44px] px-5 py-3 rounded-2xl bg-[#E10600] hover:bg-[#C40500] text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-[#E10600]/20 transition cursor-pointer touch-manipulation"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Start Workout</span>
                  </button>
                  <button
                    onClick={() => {
                      setActiveTab("dashboard");
                      setActiveGuideStep(0);
                      setGuideTimerSeconds(0);
                      setGuideTimerRunning(true);
                    }}
                    className="min-h-[44px] px-4 py-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-neutral-200 hover:border-[#E53935] text-xs font-black uppercase tracking-wider flex items-center gap-2 transition cursor-pointer touch-manipulation"
                  >
                    <Play className="w-3.5 h-3.5 fill-current text-[#E53935]" />
                    <span>Guided Companion</span>
                  </button>
                </div>
              </div>

              {/* Notification Banner when Admin purges mismatched workouts */}
              {purgeSuccessMsg && (
                <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-500/50 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-3 shadow-lg">
                  <Sparkles className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{purgeSuccessMsg}</span>
                </div>
              )}

              {/* 5-Month Phase Navigator Tabs */}
              <div className="space-y-2 pt-2 border-t border-[#E5E5E5] dark:border-neutral-800">
                <span className="text-[9px] font-mono text-[#555555] dark:text-neutral-400 uppercase font-black tracking-wider block">
                  SELECT 5-MONTH TRAINING PHASE:
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                  {[
                    { month: 1, days: "Days 1–28", title: "Month 1: Foundation", sub: "Metabolic Prep" },
                    { month: 2, days: "Days 29–56", title: "Month 2: HIIT Accelerate", sub: "Base Conditioning" },
                    { month: 3, days: "Days 57–84", title: "Month 3: Resistance", sub: "Progressive Overload" },
                    { month: 4, days: "Days 85–112", title: "Month 4: Conditioning", sub: "High Velocity" },
                    { month: 5, days: "Days 113–140", title: "Month 5: Peak Shred", sub: "Maximum Definition" }
                  ].map((m) => {
                    const currentMonth = Math.ceil(progress.currentWeek / 4);
                    const isSelectedMonth = currentMonth === m.month;
                    return (
                      <button
                        key={m.month}
                        onClick={() => {
                          const targetWeek = (m.month - 1) * 4 + 1;
                          handleSelectWeek(targetWeek);
                        }}
                        className={`p-3 rounded-2xl border text-left transition cursor-pointer flex flex-col justify-between ${
                          isSelectedMonth
                            ? "bg-[#E53935] text-white border-[#E53935] shadow-md shadow-[#E53935]/25"
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-[9px] font-mono font-black uppercase ${isSelectedMonth ? "text-white/85" : "text-[#8A6D12] dark:text-[#D4AF37]"}`}>
                            {m.days}
                          </span>
                          {isSelectedMonth && (
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                          )}
                        </div>
                        <div className="mt-1">
                          <span className="text-xs font-black uppercase block leading-tight truncate">
                            {m.title}
                          </span>
                          <span className={`text-[9px] block mt-0.5 truncate ${isSelectedMonth ? "text-white/80" : "text-[#666666] dark:text-neutral-400"}`}>
                            {m.sub}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Single Active Day Stepper Bar */}
              <div className={`pt-4 border-t flex flex-wrap items-center justify-between gap-3 ${borderCol}`}>
                <span className="text-[11px] font-mono font-black uppercase tracking-wider text-[#8A6D12] dark:text-[#D4AF37]">
                  Day {(progress.currentWeek - 1) * 7 + progress.currentDay} of 140 · {resolvedSchedule.weekdayLabel}
                </span>

                {/* Single Active Day Stepper */}
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handlePrevDay}
                    className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-mono font-bold cursor-pointer ${btnSecondary}`}
                    title="Previous Day"
                  >
                    ◀ Prev Day
                  </button>
                  <span className="px-3 py-1.5 rounded-lg text-xs font-mono font-black bg-[#D4AF37] text-black shadow-sm tabular-nums">
                    Day {(progress.currentWeek - 1) * 7 + progress.currentDay} / 140
                  </span>
                </div>
              </div>

              {/* Metric Summary Badges */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                <div className={`p-3.5 rounded-2xl border ${secondaryCardBg}`}>
                  <span className="text-[9px] font-mono text-[#555555] dark:text-neutral-400 uppercase block">Active Phase</span>
                  <span className="text-xs font-black text-[#E53935] uppercase block mt-0.5 truncate">
                    {workoutInfo.phase.split(":")[0]}
                  </span>
                </div>
                <div className={`p-3.5 rounded-2xl border ${secondaryCardBg}`}>
                  <span className="text-[9px] font-mono text-[#555555] dark:text-neutral-400 uppercase block">Target Burn</span>
                  <span className={`text-xs font-black uppercase block mt-0.5 ${textPrimary}`}>
                    🔥 {workoutInfo.calBurn}
                  </span>
                </div>
                <div className={`p-3.5 rounded-2xl border ${secondaryCardBg}`}>
                  <span className="text-[9px] font-mono text-[#555555] dark:text-neutral-400 uppercase block">Session Duration</span>
                  <span className={`text-xs font-black uppercase block mt-0.5 ${textPrimary}`}>
                    ⏱ {workoutInfo.duration}
                  </span>
                </div>
                <div className={`p-3.5 rounded-2xl border ${secondaryCardBg}`}>
                  <span className="text-[9px] font-mono text-[#555555] dark:text-neutral-400 uppercase block">Intensity Tier</span>
                  <span className="text-xs font-black text-emerald-700 dark:text-emerald-400 uppercase block mt-0.5">
                    ⚡ {workoutInfo.difficulty} Level
                  </span>
                </div>
              </div>
            </div>
            )}

            {/* Universal Scheduling Switchboard: Unassigned -> Rest -> Cardio -> Workout/Combined */}
            {resolvedSchedule.isUnassigned ? (
              <div className="py-2">
                <UnassignedDayCard
                  programName="5-Month Belly Fat Shred Program"
                  dayNumber={resolvedSchedule.dayNumber}
                  totalDays={140}
                  weekdayLabel={resolvedSchedule.weekdayLabel}
                  dateKey={resolvedSchedule.dateKey}
                  nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
                  nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
                  onCustomizeSchedule={() => setCustomizerOpenTrigger((c) => c + 1)}
                />
              </div>
            ) : resolvedSchedule.isRestDay || (!resolvedSchedule.isMemberCustomized && workoutInfo.isRestDay) ? (
              <div className="py-2">
                <RestDayCard
                  programId="belly_fat_shred"
                  programName="5-Month Belly Fat Shred Program"
                  dayNumber={resolvedSchedule.dayNumber}
                  totalDays={140}
                  weekdayLabel={resolvedSchedule.weekdayLabel}
                  dateKey={resolvedSchedule.dateKey}
                  restNotes={resolvedSchedule.notes}
                  nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
                  nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
                  isCompleted={
                    progress.completedWorkouts.includes(`week_${progress.currentWeek}_day_${progress.currentDay}`) ||
                    progress.completedRuns.includes(`week_${progress.currentWeek}_run_${progress.currentDay}`) ||
                    isDayCompleted
                  }
                  onComplete={() => handleToggleWorkout()}
                />
              </div>
            ) : resolvedSchedule.isCardioOnly || (!resolvedSchedule.isMemberCustomized && workoutInfo.isCardioDay) ? (
              <div className="py-4">
                <CardioDayCard
                  programId="belly_fat_shred"
                  programName="5-Month Belly Fat Shred Program"
                  dayNumber={resolvedSchedule.dayNumber}
                  totalDays={140}
                  distanceKm={resolvedSchedule.cardioPlan?.distanceKm || 5}
                  notes={resolvedSchedule.cardioPlan?.notes || resolvedSchedule.notes}
                  isCompleted={progress.completedRuns.includes(`week_${progress.currentWeek}_run_${progress.currentDay}`) || isDayCompleted}
                  onComplete={() => handleToggleRun()}
                />
              </div>
            ) : (
              <div className="space-y-4">
                {!showFocusedShredPlayer && shredScheduleData.sections.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {shredScheduleData.sections.map((sec) => {
                      const activeEx = shredScheduleData.exercises[workoutPlayerIndex];
                      const isCurrentSection = activeEx?.sectionKey === sec.key;
                      return (
                        <button
                          key={sec.key}
                          type="button"
                          onClick={() => setWorkoutPlayerIndex(sec.startIndex)}
                          className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer touch-manipulation border ${
                            isCurrentSection
                              ? "bg-[#E53935] text-white border-[#E53935] shadow-sm"
                              : "bg-white dark:bg-[#121216] text-[#333333] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-800 hover:bg-[#F2F2F2] dark:hover:bg-[#18181D]"
                          }`}
                        >
                          {sec.label} ({sec.count})
                        </button>
                      );
                    })}
                  </div>
                )}

                {showFocusedShredPlayer ? (
                <div id="belly-gif-player-stage" className="max-w-6xl mx-auto w-full scroll-mt-20">
                <SequentialWorkoutPlayer
                  workoutKey={`belly-schedule-${progress.currentWeek}-${progress.currentDay}-${selectedTrack}`}
                  programId="belly_fat_shred"
                  timerCategory="core_abs"
                  workoutTitle={resolvedSchedule.isMemberCustomized ? resolvedSchedule.title : workoutInfo.title}
                  subtitle={`Day ${(progress.currentWeek - 1) * 7 + progress.currentDay} of 140 • ${selectedTrack} Track${resolvedSchedule.weekdayLabel ? ` • ${resolvedSchedule.weekdayLabel}` : ""}`}
                  dayNumber={currentSeqDay}
                  onBackToChallenge={() => setIsWorkoutExecutionMode(false)}
                  backToChallengeLabel="Back to Challenge"
                  phaseLabel={workoutInfo.phase.split(":")[0]}
                  dayLabel={`Day ${currentSeqDay} of 140`}
                  workoutFocus={resolvedSchedule.isMemberCustomized ? resolvedSchedule.title : workoutInfo.title}
                  nextWorkoutLabel={currentSeqDay < 140 ? `Day ${currentSeqDay + 1} of 140` : undefined}
                  estimatedDuration={workoutInfo.duration}
                  estimatedCalories={workoutInfo.calBurn}
                  caloriesBurned={parseInt(String(workoutInfo.calBurn || "380").replace(/[^\d]/g, ""), 10) || 380}
                  exercisesCompletedCount={shredScheduleData.exercises.length}
                  streakCount={progress.streaks.workoutStreak + (progress.completedWorkouts.includes(`week_${progress.currentWeek}_day_${progress.currentDay}`) ? 0 : 1)}
                  exercises={shredScheduleData.exercises}
                  activeIndex={workoutPlayerIndex}
                  onActiveIndexChange={setWorkoutPlayerIndex}
                  onCompleteWorkout={() => {
                    setIsWorkoutExecutionMode(false);
                    handleToggleWorkout(true);
                  }}
                  completeWorkoutLabel={`Finish Day ${(progress.currentWeek - 1) * 7 + progress.currentDay}`}
                  isWorkoutCompleted={
                    progress.completedWorkouts.includes(
                      `week_${progress.currentWeek}_day_${progress.currentDay}`
                    ) || isDayCompleted
                  }
                  dayId={`week_${progress.currentWeek}_day_${progress.currentDay}`}
                  onCardioExerciseCompleted={(ex) => {
                    if (!completedGuideDrills[ex.drillId]) {
                      handleToggleGuideDrill(ex.drillId, ex.name, ex.reps);
                    }
                  }}
                  onReturnToSummary={() => {
                    setWorkoutPlayerIndex(0);
                    setIsWorkoutExecutionMode(false);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  renderHeaderActions={(ex) => {
                    const isChecked = !!completedGuideDrills[ex.drillId];
                    return (
                      <button
                        type="button"
                        onClick={() => handleToggleGuideDrill(ex.drillId, ex.name, ex.reps)}
                        className={`min-h-[44px] px-3.5 py-2 rounded-xl text-[11px] font-mono font-bold uppercase transition flex items-center justify-center gap-1.5 cursor-pointer touch-manipulation border ${
                          isChecked
                            ? "bg-emerald-600 border-emerald-500 text-white hover:bg-emerald-700"
                            : "bg-[var(--surface)] dark:bg-[#1A1A20] border-[var(--border)] dark:border-neutral-700 text-neutral-100 hover:bg-[#E53935] hover:border-[#E53935] hover:text-white"
                        }`}
                      >
                        {isChecked ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : <Play className="w-3 h-3 fill-current" />}
                        <span>{isChecked ? "Done" : "Check Off"}</span>
                      </button>
                    );
                  }}
                />
                </div>
                ) : resolvedSchedule.isCombined ? (
                  <CardioDayCard
                    programId="belly_fat_shred"
                    programName="5-Month Belly Fat Shred Program"
                    dayNumber={resolvedSchedule.dayNumber}
                    totalDays={140}
                    mode="combined"
                    cardioDone={combinedCardioDone}
                    onFinishCardio={markCombinedCardioDone}
                    onStartWorkout={() => {
                      setIsWorkoutExecutionMode(true);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    startWorkoutLabel="Start Workout"
                  />
                ) : (
                  <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                        Day {currentSeqDay} of 140 · {resolvedSchedule.weekdayLabel}
                      </p>
                      <h3 className="text-base font-black text-[var(--fg)]">
                        {resolvedSchedule.isMemberCustomized ? resolvedSchedule.title : workoutInfo.title}
                      </h3>
                      <p className="text-xs text-[var(--fg-muted)]">
                        {shredScheduleData.exercises.length} {shredScheduleData.exercises.length === 1 ? "exercise" : "exercises"} ready in full-screen workout view.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsWorkoutExecutionMode(true);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="min-h-[48px] px-6 py-3 rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>
                        {progress.completedWorkouts.includes(`week_${progress.currentWeek}_day_${progress.currentDay}`) || isDayCompleted
                          ? "Replay Workout"
                          : "Start Workout"}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Modifications & Intensity Scaling panel */}
            {!showFocusedShredPlayer && (
            <>
            <div className="grid lg:grid-cols-3 gap-6 pt-4">
              {/* Target modifications */}
              <div className={`lg:col-span-2 border rounded-3xl p-4 sm:p-8 space-y-4 ${cardBg}`}>
                <div className="flex items-center gap-2.5 border-b pb-3 border-[#E5E5E5] dark:border-neutral-800">
                  <Flame className="w-5 h-5 text-[#D32F2F]" />
                  <h3 className={`text-base font-black uppercase font-display ${textPrimary}`}>
                    Intensity Progression & Scaling Matrix
                  </h3>
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                    <span className="text-[9px] font-mono font-black text-slate-400 bg-slate-900/10 px-2.5 py-0.5 rounded uppercase">
                      Beginner Tuning
                    </span>
                    <p className={`text-xs mt-2.5 leading-relaxed ${isDark ? "text-slate-300" : "text-slate-700"}`}>
                      {workoutInfo.modifications.beginner}
                    </p>
                  </div>

                  <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                    <span className="text-[9px] font-mono font-black text-sky-500 bg-sky-500/10 px-2.5 py-0.5 rounded uppercase">
                      Intermediate Tuning
                    </span>
                    <p className={`text-xs mt-2.5 leading-relaxed ${isDark ? "text-slate-300" : "text-slate-700"}`}>
                      {workoutInfo.modifications.intermediate}
                    </p>
                  </div>

                  <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                    <span className="text-[9px] font-mono font-black text-amber-500 bg-amber-500/10 px-2.5 py-0.5 rounded uppercase">
                      Advanced Tuning
                    </span>
                    <p className={`text-xs mt-2.5 leading-relaxed ${isDark ? "text-slate-300" : "text-slate-700"}`}>
                      {workoutInfo.modifications.advanced}
                    </p>
                  </div>
                </div>
              </div>

              {/* Science of overall deficit */}
              <div className={`border rounded-3xl p-6 sm:p-8 ${cardBg}`}>
                <h3 className={`text-base font-black uppercase font-display border-b pb-3 flex items-center gap-2 ${borderCol}`}>
                  <Info className="w-4 h-4 text-[#D32F2F]" />
                  <span>Scientific Fact Check</span>
                </h3>

                <p className={`text-xs leading-relaxed mt-3.5 ${textSecondary}`}>
                  <strong>Can you target belly fat directly?</strong> No, localized fat mobilization (spot reduction) is a physiological myth.
                  Lipolysis is systemic. Fatty acids are released from adipose tissue pools throughout the body during a caloric deficit.
                  Consistent compound exercises and high incline walks elevate your daily energy expenditure, pulling down overall fat percentages,
                  which over time permanently reduces abdominal and visceral layers.
                </p>
              </div>
            </div>

            {/* Secure Premium Program Vault from API */}
            {premiumProgramContent ? (
              <div className={`border rounded-3xl p-6 sm:p-8 mt-8 relative overflow-hidden bg-white dark:bg-[#121216] border-[#D4AF37]/35 shadow-sm dark:shadow-none`}>
                <div className="absolute top-0 right-0 p-6 opacity-5 pointer-events-none">
                  <Shield className="w-48 h-48 text-[#D4AF37]" />
                </div>
                
                <div className={`flex items-center gap-3 border-b pb-4 mb-6 ${borderCol}`}>
                  <div className="p-2.5 bg-[#D4AF37]/10 border border-[#D4AF37]/25 rounded-xl">
                    <Trophy className="w-5 h-5 text-[#8A6D12] dark:text-[#D4AF37]" />
                  </div>
                  <div>
                    <span className="text-[10px] font-mono font-black text-[#8A6D12] dark:text-[#D4AF37] uppercase tracking-widest">
                      🔒 SECURE PREMIUM PROGRAM DATA VAULT
                    </span>
                    <h3 className={`text-xl font-black uppercase font-display mt-0.5 ${textPrimary}`}>
                      {premiumProgramContent.programName || "5-Month Belly Fat Shred Program"}
                    </h3>
                  </div>
                </div>

                <div className="grid md:grid-cols-3 gap-6">
                  {/* Column 1: Scientific Framework */}
                  <div className={`p-5 rounded-2xl border space-y-4 ${secondaryCardBg}`}>
                    <h4 className={`text-xs font-black uppercase tracking-wider font-mono flex items-center gap-2 ${textPrimary}`}>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37]"></span>
                      Scientific Deficit Matrix
                    </h4>
                    <p className={`text-xs leading-relaxed ${textSecondary}`}>
                      {premiumProgramContent.scientificFramework?.spotReductionMyth}
                    </p>
                    <div className="space-y-3 pt-2">
                      <span className="text-[10px] font-mono text-[#555555] dark:text-neutral-400 uppercase font-black block">
                        5-Month Strategic Milestones
                      </span>
                      {premiumProgramContent.scientificFramework?.phases?.map((p: any) => (
                        <div key={p.phase} className="p-3 rounded-xl border text-[11px] bg-white dark:bg-black border-[#E5E5E5] dark:border-neutral-800">
                          <span className="font-mono font-black text-[#8A6D12] dark:text-[#D4AF37] block mb-0.5">
                            Phase {p.phase}: {p.title}
                          </span>
                          <span className={textSecondary}>{p.description}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Column 2: Elite Workouts */}
                  <div className={`p-5 rounded-2xl border space-y-4 ${secondaryCardBg}`}>
                    <h4 className={`text-xs font-black uppercase tracking-wider font-mono flex items-center gap-2 ${textPrimary}`}>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37]"></span>
                      Elite Circuit Protocols
                    </h4>
                    <div className="space-y-4">
                      {premiumProgramContent.eliteWorkouts?.map((w: any) => (
                        <div key={w.id} className="p-4 rounded-xl border space-y-2 bg-white dark:bg-black border-[#E5E5E5] dark:border-neutral-800">
                          <div className="flex justify-between items-center">
                            <span className={`text-xs font-black ${textPrimary}`}>{w.name}</span>
                            <span className="text-[10px] font-mono text-[#8A6D12] dark:text-[#D4AF37] bg-[#D4AF37]/10 px-2 py-0.5 rounded">
                              {w.duration}
                            </span>
                          </div>
                          <div className="grid sm:grid-cols-2 gap-4 pt-3 border-t border-[#E5E5E5] dark:border-neutral-800">
                            {w.exercises?.map((ex: any, idx: number) => {
                              const auth = resolveAuthenticExercise(ex.name, ex.gifUrl);
                              return (
                                <div key={idx} className="rounded-2xl overflow-hidden border flex flex-col justify-between transition-all hover:shadow-md bg-[#F7F7F7] dark:bg-[#121216] border-[#E5E5E5] dark:border-neutral-800">
                                  <div className="w-full aspect-video workout-media-frameless flex items-center justify-center relative overflow-hidden">
                                    <UnifiedExerciseMedia exerciseName={auth.name} mediaUrl={auth.gifUrl} className="w-full h-full object-contain workout-gif-display" />
                                    <div className="absolute top-2 left-2 px-2 py-0.5 bg-black/80 backdrop-blur-md rounded-md text-[9px] font-mono font-bold text-white z-10 border border-[var(--border)] dark:border-white/10">
                                      {ex.sets} sets × {ex.reps}
                                    </div>
                                  </div>
                                  <div className="p-3 text-[11px] space-y-1">
                                    <span className="font-mono font-black uppercase block truncate text-[#171717] dark:text-neutral-200">
                                      {auth.name}
                                    </span>
                                    <span className="text-[#555555] dark:text-neutral-400 text-[10px] line-clamp-2">{ex.instructions}</span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Column 3: Secret Hacks */}
                  <div className={`p-5 rounded-2xl border space-y-4 ${secondaryCardBg}`}>
                    <h4 className={`text-xs font-black uppercase tracking-wider font-mono flex items-center gap-2 ${textPrimary}`}>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37]"></span>
                      Thermodynamic Coaching Hacks
                    </h4>
                    <div className="space-y-4">
                      {premiumProgramContent.secretHacks?.map((hack: any, idx: number) => (
                        <div key={idx} className="p-4 rounded-xl border space-y-2 bg-white dark:bg-black border-[#E5E5E5] dark:border-neutral-800">
                          <span className="text-xs font-black text-[#8A6D12] dark:text-[#D4AF37] block">
                            💡 {hack.title}
                          </span>
                          <p className={`text-[11px] leading-relaxed ${textSecondary}`}>
                            {hack.details}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : fetchingPremiumContent ? (
              <div className={`border rounded-3xl p-8 flex flex-col items-center justify-center text-center gap-3 mt-8 ${cardBg}`}>
                <RefreshCw className="w-6 h-6 text-[#D4AF37] animate-spin" />
                <span className="text-xs font-mono text-[#555555] dark:text-neutral-400">
                  Authorizing Token Credentials & Decrypting Program Module...
                </span>
              </div>
            ) : null}
            </>
            )}

          </div>
        )}

        {/* TAB: HOME WORKOUT MODULE */}
        {activeTab === "home-workouts" && (
          <div className="space-y-8 relative">
            {/* Main Circuit Header */}
            <div className={`border rounded-3xl p-6 sm:p-8 ${cardBg} relative overflow-hidden`}>
              <div className="absolute top-0 right-0 p-6 opacity-5 pointer-events-none">
                <Flame className="w-48 h-48 text-[#E53935]" />
              </div>
              
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2 items-center">
                    <span className="text-[9px] font-mono font-black text-[#E53935] bg-[#E53935]/10 border border-[#E53935]/25 px-3 py-1 rounded-full uppercase tracking-wider">
                      {bellyFatCardioCircuit.category}
                    </span>
                    <span className="text-[9px] font-mono font-black text-[#F4D06F] bg-[#D4AF37]/10 border border-[#D4AF37]/25 px-3 py-1 rounded-full uppercase tracking-wider">
                      {bellyFatCardioCircuit.level}
                    </span>
                    <span className="text-[9px] font-mono font-black text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 rounded-full uppercase tracking-wider">
                      {bellyFatCardioCircuit.workoutType}
                    </span>
                  </div>
                  
                  <h2 className={`text-3xl font-black uppercase tracking-tight font-display ${textPrimary}`}>
                    {bellyFatCardioCircuit.title}
                  </h2>
                  
                  <p className={`text-xs max-w-2xl leading-relaxed ${textSecondary}`}>
                    An elite, high-intensity aerobic system requiring zero equipment, designed to spike metabolic rate, maximize calorie output, and stimulate fat-burning post-exercise.
                  </p>
                  
                  {/* Metadata Indicators Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800">
                    <div>
                      <span className="text-[10px] text-[#555555] dark:text-neutral-400 font-mono uppercase block">Equipment</span>
                      <span className={`text-xs font-black mt-0.5 block ${textPrimary}`}>{bellyFatCardioCircuit.equipment}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#555555] dark:text-neutral-400 font-mono uppercase block">Duration</span>
                      <span className={`text-xs font-black mt-0.5 block ${textPrimary}`}>{bellyFatCardioCircuit.duration}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#555555] dark:text-neutral-400 font-mono uppercase block">Calories Burned</span>
                      <span className="text-xs font-black mt-0.5 block text-[#E53935]">{bellyFatCardioCircuit.estimatedCalories}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#555555] dark:text-neutral-400 font-mono uppercase block">Target Areas</span>
                      <span className={`text-xs font-black mt-0.5 block ${textPrimary} truncate`} title={bellyFatCardioCircuit.targetAreas.join(", ")}>
                        {bellyFatCardioCircuit.targetAreas.slice(0, 3).join(", ")}...
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Action buttons */}
                {user.subscriptionStatus === "premium" || user.role === "admin" ? (
                  <div className="flex flex-col gap-3 shrink-0">
                    <button
                      onClick={() => setIsPlayingHomeWorkout(true)}
                      className="min-h-[44px] px-6 py-3.5 bg-[#E53935] text-white hover:bg-[#C62828] rounded-2xl text-xs font-black uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 cursor-pointer transition transform hover:scale-105"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Start Workout Circuit</span>
                    </button>
                    
                    <button
                      onClick={toggleCircuitFavorite}
                      className={`min-h-[44px] px-6 py-3 border rounded-2xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                        isCircuitFavorited 
                          ? "border-[#E53935] bg-[#E53935]/15 text-[#E53935]" 
                          : "border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-300 hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isCircuitFavorited ? "fill-current" : ""}`} />
                      <span>{isCircuitFavorited ? "Circuit Saved" : "Save Circuit"}</span>
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Scientific Spot Reduction Disclaimer */}
            <div className="p-4 rounded-2xl border border-[#D4AF37]/30 bg-[#D4AF37]/10 dark:bg-[#D4AF37]/5 text-xs text-[#7A5E0B] dark:text-[#F4D06F] flex gap-3 leading-relaxed">
              <span className="text-lg shrink-0">⚠️</span>
              <div>
                <strong className="uppercase font-mono tracking-wider block mb-1">Scientific Coaching Note:</strong>
                belly fat cannot be reduced through spot reduction and that consistent nutrition, strength training, cardio, hydration, recovery, and calorie control are essential for overall fat loss.
              </div>
            </div>

            {/* Exercises Grid Container */}
            <div className="relative">
              {/* Premium Lock Overlay for Free Users */}
              {user.subscriptionStatus !== "premium" && user.role !== "admin" && (
                <div className="absolute inset-0 z-40 flex items-center justify-center p-6 bg-black/60 backdrop-blur-md rounded-3xl">
                  <div className="bg-white dark:bg-[#121216] border border-[#D4AF37]/35 rounded-3xl p-8 max-w-md text-center shadow-2xl relative overflow-hidden">
                    <div className="absolute -top-10 -right-10 w-32 h-32 bg-[#D4AF37]/10 rounded-full blur-2xl"></div>
                    <div className="w-16 h-16 bg-[#D4AF37]/10 border border-[#D4AF37]/25 rounded-full flex items-center justify-center mx-auto mb-4 animate-pulse">
                      <Lock className="w-8 h-8 text-[#8A6D12] dark:text-[#D4AF37]" />
                    </div>
                    
                    <span className="text-[10px] font-mono font-black text-[#8A6D12] dark:text-[#F4D06F] uppercase tracking-widest bg-[#D4AF37]/15 dark:bg-[#D4AF37]/10 px-3 py-1 rounded-full">
                      👑 Premium Module Lock
                    </span>
                    
                    <h3 className="text-xl font-black uppercase text-[#171717] dark:text-white mt-4 font-display">
                      Unlock Home HIIT Cardio Circuit
                    </h3>
                    
                    <p className="text-xs text-[#555555] dark:text-neutral-400 mt-2 leading-relaxed">
                      This premium workout circuit features 12 calorie-scorching movements, interactive video guides, speech-synthesized voice count-downs, real-time heart rate tracking, and automated cloud sync.
                    </p>
                    
                    <button
                      onClick={() => setView("pricing")}
                      className="min-h-[44px] w-full mt-6 px-6 py-3.5 bg-[#E53935] text-white hover:bg-[#C62828] rounded-2xl text-xs font-black uppercase tracking-wider shadow-lg cursor-pointer transform transition hover:scale-[1.02]"
                    >
                      Unlock Premium Access Now
                    </button>
                  </div>
                </div>
              )}

              {/* Sequential Single-Exercise Circuit Player */}
              <div className={user.subscriptionStatus !== "premium" && user.role !== "admin" ? "blur-md select-none pointer-events-none opacity-35" : ""}>
                {bellyFatCardioCircuit.exercises.length === 0 ? (
                  <div className="py-16 px-6 text-center border-2 border-dashed border-[#D4D4D4] dark:border-neutral-800 rounded-3xl bg-white dark:bg-[#121216]">
                    <p className={`text-sm font-bold uppercase tracking-wider ${textPrimary}`}>No Pre-Existing Exercises Loaded</p>
                    <p className="text-xs text-[#555555] dark:text-neutral-400 max-w-md mx-auto mt-1">
                      Legacy default exercises and GIFs have been cleared. As admin uploads exercises, they will appear dynamically here.
                    </p>
                  </div>
                ) : (
                  <SequentialWorkoutPlayer
                    workoutKey="belly-fat-home-cardio-circuit"
                    programId="belly_fat_shred"
                    timerCategory="cardio_intervals"
                    workoutTitle={bellyFatCardioCircuit.title || "Belly Fat Home Cardio Circuit"}
                    subtitle="Zero-Equipment Fat Burn"
                    exercises={bellyFatCardioCircuit.exercises.map(
                      (exercise): SequentialWorkoutExercise & {
                        caloriesEst: string;
                        beginnerMod: string;
                        advancedVar: string;
                        safetyCue: string;
                      } => {
                        const auth = resolveAuthenticExercise(
                          exercise.name || exercise.mediaName,
                          (exercise as any).gifUrl
                        );
                        const safetyList = Array.isArray(exercise.safetyTips)
                          ? exercise.safetyTips.map((item) => String(item).trim()).filter(Boolean)
                          : exercise.safetyTips
                          ? [String(exercise.safetyTips).trim()]
                          : ["Maintain controlled breathing and neutral spine alignment."];
                        return {
                          id: exercise.id,
                          name: auth.name,
                          mediaUrl: auth.gifUrl,
                          reps:
                            typeof exercise.duration === "number"
                              ? `${exercise.duration}s`
                              : String(exercise.duration || ""),
                          muscleGroups: Array.isArray(exercise.muscles) ? exercise.muscles : ["Full Body"],
                          instructions: Array.isArray(exercise.instructions)
                            ? exercise.instructions
                            : typeof exercise.instructions === "string" && (exercise.instructions as string).trim()
                            ? [exercise.instructions]
                            : ["Execute movement with controlled tempo and proper alignment."],
                          formInstructions: resolveExerciseFormInstructions(
                            {
                              id: exercise.id,
                              name: auth.name,
                              exerciseName: exercise.name || exercise.mediaName,
                              formInstructions: (exercise as any).formInstructions
                            },
                            centralizedExercises
                          ),
                          caloriesEst: exercise.caloriesEst,
                          beginnerMod: exercise.beginnerMod,
                          advancedVar: exercise.advancedVar,
                          safetyTips: safetyList,
                          safetyCue: safetyList.join(" ")
                        };
                      }
                    )}
                    renderHeaderActions={(ex) => {
                      const isFav = favoriteExercises.includes(ex.id);
                      return (
                        <button
                          type="button"
                          onClick={() => toggleFavoriteExercise(ex.id)}
                          aria-label={isFav ? "Remove from favorites" : "Add to favorites"}
                          className={`min-h-[44px] min-w-[44px] p-2 rounded-xl border transition cursor-pointer touch-manipulation flex items-center justify-center ${
                            isFav
                              ? "border-red-500/40 bg-red-500/15 text-[#E53935]"
                              : "border-[var(--border)] dark:border-neutral-700 bg-[var(--surface)] dark:bg-[#1A1A20] text-neutral-300 hover:text-[#E53935]"
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${isFav ? "fill-current" : ""}`} />
                        </button>
                      );
                    }}
                    renderExtraDetails={(ex) => (
                      <div className="space-y-3 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#18181D] border border-[var(--border)] dark:border-neutral-800 space-y-1">
                            <span className="text-[10px] font-mono font-bold uppercase text-emerald-400 block">
                              Calorie Burn
                            </span>
                            <p className="text-neutral-200 font-semibold">{ex.caloriesEst}</p>
                          </div>
                          <div className="p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#18181D] border border-[var(--border)] dark:border-neutral-800 space-y-1">
                            <span className="text-[10px] font-mono font-bold uppercase text-amber-400 block">
                              Beginner Mod
                            </span>
                            <p className="text-[var(--text-muted)] dark:text-neutral-300">{ex.beginnerMod}</p>
                          </div>
                          <div className="p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#18181D] border border-[var(--border)] dark:border-neutral-800 space-y-1">
                            <span className="text-[10px] font-mono font-bold uppercase text-blue-400 block">
                              Advanced Var
                            </span>
                            <p className="text-[var(--text-muted)] dark:text-neutral-300">{ex.advancedVar}</p>
                          </div>
                        </div>

                        <div className="p-3.5 rounded-2xl bg-red-950/25 border border-red-500/20 text-xs text-red-300 leading-relaxed flex gap-2 items-start">
                          <Shield className="w-4 h-4 text-[#E53935] shrink-0 mt-0.5" />
                          <div>
                            <strong className="uppercase font-mono text-[10px] text-[#E53935] block">
                              Safety Cue
                            </strong>
                            <span>{ex.safetyCue}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: RUNNING PLAN */}
        {activeTab === "running" && (
          <div className="space-y-8">
            <div className={`border rounded-3xl p-6 sm:p-8 ${cardBg}`}>
              <span className="text-[9px] font-mono text-[#D32F2F] uppercase block tracking-widest mb-1">CARDIOVASCULAR METRICS</span>
              <h2 className={`text-2xl font-black uppercase font-display ${textPrimary}`}>Aerobic Running Protocol</h2>
              <p className={`text-xs mt-2 max-w-xl ${textSecondary}`}>
                Frequency: Scheduled aerobic sessions across your 140-day cycle. Target distance: 3 to 5 Kilometer continuous run. Mark each session to update your daily statistics.
              </p>

              <div className={`grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-6 border-t ${borderCol}`}>
                <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                  <span className="text-[9px] text-slate-500 font-mono uppercase block">Total Completed</span>
                  <span className={`text-xl font-black mt-1 block ${textPrimary}`}>{totalCompletedRuns} Runs</span>
                </div>
                <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                  <span className="text-[9px] text-slate-500 font-mono uppercase block">Total Distance</span>
                  <span className="text-xl font-black text-[#D32F2F] mt-1 block">{totalKmCompleted} KM</span>
                </div>
                <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                  <span className="text-[9px] text-slate-500 font-mono uppercase block">Session Pace</span>
                  <span className={`text-xl font-black mt-1 block ${textPrimary}`}>{totalCompletedRuns} Logged</span>
                </div>
                <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                  <span className="text-[9px] text-slate-500 font-mono uppercase block">Streak Score</span>
                  <span className="text-xl font-black text-emerald-500 mt-1 block">{progress.streaks.runningStreak} Runs</span>
                </div>
              </div>
            </div>

            {/* Cardio logs layout */}
            <div className="grid lg:grid-cols-3 gap-8">
              
              {/* Target active run panel */}
              <div className={`border rounded-3xl p-6 space-y-6 ${cardBg}`}>
                <div className={`flex justify-between items-center border-b pb-4 ${borderCol}`}>
                  <div>
                    <h3 className={`text-sm font-black uppercase font-display ${textPrimary}`}>
                      Today&apos;s Cardio Assignment: Day {(progress.currentWeek - 1) * 7 + progress.currentDay}
                    </h3>
                    <p className="text-[10px] text-slate-500 mt-1 uppercase font-mono">
                      {isRunScheduled ? "★ ACTIVE RUN SCHEDULED TODAY" : "Active Walk / Rest Day"}
                    </p>
                  </div>
                  
                  <span className={`text-xs font-bold ${textSecondary}`}>
                    3 - 5 KM TARGET
                  </span>
                </div>

                <div className={`p-5 rounded-2xl border space-y-3 ${secondaryCardBg}`}>
                  <p className={`text-xs leading-relaxed font-sans ${isDark ? "text-slate-300" : "text-slate-700"}`}>
                    Aim for a sustained, steady-state zone 2 aerobic exertion (typically 65-75% of maximum heart rate). 
                    This zone maximizes lipid utilization relative to glycogen, protecting active muscle mass while expanding daily caloric output.
                  </p>
                  
                  <ul className="space-y-1.5 text-[11px] text-slate-400">
                    <li className="flex gap-2 items-center">
                      <span className="text-emerald-500">✓</span>
                      <span>Target: Maintain continuous breathing (conversational pace).</span>
                    </li>
                    <li className="flex gap-2 items-center">
                      <span className="text-emerald-500">✓</span>
                      <span>Cadence: Stay light on feet, strike mid-foot to prevent joint stress.</span>
                    </li>
                  </ul>
                </div>

                <button
                  onClick={handleToggleRun}
                  className={`w-full py-4 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer ${
                    dailyHabitState.run
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "bg-[#D32F2F] hover:bg-[#B71C1C] text-white"
                  }`}
                >
                  {dailyHabitState.run ? (
                    <>
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>3-5 KM Run Completed</span>
                    </>
                  ) : (
                    <span>Check off today's 3-5 KM Run</span>
                  )}
                </button>
              </div>

              {/* Running checklist / history log */}
              <div className={`border rounded-3xl p-6 space-y-4 ${cardBg}`}>
                <h3 className={`text-sm font-black uppercase font-display border-b pb-3 ${borderCol}`}>
                  Run Progression Log
                </h3>
                
                <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1">
                  {progress.completedRuns.length === 0 ? (
                    <div className="text-center py-6 text-xs text-slate-500 italic">
                      No runs logged yet. Put on your trainers and hit the track!
                    </div>
                  ) : (
                    progress.completedRuns.map((runKey, idx) => {
                      const parts = runKey.split("_");
                      const wk = parts[1];
                      const dy = parts[3];
                      return (
                        <div key={idx} className={`p-3 rounded-xl border flex items-center justify-between ${secondaryCardBg}`}>
                          <div className="flex items-center gap-2">
                            <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></div>
                            <span className={`text-xs font-black ${isDark ? "text-slate-200" : "text-slate-800"}`}>DAY {((Number(wk) || 1) - 1) * 7 + (Number(dy) || 1)}</span>
                          </div>
                          <span className="text-[10px] font-mono text-emerald-400 uppercase font-bold">5.0 KM • COMPLETED</span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

            </div>

          </div>
        )}

        {/* TAB 4: NUTRITION GUIDE */}
        {activeTab === "nutrition" && (
          <div className="space-y-8">
              <div className={`border rounded-3xl p-6 sm:p-8 ${cardBg}`}>
              <span className="text-[9px] font-mono text-[#E53935] uppercase block tracking-widest mb-1">CALORIC STABILITY</span>
              <h2 className={`text-2xl font-black uppercase font-display ${textPrimary}`}>Target Shred Nutrition Desk</h2>
              <p className={`text-xs mt-2 max-w-xl ${textSecondary}`}>
                A structured calorie deficit of 300 to 500 kcal below maintenance is required. Center your menus on dense protein, fiber, and whole tubers.
              </p>
            </div>

            <div className="grid lg:grid-cols-2 gap-8">
              
              {/* Foods to eat frequently */}
              <div className={`border rounded-3xl p-6 space-y-6 ${cardBg}`}>
                <h3 className={`text-base font-black uppercase font-display border-b pb-3 flex items-center gap-2 ${borderCol}`}>
                  <Apple className="w-5 h-5 text-emerald-500" />
                  <span>Foods to Eat Frequently</span>
                </h3>

                <div className="space-y-4 max-h-[450px] overflow-y-auto pr-1">
                  
                  <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                    <span className="text-[9px] font-mono text-emerald-400 font-bold uppercase">Dense Lean Proteins</span>
                    <h4 className={`text-xs font-black uppercase mt-1 ${textPrimary}`}>Chicken, Turkey, Fish, Eggs, Beans</h4>
                    <p className={`text-[11px] mt-1 leading-relaxed ${textSecondary}`}>
                      Sufficient protein ingestion preserves fat-free mass while triggering high thermal effect of food (digestion expenditure).
                    </p>
                  </div>

                  <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                    <span className="text-[9px] font-mono text-emerald-400 font-bold uppercase">Probiotics & Satiety</span>
                    <h4 className={`text-xs font-black uppercase mt-1 ${textPrimary}`}>Greek Yogurt & Low-Fat Dairy</h4>
                    <p className={`text-[11px] mt-1 leading-relaxed ${textSecondary}`}>
                      Dense amino structures regulate appetite loops, protecting muscular integrity under fat-burning stresses.
                    </p>
                  </div>

                  <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                    <span className="text-[9px] font-mono text-emerald-400 font-bold uppercase">Sustained Carbohydrates</span>
                    <h4 className={`text-xs font-black uppercase mt-1 ${textPrimary}`}>Oats, Brown Rice, Sweet Potatoes, Yam</h4>
                    <p className={`text-[11px] mt-1 leading-relaxed ${textSecondary}`}>
                      Complex fibers with flat glycemic indexes feed muscular glycogen reserves without causing rapid insulin release.
                    </p>
                  </div>

                  <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                    <span className="text-[9px] font-mono text-emerald-400 font-bold uppercase">Cruciferous & Leafy Greets</span>
                    <h4 className={`text-xs font-black uppercase mt-1 ${textPrimary}`}>Spinach, Broccoli, Carrots, Cucumbers, Tomatoes</h4>
                    <p className={`text-[11px] mt-1 leading-relaxed ${textSecondary}`}>
                      High volume, low density fibers that mechanically distend the stomach, sending continuous fullness signals.
                    </p>
                  </div>

                  <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                    <span className="text-[9px] font-mono text-emerald-400 font-bold uppercase">Lipid Regulators</span>
                    <h4 className={`text-xs font-black uppercase mt-1 ${textPrimary}`}>Avocados, Walnuts, Almonds, Olive Oil</h4>
                    <p className={`text-[11px] mt-1 leading-relaxed ${textSecondary}`}>
                      Healthy monounsaturated fats optimize critical hormone production (including testosterone and thyroid hormones).
                    </p>
                  </div>

                </div>
              </div>

              {/* Foods to limit / avoid */}
              <div className={`border rounded-3xl p-6 space-y-6 ${cardBg}`}>
                <h3 className={`text-base font-black uppercase font-display border-b pb-3 flex items-center gap-2 ${borderCol}`}>
                  <Ban className="w-5 h-5 text-[#E53935]" />
                  <span>Foods to Limit or Avoid</span>
                </h3>

                <div className="space-y-4 max-h-[450px] overflow-y-auto pr-1">
                  
                  <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                    <span className="text-[9px] font-mono text-[#E53935] font-bold uppercase">Refined Sugar Cascades</span>
                    <h4 className={`text-xs font-black uppercase mt-1 ${textPrimary}`}>Sugary Drinks, Soda, Candy, Ice Cream</h4>
                    <p className={`text-[11px] mt-1 leading-relaxed font-sans ${textSecondary}`}>
                      <strong>Why:</strong> High fructose rapidly floods the bloodstream, forcing sudden insulin surges that immediately halt lipolysis and promote visceral fat storage.
                    </p>
                  </div>

                  <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                    <span className="text-[9px] font-mono text-[#E53935] font-bold uppercase">Empty Ethanol Sinks</span>
                    <h4 className={`text-xs font-black uppercase mt-1 ${textPrimary}`}>Alcohol, Cocktails, Beers</h4>
                    <p className={`text-[11px] mt-1 leading-relaxed font-sans ${textSecondary}`}>
                      <strong>Why:</strong> Ethanol is processed preferentially by the liver, pausing fat breakdown pathways. It also causes late-night appetite dysregulation.
                    </p>
                  </div>

                  <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                    <span className="text-[9px] font-mono text-[#E53935] font-bold uppercase">Trans Fats & Oxidation</span>
                    <h4 className={`text-xs font-black uppercase mt-1 ${textPrimary}`}>Deep Fried Foods, Fast Food Burgers</h4>
                    <p className={`text-[11px] mt-1 leading-relaxed font-sans ${textSecondary}`}>
                      <strong>Why:</strong> High thermal processed industrial seed oils trigger systemic arterial swelling, compounding vascular stresses.
                    </p>
                  </div>

                  <div className={`p-4 rounded-2xl border ${secondaryCardBg}`}>
                    <span className="text-[9px] font-mono text-[#E53935] font-bold uppercase">Sodium & Processing Preservatives</span>
                    <h4 className={`text-xs font-black uppercase mt-1 ${textPrimary}`}>Processed Meats, Hot Dogs, Pepperoni</h4>
                    <p className={`text-[11px] mt-1 leading-relaxed font-sans ${textSecondary}`}>
                      <strong>Why:</strong> Promotes subcutaneous fluid retention, obscuring abdominal vascularity and peaking blood pressure baselines.
                    </p>
                  </div>

                </div>
              </div>

            </div>
          </div>
        )}

        {/* TAB 5: PROGRESS ANALYTICS & CHARTS */}
        {activeTab === "analytics" && (
          <div className="space-y-8">
            <div className={`border rounded-3xl p-6 sm:p-8 ${cardBg}`}>
              <span className="text-[9px] font-mono text-[#E53935] uppercase block tracking-widest mb-1">TRAJECTORY METRICS</span>
              <h2 className={`text-2xl font-black uppercase font-display ${textPrimary}`}>Performance Analytics</h2>
              <p className={`text-xs mt-2 max-w-xl ${textSecondary}`}>
                Plot weight curves and waist girth shrinkage. Track transformation consistency to defend your streak records.
              </p>

              <div className={`grid sm:grid-cols-2 gap-4 mt-6 pt-6 border-t ${borderCol}`}>
                <div className={`p-4 rounded-2xl border flex items-center gap-4 ${secondaryCardBg}`}>
                  <div className="flex-1">
                    <label className={`text-[9px] font-mono uppercase block ${textSecondary}`}>Log Weight (kg)</label>
                    <input 
                      type="number" 
                      placeholder="e.g. 78.5" 
                      value={logWeightVal}
                      onChange={(e) => setLogWeightVal(e.target.value)}
                      className="text-sm font-black w-full min-h-[44px] py-2 px-3 border rounded-xl mt-1.5 focus:border-[#E53935] focus:outline-none bg-white dark:bg-[#0B0B0F] text-[#171717] dark:text-white border-[#D4D4D4] dark:border-neutral-800"
                    />
                  </div>
                  <button 
                    onClick={handleLogWeight}
                    className="min-h-[44px] px-4 bg-[#E53935] hover:bg-[#C62828] text-xs font-black uppercase text-white rounded-xl transition self-end cursor-pointer"
                  >
                    Log Weight
                  </button>
                </div>

                <div className={`p-4 rounded-2xl border flex items-center gap-4 ${secondaryCardBg}`}>
                  <div className="flex-1">
                    <label className={`text-[9px] font-mono uppercase block ${textSecondary}`}>Log Waist Girth (cm)</label>
                    <input 
                      type="number" 
                      placeholder="e.g. 84.0" 
                      value={logWaistVal}
                      onChange={(e) => setLogWaistVal(e.target.value)}
                      className="text-sm font-black w-full min-h-[44px] py-2 px-3 border rounded-xl mt-1.5 focus:border-[#E53935] focus:outline-none bg-white dark:bg-[#0B0B0F] text-[#171717] dark:text-white border-[#D4D4D4] dark:border-neutral-800"
                    />
                  </div>
                  <button 
                    onClick={handleLogWaist}
                    className="min-h-[44px] px-4 bg-[#E53935] hover:bg-[#C62828] text-xs font-black uppercase text-white rounded-xl transition self-end cursor-pointer"
                  >
                    Log Waist
                  </button>
                </div>
              </div>
            </div>

            {/* Recharts Trajectory plots */}
            <div className="grid lg:grid-cols-2 gap-8">
              
              {/* Weight Plot */}
              <div className={`border rounded-3xl p-6 ${cardBg}`}>
                <h3 className={`text-sm font-black uppercase font-display border-b pb-4 mb-4 ${borderCol} ${textPrimary}`}>
                  Weight Trajectory Index (KG)
                </h3>
                
                <div className="h-64 w-full">
                  {progress.weightHistory.length < 2 ? (
                    <div className={`h-full flex items-center justify-center text-xs italic ${textSecondary}`}>
                      Insufficient data to draw line curves. Log another weight entry!
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <ReLineChart data={progress.weightHistory}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#525252" opacity={0.25} />
                        <XAxis dataKey="date" stroke="#737373" fontSize={10} />
                        <YAxis stroke="#737373" fontSize={10} domain={["auto", "auto"]} />
                        <Tooltip contentStyle={{ backgroundColor: isDark ? "#121216" : "#FFFFFF", border: isDark ? "1px solid #262626" : "1px solid #E5E5E5", color: isDark ? "#ffffff" : "#171717" }} />
                        <Line type="monotone" dataKey="value" stroke="#E53935" strokeWidth={3} dot={{ fill: "#E53935" }} />
                      </ReLineChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>

              {/* Waist Plot */}
              <div className={`border rounded-3xl p-6 ${cardBg}`}>
                <h3 className={`text-sm font-black uppercase font-display border-b pb-4 mb-4 ${borderCol} ${textPrimary}`}>
                  Waist Measurement Shrinkage (CM)
                </h3>
                
                <div className="h-64 w-full">
                  {progress.waistHistory.length < 2 ? (
                    <div className={`h-full flex items-center justify-center text-xs italic ${textSecondary}`}>
                      Insufficient data to draw curves. Log waist measurements over time!
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <ReLineChart data={progress.waistHistory}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#525252" opacity={0.25} />
                        <XAxis dataKey="date" stroke="#737373" fontSize={10} />
                        <YAxis stroke="#737373" fontSize={10} domain={["auto", "auto"]} />
                        <Tooltip contentStyle={{ backgroundColor: isDark ? "#121216" : "#FFFFFF", border: isDark ? "1px solid #262626" : "1px solid #E5E5E5", color: isDark ? "#ffffff" : "#171717" }} />
                        <Line type="monotone" dataKey="value" stroke="#D4AF37" strokeWidth={3} dot={{ fill: "#D4AF37" }} />
                      </ReLineChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>

            </div>

            {/* Photo Diary Gallery */}
            <div className={`border rounded-3xl p-6 ${cardBg}`}>
              <div className={`flex justify-between items-center border-b pb-4 mb-6 ${borderCol}`}>
                <div>
                  <span className={`text-[9px] font-mono uppercase ${textSecondary}`}>VISUAL TRANSFORMATIONS</span>
                  <h3 className={`text-sm font-black uppercase font-display mt-1 ${textPrimary}`}>
                    Progress Photos Diary
                  </h3>
                </div>
                
                <button
                  onClick={() => setShowPhotoModal(true)}
                  className="min-h-[44px] px-4 py-2 bg-[#E53935] hover:bg-[#C62828] text-xs font-black uppercase rounded-xl transition flex items-center gap-1.5 cursor-pointer text-white"
                >
                  <Plus className="w-4 h-4" /> Add Photo
                </button>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {progress.progressPhotos.length === 0 ? (
                  <div className={`sm:col-span-2 lg:col-span-4 text-center py-12 text-xs italic ${textSecondary}`}>
                    No progress photos saved yet. Upload a baseline photo to start tracking!
                  </div>
                ) : (
                  progress.progressPhotos.map((photo, idx) => (
                    <div key={idx} className={`border rounded-2xl overflow-hidden group ${secondaryCardBg} ${borderCol}`}>
                      <div className="h-48 w-full bg-[var(--surface)] dark:bg-[#121216] overflow-hidden relative">
                        {photo.url && photo.url.trim() !== "" ? (
                          <img 
                            src={photo.url} 
                            alt={photo.note} 
                            className="w-full h-full object-cover transition duration-300 group-hover:scale-110"
                            referrerPolicy="no-referrer"
                          />
                        ) : null}
                        <div className="absolute top-2 left-2 bg-black/85 backdrop-blur-xs px-2 py-0.5 rounded text-[9px] font-mono font-bold text-[#E53935]">
                          {photo.date}
                        </div>
                      </div>
                      <div className="p-3">
                        <p className={`text-[11px] font-bold uppercase truncate ${textPrimary}`}>{photo.note}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Photo Upload Dialog Modal */}
            {showPhotoModal && (
              <div className="fixed inset-0 bg-black/70 z-[120] flex items-center justify-center p-4 backdrop-blur-xs">
                <div className={`border rounded-3xl p-6 max-w-md w-full space-y-4 shadow-xl ${cardBg} ${borderCol}`}>
                  <div className={`flex justify-between items-center border-b pb-3 ${borderCol}`}>
                    <h4 className={`text-sm font-black uppercase font-display ${textPrimary}`}>Log Progress Photo</h4>
                    <button 
                      onClick={() => setShowPhotoModal(false)} 
                      className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:text-red-500 font-black text-xs cursor-pointer ${textSecondary}`}
                    >
                      ✕
                    </button>
                  </div>
                  
                  <form onSubmit={handleLogPhoto} className="space-y-4">
                    <button
                      type="button"
                      onClick={() => setShowProgressCameraModal(true)}
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-[#8A6D12] dark:text-[#F4D06F] text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <Camera className="w-4 h-4 text-[#D4AF37]" />
                      <span>Use Camera / Upload Compressed Photo</span>
                    </button>

                    <div>
                      <label className={`text-[9px] uppercase font-mono ${textSecondary}`}>Photo Preview / URL</label>
                      {logPhotoUrl && (
                        <div className="mt-1.5 mb-2 rounded-xl overflow-hidden border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-black h-36 flex items-center justify-center">
                          <img src={logPhotoUrl} alt="Captured progress preview" className="w-full h-full object-contain" />
                        </div>
                      )}
                      <input 
                        type="text" 
                        required
                        placeholder="Capture photo above or paste image URL" 
                        value={logPhotoUrl}
                        onChange={(e) => setLogPhotoUrl(e.target.value)}
                        className="border rounded-xl text-xs p-3 w-full mt-1.5 focus:border-[#E53935] focus:outline-none bg-white dark:bg-[#0B0B0F] text-[#171717] dark:text-white border-[#D4D4D4] dark:border-neutral-800"
                      />
                    </div>

                    <div>
                      <label className={`text-[9px] uppercase font-mono ${textSecondary}`}>Caption / Short Note</label>
                      <input 
                        type="text" 
                        placeholder="e.g. Day 28 update - feeling tight" 
                        value={logPhotoNote}
                        onChange={(e) => setLogPhotoNote(e.target.value)}
                        className="border rounded-xl text-xs p-3 w-full mt-1.5 focus:border-[#E53935] focus:outline-none bg-white dark:bg-[#0B0B0F] text-[#171717] dark:text-white border-[#D4D4D4] dark:border-neutral-800"
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full min-h-[44px] py-3 bg-[#E53935] hover:bg-[#C62828] text-xs font-black uppercase tracking-wider text-white rounded-xl transition cursor-pointer"
                    >
                      Save Photo Entry
                    </button>
                  </form>
                </div>
              </div>
            )}

            <CameraCaptureModal
              isOpen={showProgressCameraModal}
              title="Capture Progress Photo"
              defaultFacingMode="environment"
              onClose={() => setShowProgressCameraModal(false)}
              onCapture={async (result) => {
                const permanentUrl = await uploadMediaToCloud(
                  result.file,
                  `belly_progress_${user?.uid || "guest"}_${Date.now()}`,
                  "image"
                ).catch(() => "");
                setLogPhotoUrl(permanentUrl || result.dataUrl);
              }}
            />

          </div>
        )}

        {/* TAB 6: NOTIFICATIONS & REMINDERS DESK */}
        {activeTab === "coaching" && (
          <div className={`border rounded-3xl p-6 sm:p-8 space-y-6 ${cardBg}`}>
            <div>
              <span className="text-[9px] font-mono text-[#E53935] uppercase block tracking-widest mb-1">COMPLIANCE & TIMINGS</span>
              <h2 className={`text-2xl font-black uppercase font-display ${textPrimary}`}>Reminders Desk</h2>
              <p className={`text-xs mt-2 max-w-xl ${textSecondary}`}>
                Configure your transformation coach alerts. Standard reminders trigger local system scheduling logs to keep your daily calorie deficit on absolute track.
              </p>
            </div>

            <div className={`grid md:grid-cols-2 gap-8 border-t pt-6 ${borderCol}`}>
              
              {/* Reminder checkboxes */}
              <div className="space-y-4">
                <h3 className={`text-sm font-black uppercase font-display ${textPrimary}`}>
                  Active Alerts Configuration
                </h3>
                
                <div className="space-y-2">
                  {[
                    { id: "workout", label: "Workout reminder", desc: "Alert me to log my active core and metabolic session" },
                    { id: "water", label: "Water intake reminder", desc: "Hourly notification to consume optimal water volumes" },
                    { id: "running", label: "Running day alarm", desc: "Remind me to finish my progressive 3-5 km run" },
                    { id: "meal", label: "Clean meal prep reminder", desc: "Keep me focused on high protein whole foods" },
                    { id: "walk", label: "Post-meal walks alarm", desc: "Trigger 10-minute walk alerts after principal meals" },
                    { id: "lemonCucumber", label: "Lemon cucumber drink checklist", desc: "Notify me on scheduled fresh infusion days" }
                  ].map((rem) => {
                    const active = (progress.reminders as any)[rem.id];
                    return (
                      <div 
                        key={rem.id}
                        onClick={() => toggleReminder(rem.id as any)}
                        className={`p-4 min-h-[52px] rounded-2xl border transition flex items-center justify-between gap-3 cursor-pointer select-none ${
                          active 
                            ? "bg-white dark:bg-[#18181D] border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-white shadow-xs"
                            : "bg-[#F7F7F7] dark:bg-[#0B0B0F] border-[#E5E5E5] dark:border-neutral-800 text-[#555555] dark:text-neutral-400"
                        }`}
                      >
                        <div>
                          <h4 className="text-xs font-black uppercase leading-tight">{rem.label}</h4>
                          <p className={`text-[10px] mt-1 leading-snug ${textSecondary}`}>{rem.desc}</p>
                        </div>
                        
                        <div className={`w-5 h-5 shrink-0 rounded border flex items-center justify-center ${active ? "border-[#E53935] bg-[#E53935] text-white" : "border-[#D4D4D4] dark:border-neutral-700"}`}>
                          {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Simulated system log box */}
              <div className={`rounded-2xl border p-6 space-y-4 ${secondaryCardBg} ${borderCol}`}>
                <h3 className={`text-xs font-mono font-black uppercase tracking-widest border-b pb-2 flex items-center gap-2 ${borderCol} ${textPrimary}`}>
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>SYSTEM NOTIFICATION DAEMON</span>
                </h3>
                
                <p className={`text-xs leading-relaxed font-sans ${textSecondary}`}>
                  Whenever an active reminder is configured, our background schedule daemon logs the timing triggers locally. 
                  Below are the active event timing cues queued for today:
                </p>

                <div className={`p-4 rounded-xl border space-y-2 text-[10px] font-mono bg-white dark:bg-[#0B0B0F] border-[#E5E5E5] dark:border-neutral-800 ${textSecondary}`}>
                  <p className="text-[#E53935] font-bold">DAY {(progress.currentWeek - 1) * 7 + progress.currentDay} REMINDER THREADS ACTIVE:</p>
                  {progress.reminders.workout && <p>• [07:30] WORKOUT_ALARM: Ignite Day {(progress.currentWeek - 1) * 7 + progress.currentDay} Full Body Burn</p>}
                  {progress.reminders.water && <p>• [09:00 - 19:00] HYDRO_DAEMON: Consume 250ml fluid increment (Male: 4L, Female: 3L)</p>}
                  {progress.reminders.running && isRunScheduled && <p>• [17:00] CARDIO_TRACKER: 3-5 KM Run assignment scheduled</p>}
                  {progress.reminders.walk && <p>• [13:30, 20:00] THERMAL_WALK: 15-minute post-meal calorie dispersion alerts ready</p>}
                  {progress.reminders.lemonCucumber && isLemonScheduled && <p>• [08:00] INFUSION_ALERT: Prepare Lemon & Cucumber Water Routine (2 Liters)</p>}
                </div>

                <div className="text-[10px] leading-relaxed p-3 rounded-xl border bg-[#E53935]/5 border-[#E53935]/20 text-[#333333] dark:text-neutral-300">
                  👑 <strong>Premium Notice:</strong> Browser notification permissions must be granted to trigger persistent push popups. Otherwise, timings remain listed dynamically in your Coach Briefing logs on this page.
                </div>
              </div>

              {/* Automated Firebase Extension for Mail Integration */}
              <div className={`md:col-span-2 rounded-2xl border p-6 space-y-4 ${secondaryCardBg} ${borderCol}`}>
                <div className="flex items-center gap-3">
                  <Bell className="w-5 h-5 text-[#D32F2F] animate-pulse" />
                  <div>
                    <h3 className={`text-sm font-black uppercase font-display ${textPrimary}`}>
                      Automated Email Coaching Dispatcher
                    </h3>
                    <p className="text-[10px] font-mono text-slate-500 uppercase">
                      INTEGRATED VIA FIREBASE EXTENSION FOR MAIL
                    </p>
                  </div>
                </div>

                <p className={`text-xs leading-relaxed ${textSecondary}`}>
                  AlexFitnessHub integrates directly with <strong>Firebase Mail Extension Queue</strong>. In addition to fully automated emails sent on registration and daily reports, you can manually trigger a high-fidelity sports-science <strong>Belly Fat Shred program reminder email</strong> tailored to your current progress stage (<strong>Day {(progress.currentWeek - 1) * 7 + progress.currentDay} of 140</strong>) directly to your inbox.
                </p>

                {emailSuccess && (
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 p-3 rounded-xl">
                    {emailSuccess}
                  </div>
                )}

                {emailError && (
                  <div className="text-[11px] text-rose-700 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 p-3 rounded-xl">
                    {emailError}
                  </div>
                )}

                <button
                  onClick={handleSendBellyFatShredReminder}
                  disabled={emailSending}
                  className="min-h-[44px] px-6 py-3 bg-[#D32F2F] hover:bg-[#B71C1C] disabled:bg-neutral-300 dark:disabled:bg-slate-800 disabled:text-neutral-500 text-xs font-black uppercase tracking-wider text-white rounded-xl transition flex items-center justify-center gap-2 cursor-pointer w-full sm:w-auto"
                >
                  {emailSending ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Dispatching Email Reminder...</span>
                    </>
                  ) : (
                    <>
                      <span>Send Day {(progress.currentWeek - 1) * 7 + progress.currentDay} Program Email Reminder Now</span>
                    </>
                  )}
                </button>
              </div>

            </div>
          </div>
        )}

      </div>

      {/* Celebratory Completion Modal */}
      {celebrationModalData && (
        <WorkoutCelebrationModal
          isOpen={celebrationModalData.isOpen}
          onClose={() => setCelebrationModalData(null)}
          programId="belly_fat_shred"
          programName="5-Month Belly Fat Shred Program"
          completedDay={celebrationModalData.completedDay}
          totalDays={celebrationModalData.totalDays}
          streakCount={celebrationModalData.streakCount}
          caloriesBurned={celebrationModalData.caloriesBurned}
          exercisesCompletedCount={celebrationModalData.exercisesCount}
          onContinue={() => {
            setCelebrationModalData(null);
            setActiveTab("dashboard");
          }}
        />
      )}
    </div>
  );
}
