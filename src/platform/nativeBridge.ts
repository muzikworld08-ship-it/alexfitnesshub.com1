import { App as CapApp } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { LocalNotifications } from "@capacitor/local-notifications";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import { resolveViewFromPath } from "../constants/routes";
import { isCapacitorNative, getNativePlatform } from "./apiClient";
import {
  NOTIFICATION_CLICK_NAV_EVENT,
  syncNativeNotificationPermission
} from "../utils/pushNotificationService";
import {
  DARK_THEME_COLOR,
  LIGHT_THEME_COLOR,
  getStoredThemePreference,
  resolveTheme
} from "../utils/themeManager";

let bridgeInitialized = false;

/**
 * Initializes native Capacitor listeners (StatusBar, SplashScreen, Android back button,
 * LocalNotifications click routing, and Deep Link / Universal Link routing).
 * Safely no-ops on Web / PWA.
 */
export async function initializeNativeBridge(): Promise<void> {
  if (bridgeInitialized || !isCapacitorNative()) return;
  bridgeInitialized = true;

  const platform = getNativePlatform();

  // 1. Align native status bar with active ALEXFITNESSHUB theme header color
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

  // 4. Deep Link & Payment Callback handler (e.g. alexfitnesshub://payment/success?reference=...)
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

  // 5. Local Notification tap handling & permission cache sync
  try {
    void syncNativeNotificationPermission();
    await LocalNotifications.addListener("localNotificationActionPerformed", (event) => {
      const extra = event?.notification?.extra || {};
      window.dispatchEvent(
        new CustomEvent(NOTIFICATION_CLICK_NAV_EVENT, { detail: extra })
      );
    });
  } catch {}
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
      await Browser.open({ url: parsed.toString(), toolbarColor: "#FFFFFF" });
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
