import { useEffect, useRef, type RefObject } from "react";
import { hasOpenOverlay } from "../utils/backNavigation";
import { getPrimaryTabIndex, PRIMARY_MEMBER_TABS } from "../utils/navPreview";
import { prefetchRoute } from "../utils/routePrefetch";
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
 * Enables smooth horizontal left/right swipe switching between primary bottom-bar tabs,
 * with adjacent-tab prefetching and subtle tactile drag feedback, while skipping charts,
 * maps, carousels, rulers, sheets, inputs, and elements marked with `data-no-tab-swipe`.
 */
export function useTabSwipeNavigation({
  enabled,
  isAuthenticated,
  currentView,
  onNavigateTab,
}: UseTabSwipeNavigationOptions): RefObject<HTMLElement | null> {
  const containerRef = useRef<HTMLElement | null>(null);
  const startRef = useRef<{ x: number; y: number; time: number; lockedAxis?: "x" | "y" } | null>(null);

  useEffect(() => {
    const node = containerRef.current;
    if (!enabled || !isAuthenticated || !node) return;

    const currentIdx = getPrimaryTabIndex(currentView);
    if (currentIdx === -1) return;

    let clearTimer: number | null = null;
    const resetDragTransform = () => {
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
      const activeIdx = getPrimaryTabIndex(currentView);
      if (activeIdx > 0) prefetchRoute(PRIMARY_MEMBER_TABS[activeIdx - 1]);
      if (activeIdx >= 0 && activeIdx < PRIMARY_MEMBER_TABS.length - 1) {
        prefetchRoute(PRIMARY_MEMBER_TABS[activeIdx + 1]);
      }
      node.style.transition = "";
      startRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        time: Date.now(),
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const start = startRef.current;
      if (!start || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;

      if (!start.lockedAxis) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        start.lockedAxis = Math.abs(dx) > Math.abs(dy) * 1.25 ? "x" : "y";
      }

      if (start.lockedAxis !== "x") return;

      const activeIdx = getPrimaryTabIndex(currentView);
      const canGoLeft = activeIdx > 0;
      const canGoRight = activeIdx >= 0 && activeIdx < PRIMARY_MEMBER_TABS.length - 1;
      const allowed = (dx > 0 && canGoLeft) || (dx < 0 && canGoRight);
      const damped = Math.max(-28, Math.min(28, dx * (allowed ? 0.22 : 0.08)));
      node.style.transform = `translate3d(${damped}px, 0, 0)`;
    };

    const onTouchEnd = (e: TouchEvent) => {
      const start = startRef.current;
      startRef.current = null;
      if (node.style.transform) resetDragTransform();
      if (!start || e.changedTouches.length !== 1) return;
      if (hasOpenOverlay() || isWorkoutFocusActive() || isCameraActive()) return;

      const touch = e.changedTouches[0];
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      const dt = Date.now() - start.time;

      if (dt > 650) return;
      if (Math.abs(dx) < 56) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.35) return;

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
      if (node.style.transform) resetDragTransform();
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
  }, [enabled, isAuthenticated, currentView, onNavigateTab]);

  return containerRef;
}
