import React from "react";
import { Check, Coffee, Cookie, Footprints, HeartHandshake, Sparkles, Utensils } from "lucide-react";
import {
  AFTER_MEAL_HABIT_OPTIONS,
  BOREDOM_HABIT_OPTIONS,
  CRAVED_FOOD_OPTIONS,
  REGULAR_FOOD_OPTIONS,
  SUBSTANCE_USE_OPTIONS,
  type LifestyleHabits,
  type SubstanceUseHabit,
} from "../../../constants/lifestyleHabits";

interface StepLifestyleHabitsProps {
  value: LifestyleHabits;
  onChange: (next: LifestyleHabits) => void;
  compact?: boolean;
}

function MultiChipSection({
  title,
  subtitle,
  icon,
  options,
  selected,
  otherValue,
  onToggle,
  onOtherChange,
  otherPlaceholder,
  idPrefix,
}: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  options: string[];
  selected: string[];
  otherValue?: string;
  onToggle: (option: string) => void;
  onOtherChange: (val: string) => void;
  otherPlaceholder: string;
  idPrefix: string;
}) {
  const showOtherInput = selected.includes("Other");
  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
      <div className="flex items-start gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-[var(--primary)]/12 text-[var(--primary)] flex items-center justify-center shrink-0 mt-0.5">
          {icon}
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-black text-[var(--fg)] leading-snug">{title}</h3>
          <p className="text-[11px] text-[var(--fg-muted)] leading-snug">{subtitle}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {options.map((opt) => {
          const active = selected.includes(opt);
          const slug = opt.toLowerCase().replace(/[^a-z0-9]+/g, "-");
          return (
            <button
              key={opt}
              id={`${idPrefix}-${slug}`}
              type="button"
              aria-pressed={active}
              onClick={() => onToggle(opt)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer active:scale-[0.97] ${
                active
                  ? "bg-[var(--primary)] border-[var(--primary)] text-white shadow-xs"
                  : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg)] hover:border-[var(--primary)]/50"
              }`}
            >
              {active && <Check className="w-3.5 h-3.5 shrink-0" />}
              <span>{opt}</span>
            </button>
          );
        })}
      </div>

      {showOtherInput && (
        <input
          type="text"
          value={otherValue || ""}
          onChange={(e) => onOtherChange(e.target.value)}
          placeholder={otherPlaceholder}
          maxLength={140}
          className="w-full min-h-[42px] px-3 rounded-xl border border-[var(--line)] bg-[var(--bg)] text-sm text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/40"
        />
      )}
    </section>
  );
}

export default function StepLifestyleHabits({
  value,
  onChange,
  compact = false,
}: StepLifestyleHabitsProps) {
  const toggleMulti = (
    field: "regularFoods" | "cravedFoods" | "boredomHabits" | "afterMealHabits",
    option: string
  ) => {
    const current = Array.isArray(value[field]) ? value[field] : [];
    const exists = current.includes(option);
    let next = exists ? current.filter((item) => item !== option) : [...current, option];

    if (field === "cravedFoods") {
      if (option === "Rarely have cravings" && !exists) {
        next = ["Rarely have cravings"];
      } else if (option !== "Rarely have cravings" && !exists) {
        next = next.filter((item) => item !== "Rarely have cravings");
      }
    }

    onChange({
      ...value,
      [field]: next,
    });
  };

  return (
    <div className={`flex flex-col ${compact ? "gap-3" : "gap-4"}`}>
      {!compact && (
        <div className="rounded-2xl border border-[var(--primary)]/20 bg-[var(--primary)]/6 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-[var(--fg-muted)]">
          <Sparkles className="w-4 h-4 text-[var(--primary)] shrink-0" />
          <span>
            No judgment here — your AI Coach and Nutrition Hub use these answers to give realistic, supportive tips that fit your real life.
          </span>
        </div>
      )}

      {/* 1. Regular foods */}
      <MultiChipSection
        idPrefix="lifestyle-regular"
        title="1. What foods do you eat regularly?"
        subtitle="Select all that apply"
        icon={<Utensils className="w-4 h-4" />}
        options={REGULAR_FOOD_OPTIONS}
        selected={value.regularFoods || []}
        otherValue={value.regularFoodsOther}
        otherPlaceholder="Type other foods you eat regularly..."
        onToggle={(opt) => toggleMulti("regularFoods", opt)}
        onOtherChange={(regularFoodsOther) => onChange({ ...value, regularFoodsOther })}
      />

      {/* 2. Food cravings */}
      <MultiChipSection
        idPrefix="lifestyle-cravings"
        title="2. What foods do you crave most often?"
        subtitle="Select all that apply"
        icon={<Cookie className="w-4 h-4" />}
        options={CRAVED_FOOD_OPTIONS}
        selected={value.cravedFoods || []}
        otherValue={value.cravedFoodsOther}
        otherPlaceholder="Type other foods you crave..."
        onToggle={(opt) => toggleMulti("cravedFoods", opt)}
        onOtherChange={(cravedFoodsOther) => onChange({ ...value, cravedFoodsOther })}
      />

      {/* 3. Alcohol / Smoke */}
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[var(--primary)]/12 text-[var(--primary)] flex items-center justify-center shrink-0 mt-0.5">
            <HeartHandshake className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-black text-[var(--fg)] leading-snug">
              3. Do you consume alcohol, smoke, both, or neither?
            </h3>
            <p className="text-[11px] text-[var(--fg-muted)] leading-snug">
              Choose one option — shared privately with your AI Coach
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {SUBSTANCE_USE_OPTIONS.map((opt) => {
            const active = value.substanceUse === opt.id;
            return (
              <button
                key={opt.id}
                id={`lifestyle-substance-${opt.id}`}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  onChange({
                    ...value,
                    substanceUse: opt.id as SubstanceUseHabit,
                  })
                }
                className={`min-h-[60px] p-3 rounded-xl border text-left transition cursor-pointer active:scale-[0.98] ${
                  active
                    ? "bg-[var(--primary)]/10 border-[var(--primary)] text-[var(--fg)]"
                    : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg)] hover:border-[var(--primary)]/50"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-black">{opt.label}</span>
                  {active && <Check className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />}
                </div>
                <p className="text-[10px] text-[var(--fg-muted)] mt-0.5 leading-snug">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. When bored */}
      <MultiChipSection
        idPrefix="lifestyle-boredom"
        title="4. What do you usually do when you feel bored?"
        subtitle="Select all that apply"
        icon={<Coffee className="w-4 h-4" />}
        options={BOREDOM_HABIT_OPTIONS}
        selected={value.boredomHabits || []}
        otherValue={value.boredomHabitsOther}
        otherPlaceholder="Tell us what else you do when bored..."
        onToggle={(opt) => toggleMulti("boredomHabits", opt)}
        onOtherChange={(boredomHabitsOther) => onChange({ ...value, boredomHabitsOther })}
      />

      {/* 5. After eating */}
      <MultiChipSection
        idPrefix="lifestyle-after-meal"
        title="5. What do you usually do after eating?"
        subtitle="For example, sit, lie down, walk, or engage in activities"
        icon={<Footprints className="w-4 h-4" />}
        options={AFTER_MEAL_HABIT_OPTIONS}
        selected={value.afterMealHabits || []}
        otherValue={value.afterMealHabitsOther}
        otherPlaceholder="Tell us what else you do after eating..."
        onToggle={(opt) => toggleMulti("afterMealHabits", opt)}
        onOtherChange={(afterMealHabitsOther) => onChange({ ...value, afterMealHabitsOther })}
      />
    </div>
  );
}
