import React, { useEffect, useRef, useState } from "react";
import {
  Moon,
  Clock,
  Calendar,
  Footprints,
  StretchHorizontal,
  Sparkles,
  CheckCircle2,
  Utensils,
} from "lucide-react";
import {
  REST_DAY_MESSAGE,
  REST_DAY_RECOVERY_SUGGESTIONS,
  formatCountdownHMS,
} from "../utils/challengeScheduleLock";
import { getServerNowMs } from "../utils/programWaitManager";
import { useApp } from "../context/AppContext";
import {
  autoLogProgramActivity,
  buildAutoActivityKey,
  hasAutoActivityLogged,
  isScheduledDateArrived,
} from "../utils/autoActivityLogger";
import { getLocalDateKey, resolveUserTimeZone } from "../utils/timezone";

interface RestDayCardProps {
  programId: string;
  programName: string;
  dayNumber: number;
  totalDays?: number;
  isCompleted?: boolean;
  onComplete?: () => void;
  onOpenNutrition?: () => void;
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
  disableAutoLog?: boolean;
}

const RECOVERY_ICONS = [Footprints, StretchHorizontal, Sparkles];

export default function RestDayCard({
  programId,
  programName,
  dayNumber,
  totalDays,
  isCompleted = false,
  onComplete,
  onOpenNutrition,
  notes,
  weekdayLabel,
  dateKey,
  restNotes,
  nextTrainingWeekdayLabel,
  nextTrainingDateKey,
  nextTrainingDayNumber,
  nextTrainingUnlockAtMs,
  serverNowOffsetMs,
  disableAutoLog = false,
}: RestDayCardProps) {
  const { user, logWorkoutCompletion } = useApp();
  const activeTimeZone = resolveUserTimeZone(user?.timeZone);
  const resolvedDateKey =
    dateKey && /^\d{4}-\d{2}-\d{2}$/.test(dateKey.slice(0, 10))
      ? dateKey.slice(0, 10)
      : getLocalDateKey(new Date(), activeTimeZone);

  const getAuthNow = () =>
    typeof serverNowOffsetMs === "number" && Number.isFinite(serverNowOffsetMs)
      ? Date.now() + serverNowOffsetMs
      : getServerNowMs();

  const [remainingMs, setRemainingMs] = useState<number>(() =>
    nextTrainingUnlockAtMs ? Math.max(0, nextTrainingUnlockAtMs - getAuthNow()) : 0
  );

  const dedupeKey = buildAutoActivityKey({
    userId: user?.uid || "guest",
    programId,
    activityType: "rest",
    dayNumber,
    dateKey: resolvedDateKey,
  });

  const [autoLogged, setAutoLogged] = useState<boolean>(() =>
    Boolean(isCompleted || hasAutoActivityLogged(dedupeKey))
  );
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const notifiedParentRef = useRef<string | null>(null);

  useEffect(() => {
    setAutoLogged(Boolean(isCompleted || hasAutoActivityLogged(dedupeKey)));
  }, [isCompleted, dedupeKey]);

  // Automatically log rest day as soon as the scheduled day arrives (never in admin preview)
  useEffect(() => {
    if (disableAutoLog) return;
    if (!isScheduledDateArrived(dateKey, activeTimeZone)) return;

    const result = autoLogProgramActivity({
      userId: user?.uid || "guest",
      programId,
      programName,
      activityType: "rest",
      dayNumber,
      dateKey: resolvedDateKey,
      timeZone: activeTimeZone,
      durationMinutes: 0,
      caloriesBurned: 0,
      notes: `Rest & Recovery Day automatically logged (Day ${dayNumber}) — ${programName}`,
      onLogToAppContext: async (record) => {
        if (!user?.uid) return;
        await logWorkoutCompletion(
          `rest_${programId}_day_${dayNumber}`,
          0,
          0,
          record.notes,
          {
            id: record.docId,
            skipEmail: true,
            exerciseName: `${programName} · Day ${dayNumber} Rest Day`,
            date: record.loggedAt,
          }
        );
      },
    });

    setAutoLogged(true);

    if (
      result.logged &&
      !isCompleted &&
      onCompleteRef.current &&
      notifiedParentRef.current !== result.key
    ) {
      notifiedParentRef.current = result.key;
      onCompleteRef.current();
    }
  }, [
    disableAutoLog,
    dateKey,
    resolvedDateKey,
    activeTimeZone,
    user?.uid,
    programId,
    programName,
    dayNumber,
    isCompleted,
    logWorkoutCompletion,
  ]);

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
    ? `${nextTrainingWeekdayLabel}${nextTrainingDateKey ? ` · ${nextTrainingDateKey}` : ""}`
    : null;

  const dayMetadata = [
    weekdayLabel || null,
    `Day ${dayNumber}${totalDays && totalDays > 0 ? ` of ${totalDays}` : ""}`,
    dateKey || null,
  ]
    .filter(Boolean)
    .join(" · ");

  const effectiveLogged = Boolean(isCompleted || autoLogged);

  return (
    <div
      id={`rest-day-card-day-${dayNumber}`}
      data-testid="rest-day-screen"
      className="w-full max-w-2xl mx-auto rounded-3xl overflow-hidden border border-[var(--line)] bg-[var(--surface)] text-[var(--fg)] shadow-sm"
    >
      <div className="p-5 sm:p-7 space-y-5">
        {/* Clean Eyebrow & Metadata */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
          <div className="inline-flex items-center gap-2 min-w-0">
            <Moon className="w-4 h-4 text-[#E10600] shrink-0" />
            <span className="text-[11px] font-black uppercase tracking-wider text-[var(--fg-muted)] truncate tabular-nums">
              {dayMetadata}
            </span>
          </div>
          {effectiveLogged && (
            <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Rest Day Logged Automatically
            </span>
          )}
        </div>

        {/* Hero Title & Message */}
        <div className="space-y-1.5 text-left">
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[#E10600]">
            {programName}
          </p>
          <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-[var(--fg)] leading-tight">
            Rest &amp; Recovery Day
          </h2>
          <p className="text-xs sm:text-sm text-[var(--fg-muted)] leading-relaxed">
            {restNotes || notes || REST_DAY_MESSAGE}
          </p>
        </div>

        {/* Next Scheduled Training Day & Countdown (NO future exercises shown) */}
        {(nextWorkoutDateDisplay || remainingMs > 0) && (
          <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#E10600]">
                <Calendar className="w-3.5 h-3.5" />
                <span>
                  Next Workout{nextTrainingDayNumber ? ` · Day ${nextTrainingDayNumber}` : ""}
                </span>
              </div>
              {nextWorkoutDateDisplay && (
                <p className="text-sm font-bold text-[var(--fg)] truncate">{nextWorkoutDateDisplay}</p>
              )}
            </div>
            {remainingMs > 0 && (
              <div className="sm:text-right shrink-0">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                  <Clock className="w-3 h-3" />
                  Unlocks in
                </span>
                <p className="text-2xl font-black font-mono tabular-nums text-[var(--fg)] leading-tight">
                  {formatCountdownHMS(remainingMs)}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Recovery Guidance */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-left">
          {REST_DAY_RECOVERY_SUGGESTIONS.map((item, idx) => {
            const Icon = RECOVERY_ICONS[idx] || Sparkles;
            return (
              <div
                key={item.title}
                className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-3.5 space-y-1.5"
              >
                <div className="flex items-center gap-2">
                  <Icon className="w-4 h-4 text-[#E10600] shrink-0" />
                  <h4 className="text-xs font-black uppercase tracking-wide text-[var(--fg)]">
                    {item.title}
                  </h4>
                </div>
                <p className="text-[11px] text-[var(--fg-muted)] leading-relaxed">
                  {item.detail}
                </p>
              </div>
            );
          })}
        </div>

        {/* Recovery Action */}
        {onOpenNutrition && (
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={onOpenNutrition}
              className="flex-1 min-h-[48px] px-5 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] hover:border-[#E10600] text-[var(--fg)] text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Utensils className="w-4 h-4 text-[#E10600] shrink-0" />
              <span>Recovery Meals</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
