/**
 * Health Sync Service
 * Reads real daily step count, active calories burned, and distance from
 * native iOS HealthKit / Android Health Connect (@capgo/capacitor-health) or Web Health API.
 * When no native health provider is available on this device, stores explicit manual entries only —
 * never fabricates, simulates, or randomizes health metrics.
 */

import { Health } from "@capgo/capacitor-health";
import { getNativePlatform, isCapacitorNative } from "../platform/apiClient";

export type HealthSyncSource =
  | "Apple HealthKit (Native)"
  | "Android Health Connect (Native)"
  | "Web Health API (Native)"
  | "Manual entry"
  | "Not connected";

export interface AppleHealthData {
  steps: number;
  stepGoal: number;
  activeCalories: number;
  calorieGoal: number;
  distanceKm: number;
  lastSyncedAt: string | null;
  isConnected: boolean;
  hasManualEntry?: boolean;
  syncSource: HealthSyncSource;
  statusMessage?: string;
}

const STORAGE_KEY = "alexfit_apple_health_sync_data";

const EMPTY_HEALTH_DATA: AppleHealthData = {
  steps: 0,
  stepGoal: 10000,
  activeCalories: 0,
  calorieGoal: 600,
  distanceKm: 0,
  lastSyncedAt: null,
  isConnected: false,
  hasManualEntry: false,
  syncSource: "Not connected"
};

export function getStoredAppleHealthData(): AppleHealthData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.steps === "number") {
        // Ignore legacy simulated baselines that were never real or manually entered
        const isLegacyFake =
          (parsed.syncSource === "WebKit HealthKit Bridge" ||
            parsed.syncSource === "Apple Health Manual Calibrator") &&
          !parsed.hasManualEntry;
        if (isLegacyFake) {
          return { ...EMPTY_HEALTH_DATA };
        }
        return {
          ...EMPTY_HEALTH_DATA,
          ...parsed,
          isConnected: Boolean(parsed.isConnected) && (
            parsed.syncSource === "Apple HealthKit (Native)" ||
            parsed.syncSource === "Android Health Connect (Native)" ||
            parsed.syncSource === "Web Health API (Native)"
          )
        };
      }
    }
  } catch (err) {
    console.warn("[HealthSync] Error reading stored health data:", err);
  }

  return { ...EMPTY_HEALTH_DATA };
}

export function saveStoredAppleHealthData(data: AppleHealthData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    window.dispatchEvent(new CustomEvent("alexfit_apple_health_updated", { detail: data }));
  } catch (err) {
    console.warn("[HealthSync] Error saving stored health data:", err);
  }
}

/**
 * Checks if the current runtime exposes a real HealthKit / Health Connect / Web Health provider
 */
export function isWebHealthApiAvailable(): boolean {
  if (isCapacitorNative()) return true;
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const navHealth = (navigator as any).health;
  return Boolean(navHealth && typeof navHealth.query === "function");
}

/**
 * Reads real health data when a native provider is available, or saves explicit manual input.
 * Never returns simulated values or marks disconnected browsers as synced/verified.
 */
export async function syncFromWebHealthApi(
  customSteps?: number,
  customCalories?: number,
  customDistanceKm?: number,
  customStepGoal?: number
): Promise<AppleHealthData> {
  const current = getStoredAppleHealthData();
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // Explicit manual entry path
  if (typeof customSteps === "number" || typeof customCalories === "number") {
    const steps =
      typeof customSteps === "number" && Number.isFinite(customSteps) && customSteps >= 0
        ? Math.round(customSteps)
        : current.steps;
    const activeCalories =
      typeof customCalories === "number" && Number.isFinite(customCalories) && customCalories >= 0
        ? Math.round(customCalories)
        : current.activeCalories;
    const distanceKm =
      typeof customDistanceKm === "number" && Number.isFinite(customDistanceKm) && customDistanceKm >= 0
        ? Math.round(customDistanceKm * 10) / 10
        : current.distanceKm;
    const stepGoal =
      typeof customStepGoal === "number" && Number.isFinite(customStepGoal) && customStepGoal >= 1000
        ? Math.round(customStepGoal)
        : current.stepGoal;

    const manual: AppleHealthData = {
      ...current,
      steps,
      stepGoal,
      activeCalories,
      distanceKm,
      lastSyncedAt: now.toISOString(),
      isConnected: false,
      hasManualEntry: true,
      syncSource: "Manual entry",
      statusMessage: "Saved as manual entry."
    };
    saveStoredAppleHealthData(manual);
    return manual;
  }

  // Native iOS HealthKit / Android Health Connect via @capgo/capacitor-health
  if (isCapacitorNative()) {
    try {
      const availability = await Health.isAvailable();
      if (availability?.available) {
        const authStatus = await Health.requestAuthorization({
          read: ["steps", "calories", "distance"],
          write: []
        });

        const hasStepsAuth = Boolean(authStatus?.readAuthorized?.includes("steps"));
        const hasCaloriesAuth = Boolean(authStatus?.readAuthorized?.includes("calories"));
        const hasDistanceAuth = Boolean(authStatus?.readAuthorized?.includes("distance"));

        if (!hasStepsAuth && !hasCaloriesAuth && !hasDistanceAuth) {
          const denied: AppleHealthData = {
            ...current,
            isConnected: false,
            syncSource: "Not connected",
            statusMessage: "Health permission was not granted."
          };
          saveStoredAppleHealthData(denied);
          return denied;
        }

        const startIso = todayStart.toISOString();
        const endIso = now.toISOString();

        const [stepsRes, caloriesRes, distanceRes] = await Promise.all([
          hasStepsAuth
            ? Health.queryAggregated({
                dataType: "steps",
                startDate: startIso,
                endDate: endIso,
                bucket: "day",
                aggregation: "sum"
              }).catch(() => null)
            : Promise.resolve(null),
          hasCaloriesAuth
            ? Health.queryAggregated({
                dataType: "calories",
                startDate: startIso,
                endDate: endIso,
                bucket: "day",
                aggregation: "sum"
              }).catch(() => null)
            : Promise.resolve(null),
          hasDistanceAuth
            ? Health.queryAggregated({
                dataType: "distance",
                startDate: startIso,
                endDate: endIso,
                bucket: "day",
                aggregation: "sum"
              }).catch(() => null)
            : Promise.resolve(null)
        ]);

        const sumSamples = (samples?: Array<{ value?: number }>) =>
          (samples || []).reduce((acc, s) => acc + (Number(s?.value) || 0), 0);

        const nativeSteps = stepsRes ? Math.round(sumSamples(stepsRes.samples)) : 0;
        const nativeCalories = caloriesRes ? Math.round(sumSamples(caloriesRes.samples)) : 0;
        const nativeMeters = distanceRes ? sumSamples(distanceRes.samples) : 0;
        const distanceKm = nativeMeters > 0 ? Math.round((nativeMeters / 1000) * 10) / 10 : 0;

        const nativeSource: HealthSyncSource =
          getNativePlatform() === "ios"
            ? "Apple HealthKit (Native)"
            : "Android Health Connect (Native)";

        const nativeSynced: AppleHealthData = {
          ...current,
          steps: nativeSteps,
          activeCalories: nativeCalories,
          distanceKm,
          lastSyncedAt: now.toISOString(),
          isConnected: true,
          syncSource: nativeSource,
          statusMessage: `Updated from ${nativeSource}.`
        };

        saveStoredAppleHealthData(nativeSynced);
        return nativeSynced;
      }
    } catch (nativeErr) {
      console.warn("[HealthSync] Native health query failed:", nativeErr);
      return {
        ...current,
        isConnected: false,
        syncSource: current.hasManualEntry ? "Manual entry" : "Not connected",
        statusMessage: "Could not read health data from this device."
      };
    }
  }

  // Real Web Health API (only when the browser genuinely implements navigator.health.query)
  const navHealth = typeof navigator !== "undefined" ? (navigator as any).health : undefined;
  if (navHealth && typeof navHealth.query === "function") {
    try {
      if (typeof navHealth.requestAuthorization === "function") {
        await navHealth.requestAuthorization([
          { type: "steps", access: "read" },
          { type: "active_calories", access: "read" }
        ]);
      }

      const queryResult = await navHealth.query({
        metrics: ["steps", "active_calories"],
        startDate: todayStart,
        endDate: now
      });

      const steps = Number(queryResult?.steps ?? queryResult?.stepCount ?? 0) || 0;
      const activeCalories =
        Number(queryResult?.activeCalories ?? queryResult?.activeEnergyBurned ?? 0) || 0;
      const distanceKm =
        typeof queryResult?.distanceKm === "number"
          ? Math.round(queryResult.distanceKm * 10) / 10
          : 0;

      const syncedData: AppleHealthData = {
        ...current,
        steps,
        activeCalories,
        distanceKm,
        lastSyncedAt: now.toISOString(),
        isConnected: true,
        syncSource: "Web Health API (Native)",
        statusMessage: "Updated from Web Health API."
      };

      saveStoredAppleHealthData(syncedData);
      return syncedData;
    } catch (apiErr) {
      console.warn("[HealthSync] Web Health API query failed:", apiErr);
      return {
        ...current,
        isConnected: false,
        syncSource: current.hasManualEntry ? "Manual entry" : "Not connected",
        statusMessage: "Web Health API did not return data."
      };
    }
  }

  // No real health provider exists on this browser — be completely honest
  return {
    ...current,
    isConnected: false,
    syncSource: current.hasManualEntry ? "Manual entry" : "Not connected",
    statusMessage: "Automatic health sync is not available in this browser. You can enter your own numbers manually."
  };
}
