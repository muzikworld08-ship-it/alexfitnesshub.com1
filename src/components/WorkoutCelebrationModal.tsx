import React, { useEffect, useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import { 
  Trophy, 
  Flame, 
  Sparkles, 
  Calendar, 
  Bell, 
  CheckCircle2, 
  ArrowRight, 
  Zap, 
  Clock, 
  Heart, 
  Ban, 
  Moon, 
  ShieldCheck, 
  Activity, 
  Footprints,
  Dumbbell,
  X 
} from "lucide-react";
import { scheduleNextDayMorningNotification } from "../utils/notificationScheduler";
import { getWorkoutForProgramAndDay } from "../data/challengeEngineDatabase";
import { getProgramWaitState } from "../utils/programWaitManager";
import ResendEmailWidget from "./ResendEmailWidget";

interface WorkoutCelebrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  programId: string;
  programName: string;
  completedDay: number;
  totalDays: number;
  streakCount?: number;
  caloriesBurned?: number;
  exercisesCompletedCount?: number;
  onContinue?: () => void;
}

export default function WorkoutCelebrationModal({
  isOpen,
  onClose,
  programId,
  programName,
  completedDay,
  totalDays,
  streakCount = 1,
  caloriesBurned = 320,
  exercisesCompletedCount = 8,
  onContinue
}: WorkoutCelebrationModalProps) {
  const [testNotificationSent, setTestNotificationSent] = useState(false);
  const nextDay = completedDay + 1;
  const isFinalDay = completedDay >= totalDays;

  // Live countdown timer state (ticks every second)
  const [remainingTime, setRemainingTime] = useState<{ hours: number; minutes: number; seconds: number; formatted: string }>({
    hours: 5,
    minutes: 0,
    seconds: 0,
    formatted: "05:00:00"
  });

  // Calculate tomorrow's workout plan
  const tomorrowPlan = useMemo(() => {
    if (isFinalDay) return null;
    try {
      return getWorkoutForProgramAndDay(programId, nextDay);
    } catch (e) {
      // Fallback: Day 7 cycle is Rest Day
      const isRest = nextDay % 7 === 0;
      return {
        meta: {
          title: isRest ? `Day ${nextDay}: Active Rest & Recovery` : `Day ${nextDay}: Progressive Strength & Conditioning`,
          category: isRest ? "Rest & Recovery" : "Full Body Conditioning",
          isRestDay: isRest,
          isCardioOnly: false,
          targetMuscles: isRest ? ["Recovery", "Mobility"] : ["Core", "Full Body"],
          estimatedDuration: isRest ? "15-20 mins" : "35-45 mins",
          estimatedCalories: isRest ? 100 : 350
        },
        exercises: []
      };
    }
  }, [programId, nextDay, isFinalDay]);

  // Real-time Countdown Timer effect
  useEffect(() => {
    if (!isOpen) return;

    const updateTimer = () => {
      const waitState = getProgramWaitState(programId);
      let ms = waitState.remainingMs;

      // If no active cooldown in localStorage, calculate default 5-hour recovery window or time until tomorrow 5:00 AM
      if (ms <= 0) {
        const now = new Date();
        const tomorrow5AM = new Date(now);
        tomorrow5AM.setDate(tomorrow5AM.getDate() + 1);
        tomorrow5AM.setHours(5, 0, 0, 0);
        ms = Math.max(0, tomorrow5AM.getTime() - now.getTime());
      }

      const totalSec = Math.floor(ms / 1000);
      const hours = Math.floor(totalSec / 3600);
      const minutes = Math.floor((totalSec % 3600) / 60);
      const seconds = totalSec % 60;

      const formatted = `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
      setRemainingTime({ hours, minutes, seconds, formatted });
    };

    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [isOpen, programId]);

  // Auto-schedule next day morning notification when modal opens
  useEffect(() => {
    if (isOpen) {
      scheduleNextDayMorningNotification({
        programId,
        programName,
        completedDay,
        totalDays
      });
      setTestNotificationSent(false);
    }
  }, [isOpen, programId, programName, completedDay, totalDays]);

  const handleTestMorningAlert = async () => {
    if (typeof window !== "undefined" && typeof Notification !== "undefined" && "Notification" in window) {
      if (Notification.permission !== "granted") {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") {
          return;
        }
      }
      try {
        new Notification(`🌅 Morning Workout Reminder: Day ${nextDay}!`, {
          body: `Good morning! You completed Day ${completedDay} of ${programName}. Day ${nextDay} is ready to crush!`,
          icon: "/favicon.png"
        });
        setTestNotificationSent(true);
      } catch (e) {
        console.warn("Could not fire notification directly", e);
      }
    }
  };

  const handleContinue = () => {
    onClose();
    if (onContinue) {
      onContinue();
    }
  };

  if (!isOpen) return null;

  const isTomorrowRest = tomorrowPlan?.meta?.isRestDay || (nextDay % 7 === 0);
  const isTomorrowCardio = tomorrowPlan?.meta?.isCardioOnly;

  const modalContent = (
    <AnimatePresence>
      <div
        id="workout-celebration-modal-backdrop"
        className="fixed inset-0 z-[120] overflow-y-auto bg-black/95 backdrop-blur-sm p-3 sm:p-6 flex items-center justify-center"
      >
        {/* Modal Window */}
        <motion.div
          id="workout-celebration-card"
          initial={{ scale: 0.94, opacity: 0, y: 12 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.95, opacity: 0, y: 10 }}
          transition={{ type: "spring", damping: 26, stiffness: 320 }}
          className="relative w-full max-w-md sm:max-w-lg max-h-[90dvh] overflow-y-auto bg-[#121216] border border-neutral-800 rounded-2xl sm:rounded-3xl p-4 sm:p-6 text-white shadow-2xl shadow-red-950/40"
        >
          {/* Top Radial Glow Accent */}
          <div className="absolute top-0 inset-x-0 h-28 bg-gradient-to-b from-red-600/20 via-amber-500/10 to-transparent pointer-events-none" />

          {/* Dismiss Button */}
          <button
            type="button"
            onClick={handleContinue}
            aria-label="Close celebration modal"
            className="absolute top-3 right-3 z-10 w-8 h-8 rounded-lg bg-neutral-800/90 hover:bg-neutral-700 text-neutral-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer border border-neutral-700/60"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Header Trophy & Badge */}
          <div className="relative text-center space-y-1.5 pt-0.5 pr-6 pl-6">
            <motion.div
              initial={{ scale: 0.85 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", stiffness: 350, delay: 0.08 }}
              className="inline-flex items-center justify-center w-11 h-11 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-tr from-amber-500 via-red-500 to-rose-600 text-white shadow-lg shadow-red-500/30 ring-2 ring-amber-400/25"
            >
              <Trophy className="w-5 h-5 sm:w-7 sm:h-7 text-white" />
            </motion.div>

            <div className="block">
              <span className="inline-block px-2.5 py-0.5 rounded-md bg-red-500/15 border border-red-500/30 text-red-400 text-[10px] font-mono font-bold tracking-widest uppercase">
                {programName}
              </span>
            </div>

            <h2 className="text-lg sm:text-2xl font-black font-sans tracking-tight text-white uppercase leading-tight">
              Congratulations! Day {completedDay} Finished!
            </h2>
            <p className="text-[11px] sm:text-xs text-neutral-300 max-w-md mx-auto font-medium leading-snug">
              All scheduled drills completed. Your Day {completedDay} progress milestone is saved.
            </p>
          </div>

          {/* Performance Stats Grid */}
          <div className="grid grid-cols-3 gap-2 my-3">
            <div className="bg-neutral-800/80 border border-neutral-700/60 rounded-xl p-2 text-center">
              <div className="flex items-center justify-center gap-1 text-amber-400 mb-0.5">
                <Flame className="w-3 h-3 fill-amber-400" />
                <span className="text-[9px] font-mono font-bold uppercase">Burned</span>
              </div>
              <div className="text-base sm:text-xl font-black font-mono text-white leading-tight">
                {caloriesBurned}
              </div>
              <span className="text-[9px] text-neutral-400 font-mono">kcal</span>
            </div>

            <div className="bg-neutral-800/80 border border-neutral-700/60 rounded-xl p-2 text-center">
              <div className="flex items-center justify-center gap-1 text-emerald-400 mb-0.5">
                <CheckCircle2 className="w-3 h-3" />
                <span className="text-[9px] font-mono font-bold uppercase">Drills</span>
              </div>
              <div className="text-base sm:text-xl font-black font-mono text-white leading-tight">
                {exercisesCompletedCount}
              </div>
              <span className="text-[9px] text-neutral-400 font-mono">completed</span>
            </div>

            <div className="bg-neutral-800/80 border border-neutral-700/60 rounded-xl p-2 text-center">
              <div className="flex items-center justify-center gap-1 text-red-400 mb-0.5">
                <Zap className="w-3 h-3 fill-red-400" />
                <span className="text-[9px] font-mono font-bold uppercase">Streak</span>
              </div>
              <div className="text-base sm:text-xl font-black font-mono text-white leading-tight">
                {streakCount}
              </div>
              <span className="text-[9px] text-neutral-400 font-mono">days active</span>
            </div>
          </div>

          {/* DYNAMIC TIMER TO TOMORROW'S PLAN */}
          {!isFinalDay && (
            <div className="my-3 p-3 rounded-2xl bg-gradient-to-br from-neutral-800/90 to-neutral-900 border border-amber-500/40 text-left space-y-2.5 shadow-lg">

              {/* Timer Header */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-amber-400 min-w-0">
                  <Clock className="w-3.5 h-3.5 shrink-0 animate-pulse" />
                  <span className="text-[11px] font-mono font-black uppercase tracking-wide truncate">
                    Next Countdown (Day {nextDay})
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-mono font-bold whitespace-nowrap shrink-0">
                  Recovery Lock
                </span>
              </div>

              {/* Digital Countdown Timer Display */}
              <div className="flex items-center justify-center gap-2 py-1.5 bg-neutral-950/70 rounded-xl border border-neutral-700/60">
                <div className="text-center px-2.5">
                  <span className="text-xl sm:text-2xl font-mono font-black text-amber-400 leading-none">
                    {remainingTime.hours.toString().padStart(2, "0")}
                  </span>
                  <span className="text-[8px] font-mono text-neutral-400 uppercase block mt-0.5">Hours</span>
                </div>
                <span className="text-xl font-mono font-black text-amber-500">:</span>
                <div className="text-center px-2.5">
                  <span className="text-xl sm:text-2xl font-mono font-black text-amber-400 leading-none">
                    {remainingTime.minutes.toString().padStart(2, "0")}
                  </span>
                  <span className="text-[8px] font-mono text-neutral-400 uppercase block mt-0.5">Mins</span>
                </div>
                <span className="text-xl font-mono font-black text-amber-500">:</span>
                <div className="text-center px-2.5">
                  <span className="text-xl sm:text-2xl font-mono font-black text-emerald-400 leading-none">
                    {remainingTime.seconds.toString().padStart(2, "0")}
                  </span>
                  <span className="text-[8px] font-mono text-neutral-400 uppercase block mt-0.5">Secs</span>
                </div>
              </div>

              {/* TOMORROW'S PREVIEW ACCORDING TO PLAN */}
              <div>
                {isTomorrowRest ? (
                  <div className="p-2.5 rounded-xl bg-blue-950/50 border border-blue-500/30 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 border border-blue-400/30 bg-slate-900">
                      <img
                        src="/images/rest-day.jpg"
                        alt="Rest Day"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 text-blue-400 text-[11px] font-mono font-black uppercase">
                        <Moon className="w-3 h-3 fill-blue-400 shrink-0" />
                        <span className="truncate">Tomorrow: Day {nextDay} &bull; Rest Day</span>
                      </div>
                      <p className="text-[10px] text-blue-200/90 leading-tight line-clamp-2">
                        Focus on hydration, mobility, and restorative deep sleep.
                      </p>
                    </div>
                  </div>
                ) : isTomorrowCardio ? (
                  <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-500/30 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 border border-emerald-400/30 bg-slate-900">
                      <img
                        src="/images/cardio-day.jpg"
                        alt="Cardio Day"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 text-emerald-400 text-[11px] font-mono font-black uppercase">
                        <Footprints className="w-3 h-3 fill-emerald-400 shrink-0" />
                        <span className="truncate">Tomorrow: Day {nextDay} &bull; Cardio</span>
                      </div>
                      <p className="text-[10px] text-emerald-200/90 leading-tight line-clamp-2">
                        Aerobic endurance &amp; fat oxidation protocol.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="p-2.5 rounded-xl bg-neutral-900/90 border border-neutral-700/80 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-red-950/50 border border-red-500/30 flex items-center justify-center shrink-0 text-red-400">
                      <Dumbbell className="w-4 h-4 text-red-400" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-amber-400 text-[11px] font-mono font-black uppercase truncate">
                        Tomorrow: Day {nextDay} &bull; {tomorrowPlan?.meta?.category || "Strength Routine"}
                      </div>
                      <p className="text-[10px] text-neutral-300 leading-tight truncate">
                        Focus: {tomorrowPlan?.meta?.targetMuscles?.join(", ") || "Full Body & Density"}
                      </p>
                    </div>
                  </div>
                )}
              </div>

            </div>
          )}

          {/* Continue / Action Button */}
          <div className="pt-1">
            <button
              type="button"
              onClick={handleContinue}
              className="w-full py-3 px-5 rounded-xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-sans font-black text-xs uppercase tracking-wider transition-all duration-200 shadow-lg shadow-red-600/30 flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
            >
              <span>Back to Program Overview</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

        </motion.div>
      </div>
    </AnimatePresence>
  );

  return typeof document !== "undefined" ? createPortal(modalContent, document.body) : modalContent;
}
