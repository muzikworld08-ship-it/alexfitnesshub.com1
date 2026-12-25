import React from "react";
import {
  Droplets,
  BellRing,
  BellOff,
  Utensils,
  Leaf,
  Sprout,
  Calendar,
  Sun,
  Sunset,
  Moon,
  Clock,
} from "lucide-react";
import type {
  OnboardingDiet,
  OnboardingPreferredTime,
  OnboardingWaterIntake,
  OnboardingWaterReminders,
} from "../onboardingConfig";
import { OptionRow } from "../OnboardingPrimitives";

const WATER_INTAKE_OPTIONS: Array<{
  id: OnboardingWaterIntake;
  label: string;
  description: string;
}> = [
  { id: "lt_1", label: "Under 1 L", description: "Less than 4 glasses a day" },
  { id: "1_to_2", label: "1–2 L", description: "About 4 to 8 glasses a day" },
  { id: "2_to_3", label: "2–3 L", description: "About 8 to 12 glasses a day" },
  { id: "gt_3", label: "Over 3 L", description: "More than 12 glasses a day" },
];

const WATER_REMINDER_OPTIONS: Array<{
  id: OnboardingWaterReminders;
  label: string;
}> = [
  { id: "1h", label: "Every 1 hour" },
  { id: "2h", label: "Every 2 hours" },
  { id: "3h", label: "Every 3 hours" },
  { id: "morning_evening", label: "Morning & evening" },
  { id: "none", label: "No reminders" },
];

export function StepWater({
  waterIntake,
  waterReminders,
  onChangeIntake,
  onChangeReminders,
}: {
  waterIntake?: OnboardingWaterIntake;
  waterReminders?: OnboardingWaterReminders;
  onChangeIntake: (val: OnboardingWaterIntake) => void;
  onChangeReminders: (val: OnboardingWaterReminders) => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2.5">
        <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--fg-muted)] px-1">
          How much water do you usually drink?
        </p>
        {WATER_INTAKE_OPTIONS.map((opt) => (
          <OptionRow
            key={opt.id}
            id={`onboarding-water-${opt.id}`}
            selected={waterIntake === opt.id}
            label={opt.label}
            description={opt.description}
            icon={<Droplets className="w-5 h-5" />}
            onClick={() => onChangeIntake(opt.id)}
            variant="radio"
          />
        ))}
      </div>

      <div className="flex flex-col gap-2.5">
        <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--fg-muted)] px-1">
          Water reminders
        </p>
        <div className="grid grid-cols-1 gap-2.5">
          {WATER_REMINDER_OPTIONS.map((opt) => (
            <OptionRow
              key={opt.id}
              id={`onboarding-water-reminder-${opt.id}`}
              selected={waterReminders === opt.id}
              label={opt.label}
              icon={
                opt.id === "none" ? (
                  <BellOff className="w-5 h-5" />
                ) : (
                  <BellRing className="w-5 h-5" />
                )
              }
              onClick={() => onChangeReminders(opt.id)}
              variant="radio"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

const DIET_OPTIONS: Array<{
  id: OnboardingDiet;
  label: string;
  description: string;
}> = [
  {
    id: "General",
    label: "General",
    description: "Balanced meals with all everyday food groups",
  },
  {
    id: "Mediterranean",
    label: "Mediterranean",
    description: "Vegetables, fish, olive oil, beans, and whole grains",
  },
  {
    id: "Flexitarian",
    label: "Flexitarian",
    description: "Mostly plant-based meals with occasional meat or fish",
  },
  {
    id: "Vegetarian",
    label: "Vegetarian",
    description: "No meat or fish; includes eggs, dairy, and plant protein",
  },
];

export function StepDiet({
  value,
  onChange,
}: {
  value?: OnboardingDiet;
  onChange: (diet: OnboardingDiet) => void;
}) {
  const iconFor = (id: OnboardingDiet) => {
    if (id === "Vegetarian") return <Sprout className="w-5 h-5" />;
    if (id === "Flexitarian" || id === "Mediterranean") return <Leaf className="w-5 h-5" />;
    return <Utensils className="w-5 h-5" />;
  };

  return (
    <div className="flex flex-col gap-3">
      {DIET_OPTIONS.map((opt) => (
        <OptionRow
          key={opt.id}
          id={`onboarding-diet-${opt.id.toLowerCase()}`}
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

const DAYS_OPTIONS: Array<{ value: 3 | 4 | 5; label: string; description: string }> = [
  { value: 3, label: "3 days a week", description: "Steady full-body pace with extra recovery" },
  { value: 4, label: "4 days a week", description: "Balanced split for strength and progress" },
  { value: 5, label: "5 days a week", description: "Higher training volume for committed weeks" },
];

const TIME_OPTIONS: Array<{
  id: OnboardingPreferredTime;
  label: string;
}> = [
  { id: "Morning", label: "Morning" },
  { id: "Midday", label: "Midday" },
  { id: "Evening", label: "Evening" },
  { id: "No preference", label: "No preference" },
];

export function StepSchedule({
  daysPerWeek,
  preferredTime,
  onChangeDays,
  onChangeTime,
}: {
  daysPerWeek?: 3 | 4 | 5;
  preferredTime?: OnboardingPreferredTime;
  onChangeDays: (days: 3 | 4 | 5) => void;
  onChangeTime: (time: OnboardingPreferredTime) => void;
}) {
  const timeIcon = (id: OnboardingPreferredTime) => {
    if (id === "Morning") return <Sun className="w-5 h-5" />;
    if (id === "Midday") return <Sunset className="w-5 h-5" />;
    if (id === "Evening") return <Moon className="w-5 h-5" />;
    return <Clock className="w-5 h-5" />;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2.5">
        <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--fg-muted)] px-1">
          Days per week
        </p>
        {DAYS_OPTIONS.map((opt) => (
          <OptionRow
            key={opt.value}
            id={`onboarding-days-${opt.value}`}
            selected={daysPerWeek === opt.value}
            label={opt.label}
            description={opt.description}
            icon={<Calendar className="w-5 h-5" />}
            onClick={() => onChangeDays(opt.value)}
            variant="radio"
          />
        ))}
      </div>

      <div className="flex flex-col gap-2.5">
        <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--fg-muted)] px-1">
          Preferred time of day
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          {TIME_OPTIONS.map((opt) => {
            const active = preferredTime === opt.id;
            return (
              <button
                key={opt.id}
                id={`onboarding-time-${opt.id.toLowerCase().replace(/\s+/g, "-")}`}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeTime(opt.id)}
                className={`min-h-[60px] px-3 py-3 rounded-2xl border flex flex-col items-center justify-center gap-1.5 text-center transition cursor-pointer active:scale-[0.98] ${
                  active
                    ? "bg-[var(--primary)]/10 border-[var(--primary)] text-[var(--primary)]"
                    : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg)] hover:bg-[var(--surface-2)]"
                }`}
              >
                <span className={active ? "text-[var(--primary)]" : "text-[var(--fg-muted)]"}>
                  {timeIcon(opt.id)}
                </span>
                <span className="text-xs font-bold leading-tight">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
