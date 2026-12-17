/**
 * Lightweight device performance tier & visibility-aware interval utilities.
 * Sets `data-perf="low" | "standard"` on <html> so CSS can automatically
 * disable expensive backdrop-blur, multi-layer shadows, and continuous
 * animations on entry-level devices or when reduced motion is preferred.
 */

export type PerformanceTier = "low" | "standard";

const PERF_STORAGE_KEY = "afh_perf_tier_override";

export function detectLowPowerDevice(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }

  try {
    const override = window.localStorage?.getItem(PERF_STORAGE_KEY);
    if (override === "low") return true;
    if (override === "standard") return false;
  } catch {}

  try {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return true;
    }
  } catch {}

  const cores = typeof navigator.hardwareConcurrency === "number" ? navigator.hardwareConcurrency : 8;
  const mem = typeof (navigator as any).deviceMemory === "number" ? (navigator as any).deviceMemory : 8;
  const saveData = Boolean((navigator as any).connection?.saveData);

  return cores <= 4 || mem <= 4 || saveData;
}

export function applyPerformanceTier(): PerformanceTier {
  const tier: PerformanceTier = detectLowPowerDevice() ? "low" : "standard";
  if (typeof document !== "undefined") {
    document.documentElement.dataset.perf = tier;
  }
  return tier;
}

let tierInitialized = false;

export function initPerformanceTier(): PerformanceTier {
  const tier = applyPerformanceTier();
  if (tierInitialized || typeof window === "undefined" || !window.matchMedia) {
    return tier;
  }
  tierInitialized = true;
  try {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const listener = () => {
      applyPerformanceTier();
    };
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", listener);
    }
  } catch {}
  return tier;
}

/**
 * Visibility-aware interval that skips ticks while `document.hidden` is true,
 * preventing background CPU/battery drain and redundant re-renders.
 */
export function createVisibilityAwareInterval(
  callback: () => void,
  intervalMs: number,
  options?: { runOnVisible?: boolean }
): () => void {
  if (typeof window === "undefined") return () => {};

  let lastRunAt = Date.now();
  const runIfVisible = () => {
    if (typeof document !== "undefined" && document.hidden) return;
    lastRunAt = Date.now();
    callback();
  };

  const timerId = window.setInterval(runIfVisible, intervalMs);

  const handleVisibility = () => {
    if (typeof document !== "undefined" && !document.hidden && options?.runOnVisible) {
      if (Date.now() - lastRunAt >= intervalMs) {
        runIfVisible();
      }
    }
  };

  if (typeof document !== "undefined" && options?.runOnVisible) {
    document.addEventListener("visibilitychange", handleVisibility);
  }

  return () => {
    window.clearInterval(timerId);
    if (typeof document !== "undefined" && options?.runOnVisible) {
      document.removeEventListener("visibilitychange", handleVisibility);
    }
  };
}
