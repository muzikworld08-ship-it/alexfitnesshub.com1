import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import {
  cleanFirestoreData,
  db,
  getVerifiedFirebaseUid,
  handleFirestoreError,
  isMockFirebase,
  isQuotaErrorObject,
  logFirebaseError,
  OperationType,
  safeFirestoreBatchCommit,
  safeFirestoreDeleteDoc,
  safeFirestoreSetDocWithResult,
  ensureFirebaseStorage,
  waitForVerifiedFirebaseUid
} from "../lib/firebase";
import {
  recordFirestoreError,
  recordFirestoreRead,
  recordFirestoreSuccess,
  recordFirestoreWrite,
  registerFirestoreListener
} from "../lib/firestoreDiagnostics";
import {
  CardioActivityRecord,
  CardioActivityType,
  CardioChallengeItem,
  CardioComment,
  CardioGoal,
  CardioPaceProfile,
  CardioProgramme,
  CardioPublicProfile,
  GpsRoutePoint
} from "../types/cardio";
import {
  buildDefaultPaceProfile,
  buildRoutePreview,
  redactRouteEndpoints
} from "../utils/cardioAnalytics";
import { offlineCardioDb } from "../platform/offlineCardioDb";

const ROUTE_CHUNK_SIZE = 500;
const LOCAL_HISTORY_LIMIT = 80;
const inFlightSyncLocks = new Map<
  string,
  Promise<{ flushedCount: number; remainingCount: number; lastError?: string }>
>();

export function getCardioActivitiesCacheKey(uid?: string | null): string {
  return `alexfit_cardio_activities_${uid || "guest"}`;
}

export function getCardioSyncQueueKey(uid?: string | null): string {
  return `alexfit_cardio_sync_queue_${uid || "guest"}`;
}

export function getLegacyCardioLogsKey(uid?: string | null): string {
  return `alexfit_cardio_logs_${uid || "guest"}`;
}

export function getCardioGoalsCacheKey(uid?: string | null): string {
  return `alexfit_cardio_goals_${uid || "guest"}`;
}

export function getCardioPaceProfileCacheKey(uid?: string | null): string {
  return `alexfit_cardio_pace_profile_${uid || "guest"}`;
}

interface PendingSyncItem {
  activity: CardioActivityRecord;
  routePoints: GpsRoutePoint[];
  queuedAt: string;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota
  }
}

export function getCachedCardioActivities(uid?: string | null): CardioActivityRecord[] {
  return readJson<CardioActivityRecord[]>(getCardioActivitiesCacheKey(uid), []);
}

export function saveCachedCardioActivities(
  uid: string | null | undefined,
  list: CardioActivityRecord[]
): void {
  const sorted = [...list]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, LOCAL_HISTORY_LIMIT);
  writeJson(getCardioActivitiesCacheKey(uid), sorted);
  void offlineCardioDb.saveCachedActivities(uid, sorted).catch(() => {});
  syncLegacyProgressTrackerLogs(uid, sorted);
}

/**
 * Keeps existing ProgressTrackerView & HomeView `alexfit_cardio_logs_${uid}` synchronized.
 */
export function syncLegacyProgressTrackerLogs(
  uid: string | null | undefined,
  activities: CardioActivityRecord[]
): void {
  const legacyKey = getLegacyCardioLogsKey(uid);
  const existing = readJson<
    Array<{
      id: string;
      type: string;
      durationMinutes: number;
      distanceKm?: number;
      caloriesBurned: number;
      date: string;
      notes?: string;
    }>
  >(legacyKey, []);

  const mappedIds = new Set(activities.map((a) => a.id));
  const legacyOnly = existing.filter((e) => !mappedIds.has(e.id));

  const converted = activities.map((a) => ({
    id: a.id,
    type: `${a.title} (${a.distanceKm.toFixed(2)} KM)`,
    durationMinutes: Math.max(1, Math.round(a.movingTimeSec / 60)),
    distanceKm: Number(a.distanceKm.toFixed(2)),
    caloriesBurned: Math.round(a.caloriesBurned),
    date: a.date,
    notes: a.description
  }));

  const merged = [...converted, ...legacyOnly]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 100);

  writeJson(legacyKey, merged);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("afh:cardio-updated"));
  }
}

export function getPendingSyncQueue(uid?: string | null): PendingSyncItem[] {
  return readJson<PendingSyncItem[]>(getCardioSyncQueueKey(uid), []);
}

export async function getPendingSyncQueueAsync(uid?: string | null): Promise<PendingSyncItem[]> {
  const localQueue = getPendingSyncQueue(uid);
  try {
    const idbQueue = await offlineCardioDb.getPendingSyncRuns(uid);
    const byId = new Map<string, PendingSyncItem>();
    for (const row of idbQueue) {
      byId.set(row.activity.id, {
        activity: { ...row.activity, syncState: "pending" },
        routePoints: row.routePoints,
        queuedAt: row.queuedAt
      });
    }
    for (const row of localQueue) {
      if (!byId.has(row.activity.id)) {
        byId.set(row.activity.id, {
          activity: { ...row.activity, syncState: "pending" },
          routePoints: row.routePoints,
          queuedAt: row.queuedAt
        });
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.queuedAt).getTime() - new Date(a.queuedAt).getTime()
    );
  } catch {
    return localQueue;
  }
}

function setPendingSyncQueue(uid: string | null | undefined, queue: PendingSyncItem[]): void {
  writeJson(getCardioSyncQueueKey(uid), queue);
}

export function enqueuePendingCardioSync(
  uid: string | null | undefined,
  activity: CardioActivityRecord,
  routePoints: GpsRoutePoint[]
): void {
  const pendingActivity: CardioActivityRecord = { ...activity, syncState: "pending" };
  const queuedAt = new Date().toISOString();
  const existing = getPendingSyncQueue(uid).filter((q) => q.activity.id !== activity.id);
  existing.unshift({
    activity: pendingActivity,
    routePoints,
    queuedAt
  });
  setPendingSyncQueue(uid, existing.slice(0, 30));
  void offlineCardioDb
    .upsertPendingSyncRun(uid, {
      id: activity.id,
      queuedAt,
      attempts: 0,
      lastError: null,
      activity: pendingActivity,
      routePoints
    })
    .catch(() => {});
}

export function removeFromPendingSyncQueue(
  uid: string | null | undefined,
  activityId: string
): void {
  const next = getPendingSyncQueue(uid).filter((q) => q.activity.id !== activityId);
  setPendingSyncQueue(uid, next);
  void offlineCardioDb.deletePendingSyncRun(activityId).catch(() => {});
}

/**
 * Uploads cardio workout photos directly to Firebase Storage under
 * `users/${uid}/cardio/${activityId}/...` (private) or `community/${uid}/cardio/${activityId}/...` (public).
 */
export async function uploadCardioPhoto(
  file: File,
  uid: string,
  activityId: string,
  visibility: "private" | "public"
): Promise<string> {
  const verifiedUid = (await waitForVerifiedFirebaseUid(uid, 2000)) || getVerifiedFirebaseUid();
  if (!verifiedUid) {
    throw new Error("Sign in to upload workout photos to cloud storage.");
  }
  const safeName = (file.name || `photo_${Date.now()}.jpg`).replace(/[^a-zA-Z0-9._-]/g, "_");
  const lowerName = safeName.toLowerCase();
  const inferredContentType =
    file.type && file.type !== "application/octet-stream"
      ? file.type
      : lowerName.endsWith(".png")
        ? "image/png"
        : lowerName.endsWith(".webp")
          ? "image/webp"
          : lowerName.endsWith(".gif")
            ? "image/gif"
            : lowerName.endsWith(".heic")
              ? "image/heic"
              : lowerName.endsWith(".heif")
                ? "image/heif"
                : lowerName.endsWith(".avif")
                  ? "image/avif"
                  : "image/jpeg";
  const baseFolder = visibility === "public" ? "community" : "users";
  const path = `${baseFolder}/${verifiedUid}/cardio/${activityId}/${Date.now()}_${safeName}`;
  const activeStorage = await ensureFirebaseStorage();
  if (!activeStorage) {
    throw new Error("Firebase Storage is not initialized.");
  }
  const storageRef = ref(activeStorage, path);
  const uploadTask = uploadBytesResumable(storageRef, file, {
    contentType: inferredContentType,
    cacheControl: "public,max-age=31536000",
  });

  return await new Promise<string>((resolve, reject) => {
    uploadTask.on(
      "state_changed",
      undefined,
      (error) => {
        logFirebaseError("storage", "uploadBytesResumable", path, error);
        reject(error);
      },
      async () => {
        try {
          const url = await getDownloadURL(uploadTask.snapshot.ref);
          resolve(url);
        } catch (err) {
          logFirebaseError("storage", "getDownloadURL", path, err);
          reject(err);
        }
      }
    );
  });
}

const VALID_CARDIO_MODALITIES = new Set<CardioActivityType>([
  "running",
  "walking",
  "cycling",
  "hiking",
  "trail_running",
  "indoor_running",
  "indoor_cycling",
  "jump_rope",
  "cardio_intervals",
  "other_cardio"
]);

export function normalizeCardioModality(raw: string | undefined): CardioActivityType {
  const s = String(raw || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (VALID_CARDIO_MODALITIES.has(s as CardioActivityType)) {
    return s as CardioActivityType;
  }
  if (s === "run" || s === "jog" || s === "outdoor_run") return "running";
  if (s === "walk" || s === "outdoor_walk") return "walking";
  if (s === "ride" || s === "bike" || s === "bicycle") return "cycling";
  if (s === "hike") return "hiking";
  if (s === "trail" || s === "trail_run") return "trail_running";
  if (s === "indoor_run" || s === "treadmill") return "indoor_running";
  if (s === "spin" || s === "stationary_bike") return "indoor_cycling";
  if (s === "skipping" || s === "jumprope") return "jump_rope";
  if (s === "intervals" || s === "hiit") return "cardio_intervals";
  return "other_cardio";
}

export function validateCardioPayload(raw: Record<string, any>): {
  valid: boolean;
  sanitized: Record<string, any>;
  errors: string[];
} {
  const errors: string[] = [];
  const cleaned = cleanFirestoreData({ ...raw });
  delete cleaned.routePoints;

  const id = String(cleaned.id || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  const userId = String(cleaned.userId || "").trim().slice(0, 128);
  const activityType = normalizeCardioModality(cleaned.activityType);
  const rawTitle = String(cleaned.title || "").trim();
  const title = (rawTitle || `${activityType.replace(/_/g, " ")} session`).slice(0, 160);
  const nowIso = new Date().toISOString();
  const date = typeof cleaned.date === "string" && cleaned.date ? cleaned.date.slice(0, 64) : nowIso;
  const startTime = typeof cleaned.startTime === "string" && cleaned.startTime ? cleaned.startTime.slice(0, 64) : date;
  const endTime = typeof cleaned.endTime === "string" && cleaned.endTime ? cleaned.endTime.slice(0, 64) : date;

  const distanceKm = Number.isFinite(Number(cleaned.distanceKm))
    ? Math.max(0, Math.min(2000, Number(cleaned.distanceKm)))
    : 0;
  const movingTimeSec = Number.isFinite(Number(cleaned.movingTimeSec))
    ? Math.max(0, Math.min(864000, Math.round(Number(cleaned.movingTimeSec))))
    : 0;
  const elapsedTimeSec = Number.isFinite(Number(cleaned.elapsedTimeSec))
    ? Math.max(movingTimeSec, Math.min(864000, Math.round(Number(cleaned.elapsedTimeSec))))
    : movingTimeSec;
  const visibility = cleaned.visibility === "public" ? "public" : "private";

  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) errors.push("Invalid activity id.");
  if (!userId) errors.push("Missing signed-in userId.");
  if (!VALID_CARDIO_MODALITIES.has(activityType)) errors.push("Unsupported activityType.");

  const routePreview = Array.isArray(cleaned.routePreview)
    ? cleaned.routePreview
        .slice(0, 80)
        .filter((pt: any) => typeof pt?.lat === "number" && typeof pt?.lng === "number")
        .map((pt: any) => ({ lat: Number(pt.lat.toFixed(6)), lng: Number(pt.lng.toFixed(6)) }))
    : [];

  const splits = Array.isArray(cleaned.splits) ? cleaned.splits.slice(0, 500) : [];
  const photos = Array.isArray(cleaned.photos)
    ? cleaned.photos.filter((u: any) => typeof u === "string" && u.length > 0).slice(0, 10)
    : [];

  const sanitized: Record<string, any> = cleanFirestoreData({
    ...cleaned,
    id,
    userId,
    activityType,
    title,
    ...(typeof cleaned.description === "string" && cleaned.description.trim()
      ? { description: cleaned.description.trim().slice(0, 2000) }
      : {}),
    ...(typeof cleaned.userDisplayName === "string"
      ? { userDisplayName: cleaned.userDisplayName.slice(0, 120) }
      : {}),
    ...(typeof cleaned.userUsername === "string" && cleaned.userUsername.trim()
      ? { userUsername: cleaned.userUsername.trim().replace(/^@+/, "").slice(0, 60) }
      : {}),
    ...(typeof cleaned.userPhotoUrl === "string" &&
    cleaned.userPhotoUrl.trim() &&
    (!cleaned.userPhotoUrl.startsWith("data:") || cleaned.userPhotoUrl.length <= 950)
      ? { userPhotoUrl: cleaned.userPhotoUrl.slice(0, 1000) }
      : {}),
    date,
    startTime,
    endTime,
    distanceKm,
    movingTimeSec,
    elapsedTimeSec,
    visibility,
    routePreview,
    splits,
    photos,
    kudosCount: typeof cleaned.kudosCount === "number" && cleaned.kudosCount >= 0 ? cleaned.kudosCount : 0,
    commentCount: typeof cleaned.commentCount === "number" && cleaned.commentCount >= 0 ? cleaned.commentCount : 0,
    moderationStatus:
      cleaned.moderationStatus === "moderated" || cleaned.moderationStatus === "reported"
        ? cleaned.moderationStatus
        : "active",
    updatedAt: nowIso
  });

  if (typeof sanitized.description !== "string") delete sanitized.description;
  if (Object.keys(sanitized).length > 50) {
    errors.push(`Payload exceeds field limit (${Object.keys(sanitized).length}/50).`);
  }

  return { valid: errors.length === 0, sanitized, errors };
}

async function persistActivityAndChunksToFirestore(
  activity: CardioActivityRecord,
  routePoints: GpsRoutePoint[]
): Promise<{ ok: boolean; error?: string; code?: string; docPath?: string }> {
  const verifiedUid =
    getVerifiedFirebaseUid(activity.userId) ||
    (await waitForVerifiedFirebaseUid(activity.userId, 2000));
  if (!verifiedUid || !db) {
    return {
      ok: false,
      code: "unauthenticated",
      docPath: `cardio_activities/${activity.id}`,
      error: "Sign in to Firebase Auth to sync cardio sessions to the cloud."
    };
  }

  const nowIso = new Date().toISOString();
  const validation = validateCardioPayload({
    ...activity,
    userId: verifiedUid,
    syncState: "synced",
    updatedAt: nowIso
  });

  const summaryDocId = validation.sanitized.id || activity.id;
  const summaryDocPath = `cardio_activities/${summaryDocId}`;
  if (!validation.valid) {
    const errMsg = `Validation failed on ${summaryDocPath}: ${validation.errors.join(" ")}`;
    console.error("[Cardio Sync Validation Error]", errMsg, validation.sanitized);
    return { ok: false, code: "invalid-argument", docPath: summaryDocPath, error: errMsg };
  }

  const summaryRef = doc(db, "cardio_activities", summaryDocId);
  const summaryResult = await safeFirestoreSetDocWithResult(summaryRef, validation.sanitized, { merge: true });
  if (!summaryResult.ok) {
    return {
      ok: false,
      code: summaryResult.code || "write-failed",
      docPath: summaryResult.docPath || summaryDocPath,
      error: summaryResult.error || `Failed writing ${summaryDocPath}.`
    };
  }

  // Write GPS route coordinates into subcollection chunks (<= 500 points per doc)
  if (routePoints && routePoints.length > 0) {
    const ops: Array<{ docRef: any; data: Record<string, any>; merge?: boolean }> = [];
    for (let i = 0; i < routePoints.length; i += ROUTE_CHUNK_SIZE) {
      const chunkIndex = Math.floor(i / ROUTE_CHUNK_SIZE);
      const slice = routePoints.slice(i, i + ROUTE_CHUNK_SIZE).map((p) => ({
        lat: Number(p.lat.toFixed(6)),
        lng: Number(p.lng.toFixed(6)),
        alt: typeof p.alt === "number" ? Number(p.alt.toFixed(1)) : null,
        speed: typeof p.speed === "number" ? Number(p.speed.toFixed(2)) : null,
        heading: typeof p.heading === "number" ? Math.round(p.heading) : null,
        timestamp: Math.round(p.timestamp),
        ...(typeof p.hr === "number" ? { hr: Math.round(p.hr) } : {})
      }));
      const chunkRef = doc(db, "cardio_activities", summaryDocId, "route_chunks", `chunk_${chunkIndex}`);
      ops.push({
        docRef: chunkRef,
        data: {
          activityId: summaryDocId,
          userId: verifiedUid,
          chunkIndex,
          points: slice
        },
        merge: true
      });
    }
    const chunkRes = await safeFirestoreBatchCommit(ops);
    if (!chunkRes.ok) {
      return {
        ok: false,
        code: chunkRes.code || "batch-failed",
        docPath: chunkRes.docPath || `${summaryDocPath}/route_chunks`,
        error: chunkRes.error || "Saved summary, pending GPS route chunks."
      };
    }
  }

  // Sync strictly non-PII public profile stats when user shares public workouts
  if (validation.sanitized.visibility === "public") {
    void updatePublicAthleteProfileSummary(verifiedUid, activity.userDisplayName, activity.userPhotoUrl, activity.userUsername);
  }

  return { ok: true, docPath: summaryDocPath };
}

export async function saveCardioActivityIdempotent(
  activity: CardioActivityRecord,
  routePoints: GpsRoutePoint[]
): Promise<{ synced: boolean; record: CardioActivityRecord; error?: string; code?: string; docPath?: string }> {
  const uid = activity.userId;
  // 1. Save immediately locally (IndexedDB + localStorage) marked "Waiting to sync" before any network attempt
  const currentLocal = getCachedCardioActivities(uid).filter((a) => a.id !== activity.id);
  const localRecord: CardioActivityRecord = { ...activity, syncState: "pending" };

  // Cache local full route points in IndexedDB + localStorage for offline viewing & share cards
  if (routePoints.length > 0) {
    writeJson(`alexfit_cardio_route_${activity.id}`, routePoints.slice(0, 6000));
    await offlineCardioDb.saveCachedRoute(uid, activity.id, routePoints).catch(() => {});
  }

  enqueuePendingCardioSync(uid, localRecord, routePoints);
  saveCachedCardioActivities(uid, [localRecord, ...currentLocal]);

  // 2. Attempt Firestore idempotent write ONLY if online; otherwise preserve pending copy
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return {
      synced: false,
      record: localRecord,
      error: "Offline — saved on device as Waiting to sync."
    };
  }

  const res = await persistActivityAndChunksToFirestore(activity, routePoints);
  if (res.ok) {
    // Delete pending copy ONLY after Firestore confirms both summary and route chunks
    removeFromPendingSyncQueue(uid, activity.id);
    await offlineCardioDb.deletePendingSyncRun(activity.id).catch(() => {});
    const syncedRecord: CardioActivityRecord = { ...activity, syncState: "synced" };
    const refreshed = [
      syncedRecord,
      ...getCachedCardioActivities(uid).filter((a) => a.id !== activity.id)
    ];
    saveCachedCardioActivities(uid, refreshed);
    return { synced: true, record: syncedRecord };
  }

  await offlineCardioDb
    .updatePendingSyncRunAttempt(activity.id, res.error || res.code || "sync-failed")
    .catch(() => {});
  return { synced: false, record: localRecord, error: res.error, code: res.code, docPath: res.docPath };
}

export async function flushPendingCardioSyncQueue(
  uid?: string | null
): Promise<{ flushedCount: number; remainingCount: number; lastError?: string }> {
  if (!uid || !db) return { flushedCount: 0, remainingCount: 0 };

  // Single-flight per-UID mutex prevents duplicate parallel uploads when multiple lifecycle events fire together
  const existingLock = inFlightSyncLocks.get(uid);
  if (existingLock) {
    return existingLock;
  }

  const runPromise = (async () => {
    const queue = await getPendingSyncQueueAsync(uid);
    if (queue.length === 0) return { flushedCount: 0, remainingCount: 0 };

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return {
        flushedCount: 0,
        remainingCount: queue.length,
        lastError: "Device is offline."
      };
    }

    const verifiedUid =
      getVerifiedFirebaseUid(uid) || (await waitForVerifiedFirebaseUid(uid, 1800));
    if (!verifiedUid) {
      return {
        flushedCount: 0,
        remainingCount: queue.length,
        lastError: "Sign in to Firebase Auth to complete cloud sync."
      };
    }

    let flushed = 0;
    let lastError: string | undefined;
    for (const item of queue) {
      const res = await persistActivityAndChunksToFirestore(
        { ...item.activity, userId: verifiedUid },
        item.routePoints
      );
      if (res.ok) {
        // Remove pending copy strictly AFTER database confirmation
        removeFromPendingSyncQueue(uid, item.activity.id);
        await offlineCardioDb.deletePendingSyncRun(item.activity.id).catch(() => {});
        flushed += 1;
      } else {
        const errMsg = res.code
          ? `${res.code} on ${res.docPath || "cardio_activities"}: ${res.error}`
          : res.error || "Sync failed";
        lastError = errMsg;
        await offlineCardioDb
          .updatePendingSyncRunAttempt(item.activity.id, errMsg)
          .catch(() => {});
      }
    }

    const remainingQueue = await getPendingSyncQueueAsync(uid);
    const pendingIds = new Set(remainingQueue.map((q) => q.activity.id));

    if (flushed > 0) {
      const idbCached = await offlineCardioDb.getCachedActivities(uid).catch(() => []);
      const localCached = getCachedCardioActivities(uid);
      const mergedMap = new Map<string, CardioActivityRecord>();
      for (const rec of [...idbCached, ...localCached]) {
        mergedMap.set(rec.id, {
          ...rec,
          syncState: pendingIds.has(rec.id) ? "pending" : "synced"
        });
      }
      saveCachedCardioActivities(uid, Array.from(mergedMap.values()));
    }

    return {
      flushedCount: flushed,
      remainingCount: remainingQueue.length,
      lastError
    };
  })();

  inFlightSyncLocks.set(uid, runPromise);
  try {
    return await runPromise;
  } finally {
    inFlightSyncLocks.delete(uid);
  }
}

async function getOfflineMergedActivities(uid: string): Promise<CardioActivityRecord[]> {
  const [idbQueue, idbCached] = await Promise.all([
    offlineCardioDb.getPendingSyncRuns(uid).catch(() => []),
    offlineCardioDb.getCachedActivities(uid).catch(() => [])
  ]);
  const localQueue = getPendingSyncQueue(uid);
  const localCached = getCachedCardioActivities(uid);

  const byId = new Map<string, CardioActivityRecord>();
  for (const item of [...idbCached, ...localCached]) {
    byId.set(item.id, { ...item, syncState: item.syncState || "synced" });
  }
  for (const qItem of idbQueue) {
    byId.set(qItem.activity.id, { ...qItem.activity, syncState: "pending" });
  }
  for (const qItem of localQueue) {
    byId.set(qItem.activity.id, { ...qItem.activity, syncState: "pending" });
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
}

const inFlightCardioActivityLoads = new Map<string, Promise<{
  items: CardioActivityRecord[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
}>>();

export async function loadUserCardioActivitiesPage(
  uid: string,
  pageSize: number = 25,
  cursor?: QueryDocumentSnapshot | null
): Promise<{
  items: CardioActivityRecord[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
}> {
  const dedupeKey = !cursor ? `${uid}::${pageSize}` : null;
  if (dedupeKey) {
    const existingReq = inFlightCardioActivityLoads.get(dedupeKey);
    if (existingReq) return existingReq;
  }

  const run = (async (): Promise<{
    items: CardioActivityRecord[];
    lastDoc: QueryDocumentSnapshot | null;
    hasMore: boolean;
  }> => {
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
  const verifiedUid = isOffline
    ? null
    : getVerifiedFirebaseUid(uid) || (await waitForVerifiedFirebaseUid(uid, 1800));
  if (!verifiedUid || !db || isOffline) {
    const mergedOffline = cursor ? [] : await getOfflineMergedActivities(uid);
    return { items: mergedOffline, lastDoc: null, hasMore: false };
  }

  try {
    const baseRef = collection(db, "cardio_activities");
    const q = cursor
      ? query(
          baseRef,
          where("userId", "==", verifiedUid),
          orderBy("date", "desc"),
          startAfter(cursor),
          limit(pageSize)
        )
      : query(
          baseRef,
          where("userId", "==", verifiedUid),
          orderBy("date", "desc"),
          limit(pageSize)
        );

    const snap = await getDocs(q);
    const remoteItems: CardioActivityRecord[] = snap.docs.map((d) => ({
      ...(d.data() as CardioActivityRecord),
      id: d.id,
      syncState: "synced"
    }));

    if (!cursor) {
      const queueItems = (await getPendingSyncQueueAsync(uid)).map((qItem) => qItem.activity);
      const seenIds = new Set([...remoteItems.map((r) => r.id), ...queueItems.map((q) => q.id)]);
      const seenFingerprints = new Set(
        [...remoteItems, ...queueItems].map(
          (item) => `${String(item.date || "").slice(0, 10)}_${Number(item.distanceKm || 0).toFixed(2)}`
        )
      );

      // Recover legacy saved cardio diary entries without double counting
      const legacyEntries = readJson<
        Array<{
          id: string;
          type: string;
          durationMinutes: number;
          distanceKm?: number;
          caloriesBurned: number;
          date: string;
          notes?: string;
        }>
      >(getLegacyCardioLogsKey(uid), []);

      const recoveredLegacy: CardioActivityRecord[] = legacyEntries
        .filter((entry) => {
          if (!entry || !entry.id || seenIds.has(entry.id)) return false;
          const dist = Number(entry.distanceKm || 0);
          const fp = `${String(entry.date || "").slice(0, 10)}_${dist.toFixed(2)}`;
          if (dist > 0 && seenFingerprints.has(fp)) return false;
          return true;
        })
        .map((entry) => {
          const distKm = Number(entry.distanceKm || 0);
          const movingSec = Math.max(60, Math.round(Number(entry.durationMinutes || 1) * 60));
          const titleRaw = String(entry.type || "Cardio Session").replace(/\s*\([^)]*KM\)\s*$/i, "").trim();
          const lower = titleRaw.toLowerCase();
          const actType: CardioActivityRecord["activityType"] =
            lower.includes("walk")
              ? "walking"
              : lower.includes("cycl") || lower.includes("ride") || lower.includes("bike")
              ? "cycling"
              : lower.includes("hik")
              ? "hiking"
              : lower.includes("trail")
              ? "trail_running"
              : "running";
          const isoDate = entry.date || new Date().toISOString();
          const avgSpeedKmh = movingSec > 0 ? Number(((distKm / movingSec) * 3600).toFixed(2)) : 0;
          return {
            id: entry.id,
            userId: verifiedUid,
            userDisplayName: "Athlete",
            title: titleRaw || "Cardio Activity",
            description: entry.notes || "",
            activityType: actType,
            date: isoDate,
            startTime: isoDate,
            endTime: isoDate,
            distanceKm: Number(distKm.toFixed(2)),
            movingTimeSec: movingSec,
            elapsedTimeSec: movingSec,
            avgPaceSecPerKm: distKm > 0.05 ? Math.round(movingSec / distKm) : 0,
            avgSpeedKmh,
            maxSpeedKmh: avgSpeedKmh,
            elevationGainM: 0,
            caloriesBurned: Math.round(Number(entry.caloriesBurned || 0)),
            splits: [],
            hasHeartRate: false,
            routePreview: [],
            routePointCount: 0,
            photos: [],
            visibility: "private",
            kudosCount: 0,
            commentCount: 0,
            moderationStatus: "active",
            isManualOrIndoor: true,
            syncState: "synced",
            createdAt: isoDate,
            updatedAt: isoDate,
          };
        });

      const merged = [
        ...queueItems.filter((qItem) => !remoteItems.some((r) => r.id === qItem.id)),
        ...remoteItems,
        ...recoveredLegacy,
      ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

      saveCachedCardioActivities(uid, merged);
      return {
        items: merged,
        lastDoc: snap.docs[snap.docs.length - 1] || null,
        hasMore: snap.docs.length === pageSize
      };
    }

    return {
      items: remoteItems,
      lastDoc: snap.docs[snap.docs.length - 1] || null,
      hasMore: snap.docs.length === pageSize
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "cardio_activities");
    const mergedOffline = cursor ? [] : await getOfflineMergedActivities(uid);
    return { items: mergedOffline, lastDoc: null, hasMore: false };
  }
  })();

  if (dedupeKey) {
    inFlightCardioActivityLoads.set(dedupeKey, run);
    run.finally(() => inFlightCardioActivityLoads.delete(dedupeKey));
  }
  return run;
}

export async function loadActivityRoutePoints(
  activityId: string,
  options?: { skipRemote?: boolean }
): Promise<GpsRoutePoint[]> {
  const idbRoute = await offlineCardioDb.getCachedRoute(activityId).catch(() => null);
  const local =
    idbRoute && idbRoute.length > 0
      ? idbRoute
      : readJson<GpsRoutePoint[]>(`alexfit_cardio_route_${activityId}`, []);
  if (
    !activityId ||
    options?.skipRemote ||
    !db ||
    isMockFirebase ||
    (typeof navigator !== "undefined" && !navigator.onLine)
  ) {
    return local;
  }

  // Never query route_chunks before Firebase Auth has a verified signed-in user.
  const verifiedUid = getVerifiedFirebaseUid();
  if (!verifiedUid) {
    return local;
  }

  try {
    const chunksSnap = await getDocs(
      query(
        collection(db, "cardio_activities", activityId, "route_chunks"),
        orderBy("chunkIndex", "asc"),
        limit(30)
      )
    );
    if (chunksSnap.empty) return local;
    const combined: GpsRoutePoint[] = [];
    chunksSnap.forEach((docSnap) => {
      const data = docSnap.data();
      if (Array.isArray(data?.points)) {
        combined.push(...data.points);
      }
    });
    if (combined.length > 0) {
      writeJson(`alexfit_cardio_route_${activityId}`, combined);
      void offlineCardioDb.saveCachedRoute(undefined, activityId, combined).catch(() => {});
      return combined;
    }
    return local;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "permission-denied" && (!getVerifiedFirebaseUid() || local.length > 0)) {
      return local;
    }
    handleFirestoreError(
      err,
      OperationType.LIST,
      `cardio_activities/${activityId}/route_chunks`
    );
    return local;
  }
}

export async function updateCardioActivityMetadata(
  uid: string,
  activityId: string,
  updates: Partial<Pick<CardioActivityRecord, "title" | "description" | "visibility" | "photos">>
): Promise<boolean> {
  const cached = getCachedCardioActivities(uid);
  const localRoute = readJson<GpsRoutePoint[]>(`alexfit_cardio_route_${activityId}`, []);
  const next = cached.map((item) => {
    if (item.id !== activityId) return item;
    const nextVis = updates.visibility ?? item.visibility;
    let nextPreview = item.routePreview;
    if (updates.visibility && localRoute.length >= 2) {
      nextPreview =
        nextVis === "public"
          ? buildRoutePreview(redactRouteEndpoints(localRoute, 150), 40)
          : buildRoutePreview(localRoute, 40);
    } else if (updates.visibility === "public" && item.routePreview.length >= 3) {
      const asPts: GpsRoutePoint[] = item.routePreview.map((p, i) => ({
        lat: p.lat,
        lng: p.lng,
        timestamp: i * 1000
      }));
      nextPreview = buildRoutePreview(redactRouteEndpoints(asPts, 150), 40);
    }
    return {
      ...item,
      ...updates,
      routePreview: nextPreview,
      updatedAt: new Date().toISOString()
    };
  });
  saveCachedCardioActivities(uid, next);

  if (!db) return false;
  const target = next.find((a) => a.id === activityId);
  if (!target) return false;

  const nowIso = new Date().toISOString();
  const validation = validateCardioPayload({
    ...target,
    updatedAt: nowIso
  });

  const res = await safeFirestoreSetDocWithResult(
    doc(db, "cardio_activities", activityId),
    validation.sanitized,
    { merge: true }
  );
  if (res.ok && target.visibility === "public") {
    void updatePublicAthleteProfileSummary(
      target.userId,
      target.userDisplayName,
      target.userPhotoUrl,
      target.userUsername
    );
  }
  return res.ok;
}

export async function deleteCardioActivityById(
  uid: string | null | undefined,
  activityId: string
): Promise<boolean> {
  const cached = getCachedCardioActivities(uid).filter((a) => a.id !== activityId);
  saveCachedCardioActivities(uid, cached);
  removeFromPendingSyncQueue(uid, activityId);
  void offlineCardioDb.deleteCachedActivity(activityId).catch(() => {});
  try {
    localStorage.removeItem(`alexfit_cardio_route_${activityId}`);
  } catch {}

  if (!uid || !db) return true;
  const verifiedUid = getVerifiedFirebaseUid(uid);
  if (!verifiedUid) return true;

  try {
    // Delete route chunks first so rules checking parent still pass cleanly
    const chunksSnap = await getDocs(
      collection(db, "cardio_activities", activityId, "route_chunks")
    );
    for (const chunkDoc of chunksSnap.docs) {
      await safeFirestoreDeleteDoc(chunkDoc.ref);
    }
    await deleteDoc(doc(db, "cardio_activities", activityId));
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `cardio_activities/${activityId}`);
    return false;
  }
}

// =========================================================================
// GOALS & PACE ZONES
// =========================================================================

const inFlightCardioGoalsLoads = new Map<string, Promise<CardioGoal[]>>();

export async function loadCardioGoals(uid?: string | null): Promise<CardioGoal[]> {
  const cached = readJson<CardioGoal[]>(getCardioGoalsCacheKey(uid), []);
  if (!uid || !db) return cached;
  const existingReq = inFlightCardioGoalsLoads.get(uid);
  if (existingReq) return existingReq;

  const task = (async () => {
    const verifiedUid = await waitForVerifiedFirebaseUid(uid);
    if (!verifiedUid) return cached;

    try {
      const snap = await getDocs(
        query(collection(db, "cardio_goals"), where("userId", "==", verifiedUid), limit(30))
      );
      const items = snap.docs.map((d) => d.data() as CardioGoal);
      writeJson(getCardioGoalsCacheKey(uid), items);
      return items;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, "cardio_goals");
      return cached;
    }
  })().finally(() => {
    inFlightCardioGoalsLoads.delete(uid);
  });

  inFlightCardioGoalsLoads.set(uid, task);
  return task;
}

export async function saveCardioGoal(goal: CardioGoal): Promise<boolean> {
  const cached = readJson<CardioGoal[]>(getCardioGoalsCacheKey(goal.userId), []).filter(
    (g) => g.id !== goal.id
  );
  const next = [goal, ...cached];
  writeJson(getCardioGoalsCacheKey(goal.userId), next);

  const verifiedUid = getVerifiedFirebaseUid(goal.userId);
  if (!verifiedUid || !db) return true;

  const res = await safeFirestoreSetDocWithResult(
    doc(db, "cardio_goals", goal.id),
    cleanFirestoreData({ ...goal, userId: verifiedUid }),
    { merge: true }
  );
  return res.ok;
}

export async function deleteCardioGoal(uid: string, goalId: string): Promise<boolean> {
  const next = readJson<CardioGoal[]>(getCardioGoalsCacheKey(uid), []).filter(
    (g) => g.id !== goalId
  );
  writeJson(getCardioGoalsCacheKey(uid), next);

  const verifiedUid = getVerifiedFirebaseUid(uid);
  if (!verifiedUid || !db) return true;
  return await safeFirestoreDeleteDoc(doc(db, "cardio_goals", goalId));
}

const inFlightCardioPaceLoads = new Map<string, Promise<CardioPaceProfile>>();

export async function loadCardioPaceProfile(uid?: string | null): Promise<CardioPaceProfile> {
  const fallback = buildDefaultPaceProfile(uid || "guest");
  const cached = readJson<CardioPaceProfile | null>(getCardioPaceProfileCacheKey(uid), null);
  if (!uid || !db) return cached || fallback;

  const existingReq = inFlightCardioPaceLoads.get(uid);
  if (existingReq) return existingReq;

  const task = (async () => {
    const verifiedUid = await waitForVerifiedFirebaseUid(uid);
    if (!verifiedUid) return cached || fallback;

    try {
      const snap = await getDoc(doc(db, "cardio_pace_profiles", verifiedUid));
      if (snap.exists()) {
        const profile = snap.data() as CardioPaceProfile;
        writeJson(getCardioPaceProfileCacheKey(uid), profile);
        return profile;
      }
      return cached || fallback;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `cardio_pace_profiles/${verifiedUid}`);
      return cached || fallback;
    }
  })().finally(() => {
    inFlightCardioPaceLoads.delete(uid);
  });

  inFlightCardioPaceLoads.set(uid, task);
  return task;
}

export async function saveCardioPaceProfile(profile: CardioPaceProfile): Promise<boolean> {
  writeJson(getCardioPaceProfileCacheKey(profile.userId), profile);
  const verifiedUid = getVerifiedFirebaseUid(profile.userId);
  if (!verifiedUid || !db) return true;

  const res = await safeFirestoreSetDocWithResult(
    doc(db, "cardio_pace_profiles", verifiedUid),
    cleanFirestoreData({ ...profile, userId: verifiedUid }),
    { merge: true }
  );
  return res.ok;
}

// =========================================================================
// COMMUNITY FEED, KUDOS, COMMENTS, FOLLOWS & CHALLENGES
// =========================================================================

export async function loadPublicCardioFeed(limitCount: number = 30): Promise<CardioActivityRecord[]> {
  if (!db) return [];
  const verifiedUid = await waitForVerifiedFirebaseUid();
  if (!verifiedUid) return [];
  try {
    const snap = await getDocs(
      query(
        collection(db, "cardio_activities"),
        where("visibility", "==", "public"),
        where("moderationStatus", "==", "active"),
        orderBy("date", "desc"),
        limit(limitCount)
      )
    );
    return snap.docs.map((d) => ({ ...(d.data() as CardioActivityRecord), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "cardio_activities_public");
    return [];
  }
}

export async function toggleCardioKudo(
  activity: CardioActivityRecord,
  uid: string,
  displayName: string
): Promise<{ ok: boolean; hasKudo: boolean; newCount: number; error?: string }> {
  if (!db) {
    return { ok: false, hasKudo: false, newCount: activity.kudosCount || 0, error: "Offline — sign in & reconnect to send kudos." };
  }
  const verifiedUid = getVerifiedFirebaseUid(uid);
  if (!verifiedUid) {
    return { ok: false, hasKudo: false, newCount: activity.kudosCount || 0, error: "Sign in required to give kudos." };
  }

  const kudoId = `${activity.id}_${verifiedUid}`;
  const kudoRef = doc(db, "cardio_kudos", kudoId);
  const actRef = doc(db, "cardio_activities", activity.id);

  try {
    const existing = await getDoc(kudoRef);
    recordFirestoreRead("cardio_kudos", 1);
    const nowIso = new Date().toISOString();
    const batch = writeBatch(db);
    if (existing.exists()) {
      const nextCount = Math.max(0, (activity.kudosCount || 1) - 1);
      batch.delete(kudoRef);
      batch.update(actRef, { kudosCount: nextCount, updatedAt: nowIso });
      await batch.commit();
      recordFirestoreWrite("cardio_kudos", 1);
      recordFirestoreWrite("cardio_activities", 1);
      recordFirestoreSuccess();
      return { ok: true, hasKudo: false, newCount: nextCount };
    } else {
      const nextCount = (activity.kudosCount || 0) + 1;
      batch.set(kudoRef, {
        activityId: activity.id,
        userId: verifiedUid,
        userDisplayName: displayName.slice(0, 120),
        createdAt: nowIso
      });
      batch.update(actRef, { kudosCount: nextCount, updatedAt: nowIso });
      await batch.commit();
      recordFirestoreWrite("cardio_kudos", 1);
      recordFirestoreWrite("cardio_activities", 1);
      recordFirestoreSuccess();
      return { ok: true, hasKudo: true, newCount: nextCount };
    }
  } catch (err: any) {
    recordFirestoreError("cardio_kudos", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    handleFirestoreError(err, OperationType.WRITE, `cardio_kudos/${kudoId}`);
    return {
      ok: false,
      hasKudo: false,
      newCount: activity.kudosCount || 0,
      error: err?.message || "Unable to update kudos right now."
    };
  }
}

export async function loadUserKudoedActivityIds(uid: string): Promise<Set<string>> {
  if (!db || !uid) return new Set();
  const verifiedUid = getVerifiedFirebaseUid(uid);
  if (!verifiedUid) return new Set();
  try {
    const snap = await getDocs(
      query(collection(db, "cardio_kudos"), where("userId", "==", verifiedUid), limit(100))
    );
    return new Set(snap.docs.map((d) => String(d.data().activityId || "")));
  } catch {
    return new Set();
  }
}

export async function loadCardioComments(activityId: string): Promise<CardioComment[]> {
  if (!db) return [];
  const verifiedUid = await waitForVerifiedFirebaseUid();
  if (!verifiedUid) return [];
  try {
    const snap = await getDocs(
      query(
        collection(db, "cardio_comments"),
        where("activityId", "==", activityId),
        orderBy("createdAt", "asc"),
        limit(50)
      )
    );
    return snap.docs.map((d) => d.data() as CardioComment);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "cardio_comments");
    return [];
  }
}

export async function addCardioComment(
  activity: CardioActivityRecord,
  uid: string,
  displayName: string,
  photoUrl: string | undefined,
  text: string,
  username?: string
): Promise<CardioComment | null> {
  if (!db || !text.trim()) return null;
  const verifiedUid = getVerifiedFirebaseUid(uid);
  if (!verifiedUid) return null;

  const commentId = `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const nowIso = new Date().toISOString();
  const cleanUsername = (username || "").trim().replace(/^@+/, "");
  const safePhoto =
    photoUrl && photoUrl.trim() && (!photoUrl.startsWith("data:") || photoUrl.length <= 900)
      ? photoUrl.slice(0, 900)
      : undefined;
  const comment: CardioComment = {
    id: commentId,
    activityId: activity.id,
    userId: verifiedUid,
    userDisplayName: displayName.slice(0, 120),
    ...(cleanUsername ? { userUsername: cleanUsername.slice(0, 60) } : {}),
    ...(safePhoto ? { userPhotoUrl: safePhoto } : {}),
    text: text.trim().slice(0, 800),
    createdAt: nowIso
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "cardio_comments", commentId), cleanFirestoreData(comment));
    batch.update(doc(db, "cardio_activities", activity.id), {
      commentCount: (activity.commentCount || 0) + 1,
      updatedAt: nowIso
    });
    await batch.commit();
    recordFirestoreWrite("cardio_comments", 1);
    recordFirestoreWrite("cardio_activities", 1);
    recordFirestoreSuccess();
    return comment;
  } catch (err: any) {
    recordFirestoreError("cardio_comments", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    handleFirestoreError(err, OperationType.CREATE, `cardio_comments/${commentId}`);
    return null;
  }
}

export async function deleteCardioComment(
  activity: CardioActivityRecord,
  commentId: string,
  uid: string
): Promise<{ ok: boolean; newCount: number; error?: string }> {
  if (!db || !uid) {
    return { ok: false, newCount: activity.commentCount || 0, error: "Sign in required." };
  }
  const verifiedUid = getVerifiedFirebaseUid(uid);
  if (!verifiedUid) {
    return { ok: false, newCount: activity.commentCount || 0, error: "Sign in required." };
  }
  try {
    const nextCount = Math.max(0, (activity.commentCount || 1) - 1);
    const batch = writeBatch(db);
    batch.delete(doc(db, "cardio_comments", commentId));
    batch.update(doc(db, "cardio_activities", activity.id), {
      commentCount: nextCount,
      updatedAt: new Date().toISOString()
    });
    await batch.commit();
    recordFirestoreWrite("cardio_comments", 1);
    recordFirestoreWrite("cardio_activities", 1);
    recordFirestoreSuccess();
    return { ok: true, newCount: nextCount };
  } catch (err: any) {
    recordFirestoreError("cardio_comments", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    handleFirestoreError(err, OperationType.DELETE, `cardio_comments/${commentId}`);
    return {
      ok: false,
      newCount: activity.commentCount || 0,
      error: err?.message || "Failed deleting comment."
    };
  }
}

export async function reportCardioActivity(
  activityId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!db) return { ok: false, error: "Cloud connection required." };
  const verifiedUid = getVerifiedFirebaseUid();
  if (!verifiedUid) return { ok: false, error: "Sign in required to report content." };
  try {
    await updateDoc(doc(db, "cardio_activities", activityId), {
      moderationStatus: "reported",
      updatedAt: new Date().toISOString()
    });
    return { ok: true };
  } catch (err: any) {
    handleFirestoreError(err, OperationType.UPDATE, `cardio_activities/${activityId}`);
    return { ok: false, error: err?.message || "Failed submitting report." };
  }
}

export async function loadFollowedAthleteIds(uid: string): Promise<Set<string>> {
  if (!db || !uid) return new Set();
  const verifiedUid = getVerifiedFirebaseUid(uid);
  if (!verifiedUid) return new Set();
  try {
    const snap = await getDocs(
      query(collection(db, "athlete_follows"), where("followerId", "==", verifiedUid), limit(200))
    );
    return new Set(snap.docs.map((d) => String(d.data().targetUserId || "")));
  } catch {
    return new Set();
  }
}

export async function toggleFollowAthlete(
  followerUid: string,
  followerName: string,
  targetUserId: string,
  targetName: string
): Promise<boolean> {
  if (!db || followerUid === targetUserId) return false;
  const verifiedUid = getVerifiedFirebaseUid(followerUid);
  if (!verifiedUid) return false;

  const followId = `${verifiedUid}_${targetUserId}`;
  const followRef = doc(db, "athlete_follows", followId);
  try {
    const snap = await getDoc(followRef);
    if (snap.exists()) {
      await deleteDoc(followRef);
      return false;
    }
    await setDoc(followRef, {
      followerId: verifiedUid,
      targetUserId,
      followerDisplayName: followerName.slice(0, 120),
      targetDisplayName: targetName.slice(0, 120),
      createdAt: new Date().toISOString()
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `athlete_follows/${followId}`);
    return false;
  }
}

export async function updatePublicAthleteProfileSummary(
  uid: string,
  displayName: string,
  photoURL?: string,
  username?: string
): Promise<void> {
  if (!db || !uid) return;
  const verifiedUid = getVerifiedFirebaseUid(uid);
  if (!verifiedUid) return;
  try {
    let totalKm = 0;
    let totalSessions = 0;
    try {
      const pubSnap = await getDocs(
        query(
          collection(db, "cardio_activities"),
          where("userId", "==", verifiedUid),
          where("visibility", "==", "public"),
          limit(100)
        )
      );
      pubSnap.forEach((d) => {
        totalKm += Number(d.data()?.distanceKm || 0);
      });
      totalSessions = pubSnap.size;
    } catch {
      // Proceed even if no activities or index yet
    }

    const cleanUsername = (username || "").trim().replace(/^@+/, "");
    const safeAvatar =
      photoURL && photoURL.trim()
        ? photoURL.startsWith("data:")
          ? photoURL.slice(0, 65000)
          : photoURL.slice(0, 2000)
        : undefined;

    const profile: CardioPublicProfile = {
      uid: verifiedUid,
      userId: verifiedUid,
      ...(cleanUsername ? { username: cleanUsername } : {}),
      displayName: (
        (cleanUsername ? `@${cleanUsername}` : displayName) ||
        "ALEXFITNESSHUB Athlete"
      ).slice(0, 120),
      ...(safeAvatar ? { avatarUrl: safeAvatar, photoURL: safeAvatar } : {}),
      totalPublicDistanceKm: Number(totalKm.toFixed(2)),
      totalPublicSessions: totalSessions,
      followerCount: 0,
      updatedAt: new Date().toISOString()
    };
    await setDoc(
      doc(db, "cardio_public_profiles", verifiedUid),
      cleanFirestoreData(profile),
      { merge: true }
    );
  } catch {
    // non-blocking public profile sync
  }
}

export async function loadPublicAthleteProfileAndActivities(
  targetUserId: string
): Promise<{ profile: CardioPublicProfile | null; publicActivities: CardioActivityRecord[] }> {
  if (!db) return { profile: null, publicActivities: [] };
  const verifiedUid = await waitForVerifiedFirebaseUid();
  if (!verifiedUid) return { profile: null, publicActivities: [] };
  try {
    const [profSnap, actsSnap] = await Promise.all([
      getDoc(doc(db, "cardio_public_profiles", targetUserId)),
      getDocs(
        query(
          collection(db, "cardio_activities"),
          where("userId", "==", targetUserId),
          where("visibility", "==", "public"),
          where("moderationStatus", "==", "active"),
          orderBy("date", "desc"),
          limit(20)
        )
      )
    ]);
    const publicActivities = actsSnap.docs.map((d) => ({
      ...(d.data() as CardioActivityRecord),
      id: d.id
    }));
    const profile = profSnap.exists()
      ? (profSnap.data() as CardioPublicProfile)
      : publicActivities[0]
      ? {
          userId: targetUserId,
          displayName: publicActivities[0].userDisplayName,
          photoURL: publicActivities[0].userPhotoUrl,
          totalPublicDistanceKm: Number(
            publicActivities.reduce((s, a) => s + a.distanceKm, 0).toFixed(2)
          ),
          totalPublicSessions: publicActivities.length,
          followerCount: 0,
          updatedAt: new Date().toISOString()
        }
      : null;
    return { profile, publicActivities };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `cardio_public_profiles/${targetUserId}`);
    return { profile: null, publicActivities: [] };
  }
}

export async function loadCardioChallenges(): Promise<CardioChallengeItem[]> {
  if (!db) return [];
  const verifiedUid = await waitForVerifiedFirebaseUid();
  if (!verifiedUid) return [];
  try {
    const snap = await getDocs(
      query(collection(db, "cardio_challenges"), where("status", "==", "active"), limit(20))
    );
    return snap.docs.map((d) => ({ ...(d.data() as CardioChallengeItem), id: d.id }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "cardio_challenges");
    return [];
  }
}

export async function joinCardioChallenge(
  challengeId: string,
  uid: string,
  displayName: string
): Promise<boolean> {
  if (!db || !uid) return false;
  const verifiedUid = getVerifiedFirebaseUid(uid);
  if (!verifiedUid) return false;
  try {
    await setDoc(
      doc(db, "cardio_challenges", challengeId, "participants", verifiedUid),
      {
        userId: verifiedUid,
        displayName: displayName.slice(0, 120),
        joinedAt: new Date().toISOString()
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `cardio_challenges/${challengeId}/participants/${verifiedUid}`
    );
    return false;
  }
}

// =========================================================================
// ADMIN PLATFORM ANALYTICS & MODERATION
// =========================================================================

export interface AdminCardioPlatformSummary {
  totalSessions: number;
  totalDistanceKm: number;
  activeAthletesCount: number;
  weeklySessions: number;
  weeklyDistanceKm: number;
  monthlySessions: number;
  monthlyDistanceKm: number;
  byCategory: Array<{ category: CardioActivityType; sessions: number; distanceKm: number }>;
  publicActivities: CardioActivityRecord[];
}

export async function loadAdminCardioPlatformSummary(): Promise<AdminCardioPlatformSummary> {
  if (!db) {
    return {
      totalSessions: 0,
      totalDistanceKm: 0,
      activeAthletesCount: 0,
      weeklySessions: 0,
      weeklyDistanceKm: 0,
      monthlySessions: 0,
      monthlyDistanceKm: 0,
      byCategory: [],
      publicActivities: []
    };
  }

  try {
    const snap = await getDocs(
      query(collection(db, "cardio_activities"), orderBy("date", "desc"), limit(500))
    );
    const now = Date.now();
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
    const monthAgo = now - 30 * 24 * 60 * 60 * 1000;

    let totalDistanceKm = 0;
    let weeklySessions = 0;
    let weeklyDistanceKm = 0;
    let monthlySessions = 0;
    let monthlyDistanceKm = 0;
    const uniqueUsers = new Set<string>();
    const catMap = new Map<CardioActivityType, { sessions: number; distanceKm: number }>();
    const publicActivities: CardioActivityRecord[] = [];

    snap.docs.forEach((docSnap) => {
      const a = { ...(docSnap.data() as CardioActivityRecord), id: docSnap.id };
      const dist = Number(a.distanceKm || 0);
      totalDistanceKm += dist;
      if (a.userId) uniqueUsers.add(a.userId);

      const t = new Date(a.date).getTime();
      if (t >= weekAgo) {
        weeklySessions += 1;
        weeklyDistanceKm += dist;
      }
      if (t >= monthAgo) {
        monthlySessions += 1;
        monthlyDistanceKm += dist;
      }

      const prev = catMap.get(a.activityType) || { sessions: 0, distanceKm: 0 };
      catMap.set(a.activityType, {
        sessions: prev.sessions + 1,
        distanceKm: Number((prev.distanceKm + dist).toFixed(2))
      });

      // Strictly only inspect public posts for community moderation (private activities remain summary-only)
      if (a.visibility === "public") {
        publicActivities.push(a);
      }
    });

    return {
      totalSessions: snap.size,
      totalDistanceKm: Number(totalDistanceKm.toFixed(1)),
      activeAthletesCount: uniqueUsers.size,
      weeklySessions,
      weeklyDistanceKm: Number(weeklyDistanceKm.toFixed(1)),
      monthlySessions,
      monthlyDistanceKm: Number(monthlyDistanceKm.toFixed(1)),
      byCategory: Array.from(catMap.entries()).map(([category, vals]) => ({
        category,
        ...vals
      })),
      publicActivities: publicActivities.slice(0, 60)
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "admin_cardio_activities");
    return {
      totalSessions: 0,
      totalDistanceKm: 0,
      activeAthletesCount: 0,
      weeklySessions: 0,
      weeklyDistanceKm: 0,
      monthlySessions: 0,
      monthlyDistanceKm: 0,
      byCategory: [],
      publicActivities: []
    };
  }
}

export async function adminSaveCardioChallenge(challenge: CardioChallengeItem): Promise<boolean> {
  if (!db) return false;
  const res = await safeFirestoreSetDocWithResult(
    doc(db, "cardio_challenges", challenge.id),
    cleanFirestoreData(challenge),
    { merge: true }
  );
  return res.ok;
}

export async function adminModeratePublicCardioActivity(
  activityId: string,
  status: "active" | "moderated"
): Promise<boolean> {
  if (!db) return false;
  try {
    await updateDoc(doc(db, "cardio_activities", activityId), {
      moderationStatus: status,
      updatedAt: new Date().toISOString()
    });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `cardio_activities/${activityId}`);
    return false;
  }
}

// =========================================================================
// ADMIN-MANAGED CARDIO PROGRAMMES (STRICT EMPTY INITIAL POLICY)
// =========================================================================

export function subscribePublishedCardioProgrammes(
  onUpdate: (programmes: CardioProgramme[]) => void,
  onError?: (err: string) => void
): () => void {
  if (!db || isMockFirebase) {
    onUpdate([]);
    return () => {};
  }

  const q = query(
    collection(db, "cardio_programmes"),
    where("published", "==", true),
    limit(50)
  );

  const unregister = registerFirestoreListener("cardio_programmes");
  const unsub = onSnapshot(
    q,
    (snap) => {
      recordFirestoreRead("cardio_programmes", snap.size || 1);
      recordFirestoreSuccess();
      const items = snap.docs
        .map((d) => ({
          ...(d.data() as CardioProgramme),
          id: d.id,
          exercises: Array.isArray(d.data()?.exercises) ? d.data().exercises : [],
          coverUrl: typeof d.data()?.coverUrl === "string" ? d.data().coverUrl : "",
        }))
        .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
      onUpdate(items);
    },
    (err) => {
      recordFirestoreError("cardio_programmes", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
      onUpdate([]);
      if (onError) onError(err?.message || "Unable to load cardio programmes.");
    }
  );
  return () => {
    try { unsub(); } catch {}
    unregister();
  };
}

export async function fetchAllCardioProgrammes(): Promise<CardioProgramme[]> {
  if (!db || isMockFirebase) return [];
  try {
    const snap = await getDocs(query(collection(db, "cardio_programmes"), limit(80)));
    return snap.docs
      .map((d) => ({
        ...(d.data() as CardioProgramme),
        id: d.id,
        exercises: Array.isArray(d.data()?.exercises) ? d.data().exercises : [],
        coverUrl: typeof d.data()?.coverUrl === "string" ? d.data().coverUrl : "",
      }))
      .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));
  } catch {
    return [];
  }
}

export async function saveCardioProgramme(
  programme: CardioProgramme
): Promise<{ ok: boolean; error?: string }> {
  if (!db || isMockFirebase) {
    return { ok: false, error: "Cloud Firestore is unavailable." };
  }
  const nowIso = new Date().toISOString();
  const safeId = (programme.id || `cprog_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, "_");
  const payload: CardioProgramme = {
    ...programme,
    id: safeId,
    coverUrl: (programme.coverUrl || "").trim(),
    exercises: Array.isArray(programme.exercises) ? programme.exercises : [],
    createdAt: programme.createdAt || nowIso,
    updatedAt: nowIso,
  };

  return await safeFirestoreSetDocWithResult(
    doc(db, "cardio_programmes", safeId),
    cleanFirestoreData(payload),
    { merge: true },
    true
  );
}

export async function deleteCardioProgramme(
  programmeId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!db || isMockFirebase) {
    return { ok: false, error: "Cloud Firestore is unavailable." };
  }
  try {
    await deleteDoc(doc(db, "cardio_programmes", programmeId));
    return { ok: true };
  } catch (err: any) {
    handleFirestoreError(err, OperationType.DELETE, `cardio_programmes/${programmeId}`);
    return { ok: false, error: err?.message || "Unable to delete cardio programme." };
  }
}
