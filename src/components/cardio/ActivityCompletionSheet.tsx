import React, { useMemo, useRef, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  Heart,
  ImagePlus,
  Loader2,
  Mountain,
  Save,
  Sparkles,
  Trash2,
  X
} from "lucide-react";
import {
  CardioActivityRecord,
  CardioCompletionDraft,
  CardioPaceProfile
} from "../../types/cardio";
import {
  buildRoutePreview,
  computeCaloriesBurned,
  computeHeartRateZoneBreakdown,
  computeKmSplits,
  computePaceAndSpeed,
  computePaceZoneBreakdown,
  formatCardioLocalTimeWithZone,
  formatCardioTimeRange,
  formatDurationClock,
  formatPace,
  generateActivityIntelligence,
  getActivityConfig,
  redactRouteEndpoints,
  resolveDeviceTimeZone
} from "../../utils/cardioAnalytics";
import { captureNativePhoto } from "../../platform/nativeMedia";
import { isCapacitorNative } from "../../platform/apiClient";
import { saveCompletionCardioDraft } from "../../platform/nativeLocation";
import { uploadCardioPhoto } from "../../services/cardioService";
import CardioRouteMap from "./CardioRouteMap";

interface ActivityCompletionSheetProps {
  uid: string;
  userDisplayName: string;
  userUsername?: string;
  userPhotoUrl?: string;
  userWeightKg?: number;
  draft: CardioCompletionDraft;
  paceProfile: CardioPaceProfile;
  existingHistory: CardioActivityRecord[];
  onSaveActivity: (
    record: CardioActivityRecord,
    routePoints: CardioCompletionDraft["points"]
  ) => Promise<void>;
  onCancelDiscard: () => void;
}

export default function ActivityCompletionSheet({
  uid,
  userDisplayName,
  userUsername,
  userPhotoUrl,
  userWeightKg = 72,
  draft,
  paceProfile,
  existingHistory,
  onSaveActivity,
  onCancelDiscard
}: ActivityCompletionSheetProps) {
  const cfg = getActivityConfig(draft.activityType);

  const defaultTitle = useMemo(() => {
    if (draft.workoutContext?.exerciseName) {
      return draft.workoutContext.exerciseName;
    }
    const hr = new Date(draft.startTimeIso).getHours();
    const part =
      hr < 11 ? "Morning" : hr < 15 ? "Midday" : hr < 19 ? "Evening" : "Night";
    return `${part} ${cfg.label}`;
  }, [draft.startTimeIso, draft.workoutContext?.exerciseName, cfg.label]);

  const [title, setTitle] = useState<string>(defaultTitle);
  const [description, setDescription] = useState<string>("");
  const [distanceKmInput, setDistanceKmInput] = useState<string>(
    draft.distanceKm.toFixed(2)
  );
  const [manualHrAvg, setManualHrAvg] = useState<string>(
    draft.hasHeartRate && draft.heartRateAvg ? String(draft.heartRateAvg) : ""
  );
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveDistanceKm = useMemo(() => {
    const parsed = parseFloat(distanceKmInput);
    if (draft.isManualOrIndoor && Number.isFinite(parsed) && parsed >= 0) {
      return Number(parsed.toFixed(2));
    }
    return draft.distanceKm;
  }, [distanceKmInput, draft.isManualOrIndoor, draft.distanceKm]);

  const { avgPaceSecPerKm, avgSpeedKmh } = useMemo(
    () => computePaceAndSpeed(effectiveDistanceKm, draft.movingTimeSec),
    [effectiveDistanceKm, draft.movingTimeSec]
  );

  const caloriesBurned = useMemo(
    () => computeCaloriesBurned(draft.activityType, draft.movingTimeSec, userWeightKg),
    [draft.activityType, draft.movingTimeSec, userWeightKg]
  );

  const splits = useMemo(
    () => computeKmSplits(draft.points, avgPaceSecPerKm),
    [draft.points, avgPaceSecPerKm]
  );

  const paceZones = useMemo(
    () =>
      computePaceZoneBreakdown(
        splits,
        draft.movingTimeSec,
        avgPaceSecPerKm,
        paceProfile
      ),
    [splits, draft.movingTimeSec, avgPaceSecPerKm, paceProfile]
  );

  const resolvedHrAvg = useMemo(() => {
    const num = Number(manualHrAvg);
    if (Number.isFinite(num) && num >= 40 && num <= 220) {
      return Math.round(num);
    }
    return draft.hasHeartRate ? draft.heartRateAvg : undefined;
  }, [manualHrAvg, draft.hasHeartRate, draft.heartRateAvg]);

  const hasHeartRate = Boolean(resolvedHrAvg && resolvedHrAvg >= 40);

  const hrZones = useMemo(() => {
    if (!hasHeartRate || !resolvedHrAvg) return undefined;
    const sensorSamples = draft.points
      .map((p) => p.hr)
      .filter((x): x is number => typeof x === "number");
    const samples = sensorSamples.length > 0 ? sensorSamples : [resolvedHrAvg];
    return computeHeartRateZoneBreakdown(
      samples,
      draft.movingTimeSec,
      paceProfile.maxHrBpm || 190
    );
  }, [hasHeartRate, resolvedHrAvg, draft.points, draft.movingTimeSec, paceProfile.maxHrBpm]);

  const previewRecord: CardioActivityRecord = useMemo(() => {
    const cleanHandle = (userUsername || "").trim().replace(/^@+/, "");
    const safePhoto =
      userPhotoUrl && userPhotoUrl.length <= 1000 ? userPhotoUrl : undefined;
    return {
      id: draft.id,
      userId: uid,
      userDisplayName: userDisplayName || (cleanHandle ? `@${cleanHandle}` : "ALEXFITNESSHUB Athlete"),
      ...(cleanHandle ? { userUsername: cleanHandle } : {}),
      ...(safePhoto ? { userPhotoUrl: safePhoto } : {}),
      activityType: draft.activityType,
      title: title.trim() || defaultTitle,
      description: description.trim() || undefined,
      ...(draft.workoutContext?.workoutId ? { workoutId: draft.workoutContext.workoutId } : {}),
      ...(draft.workoutContext?.programId ? { programId: draft.workoutContext.programId } : {}),
      ...(draft.workoutContext?.dayId ? { dayId: draft.workoutContext.dayId } : {}),
      date: draft.endTimeIso,
      startTime: draft.startTimeIso,
      endTime: draft.endTimeIso,
      userTimeZone: draft.userTimeZone || resolveDeviceTimeZone(),
      localStartTimeLabel:
        draft.localStartTimeLabel ||
        formatCardioLocalTimeWithZone(draft.startTimeIso, draft.userTimeZone),
      localEndTimeLabel:
        draft.localEndTimeLabel ||
        formatCardioLocalTimeWithZone(draft.endTimeIso, draft.userTimeZone),
      distanceKm: effectiveDistanceKm,
      movingTimeSec: draft.movingTimeSec,
      elapsedTimeSec: draft.elapsedTimeSec,
      avgPaceSecPerKm,
      avgSpeedKmh,
      maxSpeedKmh: draft.maxSpeedKmh,
      caloriesBurned,
      elevationGainM: draft.elevationGainM,
      splits,
      paceZones: {
        zones: paceZones,
        calibratedThresholdSec: paceProfile.thresholdPaceSecPerKm
      },
      heartRateAvg: resolvedHrAvg,
      heartRateMax: draft.heartRateMax || resolvedHrAvg,
      heartRateZones: hrZones,
      hasHeartRate,
      routePreview: buildRoutePreview(
        visibility === "public"
          ? redactRouteEndpoints(draft.points, 150)
          : draft.points,
        40
      ),
      routePointCount: draft.points.length,
      photos,
      visibility,
      kudosCount: 0,
      commentCount: 0,
      moderationStatus: "active",
      isManualOrIndoor: draft.isManualOrIndoor,
      createdAt: draft.endTimeIso,
      updatedAt: new Date().toISOString()
    };
  }, [
      draft,
      uid,
      userDisplayName,
      userUsername,
      userPhotoUrl,
      title,
      defaultTitle,
      description,
      effectiveDistanceKm,
      avgPaceSecPerKm,
      avgSpeedKmh,
      caloriesBurned,
      splits,
      paceZones,
      paceProfile.thresholdPaceSecPerKm,
      resolvedHrAvg,
      hrZones,
      hasHeartRate,
      photos,
      visibility
    ]);

  const intelligence = useMemo(
    () => generateActivityIntelligence(previewRecord, existingHistory),
    [previewRecord, existingHistory]
  );

  const handlePhotoUpload = async (file: File) => {
    setErrorMsg(null);
    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg("Photo exceeds 15 MB size limit.");
      return;
    }
    setUploadingPhoto(true);
    try {
      const url = await uploadCardioPhoto(file, uid, draft.id, visibility);
      setPhotos((prev) => [...prev.slice(0, 5), url]);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed uploading workout photo.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleNativeCamera = async () => {
    try {
      const res = await captureNativePhoto("camera", `cardio_${draft.id}`);
      if (res?.file) {
        await handlePhotoUpload(res.file);
      }
    } catch (err: any) {
      setErrorMsg("Camera unavailable. Tap Choose Photo to continue.");
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await onSaveActivity(previewRecord, draft.points);
      saveCompletionCardioDraft(uid, null);
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not save activity. Please retry.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[125] bg-black/75 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-3xl my-4 rounded-3xl bg-white dark:bg-[#141416] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E5E5E5] dark:border-[#303030] flex items-center justify-between bg-[#F7F7F7] dark:bg-[#101012]">
          <div>
            <span className="text-[10px] font-mono font-bold uppercase text-[#E10600]">
              {cfg.label} · Session Complete
            </span>
            <h2 className="text-lg sm:text-xl font-black uppercase tracking-tight">
              Review &amp; Save Activity
            </h2>
            <p className="text-[11px] font-mono text-[#666666] dark:text-neutral-400 mt-0.5">
              {formatCardioTimeRange(draft.startTimeIso, draft.endTimeIso, draft.userTimeZone)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              saveCompletionCardioDraft(uid, null);
              onCancelDiscard();
            }}
            className="min-h-[40px] px-3 rounded-xl border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold text-[#666666] dark:text-neutral-400 hover:text-[#E10600] cursor-pointer flex items-center gap-1"
          >
            <X className="w-4 h-4" />
            <span>Discard</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-400/50 text-red-700 dark:text-red-300 text-xs font-bold">
              {errorMsg}
            </div>
          )}

          {/* Route Map */}
          <CardioRouteMap
            points={draft.points}
            liveTracking={false}
            heightClassName="h-56 sm:h-64"
            showSplitsPins
          />

          {/* Summary Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                Distance
              </span>
              {draft.isManualOrIndoor ? (
                <div className="flex items-center gap-1 mt-1">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={distanceKmInput}
                    onChange={(e) => setDistanceKmInput(e.target.value)}
                    className="w-24 px-2 py-1 rounded-lg bg-white dark:bg-[#111] border border-[#D4D4D4] dark:border-neutral-700 font-mono font-black text-lg"
                  />
                  <span className="text-xs font-mono font-bold">km</span>
                </div>
              ) : (
                <span className="text-xl font-black font-mono tabular-nums">
                  {effectiveDistanceKm.toFixed(2)} km
                </span>
              )}
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                Moving / Elapsed
              </span>
              <span className="text-xl font-black font-mono tabular-nums">
                {formatDurationClock(draft.movingTimeSec)}
              </span>
              <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400 block">
                Elapsed {formatDurationClock(draft.elapsedTimeSec)}
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                Avg Pace &amp; Speed
              </span>
              <span className="text-xl font-black font-mono tabular-nums">
                {formatPace(avgPaceSecPerKm)} /km
              </span>
              <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400 block">
                {avgSpeedKmh.toFixed(1)} km/h
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030]">
              <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                Calories &amp; Climb
              </span>
              <span className="text-xl font-black font-mono text-[#E10600] tabular-nums flex items-center gap-1">
                <Flame className="w-4 h-4" />
                {caloriesBurned}
              </span>
              <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400 flex items-center gap-1">
                <Mountain className="w-3 h-3 text-[#D4AF37]" /> +{draft.elevationGainM}m
              </span>
            </div>
          </div>

          {/* Title, Description & Optional Heart Rate */}
          <div className="space-y-3">
            <div>
              <label className="text-[11px] font-mono font-bold uppercase text-[#666666] dark:text-neutral-400 block mb-1">
                Activity Title
              </label>
              <input
                type="text"
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Morning Tempo Run"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030] text-sm font-bold focus:outline-none focus:border-[#E10600]"
              />
            </div>

            <div>
              <label className="text-[11px] font-mono font-bold uppercase text-[#666666] dark:text-neutral-400 block mb-1">
                Notes &amp; Effort Description
              </label>
              <textarea
                rows={2}
                maxLength={1500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="How did your legs, breathing, and pacing feel?"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030] text-sm focus:outline-none focus:border-[#E10600]"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030] space-y-1.5">
                <label className="text-[11px] font-mono font-bold uppercase text-[#666666] dark:text-neutral-400 flex items-center gap-1.5">
                  <Heart className="w-3.5 h-3.5 text-[#E10600]" />
                  <span>Optional Watch / Strap Avg HR (BPM)</span>
                </label>
                <input
                  type="number"
                  min={40}
                  max={220}
                  value={manualHrAvg}
                  onChange={(e) => setManualHrAvg(e.target.value)}
                  placeholder="Leave blank if no HR monitor used"
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#111] border border-[#D4D4D4] dark:border-neutral-700 text-sm font-mono"
                />
              </div>

              <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030] space-y-1.5">
                <span className="text-[11px] font-mono font-bold uppercase text-[#666666] dark:text-neutral-400 block">
                  Privacy Visibility
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setVisibility("private")}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer ${
                      visibility === "private"
                        ? "bg-[#171717] dark:bg-white text-white dark:text-black border-transparent"
                        : "bg-white dark:bg-[#111] border-[#D4D4D4] dark:border-neutral-700"
                    }`}
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Private</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility("public")}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border cursor-pointer ${
                      visibility === "public"
                        ? "bg-[#E10600] text-white border-[#E10600]"
                        : "bg-white dark:bg-[#111] border-[#D4D4D4] dark:border-neutral-700"
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Public Feed</span>
                  </button>
                </div>
                {visibility === "public" && (
                  <p className="text-[10px] text-[#666666] dark:text-neutral-400">
                    Privacy guard active: first &amp; last 150m of your GPS route are hidden on public previews.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Photo Attachments */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono font-bold uppercase text-[#666666] dark:text-neutral-400">
                Workout Photos ({photos.length}/6)
              </span>
              <div className="flex items-center gap-2">
                {isCapacitorNative() && (
                  <button
                    type="button"
                    onClick={() => void handleNativeCamera()}
                    disabled={uploadingPhoto}
                    className="min-h-[38px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-[#E10600]" />
                    <span>Camera</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingPhoto || photos.length >= 6}
                  className="min-h-[38px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  {uploadingPhoto ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5 text-[#E10600]" />
                  )}
                  <span>{uploadingPhoto ? "Uploading..." : "Add Photo"}</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void handlePhotoUpload(f);
                  }}
                />
              </div>
            </div>
            {photos.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {photos.map((url, idx) => (
                  <div key={url} className="relative aspect-square rounded-xl overflow-hidden border border-[var(--border)] dark:border-[#303030]">
                    <img src={url} alt={`Workout ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setPhotos((prev) => prev.filter((u) => u !== url))}
                      aria-label="Remove photo"
                      className="absolute top-1 right-1 p-1 rounded-lg bg-black/75 text-white cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Activity Intelligence Preview */}
          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#1A1A1E] border border-[#E5E5E5] dark:border-[#303030] space-y-2">
            <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase text-[#E10600]">
              <Sparkles className="w-4 h-4" />
              <span>Activity Intelligence Analysis</span>
            </div>
            <p className="text-xs font-bold text-[#171717] dark:text-white">
              {intelligence.comparisonSummary}
            </p>
            <div className="flex flex-wrap gap-2 text-[11px] font-mono">
              <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#111] border border-[#E5E5E5] dark:border-[#303030]">
                Split Profile: {intelligence.splitTrendLabel}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#111] border border-[#E5E5E5] dark:border-[#303030]">
                Consistency: {intelligence.paceConsistencyLabel}
              </span>
            </div>
          </div>

          {/* KM Splits Preview */}
          {splits.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-mono font-bold uppercase text-[#666666] dark:text-neutral-400">
                Kilometer Splits ({splits.length})
              </h3>
              <div className="rounded-2xl border border-[#E5E5E5] dark:border-[#303030] overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F7F7F7] dark:bg-[#1C1C1F] font-mono text-[10px] uppercase text-[#666666] dark:text-neutral-400">
                    <tr>
                      <th className="p-2.5">KM</th>
                      <th className="p-2.5">Pace</th>
                      <th className="p-2.5">Speed</th>
                      <th className="p-2.5">Elev</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E5E5] dark:divide-[#303030]">
                    {splits.map((s) => (
                      <tr key={s.kmIndex}>
                        <td className="p-2.5 font-mono font-bold">
                          {s.distanceKm === 1 ? s.kmIndex : `${s.kmIndex} (${s.distanceKm}km)`}
                        </td>
                        <td className="p-2.5 font-mono font-bold text-[#E10600]">
                          {formatPace(s.paceSecPerKm)} /km
                        </td>
                        <td className="p-2.5 font-mono">{s.speedKmh.toFixed(1)} km/h</td>
                        <td className="p-2.5 font-mono">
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

        {/* Footer CTA */}
        <div className="px-5 py-4 border-t border-[#E5E5E5] dark:border-[#303030] bg-[#F7F7F7] dark:bg-[#101012] flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="w-full sm:w-auto min-h-[48px] px-8 rounded-2xl bg-[#E10600] hover:bg-[#B80500] disabled:opacity-60 text-white font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? "Saving Activity..." : "Save Activity"}</span>
            <CheckCircle2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
