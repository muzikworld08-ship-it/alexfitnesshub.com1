import React, { useEffect, useRef, useState } from "react";
import { OFFICIAL_LOGO_URL } from "../constants/branding";

export interface ProgramThumbnailImageProps {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  sizeClassName?: string;
}

/**
 * 1:1 rounded square program thumbnail with eager loading, instant cached-image
 * reveal, and automatic branded fallback if an image URL is empty or fails.
 */
export const ProgramThumbnailImage: React.FC<ProgramThumbnailImageProps> = ({
  src,
  fallbackSrc = OFFICIAL_LOGO_URL,
  alt,
  className = "",
  sizeClassName = "w-[76px] h-[76px] sm:w-[88px] sm:h-[88px]",
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const resolvedInitial = src?.trim() || fallbackSrc;
  const [currentSrc, setCurrentSrc] = useState<string>(resolvedInitial);
  const [loaded, setLoaded] = useState<boolean>(false);
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    const next = src?.trim() || fallbackSrc;
    setCurrentSrc(next);
    setFailed(false);
    // Immediately reveal already-cached images so they never get stuck as grey boxes
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0 && el.getAttribute("src") === next) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src, fallbackSrc]);

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [currentSrc]);

  const handleError = () => {
    if (fallbackSrc && currentSrc !== fallbackSrc) {
      setCurrentSrc(fallbackSrc);
      setLoaded(false);
    } else {
      setFailed(true);
      setLoaded(true);
    }
  };

  return (
    <div
      className={`relative aspect-square ${sizeClassName} rounded-xl overflow-hidden shrink-0 bg-[var(--surface-2)] border border-[var(--line)] ${className}`}
    >
      {!loaded && !failed && (
        <div
          aria-hidden="true"
          className="absolute inset-0 animate-pulse bg-[var(--surface-2)]"
        />
      )}
      {failed ? (
        <div className="w-full h-full flex items-center justify-center bg-[var(--surface)] text-[var(--primary)] font-black text-xs tracking-wider">
          AFH
        </div>
      ) : (
        <img
          ref={imgRef}
          src={currentSrc}
          alt={alt}
          loading="eager"
          decoding="async"
          referrerPolicy="no-referrer"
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
