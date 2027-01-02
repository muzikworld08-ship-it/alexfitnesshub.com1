import { recordWorkoutCompletion } from "./streakManager";
import { DAILY_PROGRESS_UPDATED_EVENT, dispatchDailyProgressUpdated } from "./dailyProgressSourceOfTruth";
import { PROGRAM_UNLOCKED_EVENT } from "./programWaitManager";
import { getLocalDateKey, resolveUserTimeZone } from "./timezone";

export type AutoActivityKind = "workout" | "cardio" | "rest";

export const NEXT_WORKOUT_READY_EVENT = "afh:next-workout-ready";
const AUTO_LOG_STORAGE_KEY = "afh_auto_activity_logs_v1";
const MAX_STORED_ENTRIES = 400;

export interface AutoActivityRecord {
  key: string;
  docId: string;
  userId: string;
  programId: string;
  programName: string;
  activityType: AutoActivityKind;
  dayNumber: number;
  dateKey: string;
  loggedAt: string;
  durationMinutes?: number;
  caloriesBurned?: number;
  notes?: string;
}

export interface AutoLogActivityInput {
  userId?: string | null;
  programId: string;
  programName?: string;
  activityType: AutoActivityKind;
  dayNumber: number;
  dateKey?: string | null;
  timeZone?: string | null;
  durationMinutes?: number;
  caloriesBurned?: number;
  notes?: string;
  onLogToAppContext?: (record: AutoActivityRecord) => Promise<void> | void;
}

export interface AutoLogActivityResult {
  logged: boolean;
  duplicate: boolean;
  key: string;
  docId: string;
  record: AutoActivityRecord;
}

// Synchronous in-memory lock set prevents double-logging even when two effects/tabs race
const inMemoryLoggedKeys = new Set<string>();

function sanitizeToken(raw: string): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || "item";
}

export function buildAutoActivityKey(params: {
  userId?: string | null;
  programId: string;
  activityType: AutoActivityKind;
  dayNumber: number;
  dateKey: string;
}): string {
  const uid = sanitizeToken(params.userId || "guest");
  const pid = sanitizeToken(params.programId || "general");
  const day = Math.max(1, Math.floor(Number(params.dayNumber) || 1));
  const dk = String(params.dateKey || "").slice(0, 10) || "today";
  return `${uid}::${pid}::${params.activityType}::day_${day}::${dk}`;
}

export function buildAutoActivityDocId(params: {
  userId?: string | null;
  programId: string;
  activityType: AutoActivityKind;
  dayNumber: number;
  dateKey: string;
}): string {
  const uid = sanitizeToken(params.userId || "guest").slice(0, 20);
  const pid = sanitizeToken(params.programId || "general").slice(0, 24);
  const day = Math.max(1, Math.floor(Number(params.dayNumber) || 1));
  const dk = String(params.dateKey || "").replace(/[^0-9]/g, "").slice(0, 8) || "00000000";
  return `auto_${uid}_${pid}_${params.activityType}_d${day}_${dk}`;
}

function readStoredAutoLogs(): Record<string, AutoActivityRecord> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(AUTO_LOG_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeStoredAutoLogs(map: Record<string, AutoActivityRecord>): void {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(map);
    const trimmed =
      entries.length > MAX_STORED_ENTRIES
        ? Object.fromEntries(
            entries
              .sort((a, b) => String(b[1]?.loggedAt || "").localeCompare(String(a[1]?.loggedAt || "")))
              .slice(0, MAX_STORED_ENTRIES)
          )
        : map;
    window.localStorage.setItem(AUTO_LOG_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota/privacy restrictions
  }
}

export function hasAutoActivityLogged(key: string): boolean {
  if (!key) return false;
  if (inMemoryLoggedKeys.has(key)) return true;
  const stored = readStoredAutoLogs();
  if (stored[key]) {
    inMemoryLoggedKeys.add(key);
    return true;
  }
  return false;
}

export function getAutoActivityRecord(key: string): AutoActivityRecord | null {
  if (!key) return null;
  const stored = readStoredAutoLogs();
  return stored[key] || null;
}

export function clearAutoActivityMemoryCacheForTests(): void {
  inMemoryLoggedKeys.clear();
}

export function isScheduledDateArrived(dateKey?: string | null, timeZone?: string | null): boolean {
  if (!dateKey) return true;
  const clean = String(dateKey).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return true;
  const todayKey = getLocalDateKey(new Date(), resolveUserTimeZone(timeZone));
  return clean <= todayKey;
}

/**
 * Automatically logs a workout, cardio day, or rest day with strict deduplication.
 * Prevents the same activity from being recorded twice across re-renders, refreshes, or timers.
 */
export function autoLogProgramActivity(input: AutoLogActivityInput): AutoLogActivityResult {
  const tz = resolveUserTimeZone(input.timeZone);
  const dateKey =
    input.dateKey && /^\d{4}-\d{2}-\d{2}$/.test(String(input.dateKey).slice(0, 10))
      ? String(input.dateKey).slice(0, 10)
      : getLocalDateKey(new Date(), tz);
  const dayNumber = Math.max(1, Math.floor(Number(input.dayNumber) || 1));
  const userId = String(input.userId || "guest").trim() || "guest";
  const programId = String(input.programId || "general_workout").trim() || "general_workout";
  const programName = String(input.programName || programId).trim() || programId;

  const key = buildAutoActivityKey({
    userId,
    programId,
    activityType: input.activityType,
    dayNumber,
    dateKey,
  });
  const docId = buildAutoActivityDocId({
    userId,
    programId,
    activityType: input.activityType,
    dayNumber,
    dateKey,
  });

  if (hasAutoActivityLogged(key)) {
    const existing =
      getAutoActivityRecord(key) || {
        key,
        docId,
        userId,
        programId,
        programName,
        activityType: input.activityType,
        dayNumber,
        dateKey,
        loggedAt: new Date().toISOString(),
        durationMinutes: input.durationMinutes,
        caloriesBurned: input.caloriesBurned,
        notes: input.notes,
      };
    return { logged: false, duplicate: true, key, docId, record: existing };
  }

  const labelByType: Record<AutoActivityKind, string> = {
    workout: `Day ${dayNumber} Workout (Auto-Logged)`,
    cardio: `Day ${dayNumber} Cardio (Auto-Logged)`,
    rest: `Day ${dayNumber} Rest & Recovery (Auto-Logged)`,
  };

  const record: AutoActivityRecord = {
    key,
    docId,
    userId,
    programId,
    programName,
    activityType: input.activityType,
    dayNumber,
    dateKey,
    loggedAt: new Date().toISOString(),
    durationMinutes:
      typeof input.durationMinutes === "number" && Number.isFinite(input.durationMinutes)
        ? Math.max(0, Math.round(input.durationMinutes))
        : undefined,
    caloriesBurned:
      typeof input.caloriesBurned === "number" && Number.isFinite(input.caloriesBurned)
        ? Math.max(0, Math.round(input.caloriesBurned))
        : input.activityType === "rest"
          ? 0
          : undefined,
    notes: input.notes || `${labelByType[input.activityType]} — ${programName}`,
  };

  // Mark synchronously before any side effects to block duplicate races
  inMemoryLoggedKeys.add(key);
  const stored = readStoredAutoLogs();
  stored[key] = record;
  writeStoredAutoLogs(stored);

  try {
    recordWorkoutCompletion({
      programId,
      programTitle: programName,
      dayNumber,
      workoutName: labelByType[input.activityType],
      completedAt: Date.now(),
      completedDateStr: dateKey,
      source: "program",
    });
  } catch (err) {
    console.warn("[autoActivityLogger] Could not update consistency streak:", err);
  }

  if (input.onLogToAppContext) {
    try {
      const maybePromise = input.onLogToAppContext(record);
      if (maybePromise && typeof (maybePromise as Promise<void>).catch === "function") {
        (maybePromise as Promise<void>).catch((err) => {
          console.warn("[autoActivityLogger] AppContext sync deferred:", err);
        });
      }
    } catch (err) {
      console.warn("[autoActivityLogger] AppContext sync error:", err);
    }
  }

  dispatchDailyProgressUpdated();
  return { logged: true, duplicate: false, key, docId, record };
}

export interface NextWorkoutPreparedDetail {
  programId: string;
  completedDay: number;
  nextDay: number;
  totalDays?: number;
  preparedAt: string;
}

/**
 * Signals the app that the previous countdown ended, activity is logged,
 * and the next workout in the user's program is ready.
 */
export function dispatchNextWorkoutPrepared(params: {
  programId: string;
  completedDay: number;
  nextDay: number;
  totalDays?: number;
}): void {
  if (typeof window === "undefined") return;
  const detail: NextWorkoutPreparedDetail = {
    programId: params.programId,
    completedDay: params.completedDay,
    nextDay: params.nextDay,
    totalDays: params.totalDays,
    preparedAt: new Date().toISOString(),
  };
  try {
    window.dispatchEvent(new CustomEvent(NEXT_WORKOUT_READY_EVENT, { detail }));
    window.dispatchEvent(new CustomEvent(PROGRAM_UNLOCKED_EVENT, { detail: { programId: params.programId } }));
    window.dispatchEvent(new CustomEvent(DAILY_PROGRESS_UPDATED_EVENT));
  } catch {
    // Ignore non-browser event errors
  }
}
