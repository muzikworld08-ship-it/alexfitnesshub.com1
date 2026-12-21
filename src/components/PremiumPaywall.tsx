import React from "react";
import { ArrowLeft, CheckCircle2, Crown, Sparkles } from "lucide-react";

export interface PremiumPaywallProps {
  title: string;
  subtitle?: string;
  badge?: string;
  benefits: string[];
  disclaimer?: string;
  subscribeLabel?: string;
  laterLabel?: string;
  onSubscribe: () => void;
  onMaybeLater: () => void;
  secondaryAction?: {
    label: string;
    onClick: () => void;
  };
}

export default function PremiumPaywall({
  title,
  subtitle,
  badge = "Premium Membership",
  benefits,
  disclaimer,
  subscribeLabel = "Subscribe to Premium",
  laterLabel = "Maybe later",
  onSubscribe,
  onMaybeLater,
  secondaryAction
}: PremiumPaywallProps) {
  return (
    <div className="min-h-[calc(100vh-8rem)] w-full bg-[var(--background)] dark:bg-[#050505] text-[var(--text)] dark:text-white px-4 py-6 sm:py-10 flex items-center justify-center">
      <div className="w-full max-w-xl rounded-3xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/12 shadow-[0_24px_60px_rgba(0,0,0,0.65)] overflow-hidden relative">
        <div
          aria-hidden="true"
          className="absolute -top-24 -right-24 w-56 h-56 rounded-full bg-[#E10600]/18 blur-3xl pointer-events-none"
        />

        <div className="relative z-10 p-6 sm:p-8 space-y-6">
          <div className="space-y-2.5 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#E10600]/15 border border-[#E10600]/40 text-[#E10600] flex items-center justify-center">
              <Crown className="w-6 h-6 text-[#D4AF37]" />
            </div>
            <div className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#8A6508] dark:text-[#F4D06F]">
              {badge}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[var(--text)] dark:text-white leading-tight">
              {title}
            </h1>
            {subtitle && (
              <p className="text-xs sm:text-sm text-[var(--text-muted)] dark:text-neutral-300 max-w-md mx-auto leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>

          <div className="rounded-2xl bg-[var(--surface-2)] dark:bg-black/45 border border-[var(--border)] dark:border-white/10 p-4 sm:p-5 space-y-3">
            <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] dark:text-neutral-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#D50000] dark:text-[#E10600]" />
              <span>What Premium Includes</span>
            </div>
            <ul className="space-y-2.5 text-left">
              {benefits.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-xs sm:text-sm text-[var(--text)] dark:text-neutral-100 leading-snug">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onSubscribe}
              className="w-full min-h-[50px] px-5 py-3 rounded-2xl bg-[#D50000] dark:bg-[#E10600] hover:bg-[#B71C1C] dark:hover:bg-red-600 text-white text-sm font-black uppercase tracking-wider shadow-[0_10px_28px_rgba(213,0,0,0.3)] dark:shadow-[0_10px_28px_rgba(225,6,0,0.4)] transition cursor-pointer flex items-center justify-center gap-2"
            >
              <Crown className="w-4 h-4 text-[#8A6508] dark:text-[#F4D06F]" />
              <span>{subscribeLabel}</span>
            </button>

            {secondaryAction && (
              <button
                type="button"
                onClick={secondaryAction.onClick}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-[var(--surface-2)] dark:bg-white/[0.06] hover:bg-neutral-200/70 dark:hover:bg-white/[0.1] border border-[var(--border)] dark:border-white/12 text-xs font-bold uppercase tracking-wider text-[var(--text)] dark:text-white transition cursor-pointer"
              >
                {secondaryAction.label}
              </button>
            )}

            <button
              type="button"
              onClick={onMaybeLater}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-transparent hover:bg-[var(--surface-2)] dark:hover:bg-white/[0.05] text-xs font-semibold text-[var(--text-muted)] dark:text-neutral-400 hover:text-[var(--text)] dark:hover:text-white transition cursor-pointer flex items-center justify-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{laterLabel}</span>
            </button>
          </div>

          {disclaimer && (
            <p className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 text-center pt-1 border-t border-[var(--border)] dark:border-white/10">
              {disclaimer}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
