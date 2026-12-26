import { doc, getDoc, setDoc } from "firebase/firestore";
import { db, isMockFirebase, isQuotaErrorObject } from "../lib/firebase";
import {
  recordFirestoreError,
  recordFirestoreRead,
  recordFirestoreSuccess,
  recordFirestoreWrite,
} from "../lib/firestoreDiagnostics";

export interface DailyMetricsRecord {
  dateKey: string;
  steps: number;
  stepGoal: number;
  sleepHours: number;
  sleepGoal: number;
  activeCaloriesBurned: number;
  updatedAt: string;
}

const STORAGE_PREFIX = "afh_daily_metrics_v1_";
const EVENT_NAME = "afh:daily-metrics-updated";

function sanitizeId(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
}

export function getTodayMetricsDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function createDefaultDailyMetrics(dateKey: string = getTodayMetricsDateKey()): DailyMetricsRecord {
  return {
    dateKey,
    steps: 0,
    stepGoal: 8000,
    sleepHours: 0,
    sleepGoal: 8,
    activeCaloriesBurned: 0,
    updatedAt: new Date().toISOString(),
  };
}

function storageKey(userId: string | undefined, dateKey: string): string {
  return `${STORAGE_PREFIX}${sanitizeId(userId || "guest") || "guest"}_${sanitizeId(dateKey)}`;
}

export function loadLocalDailyMetrics(
  userId?: string,
  dateKey: string = getTodayMetricsDateKey()
): DailyMetricsRecord {
  const fallback = createDefaultDailyMetrics(dateKey);
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(storageKey(userId, dateKey));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DailyMetricsRecord>;
    return {
      dateKey,
      steps: Math.max(0, Math.round(Number(parsed.steps) || 0)),
      stepGoal: Math.max(1000, Math.round(Number(parsed.stepGoal) || 8000)),
      sleepHours: Math.max(0, Math.min(24, Number(parsed.sleepHours) || 0)),
      sleepGoal: Math.max(4, Math.min(12, Number(parsed.sleepGoal) || 8)),
      activeCaloriesBurned: Math.max(0, Math.round(Number(parsed.activeCaloriesBurned) || 0)),
      updatedAt: String(parsed.updatedAt || fallback.updatedAt),
    };
  } catch {
    return fallback;
  }
}

export async function saveDailyMetrics(
  userId: string | undefined,
  patch: Partial<Omit<DailyMetricsRecord, "dateKey" | "updatedAt">>,
  dateKey: string = getTodayMetricsDateKey()
): Promise<DailyMetricsRecord> {
  const current = loadLocalDailyMetrics(userId, dateKey);
  const next: DailyMetricsRecord = {
    dateKey,
    steps: Math.max(0, Math.round(Number(patch.steps ?? current.steps) || 0)),
    stepGoal: Math.max(1000, Math.round(Number(patch.stepGoal ?? current.stepGoal) || 8000)),
    sleepHours: Math.max(0, Math.min(24, Math.round((Number(patch.sleepHours ?? current.sleepHours) || 0) * 10) / 10)),
    sleepGoal: Math.max(4, Math.min(12, Number(patch.sleepGoal ?? current.sleepGoal) || 8)),
    activeCaloriesBurned: Math.max(
      0,
      Math.round(Number(patch.activeCaloriesBurned ?? current.activeCaloriesBurned) || 0)
    ),
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey(userId, dateKey), JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { userId, dateKey, record: next } }));
    } catch {
      // Ignore storage quota errors
    }
  }

  if (userId && userId !== "guest" && db && !isMockFirebase) {
    const safeUserId = sanitizeId(userId);
    const safeDate = sanitizeId(dateKey);
    if (safeUserId && safeDate) {
      try {
        await setDoc(doc(db, "users", safeUserId, "dailyMetrics", safeDate), next);
        recordFirestoreWrite(`users/${safeUserId}/dailyMetrics`, 1);
        recordFirestoreSuccess();
      } catch (err: any) {
        recordFirestoreError(
          `users/${safeUserId}/dailyMetrics`,
          String(err?.code || "unknown"),
          String(err?.message || err),
          isQuotaErrorObject(err)
        );
      }
    }
  }

  return next;
}

export async function fetchDailyMetricsRemote(
  userId: string | undefined,
  dateKey: string = getTodayMetricsDateKey()
): Promise<DailyMetricsRecord> {
  const local = loadLocalDailyMetrics(userId, dateKey);
  if (!userId || userId === "guest" || !db || isMockFirebase) return local;
  const safeUserId = sanitizeId(userId);
  const safeDate = sanitizeId(dateKey);
  if (!safeUserId || !safeDate) return local;

  try {
    const snap = await getDoc(doc(db, "users", safeUserId, "dailyMetrics", safeDate));
    recordFirestoreRead(`users/${safeUserId}/dailyMetrics`, 1);
    recordFirestoreSuccess();
    if (!snap.exists()) return local;
    const remote = snap.data() as Partial<DailyMetricsRecord>;
    const merged: DailyMetricsRecord = {
      dateKey,
      steps: Math.max(0, Math.round(Number(remote.steps ?? local.steps) || 0)),
      stepGoal: Math.max(1000, Math.round(Number(remote.stepGoal ?? local.stepGoal) || 8000)),
      sleepHours: Math.max(0, Math.min(24, Number(remote.sleepHours ?? local.sleepHours) || 0)),
      sleepGoal: Math.max(4, Math.min(12, Number(remote.sleepGoal ?? local.sleepGoal) || 8)),
      activeCaloriesBurned: Math.max(
        0,
        Math.round(Number(remote.activeCaloriesBurned ?? local.activeCaloriesBurned) || 0)
      ),
      updatedAt: String(remote.updatedAt || local.updatedAt),
    };
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(storageKey(userId, dateKey), JSON.stringify(merged));
      } catch {}
    }
    return merged;
  } catch (err: any) {
    recordFirestoreError(
      `users/${safeUserId}/dailyMetrics`,
      String(err?.code || "unknown"),
      String(err?.message || err),
      isQuotaErrorObject(err)
    );
    return local;
  }
}

export function subscribeDailyMetrics(handler: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}
