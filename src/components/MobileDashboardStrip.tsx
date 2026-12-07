import React, { useEffect, useMemo, useState } from "react";
import { Activity, CalendarCheck, ChevronRight, Dumbbell, Flame, Footprints, Play } from "lucide-react";
import { ActivityLog } from "../types";
import { AppleHealthData, getStoredAppleHealthData } from "../services/appleHealthSyncService";
import { triggerHaptic } from "../platform/nativeBridge";

interface MobileDashboardStripProps {
  setView: (view: string) => void;
  activityLogs: ActivityLog[];
  userName?: string | null;
}

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function MobileDashboardStrip({
  setView,
  activityLogs,
  userName
}: MobileDashboardStripProps) {
  const [healthData, setHealthData] = useState<AppleHealthData>(() => getStoredAppleHealthData());
  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);
  const [selectedDayKey, setSelectedDayKey] = useState<string>(todayKey);

  useEffect(() => {
    const onHealthUpdated = (event: Event) => {
      const detail = (event as CustomEvent<AppleHealthData>)?.detail;
      if (detail && typeof detail.steps === "number") {
        setHealthData(detail);
      } else {
        setHealthData(getStoredAppleHealthData());
      }
    };
    window.addEventListener("alexfit_apple_health_updated", onHealthUpdated);
    return () => {
      window.removeEventListener("alexfit_apple_health_updated", onHealthUpdated);
    };
  }, []);

  const firstName = useMemo(() => {
    const trimmed = (userName || "").trim();
    if (!trimmed) return "Athlete";
    return trimmed.split(/\s+/)[0] || "Athlete";
  }, [userName]);

  const logsByDate = useMemo(() => {
    const counts = new Map<string, number>();
    for (const log of activityLogs || []) {
      if (!log?.date) continue;
      const parsed = new Date(log.date);
      if (Number.isNaN(parsed.getTime())) continue;
      const key = toLocalDateKey(parsed);
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }, [activityLogs]);

  const weekDays = useMemo(() => {
    const now = new Date();
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay());
    const labels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return labels.map((label, offset) => {
      const dateObj = new Date(
        startOfWeek.getFullYear(),
        startOfWeek.getMonth(),
        startOfWeek.getDate() + offset
      );
      const key = toLocalDateKey(dateObj);
      const loggedCount = logsByDate.get(key) || 0;
      return {
        label,
        dateNum: dateObj.getDate(),
        key,
        isToday: key === todayKey,
        loggedCount,
        displayDate: dateObj.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })
      };
    });
  }, [logsByDate, todayKey]);

  const selectedDayInfo = useMemo(
    () => weekDays.find((d) => d.key === selectedDayKey) || weekDays[0],
    [weekDays, selectedDayKey]
  );

  const weeklySessionCount = useMemo(
    () => weekDays.reduce((acc, day) => acc + (day.loggedCount > 0 ? 1 : 0), 0),
    [weekDays]
  );

  const formattedToday = useMemo(
    () => new Date().toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }),
    []
  );

  const navigate = (targetView: string) => {
    void triggerHaptic("medium");
    setView(targetView);
  };

  return (
    <section
      aria-label="Mobile Athlete Training Hub"
      className="md:hidden space-y-3"
    >
      {/* Crisp High-Contrast Dark Athlete Action Card */}
      <div className="bg-[#121216] text-white rounded-2xl p-4 border border-neutral-800 shadow-lg space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37]">
              {formattedToday} · {weeklySessionCount}/7 Active Days
            </p>
            <h3 className="text-lg font-black tracking-tight text-white mt-0.5 truncate">
              Ready to train, {firstName}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => navigate("library")}
            className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-[#18181D] border border-neutral-700 hover:border-[#D4AF37]/50 text-xs font-bold text-neutral-100 flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <span>Drills</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => navigate("daily-plan")}
            className="min-h-[46px] px-3 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98] transition cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current shrink-0" />
            <span className="whitespace-nowrap">Start Workout</span>
          </button>

          <button
            type="button"
            onClick={() => navigate("progress-tracker")}
            className="min-h-[46px] px-3 py-2.5 rounded-xl bg-[#18181D] hover:bg-neutral-800 text-white border border-neutral-700 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-[0.98] transition cursor-pointer"
          >
            <Activity className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <span className="whitespace-nowrap">Log Progress</span>
          </button>
        </div>
      </div>

      {/* Interactive 7-Day Week Cadence Strip */}
      <div className="bg-[#121216] rounded-2xl p-3.5 border border-neutral-800 shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <CalendarCheck className="w-4 h-4 text-[#E53935]" />
            <span className="text-xs font-black uppercase tracking-wider text-white">
              7-Day Cadence
            </span>
          </div>
          <span className="text-[11px] font-bold text-neutral-400 tabular-nums">
            {selectedDayInfo?.loggedCount
              ? `${selectedDayInfo.loggedCount} session${selectedDayInfo.loggedCount > 1 ? "s" : ""} · ${selectedDayInfo.displayDate}`
              : `${selectedDayInfo?.displayDate || "Today"} · Ready`}
          </span>
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {weekDays.map((day) => {
            const isSelected = day.key === selectedDayKey;
            const hasLogs = day.loggedCount > 0;
            return (
              <button
                key={day.key}
                type="button"
                onClick={() => {
                  void triggerHaptic("light");
                  setSelectedDayKey(day.key);
                }}
                aria-pressed={isSelected}
                className={`min-h-[54px] rounded-xl flex flex-col items-center justify-center gap-1 border transition active:scale-95 cursor-pointer ${
                  isSelected
                    ? "bg-[#E53935] text-white border-[#E53935] shadow-xs"
                    : day.isToday
                      ? "bg-[#18181D] text-[#D4AF37] border-[#D4AF37]/50"
                      : "bg-black/60 text-neutral-300 border-neutral-800"
                }`}
              >
                <span
                  className={`text-[10px] font-bold uppercase leading-none ${
                    isSelected ? "text-white/90" : day.isToday ? "text-[#D4AF37]" : "text-neutral-500"
                  }`}
                >
                  {day.label}
                </span>
                <span className="text-xs font-black leading-none tabular-nums">
                  {day.dateNum}
                </span>
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    hasLogs
                      ? isSelected
                        ? "bg-white"
                        : "bg-[#D4AF37]"
                      : isSelected
                        ? "bg-white/40"
                        : "bg-transparent"
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Live 3-Column Tabular Metrics Row */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => navigate("progress-tracker")}
          className="bg-[#121216] rounded-2xl p-3 border border-neutral-800 hover:border-neutral-700 text-left space-y-1 active:scale-[0.98] transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">Steps</span>
            <Footprints className="w-3.5 h-3.5 text-[#E53935]" />
          </div>
          <div className="text-base font-black text-white tabular-nums leading-tight">
            {healthData.steps.toLocaleString()}
          </div>
          <div className="text-[10px] text-neutral-400 tabular-nums">
            Goal {(healthData.stepGoal / 1000).toFixed(0)}k
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate("progress-tracker")}
          className="bg-[#121216] rounded-2xl p-3 border border-neutral-800 hover:border-neutral-700 text-left space-y-1 active:scale-[0.98] transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">Burn</span>
            <Flame className="w-3.5 h-3.5 text-[#D4AF37]" />
          </div>
          <div className="text-base font-black text-white tabular-nums leading-tight">
            {healthData.activeCalories}
          </div>
          <div className="text-[10px] text-neutral-400 tabular-nums">
            kcal active
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate("daily-plan")}
          className="bg-[#121216] rounded-2xl p-3 border border-neutral-800 hover:border-neutral-700 text-left space-y-1 active:scale-[0.98] transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-neutral-400">
            <span className="text-[10px] font-bold uppercase tracking-wider">Drills</span>
            <Dumbbell className="w-3.5 h-3.5 text-[#E53935]" />
          </div>
          <div className="text-base font-black text-white tabular-nums leading-tight">
            {activityLogs.length}
          </div>
          <div className="text-[10px] text-neutral-400 tabular-nums">
            logged total
          </div>
        </button>
      </div>
    </section>
  );
}
