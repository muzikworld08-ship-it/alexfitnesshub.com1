/**
 * Program Wait Manager
 * Unlocks each completed daily challenge/program workout automatically at 00:00 midnight
 * in the member's configured or device local timezone.
 *
 * Enforced both locally and authoritatively via the backend (/api/workout/*)
 * so users stay aligned across page refreshes, logouts, and travel timezones.
 */

import { recordWorkoutCompletion } from "./streakManager";
import {
  getLocalDateKey,
  getMsUntilLocalMidnight,
  getNextLocalMidnightMs,
  hasLocalMidnightPassed,
  resolveUserTimeZone
} from "./timezone";

export const IMMORTAL_WAIT_MS = 7 * 60 * 60 * 1000;
export const STANDARD_WAIT_MS = 5 * 60 * 60 * 1000;
export const WAIT_PERIOD_MS = STANDARD_WAIT_MS;
export const PROGRAM_UNLOCKED_EVENT = "afh-program-unlocked";

export function getWaitDurationMs(programId: string): number {
  return programId === "immortal_90" ? IMMORTAL_WAIT_MS : STANDARD_WAIT_MS;
}

export function getWaitDurationHours(programId: string): number {
  return programId === "immortal_90" ? 7 : 5;
}

export interface ProgramWaitState {
  programId: string;
  completedDay: number;
  completedAt: number; // Unix timestamp ms
  nextUnlockAt: number; // Unix timestamp ms (local midnight 00:00 in user timezone)
  completedDateStr: string;
  waitDurationHours: number;
  timeZone?: string;
}

const STORAGE_PREFIX = "fit_program_cooldown_";

export function getServerNowMs(): number {
  try {
    const raw = localStorage.getItem("afh_server_clock_offset_ms");
    if (raw !== null) {
      const offset = Number(raw);
      if (Number.isFinite(offset) && Math.abs(offset) < 1000 * 60 * 60 * 24 * 365 * 10) {
        return Date.now() + offset;
      }
    }
  } catch {}
  return Date.now();
}

export function getProgramWaitState(
  programId: string,
  preferredTimeZone?: string | null
): {
  isWaiting: boolean;
  completedDay: number;
  nextDay: number;
  nextUnlockAt: number;
  remainingMs: number;
  remainingFormatted: string;
  waitDurationHours: number;
  timeZone: string;
} {
  const waitDurationHours = getWaitDurationHours(programId);
  const tz = resolveUserTimeZone(preferredTimeZone);
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${programId}`);
    if (!raw) {
      return {
        isWaiting: false,
        completedDay: 0,
        nextDay: 1,
        nextUnlockAt: 0,
        remainingMs: 0,
        remainingFormatted: "00h 00m 00s",
        waitDurationHours,
        timeZone: tz
      };
    }

    const data: ProgramWaitState = JSON.parse(raw);
    const now = getServerNowMs();
    const completionMarker = data.completedAt || data.completedDateStr;
    const midnightPassed = completionMarker
      ? hasLocalMidnightPassed(completionMarker, now, tz)
      : data.nextUnlockAt <= now;

    if (midnightPassed) {
      return {
        isWaiting: false,
        completedDay: data.completedDay,
        nextDay: data.completedDay + 1,
        nextUnlockAt: 0,
        remainingMs: 0,
        remainingFormatted: "00h 00m 00s",
        waitDurationHours: data.waitDurationHours || waitDurationHours,
        timeZone: tz
      };
    }

    const nextUnlockAt = data.completedAt
      ? getNextLocalMidnightMs(data.completedAt, tz)
      : data.nextUnlockAt;
    const remainingMs = Math.max(0, nextUnlockAt - now);
    const isWaiting = remainingMs > 0;

    return {
      isWaiting,
      completedDay: data.completedDay,
      nextDay: data.completedDay + 1,
      nextUnlockAt,
      remainingMs,
      remainingFormatted: formatRemainingTime(remainingMs),
      waitDurationHours: data.waitDurationHours || waitDurationHours,
      timeZone: tz
    };
  } catch (e) {
    console.warn("Failed to parse program wait state:", e);
    return {
      isWaiting: false,
      completedDay: 0,
      nextDay: 1,
      nextUnlockAt: 0,
      remainingMs: 0,
      remainingFormatted: "00h 00m 00s",
      waitDurationHours,
      timeZone: tz
    };
  }
}

/**
 * Sync cooldown status from backend server.
 * Ensures page refreshes or cross-device logins stay aligned with local midnight unlock.
 */
export async function syncCooldownWithBackend(
  programId: string,
  userEmail?: string,
  preferredTimeZone?: string | null
): Promise<{
  isWaiting: boolean;
  completedDay: number;
  nextDay: number;
  nextUnlockAt: number;
  remainingMs: number;
  remainingFormatted: string;
  waitDurationHours: number;
  timeZone: string;
}> {
  const waitDurationHours = getWaitDurationHours(programId);
  const tz = resolveUserTimeZone(preferredTimeZone);
  try {
    const res = await fetch(
      `/api/workout/cooldown-status?programId=${encodeURIComponent(
        programId
      )}&userEmail=${encodeURIComponent(userEmail || "")}&timeZone=${encodeURIComponent(tz)}`
    );
    if (res.ok) {
      const data = await res.json();
      if (data && typeof data.isWaiting === "boolean") {
        if (typeof data.serverNow === "number" && Number.isFinite(data.serverNow)) {
          try {
            localStorage.setItem("afh_server_clock_offset_ms", String(data.serverNow - Date.now()));
          } catch {}
        }
        const serverNow = getServerNowMs();
        if (data.isWaiting && data.nextUnlockAt) {
          const completedAtMs = data.completedAt || serverNow;
          if (hasLocalMidnightPassed(completedAtMs, serverNow, tz)) {
            localStorage.removeItem(`${STORAGE_PREFIX}${programId}`);
            return getProgramWaitState(programId, tz);
          }

          const midnightUnlockAt = getNextLocalMidnightMs(completedAtMs, tz);
          const remainingMs = Math.max(0, midnightUnlockAt - serverNow);
          const state: ProgramWaitState = {
            programId,
            completedDay: data.completedDay,
            completedAt: completedAtMs,
            nextUnlockAt: midnightUnlockAt,
            completedDateStr: getLocalDateKey(completedAtMs, tz),
            waitDurationHours: data.waitDurationHours || waitDurationHours,
            timeZone: tz
          };
          localStorage.setItem(`${STORAGE_PREFIX}${programId}`, JSON.stringify(state));
          const allRaw = localStorage.getItem("fit_programs_wait_all") || "{}";
          const all = JSON.parse(allRaw);
          all[programId] = state;
          localStorage.setItem("fit_programs_wait_all", JSON.stringify(all));

          return {
            isWaiting: remainingMs > 0,
            completedDay: data.completedDay,
            nextDay: data.nextDay,
            nextUnlockAt: midnightUnlockAt,
            remainingMs,
            remainingFormatted: formatRemainingTime(remainingMs),
            waitDurationHours: data.waitDurationHours || waitDurationHours,
            timeZone: tz
          };
        } else if (!data.isWaiting) {
          // Avoid clearing a brand-new local cooldown while POST /api/workout/complete-day is still in flight
          let keepFreshLocal = false;
          try {
            const existingRaw = localStorage.getItem(`${STORAGE_PREFIX}${programId}`);
            if (existingRaw) {
              const existing: ProgramWaitState = JSON.parse(existingRaw);
              if (
                existing?.completedAt &&
                Date.now() - existing.completedAt < 30_000 &&
                !hasLocalMidnightPassed(existing.completedAt, serverNow, tz)
              ) {
                keepFreshLocal = true;
              }
            }
          } catch {}
          if (!keepFreshLocal) {
            localStorage.removeItem(`${STORAGE_PREFIX}${programId}`);
          }
        }
      }
    }
  } catch (err) {
    console.warn("[Cooldown Sync Warning] Could not sync with server, using local state:", err);
  }

  return getProgramWaitState(programId, tz);
}

/**
 * Record workout completion both locally and to backend.
 * Unlocks next day at local midnight (00:00) in the user's timezone.
 */
export async function recordDailyWorkoutCompletionAsync(options: {
  programId: string;
  completedDay: number;
  caloriesBurned?: number;
  durationMinutes?: number;
  distanceKm?: number;
  userEmail?: string;
  timeZone?: string;
}): Promise<{
  success: boolean;
  syncPending?: boolean;
  error?: string;
  state: ProgramWaitState;
  isDuplicate?: boolean;
  message?: string;
}> {
  const {
    programId,
    completedDay,
    caloriesBurned = 450,
    durationMinutes = 45,
    distanceKm = 0,
    userEmail = "",
    timeZone
  } = options;

  const tz = resolveUserTimeZone(timeZone);
  const waitHours = getWaitDurationHours(programId);
  const now = Date.now();
  const nextUnlockAt = getNextLocalMidnightMs(now, tz);
  const localDateKey = getLocalDateKey(now, tz);

  const localState: ProgramWaitState = {
    programId,
    completedDay,
    completedAt: now,
    nextUnlockAt,
    completedDateStr: localDateKey,
    waitDurationHours: waitHours,
    timeZone: tz
  };

  // Immediate local cache
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${programId}`, JSON.stringify(localState));
    const allRaw = localStorage.getItem("fit_programs_wait_all") || "{}";
    const all = JSON.parse(allRaw);
    all[programId] = localState;
    localStorage.setItem("fit_programs_wait_all", JSON.stringify(all));

    // Authoritative Consistency Streak log entry
    recordWorkoutCompletion({
      programId,
      dayNumber: completedDay,
      completedAt: now,
      completedDateStr: localDateKey,
      source: "program"
    });
  } catch (e) {
    console.warn("Failed to persist local program wait record:", e);
  }

  // Authoritative server dispatch
  try {
    const timezoneOffset = new Date().getTimezoneOffset();
    const res = await fetch("/api/workout/complete-day", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        programId,
        completedDay,
        caloriesBurned,
        durationMinutes,
        distanceKm,
        timezoneOffset,
        timeZone: tz,
        userEmail
      })
    });

    const data = await res.json().catch(() => ({}));
    if (typeof data?.serverNow === "number" && Number.isFinite(data.serverNow)) {
      try {
        localStorage.setItem("afh_server_clock_offset_ms", String(data.serverNow - Date.now()));
      } catch {}
    }
    if (!res.ok) {
      if (res.status === 409 || data.isDuplicate) {
        return {
          success: false,
          state: localState,
          isDuplicate: true,
          message: data.message || `Workout for Day ${completedDay} was already completed.`
        };
      }
      return {
        success: false,
        syncPending: true,
        error: data?.error || `Server returned ${res.status}`,
        state: localState,
        message: `Day ${completedDay} saved locally; cloud sync pending retry.`
      };
    }

    if (data.nextUnlockAt) {
      localState.nextUnlockAt = data.nextUnlockAt;
      localStorage.setItem(`${STORAGE_PREFIX}${programId}`, JSON.stringify(localState));
    }

    return {
      success: true,
      syncPending: false,
      state: localState,
      message: `Congratulations! Day ${completedDay} completed. Day ${completedDay + 1} unlocks at midnight (${tz}).`
    };
  } catch (serverErr: any) {
    console.warn("Backend completion dispatch failed, local midnight unlock maintained:", serverErr);
    return {
      success: false,
      syncPending: true,
      error: serverErr?.message || "Network error during cloud completion sync",
      state: localState,
      message: `Day ${completedDay} saved offline; Day ${completedDay + 1} unlocks at local midnight.`
    };
  }
}

/**
 * Synchronous backward-compatible signature
 */
export function recordDailyWorkoutCompletion(
  programId: string,
  completedDay: number,
  preferredTimeZone?: string | null
): ProgramWaitState {
  const tz = resolveUserTimeZone(preferredTimeZone);
  const waitHours = getWaitDurationHours(programId);
  const now = Date.now();
  const nextUnlockAt = getNextLocalMidnightMs(now, tz);
  const completedDateStr = getLocalDateKey(now, tz);

  const state: ProgramWaitState = {
    programId,
    completedDay,
    completedAt: now,
    nextUnlockAt,
    completedDateStr,
    waitDurationHours: waitHours,
    timeZone: tz
  };

  try {
    localStorage.setItem(`${STORAGE_PREFIX}${programId}`, JSON.stringify(state));
    const allRaw = localStorage.getItem("fit_programs_wait_all") || "{}";
    const all = JSON.parse(allRaw);
    all[programId] = state;
    localStorage.setItem("fit_programs_wait_all", JSON.stringify(all));

    recordWorkoutCompletion({
      programId,
      dayNumber: completedDay,
      completedAt: now,
      completedDateStr,
      source: "program"
    });
  } catch (e) {
    console.warn("Failed to persist program wait record:", e);
  }

  // Fire background backend sync
  recordDailyWorkoutCompletionAsync({ programId, completedDay, timeZone: tz }).catch(() => {});

  return state;
}

export function clearProgramWaitState(programId: string): void {
  try {
    localStorage.removeItem(`${STORAGE_PREFIX}${programId}`);
    const allRaw = localStorage.getItem("fit_programs_wait_all") || "{}";
    const all = JSON.parse(allRaw);
    delete all[programId];
    localStorage.setItem("fit_programs_wait_all", JSON.stringify(all));
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(PROGRAM_UNLOCKED_EVENT, { detail: { programId } })
      );
    }
  } catch (e) {
    console.warn("Failed to clear program wait state:", e);
  }
}

export function getTimeRemainingToMidnight(timeZone?: string | null): string {
  return formatRemainingTime(getMsUntilLocalMidnight(Date.now(), timeZone));
}

export function formatRemainingTime(ms: number): string {
  if (ms <= 0) return "00h 00m 00s";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;
}
