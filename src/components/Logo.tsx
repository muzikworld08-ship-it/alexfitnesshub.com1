import React from "react";
import { OFFICIAL_LOGO_URL } from "../constants/branding";
import { OptimizedImage } from "./OptimizedImage";

interface LogoProps {
  className?: string;
  showText?: boolean;
  showSubtext?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
  hideTextOnMobile?: boolean;
  variant?: "dark" | "light" | "auto" | "gold";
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
  const [imgError, setImgError] = React.useState(false);
  const [goldImgError, setGoldImgError] = React.useState(false);

  const isGold = variant === "gold";
  const resolvedSrc = isGold ? "/images/logo-gold.png" : OFFICIAL_LOGO_URL;
  const activeError = isGold ? goldImgError : imgError;

  const sizeClasses = {
    sm: {
      badge: isGold ? "w-9 h-9 min-[380px]:w-10 min-[380px]:h-10 p-0.5 rounded-xl" : "w-8 h-8 min-[380px]:w-9 min-[380px]:h-9 sm:w-10 sm:h-10 p-0.5 rounded-xl",
      fullImg: isGold ? "w-10 h-10" : "w-14 h-14",
      text: "text-[13px] min-[380px]:text-base sm:text-lg",
      subtext: "text-[8px]",
      gap: "gap-1.5 min-[380px]:gap-2",
    },
    md: {
      badge: "w-11 h-11 sm:w-12 sm:h-12 p-0.5 rounded-xl",
      fullImg: "w-20 h-20",
      text: "text-lg sm:text-xl md:text-2xl",
      subtext: "text-[9px]",
      gap: "gap-2.5",
    },
    lg: {
      badge: isGold ? "w-[72px] h-[72px] p-1 rounded-2xl" : "w-20 h-20 sm:w-24 sm:h-24 p-1.5 rounded-2xl",
      fullImg: isGold ? "w-[72px] h-[72px]" : "w-[112px] h-[112px]",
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
    variant === "dark" || variant === "gold"
      ? "text-white"
      : variant === "light"
        ? "text-[#171717]"
        : "text-[#171717] dark:text-white";

  const FallbackEmblem = ({ className: iconCls }: { className?: string }) => (
    <svg
      viewBox="0 0 64 64"
      className={iconCls || "w-full h-full"}
      aria-label="ALEXFITNESSHUB Emblem"
    >
      <rect width="64" height="64" rx="14" fill="#050505" />
      <path
        d="M14 48L26 16H33L45 48H38.5L35.8 40.5H23.2L20.5 48H14ZM25.2 35H33.8L29.5 22.8L25.2 35Z"
        fill={isGold ? "#D4AF37" : "#FFFFFF"}
      />
      <path d="M40 16H51V21.5H45.5V29.5H50.5V35H45.5V48H40V16Z" fill="#E53935" />
    </svg>
  );

  const handleError = () => {
    if (isGold) {
      setGoldImgError(true);
    } else {
      setImgError(true);
    }
  };

  if (showFullEmblemOnly) {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-2xl bg-[var(--background)] dark:bg-[#050505] border ${
          isGold ? "border-[#D4AF37]/45" : "border-[#E53935]/35"
        } p-1.5 shadow-sm select-none shrink-0 ${className}`}
      >
        {activeError ? (
          <FallbackEmblem className={`${sizeClasses.fullImg} max-w-[120px] rounded-xl`} />
        ) : (
          <OptimizedImage
            src={resolvedSrc}
            fallbackSrc=""
            alt="ALEXFITNESSHUB Official Logo"
            priority={true}
            loading="eager"
            fetchPriority="high"
            showSkeleton={false}
            onError={handleError}
            className={`${sizeClasses.fullImg} max-w-[120px] object-contain rounded-xl`}
          />
        )}
      </div>
    );
  }

  return (
    <div className={`flex items-center ${sizeClasses.gap} ${className} select-none shrink-0 min-w-0`}>
      <div
        className={`${sizeClasses.badge} bg-[var(--background)] dark:bg-[#050505] border ${
          isGold ? "border-[#D4AF37]/50" : "border-[#E53935]/45"
        } shadow-sm flex items-center justify-center overflow-hidden shrink-0`}
      >
        {activeError ? (
          <FallbackEmblem className="w-full h-full rounded-lg" />
        ) : (
          <OptimizedImage
            src={resolvedSrc}
            fallbackSrc=""
            alt="ALEXFITNESSHUB Logo"
            priority={true}
            loading="eager"
            fetchPriority="high"
            showSkeleton={false}
            onError={handleError}
            className="w-full h-full object-contain"
          />
        )}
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
            <span className="text-[#E53935]">FITNESSHUB</span>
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
