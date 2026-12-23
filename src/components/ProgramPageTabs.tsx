import React from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  BarChart3,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Info,
  ListChecks,
  Lock
} from "lucide-react";
import { formatProgramStartDate, getProgramDayDateInfo } from "../utils/programDates";

export type ProgramTabId = "overview" | "schedule" | "stats" | "checklist";

const PROGRAM_TABS: { id: ProgramTabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview", icon: Info },
  { id: "schedule", label: "Schedule", icon: Calendar },
  { id: "stats", label: "Stats", icon: BarChart3 },
  { id: "checklist", label: "Checklist", icon: ListChecks }
];

export interface ProgramTabBarProps {
  activeTab: ProgramTabId;
  onChange: (tab: ProgramTabId) => void;
}

export function ProgramTabBar({ activeTab, onChange }: ProgramTabBarProps) {
  return (
    <div
      role="tablist"
      aria-label="Program sections"
      className="w-full rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-1 grid grid-cols-4 gap-1"
    >
      {PROGRAM_TABS.map((tab) => {
        const IconComp = tab.icon;
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`min-h-[44px] px-1.5 rounded-xl text-[10px] sm:text-xs font-black uppercase tracking-tight flex flex-col sm:flex-row items-center justify-center gap-1 transition-colors cursor-pointer ${
              isActive
                ? "bg-[var(--primary)] text-white shadow-xs"
                : "text-[var(--fg-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--fg)]"
            }`}
          >
            <IconComp className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate max-w-full">{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function ProgramTabPanel({
  panelKey,
  children
}: {
  panelKey: string;
  children: React.ReactNode;
}) {
  const prefersReducedMotion = useReducedMotion();
  return (
    <motion.div
      key={panelKey}
      initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: prefersReducedMotion ? 0.01 : 0.16, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-3"
    >
      {children}
    </motion.div>
  );
}

export interface ProgramStatsPanelProps {
  totalSessions: number;
  completedCount: number;
  currentDay: number;
  progressPercent: number;
  enrolled: boolean;
  enrolledAt?: string | null;
  timeZone?: string | null;
  isCoolingDown?: boolean;
  unlockCountdown?: string;
}

export function ProgramStatsPanel({
  totalSessions,
  completedCount,
  currentDay,
  progressPercent,
  enrolled,
  enrolledAt,
  timeZone,
  isCoolingDown = false,
  unlockCountdown
}: ProgramStatsPanelProps) {
  const safeTotal = Math.max(0, totalSessions);
  const safeDone = Math.max(0, completedCount);
  const remaining = Math.max(0, safeTotal - safeDone);
  const pct = Math.min(100, Math.max(0, Math.round(progressPercent)));
  const startLabel = enrolled ? formatProgramStartDate(enrolledAt, timeZone) : null;

  return (
    <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-black uppercase tracking-wider text-[var(--fg)]">
          Program Stats
        </h2>
        <span className="text-xs font-bold text-[var(--fg-muted)] tabular-nums">
          {pct}% complete
        </span>
      </div>

      <div className="h-2.5 w-full rounded-full bg-[var(--surface-2)] border border-[var(--line)] overflow-hidden">
        <div
          className="h-full rounded-full bg-[var(--primary)] transition-all duration-300"
          style={{ width: `${pct > 0 ? Math.max(4, pct) : 0}%` }}
        />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            Completed
          </p>
          <p className="text-xl font-black text-[var(--success)] tabular-nums mt-0.5">
            {safeDone}
          </p>
        </div>
        <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            Remaining
          </p>
          <p className="text-xl font-black text-[var(--fg)] tabular-nums mt-0.5">
            {remaining}
          </p>
        </div>
        <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            Current Day
          </p>
          <p className="text-xl font-black text-[var(--fg)] tabular-nums mt-0.5">
            {enrolled ? `Day ${Math.max(1, currentDay)}` : "—"}
          </p>
        </div>
        <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3">
          <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            Total Days
          </p>
          <p className="text-xl font-black text-[var(--fg)] tabular-nums mt-0.5">
            {safeTotal || "—"}
          </p>
        </div>
      </div>

      <div className="space-y-2 pt-1 border-t border-[var(--line)] text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[var(--fg-muted)] font-medium">Start date</span>
          <span className="text-[var(--fg)] font-bold">
            {startLabel || "Not started yet"}
          </span>
        </div>
        {isCoolingDown && unlockCountdown && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--fg-muted)] font-medium inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[var(--warning)]" />
              Next day unlocks in
            </span>
            <span className="text-[var(--fg)] font-bold font-mono tabular-nums">
              {unlockCountdown}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}

export interface ProgramChecklistItem {
  id: string;
  dayNumber: number;
  title: string;
  completed: boolean;
  locked: boolean;
}

export interface ProgramChecklistPanelProps {
  items: ProgramChecklistItem[];
  enrolled: boolean;
  enrolledAt?: string | null;
  timeZone?: string | null;
  savingId?: string | null;
  onSelectDay?: (item: ProgramChecklistItem) => void;
}

export function ProgramChecklistPanel({
  items,
  enrolled,
  enrolledAt,
  timeZone,
  savingId,
  onSelectDay
}: ProgramChecklistPanelProps) {
  if (items.length === 0) {
    return (
      <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-6 text-center space-y-2">
        <ListChecks className="w-8 h-8 text-[var(--primary)] mx-auto" />
        <h3 className="text-sm font-black uppercase tracking-wider text-[var(--fg)]">
          No Checklist Items Yet
        </h3>
        <p className="text-xs text-[var(--fg-muted)] max-w-sm mx-auto">
          Daily workout checklist items will appear here once sessions are assigned to this program.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden">
      <div className="px-4 py-3 border-b border-[var(--line)] flex items-center justify-between gap-2">
        <h2 className="text-sm font-black uppercase tracking-wider text-[var(--fg)]">
          Checklist
        </h2>
        <span className="text-xs font-bold text-[var(--fg-muted)] tabular-nums">
          {items.filter((i) => i.completed).length} / {items.length} done
        </span>
      </div>

      <div className="divide-y divide-[var(--line)]">
        {items.map((item) => {
          const dateInfo = enrolled
            ? getProgramDayDateInfo(enrolledAt, item.dayNumber, timeZone)
            : null;
          const isSaving = savingId === item.id;

          if (item.locked) {
            return (
              <div
                key={item.id}
                aria-disabled="true"
                className="px-4 py-3 flex items-center justify-between gap-3 bg-[var(--surface-2)]/60 select-none"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Lock className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--fg-muted)]">
                      Day {item.dayNumber}
                    </p>
                    {dateInfo && (
                      <p className="text-[11px] text-[var(--fg-subtle)]">
                        {dateInfo.fullLabel}
                      </p>
                    )}
                  </div>
                </div>
                <span className="text-[11px] font-bold text-[var(--fg-muted)] shrink-0">
                  Locked
                </span>
              </div>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              disabled={isSaving || !onSelectDay}
              onClick={() => onSelectDay?.(item)}
              className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-2)] transition-colors cursor-pointer disabled:cursor-default"
            >
              <div className="flex items-center gap-3 min-w-0">
                {item.completed ? (
                  <CheckCircle2 className="w-5 h-5 text-[var(--success)] shrink-0" />
                ) : (
                  <Circle className="w-5 h-5 text-[var(--fg-muted)] shrink-0" />
                )}
                <div className="min-w-0">
                  <p
                    className={`text-xs font-bold truncate ${
                      item.completed ? "text-[var(--fg-muted)] line-through" : "text-[var(--fg)]"
                    }`}
                  >
                    Day {item.dayNumber} · {item.title}
                  </p>
                  {dateInfo && (
                    <p className="text-[11px] text-[var(--fg-muted)]">
                      {dateInfo.fullLabel}
                      {dateInfo.isToday ? " · Today" : ""}
                    </p>
                  )}
                </div>
              </div>
              <span
                className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0 border ${
                  item.completed
                    ? "bg-[var(--success)]/15 border-[var(--success)]/35 text-[var(--success)]"
                    : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg)]"
                }`}
              >
                {isSaving ? "Saving" : item.completed ? "Done" : "Open"}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
