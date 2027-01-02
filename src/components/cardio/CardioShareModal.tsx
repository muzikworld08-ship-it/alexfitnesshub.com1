import React, { useEffect, useState } from "react";
import { Check, Copy, Download, Loader2, Share2, Sparkles, X } from "lucide-react";
import {
  CardioActivityRecord,
  GpsRoutePoint,
  ShareAspectRatio,
  ShareTemplateId
} from "../../types/cardio";
import {
  buildCardioShareLink,
  renderBrandedCardioShareImage,
  shareCardioActivityNativeOrWeb
} from "../../utils/cardioShareCanvas";
import { formatDurationClock, formatPace } from "../../utils/cardioAnalytics";

interface CardioShareModalProps {
  activity: CardioActivityRecord;
  routePoints?: GpsRoutePoint[];
  athleteName?: string;
  onClose: () => void;
}

const RATIOS: Array<{ id: ShareAspectRatio; label: string }> = [
  { id: "9:16", label: "9:16 Story" },
  { id: "1:1", label: "1:1 Feed" },
  { id: "16:9", label: "16:9 Banner" }
];

const TEMPLATES: Array<{ id: ShareTemplateId; label: string }> = [
  { id: "crimson_telemetry", label: "Crimson Telemetry" },
  { id: "obsidian_route", label: "Obsidian Route" },
  { id: "editorial_minimal", label: "Editorial Clean" }
];

export default function CardioShareModal({
  activity,
  routePoints,
  athleteName,
  onClose
}: CardioShareModalProps) {
  const [aspectRatio, setAspectRatio] = useState<ShareAspectRatio>("9:16");
  const [template, setTemplate] = useState<ShareTemplateId>("crimson_telemetry");
  const [motivationalLine, setMotivationalLine] = useState<string>(
    "DISCIPLINE TRACKED · BUILT AT ALEXFITNESSHUB"
  );
  const [rendering, setRendering] = useState<boolean>(true);
  const [rendered, setRendered] = useState<{ dataUrl: string; blob: Blob } | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const [sharing, setSharing] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    setRendering(true);
    renderBrandedCardioShareImage({
      activity,
      routePoints,
      aspectRatio,
      template,
      athleteName,
      motivationalLine
    })
      .then((res) => {
        if (active) setRendered(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setRendering(false);
      });
    return () => {
      active = false;
    };
  }, [activity, routePoints, aspectRatio, template, athleteName, motivationalLine]);

  const safeDistanceKm = Number.isFinite(Number(activity.distanceKm)) ? Number(activity.distanceKm) : 0;

  const handleDownload = () => {
    if (!rendered) return;
    const a = document.createElement("a");
    a.href = rendered.dataUrl;
    a.download = `alexfitnesshub_${activity.activityType}_${safeDistanceKm.toFixed(2)}km_${aspectRatio.replace(":", "x")}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleShare = async () => {
    if (!rendered) return;
    setSharing(true);
    try {
      await shareCardioActivityNativeOrWeb({
        activity,
        imageBlob: rendered.blob,
        dataUrl: rendered.dataUrl
      });
    } finally {
      setSharing(false);
    }
  };

  const handleCopySummary = async () => {
    const url = buildCardioShareLink(activity);
    const durationSec = Math.max(0, Number(activity.elapsedTimeSec) || 0, Number(activity.movingTimeSec) || 0);
    const summary =
      activity.visibility === "public"
        ? `${activity.title} · ${safeDistanceKm.toFixed(2)} km in ${formatDurationClock(
            durationSec
          )} (${formatPace(activity.avgPaceSecPerKm)}/km) — ${url}`
        : `${activity.title} · ${safeDistanceKm.toFixed(2)} km in ${formatDurationClock(
            durationSec
          )} (${formatPace(activity.avgPaceSecPerKm)}/km) — Tracked with ALEXFITNESSHUB`;
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-[140] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-3xl bg-white dark:bg-[#141416] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E5E5E5] dark:border-[#303030] flex items-center justify-between bg-[#F7F7F7] dark:bg-[#101012]">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#E10600]" />
            <h3 className="text-base sm:text-lg font-black uppercase tracking-tight">
              Share ALEXFITNESSHUB Achievement
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share preview"
            className="w-10 h-10 rounded-xl bg-white dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 grid md:grid-cols-12 gap-5 items-start">
          {/* Canvas Image Preview */}
          <div className="md:col-span-7 flex items-center justify-center rounded-2xl bg-[var(--background)] dark:bg-[#09090B] border border-[var(--border)] dark:border-neutral-800 p-4 min-h-[320px]">
            {rendering || !rendered ? (
              <div className="flex flex-col items-center gap-2 text-[var(--text-muted)] dark:text-neutral-400">
                <Loader2 className="w-6 h-6 animate-spin text-[#E10600]" />
                <span className="text-xs font-mono uppercase">Rendering Canvas Card...</span>
              </div>
            ) : (
              <img
                src={rendered.dataUrl}
                alt="Branded cardio share graphic"
                className="max-h-[54vh] w-auto rounded-xl shadow-2xl object-contain"
              />
            )}
          </div>

          {/* Controls */}
          <div className="md:col-span-5 space-y-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-mono font-bold uppercase text-[#666666] dark:text-neutral-400 block">
                Format Aspect Ratio
              </label>
              <div className="grid grid-cols-3 gap-2">
                {RATIOS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setAspectRatio(r.id)}
                    className={`min-h-[42px] px-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      aspectRatio === r.id
                        ? "bg-[#E10600] text-white border-[#E10600]"
                        : "bg-[#F7F7F7] dark:bg-[#1C1C1F] border-[#E5E5E5] dark:border-[#303030]"
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-mono font-bold uppercase text-[#666666] dark:text-neutral-400 block">
                ALEXFITNESSHUB Template
              </label>
              <div className="space-y-2">
                {TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTemplate(t.id)}
                    className={`w-full min-h-[42px] px-3.5 rounded-xl text-xs font-bold text-left border cursor-pointer ${
                      template === t.id
                        ? "bg-[#171717] dark:bg-white text-white dark:text-black border-transparent"
                        : "bg-[#F7F7F7] dark:bg-[#1C1C1F] border-[#E5E5E5] dark:border-[#303030]"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-mono font-bold uppercase text-[#666666] dark:text-neutral-400 block">
                Footer Tagline
              </label>
              <input
                type="text"
                maxLength={60}
                value={motivationalLine}
                onChange={(e) => setMotivationalLine(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030] text-xs font-mono"
              />
            </div>

            <div className="pt-2 space-y-2.5">
              <button
                type="button"
                disabled={!rendered || sharing}
                onClick={() => void handleShare()}
                className="w-full min-h-[46px] rounded-2xl bg-[#E10600] hover:bg-[#B80500] text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                <span>{sharing ? "Opening Share..." : "Share Image"}</span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={!rendered}
                  onClick={handleDownload}
                  className="min-h-[44px] rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1F] hover:bg-[#EFEFEF] dark:hover:bg-[#26262B] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#E10600]" />
                  <span>Download PNG</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopySummary()}
                  className="min-h-[44px] rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1F] hover:bg-[#EFEFEF] dark:hover:bg-[#26262B] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-4 h-4 text-emerald-500" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>
                    {copied
                      ? "Copied!"
                      : activity.visibility === "public"
                      ? "Copy Link"
                      : "Copy Stats"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
