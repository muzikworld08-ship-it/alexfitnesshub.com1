export const MOBILE_BREAKPOINT_PX = 768;
export const TAWK_MOBILE_BOTTOM_OFFSET_CSS =
  "max(84px, calc(76px + env(safe-area-inset-bottom, 8px)))";
export const TAWK_MOBILE_BADGE_BOTTOM_OFFSET_CSS =
  "max(128px, calc(120px + env(safe-area-inset-bottom, 8px)))";
export const TAWK_MOBILE_RIGHT_OFFSET_CSS = "0px";
export const TAWK_MOBILE_BUBBLE_TRANSFORM = "translateX(60%)";
export const TAWK_MOBILE_BADGE_TRANSFORM = "translateX(55%)";
export const TAWK_MOBILE_TRANSITION =
  "transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.25s ease";
export const TAWK_LAUNCHER_MAX_DIMENSION_PX = 180;

export interface TawkSyncOptions {
  isMobileNavVisible: boolean;
  isChatMaximized?: boolean;
  isQuickSheetOpen?: boolean;
  isWorkoutActive?: boolean;
  viewportWidth?: number;
}

export function isTawkLauncherElement(
  el: HTMLElement,
  rect: { width: number; height: number },
  position: string
): "bubble" | "badge" | null {
  if (!el || position !== "fixed") return null;
  if (rect.width <= 0 || rect.height <= 0) return null;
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
  el.dataset.afhTawkOrigTransition = el.style.getPropertyValue("transition");
  el.dataset.afhTawkOrigTransitionPriority = el.style.getPropertyPriority("transition");
  el.dataset.afhTawkOrigOpacity = el.style.getPropertyValue("opacity");
  el.dataset.afhTawkOrigOpacityPriority = el.style.getPropertyPriority("opacity");
  el.dataset.afhTawkOrigPointerEvents = el.style.getPropertyValue("pointer-events");
  el.dataset.afhTawkOrigPointerEventsPriority = el.style.getPropertyPriority("pointer-events");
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
  restoreInlineProperty(
    el,
    "bottom",
    el.dataset.afhTawkOrigBottom,
    el.dataset.afhTawkOrigBottomPriority
  );
  restoreInlineProperty(
    el,
    "right",
    el.dataset.afhTawkOrigRight,
    el.dataset.afhTawkOrigRightPriority
  );
  restoreInlineProperty(
    el,
    "transform",
    el.dataset.afhTawkOrigTransform,
    el.dataset.afhTawkOrigTransformPriority
  );
  restoreInlineProperty(
    el,
    "transition",
    el.dataset.afhTawkOrigTransition,
    el.dataset.afhTawkOrigTransitionPriority
  );
  restoreInlineProperty(
    el,
    "opacity",
    el.dataset.afhTawkOrigOpacity,
    el.dataset.afhTawkOrigOpacityPriority
  );
  restoreInlineProperty(
    el,
    "pointer-events",
    el.dataset.afhTawkOrigPointerEvents,
    el.dataset.afhTawkOrigPointerEventsPriority
  );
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
    'iframe[title="chat widget"]',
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
  const shouldDockEdge =
    options.isMobileNavVisible &&
    !options.isChatMaximized &&
    viewportWidth < MOBILE_BREAKPOINT_PX;

  const candidates = findTawkCandidateElements(root);
  let adjustedCount = 0;

  for (const el of candidates) {
    const computed = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const kind = isTawkLauncherElement(el, rect, computed.position);

    if (!shouldDockEdge || !kind) {
      if (el.dataset.afhTawkAdjusted === "1" || el.dataset.afhTawkSaved === "1") {
        // When chat is maximized on mobile, smoothly slide out to 0px before restoring styles
        if (options.isChatMaximized && viewportWidth < MOBILE_BREAKPOINT_PX && kind) {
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

    if (el.style.getPropertyValue("transition") !== TAWK_MOBILE_TRANSITION) {
      el.style.setProperty("transition", TAWK_MOBILE_TRANSITION, "important");
    }

    const targetBottom =
      kind === "badge"
        ? TAWK_MOBILE_BADGE_BOTTOM_OFFSET_CSS
        : TAWK_MOBILE_BOTTOM_OFFSET_CSS;
    const minBottomPx = kind === "badge" ? 175 : 135;
    const currentBottomPx = parseFloat(computed.bottom);
    const needsBottomUpdate =
      el.dataset.afhTawkAdjusted !== "1" ||
      (!Number.isNaN(currentBottomPx) && currentBottomPx < minBottomPx);

    if (needsBottomUpdate && el.style.getPropertyValue("bottom") !== targetBottom) {
      el.style.setProperty("bottom", targetBottom, "important");
    }

    const currentRightPx = parseFloat(computed.right);
    const needsRightUpdate =
      el.dataset.afhTawkAdjusted !== "1" ||
      (!Number.isNaN(currentRightPx) && Math.abs(currentRightPx) > 2);

    if (needsRightUpdate && el.style.getPropertyValue("right") !== TAWK_MOBILE_RIGHT_OFFSET_CSS) {
      el.style.setProperty("right", TAWK_MOBILE_RIGHT_OFFSET_CSS, "important");
    }

    const targetTransform =
      kind === "badge"
        ? TAWK_MOBILE_BADGE_TRANSFORM
        : TAWK_MOBILE_BUBBLE_TRANSFORM;

    if (el.style.getPropertyValue("transform") !== targetTransform) {
      el.style.setProperty("transform", targetTransform, "important");
    }

    const shouldTemporarilyHide = Boolean(options.isQuickSheetOpen || options.isWorkoutActive);
    if (shouldTemporarilyHide) {
      if (el.style.getPropertyValue("opacity") !== "0") {
        el.style.setProperty("opacity", "0", "important");
      }
      if (el.style.getPropertyValue("pointer-events") !== "none") {
        el.style.setProperty("pointer-events", "none", "important");
      }
    } else if (el.dataset.afhTawkSheetHidden === "1") {
      restoreInlineProperty(
        el,
        "opacity",
        el.dataset.afhTawkOrigOpacity,
        el.dataset.afhTawkOrigOpacityPriority
      );
      restoreInlineProperty(
        el,
        "pointer-events",
        el.dataset.afhTawkOrigPointerEvents,
        el.dataset.afhTawkOrigPointerEventsPriority
      );
      delete el.dataset.afhTawkSheetHidden;
    }

    if (shouldTemporarilyHide) {
      el.dataset.afhTawkSheetHidden = "1";
    }

    el.dataset.afhTawkAdjusted = "1";
    adjustedCount += 1;
  }

  return adjustedCount;
}
