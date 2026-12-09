import React from "react";

export const GYM_BACKGROUND_IMAGE_URL =
  "/assets/aistudio/IMG_20261209_125521_871_f7e3ffd0.jpg";

interface GymHeroBackdropProps {
  intensity?: "soft" | "medium" | "deep";
  className?: string;
  alt?: string;
}

/**
 * Hero-card / showcase backdrop featuring the official ALEXFITNESSHUB gym image
 * with dark obsidian contrast scrims so white, gold (#D4AF37), and crimson (#E53935)
 * typography remains legible on mobile, tablet, and desktop viewports.
 */
export function GymHeroBackdrop({
  intensity = "medium",
  className = "",
  alt = "ALEXFITNESSHUB Official Training Facility",
}: GymHeroBackdropProps) {
  const imageOpacity =
    intensity === "soft"
      ? "opacity-55"
      : intensity === "deep"
      ? "opacity-30"
      : "opacity-40";

  const scrimOverlay =
    intensity === "soft"
      ? "bg-gradient-to-b from-black/60 via-black/55 to-[#0B0B0F]/85"
      : intensity === "deep"
      ? "bg-gradient-to-b from-black/85 via-black/78 to-[#0B0B0F]/95"
      : "bg-gradient-to-b from-black/75 via-black/68 to-[#0B0B0F]/92";

  return (
    <div
      aria-hidden="true"
      className={`absolute inset-0 z-0 pointer-events-none select-none overflow-hidden ${className}`}
    >
      <img
        src={GYM_BACKGROUND_IMAGE_URL}
        alt={alt}
        loading="eager"
        decoding="async"
        className={`w-full h-full object-cover object-center ${imageOpacity}`}
      />
      <div className={`absolute inset-0 ${scrimOverlay}`} />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(229,57,53,0.16),transparent_55%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_left,rgba(212,175,55,0.12),transparent_55%)]" />
    </div>
  );
}

/**
 * Full-viewport atmospheric backdrop for challenge, program, and training pages.
 * Keeps dark obsidian legibility and prevents horizontal overflow across all devices.
 */
export function GymPageBackdrop({
  alt = "ALEXFITNESSHUB Gym Atmosphere",
}: {
  alt?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden bg-black"
    >
      <img
        src={GYM_BACKGROUND_IMAGE_URL}
        alt={alt}
        loading="eager"
        decoding="async"
        className="w-full h-full object-cover object-center opacity-25 sm:opacity-30"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/82 via-black/72 to-[#0B0B0F]/96" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_center,rgba(229,57,53,0.12),transparent_50%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_bottom_right,rgba(212,175,55,0.08),transparent_48%)]" />
    </div>
  );
}
