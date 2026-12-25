import { useEffect, useRef, type RefObject } from "react";
import { hasOpenOverlay } from "../utils/backNavigation";
import { getPrimaryTabIndex, PRIMARY_MEMBER_TABS } from "../utils/navPreview";
import { isCameraActive, isWorkoutFocusActive } from "../utils/workoutFocusSignal";

const OPT_OUT_SELECTOR = [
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

interface UseTabSwipeNavigationOptions {
  enabled: boolean;
  isAuthenticated: boolean;
  currentView: string;
  onNavigateTab: (targetView: string, direction: 1 | -1) => void;
}

/**
 * Enables horizontal left/right swipe switching between the 6 primary bottom-bar tabs
 * only when the new navigation preview is active, while skipping interactive charts,
 * maps, carousels, rulers, sheets, inputs, and elements marked with `data-no-tab-swipe`.
 */
export function useTabSwipeNavigation({
  enabled,
  isAuthenticated,
  currentView,
  onNavigateTab,
}: UseTabSwipeNavigationOptions): RefObject<HTMLElement | null> {
  const containerRef = useRef<HTMLElement | null>(null);
  const startRef = useRef<{ x: number; y: number; time: number } | null>(null);

  useEffect(() => {
    const node = containerRef.current;
    if (!enabled || !isAuthenticated || !node) return;

    const currentIdx = PRIMARY_MEMBER_TABS.indexOf(
      currentView as (typeof PRIMARY_MEMBER_TABS)[number]
    );
    // Only allow swipe directly on the 6 top-level tab screens (not nested push/detail pages).
    if (currentIdx === -1) return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        startRef.current = null;
        return;
      }
      if (hasOpenOverlay() || isWorkoutFocusActive() || isCameraActive()) {
        startRef.current = null;
        return;
      }
      const touch = e.touches[0];
      // Ignore Android/iOS OS edge back gestures (< 24px from screen edge)
      if (touch.clientX < 24 || touch.clientX > window.innerWidth - 24) {
        startRef.current = null;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && target.closest(OPT_OUT_SELECTOR)) {
        startRef.current = null;
        return;
      }
      if (isInsideHorizontalScroller(target, node)) {
        startRef.current = null;
        return;
      }
      startRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        time: Date.now(),
      };
    };

    const onTouchEnd = (e: TouchEvent) => {
      const start = startRef.current;
      startRef.current = null;
      if (!start || e.changedTouches.length !== 1) return;
      if (hasOpenOverlay() || isWorkoutFocusActive() || isCameraActive()) return;

      const touch = e.changedTouches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      const dt = Date.now() - start.time;

      // Require a clear, deliberate horizontal swipe
      if (dt > 600) return;
      if (Math.abs(dx) < 68) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.5) return;

      const activeIdx = getPrimaryTabIndex(currentView);
      if (activeIdx === -1) return;

      if (dx < 0 && activeIdx < PRIMARY_MEMBER_TABS.length - 1) {
        onNavigateTab(PRIMARY_MEMBER_TABS[activeIdx + 1], 1);
      } else if (dx > 0 && activeIdx > 0) {
        onNavigateTab(PRIMARY_MEMBER_TABS[activeIdx - 1], -1);
      }
    };

    const onTouchCancel = () => {
      startRef.current = null;
    };

    node.addEventListener("touchstart", onTouchStart, { passive: true });
    node.addEventListener("touchend", onTouchEnd, { passive: true });
    node.addEventListener("touchcancel", onTouchCancel, { passive: true });
    return () => {
      node.removeEventListener("touchstart", onTouchStart);
      node.removeEventListener("touchend", onTouchEnd);
      node.removeEventListener("touchcancel", onTouchCancel);
    };
  }, [enabled, isAuthenticated, currentView, onNavigateTab]);

  return containerRef;
}
