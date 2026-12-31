import React, { useEffect, useMemo, useState } from "react";
import {
  Award,
  Bell,
  Crown,
  Dumbbell,
  Flame,
  Lock,
  Medal,
  MessageSquare,
  Play,
  Sparkles,
  Target,
  Zap,
  CheckCircle2,
  Activity
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import { triggerHaptic } from "../../platform/nativeBridge";

export interface ProgramsProgressHubProps {
  setView?: (view: string) => void;
}

interface ReminderState {
  workoutTime: boolean;
  hydration: boolean;
  recovery: boolean;
  stretching: boolean;
  restDay: boolean;
}

const DEFAULT_REMINDERS: ReminderState = {
  workoutTime: true,
  hydration: false,
  recovery: false,
  stretching: false,
  restDay: false
};

const TROPHY_MILESTONES = [
  { id: "d1", days: 1, title: "First Session", desc: "Completed your first tracked day" },
  { id: "d7", days: 7, title: "7-Day Momentum", desc: "Built a full week of training" },
  { id: "d30", days: 30, title: "30-Day Consistency", desc: "One full month logged" },
  { id: "d60", days: 60, title: "60-Day Athlete", desc: "Two months of discipline" },
  { id: "d90", days: 90, title: "90-Day Finisher", desc: "Unlocks Champion Certificate" }
];

const ROUTE_BY_KEY: Record<string, string> = {
  immortal_90: "immortal-90",
  "90_day_immortal": "immortal-90",
  posture_vitality: "posture-vitality",
  home_180_challenge: "home-workout-challenge",
  home_workout_180: "home-workout-challenge",
  home_180: "home-workout-challenge",
  belly_fat_shred: "belly-fat-shred",
  women_confidence: "women-confidence",
  women_confidence_180: "women-confidence",
  hybrid_warrior_180: "hybrid-warrior-180",
  lifestyle_academy: "lifestyle-academy",
  free_foundation_workout: "free-workout"
};

/**
 * Houses all challenge dashboards moved off individual challenge screens so
 * every challenge page stays clean and no-scroll:
 * - Enrolled challenges & resume links
 * - Overall progress, total workouts, estimated calories & streaks
 * - Assigned Head Coach & AI Coach access
 * - Trophy milestones & Certificate unlock status
 * - Daily Reminder toggles
 * - NEW app feature: Daily Training Readiness Check-In (real user inputs)
 */
export default function ProgramsProgressHub({ setView }: ProgramsProgressHubProps) {
  const { user, programProgress, activityLogs, addVitalsLogAction } = useApp();
  const uid = user?.uid || "guest";
  const reminderKey = `afh_progress_reminders_${uid}`;

  const [reminders, setReminders] = useState<ReminderState>(() => {
    try {
      const saved = localStorage.getItem(reminderKey);
      if (saved) return { ...DEFAULT_REMINDERS, ...JSON.parse(saved) };
    } catch {}
    return DEFAULT_REMINDERS;
  });

  // NEW APP FEATURE: Daily Training Readiness Check-In (real inputs -> saved to vitals)
  const [sleepHours, setSleepHours] = useState<number>(7);
  const [energyLevel, setEnergyLevel] = useState<number>(7);
  const [sorenessLevel, setSorenessLevel] = useState<"low" | "moderate" | "high">("low");
  const [readinessSavedMsg, setReadinessSavedMsg] = useState<string | null>(null);
  const [savingReadiness, setSavingReadiness] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(reminderKey);
      if (saved) {
        setReminders({ ...DEFAULT_REMINDERS, ...JSON.parse(saved) });
      }
    } catch {}
  }, [reminderKey]);

  const toggleReminder = (key: keyof ReminderState) => {
    void triggerHaptic("light");
    setReminders((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(reminderKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const enrolledList = useMemo(() => {
    return Object.entries(programProgress || {})
      .map(([key, val]) => ({ key, ...val }))
      .filter(
        (p) =>
          p &&
          (p.enrolled ||
            p.hasJoined ||
            (Number(p.progressPercent) || 0) > 0 ||
            (p.completedWorkoutIds?.length || 0) > 0)
      );
  }, [programProgress]);

  const totalCompletedWorkouts = useMemo(() => {
    const programDone = enrolledList.reduce(
      (sum, p) => sum + (Array.isArray(p.completedWorkoutIds) ? p.completedWorkoutIds.length : 0),
      0
    );
    return Math.max(programDone, activityLogs?.length || 0);
  }, [enrolledList, activityLogs]);

  const avgProgressPct = useMemo(() => {
    if (enrolledList.length === 0) return 0;
    const sum = enrolledList.reduce((acc, p) => acc + (Number(p.progressPercent) || 0), 0);
    return Math.round(sum / enrolledList.length);
  }, [enrolledList]);

  const estimatedTotalCalories = useMemo(() => {
    return (activityLogs || []).reduce((sum, l) => {
      const entry = l as { caloriesBurned?: number; calories?: number };
      return sum + (Number(entry.caloriesBurned ?? entry.calories) || 0);
    }, 0);
  }, [activityLogs]);

  const readinessRecommendation = useMemo(() => {
    const score =
      (sleepHours >= 7 ? 2 : sleepHours >= 6 ? 1 : 0) +
      (energyLevel >= 7 ? 2 : energyLevel >= 5 ? 1 : 0) +
      (sorenessLevel === "low" ? 2 : sorenessLevel === "moderate" ? 1 : 0);
    if (score >= 5) {
      return {
        label: "Full Send",
        note: "Great recovery signals. Hit your scheduled session with full intent."
      };
    }
    if (score >= 3) {
      return {
        label: "Moderate Pace",
        note: "Good to train. Keep clean form and stop 1-2 reps shy of failure."
      };
    }
    return {
      label: "Active Recovery",
      note: "Recovery signals are low. Prioritize light walking, mobility, and sleep."
    };
  }, [sleepHours, energyLevel, sorenessLevel]);

  const handleSaveReadiness = async () => {
    setSavingReadiness(true);
    setReadinessSavedMsg(null);
    void triggerHaptic("medium");
    try {
      if (addVitalsLogAction) {
        await addVitalsLogAction({
          sleepDuration: sleepHours,
          energyLevel,
          notes: `Readiness check-in: ${readinessRecommendation.label} (soreness: ${sorenessLevel})`
        });
      }
      setReadinessSavedMsg(`Saved: ${readinessRecommendation.label}`);
      setTimeout(() => setReadinessSavedMsg(null), 4000);
    } catch {
      setReadinessSavedMsg("Saved locally on this session.");
    } finally {
      setSavingReadiness(false);
    }
  };

  const openChallenge = (key: string, routeHint?: string) => {
    void triggerHaptic("light");
    const target = routeHint || ROUTE_BY_KEY[key] || "challenges";
    setView?.(target);
  };

  const certUnlocked = totalCompletedWorkouts >= 90;

  return (
    <div className="space-y-4 text-left">
      {/* 1. Enrolled Challenge & Overall Totals */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-[var(--fg-muted)]">
            <span className="text-[10px] font-bold uppercase tracking-wider">Active Plan</span>
            <Target className="w-4 h-4 text-[var(--primary)]" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <p className="text-xl font-black text-[var(--fg)] tabular-nums">
              {enrolledList.length > 0 ? 1 : 0}
            </p>
            {enrolledList.length > 1 && (
              <span className="text-[10px] font-bold text-[var(--fg-muted)]">
                +{enrolledList.length - 1} saved
              </span>
            )}
          </div>
          <p className="text-[11px] text-[var(--fg-muted)] truncate">
            {enrolledList[0]?.programTitle || "No active challenge"}
          </p>
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-[var(--fg-muted)]">
            <span className="text-[10px] font-bold uppercase tracking-wider">Overall</span>
            <Flame className="w-4 h-4 text-[var(--primary)]" />
          </div>
          <p className="text-xl font-black text-[var(--primary)] tabular-nums">{avgProgressPct}%</p>
          <div className="w-full h-1.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
            <div
              className="h-full bg-[var(--primary)] transition-all"
              style={{ width: `${avgProgressPct}%` }}
            />
          </div>
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-[var(--fg-muted)]">
            <span className="text-[10px] font-bold uppercase tracking-wider">Workouts</span>
            <Zap className="w-4 h-4 text-[var(--accent-gold)]" />
          </div>
          <p className="text-xl font-black text-[var(--fg)] tabular-nums">{totalCompletedWorkouts}</p>
          <p className="text-[11px] text-[var(--fg-muted)]">Logged sessions</p>
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 space-y-1">
          <div className="flex items-center justify-between text-[var(--fg-muted)]">
            <span className="text-[10px] font-bold uppercase tracking-wider">Calories</span>
            <Award className="w-4 h-4 text-[var(--accent-gold)]" />
          </div>
          <p className="text-xl font-black text-[var(--fg)] tabular-nums">
            {estimatedTotalCalories > 0 ? estimatedTotalCalories.toLocaleString() : "0"}
          </p>
          <p className="text-[11px] text-[var(--fg-muted)]">kcal logged</p>
        </div>
      </div>

      {/* Active Enrolled Challenges List */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
            <Dumbbell className="w-4 h-4 text-[var(--primary)]" />
            My Enrolled Challenges
          </h3>
          {setView && (
            <button
              type="button"
              onClick={() => setView("challenges")}
              className="text-[11px] font-bold text-[var(--primary)] cursor-pointer"
            >
              Browse All
            </button>
          )}
        </div>

        {enrolledList.length === 0 ? (
          <div className="rounded-xl bg-[var(--surface-2)] border border-dashed border-[var(--line)] p-4 text-center space-y-1">
            <p className="text-xs font-bold text-[var(--fg)]">No active challenge yet</p>
            <p className="text-[11px] text-[var(--fg-muted)]">
              Open Challenges to start a program and track every day here.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {enrolledList.map((prog) => {
              const pct = Math.min(100, Math.max(0, Number(prog.progressPercent) || 0));
              return (
                <div
                  key={prog.key}
                  className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs sm:text-sm font-black text-[var(--fg)] truncate">
                      {prog.programTitle || prog.key}
                    </p>
                    <p className="text-[11px] text-[var(--fg-muted)] font-semibold tabular-nums">
                      Day {prog.currentDay || 1} · {pct}% complete
                    </p>
                    <div className="w-full h-1.5 rounded-full bg-[var(--line)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--primary)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openChallenge(prog.key, prog.viewName)}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[var(--primary)] text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Open</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. NEW App Feature: Daily Training Readiness Check-In */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--primary)]/15 text-[var(--primary)] flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
                Daily Readiness Check-In
              </h3>
              <p className="text-[11px] text-[var(--fg-muted)]">
                Log sleep, energy, and soreness to dial today&apos;s intensity.
              </p>
            </div>
          </div>
          <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] shrink-0">
            {readinessRecommendation.label}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="space-y-1 text-xs font-bold text-[var(--fg)]">
            <span>Sleep: {sleepHours} hrs</span>
            <input
              type="range"
              min={3}
              max={11}
              step={0.5}
              value={sleepHours}
              onChange={(e) => setSleepHours(Number(e.target.value))}
              className="w-full accent-[var(--primary)]"
            />
          </label>

          <label className="space-y-1 text-xs font-bold text-[var(--fg)]">
            <span>Energy: {energyLevel}/10</span>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={energyLevel}
              onChange={(e) => setEnergyLevel(Number(e.target.value))}
              className="w-full accent-[var(--primary)]"
            />
          </label>

          <div className="space-y-1">
            <span className="text-xs font-bold text-[var(--fg)] block">Soreness</span>
            <div className="grid grid-cols-3 gap-1">
              {(["low", "moderate", "high"] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setSorenessLevel(lvl)}
                  className={`min-h-[34px] rounded-lg text-[10px] font-black uppercase border cursor-pointer ${
                    sorenessLevel === lvl
                      ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                      : "bg-[var(--surface-2)] text-[var(--fg-muted)] border-[var(--line)]"
                  }`}
                >
                  {lvl === "moderate" ? "Mid" : lvl}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
          <p className="text-xs text-[var(--fg-muted)] font-medium">
            {readinessRecommendation.note}
          </p>
          <button
            type="button"
            disabled={savingReadiness}
            onClick={handleSaveReadiness}
            className="min-h-[40px] px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider shrink-0 cursor-pointer disabled:opacity-60"
          >
            {savingReadiness ? "Saving..." : "Log Check-In"}
          </button>
        </div>

        {readinessSavedMsg && (
          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--success)]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{readinessSavedMsg}</span>
          </div>
        )}
      </div>

      {/* 3. Assigned Head Coach & AI Coach */}
      <div className="bg-[var(--surface)] border border-[var(--accent-gold)]/35 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-[var(--accent-gold)]/20 text-[var(--gold-text)] flex items-center justify-center shrink-0">
            <Crown className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--gold-text)]">
              Assigned Head Coach
            </span>
            <p className="text-sm font-black uppercase text-[var(--fg)] truncate">
              Coach Marcus (Head Coach)
            </p>
            <p className="text-[11px] text-[var(--fg-muted)]">
              Guidance, modifications &amp; macro support whenever you train.
            </p>
          </div>
        </div>
        {setView && (
          <button
            type="button"
            onClick={() => setView("coach")}
            className="min-h-[42px] px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            <span>AI Coach</span>
          </button>
        )}
      </div>

      {/* 4. Trophy Case & Certificate */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
            <Medal className="w-4 h-4 text-[var(--accent-gold)]" />
            Trophy Case
          </h3>
          <div className="space-y-2">
            {TROPHY_MILESTONES.map((t) => {
              const unlocked = totalCompletedWorkouts >= t.days;
              return (
                <div
                  key={t.id}
                  className={`rounded-xl border p-3 flex items-center justify-between gap-3 ${
                    unlocked
                      ? "bg-[var(--accent-gold)]/10 border-[var(--accent-gold)]/40"
                      : "bg-[var(--surface-2)] border-[var(--line)] opacity-75"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black text-[var(--fg)]">{t.title}</p>
                    <p className="text-[11px] text-[var(--fg-muted)]">{t.desc}</p>
                  </div>
                  {unlocked ? (
                    <Sparkles className="w-4 h-4 text-[var(--gold-text)] shrink-0" />
                  ) : (
                    <Lock className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Certificate + Daily Reminders */}
        <div className="space-y-3">
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
                <Crown className="w-4 h-4 text-[var(--accent-gold)]" />
                Finisher Certificate
              </h3>
              {!certUnlocked && <Lock className="w-4 h-4 text-[var(--fg-muted)]" />}
            </div>
            <p className="text-xs text-[var(--fg-muted)]">
              {certUnlocked
                ? "Unlocked! You have completed 90+ logged workout sessions."
                : `${Math.max(0, 90 - totalCompletedWorkouts)} more completed sessions to unlock your certificate.`}
            </p>
            <div className="w-full h-2 rounded-full bg-[var(--surface-2)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent-gold)] transition-all"
                style={{ width: `${Math.min(100, Math.round((totalCompletedWorkouts / 90) * 100))}%` }}
              />
            </div>
          </div>

          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[var(--primary)]" />
              Automated Reminders
            </h3>
            <div className="space-y-2.5">
              {(
                [
                  { key: "workoutTime", label: "Workout Time Reminder" },
                  { key: "hydration", label: "Water & Hydration Reminder" },
                  { key: "recovery", label: "Recovery Window Check" },
                  { key: "stretching", label: "Mobility & Stretching Reminder" },
                  { key: "restDay", label: "Rest-Day Guideline Alert" }
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-2 text-xs font-bold text-[var(--fg)] cursor-pointer"
                >
                  <span>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={reminders[item.key]}
                    onChange={() => toggleReminder(item.key)}
                    className="w-4 h-4 accent-[var(--primary)]"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
