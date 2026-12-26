import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { resolveViewFromPath } from "../constants/routes";

test("Service Worker file exists and contains unified push and offline handlers", () => {
  const swPath = path.resolve(process.cwd(), "public/service-worker.js");
  assert.equal(fs.existsSync(swPath), true);

  const swContent = fs.readFileSync(swPath, "utf-8");
  assert.ok(swContent.includes('addEventListener("install"'));
  assert.ok(swContent.includes('addEventListener("activate"'));
  assert.ok(swContent.includes('addEventListener("push"'));
  assert.ok(swContent.includes('addEventListener("notificationclick"'));
  assert.ok(swContent.includes("clients.matchAll"));
  assert.ok(swContent.includes("clients.openWindow"));
  assert.ok(swContent.includes("ALEXFIT_NOTIFICATION_CLICKED"));
  assert.ok(swContent.includes("firebase.initializeApp"));
});

test("firebase-messaging-sw.js and sw.js forward to service-worker.js to avoid duplicate workers", () => {
  const fcmSwPath = path.resolve(process.cwd(), "public/firebase-messaging-sw.js");
  const swJsPath = path.resolve(process.cwd(), "public/sw.js");

  assert.equal(fs.existsSync(fcmSwPath), true);
  assert.equal(fs.existsSync(swJsPath), true);

  const fcmContent = fs.readFileSync(fcmSwPath, "utf-8");
  const swContent = fs.readFileSync(swJsPath, "utf-8");

  assert.ok(fcmContent.includes('importScripts("/service-worker.js")'));
  assert.ok(swContent.includes("importScripts('/service-worker.js')"));
});

test("index.html registers /service-worker.js universally with scope /", () => {
  const indexHtmlPath = path.resolve(process.cwd(), "index.html");
  const indexContent = fs.readFileSync(indexHtmlPath, "utf-8");

  assert.ok(indexContent.includes('navigator.serviceWorker.register("/service-worker.js", { scope: "/" })'));
  assert.equal(indexContent.includes("isDevHost"), false);
});

test("fcmNotificationService uses unified service-worker.js at scope /", () => {
  const fcmServicePath = path.resolve(process.cwd(), "src/services/fcmNotificationService.ts");
  const content = fs.readFileSync(fcmServicePath, "utf-8");

  assert.ok(content.includes('const FCM_SW_URL = "/service-worker.js";'));
  assert.ok(content.includes('const FCM_SW_SCOPE = "/";'));
  assert.ok(content.includes('navigator.serviceWorker.getRegistration("/")'));
});

test("Notification deep link targets resolve to correct application views", () => {
  assert.equal(resolveViewFromPath("/cardio"), "cardio");
  assert.equal(resolveViewFromPath("/nutrition"), "nutrition");
  assert.equal(resolveViewFromPath("/workouts"), "challenges");
  assert.equal(resolveViewFromPath("/daily-plan"), "daily-plan");
  assert.equal(resolveViewFromPath("/free-workout"), "free-workout");
  assert.equal(resolveViewFromPath("/progress-tracker"), "progress-tracker");
  assert.equal(resolveViewFromPath("/home"), "home");
});
