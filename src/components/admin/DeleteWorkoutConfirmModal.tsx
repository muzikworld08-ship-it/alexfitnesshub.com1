import React from "react";
import { AlertTriangle, Trash2, RefreshCw, X, ShieldAlert, Dumbbell, Sparkles, ArrowRight, Shuffle } from "lucide-react";

export interface DeleteWorkoutTarget {
  id: string;
  name: string;
  category?: string;
  muscleGroup?: string | string[];
  equipment?: string | string[];
  sets?: number | string;
  reps?: string;
  programName?: string;
  dayNumber?: number;
}

export interface ExerciseUsageNotice {
  programLevelCount: number;
  totalOccurrences: number;
  programLevelLabels: string[];
}

interface DeleteWorkoutConfirmModalProps {
  isOpen: boolean;
  target: DeleteWorkoutTarget | null;
  isLoading?: boolean;
  usageSummary?: ExerciseUsageNotice | null;
  onConfirm: () => void | Promise<void>;
  onDeleteOnly?: () => void | Promise<void>;
  onGlobalDelete?: () => void | Promise<void>;
  onAutoReplace?: () => void | Promise<void>;
  onChooseReplacement?: () => void;
  onCancel: () => void;
}

export default function DeleteWorkoutConfirmModal({
  isOpen,
  target,
  isLoading = false,
  usageSummary = null,
  onConfirm,
  onDeleteOnly,
  onGlobalDelete,
  onAutoReplace,
  onChooseReplacement,
  onCancel
}: DeleteWorkoutConfirmModalProps) {
  if (!isOpen || !target) return null;

  // Direct action triggers: invoke delete/replace action directly so target data is preserved
  const handleTriggerAutoReplace = () => {
    if (onAutoReplace) {
      onAutoReplace();
    }
  };

  const handleTriggerDeleteOnly = () => {
    const action = onDeleteOnly || onConfirm;
    if (action) {
      action();
    }
  };

  const handleTriggerGlobalDelete = () => {
    if (onGlobalDelete) {
      onGlobalDelete();
    }
  };

  const handleTriggerChooseReplacement = () => {
    if (onChooseReplacement) {
      onChooseReplacement();
    }
  };

  const muscles = Array.isArray(target.muscleGroup) 
    ? target.muscleGroup.join(", ") 
    : target.muscleGroup || "Target Musculature";

  const equipmentStr = Array.isArray(target.equipment)
    ? target.equipment.join(", ")
    : target.equipment || "Standard Equipment";

  const hasAutoReplace = typeof onAutoReplace === "function";

  return (
    <div className="fixed inset-0 z-[80] bg-black/70 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-100">
      <div 
        className="bg-white dark:bg-neutral-900 border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-6 sm:p-7 shadow-2xl space-y-5 text-[#171717] dark:text-neutral-100 animate-in zoom-in-95 duration-100"
        role="dialog"
        aria-modal="true"
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E5E5E5] dark:border-neutral-800">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-500/30 flex items-center justify-center text-red-600 dark:text-red-400 shrink-0 shadow-inner">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-[#171717] dark:text-white tracking-tight">
                Confirm Workout Removal
              </h3>
              <p className="text-xs text-[#555555] dark:text-neutral-400 font-medium">
                Admin Safeguard & Dynamic Library Replacement
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white p-1.5 rounded-lg hover:bg-[#F5F5F5] dark:hover:bg-neutral-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Workout Details Preview Card */}
        <div className="bg-[#F7F7F7] dark:bg-neutral-950 border border-[#E5E5E5] dark:border-neutral-800/80 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wider text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/40 px-2 py-0.5 rounded-md">
              Target for Removal
            </span>
            {target.dayNumber ? (
              <span className="text-xs font-mono text-[#555555] dark:text-neutral-400 font-bold">
                Day {target.dayNumber} {target.programName ? `• ${target.programName}` : ""}
              </span>
            ) : null}
          </div>

          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-white dark:bg-neutral-900 border border-[#E5E5E5] dark:border-transparent flex items-center justify-center text-[#555555] dark:text-neutral-400 shrink-0">
              <Dumbbell className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-black text-[#171717] dark:text-white truncate">
                {target.name}
              </h4>
              <p className="text-xs text-[#555555] dark:text-neutral-400 mt-0.5 truncate">
                <span className="text-[#333333] dark:text-neutral-300 font-medium">{target.category || "General"}</span>
                {" • "}
                <span>{muscles}</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#E5E5E5] dark:border-neutral-800/60 text-[11px]">
            <div>
              <span className="text-[#666666] dark:text-neutral-500 block">Sets × Reps:</span>
              <span className="font-mono text-[#171717] dark:text-neutral-200 font-bold">
                {target.sets || 3} sets × {target.reps || "10-12"}
              </span>
            </div>
            <div>
              <span className="text-[#666666] dark:text-neutral-500 block">Equipment:</span>
              <span className="text-[#333333] dark:text-neutral-300 font-medium truncate block">
                {equipmentStr}
              </span>
            </div>
          </div>
        </div>

        {/* Action Strategy Selection */}
        {hasAutoReplace ? (
          <div className="space-y-3">
            <p className="text-xs text-[#555555] dark:text-neutral-400 font-medium">
              Choose your workout removal strategy:
            </p>

            {/* 1. Remove From This Routine Day Only (Primary Safe Action) */}
            <button
              type="button"
              onClick={handleTriggerDeleteOnly}
              className="w-full text-left p-3.5 rounded-2xl bg-red-50 dark:bg-gradient-to-r dark:from-red-950/70 dark:to-red-900/40 border border-red-300 dark:border-red-500/50 hover:border-red-500 hover:bg-red-100/80 dark:hover:bg-red-950/90 transition-all group cursor-pointer shadow-sm dark:shadow-lg dark:shadow-red-950/30"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0 shadow-md">
                    <Trash2 className="w-4 h-4 text-white" />
                  </div>
                  <div>
                    <h5 className="text-xs font-black text-red-900 dark:text-red-200 uppercase tracking-wider flex flex-wrap items-center gap-1.5">
                      Remove From This Routine Only
                      <span className="text-[10px] font-mono text-red-700 dark:text-red-300 bg-white dark:bg-red-950 px-1.5 py-0.2 rounded font-bold border border-red-200 dark:border-red-800/50">
                        This Day/Tier
                      </span>
                    </h5>
                    <p className="text-[11px] text-[#444444] dark:text-neutral-300 mt-0.5">
                      Removes this drill from this program routine day &amp; tier without deleting it from the exercise library or other programs.
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-red-600 dark:text-red-400 opacity-80 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
            </button>

            {/* 2. Dynamic Library Replacement (Alternative) */}
            <button
              type="button"
              onClick={handleTriggerAutoReplace}
              className="w-full text-left p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-neutral-950/60 border border-[#E5E5E5] dark:border-neutral-800 hover:border-emerald-400 dark:hover:border-emerald-500/50 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-all group cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-white dark:bg-neutral-800 border border-[#E5E5E5] dark:border-transparent text-[#555555] dark:text-neutral-400 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 group-hover:bg-emerald-100 dark:group-hover:bg-emerald-950/50 flex items-center justify-center shrink-0 transition">
                    <Shuffle className="w-4 h-4" />
                  </div>
                  <div>
                    <h5 className="text-xs font-black text-[#171717] dark:text-neutral-300 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 uppercase tracking-wider">
                      Auto-Replace with Matching Drill
                    </h5>
                    <p className="text-[11px] text-[#555555] dark:text-neutral-400 mt-0.5">
                      Swaps this workout for an authentic matching exercise from the library with GIF.
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#777777] dark:text-neutral-500 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0" />
              </div>
            </button>

            {/* 3. Optional Global Archive & Delete Everywhere */}
            {onGlobalDelete && (
              <button
                type="button"
                onClick={handleTriggerGlobalDelete}
                className="w-full text-left p-3 rounded-2xl bg-[#F7F7F7] dark:bg-neutral-950/40 border border-[#E5E5E5] dark:border-neutral-800 hover:border-rose-300 dark:hover:border-rose-500/40 hover:bg-rose-50 dark:hover:bg-rose-950/20 transition-all group cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-white dark:bg-neutral-800 border border-[#E5E5E5] dark:border-transparent text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                      <AlertTriangle className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h5 className="text-[11px] font-black text-rose-700 dark:text-rose-300 uppercase tracking-wider">
                        Archive &amp; Delete From Entire Platform
                      </h5>
                      <p className="text-[10px] text-[#555555] dark:text-neutral-400 mt-0.5">
                        Removes across all programs and archives in Deleted Exercises (restorable anytime).
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#777777] dark:text-neutral-500 group-hover:text-rose-600 dark:group-hover:text-rose-400 shrink-0" />
                </div>
              </button>
            )}

            {/* Manual Replacement Link */}
            {onChooseReplacement && (
              <div className="pt-1 flex items-center justify-between gap-2 flex-wrap text-xs">
                <button
                  type="button"
                  onClick={handleTriggerChooseReplacement}
                  className="text-xs text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white underline underline-offset-4 transition cursor-pointer"
                >
                  Or choose a specific replacement drill manually...
                </button>
                <button
                  type="button"
                  onClick={onCancel}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#EAEAEA] dark:bg-neutral-800 hover:bg-[#DEDEDE] dark:hover:bg-neutral-700 text-[#171717] dark:text-neutral-300 font-bold text-xs transition cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        ) : (
          /* General Workout Library Deletion Mode (Soft Archive with Restore) */
          <div className="space-y-4 pt-1">
            {usageSummary && usageSummary.programLevelCount > 0 && (
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/40 text-left space-y-2">
                <p className="text-xs font-black text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>Used in {usageSummary.programLevelCount} {usageSummary.programLevelCount === 1 ? "program/level" : "programs/levels"}</span>
                </p>
                <div className="max-h-28 overflow-y-auto flex flex-wrap gap-1.5">
                  {usageSummary.programLevelLabels.map((lbl) => (
                    <span
                      key={lbl}
                      className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-white dark:bg-neutral-900 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200"
                    >
                      {lbl}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 text-left">
              <p className="text-xs text-[#333333] dark:text-neutral-300 font-medium">
                Archive and remove <strong className="text-[#171717] dark:text-white font-bold">{target.name}</strong> from the active exercise library?
              </p>
              <p className="text-[11px] text-[#555555] dark:text-neutral-400 mt-1">
                It will immediately disappear from all athlete programs and search results. An archived snapshot is saved in Deleted Exercises so you can restore it anytime.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[40px] px-4 py-2.5 rounded-xl bg-[#EAEAEA] dark:bg-neutral-800 hover:bg-[#DEDEDE] dark:hover:bg-neutral-700 text-[#171717] dark:text-neutral-300 font-bold text-xs transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleTriggerDeleteOnly}
                className="min-h-[40px] px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-black text-xs uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-red-950/40 active:scale-95"
              >
                <Trash2 className="w-4 h-4 text-white" />
                <span>{usageSummary && usageSummary.programLevelCount > 0 ? "Remove everywhere" : "Archive & Delete"}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
