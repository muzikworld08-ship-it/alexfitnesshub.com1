import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Lock, Clock, Utensils, ArrowRight, Flame } from "lucide-react";
import { clearProgramWaitState, getServerNowMs, syncCooldownWithBackend } from "../utils/programWaitManager";
import { getUserTimeZone } from "../utils/timezone";
import { useApp } from "../context/AppContext";
import { triggerHaptic } from "../platform/nativeBridge";
import { formatCountdownHMS } from "../utils/challengeScheduleLock";
import { autoLogProgramActivity, dispatchNextWorkoutPrepared } from "../utils/autoActivityLogger";

interface ProgramCooldownWaitingScreenProps {
  programId: string;
  programName: string;
  completedDay: number;
  nextDay?: number;
  totalDays?: number;
  nextUnlockAt: number;
  serverNowOffsetMs?: number;
  onUnlocked?: () => void;
  onOpenNutrition?: () => void;
  onReviewTodayWorkout?: () => void;
}

export default function ProgramCooldownWaitingScreen({
  programId,
  programName,
  completedDay,
  nextDay,
  totalDays,
  nextUnlockAt,
  serverNowOffsetMs,
  onUnlocked,
  onOpenNutrition,
}: ProgramCooldownWaitingScreenProps) {
  const { user, setView, logWorkoutCompletion, prepareNextProgramWorkout } = useApp();
  const activeTimeZone = getUserTimeZone(user?.timeZone);

  const getAuthoritativeNow = () => {
    if (typeof serverNowOffsetMs === "number" && Number.isFinite(serverNowOffsetMs)) {
      return Date.now() + serverNowOffsetMs;
    }
    return getServerNowMs();
  };

  const [effectiveUnlockAt, setEffectiveUnlockAt] = useState<number>(nextUnlockAt);

  useEffect(() => {
    setEffectiveUnlockAt(nextUnlockAt);
  }, [nextUnlockAt]);

  const computeRemaining = (targetMs: number) => Math.max(0, targetMs - getAuthoritativeNow());

  const [remainingMs, setRemainingMs] = useState<number>(() => computeRemaining(nextUnlockAt));
  const [unlocked, setUnlocked] = useState<boolean>(() => computeRemaining(nextUnlockAt) <= 0);
  const onUnlockedRef = React.useRef(onUnlocked);
  onUnlockedRef.current = onUnlocked;

  useEffect(() => {
    let active = true;
    syncCooldownWithBackend(programId, user?.email, activeTimeZone)
      .then((synced) => {
        if (!active) return;
        if (synced.isWaiting && synced.nextUnlockAt > 0) {
          setEffectiveUnlockAt((prev) => Math.max(prev, synced.nextUnlockAt));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [programId, user?.email, activeTimeZone]);

  useEffect(() => {
    let unlockedFired = false;
    setUnlocked(false);

    const checkUnlock = () => {
      const diff = computeRemaining(effectiveUnlockAt);
      setRemainingMs(diff);
      if (diff <= 0) {
        if (!unlockedFired) {
          unlockedFired = true;
          setUnlocked(true);
          const resolvedTargetNextDay =
            nextDay && nextDay > 0
              ? nextDay
              : totalDays && totalDays > 0
                ? Math.min(totalDays, completedDay + 1)
                : completedDay + 1;

          // Guarantee completed day is logged (strictly deduplicated) and prepare the next workout
          autoLogProgramActivity({
            userId: user?.uid || "guest",
            programId,
            programName,
            activityType: "workout",
            dayNumber: completedDay,
            timeZone: activeTimeZone,
            notes: `Day ${completedDay} completed automatically when countdown finished — ${programName}`,
            onLogToAppContext: async (record) => {
              if (!user?.uid) return;
              await logWorkoutCompletion(
                `workout_${programId}_day_${completedDay}`,
                1,
                0,
                record.notes,
                {
                  id: record.docId,
                  skipEmail: true,
                  exerciseName: `${programName} · Day ${completedDay}`,
                  date: record.loggedAt,
                }
              );
            },
          });

          clearProgramWaitState(programId);
          prepareNextProgramWorkout(programId, completedDay, totalDays);
          dispatchNextWorkoutPrepared({
            programId,
            completedDay,
            nextDay: resolvedTargetNextDay,
            totalDays,
          });
          onUnlockedRef.current?.();
        }
        return true;
      }
      return false;
    };

    if (checkUnlock()) return;

    const interval = window.setInterval(() => {
      if (checkUnlock()) {
        window.clearInterval(interval);
      }
    }, 1000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        checkUnlock();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programId, effectiveUnlockAt, activeTimeZone, serverNowOffsetMs, completedDay, nextDay, totalDays, programName, user?.uid]);

  if (unlocked || remainingMs <= 0) {
    return null;
  }

  const resolvedNextDay = nextDay && nextDay > 0 ? nextDay : completedDay + 1;
  const unlockDateLabel = new Date(effectiveUnlockAt).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div
      id="program-cooldown-waiting-screen"
      data-testid="next-workout-countdown-screen"
      className="w-full max-w-lg mx-auto my-3 px-2 sm:px-4"
    >
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-6 text-[var(--fg)] space-y-5 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#E10600]">
            <Lock className="w-3.5 h-3.5" />
            <span>Unlocks Automatically</span>
          </div>
          <span className="text-[11px] font-bold tabular-nums text-[var(--fg-muted)]">
            Day {completedDay} Completed
          </span>
        </div>

        <div className="space-y-1 text-left">
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--fg-muted)] truncate">
            {programName}
          </p>
          <h2 className="text-2xl font-black tracking-tight text-[var(--fg)]">
            Next Up · Day {resolvedNextDay}
          </h2>
        </div>

        <div className="bg-[var(--surface-2)] border border-[var(--line)] rounded-2xl p-5 text-center space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            <Clock className="w-3.5 h-3.5 text-[#E10600]" />
            <span>Unlocks in</span>
          </div>
          <div className="text-4xl sm:text-5xl font-black font-mono tabular-nums tracking-tight text-[var(--fg)]">
            {formatCountdownHMS(remainingMs)}
          </div>
          <p className="text-[11px] text-[var(--fg-muted)] pt-0.5 tabular-nums">
            {unlockDateLabel} · {activeTimeZone}
          </p>
        </div>

        <div className="flex items-start gap-2.5 text-left rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-3.5">
          <Flame className="w-4 h-4 text-[#E10600] shrink-0 mt-0.5" />
          <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
            Hydrate, hit your protein target, and sleep deeply so you come back strong for Day {resolvedNextDay}.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void triggerHaptic("light");
            if (onOpenNutrition) {
              onOpenNutrition();
            } else {
              setView("nutrition");
            }
          }}
          className="w-full min-h-[50px] px-5 py-3 rounded-2xl bg-[#E10600] hover:bg-[#c50500] active:scale-[0.99] text-white text-xs sm:text-[13px] font-black uppercase tracking-wider shadow-sm flex items-center justify-center gap-2 cursor-pointer transition touch-manipulation"
        >
          <Utensils className="w-4 h-4 shrink-0" />
          <span>Go to Nutrition</span>
          <ArrowRight className="w-4 h-4 shrink-0" />
        </button>
      </motion.div>
    </div>
  );
}
