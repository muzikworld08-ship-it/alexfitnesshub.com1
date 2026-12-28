import React, { useState, useMemo } from "react";
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  Line,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from "recharts";
import { Droplets, Dumbbell, Flame, TrendingUp, Scale, Activity } from "lucide-react";
import { ActivityLog, VitalsLog } from "../types";
import { getLocalDateKey, resolveUserTimeZone } from "../utils/timezone";

interface ProgressTrendGraphProps {
  activityLogs: ActivityLog[];
  vitalsLogs?: VitalsLog[];
  cardioLogs?: Array<{ date: string; caloriesBurned: number; durationMinutes: number; distanceKm?: number }>;
  userWeight?: number;
  todayWaterGlasses?: number;
}

export default function ProgressTrendGraph({
  activityLogs = [],
  vitalsLogs = [],
  cardioLogs = [],
  userWeight,
  todayWaterGlasses = 0
}: ProgressTrendGraphProps) {
  const [timeRange, setTimeRange] = useState<7 | 14 | 30>(7);
  const [activeMetric, setActiveMetric] = useState<"workouts" | "water" | "cardio" | "calories" | "weight">("workouts");

  // Generate date series for the selected range
  const chartData = useMemo(() => {
    const data = [];
    const now = new Date();
    now.setHours(23, 59, 59, 999);

    // Map logs by YYYY-MM-DD in the user's active timezone
    const tz = resolveUserTimeZone();
    const workoutsByDate: Record<string, number> = {};
    const workoutCaloriesByDate: Record<string, number> = {};
    (activityLogs || []).forEach(log => {
      try {
        const d = getLocalDateKey(log.date, tz);
        workoutsByDate[d] = (workoutsByDate[d] || 0) + 1;
        workoutCaloriesByDate[d] = (workoutCaloriesByDate[d] || 0) + 320;
      } catch {}
    });

    const cardioCaloriesByDate: Record<string, number> = {};
    const cardioMinutesByDate: Record<string, number> = {};
    const cardioKmByDate: Record<string, number> = {};
    (cardioLogs || []).forEach(log => {
      try {
        const d = getLocalDateKey(log.date, tz);
        cardioCaloriesByDate[d] = (cardioCaloriesByDate[d] || 0) + (log.caloriesBurned || 0);
        cardioMinutesByDate[d] = (cardioMinutesByDate[d] || 0) + (log.durationMinutes || 0);
        cardioKmByDate[d] = Number(((cardioKmByDate[d] || 0) + (Number(log.distanceKm) || 0)).toFixed(2));
      } catch {}
    });

    const waterByDate: Record<string, number> = {};
    (vitalsLogs || []).forEach(log => {
      if (log.date && log.hydrationGlasses) {
        waterByDate[log.date] = log.hydrationGlasses;
      }
    });

    const todayStr = getLocalDateKey(new Date(), tz);
    if (waterByDate[todayStr] === undefined) {
      waterByDate[todayStr] = todayWaterGlasses;
    }

    // Build timeline in chronological order
    for (let i = timeRange - 1; i >= 0; i--) {
      const targetDate = new Date();
      targetDate.setDate(targetDate.getDate() - i);
      const dateKey = getLocalDateKey(targetDate, tz);
      const dayLabel = targetDate.toLocaleDateString(undefined, {
        timeZone: tz,
        weekday: timeRange <= 7 ? "short" : undefined,
        month: "short",
        day: "numeric"
      });

      const dayWorkouts = workoutsByDate[dateKey] || 0;
      const dayCardioMinutes = cardioMinutesByDate[dateKey] || 0;
      const dayCardioKm = cardioKmByDate[dateKey] || 0;
      const totalCals = (workoutCaloriesByDate[dateKey] || 0) + (cardioCaloriesByDate[dateKey] || 0);
      const dayGlasses = waterByDate[dateKey] !== undefined ? waterByDate[dateKey] : 0;
      const waterLiters = parseFloat(((dayGlasses * 250) / 1000).toFixed(1));

      data.push({
        dateKey,
        label: dayLabel,
        waterLiters,
        waterGlasses: dayGlasses,
        workouts: dayWorkouts,
        cardioMinutes: dayCardioMinutes,
        cardioKm: dayCardioKm,
        calories: totalCals > 0 ? totalCals : (dayWorkouts > 0 ? dayWorkouts * 320 : 0),
        weight:
          typeof userWeight === "number" && Number.isFinite(userWeight) && userWeight > 0
            ? parseFloat(userWeight.toFixed(1))
            : null
      });
    }

    return data;
  }, [timeRange, activityLogs, cardioLogs, vitalsLogs, userWeight, todayWaterGlasses]);

  // Aggregate summary metrics
  const totalPeriodWorkouts = useMemo(
    () => chartData.reduce((acc, curr) => acc + curr.workouts, 0),
    [chartData]
  );

  const totalPeriodCardioMinutes = useMemo(
    () => chartData.reduce((acc, curr) => acc + curr.cardioMinutes, 0),
    [chartData]
  );

  const totalPeriodCardioKm = useMemo(
    () => Number(chartData.reduce((acc, curr) => acc + curr.cardioKm, 0).toFixed(1)),
    [chartData]
  );

  const avgPeriodWater = useMemo(() => {
    const loggedDays = chartData.filter(d => d.waterLiters > 0);
    if (loggedDays.length === 0) return "0.0";
    const sum = loggedDays.reduce((acc, curr) => acc + curr.waterLiters, 0);
    return (sum / loggedDays.length).toFixed(1);
  }, [chartData]);

  const totalPeriodCalories = useMemo(
    () => chartData.reduce((acc, curr) => acc + curr.calories, 0),
    [chartData]
  );

  const latestWeight =
    chartData[chartData.length - 1]?.weight ??
    (typeof userWeight === "number" && Number.isFinite(userWeight) && userWeight > 0
      ? Number(userWeight.toFixed(1))
      : null);

  const metricTabs: Array<{
    id: "workouts" | "water" | "cardio" | "calories" | "weight";
    label: string;
    value: string;
    unit: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "workouts", label: "Workouts", value: String(totalPeriodWorkouts), unit: "logged", icon: Dumbbell },
    { id: "water", label: "Water", value: avgPeriodWater, unit: "L/day", icon: Droplets },
    { id: "cardio", label: "Cardio", value: `${totalPeriodCardioMinutes}`, unit: `min · ${totalPeriodCardioKm} km`, icon: Activity },
    { id: "calories", label: "Calories", value: String(totalPeriodCalories), unit: "kcal", icon: Flame },
    { id: "weight", label: "Weight", value: latestWeight !== null ? String(latestWeight) : "—", unit: latestWeight !== null ? "kg" : "not set", icon: Scale }
  ];

  const currentMetricMeta = metricTabs.find(m => m.id === activeMetric) || metricTabs[0];
  const CurrentIcon = currentMetricMeta.icon;

  return (
    <div className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-4 sm:p-6 shadow-sm space-y-5 text-[var(--fg)]">
      {/* Header & Range */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E10600]/10 text-[#E10600] flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black uppercase tracking-tight text-[var(--fg)]">
              Progress Trend
            </h3>
            <p className="text-xs text-[var(--fg-muted)]">
              One metric at a time for easy reading.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[var(--surface-2)] rounded-xl border border-[var(--line)] self-start sm:self-auto">
          {([7, 14, 30] as const).map(days => (
            <button
              key={days}
              type="button"
              onClick={() => setTimeRange(days)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-bold transition cursor-pointer ${
                timeRange === days
                  ? "bg-[#E10600] text-white"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              {days}d
            </button>
          ))}
        </div>
      </div>

      {/* Single Metric Selector */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {metricTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeMetric === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveMetric(tab.id)}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 flex items-center gap-1.5 border transition cursor-pointer ${
                active
                  ? "bg-[#E10600] text-white border-[#E10600]"
                  : "bg-[var(--surface-2)] text-[var(--fg-muted)] border-[var(--line)] hover:border-[#E10600]/50"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Single Metric Summary */}
      <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] px-4 py-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            {currentMetricMeta.label} · Last {timeRange} days
          </p>
          <p className="text-2xl font-black text-[var(--fg)] tabular-nums mt-0.5">
            {currentMetricMeta.value}{" "}
            <span className="text-xs font-semibold text-[var(--fg-muted)]">{currentMetricMeta.unit}</span>
          </p>
        </div>
        <CurrentIcon className="w-6 h-6 text-[#E10600] shrink-0" />
      </div>

      {/* Single-Series Recharts Graph */}
      <div className="h-64 w-full pt-1">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id="colorBrandRed" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#E10600" stopOpacity={0.28} />
                <stop offset="95%" stopColor="#E10600" stopOpacity={0.0} />
              </linearGradient>
            </defs>

            <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.2)" vertical={false} />

            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: "#888888" }}
              axisLine={false}
              tickLine={false}
            />

            <YAxis
              tick={{ fontSize: 11, fill: "#888888" }}
              axisLine={false}
              tickLine={false}
              domain={activeMetric === "weight" ? ["dataMin - 2", "dataMax + 2"] : [0, "auto"]}
            />

            <Tooltip content={<CustomTooltip />} />

            {activeMetric === "workouts" && (
              <Bar
                dataKey="workouts"
                name="Workouts"
                fill="#E10600"
                radius={[6, 6, 0, 0]}
                maxBarSize={32}
              />
            )}

            {activeMetric === "water" && (
              <Area
                type="monotone"
                dataKey="waterLiters"
                name="Water (L)"
                stroke="#E10600"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#colorBrandRed)"
              />
            )}

            {activeMetric === "cardio" && (
              <Bar
                dataKey="cardioMinutes"
                name="Cardio (min)"
                fill="#E10600"
                radius={[6, 6, 0, 0]}
                maxBarSize={32}
              />
            )}

            {activeMetric === "calories" && (
              <Area
                type="monotone"
                dataKey="calories"
                name="Calories (kcal)"
                stroke="#E10600"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#colorBrandRed)"
              />
            )}

            {activeMetric === "weight" && latestWeight !== null && (
              <Line
                type="monotone"
                dataKey="weight"
                name="Weight (kg)"
                stroke="#E10600"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: "#E10600" }}
                activeDot={{ r: 6 }}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// Custom High-Contrast Tooltip Component
function CustomTooltip({ active, payload, label }: any) {
  if (!active || !payload || !payload.length) return null;

  return (
    <div className="bg-slate-900/95 backdrop-blur-md text-white border border-[var(--border)] dark:border-slate-800 rounded-2xl p-4 shadow-2xl space-y-2 text-xs min-w-44">
      <div className="font-black text-slate-200 border-b border-[var(--border)] dark:border-slate-800 pb-1.5 flex items-center justify-between">
        <span>{label}</span>
        <span className="text-[10px] text-slate-400 font-mono">Daily Log</span>
      </div>

      <div className="space-y-1.5 pt-1">
        {payload.map((item: any, idx: number) => {
          let icon = <Activity className="w-3.5 h-3.5" />;
          let unit = "";

          if (item.dataKey === "waterLiters") {
            icon = <Droplets className="w-3.5 h-3.5 text-blue-400" />;
            unit = "L";
          } else if (item.dataKey === "workouts") {
            icon = <Dumbbell className="w-3.5 h-3.5 text-red-400" />;
            unit = "sessions";
          } else if (item.dataKey === "cardioMinutes") {
            icon = <Activity className="w-3.5 h-3.5 text-emerald-400" />;
            unit = "mins";
          } else if (item.dataKey === "calories") {
            icon = <Flame className="w-3.5 h-3.5 text-amber-400" />;
            unit = "kcal";
          } else if (item.dataKey === "weight") {
            icon = <Scale className="w-3.5 h-3.5 text-slate-300" />;
            unit = "kg";
          }

          return (
            <div key={idx} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 text-slate-300">
                {icon}
                <span>{item.name}:</span>
              </div>
              <span className="font-mono font-bold text-white">
                {item.value} {unit}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
