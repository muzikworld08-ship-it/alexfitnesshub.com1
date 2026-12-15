/**
 * High-Performance Client-Side Image & GIF Cache Engine
 * Provides instant sync cache checks, preloading, and prevents flickering or layout shifts.
 */

// In-memory set of loaded image URLs
const LOADED_IMAGE_URLS = new Set<string>();

// Preload promise registry to avoid duplicate in-flight network requests
const PRELOAD_PROMISES = new Map<string, Promise<boolean>>();

// Hydrate from sessionStorage if available to maintain warm cache across page refreshes
try {
  if (typeof window !== "undefined" && window.sessionStorage) {
    const raw = sessionStorage.getItem("fit_image_cache_keys");
    if (raw) {
      const keys: string[] = JSON.parse(raw);
      keys.forEach((k) => LOADED_IMAGE_URLS.add(k));
    }
  }
} catch (e) {
  // Ignore storage errors in restrictive environments
}

/**
 * Checks synchronously if an image is already cached/loaded in this session.
 */
export function isImageCached(url?: string | null): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return true;
  return LOADED_IMAGE_URLS.has(trimmed);
}

let flushCacheTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Marks an image URL as cached/loaded.
 */
export function markImageCached(url?: string | null): void {
  if (!url || typeof url !== "string") return;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return;

  if (!LOADED_IMAGE_URLS.has(trimmed)) {
    LOADED_IMAGE_URLS.add(trimmed);

    // Debounce sessionStorage writes so scrolling through many images batches into 1 write
    if (typeof window !== "undefined" && window.sessionStorage && LOADED_IMAGE_URLS.size <= 300) {
      if (flushCacheTimer) return;
      flushCacheTimer = setTimeout(() => {
        flushCacheTimer = null;
        try {
          sessionStorage.setItem(
            "fit_image_cache_keys",
            JSON.stringify(Array.from(LOADED_IMAGE_URLS))
          );
        } catch (e) {}
      }, 400);
    }
  }
}

/**
 * Preloads an image asynchronously and caches it in memory/browser cache.
 * Avoids duplicate requests if a preload is already in flight.
 */
export function preloadImage(src: string, isPriority: boolean = false): Promise<boolean> {
  if (!src || typeof src !== "string" || typeof window === "undefined") {
    return Promise.resolve(false);
  }

  const trimmed = src.trim();
  if (!trimmed) return Promise.resolve(false);

  if (LOADED_IMAGE_URLS.has(trimmed)) {
    return Promise.resolve(true);
  }

  if (PRELOAD_PROMISES.has(trimmed)) {
    return PRELOAD_PROMISES.get(trimmed)!;
  }

  const promise = new Promise<boolean>((resolve) => {
    const img = new Image();
    if (isPriority) {
      (img as any).fetchPriority = "high";
    }
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";

    img.onload = () => {
      markImageCached(trimmed);
      PRELOAD_PROMISES.delete(trimmed);
      resolve(true);
    };

    img.onerror = () => {
      PRELOAD_PROMISES.delete(trimmed);
      resolve(false);
    };

    img.src = trimmed;
  });

  PRELOAD_PROMISES.set(trimmed, promise);
  return promise;
}

/**
 * Preloads critical core app assets and top demonstration loops on idle.
 */
export function preloadCriticalFitnessAssets(): void {
  if (typeof window === "undefined") return;

  const CRITICAL_URLS = [
    "/images/welcome-hero.jpg",
    "/images/logo-gold.png",
    "/videos/login-bg-poster.jpg",
    "https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=600&auto=format&fit=crop&q=80",
    "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=800&auto=format&fit=crop&q=80"
  ];

  const schedulePreload = () => {
    CRITICAL_URLS.forEach((url, idx) => {
      setTimeout(() => {
        preloadImage(url, false);
      }, idx * 150);
    });
  };

  setTimeout(() => {
    if ("requestIdleCallback" in window) {
      (window as any).requestIdleCallback(schedulePreload, { timeout: 2000 });
    } else {
      schedulePreload();
    }
  }, 2200);
}

export default {
  isImageCached,
  markImageCached,
  preloadImage,
  preloadCriticalFitnessAssets,
};
