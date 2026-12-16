import React from "react";
import { ChevronLeft, Play } from "lucide-react";

export interface ProgramHeroBannerProps {
  title: string;
  shortDescription: string;
  heroImageUrl?: string;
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
 * Compact dark mobile program header (replaces oversized stock hero banner & eyebrow badges).
 */
export const ProgramHeroBanner: React.FC<ProgramHeroBannerProps> = ({
  title,
  shortDescription,
  duration,
  difficulty,
  isPremium,
  enrolled = false,
  currentDay = 1,
  progressPercent = 0,
  onBackToChallenges,
  onPrimaryCta,
  primaryCtaLabel,
  ctaLoading = false,
  ctaError = null,
}) => {
  const resolvedCta =
    primaryCtaLabel ||
    (enrolled
      ? `Continue Day ${Math.max(1, currentDay)}`
      : isPremium
      ? "Enroll in Program"
      : "Start Program");

  return (
    <section
      aria-label={`${title} Header`}
      className="w-full rounded-2xl border border-white/10 bg-[#111116] p-4 space-y-3 text-white"
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onBackToChallenges}
          aria-label="Back to Challenges"
          className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 flex items-center justify-center text-white shrink-0 cursor-pointer active:scale-95 transition-transform"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-[20px] font-bold tracking-tight text-white truncate leading-tight">
            {title}
          </h1>
          <div className="text-[11px] font-medium text-[#A3A3A3] flex items-center gap-1.5 mt-0.5 truncate">
            <span>{duration}</span>
            <span aria-hidden="true" className="text-[#E53935]">•</span>
            <span>{difficulty}</span>
            {enrolled && (
              <>
                <span aria-hidden="true" className="text-[#E53935]">•</span>
                <span className="text-white font-semibold">Day {Math.max(1, currentDay)}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {shortDescription && (
        <p className="text-xs text-[#A3A3A3] leading-snug line-clamp-2">
          {shortDescription}
        </p>
      )}

      {enrolled && progressPercent > 0 && (
        <div>
          <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-300 mb-1">
            <span>Progress</span>
            <span>{Math.min(100, Math.round(progressPercent))}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/12 overflow-hidden">
            <div
              className="h-full bg-[#E53935] rounded-full transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(4, progressPercent))}%` }}
            />
          </div>
        </div>
      )}

      <button
        type="button"
        disabled={ctaLoading}
        onClick={onPrimaryCta}
        className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#D32F2F] disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors cursor-pointer"
      >
        <Play className="w-4 h-4 fill-current" />
        <span>{ctaLoading ? "Updating..." : resolvedCta}</span>
      </button>

      {ctaError && (
        <p className="text-xs font-medium text-red-400 bg-red-950/60 border border-red-500/30 rounded-lg px-3 py-2">
          {ctaError}
        </p>
      )}
    </section>
  );
};

export default ProgramHeroBanner;
