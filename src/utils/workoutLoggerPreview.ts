import { useEffect, useState } from "react";

const STORAGE_KEY = "afh_workout_logger_preview";
export const LOGGER_MODE_CHANGE_EVENT = "afh:workout-logger-mode-change";

/**
 * Checks whether the Workout Logger & Post-Workout Feedback preview is enabled.
 * Priority: `?logger=new` / `?logger=old` URL query parameter, then localStorage flag (OFF by default).
 */
export function isWorkoutLoggerPreviewEnabled(): boolean {
  if (typeof window === "undefined") return false;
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
        window.sessionStorage.removeItem(STORAGE_KEY);
      } catch {}
      return false;
    }
    if (window.sessionStorage.getItem(STORAGE_KEY) === "1") {
      return true;
    }
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setWorkoutLoggerPreviewEnabled(enabled: boolean): void {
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
