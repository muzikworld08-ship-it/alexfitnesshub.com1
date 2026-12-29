import type { WorkoutReminderSchedule } from "../types";

export const STORAGE_KEY_REMINDER_SCHEDULE = "alexfit_workout_reminder_schedule";
export const REMINDER_SCHEDULE_EVENT = "alexfit:workout_reminder_schedule_updated";

export const DEFAULT_REMINDER_SCHEDULE: WorkoutReminderSchedule = {
  enabled: false,
  scheduledTime: "08:00",
  leadTimeMinutes: 0,
  activeDays: [1, 2, 3, 4, 5, 6],
  soundEnabled: true,
  programPreference: "all",
  customLabel: "Daily Training Session",
};

export function getSavedReminderSchedule(): WorkoutReminderSchedule {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_REMINDER_SCHEDULE);
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        ...DEFAULT_REMINDER_SCHEDULE,
        ...parsed,
      };
    }
  } catch (e) {
    console.error("[Push Notification] Failed to load schedule from storage:", e);
  }
  return { ...DEFAULT_REMINDER_SCHEDULE };
}

export function formatTime12Hour(time24: string): string {
  if (!time24 || !time24.includes(":")) return time24 || "08:00 AM";
  const [hStr, mStr] = time24.split(":");
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  const ampm = h >= 12 ? "PM" : "AM";
  const displayH = h % 12 === 0 ? 12 : h % 12;
  const displayM = String(m).padStart(2, "0");
  return `${displayH}:${displayM} ${ampm}`;
}
