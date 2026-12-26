import React, { useEffect, useMemo, useState } from "react";
import { CalendarDays, Flame, Footprints, Plus, Zap } from "lucide-react";
import {
  fetchDailyMetricsRemote,
  getTodayMetricsDateKey,
  loadLocalDailyMetrics,
  saveDailyMetrics,
  subscribeDailyMetrics,
  type DailyMetricsRecord,
} from "../../services/dailyMetricsService";
import type { ActivityLog } from "../../types";

interface HomeWeeklySummaryCardProps {
  userId?: string;
  activityLogs: ActivityLog[];
  onOpenCardio?: () => void;
}

const WEEK_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getCurrentWeekDates(): { label: string; dateKey: string; dayNum: number; isToday: boolean }[] {
  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const dow = now.getDay(); // 0=Sun..6=Sat
  const offsetToMon = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetToMon);

  return WEEK_LABELS.map((label, i) => {
    const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const dateKey = toLocalDateKey(dt);
    return { label, dateKey, dayNum: dt.getDate(), isToday: dateKey === todayKey };
  });
}

function extractActivityDateKey(log: ActivityLog): string | null {
  const raw = (log as any)?.date || (log as any)?.completedAt || (log as any)?.timestamp || (log as any)?.createdAt;
  if (!raw) return null;
  if (typeof raw === "string" && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return null;
  return toLocalDateKey(dt);
}

function computeStreakDays(completedDates: Set<string>): number {
  let streak = 0;
  const now = new Date();
  // Allow streak to start today or yesterday if today isn't logged yet
  const startOffset = completedDates.has(toLocalDateKey(now)) ? 0 : 1;
  for (let i = startOffset; i < 365; i += 1) {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    if (completedDates.has(toLocalDateKey(dt))) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

export default function HomeWeeklySummaryCard({
  userId,
  activityLogs,
}: HomeWeeklySummaryCardProps) {
  const todayKey = getTodayMetricsDateKey();
  const [metrics, setMetrics] = useState<DailyMetricsRecord>(() =>
    loadLocalDailyMetrics(userId, todayKey)
  );
  const [showStepInput, setShowStepInput] = useState(false);
  const [stepDraft, setStepDraft] = useState("");

  useEffect(() => {
    setMetrics(loadLocalDailyMetrics(userId, todayKey));
    void fetchDailyMetricsRemote(userId, todayKey).then(setMetrics);
    return subscribeDailyMetrics(() => {
      setMetrics(loadLocalDailyMetrics(userId, todayKey));
    });
  }, [userId, todayKey]);

  const { weekDays, streakDays, todayWorkoutCalories } = useMemo(() => {
    const dateSet = new Set<string>();
    let todayBurn = 0;

    for (const log of activityLogs || []) {
      const dk = extractActivityDateKey(log);
      if (dk) {
        dateSet.add(dk);
        if (dk === todayKey) {
          todayBurn += Math.max(0, Number((log as any)?.caloriesBurned || (log as any)?.calories || 0));
        }
      }
    }

    // Include cardio logs stored locally for today
    try {
      const rawCardio = localStorage.getItem(`alexfit_cardio_logs_${userId || "guest"}`);
      const parsed = rawCardio ? JSON.parse(rawCardio) : [];
      if (Array.isArray(parsed)) {
        for (const c of parsed) {
          const dk = String(c?.startedAt || c?.createdAt || "").slice(0, 10);
          if (/^\d{4}-\d{2}-\d{2}$/.test(dk)) {
            dateSet.add(dk);
            if (dk === todayKey) {
              todayBurn += Math.max(0, Number(c?.caloriesBurned || c?.calories || 0));
            }
          }
        }
      }
    } catch {}

    const days = getCurrentWeekDates().map((d) => ({
      ...d,
      done: dateSet.has(d.dateKey),
    }));

    return {
      weekDays: days,
      streakDays: computeStreakDays(dateSet),
      todayWorkoutCalories: Math.round(todayBurn),
    };
  }, [activityLogs, todayKey, userId]);

  const estimatedStepCalories = Math.round((metrics.steps || 0) * 0.04);
  const totalCaloriesBurned = Math.max(
    metrics.activeCaloriesBurned || 0,
    todayWorkoutCalories + estimatedStepCalories
  );

  const handleQuickAddSteps = async (delta: number) => {
    const next = await saveDailyMetrics(
      userId,
      { steps: Math.max(0, (metrics.steps || 0) + delta) },
      todayKey
    );
    setMetrics(next);
  };

  const handleSaveStepDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = Math.max(0, Math.round(Number(stepDraft) || 0));
    const next = await saveDailyMetrics(userId, { steps: val }, todayKey);
    setMetrics(next);
    setShowStepInput(false);
    setStepDraft("");
  };

  return (
    <section
      data-testid="home-weekly-summary-card"
      className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarDays className="w-4 h-4 text-[#D50000] dark:text-[#E53935] shrink-0" />
          <h2 className="font-heading text-sm font-bold text-[var(--text)] dark:text-white truncate">
            This Week
          </h2>
        </div>
        <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/35 text-[11px] font-bold text-amber-700 dark:text-amber-300 shrink-0 tabular-nums">
          <Flame className="w-3.5 h-3.5 shrink-0" />
          <span>{streakDays} day streak</span>
        </div>
      </div>

      {/* Mon–Sun calendar strip */}
      <div className="grid grid-cols-7 gap-1.5">
        {weekDays.map((day) => (
          <div
            key={day.dateKey}
            className={`rounded-xl py-2 px-1 flex flex-col items-center gap-1 border text-center transition ${
              day.isToday
                ? "bg-[#E53935]/12 border-[#E53935]/60 text-[var(--text)] dark:text-white"
                : day.done
                  ? "bg-emerald-500/10 border-emerald-500/35 text-[var(--text)] dark:text-white"
                  : "bg-[var(--surface-2)] dark:bg-white/[0.04] border-transparent text-[var(--text-muted)] dark:text-neutral-400"
            }`}
          >
            <span className="text-[10px] font-semibold uppercase leading-none">
              {day.label}
            </span>
            <span className="text-xs font-bold tabular-nums leading-none">
              {day.dayNum}
            </span>
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                day.done ? "bg-emerald-500" : day.isToday ? "bg-[#E53935]" : "bg-neutral-400/30"
              }`}
              aria-hidden="true"
            />
          </div>
        ))}
      </div>

      {/* Steps & Calories Burned */}
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <div className="rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10 p-3 space-y-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[var(--text-muted)] dark:text-neutral-400">
              <Footprints className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              Steps
            </span>
            <button
              type="button"
              onClick={() => {
                setStepDraft(String(metrics.steps || ""));
                setShowStepInput((v) => !v);
              }}
              className="text-[10px] font-bold text-[#D50000] dark:text-[#E53935] cursor-pointer"
            >
              {showStepInput ? "Cancel" : "Log"}
            </button>
          </div>
          <div className="flex items-baseline justify-between gap-1">
            <span className="text-lg font-extrabold font-mono text-[var(--text)] dark:text-white tabular-nums">
              {metrics.steps.toLocaleString()}
            </span>
            <span className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 tabular-nums">
              / {metrics.stepGoal.toLocaleString()}
            </span>
          </div>
          {showStepInput ? (
            <form onSubmit={handleSaveStepDraft} className="flex items-center gap-1">
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={stepDraft}
                onChange={(e) => setStepDraft(e.target.value)}
                placeholder="Steps"
                className="w-full min-h-[28px] px-2 rounded-lg bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/15 text-xs font-mono text-[var(--text)] dark:text-white"
              />
              <button
                type="submit"
                className="min-h-[28px] px-2 rounded-lg bg-[#E53935] text-white text-[10px] font-bold cursor-pointer shrink-0"
              >
                Save
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => void handleQuickAddSteps(1000)}
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-600 dark:text-sky-400 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              1,000 steps (manual)
            </button>
          )}
        </div>

        <div className="rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10 p-3 space-y-1.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-[var(--text-muted)] dark:text-neutral-400">
            <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            Burned Today
          </span>
          <div className="flex items-baseline gap-1">
            <span className="text-lg font-extrabold font-mono text-[var(--text)] dark:text-white tabular-nums">
              {totalCaloriesBurned.toLocaleString()}
            </span>
            <span className="text-[11px] font-semibold text-[var(--text-muted)] dark:text-neutral-400">
              kcal
            </span>
          </div>
          <p className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 leading-tight">
            {todayWorkoutCalories > 0
              ? `${todayWorkoutCalories} kcal workouts + steps`
              : "Estimated from steps & logs"}
          </p>
        </div>
      </div>
    </section>
  );
}
