import { App as CapApp } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Device } from "@capacitor/device";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { Keyboard } from "@capacitor/keyboard";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Network } from "@capacitor/network";
import { Preferences } from "@capacitor/preferences";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import { FirebaseMessaging } from "@capacitor-firebase/messaging";
import { resolveViewFromPath } from "../constants/routes";
import { isCapacitorNative, getNativePlatform } from "./apiClient";
import {
  NOTIFICATION_CLICK_NAV_EVENT,
  ensureNativeNotificationChannel,
  syncNativeNotificationPermission
} from "../utils/pushNotificationService";
import {
  DARK_THEME_COLOR,
  LIGHT_THEME_COLOR,
  getStoredThemePreference,
  resolveTheme
} from "../utils/themeManager";

export const NETWORK_STATUS_EVENT = "afh:network-status";
export const APP_STATE_CHANGE_EVENT = "afh:app-state-change";
export const FCM_TOKEN_RECEIVED_EVENT = "afh:fcm-token-received";
export const FCM_FOREGROUND_MESSAGE_EVENT = "afh:fcm-foreground-message";

let bridgeInitialized = false;

async function syncStatusBarTheme(platform: "ios" | "android" | "web"): Promise<void> {
  try {
    const resolvedTheme = resolveTheme(getStoredThemePreference());
    const statusColor = resolvedTheme === "dark" ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
    await StatusBar.setStyle({
      style: resolvedTheme === "dark" ? Style.Dark : Style.Light
    });
    if (platform === "android") {
      await StatusBar.setBackgroundColor({ color: statusColor });
    }
  } catch {
    // Ignore on unsupported runtimes
  }
}

/**
 * Initializes native Capacitor listeners (StatusBar, SplashScreen, Android back button,
 * Network connectivity, Keyboard height, App lifecycle, LocalNotifications & FCM remote push
 * click/token routing, and Deep Link / Universal Link routing).
 * Safely no-ops on Web / PWA.
 */
export async function initializeNativeBridge(): Promise<void> {
  if (bridgeInitialized || !isCapacitorNative()) return;
  bridgeInitialized = true;

  const platform = getNativePlatform();

  // 1. Align native status bar with active ALEXFITNESSHUB theme header color
  await syncStatusBarTheme(platform);

  // 2. Dismiss splash screen once React boots
  try {
    await SplashScreen.hide();
  } catch {
    // Ignore
  }

  // 3. Hardware Android back button dispatches unified back handler so sheets, viewStack, and double-back exit work identically
  if (platform === "android") {
    try {
      await CapApp.addListener("backButton", ({ canGoBack }) => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("afh:hardware-back", { detail: { canGoBack } })
          );
        }
      });
    } catch {}
  }

  // 4. App lifecycle (foreground/background transitions)
  try {
    await CapApp.addListener("appStateChange", ({ isActive }) => {
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(APP_STATE_CHANGE_EVENT, { detail: { isActive } })
        );
      }
      if (isActive) {
        void syncStatusBarTheme(platform);
        void syncNativeNotificationPermission();
      }
    });
  } catch {}

  // 5. Network connectivity tracking
  try {
    const initialStatus = await Network.getStatus();
    if (typeof document !== "undefined") {
      document.documentElement.dataset.networkStatus = initialStatus.connected ? "online" : "offline";
    }
    await Network.addListener("networkStatusChange", (status) => {
      if (typeof document !== "undefined") {
        document.documentElement.dataset.networkStatus = status.connected ? "online" : "offline";
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(NETWORK_STATUS_EVENT, {
            detail: { connected: status.connected, connectionType: status.connectionType }
          })
        );
      }
    });
  } catch {}

  // 6. Native keyboard visibility & height CSS variable for clean safe-area input padding
  try {
    await Keyboard.addListener("keyboardWillShow", (info) => {
      if (typeof document !== "undefined") {
        document.documentElement.dataset.keyboardOpen = "true";
        document.documentElement.style.setProperty(
          "--afh-keyboard-height",
          `${Math.max(0, Math.round(info.keyboardHeight || 0))}px`
        );
      }
    });
    await Keyboard.addListener("keyboardDidHide", () => {
      if (typeof document !== "undefined") {
        document.documentElement.dataset.keyboardOpen = "false";
        document.documentElement.style.setProperty("--afh-keyboard-height", "0px");
      }
    });
  } catch {}

  // 7. Deep Link & Payment Callback handler (e.g. alexfitnesshub://payment/success?reference=...)
  try {
    await CapApp.addListener("appUrlOpen", ({ url }) => {
      if (!url) return;
      try {
        const parsed = new URL(url);
        let routePath = parsed.pathname || "/";
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          // Custom scheme URL like alexfitnesshub://payment/success puts "payment" in host
          const combined = `/${parsed.host || ""}${parsed.pathname || ""}`.replace(/\/+/g, "/");
          routePath = combined || "/";
        }

        const resolvedView = resolveViewFromPath(routePath);
        const search = parsed.search || "";
        window.history.replaceState({ view: resolvedView }, "", `${routePath}${search}`);
        window.dispatchEvent(new CustomEvent("fit-navigate-view", { detail: resolvedView }));
      } catch (err) {
        console.warn("[NativeBridge] Failed to parse deep link URL:", err);
      }
    });
  } catch {}

  // 8. Local Notification tap handling & permission cache sync
  try {
    await ensureNativeNotificationChannel();
    void syncNativeNotificationPermission();
    await LocalNotifications.addListener("localNotificationActionPerformed", (event) => {
      const extra = event?.notification?.extra || {};
      window.dispatchEvent(
        new CustomEvent(NOTIFICATION_CLICK_NAV_EVENT, { detail: extra })
      );
    });
  } catch {}

  // 9. Firebase Cloud Messaging (FCM) native listeners (token rotation, foreground delivery, tap routing)
  try {
    await FirebaseMessaging.addListener("tokenReceived", (event) => {
      if (event?.token && typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(FCM_TOKEN_RECEIVED_EVENT, { detail: { token: event.token } })
        );
      }
    });

    await FirebaseMessaging.addListener("notificationReceived", (event) => {
      const notif = event?.notification;
      const data = (notif?.data || {}) as Record<string, any>;
      const title = notif?.title || data.title || "ALEXFITNESSHUB";
      const body = notif?.body || data.body || "";
      const url = typeof data.url === "string" ? data.url : undefined;
      const category = typeof data.category === "string" ? data.category : undefined;
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(FCM_FOREGROUND_MESSAGE_EVENT, {
            detail: { title, body, url, category }
          })
        );
      }
    });

    await FirebaseMessaging.addListener("notificationActionPerformed", (event) => {
      const data = (event?.notification?.data || {}) as Record<string, any>;
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(NOTIFICATION_CLICK_NAV_EVENT, { detail: data })
        );
      }
    });
  } catch {
    // Non-fatal if native Firebase config (google-services.json / GoogleService-Info.plist) is not yet attached
  }
}

/**
 * Triggers light native haptic feedback on workout actions; safe no-op on Web.
 */
export async function triggerHaptic(level: "light" | "medium" | "heavy" = "light"): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    const style =
      level === "heavy"
        ? ImpactStyle.Heavy
        : level === "medium"
          ? ImpactStyle.Medium
          : ImpactStyle.Light;
    await Haptics.impact({ style });
  } catch {
    // Ignore unsupported devices
  }
}

/**
 * Opens an external checkout or support link using Capacitor's native SFSafariViewController / Chrome Custom Tabs
 * on native devices, or standard navigation on web.
 */
export async function openExternalUrl(url: string): Promise<void> {
  if (!url) return;
  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return;
    if (isCapacitorNative()) {
      await Browser.open({ url: parsed.toString(), toolbarColor: "#080808" });
      return;
    }
    window.location.assign(parsed.toString());
  } catch {
    // Ignore invalid URLs
  }
}

export async function exitCapacitorApp(): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    await CapApp.exitApp();
  } catch {
    // Ignore on unsupported runtimes
  }
}

/**
 * Returns non-sensitive device platform metadata via @capacitor/device (safe fallback on web).
 */
export async function getNativeDeviceSummary(): Promise<{
  platform: "ios" | "android" | "web";
  model: string;
  osVersion: string;
  manufacturer?: string;
  isVirtual?: boolean;
}> {
  if (!isCapacitorNative()) {
    return {
      platform: "web",
      model: typeof navigator !== "undefined" ? navigator.platform || "Browser" : "Browser",
      osVersion: ""
    };
  }
  try {
    const info = await Device.getInfo();
    return {
      platform: info.platform,
      model: info.model,
      osVersion: info.osVersion,
      manufacturer: info.manufacturer,
      isVirtual: info.isVirtual
    };
  } catch {
    return {
      platform: getNativePlatform(),
      model: "Native Device",
      osVersion: ""
    };
  }
}

/**
 * Persistent native key-value helpers backed by @capacitor/preferences (SharedPreferences / UserDefaults)
 * with transparent localStorage fallback on Web/PWA.
 */
export async function nativeStorageGet(key: string): Promise<string | null> {
  if (!isCapacitorNative()) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  try {
    const { value } = await Preferences.get({ key });
    return value;
  } catch {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }
}

export async function nativeStorageSet(key: string, value: string): Promise<void> {
  if (!isCapacitorNative()) {
    try {
      localStorage.setItem(key, value);
    } catch {}
    return;
  }
  try {
    await Preferences.set({ key, value });
  } catch {
    try {
      localStorage.setItem(key, value);
    } catch {}
  }
}

export async function nativeStorageRemove(key: string): Promise<void> {
  if (!isCapacitorNative()) {
    try {
      localStorage.removeItem(key);
    } catch {}
    return;
  }
  try {
    await Preferences.remove({ key });
  } catch {
    try {
      localStorage.removeItem(key);
    } catch {}
  }
}

