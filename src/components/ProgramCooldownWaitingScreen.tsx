import React, { useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  Clock,
  Sparkles,
  Ban,
  Moon,
  ArrowRight,
  CheckCircle2,
  RotateCcw,
  ShieldCheck,
  Zap
} from "lucide-react";
import { formatRemainingTime, clearProgramWaitState } from "../utils/programWaitManager";
import { resolveUserTimeZone } from "../utils/timezone";
import { useApp } from "../context/AppContext";
import ResendEmailWidget from "./ResendEmailWidget";

interface ProgramCooldownWaitingScreenProps {
  programId: string;
  programName: string;
  completedDay: number;
  nextDay: number;
  nextUnlockAt: number;
  onReviewTodayWorkout?: () => void;
  onPreviewNextWorkout?: () => void;
  onUnlocked?: () => void;
}

export default function ProgramCooldownWaitingScreen({
  programId,
  programName,
  completedDay,
  nextDay,
  nextUnlockAt,
  onReviewTodayWorkout,
  onPreviewNextWorkout,
  onUnlocked
}: ProgramCooldownWaitingScreenProps) {
  const { user } = useApp();
  const activeTimeZone = resolveUserTimeZone(user?.timeZone);
  const [remainingMs, setRemainingMs] = useState<number>(() => Math.max(0, nextUnlockAt - Date.now()));
  const [unlocked, setUnlocked] = useState<boolean>(() => Date.now() >= nextUnlockAt);

  useEffect(() => {
    const checkUnlock = () => {
      const diff = Math.max(0, nextUnlockAt - Date.now());
      setRemainingMs(diff);
      if (diff <= 0) {
        setUnlocked(true);
        clearProgramWaitState(programId);
        if (onUnlocked) onUnlocked();
        return true;
      }
      return false;
    };

    if (checkUnlock()) return;

    const interval = setInterval(() => {
      if (checkUnlock()) {
        clearInterval(interval);
      }
    }, 1000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        checkUnlock();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [programId, nextUnlockAt, onUnlocked]);

  if (unlocked || remainingMs <= 0) {
    return null;
  }

  const handleBypassForTesting = () => {
    setUnlocked(true);
    clearProgramWaitState(programId);
    fetch("/api/workout/reset-cooldown", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ programId })
    }).catch(() => {});
    if (onUnlocked) onUnlocked();
  };

  return (
    <div
      id="program-cooldown-waiting-screen"
      className="w-full max-w-4xl mx-auto my-3 sm:my-6 px-3 sm:px-6"
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-2xl sm:rounded-3xl p-4 sm:p-8 text-[#171717] dark:text-white shadow-lg dark:shadow-2xl overflow-hidden"
      >
        {/* Ambient Top Glow */}
        <div className="absolute top-0 inset-x-0 h-36 bg-gradient-to-b from-[#E10600]/10 via-amber-500/5 to-transparent pointer-events-none" />

        {/* Status Header */}
        <div className="relative text-center space-y-2 mb-5 sm:mb-7">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-[10px] sm:text-xs font-mono font-bold tracking-wider uppercase">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Day {completedDay} Completed &bull; Unlocks at Midnight</span>
          </div>

          <h2 className="text-xl sm:text-3xl font-black font-sans uppercase tracking-tight text-[#171717] dark:text-white">
            Congratulations On Crushing Today&apos;s Workout!
          </h2>

          <p className="text-xs sm:text-sm text-[#666666] dark:text-[#BDBDBD] max-w-2xl mx-auto leading-relaxed">
            You pushed through today&apos;s challenge in <strong className="text-[#171717] dark:text-white">{programName}</strong>.
            Your next session unlocks automatically at <strong>12:00 AM midnight ({activeTimeZone})</strong>.
          </p>
        </div>

        {/* Countdown Card */}
        <div className="bg-[#F7F7F7] dark:bg-[#141414] border border-amber-500/40 rounded-2xl p-4 sm:p-6 text-center mb-5 sm:mb-6 shadow-inner relative overflow-hidden">
          <div className="absolute -top-10 -right-10 w-32 h-32 bg-amber-500/10 rounded-full blur-2xl pointer-events-none" />

          <div className="inline-flex items-center gap-2 text-amber-600 dark:text-amber-400 text-[11px] font-mono font-bold uppercase tracking-wider mb-1">
            <Clock className="w-3.5 h-3.5" />
            <span>Time Until Local Midnight Unlock</span>
          </div>

          <div className="text-3xl sm:text-5xl font-black font-mono tracking-tight text-[#171717] dark:text-white my-2 drop-shadow-xs">
            {formatRemainingTime(remainingMs)}
          </div>

          <p className="text-xs text-[#666666] dark:text-amber-200/90 max-w-lg mx-auto font-medium">
            At <strong>12:00 AM midnight</strong> in <strong>{activeTimeZone}</strong>,{" "}
            <strong>Day {nextDay}</strong> unlocks automatically so your body recovers before tomorrow&apos;s training.
          </p>

          <div className="mt-4 pt-4 border-t border-[#E5E5E5] dark:border-[#303030] flex flex-wrap items-center justify-center gap-4 sm:gap-6 text-xs text-[#666666] dark:text-neutral-400 font-mono">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Progress Saved to Cloud
            </span>
            <span className="flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-[#D4AF37]" />
              Day {nextDay} Unlocks at 00:00
            </span>
          </div>
        </div>

        {/* MANDATORY COACHING DIRECTIVES: CUT OUT SUGAR & NO LATE NIGHT EATING */}
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-4 text-xs font-mono font-bold uppercase tracking-wider text-[#E10600]">
            <Sparkles className="w-4 h-4" />
            <span>Coach Alex&apos;s Mandatory Post-Workout Directives</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Directive 1: Cut Out Sugar */}
            <div className="bg-[#F7F7F7] dark:bg-[#141414] border border-red-500/25 dark:border-red-900/40 rounded-2xl p-5 hover:border-[#E10600]/50 transition">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-xl bg-[#E10600]/15 text-[#E10600] flex items-center justify-center shrink-0">
                  <Ban className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-mono text-[#E10600] font-bold uppercase tracking-wider">Protocol #1</span>
                  <h4 className="text-base font-black uppercase text-[#171717] dark:text-white">Strictly Cut Out Sugar</h4>
                </div>
              </div>
              <p className="text-xs text-[#666666] dark:text-[#BDBDBD] leading-relaxed">
                Eliminate all added sugars, fruit juices, sodas, pastries, and candy. High circulating insulin prevents your mitochondria from accessing stored body fat for fuel. Keep your insulin low to lock in continuous fat oxidation.
              </p>
            </div>

            {/* Directive 2: No Late-Night Eating */}
            <div className="bg-[#F7F7F7] dark:bg-[#141414] border border-amber-500/30 dark:border-amber-900/40 rounded-2xl p-5 hover:border-[#D4AF37]/60 transition">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Moon className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider">Protocol #2</span>
                  <h4 className="text-base font-black uppercase text-[#171717] dark:text-white">No Late-Night Eating</h4>
                </div>
              </div>
              <p className="text-xs text-[#666666] dark:text-[#BDBDBD] leading-relaxed">
                Cease eating completely after 7:30 PM. Sleeping on an empty stomach triggers human growth hormone (HGH) release, supports cellular autophagy, and converts your sleep into an active fat-shredding cycle.
              </p>
            </div>
          </div>
        </div>

        {/* Resend Email Notification Widget */}
        <div className="mb-8">
          <ResendEmailWidget
            programName={programName}
            dayNumber={completedDay}
            defaultSubject={`🎉 Day ${completedDay} Completed - ${programName} Protocol`}
          />
        </div>

        {/* Actions / Navigation Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-[#E5E5E5] dark:border-[#303030]">
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            {onReviewTodayWorkout && (
              <button
                type="button"
                onClick={onReviewTodayWorkout}
                className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-xl bg-[#F7F7F7] dark:bg-neutral-800 hover:bg-[#EFEFEF] dark:hover:bg-neutral-700 border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-neutral-200 text-xs font-bold uppercase tracking-wider transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Review Day {completedDay} Completed Drills</span>
              </button>
            )}

            {onPreviewNextWorkout && (
              <button
                type="button"
                onClick={onPreviewNextWorkout}
                className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-bold uppercase tracking-wider transition flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>Preview Day {nextDay} Workout Drills</span>
              </button>
            )}
          </div>

          <div className="w-full sm:w-auto flex items-center justify-end gap-3 text-right">
            <button
              type="button"
              onClick={handleBypassForTesting}
              className="text-[11px] font-mono text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white underline cursor-pointer"
              title="Unlock the next workout day immediately for testing"
            >
              [Admin / Test Bypass: Unlock Next Day Now]
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
