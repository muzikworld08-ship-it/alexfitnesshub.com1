import React, { useState, useEffect } from "react";
import {
  Moon,
  Sparkles,
  CheckCircle2,
  Droplets,
  BedDouble,
  Utensils,
  Heart,
  Calendar
} from "lucide-react";
import { recordDailyWorkoutCompletion } from "../utils/programWaitManager";

interface RestDayCardProps {
  programId: string;
  programName: string;
  dayNumber: number;
  totalDays?: number;
  isCompleted?: boolean;
  onComplete?: () => void;
  accentColor?: string;
  notes?: string;
  weekdayLabel?: string;
  dateKey?: string;
  restNotes?: string;
  nextTrainingWeekdayLabel?: string | null;
  nextTrainingDateKey?: string | null;
}

export default function RestDayCard({
  programId,
  programName,
  dayNumber,
  totalDays = 90,
  isCompleted = false,
  onComplete,
  notes,
  weekdayLabel,
  dateKey,
  restNotes,
  nextTrainingWeekdayLabel,
  nextTrainingDateKey
}: RestDayCardProps) {
  const [completed, setCompleted] = useState(isCompleted);

  useEffect(() => {
    setCompleted(isCompleted);
  }, [isCompleted, dayNumber, programId]);

  const handleMarkComplete = () => {
    setCompleted(true);
    recordDailyWorkoutCompletion(programId, dayNumber);
    if (onComplete) {
      onComplete();
    }
  };

  const resolvedNotes = restNotes || notes;

  return (
    <div
      id={`rest-day-card-day-${dayNumber}`}
      className="w-full max-w-4xl mx-auto rounded-3xl overflow-hidden border border-neutral-800 bg-[#121216] text-white shadow-2xl transition-all duration-300"
    >
      {/* Visual Header featuring Rest Day Sticker */}
      <div className="relative w-full bg-gradient-to-b from-[#18181D] via-[#121216] to-black p-6 sm:p-10 flex flex-col items-center justify-center overflow-hidden border-b border-neutral-800">
        <div className="w-full flex flex-wrap items-center justify-between gap-2 z-10 mb-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-[#D4AF37]/15 text-[#F4D06F] text-xs font-mono font-black uppercase tracking-wider flex items-center gap-1.5 border border-[#D4AF37]/35">
              <Moon className="w-3.5 h-3.5" />
              REST &amp; CELLULAR RECOVERY
            </span>
            <span className="px-3 py-1 rounded-full bg-black/80 text-neutral-200 text-xs font-mono font-bold border border-neutral-700">
              {weekdayLabel ? `${weekdayLabel} • ` : ""}Day {dayNumber} of {totalDays}
            </span>
            {dateKey && (
              <span className="px-2.5 py-1 rounded-full bg-neutral-900 text-neutral-400 text-[11px] font-mono border border-neutral-800">
                {dateKey}
              </span>
            )}
          </div>

          {completed && (
            <span className="px-3.5 py-1 rounded-full bg-emerald-600 text-white text-xs font-mono font-bold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> COMPLETED
            </span>
          )}
        </div>

        {/* User Rest Day Artwork */}
        <div className="relative z-10 max-w-xs sm:max-w-sm flex items-center justify-center py-2">
          <img
            src="/assets/aistudio/image_68aeee33.png"
            alt="Today is my rest day"
            className="w-full h-auto max-h-[320px] object-contain drop-shadow-2xl transition-transform duration-500 hover:scale-105"
            loading="eager"
            decoding="async"
          />
        </div>

        <div className="w-full text-center z-10 mt-4 space-y-1.5">
          <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#D4AF37]">
            {programName}
          </p>
          <h2 className="text-2xl sm:text-3xl font-black text-white uppercase font-sans tracking-tight">
            Scheduled Rest &amp; Recovery
          </h2>
          <p className="text-xs sm:text-sm text-neutral-300 font-medium max-w-xl mx-auto leading-relaxed">
            {resolvedNotes ||
              "Zero weightlifting or high-strain drills today. Prioritize hydration, sleep, and muscular recovery."}
          </p>
          {nextTrainingWeekdayLabel && (
            <p className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#18181D] border border-neutral-700 text-xs font-mono text-neutral-200 mt-2">
              <Calendar className="w-3.5 h-3.5 text-[#E53935]" />
              <span>
                Next training session: <strong className="text-[#D4AF37]">{nextTrainingWeekdayLabel}</strong>
                {nextTrainingDateKey ? ` (${nextTrainingDateKey})` : ""}
              </span>
            </p>
          )}
        </div>
      </div>

      {/* Content Body */}
      <div className="p-6 sm:p-8 space-y-6">
        {/* Notice Banner */}
        <div className="rounded-2xl p-5 bg-[#18181D] border border-[#D4AF37]/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[#F4D06F] font-black text-sm uppercase font-mono">
              <Sparkles className="w-4 h-4 text-[#D4AF37]" />
              <span>Growth Happens During Rest</span>
            </div>
            <p className="text-xs text-neutral-300 leading-relaxed font-medium">
              Muscles adapt and synthesize protein during deep sleep and recovery. Keep stress low and nutrients high.
            </p>
          </div>

          <button
            type="button"
            onClick={handleMarkComplete}
            disabled={completed}
            className={`px-6 py-3 rounded-xl font-bold font-sans text-xs uppercase tracking-wider transition-all duration-200 cursor-pointer shrink-0 flex items-center gap-2 ${
              completed
                ? "bg-emerald-600 text-white cursor-default"
                : "bg-[#E53935] hover:bg-[#C62828] text-white shadow-lg active:scale-98"
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            {completed ? "Rest Day Logged ✓" : "Log Rest Day as Completed"}
          </button>
        </div>

        {/* 4 Pillars of Rest & Recovery */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl border border-neutral-800 bg-[#18181D] space-y-2">
            <div className="w-9 h-9 rounded-xl bg-black border border-neutral-800 text-[#D4AF37] flex items-center justify-center font-bold">
              <Droplets className="w-5 h-5" />
            </div>
            <h4 className="text-xs font-black uppercase text-white tracking-wide">
              Electrolyte Hydration
            </h4>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              Drink 3 to 4 liters of water today. Add a pinch of sea salt or lemon to support fascial recovery.
            </p>
          </div>

          <div className="p-4 rounded-2xl border border-neutral-800 bg-[#18181D] space-y-2">
            <div className="w-9 h-9 rounded-xl bg-black border border-neutral-800 text-emerald-400 flex items-center justify-center font-bold">
              <Utensils className="w-5 h-5" />
            </div>
            <h4 className="text-xs font-black uppercase text-white tracking-wide">
              Anabolic Nutrition
            </h4>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              Prioritize clean whole-food protein (1.6g to 2.2g per kg) to supply amino acids for tissue repair.
            </p>
          </div>

          <div className="p-4 rounded-2xl border border-neutral-800 bg-[#18181D] space-y-2">
            <div className="w-9 h-9 rounded-xl bg-black border border-neutral-800 text-[#E53935] flex items-center justify-center font-bold">
              <BedDouble className="w-5 h-5" />
            </div>
            <h4 className="text-xs font-black uppercase text-white tracking-wide">
              8h Restorative Sleep
            </h4>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              Aim for 8 to 9 hours of deep sleep. Disconnect screens 60 minutes before bed.
            </p>
          </div>

          <div className="p-4 rounded-2xl border border-neutral-800 bg-[#18181D] space-y-2">
            <div className="w-9 h-9 rounded-xl bg-black border border-neutral-800 text-[#D4AF37] flex items-center justify-center font-bold">
              <Heart className="w-5 h-5" />
            </div>
            <h4 className="text-xs font-black uppercase text-white tracking-wide">
              Gentle Active Walk
            </h4>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              Take an easy 15–20 minute outdoor walk to improve blood flow without elevating cortisol.
            </p>
          </div>
        </div>

        {/* Coach Alex directive */}
        <div className="p-4 rounded-2xl bg-black border border-neutral-800 text-white flex items-center justify-between gap-4">
          <div className="space-y-0.5">
            <span className="text-[10px] font-mono text-[#D4AF37] uppercase font-black tracking-wider">
              Coach Alex Guidance
            </span>
            <p className="text-xs text-neutral-300 font-medium">
              "Respect the rest day as much as the heaviest lift. Champions are built through disciplined recovery."
            </p>
          </div>
          <span className="text-xs font-mono font-black text-[#E53935] shrink-0">
            DAY {dayNumber} OF {totalDays}
          </span>
        </div>
      </div>
    </div>
  );
}
