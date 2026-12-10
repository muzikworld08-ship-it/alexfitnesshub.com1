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
      {/* Crisp High-Contrast Light/Dark Athlete Action Card */}
      <div className="bg-white dark:bg-[#1C1C1C] text-[#171717] dark:text-white rounded-2xl p-4 border border-[#E5E5E5] dark:border-[#303030] shadow-sm dark:shadow-lg space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#B58F1D] dark:text-[#D4AF37]">
              {formattedToday}{weeklySessionCount > 0 ? ` · ${weeklySessionCount} Sessions Logged` : ""}
            </p>
            <h3 className="text-lg font-black tracking-tight text-[#171717] dark:text-white mt-0.5 truncate">
              Ready to train, {firstName}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => navigate("library")}
            className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#D4AF37]/50 text-xs font-bold text-[#171717] dark:text-neutral-100 flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <span>Drills</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              try {
                window.sessionStorage.setItem("afh_focus_gif_player", "1");
              } catch {}
              navigate("daily-plan");
            }}
            className="min-h-[46px] px-3 py-2.5 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.98] transition cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current shrink-0" />
            <span className="whitespace-nowrap">Start Workout</span>
          </button>

          <button
            type="button"
            onClick={() => navigate("progress-tracker")}
            className="min-h-[46px] px-3 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-[#303030] font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-[0.98] transition cursor-pointer"
          >
            <Activity className="w-4 h-4 text-[#D4AF37] shrink-0" />
            <span className="whitespace-nowrap">Log Progress</span>
          </button>
        </div>
      </div>

      {/* Single Active Day Bar */}
      <div className="bg-white dark:bg-[#1C1C1C] rounded-2xl p-3 border border-[#E5E5E5] dark:border-[#303030] shadow-2xs flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#E10600] text-white flex items-center justify-center shrink-0">
            <CalendarCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#B58F1D] dark:text-[#D4AF37] block">
              {selectedDayInfo?.isToday ? "Today's Focus" : "Selected Day"}
            </span>
            <span className="text-xs font-bold text-[#171717] dark:text-white truncate block tabular-nums">
              {selectedDayInfo?.label} {selectedDayInfo?.dateNum} ·{" "}
              {selectedDayInfo?.loggedCount
                ? `${selectedDayInfo.loggedCount} session${selectedDayInfo.loggedCount > 1 ? "s" : ""}`
                : "Ready"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              void triggerHaptic("light");
              const curIdx = weekDays.findIndex((d) => d.key === selectedDayKey);
              const prevIdx = curIdx <= 0 ? weekDays.length - 1 : curIdx - 1;
              if (weekDays[prevIdx]) setSelectedDayKey(weekDays[prevIdx].key);
            }}
            aria-label="Previous day"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold text-[#171717] dark:text-neutral-200 flex items-center justify-center cursor-pointer"
          >
            ←
          </button>
          <button
            type="button"
            onClick={() => {
              void triggerHaptic("light");
              const curIdx = weekDays.findIndex((d) => d.key === selectedDayKey);
              const nextIdx = curIdx >= weekDays.length - 1 ? 0 : curIdx + 1;
              if (weekDays[nextIdx]) setSelectedDayKey(weekDays[nextIdx].key);
            }}
            aria-label="Next day"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-[#E10600] text-xs font-bold text-white flex items-center justify-center cursor-pointer"
          >
            →
          </button>
        </div>
      </div>

      {/* Live 3-Column Tabular Metrics Row */}
      <div className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => navigate("progress-tracker")}
          className="bg-white dark:bg-[#1C1C1C] rounded-2xl p-3 border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/40 text-left space-y-1 active:scale-[0.98] transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#666666] dark:text-[#BDBDBD]">
            <span className="text-[10px] font-bold uppercase tracking-wider">Steps</span>
            <Footprints className="w-3.5 h-3.5 text-[#E10600]" />
          </div>
          <div className="text-base font-black text-[#171717] dark:text-white tabular-nums leading-tight">
            {healthData.steps.toLocaleString()}
          </div>
          <div className="text-[10px] text-[#666666] dark:text-[#BDBDBD] tabular-nums">
            Goal {(healthData.stepGoal / 1000).toFixed(0)}k
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate("progress-tracker")}
          className="bg-white dark:bg-[#1C1C1C] rounded-2xl p-3 border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/40 text-left space-y-1 active:scale-[0.98] transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#666666] dark:text-[#BDBDBD]">
            <span className="text-[10px] font-bold uppercase tracking-wider">Burn</span>
            <Flame className="w-3.5 h-3.5 text-[#D4AF37]" />
          </div>
          <div className="text-base font-black text-[#171717] dark:text-white tabular-nums leading-tight">
            {healthData.activeCalories}
          </div>
          <div className="text-[10px] text-[#666666] dark:text-[#BDBDBD] tabular-nums">
            kcal active
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate("daily-plan")}
          className="bg-white dark:bg-[#1C1C1C] rounded-2xl p-3 border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/40 text-left space-y-1 active:scale-[0.98] transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-[#666666] dark:text-[#BDBDBD]">
            <span className="text-[10px] font-bold uppercase tracking-wider">Drills</span>
            <Dumbbell className="w-3.5 h-3.5 text-[#E10600]" />
          </div>
          <div className="text-base font-black text-[#171717] dark:text-white tabular-nums leading-tight">
            {activityLogs.length}
          </div>
          <div className="text-[10px] text-[#666666] dark:text-[#BDBDBD] tabular-nums">
            logged total
          </div>
        </button>
      </div>
    </section>
  );
}
