import React, { useMemo, useState } from "react";
import { CheckCircle2, Info, ShieldAlert } from "lucide-react";
import type { UserProfile } from "../../types";
import { assessBodySafety } from "../../utils/bodySafetyRules";
import { AnimatedRing, triggerRecordHaptic } from "../ui/InteractivePrimitives";

interface MacrosEducationPanelProps {
  user?: UserProfile | null;
  todayProteinG?: number;
  todayCarbsG?: number;
  todayFatG?: number;
  targetProteinG?: number;
  targetCarbsG?: number;
  targetFatG?: number;
}

const QUIZ = [
  {
    q: "How many calories are approximately in 1 gram of protein?",
    options: ["4 kcal", "7 kcal", "9 kcal"],
    answer: 0,
  },
  {
    q: "Which macronutrient provides about 9 kcal per gram?",
    options: ["Carbohydrates", "Protein", "Dietary Fat"],
    answer: 2,
  },
  {
    q: "Which macro primarily supports muscle repair after strength training?",
    options: ["Protein", "Added Sugar", "Water"],
    answer: 0,
  },
  {
    q: "Whole-grain oats, beans, and tubers are rich sources of:",
    options: ["Trans fats", "Complex carbohydrates & fiber", "Pure sodium"],
    answer: 1,
  },
  {
    q: "Balanced fat intake is helpful for:",
    options: ["Replacing all water", "Hormone support & fat-soluble vitamins", "Skipping protein"],
    answer: 1,
  },
];

export default function MacrosEducationPanel({
  user,
  todayProteinG = 0,
  todayCarbsG = 0,
  todayFatG = 0,
  targetProteinG = 120,
  targetCarbsG = 220,
  targetFatG = 65,
}: MacrosEducationPanelProps) {
  const safety = useMemo(() => assessBodySafety(user), [user]);
  const [weightKg, setWeightKg] = useState("70");
  const [goal, setGoal] = useState<"maintain" | "muscle" | "fat_loss">("maintain");
  const [answers, setAnswers] = useState<Record<number, number>>({});

  const calc = useMemo(() => {
    const w = Math.max(30, Math.min(250, Number(weightKg) || 70));
    const effectiveGoal = safety.restrictDeficit && goal === "fat_loss" ? "maintain" : goal;
    const kcalPerKg = effectiveGoal === "fat_loss" ? 26 : effectiveGoal === "muscle" ? 34 : 30;
    const estCalories = Math.round(w * kcalPerKg);
    const proteinG = Math.round(w * (effectiveGoal === "maintain" ? 1.6 : 1.8));
    const fatG = Math.round((estCalories * 0.25) / 9);
    const carbsG = Math.max(50, Math.round((estCalories - proteinG * 4 - fatG * 9) / 4));
    return { estCalories, proteinG, carbsG, fatG, effectiveGoal };
  }, [weightKg, goal, safety.restrictDeficit]);

  const quizScore = QUIZ.reduce(
    (sum, item, idx) => sum + (answers[idx] === item.answer ? 1 : 0),
    0
  );

  return (
    <section className="space-y-4">
      {/* Today Rings Card */}
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-black uppercase tracking-tight text-[var(--fg)]">
            Today&apos;s Macros
          </h2>
          <span className="text-[11px] text-[var(--fg-muted)]">Estimated targets</span>
        </div>
        <div className="grid grid-cols-3 gap-2 place-items-center">
          <AnimatedRing
            value={todayProteinG}
            max={targetProteinG}
            color="#E10600"
            label={`${Math.round(todayProteinG)}g`}
            sublabel={`Protein / ${targetProteinG}g`}
          />
          <AnimatedRing
            value={todayCarbsG}
            max={targetCarbsG}
            color="#E65100"
            label={`${Math.round(todayCarbsG)}g`}
            sublabel={`Carbs / ${targetCarbsG}g`}
          />
          <AnimatedRing
            value={todayFatG}
            max={targetFatG}
            color="#1A73E8"
            label={`${Math.round(todayFatG)}g`}
            sublabel={`Fat / ${targetFatG}g`}
          />
        </div>
      </div>

      {/* Learn About Macros Guide */}
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
        <div className="flex items-center gap-2 text-[var(--fg)]">
          <Info className="w-4 h-4 text-[var(--primary)]" />
          <h3 className="text-sm font-black uppercase tracking-tight">Learn About Macros</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="rounded-xl bg-[var(--surface-2)] p-3 space-y-1">
            <p className="font-bold text-[var(--fg)]">Protein · 4 kcal/g</p>
            <p className="text-[var(--fg-muted)]">Supports muscle recovery and fullness. Found in eggs, fish, beans, poultry, and yogurt.</p>
          </div>
          <div className="rounded-xl bg-[var(--surface-2)] p-3 space-y-1">
            <p className="font-bold text-[var(--fg)]">Carbs · 4 kcal/g</p>
            <p className="text-[var(--fg-muted)]">Primary training fuel. Prioritize oats, rice, plantain, sweet potatoes, fruit, and legumes.</p>
          </div>
          <div className="rounded-xl bg-[var(--surface-2)] p-3 space-y-1">
            <p className="font-bold text-[var(--fg)]">Healthy Fats · 9 kcal/g</p>
            <p className="text-[var(--fg-muted)]">Supports vitamins and hormones. Found in avocado, groundnuts, olive oil, seeds, and oily fish.</p>
          </div>
        </div>
      </div>

      {/* Interactive Macro Calculator with Safety Rules */}
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
        <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
          Quick Macro Calculator <span className="text-[var(--fg-muted)] font-semibold normal-case">(Estimated)</span>
        </h3>

        {safety.restrictDeficit && (
          <div className="rounded-xl border border-[var(--warning)]/50 bg-[var(--warning)]/10 p-3 flex items-start gap-2 text-xs text-[var(--fg)]">
            <ShieldAlert className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
            <span>
              Calorie-deficit targets are disabled for safety ({safety.reasons.join(", ")}). {safety.guidanceText}
            </span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-bold text-[var(--fg)]">Weight (kg)</label>
            <input
              type="number"
              min="30"
              max="250"
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              className="mt-1 w-full h-10 px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-[var(--fg)]">Focus</label>
            <select
              value={safety.restrictDeficit && goal === "fat_loss" ? "maintain" : goal}
              onChange={(e) => setGoal(e.target.value as "maintain" | "muscle" | "fat_loss")}
              className="mt-1 w-full h-10 px-2 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--fg)]"
            >
              <option value="maintain">Balanced maintenance</option>
              <option value="muscle">Build strength</option>
              {!safety.restrictDeficit && <option value="fat_loss">Gentle fat loss</option>}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-2 text-center pt-1">
          <div className="rounded-xl bg-[var(--surface-2)] p-2.5">
            <p className="text-sm font-black text-[var(--fg)] tabular-nums">{calc.estCalories}</p>
            <p className="text-[10px] text-[var(--fg-muted)]">Est. kcal</p>
          </div>
          <div className="rounded-xl bg-[var(--surface-2)] p-2.5">
            <p className="text-sm font-black text-[var(--fg)] tabular-nums">{calc.proteinG}g</p>
            <p className="text-[10px] text-[var(--fg-muted)]">Protein</p>
          </div>
          <div className="rounded-xl bg-[var(--surface-2)] p-2.5">
            <p className="text-sm font-black text-[var(--fg)] tabular-nums">{calc.carbsG}g</p>
            <p className="text-[10px] text-[var(--fg-muted)]">Carbs</p>
          </div>
          <div className="rounded-xl bg-[var(--surface-2)] p-2.5">
            <p className="text-sm font-black text-[var(--fg)] tabular-nums">{calc.fatG}g</p>
            <p className="text-[10px] text-[var(--fg-muted)]">Fat</p>
          </div>
        </div>
      </div>

      {/* 5-Question Quiz */}
      <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
            5-Question Macro Quiz
          </h3>
          <span className="text-xs font-bold text-[var(--primary)] inline-flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> {quizScore}/{QUIZ.length}
          </span>
        </div>
        <div className="space-y-3">
          {QUIZ.map((item, idx) => (
            <div key={idx} className="space-y-1.5">
              <p className="text-xs font-bold text-[var(--fg)]">
                {idx + 1}. {item.q}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {item.options.map((opt, optIdx) => {
                  const chosen = answers[idx] === optIdx;
                  const isCorrect = optIdx === item.answer;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setAnswers((prev) => ({ ...prev, [idx]: optIdx }));
                        if (isCorrect) triggerRecordHaptic(14);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        chosen
                          ? isCorrect
                            ? "bg-[var(--success)] text-white border-[var(--success)]"
                            : "bg-[var(--danger)] text-white border-[var(--danger)]"
                          : "bg-[var(--surface-2)] text-[var(--fg)] border-[var(--line)]"
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
