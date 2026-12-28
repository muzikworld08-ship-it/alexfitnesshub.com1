import React, { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, Droplets, Dumbbell, Plus, Utensils, TrendingUp, Award } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { hasPaidAccess } from "../../utils/accessControl";
import { useProgramCatalog } from "../../hooks/useProgramCatalog";
import {
  DAILY_PROGRESS_UPDATED_EVENT,
  getUnifiedDailySnapshot,
  logUnifiedWater,
} from "../../utils/dailyProgressSourceOfTruth";

interface HomeDailyCheckCardProps {
  setView: (view: string) => void;
}

export default function HomeDailyCheckCard({ setView }: HomeDailyCheckCardProps) {
  const {
    user,
    activityLogs,
    programProgress,
    activeProgramId,
    updateWaterIntake,
  } = useApp();
  const { programs } = useProgramCatalog(false);
  const [tick, setTick] = useState(0);
  const [loggingWater, setLoggingWater] = useState(false);

  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    window.addEventListener(DAILY_PROGRESS_UPDATED_EVENT, bump);
    return () => window.removeEventListener(DAILY_PROGRESS_UPDATED_EVENT, bump);
  }, []);

  const snapshot = useMemo(
    () =>
      getUnifiedDailySnapshot({
        user,
        activityLogs,
        programs,
        programProgress,
        activeProgramId,
        isPaidMember: hasPaidAccess(user),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, activityLogs, programs, programProgress, activeProgramId, tick]
  );

  const handleAddWater = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user?.uid || loggingWater) return;
    setLoggingWater(true);
    try {
      await logUnifiedWater({
        uid: user.uid,
        dateKey: snapshot.todayKey,
        deltaGlasses: 1,
        updateWaterIntake,
      });
    } finally {
      setLoggingWater(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto w-full px-3 sm:px-4 pt-3 space-y-3">
      {/* Today's Checklist: Workout, Meals, Water (each with a tick) */}
      <section
        aria-label="Today's checklist"
        className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-2.5 shadow-xs"
      >
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h3 className="text-xs font-black uppercase tracking-wider text-[var(--fg-muted)]">
            Today
          </h3>
          <span className="text-xs font-bold text-[var(--fg-muted)] tabular-nums">
            {snapshot.streakDays}d streak
          </span>
        </div>

        {/* 1. Workout */}
        <button
          type="button"
          onClick={() => setView("challenges")}
          className="w-full min-h-[54px] px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] hover:border-[#E10600]/50 border border-[var(--line)] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              aria-label={snapshot.workoutDoneToday ? "Workout done" : "Workout not done"}
              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border ${
                snapshot.workoutDoneToday
                  ? "bg-[var(--success)] border-[var(--success)] text-white"
                  : "bg-[var(--surface)] border-[var(--line)] text-transparent"
              }`}
            >
              <Check className="w-4 h-4 stroke-[3]" />
            </span>
            <Dumbbell className="w-4 h-4 text-[#E10600] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--fg)] leading-tight">Workout</p>
              <p className="text-xs text-[var(--fg-muted)] truncate">
                {snapshot.workoutDoneToday ? "Done today" : "Tap to start"}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
        </button>

        {/* 2. Meals */}
        <button
          type="button"
          onClick={() => setView("nutrition")}
          className="w-full min-h-[54px] px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] hover:border-[#E10600]/50 border border-[var(--line)] flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              aria-label={snapshot.mealsGoalHit ? "Meals logged" : "No meals logged"}
              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border ${
                snapshot.mealsGoalHit
                  ? "bg-[var(--success)] border-[var(--success)] text-white"
                  : "bg-[var(--surface)] border-[var(--line)] text-transparent"
              }`}
            >
              <Check className="w-4 h-4 stroke-[3]" />
            </span>
            <Utensils className="w-4 h-4 text-[#E10600] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--fg)] leading-tight">Meals</p>
              <p className="text-xs text-[var(--fg-muted)] truncate tabular-nums">
                {snapshot.mealsLoggedToday > 0
                  ? `${snapshot.mealsLoggedToday} logged · ${snapshot.caloriesIn} kcal`
                  : "Tap to log local food"}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
        </button>

        {/* 3. Water */}
        <div className="w-full min-h-[54px] px-3.5 py-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setView("nutrition")}
            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
          >
            <span
              aria-label={snapshot.waterGoalHit ? "Water goal reached" : "Water goal pending"}
              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border ${
                snapshot.waterGoalHit
                  ? "bg-[var(--success)] border-[var(--success)] text-white"
                  : "bg-[var(--surface)] border-[var(--line)] text-transparent"
              }`}
            >
              <Check className="w-4 h-4 stroke-[3]" />
            </span>
            <Droplets className="w-4 h-4 text-[#E10600] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--fg)] leading-tight">Water</p>
              <p className="text-xs text-[var(--fg-muted)] truncate tabular-nums">
                {snapshot.waterGlasses}/{snapshot.waterGoalGlasses} glasses
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={(e) => void handleAddWater(e)}
            disabled={loggingWater}
            aria-label="Add 1 glass of water"
            className="shrink-0 min-h-[36px] px-3 rounded-lg bg-[#E10600] hover:opacity-90 disabled:opacity-60 text-white text-xs font-black flex items-center gap-1 cursor-pointer active:scale-95"
          >
            <Plus className="w-3.5 h-3.5 stroke-[3]" />
            <span>1 glass</span>
          </button>
        </div>
      </section>

      {/* Simple Weekly Summary: 1 Win + 1 Thing to Improve */}
      <section
        aria-label="Weekly summary"
        className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 shadow-xs"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-[var(--success)]/15 text-[var(--success)] flex items-center justify-center shrink-0 mt-0.5">
            <Award className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-black uppercase tracking-wider text-[var(--success)]">
              This Week&apos;s Win
            </p>
            <p className="text-xs font-semibold text-[var(--fg)] leading-snug mt-0.5">
              {snapshot.weeklySummary.win}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-[#E10600]/12 text-[#E10600] flex items-center justify-center shrink-0 mt-0.5">
            <TrendingUp className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-black uppercase tracking-wider text-[#E10600]">
              To Improve
            </p>
            <p className="text-xs font-semibold text-[var(--fg)] leading-snug mt-0.5">
              {snapshot.weeklySummary.toImprove}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
