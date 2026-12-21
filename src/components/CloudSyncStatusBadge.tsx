import React, { useEffect, useState } from "react";
import { CheckCircle2, CloudOff, Loader2, RefreshCw } from "lucide-react";
import {
  getCloudSyncSnapshot,
  retryPendingCloudSyncs,
  subscribeCloudSyncStatus,
  type CloudSyncSnapshot
} from "../services/firestoreScheduleSync";

interface CloudSyncStatusBadgeProps {
  className?: string;
  compact?: boolean;
}

export const CloudSyncStatusBadge: React.FC<CloudSyncStatusBadgeProps> = ({
  className = "",
  compact = false
}) => {
  const [snap, setSnap] = useState<CloudSyncSnapshot>(() => getCloudSyncSnapshot());
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    return subscribeCloudSyncStatus(setSnap);
  }, []);

  const handleRetry = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (retrying) return;
    setRetrying(true);
    try {
      await retryPendingCloudSyncs();
    } finally {
      setRetrying(false);
    }
  };

  if (snap.status === "idle" && !snap.lastSyncedAt && snap.queueSize === 0 && !snap.lastError) {
    return null;
  }

  const isPending = snap.status === "pending" || snap.pendingCount > 0 || retrying;
  const isError = !isPending && snap.status === "error";

  const label = isPending
    ? compact
      ? "Syncing…"
      : `Pending Sync${snap.queueSize > 0 ? ` (${snap.queueSize})` : ""}`
    : isError
    ? compact
      ? "Sync Error"
      : "Cloud Sync Error"
    : compact
    ? "Synced"
    : "Cloud Synced";

  const colorClasses = isPending
    ? "border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#F4D06F]"
    : isError
    ? "border-[#E53935]/50 bg-[#E53935]/15 text-[#FF8A80]"
    : "border-emerald-500/35 bg-emerald-500/10 text-emerald-300";

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider ${colorClasses} ${className}`}
      title={snap.lastError || (snap.lastSyncedAt ? `Last synced: ${new Date(snap.lastSyncedAt).toLocaleTimeString()}` : "Cloud Sync Status")}
      role="status"
      aria-live="polite"
    >
      {isPending ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
      ) : isError ? (
        <CloudOff className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
      )}
      <span className="truncate">{label}</span>
      {(isError || snap.queueSize > 0) && (
        <button
          type="button"
          onClick={handleRetry}
          disabled={retrying}
          className="ml-1 inline-flex items-center gap-1 rounded-lg border border-[var(--border)] dark:border-white/20 bg-black/40 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-white/10 active:scale-95 transition-all"
        >
          <RefreshCw className={`h-3 w-3 ${retrying ? "animate-spin" : ""}`} />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
};
