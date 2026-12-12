import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flame,
  Footprints,
  Heart,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Zap
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { GymPageBackdrop } from "./GymBackgroundStage";

export interface CardioSessionEntry {
  id: string;
  type: string;
  durationMinutes: number;
  distanceKm?: number;
  caloriesBurned: number;
  date: string;
  notes?: string;
}

interface CardioViewProps {
  setView?: (view: string) => void;
}

const CARDIO_MODALITIES = [
  { id: "Trail / Road Run", label: "Trail / Road Run", kcalPerMin: 11.5 },
  { id: "Power Walk", label: "Power Walk", kcalPerMin: 6.0 },
  { id: "Cycling", label: "Cycling", kcalPerMin: 9.5 },
  { id: "HIIT Intervals", label: "HIIT Intervals", kcalPerMin: 13.0 }
] as const;

const TARGET_DISTANCES = [3, 5, 8, 10] as const;

export default function CardioView({ setView }: CardioViewProps) {
  const { user } = useApp();
  const storageKey = `alexfit_cardio_logs_${user?.uid || "guest"}`;

  const [selectedModality, setSelectedModality] = useState<string>("Trail / Road Run");
  const [selectedDistanceKm, setSelectedDistanceKm] = useState<number>(5);
  const [notes, setNotes] = useState<string>("");

  const [timerSeconds, setTimerSeconds] = useState<number>(0);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [completedMessage, setCompletedMessage] = useState<string | null>(null);

  const [sessions, setSessions] = useState<CardioSessionEntry[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      return saved ? (JSON.parse(saved) as CardioSessionEntry[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      setSessions(saved ? (JSON.parse(saved) as CardioSessionEntry[]) : []);
    } catch {
      setSessions([]);
    }
  }, [storageKey]);

  useEffect(() => {
    if (!isRunning) return;
    const interval = window.setInterval(() => {
      setTimerSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isRunning]);

  const persistSessions = (next: CardioSessionEntry[]) => {
    setSessions(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent("afh:cardio-updated"));
    } catch {
      // ignore storage overflow
    }
  };

  const modalityInfo =
    CARDIO_MODALITIES.find((m) => m.id === selectedModality) || CARDIO_MODALITIES[0];

  const activeMinutes =
    timerSeconds >= 60 ? Math.max(1, Math.round(timerSeconds / 60)) : Math.max(20, selectedDistanceKm * 6);
  const estimatedCalories = Math.round(
    timerSeconds >= 60
      ? (timerSeconds / 60) * modalityInfo.kcalPerMin
      : selectedDistanceKm * 72
  );

  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  };

  const handleCompleteCardio = () => {
    setIsRunning(false);
    const entry: CardioSessionEntry = {
      id: `cardio_${Date.now()}`,
      type: `${selectedModality} (${selectedDistanceKm} KM)`,
      durationMinutes: activeMinutes,
      distanceKm: selectedDistanceKm,
      caloriesBurned: estimatedCalories,
      date: new Date().toISOString(),
      notes: notes.trim() || undefined
    };
    const next = [entry, ...sessions];
    persistSessions(next);
    setTimerSeconds(0);
    setNotes("");
    setCompletedMessage("Cardio session logged to your Progress Tracker.");
    window.setTimeout(() => setCompletedMessage(null), 4000);
  };

  const handleDeleteSession = (id: string) => {
    persistSessions(sessions.filter((s) => s.id !== id));
  };

  const weeklyTotals = useMemo(() => {
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const recent = sessions.filter((s) => new Date(s.date).getTime() >= weekAgo);
    return {
      count: recent.length,
      minutes: recent.reduce((sum, s) => sum + (s.durationMinutes || 0), 0),
      distance: recent.reduce((sum, s) => sum + (s.distanceKm || 0), 0).toFixed(1),
      calories: recent.reduce((sum, s) => sum + (s.caloriesBurned || 0), 0)
    };
  }, [sessions]);

  return (
    <div className="min-h-screen w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 text-[#171717] dark:text-white transition-colors">
      <GymPageBackdrop tone="adaptive" />

      {/* Header */}
      <div className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono font-bold uppercase text-[#E10600]">
            <Footprints className="w-4 h-4" />
            <span>Endurance &amp; Conditioning Center</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-[#171717] dark:text-white">
            Cardio Session Tracker
          </h1>
          <p className="text-xs sm:text-sm text-[#666666] dark:text-[#BDBDBD]">
            Track running, power walks, cycling, or HIIT intervals with distance targets and live timing.
          </p>
        </div>

        {setView && (
          <button
            type="button"
            onClick={() => setView("progress-tracker")}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#EFEFEF] dark:hover:bg-[#242424] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-2 cursor-pointer shrink-0 self-start sm:self-center"
          >
            <Activity className="w-4 h-4 text-[#E10600]" />
            <span>Open Progress Tracker</span>
          </button>
        )}
      </div>

      {/* Real 7-Day Cardio Totals */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
          <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#BDBDBD] block">
            Weekly Sessions
          </span>
          <span className="text-2xl font-black font-mono text-[#171717] dark:text-white tabular-nums mt-1 block">
            {weeklyTotals.count}
          </span>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
          <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#BDBDBD] block">
            Distance (7d)
          </span>
          <span className="text-2xl font-black font-mono text-[#171717] dark:text-white tabular-nums mt-1 block">
            {weeklyTotals.distance} KM
          </span>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
          <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#BDBDBD] block">
            Minutes (7d)
          </span>
          <span className="text-2xl font-black font-mono text-[#171717] dark:text-white tabular-nums mt-1 block">
            {weeklyTotals.minutes}
          </span>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
          <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#BDBDBD] block">
            Est. Burn (7d)
          </span>
          <span className="text-2xl font-black font-mono text-[#E10600] tabular-nums mt-1 block">
            {weeklyTotals.calories} kcal
          </span>
        </div>
      </div>

      {completedMessage && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-500/40 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{completedMessage}</span>
        </div>
      )}

      {/* Main Active Cardio Controls */}
      <section className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-5">
        <div className="space-y-2.5">
          <label className="text-xs font-mono font-black uppercase tracking-wider text-[#B58F1D] dark:text-[#D4AF37] block">
            1. Select Cardio Modality
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {CARDIO_MODALITIES.map((mod) => {
              const active = selectedModality === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => setSelectedModality(mod.id)}
                  aria-pressed={active}
                  className={`min-h-[46px] px-3 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border transition cursor-pointer ${
                    active
                      ? "bg-[#E10600] text-white border-[#E10600] shadow-xs"
                      : "bg-[#F7F7F7] dark:bg-[#141414] text-[#171717] dark:text-neutral-200 border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/40"
                  }`}
                >
                  {mod.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5 pt-2 border-t border-[#E5E5E5] dark:border-[#303030]">
          <label className="text-xs font-mono font-black uppercase tracking-wider text-[#B58F1D] dark:text-[#D4AF37] block">
            2. Target Distance
          </label>
          <div className="grid grid-cols-4 gap-2.5">
            {TARGET_DISTANCES.map((km) => {
              const active = selectedDistanceKm === km;
              return (
                <button
                  key={km}
                  type="button"
                  onClick={() => setSelectedDistanceKm(km)}
                  aria-pressed={active}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-mono font-black border transition cursor-pointer ${
                    active
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                      : "bg-[#F7F7F7] dark:bg-[#141414] text-[#171717] dark:text-neutral-200 border-[#E5E5E5] dark:border-[#303030]"
                  }`}
                >
                  {km} KM
                </button>
              );
            })}
          </div>
        </div>

        {/* Stopwatch & Session Logger */}
        <div className="p-4 sm:p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="px-4 py-3 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] font-mono text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatTimer(timerSeconds)}
              </div>
              <div>
                <span className="text-[11px] font-mono font-bold uppercase text-[#666666] dark:text-[#BDBDBD] block">
                  {selectedModality} &middot; {selectedDistanceKm} KM
                </span>
                <span className="text-xs font-bold text-[#171717] dark:text-white">
                  Est. {estimatedCalories} kcal &middot; {activeMinutes} min log
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isRunning ? (
                <button
                  type="button"
                  onClick={() => setIsRunning(true)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-white" />
                  <span>{timerSeconds > 0 ? "Resume" : "Start Timer"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsRunning(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#F4D06F] text-black text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>Pause</span>
                </button>
              )}

              {timerSeconds > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setIsRunning(false);
                    setTimerSeconds(0);
                  }}
                  aria-label="Reset stopwatch"
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-[#666666] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional terrain or heart-rate zone notes..."
              className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-sm text-[#171717] dark:text-white placeholder:text-[#777777] focus:outline-none focus:border-[#E10600]"
            />
            <button
              type="button"
              onClick={handleCompleteCardio}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer shrink-0"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Complete Cardio Session</span>
            </button>
          </div>
        </div>
      </section>

      {/* Cardio Session History */}
      <section className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#E5E5E5] dark:border-[#303030]">
          <h2 className="text-base font-black uppercase tracking-tight text-[#171717] dark:text-white flex items-center gap-2">
            <Heart className="w-4 h-4 text-[#E10600]" />
            <span>Cardio Session History</span>
          </h2>
          <span className="text-xs font-mono text-[#666666] dark:text-[#BDBDBD] tabular-nums">
            {sessions.length} logged
          </span>
        </div>

        {sessions.length > 0 ? (
          <div className="space-y-2.5">
            {sessions.map((entry) => (
              <div
                key={entry.id}
                className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#171717] dark:text-white truncate">
                    {entry.type}
                  </div>
                  <div className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-0.5">
                    {new Date(entry.date).toLocaleDateString()} &middot; {entry.durationMinutes} mins
                    {entry.notes ? ` · ${entry.notes}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-sm font-mono font-black text-[#E10600] tabular-nums">
                    {entry.caloriesBurned} kcal
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteSession(entry.id)}
                    aria-label="Delete cardio entry"
                    className="p-2 rounded-lg text-[#666666] dark:text-neutral-400 hover:text-[#E10600] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-8 text-center rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-dashed border-[#E5E5E5] dark:border-[#303030] space-y-1.5">
            <p className="text-sm font-bold text-[#171717] dark:text-white">
              No cardio sessions recorded yet
            </p>
            <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
              Start the stopwatch above or log a distance target to build your endurance record.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
