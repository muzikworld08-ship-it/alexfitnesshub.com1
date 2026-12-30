import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCompletionDraftFromActivityDraft,
  computeCaloriesBurned,
  computeRollingCurrentPaceSecPerKm,
  computeRouteDistanceAndElevation,
  createElevationSmootherState,
  evaluateGpsStep,
  formatPace,
  generateUniqueCardioRunId,
  GPS_LOCK_ACCURACY_M,
  haversineDistanceMeters,
  isSpeedMovingForAutoPause,
  pushSmoothedElevationSample,
  redactRouteEndpoints,
  smoothGpsPointKalman
} from "../utils/cardioAnalytics.ts";
import type { CardioActivityDraft, GpsRoutePoint } from "../types/cardio.ts";

test("haversineDistanceMeters measures 100m track displacement within 1%", () => {
  const earthRadius = 6371008.8;
  const deltaLatDeg = (100 / earthRadius) * (180 / Math.PI);
  const measured = haversineDistanceMeters(6.5244, 3.3792, 6.5244 + deltaLatDeg, 3.3792);
  assert.ok(measured >= 99 && measured <= 101, `Expected 99..101m, got ${measured}`);
});

test("evaluateGpsStep counts distance only from <= 25m readings and rejects stationary jitter", () => {
  assert.equal(GPS_LOCK_ACCURACY_M, 25);
  const origin: GpsRoutePoint = {
    lat: 6.5244,
    lng: 3.3792,
    accuracy: 8,
    speed: 0,
    timestamp: 100000
  };

  // > 25m (even 26m) must be rejected
  const fix26m = evaluateGpsStep(
    origin,
    {
      lat: 6.5246,
      lng: 3.3792,
      accuracy: 26,
      speed: 2.5,
      timestamp: 102000
    },
    "running"
  );
  assert.equal(fix26m.accepted, false);

  const poorFix = evaluateGpsStep(
    origin,
    {
      lat: 6.5246,
      lng: 3.3792,
      accuracy: 38,
      speed: 2.5,
      timestamp: 102000
    },
    "running"
  );
  assert.equal(poorFix.accepted, false);

  // Exact 25m fix while moving IS accepted
  const runLatDelta = (12 / 6371008.8) * (180 / Math.PI);
  const fix25m = evaluateGpsStep(
    origin,
    {
      lat: origin.lat + runLatDelta,
      lng: origin.lng,
      accuracy: 25,
      speed: 3.0,
      timestamp: 104000
    },
    "running"
  );
  assert.equal(fix25m.accepted, true);

  // Standing-still GPS drift (4m over 12s, ~0.33 m/s) must be ignored
  const driftLatDelta = (4 / 6371008.8) * (180 / Math.PI);
  const standingDrift = evaluateGpsStep(
    origin,
    {
      lat: origin.lat + driftLatDelta,
      lng: origin.lng,
      accuracy: 12,
      speed: 0.2,
      timestamp: 112000
    },
    "running"
  );
  assert.equal(standingDrift.accepted, false);

  const jitterLatDelta = (1.5 / 6371008.8) * (180 / Math.PI);
  const stationaryJitter = evaluateGpsStep(
    origin,
    {
      lat: origin.lat + jitterLatDelta,
      lng: origin.lng,
      accuracy: 10,
      speed: 0.3,
      timestamp: 103000
    },
    "running"
  );
  assert.equal(stationaryJitter.accepted, false);
  assert.equal(stationaryJitter.deltaMeters, 0);

  const step8LatDelta = (8 / 6371008.8) * (180 / Math.PI);
  const validStep = evaluateGpsStep(
    origin,
    {
      lat: origin.lat + step8LatDelta,
      lng: origin.lng,
      accuracy: 8,
      speed: 3.2,
      timestamp: 102500
    },
    "running"
  );
  assert.equal(validStep.accepted, true);
  assert.ok(validStep.deltaMeters >= 7.5 && validStep.deltaMeters <= 8.5);
});

test("generateUniqueCardioRunId & buildCompletionDraftFromActivityDraft preserve run recovery state", () => {
  const idA = generateUniqueCardioRunId("run");
  const idB = generateUniqueCardioRunId("run");
  assert.notEqual(idA, idB);
  assert.match(idA, /^[a-zA-Z0-9_-]+$/);

  const draft: CardioActivityDraft = {
    id: idA,
    activityType: "running",
    startedAt: 1700000000000,
    accumulatedMovingMs: 125000,
    lastTickMs: 1700000130000,
    isPaused: false,
    autoPaused: false,
    autoPauseEnabled: true,
    points: [
      { lat: 6.5244, lng: 3.3792, accuracy: 8, timestamp: 1700000005000 },
      { lat: 6.5289, lng: 3.3792, accuracy: 9, timestamp: 1700000130000 }
    ],
    distanceKm: 0.5,
    elevationGainM: 4,
    maxSpeedKmh: 12.2,
    heartRateSamples: [148, 156]
  };
  const completion = buildCompletionDraftFromActivityDraft(draft);
  assert.equal(completion.id, idA);
  assert.equal(completion.distanceKm, 0.5);
  assert.equal(completion.movingTimeSec, 125);
  assert.equal(completion.points.length, 2);
  assert.equal(completion.heartRateAvg, 152);
  assert.equal(completion.heartRateMax, 156);
});

test("evaluateGpsStep rejects impossible GPS teleportation jumps", () => {
  const origin: GpsRoutePoint = {
    lat: 6.5244,
    lng: 3.3792,
    accuracy: 6,
    timestamp: 100000
  };
  const jump = evaluateGpsStep(
    origin,
    {
      lat: 6.5289,
      lng: 3.3792,
      accuracy: 8,
      timestamp: 101000
    },
    "running"
  );
  assert.equal(jump.accepted, false);
});

test("smoothGpsPointKalman reduces noisy lateral zigzag distance drift", () => {
  const points: GpsRoutePoint[] = [];
  const baseLat = 6.5244;
  const baseLng = 3.3792;
  for (let i = 0; i < 12; i++) {
    const northM = i * 5;
    const latOffset = (northM / 6371008.8) * (180 / Math.PI);
    const lngNoise = (i % 2 === 0 ? 1 : -1) * 0.00007;
    points.push({
      lat: baseLat + latOffset,
      lng: baseLng + lngNoise,
      accuracy: 18,
      timestamp: 100000 + i * 2000
    });
  }

  const rawSummary = computeRouteDistanceAndElevation(points);

  let state = null;
  const smoothedPoints: GpsRoutePoint[] = [];
  for (const pt of points) {
    const res = smoothGpsPointKalman(state, pt, 2.5);
    state = res.state;
    smoothedPoints.push(res.point);
  }
  const smoothedSummary = computeRouteDistanceAndElevation(smoothedPoints);

  assert.ok(
    smoothedSummary.distanceKm < rawSummary.distanceKm,
    `Expected Kalman distance (${smoothedSummary.distanceKm}) < raw zigzag distance (${rawSummary.distanceKm})`
  );
});

test("5-point moving average elevation gain accumulates only climb > 3m", () => {
  const elevState = createElevationSmootherState();
  for (const alt of [100, 101.2, 99.8, 101.0, 100.3, 101.5]) {
    pushSmoothedElevationSample(elevState, alt);
  }
  assert.equal(elevState.totalGainM, 0);

  for (const alt of [104, 107, 110, 112, 112, 112]) {
    pushSmoothedElevationSample(elevState, alt);
  }
  assert.ok(elevState.totalGainM >= 8 && elevState.totalGainM <= 13, `Got ${elevState.totalGainM}`);
});

test("computeCaloriesBurned computes MET * weight * hours", () => {
  const kcal = computeCaloriesBurned("running", 3600, 70);
  assert.equal(kcal, Math.round(9.8 * 70 * 1));
});

test("computeRollingCurrentPaceSecPerKm hides < 20m & > 30:00/km and measures 15s/30m rolling pace", () => {
  const earthRadius = 6371008.8;
  const degPerMeter = 180 / (Math.PI * earthRadius);

  // Under 20m total -> returns 0 ("--:--")
  const shortRun: GpsRoutePoint[] = [
    { lat: 6.5244, lng: 3.3792, accuracy: 8, timestamp: 100000 },
    { lat: 6.5244 + 12 * degPerMeter, lng: 3.3792, accuracy: 8, timestamp: 104000 }
  ];
  assert.equal(computeRollingCurrentPaceSecPerKm(shortRun), 0);
  assert.equal(formatPace(1805), "--:--");

  // 16s at ~3.0 m/s = 48m -> ~333 sec/km (5:33/km)
  const steadyRun: GpsRoutePoint[] = [];
  for (let s = 0; s <= 16; s += 2) {
    steadyRun.push({
      lat: 6.5244 + s * 3 * degPerMeter,
      lng: 3.3792,
      accuracy: 6,
      timestamp: 100000 + s * 1000
    });
  }
  const pace = computeRollingCurrentPaceSecPerKm(steadyRun);
  assert.ok(pace >= 325 && pace <= 340, `Expected ~333 sec/km, got ${pace}`);
});

test("isSpeedMovingForAutoPause pauses below 0.5 m/s when accuracy <= 20m", () => {
  assert.equal(isSpeedMovingForAutoPause(0.3, 0.2, 12), false);
  assert.equal(isSpeedMovingForAutoPause(0.6, 0.6, 12), true);
  assert.equal(isSpeedMovingForAutoPause(2.5, 2.5, 10), true);
});

test("redactRouteEndpoints trims start and end GPS coordinates to protect home addresses", () => {
  const earthRadius = 6371008.8;
  const degPerMeter = 180 / (Math.PI * earthRadius);

  // Build 1km straight run in 50m steps (21 points total: 0m..1000m)
  const kmPoints: GpsRoutePoint[] = [];
  for (let m = 0; m <= 1000; m += 50) {
    kmPoints.push({
      lat: 6.5244 + m * degPerMeter,
      lng: 3.3792,
      accuracy: 5,
      timestamp: 100000 + m * 200
    });
  }
  const redacted = redactRouteEndpoints(kmPoints, 150);
  assert.ok(redacted.length >= 2 && redacted.length < kmPoints.length);
  const startTrimDist = haversineDistanceMeters(
    kmPoints[0].lat,
    kmPoints[0].lng,
    redacted[0].lat,
    redacted[0].lng
  );
  const endTrimDist = haversineDistanceMeters(
    kmPoints[kmPoints.length - 1].lat,
    kmPoints[kmPoints.length - 1].lng,
    redacted[redacted.length - 1].lat,
    redacted[redacted.length - 1].lng
  );
  assert.ok(startTrimDist >= 149, `Start point should be >= 150m away, got ${startTrimDist}`);
  assert.ok(endTrimDist >= 149, `End point should be >= 150m away, got ${endTrimDist}`);

  // Short 200m route is completely redacted rather than exposing start/end address
  const shortPoints = kmPoints.slice(0, 5);
  assert.deepEqual(redactRouteEndpoints(shortPoints, 150), []);
});

