import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
} from "firebase/firestore";
import {
  cleanFirestoreData,
  db,
  getVerifiedFirebaseUid,
  isMockFirebase,
  safeFirestoreSetDocWithResult,
  waitForVerifiedFirebaseUid,
} from "../lib/firebase";
import {
  DEFAULT_CATEGORY_REST_SECONDS,
  GlobalTimerSettings,
  RecordedWorkoutSession,
  TrainingCategoryId,
  UniversalTimerExercise,
} from "../types/timer";
import { safeStorageGet, safeStorageSet } from "../utils/iosCompat";

const LOCAL_SETTINGS_KEY = "afh_global_timer_settings_v1";
const LOCAL_SESSIONS_KEY = "afh_workout_sessions_history_v1";

export function getDefaultGlobalTimerSettings(): GlobalTimerSettings {
  return {
    categoryRestSeconds: { ...DEFAULT_CATEGORY_REST_SECONDS },
    autoStartRestAfterWork: true,
    soundEnabled: true,
    voiceEnabled: false,
    hapticsEnabled: true,
    countdownWarningSec: 3,
    defaultWorkDurationSec: 40,
    updatedAt: new Date().toISOString(),
  };
}

export function normalizeCategoryId(raw?: string | null): TrainingCategoryId {
  const val = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (val.includes("box") || val.includes("combat") || val.includes("hybrid")) return "boxing";
  if (val.includes("calisthen")) return "calisthenics";
  if (val.includes("core") || val.includes("ab") || val.includes("belly")) return "core";
  if (val.includes("cardio") || val.includes("rope") || val.includes("interval") || val.includes("run")) {
    return "cardio_intervals";
  }
  if (val.includes("hiit") || val.includes("metabolic") || val.includes("shred")) return "hiit";
  if (val.includes("stretch") || val.includes("mobil") || val.includes("yoga") || val.includes("posture")) {
    return "stretching";
  }
  if (val.includes("home")) return "home_workout";
  if (val.includes("strength") || val.includes("immortal") || val.includes("muscle") || val.includes("weight")) {
    return "strength";
  }
  return "home_workout";
}

/**
 * Parses rest strings such as "45s", "1m 30s", "1:30", "60-90s", or numeric seconds.
 */
export function parseRestDurationSeconds(raw?: string | number | null): number | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    return Math.max(5, Math.min(600, Math.round(raw)));
  }

  if (typeof raw !== "string") return null;
  const text = raw.trim().toLowerCase();
  if (!text) return null;

  // Format mm:ss
  const mmss = text.match(/^(\d{1,2})\s*:\s*(\d{1,2})$/);
  if (mmss) {
    const mins = parseInt(mmss[1], 10) || 0;
    const secs = parseInt(mmss[2], 10) || 0;
    const total = mins * 60 + secs;
    return total > 0 ? Math.max(5, Math.min(600, total)) : null;
  }

  // Range format such as "60-90s" or "45 - 60 sec" -> use lower bound
  const rangeMatch = text.match(/^(\d+)\s*[-–—]\s*(\d+)\s*(?:s|sec|secs|second|seconds)?$/);
  if (rangeMatch) {
    const lower = parseInt(rangeMatch[1], 10);
    if (Number.isFinite(lower) && lower > 0) {
      return Math.max(5, Math.min(600, lower));
    }
  }

  // Format Xm Ys
  const minMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)\b/);
  const secMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)\b/);
  if (minMatch || secMatch) {
    const mins = minMatch ? parseFloat(minMatch[1]) : 0;
    const secs = secMatch ? parseFloat(secMatch[1]) : 0;
    const total = Math.round(mins * 60 + secs);
    return total > 0 ? Math.max(5, Math.min(600, total)) : null;
  }

  // Plain numeric string or range ("60-90s" -> 60)
  const plainMatch = text.match(/(\d+)/);
  if (plainMatch) {
    const parsed = parseInt(plainMatch[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.max(5, Math.min(600, parsed));
    }
  }

  return null;
}

/**
 * Deterministic precedence:
 * 1) Explicit numeric exercise.restSeconds
 * 2) Parsed string exercise.restTime or exercise.rest
 * 3) Admin-configured categoryRestSeconds[category]
 * 4) Default category rest seconds
 * 5) 45s safety fallback
 */
export function resolveExerciseRestSeconds(
  exercise: Partial<UniversalTimerExercise> | null | undefined,
  category: TrainingCategoryId,
  settings?: GlobalTimerSettings | null
): number {
  if (
    typeof exercise?.restSeconds === "number" &&
    Number.isFinite(exercise.restSeconds) &&
    exercise.restSeconds > 0
  ) {
    return Math.max(5, Math.min(600, Math.round(exercise.restSeconds)));
  }

  const parsedString =
    parseRestDurationSeconds(exercise?.restTime) ?? parseRestDurationSeconds(exercise?.rest);
  if (parsedString && parsedString > 0) {
    return parsedString;
  }

  const resolvedCat = exercise?.category
    ? normalizeCategoryId(String(exercise.category))
    : category;

  const configured = settings?.categoryRestSeconds?.[resolvedCat];
  if (typeof configured === "number" && Number.isFinite(configured) && configured > 0) {
    return Math.max(5, Math.min(600, Math.round(configured)));
  }

  return DEFAULT_CATEGORY_REST_SECONDS[resolvedCat] || 45;
}

function mergeWithDefaults(raw: any): GlobalTimerSettings {
  const defaults = getDefaultGlobalTimerSettings();
  if (!raw || typeof raw !== "object") return defaults;

  const mergedCategories: Record<TrainingCategoryId, number> = {
    ...DEFAULT_CATEGORY_REST_SECONDS,
  };
  const srcCats = raw.categoryRestSeconds || {};
  (Object.keys(DEFAULT_CATEGORY_REST_SECONDS) as TrainingCategoryId[]).forEach((key) => {
    const val = Number(srcCats[key]);
    if (Number.isFinite(val) && val >= 5 && val <= 600) {
      mergedCategories[key] = Math.round(val);
    }
  });

  return {
    categoryRestSeconds: mergedCategories,
    autoStartRestAfterWork:
      typeof raw.autoStartRestAfterWork === "boolean"
        ? raw.autoStartRestAfterWork
        : defaults.autoStartRestAfterWork,
    soundEnabled:
      typeof raw.soundEnabled === "boolean" ? raw.soundEnabled : defaults.soundEnabled,
    voiceEnabled:
      typeof raw.voiceEnabled === "boolean" ? raw.voiceEnabled : defaults.voiceEnabled,
    hapticsEnabled:
      typeof raw.hapticsEnabled === "boolean" ? raw.hapticsEnabled : defaults.hapticsEnabled,
    countdownWarningSec:
      Number.isFinite(Number(raw.countdownWarningSec)) && Number(raw.countdownWarningSec) >= 0
        ? Math.min(10, Math.max(0, Math.round(Number(raw.countdownWarningSec))))
        : defaults.countdownWarningSec,
    defaultWorkDurationSec:
      Number.isFinite(Number(raw.defaultWorkDurationSec)) &&
      Number(raw.defaultWorkDurationSec) >= 10
        ? Math.min(300, Math.max(10, Math.round(Number(raw.defaultWorkDurationSec))))
        : defaults.defaultWorkDurationSec,
    updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : defaults.updatedAt,
  };
}

export function loadCachedGlobalTimerSettings(): GlobalTimerSettings {
  try {
    const raw = safeStorageGet(LOCAL_SETTINGS_KEY);
    if (raw) {
      return mergeWithDefaults(JSON.parse(raw));
    }
  } catch {
    // Ignore storage read error
  }
  return getDefaultGlobalTimerSettings();
}

export function subscribeTimerSettings(
  onUpdate: (settings: GlobalTimerSettings) => void,
  onError?: (message: string) => void
): () => void {
  onUpdate(loadCachedGlobalTimerSettings());

  if (!db || isMockFirebase) {
    return () => {};
  }

  const ref = doc(db, "app_settings", "timer_settings");
  const unsub = onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        const merged = mergeWithDefaults(snap.data());
        try {
          safeStorageSet(LOCAL_SETTINGS_KEY, JSON.stringify(merged));
        } catch {
          // ignore
        }
        onUpdate(merged);
      } else {
        onUpdate(loadCachedGlobalTimerSettings());
      }
    },
    (err) => {
      if (onError) {
        onError(err?.message || "Unable to sync global timer settings.");
      }
    }
  );

  return unsub;
}

export async function saveGlobalTimerSettings(
  settings: GlobalTimerSettings
): Promise<{ ok: boolean; error?: string }> {
  const normalized = mergeWithDefaults({
    ...settings,
    updatedAt: new Date().toISOString(),
  });

  try {
    safeStorageSet(LOCAL_SETTINGS_KEY, JSON.stringify(normalized));
  } catch {
    // ignore
  }

  if (!db || isMockFirebase) {
    return { ok: true };
  }

  return await safeFirestoreSetDocWithResult(
    doc(db, "app_settings", "timer_settings"),
    cleanFirestoreData(normalized),
    { merge: true },
    true
  );
}

function appendLocalSessionHistory(session: RecordedWorkoutSession): void {
  try {
    const raw = safeStorageGet(LOCAL_SESSIONS_KEY);
    const prev: RecordedWorkoutSession[] = raw ? JSON.parse(raw) : [];
    const next = [session, ...prev.filter((s) => s.id !== session.id)].slice(0, 100);
    safeStorageSet(LOCAL_SESSIONS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export function loadLocalWorkoutSessions(): RecordedWorkoutSession[] {
  try {
    const raw = safeStorageGet(LOCAL_SESSIONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function recordGuidedWorkoutSession(params: {
  sessionId: string;
  uid?: string | null;
  workoutTitle: string;
  category: TrainingCategoryId;
  programId?: string;
  dayNumber?: number;
  durationSec: number;
  exercisesCompleted: number;
  totalExercises: number;
  setsCompleted: number;
}): Promise<{ ok: boolean; syncedToCloud: boolean }> {
  const nowIso = new Date().toISOString();
  const dateKey = nowIso.slice(0, 10);
  const safeDuration = Math.max(0, Math.round(params.durationSec || 0));
  const safeSessionId = (params.sessionId || `ws_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, "_");
  const verifiedUid =
    getVerifiedFirebaseUid(params.uid) || (await waitForVerifiedFirebaseUid(params.uid, 1200));

  const record: RecordedWorkoutSession = {
    id: safeSessionId,
    uid: verifiedUid || params.uid || "local_athlete",
    workoutTitle: params.workoutTitle || "Guided Workout",
    category: params.category || "home_workout",
    programId: params.programId,
    dayNumber: params.dayNumber,
    durationSec: safeDuration,
    exercisesCompleted: Math.max(0, params.exercisesCompleted),
    totalExercises: Math.max(0, params.totalExercises),
    setsCompleted: Math.max(0, params.setsCompleted),
    completedAt: nowIso,
    createdAt: nowIso,
  };

  appendLocalSessionHistory(record);

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("afh:workout-session-recorded", { detail: record })
    );
  }

  if (!db || isMockFirebase || !verifiedUid) {
    return { ok: true, syncedToCloud: false };
  }

  const sessionPayload: Record<string, any> = {
    id: safeSessionId,
    uid: verifiedUid,
    workoutTitle: record.workoutTitle.slice(0, 140),
    category: record.category,
    durationSec: safeDuration,
    exercisesCompleted: record.exercisesCompleted,
    totalExercises: record.totalExercises,
    setsCompleted: record.setsCompleted,
    completedAt: nowIso,
    createdAt: nowIso,
  };
  if (params.programId) sessionPayload.programId = String(params.programId).slice(0, 80);
  if (typeof params.dayNumber === "number" && params.dayNumber > 0) {
    sessionPayload.dayNumber = Math.round(params.dayNumber);
  }

  const progressId = `${verifiedUid}_${dateKey}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  const progressPayload = {
    id: progressId,
    uid: verifiedUid,
    dateKey,
    lastWorkoutTitle: record.workoutTitle.slice(0, 140),
    category: record.category,
    durationSec: safeDuration,
    exercisesCompleted: record.exercisesCompleted,
    setsCompleted: record.setsCompleted,
    updatedAt: nowIso,
  };

  const [sessionRes, progressRes] = await Promise.all([
    safeFirestoreSetDocWithResult(
      doc(db, "workout_sessions", safeSessionId),
      cleanFirestoreData(sessionPayload),
      { merge: true }
    ),
    safeFirestoreSetDocWithResult(
      doc(db, "workout_progress", progressId),
      cleanFirestoreData(progressPayload),
      { merge: true }
    ),
  ]);

  return {
    ok: sessionRes.ok || progressRes.ok,
    syncedToCloud: sessionRes.ok && progressRes.ok,
  };
}

export async function fetchRecentWorkoutSessions(
  maxCount = 25
): Promise<RecordedWorkoutSession[]> {
  const local = loadLocalWorkoutSessions();
  if (!db || isMockFirebase) {
    return local.slice(0, maxCount);
  }

  try {
    const snap = await getDocs(
      query(
        collection(db, "workout_sessions"),
        orderBy("completedAt", "desc"),
        limit(maxCount)
      )
    );
    const cloud = snap.docs.map((d) => ({
      ...(d.data() as RecordedWorkoutSession),
      id: d.id,
    }));
    if (cloud.length > 0) return cloud;
    return local.slice(0, maxCount);
  } catch {
    return local.slice(0, maxCount);
  }
}
