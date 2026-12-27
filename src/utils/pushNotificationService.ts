import { WorkoutReminderSchedule } from "../types";
export type { WorkoutReminderSchedule };
import { doc, updateDoc } from "firebase/firestore";
import { LocalNotifications, type Weekday } from "@capacitor/local-notifications";
import { db, getVerifiedFirebaseUid } from "../lib/firebase";
import { isCapacitorNative, getNativePlatform } from "../platform/apiClient";
import {
  addDaysToLocalDateKey,
  formatLocalDate,
  getLocalDateKey,
  getLocalDayOfWeek,
  getLocalTimeParts,
  getNextMealSlotForHour,
  getUtcOffsetMinutes,
  resolveUserTimeZone,
  type MealSlotType
} from "./timezone";
import {
  ANNOUNCEMENT_ANDROID_CHANNEL,
  APP_NOTIFICATION_BADGE,
  APP_NOTIFICATION_ICON,
  BRANDED_NOTIFICATION_CATEGORIES,
  CategoryReminderSchedule,
  NotificationCategoryKey,
  resolveBrandedCategory
} from "../constants/notificationBranding";
import {
  detectNotificationEnvironment,
  markCategoryReminderDispatched,
  wasCategoryReminderDispatched
} from "./notificationEnvironment";

export const STORAGE_KEY_REMINDER_SCHEDULE = "alexfit_workout_reminder_schedule";
export const STORAGE_KEY_MEAL_REMINDER_SCHEDULE = "alexfit_meal_reminder_schedule";
export const REMINDER_SCHEDULE_EVENT = "alexfit:workout_reminder_schedule_updated";
export const NOTIFICATION_CLICK_NAV_EVENT = "alexfit:notification_navigate";

const NATIVE_REMINDER_CHANNEL_ID = BRANDED_NOTIFICATION_CATEGORIES.workout.channelId;
const NATIVE_REMINDER_ID_BASE = BRANDED_NOTIFICATION_CATEGORIES.workout.nativeChannelNumericBase; // 4100..4106 represent Sun..Sat
const NATIVE_MEAL_CHANNEL_ID = BRANDED_NOTIFICATION_CATEGORIES.nutrition.channelId;
const NATIVE_MEAL_ID_BASE = BRANDED_NOTIFICATION_CATEGORIES.nutrition.nativeChannelNumericBase; // 4300..4306

export interface MealReminderSchedule {
  enabled: boolean;
  scheduledTime: string; // HH:mm 24h
  activeDays: number[]; // 0=Sun..6=Sat
  soundEnabled: boolean;
}

export const DEFAULT_MEAL_REMINDER_SCHEDULE: MealReminderSchedule = {
  enabled: false,
  scheduledTime: "12:30",
  activeDays: [0, 1, 2, 3, 4, 5, 6],
  soundEnabled: true
};

export interface TodayReminderContext {
  timeZone?: string | null;
  workoutDoneToday?: boolean;
  isRestDayToday?: boolean;
  todayWorkoutTitle?: string;
  loggedMealSlotsToday?: string[];
  suggestedMealSlot?: MealSlotType;
  nextMealDishName?: string;
  remainingCalories?: number;
}

export const DEFAULT_REMINDER_SCHEDULE: WorkoutReminderSchedule = {
  enabled: false,
  scheduledTime: "08:00",
  leadTimeMinutes: 0,
  activeDays: [1, 2, 3, 4, 5, 6], // Monday to Saturday
  soundEnabled: true,
  programPreference: "all",
  customLabel: "Daily Training Session"
};

export type PushPermissionStatus = "default" | "granted" | "denied" | "unsupported";

let cachedNativePermission: PushPermissionStatus = "default";
let nativeChannelsProvisioned = false;

function mapCapacitorPermission(display?: string): PushPermissionStatus {
  if (display === "granted") return "granted";
  if (display === "denied") return "denied";
  return "default";
}

/**
 * Refreshes cached native permission state asynchronously and notifies listeners if changed.
 */
export async function syncNativeNotificationPermission(): Promise<PushPermissionStatus> {
  if (!isCapacitorNative()) {
    return getNotificationPermission();
  }
  try {
    const status = await LocalNotifications.checkPermissions();
    const mapped = mapCapacitorPermission(status.display);
    if (mapped !== cachedNativePermission) {
      cachedNativePermission = mapped;
      window.dispatchEvent(new CustomEvent(REMINDER_SCHEDULE_EVENT));
    }
    return mapped;
  } catch {
    return cachedNativePermission;
  }
}

/**
 * Ensures all 7 branded ALEXFITNESSHUB Android notification channels + announcements exist.
 */
export async function ensureNativeNotificationChannel(): Promise<void> {
  if (!isCapacitorNative() || getNativePlatform() !== "android") return;
  if (nativeChannelsProvisioned) return;
  try {
    const categories = Object.values(BRANDED_NOTIFICATION_CATEGORIES);
    for (const cat of categories) {
      await LocalNotifications.createChannel({
        id: cat.channelId,
        name: cat.channelName,
        description: cat.channelDescription,
        importance: 4,
        visibility: 1,
        vibration: true
      }).catch(() => {});
    }
    await LocalNotifications.createChannel({
      id: ANNOUNCEMENT_ANDROID_CHANNEL.id,
      name: ANNOUNCEMENT_ANDROID_CHANNEL.name,
      description: ANNOUNCEMENT_ANDROID_CHANNEL.description,
      importance: 4,
      visibility: 1,
      vibration: true
    }).catch(() => {});
    nativeChannelsProvisioned = true;
  } catch {
    // Non-blocking on Android < 8 or already created
  }
}

/**
 * Check if browser or native runtime supports notifications
 */
export function isPushNotificationSupported(): boolean {
  if (isCapacitorNative()) return true;
  const env = detectNotificationEnvironment();
  if (env.environment === "ios_safari_tab" || env.environment === "ios_webview_unsupported" || env.environment === "android_webview") {
    return false;
  }
  return typeof window !== "undefined" && typeof Notification !== "undefined" && "Notification" in window;
}

/**
 * Get current notification permission status (synchronous; backed by live cache on native)
 */
export function getNotificationPermission(): PushPermissionStatus {
  if (isCapacitorNative()) {
    void syncNativeNotificationPermission();
    return cachedNativePermission;
  }
  if (!isPushNotificationSupported()) return "unsupported";
  try {
    return Notification.permission as PushPermissionStatus;
  } catch {
    return "unsupported";
  }
}

/**
 * Request notification permission from the user (Native OS or Web)
 */
export async function requestNotificationPermission(): Promise<PushPermissionStatus> {
  if (isCapacitorNative()) {
    try {
      await ensureNativeNotificationChannel();
      const result = await LocalNotifications.requestPermissions();
      cachedNativePermission = mapCapacitorPermission(result.display);
      window.dispatchEvent(new CustomEvent(REMINDER_SCHEDULE_EVENT));
      return cachedNativePermission;
    } catch (err) {
      console.error("[Native Notification] Error requesting permission:", err);
      return await syncNativeNotificationPermission();
    }
  }

  if (!isPushNotificationSupported()) return "unsupported";

  try {
    const result = await Notification.requestPermission();
    return result as PushPermissionStatus;
  } catch (err) {
    console.error("[Push Notification] Error requesting permission:", err);
    try {
      return Notification.permission as PushPermissionStatus;
    } catch {
      return "unsupported";
    }
  }
}

/**
 * Get saved workout reminder schedule
 */
export function getSavedReminderSchedule(): WorkoutReminderSchedule {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_REMINDER_SCHEDULE);
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        ...DEFAULT_REMINDER_SCHEDULE,
        ...parsed
      };
    }
  } catch (e) {
    console.error("[Push Notification] Failed to load schedule from storage:", e);
  }
  return { ...DEFAULT_REMINDER_SCHEDULE };
}

export function getSavedMealReminderSchedule(): MealReminderSchedule {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_MEAL_REMINDER_SCHEDULE);
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        ...DEFAULT_MEAL_REMINDER_SCHEDULE,
        ...parsed
      };
    }
  } catch {}
  return { ...DEFAULT_MEAL_REMINDER_SCHEDULE };
}

export async function scheduleNativeMealReminders(
  schedule: MealReminderSchedule
): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    const idsToCancel = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
      id: NATIVE_MEAL_ID_BASE + day
    }));
    await LocalNotifications.cancel({ notifications: idsToCancel }).catch(() => {});

    if (!schedule.enabled || !schedule.activeDays || schedule.activeDays.length === 0) {
      return;
    }

    const perm = await syncNativeNotificationPermission();
    if (perm !== "granted") return;
    await ensureNativeNotificationChannel();

    const trigger = calculateTriggerTime(schedule.scheduledTime, 0);
    const mealSlot = getNextMealSlotForHour(trigger.hour);
    const notifications = schedule.activeDays
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      .map((jsDay) => ({
        id: NATIVE_MEAL_ID_BASE + jsDay,
        title: `${mealSlot.toUpperCase()} REMINDER`,
        body: `Time for your ${mealSlot.toLowerCase()}. Open ALEXFITNESSHUB Nutrition to check today's macro target.`,
        channelId: NATIVE_MEAL_CHANNEL_ID,
        isExactNotification: false,
        schedule: {
          on: {
            weekday: (jsDay + 1) as Weekday,
            hour: trigger.hour,
            minute: trigger.minute
          },
          repeats: true,
          allowWhileIdle: true
        },
        extra: {
          url: "/?view=nutrition",
          category: "nutrition",
          action: "scheduled_meal_reminder",
          scheduledTime: schedule.scheduledTime
        }
      }));

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }
  } catch (err) {
    console.warn("[Native Notification] Failed to schedule repeating meal reminders:", err);
  }
}

export function saveMealReminderSchedule(schedule: MealReminderSchedule): void {
  try {
    localStorage.setItem(STORAGE_KEY_MEAL_REMINDER_SCHEDULE, JSON.stringify(schedule));
    window.dispatchEvent(new CustomEvent(REMINDER_SCHEDULE_EVENT, { detail: { mealSchedule: schedule } }));
    if (isCapacitorNative()) {
      void scheduleNativeMealReminders(schedule);
    }
  } catch (err) {
    console.error("[Push Notification] Failed to save meal schedule:", err);
  }
}

/**
 * Schedules or clears OS-level repeating daily local notifications on Capacitor iOS & Android.
 */
export async function scheduleNativeDailyReminders(
  schedule: WorkoutReminderSchedule
): Promise<void> {
  if (!isCapacitorNative()) return;

  try {
    // Clear existing scheduled workout reminder slots (4100..4106)
    const idsToCancel = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
      id: NATIVE_REMINDER_ID_BASE + day
    }));
    await LocalNotifications.cancel({ notifications: idsToCancel }).catch(() => {});

    if (!schedule.enabled || !schedule.activeDays || schedule.activeDays.length === 0) {
      return;
    }

    const perm = await syncNativeNotificationPermission();
    if (perm !== "granted") return;

    await ensureNativeNotificationChannel();

    const trigger = calculateTriggerTime(schedule.scheduledTime, schedule.leadTimeMinutes);
    const workoutTimeDisplay = formatTime12Hour(schedule.scheduledTime);
    const title =
      schedule.leadTimeMinutes > 0
        ? `WORKOUT REMINDER (${schedule.leadTimeMinutes}m)`
        : BRANDED_NOTIFICATION_CATEGORIES.workout.title;
    const body =
      schedule.leadTimeMinutes > 0
        ? `Your ${schedule.customLabel || "scheduled workout"} starts at ${workoutTimeDisplay}. Open ALEXFITNESSHUB.`
        : BRANDED_NOTIFICATION_CATEGORIES.workout.body;

    const notifications = schedule.activeDays
      .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      .map((jsDay) => ({
        id: NATIVE_REMINDER_ID_BASE + jsDay,
        title,
        body,
        channelId: NATIVE_REMINDER_CHANNEL_ID,
        isExactNotification: false,
        schedule: {
          on: {
            weekday: (jsDay + 1) as Weekday,
            hour: trigger.hour,
            minute: trigger.minute
          },
          repeats: true,
          allowWhileIdle: true
        },
        extra: {
          url: "/?view=challenges",
          category: "workout",
          action: "scheduled_workout_reminder",
          scheduledTime: schedule.scheduledTime
        }
      }));

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }
  } catch (err) {
    console.warn("[Native Notification] Failed to schedule repeating reminders:", err);
  }
}

/**
 * Synchronizes all 7 notification categories with Capacitor OS-level LocalNotifications
 * (Android channels & iOS UNUserNotificationCenter) while preserving deterministic IDs
 * so duplicate notifications are never queued.
 */
export async function syncNativeCategoryReminders(
  pushEnabled: boolean,
  categorySchedules: Partial<Record<NotificationCategoryKey, CategoryReminderSchedule>>,
  hasPaidAccessFlag: boolean
): Promise<void> {
  if (!isCapacitorNative()) return;

  try {
    const allCategories = Object.values(BRANDED_NOTIFICATION_CATEGORIES);
    // Cancel all slots across 4100..4706 except workout if handled by WorkoutReminderModal
    const idsToCancel: Array<{ id: number }> = [];
    for (const cat of allCategories) {
      for (let day = 0; day <= 6; day++) {
        idsToCancel.push({ id: cat.nativeChannelNumericBase + day });
      }
    }
    await LocalNotifications.cancel({ notifications: idsToCancel }).catch(() => {});

    if (!pushEnabled) return;
    const perm = await syncNativeNotificationPermission();
    if (perm !== "granted") return;

    await ensureNativeNotificationChannel();

    const batch: any[] = [];
    for (const meta of allCategories) {
      const cfg = categorySchedules[meta.key];
      if (!cfg || !cfg.enabled) continue;
      const days =
        Array.isArray(cfg.days) && cfg.days.length > 0
          ? cfg.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
          : [0, 1, 2, 3, 4, 5, 6];
      const [hStr, mStr] = (cfg.time || meta.defaultTime).split(":");
      const hour = Math.max(0, Math.min(23, parseInt(hStr || "8", 10) || 8));
      const minute = Math.max(0, Math.min(59, parseInt(mStr || "0", 10) || 0));
      const targetUrl = hasPaidAccessFlag ? meta.url : meta.freeFallbackUrl;

      for (const jsDay of days) {
        batch.push({
          id: meta.nativeChannelNumericBase + jsDay,
          title: meta.title,
          body: meta.body,
          channelId: meta.channelId,
          isExactNotification: false,
          schedule: {
            on: {
              weekday: (jsDay + 1) as Weekday,
              hour,
              minute
            },
            repeats: true,
            allowWhileIdle: true
          },
          extra: {
            url: targetUrl,
            category: meta.key,
            action: `scheduled_${meta.key}_reminder`
          }
        });
      }
    }

    if (batch.length > 0) {
      await LocalNotifications.schedule({ notifications: batch });
    }
  } catch (err) {
    console.warn("[Native Notification] Failed to sync multi-category reminders:", err);
  }
}

/**
 * Save workout reminder schedule and sync with Firestore + native OS scheduler if applicable
 */
export async function saveReminderSchedule(
  schedule: WorkoutReminderSchedule,
  userUid?: string
): Promise<void> {
  try {
    localStorage.setItem(STORAGE_KEY_REMINDER_SCHEDULE, JSON.stringify(schedule));
    window.dispatchEvent(
      new CustomEvent(REMINDER_SCHEDULE_EVENT, { detail: schedule })
    );

    if (isCapacitorNative()) {
      void scheduleNativeDailyReminders(schedule);
    }

    // Sync to Firestore user profile document if authenticated
    const authUid = getVerifiedFirebaseUid(userUid);
    if (authUid && db) {
      try {
        const userRef = doc(db, "users", authUid);
        await updateDoc(userRef, {
          workoutReminderSchedule: schedule
        });
      } catch (cloudErr) {
        // Non-blocking: local storage is already updated
        console.warn("[Push Notification] Firestore schedule sync notice:", cloudErr);
      }
    }
  } catch (err) {
    console.error("[Push Notification] Failed to save schedule:", err);
  }
}

/**
 * Synthesizes an athletic, clean dual-tone notification chime using Web Audio API
 */
export function playWorkoutReminderChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    if (ctx.state === "suspended" && typeof ctx.resume === "function") {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    // Tone 1: 587.33 Hz (D5)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(587.33, now);
    gain1.gain.setValueAtTime(0.001, now);
    gain1.gain.exponentialRampToValueAtTime(0.25, now + 0.04);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.28);

    // Tone 2: 880.00 Hz (A5 - higher energetic finish)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(880.0, now + 0.12);
    gain2.gain.setValueAtTime(0.001, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.3, now + 0.16);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.55);
  } catch (err) {
    // Audio autoplay or context failure is non-fatal
    console.warn("[Push Notification] Audio chime playback error:", err);
  }
}

export interface DispatchNotificationOptions {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  tag?: string;
  data?: {
    url?: string;
    programId?: string;
    action?: string;
    [key: string]: any;
  };
  playSound?: boolean;
}

/**
 * Dispatches an immediate notification (Capacitor LocalNotifications on native, ServiceWorker/Notification on Web)
 */
export async function dispatchBrowserWorkoutNotification(
  options: DispatchNotificationOptions
): Promise<boolean> {
  if (!isPushNotificationSupported()) return false;

  const title = options.title;
  const body = options.body;
  const icon = options.icon || APP_NOTIFICATION_ICON;
  const badge = options.badge || APP_NOTIFICATION_BADGE;
  const tag = options.tag || "alexfit-scheduled-workout";
  const data = options.data || { url: "/?view=challenges" };
  const categoryMeta = resolveBrandedCategory(data?.category || "workout");

  if (isCapacitorNative()) {
    const perm = await syncNativeNotificationPermission();
    if (perm !== "granted") return false;
    try {
      await ensureNativeNotificationChannel();
      if (options.playSound !== false) {
        playWorkoutReminderChime();
      }
      const nativeId = Math.max(10000, Math.floor(Date.now() % 2147480000));
      await LocalNotifications.schedule({
        notifications: [
          {
            id: nativeId,
            title,
            body,
            channelId: categoryMeta.channelId || NATIVE_REMINDER_CHANNEL_ID,
            foreground: true,
            isExactNotification: false,
            schedule: { at: new Date(Date.now() + 200) },
            extra: data
          }
        ]
      });
      return true;
    } catch (nativeErr) {
      console.error("[Native Notification] Immediate dispatch failed:", nativeErr);
      return false;
    }
  }

  if (Notification.permission !== "granted") return false;

  if (options.playSound !== false) {
    playWorkoutReminderChime();
  }

  // 1. Attempt Service Worker Notification first (handles rich actions & background clicks, guarded for iOS Safari)
  if ("serviceWorker" in navigator) {
    try {
      const registration = await navigator.serviceWorker.ready;
      if (registration && "showNotification" in registration) {
        const notifOptions: any = {
          body,
          icon,
          badge,
          tag,
          data,
          requireInteraction: false
        };
        if (typeof Notification !== "undefined" && Notification.prototype && "actions" in Notification.prototype) {
          notifOptions.actions = [
            { action: "start", title: categoryMeta.actionTitle },
            { action: "dismiss", title: "Dismiss" }
          ];
        }
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          notifOptions.vibrate = [200, 100, 200];
        }
        try {
          await registration.showNotification(title, notifOptions);
        } catch {
          await registration.showNotification(title, { body, icon, badge, tag, data });
        }
        return true;
      }
    } catch (swErr) {
      console.warn("[Push Notification] SW showNotification failed, using fallback:", swErr);
    }
  }

  // 2. Direct Window Notification fallback
  try {
    const notification = new Notification(title, {
      body,
      icon,
      badge,
      tag,
      data
    });

    notification.onclick = (event) => {
      event.preventDefault();
      window.focus();
      notification.close();
      window.dispatchEvent(
        new CustomEvent(NOTIFICATION_CLICK_NAV_EVENT, { detail: data })
      );
    };

    return true;
  } catch (err) {
    console.error("[Push Notification] Native Notification dispatch failed:", err);
    return false;
  }
}

/**
 * Format 24-hour time "08:30" to readable "8:30 AM"
 */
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

/**
 * Computes trigger hour and minute taking lead time into account
 */
export function calculateTriggerTime(
  scheduledTime: string,
  leadMinutes: number
): { hour: number; minute: number } {
  const [hStr, mStr] = (scheduledTime || "08:00").split(":");
  let totalMinutes = parseInt(hStr, 10) * 60 + parseInt(mStr, 10) - (leadMinutes || 0);

  if (totalMinutes < 0) {
    totalMinutes += 24 * 60;
  }

  return {
    hour: Math.floor(totalMinutes / 60) % 24,
    minute: totalMinutes % 60
  };
}

/**
 * Resolves exact UTC epoch ms corresponding to a wall-clock YYYY-MM-DD HH:mm
 * in a specific IANA timezone, handling DST offsets cleanly.
 */
export function getTimestampForLocalWallClock(
  dateKey: string,
  hour: number,
  minute: number,
  timeZone?: string | null
): number {
  const tz = resolveUserTimeZone(timeZone);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || "").trim());
  if (!m) return Date.now();
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const targetUtcAsWall = Date.UTC(y, mo - 1, d, hour, minute, 0, 0);
  const firstOffsetMin = getUtcOffsetMinutes(targetUtcAsWall, tz);
  let candidateMs = targetUtcAsWall - firstOffsetMin * 60000;
  // Refine once across DST transitions where the offset at candidateMs differs from noon/nominal
  const secondOffsetMin = getUtcOffsetMinutes(candidateMs, tz);
  if (secondOffsetMin !== firstOffsetMin) {
    candidateMs = targetUtcAsWall - secondOffsetMin * 60000;
  }
  return candidateMs;
}

/**
 * Calculate the next upcoming scheduled reminder occurrence description
 * in the user's configured or device timezone, resilient across DST changes.
 */
export function getNextScheduledReminderInfo(
  schedule: WorkoutReminderSchedule,
  timeZone?: string | null,
  nowMs: number = Date.now()
): {
  isScheduled: boolean;
  nextDate: Date | null;
  displaySummary: string;
  timeRemaining: string;
  timeZone: string;
} {
  const tz = resolveUserTimeZone(timeZone);
  if (!schedule.enabled || !schedule.activeDays || schedule.activeDays.length === 0) {
    return {
      isScheduled: false,
      nextDate: null,
      displaySummary: "Reminders are currently paused",
      timeRemaining: "",
      timeZone: tz
    };
  }

  const nowParts = getLocalTimeParts(nowMs, tz);
  const todayKey = nowParts.dateKey;
  const triggerTime = calculateTriggerTime(schedule.scheduledTime, schedule.leadTimeMinutes);

  // Look ahead up to 7 local calendar days
  for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
    const candidateKey = addDaysToLocalDateKey(todayKey, dayOffset);
    const dayOfWeek = getLocalDayOfWeek(`${candidateKey}T12:00:00Z`, "UTC");
    if (!schedule.activeDays.includes(dayOfWeek)) {
      continue;
    }

    const candidateMs = getTimestampForLocalWallClock(
      candidateKey,
      triggerTime.hour,
      triggerTime.minute,
      tz
    );

    if (candidateMs <= nowMs) {
      continue;
    }

    const diffMs = candidateMs - nowMs;
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));

    const timeRemainingStr =
      diffHours > 0
        ? `in ${diffHours}h ${diffMins}m`
        : `in ${diffMins}m`;

    const dayName =
      dayOffset === 0
        ? "Today"
        : dayOffset === 1
        ? "Tomorrow"
        : formatLocalDate(`${candidateKey}T12:00:00Z`, "UTC", { weekday: "long" });

    const leadNote =
      schedule.leadTimeMinutes > 0
        ? ` (${schedule.leadTimeMinutes}m before your ${formatTime12Hour(schedule.scheduledTime)} workout)`
        : "";

    return {
      isScheduled: true,
      nextDate: new Date(candidateMs),
      displaySummary: `${dayName} at ${formatTime12Hour(
        `${String(triggerTime.hour).padStart(2, "0")}:${String(triggerTime.minute).padStart(2, "0")}`
      )}${leadNote}`,
      timeRemaining: timeRemainingStr,
      timeZone: tz
    };
  }

  return {
    isScheduled: false,
    nextDate: null,
    displaySummary: "No upcoming scheduled days found",
    timeRemaining: "",
    timeZone: tz
  };
}

/**
 * Cancels today's pending reminder slot for a completed activity (native & web guard)
 * so completed workouts or logged meals are skipped without disturbing future days.
 */
export async function cancelCompletedCategoryReminderForToday(
  category: "workout" | "nutrition",
  timeZone?: string | null
): Promise<void> {
  const tz = resolveUserTimeZone(timeZone);
  const todayStr = getLocalDateKey(Date.now(), tz);
  markCategoryReminderDispatched(category, todayStr);
  if (isCapacitorNative()) {
    try {
      const dow = getLocalDayOfWeek(Date.now(), tz);
      const base = category === "workout" ? NATIVE_REMINDER_ID_BASE : NATIVE_MEAL_ID_BASE;
      await LocalNotifications.cancel({ notifications: [{ id: base + dow }] }).catch(() => {});
    } catch {}
  }
}

/**
 * Re-anchors repeating reminders when the user's timezone or DST rules change,
 * preserving the same local wall-clock time.
 */
export async function resyncRemindersForTimeZoneChange(timeZone?: string | null): Promise<void> {
  const tz = resolveUserTimeZone(timeZone);
  const workoutSched = getSavedReminderSchedule();
  const mealSched = getSavedMealReminderSchedule();
  try {
    const todayKey = getLocalDateKey(Date.now(), tz);
    const prevKey = localStorage.getItem("alexfit_last_reminder_fired_key") || "";
    if (prevKey && !prevKey.startsWith(todayKey)) {
      localStorage.removeItem("alexfit_last_reminder_fired_key");
    }
  } catch {}
  if (isCapacitorNative()) {
    await scheduleNativeDailyReminders(workoutSched);
    await scheduleNativeMealReminders(mealSched);
  }
}

/**
 * Check if a workout reminder should fire right now based on current local clock,
 * today's actual plan, and completion status (skips if today's workout is already done).
 */
export async function checkAndTriggerScheduledReminder(
  schedule: WorkoutReminderSchedule,
  userName?: string,
  todayContext?: TodayReminderContext
): Promise<boolean> {
  if (!schedule.enabled) return false;
  const tz = resolveUserTimeZone(todayContext?.timeZone);
  const nowMs = Date.now();
  const nowParts = getLocalTimeParts(nowMs, tz);
  const todayStr = nowParts.dateKey;

  // Skip & cancel today's reminder if workout is already completed today
  if (todayContext?.workoutDoneToday) {
    await cancelCompletedCategoryReminderForToday("workout", tz);
    return false;
  }

  // On Capacitor Native, OS LocalNotifications handles scheduled repeating reminders directly; skip foreground poller to avoid duplicates.
  if (isCapacitorNative()) return false;
  if (!isPushNotificationSupported()) return false;
  if (getNotificationPermission() !== "granted") return false;

  const currentDayOfWeek = getLocalDayOfWeek(nowMs, tz);

  // 1. Is today an active workout day?
  if (!schedule.activeDays.includes(currentDayOfWeek)) {
    return false;
  }

  // 2. Compute trigger time
  const trigger = calculateTriggerTime(schedule.scheduledTime, schedule.leadTimeMinutes);
  const currentHour = nowParts.hour;
  const currentMinute = nowParts.minute;

  if (currentHour !== trigger.hour || currentMinute !== trigger.minute) {
    return false;
  }

  // 3. Prevent duplicate triggers on the exact same date and trigger time (also suppresses duplicate if FCM already arrived)
  if (wasCategoryReminderDispatched("workout", todayStr)) {
    return false;
  }
  const triggerKey = `${todayStr}_${currentHour}:${currentMinute}`;
  const lastFiredKey = localStorage.getItem("alexfit_last_reminder_fired_key");

  if (lastFiredKey === triggerKey) {
    return false;
  }

  // Prepare branded notification copy matched to today's actual plan
  const athleteName = userName ? userName.split(" ")[0] : "Athlete";
  const workoutTimeDisplay = formatTime12Hour(schedule.scheduledTime);
  const isEarlyLead = schedule.leadTimeMinutes > 0;
  const planTitle = todayContext?.todayWorkoutTitle?.trim();

  let title = BRANDED_NOTIFICATION_CATEGORIES.workout.title;
  let body = BRANDED_NOTIFICATION_CATEGORIES.workout.body;

  if (todayContext?.isRestDayToday) {
    title = "REST & RECOVERY DAY";
    body = `${athleteName}, today is a scheduled rest day. Focus on light mobility, hydration, and recovery in ALEXFITNESSHUB.`;
  } else if (isEarlyLead) {
    title = `WORKOUT REMINDER (${schedule.leadTimeMinutes}m)`;
    body = planTitle
      ? `${athleteName}, "${planTitle}" starts at ${workoutTimeDisplay}. Open ALEXFITNESSHUB.`
      : `${athleteName}, your scheduled workout begins at ${workoutTimeDisplay}. Open ALEXFITNESSHUB.`;
  } else if (planTitle) {
    title = `TODAY'S WORKOUT · ${planTitle.toUpperCase()}`;
    body = `${athleteName}, time for "${planTitle}" at ${workoutTimeDisplay}. Tap to launch today's session.`;
  }

  const dispatched = await dispatchBrowserWorkoutNotification({
    title,
    body,
    tag: `alexfit-scheduled-workout-${todayStr}`,
    playSound: schedule.soundEnabled,
    data: {
      url: "/?view=challenges",
      category: "workout",
      action: "scheduled_workout_reminder",
      scheduledTime: schedule.scheduledTime
    }
  });

  if (dispatched) {
    markCategoryReminderDispatched("workout", todayStr);
    localStorage.setItem("alexfit_last_reminder_fired_key", triggerKey);
    const updatedSchedule: WorkoutReminderSchedule = {
      ...schedule,
      lastFiredDate: todayStr,
      lastFiredTimestamp: Date.now()
    };
    saveReminderSchedule(updatedSchedule);
  }

  return dispatched;
}

/**
 * Check if a meal reminder should fire right now at the user's chosen local time.
 * Matches today's suggested meal slot and skips if that meal is already logged today.
 */
export async function checkAndTriggerScheduledMealReminder(
  schedule: MealReminderSchedule,
  userName?: string,
  todayContext?: TodayReminderContext
): Promise<boolean> {
  if (!schedule.enabled) return false;
  const tz = resolveUserTimeZone(todayContext?.timeZone);
  const nowMs = Date.now();
  const nowParts = getLocalTimeParts(nowMs, tz);
  const todayStr = nowParts.dateKey;
  const slot = todayContext?.suggestedMealSlot || getNextMealSlotForHour(nowParts.hour);
  const loggedSlots = new Set(
    (todayContext?.loggedMealSlotsToday || []).map((s) => String(s || "").trim().toLowerCase())
  );

  // Skip if user already logged today's meal for this slot
  if (loggedSlots.has(slot.toLowerCase())) {
    await cancelCompletedCategoryReminderForToday("nutrition", tz);
    return false;
  }

  if (isCapacitorNative()) return false;
  if (!isPushNotificationSupported()) return false;
  if (getNotificationPermission() !== "granted") return false;

  const currentDayOfWeek = getLocalDayOfWeek(nowMs, tz);
  if (!schedule.activeDays.includes(currentDayOfWeek)) return false;

  const [hStr, mStr] = (schedule.scheduledTime || "12:30").split(":");
  const targetH = parseInt(hStr || "12", 10);
  const targetM = parseInt(mStr || "30", 10);
  if (nowParts.hour !== targetH || nowParts.minute !== targetM) {
    return false;
  }

  if (wasCategoryReminderDispatched("nutrition", todayStr)) {
    return false;
  }

  const athleteName = userName ? userName.split(" ")[0] : "Athlete";
  const dishNote = todayContext?.nextMealDishName
    ? `Suggested: ${todayContext.nextMealDishName}. `
    : "";
  const kcalNote =
    typeof todayContext?.remainingCalories === "number" && todayContext.remainingCalories > 0
      ? `${todayContext.remainingCalories} kcal left today.`
      : todayContext?.isRestDayToday
      ? "Keep recovery meals balanced."
      : "Fuel up for today's training.";

  const dispatched = await dispatchBrowserWorkoutNotification({
    title: `${slot.toUpperCase()} REMINDER`,
    body: `${athleteName}, it's time for ${slot}. ${dishNote}${kcalNote}`.trim(),
    tag: `alexfit-scheduled-meal-${todayStr}`,
    playSound: schedule.soundEnabled,
    data: {
      url: "/?view=nutrition",
      category: "nutrition",
      action: "scheduled_meal_reminder",
      scheduledTime: schedule.scheduledTime
    }
  });

  if (dispatched) {
    markCategoryReminderDispatched("nutrition", todayStr);
  }
  return dispatched;
}

/**
 * Send an immediate test workout notification to verify permissions and audio
 */
export async function sendTestWorkoutReminder(
  schedule: WorkoutReminderSchedule,
  userName?: string
): Promise<{ success: boolean; message: string }> {
  if (!isPushNotificationSupported()) {
    return {
      success: false,
      message: "Push Notifications are not supported by this browser."
    };
  }

  let permission = getNotificationPermission();
  if (permission !== "granted") {
    permission = await requestNotificationPermission();
    if (permission !== "granted") {
      return {
        success: false,
        message:
          "Notification permission was denied. Please allow notifications in your device settings to receive workout reminders."
      };
    }
  }

  const athleteName = userName ? userName.split(" ")[0] : "Athlete";
  const formattedTime = formatTime12Hour(schedule.scheduledTime);

  const title = `🏋️ AlexFitnessHub Workout Reminder (Test)`;
  const body = `Awesome, ${athleteName}! Push alerts are active. Your scheduled daily reminder is set for ${formattedTime}.`;

  const success = await dispatchBrowserWorkoutNotification({
    title,
    body,
    tag: `alexfit-test-${Date.now()}`,
    playSound: schedule.soundEnabled,
    data: {
      url: "/?view=challenges",
      action: "test_push_notification"
    }
  });

  return {
    success,
    message: success
      ? `Push alert dispatched! Check your desktop/mobile notification tray.`
      : "Could not display notification. Ensure system 'Do Not Disturb' or Focus mode is turned off."
  };
}

/**
 * Checks and triggers a 7-day progress reminder to keep users accountable.
 * Evaluates activity logged over the past 7 days.
 * If user is on track: praises consistency.
 * If user needs more effort (e.g., < 3 workouts): motivates them to step up.
 */
export async function checkAndTriggerSevenDayProgressReminder(
  athleteName: string,
  userEmail?: string,
  weeklyCompletedWorkoutsCount: number = 0,
  waterComplianceRate: number = 0,
  forceSend: boolean = false
): Promise<{ dispatched: boolean; message: string }> {
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const storageKey = "alexfit_last_7day_reminder_timestamp";
  const lastFired = parseInt(localStorage.getItem(storageKey) || "0", 10);
  const now = Date.now();

  if (!forceSend && now - lastFired < SEVEN_DAYS_MS) {
    const daysRemaining = Math.ceil((SEVEN_DAYS_MS - (now - lastFired)) / (24 * 60 * 60 * 1000));
    return {
      dispatched: false,
      message: `Next 7-day progress checkpoint in ${daysRemaining} day(s).`
    };
  }

  const name = athleteName ? athleteName.split(" ")[0] : "Athlete";
  let title = "";
  let body = "";

  if (weeklyCompletedWorkoutsCount >= 4) {
    title = `🔥 Phenomenal 7-Day Progress, ${name}!`;
    body = `You crushed ${weeklyCompletedWorkoutsCount} workouts this past week with ${waterComplianceRate}% hydration consistency. Maintain this championship momentum!`;
  } else if (weeklyCompletedWorkoutsCount >= 2) {
    title = `⚡ 7-Day Fitness Checkpoint: Step Up Your Effort, ${name}!`;
    body = `You logged ${weeklyCompletedWorkoutsCount} workouts this past week. You are progressing, but need more effort to reach peak transformation. Commit to 4 sessions this week!`;
  } else {
    title = `⚠️ 7-Day Progress Alert: More Effort Needed, ${name}!`;
    body = `Only ${weeklyCompletedWorkoutsCount} workout logged in the last 7 days. Consistency drives transformation. Step into your workout today and get back on track!`;
  }

  let dispatched = false;
  if (isPushNotificationSupported() && getNotificationPermission() === "granted") {
    dispatched = await dispatchBrowserWorkoutNotification({
      title,
      body,
      tag: `alexfit-7day-progress-${Math.floor(now / SEVEN_DAYS_MS)}`,
      playSound: true,
      data: {
        url: "/?view=progress-tracker",
        action: "seven_day_progress_reminder"
      }
    });
  }

  // Also dispatch email alert if email is available
  if (userEmail) {
    try {
      fetch("/api/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: userEmail,
          subject: title,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #0f172a; color: #f8fafc; padding: 24px; border-radius: 16px;">
              <h2 style="color: #ef4444; margin-top: 0;">${title}</h2>
              <p style="font-size: 16px; line-height: 1.6; color: #cbd5e1;">${body}</p>
              <div style="background: #1e293b; padding: 16px; border-radius: 12px; margin: 20px 0;">
                <p style="margin: 4px 0; color: #94a3b8; font-size: 14px;">Past 7 Days Workouts: <strong style="color: #38bdf8;">${weeklyCompletedWorkoutsCount} sessions</strong></p>
                <p style="margin: 4px 0; color: #94a3b8; font-size: 14px;">Hydration Tracking: <strong style="color: #38bdf8;">${waterComplianceRate}% compliance</strong></p>
              </div>
              <a href="https://alexfitnesshub.com/?view=progress-tracker" style="display: inline-block; background: #ef4444; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: bold; margin-top: 12px;">Open Progress Tracker</a>
            </div>
          `
        })
      }).catch(() => {});
    } catch {}
  }

  localStorage.setItem(storageKey, now.toString());
  localStorage.setItem("alexfit_last_7day_reminder_summary", JSON.stringify({
    title,
    body,
    date: new Date().toISOString(),
    workoutsCount: weeklyCompletedWorkoutsCount
  }));

  return {
    dispatched: true,
    message: `7-Day progress notification dispatched: "${title}"`
  };
}
