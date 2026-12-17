import { registerPlugin } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { isCapacitorNative } from "./apiClient";
import {
  CardioActivityDraft,
  CardioCompletionDraft,
  GpsRoutePoint,
  GpsSignalStatus
} from "../types/cardio";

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

export function saveActiveCardioDraft(
  uid: string | null | undefined,
  draft: CardioActivityDraft | null
): void {
  const key = getActiveDraftStorageKey(uid);
  try {
    if (!draft) {
      localStorage.removeItem(key);
    } else {
      // Keep max 4000 recent points in localStorage active draft to avoid quota overflow
      const trimmed: CardioActivityDraft = {
        ...draft,
        points: draft.points.length > 4000 ? draft.points.slice(-4000) : draft.points,
        heartRateSamples:
          draft.heartRateSamples.length > 2000
            ? draft.heartRateSamples.slice(-2000)
            : draft.heartRateSamples
      };
      localStorage.setItem(key, JSON.stringify(trimmed));
    }
  } catch {
    // ignore storage quota overflow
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

export interface LocationPermissionResult {
  granted: boolean;
  state: LocationPermissionState;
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
  isIframeBlocked?: boolean;
  message?: string;
}> {
  if (isCapacitorNative()) {
    try {
      const current = await Geolocation.checkPermissions();
      if (current.location === "granted" || current.coarseLocation === "granted") {
        return { state: "granted" };
      }
      if (current.location === "denied" && current.coarseLocation === "denied") {
        return {
          state: "denied",
          message:
            "Location permission is disabled. Allow location access in your phone settings to map outdoor routes."
        };
      }
      return { state: "prompt" };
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

  const inIframe = isEmbeddedIframe();

  try {
    if (navigator.permissions && typeof navigator.permissions.query === "function") {
      const permStatus = await navigator.permissions.query({
        name: "geolocation" as PermissionName
      });
      if (permStatus.state === "granted") return { state: "granted" };
      if (permStatus.state === "denied") {
        return {
          state: "denied",
          isIframeBlocked: inIframe,
          message: inIframe
            ? "Location access appears blocked inside this embedded preview. Open the app in a new browser tab or enable Location for this site."
            : "Location permission is blocked in your browser. Enable Location for this site and tap Try again."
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
): Promise<{ ok: true } | { ok: false; code: number; message: string }> {
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      () => resolve({ ok: true }),
      (err) => resolve({ ok: false, code: err.code, message: err.message }),
      options
    );
  });
}

export async function requestLocationPermission(): Promise<LocationPermissionResult> {
  if (isCapacitorNative()) {
    try {
      const current = await Geolocation.checkPermissions();
      if (
        current.location === "granted" ||
        current.coarseLocation === "granted"
      ) {
        return { granted: true, state: "granted" };
      }
      const req = await Geolocation.requestPermissions({
        permissions: ["location", "coarseLocation"]
      });
      const ok =
        req.location === "granted" || req.coarseLocation === "granted";
      return ok
        ? { granted: true, state: "granted" }
        : {
            granted: false,
            state: "denied",
            errorCode: 1,
            message:
              "Location access was denied. Enable Always / While Using Location in device settings to map your route."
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

  const inIframe = isEmbeddedIframe();
  const posOptions: PositionOptions = {
    enableHighAccuracy: true,
    timeout: 20000,
    maximumAge: 0
  };

  let attempt = await getCurrentPositionOnce(posOptions);
  // Retry once automatically on timeout (code 3) before surfacing an error
  if (attempt.ok === false && attempt.code === 3) {
    attempt = await getCurrentPositionOnce(posOptions);
  }

  if (attempt.ok === true) {
    return { granted: true, state: "granted" };
  }

  if (attempt.code === 1) {
    return {
      granted: false,
      state: "denied",
      errorCode: 1,
      isIframeBlocked: inIframe,
      message: inIframe
        ? "Location permission was blocked inside the embedded frame. Open ALEXFITNESSHUB in a new tab or allow Location for this site."
        : "Location permission blocked. Allow location access in your browser settings or log an indoor workout."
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
      "GPS signal timed out after retrying (20s). Step toward clear sky or a window and tap Try again, or log an indoor workout."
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

/**
 * Starts real GPS tracking using Capacitor BackgroundGeolocation on iOS/Android
 * (persistent foreground notification + background survival) or Web Geolocation + WakeLock.
 */
export async function startRealtimeGpsTracking(callbacks: {
  onPoint: (point: GpsRoutePoint) => void;
  onStatus: (status: GpsSignalStatus, detail?: string) => void;
}): Promise<GpsTrackingHandle> {
  let stopped = false;
  let nativeWatcherId: string | null = null;
  let webWatchId: number | null = null;
  let wakeLockSentinel: any = null;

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

  callbacks.onStatus("acquiring", "Acquiring GPS lock...");

  if (isCapacitorNative()) {
    try {
      nativeWatcherId = await BackgroundGeolocation.addWatcher(
        {
          backgroundTitle: "ALEXFITNESSHUB GPS Active",
          backgroundMessage: "Tracking your cardio route & pace in the background.",
          requestPermissions: true,
          stale: false,
          distanceFilter: 3
        },
        (location, error) => {
          if (stopped) return;
          if (error) {
            if (error.code === "NOT_AUTHORIZED") {
              callbacks.onStatus(
                "denied",
                "Background location denied. Open device settings to allow Always Location."
              );
            } else {
              callbacks.onStatus("weak", error.message || "Reacquiring GPS fix...");
            }
            return;
          }
          if (!location) return;
          const acc = typeof location.accuracy === "number" ? location.accuracy : 99;
          callbacks.onStatus(
            acc <= 25 ? "background_active" : "weak",
            `GPS ±${Math.round(acc)}m`
          );
          callbacks.onPoint({
            lat: location.latitude,
            lng: location.longitude,
            alt: location.altitude ?? null,
            accuracy: location.accuracy ?? null,
            speed: location.speed ?? null,
            heading: location.bearing ?? null,
            timestamp: location.time || Date.now()
          });
        }
      );
    } catch (err: any) {
      callbacks.onStatus("unavailable", err?.message || "Native background GPS failed.");
    }
  } else if (typeof navigator !== "undefined" && "geolocation" in navigator) {
    webWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (stopped) return;
        const { latitude, longitude, altitude, accuracy, speed, heading } = pos.coords;
        callbacks.onStatus(
          accuracy <= 25 ? "locked" : "weak",
          `GPS ±${Math.round(accuracy)}m`
        );
        callbacks.onPoint({
          lat: latitude,
          lng: longitude,
          alt: altitude ?? null,
          accuracy: accuracy ?? null,
          speed: speed ?? null,
          heading: heading ?? null,
          timestamp: pos.timestamp || Date.now()
        });
      },
      (err) => {
        if (stopped) return;
        if (err.code === err.PERMISSION_DENIED) {
          callbacks.onStatus(
            "denied",
            "Location permission denied. Enable GPS permissions or log indoor workout."
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          callbacks.onStatus(
            "unavailable",
            "Device location (GPS) is turned off or unavailable."
          );
        } else {
          callbacks.onStatus("weak", "GPS lock timed out (20s) — retrying automatically...");
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 20000
      }
    );
  } else {
    callbacks.onStatus("unavailable", "Geolocation API unavailable in this environment.");
  }

  return {
    stop: async () => {
      stopped = true;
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
