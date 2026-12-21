import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bell,
  Check,
  Clock,
  Globe,
  Loader2,
  Moon,
  Send,
  Smartphone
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

export default function NotificationSettingsPanel() {
  const { user } = useApp();
  const uid = user?.uid || "";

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

  useEffect(() => {
    setPermissionState(getPushPermissionStatus());
  }, []);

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

  const handleTogglePush = async () => {
    setStatusMsg(null);
    if (!settings.pushEnabled) {
      if (needsIOSHomeScreenForPush()) {
        window.dispatchEvent(new CustomEvent("afh:open-install-sheet"));
        setStatusTone("warn");
        setStatusMsg(
          "Add AlexFitnessHub to your Home Screen first, then open it to enable iPhone push reminders."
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
          res.reason === "missing_vapid" || res.reason === "needs_ios_install" ? "warn" : "err"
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
    const ok = await saveNotificationSettings(settings);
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

  const toggleCategory = (
    key: "workout" | "nutrition" | "hydration" | "motivation" | "progress" | "cardio"
  ) => {
    setSettings((prev) => ({
      ...prev,
      categories: {
        ...prev.categories,
        [key]: !prev.categories[key]
      }
    }));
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

  const iosNeedsInstall = permissionState === "needs_ios_install";

  const permissionBadge =
    permissionState === "granted"
      ? {
          label: "Allowed",
          cls: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/35"
        }
      : permissionState === "denied"
        ? {
            label: "Blocked",
            cls: "bg-red-500/12 text-[#B71C1C] dark:text-red-300 border-red-500/35"
          }
        : permissionState === "needs_ios_install"
          ? {
              label: "Install app first",
              cls: "bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/35"
            }
          : permissionState === "unsupported"
            ? {
                label: "Not supported",
                cls: "bg-[var(--surface-2)] dark:bg-white/[0.06] text-[var(--text-muted)] dark:text-neutral-300 border-[var(--border)] dark:border-white/12"
              }
            : {
                label: "Not enabled",
                cls: "bg-[var(--surface-2)] dark:bg-white/[0.06] text-[var(--text-muted)] dark:text-neutral-300 border-[var(--border)] dark:border-white/12"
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
            </div>
            <p className="text-xs text-[var(--text-muted)] dark:text-[#BDBDBD] mt-0.5">
              One helpful daily reminder at your preferred time, even when closed.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleTogglePush()}
          disabled={saving || loading}
          aria-pressed={settings.pushEnabled}
          className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border transition cursor-pointer whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 ${
            settings.pushEnabled
              ? "bg-[#D50000] dark:bg-[#E10600] text-white border-[#D50000] dark:border-[#E10600]"
              : "bg-[var(--surface-2)] dark:bg-[#141414] text-[var(--text)] dark:text-neutral-200 border-[var(--border)] dark:border-[#303030]"
          }`}
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
          <span>{settings.pushEnabled ? "Push On" : "Turn On Push"}</span>
        </button>
      </div>

      {iosNeedsInstall && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/40 dark:border-amber-400/35 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-start gap-2 text-[var(--text)] dark:text-amber-100">
            <Smartphone className="w-4 h-4 text-amber-600 dark:text-amber-500 shrink-0 mt-0.5" />
            <span>
              On iPhone, push notifications require installing the app to your Home Screen (iOS 16.4+).
            </span>
          </div>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("afh:open-install-sheet"))}
            className="shrink-0 min-h-[36px] px-3.5 rounded-xl bg-amber-500 text-black text-xs font-bold cursor-pointer"
          >
            Install app
          </button>
        </div>
      )}

      {permissionState === "denied" && (
        <div className="rounded-2xl bg-red-500/10 border border-red-500/35 p-3.5 flex items-start gap-2.5 text-xs text-[var(--text)] dark:text-red-100">
          <AlertCircle className="w-4 h-4 text-[#D50000] dark:text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Notifications are blocked by your browser.</p>
            <p className="text-[var(--text-muted)] dark:text-red-200/90 leading-relaxed">
              On Android Chrome: tap the lock/tune icon next to the address bar &rarr; Permissions &rarr; Notifications &rarr; Allow. On iPhone: Settings &rarr; Notifications &rarr; AFH &rarr; Allow Notifications.
            </p>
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

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1.5 text-xs">
          <span className="font-bold text-[var(--text)] dark:text-neutral-200 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#D50000] dark:text-[#E10600]" />
            Daily reminder time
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
            onChange={(e) => setSettings((prev) => ({ ...prev, timezone: e.target.value }))}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--surface-2)] dark:bg-[#141414] border border-[var(--border)] dark:border-[#303030] text-sm text-[var(--text)] dark:text-white"
          >
            {timezoneOptions.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </label>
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
          Message categories
        </p>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["workout", "Workout reminders"],
              ["nutrition", "Nutrition check-ins"],
              ["hydration", "Hydration reminders"],
              ["motivation", "Daily motivation"],
              ["progress", "Progress check-ins"],
              ["cardio", "Assigned cardio"]
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => toggleCategory(key)}
              aria-pressed={settings.categories[key]}
              className={`min-h-[42px] px-3 rounded-xl border text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition ${
                settings.categories[key]
                  ? "bg-[#D50000]/10 dark:bg-[#E10600]/10 border-[#D50000]/60 dark:border-[#E10600]/60 text-[var(--text)] dark:text-white"
                  : "bg-[var(--surface-2)] dark:bg-[#141414] border-[var(--border)] dark:border-[#303030] text-[var(--text-muted)] dark:text-neutral-400"
              }`}
            >
              <span className="truncate">{label}</span>
              {settings.categories[key] && (
                <Check className="w-3.5 h-3.5 text-[#D50000] dark:text-[#E10600] shrink-0" />
              )}
            </button>
          ))}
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
