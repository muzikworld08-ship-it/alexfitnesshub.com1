import { WorkoutReminderSchedule } from "../types";
export type { WorkoutReminderSchedule };
import { doc, updateDoc } from "firebase/firestore";
import { LocalNotifications, type Weekday } from "@capacitor/local-notifications";
import { db, getVerifiedFirebaseUid } from "../lib/firebase";
import { isCapacitorNative, getNativePlatform } from "../platform/apiClient";
import { getLocalDateKey } from "./timezone";

export const STORAGE_KEY_REMINDER_SCHEDULE = "alexfit_workout_reminder_schedule";
export const REMINDER_SCHEDULE_EVENT = "alexfit:workout_reminder_schedule_updated";
export const NOTIFICATION_CLICK_NAV_EVENT = "alexfit:notification_navigate";

const NATIVE_REMINDER_CHANNEL_ID = "alexfit_workout_reminders";
const NATIVE_REMINDER_ID_BASE = 4100; // IDs 4100..4106 represent Sun..Sat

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
 * Ensures Android notification channel exists for workout reminders.
 */
async function ensureNativeNotificationChannel(): Promise<void> {
  if (!isCapacitorNative() || getNativePlatform() !== "android") return;
  try {
    await LocalNotifications.createChannel({
      id: NATIVE_REMINDER_CHANNEL_ID,
      name: "Workout Reminders",
      description: "Scheduled daily training alerts and accountability checkpoints",
      importance: 4,
      visibility: 1,
      vibration: true
    });
  } catch {
    // Non-blocking on Android < 8 or already created
  }
}

/**
 * Check if browser or native runtime supports notifications
 */
export function isPushNotificationSupported(): boolean {
  if (isCapacitorNative()) return true;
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
        ? `Workout in ${schedule.leadTimeMinutes}m (${workoutTimeDisplay})`
        : `Scheduled Workout Alert - ${workoutTimeDisplay}`;
    const body =
      schedule.leadTimeMinutes > 0
        ? `Your ${schedule.customLabel || "training session"} begins at ${workoutTimeDisplay}. Prepare your gear and hydrate!`
        : `Time for your ${schedule.customLabel || "training session"}. Step in and dominate today's workout!`;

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
  const icon = options.icon || "/icons/icon-192.png";
  const badge = options.badge || "/favicon.png";
  const tag = options.tag || "alexfit-scheduled-workout";
  const data = options.data || { url: "/?view=challenges" };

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
            channelId: NATIVE_REMINDER_CHANNEL_ID,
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

  // 1. Attempt Service Worker Notification first (handles rich actions & background clicks)
  if ("serviceWorker" in navigator) {
    try {
      const registration = await navigator.serviceWorker.ready;
      if (registration && "showNotification" in registration) {
        await registration.showNotification(title, {
          body,
          icon,
          badge,
          tag,
          data,
          vibrate: [200, 100, 200],
          requireInteraction: true,
          actions: [
            { action: "start", title: "🚀 Start Workout" },
            { action: "dismiss", title: "Dismiss" }
          ]
        } as any);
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
 * Calculate the next upcoming scheduled reminder occurrence description
 */
export function getNextScheduledReminderInfo(
  schedule: WorkoutReminderSchedule
): {
  isScheduled: boolean;
  nextDate: Date | null;
  displaySummary: string;
  timeRemaining: string;
} {
  if (!schedule.enabled || !schedule.activeDays || schedule.activeDays.length === 0) {
    return {
      isScheduled: false,
      nextDate: null,
      displaySummary: "Reminders are currently paused",
      timeRemaining: ""
    };
  }

  const now = new Date();
  const triggerTime = calculateTriggerTime(schedule.scheduledTime, schedule.leadTimeMinutes);

  // Look ahead up to 7 days
  for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
    const candidate = new Date(now);
    candidate.setDate(candidate.getDate() + dayOffset);
    candidate.setHours(triggerTime.hour, triggerTime.minute, 0, 0);

    const dayOfWeek = candidate.getDay(); // 0 = Sunday, 1 = Monday...
    if (!schedule.activeDays.includes(dayOfWeek)) {
      continue;
    }

    // If dayOffset is 0 (today), candidate must be in the future
    if (dayOffset === 0 && candidate.getTime() <= now.getTime()) {
      continue;
    }

    // Found next occurrence!
    const diffMs = candidate.getTime() - now.getTime();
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
        : candidate.toLocaleDateString(undefined, { weekday: "long" });

    const leadNote =
      schedule.leadTimeMinutes > 0
        ? ` (${schedule.leadTimeMinutes}m before your ${formatTime12Hour(schedule.scheduledTime)} workout)`
        : "";

    return {
      isScheduled: true,
      nextDate: candidate,
      displaySummary: `${dayName} at ${formatTime12Hour(
        `${String(triggerTime.hour).padStart(2, "0")}:${String(triggerTime.minute).padStart(2, "0")}`
      )}${leadNote}`,
      timeRemaining: timeRemainingStr
    };
  }

  return {
    isScheduled: false,
    nextDate: null,
    displaySummary: "No upcoming scheduled days found",
    timeRemaining: ""
  };
}

/**
 * Check if a reminder should fire right now based on current clock and schedule
 */
export async function checkAndTriggerScheduledReminder(
  schedule: WorkoutReminderSchedule,
  userName?: string
): Promise<boolean> {
  if (!schedule.enabled) return false;
  if (!isPushNotificationSupported()) return false;
  if (getNotificationPermission() !== "granted") return false;

  const now = new Date();
  const currentDayOfWeek = now.getDay();

  // 1. Is today an active workout day?
  if (!schedule.activeDays.includes(currentDayOfWeek)) {
    return false;
  }

  // 2. Compute trigger time
  const trigger = calculateTriggerTime(schedule.scheduledTime, schedule.leadTimeMinutes);
  const currentHour = now.getHours();
  const currentMinute = now.getMinutes();

  if (currentHour !== trigger.hour || currentMinute !== trigger.minute) {
    return false;
  }

  // 3. Prevent duplicate triggers on the exact same date and trigger time
  const todayStr = getLocalDateKey(now); // YYYY-MM-DD in user timezone
  const triggerKey = `${todayStr}_${currentHour}:${currentMinute}`;
  const lastFiredKey = localStorage.getItem("alexfit_last_reminder_fired_key");

  if (lastFiredKey === triggerKey) {
    return false;
  }

  // Prepare notification copy
  const athleteName = userName ? userName.split(" ")[0] : "Athlete";
  const workoutTimeDisplay = formatTime12Hour(schedule.scheduledTime);
  const isEarlyLead = schedule.leadTimeMinutes > 0;

  let title = `⏰ Scheduled Workout Alert - ${workoutTimeDisplay}`;
  let body = `Hey ${athleteName}! It's time for your scheduled physical training session. Step in and dominate today's workout!`;

  if (isEarlyLead) {
    title = `⏰ Workout in ${schedule.leadTimeMinutes} Minutes! (${workoutTimeDisplay})`;
    body = `Hey ${athleteName}, your training begins at ${workoutTimeDisplay}. Prepare your gear, hydrate, and get ready!`;
  }

  const dispatched = await dispatchBrowserWorkoutNotification({
    title,
    body,
    tag: `alexfit-scheduled-workout-${todayStr}`,
    playSound: schedule.soundEnabled,
    data: {
      url: "/?view=challenges",
      action: "scheduled_workout_reminder",
      scheduledTime: schedule.scheduledTime
    }
  });

  if (dispatched) {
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
