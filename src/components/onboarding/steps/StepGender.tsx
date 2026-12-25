import React from "react";
import { Check, UserRound } from "lucide-react";
import {
  ONBOARDING_IMAGES,
  type OnboardingGender,
} from "../onboardingConfig";
import { MannequinFigureImage } from "../OnboardingPrimitives";

interface StepGenderProps {
  gender?: OnboardingGender;
  onSelect: (gender: OnboardingGender) => void;
  onLoginClick: () => void;
}

export default function StepGender({
  gender,
  onSelect,
  onLoginClick,
}: StepGenderProps) {
  const cards: Array<{
    id: "male" | "female";
    label: string;
    src: string;
    stageTone: "navy" | "slate";
  }> = [
    {
      id: "male",
      label: "MALE",
      src: ONBOARDING_IMAGES.male,
      stageTone: "navy",
    },
    {
      id: "female",
      label: "FEMALE",
      src: ONBOARDING_IMAGES.female,
      stageTone: "slate",
    },
  ];

  const preferSelected = gender === "prefer_not_to_say";

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3.5 items-stretch">
        {cards.map((card) => {
          const selected = gender === card.id;
          return (
            <button
              key={card.id}
              id={`onboarding-gender-${card.id}`}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelect(card.id)}
              className={`group relative rounded-3xl overflow-hidden border-2 p-3 sm:p-3.5 flex flex-col items-center gap-3 transition duration-150 cursor-pointer active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] ${
                selected
                  ? "bg-[var(--surface)] border-[var(--primary)] shadow-md"
                  : "bg-[var(--surface)] border-[var(--line)] hover:border-[var(--fg-muted)]"
              }`}
            >
              {/* Top label */}
              <span
                className={`text-sm sm:text-[15px] font-black tracking-[0.14em] uppercase pt-1 transition-colors ${
                  selected ? "text-[var(--primary)]" : "text-[var(--fg)]"
                }`}
              >
                {card.label}
              </span>

              {/* Full-body 3D mannequin stage */}
              <div className="w-full aspect-[2/3] rounded-2xl overflow-hidden border border-[var(--line)]/60">
                <MannequinFigureImage
                  src={card.src}
                  alt={`${card.label.toLowerCase()} athlete figure`}
                  stageTone={card.stageTone}
                  className="w-full h-full"
                />
              </div>

              {/* Bottom centered radio circle */}
              <span
                aria-hidden="true"
                className={`w-7 h-7 rounded-full border-2 flex items-center justify-center transition-colors mb-0.5 ${
                  selected
                    ? "bg-[var(--primary)] border-[var(--primary)] text-white shadow-sm"
                    : "border-[var(--fg-muted)]/60 bg-transparent group-hover:border-[var(--fg)]"
                }`}
              >
                {selected && <Check className="w-4 h-4 stroke-[3]" />}
              </span>
            </button>
          );
        })}
      </div>

      {/* Prefer not to say card */}
      <button
        id="onboarding-gender-prefer-not-to-say"
        type="button"
        aria-pressed={preferSelected}
        onClick={() => onSelect("prefer_not_to_say")}
        className={`w-full min-h-[60px] px-4 py-3.5 rounded-2xl border-2 flex items-center justify-between gap-3 transition duration-150 cursor-pointer active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] ${
          preferSelected
            ? "bg-[var(--surface)] border-[var(--primary)] text-[var(--fg)] shadow-sm"
            : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg)] hover:border-[var(--fg-muted)]"
        }`}
      >
        <span
          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
            preferSelected
              ? "bg-[var(--primary)] text-white"
              : "bg-[var(--surface-2)] text-[var(--fg-muted)]"
          }`}
        >
          <UserRound className="w-5 h-5" />
        </span>

        <span className="flex-1 text-center min-w-0">
          <span className="block text-[15px] font-bold text-[var(--fg)] leading-tight">
            Prefer not to say
          </span>
          <span className="block text-[11px] text-[var(--fg-muted)] mt-0.5 leading-tight">
            Choose a workout preview in the next steps
          </span>
        </span>

        <span
          aria-hidden="true"
          className={`w-6 h-6 rounded-full border-2 shrink-0 flex items-center justify-center transition-colors ${
            preferSelected
              ? "bg-[var(--primary)] border-[var(--primary)] text-white"
              : "border-[var(--fg-muted)]/60 bg-transparent"
          }`}
        >
          {preferSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
        </span>
      </button>

      <div className="pt-1 text-center">
        <p className="text-sm text-[var(--fg-muted)]">
          Already have an account?{" "}
          <button
            id="onboarding-step1-login-link"
            type="button"
            onClick={onLoginClick}
            className="font-bold text-[var(--primary)] underline underline-offset-4 hover:opacity-80 cursor-pointer min-h-[44px] px-1 inline-flex items-center"
          >
            Log in
          </button>
        </p>
      </div>
    </div>
  );
}
