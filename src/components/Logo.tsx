import React from "react";
import { OFFICIAL_LOGO_URL } from "../constants/branding";

interface LogoProps {
  className?: string;
  showText?: boolean;
  showSubtext?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
  hideTextOnMobile?: boolean;
  variant?: "dark" | "light" | "auto";
  showFullEmblemOnly?: boolean;
}

export default function Logo({
  className = "",
  showText = true,
  showSubtext = false,
  size = "md",
  hideTextOnMobile = false,
  variant = "auto",
  showFullEmblemOnly = false,
}: LogoProps) {
  const sizeClasses = {
    sm: {
      badge: "w-9 h-9 sm:w-10 sm:h-10 p-0.5 rounded-xl",
      fullImg: "w-14 h-14",
      text: "text-base sm:text-lg",
      subtext: "text-[8px]",
      gap: "gap-2",
    },
    md: {
      badge: "w-11 h-11 sm:w-12 sm:h-12 p-0.5 rounded-xl",
      fullImg: "w-20 h-20",
      text: "text-lg sm:text-xl md:text-2xl",
      subtext: "text-[9px]",
      gap: "gap-2.5",
    },
    lg: {
      badge: "w-20 h-20 sm:w-24 sm:h-24 p-1.5 rounded-2xl",
      fullImg: "w-[112px] h-[112px]",
      text: "text-2xl sm:text-3xl",
      subtext: "text-xs",
      gap: "gap-3",
    },
    xl: {
      badge: "w-28 h-28 sm:w-32 sm:h-32 p-2 rounded-3xl",
      fullImg: "w-[120px] h-[120px]",
      text: "text-3xl sm:text-4xl",
      subtext: "text-xs sm:text-sm",
      gap: "gap-3.5",
    },
  }[size];

  const primaryWordClass =
    variant === "dark"
      ? "text-white"
      : variant === "light"
        ? "text-[#171717]"
        : "text-[#171717] dark:text-white";

  if (showFullEmblemOnly) {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-2xl bg-[#0A0A0A] border border-[#E10600]/35 p-1.5 shadow-sm select-none shrink-0 ${className}`}
      >
        <img
          src={OFFICIAL_LOGO_URL}
          alt="ALEXFITNESSHUB Official Logo"
          loading="eager"
          decoding="async"
          className={`${sizeClasses.fullImg} max-w-[120px] object-contain block rounded-xl`}
        />
      </div>
    );
  }

  return (
    <div className={`flex items-center ${sizeClasses.gap} ${className} select-none shrink-0`}>
      <div
        className={`${sizeClasses.badge} bg-[#0A0A0A] border border-[#E10600]/45 shadow-sm flex items-center justify-center overflow-hidden shrink-0`}
      >
        <img
          src={OFFICIAL_LOGO_URL}
          alt="ALEXFITNESSHUB Logo"
          loading="eager"
          decoding="async"
          className="w-full h-full object-contain block"
        />
      </div>

      {showText && (
        <div
          className={`${
            hideTextOnMobile ? "hidden min-[420px]:flex" : "flex"
          } flex-col items-start leading-none shrink-0 overflow-hidden whitespace-nowrap`}
        >
          <div
            className={`font-sans font-black uppercase tracking-tighter ${sizeClasses.text} flex flex-row items-center flex-nowrap whitespace-nowrap`}
          >
            <span className={primaryWordClass}>ALEX</span>
            <span className="text-[#E10600]">FITNESSHUB</span>
          </div>
          {showSubtext && (
            <span
              className={`font-mono font-bold tracking-widest text-[#D4AF37] uppercase mt-0.5 ${sizeClasses.subtext} whitespace-nowrap`}
            >
              TRAIN • LEARN • TRANSFORM
            </span>
          )}
        </div>
      )}
    </div>
  );
}
