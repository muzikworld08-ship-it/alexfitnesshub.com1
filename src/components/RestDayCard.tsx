import React, { useEffect, useState } from "react";
import {
  Moon,
  Clock,
  Calendar,
  Footprints,
  StretchHorizontal,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import {
  REST_DAY_MESSAGE,
  REST_DAY_RECOVERY_SUGGESTIONS,
  formatCountdownHMS,
} from "../utils/challengeScheduleLock";
import { getServerNowMs } from "../utils/programWaitManager";
import Logo from "./Logo";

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
  nextTrainingDayNumber?: number | null;
  nextTrainingUnlockAtMs?: number | null;
  serverNowOffsetMs?: number;
}

const RECOVERY_ICONS = [Footprints, StretchHorizontal, Sparkles];

export default function RestDayCard({
  programName,
  dayNumber,
  totalDays,
  isCompleted = false,
  notes,
  weekdayLabel,
  dateKey,
  restNotes,
  nextTrainingWeekdayLabel,
  nextTrainingDateKey,
  nextTrainingDayNumber,
  nextTrainingUnlockAtMs,
  serverNowOffsetMs,
}: RestDayCardProps) {
  const getAuthNow = () =>
    typeof serverNowOffsetMs === "number" && Number.isFinite(serverNowOffsetMs)
      ? Date.now() + serverNowOffsetMs
      : getServerNowMs();

  const [remainingMs, setRemainingMs] = useState<number>(() =>
    nextTrainingUnlockAtMs ? Math.max(0, nextTrainingUnlockAtMs - getAuthNow()) : 0
  );

  useEffect(() => {
    if (!nextTrainingUnlockAtMs || nextTrainingUnlockAtMs <= 0) {
      setRemainingMs(0);
      return;
    }
    const tick = () => setRemainingMs(Math.max(0, nextTrainingUnlockAtMs - getAuthNow()));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextTrainingUnlockAtMs, serverNowOffsetMs]);

  const nextWorkoutDateDisplay = nextTrainingUnlockAtMs
    ? new Date(nextTrainingUnlockAtMs).toLocaleDateString(undefined, {
        weekday: "long",
        month: "short",
        day: "numeric",
      })
    : nextTrainingWeekdayLabel
    ? `${nextTrainingWeekdayLabel}${nextTrainingDateKey ? ` (${nextTrainingDateKey})` : ""}`
    : null;

  return (
    <div
      id={`rest-day-card-day-${dayNumber}`}
      data-testid="rest-day-screen"
      className="w-full max-w-2xl mx-auto rounded-3xl overflow-hidden border border-white/12 bg-[#09090B] text-white shadow-2xl"
    >
      <div className="p-6 sm:p-8 text-center space-y-5">
        <div className="flex flex-col items-center gap-2">
          <div className="h-1 w-14 rounded-full bg-[#E10600]" />
          <div className="flex items-center gap-2">
            <Logo size="sm" variant="gold" showFullEmblemOnly />
            <span className="text-[11px] font-black uppercase tracking-[0.22em] text-neutral-200">
              ALEXFITNESSHUB
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="px-3 py-1 rounded-full bg-white/10 border border-white/15 text-neutral-200 text-[10px] font-black uppercase tracking-widest inline-flex items-center gap-1.5">
            <Moon className="w-3.5 h-3.5 text-[#E10600]" />
            <span>
              {weekdayLabel ? `${weekdayLabel} · ` : ""}Day {dayNumber}{totalDays && totalDays > 0 ? ` of ${totalDays}` : ""}
            </span>
          </span>
          {dateKey && (
            <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-neutral-400 text-[10px] font-mono">
              {dateKey}
            </span>
          )}
          {isCompleted && (
            <span className="px-3 py-1 rounded-full bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-black uppercase tracking-wider inline-flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              Logged
            </span>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-black uppercase tracking-[0.22em] text-[#E10600]">
            {programName}
          </p>
          <h2 className="text-3xl sm:text-4xl font-black uppercase tracking-tight text-white">
            REST DAY
          </h2>
          <p className="text-sm text-neutral-300 max-w-lg mx-auto leading-relaxed">
            {REST_DAY_MESSAGE}
          </p>
          {(restNotes || notes) && (
            <p className="text-xs text-neutral-400 max-w-md mx-auto">
              {restNotes || notes}
            </p>
          )}
        </div>

        {/* Next Scheduled Training Day & Countdown (NO future exercises shown) */}
        {(nextWorkoutDateDisplay || remainingMs > 0) && (
          <div className="rounded-2xl bg-white/5 border border-white/12 p-5 space-y-2">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#E10600]">
              <Calendar className="w-3.5 h-3.5" />
              <span>
                Next Scheduled Workout{nextTrainingDayNumber ? ` · Day ${nextTrainingDayNumber}` : ""}
              </span>
            </div>
            {nextWorkoutDateDisplay && (
              <p className="text-sm font-bold text-white">{nextWorkoutDateDisplay}</p>
            )}
            {remainingMs > 0 && (
              <div className="pt-1 flex flex-col items-center gap-1">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                  <Clock className="w-3 h-3" />
                  Countdown
                </span>
                <span className="text-3xl font-black font-mono tabular-nums text-white">
                  {formatCountdownHMS(remainingMs)}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Optional Recovery Suggestions */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left">
          {REST_DAY_RECOVERY_SUGGESTIONS.map((item, idx) => {
            const Icon = RECOVERY_ICONS[idx] || Sparkles;
            return (
              <div
                key={item.title}
                className="rounded-2xl bg-white/5 border border-white/10 p-3.5 space-y-1.5"
              >
                <div className="w-8 h-8 rounded-lg bg-[#E10600]/15 border border-[#E10600]/35 text-[#E10600] flex items-center justify-center">
                  <Icon className="w-4 h-4" />
                </div>
                <h4 className="text-xs font-black uppercase tracking-wide text-white">
                  {item.title}
                </h4>
                <p className="text-[11px] text-neutral-400 leading-relaxed">
                  {item.detail}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
