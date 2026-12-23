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
 * Compact mobile program header using theme tokens for crisp light and dark contrast.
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
      className="w-full rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3 text-[var(--fg)] shadow-xs"
    >
      <div className="min-w-0">
        <h1 className="text-[20px] font-bold tracking-tight text-[var(--fg)] line-clamp-2 leading-tight">
          {title}
        </h1>
        <div className="text-xs font-medium text-[var(--fg-muted)] flex flex-wrap items-center gap-1.5 mt-1">
          <span>{duration}</span>
          <span aria-hidden="true" className="text-[var(--primary)]">•</span>
          <span>{difficulty}</span>
          {enrolled && (
            <>
              <span aria-hidden="true" className="text-[var(--primary)]">•</span>
              <span className="text-[var(--fg)] font-semibold">Day {Math.max(1, currentDay)}</span>
            </>
          )}
        </div>
      </div>

      {shortDescription && (
        <p className="text-xs text-[var(--fg-muted)] leading-snug line-clamp-2">
          {shortDescription}
        </p>
      )}

      {enrolled && (
        <div>
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--fg)] mb-1">
            <span>Progress</span>
            <span className="tabular-nums">{Math.min(100, Math.max(0, Math.round(progressPercent)))}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-[var(--surface-2)] border border-[var(--line)] overflow-hidden">
            <div
              className="h-full bg-[var(--primary)] rounded-full transition-all duration-300"
              style={{ width: `${progressPercent > 0 ? Math.min(100, Math.max(4, progressPercent)) : 0}%` }}
            />
          </div>
        </div>
      )}

      <button
        type="button"
        disabled={ctaLoading}
        onClick={onPrimaryCta}
        className="w-full min-h-[46px] px-5 py-2.5 rounded-xl bg-[var(--primary)] hover:opacity-90 disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-opacity cursor-pointer"
      >
        <Play className="w-4 h-4 fill-current" />
        <span>{ctaLoading ? "Updating..." : resolvedCta}</span>
      </button>

      {ctaError && (
        <p className="text-xs font-medium text-[var(--danger)] bg-[var(--danger)]/10 border border-[var(--danger)]/35 rounded-lg px-3 py-2">
          {ctaError}
        </p>
      )}
    </section>
  );
};

export default ProgramHeroBanner;
