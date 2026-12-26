import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import { app, auth, db } from "../lib/firebase";
import { getFirestoreDiagnostics } from "../lib/firestoreDiagnostics";
import {
  getPushPermissionStatus,
  getVapidKey,
  isPushApiSupported,
  PushPermissionState
} from "../services/fcmNotificationService";
import {
  detectNotificationEnvironment,
  NotificationEnvironmentReport
} from "./notificationEnvironment";

export interface MaskedRegisteredDevice {
  idPrefix: string;
  platform: string;
  environment: string;
  deviceName: string;
  updatedAt: string | null;
}

export interface ClientNotificationDiagnostics {
  collectedAt: string;
  environment: NotificationEnvironmentReport;
  serviceWorker: {
    supported: boolean;
    registered: boolean;
    scope: string | null;
    scriptPath: string | null;
    state:
      | "activated"
      | "activating"
      | "installing"
      | "installed"
      | "not_registered"
      | "native_container"
      | "unsupported";
    registrationCount: number;
    hasDuplicateRegistrations: boolean;
  };
  permission: {
    status: PushPermissionState;
    rawNotificationPermission: NotificationPermission | "unavailable";
  };
  firebaseInit: {
    appInitialized: boolean;
    firestoreInitialized: boolean;
    authInitialized: boolean;
    projectId: string | null;
    databaseId: string | null;
  };
  fcmConfig: {
    browserSupported: boolean;
    senderIdConfigured: boolean;
    appIdConfigured: boolean;
    swMessagingScript: string;
  };
  vapidConfig: {
    configured: boolean;
    validFormat: boolean;
    envVarName: "VITE_FIREBASE_VAPID_KEY";
  };
  pushToken: {
    localHashRecorded: boolean;
    localHashPrefix: string | null;
    firestoreActiveDevices: number;
    devices: MaskedRegisteredDevice[];
  };
  firestoreSync: {
    diagnosticsState: "healthy" | "quota" | "error";
    settingsDocExists: boolean;
    pushEnabled: boolean;
    timezone: string | null;
    preferredTime: string | null;
    enabledCategoriesCount: number;
    lastError: string | null;
  };
  historyFallback: {
    lastSuccess: {
      title: string;
      category: string;
      delivered: number;
      status: string;
      createdAt: string | null;
    } | null;
    recentErrors: Array<{
      at: string | null;
      source: string;
      code: string;
      message: string;
    }>;
  };
  clientErrors: string[];
}

export function isValidVapidPublicKeyFormat(key: string): boolean {
  const trimmed = String(key || "").trim();
  if (!trimmed) return false;
  // Standard Web Push P-256 uncompressed public key in URL-safe base64 is ~87 chars (accept 65-120)
  return /^[A-Za-z0-9_-]{65,120}$/.test(trimmed);
}

export function maskIdentifier(value: string, visibleChars = 6): string {
  const clean = String(value || "").trim();
  if (!clean) return "";
  if (clean.length <= visibleChars) return `${clean.slice(0, 2)}***`;
  return `${clean.slice(0, visibleChars)}…`;
}

function toIsoStringSafe(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (typeof (value as { toDate?: () => Date }).toDate === "function") {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return null;
    }
  }
  return null;
}

export async function collectClientNotificationDiagnostics(
  adminUid?: string | null
): Promise<ClientNotificationDiagnostics> {
  const env = detectNotificationEnvironment();
  const clientErrors: string[] = [];

  // 1. Service worker inspection
  let swSupported = false;
  let swRegistered = false;
  let swScope: string | null = null;
  let swScriptPath: string | null = null;
  let swState: ClientNotificationDiagnostics["serviceWorker"]["state"] = "unsupported";
  let registrationCount = 0;

  if (env.isCapacitor) {
    swState = "native_container";
  } else if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    swSupported = true;
    try {
      const [rootReg, allRegs] = await Promise.all([
        navigator.serviceWorker.getRegistration("/"),
        navigator.serviceWorker.getRegistrations()
      ]);
      registrationCount = allRegs.length;
      const targetReg = rootReg || allRegs[0];
      if (targetReg) {
        swRegistered = true;
        try {
          swScope = new URL(targetReg.scope).pathname;
        } catch {
          swScope = targetReg.scope;
        }
        const worker = targetReg.active || targetReg.waiting || targetReg.installing;
        if (worker) {
          try {
            swScriptPath = new URL(worker.scriptURL).pathname;
          } catch {
            swScriptPath = worker.scriptURL;
          }
          swState = worker.state as ClientNotificationDiagnostics["serviceWorker"]["state"];
        } else {
          swState = "not_registered";
        }
      } else {
        swState = "not_registered";
        clientErrors.push("Service worker /service-worker.js is not registered yet at scope /.");
      }
    } catch (err: any) {
      swState = "not_registered";
      clientErrors.push(err?.message || "Failed to inspect Service Worker registrations.");
    }
  } else {
    clientErrors.push("Service Worker API is unavailable in this environment.");
  }

  // 2. Notification permission
  const permStatus = getPushPermissionStatus();
  const rawBrowserPermission: NotificationPermission | "unavailable" =
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unavailable";
  if (permStatus === "denied") {
    clientErrors.push("Browser notification permission is currently denied.");
  }

  // 3. Firebase client initialization (public identifiers only)
  const firebaseInit = {
    appInitialized: Boolean(app),
    firestoreInitialized: Boolean(db),
    authInitialized: Boolean(auth),
    projectId: firebaseConfig.projectId || null,
    databaseId: firebaseConfig.firestoreDatabaseId || "(default)"
  };
  if (!app || !db || !auth) {
    clientErrors.push("Firebase client SDK is not fully initialized.");
  }

  // 4. FCM support check
  let browserFcmSupported = false;
  if (typeof window !== "undefined" && isPushApiSupported()) {
    try {
      const { isSupported } = await import("firebase/messaging");
      browserFcmSupported = await isSupported().catch(() => false);
    } catch {
      browserFcmSupported = false;
    }
  }

  // 5. VAPID public key presence & format (never expose raw value)
  const rawVapid = getVapidKey();
  const vapidConfigured = Boolean(rawVapid);
  const vapidValidFormat = isValidVapidPublicKeyFormat(rawVapid);
  if (!vapidConfigured) {
    clientErrors.push("VITE_FIREBASE_VAPID_KEY is missing in client build configuration.");
  } else if (!vapidValidFormat) {
    clientErrors.push("VITE_FIREBASE_VAPID_KEY is present but does not match expected URL-safe base64 format.");
  }

  // 6 & 7. Token & Firestore sync inspection (non-secret metadata only)
  let localHashPrefix: string | null = null;
  try {
    const rawHash = typeof localStorage !== "undefined" ? localStorage.getItem("afh_fcm_token_hash") : null;
    if (rawHash) localHashPrefix = maskIdentifier(rawHash, 8);
  } catch {}

  const fsDiag = getFirestoreDiagnostics();
  let settingsDocExists = false;
  let pushEnabled = false;
  let timezone: string | null = null;
  let preferredTime: string | null = null;
  let enabledCategoriesCount = 0;
  let firestoreLastError: string | null = fsDiag.errorMessage || null;
  const devices: MaskedRegisteredDevice[] = [];
  let lastSuccess: ClientNotificationDiagnostics["historyFallback"]["lastSuccess"] = null;
  const recentErrors: ClientNotificationDiagnostics["historyFallback"]["recentErrors"] = [];

  if (db && adminUid) {
    try {
      const settingsSnap = await getDoc(doc(db, "user_notification_settings", adminUid));
      if (settingsSnap.exists()) {
        settingsDocExists = true;
        const data = settingsSnap.data() || {};
        pushEnabled = Boolean(typeof data.pushEnabled === "boolean" ? data.pushEnabled : data.enabled);
        timezone = typeof data.timezone === "string" ? data.timezone : null;
        preferredTime = typeof data.preferredTime === "string" ? data.preferredTime : null;
        const cats = data.categories || {};
        const keys = ["hydration", "workout", "nutrition", "cardio", "dailyHabit", "challenge", "progress"];
        enabledCategoriesCount = keys.filter((k) =>
          k === "dailyHabit" ? (cats.dailyHabit ?? cats.motivation) !== false : cats[k] !== false
        ).length;
      }
    } catch (err: any) {
      firestoreLastError = err?.message || "Failed to read user_notification_settings";
      clientErrors.push(firestoreLastError);
    }

    try {
      const seenIds = new Set<string>();
      for (const activeField of ["isActive", "active"] as const) {
        const tokSnap = await getDocs(
          query(
            collection(db, "user_device_tokens"),
            where("userId", "==", adminUid),
            where(activeField, "==", true),
            limit(20)
          )
        );
        tokSnap.docs.forEach((d) => {
          if (seenIds.has(d.id)) return;
          seenIds.add(d.id);
          const data = d.data() || {};
          devices.push({
            idPrefix: maskIdentifier(d.id, 8),
            platform: String(data.platform || "web"),
            environment: String(data.environment || "browser"),
            deviceName: String(data.deviceName || "Registered Device"),
            updatedAt: toIsoStringSafe(data.updatedAt || data.lastUpdated)
          });
        });
      }
    } catch (err: any) {
      clientErrors.push(err?.message || "Could not verify device token status in Firestore.");
    }

    try {
      const histSnap = await getDocs(
        query(
          collection(db, "notification_history"),
          where("userId", "==", adminUid),
          orderBy("createdAt", "desc"),
          limit(20)
        )
      );
      histSnap.docs.forEach((d) => {
        const data = d.data() || {};
        const delivered = Number(data.delivered || 0);
        const failed = Number(data.failed || 0);
        const status = String(data.status || "");
        const createdAt = toIsoStringSafe(data.createdAt);

        if (!lastSuccess && (delivered > 0 || status === "delivered" || status === "sent")) {
          lastSuccess = {
            title: String(data.title || "Notification"),
            category: String(data.category || data.type || "general"),
            delivered,
            status: status || "delivered",
            createdAt
          };
        }

        if (failed > 0 || status === "failed" || status === "no_tokens") {
          recentErrors.push({
            at: createdAt,
            source: "notification_history",
            code: status || "failed",
            message: `${String(data.title || "Notification")}: ${status === "no_tokens" ? "No active device token" : `${failed} delivery failure(s)`}`
          });
        }
      });
    } catch {
      // Non-fatal; admin backend endpoint provides global history when Admin SDK is configured
    }
  }

  return {
    collectedAt: new Date().toISOString(),
    environment: env,
    serviceWorker: {
      supported: swSupported,
      registered: swRegistered,
      scope: swScope,
      scriptPath: swScriptPath,
      state: swState,
      registrationCount,
      hasDuplicateRegistrations: registrationCount > 1
    },
    permission: {
      status: permStatus,
      rawNotificationPermission: rawBrowserPermission
    },
    firebaseInit,
    fcmConfig: {
      browserSupported: browserFcmSupported,
      senderIdConfigured: Boolean(firebaseConfig.messagingSenderId),
      appIdConfigured: Boolean(firebaseConfig.appId),
      swMessagingScript: "/service-worker.js"
    },
    vapidConfig: {
      configured: vapidConfigured,
      validFormat: vapidValidFormat,
      envVarName: "VITE_FIREBASE_VAPID_KEY"
    },
    pushToken: {
      localHashRecorded: Boolean(localHashPrefix),
      localHashPrefix,
      firestoreActiveDevices: devices.length,
      devices
    },
    firestoreSync: {
      diagnosticsState: fsDiag.state,
      settingsDocExists,
      pushEnabled,
      timezone,
      preferredTime,
      enabledCategoriesCount,
      lastError: firestoreLastError
    },
    historyFallback: {
      lastSuccess,
      recentErrors
    },
    clientErrors
  };
}
