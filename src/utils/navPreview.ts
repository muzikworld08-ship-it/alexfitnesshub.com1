import { useEffect, useState } from "react";

const STORAGE_KEY = "afh_new_nav_preview";
export const NAV_MODE_CHANGE_EVENT = "afh:nav-mode-change";

/** Ordered primary member tabs (left-to-right across the bottom bar). */
export const PRIMARY_MEMBER_TABS = [
  "home",
  "challenges",
  "progress-tracker",
  "nutrition",
  "cardio",
  "profile",
] as const;

export type PrimaryMemberTabId = (typeof PRIMARY_MEMBER_TABS)[number];

/** Canonical mapping from any view ID to its parent primary tab index, or -1 if outside primary tabs. */
export function getPrimaryTabIndex(view: string): number {
  if (view === "home") return 0;
  if (
    [
      "challenges",
      "library",
      "workout-videos",
      "saved-exercises",
      "immortal-90",
      "immortal_90",
      "90-day-immortal",
      "90_day_immortal",
      "immortal",
      "immortal-challenge",
      "flagship-90",
      "posture-vitality",
      "posture_vitality",
      "posture-challenge",
      "posture-correction",
      "posture",
      "home-workout-challenge",
      "180-day-challenge",
      "home-challenge",
      "women-confidence",
      "belly-fat-shred",
      "hybrid-warrior-180",
      "hybrid_warrior_180",
      "hybrid-warrior",
      "custom-program",
      "free-workout",
      "lifestyle-academy",
      "daily-plan",
    ].includes(view)
  ) {
    return 1;
  }
  if (
    [
      "progress-tracker",
      "tracker",
      "activity-tracker",
      "weight-trajectory",
      "weekly-reports",
      "daily-habit-tracker",
      "daily-calibration-desk",
    ].includes(view)
  ) {
    return 2;
  }
  if (view === "nutrition") return 3;
  if (view === "cardio") return 4;
  if (
    [
      "profile",
      "account",
      "dashboard",
      "settings",
      "preferences",
      "handbook",
      "coach",
      "bmiCalculator",
      "my-digital-products",
      "pricing",
      "community",
      "success-stories",
    ].includes(view)
  ) {
    return 5;
  }
  return -1;
}

/**
 * Checks whether the new rounded navigation bar preview is enabled.
 * Priority: `?nav=new` / `?nav=old` URL query parameter, then localStorage flag (OFF by default).
 */
export function isNewNavPreviewEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const params = new URLSearchParams(window.location.search);
    const param = params.get("nav");
    if (param === "new") {
      try {
        window.sessionStorage.setItem(STORAGE_KEY, "1");
      } catch {}
      return true;
    }
    if (param === "old" || param === "classic") {
      try {
        window.sessionStorage.setItem(STORAGE_KEY, "0");
      } catch {}
      return false;
    }
    const sessionVal = window.sessionStorage.getItem(STORAGE_KEY);
    if (sessionVal === "0") return false;
    if (sessionVal === "1") return true;
    const localVal = window.localStorage.getItem(STORAGE_KEY);
    if (localVal === "0") return false;
    return true;
  } catch {
    return true;
  }
}

export function applyNavModeAttribute(enabled: boolean): void {
  if (typeof document === "undefined") return;
  if (enabled) {
    document.documentElement.setAttribute("data-nav-mode", "new");
  } else {
    document.documentElement.removeAttribute("data-nav-mode");
  }
}

/**
 * Persists the user's explicit Settings toggle for "New navigation (preview)".
 */
export function setNewNavPreviewEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (enabled) {
      window.localStorage.setItem(STORAGE_KEY, "1");
      window.sessionStorage.setItem(STORAGE_KEY, "1");
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors in private/restricted browsers
  }
  applyNavModeAttribute(enabled);
  window.dispatchEvent(
    new CustomEvent(NAV_MODE_CHANGE_EVENT, { detail: { enabled } })
  );
}

/**
 * Subscribes a React component to the new navigation preview switch (OFF by default).
 */
export function useNavPreview(): boolean {
  const [enabled, setEnabled] = useState<boolean>(() => {
    const initial = isNewNavPreviewEnabled();
    applyNavModeAttribute(initial);
    return initial;
  });

  useEffect(() => {
    const sync = () => {
      const next = isNewNavPreviewEnabled();
      applyNavModeAttribute(next);
      setEnabled(next);
    };
    sync();
    window.addEventListener(NAV_MODE_CHANGE_EVENT, sync);
    window.addEventListener("popstate", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(NAV_MODE_CHANGE_EVENT, sync);
      window.removeEventListener("popstate", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return enabled;
}
