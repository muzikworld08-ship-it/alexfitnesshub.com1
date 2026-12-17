import type { CardioActivityType } from "../types/cardio";
import type { SequentialWorkoutExercise } from "./sequentialWorkoutPlayer";

export interface CardioLaunchConfig {
  activityType: CardioActivityType;
  sportLabel: string;
  modeLabel: "Outdoor GPS" | "Indoor Timer";
  plannedMinutes?: number;
  plannedDistanceKm?: number;
}

const CARDIO_CATEGORIES = new Set([
  "cardio",
  "conditioning",
  "cardio_intervals",
  "cardio intervals",
  "endurance",
  "hiit",
  "running",
  "walking",
  "cycling",
  "aerobic"
]);

const CARDIO_KEYWORD_REGEX =
  /\b(walk(?:ing)?|power\s*walk|incline\s*walk|12-3-30|run(?:ning)?|jog(?:ging)?|sprint(?:s|ing)?|cycle|cycling|bike|biking|spin(?:ning)?|treadmill|jump\s*rope|skipping|hiit|cardio|elliptical|row(?:ing|er)|stair(?:s|master)|hiking|hike|trail\s*run)\b/i;

function gatherExerciseText(ex: Partial<SequentialWorkoutExercise> | null | undefined): string {
  if (!ex) return "";
  const muscles = Array.isArray(ex.muscleGroups) ? ex.muscleGroups.join(" ") : "";
  return [
    ex.name,
    ex.exerciseName,
    ex.category,
    ex.exerciseType,
    ex.sectionLabel,
    ex.targetMuscles,
    muscles
  ]
    .filter(Boolean)
    .join(" ")
    .trim();
}

export function isCardioExercise(
  exercise: Partial<SequentialWorkoutExercise> | null | undefined
): boolean {
  if (!exercise) return false;
  const cat = String(exercise.category || exercise.exerciseType || "")
    .trim()
    .toLowerCase();
  if (cat && CARDIO_CATEGORIES.has(cat)) {
    return true;
  }

  const section = String(exercise.sectionLabel || "")
    .trim()
    .toLowerCase();
  if (section && /\b(cardio|finisher.*12-3-30|hiit|conditioning|endurance)\b/.test(section)) {
    return true;
  }

  const nameAndTitle = [exercise.name, exercise.exerciseName, exercise.targetMuscles]
    .filter(Boolean)
    .join(" ");

  if (CARDIO_KEYWORD_REGEX.test(nameAndTitle)) {
    return true;
  }

  // Also check duration-only exercises explicitly marked in notes when muscles indicate cardio
  const fullText = gatherExerciseText(exercise);
  return /\bcardio\b/i.test(fullText);
}

export function inferCardioLaunchConfig(
  exercise: Partial<SequentialWorkoutExercise> | null | undefined
): CardioLaunchConfig {
  const fullText = gatherExerciseText(exercise).toLowerCase();
  const metricText = [exercise?.reps, exercise?.duration, exercise?.name, exercise?.notes]
    .filter(Boolean)
    .join(" ");

  let plannedMinutes: number | undefined;
  const minMatch = metricText.match(/(\d+(?:\.\d+)?)\s*(?:mins?|minutes?)\b/i);
  if (minMatch) {
    const val = parseFloat(minMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 360) {
      plannedMinutes = Math.round(val);
    }
  } else {
    const secMatch = metricText.match(/(\d+)\s*(?:secs?|seconds?)\b/i);
    if (secMatch) {
      const secs = parseInt(secMatch[1], 10);
      if (Number.isFinite(secs) && secs >= 60) {
        plannedMinutes = Math.max(1, Math.round(secs / 60));
      }
    }
  }

  let plannedDistanceKm: number | undefined;
  const kmMatch = metricText.match(/(\d+(?:\.\d+)?)\s*km\b/i);
  if (kmMatch) {
    const val = parseFloat(kmMatch[1]);
    if (Number.isFinite(val) && val > 0 && val <= 300) {
      plannedDistanceKm = Number(val.toFixed(2));
    }
  }

  if (/\b(treadmill|12-3-30|indoor\s*run)\b/.test(fullText)) {
    return {
      activityType: "indoor_running",
      sportLabel: "Indoor Run",
      modeLabel: "Indoor Timer",
      plannedMinutes,
      plannedDistanceKm
    };
  }

  if (/\b(indoor\s*cycl|spin(?:ning)?|stationary\s*bike)\b/.test(fullText)) {
    return {
      activityType: "indoor_cycling",
      sportLabel: "Indoor Cycling",
      modeLabel: "Indoor Timer",
      plannedMinutes,
      plannedDistanceKm
    };
  }

  if (/\b(jump\s*rope|skipping)\b/.test(fullText)) {
    return {
      activityType: "jump_rope",
      sportLabel: "Jump Rope",
      modeLabel: "Indoor Timer",
      plannedMinutes,
      plannedDistanceKm
    };
  }

  if (/\b(hiit|interval(?:s)?|tabata|sprint\s*interval|conditioning)\b/.test(fullText)) {
    return {
      activityType: "cardio_intervals",
      sportLabel: "Cardio Intervals",
      modeLabel: "Indoor Timer",
      plannedMinutes,
      plannedDistanceKm
    };
  }

  if (/\b(trail\s*run)\b/.test(fullText)) {
    return {
      activityType: "trail_running",
      sportLabel: "Trail Run",
      modeLabel: "Outdoor GPS",
      plannedMinutes,
      plannedDistanceKm
    };
  }

  if (/\b(hik(?:e|ing))\b/.test(fullText)) {
    return {
      activityType: "hiking",
      sportLabel: "Hiking",
      modeLabel: "Outdoor GPS",
      plannedMinutes,
      plannedDistanceKm
    };
  }

  if (/\b(walk(?:ing)?|power\s*walk|incline\s*walk)\b/.test(fullText)) {
    return {
      activityType: "walking",
      sportLabel: "Walking",
      modeLabel: "Outdoor GPS",
      plannedMinutes,
      plannedDistanceKm
    };
  }

  if (/\b(cycl(?:e|ing)|bike|biking|ride)\b/.test(fullText)) {
    return {
      activityType: "cycling",
      sportLabel: "Cycling",
      modeLabel: "Outdoor GPS",
      plannedMinutes,
      plannedDistanceKm
    };
  }

  if (/\b(run(?:ning)?|jog(?:ging)?|sprint(?:s|ing)?)\b/.test(fullText)) {
    return {
      activityType: "running",
      sportLabel: "Running",
      modeLabel: "Outdoor GPS",
      plannedMinutes,
      plannedDistanceKm
    };
  }

  return {
    activityType: "other_cardio",
    sportLabel: "Cardio Conditioning",
    modeLabel: "Indoor Timer",
    plannedMinutes,
    plannedDistanceKm
  };
}
