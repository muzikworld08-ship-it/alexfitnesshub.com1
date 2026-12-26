import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Eye,
  Filter,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { useApp } from "../../context/AppContext";
import type { ProgramEnvironment } from "../../constants/programCatalog";
import {
  AI_CHALLENGE_CATEGORY_OPTIONS,
  AI_CHALLENGE_EQUIPMENT_OPTIONS,
  AI_CHALLENGE_LEVEL_OPTIONS,
  type AiChallengeConfig,
  type AiChallengeLevel,
} from "../../types/aiChallenge";

interface AdminAiChallengeConfigSectionProps {
  title: string;
  description: string;
  totalDays: number;
  environment: ProgramEnvironment;
  config: AiChallengeConfig;
  onChange: (next: AiChallengeConfig) => void;
}

export const AdminAiChallengeConfigSection: React.FC<AdminAiChallengeConfigSectionProps> = ({
  title,
  description,
  totalDays,
  environment,
  config,
  onChange,
}) => {
  const { exercises } = useApp();
  const [exerciseSearch, setExerciseSearch] = useState("");
  const [showPreview, setShowPreview] = useState(false);

  const toggleInArray = (list: string[], item: string): string[] =>
    list.includes(item) ? list.filter((v) => v !== item) : [...list, item];

  const toggleLevel = (lvl: AiChallengeLevel) => {
    const exists = config.supportedLevels.includes(lvl);
    const next = exists
      ? config.supportedLevels.filter((v) => v !== lvl)
      : [...config.supportedLevels, lvl];
    onChange({
      ...config,
      supportedLevels: next.length > 0 ? next : [lvl],
    });
  };

  const activeLibraryExercises = useMemo(
    () =>
      (exercises || []).filter(
        (ex) => ex && !ex.isDeleted && !ex.deleted && !ex.isArchived && !ex.archived
      ),
    [exercises]
  );

  const filteredExercises = useMemo(() => {
    const q = exerciseSearch.trim().toLowerCase();
    if (!q) return activeLibraryExercises.slice(0, 40);
    return activeLibraryExercises
      .filter((ex) => {
        const hay = `${ex.name} ${ex.id} ${ex.category || ""} ${(ex.muscleGroups || []).join(" ")} ${(ex.equipment || []).join(" ")}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 40);
  }, [activeLibraryExercises, exerciseSearch]);

  const toggleExerciseId = (field: "approvedExerciseIds" | "excludedExerciseIds", id: string) => {
    const cleanId = String(id || "").trim();
    if (!cleanId) return;
    const current = config[field];
    const next = current.includes(cleanId)
      ? current.filter((v) => v !== cleanId)
      : [...current, cleanId];
    const otherField = field === "approvedExerciseIds" ? "excludedExerciseIds" : "approvedExerciseIds";
    const otherNext = next.includes(cleanId)
      ? config[otherField].filter((v) => v !== cleanId)
      : config[otherField];
    onChange({
      ...config,
      [field]: next,
      [otherField]: otherNext,
    });
  };

  return (
    <div className="pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-black uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#E10600]" />
            AI Personalized Challenge Framework
          </h4>
          <p className="text-xs text-[#555555] dark:text-neutral-400 mt-0.5">
            Define the rules once. Each joining athlete receives a tailored weekly schedule using only existing approved exercises and GIF demonstrations.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowPreview((v) => !v)}
          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <Eye className="w-3.5 h-3.5 text-[#E10600]" />
          <span>{showPreview ? "Hide Settings Preview" : "Preview Settings"}</span>
        </button>
      </div>

      {/* Master toggles */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => onChange({ ...config, enabled: e.target.checked })}
            className="w-4 h-4 mt-0.5 accent-[#E10600]"
          />
          <span>
            <span className="block text-xs font-bold text-[#171717] dark:text-white">
              Enable AI Programme Generation
            </span>
            <span className="block text-[11px] text-[#555555] dark:text-neutral-400 mt-0.5">
              Turn off at any time to pause new AI schedule generation without deleting existing plans.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={config.requireAdminReview}
            onChange={(e) => onChange({ ...config, requireAdminReview: e.target.checked })}
            className="w-4 h-4 mt-0.5 accent-[#E10600]"
          />
          <span>
            <span className="block text-xs font-bold text-[#171717] dark:text-white">
              Require Coach Approval Before Publishing
            </span>
            <span className="block text-[11px] text-[#555555] dark:text-neutral-400 mt-0.5">
              Note: Plans for users reporting injuries are always routed to coach review automatically.
            </span>
          </span>
        </label>
      </div>

      {/* Live Preview Panel */}
      {showPreview && (
        <div className="p-4 rounded-2xl bg-[#111115] text-white border border-[#E10600]/40 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-black uppercase tracking-wider text-[#E10600]">
              Challenge Framework Preview
            </span>
            <span className="text-[11px] font-semibold text-neutral-300">
              {config.enabled ? "AI Generation ON" : "AI Generation PAUSED"} · {totalDays} Days · {environment.toUpperCase()}
            </span>
          </div>
          <p className="font-bold text-sm">{title || "Untitled Challenge"}</p>
          {description && <p className="text-neutral-300">{description}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px] text-neutral-200">
            <div><strong className="text-white">Objective:</strong> {config.objective || "—"}</div>
            <div><strong className="text-white">Levels:</strong> {config.supportedLevels.join(", ")}</div>
            <div><strong className="text-white">Frequency:</strong> {config.weeklyFrequencyMin}–{config.weeklyFrequencyMax} days/week</div>
            <div><strong className="text-white">Session Length:</strong> {config.sessionDurationMinutes} min</div>
            <div><strong className="text-white">Equipment:</strong> {config.allowedEquipment.join(", ") || "Bodyweight only"}</div>
            <div><strong className="text-white">Categories:</strong> {config.exerciseCategories.join(", ") || "All"}</div>
            <div>
              <strong className="text-white">Exercise Pool:</strong>{" "}
              {config.exerciseSelectionMode === "allowlist_only"
                ? `Allowlist only (${config.approvedExerciseIds.length} selected)`
                : `All approved (${config.excludedExerciseIds.length} excluded)`}
            </div>
            <div>
              <strong className="text-white">Approval:</strong>{" "}
              {config.requireAdminReview ? "Manual coach approval" : "Auto-publish (injuries still reviewed)"}
            </div>
          </div>
          {config.exerciseRestrictions && (
            <div className="text-[11px] text-amber-300 pt-1">
              <strong>Restrictions:</strong> {config.exerciseRestrictions}
            </div>
          )}
        </div>
      )}

      {/* Objective & Frequency */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="md:col-span-2">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
            Challenge Objective *
          </label>
          <textarea
            rows={2}
            value={config.objective}
            maxLength={400}
            onChange={(e) => onChange({ ...config, objective: e.target.value })}
            placeholder="e.g. Build athletic strength and conditioning over 90 days across home or gym environments."
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-sm text-[#171717] dark:text-white focus:outline-none focus:border-[#E10600]"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
            Weekly Frequency (Min – Max Days)
          </label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min={1}
              max={7}
              value={config.weeklyFrequencyMin}
              onChange={(e) => {
                const min = Math.max(1, Math.min(7, Number(e.target.value) || 1));
                onChange({
                  ...config,
                  weeklyFrequencyMin: min,
                  weeklyFrequencyMax: Math.max(min, config.weeklyFrequencyMax),
                });
              }}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-sm font-bold text-[#171717] dark:text-white"
            />
            <input
              type="number"
              min={config.weeklyFrequencyMin}
              max={7}
              value={config.weeklyFrequencyMax}
              onChange={(e) => {
                const max = Math.max(config.weeklyFrequencyMin, Math.min(7, Number(e.target.value) || config.weeklyFrequencyMin));
                onChange({ ...config, weeklyFrequencyMax: max });
              }}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-sm font-bold text-[#171717] dark:text-white"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
            Target Session Duration (Minutes)
          </label>
          <input
            type="number"
            min={10}
            max={180}
            value={config.sessionDurationMinutes}
            onChange={(e) =>
              onChange({
                ...config,
                sessionDurationMinutes: Math.max(10, Math.min(180, Number(e.target.value) || 40)),
              })
            }
            className="w-full min-h-[42px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-sm font-bold text-[#171717] dark:text-white"
          />
        </div>
      </div>

      {/* Supported Levels */}
      <div className="space-y-2">
        <span className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400">
          Supported Fitness Levels
        </span>
        <div className="flex flex-wrap gap-2">
          {AI_CHALLENGE_LEVEL_OPTIONS.map((lvl) => {
            const active = config.supportedLevels.includes(lvl);
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => toggleLevel(lvl)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold border capitalize cursor-pointer transition ${
                  active
                    ? "bg-[#E10600] text-white border-[#E10600]"
                    : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#555555] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700"
                }`}
              >
                {lvl}
              </button>
            );
          })}
        </div>
      </div>

      {/* Allowed Equipment */}
      <div className="space-y-2">
        <span className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400">
          Allowed Equipment
        </span>
        <div className="flex flex-wrap gap-2">
          {AI_CHALLENGE_EQUIPMENT_OPTIONS.map((eq) => {
            const active = config.allowedEquipment.includes(eq);
            return (
              <button
                key={eq}
                type="button"
                onClick={() =>
                  onChange({
                    ...config,
                    allowedEquipment: toggleInArray(config.allowedEquipment, eq),
                  })
                }
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold border capitalize cursor-pointer transition ${
                  active
                    ? "bg-[#171717] dark:bg-white text-white dark:text-[#171717] border-[#171717] dark:border-white"
                    : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#555555] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700"
                }`}
              >
                {eq}
              </button>
            );
          })}
        </div>
      </div>

      {/* Exercise Categories */}
      <div className="space-y-2">
        <span className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400">
          Exercise Categories
        </span>
        <div className="flex flex-wrap gap-2">
          {AI_CHALLENGE_CATEGORY_OPTIONS.map((cat) => {
            const active = config.exerciseCategories.includes(cat);
            return (
              <button
                key={cat}
                type="button"
                onClick={() =>
                  onChange({
                    ...config,
                    exerciseCategories: toggleInArray(config.exerciseCategories, cat),
                  })
                }
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition ${
                  active
                    ? "bg-[#E10600] text-white border-[#E10600]"
                    : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#555555] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Cardio, Recovery, Instructions, Restrictions, Progression */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
            Cardio Requirements
          </label>
          <textarea
            rows={2}
            value={config.cardioRequirements}
            maxLength={400}
            onChange={(e) => onChange({ ...config, cardioRequirements: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-xs text-[#171717] dark:text-white"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
            Recovery Requirements
          </label>
          <textarea
            rows={2}
            value={config.recoveryRequirements}
            maxLength={400}
            onChange={(e) => onChange({ ...config, recoveryRequirements: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-xs text-[#171717] dark:text-white"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
            Challenge Instructions for AI
          </label>
          <textarea
            rows={3}
            value={config.challengeInstructions}
            maxLength={800}
            onChange={(e) => onChange({ ...config, challengeInstructions: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-xs text-[#171717] dark:text-white"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
            Programme Progression Rules
          </label>
          <textarea
            rows={3}
            value={config.progressionRules}
            maxLength={600}
            onChange={(e) => onChange({ ...config, progressionRules: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-xs text-[#171717] dark:text-white"
          />
        </div>

        <div className="md:col-span-2">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
            <span>Exercise Restrictions (movements or patterns to avoid)</span>
          </label>
          <textarea
            rows={2}
            value={config.exerciseRestrictions}
            maxLength={600}
            placeholder="e.g. No heavy barbell overhead pressing for beginners; no high-impact plyometrics on recovery days."
            onChange={(e) => onChange({ ...config, exerciseRestrictions: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-xs text-[#171717] dark:text-white"
          />
        </div>
      </div>

      {/* Exercise Selection Rules (existing library IDs only) */}
      <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h5 className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-[#E10600]" />
              <span>AI Exercise Selection Pool</span>
            </h5>
            <p className="text-[11px] text-[#555555] dark:text-neutral-400">
              AI can only select existing exercises with valid GIF demonstrations from your library.
            </p>
          </div>
          <select
            value={config.exerciseSelectionMode}
            onChange={(e) =>
              onChange({
                ...config,
                exerciseSelectionMode:
                  e.target.value === "allowlist_only" ? "allowlist_only" : "all_approved",
              })
            }
            className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-white"
          >
            <option value="all_approved">All approved library exercises (with optional exclusions)</option>
            <option value="allowlist_only">Only exercises explicitly approved below</option>
          </select>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#737373] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={exerciseSearch}
            onChange={(e) => setExerciseSearch(e.target.value)}
            placeholder="Search existing exercise library by name, muscle, equipment, or ID..."
            className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-xs text-[#171717] dark:text-white"
          />
        </div>

        <div className="flex flex-wrap gap-3 text-[11px] font-semibold text-[#555555] dark:text-neutral-400">
          <span>
            Allowlisted: <strong className="text-emerald-600 dark:text-emerald-400">{config.approvedExerciseIds.length}</strong>
          </span>
          <span>
            Excluded: <strong className="text-[#E10600]">{config.excludedExerciseIds.length}</strong>
          </span>
          <span>
            Library matches shown: <strong>{filteredExercises.length}</strong> of {activeLibraryExercises.length}
          </span>
        </div>

        <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
          {filteredExercises.length === 0 ? (
            <p className="text-xs text-[#555555] dark:text-neutral-400 py-3 text-center">
              No matching exercises found in your library.
            </p>
          ) : (
            filteredExercises.map((ex) => {
              const isApproved = config.approvedExerciseIds.includes(ex.id);
              const isExcluded = config.excludedExerciseIds.includes(ex.id);
              const eqLabel = Array.isArray(ex.equipment) ? ex.equipment.join(", ") : String(ex.equipment || "");
              return (
                <div
                  key={ex.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-[#171717] dark:text-white truncate">
                      {ex.name}
                    </div>
                    <div className="text-[10px] font-mono text-[#737373] dark:text-neutral-400 truncate">
                      {ex.id} · {ex.category || "General"} {eqLabel ? `· ${eqLabel}` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleExerciseId("approvedExerciseIds", ex.id)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer inline-flex items-center gap-1 ${
                        isApproved
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#555555] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700"
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{isApproved ? "Allowed" : "Allow"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleExerciseId("excludedExerciseIds", ex.id)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer inline-flex items-center gap-1 ${
                        isExcluded
                          ? "bg-[#E10600] text-white border-[#E10600]"
                          : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#555555] dark:text-neutral-300 border-[#D4D4D4] dark:border-neutral-700"
                      }`}
                    >
                      <X className="w-3 h-3" />
                      <span>{isExcluded ? "Excluded" : "Exclude"}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminAiChallengeConfigSection;
