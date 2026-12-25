import React from "react";
import { Plus, Trash2 } from "lucide-react";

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
    onChange(items.filter((_, i) => i !== idx));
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
        <span className="text-[10px] font-black uppercase tracking-wider text-[var(--warning)]">
          Estimated
        </span>
      </div>

      <div className="space-y-2">
        {items.map((item, idx) => (
          <div
            key={idx}
            className="rounded-xl bg-[var(--surface)] border border-[var(--line)] p-2 space-y-1.5"
          >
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
        ))}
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
