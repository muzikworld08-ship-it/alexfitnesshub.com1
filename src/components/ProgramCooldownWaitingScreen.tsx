import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Clock, CheckCircle2, RotateCcw, ShieldCheck } from "lucide-react";
import { clearProgramWaitState } from "../utils/programWaitManager";
import { getUserTimeZone, msUntilNextMidnight } from "../utils/timezone";
import { useApp } from "../context/AppContext";

interface ProgramCooldownWaitingScreenProps {
  programId: string;
  programName: string;
  completedDay: number;
  nextDay?: number;
  nextUnlockAt: number;
  onReviewTodayWorkout?: () => void;
  onUnlocked?: () => void;
}

function formatClockHMS(ms: number): string {
  if (ms <= 0) return "00:00:00";
  const totalSeconds = Math.ceil(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export default function ProgramCooldownWaitingScreen({
  programId,
  programName,
  completedDay,
  nextUnlockAt,
  onReviewTodayWorkout,
  onUnlocked
}: ProgramCooldownWaitingScreenProps) {
  const { user } = useApp();
  const activeTimeZone = getUserTimeZone(user?.timeZone);

  const computeRemaining = () => {
    const targetDiff = Math.max(0, nextUnlockAt - Date.now());
    const midnightDiff = msUntilNextMidnight(Date.now(), activeTimeZone);
    return Math.min(targetDiff, midnightDiff > 0 ? midnightDiff : targetDiff);
  };

  const [remainingMs, setRemainingMs] = useState<number>(computeRemaining);
  const [unlocked, setUnlocked] = useState<boolean>(() => computeRemaining() <= 0);
  const onUnlockedRef = React.useRef(onUnlocked);
  onUnlockedRef.current = onUnlocked;

  useEffect(() => {
    let unlockedFired = false;
    setUnlocked(false);

    const checkUnlock = () => {
      const targetDiff = Math.max(0, nextUnlockAt - Date.now());
      const midnightDiff = msUntilNextMidnight(Date.now(), activeTimeZone);
      const diff = Math.min(targetDiff, midnightDiff > 0 ? midnightDiff : targetDiff);
      setRemainingMs(diff);
      if (diff <= 0) {
        if (!unlockedFired) {
          unlockedFired = true;
          setUnlocked(true);
          clearProgramWaitState(programId);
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

    const initialRemaining = computeRemaining();
    const midnightTimer = window.setTimeout(() => {
      checkUnlock();
    }, Math.max(0, initialRemaining) + 50);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        checkUnlock();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(midnightTimer);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [programId, nextUnlockAt, activeTimeZone]);

  if (unlocked || remainingMs <= 0) {
    return null;
  }

  return (
    <div
      id="program-cooldown-waiting-screen"
      className="w-full max-w-lg mx-auto my-4 px-4"
    >
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-6 text-center text-[var(--fg)] space-y-5 shadow-xs"
      >
        <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--success)]/15 border border-[var(--success)]/35 text-[var(--success)] flex items-center justify-center">
          <CheckCircle2 className="w-6 h-6" />
        </div>

        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-tight text-[var(--fg)]">
            Workout Complete
          </h2>
          <p className="text-xs text-[var(--fg-muted)]">
            {programName} · Day {completedDay} saved
          </p>
        </div>

        <div className="bg-[var(--surface-2)] border border-[var(--line)] rounded-2xl p-5 space-y-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--warning)]">
            <Clock className="w-3.5 h-3.5" />
            <span>Next workout unlocks in</span>
          </div>
          <div className="text-4xl font-black font-mono tabular-nums tracking-tight text-[var(--fg)]">
            {formatClockHMS(remainingMs)}
          </div>
          <p className="text-[11px] text-[var(--fg-muted)] flex items-center justify-center gap-1.5 pt-1">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--success)]" />
            <span>Unlocks at 00:00 local time ({activeTimeZone})</span>
          </p>
        </div>

        {onReviewTodayWorkout && (
          <button
            type="button"
            onClick={onReviewTodayWorkout}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--line)]/60 border border-[var(--line)] text-xs font-bold text-[var(--fg)] flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Review Completed Day {completedDay}</span>
          </button>
        )}
      </motion.div>
    </div>
  );
}
