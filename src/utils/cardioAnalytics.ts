import {
  CardioActivityConfig,
  CardioActivityDraft,
  CardioActivityRecord,
  CardioActivityType,
  CardioCompletionDraft,
  CardioIntelligenceReport,
  CardioPaceProfile,
  CardioSplit,
  GpsRoutePoint,
  HeartRateZoneBreakdown,
  PaceZoneBreakdown,
  PaceZoneDefinition,
  PersonalRecordItem
} from "../types/cardio";

export const CARDIO_ACTIVITY_CONFIGS: Record<CardioActivityType, CardioActivityConfig> = {
  running: {
    id: "running",
    label: "Running",
    shortLabel: "Run",
    usesGps: true,
    met: 9.8,
    accentHex: "#E10600",
    defaultTargetKm: 5,
    description: "Outdoor road or track run with live GPS splits & pace zones."
  },
  walking: {
    id: "walking",
    label: "Walking",
    shortLabel: "Walk",
    usesGps: true,
    met: 4.3,
    accentHex: "#10B981",
    defaultTargetKm: 4,
    description: "Brisk outdoor power walk or recovery mileage."
  },
  cycling: {
    id: "cycling",
    label: "Cycling",
    shortLabel: "Ride",
    usesGps: true,
    met: 8.5,
    accentHex: "#0EA5E9",
    defaultTargetKm: 20,
    description: "Road or urban cycling with live km/h telemetry & elevation."
  },
  hiking: {
    id: "hiking",
    label: "Hiking",
    shortLabel: "Hike",
    usesGps: true,
    met: 6.5,
    accentHex: "#D4AF37",
    defaultTargetKm: 8,
    description: "Elevation climb and trail endurance tracking."
  },
  trail_running: {
    id: "trail_running",
    label: "Trail Running",
    shortLabel: "Trail",
    usesGps: true,
    met: 10.6,
    accentHex: "#EA580C",
    defaultTargetKm: 7,
    description: "Off-road elevation-weighted trail running session."
  },
  indoor_running: {
    id: "indoor_running",
    label: "Indoor Running",
    shortLabel: "Treadmill",
    usesGps: false,
    met: 9.2,
    accentHex: "#E53935",
    defaultTargetKm: 5,
    description: "Treadmill or indoor track run with manual/calibrated distance."
  },
  indoor_cycling: {
    id: "indoor_cycling",
    label: "Indoor Cycling",
    shortLabel: "Spin",
    usesGps: false,
    met: 8.0,
    accentHex: "#6366F1",
    defaultTargetKm: 15,
    description: "Stationary bike, spin studio, or trainer effort."
  },
  jump_rope: {
    id: "jump_rope",
    label: "Jump Rope",
    shortLabel: "Jump Rope",
    usesGps: false,
    met: 11.0,
    accentHex: "#F59E0B",
    defaultTargetKm: 2,
    description: "High-cadence footwork, boxer skips, and anaerobic rope intervals."
  },
  cardio_intervals: {
    id: "cardio_intervals",
    label: "Cardio Intervals",
    shortLabel: "Intervals",
    usesGps: false,
    met: 10.0,
    accentHex: "#E10600",
    defaultTargetKm: 4,
    description: "Guided work-to-rest intervals synced with automatic rest timing."
  },
  other_cardio: {
    id: "other_cardio",
    label: "Other Cardio",
    shortLabel: "Cardio",
    usesGps: false,
    met: 7.5,
    accentHex: "#EC4899",
    defaultTargetKm: 3,
    description: "Rowing, stairs, elliptical, or mixed conditioning."
  }
};

export const CARDIO_ACTIVITY_LIST: CardioActivityConfig[] = Object.values(CARDIO_ACTIVITY_CONFIGS);

export function getActivityConfig(type: CardioActivityType | string | undefined): CardioActivityConfig {
  if (type && type in CARDIO_ACTIVITY_CONFIGS) {
    return CARDIO_ACTIVITY_CONFIGS[type as CardioActivityType];
  }
  return CARDIO_ACTIVITY_CONFIGS.running;
}

export function isOutdoorModality(type: CardioActivityType | string | undefined): boolean {
  return getActivityConfig(type).usesGps;
}

const EARTH_RADIUS_M = 6371008.8;

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export interface KalmanGpsState {
  lat: number;
  lng: number;
  varianceM2: number;
  timestamp: number;
}

/**
 * 1-D accuracy-weighted Kalman smoothing independently on latitude and longitude.
 */
export function smoothGpsPointKalman(
  prevState: KalmanGpsState | null,
  rawPoint: GpsRoutePoint,
  processNoiseMPerSec: number = 3.0
): { state: KalmanGpsState; point: GpsRoutePoint } {
  const accM =
    typeof rawPoint.accuracy === "number" && Number.isFinite(rawPoint.accuracy)
      ? Math.max(3, Math.min(30, rawPoint.accuracy))
      : 10;
  const measurementVarM2 = accM * accM;

  if (!prevState || rawPoint.timestamp - prevState.timestamp > 12000) {
    const initState: KalmanGpsState = {
      lat: rawPoint.lat,
      lng: rawPoint.lng,
      varianceM2: measurementVarM2,
      timestamp: rawPoint.timestamp
    };
    return {
      state: initState,
      point: { ...rawPoint }
    };
  }

  const dtSec = Math.max(0.1, (rawPoint.timestamp - prevState.timestamp) / 1000);
  const predictedVarM2 = prevState.varianceM2 + dtSec * processNoiseMPerSec * processNoiseMPerSec;
  const gain = predictedVarM2 / (predictedVarM2 + measurementVarM2);

  const lat = prevState.lat + gain * (rawPoint.lat - prevState.lat);
  const lng = prevState.lng + gain * (rawPoint.lng - prevState.lng);
  const nextVarM2 = (1 - gain) * predictedVarM2;

  const nextState: KalmanGpsState = {
    lat,
    lng,
    varianceM2: nextVarM2,
    timestamp: rawPoint.timestamp
  };

  return {
    state: nextState,
    point: {
      ...rawPoint,
      lat,
      lng
    }
  };
}

export interface ElevationSmootherState {
  window: number[];
  baselineAlt: number | null;
  totalGainM: number;
}

export function createElevationSmootherState(): ElevationSmootherState {
  return {
    window: [],
    baselineAlt: null,
    totalGainM: 0
  };
}

/**
 * Updates 5-point moving average elevation and accumulates climb only for gains > 3m.
 */
export function pushSmoothedElevationSample(
  state: ElevationSmootherState,
  rawAlt: number | null | undefined
): number {
  if (typeof rawAlt !== "number" || !Number.isFinite(rawAlt)) {
    return Math.round(state.totalGainM);
  }
  state.window.push(rawAlt);
  if (state.window.length > 5) {
    state.window.shift();
  }
  const smoothed =
    state.window.reduce((sum, v) => sum + v, 0) / state.window.length;

  if (state.baselineAlt === null) {
    state.baselineAlt = smoothed;
    return Math.round(state.totalGainM);
  }

  const diff = smoothed - state.baselineAlt;
  if (diff > 3) {
    state.totalGainM += diff;
    state.baselineAlt = smoothed;
  } else if (diff < -3) {
    state.baselineAlt = smoothed;
  }
  return Math.round(state.totalGainM);
}

export const GPS_LOCK_ACCURACY_M = 25;
export const GPS_START_ANYWAY_MAX_ACCURACY_M = 50;
export const GPS_LOCK_TIMEOUT_SEC = 30;
export const GPS_STALE_FIX_MAX_AGE_MS = 30000;
export const GPS_APPROX_WARN_ACCURACY_M = 200;
export const GPS_APPROX_WARN_DELAY_SEC = 15;
export const GPS_MAX_GAP_FOR_DISTANCE_MS = 30000;
export const GPS_SIGNAL_LOST_MS = 25000;

export function resolveDeviceTimeZone(preferred?: string | null): string {
  if (preferred && typeof preferred === "string" && preferred.trim()) {
    try {
      Intl.DateTimeFormat(undefined, { timeZone: preferred.trim() });
      return preferred.trim();
    } catch {
      // fall through
    }
  }
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function formatCardioLocalTimeWithZone(
  isoOrMs: string | number | null | undefined,
  preferredTimeZone?: string | null
): string {
  if (isoOrMs === null || isoOrMs === undefined || isoOrMs === "") return "";
  const dt = new Date(isoOrMs);
  if (Number.isNaN(dt.getTime())) return "";
  const tz = resolveDeviceTimeZone(preferredTimeZone);
  try {
    const timeStr = new Intl.DateTimeFormat(undefined, {
      timeZone: tz,
      hour: "numeric",
      minute: "2-digit"
    }).format(dt);
    const shortZone = new Intl.DateTimeFormat(undefined, {
      timeZone: tz,
      timeZoneName: "short"
    })
      .formatToParts(dt)
      .find((p) => p.type === "timeZoneName")?.value;
    return shortZone ? `${timeStr} (${shortZone})` : `${timeStr} (${tz})`;
  } catch {
    return dt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
}

export function formatCardioTimeRange(
  startIso: string | number | null | undefined,
  endIso: string | number | null | undefined,
  preferredTimeZone?: string | null
): string {
  const tz = resolveDeviceTimeZone(preferredTimeZone);
  const startLabel = formatCardioLocalTimeWithZone(startIso, tz);
  const endLabel = formatCardioLocalTimeWithZone(endIso, tz);
  if (startLabel && endLabel) {
    const startOnly = startLabel.replace(/\s*\([^)]+\)\s*$/, "");
    return `${startOnly} – ${endLabel}`;
  }
  return startLabel || endLabel || "";
}

/**
 * Filters low-accuracy fixes (> 25m), stationary jitter (< 3m or low speed noise),
 * >30s GPS gap jumps, and unrealistic teleport spikes.
 */
export function evaluateGpsStep(
  prevPoint: GpsRoutePoint | null,
  candidate: GpsRoutePoint,
  activityType: CardioActivityType,
  options?: { maxAccuracyM?: number }
): {
  accepted: boolean;
  deltaMeters: number;
  instantSpeedKmh: number;
  isMoving: boolean;
  gapSkipped?: boolean;
} {
  const maxAccuracyM = options?.maxAccuracyM ?? GPS_LOCK_ACCURACY_M;
  if (
    !Number.isFinite(candidate.lat) ||
    !Number.isFinite(candidate.lng) ||
    Math.abs(candidate.lat) > 90 ||
    Math.abs(candidate.lng) > 180
  ) {
    return { accepted: false, deltaMeters: 0, instantSpeedKmh: 0, isMoving: false };
  }
  if (typeof candidate.accuracy === "number" && (!Number.isFinite(candidate.accuracy) || candidate.accuracy > maxAccuracyM)) {
    return { accepted: false, deltaMeters: 0, instantSpeedKmh: 0, isMoving: false };
  }

  if (!prevPoint) {
    const rawSpeedKmh =
      typeof candidate.speed === "number" && candidate.speed >= 0
        ? candidate.speed * 3.6
        : 0;
    return {
      accepted: true,
      deltaMeters: 0,
      instantSpeedKmh: Number(rawSpeedKmh.toFixed(1)),
      isMoving: rawSpeedKmh > 1.8
    };
  }

  const rawDtMs = candidate.timestamp - prevPoint.timestamp;
  if (rawDtMs > GPS_MAX_GAP_FOR_DISTANCE_MS) {
    // Do not draw a straight-line distance jump across a GPS dropout > 30s
    const rawSpeedKmh =
      typeof candidate.speed === "number" && Number.isFinite(candidate.speed) && candidate.speed >= 0
        ? candidate.speed * 3.6
        : 0;
    return {
      accepted: true,
      deltaMeters: 0,
      instantSpeedKmh: Number(rawSpeedKmh.toFixed(1)),
      isMoving: rawSpeedKmh > 1.8,
      gapSkipped: true
    };
  }

  const dtSec = Math.max(0.5, rawDtMs / 1000);
  const distM = haversineDistanceMeters(
    prevPoint.lat,
    prevPoint.lng,
    candidate.lat,
    candidate.lng
  );
  const derivedSpeedMs = distM / dtSec;
  const derivedKmh = derivedSpeedMs * 3.6;

  // Reject impossible GPS teleportation
  const maxReasonableKmh = activityType === "cycling" ? 95 : 42;
  if (derivedKmh > maxReasonableKmh && distM > 25) {
    return { accepted: false, deltaMeters: 0, instantSpeedKmh: 0, isMoving: false };
  }

  const chipSpeedMs =
    typeof candidate.speed === "number" &&
    candidate.speed >= 0 &&
    candidate.speed * 3.6 <= maxReasonableKmh
      ? candidate.speed
      : derivedSpeedMs;

  // Stationary jitter filter: ignore steps < 3m unless moving faster than 1 m/s,
  // and ignore small GPS wobble (< 5m) when both chip speed & derived speed indicate standing still
  if (
    (distM < 3 && chipSpeedMs <= 1.0 && derivedSpeedMs <= 1.0) ||
    (distM < 5 && chipSpeedMs < 0.45 && derivedSpeedMs < 0.45)
  ) {
    return { accepted: false, deltaMeters: 0, instantSpeedKmh: 0, isMoving: false };
  }

  const chipSpeedKmh = chipSpeedMs * 3.6;
  const movingThresholdKmh =
    activityType === "walking" || activityType === "hiking" ? 1.1 : 1.6;
  return {
    accepted: true,
    deltaMeters: distM,
    instantSpeedKmh: Number(chipSpeedKmh.toFixed(1)),
    isMoving: chipSpeedKmh >= movingThresholdKmh || distM >= 4
  };
}

export function generateUniqueCardioRunId(prefix: string = "cardio"): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, "") || "cardio";
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : `${Math.random().toString(36).slice(2, 8)}${Math.random().toString(36).slice(2, 8)}`;
  return `${safePrefix}_${Date.now()}_${rand}`;
}

export function buildCompletionDraftFromActivityDraft(
  draft: CardioActivityDraft
): CardioCompletionDraft {
  const userTimeZone = resolveDeviceTimeZone();
  const points = Array.isArray(draft.points) ? draft.points : [];
  const hrSamples = Array.isArray(draft.heartRateSamples) ? draft.heartRateSamples : [];
  const hasHeartRate = hrSamples.length > 0;
  const heartRateAvg = hasHeartRate
    ? Math.round(hrSamples.reduce((a, b) => a + b, 0) / hrSamples.length)
    : undefined;
  const heartRateMax = hasHeartRate ? Math.max(...hrSamples) : undefined;

  const isOutdoor = getActivityConfig(draft.activityType).usesGps;
  const computed =
    isOutdoor && points.length >= 2 ? computeRouteDistanceAndElevation(points) : null;
  const distanceKm = Number(
    (
      (typeof draft.manualDistanceKm === "number" ? draft.manualDistanceKm : undefined) ??
      (draft.distanceKm > 0 ? draft.distanceKm : computed?.distanceKm || 0)
    ).toFixed(2)
  );
  const elevationGainM =
    draft.elevationGainM > 0 ? draft.elevationGainM : computed?.elevationGainM || 0;
  const maxSpeedKmh =
    draft.maxSpeedKmh > 0 ? draft.maxSpeedKmh : computed?.maxSpeedKmh || 0;

  const startMs = draft.startedAt || (points[0]?.timestamp ?? Date.now());
  const lastPointMs =
    points.length > 0 ? points[points.length - 1].timestamp : draft.lastTickMs || startMs;
  const endMs = Math.max(startMs + 1000, draft.lastTickMs || lastPointMs);
  const movingTimeSec = Math.max(
    1,
    Math.round((draft.accumulatedMovingMs || 0) / 1000) ||
      Math.round((endMs - startMs) / 1000)
  );
  const elapsedTimeSec = Math.max(
    movingTimeSec,
    Math.round((endMs - startMs) / 1000)
  );

  const startTimeIso = new Date(startMs).toISOString();
  const endTimeIso = new Date(endMs).toISOString();

  return {
    id: draft.id,
    activityType: draft.activityType,
    startTimeIso,
    endTimeIso,
    userTimeZone,
    localStartTimeLabel: formatCardioLocalTimeWithZone(startTimeIso, userTimeZone),
    localEndTimeLabel: formatCardioLocalTimeWithZone(endTimeIso, userTimeZone),
    movingTimeSec,
    elapsedTimeSec,
    distanceKm,
    elevationGainM,
    maxSpeedKmh,
    points,
    heartRateAvg,
    heartRateMax,
    hasHeartRate,
    isManualOrIndoor: !isOutdoor,
    ...(draft.workoutContext ? { workoutContext: draft.workoutContext } : {})
  };
}

export function computeRouteDistanceAndElevation(points: GpsRoutePoint[]): {
  distanceKm: number;
  elevationGainM: number;
  maxSpeedKmh: number;
} {
  if (!points || points.length === 0) {
    return { distanceKm: 0, elevationGainM: 0, maxSpeedKmh: 0 };
  }

  let totalMeters = 0;
  let maxSpeedKmh = 0;
  const elevState = createElevationSmootherState();
  pushSmoothedElevationSample(elevState, points[0].alt);

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    if (curr.paused) continue;

    const rawDtMs = curr.timestamp - prev.timestamp;
    if (rawDtMs > GPS_MAX_GAP_FOR_DISTANCE_MS) {
      pushSmoothedElevationSample(elevState, curr.alt);
      continue;
    }

    const d = haversineDistanceMeters(prev.lat, prev.lng, curr.lat, curr.lng);
    const dt = Math.max(0.5, rawDtMs / 1000);
    const kmh = (d / dt) * 3.6;

    if (kmh <= 95) {
      totalMeters += d;
      if (kmh > maxSpeedKmh && d >= 3) {
        maxSpeedKmh = kmh;
      }
    }

    pushSmoothedElevationSample(elevState, curr.alt);
  }

  return {
    distanceKm: Number((totalMeters / 1000).toFixed(3)),
    elevationGainM: Math.round(elevState.totalGainM),
    maxSpeedKmh: Number(maxSpeedKmh.toFixed(1))
  };
}

export function computeCaloriesBurned(
  activityType: CardioActivityType,
  movingTimeSec: number,
  weightKg: number = 72
): number {
  const cfg = getActivityConfig(activityType);
  const safeWeight = weightKg > 30 && weightKg < 250 ? weightKg : 72;
  const hours = Math.max(0, movingTimeSec) / 3600;
  return Math.max(0, Math.round(cfg.met * safeWeight * hours));
}

export const MIN_PACE_DISTANCE_METERS = 20;
export const ROLLING_PACE_WINDOW_MS = 15000;
export const ROLLING_PACE_MIN_METERS = 30;
export const MAX_DISPLAY_PACE_SEC_PER_KM = 1800; // 30:00 /km
export const AUTO_PAUSE_SPEED_THRESHOLD_MS = 0.5;
export const AUTO_PAUSE_HOLD_MS = 5000;
export const AUTO_PAUSE_MAX_ACCURACY_M = 20;

export function isSpeedMovingForAutoPause(
  chipSpeedMs: number | null | undefined,
  derivedSpeedMs: number,
  accuracyM?: number | null
): boolean {
  const effectiveSpeedMs =
    typeof chipSpeedMs === "number" && Number.isFinite(chipSpeedMs) && chipSpeedMs >= 0
      ? chipSpeedMs
      : derivedSpeedMs;
  if (typeof accuracyM === "number" && accuracyM <= AUTO_PAUSE_MAX_ACCURACY_M) {
    return effectiveSpeedMs >= AUTO_PAUSE_SPEED_THRESHOLD_MS;
  }
  // When accuracy > 20m, don't falsely keep motion stale if derived motion clearly indicates movement
  return effectiveSpeedMs >= AUTO_PAUSE_SPEED_THRESHOLD_MS || derivedSpeedMs >= 0.8;
}

/**
 * Computes rolling current pace (sec/km) using a ~15s / 30m window from recent non-paused points.
 * Returns 0 (displayed as "--:--") when total distance < 20m or pace is slower than 30:00/km.
 */
export function computeRollingCurrentPaceSecPerKm(
  points: GpsRoutePoint[],
  options?: {
    windowMs?: number;
    minRollingMeters?: number;
    minTotalMeters?: number;
    maxPaceSecPerKm?: number;
  }
): number {
  if (!points || points.length < 2) return 0;

  const windowMs = options?.windowMs ?? ROLLING_PACE_WINDOW_MS;
  const minRollingMeters = options?.minRollingMeters ?? ROLLING_PACE_MIN_METERS;
  const minTotalMeters = options?.minTotalMeters ?? MIN_PACE_DISTANCE_METERS;
  const maxPaceSecPerKm = options?.maxPaceSecPerKm ?? MAX_DISPLAY_PACE_SEC_PER_KM;

  let totalMeters = 0;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    if (curr.paused) continue;
    const d = haversineDistanceMeters(prev.lat, prev.lng, curr.lat, curr.lng);
    const dtSec = Math.max(0.5, (curr.timestamp - prev.timestamp) / 1000);
    if ((d / dtSec) * 3.6 <= 95) {
      totalMeters += d;
    }
  }

  if (totalMeters < minTotalMeters) {
    return 0;
  }

  let rollingDistM = 0;
  let rollingDurationMs = 0;

  for (let i = points.length - 1; i >= 1; i--) {
    const prev = points[i - 1];
    const curr = points[i];
    if (curr.paused) {
      if (rollingDurationMs > 0) break;
      continue;
    }
    const dtMs = curr.timestamp - prev.timestamp;
    if (dtMs <= 0 || dtMs > 15000) {
      if (rollingDurationMs > 0) break;
      continue;
    }
    const d = haversineDistanceMeters(prev.lat, prev.lng, curr.lat, curr.lng);
    if ((d / (dtMs / 1000)) * 3.6 > 95) continue;

    rollingDistM += d;
    rollingDurationMs += dtMs;

    if (rollingDurationMs >= windowMs && rollingDistM >= minRollingMeters) {
      break;
    }
    // Cap lookback at 30s once at least 20m is accumulated so stale past segments don't linger
    if (rollingDurationMs >= windowMs * 2 && rollingDistM >= minTotalMeters) {
      break;
    }
  }

  if (rollingDistM < minTotalMeters || rollingDurationMs <= 0) {
    return 0;
  }

  const paceSecPerKm = Math.round((rollingDurationMs / 1000) / (rollingDistM / 1000));
  if (!Number.isFinite(paceSecPerKm) || paceSecPerKm <= 0 || paceSecPerKm > maxPaceSecPerKm) {
    return 0;
  }
  return paceSecPerKm;
}

export function computePaceAndSpeed(distanceKm: number, movingTimeSec: number): {
  avgPaceSecPerKm: number;
  avgSpeedKmh: number;
} {
  if (distanceKm * 1000 < MIN_PACE_DISTANCE_METERS || movingTimeSec <= 0) {
    return { avgPaceSecPerKm: 0, avgSpeedKmh: 0 };
  }
  const avgPaceSecPerKm = Math.round(movingTimeSec / distanceKm);
  const avgSpeedKmh = Number((distanceKm / (movingTimeSec / 3600)).toFixed(1));
  return {
    avgPaceSecPerKm: avgPaceSecPerKm > MAX_DISPLAY_PACE_SEC_PER_KM ? 0 : avgPaceSecPerKm,
    avgSpeedKmh
  };
}

export function formatPace(secPerKm: number): string {
  if (
    !secPerKm ||
    !Number.isFinite(secPerKm) ||
    secPerKm <= 0 ||
    secPerKm > MAX_DISPLAY_PACE_SEC_PER_KM
  ) {
    return "--:--";
  }
  const mins = Math.floor(secPerKm / 60);
  const secs = Math.round(secPerKm % 60);
  if (secs === 60) {
    return `${mins + 1}:00`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function computeKmSplits(points: GpsRoutePoint[], fallbackAvgPaceSec?: number): CardioSplit[] {
  if (!points || points.length < 2) {
    return [];
  }

  const splits: CardioSplit[] = [];
  let cumulativeKm = 0;
  let nextTargetKm = 1;
  let splitStartTime = points[0].timestamp;
  let splitStartAlt = typeof points[0].alt === "number" ? points[0].alt : null;
  let splitHrValues: number[] = [];

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    if (curr.paused) {
      splitStartTime += curr.timestamp - prev.timestamp;
      continue;
    }

    if (typeof curr.hr === "number" && curr.hr > 35 && curr.hr < 240) {
      splitHrValues.push(curr.hr);
    }

    const dKm = haversineDistanceMeters(prev.lat, prev.lng, curr.lat, curr.lng) / 1000;
    cumulativeKm += dKm;

    if (cumulativeKm >= nextTargetKm) {
      const durationSec = Math.max(10, Math.round((curr.timestamp - splitStartTime) / 1000));
      const currAlt = typeof curr.alt === "number" ? curr.alt : splitStartAlt;
      const elevDiff =
        currAlt !== null && splitStartAlt !== null ? Math.round(currAlt - splitStartAlt) : 0;

      const avgHr =
        splitHrValues.length > 0
          ? Math.round(splitHrValues.reduce((a, b) => a + b, 0) / splitHrValues.length)
          : undefined;

      splits.push({
        kmIndex: nextTargetKm,
        distanceKm: 1,
        durationSec,
        paceSecPerKm: durationSec,
        speedKmh: Number((3600 / durationSec).toFixed(1)),
        elevationDiffM: elevDiff,
        avgHr
      });

      nextTargetKm += 1;
      splitStartTime = curr.timestamp;
      splitStartAlt = currAlt;
      splitHrValues = [];
    }
  }

  // Final partial split if >= 0.15 km
  const remainderKm = cumulativeKm - (nextTargetKm - 1);
  if (remainderKm >= 0.15 && points.length >= 2) {
    const last = points[points.length - 1];
    const rawDuration = Math.max(5, Math.round((last.timestamp - splitStartTime) / 1000));
    const pace = Math.round(rawDuration / remainderKm);
    const currAlt = typeof last.alt === "number" ? last.alt : splitStartAlt;
    const elevDiff =
      currAlt !== null && splitStartAlt !== null ? Math.round(currAlt - splitStartAlt) : 0;

    splits.push({
      kmIndex: nextTargetKm,
      distanceKm: Number(remainderKm.toFixed(2)),
      durationSec: rawDuration,
      paceSecPerKm: fallbackAvgPaceSec && pace > 1800 ? fallbackAvgPaceSec : pace,
      speedKmh: Number(((remainderKm / rawDuration) * 3600).toFixed(1)),
      elevationDiffM: elevDiff,
      avgHr:
        splitHrValues.length > 0
          ? Math.round(splitHrValues.reduce((a, b) => a + b, 0) / splitHrValues.length)
          : undefined
    });
  }

  return splits;
}

export function buildDefaultPaceProfile(
  userId: string,
  thresholdPaceSecPerKm: number = 315, // ~5:15/km threshold
  benchmarkType: "5k" | "10k" | "manual" = "5k",
  benchmarkTimeSec: number = 1500
): CardioPaceProfile {
  // Based on Jack Daniels / Strava threshold multipliers around threshold pace (Z4)
  const z1Min = Math.round(thresholdPaceSecPerKm * 1.29);
  const z2Min = Math.round(thresholdPaceSecPerKm * 1.14);
  const z3Min = Math.round(thresholdPaceSecPerKm * 1.04);
  const z4Min = Math.round(thresholdPaceSecPerKm * 0.96);
  const z5Min = Math.round(thresholdPaceSecPerKm * 0.87);

  const zones: PaceZoneDefinition[] = [
    {
      id: "Z1",
      name: "Recovery",
      minPaceSecPerKm: z1Min,
      maxPaceSecPerKm: 9999,
      color: "#64748B",
      description: "Easy conversational warm-up & active recovery"
    },
    {
      id: "Z2",
      name: "Endurance",
      minPaceSecPerKm: z2Min,
      maxPaceSecPerKm: z1Min - 1,
      color: "#10B981",
      description: "Aerobic fat oxidation & mitochondrial base building"
    },
    {
      id: "Z3",
      name: "Tempo",
      minPaceSecPerKm: z3Min,
      maxPaceSecPerKm: z2Min - 1,
      color: "#3B82F6",
      description: "Sustained aerobic rhythm effort"
    },
    {
      id: "Z4",
      name: "Threshold",
      minPaceSecPerKm: z4Min,
      maxPaceSecPerKm: z3Min - 1,
      color: "#D4AF37",
      description: "Lactate clearance race cruise pace"
    },
    {
      id: "Z5",
      name: "Interval",
      minPaceSecPerKm: z5Min,
      maxPaceSecPerKm: z4Min - 1,
      color: "#F97316",
      description: "VO2 max high-output aerobic intervals"
    },
    {
      id: "Z6",
      name: "Sprint",
      minPaceSecPerKm: 0,
      maxPaceSecPerKm: z5Min - 1,
      color: "#E10600",
      description: "Anaerobic top-end speed & finishing kicks"
    }
  ];

  return {
    userId,
    benchmarkType,
    benchmarkTimeSec,
    thresholdPaceSecPerKm,
    zones,
    updatedAt: new Date().toISOString()
  };
}

export function calibrateThresholdFromBenchmark(
  benchmarkType: "5k" | "10k",
  totalSeconds: number
): number {
  if (benchmarkType === "5k") {
    const racePace = totalSeconds / 5;
    return Math.round(racePace * 1.055);
  }
  const racePace = totalSeconds / 10;
  return Math.round(racePace * 1.015);
}

export function classifyPaceIntoZone(
  paceSecPerKm: number,
  zones: PaceZoneDefinition[]
): PaceZoneDefinition {
  const sorted = [...zones];
  for (const z of sorted) {
    if (paceSecPerKm >= z.minPaceSecPerKm && paceSecPerKm <= z.maxPaceSecPerKm) {
      return z;
    }
  }
  return sorted[1] || sorted[0];
}

export function computePaceZoneBreakdown(
  splits: CardioSplit[],
  movingTimeSec: number,
  avgPaceSecPerKm: number,
  profile: CardioPaceProfile
): PaceZoneBreakdown[] {
  const totals: Record<string, number> = {};
  for (const z of profile.zones) {
    totals[z.id] = 0;
  }

  if (splits.length > 0) {
    for (const s of splits) {
      const z = classifyPaceIntoZone(s.paceSecPerKm || avgPaceSecPerKm, profile.zones);
      totals[z.id] += Math.max(0, s.durationSec);
    }
  } else if (avgPaceSecPerKm > 0 && movingTimeSec > 0) {
    const z = classifyPaceIntoZone(avgPaceSecPerKm, profile.zones);
    totals[z.id] += movingTimeSec;
  }

  const totalAssigned = Math.max(
    1,
    Object.values(totals).reduce((sum, sec) => sum + sec, 0)
  );

  return profile.zones.map((z) => {
    const seconds = Math.round(totals[z.id] || 0);
    return {
      zoneId: z.id,
      name: z.name,
      seconds,
      percent: Math.round((seconds / totalAssigned) * 100),
      color: z.color
    };
  });
}

export function computeHeartRateZoneBreakdown(
  hrSamples: number[],
  movingTimeSec: number,
  maxHrBpm: number = 190
): HeartRateZoneBreakdown[] | undefined {
  const validSamples = hrSamples.filter((bpm) => Number.isFinite(bpm) && bpm >= 40 && bpm <= 230);
  if (validSamples.length === 0 || movingTimeSec <= 0) {
    return undefined;
  }

  const safeMax = maxHrBpm >= 140 && maxHrBpm <= 220 ? maxHrBpm : 190;
  const defs: Array<{
    zoneId: "HR1" | "HR2" | "HR3" | "HR4" | "HR5";
    name: string;
    minPct: number;
    maxPct: number;
    color: string;
  }> = [
    { zoneId: "HR1", name: "Warm-Up", minPct: 0.5, maxPct: 0.6, color: "#64748B" },
    { zoneId: "HR2", name: "Fat Burn / Base", minPct: 0.6, maxPct: 0.7, color: "#10B981" },
    { zoneId: "HR3", name: "Aerobic", minPct: 0.7, maxPct: 0.8, color: "#3B82F6" },
    { zoneId: "HR4", name: "Threshold", minPct: 0.8, maxPct: 0.9, color: "#F59E0B" },
    { zoneId: "HR5", name: "Peak Anaerobic", minPct: 0.9, maxPct: 1.05, color: "#E10600" }
  ];

  const counts = [0, 0, 0, 0, 0];
  for (const bpm of validSamples) {
    const ratio = bpm / safeMax;
    const idx = defs.findIndex((d) => ratio < d.maxPct);
    counts[idx === -1 ? 4 : idx] += 1;
  }

  const total = validSamples.length;
  return defs.map((d, i) => {
    const pct = Math.round((counts[i] / total) * 100);
    return {
      zoneId: d.zoneId,
      name: d.name,
      minBpm: Math.round(safeMax * d.minPct),
      maxBpm: Math.round(safeMax * d.maxPct),
      seconds: Math.round((counts[i] / total) * movingTimeSec),
      percent: pct,
      color: d.color
    };
  });
}

/**
 * Redacts the start and end segments of a GPS route (default 150m from each end)
 * so public feed shares do not reveal a runner's home or exact starting/ending address.
 */
export function redactRouteEndpoints(
  points: GpsRoutePoint[],
  trimMeters: number = 150
): GpsRoutePoint[] {
  if (!points || points.length < 3) return trimMeters > 0 ? [] : (points || []);
  if (trimMeters <= 0) return points;

  const cumDist: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const step = haversineDistanceMeters(
      points[i - 1].lat,
      points[i - 1].lng,
      points[i].lat,
      points[i].lng
    );
    cumDist.push(cumDist[i - 1] + step);
  }
  const totalDist = cumDist[cumDist.length - 1];
  if (totalDist < trimMeters * 2 + 50) {
    return [];
  }

  const trimmed = points.filter((_, idx) => {
    const fromStart = cumDist[idx];
    const fromEnd = totalDist - cumDist[idx];
    return fromStart >= trimMeters && fromEnd >= trimMeters;
  });

  return trimmed.length >= 2 ? trimmed : [];
}

export function buildRoutePreview(
  points: GpsRoutePoint[],
  maxPoints: number = 40
): Array<{ lat: number; lng: number }> {
  if (!points || points.length === 0) return [];
  if (points.length <= maxPoints) {
    return points.map((p) => ({ lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) }));
  }
  const step = (points.length - 1) / (maxPoints - 1);
  const preview: Array<{ lat: number; lng: number }> = [];
  for (let i = 0; i < maxPoints; i++) {
    const idx = Math.min(points.length - 1, Math.round(i * step));
    preview.push({
      lat: Number(points[idx].lat.toFixed(6)),
      lng: Number(points[idx].lng.toFixed(6))
    });
  }
  return preview;
}

export function generateActivityIntelligence(
  activity: CardioActivityRecord,
  history: CardioActivityRecord[]
): CardioIntelligenceReport {
  const peerHistory = history.filter(
    (h) => h.id !== activity.id && h.activityType === activity.activityType && h.distanceKm > 0.2
  );

  // Split consistency (coefficient of variation across full 1km splits)
  const fullSplits = activity.splits.filter((s) => s.distanceKm >= 0.95);
  let paceVariancePercent = 0;
  let paceConsistencyLabel = "Single-Block Effort";
  let splitTrendLabel: CardioIntelligenceReport["splitTrendLabel"] = "Insufficient Splits";

  if (fullSplits.length >= 2) {
    const paces = fullSplits.map((s) => s.paceSecPerKm);
    const mean = paces.reduce((a, b) => a + b, 0) / paces.length;
    const variance =
      paces.reduce((sum, p) => sum + Math.pow(p - mean, 2), 0) / paces.length;
    const std = Math.sqrt(variance);
    paceVariancePercent = mean > 0 ? Math.round((std / mean) * 100) : 0;

    if (paceVariancePercent <= 4) {
      paceConsistencyLabel = "Metronomic Lock (<=4% variance)";
    } else if (paceVariancePercent <= 9) {
      paceConsistencyLabel = "Steady Rhythm (<=9% variance)";
    } else {
      paceConsistencyLabel = "Variable / Interval Profile";
    }

    const half = Math.floor(fullSplits.length / 2);
    const firstHalfAvg =
      fullSplits.slice(0, half).reduce((s, x) => s + x.paceSecPerKm, 0) / Math.max(1, half);
    const secondHalfAvg =
      fullSplits.slice(half).reduce((s, x) => s + x.paceSecPerKm, 0) /
      Math.max(1, fullSplits.length - half);
    const diff = secondHalfAvg - firstHalfAvg;

    if (diff <= -4) {
      splitTrendLabel = "Negative Split";
    } else if (diff >= 5) {
      splitTrendLabel = "Positive Split";
    } else {
      splitTrendLabel = "Even Pacing";
    }
  }

  let comparisonSummary = `Baseline ${getActivityConfig(activity.activityType).label.toLowerCase()} benchmark established.`;
  let distanceDeltaPct: number | undefined;
  let paceDeltaSecPerKm: number | undefined;

  if (peerHistory.length > 0) {
    const recentPeers = peerHistory.slice(0, 5);
    const avgDist = recentPeers.reduce((s, x) => s + x.distanceKm, 0) / recentPeers.length;
    const validPacePeers = recentPeers.filter((p) => p.avgPaceSecPerKm > 0);
    const avgPeerPace =
      validPacePeers.length > 0
        ? validPacePeers.reduce((s, x) => s + x.avgPaceSecPerKm, 0) / validPacePeers.length
        : 0;

    if (avgDist > 0) {
      distanceDeltaPct = Math.round(((activity.distanceKm - avgDist) / avgDist) * 100);
    }
    if (avgPeerPace > 0 && activity.avgPaceSecPerKm > 0) {
      paceDeltaSecPerKm = Math.round(activity.avgPaceSecPerKm - avgPeerPace);
    }

    const parts: string[] = [];
    if (typeof distanceDeltaPct === "number") {
      parts.push(
        distanceDeltaPct >= 0
          ? `${distanceDeltaPct}% farther than your recent ${getActivityConfig(activity.activityType).shortLabel.toLowerCase()} average`
          : `${Math.abs(distanceDeltaPct)}% shorter than your recent ${getActivityConfig(activity.activityType).shortLabel.toLowerCase()} average`
      );
    }
    if (typeof paceDeltaSecPerKm === "number" && paceDeltaSecPerKm !== 0) {
      parts.push(
        paceDeltaSecPerKm < 0
          ? `${Math.abs(paceDeltaSecPerKm)}s/km faster pace`
          : `${paceDeltaSecPerKm}s/km more conservative pace`
      );
    }
    if (parts.length > 0) {
      comparisonSummary = `Performance compared to your last ${recentPeers.length} sessions: ${parts.join(", ")}.`;
    }
  }

  const zones = activity.paceZones?.zones || [];
  const topZone = [...zones].sort((a, b) => b.percent - a.percent)[0];
  const dominantPaceZone = topZone && topZone.percent > 0 ? `${topZone.zoneId} ${topZone.name} (${topZone.percent}%)` : undefined;

  const movingRatio =
    activity.elapsedTimeSec > 0
      ? Math.round((activity.movingTimeSec / activity.elapsedTimeSec) * 100)
      : 100;

  const recommendations: string[] = [];
  if (splitTrendLabel === "Negative Split") {
    recommendations.push("Strong finishing control — you closed faster than your opening half.");
  } else if (splitTrendLabel === "Positive Split") {
    recommendations.push("Opening kilometers ran hot; aim to start 5-10 sec/km easier next session for sustained finish power.");
  } else if (splitTrendLabel === "Even Pacing") {
    recommendations.push("Consistent effort distribution across every split builds repeatable endurance.");
  }

  if (movingRatio < 85 && activity.elapsedTimeSec > 300) {
    recommendations.push(`Moving efficiency was ${movingRatio}% of elapsed time; keep rests brief when targeting continuous aerobic adaptations.`);
  }
  if (activity.elevationGainM >= 80) {
    recommendations.push(`Logged +${activity.elevationGainM}m climbing — prioritize calf mobility and hydration during recovery.`);
  }
  if (recommendations.length === 0) {
    recommendations.push("Log 2-3 consistent weekly sessions in Zone 2 (Endurance) to raise aerobic threshold speed.");
  }

  const cfg = getActivityConfig(activity.activityType);
  const headline = `${cfg.label} · ${activity.distanceKm.toFixed(2)} km at ${formatPace(activity.avgPaceSecPerKm)} /km`;

  return {
    headline,
    paceConsistencyLabel,
    paceVariancePercent,
    splitTrendLabel,
    comparisonSummary,
    distanceDeltaPct,
    paceDeltaSecPerKm,
    dominantPaceZone,
    recommendations
  };
}

export function computePersonalRecords(activities: CardioActivityRecord[]): PersonalRecordItem[] {
  const valid = activities.filter((a) => a.distanceKm > 0 || a.movingTimeSec > 0);

  const pickBest = (
    list: CardioActivityRecord[],
    score: (a: CardioActivityRecord) => number,
    mode: "max" | "min"
  ): CardioActivityRecord | undefined => {
    let best: CardioActivityRecord | undefined;
    let bestScore = mode === "max" ? -Infinity : Infinity;
    for (const item of list) {
      const val = score(item);
      if (!Number.isFinite(val) || val <= 0) continue;
      if ((mode === "max" && val > bestScore) || (mode === "min" && val < bestScore)) {
        best = item;
        bestScore = val;
      }
    }
    return best;
  };

  const runs = valid.filter((a) => a.activityType === "running" || a.activityType === "trail_running" || a.activityType === "indoor_running");
  const walks = valid.filter((a) => a.activityType === "walking" || a.activityType === "hiking");
  const rides = valid.filter((a) => a.activityType === "cycling" || a.activityType === "indoor_cycling");

  const longestRun = pickBest(runs, (a) => a.distanceKm, "max");
  const longestWalk = pickBest(walks, (a) => a.distanceKm, "max");
  const longestRide = pickBest(rides, (a) => a.distanceKm, "max");
  const longestDuration = pickBest(valid, (a) => a.movingTimeSec, "max");
  const highestElevation = pickBest(valid, (a) => a.elevationGainM, "max");

  // Fastest 1K: best single 1km split among running sessions (or >= 1km run average time)
  let fastest1kVal = Infinity;
  let fastest1kAct: CardioActivityRecord | undefined;
  for (const r of runs) {
    const fullKmSplits = (r.splits || []).filter((s) => s.distanceKm >= 0.99 && s.durationSec >= 130);
    if (fullKmSplits.length > 0) {
      const minSplit = Math.min(...fullKmSplits.map((s) => s.durationSec));
      if (minSplit < fastest1kVal) {
        fastest1kVal = minSplit;
        fastest1kAct = r;
      }
    } else if (r.distanceKm >= 1 && r.avgPaceSecPerKm >= 130) {
      if (r.avgPaceSecPerKm < fastest1kVal) {
        fastest1kVal = r.avgPaceSecPerKm;
        fastest1kAct = r;
      }
    }
  }

  // Fastest 5K: lowest time across any contiguous 5 splits or overall time for >= 5.0km run
  let fastest5kVal = Infinity;
  let fastest5kAct: CardioActivityRecord | undefined;
  for (const r of runs) {
    if (r.distanceKm < 5) continue;
    const fullKmSplits = (r.splits || []).filter((s) => s.distanceKm >= 0.99 && s.durationSec >= 130);
    if (fullKmSplits.length >= 5) {
      for (let i = 0; i <= fullKmSplits.length - 5; i++) {
        const sum5 = fullKmSplits.slice(i, i + 5).reduce((s, x) => s + x.durationSec, 0);
        if (sum5 < fastest5kVal) {
          fastest5kVal = sum5;
          fastest5kAct = r;
        }
      }
    } else {
      const est5k = Math.round((r.movingTimeSec / r.distanceKm) * 5);
      if (est5k >= 650 && est5k < fastest5kVal) {
        fastest5kVal = est5k;
        fastest5kAct = r;
      }
    }
  }

  // Fastest 10K
  let fastest10kVal = Infinity;
  let fastest10kAct: CardioActivityRecord | undefined;
  for (const r of runs) {
    if (r.distanceKm < 10) continue;
    const fullKmSplits = (r.splits || []).filter((s) => s.distanceKm >= 0.99 && s.durationSec >= 130);
    if (fullKmSplits.length >= 10) {
      for (let i = 0; i <= fullKmSplits.length - 10; i++) {
        const sum10 = fullKmSplits.slice(i, i + 10).reduce((s, x) => s + x.durationSec, 0);
        if (sum10 < fastest10kVal) {
          fastest10kVal = sum10;
          fastest10kAct = r;
        }
      }
    } else {
      const est10k = Math.round((r.movingTimeSec / r.distanceKm) * 10);
      if (est10k >= 1450 && est10k < fastest10kVal) {
        fastest10kVal = est10k;
        fastest10kAct = r;
      }
    }
  }

  return [
    {
      key: "longestRun",
      label: "Longest Run",
      valueDisplay: longestRun ? `${longestRun.distanceKm.toFixed(2)} km` : "--",
      numericValue: longestRun?.distanceKm || 0,
      activityId: longestRun?.id,
      activityTitle: longestRun?.title,
      date: longestRun?.date
    },
    {
      key: "longestWalk",
      label: "Longest Walk",
      valueDisplay: longestWalk ? `${longestWalk.distanceKm.toFixed(2)} km` : "--",
      numericValue: longestWalk?.distanceKm || 0,
      activityId: longestWalk?.id,
      activityTitle: longestWalk?.title,
      date: longestWalk?.date
    },
    {
      key: "longestRide",
      label: "Longest Ride",
      valueDisplay: longestRide ? `${longestRide.distanceKm.toFixed(2)} km` : "--",
      numericValue: longestRide?.distanceKm || 0,
      activityId: longestRide?.id,
      activityTitle: longestRide?.title,
      date: longestRide?.date
    },
    {
      key: "fastest1k",
      label: "Fastest 1K",
      valueDisplay: Number.isFinite(fastest1kVal) ? formatDurationClock(fastest1kVal) : "--",
      numericValue: Number.isFinite(fastest1kVal) ? fastest1kVal : 0,
      activityId: fastest1kAct?.id,
      activityTitle: fastest1kAct?.title,
      date: fastest1kAct?.date
    },
    {
      key: "fastest5k",
      label: "Fastest 5K",
      valueDisplay: Number.isFinite(fastest5kVal) ? formatDurationClock(fastest5kVal) : "--",
      numericValue: Number.isFinite(fastest5kVal) ? fastest5kVal : 0,
      activityId: fastest5kAct?.id,
      activityTitle: fastest5kAct?.title,
      date: fastest5kAct?.date
    },
    {
      key: "fastest10k",
      label: "Fastest 10K",
      valueDisplay: Number.isFinite(fastest10kVal) ? formatDurationClock(fastest10kVal) : "--",
      numericValue: Number.isFinite(fastest10kVal) ? fastest10kVal : 0,
      activityId: fastest10kAct?.id,
      activityTitle: fastest10kAct?.title,
      date: fastest10kAct?.date
    },
    {
      key: "longestDuration",
      label: "Longest Duration",
      valueDisplay: longestDuration ? formatDurationClock(longestDuration.movingTimeSec) : "--",
      numericValue: longestDuration?.movingTimeSec || 0,
      activityId: longestDuration?.id,
      activityTitle: longestDuration?.title,
      date: longestDuration?.date
    },
    {
      key: "highestElevation",
      label: "Highest Climb",
      valueDisplay: highestElevation ? `+${highestElevation.elevationGainM} m` : "--",
      numericValue: highestElevation?.elevationGainM || 0,
      activityId: highestElevation?.id,
      activityTitle: highestElevation?.title,
      date: highestElevation?.date
    }
  ];
}

export interface PeriodSummary {
  totalDistanceKm: number;
  sessionsCount: number;
  totalMovingSec: number;
  avgPaceSecPerKm: number;
  totalCalories: number;
  elevationGainM: number;
  distanceDeltaPct: number | null;
  sessionsDeltaPct: number | null;
  byCategory: Record<string, { distanceKm: number; sessions: number; movingSec: number }>;
}

export function summarizeCardioPeriod(
  activities: CardioActivityRecord[],
  period: "week" | "month" | "year",
  filterType: CardioActivityType | "all" = "all",
  nowMs: number = Date.now()
): PeriodSummary {
  const days = period === "week" ? 7 : period === "month" ? 30 : 365;
  const windowMs = days * 24 * 60 * 60 * 1000;
  const currentStart = nowMs - windowMs;
  const prevStart = nowMs - windowMs * 2;

  const filtered = filterType === "all" ? activities : activities.filter((a) => a.activityType === filterType);

  const currentList = filtered.filter((a) => {
    const t = new Date(a.date).getTime();
    return t >= currentStart && t <= nowMs;
  });
  const prevList = filtered.filter((a) => {
    const t = new Date(a.date).getTime();
    return t >= prevStart && t < currentStart;
  });

  const totalDistanceKm = Number(
    currentList.reduce((s, a) => s + (a.distanceKm || 0), 0).toFixed(2)
  );
  const totalMovingSec = currentList.reduce((s, a) => s + (a.movingTimeSec || 0), 0);
  const totalCalories = currentList.reduce((s, a) => s + (a.caloriesBurned || 0), 0);
  const elevationGainM = currentList.reduce((s, a) => s + (a.elevationGainM || 0), 0);
  const avgPaceSecPerKm =
    totalDistanceKm > 0.05 && totalMovingSec > 0 ? Math.round(totalMovingSec / totalDistanceKm) : 0;

  const prevDistanceKm = prevList.reduce((s, a) => s + (a.distanceKm || 0), 0);
  const prevSessions = prevList.length;

  const distanceDeltaPct =
    prevDistanceKm > 0.05
      ? Math.round(((totalDistanceKm - prevDistanceKm) / prevDistanceKm) * 100)
      : null;
  const sessionsDeltaPct =
    prevSessions > 0
      ? Math.round(((currentList.length - prevSessions) / prevSessions) * 100)
      : null;

  const byCategory: PeriodSummary["byCategory"] = {};
  for (const act of currentList) {
    if (!byCategory[act.activityType]) {
      byCategory[act.activityType] = { distanceKm: 0, sessions: 0, movingSec: 0 };
    }
    byCategory[act.activityType].distanceKm = Number(
      (byCategory[act.activityType].distanceKm + (act.distanceKm || 0)).toFixed(2)
    );
    byCategory[act.activityType].sessions += 1;
    byCategory[act.activityType].movingSec += act.movingTimeSec || 0;
  }

  return {
    totalDistanceKm,
    sessionsCount: currentList.length,
    totalMovingSec,
    avgPaceSecPerKm,
    totalCalories,
    elevationGainM,
    distanceDeltaPct,
    sessionsDeltaPct,
    byCategory
  };
}
