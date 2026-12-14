import React, { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Play, Sparkles } from "lucide-react";

export interface ProgramHeroBannerProps {
  title: string;
  shortDescription: string;
  heroImageUrl: string;
  fallbackImageUrl?: string;
  duration: string;
  difficulty: string;
  isPremium: boolean;
  enrolled?: boolean;
  currentDay?: number;
  progressPercent?: number;
  onBackToChallenges: () => void;
  backLabel?: string;
  onPrimaryCta: () => void;
  primaryCtaLabel?: string;
  ctaLoading?: boolean;
  ctaError?: string | null;
}

/**
 * Unobstructed program detail hero header:
 * - Clean artwork + subtle bottom gradient scrim for legible white text
 * - Zero heavy opaque overlay boxes blocking hero photography
 * - Includes Back to Challenges, Title, Short Description, clean inline metadata, and primary CTA
 */
export const ProgramHeroBanner: React.FC<ProgramHeroBannerProps> = ({
  title,
  shortDescription,
  heroImageUrl,
  fallbackImageUrl = "/assets/programs/immortal-90-day.jpg",
  duration,
  difficulty,
  isPremium,
  enrolled = false,
  currentDay = 1,
  progressPercent = 0,
  onBackToChallenges,
  backLabel = "Back to Challenges",
  onPrimaryCta,
  primaryCtaLabel,
  ctaLoading = false,
  ctaError = null,
}) => {
  const [imgSrc, setImgSrc] = useState(heroImageUrl || fallbackImageUrl);

  useEffect(() => {
    setImgSrc(heroImageUrl || fallbackImageUrl);
  }, [heroImageUrl, fallbackImageUrl]);

  const resolvedCta =
    primaryCtaLabel ||
    (enrolled
      ? `Continue Day ${Math.max(1, currentDay)}`
      : isPremium
      ? "Enroll in Program"
      : "Start Program");

  return (
    <section
      aria-label={`${title} Hero`}
      className="relative w-full overflow-hidden rounded-3xl border border-black/10 dark:border-[#242424] bg-[#0A0A0A] shadow-sm"
    >
      {/* Top Action Row floating cleanly above unobstructed artwork */}
      <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between p-3.5 sm:p-5 bg-gradient-to-b from-black/70 via-black/30 to-transparent">
        <button
          type="button"
          onClick={onBackToChallenges}
          className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl bg-black/65 hover:bg-black/85 backdrop-blur-md text-white text-xs sm:text-sm font-bold border border-white/15 transition-colors"
        >
          <ArrowLeft className="w-4 h-4 text-[#E10600]" />
          <span>{backLabel}</span>
        </button>

        {enrolled && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/65 backdrop-blur-md border border-[#E10600]/45 text-[11px] font-bold uppercase tracking-wider text-white">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#E10600]" />
            Day {Math.max(1, currentDay)}
          </span>
        )}
      </div>

      {/* Unobstructed Hero Artwork */}
      <div className="relative h-64 sm:h-80 md:h-96 w-full bg-[#111111]">
        {imgSrc ? (
          <img
            src={imgSrc}
            alt={title}
            loading="eager"
            decoding="async"
            onError={() => {
              if (fallbackImageUrl && imgSrc !== fallbackImageUrl) {
                setImgSrc(fallbackImageUrl);
              } else {
                setImgSrc("");
              }
            }}
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <div
            aria-hidden="true"
            className="w-full h-full bg-gradient-to-br from-[#191919] via-[#0A0A0A] to-[#260403] flex items-center justify-center"
          >
            <span className="text-4xl sm:text-5xl font-black uppercase tracking-[0.28em] text-white/10 select-none">
              AFH
            </span>
          </div>
        )}
        {/* Subtle bottom gradient scrim ONLY for crisp overlay legibility */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/55 to-transparent"
        />
      </div>

      {/* Clean Bottom Hero Text & Primary CTA */}
      <div className="relative z-10 -mt-28 sm:-mt-32 px-4 pb-5 pt-2 sm:px-7 sm:pb-7">
        <div className="flex flex-col gap-3">
          <div className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.16em] text-neutral-300 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{duration}</span>
            <span aria-hidden="true" className="text-[#E10600]">•</span>
            <span>{difficulty}</span>
            <span aria-hidden="true" className="text-[#E10600]">•</span>
            <span className={isPremium ? "text-[#D4AF37]" : "text-emerald-400"}>
              {isPremium ? "Premium" : "Free Access"}
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl md:text-4xl font-black uppercase tracking-tight text-white leading-tight">
            {title}
          </h1>

          <p className="text-sm sm:text-base text-neutral-200 max-w-2xl leading-snug line-clamp-2">
            {shortDescription}
          </p>

          {enrolled && progressPercent > 0 && (
            <div className="max-w-md pt-0.5">
              <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-300 mb-1">
                <span>Program Progress</span>
                <span>{Math.min(100, Math.round(progressPercent))}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-[#E10600] rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(4, progressPercent))}%` }}
                />
              </div>
            </div>
          )}

          <div className="pt-1 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={ctaLoading}
              onClick={onPrimaryCta}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 sm:px-6 py-3 rounded-xl bg-[#E10600] hover:bg-[#c50500] disabled:opacity-60 text-white text-sm font-black uppercase tracking-wider shadow-[0_6px_22px_rgba(225,6,0,0.35)] transition-colors"
            >
              {enrolled ? (
                <Play className="w-4 h-4 fill-current" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>{ctaLoading ? "Updating..." : resolvedCta}</span>
            </button>
          </div>

          {ctaError && (
            <p className="text-xs font-medium text-red-400 bg-red-950/60 border border-red-500/30 rounded-lg px-3 py-2 max-w-xl">
              {ctaError}
            </p>
          )}
        </div>
      </div>
    </section>
  );
};

export default ProgramHeroBanner;
