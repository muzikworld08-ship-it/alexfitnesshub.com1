import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, RefreshCw, ShieldAlert, Sparkles, X } from "lucide-react";
import type { UserProfile } from "../../types";
import type { ProgramCatalogEntry } from "../../constants/programCatalog";
import {
  AI_CHALLENGE_EQUIPMENT_OPTIONS,
  AI_CHALLENGE_LEVEL_OPTIONS,
  type AiChallengeLevel,
} from "../../types/aiChallenge";
import { INJURY_FILTER_RULES } from "../../utils/injuryFilter";
import {
  deriveUserChallengePreferences,
  type UserChallengePreferences,
} from "../../services/aiChallengePrefUtils";

interface AiChallengeSetupModalProps {
  program: ProgramCatalogEntry;
  profile: Partial<UserProfile> | null | undefined;
  initialPreferences?: Partial<UserChallengePreferences> | null;
  submitting?: boolean;
  generationComplete?: boolean;
  error?: string | null;
  submitLabel?: string;
  onClose: () => void;
  onSubmit: (prefs: UserChallengePreferences) => void | Promise<void>;
}

function getGenerationStageLabel(pct: number): string {
  if (pct >= 100) return "Your personalized workouts are ready!";
  if (pct >= 82) return "Validating exercises & saving to your account...";
  if (pct >= 54) return "Building your tailored weekly workout split...";
  if (pct >= 24) return "Filtering verified exercises & real GIF demos...";
  return "Checking your level, equipment & safety profile...";
}

export const AiChallengeSetupModal: React.FC<AiChallengeSetupModalProps> = ({
  program,
  profile,
  initialPreferences,
  submitting = false,
  generationComplete = false,
  error = null,
  submitLabel = "Build My Week 1 Plan",
  onClose,
  onSubmit,
}) => {
  const challengeEnv =
    program.environment === "home" || program.environment === "gym"
      ? program.environment
      : "both";
  const aiConfig = program.aiConfig;

  const derived = useMemo(
    () => deriveUserChallengePreferences(profile, challengeEnv, aiConfig),
    [profile, challengeEnv, aiConfig]
  );

  const [prefs, setPrefs] = useState<UserChallengePreferences>(() => ({
    ...derived.preferences,
    ...(initialPreferences || {}),
  }));

  const [progressPct, setProgressPct] = useState(0);

  useEffect(() => {
    if (generationComplete) {
      setProgressPct(100);
      return;
    }
    if (!submitting) {
      setProgressPct(0);
      return;
    }
    setProgressPct((prev) => (prev < 1 ? 1 : prev));
    const timer = window.setInterval(() => {
      setProgressPct((prev) => {
        if (prev >= 94) return 94;
        const step = prev < 25 ? 4 : prev < 55 ? 3 : prev < 80 ? 2 : 1;
        return Math.min(94, prev + step);
      });
    }, 140);
    return () => window.clearInterval(timer);
  }, [submitting, generationComplete]);

  const showProgressLoader = (submitting || generationComplete) && !error;

  const supportedLevels: AiChallengeLevel[] =
    aiConfig?.supportedLevels && aiConfig.supportedLevels.length > 0
      ? aiConfig.supportedLevels
      : AI_CHALLENGE_LEVEL_OPTIONS;

  const allowedEquipment: string[] =
    aiConfig?.allowedEquipment && aiConfig.allowedEquipment.length > 0
      ? aiConfig.allowedEquipment
      : [...AI_CHALLENGE_EQUIPMENT_OPTIONS];

  const minFreq = Math.max(1, Math.min(7, Number(aiConfig?.weeklyFrequencyMin) || 3));
  const maxFreq = Math.max(minFreq, Math.min(7, Number(aiConfig?.weeklyFrequencyMax) || 5));

  const toggleEquipment = (eq: string) => {
    setPrefs((prev) => ({
      ...prev,
      equipment: prev.equipment.includes(eq)
        ? prev.equipment.filter((item) => item !== eq)
        : [...prev.equipment, eq],
    }));
  };

  const toggleInjury = (id: string) => {
    setPrefs((prev) => ({
      ...prev,
      injuries: prev.injuries.includes(id)
        ? prev.injuries.filter((item) => item !== id)
        : [...prev.injuries, id],
    }));
  };

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    void onSubmit({
      ...prefs,
      daysPerWeek: Math.max(minFreq, Math.min(maxFreq, Math.round(prefs.daysPerWeek || minFreq))),
      sessionDurationMinutes: Math.max(10, Math.min(180, Math.round(prefs.sessionDurationMinutes || 40))),
    });
  };

  const missingSet = new Set(derived.missingFields);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <form
        onSubmit={handleConfirm}
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto bg-white dark:bg-[#121216] rounded-t-3xl sm:rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#E10600] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Personalize Your Challenge</span>
            </div>
            <h3 className="text-lg font-black text-[#171717] dark:text-white mt-0.5 break-words">
              {program.title}
            </h3>
            <p className="text-xs text-[#555555] dark:text-neutral-400 mt-0.5">
              Pre-filled from your profile. Adjust anything missing below so AI builds Week 1 with real exercises from our library.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting || generationComplete}
            className="p-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#555555] dark:text-neutral-300 cursor-pointer shrink-0 disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {showProgressLoader && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-2xl border border-[#E10600]/35 bg-[#E10600]/5 p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                {progressPct >= 100 ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                ) : (
                  <RefreshCw className="w-4 h-4 text-[#E10600] animate-spin shrink-0" />
                )}
                <span className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white">
                  {progressPct >= 100 ? "Workout Plan Complete" : "Generating Your Workout"}
                </span>
              </div>
              <span className="text-2xl font-black tabular-nums text-[#E10600] shrink-0">
                {progressPct}%
              </span>
            </div>

            <div className="h-3 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-200 ease-out ${
                  progressPct >= 100 ? "bg-emerald-500" : "bg-[#E10600]"
                }`}
                style={{ width: `${Math.max(1, progressPct)}%` }}
              />
            </div>

            <p className="text-xs font-medium text-[#555555] dark:text-neutral-300">
              {getGenerationStageLabel(progressPct)}
            </p>
            <div className="flex flex-wrap gap-1.5 text-[10px] font-bold text-[#555555] dark:text-neutral-400">
              <span className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 capitalize">
                {prefs.level}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 capitalize">
                {prefs.location}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700">
                {prefs.equipment.length > 0 ? prefs.equipment.join(", ") : "Bodyweight"}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white/80 dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 tabular-nums">
                {prefs.daysPerWeek} days/wk
              </span>
            </div>
          </div>
        )}

        {!showProgressLoader && derived.constraintsApplied.length > 0 && (
          <div className="p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 text-[11px] text-[#555555] dark:text-neutral-300 space-y-0.5">
            {derived.constraintsApplied.map((c, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#E10600] shrink-0" />
                <span>{c}</span>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-[#E10600] dark:text-red-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {!showProgressLoader && (
          <>
        {/* Experience Level */}
        <div className="space-y-1.5">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400">
            Experience Level {missingSet.has("level") ? "(needed)" : ""}
          </span>
          <div className="grid grid-cols-3 gap-2">
            {supportedLevels.map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setPrefs((p) => ({ ...p, level: lvl }))}
                className={`min-h-[40px] rounded-xl text-xs font-bold border capitalize cursor-pointer ${
                  prefs.level === lvl
                    ? "bg-[#E10600] text-white border-[#E10600]"
                    : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 border-[#D4D4D4] dark:border-neutral-700"
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        {/* Workout Location */}
        <div className="space-y-1.5">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400">
            Training Environment {missingSet.has("location") ? "(needed)" : ""}
          </span>
          <div className="grid grid-cols-2 gap-2">
            {(["home", "gym"] as const).map((loc) => {
              const disabled = challengeEnv !== "both" && challengeEnv !== loc;
              return (
                <button
                  key={loc}
                  type="button"
                  disabled={disabled}
                  onClick={() => setPrefs((p) => ({ ...p, location: loc }))}
                  className={`min-h-[40px] rounded-xl text-xs font-bold border capitalize ${
                    disabled ? "opacity-40 cursor-not-allowed" : "cursor-pointer"
                  } ${
                    prefs.location === loc
                      ? "bg-[#171717] dark:bg-white text-white dark:text-[#171717] border-[#171717] dark:border-white"
                      : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 border-[#D4D4D4] dark:border-neutral-700"
                  }`}
                >
                  {loc === "home" ? "Home Workout" : "Gym Workout"}
                </button>
              );
            })}
          </div>
        </div>

        {/* Equipment */}
        <div className="space-y-1.5">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400">
            Available Equipment {prefs.location === "home" ? "(leave empty for bodyweight only)" : ""}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {allowedEquipment.map((eq) => {
              const active = prefs.equipment.includes(eq);
              return (
                <button
                  key={eq}
                  type="button"
                  onClick={() => toggleEquipment(eq)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border capitalize cursor-pointer ${
                    active
                      ? "bg-[#E10600] text-white border-[#E10600]"
                      : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#555555] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700"
                  }`}
                >
                  {eq}
                </button>
              );
            })}
          </div>
        </div>

        {/* Days & Session Length */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
              Days / Week ({minFreq}–{maxFreq})
            </label>
            <input
              type="number"
              min={minFreq}
              max={maxFreq}
              value={prefs.daysPerWeek}
              onChange={(e) =>
                setPrefs((p) => ({
                  ...p,
                  daysPerWeek: Math.max(minFreq, Math.min(maxFreq, Number(e.target.value) || minFreq)),
                }))
              }
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-sm font-bold text-[#171717] dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
              Session Length (min)
            </label>
            <input
              type="number"
              min={10}
              max={180}
              value={prefs.sessionDurationMinutes}
              onChange={(e) =>
                setPrefs((p) => ({
                  ...p,
                  sessionDurationMinutes: Math.max(10, Math.min(180, Number(e.target.value) || 40)),
                }))
              }
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-sm font-bold text-[#171717] dark:text-white"
            />
          </div>
        </div>

        {/* Focus / Goal */}
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
            Personal Goal
          </label>
          <input
            type="text"
            value={prefs.goal}
            maxLength={160}
            onChange={(e) => setPrefs((p) => ({ ...p, goal: e.target.value }))}
            className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-xs text-[#171717] dark:text-white"
          />
        </div>

        {/* Injuries / Pain Safety */}
        <div className="space-y-1.5">
          <span className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400">
            Injuries or Sensitive Areas (optional)
          </span>
          <div className="flex flex-wrap gap-1.5">
            {INJURY_FILTER_RULES.map((rule) => {
              const active = prefs.injuries.includes(rule.id);
              return (
                <button
                  key={rule.id}
                  type="button"
                  onClick={() => toggleInjury(rule.id)}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border cursor-pointer ${
                    active
                      ? "bg-amber-600 text-white border-amber-600"
                      : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#555555] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700"
                  }`}
                >
                  {rule.label}
                </button>
              );
            })}
          </div>
          {prefs.injuries.length > 0 && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1.5 pt-0.5">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>Because injuries are flagged, your generated plan will be routed for coach review before publishing.</span>
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={submitting || generationComplete}
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-white cursor-pointer disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || generationComplete}
            className="min-h-[48px] px-5 rounded-xl bg-[#E10600] hover:bg-[#c50500] disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer"
          >
            {submitting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{error ? "Retry" : submitLabel}</span>
          </button>
        </div>
          </>
        )}
      </form>
    </div>
  );
};

export default AiChallengeSetupModal;
