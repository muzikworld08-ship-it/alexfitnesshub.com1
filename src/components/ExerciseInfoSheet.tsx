import React, { useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { registerOverlayBackHandler } from "../utils/backNavigation";

export interface ExerciseInfoSheetProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}

/**
 * Reusable theme-aware bottom sheet for exercise details, instructions,
 * tips, equipment, modifications, and additional coaching info.
 * Supports backdrop tap, close button, Escape key, and device Back button.
 */
export default function ExerciseInfoSheet({
  open,
  title,
  subtitle,
  onClose,
  children
}: ExerciseInfoSheetProps) {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    const unregister = registerOverlayBackHandler("exercise-info-sheet", () => {
      onClose();
      return true;
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      unregister();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[90] flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          {/* Backdrop */}
          <motion.button
            type="button"
            aria-label="Close sheet"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.01 : 0.16 }}
            className="absolute inset-0 bg-black/55 cursor-pointer"
          />

          {/* Bottom Sheet Panel */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { y: "100%" }}
            animate={prefersReducedMotion ? { opacity: 1 } : { y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { y: "100%" }}
            transition={{
              duration: prefersReducedMotion ? 0.01 : 0.22,
              ease: [0.22, 1, 0.36, 1]
            }}
            drag={prefersReducedMotion ? false : "y"}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.45 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 90 || info.velocity.y > 450) {
                onClose();
              }
            }}
            className="relative z-10 w-full max-w-xl mx-auto max-h-[78dvh] rounded-t-3xl bg-[var(--surface)] border-t border-x border-[var(--line)] text-[var(--fg)] shadow-2xl flex flex-col overflow-hidden"
            style={{
              paddingBottom: "var(--safe-bottom, env(safe-area-inset-bottom, 0px))"
            }}
          >
            {/* Grab Handle */}
            <div className="pt-2.5 pb-1 flex justify-center shrink-0">
              <span
                aria-hidden="true"
                className="w-10 h-1 rounded-full bg-[var(--line)]"
              />
            </div>

            {/* Sheet Header */}
            <div className="px-4 py-2.5 border-b border-[var(--line)] flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-black uppercase tracking-tight text-[var(--fg)] truncate">
                  {title}
                </h3>
                {subtitle && (
                  <p className="text-[11px] font-medium text-[var(--fg-muted)] truncate">
                    {subtitle}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={`Close ${title}`}
                className="w-9 h-9 rounded-full bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center text-[var(--fg)] hover:border-[var(--primary)] shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Sheet Content */}
            <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3 text-sm text-[var(--fg)]">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
