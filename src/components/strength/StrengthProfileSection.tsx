import React, { useEffect, useState } from "react";
import { Award, ChevronRight, Trophy } from "lucide-react";
import {
  listUserAchievements,
  listUserStrengthRecords,
} from "../../services/strengthService";
import type { StrengthAchievement, StrengthRecord } from "../../types/strength";

interface StrengthProfileSectionProps {
  userId?: string;
  onOpenStrengthCenter: () => void;
}

export default function StrengthProfileSection({
  userId,
  onOpenStrengthCenter,
}: StrengthProfileSectionProps) {
  const [records, setRecords] = useState<StrengthRecord[]>([]);
  const [badges, setBadges] = useState<StrengthAchievement[]>([]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    Promise.all([
      listUserStrengthRecords(userId),
      listUserAchievements(userId),
    ]).then(([r, b]) => {
      if (!active) return;
      setRecords(r.filter((x) => x.verificationStatus === "verified").slice(0, 3));
      setBadges(b.slice(0, 4));
    });
    return () => {
      active = false;
    };
  }, [userId]);

  return (
    <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[#D4AF37]" />
          <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
            Strength Profile
          </h3>
        </div>
        <button
          type="button"
          onClick={onOpenStrengthCenter}
          className="inline-flex items-center gap-0.5 text-xs font-bold text-[var(--primary)] cursor-pointer"
        >
          <span>Open Rankings</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {records.length === 0 && badges.length === 0 ? (
        <p className="text-xs text-[var(--fg-muted)]">
          Submit your first lift, calisthenics set, or cardio time trial to earn verified badges and rankings.
        </p>
      ) : (
        <div className="space-y-2">
          {records.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {records.map((r) => (
                <div key={r.id} className="rounded-xl bg-[#191919] border border-[#2C2C2C] p-3 text-white">
                  <p className="text-[11px] text-neutral-400 truncate">{r.exerciseName}</p>
                  <p className="text-sm font-black text-[#E10600]">{r.displayValue}</p>
                </div>
              ))}
            </div>
          )}
          {badges.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {badges.map((b) => (
                <span
                  key={b.id}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[11px] font-bold text-[#8A6508] dark:text-[#F4D06F]"
                >
                  <Award className="w-3 h-3 text-[#D4AF37]" /> {b.badgeTitle}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
