import React from "react";
import { AlertCircle, CalendarDays, Info, ShieldCheck, User } from "lucide-react";
import {
  calculateFitnessAgeEstimate,
  type OnboardingFitnessLevel,
} from "../onboardingConfig";
import { computeAgeFromDob } from "../../../utils/nutritionTargets";
import { getLocalDateKey } from "../../../utils/timezone";

function computeExactAge(dob?: string): number | null {
  if (!dob || !dob.trim()) return null;
  const parsed = new Date(dob);
  if (Number.isNaN(parsed.getTime())) return null;
  const today = new Date();
  let years = today.getFullYear() - parsed.getFullYear();
  const m = today.getMonth() - parsed.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < parsed.getDate())) {
    years--;
  }
  return years;
}

export function StepIdentityDob({
  name,
  dateOfBirth,
  onChangeName,
  onChangeDob,
}: {
  name?: string;
  dateOfBirth?: string;
  onChangeName: (name: string) => void;
  onChangeDob: (dob: string, computedAge: number | undefined) => void;
}) {
  const exactAge = computeExactAge(dateOfBirth);
  const validAge = computeAgeFromDob(dateOfBirth);
  const isUnder13 = exactAge !== null && exactAge < 13;
  const isTeen = exactAge !== null && exactAge >= 13 && exactAge < 18;
  const isInvalidFuture = exactAge !== null && exactAge < 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <label
          htmlFor="onboarding-name-input"
          className="text-xs font-extrabold uppercase tracking-wider text-[var(--fg-muted)] px-1"
        >
          First name or nickname
        </label>
        <div className="relative">
          <User className="w-5 h-5 text-[var(--fg-muted)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="onboarding-name-input"
            type="text"
            autoComplete="given-name"
            maxLength={50}
            value={name || ""}
            onChange={(e) => onChangeName(e.target.value)}
            placeholder="e.g. Alex"
            className="w-full min-h-[54px] pl-12 pr-4 rounded-2xl bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] placeholder:text-[var(--fg-muted)] text-[15px] font-semibold focus:outline-none focus:border-[var(--primary)]"
          />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <label
          htmlFor="onboarding-dob-input"
          className="text-xs font-extrabold uppercase tracking-wider text-[var(--fg-muted)] px-1"
        >
          Date of birth
        </label>
        <div className="relative">
          <CalendarDays className="w-5 h-5 text-[var(--fg-muted)] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="onboarding-dob-input"
            type="date"
            autoComplete="bday"
            max={getLocalDateKey(Date.now())}
            value={dateOfBirth || ""}
            onChange={(e) => {
              const raw = e.target.value;
              const ageVal = computeExactAge(raw);
              onChangeDob(
                raw,
                ageVal !== null && ageVal >= 0 && ageVal <= 105 ? ageVal : undefined
              );
            }}
            className="w-full min-h-[54px] pl-12 pr-4 rounded-2xl bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] text-[15px] font-semibold focus:outline-none focus:border-[var(--primary)]"
          />
        </div>

        {exactAge !== null && !isInvalidFuture && !isUnder13 && (
          <p className="text-xs font-semibold text-[var(--fg-muted)] px-1 tabular-nums">
            Age: {validAge ?? exactAge} years old
          </p>
        )}
      </div>

      {(isUnder13 || isInvalidFuture) && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--danger)]/50 bg-[var(--danger)]/10 px-4 py-3 flex items-start gap-2.5 text-xs font-semibold text-[var(--fg)] leading-relaxed"
        >
          <AlertCircle className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5" />
          <span>
            {isInvalidFuture
              ? "Please enter a valid date of birth in the past."
              : "AlexFitnessHub is available for ages 13 and older. Please ask a parent or guardian for support."}
          </span>
        </div>
      )}

      {isTeen && (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--fg-muted)] leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-[var(--success)] shrink-0 mt-0.5" />
          <span>
            Because you are under 18, we skip calorie-deficit targets and keep your plan focused on balanced whole foods and safe training.
          </span>
        </div>
      )}
    </div>
  );
}

export function StepFitnessAge({
  age,
  fitnessLevel,
  daysPerWeek,
}: {
  age: number;
  fitnessLevel?: OnboardingFitnessLevel;
  daysPerWeek?: 3 | 4 | 5;
}) {
  const result = calculateFitnessAgeEstimate(age, fitnessLevel, daysPerWeek);

  const summaryLine =
    result.comparison === "younger"
      ? "Your current routine points to a younger estimated fitness age than your calendar age."
      : result.comparison === "older"
        ? "Regular training over the coming weeks can help move this estimate closer to or below your age."
        : "Your estimated fitness age sits close to your calendar age right now.";

  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 text-center space-y-5">
        <div className="flex items-end justify-center gap-6">
          <div className="space-y-1">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
              Actual age
            </span>
            <span className="block text-3xl font-black tabular-nums text-[var(--fg-muted)]">
              {age}
            </span>
          </div>

          <div className="h-12 w-px bg-[var(--line)]" aria-hidden="true" />

          <div className="space-y-1">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--primary)]">
              Estimated
            </span>
            <span className="block text-5xl font-black tabular-nums text-[var(--fg)] leading-none">
              {result.fitnessAge}
            </span>
          </div>
        </div>

        <p className="text-sm text-[var(--fg)] leading-relaxed font-medium">
          {summaryLine}
        </p>

        <div className="pt-3 border-t border-[var(--line)] flex items-start gap-2 text-left text-xs text-[var(--fg-muted)] leading-relaxed">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-[var(--fg-muted)]" />
          <span>
            This is a simple training estimate calculated from your age ({age}), fitness level ({fitnessLevel || "Beginner"}), and weekly schedule ({daysPerWeek || 3} days/week). It is not a medical measurement.
          </span>
        </div>
      </div>
    </div>
  );
}
