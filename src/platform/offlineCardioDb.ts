import {
  CardioActivityDraft,
  CardioActivityRecord,
  GpsRoutePoint
} from "../types/cardio";

const DB_NAME = "afh_cardio_offline_db";
const DB_VERSION = 1;

export interface PendingSyncRunRecord {
  id: string;
  uid: string;
  queuedAt: string;
  attempts: number;
  lastError?: string | null;
  activity: CardioActivityRecord;
  routePoints: GpsRoutePoint[];
}

export interface StoredActiveRunHeader extends Omit<CardioActivityDraft, "points"> {
  uid: string;
  runKey: string;
  updatedAt: number;
}

interface StoredActiveRunPointRecord {
  uid: string;
  runId: string;
  runKey: string;
  seq: number;
  point: GpsRoutePoint;
}

interface StoredCachedActivityRecord {
  id: string;
  uid: string;
  date: string;
  record: CardioActivityRecord;
}

interface StoredCachedRouteRecord {
  activityId: string;
  uid: string;
  points: GpsRoutePoint[];
  updatedAt: number;
}

function normalizeUid(uid?: string | null): string {
  return uid && String(uid).trim() ? String(uid).trim() : "guest";
}

function makeRunKey(uid: string, runId: string): string {
  return `${uid}::${runId}`;
}

function onlyRange(val: string): any {
  return typeof IDBKeyRange !== "undefined" ? IDBKeyRange.only(val) : { lower: val };
}

function idbReqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB request failed"));
  });
}

function idbTxDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
  });
}

export function createOfflineCardioStore(customFactory?: IDBFactory | null) {
  let dbPromise: Promise<IDBDatabase | null> | null = null;

  const getFactory = (): IDBFactory | null => {
    if (customFactory !== undefined) return customFactory;
    if (typeof indexedDB !== "undefined") return indexedDB;
    if (typeof globalThis !== "undefined" && (globalThis as any).indexedDB) {
      return (globalThis as any).indexedDB as IDBFactory;
    }
    return null;
  };

  const openDb = async (): Promise<IDBDatabase | null> => {
    const factory = getFactory();
    if (!factory) return null;
    if (dbPromise) return dbPromise;

    dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = factory.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("active_runs")) {
            db.createObjectStore("active_runs", { keyPath: "uid" });
          }
          if (!db.objectStoreNames.contains("active_run_points")) {
            const pointStore = db.createObjectStore("active_run_points", {
              keyPath: "seq",
              autoIncrement: true
            });
            pointStore.createIndex("byRunKey", "runKey", { unique: false });
            pointStore.createIndex("byUid", "uid", { unique: false });
          }
          if (!db.objectStoreNames.contains("pending_sync_runs")) {
            const pendingStore = db.createObjectStore("pending_sync_runs", {
              keyPath: "id"
            });
            pendingStore.createIndex("byUid", "uid", { unique: false });
          }
          if (!db.objectStoreNames.contains("cached_activities")) {
            const cacheStore = db.createObjectStore("cached_activities", {
              keyPath: "id"
            });
            cacheStore.createIndex("byUid", "uid", { unique: false });
          }
          if (!db.objectStoreNames.contains("cached_routes")) {
            const routeStore = db.createObjectStore("cached_routes", {
              keyPath: "activityId"
            });
            routeStore.createIndex("byUid", "uid", { unique: false });
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => {
            try {
              db.close();
            } catch {
              // ignore
            }
            dbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => {
          dbPromise = null;
          resolve(null);
        };
        req.onblocked = () => {
          resolve(null);
        };
      } catch {
        dbPromise = null;
        resolve(null);
      }
    });

    return dbPromise;
  };

  /**
   * Saves the active run header (timer state, autoPause, metrics) cleanly without rewriting every point.
   * If `points` are provided AND no points exist for this runId yet (e.g. migration from localStorage),
   * seeds them into `active_run_points`.
   */
  const saveActiveRunHeader = async (
    uidInput: string | null | undefined,
    draft: CardioActivityDraft,
    options?: { syncMissingPoints?: boolean }
  ): Promise<void> => {
    const db = await openDb();
    if (!db) return;
    const uid = normalizeUid(uidInput);
    const runKey = makeRunKey(uid, draft.id);

    const { points: _pts, ...rest } = draft;
    const header: StoredActiveRunHeader = {
      ...rest,
      uid,
      runKey,
      updatedAt: Date.now()
    };

    const tx = db.transaction(["active_runs", "active_run_points"], "readwrite");
    const runsStore = tx.objectStore("active_runs");
    const prevHeader = (await idbReqToPromise(runsStore.get(uid))) as
      | StoredActiveRunHeader
      | undefined;

    await idbReqToPromise(runsStore.put(header));

    const pointsStore = tx.objectStore("active_run_points");
    const byUidIdx = pointsStore.index("byUid");
    if (prevHeader && prevHeader.id !== draft.id) {
      // Previous active run was replaced by a new run ID -> remove stale points for old runId
      const existingCursorReq = byUidIdx.openCursor(onlyRange(uid));
      await new Promise<void>((resolve, reject) => {
        existingCursorReq.onsuccess = () => {
          const cursor = existingCursorReq.result;
          if (!cursor) {
            resolve();
            return;
          }
          const val = cursor.value as StoredActiveRunPointRecord;
          if (val.runId !== draft.id) {
            cursor.delete();
          }
          cursor.continue();
        };
        existingCursorReq.onerror = () => reject(existingCursorReq.error);
      });
    }

    if (options?.syncMissingPoints && draft.points.length > 0) {
      const byRunIdx = pointsStore.index("byRunKey");
      const existingCount = await idbReqToPromise(
        byRunIdx.count(onlyRange(runKey))
      );
      if (existingCount === 0) {
        for (const pt of draft.points) {
          pointsStore.add({
            uid,
            runId: draft.id,
            runKey,
            point: pt
          });
        }
      }
    }

    await idbTxDone(tx);
  };

  /**
   * Appends a single GPS point directly into IndexedDB as it arrives (crash-proof incremental save).
   * Also updates the active run header summary metrics if present so crash recovery reflects latest distance/elevation.
   */
  const appendActiveRunPoint = async (
    uidInput: string | null | undefined,
    runId: string,
    point: GpsRoutePoint,
    headerPatch?: Partial<
      Pick<
        CardioActivityDraft,
        | "distanceKm"
        | "elevationGainM"
        | "maxSpeedKmh"
        | "accumulatedMovingMs"
        | "lastTickMs"
      >
    >
  ): Promise<void> => {
    const db = await openDb();
    if (!db) return;
    const uid = normalizeUid(uidInput);
    const runKey = makeRunKey(uid, runId);

    const tx = db.transaction(["active_run_points", "active_runs"], "readwrite");
    const pointStore = tx.objectStore("active_run_points");
    pointStore.add({
      uid,
      runId,
      runKey,
      point
    });

    if (headerPatch) {
      const runsStore = tx.objectStore("active_runs");
      const current = (await idbReqToPromise(runsStore.get(uid))) as
        | StoredActiveRunHeader
        | undefined;
      if (current && current.id === runId) {
        runsStore.put({
          ...current,
          ...headerPatch,
          updatedAt: Date.now()
        });
      }
    }

    await idbTxDone(tx);
  };

  const loadActiveRunDraft = async (
    uidInput: string | null | undefined
  ): Promise<CardioActivityDraft | null> => {
    const db = await openDb();
    if (!db) return null;
    const uid = normalizeUid(uidInput);

    const tx = db.transaction(["active_runs", "active_run_points"], "readonly");
    const header = (await idbReqToPromise(tx.objectStore("active_runs").get(uid))) as
      | StoredActiveRunHeader
      | undefined;
    if (!header) {
      await idbTxDone(tx);
      return null;
    }

    const pointStore = tx.objectStore("active_run_points");
    const byRunIdx = pointStore.index("byRunKey");
    const rows = (await idbReqToPromise(
      byRunIdx.getAll(onlyRange(header.runKey))
    )) as StoredActiveRunPointRecord[];
    await idbTxDone(tx);

    rows.sort((a, b) => a.seq - b.seq);
    const { uid: _u, runKey: _rk, updatedAt: _ua, ...draftFields } = header;
    return {
      ...draftFields,
      points: rows.map((r) => r.point)
    };
  };

  const clearActiveRunDraft = async (
    uidInput: string | null | undefined
  ): Promise<void> => {
    const db = await openDb();
    if (!db) return;
    const uid = normalizeUid(uidInput);

    const tx = db.transaction(["active_runs", "active_run_points"], "readwrite");
    tx.objectStore("active_runs").delete(uid);

    const pointStore = tx.objectStore("active_run_points");
    const byUidIdx = pointStore.index("byUid");
    const cursorReq = byUidIdx.openCursor(onlyRange(uid));
    await new Promise<void>((resolve, reject) => {
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) {
          resolve();
          return;
        }
        cursor.delete();
        cursor.continue();
      };
      cursorReq.onerror = () => reject(cursorReq.error);
    });

    await idbTxDone(tx);
  };

  const upsertPendingSyncRun = async (
    uidInput: string | null | undefined,
    item: Omit<PendingSyncRunRecord, "uid" | "id"> & { id?: string }
  ): Promise<void> => {
    const db = await openDb();
    if (!db) return;
    const uid = normalizeUid(uidInput);
    const record: PendingSyncRunRecord = {
      id: item.id || item.activity.id,
      uid,
      queuedAt: item.queuedAt || new Date().toISOString(),
      attempts: typeof item.attempts === "number" ? item.attempts : 0,
      lastError: item.lastError ?? null,
      activity: { ...item.activity, syncState: "pending" },
      routePoints: Array.isArray(item.routePoints) ? item.routePoints : []
    };

    const tx = db.transaction(["pending_sync_runs", "cached_routes"], "readwrite");
    tx.objectStore("pending_sync_runs").put(record);
    if (record.routePoints.length > 0) {
      const routeEntry: StoredCachedRouteRecord = {
        activityId: record.id,
        uid,
        points: record.routePoints,
        updatedAt: Date.now()
      };
      tx.objectStore("cached_routes").put(routeEntry);
    }
    await idbTxDone(tx);
  };

  const updatePendingSyncRunAttempt = async (
    activityId: string,
    lastError: string | null
  ): Promise<void> => {
    const db = await openDb();
    if (!db) return;
    const tx = db.transaction(["pending_sync_runs"], "readwrite");
    const store = tx.objectStore("pending_sync_runs");
    const existing = (await idbReqToPromise(store.get(activityId))) as
      | PendingSyncRunRecord
      | undefined;
    if (existing) {
      store.put({
        ...existing,
        attempts: (existing.attempts || 0) + 1,
        lastError: lastError ?? existing.lastError ?? null
      });
    }
    await idbTxDone(tx);
  };

  const getPendingSyncRuns = async (
    uidInput: string | null | undefined
  ): Promise<PendingSyncRunRecord[]> => {
    const db = await openDb();
    if (!db) return [];
    const uid = normalizeUid(uidInput);
    const tx = db.transaction(["pending_sync_runs"], "readonly");
    const idx = tx.objectStore("pending_sync_runs").index("byUid");
    const rows = (await idbReqToPromise(
      idx.getAll(onlyRange(uid))
    )) as PendingSyncRunRecord[];
    await idbTxDone(tx);
    return rows.sort(
      (a, b) => new Date(b.queuedAt).getTime() - new Date(a.queuedAt).getTime()
    );
  };

  const deletePendingSyncRun = async (activityId: string): Promise<void> => {
    const db = await openDb();
    if (!db) return;
    const tx = db.transaction(["pending_sync_runs"], "readwrite");
    tx.objectStore("pending_sync_runs").delete(activityId);
    await idbTxDone(tx);
  };

  const saveCachedActivities = async (
    uidInput: string | null | undefined,
    records: CardioActivityRecord[]
  ): Promise<void> => {
    const db = await openDb();
    if (!db) return;
    const uid = normalizeUid(uidInput);
    const tx = db.transaction(["cached_activities"], "readwrite");
    const store = tx.objectStore("cached_activities");
    for (const r of records) {
      const entry: StoredCachedActivityRecord = {
        id: r.id,
        uid,
        date: r.date,
        record: r
      };
      store.put(entry);
    }
    await idbTxDone(tx);
  };

  const getCachedActivities = async (
    uidInput: string | null | undefined
  ): Promise<CardioActivityRecord[]> => {
    const db = await openDb();
    if (!db) return [];
    const uid = normalizeUid(uidInput);
    const tx = db.transaction(["cached_activities"], "readonly");
    const idx = tx.objectStore("cached_activities").index("byUid");
    const rows = (await idbReqToPromise(
      idx.getAll(onlyRange(uid))
    )) as StoredCachedActivityRecord[];
    await idbTxDone(tx);
    return rows
      .map((r) => r.record)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  };

  const deleteCachedActivity = async (activityId: string): Promise<void> => {
    const db = await openDb();
    if (!db) return;
    const tx = db.transaction(["cached_activities", "cached_routes"], "readwrite");
    tx.objectStore("cached_activities").delete(activityId);
    tx.objectStore("cached_routes").delete(activityId);
    await idbTxDone(tx);
  };

  const saveCachedRoute = async (
    uidInput: string | null | undefined,
    activityId: string,
    points: GpsRoutePoint[]
  ): Promise<void> => {
    const db = await openDb();
    if (!db) return;
    const uid = normalizeUid(uidInput);
    const tx = db.transaction(["cached_routes"], "readwrite");
    const entry: StoredCachedRouteRecord = {
      activityId,
      uid,
      points,
      updatedAt: Date.now()
    };
    tx.objectStore("cached_routes").put(entry);
    await idbTxDone(tx);
  };

  const getCachedRoute = async (activityId: string): Promise<GpsRoutePoint[] | null> => {
    const db = await openDb();
    if (!db) return null;
    const tx = db.transaction(["cached_routes"], "readonly");
    const row = (await idbReqToPromise(
      tx.objectStore("cached_routes").get(activityId)
    )) as StoredCachedRouteRecord | undefined;
    await idbTxDone(tx);
    return row?.points || null;
  };

  return {
    saveActiveRunHeader,
    appendActiveRunPoint,
    loadActiveRunDraft,
    clearActiveRunDraft,
    upsertPendingSyncRun,
    updatePendingSyncRunAttempt,
    getPendingSyncRuns,
    deletePendingSyncRun,
    saveCachedActivities,
    getCachedActivities,
    deleteCachedActivity,
    saveCachedRoute,
    getCachedRoute
  };
}

export const offlineCardioDb = createOfflineCardioStore();
