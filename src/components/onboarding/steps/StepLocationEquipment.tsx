import React from "react";
import { Home, Building2, Check, Sparkles } from "lucide-react";
import {
  GYM_EQUIPMENT_LIST,
  HOME_EQUIPMENT_LIST,
  type OnboardingLocation,
} from "../onboardingConfig";

interface StepLocationEquipmentProps {
  location?: OnboardingLocation;
  equipment: string[];
  noEquipment?: boolean;
  onSelectLocation: (loc: OnboardingLocation) => void;
  onToggleEquipment: (item: string) => void;
  onToggleNoEquipment: () => void;
}

/**
 * Clean minimalist vector SVG icons for home and gym equipment tiles.
 * Inherits currentColor so tiles adapt automatically across light/dark themes.
 */
function EquipmentGlyph({ item }: { item: string }) {
  const key = item.toLowerCase();

  if (key.includes("dumbbell")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <line x1="12" y1="20" x2="28" y2="20" />
        <rect x="6" y="13" width="5" height="14" rx="2" fill="currentColor" stroke="none" />
        <rect x="29" y="13" width="5" height="14" rx="2" fill="currentColor" stroke="none" />
        <rect x="11" y="15.5" width="3" height="9" rx="1" fill="currentColor" stroke="none" />
        <rect x="26" y="15.5" width="3" height="9" rx="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (key.includes("band")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 22c0-5 5-9 11-9s11 4 11 9-5 7-11 7S9 27 9 22z" />
        <path d="M13 21c2 2.5 5 4 7 4s5-1.5 7-4" />
      </svg>
    );
  }
  if (key.includes("barbell") || key.includes("plate")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
        <circle cx="20" cy="20" r="11" />
        <circle cx="20" cy="20" r="3.5" fill="currentColor" stroke="none" />
        <line x1="20" y1="12" x2="20" y2="14" />
        <line x1="20" y1="26" x2="20" y2="28" />
        <line x1="12" y1="20" x2="14" y2="20" />
        <line x1="26" y1="20" x2="28" y2="20" />
      </svg>
    );
  }
  if (key.includes("pull-up")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <line x1="5" y1="16" x2="35" y2="16" />
        <path d="M10 16v7M30 16v7M10 19l4-3M30 19l-4-3" />
      </svg>
    );
  }
  if (key.includes("medicine ball") || key.includes("stability ball")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
        <circle cx="20" cy="20" r="11" />
        <path d="M12 13.5c3 2.5 5 6.5 5 11.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (key.includes("box") || key.includes("step")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
        <rect x="9" y="10" width="22" height="20" rx="2.5" />
        <line x1="13" y1="15" x2="27" y2="15" strokeLinecap="round" />
        <line x1="14" y1="15" x2="14" y2="30" strokeLinecap="round" />
      </svg>
    );
  }
  if (key.includes("chair")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 9h12v11H14z" />
        <path d="M12 20h16" />
        <path d="M14 20l-1 11M26 20l1 11M13 26h14" />
      </svg>
    );
  }
  if (key.includes("foam roller")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
        <ellipse cx="12" cy="20" rx="3.5" ry="7" />
        <path d="M12 13h16c2 0 3.5 3.1 3.5 7s-1.5 7-3.5 7H12" />
        <line x1="18" y1="13" x2="18" y2="27" />
        <line x1="23" y1="13" x2="23" y2="27" />
      </svg>
    );
  }
  if (key.includes("push-up")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 25l6-8 6 4-6 6z" />
        <path d="M20 25l6-8 6 4-6 6z" />
      </svg>
    );
  }
  if (key.includes("ab wheel")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" aria-hidden="true">
        <circle cx="20" cy="20" r="8" />
        <line x1="7" y1="20" x2="33" y2="20" />
        <circle cx="20" cy="20" r="2.2" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (key.includes("kettlebell")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M15 15a5 5 0 1110 0" />
        <path d="M12 22a8 8 0 1116 0c0 4.5-3 8-8 8s-8-3.5-8-8z" />
      </svg>
    );
  }
  if (key.includes("jump rope")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
        <rect x="9" y="10" width="3.5" height="9" rx="1.5" fill="currentColor" stroke="none" />
        <rect x="27.5" y="10" width="3.5" height="9" rx="1.5" fill="currentColor" stroke="none" />
        <path d="M11 19c0 9 4 12 9 12s9-3 9-12" />
      </svg>
    );
  }
  if (key.includes("mat")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="8" y="15" width="24" height="10" rx="4" />
        <circle cx="13" cy="20" r="2.5" />
      </svg>
    );
  }
  if (key.includes("bench")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <line x1="7" y1="18" x2="33" y2="18" />
        <line x1="12" y1="18" x2="10" y2="28" />
        <line x1="28" y1="18" x2="30" y2="28" />
      </svg>
    );
  }
  if (key.includes("treadmill")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 28h24l-2-4H10z" />
        <path d="M27 24l4-12h-5" />
      </svg>
    );
  }
  if (key.includes("bike")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="13" cy="25" r="5" />
        <circle cx="27" cy="25" r="5" />
        <path d="M13 25l6-9h6l2 9M19 16l-2-4h-4" />
      </svg>
    );
  }
  if (key.includes("rowing")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="11" cy="21" r="4" />
        <line x1="15" y1="24" x2="32" y2="24" />
        <line x1="28" y1="24" x2="30" y2="29" />
      </svg>
    );
  }
  if (key.includes("machine") || key.includes("cable") || key.includes("pulldown") || key.includes("press") || key.includes("curl") || key.includes("extension") || key.includes("thrust") || key.includes("calf")) {
    return (
      <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="10" y="9" width="7" height="22" rx="1.5" />
        <line x1="10" y1="15" x2="17" y2="15" />
        <line x1="10" y1="20" x2="17" y2="20" />
        <line x1="10" y1="25" x2="17" y2="25" />
        <path d="M17 12h12v10M24 22h8" />
        <line x1="26" y1="22" x2="26" y2="31" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 40 40" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" aria-hidden="true">
      <line x1="12" y1="20" x2="28" y2="20" />
      <circle cx="10" cy="20" r="4" fill="currentColor" stroke="none" />
      <circle cx="30" cy="20" r="4" fill="currentColor" stroke="none" />
    </svg>
  );
}

function shortTileLabel(item: string): string {
  const map: Record<string, string> = {
    "Resistance bands": "Bands",
    "Barbell and plates": "Plate",
    "Box or step": "Box",
    "Stability ball": "Ball",
    "Medicine ball": "Med Ball",
    "Push-up stands": "Push Up Stands",
    "Stationary bike": "Bike",
    "Rowing machine": "Rower",
    "Seated cable row": "Cable Row",
    "Shoulder press machine": "Shoulder Press",
    "Chest press machine": "Chest Press",
    "Hip thrust machine": "Hip Thrust",
    "Calf raise machine": "Calf Raise",
  };
  return map[item] || item;
}

export default function StepLocationEquipment({
  location,
  equipment,
  noEquipment = false,
  onSelectLocation,
  onToggleEquipment,
  onToggleNoEquipment,
}: StepLocationEquipmentProps) {
  const equipmentItems =
    location === "Gym"
      ? GYM_EQUIPMENT_LIST
      : location === "Home"
        ? HOME_EQUIPMENT_LIST
        : [];

  return (
    <div className="flex flex-col gap-4">
      {/* Location Choice Cards */}
      <div className="grid grid-cols-2 gap-3">
        {(
          [
            {
              id: "Home" as OnboardingLocation,
              label: "Home",
              desc: "Bodyweight or home gear",
              icon: <Home className="w-5 h-5" />,
            },
            {
              id: "Gym" as OnboardingLocation,
              label: "Gym",
              desc: "Free weights & machines",
              icon: <Building2 className="w-5 h-5" />,
            },
          ] as const
        ).map((opt) => {
          const active = location === opt.id;
          return (
            <button
              key={opt.id}
              id={`onboarding-location-${opt.id.toLowerCase()}`}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectLocation(opt.id)}
              className={`min-h-[96px] p-3.5 rounded-2xl border-2 flex flex-col items-center justify-center gap-1.5 text-center transition duration-150 cursor-pointer active:scale-[0.98] ${
                active
                  ? "bg-[var(--primary)]/10 border-[var(--primary)] text-[var(--fg)] shadow-sm"
                  : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg)] hover:border-[var(--fg-muted)]"
              }`}
            >
              <span
                className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                  active
                    ? "bg-[var(--primary)] text-white"
                    : "bg-[var(--surface-2)] text-[var(--fg-muted)]"
                }`}
              >
                {opt.icon}
              </span>
              <span className="text-[15px] font-black leading-tight">{opt.label}</span>
              <span className="text-[11px] text-[var(--fg-muted)] leading-tight">
                {opt.desc}
              </span>
            </button>
          );
        })}
      </div>

      {/* Equipment section matching the uploaded reference screenshots */}
      {location && (
        <div className="flex flex-col gap-3 pt-1">
          {/* Recommended helper callout */}
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 flex items-center gap-3">
            <Sparkles className="w-5 h-5 text-[var(--primary)] shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--fg)] leading-snug">
                Recommended · Tap to select or deselect equipment.
              </p>
              <p className="text-[11px] text-[var(--fg-muted)] tabular-nums mt-0.5">
                {noEquipment ? "Bodyweight only selected" : `${equipment.length} selected`}
              </p>
            </div>
          </div>

          {/* Full-width No Equipment button */}
          {location === "Home" && (
            <button
              id="onboarding-equipment-none"
              type="button"
              aria-pressed={noEquipment}
              onClick={onToggleNoEquipment}
              className={`w-full min-h-[52px] px-4 rounded-2xl border-2 text-sm font-extrabold flex items-center justify-center gap-2 transition duration-150 cursor-pointer active:scale-[0.99] ${
                noEquipment
                  ? "bg-[var(--primary)]/12 border-[var(--primary)] text-[var(--primary)]"
                  : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg)] hover:border-[var(--fg-muted)]"
              }`}
            >
              {noEquipment && <Check className="w-4 h-4 stroke-[3]" />}
              <span>No Equipment</span>
            </button>
          )}

          {/* 3-col mobile / 4-col wider icon tile grid */}
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
            {equipmentItems.map((item) => {
              const selected = !noEquipment && equipment.includes(item);
              return (
                <button
                  key={item}
                  type="button"
                  aria-pressed={selected}
                  aria-label={item}
                  onClick={() => onToggleEquipment(item)}
                  className={`relative min-h-[92px] px-2 pt-4 pb-2.5 rounded-2xl border-2 flex flex-col items-center justify-between gap-1.5 text-center transition duration-150 cursor-pointer active:scale-[0.97] ${
                    selected
                      ? "bg-[var(--primary)]/12 border-[var(--primary)] text-[var(--fg)] shadow-xs"
                      : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg)] hover:border-[var(--fg-muted)]"
                  }`}
                >
                  {/* Top-right circular check badge */}
                  <span
                    aria-hidden="true"
                    className={`absolute top-1.5 right-1.5 w-5 h-5 rounded-full flex items-center justify-center transition ${
                      selected
                        ? "bg-[var(--primary)] text-white shadow-xs"
                        : "opacity-0"
                    }`}
                  >
                    <Check className="w-3 h-3 stroke-[3.2]" />
                  </span>

                  <span
                    className={`flex items-center justify-center transition-colors ${
                      selected ? "text-[var(--fg)]" : "text-[var(--fg)]/80"
                    }`}
                  >
                    <EquipmentGlyph item={item} />
                  </span>

                  <span className="text-[11px] font-bold leading-tight text-[var(--fg)] line-clamp-2">
                    {shortTileLabel(item)}
                  </span>
                </button>
              );
            })}
          </div>

          <p className="text-[11px] text-[var(--fg-muted)] text-center px-2 pt-0.5">
            Optional — leave items unchecked if you are unsure.
          </p>
        </div>
      )}
    </div>
  );
}
