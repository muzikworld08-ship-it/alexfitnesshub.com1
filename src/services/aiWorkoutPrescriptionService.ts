import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { resolveApiUrl } from "../platform/apiClient";

export type AiWorkoutLevel = "beginner" | "intermediate" | "advanced";

export interface AiPrescribedExercise {
  exerciseKey: string;
  name: string;
  sets: number;
  reps: string;
  restSeconds: number;
  restLabel: string;
  timerSeconds: number | null;
  durationLabel: string | null;
  coachingCue: string;
}

export interface AiWorkoutDayPlan {
  workoutDayKey: string;
  workoutTitle: string;
  level: AiWorkoutLevel;
  model: string;
  generatedAt: string;
  exercises: AiPrescribedExercise[];
}

export interface AiExerciseInput {
  id: string;
  name: string;
  muscleGroups?: string[];
  category?: string;
  isTimeBased?: boolean;
}

export function normalizeWorkoutLevel(raw?: string | null): AiWorkoutLevel {
  const s = String(raw || "").trim().toLowerCase();
  if (s.includes("adv") || s.includes("pro") || s.includes("expert")) return "advanced";
  if (s.includes("inter") || s.includes("mod")) return "intermediate";
  return "beginner";
}

export function buildSafePrescriptionDocId(workoutDayKey: string, level: AiWorkoutLevel): string {
  const clean = String(workoutDayKey || "workout")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 72);
  return `${clean || "workout"}__${level}`;
}

function getLocalCacheKey(uid: string | undefined, docId: string): string {
  return `afh_ai_day_rx_${uid || "anon"}_${docId}`;
}

function readLocalPlan(uid: string | undefined, docId: string): AiWorkoutDayPlan | null {
  try {
    const raw = window.localStorage.getItem(getLocalCacheKey(uid, docId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AiWorkoutDayPlan;
    if (!parsed || !Array.isArray(parsed.exercises) || parsed.exercises.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeLocalPlan(uid: string | undefined, docId: string, plan: AiWorkoutDayPlan): void {
  try {
    window.localStorage.setItem(getLocalCacheKey(uid, docId), JSON.stringify(plan));
  } catch {
    // ignore storage quota errors
  }
}

function matchesExerciseList(plan: AiWorkoutDayPlan, exercises: AiExerciseInput[]): boolean {
  if (!plan || !Array.isArray(plan.exercises) || plan.exercises.length === 0) return false;
  if (exercises.length === 0) return false;
  const planKeys = new Set(plan.exercises.map((e) => e.exerciseKey.toLowerCase()));
  const planNames = new Set(plan.exercises.map((e) => e.name.toLowerCase()));
  return exercises.every(
    (ex) => planKeys.has(ex.id.toLowerCase()) || planNames.has(ex.name.toLowerCase())
  );
}

export async function loadSavedWorkoutDayPrescription(params: {
  uid?: string;
  workoutDayKey: string;
  level: AiWorkoutLevel;
  exercises: AiExerciseInput[];
}): Promise<AiWorkoutDayPlan | null> {
  const docId = buildSafePrescriptionDocId(params.workoutDayKey, params.level);

  const local = readLocalPlan(params.uid, docId);
  if (local && local.level === params.level && matchesExerciseList(local, params.exercises)) {
    return local;
  }

  if (params.uid) {
    try {
      const snap = await getDoc(doc(db, "users", params.uid, "ai_workout_day_plans", docId));
      if (snap.exists()) {
        const remote = snap.data() as AiWorkoutDayPlan;
        if (remote && remote.level === params.level && matchesExerciseList(remote, params.exercises)) {
          writeLocalPlan(params.uid, docId, remote);
          return remote;
        }
      }
    } catch {
      // Non-blocking fallback
    }
  }

  return null;
}

export async function requestAndSaveWorkoutDayPrescription(params: {
  uid?: string;
  workoutDayKey: string;
  workoutTitle: string;
  level: AiWorkoutLevel;
  exercises: AiExerciseInput[];
  forceRefresh?: boolean;
}): Promise<AiWorkoutDayPlan> {
  const docId = buildSafePrescriptionDocId(params.workoutDayKey, params.level);

  if (!params.forceRefresh) {
    const existing = await loadSavedWorkoutDayPrescription({
      uid: params.uid,
      workoutDayKey: params.workoutDayKey,
      level: params.level,
      exercises: params.exercises,
    });
    if (existing) return existing;
  }

  const res = await fetch(resolveApiUrl("/api/groq/prescribe-workout-day"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      workoutDayKey: params.workoutDayKey,
      workoutTitle: params.workoutTitle,
      userLevel: params.level,
      exercises: params.exercises,
    }),
  });

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success || !data?.plan) {
    const rawMsg = String(data?.error || "").trim();
    const isInternalConfigMsg = /groq_api_key|api[_\s]?key|not configured|env/i.test(rawMsg);
    throw new Error(
      !isInternalConfigMsg && rawMsg
        ? rawMsg
        : "Smart AI tuning is taking a breather right now. You can train with the standard sets and timers below, or tap Retry AI."
    );
  }

  const plan = data.plan as AiWorkoutDayPlan;
  writeLocalPlan(params.uid, docId, plan);

  if (params.uid) {
    try {
      await setDoc(doc(db, "users", params.uid, "ai_workout_day_plans", docId), {
        workoutDayKey: plan.workoutDayKey,
        workoutTitle: plan.workoutTitle,
        level: plan.level,
        model: plan.model,
        generatedAt: plan.generatedAt,
        exercises: plan.exercises.slice(0, 24),
        userId: params.uid,
      });
    } catch {
      // Saved locally even if Firestore rejects temporarily
    }
  }

  return plan;
}

export function findPrescribedExercise(
  plan: AiWorkoutDayPlan | null,
  exerciseId: string | undefined,
  exerciseName: string
): AiPrescribedExercise | null {
  if (!plan || !Array.isArray(plan.exercises)) return null;
  const idLower = String(exerciseId || "").trim().toLowerCase();
  const nameLower = String(exerciseName || "").trim().toLowerCase();
  return (
    plan.exercises.find((e) => idLower && e.exerciseKey.toLowerCase() === idLower) ||
    plan.exercises.find((e) => nameLower && e.name.toLowerCase() === nameLower) ||
    null
  );
}

/**
 * Resolves clean target muscle groups for an exercise card on the Start Workout page.
 */
export function resolveTargetMuscleGroups(input: {
  muscleGroups?: string[];
  targetMuscles?: string;
  workoutTitle?: string;
  name?: string;
}): string[] {
  const cleaned: string[] = [];
  const pushUnique = (raw: string) => {
    const val = raw.trim();
    if (!val) return;
    const formatted = val
      .replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
    if (!cleaned.some((x) => x.toLowerCase() === formatted.toLowerCase())) {
      cleaned.push(formatted);
    }
  };

  if (Array.isArray(input.muscleGroups)) {
    input.muscleGroups.forEach((m) => pushUnique(String(m || "")));
  }
  if (typeof input.targetMuscles === "string" && input.targetMuscles.trim()) {
    input.targetMuscles.split(/[,/&·+]+/).forEach((m) => pushUnique(m));
  }
  if (cleaned.length > 0) return cleaned.slice(0, 4);

  // Infer cleanly from exercise name or workout title if metadata wasn't supplied
  const hay = `${input.name || ""} ${input.workoutTitle || ""}`.toLowerCase();
  const map: Array<[RegExp, string]> = [
    [/chest|bench|push[- ]?up|fly|pec/, "Chest"],
    [/tricep|dip|skull\s*crusher|pushdown/, "Triceps"],
    [/bicep|curl/, "Biceps"],
    [/shoulder|deltoid|overhead\s*press|lateral\s*raise|ohp/, "Shoulders"],
    [/back|row|pull[- ]?up|lat|deadlift/, "Back"],
    [/quad|squat|lunge|leg\s*press|leg\s*ext/, "Quads"],
    [/hamstring|rdl|leg\s*curl/, "Hamstrings"],
    [/glute|hip\s*thrust|bridge/, "Glutes"],
    [/calf|calves/, "Calves"],
    [/core|abs|plank|crunch|sit[- ]?up|russian\s*twist/, "Core"],
    [/cardio|run|jog|hiit|burpee|jump|sprint|row|cycle/, "Full Body / Cardio"],
  ];
  for (const [re, label] of map) {
    if (re.test(hay)) pushUnique(label);
  }
  return cleaned.slice(0, 4);
}
