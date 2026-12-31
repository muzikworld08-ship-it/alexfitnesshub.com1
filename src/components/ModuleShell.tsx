import React, { useEffect, useMemo, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronLeft, type LucideIcon } from "lucide-react";
import { hasOpenOverlay, triggerAppBack } from "../utils/backNavigation";
import { triggerHaptic } from "../platform/nativeBridge";
import { isCameraActive, isWorkoutFocusActive } from "../utils/workoutFocusSignal";

export interface ModuleNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  route: string;
  badgeCount?: number;
  /** Optional elevated center action (legacy prop preserved for type compatibility). */
  isPrimaryAction?: boolean;
}

export interface ModuleShellProps {
  /** Short module or page title shown in the centered header. */
  title: string;
  /** Optional concise subtitle beneath the header title. */
  subtitle?: string;
  /** Returns the user to the main AlexFitnessHub site or steps back within the module. */
  onBackToMain: () => void;
  /** Accessible label for the back button. */
  backLabel?: string;
  /** Optional right-side header actions (icons/buttons). */
  headerRight?: React.ReactNode;
  /** Up to 5 top section navigation items for this module. */
  navItems: ModuleNavItem[];
  /** Currently active section navigation item id. */
  activeId: string;
  /** Called when the user selects a section navigation item. */
  onNavigate: (item: ModuleNavItem) => void;
  /** Displays a theme-aware skeleton state while page data loads. */
  loading?: boolean;
  /** Optional custom skeleton matching the active sub-page. */
  skeleton?: React.ReactNode;
  /** Key identifying the active sub-page for slide transitions. */
  transitionKey?: string;
  /** 1 for forward slide, -1 for backward slide. */
  direction?: number;
  /** Optional override to hide chrome during full-screen modes (camera, live tracker, exercise focus). */
  hideBottomNav?: boolean;
  /** Optional override to hide only the top section tab bar. */
  hideTopTabs?: boolean;
  /** Optional lock to prevent outer vertical scrolling (e.g., single-screen exercise player). */
  lockViewportScroll?: boolean;
  /** Page body content. */
  children: React.ReactNode;
}

const SWIPE_OPT_OUT_SELECTOR = [
  "[data-no-tab-swipe]",
  "[data-no-swipe]",
  ".leaflet-container",
  ".recharts-wrapper",
  "input",
  "textarea",
  "select",
  "canvas",
  "[role='dialog']",
  "[role='slider']",
  "[contenteditable='true']",
].join(",");

function isInsideHorizontalScroller(target: HTMLElement | null, root: HTMLElement | null): boolean {
  let el: HTMLElement | null = target;
  while (el && el !== root && el !== document.body) {
    const style = window.getComputedStyle(el);
    const overflowX = style.overflowX;
    if (
      (overflowX === "auto" || overflowX === "scroll") &&
      el.scrollWidth > el.clientWidth + 4
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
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
 * Owns one safe-area header + pinned equal-width top section bar (never horizontally/vertically scrollable),
 * supports horizontal swipe between section tabs, and yields the bottom bar to MobileBottomNav.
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
  hideTopTabs = false,
  lockViewportScroll = false,
  children
}: ModuleShellProps) {
  const prefersReducedMotion = useReducedMotion();
  const visibleItems = useMemo(
    () => navItems.filter((item) => item.id !== "main-home" && item.id !== "add").slice(0, 5),
    [navItems]
  );
  const showTopTabs = !hideBottomNav && !hideTopTabs && visibleItems.length > 0;
  const swipeMainRef = useRef<HTMLElement | null>(null);

  const gridColsClass =
    visibleItems.length === 4
      ? "grid-cols-4"
      : visibleItems.length === 3
        ? "grid-cols-3"
        : visibleItems.length === 2
          ? "grid-cols-2"
          : visibleItems.length === 1
            ? "grid-cols-1"
            : "grid-cols-5";

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.dataset.afhModuleShell = "true";
    return () => {
      delete document.body.dataset.afhModuleShell;
    };
  }, []);

  // Horizontal swipe gesture between section tabs inside the top tab bar
  useEffect(() => {
    const node = swipeMainRef.current;
    if (!node || !showTopTabs || visibleItems.length < 2) return;

    let startState: { x: number; y: number; time: number; lockedAxis?: "x" | "y" } | null = null;
    let clearTimer: number | null = null;

    const resetTransform = () => {
      node.style.transition = "transform 160ms cubic-bezier(0.22, 1, 0.36, 1)";
      node.style.transform = "";
      if (clearTimer) window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => {
        if (node) {
          node.style.transition = "";
          node.style.transform = "";
        }
      }, 175);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        startState = null;
        return;
      }
      if (hasOpenOverlay() || isWorkoutFocusActive() || isCameraActive()) {
        startState = null;
        return;
      }
      const touch = e.touches[0];
      if (touch.clientX < 24 || touch.clientX > window.innerWidth - 24) {
        startState = null;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && target.closest(SWIPE_OPT_OUT_SELECTOR)) {
        startState = null;
        return;
      }
      if (isInsideHorizontalScroller(target, node)) {
        startState = null;
        return;
      }
      node.style.transition = "";
      startState = { x: touch.clientX, y: touch.clientY, time: Date.now() };
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!startState || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - startState.x;
      const dy = touch.clientY - startState.y;

      if (!startState.lockedAxis) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        startState.lockedAxis = Math.abs(dx) > Math.abs(dy) * 1.25 ? "x" : "y";
      }
      if (startState.lockedAxis !== "x") return;

      const currentIdx = visibleItems.findIndex((it) => it.id === activeId);
      const canGoPrev = dx > 0 && currentIdx > 0;
      const canGoNext = dx < 0 && currentIdx >= 0 && currentIdx < visibleItems.length - 1;
      if (canGoPrev || canGoNext) {
        // Prevent primary tab swipe from also shifting while switching section tabs
        e.stopPropagation();
        const damped = Math.max(-24, Math.min(24, dx * 0.22));
        node.style.transform = `translate3d(${damped}px, 0, 0)`;
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const s = startState;
      startState = null;
      if (node.style.transform) resetTransform();
      if (!s || e.changedTouches.length !== 1) return;
      if (hasOpenOverlay() || isWorkoutFocusActive() || isCameraActive()) return;

      const touch = e.changedTouches[0];
      const dx = touch.clientX - s.x;
      const dy = touch.clientY - s.y;
      const dt = Date.now() - s.time;
      if (dt > 650 || Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.35) return;

      const currentIdx = visibleItems.findIndex((it) => it.id === activeId);
      if (currentIdx === -1) return;

      if (dx < 0 && currentIdx < visibleItems.length - 1) {
        e.stopPropagation();
        void triggerHaptic("light");
        onNavigate(visibleItems[currentIdx + 1]);
      } else if (dx > 0 && currentIdx > 0) {
        e.stopPropagation();
        void triggerHaptic("light");
        onNavigate(visibleItems[currentIdx - 1]);
      }
    };

    const onTouchCancel = () => {
      startState = null;
      if (node.style.transform) resetTransform();
    };

    node.addEventListener("touchstart", onTouchStart, { passive: true });
    node.addEventListener("touchmove", onTouchMove, { passive: true });
    node.addEventListener("touchend", onTouchEnd, { passive: true });
    node.addEventListener("touchcancel", onTouchCancel, { passive: true });
    return () => {
      if (clearTimer) window.clearTimeout(clearTimer);
      node.style.transform = "";
      node.style.transition = "";
      node.removeEventListener("touchstart", onTouchStart);
      node.removeEventListener("touchmove", onTouchMove);
      node.removeEventListener("touchend", onTouchEnd);
      node.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [activeId, onNavigate, showTopTabs, visibleItems]);

  const contentKey = transitionKey || activeId;

  const slideVariants = prefersReducedMotion
    ? {
        enter: { opacity: 0 },
        center: { opacity: 1, transitionEnd: { transform: "none" } },
        exit: { opacity: 0 }
      }
    : {
        enter: (dir: number) => ({ x: dir >= 0 ? 28 : -28, opacity: 0 }),
        center: { x: 0, opacity: 1, transitionEnd: { transform: "none" } },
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
      className={`w-full bg-[var(--background)] text-[var(--fg)] flex flex-col overflow-x-clip select-none ${
        lockViewportScroll ? "h-[100dvh] overflow-hidden" : "min-h-[100dvh]"
      }`}
    >
      {/* Single Fixed Module Header */}
      <header
        className="afh-module-header fixed top-0 inset-x-0 z-40 flex flex-col justify-end bg-[var(--header)] text-white border-b border-black/15 shadow-sm"
        style={{
          paddingTop: "var(--safe-top, env(safe-area-inset-top, 0px))",
          height: "calc(var(--header-h, 3.75rem) + var(--safe-top, env(safe-area-inset-top, 0px)))"
        }}
      >
        <div className="w-full max-w-5xl mx-auto px-2.5 sm:px-5 h-[var(--header-h,3.75rem)] flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={handleBackClick}
              aria-label={backLabel}
              className="w-9 h-9 sm:w-10 sm:h-10 min-w-[36px] min-h-[36px] rounded-full bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white transition-transform active:scale-95 shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="text-[16px] sm:text-[20px] font-bold tracking-tight text-white truncate leading-tight">
                {title}
              </h1>
              {subtitle && (
                <p className="text-[10.5px] sm:text-[11px] font-medium text-white/85 truncate leading-tight">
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

      {/* Pinned Top Section Tab Bar (equal-width columns, fits 320px with zero scrolling) */}
      {showTopTabs && (
        <nav
          aria-label={`${title} sections`}
          data-no-tab-swipe="true"
          className="fixed inset-x-0 z-30 bg-[var(--nav)] border-b border-[var(--line)] shadow-xs overflow-hidden overscroll-none"
          style={{
            top: "calc(var(--header-h, 3.75rem) + var(--safe-top, env(safe-area-inset-top, 0px)))"
          }}
        >
          <div
            className={`w-full max-w-5xl mx-auto px-1 sm:px-4 h-[var(--section-tabs-h,2.75rem)] grid ${gridColsClass} items-stretch overflow-hidden`}
          >
            {visibleItems.map((item) => {
              const IconComp = item.icon;
              const isActive = item.id === activeId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    void triggerHaptic("light");
                    onNavigate(item);
                  }}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative w-full min-w-0 h-full px-1 flex items-center justify-center gap-1 sm:gap-1.5 overflow-hidden transition-colors active:scale-95 cursor-pointer ${
                    isActive
                      ? "text-[var(--nav-active)] bg-[var(--nav-active)]/8"
                      : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  }`}
                >
                  <IconComp
                    className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 ${
                      isActive ? "text-[var(--nav-active)]" : "text-[var(--fg-muted)]"
                    }`}
                  />
                  <span
                    className={`text-[10px] sm:text-xs leading-none tracking-tight whitespace-nowrap truncate ${
                      isActive ? "font-bold" : "font-medium"
                    }`}
                  >
                    {item.label}
                  </span>
                  {typeof item.badgeCount === "number" && item.badgeCount > 0 && (
                    <span className="px-1 min-w-[14px] h-[14px] rounded-full bg-[var(--primary)] text-white text-[9px] font-bold leading-none tabular-nums flex items-center justify-center shrink-0">
                      {item.badgeCount > 9 ? "9+" : item.badgeCount}
                    </span>
                  )}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 inset-x-2 h-[2.5px] rounded-t-full bg-[var(--nav-active)]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Main Module Viewport */}
      <main
        ref={swipeMainRef}
        className={`w-full flex-1 min-w-0 flex flex-col ${
          lockViewportScroll ? "overflow-hidden" : ""
        }`}
        style={{
          paddingTop: showTopTabs
            ? "calc(var(--header-h, 3.75rem) + var(--section-tabs-h, 2.75rem) + var(--safe-top, env(safe-area-inset-top, 0px)))"
            : "calc(var(--header-h, 3.75rem) + var(--safe-top, env(safe-area-inset-top, 0px)))",
          paddingBottom: hideBottomNav
            ? "var(--safe-bottom, env(safe-area-inset-bottom, 0px))"
            : "calc(var(--nav-h, 3.75rem) + var(--safe-bottom, env(safe-area-inset-bottom, 0px)) + 1.25rem)"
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
              duration: prefersReducedMotion ? 0.01 : 0.16,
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
    </div>
  );
}
