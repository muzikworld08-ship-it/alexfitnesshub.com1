import React, { useState, useEffect } from "react";
import {
  Bell,
  Clock,
  Calendar,
  ShieldCheck,
  AlertCircle,
  Zap,
  Sliders,
  Check
} from "lucide-react";
import {
  WorkoutReminderSchedule,
  getSavedReminderSchedule,
  saveReminderSchedule,
  getNotificationPermission,
  requestNotificationPermission,
  sendTestWorkoutReminder,
  formatTime12Hour,
  getNextScheduledReminderInfo,
  REMINDER_SCHEDULE_EVENT,
  PushPermissionStatus
} from "../utils/pushNotificationService";
import WorkoutReminderModal from "./WorkoutReminderModal";
import { useApp } from "../context/AppContext";
import { isIOSDevice, isStandalonePWA } from "../utils/iosCompat";

interface WorkoutReminderCardProps {
  className?: string;
  variant?: "full" | "compact";
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function WorkoutReminderCard({
  className = "",
  variant = "full"
}: WorkoutReminderCardProps) {
  const { user } = useApp();
  const [schedule, setSchedule] = useState<WorkoutReminderSchedule>(() => getSavedReminderSchedule());
  const [permission, setPermission] = useState<PushPermissionStatus>(() => getNotificationPermission());
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testNotice, setTestNotice] = useState<string | null>(null);

  useEffect(() => {
    const handleUpdate = () => {
      setSchedule(getSavedReminderSchedule());
      setPermission(getNotificationPermission());
    };

    window.addEventListener(REMINDER_SCHEDULE_EVENT, handleUpdate);
    window.addEventListener("focus", handleUpdate);
    return () => {
      window.removeEventListener(REMINDER_SCHEDULE_EVENT, handleUpdate);
      window.removeEventListener("focus", handleUpdate);
    };
  }, []);

  const handleToggle = async () => {
    if (!schedule.enabled && permission !== "granted") {
      const newPerm = await requestNotificationPermission();
      setPermission(newPerm);
      if (newPerm !== "granted") {
        setIsModalOpen(true);
        return;
      }
    }

    const updated = { ...schedule, enabled: !schedule.enabled };
    setSchedule(updated);
    saveReminderSchedule(updated, user?.uid);
  };

  const handleTimeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const updated = { ...schedule, scheduledTime: e.target.value || "08:00" };
    setSchedule(updated);
    saveReminderSchedule(updated, user?.uid);
  };

  const handleDayToggle = (dayIndex: number) => {
    let newDays = [...schedule.activeDays];
    if (newDays.includes(dayIndex)) {
      if (newDays.length > 1) {
        newDays = newDays.filter((d) => d !== dayIndex);
      }
    } else {
      newDays.push(dayIndex);
      newDays.sort((a, b) => a - b);
    }
    const updated = { ...schedule, activeDays: newDays };
    setSchedule(updated);
    saveReminderSchedule(updated, user?.uid);
  };

  const handleTest = async () => {
    setIsTesting(true);
    setTestNotice(null);
    try {
      const res = await sendTestWorkoutReminder(schedule, user?.displayName);
      setTestNotice(res.message);
      if (res.success) {
        setPermission(getNotificationPermission());
      }
    } catch (e: any) {
      setTestNotice(e?.message || "Failed to trigger alert");
    } finally {
      setIsTesting(false);
      setTimeout(() => setTestNotice(null), 4000);
    }
  };

  const nextOccurrence = getNextScheduledReminderInfo(schedule);

  if (variant === "compact") {
    return (
      <>
        <div className={`p-4 bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-2xl shadow-xs ${className}`}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#E10600]/10 dark:bg-[#E10600]/15 text-[#E10600] border border-[#E10600]/30 flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-black uppercase text-[#171717] dark:text-white">Workout Reminder</p>
                <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] font-mono">
                  {formatTime12Hour(schedule.scheduledTime)} ({schedule.enabled ? "Active" : "Paused"})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="px-3 py-1.5 bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white text-xs font-bold rounded-xl transition cursor-pointer"
            >
              Configure
            </button>
          </div>
        </div>
        <WorkoutReminderModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
      </>
    );
  }

  return (
    <>
      <div className={`bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-xs space-y-5 ${className}`}>
        
        {/* Card Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E5E5] dark:border-[#303030]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#E10600]/10 dark:bg-[#E10600]/15 text-[#E10600] border border-[#E10600]/30 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black uppercase tracking-tight text-[#171717] dark:text-white">
                  Scheduled Workout Push Reminders
                </h3>
                {schedule.enabled && permission === "granted" && (
                  <span className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10px] font-mono font-black uppercase px-2 py-0.5 rounded-full">
                    Active
                  </span>
                )}
              </div>
              <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-0.5">
                Native browser alerts sent at your chosen training times.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="p-2 text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white rounded-xl hover:bg-[#F7F7F7] dark:hover:bg-[#141414] transition cursor-pointer"
              title="Advanced Settings"
            >
              <Sliders className="w-4 h-4" />
            </button>

            {/* Toggle Switch */}
            <button
              type="button"
              onClick={handleToggle}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
                schedule.enabled ? "bg-[#E10600]" : "bg-neutral-300 dark:bg-neutral-700"
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                  schedule.enabled ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>
        </div>

        {/* Permission Warning / Prompt if Needed */}
        {permission === "unsupported" && schedule.enabled ? (
          <div className="p-3.5 bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-500/30 rounded-2xl flex items-center gap-3 text-sky-900 dark:text-sky-200 text-xs">
            <AlertCircle className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <span>
              {isIOSDevice() && !isStandalonePWA()
                ? "Add AFH to your iPhone Home Screen in Safari for push alerts. Email reminders are active."
                : "Browser push alerts unavailable here; email workout reminders remain active."}
            </span>
          </div>
        ) : permission !== "granted" && schedule.enabled && (
          <div className="p-3.5 bg-amber-50 dark:bg-[#D4AF37]/10 border border-amber-300 dark:border-[#D4AF37]/30 rounded-2xl flex items-center justify-between gap-3 text-[#171717] dark:text-neutral-200 text-xs">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#B58F1D] dark:text-[#F4D06F] shrink-0" />
              <span>Browser permission required to show notifications.</span>
            </div>
            <button
              type="button"
              onClick={async () => {
                const res = await requestNotificationPermission();
                setPermission(res);
              }}
              className="px-3 py-1 bg-[#E10600] hover:bg-[#B80500] text-white font-bold rounded-lg text-xs cursor-pointer shrink-0"
            >
              Allow
            </button>
          </div>
        )}

        {/* Inline Schedule Controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Time Picker */}
          <div className="p-4 bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] rounded-2xl space-y-2">
            <label className="text-[11px] font-mono font-black uppercase text-[#666666] dark:text-[#BDBDBD] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#E10600]" />
              <span>Scheduled Daily Time</span>
            </label>
            <div className="flex items-center gap-3">
              <input
                type="time"
                value={schedule.scheduledTime}
                onChange={handleTimeChange}
                className="px-3 py-2 bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-xl text-sm font-mono font-bold text-[#171717] dark:text-white focus:outline-hidden focus:border-[#E10600] w-36"
              />
              <span className="text-xs font-mono font-bold text-[#B58F1D] dark:text-[#F4D06F] bg-white dark:bg-[#1C1C1C] px-2.5 py-1.5 rounded-xl border border-[#E5E5E5] dark:border-[#303030]">
                {formatTime12Hour(schedule.scheduledTime)}
              </span>
            </div>
          </div>

          {/* Active Days */}
          <div className="p-4 bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] rounded-2xl space-y-2">
            <label className="text-[11px] font-mono font-black uppercase text-[#666666] dark:text-[#BDBDBD] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#E10600]" />
              <span>Workout Days</span>
            </label>
            <div className="flex flex-wrap gap-1">
              {DAYS.map((name, i) => {
                const active = schedule.activeDays.includes(i);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => handleDayToggle(i)}
                    className={`px-2 py-1 text-[11px] font-bold rounded-lg transition cursor-pointer ${
                      active
                        ? "bg-[#E10600] text-white"
                        : "bg-white dark:bg-[#1C1C1C] text-[#666666] dark:text-[#BDBDBD] border border-[#E5E5E5] dark:border-[#303030] hover:text-[#171717] dark:hover:text-white"
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Next Occurrence & Test Alert Bar */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] rounded-2xl text-xs">
          <div className="flex items-center gap-2 text-[#666666] dark:text-[#BDBDBD] flex-wrap">
            <Clock className="w-4 h-4 text-[#E10600] shrink-0" />
            <span>
              <strong className="text-[#171717] dark:text-white">Next alert:</strong> {nextOccurrence.displaySummary}
            </span>
            {nextOccurrence.timeRemaining && (
              <span className="font-mono text-[#B58F1D] dark:text-[#F4D06F] font-bold bg-white dark:bg-[#1C1C1C] px-2 py-0.5 rounded-md border border-[#E5E5E5] dark:border-[#303030] text-[11px]">
                {nextOccurrence.timeRemaining}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleTest}
            disabled={isTesting}
            className="text-xs font-bold text-[#171717] dark:text-white hover:text-[#E10600] dark:hover:text-[#F4D06F] bg-white dark:bg-[#1C1C1C] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-[#303030] px-3 py-1.5 rounded-xl transition cursor-pointer flex items-center gap-1.5 shrink-0 shadow-2xs"
          >
            <Zap className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>{isTesting ? "Testing..." : "Test Push Alert"}</span>
          </button>
        </div>

        {testNotice && (
          <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-500/30 animate-fade-in">
            {testNotice}
          </p>
        )}
      </div>

      <WorkoutReminderModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </>
  );
}
