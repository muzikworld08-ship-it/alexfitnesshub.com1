export type CardioActivityType =
  | "running"
  | "walking"
  | "cycling"
  | "hiking"
  | "trail_running"
  | "indoor_running"
  | "indoor_cycling"
  | "jump_rope"
  | "cardio_intervals"
  | "other_cardio";

export interface CardioActivityConfig {
  id: CardioActivityType;
  label: string;
  shortLabel: string;
  usesGps: boolean;
  met: number;
  accentHex: string;
  defaultTargetKm: number;
  description: string;
}

export interface GpsRoutePoint {
  lat: number;
  lng: number;
  alt?: number | null;
  accuracy?: number | null;
  speed?: number | null; // m/s from GPS chip or derived
  heading?: number | null;
  timestamp: number; // epoch ms
  hr?: number; // optional real sensor BPM
  paused?: boolean;
}

export interface CardioSplit {
  kmIndex: number;
  distanceKm: number;
  durationSec: number;
  paceSecPerKm: number;
  speedKmh: number;
  elevationDiffM: number;
  avgHr?: number;
}

export type PaceZoneId = "Z1" | "Z2" | "Z3" | "Z4" | "Z5" | "Z6";

export interface PaceZoneDefinition {
  id: PaceZoneId;
  name: string;
  minPaceSecPerKm: number; // faster boundary (lower sec/km, 0 = unbounded fast)
  maxPaceSecPerKm: number; // slower boundary (higher sec/km, 9999 = unbounded slow)
  color: string;
  description: string;
}

export interface PaceZoneBreakdown {
  zoneId: PaceZoneId;
  name: string;
  seconds: number;
  percent: number;
  color: string;
}

export interface HeartRateZoneBreakdown {
  zoneId: "HR1" | "HR2" | "HR3" | "HR4" | "HR5";
  name: string;
  minBpm: number;
  maxBpm: number;
  seconds: number;
  percent: number;
  color: string;
}

export interface CardioIntelligenceReport {
  headline: string;
  paceConsistencyLabel: string;
  paceVariancePercent: number;
  splitTrendLabel: "Negative Split" | "Even Pacing" | "Positive Split" | "Insufficient Splits";
  comparisonSummary: string;
  distanceDeltaPct?: number;
  paceDeltaSecPerKm?: number;
  dominantPaceZone?: string;
  recommendations: string[];
}

export interface CardioWorkoutContext {
  workoutId?: string;
  programId?: string;
  dayId?: string;
  exerciseName?: string;
  plannedMinutes?: number;
  plannedDistanceKm?: number;
}

export interface CardioActivityRecord {
  id: string;
  userId: string;
  userDisplayName: string;
  userUsername?: string;
  userPhotoUrl?: string;
  activityType: CardioActivityType;
  title: string;
  description?: string;
  workoutId?: string;
  programId?: string;
  dayId?: string;
  date: string; // ISO
  startTime: string; // ISO
  endTime: string; // ISO
  userTimeZone?: string;
  localStartTimeLabel?: string;
  localEndTimeLabel?: string;
  distanceKm: number;
  movingTimeSec: number;
  elapsedTimeSec: number;
  avgPaceSecPerKm: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  caloriesBurned: number;
  elevationGainM: number;
  splits: CardioSplit[];
  paceZones?: {
    zones: PaceZoneBreakdown[];
    calibratedThresholdSec?: number;
  };
  heartRateAvg?: number;
  heartRateMax?: number;
  heartRateZones?: HeartRateZoneBreakdown[];
  hasHeartRate: boolean;
  routePreview: Array<{ lat: number; lng: number }>;
  routePointCount: number;
  photos: string[];
  visibility: "private" | "public";
  kudosCount: number;
  commentCount: number;
  moderationStatus: "active" | "moderated" | "reported";
  isManualOrIndoor?: boolean;
  syncState?: "synced" | "pending";
  createdAt: string;
  updatedAt: string;
}

export interface CardioActivityDraft {
  id: string;
  activityType: CardioActivityType;
  startedAt: number;
  accumulatedMovingMs: number;
  lastTickMs: number;
  isPaused: boolean;
  autoPaused: boolean;
  autoPauseEnabled: boolean;
  points: GpsRoutePoint[];
  distanceKm: number;
  elevationGainM: number;
  maxSpeedKmh: number;
  manualDistanceKm?: number;
  heartRateSamples: number[];
  workoutContext?: CardioWorkoutContext;
}

export interface CardioCompletionDraft {
  id: string;
  activityType: CardioActivityType;
  startTimeIso: string;
  endTimeIso: string;
  userTimeZone?: string;
  localStartTimeLabel?: string;
  localEndTimeLabel?: string;
  movingTimeSec: number;
  elapsedTimeSec: number;
  distanceKm: number;
  elevationGainM: number;
  maxSpeedKmh: number;
  points: GpsRoutePoint[];
  heartRateAvg?: number;
  heartRateMax?: number;
  hasHeartRate: boolean;
  isManualOrIndoor: boolean;
  workoutContext?: CardioWorkoutContext;
}

export interface CardioGoal {
  id: string;
  userId: string;
  title: string;
  activityType: CardioActivityType | "all";
  metric: "distance_km" | "sessions" | "duration_min";
  period: "weekly" | "monthly";
  targetValue: number;
  createdAt: string;
  updatedAt: string;
}

export interface CardioPaceProfile {
  userId: string;
  benchmarkType: "5k" | "10k" | "manual";
  benchmarkTimeSec: number;
  thresholdPaceSecPerKm: number;
  zones: PaceZoneDefinition[];
  maxHrBpm?: number;
  updatedAt: string;
}

export interface PersonalRecordItem {
  key:
    | "longestRun"
    | "longestWalk"
    | "longestRide"
    | "fastest1k"
    | "fastest5k"
    | "fastest10k"
    | "longestDuration"
    | "highestElevation";
  label: string;
  valueDisplay: string;
  numericValue: number;
  activityId?: string;
  activityTitle?: string;
  date?: string;
}

export interface CardioChallengeItem {
  id: string;
  title: string;
  description: string;
  activityType: CardioActivityType | "all";
  targetDistanceKm: number;
  targetSessions?: number;
  startDate: string;
  endDate: string;
  status: "active" | "archived";
  participantCount: number;
  updatedAt: string;
}

export interface CardioComment {
  id: string;
  activityId: string;
  userId: string;
  userDisplayName: string;
  userUsername?: string;
  userPhotoUrl?: string;
  text: string;
  createdAt: string;
}

export interface CardioPublicProfile {
  uid?: string;
  userId: string;
  username?: string;
  displayName: string;
  avatarUrl?: string;
  photoURL?: string;
  bio?: string;
  totalPublicDistanceKm: number;
  totalPublicSessions: number;
  followerCount: number;
  updatedAt: string;
}

export type GpsSignalStatus =
  | "idle"
  | "initializing"
  | "acquiring"
  | "locked"
  | "weak"
  | "timeout"
  | "lost"
  | "disconnected"
  | "reconnected"
  | "denied"
  | "unavailable"
  | "background_active";

export type ShareAspectRatio = "9:16" | "1:1" | "16:9";
export type ShareTemplateId = "crimson_telemetry" | "obsidian_route" | "editorial_minimal";

export interface CardioProgrammeExercise {
  id: string;
  name: string;
  sets?: number;
  workSeconds?: number;
  restSeconds?: number;
  reps?: string;
  gifUrl?: string;
  notes?: string;
}

export interface CardioProgramme {
  id: string;
  title: string;
  description: string;
  category?: string;
  activityType: CardioActivityType;
  difficulty: "Beginner" | "Intermediate" | "Advanced" | "All Levels";
  durationMinutes: number;
  coverUrl: string;
  published: boolean;
  exercises: CardioProgrammeExercise[];
  createdAt?: string;
  updatedAt?: string;
}

export interface IntervalPreset {
  id: string;
  title: string;
  rounds: number;
  workSeconds: number;
  restSeconds: number;
  activityType: CardioActivityType;
}
