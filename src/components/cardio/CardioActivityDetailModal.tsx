import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  Edit3,
  Eye,
  EyeOff,
  Flame,
  Heart,
  Loader2,
  Mountain,
  Share2,
  Sparkles,
  Trash2,
  X
} from "lucide-react";
import { CardioActivityRecord, GpsRoutePoint } from "../../types/cardio";
import {
  formatCardioTimeRange,
  formatDurationClock,
  formatPace,
  generateActivityIntelligence,
  getActivityConfig,
  redactRouteEndpoints
} from "../../utils/cardioAnalytics";
import { loadActivityRoutePoints } from "../../services/cardioService";
import CardioRouteMap from "./CardioRouteMap";

interface CardioActivityDetailModalProps {
  activity: CardioActivityRecord;
  allActivities: CardioActivityRecord[];
  isOwner: boolean;
  onUpdateMetadata?: (
    activityId: string,
    updates: Partial<Pick<CardioActivityRecord, "title" | "description" | "visibility">>
  ) => Promise<void>;
  onDelete?: (activityId: string) => Promise<void>;
  onOpenShare: (activity: CardioActivityRecord, routePoints: GpsRoutePoint[]) => void;
  onClose: () => void;
}

export default function CardioActivityDetailModal({
  activity,
  allActivities,
  isOwner,
  onUpdateMetadata,
  onDelete,
  onOpenShare,
  onClose
}: CardioActivityDetailModalProps) {
  const cfg = getActivityConfig(activity.activityType);
  const [routePoints, setRoutePoints] = useState<GpsRoutePoint[]>(() =>
    (activity.routePreview || []).map((p, idx) => ({
      lat: p.lat,
      lng: p.lng,
      timestamp: Date.now() + idx * 1000
    }))
  );
  const [loadingRoute, setLoadingRoute] = useState<boolean>(true);
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editTitle, setEditTitle] = useState<string>(activity.title);
  const [editDesc, setEditDesc] = useState<string>(activity.description || "");
  const [editVis, setEditVis] = useState<"private" | "public">(activity.visibility);
  const [savingEdit, setSavingEdit] = useState<boolean>(false);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    const skipRemote =
      activity.isManualOrIndoor === true ||
      (activity.routePointCount || 0) <= 0 ||
      activity.syncState === "pending";
    setLoadingRoute(true);
    loadActivityRoutePoints(activity.id, { skipRemote })
      .then((pts) => {
        if (active && pts.length > 0) {
          setRoutePoints(isOwner ? pts : redactRouteEndpoints(pts, 150));
        }
      })
      .finally(() => {
        if (active) setLoadingRoute(false);
      });
    return () => {
      active = false;
    };
  }, [activity.id, activity.isManualOrIndoor, activity.routePointCount, activity.syncState, isOwner]);

  const intelligence = useMemo(
    () => generateActivityIntelligence(activity, allActivities),
    [activity, allActivities]
  );

  const handleSaveEdit = async () => {
    if (!onUpdateMetadata) return;
    setSavingEdit(true);
    try {
      await onUpdateMetadata(activity.id, {
        title: editTitle.trim() || activity.title,
        description: editDesc.trim(),
        visibility: editVis
      });
      setIsEditing(false);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!onDelete) return;
    setDeleting(true);
    try {
      await onDelete(activity.id);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-4xl my-4 rounded-3xl bg-white dark:bg-[#141416] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E5E5E5] dark:border-[#303030] bg-[#F7F7F7] dark:bg-[#101012] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono font-bold uppercase text-[#E10600]">
              <span>{cfg.label}</span>
              <span>·</span>
              <span>{new Date(activity.date).toLocaleDateString()}</span>
              {(activity.startTime || activity.endTime) && (
                <>
                  <span>·</span>
                  <span>
                    {formatCardioTimeRange(
                      activity.startTime || activity.date,
                      activity.endTime || activity.date,
                      activity.userTimeZone
                    )}
                  </span>
                </>
              )}
              <span className="px-2 py-0.5 rounded bg-black/10 dark:bg-white/10 text-[#171717] dark:text-neutral-200">
                {activity.visibility === "public" ? "Public" : "Private"}
              </span>
              {activity.syncState === "pending" ? (
                <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-500 border border-amber-500/30">
                  Waiting to sync
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                  Synced
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-black tracking-tight truncate mt-0.5">
              {activity.title}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenShare(activity, routePoints)}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span className="hidden sm:inline">Share</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close activity detail"
              className="w-10 h-10 rounded-xl bg-white dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scroll Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Interactive Map */}
          <div className="relative">
            <CardioRouteMap
              points={routePoints}
              liveTracking={false}
              heightClassName="h-64 sm:h-80"
              showSplitsPins
            />
            {loadingRoute && (
              <div className="absolute bottom-3 left-3 z-20 px-2.5 py-1 rounded-lg bg-black/75 text-white text-[10px] font-mono flex items-center gap-1.5">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Loading high-res route...</span>
              </div>
            )}
          </div>

          {/* Core Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                Distance
              </span>
              <span className="text-xl font-black font-mono tabular-nums">
                {(Number.isFinite(Number(activity.distanceKm)) ? Number(activity.distanceKm) : 0).toFixed(2)} km
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                Moving Time
              </span>
              <span className="text-xl font-black font-mono tabular-nums">
                {formatDurationClock(activity.movingTimeSec)}
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                Avg Pace
              </span>
              <span className="text-xl font-black font-mono tabular-nums text-[#E10600]">
                {formatPace(activity.avgPaceSecPerKm)} /km
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                Speed (Avg/Max)
              </span>
              <span className="text-lg font-black font-mono tabular-nums">
                {(Number.isFinite(Number(activity.avgSpeedKmh)) ? Number(activity.avgSpeedKmh) : 0).toFixed(1)} / {(Number.isFinite(Number(activity.maxSpeedKmh)) ? Number(activity.maxSpeedKmh) : 0).toFixed(1)}
              </span>
            </div>
            <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                Calories &amp; Climb
              </span>
              <span className="text-lg font-black font-mono tabular-nums flex items-center gap-1">
                <Flame className="w-4 h-4 text-[#E10600]" /> {activity.caloriesBurned}
                <Mountain className="w-3.5 h-3.5 text-[#D4AF37] ml-1" /> +{activity.elevationGainM}m
              </span>
            </div>
          </div>

          {/* Description & Owner Controls */}
          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030] space-y-3">
            {isEditing ? (
              <div className="space-y-3">
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-[#111] border border-[#D4D4D4] dark:border-neutral-700 text-sm font-bold"
                />
                <textarea
                  rows={2}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  placeholder="Add description or workout notes..."
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#111] border border-[#D4D4D4] dark:border-neutral-700 text-sm"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditVis("private")}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      editVis === "private"
                        ? "bg-[#171717] dark:bg-white text-white dark:text-black"
                        : "bg-white dark:bg-[#111] border border-[#D4D4D4] dark:border-neutral-700"
                    }`}
                  >
                    <EyeOff className="w-3.5 h-3.5" /> Private
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditVis("public")}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                      editVis === "public"
                        ? "bg-[#E10600] text-white"
                        : "bg-white dark:bg-[#111] border border-[#D4D4D4] dark:border-neutral-700"
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" /> Public
                  </button>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() => void handleSaveEdit()}
                    className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" /> Save Changes
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="min-h-[40px] px-4 rounded-xl bg-neutral-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs sm:text-sm text-[#525252] dark:text-neutral-300 leading-relaxed">
                  {activity.description || "No session description added."}
                </p>
                {isOwner && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsEditing(true)}
                      className="min-h-[36px] px-3 rounded-xl bg-white dark:bg-[#111] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>
                    {onDelete && (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="min-h-[36px] px-3 rounded-xl bg-white dark:bg-[#111] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold text-red-500 flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {confirmDelete && (
              <div className="p-3 rounded-xl bg-red-950/30 border border-red-500/40 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-red-400">
                  Permanently delete this activity &amp; GPS track?
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="px-3 py-1.5 rounded-lg bg-neutral-800 text-white text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void handleConfirmDelete()}
                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                  >
                    {deleting ? "Deleting..." : "Confirm Delete"}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Activity Intelligence Report */}
          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030] space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-mono font-black uppercase text-[#E10600]">
              <Sparkles className="w-4 h-4" />
              <span>Activity Intelligence Report</span>
            </div>
            <p className="text-sm font-bold">{intelligence.comparisonSummary}</p>
            <div className="flex flex-wrap gap-2 text-[11px] font-mono">
              <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#111] border border-[#E5E5E5] dark:border-[#303030]">
                {intelligence.splitTrendLabel}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#111] border border-[#E5E5E5] dark:border-[#303030]">
                {intelligence.paceConsistencyLabel}
              </span>
              {intelligence.dominantPaceZone && (
                <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#111] border border-[#E5E5E5] dark:border-[#303030]">
                  Primary Zone: {intelligence.dominantPaceZone}
                </span>
              )}
            </div>
            <ul className="space-y-1 text-xs text-[#666666] dark:text-neutral-300 list-disc pl-4">
              {intelligence.recommendations.map((rec, i) => (
                <li key={i}>{rec}</li>
              ))}
            </ul>
          </div>

          {/* Pace Zone Breakdown */}
          {activity.paceZones?.zones && activity.paceZones.zones.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-mono font-bold uppercase text-[#666666] dark:text-neutral-400">
                Pace Zone Effort Distribution
              </h3>
              <div className="space-y-2">
                {activity.paceZones.zones.map((z) => (
                  <div key={z.zoneId} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>
                        {z.zoneId} {z.name}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatDurationClock(z.seconds)} ({z.percent}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EFEFEF] dark:bg-[#111] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${z.percent}%`, backgroundColor: z.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Heart Rate Breakdown (Strictly sensor-backed) */}
          {activity.hasHeartRate && activity.heartRateZones && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-mono font-bold uppercase text-[#666666] dark:text-neutral-400 flex items-center gap-1.5">
                <Heart className="w-3.5 h-3.5 text-[#E10600]" />
                <span>
                  Heart Rate Summary (Avg {activity.heartRateAvg} bpm
                  {activity.heartRateMax ? ` · Max ${activity.heartRateMax} bpm` : ""})
                </span>
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {activity.heartRateZones.map((hz) => (
                  <div
                    key={hz.zoneId}
                    className="p-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030]"
                  >
                    <div className="text-[10px] font-mono font-bold" style={{ color: hz.color }}>
                      {hz.zoneId} · {hz.percent}%
                    </div>
                    <div className="text-xs font-bold">{hz.name}</div>
                    <div className="text-[10px] font-mono text-[#666666] dark:text-neutral-400">
                      {hz.minBpm}–{hz.maxBpm} bpm
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Photos Gallery */}
          {activity.photos && activity.photos.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-mono font-bold uppercase text-[#666666] dark:text-neutral-400">
                Session Photos
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {activity.photos.map((url, idx) => (
                  <img
                    key={url}
                    src={url}
                    alt={`Activity snapshot ${idx + 1}`}
                    className="w-full h-44 object-cover rounded-2xl border border-[var(--border)] dark:border-[#303030]"
                  />
                ))}
              </div>
            </div>
          )}

          {/* KM Splits */}
          {activity.splits && activity.splits.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-mono font-bold uppercase text-[#666666] dark:text-neutral-400">
                Kilometer Splits ({activity.splits.length})
              </h3>
              <div className="rounded-2xl border border-[#E5E5E5] dark:border-[#303030] overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F7F7] dark:bg-[#1C1C1F] font-mono text-[10px] uppercase text-[#666666] dark:text-neutral-400">
                    <tr>
                      <th className="p-3">Split</th>
                      <th className="p-3">Time</th>
                      <th className="p-3">Pace</th>
                      <th className="p-3">Speed</th>
                      <th className="p-3">Elev</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5] dark:divide-[#303030]">
                    {activity.splits.map((s) => (
                      <tr key={s.kmIndex}>
                        <td className="p-3 font-mono font-bold">
                          {s.distanceKm === 1 ? `KM ${s.kmIndex}` : `KM ${s.kmIndex} (${s.distanceKm}km)`}
                        </td>
                        <td className="p-3 font-mono">{formatDurationClock(s.durationSec)}</td>
                        <td className="p-3 font-mono font-bold text-[#E10600]">
                          {formatPace(s.paceSecPerKm)} /km
                        </td>
                        <td className="p-3 font-mono">{(Number.isFinite(Number(s.speedKmh)) ? Number(s.speedKmh) : 0).toFixed(1)} km/h</td>
                        <td className="p-3 font-mono">
                          {s.elevationDiffM >= 0 ? `+${s.elevationDiffM}m` : `${s.elevationDiffM}m`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
