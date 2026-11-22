/**
 * iOS Safari, iPadOS WebKit & Standalone PWA Compatibility Helpers
 */

export function isIOSDevice(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  try {
    const ua = navigator.userAgent.toLowerCase();
    const isClassicIOS = /iphone|ipad|ipod/.test(ua);
    const isIPadOS = navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1;
    return (isClassicIOS || isIPadOS) && !(window as unknown as { MSStream?: boolean }).MSStream;
  } catch {
    return false;
  }
}

export function isStandalonePWA(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: minimal-ui)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
      (typeof document !== "undefined" && document.referrer.startsWith("android-app://"))
    );
  } catch {
    return false;
  }
}

export function isInCrossOriginFrame(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function safeStorageGet(key: string): string | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

export function safeStorageSet(key: string, value: string): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota or Safari Private Browsing restrictions
  }
}

export function safeStorageRemove(key: string): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}

/**
 * Safely scrolls to the top without passing `behavior: "instant"`, which throws
 * a TypeError on iOS Safari < 15.4.
 */
export function safeScrollToTop(): void {
  if (typeof window === "undefined") return;
  try {
    window.scrollTo(0, 0);
    if (typeof document !== "undefined") {
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
    }
  } catch {
    // Ignore
  }
}

/**
 * Safely copies text on iOS Safari (falls back to hidden textarea selection if Clipboard API is restricted)
 */
export async function safeCopyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for non-HTTPS or iOS WebKit gesture constraints
    }
  }
  if (typeof document === "undefined") return false;
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "-9999px";
    textarea.style.fontSize = "16px";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
