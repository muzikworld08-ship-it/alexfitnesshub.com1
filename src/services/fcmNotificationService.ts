import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from "firebase/firestore";
import {
  app,
  db,
  fetchWithFirebaseAuth,
  logFirebaseError,
  waitForVerifiedFirebaseUid
} from "../lib/firebase";
import { isCapacitorNative } from "../platform/apiClient";
import { isIOSDevice, isStandalonePWA } from "../utils/iosCompat";
import { ensureNativeNotificationChannel } from "../utils/pushNotificationService";
import {
  buildDefaultCategorySchedules,
  CategoryReminderSchedule,
  NotificationCategoryKey
} from "../constants/notificationBranding";
import {
  detectNotificationEnvironment,
  getOrCreateDeviceInstallId,
  markCategoryReminderDispatched,
  NotificationEnvironmentReport
} from "../utils/notificationEnvironment";
import { resolveViewFromPath } from "../constants/routes";
import { getLocalDateKey, resolveUserTimeZone } from "../utils/timezone";

export interface NotificationCategories {
  workout: boolean;
  nutrition: boolean;
  hydration: boolean;
  motivation: boolean;
  dailyHabit?: boolean;
  challenge?: boolean;
  progress: boolean;
  cardio: boolean;
  announcements?: boolean;
}

export interface QuietHoursConfig {
  start: string; // HH:mm
  end: string; // HH:mm
}

export interface UserNotificationSettings {
  userId: string;
  pushEnabled: boolean;
  enabled: boolean; // legacy mirror of pushEnabled for backwards compatibility
  preferredTime: string; // HH:mm (24h)
  timezone: string;
  soundEnabled?: boolean;
  quietHours: QuietHoursConfig;
  quietHoursStart: string; // legacy mirror of quietHours.start
  quietHoursEnd: string; // legacy mirror of quietHours.end
  categories: NotificationCategories;
  categorySchedules?: Partial<Record<NotificationCategoryKey, CategoryReminderSchedule>>;
  updatedAt?: unknown;
}

export interface NotificationHistoryItem {
  id: string;
  userId: string;
  title: string;
  body: string;
  category?: string;
  url?: string;
  readStatus?: "unread" | "read";
  read?: boolean;
  readAt?: string | null;
  status?: string;
  createdAt?: unknown;
}

export type PushPermissionState =
  | "granted"
  | "denied"
  | "default"
  | "unsupported"
  | "needs_ios_install"
  | "native_bridge_missing";

export type EnablePushResult =
  | { ok: true; tokenHash: string; environment?: NotificationEnvironmentReport }
  | {
      ok: false;
      reason:
        | "needs_ios_install"
        | "native_bridge_missing"
        | "unsupported"
        | "missing_vapid"
        | "permission_denied"
        | "error";
      message: string;
      environment?: NotificationEnvironmentReport;
    };

const FCM_SW_URL = "/service-worker.js";
const FCM_SW_SCOPE = "/";
const TOKEN_HASH_KEY = "afh_fcm_token_hash";

export function detectLocalTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function detectDeviceName(): string {
  if (typeof navigator === "undefined") return "Web Browser";
  const env = detectNotificationEnvironment();
  if (env.environment === "capacitor_android") return "Android App (ALEXFITNESSHUB)";
  if (env.environment === "capacitor_ios") return "iOS App (ALEXFITNESSHUB)";
  const ua = navigator.userAgent || "";
  if (/iPhone/i.test(ua)) return isStandalonePWA() ? "iPhone (Home Screen App)" : "iPhone Safari";
  if (/iPad/i.test(ua)) return isStandalonePWA() ? "iPad (Home Screen App)" : "iPad Safari";
  if (/Android/i.test(ua)) return isStandalonePWA() ? "Android (Installed PWA)" : "Android Chrome";
  if (/Mac OS X/i.test(ua)) return isStandalonePWA() ? "Mac Installed App" : "Mac Browser";
  if (/Windows/i.test(ua)) return isStandalonePWA() ? "Windows Installed App" : "Windows Browser";
  if (/Linux/i.test(ua)) return "Linux Browser";
  return env.label;
}

export function getDefaultNotificationSettings(userId: string): UserNotificationSettings {
  return {
    userId,
    pushEnabled: false,
    enabled: false,
    preferredTime: "08:00",
    timezone: detectLocalTimezone(),
    soundEnabled: true,
    quietHours: {
      start: "22:00",
      end: "06:30"
    },
    quietHoursStart: "22:00",
    quietHoursEnd: "06:30",
    categories: {
      workout: true,
      nutrition: true,
      hydration: true,
      motivation: true,
      dailyHabit: true,
      challenge: true,
      progress: true,
      cardio: true,
      announcements: true
    },
    categorySchedules: buildDefaultCategorySchedules()
  };
}

export function needsIOSHomeScreenForPush(): boolean {
  if (typeof window === "undefined") return false;
  return isIOSDevice() && !isStandalonePWA() && !isCapacitorNative();
}

export function isPushApiSupported(): boolean {
  if (typeof window === "undefined") return false;
  const env = detectNotificationEnvironment();
  if (env.isCapacitor || env.isWebView) return false;
  return (
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    env.supportsWebPush
  );
}

export function getPushPermissionStatus(): PushPermissionState {
  const env = detectNotificationEnvironment();
  if (env.isCapacitor) {
    return env.nativeRemotePushSupported ? "default" : "native_bridge_missing";
  }
  if (env.environment === "ios_safari_tab") return "needs_ios_install";
  if (env.environment === "ios_webview_unsupported" || env.environment === "android_webview") {
    return "unsupported";
  }
  if (!isPushApiSupported()) return "unsupported";
  const perm = Notification.permission;
  if (perm === "granted" || perm === "denied") return perm;
  return "default";
}

export function getVapidKey(): string {
  const key = (import.meta as unknown as { env?: Record<string, string> }).env
    ?.VITE_FIREBASE_VAPID_KEY;
  return (key || "").trim();
}

async function hashToken(rawToken: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const buf = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(rawToken)
    );
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 48);
  }
  let h = 2166136261;
  for (let i = 0; i < rawToken.length; i++) {
    h ^= rawToken.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `tok_${(h >>> 0).toString(16)}_${rawToken.length}`;
}

function mergeCategorySchedules(
  rawSchedules: unknown,
  categories: NotificationCategories,
  defaultSound: boolean
): Record<NotificationCategoryKey, CategoryReminderSchedule> {
  const defaults = buildDefaultCategorySchedules();
  const src = (rawSchedules && typeof rawSchedules === "object" ? rawSchedules : {}) as Record<
    string,
    Partial<CategoryReminderSchedule> | undefined
  >;

  const keys: NotificationCategoryKey[] = [
    "hydration",
    "workout",
    "nutrition",
    "cardio",
    "dailyHabit",
    "challenge",
    "progress"
  ];

  const out = {} as Record<NotificationCategoryKey, CategoryReminderSchedule>;
  for (const key of keys) {
    const base = defaults[key];
    const incoming = src[key];
    const catEnabled =
      typeof incoming?.enabled === "boolean"
        ? incoming.enabled
        : key === "dailyHabit"
          ? (categories.dailyHabit ?? categories.motivation) !== false
          : categories[key] !== false;

    const validTime =
      typeof incoming?.time === "string" && /^\d{2}:\d{2}$/.test(incoming.time)
        ? incoming.time
        : base.time;

    const validDays = Array.isArray(incoming?.days)
      ? incoming.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : base.days;

    const validFreq =
      incoming?.frequency &&
      ["daily", "weekdays", "weekends", "custom", "weekly"].includes(incoming.frequency)
        ? incoming.frequency
        : base.frequency;

    out[key] = {
      enabled: catEnabled,
      time: validTime,
      frequency: validFreq,
      days: validDays.length > 0 ? validDays : base.days,
      soundEnabled: typeof incoming?.soundEnabled === "boolean" ? incoming.soundEnabled : defaultSound
    };
  }
  return out;
}

export async function loadNotificationSettings(
  uid: string
): Promise<UserNotificationSettings> {
  const fallback = getDefaultNotificationSettings(uid);
  if (!db || !uid) return fallback;
  try {
    const snap = await getDoc(doc(db, "user_notification_settings", uid));
    if (!snap.exists()) return fallback;
    const data = snap.data() || {};
    const pushOn = Boolean(
      typeof data.pushEnabled === "boolean" ? data.pushEnabled : data.enabled
    );
    const qStart =
      typeof data.quietHours?.start === "string" && /^\d{2}:\d{2}$/.test(data.quietHours.start)
        ? data.quietHours.start
        : typeof data.quietHoursStart === "string" && /^\d{2}:\d{2}$/.test(data.quietHoursStart)
          ? data.quietHoursStart
          : fallback.quietHours.start;
    const qEnd =
      typeof data.quietHours?.end === "string" && /^\d{2}:\d{2}$/.test(data.quietHours.end)
        ? data.quietHours.end
        : typeof data.quietHoursEnd === "string" && /^\d{2}:\d{2}$/.test(data.quietHoursEnd)
          ? data.quietHoursEnd
          : fallback.quietHours.end;

    const dailyHabitEnabled =
      data.categories?.dailyHabit !== undefined
        ? data.categories.dailyHabit !== false
        : data.categories?.motivation !== false;

    const categories: NotificationCategories = {
      workout: data.categories?.workout !== false,
      nutrition: data.categories?.nutrition !== false,
      hydration: data.categories?.hydration !== false,
      motivation: dailyHabitEnabled,
      dailyHabit: dailyHabitEnabled,
      challenge: data.categories?.challenge !== false,
      progress: data.categories?.progress !== false,
      cardio: data.categories?.cardio !== false,
      announcements: data.categories?.announcements !== false
    };

    const soundEnabled = typeof data.soundEnabled === "boolean" ? data.soundEnabled : true;

    return {
      userId: uid,
      pushEnabled: pushOn,
      enabled: pushOn,
      preferredTime:
        typeof data.preferredTime === "string" && /^\d{2}:\d{2}$/.test(data.preferredTime)
          ? data.preferredTime
          : fallback.preferredTime,
      timezone:
        typeof data.timezone === "string" && data.timezone.trim()
          ? data.timezone
          : fallback.timezone,
      soundEnabled,
      quietHours: { start: qStart, end: qEnd },
      quietHoursStart: qStart,
      quietHoursEnd: qEnd,
      categories,
      categorySchedules: mergeCategorySchedules(data.categorySchedules, categories, soundEnabled)
    };
  } catch (err) {
    logFirebaseError("firestore", "get", `user_notification_settings/${uid}`, err);
    return fallback;
  }
}

export async function saveNotificationSettings(
  settings: UserNotificationSettings
): Promise<boolean> {
  if (!db || !settings.userId) return false;
  const pushOn = Boolean(settings.pushEnabled ?? settings.enabled);
  const qStart = settings.quietHours?.start || settings.quietHoursStart || "22:00";
  const qEnd = settings.quietHours?.end || settings.quietHoursEnd || "06:30";
  const dailyHabitOn =
    settings.categories.dailyHabit !== undefined
      ? Boolean(settings.categories.dailyHabit)
      : Boolean(settings.categories.motivation);
  const soundEnabled = settings.soundEnabled !== false;

  const categoriesPayload: NotificationCategories = {
    workout: Boolean(settings.categories.workout),
    nutrition: Boolean(settings.categories.nutrition),
    hydration: Boolean(settings.categories.hydration),
    motivation: dailyHabitOn,
    dailyHabit: dailyHabitOn,
    challenge: settings.categories.challenge !== false,
    progress: Boolean(settings.categories.progress),
    cardio: Boolean(settings.categories.cardio),
    announcements: settings.categories.announcements !== false
  };

  const mergedSchedules = mergeCategorySchedules(
    settings.categorySchedules,
    categoriesPayload,
    soundEnabled
  );

  try {
    // Keep top-level keys <= 18 to strictly match firestore.rules constraint on user_notification_settings
    await setDoc(
      doc(db, "user_notification_settings", settings.userId),
      {
        userId: settings.userId,
        pushEnabled: pushOn,
        enabled: pushOn,
        preferredTime: settings.preferredTime || "08:00",
        timezone: settings.timezone || detectLocalTimezone(),
        soundEnabled,
        quietHours: { start: qStart, end: qEnd },
        quietHoursStart: qStart,
        quietHoursEnd: qEnd,
        categories: categoriesPayload,
        categorySchedules: mergedSchedules,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    logFirebaseError(
      "firestore",
      "set",
      `user_notification_settings/${settings.userId}`,
      err
    );
    return false;
  }
}

async function upsertDeviceToken(uid: string, token: string): Promise<string> {
  const tokenHash = await hashToken(token);
  const env = detectNotificationEnvironment();
  const deviceInstallId = getOrCreateDeviceInstallId();

  let prevHash: string | null = null;
  let isNew = true;
  try {
    prevHash = localStorage.getItem(TOKEN_HASH_KEY);
    if (prevHash === tokenHash) isNew = false;
  } catch {}

  // Rotate cleanly: delete previous tokenHash for this exact browser/install so duplicate subscriptions never accumulate
  if (db && prevHash && prevHash !== tokenHash) {
    try {
      await deleteDoc(doc(db, "user_device_tokens", prevHash));
    } catch {
      // Non-fatal if doc already purged by backend cleanup
    }
  }

  // Keep payload keys <= 15 per firestore.rules on user_device_tokens
  const payload: Record<string, unknown> = {
    userId: uid,
    token,
    platform: env.platformTag,
    environment: env.environment,
    deviceInstallId,
    deviceName: detectDeviceName(),
    userAgent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 180) : "",
    timezone: detectLocalTimezone(),
    isActive: true,
    active: true,
    lastUpdated: serverTimestamp(),
    updatedAt: serverTimestamp()
  };
  if (isNew) {
    payload.createdAt = serverTimestamp();
  }

  await setDoc(doc(db, "user_device_tokens", tokenHash), payload, { merge: true });

  try {
    localStorage.setItem(TOKEN_HASH_KEY, tokenHash);
  } catch {}

  return tokenHash;
}

/**
 * Persists a freshly rotated native FCM token in Firestore under the authenticated user.
 */
export async function saveNativeFcmTokenForUser(uid: string, token: string): Promise<string | null> {
  if (!uid || !token || !db) return null;
  try {
    return await upsertDeviceToken(uid, token);
  } catch (err) {
    logFirebaseError("firestore", "write", "user_device_tokens", err);
    return null;
  }
}

export async function enableWebPushForUser(uid: string): Promise<EnablePushResult> {
  const env = detectNotificationEnvironment();

  if (!uid) {
    return {
      ok: false,
      reason: "error",
      message: "Sign in to enable notifications.",
      environment: env
    };
  }

  if (env.isCapacitor) {
    try {
      const { FirebaseMessaging } = await import("@capacitor-firebase/messaging");
      await ensureNativeNotificationChannel();
      const perm = await FirebaseMessaging.requestPermissions();
      if (perm.receive !== "granted") {
        return {
          ok: false,
          reason: "permission_denied",
          message: "Notification permission was denied in device settings.",
          environment: env
        };
      }
      const { token } = await FirebaseMessaging.getToken();
      if (!token) {
        return {
          ok: false,
          reason: "native_bridge_missing",
          message:
            env.isIOS
              ? "FCM token unavailable yet. Add GoogleService-Info.plist and enable APNs + Push Notifications in Xcode."
              : "FCM token unavailable yet. Add android/app/google-services.json from Firebase Console and rebuild.",
          environment: env
        };
      }
      const tokenHash = await upsertDeviceToken(uid, token);
      return { ok: true, tokenHash, environment: env };
    } catch (err: any) {
      logFirebaseError("firestore", "write", "user_device_tokens", err);
      return {
        ok: false,
        reason: "native_bridge_missing",
        message:
          env.isIOS
            ? "Native FCM registration requires GoogleService-Info.plist, APNs key, and Push Notifications capability in Xcode. On-device reminders remain active."
            : "Native FCM registration requires android/app/google-services.json from Firebase Console. On-device reminders remain active.",
        environment: env
      };
    }
  }

  if (env.environment === "ios_safari_tab") {
    return {
      ok: false,
      reason: "needs_ios_install",
      message:
        "On iPhone/iPad: tap Share -> Add to Home Screen first (iOS 16.4+), then open the installed app to enable notifications.",
      environment: env
    };
  }

  if (!isPushApiSupported()) {
    return {
      ok: false,
      reason: "unsupported",
      message:
        env.missingNativeIntegration ||
        "Push notifications are not supported in this browser.",
      environment: env
    };
  }

  const vapidKey = getVapidKey();
  if (!vapidKey) {
    return {
      ok: false,
      reason: "missing_vapid",
      message: "Push key (VITE_FIREBASE_VAPID_KEY) is not configured yet.",
      environment: env
    };
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      return {
        ok: false,
        reason: "permission_denied",
        message: "Notifications are blocked in your browser settings.",
        environment: env
      };
    }

    const { isSupported, getMessaging, getToken } = await import("firebase/messaging");
    const supported = await isSupported().catch(() => false);
    if (!supported || !app) {
      return {
        ok: false,
        reason: "unsupported",
        message: "Push messaging is not supported on this device.",
        environment: env
      };
    }

    let registration = await navigator.serviceWorker.getRegistration("/");
    if (!registration) {
      registration = await navigator.serviceWorker.register(FCM_SW_URL, {
        scope: FCM_SW_SCOPE
      });
    }
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: registration
    });

    if (!token) {
      return {
        ok: false,
        reason: "error",
        message: "Could not register this device for notifications. Try again.",
        environment: env
      };
    }

    const tokenHash = await upsertDeviceToken(uid, token);
    return { ok: true, tokenHash, environment: env };
  } catch (err) {
    logFirebaseError("firestore", "write", "user_device_tokens", err);
    return {
      ok: false,
      reason: "error",
      message: "Could not turn on notifications right now. Please try again.",
      environment: env
    };
  }
}

/**
 * Silently refreshes the FCM device token on app open when the user already
 * granted browser permission and opted in (never triggers a permission prompt).
 */
export async function refreshDevicePushTokenIfGranted(uid: string): Promise<void> {
  if (!uid || !db || !app) return;

  if (isCapacitorNative()) {
    try {
      const settings = await loadNotificationSettings(uid);
      if (!settings.pushEnabled) return;
      const { FirebaseMessaging } = await import("@capacitor-firebase/messaging");
      const perm = await FirebaseMessaging.checkPermissions();
      if (perm.receive !== "granted") return;
      await ensureNativeNotificationChannel();
      const { token } = await FirebaseMessaging.getToken();
      if (token) {
        await upsertDeviceToken(uid, token);
      }
    } catch {
      // Non-fatal if native google-services.json / GoogleService-Info.plist is not yet attached
    }
    return;
  }

  if (needsIOSHomeScreenForPush() || !isPushApiSupported()) return;
  if (Notification.permission !== "granted") return;
  const vapidKey = getVapidKey();
  if (!vapidKey) return;

  try {
    const settings = await loadNotificationSettings(uid);
    if (!settings.pushEnabled) return;

    const { isSupported, getMessaging, getToken } = await import("firebase/messaging");
    const supported = await isSupported().catch(() => false);
    if (!supported) return;

    let registration = await navigator.serviceWorker.getRegistration("/");
    if (!registration) {
      registration = await navigator.serviceWorker.register(FCM_SW_URL, {
        scope: FCM_SW_SCOPE
      });
    }
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: registration
    });
    if (token) {
      await upsertDeviceToken(uid, token);
    }
  } catch (err) {
    logFirebaseError("firestore", "refresh", "user_device_tokens", err);
  }
}

export async function disableWebPushForUser(uid: string): Promise<void> {
  let tokenHash: string | null = null;
  try {
    tokenHash = localStorage.getItem(TOKEN_HASH_KEY);
  } catch {}

  try {
    if (isCapacitorNative()) {
      const { FirebaseMessaging } = await import("@capacitor-firebase/messaging");
      await FirebaseMessaging.deleteToken().catch(() => {});
    } else {
      const { isSupported, getMessaging, deleteToken } = await import("firebase/messaging");
      if (app && (await isSupported().catch(() => false))) {
        const messaging = getMessaging(app);
        await deleteToken(messaging).catch(() => {});
      }
    }
  } catch {}

  if (db && tokenHash && uid) {
    try {
      await deleteDoc(doc(db, "user_device_tokens", tokenHash));
    } catch (err) {
      logFirebaseError("firestore", "delete", `user_device_tokens/${tokenHash}`, err);
    }
  }

  try {
    localStorage.removeItem(TOKEN_HASH_KEY);
  } catch {}
}

export async function sendSelfTestPush(): Promise<{
  ok: boolean;
  delivered?: number;
  failed?: number;
  error?: string;
}> {
  try {
    const res = await fetchWithFirebaseAuth("/api/notifications/test-self", {
      method: "POST",
      body: JSON.stringify({})
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || "Could not send test notification." };
    }
    return {
      ok: true,
      delivered: Number(data.delivered || 0),
      failed: Number(data.failed || 0)
    };
  } catch {
    return { ok: false, error: "Network error sending test notification." };
  }
}

export async function subscribeForegroundPushMessages(
  onPayload: (payload: { title: string; body: string; url?: string; category?: string }) => void
): Promise<() => void> {
  if (typeof window === "undefined") {
    return () => {};
  }

  // On Capacitor Native, listen to events forwarded from @capacitor-firebase/messaging in nativeBridge.ts
  if (isCapacitorNative()) {
    const handleNativeForeground = (e: Event) => {
      const detail = (e as CustomEvent<{
        title?: string;
        body?: string;
        url?: string;
        category?: string;
      }>).detail;
      if (!detail) return;
      if (detail.category) {
        const today = getLocalDateKey(Date.now(), resolveUserTimeZone());
        markCategoryReminderDispatched(detail.category, today);
      }
      onPayload({
        title: detail.title || "ALEXFITNESSHUB",
        body: detail.body || "",
        url: detail.url,
        category: detail.category
      });
    };
    window.addEventListener("afh:fcm-foreground-message", handleNativeForeground);
    return () => {
      window.removeEventListener("afh:fcm-foreground-message", handleNativeForeground);
    };
  }

  if (!app || !isPushApiSupported()) {
    return () => {};
  }
  if (Notification.permission !== "granted") {
    return () => {};
  }
  try {
    const { isSupported, getMessaging, onMessage } = await import("firebase/messaging");
    const supported = await isSupported().catch(() => false);
    if (!supported) return () => {};
    const messaging = getMessaging(app);
    return onMessage(messaging, (msg) => {
      const title = msg.notification?.title || msg.data?.title || "ALEXFITNESSHUB";
      const body = msg.notification?.body || msg.data?.body || "";
      const url = msg.data?.url;
      const category = msg.data?.category;
      if (category) {
        const today = getLocalDateKey(Date.now(), resolveUserTimeZone());
        markCategoryReminderDispatched(category, today);
      }
      onPayload({ title, body, url, category });
    });
  } catch {
    return () => {};
  }
}

export function resolveNotificationTargetView(
  rawUrl: string | undefined,
  hasPaid: boolean
): string {
  if (!rawUrl) {
    return hasPaid ? "challenges" : "free-workout";
  }
  try {
    const parsed = new URL(
      rawUrl,
      typeof window !== "undefined" ? window.location.origin : "https://alexfitnesshub.com"
    );
    const viewParam = parsed.searchParams.get("view");
    const resolved = viewParam || resolveViewFromPath(parsed.pathname);
    const premiumOnlyViews = new Set(["daily-plan", "challenges", "nutrition", "coach"]);
    if (premiumOnlyViews.has(resolved) && !hasPaid) {
      if (resolved === "nutrition") return "progress-tracker";
      return "free-workout";
    }
    return resolved || "home";
  } catch {
    return hasPaid ? "challenges" : "free-workout";
  }
}

export async function loadNotificationHistory(
  uid: string,
  maxItems = 20
): Promise<NotificationHistoryItem[]> {
  if (!db || !uid) return [];
  const verifiedUid = await waitForVerifiedFirebaseUid(uid);
  if (!verifiedUid) return [];
  try {
    const q = query(
      collection(db, "notification_history"),
      where("userId", "==", verifiedUid),
      orderBy("createdAt", "desc"),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<NotificationHistoryItem, "id">)
    }));
  } catch (err) {
    logFirebaseError("firestore", "list", "notification_history", err);
    return [];
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  if (!db || !notifId) return;
  const verifiedUid = await waitForVerifiedFirebaseUid();
  if (!verifiedUid) return;
  try {
    await updateDoc(doc(db, "notification_history", notifId), {
      readStatus: "read",
      read: true,
      readAt: new Date().toISOString()
    });
  } catch (err) {
    logFirebaseError("firestore", "update", `notification_history/${notifId}`, err);
  }
}
