import React from "react";
import type { LucideIcon } from "lucide-react";
import { triggerHaptic } from "../platform/nativeBridge";
import { prefetchRoute } from "../utils/routePrefetch";

export interface UnifiedNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  route?: string;
  badgeCount?: number;
  customIconNode?: React.ReactNode;
}

interface UnifiedBottomNavProps {
  items: UnifiedNavItem[];
  activeId: string;
  onNavigate: (item: UnifiedNavItem) => void;
  ariaLabel?: string;
  zIndexClass?: string;
}

/**
 * Single shared bottom navigation bar used identically across Main, Workout, Nutrition, and Cardio.
 * Ensures exact height, typography, spacing, icon geometry, and active indicator across the entire app.
 */
export default function UnifiedBottomNav({
  items,
  activeId,
  onNavigate,
  ariaLabel = "Bottom Navigation",
  zIndexClass = "z-40"
}: UnifiedBottomNavProps) {
  const visibleItems = items.slice(0, 5);
  if (visibleItems.length === 0) return null;

  const gridColsClass =
    visibleItems.length === 5
      ? "grid-cols-5"
      : visibleItems.length === 4
        ? "grid-cols-4"
        : visibleItems.length === 3
          ? "grid-cols-3"
          : visibleItems.length === 2
            ? "grid-cols-2"
            : "grid-cols-1";

  return (
    <nav
      aria-label={ariaLabel}
      data-no-tab-swipe="true"
      className={`afh-unified-bottom-nav fixed inset-x-0 bottom-0 ${zIndexClass} overflow-hidden overscroll-none bg-[var(--nav)] border-t border-[var(--line)] shadow-[0_-4px_18px_rgba(0,0,0,0.08)]`}
      style={{
        paddingBottom: "var(--safe-bottom, env(safe-area-inset-bottom, 0px))"
      }}
    >
      <div
        className={`w-full max-w-lg mx-auto h-[var(--nav-h,60px)] px-0.5 sm:px-1 grid ${gridColsClass} items-stretch overflow-hidden`}
      >
        {visibleItems.map((item) => {
          const IconComp = item.icon;
          const isActive = item.id === activeId;

          return (
            <button
              key={item.id}
              type="button"
              onPointerDown={() => prefetchRoute(item.route || item.id)}
              onTouchStart={() => prefetchRoute(item.route || item.id)}
              onMouseEnter={() => prefetchRoute(item.route || item.id)}
              onClick={() => {
                void triggerHaptic("light");
                onNavigate(item);
              }}
              aria-current={isActive ? "page" : undefined}
              className={`relative w-full min-w-0 h-full min-h-[48px] px-0.5 sm:px-1 overflow-hidden flex flex-col items-center justify-center gap-0.5 sm:gap-1 rounded-xl transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-[var(--nav-active)] cursor-pointer ${
                isActive ? "bg-[var(--nav-active)]/10" : ""
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-2 h-[2px] rounded-full bg-[var(--nav-active)]"
                />
              )}
              <span className="relative inline-flex items-center justify-center shrink-0">
                {item.customIconNode ? (
                  item.customIconNode
                ) : (
                  <IconComp
                    className={`w-[20px] h-[20px] shrink-0 transition-colors ${
                      isActive ? "text-[var(--nav-active)]" : "text-[var(--fg-muted)]"
                    }`}
                  />
                )}
                {typeof item.badgeCount === "number" && item.badgeCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-[var(--primary)] text-white text-[9px] font-bold leading-none tabular-nums flex items-center justify-center">
                    {item.badgeCount > 9 ? "9+" : item.badgeCount}
                  </span>
                )}
              </span>
              <span
                className={`text-[10px] leading-tight tracking-tight whitespace-nowrap truncate max-w-full ${
                  isActive
                    ? "font-bold text-[var(--nav-active)]"
                    : "font-medium text-[var(--fg-muted)]"
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
