import React, { useState } from "react";
import { 
  Footprints, 
  Flame, 
  Clock, 
  Heart, 
  CheckCircle2, 
  Sparkles, 
  Activity, 
  Compass, 
  Play, 
  Pause, 
  RotateCcw,
  Zap
} from "lucide-react";
import { recordDailyWorkoutCompletion } from "../utils/programWaitManager";

interface CardioDayCardProps {
  programId: string;
  programName: string;
  dayNumber: number;
  totalDays?: number;
  isCompleted?: boolean;
  distanceKm?: number;
  onComplete?: () => void;
  accentColor?: string;
  notes?: string;
}

export default function CardioDayCard({
  programId,
  programName,
  dayNumber,
  totalDays = 90,
  isCompleted = false,
  distanceKm = 5,
  onComplete,
  accentColor = "#D32F2F",
  notes
}: CardioDayCardProps) {
  const [completed, setCompleted] = useState(isCompleted);
  const [selectedDistance, setSelectedDistance] = useState<number>(distanceKm);
  const [selectedActivity, setSelectedActivity] = useState<"run" | "walk" | "interval" | "cycling">("run");
  
  // Lightweight interactive workout stopwatch
  const [timerSeconds, setTimerSeconds] = useState<number>(0);
  const [isRunning, setIsRunning] = useState<boolean>(false);

  React.useEffect(() => {
    let interval: any = null;
    if (isRunning) {
      interval = setInterval(() => {
        setTimerSeconds(s => s + 1);
      }, 1000);
    } else {
      clearInterval(interval);
    }
    return () => clearInterval(interval);
  }, [isRunning]);

  const formatTimer = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  const handleMarkComplete = () => {
    setIsRunning(false);
    setCompleted(true);
    recordDailyWorkoutCompletion(programId, dayNumber);
    if (onComplete) {
      onComplete();
    }
  };

  const estimatedCalories = Math.round(selectedDistance * 75);

  return (
    <div 
      id={`cardio-day-card-day-${dayNumber}`}
      className="w-full max-w-4xl mx-auto rounded-3xl overflow-hidden border border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#1C1C1C] text-[#171717] dark:text-white shadow-lg dark:shadow-2xl transition-all duration-300"
    >
      {/* Visual Header featuring Cardio Trail Running Image */}
      <div className="relative w-full aspect-[16/10] sm:aspect-[21/9] bg-[var(--background)] dark:bg-[#0A0A0A] overflow-hidden flex items-center justify-center">
        <img 
          src="/images/cardio-day.jpg" 
          alt="Athletic woman trail running on scenic dirt path in sunny forest" 
          className="w-full h-full object-cover object-center filter brightness-90 contrast-105 transition-transform duration-700 hover:scale-105"
          referrerPolicy="no-referrer"
          onError={(e) => {
            (e.target as HTMLElement).style.display = "none";
          }}
        />

        {/* Cinematic Gradient Vignette */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-transparent" />

        {/* Top Badges */}
        <div className="absolute top-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2 z-10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-emerald-600/90 backdrop-blur-md text-white text-xs font-mono font-black uppercase tracking-wider flex items-center gap-1.5 shadow-lg border border-emerald-400/30">
              <Footprints className="w-3.5 h-3.5 fill-white" />
              AEROBIC CARDIO &amp; STAMINA
            </span>
            <span className="px-3 py-1 rounded-full bg-black/80 backdrop-blur-md text-neutral-200 text-xs font-mono font-bold border border-[var(--border)] dark:border-neutral-700">
              Day {dayNumber} of {totalDays}
            </span>
          </div>

          {completed && (
            <span className="px-3.5 py-1 rounded-full bg-emerald-600 text-white text-xs font-mono font-bold flex items-center gap-1.5 shadow-lg">
              <CheckCircle2 className="w-4 h-4" /> COMPLETED
            </span>
          )}
        </div>

        {/* Bottom Title on Overlay */}
        <div className="absolute bottom-4 left-5 right-5 z-10">
          <p className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#D4AF37] mb-0.5">
            {programName}
          </p>
          <h2 className="text-2xl sm:text-4xl font-black text-white uppercase font-sans tracking-tight drop-shadow-md">
            {distanceKm} Kilometer Cardio Protocol
          </h2>
          <p className="text-xs sm:text-sm text-neutral-300 font-medium max-w-2xl mt-1 drop-shadow-xs">
            {notes || "No weightlifting exercises in this block. Focus purely on aerobic output, steady mitochondrial respiration, and cardiovascular fat oxidation."}
          </p>
        </div>
      </div>

      {/* Content Body */}
      <div className="p-6 sm:p-8 space-y-6">

        {/* Metric Badges */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-center">
            <div className="flex items-center justify-center gap-1 text-emerald-600 dark:text-emerald-400 text-xs font-mono font-bold uppercase mb-1">
              <Footprints className="w-3.5 h-3.5" /> Distance
            </div>
            <div className="text-xl sm:text-2xl font-black font-mono text-[#171717] dark:text-white tabular-nums">
              {selectedDistance} KM
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-center">
            <div className="flex items-center justify-center gap-1 text-[#B58F1D] dark:text-[#D4AF37] text-xs font-mono font-bold uppercase mb-1">
              <Flame className="w-3.5 h-3.5" /> Est. Burn
            </div>
            <div className="text-xl sm:text-2xl font-black font-mono text-[#171717] dark:text-white tabular-nums">
              ~{estimatedCalories} kcal
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-center">
            <div className="flex items-center justify-center gap-1 text-[#E10600] text-xs font-mono font-bold uppercase mb-1">
              <Heart className="w-3.5 h-3.5" /> Target Zone
            </div>
            <div className="text-lg sm:text-xl font-black font-mono text-[#171717] dark:text-white">
              Zone 2 (65-75%)
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-center">
            <div className="flex items-center justify-center gap-1 text-sky-600 dark:text-sky-400 text-xs font-mono font-bold uppercase mb-1">
              <Clock className="w-3.5 h-3.5" /> Duration
            </div>
            <div className="text-lg sm:text-xl font-black font-mono text-[#171717] dark:text-white">
              35 - 50 mins
            </div>
          </div>
        </div>

        {/* Activity & Distance Selection */}
        <div className="rounded-2xl p-5 border border-[#E5E5E5] dark:border-[#303030] bg-[#F7F7F7] dark:bg-[#141414] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-xs font-mono font-black uppercase text-[#B58F1D] dark:text-[#D4AF37] tracking-wider">
              Choose Cardio Modality
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: "run", label: "Trail / Road Run" },
                { id: "walk", label: "Power Walk" },
                { id: "cycling", label: "Cycling" },
                { id: "interval", label: "HIIT Intervals" }
              ].map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedActivity(opt.id as any)}
                  className={`px-3 py-2 rounded-lg text-xs font-mono font-bold uppercase transition-all cursor-pointer ${
                    selectedActivity === opt.id
                      ? "bg-[#E10600] text-white shadow-xs"
                      : "bg-white dark:bg-[#0A0A0A] text-[#171717] dark:text-neutral-300 border border-[#E5E5E5] dark:border-[#303030] hover:border-neutral-400"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Distance pills */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5E5E5] dark:border-[#303030]">
            <span className="text-[11px] font-mono text-[#666666] dark:text-neutral-400 font-bold uppercase">Target Distance:</span>
            {[3, 5, 8, 10].map(km => (
              <button
                key={km}
                type="button"
                onClick={() => setSelectedDistance(km)}
                className={`px-3 py-1.5 rounded-md text-xs font-mono font-bold cursor-pointer ${
                  selectedDistance === km 
                    ? "bg-emerald-600 text-white shadow-xs" 
                    : "bg-white dark:bg-[#0A0A0A] text-[#171717] dark:text-neutral-300 border border-[#E5E5E5] dark:border-[#303030] hover:border-neutral-400"
                }`}
              >
                {km} KM
              </button>
            ))}
          </div>
        </div>

        {/* Active Session Stopwatch & Action Banner */}
        <div className="rounded-2xl p-5 bg-[#F7F7F7] dark:bg-[#0A0A0A] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white flex flex-col sm:flex-row items-center justify-between gap-5 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] font-mono text-2xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatTimer(timerSeconds)}
            </div>
            <div>
              <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-neutral-400 block tracking-wider">
                Active Session Stopwatch
              </span>
              <span className="text-xs text-[#171717] dark:text-neutral-200 font-semibold">
                {isRunning ? "Session in Progress (Tracking Time)..." : timerSeconds > 0 ? "Session Paused" : "Ready to Start"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            {!isRunning ? (
              <button
                type="button"
                onClick={() => setIsRunning(true)}
                className="flex-1 sm:flex-initial px-4 py-2.5 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer shadow-md transition-all"
              >
                <Play className="w-3.5 h-3.5 fill-white" /> Start Timer
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsRunning(false)}
                className="flex-1 sm:flex-initial px-4 py-2.5 min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#F4D06F] text-black font-bold text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer shadow-md transition-all"
              >
                <Pause className="w-3.5 h-3.5 fill-current" /> Pause
              </button>
            )}

            {timerSeconds > 0 && (
              <button
                type="button"
                onClick={() => { setIsRunning(false); setTimerSeconds(0); }}
                className="p-2.5 min-h-[44px] rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 text-[#666666] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white cursor-pointer transition-colors"
                title="Reset timer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(new CustomEvent("fit-navigate-view", { detail: "cardio" }));
              }}
              className="flex-1 sm:flex-initial px-4 py-2.5 min-h-[44px] rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600] text-[#171717] dark:text-white font-bold text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer transition-all"
            >
              <Compass className="w-3.5 h-3.5 text-[#E10600]" /> GPS Tracker
            </button>

            <button
              type="button"
              onClick={handleMarkComplete}
              disabled={completed}
              className={`flex-1 sm:flex-initial px-6 py-2.5 min-h-[44px] rounded-xl font-bold font-sans text-xs uppercase tracking-wider shadow-md cursor-pointer flex items-center justify-center gap-2 transition-all ${
                completed
                  ? "bg-emerald-600 text-white cursor-default"
                  : "bg-[#E10600] hover:bg-[#B80500] text-white hover:shadow-lg active:scale-98"
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {completed ? "Cardio Completed ✓" : "Complete Cardio Day"}
            </button>
          </div>
        </div>

        {/* Tactical Guidance */}
        <div className="grid sm:grid-cols-3 gap-3 text-left">
          <div className="p-3.5 rounded-xl border border-[#E5E5E5] dark:border-[#303030] bg-[#F7F7F7] dark:bg-[#141414] space-y-1">
            <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-black uppercase">Pacing Strategy</span>
            <p className="text-xs text-[#666666] dark:text-[#BDBDBD] font-medium leading-relaxed">
              Maintain an easy conversation pace. You should be able to speak in complete sentences without gasping.
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-[#E5E5E5] dark:border-[#303030] bg-[#F7F7F7] dark:bg-[#141414] space-y-1">
            <span className="text-[10px] font-mono text-[#B58F1D] dark:text-[#D4AF37] font-black uppercase">Hydration Tip</span>
            <p className="text-xs text-[#666666] dark:text-[#BDBDBD] font-medium leading-relaxed">
              Take small sips of water every 15 minutes. Hydrate with 500ml water 30 minutes before stepping out.
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-[#E5E5E5] dark:border-[#303030] bg-[#F7F7F7] dark:bg-[#141414] space-y-1">
            <span className="text-[10px] font-mono text-[#E10600] font-black uppercase">Post-Run Stretch</span>
            <p className="text-xs text-[#666666] dark:text-[#BDBDBD] font-medium leading-relaxed">
              Spend 5 minutes stretching calves, hip flexors, and hamstrings immediately upon finishing your distance.
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}
