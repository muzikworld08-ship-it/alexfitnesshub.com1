import { registerPlugin } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { isCapacitorNative } from "./apiClient";
import { offlineCardioDb } from "./offlineCardioDb";
import {
  CardioActivityDraft,
  CardioCompletionDraft,
  GpsRoutePoint,
  GpsSignalStatus
} from "../types/cardio";
import { GPS_LOCK_ACCURACY_M, GPS_STALE_FIX_MAX_AGE_MS } from "../utils/cardioAnalytics";

interface BackgroundGeolocationLocation {
  latitude: number;
  longitude: number;
  accuracy: number;
  altitude: number | null;
  altitudeAccuracy: number | null;
  bearing: number | null;
  speed: number | null;
  time: number | null;
}

interface BackgroundGeolocationPlugin {
  addWatcher(
    options: {
      backgroundMessage?: string;
      backgroundTitle?: string;
      requestPermissions?: boolean;
      stale?: boolean;
      distanceFilter?: number;
    },
    callback: (
      location?: BackgroundGeolocationLocation,
      error?: { code?: string; message?: string }
    ) => void
  ): Promise<string>;
  removeWatcher(options: { id: string }): Promise<void>;
  openSettings(): Promise<void>;
}

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>(
  "BackgroundGeolocation"
);

export function getActiveDraftStorageKey(uid?: string | null): string {
  return `alexfit_cardio_active_draft_${uid || "guest"}`;
}

export function getCompletionDraftStorageKey(uid?: string | null): string {
  return `alexfit_cardio_completion_draft_${uid || "guest"}`;
}

export function loadActiveCardioDraft(uid?: string | null): CardioActivityDraft | null {
  try {
    const raw = localStorage.getItem(getActiveDraftStorageKey(uid));
    return raw ? (JSON.parse(raw) as CardioActivityDraft) : null;
  } catch {
    return null;
  }
}

export async function loadActiveCardioDraftAsync(
  uid?: string | null
): Promise<CardioActivityDraft | null> {
  const localDraft = loadActiveCardioDraft(uid);
  try {
    const idbDraft = await offlineCardioDb.loadActiveRunDraft(uid);
    if (!idbDraft) return localDraft;
    if (!localDraft) return idbDraft;
    // Prefer whichever draft holds more route points or fresher state
    if (idbDraft.id === localDraft.id) {
      return idbDraft.points.length >= localDraft.points.length
        ? idbDraft
        : localDraft;
    }
    return (idbDraft.lastTickMs || 0) >= (localDraft.lastTickMs || 0)
      ? idbDraft
      : localDraft;
  } catch {
    return localDraft;
  }
}

export function saveActiveCardioDraft(
  uid: string | null | undefined,
  draft: CardioActivityDraft | null
): void {
  const key = getActiveDraftStorageKey(uid);
  try {
    if (!draft) {
      localStorage.removeItem(key);
      void offlineCardioDb.clearActiveRunDraft(uid).catch(() => {});
    } else {
      // Keep max 4000 recent points in localStorage active draft to avoid quota overflow,
      // while IndexedDB stores every route point incrementally with large quota
      const trimmed: CardioActivityDraft = {
        ...draft,
        points: draft.points.length > 4000 ? draft.points.slice(-4000) : draft.points,
        heartRateSamples:
          draft.heartRateSamples.length > 2000
            ? draft.heartRateSamples.slice(-2000)
            : draft.heartRateSamples
      };
      localStorage.setItem(key, JSON.stringify(trimmed));
      void offlineCardioDb
        .saveActiveRunHeader(uid, draft, { syncMissingPoints: true })
        .catch(() => {});
    }
  } catch {
    // ignore storage quota overflow
  }
}

export async function appendActiveCardioPointAsync(
  uid: string | null | undefined,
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
): Promise<void> {
  try {
    await offlineCardioDb.appendActiveRunPoint(uid, runId, point, headerPatch);
  } catch {
    // ignore IDB write errors when quota/private mode blocks IndexedDB
  }
}

export async function clearActiveCardioDraftAsync(
  uid: string | null | undefined
): Promise<void> {
  try {
    localStorage.removeItem(getActiveDraftStorageKey(uid));
  } catch {
    // ignore
  }
  try {
    await offlineCardioDb.clearActiveRunDraft(uid);
  } catch {
    // ignore
  }
}

export function loadCompletionCardioDraft(
  uid?: string | null
): CardioCompletionDraft | null {
  try {
    const raw = localStorage.getItem(getCompletionDraftStorageKey(uid));
    return raw ? (JSON.parse(raw) as CardioCompletionDraft) : null;
  } catch {
    return null;
  }
}

export function saveCompletionCardioDraft(
  uid: string | null | undefined,
  draft: CardioCompletionDraft | null
): void {
  const key = getCompletionDraftStorageKey(uid);
  try {
    if (!draft) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(draft));
    }
  } catch {
    // ignore storage quota overflow
  }
}

export type LocationPermissionState =
  | "granted"
  | "prompt"
  | "denied"
  | "unavailable"
  | "timeout";

export type LocationPrecision = "precise" | "coarse" | "unknown";

export interface LocationPermissionResult {
  granted: boolean;
  state: LocationPermissionState;
  precision?: LocationPrecision;
  isCoarseOnly?: boolean;
  unavailable?: boolean;
  timedOut?: boolean;
  errorCode?: 1 | 2 | 3;
  isIframeBlocked?: boolean;
  message?: string;
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function subscribeLocationPermissionChange(
  onChange: (state: LocationPermissionState) => void
): () => void {
  if (
    isCapacitorNative() ||
    typeof navigator === "undefined" ||
    !navigator.permissions ||
    typeof navigator.permissions.query !== "function"
  ) {
    return () => {};
  }

  let active = true;
  let permStatusRef: PermissionStatus | null = null;
  const handleChange = () => {
    if (!active || !permStatusRef) return;
    if (permStatusRef.state === "granted") onChange("granted");
    else if (permStatusRef.state === "denied") onChange("denied");
    else onChange("prompt");
  };

  void navigator.permissions
    .query({ name: "geolocation" as PermissionName })
    .then((permStatus) => {
      if (!active) return;
      permStatusRef = permStatus;
      permStatus.addEventListener?.("change", handleChange);
      if (!permStatus.addEventListener) {
        permStatus.onchange = handleChange;
      }
    })
    .catch(() => {
      // Ignore unsupported browsers
    });

  return () => {
    active = false;
    if (permStatusRef) {
      permStatusRef.removeEventListener?.("change", handleChange);
      if (permStatusRef.onchange === handleChange) {
        permStatusRef.onchange = null;
      }
      permStatusRef = null;
    }
  };
}

export async function checkLocationPermissionStatus(): Promise<{
  state: LocationPermissionState;
  precision?: LocationPrecision;
  isCoarseOnly?: boolean;
  isIframeBlocked?: boolean;
  message?: string;
}> {
  if (isCapacitorNative()) {
    try {
      const current = await Geolocation.checkPermissions();
      if (current.location === "granted") {
        return { state: "granted", precision: "precise" };
      }
      if (current.coarseLocation === "granted") {
        return {
          state: "granted",
          precision: "coarse",
          isCoarseOnly: true,
          message:
            "Only Approximate Location is allowed on Android. Enable Precise Location in App Settings → Permissions → Location → Use precise location ON."
        };
      }
      if (current.location === "denied" && current.coarseLocation === "denied") {
        return {
          state: "denied",
          precision: "unknown",
          message:
            "Location permission is disabled. Allow Precise Location access in your phone settings to map outdoor routes."
        };
      }
      return { state: "prompt", precision: "unknown" };
    } catch (err: any) {
      return {
        state: "unavailable",
        message: err?.message || "Unable to verify native location services."
      };
    }
  }

  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return {
      state: "unavailable",
      message: "GPS geolocation is unavailable on this browser/device."
    };
  }

  if (typeof window !== "undefined" && window.isSecureContext === false) {
    return {
      state: "unavailable",
      message: "GPS requires a secure HTTPS connection. Open ALEXFITNESSHUB over https:// to track outdoor routes."
    };
  }

  const inIframe = isEmbeddedIframe();

  try {
    if (navigator.permissions && typeof navigator.permissions.query === "function") {
      const permStatus = await navigator.permissions.query({
        name: "geolocation" as PermissionName
      });
      if (permStatus.state === "granted") return { state: "granted", precision: "unknown" };
      if (permStatus.state === "denied") {
        return {
          state: "denied",
          isIframeBlocked: inIframe,
          message: inIframe
            ? "Location access appears blocked inside this embedded preview. Open the app in a new browser tab or enable Location for this site."
            : "Location permission is blocked in your browser. Enable Precise Location for this site and tap Try again."
        };
      }
      return { state: "prompt" };
    }
  } catch {
    // Safari / older WebViews may reject navigator.permissions.query("geolocation")
  }

  return { state: "prompt" };
}

function getCurrentPositionOnce(
  options: PositionOptions
): Promise<{ ok: true; accuracy: number | null } | { ok: false; code: number; message: string }> {
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ ok: true, accuracy: pos.coords?.accuracy ?? null }),
      (err) => resolve({ ok: false, code: err.code, message: err.message }),
      options
    );
  });
}

export async function requestLocationPermission(): Promise<LocationPermissionResult> {
  if (isCapacitorNative()) {
    try {
      const current = await Geolocation.checkPermissions();
      if (current.location === "granted") {
        return { granted: true, state: "granted", precision: "precise" };
      }
      const req = await Geolocation.requestPermissions({
        permissions: ["location", "coarseLocation"]
      });
      if (req.location === "granted") {
        return { granted: true, state: "granted", precision: "precise" };
      }
      if (req.coarseLocation === "granted") {
        return {
          granted: true,
          state: "granted",
          precision: "coarse",
          isCoarseOnly: true,
          message:
            "Only Approximate Location was granted (±2000m). Turn on Use precise location in App Settings for accurate outdoor route tracking."
        };
      }
      return {
        granted: false,
        state: "denied",
        errorCode: 1,
        message:
          "Location access was denied. Enable While Using + Precise Location in device settings to map your route."
      };
    } catch (err: any) {
      return {
        granted: false,
        state: "unavailable",
        unavailable: true,
        errorCode: 2,
        message: err?.message || "Unable to verify native location permissions."
      };
    }
  }

  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return {
      granted: false,
      state: "unavailable",
      unavailable: true,
      errorCode: 2,
      message: "GPS geolocation is unavailable on this browser/device."
    };
  }

  if (typeof window !== "undefined" && window.isSecureContext === false) {
    return {
      granted: false,
      state: "unavailable",
      unavailable: true,
      errorCode: 2,
      message: "GPS requires a secure HTTPS connection. Open ALEXFITNESSHUB over https:// to track outdoor routes."
    };
  }

  const inIframe = isEmbeddedIframe();
  const attempt = await getCurrentPositionOnce({
    enableHighAccuracy: true,
    timeout: 20000,
    maximumAge: 0
  });

  if (attempt.ok === true) {
    const isCoarseOnly = typeof attempt.accuracy === "number" && attempt.accuracy > 200;
    return {
      granted: true,
      state: "granted",
      precision: isCoarseOnly ? "coarse" : "precise",
      isCoarseOnly
    };
  }

  if (attempt.code === 1) {
    return {
      granted: false,
      state: "denied",
      errorCode: 1,
      isIframeBlocked: inIframe,
      message: inIframe
        ? "Location permission was blocked inside the embedded frame. Open ALEXFITNESSHUB in a new tab or allow Location for this site."
        : "Location permission blocked. Allow Precise Location access in your browser settings or log an indoor workout."
    };
  }

  if (attempt.code === 2) {
    return {
      granted: false,
      state: "unavailable",
      unavailable: true,
      errorCode: 2,
      message:
        "Device location (GPS) is turned off or unavailable. Turn on device location and tap I turned it on."
    };
  }

  return {
    granted: false,
    state: "timeout",
    timedOut: true,
    errorCode: 3,
    message:
      "Precise GPS fix timed out (20s). Step under open sky or turn on Precise Location in Settings, then tap Try again."
  };
}

export async function openNativeLocationSettings(): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    await BackgroundGeolocation.openSettings();
  } catch {
    // ignore if unavailable
  }
}

export interface GpsTrackingHandle {
  stop: () => Promise<void>;
}

export interface GpsDiagnosticSnapshot {
  lastFixTimeMs: number | null;
  lat: number | null;
  lng: number | null;
  accuracyM: number | null;
  lastErrorCode: number | string | null;
  lastErrorMessage: string | null;
  droppedStaleCount: number;
  droppedDuplicateCount: number;
  droppedInvalidCount: number;
  isSecureContext?: boolean;
  isIframe?: boolean;
  consecutiveErrors?: number;
  signalState?: GpsSignalStatus;
  precision?: LocationPrecision;
}

function isValidGpsFix(
  lat: number,
  lng: number,
  accuracy: number | null | undefined,
  timestamp: number
): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  if (typeof accuracy === "number" && (!Number.isFinite(accuracy) || accuracy < 0)) return false;
  if (!Number.isFinite(timestamp) || timestamp <= 0) return false;
  return true;
}

/**
 * Starts real GPS tracking using Capacitor BackgroundGeolocation + Geolocation on iOS/Android
 * (persistent foreground notification + background survival) or Web Geolocation + WakeLock.
 */
export async function startRealtimeGpsTracking(callbacks: {
  onPoint: (point: GpsRoutePoint) => void;
  onStatus: (status: GpsSignalStatus, detail?: string) => void;
  onHeartbeat?: (fix: { accuracy: number | null; timestamp: number }) => void;
  onDiagnostic?: (snapshot: GpsDiagnosticSnapshot) => void;
}): Promise<GpsTrackingHandle> {
  let stopped = false;
  let nativeWatcherId: string | null = null;
  let nativeGeoWatchId: string | null = null;
  let webWatchId: number | null = null;
  let wakeLockSentinel: any = null;
  let lastCoordKey: string | null = null;
  let lastEmittedAcc: number | null = null;
  let lastPointEmitMs = 0;
  let hasDeliveredHighAccuracyFix = false;
  let retryTimerId: number | null = null;
  let hasReceivedFirstFix = false;
  let consecutiveErrors = 0;
  const secureCtx = typeof window !== "undefined" ? window.isSecureContext !== false : true;
  const inIframe = isEmbeddedIframe();
  const diag: GpsDiagnosticSnapshot = {
    lastFixTimeMs: null,
    lat: null,
    lng: null,
    accuracyM: null,
    lastErrorCode: null,
    lastErrorMessage: null,
    droppedStaleCount: 0,
    droppedDuplicateCount: 0,
    droppedInvalidCount: 0,
    isSecureContext: secureCtx,
    isIframe: inIframe,
    consecutiveErrors: 0,
    signalState: "initializing",
    precision: "unknown"
  };
  const emitDiag = () => callbacks.onDiagnostic?.({ ...diag });

  const processIncomingFix = (raw: {
    lat: number;
    lng: number;
    alt: number | null;
    accuracy: number | null;
    speed: number | null;
    heading: number | null;
    timestamp: number;
    isNativeBackground?: boolean;
  }) => {
    if (stopped) return;
    const now = Date.now();
    if (!isValidGpsFix(raw.lat, raw.lng, raw.accuracy, raw.timestamp)) {
      diag.droppedInvalidCount += 1;
      emitDiag();
      return;
    }

    // Reject stale cached fixes older than GPS_STALE_FIX_MAX_AGE_MS (30s).
    const maxAgeMs = hasReceivedFirstFix ? GPS_STALE_FIX_MAX_AGE_MS : Math.max(GPS_STALE_FIX_MAX_AGE_MS, 60000);
    if (now - raw.timestamp > maxAgeMs) {
      diag.droppedStaleCount += 1;
      emitDiag();
      return;
    }

    // Normalize future-skewed timestamps from device clocks to local now
    const safeTimestamp = raw.timestamp > now + 5000 ? now : raw.timestamp;
    const acc = typeof raw.accuracy === "number" ? raw.accuracy : 99;
    const coordKey = `${raw.lat.toFixed(7)},${raw.lng.toFixed(7)}`;
    const accuracyImprovedSignificantly =
      lastEmittedAcc === null ||
      (acc <= GPS_LOCK_ACCURACY_M && lastEmittedAcc > GPS_LOCK_ACCURACY_M) ||
      lastEmittedAcc - acc >= 10;

    // Ignore exact duplicate stationary coordinates once high-accuracy lock is established,
    // while keeping heartbeat alive AND allowing lock acquisition / accuracy upgrades through.
    if (coordKey === lastCoordKey) {
      const shouldPulseDuringAcquisition = !hasDeliveredHighAccuracyFix && now - lastPointEmitMs >= 1500;
      if (!accuracyImprovedSignificantly && !shouldPulseDuringAcquisition) {
        diag.droppedDuplicateCount += 1;
        diag.lastFixTimeMs = now;
        consecutiveErrors = 0;
        diag.consecutiveErrors = 0;
        if (typeof raw.accuracy === "number") diag.accuracyM = raw.accuracy;
        emitDiag();
        callbacks.onHeartbeat?.({ accuracy: raw.accuracy ?? null, timestamp: safeTimestamp });
        return;
      }
    }

    lastCoordKey = coordKey;
    lastEmittedAcc = acc;
    lastPointEmitMs = now;
    hasReceivedFirstFix = true;
    consecutiveErrors = 0;
    if (acc <= GPS_LOCK_ACCURACY_M) {
      hasDeliveredHighAccuracyFix = true;
    }

    diag.lastFixTimeMs = now;
    diag.lat = raw.lat;
    diag.lng = raw.lng;
    diag.accuracyM = raw.accuracy;
    diag.lastErrorCode = null;
    diag.lastErrorMessage = null;
    diag.consecutiveErrors = 0;
    diag.precision = acc > 200 ? "coarse" : "precise";

    const nextSignal: GpsSignalStatus =
      acc <= GPS_LOCK_ACCURACY_M
        ? raw.isNativeBackground
          ? "background_active"
          : "locked"
        : "weak";
    diag.signalState = nextSignal;
    emitDiag();

    callbacks.onStatus(
      nextSignal,
      acc > 200
        ? `Approximate location only (±${Math.round(acc)}m) — enable Precise Location`
        : nextSignal === "weak"
          ? `Weak GPS accuracy (±${Math.round(acc)}m)`
          : `GPS connected (±${Math.round(acc)}m)`
    );
    callbacks.onPoint({
      lat: raw.lat,
      lng: raw.lng,
      alt: raw.alt,
      accuracy: raw.accuracy,
      speed: raw.speed,
      heading: raw.heading,
      timestamp: safeTimestamp
    });
  };

  const acquireWakeLock = async () => {
    try {
      if (typeof navigator !== "undefined" && (navigator as any).wakeLock?.request) {
        wakeLockSentinel = await (navigator as any).wakeLock.request("screen");
      }
    } catch {
      // Wake Lock not granted or unsupported
    }
  };

  await acquireWakeLock();

  const onVisibilityChange = () => {
    if (!stopped && document.visibilityState === "visible" && !wakeLockSentinel) {
      void acquireWakeLock();
    }
  };
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }

  callbacks.onStatus("initializing", "GPS initializing...");

  if (!isCapacitorNative() && !secureCtx) {
    diag.lastErrorCode = "INSECURE_CONTEXT";
    diag.lastErrorMessage = "Geolocation requires HTTPS.";
    diag.signalState = "unavailable";
    emitDiag();
    callbacks.onStatus("unavailable", "GPS requires a secure HTTPS connection.");
  }

  const attachWebWatch = () => {
    if (stopped || typeof navigator === "undefined" || !("geolocation" in navigator)) return;
    if (webWatchId !== null) {
      navigator.geolocation.clearWatch(webWatchId);
      webWatchId = null;
    }

    // Fast one-shot coarse/cached fix so the map centers and UI responds right away
    // while high-accuracy satellite lock is still warming up on Android/iOS.
    if (!hasReceivedFirstFix) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (stopped || hasReceivedFirstFix) return;
          processIncomingFix({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            alt: pos.coords.altitude ?? null,
            accuracy: pos.coords.accuracy ?? null,
            speed: pos.coords.speed ?? null,
            heading: pos.coords.heading ?? null,
            timestamp: pos.timestamp || Date.now(),
            isNativeBackground: false
          });
        },
        () => {
          // Non-fatal: the continuous high-accuracy watchPosition below handles real errors.
        },
        {
          enableHighAccuracy: false,
          maximumAge: 60000,
          timeout: 5000
        }
      );
    }

    webWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        processIncomingFix({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          alt: pos.coords.altitude ?? null,
          accuracy: pos.coords.accuracy ?? null,
          speed: pos.coords.speed ?? null,
          heading: pos.coords.heading ?? null,
          timestamp: pos.timestamp || Date.now(),
          isNativeBackground: false
        });
      },
      (err) => {
        if (stopped) return;
        consecutiveErrors += 1;
        diag.lastErrorCode = err.code;
        diag.lastErrorMessage = err.message || null;
        diag.consecutiveErrors = consecutiveErrors;

        if (err.code === err.PERMISSION_DENIED) {
          diag.signalState = "denied";
          emitDiag();
          callbacks.onStatus(
            "denied",
            "Location permission blocked. Enable Precise Location in browser settings or log indoor workout."
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          const status: GpsSignalStatus = hasReceivedFirstFix && consecutiveErrors < 3 ? "disconnected" : "unavailable";
          diag.signalState = status;
          emitDiag();
          callbacks.onStatus(
            status,
            status === "disconnected"
              ? "GPS temporarily disconnected — preserving route and waiting to reconnect..."
              : "Device location (GPS) is turned off or unavailable."
          );
        } else {
          diag.signalState = "timeout";
          emitDiag();
          callbacks.onStatus(
            "timeout",
            consecutiveErrors >= 3
              ? "Temporary GPS timeout — refreshing receiver..."
              : "Waiting for satellite fix (temporary timeout)..."
          );
          if (consecutiveErrors >= 3) {
            consecutiveErrors = 0;
            if (retryTimerId !== null) window.clearTimeout(retryTimerId);
            retryTimerId = window.setTimeout(() => {
              retryTimerId = null;
              if (!stopped) attachWebWatch();
            }, 2500);
          }
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 15000
      }
    );
  };

  if (isCapacitorNative()) {
    // Also run Capacitor high-accuracy foreground watch so stationary devices waiting for lock get immediate ACCESS_FINE_LOCATION updates
    try {
      nativeGeoWatchId = await Geolocation.watchPosition(
        { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 },
        (pos, err) => {
          if (stopped || err || !pos?.coords) return;
          processIncomingFix({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            alt: pos.coords.altitude ?? null,
            accuracy: pos.coords.accuracy ?? null,
            speed: pos.coords.speed ?? null,
            heading: pos.coords.heading ?? null,
            timestamp: pos.timestamp || Date.now(),
            isNativeBackground: false
          });
        }
      );
    } catch {
      // Fallback safely to BackgroundGeolocation below
    }

    try {
      nativeWatcherId = await BackgroundGeolocation.addWatcher(
        {
          backgroundTitle: "ALEXFITNESSHUB GPS Active",
          backgroundMessage: "Tracking your cardio route & pace in the background.",
          requestPermissions: true,
          stale: false,
          distanceFilter: 0
        },
        (location, error) => {
          if (stopped) return;
          if (error) {
            diag.lastErrorCode = error.code || "NATIVE_ERROR";
            diag.lastErrorMessage = error.message || null;
            emitDiag();
            if (error.code === "NOT_AUTHORIZED") {
              callbacks.onStatus(
                "denied",
                "Background location denied. Open device settings to allow Always / Precise Location."
              );
            } else {
              callbacks.onStatus("weak", error.message || "Reacquiring GPS fix...");
            }
            return;
          }
          if (!location) return;
          processIncomingFix({
            lat: location.latitude,
            lng: location.longitude,
            alt: location.altitude ?? null,
            accuracy: location.accuracy ?? null,
            speed: location.speed ?? null,
            heading: location.bearing ?? null,
            timestamp: location.time || Date.now(),
            isNativeBackground: true
          });
        }
      );
    } catch (err: any) {
      if (!nativeGeoWatchId) {
        diag.lastErrorCode = "NATIVE_INIT_FAIL";
        diag.lastErrorMessage = err?.message || "Native background GPS failed.";
        emitDiag();
        callbacks.onStatus("unavailable", err?.message || "Native background GPS failed.");
      }
    }
  } else if (typeof navigator !== "undefined" && "geolocation" in navigator) {
    attachWebWatch();
  } else {
    diag.lastErrorCode = "NO_API";
    diag.lastErrorMessage = "Geolocation API unavailable.";
    emitDiag();
    callbacks.onStatus("unavailable", "Geolocation API unavailable in this environment.");
  }

  return {
    stop: async () => {
      stopped = true;
      if (retryTimerId !== null) {
        window.clearTimeout(retryTimerId);
        retryTimerId = null;
      }
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibilityChange);
      }
      if (wakeLockSentinel) {
        try {
          await wakeLockSentinel.release();
        } catch {}
        wakeLockSentinel = null;
      }
      if (nativeWatcherId) {
        try {
          await BackgroundGeolocation.removeWatcher({ id: nativeWatcherId });
        } catch {}
        nativeWatcherId = null;
      }
      if (nativeGeoWatchId) {
        try {
          await Geolocation.clearWatch({ id: nativeGeoWatchId });
        } catch {}
        nativeGeoWatchId = null;
      }
      if (webWatchId !== null && typeof navigator !== "undefined" && "geolocation" in navigator) {
        navigator.geolocation.clearWatch(webWatchId);
        webWatchId = null;
      }
    }
  };
}

/**
 * Optional Web Bluetooth GATT Heart Rate monitor (Service 0x180D / Characteristic 0x2A37).
 * Connects strictly to physical Bluetooth chest straps/watches when available; never fabricates HR.
 */
export async function connectBluetoothHeartRateMonitor(
  onBpm: (bpm: number) => void,
  onDisconnect?: () => void
): Promise<{ deviceName: string; disconnect: () => void } | null> {
  const navBle = typeof navigator !== "undefined" ? (navigator as any).bluetooth : null;
  if (!navBle || typeof navBle.requestDevice !== "function") {
    throw new Error("Bluetooth Heart Rate sensors require Chrome/Edge/Android Web Bluetooth support.");
  }

  const device = await navBle.requestDevice({
    filters: [{ services: ["heart_rate"] }]
  });
  const server = await device.gatt.connect();
  const service = await server.getPrimaryService("heart_rate");
  const characteristic = await service.getCharacteristic("heart_rate_measurement");

  const handleNotification = (event: any) => {
    const value: DataView = event.target.value;
    if (!value || value.byteLength < 2) return;
    const flags = value.getUint8(0);
    const is16Bit = (flags & 0x01) !== 0;
    const bpm = is16Bit ? value.getUint16(1, true) : value.getUint8(1);
    if (bpm >= 35 && bpm <= 235) {
      onBpm(bpm);
    }
  };

  characteristic.addEventListener("characteristicvaluechanged", handleNotification);
  await characteristic.startNotifications();

  const disconnectListener = () => {
    onDisconnect?.();
  };
  device.addEventListener("gattserverdisconnected", disconnectListener);

  return {
    deviceName: device.name || "Heart Rate Strap",
    disconnect: () => {
      try {
        characteristic.removeEventListener("characteristicvaluechanged", handleNotification);
        device.removeEventListener("gattserverdisconnected", disconnectListener);
        if (device.gatt?.connected) {
          device.gatt.disconnect();
        }
      } catch {}
    }
  };
}
