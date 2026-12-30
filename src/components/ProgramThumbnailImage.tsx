import React, { useEffect, useRef, useState } from "react";
import { isImageCached, markImageCached } from "../utils/imageCache";

export interface ProgramThumbnailImageProps {
  src?: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  sizeClassName?: string;
}

/**
 * 1:1 rounded square program thumbnail with eager loading and instant cached-image
 * reveal. Renders a blank placeholder (no stock or hardcoded photo) when empty or failed.
 */
export const ProgramThumbnailImage: React.FC<ProgramThumbnailImageProps> = ({
  src,
  fallbackSrc = "",
  alt,
  className = "",
  sizeClassName = "w-[76px] h-[76px] sm:w-[88px] sm:h-[88px]",
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const cleanSrc = src?.trim() || "";
  const cleanFallback = fallbackSrc?.trim() || "";
  const resolvedInitial = cleanSrc || cleanFallback;
  const [currentSrc, setCurrentSrc] = useState<string>(resolvedInitial);
  const [loaded, setLoaded] = useState<boolean>(() =>
    resolvedInitial ? isImageCached(resolvedInitial) : false
  );
  const [failed, setFailed] = useState<boolean>(!resolvedInitial);

  useEffect(() => {
    const next = src?.trim() || fallbackSrc?.trim() || "";
    setCurrentSrc(next);
    setFailed(!next);
    const el = imgRef.current;
    if (
      next &&
      (isImageCached(next) ||
        (el && el.complete && el.naturalWidth > 0 && el.getAttribute("src") === next))
    ) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src, fallbackSrc]);

  useEffect(() => {
    if (!currentSrc) return;
    if (isImageCached(currentSrc)) {
      setLoaded(true);
      return;
    }
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      markImageCached(currentSrc);
      setLoaded(true);
    }
  }, [currentSrc]);

  const handleLoad = () => {
    if (currentSrc) markImageCached(currentSrc);
    setLoaded(true);
  };

  const handleError = () => {
    if (cleanFallback && currentSrc !== cleanFallback) {
      setCurrentSrc(cleanFallback);
      setLoaded(isImageCached(cleanFallback));
    } else {
      setFailed(true);
      setLoaded(true);
    }
  };

  return (
    <div
      className={`relative aspect-square ${sizeClassName} rounded-xl overflow-hidden shrink-0 bg-[var(--surface-2)] border border-[var(--line)] ${className}`}
    >
      {!loaded && !failed && currentSrc && (
        <div
          aria-hidden="true"
          className="absolute inset-0 animate-pulse bg-[var(--surface-2)]"
        />
      )}
      {failed || !currentSrc ? (
        <div
          aria-label={`${alt} placeholder`}
          className="w-full h-full bg-[var(--surface-2)]"
        />
      ) : (
        <img
          ref={imgRef}
          src={currentSrc}
          alt={alt}
          loading="eager"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={handleLoad}
          onError={handleError}
          className={`w-full h-full object-cover object-center transition-opacity duration-150 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
};

export default ProgramThumbnailImage;
