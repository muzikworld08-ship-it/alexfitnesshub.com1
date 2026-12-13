import React, { useEffect, useMemo, useRef, useState } from "react";
import { Compass, LocateFixed, Minus, Plus } from "lucide-react";
import { GpsRoutePoint } from "../../types/cardio";
import { haversineDistanceMeters } from "../../utils/cardioAnalytics";

interface CardioRouteMapProps {
  points: Array<{ lat: number; lng: number; heading?: number | null }>;
  liveTracking?: boolean;
  heightClassName?: string;
  showSplitsPins?: boolean;
  darkTileStyle?: boolean;
  className?: string;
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
  heightClassName = "h-72 sm:h-96",
  showSplitsPins = true,
  darkTileStyle = true,
  className = ""
}: CardioRouteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 640, height: 320 });
  const [zoomOffset, setZoomOffset] = useState(0);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [headingUp, setHeadingUp] = useState(false);
  const [tilesDisabled, setTilesDisabled] = useState(false);

  const dragRef = useRef<{ active: boolean; startX: number; startY: number; baseX: number; baseY: number }>({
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

  // Compute ideal center & zoom from bounding box
  const viewport = useMemo(() => {
    if (validPoints.length === 0) {
      return {
        centerLat: 6.5244,
        centerLng: 3.3792,
        zoom: 14,
        hasRoute: false
      };
    }

    if (liveTracking && validPoints.length === 1) {
      return {
        centerLat: validPoints[0].lat,
        centerLng: validPoints[0].lng,
        zoom: Math.min(18, Math.max(11, 16 + zoomOffset)),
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

    const latDiff = Math.max(0.0025, (maxLat - minLat) * 1.45);
    const lngDiff = Math.max(0.0025, (maxLng - minLng) * 1.45);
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

  // Calculate Mercator tile URLs covering the canvas
  const tiles = useMemo(() => {
    if (tilesDisabled || (typeof navigator !== "undefined" && !navigator.onLine)) {
      return [];
    }
    const maxTileIdx = Math.pow(2, viewport.zoom) - 1;
    const left = centerWorld.x - size.width / 2;
    const top = centerWorld.y - size.height / 2;
    const minTileX = Math.floor(left / 256);
    const maxTileX = Math.floor((left + size.width) / 256);
    const minTileY = Math.floor(top / 256);
    const maxTileY = Math.floor((top + size.height) / 256);

    const list: Array<{ key: string; url: string; x: number; y: number }> = [];
    const style = darkTileStyle ? "dark_all" : "rastertiles/voyager";
    for (let tx = minTileX; tx <= maxTileX; tx++) {
      for (let ty = minTileY; ty <= maxTileY; ty++) {
        if (ty < 0 || ty > maxTileIdx) continue;
        const wrappedX = ((tx % (maxTileIdx + 1)) + (maxTileIdx + 1)) % (maxTileIdx + 1);
        list.push({
          key: `${viewport.zoom}_${tx}_${ty}`,
          url: `https://basemaps.cartocdn.com/${style}/${viewport.zoom}/${wrappedX}/${ty}.png`,
          x: tx * 256 - left,
          y: ty * 256 - top
        });
      }
    }
    return list;
  }, [viewport.zoom, centerWorld, size.width, size.height, darkTileStyle, tilesDisabled]);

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

  const latestHeading =
    headingUp && validPoints.length > 0
      ? Number(validPoints[validPoints.length - 1].heading || 0)
      : 0;

  const handleRecenter = () => {
    setZoomOffset(0);
    setPanOffset({ x: 0, y: 0 });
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
      className={`relative w-full overflow-hidden rounded-2xl border border-[#303030] bg-[#0B0B0D] select-none touch-none ${heightClassName} ${className}`}
    >
      {/* Topographic Grid Backdrop (always visible even offline) */}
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
        {/* Slippy Map Tiles */}
        {tiles.map((t) => (
          <img
            key={t.key}
            src={t.url}
            alt=""
            draggable={false}
            onError={() => setTilesDisabled(true)}
            className="absolute w-[256px] h-[256px] pointer-events-none opacity-85"
            style={{ left: `${t.x}px`, top: `${t.y}px` }}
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

          {/* Current / Finish Marker */}
          {screenPoints.length > 0 && (
            <g
              transform={`translate(${screenPoints[screenPoints.length - 1].x}, ${
                screenPoints[screenPoints.length - 1].y
              })`}
            >
              {liveTracking && (
                <circle r={15} fill="#E10600" fillOpacity={0.25} className="animate-ping" />
              )}
              <circle r={7.5} fill="#E10600" stroke="#FFFFFF" strokeWidth={2.5} />
            </g>
          )}
        </svg>
      </div>

      {/* Map Empty / Acquiring State */}
      {!viewport.hasRoute && (
        <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center pointer-events-none">
          <div className="px-4 py-2.5 rounded-xl bg-black/75 border border-neutral-800 backdrop-blur-md">
            <p className="text-xs font-mono font-bold uppercase text-white">
              {liveTracking ? "Acquiring GPS Route Signal..." : "No GPS Route Coordinates"}
            </p>
            <p className="text-[11px] text-neutral-400 mt-0.5">
              {liveTracking
                ? "Start moving outdoors to plot your live crimson trail."
                : "Indoor or manual sessions track pace, calories & time without outdoor GPS coordinates."}
            </p>
          </div>
        </div>
      )}

      {/* Map Controls */}
      <div className="absolute top-3 right-3 z-10 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => setZoomOffset((z) => Math.min(4, z + 1))}
          aria-label="Zoom in map"
          className="w-10 h-10 rounded-xl bg-black/80 hover:bg-black text-white border border-neutral-700 flex items-center justify-center backdrop-blur-md cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoomOffset((z) => Math.max(-4, z - 1))}
          aria-label="Zoom out map"
          className="w-10 h-10 rounded-xl bg-black/80 hover:bg-black text-white border border-neutral-700 flex items-center justify-center backdrop-blur-md cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleRecenter}
          aria-label="Recenter route"
          title="Fit Route / Recenter"
          className="w-10 h-10 rounded-xl bg-black/80 hover:bg-black text-white border border-neutral-700 flex items-center justify-center backdrop-blur-md cursor-pointer"
        >
          <LocateFixed className="w-4 h-4 text-[#E10600]" />
        </button>
        <button
          type="button"
          onClick={() => setHeadingUp((h) => !h)}
          aria-label="Toggle map orientation"
          title={headingUp ? "Heading-Up Active" : "North-Up Active"}
          className={`w-10 h-10 rounded-xl border flex items-center justify-center backdrop-blur-md cursor-pointer ${
            headingUp
              ? "bg-[#E10600] text-white border-[#E10600]"
              : "bg-black/80 hover:bg-black text-white border-neutral-700"
          }`}
        >
          <Compass className="w-4 h-4" />
        </button>
      </div>

      {/* Compass Label */}
      <div className="absolute bottom-2.5 left-3 z-10 px-2.5 py-1 rounded-lg bg-black/75 border border-neutral-800 text-[10px] font-mono font-bold uppercase text-neutral-300 pointer-events-none">
        {headingUp ? "Heading-Up" : "North-Up"} · Z{viewport.zoom}
      </div>
    </div>
  );
}
