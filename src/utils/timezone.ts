export const TIMEZONE_STORAGE_KEY = "alexfit_user_timezone";

export interface TimeZoneOption {
  id: string;
  label: string;
  region: string;
}

export const COMMON_TIMEZONES: TimeZoneOption[] = [
  { id: "America/New_York", label: "New York (Eastern Time)", region: "Americas" },
  { id: "America/Chicago", label: "Chicago (Central Time)", region: "Americas" },
  { id: "America/Denver", label: "Denver (Mountain Time)", region: "Americas" },
  { id: "America/Los_Angeles", label: "Los Angeles (Pacific Time)", region: "Americas" },
  { id: "America/Toronto", label: "Toronto (Eastern Time)", region: "Americas" },
  { id: "America/Sao_Paulo", label: "Sao Paulo (Brasilia Time)", region: "Americas" },
  { id: "Europe/London", label: "London (GMT / BST)", region: "Europe" },
  { id: "Europe/Paris", label: "Paris / Berlin / Madrid (CET)", region: "Europe" },
  { id: "Europe/Athens", label: "Athens / Cairo (EET)", region: "Europe / Africa" },
  { id: "Africa/Lagos", label: "Lagos (West Africa Time)", region: "Africa" },
  { id: "Africa/Johannesburg", label: "Johannesburg (SAST)", region: "Africa" },
  { id: "Africa/Nairobi", label: "Nairobi (East Africa Time)", region: "Africa" },
  { id: "Asia/Dubai", label: "Dubai (Gulf Standard Time)", region: "Middle East" },
  { id: "Asia/Kolkata", label: "Mumbai / Delhi (IST +05:30)", region: "Asia" },
  { id: "Asia/Singapore", label: "Singapore / Kuala Lumpur (SGT)", region: "Asia" },
  { id: "Asia/Tokyo", label: "Tokyo / Seoul (JST / KST)", region: "Asia" },
  { id: "Australia/Sydney", label: "Sydney / Melbourne (AEST)", region: "Oceania" },
  { id: "Pacific/Auckland", label: "Auckland (NZST)", region: "Oceania" },
  { id: "UTC", label: "Coordinated Universal Time (UTC)", region: "Global" }
];

export function isValidTimeZone(tz?: string | null): boolean {
  const clean = String(tz || "").trim();
  if (!clean || clean === "auto") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: clean }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function getDeviceTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidTimeZone(tz)) return tz;
  } catch {}
  return "UTC";
}

export function getStoredTimeZone(): string | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(TIMEZONE_STORAGE_KEY);
    if (raw && isValidTimeZone(raw)) return raw;
  } catch {}
  return null;
}

export function setStoredTimeZone(tz?: string | null): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (!tz || tz === "auto" || !isValidTimeZone(tz)) {
      localStorage.removeItem(TIMEZONE_STORAGE_KEY);
    } else {
      localStorage.setItem(TIMEZONE_STORAGE_KEY, tz.trim());
    }
  } catch {}
}

export function resolveUserTimeZone(preferredTz?: string | null): string {
  if (preferredTz && isValidTimeZone(preferredTz)) {
    return preferredTz.trim();
  }
  const stored = getStoredTimeZone();
  if (stored) return stored;
  return getDeviceTimeZone();
}

export interface LocalTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateKey: string;
  timeZone: string;
}

export function getLocalTimeParts(
  input: Date | number | string = Date.now(),
  timeZone?: string | null
): LocalTimeParts {
  const tz = resolveUserTimeZone(timeZone);
  const dateObj =
    input instanceof Date
      ? input
      : typeof input === "number"
      ? new Date(input)
      : new Date(input);
  const validDate = isNaN(dateObj.getTime()) ? new Date() : dateObj;

  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    }).formatToParts(validDate);

    const getVal = (type: string) =>
      Number(parts.find((p) => p.type === type)?.value || 0);
    const year = getVal("year");
    const month = getVal("month");
    const day = getVal("day");
    const hourRaw = getVal("hour");
    const hour = hourRaw === 24 ? 0 : hourRaw;
    const minute = getVal("minute");
    const second = getVal("second");
    const dateKey = `${String(year).padStart(4, "0")}-${String(month).padStart(
      2,
      "0"
    )}-${String(day).padStart(2, "0")}`;
    return { year, month, day, hour, minute, second, dateKey, timeZone: tz };
  } catch {
    const y = validDate.getUTCFullYear();
    const m = validDate.getUTCMonth() + 1;
    const d = validDate.getUTCDate();
    const h = validDate.getUTCHours();
    const min = validDate.getUTCMinutes();
    const s = validDate.getUTCSeconds();
    const dateKey = `${String(y).padStart(4, "0")}-${String(m).padStart(
      2,
      "0"
    )}-${String(d).padStart(2, "0")}`;
    return {
      year: y,
      month: m,
      day: d,
      hour: h,
      minute: min,
      second: s,
      dateKey,
      timeZone: "UTC"
    };
  }
}

export function getLocalDateKey(
  input: Date | number | string = new Date(),
  timeZone?: string | null
): string {
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  return getLocalTimeParts(input, timeZone).dateKey;
}

function addOneDayDateKey(dateKey: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return dateKey;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1, 12, 0, 0));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
    d.getUTCDate()
  ).padStart(2, "0")}`;
}

/**
 * Computes exact UTC timestamp (ms) for the next 00:00:00 midnight
 * in the user's selected or device IANA timezone, accounting for DST and fractional offsets.
 */
export function getNextLocalMidnightMs(
  nowMs: number = Date.now(),
  timeZone?: string | null
): number {
  const tz = resolveUserTimeZone(timeZone);
  const parts = getLocalTimeParts(nowMs, tz);
  const todayKey = parts.dateKey;
  const tomorrowKey = addOneDayDateKey(todayKey);

  const approxSecondsLeft =
    (23 - parts.hour) * 3600 + (59 - parts.minute) * 60 + (60 - parts.second);
  const approxMidnightMs =
    Math.floor(nowMs / 1000) * 1000 + approxSecondsLeft * 1000;

  let lo = approxMidnightMs - 2 * 3600 * 1000;
  let hi = approxMidnightMs + 2 * 3600 * 1000;

  // Ensure lo is still on todayKey or earlier, and hi is at least tomorrowKey
  while (getLocalDateKey(lo, tz) >= tomorrowKey && lo > nowMs - 24 * 3600 * 1000) {
    lo -= 3600 * 1000;
  }
  while (getLocalDateKey(hi, tz) < tomorrowKey && hi < nowMs + 48 * 3600 * 1000) {
    hi += 3600 * 1000;
  }

  // Binary search down to second-level precision
  let loSec = Math.floor(lo / 1000);
  let hiSec = Math.ceil(hi / 1000);
  while (loSec < hiSec) {
    const midSec = Math.floor((loSec + hiSec) / 2);
    const midKey = getLocalDateKey(midSec * 1000, tz);
    if (midKey >= tomorrowKey) {
      hiSec = midSec;
    } else {
      loSec = midSec + 1;
    }
  }

  const exactMidnightMs = loSec * 1000;
  return exactMidnightMs > nowMs ? exactMidnightMs : approxMidnightMs;
}

export function getMsUntilLocalMidnight(
  nowMs: number = Date.now(),
  timeZone?: string | null
): number {
  return Math.max(0, getNextLocalMidnightMs(nowMs, timeZone) - nowMs);
}

export const getUserTimeZone = resolveUserTimeZone;
export const msUntilNextMidnight = getMsUntilLocalMidnight;

export function hasLocalMidnightPassed(
  completedAtOrDateKey: number | string,
  nowMs: number = Date.now(),
  timeZone?: string | null
): boolean {
  const tz = resolveUserTimeZone(timeZone);
  const completedKey = getLocalDateKey(completedAtOrDateKey, tz);
  const currentKey = getLocalDateKey(nowMs, tz);
  return currentKey > completedKey;
}

export function formatTimeZoneClockPreview(
  timeZone?: string | null,
  nowMs: number = Date.now()
): string {
  const tz = resolveUserTimeZone(timeZone);
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      weekday: "short",
      hour: "numeric",
      minute: "2-digit"
    }).format(new Date(nowMs));
  } catch {
    return new Date(nowMs).toUTCString();
  }
}
