import React, { useEffect, useMemo, useState } from "react";
import { Camera, Check, Clock, RefreshCw, Sparkles, Utensils, X } from "lucide-react";
import type { UserProfile } from "../../types";
import { LOCAL_NAIRA_MEALS, formatNaira, type LocalNairaMeal } from "../../data/localNairaMeals";
import {
  requestMacroMealSwaps,
  type LoggedMealBrief,
  type MealSlot,
  type PlannedMealItem,
  type RemainingTargetsBrief,
} from "../../services/nutritionService";

interface MacroMealSwapSheetProps {
  open: boolean;
  onClose: () => void;
  slot: MealSlot;
  currentDishName?: string;
  remainingTargets: RemainingTargetsBrief;
  loggedToday: LoggedMealBrief[];
  user: UserProfile | null;
  isWorkoutDay?: boolean;
  workoutTitle?: string;
  onSelectAsNextMeal: (meal: PlannedMealItem) => void;
  onLogSwapMeal: (meal: PlannedMealItem) => Promise<void>;
  onOpenCamera?: (slot: MealSlot) => void;
}

const SWAP_PRESETS = [
  { id: "high_protein", label: "High protein", prompt: "High protein to close remaining protein gap" },
  { id: "light_cal", label: "Lighter kcal", prompt: "Lighter calories fitting remaining budget cleanly" },
  { id: "low_carb", label: "Lower carb", prompt: "Lower carbohydrate, lean protein & vegetables" },
  { id: "quick_15", label: "Under 15 min", prompt: "Quick preparation under 15 minutes with common staples" },
];

export default function MacroMealSwapSheet({
  open,
  onClose,
  slot,
  currentDishName,
  remainingTargets,
  loggedToday,
  user,
  isWorkoutDay = true,
  workoutTitle,
  onSelectAsNextMeal,
  onLogSwapMeal,
  onOpenCamera,
}: MacroMealSwapSheetProps) {
  const [preferenceNote, setPreferenceNote] = useState("");
  const [activePreset, setActivePreset] = useState<string>("high_protein");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [safetyNote, setSafetyNote] = useState("");
  const [swaps, setSwaps] = useState<PlannedMealItem[]>([]);
  const [loggingId, setLoggingId] = useState<string | null>(null);

  const remCal = Math.max(0, Math.round(Number(remainingTargets?.calories) || 0));
  const remProt = Math.max(0, Math.round(Number(remainingTargets?.proteinG) || 0));
  const remCarbs = Math.max(0, Math.round(Number(remainingTargets?.carbsG) || 0));
  const remFat = Math.max(0, Math.round(Number(remainingTargets?.fatG) || 0));

  // Score bundled catalog items deterministically so users always see local alternatives alongside AI swaps
  const localAlternatives = useMemo(() => {
    const excludeLower = String(currentDishName || "").trim().toLowerCase();
    return LOCAL_NAIRA_MEALS
      .filter((m) => m.name.trim().toLowerCase() !== excludeLower)
      .map((m) => {
        const calDelta = Math.abs((remCal > 0 ? Math.min(remCal, 600) : 450) - m.calories);
        const overCalPenalty = remCal > 0 && m.calories > remCal + 50 ? (m.calories - remCal) * 1.5 : 0;
        const protBonus = remProt > 0 ? Math.min(m.proteinG, remProt) * 4 : m.proteinG * 2;
        const slotBonus = m.defaultSlot === slot ? 60 : 0;
        return { meal: m, score: slotBonus + protBonus - calDelta * 0.2 - overCalPenalty };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((x) => x.meal);
  }, [currentDishName, remCal, remProt, slot]);

  const fetchAiSwaps = async (noteOverride?: string) => {
    setLoading(true);
    setErrorMsg("");
    const presetPrompt = SWAP_PRESETS.find((p) => p.id === activePreset)?.prompt || "";
    const combinedNote = [noteOverride ?? preferenceNote, presetPrompt].filter(Boolean).join(" · ");

    const res = await requestMacroMealSwaps({
      mealSlot: slot,
      currentDishName,
      preferenceNote: combinedNote,
      remainingTargets: {
        calories: remCal,
        proteinG: remProt,
        carbsG: remCarbs,
        fatG: remFat,
      },
      loggedToday,
      isWorkoutDay,
      workoutTitle,
      country: user?.country || user?.countryRegion || "Nigeria",
      currency: user?.currency || "NGN",
      budget: user?.foodBudget,
      allergies: user?.foodAllergies,
      dislikes: user?.foodDislikes,
      dietaryRestrictions: user?.dietaryPreference,
      timeZone: user?.timeZone,
    });

    setLoading(false);
    if (!res.ok) {
      setErrorMsg(res.error || "Could not generate meal swaps right now.");
      return;
    }
    setSwaps(res.swaps || []);
    setSafetyNote(res.safetyNote || "");
  };

  useEffect(() => {
    if (!open) return;
    setSwaps([]);
    setErrorMsg("");
    setSafetyNote("");
    void fetchAiSwaps("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, slot, currentDishName]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const toPlannedItemFromLocal = (m: LocalNairaMeal): PlannedMealItem => ({
    id: m.id,
    slot,
    dishName: m.name,
    localNote: `${m.serving} · ${formatNaira(m.priceNaira)}`,
    ingredients: [m.serving],
    estimatedCost: formatNaira(m.priceNaira),
    prepMinutes: 15,
    calories: m.calories,
    proteinG: m.proteinG,
    carbsG: m.carbsG,
    fatG: m.fatG,
    calorieSource: "Estimated",
  });

  const handleLog = async (item: PlannedMealItem) => {
    setLoggingId(item.id);
    try {
      await onLogSwapMeal(item);
      onClose();
    } finally {
      setLoggingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Swap ${slot} meal`}
    >
      <div
        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto bg-[var(--surface)] border border-[var(--line)] rounded-t-3xl sm:rounded-3xl p-4 sm:p-5 space-y-4 shadow-2xl text-[var(--fg)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-black uppercase tracking-wider text-[#E10600]">
              Macro-Matched Swaps · {slot}
            </p>
            <h3 className="text-base sm:text-lg font-black text-[var(--fg)] truncate mt-0.5">
              {currentDishName ? `Replace ${currentDishName}` : `Choose ${slot} Alternative`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close meal swaps"
            className="w-11 h-11 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center text-[var(--fg)] hover:bg-[var(--line)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Remaining Daily Macro Strip (unboxed tabular figures) */}
        <div className="grid grid-cols-4 gap-2 py-2.5 border-y border-[var(--line)] text-center">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Left kcal</p>
            <p className="text-sm font-black tabular-nums text-[var(--fg)] mt-0.5">{remCal}</p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Protein</p>
            <p className="text-sm font-black tabular-nums text-[var(--fg)] mt-0.5">{remProt}g</p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Carbs</p>
            <p className="text-sm font-black tabular-nums text-[var(--fg)] mt-0.5">{remCarbs}g</p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">Fat</p>
            <p className="text-sm font-black tabular-nums text-[var(--fg)] mt-0.5">{remFat}g</p>
          </div>
        </div>

        {/* Focus Presets + Custom Request */}
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {SWAP_PRESETS.map((preset) => {
              const selected = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setActivePreset(preset.id)}
                  className={`min-h-[36px] px-3 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                    selected
                      ? "bg-[#E10600]/12 border-[#E10600] text-[#E10600]"
                      : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void fetchAiSwaps();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={preferenceNote}
              onChange={(e) => setPreferenceNote(e.target.value)}
              placeholder="Optional note (e.g. no rice, chicken, under ₦1,500)"
              className="flex-1 min-h-[44px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:outline-none focus:border-[#E10600]"
            />
            <button
              type="submit"
              disabled={loading}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#E10600] hover:bg-[#c50500] disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>{loading ? "Matching" : "Refresh"}</span>
            </button>
          </form>
        </div>

        {/* AI Swaps List */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-[11px] text-[var(--fg-muted)]">
            <span className="font-black uppercase tracking-wider text-[var(--fg)] inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#E10600]" />
              AI Macro Swaps
            </span>
            {safetyNote && <span className="truncate">{safetyNote}</span>}
          </div>

          {loading && swaps.length === 0 && (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-24 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] animate-pulse" />
              ))}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-3 flex items-center justify-between gap-2 text-xs text-rose-600 dark:text-rose-300">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => void fetchAiSwaps()}
                className="min-h-[36px] px-3 rounded-lg bg-[#E10600] text-white font-bold shrink-0 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {swaps.map((item) => {
            const isBusy = loggingId === item.id;
            return (
              <div
                key={item.id}
                className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-black text-[var(--fg)] leading-snug">{item.dishName}</p>
                    <p className="text-[11px] text-[var(--fg-muted)] mt-0.5 leading-relaxed">{item.localNote}</p>
                  </div>
                  <span className="text-xs font-black tabular-nums text-[#E10600] shrink-0">
                    {item.calories} kcal
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-[var(--fg-muted)] tabular-nums">
                  <span>{item.proteinG}g P</span>
                  <span>·</span>
                  <span>{item.carbsG}g C</span>
                  <span>·</span>
                  <span>{item.fatG}g F</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {item.prepMinutes}m
                  </span>
                  {item.estimatedCost && (
                    <>
                      <span>·</span>
                      <span>{item.estimatedCost}</span>
                    </>
                  )}
                </div>

                <div className="flex gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectAsNextMeal(item);
                      onClose();
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] hover:bg-[var(--line)] cursor-pointer"
                  >
                    Use as Next Meal
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleLog(item)}
                    className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#E10600] hover:bg-[#c50500] disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isBusy ? "Logging..." : `Log to ${slot}`}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Instant Local Catalog Matches */}
        {localAlternatives.length > 0 && (
          <div className="space-y-2 pt-1 border-t border-[var(--line)]">
            <p className="text-[11px] font-black uppercase tracking-wider text-[var(--fg-muted)] inline-flex items-center gap-1.5">
              <Utensils className="w-3.5 h-3.5" />
              Quick Local Matches
            </p>
            <div className="divide-y divide-[var(--line)] rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] overflow-hidden">
              {localAlternatives.map((local) => {
                const planned = toPlannedItemFromLocal(local);
                return (
                  <div key={local.id} className="p-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-black text-[var(--fg)] truncate">{local.name}</p>
                      <p className="text-[11px] text-[var(--fg-muted)] tabular-nums truncate">
                        {local.calories} kcal · {local.proteinG}g P · {formatNaira(local.priceNaira)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleLog(planned)}
                      disabled={loggingId === planned.id}
                      className="min-h-[40px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] hover:border-[#E10600] shrink-0 cursor-pointer"
                    >
                      Log
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer fallback: scan custom food photo */}
        {onOpenCamera && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenCamera(slot);
            }}
            className="w-full min-h-[44px] rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] inline-flex items-center justify-center gap-2 hover:bg-[var(--line)] cursor-pointer"
          >
            <Camera className="w-4 h-4 text-[#E10600]" />
            <span>Snap or Log Custom Food Instead</span>
          </button>
        )}
      </div>
    </div>
  );
}
