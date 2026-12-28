import React from "react";
import { AlertCircle, ArrowLeft, Home } from "lucide-react";
import { triggerAppBack } from "../utils/backNavigation";

interface NotFoundViewProps {
  setView: (view: string) => void;
  onBack?: () => void;
  attemptedPath?: string;
}

export default function NotFoundView({ setView, onBack, attemptedPath }: NotFoundViewProps) {
  const displayPath =
    attemptedPath ||
    (typeof window !== "undefined" ? window.location.pathname : "");

  return (
    <div
      data-testid="not-found-view"
      className="min-h-[75dvh] w-full flex items-center justify-center px-4 py-10 bg-[var(--background)] text-[var(--fg)]"
    >
      <div className="w-full max-w-md rounded-3xl bg-[var(--surface)] border border-[var(--line)] p-6 sm:p-8 text-center space-y-6 shadow-xl">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-[#E10600]/12 border border-[#E10600]/30 flex items-center justify-center text-[#E10600]">
          <AlertCircle className="w-7 h-7" />
        </div>

        <div className="space-y-2">
          <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--fg)]">
            Page Not Found
          </h1>
          <p className="text-sm text-[var(--fg-muted)] leading-relaxed">
            That screen could not be opened. Your training progress is safe.
          </p>
          {displayPath && displayPath !== "/404" && (
            <p className="text-xs font-mono text-[var(--fg-muted)] truncate px-2">
              {displayPath}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => setView("home")}
            className="w-full min-h-[48px] px-5 rounded-2xl bg-[#E10600] hover:bg-[#C10500] text-white text-sm font-black uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer shadow-sm"
          >
            <Home className="w-4 h-4" />
            <span>Go Home</span>
          </button>

          <button
            type="button"
            onClick={() => (onBack ? onBack() : triggerAppBack())}
            className="w-full min-h-[44px] px-4 rounded-2xl bg-[var(--surface-2)] hover:bg-[var(--line)]/50 border border-[var(--line)] text-[var(--fg)] text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Go Back</span>
          </button>
        </div>
      </div>
    </div>
  );
}
