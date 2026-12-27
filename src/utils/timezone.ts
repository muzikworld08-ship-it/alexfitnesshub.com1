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
    dispatchTimeZoneChanged(tz);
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

export type TimeOfDayPeriod = "morning" | "afternoon" | "evening" | "night";
export type MealSlotType = "Breakfast" | "Lunch" | "Snack" | "Dinner";

export interface ClientTimeContextPayload {
  utcIso: string;
  timestampMs: number;
  localDate: string;
  dateKey: string;
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
  dayName: string;
  shortDayName: string;
  localTime: string; // e.g. "07:35 AM"
  time24: string; // e.g. "07:35"
  time12: string;
  hour: number;
  minute: number;
  timeOfDayPeriod: TimeOfDayPeriod;
  suggestedMealSlot: MealSlotType;
  timeZone: string;
  utcOffsetMinutes: number;
  utcOffsetLabel: string;
}

const WEEKDAY_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function getTimeOfDayPeriod(hour: number): TimeOfDayPeriod {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 5 && h < 12) return "morning";
  if (h >= 12 && h < 17) return "afternoon";
  if (h >= 17 && h < 21) return "evening";
  return "night";
}

export function getNextMealSlotForHour(hour: number): MealSlotType {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 4 && h < 11) return "Breakfast";
  if (h >= 11 && h < 15) return "Lunch";
  if (h >= 15 && h < 18) return "Snack";
  return "Dinner";
}

export function getLocalDayOfWeek(
  input: Date | number | string = Date.now(),
  timeZone?: string | null
): number {
  const parts = getLocalTimeParts(input, timeZone);
  const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0));
  return utc.getUTCDay();
}

export function getLocalDayNames(
  input: Date | number | string = Date.now(),
  timeZone?: string | null
): { dayOfWeek: number; dayName: string; shortDayName: string } {
  const dow = getLocalDayOfWeek(input, timeZone);
  return {
    dayOfWeek: dow,
    dayName: WEEKDAY_LONG[dow] || "Monday",
    shortDayName: WEEKDAY_SHORT[dow] || "Mon",
  };
}

export function getUtcOffsetMinutes(
  input: Date | number | string = Date.now(),
  timeZone?: string | null
): number {
  const tz = resolveUserTimeZone(timeZone);
  const d =
    input instanceof Date
      ? input
      : typeof input === "number"
      ? new Date(input)
      : new Date(input);
  const valid = Number.isNaN(d.getTime()) ? new Date() : d;
  const parts = getLocalTimeParts(valid, tz);
  const wallAsUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  const instantSecMs = Math.floor(valid.getTime() / 1000) * 1000;
  return Math.round((wallAsUtcMs - instantSecMs) / 60000);
}

export function formatUtcOffsetLabel(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(Math.round(offsetMinutes));
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `UTC${sign}${hh}:${mm}`;
}

export function toUtcIso(input: Date | number | string = Date.now()): string {
  const d =
    input instanceof Date
      ? input
      : typeof input === "number"
      ? new Date(input)
      : new Date(input);
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

export function addDaysToLocalDateKey(dateKey: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || "").trim());
  if (!m) {
    const base = getLocalDateKey(Date.now());
    return addDaysToLocalDateKey(base, deltaDays);
  }
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays, 12, 0, 0));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
    d.getUTCDate()
  ).padStart(2, "0")}`;
}

export function daysBetweenLocalDateKeys(startKey: string, endKey: string): number {
  const m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(startKey || "").trim());
  const m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(endKey || "").trim());
  if (!m1 || !m2) return 0;
  const t1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]), 12, 0, 0);
  const t2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]), 12, 0, 0);
  return Math.round((t2 - t1) / 86400000);
}

export function getWeekStartMondayKey(dateKey: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || "").trim());
  if (!m) return dateKey;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0));
  const dow = d.getUTCDay();
  const offsetToMon = dow === 0 ? -6 : 1 - dow;
  return addDaysToLocalDateKey(dateKey, offsetToMon);
}

export function extractLocalDateKey(
  rawValue: Date | number | string | null | undefined,
  timeZone?: string | null
): string | null {
  if (rawValue === null || rawValue === undefined || rawValue === "") return null;
  if (typeof rawValue === "string") {
    const trimmed = rawValue.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const d = new Date(trimmed);
    if (!Number.isNaN(d.getTime())) {
      return getLocalDateKey(d, timeZone);
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
    return null;
  }
  const d = rawValue instanceof Date ? rawValue : new Date(rawValue);
  if (Number.isNaN(d.getTime())) return null;
  return getLocalDateKey(d, timeZone);
}

export function getNowTimeContext(
  preferredTz?: string | null,
  nowMs: number = Date.now()
): ClientTimeContextPayload {
  const tz = resolveUserTimeZone(preferredTz);
  const parts = getLocalTimeParts(nowMs, tz);
  const { dayOfWeek, dayName, shortDayName } = getLocalDayNames(nowMs, tz);
  const time24 = `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
  const period12 = parts.hour >= 12 ? "PM" : "AM";
  const h12 = parts.hour % 12 === 0 ? 12 : parts.hour % 12;
  const time12 = `${String(h12).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")} ${period12}`;
  const offsetMin = getUtcOffsetMinutes(nowMs, tz);

  return {
    utcIso: new Date(nowMs).toISOString(),
    timestampMs: nowMs,
    localDate: parts.dateKey,
    dateKey: parts.dateKey,
    dayOfWeek,
    dayName,
    shortDayName,
    localTime: time12,
    time24,
    time12,
    hour: parts.hour,
    minute: parts.minute,
    timeOfDayPeriod: getTimeOfDayPeriod(parts.hour),
    suggestedMealSlot: getNextMealSlotForHour(parts.hour),
    timeZone: tz,
    utcOffsetMinutes: offsetMin,
    utcOffsetLabel: formatUtcOffsetLabel(offsetMin),
  };
}

export const buildClientTimeContextPayload = getNowTimeContext;

export function formatLocalDate(
  input: Date | number | string | null | undefined,
  timeZone?: string | null,
  options: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", year: "numeric" }
): string {
  if (input === null || input === undefined || input === "") return "";
  const tz = resolveUserTimeZone(timeZone);
  let dateObj: Date;
  if (input instanceof Date) {
    dateObj = input;
  } else if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    const [y, m, d] = input.trim().split("-").map(Number);
    dateObj = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  } else {
    dateObj = new Date(input);
  }
  if (Number.isNaN(dateObj.getTime())) return String(input);
  try {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone: tz }).format(dateObj);
  } catch {
    return dateObj.toDateString();
  }
}

export function formatLocalTime(
  input: Date | number | string | null | undefined,
  timeZone?: string | null,
  options: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" }
): string {
  if (input === null || input === undefined || input === "") return "";
  const tz = resolveUserTimeZone(timeZone);
  const dateObj = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dateObj.getTime())) return String(input);
  try {
    return new Intl.DateTimeFormat(undefined, { ...options, timeZone: tz }).format(dateObj);
  } catch {
    return dateObj.toTimeString().slice(0, 5);
  }
}

export function formatLocalDateTime(
  input: Date | number | string | null | undefined,
  timeZone?: string | null
): string {
  if (input === null || input === undefined || input === "") return "";
  const tz = resolveUserTimeZone(timeZone);
  const dateObj = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dateObj.getTime())) return String(input);
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone: tz,
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(dateObj);
  } catch {
    return dateObj.toLocaleString();
  }
}

export const TIMEZONE_CHANGED_EVENT = "afh:timezone-changed";
export const MIDNIGHT_ROLLOVER_EVENT = "afh:local-midnight-rollover";

export function dispatchTimeZoneChanged(timeZone?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(
      new CustomEvent(TIMEZONE_CHANGED_EVENT, {
        detail: { timeZone: resolveUserTimeZone(timeZone) },
      })
    );
  } catch {}
}

export interface MidnightRolloverEventDetail {
  previousDateKey: string;
  currentDateKey: string;
  timeZone: string;
  reason: "midnight" | "reopen" | "timezone_change";
}

export function subscribeLocalMidnightRollover(
  getTimeZone: () => string | null | undefined,
  onRollover: (detail: MidnightRolloverEventDetail) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let lastTz = resolveUserTimeZone(getTimeZone());
  let lastDateKey = getLocalDateKey(Date.now(), lastTz);

  const checkAndSchedule = (reason: MidnightRolloverEventDetail["reason"]) => {
    const tz = resolveUserTimeZone(getTimeZone());
    const currentKey = getLocalDateKey(Date.now(), tz);
    if (currentKey !== lastDateKey || tz !== lastTz) {
      const prevKey = lastDateKey;
      lastDateKey = currentKey;
      lastTz = tz;
      if (currentKey !== prevKey || reason === "timezone_change") {
        onRollover({
          previousDateKey: prevKey,
          currentDateKey: currentKey,
          timeZone: tz,
          reason,
        });
      }
    }
    if (timerId !== null) clearTimeout(timerId);
    const msLeft = Math.min(getMsUntilLocalMidnight(Date.now(), tz) + 120, 24 * 3600 * 1000);
    timerId = setTimeout(() => checkAndSchedule("midnight"), msLeft);
  };

  const onVisibility = () => {
    if (typeof document !== "undefined" && document.visibilityState === "visible") {
      checkAndSchedule("reopen");
    }
  };
  const onFocus = () => checkAndSchedule("reopen");
  const onTzChange = () => checkAndSchedule("timezone_change");

  checkAndSchedule("midnight");
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibility);
  }
  window.addEventListener("focus", onFocus);
  window.addEventListener(TIMEZONE_CHANGED_EVENT, onTzChange);

  return () => {
    if (timerId !== null) clearTimeout(timerId);
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", onVisibility);
    }
    window.removeEventListener("focus", onFocus);
    window.removeEventListener(TIMEZONE_CHANGED_EVENT, onTzChange);
  };
}

