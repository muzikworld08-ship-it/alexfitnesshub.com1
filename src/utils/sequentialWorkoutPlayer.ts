export interface SequentialWorkoutExercise {
  id?: string;
  name: string;
  exerciseName?: string;
  mediaUrl?: string;
  gifUrl?: string;
  mediaType?: "image" | "video";
  muscleGroups?: string[];
  targetMuscles?: string;
  sets?: string | number;
  reps?: string;
  rest?: string;
  restSeconds?: number;
  restTime?: string;
  instructions?: string | string[];
  formInstructions?: string;
  tip?: string;
  difficulty?: string;
  equipment?: string | string[];
  alternativeExercises?: string[];
  progressionVariations?: string[];
  regressionVariations?: string[];
  commonMistakes?: string[];
  safetyTips?: string[];
  breathingInstructions?: string;
  notes?: string;
  recommendedLoad?: string;
  loadGuidance?: string;
  sectionLabel?: string;
  category?: string;
  exerciseType?: string;
  duration?: string;
  isCompleted?: boolean;
}

export interface WorkoutPlayerState {
  currentIndex: number;
  isCompletedView: boolean;
  totalExercises: number;
}

export function createWorkoutPlayerState(
  totalExercises: number,
  initialIndex = 0
): WorkoutPlayerState {
  const safeTotal = Math.max(0, Math.floor(totalExercises || 0));
  if (safeTotal === 0) {
    return {
      currentIndex: 0,
      isCompletedView: false,
      totalExercises: 0
    };
  }
  const boundedIndex = Math.min(Math.max(0, Math.floor(initialIndex || 0)), safeTotal - 1);
  return {
    currentIndex: boundedIndex,
    isCompletedView: false,
    totalExercises: safeTotal
  };
}

export function goToNextWorkoutExercise(state: WorkoutPlayerState): WorkoutPlayerState {
  const safeTotal = Math.max(0, state.totalExercises);
  if (safeTotal === 0) {
    return {
      currentIndex: 0,
      isCompletedView: true,
      totalExercises: 0
    };
  }
  if (state.isCompletedView) {
    return state;
  }
  if (state.currentIndex >= safeTotal - 1) {
    return {
      currentIndex: safeTotal - 1,
      isCompletedView: true,
      totalExercises: safeTotal
    };
  }
  return {
    currentIndex: state.currentIndex + 1,
    isCompletedView: false,
    totalExercises: safeTotal
  };
}

export function goToPreviousWorkoutExercise(state: WorkoutPlayerState): WorkoutPlayerState {
  const safeTotal = Math.max(0, state.totalExercises);
  if (safeTotal === 0) {
    return {
      currentIndex: 0,
      isCompletedView: false,
      totalExercises: 0
    };
  }
  if (state.isCompletedView) {
    return {
      currentIndex: Math.max(0, safeTotal - 1),
      isCompletedView: false,
      totalExercises: safeTotal
    };
  }
  if (state.currentIndex <= 0) {
    return {
      currentIndex: 0,
      isCompletedView: false,
      totalExercises: safeTotal
    };
  }
  return {
    currentIndex: state.currentIndex - 1,
    isCompletedView: false,
    totalExercises: safeTotal
  };
}

export function returnToWorkoutSummary(state: WorkoutPlayerState): WorkoutPlayerState {
  return {
    currentIndex: 0,
    isCompletedView: false,
    totalExercises: Math.max(0, state.totalExercises)
  };
}

export function selectWorkoutExerciseIndex(
  state: WorkoutPlayerState,
  targetIndex: number
): WorkoutPlayerState {
  const safeTotal = Math.max(0, state.totalExercises);
  if (safeTotal === 0) {
    return {
      currentIndex: 0,
      isCompletedView: false,
      totalExercises: 0
    };
  }
  const boundedIndex = Math.min(Math.max(0, Math.floor(targetIndex || 0)), safeTotal - 1);
  return {
    currentIndex: boundedIndex,
    isCompletedView: false,
    totalExercises: safeTotal
  };
}

export function getWorkoutPlayerProgressPercent(state: WorkoutPlayerState): number {
  if (state.totalExercises <= 0) return 0;
  if (state.isCompletedView) return 100;
  return Math.min(
    100,
    Math.max(0, Math.round(((state.currentIndex + 1) / state.totalExercises) * 100))
  );
}

export function formatInstructionsList(instructions?: string | string[]): string[] {
  if (Array.isArray(instructions)) {
    return instructions
      .map((item) => String(item || "").trim())
      .filter(Boolean);
  }
  if (typeof instructions === "string") {
    const trimmed = instructions.trim();
    return trimmed ? [trimmed] : [];
  }
  return [];
}

export function resolveTargetMuscleLabel(exercise: SequentialWorkoutExercise): string {
  if (typeof exercise.targetMuscles === "string" && exercise.targetMuscles.trim()) {
    return exercise.targetMuscles.trim();
  }
  if (Array.isArray(exercise.muscleGroups) && exercise.muscleGroups.length > 0) {
    const cleaned = exercise.muscleGroups
      .map((m) => String(m || "").trim())
      .filter(Boolean);
    if (cleaned.length > 0) {
      return cleaned.join(", ");
    }
  }
  return "";
}

export function markExerciseDone(
  completedIndices: number[],
  index: number,
  totalExercises: number
): number[] {
  const safeTotal = Math.max(0, Math.floor(totalExercises || 0));
  if (safeTotal === 0) return [];
  const idx = Math.floor(index);
  if (idx < 0 || idx >= safeTotal) return completedIndices;
  if (completedIndices.includes(idx)) return completedIndices;
  return [...completedIndices, idx].sort((a, b) => a - b);
}

export function toggleExerciseDone(
  completedIndices: number[],
  index: number,
  totalExercises: number
): number[] {
  const safeTotal = Math.max(0, Math.floor(totalExercises || 0));
  if (safeTotal === 0) return [];
  const idx = Math.floor(index);
  if (idx < 0 || idx >= safeTotal) return completedIndices;
  if (completedIndices.includes(idx)) {
    return completedIndices.filter((i) => i !== idx);
  }
  return [...completedIndices, idx].sort((a, b) => a - b);
}

export function getCompletedExerciseCount(
  completedIndices: number[],
  totalExercises: number
): number {
  const safeTotal = Math.max(0, Math.floor(totalExercises || 0));
  const validUnique = new Set(
    (completedIndices || []).filter((i) => Number.isInteger(i) && i >= 0 && i < safeTotal)
  );
  return validUnique.size;
}

export function getSkippedExerciseCount(
  completedIndices: number[],
  totalExercises: number
): number {
  const safeTotal = Math.max(0, Math.floor(totalExercises || 0));
  return Math.max(0, safeTotal - getCompletedExerciseCount(completedIndices, safeTotal));
}

/**
 * A workout can only count as completed when at least one exercise was actually finished.
 * Skipping every exercise does NOT qualify as completing a workout.
 */
export function canCompleteWorkoutSession(
  completedIndices: number[],
  totalExercises: number
): boolean {
  return totalExercises > 0 && getCompletedExerciseCount(completedIndices, totalExercises) > 0;
}

export function computeCompletedWorkoutCalories(
  baseCalories: number,
  completedCount: number,
  totalExercises: number
): number {
  if (!Number.isFinite(baseCalories) || baseCalories <= 0) return 0;
  if (completedCount <= 0 || totalExercises <= 0) return 0;
  const ratio = Math.min(1, completedCount / totalExercises);
  return Math.max(10, Math.round(baseCalories * ratio));
}

