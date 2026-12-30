/// <reference types="@types/google.maps" />
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from "@vis.gl/react-google-maps";
import { Compass, Layers, LocateFixed, Minus, Plus } from "lucide-react";
import { resolveApiUrl } from "../../platform/apiClient";
import { haversineDistanceMeters } from "../../utils/cardioAnalytics";

interface CardioRouteMapProps {
  points: Array<{ lat: number; lng: number; heading?: number | null; accuracy?: number | null }>;
  previewCenter?: { lat: number; lng: number } | null;
  liveTracking?: boolean;
  accuracyM?: number | null;
  heightClassName?: string;
  showSplitsPins?: boolean;
  darkTileStyle?: boolean;
  className?: string;
  showControls?: boolean;
  showAttribution?: boolean;
  hideTopLeftOverlay?: boolean;
  recenterSignal?: number;
  headingUp?: boolean;
  tileUrlTemplate?: string;
  mapboxToken?: string;
  onToggleHeadingUp?: () => void;
  onToggleDarkTileStyle?: () => void;
  onZoomChange?: (zoom: number) => void;
}

type ValidPoint = { lat: number; lng: number; heading?: number | null; accuracy?: number | null };

interface MapErrorState {
  code: string;
  message: string;
  isQuota?: boolean;
}

const GMP_ATTRIBUTION_IDS = ["gmp_mcp_codeassist_v1_aistudio"];

function getBuildGoogleMapsApiKey(): string {
  const fromVite =
    typeof import.meta !== "undefined"
      ? String((import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || "").trim()
      : "";
  if (fromVite) return fromVite;
  if (typeof window !== "undefined") {
    const fromWin = String((window as any).__AFH_PUBLIC_CONFIG__?.googleMapsApiKey || "").trim();
    if (fromWin) return fromWin;
  }
  return "";
}

interface GoogleMapOverlaysProps {
  validPoints: ValidPoint[];
  previewCenter: { lat: number; lng: number } | null;
  liveTracking: boolean;
  accuracyM: number | null;
  headingUp: boolean;
  latestHeading: number;
  recenterKey: number;
  zoomCommand: { delta: number; seq: number } | null;
  onZoomChange: (zoom: number) => void;
}

function GoogleRouteOverlays({
  validPoints,
  previewCenter,
  liveTracking,
  accuracyM,
  headingUp,
  latestHeading,
  recenterKey,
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
    const initialZoom = map.getZoom();
    if (typeof initialZoom === "number" && Number.isFinite(initialZoom)) {
      onZoomChangeRef.current(Math.round(initialZoom));
    }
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
    if (!map) return;
    try {
      if (headingUp && Number.isFinite(latestHeading)) {
        map.setHeading(latestHeading);
      } else {
        map.setHeading(0);
      }
    } catch {
      // Raster fallback maps ignore heading rotation safely
    }
  }, [map, headingUp, latestHeading]);

  // Imperatively manage glowing route Polylines & live accuracy Circle via refs
  useEffect(() => {
    if (!map || !mapsLib) return;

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

    const lastPt = validPoints[validPoints.length - 1] || previewCenter;
    const effectiveAccM =
      typeof accuracyM === "number" && Number.isFinite(accuracyM) && accuracyM > 0
        ? accuracyM
        : typeof (lastPt as ValidPoint | null)?.accuracy === "number" &&
            Number.isFinite((lastPt as ValidPoint).accuracy) &&
            Number((lastPt as ValidPoint).accuracy) > 0
          ? Number((lastPt as ValidPoint).accuracy)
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
  }, [map, mapsLib, path, validPoints, previewCenter, liveTracking, accuracyM]);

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

  // Fit bounds on initial route load, explicit recenter, or follow latest live point / preview fix
  const firstPt = validPoints[0];
  const lastPt = validPoints[validPoints.length - 1];
  const activeTarget = lastPt || previewCenter;
  const fitSignature = firstPt && lastPt
    ? `${validPoints.length}:${firstPt.lat.toFixed(5)},${firstPt.lng.toFixed(5)}:${lastPt.lat.toFixed(5)},${lastPt.lng.toFixed(5)}:${recenterKey}`
    : activeTarget
      ? `preview:${activeTarget.lat.toFixed(5)},${activeTarget.lng.toFixed(5)}:${recenterKey}`
      : "";

  useEffect(() => {
    if (!map || !coreLib || !activeTarget || !fitSignature) return;
    if (userInteractedRef.current && liveTracking) return;
    if (lastFitKeyRef.current === fitSignature) return;
    lastFitKeyRef.current = fitSignature;

    if (!firstPt || validPoints.length <= 1) {
      map.panTo({ lat: activeTarget.lat, lng: activeTarget.lng });
      map.setZoom(validPoints.length === 1 ? 17 : 15);
      return;
    }

    if (liveTracking && userInteractedRef.current === false) {
      map.panTo({ lat: activeTarget.lat, lng: activeTarget.lng });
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
  }, [map, coreLib, firstPt, activeTarget, validPoints, liveTracking, fitSignature]);

  return null;
}

interface OfflineRouteVectorCanvasProps {
  validPoints: ValidPoint[];
  previewCenter: { lat: number; lng: number } | null;
  liveTracking: boolean;
  accuracyM: number | null;
  kmPins: Array<{ km: number; lat: number; lng: number }>;
  coneHeading: number | null;
  headingUp: boolean;
  latestHeading: number;
  zoomCommand: { delta: number; seq: number } | null;
  recenterKey: number;
  hideTopLeftOverlay: boolean;
  darkTiles: boolean;
}

function OfflineRouteVectorCanvas({
  validPoints,
  previewCenter,
  liveTracking,
  accuracyM,
  kmPins,
  coneHeading,
  headingUp,
  latestHeading,
  zoomCommand,
  recenterKey,
  hideTopLeftOverlay,
  darkTiles
}: OfflineRouteVectorCanvasProps) {
  const [scaleMultiplier, setScaleMultiplier] = useState(1);

  useEffect(() => {
    setScaleMultiplier(1);
  }, [recenterKey]);

  useEffect(() => {
    if (!zoomCommand) return;
    setScaleMultiplier((prev) =>
      Math.max(0.5, Math.min(4, Number((prev * (zoomCommand.delta > 0 ? 1.35 : 0.74)).toFixed(3))))
    );
  }, [zoomCommand]);

  const projection = useMemo(() => {
    const allPts =
      validPoints.length > 0
        ? validPoints
        : previewCenter
          ? [{ lat: previewCenter.lat, lng: previewCenter.lng }]
          : [];
    if (allPts.length === 0) return null;

    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const p of allPts) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }

    const midLat = (minLat + maxLat) / 2;
    const midLng = (minLng + maxLng) / 2;
    const cosLat = Math.max(0.15, Math.cos((midLat * Math.PI) / 180));

    // Span in corrected degrees (~0.002 minimum span so single points/short legs render nicely)
    const rawLatSpan = Math.max(0.0018, (maxLat - minLat) * 1.35);
    const rawLngSpan = Math.max(0.0018, (maxLng - minLng) * cosLat * 1.35);
    const span = Math.max(rawLatSpan, rawLngSpan) / scaleMultiplier;

    const project = (lat: number, lng: number) => {
      const x = 50 + (((lng - midLng) * cosLat) / span) * 76;
      const y = 50 - ((lat - midLat) / span) * 76;
      return { x, y };
    };

    const routeCoords = validPoints.map((pt) => project(pt.lat, pt.lng));
    const polylinePoints = routeCoords.map((c) => `${c.x.toFixed(2)},${c.y.toFixed(2)}`).join(" ");
    const projectedKmPins = kmPins.map((pin) => ({
      km: pin.km,
      ...project(pin.lat, pin.lng)
    }));
    const startXY = validPoints.length > 0 ? routeCoords[0] : null;
    const endTarget = validPoints[validPoints.length - 1] || previewCenter;
    const endXY = endTarget ? project(endTarget.lat, endTarget.lng) : null;

    // Approximate canvas width in meters represented by 76% SVG width (for scale pill)
    const metersSpan = Math.max(10, Math.round(span * 111195));

    let totalDistanceKm = 0;
    for (let i = 1; i < validPoints.length; i++) {
      const prev = validPoints[i - 1];
      const curr = validPoints[i];
      totalDistanceKm += haversineDistanceMeters(prev.lat, prev.lng, curr.lat, curr.lng) / 1000;
    }

    return {
      polylinePoints,
      projectedKmPins,
      startXY,
      endXY,
      metersSpan,
      totalDistanceKm
    };
  }, [validPoints, previewCenter, kmPins, scaleMultiplier]);

  if (!projection) return null;

  const { polylinePoints, projectedKmPins, startXY, endXY, metersSpan, totalDistanceKm } =
    projection;

  return (
    <div
      className={`absolute inset-0 w-full h-full overflow-hidden ${
        darkTiles ? "bg-[#090A0E]" : "bg-[#F3F4F6]"
      }`}
    >
      {/* Subtle Offline Contour Grid */}
      <div
        className="absolute inset-0 opacity-35 pointer-events-none"
        style={{
          backgroundImage: darkTiles
            ? "radial-gradient(circle at 50% 45%, rgba(225,6,0,0.08), transparent 65%), linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)"
            : "linear-gradient(to right, rgba(0,0,0,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,0.07) 1px, transparent 1px)",
          backgroundSize: "100% 100%, 32px 32px, 32px 32px"
        }}
      />

      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMid meet"
        className="absolute inset-0 w-full h-full transition-transform duration-200"
        style={
          headingUp && Number.isFinite(latestHeading)
            ? { transform: `rotate(${-latestHeading}deg)` }
            : undefined
        }
        aria-label="Offline GPS route vector view"
      >
        {validPoints.length >= 2 && (
          <>
            <polyline
              fill="none"
              stroke="rgba(225, 6, 0, 0.28)"
              strokeWidth="3.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylinePoints}
            />
            <polyline
              fill="none"
              stroke="#E10600"
              strokeWidth="1.65"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylinePoints}
            />
          </>
        )}

        {/* KM split markers */}
        {projectedKmPins.map((pin) => (
          <g key={`off-km-${pin.km}`} transform={`translate(${pin.x}, ${pin.y})`}>
            <circle r="2.2" fill="#0A0A0A" stroke="#FFFFFF" strokeWidth="0.55" />
            <text
              x="0"
              y="0.7"
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#FFFFFF"
              fontSize="2.2"
              fontWeight="800"
              fontFamily="monospace"
            >
              {pin.km}
            </text>
          </g>
        ))}

        {/* Start dot */}
        {startXY && (
          <circle
            cx={startXY.x}
            cy={startXY.y}
            r="1.9"
            fill="#10B981"
            stroke="#FFFFFF"
            strokeWidth="0.65"
          />
        )}

        {/* Current live point or Finish dot */}
        {endXY && (
          <g transform={`translate(${endXY.x}, ${endXY.y})`}>
            {liveTracking && coneHeading !== null && (
              <path
                d="M 0 0 L -3.2 -8.5 L 3.2 -8.5 Z"
                fill="rgba(59, 130, 246, 0.35)"
                transform={`rotate(${coneHeading})`}
              />
            )}
            {liveTracking && (
              <circle r="4.6" fill="rgba(59, 130, 246, 0.22)" stroke="rgba(59,130,246,0.45)" strokeWidth="0.4" />
            )}
            <circle
              r="2.1"
              fill={liveTracking ? "#2563EB" : "#E10600"}
              stroke="#FFFFFF"
              strokeWidth="0.65"
            />
          </g>
        )}
      </svg>

      {/* Compact route telemetry pill visible when map tiles cannot load */}
      {!hideTopLeftOverlay && (
        <div className="absolute bottom-3 left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
          <div className="px-3 py-1.5 rounded-xl bg-black/80 border border-white/15 backdrop-blur-md text-[10px] font-mono font-bold text-neutral-100 flex items-center gap-2.5 shadow-lg">
            <span className="text-[#E10600] uppercase">Offline Route</span>
            <span>{totalDistanceKm.toFixed(2)} km</span>
            <span>{validPoints.length} pts</span>
            {accuracyM !== null && Number.isFinite(accuracyM) && (
              <span>±{Math.round(accuracyM)}m</span>
            )}
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-black/75 border border-white/15 text-[10px] font-mono text-neutral-300 backdrop-blur-md">
            ~{metersSpan >= 1000 ? `${(metersSpan / 1000).toFixed(1)} km` : `${metersSpan} m`} span
          </div>
        </div>
      )}
    </div>
  );
}

export default function CardioRouteMap({
  points,
  previewCenter = null,
  liveTracking = false,
  accuracyM = null,
  heightClassName = "h-72 sm:h-96",
  showSplitsPins = true,
  darkTileStyle = true,
  className = "",
  showControls = true,
  showAttribution = true,
  hideTopLeftOverlay = false,
  recenterSignal,
  headingUp: controlledHeadingUp,
  onToggleHeadingUp,
  onToggleDarkTileStyle,
  onZoomChange,
}: CardioRouteMapProps) {
  const [googleMapsApiKey, setGoogleMapsApiKey] = useState<string>(() => getBuildGoogleMapsApiKey());
  const [configFetched, setConfigFetched] = useState<boolean>(() => Boolean(getBuildGoogleMapsApiKey()));
  const [internalHeadingUp, setInternalHeadingUp] = useState(false);
  const [internalDarkStyle, setInternalDarkStyle] = useState(darkTileStyle);
  const [deviceCompassDeg, setDeviceCompassDeg] = useState<number | null>(null);
  const [currentZoom, setCurrentZoom] = useState(16);
  const [recenterKey, setRecenterKey] = useState(0);
  const [zoomCommand, setZoomCommand] = useState<{ delta: number; seq: number } | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [mapError, setMapError] = useState<MapErrorState | null>(() =>
    typeof window !== "undefined" && (window as any).__AFH_LAST_GMP_ERROR__
      ? ((window as any).__AFH_LAST_GMP_ERROR__ as MapErrorState)
      : null
  );

  const headingUp = controlledHeadingUp ?? internalHeadingUp;
  const useDarkTiles = onToggleDarkTileStyle ? darkTileStyle : internalDarkStyle;

  const fetchRuntimeMapsConfig = useCallback(async () => {
    const builtKey = getBuildGoogleMapsApiKey();
    if (builtKey) {
      setGoogleMapsApiKey(builtKey);
      setConfigFetched(true);
      return;
    }
    try {
      const resp = await fetch(resolveApiUrl("/api/public-config"), { cache: "no-store" });
      if (resp.ok) {
        const data = (await resp.json()) as { googleMapsApiKey?: string };
        const key = String(data?.googleMapsApiKey || "").trim();
        if (typeof window !== "undefined") {
          (window as any).__AFH_PUBLIC_CONFIG__ = {
            ...((window as any).__AFH_PUBLIC_CONFIG__ || {}),
            googleMapsApiKey: key,
          };
        }
        if (key) setGoogleMapsApiKey(key);
      }
    } catch {
      // Offline or API unavailable; handled in UI banner
    } finally {
      setConfigFetched(true);
    }
  }, []);

  useEffect(() => {
    if (!googleMapsApiKey) {
      void fetchRuntimeMapsConfig();
    }
  }, [googleMapsApiKey, fetchRuntimeMapsConfig]);

  useEffect(() => {
    setInternalDarkStyle(darkTileStyle);
  }, [darkTileStyle]);

  useEffect(() => {
    if (recenterSignal === undefined) return;
    setRecenterKey((k) => k + 1);
  }, [recenterSignal]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleQuota = () =>
      setMapError((prev) =>
        prev || {
          code: "OverQuotaMapError",
          message: "Map quota limit reached — GPS route still tracking",
          isQuota: true,
        }
      );
    const handleMapError = (ev: Event) => {
      const detail = (ev as CustomEvent<MapErrorState>).detail;
      if (detail?.message) {
        setMapError(detail);
      }
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("gmp-quota-exceeded", handleQuota);
    window.addEventListener("gmp-map-error", handleMapError as EventListener);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("gmp-quota-exceeded", handleQuota);
      window.removeEventListener("gmp-map-error", handleMapError as EventListener);
    };
  }, []);

  // Device compass listener for real North indicator & Heading-Up mode
  useEffect(() => {
    if ((!headingUp && !liveTracking) || typeof window === "undefined") return;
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
  }, [headingUp, liveTracking]);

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

  const validPreviewCenter = useMemo(() => {
    if (
      previewCenter &&
      typeof previewCenter.lat === "number" &&
      typeof previewCenter.lng === "number" &&
      Number.isFinite(previewCenter.lat) &&
      Number.isFinite(previewCenter.lng) &&
      Math.abs(previewCenter.lat) <= 90 &&
      Math.abs(previewCenter.lng) <= 180
    ) {
      return { lat: previewCenter.lat, lng: previewCenter.lng };
    }
    return null;
  }, [previewCenter]);

  const hasRoute = validPoints.length > 0;
  const hasCenter = hasRoute || Boolean(validPreviewCenter);
  const startPoint = validPoints[0] || null;
  const endPoint = validPoints[validPoints.length - 1] || null;

  const initialCenter = useMemo(() => {
    if (!startPoint) {
      return validPreviewCenter || { lat: 0, lng: 0 };
    }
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
  }, [startPoint, endPoint, liveTracking, validPoints, validPreviewCenter]);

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

  const handleZoomUpdate = useCallback(
    (z: number) => {
      setCurrentZoom(z);
      onZoomChange?.(z);
    },
    [onZoomChange]
  );

  const missingKeyError = !googleMapsApiKey && configFetched;
  const canRenderGoogleMap = hasCenter && Boolean(googleMapsApiKey) && isOnline && !mapError;

  const mapErrorBannerText = !isOnline
    ? "Offline — GPS route still tracking"
    : mapError?.message
      ? mapError.message
      : missingKeyError
        ? "Google Maps key missing in production build (VITE_GOOGLE_MAPS_API_KEY) — GPS route still tracking"
        : null;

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

  const handleRetryMap = () => {
    if (typeof window !== "undefined") {
      delete (window as any).__AFH_LAST_GMP_ERROR__;
    }
    setMapError(null);
    void fetchRuntimeMapsConfig();
  };

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-[var(--border)] dark:border-[#303030] bg-[var(--background)] dark:bg-[#0B0B0D] select-none ${heightClassName} ${className}`}
    >
      {/* Topographic Grid Backdrop (visible offline or while waiting for GPS lock) */}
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
          <APIProvider
            apiKey={googleMapsApiKey}
            onError={(err) =>
              setMapError({
                code: "ScriptLoadError",
                message: `Google Maps failed to load (${err instanceof Error ? err.message : "check network, billing, or key restrictions"}).`,
              })
            }
          >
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
                previewCenter={validPreviewCenter}
                liveTracking={liveTracking}
                accuracyM={accuracyM}
                headingUp={headingUp}
                latestHeading={latestHeading}
                recenterKey={recenterKey}
                zoomCommand={zoomCommand}
                onZoomChange={handleZoomUpdate}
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

              {/* Current / Preview / Finish Marker */}
              {(endPoint || validPreviewCenter) && (
                <AdvancedMarker
                  position={{
                    lat: (endPoint || validPreviewCenter)!.lat,
                    lng: (endPoint || validPreviewCenter)!.lng,
                  }}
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
      ) : hasCenter ? (
        <OfflineRouteVectorCanvas
          validPoints={validPoints}
          previewCenter={validPreviewCenter}
          liveTracking={liveTracking}
          accuracyM={accuracyM}
          kmPins={kmPins}
          coneHeading={coneHeading}
          headingUp={headingUp}
          latestHeading={latestHeading}
          zoomCommand={zoomCommand}
          recenterKey={recenterKey}
          hideTopLeftOverlay={hideTopLeftOverlay}
          darkTiles={useDarkTiles}
        />
      ) : null}

      {/* Non-overlapping Top-Left Compass + Orientation Badge for standalone maps */}
      {!hideTopLeftOverlay && showAttribution && hasCenter && (
        <div className="absolute top-3 left-3 z-10 flex items-center gap-2 pointer-events-none max-w-[calc(100%-6rem)]">
          <div
            aria-label="Compass north indicator"
            className="w-9 h-9 shrink-0 rounded-full bg-black/75 border border-[var(--border)] dark:border-white/15 backdrop-blur-md flex flex-col items-center justify-center"
            style={{
              transform: `rotate(${-(headingUp && latestHeading ? latestHeading : deviceCompassDeg || 0)}deg)`,
            }}
          >
            <span className="text-[9px] font-black leading-none text-[#E10600]">N</span>
            <span className="w-0 h-0 border-l-[3px] border-l-transparent border-r-[3px] border-r-transparent border-b-[5px] border-b-[#E10600] -mt-[1px]" />
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-black/75 border border-white/10 text-[10px] font-mono font-bold uppercase text-neutral-200 backdrop-blur-md truncate">
            {headingUp ? "Heading-Up" : "North-Up"} · Z{currentZoom}
          </div>
        </div>
      )}

      {/* Real Google Maps Error / Missing Key / Offline Banner (visible even before route lock!) */}
      {mapErrorBannerText && (
        <div
          className={`absolute z-20 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/90 border border-amber-500/60 text-white text-[11px] backdrop-blur-md shadow-lg ${
            hideTopLeftOverlay
              ? "top-[calc(env(safe-area-inset-top,0px)+64px)] left-3 right-16"
              : "top-14 left-3 right-14"
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
            <span className="font-semibold leading-snug break-words">{mapErrorBannerText}</span>
          </div>
          <button
            type="button"
            onClick={handleRetryMap}
            className="px-2.5 py-1 rounded-lg bg-[#E10600] hover:bg-[#B80500] text-white font-bold shrink-0 cursor-pointer text-[10px] uppercase tracking-wider"
          >
            Retry
          </button>
        </div>
      )}

      {/* Map Empty / Acquiring State (never shows default city) */}
      {!hasCenter && !hideTopLeftOverlay && (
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
      {showControls && hasCenter && (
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
            title={headingUp ? "Heading-Up Active (tap for North-Up)" : "North-Up Active (tap for Heading-Up)"}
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
    </div>
  );
}
