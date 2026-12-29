import React, { useEffect, useState } from "react";
import { Calendar, CheckCircle2, Flame, Moon } from "lucide-react";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../../lib/firebase";
import { saveLocalDailyCheckIn, type DailyCheckInSnapshot } from "../../utils/bodyNeedsEngine";
import { triggerRecordHaptic } from "../ui/InteractivePrimitives";
import { getLocalDateKey } from "../../utils/timezone";

interface DailyCheckInCardProps {
  userId?: string;
  streakCount?: number;
  onSaved?: (checkIn: DailyCheckInSnapshot) => void;
  onQuickPrompt?: (prompt: string) => void;
}

export default function DailyCheckInCard({
  userId,
  streakCount = 0,
  onSaved,
  onQuickPrompt,
}: DailyCheckInCardProps) {
  const todayKey = getLocalDateKey(Date.now());
  const isMonday = new Date().getDay() === 1;
  const [sleepHours, setSleepHours] = useState(7);
  const [sorenessLevel, setSorenessLevel] = useState(2);
  const [energyLevel, setEnergyLevel] = useState(3);
  const [stressLevel, setStressLevel] = useState(2);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    getDoc(doc(db, "coach_checkins", `${userId}_${todayKey}`))
      .then((snap) => {
        if (!active || !snap.exists()) return;
        const d = snap.data() as Partial<DailyCheckInSnapshot>;
        if (typeof d.sleepHours === "number") setSleepHours(d.sleepHours);
        if (typeof d.sorenessLevel === "number") setSorenessLevel(d.sorenessLevel);
        if (typeof d.energyLevel === "number") setEnergyLevel(d.energyLevel);
        if (typeof d.stressLevel === "number") setStressLevel(d.stressLevel);
        setSaved(true);
      })
      .catch((err) => handleFirestoreError(err, OperationType.GET, `coach_checkins/${userId}_${todayKey}`));
    return () => {
      active = false;
    };
  }, [userId, todayKey]);

  const handleSave = async () => {
    if (!userId) return;
    setSaving(true);
    const snapshot: DailyCheckInSnapshot = {
      date: todayKey,
      sleepHours,
      sorenessLevel,
      energyLevel,
      stressLevel,
    };
    try {
      await setDoc(
        doc(db, "coach_checkins", `${userId}_${todayKey}`),
        { ...snapshot, userId, updatedAt: serverTimestamp() },
        { merge: true }
      );
      saveLocalDailyCheckIn(userId, snapshot);
      setSaved(true);
      onSaved?.(snapshot);
      triggerRecordHaptic([14, 18, 14]);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `coach_checkins/${userId}_${todayKey}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Moon className="w-4 h-4 text-[var(--primary)]" />
          <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
            Daily Check-In
          </h3>
        </div>
        {saved && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--success)]">
            <CheckCircle2 className="w-3.5 h-3.5" /> Logged
          </span>
        )}
      </div>

      {/* Smart streak-protection & Monday review nudges */}
      {streakCount >= 3 && !saved && (
        <div className="rounded-xl bg-[var(--warning)]/12 border border-[var(--warning)]/40 px-3 py-2 text-[11px] text-[var(--fg)] flex items-center gap-2">
          <Flame className="w-4 h-4 text-[var(--warning)] shrink-0" />
          <span>Protect your {streakCount}-day streak — take 15 seconds to check in today.</span>
        </div>
      )}
      {isMonday && (
        <div className="rounded-xl bg-[var(--info)]/12 border border-[var(--info)]/40 px-3 py-2 text-[11px] text-[var(--fg)] flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-[var(--info)] shrink-0" />
            Monday Weekly Review is ready.
          </span>
          {onQuickPrompt && (
            <button
              type="button"
              onClick={() => onQuickPrompt("Give me a brief Monday weekly review and 3 focus goals for this week.")}
              className="font-bold text-[var(--info)] shrink-0 cursor-pointer"
            >
              Review
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 text-xs">
        <label className="space-y-1">
          <span className="font-bold text-[var(--fg)] flex justify-between">
            <span>Sleep</span>
            <span className="tabular-nums text-[var(--primary)]">{sleepHours}h</span>
          </span>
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
        <label className="space-y-1">
          <span className="font-bold text-[var(--fg)] flex justify-between">
            <span>Soreness</span>
            <span className="tabular-nums text-[var(--primary)]">{sorenessLevel}/5</span>
          </span>
          <input
            type="range"
            min={1}
            max={5}
            step={1}
            value={sorenessLevel}
            onChange={(e) => setSorenessLevel(Number(e.target.value))}
            className="w-full accent-[var(--primary)]"
          />
        </label>
        <label className="space-y-1">
          <span className="font-bold text-[var(--fg)] flex justify-between">
            <span>Energy</span>
            <span className="tabular-nums text-[var(--primary)]">{energyLevel}/5</span>
          </span>
          <input
            type="range"
            min={1}
            max={5}
            step={1}
            value={energyLevel}
            onChange={(e) => setEnergyLevel(Number(e.target.value))}
            className="w-full accent-[var(--primary)]"
          />
        </label>
        <label className="space-y-1">
          <span className="font-bold text-[var(--fg)] flex justify-between">
            <span>Stress</span>
            <span className="tabular-nums text-[var(--primary)]">{stressLevel}/5</span>
          </span>
          <input
            type="range"
            min={1}
            max={5}
            step={1}
            value={stressLevel}
            onChange={(e) => setStressLevel(Number(e.target.value))}
            className="w-full accent-[var(--primary)]"
          />
        </label>
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          disabled={saving || !userId}
          onClick={() => void handleSave()}
          className="flex-1 min-w-[140px] h-10 rounded-xl bg-[var(--primary)] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
        >
          {saving ? "Saving..." : saved ? "Update Check-In" : "Save Check-In"}
        </button>
        {onQuickPrompt && (
          <button
            type="button"
            onClick={() =>
              onQuickPrompt(
                `My check-in today: sleep ${sleepHours}h, soreness ${sorenessLevel}/5, energy ${energyLevel}/5, stress ${stressLevel}/5. What should I adjust today?`
              )
            }
            className="h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer"
          >
            Tailor today
          </button>
        )}
      </div>
    </section>
  );
}
