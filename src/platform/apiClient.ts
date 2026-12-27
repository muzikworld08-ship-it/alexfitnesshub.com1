import { Capacitor } from "@capacitor/core";
import { resolveUserTimeZone } from "../utils/timezone";

declare global {
  interface Window {
    __AFH_API_BASE_URL__?: string;
    __AFH_FETCH_INTERCEPTOR_INSTALLED__?: boolean;
  }
}

let warnedMissingNativeBaseUrl = false;

export function isCapacitorNative(): boolean {
  try {
    return typeof window !== "undefined" && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getNativePlatform(): "ios" | "android" | "web" {
  try {
    const p = Capacitor.getPlatform();
    if (p === "ios" || p === "android") return p;
  } catch {}
  return "web";
}

/**
 * Resolves the backend API base URL.
 * - On Web / PWA: returns "" so requests stay same-origin (`/api/...`).
 * - On Capacitor Native (iOS / Android): reads VITE_API_BASE_URL (or runtime override).
 */
export function getApiBaseUrl(): string {
  if (!isCapacitorNative()) {
    return "";
  }

  const envUrl =
    (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_API_BASE_URL) || "";
  const windowUrl = typeof window !== "undefined" ? window.__AFH_API_BASE_URL__ || "" : "";
  let storedUrl = "";
  try {
    storedUrl = typeof localStorage !== "undefined" ? localStorage.getItem("afh_api_base_url") || "" : "";
  } catch {}

  const raw = String(envUrl || windowUrl || storedUrl || "").trim();
  if (!raw) {
    if (!warnedMissingNativeBaseUrl) {
      warnedMissingNativeBaseUrl = true;
      console.warn(
        "[ALEXFITNESSHUB Native] VITE_API_BASE_URL is not configured. Set VITE_API_BASE_URL to your hosted Express backend URL before bundling for iOS/Android."
      );
    }
    return "";
  }

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return "";
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

/**
 * Rewrites relative backend routes (`/api/...`, `/assets/exercise_...`, `/health`)
 * to the hosted Express backend when running inside a Capacitor native container.
 */
export function resolveApiUrl(pathOrUrl: string): string {
  if (!pathOrUrl || typeof pathOrUrl !== "string") return pathOrUrl;
  const trimmed = pathOrUrl.trim();
  if (!trimmed.startsWith("/")) return pathOrUrl;

  const isBackendPath =
    trimmed.startsWith("/api/") ||
    trimmed === "/api" ||
    trimmed === "/health" ||
    (trimmed.startsWith("/assets/") && !trimmed.startsWith("/assets/aistudio/"));

  if (!isBackendPath) return pathOrUrl;

  const base = getApiBaseUrl();
  if (!base) return pathOrUrl;
  return `${base}${trimmed}`;
}

/**
 * Installs a transparent native fetch interceptor on Capacitor builds so all
 * existing relative `fetch('/api/...')` calls route to `VITE_API_BASE_URL`
 * without altering web browser behavior.
 */
export function installNativeFetchInterceptor(): void {
  if (typeof window === "undefined" || !isCapacitorNative()) return;
  if (window.__AFH_FETCH_INTERCEPTOR_INSTALLED__) return;

  const originalFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    try {
      if (typeof input === "string") {
        const resolved = resolveApiUrl(input);
        return originalFetch(resolved, init);
      }
      if (input instanceof URL && input.origin === window.location.origin) {
        const resolved = resolveApiUrl(`${input.pathname}${input.search}${input.hash}`);
        if (resolved !== `${input.pathname}${input.search}${input.hash}`) {
          return originalFetch(resolved, init);
        }
      }
    } catch {
      // Fall through to standard fetch
    }
    return originalFetch(input, init);
  };

  window.__AFH_FETCH_INTERCEPTOR_INSTALLED__ = true;
}

export function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers || {});
  if (!headers.has("X-User-Timezone")) {
    headers.set("X-User-Timezone", resolveUserTimeZone());
  }
  if (!headers.has("X-Client-Time-Iso")) {
    headers.set("X-Client-Time-Iso", new Date().toISOString());
  }
  return fetch(resolveApiUrl(input), { ...init, headers });
}
