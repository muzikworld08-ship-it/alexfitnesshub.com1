import React, { useMemo, useState } from "react";
import { doc, setDoc } from "firebase/firestore";
import { Check, Edit3, Loader2, Sparkles, X } from "lucide-react";
import { db, isMockFirebase } from "../../lib/firebase";
import {
  buildLocalLifestyleInsights,
  hasAnyLifestyleHabitsData,
  normalizeLifestyleHabits,
  type LifestyleHabits,
} from "../../constants/lifestyleHabits";
import StepLifestyleHabits from "../onboarding/steps/StepLifestyleHabits";
import type { UserProfile } from "../../types";

interface LifestyleHabitsCardProps {
  uid?: string;
  user: UserProfile | null;
  onSaved?: (next: LifestyleHabits) => void;
  onAskCoach?: (prompt: string) => void;
}

export default function LifestyleHabitsCard({
  uid,
  user,
  onSaved,
  onAskCoach,
}: LifestyleHabitsCardProps) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [draft, setDraft] = useState<LifestyleHabits>(() =>
    normalizeLifestyleHabits(user?.lifestyleHabits)
  );

  const hasSaved = hasAnyLifestyleHabitsData(user?.lifestyleHabits);
  const insights = useMemo(
    () => buildLocalLifestyleInsights(user?.lifestyleHabits, user?.fitnessGoals),
    [user?.lifestyleHabits, user?.fitnessGoals]
  );

  const openEditor = () => {
    setDraft(normalizeLifestyleHabits(user?.lifestyleHabits));
    setNotice(null);
    setEditing(true);
  };

  const handleSave = async () => {
    if (!uid) return;
    setSaving(true);
    setNotice(null);
    const cleaned = normalizeLifestyleHabits({
      ...draft,
      updatedAt: new Date().toISOString(),
    });
    try {
      if (db && !isMockFirebase) {
        await setDoc(
          doc(db, "users", uid),
          {
            lifestyleHabits: cleaned,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
      }
      try {
        localStorage.setItem(`afh_lifestyle_habits_${uid}`, JSON.stringify(cleaned));
      } catch {}
      onSaved?.(cleaned);
      setEditing(false);
      setNotice({ type: "ok", text: "Lifestyle habits saved for your AI Coach & Nutrition Hub." });
    } catch (err: any) {
      setNotice({
        type: "err",
        text: err?.message || "Could not save lifestyle habits. Please try again.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--primary)] shrink-0" />
            <h3 className="text-sm sm:text-base font-black text-[var(--fg)] tracking-tight">
              Lifestyle & Daily Habits
            </h3>
          </div>
          <p className="text-xs text-[var(--fg-muted)] mt-0.5 leading-snug">
            {hasSaved
              ? "Personalized guidance based on your everyday foods, cravings, and routines."
              : "Share a few everyday habits so your AI Coach can give practical, supportive tips."}
          </p>
        </div>

        {!editing && uid && (
          <button
            type="button"
            onClick={openEditor}
            className="min-h-[36px] px-3 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] text-xs font-bold text-[var(--fg)] inline-flex items-center gap-1.5 shrink-0 cursor-pointer hover:border-[var(--primary)]/50"
          >
            <Edit3 className="w-3.5 h-3.5 text-[var(--primary)]" />
            <span>{hasSaved ? "Edit" : "Set up"}</span>
          </button>
        )}
      </div>

      {notice && (
        <div
          className={`rounded-xl px-3 py-2 text-xs font-semibold ${
            notice.type === "ok"
              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25"
              : "bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/25"
          }`}
        >
          {notice.text}
        </div>
      )}

      {editing ? (
        <div className="space-y-4">
          <StepLifestyleHabits value={draft} onChange={setDraft} compact />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              disabled={saving}
              className="min-h-[42px] px-4 rounded-xl border border-[var(--line)] bg-[var(--surface-2)] text-xs font-bold text-[var(--fg)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="min-h-[42px] px-5 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>{saving ? "Saving..." : "Save Habits"}</span>
            </button>
          </div>
        </div>
      ) : hasSaved ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {insights.map((item, idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-3 space-y-1"
              >
                <span className="text-[10px] font-black uppercase tracking-wider text-[var(--primary)]">
                  {item.category}
                </span>
                <p className="text-xs font-black text-[var(--fg)]">{item.title}</p>
                <p className="text-[11px] text-[var(--fg-muted)] leading-relaxed">{item.tip}</p>
              </div>
            ))}
          </div>

          {onAskCoach && (
            <button
              type="button"
              onClick={() =>
                onAskCoach(
                  "Based on my Lifestyle & Daily Habits and my fitness goal, give me a supportive, practical plan for my eating habits, food choices, daily activity, and 2 simple habits worth improving."
                )
              }
              className="w-full min-h-[44px] rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Get Personalized Coaching Plan</span>
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
