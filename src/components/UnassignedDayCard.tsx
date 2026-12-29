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
  const slotMeta = [
    "Unassigned Slot",
    weekdayLabel || null,
    `Day ${dayNumber}${totalDays && totalDays > 0 ? ` of ${totalDays}` : ""}`,
    dateKey || null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      id={`unassigned-day-card-day-${dayNumber}`}
      className="w-full max-w-4xl mx-auto rounded-3xl border border-[var(--line)] bg-[var(--surface)] text-[var(--fg)] p-5 sm:p-7 shadow-sm space-y-5"
    >
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
        <div className="inline-flex items-center gap-2 min-w-0">
          <CalendarClock className="w-4 h-4 text-[#E10600] shrink-0" />
          <span className="text-[11px] font-black uppercase tracking-wider text-[var(--fg-muted)] truncate tabular-nums">
            {slotMeta}
          </span>
        </div>
      </div>

      <div className="space-y-1.5 text-left">
        <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[#E10600]">
          {programName}
        </p>
        <h3 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-[var(--fg)] leading-tight">
          No Training Assigned For {weekdayLabel || `Day ${dayNumber}`}
        </h3>
        <p className="text-xs sm:text-sm text-[var(--fg-muted)] leading-relaxed">
          This day has no workout or cardio session scheduled yet. Customize your training week or ask your coach to fill this slot.
        </p>
      </div>

      {nextTrainingWeekdayLabel && (
        <div className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--fg)]">
          <Calendar className="w-4 h-4 text-[#E10600] shrink-0" />
          <span>
            Next scheduled session:{" "}
            <strong className="font-black">{nextTrainingWeekdayLabel}</strong>
            {nextTrainingDateKey ? ` (${nextTrainingDateKey})` : ""}
          </span>
        </div>
      )}

      {onCustomizeSchedule && (
        <button
          type="button"
          onClick={onCustomizeSchedule}
          className="w-full sm:w-auto min-h-[48px] px-5 rounded-2xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-sm"
        >
          <SlidersHorizontal className="w-4 h-4 shrink-0" />
          <span>Customize My Training Week</span>
        </button>
      )}
    </div>
  );
}
