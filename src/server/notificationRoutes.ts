import type { Express, Request, Response } from "express";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { initializeApp, getApps, getApp, cert, type App as AdminApp } from "firebase-admin/app";
import { getFirestore as getAdminFirestore, type Firestore as AdminFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging as getAdminMessaging, type Messaging as AdminMessaging } from "firebase-admin/messaging";
import { getAuth as getAdminAuth } from "firebase-admin/auth";

import {
  APP_NOTIFICATION_BADGE,
  APP_NOTIFICATION_COLOR,
  APP_NOTIFICATION_ICON,
  getAndroidChannelIdForCategory,
  resolveBrandedCategory
} from "../constants/notificationBranding";
import {
  getLocalDayOfWeek,
  getLocalTimeParts,
  getNextMealSlotForHour,
  isValidTimeZone
} from "./dateTimeContext";

export interface NotificationRoutesDeps {
  verifyFirebaseIdToken: (token: string) => Promise<{ uid: string; email?: string; email_verified?: boolean } | null>;
  isServerAdminEmail: (email?: string | null) => boolean;
}

type NotificationCategory =
  | "workout"
  | "hydration"
  | "nutrition"
  | "motivation"
  | "dailyHabit"
  | "challenge"
  | "progress"
  | "cardio"
  | "announcements";

interface MessageTemplate {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  url: string;
  premiumOnly?: boolean;
}

const DEFAULT_TEMPLATES: MessageTemplate[] = [
  // 1. Water / Hydration reminders
  { id: "h1", category: "hydration", title: "WATER REMINDER", body: "Time to hydrate. Keep up with your daily water goal.", url: "/progress-tracker?tab=hydration" },
  { id: "h2", category: "hydration", title: "WATER REMINDER", body: "Grab a full glass of water right now, {{name}}, and hit your hydration target.", url: "/progress-tracker?tab=hydration" },

  // 2. Workout reminders
  { id: "w1", category: "workout", title: "WORKOUT REMINDER", body: "Your scheduled workout is ready. Open ALEXFITNESSHUB.", url: "/free-workout", premiumOnly: false },
  { id: "w2", category: "workout", title: "WORKOUT REMINDER", body: "Time to train, {{name}}. Open ALEXFITNESSHUB and complete today's session.", url: "/free-workout", premiumOnly: false },
  { id: "wp1", category: "workout", title: "WORKOUT REMINDER", body: "Your scheduled workout is ready. Open ALEXFITNESSHUB.", url: "/challenges", premiumOnly: true },
  { id: "wp2", category: "workout", title: "WORKOUT REMINDER", body: "Today's drills are queued, {{name}}. Open ALEXFITNESSHUB to begin.", url: "/daily-plan", premiumOnly: true },

  // 3. Meal / Nutrition reminders
  { id: "np1", category: "nutrition", title: "MEAL REMINDER", body: "It's time for your scheduled meal.", url: "/nutrition", premiumOnly: true },
  { id: "np2", category: "nutrition", title: "MEAL REMINDER", body: "Fuel up, {{name}}. Log your scheduled meal in ALEXFITNESSHUB.", url: "/nutrition", premiumOnly: true },
  { id: "n1", category: "nutrition", title: "MEAL REMINDER", body: "It's time for your scheduled meal.", url: "/progress-tracker", premiumOnly: false },

  // 4. Cardio reminders
  { id: "c1", category: "cardio", title: "CARDIO REMINDER", body: "Your cardio session is waiting. Start tracking your activity.", url: "/cardio", premiumOnly: false },
  { id: "c2", category: "cardio", title: "CARDIO REMINDER", body: "Ready to move, {{name}}? Open Cardio Center in ALEXFITNESSHUB.", url: "/cardio", premiumOnly: false },

  // 5. Daily habit reminders (supports both dailyHabit and legacy motivation category)
  { id: "dh1", category: "dailyHabit", title: "DAILY HABIT REMINDER", body: "Check your daily habits and update your progress.", url: "/daily-habit-tracker" },
  { id: "m1", category: "motivation", title: "DAILY HABIT REMINDER", body: "Check your daily habits and update your progress.", url: "/daily-habit-tracker" },

  // 6. Challenge reminders
  { id: "ch1", category: "challenge", title: "CHALLENGE REMINDER", body: "Your active challenge session is waiting. Open ALEXFITNESSHUB.", url: "/challenges", premiumOnly: true },
  { id: "ch2", category: "challenge", title: "CHALLENGE REMINDER", body: "Keep your workout challenge streak alive today, {{name}}.", url: "/free-workout", premiumOnly: false },

  // 7. Progress reminders
  { id: "p1", category: "progress", title: "PROGRESS REMINDER", body: "Log your progress check-in and review your weekly momentum.", url: "/progress-tracker" },
  { id: "p2", category: "progress", title: "PROGRESS REMINDER", body: "Update today's metrics in ALEXFITNESSHUB Progress Tracker.", url: "/progress-tracker" },

  // Announcements fallback
  { id: "a1", category: "announcements", title: "ALEXFITNESSHUB UPDATE", body: "Stay consistent with your weekly fitness routine in ALEXFITNESSHUB.", url: "/home" }
];

function formatFirstName(userData: Record<string, any> | undefined): string {
  const raw = String(userData?.displayName || userData?.firstName || userData?.username || "")
    .replace(/^@+/, "")
    .trim();
  if (!raw) return "Athlete";
  return raw.split(/\s+/)[0].slice(0, 24);
}

function interpolateName(text: string, firstName: string): string {
  return text.replace(/\{\{\s*name\s*\}\}/gi, firstName);
}

function hasAdminAssignedCardioToday(
  userData: Record<string, any> | undefined,
  dateKey: string
): boolean {
  if (!userData) return false;
  const assignedDate = String(
    userData.assignedCardioDate || userData.cardioAssignedDate || ""
  ).trim();
  if (assignedDate === dateKey) return true;
  if (userData.cardioAssignedToday === true) return true;
  if (Array.isArray(userData.assignedCardioDates) && userData.assignedCardioDates.includes(dateKey)) {
    return true;
  }
  return false;
}

const selfTestCooldown = new Map<string, number>();

interface BackendNotificationErrorEntry {
  at: string;
  source: string;
  code: string;
  message: string;
}

const recentBackendErrors: BackendNotificationErrorEntry[] = [];
let lastCronRun: {
  ranAt: string;
  usersScanned: number;
  sentCount: number;
  skippedCount: number;
  failedCount: number;
  announcementsSent: number;
} | null = null;

function sanitizeDiagnosticText(raw: unknown): string {
  const str = String(raw ?? "").trim();
  if (!str) return "Unknown notification error";
  // Redact any accidental private keys, bearer headers, JSON credentials, or long registration tokens
  return str
    .replace(/-----BEGIN [^-]+-----[\s\S]*?-----END [^-]+-----/g, "[REDACTED_KEY]")
    .replace(/"private_key"\s*:\s*"[^"]*"/gi, '"private_key":"[REDACTED]"')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/[A-Za-z0-9_-]{40,}/g, "[REDACTED_TOKEN]")
    .slice(0, 240);
}

function recordBackendNotificationError(source: string, code: string, message: unknown): void {
  recentBackendErrors.unshift({
    at: new Date().toISOString(),
    source,
    code: String(code || "error").slice(0, 64),
    message: sanitizeDiagnosticText(message)
  });
  if (recentBackendErrors.length > 15) {
    recentBackendErrors.length = 15;
  }
}

interface AdminSdkContext {
  app: AdminApp;
  db: AdminFirestore;
  messaging: AdminMessaging;
  projectId: string;
  databaseId: string;
}

let cachedAdminCtx: AdminSdkContext | null = null;
let adminInitAttempted = false;
let adminInitError: string | null = null;

function readAppletConfig(): { projectId: string; firestoreDatabaseId: string } {
  try {
    const cfgPath = path.join(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      return {
        projectId: String(parsed.projectId || ""),
        firestoreDatabaseId: String(parsed.firestoreDatabaseId || "")
      };
    }
  } catch {}
  return { projectId: "", firestoreDatabaseId: "" };
}

function getAdminSdk(): AdminSdkContext | null {
  if (cachedAdminCtx) return cachedAdminCtx;
  if (adminInitAttempted) return null;
  adminInitAttempted = true;

  const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "").trim();
  if (!rawJson) {
    adminInitError = "FIREBASE_SERVICE_ACCOUNT_JSON is not set.";
    return null;
  }

  try {
    const serviceAccount = JSON.parse(rawJson);
    const cfg = readAppletConfig();
    const projectId = serviceAccount.project_id || cfg.projectId;
    const databaseId = cfg.firestoreDatabaseId;

    const existing = getApps().find((a) => a.name === "[DEFAULT]");
    const app = existing || initializeApp({
      credential: cert(serviceAccount),
      projectId
    });

    const db = databaseId && databaseId !== "(default)"
      ? getAdminFirestore(app, databaseId)
      : getAdminFirestore(app);
    const messaging = getAdminMessaging(app);

    cachedAdminCtx = { app, db, messaging, projectId, databaseId: databaseId || "(default)" };
    adminInitError = null;
    console.log(`[Notifications] Firebase Admin SDK initialized (db: ${databaseId || "(default)"})`);
    return cachedAdminCtx;
  } catch (err: any) {
    adminInitError = sanitizeDiagnosticText(err?.message || "Invalid FIREBASE_SERVICE_ACCOUNT_JSON");
    recordBackendNotificationError("admin-sdk", "init_failed", adminInitError);
    console.warn("[Notifications] Firebase Admin SDK skipped:", adminInitError);
    return null;
  }
}

function safeCompareSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getLocalClock(
  now: Date,
  timeZone: string
): { dateKey: string; minutes: number; hour: number; dayOfYear: number; weekday: number } {
  const tz = isValidTimeZone(timeZone) ? timeZone.trim() : "UTC";
  const parts = getLocalTimeParts(now.getTime(), tz);
  const startOfYear = Date.UTC(parts.year, 0, 1);
  const currentDay = Date.UTC(parts.year, parts.month - 1, parts.day);
  const dayOfYear = Math.floor((currentDay - startOfYear) / 86400000) + 1;
  const weekday = getLocalDayOfWeek(now.getTime(), tz);

  return {
    dateKey: parts.dateKey,
    minutes: parts.hour * 60 + parts.minute,
    hour: parts.hour,
    dayOfYear,
    weekday
  };
}

function parseHhMm(value?: string, fallbackMinutes = 450): number {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return fallbackMinutes;
  const [h, m] = value.split(":").map((n) => parseInt(n, 10));
  return h * 60 + m;
}

function isInWindow15(nowMinutes: number, preferredTime: string): boolean {
  const pref = parseHhMm(preferredTime, 450);
  const diff = (nowMinutes - pref + 1440) % 1440;
  return diff >= 0 && diff < 15;
}

function isInQuietHours(nowMinutes: number, start?: string, end?: string): boolean {
  if (!start || !end) return false;
  const s = parseHhMm(start, 22 * 60);
  const e = parseHhMm(end, 6 * 60 + 30);
  if (s === e) return false;
  if (s < e) return nowMinutes >= s && nowMinutes < e;
  return nowMinutes >= s || nowMinutes < e;
}

function userHasPaidAccess(userData: Record<string, any> | undefined, isAdminFn: (email?: string | null) => boolean): boolean {
  if (!userData) return false;
  if (userData.role === "admin" || isAdminFn(userData.email)) return true;
  if (userData.isPremium === true || userData.subscriptionStatus === "active") {
    const exp = userData.subscriptionExpiry || userData.premiumExpiresAt;
    if (!exp) return true;
    const expDate = new Date(exp);
    if (Number.isNaN(expDate.getTime()) || expDate >= new Date()) return true;
  }
  return false;
}

async function sendMulticastAndCleanup(
  ctx: AdminSdkContext,
  uid: string,
  tokens: Array<{ id: string; token: string }>,
  payload: { title: string; body: string; url: string; category: string; tag?: string; soundEnabled?: boolean }
): Promise<{ delivered: number; failed: number }> {
  let delivered = 0;
  let failed = 0;
  if (tokens.length === 0) return { delivered, failed };

  const channelId = getAndroidChannelIdForCategory(payload.category);
  const brandedMeta = resolveBrandedCategory(payload.category);
  const withSound = payload.soundEnabled !== false;
  const tag = payload.tag || `afh-${payload.category}`;

  const chunkSize = 500;
  for (let i = 0; i < tokens.length; i += chunkSize) {
    const slice = tokens.slice(i, i + chunkSize);
    const res = await ctx.messaging.sendEachForMulticast({
      tokens: slice.map((t) => t.token),
      notification: { title: payload.title, body: payload.body },
      data: {
        title: payload.title,
        body: payload.body,
        url: payload.url || "/",
        category: payload.category,
        tag,
        brand: "ALEXFITNESSHUB",
        actionTitle: brandedMeta.actionTitle,
        silent: withSound ? "false" : "true"
      },
      android: {
        priority: "high",
        notification: {
          channelId,
          color: APP_NOTIFICATION_COLOR,
          tag,
          ...(withSound ? { sound: "default" } : {})
        }
      },
      apns: {
        headers: {
          "apns-push-type": "alert",
          "apns-priority": "10"
        },
        payload: {
          aps: {
            ...(withSound ? { sound: "default" } : {}),
            threadId: `afh-${payload.category}`,
            mutableContent: true
          }
        }
      },
      webpush: {
        headers: {
          Urgency: "high"
        },
        notification: {
          title: payload.title,
          body: payload.body,
          icon: APP_NOTIFICATION_ICON,
          badge: APP_NOTIFICATION_BADGE,
          tag,
          silent: !withSound,
          data: {
            url: payload.url || "/",
            category: payload.category
          }
        },
        fcmOptions: { link: payload.url || "/" }
      }
    });

    delivered += res.successCount;
    failed += res.failureCount;

    const cleanupBatch = ctx.db.batch();
    let hasCleanup = false;
    res.responses.forEach((r, idx) => {
      if (!r.success && r.error) {
        const code = r.error.code || "fcm_send_error";
        recordBackendNotificationError("fcm-multicast", code, r.error.message || code);
        if (
          code === "messaging/registration-token-not-registered" ||
          code === "messaging/invalid-registration-token" ||
          code === "messaging/invalid-argument"
        ) {
          cleanupBatch.delete(ctx.db.collection("user_device_tokens").doc(slice[idx].id));
          hasCleanup = true;
        }
      }
    });
    if (hasCleanup) {
      await cleanupBatch.commit().catch(() => {});
    }
  }
  return { delivered, failed };
}

export function registerNotificationRoutes(app: Express, deps: NotificationRoutesDeps): void {
  const requireAdminVerified = async (req: Request, res: Response): Promise<{ uid: string; email?: string } | null> => {
    const authHeader = String(req.headers.authorization || "");
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    let decoded: { uid: string; email?: string; email_verified?: boolean } | null = null;
    if (token) {
      decoded = await deps.verifyFirebaseIdToken(token).catch(() => null);
      if (!decoded) {
        const ctx = getAdminSdk();
        if (ctx) {
          try {
            const verified = await getAdminAuth(ctx.app).verifyIdToken(token);
            decoded = { uid: verified.uid, email: verified.email, email_verified: verified.email_verified };
          } catch {}
        }
      }
    }
    if (!decoded) {
      res.status(401).json({ ok: false, error: "Authentication required" });
      return null;
    }

    let isAdmin = decoded.email_verified === true && deps.isServerAdminEmail(decoded.email);
    if (!isAdmin) {
      const ctx = getAdminSdk();
      if (ctx) {
        const userSnap = await ctx.db.collection("users").doc(decoded.uid).get().catch(() => null);
        if (userSnap?.exists && userSnap.data()?.role === "admin") {
          isAdmin = true;
        }
      }
    }
    if (!isAdmin) {
      res.status(403).json({ ok: false, error: "Admin access required" });
      return null;
    }
    return { uid: decoded.uid, email: decoded.email };
  };

  // Cron endpoint — triggered externally every 15 minutes with x-cron-secret
  app.post("/api/cron/daily-notifications", async (req: Request, res: Response) => {
    const expectedSecret = (process.env.CRON_SECRET || "").trim();
    const providedSecret = String(req.headers["x-cron-secret"] || "").trim();

    if (!expectedSecret || !safeCompareSecret(providedSecret, expectedSecret)) {
      return res.status(401).json({ ok: false, error: "Unauthorized cron secret" });
    }

    const ctx = getAdminSdk();
    if (!ctx) {
      return res.status(503).json({
        ok: false,
        error: adminInitError || "Firebase Admin SDK is not configured on this server."
      });
    }

    const now = new Date();
    let usersScanned = 0;
    let sentCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    let announcementsSent = 0;

    try {
      // Load custom templates if any
      const tplSnap = await ctx.db.collection("notification_templates").limit(200).get();
      const customTemplates: MessageTemplate[] = tplSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<MessageTemplate, "id">)
      }));
      const pool = customTemplates.length > 0 ? customTemplates : DEFAULT_TEMPLATES;

      // Collect enabled settings docs across both pushEnabled and legacy enabled fields
      const seenUserIds = new Set<string>();
      const settingsDocs: Array<{ id: string; data: Record<string, any> }> = [];
      for (const field of ["pushEnabled", "enabled"] as const) {
        let lastDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;
        const pageSize = 200;
        while (true) {
          let q: FirebaseFirestore.Query = ctx.db
            .collection("user_notification_settings")
            .where(field, "==", true)
            .orderBy("__name__")
            .limit(pageSize);
          if (lastDoc) q = q.startAfter(lastDoc);
          const snap = await q.get();
          if (snap.empty) break;
          for (const d of snap.docs) {
            const data = d.data() || {};
            const uid = String(data.userId || d.id);
            if (!seenUserIds.has(uid)) {
              seenUserIds.add(uid);
              settingsDocs.push({ id: d.id, data });
            }
          }
          lastDoc = snap.docs[snap.docs.length - 1];
          if (snap.size < pageSize) break;
        }
      }

      for (const docSnap of settingsDocs) {
        usersScanned++;
        const settings = docSnap.data || {};
        const uid = String(settings.userId || docSnap.id);
        const tz = typeof settings.timezone === "string" && settings.timezone ? settings.timezone : "UTC";
        const clock = getLocalClock(now, tz);
        const cats = settings.categories || {};
        const catSchedules = (settings.categorySchedules && typeof settings.categorySchedules === "object"
          ? settings.categorySchedules
          : {}) as Record<string, { enabled?: boolean; time?: string; days?: number[]; soundEnabled?: boolean }>;

        // Check if any enabled category has a custom scheduled window matching right now
        const dueCustomCategories: Array<{ cat: NotificationCategory; soundEnabled: boolean }> = [];
        const trackedCategoryKeys: NotificationCategory[] = [
          "workout",
          "hydration",
          "nutrition",
          "cardio",
          "dailyHabit",
          "challenge",
          "progress"
        ];
        for (const catKey of trackedCategoryKeys) {
          const isEnabled =
            catKey === "dailyHabit"
              ? (cats.dailyHabit ?? cats.motivation) !== false
              : cats[catKey] !== false;
          if (!isEnabled) continue;
          const sched = catSchedules[catKey];
          if (!sched || sched.enabled === false) continue;
          const daysOk = !Array.isArray(sched.days) || sched.days.length === 0 || sched.days.includes(clock.weekday);
          if (!daysOk) continue;
          if (sched.time && isInWindow15(clock.minutes, sched.time) && sched.time !== (settings.preferredTime || "08:00")) {
            dueCustomCategories.push({
              cat: catKey,
              soundEnabled: sched.soundEnabled !== false && settings.soundEnabled !== false
            });
          }
        }

        const primaryWindowMatch = isInWindow15(clock.minutes, settings.preferredTime || "08:00");
        if (!primaryWindowMatch && dueCustomCategories.length === 0) {
          skippedCount++;
          continue;
        }
        const qStart = settings.quietHours?.start || settings.quietHoursStart;
        const qEnd = settings.quietHours?.end || settings.quietHoursEnd;
        if (isInQuietHours(clock.minutes, qStart, qEnd)) {
          skippedCount++;
          continue;
        }

        // Strict priority order when evaluating the daily preferredTime slot
        const userDoc = await ctx.db.collection("users").doc(uid).get().catch(() => null);
        const userData = userDoc?.data();
        const isPaid = userHasPaidAccess(userData, deps.isServerAdminEmail);
        const firstName = formatFirstName(userData);

        const [progressSnap, routineSnap, nutritionTodaySnap] = await Promise.all([
          ctx.db
            .collection("workout_progress")
            .doc(`${uid}_${clock.dateKey}`)
            .get()
            .catch(() => null),
          ctx.db
            .collection("users")
            .doc(uid)
            .collection("dailyRoutines")
            .doc(clock.dateKey)
            .get()
            .catch(() => null),
          ctx.db
            .collection("nutrition_entries")
            .where("userId", "==", uid)
            .where("date", "==", clock.dateKey)
            .limit(25)
            .get()
            .catch(() => null)
        ]);

        const routineData = routineSnap?.data() || {};
        const nutritionDocs = nutritionTodaySnap?.docs?.map((d) => d.data() || {}) || [];
        const hasExerciseLogToday = nutritionDocs.some((e) => e.type === "exercise");
        const workoutDoneToday = Boolean(
          (progressSnap?.exists && (progressSnap.data()?.setsCompleted || 0) > 0) ||
            routineData.workoutCompleted === true ||
            userData?.lastWorkoutDate === clock.dateKey ||
            hasExerciseLogToday
        );

        const loggedMealSlots = new Set<string>(
          nutritionDocs
            .filter((e) => e.type === "food" && typeof e.mealSlot === "string")
            .map((e) => String(e.mealSlot).toLowerCase())
        );
        const loggedWaterMl = nutritionDocs
          .filter((e) => e.type === "water")
          .reduce((acc, e) => acc + (Number(e.waterMl) || Number(e.waterGlasses || 0) * 250), 0);
        const waterGoalMl = Number(userData?.waterGoal) || Number(userData?.nutritionProfile?.waterTargetMl) || 3000;
        const hydrationDoneToday = loggedWaterMl >= waterGoalMl;
        const suggestedMealSlot = getNextMealSlotForHour(clock.hour);
        const mealSlotDoneToday = loggedMealSlots.has(suggestedMealSlot.toLowerCase());
        const assignedCardioToday = hasAdminAssignedCardioToday(userData, clock.dateKey);

        // Filter out custom scheduled categories whose today activity is already completed
        const eligibleCustomCategories = dueCustomCategories.filter(({ cat }) => {
          if ((cat === "workout" || cat === "challenge") && workoutDoneToday) return false;
          if (cat === "nutrition" && mealSlotDoneToday) return false;
          if (cat === "hydration" && hydrationDoneToday) return false;
          return true;
        });

        let chosenCat: NotificationCategory | null = eligibleCustomCategories[0]?.cat || null;
        if (!chosenCat && primaryWindowMatch) {
          if (cats.workout !== false && !workoutDoneToday) {
            chosenCat = "workout";
          } else if (cats.challenge !== false && isPaid && !workoutDoneToday) {
            chosenCat = "challenge";
          } else if (cats.nutrition !== false && isPaid && !mealSlotDoneToday) {
            chosenCat = "nutrition";
          } else if (cats.cardio !== false && assignedCardioToday) {
            chosenCat = "cardio";
          } else {
            const rotation: NotificationCategory[] = [];
            if ((cats.dailyHabit ?? cats.motivation) !== false) rotation.push("dailyHabit");
            if (cats.hydration !== false && !hydrationDoneToday) rotation.push("hydration");
            if (cats.progress !== false) rotation.push("progress");
            if (rotation.length > 0) {
              chosenCat = rotation[clock.dayOfYear % rotation.length];
            }
          }
        }

        if (!chosenCat) {
          skippedCount++;
          continue;
        }

        // Idempotent daily lock per user + category + dateKey so retries never send duplicates
        const lockDocId =
          eligibleCustomCategories.length > 0
            ? `daily_${uid}_${chosenCat}_${clock.dateKey}`
            : `daily_${uid}_${clock.dateKey}`;
        const lockRef = ctx.db.collection("notification_history").doc(lockDocId);
        try {
          await lockRef.create({
            userId: uid,
            type: "daily",
            category: chosenCat,
            dateKey: clock.dateKey,
            status: "processing",
            readStatus: "unread",
            read: false,
            createdAt: FieldValue.serverTimestamp()
          });
        } catch {
          skippedCount++;
          continue;
        }

        const candidates = pool.filter(
          (t) => t.category === chosenCat && (isPaid || !t.premiumOnly)
        );
        const rawTpl = candidates.length > 0
          ? candidates[clock.dayOfYear % candidates.length]
          : DEFAULT_TEMPLATES.find((t) => t.category === chosenCat) ||
            DEFAULT_TEMPLATES.find((t) => t.category === "hydration")!;

        let finalTitle = interpolateName(rawTpl.title, firstName);
        let finalBody = interpolateName(rawTpl.body, firstName);

        // Tailor message copy to today's actual plan or meal slot
        const activeProgTitle =
          typeof userData?.activeProgramTitle === "string" && userData.activeProgramTitle.trim()
            ? userData.activeProgramTitle.trim()
            : typeof userData?.activeProgramId === "string" && userData.activeProgramId.trim()
            ? userData.activeProgramId.replace(/_/g, " ")
            : "";
        const isRestDayToday = Boolean(routineData.isRestDay || userData?.isRestDayToday || clock.weekday === 0);

        if ((chosenCat === "workout" || chosenCat === "challenge")) {
          if (isRestDayToday) {
            finalTitle = "REST & RECOVERY DAY";
            finalBody = `${firstName}, today is a recovery day. Focus on hydration, light stretching, and readiness in ALEXFITNESSHUB.`;
          } else if (activeProgTitle) {
            finalBody = `${firstName}, your ${activeProgTitle} session is scheduled for today (${clock.dateKey}). Open ALEXFITNESSHUB to begin.`;
          }
        } else if (chosenCat === "nutrition") {
          finalTitle = `${suggestedMealSlot.toUpperCase()} REMINDER`;
          finalBody = `${firstName}, it's time for ${suggestedMealSlot}. Open ALEXFITNESSHUB Nutrition to check your remaining targets.`;
        }

        // Fetch active tokens across both isActive and legacy active fields
        const tokenMap = new Map<string, string>();
        for (const activeField of ["isActive", "active"] as const) {
          const tSnap = await ctx.db
            .collection("user_device_tokens")
            .where("userId", "==", uid)
            .where(activeField, "==", true)
            .limit(20)
            .get()
            .catch(() => null);
          tSnap?.docs.forEach((t) => {
            const tok = String(t.data()?.token || "");
            if (tok.length >= 10) tokenMap.set(t.id, tok);
          });
        }
        const tokens = Array.from(tokenMap.entries()).map(([id, token]) => ({ id, token }));

        if (tokens.length === 0) {
          await lockRef.set({
            title: finalTitle,
            body: finalBody,
            category: chosenCat,
            url: rawTpl.url,
            status: "no_tokens",
            readStatus: "unread",
            read: false,
            delivered: 0,
            failed: 0
          }, { merge: true });
          skippedCount++;
          continue;
        }

        const customMatch = dueCustomCategories.find((d) => d.cat === chosenCat);
        const soundEnabled = customMatch ? customMatch.soundEnabled : settings.soundEnabled !== false;

        const result = await sendMulticastAndCleanup(ctx, uid, tokens, {
          title: finalTitle,
          body: finalBody,
          url: rawTpl.url,
          category: chosenCat,
          tag: `daily-${chosenCat}-${clock.dateKey}`,
          soundEnabled
        });

        await lockRef.set({
          title: finalTitle,
          body: finalBody,
          category: chosenCat,
          url: rawTpl.url,
          status: result.delivered > 0 ? "delivered" : "failed",
          readStatus: "unread",
          read: false,
          delivered: result.delivered,
          failed: result.failed
        }, { merge: true });

        sentCount += result.delivered;
        failedCount += result.failed;
      }

      // Process due scheduled announcements
      const schedSnap = await ctx.db
        .collection("admin_announcements")
        .where("status", "==", "scheduled")
        .limit(20)
        .get();

      for (const aDoc of schedSnap.docs) {
        const aData = aDoc.data() || {};
        const scheduledAt = aData.scheduledFor ? new Date(aData.scheduledFor) : now;
        if (!Number.isNaN(scheduledAt.getTime()) && scheduledAt > now) continue;

        const targetTokensSnap = await ctx.db
          .collection("user_device_tokens")
          .where("active", "==", true)
          .limit(500)
          .get();

        const byUser = new Map<string, Array<{ id: string; token: string }>>();
        targetTokensSnap.docs.forEach((d) => {
          const data = d.data() || {};
          const uid = String(data.userId || "");
          const token = String(data.token || "");
          if (!uid || token.length < 10) return;
          if (!byUser.has(uid)) byUser.set(uid, []);
          byUser.get(uid)!.push({ id: d.id, token });
        });

        let delivered = 0;
        let failed = 0;
        for (const [uid, tokens] of byUser.entries()) {
          const r = await sendMulticastAndCleanup(ctx, uid, tokens, {
            title: String(aData.title || "AlexFitnessHub"),
            body: String(aData.body || ""),
            url: String(aData.url || "/home"),
            category: "announcements",
            tag: `ann-${aDoc.id}`
          });
          delivered += r.delivered;
          failed += r.failed;
          await ctx.db.collection("notification_history").doc(`ann_${aDoc.id}_${uid}`).set({
            userId: uid,
            type: "announcement",
            title: String(aData.title || "AlexFitnessHub"),
            body: String(aData.body || ""),
            url: String(aData.url || "/home"),
            category: "announcements",
            status: r.delivered > 0 ? "delivered" : "failed",
            delivered: r.delivered,
            failed: r.failed,
            readStatus: "unread",
            read: false,
            createdAt: FieldValue.serverTimestamp()
          }, { merge: true });
        }

        await aDoc.ref.set({
          status: "sent",
          delivered,
          failed,
          sentAt: FieldValue.serverTimestamp()
        }, { merge: true });
        announcementsSent++;
      }

      lastCronRun = {
        ranAt: new Date().toISOString(),
        usersScanned,
        sentCount,
        skippedCount,
        failedCount,
        announcementsSent
      };

      return res.json({
        ok: true,
        usersScanned,
        sentCount,
        skippedCount,
        failedCount,
        announcementsSent
      });
    } catch (err: any) {
      const msg = sanitizeDiagnosticText(err?.message || "Cron execution failed");
      recordBackendNotificationError("cron", "cron_failed", msg);
      console.error("[Cron Notifications Error]", err);
      return res.status(500).json({ ok: false, error: msg });
    }
  });

  // Signed-in user: Send a test push to own registered devices (30s cooldown)
  app.post("/api/notifications/test-self", async (req: Request, res: Response) => {
    const authHeader = String(req.headers.authorization || "");
    const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    let decoded: { uid: string; email?: string } | null = null;
    if (bearer) {
      decoded = await deps.verifyFirebaseIdToken(bearer).catch(() => null);
      if (!decoded) {
        const ctx0 = getAdminSdk();
        if (ctx0) {
          try {
            const verified = await getAdminAuth(ctx0.app).verifyIdToken(bearer);
            decoded = { uid: verified.uid, email: verified.email };
          } catch {}
        }
      }
    }
    if (!decoded?.uid) {
      return res.status(401).json({ ok: false, error: "Sign in to send a test notification." });
    }

    const lastAt = selfTestCooldown.get(decoded.uid) || 0;
    if (Date.now() - lastAt < 15_000) {
      return res.status(429).json({ ok: false, error: "Please wait a few seconds before sending another test." });
    }

    const ctx = getAdminSdk();
    if (!ctx) {
      return res.status(503).json({
        ok: false,
        error: adminInitError || "Push test server is not configured yet (FIREBASE_SERVICE_ACCOUNT_JSON missing)."
      });
    }

    try {
      const tokenMap = new Map<string, string>();
      for (const field of ["isActive", "active"] as const) {
        const snap = await ctx.db
          .collection("user_device_tokens")
          .where("userId", "==", decoded.uid)
          .where(field, "==", true)
          .limit(20)
          .get()
          .catch(() => null);
        snap?.docs.forEach((d) => {
          const tok = String(d.data()?.token || "");
          if (tok.length >= 10) tokenMap.set(d.id, tok);
        });
      }
      const tokens = Array.from(tokenMap.entries()).map(([id, token]) => ({ id, token }));
      if (tokens.length === 0) {
        return res.status(400).json({
          ok: false,
          error: "No active push device registered yet. Tap 'Turn On Push' above first."
        });
      }

      selfTestCooldown.set(decoded.uid, Date.now());
      const userSnap = await ctx.db.collection("users").doc(decoded.uid).get().catch(() => null);
      const firstName = formatFirstName(userSnap?.data());

      const result = await sendMulticastAndCleanup(ctx, decoded.uid, tokens, {
        title: `Hey ${firstName}, push is live!`,
        body: "Your daily AlexFitnessHub reminders will arrive right here.",
        url: "/settings",
        category: "announcements",
        tag: "afh-test"
      });

      await ctx.db.collection("notification_history").add({
        userId: decoded.uid,
        type: "test",
        title: `Hey ${firstName}, push is live!`,
        body: "Your daily AlexFitnessHub reminders will arrive right here.",
        url: "/settings",
        category: "announcements",
        status: result.delivered > 0 ? "delivered" : "failed",
        delivered: result.delivered,
        failed: result.failed,
        readStatus: "unread",
        read: false,
        createdAt: FieldValue.serverTimestamp()
      });

      return res.json({ ok: true, ...result });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Test send failed" });
    }
  });

  // Admin: Status & Diagnostics (strictly zero secrets or raw tokens leaked)
  app.get("/api/admin/notifications/status", async (req: Request, res: Response) => {
    const admin = await requireAdminVerified(req, res);
    if (!admin) return;
    const ctx = getAdminSdk();
    const cfg = readAppletConfig();
    const vapidKey = (process.env.VITE_FIREBASE_VAPID_KEY || "").trim();
    const vapidConfigured = Boolean(vapidKey);
    const vapidValidFormat = Boolean(vapidKey && /^[A-Za-z0-9_-]{65,120}$/.test(vapidKey));
    const cronSecretConfigured = Boolean((process.env.CRON_SECRET || "").trim());

    const adminRegisteredDevices: Array<{
      idPrefix: string;
      platform: string;
      environment: string;
      deviceName: string;
      updatedAt: string | null;
    }> = [];
    let adminSettingsSynced: {
      exists: boolean;
      pushEnabled: boolean;
      timezone: string | null;
      preferredTime: string | null;
    } | null = null;
    let lastSuccessfulSend: {
      id: string;
      title: string;
      category: string;
      status: string;
      delivered: number;
      deliveryModel: string;
      createdAt: string | null;
    } | null = null;
    const historyErrors: BackendNotificationErrorEntry[] = [];

    if (ctx) {
      try {
        const settingsSnap = await ctx.db
          .collection("user_notification_settings")
          .doc(admin.uid)
          .get()
          .catch(() => null);
        if (settingsSnap?.exists) {
          const d = settingsSnap.data() || {};
          adminSettingsSynced = {
            exists: true,
            pushEnabled: Boolean(typeof d.pushEnabled === "boolean" ? d.pushEnabled : d.enabled),
            timezone: typeof d.timezone === "string" ? d.timezone : null,
            preferredTime: typeof d.preferredTime === "string" ? d.preferredTime : null
          };
        } else {
          adminSettingsSynced = {
            exists: false,
            pushEnabled: false,
            timezone: null,
            preferredTime: null
          };
        }

        const seenTokenIds = new Set<string>();
        for (const activeField of ["isActive", "active"] as const) {
          const tokSnap = await ctx.db
            .collection("user_device_tokens")
            .where("userId", "==", admin.uid)
            .where(activeField, "==", true)
            .limit(20)
            .get()
            .catch(() => null);
          tokSnap?.docs.forEach((docSnap) => {
            if (seenTokenIds.has(docSnap.id)) return;
            seenTokenIds.add(docSnap.id);
            const td = docSnap.data() || {};
            const upd = td.updatedAt?.toDate
              ? td.updatedAt.toDate().toISOString()
              : td.lastUpdated?.toDate
                ? td.lastUpdated.toDate().toISOString()
                : null;
            adminRegisteredDevices.push({
              idPrefix: `${docSnap.id.slice(0, 8)}…`,
              platform: String(td.platform || "web"),
              environment: String(td.environment || "browser"),
              deviceName: String(td.deviceName || "Registered Device"),
              updatedAt: upd
            });
          });
        }

        const histSnap = await ctx.db
          .collection("notification_history")
          .orderBy("createdAt", "desc")
          .limit(30)
          .get()
          .catch(() => null);
        histSnap?.docs.forEach((hDoc) => {
          const hd = hDoc.data() || {};
          const delivered = Number(hd.delivered || 0);
          const failed = Number(hd.failed || 0);
          const status = String(hd.status || "");
          const createdAt = hd.createdAt?.toDate
            ? hd.createdAt.toDate().toISOString()
            : typeof hd.createdAt === "string"
              ? hd.createdAt
              : null;

          if (!lastSuccessfulSend && (delivered > 0 || status === "delivered" || status === "sent" || status === "accepted_by_fcm")) {
            lastSuccessfulSend = {
              id: hDoc.id,
              title: String(hd.title || "Notification"),
              category: String(hd.category || hd.type || "general"),
              status: status || "accepted_by_fcm",
              delivered,
              deliveryModel: "accepted_by_fcm_provider",
              createdAt
            };
          }

          if (failed > 0 || status === "failed" || status === "no_tokens") {
            historyErrors.push({
              at: createdAt || new Date().toISOString(),
              source: "delivery_log",
              code: status || "delivery_failed",
              message: sanitizeDiagnosticText(
                `${String(hd.title || "Notification")}: ${status === "no_tokens" ? "No active token registered for user" : `${failed} failed token send(s)`}`
              )
            });
          }
        });
      } catch (err: any) {
        recordBackendNotificationError("admin-status", "query_failed", err?.message);
      }
    }

    const mergedErrors = [...recentBackendErrors, ...historyErrors]
      .sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")))
      .slice(0, 12);

    return res.json({
      ok: true,
      adminSdkConfigured: Boolean(ctx),
      adminSdkError: ctx ? null : sanitizeDiagnosticText(adminInitError || "FIREBASE_SERVICE_ACCOUNT_JSON is not set."),
      cronSecretConfigured,
      vapidConfigured,
      vapidValidFormat,
      fcmConfigured: Boolean(ctx?.messaging),
      projectId: ctx?.projectId || cfg.projectId || null,
      databaseId: ctx?.databaseId || cfg.firestoreDatabaseId || null,
      backendScheduling: {
        endpoint: "/api/cron/daily-notifications",
        configured: Boolean(ctx && cronSecretConfigured),
        cadence: "Every 15 minutes (external Cloud Scheduler / cron)",
        lastRun: lastCronRun
      },
      adminRegisteredDevices,
      adminSettingsSynced,
      lastSuccessfulSend,
      recentErrors: mergedErrors,
      note: ctx
        ? "Backend notification dispatch and diagnostics are online."
        : sanitizeDiagnosticText(adminInitError || "Set FIREBASE_SERVICE_ACCOUNT_JSON on the server to enable backend push dispatch.")
    });
  });

  // Admin: Send test push to current admin user
  app.post("/api/admin/notifications/test-self", async (req: Request, res: Response) => {
    const admin = await requireAdminVerified(req, res);
    if (!admin) return;
    const ctx = getAdminSdk();
    if (!ctx) {
      recordBackendNotificationError("test-self", "admin_sdk_missing", adminInitError || "FIREBASE_SERVICE_ACCOUNT_JSON not configured.");
      return res.status(503).json({
        ok: false,
        error: adminInitError || "FIREBASE_SERVICE_ACCOUNT_JSON not configured."
      });
    }

    const requestedCategory = String(req.body?.category || "workout").trim();
    const branded = resolveBrandedCategory(requestedCategory);
    const isAnnouncement = requestedCategory === "announcements";
    const title = isAnnouncement ? "ALEXFITNESSHUB TEST" : branded.title;
    const body = isAnnouncement
      ? "Admin diagnostic push test delivered cleanly to your registered device."
      : branded.body;
    const targetUrl = isAnnouncement ? "/settings" : branded.url;
    const category = isAnnouncement ? "announcements" : branded.key;

    try {
      const tokenMap = new Map<string, string>();
      for (const activeField of ["isActive", "active"] as const) {
        const tokenSnap = await ctx.db
          .collection("user_device_tokens")
          .where("userId", "==", admin.uid)
          .where(activeField, "==", true)
          .limit(20)
          .get()
          .catch(() => null);
        tokenSnap?.docs.forEach((d) => {
          const tok = String(d.data()?.token || "");
          if (tok.length >= 10) tokenMap.set(d.id, tok);
        });
      }
      const tokens = Array.from(tokenMap.entries()).map(([id, token]) => ({ id, token }));

      if (tokens.length === 0) {
        recordBackendNotificationError(
          "test-self",
          "no_tokens",
          "Admin account has no active push token registered."
        );
        return res.status(400).json({
          ok: false,
          error: "No active push device registered for your admin account yet. Turn on Push in Settings or register this browser first."
        });
      }

      const result = await sendMulticastAndCleanup(ctx, admin.uid, tokens, {
        title,
        body,
        url: targetUrl,
        category,
        tag: `afh-admin-test-${category}`
      });

      const statusLabel = result.delivered > 0 ? "accepted_by_fcm" : "failed";
      await ctx.db.collection("notification_history").add({
        userId: admin.uid,
        type: "test",
        title,
        body,
        url: targetUrl,
        category,
        status: statusLabel,
        delivered: result.delivered,
        failed: result.failed,
        readStatus: "unread",
        read: false,
        createdAt: FieldValue.serverTimestamp()
      });

      return res.json({
        ok: true,
        category,
        deliveryState: result.delivered > 0 ? "sent_to_fcm" : "failed",
        ...result
      });
    } catch (err: any) {
      const msg = sanitizeDiagnosticText(err?.message || "Test send failed");
      recordBackendNotificationError("test-self", "send_error", msg);
      return res.status(500).json({ ok: false, error: msg });
    }
  });

  // Admin: Create & send (or schedule) announcement
  app.post("/api/admin/notifications/announce", async (req: Request, res: Response) => {
    const admin = await requireAdminVerified(req, res);
    if (!admin) return;
    const ctx = getAdminSdk();
    if (!ctx) {
      return res.status(503).json({ ok: false, error: adminInitError || "FIREBASE_SERVICE_ACCOUNT_JSON not configured." });
    }

    const title = String(req.body?.title || "").trim().slice(0, 100);
    const body = String(req.body?.body || "").trim().slice(0, 280);
    const url = String(req.body?.url || "/home").trim().slice(0, 200);
    const audience = ["all", "free", "premium", "selected"].includes(req.body?.audience)
      ? req.body.audience
      : "all";
    const targetUserIds: string[] = Array.isArray(req.body?.targetUserIds)
      ? req.body.targetUserIds.map((id: unknown) => String(id || "").trim()).filter(Boolean).slice(0, 200)
      : [];
    const scheduledFor = req.body?.scheduledFor ? String(req.body.scheduledFor).trim() : "";

    if (!title || !body) {
      return res.status(400).json({ ok: false, error: "Title and message body are required." });
    }
    if (audience === "selected" && targetUserIds.length === 0) {
      return res.status(400).json({ ok: false, error: "Provide at least one user ID for selected audience." });
    }

    try {
      const annRef = await ctx.db.collection("admin_announcements").add({
        title,
        body,
        url,
        audience,
        targetUserIds: audience === "selected" ? targetUserIds : [],
        createdBy: admin.uid,
        status: scheduledFor ? "scheduled" : "sending",
        scheduledFor: scheduledFor || null,
        delivered: 0,
        failed: 0,
        createdAt: FieldValue.serverTimestamp()
      });

      if (scheduledFor) {
        return res.json({ ok: true, id: annRef.id, status: "scheduled" });
      }

      const byUser = new Map<string, Array<{ id: string; token: string }>>();
      const seenTokenIds = new Set<string>();
      for (const activeField of ["isActive", "active"] as const) {
        const tokenSnap = await ctx.db
          .collection("user_device_tokens")
          .where(activeField, "==", true)
          .limit(500)
          .get()
          .catch(() => null);
        tokenSnap?.docs.forEach((d) => {
          if (seenTokenIds.has(d.id)) return;
          seenTokenIds.add(d.id);
          const data = d.data() || {};
          const uid = String(data.userId || "");
          const token = String(data.token || "");
          if (!uid || token.length < 10) return;
          if (audience === "selected" && !targetUserIds.includes(uid)) return;
          if (!byUser.has(uid)) byUser.set(uid, []);
          byUser.get(uid)!.push({ id: d.id, token });
        });
      }

      let delivered = 0;
      let failed = 0;
      for (const [uid, tokens] of byUser.entries()) {
        if (audience === "premium" || audience === "free") {
          const uSnap = await ctx.db.collection("users").doc(uid).get().catch(() => null);
          const isPaid = userHasPaidAccess(uSnap?.data(), deps.isServerAdminEmail);
          if (audience === "premium" && !isPaid) continue;
          if (audience === "free" && isPaid) continue;
        }

        const r = await sendMulticastAndCleanup(ctx, uid, tokens, {
          title,
          body,
          url,
          category: "announcements",
          tag: `ann-${annRef.id}`
        });
        delivered += r.delivered;
        failed += r.failed;

        await ctx.db.collection("notification_history").doc(`ann_${annRef.id}_${uid}`).set({
          userId: uid,
          type: "announcement",
          title,
          body,
          url,
          category: "announcements",
          status: r.delivered > 0 ? "delivered" : "failed",
          delivered: r.delivered,
          failed: r.failed,
          readStatus: "unread",
          read: false,
          createdAt: FieldValue.serverTimestamp()
        }, { merge: true });
      }

      await annRef.set({
        status: "sent",
        delivered,
        failed,
        sentAt: FieldValue.serverTimestamp()
      }, { merge: true });

      return res.json({ ok: true, id: annRef.id, status: "sent", delivered, failed });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Announcement failed" });
    }
  });

  // Admin: Recent delivery history
  app.get("/api/admin/notifications/history", async (req: Request, res: Response) => {
    const admin = await requireAdminVerified(req, res);
    if (!admin) return;
    const ctx = getAdminSdk();
    if (!ctx) return res.json({ ok: true, items: [], adminSdkConfigured: false });
    try {
      const snap = await ctx.db
        .collection("notification_history")
        .orderBy("createdAt", "desc")
        .limit(50)
        .get();
      const items = snap.docs.map((d) => {
        const data = d.data() || {};
        return {
          id: d.id,
          userId: data.userId || "",
          title: data.title || "",
          body: data.body || "",
          category: data.category || data.type || "general",
          status: data.status || "unknown",
          delivered: Number(data.delivered || 0),
          failed: Number(data.failed || 0),
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : (data.createdAt || null)
        };
      });
      return res.json({ ok: true, items, adminSdkConfigured: true });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Could not load history" });
    }
  });

  // Admin: Templates CRUD
  app.get("/api/admin/notifications/templates", async (req: Request, res: Response) => {
    const admin = await requireAdminVerified(req, res);
    if (!admin) return;
    const ctx = getAdminSdk();
    if (!ctx) return res.json({ ok: true, items: DEFAULT_TEMPLATES, usingDefaults: true });
    try {
      const snap = await ctx.db.collection("notification_templates").limit(200).get();
      if (snap.empty) {
        return res.json({ ok: true, items: DEFAULT_TEMPLATES, usingDefaults: true });
      }
      const items = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MessageTemplate, "id">) }));
      return res.json({ ok: true, items, usingDefaults: false });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Could not load templates" });
    }
  });

  app.post("/api/admin/notifications/templates", async (req: Request, res: Response) => {
    const admin = await requireAdminVerified(req, res);
    if (!admin) return;
    const ctx = getAdminSdk();
    if (!ctx) {
      return res.status(503).json({ ok: false, error: adminInitError || "FIREBASE_SERVICE_ACCOUNT_JSON not configured." });
    }
    const category = [
      "workout",
      "hydration",
      "nutrition",
      "motivation",
      "dailyHabit",
      "challenge",
      "progress",
      "cardio",
      "announcements"
    ].includes(req.body?.category)
      ? req.body.category
      : "workout";
    const title = String(req.body?.title || "").trim().slice(0, 100);
    const body = String(req.body?.body || "").trim().slice(0, 280);
    const url = String(req.body?.url || "/home").trim().slice(0, 200);
    const premiumOnly = Boolean(req.body?.premiumOnly);
    const id = req.body?.id ? String(req.body.id).trim().replace(/[^a-zA-Z0-9_-]/g, "") : "";
    if (!title || !body) return res.status(400).json({ ok: false, error: "Title and body required." });

    try {
      const payload = { category, title, body, url, premiumOnly, updatedAt: FieldValue.serverTimestamp() };
      if (id) {
        await ctx.db.collection("notification_templates").doc(id).set(payload, { merge: true });
        return res.json({ ok: true, id });
      }
      const ref = await ctx.db.collection("notification_templates").add(payload);
      return res.json({ ok: true, id: ref.id });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Could not save template" });
    }
  });

  app.delete("/api/admin/notifications/templates/:id", async (req: Request, res: Response) => {
    const admin = await requireAdminVerified(req, res);
    if (!admin) return;
    const ctx = getAdminSdk();
    if (!ctx) {
      return res.status(503).json({ ok: false, error: adminInitError || "FIREBASE_SERVICE_ACCOUNT_JSON not configured." });
    }
    const id = String(req.params.id || "").trim();
    if (!id) return res.status(400).json({ ok: false, error: "Template id required." });
    try {
      await ctx.db.collection("notification_templates").doc(id).delete();
      return res.json({ ok: true });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Could not delete template" });
    }
  });
}
