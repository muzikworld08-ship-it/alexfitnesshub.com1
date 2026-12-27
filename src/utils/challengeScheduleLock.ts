/**
 * Shared server-and-client helper for challenge daily locking, countdowns,
 * rest-day scheduling, and post-workout difficulty feedback.
 */

export const WORKOUT_DIFFICULTY_RATINGS = [
  "Very Easy",
  "Easy",
  "Just Right",
  "Challenging",
  "Very Difficult",
] as const;

export type WorkoutDifficultyRating = (typeof WORKOUT_DIFFICULTY_RATINGS)[number];

export function isValidWorkoutDifficultyRating(
  value: unknown
): value is WorkoutDifficultyRating {
  return (
    typeof value === "string" &&
    (WORKOUT_DIFFICULTY_RATINGS as readonly string[]).includes(value)
  );
}

export interface ChallengeDayScheduleMeta {
  dayNumber: number;
  title?: string;
  focus?: string;
  isRecoveryDay?: boolean;
  recoveryNotes?: string;
  drillCount?: number;
}

export interface ChallengeLockRecord {
  userId: string;
  programId: string;
  completedDays: number[];
  completedDatesByDay: Record<string, string>; // dayNumber -> ISO timestamp
  lastCompletedDay: number;
  lastCompletedAtIso: string;
  nextDayNumber: number;
  nextDayIsRestDay: boolean;
  nextUnlockAtIso: string; // server-authoritative ISO timestamp
  nextUnlockAtMs: number;
  nextTrainingDayNumber: number;
  nextTrainingUnlockAtIso: string;
  nextTrainingUnlockAtMs: number;
  timeZone: string;
  lastFeedback?: {
    dayNumber: number;
    rating: WorkoutDifficultyRating;
    savedAtIso: string;
  };
  updatedAtIso: string;
}

export interface ResolvedChallengeScheduleStatus {
  serverNowIso: string;
  serverNowMs: number;
  completedDays: number[];
  lastCompletedDay: number;
  currentUnlockedDay: number;
  isLocked: boolean;
  nextDayNumber: number;
  nextDayIsRestDay: boolean;
  unlockAtIso: string;
  unlockAtMs: number;
  remainingMs: number;
  nextTrainingDayNumber: number;
  nextTrainingUnlockAtIso: string;
  nextTrainingUnlockAtMs: number;
  timeZone: string;
  lastFeedback?: ChallengeLockRecord["lastFeedback"];
}

export const REST_DAY_MESSAGE =
  "Your body is recovering, rebuilding and getting stronger. Take time to recover, hydrate and prepare for your next training session.";

export const REST_DAY_RECOVERY_SUGGESTIONS = [
  {
    title: "Light Walking",
    detail: "Take a relaxed 15–25 minute walk to boost circulation and reduce stiffness.",
  },
  {
    title: "Gentle Stretching",
    detail: "Hold slow, comfortable stretches for tight hips, hamstrings, chest, and shoulders.",
  },
  {
    title: "Joint Mobility",
    detail: "Spend 5–10 minutes on controlled shoulder circles, cat-cow, and ankle mobility.",
  },
];

export function formatCountdownHMS(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "00:00:00";
  const totalSec = Math.ceil(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function formatWorkoutDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "1 min";
  const totalSec = Math.round(seconds);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return s > 0 ? `${m}m ${s}s` : `${m} min`;
  return `${s}s`;
}

/**
 * Computes next local midnight timestamp (in ms) for a given IANA timezone.
 */
export function computeNextMidnightMsForZone(nowMs: number, timeZone = "UTC"): {
  unlockAtMs: number;
  timeZone: string;
} {
  let safeTz = "UTC";
  try {
    if (timeZone && timeZone.trim()) {
      new Intl.DateTimeFormat("en-US", { timeZone: timeZone.trim() }).format(new Date(nowMs));
      safeTz = timeZone.trim();
    }
  } catch {
    safeTz = "UTC";
  }

  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: safeTz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(new Date(nowMs));

    const getPart = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
    const hourRaw = getPart("hour");
    const hour = hourRaw === 24 ? 0 : hourRaw;
    const minute = getPart("minute");
    const second = getPart("second");
    const msIntoLocalDay = ((hour * 60 + minute) * 60 + second) * 1000 + (nowMs % 1000);
    const remainingMs = Math.max(1000, 24 * 3600 * 1000 - msIntoLocalDay);
    return {
      unlockAtMs: nowMs + remainingMs,
      timeZone: safeTz,
    };
  } catch {
    const d = new Date(nowMs);
    d.setUTCHours(24, 0, 0, 0);
    return { unlockAtMs: d.getTime(), timeZone: "UTC" };
  }
}

/**
 * Adds N calendar days to a starting unlock timestamp while keeping the same local midnight boundary.
 */
export function advanceUnlockByDays(baseUnlockMs: number, extraDays: number): number {
  const safeExtra = Math.max(0, Math.floor(extraDays));
  return baseUnlockMs + safeExtra * 24 * 3600 * 1000;
}

/**
 * Given the current server timestamp and a stored lock record, computes whether the user is
 * currently locked, which day is unlocked right now, and when the next training day opens.
 */
export function resolveChallengeScheduleLockStatus(params: {
  lock: ChallengeLockRecord | null;
  scheduleDays?: ChallengeDayScheduleMeta[];
  serverNowMs?: number;
  defaultTimeZone?: string;
}): ResolvedChallengeScheduleStatus {
  const nowMs = params.serverNowMs ?? Date.now();
  const lock = params.lock;
  const tz = lock?.timeZone || params.defaultTimeZone || "UTC";

  if (!lock || !Array.isArray(lock.completedDays) || lock.completedDays.length === 0) {
    return {
      serverNowIso: new Date(nowMs).toISOString(),
      serverNowMs: nowMs,
      completedDays: [],
      lastCompletedDay: 0,
      currentUnlockedDay: 1,
      isLocked: false,
      nextDayNumber: 1,
      nextDayIsRestDay: false,
      unlockAtIso: "",
      unlockAtMs: 0,
      remainingMs: 0,
      nextTrainingDayNumber: 1,
      nextTrainingUnlockAtIso: "",
      nextTrainingUnlockAtMs: 0,
      timeZone: tz,
    };
  }

  const completedDays = Array.from(new Set(lock.completedDays.filter((d) => Number.isFinite(d) && d > 0))).sort(
    (a, b) => a - b
  );
  const lastCompletedDay = Math.max(lock.lastCompletedDay || 0, ...completedDays);
  const nextDayNumber = Math.max(1, lock.nextDayNumber || lastCompletedDay + 1);
  const unlockAtMs = Number(lock.nextUnlockAtMs || Date.parse(lock.nextUnlockAtIso || "") || 0);
  const isLocked = unlockAtMs > nowMs;

  const scheduleMap = new Map<number, ChallengeDayScheduleMeta>();
  for (const d of params.scheduleDays || []) {
    scheduleMap.set(Number(d.dayNumber), d);
  }
  const nextDayMeta = scheduleMap.get(nextDayNumber);
  const nextDayIsRestDay =
    nextDayMeta !== undefined
      ? Boolean(nextDayMeta.isRecoveryDay)
      : Boolean(lock.nextDayIsRestDay);

  let nextTrainingDayNumber = lock.nextTrainingDayNumber || nextDayNumber;
  let nextTrainingUnlockAtMs =
    Number(lock.nextTrainingUnlockAtMs || Date.parse(lock.nextTrainingUnlockAtIso || "") || unlockAtMs);

  if (nextDayIsRestDay && params.scheduleDays && params.scheduleDays.length > 0) {
    let offset = 1;
    while (offset <= 14) {
      const candidate = scheduleMap.get(nextDayNumber + offset);
      if (candidate && !candidate.isRecoveryDay) {
        nextTrainingDayNumber = candidate.dayNumber;
        nextTrainingUnlockAtMs = advanceUnlockByDays(
          Math.max(unlockAtMs, nowMs),
          offset
        );
        break;
      }
      offset += 1;
    }
  }

  const remainingMs = isLocked ? Math.max(0, unlockAtMs - nowMs) : 0;
  const currentUnlockedDay = isLocked ? lastCompletedDay : nextDayNumber;

  return {
    serverNowIso: new Date(nowMs).toISOString(),
    serverNowMs: nowMs,
    completedDays,
    lastCompletedDay,
    currentUnlockedDay,
    isLocked,
    nextDayNumber,
    nextDayIsRestDay,
    unlockAtIso: unlockAtMs > 0 ? new Date(unlockAtMs).toISOString() : "",
    unlockAtMs,
    remainingMs,
    nextTrainingDayNumber,
    nextTrainingUnlockAtIso:
      nextTrainingUnlockAtMs > 0 ? new Date(nextTrainingUnlockAtMs).toISOString() : "",
    nextTrainingUnlockAtMs,
    timeZone: tz,
    ...(lock.lastFeedback ? { lastFeedback: lock.lastFeedback } : {}),
  };
}

/**
 * Strips drills/exercises from any future locked day so API responses never leak
 * upcoming workout exercises before their scheduled unlock time.
 */
export function stripExercisesForLockedDays<
  T extends { dayNumber: number; isRecoveryDay?: boolean; drills?: any[]; exercises?: any[] }
>(days: T[], unlockedDayNumber: number, completedDays: number[] = []): Array<T & { isLocked: boolean }> {
  const doneSet = new Set(completedDays);
  return days.map((day) => {
    const isCompleted = doneSet.has(day.dayNumber);
    const isUnlocked = isCompleted || day.dayNumber <= unlockedDayNumber;
    if (isUnlocked) {
      return { ...day, isLocked: false };
    }
    return {
      ...day,
      isLocked: true,
      ...(Array.isArray(day.drills) ? { drills: [] } : {}),
      ...(Array.isArray(day.exercises) ? { exercises: [] } : {}),
    };
  });
}

/**
 * Checks whether a specific day number is currently accessible to the user.
 * Future locked days return false; already completed days return true (for history).
 */
export function isChallengeDayAccessible(
  dayNumber: number,
  status: Pick<ResolvedChallengeScheduleStatus, "completedDays" | "currentUnlockedDay" | "isLocked" | "nextDayNumber">
): boolean {
  if (status.completedDays.includes(dayNumber)) return true;
  if (status.isLocked) {
    return false;
  }
  return dayNumber <= status.currentUnlockedDay;
}
