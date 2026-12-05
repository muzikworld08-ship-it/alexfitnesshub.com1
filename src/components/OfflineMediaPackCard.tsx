import React, { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, CloudOff, Download, HardDrive, Trash2, X } from "lucide-react";
import { useCentralizedExercises } from "../hooks/useCentralizedExercises";
import {
  clearOfflineMediaCache,
  downloadWorkoutMediaPack,
  getOfflineCacheStats,
  OFFLINE_MEDIA_UPDATED_EVENT,
  OfflineCacheStats,
  OfflineDownloadProgress
} from "../services/offlineMediaCache";
import { triggerHaptic } from "../platform/nativeBridge";
import { resolveAdminMediaUrl } from "../lib/mediaStorage";
import { resolveAuthenticExercise } from "../data/authoritativeExerciseMap";

interface OfflineMediaPackCardProps {
  className?: string;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0.0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${mb.toFixed(1)} MB`;
}

export const OfflineMediaPackCard: React.FC<OfflineMediaPackCardProps> = ({ className = "" }) => {
  const { exercises } = useCentralizedExercises();
  const [stats, setStats] = useState<OfflineCacheStats>(() => getOfflineCacheStats());
  const [isDownloading, setIsDownloading] = useState(false);
  const [progress, setProgress] = useState<OfflineDownloadProgress | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const onStatsUpdated = (event: Event) => {
      const detail = (event as CustomEvent<OfflineCacheStats>)?.detail;
      if (detail && typeof detail.fileCount === "number") {
        setStats(detail);
      } else {
        setStats(getOfflineCacheStats());
      }
    };
    window.addEventListener(OFFLINE_MEDIA_UPDATED_EVENT, onStatsUpdated);
    return () => window.removeEventListener(OFFLINE_MEDIA_UPDATED_EVENT, onStatsUpdated);
  }, []);

  const customMediaItems = useMemo(() => {
    const seen = new Set<string>();
    const items: Array<{ url: string; exerciseId: string; exerciseName: string }> = [];
    for (const ex of exercises || []) {
      const candidate = (ex?.customMediaUrl || ex?.gifUrl || ex?.imageUrl || "").trim();
      if (!candidate || candidate.startsWith("data:") || candidate.startsWith("blob:")) continue;
      const authentic = resolveAuthenticExercise(ex?.name || ex?.id || "", candidate, ex?.category);
      const resolvedUrl = resolveAdminMediaUrl((authentic?.gifUrl || candidate).trim());
      if (!resolvedUrl || resolvedUrl.startsWith("data:") || resolvedUrl.startsWith("blob:")) continue;
      if (seen.has(resolvedUrl)) continue;
      seen.add(resolvedUrl);
      items.push({
        url: resolvedUrl,
        exerciseId: ex.id,
        exerciseName: ex.name
      });
    }
    return items;
  }, [exercises]);

  const handleDownloadPack = async () => {
    if (isDownloading) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setFeedback("You are currently offline. Reconnect to download workout GIFs.");
      setTimeout(() => setFeedback(null), 4000);
      return;
    }
    if (customMediaItems.length === 0) {
      setFeedback("No custom workout GIFs available to cache yet.");
      setTimeout(() => setFeedback(null), 3500);
      return;
    }

    void triggerHaptic("medium");
    setConfirmClear(false);
    setFeedback(null);
    setIsDownloading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const result = await downloadWorkoutMediaPack(
        customMediaItems,
        (next) => setProgress(next),
        controller.signal
      );
      setStats(getOfflineCacheStats());
      if (controller.signal.aborted) {
        setFeedback(`Paused offline sync (${result.completed} of ${result.total} saved).`);
      } else if (result.failed > 0 && result.completed === 0) {
        setFeedback("Unable to fetch GIF files right now. Check connection or CORS access.");
      } else {
        setFeedback(`Saved ${result.completed} custom drill GIFs for offline gym playback.`);
      }
    } finally {
      abortControllerRef.current = null;
      setIsDownloading(false);
    }
  };

  const handleCancelDownload = () => {
    abortControllerRef.current?.abort();
  };

  const handleClearCache = async () => {
    void triggerHaptic("light");
    await clearOfflineMediaCache();
    setStats(getOfflineCacheStats());
    setConfirmClear(false);
    setProgress(null);
    setFeedback("Offline workout GIF cache cleared.");
    setTimeout(() => setFeedback(null), 3000);
  };

  const pct = progress && progress.total > 0
    ? Math.min(100, Math.round(((progress.completed + progress.failed) / progress.total) * 100))
    : 0;

  return (
    <div className={`rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs text-left flex flex-col justify-between gap-4 ${className}`}>
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#090d16] text-white flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5 text-[#E53935]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black uppercase tracking-tight text-[#090d16]">
                Offline Workout GIF Pack
              </h3>
              <p className="text-xs text-slate-500">
                Save your custom exercises locally for gym &amp; airplane mode
              </p>
            </div>
          </div>
          {stats.fileCount > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-xl shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Ready
            </span>
          )}
        </div>

        {/* Metrics Summary */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Cached Drills
            </span>
            <span className="text-xl font-black text-[#090d16] tabular-nums">
              {stats.fileCount}
              <span className="text-xs font-bold text-slate-400 ml-1">
                / {customMediaItems.length}
              </span>
            </span>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Device Storage
            </span>
            <span className="text-xl font-black text-[#090d16] tabular-nums">
              {formatBytes(stats.totalBytes)}
            </span>
          </div>
        </div>

        {/* Live Download Progress Bar */}
        {isDownloading && progress && (
          <div className="space-y-1.5 rounded-2xl bg-slate-50 border border-slate-200 p-3">
            <div className="flex items-center justify-between text-xs font-bold text-[#090d16]">
              <span className="truncate max-w-[200px]">
                Saving: {progress.currentLabel || "Workout Drill"}
              </span>
              <span className="tabular-nums text-[#E53935]">
                {progress.completed + progress.failed}/{progress.total} ({pct}%)
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full bg-[#E53935] transition-all duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}

        {feedback && (
          <p className="text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-xl px-3 py-2">
            {feedback}
          </p>
        )}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        {isDownloading ? (
          <button
            type="button"
            onClick={handleCancelDownload}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#090d16] hover:bg-slate-800 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Stop Download</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleDownloadPack}
            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download Offline Pack</span>
          </button>
        )}

        {stats.fileCount > 0 && !isDownloading && (
          confirmClear ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleClearCache}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#090d16] text-white text-xs font-bold uppercase cursor-pointer"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold uppercase cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              aria-label="Clear offline workout cache"
              className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-red-50 border border-slate-200 hover:border-red-200 text-slate-700 hover:text-[#E53935] text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          )
        )}

        {stats.fileCount === 0 && !isDownloading && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
            <CloudOff className="w-3.5 h-3.5" />
            Custom drills only
          </span>
        )}
      </div>
    </div>
  );
};

export default OfflineMediaPackCard;
