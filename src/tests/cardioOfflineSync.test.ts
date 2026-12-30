import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createOfflineCardioStore } from "../platform/offlineCardioDb.ts";
import { buildCompletionDraftFromActivityDraft } from "../utils/cardioAnalytics.ts";
import type { CardioActivityDraft, CardioActivityRecord, GpsRoutePoint } from "../types/cardio.ts";

if (typeof (globalThis as any).IDBKeyRange === "undefined") {
  (globalThis as any).IDBKeyRange = {
    only: (val: any) => ({ lower: val, upper: val, lowerOpen: false, upperOpen: false })
  };
}

/**
 * Lightweight W3C-compatible in-memory IDBFactory shim to verify the real
 * IndexedDB transaction/index/cursor logic inside offlineCardioDb.ts under Node.
 */
function createMemoryIdbFactory(): IDBFactory {
  const databases = new Map<
    string,
    {
      version: number;
      stores: Map<
        string,
        {
          keyPath: string;
          autoIncrement: boolean;
          nextKey: number;
          rows: Map<any, any>;
          indexes: Map<string, string>;
        }
      >;
    }
  >();

  const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

  const makeRequest = <T>(exec: () => T): IDBRequest<T> => {
    const req: any = {
      result: undefined,
      error: null,
      onsuccess: null,
      onerror: null
    };
    queueMicrotask(() => {
      try {
        req.result = exec();
        req.onsuccess?.({ target: req });
      } catch (err) {
        req.error = err;
        req.onerror?.({ target: req });
      }
    });
    return req as IDBRequest<T>;
  };

  return {
    open(name: string, version = 1) {
      let dbRecord = databases.get(name);
      const isNewOrUpgrade = !dbRecord || dbRecord.version < version;
      if (!dbRecord) {
        dbRecord = { version, stores: new Map() };
        databases.set(name, dbRecord);
      } else if (version > dbRecord.version) {
        dbRecord.version = version;
      }

      const dbApi: any = {
        get objectStoreNames() {
          const names = Array.from(dbRecord!.stores.keys());
          return {
            contains: (s: string) => names.includes(s),
            ...names
          };
        },
        createObjectStore(storeName: string, opts?: { keyPath?: string; autoIncrement?: boolean }) {
          const s = {
            keyPath: opts?.keyPath || "id",
            autoIncrement: Boolean(opts?.autoIncrement),
            nextKey: 1,
            rows: new Map<any, any>(),
            indexes: new Map<string, string>()
          };
          dbRecord!.stores.set(storeName, s);
          return {
            createIndex(idxName: string, keyPath: string) {
              s.indexes.set(idxName, keyPath);
              return {};
            }
          };
        },
        transaction(storeNames: string | string[], _mode?: IDBTransactionMode) {
          const tx: any = {
            oncomplete: null,
            onerror: null,
            onabort: null,
            objectStore(storeName: string) {
              const st = dbRecord!.stores.get(storeName);
              if (!st) throw new Error(`Missing object store ${storeName}`);

              const wrapIndex = (idxKeyPath: string) => ({
                count(range: { lower: any }) {
                  return makeRequest(() => {
                    let c = 0;
                    for (const val of st.rows.values()) {
                      if (val?.[idxKeyPath] === range.lower) c += 1;
                    }
                    return c;
                  });
                },
                getAll(range: { lower: any }) {
                  return makeRequest(() => {
                    const out: any[] = [];
                    for (const val of st.rows.values()) {
                      if (val?.[idxKeyPath] === range.lower) out.push(clone(val));
                    }
                    return out;
                  });
                },
                openCursor(range: { lower: any }) {
                  const req: any = {
                    result: null,
                    error: null,
                    onsuccess: null,
                    onerror: null
                  };
                  const matchingKeys = Array.from(st.rows.entries())
                    .filter(([, v]) => v?.[idxKeyPath] === range.lower)
                    .map(([k]) => k);
                  let idx = 0;
                  const emitNext = () => {
                    queueMicrotask(() => {
                      if (idx >= matchingKeys.length) {
                        req.result = null;
                        req.onsuccess?.({ target: req });
                        return;
                      }
                      const key = matchingKeys[idx];
                      const val = st.rows.get(key);
                      req.result = {
                        value: clone(val),
                        delete() {
                          st.rows.delete(key);
                        },
                        continue() {
                          idx += 1;
                          emitNext();
                        }
                      };
                      req.onsuccess?.({ target: req });
                    });
                  };
                  emitNext();
                  return req;
                }
              });

              return {
                index(idxName: string) {
                  const kp = st.indexes.get(idxName);
                  if (!kp) throw new Error(`Missing index ${idxName}`);
                  return wrapIndex(kp);
                },
                get(key: any) {
                  return makeRequest(() => {
                    const v = st.rows.get(key);
                    return v !== undefined ? clone(v) : undefined;
                  });
                },
                put(value: any) {
                  return makeRequest(() => {
                    const copy = clone(value);
                    let key = copy[st.keyPath];
                    if (key === undefined && st.autoIncrement) {
                      key = st.nextKey++;
                      copy[st.keyPath] = key;
                    }
                    st.rows.set(key, copy);
                    return key;
                  });
                },
                add(value: any) {
                  return makeRequest(() => {
                    const copy = clone(value);
                    let key = copy[st.keyPath];
                    if (key === undefined && st.autoIncrement) {
                      key = st.nextKey++;
                      copy[st.keyPath] = key;
                    }
                    st.rows.set(key, copy);
                    return key;
                  });
                },
                delete(key: any) {
                  return makeRequest(() => {
                    st.rows.delete(key);
                    return undefined;
                  });
                }
              };
            }
          };

          // Complete after all currently queued microtask requests flush
          setTimeout(() => {
            tx.oncomplete?.({ target: tx });
          }, 0);
          return tx;
        },
        close() {}
      };

      const openReq: any = {
        result: dbApi,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null
      };

      queueMicrotask(() => {
        if (isNewOrUpgrade) {
          openReq.onupgradeneeded?.({ target: openReq });
        }
        openReq.onsuccess?.({ target: openReq });
      });

      return openReq as IDBOpenDBRequest;
    }
  } as unknown as IDBFactory;
}

const makePoint = (offsetMetersNorth: number, ts: number, accuracy = 8): GpsRoutePoint => ({
  lat: 6.5244 + (offsetMetersNorth / 6371008.8) * (180 / Math.PI),
  lng: 3.3792,
  accuracy,
  speed: 3.1,
  timestamp: ts
});

test("IndexedDB saves active run points incrementally as they arrive and survives simulated restart", async () => {
  const idbFactory = createMemoryIdbFactory();
  const storeA = createOfflineCardioStore(idbFactory);

  const runId = "cardio_offline_run_1";
  const uid = "athlete_123";
  const initialDraft: CardioActivityDraft = {
    id: runId,
    activityType: "running",
    startedAt: 1700000000000,
    accumulatedMovingMs: 0,
    lastTickMs: 1700000000000,
    isPaused: false,
    autoPaused: false,
    autoPauseEnabled: true,
    points: [],
    distanceKm: 0,
    elevationGainM: 0,
    maxSpeedKmh: 0,
    heartRateSamples: []
  };

  await storeA.saveActiveRunHeader(uid, initialDraft);

  // Append 3 GPS points one by one as they arrive (offline)
  await storeA.appendActiveRunPoint(uid, runId, makePoint(0, 1700000001000), {
    distanceKm: 0,
    accumulatedMovingMs: 1000,
    lastTickMs: 1700000001000
  });
  await storeA.appendActiveRunPoint(uid, runId, makePoint(50, 1700000016000), {
    distanceKm: 0.05,
    elevationGainM: 2,
    maxSpeedKmh: 11.4,
    accumulatedMovingMs: 16000,
    lastTickMs: 1700000016000
  });
  await storeA.appendActiveRunPoint(uid, runId, makePoint(120, 1700000038000), {
    distanceKm: 0.12,
    elevationGainM: 5,
    maxSpeedKmh: 12.1,
    accumulatedMovingMs: 38000,
    lastTickMs: 1700000038000
  });

  // Simulate full app restart with a fresh store instance reading the same IndexedDB
  const storeAfterRestart = createOfflineCardioStore(idbFactory);
  const recovered = await storeAfterRestart.loadActiveRunDraft(uid);
  assert.ok(recovered, "Draft should recover from IndexedDB after app restart");
  assert.equal(recovered.id, runId);
  assert.equal(recovered.points.length, 3);
  assert.equal(recovered.distanceKm, 0.12);
  assert.equal(recovered.elevationGainM, 5);

  // User clicks "Finish" on the restart prompt -> builds valid completion draft
  const completion = buildCompletionDraftFromActivityDraft(recovered);
  assert.equal(completion.id, runId);
  assert.equal(completion.distanceKm, 0.12);
  assert.equal(completion.points.length, 3);
});

test("Pending offline run stays Waiting to sync until database confirms save and never duplicates on retries", async () => {
  const idbFactory = createMemoryIdbFactory();
  const store = createOfflineCardioStore(idbFactory);
  const uid = "athlete_123";
  const runId = "cardio_unique_retry_99";

  const offlineRecord: CardioActivityRecord = {
    id: runId,
    userId: uid,
    userDisplayName: "Alex Athlete",
    activityType: "running",
    title: "Offline Morning Run",
    date: "2026-12-30T08:00:00.000Z",
    startTime: "2026-12-30T08:00:00.000Z",
    endTime: "2026-12-30T08:15:00.000Z",
    distanceKm: 2.5,
    movingTimeSec: 900,
    elapsedTimeSec: 920,
    avgPaceSecPerKm: 360,
    avgSpeedKmh: 10.0,
    maxSpeedKmh: 12.4,
    caloriesBurned: 195,
    elevationGainM: 12,
    splits: [],
    hasHeartRate: false,
    routePreview: [{ lat: 6.5244, lng: 3.3792 }],
    routePointCount: 3,
    photos: [],
    visibility: "private",
    kudosCount: 0,
    commentCount: 0,
    moderationStatus: "active",
    syncState: "pending",
    createdAt: "2026-12-30T08:15:00.000Z",
    updatedAt: "2026-12-30T08:15:00.000Z"
  };

  const points = [
    makePoint(0, 1700000001000),
    makePoint(500, 1700000180000),
    makePoint(2500, 1700000900000)
  ];

  // Upserting twice with same ID does not duplicate queue entries
  await store.upsertPendingSyncRun(uid, {
    id: runId,
    queuedAt: "2026-12-30T08:15:01.000Z",
    attempts: 0,
    activity: offlineRecord,
    routePoints: points
  });
  await store.upsertPendingSyncRun(uid, {
    id: runId,
    queuedAt: "2026-12-30T08:15:02.000Z",
    attempts: 0,
    activity: offlineRecord,
    routePoints: points
  });

  let queue = await store.getPendingSyncRuns(uid);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].activity.syncState, "pending");

  // Simulate DB write failure while offline -> record retry attempt, DO NOT delete pending copy
  await store.updatePendingSyncRunAttempt(runId, "unavailable: offline");
  queue = await store.getPendingSyncRuns(uid);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].attempts, 1);
  assert.equal(queue[0].lastError, "unavailable: offline");

  // Route stays cached offline
  const cachedRoute = await store.getCachedRoute(runId);
  assert.equal(cachedRoute?.length, 3);

  // Only delete after DB confirms write
  await store.deletePendingSyncRun(runId);
  queue = await store.getPendingSyncRuns(uid);
  assert.equal(queue.length, 0);
});

test("Service Worker, Vite precache, Android permissions, and offline route canvas wiring exist", () => {
  const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

  const manifest = read("android/app/src/main/AndroidManifest.xml");
  assert.match(manifest, /ACCESS_FINE_LOCATION/);

  const mainActivity = read("android/app/src/main/java/com/alexfitnesshub/app/MainActivity.java");
  assert.match(mainActivity, /setGeolocationEnabled\(true\)/);

  const viteCfg = read("vite.config.ts");
  assert.match(viteCfg, /offline-precache\.json/);

  const sw = read("public/service-worker.js");
  assert.match(sw, /offline-precache\.json/);
  assert.match(sw, /shellCache\.match\("\/index\.html"\)/);

  const mapCmp = read("src/components/cardio/CardioRouteMap.tsx");
  assert.match(mapCmp, /OfflineRouteVectorCanvas/);
  assert.match(mapCmp, /gmp_mcp_codeassist_v1_aistudio/);

  const svc = read("src/services/cardioService.ts");
  assert.match(svc, /inFlightSyncLocks/);
  assert.match(svc, /offlineCardioDb\.deletePendingSyncRun/);

  const cardioView = read("src/components/CardioView.tsx");
  assert.match(cardioView, /Waiting to sync/);
  assert.match(cardioView, /handleFinishInterruptedSession/);

  const appTsx = read("src/App.tsx");
  assert.match(appTsx, /flushPendingCardioSyncQueue/);
  assert.match(appTsx, /afh_cardio_recovery_action/);
});
