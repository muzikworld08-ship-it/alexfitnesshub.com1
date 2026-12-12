import React, { useEffect, useState } from "react";
import { Calendar, CheckCircle2, ChevronDown, ChevronUp, Loader2, Save, SlidersHorizontal } from "lucide-react";
import {
  ActivityType,
  MemberEnrollmentDoc,
  MemberWeeklyDayConfig,
  MemberWeeklyScheduleDoc,
  WEEKDAY_ORDER,
  WeekdayKey
} from "../services/firestoreScheduleSync";
import { toLocalDateKey, WEEKDAY_LABELS, WEEKDAY_SHORT_LABELS } from "../services/universalSchedulingEngine";
import { SaveWeeklyPreferencesInput } from "../hooks/useUniversalProgramSchedule";
import { CloudSyncStatusBadge } from "./CloudSyncStatusBadge";

interface MemberScheduleCustomizerProps {
  programName: string;
  weeklySchedule: MemberWeeklyScheduleDoc | null;
  enrollment: MemberEnrollmentDoc | null;
  saving?: boolean;
  defaultOpen?: boolean;
  externalOpenTrigger?: number;
  onSavePreferences: (input: SaveWeeklyPreferencesInput) => Promise<{ ok: boolean; error?: string }>;
}

const PRESETS: Array<{ label: string; count: number; days: WeekdayKey[] }> = [
  { label: "3 Days/Wk", count: 3, days: ["mon", "wed", "fri"] },
  { label: "4 Days/Wk", count: 4, days: ["mon", "tue", "thu", "fri"] },
  { label: "5 Days/Wk", count: 5, days: ["mon", "tue", "wed", "thu", "fri"] },
  { label: "6 Days/Wk", count: 6, days: ["mon", "tue", "wed", "thu", "fri", "sat"] },
  { label: "7 Days/Wk", count: 7, days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] }
];

const ACTIVITY_OPTIONS: Array<{ value: ActivityType; label: string }> = [
  { value: "WORKOUT", label: "Workout" },
  { value: "CARDIO", label: "Cardio" },
  { value: "COMBINED", label: "Combined" },
  { value: "REST", label: "Rest" },
  { value: "UNASSIGNED", label: "Unassigned" }
];

export const MemberScheduleCustomizer: React.FC<MemberScheduleCustomizerProps> = ({
  programName,
  weeklySchedule,
  enrollment,
  saving = false,
  defaultOpen = false,
  externalOpenTrigger = 0,
  onSavePreferences
}) => {
  const [isOpen, setIsOpen] = useState<boolean>(defaultOpen);
  const [selectedDays, setSelectedDays] = useState<WeekdayKey[]>(() =>
    weeklySchedule?.selectedTrainingDays?.length
      ? weeklySchedule.selectedTrainingDays
      : ["mon", "tue", "wed", "thu", "fri", "sat"]
  );
  const [weekdayOverrides, setWeekdayOverrides] = useState<
    Partial<Record<WeekdayKey, MemberWeeklyDayConfig>>
  >(() => weeklySchedule?.weekdayOverrides || {});
  const [startDateKey, setStartDateKey] = useState<string>(
    () => enrollment?.startDateKey || toLocalDateKey(new Date())
  );
  const [statusMessage, setStatusMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (externalOpenTrigger > 0) {
      setIsOpen(true);
    }
  }, [externalOpenTrigger]);

  useEffect(() => {
    if (weeklySchedule?.selectedTrainingDays && weeklySchedule.selectedTrainingDays.length > 0) {
      setSelectedDays(weeklySchedule.selectedTrainingDays);
    }
    if (weeklySchedule?.weekdayOverrides) {
      setWeekdayOverrides(weeklySchedule.weekdayOverrides);
    }
  }, [weeklySchedule]);

  useEffect(() => {
    if (enrollment?.startDateKey) {
      setStartDateKey(enrollment.startDateKey);
    }
  }, [enrollment?.startDateKey]);

  const toggleDay = (dayKey: WeekdayKey) => {
    setSelectedDays((prev) => {
      const exists = prev.includes(dayKey);
      const next = exists ? prev.filter((d) => d !== dayKey) : [...prev, dayKey];
      // Ensure at least 1 training day remains active if user unchecks everything accidentally
      const finalDays = next.length > 0 ? next : [dayKey];

      setWeekdayOverrides((prevOverrides) => {
        const updated = { ...prevOverrides };
        if (exists) {
          updated[dayKey] = { activityType: "REST", title: `${WEEKDAY_LABELS[dayKey]}: Rest Day` };
        } else if (updated[dayKey]?.activityType === "REST") {
          updated[dayKey] = { activityType: "WORKOUT", title: `${WEEKDAY_LABELS[dayKey]}: Training` };
        }
        return updated;
      });

      return WEEKDAY_ORDER.filter((d) => finalDays.includes(d));
    });
  };

  const applyPreset = (days: WeekdayKey[]) => {
    setSelectedDays(days);
    const updatedOverrides: Partial<Record<WeekdayKey, MemberWeeklyDayConfig>> = {};
    for (const d of WEEKDAY_ORDER) {
      if (!days.includes(d)) {
        updatedOverrides[d] = { activityType: "REST", title: `${WEEKDAY_LABELS[d]}: Scheduled Rest` };
      } else if (weekdayOverrides[d]?.activityType && weekdayOverrides[d]?.activityType !== "REST") {
        updatedOverrides[d] = weekdayOverrides[d];
      }
    }
    setWeekdayOverrides(updatedOverrides);
  };

  const handleWeekdayActivityChange = (dayKey: WeekdayKey, activityType: ActivityType) => {
    setWeekdayOverrides((prev) => ({
      ...prev,
      [dayKey]: {
        ...(prev[dayKey] || {}),
        activityType
      }
    }));

    if (activityType === "REST" || activityType === "UNASSIGNED") {
      setSelectedDays((prev) => prev.filter((d) => d !== dayKey));
    } else {
      setSelectedDays((prev) =>
        prev.includes(dayKey) ? prev : WEEKDAY_ORDER.filter((d) => d === dayKey || prev.includes(d))
      );
    }
  };

  const handleSave = async () => {
    setStatusMessage(null);
    const res = await onSavePreferences({
      selectedTrainingDays: selectedDays,
      trainingDaysPerWeek: selectedDays.length,
      weekdayOverrides,
      startDateKey
    });
    if (res.ok) {
      setStatusMessage({
        type: "success",
        text: "Your custom training week is saved to Cloud Firestore."
      });
    } else {
      setStatusMessage({
        type: "error",
        text: res.error || "Could not save schedule. Please sign in and retry."
      });
    }
  };

  return (
    <div className="w-full rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#121216] text-[#171717] dark:text-white overflow-hidden shadow-sm">
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setIsOpen((v) => !v);
          }
        }}
        className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EAEAEA] dark:hover:bg-[#1E1E24] transition cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D4AF37]"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white dark:bg-black border border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-center shrink-0">
            <SlidersHorizontal className="w-4 h-4 text-[#8A6D12] dark:text-[#D4AF37]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white">
                My Training Week
              </span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#E53935]/15 text-[#C62828] dark:text-[#FF8A80] border border-[#E53935]/30">
                {selectedDays.length} Days/Wk
              </span>
            </div>
            <p className="text-[11px] text-[#555555] dark:text-neutral-400 truncate mt-0.5">
              {selectedDays.map((d) => WEEKDAY_SHORT_LABELS[d]).join(" • ")} — {programName}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <CloudSyncStatusBadge compact className="hidden sm:inline-flex" />
          {isOpen ? (
            <ChevronUp className="w-4 h-4 text-[#555555] dark:text-neutral-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#555555] dark:text-neutral-400" />
          )}
        </div>
      </div>

      {isOpen && (
        <div className="p-4 sm:p-5 space-y-5 border-t border-[#E5E5E5] dark:border-neutral-800">
          {/* Quick frequency presets */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-mono font-black uppercase tracking-widest text-[#8A6D12] dark:text-[#D4AF37]">
                Weekly Frequency Presets
              </span>
              <CloudSyncStatusBadge className="sm:hidden" />
            </div>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((preset) => {
                const isActive =
                  selectedDays.length === preset.days.length &&
                  preset.days.every((d) => selectedDays.includes(d));
                return (
                  <button
                    key={preset.count}
                    type="button"
                    onClick={() => applyPreset(preset.days)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold uppercase transition cursor-pointer ${
                      isActive
                        ? "bg-[#E53935] text-white border border-[#E53935]"
                        : "bg-[#F7F7F7] dark:bg-black text-[#333333] dark:text-neutral-300 border border-[#D4D4D4] dark:border-neutral-800 hover:border-[#171717] dark:hover:border-neutral-600"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Individual Mon-Sun toggles + activity selector */}
          <div className="space-y-2">
            <span className="text-[10px] font-mono font-black uppercase tracking-widest text-[#555555] dark:text-neutral-400 block">
              Pick Your Active Days &amp; Sunday Workout Option
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {WEEKDAY_ORDER.map((dayKey) => {
                const isActive = selectedDays.includes(dayKey);
                const overrideType = weekdayOverrides[dayKey]?.activityType;
                const currentActivity: ActivityType = overrideType
                  ? overrideType
                  : isActive
                  ? "WORKOUT"
                  : "REST";

                return (
                  <div
                    key={dayKey}
                    className={`p-2.5 rounded-xl border transition space-y-2 ${
                      isActive && currentActivity !== "REST" && currentActivity !== "UNASSIGNED"
                        ? "bg-amber-50/50 dark:bg-[#18181D] border-[#D4AF37]/60 dark:border-[#D4AF37]/50"
                        : "bg-[#F7F7F7] dark:bg-black border-[#E5E5E5] dark:border-neutral-800"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleDay(dayKey)}
                      className="w-full min-h-[28px] flex items-center justify-between text-left cursor-pointer"
                    >
                      <span className="text-xs font-black uppercase text-[#171717] dark:text-white">
                        {WEEKDAY_SHORT_LABELS[dayKey]}
                      </span>
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          isActive && currentActivity !== "REST" && currentActivity !== "UNASSIGNED"
                            ? "bg-emerald-500 dark:bg-emerald-400"
                            : "bg-neutral-300 dark:bg-neutral-700"
                        }`}
                      />
                    </button>

                    <select
                      value={currentActivity}
                      onChange={(e) => handleWeekdayActivityChange(dayKey, e.target.value as ActivityType)}
                      aria-label={`${WEEKDAY_LABELS[dayKey]} activity type`}
                      className="w-full min-h-[34px] rounded-lg bg-white dark:bg-[#0B0B0F] border border-[#D4D4D4] dark:border-neutral-800 text-[10px] font-mono font-bold text-[#171717] dark:text-neutral-200 px-1.5 py-1 focus:outline-none focus:border-[#E53935]"
                    >
                      {ACTIVITY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Enrollment start date & save action */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-3 border-t border-[#E5E5E5] dark:border-neutral-800">
            <div className="space-y-1">
              <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#8A6D12] dark:text-[#D4AF37]" />
                <span>Program Start Date (Anchors Week 1 Day 1)</span>
              </label>
              <input
                type="date"
                value={startDateKey}
                onChange={(e) => setStartDateKey(e.target.value)}
                className="min-h-[42px] px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#D4D4D4] dark:border-neutral-800 text-xs font-mono text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
              />
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#C62828] disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer shadow-lg"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{saving ? "Syncing..." : "Save Training Schedule"}</span>
            </button>
          </div>

          {statusMessage && (
            <div
              className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
                statusMessage.type === "success"
                  ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  : "bg-red-50 dark:bg-[#E53935]/10 border-[#E53935]/30 text-red-700 dark:text-[#FF8A80]"
              }`}
            >
              {statusMessage.type === "success" && <CheckCircle2 className="w-4 h-4 shrink-0" />}
              <span>{statusMessage.text}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
