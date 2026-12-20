import type { Express, Request, Response } from "express";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { initializeApp, getApps, getApp, cert, type App as AdminApp } from "firebase-admin/app";
import { getFirestore as getAdminFirestore, type Firestore as AdminFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging as getAdminMessaging, type Messaging as AdminMessaging } from "firebase-admin/messaging";
import { getAuth as getAdminAuth } from "firebase-admin/auth";

export interface NotificationRoutesDeps {
  verifyFirebaseIdToken: (token: string) => Promise<{ uid: string; email?: string; email_verified?: boolean } | null>;
  isServerAdminEmail: (email?: string | null) => boolean;
}

interface MessageTemplate {
  id: string;
  category: "workout" | "hydration" | "nutrition" | "announcements";
  title: string;
  body: string;
  url: string;
  premiumOnly?: boolean;
}

const DEFAULT_TEMPLATES: MessageTemplate[] = [
  // Workout (8+ templates — free-safe defaults; premium templates explicitly marked)
  { id: "w1", category: "workout", title: "Ready for today?", body: "Your next session is waiting. Even 20 focused minutes builds momentum.", url: "/free-workout", premiumOnly: false },
  { id: "w2", category: "workout", title: "Stay consistent today", body: "Show up for today's workout and keep your streak moving forward.", url: "/free-workout", premiumOnly: false },
  { id: "w3", category: "workout", title: "Move your body", body: "Short sessions add up fast. Open today's training when you're ready.", url: "/cardio", premiumOnly: false },
  { id: "w4", category: "workout", title: "Time to train", body: "Start with a quick warm-up and focus on clean reps today.", url: "/free-workout", premiumOnly: false },
  { id: "w5", category: "workout", title: "Cardio check-in", body: "A brisk walk, run, or ride today keeps your energy high.", url: "/cardio", premiumOnly: false },
  { id: "w6", category: "workout", title: "Your session is ready", body: "Keep the habit simple: press Start and finish one round at a time.", url: "/free-workout", premiumOnly: false },
  { id: "w7", category: "workout", title: "Build today's win", body: "Consistency beats perfection. Log one workout or cardio session today.", url: "/progress-tracker", premiumOnly: false },
  { id: "w8", category: "workout", title: "Fresh start today", body: "No pressure to be perfect — just get today's movement in.", url: "/free-workout", premiumOnly: false },
  { id: "wp1", category: "workout", title: "Today's plan is ready", body: "Open your active challenge and complete today's scheduled drills.", url: "/daily-plan", premiumOnly: true },
  { id: "wp2", category: "workout", title: "Challenge check-in", body: "Keep your program moving — today's drills are queued for you.", url: "/challenges", premiumOnly: true },

  // Hydration (8 templates)
  { id: "h1", category: "hydration", title: "Water check", body: "Grab a full glass of water right now to stay sharp and hydrated.", url: "/progress-tracker" },
  { id: "h2", category: "hydration", title: "Hydration reminder", body: "Sip water before your next meal or workout session.", url: "/progress-tracker" },
  { id: "h3", category: "hydration", title: "Top up your bottle", body: "Staying hydrated helps energy, focus, and recovery all day.", url: "/progress-tracker" },
  { id: "h4", category: "hydration", title: "Quick water break", body: "Pause for 30 seconds and drink a glass of water.", url: "/progress-tracker" },
  { id: "h5", category: "hydration", title: "Stay refreshed", body: "Small sips throughout the day beat chugging at night.", url: "/progress-tracker" },
  { id: "h6", category: "hydration", title: "Recovery starts with water", body: "Keep water nearby while you train and recover today.", url: "/progress-tracker" },
  { id: "h7", category: "hydration", title: "Energy boost tip", body: "Feeling sluggish? Drink a cool glass of water first.", url: "/progress-tracker" },
  { id: "h8", category: "hydration", title: "Daily hydration goal", body: "A steady water habit supports every workout you do.", url: "/progress-tracker" },

  // Nutrition (8 templates — generic reminders free-safe, Nutrition Hub links premiumOnly)
  { id: "n1", category: "nutrition", title: "Fuel your day", body: "Aim for protein and whole foods at your next meal.", url: "/progress-tracker", premiumOnly: false },
  { id: "n2", category: "nutrition", title: "Simple meal tip", body: "Pair lean protein with vegetables or fruit for steady energy.", url: "/progress-tracker", premiumOnly: false },
  { id: "n3", category: "nutrition", title: "Mindful eating", body: "Slow down at meals and notice when you feel comfortably full.", url: "/progress-tracker", premiumOnly: false },
  { id: "n4", category: "nutrition", title: "Watch added sugar", body: "Swap one sugary drink for water or unsweetened tea today.", url: "/progress-tracker", premiumOnly: false },
  { id: "n5", category: "nutrition", title: "Smart snack idea", body: "Fruit, nuts, yogurt, or boiled eggs keep cravings calm.", url: "/progress-tracker", premiumOnly: false },
  { id: "n6", category: "nutrition", title: "Balance your plate", body: "Fill half your plate with veggies and include quality protein.", url: "/progress-tracker", premiumOnly: false },
  { id: "n7", category: "nutrition", title: "Prep ahead", body: "Keeping whole-food options ready makes healthy choices easy.", url: "/progress-tracker", premiumOnly: false },
  { id: "n8", category: "nutrition", title: "Steady fuel", body: "Consistent balanced meals support recovery after training.", url: "/progress-tracker", premiumOnly: false },
  { id: "np1", category: "nutrition", title: "Log today's meals", body: "Track your food and sugar intake in your Nutrition Hub.", url: "/nutrition", premiumOnly: true },

  // Announcements fallback (8 templates)
  { id: "a1", category: "announcements", title: "Keep going strong", body: "Every logged session moves you closer to your goal.", url: "/home" },
  { id: "a2", category: "announcements", title: "Small wins count", body: "Track your progress and celebrate showing up today.", url: "/progress-tracker" },
  { id: "a3", category: "announcements", title: "Community momentum", body: "Stay consistent with your weekly fitness routine.", url: "/home" },
  { id: "a4", category: "announcements", title: "Check your progress", body: "Review your recent cardio and workout stats anytime.", url: "/progress-tracker" },
  { id: "a5", category: "announcements", title: "Stay ready", body: "Consistency is built one ordinary day at a time.", url: "/home" },
  { id: "a6", category: "announcements", title: "Track a cardio session", body: "Log an outdoor run, walk, ride, or indoor session today.", url: "/cardio" },
  { id: "a7", category: "announcements", title: "Stronger every week", body: "Keep focusing on good form, water, and solid sleep.", url: "/home" },
  { id: "a8", category: "announcements", title: "AlexFitnessHub tip", body: "Keep your phone screen on while tracking outdoor GPS cardio.", url: "/cardio" }
];

interface AdminSdkContext {
  app: AdminApp;
  db: AdminFirestore;
  messaging: AdminMessaging;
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

    cachedAdminCtx = { app, db, messaging, databaseId: databaseId || "(default)" };
    adminInitError = null;
    console.log(`[Notifications] Firebase Admin SDK initialized (db: ${databaseId || "(default)"})`);
    return cachedAdminCtx;
  } catch (err: any) {
    adminInitError = err?.message || "Invalid FIREBASE_SERVICE_ACCOUNT_JSON";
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

function getLocalClock(now: Date, timeZone: string): { dateKey: string; minutes: number; dayOfYear: number } {
  let tz = "UTC";
  try {
    Intl.DateTimeFormat(undefined, { timeZone }).format(now);
    tz = timeZone;
  } catch {
    tz = "UTC";
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(now);

  const get = (t: string) => parts.find((p) => p.type === t)?.value || "00";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  let hour = parseInt(get("hour"), 10);
  if (hour === 24) hour = 0;
  const minute = parseInt(get("minute"), 10);

  const startOfYear = Date.UTC(parseInt(year, 10), 0, 1);
  const currentDay = Date.UTC(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10));
  const dayOfYear = Math.floor((currentDay - startOfYear) / 86400000) + 1;

  return {
    dateKey: `${year}-${month}-${day}`,
    minutes: hour * 60 + minute,
    dayOfYear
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
  payload: { title: string; body: string; url: string; category: string; tag?: string }
): Promise<{ delivered: number; failed: number }> {
  let delivered = 0;
  let failed = 0;
  if (tokens.length === 0) return { delivered, failed };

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
        tag: payload.tag || `afh-${payload.category}`
      },
      webpush: {
        notification: {
          icon: "/icons/icon-192.png",
          badge: "/icons/icon-192.png"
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
        const code = r.error.code || "";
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

      // Process paginated enabled user settings
      let lastDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;
      const pageSize = 200;

      while (true) {
        let q: FirebaseFirestore.Query = ctx.db
          .collection("user_notification_settings")
          .where("enabled", "==", true)
          .orderBy("__name__")
          .limit(pageSize);
        if (lastDoc) q = q.startAfter(lastDoc);

        const snap = await q.get();
        if (snap.empty) break;

        for (const docSnap of snap.docs) {
          usersScanned++;
          const settings = docSnap.data() || {};
          const uid = settings.userId || docSnap.id;
          const tz = typeof settings.timezone === "string" && settings.timezone ? settings.timezone : "UTC";
          const clock = getLocalClock(now, tz);

          if (!isInWindow15(clock.minutes, settings.preferredTime || "07:30")) {
            skippedCount++;
            continue;
          }
          if (isInQuietHours(clock.minutes, settings.quietHoursStart, settings.quietHoursEnd)) {
            skippedCount++;
            continue;
          }

          // Idempotent daily lock so retries never duplicate messages
          const lockRef = ctx.db.collection("notification_history").doc(`daily_${uid}_${clock.dateKey}`);
          try {
            await lockRef.create({
              userId: uid,
              type: "daily",
              dateKey: clock.dateKey,
              status: "processing",
              read: false,
              createdAt: FieldValue.serverTimestamp()
            });
          } catch {
            // Already sent or processing today
            skippedCount++;
            continue;
          }

          const userDoc = await ctx.db.collection("users").doc(uid).get().catch(() => null);
          const isPaid = userHasPaidAccess(userDoc?.data(), deps.isServerAdminEmail);

          // Skip workout reminder if today's workout is already done
          const progressSnap = await ctx.db
            .collection("workout_progress")
            .doc(`${uid}_${clock.dateKey}`)
            .get()
            .catch(() => null);
          const workoutDoneToday = Boolean(
            progressSnap?.exists && (progressSnap.data()?.setsCompleted || 0) > 0
          );

          const cats = settings.categories || {};
          const allowedCats: Array<MessageTemplate["category"]> = [];
          if (cats.workout !== false && !workoutDoneToday) allowedCats.push("workout");
          if (cats.hydration !== false) allowedCats.push("hydration");
          if (cats.nutrition !== false) allowedCats.push("nutrition");
          if (cats.announcements !== false) allowedCats.push("announcements");

          if (allowedCats.length === 0) {
            await lockRef.delete().catch(() => {});
            skippedCount++;
            continue;
          }

          const chosenCat = allowedCats[clock.dayOfYear % allowedCats.length];
          const candidates = pool.filter(
            (t) => t.category === chosenCat && (isPaid || !t.premiumOnly)
          );
          const tpl = candidates.length > 0
            ? candidates[clock.dayOfYear % candidates.length]
            : DEFAULT_TEMPLATES.find((t) => t.category === "hydration")!;

          const tokenSnap = await ctx.db
            .collection("user_device_tokens")
            .where("userId", "==", uid)
            .where("active", "==", true)
            .limit(20)
            .get();

          const tokens = tokenSnap.docs
            .map((t) => ({ id: t.id, token: String(t.data()?.token || "") }))
            .filter((t) => t.token.length >= 10);

          if (tokens.length === 0) {
            await lockRef.set({
              title: tpl.title,
              body: tpl.body,
              category: chosenCat,
              url: tpl.url,
              status: "no_tokens",
              delivered: 0,
              failed: 0
            }, { merge: true });
            skippedCount++;
            continue;
          }

          const result = await sendMulticastAndCleanup(ctx, uid, tokens, {
            title: tpl.title,
            body: tpl.body,
            url: tpl.url,
            category: chosenCat,
            tag: `daily-${clock.dateKey}`
          });

          await lockRef.set({
            title: tpl.title,
            body: tpl.body,
            category: chosenCat,
            url: tpl.url,
            status: result.delivered > 0 ? "delivered" : "failed",
            delivered: result.delivered,
            failed: result.failed
          }, { merge: true });

          sentCount += result.delivered;
          failedCount += result.failed;
        }

        lastDoc = snap.docs[snap.docs.length - 1];
        if (snap.size < pageSize) break;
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

      return res.json({
        ok: true,
        usersScanned,
        sentCount,
        skippedCount,
        failedCount,
        announcementsSent
      });
    } catch (err: any) {
      console.error("[Cron Notifications Error]", err);
      return res.status(500).json({ ok: false, error: err?.message || "Cron execution failed" });
    }
  });

  // Admin: Status (no secrets leaked)
  app.get("/api/admin/notifications/status", async (req: Request, res: Response) => {
    const admin = await requireAdminVerified(req, res);
    if (!admin) return;
    const ctx = getAdminSdk();
    return res.json({
      ok: true,
      adminSdkConfigured: Boolean(ctx),
      cronSecretConfigured: Boolean((process.env.CRON_SECRET || "").trim()),
      vapidConfigured: Boolean((process.env.VITE_FIREBASE_VAPID_KEY || "").trim()),
      databaseId: ctx?.databaseId || null,
      note: ctx ? "Ready to send push notifications." : (adminInitError || "Set FIREBASE_SERVICE_ACCOUNT_JSON to enable server sends.")
    });
  });

  // Admin: Send test push to current admin user
  app.post("/api/admin/notifications/test-self", async (req: Request, res: Response) => {
    const admin = await requireAdminVerified(req, res);
    if (!admin) return;
    const ctx = getAdminSdk();
    if (!ctx) {
      return res.status(503).json({ ok: false, error: adminInitError || "FIREBASE_SERVICE_ACCOUNT_JSON not configured." });
    }
    try {
      const tokenSnap = await ctx.db
        .collection("user_device_tokens")
        .where("userId", "==", admin.uid)
        .where("active", "==", true)
        .limit(20)
        .get();
      const tokens = tokenSnap.docs
        .map((d) => ({ id: d.id, token: String(d.data()?.token || "") }))
        .filter((t) => t.token.length >= 10);

      if (tokens.length === 0) {
        return res.status(400).json({
          ok: false,
          error: "No active push device registered for your account yet. Turn on Push in Settings first."
        });
      }

      const result = await sendMulticastAndCleanup(ctx, admin.uid, tokens, {
        title: "AlexFitnessHub Test",
        body: "Push notifications are working on this device.",
        url: "/settings",
        category: "announcements",
        tag: "afh-test"
      });

      await ctx.db.collection("notification_history").add({
        userId: admin.uid,
        type: "test",
        title: "AlexFitnessHub Test",
        body: "Push notifications are working on this device.",
        url: "/settings",
        category: "announcements",
        status: result.delivered > 0 ? "delivered" : "failed",
        delivered: result.delivered,
        failed: result.failed,
        read: false,
        createdAt: FieldValue.serverTimestamp()
      });

      return res.json({ ok: true, ...result });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || "Test send failed" });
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
    const audience = ["all", "free", "premium"].includes(req.body?.audience) ? req.body.audience : "all";
    const scheduledFor = req.body?.scheduledFor ? String(req.body.scheduledFor).trim() : "";

    if (!title || !body) {
      return res.status(400).json({ ok: false, error: "Title and message body are required." });
    }

    try {
      const annRef = await ctx.db.collection("admin_announcements").add({
        title,
        body,
        url,
        audience,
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

      const tokenSnap = await ctx.db
        .collection("user_device_tokens")
        .where("active", "==", true)
        .limit(500)
        .get();

      const byUser = new Map<string, Array<{ id: string; token: string }>>();
      tokenSnap.docs.forEach((d) => {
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
        if (audience !== "all") {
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
    const category = ["workout", "hydration", "nutrition", "announcements"].includes(req.body?.category)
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
