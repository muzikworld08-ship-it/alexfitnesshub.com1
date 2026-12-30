import { initializeApp, getApp, getApps } from "firebase/app";
import { getAuth, setPersistence, browserLocalPersistence, browserSessionPersistence, inMemoryPersistence } from "firebase/auth";
import { initializeFirestore, getFirestore, setLogLevel } from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import { resolveApiUrl } from "../platform/apiClient";
import {
  recordFirestoreError,
  recordFirestoreSuccess,
  recordFirestoreWrite,
} from "./firestoreDiagnostics";
import { resolveUserTimeZone } from "../utils/timezone";

// Silence benign internal gRPC idle stream cancellation messages
try {
  setLogLevel("silent");
} catch (e) {
  // Ignore
}

let firestoreQuotaCooldownUntil = 0;
const QUOTA_COOLDOWN_MS = 60_000; // Short 60s in-memory backoff instead of 24h localStorage brick

// Clear any legacy 24-hour quota lockout flags left in browser storage from prior builds
if (typeof window !== "undefined") {
  try {
    localStorage.removeItem("afh_firestore_quota_exhausted");
    sessionStorage.removeItem("afh_firestore_quota_exhausted");
  } catch {}
}

export function isFirestoreQuotaExhausted(): boolean {
  return firestoreQuotaCooldownUntil > Date.now();
}

export function markFirestoreQuotaExhausted(collectionOrPath?: string | null, message?: string): void {
  firestoreQuotaCooldownUntil = Date.now() + QUOTA_COOLDOWN_MS;
  recordFirestoreError(
    collectionOrPath || "firestore",
    "resource-exhausted",
    message || "Free Firestore daily quota reached.",
    true
  );
}

if (typeof window !== "undefined") {
  const isBenignFirestoreMessage = (msg: string) => {
    if (!msg || typeof msg !== "string") return false;
    const lower = msg.toLowerCase();

    // Record transient resource-exhausted notice without muting diagnostics indefinitely
    if (
      lower.includes("resource_exhausted") ||
      lower.includes("resource-exhausted") ||
      lower.includes("quota limit exceeded") ||
      lower.includes("quota exceeded for quota metric") ||
      lower.includes("code: 8 message: 8 resource_exhausted")
    ) {
      markFirestoreQuotaExhausted();
      return false;
    }

    return (
      lower.includes("rpc 'write' stream") ||
      lower.includes("grpcconnection rpc 'write'") ||
      lower.includes("disconnecting idle stream") ||
      lower.includes("timed out waiting for new targets") ||
      (lower.includes("rpc 'listen' stream") && lower.includes("cancelled")) ||
      lower.includes("grpcconnection rpc 'listen'") ||
      lower.includes("grpcconnection rpc") ||
      lower.includes("code: 1 message: 1 cancelled") ||
      lower.includes("auth/popup-closed-by-user") ||
      lower.includes("auth/cancelled-popup-request") ||
      lower.includes("auth/user-not-found") ||
      lower.includes("auth/invalid-credential") ||
      lower.includes("auth/email-already-in-use") ||
      lower.includes("cross-origin-opener-policy") ||
      lower.includes("cannot be called with an empty path")
    );
  };

  const extractStringFromArg = (a: any): string => {
    if (!a) return "";
    if (typeof a === "string") return a;
    if (a instanceof Error) return `${a.name || ""} ${a.message || ""} ${a.stack || ""}`;
    try {
      const str = String(a);
      const json = typeof a === "object" ? JSON.stringify(a) : "";
      const msg = a.message || "";
      const stack = a.stack || "";
      return `${str} ${json} ${msg} ${stack}`;
    } catch (e) {
      return String(a);
    }
  };

  const origConsoleError = console.error;
  console.error = function (...args: any[]) {
    const text = args.map(extractStringFromArg).join(" ");
    if (isBenignFirestoreMessage(text)) {
      // Benign idle stream cleanup by Firestore SDK or handled auth, suppress from error logs
      return;
    }
    origConsoleError.apply(console, args);
  };

  const origConsoleWarn = console.warn;
  console.warn = function (...args: any[]) {
    const text = args.map(extractStringFromArg).join(" ");
    if (isBenignFirestoreMessage(text)) {
      return;
    }
    origConsoleWarn.apply(console, args);
  };

  window.addEventListener("error", (event) => {
    const msg = `${event.message || ""} ${event.error ? extractStringFromArg(event.error) : ""}`;
    if (isBenignFirestoreMessage(msg)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason = extractStringFromArg(event.reason);
    if (isBenignFirestoreMessage(reason)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  });
}

let app;
let db: any;
let auth: any;
let storage: any;
const isMockFirebase = false;

const resolvedFirebaseApiKey =
  (firebaseConfig as any).apiKey ||
  (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_FIREBASE_API_KEY) ||
  "";

if (!resolvedFirebaseApiKey) {
  console.error("[Firebase Config Error] Missing VITE_FIREBASE_API_KEY or firebase-applet-config.json apiKey.");
}

const activeFirebaseConfig = {
  ...firebaseConfig,
  apiKey: resolvedFirebaseApiKey
};

try {
  if (getApps().length === 0) {
    app = initializeApp(activeFirebaseConfig);
  } else {
    app = getApp();
  }
  
  const dbId = activeFirebaseConfig.firestoreDatabaseId;
  try {
    db = initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
      experimentalForceLongPolling: false
    }, dbId);
  } catch (e) {
    db = getFirestore(app, dbId);
  }

  auth = getAuth(app);
  
  // Ensure authentication persistence works cleanly across iOS Safari, ITP, and Private Browsing
  setPersistence(auth, browserLocalPersistence)
    .catch(() => setPersistence(auth, browserSessionPersistence))
    .catch(() => setPersistence(auth, inMemoryPersistence))
    .catch((err) => {
      console.warn("Notice: fallback auth persistence config:", err?.message || err);
    });
  
  if (typeof window !== "undefined") {
    import("firebase/storage")
      .then(({ getStorage }) => {
        if (!storage && app) {
          storage = getStorage(
            app,
            activeFirebaseConfig.storageBucket
              ? `gs://${activeFirebaseConfig.storageBucket}`
              : undefined
          );
        }
      })
      .catch((err) => {
        console.warn("[Firebase Storage Init] Notice:", err?.message || err);
      });
  }

  if (typeof window !== "undefined" && db) {
    setTimeout(async () => {
      try {
        const { getDocFromServer, doc } = await import("firebase/firestore");
        await getDocFromServer(doc(db, "system_settings", "connection_check"));
      } catch (error: any) {
        const code = String(error?.code || "").toLowerCase();
        const msg = String(error?.message || error || "");
        const lower = msg.toLowerCase();
        if (code === "not-found" || lower.includes("does not exist")) {
          console.error(
            `[Firebase Firestore Config Error] Database "${dbId}" was not found in project "${activeFirebaseConfig.projectId}". Provision or verify the Firestore database ID.`,
            error
          );
        } else if (code === "unavailable" || lower.includes("the client is offline")) {
          console.warn(
            `[Firebase Firestore Notice] Database "${dbId}" is currently unavailable or client is offline; using cached state.`,
            msg
          );
        }
      }
    }, 2000);
  }
} catch (error: any) {
  console.warn("Notice during Firebase initialization:", error?.message || error);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  code: string;
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export interface FirebaseStructuredErrorLog {
  service: "firestore" | "storage";
  code: string;
  operation: string;
  path: string | null;
  message: string;
  uid: string | null;
  timestamp: string;
}

export function logFirebaseError(
  service: "firestore" | "storage",
  operation: string,
  path: string | null,
  error: unknown
): FirebaseStructuredErrorLog {
  const errObj = error as { code?: unknown; message?: unknown } | null;
  const code = errObj?.code ? String(errObj.code) : "unknown";
  const message = error instanceof Error ? error.message : String(error ?? "Unknown error");
  const entry: FirebaseStructuredErrorLog = {
    service,
    code,
    operation,
    path,
    message,
    uid: auth?.currentUser?.uid || null,
    timestamp: new Date().toISOString()
  };
  if (service === "storage") {
    console.warn(`[Firebase Storage Notice] Handled storage error for ${path || "unknown"}:`, entry.message);
  } else {
    console.error(`[Firebase ${service.toUpperCase()} Error]`, entry);
  }
  return entry;
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  const code = (error as { code?: unknown } | null)?.code
    ? String((error as { code?: unknown }).code)
    : "unknown";
  const errInfo: FirestoreErrorInfo = {
    code,
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid || null,
      email: auth?.currentUser?.email || null,
      emailVerified: auth?.currentUser?.emailVerified || null,
      isAnonymous: auth?.currentUser?.isAnonymous || null,
      tenantId: auth?.currentUser?.tenantId || null,
      providerInfo: auth?.currentUser?.providerData?.map((provider: any) => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  logFirebaseError("firestore", operationType, path, error);
  return errInfo;
}

/**
 * Deeply strips undefined fields from an object to prevent Firestore "invalid-argument: Unsupported field value: undefined" errors
 */
export function cleanFirestoreData<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== "object") {
    if (typeof obj === "number" && isNaN(obj)) return 0 as unknown as T;
    return obj;
  }
  if (obj instanceof Date) return obj;
  // Preserve Firestore Sentinel / FieldValue objects and Timestamps
  if ((obj as any)._methodName || typeof (obj as any).toMillis === "function" || typeof (obj as any).isEqual === "function") {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj
      .filter((item) => item !== undefined)
      .map((item) => (typeof item === "object" && item !== null ? cleanFirestoreData(item) : (typeof item === "number" && isNaN(item) ? 0 : item))) as unknown as T;
  }

  const cleaned: any = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;
    if (typeof value === "number" && isNaN(value)) {
      cleaned[key] = 0;
      continue;
    }
    if (value !== null && typeof value === "object" && !(value instanceof Date) && !(value as any)._methodName && typeof (value as any).toMillis !== "function") {
      cleaned[key] = cleanFirestoreData(value);
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

export function classifyFirestoreError(
  err: any,
  docPath?: string | null
): { code: string; message: string; isQuota: boolean } {
  const code = err?.code ? String(err.code) : "write-failed";
  const rawMsg = String(err?.message || err || "Firestore write failed");
  const lower = rawMsg.toLowerCase();
  const pathLabel = docPath || "document";

  if (
    code === "resource-exhausted" ||
    lower.includes("resource-exhausted") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota limit exceeded") ||
    lower.includes("quota exceeded")
  ) {
    return {
      code: "resource-exhausted",
      message: `Free Firestore quota reached on ${pathLabel}.`,
      isQuota: true
    };
  }

  if (code === "permission-denied" || lower.includes("permission-denied") || lower.includes("insufficient permissions")) {
    return {
      code: "permission-denied",
      message: `Permission denied on ${pathLabel}. Check sign-in session and published Firestore rules.`,
      isQuota: false
    };
  }

  if (code === "not-found" || lower.includes("does not exist")) {
    return {
      code: "not-found",
      message: `Firestore database "${activeFirebaseConfig.firestoreDatabaseId}" was not found in project "${activeFirebaseConfig.projectId}".`,
      isQuota: false
    };
  }

  if (code === "unavailable" || lower.includes("the client is offline") || lower.includes("failed to get document because the client is offline")) {
    return {
      code: "unavailable",
      message: `Cloud Firestore is currently unavailable or offline for ${pathLabel}.`,
      isQuota: false
    };
  }

  if (code === "failed-precondition" && (lower.includes("requires an index") || lower.includes("index"))) {
    return {
      code: "failed-precondition",
      message: `Missing composite index for ${pathLabel}. Publish firestore.indexes.json in Firebase Console.`,
      isQuota: false
    };
  }

  return {
    code,
    message: rawMsg,
    isQuota: false
  };
}

/**
 * Quota-resilient Firestore document write wrapper with full error diagnostics.
 * Automatically awaits Firebase Auth hydration so authenticated admin fallbacks
 * never fail prematurely with permission-denied due to unhydrated auth state.
 */
export async function safeFirestoreSetDocWithResult(
  docRef: any,
  data: any,
  options: { merge?: boolean } = { merge: true },
  bypassQuota: boolean = false
): Promise<FirestoreWriteResult & { quotaExceeded?: boolean }> {
  const docPath = docRef?.path || null;
  if (!bypassQuota && isFirestoreQuotaExhausted()) {
    console.warn(`[Firestore Quota Notice] Brief cooldown active, skipping non-critical write to ${docPath || "document"}`);
    return {
      ok: false,
      pendingSync: false,
      code: "resource-exhausted",
      quotaExceeded: true,
      docPath: docPath || undefined,
      error: "Free Firestore quota cooldown active."
    };
  }
  try {
    if (auth && !auth.currentUser) {
      await waitForVerifiedFirebaseUid(undefined, 2500);
    }
    const { setDoc } = await import("firebase/firestore");
    const cleaned = cleanFirestoreData(data);
    await setDoc(docRef, cleaned, options);
    firestoreQuotaCooldownUntil = 0;
    recordFirestoreWrite(docPath || "unknown", 1);
    recordFirestoreSuccess();
    return { ok: true, pendingSync: false, docPath: docPath || undefined };
  } catch (err: any) {
    const classified = classifyFirestoreError(err, docPath);
    console.error(`[Firestore Write Error] ${classified.code} on ${docPath || "unknown"}:`, err);
    if (classified.isQuota) {
      markFirestoreQuotaExhausted(docPath, classified.message);
      console.warn("[Firestore Quota Resiliency] Write quota reached; retrying shortly.");
      return {
        ok: false,
        pendingSync: false,
        code: "resource-exhausted",
        quotaExceeded: true,
        docPath: docPath || undefined,
        error: classified.message
      };
    }
    recordFirestoreError(docPath, classified.code, classified.message, false);
    handleFirestoreError(err, OperationType.WRITE, docPath);
    return {
      ok: false,
      pendingSync: false,
      code: classified.code,
      docPath: docPath || undefined,
      error: classified.message
    };
  }
}

export async function safeFirestoreSetDoc(
  docRef: any,
  data: any,
  options: { merge?: boolean } = { merge: true },
  bypassQuota: boolean = false
): Promise<boolean> {
  const res = await safeFirestoreSetDocWithResult(docRef, data, options, bypassQuota);
  return res.ok;
}

/**
 * Robust transaction helper with structured logging.
 */
export async function safeFirestoreTransaction<T>(
  updateFunction: (transaction: any) => Promise<T>
): Promise<T | null> {
  try {
    const { runTransaction } = await import("firebase/firestore");
    return await runTransaction(db, updateFunction);
  } catch (err: any) {
    handleFirestoreError(err, OperationType.WRITE, "transaction");
    throw err;
  }
}

export async function safeFirestoreUpdateDoc(docRef: any, data: any): Promise<boolean> {
  if (isFirestoreQuotaExhausted()) {
    return false;
  }
  const docPath = docRef?.path || null;
  try {
    if (auth && !auth.currentUser) {
      await waitForVerifiedFirebaseUid(undefined, 2500);
    }
    const { updateDoc } = await import("firebase/firestore");
    await updateDoc(docRef, cleanFirestoreData(data));
    firestoreQuotaCooldownUntil = 0;
    recordFirestoreWrite(docPath || "unknown", 1);
    recordFirestoreSuccess();
    return true;
  } catch (err: any) {
    const classified = classifyFirestoreError(err, docPath);
    if (classified.isQuota) {
      markFirestoreQuotaExhausted(docPath, classified.message);
      logFirebaseError("firestore", OperationType.UPDATE, docPath, err);
      return false;
    }
    recordFirestoreError(docPath, classified.code, classified.message, false);
    handleFirestoreError(err, OperationType.UPDATE, docPath);
    return false;
  }
}

export async function safeFirestoreAddDoc(collectionRef: any, data: any): Promise<string | null> {
  if (isFirestoreQuotaExhausted()) {
    return null;
  }
  const colPath = collectionRef?.path || null;
  try {
    if (auth && !auth.currentUser) {
      await waitForVerifiedFirebaseUid(undefined, 2500);
    }
    const { addDoc } = await import("firebase/firestore");
    const res = await addDoc(collectionRef, cleanFirestoreData(data));
    firestoreQuotaCooldownUntil = 0;
    recordFirestoreWrite(colPath || "unknown", 1);
    recordFirestoreSuccess();
    return res.id;
  } catch (err: any) {
    const classified = classifyFirestoreError(err, colPath);
    if (classified.isQuota) {
      markFirestoreQuotaExhausted(colPath, classified.message);
      logFirebaseError("firestore", OperationType.CREATE, colPath, err);
      return null;
    }
    recordFirestoreError(colPath, classified.code, classified.message, false);
    handleFirestoreError(err, OperationType.CREATE, colPath);
    return null;
  }
}

export async function safeFirestoreDeleteDoc(docRef: any): Promise<boolean> {
  if (isFirestoreQuotaExhausted()) {
    return false;
  }
  const docPath = docRef?.path || null;
  try {
    if (auth && !auth.currentUser) {
      await waitForVerifiedFirebaseUid(undefined, 2500);
    }
    const { deleteDoc } = await import("firebase/firestore");
    await deleteDoc(docRef);
    firestoreQuotaCooldownUntil = 0;
    recordFirestoreWrite(docPath || "unknown", 1);
    recordFirestoreSuccess();
    return true;
  } catch (err: any) {
    const classified = classifyFirestoreError(err, docPath);
    if (classified.isQuota) {
      markFirestoreQuotaExhausted(docPath, classified.message);
      logFirebaseError("firestore", OperationType.DELETE, docPath, err);
      return false;
    }
    recordFirestoreError(docPath, classified.code, classified.message, false);
    handleFirestoreError(err, OperationType.DELETE, docPath);
    return false;
  }
}

export type WriteSyncStatus = "idle" | "pending" | "synced" | "error";

export interface FirestoreWriteResult {
  ok: boolean;
  pendingSync: boolean;
  error?: string;
  code?: string;
  docPath?: string;
}

export async function firestoreServerTimestamp(): Promise<any> {
  try {
    const { serverTimestamp } = await import("firebase/firestore");
    return serverTimestamp();
  } catch {
    return new Date().toISOString();
  }
}

export function isQuotaErrorObject(err: any): boolean {
  const msg = String(err?.message || err || "").toLowerCase();
  const code = String(err?.code || "").toLowerCase();
  return (
    code === "resource-exhausted" ||
    msg.includes("resource-exhausted") ||
    msg.includes("resource_exhausted") ||
    msg.includes("quota limit exceeded") ||
    msg.includes("quota exceeded")
  );
}

/**
 * Result-returning Firestore write helper using serverTimestamp() injection and honest failure reporting.
 */
export async function safeFirestoreWriteWithResult(
  docRef: any,
  data: Record<string, any>,
  options: { merge?: boolean; addUpdatedAt?: boolean } = { merge: true, addUpdatedAt: true },
  bypassQuota: boolean = false
): Promise<FirestoreWriteResult> {
  const docPath = docRef?.path || null;
  if (!db || !docRef) {
    return { ok: false, pendingSync: false, error: "Firestore instance not initialized", code: "unavailable", docPath: docPath || undefined };
  }
  if (!bypassQuota && isFirestoreQuotaExhausted()) {
    return {
      ok: false,
      pendingSync: true,
      error: "Firestore write cooldown active; changes queued for retry.",
      code: "resource-exhausted",
      docPath: docPath || undefined
    };
  }
  try {
    const { setDoc, serverTimestamp } = await import("firebase/firestore");
    const payload = {
      ...data,
      ...(options.addUpdatedAt !== false ? { updatedAt: serverTimestamp() } : {})
    };
    const cleaned = cleanFirestoreData(payload);
    await setDoc(docRef, cleaned, { merge: options.merge !== false });
    firestoreQuotaCooldownUntil = 0;
    recordFirestoreWrite(docPath || "unknown", 1);
    recordFirestoreSuccess();
    return { ok: true, pendingSync: false, docPath: docPath || undefined };
  } catch (err: any) {
    const classified = classifyFirestoreError(err, docPath);
    console.error(`[Firestore Write Error] ${classified.code} on ${docPath || "unknown"}:`, err);
    if (classified.isQuota) {
      markFirestoreQuotaExhausted(docPath, classified.message);
      return {
        ok: false,
        pendingSync: true,
        error: classified.message,
        code: "resource-exhausted",
        docPath: docPath || undefined
      };
    }
    recordFirestoreError(docPath, classified.code, classified.message, false);
    handleFirestoreError(err, OperationType.WRITE, docPath);
    return {
      ok: false,
      pendingSync: false,
      error: classified.message,
      code: classified.code,
      docPath: docPath || undefined
    };
  }
}

export async function safeFirestoreBatchCommit(
  operations: Array<{ docRef: any; data: Record<string, any>; merge?: boolean }>,
  bypassQuota: boolean = false
): Promise<FirestoreWriteResult> {
  const firstDocPath = operations.map((op) => op?.docRef?.path).filter(Boolean).slice(0, 3).join(", ") || "batch";
  if (!db) {
    return { ok: false, pendingSync: false, error: "Firestore instance not initialized", code: "unavailable", docPath: firstDocPath };
  }
  if (operations.length === 0) {
    return { ok: true, pendingSync: false };
  }
  if (!bypassQuota && isFirestoreQuotaExhausted()) {
    return {
      ok: false,
      pendingSync: true,
      error: "Free Firestore quota cooldown active; batch write queued.",
      code: "resource-exhausted",
      docPath: firstDocPath
    };
  }
  try {
    const { writeBatch, serverTimestamp } = await import("firebase/firestore");
    const batch = writeBatch(db);
    for (const op of operations) {
      if (!op?.docRef) continue;
      const cleaned = cleanFirestoreData({
        ...op.data,
        updatedAt: serverTimestamp()
      });
      batch.set(op.docRef, cleaned, { merge: op.merge !== false });
    }
    await batch.commit();
    firestoreQuotaCooldownUntil = 0;
    for (const op of operations) {
      if (op?.docRef?.path) recordFirestoreWrite(op.docRef.path, 1);
    }
    recordFirestoreSuccess();
    return { ok: true, pendingSync: false, docPath: firstDocPath };
  } catch (err: any) {
    const classified = classifyFirestoreError(err, firstDocPath);
    console.error(`[Firestore Write Error] ${classified.code} on ${firstDocPath}:`, err);
    if (classified.isQuota) {
      markFirestoreQuotaExhausted(firstDocPath, classified.message);
      return {
        ok: false,
        pendingSync: true,
        error: classified.message,
        code: "resource-exhausted",
        docPath: firstDocPath
      };
    }
    recordFirestoreError(firstDocPath, classified.code, classified.message, false);
    handleFirestoreError(err, OperationType.WRITE, firstDocPath);
    return {
      ok: false,
      pendingSync: false,
      error: classified.message,
      code: classified.code,
      docPath: firstDocPath
    };
  }
}

export function sanitizeFirestoreIdSegment(raw: string): string {
  return String(raw || "default")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "default";
}

export function makeDailyRoutineDocId(programId: string, dateKey: string, dayNumber: number): string {
  return `${sanitizeFirestoreIdSegment(programId)}_${sanitizeFirestoreIdSegment(dateKey)}_d${Math.max(1, Math.floor(dayNumber))}`;
}

export function makeExerciseCompletionDocId(programId: string, dateKey: string, exerciseId: string): string {
  return `${sanitizeFirestoreIdSegment(programId)}_${sanitizeFirestoreIdSegment(dateKey)}_${sanitizeFirestoreIdSegment(exerciseId)}`;
}

function isJwtUnexpired(token: string): boolean {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    if (typeof payload?.exp === "number") {
      // Require at least 15 seconds remaining validity
      return payload.exp > Math.floor(Date.now() / 1000) + 15;
    }
    return true;
  } catch {
    return false;
  }
}

export function clearFirebaseIdToken(): void {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem("fit_id_token");
    } catch {}
  }
}

export async function getFirebaseIdToken(forceRefresh: boolean = false): Promise<string | null> {
  try {
    // Wait briefly for Firebase Auth persistence hydration if currentUser isn't populated yet
    if (auth && !auth.currentUser && typeof (auth as any).authStateReady === "function") {
      try {
        await Promise.race([
          (auth as any).authStateReady(),
          new Promise<void>((resolve) => setTimeout(resolve, 2000))
        ]);
      } catch {}
    }

    if (auth?.currentUser) {
      const freshToken = await auth.currentUser.getIdToken(forceRefresh);
      if (freshToken && typeof window !== "undefined") {
        try {
          localStorage.setItem("fit_id_token", freshToken);
        } catch {}
      }
      return freshToken;
    }

    if (typeof window !== "undefined" && !forceRefresh) {
      const stored = localStorage.getItem("fit_id_token");
      if (stored && stored.split(".").length === 3 && isJwtUnexpired(stored)) {
        return stored;
      }
    }
  } catch (err) {
    console.warn("[Firebase Auth] Could not retrieve ID token:", err);
  }
  return null;
}

/**
 * Authenticated fetch wrapper for admin endpoints.
 * Automatically injects Firebase Bearer ID token and retries once with forceRefresh=true on 401.
 */
export async function fetchWithFirebaseAuth(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const resolvedInput = typeof input === "string" ? resolveApiUrl(input) : input;
  const token = await getFirebaseIdToken(false);
  const headers = new Headers(init.headers || {});
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (!headers.has("X-User-Timezone")) {
    headers.set("X-User-Timezone", resolveUserTimeZone());
  }
  if (!headers.has("X-Client-Time-Iso")) {
    headers.set("X-Client-Time-Iso", new Date().toISOString());
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let res = await fetch(resolvedInput, { ...init, headers });
  if (res.status === 401) {
    const refreshedToken = await getFirebaseIdToken(true);
    if (refreshedToken && refreshedToken !== token) {
      const retryHeaders = new Headers(init.headers || {});
      if (!retryHeaders.has("Content-Type")) {
        retryHeaders.set("Content-Type", "application/json");
      }
      if (!retryHeaders.has("X-User-Timezone")) {
        retryHeaders.set("X-User-Timezone", resolveUserTimeZone());
      }
      if (!retryHeaders.has("X-Client-Time-Iso")) {
        retryHeaders.set("X-Client-Time-Iso", new Date().toISOString());
      }
      retryHeaders.set("Authorization", `Bearer ${refreshedToken}`);
      res = await fetch(resolvedInput, { ...init, headers: retryHeaders });
    }
  }
  return res;
}

export function getVerifiedFirebaseUid(expectedUid?: string | null): string | null {
  const currentUid = auth?.currentUser?.uid;
  if (!currentUid || typeof currentUid !== "string" || !currentUid.trim()) {
    return null;
  }
  const normalizedCurrent = currentUid.trim();
  if (expectedUid && typeof expectedUid === "string" && expectedUid.trim() !== normalizedCurrent) {
    return null;
  }
  return normalizedCurrent;
}

export async function waitForVerifiedFirebaseUid(
  expectedUid?: string | null,
  timeoutMs: number = 2500
): Promise<string | null> {
  const immediate = getVerifiedFirebaseUid(expectedUid);
  if (immediate) return immediate;

  if (auth && typeof (auth as any).authStateReady === "function") {
    try {
      await Promise.race([
        (auth as any).authStateReady(),
        new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))
      ]);
    } catch {}
  }

  return getVerifiedFirebaseUid(expectedUid);
}

export function subscribeAuthUid(cb: (uid: string | null) => void): () => void {
  if (!auth) {
    cb(null);
    return () => {};
  }
  let unsub: (() => void) | null = null;
  let cancelled = false;
  import("firebase/auth")
    .then(({ onAuthStateChanged }) => {
      if (cancelled) return;
      unsub = onAuthStateChanged(auth, (u) => {
        cb(u?.uid ? u.uid.trim() : null);
      });
    })
    .catch(() => {});
  return () => {
    cancelled = true;
    if (unsub) {
      try {
        unsub();
      } catch {}
    }
  };
}

let storageInitPromise: Promise<any> | null = null;

/**
 * Guarantees Firebase Storage is initialized before any upload or delete call,
 * eliminating the startup race where `storage` was previously undefined for 500ms.
 */
export async function ensureFirebaseStorage(): Promise<any> {
  if (storage) return storage;
  if (!app) return null;
  if (!storageInitPromise) {
    storageInitPromise = import("firebase/storage")
      .then(({ getStorage }) => {
        if (!storage && app) {
          storage = getStorage(
            app,
            activeFirebaseConfig.storageBucket
              ? `gs://${activeFirebaseConfig.storageBucket}`
              : undefined
          );
        }
        return storage;
      })
      .catch((err) => {
        storageInitPromise = null;
        console.warn("[Firebase Storage Init] Failed:", err?.message || err);
        return null;
      });
  }
  return storageInitPromise;
}

export { app, db, auth, storage, isMockFirebase };
