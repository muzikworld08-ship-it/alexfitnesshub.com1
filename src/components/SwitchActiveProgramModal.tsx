import React from "react";
import { ArrowRight, History, ShieldAlert, X } from "lucide-react";

interface SwitchActiveProgramModalProps {
  open: boolean;
  currentProgramTitle: string;
  currentProgramDay?: number;
  currentProgramPercent?: number;
  nextProgramTitle: string;
  nextProgramDuration?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function SwitchActiveProgramModal({
  open,
  currentProgramTitle,
  currentProgramDay = 1,
  currentProgramPercent = 0,
  nextProgramTitle,
  nextProgramDuration,
  onConfirm,
  onCancel,
}: SwitchActiveProgramModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="switch-active-program-title"
      className="fixed inset-0 z-[150] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] border border-[var(--line)] shadow-2xl overflow-hidden text-[var(--fg)]">
        <div className="px-5 py-4 bg-[var(--surface-2)] border-b border-[var(--line)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#E10600]/15 border border-[#E10600]/35 text-[#E10600] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4.5 h-4.5" />
            </span>
            <h2
              id="switch-active-program-title"
              className="text-sm font-black uppercase tracking-wide text-[var(--fg)] truncate"
            >
              Switch Active Program?
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation"
            className="w-9 h-9 rounded-full bg-[var(--surface)] border border-[var(--line)] text-[var(--fg-muted)] hover:text-[var(--fg)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs sm:text-sm text-[var(--fg-muted)] leading-relaxed">
            You currently have an active program in progress. Starting a new primary program will update your active training focus:
          </p>

          <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-3.5 space-y-2.5">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)] block">
                Current Active Program
              </span>
              <p className="text-sm font-black text-[var(--fg)] leading-snug mt-0.5">
                {currentProgramTitle}
              </p>
              <p className="text-[11px] font-semibold text-[var(--fg-muted)] tabular-nums mt-0.5">
                Day {currentProgramDay} · {Math.round(currentProgramPercent)}% completed
              </p>
            </div>

            <div className="border-t border-dashed border-[var(--line)] pt-2.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#E10600] block">
                New Active Program
              </span>
              <p className="text-sm font-black text-[var(--fg)] leading-snug mt-0.5">
                {nextProgramTitle}
              </p>
              {nextProgramDuration && (
                <p className="text-[11px] font-semibold text-[var(--fg-muted)] mt-0.5">
                  {nextProgramDuration}
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 flex items-start gap-2.5">
            <History className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <p className="text-[11px] font-semibold text-[var(--fg)] leading-snug">
              Your previous workout logs, completed days, and program progress will stay safely saved. You can switch back anytime.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[46px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-black uppercase tracking-wider text-[var(--fg)] hover:border-[var(--fg-muted)] transition cursor-pointer"
            >
              Keep Current
            </button>
            <button
              type="button"
              onClick={onConfirm}
              className="min-h-[46px] px-4 rounded-xl bg-[#E10600] hover:bg-[#C00500] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer shadow-sm"
            >
              <span>Switch Program</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
