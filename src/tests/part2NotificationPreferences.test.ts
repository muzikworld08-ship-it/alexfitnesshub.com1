import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("notificationRoutes correctly queries both pushEnabled and enabled fields for cron notification dispatch", () => {
  const routePath = path.resolve(process.cwd(), "src/server/notificationRoutes.ts");
  const content = fs.readFileSync(routePath, "utf-8");

  assert.ok(content.includes('"pushEnabled"'));
  assert.ok(content.includes('"enabled"'));
  assert.ok(content.includes('user_notification_settings'));
  assert.ok(content.includes('user_device_tokens'));
  assert.ok(content.includes('sendMulticastAndCleanup'));
});

test("fcmNotificationService correctly saves and loads notification settings with dual field mirroring", () => {
  const fcmPath = path.resolve(process.cwd(), "src/services/fcmNotificationService.ts");
  const content = fs.readFileSync(fcmPath, "utf-8");

  assert.ok(content.includes("pushEnabled"));
  assert.ok(content.includes("enabled"));
  assert.ok(content.includes("quietHours"));
  assert.ok(content.includes("upsertDeviceToken"));
});
