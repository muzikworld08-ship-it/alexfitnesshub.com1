import React from "react";
import { 
  Dumbbell, 
  ListTodo, 
  Play,
  ShieldCheck 
} from "lucide-react";
import { useCentralizedExercises } from "../hooks/useCentralizedExercises";
import { findMatchingExercise } from "../utils/exerciseMatching";
import { resolveAdminMediaUrl } from "../lib/mediaStorage";
import { getExerciseGifUrl } from "../data/exercises";
import { resolveAuthenticExercise } from "../data/authoritativeExerciseMap";
import { getMediaCdnUrl } from "../utils/mediaCdn";
import { isImageCached, markImageCached } from "../utils/imageCache";
import { resolveConvertedExerciseMedia, resolveOptimizedStaticImage } from "../utils/convertedMedia";
import { useDataSaver } from "../utils/dataSaver";
import { useMediaViewportActive } from "../utils/useMediaViewportActive";

interface WorkoutVisualProps {
  exerciseId?: string;
  category?: string;
  muscleGroups?: string[];
  className?: string;
  animate?: boolean;
  exerciseName?: string;
  customMediaUrl?: string;
  customMediaType?: "image" | "video";
  isCard?: boolean;
  priority?: boolean;
}

const WorkoutVisual = React.memo(function WorkoutVisual({ 
  exerciseId,
  category = "", 
  muscleGroups = [], 
  className = "w-full", 
  exerciseName = "",
  customMediaUrl,
  customMediaType,
  isCard = false,
  priority = false
}: WorkoutVisualProps) {

  const { exercises } = useCentralizedExercises();
  const { isDataSaver } = useDataSaver();
  const { ref: viewportRef, isTabVisible, shouldLoadMedia } = useMediaViewportActive("140px");

  // Try to find the detailed exercise object from our centralized database cleanly
  const exercise = React.useMemo(
    () => findMatchingExercise(exercises, exerciseId, exerciseName),
    [exercises, exerciseId, exerciseName]
  );

  const displayCategory = exercise?.category || category || "General Fitness";
  const displayMuscles = exercise?.muscleGroups || muscleGroups || [];
  const displayEquipment = exercise?.equipment || [];

  // Priority: explicit exerciseName passed as prop ALWAYS takes priority
  const targetName = exerciseName || exercise?.name || category || "";

  // Guaranteed authentic matching GIF resolved through authoritative dataset mapping
  const authentic = React.useMemo(() => {
    const pickValid = (u?: string | null) => {
      const s = String(u || "").trim();
      return s && !["none", "deleted", "null"].includes(s.toLowerCase()) ? s : "";
    };
    const candidate =
      pickValid(customMediaUrl) ||
      pickValid(exercise?.customMediaUrl) ||
      pickValid(exercise?.gifUrl) ||
      pickValid(exercise?.imageUrl);
    return resolveAuthenticExercise(targetName, candidate, displayCategory);
  }, [targetName, customMediaUrl, exercise?.customMediaUrl, exercise?.gifUrl, exercise?.imageUrl, displayCategory]);

  const defaultGifUrl = React.useMemo(
    () => authentic.gifUrl || getExerciseGifUrl(targetName, displayCategory),
    [authentic.gifUrl, targetName, displayCategory]
  );
  const primaryRawUrl = authentic.gifUrl || defaultGifUrl;
  const initialResolvedUrl = resolveOptimizedStaticImage(resolveAdminMediaUrl(primaryRawUrl) || defaultGifUrl);
  
  // Performance & Robustness states
  const [activeMediaUrl, setActiveMediaUrl] = React.useState<string>(initialResolvedUrl);
  const [userActivatedAnimation, setUserActivatedAnimation] = React.useState(false);
  const converted = React.useMemo(
    () => resolveConvertedExerciseMedia(activeMediaUrl) || resolveConvertedExerciseMedia(primaryRawUrl),
    [activeMediaUrl, primaryRawUrl]
  );
  const [loading, setLoading] = React.useState<boolean>(() =>
    !converted && !isImageCached(initialResolvedUrl)
  );
  const [hasError, setHasError] = React.useState(false);
  const [retryCount, setRetryCount] = React.useState(0);
  const imgRef = React.useRef<HTMLImageElement | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const retryTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    const nextUrl = resolveOptimizedStaticImage(resolveAdminMediaUrl(primaryRawUrl) || defaultGifUrl);
    setActiveMediaUrl(nextUrl);
    setHasError(false);
    setRetryCount(0);
    setUserActivatedAnimation(false);
    if (resolveConvertedExerciseMedia(nextUrl) || isImageCached(nextUrl)) {
      setLoading(false);
    } else {
      setLoading(true);
    }
    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [primaryRawUrl, defaultGifUrl]);

  // Pause & release offscreen or backgrounded videos cleanly
  React.useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (!shouldLoadMedia || !isTabVisible) {
      vid.pause?.();
      vid.removeAttribute("src");
      try {
        vid.load();
      } catch {}
    }
  }, [shouldLoadMedia, isTabVisible]);

  const resolvedMediaUrl = activeMediaUrl || initialResolvedUrl;
  const resolvedMediaType = converted ? "video" : (customMediaType || exercise?.customMediaType || "image");

  const handleMediaError = () => {
    if (retryCount < 1) {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null;
        setRetryCount(prev => prev + 1);
      }, 1500);
    } else {
      const stdGif = exercise?.gifUrl ? resolveAdminMediaUrl(exercise.gifUrl) : "";
      const stdImg = exercise?.imageUrl ? resolveAdminMediaUrl(exercise.imageUrl) : "";
      const catGif = defaultGifUrl;

      if (activeMediaUrl !== stdGif && stdGif && stdGif !== activeMediaUrl) {
        setRetryCount(0);
        setActiveMediaUrl(stdGif);
      } else if (activeMediaUrl !== stdImg && stdImg && stdImg !== activeMediaUrl) {
        setRetryCount(0);
        setActiveMediaUrl(stdImg);
      } else if (activeMediaUrl !== catGif && catGif && catGif !== activeMediaUrl) {
        setRetryCount(0);
        setActiveMediaUrl(catGif);
      } else {
        setHasError(true);
        setLoading(false);
      }
    }
  };

  const formatMediaSrc = (url: string) => {
    if (!url) return "";
    const normalized = resolveOptimizedStaticImage(url);
    const isGif = normalized.toLowerCase().includes(".gif");
    if (isGif) return normalized;
    return getMediaCdnUrl(normalized, {
      width: isCard ? 500 : 900,
      quality: 80,
      format: "webp",
    });
  };

  const handleImageRef = (node: HTMLImageElement | null) => {
    imgRef.current = node;
    if (node && node.complete && node.naturalWidth > 0 && loading) {
      setLoading(false);
      markImageCached(resolvedMediaUrl);
    }
  };

  const handleImageLoadSuccess = () => {
    setLoading(false);
    markImageCached(resolvedMediaUrl);
  };

  const canAnimateNow =
    shouldLoadMedia &&
    isTabVisible &&
    (!isDataSaver || userActivatedAnimation);
  const showTapToPlayStill = Boolean(isDataSaver && !userActivatedAnimation && converted);

  // Card Mode Layout Helper
  if (isCard) {
    const hasExplicitAspect = className.includes("aspect-") || className.includes("h-");
    return (
      <div 
        ref={viewportRef}
        id={`visual-card-${(exerciseName || exercise?.name || "exercise").replace(/\s+/g, '-').toLowerCase()}`} 
        className={`relative w-full ${!hasExplicitAspect ? 'aspect-[16/10] min-h-[180px] sm:min-h-[210px]' : ''} ${className} workout-media-frameless workout-gif-frameless overflow-hidden flex flex-col items-center justify-center bg-transparent`}
      >
        {resolvedMediaUrl && !hasError ? (
          <div className="relative w-full h-full flex items-center justify-center bg-transparent">
            {loading && !converted && (
              <div className="absolute inset-0 bg-transparent animate-pulse z-10 flex flex-col items-center justify-center space-y-2 min-h-[160px] pointer-events-none">
                <Dumbbell className="w-5 h-5 text-slate-400 animate-spin" />
                <span className="text-[8px] font-mono font-bold text-slate-400 tracking-wider">LOADING</span>
              </div>
            )}
            {converted ? (
              canAnimateNow ? (
                <video
                  ref={videoRef}
                  key={`${converted.id}-card-${retryCount}`}
                  poster={converted.posterUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="metadata"
                  {...({ "webkit-playsinline": "true", "x-webkit-airplay": "allow" } as any)}
                  className="w-full h-full block object-contain workout-gif-display workout-gif-frameless bg-white"
                  onCanPlay={(e) => {
                    setLoading(false);
                    if (isTabVisible) {
                      (e.currentTarget as HTMLVideoElement).play?.().catch(() => {});
                    }
                  }}
                  onError={handleMediaError}
                >
                  <source src={converted.mp4Url} type="video/mp4" />
                  <source src={converted.webmUrl} type="video/webm" />
                </video>
              ) : (
                <div
                  role={showTapToPlayStill ? "button" : undefined}
                  tabIndex={showTapToPlayStill ? 0 : undefined}
                  onClick={showTapToPlayStill ? (e) => {
                    e.stopPropagation();
                    setUserActivatedAnimation(true);
                  } : undefined}
                  onKeyDown={showTapToPlayStill ? (e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setUserActivatedAnimation(true);
                    }
                  } : undefined}
                  className={`relative w-full h-full flex items-center justify-center bg-white ${showTapToPlayStill ? "cursor-pointer" : ""}`}
                >
                  <img
                    src={converted.posterUrl}
                    alt={exerciseName || "Exercise Preview"}
                    className="w-full h-full block object-contain workout-gif-display workout-gif-frameless"
                    loading="lazy"
                    decoding="async"
                    onLoad={() => setLoading(false)}
                  />
                  {showTapToPlayStill && (
                    <span className="absolute bottom-2 left-2 z-20 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/75 text-white text-[9px] font-bold uppercase tracking-wider">
                      <Play className="w-2.5 h-2.5 fill-current text-[#E53935]" />
                      Play
                    </span>
                  )}
                </div>
              )
            ) : resolvedMediaType === "video" || (resolvedMediaUrl && (resolvedMediaUrl.toLowerCase().endsWith(".mp4") || resolvedMediaUrl.toLowerCase().endsWith(".webm") || resolvedMediaUrl.toLowerCase().endsWith(".mov") || resolvedMediaUrl.startsWith("data:video/"))) ? (
              canAnimateNow ? (
                <video
                  ref={videoRef}
                  src={formatMediaSrc(resolvedMediaUrl)}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload={priority ? "metadata" : "none"}
                  {...({ "webkit-playsinline": "true", "x-webkit-airplay": "allow" } as any)}
                  className="w-full h-full block object-contain workout-gif-display workout-gif-frameless"
                  onCanPlay={(e) => {
                    setLoading(false);
                    if (isTabVisible) {
                      (e.currentTarget as HTMLVideoElement).play?.().catch(() => {});
                    }
                  }}
                  onError={handleMediaError}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-[#111]" />
              )
            ) : formatMediaSrc(resolvedMediaUrl) ? (
              <img 
                ref={handleImageRef}
                src={formatMediaSrc(resolvedMediaUrl)} 
                alt={exerciseName || "Exercise Preview"} 
                className="w-full h-full block object-contain workout-gif-display workout-gif-frameless transition-opacity duration-200 opacity-100" 
                referrerPolicy="no-referrer"
                loading={priority ? "eager" : "lazy"}
                decoding="async"
                {...({ fetchPriority: priority ? "high" : "auto" } as any)}
                onLoad={handleImageLoadSuccess}
                onError={handleMediaError}
              />
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col h-full min-h-[180px] justify-center items-center relative z-10 p-4 w-full bg-[#111]">
            <div className="flex flex-col items-center justify-center space-y-2 py-4">
              <div className="h-12 w-12 rounded-full bg-[var(--surface)] dark:bg-[#18181D] border border-[var(--border)] dark:border-neutral-800 flex items-center justify-center">
                <Dumbbell className="w-5 h-5 text-[#E53935]" />
              </div>
              <span className="text-[9px] font-mono font-bold text-[var(--text-muted)] dark:text-neutral-400 uppercase tracking-wider">
                {exerciseName || exercise?.name || "EXERCISE ACTIVE"}
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={viewportRef} id="workout-visual-root" className="w-full max-w-full overflow-hidden flex flex-col space-y-3 min-w-0">
      {/* Manually uploaded GIF / custom media display */}
      <div id="exercise-demo-media-box" className="relative w-full aspect-video sm:aspect-[16/10] overflow-hidden workout-media-frameless workout-gif-frameless flex items-center justify-center bg-transparent">
        {resolvedMediaUrl && !hasError ? (
          <>
            {loading && !converted && (
              <div className="absolute inset-0 bg-transparent animate-pulse z-20 flex flex-col items-center justify-center space-y-2 pointer-events-none">
                <div className="relative z-30 flex flex-col items-center justify-center space-y-1.5 p-3 bg-black/40 backdrop-blur-xs rounded-xl text-white">
                  <Dumbbell className="w-6 h-6 text-slate-400 animate-spin" />
                  <span className="text-[9px] font-mono font-bold text-slate-400 tracking-wider">LOADING STREAM</span>
                </div>
              </div>
            )}
            {converted ? (
              canAnimateNow ? (
                <video
                  ref={videoRef}
                  key={`${converted.id}-detail-${retryCount}`}
                  poster={converted.posterUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload={priority ? "auto" : "metadata"}
                  {...({ "webkit-playsinline": "true", "x-webkit-airplay": "allow" } as any)}
                  className="w-full h-full object-contain workout-gif-display workout-gif-frameless bg-white"
                  onCanPlay={(e) => {
                    setLoading(false);
                    if (isTabVisible) {
                      (e.currentTarget as HTMLVideoElement).play?.().catch(() => {});
                    }
                  }}
                  onError={handleMediaError}
                >
                  <source src={converted.mp4Url} type="video/mp4" />
                  <source src={converted.webmUrl} type="video/webm" />
                </video>
              ) : (
                <button
                  type="button"
                  onClick={() => setUserActivatedAnimation(true)}
                  className="relative w-full h-full flex items-center justify-center bg-white cursor-pointer"
                >
                  <img
                    src={converted.posterUrl}
                    alt={exerciseName || "Exercise Demo"}
                    className="w-full h-full object-contain workout-gif-display"
                    decoding="async"
                    onLoad={() => setLoading(false)}
                  />
                  {showTapToPlayStill && (
                    <span className="absolute bottom-3 left-3 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/80 text-white text-xs font-bold">
                      <Play className="w-3.5 h-3.5 fill-current text-[#E53935]" />
                      Tap to Play Demo
                    </span>
                  )}
                </button>
              )
            ) : resolvedMediaType === "video" || (resolvedMediaUrl && (resolvedMediaUrl.toLowerCase().endsWith(".mp4") || resolvedMediaUrl.toLowerCase().endsWith(".webm") || resolvedMediaUrl.toLowerCase().endsWith(".mov") || resolvedMediaUrl.startsWith("data:video/"))) ? (
              <video
                ref={videoRef}
                src={formatMediaSrc(resolvedMediaUrl)}
                autoPlay={canAnimateNow}
                loop
                muted
                playsInline
                preload={priority ? "metadata" : "none"}
                {...({ "webkit-playsinline": "true", "x-webkit-airplay": "allow" } as any)}
                className="w-full h-full object-contain workout-gif-display workout-gif-frameless"
                onCanPlay={(e) => {
                  setLoading(false);
                  if (canAnimateNow) {
                    (e.currentTarget as HTMLVideoElement).play?.().catch(() => {});
                  }
                }}
                onError={handleMediaError}
              />
            ) : formatMediaSrc(resolvedMediaUrl) ? (
              <img 
                ref={handleImageRef}
                src={formatMediaSrc(resolvedMediaUrl)} 
                alt={exerciseName || "Exercise Demo GIF"} 
                decoding="async"
                className="w-full h-full object-contain workout-gif-display transition-opacity duration-200 opacity-100" 
                referrerPolicy="no-referrer"
                loading={priority ? "eager" : "lazy"}
                {...({ fetchPriority: priority ? "high" : "auto" } as any)}
                onLoad={handleImageLoadSuccess}
                onError={handleMediaError}
              />
            ) : null}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center space-y-3 p-6 text-center">
            <div className="h-14 w-14 rounded-full bg-[var(--surface)] dark:bg-slate-900 border border-[var(--border)] dark:border-slate-800 flex items-center justify-center shadow-lg">
              <Dumbbell className="w-6 h-6 text-[#C0392B]" />
            </div>
            <p className="text-xs text-slate-400 font-medium max-w-sm">
              Kinetic guidance active
            </p>
          </div>
        )}
      </div>

      {/* 3-Part Movement Biomechanics Details */}
      {exercise && (
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="p-3.5 bg-[#F7F7F7] dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl space-y-1 shadow-xs">
            <span className="text-[9px] font-mono font-black text-sky-600 dark:text-sky-400 uppercase tracking-widest block">
              Phase 1: Starting Position
            </span>
            <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed font-sans">
              {exercise.startingPosition || "Establish standard athletic grip, lock core alignment, and load stabilization frames."}
            </p>
          </div>

          <div className="p-3.5 bg-[#F7F7F7] dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl space-y-1 shadow-xs">
            <span className="text-[9px] font-mono font-black text-[#E53935] uppercase tracking-widest block">
              Phase 2: Execution Drive
            </span>
            <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed font-sans">
              {exercise.movementExecution || "Concentric contraction through target muscular fibers with complete control."}
            </p>
          </div>

          <div className="p-3.5 bg-[#F7F7F7] dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl space-y-1 shadow-xs">
            <span className="text-[9px] font-mono font-black text-[#8A6D12] dark:text-[#F4D06F] uppercase tracking-widest block">
              Phase 3: Finish Contraction
            </span>
            <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed font-sans">
              {exercise.finishingPosition || "Isometric lock at peak squeeze point, then execute high-tempo eccentric release."}
            </p>
          </div>
        </div>
      )}

      {/* Movement Instructions / Discrimination Steps */}
      <div className="space-y-3">
        <h4 className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-1.5 font-sans border-b border-[#E5E5E5] dark:border-neutral-800 pb-2">
          <ListTodo className="w-4 h-4 text-[#E53935]" />
          <span>Step-by-Step Training Instructions</span>
        </h4>
        
        {exercise && Array.isArray(exercise.instructions) && exercise.instructions.length > 0 ? (
          <div className="space-y-2.5">
            {exercise.instructions.map((step, idx) => (
              <div key={idx} className="flex gap-3 items-start text-xs text-[#333333] dark:text-neutral-300 leading-relaxed">
                <span className="h-5 w-5 rounded-full bg-[#F0F0F2] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#E53935] font-bold text-[10px] font-mono flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <p className="pt-0.5">{step}</p>
              </div>
            ))}
          </div>
        ) : exercise && typeof exercise.instructions === "string" && (exercise.instructions as string).trim() ? (
          <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed">{exercise.instructions}</p>
        ) : (
          <p className="text-xs text-[#555555] dark:text-neutral-400 italic">
            Standard performance: Retract scapula, establish neutral head position, maintain active core brace, and execute targeted concentric load with tempo control.
          </p>
        )}
      </div>

      {/* Target Muscles & Equipment tags */}
      <div className="grid sm:grid-cols-2 gap-4 border-t border-[#E5E5E5] dark:border-neutral-800 pt-4">
        {displayMuscles.length > 0 && (
          <div className="space-y-1.5">
            <span className="text-[9px] font-mono uppercase font-extrabold text-[#555555] dark:text-neutral-400 tracking-wider block">
              Anatomical Muscle Targets
            </span>
            <div className="flex flex-wrap gap-1">
              {displayMuscles.map((muscle) => (
                <span key={muscle} className="text-[10px] font-sans font-medium px-2 py-0.5 rounded-md bg-[#F0F0F2] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-800">
                  {muscle}
                </span>
              ))}
            </div>
          </div>
        )}

        {displayEquipment.length > 0 && (
          <div className="space-y-1.5">
            <span className="text-[9px] font-mono uppercase font-extrabold text-[#555555] dark:text-neutral-400 tracking-wider block">
              Required Equipment Setup
            </span>
            <div className="flex flex-wrap gap-1">
              {displayEquipment.map((eq) => (
                <span key={eq} className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-[#F0F0F2] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-800">
                  {eq}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Safety Compliance Tips */}
      {exercise && Array.isArray(exercise.safetyTips) && exercise.safetyTips.length > 0 && (
        <div className="p-3.5 bg-red-50 dark:bg-[#E53935]/10 border border-red-200 dark:border-[#E53935]/30 rounded-xl space-y-1.5">
          <span className="text-[9px] font-mono font-black text-[#E53935] uppercase tracking-widest flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            Injury Prevention & Safety Guidelines
          </span>
          <ul className="list-disc pl-4 space-y-1 text-xs text-[#333333] dark:text-neutral-300 leading-relaxed font-sans">
            {exercise.safetyTips.slice(0, 2).map((tip, idx) => (
              <li key={idx}>{tip}</li>
            ))}
          </ul>
        </div>
      )}

    </div>
  );
});

export default WorkoutVisual;
