import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  writeBatch,
} from "firebase/firestore";
import { db, isMockFirebase, isQuotaErrorObject } from "../lib/firebase";
import {
  recordFirestoreError,
  recordFirestoreRead,
  recordFirestoreSuccess,
  recordFirestoreWrite,
} from "../lib/firestoreDiagnostics";

export type SorenessLevel = "none" | "mild" | "moderate" | "high";
export type JointPainLevel = "none" | "mild" | "moderate" | "sharp";
export type MusclePumpLevel = "low" | "good" | "great" | "strong";
export type WorkloadLevel = "too_easy" | "just_right" | "hard" | "too_hard";

export type SetType = "warmup" | "working";

export interface SetLogEntry {
  setNumber: number;
  setType?: SetType;
  weightKg: number;
  reps: number;
  durationSec: number;
  completed: boolean;
  isPR?: boolean;
}

export interface LastExerciseSetsRecord {
  exerciseId: string;
  exerciseName: string;
  sets: Array<{
    setType: SetType;
    weightKg: number;
    reps: number;
    durationSec: number;
  }>;
  updatedAt: string;
}

export interface LiveWorkoutTotals {
  workingSetsCompleted: number;
  warmupSetsCompleted: number;
  totalSetsCompleted: number;
  workingVolumeKg: number;
  totalVolumeKg: number;
}

export interface ExercisePRRecord {
  exerciseId: string;
  exerciseName: string;
  bestWeightKg: number;
  bestRepsAtWeight: number;
  bestDurationSec: number;
  bestVolumeKg: number;
  updatedAt: string;
}

export interface WorkoutFeedbackRecord {
  feedbackId: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  programId: string;
  workoutTitle: string;
  dayNumber?: number;
  soreness: SorenessLevel;
  jointPain: JointPainLevel;
  joints: string[];
  pump: MusclePumpLevel;
  workload: WorkloadLevel;
  note: string;
  needsCoachReview: boolean;
  setsLogged: number;
  totalVolumeKg: number;
  prsHit: number;
  createdAt: string;
}

export interface WorkoutFeedbackReviewIndex {
  feedbackId: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  programId: string;
  workoutTitle: string;
  jointPain: JointPainLevel;
  joints: string[];
  note: string;
  status: "pending_review" | "reviewed";
  createdAt: string;
  updatedAt: string;
}

const PR_CACHE_PREFIX = "afh_exercise_prs_v1_";
const LAST_SETS_CACHE_PREFIX = "afh_last_sets_v1_";

function sanitizeId(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 100);
}

export function loadLocalExercisePRs(userId?: string): Record<string, ExercisePRRecord> {
  if (typeof window === "undefined") return {};
  const key = `${PR_CACHE_PREFIX}${sanitizeId(userId || "guest") || "guest"}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLocalExercisePRs(
  userId: string | undefined,
  records: Record<string, ExercisePRRecord>
): void {
  if (typeof window === "undefined") return;
  const key = `${PR_CACHE_PREFIX}${sanitizeId(userId || "guest") || "guest"}`;
  try {
    window.localStorage.setItem(key, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalLastSets(userId?: string): Record<string, LastExerciseSetsRecord> {
  if (typeof window === "undefined") return {};
  const key = `${LAST_SETS_CACHE_PREFIX}${sanitizeId(userId || "guest") || "guest"}`;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function normalizeExerciseStorageKey(raw: string): string {
  return sanitizeId(raw);
}

export function findLocalExercisePR(
  userId: string | undefined,
  exerciseId: string
): ExercisePRRecord | undefined {
  const map = loadLocalExercisePRs(userId);
  const safeExId = sanitizeId(exerciseId);
  return (safeExId ? map[safeExId] : undefined) || map[exerciseId] || undefined;
}

export function findLocalLastSets(
  userId: string | undefined,
  exerciseId: string
): LastExerciseSetsRecord | undefined {
  const map = loadLocalLastSets(userId);
  const safeExId = sanitizeId(exerciseId);
  return (safeExId ? map[safeExId] : undefined) || map[exerciseId] || undefined;
}

export function saveLocalLastSets(
  userId: string | undefined,
  records: Record<string, LastExerciseSetsRecord>
): void {
  if (typeof window === "undefined") return;
  const key = `${LAST_SETS_CACHE_PREFIX}${sanitizeId(userId || "guest") || "guest"}`;
  try {
    window.localStorage.setItem(key, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

export async function saveLastExerciseSets(
  userId: string | undefined,
  exerciseId: string,
  exerciseName: string,
  sets: SetLogEntry[]
): Promise<void> {
  const safeExId = sanitizeId(exerciseId || exerciseName);
  if (!safeExId || !Array.isArray(sets) || sets.length === 0) return;

  const compactSets = sets.slice(0, 12).map((s) => ({
    setType: (s.setType === "warmup" ? "warmup" : "working") as SetType,
    weightKg: Math.max(0, Number(s.weightKg) || 0),
    reps: Math.max(0, Math.round(Number(s.reps) || 0)),
    durationSec: Math.max(0, Math.round(Number(s.durationSec) || 0)),
  }));

  const record: LastExerciseSetsRecord = {
    exerciseId: safeExId,
    exerciseName: String(exerciseName || safeExId).slice(0, 140),
    sets: compactSets,
    updatedAt: new Date().toISOString(),
  };

  const currentMap = loadLocalLastSets(userId);
  currentMap[safeExId] = record;
  saveLocalLastSets(userId, currentMap);

  if (!userId || !db || isMockFirebase) return;
  const safeUserId = sanitizeId(userId);
  if (!safeUserId) return;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "users", safeUserId, "workoutSetHistory", safeExId), record);
    await batch.commit();
    recordFirestoreWrite(`users/${safeUserId}/workoutSetHistory`, 1);
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError(
      `users/${safeUserId}/workoutSetHistory`,
      String(err?.code || "unknown"),
      String(err?.message || err),
      isQuotaErrorObject(err)
    );
  }
}

/**
 * Computes completed sets and total lifted weight (separating warm-up vs working sets).
 */
export function computeLiveWorkoutTotals(sets: SetLogEntry[]): LiveWorkoutTotals {
  let workingSetsCompleted = 0;
  let warmupSetsCompleted = 0;
  let workingVolumeKg = 0;
  let totalVolumeKg = 0;

  for (const row of sets || []) {
    if (!row?.completed) continue;
    const isWarmup = row.setType === "warmup";
    const w = Math.max(0, Number(row.weightKg) || 0);
    const r = Math.max(0, Number(row.reps) || 0);
    const vol = w > 0 && r > 0 ? w * r : 0;

    totalVolumeKg += vol;
    if (isWarmup) {
      warmupSetsCompleted += 1;
    } else {
      workingSetsCompleted += 1;
      workingVolumeKg += vol;
    }
  }

  return {
    workingSetsCompleted,
    warmupSetsCompleted,
    totalSetsCompleted: workingSetsCompleted + warmupSetsCompleted,
    workingVolumeKg: Math.round(workingVolumeKg),
    totalVolumeKg: Math.round(totalVolumeKg),
  };
}

/**
 * Evaluates whether a newly completed set beats the athlete's stored personal best.
 * Warm-up sets never trigger PRs or overwrite stored PR records.
 */
export function evaluateSetPR(params: {
  previous?: ExercisePRRecord;
  weightKg: number;
  reps: number;
  durationSec: number;
  isDurationMode: boolean;
  setType?: SetType;
}): { isPR: boolean; nextRecord: Omit<ExercisePRRecord, "exerciseId" | "exerciseName" | "updatedAt"> } {
  const prev = params.previous;
  const prevWeight = Number(prev?.bestWeightKg || 0);
  const prevRepsAtWeight = Number(prev?.bestRepsAtWeight || 0);
  const prevDuration = Number(prev?.bestDurationSec || 0);
  const prevVolume = Number(prev?.bestVolumeKg || 0);

  if (params.setType === "warmup") {
    return {
      isPR: false,
      nextRecord: {
        bestWeightKg: prevWeight,
        bestRepsAtWeight: prevRepsAtWeight,
        bestDurationSec: prevDuration,
        bestVolumeKg: prevVolume,
      },
    };
  }

  const w = Math.max(0, Number(params.weightKg || 0));
  const r = Math.max(0, Math.round(Number(params.reps || 0)));
  const d = Math.max(0, Math.round(Number(params.durationSec || 0)));
  const volume = w > 0 && r > 0 ? Math.round(w * r * 10) / 10 : 0;

  let isPR = false;
  let bestWeightKg = prevWeight;
  let bestRepsAtWeight = prevRepsAtWeight;
  let bestDurationSec = prevDuration;
  let bestVolumeKg = prevVolume;

  if (params.isDurationMode) {
    if (d > prevDuration && d > 0) {
      isPR = Boolean(prev && prevDuration > 0);
      bestDurationSec = d;
    }
  } else {
    if (w > prevWeight && w > 0 && r > 0) {
      isPR = Boolean(prev && prevWeight > 0);
      bestWeightKg = w;
      bestRepsAtWeight = r;
    } else if (w === prevWeight && w > 0 && r > prevRepsAtWeight) {
      isPR = Boolean(prev && prevRepsAtWeight > 0);
      bestRepsAtWeight = r;
    } else if (prevWeight === 0 && w === 0 && r > prevRepsAtWeight && r > 0) {
      isPR = Boolean(prev && prevRepsAtWeight > 0);
      bestRepsAtWeight = r;
    }
    if (volume > prevVolume) {
      bestVolumeKg = volume;
    }
  }

  return {
    isPR,
    nextRecord: {
      bestWeightKg,
      bestRepsAtWeight,
      bestDurationSec,
      bestVolumeKg,
    },
  };
}

/**
 * Persists an updated Personal Record to Firestore (when signed in) and local cache.
 */
export async function saveExercisePR(
  userId: string | undefined,
  record: ExercisePRRecord
): Promise<void> {
  const safeExId = sanitizeId(record.exerciseId || record.exerciseName);
  if (!safeExId) return;

  const normalized: ExercisePRRecord = {
    ...record,
    exerciseId: safeExId,
    exerciseName: String(record.exerciseName || safeExId).slice(0, 140),
  };

  const currentMap = loadLocalExercisePRs(userId);
  currentMap[safeExId] = normalized;
  saveLocalExercisePRs(userId, currentMap);

  if (!userId || !db || isMockFirebase) return;
  const safeUserId = sanitizeId(userId);
  if (!safeUserId) return;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "users", safeUserId, "exercisePRs", safeExId), normalized);
    await batch.commit();
    recordFirestoreWrite(`users/${safeUserId}/exercisePRs`, 1);
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError(
      `users/${safeUserId}/exercisePRs`,
      String(err?.code || "unknown"),
      String(err?.message || err),
      isQuotaErrorObject(err)
    );
  }
}

/**
 * Saves post-workout feedback to users/{userId}/workoutFeedback/{feedbackId}.
 * If joint pain is reported, atomically flags a compact coach-review queue document.
 */
export async function saveWorkoutFeedback(
  record: Omit<WorkoutFeedbackRecord, "feedbackId" | "createdAt" | "needsCoachReview">
): Promise<WorkoutFeedbackRecord> {
  const nowIso = new Date().toISOString();
  const safeUserId = sanitizeId(record.userId || "guest");
  const feedbackId = sanitizeId(`fb_${Date.now()}_${record.programId || "session"}`);
  const needsCoachReview = record.jointPain !== "none";

  const payload: WorkoutFeedbackRecord = {
    feedbackId,
    userId: safeUserId,
    ...(record.userName ? { userName: String(record.userName).slice(0, 100) } : {}),
    ...(record.userEmail ? { userEmail: String(record.userEmail).slice(0, 120) } : {}),
    programId: String(record.programId || "session").slice(0, 100),
    workoutTitle: String(record.workoutTitle || "Workout").slice(0, 140),
    ...(typeof record.dayNumber === "number" ? { dayNumber: record.dayNumber } : {}),
    soreness: record.soreness,
    jointPain: record.jointPain,
    joints: Array.isArray(record.joints) ? record.joints.slice(0, 8) : [],
    pump: record.pump,
    workload: record.workload,
    note: String(record.note || "").trim().slice(0, 300),
    needsCoachReview,
    setsLogged: Math.max(0, Math.round(Number(record.setsLogged || 0))),
    totalVolumeKg: Math.max(0, Math.round(Number(record.totalVolumeKg || 0))),
    prsHit: Math.max(0, Math.round(Number(record.prsHit || 0))),
    createdAt: nowIso,
  };

  if (typeof window !== "undefined") {
    try {
      const key = `afh_workout_feedback_last_${safeUserId}`;
      window.localStorage.setItem(key, JSON.stringify(payload));
    } catch {}
  }

  if (!record.userId || !db || isMockFirebase) {
    return payload;
  }

  const batch = writeBatch(db);
  batch.set(doc(db, "users", safeUserId, "workoutFeedback", feedbackId), payload);

  if (needsCoachReview) {
    const reviewIndex: WorkoutFeedbackReviewIndex = {
      feedbackId,
      userId: safeUserId,
      ...(payload.userName ? { userName: payload.userName } : {}),
      ...(payload.userEmail ? { userEmail: payload.userEmail } : {}),
      programId: payload.programId,
      workoutTitle: payload.workoutTitle,
      jointPain: payload.jointPain,
      joints: payload.joints,
      note: payload.note,
      status: "pending_review",
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    batch.set(doc(db, "workout_feedback_reviews", feedbackId), reviewIndex);
  }

  try {
    await batch.commit();
    recordFirestoreWrite(`users/${safeUserId}/workoutFeedback`, 1);
    if (needsCoachReview) {
      recordFirestoreWrite("workout_feedback_reviews", 1);
    }
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError(
      `users/${safeUserId}/workoutFeedback`,
      String(err?.code || "unknown"),
      String(err?.message || err),
      isQuotaErrorObject(err)
    );
    throw err;
  }

  return payload;
}

/**
 * Loads up to 40 recent joint-pain coach-review flags for admin review.
 */
export async function fetchWorkoutFeedbackReviews(): Promise<WorkoutFeedbackReviewIndex[]> {
  if (!db || isMockFirebase) return [];
  try {
    const snap = await getDocs(
      query(collection(db, "workout_feedback_reviews"), orderBy("updatedAt", "desc"), limit(40))
    );
    recordFirestoreRead("workout_feedback_reviews", snap.size || 1);
    recordFirestoreSuccess();
    return snap.docs.map((d) => d.data() as WorkoutFeedbackReviewIndex);
  } catch (err: any) {
    recordFirestoreError(
      "workout_feedback_reviews",
      String(err?.code || "unknown"),
      String(err?.message || err),
      isQuotaErrorObject(err)
    );
    throw err;
  }
}

/**
 * Marks a joint-pain coach review entry as reviewed atomically.
 */
export async function markFeedbackReviewDone(feedbackId: string): Promise<void> {
  if (!db || isMockFirebase) return;
  const safeId = sanitizeId(feedbackId);
  if (!safeId) return;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "workout_feedback_reviews", safeId), {
      status: "reviewed",
      updatedAt: new Date().toISOString(),
    });
    await batch.commit();
    recordFirestoreWrite("workout_feedback_reviews", 1);
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError(
      "workout_feedback_reviews",
      String(err?.code || "unknown"),
      String(err?.message || err),
      isQuotaErrorObject(err)
    );
    throw err;
  }
}
