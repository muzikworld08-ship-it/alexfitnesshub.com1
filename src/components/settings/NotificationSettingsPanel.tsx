import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bell,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Globe,
  Loader2,
  Moon,
  Send,
  Smartphone,
  Volume2,
  VolumeX
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import {
  detectLocalTimezone,
  disableWebPushForUser,
  enableWebPushForUser,
  getDefaultNotificationSettings,
  getPushPermissionStatus,
  loadNotificationSettings,
  needsIOSHomeScreenForPush,
  PushPermissionState,
  saveNotificationSettings,
  sendSelfTestPush,
  UserNotificationSettings
} from "../../services/fcmNotificationService";
import {
  BRANDED_NOTIFICATION_CATEGORIES,
  buildDefaultCategorySchedules,
  CategoryReminderSchedule,
  NotificationCategoryKey,
  NotificationFrequency
} from "../../constants/notificationBranding";
import { detectNotificationEnvironment } from "../../utils/notificationEnvironment";
import {
  dispatchBrowserWorkoutNotification,
  getNotificationPermission,
  requestNotificationPermission,
  resyncRemindersForTimeZoneChange,
  saveMealReminderSchedule,
  syncNativeCategoryReminders
} from "../../utils/pushNotificationService";
import { hasPaidAccess } from "../../utils/accessControl";
import { setStoredTimeZone } from "../../utils/timezone";

const COMMON_TIMEZONES = [
  "UTC",
  "Africa/Lagos",
  "Africa/Accra",
  "Africa/Nairobi",
  "Africa/Johannesburg",
  "Africa/Cairo",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "America/Sao_Paulo",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney"
];

const ORDERED_CATEGORIES: NotificationCategoryKey[] = [
  "hydration",
  "workout",
  "nutrition",
  "cardio",
  "dailyHabit",
  "challenge",
  "progress"
];

const WEEKDAY_CHIPS = [
  { id: 0, label: "S" },
  { id: 1, label: "M" },
  { id: 2, label: "T" },
  { id: 3, label: "W" },
  { id: 4, label: "T" },
  { id: 5, label: "F" },
  { id: 6, label: "S" }
];

export default function NotificationSettingsPanel() {
  const { user } = useApp();
  const uid = user?.uid || "";

  const envReport = useMemo(() => detectNotificationEnvironment(), []);
  const [settings, setSettings] = useState<UserNotificationSettings>(() =>
    getDefaultNotificationSettings(uid)
  );
  const [loading, setLoading] = useState(Boolean(uid));
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<"ok" | "warn" | "err">("ok");
  const [permissionState, setPermissionState] = useState<PushPermissionState>(() =>
    getPushPermissionStatus()
  );
  const [nativePerm, setNativePerm] = useState<string>(() =>
    envReport.isCapacitor ? getNotificationPermission() : "default"
  );
  const [expandedCat, setExpandedCat] = useState<NotificationCategoryKey | null>(null);

  useEffect(() => {
    setPermissionState(getPushPermissionStatus());
    if (envReport.isCapacitor) {
      setNativePerm(getNotificationPermission());
    }
  }, [envReport.isCapacitor]);

  useEffect(() => {
    if (!uid) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    loadNotificationSettings(uid)
      .then((loaded) => {
        if (active) setSettings(loaded);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [uid]);

  const timezoneOptions = useMemo(() => {
    const detected = detectLocalTimezone();
    const set = new Set<string>([detected, settings.timezone, ...COMMON_TIMEZONES].filter(Boolean));
    return Array.from(set).sort();
  }, [settings.timezone]);

  if (!uid) return null;

  const defaultSchedules = useMemo(() => buildDefaultCategorySchedules(), []);
  const schedulesMap = settings.categorySchedules || defaultSchedules;

  const getCategoryEnabled = (key: NotificationCategoryKey): boolean => {
    if (key === "dailyHabit") {
      return (settings.categories.dailyHabit ?? settings.categories.motivation) !== false;
    }
    return settings.categories[key] !== false;
  };

  const getCategorySchedule = (key: NotificationCategoryKey): CategoryReminderSchedule => {
    return schedulesMap[key] || defaultSchedules[key];
  };

  const updateCategorySchedule = (
    key: NotificationCategoryKey,
    patch: Partial<CategoryReminderSchedule>
  ) => {
    setSettings((prev) => {
      const current = prev.categorySchedules?.[key] || defaultSchedules[key];
      const nextSchedule: CategoryReminderSchedule = { ...current, ...patch };
      const nextCats = {
        ...prev.categories,
        [key]: nextSchedule.enabled,
        ...(key === "dailyHabit" ? { motivation: nextSchedule.enabled } : {})
      };
      return {
        ...prev,
        categories: nextCats,
        categorySchedules: {
          ...prev.categorySchedules,
          [key]: nextSchedule
        }
      };
    });
  };

  const toggleCategory = (key: NotificationCategoryKey) => {
    const nextEnabled = !getCategoryEnabled(key);
    updateCategorySchedule(key, { enabled: nextEnabled });
  };

  const handleTogglePush = async () => {
    setStatusMsg(null);
    if (envReport.isCapacitor) {
      setSaving(true);
      if (!settings.pushEnabled) {
        const res = await requestNotificationPermission();
        setNativePerm(res);
        if (res === "granted") {
          const next: UserNotificationSettings = {
            ...settings,
            pushEnabled: true,
            enabled: true
          };
          setSettings(next);
          await saveNotificationSettings(next);
          await syncNativeCategoryReminders(true, schedulesMap, hasPaidAccess(user));
          const fcmRes = await enableWebPushForUser(uid);
          if (fcmRes.ok === true) {
            setStatusTone("ok");
            setStatusMsg("Native reminders & remote push notifications turned on.");
          } else {
            setStatusTone("warn");
            setStatusMsg(
              `On-device reminders turned on. ${"message" in fcmRes ? fcmRes.message : ""}`.trim()
            );
          }
        } else {
          setStatusTone("err");
          setStatusMsg("Notification permission was denied in OS settings.");
        }
      } else {
        const next: UserNotificationSettings = {
          ...settings,
          pushEnabled: false,
          enabled: false
        };
        setSettings(next);
        await disableWebPushForUser(uid);
        await saveNotificationSettings(next);
        await syncNativeCategoryReminders(false, schedulesMap, hasPaidAccess(user));
        setStatusTone("ok");
        setStatusMsg("Native reminders & push notifications paused.");
      }
      setSaving(false);
      return;
    }

    if (!settings.pushEnabled) {
      if (needsIOSHomeScreenForPush()) {
        window.dispatchEvent(new CustomEvent("afh:open-install-sheet"));
        setStatusTone("warn");
        setStatusMsg(
          "Add ALEXFITNESSHUB to your Home Screen first, then open it to enable iPhone push reminders."
        );
        setPermissionState(getPushPermissionStatus());
        return;
      }

      setSaving(true);
      const res = await enableWebPushForUser(uid);
      setPermissionState(getPushPermissionStatus());
      if (res.ok === true) {
        const next: UserNotificationSettings = {
          ...settings,
          pushEnabled: true,
          enabled: true
        };
        setSettings(next);
        await saveNotificationSettings(next);
        setStatusTone("ok");
        setStatusMsg("Push reminders turned on for this device.");
      } else if ("reason" in res) {
        setStatusTone(
          res.reason === "missing_vapid" ||
            res.reason === "needs_ios_install" ||
            res.reason === "native_bridge_missing"
            ? "warn"
            : "err"
        );
        setStatusMsg(res.message);
        if (res.reason === "needs_ios_install") {
          window.dispatchEvent(new CustomEvent("afh:open-install-sheet"));
        }
      }
      setSaving(false);
    } else {
      setSaving(true);
      const next: UserNotificationSettings = {
        ...settings,
        pushEnabled: false,
        enabled: false
      };
      setSettings(next);
      await disableWebPushForUser(uid);
      await saveNotificationSettings(next);
      setStatusTone("ok");
      setStatusMsg("Push reminders turned off for this device.");
      setSaving(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setSavedOk(false);
    setStoredTimeZone(settings.timezone);
    const nutritionCat = settings.categorySchedules?.nutrition;
    if (nutritionCat) {
      saveMealReminderSchedule({
        enabled: Boolean(settings.pushEnabled && nutritionCat.enabled),
        scheduledTime: nutritionCat.time || "12:30",
        activeDays: Array.isArray(nutritionCat.days) && nutritionCat.days.length > 0 ? nutritionCat.days : [0, 1, 2, 3, 4, 5, 6],
        soundEnabled: nutritionCat.soundEnabled !== false && settings.soundEnabled !== false
      });
    }
    await resyncRemindersForTimeZoneChange(settings.timezone);
    const ok = await saveNotificationSettings(settings);
    if (ok && envReport.isCapacitor) {
      await syncNativeCategoryReminders(
        Boolean(settings.pushEnabled),
        settings.categorySchedules || defaultSchedules,
        hasPaidAccess(user)
      );
    }
    setSaving(false);
    if (ok) {
      setSavedOk(true);
      setStatusTone("ok");
      setStatusMsg("Notification preferences saved.");
      setTimeout(() => setSavedOk(false), 2500);
    } else {
      setStatusTone("err");
      setStatusMsg("Could not save preferences. Check your connection.");
    }
  };

  const handleSendTest = async () => {
    setTesting(true);
    setStatusMsg(null);
    if (envReport.isCapacitor) {
      const ok = await dispatchBrowserWorkoutNotification({
        title: BRANDED_NOTIFICATION_CATEGORIES.workout.title,
        body: BRANDED_NOTIFICATION_CATEGORIES.workout.body,
        playSound: settings.soundEnabled !== false,
        data: {
          url: hasPaidAccess(user) ? "/challenges" : "/free-workout",
          category: "workout"
        }
      });
      setTesting(false);
      if (ok) {
        setStatusTone("ok");
        setStatusMsg("Test notification scheduled on this device.");
      } else {
        setStatusTone("err");
        setStatusMsg("Enable notification permission on this device first.");
      }
      return;
    }

    const res = await sendSelfTestPush();
    setTesting(false);
    if (res.ok) {
      setStatusTone("ok");
      setStatusMsg(
        `Test sent (${res.delivered ?? 0} delivered${res.failed ? `, ${res.failed} failed` : ""}).`
      );
    } else {
      setStatusTone("warn");
      setStatusMsg(res.error || "Could not send test notification yet.");
    }
  };

  const updateQuietHours = (field: "start" | "end", value: string) => {
    setSettings((prev) => ({
      ...prev,
      quietHours: {
        ...prev.quietHours,
        [field]: value
      },
      quietHoursStart: field === "start" ? value : prev.quietHours.start,
      quietHoursEnd: field === "end" ? value : prev.quietHours.end
    }));
  };

  const effectivePermission = envReport.isCapacitor ? nativePerm : permissionState;
  const iosNeedsInstall = envReport.environment === "ios_safari_tab";
  const isDenied = effectivePermission === "denied";
  const isPermissionGranted = effectivePermission === "granted";

  const permissionBadge =
    isPermissionGranted
      ? {
          label: "Allowed",
          cls: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/35"
        }
      : isDenied
        ? {
            label: "Blocked",
            cls: "bg-red-500/12 text-[#B71C1C] dark:text-red-300 border-red-500/35"
          }
        : iosNeedsInstall
          ? {
              label: "Install app first",
              cls: "bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/35"
            }
          : effectivePermission === "unsupported"
            ? {
                label: "Not supported",
                cls: "bg-[var(--surface-2)] dark:bg-white/[0.06] text-[var(--text-muted)] dark:text-neutral-300 border-[var(--border)] dark:border-white/12"
              }
            : envReport.isCapacitor && !envReport.nativeRemotePushSupported
              ? {
                  label: "Local OS Ready",
                  cls: "bg-sky-500/12 text-sky-800 dark:text-sky-300 border-sky-500/35"
                }
              : {
                  label: "Not enabled",
                  cls: "bg-[var(--surface-2)] dark:bg-white/[0.06] text-[var(--text-muted)] dark:text-neutral-300 border-[var(--border)] dark:border-white/12"
                };

  const applyFrequencyPreset = (key: NotificationCategoryKey, freq: NotificationFrequency) => {
    let days = getCategorySchedule(key).days;
    if (freq === "daily") days = [0, 1, 2, 3, 4, 5, 6];
    else if (freq === "weekdays") days = [1, 2, 3, 4, 5];
    else if (freq === "weekends") days = [0, 6];
    else if (freq === "weekly") days = [0];
    updateCategorySchedule(key, { frequency: freq, days });
  };

  return (
    <section
      aria-labelledby="settings-push-heading"
      className="bg-[var(--surface)] dark:bg-[#1C1C1C] border border-[var(--border)] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border)] dark:border-[#303030]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#D50000]/10 dark:bg-[#E10600]/10 border border-[#D50000]/25 dark:border-[#E10600]/25 text-[#D50000] dark:text-[#E10600] flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                id="settings-push-heading"
                className="text-base sm:text-lg font-black uppercase tracking-tight text-[var(--text)] dark:text-white"
              >
                Notifications
              </h2>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${permissionBadge.cls}`}
              >
                {permissionBadge.label}
              </span>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full border border-[var(--border)] dark:border-white/15 bg-[var(--surface-2)] dark:bg-white/[0.05] text-[var(--text-muted)] dark:text-neutral-300">
                {envReport.label}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] dark:text-[#BDBDBD] mt-0.5">
              ALEXFITNESSHUB reminders synced to your timezone across PWA, Android, and iOS.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleTogglePush()}
          disabled={saving || loading}
          aria-pressed={Boolean(settings.pushEnabled && isPermissionGranted)}
          className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border transition cursor-pointer whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 ${
            settings.pushEnabled && isPermissionGranted
              ? "bg-[#D50000] dark:bg-[#E10600] text-white border-[#D50000] dark:border-[#E10600]"
              : "bg-[var(--surface-2)] dark:bg-[#141414] text-[var(--text)] dark:text-neutral-200 border-[var(--border)] dark:border-[#303030]"
          }`}
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
          <span>{settings.pushEnabled && isPermissionGranted ? "Push On" : "Turn On Push"}</span>
        </button>
      </div>

      {iosNeedsInstall && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/40 dark:border-amber-400/35 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-start gap-2 text-[var(--text)] dark:text-amber-100">
            <Smartphone className="w-4 h-4 text-amber-600 dark:text-amber-500 shrink-0 mt-0.5" />
            <span>
              On iPhone &amp; iPad (iOS 16.4+), tap Safari Share &rarr; Add to Home Screen, then open ALEXFITNESSHUB from your Home Screen to receive iOS Web Push.
            </span>
          </div>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("afh:open-install-sheet"))}
            className="shrink-0 min-h-[36px] px-3.5 rounded-xl bg-amber-500 text-black text-xs font-bold cursor-pointer"
          >
            Install steps
          </button>
        </div>
      )}

      {envReport.missingNativeIntegration && !iosNeedsInstall && (
        <div className="rounded-2xl bg-sky-500/10 border border-sky-500/35 p-3.5 flex items-start gap-2.5 text-xs text-[var(--text)] dark:text-sky-100">
          <Smartphone className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Native Integration Status</p>
            <p className="text-[var(--text-muted)] dark:text-sky-200/90 leading-relaxed">
              {envReport.missingNativeIntegration}
            </p>
          </div>
        </div>
      )}

      {isDenied && (
        <div className="rounded-2xl bg-red-500/10 border border-red-500/35 p-3.5 flex items-start gap-2.5 text-xs text-[var(--text)] dark:text-red-100">
          <AlertCircle className="w-4 h-4 text-[#D50000] dark:text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">{envReport.permissionInstructions.title}</p>
            <ol className="list-decimal list-inside space-y-0.5 text-[var(--text-muted)] dark:text-red-200/90 leading-relaxed">
              {envReport.permissionInstructions.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        </div>
      )}

      {statusMsg && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border ${
            statusTone === "ok"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300"
              : statusTone === "warn"
                ? "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200"
                : "bg-red-500/10 border-red-500/30 text-[#B71C1C] dark:text-red-300"
          }`}
        >
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="space-y-1.5 text-xs">
          <span className="font-bold text-[var(--text)] dark:text-neutral-200 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#D50000] dark:text-[#E10600]" />
            Default reminder time
          </span>
          <input
            type="time"
            value={settings.preferredTime}
            onChange={(e) => setSettings((prev) => ({ ...prev, preferredTime: e.target.value }))}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--surface-2)] dark:bg-[#141414] border border-[var(--border)] dark:border-[#303030] text-sm text-[var(--text)] dark:text-white"
          />
        </label>

        <label className="space-y-1.5 text-xs">
          <span className="font-bold text-[var(--text)] dark:text-neutral-200 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-[#8A6508] dark:text-[#D4AF37]" />
            Timezone
          </span>
          <select
            value={settings.timezone}
            onChange={(e) => {
              const nextTz = e.target.value;
              setSettings((prev) => ({ ...prev, timezone: nextTz }));
              setStoredTimeZone(nextTz);
              void resyncRemindersForTimeZoneChange(nextTz);
            }}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--surface-2)] dark:bg-[#141414] border border-[var(--border)] dark:border-[#303030] text-sm text-[var(--text)] dark:text-white"
          >
            {timezoneOptions.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </label>

        <div className="space-y-1.5 text-xs">
          <span className="font-bold text-[var(--text)] dark:text-neutral-200 flex items-center gap-1.5">
            {settings.soundEnabled !== false ? (
              <Volume2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            )}
            Notification sound
          </span>
          <button
            type="button"
            onClick={() =>
              setSettings((prev) => ({
                ...prev,
                soundEnabled: prev.soundEnabled === false
              }))
            }
            className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--surface-2)] dark:bg-[#141414] border border-[var(--border)] dark:border-[#303030] text-sm font-semibold text-[var(--text)] dark:text-white flex items-center justify-between cursor-pointer"
          >
            <span>{settings.soundEnabled !== false ? "Sound Enabled" : "Silent"}</span>
            <span className="text-[11px] font-bold text-[#D50000] dark:text-[#E10600]">
              Toggle
            </span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1.5 text-xs">
          <span className="font-bold text-[var(--text)] dark:text-neutral-200 flex items-center gap-1.5">
            <Moon className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            Quiet hours start
          </span>
          <input
            type="time"
            value={settings.quietHours.start}
            onChange={(e) => updateQuietHours("start", e.target.value)}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--surface-2)] dark:bg-[#141414] border border-[var(--border)] dark:border-[#303030] text-sm text-[var(--text)] dark:text-white"
          />
        </label>
        <label className="space-y-1.5 text-xs">
          <span className="font-bold text-[var(--text)] dark:text-neutral-200 flex items-center gap-1.5">
            <Moon className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            Quiet hours end
          </span>
          <input
            type="time"
            value={settings.quietHours.end}
            onChange={(e) => updateQuietHours("end", e.target.value)}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--surface-2)] dark:bg-[#141414] border border-[var(--border)] dark:border-[#303030] text-sm text-[var(--text)] dark:text-white"
          />
        </label>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-bold text-[var(--text)] dark:text-neutral-200">
          Notification categories &amp; custom schedules
        </p>
        <div className="space-y-2">
          {ORDERED_CATEGORIES.map((key) => {
            const meta = BRANDED_NOTIFICATION_CATEGORIES[key];
            const enabled = getCategoryEnabled(key);
            const sched = getCategorySchedule(key);
            const isExpanded = expandedCat === key;

            return (
              <div
                key={key}
                className={`rounded-2xl border transition ${
                  enabled
                    ? "bg-[#D50000]/6 dark:bg-[#E10600]/8 border-[#D50000]/45 dark:border-[#E10600]/45"
                    : "bg-[var(--surface-2)] dark:bg-[#141414] border-[var(--border)] dark:border-[#303030]"
                }`}
              >
                <div className="flex items-center justify-between gap-2 p-2.5 sm:px-3.5">
                  <button
                    type="button"
                    onClick={() => toggleCategory(key)}
                    aria-pressed={enabled}
                    className="flex-1 min-w-0 flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        enabled
                          ? "bg-[#D50000] dark:bg-[#E10600] border-[#D50000] dark:border-[#E10600] text-white"
                          : "border-[var(--border)] dark:border-neutral-600 bg-transparent"
                      }`}
                    >
                      {enabled && <Check className="w-3.5 h-3.5" />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--text)] dark:text-white truncate">
                        {meta.label}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 truncate">
                        {sched.time} &middot; {sched.frequency}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExpandedCat(isExpanded ? null : key)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[var(--surface)] dark:bg-black/30 border border-[var(--border)] dark:border-white/10 text-[11px] font-bold text-[var(--text-muted)] dark:text-neutral-300 flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <span>Schedule</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {isExpanded && (
                  <div className="px-3.5 pb-3.5 pt-2 border-t border-[var(--border)]/60 dark:border-white/10 space-y-3 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <label className="space-y-1">
                        <span className="font-semibold text-[var(--text-muted)] dark:text-neutral-300">
                          Custom time
                        </span>
                        <input
                          type="time"
                          value={sched.time}
                          onChange={(e) =>
                            updateCategorySchedule(key, { time: e.target.value || meta.defaultTime })
                          }
                          className="w-full min-h-[38px] px-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#141414] border border-[var(--border)] dark:border-[#303030] text-xs text-[var(--text)] dark:text-white"
                        />
                      </label>

                      <label className="space-y-1">
                        <span className="font-semibold text-[var(--text-muted)] dark:text-neutral-300">
                          Frequency
                        </span>
                        <select
                          value={sched.frequency}
                          onChange={(e) =>
                            applyFrequencyPreset(key, e.target.value as NotificationFrequency)
                          }
                          className="w-full min-h-[38px] px-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#141414] border border-[var(--border)] dark:border-[#303030] text-xs text-[var(--text)] dark:text-white"
                        >
                          <option value="daily">Daily</option>
                          <option value="weekdays">Weekdays</option>
                          <option value="weekends">Weekends</option>
                          <option value="weekly">Weekly</option>
                          <option value="custom">Custom days</option>
                        </select>
                      </label>

                      <div className="space-y-1">
                        <span className="font-semibold text-[var(--text-muted)] dark:text-neutral-300 block">
                          Sound
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateCategorySchedule(key, { soundEnabled: !sched.soundEnabled })
                          }
                          className="w-full min-h-[38px] px-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#141414] border border-[var(--border)] dark:border-[#303030] text-xs font-semibold text-[var(--text)] dark:text-white flex items-center justify-between cursor-pointer"
                        >
                          <span>{sched.soundEnabled ? "Chime On" : "Muted"}</span>
                          {sched.soundEnabled ? (
                            <Volume2 className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <VolumeX className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      {WEEKDAY_CHIPS.map((d) => {
                        const activeDay = sched.days.includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              const nextDays = activeDay
                                ? sched.days.length > 1
                                  ? sched.days.filter((x) => x !== d.id)
                                  : sched.days
                                : [...sched.days, d.id].sort((a, b) => a - b);
                              updateCategorySchedule(key, { frequency: "custom", days: nextDays });
                            }}
                            className={`w-8 h-8 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                              activeDay
                                ? "bg-[#D50000] dark:bg-[#E10600] text-white border-[#D50000]"
                                : "bg-[var(--surface)] dark:bg-[#141414] text-[var(--text-muted)] border-[var(--border)] dark:border-[#303030]"
                            }`}
                          >
                            {d.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving || loading}
          className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#D50000] dark:bg-[#E10600] hover:bg-[#B71C1C] dark:hover:bg-[#B80500] disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer"
        >
          {savedOk ? <Check className="w-4 h-4" /> : null}
          <span>{savedOk ? "Saved" : "Save notification settings"}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleSendTest()}
          disabled={testing || loading}
          className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.07] hover:bg-neutral-200/70 dark:hover:bg-white/[0.12] border border-[var(--border)] dark:border-white/15 disabled:opacity-60 text-[var(--text)] dark:text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer"
        >
          {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span>Send me a test</span>
        </button>
      </div>
    </section>
  );
}
