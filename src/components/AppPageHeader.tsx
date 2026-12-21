import React from "react";
import { ChevronLeft } from "lucide-react";
import { triggerAppBack } from "../utils/backNavigation";

export interface AppPageHeaderProps {
  title: string;
  onBack?: () => void;
  showBackButton?: boolean;
  rightSlot?: React.ReactNode;
  className?: string;
}

export default function AppPageHeader({
  title,
  onBack,
  showBackButton = true,
  rightSlot,
  className = "",
}: AppPageHeaderProps) {
  return (
    <header
      className={`flex items-center justify-between gap-3 px-4 py-3 bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl text-[var(--text)] dark:text-white ${className}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        {showBackButton && (
          <button
            type="button"
            onClick={() => (onBack ? onBack() : triggerAppBack())}
            aria-label="Go back"
            className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-[var(--surface-2)] dark:bg-white/[0.08] hover:bg-neutral-200/70 dark:hover:bg-white/[0.14] border border-[var(--border)] dark:border-white/15 flex items-center justify-center text-[var(--text)] dark:text-white transition-transform active:scale-95 shrink-0 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        <h1 className="text-[20px] font-bold tracking-tight text-[var(--text)] dark:text-white truncate leading-tight">
          {title}
        </h1>
      </div>
      {rightSlot && <div className="shrink-0 flex items-center gap-2">{rightSlot}</div>}
    </header>
  );
}
