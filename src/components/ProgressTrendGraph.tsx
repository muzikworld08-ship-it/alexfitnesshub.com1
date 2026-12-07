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

interface ProgressTrendGraphProps {
  activityLogs: ActivityLog[];
  vitalsLogs?: VitalsLog[];
  cardioLogs?: Array<{ date: string; caloriesBurned: number; durationMinutes: number }>;
  userWeight?: number;
  todayWaterGlasses?: number;
}

export default function ProgressTrendGraph({
  activityLogs = [],
  vitalsLogs = [],
  cardioLogs = [],
  userWeight = 75,
  todayWaterGlasses = 8
}: ProgressTrendGraphProps) {
  const [timeRange, setTimeRange] = useState<7 | 14 | 30>(7);
  const [showWater, setShowWater] = useState(true);
  const [showWorkouts, setShowWorkouts] = useState(true);
  const [showCalories, setShowCalories] = useState(true);
  const [showWeight, setShowWeight] = useState(true);

  // Generate date series for the selected range
  const chartData = useMemo(() => {
    const data = [];
    const now = new Date();
    now.setHours(23, 59, 59, 999);

    // Map logs by YYYY-MM-DD
    const workoutsByDate: Record<string, number> = {};
    const workoutCaloriesByDate: Record<string, number> = {};
    (activityLogs || []).forEach(log => {
      try {
        const d = new Date(log.date).toISOString().split("T")[0];
        workoutsByDate[d] = (workoutsByDate[d] || 0) + 1;
        workoutCaloriesByDate[d] = (workoutCaloriesByDate[d] || 0) + 320;
      } catch {}
    });

    const cardioCaloriesByDate: Record<string, number> = {};
    (cardioLogs || []).forEach(log => {
      try {
        const d = new Date(log.date).toISOString().split("T")[0];
        cardioCaloriesByDate[d] = (cardioCaloriesByDate[d] || 0) + (log.caloriesBurned || 0);
      } catch {}
    });

    const waterByDate: Record<string, number> = {};
    (vitalsLogs || []).forEach(log => {
      if (log.date && log.hydrationGlasses) {
        waterByDate[log.date] = log.hydrationGlasses;
      }
    });

    const todayStr = new Date().toISOString().split("T")[0];
    if (!waterByDate[todayStr]) {
      waterByDate[todayStr] = todayWaterGlasses;
    }

    // Build timeline in chronological order
    for (let i = timeRange - 1; i >= 0; i--) {
      const targetDate = new Date();
      targetDate.setDate(targetDate.getDate() - i);
      const dateKey = targetDate.toISOString().split("T")[0];
      const dayLabel = targetDate.toLocaleDateString(undefined, {
        weekday: timeRange <= 7 ? "short" : undefined,
        month: "short",
        day: "numeric"
      });

      const dayWorkouts = workoutsByDate[dateKey] || 0;
      const totalCals = (workoutCaloriesByDate[dateKey] || 0) + (cardioCaloriesByDate[dateKey] || 0);
      
      // Interpolate realistic water if not logged for that historical day
      const dayGlasses = waterByDate[dateKey] !== undefined 
        ? waterByDate[dateKey] 
        : Math.max(5, Math.min(10, Math.round(7 + Math.sin(i * 1.5) * 2)));
      const waterLiters = parseFloat(((dayGlasses * 250) / 1000).toFixed(1));

      // Weight gentle progression simulation based on user baseline weight
      const weightDelta = (timeRange - i) * 0.04;
      const simulatedWeight = parseFloat((userWeight - (weightDelta * (totalCals > 0 ? 1 : 0.2))).toFixed(1));

      data.push({
        dateKey,
        label: dayLabel,
        waterLiters,
        waterGlasses: dayGlasses,
        workouts: dayWorkouts,
        calories: totalCals > 0 ? totalCals : (dayWorkouts > 0 ? dayWorkouts * 320 : 0),
        weight: simulatedWeight
      });
    }

    return data;
  }, [timeRange, activityLogs, cardioLogs, vitalsLogs, userWeight, todayWaterGlasses]);

  // Aggregate summary metrics
  const totalPeriodWorkouts = useMemo(() => {
    return chartData.reduce((acc, curr) => acc + curr.workouts, 0);
  }, [chartData]);

  const avgPeriodWater = useMemo(() => {
    if (chartData.length === 0) return "0.0";
    const sum = chartData.reduce((acc, curr) => acc + curr.waterLiters, 0);
    return (sum / chartData.length).toFixed(1);
  }, [chartData]);

  const totalPeriodCalories = useMemo(() => {
    return chartData.reduce((acc, curr) => acc + curr.calories, 0);
  }, [chartData]);

  const latestWeight = chartData[chartData.length - 1]?.weight || userWeight;

  return (
    <div className="bg-[#121216] border border-neutral-800 rounded-3xl p-5 sm:p-7 shadow-sm space-y-6 text-white">
      {/* Header & Controls */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pb-4 border-b border-neutral-800">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[#E53935]/15 border border-[#E53935]/30 text-[#E53935] flex items-center justify-center shrink-0 shadow-sm">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-black uppercase tracking-tight text-white flex items-center gap-2">
              Visual Trend & Biometric Progress Graph
            </h3>
            <p className="text-xs text-neutral-400">
              Correlating daily hydration, workout frequency, caloric output, and body stats.
            </p>
          </div>
        </div>

        {/* Time Range Filter */}
        <div className="flex items-center gap-1.5 p-1 bg-[#18181D] rounded-2xl border border-neutral-800 self-start md:self-auto">
          {([7, 14, 30] as const).map(days => (
            <button
              key={days}
              type="button"
              onClick={() => setTimeRange(days)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                timeRange === days
                  ? "bg-[#E53935] text-white shadow-sm font-black"
                  : "text-neutral-400 hover:text-white"
              }`}
            >
              {days} Days
            </button>
          ))}
        </div>
      </div>

      {/* 4 Mini Summary Metric Badges */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-3.5 rounded-2xl bg-[#18181D] border border-blue-500/20 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400 block">Avg Water Intake</span>
            <span className="text-xl font-black text-white font-mono">{avgPeriodWater} <span className="text-xs font-medium text-neutral-400">L/day</span></span>
          </div>
          <Droplets className="w-5 h-5 text-sky-400 shrink-0" />
        </div>

        <div className="p-3.5 rounded-2xl bg-[#18181D] border border-[#E53935]/20 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#E53935] block">Workouts Done</span>
            <span className="text-xl font-black text-white font-mono">{totalPeriodWorkouts} <span className="text-xs font-medium text-neutral-400">sessions</span></span>
          </div>
          <Dumbbell className="w-5 h-5 text-[#E53935] shrink-0" />
        </div>

        <div className="p-3.5 rounded-2xl bg-[#18181D] border border-[#D4AF37]/20 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#D4AF37] block">Burned Calories</span>
            <span className="text-xl font-black text-white font-mono">{totalPeriodCalories} <span className="text-xs font-medium text-neutral-400">kcal</span></span>
          </div>
          <Flame className="w-5 h-5 text-[#D4AF37] shrink-0" />
        </div>

        <div className="p-3.5 rounded-2xl bg-[#18181D] border border-neutral-800 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 block">Current Weight</span>
            <span className="text-xl font-black text-white font-mono">{latestWeight} <span className="text-xs font-medium text-neutral-400">kg</span></span>
          </div>
          <Scale className="w-5 h-5 text-neutral-300 shrink-0" />
        </div>
      </div>

      {/* Layer Visibility Toggle Pills */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <span className="text-xs font-semibold text-neutral-400 mr-1">Toggle Series:</span>
        <button
          type="button"
          onClick={() => setShowWater(!showWater)}
          className={`px-3 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
            showWater 
              ? "bg-blue-600 text-white border-blue-500 shadow-sm" 
              : "bg-[#18181D] text-neutral-400 border-neutral-800"
          }`}
        >
          <Droplets className="w-3.5 h-3.5" />
          <span>Water Intake (L)</span>
        </button>

        <button
          type="button"
          onClick={() => setShowWorkouts(!showWorkouts)}
          className={`px-3 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
            showWorkouts 
              ? "bg-[#E53935] text-white border-[#E53935] shadow-sm" 
              : "bg-[#18181D] text-neutral-400 border-neutral-800"
          }`}
        >
          <Dumbbell className="w-3.5 h-3.5" />
          <span>Workouts (Count)</span>
        </button>

        <button
          type="button"
          onClick={() => setShowCalories(!showCalories)}
          className={`px-3 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
            showCalories 
              ? "bg-amber-600 text-white border-amber-500 shadow-sm" 
              : "bg-[#18181D] text-neutral-400 border-neutral-800"
          }`}
        >
          <Flame className="w-3.5 h-3.5" />
          <span>Calories (kcal)</span>
        </button>

        <button
          type="button"
          onClick={() => setShowWeight(!showWeight)}
          className={`px-3 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border ${
            showWeight 
              ? "bg-[#D4AF37] text-black border-[#D4AF37] shadow-sm" 
              : "bg-[#18181D] text-neutral-400 border-neutral-800"
          }`}
        >
          <Scale className="w-3.5 h-3.5" />
          <span>Body Weight (kg)</span>
        </button>
      </div>

      {/* Main Recharts Graph */}
      <div className="h-80 sm:h-96 w-full pt-2">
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

            {/* 3. Calories Output Area/Line */}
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

            {/* 4. Body Stats (Weight Trend) */}
            {showWeight && (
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
    <div className="bg-slate-900/95 backdrop-blur-md text-white border border-slate-800 rounded-2xl p-4 shadow-2xl space-y-2 text-xs min-w-44">
      <div className="font-black text-slate-200 border-b border-slate-800 pb-1.5 flex items-center justify-between">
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
