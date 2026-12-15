import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  ChevronDown,
  ChevronUp,
  Flag,
  Flame,
  Gauge,
  Heart,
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
  GpsRoutePoint,
  GpsSignalStatus
} from "../../types/cardio";
import {
  computeCaloriesBurned,
  computePaceAndSpeed,
  evaluateGpsStep,
  formatDurationClock,
  formatPace,
  getActivityConfig
} from "../../utils/cardioAnalytics";
import {
  connectBluetoothHeartRateMonitor,
  GpsTrackingHandle,
  openNativeLocationSettings,
  requestLocationPermission,
  saveActiveCardioDraft,
  saveCompletionCardioDraft,
  startRealtimeGpsTracking
} from "../../platform/nativeLocation";
import { setWorkoutFocusActive, setCardioLiveActive } from "../../utils/workoutFocusSignal";
import CardioRouteMap from "./CardioRouteMap";

interface LiveCardioTrackerModalProps {
  uid?: string | null;
  userWeightKg?: number;
  initialActivityType: CardioActivityType;
  initialDraft?: CardioActivityDraft | null;
  onFinishSession: (completionDraft: CardioCompletionDraft) => void;
  onDiscard: () => void;
}

export default function LiveCardioTrackerModal({
  uid,
  userWeightKg = 72,
  initialActivityType,
  initialDraft,
  onFinishSession,
  onDiscard
}: LiveCardioTrackerModalProps) {
  const actType = initialDraft?.activityType || initialActivityType;
  const config = getActivityConfig(actType);

  const [sessionId] = useState<string>(
    () => initialDraft?.id || `cardio_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  );
  const [startedAt] = useState<number>(() => initialDraft?.startedAt || Date.now());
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

  const [movingSeconds, setMovingSeconds] = useState<number>(() =>
    Math.floor((initialDraft?.accumulatedMovingMs || 0) / 1000)
  );
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(() =>
    Math.max(0, Math.floor((Date.now() - (initialDraft?.startedAt || Date.now())) / 1000))
  );

  const [gpsStatus, setGpsStatus] = useState<GpsSignalStatus>(
    config.usesGps ? "acquiring" : "idle"
  );
  const [gpsDetail, setGpsDetail] = useState<string>(
    config.usesGps ? "Initializing GPS receiver..." : "Indoor / Calibrated Timing Mode"
  );

  const [statsExpanded, setStatsExpanded] = useState<boolean>(true);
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
  const baselineAltRef = useRef<number | null>(null);
  const pointsRef = useRef<GpsRoutePoint[]>(points);
  pointsRef.current = points;
  const currentHrRef = useRef<number | null>(currentHr);
  currentHrRef.current = currentHr;

  // Hide mobile bottom nav and Tawk chat bubble while fullscreen live tracking is mounted
  useEffect(() => {
    setWorkoutFocusActive(true);
    setCardioLiveActive(true);
    return () => {
      setWorkoutFocusActive(false);
      setCardioLiveActive(false);
    };
  }, []);

  // Clock tick (1Hz)
  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
      if (!isPaused && !autoPaused) {
        setMovingSeconds((prev) => prev + 1);
      }
      // Check auto-pause inactivity (> 7s stationary when auto-pause enabled on outdoor GPS)
      if (
        config.usesGps &&
        autoPauseEnabled &&
        !isPaused &&
        pointsRef.current.length >= 2 &&
        Date.now() - lastMotionTimeRef.current > 7500
      ) {
        setAutoPaused(true);
        setCurrentSpeedKmh(0);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [startedAt, isPaused, autoPaused, autoPauseEnabled, config.usesGps]);

  // Real GPS listener for outdoor activities
  useEffect(() => {
    if (!config.usesGps) return;
    let active = true;

    const bootGps = async () => {
      const perm = await requestLocationPermission();
      if (!active) return;
      if (!perm.granted) {
        setGpsStatus("denied");
        setGpsDetail(perm.message || "Location permission required.");
        return;
      }

      trackerHandleRef.current = await startRealtimeGpsTracking({
        onStatus: (status, detail) => {
          if (!active) return;
          setGpsStatus(status);
          if (detail) setGpsDetail(detail);
        },
        onPoint: (incoming) => {
          if (!active) return;
          const prevPoint =
            pointsRef.current.length > 0
              ? pointsRef.current[pointsRef.current.length - 1]
              : null;

          const hrAttached: GpsRoutePoint = {
            ...incoming,
            ...(currentHrRef.current ? { hr: currentHrRef.current } : {}),
            ...(isPaused ? { paused: true } : {})
          };

          if (isPaused) {
            return;
          }

          const step = evaluateGpsStep(prevPoint, hrAttached, actType);
          if (!step.accepted) {
            return;
          }

          if (step.isMoving) {
            lastMotionTimeRef.current = Date.now();
            setAutoPaused(false);
          }

          setCurrentSpeedKmh(step.instantSpeedKmh);
          if (step.instantSpeedKmh > maxSpeedKmh && step.deltaMeters >= 3) {
            setMaxSpeedKmh(step.instantSpeedKmh);
          }

          if (step.deltaMeters > 0) {
            setDistanceKm((prev) => Number((prev + step.deltaMeters / 1000).toFixed(4)));
          }

          if (typeof incoming.alt === "number" && Number.isFinite(incoming.alt)) {
            if (baselineAltRef.current === null) {
              baselineAltRef.current = incoming.alt;
            } else {
              const diff = incoming.alt - baselineAltRef.current;
              if (diff >= 2.2) {
                setElevationGainM((e) => Math.round(e + diff));
                baselineAltRef.current = incoming.alt;
              } else if (diff <= -2.2) {
                baselineAltRef.current = incoming.alt;
              }
            }
          }

          setPoints((prev) => [...prev, hrAttached]);
        }
      });
    };

    void bootGps();

    return () => {
      active = false;
      void trackerHandleRef.current?.stop();
      trackerHandleRef.current = null;
    };
  }, [actType, config.usesGps, isPaused]);

  // Continuous local draft persistence so accidental browser/app close never loses workout progress
  useEffect(() => {
    const draft: CardioActivityDraft = {
      id: sessionId,
      activityType: actType,
      startedAt,
      accumulatedMovingMs: movingSeconds * 1000,
      lastTickMs: Date.now(),
      isPaused,
      autoPaused,
      autoPauseEnabled,
      points,
      distanceKm,
      elevationGainM,
      maxSpeedKmh,
      manualDistanceKm: config.usesGps ? undefined : distanceKm,
      heartRateSamples: hrSamples
    };
    saveActiveCardioDraft(uid, draft);
  }, [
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
    config.usesGps
  ]);

  // Cleanup BLE on unmount
  useEffect(() => {
    return () => {
      bleRef.current?.disconnect();
    };
  }, []);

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
    if (currentSpeedKmh <= 0.6) return 0;
    return Math.round(3600 / currentSpeedKmh);
  }, [currentSpeedKmh]);

  const calories = useMemo(
    () => computeCaloriesBurned(actType, movingSeconds, userWeightKg),
    [actType, movingSeconds, userWeightKg]
  );

  const handleConfirmFinish = async () => {
    await trackerHandleRef.current?.stop();
    bleRef.current?.disconnect();
    saveActiveCardioDraft(uid, null);

    const hasHeartRate = hrSamples.length > 0;
    const heartRateAvg = hasHeartRate
      ? Math.round(hrSamples.reduce((a, b) => a + b, 0) / hrSamples.length)
      : undefined;
    const heartRateMax = hasHeartRate ? Math.max(...hrSamples) : undefined;

    const completion: CardioCompletionDraft = {
      id: sessionId,
      activityType: actType,
      startTimeIso: new Date(startedAt).toISOString(),
      endTimeIso: new Date().toISOString(),
      movingTimeSec: Math.max(1, movingSeconds),
      elapsedTimeSec: Math.max(1, elapsedSeconds),
      distanceKm: Number(distanceKm.toFixed(2)),
      elevationGainM,
      maxSpeedKmh,
      points,
      heartRateAvg,
      heartRateMax,
      hasHeartRate,
      isManualOrIndoor: !config.usesGps
    };
    saveCompletionCardioDraft(uid, completion);
    onFinishSession(completion);
  };

  const handleConfirmDiscard = async () => {
    await trackerHandleRef.current?.stop();
    bleRef.current?.disconnect();
    saveActiveCardioDraft(uid, null);
    onDiscard();
  };

  const signalBadgeColor =
    gpsStatus === "locked" || gpsStatus === "background_active"
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
      : gpsStatus === "denied" || gpsStatus === "unavailable"
      ? "bg-red-500/20 text-red-300 border-red-500/40"
      : "bg-amber-500/20 text-amber-300 border-amber-500/40";

  return (
    <div className="fixed inset-0 z-[120] bg-[#070709] text-white flex flex-col overflow-hidden">
      {/* Top Telemetry Bar */}
      <header className="px-4 sm:px-6 pt-3 pb-3 border-b border-neutral-800 bg-[#0A0A0C]/95 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center font-black text-white shadow-sm"
            style={{ backgroundColor: config.accentHex }}
          >
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-black uppercase tracking-wider">{config.label}</div>
            <div className="text-[10px] font-mono text-neutral-400">
              {isPaused
                ? "PAUSED"
                : autoPaused
                ? "AUTO-PAUSED (STATIONARY)"
                : "LIVE SESSION RECORDING"}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* GPS Status Pill */}
          <div
            className={`px-2.5 py-1 rounded-lg border text-[10px] font-mono font-bold uppercase flex items-center gap-1.5 ${signalBadgeColor}`}
            title={gpsDetail}
          >
            <Signal className="w-3.5 h-3.5" />
            <span>
              {!config.usesGps
                ? "Indoor Mode"
                : gpsStatus === "locked"
                ? "GPS Locked"
                : gpsStatus === "background_active"
                ? "GPS BG Active"
                : gpsStatus === "denied"
                ? "GPS Denied"
                : gpsStatus === "weak"
                ? "GPS Weak"
                : "Acquiring GPS"}
            </span>
          </div>

          {/* Optional BLE HR Strap Connect */}
          <button
            type="button"
            onClick={handleConnectBleHr}
            className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-[10px] font-mono font-bold uppercase flex items-center gap-1 cursor-pointer ${
              hrDeviceName
                ? "bg-[#E10600]/20 border-[#E10600] text-white"
                : "bg-neutral-900 border-neutral-700 text-neutral-300 hover:border-neutral-500"
            }`}
            title="Pair external Bluetooth Heart Rate Monitor"
          >
            <Bluetooth className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {hrDeviceName ? `${currentHr ?? "--"} BPM` : "HR Sensor"}
            </span>
          </button>

          {/* Auto-Pause Toggle (outdoor GPS) */}
          {config.usesGps && (
            <button
              type="button"
              onClick={() => {
                setAutoPauseEnabled((v) => !v);
                setAutoPaused(false);
              }}
              aria-pressed={autoPauseEnabled}
              className={`min-h-[36px] px-2.5 py-1 rounded-lg border text-[10px] font-mono font-bold uppercase flex items-center gap-1 cursor-pointer ${
                autoPauseEnabled
                  ? "bg-emerald-950/60 border-emerald-500/40 text-emerald-300"
                  : "bg-neutral-900 border-neutral-700 text-neutral-400"
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Auto-Pause {autoPauseEnabled ? "ON" : "OFF"}</span>
            </button>
          )}
        </div>
      </header>

      {/* Permission / BLE Banner */}
      {(gpsStatus === "denied" || hrError) && (
        <div className="px-4 py-2 bg-red-950/70 border-b border-red-500/40 text-xs text-red-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-[#E10600]" />
            <span>{hrError || gpsDetail}</span>
          </div>
          {gpsStatus === "denied" && (
            <button
              type="button"
              onClick={() => void openNativeLocationSettings()}
              className="px-2.5 py-1 rounded-lg bg-[#E10600] text-white text-[11px] font-bold cursor-pointer shrink-0"
            >
              Settings
            </button>
          )}
        </div>
      )}

      {/* Main Map or Indoor Surface */}
      <div className="flex-1 min-h-0 flex flex-col overflow-y-auto">
        {config.usesGps ? (
          <div className="flex-1 min-h-[220px] p-3 sm:p-4">
            <CardioRouteMap
              points={points}
              liveTracking={!isPaused && !autoPaused}
              heightClassName="h-full min-h-[220px]"
              showSplitsPins
              darkTileStyle
            />
          </div>
        ) : (
          <div className="flex-1 min-h-[200px] p-4 flex items-center justify-center">
            <div className="w-full max-w-lg rounded-3xl bg-[#111114] border border-neutral-800 p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono uppercase font-bold text-neutral-400">
                  Indoor Telemetry Input
                </span>
                <span className="text-xs font-mono font-bold text-[#E10600]">
                  {config.label}
                </span>
              </div>
              <p className="text-xs text-neutral-400">
                Adjust covered distance anytime during or after your indoor session (treadmill, spin bike, or cardio machine readout).
              </p>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDistanceKm((d) => Math.max(0, Number((d - 0.25).toFixed(2))))}
                  className="min-h-[44px] px-4 rounded-xl bg-neutral-900 border border-neutral-700 font-mono font-black text-lg cursor-pointer"
                >
                  -0.25
                </button>
                <div className="flex-1 text-center">
                  <div className="text-3xl font-black font-mono tabular-nums">
                    {distanceKm.toFixed(2)}
                  </div>
                  <div className="text-[10px] font-mono uppercase text-neutral-400">
                    Kilometers Logged
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDistanceKm((d) => Number((d + 0.25).toFixed(2)))}
                  className="min-h-[44px] px-4 rounded-xl bg-neutral-900 border border-neutral-700 font-mono font-black text-lg cursor-pointer"
                >
                  +0.25
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Collapsible Live Stats Panel */}
        <section className="bg-[#0D0D10] border-t border-neutral-800 px-4 sm:px-6 pt-3 pb-4 shrink-0">
          <div className="max-w-4xl mx-auto space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-baseline gap-2">
                <span className="text-4xl sm:text-5xl font-black font-mono tabular-nums tracking-tight text-white">
                  {distanceKm.toFixed(2)}
                </span>
                <span className="text-xs font-mono font-bold uppercase text-[#E10600]">KM</span>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-right">
                  <div className="text-[10px] font-mono uppercase text-neutral-400">
                    Moving Time
                  </div>
                  <div className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-emerald-400">
                    {formatDurationClock(movingSeconds)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStatsExpanded((s) => !s)}
                  aria-label={statsExpanded ? "Collapse telemetry stats" : "Expand telemetry stats"}
                  className="w-10 h-10 rounded-xl bg-neutral-900 border border-neutral-700 flex items-center justify-center text-neutral-300 cursor-pointer"
                >
                  {statsExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {statsExpanded && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 pt-1">
                <div className="p-2.5 rounded-xl bg-[#141418] border border-neutral-800">
                  <div className="text-[10px] font-mono uppercase text-neutral-400 flex items-center gap-1">
                    <Gauge className="w-3 h-3 text-[#E10600]" /> Cur Pace
                  </div>
                  <div className="text-base sm:text-lg font-black font-mono tabular-nums mt-0.5">
                    {formatPace(currentPaceSecPerKm)}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-[#141418] border border-neutral-800">
                  <div className="text-[10px] font-mono uppercase text-neutral-400 flex items-center gap-1">
                    <Timer className="w-3 h-3 text-emerald-400" /> Avg Pace
                  </div>
                  <div className="text-base sm:text-lg font-black font-mono tabular-nums mt-0.5">
                    {formatPace(avgPaceSecPerKm)}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-[#141418] border border-neutral-800">
                  <div className="text-[10px] font-mono uppercase text-neutral-400 flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-sky-400" /> Cur Speed
                  </div>
                  <div className="text-base sm:text-lg font-black font-mono tabular-nums mt-0.5">
                    {currentSpeedKmh.toFixed(1)} <span className="text-[10px] text-neutral-400">km/h</span>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-[#141418] border border-neutral-800">
                  <div className="text-[10px] font-mono uppercase text-neutral-400">Avg Speed</div>
                  <div className="text-base sm:text-lg font-black font-mono tabular-nums mt-0.5">
                    {avgSpeedKmh.toFixed(1)} <span className="text-[10px] text-neutral-400">km/h</span>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-[#141418] border border-neutral-800">
                  <div className="text-[10px] font-mono uppercase text-neutral-400 flex items-center gap-1">
                    <Flame className="w-3 h-3 text-orange-400" /> Calories
                  </div>
                  <div className="text-base sm:text-lg font-black font-mono tabular-nums mt-0.5">
                    {calories}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-[#141418] border border-neutral-800">
                  <div className="text-[10px] font-mono uppercase text-neutral-400 flex items-center gap-1">
                    {currentHr ? (
                      <>
                        <Heart className="w-3 h-3 text-[#E10600]" /> Live HR
                      </>
                    ) : (
                      <>
                        <Mountain className="w-3 h-3 text-[#D4AF37]" /> Elev Gain
                      </>
                    )}
                  </div>
                  <div className="text-base sm:text-lg font-black font-mono tabular-nums mt-0.5">
                    {currentHr ? `${currentHr} bpm` : `+${elevationGainM}m`}
                  </div>
                </div>
              </div>
            )}

            {/* Primary Controls (Pause / Resume / Finish) */}
            <div className="flex items-center gap-3 pt-2">
              {!isPaused ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsPaused(true);
                    setCurrentSpeedKmh(0);
                  }}
                  className="flex-1 min-h-[52px] rounded-2xl bg-[#D4AF37] hover:bg-[#E7C655] text-black font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Pause className="w-5 h-5 fill-current" />
                  <span>Pause</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIsPaused(false);
                    setAutoPaused(false);
                    lastMotionTimeRef.current = Date.now();
                  }}
                  className="flex-1 min-h-[52px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Play className="w-5 h-5 fill-white" />
                  <span>Resume</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setConfirmFinishOpen(true)}
                className="flex-1 min-h-[52px] rounded-2xl bg-[#E10600] hover:bg-[#B80500] text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                <Flag className="w-5 h-5" />
                <span>Finish Activity</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmDiscardOpen(true)}
                aria-label="Discard session"
                className="min-h-[52px] px-4 rounded-2xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Accidental Termination Guard — Finish Confirmation */}
      {confirmFinishOpen && (
        <div className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#141418] border border-neutral-700 p-6 space-y-4">
            <h3 className="text-lg font-black uppercase tracking-tight">
              Finish Cardio Session?
            </h3>
            <p className="text-xs text-neutral-300 leading-relaxed">
              You have logged <strong className="text-white">{distanceKm.toFixed(2)} km</strong> in{" "}
              <strong className="text-white">{formatDurationClock(movingSeconds)}</strong>. Confirm to open the activity review &amp; save screen.
            </p>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmFinishOpen(false)}
                className="flex-1 min-h-[46px] rounded-xl bg-neutral-800 text-white text-xs font-bold uppercase cursor-pointer"
              >
                Keep Tracking
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmFinish()}
                className="flex-1 min-h-[46px] rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase cursor-pointer"
              >
                Confirm Finish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Discard Guard */}
      {confirmDiscardOpen && (
        <div className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#141418] border border-neutral-700 p-6 space-y-4">
            <h3 className="text-lg font-black uppercase tracking-tight text-red-400">
              Discard Active Session?
            </h3>
            <p className="text-xs text-neutral-300 leading-relaxed">
              This will permanently discard the current unsaved recording ({distanceKm.toFixed(2)} km).
            </p>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDiscardOpen(false)}
                className="flex-1 min-h-[46px] rounded-xl bg-neutral-800 text-white text-xs font-bold uppercase cursor-pointer"
              >
                Resume Tracking
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDiscard()}
                className="flex-1 min-h-[46px] rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase cursor-pointer"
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
