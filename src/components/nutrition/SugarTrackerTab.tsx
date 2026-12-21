import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Coffee,
  CupSoda,
  Donut,
  Flame,
  Heart,
  ShieldCheck,
  Sparkles,
  Trash2
} from "lucide-react";
import { NATURAL_FOODS_CATALOG, type NaturalFoodItem } from "../../data/naturalFoods";
import type { UserProfile } from "../../types";
import {
  addDaysToDateKey,
  deleteNutritionEntry,
  getLocalDateKey,
  saveNutritionEntry,
  type NutritionEntry
} from "../../services/nutritionService";

export type SugarMode = "limit" | "cut";

export function computeDailySugarBudgetG(
  sugarMode: SugarMode,
  gender?: string,
  age?: number
): { budgetG: number | null; isMinorMode: boolean; summary: string } {
  if (typeof age === "number" && Number.isFinite(age) && age > 0 && age < 18) {
    return {
      budgetG: null,
      isMinorMode: true,
      summary: "Youth Balance Mode: Focus on delicious whole fruit swaps and steady energy rather than strict gram counting."
    };
  }
  if (sugarMode === "cut") {
    return {
      budgetG: 0,
      isMinorMode: false,
      summary: "Zero added sugar mode (0 g/day added sugar; natural whole fruits stay welcome)."
    };
  }
  const g = (gender || "").toLowerCase();
  const budgetG = g.includes("female") ? 25 : g.includes("male") || g === "m" ? 36 : 30;
  return {
    budgetG,
    isMinorMode: false,
    summary: `Daily added-sugar cap: ${budgetG} g/day.`
  };
}

export function getSugarSwapSuggestions(cravingTrigger?: string): NaturalFoodItem[] {
  const catalogById = new Map(NATURAL_FOODS_CATALOG.map((item) => [item.id, item]));
  const idsByTrigger: Record<string, string[]> = {
    stressed: ["fruit_banana", "nut_walnut", "seed_pumpkin"],
    tired: ["fruit_dates", "fruit_orange", "nut_almond"],
    bored: ["fruit_watermelon", "fruit_grapes", "seed_sunflower"],
    social: ["fruit_pineapple", "nut_coconut", "nut_cashew"],
    habit: ["fruit_pawpaw", "nut_tigernut", "fruit_apple"]
  };
  const chosenIds = idsByTrigger[(cravingTrigger || "").toLowerCase()] || [
    "fruit_watermelon",
    "nut_tigernut",
    "seed_pumpkin"
  ];
  return chosenIds
    .map((id) => catalogById.get(id))
    .filter((item): item is NaturalFoodItem => Boolean(item));
}

interface Props {
  uid: string;
  user: UserProfile | null;
  entries: NutritionEntry[];
  onUpdateUserProfile: (patch: Partial<UserProfile>) => Promise<void>;
  onEntriesChanged: () => Promise<void>;
  onToast: (msg: string) => void;
}

const QUICK_SUGAR_LOGS: Array<{
  label: string;
  category: string;
  grams: number;
  icon: "soda" | "pastry" | "tea";
}> = [
  { label: "Sugary Drink", category: "Sugary Drink", grams: 35, icon: "soda" },
  { label: "Sweets & Pastries", category: "Sweets & Pastries", grams: 24, icon: "pastry" },
  { label: "Tea/Coffee Spoons", category: "Tea/Coffee Spoons", grams: 12, icon: "tea" }
];

const CRAVING_TRIGGERS = ["Bored", "Stressed", "Tired", "Habit", "Social"];

export default function SugarTrackerTab({
  uid,
  user,
  entries,
  onUpdateUserProfile,
  onEntriesChanged,
  onToast
}: Props) {
  const todayKey = getLocalDateKey();
  const [sugarMode, setSugarMode] = useState<SugarMode>(() => user?.sugarMode || "limit");
  const [teaSpoons, setTeaSpoons] = useState<number>(2);
  const [cravingTime, setCravingTime] = useState<string>("Afternoon");
  const [cravingTrigger, setCravingTrigger] = useState<string>("Tired");
  const [saving, setSaving] = useState(false);

  const budgetInfo = useMemo(
    () => computeDailySugarBudgetG(sugarMode, user?.gender, user?.age),
    [sugarMode, user?.gender, user?.age]
  );

  const sugarEntriesToday = useMemo(
    () => entries.filter((e) => e.type === "sugar" && e.date === todayKey),
    [entries, todayKey]
  );

  const addedSugarTodayG = useMemo(
    () => sugarEntriesToday.reduce((sum, e) => sum + (Number(e.sugarGrams) || 0), 0),
    [sugarEntriesToday]
  );

  // Last 7 days bar chart data
  const last7Days = useMemo(() => {
    const out: Array<{ dateKey: string; label: string; grams: number }> = [];
    for (let offset = -6; offset <= 0; offset++) {
      const dk = addDaysToDateKey(todayKey, offset);
      const grams = entries
        .filter((e) => e.type === "sugar" && e.date === dk)
        .reduce((acc, e) => acc + (Number(e.sugarGrams) || 0), 0);
      const dt = new Date(`${dk}T12:00:00`);
      out.push({
        dateKey: dk,
        label: dt.toLocaleDateString(undefined, { weekday: "short" }),
        grams
      });
    }
    return out;
  }, [entries, todayKey]);

  // Sugar-free / within-budget streak counter
  const sugarStreakDays = useMemo(() => {
    let count = 0;
    for (let offset = 0; offset < 30; offset++) {
      const dk = addDaysToDateKey(todayKey, -offset);
      const daySugar = entries.filter((e) => e.type === "sugar" && e.date === dk);
      if (daySugar.length === 0) {
        if (offset === 0) continue;
        break;
      }
      const total = daySugar.reduce((s, e) => s + (Number(e.sugarGrams) || 0), 0);
      const limitG = budgetInfo.budgetG ?? 30;
      if (total <= limitG) {
        count += 1;
      } else {
        break;
      }
    }
    return count;
  }, [entries, todayKey, budgetInfo.budgetG]);

  const swapSuggestions = useMemo(
    () => getSugarSwapSuggestions(cravingTrigger),
    [cravingTrigger]
  );

  const handleSwitchMode = async (mode: SugarMode) => {
    setSugarMode(mode);
    const nextBudget = computeDailySugarBudgetG(mode, user?.gender, user?.age).budgetG;
    await onUpdateUserProfile({
      sugarMode: mode,
      ...(typeof nextBudget === "number" ? { dailySugarBudgetG: nextBudget } : {})
    }).catch(() => {});
  };

  const handleQuickLogSugar = async (item: typeof QUICK_SUGAR_LOGS[number]) => {
    setSaving(true);
    const grams = item.category === "Tea/Coffee Spoons" ? teaSpoons * 4 : item.grams;
    await saveNutritionEntry(uid, {
      type: "sugar",
      date: todayKey,
      sugarGrams: grams,
      sugarCategory: item.category,
      sugarMode,
      notes: `${item.category}${item.category === "Tea/Coffee Spoons" ? ` (${teaSpoons} tsp)` : ""}`
    });
    onToast(`Logged ${item.category} (+${grams} g added sugar).`);
    await onEntriesChanged();
    setSaving(false);
  };

  const handleLogSugarFreeSwap = async (swapItem: NaturalFoodItem) => {
    setSaving(true);
    await saveNutritionEntry(uid, {
      type: "sugar",
      date: todayKey,
      sugarGrams: 0,
      sugarCategory: "Craving Swap",
      sugarMode,
      cravingTrigger: `${cravingTime} · ${cravingTrigger}`,
      swapChosen: swapItem.name,
      notes: `Replaced sugar craving with ${swapItem.name}`
    });
    onToast(`Great swap! Logged ${swapItem.name} (0 g added sugar).`);
    await onEntriesChanged();
    setSaving(false);
  };

  const handleDeleteSugarEntry = async (id: string) => {
    await deleteNutritionEntry(uid, id);
    await onEntriesChanged();
  };

  const chartScaleMax = Math.max(40, budgetInfo.budgetG || 36, ...last7Days.map((d) => d.grams));

  return (
    <div className="space-y-4">
      {/* Mode & Budget Card */}
      <div className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-3xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-[var(--text)] dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#E10600]" />
              Sugar &amp; Craving Tracker
            </h2>
            <p className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 mt-0.5">{budgetInfo.summary}</p>
          </div>
          {sugarStreakDays > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center gap-1">
              <Flame className="w-3.5 h-3.5" /> {sugarStreakDays}d streak
            </span>
          )}
        </div>

        {/* Minor Mode vs Adult Limit/Cut Switcher */}
        {budgetInfo.isMinorMode ? (
          <div className="p-3.5 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 flex items-start gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-xs font-black text-white">Positive Habit Swaps &amp; Balanced Fuel</div>
              <p className="text-[11px] text-[var(--text-muted)] dark:text-neutral-300 leading-relaxed">
                Healthy teen habits grow best by adding fresh fruits, plain water, and energizing whole meals—no strict restriction needed.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleSwitchMode("limit")}
                className={`min-h-[42px] rounded-xl text-xs font-black border cursor-pointer ${
                  sugarMode === "limit"
                    ? "bg-[#E10600] text-white border-[#E10600]"
                    : "bg-[var(--surface-2)] dark:bg-white/[0.04] text-[var(--text-muted)] dark:text-neutral-300 border-[var(--border)] dark:border-white/10"
                }`}
              >
                Limit Sugar ({computeDailySugarBudgetG("limit", user?.gender, user?.age).budgetG} g)
              </button>
              <button
                type="button"
                onClick={() => void handleSwitchMode("cut")}
                className={`min-h-[42px] rounded-xl text-xs font-black border cursor-pointer ${
                  sugarMode === "cut"
                    ? "bg-[#E10600] text-white border-[#E10600]"
                    : "bg-[var(--surface-2)] dark:bg-white/[0.04] text-[var(--text-muted)] dark:text-neutral-300 border-[var(--border)] dark:border-white/10"
                }`}
              >
                Cut Sugar (0 g)
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.04] border border-[var(--border)] dark:border-white/10 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-mono uppercase text-[var(--text-muted)] dark:text-neutral-400">Added Sugar Today</div>
                <div className="text-2xl font-black text-white tabular-nums mt-0.5">
                  {addedSugarTodayG}g{" "}
                  <span className="text-xs font-normal text-[var(--text-muted)] dark:text-neutral-400">
                    / {budgetInfo.budgetG}g cap
                  </span>
                </div>
              </div>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  addedSugarTodayG <= (budgetInfo.budgetG ?? 30)
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-rose-500/20 text-rose-300"
                }`}
              >
                {addedSugarTodayG <= (budgetInfo.budgetG ?? 30) ? "Within Goal" : "Over Cap"}
              </span>
            </div>
          </div>
        )}

        {/* Quick Log Buttons */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase text-[var(--text-muted)] dark:text-neutral-300">
              {budgetInfo.isMinorMode ? "Sweet Treat Check-In" : "Quick Added-Sugar Log"}
            </span>
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] dark:text-neutral-400">
              <span>Tea spoons:</span>
              {[1, 2, 3].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setTeaSpoons(n)}
                  className={`w-6 h-6 rounded-md text-[10px] font-bold border cursor-pointer ${
                    teaSpoons === n
                      ? "bg-[#E10600] text-white border-[#E10600]"
                      : "bg-[var(--surface-2)] dark:bg-white/5 text-[var(--text-muted)] dark:text-neutral-300 border-[var(--border)] dark:border-white/10"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {QUICK_SUGAR_LOGS.map((item) => {
              const g = item.category === "Tea/Coffee Spoons" ? teaSpoons * 4 : item.grams;
              return (
                <button
                  key={item.category}
                  type="button"
                  disabled={saving}
                  onClick={() => void handleQuickLogSugar(item)}
                  className="p-3 rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.04] hover:bg-neutral-200/70 dark:hover:bg-white/[0.09] border border-[var(--border)] dark:border-white/10 flex flex-col items-center text-center gap-1.5 cursor-pointer"
                >
                  {item.icon === "soda" && <CupSoda className="w-5 h-5 text-[#E10600]" />}
                  {item.icon === "pastry" && <Donut className="w-5 h-5 text-amber-400" />}
                  {item.icon === "tea" && <Coffee className="w-5 h-5 text-sky-400" />}
                  <span className="text-[11px] font-bold text-white leading-tight">{item.label}</span>
                  {!budgetInfo.isMinorMode && (
                    <span className="text-[10px] font-mono text-[var(--text-muted)] dark:text-neutral-400">+{g} g</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Craving Logger & Whole-Food Swaps */}
      <div className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-3xl p-4 space-y-3.5">
        <div className="flex items-center gap-2">
          <Heart className="w-4 h-4 text-emerald-400" />
          <h3 className="text-xs font-black uppercase tracking-wider text-[var(--text)] dark:text-white">
            Craving Logger &amp; Instant Whole-Food Swaps
          </h3>
        </div>

        {Array.isArray(user?.cravings) && user.cravings.length > 0 && (
          <p className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400">
            Your focus cravings: <strong className="text-neutral-200">{user.cravings.join(", ")}</strong>
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 uppercase font-mono block mb-1">
              Time of Day
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {["Morning", "Afternoon", "Night"].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setCravingTime(t)}
                  className={`min-h-[34px] rounded-xl text-[11px] font-bold border cursor-pointer ${
                    cravingTime === t
                      ? "bg-[#E10600] text-white border-[#E10600]"
                      : "bg-[var(--surface-2)] dark:bg-white/[0.04] text-[var(--text-muted)] dark:text-neutral-300 border-[var(--border)] dark:border-white/10"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 uppercase font-mono block mb-1">
              Trigger
            </label>
            <div className="flex flex-wrap gap-1.5">
              {CRAVING_TRIGGERS.map((trig) => (
                <button
                  key={trig}
                  type="button"
                  onClick={() => setCravingTrigger(trig)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                    cravingTrigger === trig
                      ? "bg-[#E10600] text-white border-[#E10600]"
                      : "bg-[var(--surface-2)] dark:bg-white/[0.04] text-[var(--text-muted)] dark:text-neutral-300 border-[var(--border)] dark:border-white/10"
                  }`}
                >
                  {trig}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <div className="text-[11px] font-bold text-emerald-300">
            3 Natural Swaps for {cravingTime} &ldquo;{cravingTrigger}&rdquo; Cravings:
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {swapSuggestions.map((swap) => (
              <div
                key={swap.id}
                className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="text-xs font-black text-white">{swap.name}</div>
                  <div className="text-[10px] text-[var(--text-muted)] dark:text-neutral-300 mt-0.5">{swap.serving} · ~{swap.estimatedKcal} kcal</div>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleLogSugarFreeSwap(swap)}
                  className="min-h-[32px] w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Pick This Swap</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 7-Day Sugar Chart + Today Logs */}
      {!budgetInfo.isMinorMode && (
        <div className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-[var(--text-muted)] dark:text-neutral-300">
              7-Day Added Sugar History
            </span>
            <span className="text-[10px] font-mono text-[var(--text-muted)] dark:text-neutral-400">
              Cap: {budgetInfo.budgetG}g
            </span>
          </div>
          <div className="h-36 grid grid-cols-7 gap-2 items-end pt-4">
            {last7Days.map((d) => {
              const barH = Math.max(4, Math.round((d.grams / chartScaleMax) * 96));
              const overCap = budgetInfo.budgetG !== null && d.grams > budgetInfo.budgetG;
              return (
                <div key={d.dateKey} className="flex flex-col items-center justify-end h-full">
                  <span className="text-[9px] font-mono text-[var(--text-muted)] dark:text-neutral-400 mb-1 tabular-nums">
                    {d.grams > 0 ? `${d.grams}g` : ""}
                  </span>
                  <div
                    className={`w-full max-w-[24px] rounded-t-lg ${
                      overCap ? "bg-rose-500" : d.grams > 0 ? "bg-amber-400" : "bg-white/10"
                    }`}
                    style={{ height: `${barH}px` }}
                  />
                  <span className="text-[10px] font-bold text-[var(--text-muted)] dark:text-neutral-400 mt-1.5">{d.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {sugarEntriesToday.length > 0 && (
        <div className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-3.5 space-y-2">
          <div className="text-xs font-black uppercase tracking-wider text-[var(--text-muted)] dark:text-neutral-300">
            Today&apos;s Sugar &amp; Swap Check-Ins
          </div>
          {sugarEntriesToday.map((entry) => (
            <div
              key={entry.id}
              className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-[var(--border)] dark:border-white/10 last:border-0"
            >
              <div>
                <span className="font-bold text-white">{entry.sugarCategory || "Entry"}</span>
                {entry.swapChosen && (
                  <span className="text-emerald-300 ml-1.5">→ {entry.swapChosen}</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[var(--text-muted)] dark:text-neutral-300">{entry.sugarGrams ?? 0} g</span>
                <button
                  type="button"
                  onClick={() => void handleDeleteSugarEntry(entry.id)}
                  className="text-neutral-500 hover:text-rose-400 cursor-pointer"
                  aria-label="Delete sugar entry"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
