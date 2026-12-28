import React from "react";
import { ChevronRight, Dumbbell, FileText, Play, ShoppingBag, Trophy } from "lucide-react";
import type { ProgramProgressItem } from "../../types";

export const AthleteGreetingCard = React.memo(function AthleteGreetingCard({
  athleteHandle,
  fitnessGoals,
  photoURL,
  avatarInitial,
  isPrem,
  onOpenProfile,
}: {
  athleteHandle: string;
  fitnessGoals?: string;
  photoURL?: string | null;
  avatarInitial: string;
  isPrem: boolean;
  onOpenProfile: () => void;
}) {
  return (
    <section className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-4 flex items-center justify-between gap-3">
      <div className="min-w-0 space-y-0.5">
        <h2 className="text-[18px] sm:text-[20px] font-bold tracking-tight text-[var(--text)] dark:text-white truncate">
          Welcome back, {athleteHandle}
        </h2>
        <p className="text-xs text-[var(--text-muted)] dark:text-[#A3A3A3] truncate">
          {fitnessGoals || "Ready for today's focused training session."}
        </p>
      </div>

      <button
        type="button"
        onClick={onOpenProfile}
        aria-label="Open athlete profile"
        className="shrink-0 flex items-center gap-2.5 p-1.5 pr-3 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.06] border border-[var(--border)] dark:border-white/12 hover:border-[#E53935]/60 transition cursor-pointer"
      >
        {photoURL ? (
          <img
            src={photoURL}
            alt={athleteHandle}
            decoding="async"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-xl object-cover border border-[#E53935]"
          />
        ) : (
          <div className="w-10 h-10 rounded-xl bg-[#E53935] text-white flex items-center justify-center font-black text-sm uppercase">
            {avatarInitial}
          </div>
        )}
        <div className="hidden sm:block text-left">
          <span className="text-xs font-bold text-[var(--text)] dark:text-white block leading-tight">
            Profile
          </span>
          <span className="text-[10px] text-[var(--text-muted)] dark:text-[#A3A3A3] block leading-tight">
            {isPrem ? "Premium" : "Free Tier"}
          </span>
        </div>
      </button>
    </section>
  );
});

export const TodaysWorkoutCard = React.memo(function TodaysWorkoutCard({
  todayProgramLabel,
  todayTargetTitle,
  primaryActiveProgram,
  isPrem,
  onContinue,
}: {
  todayProgramLabel: string;
  todayTargetTitle: string;
  primaryActiveProgram: ProgramProgressItem | null;
  isPrem: boolean;
  onContinue: () => void;
}) {
  return (
    <section className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#D50000] dark:text-[#E53935]">
            Today&apos;s Workout
          </span>
          <h3 className="text-lg font-bold tracking-tight text-[var(--text)] dark:text-white truncate">
            {todayProgramLabel}
          </h3>
          <p className="text-xs text-[var(--text-muted)] dark:text-[#A3A3A3] truncate">
            {(() => {
              const cleaned = String(todayTargetTitle || "").replace(/^(?:day\s+\d+\s*[:·-]\s*)+/i, "").trim();
              const dayNum = primaryActiveProgram?.currentDay || 1;
              if (!primaryActiveProgram) return cleaned || todayTargetTitle;
              return cleaned ? `Day ${dayNum}: ${cleaned}` : `Day ${dayNum}`;
            })()}
          </p>
        </div>

        <button
          type="button"
          onClick={onContinue}
          className="afh-btn-red-glow min-h-[46px] px-5 py-2.5 rounded-xl text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
        >
          <Play className="w-4 h-4 fill-white" />
          <span>{isPrem ? "Continue Workout" : "Start Free Workout"}</span>
        </button>
      </div>

      {primaryActiveProgram && (
        <div className="space-y-1.5 pt-2 border-t border-[var(--border)] dark:border-white/10">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-[var(--text-muted)] dark:text-[#A3A3A3] font-semibold">
              Active Challenge Progress
            </span>
            <span className="font-black text-[var(--text)] dark:text-white tabular-nums">
              {Math.round(primaryActiveProgram.progressPercent || 0)}%
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-[var(--surface-2)] dark:bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#E53935] rounded-full transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(4, primaryActiveProgram.progressPercent || 0))}%` }}
            />
          </div>
        </div>
      )}
    </section>
  );
});

export const StatsSummaryRow = React.memo(function StatsSummaryRow({
  totalLoggedWorkouts,
  recentCardioCount,
  latestWeight,
  setView,
  onSelectTrainingTab,
  onSelectBodyTab,
}: {
  totalLoggedWorkouts: number;
  recentCardioCount: number;
  latestWeight?: number | string | null;
  setView?: (v: string) => void;
  onSelectTrainingTab?: () => void;
  onSelectBodyTab?: () => void;
}) {
  return (
    <section className="grid grid-cols-3 gap-2.5 sm:gap-3">
      <button
        type="button"
        onClick={() => (onSelectTrainingTab ? onSelectTrainingTab() : setView?.("progress-tracker"))}
        className="p-3 sm:p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E53935]/50 text-left transition cursor-pointer min-w-0"
      >
        <span className="text-[10px] font-mono font-bold uppercase text-[var(--text-muted)] dark:text-[#A3A3A3] block truncate">
          Completed Drills
        </span>
        <span className="text-lg sm:text-xl font-black font-mono text-[var(--text)] dark:text-white tabular-nums mt-0.5 block truncate">
          {totalLoggedWorkouts}
        </span>
      </button>

      <button
        type="button"
        onClick={() => setView?.("cardio")}
        className="p-3 sm:p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E53935]/50 text-left transition cursor-pointer min-w-0"
      >
        <span className="text-[10px] font-mono font-bold uppercase text-[var(--text-muted)] dark:text-[#A3A3A3] block truncate">
          Cardio Logs
        </span>
        <span className="text-lg sm:text-xl font-black font-mono text-[var(--text)] dark:text-white tabular-nums mt-0.5 block truncate">
          {recentCardioCount}
        </span>
      </button>

      <button
        type="button"
        onClick={() => (onSelectBodyTab ? onSelectBodyTab() : setView?.("progress-tracker"))}
        className="p-3 sm:p-3.5 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E53935]/50 text-left transition cursor-pointer min-w-0"
      >
        <span className="text-[10px] font-mono font-bold uppercase text-[var(--text-muted)] dark:text-[#A3A3A3] block truncate">
          Current Weight
        </span>
        <span className="text-lg sm:text-xl font-black font-mono text-[var(--text)] dark:text-white tabular-nums mt-0.5 block truncate">
          {latestWeight ? `${latestWeight} kg` : "—"}
        </span>
      </button>
    </section>
  );
});

export const MyProgramsSection = React.memo(function MyProgramsSection({
  programs,
  isPrem,
  setView,
}: {
  programs: ProgramProgressItem[];
  isPrem: boolean;
  setView?: (v: string) => void;
}) {
  const visible = isPrem
    ? programs.slice(0, 2)
    : programs.filter((p) => String(p.programId || "").startsWith("free_")).slice(0, 2);

  return (
    <section className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Trophy className="w-4 h-4 text-[#8A6508] dark:text-[#D4AF37] shrink-0" />
          <h3 className="text-sm font-bold text-[var(--text)] dark:text-white truncate">My Programs</h3>
        </div>
        <button
          type="button"
          onClick={() => setView?.("training-hub")}
          className="text-xs font-bold text-[#D50000] dark:text-[#E53935] hover:text-[#B71C1C] dark:hover:text-[#ff605d] flex items-center gap-0.5 shrink-0 cursor-pointer"
        >
          <span>Training Hub</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.03] border border-dashed border-[var(--border)] dark:border-white/10 p-3.5 flex items-center justify-between gap-3">
          <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-snug">
            {isPrem
              ? "Explore your personalized Training Hub to pick a program."
              : "See your personalized recommendation, start Free Workout, or explore Premium plans."}
          </p>
          <button
            type="button"
            onClick={() => setView?.("training-hub")}
            className="shrink-0 min-h-[36px] px-3.5 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.08] hover:bg-neutral-200/70 dark:hover:bg-white/[0.14] border border-[var(--border)] dark:border-white/15 text-xs font-bold text-[var(--text)] dark:text-white cursor-pointer"
          >
            Training Hub
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {visible.map((prog) => {
            const pct = Math.min(100, Math.max(0, Math.round(prog.progressPercent || 0)));
            return (
              <button
                key={prog.programId}
                type="button"
                onClick={() => setView?.(prog.viewName || "challenges")}
                className="p-3.5 rounded-xl bg-[var(--surface-2)] dark:bg-white/[0.04] hover:bg-neutral-200/70 dark:hover:bg-white/[0.07] border border-[var(--border)] dark:border-white/10 hover:border-[#E53935]/50 text-left space-y-2 transition cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[var(--text)] dark:text-white line-clamp-1">
                      {prog.programTitle}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] dark:text-neutral-300 mt-0.5">
                      Day {prog.currentDay || 1}
                    </div>
                  </div>
                  <span className="text-xs font-bold text-[var(--text)] dark:text-white tabular-nums shrink-0">
                    {pct}%
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-neutral-300/70 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#E53935] rounded-full transition-all duration-300"
                    style={{ width: `${Math.max(4, pct)}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
});

export const ResourceShortcutsRow = React.memo(function ResourceShortcutsRow({
  setView,
}: {
  setView?: (v: string) => void;
}) {
  return (
    <section className="grid grid-cols-3 gap-2.5">
      <button
        type="button"
        onClick={() => setView?.("library")}
        data-testid="home-exercise-library-shortcut"
        className="p-3 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E53935]/50 flex items-center justify-between gap-1.5 text-left cursor-pointer min-w-0"
      >
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase text-[var(--text)] dark:text-white truncate">Library</div>
          <div className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 truncate hidden sm:block">Browse exercises</div>
        </div>
        <Dumbbell className="w-4 h-4 text-[#D50000] dark:text-[#E53935] shrink-0" />
      </button>

      <button
        type="button"
        onClick={() => setView?.("store")}
        className="p-3 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#E53935]/50 flex items-center justify-between gap-1.5 text-left cursor-pointer min-w-0"
      >
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase text-[var(--text)] dark:text-white truncate">Store</div>
          <div className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 truncate hidden sm:block">Gear &amp; apparel</div>
        </div>
        <ShoppingBag className="w-4 h-4 text-[#D50000] dark:text-[#E53935] shrink-0" />
      </button>

      <button
        type="button"
        onClick={() => setView?.("printable-pdfs")}
        className="p-3 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 hover:border-[#D4AF37]/50 flex items-center justify-between gap-1.5 text-left cursor-pointer min-w-0"
      >
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase text-[var(--text)] dark:text-white truncate">PDFs</div>
          <div className="text-[10px] text-[var(--text-muted)] dark:text-neutral-400 truncate hidden sm:block">Printable logs</div>
        </div>
        <FileText className="w-4 h-4 text-[#8A6508] dark:text-[#D4AF37] shrink-0" />
      </button>
    </section>
  );
});
