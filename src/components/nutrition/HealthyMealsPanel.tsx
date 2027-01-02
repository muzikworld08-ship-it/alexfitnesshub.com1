import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Clock,
  ExternalLink,
  Plus,
  RefreshCw,
  Utensils,
  X,
} from "lucide-react";
import {
  formatCatalogDateLabel,
  getTodayDateKey,
  listPublishedDailyMeals,
  type HealthyMealIdea,
} from "../../services/nutritionCatalogService";
import {
  fetchDailySpoonacularMeals,
  isSafeHttpUrl,
  mapUserGoalToSpoonacularGoal,
  SpoonacularClientError,
  type SpoonacularGoalKey,
  type SpoonacularMealItem,
} from "../../services/spoonacularService";
import { triggerRecordHaptic } from "../ui/InteractivePrimitives";

interface HealthyMealsPanelProps {
  userGoal?: string | null;
  onQuickLog?: (meal: {
    name: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  }) => void;
}

const GOAL_OPTIONS: Array<{ key: SpoonacularGoalKey; label: string }> = [
  { key: "weight_loss", label: "Weight Loss" },
  { key: "muscle_building", label: "Muscle Building" },
  { key: "both", label: "Both" },
];

type UnifiedDailyMeal = {
  key: string;
  source: "spoonacular" | "admin";
  mealType: "breakfast" | "lunch" | "dinner" | "snack";
  title: string;
  image: string | null;
  readyInMinutes: number;
  servings: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  summary: string;
  ingredients: string[];
  steps: string[];
  sourceUrl: string | null;
  date?: string;
  region?: string;
};

function spoonacularToUnified(m: SpoonacularMealItem): UnifiedDailyMeal {
  return {
    key: `sp_${m.id}`,
    source: "spoonacular",
    mealType: m.mealType,
    title: m.title,
    image: m.image, // Always strictly from the SAME Spoonacular recipe
    readyInMinutes: m.readyInMinutes,
    servings: m.servings,
    calories: m.calories,
    proteinG: m.proteinG,
    carbsG: m.carbsG,
    fatG: m.fatG,
    fiberG: m.fiberG,
    summary: m.summary,
    ingredients: m.ingredients.map((i) => i.original || i.name).filter(Boolean),
    steps: m.steps,
    sourceUrl: isSafeHttpUrl(m.sourceUrl)
      ? m.sourceUrl
      : isSafeHttpUrl(m.spoonacularSourceUrl)
        ? m.spoonacularSourceUrl
        : null,
  };
}

function adminMealToUnified(m: HealthyMealIdea): UnifiedDailyMeal {
  return {
    key: `adm_${m.id}`,
    source: "admin",
    mealType: m.mealType,
    title: m.name,
    image: m.photos && m.photos.length > 0 ? m.photos[0] : null,
    readyInMinutes: m.prepMinutes + (m.cookMinutes || 0),
    servings: m.servings || 1,
    calories: m.estimatedCalories,
    proteinG: m.estimatedProteinG,
    carbsG: m.estimatedCarbsG,
    fatG: m.estimatedFatG,
    fiberG: m.estimatedFiberG || 0,
    summary: m.summary,
    ingredients: m.ingredients || [],
    steps: m.steps || [],
    sourceUrl: isSafeHttpUrl(m.sourceUrl) ? m.sourceUrl : null,
    date: m.date,
    region: m.region,
  };
}

export default function HealthyMealsPanel({ userGoal, onQuickLog }: HealthyMealsPanelProps) {
  const defaultGoal = useMemo(() => mapUserGoalToSpoonacularGoal(userGoal), [userGoal]);
  const [selectedGoal, setSelectedGoal] = useState<SpoonacularGoalKey>(defaultGoal);
  const [todayKey] = useState(() => getTodayDateKey());

  const [spoonMeals, setSpoonMeals] = useState<SpoonacularMealItem[]>([]);
  const [loadingSpoon, setLoadingSpoon] = useState(true);
  const [spoonError, setSpoonError] = useState<{
    code: string;
    message: string;
  } | null>(null);
  const [fromCache, setFromCache] = useState(false);

  const [adminMeals, setAdminMeals] = useState<HealthyMealIdea[]>([]);
  const [loadingAdmin, setLoadingAdmin] = useState(true);

  const [activeMeal, setActiveMeal] = useState<UnifiedDailyMeal | null>(null);
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());

  // Sync if user changes saved goal in profile
  useEffect(() => {
    setSelectedGoal(defaultGoal);
  }, [defaultGoal]);

  const loadSpoonacular = useCallback(
    async (goal: SpoonacularGoalKey, refresh = false) => {
      setLoadingSpoon(true);
      setSpoonError(null);
      try {
        const res = await fetchDailySpoonacularMeals({
          goal,
          dateKey: todayKey,
          refresh,
        });
        setSpoonMeals(Array.isArray(res.meals) ? res.meals : []);
        setFromCache(Boolean(res.fromCache));
      } catch (err: any) {
        setSpoonMeals([]);
        if (err instanceof SpoonacularClientError) {
          setSpoonError({ code: err.errorCode, message: err.message });
        } else {
          setSpoonError({
            code: "UPSTREAM_ERROR",
            message: err?.message || "Could not load today's meals. Please try again.",
          });
        }
      } finally {
        setLoadingSpoon(false);
      }
    },
    [todayKey]
  );

  useEffect(() => {
    void loadSpoonacular(selectedGoal, false);
  }, [selectedGoal, loadSpoonacular]);

  useEffect(() => {
    let active = true;
    listPublishedDailyMeals()
      .then((items) => {
        if (active) setAdminMeals(items);
      })
      .catch(() => {
        if (active) setAdminMeals([]);
      })
      .finally(() => {
        if (active) setLoadingAdmin(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const unifiedSpoonMeals = useMemo(
    () => spoonMeals.map(spoonacularToUnified),
    [spoonMeals]
  );

  const unifiedAdminMeals = useMemo(
    () => adminMeals.map(adminMealToUnified),
    [adminMeals]
  );

  const markImageFailed = (key: string) => {
    setFailedImages((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  const renderMealCard = (meal: UnifiedDailyMeal) => {
    const showImg = meal.image && !failedImages.has(meal.key);
    return (
      <article
        key={meal.key}
        onClick={() => setActiveMeal(meal)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setActiveMeal(meal);
          }
        }}
        className="group rounded-2xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)]/55 overflow-hidden flex flex-col cursor-pointer transition active:scale-[0.99]"
      >
        {/* 1:1 Matched Photo */}
        <div className="relative aspect-[4/3] w-full bg-[var(--surface-2)] overflow-hidden">
          {showImg ? (
            <img
              src={meal.image!}
              alt={meal.title}
              loading="lazy"
              onError={() => markImageFailed(meal.key)}
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-[var(--fg-muted)]">
              <Utensils className="w-7 h-7 opacity-40" />
            </div>
          )}
          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-black/70 backdrop-blur-xs text-[10px] font-bold uppercase tracking-wider text-white capitalize">
            {meal.mealType}
          </span>
        </div>

        {/* Matched Title & Nutrition */}
        <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2">
          <div className="space-y-1">
            <h3 className="text-xs sm:text-sm font-bold text-[var(--fg)] leading-snug line-clamp-2">
              {meal.title}
            </h3>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] sm:text-[11px] font-semibold text-[var(--fg-muted)] tabular-nums">
              <span className="text-[var(--fg)]">{meal.calories} kcal</span>
              <span>·</span>
              <span>P {meal.proteinG}g</span>
              {meal.readyInMinutes > 0 && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-0.5">
                    <Clock className="w-2.5 h-2.5" /> {meal.readyInMinutes}m
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[var(--line)]">
            <span className="text-[10px] font-semibold text-[var(--fg-subtle)] truncate">
              {meal.source === "admin" ? "Alex Fitness" : "Spoonacular"}
            </span>
            {onQuickLog ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  triggerRecordHaptic(15);
                  onQuickLog({
                    name: meal.title,
                    calories: meal.calories,
                    proteinG: meal.proteinG,
                    carbsG: meal.carbsG,
                    fatG: meal.fatG,
                  });
                }}
                className="min-h-[28px] px-2 rounded-lg bg-[var(--primary)] text-white text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer active:scale-95 shrink-0"
              >
                <Plus className="w-3 h-3" /> Log
              </button>
            ) : (
              <span className="text-[10px] font-bold text-[var(--primary)]">View</span>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-black uppercase tracking-tight text-[var(--fg)]">
            Daily Meals
          </h2>
          <p className="text-xs text-[var(--fg-muted)]">
            Healthy, light breakfast, lunch &amp; dinner matched to your goal
            {fromCache ? " · Cached for up to 1 hr" : ""}.
          </p>
        </div>
        <button
          type="button"
          disabled={loadingSpoon}
          onClick={() => void loadSpoonacular(selectedGoal, false)}
          aria-label="Reload daily meals"
          className="self-start sm:self-auto min-h-[36px] px-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)]/50 text-xs font-bold text-[var(--fg)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingSpoon ? "animate-spin text-[var(--primary)]" : ""}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Quick Goal Toggle */}
      <div
        role="group"
        aria-label="Daily meal goal filter"
        className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)]"
      >
        {GOAL_OPTIONS.map((opt) => {
          const active = selectedGoal === opt.key;
          return (
            <button
              key={opt.key}
              type="button"
              onClick={() => setSelectedGoal(opt.key)}
              className={`min-h-[38px] px-2 rounded-xl text-[11px] sm:text-xs font-bold transition cursor-pointer ${
                active
                  ? "bg-[var(--primary)] text-white shadow-xs"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Spoonacular Daily Picks */}
      {loadingSpoon ? (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3" aria-label="Loading daily meals">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden animate-pulse"
            >
              <div className="aspect-[4/3] w-full bg-[var(--surface-2)]" />
              <div className="p-3 space-y-2">
                <div className="h-3.5 w-4/5 rounded bg-[var(--surface-2)]" />
                <div className="h-3 w-2/3 rounded bg-[var(--surface-2)]" />
              </div>
            </div>
          ))}
        </div>
      ) : spoonError ? (
        <div
          role="alert"
          className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-5 space-y-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-amber-500/20 text-amber-500 flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <h3 className="text-sm font-black text-[var(--fg)]">
                {spoonError.code === "QUOTA_EXCEEDED"
                  ? "Daily meal suggestions are paused"
                  : "Live meal suggestions are taking a break"}
              </h3>
              <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
                {spoonError.code === "QUOTA_EXCEEDED"
                  ? "Today's recipe lookup limit was reached. You can still stay on track with the balanced guide below or check Alex Fitness Kitchen."
                  : "We couldn't pull fresh picks right now. Use the quick guide below for today's goal or tap Try again."}
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[var(--surface)] border border-[var(--line)] p-3.5 space-y-2">
            <p className="text-[11px] font-black uppercase tracking-wider text-[var(--primary)]">
              Quick {selectedGoal === "weight_loss" ? "Weight Loss" : selectedGoal === "muscle_building" ? "Muscle Building" : "Lean Recomp"} Plate Guide
            </p>
            <ul className="space-y-1.5 text-xs text-[var(--fg-muted)] leading-snug">
              <li>
                <strong className="text-[var(--fg)]">Breakfast:</strong>{" "}
                {selectedGoal === "muscle_building"
                  ? "3 eggs, oats with berries, and Greek yogurt (~35g protein)."
                  : "2 boiled eggs or Greek yogurt with berries and chia (~25g protein)."}
              </li>
              <li>
                <strong className="text-[var(--fg)]">Lunch:</strong>{" "}
                {selectedGoal === "weight_loss"
                  ? "Grilled chicken salad bowl with avocado and light vinaigrette."
                  : "Grilled chicken, brown rice or quinoa, and roasted greens."}
              </li>
              <li>
                <strong className="text-[var(--fg)]">Dinner:</strong>{" "}
                {selectedGoal === "weight_loss"
                  ? "Baked salmon or tofu with steamed broccoli and lemon."
                  : "Lean steak or salmon with sweet potato and asparagus."}
              </li>
            </ul>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadSpoonacular(selectedGoal, false)}
              className="min-h-[44px] px-5 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Try again</span>
            </button>
          </div>
        </div>
      ) : unifiedSpoonMeals.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface)] p-6 text-center space-y-3">
          <p className="text-sm font-bold text-[var(--fg)]">No meals returned for this goal today</p>
          <p className="text-xs text-[var(--fg-muted)] max-w-sm mx-auto">
            Try switching your goal filter above or refreshing to fetch new balanced options.
          </p>
          <button
            type="button"
            onClick={() => void loadSpoonacular(selectedGoal, true)}
            className="min-h-[44px] px-5 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider cursor-pointer active:scale-[0.98] transition"
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          {unifiedSpoonMeals.map(renderMealCard)}
        </div>
      )}

      {/* Admin-Created Alex Fitness Custom Daily Meals */}
      {!loadingAdmin && unifiedAdminMeals.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-wider text-[var(--fg-muted)]">
              Alex Fitness Kitchen
            </h3>
            <span className="text-[11px] text-[var(--fg-subtle)] tabular-nums">
              {unifiedAdminMeals.length}
            </span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            {unifiedAdminMeals.map(renderMealCard)}
          </div>
        </div>
      )}

      {/* Meal Detail Modal */}
      {activeMeal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setActiveMeal(null)}
          className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--surface)] border border-[var(--line)] shadow-2xl"
          >
            {/* Matched Header Photo */}
            <div className="relative aspect-[16/10] w-full bg-[var(--surface-2)]">
              {activeMeal.image && !failedImages.has(activeMeal.key) ? (
                <img
                  src={activeMeal.image}
                  alt={activeMeal.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-[var(--fg-muted)]">
                  <Utensils className="w-10 h-10 opacity-40" />
                </div>
              )}
              <button
                type="button"
                onClick={() => setActiveMeal(null)}
                aria-label="Close meal details"
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/65 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
              <span className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-black/70 text-[10px] font-bold uppercase tracking-wider text-white capitalize">
                {activeMeal.mealType} · {activeMeal.source === "admin" ? "Alex Fitness" : "Spoonacular"}
              </span>
            </div>

            <div className="p-5 space-y-4">
              <div className="space-y-1.5">
                <h3 className="text-lg font-black text-[var(--fg)] leading-snug">
                  {activeMeal.title}
                </h3>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-[var(--fg-muted)] tabular-nums">
                  {activeMeal.readyInMinutes > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" /> {activeMeal.readyInMinutes} min
                    </span>
                  )}
                  {activeMeal.date && (
                    <span className="inline-flex items-center gap-1 text-[var(--primary)]">
                      <Calendar className="w-3.5 h-3.5" /> {formatCatalogDateLabel(activeMeal.date)}
                    </span>
                  )}
                  {activeMeal.servings > 0 && <span>{activeMeal.servings} serving(s)</span>}
                </div>
              </div>

              {/* Nutrition Grid */}
              <div className="grid grid-cols-4 gap-2 text-center">
                {[
                  { label: "Calories", val: `${activeMeal.calories}` },
                  { label: "Protein", val: `${activeMeal.proteinG}g` },
                  { label: "Carbs", val: `${activeMeal.carbsG}g` },
                  { label: "Fat", val: `${activeMeal.fatG}g` },
                ].map((macro) => (
                  <div
                    key={macro.label}
                    className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] py-2 px-1"
                  >
                    <p className="text-sm font-black text-[var(--fg)] tabular-nums">{macro.val}</p>
                    <p className="text-[10px] font-semibold text-[var(--fg-muted)] uppercase tracking-wider">
                      {macro.label}
                    </p>
                  </div>
                ))}
              </div>

              {activeMeal.summary && (
                <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
                  {activeMeal.summary}
                </p>
              )}

              {/* Ingredients */}
              {activeMeal.ingredients.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
                    Ingredients
                  </h4>
                  <ul className="space-y-1 text-xs text-[var(--fg-muted)] list-disc list-inside">
                    {activeMeal.ingredients.map((ing, idx) => (
                      <li key={`${ing}_${idx}`}>{ing}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Preparation Steps */}
              {activeMeal.steps.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
                    Steps
                  </h4>
                  <ol className="space-y-2 text-xs text-[var(--fg-muted)] list-decimal list-inside leading-relaxed">
                    {activeMeal.steps.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--line)]">
                {activeMeal.sourceUrl && (
                  <a
                    href={activeMeal.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] hover:border-[var(--primary)]/50 text-xs font-bold text-[var(--fg)] inline-flex items-center justify-center gap-1.5"
                  >
                    <span>Original Source</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                {onQuickLog && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerRecordHaptic(15);
                      onQuickLog({
                        name: activeMeal.title,
                        calories: activeMeal.calories,
                        proteinG: activeMeal.proteinG,
                        carbsG: activeMeal.carbsG,
                        fatG: activeMeal.fatG,
                      });
                      setActiveMeal(null);
                    }}
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Log Meal</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
