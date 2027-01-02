import React, { useEffect, useMemo, useState } from "react";
import {
  Sparkles,
  Calendar,
  Play,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import {
  fetchPublishedAiWorkoutPlansForUser,
  type AiWorkoutPlanDoc,
} from "../../services/aiWorkoutRulesService";

interface CoachPlanProgressRecord {
  completedDays: Record<number, string>;
  activeDayNumber?: number;
  updatedAt: string;
}

export function getCoachPlanProgressKey(uid: string | undefined, planId: string): string {
  return `afh_coach_plan_progress_${uid || "guest"}_${planId}`;
}

export function getCoachSelectedPlanKey(uid: string | undefined): string {
  return `afh_coach_selected_plan_${uid || "guest"}`;
}

function readCoachPlanProgress(uid: string | undefined, planId: string): CoachPlanProgressRecord {
  try {
    const raw = window.localStorage.getItem(getCoachPlanProgressKey(uid, planId));
    if (!raw) return { completedDays: {}, updatedAt: "" };
    const parsed = JSON.parse(raw) as Partial<CoachPlanProgressRecord>;
    return {
      completedDays:
        parsed?.completedDays && typeof parsed.completedDays === "object"
          ? parsed.completedDays
          : {},
      activeDayNumber:
        typeof parsed?.activeDayNumber === "number" && parsed.activeDayNumber >= 1
          ? parsed.activeDayNumber
          : 1,
      updatedAt: typeof parsed?.updatedAt === "string" ? parsed.updatedAt : "",
    };
  } catch {
    return { completedDays: {}, updatedAt: "" };
  }
}

function writeCoachPlanProgress(
  uid: string | undefined,
  planId: string,
  record: CoachPlanProgressRecord
): void {
  try {
    window.localStorage.setItem(
      getCoachPlanProgressKey(uid, planId),
      JSON.stringify(record)
    );
  } catch {
    // Ignore storage quota issues
  }
}

interface AssignedAiPlanCardProps {
  /** Preloaded published coach plans from parent so switching tabs never flashes or double-fetches. */
  plans?: AiWorkoutPlanDoc[];
  onStartPlanDay?: (plan: AiWorkoutPlanDoc, dayNumber: number) => void;
  onCoachDayCompleted?: (plan: AiWorkoutPlanDoc, dayNumber: number) => void;
}

export default function AssignedAiPlanCard({
  plans: preloadedPlans,
  onStartPlanDay,
  onCoachDayCompleted,
}: AssignedAiPlanCardProps) {
  const { user, logWorkoutCompletion } = useApp();
  const [loading, setLoading] = useState(false);
  const [internalPlans, setInternalPlans] = useState<AiWorkoutPlanDoc[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>(() => {
    try {
      return window.localStorage.getItem(getCoachSelectedPlanKey(user?.uid)) || "";
    } catch {
      return "";
    }
  });
  const [activeDayNumber, setActiveDayNumber] = useState<number>(1);
  const [progressTick, setProgressTick] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const plans = preloadedPlans ?? internalPlans;

  useEffect(() => {
    if (preloadedPlans !== undefined) return;
    let cancelled = false;
    const loadPlans = async () => {
      if (!user?.uid) return;
      setLoading(true);
      setError(null);
      try {
        const list = await fetchPublishedAiWorkoutPlansForUser(user.uid);
        if (!cancelled) {
          setInternalPlans(list);
        }
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.message || "Could not load assigned AI workout plans.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    void loadPlans();
    return () => {
      cancelled = true;
    };
  }, [preloadedPlans, user?.uid]);

  const activePlan =
    plans.find((p) => p.planId === selectedPlanId) || plans[0] || null;

  // Restore saved active day for the currently selected coach plan
  useEffect(() => {
    if (!activePlan) return;
    const saved = readCoachPlanProgress(user?.uid, activePlan.planId);
    const savedDay = saved.activeDayNumber || 1;
    const exists = activePlan.days?.some((d) => d.dayNumber === savedDay);
    setActiveDayNumber(exists ? savedDay : activePlan.days?.[0]?.dayNumber || 1);
  }, [activePlan?.planId, user?.uid]);

  const planProgress = useMemo(() => {
    if (!activePlan) return { completedDays: {} as Record<number, string>, updatedAt: "" };
    return readCoachPlanProgress(user?.uid, activePlan.planId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePlan?.planId, user?.uid, progressTick]);

  const totalDays = activePlan?.days?.length || 0;
  const completedCount = useMemo(() => {
    if (!activePlan?.days) return 0;
    return activePlan.days.filter((d) => Boolean(planProgress.completedDays[d.dayNumber])).length;
  }, [activePlan?.days, planProgress.completedDays]);
  const pct = totalDays > 0 ? Math.min(100, Math.round((completedCount / totalDays) * 100)) : 0;

  const activeDay =
    activePlan?.days?.find((d) => d.dayNumber === activeDayNumber) ||
    activePlan?.days?.[0] ||
    null;

  const isActiveDayDone = Boolean(
    activeDay && planProgress.completedDays[activeDay.dayNumber]
  );

  const handleSelectPlan = (nextId: string) => {
    setSelectedPlanId(nextId);
    try {
      window.localStorage.setItem(getCoachSelectedPlanKey(user?.uid), nextId);
    } catch {
      // ignore
    }
  };

  const handleSelectDay = (dayNumber: number) => {
    setActiveDayNumber(dayNumber);
    if (!activePlan) return;
    const existing = readCoachPlanProgress(user?.uid, activePlan.planId);
    writeCoachPlanProgress(user?.uid, activePlan.planId, {
      ...existing,
      activeDayNumber: dayNumber,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleDayComplete = async (dayNumber: number) => {
    if (!activePlan) return;
    const existing = readCoachPlanProgress(user?.uid, activePlan.planId);
    const nextCompleted = { ...existing.completedDays };
    const wasDone = Boolean(nextCompleted[dayNumber]);

    if (wasDone) {
      delete nextCompleted[dayNumber];
    } else {
      nextCompleted[dayNumber] = new Date().toISOString();
    }

    writeCoachPlanProgress(user?.uid, activePlan.planId, {
      completedDays: nextCompleted,
      activeDayNumber: dayNumber,
      updatedAt: new Date().toISOString(),
    });
    setProgressTick((n) => n + 1);

    // Count completed coach-plan days toward the ONE shared streak
    if (!wasDone) {
      try {
        const dayObj = activePlan.days?.find((d) => d.dayNumber === dayNumber);
        await logWorkoutCompletion(
          `coach_plan_${activePlan.planId}_day_${dayNumber}`,
          dayObj?.drills?.length || 1,
          0,
          `${activePlan.title} — Day ${dayNumber}${dayObj?.focus ? ` (${dayObj.focus})` : ""}`
        );
      } catch {
        // Non-blocking: separate plan progress is already saved locally
      }
      onCoachDayCompleted?.(activePlan, dayNumber);
    }
  };

  if (loading && plans.length === 0) {
    return (
      <div className="p-5 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-center gap-2 text-xs font-semibold text-[#525252]">
        <RefreshCw className="w-4 h-4 animate-spin text-[#E10600]" />
        <span>Loading coach workout plan...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-700 dark:text-red-300">
        {error}
      </div>
    );
  }

  if (plans.length === 0) {
    return null;
  }

  return (
    <div className="p-5 sm:p-6 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-1 rounded-lg bg-[#E10600]/10 text-[#E10600] text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              <span>Coach Plan</span>
            </span>
            <span className="text-xs text-[#525252] dark:text-neutral-400 capitalize">
              {activePlan?.level} · {activePlan?.location}
            </span>
          </div>
          <h3 className="text-base sm:text-lg font-black text-[#171717] dark:text-white mt-1">
            {activePlan?.title}
          </h3>
          <p className="text-xs text-[#525252] dark:text-neutral-400 mt-0.5">
            {activePlan?.summary}
          </p>
        </div>

        {plans.length > 1 && (
          <select
            value={activePlan?.planId || ""}
            onChange={(e) => handleSelectPlan(e.target.value)}
            className="min-h-[38px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-white"
          >
            {plans.map((p) => (
              <option key={p.planId} value={p.planId}>
                {p.title} (v{p.version || 1})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Independent progress bar for Coach Plan */}
      {totalDays > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#525252] dark:text-neutral-400 tabular-nums">
            <span>Coach Plan Progress</span>
            <span>
              {completedCount}/{totalDays} days · {pct}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#E5E5E5] dark:bg-neutral-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#E10600] transition-all duration-300"
              style={{ width: `${Math.max(pct > 0 ? 4 : 0, pct)}%` }}
            />
          </div>
        </div>
      )}

      {activePlan?.safetyNotice && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{activePlan.safetyNotice}</span>
        </div>
      )}

      {/* Days selector */}
      {activePlan?.days && activePlan.days.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {activePlan.days.map((day) => {
              const isActive = day.dayNumber === activeDayNumber;
              const isDone = Boolean(planProgress.completedDays[day.dayNumber]);
              return (
                <button
                  key={day.dayNumber}
                  type="button"
                  onClick={() => handleSelectDay(day.dayNumber)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                    isActive
                      ? "bg-[#E10600] text-white border-[#E10600]"
                      : isDone
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                        : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-700"
                  }`}
                >
                  {isDone ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    Day {day.dayNumber}: {day.focus}
                  </span>
                </button>
              );
            })}
          </div>

          {activeDay && (
            <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <h4 className="text-sm font-black text-[#171717] dark:text-white">
                    {activeDay.title}
                  </h4>
                  <p className="text-[11px] text-[#525252] dark:text-neutral-400">
                    Focus: {activeDay.focus} · {activeDay.drills?.length || 0} verified exercises
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleToggleDayComplete(activeDay.dayNumber)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer transition ${
                      isActiveDayDone
                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                        : "bg-white dark:bg-[#121216] border-[#E5E5E5] dark:border-neutral-700 text-[#171717] dark:text-white"
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {isActiveDayDone ? `Day ${activeDay.dayNumber} Done` : `Mark Done`}
                    </span>
                  </button>
                  {onStartPlanDay && (
                    <button
                      type="button"
                      onClick={() => onStartPlanDay(activePlan, activeDay.dayNumber)}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer shadow-sm"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Start Day {activeDay.dayNumber} Workout</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                {activeDay.drills?.map((drill, idx) => (
                  <div
                    key={`${drill.exerciseId}-${idx}`}
                    className="p-3 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 flex items-center justify-center font-mono font-bold text-[#E10600] shrink-0">
                        {idx + 1}
                      </div>
                      <div>
                        <div className="font-bold text-[#171717] dark:text-white">
                          {drill.exerciseName}
                        </div>
                        <div className="text-[11px] text-[#525252] dark:text-neutral-400">
                          {drill.sets} sets × {drill.reps} reps · Rest {drill.restSeconds}s
                          {drill.note ? ` · ${drill.note}` : ""}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
