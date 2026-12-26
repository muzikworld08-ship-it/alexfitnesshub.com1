import { useEffect, useState } from "react";

const STORAGE_KEY = "afh_workout_logger_preview";
export const LOGGER_MODE_CHANGE_EVENT = "afh:workout-logger-mode-change";

/**
 * Checks whether the Workout Logger & Post-Workout Feedback flow is enabled.
 * Enabled by default so every athlete can log sets, weights, rest countdowns, and jump to nutrition.
 * Priority: `?logger=new` / `?logger=old` URL query parameter, then explicit session/local preference.
 */
export function isWorkoutLoggerPreviewEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const params = new URLSearchParams(window.location.search);
    const param = params.get("logger");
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
    const sess = window.sessionStorage.getItem(STORAGE_KEY);
    if (sess === "0") return false;
    if (sess === "1") return true;
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "0") return false;
    return true;
  } catch {
    return true;
  }
}

export function setWorkoutLoggerPreviewEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    const value = enabled ? "1" : "0";
    window.localStorage.setItem(STORAGE_KEY, value);
    window.sessionStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Ignore storage access errors in private/restricted browsers
  }
  window.dispatchEvent(
    new CustomEvent(LOGGER_MODE_CHANGE_EVENT, { detail: { enabled } })
  );
}

/**
 * Subscribes a React component to the Workout Logger & Feedback preview switch (OFF by default).
 */
export function useWorkoutLoggerPreview(): boolean {
  const [enabled, setEnabled] = useState<boolean>(() =>
    isWorkoutLoggerPreviewEnabled()
  );

  useEffect(() => {
    const sync = () => setEnabled(isWorkoutLoggerPreviewEnabled());
    sync();
    window.addEventListener(LOGGER_MODE_CHANGE_EVENT, sync);
    window.addEventListener("popstate", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(LOGGER_MODE_CHANGE_EVENT, sync);
      window.removeEventListener("popstate", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return enabled;
}
