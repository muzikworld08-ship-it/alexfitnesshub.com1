import React from "react";
import {
  OFFICIAL_GYM_BG_URL,
  OFFICIAL_GYM_LANDSCAPE_FALLBACK_URL,
} from "../constants/branding";

export const GYM_BACKGROUND_IMAGE_URL = OFFICIAL_GYM_BG_URL;

interface GymPageBackdropProps {
  /** Intensity of the atmospheric scrim so cards and typography stay crisp in both dark and light modes */
  scrimClassName?: string;
  imageOpacityClassName?: string;
  /** Use "obsidian" on dark-styled views (bg-transparent text-white) so white text never sits on a light scrim */
  tone?: "adaptive" | "obsidian";
}

/**
 * Full-viewport fixed gym photography backdrop.
 * Uses `-z-10` inside the root `relative isolate` container so it
 * ALWAYS renders above the canvas and STRICTLY BEHIND every static card,
 * SequentialWorkoutPlayer panel, button, Navbar (z-40), and modal (z-50+).
 * Adapts automatically between Light Mode (#F7F7F7 frosted scrim) and Dark Mode (#0A0A0A obsidian scrim),
 * or stays dark obsidian when `tone="obsidian"` is passed for dark-styled views.
 */
export const GymPageBackdrop: React.FC<GymPageBackdropProps> = ({
  tone = "adaptive",
  scrimClassName,
  imageOpacityClassName,
}) => {
  const resolvedScrim =
    scrimClassName ??
    (tone === "obsidian"
      ? "bg-gradient-to-b from-[#0A0A0A]/88 via-[#0A0A0A]/78 to-[#0A0A0A]/94"
      : "bg-gradient-to-b from-[#F7F7F7]/94 via-[#F7F7F7]/88 to-[#F7F7F7]/96 dark:from-[#0A0A0A]/86 dark:via-[#0A0A0A]/76 dark:to-[#0A0A0A]/92");

  const resolvedOpacity =
    imageOpacityClassName ??
    (tone === "obsidian" ? "opacity-[0.26]" : "opacity-[0.12] dark:opacity-[0.26]");

  return (
    <div
      aria-hidden="true"
      data-testid="gym-page-backdrop"
      className="fixed inset-0 -z-10 pointer-events-none select-none overflow-hidden"
    >
      <img
        src={GYM_BACKGROUND_IMAGE_URL}
        alt=""
        loading="eager"
        decoding="async"
        className={`w-full h-full object-cover object-center ${resolvedOpacity} brightness-95 dark:brightness-90 contrast-110 scale-[1.02]`}
        onError={(e) => {
          const img = e.currentTarget as HTMLImageElement;
          if (!img.dataset.fallbackApplied) {
            img.dataset.fallbackApplied = "1";
            img.src = OFFICIAL_GYM_LANDSCAPE_FALLBACK_URL;
          }
        }}
      />
      <div className={`absolute inset-0 ${resolvedScrim}`} />
      <div
        className={
          tone === "obsidian"
            ? "absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(225,6,0,0.12),_transparent_58%)]"
            : "absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(225,6,0,0.06),_transparent_58%)] dark:bg-[radial-gradient(ellipse_at_top,_rgba(225,6,0,0.12),_transparent_58%)]"
        }
      />
    </div>
  );
};

interface GymHeroBackdropProps {
  imageUrl?: string;
  alt?: string;
  opacityClassName?: string;
  overlayClassName?: string;
  brightnessClassName?: string;
}

/**
 * Inline hero banner backdrop with seamless fallback to the official AlexFitnessHub gym photo.
 */
export const GymHeroBackdrop: React.FC<GymHeroBackdropProps> = ({
  imageUrl = GYM_BACKGROUND_IMAGE_URL,
  alt = "AlexFitnessHub Elite Training Facility",
  opacityClassName = "opacity-20 dark:opacity-45",
  overlayClassName = "bg-gradient-to-br from-white/92 via-white/85 to-[#F7F7F7]/94 dark:from-[#0A0A0A]/80 dark:via-[#0A0A0A]/60 dark:to-[#141414]/88",
  brightnessClassName = "brightness-95 contrast-110",
}) => {
  return (
    <div
      aria-hidden="true"
      data-testid="gym-hero-backdrop"
      className="absolute inset-0 z-0 pointer-events-none select-none overflow-hidden"
    >
      <img
        src={imageUrl || GYM_BACKGROUND_IMAGE_URL}
        alt={alt}
        loading="eager"
        decoding="async"
        className={`w-full h-full object-cover object-center ${opacityClassName} ${brightnessClassName}`}
        onError={(e) => {
          const img = e.currentTarget as HTMLImageElement;
          if (!img.dataset.fallbackApplied) {
            img.dataset.fallbackApplied = "1";
            img.src = OFFICIAL_GYM_LANDSCAPE_FALLBACK_URL;
          }
        }}
      />
      <div className={`absolute inset-0 ${overlayClassName}`} />
    </div>
  );
};
