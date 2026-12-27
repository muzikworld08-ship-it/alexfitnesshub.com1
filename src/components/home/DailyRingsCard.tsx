import React, { useEffect, useMemo, useState } from "react";
import { Activity, Moon, Utensils } from "lucide-react";
import {
  fetchDailyMetricsRemote,
  getTodayMetricsDateKey,
  loadLocalDailyMetrics,
  saveDailyMetrics,
  subscribeDailyMetrics,
  type DailyMetricsRecord,
} from "../../services/dailyMetricsService";
import { loadNutritionEntriesRange } from "../../services/nutritionService";
import { extractLocalDateKey, resolveUserTimeZone, useLocalDateKey } from "../../services/dateTimeService";
import type { ActivityLog } from "../../types";

interface DailyRingsCardProps {
  userId?: string;
  timeZone?: string | null;
  calorieTarget?: number;
  activityLogs: ActivityLog[];
  onOpenNutrition?: () => void;
}

function clampPct(value: number, goal: number): number {
  if (goal <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((value / goal) * 100)));
}

function RingCircle({
  radius,
  strokeWidth,
  percent,
  color,
}: {
  radius: number;
  strokeWidth: number;
  percent: number;
  color: string;
}) {
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (Math.min(100, Math.max(0, percent)) / 100) * circumference;

  return (
    <g transform="rotate(-90 64 64)">
      <circle
        cx="64"
        cy="64"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        className="text-neutral-300/45 dark:text-white/10"
      />
      <circle
        cx="64"
        cy="64"
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        style={{ transition: "stroke-dashoffset 450ms ease" }}
      />
    </g>
  );
}

export default function DailyRingsCard({
  userId,
  timeZone,
  calorieTarget = 2100,
  activityLogs,
  onOpenNutrition,
}: DailyRingsCardProps) {
  const activeTimeZone = resolveUserTimeZone(timeZone);
  const todayKey = useLocalDateKey(activeTimeZone);
  const [metrics, setMetrics] = useState<DailyMetricsRecord>(() =>
    loadLocalDailyMetrics(userId, todayKey)
  );
  const [foodCalories, setFoodCalories] = useState(0);
  const [editingSleep, setEditingSleep] = useState(false);
  const [sleepDraft, setSleepDraft] = useState("");

  useEffect(() => {
    setMetrics(loadLocalDailyMetrics(userId, todayKey));
    void fetchDailyMetricsRemote(userId, todayKey).then(setMetrics);
    return subscribeDailyMetrics(() => {
      setMetrics(loadLocalDailyMetrics(userId, todayKey));
    });
  }, [userId, todayKey]);

  useEffect(() => {
    let active = true;
    loadNutritionEntriesRange(userId || "guest", todayKey, todayKey)
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : res?.entries || [];
        let kcal = 0;
        for (const e of list) {
          if (e && e.type === "food") kcal += Number(e.calories) || 0;
        }
        setFoodCalories(Math.round(kcal));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId, todayKey]);

  const activeCaloriesToday = useMemo(() => {
    let burn = 0;
    for (const log of activityLogs || []) {
      const raw = (log as any)?.date || (log as any)?.completedAt || (log as any)?.timestamp || (log as any)?.createdAt;
      const dk = extractLocalDateKey(raw, activeTimeZone) || "";
      if (dk === todayKey) {
        burn += Math.max(0, Number((log as any)?.caloriesBurned || (log as any)?.calories || 0));
      }
    }
    const stepBurn = Math.round((metrics.steps || 0) * 0.04);
    return Math.max(metrics.activeCaloriesBurned || 0, Math.round(burn + stepBurn));
  }, [activityLogs, activeTimeZone, metrics.activeCaloriesBurned, metrics.steps, todayKey]);

  const activityGoal = 500;
  const activityPct = clampPct(activeCaloriesToday, activityGoal);
  const sleepPct = clampPct(metrics.sleepHours, metrics.sleepGoal || 8);
  const foodPct = clampPct(foodCalories, calorieTarget || 2100);

  const handleSaveSleep = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Math.max(0, Math.min(24, Number(sleepDraft) || 0));
    const next = await saveDailyMetrics(userId, { sleepHours: val }, todayKey);
    setMetrics(next);
    setEditingSleep(false);
  };

  return (
    <section
      data-testid="home-daily-rings-card"
      className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-4"
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="font-heading text-sm font-bold text-[var(--text)] dark:text-white">
          Daily Balance Rings
        </h2>
        <button
          type="button"
          onClick={() => {
            setSleepDraft(metrics.sleepHours ? String(metrics.sleepHours) : "");
            setEditingSleep((v) => !v);
          }}
          className="text-[11px] font-bold text-[#D50000] dark:text-[#E53935] cursor-pointer"
        >
          {editingSleep ? "Cancel" : "Log sleep"}
        </button>
      </div>

      <div className="flex items-center gap-4">
        <div className="shrink-0 w-[128px] h-[128px] relative">
          <svg
            width="128"
            height="128"
            viewBox="0 0 128 128"
            role="img"
            aria-label={`Activity ${activityPct} percent, Sleep ${sleepPct} percent, Food ${foodPct} percent`}
          >
            <RingCircle radius={54} strokeWidth={10} percent={activityPct} color="#E53935" />
            <RingCircle radius={40} strokeWidth={10} percent={sleepPct} color="#38BDF8" />
            <RingCircle radius={26} strokeWidth={10} percent={foodPct} color="#10B981" />
          </svg>
        </div>

        <div className="flex-1 min-w-0 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text)] dark:text-white min-w-0">
              <Activity className="w-3.5 h-3.5 text-[#E53935] shrink-0" />
              <span className="truncate">Activity</span>
            </span>
            <span className="font-mono font-bold text-[var(--text)] dark:text-white tabular-nums shrink-0">
              {activeCaloriesToday}/{activityGoal} kcal
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text)] dark:text-white min-w-0">
              <Moon className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate">Sleep</span>
            </span>
            <span className="font-mono font-bold text-[var(--text)] dark:text-white tabular-nums shrink-0">
              {metrics.sleepHours}/{metrics.sleepGoal}h
            </span>
          </div>

          <button
            type="button"
            onClick={onOpenNutrition}
            className="w-full flex items-center justify-between gap-2 text-xs text-left cursor-pointer hover:opacity-85"
          >
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text)] dark:text-white min-w-0">
              <Utensils className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="truncate">Food</span>
            </span>
            <span className="font-mono font-bold text-[var(--text)] dark:text-white tabular-nums shrink-0">
              {foodCalories}/{calorieTarget} kcal
            </span>
          </button>

          {editingSleep && (
            <form onSubmit={handleSaveSleep} className="flex items-center gap-1.5 pt-1">
              <input
                type="number"
                inputMode="decimal"
                step="0.5"
                min={0}
                max={24}
                value={sleepDraft}
                onChange={(e) => setSleepDraft(e.target.value)}
                placeholder="Hours slept (e.g. 7.5)"
                className="flex-1 min-w-0 min-h-[32px] px-2 rounded-lg bg-[var(--surface-2)] dark:bg-white/[0.06] border border-[var(--border)] dark:border-white/15 text-xs font-mono text-[var(--text)] dark:text-white"
              />
              <button
                type="submit"
                className="min-h-[32px] px-3 rounded-lg bg-sky-500 text-white text-xs font-bold cursor-pointer shrink-0"
              >
                Save
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
