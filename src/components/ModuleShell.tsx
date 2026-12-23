import React, { useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeft, type LucideIcon } from "lucide-react";
import { triggerAppBack } from "../utils/backNavigation";
import { triggerHaptic } from "../platform/nativeBridge";

export interface ModuleNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  route: string;
  badgeCount?: number;
  /** Optional elevated center action (used for "+" meal logging in Nutrition). */
  isPrimaryAction?: boolean;
}

export interface ModuleShellProps {
  /** Short module or page title shown in the centered header. */
  title: string;
  /** Optional concise subtitle beneath the header title. */
  subtitle?: string;
  /** Returns the user to the main AlexFitnessHub site. */
  onBackToMain: () => void;
  /** Accessible label for the back button. */
  backLabel?: string;
  /** Optional right-side header actions (icons/buttons). */
  headerRight?: React.ReactNode;
  /** Up to 5 bottom navigation items for this module. */
  navItems: ModuleNavItem[];
  /** Currently active bottom navigation item id. */
  activeId: string;
  /** Called when the user selects a bottom navigation item. */
  onNavigate: (item: ModuleNavItem) => void;
  /** Displays a theme-aware skeleton state while page data loads. */
  loading?: boolean;
  /** Optional custom skeleton matching the active sub-page. */
  skeleton?: React.ReactNode;
  /** Key identifying the active sub-page for slide transitions. */
  transitionKey?: string;
  /** 1 for forward slide, -1 for backward slide. */
  direction?: number;
  /** Optional override to hide the module bottom menu (e.g., full-screen exercise view). */
  hideBottomNav?: boolean;
  /** Optional lock to prevent outer vertical scrolling (e.g., single-screen exercise player). */
  lockViewportScroll?: boolean;
  /** Page body content. */
  children: React.ReactNode;
}

/**
 * Push or replace a module sub-page URL without leaving the SPA.
 * Ensures refreshes stay on the exact module page and browser/device back works.
 */
export function syncModuleRouteUrl(
  routePath: string,
  stateMeta?: Record<string, unknown>,
  replace = false
): void {
  if (typeof window === "undefined" || !window.history) return;
  const normalized = routePath.startsWith("/") ? routePath : `/${routePath}`;
  if (window.location.pathname === normalized && !replace) return;
  const nextState = {
    ...(window.history.state || {}),
    ...(stateMeta || {}),
    afhModuleRoute: normalized
  };
  try {
    if (replace) {
      window.history.replaceState(nextState, "", normalized);
    } else {
      window.history.pushState(nextState, "", normalized);
    }
  } catch {
    // Ignore history API restrictions in embedded sandboxes
  }
}

export function ModuleShellSkeleton() {
  return (
    <div
      className="px-3.5 sm:px-5 py-4 space-y-3 max-w-3xl mx-auto w-full"
      role="status"
      aria-label="Loading page"
    >
      <div className="h-28 rounded-2xl bg-[var(--surface)] border border-[var(--line)] animate-pulse" />
      <div className="grid grid-cols-3 gap-2.5">
        <div className="h-20 rounded-2xl bg-[var(--surface)] border border-[var(--line)] animate-pulse" />
        <div className="h-20 rounded-2xl bg-[var(--surface)] border border-[var(--line)] animate-pulse" />
        <div className="h-20 rounded-2xl bg-[var(--surface)] border border-[var(--line)] animate-pulse" />
      </div>
      <div className="h-16 rounded-2xl bg-[var(--surface)] border border-[var(--line)] animate-pulse" />
      <div className="h-16 rounded-2xl bg-[var(--surface)] border border-[var(--line)] animate-pulse" />
      <div className="h-16 rounded-2xl bg-[var(--surface)] border border-[var(--line)] animate-pulse" />
    </div>
  );
}

/**
 * Shared full-page frame used by Workouts, Cardio, and Nutrition modules.
 * Owns one single safe-area header and one single safe-area bottom menu (max 5 items)
 * using theme tokens only so light and dark modes have identical height and contrast.
 */
export default function ModuleShell({
  title,
  subtitle,
  onBackToMain,
  backLabel = "Back to main site",
  headerRight,
  navItems,
  activeId,
  onNavigate,
  loading = false,
  skeleton,
  transitionKey,
  direction = 1,
  hideBottomNav = false,
  lockViewportScroll = false,
  children
}: ModuleShellProps) {
  const prefersReducedMotion = useReducedMotion();
  const visibleItems = navItems.slice(0, 5);
  const gridColsClass =
    visibleItems.length === 4
      ? "grid-cols-4"
      : visibleItems.length === 3
        ? "grid-cols-3"
        : visibleItems.length === 2
          ? "grid-cols-2"
          : "grid-cols-5";

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.dataset.afhModuleShell = "true";
    return () => {
      delete document.body.dataset.afhModuleShell;
    };
  }, []);

  const contentKey = transitionKey || activeId;

  const slideVariants = prefersReducedMotion
    ? {
        enter: { opacity: 0 },
        center: { opacity: 1 },
        exit: { opacity: 0 }
      }
    : {
        enter: (dir: number) => ({ x: dir >= 0 ? 28 : -28, opacity: 0 }),
        center: { x: 0, opacity: 1 },
        exit: (dir: number) => ({ x: dir >= 0 ? -20 : 20, opacity: 0 })
      };

  const handleBackClick = () => {
    void triggerHaptic("light");
    if (onBackToMain) {
      onBackToMain();
    } else {
      triggerAppBack();
    }
  };

  return (
    <div
      data-module-shell="true"
      className={`w-full bg-[var(--background)] text-[var(--fg)] flex flex-col overflow-x-clip ${
        lockViewportScroll ? "h-[100dvh] overflow-hidden" : "min-h-[100dvh]"
      }`}
    >
      {/* Single Fixed Module Header (identical height in light and dark modes) */}
      <header
        className="afh-module-header fixed top-0 inset-x-0 z-40 flex flex-col justify-end bg-[var(--header)] text-white border-b border-black/15 shadow-sm"
        style={{
          paddingTop: "var(--safe-top, env(safe-area-inset-top, 0px))",
          height: "calc(var(--header-h, 3.75rem) + var(--safe-top, env(safe-area-inset-top, 0px)))"
        }}
      >
        <div className="w-full max-w-5xl mx-auto px-3 sm:px-5 h-[var(--header-h,3.75rem)] flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={handleBackClick}
              aria-label={backLabel}
              className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-full bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white transition-transform active:scale-95 shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="text-[18px] sm:text-[20px] font-bold tracking-tight text-white truncate leading-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="text-[11px] font-medium text-white/85 truncate leading-tight">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {headerRight && (
            <div className="shrink-0 flex items-center gap-1.5 sm:gap-2">
              {headerRight}
            </div>
          )}
        </div>
      </header>

      {/* Main Module Viewport */}
      <main
        className={`w-full flex-1 min-w-0 flex flex-col ${
          lockViewportScroll ? "overflow-hidden" : ""
        }`}
        style={{
          paddingTop:
            "calc(var(--header-h, 3.75rem) + var(--safe-top, env(safe-area-inset-top, 0px)))",
          paddingBottom: hideBottomNav
            ? "var(--safe-bottom, env(safe-area-inset-bottom, 0px))"
            : "calc(var(--nav-h, 3.75rem) + var(--safe-bottom, env(safe-area-inset-bottom, 0px)) + 0.75rem)"
        }}
      >
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div
            key={loading ? `loading-${contentKey}` : contentKey}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{
              duration: prefersReducedMotion ? 0.01 : 0.18,
              ease: [0.22, 1, 0.36, 1]
            }}
            className={`w-full flex-1 min-w-0 flex flex-col ${
              lockViewportScroll ? "h-full overflow-hidden" : ""
            }`}
          >
            {loading ? skeleton || <ModuleShellSkeleton /> : children}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Single Fixed Module Bottom Navigation (max 5 items) */}
      {!hideBottomNav && visibleItems.length > 0 && (
        <nav
          aria-label={`${title} navigation`}
          className="afh-module-nav fixed inset-x-0 bottom-0 z-40 bg-[var(--nav)] border-t border-[var(--line)] shadow-[0_-4px_18px_rgba(0,0,0,0.08)]"
          style={{
            paddingBottom: "var(--safe-bottom, env(safe-area-inset-bottom, 0px))"
          }}
        >
          <div
            className={`max-w-lg mx-auto h-[var(--nav-h,3.75rem)] px-1 grid ${gridColsClass} items-center`}
          >
            {visibleItems.map((item) => {
              const IconComp = item.icon;
              const isActive = item.id === activeId;

              if (item.isPrimaryAction) {
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-center h-full"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        void triggerHaptic("medium");
                        onNavigate(item);
                      }}
                      aria-label={item.label}
                      className="w-12 h-12 -mt-4 rounded-full bg-[var(--primary)] text-white shadow-lg border-4 border-[var(--nav)] flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                    >
                      <IconComp className="w-6 h-6 stroke-[2.5]" />
                    </button>
                  </div>
                );
              }

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    void triggerHaptic("light");
                    onNavigate(item);
                  }}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative min-w-0 min-h-[48px] px-1 flex flex-col items-center justify-center gap-1 rounded-xl transition-colors active:scale-95 cursor-pointer ${
                    isActive ? "bg-[var(--nav-active)]/10" : ""
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 inset-x-2.5 h-[2px] rounded-full bg-[var(--nav-active)]"
                    />
                  )}
                  <span className="relative inline-flex items-center justify-center">
                    <IconComp
                      className={`w-[20px] h-[20px] shrink-0 transition-colors ${
                        isActive ? "text-[var(--nav-active)]" : "text-[var(--fg-muted)]"
                      }`}
                    />
                    {typeof item.badgeCount === "number" && item.badgeCount > 0 && (
                      <span className="absolute -top-1.5 -right-2 min-w-[14px] h-[14px] px-1 rounded-full bg-[var(--primary)] text-white text-[9px] font-bold leading-none tabular-nums flex items-center justify-center">
                        {item.badgeCount > 9 ? "9+" : item.badgeCount}
                      </span>
                    )}
                  </span>
                  <span
                    className={`text-[10px] leading-none tracking-tight truncate max-w-full ${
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
      )}
    </div>
  );
}
