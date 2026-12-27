import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import { Lock, Clock, Utensils, ArrowRight, Flame } from "lucide-react";
import { clearProgramWaitState, getServerNowMs, syncCooldownWithBackend } from "../utils/programWaitManager";
import { getUserTimeZone } from "../utils/timezone";
import { useApp } from "../context/AppContext";
import { triggerHaptic } from "../platform/nativeBridge";
import { formatCountdownHMS } from "../utils/challengeScheduleLock";
import Logo from "./Logo";

interface ProgramCooldownWaitingScreenProps {
  programId: string;
  programName: string;
  completedDay: number;
  nextDay?: number;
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
  nextUnlockAt,
  serverNowOffsetMs,
  onUnlocked,
  onOpenNutrition,
}: ProgramCooldownWaitingScreenProps) {
  const { user, setView } = useApp();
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
  }, [programId, effectiveUnlockAt, activeTimeZone, serverNowOffsetMs]);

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
      className="w-full max-w-lg mx-auto my-4 px-2 sm:px-4"
    >
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-[#09090B] border border-white/12 rounded-3xl p-6 text-center text-white space-y-5 shadow-2xl"
      >
        <div className="flex flex-col items-center gap-2">
          <div className="h-1 w-14 rounded-full bg-[#E10600]" />
          <div className="flex items-center gap-2">
            <Logo size="sm" variant="gold" showFullEmblemOnly />
            <span className="text-[11px] font-black uppercase tracking-[0.22em] text-neutral-200">
              ALEXFITNESSHUB
            </span>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E10600]/15 border border-[#E10600]/45 text-[#E10600] text-[10px] font-black uppercase tracking-widest">
          <Lock className="w-3 h-3" />
          <span>Locked · Unlocks Automatically</span>
        </div>

        <div className="space-y-1">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-[#E10600]">
            NEXT WORKOUT
          </p>
          <h2 className="text-2xl font-black tracking-tight text-white">
            Day {resolvedNextDay}
          </h2>
          <p className="text-xs text-neutral-400">
            {programName} · Day {completedDay} completed
          </p>
        </div>

        <div className="bg-white/5 border border-white/12 rounded-2xl p-5 space-y-2">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-neutral-300">
            <Clock className="w-3.5 h-3.5 text-[#E10600]" />
            <span>Unlocks in</span>
          </div>
          <div className="text-4xl sm:text-5xl font-black font-mono tabular-nums tracking-tight text-white">
            {formatCountdownHMS(remainingMs)}
          </div>
          <p className="text-[11px] text-neutral-400 pt-1">
            Scheduled unlock: {unlockDateLabel} ({activeTimeZone})
          </p>
        </div>

        <div className="flex items-start gap-2.5 text-left rounded-2xl bg-white/5 border border-white/10 p-3.5">
          <Flame className="w-4 h-4 text-[#E10600] shrink-0 mt-0.5" />
          <p className="text-xs text-neutral-300 leading-relaxed">
            Consistency builds unstoppable results. Hydrate, eat well, get deep sleep, and come back ready to crush Day {resolvedNextDay}.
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
          className="w-full min-h-[50px] px-5 py-3 rounded-2xl bg-[#E10600] hover:bg-[#c50500] active:scale-[0.99] text-white text-xs sm:text-[13px] font-black uppercase tracking-wider shadow-md flex items-center justify-center gap-2 cursor-pointer transition touch-manipulation"
        >
          <Utensils className="w-4 h-4 shrink-0" />
          <span>Go to Nutrition</span>
          <ArrowRight className="w-4 h-4 shrink-0" />
        </button>
      </motion.div>
    </div>
  );
}
