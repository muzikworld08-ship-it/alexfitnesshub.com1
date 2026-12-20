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
import { app, db, logFirebaseError } from "../lib/firebase";
import { isCapacitorNative } from "../platform/apiClient";
import { isIOSDevice, isStandalonePWA } from "../utils/iosCompat";

export interface NotificationCategories {
  workout: boolean;
  hydration: boolean;
  nutrition: boolean;
  announcements: boolean;
}

export interface UserNotificationSettings {
  userId: string;
  enabled: boolean;
  preferredTime: string; // HH:mm (24h)
  timezone: string;
  quietHoursStart: string; // HH:mm
  quietHoursEnd: string; // HH:mm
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
  read?: boolean;
  readAt?: string | null;
  status?: string;
  createdAt?: unknown;
}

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

export function getDefaultNotificationSettings(userId: string): UserNotificationSettings {
  return {
    userId,
    enabled: false,
    preferredTime: "07:30",
    timezone: detectLocalTimezone(),
    quietHoursStart: "22:00",
    quietHoursEnd: "06:30",
    categories: {
      workout: true,
      hydration: true,
      nutrition: true,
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
    return {
      userId: uid,
      enabled: Boolean(data.enabled),
      preferredTime:
        typeof data.preferredTime === "string" && /^\d{2}:\d{2}$/.test(data.preferredTime)
          ? data.preferredTime
          : fallback.preferredTime,
      timezone:
        typeof data.timezone === "string" && data.timezone.trim()
          ? data.timezone
          : fallback.timezone,
      quietHoursStart:
        typeof data.quietHoursStart === "string" && /^\d{2}:\d{2}$/.test(data.quietHoursStart)
          ? data.quietHoursStart
          : fallback.quietHoursStart,
      quietHoursEnd:
        typeof data.quietHoursEnd === "string" && /^\d{2}:\d{2}$/.test(data.quietHoursEnd)
          ? data.quietHoursEnd
          : fallback.quietHoursEnd,
      categories: {
        workout: data.categories?.workout !== false,
        hydration: data.categories?.hydration !== false,
        nutrition: data.categories?.nutrition !== false,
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
  try {
    await setDoc(
      doc(db, "user_notification_settings", settings.userId),
      {
        userId: settings.userId,
        enabled: Boolean(settings.enabled),
        preferredTime: settings.preferredTime,
        timezone: settings.timezone || detectLocalTimezone(),
        quietHoursStart: settings.quietHoursStart,
        quietHoursEnd: settings.quietHoursEnd,
        categories: {
          workout: Boolean(settings.categories.workout),
          hydration: Boolean(settings.categories.hydration),
          nutrition: Boolean(settings.categories.nutrition),
          announcements: Boolean(settings.categories.announcements)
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

    const tokenHash = await hashToken(token);
    await setDoc(
      doc(db, "user_device_tokens", tokenHash),
      {
        userId: uid,
        token,
        platform: isIOSDevice() ? "ios_pwa" : "web",
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 180) : "",
        timezone: detectLocalTimezone(),
        active: true,
        updatedAt: serverTimestamp()
      },
      { merge: true }
    );

    try {
      localStorage.setItem(TOKEN_HASH_KEY, tokenHash);
    } catch {}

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
  try {
    const q = query(
      collection(db, "notification_history"),
      where("userId", "==", uid),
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
  try {
    await updateDoc(doc(db, "notification_history", notifId), {
      read: true,
      readAt: new Date().toISOString()
    });
  } catch (err) {
    logFirebaseError("firestore", "update", `notification_history/${notifId}`, err);
  }
}
