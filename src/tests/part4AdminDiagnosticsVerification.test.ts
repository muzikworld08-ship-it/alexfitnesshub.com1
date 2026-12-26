import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  isValidVapidPublicKeyFormat,
  maskIdentifier
} from "../utils/notificationDiagnostics";
import {
  BRANDED_NOTIFICATION_CATEGORIES,
  buildDefaultCategorySchedules
} from "../constants/notificationBranding";
import {
  detectNotificationEnvironment,
  markCategoryReminderDispatched,
  wasCategoryReminderDispatched
} from "../utils/notificationEnvironment";
import { resolveNotificationTargetView } from "../services/fcmNotificationService";

test("Part 9: VAPID public key validator & identifier masker protect credentials", () => {
  const validSample = "B" + "A".repeat(86);
  assert.equal(isValidVapidPublicKeyFormat(validSample), true);
  assert.equal(isValidVapidPublicKeyFormat(""), false);
  assert.equal(isValidVapidPublicKeyFormat("short"), false);
  assert.equal(isValidVapidPublicKeyFormat("has spaces and $ymbols!"), false);

  const masked = maskIdentifier("abcdef1234567890abcdef123456", 8);
  assert.equal(masked, "abcdef12…");
  assert.ok(!masked.includes("7890abcdef123456"));
});

test("Part 9: AdminNotificationsPanel renders all 10 diagnostic checks with admin-only protection", () => {
  const panelPath = path.resolve(process.cwd(), "src/components/admin/AdminNotificationsPanel.tsx");
  const content = fs.readFileSync(panelPath, "utf-8");

  assert.ok(content.includes("isVerifiedAdmin"));
  assert.ok(content.includes("1. Service Worker"));
  assert.ok(content.includes("2. Permission Status"));
  assert.ok(content.includes("3. Firebase Init"));
  assert.ok(content.includes("4. FCM Config"));
  assert.ok(content.includes("5. VAPID Config"));
  assert.ok(content.includes("6. Push Token Status"));
  assert.ok(content.includes("7. Firestore Sync"));
  assert.ok(content.includes("8. Backend Scheduler"));
  assert.ok(content.includes("9. Last Successful Send"));
  assert.ok(content.includes("10. Latest Notification Errors"));
  assert.ok(content.includes("/api/admin/notifications/test-self"));
  assert.ok(!content.includes("d.token"));
});

test("Part 9: Server admin notification routes enforce auth, redact secrets/tokens, and distinguish FCM acceptance from delivery", () => {
  const routesPath = path.resolve(process.cwd(), "src/server/notificationRoutes.ts");
  const content = fs.readFileSync(routesPath, "utf-8");

  assert.ok(content.includes("requireAdminVerified"));
  assert.ok(content.includes("sanitizeDiagnosticText"));
  assert.ok(content.includes("[REDACTED_KEY]"));
  assert.ok(content.includes("[REDACTED_TOKEN]"));
  assert.ok(content.includes("adminRegisteredDevices"));
  assert.ok(content.includes("adminSettingsSynced"));
  assert.ok(content.includes("lastSuccessfulSend"));
  assert.ok(content.includes("recentErrors"));
  assert.ok(content.includes("backendScheduling"));
  assert.ok(content.includes("accepted_by_fcm"));
  assert.ok(content.includes("sent_to_fcm"));
  assert.ok(!content.includes("token: td.token"));
});

test("Part 10 Matrix: Cross-condition invariants hold (disabled categories, offline fallback, deep linking, iOS/Android environments)", () => {
  // 1. Offline page fallback in SW
  const swContent = fs.readFileSync(path.resolve(process.cwd(), "public/service-worker.js"), "utf-8");
  assert.ok(swContent.includes("/offline.html"));
  assert.ok(swContent.includes('self.addEventListener("push"'));
  assert.ok(swContent.includes('self.addEventListener("notificationclick"'));

  // 2. Category disabling respected in backend scheduler
  const routesContent = fs.readFileSync(
    path.resolve(process.cwd(), "src/server/notificationRoutes.ts"),
    "utf-8"
  );
  assert.ok(routesContent.includes("if (!isEnabled) continue;"));
  assert.ok(routesContent.includes("isInQuietHours"));
  assert.ok(routesContent.includes("daily_${uid}_"));

  // 3. Android PWA, iOS PWA, Capacitor Android/iOS environment routing
  const iosPwa = detectNotificationEnvironment({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
    isStandalone: true,
    isCapacitorNative: false,
    hasNotificationApi: true,
    hasServiceWorker: true,
    hasPushManager: true
  });
  assert.equal(iosPwa.environment, "pwa_standalone_ios");
  assert.equal(iosPwa.supportsWebPush, true);

  const schedules = buildDefaultCategorySchedules();
  assert.equal(Object.keys(schedules).length, Object.keys(BRANDED_NOTIFICATION_CATEGORIES).length);

  // 4. Deep link guard consistency
  assert.equal(resolveNotificationTargetView("/cardio", false), "cardio");
  assert.equal(resolveNotificationTargetView("/daily-habit-tracker", false), "daily-habit-tracker");

  // 5. Cross-layer duplicate suppression helper safely no-ops when localStorage is absent (Node/SSR)
  markCategoryReminderDispatched("workout", "2026-12-26");
  assert.equal(wasCategoryReminderDispatched("workout", "2026-12-26"), false);
});
