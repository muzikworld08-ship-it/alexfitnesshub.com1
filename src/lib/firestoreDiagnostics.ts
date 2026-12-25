export type FirestoreSyncState = "healthy" | "quota" | "error";

export interface CollectionUsageStats {
  collection: string;
  reads: number;
  writes: number;
  activeListeners: number;
}

export interface FirestoreDiagnosticsSnapshot {
  state: FirestoreSyncState;
  errorCode: string | null;
  errorCollection: string | null;
  errorMessage: string | null;
  errorAt: string | null;
  lastSuccessAt: string | null;
  totalReads: number;
  totalWrites: number;
  totalActiveListeners: number;
  byCollection: CollectionUsageStats[];
}

type DiagnosticsListener = () => void;

const listeners = new Set<DiagnosticsListener>();
const usageMap = new Map<string, CollectionUsageStats>();

let state: FirestoreSyncState = "healthy";
let errorCode: string | null = null;
let errorCollection: string | null = null;
let errorMessage: string | null = null;
let errorAt: string | null = null;
let lastSuccessAt: string | null = null;

function extractCollectionName(rawPath?: string | null): string {
  const clean = String(rawPath || "").trim().replace(/^\/+/, "");
  if (!clean) return "unknown";
  const parts = clean.split("/").filter(Boolean);
  // Group subcollections under readable parent/sub name when present (e.g., users/*/dailyRoutines)
  if (parts.length >= 3 && parts[0] === "users") {
    return `users/${parts[2]}`;
  }
  return parts[0] || "unknown";
}

function getOrCreateEntry(collectionName: string): CollectionUsageStats {
  const key = extractCollectionName(collectionName);
  let entry = usageMap.get(key);
  if (!entry) {
    entry = { collection: key, reads: 0, writes: 0, activeListeners: 0 };
    usageMap.set(key, entry);
  }
  return entry;
}

let notifyScheduled = false;
function scheduleNotify() {
  if (notifyScheduled) return;
  notifyScheduled = true;
  const flush = () => {
    notifyScheduled = false;
    listeners.forEach((cb) => {
      try {
        cb();
      } catch {
        // Ignore subscriber errors
      }
    });
  };
  if (typeof window !== "undefined" && typeof window.queueMicrotask === "function") {
    window.queueMicrotask(flush);
  } else {
    Promise.resolve().then(flush);
  }
}

export function recordFirestoreRead(collectionOrPath: string, count: number = 1): void {
  const safeCount = Math.max(0, Math.round(Number(count) || 0));
  if (safeCount === 0) return;
  const entry = getOrCreateEntry(collectionOrPath);
  entry.reads += safeCount;
  scheduleNotify();
}

export function recordFirestoreWrite(collectionOrPath: string, count: number = 1): void {
  const safeCount = Math.max(0, Math.round(Number(count) || 0));
  if (safeCount === 0) return;
  const entry = getOrCreateEntry(collectionOrPath);
  entry.writes += safeCount;
  scheduleNotify();
}

/**
 * Registers an active real-time onSnapshot listener for session diagnostics.
 * Returns an idempotent unregister function to call on cleanup.
 */
export function registerFirestoreListener(collectionOrPath: string): () => void {
  const entry = getOrCreateEntry(collectionOrPath);
  entry.activeListeners += 1;
  scheduleNotify();
  let closed = false;
  return () => {
    if (closed) return;
    closed = true;
    entry.activeListeners = Math.max(0, entry.activeListeners - 1);
    scheduleNotify();
  };
}

/**
 * Records a successful Firestore operation and resets any degraded/quota/error sync state back to healthy.
 */
export function recordFirestoreSuccess(): void {
  const changed = state !== "healthy" || errorCode !== null;
  state = "healthy";
  errorCode = null;
  errorCollection = null;
  errorMessage = null;
  errorAt = null;
  lastSuccessAt = new Date().toISOString();
  if (changed) {
    scheduleNotify();
  }
}

/**
 * Records a real Firestore failure (never swallowed) with collection and timestamp.
 */
export function recordFirestoreError(
  collectionOrPath: string | null | undefined,
  code: string,
  message: string,
  isQuota: boolean
): void {
  state = isQuota ? "quota" : "error";
  errorCode = code || (isQuota ? "resource-exhausted" : "unknown");
  errorCollection = extractCollectionName(collectionOrPath);
  errorMessage = String(message || "Firestore operation failed").slice(0, 240);
  errorAt = new Date().toISOString();
  scheduleNotify();
}

export function resetFirestoreUsageCounters(): void {
  usageMap.forEach((entry) => {
    entry.reads = 0;
    entry.writes = 0;
  });
  scheduleNotify();
}

export function getFirestoreDiagnostics(): FirestoreDiagnosticsSnapshot {
  const byCollection = Array.from(usageMap.values())
    .map((e) => ({ ...e }))
    .sort((a, b) => (b.reads + b.writes + b.activeListeners * 5) - (a.reads + a.writes + a.activeListeners * 5));

  let totalReads = 0;
  let totalWrites = 0;
  let totalActiveListeners = 0;
  for (const e of byCollection) {
    totalReads += e.reads;
    totalWrites += e.writes;
    totalActiveListeners += e.activeListeners;
  }

  return {
    state,
    errorCode,
    errorCollection,
    errorMessage,
    errorAt,
    lastSuccessAt,
    totalReads,
    totalWrites,
    totalActiveListeners,
    byCollection,
  };
}

export function subscribeFirestoreDiagnostics(cb: DiagnosticsListener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
