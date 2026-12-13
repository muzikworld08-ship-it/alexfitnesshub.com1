import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildDefaultPaceProfile,
  buildRoutePreview,
  calibrateThresholdFromBenchmark,
  CARDIO_ACTIVITY_LIST,
  computeCaloriesBurned,
  computeHeartRateZoneBreakdown,
  computeKmSplits,
  computePaceAndSpeed,
  computePaceZoneBreakdown,
  computePersonalRecords,
  computeRouteDistanceAndElevation,
  evaluateGpsStep,
  formatDurationClock,
  formatPace,
  generateActivityIntelligence,
  haversineDistanceMeters,
  summarizeCardioPeriod
} from "../utils/cardioAnalytics";
import {
  CardioActivityRecord,
  GpsRoutePoint
} from "../types/cardio";
import { buildCardioShareLink } from "../utils/cardioShareCanvas";

function createSampleRoute(kmCount: number, paceSecPerKm: number, startMs: number): GpsRoutePoint[] {
  // ~0.008993 deg latitude = ~1.0 km north at equator
  const points: GpsRoutePoint[] = [];
  const totalSteps = kmCount * 20;
  const dtPerStepMs = (paceSecPerKm * 1000) / 20;
  const latStep = 0.0089932 / 20;

  for (let i = 0; i <= totalSteps; i++) {
    points.push({
      lat: 6.52 + i * latStep,
      lng: 3.38 + Math.sin(i * 0.1) * 0.00005,
      alt: 15 + (i % 5 === 0 ? Math.floor(i / 5) * 3 : Math.floor((i - 1) / 5) * 3),
      accuracy: 6,
      speed: 1000 / paceSecPerKm,
      heading: 0,
      timestamp: startMs + i * dtPerStepMs
    });
  }
  return points;
}

test("8 Cardio Activity Categories are registered cleanly with outdoor GPS vs indoor configs", () => {
  const ids = CARDIO_ACTIVITY_LIST.map((c) => c.id);
  for (const expected of [
    "running",
    "walking",
    "cycling",
    "hiking",
    "trail_running",
    "indoor_running",
    "indoor_cycling",
    "other_cardio"
  ]) {
    assert.ok(ids.includes(expected as any), `Missing category ${expected}`);
  }
  assert.equal(CARDIO_ACTIVITY_LIST.find((c) => c.id === "running")?.usesGps, true);
  assert.equal(CARDIO_ACTIVITY_LIST.find((c) => c.id === "indoor_running")?.usesGps, false);
  assert.equal(CARDIO_ACTIVITY_LIST.find((c) => c.id === "indoor_cycling")?.usesGps, false);
  assert.equal(CARDIO_ACTIVITY_LIST.find((c) => c.id === "other_cardio")?.usesGps, false);
});

test("Haversine, GPS noise/teleport gating, elevation hysteresis, and KM splits produce accurate telemetry", () => {
  const startMs = Date.now() - 3600_000;
  const points = createSampleRoute(3, 300, startMs); // 3km at 5:00/km

  const dist1Km = haversineDistanceMeters(6.52, 3.38, 6.5289932, 3.38);
  assert.ok(Math.abs(dist1Km - 1000) < 15, `Expected ~1000m, got ${dist1Km}`);

  const routeMetrics = computeRouteDistanceAndElevation(points);
  assert.ok(routeMetrics.distanceKm >= 2.95 && routeMetrics.distanceKm <= 3.15);
  assert.ok(routeMetrics.elevationGainM > 0);

  const splits = computeKmSplits(points);
  assert.equal(splits.length, 3);
  assert.ok(Math.abs(splits[0].paceSecPerKm - 300) <= 20);

  // Teleport rejection check
  const prev = points[0];
  const teleportStep = evaluateGpsStep(
    prev,
    { lat: 7.5, lng: 3.38, accuracy: 8, timestamp: prev.timestamp + 2000 },
    "running"
  );
  assert.equal(teleportStep.accepted, false);

  // Poor accuracy rejection check
  const weakAccuracyStep = evaluateGpsStep(
    prev,
    { lat: prev.lat + 0.0005, lng: prev.lng, accuracy: 85, timestamp: prev.timestamp + 2000 },
    "running"
  );
  assert.equal(weakAccuracyStep.accepted, false);
});

test("6 Pace Zones calibration & breakdown and conditional HR zones (never fabricated)", () => {
  const thresh = calibrateThresholdFromBenchmark("5k", 25 * 60); // 25 min 5k -> 5:00/km * 1.055 = ~317s
  assert.ok(thresh >= 305 && thresh <= 325);

  const profile = buildDefaultPaceProfile("user_1", thresh, "5k", 1500);
  assert.equal(profile.zones.length, 6);

  const breakdown = computePaceZoneBreakdown(
    [
      { kmIndex: 1, distanceKm: 1, durationSec: 365, paceSecPerKm: 365, speedKmh: 9.8, elevationDiffM: 2 },
      { kmIndex: 2, distanceKm: 1, durationSec: 315, paceSecPerKm: 315, speedKmh: 11.4, elevationDiffM: 5 },
      { kmIndex: 3, distanceKm: 1, durationSec: 270, paceSecPerKm: 270, speedKmh: 13.3, elevationDiffM: 0 }
    ],
    950,
    316,
    profile
  );
  assert.equal(breakdown.length, 6);
  const totalPct = breakdown.reduce((s, z) => s + z.percent, 0);
  assert.ok(totalPct >= 95 && totalPct <= 105);

  // HR zones strictly undefined when no HR samples exist
  assert.equal(computeHeartRateZoneBreakdown([], 1800, 190), undefined);
  const hrZones = computeHeartRateZoneBreakdown([142, 150, 165, 178], 1800, 190);
  assert.ok(Array.isArray(hrZones) && hrZones.length === 5);
});

test("Personal Records, Period Comparison, Activity Intelligence, and Privacy-safe Share Links", () => {
  const now = Date.now();
  const makeAct = (
    id: string,
    type: CardioActivityRecord["activityType"],
    km: number,
    sec: number,
    daysAgo: number,
    visibility: "private" | "public" = "private",
    elev: number = 25
  ): CardioActivityRecord => {
    const { avgPaceSecPerKm, avgSpeedKmh } = computePaceAndSpeed(km, sec);
    return {
      id,
      userId: "athlete_1",
      userDisplayName: "Alex",
      activityType: type,
      title: `${type} ${id}`,
      date: new Date(now - daysAgo * 86400_000).toISOString(),
      startTime: new Date(now - daysAgo * 86400_000 - sec * 1000).toISOString(),
      endTime: new Date(now - daysAgo * 86400_000).toISOString(),
      distanceKm: km,
      movingTimeSec: sec,
      elapsedTimeSec: sec,
      avgPaceSecPerKm,
      avgSpeedKmh,
      maxSpeedKmh: avgSpeedKmh + 2,
      caloriesBurned: computeCaloriesBurned(type, sec, 75),
      elevationGainM: elev,
      splits: Array.from({ length: Math.floor(km) }, (_, idx) => ({
        kmIndex: idx + 1,
        distanceKm: 1,
        durationSec: Math.round(sec / km) - (idx >= km / 2 ? 6 : -6),
        paceSecPerKm: Math.round(sec / km) - (idx >= km / 2 ? 6 : -6),
        speedKmh: avgSpeedKmh,
        elevationDiffM: 4
      })),
      hasHeartRate: false,
      routePreview: buildRoutePreview(createSampleRoute(1, 300, now - 300_000), 40),
      routePointCount: 21,
      photos: [],
      visibility,
      kudosCount: 0,
      commentCount: 0,
      moderationStatus: "active",
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString()
    };
  };

  const history = [
    makeAct("run_10k", "running", 10.2, 2900, 1, "public", 120),
    makeAct("run_5k", "running", 5.0, 1320, 4, "private", 40),
    makeAct("walk_1", "walking", 6.4, 3900, 2, "private", 15),
    makeAct("ride_1", "cycling", 28.5, 3600, 10, "private", 210)
  ];

  const prs = computePersonalRecords(history);
  assert.equal(prs.find((p) => p.key === "longestRun")?.valueDisplay, "10.20 km");
  assert.equal(prs.find((p) => p.key === "longestWalk")?.valueDisplay, "6.40 km");
  assert.equal(prs.find((p) => p.key === "longestRide")?.valueDisplay, "28.50 km");
  assert.equal(prs.find((p) => p.key === "highestElevation")?.valueDisplay, "+210 m");
  assert.notEqual(prs.find((p) => p.key === "fastest5k")?.valueDisplay, "--");
  assert.notEqual(prs.find((p) => p.key === "fastest10k")?.valueDisplay, "--");

  const weekSummary = summarizeCardioPeriod(history, "week", "all", now);
  assert.equal(weekSummary.sessionsCount, 3);
  assert.ok(weekSummary.totalDistanceKm > 21);

  const intel = generateActivityIntelligence(history[0], history);
  assert.equal(intel.splitTrendLabel, "Negative Split");
  assert.ok(intel.comparisonSummary.includes("Performance compared"));

  assert.equal(formatPace(305), "5:05");
  assert.equal(formatDurationClock(3665), "1:01:05");

  // Private activity link never exposes activity ID in public query URL
  assert.equal(buildCardioShareLink(history[1]).includes("run_5k"), false);
  assert.equal(buildCardioShareLink(history[0]).includes("activity=run_10k"), true);
});

test("Native permissions, Firestore schema/rules, CardioView, and AdminDashboard cardio integration exist", () => {
  const root = process.cwd();
  const rules = fs.readFileSync(path.join(root, "firestore.rules"), "utf8");
  const blueprint = fs.readFileSync(path.join(root, "firebase-blueprint.json"), "utf8");
  const manifest = fs.readFileSync(path.join(root, "android/app/src/main/AndroidManifest.xml"), "utf8");
  const plist = fs.readFileSync(path.join(root, "ios/App/App/Info.plist"), "utf8");
  const adminSrc = fs.readFileSync(path.join(root, "src/components/AdminDashboard.tsx"), "utf8");
  const cardioDaySrc = fs.readFileSync(path.join(root, "src/components/CardioDayCard.tsx"), "utf8");

  for (const coll of [
    "cardio_activities",
    "route_chunks",
    "cardio_goals",
    "cardio_pace_profiles",
    "cardio_kudos",
    "cardio_comments",
    "athlete_follows",
    "cardio_challenges",
    "cardio_public_profiles"
  ]) {
    assert.ok(rules.includes(coll), `firestore.rules missing ${coll}`);
    assert.ok(blueprint.includes(coll), `firebase-blueprint.json missing ${coll}`);
  }

  assert.ok(manifest.includes("ACCESS_BACKGROUND_LOCATION"));
  assert.ok(manifest.includes("FOREGROUND_SERVICE_LOCATION"));
  assert.ok(plist.includes("NSLocationAlwaysAndWhenInUseUsageDescription"));
  assert.ok(plist.includes("UIBackgroundModes"));

  assert.ok(adminSrc.includes("AdminCardioManager"));
  assert.ok(cardioDaySrc.includes("GPS Tracker"));
});
