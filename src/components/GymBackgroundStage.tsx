import React from "react";

export const GYM_BACKGROUND_IMAGE_URL = "/assets/aistudio/IMG_20261209_125521_871_f7e3ffd0.jpg";

interface GymPageBackdropProps {
  /** Intensity of the atmospheric dark scrim so cards and typography stay crisp */
  scrimClassName?: string;
  imageOpacityClassName?: string;
}

/**
 * Full-viewport fixed gym photography backdrop.
 * Uses `-z-10` inside the root `relative isolate bg-black` container so it
 * ALWAYS renders above the black canvas and STRICTLY BEHIND every static card,
 * SequentialWorkoutPlayer panel, button, Navbar (z-40), and modal (z-50+).
 */
export const GymPageBackdrop: React.FC<GymPageBackdropProps> = ({
  scrimClassName = "bg-gradient-to-b from-black/82 via-black/74 to-black/88",
  imageOpacityClassName = "opacity-[0.24]"
}) => {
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
        className={`w-full h-full object-cover object-center ${imageOpacityClassName} brightness-90 contrast-110 scale-[1.02]`}
      />
      <div className={`absolute inset-0 ${scrimClassName}`} />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(229,57,53,0.10),_transparent_58%)]" />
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
  opacityClassName = "opacity-45",
  overlayClassName = "bg-gradient-to-br from-black/75 via-black/55 to-[#121216]/85",
  brightnessClassName = "brightness-95 contrast-110"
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
            img.src = GYM_BACKGROUND_IMAGE_URL;
          }
        }}
      />
      <div className={`absolute inset-0 ${overlayClassName}`} />
    </div>
  );
};
