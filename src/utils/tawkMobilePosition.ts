export const MOBILE_BREAKPOINT_PX = 768;
export const TAWK_MOBILE_BOTTOM_OFFSET_CSS =
  "calc(env(safe-area-inset-bottom, 0px) + 84px)";
export const TAWK_MOBILE_BADGE_BOTTOM_OFFSET_CSS =
  "calc(env(safe-area-inset-bottom, 0px) + 124px)";
export const TAWK_MOBILE_RIGHT_OFFSET_CSS = "12px";
export const TAWK_MOBILE_BUBBLE_TRANSFORM = "scale(0.75)";
export const TAWK_MOBILE_BADGE_TRANSFORM = "scale(0.85)";
export const TAWK_MOBILE_TRANSITION =
  "transform 0.25s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease";
export const TAWK_LAUNCHER_MAX_DIMENSION_PX = 180;

export interface TawkSyncOptions {
  isMobileNavVisible: boolean;
  isChatMaximized?: boolean;
  isQuickSheetOpen?: boolean;
  isWorkoutActive?: boolean;
  isHiddenScreen?: boolean;
  viewportWidth?: number;
}

export function isTawkLauncherElement(
  el: HTMLElement,
  rect: { width: number; height: number },
  position: string
): "bubble" | "badge" | "popup" | null {
  if (!el || position !== "fixed") return null;
  if (rect.width <= 0 || rect.height <= 0) return null;

  // Detect Tawk attention / "Hi! How can we help?" greeting popup bubbles so they don't overlap content
  if (
    rect.width > 120 &&
    rect.width <= 360 &&
    rect.height > 20 &&
    rect.height <= 145
  ) {
    return "popup";
  }

  if (
    rect.width > TAWK_LAUNCHER_MAX_DIMENSION_PX ||
    rect.height > TAWK_LAUNCHER_MAX_DIMENSION_PX
  ) {
    return null;
  }
  if (rect.width < 36 && rect.height < 36) {
    return "badge";
  }
  return "bubble";
}

function saveOriginalInlineStyles(el: HTMLElement): void {
  if (el.dataset.afhTawkSaved === "1") return;
  el.dataset.afhTawkSaved = "1";
  el.dataset.afhTawkOrigBottom = el.style.getPropertyValue("bottom");
  el.dataset.afhTawkOrigBottomPriority = el.style.getPropertyPriority("bottom");
  el.dataset.afhTawkOrigRight = el.style.getPropertyValue("right");
  el.dataset.afhTawkOrigRightPriority = el.style.getPropertyPriority("right");
  el.dataset.afhTawkOrigTransform = el.style.getPropertyValue("transform");
  el.dataset.afhTawkOrigTransformPriority = el.style.getPropertyPriority("transform");
  el.dataset.afhTawkOrigTransformOrigin = el.style.getPropertyValue("transform-origin");
  el.dataset.afhTawkOrigTransformOriginPriority = el.style.getPropertyPriority("transform-origin");
  el.dataset.afhTawkOrigTransition = el.style.getPropertyValue("transition");
  el.dataset.afhTawkOrigTransitionPriority = el.style.getPropertyPriority("transition");
  el.dataset.afhTawkOrigOpacity = el.style.getPropertyValue("opacity");
  el.dataset.afhTawkOrigOpacityPriority = el.style.getPropertyPriority("opacity");
  el.dataset.afhTawkOrigPointerEvents = el.style.getPropertyValue("pointer-events");
  el.dataset.afhTawkOrigPointerEventsPriority = el.style.getPropertyPriority("pointer-events");
  el.dataset.afhTawkOrigVisibility = el.style.getPropertyValue("visibility");
  el.dataset.afhTawkOrigVisibilityPriority = el.style.getPropertyPriority("visibility");
}

function restoreInlineProperty(
  el: HTMLElement,
  prop: string,
  value: string | undefined,
  priority: string | undefined
): void {
  if (value) {
    el.style.setProperty(prop, value, priority || "");
  } else {
    el.style.removeProperty(prop);
  }
}

export function restoreTawkElementStyles(el: HTMLElement): void {
  if (el.dataset.afhTawkSaved !== "1") return;
  restoreInlineProperty(el, "bottom", el.dataset.afhTawkOrigBottom, el.dataset.afhTawkOrigBottomPriority);
  restoreInlineProperty(el, "right", el.dataset.afhTawkOrigRight, el.dataset.afhTawkOrigRightPriority);
  restoreInlineProperty(el, "transform", el.dataset.afhTawkOrigTransform, el.dataset.afhTawkOrigTransformPriority);
  restoreInlineProperty(
    el,
    "transform-origin",
    el.dataset.afhTawkOrigTransformOrigin,
    el.dataset.afhTawkOrigTransformOriginPriority
  );
  restoreInlineProperty(el, "transition", el.dataset.afhTawkOrigTransition, el.dataset.afhTawkOrigTransitionPriority);
  restoreInlineProperty(el, "opacity", el.dataset.afhTawkOrigOpacity, el.dataset.afhTawkOrigOpacityPriority);
  restoreInlineProperty(
    el,
    "pointer-events",
    el.dataset.afhTawkOrigPointerEvents,
    el.dataset.afhTawkOrigPointerEventsPriority
  );
  restoreInlineProperty(el, "visibility", el.dataset.afhTawkOrigVisibility, el.dataset.afhTawkOrigVisibilityPriority);
  delete el.dataset.afhTawkSaved;
  delete el.dataset.afhTawkAdjusted;
  delete el.dataset.afhTawkSheetHidden;
}

export function findTawkCandidateElements(root: Document = document): HTMLElement[] {
  const candidates = new Set<HTMLElement>();
  const selectors = [
    ".widget-visible",
    ".widget-visible iframe",
    ".widget-visible > div",
    ".tawk-min-container",
    ".tawk-bubble-container",
    'iframe[title="chat widget"]',
    'iframe[title*="bubble" i]',
    'iframe[src*="tawk.to"]'
  ];

  for (const selector of selectors) {
    try {
      const nodes = root.querySelectorAll(selector);
      nodes.forEach((node) => {
        if (node instanceof HTMLElement) {
          candidates.add(node);
        }
      });
    } catch {
      // Ignore selector edge errors
    }
  }

  return Array.from(candidates);
}

export function syncTawkMobileLauncherPosition(
  options: TawkSyncOptions,
  root: Document = document
): number {
  if (typeof window === "undefined" || !root?.body) return 0;

  const viewportWidth = options.viewportWidth ?? window.innerWidth;
  const shouldHideWidget = Boolean(
    options.isQuickSheetOpen || options.isWorkoutActive || options.isHiddenScreen
  );
  const shouldDockAboveNav =
    !options.isChatMaximized &&
    (options.isMobileNavVisible || viewportWidth < MOBILE_BREAKPOINT_PX);

  const candidates = findTawkCandidateElements(root);
  let adjustedCount = 0;

  for (const el of candidates) {
    const computed = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const kind = isTawkLauncherElement(el, rect, computed.position);

    if (!kind) {
      if (el.dataset.afhTawkAdjusted === "1" || el.dataset.afhTawkSaved === "1") {
        if (options.isChatMaximized && viewportWidth < MOBILE_BREAKPOINT_PX) {
          el.style.setProperty("transition", TAWK_MOBILE_TRANSITION, "important");
          el.style.setProperty("transform", "translateX(0px)", "important");
          delete el.dataset.afhTawkAdjusted;
        } else {
          restoreTawkElementStyles(el);
        }
      }
      continue;
    }

    saveOriginalInlineStyles(el);

    if (kind === "popup") {
      // Prevent Tawk greeting popup ("Hi! How can we help?") from overlapping page content
      el.style.setProperty("opacity", "0", "important");
      el.style.setProperty("pointer-events", "none", "important");
      el.style.setProperty("visibility", "hidden", "important");
      el.dataset.afhTawkAdjusted = "1";
      adjustedCount += 1;
      continue;
    }

    if (!shouldDockAboveNav && !shouldHideWidget) {
      restoreTawkElementStyles(el);
      continue;
    }

    if (el.style.getPropertyValue("transition") !== TAWK_MOBILE_TRANSITION) {
      el.style.setProperty("transition", TAWK_MOBILE_TRANSITION, "important");
    }

    if (viewportWidth < MOBILE_BREAKPOINT_PX) {
      const targetBottom =
        kind === "badge"
          ? TAWK_MOBILE_BADGE_BOTTOM_OFFSET_CSS
          : TAWK_MOBILE_BOTTOM_OFFSET_CSS;

      if (el.style.getPropertyValue("bottom") !== targetBottom) {
        el.style.setProperty("bottom", targetBottom, "important");
      }

      if (el.style.getPropertyValue("right") !== TAWK_MOBILE_RIGHT_OFFSET_CSS) {
        el.style.setProperty("right", TAWK_MOBILE_RIGHT_OFFSET_CSS, "important");
      }

      const targetTransform =
        kind === "badge"
          ? TAWK_MOBILE_BADGE_TRANSFORM
          : TAWK_MOBILE_BUBBLE_TRANSFORM;

      el.style.setProperty("transform-origin", "bottom right", "important");
      if (el.style.getPropertyValue("transform") !== targetTransform) {
        el.style.setProperty("transform", targetTransform, "important");
      }
    }

    if (shouldHideWidget) {
      el.style.setProperty("opacity", "0", "important");
      el.style.setProperty("pointer-events", "none", "important");
      el.style.setProperty("visibility", "hidden", "important");
      el.dataset.afhTawkSheetHidden = "1";
    } else if (el.dataset.afhTawkSheetHidden === "1") {
      restoreInlineProperty(el, "opacity", el.dataset.afhTawkOrigOpacity, el.dataset.afhTawkOrigOpacityPriority);
      restoreInlineProperty(
        el,
        "pointer-events",
        el.dataset.afhTawkOrigPointerEvents,
        el.dataset.afhTawkOrigPointerEventsPriority
      );
      restoreInlineProperty(
        el,
        "visibility",
        el.dataset.afhTawkOrigVisibility,
        el.dataset.afhTawkOrigVisibilityPriority
      );
      delete el.dataset.afhTawkSheetHidden;
    }

    el.dataset.afhTawkAdjusted = "1";
    adjustedCount += 1;
  }

  return adjustedCount;
}
