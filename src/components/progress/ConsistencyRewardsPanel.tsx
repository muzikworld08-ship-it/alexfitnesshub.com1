import React, { useEffect, useState } from "react";
import { Award, Flame, Star } from "lucide-react";
import {
  CONSISTENCY_BADGES,
  computeLevelFromXp,
  loadUserRewards,
  type ConsistencyRewardState,
} from "../../services/rewardsService";
import { AnimatedCounter } from "../ui/InteractivePrimitives";
import { subscribeAuthUid } from "../../lib/firebase";

interface ConsistencyRewardsPanelProps {
  userId?: string;
}

export default function ConsistencyRewardsPanel({ userId }: ConsistencyRewardsPanelProps) {
  const [state, setState] = useState<ConsistencyRewardState | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const unsubscribe = subscribeAuthUid((authUid) => {
      if (!active) return;
      if (!authUid || authUid !== userId) {
        setState({
          userId,
          xp: 0,
          level: 1,
          currentStreak: 0,
          longestStreak: 0,
          totalCheckIns: 0,
          unlockedBadges: [],
        });
        return;
      }
      loadUserRewards(authUid).then((res) => {
        if (active) setState(res);
      });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [userId]);

  if (!state) {
    return <div className="h-32 rounded-2xl bg-[var(--surface-2)] animate-pulse" />;
  }

  const levelInfo = computeLevelFromXp(state.xp);

  return (
    <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Award className="w-4 h-4 text-[#D4AF37]" />
          <h2 className="text-base font-black uppercase tracking-tight text-[var(--fg)]">
            Consistency Rewards
          </h2>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#8A6508] dark:text-[#F4D06F]">
          <Star className="w-3.5 h-3.5 text-[#D4AF37]" /> Level {levelInfo.level}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-[var(--surface-2)] p-2.5">
          <p className="text-base font-black text-[var(--fg)]">
            <AnimatedCounter value={state.xp} />
          </p>
          <p className="text-[10px] text-[var(--fg-muted)]">XP</p>
        </div>
        <div className="rounded-xl bg-[var(--surface-2)] p-2.5">
          <p className="text-base font-black text-[var(--primary)] inline-flex items-center gap-1">
            <Flame className="w-3.5 h-3.5" />
            <AnimatedCounter value={state.currentStreak} />
          </p>
          <p className="text-[10px] text-[var(--fg-muted)]">Streak</p>
        </div>
        <div className="rounded-xl bg-[var(--surface-2)] p-2.5">
          <p className="text-base font-black text-[var(--fg)]">
            <AnimatedCounter value={state.longestStreak} />
          </p>
          <p className="text-[10px] text-[var(--fg-muted)]">Best</p>
        </div>
      </div>

      <div className="space-y-1">
        <div className="flex justify-between text-[11px] font-semibold text-[var(--fg-muted)]">
          <span>Level {levelInfo.level} progress</span>
          <span className="tabular-nums">{state.xp} / {levelInfo.nextLevelXp} XP</span>
        </div>
        <div className="h-2 rounded-full bg-[var(--surface-2)] overflow-hidden">
          <div
            className="h-full bg-[var(--primary)] rounded-full transition-all duration-300"
            style={{ width: `${Math.max(4, levelInfo.progressPct)}%` }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {CONSISTENCY_BADGES.map((badge) => {
          const earned = state.unlockedBadges.includes(badge.id);
          return (
            <div
              key={badge.id}
              className={`rounded-xl border p-3 flex items-start gap-2.5 ${
                earned
                  ? "border-[#D4AF37]/60 bg-[#D4AF37]/10"
                  : "border-[var(--line)] bg-[var(--surface-2)] opacity-70"
              }`}
            >
              <Award
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  earned ? "text-[#D4AF37]" : "text-[var(--fg-subtle)]"
                }`}
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--fg)]">{badge.title}</p>
                <p className="text-[11px] text-[var(--fg-muted)]">{badge.desc}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
