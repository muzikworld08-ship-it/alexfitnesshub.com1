import { isCapacitorNative, getNativePlatform } from "../platform/apiClient";
import { isIOSDevice, isStandalonePWA } from "./iosCompat";

export type NotificationRuntimeEnvironment =
  | "capacitor_android"
  | "capacitor_ios"
  | "pwa_standalone_android"
  | "pwa_standalone_ios"
  | "pwa_standalone_desktop"
  | "ios_safari_tab"
  | "ios_webview_unsupported"
  | "android_webview"
  | "browser";

export type NotificationPlatformTag =
  | "capacitor_android"
  | "capacitor_ios"
  | "android_pwa"
  | "ios_pwa"
  | "desktop_pwa"
  | "android_webview"
  | "ios_webview"
  | "desktop_web"
  | "web";

export interface NotificationEnvironmentReport {
  environment: NotificationRuntimeEnvironment;
  platformTag: NotificationPlatformTag;
  label: string;
  iosVersion: number | null;
  isIOS: boolean;
  isAndroid: boolean;
  isStandalone: boolean;
  isCapacitor: boolean;
  isWebView: boolean;
  supportsServiceWorker: boolean;
  supportsWebPush: boolean;
  supportsLocalNotifications: boolean;
  nativeRemotePushSupported: boolean;
  requiresIosHomeScreenInstall: boolean;
  missingNativeIntegration: string | null;
  permissionInstructions: {
    title: string;
    steps: string[];
  };
}

export interface EnvironmentSignals {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  isCapacitorNative?: boolean;
  capacitorPlatform?: "ios" | "android" | "web";
  isStandalone?: boolean;
  hasNotificationApi?: boolean;
  hasServiceWorker?: boolean;
  hasPushManager?: boolean;
  hasNativePushPlugin?: boolean;
}

export function parseIOSMajorMinorVersion(userAgent: string): number | null {
  const match = userAgent.match(/(?:iphone|cpu|ipad)\s+os\s+(\d+)[_.](\d+)/i);
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) return null;
  return Number(`${major}.${minor}`);
}

export function detectAndroidWebView(userAgent: string): boolean {
  const ua = userAgent.toLowerCase();
  if (!ua.includes("android")) return false;
  // Standard Android WebView marker `wv` or embedded Facebook/Instagram/Line/TikTok webviews
  if (/; wv\)|\bwv\b/.test(ua)) return true;
  if (/(fbav|fban|instagram|line\/|micromessenger|bytedancewebview|musical_ly|snapchat)/i.test(ua)) {
    return true;
  }
  return false;
}

export function detectIOSThirdPartyOrWebView(userAgent: string, isStandalone: boolean): boolean {
  if (!userAgent) return false;
  const ua = userAgent.toLowerCase();
  // Third-party iOS browsers (CriOS, FxiOS, EdgiOS, OPiOS) & in-app WebViews cannot support Apple Web Push even on iOS 16.4+
  if (/(crios|fxios|edgios|opios|fbav|fban|instagram|line\/|whatsapp|snapchat|gsa\/|duckduckgo)/i.test(ua)) {
    return true;
  }
  // If not standalone and no "safari/" token in UA on iOS -> embedded WKWebView
  if (!isStandalone && !ua.includes("safari/")) {
    return true;
  }
  return false;
}

export function getPermissionInstructionsForEnv(
  env: NotificationRuntimeEnvironment
): { title: string; steps: string[] } {
  switch (env) {
    case "pwa_standalone_ios":
      return {
        title: "Enable Notifications on iPhone / iPad",
        steps: [
          "Open the iOS Settings app.",
          "Scroll to Notifications -> ALEXFITNESSHUB (or AFH).",
          "Turn on Allow Notifications and choose Banners / Sounds."
        ]
      };
    case "ios_safari_tab":
      return {
        title: "Install ALEXFITNESSHUB on iPhone / iPad first",
        steps: [
          "Tap the Share button at the bottom of Safari.",
          "Select Add to Home Screen.",
          "Open ALEXFITNESSHUB from your Home Screen and tap Turn On Push."
        ]
      };
    case "ios_webview_unsupported":
      return {
        title: "Open in Apple Safari to enable iPhone Push",
        steps: [
          "In-app browsers and third-party iOS browsers do not support Web Push.",
          "Open this page in Apple Safari (iOS 16.4+).",
          "Tap Share -> Add to Home Screen, then launch the installed app."
        ]
      };
    case "capacitor_android":
      return {
        title: "Enable Notifications in Android App Settings",
        steps: [
          "Open Android Settings -> Apps -> ALEXFITNESSHUB.",
          "Tap Notifications.",
          "Toggle All ALEXFITNESSHUB notifications On."
        ]
      };
    case "capacitor_ios":
      return {
        title: "Enable Notifications in iOS App Settings",
        steps: [
          "Open iPhone Settings -> Notifications.",
          "Select ALEXFITNESSHUB.",
          "Turn on Allow Notifications."
        ]
      };
    case "pwa_standalone_android":
    case "browser":
      return {
        title: "Unblock Browser Notifications",
        steps: [
          "Tap the lock or site-settings icon in your browser address bar.",
          "Open Permissions -> Notifications.",
          "Switch Notifications from Block to Allow, then reload."
        ]
      };
    case "android_webview":
      return {
        title: "Open in Chrome to enable Web Push",
        steps: [
          "Embedded Android WebViews disable background Web Push.",
          "Tap the menu icon and choose Open in Chrome.",
          "Tap Install app or allow Notifications in Chrome."
        ]
      };
    case "pwa_standalone_desktop":
      return {
        title: "Allow Notifications in App Settings",
        steps: [
          "Click the menu or site-info icon in the installed app title bar.",
          "Set Notifications to Allow.",
          "Ensure OS Focus / Do Not Disturb mode is turned off."
        ]
      };
  }
}

export function detectNotificationEnvironment(
  overrides?: EnvironmentSignals
): NotificationEnvironmentReport {
  const ua =
    overrides?.userAgent ??
    (typeof navigator !== "undefined" ? navigator.userAgent || "" : "");
  const platformStr =
    overrides?.platform ??
    (typeof navigator !== "undefined" ? navigator.platform || "" : "");
  const maxTouchPoints =
    overrides?.maxTouchPoints ??
    (typeof navigator !== "undefined" ? navigator.maxTouchPoints || 0 : 0);

  const capNative =
    overrides?.isCapacitorNative ?? isCapacitorNative();
  const capPlatform =
    overrides?.capacitorPlatform ??
    (capNative ? getNativePlatform() : "web");

  const isIOS =
    capPlatform === "ios" ||
    (/iphone|ipad|ipod/i.test(ua) ||
      (platformStr === "MacIntel" && maxTouchPoints > 1)) ||
    (overrides === undefined && isIOSDevice());

  const isAndroid =
    capPlatform === "android" || /android/i.test(ua);

  const standalone =
    overrides?.isStandalone ?? isStandalonePWA();

  const iosVersion = isIOS ? parseIOSMajorMinorVersion(ua) : null;

  const hasNotificationApi =
    overrides?.hasNotificationApi ??
    (typeof window !== "undefined" && "Notification" in window);
  const hasServiceWorker =
    overrides?.hasServiceWorker ??
    (typeof navigator !== "undefined" && "serviceWorker" in navigator);
  const hasPushManager =
    overrides?.hasPushManager ??
    (typeof window !== "undefined" && "PushManager" in window);

  const hasNativePushPlugin =
    overrides?.hasNativePushPlugin ??
    Boolean(
      typeof window !== "undefined" &&
        ((window as unknown as { Capacitor?: { Plugins?: Record<string, unknown> } }).Capacitor?.Plugins
          ?.FirebaseMessaging ||
          (window as unknown as { Capacitor?: { Plugins?: Record<string, unknown> } }).Capacitor?.Plugins
            ?.PushNotifications)
    );

  // 1. Capacitor Native Containers
  if (capNative && capPlatform === "android") {
    const env: NotificationRuntimeEnvironment = "capacitor_android";
    return {
      environment: env,
      platformTag: "capacitor_android",
      label: "Android Native App",
      iosVersion: null,
      isIOS: false,
      isAndroid: true,
      isStandalone: true,
      isCapacitor: true,
      isWebView: true,
      supportsServiceWorker: false,
      supportsWebPush: false,
      supportsLocalNotifications: true,
      nativeRemotePushSupported: hasNativePushPlugin,
      requiresIosHomeScreenInstall: false,
      missingNativeIntegration: hasNativePushPlugin
        ? null
        : "Remote FCM server push in the Android Capacitor app requires @capacitor-firebase/messaging with google-services.json synced. On-device scheduled reminders use @capacitor/local-notifications.",
      permissionInstructions: getPermissionInstructionsForEnv(env)
    };
  }

  if (capNative && capPlatform === "ios") {
    const env: NotificationRuntimeEnvironment = "capacitor_ios";
    return {
      environment: env,
      platformTag: "capacitor_ios",
      label: "iOS Native App",
      iosVersion,
      isIOS: true,
      isAndroid: false,
      isStandalone: true,
      isCapacitor: true,
      isWebView: true,
      supportsServiceWorker: false,
      supportsWebPush: false,
      supportsLocalNotifications: true,
      nativeRemotePushSupported: hasNativePushPlugin,
      requiresIosHomeScreenInstall: false,
      missingNativeIntegration: hasNativePushPlugin
        ? null
        : "Remote APNs/FCM push in the iOS Capacitor app requires @capacitor-firebase/messaging, GoogleService-Info.plist, APNs key, and Push Notification capability in Xcode. On-device scheduled reminders use @capacitor/local-notifications.",
      permissionInstructions: getPermissionInstructionsForEnv(env)
    };
  }

  // 2. Non-Capacitor Android WebView
  const androidWebView = isAndroid && detectAndroidWebView(ua);
  if (androidWebView) {
    const env: NotificationRuntimeEnvironment = "android_webview";
    return {
      environment: env,
      platformTag: "android_webview",
      label: "Android In-App Browser",
      iosVersion: null,
      isIOS: false,
      isAndroid: true,
      isStandalone: false,
      isCapacitor: false,
      isWebView: true,
      supportsServiceWorker: hasServiceWorker,
      supportsWebPush: false,
      supportsLocalNotifications: false,
      nativeRemotePushSupported: false,
      requiresIosHomeScreenInstall: false,
      missingNativeIntegration:
        "Standard Android WebView blocks background Web Push subscriptions. Open ALEXFITNESSHUB in Chrome (PWA / TWA) or build with Capacitor.",
      permissionInstructions: getPermissionInstructionsForEnv(env)
    };
  }

  // 3. iOS Environments
  if (isIOS) {
    const iosUnsupportedBrowser = detectIOSThirdPartyOrWebView(ua, standalone);
    if (standalone) {
      const supportsPush =
        hasNotificationApi &&
        hasServiceWorker &&
        hasPushManager &&
        (iosVersion === null || iosVersion >= 16.4);
      const env: NotificationRuntimeEnvironment = supportsPush
        ? "pwa_standalone_ios"
        : "ios_webview_unsupported";
      return {
        environment: env,
        platformTag: supportsPush ? "ios_pwa" : "ios_webview",
        label: supportsPush ? "iPhone / iPad Home Screen App" : "iOS App (Update iOS for Push)",
        iosVersion,
        isIOS: true,
        isAndroid: false,
        isStandalone: true,
        isCapacitor: false,
        isWebView: !supportsPush,
        supportsServiceWorker: hasServiceWorker,
        supportsWebPush: supportsPush,
        supportsLocalNotifications: false,
        nativeRemotePushSupported: false,
        requiresIosHomeScreenInstall: false,
        missingNativeIntegration: supportsPush
          ? null
          : "Web Push on iPhone/iPad requires iOS 16.4 or newer opened from the Home Screen.",
        permissionInstructions: getPermissionInstructionsForEnv(env)
      };
    }

    if (iosUnsupportedBrowser) {
      const env: NotificationRuntimeEnvironment = "ios_webview_unsupported";
      return {
        environment: env,
        platformTag: "ios_webview",
        label: "iOS Embedded / Third-Party Browser",
        iosVersion,
        isIOS: true,
        isAndroid: false,
        isStandalone: false,
        isCapacitor: false,
        isWebView: true,
        supportsServiceWorker: false,
        supportsWebPush: false,
        supportsLocalNotifications: false,
        nativeRemotePushSupported: false,
        requiresIosHomeScreenInstall: true,
        missingNativeIntegration:
          "Apple restricts Web Push to Safari Home Screen web apps (iOS 16.4+). Open ALEXFITNESSHUB in Safari and tap Add to Home Screen.",
        permissionInstructions: getPermissionInstructionsForEnv(env)
      };
    }

    // Standard iOS Safari Tab
    const env: NotificationRuntimeEnvironment = "ios_safari_tab";
    return {
      environment: env,
      platformTag: "ios_pwa",
      label: "iPhone / iPad Safari",
      iosVersion,
      isIOS: true,
      isAndroid: false,
      isStandalone: false,
      isCapacitor: false,
      isWebView: false,
      supportsServiceWorker: hasServiceWorker,
      supportsWebPush: false, // Must be installed to Home Screen first on iOS
      supportsLocalNotifications: false,
      nativeRemotePushSupported: false,
      requiresIosHomeScreenInstall: true,
      missingNativeIntegration: null,
      permissionInstructions: getPermissionInstructionsForEnv(env)
    };
  }

  // 4. Standalone PWA on Android or Desktop
  const webPushReady = hasNotificationApi && hasServiceWorker && hasPushManager;
  if (standalone) {
    const env: NotificationRuntimeEnvironment = isAndroid
      ? "pwa_standalone_android"
      : "pwa_standalone_desktop";
    return {
      environment: env,
      platformTag: isAndroid ? "android_pwa" : "desktop_pwa",
      label: isAndroid ? "Android Installed PWA" : "Desktop Installed App",
      iosVersion: null,
      isIOS: false,
      isAndroid,
      isStandalone: true,
      isCapacitor: false,
      isWebView: false,
      supportsServiceWorker: hasServiceWorker,
      supportsWebPush: webPushReady,
      supportsLocalNotifications: false,
      nativeRemotePushSupported: false,
      requiresIosHomeScreenInstall: false,
      missingNativeIntegration: null,
      permissionInstructions: getPermissionInstructionsForEnv(env)
    };
  }

  // 5. Standard Desktop / Android Mobile Browser
  const env: NotificationRuntimeEnvironment = "browser";
  return {
    environment: env,
    platformTag: isAndroid ? "android_pwa" : "desktop_web",
    label: isAndroid ? "Android Mobile Browser" : "Web Browser",
    iosVersion: null,
    isIOS: false,
    isAndroid,
    isStandalone: false,
    isCapacitor: false,
    isWebView: false,
    supportsServiceWorker: hasServiceWorker,
    supportsWebPush: webPushReady,
    supportsLocalNotifications: false,
    nativeRemotePushSupported: false,
    requiresIosHomeScreenInstall: false,
    missingNativeIntegration: null,
    permissionInstructions: getPermissionInstructionsForEnv(env)
  };
}

/**
 * Resolves or creates a stable device install identifier per browser/device
 * so token refreshes update the same device slot rather than creating duplicate subscriptions.
 */
export function getOrCreateDeviceInstallId(): string {
  const KEY = "afh_device_install_id";
  try {
    const existing = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `dev_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`
        : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(KEY, generated);
    }
    return generated;
  } catch {
    return "dev_ephemeral";
  }
}

/**
 * Cross-layer duplicate reminder suppression (prevents PWA background FCM + foreground timer
 * or Capacitor LocalNotifications + client poller from firing twice on the same calendar day).
 */
export function markCategoryReminderDispatched(category: string, dateKey: string): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(`afh_dispatched_${category}_${dateKey}`, String(Date.now()));
  } catch {}
}

export function wasCategoryReminderDispatched(category: string, dateKey: string): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    return Boolean(localStorage.getItem(`afh_dispatched_${category}_${dateKey}`));
  } catch {
    return false;
  }
}
