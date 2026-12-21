import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion, AnimatePresence } from "motion/react";
import { Trash2, X } from "lucide-react";

/** Subtle tactile haptic pulse for success states and new records. */
export function triggerRecordHaptic(pattern: number | number[] = [18, 28, 18]): void {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    // Unsupported or blocked
  }
}

export interface AnimatedRingProps {
  value: number;
  max: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  label?: string;
  sublabel?: string;
  className?: string;
}

export function AnimatedRing({
  value,
  max,
  size = 88,
  strokeWidth = 8,
  color = "var(--primary)",
  trackColor = "var(--surface-2)",
  label,
  sublabel,
  className = "",
}: AnimatedRingProps) {
  const reduced = useReducedMotion();
  const safeMax = max > 0 ? max : 1;
  const pct = Math.max(0, Math.min(1, value / safeMax));
  const r = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * r;
  const targetOffset = circumference * (1 - pct);

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: reduced ? targetOffset : circumference }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={reduced ? { duration: 0 } : { duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      {(label || sublabel) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-1">
          {label && (
            <span className="text-xs font-black leading-none text-[var(--fg)] tabular-nums">
              {label}
            </span>
          )}
          {sublabel && (
            <span className="text-[9px] font-semibold text-[var(--fg-muted)] leading-tight mt-0.5">
              {sublabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function AnimatedCounter({
  value,
  suffix = "",
  decimals = 0,
  className = "",
}: {
  value: number;
  suffix?: string;
  decimals?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    if (reduced || !Number.isFinite(value)) {
      setDisplay(value);
      prevRef.current = value;
      return;
    }
    const start = prevRef.current;
    const end = value;
    const startTime = performance.now();
    const duration = 420;
    let raf = 0;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(start + (end - start) * eased);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        prevRef.current = end;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);

  return (
    <span className={`tabular-nums ${className}`}>
      {Number.isFinite(display) ? display.toFixed(decimals) : "—"}
      {suffix}
    </span>
  );
}

export function SwipeableRow({
  children,
  onDelete,
  deleteLabel = "Delete",
}: {
  children: React.ReactNode;
  onDelete?: () => void;
  deleteLabel?: string;
}) {
  const [offsetX, setOffsetX] = useState(0);
  const startX = useRef<number | null>(null);

  if (!onDelete) return <>{children}</>;

  return (
    <div className="relative overflow-hidden rounded-xl">
      <div className="absolute inset-y-0 right-0 flex items-center bg-[var(--danger)] px-4">
        <button
          type="button"
          onClick={() => {
            setOffsetX(0);
            onDelete();
          }}
          className="inline-flex items-center gap-1 text-white text-xs font-bold cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{deleteLabel}</span>
        </button>
      </div>
      <div
        onTouchStart={(e) => {
          startX.current = e.touches[0].clientX;
        }}
        onTouchMove={(e) => {
          if (startX.current === null) return;
          const dx = e.touches[0].clientX - startX.current;
          if (dx < 0) setOffsetX(Math.max(-96, dx));
          else if (dx > 12) setOffsetX(0);
        }}
        onTouchEnd={() => {
          setOffsetX((prev) => (prev < -48 ? -88 : 0));
          startX.current = null;
        }}
        style={{ transform: `translateX(${offsetX}px)` }}
        className="relative bg-[var(--surface)] transition-transform duration-150"
      >
        {children}
      </div>
    </div>
  );
}

export function DraggableBottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const reduced = useReducedMotion();

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center p-0 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/65 backdrop-blur-xs"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={reduced ? { opacity: 0 } : { y: "100%" }}
            animate={reduced ? { opacity: 1 } : { y: 0 }}
            exit={reduced ? { opacity: 0 } : { y: "100%" }}
            drag={reduced ? false : "y"}
            dragConstraints={{ top: 0, bottom: 260 }}
            dragElastic={0.18}
            onDragEnd={(_, info) => {
              if (info.offset.y > 100 || info.velocity.y > 500) {
                onClose();
              }
            }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--surface)] border border-[var(--line)] text-[var(--fg)] shadow-2xl"
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)" }}
          >
            <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
              <div className="w-10 h-1.5 rounded-full bg-[var(--line)]" />
            </div>
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--line)] sticky top-0 bg-[var(--surface)] z-10">
              <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
                {title}
              </h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-[var(--surface-2)] flex items-center justify-center text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function InlineToast({
  message,
  actionLabel,
  onAction,
  onDismiss,
}: {
  message: string | null;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
}) {
  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(onDismiss, 4200);
    return () => window.clearTimeout(t);
  }, [message, onDismiss]);

  return (
    <AnimatePresence>
      {message && (
        <motion.div
          role="status"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          className="fixed bottom-20 inset-x-4 z-[80] max-w-md mx-auto rounded-2xl bg-[#111111] text-white border border-white/15 px-4 py-3 shadow-2xl flex items-center justify-between gap-3 text-xs font-semibold"
        >
          <span className="min-w-0">{message}</span>
          <div className="flex items-center gap-2 shrink-0">
            {actionLabel && onAction && (
              <button
                type="button"
                onClick={() => {
                  onAction();
                  onDismiss();
                }}
                className="text-[#3DDC84] font-black uppercase tracking-wider cursor-pointer"
              >
                {actionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Dismiss notification"
              className="text-white/70 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function EmptyStateCard({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface)] p-6 text-center space-y-2.5">
      <div className="w-11 h-11 mx-auto rounded-2xl bg-[var(--surface-2)] text-[var(--primary)] flex items-center justify-center">
        <Icon className="w-5 h-5" />
      </div>
      <h4 className="text-sm font-bold text-[var(--fg)]">{title}</h4>
      <p className="text-xs text-[var(--fg-muted)] max-w-xs mx-auto leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 inline-flex items-center justify-center px-4 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-bold cursor-pointer active:scale-95 transition-transform"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function InlineValidationText({ error }: { error?: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-[11px] font-semibold text-[var(--danger)] mt-1">
      {error}
    </p>
  );
}
