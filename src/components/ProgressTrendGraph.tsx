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
  Tooltip,
  Legend
} from "recharts";
import { Droplets, Dumbbell, Flame, TrendingUp, Scale, Calendar, Eye, Activity } from "lucide-react";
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
  const [showWater, setShowWater] = useState(true);
  const [showWorkouts, setShowWorkouts] = useState(true);
  const [showCardio, setShowCardio] = useState(true);
  const [showCalories, setShowCalories] = useState(true);
  const [showWeight, setShowWeight] = useState(true);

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
  const totalPeriodWorkouts = useMemo(() => {
    return chartData.reduce((acc, curr) => acc + curr.workouts, 0);
  }, [chartData]);

  const totalPeriodCardioMinutes = useMemo(() => {
    return chartData.reduce((acc, curr) => acc + curr.cardioMinutes, 0);
  }, [chartData]);

  const totalPeriodCardioKm = useMemo(() => {
    return Number(chartData.reduce((acc, curr) => acc + curr.cardioKm, 0).toFixed(1));
  }, [chartData]);

  const avgPeriodWater = useMemo(() => {
    const loggedDays = chartData.filter(d => d.waterLiters > 0);
    if (loggedDays.length === 0) return "0.0";
    const sum = loggedDays.reduce((acc, curr) => acc + curr.waterLiters, 0);
    return (sum / loggedDays.length).toFixed(1);
  }, [chartData]);

  const totalPeriodCalories = useMemo(() => {
    return chartData.reduce((acc, curr) => acc + curr.calories, 0);
  }, [chartData]);

  const latestWeight =
    chartData[chartData.length - 1]?.weight ??
    (typeof userWeight === "number" && Number.isFinite(userWeight) && userWeight > 0
      ? Number(userWeight.toFixed(1))
      : null);

  return (
    <div className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-7 shadow-sm space-y-6 text-[#171717] dark:text-white">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-[#E5E5E5] dark:border-[#303030]">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E11D48]/10 border border-[#E11D48]/25 text-[#E11D48] flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white">
              Visual Trend & Biometric Graph
            </h3>
            <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
              Daily hydration, workout frequency, caloric output, and body weight telemetry.
            </p>
          </div>
        </div>

        {/* Time Range Filter */}
        <div className="flex items-center gap-1.5 p-1 bg-[#F7F7F7] dark:bg-[#141414] rounded-2xl border border-[#E5E5E5] dark:border-[#303030] self-start md:self-auto">
          {([7, 14, 30] as const).map(days => (
            <button
              key={days}
              type="button"
              onClick={() => setTimeRange(days)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                timeRange === days
                  ? "bg-[#E11D48] text-white shadow-sm font-black"
                  : "text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white"
              }`}
            >
              {days} Days
            </button>
          ))}
        </div>
      </div>

      {/* 5 Mini Summary Metric Badges */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-blue-500/20 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-sky-400 block">Avg Water</span>
            <span className="text-xl font-black text-[#171717] dark:text-white tabular-nums">{avgPeriodWater} <span className="text-xs font-medium text-[#666666] dark:text-[#BDBDBD]">L/d</span></span>
          </div>
          <Droplets className="w-5 h-5 text-blue-600 dark:text-sky-400 shrink-0" />
        </div>

        <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E11D48]/20 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#E11D48] block">Workouts</span>
            <span className="text-xl font-black text-[#171717] dark:text-white tabular-nums">{totalPeriodWorkouts} <span className="text-xs font-medium text-[#666666] dark:text-[#BDBDBD]">logged</span></span>
          </div>
          <Dumbbell className="w-5 h-5 text-[#E11D48] shrink-0" />
        </div>

        <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-emerald-500/20 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-500 block">Cardio ({timeRange}d)</span>
            <span className="text-xl font-black text-[#171717] dark:text-white tabular-nums">
              {totalPeriodCardioMinutes} <span className="text-xs font-medium text-[#666666] dark:text-[#BDBDBD]">m · {totalPeriodCardioKm} km</span>
            </span>
          </div>
          <Activity className="w-5 h-5 text-emerald-500 shrink-0" />
        </div>

        <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-amber-500/25 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-[#D4AF37] block">Calories Burned</span>
            <span className="text-xl font-black text-[#171717] dark:text-white tabular-nums">{totalPeriodCalories} <span className="text-xs font-medium text-[#666666] dark:text-[#BDBDBD]">kcal</span></span>
          </div>
          <Flame className="w-5 h-5 text-amber-600 dark:text-[#D4AF37] shrink-0" />
        </div>

        <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] flex items-center justify-between gap-2 col-span-2 lg:col-span-1">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD] block">Weight</span>
            {latestWeight !== null ? (
              <span className="text-xl font-black text-[#171717] dark:text-white tabular-nums">{latestWeight} <span className="text-xs font-medium text-[#666666] dark:text-[#BDBDBD]">kg</span></span>
            ) : (
              <span className="text-sm font-bold text-[#666666] dark:text-[#BDBDBD]">— <span className="text-[10px] font-normal">Add weight</span></span>
            )}
          </div>
          <Scale className="w-5 h-5 text-[#666666] dark:text-[#BDBDBD] shrink-0" />
        </div>
      </div>

      {/* Layer Visibility Toggles */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <span className="text-xs font-semibold text-[#666666] dark:text-[#BDBDBD] mr-1">Series:</span>
        <button
          type="button"
          onClick={() => setShowWater(!showWater)}
          className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
            showWater
              ? "bg-blue-600 text-white border-blue-500 shadow-sm"
              : "bg-[#F7F7F7] dark:bg-[#141414] text-[#666666] dark:text-[#BDBDBD] border-[#E5E5E5] dark:border-[#303030]"
          }`}
        >
          <Droplets className="w-3.5 h-3.5" />
          <span>Water (L)</span>
        </button>

        <button
          type="button"
          onClick={() => setShowWorkouts(!showWorkouts)}
          className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
            showWorkouts
              ? "bg-[#E11D48] text-white border-[#E11D48] shadow-sm"
              : "bg-[#F7F7F7] dark:bg-[#141414] text-[#666666] dark:text-[#BDBDBD] border-[#E5E5E5] dark:border-[#303030]"
          }`}
        >
          <Dumbbell className="w-3.5 h-3.5" />
          <span>Workouts</span>
        </button>

        <button
          type="button"
          onClick={() => setShowCardio(!showCardio)}
          className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
            showCardio
              ? "bg-emerald-600 text-white border-emerald-500 shadow-sm"
              : "bg-[#F7F7F7] dark:bg-[#141414] text-[#666666] dark:text-[#BDBDBD] border-[#E5E5E5] dark:border-[#303030]"
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>Cardio (min)</span>
        </button>

        <button
          type="button"
          onClick={() => setShowCalories(!showCalories)}
          className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
            showCalories
              ? "bg-amber-600 text-white border-amber-500 shadow-sm"
              : "bg-[#F7F7F7] dark:bg-[#141414] text-[#666666] dark:text-[#BDBDBD] border-[#E5E5E5] dark:border-[#303030]"
          }`}
        >
          <Flame className="w-3.5 h-3.5" />
          <span>Calories</span>
        </button>

        <button
          type="button"
          onClick={() => setShowWeight(!showWeight)}
          className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
            showWeight
              ? "bg-[#D4AF37] text-black border-[#D4AF37] shadow-sm"
              : "bg-[#F7F7F7] dark:bg-[#141414] text-[#666666] dark:text-[#BDBDBD] border-[#E5E5E5] dark:border-[#303030]"
          }`}
        >
          <Scale className="w-3.5 h-3.5" />
          <span>Weight (kg)</span>
        </button>
      </div>

      {/* Main Recharts Graph */}
      <div className="h-72 sm:h-88 w-full pt-2">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="colorWater" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.0} />
              </linearGradient>
              <linearGradient id="colorCalories" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#F59E0B" stopOpacity={0.25} />
                <stop offset="95%" stopColor="#F59E0B" stopOpacity={0.0} />
              </linearGradient>
            </defs>

            <CartesianGrid strokeDasharray="3 3" stroke="#27272A" vertical={false} />

            <XAxis 
              dataKey="label" 
              tick={{ fontSize: 11, fill: "#A1A1AA" }} 
              axisLine={{ stroke: "#3F3F46" }}
              tickLine={false}
            />

            {/* Left Y Axis for Water (0-5 L) & Workouts (0-5) */}
            <YAxis 
              yAxisId="left" 
              tick={{ fontSize: 11, fill: "#A1A1AA" }} 
              axisLine={false}
              tickLine={false}
              domain={[0, 5]}
            />

            {/* Right Y Axis for Calories & Weight */}
            <YAxis 
              yAxisId="right" 
              orientation="right" 
              tick={{ fontSize: 11, fill: "#A1A1AA" }} 
              axisLine={false}
              tickLine={false}
              domain={["dataMin - 10", "dataMax + 100"]}
            />

            <Tooltip content={<CustomTooltip />} />
            <Legend verticalAlign="top" height={36} wrapperStyle={{ fontSize: 12, paddingBottom: 10, color: "#E4E4E7" }} />

            {/* 1. Water Intake Area */}
            {showWater && (
              <Area
                yAxisId="left"
                type="monotone"
                dataKey="waterLiters"
                name="Water Intake (L)"
                stroke="#3B82F6"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#colorWater)"
              />
            )}

            {/* 2. Workout Frequency Bar */}
            {showWorkouts && (
              <Bar
                yAxisId="left"
                dataKey="workouts"
                name="Workouts Done"
                fill="#E53935"
                radius={[6, 6, 0, 0]}
                maxBarSize={28}
              />
            )}

            {/* 3. Cardio Minutes Line */}
            {showCardio && (
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="cardioMinutes"
                name="Cardio (min)"
                stroke="#10B981"
                strokeWidth={2.5}
                dot={{ r: 3, fill: "#10B981" }}
                activeDot={{ r: 5 }}
              />
            )}

            {/* 4. Calories Output Area/Line */}
            {showCalories && (
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="calories"
                name="Calories Burned (kcal)"
                stroke="#F59E0B"
                strokeWidth={2}
                dot={{ r: 3, fill: "#F59E0B" }}
                activeDot={{ r: 5 }}
              />
            )}

            {/* 5. Body Stats (Weight Trend) */}
            {showWeight && latestWeight !== null && (
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="weight"
                name="Body Weight (kg)"
                stroke="#D4AF37"
                strokeWidth={2.5}
                strokeDasharray="4 4"
                dot={{ r: 3, fill: "#D4AF37" }}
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
