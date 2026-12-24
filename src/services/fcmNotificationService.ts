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

export interface NotificationCategories {
  workout: boolean;
  nutrition: boolean;
  hydration: boolean;
  motivation: boolean;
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
  quietHours: QuietHoursConfig;
  quietHoursStart: string; // legacy mirror of quietHours.start
  quietHoursEnd: string; // legacy mirror of quietHours.end
  categories: NotificationCategories;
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
  | "needs_ios_install";

export type EnablePushResult =
  | { ok: true; tokenHash: string }
  | {
      ok: false;
      reason:
        | "needs_ios_install"
        | "unsupported"
        | "missing_vapid"
        | "permission_denied"
        | "error";
      message: string;
    };

const FCM_SW_URL = "/firebase-messaging-sw.js";
const FCM_SW_SCOPE = "/firebase-cloud-messaging-push-scope";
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
  const ua = navigator.userAgent || "";
  if (/iPhone/i.test(ua)) return isStandalonePWA() ? "iPhone (Home Screen App)" : "iPhone Safari";
  if (/iPad/i.test(ua)) return isStandalonePWA() ? "iPad (Home Screen App)" : "iPad Safari";
  if (/Android/i.test(ua)) return isStandalonePWA() ? "Android (Installed App)" : "Android Chrome";
  if (/Mac OS X/i.test(ua)) return "Mac Browser";
  if (/Windows/i.test(ua)) return "Windows Browser";
  if (/Linux/i.test(ua)) return "Linux Browser";
  return "Web Browser";
}

export function getDefaultNotificationSettings(userId: string): UserNotificationSettings {
  return {
    userId,
    pushEnabled: false,
    enabled: false,
    preferredTime: "08:00",
    timezone: detectLocalTimezone(),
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
      progress: true,
      cardio: true,
      announcements: true
    }
  };
}

export function needsIOSHomeScreenForPush(): boolean {
  if (typeof window === "undefined") return false;
  return isIOSDevice() && !isStandalonePWA() && !isCapacitorNative();
}

export function isPushApiSupported(): boolean {
  if (typeof window === "undefined") return false;
  return (
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
  );
}

export function getPushPermissionStatus(): PushPermissionState {
  if (needsIOSHomeScreenForPush()) return "needs_ios_install";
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
      quietHours: { start: qStart, end: qEnd },
      quietHoursStart: qStart,
      quietHoursEnd: qEnd,
      categories: {
        workout: data.categories?.workout !== false,
        nutrition: data.categories?.nutrition !== false,
        hydration: data.categories?.hydration !== false,
        motivation: data.categories?.motivation !== false,
        progress: data.categories?.progress !== false,
        cardio: data.categories?.cardio !== false,
        announcements: data.categories?.announcements !== false
      }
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
  try {
    await setDoc(
      doc(db, "user_notification_settings", settings.userId),
      {
        userId: settings.userId,
        pushEnabled: pushOn,
        enabled: pushOn,
        preferredTime: settings.preferredTime || "08:00",
        timezone: settings.timezone || detectLocalTimezone(),
        quietHours: { start: qStart, end: qEnd },
        quietHoursStart: qStart,
        quietHoursEnd: qEnd,
        categories: {
          workout: Boolean(settings.categories.workout),
          nutrition: Boolean(settings.categories.nutrition),
          hydration: Boolean(settings.categories.hydration),
          motivation: Boolean(settings.categories.motivation),
          progress: Boolean(settings.categories.progress),
          cardio: Boolean(settings.categories.cardio),
          announcements: settings.categories.announcements !== false
        },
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
  let isNew = true;
  try {
    const existing = localStorage.getItem(TOKEN_HASH_KEY);
    if (existing === tokenHash) isNew = false;
  } catch {}

  const payload: Record<string, unknown> = {
    userId: uid,
    token,
    platform: isIOSDevice() ? "ios_pwa" : "web",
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

export async function enableWebPushForUser(uid: string): Promise<EnablePushResult> {
  if (!uid) {
    return { ok: false, reason: "error", message: "Sign in to enable notifications." };
  }

  if (needsIOSHomeScreenForPush()) {
    return {
      ok: false,
      reason: "needs_ios_install",
      message: "Install AlexFitnessHub to your Home Screen first to enable iPhone notifications."
    };
  }

  if (!isPushApiSupported()) {
    return {
      ok: false,
      reason: "unsupported",
      message: "Push notifications are not supported in this browser."
    };
  }

  const vapidKey = getVapidKey();
  if (!vapidKey) {
    return {
      ok: false,
      reason: "missing_vapid",
      message: "Push key (VITE_FIREBASE_VAPID_KEY) is not configured yet."
    };
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      return {
        ok: false,
        reason: "permission_denied",
        message: "Notifications are blocked in your browser settings."
      };
    }

    const { isSupported, getMessaging, getToken } = await import("firebase/messaging");
    const supported = await isSupported().catch(() => false);
    if (!supported || !app) {
      return {
        ok: false,
        reason: "unsupported",
        message: "Push messaging is not supported on this device."
      };
    }

    const registration = await navigator.serviceWorker.register(FCM_SW_URL, {
      scope: FCM_SW_SCOPE
    });
    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey,
      serviceWorkerRegistration: registration
    });

    if (!token) {
      return {
        ok: false,
        reason: "error",
        message: "Could not register this device for notifications. Try again."
      };
    }

    const tokenHash = await upsertDeviceToken(uid, token);
    return { ok: true, tokenHash };
  } catch (err) {
    logFirebaseError("firestore", "write", "user_device_tokens", err);
    return {
      ok: false,
      reason: "error",
      message: "Could not turn on notifications right now. Please try again."
    };
  }
}

/**
 * Silently refreshes the FCM device token on app open when the user already
 * granted browser permission and opted in (never triggers a permission prompt).
 */
export async function refreshDevicePushTokenIfGranted(uid: string): Promise<void> {
  if (!uid || !db || !app) return;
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

    const registration = await navigator.serviceWorker.register(FCM_SW_URL, {
      scope: FCM_SW_SCOPE
    });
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
    const { isSupported, getMessaging, deleteToken } = await import("firebase/messaging");
    if (app && (await isSupported().catch(() => false))) {
      const messaging = getMessaging(app);
      await deleteToken(messaging).catch(() => {});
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
  onPayload: (payload: { title: string; body: string; url?: string }) => void
): Promise<() => void> {
  if (typeof window === "undefined" || !app || !isPushApiSupported()) {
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
      const title = msg.notification?.title || msg.data?.title || "AlexFitnessHub";
      const body = msg.notification?.body || msg.data?.body || "";
      const url = msg.data?.url;
      onPayload({ title, body, url });
    });
  } catch {
    return () => {};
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
