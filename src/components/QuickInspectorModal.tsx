import React, { useEffect, useState } from "react";
import { Sparkles, Dumbbell, Apple, X, Play, ArrowRight, Zap, CheckCircle2 } from "lucide-react";
import { useApp } from "../context/AppContext";
import { getLocalDateKey } from "../services/dateTimeService";
import { loadNutritionEntriesRange, type NutritionEntry } from "../services/nutritionService";

interface QuickInspectorModalProps {
  open: boolean;
  onClose: () => void;
  setView: (view: string) => void;
}

export default function QuickInspectorModal({
  open,
  onClose,
  setView,
}: QuickInspectorModalProps) {
  const { user, activeProgramId, programProgress, activityLogs } = useApp();
  const [todayEntries, setTodayEntries] = useState<NutritionEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const uid = user?.uid || "guest";
  const todayKey = getLocalDateKey();

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    void loadNutritionEntriesRange(uid, todayKey, todayKey)
      .then((res) => {
        if (active) setTodayEntries(res.entries || []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, uid, todayKey]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const activeProgram = activeProgramId ? programProgress?.[activeProgramId] : null;
  const foodEntries = todayEntries.filter((e) => e.type === "food");
  const consumedCal = foodEntries.reduce((a, e) => a + (e.calories || 0), 0);
  const consumedProt = foodEntries.reduce((a, e) => a + (e.proteinG || 0), 0);
  const calorieTarget = user?.nutritionProfile?.calorieTarget || 2100;
  const proteinTarget = user?.nutritionProfile?.proteinTargetG || 140;
  const calLeft = Math.max(0, calorieTarget - consumedCal);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick overview display"
    >
      <div
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-6 space-y-4 shadow-2xl text-[var(--fg)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--line)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#E10600]/15 border border-[#E10600]/30 text-[#E10600] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black uppercase tracking-wider text-[#E10600]">
                Live Inspector
              </p>
              <h3 className="text-base font-black text-[var(--fg)] truncate mt-0.5">
                {user?.displayName || "Athlete"} Overview
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="w-10 h-10 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center text-[var(--fg)] hover:bg-[var(--line)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Active Program Card */}
        <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-4 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold text-[var(--fg-muted)]">
            <span className="inline-flex items-center gap-1.5 text-[var(--fg)]">
              <Dumbbell className="w-3.5 h-3.5 text-[#E10600]" />
              Active Program
            </span>
            <span>{activeProgram ? `Day ${activeProgram.currentDay}` : "Ready"}</span>
          </div>
          <p className="text-sm font-black text-[var(--fg)] truncate">
            {activeProgram?.programTitle || "ALEXFITNESSHUB Core Split"}
          </p>
          <button
            type="button"
            onClick={() => {
              onClose();
              setView("challenges");
            }}
            className="w-full min-h-[40px] px-3 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Open Today&apos;s Workout</span>
          </button>
        </div>

        {/* Nutrition Macro Summary */}
        <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-4 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-[var(--fg-muted)]">
            <span className="inline-flex items-center gap-1.5 text-[var(--fg)]">
              <Apple className="w-3.5 h-3.5 text-emerald-500" />
              Today&apos;s Nutrition
            </span>
            <span>{loading ? "Syncing..." : `${foodEntries.length} logged`}</span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="p-2.5 rounded-xl bg-[var(--surface)] border border-[var(--line)]">
              <p className="text-[10px] font-bold uppercase text-[var(--fg-muted)]">Kcal Left</p>
              <p className="text-base font-black tabular-nums text-[var(--fg)] mt-0.5">{calLeft}</p>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--surface)] border border-[var(--line)]">
              <p className="text-[10px] font-bold uppercase text-[var(--fg-muted)]">Protein</p>
              <p className="text-base font-black tabular-nums text-[var(--fg)] mt-0.5">
                {consumedProt}g <span className="text-[10px] font-normal text-[var(--fg-muted)]">/ {proteinTarget}g</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              setView("nutrition");
            }}
            className="w-full min-h-[40px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] hover:border-[#E10600] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>Open Nutrition Diary</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#E10600]" />
          </button>
        </div>

        {/* AI Coach Quick Trigger */}
        <button
          type="button"
          onClick={() => {
            onClose();
            setView("coach");
          }}
          className="w-full min-h-[46px] px-4 rounded-2xl bg-gradient-to-r from-slate-900 to-red-950 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm border border-slate-800"
        >
          <Zap className="w-4 h-4 text-[#E10600]" />
          <span>Ask 24/7 AI Coach</span>
        </button>
      </div>
    </div>
  );
}
