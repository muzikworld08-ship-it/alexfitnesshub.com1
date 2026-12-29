import { daysBetweenLocalDateKeys, getLocalDateKey, resolveUserTimeZone } from "./timezone";

export interface ProgramDayDateInfo {
  dateKey: string;
  weekday: string;
  shortDate: string;
  fullLabel: string;
  isToday: boolean;
}

/**
 * Parses a YYYY-MM-DD local date key into a UTC-anchored calendar Date so adding
 * (dayNumber - 1) never drifts across DST boundaries.
 */
function parseDateKeyToCalendarDate(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

/**
 * Calculates the real calendar date for a program day using:
 *   date = startDate + (dayNumber - 1)
 * Returns null when enrolledAt is missing or invalid so the UI never shows fake dates.
 */
export function getProgramDayDateInfo(
  enrolledAt: string | number | Date | undefined | null,
  dayNumber: number,
  preferredTimeZone?: string | null
): ProgramDayDateInfo | null {
  if (!enrolledAt || !Number.isFinite(dayNumber) || dayNumber < 1) return null;

  const tz = resolveUserTimeZone(preferredTimeZone);
  let startKey: string;
  if (typeof enrolledAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(enrolledAt.trim())) {
    startKey = enrolledAt.trim();
  } else {
    const startRaw = new Date(enrolledAt);
    if (Number.isNaN(startRaw.getTime())) return null;
    startKey = getLocalDateKey(startRaw, tz);
  }
  const startCal = parseDateKeyToCalendarDate(startKey);
  if (!startCal) return null;

  const targetCal = new Date(startCal.getTime() + Math.floor(dayNumber - 1) * 86400000);
  const targetKey = `${targetCal.getUTCFullYear()}-${String(targetCal.getUTCMonth() + 1).padStart(2, "0")}-${String(targetCal.getUTCDate()).padStart(2, "0")}`;
  const todayKey = getLocalDateKey(new Date(), tz);

  let weekday = "";
  let shortDate = targetKey;
  try {
    weekday = new Intl.DateTimeFormat(undefined, {
      weekday: "short",
      timeZone: "UTC"
    }).format(targetCal);
    shortDate = new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      timeZone: "UTC"
    }).format(targetCal);
  } catch {
    weekday = "";
  }

  return {
    dateKey: targetKey,
    weekday,
    shortDate,
    fullLabel: weekday ? `${weekday}, ${shortDate}` : shortDate,
    isToday: targetKey === todayKey
  };
}

/**
 * Returns the formatted enrollment start date string or null if not enrolled.
 */
export function formatProgramStartDate(
  enrolledAt: string | number | Date | undefined | null,
  preferredTimeZone?: string | null
): string | null {
  const info = getProgramDayDateInfo(enrolledAt, 1, preferredTimeZone);
  return info ? info.fullLabel : null;
}

/**
 * Calculates today's official challenge day based on real local calendar dates:
 * Day 1 is the enrollment calendar date in user's local timezone.
 * Day 2 is the next calendar date.
 * Does not advance prematurely on refresh or tab switch.
 */
export function calculateCurrentChallengeDay(
  enrolledAt: string | number | Date | undefined | null,
  preferredTimeZone?: string | null,
  nowMs: number = Date.now(),
  totalDays?: number
): number {
  if (!enrolledAt) return 1;

  const tz = resolveUserTimeZone(preferredTimeZone);
  let startKey: string;
  if (typeof enrolledAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(enrolledAt.trim())) {
    startKey = enrolledAt.trim();
  } else {
    const startRaw = new Date(enrolledAt);
    if (Number.isNaN(startRaw.getTime())) return 1;
    startKey = getLocalDateKey(startRaw, tz);
  }
  const todayKey = getLocalDateKey(nowMs, tz);

  if (todayKey < startKey) return 1;

  const daysDiff = daysBetweenLocalDateKeys(startKey, todayKey);
  const computedDay = Math.max(1, daysDiff + 1);

  if (typeof totalDays === "number" && totalDays > 0) {
    return Math.min(computedDay, totalDays);
  }
  return computedDay;
}

/**
 * Helper to determine if a challenge day is in the future (Upcoming).
 */
export function isDayUpcoming(
  dayNumber: number,
  enrolledAt: string | number | Date | undefined | null,
  preferredTimeZone?: string | null,
  nowMs: number = Date.now()
): boolean {
  if (!enrolledAt) return false;
  const todayDay = calculateCurrentChallengeDay(enrolledAt, preferredTimeZone, nowMs);
  return dayNumber > todayDay;
}
