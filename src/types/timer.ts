export type TrainingCategoryId =
  | "strength"
  | "calisthenics"
  | "boxing"
  | "core"
  | "hiit"
  | "cardio_intervals"
  | "stretching"
  | "home_workout";

export interface TrainingCategoryMeta {
  id: TrainingCategoryId;
  label: string;
  defaultRestSeconds: number;
  description: string;
}

export const DEFAULT_CATEGORY_REST_SECONDS: Record<TrainingCategoryId, number> = {
  strength: 75,
  calisthenics: 60,
  boxing: 45,
  core: 35,
  hiit: 30,
  cardio_intervals: 30,
  stretching: 25,
  home_workout: 45,
};

export const TRAINING_CATEGORY_CATALOG: TrainingCategoryMeta[] = [
  {
    id: "strength",
    label: "Strength & Hypertrophy",
    defaultRestSeconds: DEFAULT_CATEGORY_REST_SECONDS.strength,
    description: "Heavy barbell, dumbbell, and resistance compound lifts.",
  },
  {
    id: "calisthenics",
    label: "Calisthenics & Bodyweight",
    defaultRestSeconds: DEFAULT_CATEGORY_REST_SECONDS.calisthenics,
    description: "Pull-ups, dips, push progressions, and skill holds.",
  },
  {
    id: "boxing",
    label: "Boxing & Combat Conditioning",
    defaultRestSeconds: DEFAULT_CATEGORY_REST_SECONDS.boxing,
    description: "Shadowboxing rounds, heavy bag work, and footwork.",
  },
  {
    id: "core",
    label: "Core & Midsection",
    defaultRestSeconds: DEFAULT_CATEGORY_REST_SECONDS.core,
    description: "Abdominal endurance, anti-rotation, and trunk stability.",
  },
  {
    id: "hiit",
    label: "HIIT & Metabolic Circuits",
    defaultRestSeconds: DEFAULT_CATEGORY_REST_SECONDS.hiit,
    description: "High-output conditioning bursts with crisp short recoveries.",
  },
  {
    id: "cardio_intervals",
    label: "Cardio Intervals & Jump Rope",
    defaultRestSeconds: DEFAULT_CATEGORY_REST_SECONDS.cardio_intervals,
    description: "Jump rope intervals, sprint repeats, and threshold blocks.",
  },
  {
    id: "stretching",
    label: "Mobility & Stretching",
    defaultRestSeconds: DEFAULT_CATEGORY_REST_SECONDS.stretching,
    description: "Decompression, active range of motion, and recovery.",
  },
  {
    id: "home_workout",
    label: "Home Transformation Circuit",
    defaultRestSeconds: DEFAULT_CATEGORY_REST_SECONDS.home_workout,
    description: "Structured daily bodyweight and home dumbbell workouts.",
  },
];

export interface GlobalTimerSettings {
  categoryRestSeconds: Record<TrainingCategoryId, number>;
  autoStartRestAfterWork: boolean;
  soundEnabled: boolean;
  voiceEnabled: boolean;
  hapticsEnabled: boolean;
  countdownWarningSec: number;
  defaultWorkDurationSec: number;
  updatedAt?: string;
}

export interface UniversalTimerExercise {
  id?: string;
  name: string;
  sets?: number;
  reps?: string;
  workSeconds?: number;
  restSeconds?: number;
  restTime?: string;
  rest?: string;
  category?: TrainingCategoryId | string;
  gifUrl?: string;
  mediaUrl?: string;
  mediaType?: "image" | "video";
  muscleGroups?: string[];
  instructions?: string[];
}

export type GuidedTimerPhase = "idle" | "prep" | "work" | "rest" | "completed";

export interface UniversalTimerSessionState {
  sessionId: string;
  workoutTitle: string;
  category: TrainingCategoryId;
  programId?: string;
  dayNumber?: number;
  exercises: UniversalTimerExercise[];
  currentExerciseIndex: number;
  currentSet: number;
  phase: GuidedTimerPhase;
  phaseStartedAtMs: number;
  phaseEndsAtMs: number;
  pausedRemainingSec: number;
  pausedElapsedSec: number;
  sessionStartedAtMs: number;
  isPaused: boolean;
  isMinimized: boolean;
  showFullscreen: boolean;
  completedSetsCount: number;
  workMode: "stopwatch" | "countdown";
}

export interface RecordedWorkoutSession {
  id: string;
  uid: string;
  workoutTitle: string;
  category: TrainingCategoryId;
  programId?: string;
  dayNumber?: number;
  durationSec: number;
  exercisesCompleted: number;
  totalExercises: number;
  setsCompleted: number;
  completedAt: string;
  createdAt: string;
}
