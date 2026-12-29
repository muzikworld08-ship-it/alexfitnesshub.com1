import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import {
  Activity,
  Gauge,
  Heart,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp
} from "lucide-react";
import {
  CardioActivityRecord,
  CardioActivityType,
  CardioPaceProfile
} from "../../types/cardio";
import {
  buildDefaultPaceProfile,
  calibrateThresholdFromBenchmark,
  CARDIO_ACTIVITY_LIST,
  computeHeartRateZoneBreakdown,
  computePaceZoneBreakdown,
  formatDurationClock,
  formatPace,
  getActivityConfig,
  summarizeCardioPeriod
} from "../../utils/cardioAnalytics";

interface CardioDashboardChartsProps {
  uid: string;
  activities: CardioActivityRecord[];
  paceProfile: CardioPaceProfile;
  onSavePaceProfile: (next: CardioPaceProfile) => Promise<void>;
}

const FILTER_OPTIONS: Array<{ id: CardioActivityType | "all"; label: string }> = [
  { id: "all", label: "All Cardio" },
  { id: "running", label: "Running" },
  { id: "walking", label: "Walking" },
  { id: "cycling", label: "Cycling" },
  { id: "hiking", label: "Hiking" },
  { id: "trail_running", label: "Trail Run" }
];

export default function CardioDashboardCharts({
  uid,
  activities,
  paceProfile,
  onSavePaceProfile
}: CardioDashboardChartsProps) {
  const [period, setPeriod] = useState<"week" | "month" | "year">("month");
  const [activityFilter, setActivityFilter] = useState<CardioActivityType | "all">("all");
  const [showCalibrator, setShowCalibrator] = useState<boolean>(false);
  const [benchType, setBenchType] = useState<"5k" | "10k" | "manual">(
    paceProfile.benchmarkType || "5k"
  );
  const [benchMinutes, setBenchMinutes] = useState<number>(
    Math.max(10, Math.round((paceProfile.benchmarkTimeSec || 1500) / 60))
  );
  const [manualThreshSec, setManualThreshSec] = useState<number>(
    paceProfile.thresholdPaceSecPerKm || 315
  );
  const [maxHrInput, setMaxHrInput] = useState<number>(paceProfile.maxHrBpm || 190);
  const [savingCalib, setSavingCalib] = useState<boolean>(false);

  const summary = useMemo(
    () => summarizeCardioPeriod(activities, period, activityFilter),
    [activities, period, activityFilter]
  );

  const filteredActivities = useMemo(() => {
    const days = period === "week" ? 7 : period === "month" ? 30 : 365;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    return activities.filter((a) => {
      const matchCat = activityFilter === "all" || a.activityType === activityFilter;
      return matchCat && new Date(a.date).getTime() >= cutoff;
    });
  }, [activities, period, activityFilter]);

  const timeSeriesData = useMemo(() => {
    const bucketCount = period === "week" ? 7 : period === "month" ? 10 : 12;
    const now = new Date();
    const buckets: Array<{ label: string; km: number; sessions: number }> = [];

    if (period === "week") {
      for (let i = bucketCount - 1; i >= 0; i--) {
        const d = new Date(now.getTime() - i * 86400000);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const dayActs = filteredActivities.filter((a) => String(a.date || "").slice(0, 10) === key);
        buckets.push({
          label: d.toLocaleDateString(undefined, { weekday: "short" }),
          km: Number(dayActs.reduce((s, a) => s + a.distanceKm, 0).toFixed(2)),
          sessions: dayActs.length
        });
      }
      return buckets;
    }

    if (period === "month") {
      for (let b = 9; b >= 0; b--) {
        const end = now.getTime() - b * 3 * 86400000;
        const start = end - 3 * 86400000;
        const acts = filteredActivities.filter((a) => {
          const t = new Date(a.date).getTime();
          return t >= start && t <= end;
        });
        buckets.push({
          label: new Date(end).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
          km: Number(acts.reduce((s, a) => s + a.distanceKm, 0).toFixed(2)),
          sessions: acts.length
        });
      }
      return buckets;
    }

    // Year by month
    for (let m = 11; m >= 0; m--) {
      const target = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const yr = target.getFullYear();
      const mo = target.getMonth();
      const acts = filteredActivities.filter((a) => {
        const d = new Date(a.date);
        return d.getFullYear() === yr && d.getMonth() === mo;
      });
      buckets.push({
        label: target.toLocaleDateString(undefined, { month: "short" }),
        km: Number(acts.reduce((s, a) => s + a.distanceKm, 0).toFixed(1)),
        sessions: acts.length
      });
    }
    return buckets;
  }, [filteredActivities, period]);

  const aggregatePaceZones = useMemo(() => {
    const totals = new Map<string, number>();
    paceProfile.zones.forEach((z) => totals.set(z.id, 0));

    for (const act of filteredActivities) {
      const zList = computePaceZoneBreakdown(
        act.splits || [],
        act.movingTimeSec,
        act.avgPaceSecPerKm,
        paceProfile
      );
      for (const z of zList) {
        totals.set(z.zoneId, (totals.get(z.zoneId) || 0) + z.seconds);
      }
    }

    const totalSec = Math.max(
      1,
      Array.from(totals.values()).reduce((a, b) => a + b, 0)
    );
    return paceProfile.zones.map((z) => {
      const sec = totals.get(z.id) || 0;
      return {
        zoneId: z.id,
        name: `${z.id} ${z.name}`,
        minutes: Number((sec / 60).toFixed(1)),
        percent: filteredActivities.length > 0 ? Math.round((sec / totalSec) * 100) : 0,
        color: z.color
      };
    });
  }, [filteredActivities, paceProfile]);

  const aggregateHrZones = useMemo(() => {
    const hrActs = filteredActivities.filter(
      (a) => a.hasHeartRate && typeof a.heartRateAvg === "number" && a.heartRateAvg > 40
    );
    if (hrActs.length === 0) return null;
    const samples = hrActs.map((a) => a.heartRateAvg as number);
    const totalSec = hrActs.reduce((s, a) => s + a.movingTimeSec, 0);
    return computeHeartRateZoneBreakdown(samples, totalSec, paceProfile.maxHrBpm || 190);
  }, [filteredActivities, paceProfile.maxHrBpm]);

  const handleSaveCalibration = async () => {
    setSavingCalib(true);
    try {
      const thresholdSec =
        benchType === "manual"
          ? Math.max(150, Math.min(900, manualThreshSec))
          : calibrateThresholdFromBenchmark(benchType, Math.max(600, benchMinutes * 60));
      const updated: CardioPaceProfile = {
        ...buildDefaultPaceProfile(uid, thresholdSec, benchType, benchMinutes * 60),
        maxHrBpm: Math.max(140, Math.min(220, maxHrInput))
      };
      await onSavePaceProfile(updated);
      setShowCalibrator(false);
    } finally {
      setSavingCalib(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Period & Modality Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-2xl p-4">
        <div className="flex items-center gap-1.5">
          {(["week", "month", "year"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer ${
                period === p
                  ? "bg-[#E10600] text-white"
                  : "bg-[#F7F7F7] dark:bg-[#141414] text-[#666666] dark:text-neutral-300"
              }`}
            >
              {p === "week" ? "Weekly" : p === "month" ? "Monthly" : "Yearly"}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILTER_OPTIONS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setActivityFilter(f.id)}
              className={`min-h-[36px] px-3 rounded-xl text-[11px] font-bold border cursor-pointer ${
                activityFilter === f.id
                  ? "bg-[#171717] dark:bg-white text-white dark:text-black border-transparent"
                  : "bg-[#F7F7F7] dark:bg-[#141414] border-[#E5E5E5] dark:border-[#303030] text-[#666666] dark:text-neutral-300"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Period KPI Cards + Previous-Period Comparison */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
          <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400">
            Distance ({period})
          </span>
          <div className="text-2xl font-black font-mono tabular-nums mt-1">
            {summary.totalDistanceKm.toFixed(1)} KM
          </div>
          {summary.distanceDeltaPct !== null && (
            <div
              className={`text-[11px] font-mono font-bold mt-1 flex items-center gap-1 ${
                summary.distanceDeltaPct >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"
              }`}
            >
              {summary.distanceDeltaPct >= 0 ? (
                <TrendingUp className="w-3 h-3" />
              ) : (
                <TrendingDown className="w-3 h-3" />
              )}
              <span>
                {summary.distanceDeltaPct >= 0 ? "+" : ""}
                {summary.distanceDeltaPct}% vs prev {period}
              </span>
            </div>
          )}
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
          <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400">
            Active Time
          </span>
          <div className="text-2xl font-black font-mono tabular-nums mt-1">
            {formatDurationClock(summary.totalMovingSec)}
          </div>
          <div className="text-[11px] font-mono text-[#666666] dark:text-neutral-400 mt-1">
            {(summary.totalMovingSec / 3600).toFixed(1)} hrs · {summary.sessionsCount} sessions
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
          <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400">
            Average Pace
          </span>
          <div className="text-2xl font-black font-mono tabular-nums mt-1 text-[#E10600]">
            {formatPace(summary.avgPaceSecPerKm)} /km
          </div>
          <div className="text-[11px] font-mono text-[#666666] dark:text-neutral-400 mt-1">
            +{summary.elevationGainM}m climb
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
          <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400">
            Calories Burned
          </span>
          <div className="text-2xl font-black font-mono tabular-nums mt-1">
            {summary.totalCalories.toLocaleString()} kcal
          </div>
          {summary.sessionsDeltaPct !== null && (
            <div className="text-[11px] font-mono text-[#666666] dark:text-neutral-400 mt-1">
              {summary.sessionsDeltaPct >= 0 ? "+" : ""}
              {summary.sessionsDeltaPct}% session frequency
            </div>
          )}
        </div>
      </div>

      {/* Distance Timeline Chart */}
      <div className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black uppercase tracking-tight flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#E10600]" />
            <span>Distance Trajectory (KM)</span>
          </h3>
          <span className="text-[11px] font-mono text-[#666666] dark:text-neutral-400 uppercase">
            {filteredActivities.length} sessions
          </span>
        </div>

        {filteredActivities.length === 0 ? (
          <div className="h-44 w-full flex flex-col items-center justify-center rounded-2xl bg-[var(--surface-2)] border border-dashed border-[var(--line)] text-center px-4">
            <p className="text-sm font-bold text-[var(--fg)]">No data yet</p>
            <p className="text-xs text-[var(--fg-muted)] mt-1">
              Complete a cardio session to see your distance trajectory.
            </p>
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeSeriesData}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} width={36} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--surface)",
                    borderColor: "var(--border)",
                    borderRadius: "12px",
                    color: "var(--text)",
                    fontSize: "12px"
                  }}
                />
                <Bar dataKey="km" name="Distance (KM)" fill="#E10600" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Category Breakdown & 6-Zone Pace Distribution */}
      <div className="grid lg:grid-cols-2 gap-5">
        {/* Modality Split */}
        <div className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 space-y-4">
          <h3 className="text-sm font-black uppercase tracking-tight">
            Category Breakdown ({period})
          </h3>
          {Object.keys(summary.byCategory).length === 0 ? (
            <p className="text-xs text-[#666666] dark:text-neutral-400 py-6 text-center">
              No cardio sessions recorded in this timeframe yet.
            </p>
          ) : (
            <div className="space-y-3">
              {CARDIO_ACTIVITY_LIST.filter((c) => summary.byCategory[c.id]).map((c) => {
                const stats = summary.byCategory[c.id];
                const pct =
                  summary.totalDistanceKm > 0
                    ? Math.round((stats.distanceKm / summary.totalDistanceKm) * 100)
                    : 0;
                return (
                  <div key={c.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>
                        {c.label} ({stats.sessions})
                      </span>
                      <span className="font-mono tabular-nums">
                        {stats.distanceKm.toFixed(2)} km · {formatDurationClock(stats.movingSec)}
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#EFEFEF] dark:bg-[#111] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.max(4, pct)}%`, backgroundColor: c.accentHex }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 6 Pace Zones */}
        <div className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black uppercase tracking-tight flex items-center gap-2">
                <Gauge className="w-4 h-4 text-[#E10600]" />
                <span>6 Pace Zones (Z1–Z6)</span>
              </h3>
              <p className="text-[11px] font-mono text-[#666666] dark:text-neutral-400">
                Threshold Pace: {formatPace(paceProfile.thresholdPaceSecPerKm)} /km
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCalibrator((s) => !s)}
              className="min-h-[36px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#E10600]" />
              <span>Calibrate</span>
            </button>
          </div>

          {showCalibrator && (
            <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {(["5k", "10k", "manual"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setBenchType(t)}
                    className={`min-h-[36px] rounded-lg text-xs font-bold uppercase cursor-pointer ${
                      benchType === t
                        ? "bg-[#E10600] text-white"
                        : "bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]"
                    }`}
                  >
                    {t === "manual" ? "Manual Pace" : `${t.toUpperCase()} Best`}
                  </button>
                ))}
              </div>
              {benchType === "manual" ? (
                <div>
                  <label className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400">
                    Threshold Pace (sec / km)
                  </label>
                  <input
                    type="number"
                    min={150}
                    max={900}
                    value={manualThreshSec}
                    onChange={(e) => setManualThreshSec(Number(e.target.value))}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-xs font-mono mt-1"
                  />
                </div>
              ) : (
                <div>
                  <label className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400">
                    Recent {benchType.toUpperCase()} Finish Time (Minutes)
                  </label>
                  <input
                    type="number"
                    min={12}
                    max={120}
                    value={benchMinutes}
                    onChange={(e) => setBenchMinutes(Number(e.target.value))}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-xs font-mono mt-1"
                  />
                </div>
              )}
              <div>
                <label className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400">
                  Max Heart Rate (BPM, for connected HR sensors)
                </label>
                <input
                  type="number"
                  min={140}
                  max={220}
                  value={maxHrInput}
                  onChange={(e) => setMaxHrInput(Number(e.target.value))}
                  className="w-full min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-xs font-mono mt-1"
                />
              </div>
              <button
                type="button"
                disabled={savingCalib}
                onClick={() => void handleSaveCalibration()}
                className="w-full min-h-[38px] rounded-xl bg-[#E10600] text-white text-xs font-black uppercase cursor-pointer"
              >
                {savingCalib ? "Saving Zones..." : "Apply Calibration"}
              </button>
            </div>
          )}

          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={aggregatePaceZones} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.12} />
                <XAxis type="number" unit="m" tick={{ fontSize: 10 }} />
                <YAxis type="category" dataKey="name" width={98} tick={{ fontSize: 10 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--surface)",
                    borderColor: "var(--border)",
                    borderRadius: "10px",
                    color: "var(--text)",
                    fontSize: "12px"
                  }}
                />
                <Bar dataKey="minutes" name="Minutes">
                  {aggregatePaceZones.map((entry) => (
                    <Cell key={entry.zoneId} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Conditional HR Zone Analytics (strictly shown only if real HR data recorded) */}
      {aggregateHrZones && (
        <div className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black uppercase tracking-tight flex items-center gap-2">
              <Heart className="w-4 h-4 text-[#E10600]" />
              <span>Heart Rate Zone Distribution (Sensor Data)</span>
            </h3>
            <span className="text-[11px] font-mono text-[#666666] dark:text-neutral-400">
              Max HR: {paceProfile.maxHrBpm || 190} bpm
            </span>
          </div>
          <div className="grid sm:grid-cols-5 gap-2.5">
            {aggregateHrZones.map((hz) => (
              <div
                key={hz.zoneId}
                className="p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030]"
              >
                <div className="flex items-center justify-between text-[11px] font-mono font-bold">
                  <span style={{ color: hz.color }}>{hz.zoneId}</span>
                  <span>{hz.percent}%</span>
                </div>
                <div className="text-xs font-bold mt-0.5">{hz.name}</div>
                <div className="text-[10px] font-mono text-[#666666] dark:text-neutral-400">
                  {hz.minBpm}–{hz.maxBpm} bpm
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
