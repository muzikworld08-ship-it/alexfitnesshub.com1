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

export interface WorkoutSessionStats {
  completed: number;
  skipped: number;
  remaining: number;
  total: number;
  elapsedSeconds: number;
}

/**
 * Computes accurate, non-overlapping session counts so completed + skipped + remaining === total.
 * Skipped exercises are never counted as completed.
 */
export function buildWorkoutSessionStats(
  completedIndices: number[],
  skippedIndices: number[],
  totalExercises: number,
  elapsedSeconds = 0
): WorkoutSessionStats {
  const safeTotal = Math.max(0, Math.floor(totalExercises || 0));
  const doneSet = new Set(
    (completedIndices || []).filter((i) => Number.isInteger(i) && i >= 0 && i < safeTotal)
  );
  const skipSet = new Set(
    (skippedIndices || []).filter(
      (i) => Number.isInteger(i) && i >= 0 && i < safeTotal && !doneSet.has(i)
    )
  );
  const completed = doneSet.size;
  const skipped = skipSet.size;
  const remaining = Math.max(0, safeTotal - completed - skipped);
  return {
    completed,
    skipped,
    remaining,
    total: safeTotal,
    elapsedSeconds: Math.max(0, Math.floor(elapsedSeconds || 0)),
  };
}

/**
 * Wall-clock elapsed timer calculation immune to JS setInterval throttling / screen lock.
 */
export function computeElapsedSessionSeconds(
  startedAtMs: number | null,
  accumulatedMs: number,
  nowMs = Date.now()
): number {
  const safeAccum = Number.isFinite(accumulatedMs) && accumulatedMs > 0 ? accumulatedMs : 0;
  if (!startedAtMs || !Number.isFinite(startedAtMs)) {
    return Math.floor(safeAccum / 1000);
  }
  const delta = Math.max(0, nowMs - startedAtMs);
  return Math.floor((safeAccum + delta) / 1000);
}

export interface UnfinishedWorkoutDraft {
  workoutKey: string;
  programId?: string;
  sessionId?: string;
  dayId?: string;
  dayNumber?: number;
  workoutTitle: string;
  currentIndex: number;
  completedIndices: number[];
  skippedIndices: number[];
  elapsedMs: number;
  totalExercises: number;
  activeGifUrl?: string;
  setLogsByExercise?: Record<string, unknown[]>;
  savedAt: string;
}

const UNFINISHED_WORKOUT_PREFIX = "afh_unfinished_workout_v1_";

export function getUnfinishedWorkoutDraftKey(
  uid: string | undefined,
  workoutKey: string | number
): string {
  const safeUid = String(uid || "guest").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
  const safeKey = String(workoutKey || "default").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 120);
  return `${UNFINISHED_WORKOUT_PREFIX}${safeUid}_${safeKey}`;
}

export function saveUnfinishedWorkoutDraft(
  storageKey: string,
  draft: UnfinishedWorkoutDraft
): void {
  if (typeof window === "undefined" || !storageKey) return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(draft));
  } catch {
    // Ignore quota errors
  }
}

export function loadUnfinishedWorkoutDraft(
  storageKey: string
): UnfinishedWorkoutDraft | null {
  if (typeof window === "undefined" || !storageKey) return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UnfinishedWorkoutDraft>;
    if (!parsed || typeof parsed !== "object") return null;
    const hasProgress =
      (Array.isArray(parsed.completedIndices) && parsed.completedIndices.length > 0) ||
      (Array.isArray(parsed.skippedIndices) && parsed.skippedIndices.length > 0) ||
      (typeof parsed.currentIndex === "number" && parsed.currentIndex > 0) ||
      (typeof parsed.elapsedMs === "number" && parsed.elapsedMs >= 1000);
    if (!hasProgress) return null;
    return {
      workoutKey: String(parsed.workoutKey || ""),
      programId: typeof parsed.programId === "string" ? parsed.programId : undefined,
      sessionId: typeof parsed.sessionId === "string" ? parsed.sessionId : undefined,
      dayId: typeof parsed.dayId === "string" ? parsed.dayId : undefined,
      dayNumber: typeof parsed.dayNumber === "number" ? parsed.dayNumber : undefined,
      workoutTitle: String(parsed.workoutTitle || "Workout"),
      currentIndex: Math.max(0, Math.floor(Number(parsed.currentIndex) || 0)),
      completedIndices: Array.isArray(parsed.completedIndices) ? parsed.completedIndices : [],
      skippedIndices: Array.isArray(parsed.skippedIndices) ? parsed.skippedIndices : [],
      elapsedMs: Math.max(0, Math.floor(Number(parsed.elapsedMs) || 0)),
      totalExercises: Math.max(0, Math.floor(Number(parsed.totalExercises) || 0)),
      activeGifUrl: typeof parsed.activeGifUrl === "string" ? parsed.activeGifUrl : undefined,
      setLogsByExercise:
        parsed.setLogsByExercise && typeof parsed.setLogsByExercise === "object"
          ? parsed.setLogsByExercise
          : undefined,
      savedAt: String(parsed.savedAt || new Date().toISOString()),
    };
  } catch {
    return null;
  }
}

export function clearUnfinishedWorkoutDraft(storageKey: string): void {
  if (typeof window === "undefined" || !storageKey) return;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // Ignore
  }
}


