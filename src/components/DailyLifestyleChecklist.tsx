import React, { useState, useEffect } from "react";
import { 
  Droplets, 
  Clock, 
  Footprints, 
  Moon, 
  Check, 
  Sparkles, 
  Plus, 
  Minus, 
  Flame, 
  AlertCircle, 
  ChevronRight,
  RotateCcw
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { getLocalDateKey, getLocalTimeParts } from "../utils/timezone";

export interface DailyLifestyleHabits {
  walkAfterMeals: boolean;
  noEatingAfter730PM: boolean;
  water3Liters: boolean;
  sleep8Hours: boolean;
  waterAmountMl?: number;
  walkMinutes?: number;
}

interface DailyLifestyleChecklistProps {
  dateStr?: string;
  data: DailyLifestyleHabits;
  onToggle: (key: keyof DailyLifestyleHabits, customValue?: any) => void;
  className?: string;
  isCompact?: boolean;
}

export const DailyLifestyleChecklist: React.FC<DailyLifestyleChecklistProps> = ({
  dateStr = getLocalDateKey(),
  data,
  onToggle,
  className = "",
  isCompact = false
}) => {
  const [currentHour, setCurrentHour] = useState<number>(() => getLocalTimeParts().hour);
  const [currentMinute, setCurrentMinute] = useState<number>(() => getLocalTimeParts().minute);

  // Track real-time clock in user's timezone for the 7:30 PM cutoff notice
  useEffect(() => {
    const timer = setInterval(() => {
      const parts = getLocalTimeParts();
      setCurrentHour(parts.hour);
      setCurrentMinute(parts.minute);
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  const isPast730PM = currentHour > 19 || (currentHour === 19 && currentMinute >= 30);
  const waterMl = data.waterAmountMl ?? (data.water3Liters ? 3000 : 0);
  const waterPercent = Math.min(100, Math.round((waterMl / 3000) * 100));
  const isWaterDone = data.water3Liters || waterMl >= 3000;

  // Calculate completion percentage
  const habitsCount = 3; // Core 3: Water, 7:30 PM, Walking (+ optional Sleep)
  const completedCount = [
    isWaterDone,
    data.noEatingAfter730PM,
    data.walkAfterMeals
  ].filter(Boolean).length;

  const allCompleted = completedCount === 3;
  const scorePercent = Math.round((completedCount / habitsCount) * 100);

  const handleAddWater = (amount: number) => {
    const newAmount = Math.max(0, Math.min(5000, waterMl + amount));
    onToggle("waterAmountMl", newAmount);
    if (newAmount >= 3000 && !data.water3Liters) {
      onToggle("water3Liters", true);
    } else if (newAmount < 3000 && data.water3Liters) {
      onToggle("water3Liters", false);
    }
  };

  const formattedDate = new Date(dateStr + "T00:00:00").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric"
  });

  return (
    <div className={`bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-lg overflow-hidden ${className}`}>
      
      {/* Header (Intentional Dark Showcase Header) */}
      <div className="p-5 sm:p-6 bg-gradient-to-r from-[#0B0B0F] via-[#121216] to-[#18181D] text-white border-b border-[var(--border)] dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-md bg-[#D4AF37]/15 text-[#F4D06F] font-mono text-[10px] font-bold uppercase tracking-wider border border-[#D4AF37]/30">
              Daily Protocol
            </span>
            <span className="text-[11px] font-mono text-[var(--text-muted)] dark:text-neutral-300 font-semibold">
              {formattedDate}
            </span>
          </div>
          <h3 className="text-lg sm:text-xl font-black uppercase tracking-tight text-[var(--text)] dark:text-white mt-1 flex items-center gap-2">
            <span>Daily Lifestyle Checklist</span>
            {allCompleted && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white font-mono lowercase">
                <Sparkles className="w-3 h-3" /> 100% complete
              </span>
            )}
          </h3>
          <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 mt-0.5">
            Key non-negotiable habits for digestion, metabolism, and rapid recovery.
          </p>
        </div>

        {/* Score Ring / Bar */}
        <div className="flex items-center gap-3 bg-[var(--surface)] dark:bg-[#18181D] p-2.5 rounded-2xl border border-[var(--border)] dark:border-neutral-800 shrink-0">
          <div className="text-right">
            <div className="text-[10px] font-mono text-[var(--text-muted)] dark:text-neutral-400 uppercase font-bold">Discipline Score</div>
            <div className="text-base sm:text-lg font-black font-mono text-[#8A6508] dark:text-[#F4D06F]">
              {completedCount} / {habitsCount} <span className="text-xs text-white">({scorePercent}%)</span>
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[var(--background)] dark:bg-[#0B0B0F] flex items-center justify-center border border-[#D4AF37]/40 relative">
            <div 
              className={`w-3 h-3 rounded-full ${allCompleted ? "bg-emerald-400 shadow-xs shadow-emerald-400 animate-pulse" : "bg-[#D4AF37]"}`} 
            />
          </div>
        </div>
      </div>

      {/* Progress Line */}
      <div className="w-full bg-[#EAEAEA] dark:bg-[#18181D] h-1.5 overflow-hidden">
        <motion.div 
          className="bg-gradient-to-r from-[#D4AF37] via-[#E53935] to-emerald-500 h-full"
          initial={{ width: 0 }}
          animate={{ width: `${scorePercent}%` }}
          transition={{ duration: 0.15 }}
        />
      </div>

      {/* Habits Grid */}
      <div className="p-4 sm:p-6 space-y-4">
        
        {/* Habit 1: 3 Liters Daily Clean Water */}
        <div className={`p-4 sm:p-5 rounded-2xl border transition-all duration-200 ${
          isWaterDone 
            ? "bg-cyan-50 dark:bg-cyan-950/30 border-cyan-500/40 text-[#171717] dark:text-white shadow-xs" 
            : "bg-[#F7F7F7] dark:bg-[#18181D] border-[#E5E5E5] dark:border-neutral-800 hover:border-[#D4D4D4] dark:hover:border-neutral-700 text-[#171717] dark:text-white"
        }`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (isWaterDone) {
                    onToggle("waterAmountMl", 0);
                    onToggle("water3Liters", false);
                  } else {
                    onToggle("waterAmountMl", 3000);
                    onToggle("water3Liters", true);
                  }
                }}
                className={`w-8 h-8 rounded-xl flex items-center justify-center transition shrink-0 cursor-pointer ${
                  isWaterDone 
                    ? "bg-cyan-600 text-white shadow-xs" 
                    : "border-2 border-[#D4D4D4] dark:border-neutral-600 bg-white dark:bg-[#121216] hover:border-cyan-500"
                }`}
                title="Toggle 3L water complete"
              >
                {isWaterDone && <Check className="w-4 h-4 stroke-[3]" />}
              </button>

              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-black uppercase tracking-tight flex items-center gap-1.5 text-[#171717] dark:text-white">
                    <Droplets className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                    3 Liters Daily Clean Water
                  </span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30">
                    {waterMl} ml / 3000 ml ({waterPercent}%)
                  </span>
                </div>
                <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1 leading-relaxed">
                  Hydrate throughout morning and afternoon. Lubricates joints, flushes cellular waste, and curbs false hunger.
                </p>
              </div>
            </div>

            {/* Quick Water Step Buttons */}
            <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={() => handleAddWater(-250)}
                disabled={waterMl <= 0}
                className="min-w-[36px] min-h-[36px] p-1.5 rounded-lg bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 disabled:opacity-40 text-[#171717] dark:text-neutral-300 transition cursor-pointer flex items-center justify-center"
                title="Subtract 250ml"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleAddWater(250)}
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-mono text-xs font-bold transition flex items-center gap-1 shadow-xs cursor-pointer"
                title="Add 1 glass (250ml)"
              >
                <Plus className="w-3 h-3" /> 250ml
              </button>
              <button
                type="button"
                onClick={() => handleAddWater(500)}
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#E53935] hover:bg-[#D32F2F] text-white font-mono text-xs font-bold transition flex items-center gap-1 shadow-xs cursor-pointer"
                title="Add 1 bottle (500ml)"
              >
                <Plus className="w-3 h-3" /> 500ml
              </button>
            </div>
          </div>

          {/* Liquid Gauge Bar */}
          <div className="mt-3 w-full bg-[#EAEAEA] dark:bg-[#121216] h-2 rounded-full overflow-hidden border border-[#D4D4D4] dark:border-neutral-800">
            <motion.div 
              className="bg-cyan-500 h-full rounded-full"
              initial={{ width: 0 }}
              animate={{ width: `${waterPercent}%` }}
              transition={{ duration: 0.15 }}
            />
          </div>
        </div>

        {/* Habit 2: No Eating After 7:30 PM */}
        <div className={`p-4 sm:p-5 rounded-2xl border transition-all duration-200 ${
          data.noEatingAfter730PM 
            ? "bg-amber-50 dark:bg-[#D4AF37]/10 border-[#D4AF37]/50 dark:border-[#D4AF37]/40 text-[#171717] dark:text-white shadow-xs" 
            : "bg-[#F7F7F7] dark:bg-[#18181D] border-[#E5E5E5] dark:border-neutral-800 hover:border-[#D4D4D4] dark:hover:border-neutral-700 text-[#171717] dark:text-white"
        }`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={() => onToggle("noEatingAfter730PM")}
                className={`w-8 h-8 rounded-xl flex items-center justify-center transition shrink-0 cursor-pointer ${
                  data.noEatingAfter730PM 
                    ? "bg-[#D4AF37] text-black shadow-xs" 
                    : "border-2 border-[#D4D4D4] dark:border-neutral-600 bg-white dark:bg-[#121216] hover:border-[#D4AF37]"
                }`}
                title="Toggle 7:30 PM cutoff"
              >
                {data.noEatingAfter730PM && <Check className="w-4 h-4 stroke-[3]" />}
              </button>

              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-black uppercase tracking-tight flex items-center gap-1.5 text-[#171717] dark:text-white">
                    <Clock className="w-4 h-4 text-[#8A6D12] dark:text-[#F4D06F]" />
                    No Eating After 7:30 PM Cut-off
                  </span>
                  {isPast730PM ? (
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 flex items-center gap-1">
                      <Flame className="w-3 h-3 text-[#E53935]" /> Past 7:30 PM Window
                    </span>
                  ) : (
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-[#D4AF37]/15 text-[#8A6D12] dark:text-[#F4D06F] border border-[#D4AF37]/30">
                      Dinner by 7:00 PM
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1 leading-relaxed">
                  Finish all caloric intake by 7:30 PM. Allows 3-4 hours of gastric emptying before sleep, prevents acid reflux, and optimizes overnight fat oxidation.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onToggle("noEatingAfter730PM")}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold uppercase transition flex items-center gap-1.5 shrink-0 self-end sm:self-center cursor-pointer ${
                data.noEatingAfter730PM
                  ? "bg-[#D4AF37] text-black shadow-xs hover:bg-[#F4D06F]"
                  : "bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 hover:border-[#D4AF37]/60"
              }`}
            >
              {data.noEatingAfter730PM ? (
                <>
                  <Check className="w-3.5 h-3.5" /> 7:30 PM Locked
                </>
              ) : (
                <>
                  <span>Mark Fasting Started</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Habit 3: Daily Walking Goals (Post-Meal Walk) */}
        <div className={`p-4 sm:p-5 rounded-2xl border transition-all duration-200 ${
          data.walkAfterMeals 
            ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-500/40 text-[#171717] dark:text-white shadow-xs" 
            : "bg-[#F7F7F7] dark:bg-[#18181D] border-[#E5E5E5] dark:border-neutral-800 hover:border-[#D4D4D4] dark:hover:border-neutral-700 text-[#171717] dark:text-white"
        }`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={() => onToggle("walkAfterMeals")}
                className={`w-8 h-8 rounded-xl flex items-center justify-center transition shrink-0 cursor-pointer ${
                  data.walkAfterMeals 
                    ? "bg-emerald-600 text-white shadow-xs" 
                    : "border-2 border-[#D4D4D4] dark:border-neutral-600 bg-white dark:bg-[#121216] hover:border-emerald-500"
                }`}
                title="Toggle daily walking goal"
              >
                {data.walkAfterMeals && <Check className="w-4 h-4 stroke-[3]" />}
              </button>

              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-black uppercase tracking-tight flex items-center gap-1.5 text-[#171717] dark:text-white">
                    <Footprints className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Daily Walking Goal (15-Min Post-Meal / 8,000 Steps)
                  </span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                    Glucose Thermal Walk
                  </span>
                </div>
                <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1 leading-relaxed">
                  Take a brisk 10 to 15 minute walk directly after principal meals. Blunts insulin spikes and drives glucose directly into muscle cells without insulin spikes.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onToggle("walkAfterMeals")}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold uppercase transition flex items-center gap-1.5 shrink-0 self-end sm:self-center cursor-pointer ${
                data.walkAfterMeals
                  ? "bg-emerald-600 text-white shadow-xs hover:bg-emerald-500"
                  : "bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 hover:border-emerald-500/60"
              }`}
            >
              {data.walkAfterMeals ? (
                <>
                  <Check className="w-3.5 h-3.5" /> Walk Completed
                </>
              ) : (
                <>
                  <span>Mark Walk Done</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Habit 4: 7-8 Hours Restorative Sleep */}
        <div className={`p-4 sm:p-5 rounded-2xl border transition-all duration-200 ${
          data.sleep8Hours 
            ? "bg-indigo-50 dark:bg-indigo-950/30 border-indigo-500/40 text-[#171717] dark:text-white shadow-xs" 
            : "bg-[#F7F7F7] dark:bg-[#18181D] border-[#E5E5E5] dark:border-neutral-800 hover:border-[#D4D4D4] dark:hover:border-neutral-700 text-[#171717] dark:text-white"
        }`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <button
                type="button"
                onClick={() => onToggle("sleep8Hours")}
                className={`w-8 h-8 rounded-xl flex items-center justify-center transition shrink-0 cursor-pointer ${
                  data.sleep8Hours 
                    ? "bg-indigo-600 text-white shadow-xs" 
                    : "border-2 border-[#D4D4D4] dark:border-neutral-600 bg-white dark:bg-[#121216] hover:border-indigo-500"
                }`}
                title="Toggle restorative sleep goal"
              >
                {data.sleep8Hours && <Check className="w-4 h-4 stroke-[3]" />}
              </button>

              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-black uppercase tracking-tight flex items-center gap-1.5 text-[#171717] dark:text-white">
                    <Moon className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    7 to 8 Hours Restorative Sleep
                  </span>
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">
                    CNS & Muscle Repair
                  </span>
                </div>
                <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1 leading-relaxed">
                  Keep sleeping area cool and dark. Crucial for human growth hormone (HGH) release and physical muscle reconstruction.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onToggle("sleep8Hours")}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold uppercase transition flex items-center gap-1.5 shrink-0 self-end sm:self-center cursor-pointer ${
                data.sleep8Hours
                  ? "bg-indigo-600 text-white shadow-xs hover:bg-indigo-500"
                  : "bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 hover:border-indigo-500/60"
              }`}
            >
              {data.sleep8Hours ? (
                <>
                  <Check className="w-3.5 h-3.5" /> 8 Hrs Logged
                </>
              ) : (
                <>
                  <span>Mark Sleep Logged</span>
                </>
              )}
            </button>
          </div>
        </div>

      </div>

      {/* Motivational completion footer */}
      {allCompleted && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 border-t border-emerald-500/30 text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold">
            <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Outstanding discipline! All daily lifestyle protocols locked in for today.</span>
          </div>
          <span className="text-[10px] font-mono font-bold uppercase bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-md shrink-0">
            Day Streak Active
          </span>
        </div>
      )}

    </div>
  );
};
