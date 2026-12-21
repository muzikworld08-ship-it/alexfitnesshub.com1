import React, { useMemo, useState } from "react";
import { ShieldAlert, Target } from "lucide-react";
import type { UserProfile } from "../../types";
import { assessBodySafety } from "../../utils/bodySafetyRules";
import { AnimatedCounter } from "../ui/InteractivePrimitives";

interface GoalTrackerPanelProps {
  user?: UserProfile | null;
  currentWeightKg?: number | null;
}

export default function GoalTrackerPanel({ user, currentWeightKg }: GoalTrackerPanelProps) {
  const safety = useMemo(() => assessBodySafety(user), [user]);
  const [startKg, setStartKg] = useState(
    currentWeightKg && currentWeightKg > 25 ? String(currentWeightKg) : "75"
  );
  const [goalKg, setGoalKg] = useState(
    currentWeightKg && currentWeightKg > 25 ? String(Math.round(currentWeightKg - 4)) : "71"
  );

  const projection = useMemo(() => {
    const start = Number(startKg);
    const goal = Number(goalKg);
    if (!Number.isFinite(start) || !Number.isFinite(goal) || start <= 20 || goal <= 20) {
      return null;
    }
    const diff = goal - start;
    if (Math.abs(diff) < 0.2) {
      return { type: "maintain" as const, diff: 0, earlyDate: "", lateDate: "" };
    }
    if (diff < 0 && safety.restrictDeficit) {
      return { type: "blocked" as const, diff, earlyDate: "", lateDate: "" };
    }
    const abs = Math.abs(diff);
    const fastWeeks = Math.max(1, Math.ceil(abs / 0.5));
    const steadyWeeks = Math.max(fastWeeks + 1, Math.ceil(abs / 0.25));
    const fmt = (weeks: number) => {
      const d = new Date(Date.now() + weeks * 7 * 86400000);
      return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    };
    return {
      type: diff < 0 ? ("loss" as const) : ("gain" as const),
      diff,
      earlyDate: fmt(fastWeeks),
      lateDate: fmt(steadyWeeks),
    };
  }, [startKg, goalKg, safety.restrictDeficit]);

  return (
    <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Target className="w-4 h-4 text-[var(--primary)]" />
        <h2 className="text-base font-black uppercase tracking-tight text-[var(--fg)]">
          Goal Tracker
        </h2>
      </div>

      {safety.restrictDeficit && (
        <div className="rounded-xl border border-[var(--warning)]/50 bg-[var(--warning)]/10 p-3 flex items-start gap-2 text-xs text-[var(--fg)]">
          <ShieldAlert className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
          <span>
            Weight-loss projections are turned off ({safety.reasons.join(", ")}). {safety.guidanceText}
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-bold text-[var(--fg)]">Current (kg)</label>
          <input
            type="number"
            step="0.1"
            value={startKg}
            onChange={(e) => setStartKg(e.target.value)}
            className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
          />
        </div>
        <div>
          <label className="text-xs font-bold text-[var(--fg)]">Target (kg)</label>
          <input
            type="number"
            step="0.1"
            value={goalKg}
            onChange={(e) => setGoalKg(e.target.value)}
            className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
          />
        </div>
      </div>

      {projection?.type === "blocked" ? (
        <p className="text-xs text-[var(--fg-muted)]">
          Focus on balanced habits and steady energy instead of a weight-loss timeline. Consider a professional for tailored guidance.
        </p>
      ) : projection?.type === "maintain" ? (
        <p className="text-xs font-semibold text-[var(--success)]">
          Right on target — keep reinforcing your steady weekly habits.
        </p>
      ) : projection ? (
        <div className="rounded-xl bg-[var(--surface-2)] p-3 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-[var(--fg-muted)]">
              Estimated timeframe (0.25–0.5 kg/week)
            </p>
            <p className="text-sm font-black text-[var(--fg)] mt-0.5">
              {projection.earlyDate} – {projection.lateDate}
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-lg font-black text-[var(--primary)]">
              <AnimatedCounter value={Math.abs(projection.diff)} decimals={1} suffix=" kg" />
            </p>
            <p className="text-[10px] text-[var(--fg-muted)]">Estimated</p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
