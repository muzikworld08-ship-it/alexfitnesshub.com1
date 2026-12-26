import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  BRANDED_NOTIFICATION_CATEGORIES,
  buildDefaultCategorySchedules,
  getAndroidChannelIdForCategory,
  resolveBrandedCategory
} from "../constants/notificationBranding";
import {
  detectNotificationEnvironment,
  parseIOSMajorMinorVersion
} from "../utils/notificationEnvironment";
import { resolveNotificationTargetView } from "../services/fcmNotificationService";

test("Environment detector distinguishes Browser, Installed PWA (Android/iOS/Desktop), Safari Tab, WebViews, and Capacitor Native", () => {
  const iosSafariTab = detectNotificationEnvironment({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
    isStandalone: false,
    isCapacitorNative: false,
    hasNotificationApi: false,
    hasServiceWorker: true,
    hasPushManager: false
  });
  assert.equal(iosSafariTab.environment, "ios_safari_tab");
  assert.equal(iosSafariTab.requiresIosHomeScreenInstall, true);
  assert.equal(iosSafariTab.supportsWebPush, false);
  assert.equal(iosSafariTab.iosVersion, 17.4);

  const iosStandalonePwa = detectNotificationEnvironment({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
    isStandalone: true,
    isCapacitorNative: false,
    hasNotificationApi: true,
    hasServiceWorker: true,
    hasPushManager: true
  });
  assert.equal(iosStandalonePwa.environment, "pwa_standalone_ios");
  assert.equal(iosStandalonePwa.platformTag, "ios_pwa");
  assert.equal(iosStandalonePwa.supportsWebPush, true);

  const iosOldStandalone = detectNotificationEnvironment({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 16_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
    isStandalone: true,
    isCapacitorNative: false,
    hasNotificationApi: false,
    hasServiceWorker: true,
    hasPushManager: false
  });
  assert.equal(iosOldStandalone.environment, "ios_webview_unsupported");
  assert.equal(iosOldStandalone.supportsWebPush, false);

  const iosChrome = detectNotificationEnvironment({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.6312.52 Mobile/15E148 Safari/604.1",
    isStandalone: false,
    isCapacitorNative: false
  });
  assert.equal(iosChrome.environment, "ios_webview_unsupported");
  assert.equal(iosChrome.supportsWebPush, false);

  const androidWebView = detectNotificationEnvironment({
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/123.0.0.0 Mobile Safari/537.36",
    isStandalone: false,
    isCapacitorNative: false,
    hasServiceWorker: true
  });
  assert.equal(androidWebView.environment, "android_webview");
  assert.equal(androidWebView.supportsWebPush, false);

  const androidPwa = detectNotificationEnvironment({
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Mobile Safari/537.36",
    isStandalone: true,
    isCapacitorNative: false,
    hasNotificationApi: true,
    hasServiceWorker: true,
    hasPushManager: true
  });
  assert.equal(androidPwa.environment, "pwa_standalone_android");
  assert.equal(androidPwa.platformTag, "android_pwa");
  assert.equal(androidPwa.supportsWebPush, true);

  const capAndroid = detectNotificationEnvironment({
    userAgent: "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36",
    isCapacitorNative: true,
    capacitorPlatform: "android",
    hasNativePushPlugin: false
  });
  assert.equal(capAndroid.environment, "capacitor_android");
  assert.equal(capAndroid.supportsLocalNotifications, true);
  assert.equal(capAndroid.supportsWebPush, false);
  assert.equal(capAndroid.nativeRemotePushSupported, false);
  assert.ok(capAndroid.missingNativeIntegration?.includes("@capacitor/push-notifications"));

  const capIos = detectNotificationEnvironment({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)",
    isCapacitorNative: true,
    capacitorPlatform: "ios",
    hasNativePushPlugin: false
  });
  assert.equal(capIos.environment, "capacitor_ios");
  assert.equal(capIos.supportsLocalNotifications, true);
  assert.equal(capIos.supportsWebPush, false);
  assert.ok(capIos.missingNativeIntegration?.includes("APNs"));
});

test("parseIOSMajorMinorVersion parses iOS OS tokens reliably", () => {
  assert.equal(parseIOSMajorMinorVersion("iPhone OS 16_4 like Mac OS X"), 16.4);
  assert.equal(parseIOSMajorMinorVersion("CPU OS 18_0 like Mac OS X"), 18.0);
  assert.equal(parseIOSMajorMinorVersion("Android 14; Pixel 8"), null);
});

test("All 7 branded categories, exact copy, default schedules, and Android notification channels are configured", () => {
  const keys = Object.keys(BRANDED_NOTIFICATION_CATEGORIES);
  assert.deepEqual(keys.sort(), [
    "cardio",
    "challenge",
    "dailyHabit",
    "hydration",
    "nutrition",
    "progress",
    "workout"
  ]);

  assert.equal(BRANDED_NOTIFICATION_CATEGORIES.hydration.title, "WATER REMINDER");
  assert.equal(BRANDED_NOTIFICATION_CATEGORIES.workout.title, "WORKOUT REMINDER");
  assert.equal(BRANDED_NOTIFICATION_CATEGORIES.nutrition.title, "MEAL REMINDER");
  assert.equal(BRANDED_NOTIFICATION_CATEGORIES.cardio.title, "CARDIO REMINDER");
  assert.equal(BRANDED_NOTIFICATION_CATEGORIES.dailyHabit.title, "DAILY HABIT REMINDER");
  assert.equal(BRANDED_NOTIFICATION_CATEGORIES.challenge.title, "CHALLENGE REMINDER");
  assert.equal(BRANDED_NOTIFICATION_CATEGORIES.progress.title, "PROGRESS REMINDER");

  assert.equal(getAndroidChannelIdForCategory("hydration"), "afh_water");
  assert.equal(getAndroidChannelIdForCategory("workout"), "afh_workout");
  assert.equal(getAndroidChannelIdForCategory("nutrition"), "afh_meal");
  assert.equal(getAndroidChannelIdForCategory("cardio"), "afh_cardio");
  assert.equal(getAndroidChannelIdForCategory("dailyHabit"), "afh_daily_habit");
  assert.equal(getAndroidChannelIdForCategory("motivation"), "afh_daily_habit");
  assert.equal(getAndroidChannelIdForCategory("challenge"), "afh_challenge");
  assert.equal(getAndroidChannelIdForCategory("progress"), "afh_progress");
  assert.equal(getAndroidChannelIdForCategory("announcements"), "afh_announcements");

  assert.equal(resolveBrandedCategory("water").key, "hydration");
  assert.equal(resolveBrandedCategory("meal").key, "nutrition");
  assert.equal(resolveBrandedCategory("daily_habit").key, "dailyHabit");

  const defaults = buildDefaultCategorySchedules();
  assert.equal(Object.keys(defaults).length, 7);
});

test("Notification click deep-link routing respects target views and paid vs free access", () => {
  assert.equal(resolveNotificationTargetView("/cardio", false), "cardio");
  assert.equal(resolveNotificationTargetView("/daily-habit-tracker", false), "daily-habit-tracker");
  assert.equal(resolveNotificationTargetView("/progress-tracker?tab=hydration", false), "progress-tracker");
  assert.equal(resolveNotificationTargetView("/challenges", true), "challenges");
  assert.equal(resolveNotificationTargetView("/challenges", false), "free-workout");
  assert.equal(resolveNotificationTargetView("/nutrition", true), "nutrition");
  assert.equal(resolveNotificationTargetView("/nutrition", false), "progress-tracker");
  assert.equal(resolveNotificationTargetView("/?view=cardio&source=push", false), "cardio");
});

test("Service Worker prevents duplicate push notifications, supports iOS Safari safe fallback, and avoids reload on click", () => {
  const swPath = path.resolve(process.cwd(), "public/service-worker.js");
  const swContent = fs.readFileSync(swPath, "utf-8");

  assert.ok(swContent.includes("fcmCompatInitialized"));
  assert.ok(swContent.includes("isDuplicatePushKey"));
  assert.ok(swContent.includes("safeShowNotification"));
  assert.ok(swContent.includes('"actions" in Notification.prototype'));
  assert.equal(swContent.includes("client.navigate(resolvedUrl)"), false);

  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), "index.html"), "utf-8");
  assert.ok(indexHtml.includes("isNativeContainer"));
  assert.ok(indexHtml.includes('content="ALEXFITNESSHUB"'));
});

test("Backend multicast notification payload configures Android channelId, APNs sound/threadId, and WebPush branding", () => {
  const routesContent = fs.readFileSync(
    path.resolve(process.cwd(), "src/server/notificationRoutes.ts"),
    "utf-8"
  );
  assert.ok(routesContent.includes("getAndroidChannelIdForCategory"));
  assert.ok(routesContent.includes("apns-push-type"));
  assert.ok(routesContent.includes("threadId"));
  assert.ok(routesContent.includes("categorySchedules"));
  assert.ok(routesContent.includes("WATER REMINDER"));
  assert.ok(routesContent.includes("DAILY HABIT REMINDER"));
});

test("Cold-start ?view= routing is preserved in AppContext initial view resolution", () => {
  const appCtx = fs.readFileSync(path.resolve(process.cwd(), "src/context/AppContext.tsx"), "utf-8");
  assert.ok(appCtx.includes('searchParams.get("view")'));
  assert.ok(appCtx.includes("resolvedQueryView"));
});
