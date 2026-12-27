import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useApp } from "../context/AppContext";
import { Bell, BellOff, CheckCircle2, Circle, Clock, Flame, Info, Sparkles, X, ChevronRight, Activity, Sliders } from "lucide-react";
import { dispatchMorningWorkoutEmailNotification } from "../utils/notificationScheduler";
import {
  getSavedReminderSchedule,
  getSavedMealReminderSchedule,
  checkAndTriggerScheduledReminder,
  checkAndTriggerScheduledMealReminder,
  checkAndTriggerSevenDayProgressReminder,
  cancelCompletedCategoryReminderForToday,
  NOTIFICATION_CLICK_NAV_EVENT,
  formatTime12Hour,
  REMINDER_SCHEDULE_EVENT,
  WorkoutReminderSchedule,
  TodayReminderContext,
  isPushNotificationSupported,
  getNotificationPermission,
  requestNotificationPermission,
  dispatchBrowserWorkoutNotification,
  PushPermissionStatus
} from "../utils/pushNotificationService";
import { isIOSDevice, isStandalonePWA, safeStorageGet, safeStorageSet } from "../utils/iosCompat";
import WorkoutReminderModal from "./WorkoutReminderModal";
import { createVisibilityAwareInterval } from "../utils/perfMonitor";
import { resolveNotificationTargetView } from "../services/fcmNotificationService";
import { hasPaidAccess } from "../utils/accessControl";
import {
  extractLocalDateKey,
  getLocalDateKey,
  getLocalDayOfWeek,
  getLocalTimeParts,
  getNextMealSlotForHour,
  resolveUserTimeZone,
  subscribeLocalMidnightRollover,
  useLocalDateKey
} from "../services/dateTimeService";
import { readCachedMealPlanLocal, readLocalNutritionEntries } from "../services/nutritionService";

const buildDefaultDailyTasks = (todayTitle?: string, isRestDay?: boolean) => [
  {
    id: "task-workout",
    text: isRestDay
      ? "Recovery day: light stretching & 10m walk"
      : todayTitle
      ? `Complete today's session: ${todayTitle}`
      : "Complete today's workout session",
    done: false,
    category: "Workout"
  },
  { id: "task-hydration", text: "Hydrate: Log at least 3.0L of pure water", done: false, category: "Hydration" },
  { id: "task-protein", text: "Log meal macros: Aim for 1.8g of protein per kg", done: false, category: "Nutrition" },
  { id: "task-weight", text: "Register morning weight in telemetry logs", done: false, category: "Tracking" },
];

export default function DailyNotificationController() {
  const { user, setView, activityLogs, vitalsLogs, programProgress, activeProgramId } = useApp();
  const resolvedTz = resolveUserTimeZone(user?.timeZone);
  const todayKey = useLocalDateKey(resolvedTz);

  // Automatically dispatch next-day workout notification email via Resend API on active workout days
  useEffect(() => {
    if (user?.email) {
      dispatchMorningWorkoutEmailNotification(user.email, user.displayName).catch(err => {
        console.warn("[NotificationController] Email dispatch check:", err);
      });
    }
  }, [user?.email, user?.displayName]);
  const [isOpen, setIsOpen] = useState(false);
  const [isReminderModalOpen, setIsReminderModalOpen] = useState(false);
  const [workoutSchedule, setWorkoutSchedule] = useState<WorkoutReminderSchedule>(() => getSavedReminderSchedule());
  const [permission, setPermission] = useState<PushPermissionStatus>(() => getNotificationPermission());
  const [reminderTime, setReminderTime] = useState(() => safeStorageGet("alexfit_reminder_time") || "08:00");
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => safeStorageGet("alexfit_notify_enabled") === "true");
  const [notificationNotice, setNotificationNotice] = useState<string | null>(null);

  // Sync workout schedule and native permission updates
  useEffect(() => {
    const handleScheduleUpdate = () => {
      setWorkoutSchedule(getSavedReminderSchedule());
      setPermission(getNotificationPermission());
    };
    window.addEventListener(REMINDER_SCHEDULE_EVENT, handleScheduleUpdate);
    return () => window.removeEventListener(REMINDER_SCHEDULE_EVENT, handleScheduleUpdate);
  }, []);

  // Listen for Notification click events to navigate directly to allowed view across PWA, Android, and iOS
  useEffect(() => {
    const navigateFromNotification = (url: string) => {
      const targetView = resolveNotificationTargetView(url, hasPaidAccess(user));
      setView(targetView);
    };

    const handleNav = (e: any) => {
      navigateFromNotification(e?.detail?.url || "");
    };

    const handleSWMessage = (event: MessageEvent) => {
      if (event.data?.type === "ALEXFIT_NOTIFICATION_CLICKED") {
        navigateFromNotification(event.data.url || "");
      }
    };

    window.addEventListener(NOTIFICATION_CLICK_NAV_EVENT, handleNav);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", handleSWMessage);
    }

    return () => {
      window.removeEventListener(NOTIFICATION_CLICK_NAV_EVENT, handleNav);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", handleSWMessage);
      }
    };
  }, [setView, user]);

  const buildTodayContext = useCallback((): TodayReminderContext => {
    const tz = resolveUserTimeZone(user?.timeZone);
    const currentKey = getLocalDateKey(Date.now(), tz);
    const nowParts = getLocalTimeParts(Date.now(), tz);
    const dow = getLocalDayOfWeek(Date.now(), tz);

    const workoutDoneToday = (activityLogs || []).some(
      (log) => extractLocalDateKey(log.date, tz) === currentKey
    );

    const progressEntries = Object.values(programProgress || {}).filter(
      (p: any) => p?.enrolled || p?.hasJoined || p?.enrolledByUser
    );
    const activeProg: any =
      (activeProgramId && programProgress?.[activeProgramId]) || progressEntries[0] || null;

    const currentDayNum = Number(activeProg?.currentDay) || 1;
    const isProgramRestDay = activeProg
      ? currentDayNum % 7 === 0
      : dow === 0;
    const todayWorkoutTitle = activeProg?.programTitle
      ? `${activeProg.programTitle} · Day ${currentDayNum}`
      : undefined;

    const uid = user?.uid || "";
    const localMeals = uid
      ? readLocalNutritionEntries(uid).filter(
          (entry) => entry.type === "food" && entry.date === currentKey
        )
      : [];
    const loggedMealSlotsToday = localMeals
      .map((m) => m.mealSlot)
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
    const caloriesLogged = localMeals.reduce((acc, m) => acc + (Number(m.calories) || 0), 0);
    const calorieGoal = Number(user?.nutritionProfile?.calorieTarget) || 0;
    const remainingCalories =
      calorieGoal > 0 ? Math.max(0, Math.round(calorieGoal - caloriesLogged)) : undefined;

    const suggestedMealSlot = getNextMealSlotForHour(nowParts.hour);
    const cachedPlan = uid ? readCachedMealPlanLocal(uid, currentKey) : null;
    const matchedDish =
      cachedPlan?.nextMealSuggestion?.slot?.toLowerCase() === suggestedMealSlot.toLowerCase()
        ? cachedPlan?.nextMealSuggestion?.dishName
        : cachedPlan?.meals?.find((m) => m.slot.toLowerCase() === suggestedMealSlot.toLowerCase())
            ?.dishName;

    return {
      timeZone: tz,
      workoutDoneToday,
      isRestDayToday: isProgramRestDay,
      todayWorkoutTitle,
      loggedMealSlotsToday,
      suggestedMealSlot,
      nextMealDishName: matchedDish,
      remainingCalories
    };
  }, [user?.timeZone, user?.uid, user?.nutritionProfile?.calorieTarget, activityLogs, programProgress, activeProgramId]);

  const activePlanSummary = useMemo(() => buildTodayContext(), [buildTodayContext]);

  // Cancel today's native workout/nutrition reminder slots immediately once completed
  useEffect(() => {
    if (activePlanSummary.workoutDoneToday) {
      void cancelCompletedCategoryReminderForToday("workout", resolvedTz);
    }
    if (
      activePlanSummary.suggestedMealSlot &&
      (activePlanSummary.loggedMealSlotsToday || []).some(
        (s) => s.toLowerCase() === activePlanSummary.suggestedMealSlot?.toLowerCase()
      )
    ) {
      void cancelCompletedCategoryReminderForToday("nutrition", resolvedTz);
    }
  }, [
    activePlanSummary.workoutDoneToday,
    activePlanSummary.suggestedMealSlot,
    activePlanSummary.loggedMealSlotsToday,
    resolvedTz
  ]);

  // Periodic check loop for scheduled workout & meal push notifications (runs every 30s when visible)
  useEffect(() => {
    const checkReminders = () => {
      const ctx = buildTodayContext();
      const schedule = getSavedReminderSchedule();
      void checkAndTriggerScheduledReminder(schedule, user?.displayName, ctx);
      const mealSchedule = getSavedMealReminderSchedule();
      void checkAndTriggerScheduledMealReminder(mealSchedule, user?.displayName, ctx);
    };

    const initialTimer = setTimeout(checkReminders, 2000);
    const stopInterval = createVisibilityAwareInterval(checkReminders, 30000, { runOnVisible: true });
    return () => {
      clearTimeout(initialTimer);
      stopInterval();
    };
  }, [user?.displayName, buildTodayContext]);

  // Periodic 7-day progress reminder check (reminds every 7 days about progress and effort)
  useEffect(() => {
    if (!user) return;
    const runSevenDayProgressCheck = () => {
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

      const recentWorkouts = (activityLogs || []).filter(l => new Date(l.date) >= sevenDaysAgo);
      const recentVitals = (vitalsLogs || []).filter(l => new Date(l.date) >= sevenDaysAgo);
      const waterCompliance = recentVitals.length > 0 
        ? Math.min(100, Math.round((recentVitals.reduce((acc, v) => acc + (v.hydrationGlasses || 0), 0) / (recentVitals.length * 8)) * 100))
        : 0;

      checkAndTriggerSevenDayProgressReminder(
        user.displayName || "Athlete",
        user.email,
        recentWorkouts.length,
        waterCompliance,
        false
      );
    };

    const timeout = setTimeout(runSevenDayProgressCheck, 5000);
    const stopInterval = createVisibilityAwareInterval(runSevenDayProgressCheck, 60 * 60 * 1000, { runOnVisible: true });
    return () => {
      clearTimeout(timeout);
      stopInterval();
    };
  }, [user, activityLogs, vitalsLogs]);
  
  // Track daily tasks list (resets at local midnight & app reopen, preserves prior logs in history)
  const [tasks, setTasks] = useState<{ id: string; text: string; done: boolean; category: string }[]>(() => {
    const saved = safeStorageGet("alexfit_daily_tasks_state");
    const initDateKey = getLocalDateKey(Date.now(), resolvedTz);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const lastSavedDate = safeStorageGet("alexfit_daily_tasks_date");
        if (lastSavedDate === initDateKey && Array.isArray(parsed)) {
          return parsed;
        }
      } catch (e) {}
    }
    return buildDefaultDailyTasks(activePlanSummary.todayWorkoutTitle, activePlanSummary.isRestDayToday);
  });

  // Reset daily tasks cleanly on local midnight rollover or app reopen on a new calendar date
  useEffect(() => {
    const lastSavedDate = safeStorageGet("alexfit_daily_tasks_date");
    if (lastSavedDate !== todayKey) {
      const fresh = buildDefaultDailyTasks(activePlanSummary.todayWorkoutTitle, activePlanSummary.isRestDayToday);
      setTasks(fresh);
      safeStorageSet("alexfit_daily_tasks_state", JSON.stringify(fresh));
      safeStorageSet("alexfit_daily_tasks_date", todayKey);
    }

    return subscribeLocalMidnightRollover(
      () => resolvedTz,
      (detail) => {
        const fresh = buildDefaultDailyTasks(activePlanSummary.todayWorkoutTitle, activePlanSummary.isRestDayToday);
        setTasks(fresh);
        safeStorageSet("alexfit_daily_tasks_state", JSON.stringify(fresh));
        safeStorageSet("alexfit_daily_tasks_date", detail.currentDateKey);
      }
    );
  }, [todayKey, resolvedTz, activePlanSummary.todayWorkoutTitle, activePlanSummary.isRestDayToday]);

  // Persist tasks and today's local date key
  useEffect(() => {
    safeStorageSet("alexfit_daily_tasks_state", JSON.stringify(tasks));
    safeStorageSet("alexfit_daily_tasks_date", todayKey);
  }, [tasks, todayKey]);

  // Sync notification permission status
  useEffect(() => {
    if (isPushNotificationSupported()) {
      setPermission(getNotificationPermission());
    }
  }, []);

  // Request browser/native notification permission
  const requestPermission = async () => {
    setNotificationNotice(null);
    if (!isPushNotificationSupported()) {
      setNotificationNotice(
        isIOSDevice() && !isStandalonePWA()
          ? "On iPhone/iPad: tap Share -> Add to Home Screen (iOS 16.4+) to enable push notifications, or keep email reminders active."
          : "This browser does not support desktop push notifications."
      );
      return;
    }

    try {
      const result = await requestNotificationPermission();
      setPermission(result);
      if (result === "granted") {
        safeStorageSet("alexfit_notify_enabled", "true");
        setNotificationsEnabled(true);
        void dispatchBrowserWorkoutNotification({
          title: "Notifications Enabled!",
          body: "Excellent choice. AlexFitnessHub will keep you fully calibrated."
        });
      } else {
        safeStorageSet("alexfit_notify_enabled", "false");
        setNotificationsEnabled(false);
      }
    } catch (err) {
      console.error("Error requesting notification permission", err);
    }
  };

  // Turn off notifications
  const disableNotifications = () => {
    safeStorageSet("alexfit_notify_enabled", "false");
    setNotificationsEnabled(false);
  };

  // Helper to trigger browser or native notification
  const triggerLocalNotification = (title: string, body: string) => {
    if (isPushNotificationSupported() && getNotificationPermission() === "granted" && notificationsEnabled) {
      void dispatchBrowserWorkoutNotification({ title, body });
    }
  };

  // Trigger test notification
  const handleTestNotification = () => {
    if (!isPushNotificationSupported() || getNotificationPermission() !== "granted") {
      requestPermission();
      return;
    }
    triggerLocalNotification(
      "AlexFitnessHub Calibration",
      `Today's focus: Sculpt your divisions, hydrate, and maintain premium consistency!`
    );
  };

  // Handle task check/uncheck
  const toggleTask = (id: string) => {
    setTasks(prev =>
      prev.map(t => {
        if (t.id === id) {
          const newDone = !t.done;
          if (newDone) {
            // Trigger browser notification encouragement
            triggerLocalNotification(
              "Task Cleared! 🔥",
              `You completed: "${t.text}". Keep executing the program!`
            );
          }
          return { ...t, done: newDone };
        }
        return t;
      })
    );
  };

  // Time-based periodic check using resolved local timezone; skips completed items
  useEffect(() => {
    const stopInterval = createVisibilityAwareInterval(() => {
      const nowParts = getLocalTimeParts(Date.now(), resolvedTz);
      const currentHrMin = `${String(nowParts.hour).padStart(2, "0")}:${String(nowParts.minute).padStart(2, "0")}`;

      if (currentHrMin === reminderTime && notificationsEnabled) {
        const dedupeKey = `alexfit_checklist_notif_${nowParts.dateKey}_${currentHrMin}`;
        if (safeStorageGet(dedupeKey) === "1") return;

        const remainingTasks = tasks.filter(
          (t) => !t.done && !(t.id === "task-workout" && activePlanSummary.workoutDoneToday)
        ).length;
        if (remainingTasks > 0) {
          safeStorageSet(dedupeKey, "1");
          triggerLocalNotification(
            "AlexFitnessHub: Daily Reminder! ⏰",
            `You have ${remainingTasks} active training items left for today. Keep the streak alive!`
          );
        }
      }
    }, 60000);

    return () => stopInterval();
  }, [reminderTime, notificationsEnabled, tasks, resolvedTz, activePlanSummary.workoutDoneToday]);

  // Handle reminder time change
  const handleTimeChange = (time: string) => {
    setReminderTime(time);
    safeStorageSet("alexfit_reminder_time", time);
  };

  // Calculate percentage done
  const doneCount = tasks.filter(t => t.done).length;
  const progressPercent = Math.round((doneCount / tasks.length) * 100);

  // If user is not logged in, do not render notifications controls
  if (!user) return null;

  return (
    <>
      {/* Floating Bell Trigger bottom-right removed as requested */}

      {/* Slide-over Reminders Panel */}
      {isOpen && (
        <div className="fixed inset-0 z-[115] flex justify-end bg-black/80 backdrop-blur-md">
          <div 
            className="absolute inset-0 cursor-pointer" 
            onClick={() => setIsOpen(false)} 
          />
          <div className="relative w-full max-w-md h-full bg-white dark:bg-[#121216] text-[#171717] dark:text-neutral-100 shadow-2xl p-6 overflow-y-auto flex flex-col justify-between border-l border-[#E5E5E5] dark:border-neutral-800 animate-slide-left">
            
            {/* Header */}
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-[#E5E5E5] dark:border-neutral-800">
                <div className="flex items-center gap-2">
                  <Activity className="w-5 h-5 text-[#E53935]" />
                  <h3 className="font-sans font-black text-lg text-[#171717] dark:text-white uppercase tracking-tight">
                    Daily Calibration Desk
                  </h3>
                </div>
                <button
                  onClick={() => setIsOpen(false)}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center p-1.5 rounded-xl hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Progress Panel */}
              <div className="my-5 p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                <div className="flex justify-between items-center mb-1.5">
                  <span className="text-[10px] font-mono font-black text-[#555555] dark:text-neutral-400 uppercase tracking-wider">
                    COMPLETION PROGRESS
                  </span>
                  <span className="text-xs font-mono font-extrabold tabular-nums text-[#E53935]">
                    {progressPercent}%
                  </span>
                </div>
                <div className="w-full bg-neutral-200 dark:bg-neutral-800 h-2 rounded-full overflow-hidden">
                  <div 
                    className="bg-[#E53935] h-full transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <p className="text-[10px] text-[#555555] dark:text-neutral-400 mt-2 font-medium">
                  {doneCount === tasks.length 
                    ? "⭐ Absolute consistency achieved! All metrics locked." 
                    : `You have ${tasks.length - doneCount} protocols remaining to secure perfect execution today.`}
                </p>
              </div>

              {/* Native System Notifications Toggle Card */}
              <div className="p-4 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] space-y-3 mb-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#8A6D12] dark:text-[#F4D06F]" />
                    <span className="text-[10px] font-mono font-black text-[#171717] dark:text-white uppercase tracking-wider">
                      SYSTEM COMPLIANCE REMINDERS
                    </span>
                  </div>
                  {notificationsEnabled && permission === "granted" ? (
                    <span className="px-2 py-0.5 rounded text-[8px] font-mono font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 uppercase border border-emerald-500/30">
                      ACTIVE
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded text-[8px] font-mono font-bold bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-[#555555] dark:text-neutral-400 uppercase">
                      OFFLINE
                    </span>
                  )}
                </div>

                <p className="text-[11px] text-[#555555] dark:text-neutral-400 leading-relaxed font-sans font-medium">
                  Receive actual native browser notifications on your mobile or PC device so you never lose physical training consistency.
                </p>

                <div className="flex flex-wrap gap-2 pt-1.5">
                  {notificationsEnabled && permission === "granted" ? (
                    <button
                      onClick={disableNotifications}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 text-[10px] font-mono font-bold text-[#333333] dark:text-neutral-300 flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <BellOff className="w-3.5 h-3.5" /> Disable Reminders
                    </button>
                  ) : (
                    <button
                      onClick={requestPermission}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#E53935] hover:bg-[#C62828] text-white text-[10px] font-mono font-black uppercase tracking-wider flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Bell className="w-3.5 h-3.5" /> Permit Browser Alerts
                    </button>
                  )}

                  <button
                    onClick={handleTestNotification}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-white dark:bg-[#121216] border border-dashed border-[#D4D4D4] dark:border-neutral-700 hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 text-[10px] font-mono font-bold text-[#171717] dark:text-neutral-200 transition-colors cursor-pointer"
                  >
                    🚀 Trigger Test
                  </button>
                </div>

                {notificationNotice && (
                  <p className="text-[11px] font-semibold text-red-700 dark:text-red-200 bg-red-50 dark:bg-red-950/60 border border-[#E53935]/40 rounded-lg px-2.5 py-1.5">
                    {notificationNotice}
                  </p>
                )}

                {/* Reminder Schedule time */}
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E5E5E5] dark:border-neutral-800">
                  <div className="flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-[#555555] dark:text-neutral-400" />
                    <span className="text-[11px] font-semibold text-[#333333] dark:text-neutral-300">Daily Push Reminder:</span>
                    <span className="text-[11px] font-mono font-bold tabular-nums text-[#8A6D12] dark:text-[#F4D06F]">
                      {formatTime12Hour(workoutSchedule.scheduledTime)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsReminderModalOpen(true)}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#121216] hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[#171717] dark:text-neutral-200 text-[10px] font-mono font-bold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Sliders className="w-3 h-3 text-[#E53935]" />
                    <span>Configure</span>
                  </button>
                </div>
              </div>

              {/* Tasks Checklist */}
              <div className="space-y-3">
                <h4 className="text-[10px] font-mono font-black text-[#555555] dark:text-neutral-400 uppercase tracking-widest block pl-1">
                  WHAT TO DO TODAY
                </h4>

                <div className="space-y-2">
                  {tasks.map(t => (
                    <div 
                      key={t.id}
                      onClick={() => toggleTask(t.id)}
                      className={`p-3 rounded-xl border transition-all duration-200 cursor-pointer text-left flex items-start gap-3 ${
                        t.done 
                          ? "bg-[#F7F7F7]/60 dark:bg-[#18181D]/50 border-[#E5E5E5]/60 dark:border-neutral-800/60 opacity-60" 
                          : "bg-[#F7F7F7] dark:bg-[#18181D] border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]"
                      }`}
                    >
                      <button className="shrink-0 mt-0.5 text-[#555555] dark:text-neutral-400 hover:text-[#E53935] transition-colors focus:outline-none">
                        {t.done ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 fill-emerald-500/10" />
                        ) : (
                          <Circle className="w-4 h-4" />
                        )}
                      </button>
                      <div className="space-y-0.5">
                        <span className="text-[8px] font-mono font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#555555] dark:text-neutral-400">
                          {t.category}
                        </span>
                        <p className={`text-[11px] font-sans font-medium text-[#171717] dark:text-neutral-200 leading-snug ${t.done ? "line-through text-[#737373] dark:text-neutral-500" : ""}`}>
                          {t.text}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

            </div>

            {/* Footer Guidance */}
            <div className="pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 text-[10px] text-[#555555] dark:text-neutral-400 flex items-start gap-1.5">
              <Info className="w-4 h-4 text-[#E53935] shrink-0" />
              <p className="leading-snug">
                These telemetry markers auto-reset daily. Keep browser active to trigger system notifications accurately.
              </p>
            </div>

          </div>
        </div>
      )}

      {/* Standalone Workout Reminder Modal */}
      <WorkoutReminderModal
        isOpen={isReminderModalOpen}
        onClose={() => setIsReminderModalOpen(false)}
      />
    </>
  );
}
