import React from "react";
import { ShieldCheck } from "lucide-react";

export default function StepStrengthChart() {
  return (
    <div className="flex flex-col gap-5">
      <div className="rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--fg-muted)]">
            Strength capacity over time
          </span>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)] px-2.5 py-1 rounded-lg bg-[var(--surface-2)] border border-[var(--line)]">
            Illustration
          </span>
        </div>

        {/* Clean illustrative SVG with zero numeric ticks or percentages */}
        <div className="w-full">
          <svg
            viewBox="0 0 320 190"
            className="w-full h-auto"
            role="img"
            aria-label="Illustration showing strength holding higher over time with regular strength training compared to without"
          >
            {/* Subtle horizontal guide lines (unlabelled) */}
            <line x1="20" y1="35" x2="302" y2="35" stroke="var(--line)" strokeWidth="1" strokeDasharray="4 4" />
            <line x1="20" y1="88" x2="302" y2="88" stroke="var(--line)" strokeWidth="1" strokeDasharray="4 4" />
            <line x1="20" y1="141" x2="302" y2="141" stroke="var(--line)" strokeWidth="1" />

            {/* Lower baseline axis */}
            <line x1="20" y1="24" x2="20" y2="141" stroke="var(--line)" strokeWidth="1.5" />

            {/* Shaded soft band under regular strength training curve */}
            <path
              d="M 20 88 C 85 76, 155 58, 225 49 C 260 45, 282 44, 302 43 L 302 141 L 20 141 Z"
              fill="var(--primary)"
              fillOpacity="0.08"
            />

            {/* Curve: Without regular strength training */}
            <path
              d="M 20 88 C 85 92, 150 105, 225 119 C 260 125, 282 129, 302 132"
              fill="none"
              stroke="var(--fg-muted)"
              strokeWidth="2.5"
              strokeDasharray="6 5"
              strokeLinecap="round"
            />

            {/* Curve: With regular strength training */}
            <path
              d="M 20 88 C 85 76, 155 58, 225 49 C 260 45, 282 44, 302 43"
              fill="none"
              stroke="var(--primary)"
              strokeWidth="3.5"
              strokeLinecap="round"
            />

            {/* Start and end markers */}
            <circle cx="20" cy="88" r="4.5" fill="var(--fg)" />
            <circle cx="302" cy="43" r="5" fill="var(--primary)" />
            <circle cx="302" cy="132" r="4.5" fill="var(--fg-muted)" />

            {/* Axis caption */}
            <text
              x="20"
              y="165"
              fill="var(--fg-muted)"
              fontSize="11"
              fontWeight="600"
            >
              Today
            </text>
            <text
              x="302"
              y="165"
              textAnchor="end"
              fill="var(--fg-muted)"
              fontSize="11"
              fontWeight="600"
            >
              Over time
            </text>
          </svg>
        </div>

        {/* Legend */}
        <div className="flex flex-col gap-2 pt-2 border-t border-[var(--line)] text-xs font-semibold">
          <div className="flex items-center gap-2.5 text-[var(--fg)]">
            <span className="w-5 h-1 rounded-full bg-[var(--primary)] shrink-0" />
            <span>With regular strength training</span>
          </div>
          <div className="flex items-center gap-2.5 text-[var(--fg-muted)]">
            <span className="w-5 h-0.5 border-t-2 border-dashed border-[var(--fg-muted)] shrink-0" />
            <span>Without</span>
          </div>
        </div>
      </div>

      {/* Exact WHO recommendation */}
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl bg-[var(--success)]/12 text-[var(--success)] flex items-center justify-center shrink-0">
          <ShieldCheck className="w-5 h-5" />
        </span>
        <p className="text-sm leading-relaxed text-[var(--fg)] font-medium">
          The WHO recommends muscle-strengthening activities on 2 or more days a week for adults.
        </p>
      </div>
    </div>
  );
}
