import React from "react";
import { Play } from "lucide-react";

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
      className="w-full rounded-2xl border border-[var(--border)] dark:border-white/10 bg-[var(--surface)] dark:bg-[#111116] p-4 space-y-3 text-[var(--text)] dark:text-white"
    >
      <div className="min-w-0">
        <h1 className="text-[20px] font-bold tracking-tight text-[var(--text)] dark:text-white line-clamp-2 leading-tight">
          {title}
        </h1>
        <div className="text-xs font-medium text-[var(--text-muted)] dark:text-neutral-300 flex flex-wrap items-center gap-1.5 mt-1">
          <span>{duration}</span>
          <span aria-hidden="true" className="text-[#E53935]">•</span>
          <span>{difficulty}</span>
          {enrolled && (
            <>
              <span aria-hidden="true" className="text-[#E53935]">•</span>
              <span className="text-[var(--text)] dark:text-white font-semibold">Day {Math.max(1, currentDay)}</span>
            </>
          )}
        </div>
      </div>

      {shortDescription && (
        <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 leading-snug line-clamp-2">
          {shortDescription}
        </p>
      )}

      {enrolled && (
        <div>
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--text)] dark:text-neutral-200 mb-1">
            <span>Progress</span>
            <span className="tabular-nums">{Math.min(100, Math.max(0, Math.round(progressPercent)))}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-neutral-200 dark:bg-white/12 overflow-hidden">
            <div
              className="h-full bg-[#E53935] rounded-full transition-all duration-300"
              style={{ width: `${progressPercent > 0 ? Math.min(100, Math.max(4, progressPercent)) : 0}%` }}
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
