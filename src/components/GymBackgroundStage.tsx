import React from "react";
import {
  OFFICIAL_GYM_BG_URL,
} from "../constants/branding";

export const GYM_BACKGROUND_IMAGE_URL = OFFICIAL_GYM_BG_URL;

interface GymPageBackdropProps {
  scrimClassName?: string;
  imageOpacityClassName?: string;
  tone?: "adaptive" | "obsidian";
}

/**
 * Clean solid dark mobile canvas backdrop (no stock website banner photography).
 */
export const GymPageBackdrop: React.FC<GymPageBackdropProps> = () => {
  return (
    <div
      aria-hidden="true"
      data-testid="gym-page-backdrop"
      className="fixed inset-0 -z-10 pointer-events-none select-none overflow-hidden bg-[var(--background)] dark:bg-[#050505]"
    >
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(229,57,53,0.08),_transparent_55%)]" />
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

export const GymHeroBackdrop: React.FC<GymHeroBackdropProps> = () => {
  return (
    <div
      aria-hidden="true"
      data-testid="gym-hero-backdrop"
      className="absolute inset-0 z-0 pointer-events-none select-none overflow-hidden bg-[var(--background)] dark:bg-[#0E0E13]"
    />
  );
};
