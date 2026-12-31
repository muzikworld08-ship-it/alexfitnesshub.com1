import React, { useEffect, useMemo, useState } from "react";
import { Calendar, Clock, Plus, Search, Utensils } from "lucide-react";
import { HEALTHY_MEAL_IDEAS, type HealthyMealIdea } from "../../data/healthyMeals";
import { formatCatalogDateLabel, listPublishedDailyMeals } from "../../services/nutritionCatalogService";
import { EmptyStateCard, triggerRecordHaptic } from "../ui/InteractivePrimitives";
import { FoodPhotoThumb } from "../../utils/foodPhotos";

interface HealthyMealsPanelProps {
  onQuickLog?: (meal: {
    name: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  }) => void;
}

export default function HealthyMealsPanel({ onQuickLog }: HealthyMealsPanelProps) {
  const [region, setRegion] = useState<"All" | "African" | "International">("All");
  const [mealType, setMealType] = useState<"all" | "breakfast" | "lunch" | "dinner" | "snack">("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<HealthyMealIdea | null>(null);
  const [adminMeals, setAdminMeals] = useState<HealthyMealIdea[]>([]);
  const [visibleCount, setVisibleCount] = useState(16);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    listPublishedDailyMeals()
      .then((items) => {
        if (active) {
          setAdminMeals(items);
          setCatalogError(null);
        }
      })
      .catch(() => {
        if (active) {
          setCatalogError("Live daily meals could not be loaded right now. Showing built-in meals.");
        }
      })
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setVisibleCount(16);
  }, [region, mealType, query]);

  const allMeals = useMemo(
    () => [...adminMeals, ...HEALTHY_MEAL_IDEAS],
    [adminMeals]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allMeals.filter((m) => {
      if (region !== "All" && m.region !== region) return false;
      if (mealType !== "all" && m.mealType !== mealType) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q)) ||
        m.ingredients.some((i) => i.toLowerCase().includes(q))
      );
    });
  }, [allMeals, region, mealType, query]);

  const visibleMeals = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount]
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-black uppercase tracking-tight text-[var(--fg)]">
            Healthy Meals
          </h2>
          <p className="text-xs text-[var(--fg-muted)]">
            Balanced African &amp; international whole-food meal ideas. Nutrition values are <strong>Estimated</strong>.
          </p>
        </div>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-[var(--fg-subtle)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search meals, ingredients, or tags..."
          className="w-full h-10 pl-9 pr-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-sm text-[var(--fg)]"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {(["All", "African", "International"] as const).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRegion(r)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
              region === r
                ? "bg-[var(--primary)] text-white border-[var(--primary)]"
                : "bg-[var(--surface)] text-[var(--fg-muted)] border-[var(--line)]"
            }`}
          >
            {r}
          </button>
        ))}
        <span className="w-px h-6 bg-[var(--line)] self-center hidden sm:block" />
        {(["all", "breakfast", "lunch", "dinner", "snack"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setMealType(t)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize border transition-all cursor-pointer ${
              mealType === t
                ? "bg-[var(--fg)] text-[var(--bg)] border-[var(--fg)]"
                : "bg-[var(--surface)] text-[var(--fg-muted)] border-[var(--line)]"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {catalogError && (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--fg-muted)]">
          {catalogError}
        </div>
      )}

      {loadingCatalog && filtered.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" aria-label="Loading meals">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 flex gap-3 animate-pulse">
              <div className="w-20 h-20 rounded-xl bg-[var(--surface-2)] shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-24 rounded bg-[var(--surface-2)]" />
                <div className="h-4 w-3/4 rounded bg-[var(--surface-2)]" />
                <div className="h-3 w-full rounded bg-[var(--surface-2)]" />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyStateCard
          icon={Utensils}
          title="No matching meals"
          description="Try clearing your search or switching meal region."
          actionLabel="Reset filters"
          onAction={() => {
            setRegion("All");
            setMealType("all");
            setQuery("");
          }}
        />
      ) : (
        <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {visibleMeals.map((meal) => {
            const firstPhoto = meal.photos && meal.photos.length > 0 ? meal.photos[0] : null;
            const isExpanded = selected?.id === meal.id;
            return (
              <div
                key={meal.id}
                className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 flex flex-col justify-between gap-3 afh-card-select-none"
              >
                <div className="space-y-2">
                  <div className="flex items-start gap-3">
                    <div className="relative w-20 h-20 shrink-0">
                      {firstPhoto ? (
                        <img
                          src={firstPhoto}
                          alt={meal.name}
                          loading="lazy"
                          className="w-20 h-20 rounded-xl object-cover border border-[var(--line)]"
                        />
                      ) : (
                        <FoodPhotoThumb
                          name={`${meal.name} ${meal.ingredients.slice(0, 2).join(" ")}`}
                          className="w-20 h-20 rounded-xl"
                        />
                      )}
                      {meal.photos && meal.photos.length > 1 && (
                        <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-[var(--bg)]/85 text-[9px] font-bold text-[var(--fg)]">
                          {meal.photos.length} photos
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--fg-muted)]">
                        <span className="truncate">
                          {meal.region} · <span className="capitalize">{meal.mealType}</span>
                          {meal.isAdminCatalog && (
                            <span className="ml-1.5 text-[var(--primary)] font-bold">Official</span>
                          )}
                        </span>
                        <span className="inline-flex items-center gap-1 shrink-0">
                          <Clock className="w-3 h-3" /> {meal.prepMinutes + (meal.cookMinutes || 0)}m
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-[var(--fg)] leading-snug line-clamp-2">{meal.name}</h3>
                      {meal.date && (
                        <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--primary)]">
                          <Calendar className="w-3 h-3 shrink-0" />
                          <span>{formatCatalogDateLabel(meal.date)}</span>
                        </div>
                      )}
                      <div className="text-[11px] font-semibold text-[var(--fg)] tabular-nums">
                        ~{meal.estimatedCalories} kcal · P {meal.estimatedProteinG}g · C {meal.estimatedCarbsG}g · F {meal.estimatedFatG}g
                        {meal.estimatedFiberG ? ` · Fiber ${meal.estimatedFiberG}g` : ""}{" "}
                        <span className="text-[var(--fg-subtle)] font-normal">(Estimated)</span>
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-[var(--fg-muted)] leading-relaxed">{meal.summary}</p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--line)]">
                  <button
                    type="button"
                    onClick={() => setSelected(isExpanded ? null : meal)}
                    className="text-xs font-bold text-[var(--primary)] cursor-pointer"
                  >
                    {isExpanded ? "Hide details" : "Details"}
                  </button>
                  {onQuickLog && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerRecordHaptic(15);
                        onQuickLog({
                          name: meal.name,
                          calories: meal.estimatedCalories,
                          proteinG: meal.estimatedProteinG,
                          carbsG: meal.estimatedCarbsG,
                          fatG: meal.estimatedFatG,
                        });
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-bold cursor-pointer active:scale-95"
                    >
                      <Plus className="w-3.5 h-3.5" /> Log
                    </button>
                  )}
                </div>

                {isExpanded && (
                  <div className="space-y-2.5 pt-2 border-t border-[var(--line)]">
                    {meal.photos && meal.photos.length > 1 && (
                      <div className="grid grid-cols-3 gap-1.5">
                        {meal.photos.slice(0, 3).map((url, idx) => (
                          <img
                            key={`${url}_${idx}`}
                            src={url}
                            alt={`${meal.name} photo ${idx + 1}`}
                            className="w-full h-20 object-cover rounded-lg border border-[var(--line)]"
                          />
                        ))}
                      </div>
                    )}
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg)] mb-1">
                        Ingredients
                      </p>
                      <ul className="text-xs text-[var(--fg-muted)] space-y-1 list-disc list-inside">
                        {meal.ingredients.map((ing, idx) => (
                          <li key={`${ing}_${idx}`}>{ing}</li>
                        ))}
                      </ul>
                    </div>
                    {meal.steps && meal.steps.length > 0 && (
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg)] mb-1">
                          Steps
                        </p>
                        <ol className="text-xs text-[var(--fg-muted)] space-y-1 list-decimal list-inside">
                          {meal.steps.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {filtered.length > visibleMeals.length && (
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + 16)}
            className="w-full min-h-[44px] rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer active:scale-[0.99]"
          >
            Show More Meals ({filtered.length - visibleMeals.length} remaining)
          </button>
        )}
        </div>
      )}
    </section>
  );
}
