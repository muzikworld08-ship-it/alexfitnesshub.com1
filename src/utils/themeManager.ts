import { isCapacitorNative } from "../platform/apiClient";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_PREFERENCE_STORAGE_KEY = "fit_theme_mode";
export const LEGACY_THEME_STORAGE_KEY = "fit_theme";

export const DARK_THEME_COLOR = "#0A0A0A";
export const LIGHT_THEME_COLOR = "#F7F7F7";

export function isValidThemePreference(val: unknown): val is ThemePreference {
  return val === "system" || val === "light" || val === "dark";
}

export function getStoredThemePreference(): ThemePreference {
  if (typeof window === "undefined") return "dark";
  try {
    const raw = window.localStorage.getItem(THEME_PREFERENCE_STORAGE_KEY);
    if (isValidThemePreference(raw)) return raw;
  } catch {
    // Ignore restricted storage environments
  }
  return "dark";
}

export function getSystemResolvedTheme(): ResolvedTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "dark";
  }
  try {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "dark";
  }
}

export function resolveTheme(
  preference: ThemePreference,
  systemTheme: ResolvedTheme = getSystemResolvedTheme()
): ResolvedTheme {
  if (preference === "light") return "light";
  if (preference === "dark") return "dark";
  return systemTheme;
}

export function applyResolvedThemeToDocument(
  resolved: ResolvedTheme,
  preference: ThemePreference
): void {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  if (resolved === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
  root.setAttribute("data-theme", resolved);
  root.setAttribute("data-theme-mode", preference);
  root.style.colorScheme = resolved;

  const themeColorHex = resolved === "dark" ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute("content", themeColorHex);
  }

  const appleStatusMeta = document.querySelector(
    'meta[name="apple-mobile-web-app-status-bar-style"]'
  );
  if (appleStatusMeta) {
    appleStatusMeta.setAttribute(
      "content",
      resolved === "dark" ? "black-translucent" : "default"
    );
  }

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(THEME_PREFERENCE_STORAGE_KEY, preference);
      window.localStorage.setItem(LEGACY_THEME_STORAGE_KEY, resolved);
    } catch {
      // Ignore private-browsing quota issues
    }
  }

  if (isCapacitorNative()) {
    import("@capacitor/status-bar")
      .then(({ StatusBar, Style }) => {
        StatusBar.setStyle({
          style: resolved === "dark" ? Style.Dark : Style.Light,
        }).catch(() => {});
        StatusBar.setBackgroundColor({ color: themeColorHex }).catch(() => {});
      })
      .catch(() => {});
  }
}
