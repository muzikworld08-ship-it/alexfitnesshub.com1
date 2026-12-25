import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  writeBatch
} from "firebase/firestore";
import { db, isMockFirebase, isQuotaErrorObject } from "../lib/firebase";
import {
  recordFirestoreError,
  recordFirestoreRead,
  recordFirestoreSuccess,
  recordFirestoreWrite
} from "../lib/firestoreDiagnostics";

export type TagReviewStatus = "pending" | "approved" | "rejected";
export type AiPlanStatus = "draft" | "awaiting_review" | "approved" | "rejected";
export type WorkoutLevelKey = "beginner" | "intermediate" | "advanced";

export interface ExerciseSafetyTagDoc {
  exerciseId: string;
  exerciseName: string;
  equipment: string;
  locations: string[];
  levels: WorkoutLevelKey[];
  injuryFlags: string[];
  status: TagReviewStatus;
  updatedAt: string;
  updatedBy: string;
}

export interface AiPlanDrill {
  exerciseId: string;
  exerciseName: string;
  equipment: string;
  muscleGroup: string;
  sets: number;
  reps: string;
  restSeconds: number;
  note: string;
}

export interface AiPlanDay {
  dayNumber: number;
  title: string;
  focus: string;
  drills: AiPlanDrill[];
}

export interface AiWorkoutPlanDoc {
  planId: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  programId: string;
  level: WorkoutLevelKey;
  location: "home" | "gym" | "both";
  equipment: string[];
  hasInjuries: boolean;
  injuries: string[];
  status: AiPlanStatus;
  isTestCopy: boolean;
  published: boolean;
  title: string;
  summary: string;
  safetyNotice: string;
  droppedUnverifiedCount: number;
  days: AiPlanDay[];
  reviewNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface AiPlanReviewIndexDoc {
  planId: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  programId: string;
  level: WorkoutLevelKey;
  status: AiPlanStatus;
  isTestCopy: boolean;
  published: boolean;
  hasInjuries: boolean;
  injuries: string[];
  title: string;
  createdAt: string;
  updatedAt: string;
}

function sanitizeId(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 100);
}

/**
 * Loads up to 120 exercise safety tag records for coach review and server-side filtering.
 */
export async function fetchExerciseSafetyTags(): Promise<ExerciseSafetyTagDoc[]> {
  if (!db || isMockFirebase) return [];
  try {
    const snap = await getDocs(query(collection(db, "exercise_safety_tags"), limit(120)));
    recordFirestoreRead("exercise_safety_tags", snap.size || 1);
    recordFirestoreSuccess();
    const list: ExerciseSafetyTagDoc[] = [];
    snap.forEach((d) => {
      const data = d.data() as ExerciseSafetyTagDoc;
      if (data?.exerciseId || d.id) {
        list.push({
          ...data,
          exerciseId: data.exerciseId || d.id,
          locations: Array.isArray(data.locations) ? data.locations : [],
          levels: Array.isArray(data.levels) ? data.levels : [],
          injuryFlags: Array.isArray(data.injuryFlags) ? data.injuryFlags : [],
          status: data.status || "pending",
        });
      }
    });
    return list;
  } catch (err: any) {
    recordFirestoreError("exercise_safety_tags", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

/**
 * Saves or updates an exercise safety tag record (defaults to pending unless coach approves/rejects).
 */
export async function saveExerciseSafetyTag(
  tag: Omit<ExerciseSafetyTagDoc, "updatedAt">
): Promise<void> {
  if (!db || isMockFirebase) {
    throw new Error("Cloud Firestore connection required.");
  }
  const cleanId = sanitizeId(tag.exerciseId);
  if (!cleanId) throw new Error("Valid exerciseId is required.");

  const batch = writeBatch(db);
  batch.set(doc(db, "exercise_safety_tags", cleanId), {
    ...tag,
    exerciseId: cleanId,
    updatedAt: new Date().toISOString(),
  });
  try {
    await batch.commit();
    recordFirestoreWrite("exercise_safety_tags", 1);
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError("exercise_safety_tags", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

/**
 * Saves a newly generated AI workout plan into a separate per-user document AND its compact admin review index.
 * Does NOT alter Beginner / Intermediate / Advanced challenge_programs drill storage.
 */
export async function saveAiWorkoutPlan(plan: AiWorkoutPlanDoc): Promise<void> {
  if (!db || isMockFirebase) {
    throw new Error("Cloud Firestore connection required.");
  }
  const safeUserId = sanitizeId(plan.userId);
  const safePlanId = sanitizeId(plan.planId);
  if (!safeUserId || !safePlanId) {
    throw new Error("Valid userId and planId are required.");
  }

  const indexDoc: AiPlanReviewIndexDoc = {
    planId: safePlanId,
    userId: safeUserId,
    ...(plan.userEmail ? { userEmail: plan.userEmail } : {}),
    ...(plan.userName ? { userName: plan.userName } : {}),
    programId: plan.programId,
    level: plan.level,
    status: plan.status,
    isTestCopy: plan.isTestCopy,
    published: plan.published,
    hasInjuries: plan.hasInjuries,
    injuries: plan.injuries,
    title: plan.title,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
  };

  const batch = writeBatch(db);
  batch.set(doc(db, "users", safeUserId, "aiWorkoutPlans", safePlanId), {
    ...plan,
    userId: safeUserId,
    planId: safePlanId,
  });
  batch.set(doc(db, "ai_plan_reviews", safePlanId), indexDoc);

  try {
    await batch.commit();
    recordFirestoreWrite(`users/${safeUserId}/aiWorkoutPlans`, 1);
    recordFirestoreWrite("ai_plan_reviews", 1);
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError("ai_plan_reviews", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

/**
 * Loads up to 50 items from the compact admin AI plan review queue.
 */
export async function fetchAiPlanReviewQueue(): Promise<AiPlanReviewIndexDoc[]> {
  if (!db || isMockFirebase) return [];
  try {
    const snap = await getDocs(
      query(collection(db, "ai_plan_reviews"), orderBy("updatedAt", "desc"), limit(50))
    );
    recordFirestoreRead("ai_plan_reviews", snap.size || 1);
    recordFirestoreSuccess();
    return snap.docs.map((d) => d.data() as AiPlanReviewIndexDoc);
  } catch (err: any) {
    recordFirestoreError("ai_plan_reviews", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

/**
 * Updates approval status (approve & publish, or reject) on both the per-user plan doc and review queue index atomically.
 */
export async function updateAiPlanReviewStatus(params: {
  userId: string;
  planId: string;
  status: AiPlanStatus;
  published: boolean;
  reviewNote: string;
  reviewedBy: string;
}): Promise<void> {
  if (!db || isMockFirebase) {
    throw new Error("Cloud Firestore connection required.");
  }
  const safeUserId = sanitizeId(params.userId);
  const safePlanId = sanitizeId(params.planId);
  const nowIso = new Date().toISOString();

  const batch = writeBatch(db);
  batch.update(doc(db, "users", safeUserId, "aiWorkoutPlans", safePlanId), {
    status: params.status,
    published: params.published,
    reviewNote: params.reviewNote.slice(0, 300),
    reviewedBy: params.reviewedBy,
    reviewedAt: nowIso,
    updatedAt: nowIso,
  });
  batch.update(doc(db, "ai_plan_reviews", safePlanId), {
    status: params.status,
    published: params.published,
    updatedAt: nowIso,
  });

  try {
    await batch.commit();
    recordFirestoreWrite(`users/${safeUserId}/aiWorkoutPlans`, 1);
    recordFirestoreWrite("ai_plan_reviews", 1);
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError("ai_plan_reviews", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}
