import React from "react";
import {
  Flame,
  Dumbbell,
  TrendingUp,
  Sprout,
  Zap,
  Shield,
  Trophy,
  Clock,
  Sparkles,
  AlertTriangle,
  CheckCircle2,
  Bandage,
} from "lucide-react";
import {
  ONBOARDING_GOAL_OPTIONS,
  ONBOARDING_LEVEL_OPTIONS,
  ONBOARDING_INJURY_OPTIONS,
  ONBOARDING_SESSION_LENGTH_OPTIONS,
  type OnboardingGoal,
  type OnboardingFitnessLevel,
  type OnboardingSessionLength,
} from "../onboardingConfig";
import type { OnboardingInjuryId } from "../../../utils/injuryFilter";
import { OptionRow } from "../OnboardingPrimitives";

export function StepGoal({
  value,
  onChange,
}: {
  value?: OnboardingGoal;
  onChange: (goal: OnboardingGoal) => void;
}) {
  const iconFor = (id: OnboardingGoal) => {
    if (id === "lose_weight") return <Flame className="w-5 h-5" />;
    if (id === "gain_muscle") return <Dumbbell className="w-5 h-5" />;
    return <TrendingUp className="w-5 h-5" />;
  };

  return (
    <div className="flex flex-col gap-3">
      {ONBOARDING_GOAL_OPTIONS.map((opt) => (
        <OptionRow
          key={opt.id}
          id={`onboarding-goal-${opt.id}`}
          selected={value === opt.id}
          label={opt.label}
          description={opt.description}
          icon={iconFor(opt.id)}
          onClick={() => onChange(opt.id)}
          variant="radio"
        />
      ))}
    </div>
  );
}

export function StepFitnessLevel({
  value,
  onChange,
}: {
  value?: OnboardingFitnessLevel;
  onChange: (level: OnboardingFitnessLevel) => void;
}) {
  const iconFor = (id: OnboardingFitnessLevel) => {
    if (id === "Beginner") return <Sprout className="w-5 h-5" />;
    if (id === "Intermediate") return <Zap className="w-5 h-5" />;
    if (id === "Advanced") return <Shield className="w-5 h-5" />;
    return <Trophy className="w-5 h-5" />;
  };

  return (
    <div className="flex flex-col gap-3">
      {ONBOARDING_LEVEL_OPTIONS.map((opt) => (
        <OptionRow
          key={opt.id}
          id={`onboarding-level-${opt.id.toLowerCase()}`}
          selected={value === opt.id}
          label={opt.label}
          description={opt.description}
          icon={iconFor(opt.id)}
          onClick={() => onChange(opt.id)}
          variant="radio"
        />
      ))}
    </div>
  );
}

export function StepInjuries({
  values,
  onChange,
}: {
  values: OnboardingInjuryId[];
  onChange: (next: OnboardingInjuryId[]) => void;
}) {
  const handleToggle = (id: OnboardingInjuryId) => {
    if (id === "none") {
      onChange(values.includes("none") ? [] : ["none"]);
      return;
    }
    const withoutNone = values.filter((item) => item !== "none");
    if (withoutNone.includes(id)) {
      onChange(withoutNone.filter((item) => item !== id));
    } else {
      onChange([...withoutNone, id]);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {ONBOARDING_INJURY_OPTIONS.map((opt) => (
        <OptionRow
          key={opt.id}
          id={`onboarding-injury-${opt.id}`}
          selected={values.includes(opt.id)}
          label={opt.label}
          icon={
            opt.id === "none" ? (
              <CheckCircle2 className="w-5 h-5" />
            ) : (
              <Bandage className="w-5 h-5" />
            )
          }
          onClick={() => handleToggle(opt.id)}
          variant="checkbox"
        />
      ))}

      <div className="mt-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--fg-muted)] leading-relaxed">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--warning)]" />
        <span>This is not medical advice. Stop if something hurts.</span>
      </div>
    </div>
  );
}

export function StepSessionLength({
  value,
  onChange,
}: {
  value?: OnboardingSessionLength;
  onChange: (length: OnboardingSessionLength) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {ONBOARDING_SESSION_LENGTH_OPTIONS.map((opt) => (
        <OptionRow
          key={opt.id}
          id={`onboarding-length-${opt.id}`}
          selected={value === opt.id}
          label={opt.label}
          description={opt.description}
          icon={
            opt.id === "auto" ? (
              <Sparkles className="w-5 h-5" />
            ) : (
              <Clock className="w-5 h-5" />
            )
          }
          onClick={() => onChange(opt.id)}
          variant="radio"
        />
      ))}
    </div>
  );
}
