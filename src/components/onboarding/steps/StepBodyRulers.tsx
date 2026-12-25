import React, { useEffect, useMemo, useRef } from "react";
import { AlertCircle, Minus, Plus } from "lucide-react";
import {
  computeBmi,
  validateTargetWeight,
  type OnboardingDraft,
  type OnboardingUnits,
} from "../onboardingConfig";
import { triggerHaptic } from "../../../platform/nativeBridge";

export type BodyRulerSubStep = "height" | "weight" | "target";

interface StepBodyRulersProps {
  draft: OnboardingDraft;
  subStep: BodyRulerSubStep;
  onChangeUnits: (units: OnboardingUnits) => void;
  onChangeHeightCm: (cm: number) => void;
  onChangeWeightKg: (kg: number) => void;
  onChangeTargetWeightKg: (kg: number) => void;
  onSelectSubStep: (sub: BodyRulerSubStep) => void;
}

const CM_PER_INCH = 2.54;
const LB_PER_KG = 2.20462262;
const TICK_PX = 10;

function formatFeetInches(cm: number): { main: string; unit: string } {
  const totalIn = Math.round(cm / CM_PER_INCH);
  const ft = Math.floor(totalIn / 12);
  const inch = totalIn % 12;
  return { main: `${ft}'${inch}"`, unit: "ft / in" };
}

function kgToLb(kg: number): number {
  return Math.round(kg * LB_PER_KG);
}

function lbToKg(lb: number): number {
  return Math.round((lb / LB_PER_KG) * 10) / 10;
}

function fireTickHaptic() {
  void triggerHaptic("light");
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(6);
    } catch {
      // Ignore blocked vibration calls
    }
  }
}

interface HorizontalSnapRulerProps {
  min: number;
  max: number;
  step: number;
  majorEvery: number;
  value: number;
  onChange: (next: number) => void;
  formatTickLabel: (val: number) => string;
  ariaLabel: string;
}

function HorizontalSnapRuler({
  min,
  max,
  step,
  majorEvery,
  value,
  onChange,
  formatTickLabel,
  ariaLabel,
}: HorizontalSnapRulerProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const lastHapticRef = useRef<number>(value);
  const ignoreScrollRef = useRef<boolean>(false);
  const scrollTimerRef = useRef<number | null>(null);

  const count = Math.round((max - min) / step);
  const clamped = Math.max(min, Math.min(max, value));
  const currentIndex = Math.round((clamped - min) / step);

  // Sync scroll position when unit changes or button adjustments fire
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const targetLeft = currentIndex * TICK_PX;
    if (Math.abs(el.scrollLeft - targetLeft) > 2) {
      ignoreScrollRef.current = true;
      el.scrollTo({ left: targetLeft, behavior: "auto" });
      window.setTimeout(() => {
        ignoreScrollRef.current = false;
      }, 60);
    }
  }, [currentIndex, min, max, step]);

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el || ignoreScrollRef.current) return;
    const idx = Math.max(0, Math.min(count, Math.round(el.scrollLeft / TICK_PX)));
    const nextVal = Math.round((min + idx * step) * 10) / 10;

    if (nextVal !== lastHapticRef.current) {
      lastHapticRef.current = nextVal;
      fireTickHaptic();
      onChange(nextVal);
    }

    if (scrollTimerRef.current !== null) {
      window.clearTimeout(scrollTimerRef.current);
    }
    scrollTimerRef.current = window.setTimeout(() => {
      el.scrollTo({ left: idx * TICK_PX, behavior: "smooth" });
    }, 90);
  };

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current);
      }
    };
  }, []);

  const ticks = useMemo(() => {
    const list: Array<{ idx: number; val: number; isMajor: boolean; isMid: boolean }> = [];
    for (let i = 0; i <= count; i++) {
      const val = Math.round((min + i * step) * 10) / 10;
      const isMajor = i % majorEvery === 0;
      const isMid = !isMajor && majorEvery >= 10 && i % (majorEvery / 2) === 0;
      list.push({ idx: i, val, isMajor, isMid });
    }
    return list;
  }, [count, min, step, majorEvery]);

  const nudge = (delta: number) => {
    const next = Math.max(min, Math.min(max, Math.round((clamped + delta) * 10) / 10));
    lastHapticRef.current = next;
    fireTickHaptic();
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="relative rounded-3xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden py-4">
        {/* Side fades */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-10 z-10"
          style={{
            background: "linear-gradient(to right, var(--surface) 10%, transparent 100%)",
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-10 z-10"
          style={{
            background: "linear-gradient(to left, var(--surface) 10%, transparent 100%)",
          }}
        />

        {/* Fixed center marker */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-2 bottom-2 w-[3px] -translate-x-1/2 rounded-full bg-[var(--primary)] z-20"
        />

        {/* Scrollable ruler track */}
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          role="slider"
          aria-label={ariaLabel}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={clamped}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
              e.preventDefault();
              nudge(-step);
            } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
              e.preventDefault();
              nudge(step);
            }
          }}
          className="overflow-x-auto scrollbar-none touch-pan-x snap-x snap-mandatory cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-[var(--primary)]"
        >
          <div
            className="relative flex items-end h-20"
            style={{
              width: `${count * TICK_PX}px`,
              paddingLeft: "50%",
              paddingRight: "50%",
              boxSizing: "content-box",
            }}
          >
            {ticks.map((t) => (
              <div
                key={t.idx}
                className="relative shrink-0 snap-center flex flex-col items-center justify-end"
                style={{ width: `${TICK_PX}px`, height: "100%" }}
              >
                {t.isMajor && (
                  <span className="absolute top-0 text-[11px] font-bold text-[var(--fg-muted)] whitespace-nowrap tabular-nums">
                    {formatTickLabel(t.val)}
                  </span>
                )}
                <span
                  className={`rounded-full ${
                    t.isMajor
                      ? "w-[2px] h-8 bg-[var(--fg)]"
                      : t.isMid
                        ? "w-[1.5px] h-5 bg-[var(--fg-muted)]"
                        : "w-[1px] h-3 bg-[var(--line)]"
                  }`}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Accessible fine-adjustment buttons */}
      <div className="flex items-center justify-center gap-4">
        <button
          type="button"
          onClick={() => nudge(-step)}
          aria-label={`Decrease ${ariaLabel}`}
          className="w-12 h-12 rounded-2xl border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--fg)] flex items-center justify-center cursor-pointer active:scale-95 transition"
        >
          <Minus className="w-5 h-5" />
        </button>
        <span className="text-xs font-semibold text-[var(--fg-muted)]">
          Drag ruler or tap buttons
        </span>
        <button
          type="button"
          onClick={() => nudge(step)}
          aria-label={`Increase ${ariaLabel}`}
          className="w-12 h-12 rounded-2xl border border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--surface-2)] text-[var(--fg)] flex items-center justify-center cursor-pointer active:scale-95 transition"
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}

export default function StepBodyRulers({
  draft,
  subStep,
  onChangeUnits,
  onChangeHeightCm,
  onChangeWeightKg,
  onChangeTargetWeightKg,
  onSelectSubStep,
}: StepBodyRulersProps) {
  const isMetric = draft.units === "metric";
  const targetValidation = useMemo(() => validateTargetWeight(draft), [draft]);
  const currentBmi = useMemo(
    () => computeBmi(draft.weightKg, draft.heightCm),
    [draft.weightKg, draft.heightCm]
  );

  const tabs: Array<{ id: BodyRulerSubStep; label: string }> = [
    { id: "height", label: "Height" },
    { id: "weight", label: "Current weight" },
    { id: "target", label: "Target weight" },
  ];

  // Display values
  const heightReadout = isMetric
    ? { main: `${Math.round(draft.heightCm)}`, unit: "cm" }
    : formatFeetInches(draft.heightCm);

  const weightReadout = isMetric
    ? { main: `${draft.weightKg.toFixed(1).replace(/\.0$/, "")}`, unit: "kg" }
    : { main: `${kgToLb(draft.weightKg)}`, unit: "lb" };

  const targetReadout = isMetric
    ? { main: `${draft.targetWeightKg.toFixed(1).replace(/\.0$/, "")}`, unit: "kg" }
    : { main: `${kgToLb(draft.targetWeightKg)}`, unit: "lb" };

  const deltaLabel = useMemo(() => {
    const absKg = Math.abs(targetValidation.deltaKg);
    if (absKg < 0.05) return "Same as your current weight";
    if (isMetric) {
      return `${absKg.toFixed(1).replace(/\.0$/, "")} kg ${
        targetValidation.deltaKg < 0 ? "below" : "above"
      } your current weight`;
    }
    const diffLb = Math.abs(kgToLb(draft.targetWeightKg) - kgToLb(draft.weightKg));
    return `${diffLb} lb ${
      targetValidation.deltaKg < 0 ? "below" : "above"
    } your current weight`;
  }, [targetValidation.deltaKg, isMetric, draft.targetWeightKg, draft.weightKg]);

  return (
    <div className="flex flex-col gap-5">
      {/* Sub-step selector */}
      <div className="grid grid-cols-3 gap-1.5">
        {tabs.map((tab) => {
          const active = subStep === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectSubStep(tab.id)}
              className={`min-h-[40px] px-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                active
                  ? "bg-[var(--primary)]/10 border-[var(--primary)] text-[var(--primary)]"
                  : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Metric | Imperial switch */}
      <div className="flex justify-center">
        <div
          role="group"
          aria-label="Measurement units"
          className="inline-grid grid-cols-2 p-1 rounded-2xl bg-[var(--surface)] border border-[var(--line)]"
        >
          {(["metric", "imperial"] as OnboardingUnits[]).map((u) => {
            const active = draft.units === u;
            return (
              <button
                key={u}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeUnits(u)}
                className={`min-h-[40px] min-w-[100px] px-4 rounded-xl text-xs font-bold uppercase tracking-wider transition cursor-pointer ${
                  active
                    ? "bg-[var(--primary)] text-white shadow-xs"
                    : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                {u === "metric" ? "Metric" : "Imperial"}
              </button>
            );
          })}
        </div>
      </div>

      {/* Big Readout */}
      {subStep === "height" && (
        <div className="flex flex-col gap-5">
          <div className="text-center space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              Your height
            </p>
            <div className="flex items-baseline justify-center gap-2">
              <span className="text-5xl font-black tracking-tight tabular-nums text-[var(--fg)]">
                {heightReadout.main}
              </span>
              <span className="text-lg font-bold text-[var(--fg-muted)]">
                {heightReadout.unit}
              </span>
            </div>
          </div>

          {isMetric ? (
            <HorizontalSnapRuler
              min={120}
              max={230}
              step={1}
              majorEvery={10}
              value={Math.round(draft.heightCm)}
              onChange={(cm) => onChangeHeightCm(cm)}
              formatTickLabel={(v) => `${v}`}
              ariaLabel="height in centimeters"
            />
          ) : (
            <HorizontalSnapRuler
              min={47}
              max={91}
              step={1}
              majorEvery={12}
              value={Math.round(draft.heightCm / CM_PER_INCH)}
              onChange={(inches) =>
                onChangeHeightCm(Math.max(120, Math.min(230, Math.round(inches * CM_PER_INCH))))
              }
              formatTickLabel={(inches) => `${Math.floor(inches / 12)}'${inches % 12}"`}
              ariaLabel="height in inches"
            />
          )}
        </div>
      )}

      {subStep === "weight" && (
        <div className="flex flex-col gap-5">
          <div className="text-center space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              Current weight
            </p>
            <div className="flex items-baseline justify-center gap-2">
              <span className="text-5xl font-black tracking-tight tabular-nums text-[var(--fg)]">
                {weightReadout.main}
              </span>
              <span className="text-lg font-bold text-[var(--fg-muted)]">
                {weightReadout.unit}
              </span>
            </div>
            <p className="text-xs font-medium text-[var(--fg-muted)] tabular-nums">
              Current BMI: {currentBmi.toFixed(1)}
            </p>
          </div>

          {isMetric ? (
            <HorizontalSnapRuler
              min={30}
              max={250}
              step={1}
              majorEvery={10}
              value={Math.round(draft.weightKg)}
              onChange={(kg) => onChangeWeightKg(kg)}
              formatTickLabel={(v) => `${v}`}
              ariaLabel="current weight in kilograms"
            />
          ) : (
            <HorizontalSnapRuler
              min={66}
              max={551}
              step={1}
              majorEvery={10}
              value={kgToLb(draft.weightKg)}
              onChange={(lb) => onChangeWeightKg(Math.max(30, Math.min(250, lbToKg(lb))))}
              formatTickLabel={(v) => `${v}`}
              ariaLabel="current weight in pounds"
            />
          )}
        </div>
      )}

      {subStep === "target" && (
        <div className="flex flex-col gap-5">
          <div className="text-center space-y-1.5">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              Target weight
            </p>
            <div className="flex items-baseline justify-center gap-2">
              <span className="text-5xl font-black tracking-tight tabular-nums text-[var(--fg)]">
                {targetReadout.main}
              </span>
              <span className="text-lg font-bold text-[var(--fg-muted)]">
                {targetReadout.unit}
              </span>
            </div>
            <p className="text-sm font-semibold text-[var(--fg)]">
              {deltaLabel}
            </p>
            <p className="text-xs font-medium text-[var(--fg-muted)] tabular-nums">
              Target BMI: {targetValidation.targetBmi.toFixed(1)}
            </p>
          </div>

          {isMetric ? (
            <HorizontalSnapRuler
              min={30}
              max={250}
              step={1}
              majorEvery={10}
              value={Math.round(draft.targetWeightKg)}
              onChange={(kg) => onChangeTargetWeightKg(kg)}
              formatTickLabel={(v) => `${v}`}
              ariaLabel="target weight in kilograms"
            />
          ) : (
            <HorizontalSnapRuler
              min={66}
              max={551}
              step={1}
              majorEvery={10}
              value={kgToLb(draft.targetWeightKg)}
              onChange={(lb) => onChangeTargetWeightKg(Math.max(30, Math.min(250, lbToKg(lb))))}
              formatTickLabel={(v) => `${v}`}
              ariaLabel="target weight in pounds"
            />
          )}

          {targetValidation.error && (
            <div
              role="alert"
              className="rounded-2xl border border-[var(--danger)]/50 bg-[var(--danger)]/10 px-4 py-3 flex items-start gap-2.5 text-xs font-semibold text-[var(--fg)] leading-relaxed"
            >
              <AlertCircle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" />
              <span>{targetValidation.error}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
