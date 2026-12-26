import React, { useState } from "react";
import { AlertTriangle, Plus, RotateCcw, Trash2 } from "lucide-react";

export interface EditableMealIngredient {
  name: string;
  portion: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

interface EditableEstimatedIngredientsProps {
  items: EditableMealIngredient[];
  onChange: (next: EditableMealIngredient[]) => void;
  title?: string;
}

const ADDED_INGREDIENT_REGEX =
  /\b(cooking oil|vegetable oil|olive oil|palm oil|groundnut oil|peanut oil|canola oil|sunflower oil|coconut oil|sesame oil|oil|butter|margarine|ghee|lard|mayo|mayonnaise|cream|dressing|syrup|sugar|honey|ketchup|gravy|glaze|sauce)\b/i;

export function isAddedIngredientName(name: string): boolean {
  return ADDED_INGREDIENT_REGEX.test(String(name || "").trim());
}

export function calculateAddedIngredientTotals(items: EditableMealIngredient[]) {
  const flagged = items.filter((it) => isAddedIngredientName(it.name));
  return {
    count: flagged.length,
    ...sumMealIngredients(flagged),
  };
}

export function sumMealIngredients(items: EditableMealIngredient[]) {
  return items.reduce(
    (acc, it) => ({
      calories: acc.calories + Math.max(0, Math.round(Number(it.calories) || 0)),
      proteinG: Math.round((acc.proteinG + Math.max(0, Number(it.proteinG) || 0)) * 10) / 10,
      carbsG: Math.round((acc.carbsG + Math.max(0, Number(it.carbsG) || 0)) * 10) / 10,
      fatG: Math.round((acc.fatG + Math.max(0, Number(it.fatG) || 0)) * 10) / 10,
    }),
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 }
  );
}

export default function EditableEstimatedIngredients({
  items,
  onChange,
  title = "Assumed ingredients & amounts (editable)",
}: EditableEstimatedIngredientsProps) {
  const [lastRemovedAdded, setLastRemovedAdded] = useState<{
    item: EditableMealIngredient;
    index: number;
  } | null>(null);

  const addedTotals = calculateAddedIngredientTotals(items);

  const updateRow = (
    idx: number,
    field: keyof EditableMealIngredient,
    raw: string
  ) => {
    const next = items.map((it, i) => {
      if (i !== idx) return it;
      if (field === "name" || field === "portion") {
        return { ...it, [field]: raw };
      }
      return { ...it, [field]: Math.max(0, Number(raw) || 0) };
    });
    onChange(next);
  };

  const removeRow = (idx: number) => {
    const target = items[idx];
    if (target && isAddedIngredientName(target.name)) {
      setLastRemovedAdded({ item: target, index: idx });
    }
    onChange(items.filter((_, i) => i !== idx));
  };

  const undoLastRemoved = () => {
    if (!lastRemovedAdded) return;
    const next = [...items];
    const insertAt = Math.min(lastRemovedAdded.index, next.length);
    next.splice(insertAt, 0, lastRemovedAdded.item);
    onChange(next);
    setLastRemovedAdded(null);
  };

  const addRow = () => {
    onChange([
      ...items,
      {
        name: "",
        portion: "100g",
        calories: 0,
        proteinG: 0,
        carbsG: 0,
        fatG: 0,
      },
    ]);
  };

  return (
    <div className="space-y-2 border-t border-[var(--line)] pt-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
          {title}
        </span>
        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--warning)]">
          Estimated
        </span>
      </div>

      {addedTotals.count > 0 && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-2.5 py-2 flex items-center gap-2 text-[11px] text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span className="font-medium leading-snug">
            {addedTotals.count} added ingredient{addedTotals.count > 1 ? "s" : ""} flagged (
            <span className="font-bold tabular-nums">{addedTotals.calories} kcal</span>). Remove any not used.
          </span>
        </div>
      )}

      {lastRemovedAdded && (
        <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-[var(--fg-muted)] truncate">
            Removed <strong className="text-[var(--fg)]">{lastRemovedAdded.item.name}</strong> ({lastRemovedAdded.item.calories} kcal)
          </span>
          <button
            type="button"
            onClick={undoLastRemoved}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] font-bold text-[var(--fg)] hover:border-[var(--primary)] cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            Undo
          </button>
        </div>
      )}

      <div className="space-y-2">
        {items.map((item, idx) => {
          const isAdded = isAddedIngredientName(item.name);
          const isOil = /\boil\b/i.test(item.name);
          return (
            <div
              key={idx}
              className={`rounded-xl border p-2 space-y-1.5 ${
                isAdded
                  ? "bg-amber-500/5 border-amber-500/45"
                  : "bg-[var(--surface)] border-[var(--line)]"
              }`}
            >
              {isAdded && (
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="w-3 h-3 shrink-0" />
                    Added ingredient
                  </span>
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    className="px-2 py-0.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-[10px] font-bold text-amber-800 dark:text-amber-200 cursor-pointer"
                  >
                    {isOil ? "Remove oil" : "Remove"}
                  </button>
                </div>
              )}

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  aria-label={`Ingredient ${idx + 1} name`}
                  value={item.name}
                  placeholder="Ingredient name"
                  onChange={(e) => updateRow(idx, "name", e.target.value)}
                  className="flex-1 min-w-0 min-h-[34px] px-2 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-xs font-semibold text-[var(--fg)] focus:outline-none focus:border-[var(--primary)]"
                />
                <input
                  type="text"
                  aria-label={`Ingredient ${idx + 1} amount`}
                  value={item.portion}
                  placeholder="100g"
                  onChange={(e) => updateRow(idx, "portion", e.target.value)}
                  className="w-20 shrink-0 min-h-[34px] px-2 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-xs font-mono text-[var(--fg)] focus:outline-none focus:border-[var(--primary)]"
                />
                <button
                  type="button"
                  aria-label={`Remove ingredient ${idx + 1}`}
                  onClick={() => removeRow(idx)}
                  className="w-8 h-8 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg-muted)] hover:text-[var(--danger)] flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                <label className="block">
                  <span className="text-[9px] font-bold uppercase text-[var(--fg-muted)] block">kcal</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={item.calories}
                    onChange={(e) => updateRow(idx, "calories", e.target.value)}
                    className="w-full min-h-[30px] px-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-[11px] font-mono tabular-nums text-[var(--fg)]"
                  />
                </label>
                <label className="block">
                  <span className="text-[9px] font-bold uppercase text-[var(--fg-muted)] block">P (g)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.5"
                    value={item.proteinG}
                    onChange={(e) => updateRow(idx, "proteinG", e.target.value)}
                    className="w-full min-h-[30px] px-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-[11px] font-mono tabular-nums text-[var(--fg)]"
                  />
                </label>
                <label className="block">
                  <span className="text-[9px] font-bold uppercase text-[var(--fg-muted)] block">C (g)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.5"
                    value={item.carbsG}
                    onChange={(e) => updateRow(idx, "carbsG", e.target.value)}
                    className="w-full min-h-[30px] px-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-[11px] font-mono tabular-nums text-[var(--fg)]"
                  />
                </label>
                <label className="block">
                  <span className="text-[9px] font-bold uppercase text-[var(--fg-muted)] block">F (g)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.5"
                    value={item.fatG}
                    onChange={(e) => updateRow(idx, "fatG", e.target.value)}
                    className="w-full min-h-[30px] px-1.5 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-[11px] font-mono tabular-nums text-[var(--fg)]"
                  />
                </label>
              </div>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={addRow}
        className="w-full min-h-[34px] rounded-xl bg-[var(--surface)] border border-dashed border-[var(--line)] hover:border-[var(--primary)] text-[11px] font-bold text-[var(--fg)] flex items-center justify-center gap-1 cursor-pointer"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>Add Ingredient</span>
      </button>
    </div>
  );
}
