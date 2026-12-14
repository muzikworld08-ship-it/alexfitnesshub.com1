import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  RefreshCw,
  RotateCcw,
  Save,
  Timer,
  Volume2,
  VolumeX,
  Vibrate,
  Zap,
} from "lucide-react";
import {
  GlobalTimerSettings,
  RecordedWorkoutSession,
  TRAINING_CATEGORY_CATALOG,
  TrainingCategoryId,
} from "../../types/timer";
import {
  fetchRecentWorkoutSessions,
  getDefaultGlobalTimerSettings,
  saveGlobalTimerSettings,
  subscribeTimerSettings,
} from "../../services/timerSettingsService";

export const AdminTimerSettingsPanel: React.FC = () => {
  const [settings, setSettings] = useState<GlobalTimerSettings>(getDefaultGlobalTimerSettings);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [recentSessions, setRecentSessions] = useState<RecordedWorkoutSession[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);

  useEffect(() => {
    const unsub = subscribeTimerSettings(
      (next) => setSettings(next),
      (err) => setFeedback({ type: "error", text: err })
    );
    return () => unsub();
  }, []);

  const loadSessions = async () => {
    setLoadingSessions(true);
    try {
      const list = await fetchRecentWorkoutSessions(25);
      setRecentSessions(list);
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    void loadSessions();
  }, []);

  const handleCategoryChange = (catId: TrainingCategoryId, raw: string) => {
    const parsed = Math.max(5, Math.min(600, Number(raw) || 0));
    setSettings((prev) => ({
      ...prev,
      categoryRestSeconds: {
        ...prev.categoryRestSeconds,
        [catId]: parsed,
      },
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await saveGlobalTimerSettings(settings);
    setSaving(false);
    if (res.ok) {
      setFeedback({
        type: "success",
        text: "Global timer and category rest settings saved and synced across devices.",
      });
    } else {
      setFeedback({
        type: "error",
        text: res.error || "Unable to save timer settings to Cloud Firestore.",
      });
    }
  };

  const handleResetDefaults = () => {
    setSettings(getDefaultGlobalTimerSettings());
    setFeedback({
      type: "success",
      text: "Restored factory defaults locally. Click Save Timer Settings to publish.",
    });
  };

  return (
    <div className="space-y-6">
      {/* Configuration Header */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="p-5 sm:p-7 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-6 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E5E5] dark:border-neutral-800 pb-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-[#E10600]">
              <Timer className="w-3.5 h-3.5" />
              <span>Universal Timer &amp; Automatic Rest Engine</span>
            </div>
            <h2 className="text-xl font-black text-[#171717] dark:text-white tracking-tight mt-0.5">
              Category Rest &amp; Audio Cue Settings
            </h2>
            <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1 max-w-2xl">
              Define default rest durations per training category. Exercise-specific numeric rest seconds always override these category defaults.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-xs font-bold text-[#171717] dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Defaults</span>
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#E10600] hover:bg-[#c50500] disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? "Saving..." : "Save Timer Settings"}</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
              feedback.type === "success"
                ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                : "bg-red-50 dark:bg-red-950/40 border-red-500/40 text-red-700 dark:text-red-300"
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Category Rest Seconds Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {TRAINING_CATEGORY_CATALOG.map((cat) => (
            <div
              key={cat.id}
              className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="text-xs font-black text-[#171717] dark:text-white">
                  {cat.label}
                </div>
                <p className="text-[11px] text-[#666666] dark:text-neutral-400 mt-1 leading-snug">
                  {cat.description}
                </p>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E5E5E5] dark:border-neutral-800">
                <label
                  htmlFor={`rest-cat-${cat.id}`}
                  className="text-[11px] font-mono font-bold uppercase text-[#555555] dark:text-neutral-400"
                >
                  Rest (sec)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id={`rest-cat-${cat.id}`}
                    type="number"
                    min={5}
                    max={600}
                    value={settings.categoryRestSeconds[cat.id]}
                    onChange={(e) => handleCategoryChange(cat.id, e.target.value)}
                    className="w-20 min-h-[40px] px-2.5 rounded-xl bg-white dark:bg-[#0E0E12] border border-[#D4D4D4] dark:border-neutral-700 text-sm font-black font-mono text-center text-[#171717] dark:text-white tabular-nums"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Behavior & Cue Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-2">
          <label className="min-h-[54px] p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-3 cursor-pointer">
            <span className="flex items-center gap-2 text-xs font-bold text-[#171717] dark:text-white">
              <Zap className="w-4 h-4 text-[#E10600]" />
              Auto-Start Rest After Set
            </span>
            <input
              type="checkbox"
              checked={settings.autoStartRestAfterWork}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, autoStartRestAfterWork: e.target.checked }))
              }
              className="w-4 h-4 accent-[#E10600]"
            />
          </label>

          <label className="min-h-[54px] p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-3 cursor-pointer">
            <span className="flex items-center gap-2 text-xs font-bold text-[#171717] dark:text-white">
              {settings.soundEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-500" />
              ) : (
                <VolumeX className="w-4 h-4 text-neutral-500" />
              )}
              Audio Beeps Enabled
            </span>
            <input
              type="checkbox"
              checked={settings.soundEnabled}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, soundEnabled: e.target.checked }))
              }
              className="w-4 h-4 accent-[#E10600]"
            />
          </label>

          <label className="min-h-[54px] p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-3 cursor-pointer">
            <span className="flex items-center gap-2 text-xs font-bold text-[#171717] dark:text-white">
              <Vibrate className="w-4 h-4 text-amber-500" />
              Haptics Feedback
            </span>
            <input
              type="checkbox"
              checked={settings.hapticsEnabled}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, hapticsEnabled: e.target.checked }))
              }
              className="w-4 h-4 accent-[#E10600]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[#171717] dark:text-white">
                Countdown Warning Threshold
              </div>
              <div className="text-[11px] text-[#666666] dark:text-neutral-400">
                Final warning chimes before work or rest expires (0–10s)
              </div>
            </div>
            <input
              type="number"
              min={0}
              max={10}
              value={settings.countdownWarningSec}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  countdownWarningSec: Math.min(10, Math.max(0, Number(e.target.value) || 0)),
                }))
              }
              className="w-20 min-h-[40px] px-2.5 rounded-xl bg-white dark:bg-[#0E0E12] border border-[#D4D4D4] dark:border-neutral-700 text-sm font-black font-mono text-center text-[#171717] dark:text-white"
            />
          </div>

          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-[#171717] dark:text-white">
                Default Work Interval
              </div>
              <div className="text-[11px] text-[#666666] dark:text-neutral-400">
                Default timed work block when drill duration is unspecified (10–300s)
              </div>
            </div>
            <input
              type="number"
              min={10}
              max={300}
              value={settings.defaultWorkDurationSec}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  defaultWorkDurationSec: Math.min(300, Math.max(10, Number(e.target.value) || 40)),
                }))
              }
              className="w-20 min-h-[40px] px-2.5 rounded-xl bg-white dark:bg-[#0E0E12] border border-[#D4D4D4] dark:border-neutral-700 text-sm font-black font-mono text-center text-[#171717] dark:text-white"
            />
          </div>
        </div>
      </form>

      {/* Recent Guided Workout Sessions Telemetry */}
      <div className="p-5 sm:p-7 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black uppercase tracking-tight flex items-center gap-2 text-[#171717] dark:text-white">
              <Clock className="w-4 h-4 text-[#E10600]" />
              <span>Recent Guided Workout Sessions</span>
            </h3>
            <p className="text-xs text-[#666666] dark:text-neutral-400 mt-0.5">
              Completed sessions logged from the Universal Workout Timer &amp; Automatic Rest flow.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadSessions()}
            className="min-h-[40px] px-3.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer text-[#171717] dark:text-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSessions ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        {recentSessions.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-center text-xs text-[#666666] dark:text-neutral-400">
            No guided workout sessions logged yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400">
                  <th className="py-2.5 pr-3">Session Title</th>
                  <th className="py-2.5 pr-3">Category</th>
                  <th className="py-2.5 pr-3">Duration</th>
                  <th className="py-2.5 pr-3">Sets / Drills</th>
                  <th className="py-2.5">Completed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E5E5] dark:divide-neutral-800">
                {recentSessions.map((sess) => (
                  <tr key={sess.id}>
                    <td className="py-2.5 pr-3 font-bold text-[#171717] dark:text-white">
                      {sess.workoutTitle}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[#666666] dark:text-neutral-400">
                      {sess.category}
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-bold text-[#E10600] tabular-nums">
                      {Math.floor((sess.durationSec || 0) / 60)}m {(sess.durationSec || 0) % 60}s
                    </td>
                    <td className="py-2.5 pr-3 font-mono tabular-nums text-[#555555] dark:text-neutral-300">
                      {sess.setsCompleted} sets · {sess.exercisesCompleted}/{sess.totalExercises} drills
                    </td>
                    <td className="py-2.5 font-mono text-[#666666] dark:text-neutral-400">
                      {sess.completedAt ? new Date(sess.completedAt).toLocaleString() : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminTimerSettingsPanel;
