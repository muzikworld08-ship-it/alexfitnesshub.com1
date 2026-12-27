import type { Request } from "express";
import {
  addDaysToLocalDateKey,
  getLocalDateKey,
  getLocalDayNames,
  getLocalDayOfWeek,
  getLocalTimeParts,
  getNextMealSlotForHour,
  getNowTimeContext,
  getTimeOfDayPeriod,
  isValidTimeZone,
  resolveUserTimeZone,
  toUtcIso,
  type ClientTimeContextPayload,
  type MealSlotType,
  type TimeOfDayPeriod,
} from "../utils/timezone";

export interface ServerResolvedTimeContext extends ClientTimeContextPayload {
  source: "client_device" | "header_timezone" | "server_utc";
}

export type AiTimeContext = ServerResolvedTimeContext;

/**
 * Resolves the user's current local date, day of week, time of day, and timezone from
 * request body (`clientTimeContext` / `timeZone`), request headers, or fallback UTC.
 * Server never fabricates or guesses the user's local clock — when a valid IANA timeZone is
 * provided (or device local date/time fields are validated), exact current wall-clock values
 * are computed from `Date.now()` in that timezone.
 */
export function resolveServerTimeContext(
  req: Request,
  override?: {
    timeZone?: string | null;
    clientTimeContext?: Partial<ClientTimeContextPayload> | null;
  }
): ServerResolvedTimeContext {
  const body = (req.body || {}) as Record<string, any>;
  const rawCtx = (override?.clientTimeContext ?? body.clientTimeContext ?? null) as
    | Partial<ClientTimeContextPayload>
    | null;

  const candidateTz =
    override?.timeZone ||
    rawCtx?.timeZone ||
    body.timeZone ||
    body.timezone ||
    (req.query?.timeZone as string | undefined) ||
    (req.headers["x-user-timezone"] as string | undefined) ||
    null;

  const hasValidTz = Boolean(candidateTz && isValidTimeZone(candidateTz));
  const tz = hasValidTz ? String(candidateTz).trim() : "UTC";
  const nowMs = Date.now();
  const base = getNowTimeContext(tz, nowMs);

  // If client explicitly sent valid timezone or device localDate/localTime without IANA tz, honor safely
  if (hasValidTz) {
    return {
      ...base,
      source: "client_device",
    };
  }

  // Fallback when timezone header/body absent but client supplied validated localDate + hour/minute
  if (rawCtx && typeof rawCtx.localDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawCtx.localDate)) {
    const hour = typeof rawCtx.hour === "number" && rawCtx.hour >= 0 && rawCtx.hour <= 23 ? Math.floor(rawCtx.hour) : base.hour;
    const minute = typeof rawCtx.minute === "number" && rawCtx.minute >= 0 && rawCtx.minute <= 59 ? Math.floor(rawCtx.minute) : base.minute;
    const time24 = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    const period12 = hour >= 12 ? "PM" : "AM";
    const h12 = hour % 12 === 0 ? 12 : hour % 12;
    const time12 = `${String(h12).padStart(2, "0")}:${String(minute).padStart(2, "0")} ${period12}`;
    const { dayOfWeek, dayName, shortDayName } = getLocalDayNames(`${rawCtx.localDate}T12:00:00Z`, "UTC");
    return {
      ...base,
      localDate: rawCtx.localDate,
      dateKey: rawCtx.localDate,
      dayOfWeek,
      dayName,
      shortDayName,
      hour,
      minute,
      time24,
      time12,
      localTime: time12,
      timeOfDayPeriod: getTimeOfDayPeriod(hour) as TimeOfDayPeriod,
      suggestedMealSlot: getNextMealSlotForHour(hour) as MealSlotType,
      source: "client_device",
    };
  }

  const headerTz = req.headers["x-user-timezone"];
  if (typeof headerTz === "string" && isValidTimeZone(headerTz)) {
    return {
      ...getNowTimeContext(headerTz.trim(), nowMs),
      source: "header_timezone",
    };
  }

  return {
    ...base,
    source: "server_utc",
  };
}

/**
 * Formats an authoritative system prompt block injected into EVERY AI request.
 */
export function buildAiTimeSystemInstruction(
  ctx: ServerResolvedTimeContext,
  extraContextLines: string[] = []
): string {
  const lines = [
    "[CURRENT USER LOCAL DATE & TIME — AUTHORITATIVE]",
    `- Local Date: ${ctx.localDate} (${ctx.dayName})`,
    `- Local Time: ${ctx.localTime} (${ctx.time24}, Time of Day: ${ctx.timeOfDayPeriod})`,
    `- Time Zone: ${ctx.timeZone} (${ctx.utcOffsetLabel})`,
    `- Suggested Next Meal Slot for Current Time: ${ctx.suggestedMealSlot}`,
    "- Rule: NEVER guess, invent, or override the user's current date, weekday, time, or time zone. Base all schedule, workout timing, meal slot, and 'today' references strictly on the authoritative local date/time above.",
  ];
  for (const line of extraContextLines) {
    if (line && line.trim()) lines.push(line.trim());
  }
  return lines.join("\n");
}

export {
  addDaysToLocalDateKey,
  getLocalDateKey,
  getLocalDayNames,
  getLocalDayOfWeek,
  getLocalTimeParts,
  getNextMealSlotForHour,
  getNowTimeContext,
  getTimeOfDayPeriod,
  isValidTimeZone,
  resolveUserTimeZone,
  toUtcIso,
};
