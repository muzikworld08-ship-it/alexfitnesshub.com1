import React, { useEffect, useState } from "react";
import { Bell, Check, Clock, Globe, Loader2, Moon, Smartphone } from "lucide-react";
import { useApp } from "../../context/AppContext";
import {
  disableWebPushForUser,
  enableWebPushForUser,
  getDefaultNotificationSettings,
  loadNotificationSettings,
  needsIOSHomeScreenForPush,
  saveNotificationSettings,
  UserNotificationSettings
} from "../../services/fcmNotificationService";

export default function NotificationSettingsPanel() {
  const { user } = useApp();
  const uid = user?.uid || "";

  const [settings, setSettings] = useState<UserNotificationSettings>(() =>
    getDefaultNotificationSettings(uid)
  );
  const [loading, setLoading] = useState(Boolean(uid));
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<"ok" | "warn" | "err">("ok");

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

  if (!uid) return null;

  const handleTogglePush = async () => {
    setStatusMsg(null);
    if (!settings.enabled) {
      if (needsIOSHomeScreenForPush()) {
        window.dispatchEvent(new CustomEvent("afh:open-install-sheet"));
        setStatusTone("warn");
        setStatusMsg("Add AlexFitnessHub to your Home Screen first, then open it to enable iPhone push reminders.");
        return;
      }

      setSaving(true);
      const res = await enableWebPushForUser(uid);
      if (res.ok === true) {
        const next = { ...settings, enabled: true };
        setSettings(next);
        await saveNotificationSettings(next);
        setStatusTone("ok");
        setStatusMsg("Push reminders turned on for this device.");
      } else if ("reason" in res) {
        setStatusTone(res.reason === "missing_vapid" || res.reason === "needs_ios_install" ? "warn" : "err");
        setStatusMsg(res.message);
        if (res.reason === "needs_ios_install") {
          window.dispatchEvent(new CustomEvent("afh:open-install-sheet"));
        }
      }
      setSaving(false);
    } else {
      setSaving(true);
      const next = { ...settings, enabled: false };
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

  const toggleCategory = (key: keyof UserNotificationSettings["categories"]) => {
    setSettings((prev) => ({
      ...prev,
      categories: {
        ...prev.categories,
        [key]: !prev.categories[key]
      }
    }));
  };

  const iosNeedsInstall = needsIOSHomeScreenForPush();

  return (
    <section
      aria-labelledby="settings-push-heading"
      className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E5E5] dark:border-[#303030]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#E10600]/10 border border-[#E10600]/25 text-[#E10600] flex items-center justify-center shrink-0">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h2
              id="settings-push-heading"
              className="text-base sm:text-lg font-black uppercase tracking-tight text-[#171717] dark:text-white"
            >
              Notifications
            </h2>
            <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-0.5">
              Daily reminders sent to your phone even when the app is closed.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleTogglePush()}
          disabled={saving || loading}
          aria-pressed={settings.enabled}
          className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border transition cursor-pointer whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 ${
            settings.enabled
              ? "bg-[#E10600] text-white border-[#E10600]"
              : "bg-[#F7F7F7] dark:bg-[#141414] text-[#666666] dark:text-neutral-200 border-[#E5E5E5] dark:border-[#303030]"
          }`}
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
          <span>{settings.enabled ? "Push On" : "Turn On Push"}</span>
        </button>
      </div>

      {iosNeedsInstall && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-400/35 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <div className="flex items-start gap-2 text-[#171717] dark:text-amber-100">
            <Smartphone className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <span>On iPhone, push notifications require installing the app to your Home Screen (iOS 16.4+).</span>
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

      {statusMsg && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold border ${
            statusTone === "ok"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
              : statusTone === "warn"
                ? "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-200"
                : "bg-red-500/10 border-red-500/30 text-[#E10600] dark:text-red-300"
          }`}
        >
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="space-y-1.5 text-xs">
          <span className="font-bold text-[#171717] dark:text-neutral-200 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#E10600]" />
            Daily reminder time
          </span>
          <input
            type="time"
            value={settings.preferredTime}
            onChange={(e) => setSettings((prev) => ({ ...prev, preferredTime: e.target.value }))}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-sm text-[#171717] dark:text-white"
          />
        </label>

        <div className="space-y-1.5 text-xs">
          <span className="font-bold text-[#171717] dark:text-neutral-200 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-[#D4AF37]" />
            Timezone
          </span>
          <div className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-sm text-[#555555] dark:text-neutral-300 flex items-center truncate">
            {settings.timezone}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1.5 text-xs">
          <span className="font-bold text-[#171717] dark:text-neutral-200 flex items-center gap-1.5">
            <Moon className="w-3.5 h-3.5 text-indigo-400" />
            Quiet hours start
          </span>
          <input
            type="time"
            value={settings.quietHoursStart}
            onChange={(e) => setSettings((prev) => ({ ...prev, quietHoursStart: e.target.value }))}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-sm text-[#171717] dark:text-white"
          />
        </label>
        <label className="space-y-1.5 text-xs">
          <span className="font-bold text-[#171717] dark:text-neutral-200 flex items-center gap-1.5">
            <Moon className="w-3.5 h-3.5 text-indigo-400" />
            Quiet hours end
          </span>
          <input
            type="time"
            value={settings.quietHoursEnd}
            onChange={(e) => setSettings((prev) => ({ ...prev, quietHoursEnd: e.target.value }))}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-sm text-[#171717] dark:text-white"
          />
        </label>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-bold text-[#171717] dark:text-neutral-200">
          Message types
        </p>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["workout", "Workout reminders"],
              ["hydration", "Water reminders"],
              ["nutrition", "Nutrition tips"],
              ["announcements", "Announcements"]
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => toggleCategory(key)}
              aria-pressed={settings.categories[key]}
              className={`min-h-[42px] px-3 rounded-xl border text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition ${
                settings.categories[key]
                  ? "bg-[#E10600]/10 border-[#E10600]/60 text-[#171717] dark:text-white"
                  : "bg-[#F7F7F7] dark:bg-[#141414] border-[#E5E5E5] dark:border-[#303030] text-[#666666] dark:text-neutral-400"
              }`}
            >
              <span className="truncate">{label}</span>
              {settings.categories[key] && <Check className="w-3.5 h-3.5 text-[#E10600] shrink-0" />}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => void handleSave()}
        disabled={saving || loading}
        className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#E10600] hover:bg-[#B80500] disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer"
      >
        {savedOk ? <Check className="w-4 h-4" /> : null}
        <span>{savedOk ? "Saved" : "Save notification settings"}</span>
      </button>
    </section>
  );
}
