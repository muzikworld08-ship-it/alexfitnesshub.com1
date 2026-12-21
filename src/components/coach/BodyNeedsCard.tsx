import React, { useMemo, useState } from "react";
import { Activity, ChevronDown, ChevronUp, Droplet, Heart, MessageCircle, Utensils } from "lucide-react";
import { bodyNeeds, type BodyNeedsInput } from "../../utils/bodyNeedsEngine";

interface BodyNeedsCardProps {
  input: BodyNeedsInput;
  onAskCoach?: (promptContext?: string) => void;
  compact?: boolean;
}

const ICON_BY_CAT = {
  nutrition: Utensils,
  hydration: Droplet,
  training: Activity,
  recovery: Heart,
};

export default function BodyNeedsCard({ input, onAskCoach, compact = false }: BodyNeedsCardProps) {
  const result = useMemo(() => bodyNeeds(input), [input]);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <section className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
            What My Body Needs Today
          </h3>
          <p className="text-[11px] text-[var(--fg-muted)]">
            {result.hasEnoughData
              ? `Based on your logs from the last ${result.daysWindow} days · Not medical advice`
              : "Log at least 2 signals (meals, water, workout, or check-in) to unlock tailored suggestions."}
          </p>
        </div>
        {onAskCoach && (
          <button
            type="button"
            onClick={() => onAskCoach(result.summaryContext || undefined)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--primary)] text-white text-[11px] font-bold shrink-0 cursor-pointer active:scale-95"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Ask Coach</span>
          </button>
        )}
      </div>

      {result.hasEnoughData && (
        <div className="space-y-2">
          {(compact ? result.suggestions.slice(0, 3) : result.suggestions).map((s) => {
            const Icon = ICON_BY_CAT[s.category];
            const isOpen = expandedId === s.id;
            return (
              <div
                key={s.id}
                className="rounded-xl bg-[var(--surface-2)] border border-[var(--line)] p-3 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-[var(--surface)] border border-[var(--line)] text-[var(--primary)] flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[var(--fg)]">{s.title}</p>
                      <p className="text-[11px] text-[var(--fg-muted)] leading-snug">{s.action}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpandedId(isOpen ? null : s.id)}
                    className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[var(--primary)] shrink-0 cursor-pointer"
                  >
                    <span>Why</span>
                    {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>
                {isOpen && (
                  <div className="pl-9 pt-1.5 border-t border-[var(--line)] text-[11px] text-[var(--fg-muted)] space-y-1">
                    <p>{s.why}</p>
                    {s.facts.length > 0 && (
                      <ul className="list-disc list-inside text-[var(--fg-subtle)]">
                        {s.facts.map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
