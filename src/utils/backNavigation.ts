export interface OverlayBackEntry {
  id: string;
  dismiss: () => boolean;
}

const overlayStack: OverlayBackEntry[] = [];

export const HARDWARE_BACK_EVENT = "afh:hardware-back";
export const REQUEST_BACK_EVENT = "afh:request-back";

let pendingReplaceMode: { replace: boolean; direction: 1 | -1 } | null = null;

export function registerOverlayBackHandler(
  id: string,
  dismiss: () => boolean
): () => void {
  const existingIdx = overlayStack.findIndex((item) => item.id === id);
  if (existingIdx !== -1) {
    overlayStack.splice(existingIdx, 1);
  }
  const entry: OverlayBackEntry = { id, dismiss };
  overlayStack.push(entry);

  return () => {
    const idx = overlayStack.indexOf(entry);
    if (idx !== -1) {
      overlayStack.splice(idx, 1);
    }
  };
}

export function dismissTopOverlay(): boolean {
  for (let i = overlayStack.length - 1; i >= 0; i -= 1) {
    const entry = overlayStack[i];
    try {
      if (entry.dismiss()) {
        return true;
      }
    } catch {
      // Continue checking lower overlays
    }
  }
  return false;
}

export function hasOpenOverlay(): boolean {
  return overlayStack.length > 0;
}

export function triggerAppBack(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(REQUEST_BACK_EVENT));
}

export function markNextNavigationReplace(direction: 1 | -1 = 1): void {
  pendingReplaceMode = { replace: true, direction };
}

export function consumeNextNavigationReplace(): { replace: boolean; direction: 1 | -1 } | null {
  const val = pendingReplaceMode;
  pendingReplaceMode = null;
  return val;
}
