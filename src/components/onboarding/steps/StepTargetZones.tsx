import React, { useMemo, useRef, useState } from "react";
import { Check, Copy, Move } from "lucide-react";
import {
  DEFAULT_TARGET_ZONE_POINTS,
  ONBOARDING_IMAGES,
  type OnboardingGender,
  type OnboardingTrackGender,
  type TargetZoneId,
  type TargetZonePoint,
} from "../onboardingConfig";
import { MannequinFigureImage } from "../OnboardingPrimitives";

interface StepTargetZonesProps {
  gender?: OnboardingGender;
  workoutTrack: OnboardingTrackGender;
  selectedZones: TargetZoneId[];
  onChangeZones: (zones: TargetZoneId[]) => void;
  onChangeTrack: (track: OnboardingTrackGender) => void;
}

export default function StepTargetZones({
  gender,
  workoutTrack,
  selectedZones,
  onChangeZones,
  onChangeTrack,
}: StepTargetZonesProps) {
  const isCalibrating = useMemo(() => {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).get("calibrate") === "1";
  }, []);

  const [points, setPoints] = useState<TargetZonePoint[]>(() =>
    DEFAULT_TARGET_ZONE_POINTS.map((p) => ({ ...p }))
  );
  const [draggingId, setDraggingId] = useState<Exclude<TargetZoneId, "full_body"> | null>(null);
  const [copied, setCopied] = useState(false);
  const photoRef = useRef<HTMLDivElement | null>(null);

  const isFullBody = selectedZones.includes("full_body");
  const photoSrc =
    workoutTrack === "female" ? ONBOARDING_IMAGES.female : ONBOARDING_IMAGES.male;
  const stageTone: "navy" | "slate" = workoutTrack === "female" ? "slate" : "navy";

  const toggleZone = (id: TargetZoneId) => {
    if (id === "full_body") {
      onChangeZones(isFullBody ? [] : ["full_body"]);
      return;
    }
    const withoutFull = selectedZones.filter((z) => z !== "full_body");
    if (withoutFull.includes(id)) {
      onChangeZones(withoutFull.filter((z) => z !== id));
    } else {
      onChangeZones([...withoutFull, id]);
    }
  };

  const isZoneActive = (id: Exclude<TargetZoneId, "full_body">) =>
    isFullBody || selectedZones.includes(id);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isCalibrating || !draggingId || !photoRef.current) return;
    const rect = photoRef.current.getBoundingClientRect();
    const x = Math.max(2, Math.min(98, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(2, Math.min(98, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
    setPoints((prev) => prev.map((p) => (p.id === draggingId ? { ...p, x, y } : p)));
  };

  const handleCopyCoords = async () => {
    const payload = JSON.stringify(
      points.map(({ id, x, y, labelY }) => ({ id, x, y, labelY })),
      null,
      2
    );
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const leftPoints = points.filter((p) => p.side === "left");
  const rightPoints = points.filter((p) => p.side === "right");

  return (
    <div className="flex flex-col gap-3.5">
      {gender === "prefer_not_to_say" && (
        <div
          role="group"
          aria-label="Choose body preview track"
          className="grid grid-cols-2 p-1 rounded-2xl bg-[var(--surface)] border border-[var(--line)]"
        >
          {(["male", "female"] as OnboardingTrackGender[]).map((track) => {
            const active = workoutTrack === track;
            return (
              <button
                key={track}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeTrack(track)}
                className={`min-h-[42px] rounded-xl text-sm font-bold capitalize transition cursor-pointer ${
                  active
                    ? "bg-[var(--primary)] text-white shadow-xs"
                    : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                {track}
              </button>
            );
          })}
        </div>
      )}

      {isCalibrating && (
        <div className="rounded-2xl border border-[var(--warning)]/60 bg-[var(--surface)] p-3 flex items-center justify-between gap-2 text-xs text-[var(--fg)]">
          <div className="flex items-center gap-2 min-w-0">
            <Move className="w-4 h-4 text-[var(--warning)] shrink-0" />
            <span className="truncate font-semibold">
              Calibration mode: drag the dots on the figure
            </span>
          </div>
          <button
            type="button"
            onClick={handleCopyCoords}
            className="shrink-0 px-3 min-h-[36px] rounded-xl bg-[var(--primary)] text-white font-bold flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      )}

      {/* Full-body 3D mannequin stage with floating target zone buttons & SVG leader lines */}
      <div
        className={`relative w-full aspect-[3/3.8] max-w-[390px] mx-auto rounded-3xl overflow-hidden border border-[var(--line)] shadow-sm select-none ${
          stageTone === "slate" ? "bg-[#192027]" : "bg-[#070d1c]"
        }`}
      >
        {/* Centered full-body mannequin */}
        <div
          ref={photoRef}
          onPointerMove={handlePointerMove}
          onPointerUp={() => setDraggingId(null)}
          onPointerCancel={() => setDraggingId(null)}
          className="absolute inset-y-2 left-[19%] right-[19%] flex items-center justify-center"
        >
          <MannequinFigureImage
            src={photoSrc}
            alt={`${workoutTrack} full-body target map`}
            stageTone={stageTone}
            className="w-full h-full"
          />

          {/* Soft glow hotspots & dots on anatomy */}
          {points.map((pt) => {
            const active = isZoneActive(pt.id);
            return (
              <React.Fragment key={pt.id}>
                {active && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-opacity duration-200"
                    style={{
                      left: `${pt.x}%`,
                      top: `${pt.y}%`,
                      width: `${pt.radiusPct * 3.1}%`,
                      aspectRatio: "1 / 1",
                      background:
                        "radial-gradient(circle, color-mix(in srgb, var(--primary) 78%, transparent) 0%, color-mix(in srgb, var(--primary) 28%, transparent) 48%, transparent 74%)",
                    }}
                  />
                )}

                <button
                  type="button"
                  aria-label={`Select ${pt.label}`}
                  onPointerDown={(e) => {
                    if (isCalibrating) {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDraggingId(pt.id);
                    }
                  }}
                  onClick={() => {
                    if (!isCalibrating) toggleZone(pt.id);
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full flex items-center justify-center transition ${
                    isCalibrating
                      ? "w-6 h-6 bg-[var(--warning)] border-2 border-white shadow-md cursor-grab active:cursor-grabbing z-20"
                      : active
                        ? "w-3.5 h-3.5 bg-[var(--primary)] border-2 border-white shadow-sm cursor-pointer z-10"
                        : "w-2.5 h-2.5 bg-white/70 border border-black/40 hover:border-[var(--primary)] cursor-pointer z-10"
                  }`}
                  style={{ left: `${pt.x}%`, top: `${pt.y}%` }}
                />
              </React.Fragment>
            );
          })}
        </div>

        {/* Subtle SVG leader lines from side buttons to muscle points */}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full z-10"
        >
          {points.map((pt) => {
            const active = isZoneActive(pt.id);
            const targetX = 19 + (pt.x / 100) * 62;
            const targetY = 3 + (pt.y / 100) * 94;
            const startX = pt.side === "left" ? 24 : 76;
            return (
              <line
                key={pt.id}
                x1={startX}
                y1={pt.labelY}
                x2={targetX}
                y2={targetY}
                stroke={active ? "var(--primary)" : "rgba(255,255,255,0.28)"}
                strokeWidth={active ? "1.6" : "0.9"}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </svg>

        {/* Left floating zone buttons */}
        {leftPoints.map((pt) => {
          const active = isZoneActive(pt.id);
          return (
            <button
              key={pt.id}
              id={`onboarding-zone-${pt.id}`}
              type="button"
              aria-pressed={active}
              onClick={() => toggleZone(pt.id)}
              style={{ top: `${pt.labelY}%` }}
              className={`absolute left-2.5 -translate-y-1/2 min-h-[38px] px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-extrabold tracking-wider uppercase whitespace-nowrap transition duration-150 cursor-pointer active:scale-95 z-20 border backdrop-blur-md shadow-md ${
                active
                  ? "bg-[var(--primary)] border-[var(--primary)] text-white"
                  : "bg-black/65 border-white/20 text-white hover:bg-black/85 hover:border-white/40"
              }`}
            >
              {pt.label}
            </button>
          );
        })}

        {/* Right floating zone buttons */}
        {rightPoints.map((pt) => {
          const active = isZoneActive(pt.id);
          return (
            <button
              key={pt.id}
              id={`onboarding-zone-${pt.id}`}
              type="button"
              aria-pressed={active}
              onClick={() => toggleZone(pt.id)}
              style={{ top: `${pt.labelY}%` }}
              className={`absolute right-2.5 -translate-y-1/2 min-h-[38px] px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-extrabold tracking-wider uppercase whitespace-nowrap transition duration-150 cursor-pointer active:scale-95 z-20 border backdrop-blur-md shadow-md ${
                active
                  ? "bg-[var(--primary)] border-[var(--primary)] text-white"
                  : "bg-black/65 border-white/20 text-white hover:bg-black/85 hover:border-white/40"
              }`}
            >
              {pt.label}
            </button>
          );
        })}

        {/* Full Body floating toggle inside bottom-right corner matching screenshot */}
        <button
          id="onboarding-zone-full_body"
          type="button"
          aria-pressed={isFullBody}
          onClick={() => toggleZone("full_body")}
          className={`absolute bottom-4 right-3 min-h-[40px] px-4 py-2 rounded-full text-[11px] sm:text-xs font-extrabold tracking-wider uppercase whitespace-nowrap flex items-center gap-1.5 transition duration-150 cursor-pointer active:scale-95 z-20 border backdrop-blur-md shadow-md ${
            isFullBody
              ? "bg-[var(--primary)] border-[var(--primary)] text-white"
              : "bg-black/65 border-white/25 text-white hover:bg-black/85 hover:border-white/50"
          }`}
        >
          {isFullBody && <Check className="w-3.5 h-3.5 stroke-[3]" />}
          <span>Full Body</span>
        </button>

        {/* Subtle selected count cue inside bottom-left */}
        <div className="pointer-events-none absolute bottom-4 left-3.5 z-20 text-[11px] font-bold text-white/75">
          {isFullBody
            ? "All zones selected"
            : selectedZones.length === 0
              ? "Tap zones"
              : `${selectedZones.length} selected`}
        </div>
      </div>

      {isCalibrating && (
        <pre className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 text-[10px] text-[var(--fg-muted)] overflow-x-auto leading-relaxed">
          {JSON.stringify(
            points.map(({ id, x, y }) => ({ id, x, y })),
            null,
            2
          )}
        </pre>
      )}
    </div>
  );
}
