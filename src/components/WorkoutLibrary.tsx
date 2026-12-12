import React, { useState, useMemo, useEffect, useRef, useDeferredValue } from "react";
import { useApp, isEmailAdmin } from "../context/AppContext";
import { Exercise, PROGRAMS, Program, EXERCISES, getExerciseGifUrl } from "../data/exercises";
import { getWorkoutForProgramAndDay, normalizeProgramId, resolveProgramDayOverride } from "../data/challengeEngineDatabase";
import { resolveAthleteTier } from "../utils/athleteContext";
import { subscribeScheduleOverrides, getScheduleOverrides } from "../utils/scheduleOverridesStore";
import { WORKOUTS_DATABASE, WORKOUT_CATEGORIES_INFO, Workout, WorkoutExercise, getWorkoutMappedCategory, calculateWorkoutDuration, calculateProgramWorkoutDuration } from "../data/workoutsData";
import YouTubePlayer from "./video/YouTubePlayer";
import { useCentralizedExercises } from "../hooks/useCentralizedExercises";
import { UnifiedExerciseMedia } from "./UnifiedExerciseMedia";
import { findMatchingExercise } from "../utils/exerciseMatching";
import { 
  Search, SlidersHorizontal, Lock, CheckCircle, PlusCircle, Sparkles, X, 
  ChevronRight, HelpCircle, AlertTriangle, Play, Shield, Calendar, Apple, Dumbbell, ArrowRight, Clipboard,
  Compass, CheckCircle2, UploadCloud, FileVideo, FileImage, Trash2, ArrowLeft, RotateCcw, Award, Activity,
  Heart, Bookmark, Crown, Flame, Home, Layers, Clock
} from "lucide-react";
import { isHomeEligibleExercise } from "../utils/dynamicWorkoutEngine";
import { isExplicitlyMarkedWomenWorkout } from "../data/womenConfidenceProgramData";
import WorkoutVisual from "./WorkoutVisual";
import MuscleAnatomyVisual from "./MuscleAnatomyVisual";
import PageHero from "./PageHero";
import WorkoutPlayer from "./WorkoutPlayer";
import WorkoutCelebrationModal from "./WorkoutCelebrationModal";
import { OptimizedImage } from "./OptimizedImage";
import { uploadMediaToCloud, saveExerciseMediaToDatabase } from "../utils/mediaStorageService";
import { resolveAdminMediaUrl } from "../lib/mediaStorage";
import { useWorkoutTimer } from "../context/WorkoutTimerContext";
import { SequentialWorkoutPlayer } from "./SequentialWorkoutPlayer";
import { SequentialWorkoutExercise } from "../utils/sequentialWorkoutPlayer";
import {
  PUBLIC_INSTRUCTIONS_HEADING,
  resolveExerciseFormInstructions,
  sanitizeFormInstructions
} from "../utils/formInstructions";
import { GymPageBackdrop } from "./GymBackgroundStage";

// O(min(n,m))-space Levenshtein helper with O(1) length-diff fast reject for <= 1 typo matching
function isWithinOneEdit(s1: string, s2: string): boolean {
  const len1 = s1.length;
  const len2 = s2.length;
  if (Math.abs(len1 - len2) > 1) return false;
  if (s1 === s2) return true;

  let prevRow = new Array<number>(len1 + 1);
  let currRow = new Array<number>(len1 + 1);
  for (let i = 0; i <= len1; i++) prevRow[i] = i;

  for (let j = 1; j <= len2; j++) {
    currRow[0] = j;
    let rowMin = currRow[0];
    const ch2 = s2.charCodeAt(j - 1);
    for (let i = 1; i <= len1; i++) {
      const cost = s1.charCodeAt(i - 1) === ch2 ? 0 : 1;
      const val = Math.min(currRow[i - 1] + 1, prevRow[i] + 1, prevRow[i - 1] + cost);
      currRow[i] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > 1) return false;
    const tmp = prevRow;
    prevRow = currRow;
    currRow = tmp;
  }
  return prevRow[len1] <= 1;
}

const BODY_PARTS_DETAILS = [
  { name: "Chest", desc: "Build thick pectoralis major/minor fibers and front deltoid symmetry", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcT7G_JEDmUiLxTLVwV35owlnJssH_3TLx1qdCmEWF9WOZ4WfE9mFQL1ZpQ&s=10" },
  { name: "Back", desc: "Sculpt deep latissimus dorsi, rhomboids, and lower columns", img: "https://learn.athleanx.com/wp-content/uploads/2021/10/BACK-MAIN-IMAGE.png" },
  { name: "Shoulders", desc: "Construct capped lateral delts, anterior, and rear caps", img: "https://cdn.shopify.com/s/files/1/1633/7705/files/deltoid_heads_c9662be9-1fe0-43c3-9309-bcfcb236a967.jpg?v=1715956430" },
  { name: "Biceps", desc: "Build peak biceps brachii and brachialis thickness", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ0m2peHBvaIklaPS4z0R22PbhqMmrnv49_ZSXOaZFbfzH0VKoj3-57B-o&s=10" },
  { name: "Triceps", desc: "Sculpt the horseshoe lateral, long, and medial heads", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQjnZVXqfoo_g--fjR6jinY5_bA1feE8MeVV3vPJB4MZc6S4hkkZ-lp5x0&s=10" },
  { name: "Forearms", desc: "Improve brachioradialis thickness and grip leverage", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRXHGoIq_1LglFRcMfrPWpO6KKhY_FpLkJKa0ScHvXs7vNYdXe8ArsYK5s&s=10" },
  { name: "Abs", desc: "Carve high-definition rectus abdominis pillars", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQNcTgUt_dx2r1LAzzhRHxlsuoUuOCA9vw0LO49qIs6BZsQgVS0mzDs21an&s=10" },
  { name: "Obliques", desc: "Build strong rotators and transverse ab margins", img: "https://i.ytimg.com/vi/hv5GjEEgzX8/hq720.jpg?sqp=-oaymwEhCK4FEIIDSFryq4qpAxMIARUAAAAAGAElAADIQj0AgKJD&rs=AOn4CLAE-ujsY12Gdg7oEHP5Nf-sha1YXw" },
  { name: "Lower Back", desc: "Strengthen erector spinae and hip extension base", img: "https://learn.athleanx.com/wp-content/uploads/2020/09/AX_STRONG-LOW-BACK-1.jpg" },
  { name: "Glutes", desc: "Maximize gluteus maximus, medius and power torque", img: "https://i.pinimg.com/236x/d0/39/8d/d0398d92f60f14a045675fbc5f2c16ac.jpg" },
  { name: "Quadriceps", desc: "Build powerful tear-drop quads and rectus femoris", img: "https://i.ytimg.com/vi/IcEuzl1G_h8/maxresdefault.jpg" },
  { name: "Hamstrings", desc: "Strengthen biceps femoris and leg flexion pull", img: "https://learn.athleanx.com/wp-content/uploads/2023/01/HAMSTRING-MAIN-IMAGE.jpg" },
  { name: "Calves", desc: "Construct dense gastrocnemius and soleus fibers", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSNWPAzfvb7eI54eqoicfMkOe6l1wDXWn0B_6E0xikCLjIvE5glG1bNzhU&s=10" },
  { name: "Hip Flexors", desc: "Release psoas restriction and enhance knee drives", img: "https://i.ytimg.com/vi/QBynP_VjzPM/maxresdefault.jpg" },
  { name: "Neck", desc: "Reinforce cervical spine stabilizers and posture", img: "https://i.ytimg.com/vi/prjxXR87Kaw/hq720.jpg?sqp=-oaymwEhCK4FEIIDSFryq4qpAxMIARUAAAAAGAElAADIQj0AgKJD&rs=AOn4CLACDTjoB2pFe3Qa90MXdkikCI_6eA" },
  { name: "Full Body", desc: "Coordinate multiple kinetic columns for raw power", img: "https://learn.athleanx.com/wp-content/uploads/2022/12/FULL-BODY-WORKOUTS.jpg" }
];

const CARDIO_DETAILS = [
  { name: "Running", desc: "Develop steady aerobic thresholds and fat oxidation", img: "https://hips.hearstapps.com/hmg-prod/images/running-track-1667904802.jpg?crop=0.668xw:1.00xh;0.0714xw,0&resize=640:*" },
  { name: "Walking", desc: "Low-impact metabolic triggers and active recovery", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSSgNmKiRm8Owf0UAcI_Sel_gU0wEMFbvTUtra4VFdQKIXTK1YCbIhJfmme&s=10" },
  { name: "Jump Rope", desc: "Improve metabolic rate, foot coordination, and calf elasticity", img: "https://i.ytimg.com/vi/tNaoARG9E8w/maxresdefault.jpg" },
  { name: "HIIT", desc: "Trigger high metabolic afterburn through anaerobic bursts", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQ0zUD-tf3S36BlF7nFuYHCgclj4PQ-wpdig15HDTW_XV9EttoCvPUM4E0&s=10" },
  { name: "Cycling", desc: "Build quadricep endurance and clean cardiovascular pacing", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcR6Q-BNwu84Q-rX3x0RwkNV_RWz6TLRjNoMCmjAlKXWAHPJBhK9JqmKdnc&s=10" },
  { name: "Swimming", desc: "Full-body resistance and total low-impact conditioning", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcSvDM2k6ntlTRxWSfwZCuEao7zQKDjpbHHBJwehL30SlSpB1sOv-UCyCuY&s=10" },
  { name: "Rowing", desc: "Coordinate upper-body pull with lower-body drive", img: "https://media.post.rvohealth.io/wp-content/uploads/2020/06/rowing-exercising-gym-732x549-thumbnail.jpg" },
  { name: "Burpees", desc: "Maximum oxygen consumption and bodyweight power", img: "https://hips.hearstapps.com/hmg-prod/images/1b1e69f0-f99d-4000-be97-233661e7d98e.jpg?crop=0.527xw:0.935xh;0.467xw,0.0652xh&resize=640:*" },
  { name: "Stair Climber", desc: "Build powerful glute pumps and intensive vertical calorie burn", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQKk35TCWepN9a9u1IPZbupLnwig0dzmNXQqt9eY70JRyAn_gJSBneGWx8&s=10" }
];

const MOBILITY_DETAILS = [
  { name: "Stretching", desc: "Relieve muscular tension and increase range of motion", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTbGXYw4fSktg7EfylLVXilWmoS15o0_uz9BU011Q-6ajqoZOt5_-VL2Dpv&s=10" },
  { name: "Warm Up", desc: "Lubricate joint capsules and raise muscle core temp", img: "https://fitnessprogramer.com/wp-content/uploads/2023/02/warm-up-exercises.png" },
  { name: "Cool Down", desc: "Lower heart rate and initiate myofascial relaxation", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRqkAF_2Yal3S0kMJRowXz5ynT2In65l0w29YgORF8ZJT2bZcbGZSl23nw&s=10" },
  { name: "Yoga", desc: "Unify isometric breathing, balance, and spine flexibility", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTj1cth4Ohu4NFBekKyZNvagyEGLkOwiEfgBinyDRC1WZUag2fx-ZUhlW4&s=10" },
  { name: "Pilates", desc: "Reinforce pelvic floor stability and deep spinal alignment", img: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQmRsj7lk7aKAfaWaEuJwrjcNYdkX8JVN14NYlY0lZOCZrGLkjTfD6wrd65&s=10" },
  { name: "Recovery", desc: "Regenerate soft tissue cells and reduce DOMS", img: "https://www.alcoholhelp.com/app/uploads/2017/11/Recovery-is-a-lifelong-process-featured.jpeg" }
];

const getQueryTargetGroup = (q: string): string | null => {
  const normalized = q.trim().toLowerCase();
  if (normalized === "chest" || normalized === "chests") return "chest";
  if (normalized === "back" || normalized === "backs") return "back";
  if (normalized === "shoulder" || normalized === "shoulders") return "shoulders";
  if (normalized === "bicep" || normalized === "biceps") return "biceps";
  if (normalized === "tricep" || normalized === "triceps") return "triceps";
  if (normalized === "leg" || normalized === "legs") return "legs";
  if (normalized === "glute" || normalized === "glutes") return "glutes";
  if (normalized === "core" || normalized === "abs" || normalized === "ab") return "core";
  if (normalized === "forearm" || normalized === "forearms") return "forearms";
  if (normalized === "calf" || normalized === "calves") return "calves";
  if (normalized === "cardio") return "cardio";
  if (normalized === "home workout" || normalized === "home workouts" || normalized === "home") return "home workouts";
  if (normalized === "military calisthenics" || normalized === "military" || normalized === "calisthenics") return "military calisthenics";
  return null;
};

const getExerciseSystemGroup = (ex: Exercise): string => {
  const cat = ex.category.toLowerCase();
  if (cat.includes("cardio")) return "cardio";
  if (cat.includes("home")) return "home workouts";
  if (cat.includes("military") || cat.includes("calisthenics")) return "military calisthenics";
  
  const bodyPart = (ex.bodyPart || "").toLowerCase();
  const primaryMuscle = (ex.musclesWorked?.[0] || "").toLowerCase();
  const name = ex.name.toLowerCase();

  // Forearms
  if (bodyPart === "forearms" || primaryMuscle.includes("forearm") || primaryMuscle.includes("brachioradialis") || primaryMuscle.includes("grip") || primaryMuscle.includes("wrist") || name.includes("wrist") || name.includes("forearm") || name.includes("zottman")) {
    return "forearms";
  }
  // Biceps
  if (bodyPart === "biceps" || primaryMuscle.includes("biceps") || primaryMuscle.includes("bicep") || name.includes("bicep") || name.includes("preacher curl") || name.includes("concentration curl") || name.includes("spider curl") || name.includes("preacher")) {
    return "biceps";
  }
  // Triceps
  if (bodyPart === "triceps" || primaryMuscle.includes("triceps") || primaryMuscle.includes("tricep") || name.includes("tricep") || name.includes("kickback") || name.includes("pushdown") || name.includes("skull crusher") || name.includes("french press") || name.includes("close grip bench press") || name.includes("close-grip") || (name.includes("dip") && (name.includes("tricep") || name.includes("bench")))) {
    return "triceps";
  }
  // Chest
  if (bodyPart.includes("chest") || primaryMuscle.includes("chest") || primaryMuscle.includes("pec") || primaryMuscle.includes("pectoral") || name.includes("bench press") || name.includes("chest press") || name.includes("dumbbell fly") || name.includes("pec deck") || name.includes("crossover") || name.includes("pushup") || name.includes("push up") || name.includes("chest dip") || name.includes("pullover")) {
    return "chest";
  }
  // Back
  if (bodyPart.includes("back") || bodyPart === "lats" || bodyPart === "traps" || primaryMuscle.includes("lat") || primaryMuscle.includes("trap") || primaryMuscle.includes("back") || primaryMuscle.includes("rhomboid") || primaryMuscle.includes("erector") || name.includes("row") || name.includes("pullup") || name.includes("pull-up") || name.includes("pulldown") || name.includes("shrug") || name.includes("deadlift") || name.includes("hyperextension") || name.includes("face pull")) {
    if (name.includes("romanian deadlift") || name.includes("rdl") || name.includes("sumo deadlift")) {
      // legs/glutes
    } else {
      return "back";
    }
  }
  // Shoulders
  if (bodyPart === "shoulders" || primaryMuscle.includes("shoulder") || primaryMuscle.includes("delt") || primaryMuscle.includes("deltoid") || name.includes("overhead press") || name.includes("military press") || name.includes("lateral raise") || name.includes("front raise") || name.includes("rear delt") || name.includes("arnold press") || name.includes("upright row") || name.includes("shoulder press")) {
    return "shoulders";
  }
  // Glutes
  if (bodyPart === "glutes" || primaryMuscle.includes("glute") || primaryMuscle.includes("hip thrust") || primaryMuscle.includes("butt") || name.includes("hip thrust") || name.includes("glute bridge") || name.includes("frog pump") || name.includes("clamshell") || name.includes("donkey kick")) {
    return "glutes";
  }
  // Calves
  if (bodyPart === "calves" || primaryMuscle.includes("calf") || primaryMuscle.includes("calves") || primaryMuscle.includes("soleus") || primaryMuscle.includes("gastrocnemius") || primaryMuscle.includes("tibialis") || name.includes("calf raise") || name.includes("tibialis")) {
    return "calves";
  }
  // Legs
  if (bodyPart === "legs" || bodyPart === "quadriceps" || bodyPart === "hamstrings" || primaryMuscle.includes("quad") || primaryMuscle.includes("hamstring") || primaryMuscle.includes("leg") || primaryMuscle.includes("biceps femoris") || primaryMuscle.includes("rectus femoris") || primaryMuscle.includes("vastus") || name.includes("squat") || name.includes("lunge") || name.includes("leg press") || name.includes("split squat") || name.includes("leg curl") || name.includes("leg extension") || name.includes("hamstring") || name.includes("step up")) {
    return "legs";
  }
  // Core / Abs / Obliques
  if (bodyPart === "core" || bodyPart === "abs" || bodyPart === "obliques" || primaryMuscle.includes("core") || primaryMuscle.includes("abs") || primaryMuscle.includes("ab") || primaryMuscle.includes("oblique") || primaryMuscle.includes("transverse abdominis") || primaryMuscle.includes("rectus abdominis") || name.includes("plank") || name.includes("crunch") || name.includes("twist") || name.includes("leg raise") || name.includes("sit up") || name.includes("sit-up") || name.includes("rollout") || name.includes("hollow body") || name.includes("woodchopper")) {
    return "core";
  }

  return "other";
};

function getOrCreateExercise(name: string, exercisesList: Exercise[]): Exercise {
  const matched = exercisesList.find(ex => ex.name.toLowerCase() === name.toLowerCase());
  if (matched) return matched;

  const nameLower = name.toLowerCase();
  let primary = "Full Body";
  if (nameLower.includes("chest") || nameLower.includes("bench") || nameLower.includes("fly") || nameLower.includes("press") || nameLower.includes("push up")) primary = "Chest";
  else if (nameLower.includes("back") || nameLower.includes("row") || nameLower.includes("pull") || nameLower.includes("deadlift") || nameLower.includes("hyperextension")) primary = "Back";
  else if (nameLower.includes("shoulder") || nameLower.includes("raise") || nameLower.includes("delt") || nameLower.includes("military")) primary = "Shoulders";
  else if (nameLower.includes("curl") || nameLower.includes("bicep")) primary = "Biceps";
  else if (nameLower.includes("pushdown") || nameLower.includes("extension") || nameLower.includes("kickback") || nameLower.includes("tricep")) primary = "Triceps";
  else if (nameLower.includes("squat") || nameLower.includes("lunge") || nameLower.includes("leg") || nameLower.includes("calf") || nameLower.includes("hamstring")) primary = "Legs";
  else if (nameLower.includes("butt") || nameLower.includes("glute") || nameLower.includes("hip thrust")) primary = "Glutes";
  else if (nameLower.includes("plank") || nameLower.includes("crunch") || nameLower.includes("twist") || nameLower.includes("ab") || nameLower.includes("sit-up")) primary = "Core";

  return {
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name,
    muscleGroups: [primary],
    difficulty: "Intermediate",
    instructions: [
      `Assume a balanced, athletic starting posture for ${name}.`,
      "Engage your deep abdominal wall and check your joint alignment.",
      "Execute the concentric movement under full control with standard breathing rhythm.",
      "Squeeze your muscles at the top contraction and return under eccentric control."
    ],
    equipment: nameLower.includes("dumbbell") ? ["Dumbbell"] : nameLower.includes("barbell") ? ["Barbell"] : nameLower.includes("cable") ? ["Cable Machine"] : ["Bodyweight"],
    category: "Gym Workouts",
    categories: ["Gym Workouts", "Home Workouts"],
    commonMistakes: [
      "Using excessive momentum instead of targeted muscle tension.",
      "Incomplete range of motion during the contraction phases.",
      "Failing to maintain a rigid core and safe spinal column."
    ],
    safetyTips: [
      "Warm up thoroughly with lower loads first.",
      "Always maintain strict biomechanical tension throughout the range."
    ],
    alternativeExercises: ["Push Ups", "Bodyweight Squats"],
    progressionVariations: ["Increase the load or duration", "Use advanced pauses"],
    isPremium: false,
    startingPosition: "Stand tall or align with the gear, core fully braced.",
    movementExecution: `Drive through the range using your active ${primary} muscles.`,
    finishingPosition: "Squeeze tight and lock-out with stable joints.",
    regressionVariations: ["Use light support or reduced range of motion"],
    musclesWorked: [primary],
    gifUrl: getExerciseGifUrl(name),
    imageUrl: getExerciseGifUrl(name),
    description: `A highly calibrated biomechanical movement focusing on targeting and isolating the ${primary} fibers to build absolute power.`,
    duration: "45s",
    tags: [primary, "Transformation"],
    breathingInstructions: "Inhale on the negative, exhale on positive contraction.",
    recommendedSetsReps: "3 sets x 12 reps",
    recommendedSets: "3",
    recommendedReps: "12",
    restTime: "45s",
    caloriesBurned: 110,
    benefits: [
      `Directly strengthens and hypertrophies your active ${primary} fibers.`,
      "Improves total joint stability, postural balance, and mechanical resilience.",
      "Accelerates fat burning rate and muscular density through direct tension."
    ],
    trainerTips: `Focus closely on active mind-muscle connection. Keep tension on the ${primary} rather than neighboring joints.`,
    safetyNotes: "Always warm up with light sets before attempting heavier work. Secure weights safely.",
    bodyPart: primary
  };
}

export function getExercisesForWorkoutCategory(categoryId: string, allExercises: Exercise[]): Exercise[] {
  const normCat = categoryId.toLowerCase();
  
  if (normCat === "90-day-immortal") {
    return allExercises.filter(e => {
      const mg = (e.muscleGroups || []).map(m => m.toLowerCase());
      const name = e.name.toLowerCase();
      const bodyPart = (e.bodyPart || "").toLowerCase();
      return mg.includes("chest") || mg.includes("back") || mg.includes("legs") || 
             mg.includes("shoulders") || mg.includes("biceps") || mg.includes("triceps") ||
             bodyPart.includes("chest") || bodyPart.includes("back") || bodyPart.includes("legs") ||
             name.includes("bench") || name.includes("squat") || name.includes("deadlift") ||
             name.includes("press") || name.includes("row") || name.includes("curl") || name.includes("pull");
    });
  }

  if (normCat === "belly-fat-shred") {
    return allExercises.filter(e => {
      const mg = (Array.isArray(e.muscleGroups) ? e.muscleGroups : []).map(m => String(m || "").toLowerCase());
      const cat = (e.category || "").toLowerCase();
      const name = (e.name || "").toLowerCase();
      return mg.includes("core") || mg.includes("abs") || mg.includes("obliques") || mg.includes("cardio") ||
             cat.includes("hiit") || cat.includes("fat") || cat.includes("core") ||
             name.includes("plank") || name.includes("treadmill") || name.includes("climber") ||
             name.includes("twist") || name.includes("crunch") || name.includes("vacuum") || name.includes("burn");
    });
  }

  if (normCat === "home-workout-180") {
    return allExercises.filter(e => {
      const eq = (Array.isArray(e.equipment) ? e.equipment : []).map(item => String(item || "").toLowerCase());
      const cat = (e.category || "").toLowerCase();
      const name = (e.name || "").toLowerCase();
      return eq.includes("bodyweight") || eq.includes("none") || cat.includes("bodyweight") || cat.includes("home") ||
             name.includes("push-up") || name.includes("squat") || name.includes("lunge") ||
             name.includes("plank") || name.includes("jack") || name.includes("stretch") || name.includes("dip");
    });
  }

  if (normCat === "womens-confidence-180") {
    return allExercises.filter(e => {
      const mg = (Array.isArray(e.muscleGroups) ? e.muscleGroups : []).map(m => String(m || "").toLowerCase());
      const name = (e.name || "").toLowerCase();
      const bodyPart = (e.bodyPart || "").toLowerCase();
      return mg.includes("glutes") || mg.includes("core") || mg.includes("posture") || bodyPart.includes("glutes") ||
             name.includes("thrust") || name.includes("bridge") || name.includes("lunge") ||
             name.includes("squat") || name.includes("kickback") || name.includes("vacuum") ||
             name.includes("pull-apart") || name.includes("band") || name.includes("sumo");
    });
  }

  // Standard Muscle & Training Categories
  return allExercises.filter(e => {
    const mg = (Array.isArray(e.muscleGroups) ? e.muscleGroups : []).map(m => String(m || "").toLowerCase());
    const cat = (e.category || "").toLowerCase();
    const bodyPart = (e.bodyPart || "").toLowerCase();
    const name = (e.name || "").toLowerCase();
    const eq = (Array.isArray(e.equipment) ? e.equipment : []).map(item => String(item || "").toLowerCase());

    if (normCat === "chest") {
      return mg.includes("chest") || bodyPart.includes("chest") || cat.includes("chest") || name.includes("press") || name.includes("fly") || name.includes("push-up");
    }
    if (normCat === "back") {
      return mg.includes("back") || mg.includes("lats") || mg.includes("traps") || bodyPart.includes("back") || cat.includes("back") || name.includes("row") || name.includes("pull");
    }
    if (normCat === "legs") {
      return mg.includes("legs") || mg.includes("quadriceps") || mg.includes("hamstrings") || mg.includes("calves") || bodyPart.includes("legs") || cat.includes("leg") || name.includes("squat") || name.includes("lunge") || name.includes("calf");
    }
    if (normCat === "shoulders") {
      return mg.includes("shoulders") || mg.includes("deltoids") || bodyPart.includes("shoulders") || cat.includes("shoulder") || name.includes("raise") || name.includes("overhead") || name.includes("press");
    }
    if (normCat === "arms") {
      return mg.includes("biceps") || mg.includes("triceps") || mg.includes("arms") || mg.includes("forearms") || bodyPart.includes("arms") || cat.includes("arm") || name.includes("curl") || name.includes("dip") || name.includes("pushdown") || name.includes("extension");
    }
    if (normCat === "core") {
      return mg.includes("core") || mg.includes("abs") || mg.includes("obliques") || bodyPart.includes("core") || cat.includes("core") || cat.includes("abs") || name.includes("plank") || name.includes("crunch") || name.includes("vacuum") || name.includes("hollow");
    }
    if (normCat === "glutes") {
      return mg.includes("glutes") || bodyPart.includes("glutes") || cat.includes("glute") || name.includes("thrust") || name.includes("bridge") || name.includes("kickback") || name.includes("abduction");
    }
    if (normCat === "bodyweight") {
      return eq.includes("bodyweight") || eq.includes("none") || cat.includes("bodyweight") || cat.includes("calisthenics") || name.includes("push-up") || name.includes("pull-up") || name.includes("dip");
    }
    if (normCat === "hiit") {
      return cat.includes("hiit") || mg.includes("hiit") || name.includes("burpee") || name.includes("climber") || name.includes("jack") || name.includes("jump");
    }
    if (normCat === "fat burning") {
      return cat.includes("fat") || cat.includes("hiit") || mg.includes("cardio") || name.includes("jump") || name.includes("sprint") || name.includes("treadmill") || name.includes("burpee");
    }
    if (normCat === "strength") {
      return cat.includes("strength") || eq.includes("barbell") || name.includes("deadlift") || name.includes("squat") || name.includes("bench");
    }
    if (normCat === "cardio") {
      return mg.includes("cardio") || cat.includes("cardio") || name.includes("walk") || name.includes("run") || name.includes("treadmill") || name.includes("rope") || name.includes("cycle");
    }

    return cat.includes(normCat) || mg.some(m => m.includes(normCat)) || name.includes(normCat);
  });
}

export default function WorkoutLibrary({ setView }: { setView?: (view: string) => void }) {
  const { exercises } = useCentralizedExercises();
  const { 
    user, 
    toggleSaveWorkout, 
    savedWorkouts, 
    logWorkoutCompletion, 
    uploadExerciseMedia,
    customPrograms,
    saveCustomProgram,
    updateCustomProgram,
    workoutFilters,
    setWorkoutFilters
  } = useApp();
  const workoutTimer = useWorkoutTimer();
  const isUserPremium = Boolean(user && (user.subscriptionStatus === "premium" || user.role === "admin"));
  const isAdmin = Boolean(user && (user.role === "admin" || (user.email && isEmailAdmin(user.email))));
  
  const {
    searchQuery,
    selectedCategory,
    selectedDifficulty,
    selectedMuscleGroup,
    selectedEquipment,
    selectedExerciseType,
    selectedTrainingGoal,
    activeBrowseTab,
    selectedEnvironment = "all"
  } = workoutFilters;
  const deferredSearchQuery = useDeferredValue(searchQuery);

  const setSelectedEnvironment = (val: "all" | "home" | "gym" | ((p: "all" | "home" | "gym") => "all" | "home" | "gym")) => {
    const nextVal = typeof val === "function" ? val(selectedEnvironment as any) : val;
    setWorkoutFilters({ selectedEnvironment: nextVal });
    setCurrentPage(1);
    setCategoryExercisePage(1);
  };

  const setSearchQuery = (val: string | ((p: string) => string)) => {
    const nextVal = typeof val === "function" ? val(searchQuery) : val;
    setWorkoutFilters({ searchQuery: nextVal });
    setCurrentPage(1);
  };

  const setSelectedCategory = (val: string | ((p: string) => string)) => {
    const nextVal = typeof val === "function" ? val(selectedCategory) : val;
    setWorkoutFilters({ selectedCategory: nextVal });
    setCurrentPage(1);
  };

  const setSelectedDifficulty = (val: string | ((p: string) => string)) => {
    const nextVal = typeof val === "function" ? val(selectedDifficulty) : val;
    setWorkoutFilters({ selectedDifficulty: nextVal });
    setCurrentPage(1);
  };

  const setSelectedMuscleGroup = (val: string | ((p: string) => string)) => {
    const nextVal = typeof val === "function" ? val(selectedMuscleGroup) : val;
    setWorkoutFilters({ selectedMuscleGroup: nextVal });
    setCurrentPage(1);
  };

  const setSelectedEquipment = (val: string | ((p: string) => string)) => {
    const nextVal = typeof val === "function" ? val(selectedEquipment) : val;
    setWorkoutFilters({ selectedEquipment: nextVal });
    setCurrentPage(1);
  };

  const setSelectedExerciseType = (val: string | ((p: string) => string)) => {
    const nextVal = typeof val === "function" ? val(selectedExerciseType) : val;
    setWorkoutFilters({ selectedExerciseType: nextVal });
    setCurrentPage(1);
  };

  const setSelectedTrainingGoal = (val: string | ((p: string) => string)) => {
    const nextVal = typeof val === "function" ? val(selectedTrainingGoal) : val;
    setWorkoutFilters({ selectedTrainingGoal: nextVal });
    setCurrentPage(1);
  };

  const [currentPage, setCurrentPage] = useState(1);
  const [categoryExercisePage, setCategoryExercisePage] = useState(1);
  const [categoryViewTab, setCategoryViewTab] = useState<"exercises" | "routines" | "all">("exercises");
  const [categoryExerciseSearch, setCategoryExerciseSearch] = useState("");
  const [categoryDifficultyFilter, setCategoryDifficultyFilter] = useState<string>("All");
  const [categorySectionFilter, setCategorySectionFilter] = useState<"all" | "programs" | "muscle" | "styles">("all");

  const [selectedWorkoutCategoryState, setSelectedWorkoutCategoryState] = useState<string | null>(null);
  const setSelectedWorkoutCategory = (cat: string | null) => {
    setSelectedWorkoutCategoryState(cat);
    setCurrentPage(1);
    setCategoryExercisePage(1);
    setCategoryExerciseSearch("");
    setCategoryDifficultyFilter("All");
    setCategoryViewTab("exercises");
  };
  const selectedWorkoutCategory = selectedWorkoutCategoryState;
  const [activeWorkout, setActiveWorkout] = useState<Workout | null>(null);
  const [activeExercise, setActiveExercise] = useState<Exercise | null>(null);

  const setActiveBrowseTab = (val: "bodyparts" | "cardio" | "mobility" | "programs" | "all" | ((p: typeof activeBrowseTab) => typeof activeBrowseTab)) => {
    const nextVal = typeof val === "function" ? val(activeBrowseTab) : val;
    setWorkoutFilters({ activeBrowseTab: nextVal, searchQuery: "" });
    setSelectedWorkoutCategory(null);
    setActiveWorkout(null);
    setActiveExercise(null);
    setCurrentPage(1);
  };
  const [activePlayerSession, setActivePlayerSession] = useState<{ exercises: Exercise[]; title: string } | null>(null);
  
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null);

  // Live Workout Session active stopwatch states
  const [isWorkoutSessionActive, setIsWorkoutSessionActive] = useState(false);
  const [sessionTime, setSessionTime] = useState(0);
  const [, setScheduleOverridesTick] = useState(0);

  useEffect(() => {
    const unsub = subscribeScheduleOverrides(() => setScheduleOverridesTick(t => t + 1));
    const handleOverrides = () => setScheduleOverridesTick(t => t + 1);
    window.addEventListener("fit_schedule_overrides_updated", handleOverrides);
    window.addEventListener("fit_program_schedule_overrides_updated", handleOverrides);
    return () => {
      unsub();
      window.removeEventListener("fit_schedule_overrides_updated", handleOverrides);
      window.removeEventListener("fit_program_schedule_overrides_updated", handleOverrides);
    };
  }, []);

  useEffect(() => {
    let interval: any = null;
    if (isWorkoutSessionActive) {
      interval = setInterval(() => {
        setSessionTime((prev) => prev + 1);
      }, 1000);
    } else {
      clearInterval(interval);
    }
    return () => clearInterval(interval);
  }, [isWorkoutSessionActive]);

  const formatSessionTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  // Compute related exercises of the same primary muscle group
  const relatedExercises = useMemo(() => {
    if (!selectedExerciseId) return [];
    const activeEx = exercises.find(e => e.id === selectedExerciseId);
    if (!activeEx) return [];
    const currentPrimary = activeEx.musclesWorked?.[0] || activeEx.muscleGroups?.[0] || "";
    if (!currentPrimary) return [];
    return exercises
      .filter(ex => ex.id !== selectedExerciseId && ex.musclesWorked?.includes(currentPrimary))
      .slice(0, 3);
  }, [exercises, selectedExerciseId]);

  // States for the interactive "Add to Program" dialog for Premium athletes
  const [addingToProgramExercise, setAddingToProgramExercise] = useState<Exercise | null>(null);
  const [selectedTargetProgramId, setSelectedTargetProgramId] = useState<string>("new");
  const [newProgramName, setNewProgramName] = useState("");
  const [targetProgramDay, setTargetProgramDay] = useState("Day 1");
  const [targetSets, setTargetSets] = useState(3);
  const [targetReps, setTargetReps] = useState(10);
  const [targetNotes, setTargetNotes] = useState("");
  const [programAddSuccess, setProgramAddSuccess] = useState(false);

  // Helper functions to determine Exercise Type and Training Goal of any exercise
  const getExerciseType = (ex: Exercise): string => {
    if (!ex) return "Isolation";
    const nameL = (ex.name || "").toLowerCase();
    const eqL = Array.isArray(ex.equipment) ? ex.equipment.map(e => e ? e.toLowerCase() : "") : [];
    if (eqL.includes("bodyweight") && !nameL.includes("weighted")) return "Bodyweight";
    const compoundKeywords = ["squat", "deadlift", "press", "pullup", "pull-up", "row", "clean", "snatch", "lunge", "burpee", "thruster"];
    const isCompound = compoundKeywords.some(kw => nameL.includes(kw));
    return isCompound ? "Compound" : "Isolation";
  };

  const getTrainingGoal = (ex: Exercise): string => {
    if (!ex) return "Muscle Hypertrophy";
    const type = getExerciseType(ex);
    const diff = ex.difficulty || "Beginner";
    const nameL = (ex.name || "").toLowerCase();
    const categoryL = (ex.category || "").toLowerCase();
    if (nameL.includes("cardio") || nameL.includes("burpee") || nameL.includes("jump") || categoryL.includes("cardio")) {
      return "Fat Loss & Cardio";
    }
    if (type === "Compound" && (diff === "Advanced" || diff === "Intermediate")) {
      return "Max Strength";
    }
    if (type === "Compound") {
      return "Muscle Hypertrophy";
    }
    if (type === "Bodyweight" || diff === "Beginner") {
      return "Endurance & Recovery";
    }
    return "Muscle Hypertrophy";
  };

  // Keep track of scroll offset before navigating into dedicated exercise detail page
  const libraryScrollPosRef = useRef<number>(0);

  const selectedExercise = useMemo(() => {
    if (!selectedExerciseId) return null;
    return exercises.find(ex => ex.id === selectedExerciseId) || null;
  }, [exercises, selectedExerciseId]);

  const [selectedProgram, setSelectedProgram] = useState<Program | null>(null);
  const [selectedProgramDayIdx, setSelectedProgramDayIdx] = useState<number>(0);
  const [libraryNotice, setLibraryNotice] = useState<string | null>(null);

  useEffect(() => {
    if (selectedExerciseId || selectedProgram) {
      // Reset scroll position of the modal backdrop container to top so modal header is visible
      const resetScroll = () => {
        const cabinetBackdrop = document.getElementById("exercise-cabinet-drawer");
        if (cabinetBackdrop) {
          cabinetBackdrop.scrollTop = 0;
        }
        const programBackdrop = document.getElementById("program-cohort-detail");
        if (programBackdrop) {
          programBackdrop.scrollTop = 0;
        }
      };

      resetScroll();
      const timer = setTimeout(resetScroll, 50);

      return () => {
        clearTimeout(timer);
      };
    }
  }, [selectedExerciseId, selectedProgram]);

  // Active view tabs for search results
  const [activeSearchTab, setActiveSearchTab] = useState<"all" | "workouts" | "exercises" | "mealplans">("all");

  // Pagination for heavy exercise cards lists
  const [visibleCount, setVisibleCount] = useState(24);

  // Reset pagination count on search query or filters change
  useEffect(() => {
    setVisibleCount(24);
  }, [searchQuery, selectedCategory, selectedDifficulty, selectedMuscleGroup, selectedEquipment, selectedExerciseType, selectedTrainingGoal]);

  // Completed set logger inputs
  const [loggedReps, setLoggedReps] = useState("12");
  const [loggedWeight, setLoggedWeight] = useState("50");
  const [loggedNotes, setLoggedNotes] = useState("");
  const [logSuccess, setLogSuccess] = useState(false);
  const [celebrationModalData, setCelebrationModalData] = useState<{
    isOpen: boolean;
    programId: string;
    programName: string;
    completedDay: number;
    totalDays: number;
    streakCount: number;
    caloriesBurned: number;
    exercisesCompletedCount: number;
  } | null>(null);

  // Live real-time loading simulation state engines
  const [isLiveLoading, setIsLiveLoading] = useState(false);
  const [liveLoadingText, setLiveLoadingText] = useState("Synchronizing core library databases...");

  const triggerLiveLoad = (message: string, duration = 0, onComplete?: () => void) => {
    if (onComplete) onComplete();
  };

  // Helper generator to dynamically craft 8-10 customized workouts
  const generateCustomSearchWorkouts = (query: string, baseExercises: Exercise[]): Exercise[] => {
    if (!query) return [];
    const cleanQuery = query.trim().toLowerCase();
    
    // Decide target muscle / style based on search term
    let targetType = "general";
    if (cleanQuery.includes("chest") || cleanQuery.includes("pec") || cleanQuery.includes("push")) {
      targetType = "chest";
    } else if (cleanQuery.includes("leg") || cleanQuery.includes("squat") || cleanQuery.includes("quad") || cleanQuery.includes("calf") || cleanQuery.includes("hamstring")) {
      targetType = "legs";
    } else if (cleanQuery.includes("back") || cleanQuery.includes("lat") || cleanQuery.includes("row") || cleanQuery.includes("pullup")) {
      targetType = "back";
    } else if (cleanQuery.includes("bicep") || cleanQuery.includes("arm") || cleanQuery.includes("tricep") || cleanQuery.includes("curl") || cleanQuery.includes("dip")) {
      targetType = "arms";
    } else if (cleanQuery.includes("ab") || cleanQuery.includes("core") || cleanQuery.includes("crunch") || cleanQuery.includes("plank")) {
      targetType = "core";
    } else if (cleanQuery.includes("shoulder") || cleanQuery.includes("deltoid") || cleanQuery.includes("press")) {
      targetType = "shoulders";
    } else if (cleanQuery.includes("cardio") || cleanQuery.includes("hiit") || cleanQuery.includes("loss") || cleanQuery.includes("burn")) {
      targetType = "cardio";
    }

    const templates = {
      chest: [
        { name: "Incline Red-Line Dumbbell Flyes", muscle: "Chest", equip: "Dumbbells, Incline Bench" },
        { name: "Decline Red-Line Cable Fly Alignment", muscle: "Lower Chest", equip: "Cables, Bench" },
        { name: "Tempo Flat Barbell Compression Press", muscle: "Middle Chest", equip: "Barbell, Flat Bench" },
        { name: "Unilateral Cable Red-Line Crossover", muscle: "Inner Chest", equip: "Cables" },
        { name: "Scapular Plane Pushup Red-Line Protocol", muscle: "Pectoralis Major", equip: "Bodyweight" },
        { name: "Isometric Chest Squeeze Stabilization", muscle: "Chest", equip: "Exercise Ball" },
        { name: "Kinesiology Dumbbell Pullover Target", muscle: "Upper Chest", equip: "Dumbbell, Bench" },
        { name: "Weighted Chest Dips Peak Fiber Squeeze", muscle: "Lower Chest", equip: "Dips Bar" },
        { name: "High-Tension Floor Dumbbell Press", muscle: "Chest, Triceps", equip: "Dumbbells" }
      ],
      legs: [
        { name: "High-Tension Barbell Back Squats", muscle: "Quads, Glutes", equip: "Barbell, Squat Rack" },
        { name: "Dynamic Red-Line Bulgarian Split Squats", muscle: "Quads, Glutes", equip: "Dumbbells, Flat Bench" },
        { name: "Romanian Dumbbell Deadlifts", muscle: "Hamstrings, Glutes", equip: "Dumbbells" },
        { name: "Seated Quad Extension Peak Fiber Squeeze", muscle: "Quads", equip: "Leg Extension Machine" },
        { name: "Lying Hamstring Curl Active Tension", muscle: "Hamstrings", equip: "Leg Curl Machine" },
        { name: "Standing Calf Raise High-Velocity Burn", muscle: "Calves", equip: "Calf Block" },
        { name: "Goblet Squat Core Stability Drive", muscle: "Quads, Core", equip: "Kettlebell" },
        { name: "Deficit Dumbbell Reverse Lunges", muscle: "Glutes, Hamstrings", equip: "Dumbbells" },
        { name: "Tibialis Anterior Red-Line Pulls", muscle: "Tibialis", equip: "Resistance Band" }
      ],
      back: [
        { name: "Weighted Lat Pullup Scapular Guide", muscle: "Lats, Upper Back", equip: "Pullup Bar, Weight Belt" },
        { name: "Bent-Over Barbell Red-Line Rows", muscle: "Middle Back, Lats", equip: "Barbell" },
        { name: "Single-Arm Dumbbell Row Peak Pull", muscle: "Lats", equip: "Dumbbells, Bench" },
        { name: "Meadows Row Extreme Lat Contraction", muscle: "Upper Back", equip: "Landmine, T-Bar" },
        { name: "Seated Cable Lat Row Active Glide", muscle: "Middle Back", equip: "Cable Machine" },
        { name: "Hyperextension Lower Column Target", muscle: "Erector Spinae", equip: "Hyperextension Bench" },
        { name: "Wide-Grip Lat Pulldown Alignment", muscle: "Lats, Teres Major", equip: "Lat Pulldown Machine" },
        { name: "Dumbbell Scapular Red-White Shrugs", muscle: "Trapezius", equip: "Dumbbells" },
        { name: "Face Pull Rear Deltoid Glide", muscle: "Rear Deltoids", equip: "Cables, Rope Attachment" }
      ],
      arms: [
        { name: "Seated Dumbbell Bicep Peaks Curl", muscle: "Biceps Brachii", equip: "Dumbbells, Bench" },
        { name: "Overhead Rope Tricep Horseshoe Extension", muscle: "Triceps Tracing", equip: "Cables, Rope" },
        { name: "EZ-Bar Preacher Curl Active Isolation", muscle: "Biceps", equip: "EZ-Bar, Preacher Bench" },
        { name: "Unilateral Cable Bicep Hammer Pull", muscle: "Brachialis", equip: "Cables" },
        { name: "Weighted Bench Dips Tricep Overload", muscle: "Triceps", equip: "Parallel Bars" },
        { name: "Incline Dumbbell Curl Peak Stretch", muscle: "Biceps Long Head", equip: "Dumbbells, Incline Bench" },
        { name: "Tricep Dumbbell Kickbacks Lock-out", muscle: "Triceps Lateral Head", equip: "Dumbbells" },
        { name: "Reverse EZ-Bar Forearm Curl", muscle: "Brachioradialis", equip: "EZ-Bar" },
        { name: "Wrist Roller High-Tension Burner", muscle: "Forearms", equip: "Wrist Roller" }
      ],
      core: [
        { name: "Hanging Leg Raise Lower Ab Shred", muscle: "Lower Abs, Hip Flexors", equip: "Pullup Bar" },
        { name: "Decline Bench Weighted Ab Crunch", muscle: "Upper Abs", equip: "Decline Bench, Plate" },
        { name: "High-Tension Cable Woodchopper Twist", muscle: "Obliques", equip: "Cable Machine" },
        { name: "Weighted Plank Core Stabilization", muscle: "Transverse Abdominis", equip: "Plank Block, Plate" },
        { name: "Russian Twist Extreme Oblique Target", muscle: "Obliques, Transverse", equip: "Medicine Ball" },
        { name: "Ab Wheel Rollout Active Alignment", muscle: "Core Columns", equip: "Ab Wheel" },
        { name: "Bicycle Crunch Isometric Alternator", muscle: "Abs, Obliques", equip: "Floor Mat" },
        { name: "Deadbug Core Stability Protocol", muscle: "Deep Core", equip: "Floor Mat" },
        { name: "Reverse Crunch Lumbar Control Flat", muscle: "Lower Abs", equip: "Floor Mat" }
      ],
      shoulders: [
        { name: "Overhead Barbell Military Power Press", muscle: "Anterior Deltoids", equip: "Barbell, Squat Rack" },
        { name: "Seated Dumbbell Lateral Cap Raise", muscle: "Lateral Deltoids", equip: "Dumbbells, Bench" },
        { name: "Rear Deltoid Fly Cable Extension", muscle: "Rear Deltoids", equip: "Cables" },
        { name: "Arnold Press Multi-Angle Rotation", muscle: "Anterior/Lateral Deltoids", equip: "Dumbbells, Bench" },
        { name: "Dumbbell Front Raise Neutral Grip", muscle: "Anterior Deltoids", equip: "Dumbbells" },
        { name: "Behind-the-Neck Press Scapular Plane", muscle: "Shoulder Cap", equip: "Barbell" },
        { name: "Cable Lateral Cap Raise Active Path", muscle: "Lateral Deltoids", equip: "Cables" },
        { name: "Dumbbell Incline Rear Deltoid Sweep", muscle: "Rear Deltoids", equip: "Dumbbells, Incline Bench" },
        { name: "Seated Shoulder Shrug Active Squeeze", muscle: "Upper Traps", equip: "Dumbbells" }
      ],
      cardio: [
        { name: "High-Intensity Assault Bike Burnout", muscle: "Full Body, Cardio", equip: "Assault Bike" },
        { name: "Slam Ball High-Velocity Cardio Drop", muscle: "Full Body, Core", equip: "Slam Ball" },
        { name: "Speed Rope High-Tempo Active Double", muscle: "Calves, Cardio", equip: "Speed Rope" },
        { name: "Weighted Sled Push Extreme Quadricep Power", muscle: "Quads, Glutes, Lung Capacity", equip: "Weighted Sled" },
        { name: "Kettlebell Swing High-Velocity Posterior", muscle: "Glutes, Hamstrings, Cardio", equip: "Kettlebell" },
        { name: "Rowing Machine Interval Speed Sprints", muscle: "Back, Cardio", equip: "Rowing Machine" },
        { name: "Burpee Pullup High-Tension Metabolic", muscle: "Full Body, Heart Rate", equip: "Pullup Bar" },
        { name: "Medicine Ball Core Slam Active Jump", muscle: "Core, Heart Rate", equip: "Medicine Ball" },
        { name: "Box Jump High-Velocity Plyometric Drive", muscle: "Quads, Calves", equip: "Plyo Box" }
      ],
      general: [
        { name: `Dynamic ${cleanQuery.toUpperCase()} Power Lift`, muscle: `${cleanQuery.toUpperCase()} Targets`, equip: "Dumbbells & Barbell" },
        { name: `High-Tension ${cleanQuery.toUpperCase()} Isolation Drive`, muscle: `${cleanQuery.toUpperCase()} Fibers`, equip: "Cables" },
        { name: `${cleanQuery.toUpperCase()} Active Joint Stabilization`, muscle: "Core & Stabilizers", equip: "Bodyweight" },
        { name: `Peak Tension ${cleanQuery.toUpperCase()} Horseshoe Squeeze`, muscle: `${cleanQuery.toUpperCase()} Peak`, equip: "Resistance Bands" },
        { name: `Unilateral ${cleanQuery.toUpperCase()} Angle Align Glide`, muscle: "Symmetry Alignment", equip: "Dumbbells" },
        { name: `Military-Style ${cleanQuery.toUpperCase()} Endurance Protocol`, muscle: "Cardio Endurance", equip: "Bodyweight" },
        { name: `Advanced ${cleanQuery.toUpperCase()} Hypertrophy Shred`, muscle: "Muscular Fibers", equip: "EZ-Bar" },
        { name: `Deficit ${cleanQuery.toUpperCase()} Range of Motion Pull`, muscle: "Muscular Length", equip: "Bench & Weight" },
        { name: `Seated Isometric ${cleanQuery.toUpperCase()} Squeeze Pro`, muscle: "Isometric Power", equip: "Flat Bench" }
      ]
    };

    const selectedList = templates[targetType as keyof typeof templates] || templates.general;

    return selectedList.map((item, idx) => {
      const isPremium = idx >= 6; // last 3 are premium to incentivize subscription!
      return {
        id: `gen-${cleanQuery.replace(/\s+/g, '-')}-${idx}`,
        name: item.name,
        category: (targetType.toUpperCase() + " SPECIALIZATION"),
        muscleGroups: [item.muscle],
        difficulty: idx % 3 === 0 ? "Beginner" : idx % 3 === 1 ? "Intermediate" : "Advanced",
        instructions: [
          `Setup with the ${item.equip} using symmetric spacing rules. Lock in dynamic scapular positioning and brace your core.`,
          `Squeeze target muscle units during the concentric drive to isolate active ${item.muscle} fibers completely.`,
          `Commit a powerful 2-second isometric peak squeeze at the lock-out of the posture.`,
          `Lower down with an elongated 3-second eccentric release, breathing in uniformly throughout.`
        ],
        equipment: item.equip.split(", "),
        commonMistakes: ["Excessive momentum", "Bending wrist alignments under load", "Skipping the isometric squeeze point"],
        safetyTips: ["Brace abdominals uniformly", "Avoid joint hyper-extensions", "Never bypass target stabilizers"],
        alternativeExercises: ["Alternative Dumbbell Drive", "Floor Mat Bodyweight Press"],
        progressionVariations: ["Add a 2-second isometric pause at stretch", "Extend the eccentric release to 4 seconds"],
        isPremium,
        startingPosition: `Hold the ${item.equip} in symmetric balance stance, stabilizing joints and bracing the abdomen.`,
        movementExecution: `Concentric contraction driving power dynamically through target ${item.muscle} fibers with high acceleration.`,
        finishingPosition: `Squeeze the apex of the lift for 2 complete seconds, then glide through a slow controlled template.`,
        regressionVariations: ["Use lighter dumbbell units", "Complete empty-handed kinesis reps"],
        musclesWorked: [item.muscle],
        gifUrl: "",
        customMediaUrl: "",
        customMediaType: undefined
      } as Exercise;
    });
  };

  // Dynamic filter lists
  const categoriesList = useMemo(() => {
    const ordered = [
      "Chest", "Back", "Shoulders", "Legs", "Biceps", "Triceps", "Forearms", "Core", "Abs", "Glutes", "Calves", "Neck",
      "Cardio", "HIIT", "Calisthenics", "Home Workouts", "Gym Workouts", "Mobility", "Stretching", "Recovery", "Warm Up", "Cool Down",
      "Yoga", "Pilates", "Functional Training", "Strength", "Powerlifting", "Olympic Lifting", "Bodybuilding", "Cross Training",
      "Athletic Performance", "Senior Fitness", "Pregnancy Safe", "Full Body"
    ];
    const mapLowerToCanonical = new Map<string, string>();
    ordered.forEach(o => mapLowerToCanonical.set(o.toLowerCase(), o));

    const presentLower = new Set<string>();
    const extras: string[] = [];
    if (Array.isArray(exercises)) {
      exercises.forEach(e => {
        if (!e) return;
        const cats = [
          ...(Array.isArray(e.categories) ? e.categories : []),
          ...(e.category ? [e.category] : [])
        ];
        cats.forEach(rawCat => {
          const cat = String(rawCat || "").trim();
          if (!cat) return;
          const lower = cat.toLowerCase();
          presentLower.add(lower);
          if (!mapLowerToCanonical.has(lower)) {
            mapLowerToCanonical.set(lower, cat);
            extras.push(cat);
          }
        });
      });
    }
    const sorted = ordered.filter(o => presentLower.has(o.toLowerCase()));
    extras.forEach(ext => {
      if (!sorted.some(s => s.toLowerCase() === ext.toLowerCase())) {
        sorted.push(ext);
      }
    });
    return ["All", ...sorted];
  }, [exercises]);

  const muscleGroupsList = useMemo(() => {
    const set = new Set<string>();
    if (Array.isArray(exercises)) {
      exercises.forEach(ex => {
        if (ex && ex.muscleGroups && Array.isArray(ex.muscleGroups)) {
          ex.muscleGroups.forEach(m => {
            if (m) set.add(m);
          });
        }
      });
    }
    return ["All", ...Array.from(set).sort()];
  }, [exercises]);

  const equipmentList = useMemo(() => {
    const set = new Set<string>();
    if (Array.isArray(exercises)) {
      exercises.forEach(ex => {
        if (ex && ex.equipment && Array.isArray(ex.equipment)) {
          ex.equipment.forEach(eq => {
            if (eq) set.add(eq);
          });
        }
      });
    }
    return ["All", "No Equipment Required", "Equipment Required", ...Array.from(set).sort()];
  }, [exercises]);

  const exerciseTypesList = ["All", "Compound", "Isolation", "Bodyweight"];
  const trainingGoalsList = ["All", "Max Strength", "Muscle Hypertrophy", "Endurance & Recovery", "Fat Loss & Cardio"];

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (selectedCategory !== "All") count++;
    if (selectedDifficulty !== "All") count++;
    if (selectedMuscleGroup !== "All") count++;
    if (selectedEquipment !== "All") count++;
    if (selectedExerciseType !== "All") count++;
    if (selectedTrainingGoal !== "All") count++;
    if (selectedEnvironment !== "all") count++;
    return count;
  }, [selectedCategory, selectedDifficulty, selectedMuscleGroup, selectedEquipment, selectedExerciseType, selectedTrainingGoal, selectedEnvironment]);

  // Unified Smart Search Engine and organizing matches
  const filteredExercisesResult = useMemo(() => {
    const query = deferredSearchQuery.trim().toLowerCase();

    const runPass = (relaxFilters: boolean): Exercise[] => {
      const matched = exercises.filter(ex => {
        if (!ex || (ex as any).isDeleted === true) return false;
        // Women-tagged exercises remain discoverable during explicit searches, admin browsing, or relaxed search passes
        if (!relaxFilters && !query && !isAdmin && isExplicitlyMarkedWomenWorkout(ex)) return false;

        const exCategories = Array.isArray(ex.categories) ? ex.categories : [];
        const exMuscleGroups = Array.isArray(ex.muscleGroups) ? ex.muscleGroups : [];
        const exEquipment = Array.isArray(ex.equipment) ? ex.equipment : [];
        const exMusclesWorked = Array.isArray(ex.musclesWorked) ? ex.musclesWorked : [];
        const exCategory = ex.category || "";
        const exDifficulty = ex.difficulty || "Beginner";
        const exName = ex.name || "";

        if (!relaxFilters) {
          // Filter by Category, Difficulty, Muscle, Equipment, Type and Goal (case-insensitive across category & categories)
          const selCatLower = selectedCategory.toLowerCase().trim();
          const matchesCategory = selectedCategory === "All" ||
            exCategory.toLowerCase().trim() === selCatLower ||
            exCategories.some(c => String(c || "").toLowerCase().trim() === selCatLower) ||
            (selCatLower === "abs" && (exCategory.toLowerCase() === "core" || exCategories.some(c => String(c || "").toLowerCase() === "core"))) ||
            (selCatLower === "core" && (exCategory.toLowerCase() === "abs" || exCategories.some(c => String(c || "").toLowerCase() === "abs")));
          const matchesDifficulty = selectedDifficulty === "All" || exDifficulty.toLowerCase().trim() === selectedDifficulty.toLowerCase().trim();

          let matchesMuscleGroup = selectedMuscleGroup === "All";
          if (!matchesMuscleGroup) {
            const smLower = selectedMuscleGroup.toLowerCase();
            matchesMuscleGroup = exMuscleGroups.some(m => m && m.toLowerCase() === smLower) ||
              exMusclesWorked.some(m => m && m.toLowerCase() === smLower) ||
              (ex.bodyPart || "").toLowerCase() === smLower;

            if (!matchesMuscleGroup) {
              if (smLower === "core" || smLower === "abs") {
                matchesMuscleGroup = exMuscleGroups.some(m => {
                  const ml = (m || "").toLowerCase();
                  return ml.includes("ab") || ml.includes("core") || ml.includes("oblique") || ml.includes("transverse");
                }) || (ex.bodyPart || "").toLowerCase().includes("core") || (ex.bodyPart || "").toLowerCase().includes("ab");
              } else if (smLower === "legs") {
                matchesMuscleGroup = exMuscleGroups.some(m => {
                  const ml = (m || "").toLowerCase();
                  return ml.includes("leg") || ml.includes("quad") || ml.includes("hamstring") || ml.includes("calf") || ml.includes("calves") || ml.includes("thigh");
                }) || (ex.bodyPart || "").toLowerCase().includes("leg");
              } else if (smLower === "arms") {
                matchesMuscleGroup = exMuscleGroups.some(m => {
                  const ml = (m || "").toLowerCase();
                  return ml.includes("arm") || ml.includes("bicep") || ml.includes("tricep") || ml.includes("forearm");
                }) || (ex.bodyPart || "").toLowerCase().includes("arm");
              } else if (smLower === "back") {
                matchesMuscleGroup = exMuscleGroups.some(m => {
                  const ml = (m || "").toLowerCase();
                  return ml.includes("back") || ml.includes("lat") || ml.includes("trapezius") || ml.includes("rhomboid") || ml.includes("spine");
                }) || (ex.bodyPart || "").toLowerCase().includes("back");
              } else if (smLower === "chest") {
                matchesMuscleGroup = exMuscleGroups.some(m => {
                  const ml = (m || "").toLowerCase();
                  return ml.includes("chest") || ml.includes("pec");
                }) || (ex.bodyPart || "").toLowerCase().includes("chest");
              } else if (smLower === "shoulders") {
                matchesMuscleGroup = exMuscleGroups.some(m => {
                  const ml = (m || "").toLowerCase();
                  return ml.includes("shoulder") || ml.includes("delt");
                }) || (ex.bodyPart || "").toLowerCase().includes("shoulder");
              } else if (smLower === "glutes") {
                matchesMuscleGroup = exMuscleGroups.some(m => {
                  const ml = (m || "").toLowerCase();
                  return ml.includes("glute") || ml.includes("butt") || ml.includes("hip");
                }) || (ex.bodyPart || "").toLowerCase().includes("glute");
              } else if (smLower === "cardio") {
                matchesMuscleGroup = (ex.category || "").toLowerCase().includes("cardio") || (ex.category || "").toLowerCase().includes("hiit") || exCategories.some(c => (c || "").toLowerCase().includes("cardio"));
              } else if (smLower === "full body") {
                matchesMuscleGroup = (ex.category || "").toLowerCase().includes("full body") || (ex.bodyPart || "").toLowerCase().includes("full") || exCategories.some(c => (c || "").toLowerCase().includes("full body"));
              }
            }
          }

          let matchesEquipment = true;
          if (selectedEquipment === "No Equipment Required") {
            matchesEquipment = exEquipment.includes("Bodyweight") || exEquipment.includes("None") || exEquipment.includes("No Equipment");
          } else if (selectedEquipment === "Equipment Required") {
            matchesEquipment = !exEquipment.includes("Bodyweight") && !exEquipment.includes("None") && !exEquipment.includes("No Equipment");
          } else if (selectedEquipment !== "All") {
            matchesEquipment = exEquipment.includes(selectedEquipment);
          }

          // Home vs Gym Categorization Filter
          if (selectedEnvironment === "home") {
            if (!isHomeEligibleExercise(ex)) return false;
          } else if (selectedEnvironment === "gym") {
            if (isHomeEligibleExercise(ex)) return false;
          }

          const matchesType = selectedExerciseType === "All" || getExerciseType(ex) === selectedExerciseType;
          const matchesGoal = selectedTrainingGoal === "All" || getTrainingGoal(ex) === selectedTrainingGoal;

          if (!matchesCategory || !matchesDifficulty || !matchesMuscleGroup || !matchesEquipment || !matchesType || !matchesGoal) {
            return false;
          }
        }

        // Detect equipment keywords in search bar query and intercept
        let modifiedQuery = query;
        let forceNoEquipment = false;
        let forceEquipment = false;

        if (query.includes("no equipment") || query.includes("none equipment") || query.includes("no-equipment") || query.includes("without equipment") || query.includes("free body") || query.includes("bodyweight")) {
          forceNoEquipment = true;
          modifiedQuery = query
            .replace("no equipment", "")
            .replace("none equipment", "")
            .replace("no-equipment", "")
            .replace("without equipment", "")
            .replace("free body", "")
            .replace("bodyweight", "")
            .trim();
        } else if (query.includes("with equipment") || query.includes("requires equipment") || query.includes("has equipment") || (query === "equipment" && !query.includes("no"))) {
          forceEquipment = true;
          modifiedQuery = query
            .replace("with equipment", "")
            .replace("requires equipment", "")
            .replace("has equipment", "")
            .trim();
        }

        const isBodyweight = exEquipment.includes("Bodyweight") || exEquipment.includes("None") || exEquipment.includes("No Equipment");

        if (forceNoEquipment && !isBodyweight) return false;
        if (forceEquipment && isBodyweight) return false;

        if (!modifiedQuery) return true;

        const nameLower = exName.toLowerCase();
        const bodyPartLower = (ex.bodyPart || "").toLowerCase();

        // Synonym and alias matching definitions
        const queryClean = modifiedQuery.trim().toLowerCase();
        const queryTerms = queryClean.split(/\s+/).filter(t => t.length > 0);
        if (queryTerms.length === 0) return true;

        return queryTerms.every(term => {
          if (nameLower.includes(term)) return true;
          if (exCategories.some(cat => String(cat || "").toLowerCase().includes(term))) return true;
          if (ex.category && ex.category.toLowerCase().includes(term)) return true;
          if (exMuscleGroups.some(m => String(m || "").toLowerCase().includes(term))) return true;
          if (exMusclesWorked.some(m => String(m || "").toLowerCase().includes(term))) return true;
          if (bodyPartLower.includes(term)) return true;
          if (exEquipment.some(eq => String(eq || "").toLowerCase().includes(term))) return true;
          if (ex.difficulty && ex.difficulty.toLowerCase().includes(term)) return true;

          if (term === "push" || term === "pushing") {
            const isPush = (exMuscleGroups.some(m => ["chest", "shoulders", "triceps"].includes(String(m || "").toLowerCase()))) ||
              nameLower.includes("push") || nameLower.includes("press") || nameLower.includes("dip");
            if (isPush) return true;
          }
          if (term === "pull" || term === "pulling") {
            const isPull = (exMuscleGroups.some(m => ["back", "biceps", "forearms", "lats"].includes(String(m || "").toLowerCase()))) ||
              nameLower.includes("pull") || nameLower.includes("row") || nameLower.includes("chin");
            if (isPull) return true;
          }
          if (term === "upper" || term === "upperbody" || term === "upper body") {
            const isUpper = !bodyPartLower.includes("leg") && !bodyPartLower.includes("calf") && !bodyPartLower.includes("glute") &&
              (bodyPartLower.includes("chest") || bodyPartLower.includes("back") || bodyPartLower.includes("shoulder") || bodyPartLower.includes("arm") || bodyPartLower.includes("bicep") || bodyPartLower.includes("tricep") || nameLower.includes("pushup") || nameLower.includes("bench"));
            if (isUpper) return true;
          }
          if (term === "lower" || term === "lowerbody" || term === "lower body") {
            const isLower = bodyPartLower.includes("leg") || bodyPartLower.includes("calf") || bodyPartLower.includes("glute") || bodyPartLower.includes("thigh") || nameLower.includes("squat") || nameLower.includes("deadlift") || nameLower.includes("lunge");
            if (isLower) return true;
          }
          if (term === "arms" || term === "arm") {
            const isArm = (exMuscleGroups.some(m => ["biceps", "triceps", "forearms"].includes(String(m || "").toLowerCase()))) ||
              nameLower.includes("curl") || nameLower.includes("tricep") || nameLower.includes("bicep") || nameLower.includes("dip");
            if (isArm) return true;
          }
          if (term === "hinge") {
            if (nameLower.includes("deadlift") || nameLower.includes("hinge") || nameLower.includes("rdl") || nameLower.includes("good morning")) return true;
          }

          if (term.length >= 4) {
            const nameWords = nameLower.split(/\s+/);
            if (nameWords.some(w => w.length >= 4 && isWithinOneEdit(w, term))) return true;
          }

          return false;
        });
      });

      const seenIds = new Set<string>();
      const deduplicated = matched.filter(ex => {
        if (seenIds.has(ex.id)) return false;
        seenIds.add(ex.id);
        return true;
      });

      if (query) {
        return deduplicated.sort((a, b) => {
          const aName = (a.name || "").toLowerCase();
          const bName = (b.name || "").toLowerCase();
          if (aName === query && bName !== query) return -1;
          if (bName === query && aName !== query) return 1;
          if (aName.startsWith(query) && !bName.startsWith(query)) return -1;
          if (bName.startsWith(query) && !aName.startsWith(query)) return 1;
          const aHasFull = aName.includes(query);
          const bHasFull = bName.includes(query);
          if (aHasFull && !bHasFull) return -1;
          if (!aHasFull && bHasFull) return 1;
          const aPrimary = (a.muscleGroups?.[0] || a.bodyPart || "").toLowerCase();
          const bPrimary = (b.muscleGroups?.[0] || b.bodyPart || "").toLowerCase();
          const aPrimMatch = aPrimary.includes(query);
          const bPrimMatch = bPrimary.includes(query);
          if (aPrimMatch && !bPrimMatch) return -1;
          if (!aPrimMatch && bPrimMatch) return 1;
          return aName.localeCompare(bName);
        });
      }

      return deduplicated;
    };

    const strictResults = runPass(false);
    if (strictResults.length === 0 && query && activeFiltersCount > 0) {
      const relaxedResults = runPass(true);
      if (relaxedResults.length > 0) {
        return { list: relaxedResults, relaxed: true };
      }
    }

    return { list: strictResults, relaxed: false };
  }, [exercises, deferredSearchQuery, selectedCategory, selectedDifficulty, selectedMuscleGroup, selectedEquipment, selectedExerciseType, selectedTrainingGoal, selectedEnvironment, isUserPremium, isAdmin, activeFiltersCount]);

  const filteredExercises = filteredExercisesResult.list;
  const usedFilterRelaxation = filteredExercisesResult.relaxed;

  // Real-time Curated Workouts filter
  const filteredWorkouts = useMemo(() => {
    const query = deferredSearchQuery.trim().toLowerCase();
    const muscleFilter = selectedMuscleGroup === "All" ? "" : selectedMuscleGroup.toLowerCase();

    return WORKOUTS_DATABASE.filter(workout => {
      if (!workout) return false;

      // Difficulty filter
      if (selectedDifficulty !== "All" && workout.difficulty !== selectedDifficulty) {
        return false;
      }

      const targetLower = (workout.targetMuscle || "").toLowerCase();
      const nameLower = (workout.name || "").toLowerCase();
      const descLower = (workout.description || "").toLowerCase();
      const equipLower = (workout.equipmentNeeded || "").toLowerCase();

      // Environment filter: "home" (no equipment) vs "gym" (barbell/dumbbell required)
      if (selectedEnvironment === "home") {
        const hasGymKeywords = equipLower.includes("barbell") || equipLower.includes("dumbbell") || equipLower.includes("cable") || equipLower.includes("machine") ||
          workout.exercises.some(e => {
            const el = e.name.toLowerCase();
            return el.includes("barbell") || el.includes("dumbbell") || el.includes("cable") || el.includes("machine");
          });
        const isHomeExplicit = equipLower.includes("bodyweight") || equipLower.includes("no equipment") || equipLower.includes("none") || (workout.category as any) === "Category 1";
        if (hasGymKeywords || !isHomeExplicit) return false;
      } else if (selectedEnvironment === "gym") {
        const hasGymKeywords = equipLower.includes("barbell") || equipLower.includes("dumbbell") || equipLower.includes("cable") || equipLower.includes("machine") ||
          workout.exercises.some(e => {
            const el = e.name.toLowerCase();
            return el.includes("barbell") || el.includes("dumbbell") || el.includes("cable") || el.includes("machine");
          });
        if (!hasGymKeywords) return false;
      }

      // Check muscle filter if selected
      if (muscleFilter) {
        let matchesMuscle = targetLower.includes(muscleFilter) ||
          workout.exercises.some(e => (e.name || "").toLowerCase().includes(muscleFilter));

        if (!matchesMuscle) {
          if (muscleFilter === "core" || muscleFilter === "abs") {
            matchesMuscle = targetLower.includes("ab") || targetLower.includes("core") || targetLower.includes("waist") || targetLower.includes("midsection");
          } else if (muscleFilter === "arms") {
            matchesMuscle = targetLower.includes("bicep") || targetLower.includes("tricep") || targetLower.includes("arm");
          } else if (muscleFilter === "legs") {
            matchesMuscle = targetLower.includes("quad") || targetLower.includes("hamstring") || targetLower.includes("glute") || targetLower.includes("calf") || targetLower.includes("leg") || targetLower.includes("lower body");
          } else if (muscleFilter === "back") {
            matchesMuscle = targetLower.includes("lat") || targetLower.includes("rhomboid") || targetLower.includes("trapezius") || targetLower.includes("back");
          } else if (muscleFilter === "chest") {
            matchesMuscle = targetLower.includes("chest") || targetLower.includes("pec") || targetLower.includes("push");
          } else if (muscleFilter === "shoulders") {
            matchesMuscle = targetLower.includes("shoulder") || targetLower.includes("delt") || targetLower.includes("rotator");
          } else if (muscleFilter === "glutes") {
            matchesMuscle = targetLower.includes("glute") || targetLower.includes("butt") || targetLower.includes("hip");
          } else if (muscleFilter === "full body") {
            matchesMuscle = targetLower.includes("full body") || targetLower.includes("total body") || targetLower.includes("compound");
          } else if (muscleFilter === "cardio") {
            matchesMuscle = targetLower.includes("cardio") || targetLower.includes("hiit") || targetLower.includes("fat burn") || targetLower.includes("aerobic");
          }
        }

        if (!matchesMuscle) return false;
      }

      if (!query) return true;

      const queryTerms = query.split(/\s+/).filter(t => t.length > 0);
      return queryTerms.every(term => {
        if (nameLower.includes(term)) return true;
        if (targetLower.includes(term)) return true;
        if (descLower.includes(term)) return true;
        if (equipLower.includes(term)) return true;
        if (workout.exercises.some(e => (e.name || "").toLowerCase().includes(term))) return true;

        if (term === "chest" && (targetLower.includes("pec") || targetLower.includes("push"))) return true;
        if ((term === "abs" || term === "core") && (targetLower.includes("ab") || targetLower.includes("core") || targetLower.includes("waist") || targetLower.includes("midsection") || targetLower.includes("belly"))) return true;
        if ((term === "arms" || term === "arm") && (targetLower.includes("bicep") || targetLower.includes("tricep") || targetLower.includes("arm"))) return true;
        if ((term === "legs" || term === "leg") && (targetLower.includes("quad") || targetLower.includes("hamstring") || targetLower.includes("glute") || targetLower.includes("calf") || targetLower.includes("leg") || targetLower.includes("lower body"))) return true;
        if (term === "back" && (targetLower.includes("lat") || targetLower.includes("rhomboid") || targetLower.includes("back") || targetLower.includes("pull"))) return true;
        if ((term === "glute" || term === "glutes") && (targetLower.includes("glute") || targetLower.includes("hip") || targetLower.includes("cellulite"))) return true;

        return false;
      });
    });
  }, [deferredSearchQuery, selectedMuscleGroup, selectedDifficulty, selectedEnvironment]);

  // Paginate heavy un-filtered lists to avoid mounting hundreds of cards/GIFs at once; show all when searching
  const displayedExercises = useMemo(() => {
    if (deferredSearchQuery.trim()) return filteredExercises;
    return filteredExercises.slice(0, visibleCount);
  }, [filteredExercises, deferredSearchQuery, visibleCount]);

  // Group matching exercises by canonical category casing for clean presentation across public tabs
  const groupedExercises = useMemo(() => {
    const groups: Record<string, Exercise[]> = {};
    const canonicalCaseMap = new Map<string, string>();
    categoriesList.forEach(c => {
      if (c && c !== "All") canonicalCaseMap.set(c.toLowerCase().trim(), c);
    });

    filteredExercises.forEach(ex => {
      const rawCat = String(ex.category || (Array.isArray(ex.categories) && ex.categories[0]) || "General").trim();
      const cat = canonicalCaseMap.get(rawCat.toLowerCase()) || rawCat || "General";
      if (!groups[cat]) {
        groups[cat] = [];
      }
      groups[cat].push(ex);
    });
    
    // Sort each category so admin-custom & core exercises appear cleanly inside the category section
    Object.keys(groups).forEach(cat => {
      groups[cat] = groups[cat].sort((a, b) => {
        const aIsPriority = a.isCustom || a.id.startsWith("core-ex-");
        const bIsPriority = b.isCustom || b.id.startsWith("core-ex-");
        if (aIsPriority && !bIsPriority) return -1;
        if (!aIsPriority && bIsPriority) return 1;
        return 0;
      });
    });

    return groups;
  }, [filteredExercises, categoriesList]);

  // Programs mapping for the search term
  const filteredPrograms = useMemo(() => {
    if (!searchQuery) return PROGRAMS;
    const query = searchQuery.toLowerCase();
    
    // Exact requested search specifications:
    // - "Chest" -> pull Programs mentioning Chest, V-Taper, hypertrophy
    // - "Home Workout" -> pull programs matching home, bodyweight, no equipment
    // - "Weight Loss" -> pull weight loss, shred, lean toning, fat loss
    return PROGRAMS.filter(prog => {
      const matchesName = prog.name.toLowerCase().includes(query);
      const matchesDesc = prog.description.toLowerCase().includes(query);
      const matchesTags = prog.searchTags.some(tag => tag.toLowerCase().includes(query));
      const matchesCategory = prog.category.toLowerCase().includes(query);
      
      let contextualMatch = false;
      if (query === "chest") {
        contextualMatch = prog.name.toLowerCase().includes("v taper") || prog.name.toLowerCase().includes("muscle");
      } else if (query === "home workout") {
        contextualMatch = prog.category.toLowerCase().includes("home") || prog.searchTags.includes("bodyweight");
      } else if (query === "weight loss") {
        contextualMatch = prog.name.toLowerCase().includes("shred") || prog.name.toLowerCase().includes("fat") || prog.name.toLowerCase().includes("toning") || prog.searchTags.includes("shred");
      }

      return matchesName || matchesDesc || matchesTags || matchesCategory || contextualMatch;
    });
  }, [searchQuery]);

  // Meal Plans derived from filtered programs for requested "Weight Loss" search mapping
  const filteredMealPlans = useMemo(() => {
    return filteredPrograms.filter(p => p.schedule.some(s => s.mealPlan));
  }, [filteredPrograms]);

  const handleAddExerciseToProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !addingToProgramExercise) return;

    const newExerciseItem = {
      id: addingToProgramExercise.id,
      name: addingToProgramExercise.name,
      sets: Number(targetSets) || 3,
      reps: Number(targetReps) || 10,
      notes: targetNotes || "Focus on peak contraction."
    };

    try {
      if (selectedTargetProgramId === "new") {
        // Create a brand new program
        const programTitle = newProgramName.trim() || `${addingToProgramExercise.category} Custom Routine`;
        const scheduleItem = {
          day: targetProgramDay || "Day 1",
          focus: addingToProgramExercise.category,
          exercises: [newExerciseItem]
        };

        await saveCustomProgram({
          name: programTitle,
          description: `Custom fitness schedule centering clinical ${addingToProgramExercise.name} execution.`,
          schedule: [scheduleItem]
        });
      } else {
        // Find existing program
        const existing = customPrograms.find(p => p.id === selectedTargetProgramId);
        if (existing) {
          // Check if day exists in schedule
          const updatedSchedule = [...existing.schedule];
          const dayIndex = updatedSchedule.findIndex(s => s.day === targetProgramDay);

          if (dayIndex >= 0) {
            // Append exercise to existing day
            updatedSchedule[dayIndex] = {
              ...updatedSchedule[dayIndex],
              exercises: [...updatedSchedule[dayIndex].exercises, newExerciseItem]
            };
          } else {
            // Create a new day entry
            updatedSchedule.push({
              day: targetProgramDay || "Day 1",
              focus: addingToProgramExercise.category,
              exercises: [newExerciseItem]
            });
          }

          await updateCustomProgram({
            ...existing,
            schedule: updatedSchedule
          });
        }
      }

      setProgramAddSuccess(true);
      setTimeout(() => {
        setAddingToProgramExercise(null);
        setProgramAddSuccess(false);
      }, 1500);

    } catch (err) {
      console.error("Error updating custom program:", err);
    }
  };

  const handleOpenDetail = (ex: Exercise) => {
    libraryScrollPosRef.current = window.scrollY;
    setSelectedExerciseId(ex.id);
    setLogSuccess(false);
    setLoggedNotes("");
  };

  const handleOpenProgram = (prog: Program) => {
    setSelectedProgram(prog);
  };

  const handleLogCompletion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExercise) return;
    
    logWorkoutCompletion(
      selectedExercise.id,
      parseInt(loggedReps) || 0,
      parseFloat(loggedWeight) || 0,
      loggedNotes
    );

    setLogSuccess(true);
    setTimeout(() => {
      setLogSuccess(false);
    }, 3000);
  };

  // Moved isUserPremium definition to the top of component

  const handleTriggerQuickSearch = (term: string) => {
    setSearchQuery(term);
    setActiveBrowseTab("all");
    if (term === "Weight Loss") {
      setActiveSearchTab("mealplans");
    } else {
      setActiveSearchTab("all");
    }
  };

  const renderWorkoutCard = (workout: Workout) => {
    const isBookmarked = savedWorkouts.includes(workout.id);
    return (
      <div
        key={workout.id}
        className="group cv-auto bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50 hover:-translate-y-0.5 hover:shadow-xl rounded-2xl p-5 sm:p-6 transition-all duration-200 flex flex-col sm:flex-row gap-5 items-stretch text-left w-full"
      >
        {/* Media */}
        <div className="relative w-full sm:w-64 h-40 bg-[#F7F7F7] dark:bg-[#0B0B0F] overflow-hidden rounded-xl shrink-0 flex items-center justify-center border border-[#E5E5E5] dark:border-neutral-800/80">
          <OptimizedImage
            src={workout.imageUrl}
            alt={workout.name}
            aspectRatio="16/9"
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
          
          <div className="absolute top-2.5 left-2.5 bg-black/85 backdrop-blur-xs border border-white/15 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase z-10 flex items-center gap-1">
            {workout.equipmentNeeded?.toLowerCase().includes("barbell") || workout.equipmentNeeded?.toLowerCase().includes("dumbbell") ? (
              <span className="text-[#E53935] flex items-center gap-1">
                <Dumbbell className="w-3 h-3" />
                <span>Gym Gear</span>
              </span>
            ) : (
              <span className="text-emerald-400 flex items-center gap-1">
                <Home className="w-3 h-3" />
                <span>Home Zero Equip</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleSaveWorkout(workout.id);
            }}
            className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/80 backdrop-blur-xs flex items-center justify-center text-neutral-300 hover:text-[#E53935] transition-colors border border-white/15 cursor-pointer z-10"
            aria-label="Bookmark Workout"
          >
            <Heart className={`w-4 h-4 ${isBookmarked ? "text-[#E53935] fill-[#E53935]" : "text-neutral-300"}`} />
          </button>

          <div className="absolute bottom-2.5 left-2.5 bg-black/85 backdrop-blur-xs border border-white/15 px-2.5 py-0.5 rounded-full text-[10px] font-bold text-white uppercase z-10 flex items-center gap-1">
            <Dumbbell className="w-3 h-3 text-[#E53935]" />
            <span>{workout.targetMuscle}</span>
          </div>
        </div>

        {/* Details & Actions */}
        <div className="flex-1 w-full flex flex-col justify-between space-y-2">
          <div>
            <div className="flex items-start justify-between gap-2 mb-1">
              <h4 className="text-base font-black text-[#171717] dark:text-white uppercase leading-snug group-hover:text-[#E53935] transition-colors font-sans">
                {workout.name}
              </h4>
              <span className="text-[9px] font-mono font-black uppercase px-2 py-0.5 rounded-full bg-[#E53935]/15 text-[#E53935] border border-[#E53935]/30 whitespace-nowrap shrink-0">
                {(Array.isArray(workout.exercises) ? workout.exercises : []).length} Drills
              </span>
            </div>
            <p className="text-xs text-[#666666] dark:text-neutral-400 line-clamp-2 leading-relaxed">
              {workout.description}
            </p>

            {(() => {
              const durInfo = calculateWorkoutDuration(workout);
              return (
                <div className="grid grid-cols-3 gap-2 py-2 mt-2 border-y border-[#E5E5E5] dark:border-neutral-800 text-[10px] font-mono text-[#666666] dark:text-neutral-400 uppercase tracking-wider">
                  <div>
                    <span className="text-[#777777] dark:text-neutral-500 block text-[9px]">Level</span>
                    <span className="font-bold text-[#171717] dark:text-white">{workout.difficulty}</span>
                  </div>
                  <div title={durInfo.calculationSummary} className="cursor-help">
                    <span className="text-[#777777] dark:text-neutral-500 block text-[9px]">Est. Time</span>
                    <span className="font-bold text-[#171717] dark:text-white">{durInfo.formatted}</span>
                    {durInfo.totalSets > 0 && (
                      <span className="text-[8px] text-[#777777] dark:text-neutral-500 block font-normal -mt-0.5">{durInfo.totalSets} Sets</span>
                    )}
                  </div>
                  <div>
                    <span className="text-[#777777] dark:text-neutral-500 block text-[9px]">Burn</span>
                    <span className="font-bold text-[#9A7B1C] dark:text-[#D4AF37]">{workout.caloriesBurned} kcal</span>
                  </div>
                </div>
              );
            })()}

            <div className="flex flex-wrap gap-1 mt-2">
              {(Array.isArray(workout.exercises) ? workout.exercises : []).slice(0, 3).map((ex, idx) => (
                <span key={idx} className="text-[9px] font-mono bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#444444] dark:text-neutral-300 px-2 py-0.5 rounded-sm">
                  {ex.name}
                </span>
              ))}
              {(Array.isArray(workout.exercises) ? workout.exercises : []).length > 3 && (
                <span className="text-[9px] font-mono text-[#777777] dark:text-neutral-500 py-0.5">
                  +{(Array.isArray(workout.exercises) ? workout.exercises : []).length - 3} more
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setActiveWorkout(workout)}
              className="flex-1 min-h-[40px] py-2 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 hover:border-[#E53935] text-[#171717] dark:text-neutral-200 hover:text-[#E53935] dark:hover:text-white rounded-xl text-xs font-bold uppercase transition-all cursor-pointer flex items-center justify-center gap-1 font-mono"
            >
              Routine Details
            </button>
            <button
              type="button"
              onClick={() => {
                const workoutExs = (Array.isArray(workout.exercises) ? workout.exercises : []).map(we => getOrCreateExercise(we.name, exercises));
                setActivePlayerSession({
                  exercises: workoutExs,
                  title: workout.name
                });
              }}
              className="flex-1 min-h-[40px] py-2 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-bold uppercase transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-xs font-mono"
            >
              <Play className="w-3.5 h-3.5 fill-white" />
              Start Routine
            </button>
          </div>
        </div>
      </div>
    );
  };

  if (!isUserPremium) {
    return (
      <div id="workout-library-gated" className="max-w-4xl mx-auto px-4 py-16 text-center">
        <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-8 sm:p-12 shadow-xl dark:shadow-2xl text-center space-y-6">
          <div className="mx-auto w-16 h-16 rounded-full bg-[#E53935]/15 border border-[#E53935]/30 flex items-center justify-center text-[#E53935]">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <span className="text-xs font-mono font-bold uppercase tracking-widest text-[#9A7B1C] dark:text-[#D4AF37]">
              Premium Exclusive Portal
            </span>
            <h2 className="text-3xl font-extrabold text-[#171717] dark:text-white tracking-tight">
              Workout Library Locked
            </h2>
            <p className="text-[#666666] dark:text-neutral-400 text-sm max-w-md mx-auto leading-relaxed">
              The full 520+ Exercise & Drills Workout Library is reserved exclusively for AlexFitnessHub Premium Athletes. Upgrade your membership to unlock instant access.
            </p>
          </div>

          <div className="pt-4 flex flex-col sm:flex-row items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => {
                localStorage.setItem("fit_attempted_view", "library");
                setView?.("pricing");
              }}
              className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-[#E53935] hover:bg-[#C62828] text-white font-bold text-sm tracking-wide shadow-lg shadow-red-950/20 dark:shadow-red-950/40 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <Crown className="w-4 h-4 text-[#D4AF37]" />
              <span>Unlock Premium Membership</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (selectedExercise) {
    return (
      <div id="exercise-technique-page" className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 text-[#171717] dark:text-white space-y-8">
        
        {/* Navigation Head Back Button */}
        <div className="flex items-center justify-between gap-2">
          <button 
            type="button"
            onClick={() => setSelectedExerciseId(null)}
            className="group flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-white dark:bg-[#18181D] hover:bg-[#F7F7F7] dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-neutral-200 text-xs font-mono font-extrabold uppercase tracking-wider transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform text-[#E53935]" />
            Back to Workout Library
          </button>

          <span className="text-[10px] font-mono uppercase bg-white dark:bg-[#121216] text-[#9A7B1C] dark:text-[#D4AF37] py-1.5 px-3 border border-[#E5E5E5] dark:border-neutral-800 rounded-full">
            KINESIOLOGY CORE PORTAL
          </span>
        </div>

        {/* Title Block Banner */}
        <div className="p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 relative overflow-hidden shadow-sm dark:shadow-xl flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="relative z-10 space-y-2">
            <span className="text-[10px] font-mono font-extrabold uppercase bg-[#E53935]/15 text-[#E53935] py-0.5 px-2.5 border border-[#E53935]/30 rounded-full">
              {selectedExercise.category}
            </span>
            <h1 className="text-3xl sm:text-4xl font-black text-[#171717] dark:text-white leading-none mt-2">
              {selectedExercise.name}
            </h1>
            <div className="flex flex-wrap items-center gap-3 pt-4 text-xs font-mono">
              <span className="text-[#666666] dark:text-neutral-400">DIFFICULTY LEVEL:</span>
              <span className={`px-2.5 py-0.5 rounded font-extrabold text-[10px] uppercase border ${
                selectedExercise.difficulty === "Beginner"
                  ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/20"
                  : selectedExercise.difficulty === "Intermediate"
                    ? "bg-blue-500/10 text-blue-500 border-blue-500/20"
                    : "bg-rose-500/10 text-rose-500 border-rose-500/20"
              }`}>
                {selectedExercise.difficulty}
              </span>
            </div>
          </div>

          {isUserPremium && (
            <button
              type="button"
              onClick={() => {
                setAddingToProgramExercise(selectedExercise);
                setSelectedTargetProgramId(customPrograms[0]?.id || "new");
                setNewProgramName("");
                setTargetProgramDay("Day 1");
                setTargetSets(3);
                setTargetReps(10);
                setTargetNotes("");
                setProgramAddSuccess(false);
              }}
              className="relative z-10 md:self-center px-5 py-3 bg-[#C0392B] hover:bg-[#A82E22] text-white text-xs font-black uppercase rounded-xl tracking-wider shadow flex items-center justify-center gap-2 transition-all cursor-pointer select-none"
            >
              <PlusCircle className="w-4 h-4 text-white" />
              Add to Workout Program
            </button>
          )}

          <div className="absolute right-0 bottom-0 top-0 w-1/3 bg-radial-gradient from-blue-500/5 to-transparent pointer-events-none opacity-50" />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* Left Column: Visual Media & Logger */}
            <div className="lg:col-span-5 space-y-6">

              {/* Start Workout Session Control & Dynamic Live stopwatch */}
              <div className="p-5 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-4 shadow-sm relative overflow-hidden">
                <div className="flex items-center justify-between">
                  <h4 className="text-[11px] font-extrabold tracking-wider text-[#666666] dark:text-neutral-400 uppercase flex items-center gap-1.5 font-mono">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ACTIVE TRAINING SESSION
                  </h4>
                  {isWorkoutSessionActive && (
                    <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-rose-500/10 border border-rose-500/20 text-rose-500 dark:text-rose-400 text-[9px] font-mono font-bold animate-pulse">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                      LIVE TRACKING
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                  <div className="space-y-0.5">
                    <span className="block text-[8px] font-mono font-bold text-[#666666] dark:text-neutral-400 uppercase tracking-widest animate-pulse">SESSION ELAPSED TIME</span>
                    <span className="text-2xl font-mono font-black text-[#171717] dark:text-white">
                      {formatSessionTime(sessionTime)}
                    </span>
                  </div>
                  
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        workoutTimer.startQuickRest(60, selectedExercise.name, 1, 3);
                      }}
                      className="px-3.5 py-3 rounded-xl text-xs font-mono font-extrabold uppercase tracking-wider transition-all select-none cursor-pointer flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white shadow-md active:scale-95"
                      title="Start a 60s rest interval in the floating overlay"
                    >
                      <Sparkles className="w-3.5 h-3.5 fill-white" />
                      <span>Start 60s Rest</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActivePlayerSession({ exercises: [selectedExercise], title: selectedExercise.name })}
                      className="px-4 py-3 rounded-xl text-xs font-mono font-extrabold uppercase tracking-wider transition-all select-none cursor-pointer flex items-center gap-1.5 bg-[#E53935] hover:bg-[#C62828] text-white shadow-md active:scale-95"
                    >
                      <Play className="w-3.5 h-3.5 fill-white" />
                      <span>Workout Player</span>
                    </button>
                  </div>
                </div>

                {sessionTime > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsWorkoutSessionActive(false);
                      setSessionTime(0);
                    }}
                    className="w-full py-2 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-neutral-700 text-[#171717] dark:text-neutral-300 rounded-xl text-[10px] font-mono font-bold uppercase tracking-widest transition-all cursor-pointer"
                  >
                    Reset Session Timer
                  </button>
                )}
              </div>
              
              <div className="p-5 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-4">
                <h4 className="text-[11px] font-extrabold tracking-wider text-[#666666] dark:text-neutral-400 uppercase flex items-center gap-1.5 font-mono">
                  <Sparkles className="w-4 h-4 text-[#E53935] animate-pulse" />
                  EXERCISE SPECIFICATION & DETAILS
                </h4>
                
                <div className="exercise-media border border-[#E5E5E5] dark:border-neutral-800">
                  <WorkoutVisual 
                    exerciseId={selectedExercise.id}
                    category={selectedExercise.category} 
                    muscleGroups={selectedExercise.muscleGroups} 
                    exerciseName={selectedExercise.name} 
                    className="w-full h-full object-contain animate-fade-in" 
                    customMediaUrl={selectedExercise.customMediaUrl}
                    customMediaType={selectedExercise.customMediaType}
                  />
                </div>
              </div>

              {/* Manually upload custom demonstration GIF */}
              {user && (user.role === "admin" || isEmailAdmin(user.email)) && (
                <CustomPerformanceUpload 
                  exercise={selectedExercise} 
                  uploadExerciseMedia={uploadExerciseMedia} 
                />
              )}

              {/* LOG COMPLETION STATE CONFORM LOGIC */}
              {user ? (
                <div className="p-6 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-4 shadow-xs">
                  <h4 className="text-xs font-bold text-[#171717] dark:text-white uppercase tracking-wider font-mono">
                    Log Workout Performance
                  </h4>

                  {logSuccess ? (
                    <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
                      <CheckCircle className="w-4 h-4 shrink-0" />
                      Form submission recorded cleanly. Sync completed with user dashboard index!
                    </div>
                  ) : (
                    <form onSubmit={handleLogCompletion} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[9px] font-bold text-[#666666] dark:text-neutral-400 uppercase font-mono mb-1.5">Target Reps</label>
                        <input
                          type="number"
                          value={loggedReps}
                          onChange={(e) => setLoggedReps(e.target.value)}
                          className="w-full text-xs p-3 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 text-[#171717] dark:text-white rounded-xl focus:outline-none focus:border-[#E53935]"
                        />
                      </div>
                      <div>
                        <label className="block text-[9px] font-bold text-[#666666] dark:text-neutral-400 uppercase font-mono mb-1.5">Target Load (KG)</label>
                        <input
                          type="number"
                          value={loggedWeight}
                          onChange={(e) => setLoggedWeight(e.target.value)}
                          className="w-full text-xs p-3 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 text-[#171717] dark:text-white rounded-xl focus:outline-none focus:border-[#E53935]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[9px] font-bold text-[#666666] dark:text-neutral-400 uppercase font-mono mb-1.5">Coaching notes and performance index</label>
                        <input
                          type="text"
                          placeholder="Felt excellent contraction. Joint movement felt completely stable."
                          value={loggedNotes}
                          onChange={(e) => setLoggedNotes(e.target.value)}
                          className="w-full text-xs p-3 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 text-[#171717] dark:text-white placeholder:text-neutral-500 rounded-xl focus:outline-none focus:border-[#E53935]"
                        />
                      </div>
                      <button
                        type="submit"
                        className="sm:col-span-2 py-3 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-bold uppercase tracking-widest font-mono flex items-center justify-center gap-1.5 shadow-sm hover:shadow transition-all cursor-pointer"
                      >
                        <PlusCircle className="w-4 h-4" />
                        Log Workout Set
                      </button>
                    </form>
                  )}
                </div>
              ) : (
                <div className="p-4 text-center rounded-3xl bg-white dark:bg-[#121216] text-xs text-[#666666] dark:text-neutral-400 border border-dashed border-[#E5E5E5] dark:border-neutral-800">
                  Please sign-in to enroll, save routines, track sets, and compile dynamic history charts.
                </div>
              )}

            </div>

            {/* Right Column: Biomechanics, Checklist, Equipment & Variations */}
            <div className="lg:col-span-7 space-y-6">

              {/* HOW TO PERFORM & TARGET MUSCLES */}
              <div className="p-6 sm:p-8 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#121216] space-y-5 shadow-xs">
                <h4 className="text-sm font-extrabold text-[#E53935] uppercase tracking-wider font-mono border-b border-[#E5E5E5] dark:border-neutral-800 pb-3 flex items-center gap-2">
                  <Compass className="w-5 h-5 text-blue-500" />
                  Kinesiological Execution Guide
                </h4>

                <div className="space-y-4 text-xs leading-relaxed">
                  {/* Starting Position */}
                  <div className="p-3 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl">
                    <span className="font-extrabold text-[#9A7B1C] dark:text-[#D4AF37] block uppercase text-[10px] font-mono tracking-wider">Starting Setup Alignment:</span>
                    <p className="text-[#444444] dark:text-neutral-300 mt-1 leading-relaxed">{selectedExercise.startingPosition}</p>
                  </div>

                  {/* Movement Execution */}
                  <div className="p-3 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl">
                    <span className="font-extrabold text-[#E53935] block uppercase text-[10px] font-mono tracking-wider">Active Range Execution:</span>
                    <p className="text-[#444444] dark:text-neutral-300 mt-1 leading-relaxed">{selectedExercise.movementExecution}</p>
                  </div>

                  {/* Finishing Position */}
                  <div className="p-3 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl">
                    <span className="font-extrabold text-purple-600 dark:text-purple-400 block uppercase text-[10px] font-mono tracking-wider">Finishing Lock & Squeeze:</span>
                    <p className="text-[#444444] dark:text-neutral-300 mt-1 leading-relaxed">{selectedExercise.finishingPosition}</p>
                  </div>

                  {/* Step-by-Step Instructions list */}
                  {(Array.isArray(selectedExercise.instructions) ? selectedExercise.instructions : (typeof selectedExercise.instructions === "string" && (selectedExercise.instructions as string).trim() ? [selectedExercise.instructions] : [])).length > 0 && (
                    <div className="p-4 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                      <span className="font-extrabold text-[#171717] dark:text-white block uppercase text-[10px] font-mono tracking-wider">Step-by-Step Technique Instructions:</span>
                      <ol className="space-y-2">
                        {(Array.isArray(selectedExercise.instructions) ? selectedExercise.instructions : [String(selectedExercise.instructions)]).map((inst, index) => (
                          <li key={`step-${selectedExercise.id}-${index}`} className="flex gap-2.5 text-xs text-[#444444] dark:text-neutral-300 leading-relaxed">
                            <span className="flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                              {index + 1}
                            </span>
                            <span>{inst}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {/* Dynamic Coaching Parameter Cards (Breathing & Target Recommendations) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Breathing instructions */}
                    {selectedExercise.breathingInstructions && (
                      <div className="p-4 bg-[#F7F7F7] dark:bg-[#18181D] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 space-y-1.5">
                        <span className="font-extrabold text-sky-600 dark:text-sky-400 block uppercase text-[10px] font-mono tracking-wider flex items-center gap-1.5">
                          <RotateCcw className="w-3.5 h-3.5" />
                          Breathing Control
                        </span>
                        <p className="text-xs text-[#444444] dark:text-neutral-300 leading-relaxed font-sans">
                          {selectedExercise.breathingInstructions}
                        </p>
                      </div>
                    )}

                    {/* Recommended Sets & Reps */}
                    {selectedExercise.recommendedSetsReps && (
                      <div className="p-4 bg-[#F7F7F7] dark:bg-[#18181D] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 space-y-1.5">
                        <span className="font-extrabold text-emerald-600 dark:text-emerald-400 block uppercase text-[10px] font-mono tracking-wider flex items-center gap-1.5">
                          <Award className="w-3.5 h-3.5" />
                          Training Metrics
                        </span>
                        <p className="text-xs text-[#171717] dark:text-white leading-relaxed font-sans font-bold">
                          {selectedExercise.recommendedSetsReps}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Exercise Benefits */}
                  {(Array.isArray(selectedExercise.benefits) ? selectedExercise.benefits : (typeof selectedExercise.benefits === "string" && (selectedExercise.benefits as string).trim() ? [selectedExercise.benefits] : [])).length > 0 && (
                    <div className="p-4 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                      <span className="font-extrabold text-[#666666] dark:text-neutral-400 block uppercase text-[10px] font-mono tracking-wider">Biomechanical Benefits:</span>
                      <ul className="space-y-1.5">
                        {(Array.isArray(selectedExercise.benefits) ? selectedExercise.benefits : [String(selectedExercise.benefits)]).map((benefit, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-xs text-[#444444] dark:text-neutral-300 leading-relaxed">
                            <span className="text-emerald-600 dark:text-emerald-400 font-extrabold mt-0.5">&#10004;</span>
                            <span>{benefit}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Training Recommendations */}
                  {selectedExercise.trainingRecommendations && (
                    <div className="p-4 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800 space-y-1.5">
                      <span className="font-extrabold text-[#666666] dark:text-neutral-400 block uppercase text-[10px] font-mono tracking-wider">Coach Training Tips:</span>
                      <p className="text-[#444444] dark:text-neutral-300 leading-relaxed font-sans">
                        {selectedExercise.trainingRecommendations}
                      </p>
                    </div>
                  )}

                  {/* Muscles Worked */}
                  <div>
                    <span className="font-extrabold text-[#666666] dark:text-neutral-400 block uppercase text-[10px] font-mono tracking-wider mb-2">Prime Target Muscle Groups:</span>
                    <div className="flex flex-wrap gap-2">
                      {(Array.isArray(selectedExercise.musclesWorked) ? selectedExercise.musclesWorked : (Array.isArray(selectedExercise.muscleGroups) ? selectedExercise.muscleGroups : [selectedExercise.category || "Full Body"])).map((muscle) => (
                        <span key={muscle} className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 text-[9px] font-extrabold px-3 py-1.5 rounded-lg uppercase font-mono">
                          {muscle}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* EQUIPMENT CHECKLIST */}
              <div className="p-6 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-4 shadow-xs">
                <h4 className="text-xs font-black tracking-wider text-[#666666] dark:text-neutral-400 uppercase font-mono">
                  EQUIPMENT SPECIFICATION
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(Array.isArray(selectedExercise.equipment) ? selectedExercise.equipment : [String(selectedExercise.equipment || "Bodyweight")]).map((eq) => (
                    <div key={eq} className="flex items-center gap-3 p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs">
                      <div className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 rounded-full p-1 border border-emerald-500/20">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-bold text-[#171717] dark:text-white uppercase text-[10px] font-mono leading-tight">{eq}</p>
                        <p className="text-[8px] text-[#666666] dark:text-neutral-400 leading-none mt-1">Verified equipment alignment</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* COMMON MISTAKES & SAFETY TIPS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                
                {/* Common Mistakes */}
                <div className="p-5 rounded-3xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-500/25">
                  <h5 className="text-xs font-bold text-rose-600 dark:text-rose-400 uppercase font-mono tracking-wider flex items-center gap-2 mb-3">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Forms to Avoid
                  </h5>
                  <ul className="space-y-2 text-xs text-[#444444] dark:text-neutral-300 leading-relaxed">
                    {(Array.isArray(selectedExercise.commonMistakes) ? selectedExercise.commonMistakes : ["Avoid hyperextension or jerky movements"]).map((mistake, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="shrink-0 text-rose-600 dark:text-rose-400 font-extrabold">&#10006;</span>
                        <span>{mistake}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Safety Tips */}
                <div className="p-5 rounded-3xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-500/25">
                  <h5 className="text-xs font-bold text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono tracking-wider flex items-center gap-2 mb-3">
                    <Shield className="w-4 h-4 shrink-0" />
                    Safety Callouts
                  </h5>
                  <ul className="space-y-2 text-xs text-[#444444] dark:text-neutral-300 leading-relaxed">
                    {(Array.isArray(selectedExercise.safetyTips) ? selectedExercise.safetyTips : ["Maintain a neutral spine and controlled breathing"]).map((tip, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <span className="shrink-0 text-[#9A7B1C] dark:text-[#D4AF37] font-extrabold">&#10004;</span>
                        <span>{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>

              </div>

              {/* EXERCISE VARIATIONS */}
              <div className="p-6 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-4 shadow-xs">
                <h5 className="text-xs font-black text-[#666666] dark:text-neutral-400 uppercase tracking-widest font-mono border-b border-[#E5E5E5] dark:border-neutral-800 pb-2">
                  Clinical Training Variations
                </h5>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs font-sans">
                  <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                    <span className="block text-[8px] font-bold uppercase tracking-wider text-[#666666] dark:text-neutral-400 font-mono">Alternative Swaps</span>
                    <p className="text-[#171717] dark:text-white font-bold mt-1.5 leading-snug">
                      {Array.isArray(selectedExercise.alternativeExercises) ? selectedExercise.alternativeExercises.join(" / ") : "Standard swaps apply"}
                    </p>
                  </div>

                  <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                    <span className="block text-[8px] font-bold uppercase tracking-wider text-[#666666] dark:text-neutral-400 font-mono">Advanced Progression</span>
                    <p className="text-[#171717] dark:text-white font-bold mt-1.5 leading-snug">
                      {Array.isArray(selectedExercise.progressionVariations) ? selectedExercise.progressionVariations.join(" / ") : "High density loads"}
                    </p>
                  </div>

                  <div className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                    <span className="block text-[8px] font-bold uppercase tracking-wider text-[#666666] dark:text-neutral-400 font-mono">Regression Options</span>
                    <p className="text-[#171717] dark:text-white font-bold mt-1.5 leading-snug">
                      {Array.isArray(selectedExercise.regressionVariations) ? selectedExercise.regressionVariations.join(" / ") : "Knee assisted splits"}
                    </p>
                  </div>
                </div>
              </div>

              {/* RELATED WORKOUTS */}
              {relatedExercises.length > 0 && (
                <div className="p-6 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-4 shadow-xs">
                  <h5 className="text-xs font-black text-[#171717] dark:text-white uppercase tracking-widest font-mono border-b border-[#E5E5E5] dark:border-neutral-800 pb-2 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#E53935]" />
                    Related Workouts
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {relatedExercises.map((ex, idx) => (
                      <button
                        type="button"
                        key={`${ex.id}-${idx}`}
                        onClick={() => {
                          setSelectedExerciseId(ex.id);
                        }}
                        className="text-left p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50 hover:shadow-md transition-all group flex flex-col justify-between h-36 cursor-pointer"
                      >
                        <div className="space-y-1">
                          <span className={`px-2 py-0.5 rounded-full text-[8px] font-mono font-bold uppercase border ${
                            ex.difficulty === "Beginner"
                              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                              : ex.difficulty === "Intermediate"
                                ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20"
                                : "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20"
                          }`}>
                            {ex.difficulty}
                          </span>
                          <p className="text-[#171717] dark:text-white font-extrabold text-xs line-clamp-2 leading-snug group-hover:text-[#E53935] transition-colors mt-1">
                            {ex.name}
                          </p>
                        </div>
                        <div className="flex items-center justify-between text-[9px] font-mono text-[#666666] dark:text-neutral-400 mt-2 pt-2 border-t border-[#E5E5E5] dark:border-neutral-800 w-full">
                          <span className="line-clamp-1">{Array.isArray(ex.equipment) ? (ex.equipment[0] || "No Equipment") : String(ex.equipment || "No Equipment")}</span>
                          <span className="text-[#E53935] font-bold group-hover:translate-x-1 transition-transform">&#10142;</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

            </div>

          </div>

      </div>
    );
  }

  if (activePlayerSession) {
    return (
      <WorkoutPlayer
        exercises={activePlayerSession.exercises}
        sessionTitle={activePlayerSession.title}
        onClose={() => setActivePlayerSession(null)}
        onComplete={(calories, minutes) => {
          logWorkoutCompletion(
            activePlayerSession.exercises[0]?.id || "session",
            3, // reps
            12, // weight
            `Completed clinical workout player session: ${activePlayerSession.title}. Burnt ${calories} kcal in ${minutes} mins.`
          );
          setCelebrationModalData({
            isOpen: true,
            programId: "workout_library",
            programName: activePlayerSession.title || "Workout Library Session",
            completedDay: 1,
            totalDays: 30,
            streakCount: 1,
            caloriesBurned: calories || 320,
            exercisesCompletedCount: activePlayerSession.exercises.length || 6
          });
          setActivePlayerSession(null);
          setLogSuccess(true);
        }}
      />
    );
  }

  return (
    <div id="workout-library-root" className="w-full max-w-full min-h-screen relative text-[#171717] dark:text-white bg-transparent transition-colors duration-200 overflow-x-hidden">
      <GymPageBackdrop />
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 w-full max-w-full min-w-0">
      
      {/* Real-time Click Loading Overlay Simulation */}
      {isLiveLoading && (
        <div className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-black/85 backdrop-blur-[2px]">
          <div className="flex flex-col items-center gap-4">
            <div className="h-12 w-12 animate-spin rounded-full border-4 border-[#E53935] border-t-transparent" />
            <span className="font-sans font-black text-xs uppercase tracking-widest text-[#E53935] animate-pulse">
              {liveLoadingText}
            </span>
            <span className="text-[10px] text-neutral-300 font-mono tracking-wider">LIVE ALEXFITNESSHUB SYNC</span>
          </div>
        </div>
      )}

      {/* 1. HEADER TITLE SECTION */}
      {!activeWorkout && !activeExercise && (
        <PageHero
          title="Workout Library"
          subtitle="Verified Kinesiology Engine"
          description="Explore hundreds of compound and isolation exercises with step-by-step clinical instructions, kinesiologist tutorials, and proper target technique tracking. Active database is fully calibrated for optimal physique transformation."
          imageUrl="https://cdn.muscleandstrength.com/sites/all/themes/mnsnew/images/taxonomy/exercises/mechanics/compound.jpg"
          category="PHYSIQUE TRANSFORMATION"
        />
      )}

      {activeExercise ? (
        /* ==========================================
           1. DEDICATED EXERCISE DETAILS PAGE
           ========================================== */
        <div id="exercise-details-page" className="space-y-8 text-left">
          {/* Breadcrumb / Navigation bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E5E5E5] dark:border-neutral-800">
            <button
              type="button"
              onClick={() => setActiveExercise(null)}
              className="flex items-center gap-2 min-h-[42px] px-4 py-2 text-xs font-bold font-mono uppercase text-[#171717] dark:text-neutral-300 hover:text-[#E53935] dark:hover:text-white bg-white dark:bg-[#18181D] hover:bg-[#F7F7F7] dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-neutral-800 rounded-xl transition-all cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 text-[#E53935]" />
              Back to Workout
            </button>
            <button
              type="button"
              onClick={() => setActivePlayerSession({ exercises: [activeExercise], title: activeExercise.name })}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-white" />
              <span>Start Guided Player</span>
            </button>
          </div>

          {/* Title & Category Hero Banner */}
          <div className="space-y-2">
            <span className="text-xs font-black uppercase tracking-widest text-[#9A7B1C] dark:text-[#D4AF37] bg-white dark:bg-[#18181D] py-1 px-3 border border-[#E5E5E5] dark:border-neutral-800 rounded-full font-mono inline-block">
              {activeExercise.category}
            </span>
            <h1 className="text-3xl sm:text-4xl font-black text-[#171717] dark:text-white uppercase tracking-tight font-mono">
              {activeExercise.name}
            </h1>
            <p className="text-sm text-[#666666] dark:text-neutral-400 max-w-3xl leading-relaxed">
              {activeExercise.description}
            </p>
          </div>

          {/* Core Body Section with Large GIF and Detailed Side Panel */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Left 7 columns: Moving GIF Loop */}
            <div className="lg:col-span-7 space-y-4">
              <div className="relative exercise-media border border-neutral-800 shadow-2xl">
                <UnifiedExerciseMedia
                  exerciseId={activeExercise.id}
                  exerciseName={activeExercise.name}
                  mediaUrl={activeExercise.customMediaUrl}
                  className="w-full h-full object-contain workout-gif-display"
                />
                <div className="absolute top-4 left-4 bg-black/80 backdrop-blur-xs border border-neutral-700 px-3 py-1.5 rounded-xl text-xs font-mono font-bold text-white flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#E53935] fill-[#E53935] animate-pulse" />
                  HD Biomechanical Demonstration Loop
                </div>
              </div>

              {(() => {
                const detailFormInstructions = resolveExerciseFormInstructions(activeExercise, exercises);
                if (!detailFormInstructions) return null;
                return (
                  <div className="p-5 rounded-2xl bg-white dark:bg-black border border-[#E5E5E5] dark:border-neutral-800 border-l-4 border-l-[#D32F2F] shadow-xs space-y-2">
                    <h4 className="text-xs font-black text-[#E53935] uppercase tracking-widest font-mono">
                      {PUBLIC_INSTRUCTIONS_HEADING}
                    </h4>
                    <p className="text-xs sm:text-sm text-[#171717] dark:text-white leading-relaxed whitespace-pre-line break-words font-medium">
                      {detailFormInstructions}
                    </p>
                  </div>
                );
              })()}

              {/* 11 parameters in detail cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-5 rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 shadow-xs">
                  <h4 className="text-xs font-black text-[#171717] dark:text-white uppercase tracking-wide mb-2 flex items-center gap-1.5 font-mono">
                    <Shield className="w-4 h-4 text-[#E53935]" />
                    Starting Position
                  </h4>
                  <p className="text-xs text-[#444444] dark:text-neutral-300 leading-relaxed">
                    {activeExercise.startingPosition}
                  </p>
                </div>
                <div className="p-5 rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 shadow-xs">
                  <h4 className="text-xs font-black text-[#171717] dark:text-white uppercase tracking-wide mb-2 flex items-center gap-1.5 font-mono">
                    <Activity className="w-4 h-4 text-[#E53935]" />
                    Movement Execution
                  </h4>
                  <p className="text-xs text-[#444444] dark:text-neutral-300 leading-relaxed">
                    {activeExercise.movementExecution}
                  </p>
                </div>
                <div className="p-5 rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 shadow-xs">
                  <h4 className="text-xs font-black text-[#171717] dark:text-white uppercase tracking-wide mb-2 flex items-center gap-1.5 font-mono">
                    <CheckCircle className="w-4 h-4 text-[#E53935]" />
                    Finishing Position
                  </h4>
                  <p className="text-xs text-[#444444] dark:text-neutral-300 leading-relaxed">
                    {activeExercise.finishingPosition}
                  </p>
                </div>
                <div className="p-5 rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 shadow-xs">
                  <h4 className="text-xs font-black text-[#171717] dark:text-white uppercase tracking-wide mb-2 flex items-center gap-1.5 font-mono">
                    <Sparkles className="w-4 h-4 text-[#9A7B1C] dark:text-[#D4AF37]" />
                    Breathing Instructions
                  </h4>
                  <p className="text-xs text-[#444444] dark:text-neutral-300 leading-relaxed">
                    {activeExercise.breathingInstructions}
                  </p>
                </div>
              </div>
            </div>

            {/* Right 5 columns: Meta details parameters */}
            <div className="lg:col-span-5 space-y-6">
              <div className="p-6 rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 shadow-xs space-y-6">
                <h3 className="text-sm font-black uppercase tracking-wider text-[#171717] dark:text-white border-b border-[#E5E5E5] dark:border-neutral-800 pb-2 font-mono">
                  Target Kinesiology Stats
                </h3>

                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-mono tracking-wider text-[#666666] dark:text-neutral-400 block mb-0.5">Primary Muscle</span>
                    <span className="font-bold text-[#171717] dark:text-white capitalize">
                      {(Array.isArray(activeExercise.muscleGroups) && activeExercise.muscleGroups[0]) ||
                        (Array.isArray(activeExercise.musclesWorked) && activeExercise.musclesWorked[0]) ||
                        activeExercise.category ||
                        "Full Body"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-mono tracking-wider text-[#666666] dark:text-neutral-400 block mb-0.5">Secondary Muscles</span>
                    <span className="font-bold text-[#171717] dark:text-white capitalize">
                      {(Array.isArray(activeExercise.muscleGroups) ? activeExercise.muscleGroups.slice(1).join(", ") : "") || "None"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-mono tracking-wider text-[#666666] dark:text-neutral-400 block mb-0.5">Equipment</span>
                    <span className="font-bold text-[#171717] dark:text-white">
                      {Array.isArray(activeExercise.equipment) ? (activeExercise.equipment.join(", ") || "Bodyweight") : String(activeExercise.equipment || "Bodyweight")}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-mono tracking-wider text-[#666666] dark:text-neutral-400 block mb-0.5">Difficulty</span>
                    <span className="font-bold text-[#171717] dark:text-white">{activeExercise.difficulty}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-mono tracking-wider text-[#666666] dark:text-neutral-400 block mb-0.5">Sets / Reps Rec</span>
                    <span className="font-bold text-[#E53935]">{activeExercise.recommendedSetsReps || "3 Sets x 12 Reps"}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-mono tracking-wider text-[#666666] dark:text-neutral-400 block mb-0.5">Rest Interval</span>
                    <span className="font-bold text-[#171717] dark:text-white">{activeExercise.restTime || "60s"}</span>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                  <h4 className="text-xs font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase tracking-wide font-mono">
                    Trainer Pro-Tips
                  </h4>
                  <div className="p-4 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs italic text-[#444444] dark:text-neutral-300 leading-relaxed">
                    &ldquo;{activeExercise.trainerTips}&rdquo;
                  </div>
                </div>

                {/* Save / Bookmark Button */}
                <button
                  type="button"
                  onClick={() => {
                    triggerLiveLoad("Updating saved collection...", 300, () => toggleSaveWorkout(activeExercise.id));
                  }}
                  className={`w-full py-3 rounded-xl text-xs font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    savedWorkouts.includes(activeExercise.id)
                      ? "bg-[#E53935] text-white hover:bg-[#C62828]"
                      : "bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E53935]/50 text-[#E53935] hover:bg-[#E53935]/15"
                  }`}
                >
                  <Shield className="w-4 h-4" />
                  {savedWorkouts.includes(activeExercise.id) ? "Bookmarked (Click to Remove)" : "Bookmark Exercise"}
                </button>
              </div>
            </div>
          </div>

          {/* Section 2: Instructions, Common Mistakes & Alternative Exercises */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {/* 1. Instructions List */}
            <div className="p-6 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-4">
              <h3 className="text-sm font-black uppercase tracking-wider text-[#171717] dark:text-white border-b border-[#E5E5E5] dark:border-neutral-800 pb-2 flex items-center gap-1.5 font-mono">
                <Clipboard className="w-4 h-4 text-[#E53935]" />
                Clinical Execution Instructions
              </h3>
              <ol className="space-y-3 text-xs text-[#444444] dark:text-neutral-300 list-decimal pl-4 leading-relaxed">
                {(Array.isArray(activeExercise.instructions)
                  ? activeExercise.instructions
                  : (typeof activeExercise.instructions === "string" && (activeExercise.instructions as string).trim()
                      ? [activeExercise.instructions]
                      : ["Execute movement with deliberate tempo and controlled breathing."])
                ).map((inst: string, idx: number) => (
                  <li key={idx} className="pl-1">
                    {inst}
                  </li>
                ))}
              </ol>
            </div>

            {/* 2. Common Mistakes & Safety */}
            <div className="p-6 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-4">
              <h3 className="text-sm font-black uppercase tracking-wider text-[#171717] dark:text-white border-b border-[#E5E5E5] dark:border-neutral-800 pb-2 flex items-center gap-1.5 font-mono">
                <AlertTriangle className="w-4 h-4 text-rose-500 dark:text-rose-400" />
                Common Biomechanical Mistakes
              </h3>
              <ul className="space-y-3 text-xs text-[#444444] dark:text-neutral-300 list-disc pl-4 leading-relaxed">
                {(Array.isArray(activeExercise.commonMistakes) ? activeExercise.commonMistakes : []).map((mistake: string, idx: number) => (
                  <li key={idx} className="pl-1 text-[#444444] dark:text-neutral-300">
                    <span className="font-bold text-rose-600 dark:text-rose-400">Don&apos;t: </span>{mistake}
                  </li>
                ))}
              </ul>
              <div className="pt-3 border-t border-[#E5E5E5] dark:border-neutral-800 text-[11px] text-[#666666] dark:text-neutral-400 italic">
                <span className="font-bold text-[#9A7B1C] dark:text-[#D4AF37] not-italic block mb-1 font-mono">Safety Note:</span>
                {activeExercise.safetyNotes}
              </div>
            </div>

            {/* 3. Clinical Benefits */}
            <div className="p-6 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-4">
              <h3 className="text-sm font-black uppercase tracking-wider text-[#171717] dark:text-white border-b border-[#E5E5E5] dark:border-neutral-800 pb-2 flex items-center gap-1.5 font-mono">
                <Award className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Physique & Strength Benefits
              </h3>
              <ul className="space-y-3 text-xs text-[#444444] dark:text-neutral-300 list-disc pl-4 leading-relaxed">
                {Array.isArray(activeExercise.benefits) && activeExercise.benefits.length > 0 ? activeExercise.benefits.map((benefit: string, idx: number) => (
                  <li key={idx} className="pl-1">
                    {benefit}
                  </li>
                )) : (
                  <>
                    <li>Maximizes target muscle fiber mechanical tension.</li>
                    <li>Improves joint range of motion and overall structural stability.</li>
                    <li>Sustains robust caloric burn and post-workout metabolism.</li>
                  </>
                )}
              </ul>
              <div className="pt-3 border-t border-[#E5E5E5] dark:border-neutral-800 text-[11px]">
                <span className="font-bold text-[#171717] dark:text-white block mb-1 font-mono">Alternative Exercises:</span>
                <span className="text-[#666666] dark:text-neutral-400">{Array.isArray(activeExercise.alternativeExercises) ? activeExercise.alternativeExercises.join(", ") : "Standard swaps apply"}</span>
              </div>
            </div>
          </div>
        </div>
      ) : activeWorkout ? (
        /* ==========================================
           2. DEDICATED WORKOUT DETAILS PAGE
           ========================================== */
        <div id="workout-details-page" className="space-y-6 text-left max-w-4xl mx-auto">
          {/* Breadcrumbs / Back button */}
          <div className="flex items-center justify-between pb-4 border-b border-[#E5E5E5] dark:border-neutral-800">
            <button
              type="button"
              onClick={() => setActiveWorkout(null)}
              className="flex items-center gap-1.5 text-xs font-bold text-[#444444] dark:text-neutral-300 hover:text-[#E53935] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Workouts
            </button>
            <span className="text-xs font-bold text-[#9A7B1C] dark:text-[#D4AF37]">
              Single Workout
            </span>
          </div>

          {/* Simple Header */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
              <span className="text-[#E53935] font-black uppercase tracking-wider">
                {activeWorkout.difficulty}
              </span>
              <span className="text-[#999999] dark:text-neutral-600">•</span>
              <span className="text-[#444444] dark:text-neutral-300 uppercase font-bold">
                {activeWorkout.targetMuscle}
              </span>
              <span className="text-[#999999] dark:text-neutral-600">•</span>
              {(() => {
                const durInfo = calculateWorkoutDuration(activeWorkout);
                return (
                  <span className="text-[#171717] dark:text-neutral-200 uppercase font-bold flex items-center gap-1" title={durInfo.calculationSummary}>
                    <Clock className="w-3.5 h-3.5 text-[#E53935]" />
                    <span>{durInfo.formatted}</span>
                    {durInfo.totalSets > 0 && (
                      <span className="text-[#666666] dark:text-neutral-400 font-normal">({durInfo.totalSets} Sets)</span>
                    )}
                  </span>
                );
              })()}
            </div>

            <h1 className="text-3xl sm:text-4xl font-black text-[#171717] dark:text-white uppercase tracking-tight font-sans">
              {activeWorkout.name}
            </h1>

            {/* Simple Hero Image */}
            {resolveAdminMediaUrl(activeWorkout.imageUrl) ? (
              <div className="w-full aspect-video sm:aspect-[16/8] rounded-2xl overflow-hidden border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#121216]">
                <img
                  src={resolveAdminMediaUrl(activeWorkout.imageUrl)}
                  alt={activeWorkout.name}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
              </div>
            ) : null}

            <p className="text-sm sm:text-base text-[#444444] dark:text-neutral-300 leading-relaxed font-sans pt-2">
              {activeWorkout.description}
            </p>
          </div>

          {/* Start Live Workout Action Header */}
          <div className="p-5 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="space-y-1 text-center sm:text-left">
              <h3 className="text-sm font-bold text-[#E53935] uppercase tracking-wide font-sans">Ready to begin this routine?</h3>
              <p className="text-xs text-[#666666] dark:text-neutral-400">Track and log your active metrics using the integrated live workout player.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                const workoutExs = (Array.isArray(activeWorkout.exercises) ? activeWorkout.exercises : []).map((we: any) => getOrCreateExercise(we.name, exercises));
                setActivePlayerSession({
                  exercises: workoutExs,
                  title: activeWorkout.name
                });
              }}
              className="px-6 py-3 bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-bold uppercase tracking-wider rounded-xl font-mono flex items-center gap-2 transition-all shadow-xs cursor-pointer"
            >
              <Play className="w-4 h-4 fill-white" />
              Start Live Workout
            </button>
          </div>

          {/* Exercise List */}
          <div className="pt-4 space-y-6">
            <h2 className="text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white border-b border-[#E5E5E5] dark:border-neutral-800 pb-3 font-sans">
              Exercise List
            </h2>

            {(() => {
              const workoutEntries = (Array.isArray(activeWorkout.exercises) ? activeWorkout.exercises : []).map(
                (workoutEx: any, index: number) => {
                  const exDetail = getOrCreateExercise(workoutEx.name, exercises);
                  const stableKey =
                    exDetail?.id ||
                    workoutEx.id ||
                    `active-workout-${activeWorkout.id}-${workoutEx.name}-${index}`;
                  const playerItem: SequentialWorkoutExercise & {
                    exDetail: Exercise;
                    equipmentText: string;
                  } = {
                    id: stableKey,
                    name: exDetail.name,
                    mediaUrl: exDetail.customMediaUrl,
                    muscleGroups:
                      Array.isArray(exDetail.muscleGroups) && exDetail.muscleGroups.length > 0
                        ? exDetail.muscleGroups
                        : Array.isArray(exDetail.musclesWorked) && exDetail.musclesWorked.length > 0
                        ? exDetail.musclesWorked
                        : activeWorkout.targetMuscle
                        ? [activeWorkout.targetMuscle]
                        : undefined,
                    sets: workoutEx.sets || "2–3",
                    reps: workoutEx.reps || "12",
                    rest: workoutEx.rest || "30 Seconds",
                    instructions: exDetail.instructions,
                    formInstructions:
                      sanitizeFormInstructions(workoutEx.formInstructions) ||
                      resolveExerciseFormInstructions(exDetail, exercises),
                    tip: exDetail.trainerTips?.[0],
                    exDetail,
                    equipmentText: Array.isArray(exDetail.equipment)
                      ? exDetail.equipment.join(", ")
                      : String(exDetail.equipment || "No Equipment")
                  };
                  return playerItem;
                }
              );

              return (
                <SequentialWorkoutPlayer
                  workoutKey={`library-workout-${activeWorkout.id}`}
                  workoutTitle={activeWorkout.name}
                  subtitle={`${activeWorkout.difficulty} • ${activeWorkout.targetMuscle}`}
                  exercises={workoutEntries}
                  renderHeaderActions={(ex) => (
                    <button
                      type="button"
                      onClick={() => setActiveExercise(ex.exDetail)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#E5E5E5] dark:border-neutral-700 bg-[#F7F7F7] dark:bg-neutral-900 hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 text-[#171717] dark:text-white text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer touch-manipulation"
                    >
                      <span>View Details</span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#E53935]" />
                    </button>
                  )}
                  renderExtraDetails={(ex) => (
                    <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-neutral-900/60 border border-[#E5E5E5] dark:border-neutral-800 text-xs flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#666666] dark:text-neutral-400">
                        Equipment
                      </span>
                      <span className="text-xs font-bold uppercase text-[#171717] dark:text-neutral-100">
                        {ex.equipmentText}
                      </span>
                    </div>
                  )}
                />
              );
            })()}
          </div>
        </div>
      ) : (
        <>
          {/* 1.5 PREMIUM TABS SEGMENT SELECTOR */}
          <div id="premium-tabs-bar" className="flex flex-wrap items-center gap-2 mb-8 p-1.5 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl shadow-xs">
        <button
          type="button"
          onClick={() => {
            setActiveBrowseTab("bodyparts");
            setSelectedCategory("All");
          }}
          className={`flex-1 min-w-[130px] min-h-[44px] py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer select-none ${
            activeBrowseTab === "bodyparts"
              ? "bg-[#E53935] text-white shadow-md font-extrabold"
              : "text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"
          }`}
        >
          <Dumbbell className="w-4 h-4" />
          <span>Body Parts</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveBrowseTab("cardio");
            setSelectedCategory("Cardio");
          }}
          className={`flex-1 min-w-[130px] min-h-[44px] py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer select-none ${
            activeBrowseTab === "cardio"
              ? "bg-[#E53935] text-white shadow-md font-extrabold"
              : "text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>Cardio</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveBrowseTab("mobility");
            setSelectedCategory("Mobility");
          }}
          className={`flex-1 min-w-[130px] min-h-[44px] py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer select-none ${
            activeBrowseTab === "mobility"
              ? "bg-[#E53935] text-white shadow-md font-extrabold"
              : "text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"
          }`}
        >
          <Compass className="w-4 h-4" />
          <span>Mobility</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveBrowseTab("programs");
            setSelectedCategory("All");
          }}
          className={`flex-1 min-w-[130px] min-h-[44px] py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer select-none ${
            activeBrowseTab === "programs"
              ? "bg-[#E53935] text-white shadow-md font-extrabold"
              : "text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"
          }`}
        >
          <Award className="w-4 h-4" />
          <span>Workout Programs</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveBrowseTab("all");
            setSelectedCategory("All");
          }}
          className={`flex-1 min-w-[130px] min-h-[44px] py-3 px-4 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer select-none ${
            activeBrowseTab === "all"
              ? "bg-[#E53935] text-white shadow-md font-extrabold"
              : "text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>All Exercises</span>
        </button>
      </div>

      {/* 2. INSTANT SEARCH ENGINE BAR */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 mb-3">
        {/* Search input field */}
        <div className="md:col-span-8 relative">
          <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-[#E53935]">
            <Search className="w-4 h-4 text-[#E53935]" />
          </span>
          <input
            type="text"
            placeholder="Search workouts or exercises by name or muscle group (e.g. Chest, Squat, Annihilator)..."
            value={searchQuery}
            onChange={(e) => {
              const val = e.target.value;
              setSearchQuery(val);
              if (val) {
                setActiveBrowseTab("all");
              }
              if (val.toLowerCase().includes("weight") || val.toLowerCase().includes("loss")) {
                setActiveSearchTab("mealplans");
              } else {
                setActiveSearchTab("all");
              }
            }}
            className="w-full min-h-[44px] pl-10 pr-10 py-3 bg-white dark:bg-[#121216] text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-neutral-800 rounded-xl text-xs focus:outline-none focus:border-[#E53935] placeholder:text-[#8E8E93] dark:placeholder:text-neutral-500 font-bold tracking-wide shadow-xs transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute inset-y-0 right-0 flex items-center pr-3 text-[#666666] dark:text-neutral-400 hover:text-[#E53935] cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Filters Toggle Button */}
        <div className="md:col-span-4">
          <button
            type="button"
            onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
            className={`w-full min-h-[44px] py-3 px-4 border rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer ${
              showAdvancedFilters || activeFiltersCount > 0
                ? "bg-[#E53935] border-[#E53935] text-white"
                : "bg-white dark:bg-[#121216] border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/60 text-[#171717] dark:text-white"
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Advanced Filters</span>
            {activeFiltersCount > 0 && (
              <span className={`flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-bold ${showAdvancedFilters || activeFiltersCount > 0 ? "bg-black/30 text-white" : "bg-[#E53935] text-white"}`}>
                {activeFiltersCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* 3. HOME (NO EQUIPMENT) vs. GYM (BARBELL/DUMBBELL REQUIRED) FILTERING UI COMPONENT */}
      <div className="mb-4 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-3 sm:p-4 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#E53935]/15 text-[#E53935] flex items-center justify-center shrink-0 border border-[#E53935]/30">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white font-sans">
                Program Environment Filter
              </span>
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase ${
                selectedEnvironment === "home" 
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30" 
                  : selectedEnvironment === "gym" 
                  ? "bg-[#E53935]/15 text-[#E53935] border border-[#E53935]/30" 
                  : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#525252] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-700"
              }`}>
                {selectedEnvironment === "all" ? "All Formats" : selectedEnvironment === "home" ? "100% Zero Equipment" : "Barbell & Dumbbell Required"}
              </span>
            </div>
            <p className="text-[11px] text-[#666666] dark:text-neutral-400 font-medium mt-0.5">
              Select your training setup: bodyweight home workouts vs. barbell/dumbbell gym routines.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 p-1.5 rounded-xl self-start md:self-auto shrink-0 w-full sm:w-auto overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              triggerLiveLoad("Displaying all workouts...", 200, () => setSelectedEnvironment("all"));
            }}
            className={`flex-1 sm:flex-initial min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              selectedEnvironment === "all"
                ? "bg-white dark:bg-[#18181D] text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-neutral-700 shadow-xs"
                : "text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>All ({filteredExercises.length + filteredWorkouts.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerLiveLoad("Filtering for Home (zero equipment)...", 200, () => setSelectedEnvironment("home"));
            }}
            className={`flex-1 sm:flex-initial min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              selectedEnvironment === "home"
                ? "bg-emerald-600 text-white shadow-xs"
                : "text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10"
            }`}
            title="Home Workouts: Strictly zero equipment & bodyweight drills only. Barbells and dumbbells excluded."
          >
            <Home className="w-3.5 h-3.5" />
            <span>Home (No Equipment)</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerLiveLoad("Filtering for Gym (barbell & dumbbell)...", 200, () => setSelectedEnvironment("gym"));
            }}
            className={`flex-1 sm:flex-initial min-h-[38px] px-3.5 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
              selectedEnvironment === "gym"
                ? "bg-[#E53935] text-white shadow-xs"
                : "text-[#E53935] hover:bg-[#E53935]/10"
            }`}
            title="Gym Workouts: Requires barbells, dumbbells, cables, or gym machinery."
          >
            <Dumbbell className="w-3.5 h-3.5" />
            <span>Gym (Barbell/Dumbbell Required)</span>
          </button>
        </div>
      </div>

      {/* Quick Muscle Group Real-Time Filter Pills */}
      <div className="mb-4 flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        <span className="text-[10px] font-bold text-[#666666] dark:text-neutral-400 uppercase tracking-wider font-mono whitespace-nowrap flex items-center gap-1 mr-1">
          <Dumbbell className="w-3.5 h-3.5 text-[#E53935]" />
          Target Muscle:
        </span>
        {[
          { label: "All Muscles", value: "All" },
          { label: "Chest", value: "Chest" },
          { label: "Back", value: "Back" },
          { label: "Shoulders", value: "Shoulders" },
          { label: "Arms (Bi/Tri/Forearm)", value: "Arms" },
          { label: "Legs", value: "Legs" },
          { label: "Glutes", value: "Glutes" },
          { label: "Abs and Core", value: "Core" },
          { label: "Full Body", value: "Full Body" },
          { label: "Cardio", value: "Cardio" }
        ].map((muscle) => {
          const isSelected = selectedMuscleGroup.toLowerCase() === muscle.value.toLowerCase() || (muscle.value === "All" && selectedMuscleGroup === "All");
          return (
            <button
              key={muscle.value}
              type="button"
              onClick={() => {
                setSelectedMuscleGroup(muscle.value);
                if (muscle.value !== "All") {
                  setActiveBrowseTab("all");
                  setActiveSearchTab("all");
                }
              }}
              className={`min-h-[36px] px-3 py-1 rounded-full text-xs font-bold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1 ${
                isSelected
                  ? "bg-[#E53935] text-white shadow-xs"
                  : "bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#525252] dark:text-neutral-300 hover:border-[#E53935]/60 hover:text-[#171717] dark:hover:text-white"
              }`}
            >
              {muscle.label}
              {isSelected && muscle.value !== "All" && (
                <span className="ml-1 text-[10px] opacity-90">✓</span>
              )}
            </button>
          );
        })}
        {selectedMuscleGroup !== "All" && (
          <button
            type="button"
            onClick={() => setSelectedMuscleGroup("All")}
            className="text-[11px] font-bold text-[#E53935] hover:underline whitespace-nowrap ml-1 cursor-pointer"
          >
            Clear Muscle Filter
          </button>
        )}
      </div>

      {/* Advanced Filter Panel Dropdown */}
      {showAdvancedFilters && (
        <div className="p-5 mb-6 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#121216] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-fade-in shadow-sm">
          
          {/* Training Category */}
          <div className="space-y-1">
            <label className="block text-[10px] font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono tracking-wider">Training Category</label>
            <select
              value={selectedCategory}
              onChange={(e) => {
                const val = e.target.value;
                triggerLiveLoad(`Sorting exercises for ${val}...`, 300, () => setSelectedCategory(val));
              }}
              className="w-full min-h-[42px] p-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] transition-colors cursor-pointer"
            >
              <option value="All">All Body Parts & Categories</option>
              {categoriesList.filter(c => c !== "All").map(cat => (
                <option key={cat} value={cat}>{cat} Routines</option>
              ))}
            </select>
          </div>

          {/* Muscle Group */}
          <div className="space-y-1">
            <label className="block text-[10px] font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono tracking-wider">Muscle Group</label>
            <select
              value={selectedMuscleGroup}
              onChange={(e) => {
                const val = e.target.value;
                triggerLiveLoad(`Isolating ${val} fibers...`, 300, () => setSelectedMuscleGroup(val));
              }}
              className="w-full min-h-[42px] p-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] transition-colors cursor-pointer"
            >
              <option value="All">All Muscle Groups</option>
              {muscleGroupsList.filter(m => m !== "All").map(muscle => (
                <option key={muscle} value={muscle}>{muscle}</option>
              ))}
            </select>
          </div>

          {/* Equipment */}
          <div className="space-y-1">
            <label className="block text-[10px] font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono tracking-wider">Equipment</label>
            <select
              value={selectedEquipment}
              onChange={(e) => {
                const val = e.target.value;
                triggerLiveLoad(`Filtering for ${val}...`, 300, () => setSelectedEquipment(val));
              }}
              className="w-full min-h-[42px] p-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] transition-colors cursor-pointer"
            >
              <option value="All">All Equipment</option>
              {equipmentList.filter(eq => eq !== "All").map(eq => (
                <option key={eq} value={eq}>{eq}</option>
              ))}
            </select>
          </div>

          {/* Difficulty Level */}
          <div className="space-y-1">
            <label className="block text-[10px] font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono tracking-wider">Difficulty Level</label>
            <select
              value={selectedDifficulty}
              onChange={(e) => {
                const val = e.target.value;
                triggerLiveLoad(`Filtering for ${val} levels...`, 300, () => setSelectedDifficulty(val));
              }}
              className="w-full min-h-[42px] p-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] transition-colors cursor-pointer"
            >
              <option value="All">All Difficulties</option>
              <option value="Beginner">Beginner Level</option>
              <option value="Intermediate">Intermediate Level</option>
              <option value="Advanced">Advanced Level</option>
            </select>
          </div>

          {/* Available Programs */}
          <div className="space-y-1">
            <label className="block text-[10px] font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono tracking-wider">Available Programs</label>
            <select
              defaultValue=""
              onChange={(e) => {
                const val = e.target.value;
                if (val && setView) {
                  setView(val);
                }
              }}
              className="w-full min-h-[42px] p-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] transition-colors cursor-pointer"
            >
              <option value="">Jump to a Program...</option>
              <option value="90-day-challenge">90 Days Immortal Challenge</option>
              <option value="home-workout-challenge">180 Day Home Workout</option>
              <option value="belly-fat-shred">5-Month Belly Fat Shred</option>
              <option value="women-confidence">Women's Confidence Program</option>
              <option value="lifestyle-academy">Lifestyle Fitness Academy</option>
              <option value="daily-plan">My Daily Plan</option>
            </select>
          </div>

          {/* Environment (Home vs Gym) */}
          <div className="space-y-1">
            <label className="block text-[10px] font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono tracking-wider">Environment (Home vs Gym)</label>
            <select
              value={selectedEnvironment}
              onChange={(e) => {
                const val = e.target.value as "all" | "home" | "gym";
                triggerLiveLoad(`Switching environment filter...`, 200, () => setSelectedEnvironment(val));
              }}
              className="w-full min-h-[42px] p-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] transition-colors cursor-pointer"
            >
              <option value="all">All Formats (Home & Gym)</option>
              <option value="home">Home (Zero Equipment Bodyweight Only)</option>
              <option value="gym">Gym (Barbells & Dumbbells Required)</option>
            </select>
          </div>

          {/* Quick Clear Filter Button */}
          <div className="sm:col-span-2 lg:col-span-3 flex justify-end pt-2 border-t border-[#E5E5E5] dark:border-neutral-800">
            <button
              type="button"
              onClick={() => {
                triggerLiveLoad("Clearing active filters...", 350, () => {
                  setSelectedCategory("All");
                  setSelectedDifficulty("All");
                  setSelectedMuscleGroup("All");
                  setSelectedEquipment("All");
                  setSelectedExerciseType("All");
                  setSelectedTrainingGoal("All");
                  setSelectedEnvironment("all");
                });
              }}
              className="px-4 py-1.5 border border-[#E53935]/50 hover:bg-[#E53935]/15 text-[#E53935] font-mono text-[10px] font-bold uppercase rounded-lg transition-all cursor-pointer"
            >
              Clear All Filters
            </button>
          </div>
        </div>
      )}

      {/* 3. QUICK SUGGESTIONS TRIGGER BAITS */}
      <div className="mb-8 flex flex-wrap items-center gap-2">
        <span className="text-[10px] font-bold text-[#9A7B1C] dark:text-[#D4AF37] font-mono flex items-center uppercase py-1 select-none">SEARCH SUGGESTIONS:</span>
        {[
          { label: "Chest Training", term: "Chest" },
          { label: "Back Posture", term: "Back" },
          { label: "Legs & Lower", term: "Legs" },
          { label: "Home Workouts", term: "Home Workout" },
          { label: "Cardio & Fat Loss", term: "Cardio" },
          { label: "Military Calisthenics", term: "Military Calisthenics" },
          { label: "Abs & Core", term: "Abs & Core" },
          { label: "Shoulders & Arms", term: "Shoulders & Arms" }
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => {
              triggerLiveLoad(`Analyzing "${item.label}" kinematics...`, 450, () => handleTriggerQuickSearch(item.term));
            }}
            className={`px-3.5 py-1.5 border hover:border-[#E53935]/60 text-[10px] rounded-full font-mono font-bold tracking-wide transition shadow-xs flex items-center gap-1 cursor-pointer ${
              searchQuery === item.term
                ? "bg-[#E53935] text-white border-transparent"
                : "bg-white dark:bg-[#121216] text-[#525252] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-800 hover:text-[#171717] dark:hover:text-white"
            }`}
          >
            {searchQuery === item.term && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
            {item.label}
          </button>
        ))}
      </div>

      {/* 4. MULTIPLEX INSTANT ORGANIZER TABS */}
      <div id="search-multiplex-tabs" className="mb-6 border-b border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between overflow-x-auto scrollbar-none">
        <div className="flex gap-2 sm:gap-4">
          <button
            onClick={() => {
              setActiveSearchTab("all");
            }}
            className={`pb-3 text-xs uppercase tracking-wider font-bold font-mono transition-all flex items-center gap-1.5 border-b-2 relative -mb-[1px] cursor-pointer whitespace-nowrap ${
              activeSearchTab === "all" 
                ? "text-[#E53935] border-[#E53935]" 
                : "text-[#666666] dark:text-neutral-400 border-transparent hover:text-[#171717] dark:hover:text-white"
            }`}
          >
            <Sparkles className="w-4 h-4 text-[#E53935]" />
            All Results ({filteredExercises.length + filteredWorkouts.length})
          </button>

          <button
            onClick={() => {
              setActiveSearchTab("workouts");
            }}
            className={`pb-3 text-xs uppercase tracking-wider font-bold font-mono transition-all flex items-center gap-1.5 border-b-2 relative -mb-[1px] cursor-pointer whitespace-nowrap ${
              activeSearchTab === "workouts" 
                ? "text-[#E53935] border-[#E53935]" 
                : "text-[#666666] dark:text-neutral-400 border-transparent hover:text-[#171717] dark:hover:text-white"
            }`}
          >
            <Flame className="w-4 h-4 text-[#E53935]" />
            Workouts ({filteredWorkouts.length})
          </button>

          <button
            onClick={() => {
              setActiveSearchTab("exercises");
            }}
            className={`pb-3 text-xs uppercase tracking-wider font-bold font-mono transition-all flex items-center gap-1.5 border-b-2 relative -mb-[1px] cursor-pointer whitespace-nowrap ${
              activeSearchTab === "exercises" 
                ? "text-[#E53935] border-[#E53935]" 
                : "text-[#666666] dark:text-neutral-400 border-transparent hover:text-[#171717] dark:hover:text-white"
            }`}
          >
            <Dumbbell className="w-4 h-4 text-[#E53935]" />
            Exercises ({filteredExercises.length})
          </button>

          {searchQuery && (searchQuery.toLowerCase().includes("weight") || searchQuery.toLowerCase().includes("loss")) && (
            <button
              onClick={() => {
                setActiveSearchTab("mealplans");
              }}
              className={`pb-3 text-xs uppercase tracking-wider font-bold font-mono transition-all flex items-center gap-1.5 border-b-2 relative -mb-[1px] cursor-pointer whitespace-nowrap ${
                activeSearchTab === "mealplans" 
                  ? "text-[#E53935] border-[#E53935]" 
                  : "text-[#666666] dark:text-neutral-400 border-transparent hover:text-[#171717] dark:hover:text-white"
            }`}
            >
              <Apple className="w-4 h-4 text-[#E53935]" />
              Meal Plans ({filteredMealPlans.length})
            </button>
          )}
        </div>

        {(searchQuery || selectedMuscleGroup !== "All") && (
          <div className="text-[10px] text-[#E53935] font-mono tracking-wide uppercase select-none pb-3 hidden lg:block font-bold">
            Found {filteredWorkouts.length} workouts & {filteredExercises.length} exercises {searchQuery ? <>for <span className="font-extrabold text-[#9A7B1C] dark:text-[#D4AF37] underline">"{searchQuery}"</span></> : <>targeting {selectedMuscleGroup}</>}
          </div>
        )}
      </div>

      {/* 5. MATCHING EXERCISES & WORKOUTS TAB RENDER */}
      {(activeSearchTab === "all" || activeSearchTab === "exercises") && (
        <div>
          {(searchQuery || selectedMuscleGroup !== "All") && (
            <div className="mb-6 p-4 rounded-xl border border-[#E53935]/30 bg-white dark:bg-[#121216] text-xs text-[#171717] dark:text-white font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in">
              <div>
                <span className="uppercase tracking-widest text-[9px] block text-[#9A7B1C] dark:text-[#D4AF37] font-mono">Real-Time Search Engine Active</span>
                <span className="text-sm font-black">
                  {searchQuery ? `Showing results for "${searchQuery}"` : `Filtered by muscle: ${selectedMuscleGroup}`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedMuscleGroup("All");
                    setSelectedCategory("All");
                    setSelectedDifficulty("All");
                    setSelectedEquipment("All");
                    setSelectedExerciseType("All");
                    setSelectedTrainingGoal("All");
                    setSelectedEnvironment("all");
                  }}
                  className="text-[10px] bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-neutral-700 py-1 px-2.5 rounded-md tracking-wider font-mono font-bold text-[#171717] dark:text-neutral-200 transition-colors cursor-pointer"
                >
                  Reset Search
                </button>
                <div className="text-[10px] bg-[#E53935] text-white py-1 px-2.5 rounded-md tracking-wider font-mono font-bold">
                  {filteredWorkouts.length + filteredExercises.length} TOTAL FOUND
                </div>
              </div>
            </div>
          )}

          {usedFilterRelaxation && searchQuery.trim() && (
            <div className="mb-6 p-3.5 rounded-xl border border-[#D4AF37]/30 bg-white dark:bg-[#121216] text-xs text-[#444444] dark:text-neutral-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="font-black uppercase tracking-wider text-[10px] text-[#9A7B1C] dark:text-[#D4AF37] block font-mono">
                  Full-Catalog Search Expanded
                </span>
                <span>
                  Showing all catalog matches for &ldquo;{searchQuery.trim()}&rdquo; across categories, equipment, and Women Confidence tracks.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory("All");
                  setSelectedDifficulty("All");
                  setSelectedMuscleGroup("All");
                  setSelectedEquipment("All");
                  setSelectedExerciseType("All");
                  setSelectedTrainingGoal("All");
                  setSelectedEnvironment("all");
                }}
                className="text-[10px] bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-neutral-700 py-1 px-3 rounded-md tracking-wider font-mono font-bold text-[#9A7B1C] dark:text-[#D4AF37] transition-colors cursor-pointer shrink-0"
              >
                Clear Active Filters
              </button>
            </div>
          )}

          {/* Curated Workouts matching section (when in 'all' tab and search/filter is active) */}
          {activeSearchTab === "all" && filteredWorkouts.length > 0 && (
            <div className="mb-10 space-y-4">
              {/* Visual Showcase Banner for Matching Workout Routines */}
              <div className="relative overflow-hidden rounded-2xl bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 shadow-md">
                <img
                  src="/images/hero-gym-facility.png"
                  alt="Matching Workout Routines Showcase"
                  className="w-full h-36 sm:h-44 object-cover opacity-40 mix-blend-luminosity scale-105 transition-transform duration-700 hover:scale-100"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-black via-black/80 to-transparent p-5 sm:p-7 flex flex-col justify-center">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-[#E53935] text-white shadow-xs">
                      Curated Routines
                    </span>
                    <span className="text-xs text-neutral-300 font-medium">
                      {filteredWorkouts.length} Matching Routine{filteredWorkouts.length !== 1 ? "s" : ""} Found
                    </span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black text-white uppercase tracking-tight flex items-center gap-2">
                    <Flame className="w-5 h-5 text-[#E53935] shrink-0" />
                    Matching Workout Routines
                  </h3>
                  <p className="text-xs text-neutral-300 mt-1 max-w-xl hidden sm:block">
                    Precision high-impact conditioning routines tailored to your selected muscle groups and training intensity.
                  </p>
                </div>
                <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
                  <button
                    type="button"
                    onClick={() => setActiveSearchTab("workouts")}
                    className="px-3.5 py-2 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider shadow-sm transition cursor-pointer flex items-center gap-1.5"
                  >
                    <span>View All Workouts</span>
                    <span>→</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {filteredWorkouts.slice(0, 4).map((workout) => renderWorkoutCard(workout))}
              </div>
            </div>
          )}

          {activeBrowseTab === "bodyparts" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-12">
                {BODY_PARTS_DETAILS.map((bp) => {
                  const count = exercises.filter(
                    (e) => {
                      if (!e) return false;
                      const cat = (e.category || "").toLowerCase();
                      const cats = Array.isArray(e.categories) ? e.categories : [];
                      const mus = Array.isArray(e.muscleGroups) ? e.muscleGroups : [];
                      const bpNameLower = bp.name.toLowerCase();
                      return cat === bpNameLower ||
                        cats.some((c) => c && c.toLowerCase() === bpNameLower) ||
                        mus.some((m) => m && m.toLowerCase() === bpNameLower);
                    }
                  ).length;
                  return (
                    <div
                      key={bp.name}
                      onClick={() => {
                        triggerLiveLoad(`Isolating ${bp.name} drills...`, 300, () => {
                          setSelectedCategory(bp.name);
                          setActiveBrowseTab("all");
                        });
                      }}
                      className="group cv-auto overflow-hidden rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50 hover:-translate-y-1 active:scale-[0.98] hover:shadow-lg transition-all duration-200 cursor-pointer flex flex-col justify-between"
                    >
                      <div className="relative h-36 w-full bg-[#0B0B0F] overflow-hidden">
                        <OptimizedImage
                          src={bp.img}
                          alt={bp.name}
                          aspectRatio="16/9"
                          className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
                        <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between">
                          <span className="text-sm font-black text-white uppercase tracking-tight font-mono">{bp.name}</span>
                          <span className="bg-[#E53935] text-white text-[9px] font-mono font-bold px-2 py-0.5 rounded-full">
                            {count} drills
                          </span>
                        </div>
                      </div>
                      <div className="p-4 flex-1 flex flex-col justify-between">
                        <p className="text-[11px] text-[#666666] dark:text-neutral-400 leading-relaxed line-clamp-2 mb-3">
                          {bp.desc}
                        </p>
                        <span className="text-[10px] font-mono font-black text-[#E53935] group-hover:translate-x-1.5 transition-transform duration-300 flex items-center gap-1 uppercase">
                          Explore {bp.name} →
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
          ) : activeBrowseTab === "cardio" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-12">
                {CARDIO_DETAILS.map((c) => {
                  const count = exercises.filter(
                    (e) => {
                      if (!e) return false;
                      const cat = (e.category || "").toLowerCase();
                      const cats = Array.isArray(e.categories) ? e.categories : [];
                      const name = (e.name || "").toLowerCase();
                      const cNameLower = c.name.toLowerCase();
                      return cat.includes("cardio") ||
                        cats.some((cat) => cat && (cat.toLowerCase() === cNameLower || cat.toLowerCase().includes("cardio"))) ||
                        name.includes(cNameLower);
                    }
                  ).length;
                  return (
                    <div
                      key={c.name}
                      onClick={() => {
                        triggerLiveLoad(`Loading ${c.name} programs...`, 300, () => {
                          setSelectedCategory("Cardio");
                          setSearchQuery(c.name);
                          setActiveBrowseTab("all");
                        });
                      }}
                      className="group cv-auto overflow-hidden rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50 hover:-translate-y-1 active:scale-[0.98] hover:shadow-lg transition-all duration-200 cursor-pointer flex flex-col justify-between"
                    >
                      <div className="relative h-40 w-full bg-[#0B0B0F] overflow-hidden">
                        <OptimizedImage
                          src={c.img}
                          alt={c.name}
                          aspectRatio="16/9"
                          className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
                        <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between">
                          <span className="text-base font-black text-white uppercase tracking-tight font-mono">{c.name}</span>
                          <span className="bg-[#E53935] text-white text-[9px] font-mono font-bold px-2 py-0.5 rounded-full">
                            {count || 5} drills
                          </span>
                        </div>
                      </div>
                      <div className="p-4 flex-1 flex flex-col justify-between">
                        <p className="text-[11px] text-[#666666] dark:text-neutral-400 leading-relaxed mb-3">
                          {c.desc}
                        </p>
                        <span className="text-[10px] font-mono font-black text-[#E53935] group-hover:translate-x-1.5 transition-transform duration-300 flex items-center gap-1 uppercase">
                          Start {c.name} Training →
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
          ) : activeBrowseTab === "mobility" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-12">
                {MOBILITY_DETAILS.map((mob) => {
                  const count = exercises.filter(
                    (e) => {
                      if (!e) return false;
                      const cat = (e.category || "").toLowerCase();
                      const cats = Array.isArray(e.categories) ? e.categories : [];
                      const name = (e.name || "").toLowerCase();
                      const mobNameLower = mob.name.toLowerCase();
                      return cat.includes("mobility") ||
                        cats.some((cat) => cat && (cat.toLowerCase() === mobNameLower || cat.toLowerCase().includes("mobility"))) ||
                        name.includes(mobNameLower);
                    }
                  ).length;
                  return (
                    <div
                      key={mob.name}
                      onClick={() => {
                        triggerLiveLoad(`Opening ${mob.name} flow...`, 300, () => {
                          setSelectedCategory("Mobility");
                          setSearchQuery(mob.name);
                          setActiveBrowseTab("all");
                        });
                      }}
                      className="group cv-auto overflow-hidden rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50 hover:-translate-y-1 active:scale-[0.98] hover:shadow-lg transition-all duration-200 cursor-pointer flex flex-col justify-between"
                    >
                      <div className="relative h-40 w-full bg-[#0B0B0F] overflow-hidden">
                        <OptimizedImage
                          src={mob.img}
                          alt={mob.name}
                          aspectRatio="16/9"
                          className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
                        <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between">
                          <span className="text-base font-black text-white uppercase tracking-tight font-mono">{mob.name}</span>
                          <span className="bg-[#E53935] text-white text-[9px] font-mono font-bold px-2 py-0.5 rounded-full">
                            {count || 4} drills
                          </span>
                        </div>
                      </div>
                      <div className="p-4 flex-1 flex flex-col justify-between">
                        <p className="text-[11px] text-[#666666] dark:text-neutral-400 leading-relaxed mb-3">
                          {mob.desc}
                        </p>
                        <span className="text-[10px] font-mono font-black text-[#E53935] group-hover:translate-x-1.5 transition-transform duration-300 flex items-center gap-1 uppercase">
                          Explore {mob.name} Range →
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
          ) : activeBrowseTab === "programs" ? (
            <div className="space-y-8 mb-12 animate-fade-in text-left">
              {/* If no Category has been selected yet */}
              {!selectedWorkoutCategory ? (
                <div className="space-y-8 max-w-[1400px] mx-auto">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                    <div className="text-left">
                      <h2 className="text-3xl font-bold uppercase tracking-tight text-[#171717] dark:text-white">
                        Workout Categories & Programs
                      </h2>
                      <p className="text-base text-[#666666] dark:text-neutral-400 mt-1.5 leading-relaxed max-w-3xl">
                        Explore complete exercise libraries for every muscle group, discipline, and flagship training program. Select any category to view all exercises and curated routines.
                      </p>
                    </div>

                    {/* Filter Pills */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCategorySectionFilter("all")}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
                          categorySectionFilter === "all"
                            ? "bg-[#E53935] text-white shadow-xs"
                            : "bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        All ({WORKOUT_CATEGORIES_INFO.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setCategorySectionFilter("programs")}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                          categorySectionFilter === "programs"
                            ? "bg-[#E53935] text-white shadow-xs"
                            : "bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        <Award className="w-3.5 h-3.5" />
                        Flagship Programs (4)
                      </button>
                      <button
                        type="button"
                        onClick={() => setCategorySectionFilter("muscle")}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                          categorySectionFilter === "muscle"
                            ? "bg-[#E53935] text-white shadow-xs"
                            : "bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        <Dumbbell className="w-3.5 h-3.5" />
                        Target Muscles (7)
                      </button>
                      <button
                        type="button"
                        onClick={() => setCategorySectionFilter("styles")}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                          categorySectionFilter === "styles"
                            ? "bg-[#E53935] text-white shadow-xs"
                            : "bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        <Activity className="w-3.5 h-3.5" />
                        Disciplines (5)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                    {WORKOUT_CATEGORIES_INFO
                      .filter((cat) => {
                        if (categorySectionFilter === "programs") return cat.isProgram;
                        if (categorySectionFilter === "muscle") return !cat.isProgram && ["Chest", "Back", "Legs", "Shoulders", "Arms", "Core", "Glutes"].includes(cat.id);
                        if (categorySectionFilter === "styles") return !cat.isProgram && ["Bodyweight", "HIIT", "Fat Burning", "Strength", "Cardio"].includes(cat.id);
                        return true;
                      })
                      .map((cat) => {
                        const catExCount = getExercisesForWorkoutCategory(cat.id, exercises).length;
                        const catRoutinesCount = WORKOUTS_DATABASE.filter(w => getWorkoutMappedCategory(w) === cat.id).length;
                        const progDuration = calculateProgramWorkoutDuration(cat.id, exercises);

                        return (
                          <div
                            key={cat.id}
                            onClick={() => setSelectedWorkoutCategory(cat.id)}
                            className={`group cv-auto bg-white dark:bg-[#121216] border rounded-[18px] overflow-hidden shadow-xs hover:-translate-y-1 active:scale-[0.98] hover:shadow-md transition-all duration-200 cursor-pointer flex flex-col justify-between ${
                              cat.isProgram ? "border-[#E53935]/40 hover:border-[#E53935]" : "border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50"
                            }`}
                          >
                            <div className="relative h-44 w-full bg-[#0B0B0F] overflow-hidden">
                              <OptimizedImage
                                src={cat.img}
                                alt={cat.name}
                                aspectRatio="16/9"
                                className="w-full h-full object-cover opacity-85 group-hover:scale-105 transition-transform duration-500"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
                              
                              {/* Program or Muscle Tag */}
                              <div className="absolute top-3 right-3">
                                {cat.isProgram ? (
                                  <span className="bg-[#E53935] text-white text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full shadow-xs flex items-center gap-1">
                                    <Crown className="w-3 h-3 text-[#D4AF37]" />
                                    Flagship Program
                                  </span>
                                ) : (
                                  <span className="bg-black/75 backdrop-blur-xs text-white/90 text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border border-white/15">
                                    {["Chest", "Back", "Legs", "Shoulders", "Arms", "Core", "Glutes"].includes(cat.id) ? "Muscle Target" : "Training Style"}
                                  </span>
                                )}
                              </div>

                              <div className="absolute bottom-3 left-4 right-4 text-white">
                                <h3 className="text-xl font-bold uppercase tracking-tight">
                                  {cat.name}
                                </h3>
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-white/90 font-mono mt-1">
                                  <span className="flex items-center gap-1 bg-black/75 px-2 py-0.5 rounded-full border border-white/15 text-[#D4AF37] font-bold" title={progDuration.calculationSummary}>
                                    <Clock className="w-3 h-3 text-[#D4AF37]" />
                                    {progDuration.formatted} {cat.isProgram ? "/ session" : "est."}
                                  </span>
                                  <span className="text-white/80">
                                    {catExCount} Moves • {progDuration.totalSets} Sets
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="p-5 flex-1 flex flex-col justify-between">
                              <p className="text-sm text-[#666666] dark:text-neutral-400 leading-relaxed mb-4 line-clamp-3">
                                {cat.desc}
                              </p>
                              <div className="flex items-center justify-between pt-2 border-t border-[#E5E5E5] dark:border-neutral-800">
                                <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-[#171717] dark:text-neutral-200" title={progDuration.calculationSummary}>
                                  <Clock className="w-3.5 h-3.5 text-[#E53935]" />
                                  <span>{progDuration.formatted}</span>
                                  <span className="text-[10px] text-[#777777] dark:text-neutral-500 font-normal">({progDuration.totalSets} sets)</span>
                                </div>
                                <span className="text-[13px] font-bold text-[#E53935] flex items-center gap-1 group-hover:translate-x-1.5 transition-transform">
                                  {cat.isProgram ? "Open Program" : "View Category"}
                                  <ArrowRight className="w-4 h-4" />
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              ) : (
                /* If a Category has been selected */
                <div className="space-y-8 max-w-[1400px] mx-auto">
                  {(() => {
                    const currentCat = WORKOUT_CATEGORIES_INFO.find(c => c.id === selectedWorkoutCategory);
                    const allCatExercises = getExercisesForWorkoutCategory(selectedWorkoutCategory, exercises);
                    const categoryWorkouts = WORKOUTS_DATABASE.filter(w => {
                      if (getWorkoutMappedCategory(w) !== selectedWorkoutCategory) return false;
                      if (selectedWorkoutCategory === "Home-Workout-180" || selectedEnvironment === "home") {
                        const eq = (w.equipmentNeeded || "").toLowerCase();
                        const hasGym = eq.includes("barbell") || eq.includes("dumbbell") || eq.includes("cable") || eq.includes("machine") ||
                          w.exercises.some(e => {
                            const en = e.name.toLowerCase();
                            return en.includes("barbell") || en.includes("dumbbell") || en.includes("cable") || en.includes("machine");
                          });
                        if (hasGym) return false;
                      } else if (selectedEnvironment === "gym") {
                        const eq = (w.equipmentNeeded || "").toLowerCase();
                        const hasGym = eq.includes("barbell") || eq.includes("dumbbell") || eq.includes("cable") || eq.includes("machine") ||
                          w.exercises.some(e => {
                            const en = e.name.toLowerCase();
                            return en.includes("barbell") || en.includes("dumbbell") || en.includes("cable") || en.includes("machine");
                          });
                        if (!hasGym) return false;
                      }
                      return true;
                    });
                    
                    // Filter exercises within this category by search & difficulty & environment
                    const filteredCatExercises = allCatExercises.filter(ex => {
                      if (selectedWorkoutCategory === "Home-Workout-180" || selectedEnvironment === "home") {
                        if (!isHomeEligibleExercise(ex)) return false;
                      } else if (selectedEnvironment === "gym") {
                        if (isHomeEligibleExercise(ex)) return false;
                      }
                      const matchesSearch = !categoryExerciseSearch.trim() || 
                        ex.name.toLowerCase().includes(categoryExerciseSearch.toLowerCase()) ||
                        (ex.muscleGroups || []).some(m => m.toLowerCase().includes(categoryExerciseSearch.toLowerCase())) ||
                        (ex.equipment || []).some(eq => eq.toLowerCase().includes(categoryExerciseSearch.toLowerCase()));
                      const matchesDifficulty = categoryDifficultyFilter === "All" || ex.difficulty === categoryDifficultyFilter;
                      return matchesSearch && matchesDifficulty;
                    });

                    const EXERCISES_PER_PAGE = 12;
                    const totalExPages = Math.ceil(filteredCatExercises.length / EXERCISES_PER_PAGE);
                    const paginatedCatExercises = filteredCatExercises.slice(
                      (categoryExercisePage - 1) * EXERCISES_PER_PAGE,
                      categoryExercisePage * EXERCISES_PER_PAGE
                    );

                    const WORKOUTS_PER_PAGE = 8;
                    const totalPages = Math.ceil(categoryWorkouts.length / WORKOUTS_PER_PAGE);
                    const paginatedWorkouts = categoryWorkouts.slice((currentPage - 1) * WORKOUTS_PER_PAGE, currentPage * WORKOUTS_PER_PAGE);

                    return (
                      <div className="space-y-8">
                        {/* Top Category Info */}
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 pb-6 border-b border-[#E5E5E5] dark:border-neutral-800">
                          <div className="text-left">
                            <button
                              type="button"
                              onClick={() => setSelectedWorkoutCategory(null)}
                              className="flex items-center gap-1.5 text-xs font-bold uppercase text-[#666666] dark:text-neutral-400 hover:text-[#E53935] mb-3 transition-colors cursor-pointer"
                            >
                              <ArrowLeft className="w-4 h-4" />
                              Back to All Categories
                            </button>
                            <div className="flex items-center gap-3">
                              <h2 className="text-3xl font-bold uppercase text-[#171717] dark:text-white tracking-tight">
                                {currentCat?.name || selectedWorkoutCategory}
                              </h2>
                              {currentCat?.isProgram && (
                                <span className="px-3 py-1 bg-[#E53935] text-white text-[10px] font-bold uppercase tracking-wider rounded-full shadow-xs">
                                  Flagship Program
                                </span>
                              )}
                            </div>
                            <p className="text-base text-[#666666] dark:text-neutral-400 mt-1.5 leading-relaxed max-w-3xl">
                              {currentCat?.desc}
                            </p>
                            {(() => {
                              const catDur = calculateProgramWorkoutDuration(selectedWorkoutCategory || "", exercises);
                              return (
                                <div className="flex flex-wrap items-center gap-2 sm:gap-3 mt-3 text-xs font-mono">
                                  <span className="flex items-center gap-1.5 px-3 py-1 bg-white dark:bg-[#121216] border border-[#D4AF37]/40 text-[#9A7B1C] dark:text-[#D4AF37] rounded-lg font-bold" title={catDur.calculationSummary}>
                                    <Clock className="w-3.5 h-3.5 text-[#9A7B1C] dark:text-[#D4AF37]" />
                                    Expected Duration: {catDur.formatted} / workout session
                                  </span>
                                  <span className="px-3 py-1 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-neutral-200 rounded-lg font-bold">
                                    {catDur.totalSets} Total Working Sets
                                  </span>
                                  <span className="px-3 py-1 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#666666] dark:text-neutral-400 rounded-lg">
                                    {allCatExercises.length} Drills Available
                                  </span>
                                </div>
                              );
                            })()}
                          </div>

                          <div className="flex items-center gap-3">
                            {currentCat?.isProgram && currentCat.programViewId && setView && (
                              <button
                                type="button"
                                onClick={() => setView(currentCat.programViewId!)}
                                className="px-5 py-2.5 bg-[#E53935] hover:bg-[#C62828] text-white rounded-[10px] text-xs font-bold uppercase tracking-wider transition-all cursor-pointer shadow-xs flex items-center gap-2"
                              >
                                <Play className="w-3.5 h-3.5 fill-white" />
                                Launch Full Program
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedWorkoutCategory(null)}
                              className="px-5 py-2.5 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935] hover:text-[#E53935] rounded-[10px] text-xs font-bold uppercase tracking-wider text-[#171717] dark:text-neutral-200 transition-all cursor-pointer shadow-xs"
                            >
                              All Categories
                            </button>
                          </div>
                        </div>

                        {/* If Program Category: Featured Program Banner */}
                        {currentCat?.isProgram && (
                          <div className="bg-gradient-to-r from-[#121216] to-[#18181D] text-white p-6 rounded-2xl border border-neutral-800 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-2">
                                <span className="bg-[#E53935] text-white text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full">
                                  Program Curriculum
                                </span>
                                <span className="text-xs text-neutral-300 font-mono">
                                  {allCatExercises.length} Target Exercises • {categoryWorkouts.length} Multi-Move Routines
                                </span>
                              </div>
                              <h3 className="text-xl font-bold uppercase tracking-tight">
                                Integrated {currentCat.name} Exercise Library
                              </h3>
                              <p className="text-sm text-neutral-300 max-w-2xl leading-relaxed">
                                Every exercise calibrated for this program is cataloged below with biomechanical cues, GIFs, target sets, and difficulty levels. You can train each exercise individually or start the interactive curriculum.
                              </p>
                            </div>
                            {currentCat.programViewId && setView && (
                              <button
                                type="button"
                                onClick={() => setView(currentCat.programViewId!)}
                                className="px-6 py-3 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer shadow-md flex items-center gap-2 shrink-0"
                              >
                                <Award className="w-4 h-4" />
                                Open Program View
                              </button>
                            )}
                          </div>
                        )}

                        {/* View Tabs: Category Exercises vs Curated Routines vs All */}
                        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E5E5] dark:border-neutral-800 pb-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => {
                                setCategoryViewTab("exercises");
                                setCategoryExercisePage(1);
                              }}
                              className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                                categoryViewTab === "exercises"
                                  ? "bg-[#E53935] text-white shadow-xs"
                                  : "bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                              }`}
                            >
                              <Dumbbell className="w-4 h-4" />
                              Category Exercises ({filteredCatExercises.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCategoryViewTab("routines");
                                setCurrentPage(1);
                              }}
                              className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                                categoryViewTab === "routines"
                                  ? "bg-[#E53935] text-white shadow-xs"
                                  : "bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                              }`}
                            >
                              <Clipboard className="w-4 h-4" />
                              Curated Routines ({categoryWorkouts.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => setCategoryViewTab("all")}
                              className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${
                                categoryViewTab === "all"
                                  ? "bg-[#E53935] text-white shadow-xs"
                                  : "bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                              }`}
                            >
                              <SlidersHorizontal className="w-4 h-4" />
                              Show All
                            </button>
                          </div>

                          {/* Exercise quick search and difficulty when exercises are displayed */}
                          {(categoryViewTab === "exercises" || categoryViewTab === "all") && (
                            <div className="flex flex-wrap items-center gap-3">
                              <div className="relative min-w-[220px]">
                                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#666666] dark:text-neutral-400" />
                                <input
                                  type="text"
                                  value={categoryExerciseSearch}
                                  onChange={(e) => {
                                    setCategoryExerciseSearch(e.target.value);
                                    setCategoryExercisePage(1);
                                  }}
                                  placeholder={`Filter ${currentCat?.name || "category"}...`}
                                  className="w-full pl-9 pr-3 py-1.5 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 focus:border-[#E53935] rounded-[10px] text-xs outline-hidden text-[#171717] dark:text-white placeholder:text-neutral-500"
                                />
                                {categoryExerciseSearch && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setCategoryExerciseSearch("");
                                      setCategoryExercisePage(1);
                                    }}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                )}
                              </div>

                              <div className="flex items-center gap-1">
                                {["All", "Beginner", "Intermediate", "Advanced"].map((diff) => (
                                  <button
                                    key={diff}
                                    type="button"
                                    onClick={() => {
                                      setCategoryDifficultyFilter(diff);
                                      setCategoryExercisePage(1);
                                    }}
                                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                                      categoryDifficultyFilter === diff
                                        ? "bg-[#E53935] text-white"
                                        : "bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#666666] dark:text-neutral-400 hover:border-neutral-500 hover:text-[#171717] dark:hover:text-white"
                                    }`}
                                  >
                                    {diff}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* SECTION 1: CATEGORY EXERCISES GRID */}
                        {(categoryViewTab === "exercises" || categoryViewTab === "all") && (
                          <div className="space-y-6">
                            <div className="flex items-center justify-between">
                              <h3 className="text-lg font-bold uppercase text-[#171717] dark:text-white tracking-tight flex items-center gap-2">
                                <Dumbbell className="w-5 h-5 text-[#E53935]" />
                                Exercises in {currentCat?.name || selectedWorkoutCategory}
                                <span className="text-xs font-mono font-normal text-[#666666] dark:text-neutral-400 lowercase">
                                  ({filteredCatExercises.length} found)
                                </span>
                              </h3>
                              <span className="text-xs font-mono text-[#666666] dark:text-neutral-400">
                                Page {categoryExercisePage} of {Math.max(1, totalExPages)}
                              </span>
                            </div>

                            {filteredCatExercises.length === 0 ? (
                              <div className="p-12 text-center border-2 border-dashed border-[#E5E5E5] dark:border-neutral-800 rounded-[18px] bg-white dark:bg-[#121216]">
                                <Dumbbell className="w-8 h-8 text-[#777777] dark:text-neutral-500 mx-auto mb-2" />
                                <h4 className="text-base font-bold text-[#171717] dark:text-white uppercase">No exercises match filter</h4>
                                <p className="text-xs text-[#666666] dark:text-neutral-400 max-w-sm mx-auto mt-1">
                                  Try clearing the search query or selecting a different difficulty level.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCategoryExerciseSearch("");
                                    setCategoryDifficultyFilter("All");
                                  }}
                                  className="mt-3 px-4 py-1.5 bg-[#E53935] text-white text-xs font-bold uppercase rounded-lg cursor-pointer"
                                >
                                  Reset Filters
                                </button>
                              </div>
                            ) : (
                              <div className="flex flex-col space-y-6 max-w-4xl mx-auto w-full">
                                {paginatedCatExercises.map((exercise) => {
                                  const isBookmarked = savedWorkouts.includes(exercise.id);

                                  return (
                                    <div
                                      key={exercise.id}
                                      className="group cv-auto bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50 hover:-translate-y-0.5 hover:shadow-xl rounded-2xl p-5 sm:p-6 transition-all duration-200 flex flex-col md:flex-row gap-6 items-center text-left w-full"
                                    >
                                      {/* Frameless Aspect-Preserved GIF Media */}
                                      <div className="relative w-full md:w-80 aspect-[16/10] workout-media-frameless workout-gif-frameless overflow-hidden rounded-2xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 shrink-0 flex items-center justify-center">
                                        <WorkoutVisual
                                          exerciseId={exercise.id}
                                          category={exercise.category}
                                          muscleGroups={exercise.muscleGroups}
                                          exerciseName={exercise.name}
                                          className="w-full h-full object-contain"
                                          customMediaUrl={exercise.customMediaUrl}
                                          customMediaType={exercise.customMediaType}
                                          isCard={true}
                                        />

                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            toggleSaveWorkout(exercise.id);
                                          }}
                                          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/80 backdrop-blur-xs flex items-center justify-center text-neutral-300 hover:text-[#E53935] transition-colors shadow-xs border border-white/15 cursor-pointer z-10"
                                          aria-label="Bookmark Exercise"
                                        >
                                          <Heart className={`w-4 h-4 ${isBookmarked ? "text-[#E53935] fill-[#E53935]" : "text-neutral-300"}`} />
                                        </button>

                                        {/* Difficulty badge */}
                                        <div className="absolute bottom-3 left-3 z-10">
                                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                            exercise.difficulty === "Beginner"
                                              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                              : exercise.difficulty === "Intermediate"
                                              ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                                              : "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                                          }`}>
                                            {exercise.difficulty}
                                          </span>
                                        </div>
                                      </div>

                                      {/* Details & Actions */}
                                      <div className="flex-1 w-full flex flex-col justify-between space-y-3">
                                        <div>
                                          <div className="space-y-1.5 mb-2">
                                            <h4 className="text-lg font-bold text-[#171717] dark:text-white uppercase leading-tight">
                                              {exercise.name}
                                            </h4>
                                            <div className="flex flex-wrap gap-1.5">
                                              {(exercise.muscleGroups || []).slice(0, 3).map((mg, i) => (
                                                <span key={i} className="text-[10px] font-bold text-[#171717] dark:text-neutral-200 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 px-2.5 py-0.5 rounded-md uppercase">
                                                  {mg}
                                                </span>
                                              ))}
                                              {(exercise.equipment || []).slice(0, 2).map((eq, i) => (
                                                <span key={i} className="text-[10px] font-bold text-[#9A7B1C] dark:text-[#D4AF37] bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 px-2 py-0.5 rounded-md">
                                                  {eq}
                                                </span>
                                              ))}
                                            </div>
                                          </div>

                                          {/* Sets, Reps & Cues */}
                                          <div className="py-2.5 border-y border-[#E5E5E5] dark:border-neutral-800 text-xs font-mono text-[#444444] dark:text-neutral-300 space-y-1">
                                            <div className="flex items-center justify-between">
                                              <span className="text-[#777777] dark:text-neutral-500 uppercase text-[10px]">Prescription</span>
                                              <span className="font-bold text-[#E53935]">{exercise.recommendedSetsReps || "3 sets x 10-12 reps"}</span>
                                            </div>
                                            {exercise.movementExecution && (
                                              <p className="text-xs text-[#666666] dark:text-neutral-400 font-sans line-clamp-2 leading-relaxed pt-1">
                                                {exercise.movementExecution}
                                              </p>
                                            )}
                                          </div>
                                        </div>

                                        {/* Action Buttons */}
                                        <div className="flex items-center gap-3 pt-1">
                                          <button
                                            type="button"
                                            onClick={() => setSelectedExerciseId(exercise.id)}
                                            className="flex-1 min-h-[42px] py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 hover:border-[#E53935] text-[#171717] dark:text-neutral-200 hover:text-[#E53935] dark:hover:text-white rounded-xl text-xs font-bold uppercase transition-all cursor-pointer flex items-center justify-center gap-1"
                                          >
                                            View Guide
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setActivePlayerSession({
                                                exercises: [exercise],
                                                title: exercise.name
                                              });
                                            }}
                                            className="flex-1 min-h-[42px] py-2.5 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-bold uppercase transition-all cursor-pointer flex items-center justify-center gap-1.5 border-0 shadow-xs"
                                          >
                                            <Play className="w-3.5 h-3.5 fill-white" />
                                            Start Exercise
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* Pagination for exercises */}
                            {totalExPages > 1 && (
                              <div className="flex items-center justify-center gap-2 mt-8 pt-6 border-t border-[#E5E5E5] dark:border-neutral-800">
                                <button
                                  type="button"
                                  onClick={() => setCategoryExercisePage(prev => Math.max(prev - 1, 1))}
                                  disabled={categoryExercisePage === 1}
                                  className="px-4 py-2 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935] hover:text-[#E53935] disabled:opacity-40 disabled:cursor-not-allowed rounded-[10px] text-xs font-bold uppercase text-[#171717] dark:text-neutral-300 transition-all cursor-pointer shadow-xs"
                                >
                                  Prev
                                </button>
                                {[...Array(totalExPages)].map((_, i) => {
                                  const pageNum = i + 1;
                                  return (
                                    <button
                                      key={pageNum}
                                      type="button"
                                      onClick={() => setCategoryExercisePage(pageNum)}
                                      className={`w-9 h-9 rounded-[10px] text-xs font-bold transition-all cursor-pointer ${
                                        categoryExercisePage === pageNum
                                          ? "bg-[#E53935] text-white shadow-xs"
                                          : "bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935] hover:text-[#E53935] text-[#171717] dark:text-neutral-300"
                                      }`}
                                    >
                                      {pageNum}
                                    </button>
                                  );
                                })}
                                <button
                                  type="button"
                                  onClick={() => setCategoryExercisePage(prev => Math.min(prev + 1, totalExPages))}
                                  disabled={categoryExercisePage === totalExPages}
                                  className="px-4 py-2 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935] hover:text-[#E53935] disabled:opacity-40 disabled:cursor-not-allowed rounded-[10px] text-xs font-bold uppercase text-[#171717] dark:text-neutral-300 transition-all cursor-pointer shadow-xs"
                                >
                                  Next
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {/* SECTION 2: CURATED WORKOUT ROUTINES GRID */}
                        {(categoryViewTab === "routines" || categoryViewTab === "all") && (
                          <div className="space-y-6 pt-6">
                            <div className="flex items-center justify-between">
                              <h3 className="text-lg font-bold uppercase text-[#171717] dark:text-white tracking-tight flex items-center gap-2">
                                <Clipboard className="w-5 h-5 text-[#E53935]" />
                                Curated Routines for {currentCat?.name || selectedWorkoutCategory}
                                <span className="text-xs font-mono font-normal text-[#666666] dark:text-neutral-400 lowercase">
                                  ({categoryWorkouts.length} available)
                                </span>
                              </h3>
                              {totalPages > 0 && (
                                <span className="text-xs font-mono text-[#666666] dark:text-neutral-400">
                                  Page {currentPage} of {totalPages}
                                </span>
                              )}
                            </div>

                            {paginatedWorkouts.length === 0 ? (
                              <div className="p-12 text-center border-2 border-dashed border-[#E5E5E5] dark:border-neutral-800 rounded-[18px] bg-white dark:bg-[#121216]">
                                <h4 className="text-base font-bold text-[#171717] dark:text-white uppercase">No multi-exercise routines yet</h4>
                                <p className="text-xs text-[#666666] dark:text-neutral-400 max-w-sm mx-auto mt-1">
                                  You can browse all individual exercises above or launch the program challenge!
                                </p>
                              </div>
                            ) : (
                              <div className="flex flex-col space-y-6 max-w-4xl mx-auto w-full">
                                {paginatedWorkouts.map((workout) => {
                                  const isBookmarked = savedWorkouts.includes(workout.id);
                                  
                                  return (
                                    <div
                                      key={workout.id}
                                      className="group cv-auto bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50 hover:-translate-y-0.5 hover:shadow-xl rounded-2xl p-5 sm:p-6 transition-all duration-200 flex flex-col md:flex-row gap-6 items-center text-left w-full"
                                    >
                                      {/* Frameless Media */}
                                      <div className="relative w-full md:w-80 h-48 bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden rounded-2xl workout-media-frameless shrink-0 flex items-center justify-center">
                                        <OptimizedImage
                                          src={workout.imageUrl}
                                          alt={workout.name}
                                          aspectRatio="16/9"
                                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                                        />
                                        
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            toggleSaveWorkout(workout.id);
                                          }}
                                          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/80 flex items-center justify-center text-neutral-300 hover:text-[#E53935] transition-colors shadow-xs border border-white/15 cursor-pointer z-10"
                                          aria-label="Bookmark Workout"
                                        >
                                          <Heart className={`w-4 h-4 ${isBookmarked ? "text-[#E53935] fill-[#E53935]" : "text-neutral-300"}`} />
                                        </button>

                                        <div className="absolute bottom-3 left-3 bg-black/85 border border-white/15 px-2.5 py-0.5 rounded-full text-[10px] font-bold text-white uppercase z-10">
                                          {workout.targetMuscle}
                                        </div>
                                      </div>

                                      {/* Details & Action */}
                                      <div className="flex-1 w-full flex flex-col justify-between space-y-3">
                                        <div>
                                          <div className="space-y-1 mb-2">
                                            <h4 className="text-lg font-bold text-[#171717] dark:text-white uppercase leading-tight">
                                              {workout.name}
                                            </h4>
                                            <p className="text-xs text-[#666666] dark:text-neutral-400 line-clamp-2 leading-relaxed">
                                              {workout.description}
                                            </p>
                                          </div>

                                          {(() => {
                                            const durInfo = calculateWorkoutDuration(workout);
                                            return (
                                              <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-[#E5E5E5] dark:border-neutral-800 text-[10px] font-mono text-[#666666] dark:text-neutral-400 uppercase tracking-wider">
                                                <div>
                                                  <span className="text-[#777777] dark:text-neutral-500 block mb-0.5">Level</span>
                                                  <span className="font-bold text-[#171717] dark:text-white">{workout.difficulty}</span>
                                                </div>
                                                <div title={durInfo.calculationSummary} className="cursor-help">
                                                  <span className="text-[#777777] dark:text-neutral-500 block mb-0.5">Est. Time</span>
                                                  <span className="font-bold text-[#171717] dark:text-white">{durInfo.formatted}</span>
                                                  {durInfo.totalSets > 0 && (
                                                    <span className="text-[8px] text-[#777777] dark:text-neutral-500 block font-normal -mt-0.5">{durInfo.totalSets} Sets</span>
                                                  )}
                                                </div>
                                                <div>
                                                  <span className="text-[#777777] dark:text-neutral-500 block mb-0.5">Burn</span>
                                                  <span className="font-bold text-[#9A7B1C] dark:text-[#D4AF37]">{workout.caloriesBurned} kcal</span>
                                                </div>
                                              </div>
                                            );
                                          })()}
                                        </div>

                                        <div className="flex items-center gap-3 pt-1">
                                          <button
                                            type="button"
                                            onClick={() => setActiveWorkout(workout)}
                                            className="flex-1 min-h-[42px] py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 hover:border-[#E53935] text-[#171717] dark:text-neutral-200 hover:text-[#E53935] dark:hover:text-white rounded-xl text-xs font-bold uppercase transition-all cursor-pointer flex items-center justify-center gap-1"
                                          >
                                            Details
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const workoutExs = (Array.isArray(workout.exercises) ? workout.exercises : []).map(we => getOrCreateExercise(we.name, exercises));
                                              setActivePlayerSession({
                                                exercises: workoutExs,
                                                title: workout.name
                                              });
                                            }}
                                            className="flex-1 min-h-[42px] py-2.5 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-bold uppercase transition-all cursor-pointer flex items-center justify-center gap-1.5 border-0 shadow-xs"
                                          >
                                            <Play className="w-3.5 h-3.5 fill-white" />
                                            Start Routine
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* Pagination for routines */}
                            {totalPages > 1 && (
                              <div className="flex items-center justify-center gap-2 mt-8 pt-6 border-t border-[#E5E5E5] dark:border-neutral-800">
                                <button
                                  type="button"
                                  onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                                  disabled={currentPage === 1}
                                  className="px-4 py-2 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935] hover:text-[#E53935] disabled:opacity-40 disabled:cursor-not-allowed rounded-[10px] text-xs font-bold uppercase text-[#171717] dark:text-neutral-300 transition-all cursor-pointer shadow-xs"
                                >
                                  Prev
                                </button>
                                {[...Array(totalPages)].map((_, i) => {
                                  const pageNum = i + 1;
                                  return (
                                    <button
                                      key={pageNum}
                                      type="button"
                                      onClick={() => setCurrentPage(pageNum)}
                                      className={`w-9 h-9 rounded-[10px] text-xs font-bold transition-all cursor-pointer ${
                                        currentPage === pageNum
                                          ? "bg-[#E53935] text-white shadow-xs"
                                          : "bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935] hover:text-[#E53935] text-[#171717] dark:text-neutral-300"
                                      }`}
                                    >
                                      {pageNum}
                                    </button>
                                  );
                                })}
                                <button
                                  type="button"
                                  onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                                  disabled={currentPage === totalPages}
                                  className="px-4 py-2 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935] hover:text-[#E53935] disabled:opacity-40 disabled:cursor-not-allowed rounded-[10px] text-xs font-bold uppercase text-[#171717] dark:text-neutral-300 transition-all cursor-pointer shadow-xs"
                                >
                                  Next
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          ) : filteredExercises.length === 0 ? (
            filteredWorkouts.length > 0 && activeSearchTab === "all" ? (
              <div className="p-8 text-center border border-dashed border-[#E5E5E5] dark:border-neutral-800 rounded-2xl bg-white dark:bg-[#121216] shadow-xs">
                <Dumbbell className="w-8 h-8 text-[#777777] dark:text-neutral-500 mx-auto mb-2" />
                <h4 className="text-sm font-bold text-[#171717] dark:text-white">No individual exercise drills found for "{searchQuery || selectedMuscleGroup}"</h4>
                <p className="text-xs text-[#666666] dark:text-neutral-400 max-w-sm mx-auto mt-1">
                  Check out the matching curated workout routines displayed above, or try adjusting your search terms.
                </p>
              </div>
            ) : (
              <div className="p-12 text-center border-2 border-dashed border-[#E5E5E5] dark:border-neutral-800 rounded-2xl bg-white dark:bg-[#121216] shadow-xs">
                <HelpCircle className="w-10 h-10 text-[#E53935] mx-auto mb-3" />
                <h4 className="text-sm font-bold text-[#E53935]">No workouts or exercises match "{searchQuery || selectedMuscleGroup}"</h4>
                <p className="text-xs text-[#666666] dark:text-neutral-400 max-w-sm mx-auto mt-1">Reset filters or browse by target muscle group.</p>
                <button 
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedCategory("All");
                    setSelectedDifficulty("All");
                    setSelectedMuscleGroup("All");
                    setSelectedEquipment("All");
                    setSelectedExerciseType("All");
                    setSelectedTrainingGoal("All");
                    setActiveSearchTab("all");
                  }}
                  className="mt-4 px-5 py-2 bg-[#E53935] hover:bg-[#C62828] text-white text-[10px] font-bold rounded-lg uppercase tracking-widest font-mono transition-all cursor-pointer"
                >
                  Reset Search & Filters
                </button>

                <div className="mt-6 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 max-w-sm mx-auto">
                  <p className="text-[10px] text-[#9A7B1C] dark:text-[#D4AF37] font-mono uppercase mb-2 font-bold">Authoritative Workout Architect:</p>
                  <button
                    onClick={() => setView?.("workout-generator")}
                    className="w-full py-2.5 bg-[#E53935] hover:bg-[#C62828] text-white text-[10px] font-bold uppercase tracking-wider rounded-xl flex items-center justify-center gap-1.5 shadow-md active:scale-95 duration-150 transition-all font-mono cursor-pointer"
                  >
                    <Dumbbell className="w-4 h-4 text-white" />
                    Open Workout Management Desk & Schedule Architect
                  </button>
                </div>
              </div>
            )
          ) : selectedCategory === "All" ? (
            /* CATEGORY-GROUPED PRESENTATION: Organizes workouts strictly by their category */
            <div className="space-y-12">
              {(Object.entries(groupedExercises) as [string, Exercise[]][]).map(([categoryName, categoryList]) => {
                // Show top 6 exercises per category unless actively searching (keeps initial DOM light)
                const topExercises = deferredSearchQuery.trim() ? categoryList : categoryList.slice(0, 6);
                
                return (
                  <div key={categoryName} className="space-y-4 cv-auto-section">
                    {/* Category Section Header */}
                    <div className="flex items-center justify-between border-b border-[#E5E5E5] dark:border-neutral-800 pb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="h-3 w-3 rounded-full bg-[#E53935]" />
                        <h3 className="text-base font-black text-[#171717] dark:text-white tracking-tight uppercase font-mono">
                          {categoryName} Workouts
                        </h3>
                        <span className="text-[9px] bg-[#E53935]/15 text-[#E53935] border border-[#E53935]/30 font-mono px-2 py-0.5 rounded-full font-extrabold uppercase">
                          {categoryList.length} {categoryList.length === 1 ? "drill" : "drills"}
                        </span>
                      </div>
                      
                      <button
                        type="button"
                        onClick={() => {
                          triggerLiveLoad(`Opening full ${categoryName} suite...`, 350, () => {
                            setSelectedCategory(categoryName);
                          });
                        }}
                        className="text-xs font-mono font-bold text-[#E53935] hover:text-[#171717] dark:hover:text-white flex items-center gap-1 transition-all cursor-pointer"
                      >
                        View All {categoryName}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Category Exercise Grid */}
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {topExercises.map((ex) => {
                          const isSaved = savedWorkouts.includes(ex.id);
                          const needsUpgrade = ex.isPremium && !isUserPremium;
                          
                          return (
                            <div
                              key={ex.id}
                              className="group cv-auto relative flex flex-col justify-between overflow-hidden rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50 hover:-translate-y-1 active:scale-[0.98] hover:shadow-xl transition-all duration-200"
                            >
                            {/* Visual Media Block */}
                            <div className="relative w-full aspect-[16/10] bg-[#141419] overflow-hidden flex items-center justify-center border-b border-[#E5E5E5] dark:border-neutral-800">
                              <WorkoutVisual 
                                exerciseId={ex.id}
                                category={ex.category} 
                                muscleGroups={ex.muscleGroups} 
                                exerciseName={ex.name} 
                                className="w-full h-full object-contain" 
                                customMediaUrl={ex.customMediaUrl}
                                customMediaType={ex.customMediaType}
                                isCard={true}
                              />
                              
                              {/* Premium Badge */}
                              {ex.isPremium && (
                                <div className="absolute top-3 left-3 bg-[#E53935] text-white text-[9px] font-black uppercase px-2 py-0.5 rounded shadow-sm flex items-center gap-1 z-20">
                                  <Sparkles className="w-3 h-3 text-[#D4AF37] fill-[#D4AF37]" />
                                  PREMIUM
                                </div>
                              )}

                              {/* Difficulty Label */}
                              <div className="absolute top-3 right-3 bg-black/80 text-white text-[9px] font-sans font-bold uppercase px-2.5 py-1 rounded border border-white/15 z-20">
                                {ex.difficulty}
                              </div>
                            </div>

                            {/* Content Body Block */}
                            <div className="p-5 flex flex-col justify-between flex-1 bg-white dark:bg-[#121216]">
                              <div>
                                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                  <span className="text-[9px] text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-sans tracking-wide font-bold">{ex.category}</span>
                                  {isExplicitlyMarkedWomenWorkout(ex) && (
                                    <span className="text-[9px] bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30 px-1.5 py-0.5 rounded font-bold uppercase tracking-wide">
                                      Women Confidence
                                    </span>
                                  )}
                                </div>
                                <h3 className="font-sans font-black text-base text-[#171717] dark:text-white tracking-tight leading-snug group-hover:text-[#E53935] transition-colors">
                                  {ex.name}
                                </h3>
                                <p className="text-xs text-[#666666] dark:text-neutral-400 mt-1 line-clamp-2">
                                  {(Array.isArray(ex.instructions) && ex.instructions[0]) ? ex.instructions[0] : (typeof ex.instructions === "string" && (ex.instructions as string).trim() ? ex.instructions : (ex.movementExecution || "Execute movement with strict form."))} Focus on perfect execution.
                                </p>

                                <div className="mt-4 flex flex-wrap gap-1.5">
                                  {(Array.isArray(ex.equipment) ? ex.equipment : [String(ex.equipment || "Bodyweight")]).map((eq) => (
                                    <span key={eq} className="bg-[#F7F7F7] dark:bg-[#18181D] text-[9px] font-sans font-extrabold text-[#525252] dark:text-neutral-300 px-2 py-1 rounded uppercase border border-[#E5E5E5] dark:border-neutral-800">
                                      {eq}
                                    </span>
                                  ))}
                                </div>
                              </div>

                              {/* Action trigger footer */}
                              <div className="mt-6 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    triggerLiveLoad("Updating saved collection...", 300, () => toggleSaveWorkout(ex.id));
                                  }}
                                  className={`text-[10px] px-2.5 py-2 rounded-lg font-bold uppercase transition-all cursor-pointer ${
                                    isSaved 
                                      ? "bg-[#E53935]/15 text-[#E53935] border border-[#E53935]/40"
                                      : "border border-[#E5E5E5] dark:border-neutral-700 hover:border-[#E53935] text-[#525252] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white"
                                  }`}
                                >
                                  {isSaved ? "Saved" : "Save"}
                                </button>

                                {isUserPremium && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setAddingToProgramExercise(ex);
                                      setSelectedTargetProgramId(customPrograms[0]?.id || "new");
                                      setNewProgramName("");
                                      setTargetProgramDay("Day 1");
                                      setTargetSets(3);
                                      setTargetReps(10);
                                      setTargetNotes("");
                                      setProgramAddSuccess(false);
                                    }}
                                    className="px-2 py-2 rounded-lg text-[10px] font-bold border border-[#E5E5E5] dark:border-neutral-700 hover:border-[#D4AF37] text-[#9A7B1C] dark:text-[#D4AF37] flex items-center gap-1 uppercase transition-all cursor-pointer select-none"
                                  >
                                    <PlusCircle className="w-3.5 h-3.5 text-[#D4AF37]" />
                                    + Program
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={() => {
                                    triggerLiveLoad(`Analyzing execution for ${ex.name}...`, 400, () => handleOpenDetail(ex));
                                  }}
                                  className="px-4 py-2 rounded-lg text-[10px] font-bold text-white uppercase bg-[#E53935] hover:bg-[#C62828] flex items-center gap-1.5 transition shadow-sm hover:shadow cursor-pointer"
                                >
                                  {ex.isPremium ? (
                                    <>
                                      <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] fill-[#D4AF37]" />
                                      Premium Tech
                                    </>
                                  ) : (
                                    <>
                                      View Technique
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>

                            {/* Premium Upgrade Overlay if free (Disabled to allow direct Technique views) */}
                            {false && needsUpgrade && (
                              <div className="absolute inset-0 z-10 bg-[#E53935]/95 p-6 flex flex-col justify-center items-center text-center text-white">
                                <div className="h-10 w-10 bg-white/15 text-white border border-white/20 rounded-full flex items-center justify-center mb-2 animate-bounce">
                                  <Lock className="w-5 h-5" />
                                </div>
                                <h4 className="text-xs font-black tracking-wider uppercase text-white">Premium Locked</h4>
                                <p className="text-[10px] text-red-100 max-w-xs mt-1 leading-snug font-medium">
                                  Unlock step-by-step master tutorials, target anatomy maps, and interactive performance tracking.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    triggerLiveLoad("Loading premium gateway...", 400, () => handleOpenDetail(ex));
                                  }}
                                  className="mt-3 px-4 py-2 bg-white text-[#E53935] text-[10px] font-black uppercase rounded-lg shadow-sm hover:bg-red-50 transition-all cursor-pointer"
                                >
                                  Preview Benefits
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* SINGLE CATEGORY FULL LIST VIEW WITH PAGINATION */
            <div className="space-y-8">
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {displayedExercises.map((ex) => {
                    const isSaved = savedWorkouts.includes(ex.id);
                    const needsUpgrade = ex.isPremium && !isUserPremium;
                    
                    return (
                      <div
                        key={ex.id}
                        className="group cv-auto relative flex flex-col justify-between overflow-hidden rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50 hover:-translate-y-1 active:scale-[0.98] hover:shadow-xl transition-all duration-200"
                      >
                      {/* Visual Media Block */}
                      <div className="relative w-full aspect-[16/10] bg-[#141419] overflow-hidden flex items-center justify-center border-b border-[#E5E5E5] dark:border-neutral-800">
                        <WorkoutVisual 
                          exerciseId={ex.id}
                          category={ex.category} 
                          muscleGroups={ex.muscleGroups} 
                          exerciseName={ex.name} 
                          className="w-full h-full object-contain" 
                          customMediaUrl={ex.customMediaUrl}
                          customMediaType={ex.customMediaType}
                          isCard={true}
                        />
                        
                        {/* Premium Badge */}
                        {ex.isPremium && (
                          <div className="absolute top-3 left-3 bg-[#E53935] text-white text-[9px] font-black uppercase px-2 py-0.5 rounded shadow-sm flex items-center gap-1 z-20">
                            <Sparkles className="w-3 h-3 text-[#D4AF37] fill-[#D4AF37]" />
                            PREMIUM
                          </div>
                        )}

                        {/* Difficulty Label */}
                        <div className="absolute top-3 right-3 bg-black/80 text-white text-[9px] font-sans font-bold uppercase px-2.5 py-1 rounded border border-white/15 z-20">
                          {ex.difficulty}
                        </div>
                      </div>

                      {/* Content Body Block */}
                      <div className="p-5 flex flex-col justify-between flex-1 bg-white dark:bg-[#121216]">
                        <div>
                          <div className="text-[9px] text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-sans tracking-wide mb-1.5 font-bold">{ex.category}</div>
                          <h3 className="font-sans font-black text-base text-[#171717] dark:text-white tracking-tight leading-snug group-hover:text-[#E53935] transition-colors">
                            {ex.name}
                          </h3>
                          <p className="text-xs text-[#666666] dark:text-neutral-400 mt-1 line-clamp-2">
                            {(Array.isArray(ex.instructions) && ex.instructions[0]) ? ex.instructions[0] : (typeof ex.instructions === "string" && (ex.instructions as string).trim() ? ex.instructions : (ex.movementExecution || "Execute movement with strict form."))} Focus on perfect execution.
                          </p>

                          <div className="mt-4 flex flex-wrap gap-1.5">
                            {(Array.isArray(ex.equipment) ? ex.equipment : [String(ex.equipment || "Bodyweight")]).map((eq) => (
                              <span key={eq} className="bg-[#F7F7F7] dark:bg-[#18181D] text-[9px] font-sans font-extrabold text-[#525252] dark:text-neutral-300 px-2 py-1 rounded uppercase border border-[#E5E5E5] dark:border-neutral-800">
                                {eq}
                              </span>
                            ))}
                          </div>
                        </div>

                        {/* Action trigger footer */}
                        <div className="mt-6 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              triggerLiveLoad("Updating saved collection...", 300, () => toggleSaveWorkout(ex.id));
                            }}
                            className={`text-[10px] px-2.5 py-2 rounded-lg font-bold uppercase transition-all cursor-pointer ${
                              isSaved 
                                ? "bg-[#E53935]/15 text-[#E53935] border border-[#E53935]/40"
                                : "border border-[#E5E5E5] dark:border-neutral-700 hover:border-[#E53935] text-[#525252] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white"
                            }`}
                          >
                            {isSaved ? "Saved" : "Save"}
                          </button>

                          {isUserPremium && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setAddingToProgramExercise(ex);
                                setSelectedTargetProgramId(customPrograms[0]?.id || "new");
                                setNewProgramName("");
                                setTargetProgramDay("Day 1");
                                setTargetSets(3);
                                setTargetReps(10);
                                setTargetNotes("");
                                setProgramAddSuccess(false);
                              }}
                              className="px-2 py-2 rounded-lg text-[10px] font-bold border border-[#E5E5E5] dark:border-neutral-700 hover:border-[#D4AF37] text-[#9A7B1C] dark:text-[#D4AF37] flex items-center gap-1 uppercase transition-all cursor-pointer select-none"
                            >
                              <PlusCircle className="w-3.5 h-3.5 text-[#D4AF37]" />
                              + Program
                            </button>
                          )}

                           <button
                            type="button"
                            onClick={() => {
                              triggerLiveLoad(`Analyzing execution for ${ex.name}...`, 400, () => handleOpenDetail(ex));
                            }}
                            className="px-4 py-2 rounded-lg text-[10px] font-bold text-white uppercase bg-[#E53935] hover:bg-[#C62828] flex items-center gap-1.5 transition shadow-sm hover:shadow cursor-pointer"
                          >
                            {ex.isPremium ? (
                              <>
                                <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] fill-[#D4AF37]" />
                                Premium Tech
                              </>
                            ) : (
                              <>
                                View Technique
                                <ChevronRight className="w-3.5 h-3.5" />
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Premium Upgrade Overlay if free (Disabled to allow direct Technique views) */}
                      {false && needsUpgrade && (
                        <div className="absolute inset-0 z-10 bg-[#E53935]/95 p-6 flex flex-col justify-center items-center text-center text-white">
                          <div className="h-10 w-10 bg-white/15 text-white border border-white/20 rounded-full flex items-center justify-center mb-2 animate-bounce">
                            <Lock className="w-5 h-5" />
                          </div>
                          <h4 className="text-xs font-black tracking-wider uppercase text-white">Premium Locked</h4>
                          <p className="text-[10px] text-red-100 max-w-xs mt-1 leading-snug font-medium">
                            Unlock step-by-step master tutorials, target anatomy maps, and interactive performance tracking.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              triggerLiveLoad("Loading premium gateway...", 400, () => handleOpenDetail(ex));
                            }}
                            className="mt-3 px-4 py-2 bg-white text-[#E53935] text-[10px] font-black uppercase rounded-lg shadow-sm hover:bg-red-50 transition-all cursor-pointer"
                          >
                            Preview Benefits
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Show more button if un-searched category exercises exceed visibleCount */}
              {!deferredSearchQuery.trim() && filteredExercises.length > visibleCount && (
                <div className="flex justify-center pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setVisibleCount((prev) => prev + 24);
                    }}
                    className="px-6 py-3 bg-[#E53935] hover:bg-[#C62828] text-white font-extrabold text-[11px] font-mono uppercase tracking-wider rounded-xl transition shadow hover:shadow-md cursor-pointer"
                  >
                    Load More Exercises ({filteredExercises.length - visibleCount} remaining)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 6. CURATED WORKOUTS DEDICATED TAB RENDER */}
      {activeSearchTab === "workouts" && (
        <div className="space-y-6">
          {(searchQuery || selectedMuscleGroup !== "All" || selectedDifficulty !== "All") && (
            <div className="p-4 rounded-xl border border-[#E53935]/30 bg-[#E53935]/10 text-xs text-[#171717] dark:text-white font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in">
              <div>
                <span className="uppercase tracking-widest text-[9px] block text-[#9A7B1C] dark:text-[#D4AF37] font-mono">Curated Workout Routines</span>
                <span className="text-sm font-black">
                  {filteredWorkouts.length} {filteredWorkouts.length === 1 ? "routine" : "routines"} matching criteria
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedMuscleGroup("All");
                  setSelectedDifficulty("All");
                }}
                className="text-[10px] bg-white dark:bg-[#18181D] hover:bg-[#E53935] border border-[#E5E5E5] dark:border-neutral-700 py-1 px-2.5 rounded-md tracking-wider font-mono font-bold text-[#171717] dark:text-white hover:text-white transition-colors cursor-pointer self-start sm:self-auto"
              >
                Reset Filters
              </button>
            </div>
          )}

          {filteredWorkouts.length === 0 ? (
            <div className="p-12 text-center border-2 border-dashed border-[#E5E5E5] dark:border-neutral-800 rounded-2xl bg-white dark:bg-[#121216] shadow-xs">
              <HelpCircle className="w-10 h-10 text-[#E53935] mx-auto mb-3" />
              <h4 className="text-sm font-bold text-[#171717] dark:text-white">No workout routines match the criteria</h4>
              <p className="text-xs text-[#666666] dark:text-neutral-400 max-w-sm mx-auto mt-1">
                Try searching for muscle groups like "Chest", "Legs", or "Core", or check individual exercises.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSelectedMuscleGroup("All");
                  setSelectedDifficulty("All");
                  setActiveSearchTab("all");
                }}
                className="mt-4 px-5 py-2 bg-[#E53935] hover:bg-[#C62828] text-white text-[10px] font-bold rounded-lg uppercase tracking-widest font-mono transition-all cursor-pointer"
              >
                Show All Workouts
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {filteredWorkouts.map((workout) => renderWorkoutCard(workout))}
            </div>
          )}
        </div>
      )}

      {/* 7. WEIGHT LOSS MEAL PLANS TAB (Visible strictly when searching weight loss) */}
      {activeSearchTab === "mealplans" && (
        <div className="space-y-6">
          <div className="p-4 rounded-xl border border-dashed border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/20 text-xs text-[#444444] dark:text-neutral-300 flex gap-2">
            <Apple className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="font-extrabold uppercase font-mono text-[10px] tracking-wider leading-none mb-1 text-emerald-700 dark:text-emerald-400">SHRED MEAL PLANS IDENTIFIED</p>
              These meal guidelines correspond dynamically to the Weight Loss, Fat Loss, and Lean Toning programs. They are formatted with optimal macro divisions favoring rapid metabolization.
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {filteredMealPlans.map(prog => (
              <div key={prog.id} className="p-5 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#121216] shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 text-[8px] font-mono px-2 py-0.5 rounded font-extrabold uppercase tracking-wider">
                      MEAL TEMPLATE FOR: {prog.name}
                    </span>
                  </div>
                  <h4 className="text-base font-black text-[#171717] dark:text-white leading-tight">Pro Shredding Nutrition Formula</h4>
                  <p className="text-xs text-[#666666] dark:text-neutral-400 mt-1 mb-4 leading-normal">
                    This profile focuses on continuous metabolic processing while keeping energy substrates replenished.
                  </p>

                  {/* Render the program specific meal details */}
                  <div className="p-4 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs">
                    <p className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 font-extrabold uppercase tracking-widest mb-2 flex items-center gap-1">
                      <Clipboard className="w-3.5 h-3.5" />
                      MEAL SPLITS
                    </p>
                    <p className="text-[#444444] dark:text-neutral-300 leading-relaxed font-sans mt-2 whitespace-pre-line">
                      {prog.schedule.find(s => s.mealPlan)?.mealPlan || "Macro Strategy: High Protein Lean Shred Plan. Minimize high carbohydrates; prioritize leafy greens, egg whites, raw veggies and lean poultry targets."}
                    </p>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-4">
                  <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400 uppercase tracking-widest">MACROS: Lean Deficit Formula</span>
                  <button 
                    onClick={() => handleOpenProgram(prog)}
                    className="text-xs font-bold text-[#9A7B1C] dark:text-[#D4AF37] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    View Associated Exercises
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 9. PREMIUM PROGRAM DETAILS OVERLAY / MODAL SCHEDULES */}
      {selectedProgram && (
        <div 
          id="program-cohort-detail" 
          onClick={(e) => { if (e.target === e.currentTarget) setSelectedProgram(null); }}
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-sm cursor-pointer p-2 sm:p-4"
        >
          <div className="w-full max-w-2xl max-h-[92vh] sm:max-h-[88vh] bg-white dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl shadow-2xl flex flex-col relative cursor-default animate-slide-down overflow-hidden">
            
            {/* Header */}
            <div className="p-6 bg-[#F7F7F7] dark:bg-[#121216] border-b border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between flex-shrink-0">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[9px] font-mono font-bold uppercase text-[#9A7B1C] dark:text-[#D4AF37] bg-[#D4AF37]/10 border border-[#D4AF37]/30 px-2.5 py-1 rounded-full">
                    {selectedProgram.category}
                  </span>
                  {(() => {
                    const dur = calculateProgramWorkoutDuration(selectedProgram.id, exercises);
                    return (
                      <span className="text-[9px] font-mono font-bold uppercase text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2.5 py-1 rounded-full flex items-center gap-1 shadow-xs" title={dur.calculationSummary}>
                        <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                        {dur.formatted} / session ({dur.totalSets} sets)
                      </span>
                    );
                  })()}
                </div>
                <h3 className="text-lg font-black text-[#171717] dark:text-white mt-1.5">{selectedProgram.name}</h3>
              </div>
              <button 
                type="button"
                onClick={() => setSelectedProgram(null)}
                className="p-1.5 rounded-full text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-6 space-y-6 text-[#444444] dark:text-neutral-300 overflow-y-auto flex-1">
              
              <div>
                <h5 className="text-[10px] font-bold text-[#666666] dark:text-neutral-400 font-mono uppercase tracking-widest mb-1">PROGRAM DESCRIPTION</h5>
                <p className="text-xs text-[#444444] dark:text-neutral-300 leading-relaxed">{selectedProgram.description}</p>
              </div>

              {/* Single Active Day Training View (7-day repeat hidden on public modal) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h5 className="text-[10px] font-bold text-[#666666] dark:text-neutral-400 font-mono uppercase tracking-widest">ACTIVE DAY TRAINING</h5>
                  {selectedProgram.schedule.length > 1 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedProgramDayIdx((prev) =>
                            prev <= 0 ? selectedProgram.schedule.length - 1 : prev - 1
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[11px] font-bold text-[#171717] dark:text-neutral-300 hover:border-[#E53935] cursor-pointer"
                      >
                        ← Prev Day
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedProgramDayIdx((prev) =>
                            prev >= selectedProgram.schedule.length - 1 ? 0 : prev + 1
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-[#E53935] text-[11px] font-bold text-white hover:bg-[#C62828] cursor-pointer"
                      >
                        Next Day →
                      </button>
                    </div>
                  )}
                </div>

                {(() => {
                  const safeIdx = Math.min(
                    Math.max(0, selectedProgramDayIdx),
                    Math.max(0, selectedProgram.schedule.length - 1)
                  );
                  const sch = selectedProgram.schedule[safeIdx];
                  if (!sch) return null;
                  const cycleDay = safeIdx + 1;
                  const enginePlan = getWorkoutForProgramAndDay(selectedProgram.id, cycleDay, exercises, { fitnessLevel: resolveAthleteTier(user) });
                  const dayFocus = enginePlan.meta.title || enginePlan.meta.category || sch.focus;
                  const allOverrides = getScheduleOverrides();
                  const normProgId = normalizeProgramId(selectedProgram.id);
                  const progOvr = allOverrides[selectedProgram.id] || (normProgId !== selectedProgram.id ? allOverrides[normProgId] : undefined);
                  const hasExplicitOverride = Boolean(resolveProgramDayOverride(progOvr, cycleDay));
                  const dayExercises = hasExplicitOverride
                    ? (enginePlan.exercises || []).map(e => e.exerciseName || (e as any).name)
                    : ((enginePlan.exercises && enginePlan.exercises.length > 0)
                        ? enginePlan.exercises.map(e => e.exerciseName || (e as any).name)
                        : sch.exercises);

                  return (
                    <div key={`sch-${selectedProgram.id}-${sch.day}`} className="p-4 rounded-xl bg-[#F7F7F7] dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-xs text-left">
                      <div className="flex items-center justify-between border-b border-[#E5E5E5] dark:border-neutral-800 pb-2 mb-2">
                        <span className="font-extrabold text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono tracking-wider">{sch.day}</span>
                        <span className="text-[10px] font-semibold text-[#171717] dark:text-neutral-200">{dayFocus}</span>
                      </div>

                      <div className="space-y-2 mt-2">
                        <p className="text-[10px] font-bold text-[#666666] dark:text-neutral-400 uppercase font-mono">TARGET EXERCISES:</p>
                        <div className="flex flex-wrap gap-2">
                          {dayExercises.map((exName) => {
                            const match = findMatchingExercise(exercises, null, exName);
                            return (
                              <button
                                key={match?.id || `sch-ex-${selectedProgram.id}-${sch.day}-${exName}`}
                                type="button"
                                onClick={() => {
                                  if (match) {
                                    handleOpenDetail(match);
                                  } else {
                                    setLibraryNotice(`To practice ${exName}, search for it in the Exercises library list.`);
                                  }
                                }}
                                className="px-3 py-1 bg-white dark:bg-[#18181D] hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 text-[#171717] dark:text-white font-sans text-[11px] rounded border border-[#E5E5E5] dark:border-neutral-700 hover:border-[#E53935]/50 transition flex items-center gap-1 group cursor-pointer"
                              >
                                <Play className="w-2.5 h-2.5 text-[#E53935] group-hover:scale-110" />
                                {exName}
                                <span className="text-[8px] text-[#666666] dark:text-neutral-400 group-hover:text-[#9A7B1C] dark:group-hover:text-[#D4AF37] ml-1">→ VIEW</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {sch.mealPlan && (
                        <div className="mt-4 pt-3 border-t border-[#E5E5E5] dark:border-neutral-800">
                          <p className="text-[10px] font-bold text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono flex items-center gap-1 mb-1">
                            <Apple className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            INTEGRATED DIET & MACRO LOGS:
                          </p>
                          <p className="text-[11px] text-[#444444] dark:text-neutral-300 bg-white dark:bg-[#18181D] p-2.5 rounded-lg border border-[#E5E5E5] dark:border-neutral-800 leading-relaxed italic">
                            {sch.mealPlan}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {libraryNotice && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center justify-between gap-2">
                  <span>{libraryNotice}</span>
                  <button
                    type="button"
                    onClick={() => setLibraryNotice(null)}
                    className="text-[10px] font-mono uppercase underline cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Status and Active Sign-In checks */}
              <div className="p-4 rounded-2xl bg-[#E53935]/10 border border-[#E53935]/30 flex items-center justify-between text-xs gap-3">
                <div>
                  <p className="font-extrabold text-[#171717] dark:text-white uppercase font-mono tracking-wider leading-none">READY FOR DEPLOYMENT</p>
                  <p className="text-[#444444] dark:text-neutral-300 mt-1 leading-none">Press below to save schedules directly to dashboard charts.</p>
                </div>
                {user ? (
                  <button
                    onClick={() => {
                      setLibraryNotice(`Enrolled in: ${selectedProgram.name}. Check your Dashboard schedule for today's logs.`);
                      setTimeout(() => setSelectedProgram(null), 900);
                    }}
                    className="px-4 py-2 bg-[#E53935] hover:bg-[#C62828] font-extrabold uppercase text-[10px] font-mono tracking-wide text-white rounded-lg transition shadow cursor-pointer"
                  >
                    Start Training Now
                  </button>
                ) : (
                  <span className="text-[#666666] dark:text-neutral-400 italic text-[10px]">Sign-in to trigger tracking</span>
                )}
              </div>

            </div>
          </div>
        </div>
      )}

      {/* 6. Premium Single-Click Add to Custom Program Dialog Overlay */}
      {addingToProgramExercise && (
        <div className="fixed inset-0 z-[120] overflow-y-auto bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 max-w-md w-full overflow-hidden shadow-2xl relative">
            
            {/* Modal Header */}
            <div className="p-6 bg-[#F7F7F7] dark:bg-[#18181D] border-b border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-white flex items-center justify-between">
              <div>
                <span className="text-[9px] font-mono font-black uppercase bg-[#E53935]/15 text-[#9A7B1C] dark:text-[#D4AF37] py-0.5 px-2.5 rounded-full tracking-wider border border-[#D4AF37]/30">
                  AlexFitnessHub Premium Tool
                </span>
                <h3 className="text-lg font-black tracking-tight mt-1.5 text-[#171717] dark:text-white">Add to Custom Program</h3>
              </div>
              <button
                type="button"
                onClick={() => setAddingToProgramExercise(null)}
                className="p-1.5 hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <form onSubmit={handleAddExerciseToProgram} className="p-6 space-y-4">
              
              {/* Selected exercise info */}
              <div className="p-3 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl flex items-center gap-3">
                <div className="p-2 bg-[#E53935]/15 text-[#E53935] rounded-xl font-mono text-xs font-black border border-[#E53935]/30">
                  Ex
                </div>
                <div>
                  <p className="text-xs text-[#666666] dark:text-neutral-400 font-mono uppercase tracking-wider font-extrabold">Active Drill</p>
                  <p className="text-sm font-black text-[#171717] dark:text-white">{addingToProgramExercise.name}</p>
                </div>
              </div>

              {programAddSuccess ? (
                <div className="py-6 flex flex-col items-center justify-center text-center space-y-3 animate-fade-in">
                  <div className="h-12 w-12 rounded-full bg-emerald-500/20 flex items-center justify-center border border-emerald-500/30">
                    <CheckCircle className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
                  </div>
                  <div>
                    <h4 className="text-sm font-black text-emerald-600 dark:text-emerald-400">Exercise Appended Successfully!</h4>
                    <p className="text-xs text-[#666666] dark:text-neutral-400 mt-1">Saved to your permanent custom kinesiologist program index.</p>
                  </div>
                </div>
              ) : (
                <>
                  {/* Select Program */}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono tracking-wider">Select Target Program</label>
                    <select
                      value={selectedTargetProgramId}
                      onChange={(e) => setSelectedTargetProgramId(e.target.value)}
                      className="w-full p-2.5 bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] transition-all cursor-pointer"
                    >
                      <option value="new">+ Create A Brand New Workout Program</option>
                      {customPrograms.map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* If brand new, program name */}
                  {selectedTargetProgramId === "new" && (
                    <div className="space-y-1 animate-fade-in">
                      <label className="block text-[10px] font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono tracking-wider">New Program Name</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Bulk Muscle Protocol, Summer Split"
                        value={newProgramName}
                        onChange={(e) => setNewProgramName(e.target.value)}
                        className="w-full p-2.5 bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                      />
                    </div>
                  )}

                  {/* Program Day */}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono tracking-wider">Target Training Day</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Monday, Day 1, Upper Body"
                      value={targetProgramDay}
                      onChange={(e) => setTargetProgramDay(e.target.value)}
                      className="w-full p-2.5 bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                    />
                  </div>

                  {/* Sets & Reps */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono tracking-wider">Target Sets</label>
                      <input
                        type="number"
                        min="1"
                        max="20"
                        required
                        value={targetSets}
                        onChange={(e) => setTargetSets(parseInt(e.target.value) || 3)}
                        className="w-full p-2.5 bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[10px] font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono tracking-wider">Target Reps</label>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        required
                        value={targetReps}
                        onChange={(e) => setTargetReps(parseInt(e.target.value) || 10)}
                        className="w-full p-2.5 bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                      />
                    </div>
                  </div>

                  {/* Custom Coaching Notes */}
                  <div className="space-y-1">
                    <label className="block text-[10px] font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase font-mono tracking-wider">Execution Notes</label>
                    <textarea
                      placeholder="e.g. Squeeze for 2s at peak tension, slow eccentrics."
                      value={targetNotes}
                      onChange={(e) => setTargetNotes(e.target.value)}
                      rows={2}
                      className="w-full p-2.5 bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-700 rounded-xl text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] resize-none"
                    />
                  </div>

                  {/* Form Footer Action Buttons */}
                  <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E5E5E5] dark:border-neutral-800">
                    <button
                      type="button"
                      onClick={() => setAddingToProgramExercise(null)}
                      className="px-4 py-2 border border-[#E5E5E5] dark:border-neutral-700 hover:bg-[#F7F7F7] dark:hover:bg-neutral-800 text-[#444444] dark:text-neutral-300 text-xs font-bold uppercase rounded-xl transition-all cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2.5 bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase rounded-xl tracking-wide shadow flex items-center gap-1.5 transition-all cursor-pointer"
                    >
                      <CheckCircle className="w-4 h-4 text-white" />
                      Add to Program
                    </button>
                  </div>
                </>
              )}

            </form>

          </div>
        </div>
      )}
        </>
      )}

      {/* Celebratory Workout Completion Modal with Live Countdown Timer */}
      {celebrationModalData && (
        <WorkoutCelebrationModal
          isOpen={celebrationModalData.isOpen}
          onClose={() => setCelebrationModalData(null)}
          programId={celebrationModalData.programId}
          programName={celebrationModalData.programName}
          completedDay={celebrationModalData.completedDay}
          totalDays={celebrationModalData.totalDays}
          streakCount={celebrationModalData.streakCount}
          caloriesBurned={celebrationModalData.caloriesBurned}
          exercisesCompletedCount={celebrationModalData.exercisesCompletedCount}
          onContinue={() => setCelebrationModalData(null)}
        />
      )}

      </div>
    </div>
  );
}

// ==========================================
// CUSTOM WORKOUT PERFORMANCE FILE UPLOADER
// ==========================================
function CustomPerformanceUpload({ 
  exercise, 
  uploadExerciseMedia 
}: { 
  exercise: Exercise;
  uploadExerciseMedia: (exerciseId: string, mediaUrl: string | null, mediaType?: "image" | "video") => void;
}) {
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const processFile = async (file: File) => {
    if (!file) return;
    setLoading(true);
    setErrorMsg("");

    const fileType = file.type;
    const isVideo = fileType.startsWith("video/");
    const isImage = fileType.startsWith("image/");

    if (!isVideo && !isImage) {
      setErrorMsg("Please upload an image, GIF, or video file.");
      setLoading(false);
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg("File size exceeds 15MB. Please upload a smaller clip or GIF.");
      setLoading(false);
      return;
    }

    try {
      const mediaType = isVideo ? "video" : "image";
      const finalCloudUrl = await uploadMediaToCloud(file, exercise.id, mediaType);
      await saveExerciseMediaToDatabase(exercise.id, finalCloudUrl, mediaType);
      uploadExerciseMedia(exercise.id, finalCloudUrl, mediaType);
    } catch (err: any) {
      console.error("WorkoutLibrary media upload error:", err);
      setErrorMsg("An error occurred during cloud upload: " + (err?.message || "Unknown error"));
    } finally {
      setLoading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
      e.target.value = "";
    }
  };

  const handleReset = () => {
    uploadExerciseMedia(exercise.id, null);
  };

  return (
    <div 
      id={`upload-zone-${exercise.id}`}
      className="mt-4 p-4 rounded-xl border border-dashed border-[#E5E5E5] dark:border-neutral-700 bg-[#F7F7F7] dark:bg-[#18181D] transition-colors"
    >
      <div className="flex items-center justify-between mb-3">
        <h5 className="text-[11px] font-bold font-mono uppercase tracking-wider text-[#171717] dark:text-neutral-200 flex items-center gap-1.5">
          <UploadCloud className="w-3.5 h-3.5 text-[#9A7B1C] dark:text-[#D4AF37]" />
          Workout Performance Media
        </h5>
        {exercise.customMediaUrl && (
          <button
            type="button"
            id={`reset-media-btn-${exercise.id}`}
            onClick={handleReset}
            className="p-1 px-2 hover:bg-[#E53935]/15 hover:text-[#E53935] text-[#666666] dark:text-neutral-400 text-[10px] uppercase font-mono font-bold rounded flex items-center gap-1 transition cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            Reset Custom Media
          </button>
        )}
      </div>

      {exercise.customMediaUrl ? (
        <div className="p-3.5 rounded-lg border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#121216] flex items-center gap-3">
          {exercise.customMediaType === "video" ? (
            <div className="p-2.5 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 rounded-lg">
              <FileVideo className="w-5 h-5" />
            </div>
          ) : (
            <div className="p-2.5 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 rounded-lg">
              <FileImage className="w-5 h-5" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-[#171717] dark:text-white truncate">Custom Demonstration Active</p>
            <p className="text-[10px] text-[#666666] dark:text-neutral-400 mt-0.5 font-mono">Format: {exercise.customMediaType}</p>
          </div>
          <span className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 text-[9px] font-mono font-bold py-0.5 px-2 rounded uppercase">
            Active
          </span>
        </div>
      ) : (
        <div
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center p-6 border border-dashed rounded-lg text-center cursor-pointer transition ${
            dragActive 
              ? "border-[#E53935] bg-[#E53935]/10" 
              : "border-[#D4D4D4] dark:border-neutral-700 hover:border-neutral-500 bg-white dark:bg-[#121216]"
          }`}
          onClick={() => document.getElementById(`file-upload-input-${exercise.id}`)?.click()}
        >
          <input
            type="file"
            id={`file-upload-input-${exercise.id}`}
            className="hidden"
            accept="image/*,video/*"
            onChange={handleFileInput}
          />
          {loading ? (
            <div className="flex flex-col items-center">
              <div className="w-5 h-5 border-2 border-[#E53935] border-t-transparent rounded-full animate-spin mb-2" />
              <p className="text-xs text-[#666666] dark:text-neutral-400">Reading media data...</p>
            </div>
          ) : (
            <>
              <p className="text-xs font-medium text-[#171717] dark:text-neutral-200">
                Drag & drop your demo performance clip, GIF, or photo
              </p>
              <p className="text-[10px] text-[#666666] dark:text-neutral-400 mt-1">
                or <span className="text-[#9A7B1C] dark:text-[#D4AF37] font-bold decoration-dotted underline">browse local drive</span> (max 15MB)
              </p>
            </>
          )}
        </div>
      )}

      {errorMsg && (
        <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400 mt-2 font-sans flex items-center gap-1">
          <span>&#9888;</span> {errorMsg}
        </p>
      )}
    </div>
  );
}
