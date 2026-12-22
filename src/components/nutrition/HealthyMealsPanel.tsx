import React, { useMemo, useState } from "react";
import { Clock, Plus, Search, Utensils } from "lucide-react";
import { HEALTHY_MEAL_IDEAS, type HealthyMealIdea } from "../../data/healthyMeals";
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return HEALTHY_MEAL_IDEAS.filter((m) => {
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
  }, [region, mealType, query]);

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

      {filtered.length === 0 ? (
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
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filtered.map((meal) => (
            <div
              key={meal.id}
              className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start gap-3">
                  <FoodPhotoThumb
                    name={`${meal.name} ${meal.ingredients.slice(0, 2).join(" ")}`}
                    className="w-20 h-20 rounded-xl"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--fg-muted)]">
                      <span className="truncate">{meal.region} · <span className="capitalize">{meal.mealType}</span></span>
                      <span className="inline-flex items-center gap-1 shrink-0">
                        <Clock className="w-3 h-3" /> {meal.prepMinutes}m
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[var(--fg)] leading-snug line-clamp-2">{meal.name}</h3>
                    <div className="text-[11px] font-semibold text-[var(--fg)] tabular-nums">
                      ~{meal.estimatedCalories} kcal · P {meal.estimatedProteinG}g · C {meal.estimatedCarbsG}g · F {meal.estimatedFatG}g{" "}
                      <span className="text-[var(--fg-subtle)] font-normal">(Estimated)</span>
                    </div>
                  </div>
                </div>
                <p className="text-xs text-[var(--fg-muted)] leading-relaxed">{meal.summary}</p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--line)]">
                <button
                  type="button"
                  onClick={() => setSelected(selected?.id === meal.id ? null : meal)}
                  className="text-xs font-bold text-[var(--primary)] cursor-pointer"
                >
                  {selected?.id === meal.id ? "Hide ingredients" : "Ingredients"}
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

              {selected?.id === meal.id && (
                <ul className="text-xs text-[var(--fg-muted)] space-y-1 pt-2 border-t border-[var(--line)] list-disc list-inside">
                  {meal.ingredients.map((ing) => (
                    <li key={ing}>{ing}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
