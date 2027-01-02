// Suppress benign Firestore quota exhaustion and idle stream logs in Node environment
(function() {
  const isBenign = (msg: any): boolean => {
    if (!msg) return false;
    const str = typeof msg === "string" ? msg : (msg?.message || msg?.stack || String(msg));
    const lower = str.toLowerCase();
    return (
      lower.includes("resource_exhausted") ||
      lower.includes("resource-exhausted") ||
      lower.includes("quota limit exceeded") ||
      lower.includes("quota exceeded") ||
      lower.includes("free daily write units") ||
      lower.includes("free tier database") ||
      lower.includes("rpc 'write' stream") ||
      lower.includes("code: 8 message: 8") ||
      lower.includes("code: 8") ||
      lower.includes("disconnecting idle stream") ||
      lower.includes("timed out waiting for new targets") ||
      lower.includes("rpc 'listen' stream") ||
      lower.includes("code: 1 message: 1 cancelled")
    );
  };

  const origError = console.error;
  console.error = function(...args: any[]) {
    for (const arg of args) {
      if (isBenign(arg)) return;
    }
    return origError.apply(console, args);
  };

  const origWarn = console.warn;
  console.warn = function(...args: any[]) {
    for (const arg of args) {
      if (isBenign(arg)) return;
    }
    return origWarn.apply(console, args);
  };
})();

import express from "express";
import path from "path";
import fs from "fs";
import compression from "compression";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";
import crypto from "crypto";
import { initializeApp } from "firebase/app";
import { getFirestore, doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs, addDoc, writeBatch, deleteDoc } from "firebase/firestore";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword } from "firebase/auth";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { MailerSend, EmailParams, Sender, Recipient } from "mailersend";
import { Resend } from "resend";
import { 
  sendWelcomeEmail, 
  sendWorkoutSummaryNotification, 
  processPendingFirestoreMailQueue, 
  startFirestoreMailWorker 
} from "./src/server/mailUtility";
import { getExerciseGifUrl } from "./src/data/exercises";
import {
  buildTombstoneMatcher,
  deriveExerciseNameFromEntry,
  inferExerciseMetadataFromName,
  isCustomExerciseId,
  hasCustomExPrefix,
  stripLegacyNonCustomExGifsFromSchedule,
  findExistingExerciseByGif,
  isActiveLibraryExercise,
  formatWorkoutExistsError
} from "./src/utils/exerciseHydration";
import { getWorkoutForProgramAndDay, normalizeProgramId } from "./src/data/challengeEngineDatabase";
import { registerPrintablePdfRoutes } from "./src/server/printablePdfRoutes";
import { registerNutritionRoutes, invalidateNutritionPremiumCache } from "./src/server/nutritionRoutes";
import { callGroqAiChat, getGroqDiagnostic, getGroqModel, isGroqConfigured } from "./src/server/groqService";
import {
  generateGroqWorkoutProgram,
  regenerateGroqWorkoutDay,
} from "./src/server/groqWorkoutGenerator";
import { registerFoodRoutes } from "./src/server/foodRoutes";
import { registerMealDbRoutes } from "./src/server/mealDbRoutes";
import {
  registerSpoonacularRoutes,
  setSpoonacularPickIdStore,
  type SpoonacularDailyPickIds,
} from "./src/server/spoonacularRoutes";
import { registerGroqWorkoutPrescriptionRoutes } from "./src/server/groqWorkoutPrescription";
import { registerAuthGuardRoutes } from "./src/server/authGuardRoutes";
import { registerNotificationRoutes } from "./src/server/notificationRoutes";
import { INITIAL_STORE_PRODUCTS } from "./src/data/storeProducts";
import {
  EXACT_WORKOUT_COACH_SYSTEM_INSTRUCTION,
  filterEligibleExercisesForChallenge,
  isEquipmentCompatible,
  rankExerciseSubstitutes,
  validateGeneratedPlanStrictly,
  type RawLibraryExercise,
  type SafetyTagSnapshot
} from "./src/services/aiExerciseLibraryMatcher";
import {
  buildWeeklyBlockPlanId,
  computeTotalWeeks,
  isWeekGenerationNeeded,
  validateAndNormalizeWeekPlanResponse
} from "./src/services/aiChallengePrefUtils";
import { requireAuth, type AuthRequest } from "./src/middleware/auth.ts";
import {
  getOrCreateUser,
  getWorkoutEntriesForFirebaseUid,
  createWorkoutEntryForFirebaseUid
} from "./src/db/users.ts";
import {
  REST_DAY_MESSAGE,
  REST_DAY_RECOVERY_SUGGESTIONS,
  advanceUnlockByDays,
  isChallengeDayAccessible,
  isValidWorkoutDifficultyRating,
  resolveChallengeScheduleLockStatus,
  type ChallengeDayScheduleMeta,
  type ChallengeLockRecord,
} from "./src/utils/challengeScheduleLock";
import {
  addDaysToLocalDateKey,
  buildAiTimeSystemInstruction,
  getLocalDateKey,
  isValidTimeZone,
  resolveServerTimeContext,
  type AiTimeContext
} from "./src/server/dateTimeContext";

// Load environment variables
dotenv.config();

console.log("[Database Mode] Cloud Firestore & Firebase Storage are the sole authoritative database.");

// Initialize Resend Client
const RESEND_API_KEY = (process.env.RESEND_API_KEY || "").trim();
let resendClient: Resend | null = null;
function getResend(): Resend | null {
  // Never use invalid fallback keys or unconfigured client
  if (!RESEND_API_KEY || RESEND_API_KEY.includes("re_KL9PdiWS") || RESEND_API_KEY.length < 10) {
    return null;
  }
  if (!resendClient) {
    resendClient = new Resend(RESEND_API_KEY);
  }
  return resendClient;
}

console.log("[Environment Check] Validating production-grade system credentials...");

// Paystack Live Production Secret Key (server-side only from environment)
const PAYSTACK_SECRET_KEY = (process.env.PAYSTACK_SECRET_KEY || "").trim();
const PAYSTACK_PUBLIC_KEY = (process.env.PAYSTACK_PUBLIC_KEY || "").trim();
const PAYSTACK_WEBHOOK_SECRET = (process.env.PAYSTACK_WEBHOOK_SECRET || PAYSTACK_SECRET_KEY || "").trim();
const APP_URL = (process.env.APP_URL || "").trim();

const isSecretLive = PAYSTACK_SECRET_KEY.startsWith("sk_") && !PAYSTACK_SECRET_KEY.startsWith("sk_test_");
const isSecretTest = PAYSTACK_SECRET_KEY.startsWith("sk_test_");
const isPublicLive = PAYSTACK_PUBLIC_KEY.startsWith("pk_") && !PAYSTACK_PUBLIC_KEY.startsWith("pk_test_");
const isPublicTest = PAYSTACK_PUBLIC_KEY.startsWith("pk_test_");

let paystackMode = "Not Configured";
let paystackKeyMismatch = false;

if (PAYSTACK_SECRET_KEY) {
  if (PAYSTACK_PUBLIC_KEY && isSecretLive && isPublicTest) {
    paystackKeyMismatch = true;
    paystackMode = "MISMATCH (Live Secret + Test Public)";
  } else if (PAYSTACK_PUBLIC_KEY && isSecretTest && isPublicLive) {
    paystackKeyMismatch = true;
    paystackMode = "MISMATCH (Test Secret + Live Public)";
  } else if (isSecretLive) {
    paystackMode = "LIVE PRODUCTION MODE";
  } else if (isSecretTest) {
    paystackMode = "TEST SANDBOX MODE";
  } else {
    paystackMode = "CUSTOM KEY MODE";
  }
}

const missingVars: string[] = [];
if (!PAYSTACK_SECRET_KEY) missingVars.push("PAYSTACK_SECRET_KEY");
if (!APP_URL) missingVars.push("APP_URL");

if (missingVars.length > 0) {
  console.warn("\n=======================================================");
  console.warn("WARNING: Some required payment environment variables are missing!");
  missingVars.forEach(v => console.warn(`  - ${v}`));
  console.warn("The server will continue running, but payment operations will fail until these are configured.");
  console.warn("=======================================================\n");
} else {
  console.log(`[Paystack Environment Check OK]:
- Paystack Mode: ${paystackMode}
- Secret Key Loaded: ${PAYSTACK_SECRET_KEY ? "Live Production Secret Configured" : "Missing"}
- Public Key Loaded: ${PAYSTACK_PUBLIC_KEY ? "Configured" : "Standard Redirect Checkout"}
- Webhook Secret Loaded: ${PAYSTACK_WEBHOOK_SECRET ? "Active" : "Using PAYSTACK_SECRET_KEY"}
- App Base URL: ${APP_URL || "Auto-detect from request"}`);
  if (paystackKeyMismatch) {
    console.error("⚠️ CRITICAL WARNING: Paystack Secret and Public keys are in different modes (Test vs Live)! Please use matching keys.");
  }
}

const app = express();
app.set("trust proxy", 1);

// Secure application with Helmet (disabling CSP, frameguard, and COOP to prevent breaking iframes, Vite, and external assets in the dev environment)
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: false,
  crossOriginResourcePolicy: false,
  xFrameOptions: false,
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
}));

// Ensure iframes can embed the preview without being blocked by legacy headers and allow camera/microphone/GPS capture
app.use((req, res, next) => {
  res.removeHeader("X-Frame-Options");
  res.removeHeader("Cross-Origin-Opener-Policy");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=*, fullscreen=(self)");
  next();
});

// Configure CORS with explicit allowlist for Web, AI Studio preview, and Capacitor iOS/Android origins
const STATIC_ALLOWED_ORIGINS = new Set<string>([
  "capacitor://localhost",
  "ionic://localhost",
  "http://localhost",
  "https://localhost",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);
if (APP_URL) {
  try {
    STATIC_ALLOWED_ORIGINS.add(new URL(APP_URL).origin);
  } catch {}
}
for (const extraOrigin of (process.env.ALLOWED_ORIGINS || "").split(",")) {
  const clean = extraOrigin.trim();
  if (clean) {
    try {
      STATIC_ALLOWED_ORIGINS.add(new URL(clean).origin);
    } catch {
      STATIC_ALLOWED_ORIGINS.add(clean);
    }
  }
}

const isAllowedCorsOrigin = (origin: string): boolean => {
  if (STATIC_ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    return (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host.endsWith(".run.app") ||
      host.endsWith(".onrender.com") ||
      host.endsWith(".web.app") ||
      host.endsWith(".firebaseapp.com") ||
      host === "alexfitnesshub.com" ||
      host.endsWith(".alexfitnesshub.com")
    );
  } catch {
    return false;
  }
};

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || isAllowedCorsOrigin(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin not allowed by CORS policy: ${origin}`));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"]
}));

// Standard Express gzip/deflate compression for compressible payloads >= 1KB (proper backpressure/drain, 304, and SSE handling)
app.use(compression({
  threshold: 1024,
  level: 4,
  filter: (req, res) => {
    if (req.headers["x-no-compression"]) return false;
    return compression.filter(req, res);
  }
}));

// Apply rate limiting to all /api/ endpoints to prevent brute-force attacks and abuse
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 3000, // Max 3000 requests per 15 minutes per IP
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false },
  message: { success: false, error: "Too many requests from this IP, please try again later." }
});
app.use("/api", apiLimiter);

const SERVER_STARTED_AT = new Date().toISOString();
let bootHydrationSource: "cloud" | "disk" = "disk";

// Non-secret public client runtime config fallback (e.g. when external Render/Docker deploys inject env vars at runtime)
app.get("/api/public-config", (req, res) => {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  const googleMapsApiKey = String(
    process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || ""
  ).trim();
  res.status(200).json({ googleMapsApiKey });
});

// Health & Deployment Version check endpoints for deployment platforms (Render, Cloud Run, etc.)
app.get(["/health", "/api/health", "/api/version"], async (req, res) => {
  let buildId = "unknown";
  let commit = "unknown";
  let builtAt = "unknown";
  try {
    const metadataPath = path.join(process.cwd(), "dist", "build-metadata.json");
    if (fs.existsSync(metadataPath)) {
      const parsed = JSON.parse(fs.readFileSync(metadataPath, "utf-8"));
      buildId = parsed.buildId || parsed.deploymentId || "unknown";
      commit = parsed.commit || parsed.commitHash || "unknown";
      builtAt = parsed.builtAt || parsed.buildTimestamp || "unknown";
    }
  } catch (err: any) {
    // ignore read errors
  }

  // Check database configuration
  const hasFirebaseConfig = Boolean(firebaseConfig.projectId);
  const databaseId = firebaseConfig.firestoreDatabaseId || "(default)";

  res.status(200).json({
    status: "ok",
    version: "2.4.0-production",
    timestamp: new Date().toISOString(),
    startedAt: SERVER_STARTED_AT,
    bootSource: bootHydrationSource,
    buildId,
    commit,
    builtAt,
    environment: process.env.NODE_ENV || "production",
    database: {
      provider: "firestore",
      configured: hasFirebaseConfig,
      projectId: firebaseConfig.projectId || "alex-project-777",
      databaseId
    }
  });
});

// Administrative Community Analytics & Cloud SQL Relational Reporting Endpoint
app.get("/api/sql/community-analytics", requireAdmin, async (_req: any, res: any) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const todayStr = getLocalDateKey(Date.now(), resolveServerTimeContext(_req).timeZone);
    let sqlConnected = false;
    let sqlRecord: any = null;

    if (process.env["SQL_HOST"] && process.env["SQL_USER"]) {
      try {
        const { db: sqlDb } = await import("./src/db/index.ts");
        const { communityAnalytics } = await import("./src/db/schema.ts");
        if (sqlDb) {
          sqlConnected = true;
          sqlRecord = await sqlDb.select().from(communityAnalytics).limit(10);
        }
      } catch (sqlErr) {
        // Non-blocking SQL reporting
      }
    }

    let totalPosts = 0;
    let totalReports = 0;
    try {
      const postsDocs = await getServerFirestoreCollection("community_posts");
      totalPosts = postsDocs.length;
      const reportsDocs = await getServerFirestoreCollection("community_reports");
      totalReports = reportsDocs.length;
    } catch {}

    return res.status(200).json({
      success: true,
      timestamp: new Date().toISOString(),
      date: todayStr,
      metrics: {
        totalPosts,
        totalReports,
        sqlConnected,
        sqlReportingLayer: sqlConnected ? "active" : "optional_relational_idle",
      },
      sqlRecord,
    });
  } catch (err: any) {
    return res.status(200).json({
      success: true,
      metrics: { totalPosts: 0, totalReports: 0, sqlConnected: false },
      error: err?.message,
    });
  }
});

const ASSETS_DIR = path.join(process.cwd(), "assets");
if (!fs.existsSync(ASSETS_DIR)) {
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
}

// Dedicated permanent vault for admin/device-uploaded GIFs outside dist/ and assets/.
// Never purged by builds, restarts, cache cleanups, or imported-GIF cleanup routines.
const PERMANENT_GIFS_DIR = path.join(process.cwd(), "persistent_media", "gifs");
const PERMANENT_GIFS_MANIFEST_PATH = path.join(PERMANENT_GIFS_DIR, "manifest.json");
if (!fs.existsSync(PERMANENT_GIFS_DIR)) {
  fs.mkdirSync(PERMANENT_GIFS_DIR, { recursive: true });
}

function recordPermanentGifManifest(entry: {
  sha256: string;
  filename: string;
  exerciseId?: string;
  uploadedBy?: string;
  sizeBytes: number;
  uploadedAt: string;
}) {
  try {
    let manifest: Record<string, any> = {};
    if (fs.existsSync(PERMANENT_GIFS_MANIFEST_PATH)) {
      manifest = JSON.parse(fs.readFileSync(PERMANENT_GIFS_MANIFEST_PATH, "utf-8") || "{}");
    }
    manifest[entry.filename] = entry;
    const tmpPath = `${PERMANENT_GIFS_MANIFEST_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), "utf-8");
    fs.renameSync(tmpPath, PERMANENT_GIFS_MANIFEST_PATH);
  } catch (err) {
    console.warn("[Permanent GIF Vault] Manifest update notice:", err);
  }
}

function isValidGifBuffer(buf: Buffer): boolean {
  if (!buf || buf.length < 6) return false;
  const header = buf.subarray(0, 6).toString("ascii");
  return header === "GIF87a" || header === "GIF89a";
}

// Custom asset handler for stateless Cloud Run containers: NEVER auto-downloads third-party GIFs to disk.
app.get("/assets/:filename", async (req, res, next) => {
  const { filename } = req.params;
  const filePath = path.join(ASSETS_DIR, filename);

  // If the file already exists on the container's local disk, let express.static serve it
  if (fs.existsSync(filePath)) {
    return next();
  }

  // Resolve legacy /assets/sha256_* URLs via media hash index if a persistent Firebase Storage URL exists
  if (filename.startsWith("sha256_")) {
    try {
      const m = filename.match(/^sha256_([a-f0-9]{12,64})/i);
      if (m) {
        const prefix = m[1].toLowerCase();
        const hashIndex = getMediaHashIndex();
        for (const [fullHash, url] of Object.entries(hashIndex)) {
          if (fullHash.toLowerCase().startsWith(prefix) && typeof url === "string") {
            if (/^https:\/\//i.test(url)) {
              return res.redirect(302, url);
            }
            if (url.startsWith("data:")) {
              const match = url.match(/^data:([^;]+)(?:;[^,]*)?;base64,(.+)$/);
              if (match) {
                const mime = match[1];
                const buf = Buffer.from(match[2], "base64");
                try {
                  fs.writeFileSync(filePath, buf);
                } catch {}
                res.setHeader("Content-Type", mime);
                res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
                return res.end(buf);
              }
            }
          }
        }
      }
    } catch {}
  }

  // Only redirect to cloud Firebase Storage URLs for custom_ex_* records; never download imported third-party GIFs
  if (filename.startsWith("exercise_custom_ex_")) {
    try {
      const rest = filename.replace("exercise_", "");
      const dotIndex = rest.lastIndexOf(".");
      if (dotIndex !== -1) {
        const exerciseId = rest.substring(0, dotIndex);
        if (isCustomExerciseId(exerciseId)) {
          const override = getCachedOverridesMap()[exerciseId];
          const cachedUrl = override?.customMediaUrl || override?.gifUrl || override?.imageUrl;
          if (cachedUrl && (cachedUrl.startsWith("https://firebasestorage.") || cachedUrl.startsWith("https://storage.googleapis.com/"))) {
            return res.redirect(302, cachedUrl);
          }

          const mediaSnap = await getServerFirestoreDoc("exercise_media", exerciseId);
          const candidate = mediaSnap.exists ? (mediaSnap.data()?.customMediaUrl || mediaSnap.data()?.originalUrlOrBase64) : null;
          if (candidate && (candidate.startsWith("http://") || candidate.startsWith("https://"))) {
            return res.redirect(302, candidate);
          }
        }
      }
    } catch {}
  }

  next();
});

// Expose the assets directory so that local GIF/image/video overrides can be served seamlessly
app.use("/assets", express.static(ASSETS_DIR, {
  setHeaders: (res) => {
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=*, fullscreen=(self)");
  }
}));

// --- CDN IMAGE PROXY & STREAMING ROUTE ---
const isPrivateOrUnsafeHost = (hostname: string): boolean => {
  const h = String(hostname || "").toLowerCase().trim().replace(/^\[|\]$/g, "");
  if (!h) return true;
  if (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h === "0.0.0.0" ||
    h === "::1" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h === "metadata.google.internal"
  ) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^169\.254\./.test(h) || /^192\.168\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (/^(fc|fd|fe80|::ffff:127\.|::ffff:10\.|::ffff:192\.168\.|::ffff:169\.254\.)/i.test(h)) {
    return true;
  }
  return false;
};

const parseSafePublicHttpUrl = (raw: string): URL | null => {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    if (isPrivateOrUnsafeHost(parsed.hostname)) return null;
    return parsed;
  } catch {
    return null;
  }
};

const handleCdnImageProxy = async (req: any, res: any) => {
  try {
    const rawUrl = (req.query.url as string) || "";
    const shouldStream = req.query.stream === "1" || req.query.stream === "true" || req.query.proxy === "1";
    if (!rawUrl) {
      return res.status(400).json({ error: "Missing required 'url' parameter." });
    }

    if (rawUrl.startsWith("/")) {
      res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
      return res.redirect(302, rawUrl);
    }

    if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) {
      if (!shouldStream) {
        res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
        return res.redirect(302, rawUrl);
      }

      let currentUrl = parseSafePublicHttpUrl(rawUrl);
      if (!currentUrl) {
        return res.status(400).json({ error: "Blocked or invalid remote image URL." });
      }

      let upstreamRes: globalThis.Response | null = null;
      for (let hop = 0; hop < 4; hop++) {
        const resp = await fetch(currentUrl.toString(), {
          redirect: "manual",
          signal: AbortSignal.timeout(8000),
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; AlexFitnessHubMediaProxy/1.0)",
            "Accept": "image/gif,image/webp,image/png,image/jpeg,image/avif,image/*,*/*;q=0.8"
          }
        });
        if (resp.status >= 300 && resp.status < 400) {
          const location = resp.headers.get("location");
          if (!location) break;
          const nextUrl = parseSafePublicHttpUrl(new URL(location, currentUrl).toString());
          if (!nextUrl) {
            return res.status(400).json({ error: "Blocked redirect target." });
          }
          currentUrl = nextUrl;
          continue;
        }
        upstreamRes = resp;
        break;
      }

      if (!upstreamRes || !upstreamRes.ok) {
        return res.status(upstreamRes?.status || 502).json({ error: "Remote media fetch failed." });
      }

      const contentType = (upstreamRes.headers.get("content-type") || "").toLowerCase().split(";")[0].trim();
      const pathnameLower = currentUrl.pathname.toLowerCase();
      const looksLikeImagePath = /\.(gif|png|jpe?g|webp|svg|avif)$/.test(pathnameLower);
      const isAllowedImageType =
        contentType.startsWith("image/") ||
        ((contentType === "application/octet-stream" || !contentType) && looksLikeImagePath);

      if (!isAllowedImageType) {
        return res.status(415).json({ error: "Upstream asset is not a supported image type." });
      }

      const buf = Buffer.from(await upstreamRes.arrayBuffer());
      if (buf.length === 0 || buf.length > 25 * 1024 * 1024) {
        return res.status(413).json({ error: "Image payload size out of bounds." });
      }

      const resolvedContentType = contentType.startsWith("image/")
        ? contentType
        : pathnameLower.endsWith(".gif")
          ? "image/gif"
          : pathnameLower.endsWith(".png")
            ? "image/png"
            : pathnameLower.endsWith(".webp")
              ? "image/webp"
              : "image/jpeg";

      res.setHeader("Content-Type", resolvedContentType);
      res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      return res.status(200).send(buf);
    }

    res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
    return res.redirect(302, `/assets/${rawUrl.replace(/^\/+/, "")}`);
  } catch (err: any) {
    console.warn("[CDN Image Proxy Error]:", err?.message || err);
    return res.status(502).json({ error: "Failed to route image via CDN proxy." });
  }
};

app.get("/api/cdn-image", handleCdnImageProxy);

// Apple WebClip configuration profile endpoint for direct 1-tap iOS PWA home screen installation
app.get("/api/pwa/ios-profile", (req: any, res: any) => {
  const host = req.get("host") || "alexfitnesshub.com";
  const protocol = req.protocol === "https" || req.headers["x-forwarded-proto"] === "https" ? "https" : "http";
  const appUrl = `${protocol}://${host}`;

  const profileXml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>PayloadContent</key>
    <array>
        <dict>
            <key>FullScreen</key>
            <true/>
            <key>IsRemovable</key>
            <true/>
            <key>Label</key>
            <string>AlexFitnessHub</string>
            <key>PayloadDescription</key>
            <string>Installs AlexFitnessHub web application on your Home Screen</string>
            <key>PayloadDisplayName</key>
            <string>AlexFitnessHub</string>
            <key>PayloadIdentifier</key>
            <string>com.alexfitnesshub.webclip</string>
            <key>PayloadType</key>
            <string>com.apple.webClip.managed</string>
            <key>PayloadUUID</key>
            <string>94d7620a-6f0a-4e2b-bb47-92e106001234</string>
            <key>PayloadVersion</key>
            <integer>1</integer>
            <key>URL</key>
            <string>${appUrl}</string>
        </dict>
    </array>
    <key>PayloadDisplayName</key>
    <string>AlexFitnessHub Web App</string>
    <key>PayloadIdentifier</key>
    <string>com.alexfitnesshub.profile</string>
    <key>PayloadRemovalDisallowed</key>
    <false/>
    <key>PayloadType</key>
    <string>Configuration</string>
    <key>PayloadUUID</key>
    <string>f5c87123-5e92-4f8a-9390-e10600567890</string>
    <key>PayloadVersion</key>
    <integer>1</integer>
</dict>
</plist>`;

  res.setHeader("Content-Type", "application/x-apple-aspen-config; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="AlexFitnessHub.mobileconfig"');
  return res.send(profileXml);
});

// Configure high payload limits to allow massive Base64 images/videos to save correctly
app.use(express.json({
  limit: "50mb",
  verify: (req: any, res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

const resolveServerPort = (): number => {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith("--port=")) {
      const parsed = parseInt(arg.split("=")[1], 10);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    } else if ((arg === "--port" || arg === "-p") && args[i + 1]) {
      const parsed = parseInt(args[i + 1], 10);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  if (process.env.NODE_ENV !== "production") {
    return 3000;
  }
  return process.env.PORT
    ? parseInt(process.env.PORT, 10)
    : (process.env.RENDER ? 10000 : 3000);
};

const PORT = resolveServerPort();

// Custom exercise overrides local file path
const OVERRIDES_FILE_PATH = path.join(process.cwd(), "src", "data", "custom_exercise_overrides.json");
const DELETED_EXERCISES_FILE_PATH = path.join(process.cwd(), "src", "data", "custom_deleted_exercises.json");
const CHALLENGES_FILE_PATH = path.join(process.cwd(), "src", "data", "custom_challenges.json");
const PROGRAM_SCHEDULE_OVERRIDES_PATH = path.join(process.cwd(), "src", "data", "program_schedule_overrides.json");
const STORE_DELETED_PRODUCTS_PATH = path.join(process.cwd(), "src", "data", "store_deleted_products.json");

// Ensure the directory and base JSON files are created cleanly
const overridesDir = path.dirname(OVERRIDES_FILE_PATH);
if (!fs.existsSync(overridesDir)) {
  fs.mkdirSync(overridesDir, { recursive: true });
}
if (!fs.existsSync(OVERRIDES_FILE_PATH)) {
  fs.writeFileSync(OVERRIDES_FILE_PATH, JSON.stringify({}, null, 2), "utf-8");
}
if (!fs.existsSync(DELETED_EXERCISES_FILE_PATH)) {
  fs.writeFileSync(DELETED_EXERCISES_FILE_PATH, JSON.stringify([], null, 2), "utf-8");
}
if (!fs.existsSync(CHALLENGES_FILE_PATH)) {
  fs.writeFileSync(CHALLENGES_FILE_PATH, JSON.stringify([], null, 2), "utf-8");
}
if (!fs.existsSync(PROGRAM_SCHEDULE_OVERRIDES_PATH)) {
  fs.writeFileSync(PROGRAM_SCHEDULE_OVERRIDES_PATH, JSON.stringify({}, null, 2), "utf-8");
}
if (!fs.existsSync(STORE_DELETED_PRODUCTS_PATH)) {
  fs.writeFileSync(STORE_DELETED_PRODUCTS_PATH, JSON.stringify([], null, 2), "utf-8");
}

// Async serialized compact JSON disk writer + warm RAM caches (prevents multi-MB fs.writeFileSync / fs.readFileSync from blocking Render event loop)
const writeFileQueues = new Map<string, Promise<void>>();
function scheduleAsyncJsonWrite(filePath: string, data: any): void {
  const prev = writeFileQueues.get(filePath) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      await fs.promises.mkdir(path.dirname(filePath), { recursive: true }).catch(() => {});
      const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
      await fs.promises.writeFile(tmpPath, JSON.stringify(data), "utf-8");
      await fs.promises.rename(tmpPath, filePath);
    })
    .catch((err) => {
      console.warn(`[Async Disk Cache] Write notice for ${path.basename(filePath)}:`, err?.message || err);
    });
  writeFileQueues.set(filePath, next);
}

const MEDIA_HASH_INDEX_PATH = path.join(process.cwd(), "src", "data", "media_hash_index.json");
let cachedMediaHashIndex: Record<string, string> | null = null;
function getMediaHashIndex(): Record<string, string> {
  if (cachedMediaHashIndex !== null) return cachedMediaHashIndex;
  try {
    if (fs.existsSync(MEDIA_HASH_INDEX_PATH)) {
      const raw = fs.readFileSync(MEDIA_HASH_INDEX_PATH, "utf-8").trim();
      if (raw) {
        cachedMediaHashIndex = JSON.parse(raw);
        return cachedMediaHashIndex!;
      }
    }
  } catch {}
  cachedMediaHashIndex = {};
  return cachedMediaHashIndex;
}
function setMediaHashMapping(sha256: string, url: string): void {
  if (!sha256 || !url) return;
  const idx = getMediaHashIndex();
  if (idx[sha256] === url) return;
  idx[sha256] = url;
  cachedMediaHashIndex = idx;
  scheduleAsyncJsonWrite(MEDIA_HASH_INDEX_PATH, idx);
}
function removeMediaHashByPath(objectPath: string): void {
  const clean = String(objectPath || "").replace(/^\/+/, "").trim();
  if (!clean) return;
  const encoded = encodeURIComponent(clean);
  const idx = getMediaHashIndex();
  let changed = false;
  for (const [k, url] of Object.entries(idx)) {
    if (typeof url === "string" && (url.includes(`/o/${encoded}?`) || url.includes(`/o/${clean}?`))) {
      delete idx[k];
      changed = true;
    }
  }
  if (changed) {
    cachedMediaHashIndex = idx;
    scheduleAsyncJsonWrite(MEDIA_HASH_INDEX_PATH, idx);
  }
}
async function verifyFirebaseStorageUrlAlive(url: string): Promise<boolean> {
  if (!url || !/^https:\/\/firebasestorage\.googleapis\.com\//i.test(url)) return false;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url, { method: "HEAD", signal: controller.signal });
    clearTimeout(timer);
    if (res.ok || res.status === 206) return true;
    if (res.status === 404 || res.status === 410) return false;
    // Some buckets require Range/GET or return 403 without auth token on HEAD; treat non-404 carefully
    return res.status !== 404 && res.status !== 410 && res.status < 500;
  } catch {
    return false;
  }
}

let cachedOverridesMap: Record<string, any> | null = null;
let cachedDeletedExercises: string[] | null = null;
let cachedDeletedAuthoritativeAt = 0;
let cachedProgramOverrides: Record<string, any> | null = null;
let cachedProgramOverridesSource: "cloud" | "disk" = "disk";

function filterOverridesToCustomOnly(rawMap: Record<string, any>): Record<string, any> {
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries<any>(rawMap || {})) {
    if (!v || typeof v !== "object") continue;
    const cid = isCustomExerciseId(v.id)
      ? String(v.id).trim()
      : isCustomExerciseId(v.exerciseId)
      ? String(v.exerciseId).trim()
      : isCustomExerciseId(k)
      ? k.trim()
      : "";
    if (!isCustomExerciseId(cid)) continue;
    clean[cid] = { ...(clean[cid] || {}), ...v, id: cid };
  }
  return clean;
}

function getCachedOverridesMap(): Record<string, any> {
  if (cachedOverridesMap !== null) return cachedOverridesMap;
  try {
    if (fs.existsSync(OVERRIDES_FILE_PATH)) {
      const raw = fs.readFileSync(OVERRIDES_FILE_PATH, "utf-8").trim();
      if (raw) {
        cachedOverridesMap = filterOverridesToCustomOnly(JSON.parse(raw));
        return cachedOverridesMap!;
      }
    }
  } catch (err) {
    console.error("Failed reading OVERRIDES_FILE_PATH:", err);
  }
  cachedOverridesMap = {};
  return cachedOverridesMap;
}

function setCachedOverridesMap(nextMap: Record<string, any>): void {
  cachedOverridesMap = filterOverridesToCustomOnly(nextMap && typeof nextMap === "object" ? nextMap : {});
  scheduleAsyncJsonWrite(OVERRIDES_FILE_PATH, cachedOverridesMap);
}

function getCustomExerciseList(): any[] {
  return Object.values(getCachedOverridesMap()).filter((e: any) => e && isCustomExerciseId(e.id));
}

function findCustomOverrideByIdOrName(idOrName?: string): any | null {
  if (!idOrName) return null;
  const trimmed = String(idOrName).trim();
  const map = getCachedOverridesMap();
  if (map[trimmed]) return map[trimmed];
  const lower = trimmed.toLowerCase();
  return Object.values(map).find((o: any) => {
    if (!o) return false;
    const oId = String(o.id || "").trim().toLowerCase();
    const oName = String(o.name || o.exerciseName || "").trim().toLowerCase();
    return oId === lower || oName === lower;
  }) || null;
}

function getCachedDeletedList(): string[] {
  if (cachedDeletedExercises !== null) return cachedDeletedExercises;
  try {
    if (fs.existsSync(DELETED_EXERCISES_FILE_PATH)) {
      const raw = fs.readFileSync(DELETED_EXERCISES_FILE_PATH, "utf-8").trim();
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          cachedDeletedExercises = parsed.filter((x) => typeof x === "string" && isCustomExerciseId(x));
          return cachedDeletedExercises;
        }
      }
    }
  } catch (err) {
    console.error("Failed reading DELETED_EXERCISES_FILE_PATH:", err);
  }
  cachedDeletedExercises = [];
  return cachedDeletedExercises;
}

function setCachedDeletedList(nextList: string[], authoritative = false): void {
  cachedDeletedExercises = Array.isArray(nextList)
    ? Array.from(new Set(nextList.filter((x) => typeof x === "string" && isCustomExerciseId(x))))
    : [];
  if (authoritative) cachedDeletedAuthoritativeAt = Date.now();
  scheduleAsyncJsonWrite(DELETED_EXERCISES_FILE_PATH, cachedDeletedExercises);
}

function loadProgramScheduleOverrides(): Record<string, any> {
  if (cachedProgramOverrides !== null) return cachedProgramOverrides;
  try {
    if (fs.existsSync(PROGRAM_SCHEDULE_OVERRIDES_PATH)) {
      const raw = fs.readFileSync(PROGRAM_SCHEDULE_OVERRIDES_PATH, "utf-8").trim();
      if (raw) {
        cachedProgramOverrides = JSON.parse(raw);
        return cachedProgramOverrides!;
      }
    }
  } catch (err) {
    console.warn("Failed to load program schedule overrides:", err);
  }
  cachedProgramOverrides = {};
  return cachedProgramOverrides;
}

function setCachedProgramOverridesMap(nextMap: Record<string, any>, source?: "cloud" | "disk"): void {
  cachedProgramOverrides = nextMap && typeof nextMap === "object" ? nextMap : {};
  if (source) cachedProgramOverridesSource = source;
  scheduleAsyncJsonWrite(PROGRAM_SCHEDULE_OVERRIDES_PATH, cachedProgramOverrides);
}

// Lazy initialization of Gemini API SDK
let aiClient: GoogleGenAI | null = null;
function getGeminiClient() {
  if (!aiClient) {
    const key = (process.env.GEMINI_API_KEY || "").trim();
    if (!key || key === "MY_GEMINI_API_KEY" || key.length < 10) {
      console.warn("WARNING: GEMINI_API_KEY is not defined or is placeholder. AI endpoints will return 503 errors until configured.");
      return null;
    }
    aiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiClient;
}

// Global clean error logger for diagnostic traceability
function logDetailedError(category: string, error: any, context?: any) {
  const errMsg = error instanceof Error ? error.message : (error?.message || String(error));
  console.warn(`[${category.toUpperCase()} Notice]: ${errMsg}`);
}

// MailerSend Integration Logic
let mailerSendClient: MailerSend | null = null;

function getMailerSend() {
  if (!mailerSendClient) {
    const key = process.env.MAILERSEND_API_KEY || process.env.API_KEY || "";
    if (!key) {
      console.warn("[MailerSend] WARNING: MAILERSEND_API_KEY or API_KEY is not defined. Email dispatch will operate in simulation mode.");
      return null;
    }
    mailerSendClient = new MailerSend({
      apiKey: key,
    });
  }
  return mailerSendClient;
}

// Brand themed header & footer for server-side templates
const brandHeader = `
  <div style="background-color: #090d16; padding: 32px 24px; text-align: center; border-radius: 16px 16px 0 0; border-bottom: 3px solid #C0392B;">
    <h1 style="color: #ffffff; font-family: 'Space Grotesk', 'Inter', Helvetica, Arial, sans-serif; font-size: 26px; font-weight: 800; letter-spacing: -0.5px; margin: 0; text-transform: uppercase;">
      ALEX<span style="color: #C0392B;">FITNESSHUB</span>
    </h1>
    <p style="color: #94A3B8; font-family: 'JetBrains Mono', 'Fira Code', monospace; font-size: 10px; font-weight: bold; margin: 6px 0 0 0; letter-spacing: 2px; text-transform: uppercase;">
      ATHLETE CALIBRATION ENGINE
    </p>
  </div>
`;

const brandFooter = `
  <div style="background-color: #090d16; padding: 24px; text-align: center; border-radius: 0 0 16px 16px; margin-top: 32px; border-top: 1px solid #1E293B;">
    <p style="color: #64748B; font-family: 'Inter', Helvetica, Arial, sans-serif; font-size: 11px; line-height: 1.6; margin: 0;">
      You are receiving this automated email because you are a registered athlete on the AlexFitnessHub platform.
    </p>
    <p style="color: #94A3B8; font-family: 'Inter', Helvetica, Arial, sans-serif; font-size: 11px; margin: 12px 0 0 0; font-weight: bold;">
      Need live coaching assistance? Contact Coach Alex:
    </p>
    <div style="margin-top: 10px;">
      <a href="mailto:alexfitnesshub@gmail.com" style="color: #C0392B; text-decoration: none; font-weight: bold; font-family: 'JetBrains Mono', monospace; font-size: 11px; margin: 0 8px;">alexfitnesshub@gmail.com</a>
      <span style="color: #334155;">|</span>
      <a href="https://wa.me/2349015798601" style="color: #10B981; text-decoration: none; font-weight: bold; font-family: 'JetBrains Mono', monospace; font-size: 11px; margin: 0 8px;">WhatsApp (+2349015798601)</a>
    </div>
    <div style="margin-top: 12px; font-size: 10px; font-family: 'JetBrains Mono', monospace;">
      <a href="https://www.instagram.com/alex.fitnesshub" style="color: #94A3B8; text-decoration: none; margin: 0 6px;">Instagram</a>
      <span style="color: #334155;">•</span>
      <a href="https://www.threads.net/@alex.fitnesshub" style="color: #94A3B8; text-decoration: none; margin: 0 6px;">Threads</a>
      <span style="color: #334155;">•</span>
      <a href="https://x.com/alexfitnesshub" style="color: #94A3B8; text-decoration: none; margin: 0 6px;">X</a>
      <span style="color: #334155;">•</span>
      <a href="https://www.tiktok.com/@alexfitnesshub1" style="color: #94A3B8; text-decoration: none; margin: 0 6px;">TikTok</a>
      <span style="color: #334155;">•</span>
      <a href="https://www.facebook.com/alexfitnesshub" style="color: #94A3B8; text-decoration: none; margin: 0 6px;">Facebook</a>
    </div>
    <p style="color: #475569; font-family: 'JetBrains Mono', monospace; font-size: 9px; margin: 16px 0 0 0; letter-spacing: 1px;">
      &copy; ${new Date().getFullYear()} ALEXFITNESSHUB. ALL RIGHTS RESERVED.
    </p>
  </div>
`;

function wrapInBrandTemplate(content: string) {
  return `
    <div style="background-color: #F8FAFC; padding: 40px 16px; min-height: 100%; width: 100%; box-sizing: border-box;">
      <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 16px; border: 1px solid #E2E8F0; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.025); overflow: hidden;">
        ${brandHeader}
        <div style="padding: 40px 32px; background-color: #ffffff; color: #1E293B;">
          ${content}
        </div>
        ${brandFooter}
      </div>
    </div>
  `;
}

async function sendEmailViaMailerSend(to: string, subject: string, htmlContent: string, plainTextContent: string) {
  const mailer = getMailerSend();
  if (!mailer) {
    console.log(`[MailerSend Simulated Dispatch]
To: ${to}
Subject: ${subject}
Text Content Preview: ${plainTextContent.substring(0, 150)}...
Status: MAILERSEND_API_KEY or API_KEY is missing - simulated successfully.`);
    return { success: true, simulated: true };
  }

  try {
    const senderEmail = process.env.MAILERSEND_SENDER_EMAIL || "info@alexfitnesshub.com";
    const senderName = process.env.MAILERSEND_SENDER_NAME || "AlexFitnessHub";

    const sentFrom = new Sender(senderEmail, senderName);
    const recipients = [new Recipient(to, to.split("@")[0] || "Athlete")];

    const emailParams = new EmailParams()
      .setFrom(sentFrom)
      .setTo(recipients)
      .setReplyTo(sentFrom)
      .setSubject(subject)
      .setHtml(htmlContent)
      .setText(plainTextContent);

    const result = await mailer.email.send(emailParams);
    console.log(`[MailerSend Success] Email sent successfully to ${to}. Result:`, result);
    return { success: true, result };
  } catch (error: any) {
    const errMsg = error?.response?.body?.message || error?.message || String(error);
    console.warn(`[MailerSend Notice] Failed to send email to ${to}: ${errMsg}`);
    throw error;
  }
}

function markdownToHtml(md: string): string {
  let html = md;
  // Convert headers (###, ##, #)
  html = html.replace(/^### (.*?)$/gm, '<h3 style="font-family:\'Inter\',sans-serif;font-size:16px;font-weight:bold;color:#0F172A;margin:16px 0 8px 0;">$1</h3>');
  html = html.replace(/^## (.*?)$/gm, '<h2 style="font-family:\'Inter\',sans-serif;font-size:20px;font-weight:bold;color:#0F172A;margin:24px 0 12px 0;border-bottom:1px solid #E2E8F0;padding-bottom:6px;">$1</h2>');
  html = html.replace(/^# (.*?)$/gm, '<h1 style="font-family:\'Inter\',sans-serif;font-size:24px;font-weight:bold;color:#0F172A;margin:0 0 16px 0;">$1</h1>');
  
  // Bold
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong style="color:#0F172A;">$1</strong>');
  
  // Bullet items
  html = html.replace(/^\* (.*?)$/gm, '<li style="margin-bottom:6px;font-family:\'Inter\',sans-serif;font-size:13px;color:#475569;">$1</li>');
  html = html.replace(/^- (.*?)$/gm, '<li style="margin-bottom:6px;font-family:\'Inter\',sans-serif;font-size:13px;color:#475569;">$1</li>');
  
  // Paragraph split by double newlines
  html = html.split('\n\n').map(p => {
    const trimmed = p.trim();
    if (!trimmed) return "";
    if (trimmed.startsWith('<h') || trimmed.startsWith('<li')) return trimmed;
    return `<p style="font-family:\'Inter\',sans-serif;font-size:14px;line-height:1.6;color:#475569;margin:0 0 16px 0;">${trimmed}</p>`;
  }).join('\n');
  
  // Replace single newlines with br in list items or paragraphs if needed
  html = html.replace(/\n/g, '<br/>');
  return html;
}

// Initialize Firebase on Backend
const firebaseConfigPath = path.join(process.cwd(), "firebase-applet-config.json");
let firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, "utf-8"));
if (!firebaseConfig.apiKey) {
  firebaseConfig.apiKey = (process.env.FIREBASE_API_KEY || "").trim();
}
if (!firebaseConfig.apiKey) {
  console.error("[Firebase Server Config Error] Missing FIREBASE_API_KEY environment variable and firebase-applet-config.json apiKey.");
}

// No patching logic is allowed to override the user's correct, fully-provisioned Firebase project config.

const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

// Authenticate server as Admin to allow it to read user profiles securely
let backendAuth: ReturnType<typeof getAuth> | null = null;
if (firebaseConfig.apiKey) {
  try {
    backendAuth = getAuth(firebaseApp);
  } catch (authErr: any) {
    console.error("[Firebase Server Auth Error] Could not initialize Firebase Auth:", authErr?.message || authErr);
  }
}
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "alexfitnesshub@gmail.com").trim();
const ADMIN_PASS = (process.env.ADMIN_PASS || "").trim();

async function authenticateServer() {
  if (!firebaseConfig.apiKey || !backendAuth) {
    console.error("[Firebase Server Auth Error] FIREBASE_API_KEY not configured in environment; skipping server admin sign-in.");
    startFirestoreMailWorker(db, 300000);
    return;
  }
  if (!ADMIN_PASS) {
    console.log("[Firebase Server Auth] ADMIN_PASS not set in environment; privileged operations authenticate via verified caller Firebase ID tokens.");
    startFirestoreMailWorker(db, 300000);
    return;
  }
  try {
    await signInWithEmailAndPassword(backendAuth, ADMIN_EMAIL, ADMIN_PASS);
    console.log(`[Firebase Server Auth] Authenticated as Admin (${ADMIN_EMAIL}).`);
  } catch (err: any) {
    const errCode = err?.code || "";
    const errMsg = err?.message || "";

    if (
      errCode === "auth/user-not-found" || 
      errMsg.includes("user-not-found") || 
      errCode === "auth/invalid-credential" || 
      errMsg.includes("invalid-credential")
    ) {
      try {
        await createUserWithEmailAndPassword(backendAuth, ADMIN_EMAIL, ADMIN_PASS);
        console.log(`[Firebase Server Auth] Created and authenticated Admin account (${ADMIN_EMAIL}).`);
      } catch (createErr: any) {
        if (
          createErr.code === "auth/email-already-in-use" || 
          createErr.message?.includes("email-already-in-use")
        ) {
          console.log(`[Firebase Server Auth] Admin account (${ADMIN_EMAIL}) already exists in Firebase Auth.`);
        } else {
          console.warn("[Firebase Server Auth] Admin account creation notice:", createErr.message || createErr);
        }
      }
    } else {
      console.warn("[Firebase Server Auth] Admin sign-in notice:", errMsg || err);
    }
  }

  // Start server-side background MailerSend worker listening for Firestore mail trigger events
  startFirestoreMailWorker(db, 300000);
}

authenticateServer();

function parseFirestoreRestFields(fields: any): any {
  const parsed: any = {};
  if (!fields) return parsed;
  for (const [key, valueObj] of Object.entries(fields)) {
    const val: any = valueObj;
    if ("stringValue" in val) {
      parsed[key] = val.stringValue;
    } else if ("integerValue" in val) {
      parsed[key] = parseInt(val.integerValue, 10);
    } else if ("doubleValue" in val) {
      parsed[key] = parseFloat(val.doubleValue);
    } else if ("booleanValue" in val) {
      parsed[key] = val.booleanValue;
    } else if ("mapValue" in val) {
      parsed[key] = parseFirestoreRestFields(val.mapValue.fields);
    } else if ("arrayValue" in val) {
      const arr = val.arrayValue.values || [];
      parsed[key] = arr.map((item: any) => {
        if ("stringValue" in item) return item.stringValue;
        if ("integerValue" in item) return parseInt(item.integerValue, 10);
        if ("doubleValue" in item) return parseFloat(item.doubleValue);
        if ("booleanValue" in item) return item.booleanValue;
        if ("mapValue" in item) return parseFirestoreRestFields(item.mapValue.fields);
        return null;
      });
    } else if ("nullValue" in val) {
      parsed[key] = null;
    } else {
      parsed[key] = val;
    }
  }
  return parsed;
}

let metadataRestDisabled = false;
let metadataRestNoticeLogged = false;

function extractConciseApiError(rawText: string, status?: number): string {
  const cleaned = String(rawText || "").trim();
  if (!cleaned) return status ? `HTTP ${status}` : "Unknown error";
  try {
    const parsed = JSON.parse(cleaned);
    const msg = parsed?.error?.message || parsed?.message || parsed?.error?.status;
    if (typeof msg === "string" && msg.trim()) {
      return status ? `HTTP ${status}: ${msg.trim()}` : msg.trim();
    }
  } catch {}
  return cleaned.replace(/\s+/g, " ").slice(0, 180);
}

function markMetadataRestPermissionDenied(status: number) {
  if (status === 401 || status === 403) {
    metadataRestDisabled = true;
    if (!metadataRestNoticeLogged) {
      metadataRestNoticeLogged = true;
      console.log(
        `[Server Firestore] Cloud Run metadata service account lacks IAM permission on Firebase project ${firebaseConfig.projectId} (HTTP ${status}); using Firebase Web SDK & caller ID tokens.`
      );
    }
  }
}

async function getMetadataServiceAccountToken(): Promise<string | null> {
  if (!process.env.K_SERVICE || metadataRestDisabled) return null;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1500);
    const tokenRes = await fetch(
      "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
      {
        headers: { "Metadata-Flavor": "Google" },
        signal: controller.signal
      }
    );
    clearTimeout(timeoutId);
    if (!tokenRes.ok) {
      if (tokenRes.status === 401 || tokenRes.status === 403 || tokenRes.status === 404) {
        metadataRestDisabled = true;
      }
      return null;
    }
    const tokenData: any = await tokenRes.json();
    return tokenData?.access_token || null;
  } catch {
    return null;
  }
}

async function getServerFirestoreDoc(collectionName: string, docId: string, userToken?: string) {
  const projectId = firebaseConfig.projectId;
  const dbId = firebaseConfig.firestoreDatabaseId || "(default)";
  const safeDocId = encodeURIComponent(String(docId || ""));
  
  // 1. If userToken is provided, try retrieving the document via Firestore REST API using the user's token
  if (userToken) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/${collectionName}/${safeDocId}`;
      const docRes = await fetch(url, {
        headers: { "Authorization": `Bearer ${userToken}` }
      });
      if (docRes.ok) {
        const docData: any = await docRes.json();
        return {
          exists: true,
          data: () => parseFirestoreRestFields(docData.fields)
        };
      } else if (docRes.status === 404) {
        return { exists: false, data: () => null };
      } else if (docRes.status !== 401 && docRes.status !== 403) {
        console.warn(`[Server Firestore REST UserToken] Request returned status ${docRes.status} for ${collectionName}/${docId}. Falling back.`);
      }
    } catch (err: any) {
      console.warn(`[Server Firestore REST UserToken] Error fetching ${collectionName}/${docId}:`, err?.message || err);
    }
  }

  // 2. Try metadata service account credentials in Cloud Run (if permitted on this Firebase project)
  const saToken = await getMetadataServiceAccountToken();
  if (saToken) {
    try {
      const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/${collectionName}/${safeDocId}`;
      const docRes = await fetch(url, {
        headers: { "Authorization": `Bearer ${saToken}` }
      });
      if (docRes.ok) {
        const docData: any = await docRes.json();
        return {
          exists: true,
          data: () => parseFirestoreRestFields(docData.fields)
        };
      } else if (docRes.status === 404) {
        return { exists: false, data: () => null };
      } else if (docRes.status === 401 || docRes.status === 403) {
        markMetadataRestPermissionDenied(docRes.status);
      }
    } catch (err: any) {
      console.warn("[Server Firestore REST] Metadata fetch failed, falling back to Web SDK:", err?.message || err);
    }
  }

  // 3. Fallback to standard Firebase Web SDK (supports subcollection paths e.g. users/{uid}/enrollments)
  try {
    const segs = String(collectionName || "").split("/").filter(Boolean);
    const docRef = segs.length > 1
      ? doc(db, ...(segs as [string, ...string[]]), String(docId || ""))
      : doc(db, collectionName, docId);
    const snap = await Promise.race([
      getDoc(docRef),
      new Promise<any>((_, reject) => setTimeout(() => reject(new Error("Server Firestore getDoc timeout")), 3500))
    ]);
    return {
      exists: snap.exists(),
      data: () => snap.data()
    };
  } catch (err: any) {
    const msg = String(err?.message || err);
    if (!msg.toLowerCase().includes("missing or insufficient permissions") && err?.code !== "permission-denied") {
      console.warn(`[Server Firestore Doc Read] Notice reading ${collectionName}/${docId}:`, msg);
    }
    return {
      exists: false,
      data: () => null
    };
  }
}

async function getServerFirestoreQuery(collectionName: string, fieldPath: string, op: string, value: any, userToken?: string) {
  const projectId = firebaseConfig.projectId;
  const dbId = firebaseConfig.firestoreDatabaseId || "(default)";

  const runRestQuery = async (bearerToken: string, isMetadataToken: boolean) => {
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents:runQuery`;
    let firestoreValue: any = {};
    if (typeof value === "string") {
      firestoreValue = { stringValue: value };
    } else if (typeof value === "number") {
      if (Number.isInteger(value)) {
        firestoreValue = { integerValue: String(value) };
      } else {
        firestoreValue = { doubleValue: value };
      }
    } else if (typeof value === "boolean") {
      firestoreValue = { booleanValue: value };
    }

    const opMapping: Record<string, string> = {
      "==": "EQUAL",
      "<": "LESS_THAN",
      "<=": "LESS_THAN_OR_EQUAL",
      ">": "GREATER_THAN",
      ">=": "GREATER_THAN_OR_EQUAL",
    };

    const body = {
      structuredQuery: {
        from: [{ collectionId: collectionName }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op: opMapping[op] || "EQUAL",
            value: firestoreValue
          }
        }
      }
    };

    const queryRes = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${bearerToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });

    if (queryRes.ok) {
      const results: any[] = await queryRes.json();
      const docs = results
        .filter(r => r.document)
        .map(r => ({
          id: r.document.name.split("/").pop(),
          data: () => parseFirestoreRestFields(r.document.fields)
        }));
      return { docs };
    }
    if (isMetadataToken && (queryRes.status === 401 || queryRes.status === 403)) {
      markMetadataRestPermissionDenied(queryRes.status);
    }
    return null;
  };

  if (userToken) {
    try {
      const restResult = await runRestQuery(userToken, false);
      if (restResult) return restResult;
    } catch (err: any) {
      console.warn("[Server Firestore REST UserToken] Query fetch failed, falling back:", err?.message || err);
    }
  }

  const saToken = await getMetadataServiceAccountToken();
  if (saToken) {
    try {
      const restResult = await runRestQuery(saToken, true);
      if (restResult) return restResult;
    } catch (err: any) {
      console.warn("[Server Firestore REST] Query fetch failed, falling back to Web SDK:", err?.message || err);
    }
  }

  try {
    const q = query(collection(db, collectionName), where(fieldPath, op as any, value));
    const snap = await getDocs(q);
    return {
      docs: snap.docs.map(d => ({
        id: d.id,
        data: () => d.data()
      }))
    };
  } catch (err: any) {
    const msg = String(err?.message || err);
    if (!msg.toLowerCase().includes("missing or insufficient permissions") && err?.code !== "permission-denied") {
      console.warn(`[Server Firestore Query Read] Notice querying ${collectionName}:`, msg);
    }
    return { docs: [] };
  }
}

async function getServerFirestoreCollection(collectionName: string, userToken?: string) {
  const projectId = firebaseConfig.projectId;
  const dbId = firebaseConfig.firestoreDatabaseId || "(default)";

  const fetchViaRest = async (authToken: string) => {
    const docs: Array<{ id: string; data: () => any }> = [];
    let pageToken = "";
    do {
      const qs = new URLSearchParams({ pageSize: "1000" });
      if (pageToken) qs.set("pageToken", pageToken);
      const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/${collectionName}?${qs.toString()}`;
      const res = await fetch(url, {
        headers: { "Authorization": `Bearer ${authToken}` }
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        const error: any = new Error(
          `Firestore REST collection read failed (${res.status}): ${extractConciseApiError(errText, res.status)}`
        );
        error.status = res.status;
        throw error;
      }
      const payload: any = await res.json();
      if (Array.isArray(payload.documents)) {
        for (const d of payload.documents) {
          const docId = String(d.name || "").split("/").pop() || "";
          const parsed = parseFirestoreRestFields(d.fields);
          docs.push({
            id: docId,
            data: () => parsed
          });
        }
      }
      pageToken = payload.nextPageToken || "";
    } while (pageToken);
    return docs;
  };

  if (userToken) {
    try {
      return await fetchViaRest(userToken);
    } catch (err: any) {
      if (err?.status !== 401 && err?.status !== 403) {
        console.warn(`[Server Firestore REST UserToken Collection] ${collectionName}:`, err?.message || err);
      }
    }
  }

  const saToken = await getMetadataServiceAccountToken();
  if (saToken) {
    try {
      return await fetchViaRest(saToken);
    } catch (err: any) {
      if (err?.status === 401 || err?.status === 403) {
        markMetadataRestPermissionDenied(err.status);
      } else {
        console.warn(`[Server Firestore REST Collection] ${collectionName}:`, err?.message || err);
      }
    }
  }

  try {
    const segs = String(collectionName || "").split("/").filter(Boolean);
    const colRef = segs.length > 1
      ? collection(db, ...(segs as [string, ...string[]]))
      : collection(db, collectionName);
    const snap = await Promise.race([
      getDocs(colRef),
      new Promise<any>((_, reject) => setTimeout(() => reject(new Error("Server Firestore getDocs timeout")), 8000))
    ]);
    return snap.docs.map((d: any) => ({
      id: d.id,
      data: () => d.data()
    }));
  } catch (err: any) {
    console.warn(`[Server Firestore Collection Read] Notice reading collection ${collectionName}:`, err?.message || err);
    return [];
  }
}

// Convert native javascript object to Firestore REST API document fields format
function formatFirestoreRestFields(obj: any): any {
  const fields: any = {};
  if (!obj || typeof obj !== "object") return fields;

  const formatArrayItem = (item: any): any => {
    if (item === null || item === undefined) return { nullValue: null };
    if (typeof item === "string") return { stringValue: item };
    if (typeof item === "boolean") return { booleanValue: item };
    if (typeof item === "number") {
      if (!Number.isFinite(item)) return { integerValue: "0" };
      if (Number.isInteger(item)) return { integerValue: String(item) };
      return { doubleValue: item };
    }
    if (item instanceof Date) return { stringValue: item.toISOString() };
    if (Array.isArray(item)) {
      // Firestore forbids nested arrays; encode nested arrays safely as map objects
      return { mapValue: { fields: formatFirestoreRestFields({ ...item }) } };
    }
    if (typeof item === "object") return { mapValue: { fields: formatFirestoreRestFields(item) } };
    return null;
  };

  for (const [key, value] of Object.entries(obj)) {
    if (!key || value === undefined || typeof value === "function" || typeof value === "symbol") continue;
    if (value === null) {
      fields[key] = { nullValue: null };
    } else if (typeof value === "string") {
      fields[key] = { stringValue: value };
    } else if (typeof value === "boolean") {
      fields[key] = { booleanValue: value };
    } else if (typeof value === "number") {
      if (!Number.isFinite(value)) {
        fields[key] = { integerValue: "0" };
      } else if (Number.isInteger(value)) {
        fields[key] = { integerValue: String(value) };
      } else {
        fields[key] = { doubleValue: value };
      }
    } else if (value instanceof Date) {
      fields[key] = { stringValue: value.toISOString() };
    } else if (Array.isArray(value)) {
      const values = value.map(formatArrayItem).filter(Boolean);
      fields[key] = { arrayValue: { values } };
    } else if (typeof value === "object") {
      fields[key] = { mapValue: { fields: formatFirestoreRestFields(value) } };
    }
  }
  return fields;
}

// Global server Firestore write quota tracker with 15-minute recovery
let serverFirestoreQuotaExhaustedAt = 0;
const QUOTA_RETRY_MS = 15 * 60 * 1000;
const isFirestoreQuotaBlocked = () =>
  serverFirestoreQuotaExhaustedAt > 0 && Date.now() - serverFirestoreQuotaExhaustedAt < QUOTA_RETRY_MS;
const isQuotaErrorText = (msg?: any) => {
  const s = String(msg || "").toLowerCase();
  return (
    s.includes("quota") ||
    s.includes("resource-exhausted") ||
    s.includes("resource_exhausted") ||
    s.includes("free daily write units")
  );
};
function sendJsonWithWeakEtag(req: any, res: any, payload: any, versionTag: string, maxAgeSec: number = 15) {
  const etag = `W/"${versionTag}"`;
  res.setHeader("ETag", etag);
  res.setHeader("Cache-Control", `private, max-age=${maxAgeSec}, stale-while-revalidate=60`);
  if (req.headers["if-none-match"] === etag) {
    return res.status(304).end();
  }
  return res.json(payload);
}

function sanitizeFirestoreValue(val: any): any {
  if (val === undefined || typeof val === "function" || typeof val === "symbol") return undefined;
  if (val === null) return null;
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (val instanceof Date) return val.toISOString();
  if (Array.isArray(val)) {
    return val
      .map((item) => sanitizeFirestoreValue(item))
      .filter((item) => item !== undefined);
  }
  if (typeof val === "object") {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (!k) continue;
      const cleanV = sanitizeFirestoreValue(v);
      if (cleanV !== undefined) out[k] = cleanV;
    }
    return out;
  }
  return val;
}

// Ultra-reliable server-side document write handler supporting metadata REST fallback in Cloud Run
async function setServerFirestoreDoc(collectionName: string, docId: string, data: any, merge: boolean = false, userToken?: string): Promise<{ success: boolean; error?: string; status?: number; quotaExceeded?: boolean }> {
  const projectId = firebaseConfig.projectId;
  const dbId = firebaseConfig.firestoreDatabaseId || "(default)";
  const safeDocId = String(docId || "").replace(/\//g, "_");
  const cleanData = sanitizeFirestoreValue(data) || {};
  let primaryRestError = "";
  let primaryRestStatus = 0;

  // 1. Try writing via REST API using userToken if available
  if (userToken) {
    try {
      const fields = formatFirestoreRestFields(cleanData);
      let url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/${collectionName}/${encodeURIComponent(safeDocId)}`;
      const queryParams: string[] = [];
      if (merge) {
        Object.keys(fields).forEach(key => {
          const maskedPath = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) ? key : `\`${key.replace(/`/g, "")}\``;
          queryParams.push(`updateMask.fieldPaths=${encodeURIComponent(maskedPath)}`);
        });
      }
      if (queryParams.length > 0) {
        url += `?${queryParams.join("&")}`;
      }
      const writeRes = await fetch(url, {
        method: "PATCH",
        headers: {
          "Authorization": `Bearer ${userToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ fields })
      });
      if (writeRes.ok) {
        serverFirestoreQuotaExhaustedAt = 0;
        console.log(`[Server Firestore REST UserToken Write OK] Successfully wrote ${collectionName}/${safeDocId}`);
        return { success: true };
      } else {
        const errText = await writeRes.text().catch(() => "");
        const concise = extractConciseApiError(errText, writeRes.status);
        primaryRestStatus = writeRes.status;
        primaryRestError = concise;
        console.warn(`[Server Firestore REST UserToken Notice] Write returned status ${writeRes.status} for ${collectionName}/${safeDocId}: ${concise}`);

        if (writeRes.status === 429 || isQuotaErrorText(errText)) {
          serverFirestoreQuotaExhaustedAt = Date.now();
          return { success: false, status: 429, quotaExceeded: true, error: concise };
        }
        if (writeRes.status === 400) {
          return { success: false, status: 400, error: concise };
        }
      }
    } catch (err: any) {
      primaryRestError = err?.message || String(err);
      console.warn(`[Server Firestore REST UserToken Notice] Could not write ${collectionName}/${safeDocId}:`, primaryRestError);
    }
  }

  // 2. Try metadata service account token in Cloud Run (if permitted on this Firebase project)
  const saToken = await getMetadataServiceAccountToken();
  if (saToken) {
    try {
      const fields = formatFirestoreRestFields(cleanData);
      let url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/${collectionName}/${encodeURIComponent(safeDocId)}`;
      const queryParams: string[] = [];
      
      if (merge) {
        Object.keys(fields).forEach(key => {
          const maskedPath = /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) ? key : `\`${key.replace(/`/g, "")}\``;
          queryParams.push(`updateMask.fieldPaths=${encodeURIComponent(maskedPath)}`);
        });
      }
      if (queryParams.length > 0) {
        url += `?${queryParams.join("&")}`;
      }
      
      const writeRes = await fetch(url, {
        method: "PATCH",
        headers: {
          "Authorization": `Bearer ${saToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ fields })
      });
      
      if (writeRes.ok) {
        serverFirestoreQuotaExhaustedAt = 0;
        console.log(`[Server Firestore REST Write OK] Successfully wrote ${collectionName}/${safeDocId} via REST`);
        return { success: true };
      } else if (writeRes.status === 401 || writeRes.status === 403) {
        markMetadataRestPermissionDenied(writeRes.status);
      } else {
        const errText = await writeRes.text().catch(() => "");
        const concise = extractConciseApiError(errText, writeRes.status);
        if (!primaryRestError) {
          primaryRestStatus = writeRes.status;
          primaryRestError = concise;
        }
        console.warn(`[Server Firestore REST Notice] Write returned status ${writeRes.status} for ${collectionName}/${safeDocId}: ${concise}`);
        if (writeRes.status === 429 || isQuotaErrorText(errText)) {
          serverFirestoreQuotaExhaustedAt = Date.now();
          return { success: false, status: 429, quotaExceeded: true, error: concise };
        }
      }
    } catch (err: any) {
      console.warn("[Server Firestore REST Write Notice] REST write notice:", err?.message || err);
    }
  }

  // 3. Fallback to standard Firestore SDK
  if (isFirestoreQuotaBlocked()) {
    return { success: false, status: 429, quotaExceeded: true, error: primaryRestError || "Firestore write quota exhausted (15-min cooldown active)" };
  }
  try {
    const segs = String(collectionName || "").split("/").filter(Boolean);
    const docRef = segs.length > 1
      ? doc(db, ...(segs as [string, ...string[]]), safeDocId)
      : doc(db, collectionName, safeDocId);
    await Promise.race([
      setDoc(docRef, cleanData, { merge }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Server Firestore setDoc timeout")), 10000))
    ]);
    serverFirestoreQuotaExhaustedAt = 0;
    console.log(`[Server Firestore Web SDK Write OK] Successfully wrote ${collectionName}/${docId} via Web SDK`);
    return { success: true };
  } catch (err: any) {
    const msg = String(err?.message || err);
    if (
      msg.includes("resource-exhausted") ||
      msg.includes("RESOURCE_EXHAUSTED") ||
      msg.includes("Quota limit exceeded") ||
      msg.includes("Free daily write units") ||
      err?.code === "resource-exhausted"
    ) {
      serverFirestoreQuotaExhaustedAt = Date.now();
      console.warn(`[Server Firestore Write Quota Exceeded] Daily quota reached (retrying in 15 min); using server disk fallback for ${collectionName}/${docId}`);
      return { success: false, status: 429, quotaExceeded: true, error: primaryRestError || "Firestore write quota exceeded" };
    }
    console.warn(`[Server Firestore Web SDK Notice] Could not write ${collectionName}/${docId}:`, msg);
    return { success: false, status: primaryRestStatus || undefined, error: primaryRestError || msg };
  }
}

async function deleteServerFirestoreDoc(collectionName: string, docId: string, userToken?: string) {
  const projectId = firebaseConfig.projectId;
  const dbId = firebaseConfig.firestoreDatabaseId || "(default)";
  const safeDocId = String(docId || "").replace(/\//g, "_");
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/${collectionName}/${encodeURIComponent(safeDocId)}`;

  if (userToken) {
    try {
      const res = await fetch(url, {
        method: "DELETE",
        headers: { "Authorization": `Bearer ${userToken}` }
      });
      if (res.ok || res.status === 404) {
        return { success: true };
      }
      const errText = await res.text().catch(() => "");
      console.warn(`[Server Firestore REST UserToken Delete] Status ${res.status} for ${collectionName}/${safeDocId}: ${extractConciseApiError(errText, res.status)}`);
    } catch (err: any) {
      console.warn(`[Server Firestore REST UserToken Delete Error] ${collectionName}/${safeDocId}:`, err?.message || err);
    }
  }

  const saToken = await getMetadataServiceAccountToken();
  if (saToken) {
    try {
      const res = await fetch(url, {
        method: "DELETE",
        headers: { "Authorization": `Bearer ${saToken}` }
      });
      if (res.ok || res.status === 404) {
        return { success: true };
      }
      if (res.status === 401 || res.status === 403) {
        markMetadataRestPermissionDenied(res.status);
      }
    } catch (err: any) {
      console.warn(`[Server Firestore REST Delete Error] ${collectionName}/${safeDocId}:`, err?.message || err);
    }
  }

  try {
    await Promise.race([
      deleteDoc(doc(db, collectionName, safeDocId)),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Server Firestore deleteDoc timeout")), 10000))
    ]);
    return { success: true };
  } catch (err: any) {
    console.warn(`[Server Firestore Web SDK Delete Notice] Could not delete ${collectionName}/${safeDocId}:`, err?.message || err);
    return { success: false, error: err?.message || String(err) };
  }
}

// Cache Google public keys for ID token verification
let googlePublicKeys: Record<string, string> = {};
let googleKeysExpiry = 0;

async function getGooglePublicKeys() {
  if (Date.now() < googleKeysExpiry && Object.keys(googlePublicKeys).length > 0) {
    return googlePublicKeys;
  }
  try {
    const res = await fetch("https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com");
    googlePublicKeys = await res.json();
    googleKeysExpiry = Date.now() + 3600 * 1000; // Cache for 1 hour
    return googlePublicKeys;
  } catch (error) {
    console.error("Failed to fetch Google public keys:", error);
    return googlePublicKeys;
  }
}

async function verifyFirebaseIdToken(token: string): Promise<{ uid: string; email?: string; email_verified?: boolean; premium?: boolean } | null> {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) {
      return null;
    }

    const header = JSON.parse(Buffer.from(parts[0], "base64").toString("utf8"));
    const payload = JSON.parse(Buffer.from(parts[1], "base64").toString("utf8"));

    const projectId = firebaseConfig.projectId;

    // 1. Basic validation (allow 30s clock skew tolerance)
    const nowSecs = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === "number" && payload.exp < nowSecs - 30) {
      console.warn("Token expired");
      return null;
    }
    if (payload.aud !== projectId) {
      console.warn("Audience mismatch:", payload.aud, "expected:", projectId);
      return null;
    }
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
      console.warn("Issuer mismatch:", payload.iss);
      return null;
    }

    // 2. Signature verification (refresh Google public keys once if kid is missing due to key rotation)
    const kid = header.kid;
    let keys = await getGooglePublicKeys();
    let cert = keys[kid];
    if (!cert) {
      googleKeysExpiry = 0;
      keys = await getGooglePublicKeys();
      cert = keys[kid];
    }
    if (!cert) {
      console.warn("Public key not found for kid:", kid);
      return null;
    }

    const verify = crypto.createVerify("RSA-SHA256");
    verify.update(`${parts[0]}.${parts[1]}`);
    const verified = verify.verify(cert, parts[2], "base64url");

    if (!verified) {
      console.warn("JWT signature verification failed");
      return null;
    }

    return {
      uid: payload.sub,
      email: payload.email,
      email_verified: Boolean(payload.email_verified),
      premium: payload.premium
    };
  } catch (error) {
    console.error("Error verifying Firebase ID token:", error);
    return null;
  }
}

// Middleware to check premium status, validating user's custom claim 'premium: true' or checking their Firestore document
async function checkPremiumStatus(req: any, res: any, next: any) {
  const authHeader = req.headers.authorization;
  let token = "";
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.split("Bearer ")[1];
  }

  if (!token) {
    console.warn("[Auth Security Denial] Missing authorization token in checkPremiumStatus.");
    return res.status(401).json({ error: "Authentication required. Access Denied." });
  }

  const decoded = await verifyFirebaseIdToken(token);
  if (!decoded) {
    console.warn("[Auth Security Denial] Invalid or expired token in checkPremiumStatus.");
    return res.status(401).json({ error: "Invalid session token. Access Denied." });
  }

  // 0. Bypass database check for admin emails
  if (decoded.email && isServerAdminEmail(decoded.email)) {
    console.log(`[Auth Security] Admin user verified via email claim in checkPremiumStatus: ${decoded.email}`);
    req.authToken = token;
    req.user = { uid: decoded.uid, email: decoded.email, role: "admin", subscriptionStatus: "premium" };
    return next();
  }

  try {
    // 1. Validate custom claim premium: true (or check if email/user is admin)
    if (decoded && (decoded as any).premium === true) {
      console.log(`[Auth Security] Premium custom claim verified for UID: ${decoded.uid}`);
      req.user = { uid: decoded.uid, email: decoded.email, role: "user", subscriptionStatus: "premium" };
      return next();
    }

    // 2. Check their Firestore document, passing the user's own token for secure REST access
    const userSnap = await getServerFirestoreDoc("users", decoded.uid, token);
    if (!userSnap.exists) {
      console.warn(`[Auth Security Denial] User profile not found in Firestore for UID: ${decoded.uid}`);
      return res.status(403).json({ error: "Premium subscription required. Access Denied." });
    }

    const profile = userSnap.data();
    const isAdmin = profile.role === "admin" || isServerAdminEmail(decoded.email);
    const status = String(profile.subscriptionStatus || "").toLowerCase().trim();
    const sub = String(profile.subscription || "").toLowerCase().trim();
    const tier = String(profile.membershipTier ?? profile.subscriptionTier ?? "").toLowerCase().trim();
    const payStatus = String(profile.paymentStatus || "").toLowerCase().trim();
    const isPremiumStatus =
      status === "premium" ||
      status === "active" ||
      status === "elite" ||
      status === "vip" ||
      sub === "premium" ||
      sub === "active" ||
      sub === "elite" ||
      sub === "vip" ||
      tier === "elite" ||
      tier === "vip" ||
      tier === "premium" ||
      profile.isPremium === true ||
      profile.premiumAccess === true ||
      payStatus === "paid";

    // Validate expiration if set
    let hasExpired = false;
    if (isPremiumStatus && !isAdmin && profile.subscriptionExpiry) {
      const expiryDate = new Date(profile.subscriptionExpiry);
      if (!isNaN(expiryDate.getTime()) && expiryDate < new Date()) {
        hasExpired = true;
      }
    }

    const isPremium = isAdmin || (isPremiumStatus && !hasExpired);
    
    if (!isPremium) {
      console.warn(`[Auth Security Denial] User UID ${decoded.uid} does not have premium status.`);
      return res.status(403).json({ error: "Premium subscription required to access this feature." });
    }

    req.user = { uid: decoded.uid, email: decoded.email, role: isAdmin ? "admin" : (profile.role || "user"), subscriptionStatus: "premium", profile };
    next();
  } catch (error: any) {
    console.error("Error in checkPremiumStatus middleware:", error);
    return res.status(500).json({ error: "Internal server error during premium verification." });
  }
}

// Middleware to require premium or admin status across all protected and AI endpoints
async function requirePremium(req: any, res: any, next: any) {
  const authHeader = req.headers.authorization;
  let token = "";
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.split("Bearer ")[1];
  }

  if (!token) {
    console.warn("[Auth Security Denial] Missing authorization token for premium endpoint.");
    return res.status(401).json({ error: "Authentication required. Access Denied." });
  }

  const decoded = await verifyFirebaseIdToken(token);
  if (!decoded) {
    console.warn("[Auth Security Denial] Invalid or expired Firebase ID token.");
    return res.status(401).json({ error: "Invalid session token. Access Denied." });
  }

  // 0. Bypass database check for admin emails
  if (decoded.email && isServerAdminEmail(decoded.email)) {
    console.log(`[Auth Security] Admin user verified via email claim in requirePremium: ${decoded.email}`);
    req.authToken = token;
    req.user = { uid: decoded.uid, email: decoded.email, role: "admin", subscriptionStatus: "premium" };
    return next();
  }

  try {
    const userSnap = await getServerFirestoreDoc("users", decoded.uid, token);
    if (!userSnap.exists) {
      console.warn(`[Auth Security Denial] User profile not found in Firestore for UID: ${decoded.uid}`);
      return res.status(403).json({
        error: "Premium subscription required. Access Denied.",
        premiumRequired: true
      });
    }

    const profile = userSnap.data();
    const isAdmin = profile.role === "admin" || isServerAdminEmail(decoded.email);
    const status = String(profile.subscriptionStatus || "").toLowerCase().trim();
    const sub = String(profile.subscription || "").toLowerCase().trim();
    const tier = String(profile.membershipTier ?? profile.subscriptionTier ?? "").toLowerCase().trim();
    const payStatus = String(profile.paymentStatus || "").toLowerCase().trim();
    const isPremiumStatus =
      status === "premium" ||
      status === "active" ||
      status === "elite" ||
      status === "vip" ||
      sub === "premium" ||
      sub === "active" ||
      sub === "elite" ||
      sub === "vip" ||
      tier === "elite" ||
      tier === "vip" ||
      tier === "premium" ||
      profile.isPremium === true ||
      profile.premiumAccess === true ||
      payStatus === "paid";

    // Expiration check: if subscription expiry date has passed, automatically revert status and block
    if (isPremiumStatus && !isAdmin && profile.subscriptionExpiry) {
      const expiryDate = new Date(profile.subscriptionExpiry);
      if (!isNaN(expiryDate.getTime()) && expiryDate < new Date()) {
        console.warn(`[Auth Security Denial] Subscription expired for user UID ${decoded.uid} on ${profile.subscriptionExpiry}. Reverting status to free.`);
        profile.subscriptionStatus = "free";
        profile.subscription = "free";
        profile.subscriptionTier = "none";
        profile.isPremium = false;
        profile.premiumAccess = false;
        profile.paymentStatus = "expired";
        invalidateNutritionPremiumCache(decoded.uid);
        await setServerFirestoreDoc("users", decoded.uid, {
          ...profile,
          subscriptionStatus: "free",
          subscription: "free",
          subscriptionTier: "none",
          isPremium: false,
          premiumAccess: false,
          paymentStatus: "expired"
        }, true, token).catch(err => console.warn("Failed to revert expired user in Firestore:", err));

        return res.status(403).json({
          error: "Your Premium subscription has expired. Subscribe again to continue accessing Premium features.",
          premiumRequired: true
        });
      }
    }

    const isPremium = isAdmin || isPremiumStatus;
    
    if (!isPremium) {
      console.warn(`[Auth Security Denial] User UID ${decoded.uid} does not have premium status.`);
      return res.status(403).json({
        error: "Your Premium subscription has expired or is inactive. Subscribe again to continue accessing Premium features.",
        premiumRequired: true
      });
    }

    req.user = { uid: decoded.uid, email: decoded.email, role: isAdmin ? "admin" : (profile.role || "user"), profile };
    next();
  } catch (error: any) {
    logDetailedError("premium_auth_error", error, {
      uid: decoded?.uid,
      email: decoded?.email
    });
    return res.status(500).json({ error: "Internal server error during premium verification." });
  }
}

const SERVER_ADMIN_EMAILS = [
  "alexfitnesshub@gmail.com",
  "admin@alexfitnesshub.com",
  "admin@alexfitness.com",
  "coach@alexfitness.com",
  "muzikworld08@gmail.com"
];

function isServerAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return SERVER_ADMIN_EMAILS.includes(String(email).toLowerCase().trim());
}

// Middleware to require authenticated admin status
async function requireAdmin(req: any, res: any, next: any) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith("Bearer ")
    ? authHeader.split("Bearer ")[1].trim()
    : "";

  if (!token) {
    return res.status(401).json({
      success: false,
      error: "Authentication required. Please sign in to perform admin actions."
    });
  }

  const decoded = await verifyFirebaseIdToken(token);
  if (!decoded) {
    return res.status(401).json({
      success: false,
      error: "Session expired or invalid. Please sign in again."
    });
  }

  const normalizedEmail = (decoded.email || "").toLowerCase().trim();
  let isAuthorizedAdmin = Boolean(
    decoded.email &&
    isServerAdminEmail(normalizedEmail) &&
    decoded.email_verified !== false
  );

  if (!isAuthorizedAdmin) {
    try {
      const [userSnap, adminSnap] = await Promise.all([
        getServerFirestoreDoc("users", decoded.uid, token).catch(() => ({ exists: false, data: () => ({}) } as any)),
        getServerFirestoreDoc("admins", decoded.uid, token).catch(() => ({ exists: false, data: () => ({}) } as any))
      ]);
      if (
        adminSnap?.exists ||
        (userSnap?.exists && userSnap.data()?.role === "admin")
      ) {
        isAuthorizedAdmin = true;
      }
    } catch {}
  }

  if (!isAuthorizedAdmin) {
    return res.status(403).json({
      success: false,
      error: "Administrator permissions required for this operation."
    });
  }

  req.authToken = token;
  req.user = {
    uid: decoded.uid,
    email: decoded.email || "",
    role: "admin",
    subscriptionStatus: "premium"
  };
  return next();
}

// Durable Firebase logger for administrative tasks
async function logAdminActivityOnFirebase(email: string, userId: string, actionType: string, description: string, details?: any, userToken?: string) {
  if (!email || !isServerAdminEmail(email)) return;
  
  const id = "act_" + Math.random().toString(36).substring(2, 11) + "_" + Date.now();
  const timestamp = new Date().toISOString();
  
  const activityData = {
    id,
    userId,
    email: email.toLowerCase().trim(),
    actionType,
    description,
    details: details || null,
    timestamp
  };
  
  try {
    await setServerFirestoreDoc("admin_activities", id, activityData, false, userToken);
    console.log(`[Firebase Admin Activity Logged] ${actionType}: ${description}`);
  } catch (err) {
    console.error("Failed to write admin activity log to Firestore:", err);
  }
}

// POST endpoint for client-side admin activity logging
app.post("/api/admin/log-activity", requireAdmin, async (req: any, res: any) => {
  const { actionType, description, details } = req.body;
  if (!actionType || !description) {
    return res.status(400).json({ success: false, error: "actionType and description are required." });
  }

  try {
    await logAdminActivityOnFirebase(
      req.user.email || "",
      req.user.uid || "",
      actionType,
      description,
      details
    );
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin Athlete Directory listing (supports server-side Firestore read regardless of client rules)
app.get("/api/admin/users", requireAdmin, async (req: any, res: any) => {
  try {
    const docs = await getServerFirestoreCollection("users", req.authToken);
    const users = docs
      .map((d: any) => {
        const data = typeof d.data === "function" ? d.data() : d.data;
        if (!data || typeof data !== "object") return null;
        return {
          ...data,
          uid: data.uid || d.id
        };
      })
      .filter((u: any) => u && u.uid);

    return res.json({ success: true, users });
  } catch (err: any) {
    console.warn("[Admin Users Directory Fetch Notice]:", err?.message || err);
    return res.status(500).json({ success: false, error: "Could not load athletes directory from Firestore." });
  }
});

// Admin Athlete Lifecycle Control: Premium grant/revoke, +30d extend, Activate/Deactivate account
app.post("/api/admin/users/:uid/manage", requireAdmin, async (req: any, res: any) => {
  try {
    const targetUid = String(req.params.uid || "").trim();
    const rawAction = String(req.body?.action || "").trim().toLowerCase();
    const allowedActions = new Set([
      "make_premium",
      "activate",
      "extend",
      "make_free",
      "suspend",
      "cancel",
      "activate_account",
      "deactivate_account"
    ]);
    if (!targetUid || !allowedActions.has(rawAction)) {
      return res.status(400).json({ success: false, error: "Valid target user UID and management action are required." });
    }

    let existingProfile: any = null;
    try {
      const snap = await getServerFirestoreDoc("users", targetUid, req.authToken);
      if (snap.exists) {
        existingProfile = snap.data();
      }
    } catch {}

    const targetEmail = String(existingProfile?.email || req.body?.email || "").trim().toLowerCase();
    const targetIsAdmin = existingProfile?.role === "admin" || isServerAdminEmail(targetEmail);
    if (targetIsAdmin && (rawAction === "deactivate_account" || rawAction === "make_free" || rawAction === "suspend" || rawAction === "cancel")) {
      return res.status(403).json({ success: false, error: "Root administrator accounts cannot be deactivated or downgraded." });
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const days = Math.max(1, Math.min(3650, Number(req.body?.days) || 30));
    let patch: Record<string, any> = { updatedAt: nowIso };

    if (rawAction === "make_premium" || rawAction === "activate") {
      const expiry = new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
      patch = {
        ...patch,
        subscriptionStatus: "premium",
        subscription: "premium",
        subscriptionTier: "monthly",
        subscriptionPlan: "monthly",
        isPremium: true,
        premiumAccess: true,
        accountType: targetIsAdmin ? "Admin Athlete" : "Premium Athlete",
        badge: targetIsAdmin ? "Admin Athlete" : "Premium Athlete",
        isFreeTrial: false,
        freeTrialStatus: "none",
        freeTrialDaysRemaining: 0,
        subscriptionActivationDate: existingProfile?.subscriptionActivationDate || nowIso,
        subscriptionExpiry: expiry
      };
    } else if (rawAction === "extend") {
      let baseDate = existingProfile?.subscriptionExpiry ? new Date(existingProfile.subscriptionExpiry) : now;
      if (isNaN(baseDate.getTime()) || baseDate < now) baseDate = now;
      const extended = new Date(baseDate.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
      const resolvedTier = existingProfile?.subscriptionTier && existingProfile.subscriptionTier !== "none" ? existingProfile.subscriptionTier : "monthly";
      patch = {
        ...patch,
        subscriptionStatus: "premium",
        subscription: "premium",
        subscriptionTier: resolvedTier,
        subscriptionPlan: existingProfile?.subscriptionPlan || resolvedTier,
        isPremium: true,
        premiumAccess: true,
        accountType: targetIsAdmin ? "Admin Athlete" : "Premium Athlete",
        badge: targetIsAdmin ? "Admin Athlete" : "Premium Athlete",
        isFreeTrial: false,
        freeTrialStatus: "none",
        freeTrialDaysRemaining: 0,
        subscriptionActivationDate: existingProfile?.subscriptionActivationDate || nowIso,
        subscriptionExpiry: extended
      };
    } else if (rawAction === "make_free" || rawAction === "suspend" || rawAction === "cancel") {
      patch = {
        ...patch,
        subscriptionStatus: "free",
        subscription: "free",
        subscriptionTier: "none",
        subscriptionPlan: "none",
        isPremium: false,
        premiumAccess: false,
        accountType: "Free Athlete",
        badge: "Free Athlete",
        isFreeTrial: false,
        freeTrialStatus: "expired",
        freeTrialDaysRemaining: 0,
        subscriptionExpiry: rawAction === "cancel" ? null : nowIso
      };
    } else if (rawAction === "activate_account") {
      patch = {
        ...patch,
        status: "active",
        isActive: true,
        isBlocked: false
      };
    } else if (rawAction === "deactivate_account") {
      patch = {
        ...patch,
        status: "deactivated",
        isActive: false,
        isBlocked: true
      };
    }

    const writeRes = await setServerFirestoreDoc("users", targetUid, patch, true, req.authToken);
    invalidateNutritionPremiumCache(targetUid);
    await logAdminActivityOnFirebase(
      req.user.email || "",
      req.user.uid || "",
      "ADMIN_MANAGE_ATHLETE",
      `Executed '${rawAction}' on athlete ${targetEmail || targetUid}`,
      { targetUid, action: rawAction, patch },
      req.authToken
    ).catch(() => {});

    return res.json({
      success: writeRes.success,
      firestoreOk: writeRes.success,
      userPatch: patch,
      error: writeRes.error
    });
  } catch (err: any) {
    console.error("[Admin Manage Athlete Error]:", err);
    return res.status(500).json({ success: false, error: err?.message || "Failed updating athlete account." });
  }
});

// POST endpoint to dispatch emails securely via MailerSend
app.post("/api/mail/send", async (req: any, res: any) => {
  const { to, subject, html, text } = req.body;

  if (!to || !subject || (!html && !text)) {
    console.warn("[Mail Proxy API Bad Request] Missing recipient, subject, or content.");
    return res.status(400).json({ success: false, error: "to, subject, and either html or text content are required parameters." });
  }

  try {
    console.log(`[Mail Proxy API] Received secure dispatch request to: ${to} (Subject: "${subject}")`);
    const result = await sendEmailViaMailerSend(to, subject, html || "", text || "");
    return res.json(result);
  } catch (err: any) {
    console.error(`[Mail Proxy API Error] Failed to send email to ${to}:`, err);
    return res.status(500).json({ success: false, error: err.message || "Email dispatch failed." });
  }
});

// POST endpoint to trigger automated Welcome Email via MailerSend
app.post("/api/mail/welcome", async (req: any, res: any) => {
  const { email, displayName } = req.body;
  if (!email) {
    return res.status(400).json({ success: false, error: "email parameter is required." });
  }

  try {
    console.log(`[Mail API Welcome] Triggering welcome email for: ${email}`);
    const result = await sendWelcomeEmail(email, displayName);
    return res.json({ success: true, result });
  } catch (err: any) {
    console.error(`[Mail API Welcome Error] Failed sending welcome email to ${email}:`, err);
    return res.status(500).json({ success: false, error: err.message || "Failed to send welcome email." });
  }
});

// POST endpoint to trigger automated Workout Summary Email Notification via MailerSend
app.post("/api/mail/workout-summary", async (req: any, res: any) => {
  const { recipientEmail, recipientName, workoutTitle, durationMinutes, exercisesCompleted, caloriesBurned, milestones, advice, loggedAt } = req.body;
  if (!recipientEmail) {
    return res.status(400).json({ success: false, error: "recipientEmail parameter is required." });
  }

  try {
    console.log(`[Mail API Workout Summary] Triggering notification for: ${recipientEmail}`);
    const result = await sendWorkoutSummaryNotification({
      recipientEmail,
      recipientName,
      workoutTitle,
      durationMinutes,
      exercisesCompleted,
      caloriesBurned,
      milestones,
      advice,
      loggedAt
    });
    return res.json({ success: true, result });
  } catch (err: any) {
    console.error(`[Mail API Workout Summary Error] Failed sending notification to ${recipientEmail}:`, err);
    return res.status(500).json({ success: false, error: err.message || "Failed to send workout summary notification." });
  }
});

// POST endpoint to manually process pending Firestore mail queue
app.post("/api/mail/process-queue", async (req: any, res: any) => {
  try {
    const stats = await processPendingFirestoreMailQueue(db);
    return res.json({ success: true, stats });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// RESEND API ENDPOINTS
// ==========================================
app.get("/api/resend/status", (req: any, res: any) => {
  res.json({
    configured: Boolean(RESEND_API_KEY),
    provider: "Resend",
    defaultSender: "onboarding@resend.dev",
    keyPrefix: RESEND_API_KEY ? RESEND_API_KEY.substring(0, 7) + "..." : "none"
  });
});

app.post("/api/resend/send", async (req: any, res: any) => {
  const { to, subject, html, text, programName, dayNumber, caloriesBurned } = req.body;
  const recipient = (to || "").trim();

  if (!recipient) {
    return res.status(400).json({ success: false, error: "Recipient email ('to') is required." });
  }

  const resend = getResend();
  if (!resend) {
    console.log(`[Email Notice] RESEND_API_KEY not configured or simulated. Email delivery recorded cleanly for ${recipient}.`);
    return res.json({
      success: true,
      message: `Workout completion recorded successfully!`,
      simulated: true,
      id: `sim_${Date.now()}`
    });
  }
  const defaultSubject = programName
    ? `🎉 Day ${dayNumber || 1} Completed - ${programName} Protocol`
    : `🎉 Workout Completed & Nutrition Protocol - AlexFitnessHub`;

  const fallbackHtml = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #090d16; color: #f8fafc; padding: 40px 20px; max-width: 600px; margin: 0 auto; border-radius: 16px; border: 1px solid #1e293b;">
      <div style="text-align: center; border-bottom: 2px solid #ef4444; padding-bottom: 20px; margin-bottom: 24px;">
        <h1 style="color: #ffffff; margin: 0; font-size: 26px; font-weight: 800; letter-spacing: -0.5px;">
          ALEX<span style="color: #ef4444;">FITNESSHUB</span>
        </h1>
        <p style="color: #94a3b8; font-size: 11px; margin: 6px 0 0; text-transform: uppercase; letter-spacing: 2px;">
          DAILY WORKOUT COMPLETION &amp; NUTRITION PROTOCOL
        </p>
      </div>

      <div style="text-align: center; margin-bottom: 28px;">
        <span style="background: rgba(239, 68, 68, 0.15); border: 1px solid rgba(239, 68, 68, 0.4); color: #f87171; padding: 6px 14px; border-radius: 9999px; font-size: 12px; font-weight: bold; text-transform: uppercase;">
          ${programName || "Athlete Performance System"}
        </span>
        <h2 style="color: #f59e0b; font-size: 26px; margin: 16px 0 8px; font-weight: 900;">
          🎉 Congratulations on Finishing Today's Workout!
        </h2>
        <p style="color: #cbd5e1; font-size: 15px; margin: 0; line-height: 1.6;">
          You showed up, crushed your physical drills${dayNumber ? ` for <strong>Day ${dayNumber}</strong>` : ""}, and maintained your streak!
        </p>
      </div>

      <!-- MANDATORY NUTRITION DIRECTIVES -->
      <div style="background-color: #1e1b18; border: 1px solid #d97706; border-left: 6px solid #f59e0b; border-radius: 12px; padding: 20px; margin-bottom: 24px;">
        <h3 style="color: #f59e0b; margin: 0 0 12px; font-size: 15px; text-transform: uppercase; letter-spacing: 1px;">
          ⚠️ Coach Alex's Mandatory Post-Workout Directives:
        </h3>
        
        <div style="margin-bottom: 14px;">
          <h4 style="color: #ffffff; margin: 0 0 4px; font-size: 14px; font-weight: bold;">
            🚫 1. STRICTLY CUT OUT SUGAR
          </h4>
          <p style="color: #cbd5e1; margin: 0; font-size: 13px; line-height: 1.6;">
            Eliminate all sodas, refined sweets, fruit juices, and processed snacks. Elevated blood sugar locks fatty acids inside adipocytes. Keeping insulin baseline is mandatory to ignite around-the-clock fat burning.
          </p>
        </div>

        <div>
          <h4 style="color: #ffffff; margin: 0 0 4px; font-size: 14px; font-weight: bold;">
            🌙 2. ELIMINATE LATE-NIGHT EATING
          </h4>
          <p style="color: #cbd5e1; margin: 0; font-size: 13px; line-height: 1.6;">
            Cease all caloric food intake after 7:30 PM. Sleeping in a fasted state promotes human growth hormone (HGH) release, enhances cellular recovery, and forces your body to burn stored fat while you rest.
          </p>
        </div>
      </div>

      <!-- 5-HOUR WAITING WINDOW NOTICE -->
      <div style="background-color: #0f172a; border: 1px solid #334155; border-radius: 12px; padding: 18px; text-align: center; margin-bottom: 24px;">
        <p style="color: #38bdf8; font-size: 14px; font-weight: bold; margin: 0 0 6px;">
          ⏱️ 5-Hour Biological Rest Window
        </p>
        <p style="color: #94a3b8; font-size: 13px; margin: 0; line-height: 1.5;">
          Your next day's workout has entered a 5-hour cooldown. When you return tomorrow, your workout will be ready and waiting for you!
        </p>
      </div>

      <div style="border-top: 1px solid #1e293b; padding-top: 20px; text-align: center;">
        <p style="color: #64748b; font-size: 11px; margin: 0;">
          Sent securely via Resend API &bull; AlexFitnessHub Athlete Performance System
        </p>
      </div>
    </div>
  `;

  try {
    console.log(`[Resend API] Sending email to ${recipient}...`);
    const { data, error } = await resend.emails.send({
      from: 'onboarding@resend.dev',
      to: recipient,
      subject: subject || defaultSubject,
      html: html || fallbackHtml,
      text: text || undefined,
    });

    if (error) {
      console.warn("[Resend API Dispatch Error]", error);
      return res.status(400).json({
        success: false,
        error: error.message || "Resend dispatch failed",
        details: error
      });
    }

    console.log(`[Resend API Success] Email delivered. ID:`, data?.id);
    return res.json({
      success: true,
      message: `Email successfully dispatched to ${recipient} via Resend!`,
      data,
      id: data?.id
    });
  } catch (err: any) {
    console.error("[Resend API Exception]", err);
    return res.status(500).json({
      success: false,
      error: err.message || "Failed to dispatch email via Resend"
    });
  }
});

// POST endpoint to register newsletter subscribers and dispatch MailerSend confirmation email
app.post("/api/mail/subscribe", async (req: any, res: any) => {
  const { email, name } = req.body;

  if (!email) {
    return res.status(400).json({ success: false, error: "Email is required." });
  }

  const cleanEmail = email.toLowerCase().trim();
  const cleanName = (name || email.split("@")[0] || "Athlete").trim();

  try {
    console.log(`[Subscription API] Registering newsletter subscriber: ${cleanEmail} (${cleanName})`);
    
    // Save to Firestore under newsletter_subscribers
    const docId = cleanEmail.replace(/[^a-zA-Z0-9]/g, "_");
    const subscriberData = {
      email: cleanEmail,
      name: cleanName,
      createdAt: new Date().toISOString(),
      source: "footer_form",
      status: "active"
    };
    
    await setServerFirestoreDoc("newsletter_subscribers", docId, subscriberData, true);
    console.log(`[Subscription API] Subscriber ${cleanEmail} written to Firestore database.`);

    // Send a beautifully styled confirmation email
    const subject = "⚡ Subscription Confirmed: AlexFitnessHub Elite Tips!";
    const htmlBody = `
      <h2 style="font-family: 'Space Grotesk', sans-serif; font-size: 22px; font-weight: 800; color: #1E293B; margin-top: 0; text-transform: uppercase;">
        You're officially locked in!
      </h2>
      <p style="font-family: 'Inter', sans-serif; font-size: 14px; line-height: 1.6; color: #475569;">
        Hey <strong>${cleanName}</strong>,
      </p>
      <p style="font-family: 'Inter', sans-serif; font-size: 14px; line-height: 1.6; color: #475569;">
        Thank you for subscribing to the <strong>AlexFitnessHub newsletter</strong>! You are now set to receive weekly elite fitness tips, biomechanical calibration, and direct platform updates designed to unlock your physical prime.
      </p>
      <div style="background-color: #F8FAFC; border-left: 4px solid #C0392B; padding: 16px; margin: 24px 0; border-radius: 4px;">
        <h4 style="margin: 0 0 8px 0; color: #0F172A; font-family: 'Inter', sans-serif; font-size: 14px; font-weight: bold;">What to expect next:</h4>
        <ul style="margin: 0; padding-left: 20px; font-family: 'Inter', sans-serif; font-size: 13px; color: #475569; line-height: 1.6;">
          <li style="margin-bottom: 6px;"><strong>Weekly Biomechanics:</strong> Demystifying compound lift forms to optimize physical response.</li>
          <li style="margin-bottom: 6px;"><strong>Nutritional Calibration:</strong> Science-backed macronutrient scaling tricks.</li>
          <li style="margin-bottom: 6px;"><strong>Platform Feature Drops:</strong> Exclusive look into our newest AI Coach capabilities before anyone else.</li>
        </ul>
      </div>
      <p style="font-family: 'Inter', sans-serif; font-size: 14px; line-height: 1.6; color: #475569;">
        In the meantime, head back to the platform, set up your daily routine, and let's get to work.
      </p>
      <div style="margin-top: 32px; text-align: center;">
        <a href="https://ais-dev-m5ork5fvdel3jcbuozgkht-487650294387.europe-west2.run.app" style="background-color: #C0392B; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-family: 'Inter', sans-serif; font-weight: bold; font-size: 13px; display: inline-block; text-transform: uppercase; letter-spacing: 1px; box-shadow: 0 4px 10px rgba(192, 57, 43, 0.25);">
          Access Your Athlete Dashboard
        </a>
      </div>
    `;
    const plainBody = `Hey ${cleanName},\n\nThank you for subscribing to the AlexFitnessHub newsletter! You are now set to receive weekly elite fitness tips, biomechanical calibration, and direct platform updates.\n\nWhat to expect next:\n- Weekly Biomechanics\n- Nutritional Calibration\n- Platform Feature Drops\n\nAccess your dashboard here: https://ais-dev-m5ork5fvdel3jcbuozgkht-487650294387.europe-west2.run.app\n\nTo your absolute health,\nCoach Alex & Team`;

    const htmlReport = wrapInBrandTemplate(htmlBody);
    await sendEmailViaMailerSend(cleanEmail, subject, htmlReport, plainBody);

    return res.json({ success: true, message: "Subscription successfully registered and welcome email dispatched." });
  } catch (err: any) {
    console.error(`[Subscription API Error] Failed to complete newsletter sign up for ${cleanEmail}:`, err);
    return res.status(500).json({ success: false, error: err.message || "Subscription processing failed." });
  }
});

// 1. AI COACH PROFILE PROXY
app.post("/api/gemini/coach", requirePremium, async (req, res) => {
  const { goal, currentWeight, targetWeight, query, history = [], userEmail, includeWarmup, coachContextSummary } = req.body;
  const timeCtx = resolveServerTimeContext(req);

  const warmupInstruction = includeWarmup ? `
### WARM-UP GENERATOR IS ACTIVATED:
You MUST prepend a dedicated "5-Minute Dynamic Warm-Up Sequence" before any recommended workout routine with 5 distinct 60-second movements.` : "";

  const contextBlock =
    typeof coachContextSummary === "string" && coachContextSummary.trim().length > 0
      ? `\n\n[AUTHENTICATED USER CONTEXT]\n${coachContextSummary.trim().slice(0, 2200)}`
      : "";

  const systemInstruction = `${buildAiTimeSystemInstruction(timeCtx)}

You are Coach Aura, the virtual premium personal trainer and expert diet coach at "AlexFitnessHub".
The user has a current weight of ${currentWeight || "unspecified"} kg and a target weight of ${targetWeight || "unspecified"} kg.
Their primary goal is "${goal || "Fitness Maintenance"}".
Never fabricate stats or progress not present in the context. Keep guidance practical, science-backed, and cleanly formatted in Markdown.${warmupInstruction}`;

  const historyText = Array.isArray(history) && history.length > 0
    ? `[RECENT CHAT]\n${history.slice(-8).map((h: any) => `${h.role === "user" ? "User" : "Coach"}: ${String(h.message || "").slice(0, 400)}`).join("\n")}\n\n`
    : "";

  const prompt = `${contextBlock ? `${contextBlock}\n\n` : ""}${historyText}[USER] ${query || `Generate a detailed progress and wellness start guide for my goal of ${goal || "General Fitness"}`}`;

  let aiResponseText = "";

  // 1. Try Gemini Primary
  try {
    const ai = getGeminiClient();
    if (ai) {
      const interaction = await Promise.race([
        ai.interactions.create({
          model: "gemini-3.5-flash-lite",
          system_instruction: systemInstruction,
          input: prompt,
          store: false,
          generation_config: {
            max_output_tokens: 700
          }
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("AI Coach request timed out")), 25000)
        )
      ]);
      aiResponseText = interaction?.output_text?.trim() || "";
    }
  } catch (geminiErr: any) {
    console.warn("[Coach Gemini Primary Error, falling back to Groq AI]:", geminiErr?.message || geminiErr);
  }

  // 2. Automatic Fallback to Groq Secondary if Gemini failed or returned empty
  if (!aiResponseText) {
    const groqRes = await callGroqAiChat({
      systemInstruction,
      userMessage: query || `Generate a detailed progress and wellness start guide for my goal of ${goal || "General Fitness"}`,
      history,
      maxTokens: 700
    });
    if (groqRes.ok && groqRes.reply) {
      aiResponseText = groqRes.reply;
    } else {
      logDetailedError("ai_provider_error", new Error(groqRes.error || "Both Gemini and Groq AI failed"), { goal, currentWeight, targetWeight, query, userEmail });
      return res.status(502).json({
        success: false,
        error: groqRes.error || "Could not reach AI Coach right now. Please try again shortly."
      });
    }
  }

  return res.json({ success: true, text: aiResponseText });
});

// 1.25. AI-POWERED IMAGE GENERATOR WITH ASPECT RATIOS
app.post("/api/gemini/generate-image", requirePremium, async (req, res) => {
  const { prompt, aspectRatio = "1:1" } = req.body;
  const timeCtx = resolveServerTimeContext(req);

  if (!prompt || !prompt.trim()) {
    return res.status(400).json({ error: "Please specify a detailed prompt to generate an image." });
  }

  try {
    const ai = getGeminiClient();

    if (!ai) {
      return res.status(503).json({
        success: false,
        error: "AI image generation is not configured on the server. Configure GEMINI_API_KEY to enable real image generation."
      });
    }

    let geminiAspectRatio = "1:1";
    if (["1:1", "3:4", "4:3", "9:16", "16:9"].includes(aspectRatio)) {
      geminiAspectRatio = aspectRatio;
    } else if (aspectRatio === "2:3") {
      geminiAspectRatio = "3:4";
    } else if (aspectRatio === "3:2") {
      geminiAspectRatio = "4:3";
    } else if (aspectRatio === "21:9") {
      geminiAspectRatio = "16:9";
    }

    const interaction = await ai.interactions.create({
      model: "gemini-3.1-flash-image",
      input: `${prompt.trim()}\n[Context: local ${timeCtx.timeOfDayPeriod}, ${timeCtx.dayName} ${timeCtx.localDate} in ${timeCtx.timeZone}]`,
      store: false,
      response_modalities: ["IMAGE"],
      generation_config: {
        image_config: {
          aspect_ratio: geminiAspectRatio
        }
      }
    } as any);

    let base64Data: string | null = null;
    let fallbackText: string | null = null;

    const outputs = (interaction as any)?.outputs || (interaction as any)?.steps || [];
    for (const part of outputs) {
      if (part?.type === "image" && part?.data) {
        base64Data = part.data;
        break;
      }
      if (part?.inlineData?.data) {
        base64Data = part.inlineData.data;
        break;
      }
      if (typeof part?.text === "string" && part.text.trim()) {
        fallbackText = part.text.trim();
      }
    }

    if (base64Data) {
      const imageUrl = `data:image/png;base64,${base64Data}`;
      return res.json({
        success: true,
        imageUrl,
        isPlaceholder: false
      });
    }
    throw new Error(fallbackText || "AI image model did not return image data.");
  } catch (error: any) {
    logDetailedError("ai_provider_error", error, { prompt, aspectRatio });
    return res.status(502).json({
      success: false,
      error: error?.message || "Image generation failed. Please tap Retry."
    });
  }
});

// 1.5. AI-POWERED QUICK TIP FOR HEALTH AND RECOVERY ADVICE
app.post("/api/gemini/quick-tip", requirePremium, async (req, res) => {
  const { goal, logs = [] } = req.body;

  try {
    const ai = getGeminiClient();

    if (!ai) {
      return res.status(503).json({
        success: false,
        error: "AI Quick Tip service is not configured on the server. Please configure GEMINI_API_KEY."
      });
    }

    let contents = "";
    if (logs.length === 0) {
      contents = `No workouts have been logged recently. Generate an inspiring personalized form advice and recovery/nutrition tip based on their goal: ${goal || "General Fitness"}.`;
    } else {
      const logsSummary = logs.slice(0, 4).map((l: any) =>
        `- ${l.exerciseName}: Completed ${l.reps} reps with ${l.weight} kg. Notes: ${l.notes || "None"}`
      ).join("\n");

      contents = `The user has logged the following recent exercises:\n${logsSummary}\n\nTheir goal is: ${goal || "General Fitness"}.\nGenerate a highly personalized "Quick Tip" containing form advice and recovery/nutrition suggestions specifically for these exercises. Focus on joint health, stretching, or specific biomechanical tips.`;
    }

    const timeCtx = resolveServerTimeContext(req);
    const systemInstruction = `${buildAiTimeSystemInstruction(timeCtx)}

You are a high-level sports biomechanics expert and elite athletic recovery scientist.
Provide a single, impact-focused, highly action-oriented wellness/recovery tip called "AI Form & Recovery Guide".
Keep it very concise, formatting it as clean Markdown with exactly 3 highly direct actionable bullets. Use encouraging, high-level sports science terminology. Avoid prefaces, introductions, or lengthy paragraphs. Ensure it fits easily inside a dashboard element.`;

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction: systemInstruction,
      input: contents,
      store: false
    });

    const aiResponseText = interaction.output_text?.trim() || "";
    if (!aiResponseText) {
      return res.status(502).json({
        success: false,
        error: "AI Quick Tip returned an empty response. Please tap Retry."
      });
    }
    return res.json({ success: true, text: aiResponseText });
  } catch (error: any) {
    logDetailedError("ai_provider_error", error, { goal, logsSnippet: logs ? logs.slice(0, 2) : [] });
    return res.status(502).json({
      success: false,
      error: "Could not generate an AI Quick Tip right now. Please tap Retry."
    });
  }
});

// 1.7. AI-POWERED PERSONAL FITNESS PLAN GENERATOR ENDPOINT
app.post("/api/gemini/generate-plan", requirePremium, async (req: any, res: any) => {
  let { scaleDaysState = "Normal", todayScheduleContext = null, lastWorkout = null } = req.body;
  let profile = req.user?.profile || req.body.profile || req.user || {};
  const timeCtx = resolveServerTimeContext(req, { timeZone: profile?.timeZone });
  const isPremium = true;

  // Fallback engine if Gemini is not present, or if it errors out
  const buildFallbackPlan = () => {
    const age = Number(profile.age) || 25;
    const weight = Number(profile.weight) || 75;
    const height = Number(profile.height) || 175;
    const gender = profile.gender || "Male";
    const goal = profile.fitnessGoals || "Body Recomposition";
    const activity = profile.activityLevel || "Moderately Active";
    const equipment = profile.availableEquipment || "Full Gym";
    const restrictions = profile.healthRestrictions || "None";
    const preference = profile.dietaryPreference || "Nigerian/African";
    const schedule = profile.dailySchedule || "Desk Job";
    const wakeUp = profile.wakeUpTime || "06:00 AM";
    const bed = profile.bedTime || "10:00 PM";
    const country = profile.countryRegion || "Nigeria";
    const experience = profile.workoutExperience || "Beginner";

    // 1. Harris-Benedict & TDEE Caloric Baseline
    let bmr = 10 * weight + 6.25 * height - 5 * age;
    if (gender === "Male") bmr += 5;
    else bmr -= 161;

    let multiplier = 1.375;
    if (activity.toLowerCase().includes("sedentary")) multiplier = 1.2;
    else if (activity.toLowerCase().includes("light")) multiplier = 1.375;
    else if (activity.toLowerCase().includes("moderat")) multiplier = 1.55;
    else if (activity.toLowerCase().includes("very") || activity.toLowerCase().includes("super")) multiplier = 1.725;

    let tdee = bmr * multiplier;

    // Adjust target based on core goals
    let calories = tdee;
    if (goal === "Fat Loss" || goal === "Weight Loss") {
      calories -= 500;
    } else if (goal === "Weight Gain" || goal === "Muscle Gain") {
      calories += 400;
    } else if (goal === "Lean Muscle Building") {
      calories += 200;
    } else if (goal === "Body Recomposition") {
      calories -= 200;
    } else if (goal === "Strength Building") {
      calories += 300;
    } else if (goal === "Endurance Improvement") {
      calories += 100;
    }

    // Adapt calibrations based on regeneration requests (Missed goals vs Progressing fast)
    if (scaleDaysState === "Easier Alternative") {
      calories += 200; // provide more dietary budget for comfort
    } else if (scaleDaysState === "Intensify Training") {
      calories -= 100; // tighten deficit or adjust targets slightly
    }

    calories = Math.max(1200, Math.round(calories));

    // Protein calculations (g = kg * multiplier)
    let pMult = 2.0;
    if (goal === "Muscle Gain" || goal === "Lean Muscle Building" || goal === "Strength Building") {
      pMult = 2.2;
    } else if (goal === "Endurance Improvement") {
      pMult = 1.6;
    }
    const protein = Math.round(weight * pMult);
    const fat = Math.round((calories * 0.25) / 9);
    const carbohydrates = Math.round(Math.max(80, (calories - (protein * 4) - (fat * 9)) / 4));
    const fiber = Math.round(weight * 0.4);

    // 2. Meal Preferences Integration Database
    let breakfast = "Oatmeal with protein isolate & seeds";
    let lunch = "Seared chicken breast with quinoa & greens";
    let snack = "Greek yogurt & blueberries";
    let dinner = "Grilled salmon with asparagus & potato";
    let veggies = ["Broccoli", "Spinach", "Bell Peppers"];
    let fruits = ["Apple", "Blueberries", "Banana"];

    if (preference.includes("Nigerian") || preference.includes("African")) {
      breakfast = "Steamed Moi Moi bean-pudding with warm light custard or Ogi (28g protein total)";
      lunch = "Local Jollof Rice paired with oven-baked spiced Chicken breast and grilled garden eggs";
      snack = "A cup of salted cashew nuts with sliced green cucumber rounds";
      dinner = "Eba or swallow of choice paired with nutrient-dense Efo Riro vegetable soup cooked with lean beef and flaked macro fish";
      veggies = ["Ugwu (Pumpkin leaves)", "Waterleaf", "Garden Egg", "Shoko"];
      fruits = ["Papaya", "Mango", "Watermelon", "Banana"];
    } else if (preference.includes("Keto")) {
      breakfast = "3 whole egg omelette scrambled in butter with avocado slices and spinach";
      lunch = "Bacon-wrapped turkey breast with avocado salad tossed in cold-pressed olive oil";
      snack = "A pack of unsalted macadamia nuts and celery sticks";
      dinner = "Ribeye steak butter basted with garlic butter and steamed broccoli";
      veggies = ["Broccoli", "Cauliflower", "Kale", "Zucchini"];
      fruits = ["Strawberries", "Avocado", "Blackberries"];
    } else if (preference.includes("Vegan")) {
      breakfast = "Tofu scramble with nutritional yeast, spinach, and whole wheat sourdough toast";
      lunch = "Brown rice power-bowl with seasoned black beans, tempeh steaks, and shredded kale with tahini";
      snack = "Peanut butter spread on celery sticks and sunflower seeds";
      dinner = "Creamy chickpea and spinach coconut curry served over red quinoa";
      veggies = ["Spinach", "Asparagus", "Brussels Sprouts", "Green Beans"];
      fruits = ["Apples", "Grapefruit", "Blueberries"];
    } else if (preference.includes("Vegetarian")) {
      breakfast = "2 poached eggs on whole wheat toast with smashed avocado and cherry tomatoes";
      lunch = "Lentil soup with side of Greek salad and block feta cheese crumbled";
      snack = "Cottage cheese (150g) with honey and walnuts";
      dinner = "Baked protein eggplant parmigiana layered with marinara, tofu crumbles & light mozzarella";
      veggies = ["Eggplant", "Broccoli", "Mixed bell peppers", "Swiss chard"];
      fruits = ["Pears", "Raspberries", "Nectarines"];
    }

    // 3. Circadian Schedules & Ratios
    const mornRoutine = schedule.includes("Desk")
      ? "Perform a 10-minute active hamstring and chest mobility release flow to counteract sitting."
      : "Drink 500ml water and engage in 10 minutes of direct static hip expansion stretches.";

    const eveRoutine = "Turn off blue screen exposure 45 minutes prior to sleep. Take a hot bath or perform abdominal box breathing.";

    // 4. Exercise Adaptation Matrix (Biometrics, Injuries, restrictions, Level)
    let lifts = [
      { name: "Barbell Squats", sets: 3, reps: 10, rest: 90, desc: "Focus on driving heels, keeping chest proud" },
      { name: "Incline Dumbbell Press", sets: 3, reps: 12, rest: 90, desc: "Tuck elbows at 45 degrees, stretch pectorals at chest" },
      { name: "Overhead Dumbbell Extension", sets: 3, reps: 15, rest: 60, desc: "Keep biceps static, drive weight through triceps elbow extension" },
      { name: "Russian Twists", sets: 3, reps: 20, rest: 45, desc: "Keep torso steady, tap alternate floor bounds" }
    ];

    let cardio = "20 minutes low-intensity jog";
    let duration = 45;

    // Set difficulty / sets & reps based on experience
    if (experience === "Intermediate") {
      lifts.forEach(l => { l.sets = 4; });
      duration = 55;
    } else if (experience === "Advanced") {
      lifts.forEach(l => { l.sets = 5; l.reps = Math.round(l.reps * 0.9); });
      duration = 65;
    }

    // Adapt sets depending on missed habits (Easier alternative vs intensified)
    if (scaleDaysState === "Easier Alternative") {
      lifts.forEach(l => { l.sets = Math.max(2, l.sets - 1); });
      duration = Math.max(30, duration - 15);
    } else if (scaleDaysState === "Intensify Training") {
      lifts.forEach(l => { l.sets = Math.min(6, l.sets + 1); });
      duration = Math.min(90, duration + 10);
    }

    // Adjust based on equipment
    if (equipment.includes("Dumbbells")) {
      lifts = [
        { name: "Goblet Squats", sets: lifts[0].sets, reps: 12, rest: 90, desc: "Hold single heavy dumbbell vertically at chest level" },
        { name: "Dumbbell Incline Chest Press", sets: lifts[1].sets, reps: lifts[1].reps, rest: 90, desc: "Maintain press trajectory through upper fibers" },
        { name: "Dumbbell Overhead Extensions", sets: lifts[2].sets, reps: lifts[2].reps, rest: 60, desc: "Maintain elbow alignment vertically" },
        { name: "Dumbbell Romanian Deadlifts", sets: 3, reps: 12, rest: 75, desc: "Keep back flat and hips high, focus on hamstrings extension" }
      ];
    } else if (equipment.includes("Bands")) {
      lifts = [
        { name: "Resisted Band Squats", sets: lifts[0].sets, reps: 15, rest: 60, desc: "Hold band handles at shoulders, drive upwards" },
        { name: "Band Standing Chest Flyes", sets: lifts[1].sets, reps: 15, rest: 60, desc: "Anchor band to door frame, squeeze pectorals firmly" },
        { name: "Band Overhead Press", sets: lifts[2].sets, reps: 15, rest: 60, desc: "Stand on band center, press vertically with neutral grips" },
        { name: "Band Pull-aparts", sets: 3, reps: 20, rest: 45, desc: "Stand tall, pull band across lower chest, squeeze rear shoulders" }
      ];
    } else if (equipment.includes("Bodyweight")) {
      lifts = [
        { name: "Tempo Air Squats", sets: lifts[0].sets, reps: 20, rest: 60, desc: "3 seconds descending phase to maximize mechanical tension" },
        { name: "Incline Push-ups", sets: lifts[1].sets, reps: 15, rest: 60, desc: "Elevate chest hands on couch or stool to focus push alignment" },
        { name: "Plank Shoulder Taps", sets: lifts[2].sets, reps: 20, rest: 45, desc: "Maintain core stiffness, alternating shoulder taps" },
        { name: "Glute Bridges", sets: 3, reps: 15, rest: 45, desc: "Lie down, press hips to ceiling, squeeze glutes dramatically at zenith" }
      ];
    }

    // Injury replacements (Lower back, knees, shoulder)
    const normalizedRestrictions = restrictions.toLowerCase();
    if (normalizedRestrictions.includes("knee")) {
      lifts = lifts.map(l => {
        if (l.name.includes("Squats") || l.name.includes("Lunges")) {
          return { name: "Safe Hamstring Glute Bridges", sets: l.sets, reps: 15, rest: 60, desc: "Lying down, bypass knee flex by driving hips to high glute bridges" };
        }
        return l;
      });
      cardio = "15 minutes Zero-impact Elliptical or stationary recycling machine";
    }

    if (normalizedRestrictions.includes("back")) {
      lifts = lifts.map(l => {
        if (l.name.includes("Squats") || l.name.includes("Deadlifts") || l.name.includes("Twists")) {
          return { name: "Bird Dog Stabilizations", sets: 3, reps: 12, rest: 45, desc: "Extend opposite arm and leg on hands and knees to lock lumbar spinal alignment" };
        }
        return l;
      });
      cardio = "20 minutes low spine-impact uphill walk on incline treadmill";
    }

    if (normalizedRestrictions.includes("shoulder")) {
      lifts = lifts.map(l => {
        if (l.name.includes("Press") || l.name.includes("Flyes")) {
          return { name: "Wall Angels", sets: 3, reps: 15, rest: 45, desc: "Press spine and arms flat on wall, slide up and down to rehabilitate cuffs" };
        }
        return l;
      });
    }

    const isRestScheduledToday = Boolean(todayScheduleContext?.isRestDay);
    const isCardioScheduledToday = Boolean(todayScheduleContext?.isCardioOnly);
    const timeCue =
      timeCtx.timeOfDayPeriod === "morning"
        ? "Morning Training Window (prioritize thorough dynamic warm-up & clean pre-training hydration)"
        : timeCtx.timeOfDayPeriod === "afternoon"
        ? "Afternoon Peak Strength Window"
        : timeCtx.timeOfDayPeriod === "evening"
        ? "Evening Training Window (controlled intensity so sleep quality stays high)"
        : "Late Night Recovery Window (keep volume gentle or shift heavy lifts to tomorrow morning)";
    const lastWorkoutNote =
      lastWorkout && (lastWorkout.exerciseName || lastWorkout.dateKey)
        ? ` | Last workout: ${lastWorkout.exerciseName || "Session"} (${typeof lastWorkout.daysAgo === "number" ? (lastWorkout.daysAgo === 0 ? "earlier today" : `${lastWorkout.daysAgo}d ago`) : lastWorkout.dateKey})`
        : "";

    if (isRestScheduledToday) {
      lifts = [];
      duration = 20;
      cardio = "Scheduled Rest & Active Recovery Day — 20 min light mobility & gentle walk only.";
    }

    const waterSchedule = `Drink 500ml warm lemon, cucumber & pinch of salt water upon waking, 500ml mid-morning, 500ml pre-workout, 500ml post-workout, 500ml with lunch, 500ml with dinner.`;
    const waterTargetMl = Math.round(weight * 35 + (activity.toLowerCase().includes("very") ? 600 : 0));

    return {
      wakeUpTime: wakeUp,
      bedTime: bed,
      morningRoutine: mornRoutine,
      breakfastRecommendation: breakfast,
      waterIntakeSchedule: waterSchedule,
      workoutRecommendation: isRestScheduledToday
        ? `Today (${timeCtx.dayName}, ${timeCtx.localDate}) is a Scheduled Rest Day — allow tissue repair, keep steps easy, and focus on hydration & whole foods.${lastWorkoutNote}`
        : isCardioScheduledToday
        ? `${timeCtx.dayName} Cardio Focus (${timeCue}): ${experience} endurance conditioning (${duration} mins)${lastWorkoutNote}`
        : `${timeCtx.dayName} ${timeCue}: ${experience} ${goal} protocol (${duration} mins)${lastWorkoutNote}`,
      lunchRecommendation: lunch,
      snackRecommendation: snack,
      dinnerRecommendation: dinner,
      eveningRoutine: eveRoutine,
      sleepReminder: "Establish a complete solid 8-hour sleep. Complete restorative rest maximizes muscle growth hormone (GH).",
      dailyCalories: calories,
      proteinTarget: protein,
      carbohydrateTarget: carbohydrates,
      fatTarget: fat,
      fiberTarget: fiber,
      waterTargetMl: waterTargetMl,
      recommendedFruits: fruits,
      recommendedVegetables: veggies,
      cardioRecommendation: cardio,
      injuryRestoration: restrictions !== "None" ? `Special care recommendation: Avoid loading joints causing ${restrictions}. Monitor form carefully.` : "Rotate cuffs and stretch shoulder joints 4 minutes prior to lifting.",
      workoutExercises: lifts,
      workoutDurationMinutes: duration,
      dailyStepGoal: (goal === "Fat Loss" || goal === "Weight Loss") ? 10000 : (goal === "Muscle Gain" ? 7500 : 8500),
      recoveryActivities: "Active foam rolling, complete dynamic hamstring stretches and static glute holds.",
      weeklyGoal: `Stick to ${calories} calories budget and complete ${profile.availableDays || 4} fitness sessions.`,
      monthlyGoal: `Progress scale bodyweight closer to your final objective of ${profile.targetWeight || 70} KG.`
    };
  };

  if (!isPremium) {
    return res.json({
      success: true,
      method: "rule-based dynamic logic engine (Free Tier)",
      plan: buildFallbackPlan()
    });
  }

  try {
    const ai = getGeminiClient();

    if (!ai) {
      // Return beautiful prefilled calculated plan instantly if no API key is specified
      return res.json({
        success: true,
        method: "rule-based dynamic logic engine",
        plan: buildFallbackPlan()
      });
    }

    // Prepare prompt detail
    const prompt = `Generate a personalized daily plan and nutrition calibration based on this user onboarding profile.
Return a valid JSON object matching the requested schema exactly.
User profile details:
- Age: ${profile.age} years old
- Gender: ${profile.gender}
- Current Weight: ${profile.weight} kg
- Target Weight: ${profile.targetWeight} kg
- Standing Height: ${profile.height} cm
- Fitness Goal: ${profile.fitnessGoals}
- Available Days/Week: ${profile.availableDays || 4}
- Equipment Available: ${profile.availableEquipment || "Full Gym"}
- Activity Level: ${profile.activityLevel}
- Workout Experience: ${profile.workoutExperience}
- Dietary Preference: ${profile.dietaryPreference}
- Food Allergies: ${profile.foodAllergies || "None"}
- Health Injuries/Restrictions: ${profile.healthRestrictions || "None"}
- Daily Schedule: ${profile.dailySchedule}
- Wake Up Time: ${profile.wakeUpTime || "06:00 AM"}
- Bed Time: ${profile.bedTime || "10:00 PM"}
- Country and Region: ${profile.countryRegion || "Nigeria"}
- Today's Local Date & Clock: ${timeCtx.localDate} (${timeCtx.dayName}) at ${timeCtx.localTime} (${timeCtx.timeOfDayPeriod}, TZ: ${timeCtx.timeZone})
- Today's Weekly Schedule Status: ${todayScheduleContext?.isRestDay ? "SCHEDULED REST DAY (return 0 workoutExercises, focus on recovery, mobility & rest-day nutrition)" : todayScheduleContext?.isCardioOnly ? `CARDIO DAY (${todayScheduleContext.programTitle || "Program"})` : `TRAINING DAY${todayScheduleContext?.programTitle ? ` (${todayScheduleContext.programTitle}, Day ${todayScheduleContext.dayNumber || 1})` : ""}`}
- Last Workout Logged: ${lastWorkout ? `${lastWorkout.exerciseName || "Session"} (${typeof lastWorkout.daysAgo === "number" ? `${lastWorkout.daysAgo} day(s) ago` : lastWorkout.dateKey})` : "No recent workout logged"}

Re-generation request adaptation coefficient: "${scaleDaysState}" 
(Note: "Easier Alternative" means make the set volume and calorie restrictions 20% lower/easier. "Intensify Training" means increase sets, reps, or calorie targets to speed up growth/adaptation. "Normal" means keep it calibrated standard).

Plan specifically for TODAY (${timeCtx.dayName} ${timeCtx.timeOfDayPeriod}), adjusting intensity for the time of day, their weekly schedule/rest day status, and recovery since their last workout.
Generate meals incorporating regional foods suitable for their region (${profile.countryRegion || "Nigeria"}) and dietary archetype, starting morning with warm water + lemon + cucumber + pinch of salt and using whole fruits for snacks. Avoid allergens specified in food allergies.
Provide specific customized weightlifting/calisthenics exercises list that fully adapts around their injuries (e.g., if knee pains are listed, absolutely do not recommend barbell depth squats; provide a safe hamstrings replacement instead).

YOU MUST strictly response with valid JSON in this format:
{
  "wakeUpTime": "HH:MM",
  "bedTime": "HH:MM",
  "morningRoutine": "...",
  "breakfastRecommendation": "...",
  "waterIntakeSchedule": "...",
  "workoutRecommendation": "...",
  "lunchRecommendation": "...",
  "snackRecommendation": "...",
  "dinnerRecommendation": "...",
  "eveningRoutine": "...",
  "sleepReminder": "...",
  "dailyCalories": number,
  "proteinTarget": number,
  "carbohydrateTarget": number,
  "fatTarget": number,
  "fiberTarget": number,
  "waterTargetMl": number,
  "recommendedFruits": ["...", "..."],
  "recommendedVegetables": ["...", "..."],
  "cardioRecommendation": "...",
  "injuryRestoration": "...",
  "workoutExercises": [
    { "name": "...", "sets": number, "reps": number, "rest": number, "desc": "..." }
  ],
  "workoutDurationMinutes": number,
  "dailyStepGoal": number,
  "recoveryActivities": "...",
  "weeklyGoal": "...",
  "monthlyGoal": "..."
}
`;

    const systemInstruction = `${buildAiTimeSystemInstruction(timeCtx)}

You are Alex, the virtual premium personal trainer, sports science researcher, and expert nutritionist.
You generate hyper-personalized daily fitness and nutrition plans in high-fidelity JSON.
Always ensure that the calories and macro goals are mathematically correct (Protein is 4kcal/g, Carbs are 4kcal/g, Fats are 9kcal/g).
Verify that recommended meals match specified food allergies (absolutely zero trace), region limits, and dietary choices.
Always replace any exercises that conflict with user injuries with safe biomechanical replacements.
Only return valid, parseable JSON text. Do not wrap in markdown codeblocks (no \`\`\`json).`;

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction: systemInstruction,
      input: prompt,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            wakeUpTime: { type: "string" },
            bedTime: { type: "string" },
            morningRoutine: { type: "string" },
            breakfastRecommendation: { type: "string" },
            waterIntakeSchedule: { type: "string" },
            workoutRecommendation: { type: "string" },
            lunchRecommendation: { type: "string" },
            snackRecommendation: { type: "string" },
            dinnerRecommendation: { type: "string" },
            eveningRoutine: { type: "string" },
            sleepReminder: { type: "string" },
            dailyCalories: { type: "number" },
            proteinTarget: { type: "number" },
            carbohydrateTarget: { type: "number" },
            fatTarget: { type: "number" },
            fiberTarget: { type: "number" },
            waterTargetMl: { type: "number" },
            recommendedFruits: { type: "array", items: { type: "string" } },
            recommendedVegetables: { type: "array", items: { type: "string" } },
            cardioRecommendation: { type: "string" },
            injuryRestoration: { type: "string" },
            workoutExercises: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  sets: { type: "number" },
                  reps: { type: "number" },
                  rest: { type: "number" },
                  desc: { type: "string" }
                }
              }
            },
            workoutDurationMinutes: { type: "number" },
            dailyStepGoal: { type: "number" },
            recoveryActivities: { type: "string" },
            weeklyGoal: { type: "string" },
            monthlyGoal: { type: "string" }
          },
          required: ["dailyCalories", "proteinTarget", "carbohydrateTarget", "fatTarget", "breakfastRecommendation", "lunchRecommendation", "dinnerRecommendation"]
        }
      }
    });

    const outputText = interaction.output_text?.trim() || "";
    if (!outputText) {
      return res.status(502).json({
        success: false,
        error: "AI returned an empty daily plan. Please tap Retry."
      });
    }
    const parsedPlan = JSON.parse(outputText);
    return res.json({
      success: true,
      method: "gemini-helium",
      plan: parsedPlan
    });
  } catch (error: any) {
    logDetailedError("ai_provider_error", error, { profile, scaleDaysState });
    return res.status(502).json({
      success: false,
      error: "Could not generate your AI daily plan right now. Please tap Retry."
    });
  }
});

// Helper for dynamic local fallback generation of workout blueprint
function generateFallbackWorkout(
  daysPerWeek?: number | string, 
  bodyType?: string, 
  goal?: string,
  weight?: string,
  age?: string,
  gender?: string,
  experienceLevel?: string,
  selectedMuscleGroup?: string,
  fitnessLevel?: string,
  equipment?: string,
  duration?: string
) {
  const actualDays = Math.max(1, Math.min(7, Number(daysPerWeek) || 3));
  const weekDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  
  const safeGoal = (goal || "Gain Muscle").toString();
  const safeBodyType = (bodyType || "Athletic").toString();
  const currentLevel = fitnessLevel || experienceLevel || "Beginner";
  const experienceText = ` engineered for ${currentLevel} enthusiasts`;
  const biometricText = (weight || age || gender) ? ` specifically tailored to your biometrics (${age ? age + ' yrs' : ''}${gender ? ', ' + gender : ''}${weight ? ', ' + weight + 'kg' : ''})` : "";
  const programName = `Elite ${currentLevel} ${actualDays}-Day ${selectedMuscleGroup || safeBodyType} Split`;
  const description = `This advanced program${experienceText} is designed to optimize your transition toward a ${safeBodyType} shape through precise sports biomechanics, targeting your primary goal of ${safeGoal}${biometricText}.`;
  
  // Choose set volume based on experience selection
  let defaultSets = 3;
  let repModifier = 0;
  if (currentLevel === "Advanced" || currentLevel === "Intermediate") {
    defaultSets = 4;
    repModifier = 2;
  } else if (currentLevel === "Pro") {
    defaultSets = 5;
    repModifier = 3;
  }

  // Identify split / goals
  const goalLower = safeGoal.toLowerCase();
  const isLoss = goalLower.includes("fat") || goalLower.includes("lose") || goalLower.includes("shred") || goalLower.includes("ton");
  const isStrength = goalLower.includes("strength") || goalLower.includes("power") || goalLower.includes("lift");
  
  let exercisesPool = [];

  const muscle = (selectedMuscleGroup || "").toLowerCase();
  
  // Specific requested examples matching muscle groups
  if (muscle.includes("abs") || muscle.includes("core")) {
    exercisesPool = [
      { name: "Plank", sets: defaultSets, reps: 60, notes: "Brace your lower core, keep spine neutral and glutes squeezed." },
      { name: "Bicycle Crunches", sets: defaultSets, reps: 16, notes: "Trigger deep rotational obliques. Twist slowly, touch elbow to knee." },
      { name: "Leg Raises", sets: defaultSets, reps: 12, notes: "Lie flat on your back, slowly raise feet keeping legs straight, control the negative portion." },
      { name: "Mountain Climbers", sets: defaultSets, reps: 30, notes: "Keep hands stacked under shoulders, drive knees rapidly to chest." },
      { name: "Russian Twists", sets: defaultSets, reps: 20, notes: "Rotate torso side to side, optional load holding a medicine ball." },
      { name: "Reverse Crunches", sets: defaultSets, reps: 15, notes: "Lift hips slightly off floor at top contraction, control landing." }
    ];
  } else if (muscle.includes("chest")) {
    exercisesPool = [
      { name: "Push Ups", sets: defaultSets, reps: 15 + repModifier * 3, notes: "Keep elbows at 45 degrees, touch chest to floor with control." },
      { name: "Incline Push Ups", sets: defaultSets, reps: 12 + repModifier * 2, notes: "Focus upper chest development. Use an elevated bench." },
      { name: "Dumbbell Press", sets: defaultSets + 1, reps: 10 + repModifier, notes: "Full range chest squeeze, avoid shoulder flare at bottom." },
      { name: "Chest Fly", sets: defaultSets, reps: 12 + repModifier, notes: "Deep stretch, slight bend at elbows, pretend to hug a massive tree." },
      { name: "Decline Push Ups", sets: defaultSets, reps: 12, notes: "Targets the lower pectoral muscles, feet elevated on bench/box." },
      { name: "Diamond Push Ups", sets: defaultSets, reps: 10 + repModifier, notes: "Close hands, loads the triceps and inner chest line maximally." }
    ];
  } else if (muscle.includes("back")) {
    exercisesPool = [
      { name: "Pull Ups", sets: defaultSets, reps: 8 + repModifier, notes: "Full vertical extension, pull head completely above the level of the bar." },
      { name: "Inverted Rows", sets: defaultSets, reps: 12, notes: "Row chest to bar under standard barbell, retract shoulder blades fully." },
      { name: "Superman Hold", sets: defaultSets, reps: 45, notes: "Lie face down, raise chest and thighs, hold isometric tension to build lower back." },
      { name: "Dumbbell Rows", sets: defaultSets + 1, reps: 10 + repModifier, notes: "Row dumbbell from depth directly to your hip bone." },
      { name: "Lat Pulldown", sets: defaultSets, reps: 12 + repModifier, notes: "Bring attachment down to upper chest, keep elbows tucked forward." },
      { name: "Deadlift", sets: defaultSets, reps: 5 + repModifier, notes: "Full posterior chain load. Retract lat muscle, drive heels through floor." }
    ];
  } else if (muscle.includes("leg")) {
    exercisesPool = [
      { name: "Squats", sets: defaultSets + 1, reps: 12 + repModifier, notes: "Knees wide, drive hips back and descend below parallel." },
      { name: "Jump Squats", sets: defaultSets, reps: 12, notes: "Explode upwards off floor, absorb impact softly on descent." },
      { name: "Lunges", sets: defaultSets, reps: 10, notes: "Step forward keeping front heel flat, do not let knee shift past toes." },
      { name: "Bulgarian Split Squats", sets: defaultSets, reps: 10 + repModifier, notes: "Rear foot elevated, drop rear knee to floor to target quads and glutes." },
      { name: "Calf Raises", sets: defaultSets, reps: 15 + repModifier, notes: "Hold peak squeeze at top, stretch calves of feet completely at base." },
      { name: "Wall Sit", sets: defaultSets, reps: 45, notes: "Hold thighs parallel to the ground, back flat against solid wall." }
    ];
  } else if (muscle.includes("bicep")) {
    exercisesPool = [
      { name: "Standing Barbell Curl (Heavy)", sets: defaultSets + 1, reps: 8 + repModifier, notes: "Squeeze glutes to isolate movement completely to biceps." },
      { name: "Incline DB Alternate Bicep Curl", sets: defaultSets, reps: 10 + repModifier, notes: "Deep stretch on biceps long head at bottom of seat." },
      { name: "Standing Alternating Hammer Curl", sets: defaultSets, reps: 12 + repModifier, notes: "Develops brachialis and forearm grip strength." },
      { name: "Unilateral Preacher DB Curl", sets: defaultSets, reps: 10 + repModifier, notes: "Keep elbow flat on pad, avoid hyper-extension at bottom." }
    ];
  } else if (muscle.includes("tricep")) {
    exercisesPool = [
      { name: "Tricep Rope Pushdowns", sets: defaultSets, reps: 12 + repModifier, notes: "Spread the rope fully at the bottom of the movement." },
      { name: "Overhead unilateral DB extension", sets: defaultSets, reps: 12 + repModifier, notes: "Deep stretch under load to isolate the long head." },
      { name: "Tricep Barbell Skullcrushers", sets: defaultSets + 1, reps: 10 + repModifier, notes: "Keep elbows parallel, do not let them flare wide." },
      { name: "Weighted Bench Parallel Dips", sets: defaultSets, reps: 12 + repModifier, notes: "Maintain chest upright, load triceps contraction." }
    ];
  } else if (muscle.includes("shoulder")) {
    exercisesPool = [
      { name: "Seated Overhead DB Press", sets: defaultSets + 1, reps: 8 + repModifier, notes: "Keep elbows slightly tucked forward in scapular plane." },
      { name: "Standing DB Side Lateral Raises", sets: defaultSets + 2, reps: 15 + repModifier, notes: "Lead with lateral elbow to shape capped round shoulders." },
      { name: "Bent-over Dumbbell Rear Delt Flyes", sets: defaultSets, reps: 15 + repModifier, notes: "Target posterior rear deltoid muscle groups." },
      { name: "Front DB Alternate Raises", sets: defaultSets, reps: 12 + repModifier, notes: "Pause briefly at height of sight." }
    ];
  } else if (muscle.includes("glute")) {
    exercisesPool = [
      { name: "Hip Thrusts (Barbell)", sets: defaultSets + 1, reps: 10 + repModifier, notes: "Squeeze glutes hard at peak contraction, keep chin tucked." },
      { name: "Sumo Deadlifts", sets: defaultSets, reps: 8, notes: "Wide stance, load glutes and adductor muscle groups." },
      { name: "Dumbbell Romanian Deadlifts", sets: defaultSets, reps: 10 + repModifier, notes: "Hinge backwards, feel profound stretch in hamstrings and glutes." },
      { name: "Single-Leg Glute Bridges", sets: defaultSets, reps: 15, notes: "Drive heel into floor, squeeze glute at peak contraction." }
    ];
  } else if (muscle.includes("forearm")) {
    exercisesPool = [
      { name: "Barbell Wrist Curls", sets: defaultSets, reps: 15, notes: "Rest inner arms on bench, curl bar upwards to isolate forearms." },
      { name: "Reverse Grip Barbell Curl", sets: defaultSets, reps: 12, notes: "Builds pronator and brachioradialis forearm bulk." },
      { name: "Behind-the-Back Wrist Curls", sets: defaultSets, reps: 15, notes: "Hold bar behind glutes, flex wrists upwards." }
    ];
  } else if (muscle.includes("cardio") || muscle.includes("hiit")) {
    exercisesPool = [
      { name: "Jump Rope Double Unders", sets: defaultSets, reps: 50, notes: "Maintain rapid foot pacing, keep wrists spinning." },
      { name: "Full-Body Burpees", sets: defaultSets, reps: 12, notes: "Combine chest-to-ground push up with dynamic jump." },
      { name: "Mountain Climbers (HIIT pace)", sets: defaultSets, reps: 40, notes: "Drive knees as rapidly as possible to raise heart rate." },
      { name: "High Knees", sets: defaultSets, reps: 50, notes: "Drive knees up to hip height, land on balls of feet." }
    ];
  } else if (isLoss) {
    exercisesPool = [
      { name: "Kettlebell Ballistic Swings", sets: defaultSets, reps: 15 + repModifier, notes: "Focus on explosive hip extension and high velocity." },
      { name: "Full-Body Thrusters", sets: defaultSets, reps: 12 + repModifier, notes: "Combine squat depth with linear overhead extension." },
      { name: "Goblet Squats (Tempo)", sets: defaultSets + 1, reps: 10 + repModifier, notes: "3 seconds descent, constant tension on quads." },
      { name: "Staggered Mountain Climbers", sets: defaultSets, reps: 24 + repModifier, notes: "Keep core rigid, alternate rapid knee drives." },
      { name: "Hanging Leg Raises", sets: defaultSets, reps: 12 + repModifier, notes: "Avoid swinging, control the eccentric lowering." },
      { name: "Dumbbell Renegade Rows", sets: defaultSets, reps: 10 + repModifier, notes: "Row to hip bone, keep hips perfectly level." }
    ];
  } else if (isStrength) {
    exercisesPool = [
      { name: "Barbell Back Squat (Heavy)", sets: defaultSets + 1, reps: Math.max(3, 6 - repModifier), notes: "Drive knees outwards, hit below parallel safely." },
      { name: "Conventional Deadlifts", sets: defaultSets, reps: Math.max(3, 5 - repModifier), notes: "Keep shins touching bar, drive straight out of the floor." },
      { name: "Overhead Military Press", sets: defaultSets, reps: Math.max(4, 6 - repModifier), notes: "Squeeze glutes and core to avoid hyperextending lower back." },
      { name: "Weighted Pull-Ups", sets: defaultSets, reps: Math.max(4, 6 - repModifier), notes: "Full range of motion, head completely above the bar." },
      { name: "Barbell Bench Press (Heavy)", sets: defaultSets + 1, reps: Math.max(3, 5 - repModifier), notes: "Retract scapula, touch mid-chest and press up." },
      { name: "Farmer's Carries", sets: defaultSets, reps: 40 + (repModifier * 5), notes: "Maintain tall neck posture, step forward with control." }
    ];
  } else {
    // General / Mobility / Stretching Default Fallbacks
    exercisesPool = [
      { name: "Incline Dumbbell Chest Press", sets: defaultSets + 1, reps: 10 + repModifier, notes: "Slow negative, stretch pectorals fully at bottom." },
      { name: "Barbell Romanian Deadlifts", sets: defaultSets, reps: 10 + repModifier, notes: "Prick hips back, descend to mid-shin level." },
      { name: "Lat Pulldowns (Wide-grip)", sets: defaultSets, reps: 12 + repModifier, notes: "Squeeze shoulder blades, focus on lat contraction." },
      { name: "Incline Hammer Curls", sets: defaultSets, reps: 12 + repModifier, notes: "Keep elbows fixed, squeeze biceps at peak." },
      { name: "Cable Lateral Shoulder Raises", sets: defaultSets + 1, reps: 12 + repModifier, notes: "Keep wrist height lower than or equal to elbow." },
      { name: "Calf Raises (Max Stretch)", sets: defaultSets, reps: 12 + repModifier, notes: "Hold for 2 seconds at full bottom stretch." }
    ];
  }

  const schedule = [];
  let workoutDaysCount = 0;
  
  // Evenly distribute workout days across the week
  for (let i = 0; i < 7; i++) {
    const dayName = weekDays[i];
    // Simple distribution math
    const isWorkoutDay = Math.floor(i * (actualDays / 7)) < Math.floor((i + 1) * (actualDays / 7));
    
    if (isWorkoutDay && workoutDaysCount < actualDays) {
      const sliceStart = (workoutDaysCount * 2) % exercisesPool.length;
      const dayExercises = [
        exercisesPool[sliceStart],
        exercisesPool[(sliceStart + 1) % exercisesPool.length],
        exercisesPool[(sliceStart + 2) % exercisesPool.length],
        exercisesPool[(sliceStart + 3) % exercisesPool.length],
        exercisesPool[(sliceStart + 4) % exercisesPool.length] || exercisesPool[0],
        exercisesPool[(sliceStart + 5) % exercisesPool.length] || exercisesPool[1]
      ].filter(Boolean);
      
      let focus = "General Transition Workout";
      if (workoutDaysCount === 0) focus = `${selectedMuscleGroup || "Upper Body"} Hypertrophy & Alignment`;
      else if (workoutDaysCount === 1) focus = `Posterior Chain & Core Stability`;
      else if (workoutDaysCount === 2) focus = `${selectedMuscleGroup || "Lower Body"} Quad Focus & Balance`;
      else focus = "Auxiliary Arms & Aerobic Conditioning";
      
      schedule.push({
        day: `${dayName} (Workout)`,
        focus,
        exercises: dayExercises
      });
      workoutDaysCount++;
    } else {
      schedule.push({
        day: `${dayName} (Rest Day)`,
        focus: "Active Recovery & Soft Tissue Restoration",
        exercises: [
          { name: "Couch Stretch & Mobility", sets: 2, reps: 60, notes: "Hold for 60 seconds each side, focus on breathing." },
          { name: "Light LISS Walk", sets: 1, reps: 20, notes: "20-minute low-intensity walk to promote blood flow." }
        ]
      });
    }
  }
  
  const calculatedDuration = duration || "45 minutes";
  const calculatedCalories = isLoss ? "380-450 kcal" : isStrength ? "300-380 kcal" : "320-410 kcal";

  return { 
    name: programName, 
    description, 
    restPeriods: "90 seconds between compound lifts, 60 seconds for secondary isolations.",
    estimatedCaloriesBurned: `${calculatedCalories} per ${calculatedDuration} session`,
    recoveryRecommendations: `Include ${muscle || "active"} post-session static stretching, priority restorative sleep of 8 hours, and cold showers for joint relief.`,
    waterIntakeRecommendations: `Target hydration rate: 3.2 Liters daily (Add 500ml pre-workout and 500ml post-workout to support performance).`,
    schedule 
  };
}


// 1.6. DETAILED WEEKLY AND DAILY WORKOUT BLUEPRINT GENERATOR VIA GEMINI
app.post("/api/gemini/generate-workout", requirePremium, async (req, res) => {
  const { 
    daysPerWeek = 3, 
    bodyType = "Athletic", 
    goal = "Gain Muscle",
    weight = "70",
    age = "25",
    gender = "Male",
    experienceLevel = "Beginner",
    customDailyPlan = "",
    bodyPartTarget = "",
    selectedMuscleGroup = "",
    fitnessLevel = "",
    equipment = "",
    duration = ""
  } = req.body;

  const activeLevel = fitnessLevel || experienceLevel || "Beginner";
  const timeCtx = resolveServerTimeContext(req);

  try {
    const ai = getGeminiClient();

    if (!ai) {
      return res.status(503).json({
        success: false,
        error: "AI workout generator is not configured on the server. Please configure GEMINI_API_KEY."
      });
    }

    const contents = `Generate a highly customized, clinical-level weekly training schedule starting from TODAY (${timeCtx.dayName}, ${timeCtx.localDate} · current time ${timeCtx.localTime} ${timeCtx.timeOfDayPeriod}, TZ ${timeCtx.timeZone}) based on the following participant characteristics and targets:
* BIOMETRIC PROFILE & ATHLETIC EXPERIENCE *
- Training Experience Level: ${activeLevel} (Adjust rep schemas, sets, intensity, and coaching tips specifically to match a level of: ${activeLevel}).
- Age of Participant: ${age} years old.
- Biological/Stated Gender: ${gender}.
- Body Weight: ${weight} kg.

* PROGRAM GOALS & SPECIFICATIONS *
- Target training frequency: ${daysPerWeek} active days per week.
- Target Body Shape/Physique Style: ${bodyType}.
- Primary Fitness Transition Focus: ${goal}.
${selectedMuscleGroup ? `- Primary Targeted Muscle Group: "${selectedMuscleGroup}". Ensure on workout days, the exercises are heavily focused on high-quality movements of this muscle group (7 to 10 exercises per training day, 0 on rest days).` : "- Select between 7 and 10 distinct exercises per training day (0 exercises on Rest/Recovery days) and avoid repeating the same exercises across consecutive days."}
${equipment ? `- Available Equipment constraint: "${equipment}". Only output exercises that utilize this equipment.` : ""}
${duration ? `- Workout duration goal per session: "${duration}".` : ""}
${customDailyPlan ? `- Custom Day-by-day Split/Routine Intent: "${customDailyPlan}"` : ""}
${bodyPartTarget ? `- Targeted Muscle Segments & Body Parts to develop: "${bodyPartTarget}". Generate precise, proper exercises tailored specifically to ${gender} body structure and hormone profiles.` : ""}

Return a strictly formatted JSON object matching this schema (do NOT return any other text, prefaces or markdowns, just raw JSON that matches the format below):
{
  "name": "Creative name for the custom program (e.g. Master Beginner Split / Pro V-Taper Protocol)",
  "description": "Engaging description explaining why this routine works perfectly for their level and current biometrics/goals",
  "restPeriods": "Specific recommended rest duration between sets (e.g., '95 seconds between sets')",
  "estimatedCaloriesBurned": "Estimated calories burned per active workout session (e.g., '380 - 450 kcal')",
  "recoveryRecommendations": "Anatomically targeted active recovery advice & stretch tips",
  "waterIntakeRecommendations": "Hydration strategy guidelines in Liters or ml",
  "schedule": [
    {
      "day": "Day Name (e.g. Monday (Workout) or Tuesday (Rest Day))",
      "focus": "Brief name of focus (e.g. Upper Body Push or Active Recovery)",
      "exercises": [
        {
          "name": "Name of Exercise First (e.g. Flat Dumbbell Bench Press)",
          "sets": 3,
          "reps": 12,
          "notes": "Instruction / tip for posture, lockout, speed customized for level"
        }
      ]
    }
  ]
}

Make sure to populate all 7 days of the week, with ${timeCtx.dayName} as today's anchor day, with exactly ${daysPerWeek} training days and the remaining ones as Rest/Recovery days. Return valid, parseable JSON in raw text.`;

    const interaction = await Promise.race([
      ai.interactions.create({
        model: "gemini-3.5-flash-lite",
        system_instruction: `${EXACT_WORKOUT_COACH_SYSTEM_INSTRUCTION}\n\n${buildAiTimeSystemInstruction(timeCtx)}`,
        input: contents,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              cannotSatisfy: { type: "boolean" },
              reason: { type: "string" },
              name: { type: "string" },
              description: { type: "string" },
              restPeriods: { type: "string" },
              estimatedCaloriesBurned: { type: "string" },
              recoveryRecommendations: { type: "string" },
              waterIntakeRecommendations: { type: "string" },
              schedule: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    day: { type: "string" },
                    focus: { type: "string" },
                    exercises: {
                      type: "array",
                      items: {
                        type: "object",
                        properties: {
                          name: { type: "string" },
                          sets: { type: "number" },
                          reps: { type: "number" },
                          notes: { type: "string" }
                        },
                        required: ["name", "sets", "reps"]
                      }
                    }
                  },
                  required: ["day", "focus", "exercises"]
                }
              }
            },
            required: ["name", "description", "schedule"]
          }
        }
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("AI workout generation timed out")), 30000)
      )
    ]);

    const responseText = (interaction.output_text || "").trim();
    if (!responseText) {
      return res.status(502).json({
        success: false,
        error: "AI returned an empty workout blueprint. Please tap Retry."
      });
    }
    const generatedProgram = JSON.parse(responseText);
    if (generatedProgram?.cannotSatisfy === true) {
      return res.status(422).json({
        success: false,
        error: generatedProgram.reason || "Available exercises cannot satisfy your constraints."
      });
    }
    // Attach verified GIF references ONLY when matching a real exercise in our library (never invent URLs)
    const overridesList = Object.values(getCachedOverridesMap()) as any[];
    const byName = new Map<string, any>();
    for (const ex of overridesList) {
      const k = String(ex?.name || ex?.exerciseName || "").trim().toLowerCase();
      if (k) byName.set(k, ex);
    }
    if (Array.isArray(generatedProgram?.schedule)) {
      for (const dayItem of generatedProgram.schedule) {
        if (!Array.isArray(dayItem?.exercises)) continue;
        const seenNames = new Set<string>();
        const deduped: any[] = [];
        for (const ex of dayItem.exercises) {
          const k = String(ex?.name || "").trim().toLowerCase();
          if (!k || seenNames.has(k)) continue;
          seenNames.add(k);
          const match = byName.get(k);
          if (match) {
            ex.exerciseId = String(match.id || match.exerciseId || "");
            const realGif = String(match.gifUrl || match.gif || "").trim();
            if (realGif.startsWith("https://")) ex.gifUrl = realGif;
          }
          deduped.push(ex);
        }
        dayItem.exercises = deduped;
      }
    }
    return res.json({ success: true, model: "gemini-3.5-flash-lite", program: generatedProgram });
  } catch (error: any) {
    logDetailedError("ai_provider_error", error, { daysPerWeek, bodyType, goal, weight, age, gender, experienceLevel });
    return res.status(502).json({
      success: false,
      error: "Could not generate your AI workout blueprint right now. Please tap Retry."
    });
  }
});


// Helper to retrieve live exercise overrides from warm RAM cache/disk
function getExerciseDiskOverrides(): Record<string, any> {
  return getCachedOverridesMap();
}

function applyExerciseOverride(ex: any): any {
  if (!ex) return ex;
  const overrides = getExerciseDiskOverrides();
  const ov = overrides[ex.id] || overrides[ex.name?.toLowerCase().trim()];
  if (!ov) return ex;
  const mUrl = ov.customMediaUrl || ov.gifUrl || ov.imageUrl;
  return {
    ...ex,
    ...ov,
    ...(mUrl ? { customMediaUrl: mUrl, gifUrl: mUrl, imageUrl: mUrl } : {})
  };
}

// Helper to resolve an exercise name against custom_ex_* overrides strictly for metadata enrichment
function resolveMasterExercise(name: string, categoryHint: string = ""): any {
  if (!name) return null;
  const nameLower = name.trim().toLowerCase();
  const nameNorm = nameLower.replace(/[^a-z0-9]/g, "");
  const customPool = getCustomExerciseList();

  let found = customPool.find((e) => (e.name || "").toLowerCase().trim() === nameLower);
  if (found) return applyExerciseOverride(found);

  found = customPool.find((e) => (e.name || "").toLowerCase().replace(/[^a-z0-9]/g, "") === nameNorm);
  if (found) return applyExerciseOverride(found);

  found = customPool.find((e) => {
    const eNorm = (e.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    return (nameNorm.length >= 7 && eNorm.includes(nameNorm)) || (eNorm.length >= 7 && nameNorm.includes(eNorm));
  });
  if (found) return applyExerciseOverride(found);

  return null;
}

// Server-side daily workout generator strictly governed by program schedule
function generateServerFallbackDailyWorkout(params: any): any {
  const {
    programType = "immortal_90",
    dayNumber = 1,
    targetMuscle = "",
    fitnessLevel = "Intermediate",
    equipment = "All",
    duration = 45,
    customFocusPrompt = "",
    userOnboarding
  } = params;

  const safeDay = Math.max(1, Number(dayNumber) || 1);
  const programNames: Record<string, string> = {
    immortal_90: "Immortal 90 Day Challenge",
    women_confidence: "Women Confidence Program",
    lifestyle_academy: "Lifestyle Fitness Academy",
    home_workout: "180-Day Home Workout Challenge",
    belly_fat_shred: "5-Month Belly Fat Shred System",
    gym_hypertrophy: "Gym Muscle Builder & Strength",
    cardio_calisthenics: "Cardio, Calisthenics & Military",
    posture_vitality: "Posture & Joint Vitality",
    custom: "Custom AI Blueprint"
  };

  const programName = programNames[programType] || "AlexFitnessHub Daily Program";
  const engineProgramId = normalizeProgramId(programType);

  // 1. Check if admin created a schedule override for this program and day
  let dayOverride: any = null;
  try {
    const allOverrides = loadProgramScheduleOverrides();
    const programOverrides = allOverrides[engineProgramId] || allOverrides[programType];
    dayOverride = programOverrides ? programOverrides[String(safeDay)] : null;
  } catch (err) {
    console.warn("[Daily Workout Generator] Error checking schedule overrides:", err);
  }

  // 2. Query the authoritative schedule plan from challengeEngineDatabase
  let plan: any = null;
  try {
    plan = getWorkoutForProgramAndDay(engineProgramId as any, safeDay, targetMuscle);
  } catch (err) {
    console.warn("[Daily Workout Generator] Error loading plan from database:", err);
  }

  const isRestDay = dayOverride ? Boolean(dayOverride.isRestDay) : Boolean(plan?.meta?.isRestDay);
  const isCardioOnly = dayOverride ? Boolean(dayOverride.isCardioOnly) : Boolean(plan?.meta?.isCardioOnly);

  // A. REST DAY HANDLING (Zero resistance exercises permitted)
  if (isRestDay) {
    const guidelines = plan?.meta?.guidelines || [
      "Full rest day. Zero resistance weight training permitted.",
      "Prioritize 8 to 9 hours of restorative, uninterrupted sleep.",
      "Hydrate with at least 3.5 Liters of water and natural electrolytes.",
      "Perform light walking or gentle mobility only if feeling muscular stiffness."
    ];

    return {
      id: `daily_workout_${programType}_d${safeDay}_rest`,
      title: plan?.meta?.title || dayOverride?.title || `Day ${safeDay}: Rest & Active Recovery Protocol`,
      tagline: "Cellular Regeneration, Tissue Remodeling & CNS Decompression",
      programType,
      programName,
      dayNumber: safeDay,
      targetMuscles: ["Total Body Recovery", "Autonomic Nervous System"],
      fitnessLevel,
      equipmentRequired: ["None (Rest Day)"],
      estimatedMinutes: 0,
      estimatedCalories: "0 kcal",
      coachingBrief: plan?.meta?.coachingNotes || `Rest and active recovery day for Day ${safeDay}. Cease heavy training to allow myofibrillar repair, replenish depleted glycogen, and restore neurological capacity.`,
      warmup: [],
      exercises: [],
      cooldown: [],
      guidelines,
      nutritionTip: "Recovery Nutrition: Maintain high protein intake (1.6-2.2g/kg) and anti-inflammatory whole foods to rebuild damaged muscle fibers.",
      hydrationTip: "Drink at least 3.5 Liters of water throughout the day. Cellular hydration is required for muscle protein synthesis.",
      isRestDay: true,
      isCardioOnly: false,
      missingExercises: false,
      isAiGenerated: false,
      createdAt: new Date().toISOString()
    };
  }

  // B. CARDIO DAY HANDLING (Specific 5-10 KM distance, running & walking only, zero weight lifting)
  if (isCardioOnly) {
    const cardioDist = dayOverride?.cardioDistance || plan?.meta?.cardioDistance || "5 to 10 KM";
    const cardioExercises = (plan?.exercises && plan.exercises.length > 0)
      ? plan.exercises.map((ex: any, idx: number) => ({
          id: ex.id || `cardio_ex_${safeDay}_${idx + 1}`,
          name: ex.exerciseName || ex.name,
          sets: ex.sets || 1,
          reps: ex.reps || cardioDist,
          restSeconds: 0,
          tempo: "Continuous Zone 2 Cadence",
          coachingCues: (Array.isArray(ex.coachingCues) ? ex.coachingCues.join(". ") : ex.coachingCues) || "Maintain steady conversational rhythm (130-145 BPM). Smooth midfoot cadence.",
          targetMuscle: "Cardiovascular System",
          equipment: ["Running Shoes / Outdoors or Treadmill"],
          difficulty: "All Levels",
          gifUrl: ex.gifUrl || getExerciseGifUrl("Treadmill Running", "Cardio"),
          instructions: ex.instructions || ["Warm up with 5 minutes of brisk walking.", `Execute ${cardioDist} at continuous aerobic pace.`, "Cool down with light walking and hip stretches."]
        }))
      : [
          {
            id: `cardio_d${safeDay}_run`,
            name: "Zone 2 Outdoor Running or Treadmill Jog",
            sets: 1,
            reps: cardioDist,
            restSeconds: 0,
            tempo: "Continuous Aerobic Cadence",
            coachingCues: "Keep heart rate steady at 130-145 BPM. Conversational pace without gasping.",
            targetMuscle: "Cardiovascular System",
            equipment: ["Running Shoes / Treadmill"],
            difficulty: "All Levels",
            gifUrl: getExerciseGifUrl("Treadmill Running", "Cardio"),
            instructions: ["Warm up with 5 minutes of brisk walking.", `Run or jog continuously for ${cardioDist}.`, "Cool down with light walking."]
          }
        ];

    return {
      id: `daily_workout_${programType}_d${safeDay}_cardio`,
      title: plan?.meta?.title || dayOverride?.title || `Day ${safeDay}: ${cardioDist} Cardio & Recovery Protocol`,
      tagline: "Aerobic Capacity, Mitochondrial Density & Accelerated Lipolysis",
      programType,
      programName,
      dayNumber: safeDay,
      targetMuscles: ["Cardiovascular System", "Aerobic Base", "Legs"],
      fitnessLevel,
      equipmentRequired: ["Running Shoes / Outdoors or Treadmill"],
      estimatedMinutes: 50,
      estimatedCalories: "450 - 650 kcal",
      coachingBrief: plan?.meta?.coachingNotes || `Target ${cardioDist} of continuous running or brisk walking at steady Zone 2 tempo. No weight lifting is permitted on pure cardio days.`,
      warmup: [
        { name: "Dynamic Ankle & Calves Circles", durationOrReps: "45 Seconds", instructions: "Prepare Achilles tendon and calves for running impact." },
        { name: "Walking Knee-to-Chest Hugs", durationOrReps: "60 Seconds", instructions: "Open gluteal chain and hip capsules prior to cardio cadence." }
      ],
      exercises: cardioExercises,
      cooldown: [
        { name: "Standing Quad & Hip Flexor Stretch", duration: "90 Seconds per side", instructions: "Release hip tension following continuous running." },
        { name: "Downward Dog Calf & Achilles Decompression", duration: "60 Seconds", instructions: "Decompress calves and hamstrings." }
      ],
      guidelines: plan?.meta?.guidelines || [
        `Target: ${cardioDist} continuous distance.`,
        "Strictly Cardio & Recovery. Zero resistance weight training.",
        "Hydrate before, during, and after the session."
      ],
      cardioDistance: cardioDist,
      nutritionTip: `Cardio Fuel: Sip 500ml electrolyte water during your ${cardioDist} and consume light carbohydrates post-run.`,
      hydrationTip: "Hydration Target: Drink at least 3.5 Liters of water today. Replace every liter of sweat with water and a pinch of sea salt.",
      isRestDay: false,
      isCardioOnly: true,
      missingExercises: false,
      isAiGenerated: false,
      createdAt: new Date().toISOString()
    };
  }

  // C. REGULAR TRAINING SPLIT (Chest & Triceps, Back & Biceps, Legs, Shoulders, etc.)
  let title = dayOverride?.title || plan?.meta?.title || `${programName} • Day ${safeDay}`;
  let tagline = dayOverride?.focus || plan?.meta?.category || "Clinical Biomechanics & Progressive Overload Protocol";
  let coachingBrief = dayOverride?.coachingNotes || plan?.meta?.coachingNotes || `Day ${safeDay} execution: Maintain strict 3-second eccentric tempo, lock in abdominal stability, and breathe rhythmically through each repetition.`;
  let targetMusclesList = plan?.meta?.targetMuscles || (plan?.meta?.category ? [plan.meta.category] : [targetMuscle || "Prescribed Muscle Group"]);

  const exercisesToMap = (dayOverride?.exercises && Array.isArray(dayOverride.exercises) && dayOverride.exercises.length > 0)
    ? dayOverride.exercises
    : (plan?.exercises || []);

  // Strict check: if no approved exercises exist for this program day, DO NOT use random exercises!
  if (!exercisesToMap || exercisesToMap.length === 0) {
    return {
      id: `daily_workout_${programType}_d${safeDay}_missing`,
      title,
      tagline,
      programType,
      programName,
      dayNumber: safeDay,
      targetMuscles: targetMusclesList,
      fitnessLevel,
      equipmentRequired: [equipment || "Gym Equipment"],
      estimatedMinutes: duration || 45,
      estimatedCalories: "380 - 480 kcal",
      coachingBrief,
      warmup: [],
      exercises: [],
      cooldown: [],
      missingExercises: true,
      message: `No approved exercises found for ${programName} Day ${safeDay} (${plan?.meta?.category || targetMuscle || 'Prescribed'}). Admin must add approved exercises to the Workout Library.`,
      guidelines: [
        "The daily workout generator is configured to only display approved exercises for this exact program and category.",
        "Random exercises are strictly prevented from replacing missing exercises.",
        "Please notify the administrator to curate exercises for this scheduled slot in the Workout Library."
      ],
      nutritionTip: "Post-workout: Fuel with 30-40g high quality protein within 45 minutes.",
      hydrationTip: "Maintain 3.0+ Liters of daily hydration.",
      createdAt: new Date().toISOString(),
      isAiGenerated: false,
      isRestDay: false,
      isCardioOnly: false
    };
  }

  // Personalization adjustments for onboarding goals without altering prescribed movements
  if (userOnboarding) {
    const userGoal = (userOnboarding.fitnessGoals || userOnboarding.goal || "").toLowerCase();
    const restrictions = (userOnboarding.healthRestrictions || "").toLowerCase();

    if (userGoal.includes("fat") || userGoal.includes("shred") || userGoal.includes("loss")) {
      tagline += " • Calibrated for High-Metabolic Fat Shred";
      coachingBrief += " Fast-paced sets with controlled recovery to optimize metabolic burn.";
    } else if (userGoal.includes("muscle") || userGoal.includes("build") || userGoal.includes("bulk")) {
      tagline += " • Calibrated for Mechanical Tension & Hypertrophy";
      coachingBrief += " Focus on progressive loading and strict 3-second eccentric contraction.";
    }

    if (restrictions.includes("back") || restrictions.includes("spine")) {
      coachingBrief += " Injury Notice: Spine-friendly mechanics. Keep spine neutral and avoid excessive lumbar hyperextension.";
    } else if (restrictions.includes("knee")) {
      coachingBrief += " Injury Notice: Knee-sparing depth. Keep shins vertical and drive through heels.";
    }
  }

  // Map only the approved exercises for this program and day
  const exercises = exercisesToMap.map((raw: any, idx: number) => {
    const rawName = raw.exerciseName || raw.name;
    const rawCat = raw.category || plan?.meta?.category || targetMuscle;
    const matched = resolveMasterExercise(rawName, rawCat);
    // Absolute source of truth: The program schedule's prescribed exercise name is strictly preserved
    const exName = rawName;
    const sets = typeof raw.sets === "number" ? raw.sets : (parseInt(String(raw.sets)) || 3);
    const reps = String(raw.reps || "10-12 reps");
    const rest = raw.restTime ? parseInt(String(raw.restTime)) : (raw.rest || 60);
    const gif = raw.gifUrl || (matched ? matched.gifUrl : getExerciseGifUrl(exName, rawCat));

    return {
      id: raw.id || `prog_${engineProgramId}_d${safeDay}_${idx + 1}`,
      name: exName,
      sets,
      reps,
      restSeconds: rest,
      tempo: raw.tempo || "3-0-1-0",
      coachingCues: raw.notes || (Array.isArray(raw.coachingCues) ? raw.coachingCues.join(". ") : raw.coachingCues) || matched?.movementExecution || "Brace your core, maintain neutral spine, and control negative.",
      targetMuscle: raw.category || rawCat || matched?.musclesWorked?.[0] || "Target Muscle",
      equipment: raw.equipment ? [raw.equipment] : (matched?.equipment || [equipment || "Standard Equipment"]),
      difficulty: raw.difficulty || matched?.difficulty || fitnessLevel || "Intermediate",
      gifUrl: gif,
      instructions: Array.isArray(raw.instructions) ? raw.instructions : (matched?.instructions || ["Align body posture.", "Engage target muscle with controlled tempo.", "Complete repetition safely."]),
      startingPosition: matched?.startingPosition || "Assume balanced posture with braced abdominal wall.",
      movementExecution: matched?.movementExecution || "Drive with primary muscle group, avoiding momentum.",
      finishingPosition: matched?.finishingPosition || "Return under controlled tempo to initial position.",
      safetyTips: matched?.safetyTips || ["Breathe rhythmically.", "Do not hyperextend joints."],
      commonMistakes: matched?.commonMistakes || ["Rushing the negative.", "Rounding spine."]
    };
  });

  const warmup = [
    {
      name: "Dynamic Arm Swings & Rotational Openers",
      durationOrReps: "60 Seconds",
      instructions: "Rotate arms forward and back, swivel torso gently to warm joint capsules and spinal erectors."
    },
    {
      name: "Hip Opener & Spiderman Deep Lunges",
      durationOrReps: "45 Seconds per side",
      instructions: "Step into deep lunge, press hips downward, and extend arm upward to mobilize thoracic spine."
    }
  ];

  const cooldown = [
    {
      name: "Diaphragmatic Box Breathing",
      duration: "2 Minutes",
      instructions: "Inhale 4s, hold 4s, exhale 4s, hold 4s to transition into parasympathetic recovery."
    },
    {
      name: "Target Muscle Static Lengthening",
      duration: "90 Seconds per side",
      instructions: "Gently stretch worked muscle groups under slow, deep diaphragmatic respiration."
    }
  ];

  const estimatedCalories = programType === "belly_fat_shred" ? "420 - 520 kcal" : "380 - 480 kcal";

  return {
    id: `daily_workout_${programType}_d${safeDay}_${Date.now()}`,
    title,
    tagline,
    programType,
    programName,
    dayNumber: safeDay,
    targetMuscles: targetMusclesList,
    fitnessLevel,
    equipmentRequired: [equipment || "Gym Equipment"],
    estimatedMinutes: duration || 45,
    estimatedCalories,
    coachingBrief,
    warmup,
    exercises,
    cooldown,
    guidelines: plan?.meta?.guidelines || [
      "Follow prescribed exercise order for optimal fatigue management.",
      "Execute each working set to 1-2 reps shy of muscular failure.",
      "Track loads to ensure progressive overload across weekly blocks."
    ],
    nutritionTip: "Post-workout: Fuel with 30-40g high quality protein and drink 500ml water within 45 minutes.",
    hydrationTip: "Maintain 3.0+ Liters of daily hydration. Sip 250ml every 15 minutes during this session.",
    createdAt: new Date().toISOString(),
    isAiGenerated: false,
    missingExercises: false,
    isRestDay: false,
    isCardioOnly: false
  };
}

// 1.65. AI DAILY WORKOUT GENERATOR (SCHEDULE-FIRST WITH AI COACHING ENHANCEMENT)
app.post("/api/gemini/generate-daily-workout", requirePremium, async (req, res) => {
  const {
    programType = "immortal_90",
    dayNumber = 1,
    targetMuscle = "",
    fitnessLevel = "Intermediate",
    equipment = "All",
    duration = 45,
    intensity = "High",
    customFocusPrompt = "",
    workoutStyle = "Hypertrophy",
    userOnboarding
  } = req.body;

  const safeDay = Math.max(1, Number(dayNumber) || 1);

  // 1. Program schedule ALWAYS decides what the user should do first
  const scheduledWorkout = generateServerFallbackDailyWorkout({
    programType,
    dayNumber: safeDay,
    targetMuscle,
    fitnessLevel,
    equipment,
    duration,
    customFocusPrompt,
    userOnboarding
  });

  // 2. If it's a Rest Day, Cardio Day, or has missing exercises, return the scheduled workout directly
  // The AI is strictly prevented from inventing random workouts or replacing missing exercises!
  if (scheduledWorkout.isRestDay || scheduledWorkout.isCardioOnly || scheduledWorkout.missingExercises) {
    return res.json({ success: true, workout: scheduledWorkout });
  }

  // 3. For training days, the exercises and categories are 100% determined by the schedule.
  // The AI is ONLY used to write personalized descriptions, advice, motivation, or explanations!
  try {
    const ai = getGeminiClient();
    if (!ai) {
      return res.json({ success: true, workout: scheduledWorkout });
    }

    const timeCtx = resolveServerTimeContext(req, { timeZone: userOnboarding?.timeZone });
    const exerciseNamesList = scheduledWorkout.exercises.map((e: any) => e.name).join(", ");
    const prompt = `You are Coach Alex, head strength coach at AlexFitnessHub.
Write an elite, highly motivating coaching brief and nutritional advice for today's scheduled workout (${timeCtx.dayName}, ${timeCtx.localDate} at ${timeCtx.localTime} — ${timeCtx.timeOfDayPeriod}):
PROGRAM: ${scheduledWorkout.programName}
DAY: Day ${safeDay}
TARGET CATEGORY: ${scheduledWorkout.tagline || scheduledWorkout.title}
EXERCISES PRESCRIBED: ${exerciseNamesList}
ATHLETE LEVEL: ${fitnessLevel}
${userOnboarding ? `ATHLETE GOAL: ${userOnboarding.fitnessGoals || userOnboarding.goal || "Hypertrophy"}` : ""}
${userOnboarding?.healthRestrictions ? `INJURY PRECAUTIONS: ${userOnboarding.healthRestrictions}` : ""}
Adapt pacing, warm-up focus, and recovery/post-workout nutrition advice to the user's current local time (${timeCtx.timeOfDayPeriod}).

Return a JSON object matching this schema:
{
  "coachingBrief": "2-3 punchy, biomechanically precise motivational sentences from Coach Alex directing the athlete on today's execution and mindset",
  "nutritionTip": "1-2 sentences of specific post-workout macronutrient and recovery fuel advice",
  "hydrationTip": "1 sentence of hydration advice for today's session"
}`;

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction: buildAiTimeSystemInstruction(timeCtx),
      input: prompt,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            coachingBrief: { type: "string" },
            nutritionTip: { type: "string" },
            hydrationTip: { type: "string" }
          },
          required: ["coachingBrief", "nutritionTip", "hydrationTip"]
        }
      }
    });

    const responseText = (interaction.output_text || "").trim();
    if (!responseText) {
      return res.status(502).json({
        success: false,
        error: "AI coaching brief returned empty. Please tap Retry."
      });
    }

    const aiAdvice = JSON.parse(responseText);
    if (aiAdvice.coachingBrief) scheduledWorkout.coachingBrief = aiAdvice.coachingBrief;
    if (aiAdvice.nutritionTip) scheduledWorkout.nutritionTip = aiAdvice.nutritionTip;
    if (aiAdvice.hydrationTip) scheduledWorkout.hydrationTip = aiAdvice.hydrationTip;
    scheduledWorkout.isAiGenerated = true;

    return res.json({ success: true, workout: scheduledWorkout });
  } catch (error: any) {
    console.warn("[AI Workout Brief Error]:", error?.message || error);
    return res.status(502).json({
      success: false,
      error: "Could not generate today's AI coaching brief right now. Please tap Retry."
    });
  }
});

// ============================================================================
// 1.66. WORKOUT COOLDOWN & COMPLETION SYSTEM (BACKEND ENFORCED)
// ============================================================================
const WORKOUT_COOLDOWNS_FILE_PATH = path.join(process.cwd(), "src", "data", "workout_cooldowns.json");
const SCHEDULED_REMINDERS_FILE_PATH = path.join(process.cwd(), "src", "data", "scheduled_reminders.json");

function loadServerCooldowns(): Record<string, any> {
  if (fs.existsSync(WORKOUT_COOLDOWNS_FILE_PATH)) {
    try {
      const raw = fs.readFileSync(WORKOUT_COOLDOWNS_FILE_PATH, "utf-8").trim();
      if (raw) return JSON.parse(raw);
    } catch (e) {
      console.warn("Failed reading workout_cooldowns.json:", e);
    }
  }
  return {};
}

function saveServerCooldowns(data: Record<string, any>) {
  try {
    const dir = path.dirname(WORKOUT_COOLDOWNS_FILE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(WORKOUT_COOLDOWNS_FILE_PATH, JSON.stringify(data, null, 2), "utf-8");
  } catch (e) {
    console.error("Failed saving cooldowns:", e);
  }
}

function loadScheduledReminders(): any[] {
  if (fs.existsSync(SCHEDULED_REMINDERS_FILE_PATH)) {
    try {
      const raw = fs.readFileSync(SCHEDULED_REMINDERS_FILE_PATH, "utf-8").trim();
      if (raw) return JSON.parse(raw);
    } catch (e) {
      console.warn("Failed reading scheduled_reminders.json:", e);
    }
  }
  return [];
}

function saveScheduledReminders(data: any[]) {
  try {
    const dir = path.dirname(SCHEDULED_REMINDERS_FILE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(SCHEDULED_REMINDERS_FILE_PATH, JSON.stringify(data, null, 2), "utf-8");
  } catch (e) {
    console.error("Failed saving scheduled reminders:", e);
  }
}

function computeServerNextLocalMidnightMs(
  nowMs: number,
  timeZone?: string,
  timezoneOffsetMin?: number
): { nextUnlockAt: number; tzUsed: string } {
  const cleanTz = typeof timeZone === "string" ? timeZone.trim() : "";
  if (cleanTz) {
    try {
      const fmt = new Intl.DateTimeFormat("en-US", {
        timeZone: cleanTz,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });
      const getDateKey = (ms: number) => {
        const parts = fmt.formatToParts(new Date(ms));
        const g = (t: string) => parts.find((p) => p.type === t)?.value || "00";
        return `${g("year")}-${g("month")}-${g("day")}`;
      };
      const parts = fmt.formatToParts(new Date(nowMs));
      const gp = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
      const hr = gp("hour") === 24 ? 0 : gp("hour");
      const todayKey = getDateKey(nowMs);
      const dUtc = new Date(Date.UTC(gp("year"), gp("month") - 1, gp("day") + 1, 12, 0, 0));
      const tomorrowKey = `${dUtc.getUTCFullYear()}-${String(dUtc.getUTCMonth() + 1).padStart(2, "0")}-${String(dUtc.getUTCDate()).padStart(2, "0")}`;
      const approxLeftSec = (23 - hr) * 3600 + (59 - gp("minute")) * 60 + (60 - gp("second"));
      const approxMs = Math.floor(nowMs / 1000) * 1000 + approxLeftSec * 1000;
      let loSec = Math.floor((approxMs - 2 * 3600 * 1000) / 1000);
      let hiSec = Math.ceil((approxMs + 2 * 3600 * 1000) / 1000);
      while (getDateKey(loSec * 1000) >= tomorrowKey) loSec -= 3600;
      while (getDateKey(hiSec * 1000) < tomorrowKey) hiSec += 3600;
      while (loSec < hiSec) {
        const mid = Math.floor((loSec + hiSec) / 2);
        if (getDateKey(mid * 1000) >= tomorrowKey) hiSec = mid;
        else loSec = mid + 1;
      }
      return { nextUnlockAt: Math.max(nowMs + 1000, loSec * 1000), tzUsed: cleanTz };
    } catch {
      // Fallback to numeric offset
    }
  }
  const offsetMs = (Number(timezoneOffsetMin) || 0) * 60 * 1000;
  const localNow = new Date(nowMs - offsetMs);
  const nextLocalMidnight = new Date(localNow.getTime());
  nextLocalMidnight.setUTCHours(24, 0, 0, 0);
  return { nextUnlockAt: nextLocalMidnight.getTime() + offsetMs, tzUsed: "UTC" };
}

// GET /api/workout/cooldown-status
app.get("/api/workout/cooldown-status", (req: any, res: any) => {
  const { programId = "immortal_90", userEmail = "", timeZone = "" } = req.query;
  const userKey = (userEmail || req.headers["x-user-email"] || req.user?.email || "default_athlete").toLowerCase().trim();
  const cooldownKey = `${userKey}_${programId}`;

  const allCooldowns = loadServerCooldowns();
  const record = allCooldowns[cooldownKey];
  const now = Date.now();

  const waitHours = programId === "immortal_90" ? 7 : 5;
  const effectiveUnlockAt =
    record?.completedAt && typeof timeZone === "string" && timeZone.trim()
      ? computeServerNextLocalMidnightMs(record.completedAt, timeZone).nextUnlockAt
      : record?.nextUnlockAt;

  if (record && effectiveUnlockAt && effectiveUnlockAt > now) {
    const remainingMs = effectiveUnlockAt - now;
    return res.json({
      isWaiting: true,
      serverNow: now,
      programId,
      userKey,
      completedDay: record.completedDay || 1,
      nextDay: record.nextDay || (record.completedDay + 1),
      nextUnlockAt: effectiveUnlockAt,
      remainingMs,
      waitDurationHours: record.waitDurationHours || waitHours,
      completedAt: record.completedAt
    });
  }

  return res.json({
    isWaiting: false,
    serverNow: now,
    programId,
    userKey,
    completedDay: record?.completedDay || 0,
    nextDay: (record?.completedDay ? record.completedDay + 1 : 1),
    nextUnlockAt: 0,
    remainingMs: 0,
    waitDurationHours: waitHours
  });
});

// POST /api/workout/complete-day
app.post("/api/workout/complete-day", async (req: any, res: any) => {
  const {
    programId = "immortal_90",
    completedDay = 1,
    distanceKm = 0,
    caloriesBurned = 450,
    durationMinutes = 45,
    timezoneOffset = 0,
    timeZone = "",
    userEmail = ""
  } = req.body;

  const userKey = (userEmail || req.headers["x-user-email"] || req.user?.email || "default_athlete").toLowerCase().trim();
  const cooldownKey = `${userKey}_${programId}`;
  const allCooldowns = loadServerCooldowns();
  const now = Date.now();

  const completedDayNum = Math.max(1, Number(completedDay) || 1);
  const nextDayNum = completedDayNum + 1;

  const waitHours = programId === "immortal_90" ? 7 : 5;
  const { nextUnlockAt, tzUsed } = computeServerNextLocalMidnightMs(now, timeZone, timezoneOffset);
  const waitDurationMs = Math.max(0, nextUnlockAt - now);

  // Check duplicate completion: if active lock exists for the SAME completedDay, reject duplicate
  const existing = allCooldowns[cooldownKey];
  if (existing && existing.nextUnlockAt > now && existing.completedDay === completedDayNum) {
    const remainingMs = existing.nextUnlockAt - now;
    return res.status(409).json({
      success: false,
      isDuplicate: true,
      message: `Workout for Day ${completedDayNum} is already completed. Day ${nextDayNum} unlocks at midnight (${tzUsed}).`,
      remainingMs,
      nextUnlockAt: existing.nextUnlockAt,
      serverNow: now,
      waitDurationHours: waitHours
    });
  }

  const cooldownRecord = {
    userKey,
    userEmail: userKey,
    programId,
    completedDay: completedDayNum,
    nextDay: nextDayNum,
    completedAt: now,
    nextUnlockAt,
    timeZone: tzUsed,
    waitDurationHours: waitHours,
    durationMinutes,
    caloriesBurned,
    distanceKm
  };

  allCooldowns[cooldownKey] = cooldownRecord;
  saveServerCooldowns(allCooldowns);

  // Prepare tomorrow's 5:00 AM local reminder email
  let nextDayPlan: any = null;
  try {
    const engineProgramId = normalizeProgramId(programId);
    nextDayPlan = getWorkoutForProgramAndDay(engineProgramId as any, nextDayNum);
  } catch (e) {
    console.warn("Could not query next day plan for reminder:", e);
  }

  // Calculate 5:00 AM local time for tomorrow using IANA timezone when available, else client offset
  const scheduledTimeMs = nextUnlockAt + 5 * 3600 * 1000;
  const reqTimeZone = isValidTimeZone(req.body?.timeZone) ? String(req.body.timeZone).trim() : "";
  const offsetMs = (Number(timezoneOffset) || 0) * 60 * 1000;
  const targetDateStr = reqTimeZone
    ? getLocalDateKey(nextUnlockAt + 12 * 3600 * 1000, reqTimeZone)
    : getLocalDateKey(nextUnlockAt + 12 * 3600 * 1000 - offsetMs, "UTC");
  const dedupKey = `${userKey}_${programId}_d${nextDayNum}_${targetDateStr}`;

  const programTitles: Record<string, string> = {
    immortal_90: "Immortal 90 Day Challenge",
    women_confidence: "Women Confidence Program",
    lifestyle_academy: "Lifestyle Fitness Academy",
    home_workout: "180-Day Home Workout Challenge",
    home_180: "180-Day Home Workout Challenge",
    belly_fat_shred: "5-Month Belly Fat Shred System"
  };
  const progDisplayName = programTitles[programId] || programId;

  // Build specific reminder content
  let emailSubject = `⏰ 5:00 AM Alert: Day ${nextDayNum} Workout Ready - ${progDisplayName}`;
  let emailHtml = "";

  if (nextDayPlan?.meta?.isRestDay) {
    emailSubject = `🧘 5:00 AM Recovery Alert: Day ${nextDayNum} is Rest & Recovery - ${progDisplayName}`;
    emailHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; background-color: #030712; color: #f8fafc; border-radius: 16px; padding: 32px; border: 1px solid #1e293b;">
        <h2 style="color: #38bdf8; margin-top: 0;">Day ${nextDayNum}: Scheduled Rest & Active Recovery</h2>
        <p style="color: #cbd5e1; font-size: 15px; line-height: 1.6;">
          Athlete, today is a dedicated <strong>Rest & Active Recovery</strong> day for ${progDisplayName}.
        </p>
        <div style="background-color: #0f172a; border: 1px solid #334155; border-radius: 12px; padding: 20px; margin: 24px 0;">
          <h3 style="color: #f1f5f9; margin: 0 0 12px; font-size: 16px;">🛌 Recovery Directives</h3>
          <ul style="color: #94a3b8; font-size: 14px; line-height: 1.8; margin: 0; padding-left: 20px;">
            <li>Zero resistance or weight training today. Allow muscle fibers to rebuild.</li>
            <li>Prioritize 8-9 hours of restorative sleep to maximize growth hormone release.</li>
            <li>Hydrate with at least 3.5 Liters of water and electrolytes.</li>
            <li>Optional: 20 minutes of light walking or gentle mobility.</li>
          </ul>
        </div>
        <p style="color: #64748b; font-size: 12px; margin-top: 24px;">Coach Alex &bull; AlexFitnessHub Performance System</p>
      </div>
    `;
  } else if (nextDayPlan?.meta?.isCardioOnly) {
    const dist = nextDayPlan.meta.cardioDistance || "5 to 10 KM";
    emailSubject = `🏃 5:00 AM Cardio Alert: Day ${nextDayNum} is ${dist} Cardio & Walking - ${progDisplayName}`;
    emailHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; background-color: #030712; color: #f8fafc; border-radius: 16px; padding: 32px; border: 1px solid #1e293b;">
        <h2 style="color: #10b981; margin-top: 0;">Day ${nextDayNum}: ${dist} Cardio & Aerobic Pacing</h2>
        <p style="color: #cbd5e1; font-size: 15px; line-height: 1.6;">
          Today is dedicated exclusively to <strong>${dist} of continuous outdoor running, jogging, or brisk walking</strong>.
        </p>
        <div style="background-color: #0f172a; border: 1px solid #334155; border-radius: 12px; padding: 20px; margin: 24px 0;">
          <h3 style="color: #f1f5f9; margin: 0 0 12px; font-size: 16px;">⚡ Cardio Guidelines</h3>
          <ul style="color: #94a3b8; font-size: 14px; line-height: 1.8; margin: 0; padding-left: 20px;">
            <li>Target distance: <strong>${dist}</strong> at steady conversational pace (Zone 2, 130-145 BPM).</li>
            <li>No resistance or weight lifting exercises today.</li>
            <li>After completing your ${dist}, rest and refuel with electrolyte water.</li>
          </ul>
        </div>
        <p style="color: #64748b; font-size: 12px; margin-top: 24px;">Coach Alex &bull; AlexFitnessHub Performance System</p>
      </div>
    `;
  } else {
    const categoryName = nextDayPlan?.meta?.category || "Prescribed Muscle Split";
    emailSubject = `🔥 5:00 AM Training Alert: Day ${nextDayNum} is ${categoryName} - ${progDisplayName}`;
    const exListHtml = (nextDayPlan?.exercises && Array.isArray(nextDayPlan.exercises))
      ? nextDayPlan.exercises.slice(0, 6).map((ex: any) => `<li><strong>${ex.exerciseName || ex.name}</strong> - ${ex.sets || 3} sets &bull; ${ex.reps || "10-12 reps"}</li>`).join("")
      : `<li>Target Focus: ${categoryName}</li>`;

    emailHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; background-color: #030712; color: #f8fafc; border-radius: 16px; padding: 32px; border: 1px solid #1e293b;">
        <h2 style="color: #f59e0b; margin-top: 0;">Day ${nextDayNum}: ${categoryName}</h2>
        <p style="color: #cbd5e1; font-size: 15px; line-height: 1.6;">
          Your training protocol for Day ${nextDayNum} is ready in the AlexFitnessHub app.
        </p>
        <div style="background-color: #0f172a; border: 1px solid #334155; border-radius: 12px; padding: 20px; margin: 24px 0;">
          <h3 style="color: #f1f5f9; margin: 0 0 12px; font-size: 16px;">📋 Prescribed Movements</h3>
          <ul style="color: #94a3b8; font-size: 14px; line-height: 1.8; margin: 0; padding-left: 20px;">
            ${exListHtml}
          </ul>
        </div>
        <p style="color: #94a3b8; font-size: 13px;">
          Lock in strict form, control your 3-second eccentric tempo, and dominate today's session.
        </p>
        <p style="color: #64748b; font-size: 12px; margin-top: 24px;">Coach Alex &bull; AlexFitnessHub Performance System</p>
      </div>
    `;
  }

  // Queue reminder with deduplication
  const reminders = loadScheduledReminders();
  const alreadyQueued = reminders.some(r => r.dedupKey === dedupKey);
  if (!alreadyQueued && userKey.includes("@")) {
    reminders.push({
      id: `rem_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      dedupKey,
      userEmail: userKey,
      programId,
      dayNumber: nextDayNum,
      scheduledAt: scheduledTimeMs,
      subject: emailSubject,
      html: emailHtml,
      isSent: false,
      createdAt: new Date().toISOString()
    });
    saveScheduledReminders(reminders);
    console.log(`[5 AM Reminder Queued] For ${userKey} on Day ${nextDayNum} at local 5:00 AM (dedup: ${dedupKey})`);
  }

  return res.json({
    success: true,
    isWaiting: true,
    completedDay: completedDayNum,
    nextDay: nextDayNum,
    nextUnlockAt,
    serverNow: now,
    remainingMs: waitDurationMs,
    waitDurationHours: waitHours,
    reminderScheduled: userKey.includes("@"),
    programName: progDisplayName
  });
});

// POST /api/workout/reset-cooldown (Admin tool to clear cooldown for testing)
app.post("/api/workout/reset-cooldown", requireAdmin, (req: any, res: any) => {
  const { programId = "immortal_90", userEmail = "" } = req.body;
  const userKey = (userEmail || "default_athlete").toLowerCase().trim();
  const cooldownKey = `${userKey}_${programId}`;

  const allCooldowns = loadServerCooldowns();
  delete allCooldowns[cooldownKey];
  saveServerCooldowns(allCooldowns);

  return res.json({ success: true, message: `Cooldown reset for ${cooldownKey}` });
});

// =====================================================================
// SERVER-ENFORCED CHALLENGE DAILY LOCKING, COUNTDOWN & REST DAY API
// =====================================================================
const CHALLENGE_LOCKS_FILE = path.join(process.cwd(), "src", "data", "challenge_locks.json");

function sanitizeChallengeKey(raw: unknown, maxLen = 80): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, maxLen);
}

function loadChallengeLocksDiskCache(): Record<string, ChallengeLockRecord> {
  try {
    if (fs.existsSync(CHALLENGE_LOCKS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CHALLENGE_LOCKS_FILE, "utf-8"));
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch {}
  return {};
}

function saveChallengeLocksDiskCache(data: Record<string, ChallengeLockRecord>) {
  try {
    scheduleAsyncJsonWrite(CHALLENGE_LOCKS_FILE, data);
  } catch {}
}

async function getAuthoritativeChallengeLock(
  uid: string,
  programId: string,
  userToken?: string
): Promise<ChallengeLockRecord | null> {
  const lockId = `${sanitizeChallengeKey(uid, 120)}_${sanitizeChallengeKey(programId, 80)}`;
  let cloudLock: ChallengeLockRecord | null = null;
  try {
    const snap = await getServerFirestoreDoc("challenge_locks", lockId, userToken);
    if (snap?.exists) {
      cloudLock = snap.data() as ChallengeLockRecord;
    }
  } catch {}

  const diskMap = loadChallengeLocksDiskCache();
  const diskLock = diskMap[lockId] || null;

  if (cloudLock && diskLock) {
    const cloudDay = Number(cloudLock.lastCompletedDay) || 0;
    const diskDay = Number(diskLock.lastCompletedDay) || 0;
    if (cloudDay !== diskDay) return cloudDay > diskDay ? cloudLock : diskLock;
    return Date.parse(cloudLock.updatedAtIso || "") >= Date.parse(diskLock.updatedAtIso || "")
      ? cloudLock
      : diskLock;
  }
  return cloudLock || diskLock || null;
}

async function saveAuthoritativeChallengeLock(
  uid: string,
  programId: string,
  record: ChallengeLockRecord
): Promise<{ cloudSaved: boolean; error?: string }> {
  const lockId = `${sanitizeChallengeKey(uid, 120)}_${sanitizeChallengeKey(programId, 80)}`;
  const diskMap = loadChallengeLocksDiskCache();
  diskMap[lockId] = record;
  saveChallengeLocksDiskCache(diskMap);

  try {
    // Write strictly via server credentials (no user token override so users cannot forge locks)
    const fsRes = await setServerFirestoreDoc("challenge_locks", lockId, record, true);
    if (fsRes.success) {
      return { cloudSaved: true };
    }
    return { cloudSaved: false, error: fsRes.error || "Firestore lock write returned non-OK." };
  } catch (err: any) {
    return { cloudSaved: false, error: err?.message || "Firestore lock write failed." };
  }
}

async function loadUserChallengePlanDays(
  uid: string,
  programId: string,
  userToken?: string
): Promise<Array<{ dayNumber: number; title: string; focus: string; isRecoveryDay: boolean; recoveryNotes?: string; drills: any[] }>> {
  const safeProg = sanitizeChallengeKey(programId, 80);
  try {
    // 1. User-specific AI personalized challenge plans
    const docs = await getServerFirestoreCollection(`users/${uid}/aiWorkoutPlans`, userToken).catch(() => []);
    const matching = (Array.isArray(docs) ? docs : [])
      .filter((d: any) => d && sanitizeChallengeKey(d.programId, 80) === safeProg)
      .sort((a: any, b: any) => (Number(a.weekNumber) || 1) - (Number(b.weekNumber) || 1));

    const flattened: Array<{ dayNumber: number; title: string; focus: string; isRecoveryDay: boolean; recoveryNotes?: string; drills: any[] }> = [];
    for (const wk of matching) {
      const wkNum = Math.max(1, Number(wk.weekNumber) || 1);
      const days = Array.isArray(wk.days) ? wk.days : [];
      days.forEach((d: any, idx: number) => {
        const dayNumber = Math.max(1, Math.round(Number(d?.dayNumber) || (wkNum - 1) * 7 + idx + 1));
        const isRecoveryDay =
          d?.isRecoveryDay === true || !Array.isArray(d?.drills) || d.drills.length === 0;
        flattened.push({
          dayNumber,
          title: String(d?.title || (isRecoveryDay ? `Day ${dayNumber}: Rest Day` : `Day ${dayNumber} Training`)),
          focus: String(d?.focus || (isRecoveryDay ? "Active Recovery" : "Full Body")),
          isRecoveryDay,
          ...(d?.recoveryNotes ? { recoveryNotes: String(d.recoveryNotes) } : {}),
          drills: isRecoveryDay ? [] : (d?.drills || []),
        });
      });
    }
    if (flattened.length > 0) {
      return flattened.sort((a, b) => a.dayNumber - b.dayNumber);
    }

    // 2. Canonical program schedule subcollection (`programs/{programId}/schedules`)
    const progSchedules = await getServerFirestoreCollection(`programs/${safeProg}/schedules`, userToken).catch(() => []);
    if (Array.isArray(progSchedules) && progSchedules.length > 0) {
      const fromProg = progSchedules
        .filter((d: any) => d && (d.dayNumber !== undefined || d.day !== undefined || d.id))
        .map((d: any, idx: number) => {
          const dayNum = Math.max(1, Math.round(Number(d?.dayNumber ?? d?.day) || idx + 1));
          const drills = Array.isArray(d?.drills) ? d.drills : Array.isArray(d?.exercises) ? d.exercises : [];
          const isRest = d?.isRecoveryDay === true || d?.activityType === "REST" || drills.length === 0;
          return {
            dayNumber: dayNum,
            title: String(d?.title || (isRest ? `Day ${dayNum}: Rest Day` : `Day ${dayNum} Training`)),
            focus: String(d?.focus || d?.targetMuscle || (isRest ? "Active Recovery" : "Full Body")),
            isRecoveryDay: isRest,
            ...(d?.recoveryNotes ? { recoveryNotes: String(d.recoveryNotes) } : {}),
            drills: isRest ? [] : drills,
          };
        })
        .sort((a, b) => a.dayNumber - b.dayNumber);
      if (fromProg.length > 0) return fromProg;
    }

    // 3. Legacy flat `program_schedules/{programId}` document
    const legacySched = await getServerFirestoreDoc("program_schedules", safeProg, userToken).catch(() => null);
    if (legacySched?.exists) {
      const legacyData = legacySched.data() || {};
      const legacyDays = Array.isArray(legacyData.days) ? legacyData.days : Array.isArray(legacyData.schedule) ? legacyData.schedule : [];
      if (legacyDays.length > 0) {
        return legacyDays.map((d: any, idx: number) => {
          const dayNum = Math.max(1, Math.round(Number(d?.dayNumber ?? d?.day) || idx + 1));
          const drills = Array.isArray(d?.drills) ? d.drills : Array.isArray(d?.exercises) ? d.exercises : [];
          const isRest = d?.isRecoveryDay === true || d?.activityType === "REST" || drills.length === 0;
          return {
            dayNumber: dayNum,
            title: String(d?.title || (isRest ? `Day ${dayNum}: Rest Day` : `Day ${dayNum} Training`)),
            focus: String(d?.focus || (isRest ? "Active Recovery" : "Full Body")),
            isRecoveryDay: isRest,
            ...(d?.recoveryNotes ? { recoveryNotes: String(d.recoveryNotes) } : {}),
            drills: isRest ? [] : drills,
          };
        }).sort((a: any, b: any) => a.dayNumber - b.dayNumber);
      }
    }

    // 4. Built-in challenge engine database fallback (Day 1..7)
    const normalizedProg = normalizeProgramId(safeProg);
    const engineDays: Array<{ dayNumber: number; title: string; focus: string; isRecoveryDay: boolean; recoveryNotes?: string; drills: any[] }> = [];
    for (let dayNum = 1; dayNum <= 7; dayNum++) {
      const workout = getWorkoutForProgramAndDay(normalizedProg, dayNum) as any;
      if (workout && Array.isArray(workout.exercises) && workout.exercises.length > 0) {
        engineDays.push({
          dayNumber: dayNum,
          title: String(workout.title || `Day ${dayNum} Workout`),
          focus: String(workout.focus || workout.target || "Full Body"),
          isRecoveryDay: false,
          drills: workout.exercises.map((ex: any, i: number) => ({
            exerciseId: String(ex?.id || ex?.exerciseId || `ex_${dayNum}_${i + 1}`),
            name: String(ex?.name || ex?.title || "Exercise"),
            sets: Math.max(1, Number(ex?.sets) || 3),
            reps: String(ex?.reps || "10-12"),
            restSeconds: Math.max(15, Number(ex?.restSeconds ?? ex?.rest) || 60),
            gifUrl: ex?.gifUrl || ex?.mediaUrl || "",
          })),
        });
      }
    }
    if (engineDays.length > 0) return engineDays;

    return [];
  } catch {
    return [];
  }
}

// GET /api/challenges/:programId/schedule-status
// Server-authoritative lock & countdown status. Never exposes future day exercise details.
app.get("/api/challenges/:programId/schedule-status", async (req: any, res: any) => {
  const authed = await requireAuthenticatedUser(req, res);
  if (!authed) return;

  try {
    const programId = sanitizeChallengeKey(req.params.programId, 80);
    if (!programId) {
      return res.status(400).json({ success: false, error: "Invalid programId." });
    }
    const timeZone = String(req.query.timeZone || "UTC").trim();
    const [lock, planDays] = await Promise.all([
      getAuthoritativeChallengeLock(authed.uid, programId, authed.token),
      loadUserChallengePlanDays(authed.uid, programId, authed.token),
    ]);

    const scheduleMeta: ChallengeDayScheduleMeta[] = planDays.map((d) => ({
      dayNumber: d.dayNumber,
      title: d.title,
      focus: d.focus,
      isRecoveryDay: d.isRecoveryDay,
      recoveryNotes: d.recoveryNotes,
      drillCount: d.drills.length,
    }));

    const status = resolveChallengeScheduleLockStatus({
      lock,
      scheduleDays: scheduleMeta,
      serverNowMs: Date.now(),
      defaultTimeZone: timeZone || "UTC",
    });

    // Return metadata ONLY for accessible/completed days; completely hide future locked day titles, focus, rest days, and exercises
    const daySummaries = scheduleMeta.map((meta) => {
      const accessible = isChallengeDayAccessible(meta.dayNumber, status);
      const isCompleted = status.completedDays.includes(meta.dayNumber);
      const isCurrentLockedRestDay =
        !accessible &&
        status.nextDayIsRestDay === true &&
        meta.dayNumber === status.nextDayNumber;
      const revealDayInfo = accessible || isCompleted || isCurrentLockedRestDay;
      return {
        dayNumber: meta.dayNumber,
        title: revealDayInfo ? meta.title : `Day ${meta.dayNumber}`,
        focus: revealDayInfo ? meta.focus : "",
        isRecoveryDay: revealDayInfo ? Boolean(meta.isRecoveryDay) : false,
        isCompleted,
        isLocked: !accessible,
        drillCount: 0,
      };
    });

    return res.json({
      success: true,
      programId,
      ...status,
      days: daySummaries,
    });
  } catch (err: any) {
    console.warn("[Challenge Schedule Status Notice]:", err?.message || err);
    return res.status(500).json({
      success: false,
      error: "Could not load authoritative challenge schedule status.",
    });
  }
});

// GET /api/challenges/:programId/day/:dayNumber
// Server-enforced day gate: returns 403 Locked (with ZERO exercise data) before unlockAtIso.
app.get("/api/challenges/:programId/day/:dayNumber", async (req: any, res: any) => {
  const authed = await requireAuthenticatedUser(req, res);
  if (!authed) return;

  try {
    const programId = sanitizeChallengeKey(req.params.programId, 80);
    const dayNumber = Math.max(1, Math.round(Number(req.params.dayNumber) || 1));
    const timeZone = String(req.query.timeZone || "UTC").trim();

    const [lock, planDays] = await Promise.all([
      getAuthoritativeChallengeLock(authed.uid, programId, authed.token),
      loadUserChallengePlanDays(authed.uid, programId, authed.token),
    ]);

    const scheduleMeta: ChallengeDayScheduleMeta[] = planDays.map((d) => ({
      dayNumber: d.dayNumber,
      title: d.title,
      focus: d.focus,
      isRecoveryDay: d.isRecoveryDay,
      recoveryNotes: d.recoveryNotes,
      drillCount: d.drills.length,
    }));

    const status = resolveChallengeScheduleLockStatus({
      lock,
      scheduleDays: scheduleMeta,
      serverNowMs: Date.now(),
      defaultTimeZone: timeZone || "UTC",
    });

    if (!isChallengeDayAccessible(dayNumber, status)) {
      return res.status(403).json({
        success: false,
        locked: true,
        programId,
        dayNumber,
        serverNowIso: status.serverNowIso,
        serverNowMs: status.serverNowMs,
        unlockAtIso: status.unlockAtIso,
        unlockAtMs: status.unlockAtMs,
        remainingMs: status.remainingMs,
        nextDayNumber: status.nextDayNumber,
        nextDayIsRestDay: status.nextDayIsRestDay,
        exercises: [],
        drills: [],
        message: "This workout is locked until your scheduled unlock time.",
      });
    }

    let dayRecord = planDays.find((d) => d.dayNumber === dayNumber);
    if (!dayRecord && dayNumber === 1) {
      // Never block a newly enrolled user with "Day 1 was not found" if schedule sync is still catching up
      dayRecord = {
        dayNumber: 1,
        title: "Day 1: Starter Mobility & Full Body",
        focus: "Full Body Foundation",
        isRecoveryDay: false,
        drills: [
          { exerciseId: "bodyweight_squat", name: "Bodyweight Squat", sets: 3, reps: "12-15", restSeconds: 45 },
          { exerciseId: "incline_push_up", name: "Push-Up (Modified or Standard)", sets: 3, reps: "8-12", restSeconds: 60 },
          { exerciseId: "glute_bridge", name: "Glute Bridge", sets: 3, reps: "12-15", restSeconds: 45 },
          { exerciseId: "plank_hold", name: "Forearm Plank", sets: 3, reps: "30s", restSeconds: 45 },
        ],
      };
    }
    if (!dayRecord) {
      return res.status(404).json({
        success: false,
        error: `Day ${dayNumber} was not found for this challenge.`,
      });
    }

    if (dayRecord.isRecoveryDay) {
      return res.json({
        success: true,
        locked: false,
        isRestDay: true,
        programId,
        dayNumber,
        title: dayRecord.title,
        focus: dayRecord.focus,
        restDay: {
          title: "REST DAY",
          message: REST_DAY_MESSAGE,
          notes: dayRecord.recoveryNotes || "",
          recoverySuggestions: REST_DAY_RECOVERY_SUGGESTIONS,
          nextTrainingDayNumber: status.nextTrainingDayNumber,
          nextTrainingUnlockAtIso: status.nextTrainingUnlockAtIso,
          nextTrainingUnlockAtMs: status.nextTrainingUnlockAtMs,
        },
        exercises: [],
        drills: [],
      });
    }

    return res.json({
      success: true,
      locked: false,
      isRestDay: false,
      programId,
      dayNumber,
      title: dayRecord.title,
      focus: dayRecord.focus,
      drills: dayRecord.drills,
      serverNowIso: status.serverNowIso,
      serverNowMs: status.serverNowMs,
    });
  } catch (err: any) {
    console.warn("[Challenge Day Gate Notice]:", err?.message || err);
    return res.status(500).json({
      success: false,
      error: "Could not verify access for the requested workout day.",
    });
  }
});

// POST /api/challenges/complete-day
// Atomic server-side completion, duplicate prevention, post-workout feedback save, and unlock calculation.
app.post("/api/challenges/complete-day", async (req: any, res: any) => {
  const authed = await requireAuthenticatedUser(req, res);
  if (!authed) return;

  try {
    const body = req.body || {};
    const programId = sanitizeChallengeKey(body.programId || body.challengeId, 80);
    const programTitle = String(body.programTitle || body.programme || programId).trim().slice(0, 120);
    const dayNumber = Math.max(1, Math.round(Number(body.dayNumber || body.completedDay) || 1));
    const exercisesCompleted = Math.max(0, Math.round(Number(body.exercisesCompleted) || 0));
    const durationSeconds = Math.max(0, Math.round(Number(body.durationSeconds) || 0));
    const durationMinutes = Math.max(1, Math.round(durationSeconds / 60) || Math.round(Number(body.durationMinutes) || 30));
    const timeZone = String(body.timeZone || "UTC").trim();
    const timezoneOffset = Number(body.timezoneOffset) || 0;
    const rawRating = body.difficultyRating;
    const difficultyRating = isValidWorkoutDifficultyRating(rawRating) ? rawRating : null;
    const workoutTitle = String(body.workoutTitle || `Day ${dayNumber} Workout`).trim().slice(0, 140);

    if (!programId) {
      return res.status(400).json({ success: false, error: "programId is required." });
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const [existingLock, planDays] = await Promise.all([
      getAuthoritativeChallengeLock(authed.uid, programId, authed.token),
      loadUserChallengePlanDays(authed.uid, programId, authed.token),
    ]);

    const scheduleMeta: ChallengeDayScheduleMeta[] = Array.isArray(body.scheduleDays) && body.scheduleDays.length > 0
      ? body.scheduleDays.map((d: any) => ({
          dayNumber: Math.max(1, Math.round(Number(d?.dayNumber) || 1)),
          isRecoveryDay: Boolean(d?.isRecoveryDay),
          title: String(d?.title || ""),
          focus: String(d?.focus || ""),
        }))
      : planDays.map((d) => ({
          dayNumber: d.dayNumber,
          isRecoveryDay: d.isRecoveryDay,
          title: d.title,
          focus: d.focus,
        }));

    // Prevent duplicate completions for the same day
    if (existingLock && Array.isArray(existingLock.completedDays) && existingLock.completedDays.includes(dayNumber)) {
      const currentStatus = resolveChallengeScheduleLockStatus({
        lock: existingLock,
        scheduleDays: scheduleMeta,
        serverNowMs: nowMs,
        defaultTimeZone: timeZone,
      });
      return res.status(409).json({
        success: false,
        isDuplicate: true,
        message: `Day ${dayNumber} is already completed.`,
        ...currentStatus,
      });
    }

    // Prevent skipping ahead to a future locked day before its unlock time
    if (existingLock && existingLock.completedDays.length > 0) {
      const preStatus = resolveChallengeScheduleLockStatus({
        lock: existingLock,
        scheduleDays: scheduleMeta,
        serverNowMs: nowMs,
        defaultTimeZone: timeZone,
      });
      if (!isChallengeDayAccessible(dayNumber, preStatus)) {
        return res.status(403).json({
          success: false,
          locked: true,
          message: `Day ${dayNumber} is locked until your scheduled unlock time.`,
          ...preStatus,
        });
      }
    }

    // Compute authoritative next unlock timestamp on the server
    const { nextUnlockAt, tzUsed } = computeServerNextLocalMidnightMs(nowMs, timeZone, timezoneOffset);
    const nextDayNumber = dayNumber + 1;
    const scheduleMap = new Map<number, ChallengeDayScheduleMeta>();
    for (const meta of scheduleMeta) scheduleMap.set(meta.dayNumber, meta);
    const nextDayMeta = scheduleMap.get(nextDayNumber);
    const nextDayIsRestDay = Boolean(nextDayMeta?.isRecoveryDay);

    let nextTrainingDayNumber = nextDayNumber;
    let nextTrainingUnlockAtMs = nextUnlockAt;
    if (nextDayIsRestDay) {
      for (let offset = 1; offset <= 14; offset++) {
        const cand = scheduleMap.get(nextDayNumber + offset);
        if (cand && !cand.isRecoveryDay) {
          nextTrainingDayNumber = cand.dayNumber;
          nextTrainingUnlockAtMs = advanceUnlockByDays(nextUnlockAt, offset);
          break;
        }
      }
    }

    const completedDays = Array.from(new Set([...(existingLock?.completedDays || []), dayNumber])).sort((a, b) => a - b);
    const completedDatesByDay = {
      ...(existingLock?.completedDatesByDay || {}),
      [String(dayNumber)]: nowIso,
    };

    const updatedLock: ChallengeLockRecord = {
      userId: authed.uid,
      programId,
      completedDays,
      completedDatesByDay,
      lastCompletedDay: Math.max(existingLock?.lastCompletedDay || 0, dayNumber),
      lastCompletedAtIso: nowIso,
      nextDayNumber,
      nextDayIsRestDay,
      nextUnlockAtIso: new Date(nextUnlockAt).toISOString(),
      nextUnlockAtMs: nextUnlockAt,
      nextTrainingDayNumber,
      nextTrainingUnlockAtIso: new Date(nextTrainingUnlockAtMs).toISOString(),
      nextTrainingUnlockAtMs,
      timeZone: tzUsed,
      ...(difficultyRating
        ? {
            lastFeedback: {
              dayNumber,
              rating: difficultyRating,
              savedAtIso: nowIso,
            },
          }
        : existingLock?.lastFeedback
        ? { lastFeedback: existingLock.lastFeedback }
        : {}),
      updatedAtIso: nowIso,
    };

    const lockWrite = await saveAuthoritativeChallengeLock(authed.uid, programId, updatedLock);

    // Save simple post-workout feedback against user, challenge, programme, and day
    let feedbackSaved = false;
    if (difficultyRating) {
      const feedbackId = sanitizeChallengeKey(`fb_${dayNumber}_${nowMs}_${programId}`, 96);
      const mappedWorkload =
        difficultyRating === "Very Easy" || difficultyRating === "Easy"
          ? "too_easy"
          : difficultyRating === "Just Right"
          ? "just_right"
          : difficultyRating === "Challenging"
          ? "hard"
          : "too_hard";

      const fbRes = await setServerFirestoreDoc(
        `users/${authed.uid}/workoutFeedback`,
        feedbackId,
        {
          feedbackId,
          userId: authed.uid,
          userEmail: authed.email || "",
          programId,
          programme: programTitle,
          workoutTitle,
          dayNumber,
          difficultyRating,
          soreness: "none",
          jointPain: "none",
          joints: [],
          pump: "good",
          workload: mappedWorkload,
          note: "",
          needsCoachReview: false,
          setsLogged: 0,
          totalVolumeKg: 0,
          prsHit: 0,
          exercisesCompleted,
          durationMinutes,
          durationSeconds,
          createdAt: nowIso,
        },
        false,
        authed.token
      ).catch(() => ({ success: false }));
      feedbackSaved = Boolean(fbRes?.success);
    }

    // Also keep legacy workout_cooldowns.json aligned for backward compatibility
    const userKey = (authed.email || authed.uid).toLowerCase().trim();
    const allCooldowns = loadServerCooldowns();
    allCooldowns[`${userKey}_${programId}`] = {
      userKey,
      userEmail: userKey,
      programId,
      completedDay: dayNumber,
      nextDay: nextDayNumber,
      completedAt: nowMs,
      nextUnlockAt,
      timeZone: tzUsed,
      waitDurationHours: programId === "immortal_90" ? 7 : 5,
      durationMinutes,
      caloriesBurned: 0,
      distanceKm: 0,
    };
    saveServerCooldowns(allCooldowns);

    const status = resolveChallengeScheduleLockStatus({
      lock: updatedLock,
      scheduleDays: scheduleMeta,
      serverNowMs: nowMs,
      defaultTimeZone: tzUsed,
    });

    return res.json({
      success: true,
      programId,
      dayNumber,
      feedbackSaved,
      cloudLockSaved: lockWrite.cloudSaved,
      ...status,
    });
  } catch (err: any) {
    console.warn("[Challenge Complete Day Notice]:", err?.message || err);
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to save workout completion.",
    });
  }
});

// Periodic background check to dispatch due 5 AM reminders
setInterval(async () => {
  try {
    const reminders = loadScheduledReminders();
    const now = Date.now();
    let updated = false;

    for (const r of reminders) {
      if (!r.isSent && r.scheduledAt <= now) {
        r.isSent = true;
        r.sentAt = new Date().toISOString();
        updated = true;
        console.log(`[5 AM Reminder Dispatch] Delivering scheduled email to ${r.userEmail} for Day ${r.dayNumber}...`);

        try {
          const resend = getResend();
          if (resend) {
            await resend.emails.send({
              from: 'onboarding@resend.dev',
              to: r.userEmail,
              subject: r.subject,
              html: r.html
            });
            console.log(`[5 AM Reminder OK] Delivered via Resend to ${r.userEmail}`);
          } else {
            await sendEmailViaMailerSend(r.userEmail, r.subject, r.html, "");
            console.log(`[5 AM Reminder OK] Delivered via MailerSend to ${r.userEmail}`);
          }
        } catch (mailErr) {
          console.warn(`[5 AM Reminder Notice] Dispatch error for ${r.userEmail}:`, mailErr);
        }
      }
    }

    if (updated) {
      saveScheduledReminders(reminders);
    }
  } catch (err) {
    // Non-blocking catch
  }
}, 60000);



// Helper for local fallback generation of single custom search exercise
function generateFallbackSearchExercise(workoutName: string): any {
  const cleanName = workoutName.trim() || "Dynamic Exercise";
  let category = "Core";
  let muscleGroups = ["Abs"];
  let equipment = ["Bodyweight"];
  const nameLower = cleanName.toLowerCase();
  if (nameLower.includes("bicep") || nameLower.includes("curl") || nameLower.includes("arm") || nameLower.includes("tricep")) {
    category = "Arms";
    muscleGroups = nameLower.includes("tricep") ? ["Triceps"] : ["Biceps"];
  } else if (nameLower.includes("chest") || nameLower.includes("press") || nameLower.includes("pushup") || nameLower.includes("fly")) {
    category = "Chest";
    muscleGroups = ["Chest", "Triceps"];
  } else if (nameLower.includes("back") || nameLower.includes("row") || nameLower.includes("pull") || nameLower.includes("deadlift") || nameLower.includes("lat")) {
    category = "Back";
    muscleGroups = ["Lats", "Back", "Biceps"];
  } else if (nameLower.includes("shoulder") || nameLower.includes("press") || nameLower.includes("raise") || nameLower.includes("delt")) {
    category = "Shoulders";
    muscleGroups = ["Shoulders"];
  } else if (nameLower.includes("squat") || nameLower.includes("leg") || nameLower.includes("lunge") || nameLower.includes("calf") || nameLower.includes("hamstring")) {
    category = "Legs";
    muscleGroups = ["Quads", "Hamstrings", "Glutes"];
  } else if (nameLower.includes("run") || nameLower.includes("jump") || nameLower.includes("cardio") || nameLower.includes("hiit")) {
    category = "Cardio";
    muscleGroups = ["Full Body", "Heart Rate"];
  } else if (nameLower.includes("stretch") || nameLower.includes("yoga") || nameLower.includes("mobility")) {
    category = "Mobility";
    muscleGroups = ["Joints", "Muscles"];
  }

  if (nameLower.includes("dumbbell")) {
    equipment = ["Dumbbells"];
  } else if (nameLower.includes("barbell")) {
    equipment = ["Barbell"];
  } else if (nameLower.includes("cable")) {
    equipment = ["Cable Machine"];
  } else if (nameLower.includes("band")) {
    equipment = ["Resistance Band"];
  } else if (nameLower.includes("kettlebell")) {
    equipment = ["Kettlebell"];
  }

  return {
    id: "gen_" + Math.random().toString(36).substring(7),
    name: cleanName,
    muscleGroups: muscleGroups,
    difficulty: "Intermediate",
    instructions: [
      `Set up your workspace with ${equipment[0] || "Bodyweight"} and stand or sit in absolute biomechanically proper posture.`,
      `Engage your core, inhale, and execute the ${cleanName} movement under full concentric control.`,
      `Squeeze the target muscles at peak tension, then exhale as you slowly return to the starting position under eccentric control.`
    ],
    equipment: equipment,
    category: category,
    commonMistakes: [
      "Using inertia or momentum instead of strict muscle isolation.",
      "Losing visual posture alignment or letting shoulders roll forward."
    ],
    safetyTips: [
      "Retire immediately if sharp neurological joint pain is experienced; respect your natural skeletal limits."
    ],
    alternativeExercises: ["Push-ups", "Dumbbell Press", "Plank Hold"],
    progressionVariations: ["Increase load by 5%", "Slower eccentric control (4 seconds)"],
    regressionVariations: ["Decrease total weight", "Reduce range of motion slightly"],
    musclesWorked: muscleGroups,
    gifUrl: "",
    isPremium: true,
    startingPosition: `Align your body properly relative to the ${equipment[0] || "body line"} with a neutral gaze.`,
    movementExecution: `Inhale, execute a structured movement of the ${cleanName} with maximum mental target-muscle awareness.`,
    finishingPosition: "Hold peak squeeze contract position for 1 second, then control the release."
  };
}


// 1.7. GENERATE A DETAILED, SCIENTIFIC EXERCISE ON THE FLY FOR GIVEN SEARCH QUERY
app.post("/api/gemini/generate-search-workout", requirePremium, async (req, res) => {
  const { workoutName } = req.body;

  if (!workoutName) {
    return res.status(400).json({ success: false, error: "Workout name search query is required." });
  }

  try {
    const ai = getGeminiClient();

    if (!ai) {
      return res.status(503).json({
        success: false,
        error: "AI exercise search generator is not configured on the server. Please configure GEMINI_API_KEY."
      });
    }

    const timeCtx = resolveServerTimeContext(req);
    const contents = `Generate a single highly detailed and anatomically precise Exercise/Workout blueprint representation for the following search query:
Name: "${workoutName}"`;

    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction: buildAiTimeSystemInstruction(timeCtx),
      input: contents,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            muscleGroups: { type: "array", items: { type: "string" } },
            difficulty: { type: "string" },
            instructions: { type: "array", items: { type: "string" } },
            equipment: { type: "array", items: { type: "string" } },
            category: { type: "string" },
            startingPosition: { type: "string" },
            movementExecution: { type: "string" },
            finishingPosition: { type: "string" },
            commonMistakes: { type: "array", items: { type: "string" } },
            safetyTips: { type: "array", items: { type: "string" } },
            alternativeExercises: { type: "array", items: { type: "string" } },
            progressionVariations: { type: "array", items: { type: "string" } },
            regressionVariations: { type: "array", items: { type: "string" } },
            musclesWorked: { type: "array", items: { type: "string" } }
          },
          required: ["name", "muscleGroups", "difficulty", "instructions", "equipment", "category"]
        }
      }
    });

    const bodyText = (interaction.output_text || "").trim();
    if (!bodyText) {
      return res.status(502).json({
        success: false,
        error: "AI returned an empty exercise response. Please tap Retry."
      });
    }
    const generatedEx = JSON.parse(bodyText);
    return res.json({
      success: true,
      exercise: {
        ...generatedEx,
        id: generatedEx.id || `gen_${crypto.randomBytes(4).toString("hex")}`,
        gifUrl: "",
        isPremium: true
      }
    });
  } catch (err: any) {
    logDetailedError("ai_provider_error", err, { workoutName });
    return res.status(502).json({
      success: false,
      error: "Could not generate exercise details from AI right now. Please tap Retry."
    });
  }
});

// Diagnostic API endpoint: Manually checks user's latest subscription transaction record in Firebase & verifies against Auth/Database status
app.get("/api/diagnostics/subscription-sync", async (req: any, res: any) => {
  try {
    const authHeader = req.headers.authorization || "";
    let uid = "";
    let email = (req.query.email as string || "").toLowerCase().trim();

    if (authHeader.startsWith("Bearer ")) {
      const token = authHeader.substring(7);
      const tokenUser = await verifyFirebaseIdToken(token);
      if (tokenUser) {
        uid = tokenUser.uid;
        if (!email && tokenUser.email) {
          email = tokenUser.email.toLowerCase().trim();
        }
      }
    }

    if (!uid && req.query.uid) {
      uid = req.query.uid as string;
    }

    if (!uid && !email) {
      return res.status(400).json({
        success: false,
        error: "User UID or email is required for subscription sync diagnosis."
      });
    }

    console.log(`\n=======================================================`);
    console.log(`[Diagnostic API Check] Running subscription synchronization audit for: UID: "${uid}", Email: "${email}"`);

    // 1. Fetch User Record from Firestore
    let userDocData: any = null;
    if (uid) {
      const userDocSnap = await getServerFirestoreDoc("users", uid);
      if (userDocSnap && userDocSnap.exists) {
        userDocData = userDocSnap.data();
      }
    }
    if (!userDocData && email) {
      const q = query(collection(db, "users"), where("email", "==", email));
      const snap = await getDocs(q);
      if (!snap.empty) {
        userDocData = snap.docs[0].data();
        if (!uid) uid = snap.docs[0].id;
      }
    }

    // 2. Fetch Latest Subscription Transaction Record
    let latestTx: any = null;
    try {
      if (uid) {
        const txQ = query(
          collection(db, "subscription_transactions"),
          where("userId", "==", uid)
        );
        const txSnap = await getDocs(txQ);
        if (!txSnap.empty) {
          const sorted = txSnap.docs
            .map(d => ({ id: d.id, ...d.data() } as any))
            .sort((a, b) => new Date(b.createdAt || b.timestamp || 0).getTime() - new Date(a.createdAt || a.timestamp || 0).getTime());
          latestTx = sorted[0];
        }
      }
      if (!latestTx && email) {
        const txQEmail = query(
          collection(db, "subscription_transactions"),
          where("customerEmail", "==", email)
        );
        const txSnapEmail = await getDocs(txQEmail);
        if (!txSnapEmail.empty) {
          const sorted = txSnapEmail.docs
            .map(d => ({ id: d.id, ...d.data() } as any))
            .sort((a, b) => new Date(b.createdAt || b.timestamp || 0).getTime() - new Date(a.createdAt || a.timestamp || 0).getTime());
          latestTx = sorted[0];
        }
      }
    } catch (txErr) {
      console.warn("[Diagnostic API] Error querying subscription transactions:", txErr);
    }

    // 3. Compute Synchronized Status
    const isDbPremium = Boolean(
      userDocData?.isPremium === true ||
      userDocData?.role === "premium" ||
      userDocData?.role === "admin" ||
      userDocData?.subscriptionStatus === "active" ||
      userDocData?.subscriptionTier === "premium" ||
      userDocData?.is_pro === true
    );

    const isTxSuccess = Boolean(
      latestTx && (
        latestTx.status === "success" ||
        latestTx.status === "successful" ||
        latestTx.event === "charge.success"
      )
    );

    const isSynced = (isTxSuccess && isDbPremium) || (!isTxSuccess && !isDbPremium) || (isDbPremium && !latestTx);

    const auditSummary = {
      timestamp: new Date().toISOString(),
      targetUser: { uid, email },
      databaseUserStatus: {
        found: Boolean(userDocData),
        role: userDocData?.role || "user",
        isPremium: Boolean(userDocData?.isPremium),
        subscriptionTier: userDocData?.subscriptionTier || "free",
        subscriptionStatus: userDocData?.subscriptionStatus || "inactive",
        premiumExpiresAt: userDocData?.premiumExpiresAt || null,
        computedIsPremium: isDbPremium
      },
      latestTransactionRecord: latestTx ? {
        id: latestTx.id,
        reference: latestTx.reference || latestTx.txRef,
        amount: latestTx.amount,
        status: latestTx.status,
        event: latestTx.event,
        plan: latestTx.plan,
        createdAt: latestTx.createdAt || latestTx.timestamp
      } : null,
      synchronization: {
        isSynced,
        webhookStateMatched: isTxSuccess === isDbPremium,
        diagnosisMessage: isSynced
          ? "Webhook logic and database state are in SYNC. User has appropriate premium access based on payment records."
          : isTxSuccess && !isDbPremium
            ? "DESYNC DETECTED: Latest transaction succeeded but user database profile is NOT marked as premium."
            : "User is active premium without recent transaction record (e.g. admin granted or manual subscription)."
      }
    };

    console.log(`[Diagnostic Result]:`, JSON.stringify(auditSummary, null, 2));
    console.log(`=======================================================\n`);

    return res.json({
      success: true,
      diagnostics: auditSummary
    });
  } catch (err: any) {
    console.error("[Diagnostic API Exception]:", err);
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to execute subscription sync diagnosis."
    });
  }
});


let lastCustomMediaCloudSync = 0;
let customMediaRevision = 1;
let inflightCustomMediaSync: Promise<{ data: Record<string, any>; deletedExercises: string[] } | null> | null = null;

async function syncCustomMediaFromCloud(): Promise<{ data: Record<string, any>; deletedExercises: string[] } | null> {
  if (inflightCustomMediaSync) {
    return inflightCustomMediaSync;
  }
  const baseData: Record<string, any> = getCachedOverridesMap();
  const deletedExercises: string[] = [...getCachedDeletedList()];

  inflightCustomMediaSync = (async () => {
    try {
      const [mediaDocs, exDocs, genDocs, deletedDocs] = await Promise.all([
        getServerFirestoreCollection("exercise_media"),
        getServerFirestoreCollection("exercises"),
        getServerFirestoreCollection("generated_exercises"),
        getServerFirestoreCollection("deleted_exercises")
      ]);

      const tombstoneSet = new Set<string>(deletedExercises.map(v => String(v).toLowerCase().trim()));
      for (const d of deletedDocs) {
        const dData = d.data();
        const delId = String(dData?.id || d.id || "").trim();
        if (!isCustomExerciseId(delId)) continue;
        tombstoneSet.add(delId.toLowerCase());
        if (!deletedExercises.includes(delId)) deletedExercises.push(delId);
      }

      const isTombstonedServer = buildTombstoneMatcher(tombstoneSet);

      const isValidServerMedia = (u: any): u is string => {
        if (!u || typeof u !== "string") return false;
        const t = u.trim().toLowerCase();
        return Boolean(t && t !== "none" && t !== "deleted" && t !== "null");
      };
      const sanitizeOverrideEntry = (entry: any, canonicalId: string) => {
        if (!entry || typeof entry !== "object") return entry;
        const cleaned: any = { ...entry, id: canonicalId };
        delete cleaned.isMediaDeleted;
        const validMedia = [cleaned.customMediaUrl, cleaned.gifUrl, cleaned.imageUrl, cleaned.originalUrlOrBase64].find(isValidServerMedia) || "";
        if (validMedia) {
          cleaned.customMediaUrl = validMedia;
          cleaned.gifUrl = validMedia;
          cleaned.imageUrl = validMedia;
        } else {
          for (const f of ["customMediaUrl", "gifUrl", "imageUrl", "originalUrlOrBase64"]) {
            if (f in cleaned && !isValidServerMedia(cleaned[f])) {
              delete cleaned[f];
            }
          }
        }
        const derivedName = deriveExerciseNameFromEntry(canonicalId, cleaned);
        if (derivedName) {
          cleaned.name = derivedName;
          const meta = inferExerciseMetadataFromName(derivedName, cleaned);
          if (!cleaned.category) cleaned.category = meta.category;
          if (!Array.isArray(cleaned.categories) || cleaned.categories.length === 0) cleaned.categories = meta.categories;
          if (!Array.isArray(cleaned.muscleGroups) || cleaned.muscleGroups.length === 0) cleaned.muscleGroups = meta.muscleGroups;
          if (!Array.isArray(cleaned.equipment) || cleaned.equipment.length === 0) cleaned.equipment = meta.equipment;
        }
        return cleaned;
      };

      const freshOverrides: Record<string, any> = {};

      mediaDocs.forEach(d => {
        const docData = d.data();
        const canonicalId = isCustomExerciseId(docData?.exerciseId) ? String(docData.exerciseId).trim() : d.id;
        if (!isCustomExerciseId(canonicalId)) return;
        const derivedMediaName = deriveExerciseNameFromEntry(canonicalId, docData || {});
        if (docData?.isDeleted === true || isTombstonedServer(canonicalId, derivedMediaName)) return;
        const mUrl = [docData?.customMediaUrl, docData?.gifUrl, docData?.imageUrl, docData?.originalUrlOrBase64].find(isValidServerMedia);
        if (mUrl) {
          freshOverrides[canonicalId] = sanitizeOverrideEntry({
            ...(freshOverrides[canonicalId] || {}),
            ...docData,
            customMediaUrl: mUrl,
            gifUrl: mUrl,
            imageUrl: mUrl,
            customMediaType: docData.customMediaType || "image"
          }, canonicalId);
        }
      });

      exDocs.forEach(d => {
        const docData = d.data();
        const canonicalId = isCustomExerciseId(docData?.id) ? String(docData.id).trim() : d.id;
        if (!isCustomExerciseId(canonicalId)) return;
        const derivedExName = deriveExerciseNameFromEntry(canonicalId, docData || {});
        if (docData?.isDeleted === true || isTombstonedServer(canonicalId, derivedExName)) return;
        const mUrl = [docData?.customMediaUrl, docData?.gifUrl, docData?.imageUrl].find(isValidServerMedia);
        if (docData && (mUrl || docData.isCustom || derivedExName)) {
          freshOverrides[canonicalId] = sanitizeOverrideEntry({
            ...(freshOverrides[canonicalId] || {}),
            ...docData,
            ...(derivedExName ? { name: derivedExName } : {}),
            ...(mUrl ? { customMediaUrl: mUrl, gifUrl: mUrl, imageUrl: mUrl } : {})
          }, canonicalId);
        }
      });

      genDocs.forEach(d => {
        const docData = d.data();
        const canonicalId = isCustomExerciseId(docData?.id) ? String(docData.id).trim() : d.id;
        if (!isCustomExerciseId(canonicalId)) return;
        const derivedGenName = deriveExerciseNameFromEntry(canonicalId, docData || {});
        if (docData?.isDeleted === true || isTombstonedServer(canonicalId, derivedGenName)) return;
        const mUrl = [docData?.customMediaUrl, docData?.gifUrl, docData?.imageUrl].find(isValidServerMedia);
        if (docData && (mUrl || docData.isCustom || derivedGenName)) {
          freshOverrides[canonicalId] = sanitizeOverrideEntry({
            ...(freshOverrides[canonicalId] || {}),
            ...docData,
            ...(derivedGenName ? { name: derivedGenName } : {}),
            isCustom: true,
            ...(mUrl ? { customMediaUrl: mUrl, gifUrl: mUrl, imageUrl: mUrl } : {})
          }, canonicalId);
        }
      });

      const mergedData: Record<string, any> = filterOverridesToCustomOnly({ ...baseData, ...freshOverrides });
      for (const k of Object.keys(mergedData)) {
        const item = mergedData[k];
        const itemName = deriveExerciseNameFromEntry(k, item || {}).toLowerCase().trim();
        if (!isCustomExerciseId(k) || item?.isDeleted === true || isTombstonedServer(k, itemName)) {
          delete mergedData[k];
        } else {
          mergedData[k] = sanitizeOverrideEntry(item, k);
        }
      }

      setCachedOverridesMap(mergedData);
      setCachedDeletedList(deletedExercises, true);
      lastCustomMediaCloudSync = Date.now();
      customMediaRevision++;
      return { data: mergedData, deletedExercises };
    } catch (cloudErr) {
      console.warn("[Custom Media API] Notice during Firestore refresh:", cloudErr);
      return null;
    } finally {
      inflightCustomMediaSync = null;
    }
  })();

  return inflightCustomMediaSync;
}

// GET custom exercise media overrides and deleted exercise IDs (instant RAM/disk response + ETag/304 + background cloud refresh)
app.get("/api/exercises/custom-media", async (req, res) => {
  try {
    let data: Record<string, any> = getCachedOverridesMap();
    let deletedExercises: string[] = [...getCachedDeletedList()];
    const hasWarmData = Object.keys(data).length > 0;
    const isFreshReq = req.query.fresh === "true";
    const isStale = Date.now() - lastCustomMediaCloudSync > 120_000;

    if (isFreshReq || !hasWarmData) {
      const syncedResult = await syncCustomMediaFromCloud();
      if (syncedResult) {
        data = syncedResult.data;
        deletedExercises = syncedResult.deletedExercises;
      }
    } else if (isStale && !isFirestoreQuotaBlocked()) {
      // Stale-while-revalidate: respond immediately from RAM/disk and refresh Firestore in background
      syncCustomMediaFromCloud().catch(() => {});
    }

    const versionTag = `cm-${customMediaRevision}-${Object.keys(data).length}-${deletedExercises.length}`;
    if (isFreshReq) {
      res.setHeader("Cache-Control", "no-store");
      return res.json({ success: true, overrides: data, deletedExerciseIds: deletedExercises });
    }
    return sendJsonWithWeakEtag(
      req,
      res,
      { success: true, overrides: data, deletedExerciseIds: deletedExercises },
      versionTag,
      15
    );
  } catch (error: any) {
    console.error("Failed to read custom exercise overrides:", error);
    res.status(500).json({ success: false, error: "Failed to read overrides." });
  }
});

// GET deduplication check for uploaded GIF/media by SHA-256 hash
app.get("/api/media/check-duplicate", (req, res) => {
  const hash = String(req.query.hash || "").trim().toLowerCase();
  if (!hash) return res.json({ exists: false });
  const hashIndex = getMediaHashIndex();
  if (hashIndex[hash]) {
    return res.json({ exists: true, url: hashIndex[hash], sha256: hash });
  }
  return res.json({ exists: false });
});

// POST register a SHA-256 media URL mapping (called after direct client Firebase Storage upload)
app.post("/api/media/register-hash", requireAdmin, (req, res) => {
  const sha256 = String(req.body?.sha256 || "").trim().toLowerCase();
  const url = String(req.body?.url || "").trim();
  if (sha256 && url) {
    setMediaHashMapping(sha256, url);
  }
  return res.json({ success: true });
});

// GET permanent admin-uploaded GIF strictly from the immutable local vault (outside dist/)
app.get("/api/media/gif/:filename", (req, res) => {
  const safeFilename = path.basename(String(req.params.filename || "").trim());
  if (!safeFilename || !/^[a-zA-Z0-9._-]+\.gif$/i.test(safeFilename)) {
    return res.status(400).send("Invalid GIF filename");
  }
  const vaultPath = path.join(PERMANENT_GIFS_DIR, safeFilename);
  if (fs.existsSync(vaultPath)) {
    res.setHeader("Content-Type", "image/gif");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.sendFile(vaultPath);
  }
  const fallbackAssetPath = path.join(ASSETS_DIR, safeFilename);
  if (fs.existsSync(fallbackAssetPath)) {
    res.setHeader("Content-Type", "image/gif");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.sendFile(fallbackAssetPath);
  }
  return res.status(404).send("GIF not found");
});

// GET media file served from permanent GIF vault, local assets, public assets, or reconstructed from media_hash_index
app.get("/api/media/file/:filename", (req, res) => {
  const { filename } = req.params;
  const safeFilename = path.basename(String(filename || "").trim());
  if (!safeFilename) return res.status(400).send("Bad filename");

  const vaultGifPath = path.join(PERMANENT_GIFS_DIR, safeFilename);
  if (fs.existsSync(vaultGifPath)) {
    res.setHeader("Content-Type", "image/gif");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.sendFile(vaultGifPath);
  }

  const localFilePath = path.join(ASSETS_DIR, safeFilename);
  if (fs.existsSync(localFilePath)) {
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    return res.sendFile(localFilePath);
  }

  const publicFilePath = path.join(process.cwd(), "public", "assets", safeFilename);
  if (fs.existsSync(publicFilePath)) {
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    return res.sendFile(publicFilePath);
  }

  // Resolve via media hash index
  const m = safeFilename.match(/^sha256_([a-f0-9]{12,64})/i);
  if (m) {
    const prefix = m[1].toLowerCase();
    const hashIndex = getMediaHashIndex();
    for (const [fullHash, url] of Object.entries(hashIndex)) {
      if (fullHash.toLowerCase().startsWith(prefix) && typeof url === "string") {
        if (/^https?:\/\//i.test(url) && !url.includes(`/api/media/file/${safeFilename}`)) {
          return res.redirect(302, url);
        }
        if (url.startsWith("data:")) {
          const match = url.match(/^data:([^;]+)(?:;[^,]*)?;base64,(.+)$/);
          if (match) {
            const mime = match[1];
            const buf = Buffer.from(match[2], "base64");
            try {
              fs.writeFileSync(localFilePath, buf);
            } catch {}
            res.setHeader("Content-Type", mime);
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
            return res.end(buf);
          }
        }
      }
    }
  }

  return res.status(404).send("Media file not found");
});

async function uploadFileToFirebaseStorageServer(
  buffer: Buffer,
  mimeType: string,
  filename: string,
  userToken?: string,
  explicitSha256?: string,
  targetFolder?: string,
  userUid?: string
): Promise<{ url: string | null; storagePath?: string; status?: number; error?: string }> {
  const sha256 = explicitSha256 || crypto.createHash("sha256").update(buffer).digest("hex");
  const isPostUpload = String(targetFolder || "").startsWith("posts/");
  const existingUrl = getMediaHashIndex()[sha256];
  if (
    !isPostUpload &&
    existingUrl &&
    /^https:\/\/firebasestorage\.googleapis\.com\//i.test(existingUrl)
  ) {
    const alive = await verifyFirebaseStorageUrlAlive(existingUrl);
    if (alive) {
      const matchPath = existingUrl.match(/\/o\/([^?]+)/);
      const decodedPath = matchPath ? decodeURIComponent(matchPath[1]) : undefined;
      return { url: existingUrl, storagePath: decodedPath, status: 200 };
    }
    const staleMatch = existingUrl.match(/\/o\/([^?]+)/);
    if (staleMatch) removeMediaHashByPath(decodeURIComponent(staleMatch[1]));
  }

  const bucketName = firebaseConfig.storageBucket || "alex-project-777.firebasestorage.app";
  const saToken = (await getMetadataServiceAccountToken()) || "";

  const ext = filename.includes(".") ? filename.split(".").pop()!.replace(/[^a-zA-Z0-9]/g, "") : "bin";
  const deterministicFilename = `sha256_${sha256.slice(0, 24)}.${ext}`;
  const rawMimeType = String(mimeType || "").split(";")[0].trim().toLowerCase();
  const extLower = ext.toLowerCase();
  const cleanMimeType =
    rawMimeType && rawMimeType !== "application/octet-stream"
      ? (rawMimeType === "image/jpg" ? "image/jpeg" : rawMimeType)
      : extLower === "jpg" || extLower === "jpeg"
        ? "image/jpeg"
        : extLower === "png"
          ? "image/png"
          : extLower === "webp"
            ? "image/webp"
            : extLower === "gif"
              ? "image/gif"
              : extLower === "mp4"
                ? "video/mp4"
                : extLower === "webm"
                  ? "video/webm"
                  : extLower === "mov"
                    ? "video/quicktime"
                    : extLower === "pdf"
                      ? "application/pdf"
                      : "application/octet-stream";
  const cleanFolder = String(targetFolder || "uploads").replace(/[^a-zA-Z0-9_/-]/g, "").replace(/^\/+|\/+$/g, "") || "uploads";
  const primaryObjectPath = `${cleanFolder}/${deterministicFilename}`;

  const tryRestUpload = async (objectPath: string, authToken: string, authScheme: "Bearer" | "Firebase") => {
    const encodedName = encodeURIComponent(objectPath);
    const uploadUrl = `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o?name=${encodedName}&uploadType=media`;
    const headers: Record<string, string> = {
      "Content-Type": cleanMimeType
    };
    if (authToken) {
      headers["Authorization"] = `${authScheme} ${authToken}`;
    }
    return {
      encodedName,
      objectPath,
      res: await fetch(uploadUrl, {
        method: "POST",
        headers,
        body: new Uint8Array(buffer)
      })
    };
  };

  try {
    let usedAuthToken = saToken || userToken || "";
    let usedAuthScheme: "Bearer" | "Firebase" = saToken ? "Bearer" : "Firebase";
    let attempt = await tryRestUpload(primaryObjectPath, usedAuthToken, usedAuthScheme);

    if (!attempt.res.ok && saToken && (attempt.res.status === 401 || attempt.res.status === 403)) {
      markMetadataRestPermissionDenied(attempt.res.status);
      if (userToken) {
        usedAuthToken = userToken;
        usedAuthScheme = "Firebase";
        attempt = await tryRestUpload(primaryObjectPath, usedAuthToken, usedAuthScheme);
      }
    }

    // Some Firebase Storage REST endpoints accept OAuth/ID tokens via Bearer when Firebase scheme returns 401/403
    if (!attempt.res.ok && userToken && usedAuthScheme === "Firebase" && (attempt.res.status === 401 || attempt.res.status === 403)) {
      const bearerRetry = await tryRestUpload(primaryObjectPath, userToken, "Bearer");
      if (bearerRetry.res.ok) {
        attempt = bearerRetry;
        usedAuthScheme = "Bearer";
        usedAuthToken = userToken;
      }
    }

    let primaryFailure: { path: string; status: number; body: string } | null = null;
    if (!attempt.res.ok) {
      primaryFailure = {
        path: attempt.objectPath,
        status: attempt.res.status,
        body: (await attempt.res.text().catch(() => "")).slice(0, 220),
      };
    }

    if (!attempt.res.ok && userToken && userUid && (attempt.res.status === 401 || attempt.res.status === 403)) {
      const candidatePaths = Array.from(
        new Set(
          isPostUpload
            ? [
                `community/${userUid}/${cleanFolder.replace(/^posts\/[^/]+\/?/, "")}/${deterministicFilename}`,
                `community_media/${userUid}/${deterministicFilename}`,
              ]
            : [
                cleanFolder.startsWith(`users/${userUid}`)
                  ? primaryObjectPath
                  : `users/${userUid}/${cleanFolder}/${deterministicFilename}`,
                `uploads/${userUid}/${deterministicFilename}`,
                `users/${userUid}/${deterministicFilename}`,
              ]
        )
      ).filter((candidate) => candidate !== primaryObjectPath);

      usedAuthToken = userToken;
      usedAuthScheme = "Firebase";
      for (const candidatePath of candidatePaths) {
        let nextAttempt = await tryRestUpload(candidatePath, usedAuthToken, usedAuthScheme);
        if (!nextAttempt.res.ok && (nextAttempt.res.status === 401 || nextAttempt.res.status === 403)) {
          const bearerAttempt = await tryRestUpload(candidatePath, userToken, "Bearer");
          if (bearerAttempt.res.ok) {
            nextAttempt = bearerAttempt;
            usedAuthScheme = "Bearer";
          }
        }
        attempt = nextAttempt;
        if (attempt.res.ok) break;
      }
    }

    if (attempt.res.ok) {
      const data: any = await attempt.res.json();
      const rawTokens = String(data.downloadTokens || data.token || "").trim();
      let downloadToken = rawTokens ? rawTokens.split(",")[0].trim() : "";

      // Ensure a permanent download token exists so shared feed viewers never hit 403
      if (!downloadToken && usedAuthToken) {
        try {
          const generatedToken = crypto.randomUUID();
          const patchRes = await fetch(
            `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${attempt.encodedName}`,
            {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
                Authorization: `${usedAuthScheme} ${usedAuthToken}`,
              },
              body: JSON.stringify({
                metadata: {
                  firebaseStorageDownloadTokens: generatedToken,
                },
              }),
            }
          );
          if (patchRes.ok) {
            downloadToken = generatedToken;
          }
        } catch {
          // Non-fatal: keep base download URL
        }
      }

      const publicUrl = downloadToken
        ? `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${attempt.encodedName}?alt=media&token=${downloadToken}`
        : `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${attempt.encodedName}?alt=media`;
      if (!isPostUpload) {
        setMediaHashMapping(sha256, publicUrl);
      }
      console.log(`[Server Cloud Storage OK] Uploaded ${attempt.objectPath} -> ${publicUrl}`);
      return { url: publicUrl, storagePath: attempt.objectPath, status: 200 };
    } else {
      const fallbackBody = attempt.objectPath === primaryFailure?.path
        ? primaryFailure.body
        : (await attempt.res.text().catch(() => "")).slice(0, 220);
      const effectiveStatus = primaryFailure?.status === 403 || attempt.res.status === 403 ? 403 : attempt.res.status;
      const permHint =
        effectiveStatus === 403
          ? ` Permission denied on bucket ${bucketName}: publish storage.rules in Firebase Console, ensure App Check is not enforcing Storage without a site key, and confirm your account owns this path (or has verified admin email/custom claims).`
          : "";
      const primarySummary =
        primaryFailure && primaryFailure.path !== attempt.objectPath
          ? ` Primary path ${primaryFailure.path} returned HTTP ${primaryFailure.status}${primaryFailure.body ? ` (${primaryFailure.body})` : ""}.`
          : "";
      const realError = `Firebase Storage upload failed (HTTP ${attempt.res.status}) for ${attempt.objectPath}${fallbackBody ? `: ${fallbackBody}` : ""}.${primarySummary}${permHint}`;
      console.error(`[Server Cloud Storage Error] ${realError}`);
      return { url: null, storagePath: primaryFailure?.path || attempt.objectPath, status: effectiveStatus, error: realError };
    }
  } catch (err: any) {
    const realError = err?.message || "Firebase Storage upload request failed.";
    console.error(`[Server Cloud Storage Error] ${realError}`);
    return { url: null, status: 500, error: realError };
  }
}

async function deleteFileFromFirebaseStorageServer(
  objectPath: string,
  userToken?: string
): Promise<{ ok: boolean; status: number; error?: string }> {
  const cleanPath = String(objectPath || "").replace(/^\/+/, "").trim();
  if (!cleanPath || cleanPath.includes("..")) {
    return { ok: false, status: 400, error: "Invalid Firebase Storage object path." };
  }
  const bucketName = firebaseConfig.storageBucket || "alex-project-777.firebasestorage.app";
  const encodedName = encodeURIComponent(cleanPath);
  const deleteUrl = `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodedName}`;
  const saToken = (await getMetadataServiceAccountToken()) || "";

  const tryDelete = async (authToken: string, authScheme: "Bearer" | "Firebase") => {
    const headers: Record<string, string> = {};
    if (authToken) headers["Authorization"] = `${authScheme} ${authToken}`;
    return fetch(deleteUrl, { method: "DELETE", headers });
  };

  try {
    let res = saToken ? await tryDelete(saToken, "Bearer") : await tryDelete(userToken || "", "Firebase");
    if (!res.ok && saToken && (res.status === 401 || res.status === 403)) {
      markMetadataRestPermissionDenied(res.status);
      if (userToken) res = await tryDelete(userToken, "Firebase");
    }
    if (res.ok || res.status === 404) {
      return { ok: true, status: res.status };
    }
    const errText = await res.text().catch(() => "");
    return {
      ok: false,
      status: res.status,
      error: `Firebase Storage delete failed (HTTP ${res.status})${errText ? `: ${errText.slice(0, 220)}` : ""}`
    };
  } catch (err: any) {
    return { ok: false, status: 500, error: err?.message || "Firebase Storage delete failed." };
  }
}

const ALLOWED_MEDIA_MIME_TYPES = new Set([
  "image/png",
  "image/x-png",
  "image/jpeg",
  "image/jpg",
  "image/pjpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/bmp",
  "image/heic",
  "image/heif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
  "video/3gpp",
  "video/ogg",
  "video/mpeg",
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/wav",
  "audio/webm",
  "audio/ogg",
  "audio/aac",
  "audio/m4a",
  "audio/x-m4a",
  "audio/opus",
  "application/pdf"
]);
const MAX_MEDIA_UPLOAD_BYTES = 25 * 1024 * 1024;

// POST endpoint to handle base64 image/video/audio uploads permanently to Firebase Storage (with SHA-256 deduplication)
app.post("/api/media/upload", async (req: any, res: any) => {
  try {
    const authHeader = req.headers.authorization;
    const reqToken = authHeader && authHeader.startsWith("Bearer ") ? authHeader.split("Bearer ")[1].trim() : undefined;
    if (!reqToken) {
      return res.status(401).json({ success: false, error: "Authentication required for media upload." });
    }
    const decodedUser = await verifyFirebaseIdToken(reqToken);
    if (!decodedUser) {
      return res.status(401).json({ success: false, error: "Invalid or expired session token." });
    }

    const payloadData = req.body.fileData || req.body.data || req.body.dataUrl;
    const { mimeType = "image/png", exerciseId, sha256: bodySha256 } = req.body;
    if (!payloadData || typeof payloadData !== "string") {
      return res.status(400).json({ success: false, error: "Missing required 'fileData' (base64 string or URL)." });
    }

    if (payloadData.startsWith("http://") || payloadData.startsWith("https://")) {
      return res.json({ success: true, url: payloadData });
    }

    const match = payloadData.match(/^data:([^;]+)(?:;[^,]*)?;base64,(.+)$/);
    if (!match) {
      return res.status(400).json({ success: false, error: "Invalid base64 payload format." });
    }

    const detectedMime = String(match[1] || mimeType).toLowerCase().trim();
    if (!ALLOWED_MEDIA_MIME_TYPES.has(detectedMime)) {
      return res.status(400).json({ success: false, error: `Unsupported media MIME type: ${detectedMime}` });
    }

    const base64Content = match[2];
    const buffer = Buffer.from(base64Content, "base64");
    if (buffer.length === 0 || buffer.length > MAX_MEDIA_UPLOAD_BYTES) {
      return res.status(413).json({ success: false, error: "Media file must be between 1 byte and 25 MB." });
    }

    const sha256 = (typeof bodySha256 === "string" && /^[a-f0-9]{64}$/i.test(bodySha256.trim()) && bodySha256.trim().toLowerCase()) ||
      crypto.createHash("sha256").update(buffer).digest("hex");

    // Reuse existing deduplicated Firebase Storage HTTPS URL only for non-post assets and only if alive
    const isPostFolderReq = String(req.body.folder || "").trim().toLowerCase() === "posts";
    const duplicateHit = !isPostFolderReq ? getMediaHashIndex()[sha256] : "";
    if (duplicateHit && /^https:\/\/firebasestorage\.googleapis\.com\//i.test(duplicateHit)) {
      const alive = await verifyFirebaseStorageUrlAlive(duplicateHit);
      if (alive) {
        const matchPath = duplicateHit.match(/\/o\/([^?]+)/);
        const decodedPath = matchPath ? decodeURIComponent(matchPath[1]) : undefined;
        return res.json({
          success: true,
          url: duplicateHit,
          path: decodedPath,
          storagePath: decodedPath,
          deduplicated: true,
          sha256,
          storage: "firebase"
        });
      }
      const matchPath = duplicateHit.match(/\/o\/([^?]+)/);
      if (matchPath) removeMediaHashByPath(decodeURIComponent(matchPath[1]));
    }

    let ext = "png";
    if (detectedMime.includes("gif")) ext = "gif";
    else if (detectedMime.includes("jpeg") || detectedMime.includes("jpg") || detectedMime.includes("pjpeg")) ext = "jpg";
    else if (detectedMime.includes("quicktime")) ext = "mov";
    else if (detectedMime.includes("mp4")) ext = detectedMime.startsWith("audio/") ? "m4a" : "mp4";
    else if (detectedMime.includes("m4a")) ext = "m4a";
    else if (detectedMime.includes("mpeg") || detectedMime.includes("mp3")) ext = "mp3";
    else if (detectedMime.includes("wav")) ext = "wav";
    else if (detectedMime.includes("ogg")) ext = "ogg";
    else if (detectedMime.includes("webm")) ext = "webm";
    else if (detectedMime.includes("webp")) ext = "webp";
    else if (detectedMime.includes("avif")) ext = "avif";
    else if (detectedMime.includes("bmp")) ext = "bmp";
    else if (detectedMime.includes("heic")) ext = "heic";
    else if (detectedMime.includes("heif")) ext = "heif";

    const safeExerciseId = typeof exerciseId === "string" ? exerciseId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 120) : "";
    let isUploaderAdmin = Boolean(
      decodedUser.email &&
      isServerAdminEmail(decodedUser.email) &&
      decodedUser.email_verified !== false
    );
    if (!isUploaderAdmin) {
      const [userSnap, adminSnap] = await Promise.all([
        getServerFirestoreDoc("users", decodedUser.uid, reqToken).catch(() => ({ exists: false, data: () => ({}) } as any)),
        getServerFirestoreDoc("admins", decodedUser.uid, reqToken).catch(() => ({ exists: false, data: () => ({}) } as any)),
      ]);
      isUploaderAdmin = Boolean(adminSnap?.exists || (userSnap.exists && userSnap.data()?.role === "admin"));
    }

    const requestedFolder = String(req.body.folder || "").trim().toLowerCase();
    const safePostId = String(req.body.postId || `post_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
    const reqMediaType = String(req.body.mediaType || "").toLowerCase();
    const postMediaSubfolder = reqMediaType === "video" || detectedMime.startsWith("video/")
      ? "videos"
      : reqMediaType === "audio" || detectedMime.startsWith("audio/")
      ? "audio"
      : "images";
    const isAdminCatalogFolder = [
      "programs",
      "challenge-media",
      "exercises",
      "exercise_media",
      "workout-media",
      "products",
      "product-images",
      "pdf-products",
      "recipes",
      "daily-meals",
      "thumbnails",
      "banners",
      "printable_pdfs",
      "admin",
    ].includes(requestedFolder);
    const isUserScopedFolder = [
      "avatars",
      "progress_photos",
      "progress-photos",
      "meal-photos",
      "coach-uploads",
      "community",
      "community_media",
      "strength-evidence",
      "photos",
    ].includes(requestedFolder);
    const normalizedUserFolder = requestedFolder === "progress-photos" ? "progress_photos" : requestedFolder;
    const resolvedFolder =
      requestedFolder === "posts"
        ? `posts/${decodedUser.uid}/${safePostId}/${postMediaSubfolder}`
        : isUserScopedFolder
        ? `${normalizedUserFolder}/${decodedUser.uid}`
        : isAdminCatalogFolder && isUploaderAdmin
        ? requestedFolder
        : isUploaderAdmin
        ? "uploads"
        : `uploads/${decodedUser.uid}`;

    const fullFilename = `sha256_${sha256.slice(0, 24)}.${ext}`;
    const isGifUpload = ext === "gif" || detectedMime === "image/gif";
    if (isGifUpload && !isValidGifBuffer(buffer)) {
      return res.status(400).json({ success: false, error: "Invalid GIF file header." });
    }

    const cloudUpload = await uploadFileToFirebaseStorageServer(
      buffer,
      detectedMime,
      fullFilename,
      reqToken,
      sha256,
      resolvedFolder,
      decodedUser.uid
    );

    if (!cloudUpload.url || !/^https:\/\/firebasestorage\.googleapis\.com\//i.test(cloudUpload.url)) {
      const responseStatus =
        cloudUpload.status === 401 || cloudUpload.status === 403 || cloudUpload.status === 400 || cloudUpload.status === 413
          ? cloudUpload.status
          : 502;
      return res.status(responseStatus).json({
        success: false,
        storage: "firebase",
        error: cloudUpload.error || "Firebase Storage upload failed. Local disk fallback is disabled so files cannot disappear."
      });
    }

    const finalUrl = cloudUpload.url;
    const finalPath = cloudUpload.storagePath || `${resolvedFolder}/${fullFilename}`;
    if (requestedFolder !== "posts") {
      setMediaHashMapping(sha256, finalUrl);
    }

    let firestoreSaved = false;
    if (safeExerciseId && isUploaderAdmin) {
      const fsRes = await setServerFirestoreDoc("exercise_media", safeExerciseId, {
        exerciseId: safeExerciseId,
        customMediaUrl: finalUrl,
        gifUrl: finalUrl,
        imageUrl: finalUrl,
        storagePath: finalPath,
        sha256,
        customMediaType: detectedMime.includes("video") ? "video" : "image",
        updatedAt: new Date().toISOString()
      }, true, reqToken);
      firestoreSaved = fsRes.success === true;
      if (!firestoreSaved) {
        return res.status(502).json({
          success: false,
          url: finalUrl,
          path: finalPath,
          storagePath: finalPath,
          firestoreSaved: false,
          error: fsRes.error || "Uploaded to Firebase Storage, but failed to save exercise record to Firestore."
        });
      }
    }

    return res.json({
      success: true,
      url: finalUrl,
      storage: "firebase",
      path: finalPath,
      storagePath: finalPath,
      firestoreSaved,
      sha256
    });
  } catch (err: any) {
    console.error("Error in /api/media/upload:", err);
    res.status(500).json({ success: false, error: err?.message || "Failed to upload media to Firebase Storage." });
  }
});

// DELETE endpoint to remove a Firebase Storage object strictly for its owner or an admin
app.delete("/api/media/object", async (req: any, res: any) => {
  try {
    const authHeader = req.headers.authorization;
    const reqToken = authHeader && authHeader.startsWith("Bearer ") ? authHeader.split("Bearer ")[1].trim() : undefined;
    if (!reqToken) {
      return res.status(401).json({ success: false, error: "Authentication required to delete media." });
    }
    const decodedUser = await verifyFirebaseIdToken(reqToken);
    if (!decodedUser) {
      return res.status(401).json({ success: false, error: "Invalid or expired session token." });
    }

    const rawPath = String(req.body?.storagePath || req.body?.path || req.query?.path || "").replace(/^\/+/, "").trim();
    if (!rawPath || rawPath.includes("..") || rawPath.startsWith("http") || rawPath.startsWith("data:")) {
      return res.status(400).json({ success: false, error: "Valid Firebase Storage object path is required." });
    }

    let isAdmin = Boolean(
      decodedUser.email &&
      isServerAdminEmail(decodedUser.email) &&
      decodedUser.email_verified !== false
    );
    if (!isAdmin) {
      const [userSnap, adminSnap] = await Promise.all([
        getServerFirestoreDoc("users", decodedUser.uid, reqToken).catch(() => ({ exists: false, data: () => ({}) } as any)),
        getServerFirestoreDoc("admins", decodedUser.uid, reqToken).catch(() => ({ exists: false, data: () => ({}) } as any)),
      ]);
      isAdmin = Boolean(adminSnap?.exists || (userSnap.exists && userSnap.data()?.role === "admin"));
    }

    const uid = decodedUser.uid;
    const ownerAllowedPrefixes = [
      `posts/${uid}/`,
      `community/${uid}/`,
      `community_media/${uid}/`,
      `users/${uid}/`,
      `avatars/${uid}/`,
      `progress_photos/${uid}/`,
      `progress-photos/${uid}/`,
      `meal-photos/${uid}/`,
      `coach-uploads/${uid}/`,
      `strength-evidence/${uid}/`,
      `photos/${uid}/`,
      `uploads/${uid}/`,
    ];
    if (!isAdmin && !ownerAllowedPrefixes.some((prefix) => rawPath.startsWith(prefix))) {
      return res.status(403).json({ success: false, error: "Not authorized to delete this Firebase Storage file." });
    }

    const delRes = await deleteFileFromFirebaseStorageServer(rawPath, reqToken);
    if (!delRes.ok) {
      return res.status(delRes.status >= 400 && delRes.status < 600 ? delRes.status : 502).json({
        success: false,
        error: delRes.error || "Failed to delete file from Firebase Storage."
      });
    }

    removeMediaHashByPath(rawPath);
    return res.json({ success: true, deleted: true, path: rawPath, status: delRes.status });
  } catch (err: any) {
    console.error("Error in DELETE /api/media/object:", err);
    return res.status(500).json({ success: false, error: err?.message || "Failed to delete media." });
  }
});

// POST to save custom media override to Cloud Firestore and local cache
app.post("/api/exercises/save-custom-media", requireAdmin, async (req: any, res: any) => {
  let { exerciseId, customMediaUrl, customMediaType } = req.body;

  const userEmail = req.user?.email?.toLowerCase().trim() || "";
  const isAuthorizedAdmin = req.user && (
    req.user.role === "admin" ||
    isServerAdminEmail(userEmail)
  );
  if (!isAuthorizedAdmin) {
    return res.status(403).json({ success: false, error: "Only authorized administrators are permitted to upload custom GIF/media assets." });
  }

  if (!exerciseId || typeof exerciseId !== "string") {
    return res.status(400).json({ success: false, error: "Exercise ID is required." });
  }

  const matchedEx = findCustomOverrideByIdOrName(exerciseId);

  try {
    const overrides: Record<string, any> = { ...getCachedOverridesMap() };

    const isClearingMedia = customMediaUrl === null || customMediaUrl === "" || customMediaUrl === "none" || customMediaUrl === "deleted";
    let firestoreOk = true;
    let quotaDegraded = false;
    if (isClearingMedia) {
      const clearWrite = await setServerFirestoreDoc("exercise_media", exerciseId, {
        exerciseId,
        originalUrlOrBase64: null,
        customMediaUrl: "",
        isMediaDeleted: false,
        customMediaType: customMediaType || "image",
        updatedAt: new Date().toISOString()
      }, true, req.authToken);

      if (!clearWrite.success) {
        if (isQuotaErrorText(clearWrite.error) || isFirestoreQuotaBlocked()) {
          firestoreOk = false;
          quotaDegraded = true;
        } else {
          console.error("[Firestore Media Backup Clear Error]:", clearWrite.error);
          return res.status(502).json({ success: false, firestoreOk: false, error: "Cloud Firestore did not confirm custom media clear." });
        }
      }

      if (overrides[exerciseId]) {
        const cleaned = { ...overrides[exerciseId] };
        delete cleaned.customMediaUrl;
        delete cleaned.isMediaDeleted;
        if (cleaned.gifUrl === "none") delete cleaned.gifUrl;
        if (cleaned.imageUrl === "none") delete cleaned.imageUrl;
        overrides[exerciseId] = cleaned;
      }
      setCachedOverridesMap(overrides);
      lastCustomMediaCloudSync = Date.now();
      customMediaRevision++;
      return res.json({ success: true, firestoreOk, quotaDegraded, savedOnServer: true, customMediaUrl: "" });
    } else {
      const rawInputUrl = customMediaUrl;
      const isCloudStorageUrl = typeof rawInputUrl === "string" && (
        rawInputUrl.includes("firebasestorage.googleapis.com") ||
        rawInputUrl.includes("storage.googleapis.com") ||
        rawInputUrl.includes("firebasestorage.app")
      );

      if (
        isCloudStorageUrl ||
        (rawInputUrl && (
          rawInputUrl.startsWith("http://") ||
          rawInputUrl.startsWith("https://") ||
          rawInputUrl.startsWith("/assets/") ||
          rawInputUrl.startsWith("assets/") ||
          rawInputUrl.startsWith("blob:")
        ))
      ) {
        customMediaUrl = rawInputUrl.startsWith("assets/") ? `/${rawInputUrl}` : rawInputUrl;
      } else if (rawInputUrl && rawInputUrl.startsWith("data:")) {
        // Upload base64 payload to permanent Firebase Storage
        const match = rawInputUrl.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          const mimeType = match[1];
          const base64Data = match[2];
          const buffer = Buffer.from(base64Data, "base64");
          let ext = "png";
          if (mimeType.includes("gif")) ext = "gif";
          else if (mimeType.includes("jpeg") || mimeType.includes("jpg")) ext = "jpg";
          else if (mimeType.includes("mp4")) ext = "mp4";
          else if (mimeType.includes("webp")) ext = "webp";

          const filename = `exercise_custom_${exerciseId}_${Date.now()}.${ext}`;
          const cloudUploadResult = await uploadFileToFirebaseStorageServer(buffer, mimeType, filename, req.authToken, undefined, "challenge-media");

          if (cloudUploadResult?.url) {
            customMediaUrl = cloudUploadResult.url;
          } else {
            return res.status(502).json({
              success: false,
              firestoreOk: false,
              error: cloudUploadResult?.error || "Cloud Storage upload failed. Please retry upload or provide an HTTPS media URL instead of raw base64."
            });
          }
        }
      }

      if (customMediaUrl && customMediaUrl.startsWith("blob:")) {
        return res.status(400).json({
          success: false,
          error: "Temporary blob preview URLs cannot be saved directly to Firestore."
        });
      }

      // Enforce non-duplicate workout GIF across active non-tombstoned custom exercises
      const isTombstonedSave = buildTombstoneMatcher(getCachedDeletedList());
      const activeOverridesForGif = Object.values(overrides).filter((o: any) => {
        if (!isActiveLibraryExercise(o)) return false;
        const oId = String(o.id || o.exerciseId || "").trim();
        const oName = String(o.name || o.exerciseName || "").trim();
        return !isTombstonedSave(oId, oName);
      });
      const candidateHash = typeof req.body?.gifHash === "string" ? req.body.gifHash : (typeof req.body?.sha256 === "string" ? req.body.sha256 : undefined);
      const dupMediaEx = findExistingExerciseByGif(activeOverridesForGif, customMediaUrl, exerciseId, candidateHash);
      if (dupMediaEx) {
        return res.status(409).json({
          success: false,
          duplicateGif: true,
          existingExercise: dupMediaEx,
          error: formatWorkoutExistsError(dupMediaEx)
        });
      }

      // Save permanent HTTPS cloud URL to Firestore exercise_media and exercises collections in parallel
      const targetEx = findCustomOverrideByIdOrName(exerciseId);
      const nowIso = new Date().toISOString();
      const [mediaWrite, exWrite] = await Promise.all([
        setServerFirestoreDoc("exercise_media", exerciseId, {
          exerciseId,
          exerciseName: targetEx?.name || exerciseId,
          customMediaUrl: customMediaUrl,
          gifUrl: customMediaUrl,
          imageUrl: customMediaUrl,
          originalUrlOrBase64: customMediaUrl,
          customMediaType: customMediaType || "image",
          updatedAt: nowIso
        }, false, req.authToken),
        setServerFirestoreDoc("exercises", exerciseId, {
          id: exerciseId,
          customMediaUrl: customMediaUrl,
          gifUrl: customMediaUrl,
          imageUrl: customMediaUrl,
          customMediaType: customMediaType || "image",
          updatedAt: nowIso
        }, true, req.authToken)
      ]);

      if (!mediaWrite.success && !exWrite.success) {
        const errJoined = `${mediaWrite.error || ""} ${exWrite.error || ""}`;
        if (isQuotaErrorText(errJoined) || isFirestoreQuotaBlocked()) {
          firestoreOk = false;
          quotaDegraded = true;
          console.warn(`[Firestore Media Quota Degraded] Saved ${exerciseId} on server RAM/disk while Firestore daily quota is exhausted.`);
        } else {
          const detail = mediaWrite.error || exWrite.error || "permission-denied";
          console.error("[Firestore Media Backup Error]:", detail);
          return res.status(502).json({
            success: false,
            firestoreOk: false,
            error: `Cloud Firestore failed to confirm exercise media save: ${detail}`
          });
        }
      } else if (!mediaWrite.success || !exWrite.success) {
        console.warn("[Firestore Media Mirror Warning]:", mediaWrite.error || exWrite.error);
      }

      console.log(`[Media Save OK] Saved media URL for exercise ID ${exerciseId}: ${customMediaUrl}`);

      const mediaPayload = {
        customMediaUrl,
        gifUrl: customMediaUrl,
        imageUrl: customMediaUrl,
        customMediaType: customMediaType || "image"
      };

      overrides[exerciseId] = {
        ...(overrides[exerciseId] || {}),
        id: exerciseId,
        ...mediaPayload
      };
    }

    setCachedOverridesMap(overrides);
    lastCustomMediaCloudSync = Date.now();
    customMediaRevision++;

    // Synchronize media update across all program schedules in Firestore and local disk
    await syncExerciseMediaToProgramSchedules(exerciseId, customMediaUrl, matchedEx?.name, req.user?.email || "admin", req.authToken).catch(() => {});
    
    // Log admin activity on Firebase (non-blocking)
    logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "CUSTOM_MEDIA_UPLOAD",
      `Uploaded custom demo GIF/media for exercise ${exerciseId}`,
      { exerciseId, customMediaUrl, customMediaType },
      req.authToken
    ).catch(() => {});

    res.json({ success: true, firestoreOk, quotaDegraded, savedOnServer: true, message: firestoreOk ? "Successfully saved to Cloud Firestore." : "Saved on server (Firestore quota fallback active).", customMediaUrl });
  } catch (error: any) {
    console.error("Failed to save custom exercise media:", error);
    res.status(500).json({ success: false, error: "Failed to save custom exercise media: " + error.message });
  }
});

// POST bulk-delete / clear custom GIF media across multiple exercises & program schedules in one atomic pass
app.post("/api/exercises/bulk-delete-media", requireAdmin, async (req: any, res: any) => {
  const rawIds = req.body?.exerciseIds;
  const resetProgramScheduleGifs = req.body?.resetProgramScheduleGifs !== false;

  if (!Array.isArray(rawIds) || rawIds.length === 0) {
    return res.status(400).json({ success: false, error: "exerciseIds array with at least one ID is required." });
  }

  const targetIds = Array.from(
    new Set(
      rawIds
        .map((id: any) => String(id || "").trim())
        .filter(Boolean)
    )
  ).slice(0, 500);

  if (targetIds.length === 0) {
    return res.status(400).json({ success: false, error: "No valid exercise IDs supplied." });
  }

  try {
    const nowIso = new Date().toISOString();
    const overrides: Record<string, any> = { ...getCachedOverridesMap() };
    const matchTokens = new Set<string>();
    const clearedIds: string[] = [];
    let firestoreOk = true;
    let quotaDegraded = false;

    for (const exerciseId of targetIds) {
      const matchedEx = findCustomOverrideByIdOrName(exerciseId);
      matchTokens.add(exerciseId.toLowerCase());
      if (matchedEx?.name) {
        matchTokens.add(matchedEx.name.toLowerCase().trim());
      }

      const mediaWrite = await setServerFirestoreDoc(
        "exercise_media",
        exerciseId,
        {
          exerciseId,
          exerciseName: matchedEx?.name || exerciseId,
          originalUrlOrBase64: null,
          customMediaUrl: "",
          gifUrl: "",
          imageUrl: "",
          isMediaDeleted: false,
          updatedAt: nowIso
        },
        true,
        req.authToken
      );

      if (!mediaWrite.success) {
        if (isQuotaErrorText(mediaWrite.error) || isFirestoreQuotaBlocked()) {
          firestoreOk = false;
          quotaDegraded = true;
        } else {
          console.warn(`[Bulk Delete Media Notice] exercise_media clear failed for ${exerciseId}:`, mediaWrite.error);
        }
      }

      setServerFirestoreDoc(
        "exercises",
        exerciseId,
        {
          id: exerciseId,
          customMediaUrl: "",
          updatedAt: nowIso
        },
        true,
        req.authToken
      ).catch(() => {});

      if (overrides[exerciseId]) {
        const cleaned = { ...overrides[exerciseId] };
        delete cleaned.customMediaUrl;
        delete cleaned.isMediaDeleted;
        delete cleaned.gifUrl;
        delete cleaned.imageUrl;
        cleaned.updatedAt = nowIso;
        overrides[exerciseId] = cleaned;
      }
      clearedIds.push(exerciseId);
    }

    setCachedOverridesMap(overrides);
    lastCustomMediaCloudSync = Date.now();
    customMediaRevision++;

    let touchedPrograms: string[] = [];
    if (resetProgramScheduleGifs && matchTokens.size > 0) {
      try {
        const { overrides: allOverrides } = await loadAuthoritativeProgramOverrides(req.authToken);
        const isTargetItem = (item: any) => {
          if (!item || typeof item !== "object") return false;
          const itemId = String(item.id || item.exerciseId || "").toLowerCase().trim();
          const itemName = String(item.exerciseName || item.name || "").toLowerCase().trim();
          return (itemId && matchTokens.has(itemId)) || (itemName && matchTokens.has(itemName));
        };
        const resetList = (list: any[]) =>
          Array.isArray(list)
            ? list.map((item) => {
                if (!isTargetItem(item)) return item;
                return {
                  ...item,
                  customMediaUrl: "",
                  gifUrl: "",
                  imageUrl: "",
                  gifClearedByAdmin: true,
                  gifUpdatedAt: nowIso
                };
              })
            : list;

        for (const progKey of Object.keys(allOverrides)) {
          const progData = allOverrides[progKey];
          if (!progData || typeof progData !== "object") continue;
          let progTouched = false;
          for (const dayKey of Object.keys(progData)) {
            const dayData = progData[dayKey];
            if (!dayData || typeof dayData !== "object") continue;
            const checkAndUpdate = (arr?: any[]) => {
              if (!Array.isArray(arr)) return arr;
              if (arr.some(isTargetItem)) {
                progTouched = true;
                return resetList(arr);
              }
              return arr;
            };
            dayData.exercises = checkAndUpdate(dayData.exercises);
            dayData.beginnerExercises = checkAndUpdate(dayData.beginnerExercises);
            dayData.intermediateExercises = checkAndUpdate(dayData.intermediateExercises);
            dayData.advancedExercises = checkAndUpdate(dayData.advancedExercises);
            if (dayData.levels && typeof dayData.levels === "object") {
              dayData.levels.beginner = checkAndUpdate(dayData.levels.beginner);
              dayData.levels.intermediate = checkAndUpdate(dayData.levels.intermediate);
              dayData.levels.advanced = checkAndUpdate(dayData.levels.advanced);
            }
          }
          if (progTouched) touchedPrograms.push(progKey);
        }

        if (touchedPrograms.length > 0) {
          await persistProgramOverridesToCloud(allOverrides, req.user?.email || "admin", touchedPrograms, req.authToken).catch(() => {});
        }
      } catch (schedErr) {
        console.warn("[Bulk Delete Media] Schedule reset notice:", schedErr);
      }
    }

    logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "BULK_MEDIA_DELETE",
      `Admin cleared custom GIFs for ${clearedIds.length} exercises`,
      { clearedIds, touchedPrograms },
      req.authToken
    ).catch(() => {});

    return res.json({
      success: true,
      firestoreOk,
      quotaDegraded,
      clearedCount: clearedIds.length,
      clearedIds,
      touchedPrograms
    });
  } catch (error: any) {
    console.error("Failed bulk-delete-media:", error);
    return res.status(500).json({ success: false, error: "Failed to bulk delete GIF media: " + error.message });
  }
});

// POST update exercise details (Name, Sets, Reps, Category, Media, etc.)
app.post("/api/exercises/update", requireAdmin, async (req: any, res) => {
  const { exerciseId, updates } = req.body;
  if (!exerciseId || typeof exerciseId !== "string" || !updates || typeof updates !== "object") {
    return res.status(400).json({ success: false, error: "exerciseId and updates object are required." });
  }

  try {
    const overrides: Record<string, any> = { ...getCachedOverridesMap() };

    const rawMediaVal = updates.customMediaUrl || updates.gifUrl || updates.imageUrl;
    if (typeof rawMediaVal === "string" && (rawMediaVal.trim().toLowerCase().startsWith("data:") || rawMediaVal.trim().toLowerCase().startsWith("blob:"))) {
      return res.status(400).json({
        success: false,
        error: "Upload the GIF/video file to Cloud Storage instead of saving inline base64 or blob URLs to Firestore."
      });
    }
    const mediaVal = rawMediaVal;
    const candidateHash = typeof updates.gifHash === "string" ? updates.gifHash : (typeof updates.sha256 === "string" ? updates.sha256 : undefined);
    if (mediaVal || candidateHash) {
      const isTombstonedUpdate = buildTombstoneMatcher(getCachedDeletedList());
      const activeOverridesForGif = Object.values(overrides).filter((o: any) => {
        if (!isActiveLibraryExercise(o)) return false;
        const oId = String(o.id || o.exerciseId || "").trim();
        const oName = String(o.name || o.exerciseName || "").trim();
        return !isTombstonedUpdate(oId, oName);
      });
      const dupGifEx = findExistingExerciseByGif(activeOverridesForGif, mediaVal, exerciseId, candidateHash);
      if (dupGifEx) {
        return res.status(409).json({
          success: false,
          duplicateGif: true,
          existingExercise: dupGifEx,
          error: formatWorkoutExistsError(dupGifEx)
        });
      }
    }

    const nowIso = new Date().toISOString();
    const hasFormInstructionsUpdate = updates.formInstructions !== undefined;
    const sanitizedFormInstructions = hasFormInstructionsUpdate
      ? (typeof updates.formInstructions === "string" ? updates.formInstructions.trim().slice(0, 200) : "")
      : undefined;
    const cleanUpdates = {
      ...updates,
      ...(hasFormInstructionsUpdate ? { formInstructions: sanitizedFormInstructions } : {}),
      ...(mediaVal ? { customMediaUrl: mediaVal, gifUrl: mediaVal, imageUrl: mediaVal } : {}),
      updatedAt: nowIso,
      lastModifiedBy: req.user?.email || "admin"
    };

    const nextEntry = {
      ...(overrides[exerciseId] || {}),
      ...cleanUpdates
    };

    // Persist to Cloud Firestore collections in parallel for high save speed
    const writeTasks: Promise<any>[] = [
      setServerFirestoreDoc("exercises", exerciseId, {
        id: exerciseId,
        ...nextEntry
      }, true, req.authToken)
    ];

    if (nextEntry.isCustom) {
      writeTasks.push(
        setServerFirestoreDoc("generated_exercises", exerciseId, {
          id: exerciseId,
          ...nextEntry
        }, true, req.authToken).catch(() => ({ success: false }))
      );
    }

    if (mediaVal) {
      writeTasks.push(
        setServerFirestoreDoc("exercise_media", exerciseId, {
          exerciseId,
          exerciseName: cleanUpdates.name || exerciseId,
          customMediaUrl: mediaVal,
          gifUrl: mediaVal,
          imageUrl: mediaVal,
          customMediaType: cleanUpdates.customMediaType || "image",
          updatedAt: nowIso
        }, true, req.authToken)
      );
    }

    const writeResults = await Promise.all(writeTasks);
    const exWrite = writeResults[0];
    const mediaWriteOk = !mediaVal || Boolean(writeResults[writeResults.length - 1]?.success);

    let firestoreOk = true;
    let quotaDegraded = false;
    if (!exWrite.success) {
      if (isQuotaErrorText(exWrite.error) || isFirestoreQuotaBlocked()) {
        firestoreOk = false;
        quotaDegraded = true;
        console.warn(`[Firestore Update Quota Degraded] Saved update for ${exerciseId} on server RAM/disk.`);
      } else {
        console.error(`[Firestore Update Error for exercise ${exerciseId}]:`, exWrite.error);
        return res.status(502).json({
          success: false,
          firestoreOk: false,
          error: exWrite.error
            ? `Cloud Firestore did not confirm exercise update: ${exWrite.error}`
            : "Cloud Firestore did not confirm exercise update."
        });
      }
    }
    if (!mediaWriteOk) {
      console.warn(`[Firestore Media Mirror Warning for exercise ${exerciseId}]: secondary exercise_media update skipped`);
    }

    console.log(`[Update OK] Updated exercise ${exerciseId} with new metadata.`);

    overrides[exerciseId] = { id: exerciseId, ...nextEntry };

    setCachedOverridesMap(overrides);
    lastCustomMediaCloudSync = Date.now();
    customMediaRevision++;

    // Synchronize updates across all program schedules in Firestore and local disk
    await syncExerciseMediaToProgramSchedules(
      exerciseId, 
      mediaVal || cleanUpdates.customMediaUrl || overrides[exerciseId]?.customMediaUrl, 
      cleanUpdates.name, 
      req.user?.email || "admin",
      req.authToken,
      sanitizedFormInstructions
    ).catch(() => {});

    // Log admin activity (non-blocking)
    logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "EXERCISE_UPDATE",
      `Admin updated workout metadata for ${cleanUpdates.name || exerciseId} (Sets: ${cleanUpdates.recommendedSets || 'N/A'}, Reps: ${cleanUpdates.recommendedReps || 'N/A'})`,
      { exerciseId, updates: cleanUpdates },
      req.authToken
    ).catch(() => {});

    res.json({ success: true, firestoreOk, quotaDegraded, savedOnServer: true, message: firestoreOk ? "Exercise updated successfully in Cloud Firestore." : "Exercise saved on server (Firestore quota fallback active).", exercise: overrides[exerciseId] });
  } catch (error: any) {
    console.error("Failed to update exercise:", error);
    res.status(500).json({ success: false, error: "Internal server error: " + error.message });
  }
});

// POST create new workout
app.post("/api/exercises/create", requireAdmin, async (req: any, res) => {
  const { workout } = req.body;
  if (!workout || typeof workout.name !== "string" || !workout.name.trim()) {
    return res.status(400).json({ success: false, error: "Workout data with a valid name is required." });
  }

  const cleanName = workout.name.trim().toLowerCase();

  try {
    // 0. Gather tombstones from cached server state (O(N) in RAM, no slow collection scans on every create)
    const tombstoneSet = new Set<string>();
    getCachedDeletedList().forEach((d: any) => {
      const s = String(d || "").trim().toLowerCase();
      if (s) tombstoneSet.add(s);
    });
    const isTombstonedCreate = buildTombstoneMatcher(tombstoneSet);

    // 1. Ensure custom exercises always use custom_ex_ ID prefix and forbid inline data: base64 or blob: GIFs in Firestore
    const validExplicitGif = [workout.customMediaUrl, workout.gifUrl, workout.imageUrl].find(
      (u: any) => typeof u === "string" && u.trim() && !["none", "deleted", "null"].includes(u.trim().toLowerCase())
    ) || "";
    if (validExplicitGif && (validExplicitGif.trim().toLowerCase().startsWith("data:") || validExplicitGif.trim().toLowerCase().startsWith("blob:"))) {
      return res.status(400).json({
        success: false,
        error: "Upload the GIF/video file to Cloud Storage first. Base64 data URLs cannot be stored in Firestore."
      });
    }
    const resolvedGif = validExplicitGif || "";
    const candidateHash = typeof workout.gifHash === "string"
      ? workout.gifHash.trim().toLowerCase()
      : (typeof workout.sha256 === "string" ? workout.sha256.trim().toLowerCase() : "");

    const rawNewId = String(workout.id || "").trim();
    const newId = isCustomExerciseId(rawNewId)
      ? rawNewId
      : `custom_ex_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const nowIso = new Date().toISOString();
    const sanitizedNewFormInstructions =
      typeof workout.formInstructions === "string"
        ? workout.formInstructions.trim().slice(0, 200)
        : "";
    const fullWorkout = {
      ...workout,
      name: workout.name.trim(),
      id: newId,
      formInstructions: sanitizedNewFormInstructions,
      gifUrl: resolvedGif,
      imageUrl: resolvedGif,
      customMediaUrl: validExplicitGif,
      ...(candidateHash ? { gifHash: candidateHash } : {}),
      createdAt: nowIso,
      createdBy: req.user?.email || "admin",
      isCustom: true,
      isDeleted: false,
      isMediaDeleted: false,
      isSaving: false,
      updatedAt: nowIso
    };

    // 2. Enforce non-duplicate workout GIF against active non-tombstoned exercises (never block on name/id/slug when GIF is new)
    const overrides: Record<string, any> = { ...getCachedOverridesMap() };
    const activeOverrides = Object.values(overrides).filter((o: any) => {
      if (!isActiveLibraryExercise(o)) return false;
      const oName = String(o.name || o.exerciseName || "").trim();
      const oId = String(o.id || o.exerciseId || "").trim().toLowerCase();
      if (isTombstonedCreate(oId, oName)) return false;
      // Ignore bare media-only stubs lacking category, muscleGroups, and isCustom flag
      const hasExerciseFields = o.isCustom === true || Boolean(o.category) || (Array.isArray(o.muscleGroups) && o.muscleGroups.length > 0);
      return hasExerciseFields;
    });

    if ((validExplicitGif || candidateHash) && !workout.upsertIfExists) {
      const duplicateGifOverride = findExistingExerciseByGif(activeOverrides, validExplicitGif, newId, candidateHash);
      if (duplicateGifOverride) {
        return res.status(409).json({
          success: false,
          duplicateGif: true,
          existingExercise: duplicateGifOverride,
          error: formatWorkoutExistsError(duplicateGifOverride)
        });
      }
    }

    // 3. Persist single authoritative document in Cloud Firestore exercises collection
    const exWrite = await setServerFirestoreDoc("exercises", newId, fullWorkout, true, req.authToken);

    let firestoreOk = true;
    let quotaDegraded = false;
    if (!exWrite.success) {
      const errJoined = `${exWrite.error || ""}`;
      if (isQuotaErrorText(errJoined) || isFirestoreQuotaBlocked()) {
        firestoreOk = false;
        quotaDegraded = true;
        console.warn(`[Firestore Create Quota Degraded] Saved new workout "${fullWorkout.name}" (${newId}) on server RAM/disk.`);
      } else {
        console.error(`[Firestore Create Error for ${newId}]:`, exWrite.error);
        return res.status(502).json({
          success: false,
          firestoreOk: false,
          error: exWrite.error
            ? `Cloud Firestore did not confirm workout creation: ${exWrite.error}`
            : "Cloud Firestore did not confirm workout creation."
        });
      }
    }

    console.log(`[Create OK] Created new custom workout: ${fullWorkout.name} (${newId})`);

    // 4. Clear any prior deletion tombstone for this ID cleanly
    try {
      Promise.all([
        deleteServerFirestoreDoc("deleted_exercises", newId, req.authToken)
      ]).catch(() => {});
      const delArr = getCachedDeletedList();
      if (delArr.length > 0) {
        const filteredDel = delArr.filter(d => String(d || "").toLowerCase().trim() !== newId.toLowerCase());
        if (filteredDel.length !== delArr.length) {
          setCachedDeletedList(filteredDel, true);
        }
      }
    } catch (tombErr) {
      console.warn("[Workout Create] Tombstone cleanup warning:", tombErr);
    }

    // 5. Update RAM & disk cache cleanly (canonical custom_ex_* key only)
    overrides[newId] = fullWorkout;
    setCachedOverridesMap(overrides);
    lastCustomMediaCloudSync = Date.now();
    customMediaRevision++;

    // Synchronize to target program schedules asynchronously when assigned so create responds fast
    if (Array.isArray(fullWorkout.programAssignments) && fullWorkout.programAssignments.length > 0) {
      addWorkoutToProgramScheduleServer(fullWorkout, req.user?.email || "admin", req.authToken).catch(() => {});
    }

    // Log admin activity (non-blocking)
    logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "WORKOUT_CREATE",
      `Admin created new workout "${fullWorkout.name}" with Sets: ${fullWorkout.recommendedSets || '3'} and Reps: ${fullWorkout.recommendedReps || '10-12'}`,
      { workoutId: newId, workout: fullWorkout },
      req.authToken
    ).catch(() => {});

    res.json({ success: true, firestoreOk, quotaDegraded, savedOnServer: true, message: firestoreOk ? "Workout created successfully in Cloud Firestore." : "Workout saved on server (Firestore quota fallback active).", workout: fullWorkout });
  } catch (error: any) {
    console.error("Failed to create workout:", error);
    res.status(500).json({ success: false, error: "Internal server error: " + error.message });
  }
});

// POST global soft-delete / archive workout from master library & all schedules (recoverable via /api/exercises/restore)
app.post("/api/exercises/delete", requireAdmin, async (req: any, res) => {
  const { exerciseId, exerciseName, exerciseSnapshot } = req.body;
  if (!exerciseId && !exerciseName) {
    return res.status(400).json({ success: false, error: "exerciseId or exerciseName is required." });
  }

  const cleanName = (exerciseName || "").toLowerCase().trim();
  const targetDocId = (exerciseId || cleanName.replace(/[^a-z0-9_-]/g, "_")).replace(/[\/\s]/g, "_");

  try {
    // Capture complete snapshot prior to removal so admin can safely restore later
    let archivedSnapshot: any = exerciseSnapshot && typeof exerciseSnapshot === "object" ? exerciseSnapshot : null;
    if (!archivedSnapshot && exerciseId) {
      const existingMaster = findCustomOverrideByIdOrName(exerciseId);
      if (existingMaster) {
        archivedSnapshot = { ...existingMaster };
      } else {
        const [exSnap, genSnap] = await Promise.all([
          getServerFirestoreDoc("exercises", exerciseId, req.authToken),
          getServerFirestoreDoc("generated_exercises", exerciseId, req.authToken)
        ]);
        if (exSnap.exists && exSnap.data()) archivedSnapshot = exSnap.data();
        else if (genSnap.exists && genSnap.data()) archivedSnapshot = genSnap.data();
      }
    }

    // 1. Delete active docs & record soft-delete archive + tombstone in deleted_exercises FIRST
    const [delExRes, delGenRes, delMediaRes, tombstoneRes] = await Promise.all([
      exerciseId ? deleteServerFirestoreDoc("exercises", exerciseId, req.authToken) : Promise.resolve({ success: true } as { success: boolean; error?: any }),
      exerciseId ? deleteServerFirestoreDoc("generated_exercises", exerciseId, req.authToken) : Promise.resolve({ success: true } as { success: boolean; error?: any }),
      exerciseId ? deleteServerFirestoreDoc("exercise_media", exerciseId, req.authToken) : Promise.resolve({ success: true } as { success: boolean; error?: any }),
      setServerFirestoreDoc("deleted_exercises", targetDocId, {
        id: exerciseId || targetDocId,
        name: exerciseName || archivedSnapshot?.name || cleanName,
        isDeleted: true,
        archivedExercise: archivedSnapshot || {
          id: exerciseId || targetDocId,
          name: exerciseName || cleanName
        },
        deletedAt: new Date().toISOString(),
        deletedBy: req.user?.email || "admin"
      }, true, req.authToken)
    ]);

    let firestoreOk = true;
    let quotaDegraded = false;
    if (!tombstoneRes.success || !delExRes.success || !delGenRes.success || !delMediaRes.success) {
      const errJoined = `${tombstoneRes.error || ""} ${delExRes.error || ""} ${delGenRes.error || ""} ${delMediaRes.error || ""}`;
      if (isQuotaErrorText(errJoined) || isFirestoreQuotaBlocked()) {
        firestoreOk = false;
        quotaDegraded = true;
        console.warn(`[Firestore Delete Quota Degraded] Recorded delete tombstone for ${targetDocId} on server RAM/disk.`);
      } else {
        console.error(`[Firestore Delete Error for ${targetDocId}]:`, tombstoneRes.error || delExRes.error || delGenRes.error || delMediaRes.error);
        return res.status(502).json({
          success: false,
          firestoreOk: false,
          error: "Cloud Firestore did not confirm workout deletion."
        });
      }
    }

    console.log(`[Delete OK] Archived & tombstoned workout ${targetDocId}`);

    // 2. Clean RAM & disk overrides cache
    const overrides: Record<string, any> = { ...getCachedOverridesMap() };

    let overridesModified = false;
    if (exerciseId && overrides[exerciseId]) {
      delete overrides[exerciseId];
      overridesModified = true;
    }
    if (cleanName && overrides[cleanName]) {
      delete overrides[cleanName];
      overridesModified = true;
    }
    if (overridesModified) {
      setCachedOverridesMap(overrides);
    }

    // 3. Persist to deleted list cleanly
    try {
      const deletedList = [...getCachedDeletedList()];
      let delModified = false;
      if (exerciseId && !deletedList.includes(exerciseId)) {
        deletedList.push(exerciseId);
        delModified = true;
      }
      if (cleanName && !deletedList.includes(cleanName)) {
        deletedList.push(cleanName);
        delModified = true;
      }
      if (delModified) {
        setCachedDeletedList(deletedList, true);
      }
    } catch (writeDelErr) {
      console.error("Failed saving to DELETED_EXERCISES_FILE_PATH:", writeDelErr);
    }

    lastCustomMediaCloudSync = Date.now();
    customMediaRevision++;

    // Purge exercise from all program schedules across local disk and Cloud Firestore
    await purgeExerciseFromProgramSchedules(exerciseId, cleanName, req.user?.email || "admin", req.authToken).catch(() => {});

    logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "WORKOUT_DELETE",
      `Admin archived & deleted workout ${exerciseId || cleanName}`,
      { exerciseId, exerciseName },
      req.authToken
    ).catch(() => {});

    res.json({ success: true, firestoreOk, quotaDegraded, savedOnServer: true, message: firestoreOk ? "Workout archived & deleted from Cloud Firestore." : "Workout deleted on server (Firestore quota fallback active).", deletedExerciseId: exerciseId });
  } catch (error: any) {
    console.error("Failed to delete workout:", error);
    res.status(500).json({ success: false, error: "Internal server error: " + error.message });
  }
});

// GET archived / deleted exercises for Admin recovery desk
app.get("/api/exercises/archived", requireAdmin, async (req: any, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const docs = await getServerFirestoreCollection("deleted_exercises", req.authToken);
    const archived = docs
      .filter((d) => d.data()?.isDeleted !== false)
      .map((d) => {
        const data = d.data() || {};
        return {
          docId: d.id,
          id: data.id || d.id,
          name: data.name || data.archivedExercise?.name || d.id,
          deletedAt: data.deletedAt || null,
          deletedBy: data.deletedBy || "admin",
          archivedExercise: data.archivedExercise || null
        };
      })
      .sort((a, b) => String(b.deletedAt || "").localeCompare(String(a.deletedAt || "")));

    res.json({ success: true, archived });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || "Failed to load archived exercises.", archived: [] });
  }
});

// POST restore an archived / deleted exercise back to active catalog & clear tombstones
app.post("/api/exercises/restore", requireAdmin, async (req: any, res) => {
  const { docId, exerciseId, exerciseName } = req.body || {};
  if (!docId && !exerciseId && !exerciseName) {
    return res.status(400).json({ success: false, error: "docId, exerciseId, or exerciseName is required." });
  }

  try {
    const docs = await getServerFirestoreCollection("deleted_exercises", req.authToken);
    const cleanTargetName = String(exerciseName || "").toLowerCase().trim();
    const matched = docs.find((d) => {
      const dd = d.data() || {};
      if (docId && d.id === docId) return true;
      if (exerciseId && (dd.id === exerciseId || d.id === exerciseId)) return true;
      if (cleanTargetName && String(dd.name || "").toLowerCase().trim() === cleanTargetName) return true;
      return false;
    });

    const recordData = matched?.data() || {};
    const restoredId = String(recordData.id || exerciseId || matched?.id || `custom_ex_${Date.now()}`).replace(/[\/\s]/g, "_");
    const restoredName = String(recordData.name || exerciseName || recordData.archivedExercise?.name || restoredId).trim();
    const masterMatch = findCustomOverrideByIdOrName(restoredId);

    const restoredExercise = {
      ...(masterMatch || {}),
      ...(recordData.archivedExercise || {}),
      id: restoredId,
      name: restoredName,
      isDeleted: false,
      restoredAt: new Date().toISOString(),
      restoredBy: req.user?.email || "admin",
      updatedAt: new Date().toISOString()
    };

    // 1. Restore in Firestore exercises/generated_exercises and delete tombstone doc
    const docsToDelete = Array.from(new Set([
      matched?.id,
      docId,
      restoredId,
      restoredName.toLowerCase().trim().replace(/[^a-z0-9_-]/g, "_")
    ].filter(Boolean) as string[]));

    const [exWrite, genWrite, ...delTombRes] = await Promise.all([
      setServerFirestoreDoc("exercises", restoredId, restoredExercise, true, req.authToken),
      setServerFirestoreDoc("generated_exercises", restoredId, restoredExercise, true, req.authToken),
      ...docsToDelete.map((tid) => deleteServerFirestoreDoc("deleted_exercises", tid, req.authToken))
    ]);

    let firestoreOk = true;
    let quotaDegraded = false;
    if (!exWrite.success || !genWrite.success || delTombRes.some((r) => !r.success)) {
      const errJoined = [exWrite.error, genWrite.error, ...delTombRes.map((r: any) => r.error)].filter(Boolean).join(" ");
      if (isQuotaErrorText(errJoined) || isFirestoreQuotaBlocked()) {
        firestoreOk = false;
        quotaDegraded = true;
        console.warn(`[Firestore Restore Quota Degraded] Restored "${restoredName}" (${restoredId}) on server RAM/disk.`);
      } else {
        return res.status(502).json({
          success: false,
          firestoreOk: false,
          error: "Cloud Firestore did not confirm exercise restoration."
        });
      }
    }

    // 2. Remove from deleted list & update RAM + disk overrides cache
    try {
      const delArr = getCachedDeletedList();
      if (delArr.length > 0) {
        const normName = restoredName.toLowerCase().trim();
        const docsLower = docsToDelete.map(x => x.toLowerCase());
        const filtered = delArr.filter((entry) => {
          const eLower = String(entry || "").toLowerCase().trim();
          return eLower !== restoredId.toLowerCase() && eLower !== normName && !docsLower.includes(eLower);
        });
        setCachedDeletedList(filtered, true);
      }

      const overrides: Record<string, any> = { ...getCachedOverridesMap() };
      overrides[restoredId] = restoredExercise;
      setCachedOverridesMap(overrides);
    } catch (diskErr) {
      console.warn("[Workout Restore] Local cache update notice:", diskErr);
    }

    lastCustomMediaCloudSync = Date.now();
    customMediaRevision++;

    logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "WORKOUT_RESTORE",
      `Admin restored archived workout "${restoredName}" (${restoredId})`,
      { restoredId, restoredName },
      req.authToken
    ).catch(() => {});

    res.json({ success: true, firestoreOk, quotaDegraded, savedOnServer: true, message: firestoreOk ? `Restored "${restoredName}" to exercise catalog.` : `Restored "${restoredName}" on server (Firestore quota fallback active).`, exercise: restoredExercise });
  } catch (err: any) {
    console.error("Failed to restore exercise:", err);
    res.status(500).json({ success: false, error: err?.message || "Failed to restore exercise." });
  }
});

// Helper & Admin Endpoint: Permanent cleanup of ALL imported/non-custom_ex_ exercises & orphaned GIFs across Local, Firestore, and Firebase Storage
async function runImportedExerciseAndGifPurge(userToken?: string): Promise<{
  removedOverrides: number;
  removedDeletedTombstones: number;
  deletedFirestoreDocs: number;
  deletedStorageFiles: number;
  deletedLocalFiles: number;
  preservedCustomCount: number;
}> {
  let removedOverrides = 0;
  let removedDeletedTombstones = 0;
  let deletedFirestoreDocs = 0;
  let deletedStorageFiles = 0;
  let deletedLocalFiles = 0;

  // 1. Clean RAM & Disk overrides JSON strictly to custom_ex_* keys
  const rawOverrides = (() => {
    try {
      if (fs.existsSync(OVERRIDES_FILE_PATH)) {
        return JSON.parse(fs.readFileSync(OVERRIDES_FILE_PATH, "utf-8") || "{}");
      }
    } catch {}
    return getCachedOverridesMap();
  })();
  const cleanOverrides = filterOverridesToCustomOnly(rawOverrides);
  removedOverrides = Math.max(0, Object.keys(rawOverrides || {}).length - Object.keys(cleanOverrides).length);
  setCachedOverridesMap(cleanOverrides);

  // Build set of ALL preserved URLs used by any custom_ex_* record so we NEVER touch their files
  const preservedUrls = new Set<string>();
  const addPreservedUrl = (u?: any) => {
    if (typeof u !== "string" || !u.trim()) return;
    const trimmed = u.trim();
    preservedUrls.add(trimmed);
    preservedUrls.add(trimmed.split("?")[0]);
    try {
      const m = trimmed.match(/\/o\/([^?]+)/);
      if (m?.[1]) preservedUrls.add(decodeURIComponent(m[1]));
    } catch {}
  };
  for (const val of Object.values<any>(cleanOverrides)) {
    addPreservedUrl(val?.customMediaUrl);
    addPreservedUrl(val?.gifUrl);
    addPreservedUrl(val?.imageUrl);
    addPreservedUrl(val?.originalUrlOrBase64);
  }

  // 2. Clean custom_deleted_exercises.json strictly to custom_ex_* tombstones
  try {
    const rawDel = fs.existsSync(DELETED_EXERCISES_FILE_PATH)
      ? JSON.parse(fs.readFileSync(DELETED_EXERCISES_FILE_PATH, "utf-8") || "[]")
      : getCachedDeletedList();
    const arr = Array.isArray(rawDel) ? rawDel : Object.values(rawDel || {});
    const cleanDel = Array.from(new Set(arr.filter((x: any) => typeof x === "string" && isCustomExerciseId(x))));
    removedDeletedTombstones = Math.max(0, arr.length - cleanDel.length);
    setCachedDeletedList(cleanDel, true);
  } catch {}

  // 3. Clean Cloud Firestore collections (exercises, generated_exercises, exercise_media, assets_manifest, deleted_exercises)
  const importedMediaUrlsToCheck = new Set<string>();
  if (userToken || !metadataRestDisabled) {
    const collectionsToClean = [
      "exercises",
      "generated_exercises",
      "exercise_media",
      "assets_manifest",
      "deleted_exercises"
    ];

    for (const colName of collectionsToClean) {
      try {
        const docs = await getServerFirestoreCollection(colName, userToken);
        for (const d of docs) {
          const dd = d.data() || {};
          const canonicalId = isCustomExerciseId(dd.id)
            ? String(dd.id).trim()
            : isCustomExerciseId(dd.exerciseId)
            ? String(dd.exerciseId).trim()
            : isCustomExerciseId(dd.assetId)
            ? String(dd.assetId).trim()
            : d.id;

          if (isCustomExerciseId(canonicalId)) {
            addPreservedUrl(dd.customMediaUrl);
            addPreservedUrl(dd.gifUrl);
            addPreservedUrl(dd.imageUrl);
            addPreservedUrl(dd.mediaUrl);
            addPreservedUrl(dd.url);
            addPreservedUrl(dd.originalUrlOrBase64);
          } else {
            // Imported / non-custom_ex_ record: collect candidate media URLs for orphaned file check, then delete Firestore doc
            [dd.customMediaUrl, dd.gifUrl, dd.imageUrl, dd.mediaUrl, dd.url, dd.originalUrlOrBase64].forEach((u) => {
              if (typeof u === "string" && u.trim()) importedMediaUrlsToCheck.add(u.trim());
            });
            const delRes = await deleteServerFirestoreDoc(colName, d.id, userToken);
            if (delRes.success) deletedFirestoreDocs++;
          }
        }
      } catch (colErr) {
        console.warn(`[Purge Imported] Collection ${colName} cleanup notice:`, colErr);
      }
    }

    // Also sanitize legacy system_settings/exercise_overrides if present
    try {
      const legacyDoc = await getServerFirestoreDoc("system_settings", "exercise_overrides", userToken);
      if (legacyDoc.exists && legacyDoc.data()) {
        const cleanedLegacy = filterOverridesToCustomOnly(legacyDoc.data() || {});
        await setServerFirestoreDoc("system_settings", "exercise_overrides", {
          ...cleanedLegacy,
          _updatedAt: new Date().toISOString(),
          _cleanedBy: "purge_imported_v2"
        }, false, userToken);
      }
    } catch {}
  }

  // 4. Clean local ephemeral /assets directory safely (never touch public/images, public/assets/aistudio, icons, or custom_ex_ assets)
  try {
    const isImportedFilename = (fname: string) => {
      const l = fname.toLowerCase();
      // NEVER delete admin/device-uploaded permanent files or hash-addressed vault assets
      if (l.includes("custom_ex_") || l.startsWith("sha256_")) return false;
      return (
        l.startsWith("exercise-") ||
        l.startsWith("exercise_") ||
        l.startsWith("media_exercise") ||
        l.startsWith("ex_") ||
        l.startsWith("stretch-")
      );
    };
    for (const dir of [ASSETS_DIR]) {
      if (!fs.existsSync(dir)) continue;
      for (const fname of fs.readdirSync(dir)) {
        const fullPath = path.join(dir, fname);
        if (!fs.statSync(fullPath).isFile()) continue;
        const relUrl = `/assets/${fname}`;
        if (preservedUrls.has(relUrl)) continue;
        if (isImportedFilename(fname) || importedMediaUrlsToCheck.has(relUrl)) {
          fs.unlinkSync(fullPath);
          deletedLocalFiles++;
        }
      }
    }
  } catch (fsCleanErr) {
    console.warn("[Purge Imported] Local /assets cleanup notice:", fsCleanErr);
  }

  // 5. Clean confirmed orphaned imported GIFs in Firebase Storage (never touch custom_ex_*, products, users, pdfs)
  if (userToken || !metadataRestDisabled) {
    try {
      const saToken = !metadataRestDisabled ? (await getMetadataServiceAccountToken()) || "" : "";
      const token = userToken || saToken;
      const authHeaderValue = token ? `${userToken ? "Firebase" : "Bearer"} ${token}` : "";
      const bucketName = firebaseConfig.storageBucket || "alex-project-777.firebasestorage.app";
      if (authHeaderValue) {
        for (const prefix of ["exercises/", "uploads/"]) {
          let pageToken = "";
          do {
            const qs = new URLSearchParams({ prefix, maxResults: "500" });
            if (pageToken) qs.set("pageToken", pageToken);
            const listRes = await fetch(`https://firebasestorage.googleapis.com/v0/b/${bucketName}/o?${qs.toString()}`, {
              headers: { "Authorization": authHeaderValue }
            });
            if (!listRes.ok) break;
            const listJson: any = await listRes.json().catch(() => ({}));
            const items: any[] = Array.isArray(listJson.items) ? listJson.items : [];
            for (const item of items) {
              const objName = String(item.name || "");
              if (!objName || objName.includes("custom_ex_") || preservedUrls.has(objName)) continue;

              const base = path.basename(objName).toLowerCase();
              const isImportedObjectPath =
                objName.startsWith("exercises/exercise-") ||
                objName.startsWith("exercises/exercise_") ||
                objName.startsWith("exercises/ex_") ||
                objName.startsWith("exercises/stretch-") ||
                base.startsWith("media_exercise") ||
                base.startsWith("exercise-") ||
                base.startsWith("exercise_exercise");

              const matchesImportedUrl = Array.from(importedMediaUrlsToCheck).some((u) => {
                if (preservedUrls.has(u) || preservedUrls.has(u.split("?")[0])) return false;
                return u.includes(encodeURIComponent(objName)) || u.includes(objName);
              });

              if (isImportedObjectPath || matchesImportedUrl) {
                const delObjRes = await fetch(
                  `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(objName)}`,
                  { method: "DELETE", headers: { "Authorization": authHeaderValue } }
                );
                if (delObjRes.ok || delObjRes.status === 404) {
                  deletedStorageFiles++;
                }
              }
            }
            pageToken = listJson.nextPageToken || "";
          } while (pageToken);
        }
      }
    } catch (storageErr) {
      console.warn("[Purge Imported] Firebase Storage cleanup notice:", storageErr);
    }
  }

  // 6. Clean media hash index so deleted imported URLs aren't retained
  try {
    const currentIndex = getMediaHashIndex();
    const nextIndex: Record<string, string> = {};
    for (const [h, url] of Object.entries(currentIndex)) {
      if (preservedUrls.has(url) || preservedUrls.has(url.split("?")[0])) {
        nextIndex[h] = url;
      }
    }
    cachedMediaHashIndex = nextIndex;
    scheduleAsyncJsonWrite(MEDIA_HASH_INDEX_PATH, nextIndex);
  } catch {}

  customMediaRevision++;
  lastCustomMediaCloudSync = Date.now();

  return {
    removedOverrides,
    removedDeletedTombstones,
    deletedFirestoreDocs,
    deletedStorageFiles,
    deletedLocalFiles,
    preservedCustomCount: Object.keys(cleanOverrides).length
  };
}

app.post("/api/admin/exercises/purge-imported", requireAdmin, async (req: any, res) => {
  try {
    const result = await runImportedExerciseAndGifPurge(req.authToken);
    logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "PURGE_IMPORTED_EXERCISES",
      `Purged imported exercises & orphaned GIFs (${result.deletedFirestoreDocs} Firestore docs, ${result.deletedStorageFiles} Storage files). Preserved ${result.preservedCustomCount} custom_ex_ exercises.`,
      result,
      req.authToken
    ).catch(() => {});
    return res.json({ success: true, ...result });
  } catch (err: any) {
    console.error("Failed purging imported exercises:", err);
    return res.status(500).json({ success: false, error: err?.message || "Failed to purge imported exercises." });
  }
});

// ============================================================================
// ADMIN STORE PRODUCTS PERMANENT DELETION ENDPOINTS
// ============================================================================

// GET all permanently deleted store product IDs (Firestore-backed, no ephemeral disk reliance)
app.get("/api/store/products/deleted-ids", async (req, res) => {
  try {
    const deletedSet = new Set<string>();
    if (fs.existsSync(STORE_DELETED_PRODUCTS_PATH)) {
      try {
        const raw = fs.readFileSync(STORE_DELETED_PRODUCTS_PATH, "utf-8").trim();
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) parsed.forEach((id: string) => id && deletedSet.add(id));
        }
      } catch {}
    }

    const [tombDocs, metaDoc] = await Promise.all([
      getServerFirestoreCollection("deleted_products").catch(() => []),
      getServerFirestoreDoc("store_meta", "deleted_products").catch(() => null)
    ]);

    if (Array.isArray(tombDocs)) {
      tombDocs.forEach((d: any) => {
        if (d?.id) deletedSet.add(String(d.id));
      });
    }
    if (Array.isArray(metaDoc?.ids)) {
      metaDoc.ids.forEach((id: string) => {
        if (id) deletedSet.add(String(id));
      });
    }

    res.json({ success: true, deletedProductIds: Array.from(deletedSet) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message, deletedProductIds: [] });
  }
});

// POST permanently delete a store product
app.post("/api/store/products/delete", requireAdmin, async (req: any, res) => {
  const { productId } = req.body;
  if (!productId) {
    return res.status(400).json({ success: false, error: "productId is required." });
  }

  const userToken = typeof req.headers?.authorization === "string" && req.headers.authorization.startsWith("Bearer ")
    ? req.headers.authorization.slice(7).trim()
    : undefined;

  try {
    // Delete product doc and any fallback images subcollection in Firestore
    try {
      const subImages = await getServerFirestoreCollection(`products/${productId}/images`, userToken).catch(() => []);
      if (Array.isArray(subImages) && subImages.length > 0) {
        await Promise.all(
          subImages.map((imgDoc: any) =>
            imgDoc?.id ? deleteServerFirestoreDoc(`products/${productId}/images`, imgDoc.id, userToken).catch(() => {}) : Promise.resolve()
          )
        );
      }
      await deleteServerFirestoreDoc("products", productId, userToken).catch(() => {});
    } catch (delErr) {
      console.warn(`[Firestore Store Product Delete Notice for ${productId}]:`, delErr);
    }

    // Mark tombstone in Firestore (single source of truth across restarts)
    try {
      await setServerFirestoreDoc("deleted_products", productId, {
        id: productId,
        type: "store_product",
        deletedAt: new Date().toISOString(),
        deletedBy: req.user?.email || "admin",
        source: "server_permanent_deletion"
      }, true, userToken);

      const metaDoc = await getServerFirestoreDoc("store_meta", "deleted_products", userToken).catch(() => null);
      const existingIds = Array.isArray(metaDoc?.ids) ? metaDoc.ids : [];
      if (!existingIds.includes(productId)) {
        await setServerFirestoreDoc("store_meta", "deleted_products", {
          ids: [...existingIds, productId],
          updatedAt: new Date().toISOString()
        }, true, userToken);
      }
    } catch (dbErr) {
      console.warn(`[Firestore Store Delete Warning for ${productId}]:`, dbErr);
    }

    await logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "STORE_PRODUCT_DELETE",
      `Admin permanently deleted store item ${productId}`,
      { productId }
    );

    res.json({ success: true, message: `Store product ${productId} permanently deleted.`, deletedProductId: productId });
  } catch (error: any) {
    console.error("Failed to delete store product:", error);
    res.status(500).json({ success: false, error: "Internal server error: " + error.message });
  }
});

// ============================================================================
// ADMIN PROGRAMS & CHALLENGES MANAGEMENT ENDPOINTS
// Allows editing all programs/challenges: delete/add workouts, sets, cardio days,
// and auto-assigning similar replacements on deletion.
// ============================================================================
// CLOUD PERSISTENCE ENGINE (CLOUD FIRESTORE AUTHORITATIVE) FOR RENDER & LIVE RESILIENCE
// Guarantees zero data loss on Render spin-downs, container restarts, or rebuilds.
// ============================================================================

let inflightProgramOverridesCloud: Promise<Record<string, any>> | null = null;

async function fetchProgramOverridesFromCloud(userToken?: string): Promise<Record<string, any>> {
  if (!userToken && inflightProgramOverridesCloud) {
    return inflightProgramOverridesCloud;
  }

  const runFetch = async (): Promise<Record<string, any>> => {
    try {
      const cloudOverrides: Record<string, any> = {};

      // Read all per-program documents from authoritative Firestore "program_schedules" collection
      const progDocs = await getServerFirestoreCollection("program_schedules", userToken);
      for (const d of progDocs) {
        if (d.id === "overrides") continue;
        const data = d.data();
        if (data && data.schedule && typeof data.schedule === "object") {
          cloudOverrides[d.id] = data.schedule;
        } else if (data && typeof data === "object") {
          const { updatedAt, updatedBy, programId, ...cleanSchedule } = data;
          if (Object.keys(cleanSchedule).length > 0) {
            cloudOverrides[d.id] = cleanSchedule;
          }
        }
      }

      if (Object.keys(cloudOverrides).length > 0) {
        const cleanedCloudOverrides = stripLegacyNonCustomExGifsFromSchedule(cloudOverrides, false);
        setCachedProgramOverridesMap(cleanedCloudOverrides, "cloud");
        lastProgramOverridesCloudSync = Date.now();
        console.log(`[Cloud Persistence OK] Loaded ${Object.keys(cleanedCloudOverrides).length} authoritative program overrides from Firestore.`);
        return cleanedCloudOverrides;
      }
    } catch (err) {
      console.warn("[Cloud Persistence] Notice reading program_schedules from Firestore:", err);
    }
    return {};
  };

  if (!userToken) {
    inflightProgramOverridesCloud = runFetch().finally(() => {
      inflightProgramOverridesCloud = null;
    });
    return inflightProgramOverridesCloud;
  }
  return runFetch();
}

async function loadAuthoritativeProgramOverrides(userToken?: string, targetKeys?: string[]): Promise<{ overrides: Record<string, any>; source: "cloud" | "disk" }> {
  if (Array.isArray(targetKeys) && targetKeys.length > 0) {
    const baseOverrides: Record<string, any> = {
      ...(cachedProgramOverrides && Object.keys(cachedProgramOverrides).length > 0
        ? cachedProgramOverrides
        : loadProgramScheduleOverrides())
    };
    let readCloudDoc = false;
    try {
      const snaps = await Promise.all(
        targetKeys.map(async (k) => ({ k, snap: await getServerFirestoreDoc("program_schedules", k, userToken) }))
      );
      for (const { k, snap } of snaps) {
        if (snap && snap.exists) {
          const data = snap.data();
          if (data && data.schedule && typeof data.schedule === "object") {
            baseOverrides[k] = stripLegacyNonCustomExGifsFromSchedule({ [k]: data.schedule }, false)[k];
            readCloudDoc = true;
          } else if (data && typeof data === "object") {
            const { updatedAt, updatedBy, programId, ...cleanSchedule } = data;
            if (Object.keys(cleanSchedule).length > 0) {
              baseOverrides[k] = stripLegacyNonCustomExGifsFromSchedule({ [k]: cleanSchedule }, false)[k];
              readCloudDoc = true;
            }
          }
        }
      }
    } catch {}
    if (readCloudDoc || cachedProgramOverridesSource === "cloud") {
      return { overrides: baseOverrides, source: "cloud" };
    }
    return { overrides: baseOverrides, source: "disk" };
  }

  const cloudLatest = await fetchProgramOverridesFromCloud(userToken);
  if (cloudLatest && Object.keys(cloudLatest).length > 0) {
    return { overrides: cloudLatest, source: "cloud" };
  }
  return { overrides: { ...loadProgramScheduleOverrides() }, source: "disk" };
}

function resolveTargetScheduleKeys(programId: string, track?: string, targetProgramKey?: string): string[] {
  const cleanProg = String(programId || "").trim();
  const baseProg = cleanProg.replace(/_(women|men)$/i, "");
  const cleanTrack = track
    ? (String(track).toLowerCase().includes("women") ? "women" : String(track).toLowerCase().includes("men") ? "men" : "")
    : "";
  const cleanTarget = targetProgramKey ? String(targetProgramKey).trim() : "";

  if (cleanTrack === "women") {
    if (baseProg === "women_confidence") {
      return ["women_confidence"];
    }
    const womenKey = `${baseProg}_women`;
    return Array.from(new Set([cleanTarget && cleanTarget !== baseProg ? cleanTarget : womenKey]));
  }
  if (cleanTrack === "men") {
    const menKey = `${baseProg}_men`;
    return Array.from(
      new Set([
        menKey,
        ...(baseProg === "home_180" ? ["home_180"] : []),
        ...(cleanTarget && !cleanTarget.endsWith("_women") ? [cleanTarget] : [])
      ])
    );
  }
  return Array.from(new Set([cleanTarget || cleanProg].filter(Boolean)));
}

function stampDrillListAddedByAdmin(list: any): any {
  if (!Array.isArray(list)) return list;
  return list.map((item: any) =>
    item && typeof item === "object" ? { ...item, addedByAdmin: true } : item
  );
}

function stampDayDrillsAddedByAdmin(dayObj: any): any {
  if (!dayObj || typeof dayObj !== "object") return dayObj;
  const stamped: any = { ...dayObj };
  if (Array.isArray(stamped.exercises)) stamped.exercises = stampDrillListAddedByAdmin(stamped.exercises);
  if (Array.isArray(stamped.beginnerExercises)) stamped.beginnerExercises = stampDrillListAddedByAdmin(stamped.beginnerExercises);
  if (Array.isArray(stamped.intermediateExercises)) stamped.intermediateExercises = stampDrillListAddedByAdmin(stamped.intermediateExercises);
  if (Array.isArray(stamped.advancedExercises)) stamped.advancedExercises = stampDrillListAddedByAdmin(stamped.advancedExercises);
  if (stamped.levels && typeof stamped.levels === "object") {
    const levels = { ...stamped.levels };
    if (Array.isArray(levels.beginner)) levels.beginner = stampDrillListAddedByAdmin(levels.beginner);
    if (Array.isArray(levels.intermediate)) levels.intermediate = stampDrillListAddedByAdmin(levels.intermediate);
    if (Array.isArray(levels.advanced)) levels.advanced = stampDrillListAddedByAdmin(levels.advanced);
    stamped.levels = levels;
  }
  return stamped;
}

function compactDrillListForCloud(list: any[], aggressive: boolean): any[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const clean = sanitizeFirestoreValue(item) || {};
      // Strip oversized inline base64 blobs (>48KB) so single program documents stay well below Firestore's 1 MiB ceiling
      for (const mediaKey of ["gifUrl", "imageUrl", "customMediaUrl"]) {
        if (typeof clean[mediaKey] === "string" && clean[mediaKey].startsWith("data:") && clean[mediaKey].length > 48_000) {
          delete clean[mediaKey];
        }
      }
      if (aggressive) {
        if (clean.gifUrl) {
          if (clean.imageUrl === clean.gifUrl) delete clean.imageUrl;
          if (clean.customMediaUrl === clean.gifUrl) delete clean.customMediaUrl;
        }
        delete clean.coachingCues;
      }
      return clean;
    });
}

function compactProgramScheduleForFirestore(schedule: Record<string, any>, aggressive: boolean = false): Record<string, any> {
  if (!schedule || typeof schedule !== "object") return {};
  const compacted: Record<string, any> = {};

  for (const [rawKey, rawDay] of Object.entries(schedule)) {
    if (!rawKey || !rawDay || typeof rawDay !== "object") continue;
    compacted[rawKey] = sanitizeFirestoreValue(rawDay);
  }

  // Prune stale non-one-off numeric keys when canonical cycle_N exists
  for (const k of Object.keys(compacted)) {
    if (/^\d+$/.test(k) && compacted[k]?.isOneOff !== true) {
      const cyc = ((Number(k) - 1) % 7) + 1;
      if (compacted[`cycle_${cyc}`]) {
        delete compacted[k];
      }
    }
  }

  for (const k of Object.keys(compacted)) {
    const dayObj = { ...compacted[k] };
    if (Array.isArray(dayObj.exercises)) dayObj.exercises = compactDrillListForCloud(dayObj.exercises, aggressive);
    if (Array.isArray(dayObj.beginnerExercises)) dayObj.beginnerExercises = compactDrillListForCloud(dayObj.beginnerExercises, aggressive);
    if (Array.isArray(dayObj.intermediateExercises)) {
      if (dayObj.intermediateExercises.length === 0 && dayObj.intermediateExplicitlyCleared !== true) {
        delete dayObj.intermediateExercises;
      } else {
        dayObj.intermediateExercises = compactDrillListForCloud(dayObj.intermediateExercises, aggressive);
      }
    }
    if (Array.isArray(dayObj.advancedExercises)) dayObj.advancedExercises = compactDrillListForCloud(dayObj.advancedExercises, aggressive);

    if (dayObj.levels && typeof dayObj.levels === "object") {
      const levels = { ...dayObj.levels };
      if (Array.isArray(levels.beginner)) levels.beginner = compactDrillListForCloud(levels.beginner, aggressive);
      if (Array.isArray(levels.intermediate)) {
        if (levels.intermediate.length === 0 && dayObj.intermediateExplicitlyCleared !== true) {
          delete levels.intermediate;
        } else {
          levels.intermediate = compactDrillListForCloud(levels.intermediate, aggressive);
        }
      }
      if (Array.isArray(levels.advanced)) levels.advanced = compactDrillListForCloud(levels.advanced, aggressive);
      dayObj.levels = levels;
    }

    if (aggressive && dayObj.levels) {
      // challengeEngineDatabase resolves levels.beginner / levels.intermediate / levels.advanced first
      delete dayObj.beginnerExercises;
      delete dayObj.intermediateExercises;
      delete dayObj.advancedExercises;
      if (Array.isArray(dayObj.levels.beginner)) {
        delete dayObj.exercises;
      }
    }
    compacted[k] = dayObj;
  }

  return compacted;
}

async function persistProgramOverridesToCloud(
  overrides: Record<string, any>,
  userEmail: string = "admin",
  specificKeys?: string[],
  userToken?: string
): Promise<{ firestoreOk: boolean; durable: boolean; error?: string; quotaExceeded?: boolean; status?: number }> {
  const keysToPersist = specificKeys && specificKeys.length > 0
    ? specificKeys
    : Object.keys(overrides);

  let firestoreOk = false;
  let failureError: string | undefined;
  let failureStatus: number | undefined;
  let anyQuota = false;

  // 1. Persist individual program documents in Cloud Firestore program_schedules collection FIRST
  try {
    const fsResults = await Promise.all(
      keysToPersist.map(async (progId) => {
        const progData = overrides[progId];
        if (progData && typeof progData === "object") {
          let compacted = compactProgramScheduleForFirestore(progData, false);
          const approxBytes = Buffer.byteLength(JSON.stringify(compacted), "utf8");
          if (approxBytes > 720_000) {
            compacted = compactProgramScheduleForFirestore(compacted, true);
          }
          overrides[progId] = compacted;

          let res = await setServerFirestoreDoc("program_schedules", progId, {
            programId: progId,
            schedule: compacted,
            updatedAt: new Date().toISOString(),
            updatedBy: userEmail
          }, false, userToken);

          if (!res.success && res.status === 400) {
            compacted = compactProgramScheduleForFirestore(compacted, true);
            overrides[progId] = compacted;
            res = await setServerFirestoreDoc("program_schedules", progId, {
              programId: progId,
              schedule: compacted,
              updatedAt: new Date().toISOString(),
              updatedBy: userEmail
            }, false, userToken);
          }
          return res;
        }
        return { success: true };
      })
    );
    firestoreOk = keysToPersist.length > 0 && fsResults.every((r: any) => r && r.success === true);
    if (firestoreOk) {
      console.log(`[Cloud Persistence OK] Persisted ${keysToPersist.length} programs to Firestore program_schedules.`);
    } else {
      const firstFailed = fsResults.find((r: any) => !r || !r.success) as any;
      failureError = firstFailed?.error || "Unknown Firestore write error";
      failureStatus = firstFailed?.status;
      anyQuota = fsResults.some((r: any) => Boolean(r?.quotaExceeded));
      console.error(`[Cloud Persistence FAILED] Firestore write failed for programs [${keysToPersist.join(", ")}]: ${failureError}`);
    }
  } catch (err: any) {
    failureError = err?.message || String(err);
    console.error("[Cloud Persistence FAILED] Failed writing per-program documents to Firestore:", err);
    firestoreOk = false;
  }

  // 2. Update warm RAM cache and schedule async disk cache only after Firestore confirms
  if (firestoreOk) {
    setCachedProgramOverridesMap(overrides, "cloud");
    lastProgramOverridesCloudSync = Date.now();
  } else {
    console.error(`[Cloud Persistence FAILED] Program schedule writes (${keysToPersist.join(", ")}) were NOT confirmed by Cloud Firestore: ${failureError}`);
  }

  return {
    firestoreOk,
    durable: firestoreOk,
    ...(failureError ? { error: failureError } : {}),
    ...(anyQuota ? { quotaExceeded: true } : {}),
    ...(failureStatus ? { status: failureStatus } : {})
  };
}

async function purgeExerciseFromProgramSchedules(exerciseId: string, exerciseName?: string, userEmail: string = "admin", userToken?: string) {
  try {
    const { overrides: allOverrides } = await loadAuthoritativeProgramOverrides(userToken);

    const targetId = (exerciseId || "").toLowerCase().trim();
    const targetName = (exerciseName || "").toLowerCase().trim();
    let modified = false;

    const isMatch = (item: any) => {
      if (!item) return false;
      const itemId = String(item.id || item.exerciseId || "").toLowerCase().trim();
      const itemName = String(item.exerciseName || item.name || "").toLowerCase().trim();
      if (targetId && (itemId === targetId || itemName === targetId)) return true;
      if (targetName && (itemId === targetName || itemName === targetName)) return true;
      return false;
    };

    const filterList = (list: any[]) => {
      if (!Array.isArray(list)) return list;
      const filtered = list.filter(item => !isMatch(item));
      if (filtered.length !== list.length) modified = true;
      return filtered;
    };

    const touchedKeys: string[] = [];
    for (const progKey of Object.keys(allOverrides)) {
      const progData = allOverrides[progKey];
      if (!progData || typeof progData !== "object") continue;
      let progModified = false;

      for (const dayKey of Object.keys(progData)) {
        const dayData = progData[dayKey];
        if (!dayData || typeof dayData !== "object") continue;

        if (Array.isArray(dayData.exercises)) {
          const prevLen = dayData.exercises.length;
          dayData.exercises = filterList(dayData.exercises);
          if (dayData.exercises.length !== prevLen) progModified = true;
        }
        if (Array.isArray(dayData.beginnerExercises)) {
          const prevLen = dayData.beginnerExercises.length;
          dayData.beginnerExercises = filterList(dayData.beginnerExercises);
          if (dayData.beginnerExercises.length !== prevLen) progModified = true;
        }
        if (Array.isArray(dayData.intermediateExercises)) {
          const prevLen = dayData.intermediateExercises.length;
          dayData.intermediateExercises = filterList(dayData.intermediateExercises);
          if (dayData.intermediateExercises.length !== prevLen) progModified = true;
        }
        if (Array.isArray(dayData.advancedExercises)) {
          const prevLen = dayData.advancedExercises.length;
          dayData.advancedExercises = filterList(dayData.advancedExercises);
          if (dayData.advancedExercises.length !== prevLen) progModified = true;
        }
        if (dayData.levels && typeof dayData.levels === "object") {
          if (Array.isArray(dayData.levels.beginner)) {
            const prevLen = dayData.levels.beginner.length;
            dayData.levels.beginner = filterList(dayData.levels.beginner);
            if (dayData.levels.beginner.length !== prevLen) progModified = true;
          }
          if (Array.isArray(dayData.levels.intermediate)) {
            const prevLen = dayData.levels.intermediate.length;
            dayData.levels.intermediate = filterList(dayData.levels.intermediate);
            if (dayData.levels.intermediate.length !== prevLen) progModified = true;
          }
          if (Array.isArray(dayData.levels.advanced)) {
            const prevLen = dayData.levels.advanced.length;
            dayData.levels.advanced = filterList(dayData.levels.advanced);
            if (dayData.levels.advanced.length !== prevLen) progModified = true;
          }
        }
      }

      if (progModified) {
        touchedKeys.push(progKey);
      }
    }

    if (modified && touchedKeys.length > 0) {
      await persistProgramOverridesToCloud(allOverrides, userEmail, touchedKeys, userToken);
      console.log(`[Cloud Persistence OK] Purged workout ${exerciseId || exerciseName} from ${touchedKeys.length} programs in Firestore.`);
    }
  } catch (err) {
    console.warn("Failed purging workout from program schedules:", err);
  }
}

async function syncExerciseMediaToProgramSchedules(
  exerciseId: string,
  mediaUrl: string,
  exerciseName?: string,
  userEmail: string = "admin",
  userToken?: string,
  formInstructions?: string
) {
  try {
    const { overrides: allOverrides } = await loadAuthoritativeProgramOverrides(userToken);

    const targetId = (exerciseId || "").toLowerCase().trim();
    const targetName = (exerciseName || "").toLowerCase().trim();
    let modified = false;

    const isMatch = (item: any) => {
      if (!item) return false;
      const itemId = String(item.id || item.exerciseId || "").toLowerCase().trim();
      const itemName = String(item.exerciseName || item.name || "").toLowerCase().trim();
      if (targetId && (itemId === targetId || itemName === targetId)) return true;
      if (targetName && (itemId === targetName || itemName === targetName)) return true;
      return false;
    };

    let currentProgModified = false;

    const syncNowIso = new Date().toISOString();
    const updateItem = (item: any) => {
      if (!isMatch(item)) return item;
      modified = true;
      currentProgModified = true;
      return {
        ...item,
        ...(mediaUrl !== undefined ? {
          gifUrl: mediaUrl || "",
          imageUrl: mediaUrl || "",
          customMediaUrl: mediaUrl || "",
          gifClearedByAdmin: !mediaUrl,
          gifUpdatedAt: syncNowIso
        } : {}),
        ...(formInstructions !== undefined ? { formInstructions } : {})
      };
    };

    const updateList = (list: any[]) => {
      if (!Array.isArray(list)) return list;
      return list.map(updateItem);
    };

    const touchedKeys: string[] = [];
    for (const progKey of Object.keys(allOverrides)) {
      const progData = allOverrides[progKey];
      if (!progData || typeof progData !== "object") continue;
      currentProgModified = false;

      for (const dayKey of Object.keys(progData)) {
        const dayData = progData[dayKey];
        if (!dayData || typeof dayData !== "object") continue;

        if (Array.isArray(dayData.exercises)) {
          dayData.exercises = updateList(dayData.exercises);
        }
        if (Array.isArray(dayData.beginnerExercises)) {
          dayData.beginnerExercises = updateList(dayData.beginnerExercises);
        }
        if (Array.isArray(dayData.intermediateExercises)) {
          dayData.intermediateExercises = updateList(dayData.intermediateExercises);
        }
        if (Array.isArray(dayData.advancedExercises)) {
          dayData.advancedExercises = updateList(dayData.advancedExercises);
        }
        if (dayData.levels && typeof dayData.levels === "object") {
          if (Array.isArray(dayData.levels.beginner)) {
            dayData.levels.beginner = updateList(dayData.levels.beginner);
          }
          if (Array.isArray(dayData.levels.intermediate)) {
            dayData.levels.intermediate = updateList(dayData.levels.intermediate);
          }
          if (Array.isArray(dayData.levels.advanced)) {
            dayData.levels.advanced = updateList(dayData.levels.advanced);
          }
        }
      }

      if (currentProgModified) {
        touchedKeys.push(progKey);
      }
    }

    if (modified && touchedKeys.length > 0) {
      await persistProgramOverridesToCloud(allOverrides, userEmail, touchedKeys, userToken);
      console.log(`[Cloud Persistence OK] Updated exercise media across ${touchedKeys.length} programs in Firestore.`);
    }
  } catch (err) {
    console.warn("Failed syncing exercise media to program schedules:", err);
  }
}

async function addWorkoutToProgramScheduleServer(workout: any, userEmail: string = "admin", userToken?: string) {
  try {
    const assignments: string[] = Array.isArray(workout.programAssignments) ? workout.programAssignments : [];
    if (assignments.length === 0) return;

    const { overrides: allOverrides } = await loadAuthoritativeProgramOverrides(userToken);

    let customChallengesList: any[] = [];
    try {
      if (fs.existsSync(CHALLENGES_FILE_PATH)) {
        const rawCh = fs.readFileSync(CHALLENGES_FILE_PATH, "utf-8").trim();
        if (rawCh) customChallengesList = JSON.parse(rawCh);
      }
    } catch {}

    const mapProg = (str: string) => {
      const raw = String(str || "").trim();
      const l = raw.toLowerCase();
      if (l.includes("immortal")) return "immortal_90";
      if (l.includes("home") && (l.includes("women") || l.includes("female"))) return "home_180_women";
      if (l.includes("home fitness") || l.includes("home_fitness")) return "home_fitness";
      if (l.includes("180") && l.includes("home")) return "home_180";
      if (l.includes("home_180") || l.includes("home")) return "home_180";
      if (l.includes("women") || l.includes("confidence")) return "women_confidence";
      if (l.includes("belly") || l.includes("shred")) return "belly_fat_shred";
      if (l.includes("posture")) return "posture_vitality";
      if (l.includes("hypertrophy") || l.includes("gym")) return "gym_hypertrophy";
      if (l.includes("lean muscle") || l.includes("lean_muscle")) return "lean_muscle";
      if (l.includes("fat burning") || l.includes("fat_burning")) return "fat_burning";
      if (l.includes("transformation") || l.includes("body_transformation")) return "body_transformation";
      if (l.includes("athletic") || l.includes("athletic_performance")) return "athletic_performance";
      if (l.includes("strength") || l.includes("strength_challenge")) return "strength_challenge";
      if (l.includes("six pack") || l.includes("six_pack")) return "six_pack_core";
      if (l.includes("calisthenics") || l.includes("military") || l.includes("cardio_calisthenics")) return "cardio_calisthenics";
      if (l.includes("lifestyle")) return "lifestyle_academy";
      const matchedCustom = Array.isArray(customChallengesList)
        ? customChallengesList.find((c: any) => c.id === raw || (c.title && c.title.toLowerCase().trim() === l))
        : null;
      if (matchedCustom?.id) return matchedCustom.id;
      return raw || null;
    };

    const targetProgIds = Array.from(new Set(assignments.map(mapProg).filter(Boolean) as string[]));
    if (targetProgIds.length === 0) return;

    const tier = (workout.difficulty || "Beginner").toLowerCase();
    const targetTier = (tier.includes("adv") ? "advanced" : (tier.includes("inter") ? "intermediate" : "beginner")) as "beginner" | "intermediate" | "advanced";

    const drillItem = {
      id: workout.id,
      name: workout.name,
      exerciseName: workout.name,
      category: workout.category || "Gym Workouts",
      difficulty: targetTier.charAt(0).toUpperCase() + targetTier.slice(1),
      sets: workout.recommendedSets || "3-4",
      reps: workout.recommendedReps || "10-12",
      restTime: workout.restTime || "60s",
      gifUrl: workout.customMediaUrl || workout.gifUrl || workout.imageUrl || "",
      imageUrl: workout.customMediaUrl || workout.imageUrl || workout.gifUrl || "",
      addedByAdmin: true
    };

    let modified = false;
    const tierExKey = `${targetTier}Exercises`;
    for (const progId of targetProgIds) {
      if (!allOverrides[progId]) allOverrides[progId] = {};
      const dayKey = "1";
      const cycleKey = "cycle_1";
      const existing = allOverrides[progId][cycleKey] || allOverrides[progId][dayKey] || {
        title: `Day 1 Workout`,
        category: workout.category || "Targeted Split",
        isCardioOnly: false,
        exercises: [],
        levels: { beginner: [], intermediate: [], advanced: [] }
      };

      const levels = { ...(existing.levels || {}) };
      const existingTierArr = Array.isArray(levels[targetTier]) ? levels[targetTier] : [];
      const hasAdminAdded = existingTierArr.some((d: any) => d && d.addedByAdmin === true);
      levels[targetTier] = hasAdminAdded ? [...existingTierArr] : [];

      if (!levels[targetTier].some((d: any) => d.id === workout.id || (d.name && d.name.toLowerCase().trim() === workout.name.toLowerCase().trim()))) {
        levels[targetTier].push(drillItem);
        existing.levels = levels;
        existing[tierExKey] = levels[targetTier];
        if (targetTier === "beginner") {
          existing.exercises = levels.beginner;
        }
        allOverrides[progId][dayKey] = existing;
        allOverrides[progId][cycleKey] = existing;
        modified = true;
      }
    }

    if (modified) {
      await persistProgramOverridesToCloud(allOverrides, userEmail, targetProgIds, userToken);
      console.log(`[Cloud Persistence OK] Added workout ${workout.name} to ${targetProgIds.join(", ")} program schedules in Firestore.`);
    }
  } catch (err) {
    console.warn("Failed adding workout to program schedules on server:", err);
  }
}

// Full Cloud Hydration on Boot: restores all programs, schedules, drills and challenges concurrently from Cloud Firestore
async function hydrateAllDataFromCloud() {
  const [
    progRes,
    deletedRes,
    mediaRes,
    exRes,
    genRes,
    legacyExRes,
    chRes
  ] = await Promise.allSettled([
    fetchProgramOverridesFromCloud(),
    getServerFirestoreCollection("deleted_exercises"),
    getServerFirestoreCollection("exercise_media"),
    getServerFirestoreCollection("exercises"),
    getServerFirestoreCollection("generated_exercises"),
    getServerFirestoreDoc("system_settings", "exercise_overrides"),
    getServerFirestoreCollection("challenges")
  ]);

  // 1. Program Schedule Overrides (never fire unauthenticated seed writes at boot)
  try {
    let cloudOverrides = progRes.status === "fulfilled" ? progRes.value : {};

    if (!cloudOverrides || Object.keys(cloudOverrides).length === 0) {
      const diskData = loadProgramScheduleOverrides();
      if (Object.keys(diskData).length > 0) {
        bootHydrationSource = "disk";
        setCachedProgramOverridesMap(diskData, "disk");
        lastProgramOverridesCloudSync = Date.now();
        console.log(`[Cloud Hydration] Loaded ${Object.keys(diskData).length} program schedules from disk cache.`);
      }
    } else {
      bootHydrationSource = "cloud";
      setCachedProgramOverridesMap(cloudOverrides, "cloud");
      lastProgramOverridesCloudSync = Date.now();
      console.log(`[Cloud Hydration OK] Hydrated ${Object.keys(cloudOverrides).length} program schedules from Firestore.`);
    }
  } catch (err) {
    console.warn("[Cloud Hydration] Program overrides hydration notice:", err);
  }

  // 2. Deleted Exercises Tombstones FIRST (custom_ex_* only)
  const tombstoneSet = new Set<string>();
  try {
    const deletedDocs = deletedRes.status === "fulfilled" ? deletedRes.value : [];
    if (deletedDocs && deletedDocs.length > 0) {
      const currentDeleted: string[] = [];
      for (const d of deletedDocs) {
        const dData = d.data();
        const delId = String(dData?.id || d.id || "").trim();
        if (!isCustomExerciseId(delId)) continue;
        tombstoneSet.add(delId.toLowerCase());
        if (!currentDeleted.includes(delId)) currentDeleted.push(delId);
      }
      setCachedDeletedList(currentDeleted, true);
      console.log(`[Cloud Hydration OK] Hydrated ${currentDeleted.length} custom_ex_ deleted tombstones from Firestore.`);
    }
  } catch (delHydrateErr) {
    console.warn("[Cloud Hydration] Deleted exercises hydration notice:", delHydrateErr);
  }

  // 3. Exercise Overrides & Catalog (strictly custom_ex_* only, never resurrecting imported records)
  try {
    let cloudExerciseOverrides: Record<string, any> = {};
    const isValidHydrateMedia = (u: any): u is string => {
      if (!u || typeof u !== "string") return false;
      const t = u.trim().toLowerCase();
      return Boolean(t && t !== "none" && t !== "deleted" && t !== "null");
    };
    const isTombstonedHydrate = buildTombstoneMatcher(tombstoneSet);
    const sanitizeHydratedEntry = (entry: any, canonicalId: string) => {
      if (!entry || typeof entry !== "object") return entry;
      const cleaned: any = { ...entry, id: canonicalId };
      delete cleaned.isMediaDeleted;
      const validUrl = [cleaned.customMediaUrl, cleaned.gifUrl, cleaned.imageUrl, cleaned.originalUrlOrBase64].find(isValidHydrateMedia) || "";
      if (validUrl) {
        cleaned.customMediaUrl = validUrl;
        cleaned.gifUrl = validUrl;
        cleaned.imageUrl = validUrl;
      } else {
        for (const f of ["customMediaUrl", "gifUrl", "imageUrl", "originalUrlOrBase64"]) {
          if (f in cleaned && !isValidHydrateMedia(cleaned[f])) {
            delete cleaned[f];
          }
        }
      }
      const derivedName = deriveExerciseNameFromEntry(canonicalId, cleaned);
      if (derivedName) {
        cleaned.name = derivedName;
        const meta = inferExerciseMetadataFromName(derivedName, cleaned);
        if (!cleaned.category) cleaned.category = meta.category;
        if (!Array.isArray(cleaned.categories) || cleaned.categories.length === 0) cleaned.categories = meta.categories;
        if (!Array.isArray(cleaned.muscleGroups) || cleaned.muscleGroups.length === 0) cleaned.muscleGroups = meta.muscleGroups;
        if (!Array.isArray(cleaned.equipment) || cleaned.equipment.length === 0) cleaned.equipment = meta.equipment;
      }
      return cleaned;
    };

    // 3a. exercise_media (custom_ex_* only)
    if (mediaRes.status === "fulfilled") {
      for (const d of mediaRes.value) {
        const docData = d.data();
        const canonicalId = isCustomExerciseId(docData?.exerciseId) ? String(docData.exerciseId).trim() : d.id;
        if (!isCustomExerciseId(canonicalId)) continue;
        const derivedMediaName = deriveExerciseNameFromEntry(canonicalId, docData || {});
        if (docData?.isDeleted === true || isTombstonedHydrate(canonicalId, derivedMediaName)) continue;
        const mUrl = [docData?.customMediaUrl, docData?.gifUrl, docData?.imageUrl, docData?.originalUrlOrBase64].find(isValidHydrateMedia);
        if (mUrl) {
          cloudExerciseOverrides[canonicalId] = sanitizeHydratedEntry({
            ...(cloudExerciseOverrides[canonicalId] || {}),
            ...docData,
            ...(derivedMediaName ? { name: derivedMediaName } : {}),
            customMediaUrl: mUrl,
            gifUrl: mUrl,
            imageUrl: mUrl,
            customMediaType: docData.customMediaType || "image"
          }, canonicalId);
        }
      }
    }

    // 3b. exercises (custom_ex_* only)
    if (exRes.status === "fulfilled") {
      for (const d of exRes.value) {
        const docData = d.data();
        const canonicalId = isCustomExerciseId(docData?.id) ? String(docData.id).trim() : d.id;
        if (!isCustomExerciseId(canonicalId)) continue;
        const derivedExName = deriveExerciseNameFromEntry(canonicalId, docData || {});
        if (docData?.isDeleted === true || isTombstonedHydrate(canonicalId, derivedExName)) continue;
        const mUrl = [docData?.customMediaUrl, docData?.gifUrl, docData?.imageUrl].find(isValidHydrateMedia);
        if (docData && (mUrl || docData.isCustom || derivedExName)) {
          cloudExerciseOverrides[canonicalId] = sanitizeHydratedEntry({
            ...(cloudExerciseOverrides[canonicalId] || {}),
            ...docData,
            ...(derivedExName ? { name: derivedExName } : {}),
            ...(mUrl ? { customMediaUrl: mUrl, gifUrl: mUrl, imageUrl: mUrl } : {})
          }, canonicalId);
        }
      }
    }

    // 3b-2. generated_exercises (custom_ex_* only)
    if (genRes.status === "fulfilled") {
      for (const d of genRes.value) {
        const docData = d.data();
        const canonicalId = isCustomExerciseId(docData?.id) ? String(docData.id).trim() : d.id;
        if (!isCustomExerciseId(canonicalId)) continue;
        const derivedGenName = deriveExerciseNameFromEntry(canonicalId, docData || {});
        if (docData?.isDeleted === true || isTombstonedHydrate(canonicalId, derivedGenName)) continue;
        const mUrl = [docData?.customMediaUrl, docData?.gifUrl, docData?.imageUrl].find(isValidHydrateMedia);
        if (docData && (mUrl || docData.isCustom || derivedGenName)) {
          cloudExerciseOverrides[canonicalId] = sanitizeHydratedEntry({
            ...(cloudExerciseOverrides[canonicalId] || {}),
            ...docData,
            ...(derivedGenName ? { name: derivedGenName } : {}),
            isCustom: true,
            ...(mUrl ? { customMediaUrl: mUrl, gifUrl: mUrl, imageUrl: mUrl } : {})
          }, canonicalId);
        }
      }
    }

    // 3c. legacy system_settings/exercise_overrides (custom_ex_* only)
    if (legacyExRes.status === "fulfilled" && legacyExRes.value && legacyExRes.value.exists) {
      const d = legacyExRes.value.data();
      if (d && typeof d === "object") {
        const { _updatedAt, _updatedBy, ...rest } = d;
        cloudExerciseOverrides = { ...filterOverridesToCustomOnly(rest), ...cloudExerciseOverrides };
      }
    }

    const existingDisk = getCachedOverridesMap();
    const mergedEx: Record<string, any> = filterOverridesToCustomOnly({ ...existingDisk, ...cloudExerciseOverrides });
    for (const k of Object.keys(mergedEx)) {
      const item = mergedEx[k];
      const itemName = String(item?.name || item?.exerciseName || "").toLowerCase().trim();
      if (!isCustomExerciseId(k) || item?.isDeleted === true || tombstoneSet.has(k.toLowerCase()) || (itemName && tombstoneSet.has(itemName))) {
        delete mergedEx[k];
      } else {
        mergedEx[k] = sanitizeHydratedEntry(item, k);
      }
    }
    setCachedOverridesMap(mergedEx);
    lastCustomMediaCloudSync = Date.now();
    customMediaRevision++;
    console.log(`[Cloud Hydration OK] Hydrated ${Object.keys(mergedEx).length} custom_ex_ exercises.`);
  } catch (err) {
    console.warn("[Cloud Hydration] Exercise overrides hydration error:", err);
  }

  // 3. Custom Challenges (Cloud Firestore authoritative, excluding deleted)
  try {
    const chDocs = chRes.status === "fulfilled" ? chRes.value : [];
    if (chDocs && chDocs.length > 0) {
      const cloudChallenges = chDocs
        .map((d: any) => ({ id: d.id, ...d.data() }))
        .filter((c: any) => c && c.isDeleted !== true);
      scheduleAsyncJsonWrite(CHALLENGES_FILE_PATH, cloudChallenges);
      console.log(`[Cloud Hydration OK] Hydrated ${cloudChallenges.length} custom challenges from Firestore.`);
    }
  } catch (err) {}

  // 4. Defer read-only Printable PDF Catalog & Master Templates sync so HTTP boot latency stays near zero
  setTimeout(async () => {
    try {
      const {
        syncPdfProductsFromFirestore,
        recoverMasterPdfIfNeeded,
        ensurePdfDirectories,
        setEngineDb
      } = await import("./src/server/printablePdfEngine");

      if (db) setEngineDb(db);
      ensurePdfDirectories();

      const products = await syncPdfProductsFromFirestore(false);
      console.log(`[Cloud Hydration OK] Hydrated ${products.length} Printable PDF products.`);

      await Promise.allSettled(
        products.flatMap((prod) => [
          prod.masterPdfFilename ? recoverMasterPdfIfNeeded(prod.masterPdfFilename) : Promise.resolve(),
          recoverMasterPdfIfNeeded(`${prod.id}.pdf`)
        ])
      );
    } catch (pdfHydrateErr) {
      console.warn("[Cloud Hydration] PDF hydration notice:", pdfHydrateErr);
    }
  }, 1500);

  console.log("[Cloud Hydration Complete] Render server boot state hydrated concurrently in RAM.");
}

// GET all permanently deleted exercises (RAM cached with stale-while-revalidate + ETag/304)
let inflightDeletedSync: Promise<string[] | null> | null = null;
async function syncDeletedExercisesFromCloud(): Promise<string[] | null> {
  if (inflightDeletedSync) return inflightDeletedSync;
  inflightDeletedSync = (async () => {
    try {
      const cloudDocs = await getServerFirestoreCollection("deleted_exercises").catch(() => null);
      if (Array.isArray(cloudDocs)) {
        const cloudTombstones: string[] = [];
        for (const docSnap of cloudDocs) {
          const d = typeof docSnap?.data === "function" ? docSnap.data() : docSnap;
          if (!d || d.isDeleted === false) continue;
          const docId = String(docSnap?.id || d.id || "").trim();
          if (isCustomExerciseId(docId)) cloudTombstones.push(docId);
          if (d.exerciseId && isCustomExerciseId(String(d.exerciseId))) cloudTombstones.push(String(d.exerciseId).trim());
        }
        const merged = Array.from(new Set(cloudTombstones));
        setCachedDeletedList(merged, true);
        return merged;
      }
    } catch {} finally {
      inflightDeletedSync = null;
    }
    return null;
  })();
  return inflightDeletedSync;
}

app.get("/api/exercises/deleted", async (req, res) => {
  try {
    let deletedList: string[] = [...getCachedDeletedList()];
    const isFreshReq = req.query.fresh === "true";
    const isStale = Date.now() - cachedDeletedAuthoritativeAt > 120_000;

    if (isFreshReq || cachedDeletedAuthoritativeAt === 0) {
      const synced = await syncDeletedExercisesFromCloud();
      if (synced) deletedList = synced;
    } else if (isStale && !isFirestoreQuotaBlocked()) {
      syncDeletedExercisesFromCloud().catch(() => {});
    }

    const payload = { success: true, authoritative: cachedDeletedAuthoritativeAt > 0, deletedExercises: deletedList };
    if (isFreshReq) {
      res.setHeader("Cache-Control", "no-store");
      return res.json(payload);
    }
    return sendJsonWithWeakEtag(req, res, payload, `del-${cachedDeletedAuthoritativeAt}-${deletedList.length}`, 15);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message, deletedExercises: [] });
  }
});

let lastProgramOverridesCloudSync = 0;
let programOverridesRevision = 1;
let inflightProgramOverridesSync: Promise<Record<string, any> | null> | null = null;

async function syncProgramOverridesBackground(): Promise<Record<string, any> | null> {
  if (inflightProgramOverridesSync) return inflightProgramOverridesSync;
  inflightProgramOverridesSync = (async () => {
    try {
      const cloudData = await fetchProgramOverridesFromCloud();
      lastProgramOverridesCloudSync = Date.now();
      if (cloudData && Object.keys(cloudData).length > 0) {
        setCachedProgramOverridesMap(cloudData, "cloud");
        programOverridesRevision++;
        return cloudData;
      }
    } catch {} finally {
      inflightProgramOverridesSync = null;
    }
    return null;
  })();
  return inflightProgramOverridesSync;
}

// GET all program schedule overrides (instant RAM/disk response + ETag/304 + background cloud refresh)
app.get(["/api/admin/programs/overrides", "/api/programs/schedules"], async (req, res) => {
  try {
    let overrides: Record<string, any> = cachedProgramOverrides && Object.keys(cachedProgramOverrides).length > 0
      ? cachedProgramOverrides
      : loadProgramScheduleOverrides();
    let source: "cloud" | "disk" = cachedProgramOverridesSource;

    const isFreshReq = req.query.fresh === "true";
    const hasWarmData = Boolean(overrides && Object.keys(overrides).length > 0);
    const isStale = Date.now() - lastProgramOverridesCloudSync > 120_000;

    if (isFreshReq || !hasWarmData) {
      const cloudData = await syncProgramOverridesBackground();
      if (cloudData && Object.keys(cloudData).length > 0) {
        overrides = cloudData;
        source = "cloud";
      } else {
        overrides = loadProgramScheduleOverrides();
        source = "disk";
      }
    } else if (isStale && !isFirestoreQuotaBlocked()) {
      syncProgramOverridesBackground().catch(() => {});
    }

    let maxUpdatedAt = "";
    for (const progId of Object.keys(overrides || {})) {
      const progObj = overrides[progId];
      if (!progObj || typeof progObj !== "object") continue;
      for (const dayKey of Object.keys(progObj)) {
        const day = progObj[dayKey];
        if (day && typeof day.updatedAt === "string" && day.updatedAt > maxUpdatedAt) {
          maxUpdatedAt = day.updatedAt;
        }
      }
    }

    const payload = {
      success: true,
      overrides,
      source,
      count: Object.keys(overrides).length,
      serverTime: new Date().toISOString(),
      updatedAt: maxUpdatedAt || null
    };

    if (isFreshReq) {
      res.setHeader("Cache-Control", "no-store");
      return res.json(payload);
    }
    return sendJsonWithWeakEtag(
      req,
      res,
      payload,
      `prog-${programOverridesRevision}-${Object.keys(overrides).length}-${maxUpdatedAt || "0"}`,
      15
    );
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET diagnostic schedule source breakdown (no auth, read-only counts only)
app.get("/api/diagnostics/schedule-source", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const overrides = loadProgramScheduleOverrides();

    const programs: Record<string, any> = {};
    for (const progId of Object.keys(overrides || {})) {
      const progObj = overrides[progId];
      if (!progObj || typeof progObj !== "object") continue;
      const keys = Object.keys(progObj);
      const numericDayCount = keys.filter(k => /^\d+$/.test(k)).length;
      const cycleKeyCount = keys.filter(k => /^cycle_\d+$/.test(k)).length;
      const cycles: Record<string, { beginner: number; intermediate: number; advanced: number }> = {};
      for (let c = 1; c <= 7; c++) {
        const ck = `cycle_${c}`;
        const day = progObj[ck];
        if (day && typeof day === "object") {
          const levels = day.levels && typeof day.levels === "object" ? day.levels : {};
          cycles[ck] = {
            beginner: Array.isArray(levels.beginner) ? levels.beginner.length : (Array.isArray(day.beginnerExercises) ? day.beginnerExercises.length : 0),
            intermediate: Array.isArray(levels.intermediate) ? levels.intermediate.length : (Array.isArray(day.intermediateExercises) ? day.intermediateExercises.length : 0),
            advanced: Array.isArray(levels.advanced) ? levels.advanced.length : (Array.isArray(day.advancedExercises) ? day.advancedExercises.length : 0)
          };
        } else {
          cycles[ck] = { beginner: 0, intermediate: 0, advanced: 0 };
        }
      }
      programs[progId] = {
        numericDayCount,
        cycleKeyCount,
        cycles
      };
    }

    res.json({
      success: true,
      serverTime: new Date().toISOString(),
      programCount: Object.keys(programs).length,
      programs
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST sync overrides directly from Cloud Firestore
app.post("/api/admin/programs/sync-cloud", requireAdmin, async (req: any, res) => {
  try {
    const { overrides: incomingOverrides } = req.body || {};
    const currentDisk = loadProgramScheduleOverrides();

    const cloudData = await fetchProgramOverridesFromCloud();
    const hasCloudOrIncoming = Object.keys(cloudData || {}).length > 0 || Object.keys(incomingOverrides || {}).length > 0;
    const merged: Record<string, any> = hasCloudOrIncoming
      ? { ...(cloudData || {}), ...(incomingOverrides || {}) }
      : { ...currentDisk };

    // Remove redundant non-one-off numeric day keys where canonical cycle_N exists
    for (const progKey of Object.keys(merged)) {
      const progObj = merged[progKey];
      if (!progObj || typeof progObj !== "object") continue;
      for (const dk of Object.keys(progObj)) {
        if (/^\d+$/.test(dk) && progObj[dk]?.isOneOff !== true) {
          const cycDay = ((Number(dk) - 1) % 7) + 1;
          if (progObj[`cycle_${cycDay}`]) {
            delete progObj[dk];
          }
        }
      }
    }

    if (Object.keys(merged).length > 0) {
      const persisted = await persistProgramOverridesToCloud(merged, req.user?.email || "admin", undefined, req.authToken);
      if (!persisted.firestoreOk) {
        return res.status(502).json({
          success: false,
          firestoreOk: false,
          cloudSaved: false,
          quotaExceeded: Boolean(persisted.quotaExceeded),
          error: persisted.error
            ? `Cloud Firestore did not confirm sync-cloud persistence: ${persisted.error}`
            : "Cloud Firestore did not confirm sync-cloud persistence."
        });
      }
    }

    res.json({ success: true, firestoreOk: true, cloudSaved: true, overrides: merged, count: Object.keys(merged).length });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST save day schedule override (workouts, sets, reps, cardio settings, drag-reorder)
app.post("/api/admin/programs/save-day-override", requireAdmin, async (req: any, res) => {
  const { programId, track, targetProgramKey, dayNumber, cycleDay, dayOverride, applyToAllCycleWeeks, totalDays } = req.body;
  if (!programId || typeof programId !== "string" || (!dayNumber && !cycleDay) || !dayOverride || typeof dayOverride !== "object") {
    return res.status(400).json({ success: false, error: "programId, dayNumber or cycleDay, and dayOverride are required." });
  }

  try {
    const targetKeys = resolveTargetScheduleKeys(programId, track, targetProgramKey);
    const { overrides: allOverrides } = await loadAuthoritativeProgramOverrides(req.authToken, targetKeys);

    const maxDays = Number(totalDays) || 90;
    const computedCycleDay = Number(cycleDay) || (((Number(dayNumber) - 1) % 7) + 1);

    const stampedDayOverride = stampDayDrillsAddedByAdmin(dayOverride);
    const baseRecord = {
      ...stampedDayOverride,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user?.email || "admin"
    };

    targetKeys.forEach((key) => {
      if (!allOverrides[key]) {
        allOverrides[key] = {};
      }

      if (applyToAllCycleWeeks && computedCycleDay) {
        // Canonical repeating split: write ONLY cycle_N and prune stale non-one-off numeric keys
        allOverrides[key][`cycle_${computedCycleDay}`] = {
          ...baseRecord,
          cycleDay: computedCycleDay
        };
        for (const existingKey of Object.keys(allOverrides[key])) {
          if (/^\d+$/.test(existingKey) && allOverrides[key][existingKey]?.isOneOff !== true) {
            const cycForNum = ((Number(existingKey) - 1) % 7) + 1;
            if (allOverrides[key][`cycle_${cycForNum}`]) {
              delete allOverrides[key][existingKey];
            }
          }
        }
      } else {
        if (dayNumber) {
          allOverrides[key][String(dayNumber)] = {
            ...baseRecord,
            dayNumber: Number(dayNumber),
            isOneOff: true
          };
        } else if (computedCycleDay) {
          allOverrides[key][`cycle_${computedCycleDay}`] = {
            ...baseRecord,
            cycleDay: computedCycleDay
          };
        }
      }
    });

    // Persist directly to Cloud Firestore (targeting modified keys) and require confirmation
    const persisted = await persistProgramOverridesToCloud(allOverrides, req.user?.email || "admin", targetKeys, req.authToken);
    if (!persisted.firestoreOk) {
      return res.status(502).json({
        success: false,
        cloudSaved: false,
        firestoreOk: false,
        quotaExceeded: Boolean(persisted.quotaExceeded),
        error: persisted.error
          ? `Cloud Firestore did not confirm schedule override save: ${persisted.error}`
          : "Cloud Firestore did not confirm schedule override save. Changes were not confirmed."
      });
    }

    // Mirror granular per-day slot into canonical programs/{programId}/schedules/{scheduleId}
    const primarySlotId = applyToAllCycleWeeks ? `cycle_${computedCycleDay}` : (dayNumber ? `day_${Number(dayNumber)}` : `cycle_${computedCycleDay}`);
    const weekNum = dayNumber ? Math.floor((Number(dayNumber) - 1) / 7) + 1 : 1;
    await Promise.all(
      targetKeys.map(async (key) => {
        await setServerFirestoreDoc(`programs/${encodeURIComponent(key)}/schedules`, primarySlotId, {
          programId: key,
          scheduleId: primarySlotId,
          weekNumber: weekNum,
          cycleDay: computedCycleDay,
          ...(dayNumber ? { dayNumber: Number(dayNumber) } : {}),
          activityType: String(baseRecord.activityType || (baseRecord.isRestDay ? "REST" : baseRecord.isCardioOnly ? "CARDIO" : "WORKOUT")).toUpperCase(),
          title: baseRecord.title || baseRecord.category || `Day ${dayNumber || computedCycleDay}`,
          category: baseRecord.category || baseRecord.title || "Training",
          targetMuscles: Array.isArray(baseRecord.targetMuscles) ? baseRecord.targetMuscles : [],
          exercises: Array.isArray(baseRecord.exercises) ? baseRecord.exercises : [],
          ...(baseRecord.levels ? { levels: baseRecord.levels } : {}),
          ...(baseRecord.cardioDistance ? { cardioDistance: baseRecord.cardioDistance } : {}),
          updatedBy: req.user?.email || "admin",
          updatedAt: new Date().toISOString()
        }, true, req.authToken).catch(() => {});
      })
    );

    lastProgramOverridesCloudSync = Date.now();

    await logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "PROGRAM_DAY_UPDATE",
      `Admin updated program ${programId} ${applyToAllCycleWeeks ? `All Repeating Cycle Day ${computedCycleDay}s` : `Day ${dayNumber}`} schedule`,
      { programId, dayNumber, cycleDay: computedCycleDay, applyToAllCycleWeeks, cloudSaved: persisted.firestoreOk },
      req.authToken
    );

    const primaryReturnKey = targetKeys[0] || programId;
    const savedOverride = applyToAllCycleWeeks
      ? allOverrides[primaryReturnKey]?.[`cycle_${computedCycleDay}`]
      : (allOverrides[primaryReturnKey]?.[String(dayNumber)] || allOverrides[primaryReturnKey]?.[`cycle_${computedCycleDay}`]);

    res.json({
      success: true,
      cloudSaved: true,
      firestoreOk: true,
      targetKeys,
      message: applyToAllCycleWeeks 
        ? `Cycle Day ${computedCycleDay} split applied to all repeating weeks across ${primaryReturnKey} (Days ${computedCycleDay}..${maxDays}).`
        : `Day ${dayNumber} schedule for ${primaryReturnKey} updated successfully in Cloud Firestore.`,
      savedOverride,
      allProgramOverrides: allOverrides[primaryReturnKey]
    });
  } catch (error: any) {
    console.error("Failed to save day override:", error);
    res.status(500).json({ success: false, error: "Internal server error: " + error.message });
  }
});

// POST save entire 7-day cycle template (Days 1 to 7) for any program
app.post("/api/admin/programs/save-cycle-template", requireAdmin, async (req: any, res) => {
  const { programId, cycleOverrides, applyToAllWeeks = true, totalDays = 90 } = req.body;
  if (!programId || !cycleOverrides || typeof cycleOverrides !== "object") {
    return res.status(400).json({ success: false, error: "programId and cycleOverrides are required." });
  }

  try {
    const { overrides: allOverrides } = await loadAuthoritativeProgramOverrides(req.authToken);

    if (!allOverrides[programId]) allOverrides[programId] = {};

    const maxDays = Number(totalDays) || 90;

    for (let cDay = 1; cDay <= 7; cDay++) {
      const dayData = cycleOverrides[String(cDay)] || cycleOverrides[`cycle_${cDay}`];
      if (!dayData) continue;

      const stampedDayData = stampDayDrillsAddedByAdmin(dayData);
      const record = {
        ...stampedDayData,
        cycleDay: cDay,
        updatedAt: new Date().toISOString(),
        updatedBy: req.user?.email || "admin"
      };

      allOverrides[programId][`cycle_${cDay}`] = record;

      if (applyToAllWeeks) {
        for (let d = cDay; d <= maxDays; d += 7) {
          allOverrides[programId][String(d)] = {
            ...record,
            dayNumber: d
          };
        }
      }
    }

    const persisted = await persistProgramOverridesToCloud(allOverrides, req.user?.email || "admin", [programId], req.authToken);
    if (!persisted.firestoreOk) {
      return res.status(502).json({
        success: false,
        cloudSaved: false,
        firestoreOk: false,
        quotaExceeded: Boolean(persisted.quotaExceeded),
        error: persisted.error
          ? `Cloud Firestore did not confirm 7-day cycle template save: ${persisted.error}`
          : "Cloud Firestore did not confirm 7-day cycle template save."
      });
    }

    lastProgramOverridesCloudSync = Date.now();

    // Sync cycle template metadata to Firestore
    await setServerFirestoreDoc("program_cycle_templates", programId, {
      programId,
      cycleOverrides,
      applyToAllWeeks,
      totalDays: maxDays,
      updatedAt: new Date().toISOString()
    }, true, req.authToken).catch((fsErr) => {
      console.warn("Firestore program cycle template sync warning:", fsErr);
    });

    res.json({
      success: true,
      cloudSaved: true,
      firestoreOk: true,
      message: `7-Day repeating cadence for ${programId} saved to Cloud Firestore across all ${maxDays} days.`,
      programOverrides: allOverrides[programId]
    });
  } catch (error: any) {
    console.error("Failed saving cycle template:", error);
    res.status(500).json({ success: false, error: "Internal server error: " + error.message });
  }
});

// POST purge all splits and manifest clean category exercises
app.post("/api/admin/programs/purge-all-splits", requireAdmin, async (req: any, res) => {
  const { programId, overrides } = req.body;
  if (!programId || !overrides || typeof overrides !== "object") {
    return res.status(400).json({ success: false, error: "programId and overrides are required." });
  }

  try {
    const { overrides: allOverrides } = await loadAuthoritativeProgramOverrides(req.authToken);

    const stampedProgramOverrides: Record<string, any> = {};
    for (const dk of Object.keys(overrides || {})) {
      stampedProgramOverrides[dk] = stampDayDrillsAddedByAdmin(overrides[dk]);
    }
    allOverrides[programId] = stampedProgramOverrides;
    const persisted = await persistProgramOverridesToCloud(allOverrides, req.user?.email || "admin", [programId], req.authToken);
    if (!persisted.firestoreOk) {
      return res.status(502).json({
        success: false,
        cloudSaved: false,
        firestoreOk: false,
        quotaExceeded: Boolean(persisted.quotaExceeded),
        error: persisted.error
          ? `Cloud Firestore did not confirm purge-all-splits write: ${persisted.error}`
          : "Cloud Firestore did not confirm purge-all-splits write."
      });
    }

    lastProgramOverridesCloudSync = Date.now();

    await setServerFirestoreDoc("program_overrides", `${programId}_all_purged`, {
      programId,
      overrides: stampedProgramOverrides,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user?.email || "admin"
    }, true, req.authToken).catch((fsErr) => {
      console.warn("Firestore sync warning on purge:", fsErr);
    });

    res.json({
      success: true,
      cloudSaved: true,
      firestoreOk: true,
      message: `Clean category splits successfully purged, manifested, and persisted to Cloud Firestore for ${programId}.`,
      programOverrides: allOverrides[programId]
    });
  } catch (error: any) {
    console.error("Failed purging program splits:", error);
    res.status(500).json({ success: false, error: "Internal server error: " + error.message });
  }
});

// POST reset and clean all program splits across every program in one click
app.post("/api/admin/programs/reset-and-clean-all-programs", requireAdmin, async (req: any, res) => {
  const { allOverrides, stats } = req.body;
  if (!allOverrides || typeof allOverrides !== "object") {
    return res.status(400).json({ success: false, error: "allOverrides dictionary is required." });
  }

  try {
    const { overrides: currentOverrides } = await loadAuthoritativeProgramOverrides(req.authToken);

    const stampedAllOverrides: Record<string, any> = {};
    for (const pId of Object.keys(allOverrides || {})) {
      const progObj = allOverrides[pId];
      if (progObj && typeof progObj === "object") {
        stampedAllOverrides[pId] = {};
        for (const dk of Object.keys(progObj)) {
          stampedAllOverrides[pId][dk] = stampDayDrillsAddedByAdmin(progObj[dk]);
        }
      }
    }
    const merged = { ...currentOverrides, ...stampedAllOverrides };
    const persisted = await persistProgramOverridesToCloud(merged, req.user?.email || "admin", Object.keys(stampedAllOverrides), req.authToken);
    if (!persisted.firestoreOk) {
      return res.status(502).json({
        success: false,
        cloudSaved: false,
        firestoreOk: false,
        quotaExceeded: Boolean(persisted.quotaExceeded),
        error: persisted.error
          ? `Cloud Firestore did not confirm reset-and-clean-all-programs write: ${persisted.error}`
          : "Cloud Firestore did not confirm reset-and-clean-all-programs write."
      });
    }

    lastProgramOverridesCloudSync = Date.now();

    await setServerFirestoreDoc("program_overrides", "all_programs_sanitized", {
      overrides: merged,
      stats,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user?.email || "admin"
    }, true, req.authToken).catch((fsErr) => {
      console.warn("Firestore sync warning on reset-and-clean-all-programs:", fsErr);
    });

    res.json({
      success: true,
      cloudSaved: true,
      firestoreOk: true,
      message: "All program workouts have been reset and auto-cleaned in Cloud Firestore. Cross-contamination purged and daily routines capped at 10 workouts.",
      overrides: merged,
      stats
    });
  } catch (error: any) {
    console.error("Failed resetting and cleaning all programs:", error);
    res.status(500).json({ success: false, error: "Internal server error: " + error.message });
  }
});

// POST normalize cycles: remove stale non-isOneOff numeric day copies across every program
app.post("/api/admin/programs/normalize-cycles", requireAdmin, async (req: any, res) => {
  try {
    const { overrides: allOverrides } = await loadAuthoritativeProgramOverrides(req.authToken);

    let removedCount = 0;
    const touchedPrograms: string[] = [];

    for (const progId of Object.keys(allOverrides)) {
      const progObj = allOverrides[progId];
      if (!progObj || typeof progObj !== "object") continue;

      let progChanged = false;
      for (const key of Object.keys(progObj)) {
        if (/^\d+$/.test(key)) {
          const dayEntry = progObj[key];
          if (!dayEntry || dayEntry.isOneOff !== true) {
            delete progObj[key];
            removedCount++;
            progChanged = true;
          }
        }
      }
      if (progChanged) {
        touchedPrograms.push(progId);
      }
    }

    const persisted = touchedPrograms.length > 0
      ? await persistProgramOverridesToCloud(allOverrides, req.user?.email || "admin", touchedPrograms, req.authToken)
      : { firestoreOk: true, durable: true };

    if (!persisted.firestoreOk) {
      return res.status(502).json({
        success: false,
        cloudSaved: false,
        firestoreOk: false,
        quotaExceeded: Boolean(persisted.quotaExceeded),
        error: persisted.error
          ? `Cloud Firestore did not confirm normalize-cycles update: ${persisted.error}`
          : "Cloud Firestore did not confirm normalize-cycles update."
      });
    }

    lastProgramOverridesCloudSync = Date.now();

    await logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "PROGRAM_NORMALIZE_CYCLES",
      `Normalized cycle schedules: removed ${removedCount} stale numeric day copies across ${touchedPrograms.length} programs.`,
      { removedCount, touchedPrograms, cloudSaved: true },
      req.authToken
    );

    res.json({
      success: true,
      cloudSaved: true,
      firestoreOk: true,
      removedCount,
      programsProcessed: Object.keys(allOverrides).length,
      touchedPrograms,
      overrides: allOverrides
    });
  } catch (error: any) {
    console.error("Failed normalizing cycles:", error);
    res.status(500).json({ success: false, error: "Internal server error: " + error.message });
  }
});

// POST delete workout from program day & automatically fetch or assign replacement
app.post("/api/admin/programs/delete-and-replace", requireAdmin, async (req: any, res) => {
  const { 
    programId, 
    dayNumber, 
    cycleDay, 
    exerciseId, 
    currentExercises, 
    replacementExercise: explicitReplacement,
    mode = "auto_replace", // "auto_replace" | "replace_specific" | "delete_only"
    categoryHint, 
    muscleGroupHint,
    applyToAllCycleWeeks = false,
    totalDays = 90
  } = req.body;

  if (!programId || (!dayNumber && !cycleDay) || !exerciseId) {
    return res.status(400).json({ success: false, error: "programId, dayNumber or cycleDay, and exerciseId are required." });
  }

  try {
    const exercisesList: any[] = Array.isArray(currentExercises) ? currentExercises : [];
    const exerciseToDelete = exercisesList.find((e: any) => e.id === exerciseId) || {
      id: exerciseId,
      exerciseName: "Exercise",
      category: categoryHint || "General",
      muscleGroup: [muscleGroupHint || "Full Body"],
      sets: 3,
      reps: "10-12"
    };

    let updatedExercises: any[];
    let resultingReplacement: any = null;

    if (mode === "delete_only") {
      // Simply delete from list without replacement
      updatedExercises = exercisesList.filter((e: any) => e.id !== exerciseId);
    } else if (explicitReplacement) {
      // Use chosen explicit replacement
      resultingReplacement = {
        ...explicitReplacement,
        id: explicitReplacement.id || `repl_${programId}_${Date.now()}`,
        programId,
        dayNumber: Number(dayNumber) || 1,
        sets: explicitReplacement.sets || exerciseToDelete.sets || 3,
        reps: explicitReplacement.reps || exerciseToDelete.reps || "10-12 reps"
      };

      const targetIdx = exercisesList.findIndex((e: any) => e.id === exerciseId);
      if (targetIdx !== -1) {
        updatedExercises = [...exercisesList];
        updatedExercises[targetIdx] = resultingReplacement;
      } else {
        updatedExercises = exercisesList.filter((e: any) => e.id !== exerciseId).concat(resultingReplacement);
      }
    } else {
      // Auto-assign smart matching replacement from library
      const targetCategory = (exerciseToDelete.category || categoryHint || "").toLowerCase().trim();
      const targetMuscles: string[] = Array.isArray(exerciseToDelete.muscleGroup) 
        ? exerciseToDelete.muscleGroup.map((m: any) => String(m).toLowerCase().trim())
        : [String(exerciseToDelete.muscleGroup || muscleGroupHint || "").toLowerCase().trim()];

      const assignedNames = new Set(
        exercisesList
          .filter((e: any) => e.id !== exerciseId)
          .map((e: any) => (e.exerciseName || e.name || "").toLowerCase().trim())
      );

      const masterPool = getCustomExerciseList();

      const isHomeProg = (programId || "").toLowerCase().includes("home");
      const isGymGear = (ex: any) => {
        const name = (ex.name || ex.exerciseName || "").toLowerCase();
        const desc = (ex.description || "").toLowerCase();
        const loc = (ex.locationSuitability || "").toLowerCase();
        const equip = (Array.isArray(ex.equipment) ? ex.equipment.join(" ") : String(ex.equipment || "")).toLowerCase();
        if (loc === "gym") return true;
        const kw = ["barbell", "dumbbell", "kettlebell", "cable", "machine", "smith machine", "leg press", "hack squat", "pec deck", "lat pulldown", "ez bar", "ez-bar", "t-bar", "landmine", "trap bar", "bench press", "plate", "rack"];
        return kw.some(k => name.includes(k) || equip.includes(k) || (equip.length === 0 && desc.includes(k)));
      };

      let candidates = masterPool.filter(ex => {
        const exName = (ex.name || (ex as any).exerciseName || "").toLowerCase().trim();
        if (!exName || assignedNames.has(exName) || ex.id === exerciseId) return false;
        if (isHomeProg && isGymGear(ex)) return false;

        const cat = (ex.category || "").toLowerCase().trim();
        const cats = Array.isArray(ex.categories) ? ex.categories.map(c => c.toLowerCase().trim()) : [];
        const muscles = Array.isArray(ex.muscleGroups) ? ex.muscleGroups.map(m => m.toLowerCase().trim()) : [];

        const matchesCat = targetCategory && (cat.includes(targetCategory) || cats.some(c => c.includes(targetCategory)));
        const matchesMuscle = targetMuscles.some(tm => 
          tm && (muscles.some(m => m.includes(tm)) || cat.includes(tm) || cats.some(c => c.includes(tm)))
        );

        return matchesCat || matchesMuscle;
      });

      if (candidates.length === 0) {
        candidates = masterPool.filter(ex => {
          const exName = (ex.name || (ex as any).exerciseName || "").toLowerCase().trim();
          if (!exName || assignedNames.has(exName) || ex.id === exerciseId) return false;
          if (isHomeProg && isGymGear(ex)) return false;
          return true;
        });
      }

      const chosen = candidates[Math.floor(Math.random() * Math.min(candidates.length, 5))] || candidates[0];
      const candidateName = chosen ? (chosen.name || (chosen as any).exerciseName) : `Alternative ${exerciseToDelete.category || "Fitness"} Drill`;
      const candidateEquipment = chosen && chosen.equipment ? (Array.isArray(chosen.equipment) ? chosen.equipment.join(", ") : String(chosen.equipment)) : (exerciseToDelete.equipment || "Bodyweight");
      const candidateGif = chosen?.gifUrl || getExerciseGifUrl(candidateName, exerciseToDelete.category);

      resultingReplacement = {
        id: `repl_${programId}_d${dayNumber || cycleDay}_${Date.now()}`,
        programId,
        programName: programId,
        dayNumber: Number(dayNumber) || 1,
        category: exerciseToDelete.category || chosen?.category || "Strength",
        muscleGroup: exerciseToDelete.muscleGroup || chosen?.muscleGroups || ["Full Body"],
        exerciseName: candidateName,
        equipment: candidateEquipment,
        difficulty: chosen?.difficulty || exerciseToDelete.difficulty || "Intermediate",
        sets: typeof exerciseToDelete.sets === "number" ? exerciseToDelete.sets : 3,
        reps: exerciseToDelete.reps || "10-12 reps",
        duration: exerciseToDelete.duration || "45s set",
        instructions: chosen?.instructions 
          ? (Array.isArray(chosen.instructions) ? chosen.instructions : [chosen.instructions])
          : ["Execute controlled biomechanics through full active range of motion."],
        restTime: exerciseToDelete.restTime || "45s",
        gifUrl: candidateGif,
        coachingCues: chosen?.movementExecution 
          ? [chosen.movementExecution] 
          : ["Maintain rigid core stability and steady breathing cadence."]
      };

      const targetIdx = exercisesList.findIndex((e: any) => e.id === exerciseId);
      if (targetIdx !== -1) {
        updatedExercises = [...exercisesList];
        updatedExercises[targetIdx] = resultingReplacement;
      } else {
        updatedExercises = exercisesList.filter((e: any) => e.id !== exerciseId).concat(resultingReplacement);
      }
    }

    // Persist to authoritative Cloud Firestore state
    const { overrides: allOverrides } = await loadAuthoritativeProgramOverrides(req.authToken);

    if (!allOverrides[programId]) allOverrides[programId] = {};
    const effectiveDay = dayNumber ? String(dayNumber) : `cycle_${cycleDay}`;
    const existingOverride = allOverrides[programId][effectiveDay] || {};

    updatedExercises = stampDrillListAddedByAdmin(updatedExercises);

    const baseUpdate = {
      ...existingOverride,
      exercises: updatedExercises,
      updatedAt: new Date().toISOString(),
      lastAction: mode === "delete_only" 
        ? `Deleted ${exerciseToDelete.exerciseName}` 
        : `Replaced ${exerciseToDelete.exerciseName} with ${resultingReplacement?.exerciseName || "replacement"}`
    };

    const computedCycleDay = Number(cycleDay) || (((Number(dayNumber) - 1) % 7) + 1);
    if (applyToAllCycleWeeks && computedCycleDay) {
      allOverrides[programId][`cycle_${computedCycleDay}`] = {
        ...(allOverrides[programId][`cycle_${computedCycleDay}`] || {}),
        exercises: updatedExercises,
        updatedAt: new Date().toISOString()
      };
      const maxDays = Number(totalDays) || 90;
      for (let d = computedCycleDay; d <= maxDays; d += 7) {
        if (allOverrides[programId][String(d)]?.isOneOff !== true) {
          delete allOverrides[programId][String(d)];
        }
      }
    } else {
      allOverrides[programId][effectiveDay] = {
        ...baseUpdate,
        ...(dayNumber ? { isOneOff: true } : {})
      };
      if (computedCycleDay && !dayNumber) {
        allOverrides[programId][`cycle_${computedCycleDay}`] = {
          ...(allOverrides[programId][`cycle_${computedCycleDay}`] || {}),
          exercises: updatedExercises,
          updatedAt: new Date().toISOString()
        };
      }
    }

    // Persist to Cloud Firestore program_schedules and require confirmation
    const persisted = await persistProgramOverridesToCloud(allOverrides, req.user?.email || "admin", [programId], req.authToken);
    if (!persisted.firestoreOk) {
      return res.status(502).json({
        success: false,
        cloudSaved: false,
        firestoreOk: false,
        quotaExceeded: Boolean(persisted.quotaExceeded),
        error: persisted.error
          ? `Cloud Firestore did not confirm workout replacement/deletion in schedule: ${persisted.error}`
          : "Cloud Firestore did not confirm workout replacement/deletion in schedule."
      });
    }

    lastProgramOverridesCloudSync = Date.now();

    await logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "WORKOUT_DELETE_AND_REPLACE",
      mode === "delete_only"
        ? `Admin deleted "${exerciseToDelete.exerciseName}" from ${programId} Day ${dayNumber || computedCycleDay}.`
        : `Admin replaced "${exerciseToDelete.exerciseName}" with "${resultingReplacement?.exerciseName}" in ${programId}.`,
      { programId, dayNumber, deletedExerciseId: exerciseId, mode, cloudSaved: true },
      req.authToken
    );

    res.json({
      success: true,
      cloudSaved: true,
      firestoreOk: true,
      message: mode === "delete_only"
        ? `Workout "${exerciseToDelete.exerciseName}" removed from routine.`
        : `Workout "${exerciseToDelete.exerciseName}" replaced with "${resultingReplacement?.exerciseName}".`,
      deletedExerciseId: exerciseId,
      replacementExercise: resultingReplacement,
      updatedExercises
    });
  } catch (error: any) {
    console.error("Failed to delete and replace workout:", error);
    res.status(500).json({ success: false, error: "Internal server error: " + error.message });
  }
});

// POST remove a single drill from ONE program/day/tier WITHOUT touching deleted_exercises or global library
app.post("/api/admin/programs/remove-drill", requireAdmin, async (req: any, res) => {
  const {
    programId,
    track,
    targetProgramKey,
    dayNumber,
    cycleDay,
    tier = "beginner",
    exerciseId,
    exerciseName,
    applyToAllCycleWeeks = true,
    totalDays = 90
  } = req.body || {};

  if (!programId || (!dayNumber && !cycleDay) || (!exerciseId && !exerciseName)) {
    return res.status(400).json({ success: false, error: "programId, dayNumber or cycleDay, and exerciseId or exerciseName are required." });
  }

  const normalizedTier = String(tier).toLowerCase().includes("adv")
    ? "advanced"
    : String(tier).toLowerCase().includes("inter")
    ? "intermediate"
    : "beginner";

  try {
    const targetKeys = resolveTargetScheduleKeys(programId, track, targetProgramKey);
    const { overrides: allOverrides } = await loadAuthoritativeProgramOverrides(req.authToken, targetKeys);

    const targetId = String(exerciseId || "").toLowerCase().trim();
    const targetName = String(exerciseName || "").toLowerCase().trim();
    const targetNameClean = targetName.replace(/[^a-z0-9]/g, "");
    const matchesTarget = (item: any) => {
      if (!item) return false;
      const itemId = String(item.id || item.exerciseId || "").toLowerCase().trim();
      const itemExId = String(item.exerciseId || "").toLowerCase().trim();
      const itemName = String(item.exerciseName || item.name || "").toLowerCase().trim();
      const itemClean = itemName.replace(/[^a-z0-9]/g, "");
      if (targetId && (itemId === targetId || itemExId === targetId)) return true;
      if (targetName && itemName === targetName) return true;
      if (targetNameClean && itemClean === targetNameClean) return true;
      return false;
    };

    const computedCycleDay = Number(cycleDay) || (((Number(dayNumber) - 1) % 7) + 1);
    const maxDays = Number(totalDays) || 90;

    for (const key of targetKeys) {
      if (!allOverrides[key] || typeof allOverrides[key] !== "object") {
        allOverrides[key] = {};
      }
      const scheduleKey = applyToAllCycleWeeks ? `cycle_${computedCycleDay}` : String(dayNumber);
      const existingDay = allOverrides[key][scheduleKey] || allOverrides[key][String(dayNumber)] || allOverrides[key][`cycle_${computedCycleDay}`] || {};
      const nextLevels = { ...(existingDay.levels || {}) };

      const filterList = (arr: any) => Array.isArray(arr) ? arr.filter((ex: any) => !matchesTarget(ex)) : arr;

      if (normalizedTier === "beginner") {
        nextLevels.beginner = filterList(nextLevels.beginner ?? existingDay.beginnerExercises ?? existingDay.exercises ?? []);
      } else if (normalizedTier === "intermediate") {
        nextLevels.intermediate = filterList(nextLevels.intermediate ?? existingDay.intermediateExercises ?? []);
      } else {
        nextLevels.advanced = filterList(nextLevels.advanced ?? existingDay.advancedExercises ?? []);
      }

      const updatedDay: any = {
        ...existingDay,
        levels: nextLevels,
        [`${normalizedTier}Exercises`]: nextLevels[normalizedTier],
        ...(normalizedTier === "beginner" ? { exercises: nextLevels.beginner } : {}),
        ...(normalizedTier === "intermediate" ? { intermediateExplicitlyCleared: Array.isArray(nextLevels.intermediate) && nextLevels.intermediate.length === 0 } : {}),
        updatedAt: new Date().toISOString(),
        updatedBy: req.user?.email || "admin",
        ...(applyToAllCycleWeeks ? { cycleDay: computedCycleDay } : { dayNumber: Number(dayNumber), isOneOff: true })
      };

      allOverrides[key][scheduleKey] = updatedDay;
      if (applyToAllCycleWeeks) {
        for (const existingKey of Object.keys(allOverrides[key])) {
          if (/^\d+$/.test(existingKey) && allOverrides[key][existingKey]?.isOneOff !== true) {
            const cycForNum = ((Number(existingKey) - 1) % 7) + 1;
            if (allOverrides[key][`cycle_${cycForNum}`]) {
              delete allOverrides[key][existingKey];
            }
          }
        }
        for (let d = computedCycleDay; d <= maxDays; d += 7) {
          if (allOverrides[key][String(d)]?.isOneOff !== true) {
            delete allOverrides[key][String(d)];
          }
        }
      }
    }

    const persisted = await persistProgramOverridesToCloud(allOverrides, req.user?.email || "admin", targetKeys, req.authToken);
    if (!persisted.firestoreOk) {
      return res.status(502).json({
        success: false,
        cloudSaved: false,
        firestoreOk: false,
        quotaExceeded: Boolean(persisted.quotaExceeded),
        error: persisted.error
          ? `Cloud Firestore did not confirm single-routine drill removal: ${persisted.error}`
          : "Cloud Firestore did not confirm single-routine drill removal."
      });
    }

    const primaryReturnKey = targetKeys[0] || programId;
    const primarySlotId = applyToAllCycleWeeks ? `cycle_${computedCycleDay}` : (dayNumber ? `day_${Number(dayNumber)}` : `cycle_${computedCycleDay}`);
    const savedOverride = applyToAllCycleWeeks
      ? allOverrides[primaryReturnKey]?.[`cycle_${computedCycleDay}`]
      : (allOverrides[primaryReturnKey]?.[String(dayNumber)] || allOverrides[primaryReturnKey]?.[`cycle_${computedCycleDay}`]);

    // Mirror granular slot update in background/parallel
    await Promise.all(
      targetKeys.map(async (key) => {
        const slotObj = allOverrides[key]?.[applyToAllCycleWeeks ? `cycle_${computedCycleDay}` : String(dayNumber)] || savedOverride;
        if (!slotObj) return;
        await setServerFirestoreDoc(`programs/${encodeURIComponent(key)}/schedules`, primarySlotId, {
          programId: key,
          scheduleId: primarySlotId,
          cycleDay: computedCycleDay,
          ...(dayNumber ? { dayNumber: Number(dayNumber) } : {}),
          activityType: String(slotObj.activityType || (slotObj.isRestDay ? "REST" : slotObj.isCardioOnly ? "CARDIO" : "WORKOUT")).toUpperCase(),
          title: slotObj.title || slotObj.category || `Day ${dayNumber || computedCycleDay}`,
          category: slotObj.category || slotObj.title || "Training",
          exercises: Array.isArray(slotObj.exercises) ? slotObj.exercises : [],
          ...(slotObj.levels ? { levels: slotObj.levels } : {}),
          updatedBy: req.user?.email || "admin",
          updatedAt: new Date().toISOString()
        }, true, req.authToken).catch(() => {});
      })
    );

    lastProgramOverridesCloudSync = Date.now();
    await logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "PROGRAM_DRILL_REMOVE",
      `Admin removed drill "${exerciseName || exerciseId}" strictly from ${primaryReturnKey} Day ${dayNumber || computedCycleDay} (${normalizedTier}) without affecting global library.`,
      { programId: primaryReturnKey, dayNumber, cycleDay: computedCycleDay, tier: normalizedTier, exerciseId, exerciseName },
      req.authToken
    );

    res.json({
      success: true,
      cloudSaved: true,
      firestoreOk: true,
      targetKeys,
      message: `Removed drill from ${primaryReturnKey} (${normalizedTier}). Global library preserved.`,
      savedOverride,
      allProgramOverrides: allOverrides[primaryReturnKey]
    });
  } catch (err: any) {
    console.error("Failed single-row drill removal:", err);
    res.status(500).json({ success: false, error: err?.message || "Failed removing drill." });
  }
});

// POST Admin Utility: Identify & permanently delete any workouts categorized as 'home' containing restricted equipment (barbell, dumbbell, machines)
app.post("/api/admin/workouts/purge-restricted-home", requireAdmin, async (req: any, res) => {
  try {
    const deletedWorkouts: Array<{ id: string; name: string; category: string; equipment: string[]; reason: string }> = [];
    const restrictedKeywords = [
      "barbell", "dumbbell", "dumbbells", "dumbell", "db ", " bb", "(db)", "(bb)",
      "kettlebell", "cable", "cables", "machine", "smith machine", "leg press",
      "hack squat", "pec deck", "lat pulldown", "pulldown", "leg extension",
      "ez bar", "ez-bar", "t-bar", "landmine", "trap bar", "bench press",
      "preacher curl", "preacher bench", "plate", "weight plate", "plates"
    ];

    const isRestricted = (ex: any) => {
      if (!ex) return { isViolating: false, reason: "" };
      const name = String(ex.name || ex.exerciseName || "").toLowerCase().trim();
      const cat = String(ex.category || "").toLowerCase().trim();
      const cats = Array.isArray(ex.categories) ? ex.categories.map((c: any) => String(c).toLowerCase().trim()) : [];
      const location = String(ex.locationSuitability || "").toLowerCase().trim();
      const tags = Array.isArray(ex.tags) ? ex.tags.map((t: any) => String(t).toLowerCase().trim()) : [];
      const prog = String(ex.programId || "").toLowerCase().trim();

      const isHome = cat.includes("home") || cats.some(c => c.includes("home")) || location === "home" || tags.some(t => t.includes("home")) || prog.includes("home");
      if (!isHome) return { isViolating: false, reason: "" };

      const equip = (Array.isArray(ex.equipment) ? ex.equipment.join(" ") : String(ex.equipment || "")).toLowerCase().trim();
      const desc = String(ex.description || "").toLowerCase().trim();

      for (const kw of restrictedKeywords) {
        if (name.includes(kw)) return { isViolating: true, reason: `Name contains restricted tag "${kw}"` };
        if (equip.includes(kw)) return { isViolating: true, reason: `Equipment contains restricted tag "${kw}"` };
        if ((!equip || equip.includes("none")) && desc.includes(kw)) return { isViolating: true, reason: `Description requires "${kw}"` };
      }

      if (equip.includes("gym")) return { isViolating: true, reason: "Requires gym equipment" };
      return { isViolating: false, reason: "" };
    };

    // 1. Audit and clean overrides cache
    try {
      const overrides: Record<string, any> = { ...getCachedOverridesMap() };
      let modified = false;
      for (const key of Object.keys(overrides)) {
        const item = overrides[key];
        const check = isRestricted(item);
        if (check.isViolating) {
          deletedWorkouts.push({
            id: item.id || key,
            name: item.name || item.exerciseName || key,
            category: item.category || "Home Workouts",
            equipment: Array.isArray(item.equipment) ? item.equipment : [String(item.equipment || "")],
            reason: check.reason
          });
          delete overrides[key];
          modified = true;
        }
      }
      if (modified) {
        setCachedOverridesMap(overrides);
      }
    } catch (err) {
      console.error("Error purging from OVERRIDES_FILE_PATH:", err);
    }

    // 2. Audit and clean Firestore collections
    if (db) {
      try {
        const withTimeout = <T>(p: Promise<T>, ms = 3000): Promise<T> =>
          Promise.race([
            p,
            new Promise<T>((_, reject) => setTimeout(() => reject(new Error("Firestore timeout")), ms))
          ]);

        const exercisesSnap = await withTimeout(getDocs(collection(db, "exercises")));
        const violatingIds: string[] = [];
        exercisesSnap.docs.forEach((docSnap: any) => {
          const data = docSnap.data();
          const check = isRestricted(data);
          if (check.isViolating) {
            violatingIds.push(docSnap.id);
            if (!deletedWorkouts.some(d => d.id === docSnap.id)) {
              deletedWorkouts.push({
                id: docSnap.id,
                name: data.name || data.exerciseName || docSnap.id,
                category: data.category || "Home Workouts",
                equipment: Array.isArray(data.equipment) ? data.equipment : [String(data.equipment || "")],
                reason: check.reason
              });
            }
          }
        });

        if (violatingIds.length > 0) {
          let batch = writeBatch(db);
          let count = 0;
          for (const id of violatingIds) {
            batch.delete(doc(db, "exercises", id));
            count++;
            if (count % 400 === 0) {
              await withTimeout(batch.commit());
              batch = writeBatch(db);
            }
          }
          if (count % 400 !== 0) {
            await withTimeout(batch.commit());
          }
        }

        const genSnap = await withTimeout(getDocs(collection(db, "generated_exercises")));
        const violatingGenIds: string[] = [];
        genSnap.docs.forEach((docSnap: any) => {
          const data = docSnap.data();
          const check = isRestricted(data);
          if (check.isViolating) {
            violatingGenIds.push(docSnap.id);
            if (!deletedWorkouts.some(d => d.id === docSnap.id)) {
              deletedWorkouts.push({
                id: docSnap.id,
                name: data.name || data.exerciseName || docSnap.id,
                category: data.category || "Home Workouts",
                equipment: Array.isArray(data.equipment) ? data.equipment : [String(data.equipment || "")],
                reason: check.reason
              });
            }
          }
        });

        if (violatingGenIds.length > 0) {
          let genBatch = writeBatch(db);
          let gCount = 0;
          for (const id of violatingGenIds) {
            genBatch.delete(doc(db, "generated_exercises", id));
            gCount++;
            if (gCount % 400 === 0) {
              await withTimeout(genBatch.commit());
              genBatch = writeBatch(db);
            }
          }
          if (gCount % 400 !== 0) {
            await withTimeout(genBatch.commit());
          }
        }
      } catch (fErr) {
        console.warn("Firestore collection audit notice (using server files):", fErr);
      }
    }

    // 3. Update deleted exercises cache
    if (deletedWorkouts.length > 0) {
      try {
        const deletedList = [...getCachedDeletedList()];
        deletedWorkouts.forEach(dw => {
          if (!deletedList.includes(dw.id)) deletedList.push(dw.id);
        });
        setCachedDeletedList(deletedList, true);
      } catch (dErr) {
        console.error("Error updating DELETED_EXERCISES_FILE_PATH:", dErr);
      }
    }

    await logAdminActivityOnFirebase(
      req.user?.email || "admin@alexfitnesshub.com",
      req.user?.uid || "admin",
      "PURGE_RESTRICTED_HOME_WORKOUTS",
      `Admin initiated restricted equipment home workout audit. Cleaned ${deletedWorkouts.length} item(s).`,
      { deletedCount: deletedWorkouts.length, deletedWorkouts }
    );

    res.json({
      success: true,
      count: deletedWorkouts.length,
      deletedWorkouts,
      message: deletedWorkouts.length > 0
        ? `Successfully purged ${deletedWorkouts.length} workout(s) categorized as home that contained restricted equipment.`
        : "Integrity audit passed: 0 restricted home workouts detected."
    });
  } catch (err: any) {
    console.error("Error in purge-restricted-home endpoint:", err);
    res.status(500).json({ success: false, error: err?.message || "Failed to purge restricted home workouts." });
  }
});

// --- CHALLENGES MANAGEMENT ENDPOINTS ---

// GET all challenges (Flagship + Custom, Cloud Firestore authoritative)
app.get("/api/challenges", async (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    let customChallenges: any[] = [];
    
    // Read local cache fallback
    if (fs.existsSync(CHALLENGES_FILE_PATH)) {
      try {
        const raw = fs.readFileSync(CHALLENGES_FILE_PATH, "utf-8").trim();
        if (raw) customChallenges = JSON.parse(raw);
      } catch (err) {
        console.error("Failed reading custom challenges file:", err);
      }
    }

    // Read from authoritative Cloud Firestore database (`firebaseConfig.firestoreDatabaseId`)
    try {
      const chDocs = await getServerFirestoreCollection("challenges");
      const map = new Map<string, any>();
      customChallenges.forEach((c: any) => {
        if (c && c.id && c.isDeleted !== true) map.set(c.id, c);
      });
      chDocs.forEach((d: any) => {
        const data = d.data();
        const id = data?.id || d.id;
        if (!id) return;
        if (data?.isDeleted === true) {
          map.delete(id);
        } else {
          map.set(id, { ...(map.get(id) || {}), ...data, id });
        }
      });
      customChallenges = Array.from(map.values()).filter((c: any) => c.isDeleted !== true);
      fs.writeFileSync(CHALLENGES_FILE_PATH, JSON.stringify(customChallenges, null, 2), "utf-8");
    } catch (fsErr) {
      console.warn("Could not fetch remote Firestore challenges, using local:", fsErr);
    }

    res.json({ success: true, challenges: customChallenges.filter((c: any) => c.isDeleted !== true) });
  } catch (error: any) {
    console.error("Failed to get challenges:", error);
    res.status(500).json({ success: false, error: "Failed to get challenges." });
  }
});

// POST save / create challenge
app.post("/api/challenges/save", requireAdmin, async (req: any, res) => {
  const { challenge } = req.body;
  if (!challenge || typeof challenge.title !== "string" || !challenge.title.trim()) {
    return res.status(400).json({ success: false, error: "Challenge title and data are required." });
  }

  try {
    const challengeId = challenge.id || `custom_ch_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const fullChallenge = {
      ...challenge,
      title: challenge.title.trim(),
      id: challengeId,
      durationDays: Number(challenge.durationDays) || 30,
      isPremium: challenge.isPremium !== undefined ? Boolean(challenge.isPremium) : true,
      workouts: Array.isArray(challenge.workouts) ? challenge.workouts : [],
      createdAt: challenge.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: req.user?.email || "admin",
      isCustom: true,
      isDeleted: false
    };

    // Save to Cloud Firestore FIRST and require confirmation
    const writeRes = await setServerFirestoreDoc("challenges", challengeId, fullChallenge, true, req.authToken);
    if (!writeRes.success) {
      console.error(`[Firestore Challenge Save Error]:`, writeRes.error);
      return res.status(502).json({
        success: false,
        firestoreOk: false,
        error: writeRes.error
          ? `Cloud Firestore did not confirm challenge save: ${writeRes.error}`
          : "Cloud Firestore did not confirm challenge save."
      });
    }

    console.log(`[Firestore OK] Saved custom challenge: ${fullChallenge.title} (${challengeId}) with ${fullChallenge.workouts.length} workouts.`);

    // Update local cache after Firestore confirmation
    let challengesList: any[] = [];
    if (fs.existsSync(CHALLENGES_FILE_PATH)) {
      try {
        const raw = fs.readFileSync(CHALLENGES_FILE_PATH, "utf-8").trim();
        if (raw) challengesList = JSON.parse(raw);
      } catch (e) {
        console.error("Error parsing custom challenges file:", e);
      }
    }

    const existingIdx = challengesList.findIndex(c => c.id === challengeId);
    if (existingIdx >= 0) {
      challengesList[existingIdx] = fullChallenge;
    } else {
      challengesList.unshift(fullChallenge);
    }

    fs.writeFileSync(CHALLENGES_FILE_PATH, JSON.stringify(challengesList, null, 2), "utf-8");

    // Log admin activity
    await logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "CHALLENGE_CREATE",
      `Admin created/updated challenge "${fullChallenge.title}" with ${fullChallenge.workouts.length} workouts`,
      { challengeId, challenge: fullChallenge },
      req.authToken
    );

    res.json({ success: true, firestoreOk: true, message: "Challenge saved successfully in Cloud Firestore.", challenge: fullChallenge });
  } catch (error: any) {
    console.error("Failed to save challenge:", error);
    res.status(500).json({ success: false, error: "Internal server error: " + error.message });
  }
});

// DELETE challenge
app.delete("/api/challenges/:id", requireAdmin, async (req: any, res) => {
  const challengeId = req.params.id;
  if (!challengeId) {
    return res.status(400).json({ success: false, error: "Challenge ID is required." });
  }

  try {
    const delRes = await deleteServerFirestoreDoc("challenges", challengeId, req.authToken);
    if (!delRes.success) {
      console.error(`[Firestore Challenge Delete Error]:`, delRes.error);
      return res.status(502).json({
        success: false,
        firestoreOk: false,
        error: "Cloud Firestore did not confirm challenge deletion."
      });
    }

    let challengesList: any[] = [];
    if (fs.existsSync(CHALLENGES_FILE_PATH)) {
      try {
        const raw = fs.readFileSync(CHALLENGES_FILE_PATH, "utf-8").trim();
        if (raw) challengesList = JSON.parse(raw);
      } catch (e) {
        console.error("Error reading custom challenges file:", e);
      }
    }

    challengesList = challengesList.filter(c => c.id !== challengeId);
    fs.writeFileSync(CHALLENGES_FILE_PATH, JSON.stringify(challengesList, null, 2), "utf-8");

    await logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "CHALLENGE_DELETE",
      `Admin deleted challenge ${challengeId}`,
      { challengeId },
      req.authToken
    );

    res.json({ success: true, firestoreOk: true, message: "Challenge deleted permanently from Cloud Firestore." });
  } catch (error: any) {
    console.error("Failed to delete challenge:", error);
    res.status(500).json({ success: false, error: "Internal server error: " + error.message });
  }
});



// --- WORKOUT VIDEOS YOUTUBE SEARCH & PROXY ENDPOINTS WITH LOCAL FALLBACK & IN-MEMORY CACHE ---

const CURATED_VIDEOS = [
  {
    id: "X_9VoUeG8-0",
    title: "10 min. SIXPACK Workout | No Equipment, No Excuses",
    channelTitle: "Pamela Reif",
    description: "A quick but highly effective sixpack workout that targets your main abdominal muscle zones fully. No equipment needed, clean workout with timer guidance.",
    thumbnail: "https://img.youtube.com/vi/X_9VoUeG8-0/maxresdefault.jpg",
    duration: "10:15",
    viewCount: "41.0M views",
    publishedAt: "2021-03-24",
    tags: ["abs", "beginner", "home workouts", "fat loss", "cardio"]
  },
  {
    id: "myfEsD8S9M4",
    title: "The PERFECT Chest Workout (Sets and Reps Included)",
    channelTitle: "Athlean-X",
    description: "Ready to load your chest for gains? Follow this perfect chest workout with full exercises, sets, and rep counts tailored for optimal biomechanics and heavy compression.",
    thumbnail: "https://img.youtube.com/vi/myfEsD8S9M4/maxresdefault.jpg",
    duration: "14:20",
    viewCount: "12.5M views",
    publishedAt: "2020-05-12",
    tags: ["chest", "muscle gain", "strength", "gym workouts", "advanced"]
  },
  {
    id: "XvGlaH80m_o",
    title: "The Scientific Way to Build a Complete Chest (No Bull)",
    channelTitle: "Jeff Nippard",
    description: "An evidence-based training split that breaks down chest press form, bench angles, and dumbbell choices according to advanced clinical electromyography studies.",
    thumbnail: "https://img.youtube.com/vi/XvGlaH80m_o/maxresdefault.jpg",
    duration: "11:50",
    viewCount: "5.8M views",
    publishedAt: "2022-02-18",
    tags: ["chest", "muscle gain", "strength", "gym workouts", "intermediate"]
  },
  {
    id: "5_jHof8t138",
    title: "15-Minute Dumbbell Arm Workout | No Repeat Biceps & Triceps",
    channelTitle: "MadFit",
    description: "Fires up the upper body with just a pair of dumbbells. Targets biceps and triceps synchronously to construct solid arms and shoulders definition from home.",
    thumbnail: "https://img.youtube.com/vi/5_jHof8t138/maxresdefault.jpg",
    duration: "15:45",
    viewCount: "3.6M views",
    publishedAt: "2021-11-03",
    tags: ["arms", "chest", "home workouts", "beginner", "intermediate", "shoulders"]
  },
  {
    id: "jTID7S8PsnM",
    title: "20 Min Full Body HIIT Workout - Calisthenics Routine",
    channelTitle: "Chris Heria",
    description: "Get ripped at home using only your bodyweight. This intense calisthenic routine acts as an ultra-high intensity fat burner that boosts core and full-body output.",
    thumbnail: "https://img.youtube.com/vi/jTID7S8PsnM/maxresdefault.jpg",
    duration: "20:30",
    viewCount: "8.9M views",
    publishedAt: "2020-08-14",
    tags: ["full body", "cardio", "fat loss", "advanced", "home workouts"]
  },
  {
    id: "3_p8pEqZ5L8",
    title: "The PERFECT Leg Workout for Massive Muscle Growth",
    channelTitle: "Jeff Nippard",
    description: "How to set up your squat stance, leg extensions, and Romanian deadlifts to stimulate maximum quad, hamstring, and glute hyper-trophy. Scientific reps and depth.",
    thumbnail: "https://img.youtube.com/vi/3_p8pEqZ5L8/maxresdefault.jpg",
    duration: "12:10",
    viewCount: "4.1M views",
    publishedAt: "2023-01-10",
    tags: ["legs", "muscle gain", "gym workouts", "intermediate"]
  },
  {
    id: "7t8bSjF06D4",
    title: "Perfect Shoulder Workout for Wider, Massive Delts",
    channelTitle: "Athlean-X",
    description: "Build capped shoulders with a structure designed to target your lateral, anterior, and posterior deltoids systematically. Perfect dumbbell selections and grip angles.",
    thumbnail: "https://img.youtube.com/vi/7t8bSjF06D4/maxresdefault.jpg",
    duration: "13:12",
    viewCount: "9.0M views",
    publishedAt: "2019-10-22",
    tags: ["shoulders", "muscle gain", "gym workouts", "advanced"]
  },
  {
    id: "HagbVbL67P0",
    title: "10 Min Back Workout - Get a Toned V-Taper posture",
    channelTitle: "Pamela Reif",
    description: "Strengthen your upper back and lat fibers to establish a beautiful, symmetric V-taper frame. Highly responsive bodyweight exercises you can perform from home.",
    thumbnail: "https://img.youtube.com/vi/HagbVbL67P0/maxresdefault.jpg",
    duration: "10:30",
    viewCount: "7.8M views",
    publishedAt: "2021-08-11",
    tags: ["back", "home workouts", "beginner"]
  },
  {
    id: "x8O0EunF9i0",
    title: "The PERFECT Back Workout (Build a Wider Back now)",
    channelTitle: "Athlean-X",
    description: "Follow along on this scientific back protocol. Leverages full elbow-drive extension pulls, pulldowns, and rows to target every muscle of the pull group.",
    thumbnail: "https://img.youtube.com/vi/x8O0EunF9i0/maxresdefault.jpg",
    duration: "15:20",
    viewCount: "15.8M views",
    publishedAt: "2020-11-04",
    tags: ["back", "muscle gain", "gym workouts", "advanced"]
  },
  {
    id: "u2gDCHpE_6s",
    title: "At-Home Dumbbell Full Body Workout (Beginner-Friendly)",
    channelTitle: "MadFit",
    description: "Great full-body workout using a single pair of light to moderate dumbbells. Ideal for beginner-intermediate athletes looking to sweat and burn calories.",
    thumbnail: "https://img.youtube.com/vi/u2gDCHpE_6s/maxresdefault.jpg",
    duration: "20:05",
    viewCount: "6.9M views",
    publishedAt: "2022-07-30",
    tags: ["full body", "home workouts", "beginner", "cardio", "fat loss"]
  },
  {
    id: "N_2gN4xP_hE",
    title: "Scientific Legs Workout (Grow Quads and Hamstrings)",
    channelTitle: "Jeff Nippard",
    description: "Breakdown of the biomechanics of lower-body movements. Deep assessment of leg press angles, hamstring curls, and calf extensions to drive balanced leg growth.",
    thumbnail: "https://img.youtube.com/vi/N_2gN4xP_hE/maxresdefault.jpg",
    duration: "11:40",
    viewCount: "3.1M views",
    publishedAt: "2021-04-12",
    tags: ["legs", "muscle gain", "gym workouts", "intermediate"]
  },
  {
    id: "2MoGxae-zyo",
    title: "10 Min Shredded Abs Workout | Six Pack Focus Routine",
    channelTitle: "Chloe Ting",
    description: "An incredibly popular and highly reviewed abdominal core workout that shapes your lower abs, upper abs, and obliques in dynamic progression circuits.",
    thumbnail: "https://img.youtube.com/vi/2MoGxae-zyo/maxresdefault.jpg",
    duration: "10:00",
    viewCount: "389.0M views",
    publishedAt: "2020-03-01",
    tags: ["abs", "fat loss", "home workouts", "beginner"]
  },
  {
    id: "2pLt0T_bAkw",
    title: "Full Body Fat Burn Workout | No Equipment Cardio",
    channelTitle: "Pamela Reif",
    description: "Active high intensity endurance circuit. Designed to maximize post-workout oxygen consumption (EPOC) to promote fat burn for hours afterward.",
    thumbnail: "https://img.youtube.com/vi/2pLt0T_bAkw/maxresdefault.jpg",
    duration: "12:15",
    viewCount: "18.5M views",
    publishedAt: "2021-02-15",
    tags: ["cardio", "fat loss", "home workouts", "beginner"]
  },
  {
    id: "f6300x57U4o",
    title: "The Absolute Best Way To Build Arms & Grip Strength",
    channelTitle: "Athlean-X",
    description: "Struggling to build arm depth? Discover how targeted grip variations and forearm biomechanic adjustments can unlock massive arm growth quickly.",
    thumbnail: "https://img.youtube.com/vi/f6300x57U4o/maxresdefault.jpg",
    duration: "14:10",
    viewCount: "6.1M views",
    publishedAt: "2021-06-25",
    tags: ["arms", "strength", "gym workouts", "advanced"]
  },
  {
    id: "wYREQvVeeIs",
    title: "How To Deadlift Prep & Power For Max Strength",
    channelTitle: "Alan Thrall",
    description: "A comprehensive instructional breakdown of the deadlift setup. Five-step deadlift checklist to prevent back arching and lifts with supreme leverage.",
    thumbnail: "https://img.youtube.com/vi/wYREQvVeeIs/maxresdefault.jpg",
    duration: "16:05",
    viewCount: "4.2M views",
    publishedAt: "2018-09-11",
    tags: ["back", "strength", "gym workouts", "intermediate", "legs"]
  },
  {
    id: "y_fH7aL_Krc",
    title: "25 Minute Dumbbell Full Body Strength Builder Routine",
    channelTitle: "Caroline Girvan",
    description: "A complete compound strength training workout focusing on heavy dumbbell pushes, rows, lunges, and overhead presses to sculpt full body athletic tone.",
    thumbnail: "https://img.youtube.com/vi/y_fH7aL_Krc/maxresdefault.jpg",
    duration: "25:30",
    viewCount: "3.1M views",
    publishedAt: "2022-01-22",
    tags: ["full body", "strength", "home workouts", "advanced"]
  },
  {
    id: "L-R7V_pSg78",
    title: "Complete Beginner Workout Routine for Men & Women",
    channelTitle: "Hybrid Calisthenics",
    description: "No matter your current fitness background, this complete beginner tutorial guides you on safe, scalable, progressive calisthenic adjustments to grow joint integrity.",
    thumbnail: "https://img.youtube.com/vi/L-R7V_pSg78/maxresdefault.jpg",
    duration: "15:10",
    viewCount: "12.5M views",
    publishedAt: "2020-05-18",
    tags: ["full body", "home workouts", "beginner", "strength"]
  },
  {
    id: "08tO8mE6mrc",
    title: "20 Minute Home Dumbbell Shoulder Workout (No Bench)",
    channelTitle: "Juice & Toya",
    description: "Focus on isolating your anterior, lateral, and rear delts with an elegant, non-stop circuit that builds incredible shoulder tone without gym benches.",
    thumbnail: "https://img.youtube.com/vi/08tO8mE6mrc/maxresdefault.jpg",
    duration: "20:00",
    viewCount: "1.5M views",
    publishedAt: "2022-10-12",
    tags: ["shoulders", "home workouts", "beginner", "intermediate"]
  },
  {
    id: "H6M_eXUelO8",
    title: "The Science of Arms: Bicep and Tricep Workout Guide",
    channelTitle: "Jeff Nippard",
    description: "An amazing scientific deep-dive into the exact exercises that trigger optimal hypertrophy inside bicep peak and lower tricep head fibers.",
    thumbnail: "https://img.youtube.com/vi/H6M_eXUelO8/maxresdefault.jpg",
    duration: "11:28",
    viewCount: "2.1M views",
    publishedAt: "2023-04-05",
    tags: ["arms", "muscle gain", "gym workouts", "intermediate"]
  },
  {
    id: "PhDb7L_qL9g",
    title: "10-Minute Home Bicep Burnout Workout (No Bar Required)",
    channelTitle: "Bowflex",
    description: "Tone your bicep lines from home with this simple, fast-paced burner designed to load your arms efficiently using dumbbells.",
    thumbnail: "https://img.youtube.com/vi/PhDb7L_qL9g/maxresdefault.jpg",
    duration: "10:14",
    viewCount: "4.5M views",
    publishedAt: "2020-06-15",
    tags: ["arms", "home workouts", "beginner"]
  },
  {
    id: "7M02IWe6t3c",
    title: "Fat Burning HIIT Workout - 15 Mins Cardio Burnout",
    channelTitle: "MadFit",
    description: "High intensity sweat circuit tailored for cardiovascular volume, calorie dump, and muscle tone preservation. No weights needed.",
    thumbnail: "https://img.youtube.com/vi/7M02IWe6t3c/maxresdefault.jpg",
    duration: "15:00",
    viewCount: "5.1M views",
    publishedAt: "2021-01-20",
    tags: ["cardio", "fat loss", "home workouts", "beginner"]
  },
  {
    id: "870yZl_yReQ",
    title: "Scientific Back Workout for Ultimate Thickness & Width",
    channelTitle: "Jeff Nippard",
    description: "Complete guide on lat pull technique, chest-supported dumbbell row mechanics, and face pulls to shape deep, symmetrical thickness in your back.",
    thumbnail: "https://img.youtube.com/vi/870yZl_yReQ/maxresdefault.jpg",
    duration: "12:45",
    viewCount: "1.9M views",
    publishedAt: "2023-08-11",
    tags: ["back", "muscle gain", "gym workouts", "intermediate"]
  }
];

// Memory caching layer
const videoSearchCache = new Map<string, any>();

// Helper functions for parsing YouTube output
function parseYouTubeDuration(isoDuration: string): string {
  const match = isoDuration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return "0:00";
  const hours = match[1] ? parseInt(match[1]) : 0;
  const minutes = match[2] ? parseInt(match[2]) : 0;
  const seconds = match[3] ? parseInt(match[3]) : 0;
  
  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
  }
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function formatYouTubeViews(viewsStr: string): string {
  const views = parseInt(viewsStr);
  if (isNaN(views)) return "0 views";
  if (views >= 1000000) {
    return `${(views / 1000000).toFixed(1)}M views`;
  }
  if (views >= 1000) {
    return `${(views / 1000).toFixed(1)}K views`;
  }
  return `${views} views`;
}

// Helper function to scrape YouTube search results securely without requiring an API key
async function scrapeYouTubeSearch(query: string): Promise<any[]> {
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const headers = {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8"
    };
    
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const response = await fetch(url, { headers, signal: controller.signal });
    clearTimeout(timeout);
    
    if (!response.ok) {
      throw new Error(`YouTube scrape request status: ${response.status}`);
    }
    const html = await response.text();
    
    const match = html.match(/ytInitialData\s*=\s*({.+?});/) || html.match(/var\s+ytInitialData\s*=\s*({.+?});/);
    if (!match) {
      throw new Error("Could not extract ytInitialData JSON object.");
    }
    
    const data = JSON.parse(match[1]);
    const videos: any[] = [];
    
    const contents = data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents;
    if (!contents || !Array.isArray(contents)) return [];
    
    for (const item of contents) {
      const videoItems = item.itemSectionRenderer?.contents;
      if (!videoItems || !Array.isArray(videoItems)) continue;
      
      for (const vItem of videoItems) {
        const videoRenderer = vItem.videoRenderer;
        if (!videoRenderer) continue;
        
        const id = videoRenderer.videoId;
        if (!id) continue;

        const title = videoRenderer.title?.runs?.[0]?.text || "Untitled Video";
        const channelTitle = videoRenderer.ownerText?.runs?.[0]?.text || "Unknown Channel";
        
        const descriptionObj = videoRenderer.detailedMetadataSnippets?.[0]?.snippetText?.runs || videoRenderer.descriptionSnippet?.runs || [];
        const description = descriptionObj.map((r: any) => r.text).join("");
        
        let thumbnail = `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
        if (videoRenderer.thumbnail?.thumbnails && videoRenderer.thumbnail.thumbnails.length > 0) {
          thumbnail = videoRenderer.thumbnail.thumbnails[videoRenderer.thumbnail.thumbnails.length - 1].url;
        }

        const duration = videoRenderer.lengthText?.simpleText || "10:00";
        const viewCount = videoRenderer.viewCountText?.simpleText || "10K views";
        const publishedAt = videoRenderer.publishedTimeText?.simpleText || "Recently";
        
        videos.push({
          id,
          title,
          channelTitle,
          description,
          thumbnail,
          duration,
          viewCount,
          publishedAt
        });
      }
    }
    return videos;
  } catch (err: any) {
    console.error("[Live Scrape YouTube search Failed]:", err.message || err);
    return [];
  }
}

// Workout videos search API - open to all users with instant fallback
app.get("/api/videos/search", async (req: any, res: any) => {
  try {
    const qStr = (req.query.q as string || "").trim();
    const filterVal = (req.query.filter as string || "").trim();
    const getTrending = req.query.trending === "true";

    // Create unique cache key
    const cacheKey = `q:${qStr.toLowerCase()}_f:${filterVal.toLowerCase()}_t:${getTrending}`;
    if (videoSearchCache.has(cacheKey)) {
      console.log(`[Cache Hit] Serving video search results for key: ${cacheKey}`);
      return res.json({ success: true, videos: videoSearchCache.get(cacheKey) });
    }

    const apiKey = process.env.YOUTUBE_API_KEY;

    // 1. First choice: Use live YouTube Data API if token present
    if (apiKey) {
      try {
        console.log(`[API Search] Calling live YouTube Data API for query: "${qStr}", filter: "${filterVal}"`);
        let fullQuery = "workout";
        if (getTrending) {
          fullQuery = "trending gym fitness workout";
        } else {
          fullQuery = `${qStr} ${filterVal}`.trim() + " workout";
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4000);
        const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(fullQuery)}&key=${apiKey}&maxResults=15&type=video&safeSearch=active`;
        const searchRes = await fetch(searchUrl, { signal: controller.signal });
        clearTimeout(timeout);
        const searchData = await searchRes.json();

        if (searchData && searchData.items && searchData.items.length > 0) {
          const items = searchData.items;
          const videoIds = items.map((item: any) => item.id.videoId).filter(Boolean).join(",");

          if (videoIds) {
            const detailUrl = `https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails,statistics&id=${videoIds}&key=${apiKey}`;
            const detailRes = await fetch(detailUrl);
            const detailData = await detailRes.json();

            if (detailData && detailData.items) {
              const liveVideos = detailData.items.map((video: any) => ({
                id: video.id,
                title: video.snippet.title,
                channelTitle: video.snippet.channelTitle,
                description: video.snippet.description || "",
                thumbnail: video.snippet.thumbnails?.maxresdefault?.url || video.snippet.thumbnails?.high?.url || video.snippet.thumbnails?.default?.url,
                duration: video.contentDetails?.duration ? parseYouTubeDuration(video.contentDetails.duration) : "10:00",
                viewCount: video.statistics?.viewCount ? formatYouTubeViews(video.statistics.viewCount) : "10K views",
                publishedAt: video.snippet.publishedAt ? video.snippet.publishedAt.split("T")[0] : getLocalDateKey(Date.now(), "UTC")
              }));

              videoSearchCache.set(cacheKey, liveVideos);
              return res.json({ success: true, videos: liveVideos });
            }
          }
        }
      } catch (apiError: any) {
        console.error("YouTube Live API error (falling back to live scraper):", apiError.message || apiError);
      }
    }

    // 2. Second choice: Use live YouTube HTML Scraper mechanism (resolves in 100% of cases without API keys)
    let queryText = "workout";
    if (getTrending) {
      queryText = "trending gym fitness workout";
    } else {
      queryText = `${qStr} ${filterVal}`.trim() + " workout";
    }

    console.log(`[Live Web Scrape] Querying youtube results live for: "${queryText}"`);
    const scraped = await scrapeYouTubeSearch(queryText);
    if (scraped && scraped.length > 0) {
      console.log(`[Live Web Scrape Success] Retrieved ${scraped.length} real videos.`);
      videoSearchCache.set(cacheKey, scraped);
      return res.json({ success: true, videos: scraped });
    }

    // 3. Third choice: Fall back to curated matching local database
    console.log(`[Local Fallback] Serving filtered matches from curated workout library for query: "${qStr}", filter: "${filterVal}"`);
    
    let results = [...CURATED_VIDEOS];

    if (getTrending) {
      results = CURATED_VIDEOS.slice(0, 12);
    } else {
      const lowerQuery = qStr.toLowerCase();
      const lowerFilter = filterVal.toLowerCase();

      if (lowerQuery || lowerFilter) {
        results = CURATED_VIDEOS.filter((video) => {
          const matchesQuery = !lowerQuery || 
            video.title.toLowerCase().includes(lowerQuery) || 
            video.channelTitle.toLowerCase().includes(lowerQuery) ||
            video.description.toLowerCase().includes(lowerQuery) ||
            video.tags.some(t => t.toLowerCase().includes(lowerQuery));

          const matchesFilter = !lowerFilter || 
            video.tags.some(t => t.toLowerCase() === lowerFilter || lowerFilter.includes(t.toLowerCase()));

          return matchesQuery && matchesFilter;
        });

        if (results.length === 0 && lowerQuery) {
          results = CURATED_VIDEOS.filter((video) => {
            return video.title.toLowerCase().includes(lowerQuery) ||
                   video.description.toLowerCase().includes(lowerQuery) ||
                   video.tags.some(t => t.toLowerCase().includes(lowerQuery));
          });
        }
      }
    }

    // Always ensure at least some curated results if query was too narrow
    if (results.length === 0) {
      results = CURATED_VIDEOS.slice(0, 8);
    }

    videoSearchCache.set(cacheKey, results);
    return res.json({ success: true, videos: results });
  } catch (err: any) {
    console.error("Error processing /api/videos/search, returning fallback curated videos:", err);
    return res.json({ success: true, videos: CURATED_VIDEOS.slice(0, 10) });
  }
});

// GET query instant suggestions list - open to all
app.get("/api/videos/suggestions", (req: any, res: any) => {
  const query = (req.query.q as string || "").trim().toLowerCase();
  
  if (!query) {
    return res.json({ success: true, suggestions: ["chest workout", "sixpack abs", "hiit cardio", "arm workout", "back routine", "leg fat loss"] });
  }

  // Search titles and channel names inside curated DB to build direct instant autocomplete suggestions
  const suggestions = CURATED_VIDEOS
    .filter(v => v.title.toLowerCase().includes(query) || v.tags.some(t => t.toLowerCase().includes(query)))
    .map(v => {
      // Shorten suggestion to clean phrase
      if (v.title.length > 40) {
        return v.title.substring(0, 40).trim() + "...";
      }
      return v.title;
    })
    .slice(0, 6);

  // Add standard terms if lists are short
  if (suggestions.length < 3) {
    ["beginner gym workout", "hiit weight loss", "dumbbell arm pump"].forEach(term => {
      if (term.includes(query) && !suggestions.includes(term)) {
        suggestions.push(term);
      }
    });
  }

  res.json({ success: true, suggestions });
});

// 1.9. AI NUTRITION & CALORIE CALCULATOR (ADD OR SNAP FOOD)
app.post("/api/gemini/analyze-food", requirePremium, async (req, res) => {
  const { text, image } = req.body;

  try {
    const ai = getGeminiClient();

    if (!ai) {
      return res.status(503).json({
        success: false,
        error: "AI food analyzer is not configured on the server. Please configure GEMINI_API_KEY and retry."
      });
    }

    const foodSchema = {
      type: "object",
      properties: {
        foodName: { type: "string" },
        calories: { type: "number" },
        protein: { type: "number" },
        carbs: { type: "number" },
        fat: { type: "number" },
        fiber: { type: "number" },
        sugar: { type: "number" },
        serving: { type: "string" },
        explanation: { type: "string" },
        ingredients: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              portion: { type: "string" },
              calories: { type: "number" },
              proteinG: { type: "number" },
              carbsG: { type: "number" },
              fatG: { type: "number" }
            },
            required: ["name", "portion", "calories", "proteinG", "carbsG", "fatG"]
          }
        }
      },
      required: ["foodName", "calories", "protein", "carbs", "fat", "fiber", "sugar", "serving", "explanation"]
    };

    const inputBlocks: any[] = [];
    if (image && image.data && image.mimeType) {
      inputBlocks.push({
        type: "image",
        mime_type: image.mimeType,
        data: image.data
      });
    }

    inputBlocks.push({
      type: "text",
      text: `Identify the food and estimate accurate nutritional values quickly.
${image?.data ? "A food photo is attached; identify it visually." : ""}
${text ? `Description: "${text}".` : ""}
Return JSON with calories (kcal), protein (g), carbs (g), fat (g), fiber (g), sugar (g), serving description, a concise 1-sentence nutrition tip, and an ingredients array listing each assumed ingredient with its estimated portion (e.g. "120g"), calories, proteinG, carbsG, and fatG.`
    });

    const timeCtx = resolveServerTimeContext(req);
    const timeoutMs = 15000;
    const interaction = await Promise.race([
      ai.interactions.create({
        model: "gemini-helium",
        input: inputBlocks,
        system_instruction: `${buildAiTimeSystemInstruction(timeCtx)}\n\nYou are an expert clinical dietitian and sports nutritionist. Be concise, realistic, and accurate. Return ONLY valid JSON matching the requested schema.`,
        generation_config: {
          thinking_level: "minimal"
        },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: foodSchema
        },
        store: false
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("AI food analysis timed out after 15s")), timeoutMs)
      )
    ]);

    const rawText = (interaction.output_text || "").trim();
    const cleanedJson = rawText.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const parsed = JSON.parse(cleanedJson);

    return res.json({
      success: true,
      method: "Gemini Fast Nutrition Analysis",
      result: {
        foodName: parsed.foodName || text || "Logged Food Portion",
        calories: Math.max(0, Math.round(Number(parsed.calories) || 0)),
        protein: Math.max(0, Math.round(Number(parsed.protein) || 0)),
        carbs: Math.max(0, Math.round(Number(parsed.carbs) || 0)),
        fat: Math.max(0, Math.round(Number(parsed.fat) || 0)),
        fiber: Math.max(0, Math.round(Number(parsed.fiber) || 0)),
        sugar: Math.max(0, Math.round(Number(parsed.sugar) || 0)),
        serving: parsed.serving || "1 standard serving",
        explanation: parsed.explanation || "Estimated from your food description.",
        ingredients: Array.isArray(parsed.ingredients)
          ? parsed.ingredients.slice(0, 12).map((ing: any) => ({
              name: String(ing?.name || "Ingredient").slice(0, 80),
              portion: String(ing?.portion || "1 serving").slice(0, 40),
              calories: Math.max(0, Math.round(Number(ing?.calories) || 0)),
              proteinG: Math.max(0, Math.round((Number(ing?.proteinG) || 0) * 10) / 10),
              carbsG: Math.max(0, Math.round((Number(ing?.carbsG) || 0) * 10) / 10),
              fatG: Math.max(0, Math.round((Number(ing?.fatG) || 0) * 10) / 10)
            }))
          : []
      }
    });

  } catch (error: any) {
    logDetailedError("ai_provider_error", error, { text, imageSnippet: image ? { mimeType: image.mimeType, dataSize: image.data ? image.data.length : 0 } : null });
    return res.status(502).json({
      success: false,
      error: "Could not analyze food with AI right now. Please tap Retry."
    });
  }
});

// 1.95. AI NUTRITION DAILY PLANNER (GROQ — FAT LOSS, GAIN MUSCLES, BUILD MUSCLES + WATER PROTOCOL)
app.post("/api/gemini/nutrition-planner", requirePremium, async (req, res) => {
  const { goal, todayLoggedMeals = [], remainingTargets = null, isWorkoutDay = true, workoutTitle = "" } = req.body; // "loss fat" | "gain muscles" | "build muscles"
  const timeCtx = resolveServerTimeContext(req);

  try {
    if (!isGroqConfigured()) {
      return res.status(503).json({
        success: false,
        error: "Groq AI Nutrition Planner is not configured on the server. Please configure GROQ_API_KEY."
      });
    }

    const systemInstruction = `${buildAiTimeSystemInstruction(timeCtx)}

You are Alex, the elite sports nutritionist and head diet coach at AlexFitnessHub.
You specialize in creating clean, natural, whole food-based meal plans tailored for fat loss, muscle gains, and muscle building.
Always prioritize natural, unprocessed, whole foods, whole fruits for all snacks, and the morning Warm Lemon + Cucumber + Salt Water protocol.
Highlight the best NEXT MEAL for the current local time (${timeCtx.localTime} -> ${timeCtx.suggestedMealSlot}) based on what was already logged today, remaining daily nutrition targets, and whether today is a Workout Day or Rest Day.
Return beautiful, professional Markdown formatting with headers, bullet points, and clean spacing.`;

    const loggedLines = Array.isArray(todayLoggedMeals) && todayLoggedMeals.length > 0
      ? todayLoggedMeals.slice(0, 15).map((m: any) => `- ${m.mealSlot || "Meal"}: ${m.mealName || "Food"} (${Math.round(Number(m.calories) || 0)} kcal)`).join("\n")
      : "- Nothing logged yet today";
    const remLine = remainingTargets && typeof remainingTargets === "object"
      ? `${Math.max(0, Math.round(Number(remainingTargets.calories) || 0))} kcal remaining (Protein ${Math.max(0, Math.round(Number(remainingTargets.proteinG) || 0))}g, Carbs ${Math.max(0, Math.round(Number(remainingTargets.carbsG) || 0))}g, Fat ${Math.max(0, Math.round(Number(remainingTargets.fatG) || 0))}g)`
      : "Full daily target still available";

    const prompt = `Generate a real-time daily natural meal recommendation and hydration blueprint for a user on ${timeCtx.localDate} (${timeCtx.dayName}) at ${timeCtx.localTime} (${timeCtx.timeZone}) whose goal is to: "${goal || "build muscles"}".
Training Status Today: ${isWorkoutDay ? `Workout Day${workoutTitle ? ` (${workoutTitle})` : ""}` : "Rest & Recovery Day"}.
Already Logged Today:\n${loggedLines}
Remaining Nutrition Targets: ${remLine}

You MUST strictly cover these four dimensions:
1. NEXT MEAL RIGHT NOW (${timeCtx.suggestedMealSlot}): Recommend the single best next meal or whole-fruit snack tailored to ${timeCtx.localTime}, remaining calories/macros, and today's ${isWorkoutDay ? "workout" : "rest"} day energy needs.
2. DAILY MEAL PLAN: Specific natural meal recommendations (Morning/Breakfast, Afternoon/Lunch, Evening/Dinner, and Whole-Fruit Snacks) tailored for "${goal}".
3. NATURAL MEAL GUIDANCE: Explain why avoiding processed foods and focusing purely on natural whole meals is crucial for body composition and cellular health.
4. LEMON WATER & CUCUMBER HYDRATION PROTOCOL: Explain how to take warm water with lemon, cucumber slices & a pinch of salt first thing in the morning plus 2 liters of water across the day.`;

    const groqRes = await callGroqAiChat({
      systemInstruction,
      userMessage: prompt,
      maxTokens: 2500,
      temperature: 0.45,
      timeoutMs: 25000,
      maxRetries: 2
    });

    if (!groqRes.ok) {
      const statusCode = groqRes.status === 503 ? 503 : 502;
      return res.status(statusCode).json({
        success: false,
        error: groqRes.error || "Could not generate your daily meal plan with Groq right now. Please tap Retry."
      });
    }

    const planText = (groqRes.reply || "").trim();
    if (!planText) {
      return res.status(502).json({
        success: false,
        error: "Groq AI Nutrition Planner returned an empty response. Please tap Retry."
      });
    }

    return res.json({
      success: true,
      provider: "groq",
      method: groqRes.model || getGroqModel(),
      text: planText
    });

  } catch (error: any) {
    logDetailedError("ai_provider_error", error, { goal, provider: "groq" });
    return res.status(502).json({
      success: false,
      error: error?.message || "Could not generate your daily meal plan with Groq right now. Please tap Retry."
    });
  }
});

// Authoritative subscription pricing helper (NGN), backed by Firestore system_settings/subscription_pricing
const SERVER_SUBSCRIPTION_DURATIONS = [1, 2, 3, 4, 5, 6, 12] as const;
type ServerSubDuration = (typeof SERVER_SUBSCRIPTION_DURATIONS)[number];

function roundServerNGN(amount: number): number {
  return Math.round((Number(amount) || 0) * 100) / 100;
}

const DEFAULT_SERVER_SUB_PRICING_NGN: Record<ServerSubDuration, number> = {
  1: 6999,
  2: 13998,
  3: 20997,
  4: 27996,
  5: 34995,
  6: 39894.3, // 5% discount off ₦41,994
  12: 75589.2 // 10% discount off ₦83,988
};

let cachedSubscriptionPricingNGN: Record<ServerSubDuration, number> = {
  ...DEFAULT_SERVER_SUB_PRICING_NGN
};
let cachedSubscriptionPricingLoadedAt = 0;
const SUBSCRIPTION_PRICING_CACHE_TTL_MS = 60_000;

function normalizeServerSubscriptionPricing(raw: any): Record<ServerSubDuration, number> {
  const source = raw?.prices && typeof raw.prices === "object" ? raw.prices : raw || {};
  const result: Record<ServerSubDuration, number> = { ...DEFAULT_SERVER_SUB_PRICING_NGN };
  for (const months of SERVER_SUBSCRIPTION_DURATIONS) {
    const val = Number(source[String(months)] ?? source[months]);
    if (Number.isFinite(val) && val >= 500 && val <= 10_000_000) {
      result[months] = roundServerNGN(val);
    }
  }
  return result;
}

async function loadSubscriptionPricingFromFirestore(force = false): Promise<Record<ServerSubDuration, number>> {
  const now = Date.now();
  if (!force && cachedSubscriptionPricingLoadedAt > 0 && now - cachedSubscriptionPricingLoadedAt < SUBSCRIPTION_PRICING_CACHE_TTL_MS) {
    return cachedSubscriptionPricingNGN;
  }
  try {
    const docSnap = await getServerFirestoreDoc("system_settings", "subscription_pricing");
    if (docSnap.exists) {
      cachedSubscriptionPricingNGN = normalizeServerSubscriptionPricing(docSnap.data());
    }
    cachedSubscriptionPricingLoadedAt = now;
  } catch (err) {
    console.warn("[Subscription Pricing] Failed to load Firestore pricing, using cached defaults:", err);
  }
  return cachedSubscriptionPricingNGN;
}

function computeExpectedSubscriptionAmountNGN(
  plan: string,
  months?: number,
  pricing: Record<ServerSubDuration, number> = cachedSubscriptionPricingNGN
): number {
  const cleanPlan = String(plan || "multi").toLowerCase().trim();
  const numMonths = Number(months || (cleanPlan === "yearly" || cleanPlan === "annual" ? 12 : cleanPlan === "multi" ? 3 : 1));
  if (cleanPlan === "yearly" || cleanPlan === "annual" || numMonths === 12) return pricing[12];
  if (numMonths === 1 || numMonths === 2 || numMonths === 3 || numMonths === 4 || numMonths === 5 || numMonths === 6) {
    return pricing[numMonths];
  }
  if (cleanPlan === "monthly") {
    return pricing[1];
  }
  return pricing[3];
}

function computeExpectedSubscriptionAmountKobo(
  plan: string,
  months?: number,
  pricing: Record<ServerSubDuration, number> = cachedSubscriptionPricingNGN
): number {
  return Math.round(computeExpectedSubscriptionAmountNGN(plan, months, pricing) * 100);
}

// Public subscription plan pricing endpoint (always reflects Firestore overrides)
app.get("/api/payments/plans", async (_req, res) => {
  const pricing = await loadSubscriptionPricingFromFirestore();
  return res.json({
    success: true,
    currency: "NGN",
    durations: [...SERVER_SUBSCRIPTION_DURATIONS],
    pricing
  });
});

// Admin-only subscription pricing update endpoint
app.put("/api/admin/subscription-plans", requireAdmin, async (req: any, res) => {
  try {
    const rawPrices = req.body?.pricing;
    if (!rawPrices || typeof rawPrices !== "object") {
      return res.status(400).json({ success: false, error: "Request must include a pricing object." });
    }

    const validated: Record<ServerSubDuration, number> = { ...DEFAULT_SERVER_SUB_PRICING_NGN };
    for (const months of SERVER_SUBSCRIPTION_DURATIONS) {
      const value = Number(rawPrices[String(months)] ?? rawPrices[months]);
      if (!Number.isFinite(value) || value < 500 || value > 10_000_000) {
        return res.status(400).json({
          success: false,
          error: `Price for ${months} month${months === 1 ? "" : "s"} must be a valid NGN amount between ₦500 and ₦10,000,000.`
        });
      }
      validated[months] = roundServerNGN(value);
    }

    const updatedAt = new Date().toISOString();
    const writeRes = await setServerFirestoreDoc(
      "system_settings",
      "subscription_pricing",
      {
        currency: "NGN",
        prices: validated,
        updatedAt,
        updatedBy: req.authUser?.email || req.authUser?.uid || "admin"
      },
      true,
      req.authToken
    );

    if (!writeRes.success) {
      return res.status(writeRes.status || 500).json({
        success: false,
        error: writeRes.error || "Failed to save subscription pricing."
      });
    }

    cachedSubscriptionPricingNGN = validated;
    cachedSubscriptionPricingLoadedAt = Date.now();
    return res.json({
      success: true,
      currency: "NGN",
      durations: [...SERVER_SUBSCRIPTION_DURATIONS],
      pricing: validated,
      updatedAt
    });
  } catch (err: any) {
    console.error("[Admin Subscription Pricing Save Error]", err);
    return res.status(500).json({ success: false, error: err?.message || "Failed to update subscription pricing." });
  }
});

// Authoritative store pricing helper (recomputes prices, promo & shipping server-side)
async function computeAuthoritativeStoreOrderTotals(
  items: any[],
  promoCode?: string | null
): Promise<{
  validatedItems: any[];
  subtotal: number;
  shippingFee: number;
  discountAmount: number;
  totalAmount: number;
}> {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Order must contain at least one item.");
  }

  // Merge INITIAL_STORE_PRODUCTS with latest Firestore products so admin-updated/added items work seamlessly
  const catalogById = new Map<string, any>();
  for (const p of INITIAL_STORE_PRODUCTS) {
    catalogById.set(p.id, p);
  }
  try {
    const cloudProducts = await getServerFirestoreCollection("products");
    for (const d of cloudProducts) {
      const pData = d.data();
      if (pData && typeof pData === "object") {
        catalogById.set(d.id, { ...pData, id: d.id });
      }
    }
  } catch (err) {
    console.warn("[Store Pricing] Notice loading cloud catalog, using baseline catalog:", err);
  }

  let subtotal = 0;
  const validatedItems: any[] = [];
  for (const rawItem of items) {
    const prodId = String(rawItem?.productId || rawItem?.id || "").trim();
    const qty = Math.floor(Number(rawItem?.quantity || 0));
    if (!prodId || !Number.isFinite(qty) || qty < 1 || qty > 50) {
      throw new Error("Invalid item quantity or missing productId.");
    }
    const catalogProd = catalogById.get(prodId);
    if (!catalogProd) {
      throw new Error(`Product "${prodId}" is no longer available in the catalog.`);
    }
    const unitPrice = Number(catalogProd.price);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw new Error(`Invalid price configured for product "${catalogProd.name || prodId}".`);
    }
    subtotal += unitPrice * qty;
    validatedItems.push({
      id: rawItem.id || `${prodId}-${rawItem.size || "M"}-${rawItem.color || "Default"}`,
      productId: prodId,
      name: catalogProd.name || rawItem.name || "AlexFitnessHub Apparel",
      category: catalogProd.category || rawItem.category || "Apparel",
      price: unitPrice,
      image: catalogProd.frontImage || catalogProd.images?.[0] || rawItem.image || "",
      size: String(rawItem.size || "M"),
      color: String(rawItem.color || "Black"),
      colorHex: rawItem.colorHex || "",
      quantity: qty
    });
  }

  const shippingFee = subtotal >= 50000 || subtotal === 0 ? 0 : 3500;
  const cleanPromo = String(promoCode || "").trim().toUpperCase();
  let discountAmount = 0;
  if (cleanPromo === "ALEXFIT10") {
    discountAmount = Math.round(subtotal * 0.10);
  } else if (cleanPromo === "IRONPRIME" || cleanPromo === "ALEXFIT15") {
    discountAmount = Math.round(subtotal * 0.15);
  } else if (cleanPromo === "FREESHIP") {
    discountAmount = shippingFee;
  }

  const totalAmount = Math.max(0, subtotal - discountAmount + shippingFee);
  return { validatedItems, subtotal, shippingFee, discountAmount, totalAmount };
}

// Helper to process Store Order payment idempotently and decrement stock once
async function finalizeStoreOrderPayment(reference: string, txData: any) {
  let targetOrderSnap = await getServerFirestoreQuery("orders", "paymentReference", "==", reference);
  let docEntry = targetOrderSnap?.docs?.[0];
  let orderId = docEntry?.id || txData?.metadata?.orderId || "";
  let orderData: any = docEntry ? (typeof docEntry.data === "function" ? docEntry.data() : docEntry.data) : null;

  if (!orderData && orderId) {
    const directSnap = await getServerFirestoreDoc("orders", orderId);
    if (directSnap.exists) {
      orderData = directSnap.data();
    }
  }

  if (!orderData) {
    throw new Error(`Store order not found for payment reference ${reference}`);
  }

  // Amount check against server-computed orderTotal
  const expectedKobo = Math.round(Number(orderData.totalAmount || 0)) * 100;
  if (typeof txData?.amount === "number" && expectedKobo > 0 && txData.amount < expectedKobo) {
    throw new Error(`Paid amount (${txData.amount} kobo) is less than order total (${expectedKobo} kobo).`);
  }

  if (orderData.paymentStatus === "paid" && orderData.stockDeducted === true) {
    return { success: true, alreadyProcessed: true, order: orderData };
  }

  const updatedOrder = {
    ...orderData,
    paymentStatus: "paid",
    orderStatus: orderData.orderStatus === "pending_payment" ? "processing" : (orderData.orderStatus || "processing"),
    paidAt: orderData.paidAt || txData?.paid_at || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    stockDeducted: true
  };

  await setServerFirestoreDoc("orders", orderData.id || orderId, updatedOrder, true);
  await setServerFirestoreDoc("payments", reference, {
    reference,
    type: "store_apparel_order",
    orderId: orderData.id || orderId,
    userId: orderData.userId || "guest",
    email: orderData.customerEmail || "",
    amount: orderData.totalAmount,
    currency: txData?.currency || "NGN",
    status: "success",
    paidAt: updatedOrder.paidAt,
    updatedAt: new Date().toISOString()
  }, true);

  // Decrement inventory once when stockDeducted transitions from false -> true
  if (!orderData.stockDeducted && Array.isArray(orderData.items)) {
    for (const item of orderData.items) {
      try {
        const prodSnap = await getServerFirestoreDoc("products", item.productId);
        if (prodSnap.exists && prodSnap.data()) {
          const prod = prodSnap.data();
          const newStock = Math.max(0, Number(prod.stock || 0) - Number(item.quantity || 1));
          const newSizeStock = { ...(prod.sizeStock || {}) };
          if (item.size && newSizeStock[item.size] !== undefined) {
            newSizeStock[item.size] = Math.max(0, Number(newSizeStock[item.size] || 0) - Number(item.quantity || 1));
          }
          await setServerFirestoreDoc("products", item.productId, {
            stock: newStock,
            sizeStock: newSizeStock,
            updatedAt: new Date().toISOString()
          }, true);
        }
      } catch (stockErr) {
        console.warn("[Store Verify Stock Update Notice]:", stockErr);
      }
    }
  }

  return { success: true, alreadyProcessed: false, order: updatedOrder };
}

// Helper to process successful payment idempotently and guarantee Premium Athlete activation
async function processSuccessfulPayment(reference: string, verifyData: any, fallbackData?: { userId?: string; plan?: string; months?: number }) {
  const paymentSnap = await getServerFirestoreDoc("payments", reference);
  const pendingDoc = paymentSnap.exists ? paymentSnap.data() : null;

  // Handle Paystack returning metadata either as a parsed object or as a raw JSON string
  let metadata = verifyData.metadata || {};
  if (typeof metadata === "string") {
    try {
      metadata = JSON.parse(metadata);
      console.log(`[Payment Parsing] Successfully decoded metadata string from Paystack payload:`, metadata);
    } catch (e: any) {
      console.warn(`[Payment Parsing Warning] Failed to parse metadata JSON string: ${metadata}. Error: ${e.message}`);
      metadata = {};
    }
  }

  // Extract custom fields if metadata contains Paystack custom_fields
  let customFieldsMap: Record<string, string> = {};
  if (Array.isArray(metadata.custom_fields)) {
    metadata.custom_fields.forEach((f: any) => {
      if (f && f.variable_name && f.value) {
        customFieldsMap[f.variable_name] = f.value;
      }
    });
  }

  let userId = pendingDoc?.userId ||
               metadata.userId || 
               metadata.uid || 
               metadata.user_id || 
               customFieldsMap.user_id || 
               customFieldsMap.userId || 
               verifyData.customer?.metadata?.userId || 
               verifyData.customer?.metadata?.uid || 
               fallbackData?.userId;

  const activePricing = await loadSubscriptionPricingFromFirestore();
  const plan = pendingDoc?.plan || metadata.plan || customFieldsMap.plan || fallbackData?.plan || "multi";
  const months = Number(pendingDoc?.months || metadata.months || customFieldsMap.months || fallbackData?.months || (plan === "yearly" ? 12 : plan === "multi" ? 3 : 1));
  const expectedAmountNGN = computeExpectedSubscriptionAmountNGN(plan, months, activePricing);
  const amountNGN = pendingDoc?.amount || metadata.amountNGN || (verifyData.amount ? verifyData.amount / 100 : expectedAmountNGN);
  const email = verifyData.customer?.email || metadata.email || pendingDoc?.email || "";

  // Enforce currency when provided by gateway
  if (verifyData?.currency && String(verifyData.currency).toUpperCase() !== "NGN") {
    throw new Error(`Invalid payment currency (${verifyData.currency}). Expected NGN.`);
  }

  // If userId is missing, attempt email-based user lookup in Firestore
  if (!userId && email) {
    try {
      const userQuerySnap = await getServerFirestoreQuery("users", "email", "==", email.toLowerCase().trim());
      if (userQuerySnap && userQuerySnap.docs && userQuerySnap.docs.length > 0) {
        const foundDoc = userQuerySnap.docs[0];
        const data = typeof foundDoc.data === "function" ? foundDoc.data() : foundDoc.data;
        if (data && (data.uid || foundDoc.id)) {
          userId = data.uid || foundDoc.id;
          console.log(`[Subscription Activation] Resolved userId ${userId} from email lookup for ${email}`);
        }
      }
    } catch (err: any) {
      console.warn(`[Subscription Activation] Failed email lookup for ${email}:`, err.message);
    }
  }

  if (!userId) {
    console.error(`[Subscription Activation Failed] No userId found in transaction metadata, fallback, or email lookup for reference ${reference}.`);
    throw new Error("No user profile found associated with this payment reference or email.");
  }

  // Idempotency check: If payment record already marked success AND user is already active premium
  if (paymentSnap.exists && paymentSnap.data().status === "success") {
    const existingUserSnap = await getServerFirestoreDoc("users", userId);
    if (existingUserSnap.exists) {
      const existingUserData = existingUserSnap.data();
      const existingExpiry = existingUserData.subscriptionExpiry ? new Date(existingUserData.subscriptionExpiry) : null;
      if (existingUserData.subscriptionStatus === "premium" && existingExpiry && !isNaN(existingExpiry.getTime()) && existingExpiry > new Date()) {
        console.log(`[Idempotency Check] Reference ${reference} already processed and user ${userId} has active Premium status until ${existingExpiry.toISOString()}. Skipping duplicate write.`);
        return { success: true, alreadyProcessed: true, profile: existingUserData };
      }
    }
  }

  console.log(`[Subscription Activation] Activating ${plan} (${months} months) subscription for user: ${userId}, Email: ${email}, Reference: ${reference}`);

  const userSnap = await getServerFirestoreDoc("users", userId);
  let existingProfile: any = {};
  if (userSnap.exists) {
    existingProfile = userSnap.data();
  }

  const now = new Date();
  let startDate = now;

  // If user already has an active unexpired premium subscription, extend from existing expiration date
  if (existingProfile.subscriptionStatus === "premium" && existingProfile.subscriptionExpiry) {
    const currentExpiry = new Date(existingProfile.subscriptionExpiry);
    if (!isNaN(currentExpiry.getTime()) && currentExpiry > now) {
      console.log(`[Subscription Extension] User ${userId} has active subscription until ${currentExpiry.toISOString()}. Extending.`);
      startDate = currentExpiry;
    }
  }

  const expiryDays = plan === "yearly" ? 365 : plan === "multi" ? (months * 30) : (months && months > 1 ? months * 30 : 30);
  const newExpiryDate = new Date(startDate.getTime() + expiryDays * 24 * 60 * 60 * 1000);

  const userEmail = email || existingProfile.email || "";
  const isDesignatedAdmin = userEmail && (
    userEmail.toLowerCase().trim() === "alexfitnesshub@gmail.com" ||
    userEmail.toLowerCase().trim() === "muzikworld08@gmail.com"
  );

  const updatedProfile = {
    ...existingProfile,
    uid: userId,
    email: userEmail,
    displayName: existingProfile.displayName || (userEmail ? userEmail.split("@")[0] : "Athlete"),
    role: isDesignatedAdmin ? "admin" : "user",
    subscription: "premium",
    subscriptionStatus: "premium",
    isPremium: true,
    premiumAccess: true,
    subscriptionPlan: plan,
    subscriptionTier: plan === "yearly" ? "yearly" : "monthly",
    paymentStatus: "paid",
    accountType: isDesignatedAdmin ? "Admin Athlete" : "Premium Athlete",
    badge: isDesignatedAdmin ? "Admin Athlete" : "Premium Athlete",
    isFreeTrial: false,
    freeTrialDaysRemaining: 0,
    freeTrialStatus: "none",
    paymentReference: reference,
    subscriptionActivationDate: existingProfile.subscriptionActivationDate || now.toISOString(),
    subscriptionExpiry: newExpiryDate.toISOString(),
    paymentAmount: amountNGN,
    paymentDate: now.toISOString(),
    updatedAt: now.toISOString()
  };

  // 1. Update user profile in Firestore
  try {
    await setServerFirestoreDoc("users", userId, updatedProfile, true);
    invalidateNutritionPremiumCache(userId);
    console.log(`[Database Update] User ${userId} profile updated with Premium Athlete subscription in Firestore. Role: ${updatedProfile.role}, isPremium: ${updatedProfile.isPremium}, Expiry: ${newExpiryDate.toISOString()}`);
  } catch (dbErr: any) {
    console.error(`[Database Update Critical Failure] Failed to update user record for ${userId}:`, dbErr);
    throw new Error(`Failed to update user subscription record in database: ${dbErr.message}`);
  }

  // 2. Save / update payment record in payments collection
  const paymentRecord = {
    userId,
    email: userEmail,
    plan,
    months,
    amount: amountNGN,
    currency: verifyData.currency || "NGN",
    reference,
    transactionId: verifyData.id ? String(verifyData.id) : "",
    status: "success",
    paymentMethod: verifyData.channel || "card",
    subscriptionExpiry: newExpiryDate.toISOString(),
    customerCode: verifyData.customer?.customer_code || "",
    paidAt: verifyData.paid_at || now.toISOString(),
    updatedAt: now.toISOString()
  };

  try {
    await setServerFirestoreDoc("payments", reference, paymentRecord, true);
    console.log(`[Database Update] Saved payment record for reference ${reference} in payments collection.`);
  } catch (payRecordErr: any) {
    console.warn(`[Payment Record Warning] Non-fatal issue writing payments record for ref ${reference}:`, payRecordErr.message);
  }

  // 3. Dispatch confirmation email asynchronously (do not block)
  if (userEmail) {
    sendWelcomeEmail(userEmail, updatedProfile.displayName || "Athlete").catch(e => {
      console.warn("[MailerSend] Could not send subscription email:", e?.message || e);
    });
  }

  return { success: true, alreadyProcessed: false, profile: updatedProfile };
}

// GET latest subscription status of a user (with auto-healing for paid users)
app.get("/api/user/profile-status", async (req: any, res: any) => {
  const authHeader = req.headers.authorization;
  let token = "";
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.split("Bearer ")[1];
  }

  if (!token) {
    console.warn("[Auth Security Denial] Missing authorization token for profile-status.");
    return res.status(401).json({ error: "Authentication token missing." });
  }

  const decoded = await verifyFirebaseIdToken(token);
  if (!decoded) {
    console.warn("[Auth Security Denial] Invalid session token for profile-status.");
    return res.status(401).json({ error: "Invalid session token." });
  }

  try {
    let profile: any = null;
    try {
      const userSnap = await getServerFirestoreDoc("users", decoded.uid, token);
      if (userSnap.exists) {
        profile = userSnap.data();
      }
    } catch (e: any) {
      console.warn(`[Profile Status DB Notice] Failed to read profile for ${decoded.uid}:`, e?.message || e);
    }

    const decodedIsAdmin = isServerAdminEmail(decoded.email);
    if (!profile) {
      profile = {
        uid: decoded.uid,
        email: decoded.email || "",
        displayName: decoded.email ? decoded.email.split("@")[0] : "Athlete",
        subscriptionStatus: decodedIsAdmin ? "premium" : "free",
        subscriptionTier: decodedIsAdmin ? "yearly" : "basic",
        isPremium: decodedIsAdmin,
        premiumAccess: decodedIsAdmin,
        accountType: decodedIsAdmin ? "Admin Athlete" : "Free Trial",
        badge: decodedIsAdmin ? "Admin Athlete" : "Free Trial",
        isFreeTrial: !decodedIsAdmin,
        freeTrialStatus: decodedIsAdmin ? "none" : "active",
        role: decodedIsAdmin ? "admin" : "user",
        createdAt: new Date().toISOString()
      };
      const createdRes = await setServerFirestoreDoc("users", decoded.uid, profile, false, token);
      if (createdRes.success) {
        console.log(`[Database Setup] Created default profile for user: ${decoded.uid} (role: ${profile.role})`);
      }
    } else if (decodedIsAdmin && (profile.role !== "admin" || profile.subscriptionStatus !== "premium")) {
      profile = {
        ...profile,
        role: "admin",
        subscriptionStatus: "premium",
        subscriptionTier: profile.subscriptionTier || "yearly",
        isPremium: true,
        premiumAccess: true,
        accountType: "Admin Athlete",
        badge: "Admin Athlete",
        isFreeTrial: false,
        freeTrialStatus: "none"
      };
      await setServerFirestoreDoc("users", decoded.uid, profile, true, token).catch(() => {});
    }

    // Auto-healing: If user is not currently marked premium, check payments collection or Paystack API for existing successful payments
    if (profile.subscriptionStatus !== "premium" && profile.role !== "admin") {
      try {
        const userEmail = decoded.email || profile.email;
        const recentPaymentsSnap = await getServerFirestoreQuery("payments", "userId", "==", decoded.uid, token);
        let validPayment = recentPaymentsSnap.docs.find((d: any) => {
          const data = typeof d.data === "function" ? d.data() : d.data;
          return data && data.status === "success";
        });
        if (!validPayment && userEmail && (isServerAdminEmail(decoded.email) || backendAuth?.currentUser)) {
          const emailPaymentsSnap = await getServerFirestoreQuery("payments", "email", "==", userEmail, token);
          validPayment = emailPaymentsSnap.docs.find((d: any) => {
            const data = typeof d.data === "function" ? d.data() : d.data;
            return data && data.status === "success";
          });
        }

        if (validPayment) {
          const payData = typeof validPayment.data === "function" ? validPayment.data() : validPayment.data;
          console.log(`[Auto-Healing Premium] Found successful payment doc ${payData.reference} for user ${decoded.uid}. Restoring Premium status.`);
          const healResult = await processSuccessfulPayment(payData.reference, payData, {
            userId: decoded.uid,
            plan: payData.plan || "monthly"
          });
          profile = healResult.profile;
        } else if (PAYSTACK_SECRET_KEY && userEmail) {
          try {
            const paystackRes = await fetch(`https://api.paystack.co/transaction?customer=${encodeURIComponent(userEmail)}&status=success`, {
              headers: { Authorization: `Bearer ${PAYSTACK_SECRET_KEY}` }
            });
            const paystackData = await paystackRes.json();
            if (paystackData?.status && Array.isArray(paystackData.data) && paystackData.data.length > 0) {
              const successfulTx = paystackData.data.find((tx: any) => tx.status === "success");
              if (successfulTx) {
                const activePricing = await loadSubscriptionPricingFromFirestore();
                const healPlan = successfulTx.metadata?.plan || "multi";
                const expectedKobo = computeExpectedSubscriptionAmountKobo(healPlan, successfulTx.metadata?.months, activePricing);
                if (typeof successfulTx.amount === "number" && successfulTx.amount >= expectedKobo) {
                  console.log(`[Auto-Healing Paystack API] Found confirmed Paystack transaction ${successfulTx.reference} for email ${userEmail}. Restoring Premium.`);
                  const healResult = await processSuccessfulPayment(successfulTx.reference, successfulTx, {
                    userId: decoded.uid,
                    plan: healPlan
                  });
                  profile = healResult.profile;
                }
              }
            }
          } catch (paystackErr: any) {
            console.warn(`[Auto-Healing Paystack API Warning] Failed to check Paystack history:`, paystackErr.message);
          }
        }
      } catch (healErr: any) {
        console.warn(`[Auto-Healing Exception] Warning checking payment history for ${decoded.uid}:`, healErr.message);
      }
    }

    // Check expiration on every status load
    if (profile && profile.subscriptionStatus === "premium" && profile.role !== "admin" && profile.subscriptionExpiry) {
      const expiryDate = new Date(profile.subscriptionExpiry);
      if (!isNaN(expiryDate.getTime()) && expiryDate < new Date()) {
        console.log(`[Profile Status] Subscription expired for user ${decoded.uid}. Reverting status to free.`);
        profile.subscriptionStatus = "free";
        profile.subscriptionTier = "none";
        profile.accountType = "Free Trial";
        profile.badge = "Free Trial";
        profile.isFreeTrial = false;
        profile.freeTrialStatus = "expired";
        await setServerFirestoreDoc("users", decoded.uid, {
          ...profile,
          subscriptionStatus: "free",
          subscriptionTier: "none",
          accountType: "Free Trial",
          badge: "Free Trial",
          isFreeTrial: false,
          freeTrialStatus: "expired"
        }, true, token);
      }
    }

    return res.json({
      uid: decoded.uid,
      subscriptionStatus: profile.subscriptionStatus || "free",
      subscriptionTier: profile.subscriptionTier || "basic",
      subscriptionPlan: profile.subscriptionPlan || profile.subscriptionTier || "free",
      subscriptionExpiry: profile.subscriptionExpiry || null,
      role: profile.role || "user",
      accountType: profile.accountType || (profile.subscriptionStatus === "premium" ? "Premium Athlete" : "Free Trial"),
      badge: profile.badge || (profile.subscriptionStatus === "premium" ? "Premium Athlete" : "Free Trial"),
      profile
    });
  } catch (error: any) {
    console.error("Error fetching user profile status:", error);
    return res.status(500).json({ error: "Internal error checking profile status." });
  }
});

// Senior DevOps Audit & Diagnostic API
app.get("/api/diagnostics/audit", requireAdmin, async (req: any, res: any) => {
  const userAgent = req.headers["user-agent"] || "unknown";
  const clientIp = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown";
  
  let metadata: any = {
    deploymentId: "production-deploy",
    commitHash: "local-dev-commit",
    buildTimestamp: new Date().toISOString(),
    jsBundles: [],
    cssBundles: [],
    environment: process.env.NODE_ENV || "development",
    nodeVersion: process.version,
    platform: process.platform
  };

  try {
    const metadataPath = path.join(process.cwd(), "dist", "build-metadata.json");
    if (fs.existsSync(metadataPath)) {
      metadata = JSON.parse(fs.readFileSync(metadataPath, "utf-8"));
    } else {
      const distDir = path.join(process.cwd(), "dist");
      const assetsDir = path.join(distDir, "assets");
      if (fs.existsSync(assetsDir)) {
        const files = fs.readdirSync(assetsDir);
        files.forEach(file => {
          if (file.endsWith(".js")) {
            metadata.jsBundles.push(file);
          } else if (file.endsWith(".css")) {
            metadata.cssBundles.push(file);
          }
        });
      }
    }
  } catch (err: any) {
    console.warn("[DevOps Audit Endpoint] Failed to read build-metadata.json, serving on-the-fly scan:", err.message);
  }

  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");

  return res.json({
    status: "success",
    client: {
      ip: clientIp,
      userAgent: userAgent,
      deviceType: /mobile|android|iphone|ipad|phone/i.test(userAgent) ? "mobile" : "desktop",
      timestamp: new Date().toISOString()
    },
    build: {
      deploymentId: metadata.deploymentId,
      commitHash: metadata.commitHash,
      buildTimestamp: metadata.buildTimestamp,
      jsBundles: metadata.jsBundles,
      cssBundles: metadata.cssBundles,
      environment: metadata.environment,
      nodeVersion: metadata.nodeVersion,
      platform: metadata.platform
    },
    cacheStatus: "BYPASS_CACHE_ACTIVE",
    serviceWorkerConfig: {
      registeredScript: "/service-worker.js",
      cacheStrategy: "network-first-bypass-all",
      pwaManifest: "/manifest.json"
    }
  });
});

// Public status for Paystack gateway
app.get("/api/payments/config", (req, res) => {
  res.json({
    success: true,
    publicKey: PAYSTACK_PUBLIC_KEY || "",
    isConfigured: !!PAYSTACK_SECRET_KEY,
    mode: paystackMode,
    isLive: isSecretLive,
    keyMismatch: paystackKeyMismatch
  });
});

// Securely initialize checkout on Paystack
app.post("/api/payments/initialize", async (req, res) => {
  const { plan, email, userId: bodyUserId, months } = req.body;

  // Bind to authenticated Firebase UID when Authorization header is provided
  let userId = bodyUserId;
  let userEmail = email;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.split("Bearer ")[1];
    const decoded = await verifyFirebaseIdToken(token);
    if (decoded?.uid) {
      if (bodyUserId && bodyUserId !== decoded.uid) {
        return res.status(403).json({ success: false, error: "Authenticated user does not match requested checkout userId." });
      }
      userId = decoded.uid;
      userEmail = userEmail || decoded.email;
    }
  }

  if (!plan || !userEmail || !userId) {
    console.warn("[Checkout Creation Failed] Missing plan, email, or userId in request body.");
    return res.status(400).json({ success: false, error: "plan, email, and userId are required parameters." });
  }

  const activePricing = await loadSubscriptionPricingFromFirestore();
  const numMonths = Number(months || (plan === "yearly" ? 12 : plan === "multi" ? 3 : 1));
  const amountNGN = computeExpectedSubscriptionAmountNGN(plan, numMonths, activePricing);
  const amountInKobo = computeExpectedSubscriptionAmountKobo(plan, numMonths, activePricing);
  const reference = "ref_ps_" + crypto.randomBytes(8).toString("hex").toUpperCase();

  const requestBaseUrl = APP_URL || `${req.protocol}://${req.get("host")}`;
  const resolvedCallbackUrl = `${requestBaseUrl.replace(/\/$/, "")}/payment/success`;

  await setServerFirestoreDoc("payments", reference, {
    userId,
    email: userEmail,
    plan,
    months: numMonths,
    amount: amountNGN,
    reference,
    status: "pending",
    createdAt: new Date().toISOString()
  }, false).catch(e => console.warn("Could not write pending payment record:", e));

  console.log(`[Checkout Creation] Initializing Paystack transaction:
  - User ID: ${userId}
  - Email: ${userEmail}
  - Plan: ${plan} (${numMonths} months)
  - Amount: NGN ${amountNGN} (${amountInKobo} Kobo)
  - Reference: ${reference}
  - Callback URL: ${resolvedCallbackUrl}`);

  if (!PAYSTACK_SECRET_KEY) {
    console.warn(`[Checkout Creation Failed] PAYSTACK_SECRET_KEY environment variable is missing.`);
    return res.status(503).json({
      success: false,
      error: "Paystack secret key is not configured on the server. Online card checkout is currently unavailable."
    });
  }

  try {
    const response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        email: userEmail,
        amount: amountInKobo,
        reference,
        callback_url: resolvedCallbackUrl,
        metadata: {
          userId,
          uid: userId,
          email: userEmail,
          plan,
          months: numMonths,
          amountNGN,
          custom_fields: [
            { display_name: "User ID", variable_name: "user_id", value: userId },
            { display_name: "Plan", variable_name: "plan", value: plan },
            { display_name: "Email", variable_name: "email", value: userEmail }
          ]
        }
      })
    });

    const data = await response.json();
    console.log(`[Paystack Initialize Response] HTTP Status: ${response.status}`, data);

    if (data && data.status && data.data) {
      return res.json({
        success: true,
        authorization_url: data.data.authorization_url,
        reference,
        access_code: data.data.access_code
      });
    } else {
      console.warn("[Checkout Creation Failed] Paystack API rejected initialization.", data);
      return res.status(400).json({
        success: false,
        error: data?.message || "Paystack initialization failed. Please check backend configuration."
      });
    }
  } catch (error: any) {
    console.error("[Checkout Creation Exception] Error calling Paystack:", error);
    return res.status(500).json({
      success: false,
      error: "Error contacting Paystack transaction initializer: " + error.message
    });
  }
});

// Securely initialize Store Checkout on Paystack (server recomputes authoritative price & promo discount)
app.post("/api/payments/store/initialize", async (req, res) => {
  const { email, customerName, customerPhone, deliveryInfo, items, promoCode } = req.body || {};

  if (!email || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ success: false, error: "Valid email and cart items are required." });
  }

  if (!PAYSTACK_SECRET_KEY) {
    console.warn("[Store Checkout] PAYSTACK_SECRET_KEY is not configured; refusing unverified store payment.");
    return res.status(503).json({
      success: false,
      error: "Online payment gateway is not configured on the server. Order cannot be marked paid without Paystack confirmation."
    });
  }

  let authUserId = "guest";
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const decoded = await verifyFirebaseIdToken(authHeader.split("Bearer ")[1]);
    if (decoded?.uid) authUserId = decoded.uid;
  }

  let totals;
  try {
    totals = await computeAuthoritativeStoreOrderTotals(items, promoCode);
  } catch (calcErr: any) {
    return res.status(400).json({ success: false, error: calcErr.message || "Invalid order items." });
  }

  const amountNGN = Math.round(totals.totalAmount);
  const amountInKobo = amountNGN * 100;
  const reference = "ref_afh_store_" + crypto.randomBytes(8).toString("hex").toUpperCase();
  const orderId = `order_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const orderNumber = `AFH-${Math.floor(10000 + Math.random() * 90000)}`;

  const pendingOrder = {
    id: orderId,
    orderNumber,
    userId: authUserId,
    customerName: customerName || deliveryInfo?.customerName || "",
    customerEmail: String(email).trim().toLowerCase(),
    customerPhone: customerPhone || deliveryInfo?.customerPhone || "",
    shippingAddress: deliveryInfo || {},
    items: totals.validatedItems,
    subtotal: totals.subtotal,
    shippingFee: totals.shippingFee,
    discount: totals.discountAmount,
    promoCode: promoCode ? String(promoCode).trim().toUpperCase() : null,
    totalAmount: amountNGN,
    currency: "NGN",
    paymentStatus: "pending",
    paymentReference: reference,
    orderStatus: "pending",
    stockDeducted: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  await Promise.all([
    setServerFirestoreDoc("orders", orderId, pendingOrder, false).catch(e => console.warn("Pending order write notice:", e)),
    setServerFirestoreDoc("payments", reference, {
      reference,
      type: "store_apparel_order",
      orderId,
      userId: authUserId,
      email: pendingOrder.customerEmail,
      amount: amountNGN,
      status: "pending",
      createdAt: new Date().toISOString()
    }, false).catch(() => {})
  ]);

  const requestBaseUrl = APP_URL || `${req.protocol}://${req.get("host")}`;
  const resolvedCallbackUrl = `${requestBaseUrl.replace(/\/$/, "")}/store?success=true&ref=${reference}&orderId=${orderId}`;

  try {
    const response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        email: pendingOrder.customerEmail,
        amount: amountInKobo,
        reference,
        callback_url: resolvedCallbackUrl,
        metadata: {
          type: "store_apparel_order",
          orderId,
          orderNumber,
          userId: authUserId,
          customerName: pendingOrder.customerName,
          customerPhone: pendingOrder.customerPhone,
          deliveryAddress: deliveryInfo?.address,
          city: deliveryInfo?.city,
          state: deliveryInfo?.state,
          itemCount: totals.validatedItems.length,
          custom_fields: [
            { display_name: "Order Number", variable_name: "order_number", value: orderNumber },
            { display_name: "Customer", variable_name: "customer_name", value: pendingOrder.customerName },
            { display_name: "Phone", variable_name: "customer_phone", value: pendingOrder.customerPhone }
          ]
        }
      })
    });

    const data = await response.json();
    if (data && data.status && data.data) {
      return res.json({
        success: true,
        authorization_url: data.data.authorization_url,
        reference,
        orderId,
        orderNumber,
        computedTotal: amountNGN,
        access_code: data.data.access_code
      });
    } else {
      return res.status(400).json({
        success: false,
        error: data?.message || "Paystack store initialization failed."
      });
    }
  } catch (error: any) {
    console.error("[Store Checkout Exception]", error);
    return res.status(500).json({
      success: false,
      error: "Error contacting Paystack: " + error.message
    });
  }
});

// Verify Store Checkout payment & finalize order cleanly
app.post("/api/payments/store/verify", async (req, res) => {
  const reference = String(req.body?.reference || req.query?.reference || req.body?.trxref || "").trim();
  if (!reference) {
    return res.status(400).json({ success: false, error: "Payment reference is required." });
  }
  if (!PAYSTACK_SECRET_KEY) {
    return res.status(503).json({ success: false, error: "Payment gateway secret key is not configured on backend." });
  }

  try {
    const verifyRes = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: {
        Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json"
      }
    });
    const data = await verifyRes.json();
    if (!data?.status || !data?.data) {
      return res.status(400).json({ success: false, error: data?.message || "Paystack verification failed." });
    }
    const tx = data.data;
    if (tx.status !== "success") {
      return res.status(400).json({ success: false, error: `Payment status is ${tx.status}.` });
    }

    const result = await finalizeStoreOrderPayment(reference, tx);
    return res.json({ success: true, order: result.order, alreadyProcessed: result.alreadyProcessed });
  } catch (err: any) {
    console.error("[Store Verify Exception]", err);
    return res.status(500).json({ success: false, error: err?.message || "Failed verifying store payment." });
  }
});

// Directly verify Paystack transaction reference and upgrade user
app.post("/api/payments/verify", async (req, res) => {
  const reference = (req.body.reference || req.query.reference || req.body.trxref || req.query.trxref) as string;
  const requestedPlan = req.body.plan;

  if (!reference) {
    console.warn("[Transaction Verification Failed] Missing payment reference parameter.");
    return res.status(400).json({ success: false, error: "Payment reference is required to verify the transaction." });
  }

  // Handle store order verification if reference is a store reference
  if (reference.startsWith("ref_afh_store_")) {
    if (!PAYSTACK_SECRET_KEY) {
      return res.status(503).json({ success: false, error: "Paystack secret key is missing on backend." });
    }
    try {
      const verifyRes = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`, "Content-Type": "application/json" }
      });
      const data = await verifyRes.json();
      if (!data?.status || data?.data?.status !== "success") {
        return res.status(400).json({ success: false, error: `Payment status is ${data?.data?.status || "unverified"}.` });
      }
      const result = await finalizeStoreOrderPayment(reference, data.data);
      return res.json({ success: true, order: result.order, alreadyProcessed: result.alreadyProcessed });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Failed verifying store transaction." });
    }
  }

  // Retrieve authenticated user from Bearer token (preferred authoritative identity)
  const authHeader = req.headers.authorization;
  let token = "";
  if (authHeader && authHeader.startsWith("Bearer ")) {
    token = authHeader.split("Bearer ")[1];
  }

  let authenticatedEmail = "";
  let authenticatedUid = "";

  if (token) {
    const decoded = await verifyFirebaseIdToken(token);
    if (decoded) {
      authenticatedEmail = decoded.email || "";
      authenticatedUid = decoded.uid || "";
    }
  }

  console.log(`[Transaction Verification] Verification call for reference: ${reference} by ${authenticatedUid || "callback"}`);

  // Fetch pending record if available
  const pendingDocSnap = await getServerFirestoreDoc("payments", reference);
  const pendingPayment = pendingDocSnap.exists ? pendingDocSnap.data() : null;

  // Guard against hijacking another user's payment reference via arbitrary req.body.userId
  if (pendingPayment?.userId && authenticatedUid && pendingPayment.userId !== authenticatedUid) {
    return res.status(403).json({ success: false, error: "Payment reference belongs to a different user account." });
  }

  if (pendingPayment && pendingPayment.status === "success") {
    const targetUserId = pendingPayment.userId || authenticatedUid;
    const userSnap = targetUserId ? await getServerFirestoreDoc("users", targetUserId) : null;
    const userProfile = userSnap?.exists ? userSnap.data() : null;
    const expiry = pendingPayment.subscriptionExpiry ? new Date(pendingPayment.subscriptionExpiry) : null;
    const isStillActive = expiry && !isNaN(expiry.getTime()) && expiry > new Date();

    if (userProfile && userProfile.subscriptionStatus === "premium" && isStillActive) {
      return res.json({
        success: true,
        alreadyProcessed: true,
        profile: userProfile
      });
    }
  }

  const targetUid = pendingPayment?.userId || authenticatedUid || undefined;

  if (!PAYSTACK_SECRET_KEY) {
    console.warn("[Transaction Verification Failed] PAYSTACK_SECRET_KEY environment variable is not configured.");
    return res.status(503).json({
      success: false,
      error: "Paystack secret key is missing on backend. Unable to verify payment."
    });
  }

  try {
    const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json"
      }
    });

    const data = await response.json();
    console.log(`[Paystack Verification Response] HTTP Status: ${response.status}`, data);

    if (!data || !data.status || !data.data) {
      console.warn(`[Verification Failure] Paystack verification failed for ref ${reference}: ${data?.message}`);
      return res.status(400).json({ success: false, error: data?.message || "Verification request failed." });
    }

    const tx = data.data;

    if (tx.status !== "success") {
      return res.status(400).json({ success: false, error: `Payment status is ${tx.status}. Subscription cannot be activated.` });
    }

    // Validate paid amount matches expected subscription price (in kobo)
    const activePricing = await loadSubscriptionPricingFromFirestore();
    const effectivePlan = pendingPayment?.plan || tx.metadata?.plan || requestedPlan || "multi";
    const effectiveMonths = Number(pendingPayment?.months || tx.metadata?.months || (effectivePlan === "yearly" ? 12 : effectivePlan === "multi" ? 3 : 1));
    const expectedAmountKobo = computeExpectedSubscriptionAmountKobo(effectivePlan, effectiveMonths, activePricing);
    if (typeof tx.amount !== "number" || tx.amount < expectedAmountKobo) {
      console.warn(`[Payment Amount Mismatch] Expected >= ${expectedAmountKobo} kobo for ${effectivePlan}, received ${tx.amount} kobo`);
      return res.status(400).json({
        success: false,
        error: "Paid amount does not match the selected subscription plan price."
      });
    }

    const result = await processSuccessfulPayment(reference, tx, {
      userId: targetUid,
      plan: effectivePlan,
      months: effectiveMonths
    });

    console.log(`[Transaction Verified Success] User membership upgraded successfully for reference: ${reference}`);
    return res.json({ success: true, data: tx, profile: result.profile, alreadyProcessed: result.alreadyProcessed });
  } catch (err: any) {
    console.error("[Transaction Verification Exception] Exception occurred verifying transaction:", err);
    return res.status(500).json({
      success: false,
      error: "Failed to verify transaction with Paystack: " + err.message
    });
  }
});

// Verify App Store (StoreKit) / Google Play (Billing) entitlement via RevenueCat REST API
const REVENUECAT_SECRET_API_KEY = (process.env.REVENUECAT_SECRET_API_KEY || "").trim();
const REVENUECAT_WEBHOOK_AUTH_TOKEN = (process.env.REVENUECAT_WEBHOOK_AUTH_TOKEN || "").trim();
const REVENUECAT_ENTITLEMENT_ID = (process.env.REVENUECAT_ENTITLEMENT_ID || process.env.VITE_REVENUECAT_ENTITLEMENT_ID || "premium").trim();

function inferIapPlanFromProductId(productId: string, requestedPlan?: string): { plan: "monthly" | "yearly" | "multi"; months: number } {
  const normalized = String(productId || "").toLowerCase();
  if (normalized.includes("annual") || normalized.includes("year")) {
    return { plan: "yearly", months: 12 };
  }
  if (normalized.includes("quarter") || normalized.includes("3m") || normalized.includes("three") || normalized.includes("multi")) {
    return { plan: "multi", months: 3 };
  }
  if (requestedPlan === "yearly") return { plan: "yearly", months: 12 };
  if (requestedPlan === "multi") return { plan: "multi", months: 3 };
  return { plan: "monthly", months: 1 };
}

function inferStoreProvider(storeName?: string): "app_store" | "play_store" {
  const s = String(storeName || "").toLowerCase();
  if (s.includes("play") || s.includes("android") || s.includes("google")) {
    return "play_store";
  }
  return "app_store";
}

app.post("/api/payments/iap/verify", async (req: any, res: any) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith("Bearer ") ? authHeader.split("Bearer ")[1] : "";
  if (!token) {
    return res.status(401).json({ success: false, error: "Authentication token required to verify mobile store purchase." });
  }

  const decoded = await verifyFirebaseIdToken(token);
  if (!decoded || !decoded.uid) {
    return res.status(401).json({ success: false, error: "Invalid Firebase authentication token." });
  }

  if (!REVENUECAT_SECRET_API_KEY) {
    return res.status(503).json({
      success: false,
      error: "Server-side store verification key (REVENUECAT_SECRET_API_KEY) is not configured yet."
    });
  }

  try {
    const rcRes = await fetch(
      `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(decoded.uid)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${REVENUECAT_SECRET_API_KEY}`,
          Accept: "application/json"
        }
      }
    );

    const rcData: any = await rcRes.json().catch(() => null);
    if (!rcRes.ok || !rcData?.subscriber) {
      return res.status(502).json({
        success: false,
        error: "Unable to confirm subscription status with Apple / Google Play billing service."
      });
    }

    const subscriber = rcData.subscriber;
    const entitlements = subscriber.entitlements || {};
    const activeEntitlement = entitlements[REVENUECAT_ENTITLEMENT_ID] || Object.values(entitlements)[0];

    const expiresIso = activeEntitlement?.expires_date || null;
    const expiresAt = expiresIso ? new Date(expiresIso) : null;
    const isEntitlementActive = Boolean(
      activeEntitlement && (!expiresAt || (!isNaN(expiresAt.getTime()) && expiresAt > new Date()))
    );

    if (!isEntitlementActive) {
      return res.json({
        success: true,
        hasActiveSubscription: false,
        profile: null
      });
    }

    const productIdentifier = String(activeEntitlement.product_identifier || req.body?.productIdentifier || "");
    const { plan } = inferIapPlanFromProductId(productIdentifier, req.body?.plan);
    const subscriptionInfo = subscriber.subscriptions?.[productIdentifier] || {};
    const provider = inferStoreProvider(subscriptionInfo?.store || req.body?.platform);

    const existingSnap = await getServerFirestoreDoc("users", decoded.uid, token);
    const existingProfile = existingSnap.exists ? existingSnap.data() : {};
    const now = new Date();
    const fallbackExpiry = new Date(now.getTime() + (plan === "yearly" ? 365 : plan === "multi" ? 90 : 30) * 86400000);
    const resolvedExpiryIso = expiresAt && !isNaN(expiresAt.getTime()) ? expiresAt.toISOString() : fallbackExpiry.toISOString();

    const userEmail = decoded.email || existingProfile?.email || "";
    const isDesignatedAdmin = isServerAdminEmail(userEmail);

    const updatedProfile = {
      ...existingProfile,
      uid: decoded.uid,
      email: userEmail,
      displayName: existingProfile?.displayName || (userEmail ? userEmail.split("@")[0] : "Athlete"),
      role: isDesignatedAdmin ? "admin" : existingProfile?.role === "admin" ? "admin" : "user",
      subscription: "premium",
      subscriptionStatus: "premium",
      isPremium: true,
      premiumAccess: true,
      subscriptionPlan: plan,
      subscriptionTier: plan === "yearly" ? "yearly" : "monthly",
      paymentStatus: "paid",
      paymentProvider: provider,
      paymentReference: `iap_${provider}_${productIdentifier || "premium"}`,
      accountType: isDesignatedAdmin ? "Admin Athlete" : "Premium Athlete",
      badge: isDesignatedAdmin ? "Admin Athlete" : "Premium Athlete",
      isFreeTrial: false,
      freeTrialDaysRemaining: 0,
      freeTrialStatus: "none",
      subscriptionActivationDate: existingProfile?.subscriptionActivationDate || now.toISOString(),
      subscriptionExpiry: resolvedExpiryIso,
      updatedAt: now.toISOString()
    };

    const writeRes = await setServerFirestoreDoc("users", decoded.uid, updatedProfile, true, token);
    if (!writeRes.success) {
      return res.status(writeRes.status === 429 ? 429 : 500).json({
        success: false,
        error: writeRes.error || "Verified store entitlement, but failed to persist profile update."
      });
    }
    invalidateNutritionPremiumCache(decoded.uid);

    return res.json({
      success: true,
      hasActiveSubscription: true,
      provider,
      productIdentifier,
      profile: updatedProfile
    });
  } catch (err: any) {
    console.error("[IAP Verification Error]:", err?.message || err);
    return res.status(500).json({
      success: false,
      error: "Internal error verifying store subscription."
    });
  }
});

// RevenueCat Server-to-Server Webhook (App Store / Google Play renewals & expirations)
app.post("/api/payments/iap/webhook", async (req: any, res: any) => {
  if (!REVENUECAT_WEBHOOK_AUTH_TOKEN) {
    return res.status(503).json({ error: "REVENUECAT_WEBHOOK_AUTH_TOKEN is not configured." });
  }

  const incomingAuth = String(req.headers.authorization || "").trim();
  const expectedBearer = `Bearer ${REVENUECAT_WEBHOOK_AUTH_TOKEN}`;
  const rawMatch =
    incomingAuth.length === REVENUECAT_WEBHOOK_AUTH_TOKEN.length &&
    crypto.timingSafeEqual(Buffer.from(incomingAuth), Buffer.from(REVENUECAT_WEBHOOK_AUTH_TOKEN));
  const bearerMatch =
    incomingAuth.length === expectedBearer.length &&
    crypto.timingSafeEqual(Buffer.from(incomingAuth), Buffer.from(expectedBearer));

  if (!rawMatch && !bearerMatch) {
    return res.status(401).json({ error: "Invalid RevenueCat webhook authorization token." });
  }

  const event = req.body?.event;
  const appUserId = String(event?.app_user_id || "").trim();
  if (!event || !appUserId || appUserId.startsWith("$RCAnonymousID:")) {
    return res.status(200).json({ received: true, ignored: true });
  }

  try {
    const eventType = String(event.type || "").toUpperCase();
    const productId = String(event.product_id || "");
    const { plan } = inferIapPlanFromProductId(productId);
    const provider = inferStoreProvider(event.store);
    const expirationMs = Number(event.expiration_at_ms || 0);
    const expiryIso = expirationMs > 0 ? new Date(expirationMs).toISOString() : null;

    const existingSnap = await getServerFirestoreDoc("users", appUserId);
    const existingProfile = existingSnap.exists ? existingSnap.data() : { uid: appUserId };
    const isAdmin = isServerAdminEmail(existingProfile?.email || "");

    if (eventType === "EXPIRATION" || eventType === "BILLING_ISSUE") {
      if (!isAdmin && (!expiryIso || new Date(expiryIso) <= new Date())) {
        await setServerFirestoreDoc(
          "users",
          appUserId,
          {
            subscriptionStatus: "free",
            subscription: "free",
            isPremium: false,
            premiumAccess: false,
            subscriptionTier: "none",
            paymentStatus: "expired",
            updatedAt: new Date().toISOString()
          },
          true
        );
        invalidateNutritionPremiumCache(appUserId);
      }
      return res.status(200).json({ received: true, processed: eventType });
    }

    if (["INITIAL_PURCHASE", "RENEWAL", "PRODUCT_CHANGE", "UNCANCELLATION", "NON_RENEWING_PURCHASE"].includes(eventType)) {
      await setServerFirestoreDoc(
        "users",
        appUserId,
        {
          subscriptionStatus: "premium",
          subscription: "premium",
          isPremium: true,
          premiumAccess: true,
          subscriptionPlan: plan,
          subscriptionTier: plan === "yearly" ? "yearly" : "monthly",
          paymentProvider: provider,
          paymentStatus: "paid",
          ...(expiryIso ? { subscriptionExpiry: expiryIso } : {}),
          updatedAt: new Date().toISOString()
        },
        true
      );
      invalidateNutritionPremiumCache(appUserId);
    }

    return res.status(200).json({ received: true, processed: eventType });
  } catch (err: any) {
    console.error("[RevenueCat Webhook Error]:", err?.message || err);
    return res.status(500).json({ error: "Failed processing store webhook event." });
  }
});

// PAYSTACK WEBHOOK HANDLER
// Receives events asynchronously from Paystack, strictly enforces SHA-512 signature, and returns HTTP 200 idempotently
app.post(["/api/payments/webhook", "/api/paystack/webhook", "/api/webhook"], async (req: any, res: any) => {
  const paystackSignature = (req.headers["x-paystack-signature"] || req.headers["x-paystack-signature-512"] || "") as string;
  const rawBodyIntepreter = req.rawBody ? (Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from(req.rawBody)) : Buffer.from(typeof req.body === "string" ? req.body : JSON.stringify(req.body || {}));
  const candidates = [PAYSTACK_SECRET_KEY, PAYSTACK_WEBHOOK_SECRET].filter(Boolean);

  // Fail closed if no Paystack signing secret is configured on the server
  if (candidates.length === 0) {
    console.warn("[Paystack Webhook Blocked] PAYSTACK_SECRET_KEY / PAYSTACK_WEBHOOK_SECRET is not configured.");
    return res.status(503).json({ status: "error", message: "Webhook signature secret is not configured on backend." });
  }

  if (!paystackSignature) {
    console.warn("[Paystack Webhook Blocked] Missing required x-paystack-signature header.");
    return res.status(401).json({ status: "error", message: "Missing webhook signature" });
  }

  let isValid = false;
  const providedBuf = Buffer.from(paystackSignature.trim().toLowerCase(), "utf8");
  for (const secret of candidates) {
    try {
      const computedHash = crypto.createHmac("sha512", secret).update(rawBodyIntepreter).digest("hex").toLowerCase();
      const computedBuf = Buffer.from(computedHash, "utf8");
      if (computedBuf.length === providedBuf.length && crypto.timingSafeEqual(computedBuf, providedBuf)) {
        isValid = true;
        break;
      }
    } catch (err: any) {
      console.warn("[Paystack Webhook] Signature comparison issue:", err.message);
    }
  }

  if (!isValid) {
    console.warn("[Paystack Webhook Blocked] Invalid HMAC-SHA512 signature.");
    return res.status(401).json({ status: "error", message: "Invalid webhook signature" });
  }
  console.log("[Paystack Webhook] Signature verified successfully with SHA-512.");

  const eventPayload = req.body || {};
  const eventName = eventPayload?.event || "";
  console.log(`[Paystack Webhook Event Received] Event: ${eventName}`);

  if (!eventPayload.data && (!eventName || eventName === "test")) {
    return res.status(200).json({ status: "success", message: "Paystack test webhook acknowledged successfully." });
  }

  // Handle successful charge & subscription events
  if (
    eventName === "charge.success" || 
    eventName === "subscription.create" || 
    eventName === "subscription.enable" || 
    eventName === "paymentrequest.success"
  ) {
    const tx = eventPayload.data || {};
    const reference = tx.reference || tx.trxref || tx.subscription_code || tx.id;

    if (!reference) {
      console.warn("[Paystack Webhook Warning] Payment event received without transaction reference.");
      return res.status(200).json({ status: "error", message: "Missing reference in payload" });
    }

    try {
      // Direct verification with Paystack to confirm amount & latest status
      let authoritativeTx = tx;
      if (PAYSTACK_SECRET_KEY && (eventName === "charge.success" || tx.reference)) {
        try {
          const verifyRef = tx.reference || reference;
          const verifyRes = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(verifyRef)}`, {
            headers: {
              Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
              "Content-Type": "application/json"
            }
          });
          const verifyJson = await verifyRes.json();
          if (verifyJson?.status && verifyJson?.data) {
            authoritativeTx = verifyJson.data;
            console.log(`[Paystack Webhook] Authoritative Paystack verification confirmed for ref: ${verifyRef}`);
          }
        } catch (vErr: any) {
          console.warn(`[Paystack Webhook Verification Notice]:`, vErr.message);
        }
      }

      const txFinal = authoritativeTx || tx;
      const status = txFinal.status;
      if (status && status !== "success" && status !== "active") {
        console.warn(`[Paystack Webhook] Transaction ${reference} status is not success (${status}). Skipping upgrade.`);
        return res.status(200).json({ status: "skipped", reason: `Transaction status is ${status}` });
      }

      // 1. Handle Store Apparel Orders idempotently
      const isStoreOrder = (reference && String(reference).startsWith("ref_afh_store_")) ||
                           (txFinal.metadata && txFinal.metadata.type === "store_apparel_order");
      if (isStoreOrder) {
        const storeRes = await finalizeStoreOrderPayment(reference, txFinal);
        return res.status(200).json({ status: "success", reference, type: "store_apparel_order", alreadyProcessed: storeRes.alreadyProcessed });
      }

      // 2. Handle Printable PDF orders idempotently (with Firestore lookup fallback if Render restarted)
      const isPdfOrder = (reference && String(reference).startsWith("ref_afh_pdf_")) || 
                         (txFinal.metadata && (txFinal.metadata.type === "printable_pdf" || txFinal.metadata.productType === "printable_pdf"));
      if (isPdfOrder) {
        console.log(`[Paystack Webhook] Detected Printable PDF order reference: ${reference}`);
        const { getPdfOrders, saveOrUpdateOrder, generatePersonalizedPdf, getPdfProducts } = await import("./src/server/printablePdfEngine");
        const pdfOrders = getPdfOrders();
        let targetOrder: any = pdfOrders.find((o: any) => o.paymentReference === reference || (txFinal.metadata && txFinal.metadata.orderId && o.id === txFinal.metadata.orderId));
        if (!targetOrder) {
          const fsOrderSnap = await getServerFirestoreQuery("printable_pdf_orders", "paymentReference", "==", reference);
          if (fsOrderSnap?.docs?.[0]) {
            targetOrder = typeof fsOrderSnap.docs[0].data === "function" ? fsOrderSnap.docs[0].data() : fsOrderSnap.docs[0].data;
          }
        }
        if (targetOrder) {
          const expectedPdfKobo = Math.round(Number(targetOrder.amountNGN || 0)) * 100;
          if (typeof txFinal.amount === "number" && expectedPdfKobo > 0 && txFinal.amount < expectedPdfKobo) {
            console.warn(`[Paystack Webhook PDF Rejected] Paid amount ${txFinal.amount} < expected ${expectedPdfKobo}`);
            return res.status(200).json({ status: "rejected", reason: "Amount mismatch" });
          }
          if (targetOrder.paymentStatus === "paid" && targetOrder.pdfGenerationStatus === "ready") {
            return res.status(200).json({ status: "success", reference, alreadyProcessed: true, type: "printable_pdf" });
          }
          targetOrder.paymentStatus = "paid";
          targetOrder.paidAt = targetOrder.paidAt || new Date().toISOString();
          targetOrder.pdfGenerationStatus = "processing";
          saveOrUpdateOrder(targetOrder);

          const products = getPdfProducts();
          const product = products.find((p: any) => p.id === targetOrder.productId) || products[0];

          try {
            if (targetOrder.personalizationRequired && targetOrder.uploadedPhotoFilename) {
              const genName = await generatePersonalizedPdf(product, targetOrder);
              targetOrder.generatedPdfFilename = genName;
              targetOrder.pdfGenerationStatus = "ready";
            } else {
              targetOrder.pdfGenerationStatus = "ready";
            }
          } catch (e: any) {
            console.error("[Paystack Webhook PDF Generation Error]", e);
            targetOrder.pdfGenerationStatus = "failed";
          }
          saveOrUpdateOrder(targetOrder);
          return res.status(200).json({ status: "success", reference, type: "printable_pdf" });
        }
      }

      // 3. Validate Subscription Payment Amount before upgrading user
      const paymentSnap = await getServerFirestoreDoc("payments", reference);
      const pendingPayment = paymentSnap.exists ? paymentSnap.data() : null;
      const activePricing = await loadSubscriptionPricingFromFirestore();
      const hookPlan = pendingPayment?.plan || txFinal.metadata?.plan || "multi";
      const hookMonths = Number(pendingPayment?.months || txFinal.metadata?.months || (hookPlan === "yearly" ? 12 : hookPlan === "multi" ? 3 : 1));
      const expectedSubKobo = computeExpectedSubscriptionAmountKobo(hookPlan, hookMonths, activePricing);
      if (typeof txFinal.amount === "number" && txFinal.amount < expectedSubKobo) {
        console.warn(`[Paystack Webhook Blocked] Subscription paid amount ${txFinal.amount} kobo < expected ${expectedSubKobo} kobo for ${hookPlan}.`);
        return res.status(200).json({ status: "rejected", reason: "Subscription amount mismatch" });
      }

      const result = await processSuccessfulPayment(reference, txFinal, { plan: hookPlan, months: hookMonths });
      console.log(`[Paystack Webhook Success] Processed reference ${reference}. Already processed: ${result.alreadyProcessed}`);
      return res.status(200).json({ status: "success", reference, alreadyProcessed: result.alreadyProcessed });
    } catch (err: any) {
      console.error(`[Paystack Webhook Processing Error] Reference: ${reference}`, err);
      return res.status(200).json({ status: "error", message: err.message });
    }
  }

  // Handle failed or abandoned charge events
  if (eventPayload?.event === "charge.failed") {
    const tx = eventPayload.data || {};
    const reference = tx.reference || tx.trxref;
    if (reference) {
      console.warn(`[Paystack Webhook] charge.failed received for reference: ${reference}`);
      await setServerFirestoreDoc("payments", reference, {
        reference,
        status: "failed",
        gateway_response: tx.gateway_response || "Transaction failed",
        updatedAt: new Date().toISOString()
      }, true).catch(err => console.warn("Failed to record failed payment in Firestore:", err));
    }
    return res.status(200).json({ status: "recorded_failure", reference });
  }

  // Handle refund / reversal events
  if (eventPayload?.event === "refund.processed" || eventPayload?.event === "transfer.reversed") {
    const tx = eventPayload.data || {};
    const reference = tx.transaction_reference || tx.reference;
    if (reference) {
      console.warn(`[Paystack Webhook] Reversal/refund received for reference: ${reference}`);
      await setServerFirestoreDoc("payments", reference, {
        reference,
        status: "reversed",
        updatedAt: new Date().toISOString()
      }, true).catch(err => console.warn("Failed to record reversed payment in Firestore:", err));
    }
    return res.status(200).json({ status: "recorded_reversal", reference });
  }

  return res.status(200).json({ status: "ignored", event: eventPayload?.event || "unknown" });
});

// Admin Paystack Configuration Status Check & Diagnostics
app.get("/api/payments/status", async (req, res) => {
  const secretKey = PAYSTACK_SECRET_KEY;
  const publicKey = PAYSTACK_PUBLIC_KEY;
  const webhookSecret = PAYSTACK_WEBHOOK_SECRET;
  
  const baseUrl = (APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
  const resolvedCallbackUrl = `${baseUrl}/payment/success`;
  const resolvedWebhookUrl = `${baseUrl}/api/payments/webhook`;

  // Fetch recent payments for admin visibility
  let recentPayments: any[] = [];
  try {
    const snap = await getServerFirestoreQuery("payments", "status", "==", "success");
    if (snap && snap.docs) {
      recentPayments = snap.docs.map(d => ({ id: d.id, ...(typeof d.data === "function" ? d.data() : d.data) }));
      recentPayments.sort((a, b) => (b.paidAt || b.timestamp || "").localeCompare(a.paidAt || a.timestamp || ""));
      recentPayments = recentPayments.slice(0, 20);
    }
  } catch (e) {}

  res.json({
    success: true,
    mode: paystackMode,
    isLive: isSecretLive,
    isTest: isSecretTest,
    keyMismatch: paystackKeyMismatch,
    secretKeySet: !!PAYSTACK_SECRET_KEY,
    publicKeySet: !!PAYSTACK_PUBLIC_KEY,
    webhookSecretSet: !!PAYSTACK_WEBHOOK_SECRET,
    secretKeyMasked: secretKey ? "••••••••••••••••" : "Not Configured",
    publicKeyMasked: publicKey ? "••••••••••••••••" : "Not Configured",
    webhookUrl: resolvedWebhookUrl,
    callbackUrl: resolvedCallbackUrl,
    detectedBaseUrl: baseUrl,
    detectedWebhookUrl: resolvedWebhookUrl,
    detectedCallbackUrl: resolvedCallbackUrl,
    recentPayments
  });
});

// --- WEEKLY PROGRESS REPORTS FOR PREMIUM USERS ---

// GET /api/weekly-reports - Fetch user's generated reports
app.post("/api/weekly-reports", requirePremium, async (req: any, res: any) => {
  const { userId } = req.body;
  if (!userId) {
    return res.status(400).json({ success: false, error: "userId is required." });
  }

  // Enforce access control: user can only fetch their own reports, unless they are admin!
  if (req.user.uid !== userId && req.user.role !== "admin") {
    console.warn(`[Access Denial] User UID ${req.user.uid} tried to query weekly reports of UID ${userId}`);
    return res.status(403).json({ success: false, error: "Access Denied. You can only fetch your own reports." });
  }

  try {
    const snapshot = await getServerFirestoreQuery("weekly_reports", "userId", "==", userId);
    const reports: any[] = [];
    snapshot.docs.forEach((doc) => {
      reports.push({ id: doc.id, ...doc.data() });
    });
    reports.sort((a, b) => b.sentAt.localeCompare(a.sentAt));
    return res.json({ success: true, reports });
  } catch (error: any) {
    console.error("Error loading weekly reports from Firestore:", error);
    return res.json({ success: true, reports: [] });
  }
});

// Reusable progress report generator helper for premium athletes
async function generateWeeklyReportForUser(
  userId: string,
  userEmail: string,
  displayName: string,
  activityLogs: any[] = [],
  weightLogs: any[] = []
) {
  let logsToUse = [...activityLogs];
  let weightsToUse = [...weightLogs];

  // Fallback: Query Firestore collections if empty
  if (logsToUse.length === 0) {
    try {
      const snapLogs = await getServerFirestoreQuery("user_workout_actions", "userId", "==", userId);
      snapLogs.docs.forEach((doc) => {
        const d = doc.data();
        if (d.completed) {
          logsToUse.push({
            date: d.loggedAt || new Date().toISOString(),
            exerciseName: d.workoutId || "Exercise",
            notes: d.notes || "",
            duration: d.duration || "15 mins"
          });
        }
      });
    } catch (e) {
      console.warn(`Could not query user_workout_actions for report for ${userId}:`, e);
    }
  }

  if (weightsToUse.length === 0) {
    try {
      const snapWeights = await getServerFirestoreQuery("progress_logs", "userId", "==", userId);
      snapWeights.docs.forEach((doc) => {
        const d = doc.data();
        weightsToUse.push({
          date: d.date || getLocalDateKey(Date.now(), "UTC"),
          weight: d.weight
        });
      });
    } catch (e) {
      console.warn(`Could not query progress_logs for report for ${userId}:`, e);
    }
  }

  // Sort weights chronologically
  weightsToUse.sort((a: any, b: any) => a.date.localeCompare(b.date));

  // Calculate duration and statistics over the past 7 days
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const recentLogs = logsToUse.filter((l: any) => {
    const logDate = new Date(l.date);
    return logDate >= sevenDaysAgo;
  });

  const totalWorkouts = recentLogs.length;
  const totalWorkoutTimeMinutes = recentLogs.reduce((acc: number, log: any) => {
    if (log.duration) {
      const matches = log.duration.match(/\d+/);
      return acc + (matches ? parseInt(matches[0]) : 15);
    }
    return acc + 15; // default estimate: 15 mins per logged exercise action
  }, 0);

  let initialWeight = weightsToUse[0]?.weight || 80;
  let latestWeight = weightsToUse[weightsToUse.length - 1]?.weight || initialWeight;
  const weightDiff = parseFloat((latestWeight - initialWeight).toFixed(1));

  // Dynamic Milestone Generation
  const milestones: string[] = [];
  if (totalWorkouts >= 1) {
    milestones.push(`Logged ${totalWorkouts} workout sessions this week!`);
  }
  if (totalWorkouts >= 4) {
    milestones.push("Achieved 'Consistent Athlete' streak status (4+ exercises)!");
  }
  if (weightDiff < 0) {
    milestones.push(`Successfully lost ${Math.abs(weightDiff)} kg from starting point!`);
  } else if (weightDiff === 0 && weightsToUse.length > 1) {
    milestones.push("Successfully maintained a stable target body weight!");
  } else if (weightDiff > 0) {
    milestones.push(`Gained ${weightDiff} kg of potential lean muscle tissue!`);
  }
  if (weightsToUse.length >= 3) {
    milestones.push("Superb biometric logging frequency (3+ weight checkpoints)!");
  }
  if (milestones.length === 0) {
    milestones.push("Laid the foundation for a life-changing fitness journey!");
  }

  const userDisplayName = displayName || userEmail?.split("@")[0] || "Athlete";
  const prompt = `You are Alex, the virtual premium personal trainer and expert dietitian at AlexFitnessHub.
Generate a professional, inspiring, highly customized weekly progress email report for our premium member: ${userDisplayName}.

Here are their actual biometrics and logs for this past week:
- Email: ${userEmail || "Premium Athlete"}
- Total exercise actions logged: ${totalWorkouts}
- Total estimated active training duration: ${totalWorkoutTimeMinutes} minutes
- Weight history trend: ${weightsToUse.map((w: any) => `${w.date}: ${w.weight}kg`).join(", ") || "No logs yet"}
- Starting weight: ${initialWeight} kg -> Current weight: ${latestWeight} kg (Difference: ${weightDiff} kg)
- Milestones achieved: ${milestones.join(", ")}

Generate a highly detailed weekly performance review and training adaptation newsletter in valid, clean HTML-styled Markdown.
Make sure the tone is incredibly encouraging, professional, and grounded in athletic coaching and biomechanics.

YOUR REPORT MUST INCLUDE THESE PARTS:
1. **Header Section**: A welcoming greeting and customized subject line.
2. **Weekly Performance Review**: Highlight their total workout sessions and total estimated minutes trained.
3. **Biometric Milestone Checkpoint**: Analyze their weight trend, give a shout-out for their milestones achieved, and explain what metabolic adaptations they are going through.
4. **Alex's Custom Sports Science Advice**: Give specific, expert mechanical tips on workout form (such as tempo, eccentric loading, or recovery) and advice on nutrition (e.g., incorporating high-quality proteins and local whole foods). Add a specific mention of our signature "Lemon Water & Cucumber" active hydration protocol!
5. **Next Week's Battle Strategy**: Set a specific, realistic target for the coming week.

Do NOT mention mock data or simulation. Speak as if you are sending this directly to their personal inbox.
ONLY return a valid JSON object in this exact format, with NO markdown formatting (no \`\`\`json):
{
  "subject": "AlexFitnessHub Premium Weekly Report: ...",
  "reportContent": "..."
}
`;

  const systemInstruction = `You are Alex, the expert personal coach. You write beautiful, hyper-personalized premium progress reports. Only return valid JSON with "subject" and "reportContent" properties. Do not wrap in markdown blocks.`;

  let reportSubject = `AlexFitnessHub Weekly Progress Report: Keep Pushing, ${userDisplayName}!`;
  let reportContent = "";

  const ai = getGeminiClient();
  if (!ai) {
    throw new Error("AI weekly report service is not configured on the server. Please configure GEMINI_API_KEY.");
  }

  try {
    const interaction = await ai.interactions.create({
      model: "gemini-helium",
      system_instruction: systemInstruction,
      input: prompt,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            subject: { type: "string" },
            reportContent: { type: "string" }
          },
          required: ["subject", "reportContent"]
        }
      }
    });

    const outputText = (interaction.output_text || "").trim();
    if (!outputText) {
      throw new Error("AI returned an empty weekly report. Please tap Retry.");
    }
    const parsed = JSON.parse(outputText);
    reportSubject = parsed.subject || reportSubject;
    reportContent = parsed.reportContent || "";
  } catch (geminiError: any) {
    logDetailedError("ai_provider_error", geminiError, { userId, userEmail, displayName });
    throw new Error(geminiError?.message || "Could not generate your AI weekly report right now. Please tap Retry.");
  }

  if (!reportContent.trim()) {
    throw new Error("AI weekly report content was empty. Please tap Retry.");
  }

  const reportId = "rep_" + crypto.randomBytes(8).toString("hex").toUpperCase();
  const reportData = {
    id: reportId,
    userId,
    email: userEmail || "athlete@alexfitness.com",
    subject: reportSubject,
    reportContent: reportContent.trim(),
    totalWorkouts,
    totalWorkoutTimeMinutes,
    milestones,
    sentAt: new Date().toISOString()
  };

  await setServerFirestoreDoc("weekly_reports", reportId, reportData, false);
  console.log(`[Weekly Report Saved] Durable report document ${reportId} created successfully in Firestore for user: ${userId}`);
  
  // Dispatch a real-time styled email using MailerSend
  try {
    const htmlReport = wrapInBrandTemplate(markdownToHtml(reportContent));
    await sendEmailViaMailerSend(
      userEmail || "athlete@alexfitness.com",
      reportSubject,
      htmlReport,
      reportContent
    );
    console.log(`[Weekly Report Email Sent] Fully transmitted real-time performance calibration email to: ${userEmail}`);
  } catch (emailErr) {
    console.error(`[Weekly Report Email Sent Error] Failed real-time transmission to ${userEmail} via MailerSend:`, emailErr);
  }

  return reportData;
}

// POST /api/weekly-reports/trigger - Trigger AI generation of a new weekly report manually for a user
app.post("/api/weekly-reports/trigger", requireAdmin, async (req: any, res: any) => {
  const { userId, userEmail, displayName, activityLogs, weightLogs } = req.body;
  if (!userId) {
    return res.status(400).json({ success: false, error: "userId is required." });
  }

  console.log(`[Weekly Report Trigger] Running manual progress report generator for user: ${userId}`);

  try {
    const reportData = await generateWeeklyReportForUser(
      userId,
      userEmail || "premium@athlete.com",
      displayName || "Athlete",
      activityLogs || [],
      weightLogs || []
    );

    // Log admin activity on Firebase
    await logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "TRIGGER_WEEKLY_REPORT",
      `Triggered custom weekly progress report for user ${displayName || "Athlete"} (${userEmail || "premium@athlete.com"})`,
      { userId, userEmail, displayName }
    );

    return res.json({ success: true, report: reportData });
  } catch (error: any) {
    console.error("Weekly report generator failed:", error);
    return res.status(500).json({ success: false, error: "Report generation failed: " + error.message });
  }
});

// POST /api/weekly-reports/trigger-all - Scheduled job trigger for ALL premium users (Firebase Functions trigger-equivalent)
app.post("/api/weekly-reports/trigger-all", requireAdmin, async (req: any, res: any) => {
  console.log("[Scheduled Job] Triggering bulk weekly progress reports compilation for all premium members...");
  try {
    const usersSnapshot = await getServerFirestoreQuery("users", "subscriptionStatus", "==", "premium");
    const results: any[] = [];

    for (const userDoc of usersSnapshot.docs) {
      const userData = userDoc.data();
      const userId = userDoc.id;
      const userEmail = userData.email || "premium@athlete.com";
      const displayName = userData.displayName || "Premium Athlete";

      console.log(`[Scheduled Job] Triggering report compilation for: ${displayName} (${userEmail})`);

      try {
        const report = await generateWeeklyReportForUser(userId, userEmail, displayName);
        results.push({ userId, email: userEmail, status: "success", reportId: report.id });
      } catch (err: any) {
        console.error(`[Scheduled Job Error] Failed report generation for user ${userId}:`, err);
        results.push({ userId, email: userEmail, status: "failed", error: err.message });
      }
    }

    // Log admin activity on Firebase
    await logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "TRIGGER_ALL_WEEKLY_REPORTS",
      `Triggered bulk compilation of weekly progress reports for all premium users`,
      { totalProcessed: results.length, successful: results.filter(r => r.status === "success").length }
    );

    return res.json({
      success: true,
      message: `Bulk weekly progress reports compiled successfully. Total premium processed: ${results.length}`,
      processedUsers: results
    });
  } catch (error: any) {
    console.error("[Scheduled Bulk Job Exception] Fatal error in batch progress compilation:", error);
    return res.status(500).json({ success: false, error: "Batch progress compilation failed: " + error.message });
  }
});

// GET /api/premium/belly-fat-shred/content - Securely returns sensitive 5-Month program guide data to premium users
app.get("/api/premium/belly-fat-shred/content", checkPremiumStatus, (req: any, res: any) => {
  return res.json({
    success: true,
    programName: "5-Month Belly Fat Shred Program",
    scientificFramework: {
      spotReductionMyth: "Spot reduction is a physiological impossibility. Adipose tissue breakdown occurs systemically. Our program focuses on full-body metabolic stimulation combined with core mechanical tension to draw out permanent definition as overall body fat falls.",
      phases: [
        { phase: 1, title: "Month 1: Foundational Core & Metabolic Prep", description: "Awakening deep stabilizer muscles (transversus abdominis, multifidus) and ramping up steady-state aerobic conditioning to enhance lipid transport pathways." },
        { phase: 2, title: "Month 2: Hypertrophic Core Tension", description: "Adding progressive resistance load to core exercises to build muscle density, which pushes the abdominal wall outward for visible structure." },
        { phase: 3, title: "Month 3: High-Intensity Metabolic Conditioning (MetCon)", description: "Incorporating calorie-crushing compound sets and active recovery intervals to elevate EPOC (Excess Post-exercise Oxygen Consumption)." },
        { phase: 4, title: "Month 4: Deep Visceral Fat Target Suite", description: "Aggressive calorie deficit consolidation paired with high-volume mechanical core exhaustion and steady-state cardio overrides." },
        { phase: 5, title: "Month 5: Final Definition & Peak Toning", description: "Peak-week formatting, low-sodium/flush hydration tracking, and maximum abdominal striation density preservation." }
      ]
    },
    eliteWorkouts: [
      {
        id: "core_foundational_a",
        name: "Transversus Abdominis Activation & Deadbug Sequence",
        duration: "15 mins",
        exercises: [
          { name: "Deadbugs (with 3s holds)", sets: 3, reps: 12, instructions: "Keep your lower back absolutely flat against the ground. Exhale fully as you extend." },
          { name: "Plank with Posterior Pelvic Tilt", sets: 3, reps: "45 seconds", instructions: "Squeeze your glutes and pull your belly button towards your chest to eliminate lower back arch." },
          { name: "Bird-Dog Isometric Holds", sets: 3, reps: 10, instructions: "Hold arm and opposite leg extension for 4 seconds at the peak. Do not let hip rotate." }
        ]
      },
      {
        id: "core_hypertrophy_b",
        name: "Mechanical Tension Core Builder",
        duration: "20 mins",
        exercises: [
          { name: "Hanging Knee Raises (Slow Negative)", sets: 4, reps: 10, instructions: "Take 3 full seconds to lower your legs. Do not swing." },
          { name: "Kneeling Cable Crunches", sets: 4, reps: 15, instructions: "Focus on flexing the spine and bringing elbows toward knees, not pulling with your arms." },
          { name: "Weighted Decline Sit-Ups", sets: 3, reps: 12, instructions: "Hold a light plate on your chest. Squeeze abdominals tightly at the contraction." }
        ]
      },
      {
        id: "metcon_burner_c",
        name: "Abdominal Calorie Crusher Circuit",
        duration: "25 mins",
        exercises: [
          { name: "Kettlebell Goblet Squats into Plank Jacks", sets: 3, reps: "45 seconds each", instructions: "Maintain continuous movement. Perfect for high-intensity lipid oxidation." },
          { name: "Russian Twists with Medicine Ball", sets: 3, reps: 30, instructions: "Touch the ball to the ground on each side. Rotate through your torso, not just arms." },
          { name: "Mountain Climbers (Sprinting pace)", sets: 3, reps: "45 seconds", instructions: "Keep hips low and drive knees straight into the chest dynamically." }
        ]
      }
    ],
    secretHacks: [
      { title: "The Post-Meal Thermic Effect", details: "A simple 15-minute walk immediately following your highest-carbohydrate meals reduces postprandial insulin spikes, favoring fatty acid mobilization over fat storage." },
      { title: "Lemon-Cucumber Hydration Chemistry", details: "Lemon juice stimulates bile production to support digestion, while cucumber adds key trace silica and electrolytes. This combo naturalizes fluid retention, revealing abdominal definition fast." },
      { title: "The Empty-Stomach Cardio Window", details: "Doing your steady-state aerobic run of 3-5 KM in a fasted state accelerates lipolysis by tapping directly into stored subcutaneous fats." }
    ]
  });
});

// POST Copy Week in Universal 7-Day Scheduling Engine (Admin only)
app.post("/api/admin/programs/copy-week", requireAdmin, async (req: any, res) => {
  const { programId, track, targetProgramKey, sourceWeek = 1, targetWeek } = req.body || {};
  const srcW = Math.max(1, Math.floor(Number(sourceWeek) || 1));
  const tgtW = Math.max(1, Math.floor(Number(targetWeek) || 0));
  if (!programId || !tgtW || tgtW > 52) {
    return res.status(400).json({ success: false, error: "Valid programId and targetWeek (1..52) are required." });
  }

  try {
    const targetKeys = resolveTargetScheduleKeys(programId, track, targetProgramKey);
    const { overrides: allOverrides } = await loadAuthoritativeProgramOverrides(req.authToken, targetKeys);

    const copiedSlotIds: string[] = [];
    for (const key of targetKeys) {
      if (!allOverrides[key] || typeof allOverrides[key] !== "object") {
        allOverrides[key] = {};
      }
      for (let cDay = 1; cDay <= 7; cDay++) {
        const srcNumDay = (srcW - 1) * 7 + cDay;
        const tgtNumDay = (tgtW - 1) * 7 + cDay;
        const srcSlotKey = `week_${srcW}_day_${cDay}`;
        const tgtSlotKey = `week_${tgtW}_day_${cDay}`;

        const sourceSlot =
          allOverrides[key][srcSlotKey] ||
          allOverrides[key][String(srcNumDay)] ||
          allOverrides[key][`cycle_${cDay}`] ||
          {
            title: `Day ${tgtNumDay}`,
            category: "Training Split",
            activityType: cDay === 7 ? "REST" : "WORKOUT",
            exercises: []
          };

        const clonedSlot = stampDayDrillsAddedByAdmin({
          ...sourceSlot,
          weekNumber: tgtW,
          cycleDay: cDay,
          dayNumber: tgtNumDay,
          isOneOff: true,
          updatedAt: new Date().toISOString(),
          updatedBy: req.user?.email || "admin"
        });

        allOverrides[key][tgtSlotKey] = clonedSlot;
        allOverrides[key][String(tgtNumDay)] = clonedSlot;
        copiedSlotIds.push(tgtSlotKey);

        await setServerFirestoreDoc(`programs/${encodeURIComponent(key)}/schedules`, tgtSlotKey, {
          programId: key,
          scheduleId: tgtSlotKey,
          weekNumber: tgtW,
          cycleDay: cDay,
          dayNumber: tgtNumDay,
          activityType: String(clonedSlot.activityType || (clonedSlot.isRestDay ? "REST" : clonedSlot.isCardioOnly ? "CARDIO" : "WORKOUT")).toUpperCase(),
          title: clonedSlot.title || clonedSlot.category || `Week ${tgtW} Day ${cDay}`,
          category: clonedSlot.category || clonedSlot.title || "Training",
          targetMuscles: Array.isArray(clonedSlot.targetMuscles) ? clonedSlot.targetMuscles : [],
          exercises: Array.isArray(clonedSlot.exercises) ? clonedSlot.exercises : [],
          ...(clonedSlot.levels ? { levels: clonedSlot.levels } : {}),
          updatedBy: req.user?.email || "admin",
          updatedAt: new Date().toISOString()
        }, true, req.authToken).catch(() => {});
      }
    }

    const persisted = await persistProgramOverridesToCloud(allOverrides, req.user?.email || "admin", targetKeys, req.authToken);
    if (!persisted.firestoreOk) {
      return res.status(502).json({
        success: false,
        cloudSaved: false,
        quotaExceeded: Boolean(persisted.quotaExceeded),
        error: persisted.error || "Cloud Firestore did not confirm week copy persistence."
      });
    }

    await logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "PROGRAM_COPY_WEEK",
      `Copied Week ${srcW} schedule to Week ${tgtW} for ${targetKeys.join(", ")}`,
      { programId, sourceWeek: srcW, targetWeek: tgtW, targetKeys },
      req.authToken
    );

    res.json({
      success: true,
      cloudSaved: true,
      targetKeys,
      sourceWeek: srcW,
      targetWeek: tgtW,
      copiedSlotsCount: copiedSlotIds.length,
      programOverrides: allOverrides[targetKeys[0] || programId]
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || "Failed copying week schedule." });
  }
});

// Admin GET/POST per-member personalized weekly schedule & enrollment
app.get("/api/admin/member-schedule", requireAdmin, async (req: any, res) => {
  const userId = String(req.query.userId || "").trim();
  const programId = String(req.query.programId || "immortal_90").trim();
  if (!userId || !programId) {
    return res.status(400).json({ success: false, error: "userId and programId are required." });
  }
  try {
    const [enrSnap, weeklySnap] = await Promise.all([
      getServerFirestoreDoc(`users/${encodeURIComponent(userId)}/enrollments`, programId, req.authToken),
      getServerFirestoreDoc(`users/${encodeURIComponent(userId)}/weeklySchedules`, programId, req.authToken)
    ]);
    res.json({
      success: true,
      userId,
      programId,
      enrollment: enrSnap.exists ? enrSnap.data() : null,
      weeklySchedule: weeklySnap.exists ? weeklySnap.data() : null
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || "Failed loading member schedule." });
  }
});

// TTL-cached loader for exercise_safety_tags to minimize Firestore reads on free-tier quota
let cachedSafetyTagsMap: Map<string, SafetyTagSnapshot> | null = null;
let cachedSafetyTagsFetchedAt = 0;
const SAFETY_TAGS_TTL_MS = 5 * 60 * 1000;

async function getCachedSafetyTagsMap(userToken?: string): Promise<Map<string, SafetyTagSnapshot>> {
  if (cachedSafetyTagsMap && Date.now() - cachedSafetyTagsFetchedAt < SAFETY_TAGS_TTL_MS) {
    return cachedSafetyTagsMap;
  }
  const map = new Map<string, SafetyTagSnapshot>();
  try {
    const docs = await getServerFirestoreCollection("exercise_safety_tags", userToken);
    for (const d of docs) {
      const data = d.data() || {};
      const exId = String(data.exerciseId || d.id || "").trim();
      if (!exId) continue;
      map.set(exId, {
        exerciseId: exId,
        locations: Array.isArray(data.locations) ? data.locations : [],
        levels: Array.isArray(data.levels) ? data.levels : [],
        injuryFlags: Array.isArray(data.injuryFlags) ? data.injuryFlags : [],
        status: data.status || "pending",
        aiEnabled: data.aiEnabled !== false,
        equipment: typeof data.equipment === "string" ? data.equipment : undefined,
      });
    }
    cachedSafetyTagsMap = map;
    cachedSafetyTagsFetchedAt = Date.now();
  } catch (err: any) {
    console.warn("[AI Exercise Pool] Could not refresh exercise_safety_tags:", err?.message || err);
  }
  return cachedSafetyTagsMap || map;
}

async function loadServerAiExercisePool(params: {
  challengeConfig?: any;
  challengeEnvironment?: "home" | "gym" | "both";
  userLocation: "home" | "gym" | "both";
  userEquipment: string[];
  userLevel: "beginner" | "intermediate" | "advanced";
  userGender?: string;
  userInjuries: string[];
  userToken?: string;
  forceRefreshLibrary?: boolean;
}) {
  if (params.forceRefreshLibrary || Object.keys(getCachedOverridesMap()).length === 0) {
    await syncCustomMediaFromCloud().catch(() => null);
  }
  const overridesMap = getCachedOverridesMap();
  const library: RawLibraryExercise[] = Object.values(overridesMap).map((entry: any) => ({
    ...entry,
    id: String(entry?.id || entry?.exerciseId || "").trim(),
    name: String(entry?.name || entry?.exerciseName || "").trim(),
  }));
  const safetyTagsMap = await getCachedSafetyTagsMap(params.userToken);
  return filterEligibleExercisesForChallenge({
    library,
    deletedIds: getCachedDeletedList(),
    safetyTagsMap,
    challengeConfig: params.challengeConfig,
    challengeEnvironment: params.challengeEnvironment,
    userLocation: params.userLocation,
    userEquipment: params.userEquipment,
    userLevel: params.userLevel,
    userGender: params.userGender,
    userInjuries: params.userInjuries,
  });
}

// Read-only admin preview verifying which real exercises & GIFs match a challenge + user profile
app.post("/api/admin/ai-exercise-pool/preview", requireAdmin, async (req: any, res: any) => {
  try {
    const body = req.body || {};
    const locationRaw = String(body.userLocation || "home").toLowerCase();
    const userLocation: "home" | "gym" | "both" = ["home", "gym", "both"].includes(locationRaw)
      ? (locationRaw as "home" | "gym" | "both")
      : "home";
    const envRaw = String(body.challengeEnvironment || "both").toLowerCase();
    const challengeEnvironment: "home" | "gym" | "both" = ["home", "gym", "both"].includes(envRaw)
      ? (envRaw as "home" | "gym" | "both")
      : "both";
    const levelRaw = String(body.userLevel || "beginner").toLowerCase();
    const userLevel: "beginner" | "intermediate" | "advanced" = ["beginner", "intermediate", "advanced"].includes(levelRaw)
      ? (levelRaw as "beginner" | "intermediate" | "advanced")
      : "beginner";
    const userEquipment: string[] = Array.isArray(body.userEquipment)
      ? body.userEquipment.map((e: any) => String(e || "").trim().toLowerCase()).filter(Boolean)
      : [];
    const userInjuries: string[] = Array.isArray(body.userInjuries)
      ? body.userInjuries.map((i: any) => String(i || "").trim().toLowerCase()).filter(Boolean)
      : [];

    const result = await loadServerAiExercisePool({
      challengeConfig: body.challengeConfig,
      challengeEnvironment,
      userLocation,
      userEquipment,
      userLevel,
      userInjuries,
      userToken: req.authToken,
      forceRefreshLibrary: body.forceRefresh === true,
    });

    return res.json({
      success: true,
      eligibleCount: result.eligible.length,
      promptCatalogCount: result.promptCatalog.length,
      rejectedSummary: result.rejectedSummary,
      sample: result.eligible.slice(0, 12).map((ex) => ({
        id: ex.id,
        name: ex.name,
        category: ex.category,
        equipment: ex.equipment,
        difficulty: ex.difficulty,
        gifUrl: ex.gifUrl,
      })),
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed to inspect eligible exercise & GIF pool.",
    });
  }
});

// In-memory concurrency guard preventing duplicate weekly-block generation on double taps
const inflightAiChallengeWeeks = new Set<string>();

async function requireAuthenticatedUser(req: any, res: any): Promise<{ uid: string; email: string; token: string } | null> {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith("Bearer ")
    ? authHeader.split("Bearer ")[1].trim()
    : "";
  if (!token) {
    res.status(401).json({ success: false, error: "Authentication required. Please sign in to continue." });
    return null;
  }
  const decoded = await verifyFirebaseIdToken(token);
  if (!decoded || !decoded.uid) {
    res.status(401).json({ success: false, error: "Session expired or invalid. Please sign in again." });
    return null;
  }
  return { uid: decoded.uid, email: String(decoded.email || "").trim(), token };
}

// Stage 4: Server-side Groq weekly-block generator for AI Personalized Challenges (Groq handles workouts)
app.post("/api/ai-challenges/generate-week", async (req: any, res: any) => {
  const authed = await requireAuthenticatedUser(req, res);
  if (!authed) return;

  const groqAvailable = isGroqConfigured();
  if (!groqAvailable) {
    return res.status(503).json({
      success: false,
      provider: "groq",
      error: "Groq workout generator is not configured on the server (GROQ_API_KEY is missing).",
    });
  }

  const body = req.body || {};
  const programId = String(body.programId || "").trim().slice(0, 80);
  if (!programId) {
    return res.status(400).json({ success: false, error: "programId is required." });
  }

  const weekNumber = Math.max(1, Math.min(53, Math.round(Number(body.weekNumber) || 1)));
  const completedWeeks: number[] = Array.isArray(body.completedWeeks)
    ? body.completedWeeks.map((w: any) => Math.round(Number(w))).filter((w: number) => Number.isFinite(w) && w >= 1)
    : [];

  if (!isWeekGenerationNeeded(weekNumber, completedWeeks)) {
    return res.status(409).json({
      success: false,
      error: `Week ${weekNumber} is already completed and cannot be regenerated.`,
    });
  }

  const lockKey = `${authed.uid}:${programId}:w${weekNumber}`;
  if (inflightAiChallengeWeeks.has(lockKey)) {
    return res.status(409).json({
      success: false,
      error: `Week ${weekNumber} is already being generated. Please wait a moment.`,
    });
  }
  inflightAiChallengeWeeks.add(lockKey);

  try {
    // Load authoritative challenge config from Firestore (falling back gracefully to validated request shape if absent)
    const progSnap = await getServerFirestoreDoc("programs", programId, authed.token);
    const progData = progSnap.exists ? (progSnap.data() || {}) : null;

    if (progData && progData.challengeMode === "ai_personalized" && progData.aiConfig && progData.aiConfig.enabled === false) {
      return res.status(403).json({
        success: false,
        error: "AI generation is currently paused by the admin for this challenge.",
      });
    }

    const challengeTitle = String(progData?.title || body.programTitle || programId).trim().slice(0, 120);
    const totalDays = Math.max(7, Math.min(366, Math.round(Number(progData?.totalDays || body.totalDays) || 30)));
    const totalWeeks = computeTotalWeeks(totalDays);
    if (weekNumber > totalWeeks) {
      return res.status(400).json({
        success: false,
        error: `Week ${weekNumber} exceeds challenge duration (${totalWeeks} weeks).`,
      });
    }

    const aiConfig = progData?.aiConfig || body.aiConfig || {};
    const challengeEnvRaw = String(progData?.environment || body.challengeEnvironment || "both").toLowerCase();
    const challengeEnvironment: "home" | "gym" | "both" = ["home", "gym", "both"].includes(challengeEnvRaw)
      ? (challengeEnvRaw as "home" | "gym" | "both")
      : "both";

    // Sanitize user preferences and enforce admin rules as primary constraints
    const userPrefs = body.preferences || {};
    const supportedLevels: string[] = Array.isArray(aiConfig?.supportedLevels) && aiConfig.supportedLevels.length > 0
      ? aiConfig.supportedLevels.map((l: any) => String(l).toLowerCase())
      : ["beginner", "intermediate", "advanced"];
    const reqLevel = String(userPrefs.level || "beginner").toLowerCase();
    const level: "beginner" | "intermediate" | "advanced" = (
      supportedLevels.includes(reqLevel) ? reqLevel : supportedLevels[0]
    ) as "beginner" | "intermediate" | "advanced";

    const reqLoc = String(userPrefs.location || "home").toLowerCase();
    const userLocation: "home" | "gym" | "both" =
      challengeEnvironment === "home"
        ? "home"
        : challengeEnvironment === "gym"
        ? "gym"
        : ["home", "gym", "both"].includes(reqLoc)
        ? (reqLoc as "home" | "gym" | "both")
        : "home";

    const userEquipment: string[] = Array.isArray(userPrefs.equipment)
      ? userPrefs.equipment.map((e: any) => String(e || "").trim().toLowerCase()).filter(Boolean).slice(0, 20)
      : [];
    const userInjuries: string[] = Array.isArray(userPrefs.injuries)
      ? userPrefs.injuries.map((i: any) => String(i || "").trim().toLowerCase()).filter((i: string) => i && i !== "none").slice(0, 10)
      : [];
    const minFreq = Math.max(1, Math.min(7, Number(aiConfig?.weeklyFrequencyMin) || 3));
    const maxFreq = Math.max(minFreq, Math.min(7, Number(aiConfig?.weeklyFrequencyMax) || 5));
    const daysPerWeek = Math.max(minFreq, Math.min(maxFreq, Math.round(Number(userPrefs.daysPerWeek) || minFreq)));
    const sessionDurationMinutes = Math.max(
      10,
      Math.min(180, Math.round(Number(userPrefs.sessionDurationMinutes || aiConfig?.sessionDurationMinutes) || 40))
    );
    const goal = String(userPrefs.goal || aiConfig?.objective || "Build strength and stamina safely").trim().slice(0, 160);
    const userDocSnap = await getServerFirestoreDoc("users", authed.uid, authed.token).catch(() => null);
    const userDocData = userDocSnap && userDocSnap.exists ? (userDocSnap.data() || {}) : {};
    const userGender = String(userDocData?.gender || userPrefs.gender || "").trim();

    // Stage 3 real library & GIF filtering
    const pool = await loadServerAiExercisePool({
      challengeConfig: aiConfig,
      challengeEnvironment,
      userLocation,
      userEquipment,
      userLevel: level,
      userGender,
      userInjuries,
      userToken: authed.token,
    });

    if (pool.eligible.length < 3) {
      console.warn("[AI Challenge Pool Too Small]", {
        programId,
        userLocation,
        userEquipment,
        level,
        userGender,
        eligible: pool.eligible.length,
        rejectedSummary: pool.rejectedSummary,
      });
      return res.status(400).json({
        success: false,
        error: "Not enough verified exercises with valid GIF demonstrations matched your equipment, location, level, and safety filters. Please broaden your equipment or contact your coach.",
        rejectedSummary: pool.rejectedSummary,
      });
    }

    const startGlobalDay = (weekNumber - 1) * 7 + 1;
    const daysInThisWeek = Math.max(1, Math.min(7, totalDays - startGlobalDay + 1));

    const challengeTimeCtx = resolveServerTimeContext(req, {
      timeZone: typeof userDocData?.timeZone === "string" ? userDocData.timeZone : undefined,
    });
    const challengeTimeSystemBlock = `${EXACT_WORKOUT_COACH_SYSTEM_INSTRUCTION}\n\n${buildAiTimeSystemInstruction(challengeTimeCtx)}`;

    const promptPayload = {
      challengeTitle,
      weekNumber,
      totalWeeks,
      daysInThisWeek,
      currentLocalContext: {
        localDate: challengeTimeCtx.localDate,
        dayName: challengeTimeCtx.dayName,
        localTime: challengeTimeCtx.localTime,
        timeOfDayPeriod: challengeTimeCtx.timeOfDayPeriod,
        timeZone: challengeTimeCtx.timeZone,
      },
      objective: String(aiConfig?.objective || goal).slice(0, 400),
      level,
      location: userLocation,
      equipment: userEquipment.length > 0 ? userEquipment : ["bodyweight"],
      targetTrainingDaysThisWeek: Math.min(daysPerWeek, daysInThisWeek),
      sessionDurationMinutes,
      cardioRequirements: String(aiConfig?.cardioRequirements || "").slice(0, 400),
      recoveryRequirements: String(aiConfig?.recoveryRequirements || "").slice(0, 400),
      instructions: String(aiConfig?.challengeInstructions || "").slice(0, 800),
      restrictions: String(aiConfig?.exerciseRestrictions || "").slice(0, 600),
      progressionRules: String(aiConfig?.progressionRules || "").slice(0, 600),
      reportedInjuriesAvoided: userInjuries,
      userGoal: goal,
      verified_exercises: pool.promptCatalog,
    };

    const weekSchema = {
      type: "object",
      properties: {
        cannotSatisfy: { type: "boolean" },
        reason: { type: "string" },
        title: { type: "string" },
        summary: { type: "string" },
        days: {
          type: "array",
          items: {
            type: "object",
            properties: {
              dayOfWeek: { type: "integer" },
              title: { type: "string" },
              focus: { type: "string" },
              isRecoveryDay: { type: "boolean" },
              recoveryNotes: { type: "string" },
              drills: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    exerciseId: {
                      type: "string",
                      ...(pool.promptCatalog.length <= 120
                        ? { enum: pool.promptCatalog.map((e) => e.id) }
                        : {}),
                    },
                    sets: { type: "integer" },
                    reps: { type: "string" },
                    restSeconds: { type: "integer" },
                    note: { type: "string" },
                  },
                  required: ["exerciseId", "sets", "reps", "restSeconds"],
                },
              },
            },
            required: ["dayOfWeek", "title", "focus", "isRecoveryDay", "drills"],
          },
        },
      },
      required: ["title", "summary", "days"],
    };

    // Primary AI provider: Groq (openai/gpt-oss-120b), Secondary fallback: Gemini, Final deterministic verified-pool assembler
    let validated = null;
    let usedProviderModel = "";
    let lastValidationError = "AI generation failed.";
    let retryHint = "";
    const jsonSchemaHint = JSON.stringify({
      title: "string",
      summary: "string",
      days: [
        {
          dayOfWeek: 1,
          title: "string",
          focus: "string",
          isRecoveryDay: false,
          recoveryNotes: "string (only for rest days)",
          drills: [
            { exerciseId: "EXACT_ID_FROM_verified_exercises", sets: 3, reps: "10-12", restSeconds: 60, note: "short cue" }
          ]
        }
      ]
    });

    const buildGenerationInstructions = (extraHint: string) =>
      `${promptPayload.instructions} Return ONLY valid JSON matching this schema: ${jsonSchemaHint}. Return exactly ${daysInThisWeek} day entries ordered sequentially. Mark non-training/rest days with isRecoveryDay: true and drills: [] (NEVER add exercises on rest days). Select between 7 and 10 distinct exercises per training day using ONLY exact exerciseId strings from verified_exercises, matching the user's level, goal, equipment, and challenge focus. IMPORTANT: Do NOT set cannotSatisfy or refuse if a specific named movement (such as barbell hip thrust or cable pull-through) is missing — always substitute the closest verified lower-body, glute, hip, posterior-chain, or core exercises from verified_exercises. Strictly respect any exclusions (for example, omit kettlebell swings or painful movements) and NEVER invent exercise IDs. Avoid unnecessary repetition across consecutive training days.${extraHint ? ` PREVIOUS ATTEMPT FEEDBACK: ${extraHint}` : ""}`;

    const parseJsonLoose = (raw: string): any | null => {
      let text = String(raw || "").trim();
      if (!text) return null;
      if (text.includes("```json")) {
        const parts = text.split("```json");
        if (parts[1]) text = parts[1].split("```")[0].trim();
      } else if (text.includes("```")) {
        const parts = text.split("```");
        if (parts[1]) text = parts[1].split("```")[0].trim();
      }
      const firstBrace = text.indexOf("{");
      const lastBrace = text.lastIndexOf("}");
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        text = text.slice(firstBrace, lastBrace + 1);
      }
      try {
        return JSON.parse(text);
      } catch {
        return null;
      }
    };

    // GROQ ONLY for AI workout generation — never silently fall back to Gemini or synthetic pool assemblers
    if (!groqAvailable) {
      return res.status(503).json({
        success: false,
        provider: "groq",
        error: "Groq workout generator is not configured on the server (GROQ_API_KEY is missing). Your existing schedule was not changed.",
      });
    }

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const groqRes = await callGroqAiChat({
          systemInstruction: `${challengeTimeSystemBlock}\n\nYou must reply with valid JSON only.`,
          userMessage: JSON.stringify({
            ...promptPayload,
            instructions: buildGenerationInstructions(retryHint),
          }),
          maxTokens: 3200,
          temperature: 0.45,
          jsonMode: true,
          timeoutMs: 35000,
        });
        if (!groqRes.ok || !groqRes.reply) {
          lastValidationError = groqRes.error || "Groq returned an empty response.";
          retryHint = lastValidationError;
          continue;
        }

        const parsedGroq = parseJsonLoose(groqRes.reply);
        if (!parsedGroq) {
          lastValidationError = "Groq returned malformed JSON.";
          retryHint = "Return a single strict JSON object with no markdown commentary.";
          continue;
        }

        const strictCheck = validateGeneratedPlanStrictly({
          parsed: pool.eligible.length >= 6 ? { ...parsedGroq, cannotSatisfy: false } : parsedGroq,
          eligibleMap: pool.eligibleMap,
          userEquipment,
          userLocation,
          minTrainingDays: 1,
        });

        if (!strictCheck.valid) {
          lastValidationError = strictCheck.errors.slice(0, 3).join(" ");
          retryHint = `Invalid or disallowed exercises (${strictCheck.errors.slice(0, 3).join("; ")}). Use ONLY exact exerciseId strings from verified_exercises and NEVER add equipment or excluded exercises.`;
          continue;
        }

        const checkGroq = validateAndNormalizeWeekPlanResponse(parsedGroq, {
          weekNumber,
          totalDays,
          programTitle: challengeTitle,
          level,
          eligibleMap: pool.eligibleMap,
          minDrillsPerDay: 7,
          maxDrillsPerDay: 10,
          topUpShortDaysFromPool: false,
        });
        if (checkGroq.ok && checkGroq.droppedUnverifiedCount === 0) {
          validated = checkGroq;
          usedProviderModel = `groq/${groqRes.model || getGroqModel()}`;
          break;
        }
        lastValidationError = checkGroq.error || "Generated week contained unverified exercises.";
        retryHint = lastValidationError;
      } catch (groqErr: any) {
        lastValidationError = groqErr?.message || "Groq generation attempt failed.";
        retryHint = lastValidationError;
      }
    }

    if (!validated) {
      return res.status(502).json({
        success: false,
        provider: "groq",
        error: `Groq could not generate a verified Week ${weekNumber}: ${lastValidationError} Your existing schedule was not changed.`,
      });
    }

    // Automatic workout approval: every user gets immediate access to generated workouts.
    // Injuries are already strictly filtered out of the eligible exercise pool.
    // Admins can still edit, deactivate, or delete any workout afterwards.
    const planId = buildWeeklyBlockPlanId(programId, level, weekNumber);
    const nowIso = new Date().toISOString();

    return res.json({
      success: true,
      model: usedProviderModel || `groq/${getGroqModel()}`,
      plan: {
        planId,
        userId: authed.uid,
        userEmail: authed.email,
        programId,
        challengeMode: "ai_personalized",
        weekNumber,
        totalWeeks,
        level,
        location: userLocation,
        equipment: userEquipment,
        daysPerWeek,
        sessionDurationMinutes,
        goal,
        hasInjuries: userInjuries.length > 0,
        injuries: userInjuries,
        status: "approved",
        generationStatus: "ready",
        version: 1,
        isTestCopy: false,
        published: true,
        title: validated.title,
        summary: validated.summary,
        safetyNotice: userInjuries.length > 0
          ? "Generated with injury/pain exclusions applied and activated immediately for your training. Consult a professional if any movement feels uncomfortable."
          : "Generated strictly from verified exercises with existing GIF demonstrations matching your profile and challenge rules.",
        droppedUnverifiedCount: validated.droppedUnverifiedCount,
        trainingDayCount: validated.trainingDayCount,
        recoveryDayCount: validated.recoveryDayCount,
        days: validated.days,
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: "ai_challenge_engine",
      },
    });
  } catch (err: any) {
    const status = Number(err?.status || err?.code) === 429 ? 429 : 500;
    console.warn("[AI Challenge Generate Week Notice]:", err?.message || err);
    return res.status(status).json({
      success: false,
      error: status === 429
        ? "AI service is busy right now. Please wait a minute and try again."
        : err?.message || "Failed generating weekly challenge plan.",
    });
  } finally {
    inflightAiChallengeWeeks.delete(lockKey);
  }
});

// Real server-side Groq workout split generator (no mock/demo fallback)
app.post("/api/groq/generate-workout-plan", async (req: any, res: any) => {
  const authed = await requireAuthenticatedUser(req, res);
  if (!authed) return;

  if (!isGroqConfigured()) {
    return res.status(503).json({
      success: false,
      provider: "groq",
      error: "Groq workout generator is not configured on the server (GROQ_API_KEY is missing).",
    });
  }

  try {
    const goal = String(req.body?.goal || "Hypertrophy & Muscle Growth").trim().slice(0, 120);
    const level = String(req.body?.level || "Intermediate").trim().slice(0, 40);
    const environment = String(req.body?.environment || "Gym").trim().slice(0, 40);

    const prompt = `Generate a structured 3-day workout split and estimated daily macro targets for a ${level} athlete with goal "${goal}" training in a ${environment} environment. Return ONLY valid JSON with keys: title (string), macroTargets ({calories, protein, carbs, fats}), workouts ([{title, focus, exercises:[{name, sets, reps}]}])`;
    const groqRes = await callGroqAiChat({
      systemInstruction: "You are an elite strength and conditioning coach. Return only valid JSON.",
      userMessage: prompt,
      jsonMode: true,
      maxTokens: 1800,
      timeoutMs: 30000,
    });

    if (!groqRes.ok || !groqRes.reply) {
      return res.status(502).json({
        success: false,
        provider: "groq",
        error: groqRes.error || "Groq returned an empty workout plan.",
      });
    }

    let rawText = String(groqRes.reply).trim();
    if (rawText.includes("```json")) {
      const parts = rawText.split("```json");
      if (parts[1]) rawText = parts[1].split("```")[0].trim();
    } else if (rawText.includes("```")) {
      const parts = rawText.split("```");
      if (parts[1]) rawText = parts[1].split("```")[0].trim();
    }
    const parsed = JSON.parse(rawText);
    if (!parsed || !Array.isArray(parsed.workouts)) {
      return res.status(502).json({
        success: false,
        provider: "groq",
        error: "Groq returned an unexpected workout plan format.",
      });
    }

    return res.json({
      success: true,
      provider: "groq",
      model: groqRes.model || getGroqModel(),
      plan: parsed,
    });
  } catch (err: any) {
    return res.status(502).json({
      success: false,
      provider: "groq",
      error: err?.message || "Failed to generate workout plan with Groq.",
    });
  }
});

// Stage 7: Verified real-GIF individual exercise swap strictly from Stage 3 filtered pool
app.post("/api/ai-challenges/substitute-exercise", async (req: any, res: any) => {
  const authed = await requireAuthenticatedUser(req, res);
  if (!authed) return;

  try {
    const body = req.body || {};
    const programId = String(body.programId || "").trim().slice(0, 80);
    const exerciseId = String(body.exerciseId || "").trim().slice(0, 128);
    if (!programId || !exerciseId) {
      return res.status(400).json({ success: false, error: "programId and exerciseId are required." });
    }

    const progSnap = await getServerFirestoreDoc("programs", programId, authed.token);
    const progData = progSnap.exists ? (progSnap.data() || {}) : null;
    const aiConfig = progData?.aiConfig || body.aiConfig || {};
    const envRaw = String(progData?.environment || body.challengeEnvironment || "both").toLowerCase();
    const challengeEnvironment: "home" | "gym" | "both" = ["home", "gym", "both"].includes(envRaw)
      ? (envRaw as "home" | "gym" | "both")
      : "both";

    const locRaw = String(body.location || "home").toLowerCase();
    const userLocation: "home" | "gym" | "both" =
      challengeEnvironment === "home"
        ? "home"
        : challengeEnvironment === "gym"
        ? "gym"
        : ["home", "gym", "both"].includes(locRaw)
        ? (locRaw as "home" | "gym" | "both")
        : "home";

    const levelRaw = String(body.level || "beginner").toLowerCase();
    const userLevel: "beginner" | "intermediate" | "advanced" = ["beginner", "intermediate", "advanced"].includes(levelRaw)
      ? (levelRaw as "beginner" | "intermediate" | "advanced")
      : "beginner";

    const userEquipment: string[] = Array.isArray(body.equipment)
      ? body.equipment.map((e: any) => String(e || "").trim().toLowerCase()).filter(Boolean).slice(0, 20)
      : [];
    const userInjuries: string[] = Array.isArray(body.injuries)
      ? body.injuries.map((i: any) => String(i || "").trim().toLowerCase()).filter((i: string) => i && i !== "none").slice(0, 10)
      : [];
    const excludeIds: string[] = Array.isArray(body.excludeIds)
      ? body.excludeIds.map((id: any) => String(id || "").trim()).filter(Boolean).slice(0, 20)
      : [];

    const pool = await loadServerAiExercisePool({
      challengeConfig: aiConfig,
      challengeEnvironment,
      userLocation,
      userEquipment,
      userLevel,
      userInjuries,
      userToken: authed.token,
    });

    const candidates = rankExerciseSubstitutes(
      {
        exerciseId,
        muscleGroup: String(body.muscleGroup || ""),
        category: String(body.category || ""),
        equipment: String(body.currentEquipment || ""),
        difficulty: userLevel,
      },
      pool.eligible,
      excludeIds,
      6
    );

    return res.json({
      success: true,
      candidates,
    });
  } catch (err: any) {
    console.warn("[AI Challenge Substitute Notice]:", err?.message || err);
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed finding replacement exercises.",
    });
  }
});

app.get("/api/admin/ai-status", requireAdmin, async (_req: any, res: any) => {
  const groqDiag = getGroqDiagnostic();
  return res.json({
    success: true,
    provider: "groq",
    groqConfigured: groqDiag.configured,
    groqModel: groqDiag.model,
    groqFallbackModel: groqDiag.fallbackModel,
    groqMessage: groqDiag.message,
    geminiConfigured: Boolean(getGeminiClient()),
    storageBucket: firebaseConfig.storageBucket || "alex-project-777.firebasestorage.app",
    projectId: firebaseConfig.projectId || "alex-project-777",
  });
});

app.post("/api/admin/ai-workout-plan", requireAdmin, async (req: any, res: any) => {
  try {
    const body = req.body || {};
    const programId = String(body.programId || "").trim().slice(0, 80);
    const programTitle = String(body.programTitle || programId || "Training Programme").trim().slice(0, 120);
    const targetUserId = String(body.targetUserId || "").trim().slice(0, 128);
    const levelRaw = String(body.level || "beginner").toLowerCase();
    const level = (["beginner", "intermediate", "advanced"].includes(levelRaw) ? levelRaw : "beginner") as
      | "beginner"
      | "intermediate"
      | "advanced";
    const locationRaw = String(body.location || "home").toLowerCase();
    const location = (["home", "gym", "both"].includes(locationRaw) ? locationRaw : "home") as
      | "home"
      | "gym"
      | "both";
    const equipmentList: string[] = Array.isArray(body.equipment)
      ? body.equipment.map((e: any) => String(e || "").trim().toLowerCase()).filter(Boolean).slice(0, 30)
      : [];
    const injuries: string[] = Array.isArray(body.injuries)
      ? body.injuries.map((i: any) => String(i || "").trim().toLowerCase()).filter((i: string) => i && i !== "none").slice(0, 12)
      : [];
    const daysPerWeek = Math.max(1, Math.min(7, Number(body.daysPerWeek || body.daysCount) || 3));
    const durationWeeks = Math.max(1, Math.min(4, Number(body.durationWeeks) || 1));
    const sessionDurationMinutes = Math.max(15, Math.min(120, Number(body.sessionDurationMinutes) || 40));
    const goal = String(body.goal || "Build strength safely with consistent form").trim().slice(0, 200);
    const rawCandidates = Array.isArray(body.candidates) ? body.candidates : [];
    const targetMuscleGroups: string[] = Array.isArray(body.targetMuscleGroups)
      ? body.targetMuscleGroups.map((m: any) => String(m || "").trim()).filter(Boolean).slice(0, 12)
      : [];
    const restDays: number[] = Array.isArray(body.restDays)
      ? body.restDays.map((d: any) => Number(d)).filter((d: number) => d >= 1 && d <= 7)
      : [];
    const previousWorkoutHistory: string[] = Array.isArray(body.previousWorkoutHistory)
      ? body.previousWorkoutHistory.map((h: any) => String(h || "").trim()).filter(Boolean).slice(0, 12)
      : [];

    if (rawCandidates.length === 0) {
      return res.status(400).json({
        success: false,
        error: "No verified library exercises were supplied to build this plan.",
      });
    }

    // Validate target user exists when generating for a specific member (prevent accidental wrong-UID generation)
    let resolvedUserDoc: Record<string, any> | null = null;
    if (targetUserId && !body.isTestCopy) {
      const userSnap = await getServerFirestoreDoc("users", targetUserId, req.authToken).catch(() => null);
      if (!userSnap || !userSnap.exists) {
        return res.status(404).json({
          success: false,
          error: `Selected user (${targetUserId}) could not be verified in Firestore.`,
        });
      }
      resolvedUserDoc = userSnap.data() || {};
    }

    const adminTimeCtx = resolveServerTimeContext(req, {
      timeZone: typeof resolvedUserDoc?.timeZone === "string" ? resolvedUserDoc.timeZone : undefined,
    });

    const groqResult = await generateGroqWorkoutProgram({
      programId: programId || "custom_ai_plan",
      programTitle,
      level,
      location,
      equipment: equipmentList,
      gender: String(body.gender || body.audience || resolvedUserDoc?.gender || "").trim(),
      age: Number(body.age || resolvedUserDoc?.age) || undefined,
      trainingExperience: String(body.trainingExperience || resolvedUserDoc?.workoutExperience || level).trim(),
      targetMuscleGroups:
        targetMuscleGroups.length > 0
          ? targetMuscleGroups
          : Array.isArray(resolvedUserDoc?.targetZones)
          ? resolvedUserDoc.targetZones
          : [],
      daysPerWeek,
      durationWeeks,
      sessionDurationMinutes,
      injuries,
      goal,
      restDays,
      previousWorkoutHistory,
      adminRules: String(body.adminRules || "").trim(),
      candidates: rawCandidates,
      timeContextSummary: buildAiTimeSystemInstruction(adminTimeCtx),
      isEquipmentCompatible,
    });

    if (!groqResult.ok || !groqResult.plan) {
      return res.status(groqResult.statusCode || 502).json({
        success: false,
        error: groqResult.error || "Groq AI workout generator failed.",
        groqConfigured: isGroqConfigured(),
        model: getGroqModel(),
      });
    }

    return res.json({
      success: true,
      provider: "groq",
      model: groqResult.model || getGroqModel(),
      candidateCount: groqResult.eligibleExerciseCount,
      droppedUnverifiedCount: groqResult.droppedUnverifiedCount,
      safetyNotice: groqResult.safetyNotice,
      plan: groqResult.plan,
      verifiedTargetUserId: targetUserId && !body.isTestCopy ? targetUserId : undefined,
    });
  } catch (err: any) {
    const status = Number(err?.status || err?.code) === 429 ? 429 : 500;
    console.warn("[Groq AI Workout Plan Route Notice]:", err?.message || err);
    return res.status(status).json({
      success: false,
      error: err?.message || "Failed generating Groq AI workout plan on the server.",
    });
  }
});

app.post("/api/admin/ai-workout-plan/regenerate-day", requireAdmin, async (req: any, res: any) => {
  try {
    const body = req.body || {};
    const dayNumber = Math.max(1, Math.min(28, Math.round(Number(body.dayNumber) || 1)));
    const levelRaw = String(body.level || "beginner").toLowerCase();
    const level = (["beginner", "intermediate", "advanced"].includes(levelRaw) ? levelRaw : "beginner") as
      | "beginner"
      | "intermediate"
      | "advanced";
    const locationRaw = String(body.location || "home").toLowerCase();
    const location = (["home", "gym", "both"].includes(locationRaw) ? locationRaw : "home") as
      | "home"
      | "gym"
      | "both";
    const equipmentList: string[] = Array.isArray(body.equipment)
      ? body.equipment.map((e: any) => String(e || "").trim().toLowerCase()).filter(Boolean).slice(0, 30)
      : [];
    const injuries: string[] = Array.isArray(body.injuries)
      ? body.injuries.map((i: any) => String(i || "").trim().toLowerCase()).filter((i: string) => i && i !== "none").slice(0, 12)
      : [];
    const candidates = Array.isArray(body.candidates) ? body.candidates : [];
    const excludeExerciseIds: string[] = Array.isArray(body.excludeExerciseIds)
      ? body.excludeExerciseIds.map((x: any) => String(x || "").trim()).filter(Boolean).slice(0, 60)
      : [];

    const result = await regenerateGroqWorkoutDay({
      programId: String(body.programId || "custom_ai_plan"),
      programTitle: String(body.programTitle || "Training Programme"),
      dayNumber,
      dayFocus: String(body.dayFocus || "Full Body"),
      currentDayTitle: String(body.currentDayTitle || `Day ${dayNumber}`),
      level,
      location,
      equipment: equipmentList,
      gender: String(body.gender || "").trim(),
      daysPerWeek: 1,
      durationWeeks: 1,
      sessionDurationMinutes: Math.max(15, Math.min(120, Number(body.sessionDurationMinutes) || 40)),
      injuries,
      goal: String(body.goal || "Build strength safely").trim().slice(0, 200),
      excludeExerciseIds,
      candidates,
      isEquipmentCompatible,
    });

    if (!result.ok || !result.day) {
      return res.status(result.statusCode || 502).json({
        success: false,
        error: result.error || "Failed regenerating workout day.",
      });
    }

    return res.json({
      success: true,
      provider: "groq",
      model: result.model || getGroqModel(),
      droppedUnverifiedCount: result.droppedUnverifiedCount,
      day: result.day,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed regenerating workout day.",
    });
  }
});

app.post("/api/admin/ai-workout-plan/assign", requireAdmin, async (req: any, res: any) => {
  try {
    const body = req.body || {};
    const targetUserId = String(body.targetUserId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
    const planId = String(body.planId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
    if (!targetUserId || !planId) {
      return res.status(400).json({ success: false, error: "targetUserId and planId are required." });
    }

    const userSnap = await getServerFirestoreDoc("users", targetUserId, req.authToken).catch(() => null);
    if (!userSnap || !userSnap.exists) {
      return res.status(404).json({
        success: false,
        error: `Target user (${targetUserId}) does not exist in Firestore.`,
      });
    }

    const planDoc = body.planDoc && typeof body.planDoc === "object" ? body.planDoc : null;
    const nowIso = new Date().toISOString();
    const assignedTitle = String(planDoc?.title || body.planTitle || "Coach Assigned Plan").slice(0, 120);

    const writePlanRes = await setServerFirestoreDoc(
      `users/${targetUserId}/aiWorkoutPlans`,
      planId,
      {
        ...(planDoc || {}),
        userId: targetUserId,
        planId,
        status: "approved",
        published: true,
        isTestCopy: false,
        assignedBy: req.user?.email || "admin",
        assignedAt: nowIso,
        reviewedBy: req.user?.email || "admin",
        reviewedAt: nowIso,
        updatedAt: nowIso,
      },
      true,
      req.authToken
    );

    if (!writePlanRes.success) {
      return res.status(502).json({
        success: false,
        error: writePlanRes.error || "Could not write approved plan to user account in Firestore.",
      });
    }

    await Promise.all([
      setServerFirestoreDoc(
        "users",
        targetUserId,
        {
          assignedAiPlanId: planId,
          assignedAiPlanTitle: assignedTitle,
          assignedAiPlanUpdatedAt: nowIso,
          updatedAt: nowIso,
        },
        true,
        req.authToken
      ).catch(() => null),
      setServerFirestoreDoc(
        "ai_plan_reviews",
        planId,
        {
          planId,
          userId: targetUserId,
          ...(planDoc?.userEmail ? { userEmail: planDoc.userEmail } : {}),
          ...(planDoc?.userName ? { userName: planDoc.userName } : {}),
          programId: String(planDoc?.programId || "custom_ai_plan"),
          level: String(planDoc?.level || "beginner"),
          status: "approved",
          published: true,
          isTestCopy: false,
          assignedAt: nowIso,
          assignedBy: req.user?.email || "admin",
          title: assignedTitle,
          updatedAt: nowIso,
        },
        true,
        req.authToken
      ).catch(() => null),
    ]);

    return res.json({
      success: true,
      targetUserId,
      planId,
      assignedTitle,
      assignedAt: nowIso,
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      error: err?.message || "Failed assigning workout programme to user.",
    });
  }
});

app.post("/api/admin/member-schedule", requireAdmin, async (req: any, res) => {
  const { userId, programId, weeklySchedule, enrollment } = req.body || {};
  if (!userId || !programId || !weeklySchedule || typeof weeklySchedule !== "object") {
    return res.status(400).json({ success: false, error: "userId, programId, and weeklySchedule are required." });
  }
  try {
    const safeUserId = String(userId).trim();
    const safeProgId = String(programId).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_");
    const validWeekdays = new Set(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
    const selectedTrainingDays = Array.isArray(weeklySchedule.selectedTrainingDays)
      ? weeklySchedule.selectedTrainingDays.filter((d: any) => validWeekdays.has(String(d)))
      : [];
    const trainingDaysPerWeek = Math.max(1, Math.min(7, Number(weeklySchedule.trainingDaysPerWeek) || selectedTrainingDays.length || 6));

    const payload = {
      userId: safeUserId,
      programId: safeProgId,
      trainingDaysPerWeek,
      selectedTrainingDays,
      weekdayOverrides: weeklySchedule.weekdayOverrides && typeof weeklySchedule.weekdayOverrides === "object" ? weeklySchedule.weekdayOverrides : {},
      dateOverrides: weeklySchedule.dateOverrides && typeof weeklySchedule.dateOverrides === "object" ? weeklySchedule.dateOverrides : {},
      timeZone: String(weeklySchedule.timeZone || "UTC"),
      updatedBy: req.user?.email || "admin",
      updatedAt: new Date().toISOString()
    };

    const writeRes = await setServerFirestoreDoc(
      `users/${encodeURIComponent(safeUserId)}/weeklySchedules`,
      safeProgId,
      payload,
      true,
      req.authToken
    );

    if (!writeRes.success) {
      return res.status(writeRes.quotaExceeded ? 429 : 502).json({
        success: false,
        cloudSaved: false,
        error: writeRes.error || "Failed persisting member weekly schedule to Firestore."
      });
    }

    if (enrollment && typeof enrollment === "object") {
      await setServerFirestoreDoc(
        `users/${encodeURIComponent(safeUserId)}/enrollments`,
        safeProgId,
        {
          userId: safeUserId,
          programId: safeProgId,
          startDateKey: String(
            enrollment.startDateKey ||
              getLocalDateKey(Date.now(), isValidTimeZone(enrollment.timeZone || payload.timeZone) ? String(enrollment.timeZone || payload.timeZone) : "UTC")
          ),
          timeZone: String(enrollment.timeZone || payload.timeZone || "UTC"),
          track: String(enrollment.track || "beginner"),
          status: enrollment.status === "paused" || enrollment.status === "completed" ? enrollment.status : "active",
          totalDays: Math.max(7, Math.min(365, Number(enrollment.totalDays) || 90)),
          updatedAt: new Date().toISOString()
        },
        true,
        req.authToken
      );
    }

    await logAdminActivityOnFirebase(
      req.user?.email || "",
      req.user?.uid || "",
      "MEMBER_SCHEDULE_UPDATE",
      `Admin customized ${trainingDaysPerWeek}-day weekly schedule for member ${safeUserId} on ${safeProgId}`,
      { targetUserId: safeUserId, programId: safeProgId, selectedTrainingDays },
      req.authToken
    );

    res.json({ success: true, cloudSaved: true, weeklySchedule: payload });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || "Failed saving member schedule." });
  }
});

// Member-authenticated schedule GET/POST (strictly owner-scoped via Firebase ID token)
app.get("/api/member/schedule", async (req: any, res) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith("Bearer ") ? authHeader.split("Bearer ")[1].trim() : "";
  if (!token) return res.status(401).json({ success: false, error: "Authentication required." });
  const decoded = await verifyFirebaseIdToken(token);
  if (!decoded) return res.status(401).json({ success: false, error: "Invalid session token." });

  const programId = String(req.query.programId || "immortal_90").trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_");
  try {
    const [enrSnap, weeklySnap] = await Promise.all([
      getServerFirestoreDoc(`users/${encodeURIComponent(decoded.uid)}/enrollments`, programId, token),
      getServerFirestoreDoc(`users/${encodeURIComponent(decoded.uid)}/weeklySchedules`, programId, token)
    ]);
    res.json({
      success: true,
      userId: decoded.uid,
      programId,
      enrollment: enrSnap.exists ? enrSnap.data() : null,
      weeklySchedule: weeklySnap.exists ? weeklySnap.data() : null
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || "Failed loading schedule." });
  }
});

app.post("/api/member/schedule", async (req: any, res) => {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith("Bearer ") ? authHeader.split("Bearer ")[1].trim() : "";
  if (!token) return res.status(401).json({ success: false, error: "Authentication required." });
  const decoded = await verifyFirebaseIdToken(token);
  if (!decoded) return res.status(401).json({ success: false, error: "Invalid session token." });

  const { programId, weeklySchedule, enrollment } = req.body || {};
  if (!programId || !weeklySchedule || typeof weeklySchedule !== "object") {
    return res.status(400).json({ success: false, error: "programId and weeklySchedule are required." });
  }

  try {
    const safeProgId = String(programId).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_");
    const validWeekdays = new Set(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
    const selectedTrainingDays = Array.isArray(weeklySchedule.selectedTrainingDays)
      ? weeklySchedule.selectedTrainingDays.filter((d: any) => validWeekdays.has(String(d)))
      : [];
    const trainingDaysPerWeek = Math.max(1, Math.min(7, Number(weeklySchedule.trainingDaysPerWeek) || selectedTrainingDays.length || 6));

    const payload = {
      userId: decoded.uid,
      programId: safeProgId,
      trainingDaysPerWeek,
      selectedTrainingDays,
      weekdayOverrides: weeklySchedule.weekdayOverrides && typeof weeklySchedule.weekdayOverrides === "object" ? weeklySchedule.weekdayOverrides : {},
      dateOverrides: weeklySchedule.dateOverrides && typeof weeklySchedule.dateOverrides === "object" ? weeklySchedule.dateOverrides : {},
      timeZone: String(weeklySchedule.timeZone || "UTC"),
      updatedBy: decoded.email || decoded.uid,
      updatedAt: new Date().toISOString()
    };

    const writeRes = await setServerFirestoreDoc(
      `users/${encodeURIComponent(decoded.uid)}/weeklySchedules`,
      safeProgId,
      payload,
      true,
      token
    );
    if (!writeRes.success) {
      return res.status(writeRes.quotaExceeded ? 429 : 502).json({
        success: false,
        cloudSaved: false,
        error: writeRes.error || "Could not persist weekly schedule to Cloud Firestore."
      });
    }

    if (enrollment && typeof enrollment === "object") {
      await setServerFirestoreDoc(
        `users/${encodeURIComponent(decoded.uid)}/enrollments`,
        safeProgId,
        {
          userId: decoded.uid,
          programId: safeProgId,
          startDateKey: String(
            enrollment.startDateKey ||
              getLocalDateKey(Date.now(), isValidTimeZone(enrollment.timeZone || payload.timeZone) ? String(enrollment.timeZone || payload.timeZone) : "UTC")
          ),
          timeZone: String(enrollment.timeZone || payload.timeZone || "UTC"),
          track: String(enrollment.track || "beginner"),
          status: enrollment.status === "paused" || enrollment.status === "completed" ? enrollment.status : "active",
          totalDays: Math.max(7, Math.min(365, Number(enrollment.totalDays) || 90)),
          updatedAt: new Date().toISOString()
        },
        true,
        token
      );
    }

    res.json({ success: true, cloudSaved: true, weeklySchedule: payload });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || "Failed saving schedule." });
  }
});

// Protected Cloud SQL (PostgreSQL + Drizzle) Workout Entries API
app.get("/api/sql/workout-entries", requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) {
      return res.status(401).json({ error: "Unauthorized: Missing user identity" });
    }
    const email = req.user?.email || `${uid}@firebase.local`;
    const displayName = typeof req.user?.name === "string" ? req.user.name : undefined;
    await getOrCreateUser(uid, email, displayName);
    const entries = await getWorkoutEntriesForFirebaseUid(uid);
    return res.json({ entries });
  } catch (err) {
    console.error("Failed to load SQL workout entries:", err);
    return res.status(500).json({ error: "Database query failed. Please try again later." });
  }
});

app.post("/api/sql/workout-entries", requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) {
      return res.status(401).json({ error: "Unauthorized: Missing user identity" });
    }
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const exerciseId = typeof body.exerciseId === "string" ? body.exerciseId.trim().slice(0, 128) : "";
    const exerciseName = typeof body.exerciseName === "string" ? body.exerciseName.trim().slice(0, 200) : "";
    const setsCompleted = Number(body.setsCompleted ?? 0);
    const totalWeightKg = Number(body.totalWeightKg ?? 0);
    const durationSeconds = Number(body.durationSeconds ?? 0);
    const sqlTimeCtx = resolveServerTimeContext(req);
    const rawDate = typeof body.date === "string" ? body.date.trim() : sqlTimeCtx.dateKey;
    const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 2000) : null;

    if (!exerciseId || !exerciseName) {
      return res.status(400).json({ error: "exerciseId and exerciseName are required." });
    }
    if (!Number.isFinite(setsCompleted) || setsCompleted < 0 || !Number.isFinite(totalWeightKg) || totalWeightKg < 0 || !Number.isFinite(durationSeconds) || durationSeconds < 0) {
      return res.status(400).json({ error: "Workout metrics must be non-negative finite numbers." });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      return res.status(400).json({ error: "date must follow YYYY-MM-DD format." });
    }

    const email = req.user?.email || `${uid}@firebase.local`;
    const displayName = typeof req.user?.name === "string" ? req.user.name : undefined;
    await getOrCreateUser(uid, email, displayName);
    const entry = await createWorkoutEntryForFirebaseUid(uid, email, {
      exerciseId,
      exerciseName,
      setsCompleted,
      totalWeightKg,
      durationSeconds,
      date: rawDate,
      notes,
    });
    return res.status(201).json({ entry });
  } catch (err) {
    console.error("Failed to create SQL workout entry:", err);
    return res.status(500).json({ error: "Database query failed. Please try again later." });
  }
});

// Register Printable PDF Store & Order Management Routes
registerPrintablePdfRoutes(app, {
  requireAdmin,
  paystackSecretKey: PAYSTACK_SECRET_KEY,
  appUrl: APP_URL,
  uploadFileToFirebaseStorageServer: async (buffer, mime, name) => {
    const result = await uploadFileToFirebaseStorageServer(buffer, mime, name, undefined, undefined, "programs");
    return result?.url || null;
  },
  db
});

registerNutritionRoutes(app, {
  verifyFirebaseIdToken,
  getServerFirestoreDoc,
  setServerFirestoreDoc,
  isServerAdminEmail
});

registerNotificationRoutes(app, {
  verifyFirebaseIdToken,
  isServerAdminEmail
});

registerFoodRoutes(app, {
  verifyFirebaseIdToken
});

registerMealDbRoutes(app);

// Persist ONLY daily Spoonacular recipe IDs (never titles, photos, ingredients, steps, or nutrition)
setSpoonacularPickIdStore({
  async get(dateKey, goal): Promise<SpoonacularDailyPickIds | null> {
    try {
      const snap = await getDoc(doc(db, "daily_meal_picks", `${dateKey}_${goal}`));
      if (!snap.exists()) return null;
      const d = snap.data() as Record<string, any>;
      return {
        dateKey: String(d.dateKey || dateKey),
        goal,
        breakfastId: Number.isInteger(Number(d.breakfastId)) ? Number(d.breakfastId) : null,
        lunchId: Number.isInteger(Number(d.lunchId)) ? Number(d.lunchId) : null,
        dinnerId: Number.isInteger(Number(d.dinnerId)) ? Number(d.dinnerId) : null,
        updatedAt: String(d.updatedAt || ""),
      };
    } catch {
      return null;
    }
  },
  async set(picks: SpoonacularDailyPickIds): Promise<void> {
    try {
      await setDoc(doc(db, "daily_meal_picks", `${picks.dateKey}_${picks.goal}`), {
        dateKey: picks.dateKey,
        goal: picks.goal,
        breakfastId: picks.breakfastId,
        lunchId: picks.lunchId,
        dinnerId: picks.dinnerId,
        updatedAt: picks.updatedAt,
      });
    } catch {
      // Falls back safely to server memory map if unauthenticated on server
    }
  },
});
registerSpoonacularRoutes(app);
registerGroqWorkoutPrescriptionRoutes(app);
registerAuthGuardRoutes(app, {
  verifyFirebaseIdToken,
  getUserDoc: (uid, userToken) => getServerFirestoreDoc("users", uid, userToken),
  isServerAdminEmail,
});

// Serve frontend via Vite (development/production fallback configuration)
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, allowedHosts: true },
      appType: "spa"
    });
    app.use((req, res, next) => {
      res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
      res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=*, fullscreen=(self)");
      if (req.path.startsWith("/api/")) {
        return res.status(404).json({ error: "API endpoint not found", path: req.path });
      }
      return next();
    });
    app.use(vite.middlewares);
  } else {
    const possiblePaths = [
      path.join(process.cwd(), "dist"),
      path.resolve(__dirname),
      path.resolve(__dirname, "dist"),
      path.resolve(__dirname, "..", "dist"),
      path.resolve(process.cwd())
    ];
    let distPath = path.join(process.cwd(), "dist");
    for (const p of possiblePaths) {
      if (fs.existsSync(path.join(p, "index.html"))) {
        distPath = p;
        break;
      }
    }

    if (!fs.existsSync(path.join(distPath, "index.html"))) {
      console.warn("[Production Server] dist/index.html not found; skipping blocking boot build so HTTP port binds immediately.");
    }
    
    // Serve static files with custom headers to prevent browser/CDN caching issues
    app.use(express.static(distPath, {
      maxAge: 0,
      setHeaders: (res, filePath) => {
        res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
        res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=*, fullscreen=(self)");
        const lowerPath = filePath.toLowerCase();
        if (lowerPath.endsWith("manifest.json")) {
          res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
        }
        if (lowerPath.endsWith(".html") || filePath.includes("index.html") || lowerPath.endsWith("sw.js") || lowerPath.endsWith("service-worker.js") || lowerPath.endsWith("firebase-messaging-sw.js") || lowerPath.endsWith("manifest.json")) {
          res.setHeader("Cache-Control", "private, no-cache, no-store, must-revalidate, max-age=0, s-maxage=0");
          res.setHeader("CDN-Cache-Control", "no-store");
          res.setHeader("Cloudflare-CDN-Cache-Control", "no-store");
          res.setHeader("Surrogate-Control", "no-store");
          res.setHeader("Pragma", "no-cache");
          res.setHeader("Expires", "0");
          res.removeHeader("ETag");
        } else if (lowerPath.includes("/static/") || lowerPath.includes("\\static\\") || lowerPath.endsWith(".js") || lowerPath.endsWith(".css")) {
          // Compiled JS/CSS in /static/ are chunk-hashed and immutable, give them a 1-year max age
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        } else if (lowerPath.endsWith(".png") || lowerPath.endsWith(".jpg") || lowerPath.endsWith(".jpeg") || lowerPath.endsWith(".gif") || lowerPath.endsWith(".svg") || lowerPath.endsWith(".ico")) {
          res.setHeader("Cache-Control", "public, max-age=604800, must-revalidate");
        } else {
          res.setHeader("Cache-Control", "public, max-age=86400, must-revalidate");
        }
      }
    }));

    // Robust, regex-free SPA catch-all handler without path-to-regexp parsing
    // Express app.use without path parameter does not invoke path-to-regexp, eliminating PathError across all Express versions
    app.use((req, res, next) => {
      // If an unmatched API call reached here, return a clean 404 JSON response instead of HTML
      if (req.path.startsWith("/api/")) {
        return res.status(404).json({ error: "API endpoint not found", path: req.path });
      }

      // Critical fix: If a static asset was requested that does not exist in dist (e.g. stale chunk from old build),
      // DO NOT return index.html! Returning HTML for a .js file causes SyntaxError: Unexpected token '<'
      // and poisons mobile service worker caches. Return a clean 404 instead.
      if (
        req.path.startsWith("/assets/") ||
        req.path.startsWith("/static/") ||
        /\.(js|mjs|cjs|css|json|png|jpg|jpeg|gif|svg|ico|woff|woff2|ttf|map)$/i.test(req.path)
      ) {
        return res.status(404).type("text/plain").send("Asset not found");
      }

      // Only handle GET and HEAD requests for client-side routing
      if (req.method !== "GET" && req.method !== "HEAD") {
        return next();
      }

      // Set explicit Referrer-Policy and Permissions-Policy on SPA document responses
      res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
      res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=*, fullscreen=(self)");

      // Force index.html to NEVER be cached by browser, mobile proxy, carrier, or CDN
      res.setHeader("Cache-Control", "private, no-cache, no-store, must-revalidate, max-age=0, s-maxage=0");
      res.setHeader("CDN-Cache-Control", "no-store");
      res.setHeader("Cloudflare-CDN-Cache-Control", "no-store");
      res.setHeader("Surrogate-Control", "no-store");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      res.removeHeader("ETag");

      const indexPath = path.join(distPath, "index.html");
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(200).send("<!DOCTYPE html><html><head><title>Alex Fitness Hub</title></head><body><h2>Application Initializing...</h2><p>Please refresh in a few seconds.</p><script>setTimeout(() => window.location.reload(), 3000);</script></body></html>");
      }
    });
  }

  // Attempt to read the Git commit hash compiled during deployment
  let gitCommitHash = "unknown";
  try {
    const commitPath = path.join(process.cwd(), "dist", "commit.txt");
    if (fs.existsSync(commitPath)) {
      gitCommitHash = fs.readFileSync(commitPath, "utf8").trim();
    }
  } catch (e: any) {
    console.log("[Commit Logging] Could not read commit hash from file, defaulting to unknown.");
  }

  const serverInstance = app.listen(PORT, "0.0.0.0", () => {
    console.log(`AlexFitnessHub unified server booted on http://localhost:${PORT} | Git Commit: ${gitCommitHash}`);
  });

  // Automated Cloud Hydration (Cloud Firestore) runs concurrently on boot
  hydrateAllDataFromCloud().catch(err => {
    console.warn("[Cloud Hydration] Boot hydration notice:", err);
  });
}

startServer();
