/// <reference types="@types/google.maps" />
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
import { Compass, Layers, LocateFixed, Minus, Plus } from "lucide-react";
import { haversineDistanceMeters } from "../../utils/cardioAnalytics";

interface CardioRouteMapProps {
  points: Array<{ lat: number; lng: number; heading?: number | null; accuracy?: number | null }>;
  liveTracking?: boolean;
  accuracyM?: number | null;
  heightClassName?: string;
  showSplitsPins?: boolean;
  darkTileStyle?: boolean;
  lowDataMode?: boolean;
  onToggleLowDataMode?: () => void;
  className?: string;
  showControls?: boolean;
  showAttribution?: boolean;
  recenterSignal?: number;
  headingUp?: boolean;
  tileUrlTemplate?: string;
  mapboxToken?: string;
  onToggleHeadingUp?: () => void;
  onToggleDarkTileStyle?: () => void;
}

type ValidPoint = { lat: number; lng: number; heading?: number | null; accuracy?: number | null };

const GMP_ATTRIBUTION_IDS = ["gmp_mcp_codeassist_v1_aistudio"];

function getGoogleMapsApiKey(): string {
  return typeof import.meta !== "undefined"
    ? String((import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || "").trim()
    : "";
}

interface GoogleMapOverlaysProps {
  validPoints: ValidPoint[];
  liveTracking: boolean;
  accuracyM: number | null;
  headingUp: boolean;
  latestHeading: number;
  recenterKey: number;
  isTabVisible: boolean;
  zoomCommand: { delta: number; seq: number } | null;
  onZoomChange: (zoom: number) => void;
}

function GoogleRouteOverlays({
  validPoints,
  liveTracking,
  accuracyM,
  headingUp,
  latestHeading,
  recenterKey,
  isTabVisible,
  zoomCommand,
  onZoomChange,
}: GoogleMapOverlaysProps) {
  const map = useMap();
  const mapsLib = useMapsLibrary("maps");
  const coreLib = useMapsLibrary("core");

  const glowPolylineRef = useRef<google.maps.Polyline | null>(null);
  const routePolylineRef = useRef<google.maps.Polyline | null>(null);
  const accuracyCircleRef = useRef<google.maps.Circle | null>(null);
  const userInteractedRef = useRef(false);
  const lastFitKeyRef = useRef("");
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;

  const path = useMemo(
    () => validPoints.map((pt) => ({ lat: pt.lat, lng: pt.lng })),
    [validPoints]
  );

  // Track zoom changes & detect manual user pan/drag so camera isn't fought during live tracking
  useEffect(() => {
    if (!map) return;
    const zoomListener = map.addListener("zoom_changed", () => {
      const z = map.getZoom();
      if (typeof z === "number" && Number.isFinite(z)) {
        onZoomChangeRef.current(Math.round(z));
      }
    });
    const dragListener = map.addListener("dragstart", () => {
      userInteractedRef.current = true;
    });
    return () => {
      zoomListener.remove();
      dragListener.remove();
    };
  }, [map]);

  // Reset manual pan override when user clicks Recenter or recenterSignal increments
  useEffect(() => {
    userInteractedRef.current = false;
    lastFitKeyRef.current = "";
  }, [recenterKey]);

  // Respond to custom Zoom In / Zoom Out buttons
  useEffect(() => {
    if (!map || !zoomCommand) return;
    const currentZoom = map.getZoom() ?? 16;
    map.setZoom(Math.min(20, Math.max(3, currentZoom + zoomCommand.delta)));
  }, [map, zoomCommand]);

  // Sync heading-up rotation if supported by vector map
  useEffect(() => {
    if (!map || !isTabVisible) return;
    try {
      if (headingUp && Number.isFinite(latestHeading)) {
        map.setHeading(latestHeading);
      } else {
        map.setHeading(0);
      }
    } catch {
      // Raster fallback maps ignore heading rotation safely
    }
  }, [map, headingUp, latestHeading, isTabVisible]);

  // Imperatively manage glowing route Polylines & live accuracy Circle via refs
  useEffect(() => {
    if (!map || !mapsLib || !isTabVisible) return;

    if (!glowPolylineRef.current) {
      glowPolylineRef.current = new mapsLib.Polyline({
        strokeColor: "#E10600",
        strokeOpacity: 0.28,
        strokeWeight: 11,
        geodesic: true,
        clickable: false,
        map,
      });
    } else {
      glowPolylineRef.current.setMap(map);
    }

    if (!routePolylineRef.current) {
      routePolylineRef.current = new mapsLib.Polyline({
        strokeColor: "#E10600",
        strokeOpacity: 1,
        strokeWeight: 4.5,
        geodesic: true,
        clickable: false,
        map,
      });
    } else {
      routePolylineRef.current.setMap(map);
    }

    glowPolylineRef.current.setPath(path.length >= 2 ? path : []);
    routePolylineRef.current.setPath(path.length >= 2 ? path : []);

    const lastPt = validPoints[validPoints.length - 1];
    const effectiveAccM =
      typeof accuracyM === "number" && Number.isFinite(accuracyM) && accuracyM > 0
        ? accuracyM
        : typeof lastPt?.accuracy === "number" && Number.isFinite(lastPt.accuracy) && lastPt.accuracy > 0
          ? lastPt.accuracy
          : 0;

    if (liveTracking && lastPt && effectiveAccM > 0) {
      if (!accuracyCircleRef.current) {
        accuracyCircleRef.current = new mapsLib.Circle({
          strokeColor: "#3B82F6",
          strokeOpacity: 0.45,
          strokeWeight: 1.5,
          fillColor: "#2563EB",
          fillOpacity: 0.14,
          clickable: false,
          map,
        });
      }
      accuracyCircleRef.current.setMap(map);
      accuracyCircleRef.current.setCenter({ lat: lastPt.lat, lng: lastPt.lng });
      accuracyCircleRef.current.setRadius(effectiveAccM);
    } else if (accuracyCircleRef.current) {
      accuracyCircleRef.current.setMap(null);
    }
  }, [map, mapsLib, path, validPoints, liveTracking, accuracyM, isTabVisible]);

  // Clean up imperative overlays only on unmount
  useEffect(() => {
    return () => {
      glowPolylineRef.current?.setMap(null);
      glowPolylineRef.current = null;
      routePolylineRef.current?.setMap(null);
      routePolylineRef.current = null;
      accuracyCircleRef.current?.setMap(null);
      accuracyCircleRef.current = null;
    };
  }, []);

  // Fit bounds on initial route load, explicit recenter, or follow latest live point
  const firstPt = validPoints[0];
  const lastPt = validPoints[validPoints.length - 1];
  const fitSignature = firstPt && lastPt
    ? `${validPoints.length}:${firstPt.lat.toFixed(5)},${firstPt.lng.toFixed(5)}:${lastPt.lat.toFixed(5)},${lastPt.lng.toFixed(5)}:${recenterKey}`
    : "";

  useEffect(() => {
    if (!map || !coreLib || !firstPt || !lastPt || !fitSignature || !isTabVisible) return;
    if (userInteractedRef.current && liveTracking) return;
    if (lastFitKeyRef.current === fitSignature) return;
    lastFitKeyRef.current = fitSignature;

    if (validPoints.length === 1) {
      map.panTo({ lat: firstPt.lat, lng: firstPt.lng });
      map.setZoom(17);
      return;
    }

    if (liveTracking && userInteractedRef.current === false) {
      map.panTo({ lat: lastPt.lat, lng: lastPt.lng });
      if ((map.getZoom() ?? 0) < 15) {
        map.setZoom(17);
      }
      return;
    }

    const bounds = new coreLib.LatLngBounds();
    for (const pt of validPoints) {
      bounds.extend({ lat: pt.lat, lng: pt.lng });
    }
    map.fitBounds(bounds, { top: 44, right: 56, bottom: 44, left: 44 });
  }, [map, coreLib, firstPt, lastPt, validPoints, liveTracking, fitSignature, isTabVisible]);

  return null;
}

function SvgRoutePlot({
  validPoints,
  kmPins,
  liveTracking,
}: {
  validPoints: ValidPoint[];
  kmPins: Array<{ km: number; lat: number; lng: number }>;
  liveTracking: boolean;
}) {
  const projected = useMemo(() => {
    if (validPoints.length === 0) return null;
    const W = 400;
    const H = 260;
    const pad = 28;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const p of validPoints) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }
    const spanLat = Math.max(0.0004, maxLat - minLat);
    const spanLng = Math.max(0.0004, maxLng - minLng);
    const scale = Math.min((W - pad * 2) / spanLng, (H - pad * 2) / spanLat);
    const offsetX = (W - spanLng * scale) / 2;
    const offsetY = (H - spanLat * scale) / 2;

    const toXY = (lat: number, lng: number) => ({
      x: Number((offsetX + (lng - minLng) * scale).toFixed(1)),
      y: Number((H - (offsetY + (lat - minLat) * scale)).toFixed(1)),
    });

    const coords = validPoints.map((p) => toXY(p.lat, p.lng));
    const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(" ");
    const pins = kmPins.map((pin) => ({ km: pin.km, ...toXY(pin.lat, pin.lng) }));

    return {
      W,
      H,
      polylinePoints,
      start: coords[0],
      end: coords[coords.length - 1],
      pins,
    };
  }, [validPoints, kmPins]);

  if (!projected) return null;

  return (
    <svg
      viewBox={`0 0 ${projected.W} ${projected.H}`}
      preserveAspectRatio="xMidYMid meet"
      className="absolute inset-0 w-full h-full pointer-events-none"
      aria-label="Live GPS route preview"
    >
      {projected.polylinePoints && validPoints.length >= 2 && (
        <>
          <polyline
            fill="none"
            stroke="#E10600"
            strokeOpacity="0.28"
            strokeWidth="10"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={projected.polylinePoints}
          />
          <polyline
            fill="none"
            stroke="#E10600"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={projected.polylinePoints}
          />
        </>
      )}
      {projected.pins.map((pin) => (
        <g key={`svg-km-${pin.km}`} transform={`translate(${pin.x}, ${pin.y})`}>
          <circle r="8" fill="#0A0A0A" stroke="#FFFFFF" strokeWidth="1.5" />
          <text
            textAnchor="middle"
            dominantBaseline="central"
            fill="#FFFFFF"
            fontSize="8"
            fontWeight="700"
            fontFamily="monospace"
          >
            {pin.km}
          </text>
        </g>
      ))}
      <circle cx={projected.start.x} cy={projected.start.y} r="6" fill="#10B981" stroke="#FFFFFF" strokeWidth="2" />
      <circle
        cx={projected.end.x}
        cy={projected.end.y}
        r={liveTracking ? 7 : 6}
        fill={liveTracking ? "#2563EB" : "#E10600"}
        stroke="#FFFFFF"
        strokeWidth="2"
      />
    </svg>
  );
}

export default function CardioRouteMap({
  points,
  liveTracking = false,
  accuracyM = null,
  heightClassName = "h-72 sm:h-96",
  showSplitsPins = true,
  darkTileStyle = true,
  lowDataMode = false,
  onToggleLowDataMode,
  className = "",
  showControls = true,
  showAttribution = true,
  recenterSignal,
  headingUp: controlledHeadingUp,
  onToggleHeadingUp,
  onToggleDarkTileStyle,
}: CardioRouteMapProps) {
  const googleMapsApiKey = getGoogleMapsApiKey();
  const [internalHeadingUp, setInternalHeadingUp] = useState(false);
  const [internalDarkStyle, setInternalDarkStyle] = useState(darkTileStyle);
  const [forceInteractiveMap, setForceInteractiveMap] = useState(false);
  const [deviceCompassDeg, setDeviceCompassDeg] = useState<number | null>(null);
  const [currentZoom, setCurrentZoom] = useState(17);
  const [recenterKey, setRecenterKey] = useState(0);
  const [zoomCommand, setZoomCommand] = useState<{ delta: number; seq: number } | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [isTabVisible, setIsTabVisible] = useState(() =>
    typeof document !== "undefined" ? !document.hidden : true
  );
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const headingUp = controlledHeadingUp ?? internalHeadingUp;
  const useDarkTiles = onToggleDarkTileStyle ? darkTileStyle : internalDarkStyle;
  const effectiveLowData = lowDataMode && !forceInteractiveMap;

  useEffect(() => {
    setInternalDarkStyle(darkTileStyle);
  }, [darkTileStyle]);

  useEffect(() => {
    if (!lowDataMode) {
      setForceInteractiveMap(false);
    }
  }, [lowDataMode]);

  useEffect(() => {
    if (recenterSignal === undefined) return;
    setRecenterKey((k) => k + 1);
  }, [recenterSignal]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleQuota = () => setQuotaExceeded(true);
    const handleVis = () => setIsTabVisible(!document.hidden);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("gmp-quota-exceeded", handleQuota);
    document.addEventListener("visibilitychange", handleVis);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("gmp-quota-exceeded", handleQuota);
      document.removeEventListener("visibilitychange", handleVis);
    };
  }, []);

  // Device compass listener for real North indicator & Heading-Up mode (paused when hidden)
  useEffect(() => {
    if ((!headingUp && !liveTracking) || !isTabVisible || effectiveLowData || typeof window === "undefined") return;
    const handleOrientation = (ev: Event) => {
      const devEv = ev as DeviceOrientationEvent & { webkitCompassHeading?: number };
      if (typeof devEv.webkitCompassHeading === "number" && Number.isFinite(devEv.webkitCompassHeading)) {
        setDeviceCompassDeg(devEv.webkitCompassHeading);
        return;
      }
      if (typeof devEv.alpha === "number" && Number.isFinite(devEv.alpha)) {
        setDeviceCompassDeg((360 - devEv.alpha) % 360);
      }
    };
    window.addEventListener("deviceorientationabsolute", handleOrientation as EventListener, true);
    window.addEventListener("deviceorientation", handleOrientation as EventListener, true);
    return () => {
      window.removeEventListener("deviceorientationabsolute", handleOrientation as EventListener, true);
      window.removeEventListener("deviceorientation", handleOrientation as EventListener, true);
    };
  }, [headingUp, liveTracking, isTabVisible, effectiveLowData]);

  const validPoints = useMemo<ValidPoint[]>(
    () =>
      (points || []).filter(
        (p) =>
          typeof p?.lat === "number" &&
          typeof p?.lng === "number" &&
          Number.isFinite(p.lat) &&
          Number.isFinite(p.lng) &&
          Math.abs(p.lat) <= 90 &&
          Math.abs(p.lng) <= 180
      ),
    [points]
  );

  const hasRoute = validPoints.length > 0;
  const startPoint = validPoints[0] || null;
  const endPoint = validPoints[validPoints.length - 1] || null;

  const initialCenter = useMemo(() => {
    if (!startPoint) return { lat: 0, lng: 0 };
    if (liveTracking && endPoint) return { lat: endPoint.lat, lng: endPoint.lng };
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const p of validPoints) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }
    return { lat: (minLat + maxLat) / 2, lng: (minLng + maxLng) / 2 };
  }, [startPoint, endPoint, liveTracking, validPoints]);

  const kmPins = useMemo(() => {
    if (!showSplitsPins || validPoints.length < 3) return [];
    const pins: Array<{ km: number; lat: number; lng: number }> = [];
    let cumM = 0;
    let nextKm = 1;
    for (let i = 1; i < validPoints.length; i++) {
      cumM += haversineDistanceMeters(
        validPoints[i - 1].lat,
        validPoints[i - 1].lng,
        validPoints[i].lat,
        validPoints[i].lng
      );
      if (cumM >= nextKm * 1000) {
        pins.push({ km: nextKm, lat: validPoints[i].lat, lng: validPoints[i].lng });
        nextKm += 1;
      }
    }
    return pins;
  }, [validPoints, showSplitsPins]);

  const latestHeading = useMemo(() => {
    if (!headingUp) return 0;
    if (deviceCompassDeg !== null && Number.isFinite(deviceCompassDeg)) {
      return deviceCompassDeg;
    }
    if (endPoint) {
      return Number(endPoint.heading || 0);
    }
    return 0;
  }, [headingUp, deviceCompassDeg, endPoint]);

  const coneHeading =
    deviceCompassDeg !== null && Number.isFinite(deviceCompassDeg)
      ? deviceCompassDeg
      : typeof endPoint?.heading === "number" && Number.isFinite(endPoint.heading)
        ? endPoint.heading
        : null;

  const canRenderGoogleMap =
    !effectiveLowData && hasRoute && Boolean(googleMapsApiKey) && isOnline && !quotaExceeded;

  const handleToggleLayer = () => {
    if (onToggleDarkTileStyle) {
      onToggleDarkTileStyle();
    } else {
      setInternalDarkStyle((v) => !v);
    }
  };

  const handleToggleCompass = () => {
    if (onToggleHeadingUp) {
      onToggleHeadingUp();
    } else {
      setInternalHeadingUp((h) => !h);
    }
  };

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-[var(--border)] dark:border-[#303030] bg-[var(--background)] dark:bg-[#0B0B0D] select-none ${heightClassName} ${className}`}
    >
      {/* Topographic Grid Backdrop (visible offline, in Low-Data SVG mode, or while acquiring GPS) */}
      <div
        className="absolute inset-0 opacity-25 pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)",
          backgroundSize: "36px 36px",
        }}
      />

      {canRenderGoogleMap ? (
        <div className="absolute inset-0 w-full h-full">
          <APIProvider apiKey={googleMapsApiKey}>
            <GoogleMap
              className="w-full h-full"
              defaultCenter={initialCenter}
              defaultZoom={16}
              mapId="DEMO_MAP_ID"
              colorScheme={useDarkTiles ? "DARK" : "LIGHT"}
              gestureHandling="greedy"
              disableDefaultUI={true}
              clickableIcons={false}
              internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
            >
              <GoogleRouteOverlays
                validPoints={validPoints}
                liveTracking={liveTracking}
                accuracyM={accuracyM}
                headingUp={headingUp}
                latestHeading={latestHeading}
                recenterKey={recenterKey}
                isTabVisible={isTabVisible}
                zoomCommand={zoomCommand}
                onZoomChange={setCurrentZoom}
              />

              {/* KM Split Pins */}
              {kmPins.map((pin) => (
                <AdvancedMarker
                  key={`km-${pin.km}`}
                  position={{ lat: pin.lat, lng: pin.lng }}
                  title={`Kilometer ${pin.km}`}
                >
                  <div className="w-5 h-5 rounded-full bg-[#0A0A0A] border-2 border-white text-white text-[9px] font-bold font-mono flex items-center justify-center shadow-md">
                    {pin.km}
                  </div>
                </AdvancedMarker>
              ))}

              {/* Start Marker */}
              {startPoint && (
                <AdvancedMarker
                  position={{ lat: startPoint.lat, lng: startPoint.lng }}
                  title="Start"
                >
                  <div className="w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white shadow-md" />
                </AdvancedMarker>
              )}

              {/* Current / Finish Marker */}
              {endPoint && (
                <AdvancedMarker
                  position={{ lat: endPoint.lat, lng: endPoint.lng }}
                  title={liveTracking ? "Current Position" : "Finish"}
                >
                  <div className="relative flex items-center justify-center w-8 h-8">
                    {liveTracking && coneHeading !== null && (
                      <div
                        className="absolute w-0 h-0 border-l-[10px] border-l-transparent border-r-[10px] border-r-transparent border-b-[28px] border-b-blue-500/35 origin-bottom -translate-y-4 pointer-events-none"
                        style={{ transform: `rotate(${coneHeading}deg)` }}
                      />
                    )}
                    {liveTracking && (
                      <span className="absolute w-7 h-7 rounded-full bg-blue-500/30 animate-ping" />
                    )}
                    <div
                      className={`relative w-4 h-4 rounded-full border-2 border-white shadow-lg ${
                        liveTracking ? "bg-blue-600" : "bg-[#E10600]"
                      }`}
                    />
                  </div>
                </AdvancedMarker>
              )}
            </GoogleMap>
          </APIProvider>
        </div>
      ) : hasRoute ? (
        <SvgRoutePlot validPoints={validPoints} kmPins={kmPins} liveTracking={liveTracking} />
      ) : null}

      {/* Live North Compass Indicator */}
      {hasRoute && (
        <div
          aria-label="Compass north indicator"
          className="absolute top-3 left-3 z-10 w-9 h-9 rounded-full bg-black/75 border border-[var(--border)] dark:border-white/15 backdrop-blur-md flex flex-col items-center justify-center pointer-events-none"
          style={{
            transform: `rotate(${-(headingUp && latestHeading ? latestHeading : deviceCompassDeg || 0)}deg)`,
          }}
        >
          <span className="text-[9px] font-black leading-none text-[#E10600]">N</span>
          <span className="w-0 h-0 border-l-[3px] border-l-transparent border-r-[3px] border-r-transparent border-b-[5px] border-b-[#E10600] -mt-[1px]" />
        </div>
      )}

      {/* Low-Data Route Mode Notice + 1-Tap Map Upgrade */}
      {hasRoute && effectiveLowData && (
        <div className="absolute bottom-3 right-3 z-20 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/85 border border-emerald-500/40 text-white text-[10px] backdrop-blur-md shadow-lg">
          <span className="font-mono font-bold uppercase text-emerald-300">
            Low-Data SVG Track
          </span>
          <button
            type="button"
            onClick={() => {
              if (onToggleLowDataMode) onToggleLowDataMode();
              else setForceInteractiveMap(true);
            }}
            className="px-2 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-white font-bold uppercase cursor-pointer"
          >
            Load Map
          </button>
        </div>
      )}

      {/* Offline / Missing Key / Quota Fallback Banner */}
      {hasRoute && !effectiveLowData && !canRenderGoogleMap && (
        <div className="absolute top-3 left-14 right-14 z-20 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/90 border border-amber-500/60 text-white text-[11px] backdrop-blur-md shadow-lg">
          <div className="flex items-center gap-1.5 truncate">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
            <span className="truncate font-semibold">
              {!isOnline
                ? "Offline — GPS route still tracking"
                : quotaExceeded
                  ? "Map temporarily unavailable — GPS route still tracking"
                  : "Vector Route Mode — GPS still tracking"}
            </span>
          </div>
          {quotaExceeded && (
            <button
              type="button"
              onClick={() => setQuotaExceeded(false)}
              className="px-2.5 py-1 rounded-lg bg-[#E10600] hover:bg-[#B80500] text-white font-bold shrink-0 cursor-pointer text-[10px] uppercase tracking-wider"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Map Empty / Acquiring State (never shows default city) */}
      {!hasRoute && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center pointer-events-none">
          <div className="px-4 py-2.5 rounded-xl bg-black/75 border border-white/15 backdrop-blur-md">
            <p className="text-xs font-mono font-bold uppercase text-white">
              {liveTracking ? "Acquiring GPS..." : "No GPS Route Coordinates"}
            </p>
            <p className="text-[11px] text-neutral-300 mt-0.5">
              {liveTracking
                ? "Stay under open sky for a clean satellite lock."
                : "Indoor or manual sessions track pace, calories & time without outdoor GPS coordinates."}
            </p>
          </div>
        </div>
      )}

      {/* Map Controls */}
      {showControls && hasRoute && !effectiveLowData && (
        <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setZoomCommand((prev) => ({ delta: 1, seq: (prev?.seq || 0) + 1 }))}
            aria-label="Zoom in map"
            className="w-10 h-10 rounded-xl bg-black/80 hover:bg-black text-white border border-[var(--border)] dark:border-white/15 flex items-center justify-center backdrop-blur-md cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoomCommand((prev) => ({ delta: -1, seq: (prev?.seq || 0) + 1 }))}
            aria-label="Zoom out map"
            className="w-10 h-10 rounded-xl bg-black/80 hover:bg-black text-white border border-[var(--border)] dark:border-white/15 flex items-center justify-center backdrop-blur-md cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleToggleLayer}
            aria-label="Toggle map theme"
            title={useDarkTiles ? "Switch to Light Map" : "Switch to Dark Map"}
            className="w-10 h-10 rounded-xl bg-black/80 hover:bg-black text-white border border-[var(--border)] dark:border-white/15 flex items-center justify-center backdrop-blur-md cursor-pointer"
          >
            <Layers className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setRecenterKey((k) => k + 1)}
            aria-label="Recenter route"
            title="Fit Route / Recenter"
            className="w-10 h-10 rounded-xl bg-black/80 hover:bg-black text-white border border-[var(--border)] dark:border-white/15 flex items-center justify-center backdrop-blur-md cursor-pointer"
          >
            <LocateFixed className="w-4 h-4 text-[#E10600]" />
          </button>
          <button
            type="button"
            onClick={handleToggleCompass}
            aria-label="Toggle map orientation"
            title={headingUp ? "Heading-Up Active" : "North-Up Active"}
            className={`w-10 h-10 rounded-xl border flex items-center justify-center backdrop-blur-md cursor-pointer ${
              headingUp
                ? "bg-[#E10600] text-white border-[#E10600]"
                : "bg-black/80 hover:bg-black text-white border-[var(--border)] dark:border-white/15"
            }`}
          >
            <Compass
              className="w-4 h-4 transition-transform duration-200"
              style={
                headingUp && latestHeading
                  ? { transform: `rotate(${-latestHeading}deg)` }
                  : undefined
              }
            />
          </button>
        </div>
      )}

      {/* Orientation badge (positioned top-left next to compass so Google attribution at bottom stays unobstructed) */}
      {showAttribution && hasRoute && !effectiveLowData && (
        <div className="absolute top-3 left-14 z-10 pointer-events-none">
          <div className="px-2 py-1 rounded-lg bg-black/75 border border-white/10 text-[10px] font-mono font-bold uppercase text-neutral-200 backdrop-blur-md">
            {headingUp ? "Heading-Up" : "North-Up"} · Z{currentZoom}
          </div>
        </div>
      )}
    </div>
  );
}
