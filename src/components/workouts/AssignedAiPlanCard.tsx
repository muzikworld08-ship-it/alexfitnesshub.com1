import React, { useEffect, useState } from "react";
import { Sparkles, Calendar, Dumbbell, Play, CheckCircle2, AlertTriangle, RefreshCw } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { fetchPublishedAiWorkoutPlansForUser, type AiWorkoutPlanDoc } from "../../services/aiWorkoutRulesService";

interface AssignedAiPlanCardProps {
  onStartPlanDay?: (plan: AiWorkoutPlanDoc, dayNumber: number) => void;
}

export default function AssignedAiPlanCard({ onStartPlanDay }: AssignedAiPlanCardProps) {
  const { user } = useApp();
  const [loading, setLoading] = useState(false);
  const [plans, setPlans] = useState<AiWorkoutPlanDoc[]>([]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [activeDayNumber, setActiveDayNumber] = useState<number>(1);
  const [error, setError] = useState<string | null>(null);

  const loadPlans = async () => {
    if (!user?.uid) return;
    setLoading(true);
    setError(null);
    try {
      const list = await fetchPublishedAiWorkoutPlansForUser(user.uid);
      setPlans(list);
      if (list.length > 0 && !selectedPlanId) {
        setSelectedPlanId(list[0].planId);
      }
    } catch (err: any) {
      setError(err?.message || "Could not load assigned AI workout plans.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPlans();
  }, [user?.uid]);

  const activePlan = plans.find((p) => p.planId === selectedPlanId) || plans[0] || null;
  const activeDay = activePlan?.days?.find((d) => d.dayNumber === activeDayNumber) || activePlan?.days?.[0] || null;

  if (loading && plans.length === 0) {
    return (
      <div className="p-5 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-center gap-2 text-xs font-semibold text-[#525252]">
        <RefreshCw className="w-4 h-4 animate-spin text-[#E10600]" />
        <span>Loading assigned AI workout plan...</span>
      </div>
    );
  }

  if (plans.length === 0) {
    return null; // Don't render if no coach-assigned AI plan
  }

  return (
    <div className="p-5 sm:p-6 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-[#E10600]/10 text-[#E10600] text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3" />
              <span>Coach Assigned AI Plan</span>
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
            value={selectedPlanId}
            onChange={(e) => setSelectedPlanId(e.target.value)}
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
              return (
                <button
                  key={day.dayNumber}
                  type="button"
                  onClick={() => setActiveDayNumber(day.dayNumber)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                    isActive
                      ? "bg-[#E10600] text-white border-[#E10600]"
                      : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-700"
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Day {day.dayNumber}: {day.focus}</span>
                </button>
              );
            })}
          </div>

          {activeDay && (
            <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-black text-[#171717] dark:text-white">
                    {activeDay.title}
                  </h4>
                  <p className="text-[11px] text-[#525252] dark:text-neutral-400">
                    Focus: {activeDay.focus} · {activeDay.drills?.length || 0} verified exercises
                  </p>
                </div>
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
                        <div className="font-bold text-[#171717] dark:text-white">{drill.exerciseName}</div>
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
