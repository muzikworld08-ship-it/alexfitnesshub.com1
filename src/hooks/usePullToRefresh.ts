import { useEffect, useRef, useState } from "react";

interface UsePullToRefreshOptions {
  enabled?: boolean;
  thresholdPx?: number;
  onRefresh: () => Promise<void> | void;
}

/**
 * Mobile-safe pull-to-refresh hook.
 * Only engages when scrolled cleanly to the top (window.scrollY <= 2) and pulling downward
 * smoothly past thresholdPx, avoiding conflicts with normal page scrolling, horizontal swipes,
 * or open modals/drawers.
 */
export function usePullToRefresh({
  enabled = true,
  thresholdPx = 78,
  onRefresh,
}: UsePullToRefreshOptions) {
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const startYRef = useRef<number | null>(null);
  const startXRef = useRef<number | null>(null);
  const isPullingRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      if (window.scrollY > 2) return;
      // Do not hijack touch when body scroll is locked (modal/drawer/loader open)
      if (document.body.style.overflow === "hidden") return;

      const touch = e.touches[0];
      startYRef.current = touch.clientY;
      startXRef.current = touch.clientX;
      isPullingRef.current = true;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!isPullingRef.current || startYRef.current === null || startXRef.current === null) {
        return;
      }
      if (window.scrollY > 2) {
        isPullingRef.current = false;
        setPullDistance(0);
        return;
      }
      const touch = e.touches[0];
      const deltaY = touch.clientY - startYRef.current;
      const deltaX = Math.abs(touch.clientX - startXRef.current);

      if (deltaY <= 0 || deltaX > Math.abs(deltaY)) {
        isPullingRef.current = false;
        setPullDistance(0);
        return;
      }

      const damped = Math.min(thresholdPx * 1.25, deltaY * 0.45);
      if (damped > 8) {
        setPullDistance(damped);
      }
    };

    const onTouchEnd = async () => {
      if (!isPullingRef.current) return;
      isPullingRef.current = false;
      startYRef.current = null;
      startXRef.current = null;

      setPullDistance((currentDist) => {
        if (currentDist >= thresholdPx * 0.72 && !isRefreshing) {
          setIsRefreshing(true);
          Promise.resolve(onRefreshRef.current())
            .catch(() => {})
            .finally(() => {
              window.setTimeout(() => {
                setIsRefreshing(false);
                setPullDistance(0);
              }, 450);
            });
          return thresholdPx * 0.65;
        }
        return 0;
      });
    };

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [enabled, thresholdPx, isRefreshing]);

  return { pullDistance, isRefreshing };
}
