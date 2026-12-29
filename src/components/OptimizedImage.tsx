import React, { useState, useEffect, useRef } from "react";
import { getMediaCdnUrl, getMediaSrcSet, MediaImageOptions } from "../utils/mediaCdn";
import { isImageCached, markImageCached } from "../utils/imageCache";

export interface OptimizedImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  quality?: number;
  format?: "origin" | "webp" | "avif" | "jpeg" | "png";
  resize?: "cover" | "contain" | "fill";
  srcSetWidths?: number[];
  fallbackSrc?: string;
  fallbackType?: "none" | "dumbbell" | "pulsing";
  showSkeleton?: boolean;
  aspectRatio?: string; // e.g. "16/9", "4/3", "1/1"
  priority?: boolean;
  fetchPriority?: "high" | "low" | "auto";
  imgClassName?: string;
  imgStyle?: React.CSSProperties;
}

export const OptimizedImage: React.FC<OptimizedImageProps> = React.memo(({
  src,
  alt,
  width,
  height,
  quality = 80,
  format = "webp",
  resize = "cover",
  srcSetWidths,
  fallbackSrc = "/images/hero-gym-facility.webp",
  fallbackType,
  showSkeleton = true,
  aspectRatio,
  priority = false,
  fetchPriority,
  className = "",
  style,
  imgClassName = "",
  imgStyle,
  loading,
  referrerPolicy = "no-referrer",
  onError,
  onLoad,
  ...restProps
}) => {
  // If priority is true or loading is explicitly provided, use it. Default to "eager" when priority is true.
  const effectiveLoading = loading || (priority ? "eager" : "lazy");
  const effectiveFetchPriority = fetchPriority || (priority ? "high" : "auto");

  const computeInitialSrc = () => {
    if (src && src.trim() !== "") {
      return getMediaCdnUrl(src, { width, height, quality, format, resize });
    }
    if (fallbackSrc && fallbackSrc.trim() !== "") {
      return getMediaCdnUrl(fallbackSrc, { width, height, quality, format });
    }
    return undefined;
  };

  const initialComputedSrc = computeInitialSrc();
  const initiallyCached = isImageCached(src) || isImageCached(initialComputedSrc);

  const [isLoaded, setIsLoaded] = useState<boolean>(initiallyCached);
  const [hasError, setHasError] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState<boolean>(!initialComputedSrc);
  const [currentSrc, setCurrentSrc] = useState<string | undefined>(initialComputedSrc);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // Sync source updates cleanly whenever src or CDN params change
  useEffect(() => {
    if (!src || src.trim() === "") {
      setHasError(true);
      const fb = fallbackSrc && fallbackSrc.trim() !== "" ? getMediaCdnUrl(fallbackSrc, { width, height, quality, format }) : undefined;
      setCurrentSrc(fb);
      setFallbackFailed(!fb);
      return;
    }

    const options: MediaImageOptions = {
      width,
      height,
      quality,
      format,
      resize,
    };

    const cdnUrl = getMediaCdnUrl(src, options);
    const resolvedUrl = cdnUrl || (fallbackSrc && fallbackSrc.trim() !== "" ? getMediaCdnUrl(fallbackSrc, { width, height, quality, format }) : undefined);

    setCurrentSrc(resolvedUrl);
    setHasError(false);
    setFallbackFailed(!resolvedUrl);

    const isCached = isImageCached(src) || isImageCached(resolvedUrl);
    setIsLoaded(isCached);
  }, [src, width, height, quality, format, resize, fallbackSrc]);

  useEffect(() => {
    const node = imgRef.current;
    if (node && node.complete && node.naturalWidth > 0 && !isLoaded) {
      setIsLoaded(true);
      markImageCached(currentSrc);
      markImageCached(src);
    }
  }, [currentSrc, src, isLoaded]);

  // Check if image is already complete in DOM cache immediately
  const handleRef = (node: HTMLImageElement | null) => {
    imgRef.current = node;
    if (node && node.complete && node.naturalWidth > 0 && !isLoaded) {
      setIsLoaded(true);
      markImageCached(currentSrc);
      markImageCached(src);
    }
  };

  const handleImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    const normalizedFallback = fallbackSrc && fallbackSrc.trim() !== ""
      ? getMediaCdnUrl(fallbackSrc, { width, height, quality, format: "webp" })
      : undefined;

    if (!hasError && normalizedFallback && currentSrc !== normalizedFallback) {
      setHasError(true);
      setCurrentSrc(normalizedFallback);
    } else {
      setHasError(true);
      setFallbackFailed(true);
    }
    if (onError) {
      onError(e);
    }
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    if (e.currentTarget && e.currentTarget.naturalWidth === 0) {
      handleImageError(e);
      return;
    }
    setIsLoaded(true);
    setFallbackFailed(false);
    markImageCached(currentSrc);
    markImageCached(src);
    if (onLoad) {
      onLoad(e);
    }
  };

  const options: MediaImageOptions = { quality, format, resize };
  const targetWidths = srcSetWidths || (width ? [Math.round(width * 0.5), width, Math.round(width * 1.5), Math.round(width * 2)] : [380, 640, 960, 1280]);
  const computedSrcSet = !hasError && src && !src.startsWith("data:") && !src.startsWith("blob:") && !src.toLowerCase().includes(".gif")
    ? getMediaSrcSet(src, targetWidths, options)
    : undefined;

  const isGifMedia = Boolean(
    (src && (src.toLowerCase().includes(".gif") || src.includes("giphy.com") || src.includes("giphy.net"))) ||
    className?.includes("workout-gif")
  );

  const containerStyle: React.CSSProperties = {
    position: "relative",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    width: "100%",
    height: "100%",
    ...(aspectRatio && aspectRatio !== "auto" ? { aspectRatio } : {}),
    ...style,
  };

  const showFallbackTile = fallbackFailed || !currentSrc || currentSrc.trim() === "";

  return (
    <div className={`optimized-image-container ${className}`} style={containerStyle}>
      {/* Non-shifting skeleton placeholder while image or GIF is still loading */}
      {showSkeleton && !isLoaded && !hasError && !showFallbackTile && (
        <div
          className="absolute inset-0 bg-[var(--surface)] dark:bg-[#141419] rounded-[inherit] z-10 flex items-center justify-center transition-opacity duration-200 pointer-events-none"
          aria-hidden="true"
        >
          <div className="w-4 h-4 border-2 border-[#D4AF37]/60 border-t-transparent rounded-full animate-spin" />
        </div>
      )}

      {/* Clean dark gradient fallback tile (Section 5.4) — never shows broken-image icon */}
      {showFallbackTile ? (
        <div
          role={alt ? "img" : undefined}
          aria-label={alt || undefined}
          aria-hidden={alt ? undefined : true}
          className="w-full h-full bg-gradient-to-br from-neutral-900 to-black border border-[#E53935]/25 rounded-[inherit]"
        />
      ) : (
        <img
          ref={handleRef}
          src={currentSrc}
          srcSet={computedSrcSet}
          alt={alt}
          width={width}
          height={height}
          loading={effectiveLoading}
          decoding="async"
          {...({ fetchPriority: effectiveFetchPriority } as any)}
          referrerPolicy={referrerPolicy}
          onError={handleImageError}
          onLoad={handleImageLoad}
          style={imgStyle}
          className={`w-full h-full ${isGifMedia || className?.includes('object-contain') ? 'object-contain' : 'object-cover'} transition-opacity duration-150 ${
            isLoaded || hasError ? "opacity-100" : "opacity-0"
          } ${imgClassName}`}
          {...restProps}
        />
      )}
    </div>
  );
});

// Aliases for developer convenience
export const CdnImage = OptimizedImage;

export default OptimizedImage;
