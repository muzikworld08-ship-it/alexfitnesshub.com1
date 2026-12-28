import {
  collection,
  doc,
  getDoc,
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
import type { AiPlanVersionEntry, ChallengeMode } from "../types/aiChallenge";

export type TagReviewStatus = "pending" | "approved" | "rejected";
export type AiPlanStatus = "draft" | "awaiting_review" | "approved" | "rejected";
export type AiPlanGenerationStatus = "pending" | "generating" | "ready" | "failed";
export type WorkoutLevelKey = "beginner" | "intermediate" | "advanced";

export interface ExerciseSafetyTagDoc {
  exerciseId: string;
  exerciseName: string;
  equipment: string;
  locations: string[];
  levels: WorkoutLevelKey[];
  injuryFlags: string[];
  status: TagReviewStatus;
  aiEnabled?: boolean;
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
  gifUrl?: string;
}

export interface AiPlanDay {
  dayNumber: number;
  title: string;
  focus: string;
  isRecoveryDay?: boolean;
  drills: AiPlanDrill[];
}

export interface AiWorkoutPlanDoc {
  planId: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  programId: string;
  challengeMode?: ChallengeMode;
  weekNumber?: number;
  totalWeeks?: number;
  level: WorkoutLevelKey;
  location: "home" | "gym" | "both";
  equipment: string[];
  daysPerWeek?: number;
  sessionDurationMinutes?: number;
  goal?: string;
  hasInjuries: boolean;
  injuries: string[];
  status: AiPlanStatus;
  generationStatus?: AiPlanGenerationStatus;
  generationError?: string;
  version?: number;
  versionHistory?: AiPlanVersionEntry[];
  isTestCopy: boolean;
  published: boolean;
  title: string;
  summary: string;
  safetyNotice: string;
  droppedUnverifiedCount: number;
  trainingDayCount?: number;
  recoveryDayCount?: number;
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
  challengeMode?: ChallengeMode;
  weekNumber?: number;
  level: WorkoutLevelKey;
  status: AiPlanStatus;
  generationStatus?: AiPlanGenerationStatus;
  generationError?: string;
  version?: number;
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
          aiEnabled: data.aiEnabled !== false,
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
    aiEnabled: tag.aiEnabled !== false,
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

  const version = Number.isFinite(Number(plan.version)) && Number(plan.version) >= 1 ? Math.round(Number(plan.version)) : 1;
  const generationStatus: AiPlanGenerationStatus = plan.generationStatus || "ready";

  const indexDoc: AiPlanReviewIndexDoc = {
    planId: safePlanId,
    userId: safeUserId,
    ...(plan.userEmail ? { userEmail: plan.userEmail } : {}),
    ...(plan.userName ? { userName: plan.userName } : {}),
    programId: plan.programId,
    ...(plan.challengeMode ? { challengeMode: plan.challengeMode } : {}),
    level: plan.level,
    status: plan.status,
    generationStatus,
    ...(plan.generationError ? { generationError: plan.generationError.slice(0, 240) } : {}),
    version,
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
    version,
    generationStatus,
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
 * Fetches a single full AI workout plan document for admin preview/editing.
 */
export async function fetchAiWorkoutPlanDoc(
  userId: string,
  planId: string
): Promise<AiWorkoutPlanDoc | null> {
  if (!db || isMockFirebase) return null;
  const safeUserId = sanitizeId(userId);
  const safePlanId = sanitizeId(planId);
  if (!safeUserId || !safePlanId) return null;
  try {
    const snap = await getDoc(doc(db, "users", safeUserId, "aiWorkoutPlans", safePlanId));
    recordFirestoreRead(`users/${safeUserId}/aiWorkoutPlans`, 1);
    recordFirestoreSuccess();
    return snap.exists() ? (snap.data() as AiWorkoutPlanDoc) : null;
  } catch (err: any) {
    recordFirestoreError(`users/${safeUserId}/aiWorkoutPlans`, String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

/**
 * Saves admin edits to an AI workout plan while incrementing its version and appending version history.
 */
export async function updateAiWorkoutPlanContent(params: {
  userId: string;
  planId: string;
  title: string;
  summary: string;
  days: AiPlanDay[];
  currentVersion?: number;
  existingHistory?: AiPlanVersionEntry[];
  updatedBy: string;
  editNote?: string;
}): Promise<{ version: number; versionHistory: AiPlanVersionEntry[]; updatedAt: string }> {
  if (!db || isMockFirebase) {
    throw new Error("Cloud Firestore connection required.");
  }
  const safeUserId = sanitizeId(params.userId);
  const safePlanId = sanitizeId(params.planId);
  const nowIso = new Date().toISOString();
  const nextVersion = Math.max(1, Math.round(Number(params.currentVersion) || 1)) + 1;
  const historyEntry: AiPlanVersionEntry = {
    version: nextVersion,
    summary: `Edited title/drills (${params.days.length} days)`,
    updatedBy: params.updatedBy,
    updatedAt: nowIso,
    ...(params.editNote ? { note: params.editNote.slice(0, 200) } : {}),
  };
  const nextHistory = [
    historyEntry,
    ...(Array.isArray(params.existingHistory) ? params.existingHistory : []),
  ].slice(0, 20);

  const batch = writeBatch(db);
  batch.update(doc(db, "users", safeUserId, "aiWorkoutPlans", safePlanId), {
    title: params.title.trim().slice(0, 120),
    summary: params.summary.trim().slice(0, 400),
    days: params.days,
    version: nextVersion,
    versionHistory: nextHistory,
    updatedAt: nowIso,
  });
  batch.update(doc(db, "ai_plan_reviews", safePlanId), {
    title: params.title.trim().slice(0, 120),
    version: nextVersion,
    updatedAt: nowIso,
  });

  try {
    await batch.commit();
    recordFirestoreWrite(`users/${safeUserId}/aiWorkoutPlans`, 1);
    recordFirestoreWrite("ai_plan_reviews", 1);
    recordFirestoreSuccess();
    return { version: nextVersion, versionHistory: nextHistory, updatedAt: nowIso };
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

function stripUndefinedFields<T extends Record<string, any>>(obj: T): T {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      out[k] = v.filter((item) => item !== undefined);
    } else if (v !== null && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
      out[k] = stripUndefinedFields(v);
    } else {
      out[k] = v;
    }
  }
  return out as T;
}

export interface AdminAiStatus {
  provider: string;
  groqConfigured: boolean;
  groqModel: string;
  geminiConfigured: boolean;
  storageBucket: string;
  projectId: string;
}

export async function fetchAiAdminStatus(): Promise<AdminAiStatus | null> {
  try {
    const { fetchWithFirebaseAuth } = await import("../lib/firebase");
    const res = await fetchWithFirebaseAuth("/api/admin/ai-status");
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data?.success) return null;
    return {
      provider: String(data.provider || "groq"),
      groqConfigured: Boolean(data.groqConfigured),
      groqModel: String(data.groqModel || "openai/gpt-oss-120b"),
      geminiConfigured: Boolean(data.geminiConfigured),
      storageBucket: String(data.storageBucket || ""),
      projectId: String(data.projectId || ""),
    };
  } catch {
    return null;
  }
}

/**
 * Assigns and publishes an approved AI workout plan directly to a verified target user UID.
 * Always validates targetUserId on the server before writing to Firestore.
 */
export async function assignAiWorkoutPlanToUser(params: {
  targetUserId: string;
  planDoc: AiWorkoutPlanDoc;
}): Promise<{ assignedAt: string; targetUserId: string; planId: string }> {
  const safeUid = sanitizeId(params.targetUserId);
  const safePlanId = sanitizeId(params.planDoc.planId);
  if (!safeUid || !safePlanId) {
    throw new Error("Valid target user UID and plan ID are required.");
  }

  const { fetchWithFirebaseAuth } = await import("../lib/firebase");
  const cleanPlan = stripUndefinedFields({
    ...params.planDoc,
    userId: safeUid,
    planId: safePlanId,
    isTestCopy: false,
    status: "approved" as const,
    published: true,
  });

  const res = await fetchWithFirebaseAuth("/api/admin/ai-workout-plan/assign", {
    method: "POST",
    body: JSON.stringify({
      targetUserId: safeUid,
      planId: safePlanId,
      planDoc: cleanPlan,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success) {
    throw new Error(data?.error || `Failed assigning plan (HTTP ${res.status}).`);
  }

  return {
    assignedAt: String(data.assignedAt || new Date().toISOString()),
    targetUserId: safeUid,
    planId: safePlanId,
  };
}

/**
 * Regenerates a single workout day via Groq AI using verified library exercises.
 */
export async function regenerateAiPlanDay(params: {
  programId: string;
  programTitle: string;
  dayNumber: number;
  dayFocus: string;
  currentDayTitle: string;
  level: WorkoutLevelKey;
  location: "home" | "gym" | "both";
  equipment: string[];
  injuries: string[];
  goal: string;
  gender?: string;
  sessionDurationMinutes?: number;
  excludeExerciseIds: string[];
  candidates: Array<Record<string, any>>;
}): Promise<{ day: AiPlanDay; model?: string }> {
  const { fetchWithFirebaseAuth } = await import("../lib/firebase");
  const res = await fetchWithFirebaseAuth("/api/admin/ai-workout-plan/regenerate-day", {
    method: "POST",
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.success || !data?.day) {
    throw new Error(data?.error || `Could not regenerate Day ${params.dayNumber} (HTTP ${res.status}).`);
  }
  return { day: data.day as AiPlanDay, model: data.model };
}

/**
 * Loads approved, coach-published AI workout plans for the signed-in athlete to display in My Plan / Today.
 */
export async function fetchPublishedAiWorkoutPlansForUser(userId: string): Promise<AiWorkoutPlanDoc[]> {
  if (!db || isMockFirebase) return [];
  const safeUid = sanitizeId(userId);
  if (!safeUid) return [];
  try {
    const snap = await getDocs(
      query(collection(db, "users", safeUid, "aiWorkoutPlans"), limit(15))
    );
    recordFirestoreRead(`users/${safeUid}/aiWorkoutPlans`, snap.size || 1);
    recordFirestoreSuccess();
    return snap.docs
      .map((d) => d.data() as AiWorkoutPlanDoc)
      .filter((p) => p && p.published === true && p.status === "approved" && !p.isTestCopy && Array.isArray(p.days) && p.days.length > 0)
      .sort((a, b) => String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || "")));
  } catch (err: any) {
    recordFirestoreError(`users/${safeUid}/aiWorkoutPlans`, String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    return [];
  }
}

