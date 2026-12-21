import React, { useEffect, useState } from "react";
import { OFFICIAL_LOGO_URL } from "../constants/branding";

export interface ProgramThumbnailImageProps {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  sizeClassName?: string;
}

/**
 * 1:1 rounded square program thumbnail with lazy loading, shimmer placeholder,
 * and automatic branded fallback if an image URL fails to resolve.
 */
export const ProgramThumbnailImage: React.FC<ProgramThumbnailImageProps> = ({
  src,
  fallbackSrc = OFFICIAL_LOGO_URL,
  alt,
  className = "",
  sizeClassName = "w-[76px] h-[76px] sm:w-[88px] sm:h-[88px]",
}) => {
  const resolvedInitial = src?.trim() || fallbackSrc;
  const [currentSrc, setCurrentSrc] = useState<string>(resolvedInitial);
  const [loaded, setLoaded] = useState<boolean>(false);
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    const next = src?.trim() || fallbackSrc;
    setCurrentSrc(next);
    setLoaded(false);
    setFailed(false);
  }, [src, fallbackSrc]);

  const handleError = () => {
    if (fallbackSrc && currentSrc !== fallbackSrc) {
      setCurrentSrc(fallbackSrc);
    } else {
      setFailed(true);
      setLoaded(true);
    }
  };

  return (
    <div
      className={`relative aspect-square ${sizeClassName} rounded-xl overflow-hidden shrink-0 bg-[var(--surface)] dark:bg-[#181818] border border-black/10 dark:border-[#2C2C2C] ${className}`}
    >
      {!loaded && !failed && (
        <div
          aria-hidden="true"
          className="absolute inset-0 animate-pulse bg-gradient-to-br from-[#232323] via-[#2C2C2C] to-[#1A1A1A]"
        />
      )}
      {failed ? (
        <div className="w-full h-full flex items-center justify-center bg-[var(--surface)] dark:bg-[#141414] text-[#E10600] font-black text-xs tracking-wider">
          AFH
        </div>
      ) : (
        <img
          src={currentSrc}
          alt={alt}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={handleError}
          className={`w-full h-full object-cover object-center transition-opacity duration-200 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
};

export default ProgramThumbnailImage;
