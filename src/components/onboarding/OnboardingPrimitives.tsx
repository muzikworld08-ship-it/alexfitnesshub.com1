import React from "react";
import { Check, ArrowRight, User } from "lucide-react";

interface OptionRowProps {
  selected: boolean;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  onClick: () => void;
  variant?: "radio" | "checkbox";
  id?: string;
}

export function OptionRow({
  selected,
  label,
  description,
  icon,
  onClick,
  variant = "radio",
  id,
}: OptionRowProps) {
  return (
    <button
      id={id}
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`w-full min-h-[60px] px-4 py-3.5 rounded-2xl border text-left flex items-center gap-3.5 transition cursor-pointer active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-[var(--primary)] ${
        selected
          ? "bg-[var(--primary)]/8 border-[var(--primary)] text-[var(--fg)]"
          : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg)] hover:bg-[var(--surface-2)]"
      }`}
    >
      {icon && (
        <span
          className={`w-10 h-10 rounded-xl shrink-0 flex items-center justify-center transition-colors ${
            selected
              ? "bg-[var(--primary)] text-white"
              : "bg-[var(--surface-2)] text-[var(--fg-muted)]"
          }`}
        >
          {icon}
        </span>
      )}

      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-bold leading-snug text-[var(--fg)]">
          {label}
        </span>
        {description && (
          <span className="block text-xs text-[var(--fg-muted)] leading-snug mt-0.5">
            {description}
          </span>
        )}
      </span>

      <span
        aria-hidden="true"
        className={`w-6 h-6 shrink-0 flex items-center justify-center border-2 transition-colors ${
          variant === "radio" ? "rounded-full" : "rounded-lg"
        } ${
          selected
            ? "bg-[var(--primary)] border-[var(--primary)] text-white"
            : "border-[var(--line)] bg-transparent"
        }`}
      >
        {selected &&
          (variant === "radio" ? (
            <span className="w-2.5 h-2.5 rounded-full bg-white" />
          ) : (
            <Check className="w-3.5 h-3.5 stroke-[3]" />
          ))}
      </span>
    </button>
  );
}

interface PrimaryContinueButtonProps {
  label?: string;
  disabled?: boolean;
  loading?: boolean;
  onClick: () => void;
  id?: string;
  showArrow?: boolean;
}

export function PrimaryContinueButton({
  label = "CONTINUE",
  disabled = false,
  loading = false,
  onClick,
  id,
  showArrow = true,
}: PrimaryContinueButtonProps) {
  return (
    <button
      id={id}
      type="button"
      disabled={disabled || loading}
      onClick={onClick}
      className={`w-full min-h-[52px] px-6 py-3.5 rounded-2xl text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] ${
        disabled || loading
          ? "bg-[var(--surface-2)] text-[var(--fg-muted)] border border-[var(--line)] cursor-not-allowed opacity-70"
          : "bg-[var(--primary)] text-white hover:opacity-95 shadow-sm cursor-pointer"
      }`}
    >
      {loading ? (
        <span className="w-5 h-5 rounded-full border-2 border-white/40 border-t-white animate-spin" />
      ) : (
        <>
          <span>{label}</span>
          {showArrow && <ArrowRight className="w-4 h-4 stroke-[2.5]" />}
        </>
      )}
    </button>
  );
}

interface AthleteCroppedImageProps {
  src: string;
  alt: string;
  className?: string;
  /** Shows only the top portion (default 78%) so the wooden table is never visible */
  cropHeightPct?: number;
  fadeIntoBg?: boolean;
}

export function AthleteCroppedImage({
  src,
  alt,
  className = "",
  cropHeightPct = 78,
  fadeIntoBg = true,
}: AthleteCroppedImageProps) {
  const [failed, setFailed] = React.useState(false);

  // Source images are 768 x 1376 (ratio 1 : 1.7917). Scaling image height so 100% of container shows top `cropHeightPct`%.
  const imgScaleHeightPct = Math.round((100 / cropHeightPct) * 1000) / 10;

  return (
    <div className={`relative w-full overflow-hidden bg-[var(--surface-2)] ${className}`}>
      {!failed ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          draggable={false}
          onError={() => setFailed(true)}
          className="absolute inset-x-0 top-0 w-full object-cover object-top select-none pointer-events-none"
          style={{ height: `${imgScaleHeightPct}%` }}
        />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-[var(--fg-muted)]">
          <User className="w-12 h-12 opacity-40" />
          <span className="text-xs font-semibold">{alt}</span>
        </div>
      )}

      {fadeIntoBg && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[30%]"
          style={{
            background:
              "linear-gradient(to bottom, transparent 0%, var(--bg) 96%)",
          }}
        />
      )}
    </div>
  );
}

interface MannequinFigureImageProps {
  src: string;
  alt: string;
  className?: string;
  stageTone?: "navy" | "slate";
}

/**
 * Displays the full-body 3D mannequin figures without cropping heads or feet.
 * Provides a clean studio backdrop in both light and dark modes.
 */
export function MannequinFigureImage({
  src,
  alt,
  className = "",
  stageTone = "navy",
}: MannequinFigureImageProps) {
  const [failed, setFailed] = React.useState(false);

  const stageBg =
    stageTone === "slate"
      ? "bg-[#192027]"
      : "bg-[#070d1c]";

  return (
    <div className={`relative w-full overflow-hidden ${stageBg} ${className}`}>
      {!failed ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          draggable={false}
          onError={() => setFailed(true)}
          className="w-full h-full object-contain object-center select-none pointer-events-none"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-white/60">
          <User className="w-12 h-12 opacity-60" />
          <span className="text-xs font-semibold">{alt}</span>
        </div>
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at center, transparent 58%, rgba(0,0,0,0.38) 100%)",
        }}
      />
    </div>
  );
}

