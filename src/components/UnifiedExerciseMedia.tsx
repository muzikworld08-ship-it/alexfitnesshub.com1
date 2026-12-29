import React, { useState, useEffect, useMemo, useRef } from "react";
import { Dumbbell, Maximize2, Pause, Play, RefreshCw, Volume2, VolumeX, X } from "lucide-react";
import { useCentralizedExercises } from "../hooks/useCentralizedExercises";
import { OptimizedImage } from "./OptimizedImage";
import { findMatchingExercise } from "../utils/exerciseMatching";
import { resolveAdminMediaUrl } from "../lib/mediaStorage";
import { getExerciseGifUrl } from "../data/exercises";
import { resolveAuthenticExercise } from "../data/authoritativeExerciseMap";
import { isImageCached } from "../utils/imageCache";
import {
  getCachedOfflineMediaSrcSync,
  OFFLINE_MEDIA_UPDATED_EVENT,
  resolveOfflineMediaUri
} from "../services/offlineMediaCache";
import { registerOverlayBackHandler } from "../utils/backNavigation";

const isValidMediaUrl = (u?: string | null): u is string => {
  if (!u || typeof u !== "string") return false;
  const trimmed = u.trim().toLowerCase();
  return Boolean(trimmed && trimmed !== "none" && trimmed !== "deleted" && trimmed !== "null");
};

const checkImageExt = (u?: string | null): boolean =>
  Boolean(
    u &&
      (/\.(gif|png|jpe?g|webp|svg|avif)(\?|#|$)/i.test(u.trim()) ||
        u.trim().toLowerCase().startsWith("data:image/") ||
        u.toLowerCase().includes("giphy.com") ||
        u.toLowerCase().includes("giphy.net"))
  );

const checkVideoExt = (u?: string | null): boolean =>
  Boolean(
    u &&
      (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(u.trim()) ||
        u.trim().toLowerCase().startsWith("data:video/"))
  );

const toStreamProxyUrl = (u: string): string =>
  `/api/cdn-image?url=${encodeURIComponent(u)}&stream=1`;

interface UnifiedExerciseMediaProps {
  exerciseId?: string;
  exerciseName?: string;
  mediaUrl?: string;
  className?: string;
  aspectClass?: string;
  fallbackType?: "pulsing" | "dumbbell" | "none";
  aspectRatio?: "16/9" | "4/3" | "1/1" | "9/16" | "auto" | string;
  priority?: boolean;
  fitContainer?: boolean;
  showInteractiveControls?: boolean;
  showControls?: boolean;
  showFullscreenButton?: boolean;
  mediaScaleClassName?: string;
  stageBackgroundClassName?: string;
}

export const UnifiedExerciseMedia: React.FC<UnifiedExerciseMediaProps> = React.memo(({
  exerciseId,
  exerciseName = "",
  mediaUrl,
  className = "w-full h-full",
  aspectClass = "",
  fallbackType = "pulsing",
  aspectRatio = "auto",
  priority = false,
  fitContainer = false,
  showInteractiveControls = false,
  showControls,
  showFullscreenButton,
  mediaScaleClassName = "",
  stageBackgroundClassName = "",
}) => {
  const effectiveInteractiveControls = Boolean(
    showInteractiveControls || showControls || showFullscreenButton
  );
  const useFitContainer = Boolean(
    fitContainer ||
      (aspectRatio === "auto" &&
        !aspectClass &&
        className.includes("h-full") &&
        !className.includes("workout-gif-display"))
  );
  const mediaContainerClass = useFitContainer
    ? "exercise-media--fit"
    : aspectRatio === "player16x9"
      ? "exercise-media--player"
      : aspectRatio === "showcase"
        ? "exercise-media--showcase"
        : "exercise-media";
  const { exercises, loading: hookLoading } = useCentralizedExercises();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const exercise = useMemo(
    () => findMatchingExercise(exercises, exerciseId, exerciseName),
    [exercises, exerciseId, exerciseName]
  );
  const canonicalName = exerciseName || exercise?.name || exerciseId || "";

  const authentic = useMemo(() => {
    const candidate =
      (isValidMediaUrl(mediaUrl) ? mediaUrl : "") ||
      (isValidMediaUrl(exercise?.customMediaUrl) ? exercise?.customMediaUrl : "") ||
      (isValidMediaUrl(exercise?.gifUrl) ? exercise?.gifUrl : "") ||
      (isValidMediaUrl(exercise?.imageUrl) ? exercise?.imageUrl : "");
    return resolveAuthenticExercise(canonicalName, candidate, exercise?.category);
  }, [canonicalName, mediaUrl, exercise?.customMediaUrl, exercise?.gifUrl, exercise?.imageUrl, exercise?.category]);

  const defaultFallbackUrl = useMemo(
    () => getExerciseGifUrl(canonicalName, exercise?.category),
    [canonicalName, exercise?.category]
  );
  const rawMediaUrl = (isValidMediaUrl(authentic.gifUrl) ? authentic.gifUrl : "") || defaultFallbackUrl;
  const computedResolvedUrl = useMemo(
    () => resolveAdminMediaUrl(rawMediaUrl) || defaultFallbackUrl,
    [rawMediaUrl, defaultFallbackUrl]
  );

  const [fallbackOverrideUrl, setFallbackOverrideUrl] = useState<string | null>(null);
  const [fallbackStage, setFallbackStage] = useState<number>(0);
  const [offlineLocalUri, setOfflineLocalUri] = useState<string | null>(() =>
    getCachedOfflineMediaSrcSync(computedResolvedUrl)
  );
  const [retryCount, setRetryCount] = useState(0);
  const resolvedMediaUrl =
    fallbackOverrideUrl !== null
      ? fallbackOverrideUrl
      : offlineLocalUri || computedResolvedUrl;

  const [isLoaded, setIsLoaded] = useState<boolean>(() => isImageCached(computedResolvedUrl) || Boolean(offlineLocalUri));
  const [hasError, setHasError] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [isFullscreenModalOpen, setIsFullscreenModalOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const syncOfflineResolution = () => {
      setFallbackOverrideUrl(null);
      setFallbackStage(0);
      setHasError(false);
      setIsPaused(false);
      const syncLocal = getCachedOfflineMediaSrcSync(computedResolvedUrl);
      setOfflineLocalUri(syncLocal);
      setIsLoaded(isImageCached(computedResolvedUrl) || Boolean(syncLocal));

      if (!syncLocal && computedResolvedUrl) {
        resolveOfflineMediaUri(computedResolvedUrl).then((localUri) => {
          if (active) {
            setOfflineLocalUri(localUri || null);
            if (localUri) {
              setIsLoaded(true);
            }
          }
        });
      }
    };

    syncOfflineResolution();
    window.addEventListener(OFFLINE_MEDIA_UPDATED_EVENT, syncOfflineResolution);
    return () => {
      active = false;
      window.removeEventListener(OFFLINE_MEDIA_UPDATED_EVENT, syncOfflineResolution);
    };
  }, [computedResolvedUrl, retryCount]);

  useEffect(() => {
    if (!isFullscreenModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsFullscreenModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    const unregisterBack = registerOverlayBackHandler("exercise-media-fullscreen", () => {
      setIsFullscreenModalOpen(false);
      return true;
    });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      unregisterBack();
    };
  }, [isFullscreenModalOpen]);

  const isExplicitImage = checkImageExt(resolvedMediaUrl) || checkImageExt(computedResolvedUrl);
  const isVideoUrl = !isExplicitImage && (checkVideoExt(resolvedMediaUrl) || checkVideoExt(computedResolvedUrl));
  const resolvedMediaType = isExplicitImage
    ? "image"
    : (exercise?.customMediaType === "video" && !isExplicitImage ? "video" : (isVideoUrl ? "video" : "image"));

  const handleMediaError = () => {
    const activeUrl = resolvedMediaUrl || "";
    const isAlreadyProxied = activeUrl.includes("/api/cdn-image");

    // Stage 0 -> 1: Try streaming current external HTTP/HTTPS image through /api/cdn-image?stream=1
    if (
      fallbackStage === 0 &&
      resolvedMediaType !== "video" &&
      (activeUrl.startsWith("http://") || activeUrl.startsWith("https://")) &&
      !isAlreadyProxied
    ) {
      setFallbackStage(1);
      setFallbackOverrideUrl(toStreamProxyUrl(activeUrl));
      return;
    }

    // Stage <= 1 -> 2: Try catalog/exercise default fallback directly
    if (
      fallbackStage <= 1 &&
      defaultFallbackUrl &&
      computedResolvedUrl !== defaultFallbackUrl &&
      activeUrl !== defaultFallbackUrl
    ) {
      setFallbackStage(2);
      setFallbackOverrideUrl(defaultFallbackUrl);
      return;
    }

    // Stage <= 2 -> 3: Try streaming default fallback through /api/cdn-image?stream=1
    if (
      fallbackStage <= 2 &&
      resolvedMediaType !== "video" &&
      defaultFallbackUrl &&
      (defaultFallbackUrl.startsWith("http://") || defaultFallbackUrl.startsWith("https://")) &&
      activeUrl !== toStreamProxyUrl(defaultFallbackUrl)
    ) {
      setFallbackStage(3);
      setFallbackOverrideUrl(toStreamProxyUrl(defaultFallbackUrl));
      return;
    }

    setHasError(true);
  };

  // Auto-escalate stalled external image fetches (e.g. CDN hotlink/rate throttle in Admin lists) to /api/cdn-image?stream=1
  useEffect(() => {
    if (isLoaded || hasError || resolvedMediaType === "video" || fallbackStage > 0) return;
    const activeUrl = resolvedMediaUrl || "";
    if (!(activeUrl.startsWith("http://") || activeUrl.startsWith("https://")) || activeUrl.includes("/api/cdn-image")) {
      return;
    }
    const timer = window.setTimeout(() => {
      handleMediaError();
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [isLoaded, hasError, resolvedMediaType, fallbackStage, resolvedMediaUrl]);

  const handleRetryMedia = () => {
    setHasError(false);
    setFallbackOverrideUrl(null);
    setFallbackStage(0);
    setIsLoaded(false);
    setRetryCount((prev) => prev + 1);
  };

  const toggleVideoPlay = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play?.().catch(() => {});
      setIsPaused(false);
    } else {
      vid.pause?.();
      setIsPaused(true);
    }
  };

  const toggleVideoMute = () => {
    const vid = videoRef.current;
    const next = !isMuted;
    setIsMuted(next);
    if (vid) vid.muted = next;
  };

  const handleOpenFullscreen = async () => {
    const el = stageRef.current;
    if (el && typeof el.requestFullscreen === "function") {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        // Fallback to accessible dark lightbox modal
      }
    }
    setIsFullscreenModalOpen(true);
  };

  if (hookLoading && !exercise && !isValidMediaUrl(mediaUrl)) {
    return (
      <div className={`${mediaContainerClass} ${!useFitContainer && !aspectClass && aspectRatio === "auto" ? "aspect-[4/3]" : ""} flex flex-col items-center justify-center ${useFitContainer ? "bg-[var(--surface)] dark:bg-[#141419]" : "bg-[#F7F7F7] dark:bg-[#141419]"} ${className}`}>
        <Dumbbell className={`${useFitContainer ? "w-5 h-5" : "w-7 h-7"} text-[var(--text-muted)] dark:text-neutral-400 animate-pulse`} />
        {!useFitContainer && (
          <span className="text-[11px] font-medium text-[#666666] dark:text-[#BDBDBD] mt-2">
            Loading preview
          </span>
        )}
      </div>
    );
  }

  if (!resolvedMediaUrl || hasError) {
    if (useFitContainer) {
      return (
        <button
          type="button"
          onClick={handleRetryMedia}
          title={`Retry ${canonicalName || "exercise media"}`}
          className={`${mediaContainerClass} flex flex-col items-center justify-center bg-[var(--surface)] dark:bg-[#141419] text-neutral-300 hover:text-white cursor-pointer ${className}`}
        >
          <Dumbbell className="w-4 h-4 text-[#E53935]" />
        </button>
      );
    }
    return (
      <div className={`${mediaContainerClass} flex flex-col items-center justify-center p-4 text-center space-y-2.5 bg-[#F7F7F7] dark:bg-[#141419] ${className}`}>
        <div className="w-11 h-11 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] flex items-center justify-center">
          <Dumbbell className="w-5 h-5 text-[#E10600]" />
        </div>
        <div className="space-y-1 max-w-xs">
          <span className="text-xs font-mono font-bold text-[#171717] dark:text-white uppercase tracking-tight block truncate">
            {canonicalName || "EXERCISE DEMO"}
          </span>
          <span className="text-[11px] text-[#666666] dark:text-[#BDBDBD] block">
            Media preview unavailable on this connection.
          </span>
        </div>
        <button
          type="button"
          onClick={handleRetryMedia}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#E10600] hover:bg-[#C40500] text-white text-[11px] font-bold uppercase tracking-wider cursor-pointer transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry Media</span>
        </button>
      </div>
    );
  }

  const stageBgClass =
    stageBackgroundClassName ||
    (resolvedMediaType === "video"
      ? "bg-[#111]"
      : isLoaded
        ? "bg-white"
        : "bg-[#F7F7F7] dark:bg-[#141419]");

  return (
    <>
      <div
        ref={stageRef}
        className={`${mediaContainerClass} relative group ${stageBgClass} ${className} ${aspectClass}`.trim()}
      >
        {resolvedMediaType === "video" ? (
          <>
            <video
              key={`${resolvedMediaUrl}-${retryCount}`}
              ref={videoRef}
              src={resolvedMediaUrl}
              autoPlay
              loop
              muted={isMuted}
              playsInline
              preload={priority ? "auto" : "metadata"}
              {...({ "webkit-playsinline": "true", "x-webkit-airplay": "allow" } as any)}
              className={`w-full h-full object-contain workout-gif-display ${mediaScaleClassName}`.trim()}
              onCanPlay={(e) => {
                setIsLoaded(true);
                if (!isPaused) {
                  (e.currentTarget as HTMLVideoElement).play?.().catch(() => {});
                }
              }}
              onError={handleMediaError}
            />
            {!isLoaded && (
              <div className="absolute inset-0 bg-[#111]/85 flex flex-col items-center justify-center space-y-2 z-10">
                <Dumbbell className={`${useFitContainer ? "w-5 h-5" : "w-7 h-7"} text-[var(--text-muted)] dark:text-neutral-400 animate-pulse`} />
                {!useFitContainer && (
                  <span className="text-[11px] font-medium text-[var(--text-muted)] dark:text-neutral-300">
                    Loading video
                  </span>
                )}
              </div>
            )}
          </>
        ) : (
          <OptimizedImage
            key={`${resolvedMediaUrl}-${retryCount}-${fallbackStage}`}
            src={resolvedMediaUrl}
            alt={exercise?.name || exerciseName || "Exercise Media"}
            fallbackSrc=""
            className={`w-full h-full object-contain workout-gif-display ${mediaScaleClassName}`.trim()}
            format={resolvedMediaUrl?.toLowerCase()?.includes(".gif") ? "origin" : "webp"}
            fallbackType={fallbackType}
            aspectRatio={aspectRatio}
            priority={priority}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
            onLoad={() => setIsLoaded(true)}
            onError={handleMediaError}
          />
        )}

        {effectiveInteractiveControls && (
          <div className="absolute bottom-2.5 right-2.5 z-20 flex items-center gap-1.5">
            {resolvedMediaType === "video" && (
              <>
                <button
                  type="button"
                  onClick={toggleVideoPlay}
                  aria-label={isPaused ? "Play video" : "Pause video"}
                  className="min-h-[34px] min-w-[34px] px-2.5 py-1 rounded-xl bg-black/80 hover:bg-[#E53935] text-white border border-[var(--border)] dark:border-white/15 backdrop-blur-xs flex items-center justify-center gap-1 text-[10px] font-mono font-bold uppercase cursor-pointer transition"
                >
                  {isPaused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5 fill-current" />}
                  <span className="hidden sm:inline">{isPaused ? "Play" : "Pause"}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleVideoMute}
                  aria-label={isMuted ? "Unmute video" : "Mute video"}
                  className="min-h-[34px] min-w-[34px] p-1.5 rounded-xl bg-black/80 hover:bg-neutral-800 text-neutral-200 border border-[var(--border)] dark:border-white/15 backdrop-blur-xs flex items-center justify-center cursor-pointer transition"
                >
                  {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleOpenFullscreen}
              aria-label="View exercise demonstration fullscreen"
              className="min-h-[34px] min-w-[34px] px-2.5 py-1 rounded-xl bg-black/80 hover:bg-[#D4AF37] hover:text-black text-white border border-[var(--border)] dark:border-white/15 backdrop-blur-xs flex items-center justify-center gap-1 text-[10px] font-mono font-bold uppercase cursor-pointer transition"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Fullscreen</span>
            </button>
          </div>
        )}
      </div>

      {isFullscreenModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${canonicalName || "Exercise"} fullscreen view`}
          className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center p-4 sm:p-8"
          onClick={() => setIsFullscreenModalOpen(false)}
        >
          <div
            className="w-full max-w-4xl flex items-center justify-between gap-3 mb-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#D4AF37] block">
                Fullscreen Exercise Preview
              </span>
              <h3 className="text-base sm:text-xl font-black uppercase text-[var(--text)] dark:text-white truncate">
                {canonicalName || "Exercise Demonstration"}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setIsFullscreenModalOpen(false)}
              aria-label="Exit fullscreen preview"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-[var(--surface)] dark:bg-[#18181D] border border-[var(--border)] dark:border-neutral-700 hover:border-[#E53935] text-[var(--text)] dark:text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div
            className={`w-full max-w-4xl max-h-[80vh] rounded-[18px] ${resolvedMediaType === "video" ? "bg-[#111]" : "bg-white"} border border-[var(--border)] dark:border-neutral-800 overflow-hidden flex items-center justify-center p-2`}
            onClick={(e) => e.stopPropagation()}
          >
            {resolvedMediaType === "video" ? (
              <video
                src={resolvedMediaUrl}
                controls
                autoPlay
                loop
                muted={isMuted}
                playsInline
                className="w-full h-full max-h-[75vh] object-contain block"
              />
            ) : (
              <img
                src={resolvedMediaUrl}
                alt={canonicalName || "Exercise Media"}
                className="w-full h-full max-h-[75vh] object-contain block"
              />
            )}
          </div>
        </div>
      )}
    </>
  );
});

export default UnifiedExerciseMedia;
