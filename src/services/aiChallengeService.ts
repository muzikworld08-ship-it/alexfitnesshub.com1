import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
  writeBatch,
} from "firebase/firestore";
import { db, fetchWithFirebaseAuth, isMockFirebase, isQuotaErrorObject } from "../lib/firebase";
import {
  recordFirestoreError,
  recordFirestoreRead,
  recordFirestoreSuccess,
  recordFirestoreWrite,
} from "../lib/firestoreDiagnostics";
import type { AiChallengeConfig, AiPlanVersionEntry } from "../types/aiChallenge";
import {
  buildClientTimeContextPayload,
  getLocalDateKey,
  resolveUserTimeZone,
} from "../utils/timezone";
import type {
  AiPlanDay,
  AiPlanDrill,
  AiPlanReviewIndexDoc,
  AiPlanStatus,
  AiWorkoutPlanDoc,
  WorkoutLevelKey,
} from "./aiWorkoutRulesService";
import {
  buildWeeklyBlockPlanId,
  isWeekGenerationNeeded,
  type UserChallengePreferences,
} from "./aiChallengePrefUtils";
import {
  saveMemberEnrollment,
  saveMemberWeeklySchedule,
  type MemberEnrollmentDoc,
  type WeekdayKey,
} from "./firestoreScheduleSync";

export const AI_WORKOUT_PLAN_MAX_KEYS = 40;
export const AI_PLAN_REVIEW_MAX_KEYS = 22;
export const AI_WEEKLY_PLAN_QUERY_LIMIT = 28; // Up to 28 weeks (~196 days) in a single bounded read

function sanitizeDocId(raw: string, maxLen = 100): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, maxLen);
}

function clampString(raw: unknown, maxLen: number, fallback = ""): string {
  const s = typeof raw === "string" ? raw.trim() : String(raw ?? fallback).trim();
  return s.slice(0, maxLen);
}

function normalizeIso(raw: unknown): string {
  if (typeof raw === "string" && raw.trim()) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return new Date().toISOString();
}

function sanitizeDrill(raw: any): AiPlanDrill | null {
  if (!raw || typeof raw !== "object") return null;
  const exerciseId = clampString(raw.exerciseId, 128);
  const exerciseName = clampString(raw.exerciseName, 160);
  if (!exerciseId || !exerciseName) return null;
  const drill: AiPlanDrill = {
    exerciseId,
    exerciseName,
    equipment: clampString(raw.equipment, 80, "bodyweight"),
    muscleGroup: clampString(raw.muscleGroup, 80, "full body"),
    sets: Math.max(1, Math.min(12, Math.round(Number(raw.sets) || 3))),
    reps: clampString(raw.reps, 40, "10-12"),
    restSeconds: Math.max(0, Math.min(600, Math.round(Number(raw.restSeconds) || 60))),
    note: clampString(raw.note, 240, ""),
  };
  const gifUrl = clampString(raw.gifUrl, 1000);
  if (gifUrl && /^https?:\/\//i.test(gifUrl)) {
    drill.gifUrl = gifUrl;
  }
  return drill;
}

function sanitizeDay(raw: any, fallbackDayNum: number): AiPlanDay {
  const isRecoveryDay = raw?.isRecoveryDay === true;
  const rawDrills = Array.isArray(raw?.drills) ? raw.drills : [];
  const drills = isRecoveryDay
    ? []
    : rawDrills
        .map((d: any) => sanitizeDrill(d))
        .filter((d: AiPlanDrill | null): d is AiPlanDrill => d !== null)
        .slice(0, 10);

  return {
    dayNumber: Math.max(1, Math.min(366, Math.round(Number(raw?.dayNumber) || fallbackDayNum))),
    title: clampString(raw?.title, 80, isRecoveryDay ? "Recovery Day" : `Day ${fallbackDayNum}`),
    focus: clampString(raw?.focus, 80, isRecoveryDay ? "Active Recovery" : "Full Body"),
    isRecoveryDay,
    drills,
  };
}

/**
 * Pure sanitizer enforcing blueprint volumetric bounds, anti-self-approval for injury-flagged plans,
 * and stripping coach-only fields before a member client write hits Firestore.
 */
export function sanitizeAiChallengePlanForFirestore(
  rawPlan: Partial<AiWorkoutPlanDoc> & { userId: string; programId: string },
  options?: { isMemberWrite?: boolean; previousStatus?: AiPlanStatus; previousVersion?: number }
): AiWorkoutPlanDoc {
  const isMemberWrite = options?.isMemberWrite !== false;
  const userId = sanitizeDocId(rawPlan.userId, 128);
  const programId = sanitizeDocId(rawPlan.programId, 80);
  if (!userId || !programId) {
    throw new Error("Valid userId and programId are required.");
  }

  const level: WorkoutLevelKey =
    rawPlan.level === "intermediate" || rawPlan.level === "advanced" ? rawPlan.level : "beginner";
  const location: "home" | "gym" | "both" =
    rawPlan.location === "gym" || rawPlan.location === "both" ? rawPlan.location : "home";
  const weekNumber = Math.max(1, Math.min(53, Math.round(Number(rawPlan.weekNumber) || 1)));
  const totalWeeks = Math.max(weekNumber, Math.min(53, Math.round(Number(rawPlan.totalWeeks) || weekNumber)));
  const planId = sanitizeDocId(
    rawPlan.planId || buildWeeklyBlockPlanId(programId, level, weekNumber),
    128
  );

  const equipment = Array.from(
    new Set(
      (Array.isArray(rawPlan.equipment) ? rawPlan.equipment : [])
        .map((e) => clampString(e, 60).toLowerCase())
        .filter(Boolean)
    )
  ).slice(0, 20);

  const injuries = Array.from(
    new Set(
      (Array.isArray(rawPlan.injuries) ? rawPlan.injuries : [])
        .map((i) => clampString(i, 60).toLowerCase())
        .filter((i) => i && i !== "none")
    )
  ).slice(0, 10);

  const hasInjuries = rawPlan.hasInjuries === true || injuries.length > 0;

  let status: AiPlanStatus =
    rawPlan.status === "draft" ||
    rawPlan.status === "awaiting_review" ||
    rawPlan.status === "approved" ||
    rawPlan.status === "rejected"
      ? rawPlan.status
      : hasInjuries
      ? "awaiting_review"
      : "approved";

  if (isMemberWrite) {
    // Members can never self-approve injury-flagged or previously rejected plans
    if (hasInjuries || options?.previousStatus === "rejected") {
      status = "awaiting_review";
    } else if (status === "draft" || status === "rejected") {
      status = "awaiting_review";
    }
  }

  const published = isMemberWrite
    ? !hasInjuries && status === "approved"
    : Boolean(rawPlan.published);

  const days = (Array.isArray(rawPlan.days) ? rawPlan.days : [])
    .slice(0, 7)
    .map((d, idx) => sanitizeDay(d, (weekNumber - 1) * 7 + idx + 1));

  const trainingDayCount = days.filter((d) => !d.isRecoveryDay && d.drills.length > 0).length;
  const recoveryDayCount = days.filter((d) => d.isRecoveryDay).length;

  const baseVersion = Math.max(1, Math.round(Number(rawPlan.version) || 1));
  const version =
    typeof options?.previousVersion === "number" && Number.isFinite(options.previousVersion)
      ? Math.max(baseVersion, Math.round(options.previousVersion))
      : baseVersion;

  const versionHistory: AiPlanVersionEntry[] | undefined = Array.isArray(rawPlan.versionHistory)
    ? rawPlan.versionHistory.slice(0, 20).map((v) => ({
        version: Math.max(1, Math.round(Number(v?.version) || 1)),
        summary: clampString(v?.summary, 180, "Plan update"),
        updatedBy: clampString(v?.updatedBy, 128, "ai_challenge_engine"),
        updatedAt: normalizeIso(v?.updatedAt),
        ...(v?.note ? { note: clampString(v.note, 200) } : {}),
      }))
    : undefined;

  const createdAt = normalizeIso(rawPlan.createdAt);
  const updatedAt = normalizeIso(rawPlan.updatedAt);

  const sanitized: AiWorkoutPlanDoc = {
    planId,
    userId,
    ...(rawPlan.userEmail ? { userEmail: clampString(rawPlan.userEmail, 160) } : {}),
    ...(rawPlan.userName ? { userName: clampString(rawPlan.userName, 120) } : {}),
    programId,
    challengeMode: "ai_personalized",
    weekNumber,
    totalWeeks,
    level,
    location,
    equipment,
    daysPerWeek: Math.max(1, Math.min(7, Math.round(Number(rawPlan.daysPerWeek) || trainingDayCount || 3))),
    sessionDurationMinutes: Math.max(
      10,
      Math.min(180, Math.round(Number(rawPlan.sessionDurationMinutes) || 40))
    ),
    goal: clampString(rawPlan.goal, 160, "General strength and conditioning"),
    hasInjuries,
    injuries,
    status,
    generationStatus:
      rawPlan.generationStatus === "pending" ||
      rawPlan.generationStatus === "generating" ||
      rawPlan.generationStatus === "failed"
        ? rawPlan.generationStatus
        : "ready",
    ...(rawPlan.generationError ? { generationError: clampString(rawPlan.generationError, 240) } : {}),
    version,
    ...(versionHistory ? { versionHistory } : {}),
    isTestCopy: isMemberWrite ? false : Boolean(rawPlan.isTestCopy),
    published,
    title: clampString(rawPlan.title, 160, `Week ${weekNumber} Personalized Plan`),
    summary: clampString(rawPlan.summary, 600, "Personalized weekly block built from verified exercises."),
    safetyNotice: clampString(
      rawPlan.safetyNotice,
      600,
      hasInjuries
        ? "Injury/pain preferences excluded where tagged. Awaiting coach review before publishing."
        : "Generated strictly from verified exercises with existing GIF demonstrations."
    ),
    droppedUnverifiedCount: Math.max(0, Math.round(Number(rawPlan.droppedUnverifiedCount) || 0)),
    trainingDayCount,
    recoveryDayCount,
    days,
    createdAt,
    updatedAt,
    createdBy: isMemberWrite ? "ai_challenge_engine" : clampString(rawPlan.createdBy, 128, "ai_challenge_engine"),
  };

  // Only non-member (admin) writes may include coach-review metadata
  if (!isMemberWrite) {
    if (rawPlan.reviewNote) sanitized.reviewNote = clampString(rawPlan.reviewNote, 300);
    if (rawPlan.reviewedBy) sanitized.reviewedBy = clampString(rawPlan.reviewedBy, 128);
    if (rawPlan.reviewedAt) sanitized.reviewedAt = normalizeIso(rawPlan.reviewedAt);
  }

  return sanitized;
}

/**
 * Builds the compact admin review queue index document (never includes days/drills arrays).
 */
export function buildAiPlanReviewIndex(plan: AiWorkoutPlanDoc): AiPlanReviewIndexDoc {
  return {
    planId: plan.planId,
    userId: plan.userId,
    ...(plan.userEmail ? { userEmail: plan.userEmail } : {}),
    ...(plan.userName ? { userName: plan.userName } : {}),
    programId: plan.programId,
    challengeMode: "ai_personalized",
    ...(plan.weekNumber ? { weekNumber: plan.weekNumber } : {}),
    level: plan.level,
    status: plan.status,
    generationStatus: plan.generationStatus || "ready",
    ...(plan.generationError ? { generationError: clampString(plan.generationError, 240) } : {}),
    version: plan.version || 1,
    isTestCopy: false,
    published: plan.published,
    hasInjuries: plan.hasInjuries,
    injuries: plan.injuries.slice(0, 10),
    title: clampString(plan.title, 160),
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
  };
}

/**
 * Builds a compact enrollment update for the EXISTING users/{uid}/enrollments/{programId} collection.
 */
export function buildAiChallengeEnrollmentPayload(params: {
  programId: string;
  level: WorkoutLevelKey;
  totalDays: number;
  startDateKey?: string;
  timeZone?: string;
  status?: "active" | "paused" | "completed";
}): Omit<MemberEnrollmentDoc, "userId" | "updatedAt"> {
  const timeZone = resolveUserTimeZone(params.timeZone);
  const todayKey =
    params.startDateKey && /^\d{4}-\d{2}-\d{2}$/.test(params.startDateKey)
      ? params.startDateKey
      : getLocalDateKey(Date.now(), timeZone);
  return {
    programId: sanitizeDocId(params.programId, 80),
    startDateKey: todayKey,
    timeZone,
    track: params.level,
    status: params.status || "active",
    totalDays: Math.max(1, Math.min(366, Math.round(Number(params.totalDays) || 30))),
  };
}

/**
 * Calls the authenticated server endpoint to generate ONE weekly AI challenge block.
 */
export async function requestAiChallengeWeekGeneration(params: {
  programId: string;
  programTitle?: string;
  totalDays?: number;
  weekNumber: number;
  completedWeeks?: number[];
  challengeEnvironment?: "home" | "gym" | "both";
  aiConfig?: Partial<AiChallengeConfig>;
  preferences: UserChallengePreferences;
}): Promise<{ ok: boolean; plan?: AiWorkoutPlanDoc; error?: string; status?: number }> {
  try {
    const res = await fetchWithFirebaseAuth("/api/ai-challenges/generate-week", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...params,
        clientTimeContext: buildClientTimeContextPayload(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success || !data?.plan) {
      return {
        ok: false,
        status: res.status,
        error: String(data?.error || `Generation failed (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      status: res.status,
      plan: data.plan as AiWorkoutPlanDoc,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: String(err?.message || "Network error while generating your weekly plan."),
    };
  }
}

/**
 * Atomically persists a validated weekly AI plan doc + its compact admin review index entry.
 * Preserves existing createdAt/version/rejected-status guards when updating an existing week doc.
 */
export async function persistAiChallengeWeekPlan(
  rawPlan: Partial<AiWorkoutPlanDoc> & { userId: string; programId: string },
  options?: { userName?: string; skipReviewQueue?: boolean }
): Promise<{ ok: boolean; plan?: AiWorkoutPlanDoc; error?: string; quotaExceeded?: boolean }> {
  if (!db || isMockFirebase) {
    return { ok: false, error: "Cloud Firestore connection is required to save your AI challenge plan." };
  }

  const safeUserId = sanitizeDocId(rawPlan.userId, 128);
  const safeProgId = sanitizeDocId(rawPlan.programId, 80);
  const safeLevel: WorkoutLevelKey =
    rawPlan.level === "intermediate" || rawPlan.level === "advanced" ? rawPlan.level : "beginner";
  const safeWeek = Math.max(1, Math.min(53, Math.round(Number(rawPlan.weekNumber) || 1)));
  const safePlanId = sanitizeDocId(
    rawPlan.planId || buildWeeklyBlockPlanId(safeProgId, safeLevel, safeWeek),
    128
  );

  const planRef = doc(db, "users", safeUserId, "aiWorkoutPlans", safePlanId);
  let previousStatus: AiPlanStatus | undefined;
  let previousVersion: number | undefined;
  let preservedCreatedAt: string | undefined;

  try {
    const existingSnap = await getDoc(planRef);
    recordFirestoreRead(`users/${safeUserId}/aiWorkoutPlans`, 1);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as AiWorkoutPlanDoc;
      previousStatus = existingData.status;
      previousVersion = typeof existingData.version === "number" ? existingData.version + 1 : 2;
      preservedCreatedAt = existingData.createdAt;
    }
  } catch (readErr: any) {
    // Proceeding as create if doc doesn't exist yet; surface real quota errors immediately
    if (isQuotaErrorObject(readErr)) {
      recordFirestoreError(
        `users/${safeUserId}/aiWorkoutPlans`,
        String(readErr?.code || "resource-exhausted"),
        String(readErr?.message || readErr),
        true
      );
      return {
        ok: false,
        quotaExceeded: true,
        error: "Daily Firestore quota reached. Please try again tomorrow.",
      };
    }
  }

  let sanitized: AiWorkoutPlanDoc;
  try {
    sanitized = sanitizeAiChallengePlanForFirestore(
      {
        ...rawPlan,
        planId: safePlanId,
        userId: safeUserId,
        programId: safeProgId,
        ...(options?.userName ? { userName: options.userName } : {}),
        ...(preservedCreatedAt ? { createdAt: preservedCreatedAt } : {}),
      },
      {
        isMemberWrite: true,
        previousStatus,
        previousVersion,
      }
    );
  } catch (valErr: any) {
    return { ok: false, error: String(valErr?.message || "Invalid AI challenge plan payload.") };
  }

  const batch = writeBatch(db);
  batch.set(planRef, sanitized);

  // Add to compact admin review queue whenever awaiting review, injury-flagged, or requested
  const needsQueueEntry =
    !options?.skipReviewQueue &&
    (sanitized.status === "awaiting_review" || sanitized.hasInjuries || sanitized.challengeMode === "ai_personalized");

  if (needsQueueEntry) {
    const indexDoc = buildAiPlanReviewIndex(sanitized);
    batch.set(doc(db, "ai_plan_reviews", safePlanId), indexDoc);
  }

  try {
    await batch.commit();
    recordFirestoreWrite(`users/${safeUserId}/aiWorkoutPlans`, 1);
    if (needsQueueEntry) recordFirestoreWrite("ai_plan_reviews", 1);
    recordFirestoreSuccess();
    return { ok: true, plan: sanitized };
  } catch (err: any) {
    const quotaExceeded = isQuotaErrorObject(err);
    recordFirestoreError(
      `users/${safeUserId}/aiWorkoutPlans`,
      String(err?.code || "unknown"),
      String(err?.message || err),
      quotaExceeded
    );
    return {
      ok: false,
      quotaExceeded,
      error: quotaExceeded
        ? "Daily Firestore quota reached. Your plan could not be saved right now."
        : String(err?.message || "Could not save your weekly AI challenge plan."),
    };
  }
}

/**
 * Loads all generated weekly blocks for a user's challenge in ONE bounded query (limit 28).
 */
export async function loadUserAiChallengeWeeks(
  userId: string,
  programId: string
): Promise<AiWorkoutPlanDoc[]> {
  if (!db || isMockFirebase) return [];
  const safeUserId = sanitizeDocId(userId, 128);
  const safeProgId = sanitizeDocId(programId, 80);
  if (!safeUserId || !safeProgId) return [];

  try {
    const snap = await getDocs(
      query(
        collection(db, "users", safeUserId, "aiWorkoutPlans"),
        where("programId", "==", safeProgId),
        where("challengeMode", "==", "ai_personalized"),
        limit(AI_WEEKLY_PLAN_QUERY_LIMIT)
      )
    );
    recordFirestoreRead(`users/${safeUserId}/aiWorkoutPlans`, snap.size || 1);
    recordFirestoreSuccess();
    const list: AiWorkoutPlanDoc[] = [];
    snap.forEach((d) => {
      const data = d.data() as AiWorkoutPlanDoc;
      if (data && data.programId === safeProgId) {
        list.push(data);
      }
    });
    return list.sort((a, b) => (Number(a.weekNumber) || 1) - (Number(b.weekNumber) || 1));
  } catch (err: any) {
    recordFirestoreError(
      `users/${safeUserId}/aiWorkoutPlans`,
      String(err?.code || "unknown"),
      String(err?.message || err),
      isQuotaErrorObject(err)
    );
    throw err;
  }
}

/**
 * Loads the user's existing enrollment doc for a challenge (reuses users/{uid}/enrollments/{programId}).
 */
export async function loadUserAiChallengeEnrollment(
  userId: string,
  programId: string
): Promise<MemberEnrollmentDoc | null> {
  if (!db || isMockFirebase) return null;
  const safeUserId = sanitizeDocId(userId, 128);
  const safeProgId = sanitizeDocId(programId, 80);
  if (!safeUserId || !safeProgId) return null;
  try {
    const snap = await getDoc(doc(db, "users", safeUserId, "enrollments", safeProgId));
    recordFirestoreRead(`users/${safeUserId}/enrollments`, 1);
    recordFirestoreSuccess();
    return snap.exists() ? (snap.data() as MemberEnrollmentDoc) : null;
  } catch (err: any) {
    recordFirestoreError(
      `users/${safeUserId}/enrollments`,
      String(err?.code || "unknown"),
      String(err?.message || err),
      isQuotaErrorObject(err)
    );
    throw err;
  }
}

/**
 * Saves challenge enrollment and weekly cadence into existing member subcollections.
 */
export async function saveUserAiChallengeEnrollment(params: {
  userId: string;
  programId: string;
  level: WorkoutLevelKey;
  totalDays: number;
  daysPerWeek: number;
  selectedTrainingDays?: WeekdayKey[];
  startDateKey?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const defaultDays: WeekdayKey[] =
    params.daysPerWeek <= 2
      ? ["mon", "thu"]
      : params.daysPerWeek === 3
      ? ["mon", "wed", "fri"]
      : params.daysPerWeek === 4
      ? ["mon", "tue", "thu", "fri"]
      : params.daysPerWeek === 5
      ? ["mon", "tue", "wed", "fri", "sat"]
      : params.daysPerWeek === 6
      ? ["mon", "tue", "wed", "thu", "fri", "sat"]
      : ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

  const enrollmentPayload = buildAiChallengeEnrollmentPayload({
    programId: params.programId,
    level: params.level,
    totalDays: params.totalDays,
    startDateKey: params.startDateKey,
  });

  const [enrollRes, schedRes] = await Promise.all([
    saveMemberEnrollment(params.userId, enrollmentPayload),
    saveMemberWeeklySchedule(params.userId, {
      programId: params.programId,
      trainingDaysPerWeek: params.daysPerWeek,
      selectedTrainingDays:
        Array.isArray(params.selectedTrainingDays) && params.selectedTrainingDays.length > 0
          ? params.selectedTrainingDays
          : defaultDays,
      timeZone: enrollmentPayload.timeZone,
      updatedBy: "ai_challenge_setup",
    }),
  ]);

  if (!enrollRes.ok) {
    return { ok: false, error: enrollRes.error || "Could not save challenge enrollment." };
  }
  if (!schedRes.ok) {
    return { ok: false, error: schedRes.error || "Could not save weekly schedule preferences." };
  }
  return { ok: true };
}

/**
 * Full orchestrated flow: guards completed weeks, generates ONE week on the server with Gemini,
 * validates/sanitizes it, persists atomically to Firestore, and updates enrollment on Week 1 join.
 */
export async function generateAndPersistAiChallengeWeek(params: {
  userId: string;
  userName?: string;
  programId: string;
  programTitle?: string;
  totalDays: number;
  weekNumber: number;
  completedWeeks?: number[];
  challengeEnvironment?: "home" | "gym" | "both";
  aiConfig?: Partial<AiChallengeConfig>;
  preferences: UserChallengePreferences;
  updateEnrollment?: boolean;
}): Promise<{ ok: boolean; plan?: AiWorkoutPlanDoc; error?: string; quotaExceeded?: boolean }> {
  if (!isWeekGenerationNeeded(params.weekNumber, params.completedWeeks)) {
    return {
      ok: false,
      error: `Week ${params.weekNumber} is already completed and preserved in your history.`,
    };
  }

  const genRes = await requestAiChallengeWeekGeneration({
    programId: params.programId,
    programTitle: params.programTitle,
    totalDays: params.totalDays,
    weekNumber: params.weekNumber,
    completedWeeks: params.completedWeeks,
    challengeEnvironment: params.challengeEnvironment,
    aiConfig: params.aiConfig,
    preferences: params.preferences,
  });

  if (!genRes.ok || !genRes.plan) {
    return { ok: false, error: genRes.error || "Failed generating weekly challenge plan." };
  }

  const persistRes = await persistAiChallengeWeekPlan(
    { ...genRes.plan, userId: params.userId, programId: params.programId },
    { userName: params.userName }
  );

  if (!persistRes.ok || !persistRes.plan) {
    return persistRes;
  }

  if (params.updateEnrollment) {
    await saveUserAiChallengeEnrollment({
      userId: params.userId,
      programId: params.programId,
      level: persistRes.plan.level,
      totalDays: params.totalDays,
      daysPerWeek: params.preferences.daysPerWeek,
    });
  }

  return { ok: true, plan: persistRes.plan };
}

/**
 * Fetches verified real-GIF replacement candidates for a single drill via Stage 3 server filtering.
 */
export async function requestAiExerciseSubstitutes(params: {
  programId: string;
  exerciseId: string;
  muscleGroup?: string;
  category?: string;
  currentEquipment?: string;
  level: WorkoutLevelKey;
  location: "home" | "gym" | "both";
  equipment: string[];
  injuries: string[];
  excludeIds: string[];
  challengeEnvironment?: "home" | "gym" | "both";
  aiConfig?: Partial<AiChallengeConfig>;
}): Promise<{ ok: boolean; candidates: any[]; error?: string }> {
  try {
    const res = await fetchWithFirebaseAuth("/api/ai-challenges/substitute-exercise", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...params,
        clientTimeContext: buildClientTimeContextPayload(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success) {
      return {
        ok: false,
        candidates: [],
        error: String(data?.error || `Could not find substitutes (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      candidates: Array.isArray(data.candidates) ? data.candidates : [],
    };
  } catch (err: any) {
    return {
      ok: false,
      candidates: [],
      error: String(err?.message || "Network error while finding exercise substitutes."),
    };
  }
}

export interface ServerChallengeScheduleStatusResponse {
  ok: boolean;
  status?: number;
  error?: string;
  serverNowIso?: string;
  serverNowMs?: number;
  completedDays?: number[];
  lastCompletedDay?: number;
  currentUnlockedDay?: number;
  isLocked?: boolean;
  nextDayNumber?: number;
  nextDayIsRestDay?: boolean;
  unlockAtIso?: string;
  unlockAtMs?: number;
  remainingMs?: number;
  nextTrainingDayNumber?: number;
  nextTrainingUnlockAtIso?: string;
  nextTrainingUnlockAtMs?: number;
  timeZone?: string;
  lastFeedback?: {
    dayNumber: number;
    rating: string;
    savedAtIso: string;
  };
  days?: Array<{
    dayNumber: number;
    title: string;
    focus: string;
    isRecoveryDay: boolean;
    isCompleted: boolean;
    isLocked: boolean;
    drillCount: number;
  }>;
}

export async function fetchChallengeScheduleStatus(
  programId: string,
  timeZone?: string
): Promise<ServerChallengeScheduleStatusResponse> {
  try {
    const res = await fetchWithFirebaseAuth(
      `/api/challenges/${encodeURIComponent(programId)}/schedule-status?timeZone=${encodeURIComponent(
        timeZone || "UTC"
      )}`
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success) {
      return {
        ok: false,
        status: res.status,
        error: String(data?.error || `Failed to load schedule lock status (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      status: res.status,
      ...data,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: String(err?.message || "Network error while checking challenge schedule status."),
    };
  }
}

export async function fetchChallengeDayAccess(
  programId: string,
  dayNumber: number,
  timeZone?: string
): Promise<{
  ok: boolean;
  locked: boolean;
  isRestDay?: boolean;
  status?: number;
  error?: string;
  message?: string;
  serverNowMs?: number;
  unlockAtMs?: number;
  unlockAtIso?: string;
  nextDayNumber?: number;
  nextDayIsRestDay?: boolean;
  drills?: any[];
  restDay?: any;
}> {
  try {
    const res = await fetchWithFirebaseAuth(
      `/api/challenges/${encodeURIComponent(programId)}/day/${encodeURIComponent(
        String(dayNumber)
      )}?timeZone=${encodeURIComponent(timeZone || "UTC")}`
    );
    const data = await res.json().catch(() => ({}));
    if (res.status === 403 && data?.locked) {
      return {
        ok: false,
        locked: true,
        status: 403,
        message: data.message,
        serverNowMs: data.serverNowMs,
        unlockAtMs: data.unlockAtMs,
        unlockAtIso: data.unlockAtIso,
        nextDayNumber: data.nextDayNumber,
        nextDayIsRestDay: data.nextDayIsRestDay,
      };
    }
    if (!res.ok || !data?.success) {
      return {
        ok: false,
        locked: false,
        status: res.status,
        error: String(data?.error || `Could not open Day ${dayNumber} (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      locked: false,
      isRestDay: Boolean(data.isRestDay),
      status: res.status,
      serverNowMs: data.serverNowMs,
      drills: Array.isArray(data.drills) ? data.drills : [],
      restDay: data.restDay,
    };
  } catch (err: any) {
    return {
      ok: false,
      locked: false,
      error: String(err?.message || "Network error verifying day unlock status."),
    };
  }
}

export async function completeChallengeDayOnServer(payload: {
  programId: string;
  programTitle?: string;
  dayNumber: number;
  workoutTitle?: string;
  exercisesCompleted?: number;
  durationSeconds?: number;
  difficultyRating?: string;
  timeZone?: string;
  scheduleDays?: Array<{
    dayNumber: number;
    isRecoveryDay?: boolean;
    title?: string;
    focus?: string;
  }>;
}): Promise<ServerChallengeScheduleStatusResponse & { isDuplicate?: boolean; feedbackSaved?: boolean; message?: string }> {
  try {
    const timezoneOffset = new Date().getTimezoneOffset();
    const res = await fetchWithFirebaseAuth("/api/challenges/complete-day", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, timezoneOffset }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 409 && data?.isDuplicate) {
      return {
        ok: true,
        isDuplicate: true,
        status: 409,
        message: data.message,
        ...data,
      };
    }
    if (!res.ok || !data?.success) {
      return {
        ok: false,
        status: res.status,
        error: String(data?.error || data?.message || `Completion save failed (HTTP ${res.status}).`),
      };
    }
    return {
      ok: true,
      status: res.status,
      ...data,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: String(err?.message || "Network error saving workout completion."),
    };
  }
}


