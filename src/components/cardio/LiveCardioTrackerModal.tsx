import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Compass,
  Flag,
  Flame,
  Gauge,
  Heart,
  Layers,
  LocateFixed,
  MapPin,
  Mountain,
  Pause,
  Play,
  Settings2,
  Signal,
  Timer,
  X
} from "lucide-react";
import {
  CardioActivityDraft,
  CardioActivityType,
  CardioCompletionDraft,
  CardioWorkoutContext,
  GpsRoutePoint,
  GpsSignalStatus
} from "../../types/cardio";
import {
  AUTO_PAUSE_HOLD_MS,
  computeCaloriesBurned,
  computePaceAndSpeed,
  computeRollingCurrentPaceSecPerKm,
  createElevationSmootherState,
  ElevationSmootherState,
  evaluateGpsStep,
  formatCardioLocalTimeWithZone,
  formatDurationClock,
  formatPace,
  generateUniqueCardioRunId,
  getActivityConfig,
  GPS_APPROX_WARN_ACCURACY_M,
  GPS_APPROX_WARN_DELAY_SEC,
  GPS_LOCK_ACCURACY_M,
  GPS_LOCK_TIMEOUT_SEC,
  GPS_SIGNAL_LOST_MS,
  GPS_START_ANYWAY_MAX_ACCURACY_M,
  isSpeedMovingForAutoPause,
  KalmanGpsState,
  MIN_PACE_DISTANCE_METERS,
  pushSmoothedElevationSample,
  resolveDeviceTimeZone,
  smoothGpsPointKalman
} from "../../utils/cardioAnalytics";
import {
  appendActiveCardioPointAsync,
  checkLocationPermissionStatus,
  clearActiveCardioDraftAsync,
  connectBluetoothHeartRateMonitor,
  GpsDiagnosticSnapshot,
  GpsTrackingHandle,
  isEmbeddedIframe,
  LocationPermissionState,
  LocationPrecision,
  openNativeLocationSettings,
  requestLocationPermission,
  saveActiveCardioDraft,
  saveCompletionCardioDraft,
  startRealtimeGpsTracking,
  subscribeLocationPermissionChange
} from "../../platform/nativeLocation";
import { isCapacitorNative } from "../../platform/apiClient";
import { isIOSDevice } from "../../utils/iosCompat";
import { registerOverlayBackHandler } from "../../utils/backNavigation";
import { setWorkoutFocusActive, setCardioLiveActive } from "../../utils/workoutFocusSignal";
import CardioRouteMap from "./CardioRouteMap";

interface LiveCardioTrackerModalProps {
  uid?: string | null;
  userWeightKg?: number;
  initialActivityType: CardioActivityType;
  initialDraft?: CardioActivityDraft | null;
  initialPermissionGranted?: boolean;
  workoutContext?: CardioWorkoutContext;
  onFinishSession: (completionDraft: CardioCompletionDraft) => void;
  onDiscard: () => void;
}

type TrackerGatePhase =
  | "checking_perm"
  | "need_prompt"
  | "denied"
  | "gps_off"
  | "timeout"
  | "acquiring_lock"
  | "recording";

export default function LiveCardioTrackerModal({
  uid,
  userWeightKg = 72,
  initialActivityType,
  initialDraft,
  initialPermissionGranted = false,
  workoutContext,
  onFinishSession,
  onDiscard
}: LiveCardioTrackerModalProps) {
  const [actType, setActType] = useState<CardioActivityType>(
    () => initialDraft?.activityType || initialActivityType
  );
  const config = getActivityConfig(actType);

  const [sessionId] = useState<string>(
    () => initialDraft?.id || generateUniqueCardioRunId("cardio")
  );
  const [startedAt, setStartedAt] = useState<number>(() => initialDraft?.startedAt || Date.now());
  const [points, setPoints] = useState<GpsRoutePoint[]>(() => initialDraft?.points || []);
  const [distanceKm, setDistanceKm] = useState<number>(
    () => initialDraft?.manualDistanceKm ?? initialDraft?.distanceKm ?? 0
  );
  const [elevationGainM, setElevationGainM] = useState<number>(
    () => initialDraft?.elevationGainM || 0
  );
  const [maxSpeedKmh, setMaxSpeedKmh] = useState<number>(() => initialDraft?.maxSpeedKmh || 0);
  const [currentSpeedKmh, setCurrentSpeedKmh] = useState<number>(0);

  const [isPaused, setIsPaused] = useState<boolean>(() => initialDraft?.isPaused || false);
  const [autoPaused, setAutoPaused] = useState<boolean>(false);
  const [autoPauseEnabled, setAutoPauseEnabled] = useState<boolean>(
    () => initialDraft?.autoPauseEnabled ?? true
  );

  // Moving & elapsed clocks tracked with real Date.now() deltas
  const movingMsRef = useRef<number>(initialDraft?.accumulatedMovingMs || 0);
  const lastClockTickRef = useRef<number>(Date.now());
  const [movingSeconds, setMovingSeconds] = useState<number>(() =>
    Math.floor((initialDraft?.accumulatedMovingMs || 0) / 1000)
  );
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(() =>
    initialDraft?.startedAt
      ? Math.max(0, Math.floor((Date.now() - initialDraft.startedAt) / 1000))
      : 0
  );

  const [gatePhase, setGatePhase] = useState<TrackerGatePhase>(() => {
    if (!config.usesGps || initialDraft) return "recording";
    return "checking_perm";
  });
  const [gpsStatus, setGpsStatus] = useState<GpsSignalStatus>(
    config.usesGps ? "acquiring" : "idle"
  );
  const [gpsDetail, setGpsDetail] = useState<string>(
    config.usesGps ? "Checking location access..." : "Indoor / Calibrated Timing Mode"
  );
  const [lockWaitSeconds, setLockWaitSeconds] = useState<number>(0);
  const [bestLockAccuracyM, setBestLockAccuracyM] = useState<number | null>(null);
  const [previewCenter, setPreviewCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [permCheckTrigger, setPermCheckTrigger] = useState<number>(0);
  const [permStateLabel, setPermStateLabel] = useState<LocationPermissionState>("prompt");
  const [permPrecision, setPermPrecision] = useState<LocationPrecision>("unknown");
  const [reconnectedUntilMs, setReconnectedUntilMs] = useState<number>(0);
  const [diagOpen, setDiagOpen] = useState<boolean>(false);
  const [diagSnapshot, setDiagSnapshot] = useState<GpsDiagnosticSnapshot>({
    lastFixTimeMs: null,
    lat: null,
    lng: null,
    accuracyM: null,
    lastErrorCode: null,
    lastErrorMessage: null,
    droppedStaleCount: 0,
    droppedDuplicateCount: 0,
    droppedInvalidCount: 0
  });
  const lastValidFixMsRef = useRef<number>(0);
  const wasSignalLostRef = useRef<boolean>(false);
  const weakGpsOverrideRef = useRef<boolean>(false);
  const lockWaitSecondsRef = useRef<number>(0);
  lockWaitSecondsRef.current = lockWaitSeconds;
  const userTimeZone = useMemo(() => resolveDeviceTimeZone(), []);
  const [liveLocalClock, setLiveLocalClock] = useState<string>(() =>
    formatCardioLocalTimeWithZone(Date.now(), resolveDeviceTimeZone())
  );

  // Map & panel HUD controls
  const [statsExpanded, setStatsExpanded] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [darkTileStyle, setDarkTileStyle] = useState<boolean>(true);
  const [headingUp, setHeadingUp] = useState<boolean>(false);
  const [mapZoom, setMapZoom] = useState<number>(16);
  const [recenterSignal, setRecenterSignal] = useState<number>(0);

  const [keepRecordingOpen, setKeepRecordingOpen] = useState<boolean>(false);
  const [confirmFinishOpen, setConfirmFinishOpen] = useState<boolean>(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState<boolean>(false);

  // Optional Bluetooth Heart Rate sensor
  const [hrDeviceName, setHrDeviceName] = useState<string | null>(null);
  const [currentHr, setCurrentHr] = useState<number | null>(null);
  const [hrSamples, setHrSamples] = useState<number[]>(
    () => initialDraft?.heartRateSamples || []
  );
  const [hrError, setHrError] = useState<string | null>(null);
  const bleRef = useRef<{ disconnect: () => void } | null>(null);

  const trackerHandleRef = useRef<GpsTrackingHandle | null>(null);
  const lastMotionTimeRef = useRef<number>(Date.now());
  const lowSpeedSinceRef = useRef<number | null>(null);
  const justResumedRef = useRef<boolean>(false);
  const warmupDiscardRemainingRef = useRef<number>(
    config.usesGps && !initialDraft ? 2 : 0
  );
  const kalmanStateRef = useRef<KalmanGpsState | null>(null);
  const elevStateRef = useRef<ElevationSmootherState>(createElevationSmootherState());
  const gatePhaseRef = useRef<TrackerGatePhase>(gatePhase);
  gatePhaseRef.current = gatePhase;
  const isPausedRef = useRef<boolean>(isPaused);
  isPausedRef.current = isPaused;
  const autoPausedRef = useRef<boolean>(autoPaused);
  autoPausedRef.current = autoPaused;
  const distanceKmRef = useRef<number>(distanceKm);
  distanceKmRef.current = distanceKm;
  const elevationGainRef = useRef<number>(elevationGainM);
  elevationGainRef.current = elevationGainM;
  const pointsRef = useRef<GpsRoutePoint[]>(points);
  pointsRef.current = points;
  const currentHrRef = useRef<number | null>(currentHr);
  currentHrRef.current = currentHr;
  const maxSpeedRef = useRef<number>(maxSpeedKmh);
  maxSpeedRef.current = maxSpeedKmh;

  // Hide mobile bottom nav and Tawk edge tab while fullscreen live tracking is mounted
  useEffect(() => {
    setWorkoutFocusActive(true);
    setCardioLiveActive(true);
    return () => {
      setWorkoutFocusActive(false);
      setCardioLiveActive(false);
    };
  }, []);

  // Device/Android back button opens "Keep recording?" confirmation instead of losing session
  useEffect(() => {
    return registerOverlayBackHandler("cardio-live-tracker", () => {
      if (settingsOpen) {
        setSettingsOpen(false);
        return true;
      }
      if (confirmFinishOpen) {
        setConfirmFinishOpen(false);
        return true;
      }
      if (confirmDiscardOpen) {
        setConfirmDiscardOpen(false);
        return true;
      }
      if (gatePhaseRef.current !== "recording") {
        void trackerHandleRef.current?.stop();
        onDiscard();
        return true;
      }
      setKeepRecordingOpen((prev) => !prev);
      return true;
    });
  }, [settingsOpen, confirmFinishOpen, confirmDiscardOpen, onDiscard]);

  const startRecordingFromLock = useCallback((firstPoint?: GpsRoutePoint, opts?: { allowWeakGps?: boolean }) => {
    if (opts?.allowWeakGps) {
      weakGpsOverrideRef.current = true;
    }
    const now = Date.now();
    setStartedAt(now);
    lastClockTickRef.current = now;
    movingMsRef.current = 0;
    setMovingSeconds(0);
    setElapsedSeconds(0);
    lastMotionTimeRef.current = now;
    warmupDiscardRemainingRef.current = opts?.allowWeakGps ? 0 : 2;
    kalmanStateRef.current = null;
    elevStateRef.current = createElevationSmootherState();
    if (firstPoint) {
      setPreviewCenter({ lat: firstPoint.lat, lng: firstPoint.lng });
    }
    setGatePhase("recording");
  }, []);

  // Wait timer while acquiring initial GPS lock — auto-starts timer at 15s so phones never stay stuck at 00:00
  useEffect(() => {
    if (gatePhase !== "acquiring_lock") {
      setLockWaitSeconds(0);
      return;
    }
    const startWait = Date.now();
    const id = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startWait) / 1000);
      setLockWaitSeconds(elapsed);
      if (elapsed >= 15 && gatePhaseRef.current === "acquiring_lock") {
        setGpsStatus("weak");
        setGpsDetail("Started with weak GPS — will lock tighter as signal improves.");
        startRecordingFromLock(undefined, { allowWeakGps: true });
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [gatePhase, startRecordingFromLock]);

  // Timestamp-delta clocks (accurate even across backgrounding/throttling)
  useEffect(() => {
    if (gatePhase !== "recording") {
      lastClockTickRef.current = Date.now();
      return;
    }
    lastClockTickRef.current = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      const deltaMs = Math.max(0, Math.min(30000, now - lastClockTickRef.current));
      lastClockTickRef.current = now;

      setElapsedSeconds(Math.max(0, Math.floor((now - startedAt) / 1000)));
      setLiveLocalClock(formatCardioLocalTimeWithZone(now, userTimeZone));
      if (!isPaused && !autoPaused) {
        movingMsRef.current += deltaMs;
        setMovingSeconds(Math.floor(movingMsRef.current / 1000));
      }

      // Detect GPS disconnect only after sustained gap (>= GPS_SIGNAL_LOST_MS, 25s) during active outdoor recording
      if (
        config.usesGps &&
        lastValidFixMsRef.current > 0 &&
        now - lastValidFixMsRef.current >= GPS_SIGNAL_LOST_MS
      ) {
        if (!wasSignalLostRef.current) {
          wasSignalLostRef.current = true;
          setGpsStatus("disconnected");
          setGpsDetail("GPS disconnected — preserving recorded route while waiting to reconnect...");
        }
      }

      // Check auto-pause inactivity: speed < 0.5 m/s sustained for >= 5s when accuracy <= 20m
      if (
        config.usesGps &&
        autoPauseEnabled &&
        !isPaused &&
        !autoPaused &&
        pointsRef.current.length >= 2 &&
        lowSpeedSinceRef.current !== null &&
        now - lowSpeedSinceRef.current >= AUTO_PAUSE_HOLD_MS
      ) {
        setAutoPaused(true);
        setCurrentSpeedKmh(0);
        justResumedRef.current = true;
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [gatePhase, startedAt, isPaused, autoPaused, autoPauseEnabled, config.usesGps]);

  // Listen for live browser permission changes + re-check on visibilitychange/focus
  useEffect(() => {
    if (!config.usesGps) return;
    const unsubPerm = subscribeLocationPermissionChange((nextState) => {
      setPermStateLabel(nextState);
      if (
        nextState === "granted" &&
        (gatePhaseRef.current === "denied" ||
          gatePhaseRef.current === "need_prompt" ||
          gatePhaseRef.current === "timeout")
      ) {
        setPermCheckTrigger((n) => n + 1);
      } else if (nextState === "denied") {
        setGpsStatus("denied");
        setGpsDetail("Location permission was turned off in browser settings.");
        setGatePhase("denied");
      }
    });

    const recheckOnReturn = () => {
      if (document.visibilityState === "hidden") return;
      if (
        gatePhaseRef.current !== "denied" &&
        gatePhaseRef.current !== "gps_off" &&
        gatePhaseRef.current !== "need_prompt"
      ) {
        return;
      }
      void checkLocationPermissionStatus().then((status) => {
        setPermStateLabel(status.state);
        if (status.state === "granted") {
          setPermCheckTrigger((n) => n + 1);
        }
      });
    };

    document.addEventListener("visibilitychange", recheckOnReturn);
    window.addEventListener("focus", recheckOnReturn);
    return () => {
      unsubPerm();
      document.removeEventListener("visibilitychange", recheckOnReturn);
      window.removeEventListener("focus", recheckOnReturn);
    };
  }, [config.usesGps]);

  // Upfront GPS permission check & watch setup
  useEffect(() => {
    if (!config.usesGps) {
      setGatePhase("recording");
      return;
    }

    let active = true;

    const boot = async () => {
      if (!initialDraft) {
        const permStatus = await checkLocationPermissionStatus();
        if (!active) return;
        setPermStateLabel(permStatus.state);
        if (permStatus.precision) setPermPrecision(permStatus.precision);
        if (permStatus.state === "denied") {
          setGpsStatus("denied");
          setGpsDetail(permStatus.message || "Location permission blocked.");
          setGatePhase("denied");
          return;
        }
        if (permStatus.state === "unavailable") {
          setGpsStatus("unavailable");
          setGpsDetail(permStatus.message || "Device location is turned off.");
          setGatePhase("gps_off");
          return;
        }
        if (permStatus.state === "prompt") {
          if (initialPermissionGranted) {
            const confirmPerm = await requestLocationPermission();
            if (!active) return;
            if (confirmPerm.precision) setPermPrecision(confirmPerm.precision);
            if (!confirmPerm.granted) {
              if (confirmPerm.unavailable) {
                setPermStateLabel("unavailable");
                setGpsStatus("unavailable");
                setGpsDetail(confirmPerm.message || "Device location is turned off.");
                setGatePhase("gps_off");
                return;
              }
              if (confirmPerm.state === "denied") {
                setPermStateLabel("denied");
                setGpsStatus("denied");
                setGpsDetail(confirmPerm.message || "Location permission blocked.");
                setGatePhase("denied");
                return;
              }
            }
          } else {
            setGatePhase("need_prompt");
            return;
          }
        }
        if (permStatus.isCoarseOnly) {
          // On Android WebView/Capacitor, coarse permission can be upgraded by explicitly requesting ACCESS_FINE_LOCATION
          const upgraded = await requestLocationPermission();
          if (!active) return;
          if (upgraded.precision) setPermPrecision(upgraded.precision);
          if (upgraded.isCoarseOnly && (upgraded.message || permStatus.message)) {
            setGpsDetail(upgraded.message || permStatus.message || "");
          } else if (upgraded.state === "denied") {
            setPermStateLabel("denied");
            setGpsStatus("denied");
            setGpsDetail(upgraded.message || "Precise location permission is required.");
            setGatePhase("denied");
            return;
          }
        }
      }

      setGatePhase(initialDraft ? "recording" : "acquiring_lock");
      lastValidFixMsRef.current = 0;
      wasSignalLostRef.current = false;

      trackerHandleRef.current = await startRealtimeGpsTracking({
        onDiagnostic: (snap) => {
          if (!active) return;
          setDiagSnapshot(snap);
        },
        onHeartbeat: (fix) => {
          if (!active) return;
          lastValidFixMsRef.current = Date.now();
          if (typeof fix.accuracy === "number") {
            const roundedAcc = Math.round(fix.accuracy);
            setBestLockAccuracyM((prev) => (prev === null ? roundedAcc : Math.min(prev, roundedAcc)));
            if (gatePhaseRef.current === "acquiring_lock" && lockWaitSecondsRef.current >= 15) {
              setGpsStatus(roundedAcc <= GPS_LOCK_ACCURACY_M ? "locked" : "weak");
              startRecordingFromLock();
            }
          }
        },
        onStatus: (status, detail) => {
          if (!active) return;
          if (status === "denied") {
            setPermStateLabel("denied");
            setGpsStatus("denied");
            if (detail) setGpsDetail(detail);
            setGatePhase("denied");
            return;
          }
          if (status === "unavailable" && gatePhaseRef.current === "acquiring_lock") {
            setPermStateLabel("unavailable");
            setGpsStatus("unavailable");
            if (detail) setGpsDetail(detail);
            setGatePhase("gps_off");
            return;
          }
          setGpsStatus(status);
          if (detail) setGpsDetail(detail);
        },
        onPoint: (incoming) => {
          if (!active) return;

          const nowFix = Date.now();
          lastValidFixMsRef.current = nowFix;
          if (wasSignalLostRef.current) {
            wasSignalLostRef.current = false;
            setReconnectedUntilMs(nowFix + 3500);
            setGpsStatus("reconnected");
            setGpsDetail("GPS RECONNECTED");
          }

          const acc = typeof incoming.accuracy === "number" ? incoming.accuracy : 99;
          if (acc <= 200) {
            setPermPrecision("precise");
          } else {
            setPermPrecision((prev) => (prev === "precise" ? prev : "coarse"));
          }

          if (gatePhaseRef.current === "acquiring_lock") {
            setPreviewCenter({ lat: incoming.lat, lng: incoming.lng });
            setBestLockAccuracyM((prev) =>
              prev === null ? Math.round(acc) : Math.min(prev, Math.round(acc))
            );
            // Hold recording timer at 00:00 until first good GPS fix (<= 25m) or 15s wait elapsed
            if (acc <= GPS_LOCK_ACCURACY_M || lockWaitSecondsRef.current >= 15) {
              setGpsStatus(acc <= GPS_LOCK_ACCURACY_M ? "locked" : "weak");
              startRecordingFromLock(incoming);
            }
            return;
          }

          if (gatePhaseRef.current !== "recording" || isPausedRef.current) {
            return;
          }

          // Once a tight fix (<=25m) arrives, snap back to strict high-accuracy filtering
          if (acc <= GPS_LOCK_ACCURACY_M && weakGpsOverrideRef.current) {
            weakGpsOverrideRef.current = false;
          }

          // Strict <= 25m normally; up to 100m when user/timeout started with weak GPS
          const activeMaxAccM = weakGpsOverrideRef.current ? 100 : GPS_LOCK_ACCURACY_M;
          if (acc > activeMaxAccM) {
            return;
          }

          // Discard first 2 fixes after start / pause / resume
          if (warmupDiscardRemainingRef.current > 0) {
            warmupDiscardRemainingRef.current -= 1;
            return;
          }

          const prevPoint =
            pointsRef.current.length > 0
              ? pointsRef.current[pointsRef.current.length - 1]
              : null;

          // Evaluate speed for auto-pause (< 0.5 m/s sustained 5s when accuracy <= 20m)
          const nowMs = Date.now();
          const dtSecRaw = prevPoint
            ? Math.max(0.5, (incoming.timestamp - prevPoint.timestamp) / 1000)
            : 1;
          const derivedSpeedRaw = prevPoint
            ? Math.sqrt(
                Math.pow((incoming.lat - prevPoint.lat) * 111195, 2) +
                  Math.pow(
                    (incoming.lng - prevPoint.lng) *
                      111195 *
                      Math.cos((incoming.lat * Math.PI) / 180),
                    2
                  )
              ) / dtSecRaw
            : 0;
          const movingNow = isSpeedMovingForAutoPause(incoming.speed, derivedSpeedRaw, acc);
          if (movingNow) {
            lastMotionTimeRef.current = nowMs;
            lowSpeedSinceRef.current = null;
            setAutoPaused(false);
          } else if (acc <= 20 && lowSpeedSinceRef.current === null) {
            lowSpeedSinceRef.current = nowMs;
          }

          // Smooth coordinates with 1-D accuracy-weighted Kalman filter
          const smoothed = smoothGpsPointKalman(kalmanStateRef.current, incoming);
          kalmanStateRef.current = smoothed.state;

          const hrAttached: GpsRoutePoint = {
            ...smoothed.point,
            ...(justResumedRef.current ? { paused: true } : {}),
            ...(currentHrRef.current ? { hr: currentHrRef.current } : {})
          };

          const step = evaluateGpsStep(
            justResumedRef.current ? null : prevPoint,
            hrAttached,
            actType,
            { maxAccuracyM: activeMaxAccM }
          );
          if (!step.accepted) {
            return;
          }

          // Prevent standing-still GPS jitter from adding distance while auto-paused
          if (autoPausedRef.current && !(movingNow && step.isMoving)) {
            return;
          }

          justResumedRef.current = false;

          if (movingNow && step.isMoving) {
            lastMotionTimeRef.current = nowMs;
            lowSpeedSinceRef.current = null;
            setAutoPaused(false);
          }

          setCurrentSpeedKmh(step.instantSpeedKmh);
          let nextMaxSpeed = maxSpeedRef.current;
          if (step.instantSpeedKmh > maxSpeedRef.current && step.deltaMeters >= 3) {
            nextMaxSpeed = step.instantSpeedKmh;
            setMaxSpeedKmh(step.instantSpeedKmh);
          }

          const nextDistKm =
            step.deltaMeters > 0
              ? Number((distanceKmRef.current + step.deltaMeters / 1000).toFixed(4))
              : distanceKmRef.current;
          if (step.deltaMeters > 0) {
            distanceKmRef.current = nextDistKm;
            setDistanceKm(nextDistKm);
          }

          // 5-point moving average altitude gain (> 3m upward delta)
          let nextElevationGainM = elevationGainRef.current;
          if (typeof incoming.alt === "number" && Number.isFinite(incoming.alt)) {
            nextElevationGainM = pushSmoothedElevationSample(elevStateRef.current, incoming.alt);
            elevationGainRef.current = nextElevationGainM;
            setElevationGainM(nextElevationGainM);
          }

          setPoints((prev) => [...prev, hrAttached]);
          // Incremental write to IndexedDB as each point arrives
          void appendActiveCardioPointAsync(uid, sessionId, hrAttached, {
            distanceKm: nextDistKm,
            elevationGainM: nextElevationGainM,
            maxSpeedKmh: nextMaxSpeed,
            accumulatedMovingMs: movingMsRef.current,
            lastTickMs: nowMs
          });
        }
      });
    };

    void boot();

    return () => {
      active = false;
      void trackerHandleRef.current?.stop();
      trackerHandleRef.current = null;
    };
  }, [actType, config.usesGps, initialDraft, permCheckTrigger, startRecordingFromLock]);

  // Continuous local draft persistence once recording has started (survives refresh, tab hide, and app restart)
  const latestDraftRef = useRef<CardioActivityDraft | null>(null);
  useEffect(() => {
    if (gatePhase !== "recording") return;
    const resolvedContext = workoutContext || initialDraft?.workoutContext;
    const draft: CardioActivityDraft = {
      id: sessionId,
      activityType: actType,
      startedAt,
      accumulatedMovingMs: movingMsRef.current,
      lastTickMs: Date.now(),
      isPaused,
      autoPaused,
      autoPauseEnabled,
      points,
      distanceKm,
      elevationGainM,
      maxSpeedKmh,
      manualDistanceKm: config.usesGps ? undefined : distanceKm,
      heartRateSamples: hrSamples,
      ...(resolvedContext ? { workoutContext: resolvedContext } : {})
    };
    latestDraftRef.current = draft;
    saveActiveCardioDraft(uid, draft);
    const flushDraftNow = () => {
      if (!latestDraftRef.current) return;
      saveActiveCardioDraft(uid, {
        ...latestDraftRef.current,
        accumulatedMovingMs: movingMsRef.current,
        lastTickMs: Date.now()
      });
    };
    const onVisChange = () => {
      if (document.hidden) flushDraftNow();
    };
    document.addEventListener("visibilitychange", onVisChange);
    window.addEventListener("pagehide", flushDraftNow);
    window.addEventListener("beforeunload", flushDraftNow);
    return () => {
      document.removeEventListener("visibilitychange", onVisChange);
      window.removeEventListener("pagehide", flushDraftNow);
      window.removeEventListener("beforeunload", flushDraftNow);
    };
  }, [
    gatePhase,
    uid,
    sessionId,
    actType,
    startedAt,
    movingSeconds,
    isPaused,
    autoPaused,
    autoPauseEnabled,
    points,
    distanceKm,
    elevationGainM,
    maxSpeedKmh,
    hrSamples,
    config.usesGps,
    workoutContext,
    initialDraft?.workoutContext
  ]);

  useEffect(() => {
    return () => {
      bleRef.current?.disconnect();
    };
  }, []);

  const handleRequestPermissionFromSheet = async () => {
    // Check permission state first so we never repeatedly re-prompt a permanently denied browser
    const current = await checkLocationPermissionStatus();
    setPermStateLabel(current.state);
    if (current.precision) setPermPrecision(current.precision);
    if (current.state === "granted") {
      setPermCheckTrigger((n) => n + 1);
      return;
    }
    if (current.state === "denied" && gatePhase === "denied") {
      setGpsStatus("denied");
      setGpsDetail(
        current.message ||
          "Location permission is still blocked. Update it in browser/device settings using the steps above."
      );
      return;
    }

    const res = await requestLocationPermission();
    setPermStateLabel(res.state);
    if (res.precision) setPermPrecision(res.precision);
    if (res.granted) {
      setPermCheckTrigger((n) => n + 1);
    } else if (res.timedOut) {
      setGpsStatus("weak");
      setGpsDetail(res.message || "GPS timed out after retrying (20s).");
      setGatePhase("timeout");
    } else if (res.unavailable) {
      setGpsStatus("unavailable");
      setGpsDetail(res.message || "Turn on device location (GPS).");
      setGatePhase("gps_off");
    } else {
      setGpsStatus("denied");
      setGpsDetail(res.message || "Location permission was denied.");
      setGatePhase("denied");
    }
  };

  const handleSwitchToIndoor = async () => {
    await trackerHandleRef.current?.stop();
    trackerHandleRef.current = null;
    const indoorType: CardioActivityType =
      actType === "cycling" ? "indoor_cycling" : "indoor_running";
    setActType(indoorType);
    const now = Date.now();
    setStartedAt(now);
    lastClockTickRef.current = now;
    movingMsRef.current = 0;
    setMovingSeconds(0);
    setElapsedSeconds(0);
    setGpsStatus("idle");
    setGpsDetail("Indoor / Calibrated Timing Mode");
    setGatePhase("recording");
  };

  const handlePause = () => {
    setIsPaused(true);
    setCurrentSpeedKmh(0);
    lowSpeedSinceRef.current = null;
    justResumedRef.current = true;
  };

  const handleResume = () => {
    setIsPaused(false);
    setAutoPaused(false);
    lastClockTickRef.current = Date.now();
    lastMotionTimeRef.current = Date.now();
    lowSpeedSinceRef.current = null;
    justResumedRef.current = true;
    // Discard first 2 fixes after resume & reset Kalman window so resume jump doesn't spike distance
    warmupDiscardRemainingRef.current = 2;
    kalmanStateRef.current = null;
  };

  const handleConnectBleHr = async () => {
    setHrError(null);
    if (bleRef.current) {
      bleRef.current.disconnect();
      bleRef.current = null;
      setHrDeviceName(null);
      setCurrentHr(null);
      return;
    }
    try {
      const conn = await connectBluetoothHeartRateMonitor(
        (bpm) => {
          setCurrentHr(bpm);
          setHrSamples((prev) => [...prev, bpm]);
        },
        () => {
          setHrDeviceName(null);
          setCurrentHr(null);
        }
      );
      if (conn) {
        bleRef.current = conn;
        setHrDeviceName(conn.deviceName);
      }
    } catch (err: any) {
      setHrError(err?.message || "Could not pair Bluetooth HR monitor.");
    }
  };

  const { avgPaceSecPerKm, avgSpeedKmh } = useMemo(
    () => computePaceAndSpeed(distanceKm, movingSeconds),
    [distanceKm, movingSeconds]
  );

  const currentPaceSecPerKm = useMemo(() => {
    if (config.usesGps) {
      return computeRollingCurrentPaceSecPerKm(points);
    }
    if (distanceKm * 1000 < MIN_PACE_DISTANCE_METERS || movingSeconds <= 0) return 0;
    return avgPaceSecPerKm;
  }, [config.usesGps, points, distanceKm, movingSeconds, avgPaceSecPerKm]);

  const calories = useMemo(
    () => computeCaloriesBurned(actType, movingSeconds, userWeightKg),
    [actType, movingSeconds, userWeightKg]
  );

  const handleConfirmFinish = async () => {
    await trackerHandleRef.current?.stop();
    bleRef.current?.disconnect();
    await clearActiveCardioDraftAsync(uid);

    const hasHeartRate = hrSamples.length > 0;
    const heartRateAvg = hasHeartRate
      ? Math.round(hrSamples.reduce((a, b) => a + b, 0) / hrSamples.length)
      : undefined;
    const heartRateMax = hasHeartRate ? Math.max(...hrSamples) : undefined;

    const endNowIso = new Date().toISOString();
    const startIso = new Date(startedAt).toISOString();
    const resolvedContext = workoutContext || initialDraft?.workoutContext;
    const completion: CardioCompletionDraft = {
      id: sessionId,
      activityType: actType,
      startTimeIso: startIso,
      endTimeIso: endNowIso,
      userTimeZone,
      localStartTimeLabel: formatCardioLocalTimeWithZone(startIso, userTimeZone),
      localEndTimeLabel: formatCardioLocalTimeWithZone(endNowIso, userTimeZone),
      movingTimeSec: Math.max(1, movingSeconds),
      elapsedTimeSec: Math.max(1, elapsedSeconds),
      distanceKm: Number(distanceKm.toFixed(2)),
      elevationGainM,
      maxSpeedKmh,
      points,
      heartRateAvg,
      heartRateMax,
      hasHeartRate,
      isManualOrIndoor: !config.usesGps,
      ...(resolvedContext ? { workoutContext: resolvedContext } : {})
    };
    saveCompletionCardioDraft(uid, completion);
    onFinishSession(completion);
  };

  const handleConfirmDiscard = async () => {
    await trackerHandleRef.current?.stop();
    bleRef.current?.disconnect();
    await clearActiveCardioDraftAsync(uid);
    onDiscard();
  };

  const statusLabelText = (() => {
    if (!config.usesGps) return "INDOOR MODE";
    if (gatePhase === "need_prompt" || gatePhase === "denied" || gpsStatus === "denied") {
      return "PERMISSION DENIED";
    }
    if (gatePhase === "gps_off" || gpsStatus === "unavailable") {
      return "GPS UNAVAILABLE";
    }
    if (gpsStatus === "disconnected" || gpsStatus === "lost") {
      return "GPS DISCONNECTED";
    }
    if (gpsStatus === "timeout") {
      return "GPS TIMEOUT — RETRYING";
    }
    if (gpsStatus === "reconnected" || reconnectedUntilMs > Date.now()) {
      return "GPS CONNECTED";
    }
    if (gpsStatus === "initializing") {
      return "GPS INITIALIZING";
    }
    if (gatePhase === "acquiring_lock") {
      if (bestLockAccuracyM !== null && bestLockAccuracyM > GPS_APPROX_WARN_ACCURACY_M && lockWaitSeconds >= GPS_APPROX_WARN_DELAY_SEC) {
        return `WEAK GPS (±${bestLockAccuracyM}m)`;
      }
      return bestLockAccuracyM !== null ? `GPS INITIALIZING (±${bestLockAccuracyM}m)` : "GPS INITIALIZING";
    }
    if (gatePhase === "recording" && !isPaused && !autoPaused) {
      if (gpsStatus === "weak") {
        return diagSnapshot.accuracyM !== null
          ? `WEAK GPS (±${Math.round(diagSnapshot.accuracyM)}m)`
          : "WEAK GPS";
      }
      return "GPS CONNECTED";
    }
    if (gpsStatus === "locked" || gpsStatus === "background_active") {
      return "GPS CONNECTED";
    }
    if (gpsStatus === "weak") {
      return diagSnapshot.accuracyM !== null
        ? `WEAK GPS (±${Math.round(diagSnapshot.accuracyM)}m)`
        : "WEAK GPS";
    }
    return "GPS INITIALIZING";
  })();

  const signalBadgeColor =
    statusLabelText === "GPS CONNECTED" || statusLabelText === "INDOOR MODE"
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
      : statusLabelText === "PERMISSION DENIED" || statusLabelText === "GPS UNAVAILABLE" || statusLabelText === "GPS DISCONNECTED"
      ? "bg-red-500/20 text-red-300 border-red-500/40"
      : "bg-amber-500/20 text-amber-300 border-amber-500/40";

  const displayPace =
    distanceKm * 1000 < MIN_PACE_DISTANCE_METERS
      ? "--:--"
      : currentPaceSecPerKm > 0
      ? formatPace(currentPaceSecPerKm)
      : formatPace(avgPaceSecPerKm);

  return (
    <div className="fixed inset-0 z-[120] bg-[var(--background)] dark:bg-[#08080A] text-[var(--text)] dark:text-white overflow-hidden">
      {/* Full-Screen Map or Indoor Backdrop */}
      {config.usesGps ? (
        <div className="absolute inset-0">
          <CardioRouteMap
            points={points}
            previewCenter={previewCenter}
            liveTracking={gatePhase === "recording" && !isPaused && !autoPaused}
            accuracyM={
              points.length > 0 && typeof points[points.length - 1]?.accuracy === "number"
                ? points[points.length - 1].accuracy
                : bestLockAccuracyM
            }
            heightClassName="h-full w-full"
            showSplitsPins={true}
            darkTileStyle={darkTileStyle}
            onToggleDarkTileStyle={() => setDarkTileStyle((v) => !v)}
            headingUp={headingUp}
            onToggleHeadingUp={() => setHeadingUp((h) => !h)}
            onZoomChange={setMapZoom}
            recenterSignal={recenterSignal}
            showControls={false}
            showAttribution={false}
            hideTopLeftOverlay={true}
            className="rounded-none border-0"
          />
          {gatePhase === "recording" &&
            (permPrecision === "coarse" ||
              (diagSnapshot.accuracyM !== null &&
                diagSnapshot.accuracyM > GPS_APPROX_WARN_ACCURACY_M)) && (
              <div className="fixed top-[calc(env(safe-area-inset-top,0px)+100px)] inset-x-14 sm:inset-x-4 z-[125] flex justify-center pointer-events-none">
                <div className="max-w-sm rounded-2xl bg-amber-950/95 border border-amber-400/50 px-3.5 py-2.5 text-[11px] text-amber-100 shadow-xl backdrop-blur-md pointer-events-auto space-y-1.5">
                  <div className="font-bold text-amber-300 uppercase tracking-wider text-[10px]">
                    Approximate Location Active (Distance Paused &gt; {GPS_LOCK_ACCURACY_M}m)
                  </div>
                  <p className="leading-snug text-amber-100/90">
                    {isCapacitorNative()
                      ? "Enable Use precise location in Android Settings → Apps → ALEXFITNESSHUB → Permissions → Location."
                      : isIOSDevice()
                        ? "Turn on Precise Location in iPhone Settings → Privacy → Location Services → Safari."
                        : "Tap the 🔒 icon in your address bar → Location → turn Use precise location ON."}
                  </p>
                  {isCapacitorNative() && (
                    <button
                      type="button"
                      onClick={() => void openNativeLocationSettings()}
                      className="px-3 py-1 rounded-full bg-amber-400 text-black text-[10px] font-black uppercase cursor-pointer"
                    >
                      Open App Settings
                    </button>
                  )}
                </div>
              </div>
            )}
          {gatePhase === "recording" && !isCapacitorNative() && (
            <div className="fixed top-[calc(env(safe-area-inset-top,0px)+60px)] inset-x-14 sm:inset-x-4 z-[124] flex justify-center pointer-events-none">
              <div className="px-3 py-1.5 rounded-full bg-black/80 border border-amber-400/40 backdrop-blur-md text-[11px] font-semibold text-amber-200 shadow-lg text-center">
                Keep the screen on while recording
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="absolute inset-0 bg-[var(--background)] dark:bg-[#07070A] flex items-center justify-center px-4 pb-60 pt-20">
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase font-bold text-[var(--text-muted)] dark:text-neutral-400">
                Indoor Telemetry Input
              </span>
              <span className="text-xs font-mono font-bold text-[#E10600]">{config.label}</span>
            </div>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-400">
              Adjust covered distance anytime during or after your indoor session.
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDistanceKm((d) => Math.max(0, Number((d - 0.25).toFixed(2))))}
                className="min-h-[48px] px-4 rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.06] border border-[var(--border)] dark:border-white/15 font-mono font-black text-base cursor-pointer"
              >
                -0.25
              </button>
              <div className="flex-1 text-center">
                <div className="text-4xl font-black font-mono tabular-nums">
                  {distanceKm.toFixed(2)}
                </div>
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400">
                  Kilometers Logged
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDistanceKm((d) => Number((d + 0.25).toFixed(2)))}
                className="min-h-[48px] px-4 rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.06] border border-[var(--border)] dark:border-white/15 font-mono font-black text-base cursor-pointer"
              >
                +0.25
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Top Bar */}
      <div className="fixed top-[calc(env(safe-area-inset-top,0px)+12px)] left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto min-w-0">
          <button
            type="button"
            onClick={() => {
              if (gatePhase === "recording") {
                setKeepRecordingOpen(true);
              } else {
                void handleConfirmDiscard();
              }
            }}
            aria-label="Back from live tracker"
            className="w-10 h-10 shrink-0 rounded-full bg-black/85 hover:bg-black border border-[var(--border)] dark:border-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div
            className={`px-3 py-1.5 rounded-full border text-[10px] font-mono font-bold uppercase flex items-center gap-1.5 truncate ${signalBadgeColor}`}
            title={gpsDetail}
          >
            <Signal className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{statusLabelText}</span>
          </div>
        </div>

        {/* Top-Right Controls: Settings + Compass */}
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Tracker settings"
            className="w-10 h-10 rounded-full bg-black/85 hover:bg-black border border-[var(--border)] dark:border-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <Settings2 className="w-4 h-4" />
          </button>
          {config.usesGps && (
            <button
              type="button"
              onClick={() => setHeadingUp((h) => !h)}
              aria-label={headingUp ? "Switch to North-Up map orientation" : "Switch to Heading-Up map orientation"}
              title={headingUp ? "Heading-Up Active (tap for North-Up)" : "North-Up Active (tap for Heading-Up)"}
              className={`w-10 h-10 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                headingUp
                  ? "bg-[#E10600] text-white border-[#E10600]"
                  : "bg-black/85 hover:bg-black text-white border-[var(--border)] dark:border-white/15"
              }`}
            >
              <Compass
                className="w-4 h-4 transition-transform duration-200"
                style={headingUp ? { transform: "rotate(-45deg)" } : undefined}
              />
            </button>
          )}
        </div>
      </div>

      {/* Right Floating Map Controls: Layers + Recenter */}
      {config.usesGps && (
        <div className="fixed right-3 top-[calc(env(safe-area-inset-top,0px)+64px)] z-20 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setDarkTileStyle((v) => !v)}
            aria-label="Toggle map style"
            title={darkTileStyle ? "Standard Map" : "Dark Map"}
            className="w-10 h-10 rounded-full bg-black/85 hover:bg-black border border-[var(--border)] dark:border-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <Layers className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setRecenterSignal((s) => s + 1)}
            aria-label="Recenter map on route"
            title="Recenter"
            className="w-10 h-10 rounded-full bg-black/85 hover:bg-black border border-[var(--border)] dark:border-white/15 text-white flex items-center justify-center cursor-pointer"
          >
            <LocateFixed className="w-4 h-4 text-[#E10600]" />
          </button>
        </div>
      )}

      {/* Non-overlapping Compass Orientation & Zoom Pill Above Bottom Panel */}
      {config.usesGps && (
        <div
          className={`fixed left-3 z-20 px-2.5 py-1 rounded-lg bg-black/80 border border-white/15 text-[10px] font-mono font-bold uppercase text-neutral-100 pointer-events-none flex items-center gap-1.5 backdrop-blur-md shadow-md transition-all ${
            statsExpanded ? "bottom-[318px]" : "bottom-[228px]"
          }`}
        >
          <span className="text-[#E10600] font-black">{headingUp ? "HDG" : "N↑"}</span>
          <span>
            {headingUp ? "Heading-up" : "North-up"} · Z{mapZoom}
          </span>
        </div>
      )}

      {/* Bottom Dark Telemetry Panel */}
      <section className="fixed inset-x-0 bottom-0 z-20 bg-[#0C0C10]/95 backdrop-blur-xl border-t border-[var(--border)] dark:border-white/12 rounded-t-3xl px-4 pt-3.5 pb-5 shadow-2xl">
        <div className="max-w-xl mx-auto space-y-3">
          {/* Sport Header + Expand Chevron */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: "#E10600" }}
              />
              <span className="text-sm font-black uppercase tracking-wider">
                {config.label}
              </span>
              <span className="text-[11px] font-mono text-[var(--text-muted)] dark:text-neutral-400">
                {gatePhase !== "recording"
                  ? "· Waiting for GPS"
                  : isPaused
                  ? "· Paused"
                  : autoPaused
                  ? "· Auto-Paused"
                  : `· ${liveLocalClock}`}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setStatsExpanded((s) => !s)}
              aria-label={statsExpanded ? "Collapse extra metrics" : "Expand extra metrics"}
              className="w-9 h-9 rounded-full bg-[var(--surface-2)] dark:bg-white/[0.06] border border-[var(--border)] dark:border-white/10 flex items-center justify-center text-[var(--text-muted)] dark:text-neutral-300 cursor-pointer"
            >
              {statsExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>
          </div>
          {gatePhase === "recording" && (
            <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-muted)] dark:text-neutral-400 px-1">
              <span>Started {formatCardioLocalTimeWithZone(startedAt, userTimeZone)}</span>
              <span className="truncate max-w-[160px]">{userTimeZone}</span>
            </div>
          )}

          {/* Primary Strava Telemetry Row: Time · Pace · Distance */}
          <div className="grid grid-cols-3 gap-2 text-center bg-[var(--surface)] dark:bg-[#14141A] border border-white/8 rounded-2xl py-3 px-2">
            <div>
              <div className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400">Time</div>
              <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-white mt-0.5">
                {formatDurationClock(movingSeconds)}
              </div>
            </div>
            <div className="border-x border-[var(--border)] dark:border-white/10">
              <div className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400">Pace (/km)</div>
              <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-white mt-0.5">
                {displayPace}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400">Distance</div>
              <div className="text-xl sm:text-2xl font-black font-mono tabular-nums text-[#E10600] mt-0.5">
                {distanceKm.toFixed(2)} <span className="text-xs text-[var(--text-muted)] dark:text-neutral-400">km</span>
              </div>
            </div>
          </div>

          {/* Expandable Detailed Telemetry */}
          {statsExpanded && (
            <div className="grid grid-cols-3 gap-2">
              <div className="p-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#14141A] border border-white/8">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400 flex items-center gap-1">
                  <Gauge className="w-3 h-3 text-[#E10600]" /> Cur Speed
                </div>
                <div className="text-sm font-black font-mono tabular-nums mt-0.5">
                  {currentSpeedKmh.toFixed(1)} <span className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400">km/h</span>
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#14141A] border border-white/8">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400 flex items-center gap-1">
                  <Timer className="w-3 h-3 text-emerald-400" /> Avg Pace
                </div>
                <div className="text-sm font-black font-mono tabular-nums mt-0.5">
                  {formatPace(avgPaceSecPerKm)} /km
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#14141A] border border-white/8">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400 flex items-center gap-1">
                  {currentHr ? (
                    <>
                      <Heart className="w-3 h-3 text-[#E10600]" /> Live HR
                    </>
                  ) : (
                    <>
                      <Flame className="w-3 h-3 text-orange-400" /> Calories
                    </>
                  )}
                </div>
                <div className="text-sm font-black font-mono tabular-nums mt-0.5">
                  {currentHr ? `${currentHr} bpm` : `${calories} kcal`}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#14141A] border border-white/8">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400 flex items-center gap-1">
                  <MapPin className="w-3 h-3 text-sky-400" /> Avg Speed
                </div>
                <div className="text-sm font-black font-mono tabular-nums mt-0.5">
                  {avgSpeedKmh.toFixed(1)} km/h
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#14141A] border border-white/8">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400 flex items-center gap-1">
                  <Mountain className="w-3 h-3 text-[#D4AF37]" /> Elev Gain
                </div>
                <div className="text-sm font-black font-mono tabular-nums mt-0.5">
                  +{elevationGainM}m
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#14141A] border border-white/8">
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400 flex items-center gap-1">
                  <Activity className="w-3 h-3 text-[var(--text-muted)] dark:text-neutral-400" /> Elapsed
                </div>
                <div className="text-sm font-black font-mono tabular-nums mt-0.5">
                  {formatDurationClock(elapsedSeconds)}
                </div>
              </div>
            </div>
          )}

          {/* Bottom Action Controls */}
          {gatePhase === "recording" ? (
            <div className="flex items-center gap-2.5">
              {!isPaused ? (
                <button
                  type="button"
                  onClick={handlePause}
                  className="flex-1 min-h-[52px] rounded-full bg-[#E10600] hover:bg-[#B80500] text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                >
                  <Pause className="w-5 h-5 fill-white" />
                  <span>Pause</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleResume}
                    className="flex-1 min-h-[52px] rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Play className="w-5 h-5 fill-white" />
                    <span>Resume</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmFinishOpen(true)}
                    className="flex-1 min-h-[52px] rounded-full bg-[#E10600] hover:bg-[#B80500] text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Flag className="w-5 h-5" />
                    <span>Finish</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDiscardOpen(true)}
                    aria-label="Discard session"
                    className="w-12 h-[52px] rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] border border-[var(--border)] dark:border-white/15 text-[var(--text-muted)] dark:text-neutral-300 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 py-1">
              <div className="text-center text-xs font-mono text-[var(--text-muted)] dark:text-neutral-400">
                {gatePhase === "acquiring_lock"
                  ? `Acquiring GPS${bestLockAccuracyM !== null ? ` (±${bestLockAccuracyM}m)` : ""} (${lockWaitSeconds}s)...`
                  : "Allow GPS access or switch to indoor workout above."}
              </div>
              {gatePhase === "acquiring_lock" && (
                <div className="flex items-center gap-2 w-full pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setGpsStatus(bestLockAccuracyM !== null && bestLockAccuracyM <= GPS_LOCK_ACCURACY_M ? "locked" : "weak");
                      startRecordingFromLock(undefined, { allowWeakGps: true });
                    }}
                    className="flex-1 min-h-[44px] rounded-xl bg-[#E10600] text-white text-xs font-black uppercase tracking-wider cursor-pointer active:scale-95"
                  >
                    Start Now {bestLockAccuracyM ? `(±${bestLockAccuracyM}m)` : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSwitchToIndoor()}
                    className="flex-1 min-h-[44px] rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.08] border border-[var(--border)] dark:border-white/15 text-xs font-black uppercase tracking-wider cursor-pointer"
                  >
                    Switch to Indoor
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* =================================================================
          GPS PERMISSION & LOCK SHEETS
         ================================================================= */}
      {gatePhase === "need_prompt" && (
        <div className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/15 p-6 space-y-4">
            <h3 className="text-lg font-black uppercase tracking-tight">
              Allow location to track your route
            </h3>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">
              ALEXFITNESSHUB needs high-accuracy GPS access to plot your outdoor {config.label.toLowerCase()} route, pace splits, and elevation climb.
            </p>
            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleRequestPermissionFromSheet()}
                className="w-full min-h-[48px] rounded-full bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                Allow Location
              </button>
              <button
                type="button"
                onClick={() => void handleSwitchToIndoor()}
                className="w-full min-h-[44px] rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] border border-[var(--border)] dark:border-white/15 text-[var(--text)] dark:text-white text-xs font-bold uppercase cursor-pointer"
              >
                Log indoor workout
              </button>
            </div>
          </div>
        </div>
      )}

      {gatePhase === "denied" && (
        <div className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-red-500/40 p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#E10600]">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h3 className="text-lg font-black uppercase tracking-tight text-[var(--text)] dark:text-white">
                  Enable Location Permission
                </h3>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider border ${
                permStateLabel === "granted"
                  ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/30"
                  : permStateLabel === "denied"
                    ? "bg-red-500/20 text-red-400 border-red-500/30"
                    : "bg-amber-500/20 text-amber-400 border-amber-500/30"
              }`}>
                State: {permStateLabel.toUpperCase()}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">{gpsDetail}</p>
            <div className="rounded-2xl bg-black/60 border border-[var(--border)] dark:border-white/10 p-4 space-y-3 text-[11px] text-neutral-300">
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-white text-xs">
                  <span className="w-2 h-2 rounded-full bg-[#E10600] shrink-0" />
                  Android Chrome Reset Steps:
                </div>
                <ol className="list-decimal list-inside pl-1 space-y-1 text-neutral-300 leading-relaxed">
                  <li>Tap the <strong>tune / padlock icon (🎛️ or 🔒)</strong> on the left side of the address bar.</li>
                  <li>Tap <strong>Permissions</strong> (or <strong>Site settings</strong>).</li>
                  <li>Under <strong>Location</strong>, select <strong>Allow</strong> and toggle <strong>Use precise location</strong> ON.</li>
                  <li>Tap <strong>&ldquo;I allowed it — check again&rdquo;</strong> below.</li>
                </ol>
              </div>

              <div className="border-t border-white/10 pt-2.5 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-white text-xs">
                  <span className="w-2 h-2 rounded-full bg-[#E10600] shrink-0" />
                  iPhone Safari Reset Steps:
                </div>
                <ol className="list-decimal list-inside pl-1 space-y-1 text-neutral-300 leading-relaxed">
                  <li>Open iOS <strong>Settings</strong> app.</li>
                  <li>Tap <strong>Privacy &amp; Security</strong> → <strong>Location Services</strong> (ensure toggle is ON).</li>
                  <li>Scroll down to <strong>Safari Websites</strong> → select <strong>While Using the App</strong> and switch <strong>Precise Location</strong> ON.</li>
                  <li><em>(If added to Home Screen)</em>: In iPhone Settings, scroll down to <strong>ALEXFITNESSHUB</strong> → <strong>Location</strong> → <strong>While Using</strong>.</li>
                  <li>Return to Safari and tap <strong>&ldquo;I allowed it — check again&rdquo;</strong> below.</li>
                </ol>
              </div>

              {isCapacitorNative() && (
                <div className="border-t border-white/10 pt-2.5 space-y-1 text-neutral-300">
                  <strong className="text-white">Installed App:</strong> Device Settings → Apps → ALEXFITNESSHUB → Permissions → Location → Allow.
                </div>
              )}
            </div>
            <div className="flex flex-col gap-2">
              {isEmbeddedIframe() && typeof window !== "undefined" && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] rounded-full bg-white text-black text-xs font-black uppercase flex items-center justify-center"
                >
                  Open in a new tab
                </a>
              )}
              {isCapacitorNative() && (
                <button
                  type="button"
                  onClick={() => void openNativeLocationSettings()}
                  className="w-full min-h-[44px] rounded-full bg-white text-black text-xs font-black uppercase cursor-pointer"
                >
                  Open App Settings
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleRequestPermissionFromSheet()}
                className="w-full min-h-[48px] rounded-full bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                I allowed it — check again
              </button>
              <button
                type="button"
                onClick={() => void handleSwitchToIndoor()}
                className="w-full min-h-[44px] rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] border border-[var(--border)] dark:border-white/15 text-[var(--text)] dark:text-white text-xs font-bold uppercase cursor-pointer"
              >
                Log indoor workout
              </button>
            </div>
          </div>
        </div>
      )}

      {gatePhase === "gps_off" && (
        <div className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-amber-500/40 p-6 space-y-4">
            <h3 className="text-lg font-black uppercase tracking-tight">
              Turn on device location (GPS)
            </h3>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">
              Your phone’s location toggle appears switched off. Enable GPS / Location in Quick Settings, then continue.
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setPermCheckTrigger((n) => n + 1)}
                className="w-full min-h-[48px] rounded-full bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                I turned it on
              </button>
              <button
                type="button"
                onClick={() => void handleSwitchToIndoor()}
                className="w-full min-h-[44px] rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] border border-[var(--border)] dark:border-white/15 text-[var(--text)] dark:text-white text-xs font-bold uppercase cursor-pointer"
              >
                Log indoor workout
              </button>
            </div>
          </div>
        </div>
      )}

      {gatePhase === "timeout" && (
        <div className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-amber-500/40 p-6 space-y-4">
            <h3 className="text-lg font-black uppercase tracking-tight">
              GPS Signal Timed Out
            </h3>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">
              {gpsDetail || "Could not obtain a GPS fix within 20 seconds. Move near a window or outdoors and retry, or log an indoor workout."}
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void handleRequestPermissionFromSheet()}
                className="w-full min-h-[48px] rounded-full bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                Try again
              </button>
              <button
                type="button"
                onClick={() => void handleSwitchToIndoor()}
                className="w-full min-h-[44px] rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] border border-[var(--border)] dark:border-white/15 text-[var(--text)] dark:text-white text-xs font-bold uppercase cursor-pointer"
              >
                Log indoor workout
              </button>
            </div>
          </div>
        </div>
      )}

      {gatePhase === "acquiring_lock" && (
        <div className="fixed top-[calc(env(safe-area-inset-top,0px)+112px)] inset-x-14 sm:inset-x-4 z-[125] flex justify-center pointer-events-none">
          <div className="w-full max-w-sm rounded-2xl bg-[#111116]/95 border border-[var(--border)] dark:border-white/15 p-4 backdrop-blur-xl shadow-2xl space-y-2.5 pointer-events-auto">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping shrink-0" />
                {permPrecision === "coarse" ||
                (bestLockAccuracyM !== null && bestLockAccuracyM > GPS_APPROX_WARN_ACCURACY_M)
                  ? "APPROXIMATE LOCATION"
                  : "ACQUIRING GPS"}
              </span>
              <span className="text-[11px] font-mono text-[var(--text-muted)] dark:text-neutral-400 shrink-0">
                {bestLockAccuracyM !== null ? `±${bestLockAccuracyM}m · ${lockWaitSeconds}s` : `${lockWaitSeconds}s`}
              </span>
            </div>
            <p className="text-[11px] text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">
              {permPrecision === "coarse" ||
              (bestLockAccuracyM !== null && bestLockAccuracyM > GPS_APPROX_WARN_ACCURACY_M)
                ? `Only approximate location is active${bestLockAccuracyM !== null ? ` (±${bestLockAccuracyM}m)` : ""}. Precise GPS is needed to trace your route cleanly.`
                : `Waiting for satellite accuracy ≤ ${GPS_LOCK_ACCURACY_M}m before starting your timer at 00:00.`}
            </p>
            {(permPrecision === "coarse" ||
              (bestLockAccuracyM !== null &&
                bestLockAccuracyM > GPS_APPROX_WARN_ACCURACY_M &&
                lockWaitSeconds >= GPS_APPROX_WARN_DELAY_SEC)) && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-2.5 text-[10px] text-amber-100 space-y-1 leading-relaxed">
                <div className="font-bold uppercase tracking-wider text-amber-300">
                  How to turn on Precise Location
                </div>
                {isCapacitorNative() ? (
                  <div>
                    Open Device Settings → Apps → ALEXFITNESSHUB → Permissions → Location → toggle{" "}
                    <strong>Use precise location</strong> ON, then tap Retry.
                  </div>
                ) : isIOSDevice() ? (
                  <div>
                    iPhone Settings → Privacy &amp; Security → Location Services → Safari Websites →
                    turn <strong>Precise Location</strong> ON, then reload or tap Retry.
                  </div>
                ) : (
                  <div>
                    Tap the <strong>🔒 / 🎛️</strong> icon in the address bar → Permissions → Location →
                    turn <strong>Use precise location</strong> ON, then tap Retry.
                  </div>
                )}
              </div>
            )}
            {(lockWaitSeconds >= GPS_LOCK_TIMEOUT_SEC || permPrecision === "coarse") && (
              <div className="flex flex-col gap-2 pt-1">
                {isCapacitorNative() && permPrecision === "coarse" && (
                  <button
                    type="button"
                    onClick={() => void openNativeLocationSettings()}
                    className="w-full min-h-[38px] rounded-full bg-amber-400 text-black text-xs font-black uppercase tracking-wider cursor-pointer"
                  >
                    Open App Settings (Enable Precise)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPermCheckTrigger((n) => n + 1)}
                  className="w-full min-h-[40px] rounded-full bg-white text-black text-xs font-black uppercase tracking-wider cursor-pointer"
                >
                  Retry Precise GPS
                </button>
                {bestLockAccuracyM !== null && bestLockAccuracyM <= GPS_START_ANYWAY_MAX_ACCURACY_M && (
                  <button
                    type="button"
                    onClick={() => startRecordingFromLock(undefined, { allowWeakGps: true })}
                    className="w-full min-h-[40px] rounded-full bg-[#E10600] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
                  >
                    Start anyway (±{bestLockAccuracyM}m)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleSwitchToIndoor()}
                  className="w-full min-h-[38px] rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] border border-[var(--border)] dark:border-white/15 text-[var(--text)] dark:text-white text-xs font-bold uppercase cursor-pointer"
                >
                  Log indoor workout
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================
          SETTINGS SHEET (AUTO-PAUSE + BLE HEART RATE)
         ================================================================= */}
      {settingsOpen && (
        <div className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/15 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black uppercase tracking-tight">Tracker Settings</h3>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="w-9 h-9 rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {config.usesGps && (
              <button
                type="button"
                onClick={() => {
                  setAutoPauseEnabled((v) => !v);
                  setAutoPaused(false);
                }}
                className="w-full p-3.5 rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10 flex items-center justify-between cursor-pointer"
              >
                <div className="text-left">
                  <div className="text-sm font-bold">Auto-Pause</div>
                  <div className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400">
                    Automatically pause when standing still
                  </div>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-black uppercase ${
                    autoPauseEnabled ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-neutral-400"
                  }`}
                >
                  {autoPauseEnabled ? "ON" : "OFF"}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleConnectBleHr()}
              className="w-full p-3.5 rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10 flex items-center justify-between cursor-pointer"
            >
              <div className="flex items-center gap-3 text-left">
                <Bluetooth className="w-5 h-5 text-[#E10600]" />
                <div>
                  <div className="text-sm font-bold">Bluetooth Heart Rate Sensor</div>
                  <div className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400">
                    {hrDeviceName
                      ? `Connected: ${hrDeviceName} (${currentHr ?? "--"} bpm)`
                      : "Pair physical chest strap or watch"}
                  </div>
                </div>
              </div>
              <span className="text-xs font-bold text-[#E10600]">
                {hrDeviceName ? "Disconnect" : "Pair"}
              </span>
            </button>

            {hrError && (
              <p className="text-xs text-red-400 font-medium">{hrError}</p>
            )}

            {import.meta.env.DEV && (
              <div className="pt-2 border-t border-[var(--border)] dark:border-white/10 space-y-2">
                <button
                  type="button"
                  onClick={() => setDiagOpen((v) => !v)}
                  className="w-full py-2 px-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] font-mono font-bold text-amber-300 text-left flex items-center justify-between cursor-pointer"
                >
                  <span>GPS Diagnostics (Dev Only)</span>
                  <span>{diagOpen ? "Hide" : "Show"}</span>
                </button>
                {diagOpen && (
                  <div className="rounded-xl bg-black/70 border border-[var(--border)] dark:border-white/10 p-3 text-[11px] font-mono text-neutral-300 space-y-1 max-h-56 overflow-y-auto">
                    <div>Browser: {typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 64) : "N/A"}</div>
                    <div>Geolocation API: {typeof navigator !== "undefined" && "geolocation" in navigator ? "Yes" : "No"}</div>
                    <div>Permission: {permStateLabel}</div>
                    <div>Location Service: {gatePhase === "gps_off" || gpsStatus === "unavailable" ? "Unavailable/Off" : "Available"}</div>
                    <div>Last Update: {diagSnapshot.lastFixTimeMs ? new Date(diagSnapshot.lastFixTimeMs).toLocaleTimeString() : "Never"}</div>
                    <div>Lat / Lng (private): {diagSnapshot.lat !== null && diagSnapshot.lng !== null ? `${diagSnapshot.lat.toFixed(6)}, ${diagSnapshot.lng.toFixed(6)}` : "None"}</div>
                    <div>Accuracy: {diagSnapshot.accuracyM !== null ? `±${Math.round(diagSnapshot.accuracyM)}m` : "N/A"}</div>
                    <div>Last Error: {diagSnapshot.lastErrorCode !== null ? `${diagSnapshot.lastErrorCode} ${diagSnapshot.lastErrorMessage || ""}` : "None"}</div>
                    <div>Connection: {typeof navigator !== "undefined" && navigator.onLine ? "Online" : "Offline"}</div>
                    <div>Iframe: {isEmbeddedIframe() ? "Yes" : "No"}</div>
                    <div>Secure Context: {typeof window !== "undefined" && window.isSecureContext ? "Yes" : "No"}</div>
                    <div>Filtered (stale/dup/invalid): {diagSnapshot.droppedStaleCount}/{diagSnapshot.droppedDuplicateCount}/{diagSnapshot.droppedInvalidCount}</div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================
          BACK BUTTON "KEEP RECORDING?" PROMPT
         ================================================================= */}
      {keepRecordingOpen && (
        <div className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/15 p-6 space-y-4">
            <h3 className="text-lg font-black uppercase tracking-tight">Keep recording?</h3>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">
              Your {config.label.toLowerCase()} session ({distanceKm.toFixed(2)} km ·{" "}
              {formatDurationClock(movingSeconds)}) is still active.
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setKeepRecordingOpen(false)}
                className="w-full min-h-[46px] rounded-full bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                Keep Recording
              </button>
              <button
                type="button"
                onClick={() => {
                  setKeepRecordingOpen(false);
                  setConfirmFinishOpen(true);
                }}
                className="w-full min-h-[44px] rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] border border-[var(--border)] dark:border-white/15 text-[var(--text)] dark:text-white text-xs font-bold uppercase cursor-pointer"
              >
                Finish &amp; Review
              </button>
              <button
                type="button"
                onClick={() => {
                  setKeepRecordingOpen(false);
                  setConfirmDiscardOpen(true);
                }}
                className="w-full min-h-[42px] rounded-full text-red-400 text-xs font-bold uppercase cursor-pointer"
              >
                Discard Session
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Finish Confirmation */}
      {confirmFinishOpen && (
        <div className="fixed inset-0 z-[135] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/15 p-6 space-y-4">
            <h3 className="text-lg font-black uppercase tracking-tight">
              Finish Cardio Session?
            </h3>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">
              You logged <strong className="text-white">{distanceKm.toFixed(2)} km</strong> in{" "}
              <strong className="text-white">{formatDurationClock(movingSeconds)}</strong>. Confirm to open the activity review &amp; save screen.
            </p>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmFinishOpen(false)}
                className="flex-1 min-h-[46px] rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] text-[var(--text)] dark:text-white text-xs font-bold uppercase cursor-pointer"
              >
                Keep Tracking
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmFinish()}
                className="flex-1 min-h-[46px] rounded-full bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase cursor-pointer"
              >
                Confirm Finish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Discard Guard */}
      {confirmDiscardOpen && (
        <div className="fixed inset-0 z-[135] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/15 p-6 space-y-4">
            <h3 className="text-lg font-black uppercase tracking-tight text-red-400">
              Discard Active Session?
            </h3>
            <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">
              This will permanently discard the current unsaved recording ({distanceKm.toFixed(2)} km).
            </p>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDiscardOpen(false)}
                className="flex-1 min-h-[46px] rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] text-[var(--text)] dark:text-white text-xs font-bold uppercase cursor-pointer"
              >
                Resume Tracking
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDiscard()}
                className="flex-1 min-h-[46px] rounded-full bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase cursor-pointer"
              >
                Discard Session
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
