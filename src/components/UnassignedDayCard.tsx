import React from "react";
import { Calendar, CalendarClock, SlidersHorizontal } from "lucide-react";

interface UnassignedDayCardProps {
  programName: string;
  dayNumber: number;
  totalDays?: number;
  weekdayLabel?: string;
  dateKey?: string;
  onCustomizeSchedule?: () => void;
  nextTrainingWeekdayLabel?: string | null;
  nextTrainingDateKey?: string | null;
}

export default function UnassignedDayCard({
  programName,
  dayNumber,
  totalDays,
  weekdayLabel,
  dateKey,
  onCustomizeSchedule,
  nextTrainingWeekdayLabel,
  nextTrainingDateKey
}: UnassignedDayCardProps) {
  return (
    <div
      id={`unassigned-day-card-day-${dayNumber}`}
      className="w-full max-w-4xl mx-auto rounded-3xl border border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#1C1C1C] text-[#171717] dark:text-white p-6 sm:p-10 shadow-lg dark:shadow-2xl text-center space-y-5"
    >
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="px-3 py-1 rounded-full bg-[#F7F7F7] dark:bg-[#141414] border border-[#D4AF37]/40 text-[#9A7B1C] dark:text-[#F4D06F] text-xs font-mono font-black uppercase tracking-wider flex items-center gap-1.5">
          <CalendarClock className="w-3.5 h-3.5 text-[#D4AF37]" />
          UNASSIGNED SLOT
        </span>
        <span className="px-3 py-1 rounded-full bg-[#F7F7F7] dark:bg-[#0A0A0A] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-neutral-300 text-xs font-mono font-bold">
          {weekdayLabel ? `${weekdayLabel} • ` : ""}Day {dayNumber}{totalDays && totalDays > 0 ? ` of ${totalDays}` : ""}
        </span>
        {dateKey && (
          <span className="px-2.5 py-1 rounded-full bg-[#F7F7F7] dark:bg-neutral-900 border border-[#E5E5E5] dark:border-neutral-800 text-[#666666] dark:text-neutral-400 text-[11px] font-mono">
            {dateKey}
          </span>
        )}
      </div>

      <div className="w-14 h-14 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] flex items-center justify-center mx-auto">
        <Calendar className="w-7 h-7 text-[#E10600]" />
      </div>

      <div className="space-y-2 max-w-lg mx-auto">
        <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#B58F1D] dark:text-[#D4AF37]">
          {programName}
        </p>
        <h3 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-[#171717] dark:text-white">
          No Training Assigned For {weekdayLabel || `Day ${dayNumber}`}
        </h3>
        <p className="text-xs sm:text-sm text-[#666666] dark:text-[#BDBDBD] leading-relaxed">
          This day currently has no workout or cardio session assigned. Customize your training week or ask your coach to assign exercises to this slot.
        </p>
      </div>

      {nextTrainingWeekdayLabel && (
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-xs font-mono text-[#171717] dark:text-neutral-300">
          <Calendar className="w-4 h-4 text-[#E10600]" />
          <span>
            Next scheduled session: <strong className="text-[#9A7B1C] dark:text-[#D4AF37]">{nextTrainingWeekdayLabel}</strong>
            {nextTrainingDateKey ? ` (${nextTrainingDateKey})` : ""}
          </span>
        </div>
      )}

      {onCustomizeSchedule && (
        <div className="pt-2">
          <button
            type="button"
            onClick={onCustomizeSchedule}
            className="inline-flex items-center gap-2 px-5 py-3 min-h-[44px] rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider cursor-pointer transition shadow-lg"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Customize My Training Week</span>
          </button>
        </div>
      )}
    </div>
  );
}
