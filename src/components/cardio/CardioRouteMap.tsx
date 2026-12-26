import React, { useEffect, useMemo, useRef, useState } from "react";
import { Compass, Layers, LocateFixed, Minus, Plus } from "lucide-react";
import { haversineDistanceMeters } from "../../utils/cardioAnalytics";

interface CardioRouteMapProps {
  points: Array<{ lat: number; lng: number; heading?: number | null; accuracy?: number | null }>;
  liveTracking?: boolean;
  accuracyM?: number | null;
  heightClassName?: string;
  showSplitsPins?: boolean;
  darkTileStyle?: boolean;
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

const DEFAULT_OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

function getMapboxToken(propToken?: string): string {
  if (propToken && propToken.trim()) return propToken.trim();
  if (typeof window !== "undefined" && (window as any).__MAPBOX_TOKEN__) {
    return String((window as any).__MAPBOX_TOKEN__).trim();
  }
  return typeof import.meta !== "undefined"
    ? String((import.meta as any).env?.VITE_MAPBOX_TOKEN || "").trim()
    : "";
}

function resolveTileUrl(
  zoom: number,
  x: number,
  y: number,
  darkStyle: boolean,
  useOsmFallback: boolean,
  customTemplate?: string,
  mapboxTokenProp?: string
): { url: string; isMapbox: boolean } {
  const configuredTemplate =
    customTemplate?.trim() ||
    (typeof window !== "undefined" ? String((window as any).__MAP_TILE_URL__ || "").trim() : "") ||
    (typeof import.meta !== "undefined" ? String((import.meta as any).env?.VITE_MAP_TILE_URL || "").trim() : "");

  if (configuredTemplate) {
    return {
      url: configuredTemplate
        .replace("{z}", String(zoom))
        .replace("{x}", String(x))
        .replace("{y}", String(y)),
      isMapbox: false
    };
  }

  // Use Mapbox if token is provided and not forcing OSM fallback
  if (!useOsmFallback) {
    const token = getMapboxToken(mapboxTokenProp);
    if (token) {
      const styleId = darkStyle ? "dark-v11" : "streets-v12";
      return {
        url: `https://api.mapbox.com/styles/v1/mapbox/${styleId}/tiles/256/${zoom}/${x}/${y}@2x?access_token=${encodeURIComponent(token)}`,
        isMapbox: true
      };
    }
  }

  // Built-in safe default: OpenStreetMap standard tiles (HTTPS only, zero external key dependency)
  return {
    url: DEFAULT_OSM_TILE_URL
      .replace("{z}", String(zoom))
      .replace("{x}", String(x))
      .replace("{y}", String(y)),
    isMapbox: false
  };
}

function latLngToWorld(lat: number, lng: number, zoom: number) {
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const clampedSin = Math.min(Math.max(sinLat, -0.9999), 0.9999);
  const scale = 256 * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const y =
    (0.5 - Math.log((1 + clampedSin) / (1 - clampedSin)) / (4 * Math.PI)) * scale;
  return { x, y };
}

export default function CardioRouteMap({
  points,
  liveTracking = false,
  accuracyM = null,
  heightClassName = "h-72 sm:h-96",
  showSplitsPins = true,
  darkTileStyle = true,
  className = "",
  showControls = true,
  showAttribution = true,
  recenterSignal,
  headingUp: controlledHeadingUp,
  tileUrlTemplate,
  mapboxToken,
  onToggleHeadingUp,
  onToggleDarkTileStyle
}: CardioRouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 640, height: 320 });
  const [zoomOffset, setZoomOffset] = useState(0);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [internalHeadingUp, setInternalHeadingUp] = useState(false);
  const [internalDarkStyle, setInternalDarkStyle] = useState(darkTileStyle);
  const [deviceCompassDeg, setDeviceCompassDeg] = useState<number | null>(null);
  const [tilesDisabled, setTilesDisabled] = useState(false);
  const [useOsmFallback, setUseOsmFallback] = useState(false);
  const [failedTileKeys, setFailedTileKeys] = useState<Record<string, boolean>>({});

  const headingUp = controlledHeadingUp ?? internalHeadingUp;
  const useDarkTiles = onToggleDarkTileStyle ? darkTileStyle : internalDarkStyle;

  useEffect(() => {
    setInternalDarkStyle(darkTileStyle);
  }, [darkTileStyle]);

  useEffect(() => {
    if (recenterSignal === undefined) return;
    setZoomOffset(0);
    setPanOffset({ x: 0, y: 0 });
  }, [recenterSignal]);

  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    baseX: number;
    baseY: number;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    baseX: 0,
    baseY: 0
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(240, Math.round(entry.contentRect.width));
        const h = Math.max(180, Math.round(entry.contentRect.height));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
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
        const heading = (360 - devEv.alpha) % 360;
        setDeviceCompassDeg(heading);
      }
    };
    window.addEventListener("deviceorientationabsolute", handleOrientation as EventListener, true);
    window.addEventListener("deviceorientation", handleOrientation as EventListener, true);
    return () => {
      window.removeEventListener("deviceorientationabsolute", handleOrientation as EventListener, true);
      window.removeEventListener("deviceorientation", handleOrientation as EventListener, true);
    };
  }, [headingUp, liveTracking]);

  const validPoints = useMemo(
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

  // Compute ideal center & zoom from bounding box (never fall back to a hardcoded default city)
  const viewport = useMemo(() => {
    if (validPoints.length === 0) {
      return {
        centerLat: 0,
        centerLng: 0,
        zoom: 17,
        hasRoute: false
      };
    }

    if (liveTracking && validPoints.length === 1) {
      return {
        centerLat: validPoints[0].lat,
        centerLng: validPoints[0].lng,
        zoom: Math.min(18, Math.max(11, 17 + zoomOffset)),
        hasRoute: true
      };
    }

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

    const centerLat = (minLat + maxLat) / 2;
    const centerLng = (minLng + maxLng) / 2;

    const latDiff = Math.max(0.0022, (maxLat - minLat) * 1.45);
    const lngDiff = Math.max(0.0022, (maxLng - minLng) * 1.45);
    const zoomLat = Math.log2((size.height * 180) / (latDiff * 256));
    const zoomLng = Math.log2((size.width * 360) / (lngDiff * 256));
    const fittedZoom = Math.floor(Math.min(17, Math.max(11, Math.min(zoomLat, zoomLng))));

    return {
      centerLat,
      centerLng,
      zoom: Math.min(18, Math.max(10, fittedZoom + zoomOffset)),
      hasRoute: true
    };
  }, [validPoints, liveTracking, zoomOffset, size.width, size.height]);

  const centerWorld = useMemo(() => {
    const w = latLngToWorld(viewport.centerLat, viewport.centerLng, viewport.zoom);
    return {
      x: w.x - panOffset.x,
      y: w.y - panOffset.y
    };
  }, [viewport, panOffset]);

  // Calculate Mercator OpenStreetMap tile URLs only once a real GPS fix exists
  const tiles = useMemo(() => {
    if (!viewport.hasRoute || tilesDisabled || (typeof navigator !== "undefined" && !navigator.onLine)) {
      return [];
    }
    const maxTileIdx = Math.pow(2, viewport.zoom) - 1;
    const left = centerWorld.x - size.width / 2;
    const top = centerWorld.y - size.height / 2;
    const minTileX = Math.floor(left / 256);
    const maxTileX = Math.floor((left + size.width) / 256);
    const minTileY = Math.floor(top / 256);
    const maxTileY = Math.floor((top + size.height) / 256);

    const list: Array<{ key: string; url: string; x: number; y: number; isMapbox: boolean }> = [];
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      for (let ty = minTileY; ty <= maxTileY; ty++) {
        if (ty < 0 || ty > maxTileIdx) continue;
        const wrappedX = ((tx % (maxTileIdx + 1)) + (maxTileIdx + 1)) % (maxTileIdx + 1);
        const resolved = resolveTileUrl(viewport.zoom, wrappedX, ty, useDarkTiles, useOsmFallback, tileUrlTemplate, mapboxToken);
        list.push({
          key: `${viewport.zoom}_${tx}_${ty}_${useDarkTiles ? "d" : "l"}_${useOsmFallback ? "o" : "m"}`,
          url: resolved.url,
          isMapbox: resolved.isMapbox,
          x: tx * 256 - left,
          y: ty * 256 - top
        });
      }
    }
    return list;
  }, [viewport.hasRoute, viewport.zoom, centerWorld, size.width, size.height, tilesDisabled, useDarkTiles, useOsmFallback, tileUrlTemplate, mapboxToken]);

  const totalTilesCount = tiles.length;
  const failedTilesCount = useMemo(() => {
    return tiles.filter((t) => failedTileKeys[t.key]).length;
  }, [tiles, failedTileKeys]);
  const isMostTilesFailing = totalTilesCount > 0 && failedTilesCount >= Math.ceil(totalTilesCount * 0.5);
  const showMapTilesUnavailable = isMostTilesFailing || tilesDisabled;

  const screenPoints = useMemo(() => {
    const halfW = size.width / 2;
    const halfH = size.height / 2;
    return validPoints.map((pt) => {
      const world = latLngToWorld(pt.lat, pt.lng, viewport.zoom);
      return {
        x: world.x - centerWorld.x + halfW,
        y: world.y - centerWorld.y + halfH
      };
    });
  }, [validPoints, viewport.zoom, centerWorld, size.width, size.height]);

  const kmPins = useMemo(() => {
    if (!showSplitsPins || validPoints.length < 3) return [];
    const pins: Array<{ km: number; x: number; y: number }> = [];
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
        const sp = screenPoints[i];
        if (sp) {
          pins.push({ km: nextKm, x: sp.x, y: sp.y });
        }
        nextKm += 1;
      }
    }
    return pins;
  }, [validPoints, screenPoints, showSplitsPins]);

  const polylinePath = useMemo(() => {
    if (screenPoints.length < 2) return "";
    return screenPoints
      .map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");
  }, [screenPoints]);

  const latestHeading = useMemo(() => {
    if (!headingUp) return 0;
    if (deviceCompassDeg !== null && Number.isFinite(deviceCompassDeg)) {
      return deviceCompassDeg;
    }
    if (validPoints.length > 0) {
      return Number(validPoints[validPoints.length - 1].heading || 0);
    }
    return 0;
  }, [headingUp, deviceCompassDeg, validPoints]);

  const handleRecenter = () => {
    setZoomOffset(0);
    setPanOffset({ x: 0, y: 0 });
  };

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
      ref={containerRef}
      onPointerDown={(e) => {
        dragRef.current = {
          active: true,
          startX: e.clientX,
          startY: e.clientY,
          baseX: panOffset.x,
          baseY: panOffset.y
        };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        setPanOffset({
          x: dragRef.current.baseX + (e.clientX - dragRef.current.startX),
          y: dragRef.current.baseY + (e.clientY - dragRef.current.startY)
        });
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
      onPointerLeave={() => {
        dragRef.current.active = false;
      }}
      className={`relative w-full overflow-hidden rounded-2xl border border-[var(--border)] dark:border-[#303030] bg-[var(--background)] dark:bg-[#0B0B0D] select-none touch-none ${heightClassName} ${className}`}
    >
      {/* Topographic Grid Backdrop (visible offline or while tiles load) */}
      <div
        className="absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)",
          backgroundSize: "36px 36px"
        }}
      />

      {/* Rotatable Map + Route Layer */}
      <div
        className="absolute inset-0 transition-transform duration-300 ease-out"
        style={{
          transform: headingUp && latestHeading ? `rotate(${-latestHeading}deg)` : undefined
        }}
      >
        {/* Slippy Mapbox (with OSM fallback) Tiles */}
        {tiles.map((t) => (
          <img
            key={t.key}
            src={t.url}
            alt=""
            draggable={false}
            referrerPolicy="strict-origin-when-cross-origin"
            crossOrigin="anonymous"
            onError={() => {
              if (t.isMapbox && !useOsmFallback) {
                // If Mapbox tiles encounter authorization or network failure, fall back to OSM standard tiles
                setUseOsmFallback(true);
                setFailedTileKeys({});
              } else {
                setFailedTileKeys((prev) => ({ ...prev, [t.key]: true }));
              }
            }}
            className={`absolute w-[256px] h-[256px] pointer-events-none transition-[filter] duration-200 ${
              t.isMapbox
                ? "opacity-100"
                : useDarkTiles
                  ? "opacity-90 brightness-[0.72] invert contrast-[1.08] hue-rotate-180 saturate-50"
                  : "opacity-95"
            }`}
            style={{
              left: `${t.x}px`,
              top: `${t.y}px`,
              display: failedTileKeys[t.key] ? "none" : "block"
            }}
          />
        ))}

        {/* Route SVG Overlay */}
        <svg
          width={size.width}
          height={size.height}
          className="absolute inset-0 pointer-events-none"
        >
          {polylinePath && (
            <>
              <path
                d={polylinePath}
                fill="none"
                stroke="#E10600"
                strokeOpacity={0.28}
                strokeWidth={11}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={polylinePath}
                fill="none"
                stroke="#E10600"
                strokeWidth={4.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {/* KM Split Pins */}
          {kmPins.map((pin) => (
            <g key={pin.km} transform={`translate(${pin.x}, ${pin.y})`}>
              <circle r={9} fill="#0A0A0A" stroke="#FFFFFF" strokeWidth={2} />
              <text
                x={0}
                y={3.5}
                textAnchor="middle"
                fill="#FFFFFF"
                fontSize={9}
                fontWeight="bold"
                fontFamily="ui-monospace, monospace"
              >
                {pin.km}
              </text>
            </g>
          ))}

          {/* Start Marker */}
          {screenPoints.length > 0 && (
            <circle
              cx={screenPoints[0].x}
              cy={screenPoints[0].y}
              r={6.5}
              fill="#10B981"
              stroke="#FFFFFF"
              strokeWidth={2}
            />
          )}

          {/* Current / Finish Marker: Blue Dot + Translucent Accuracy Circle + Heading Cone when live */}
          {screenPoints.length > 0 && (() => {
            const lastSp = screenPoints[screenPoints.length - 1];
            const lastPt = validPoints[validPoints.length - 1];
            const effectiveAccM =
              typeof accuracyM === "number" && Number.isFinite(accuracyM) && accuracyM > 0
                ? accuracyM
                : typeof lastPt?.accuracy === "number" && Number.isFinite(lastPt.accuracy) && lastPt.accuracy > 0
                  ? lastPt.accuracy
                  : null;
            const metersPerPx =
              (156543.03392 * Math.cos((lastPt.lat * Math.PI) / 180)) /
              Math.pow(2, viewport.zoom);
            const accRadiusPx =
              effectiveAccM && metersPerPx > 0
                ? Math.min(140, Math.max(14, effectiveAccM / metersPerPx))
                : 0;
            const coneHeading =
              deviceCompassDeg !== null && Number.isFinite(deviceCompassDeg)
                ? deviceCompassDeg
                : typeof lastPt?.heading === "number" && Number.isFinite(lastPt.heading)
                  ? lastPt.heading
                  : null;
            return (
              <g transform={`translate(${lastSp.x}, ${lastSp.y})`}>
                {liveTracking && accRadiusPx > 0 && (
                  <circle
                    r={accRadiusPx}
                    fill="#2563EB"
                    fillOpacity={0.14}
                    stroke="#3B82F6"
                    strokeOpacity={0.45}
                    strokeWidth={1.5}
                  />
                )}
                {liveTracking && coneHeading !== null && (
                  <path
                    d="M 0 0 L -18 -46 A 48 48 0 0 1 18 -46 Z"
                    fill="#3B82F6"
                    fillOpacity={0.26}
                    transform={`rotate(${coneHeading})`}
                  />
                )}
                {liveTracking && (
                  <circle r={14} fill="#2563EB" fillOpacity={0.25} className="animate-ping" />
                )}
                <circle
                  r={liveTracking ? 7.5 : 7.5}
                  fill={liveTracking ? "#2563EB" : "#E10600"}
                  stroke="#FFFFFF"
                  strokeWidth={2.5}
                />
              </g>
            );
          })()}
        </svg>
      </div>

      {/* Live North Compass Indicator */}
      {viewport.hasRoute && (
        <div
          aria-label="Compass north indicator"
          className="absolute top-3 left-3 z-10 w-9 h-9 rounded-full bg-black/75 border border-[var(--border)] dark:border-white/15 backdrop-blur-md flex flex-col items-center justify-center pointer-events-none"
          style={{
            transform: `rotate(${-(headingUp && latestHeading ? latestHeading : deviceCompassDeg || 0)}deg)`
          }}
        >
          <span className="text-[9px] font-black leading-none text-[#E10600]">N</span>
          <span className="w-0 h-0 border-l-[3px] border-l-transparent border-r-[3px] border-r-transparent border-b-[5px] border-b-[#E10600] -mt-[1px]" />
        </div>
      )}

      {/* Map Tile Offline / Error Fallback Banner */}
      {showMapTilesUnavailable && (
        <div className="absolute top-3 left-14 right-14 z-20 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/90 border border-amber-500/60 text-white text-[11px] backdrop-blur-md shadow-lg">
          <div className="flex items-center gap-1.5 truncate">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
            <span className="truncate font-semibold">Map tiles unavailable — GPS route still tracking</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setUseOsmFallback(false);
              setTilesDisabled(false);
              setFailedTileKeys({});
            }}
            className="px-2.5 py-1 rounded-lg bg-[#E10600] hover:bg-[#B80500] text-white font-bold shrink-0 cursor-pointer text-[10px] uppercase tracking-wider"
          >
            Retry Map Tiles
          </button>
        </div>
      )}

      {/* Map Empty / Acquiring State (never shows default city) */}
      {!viewport.hasRoute && (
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
      {showControls && (
        <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setZoomOffset((z) => Math.min(4, z + 1))}
            aria-label="Zoom in map"
            className="w-10 h-10 rounded-xl bg-black/80 hover:bg-black text-white border border-[var(--border)] dark:border-white/15 flex items-center justify-center backdrop-blur-md cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoomOffset((z) => Math.max(-4, z - 1))}
            aria-label="Zoom out map"
            className="w-10 h-10 rounded-xl bg-black/80 hover:bg-black text-white border border-[var(--border)] dark:border-white/15 flex items-center justify-center backdrop-blur-md cursor-pointer"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleToggleLayer}
            aria-label="Toggle map tile theme"
            title={useDarkTiles ? "Switch to Standard Map" : "Switch to Dark Map"}
            className="w-10 h-10 rounded-xl bg-black/80 hover:bg-black text-white border border-[var(--border)] dark:border-white/15 flex items-center justify-center backdrop-blur-md cursor-pointer"
          >
            <Layers className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRecenter}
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

      {/* Attribution & Orientation Label */}
      {showAttribution && (
        <div className="absolute bottom-2.5 left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
          <div className="px-2 py-0.5 rounded-lg bg-black/75 border border-[var(--border)] dark:border-white/10 text-[10px] font-mono font-bold uppercase text-neutral-300">
            {headingUp ? "Heading-Up" : "North-Up"} · Z{viewport.zoom}
          </div>
          <div className="px-2 py-0.5 rounded-lg bg-black/75 border border-[var(--border)] dark:border-white/10 text-[10px] font-medium text-neutral-300">
            {useOsmFallback || !getMapboxToken(mapboxToken) ? "© OpenStreetMap contributors" : "© Mapbox © OpenStreetMap"}
          </div>
        </div>
      )}
    </div>
  );
}
