export const WORKOUT_FOCUS_EVENT = "afh:workout-focus-change";
export const CARDIO_LIVE_EVENT = "afh:cardio-live-change";
export const CAMERA_ACTIVE_EVENT = "afh:camera-active-change";

let activeFocusCount = 0;

export function setWorkoutFocusActive(active: boolean): void {
  if (typeof window === "undefined") return;
  if (active) {
    activeFocusCount = Math.max(1, activeFocusCount + 1);
  } else {
    activeFocusCount = Math.max(0, activeFocusCount - 1);
  }
  const isNowActive = activeFocusCount > 0;
  try {
    (window as any).__AFH_WORKOUT_FOCUS_ACTIVE = isNowActive;
    window.dispatchEvent(
      new CustomEvent(WORKOUT_FOCUS_EVENT, { detail: { active: isNowActive } })
    );
  } catch {
    // Ignore dispatch edge cases
  }
}

export function resetWorkoutFocusActive(): void {
  if (typeof window === "undefined") return;
  activeFocusCount = 0;
  try {
    (window as any).__AFH_WORKOUT_FOCUS_ACTIVE = false;
    window.dispatchEvent(
      new CustomEvent(WORKOUT_FOCUS_EVENT, { detail: { active: false } })
    );
  } catch {
    // Ignore dispatch edge cases
  }
}

export function isWorkoutFocusActive(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean((window as any).__AFH_WORKOUT_FOCUS_ACTIVE);
}

export function setCardioLiveActive(active: boolean): void {
  if (typeof window === "undefined") return;
  try {
    (window as any).__AFH_CARDIO_LIVE_ACTIVE = Boolean(active);
    window.dispatchEvent(
      new CustomEvent(CARDIO_LIVE_EVENT, { detail: { active: Boolean(active) } })
    );
  } catch {
    // Ignore dispatch edge cases
  }
}

export function isCardioLiveActive(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean((window as any).__AFH_CARDIO_LIVE_ACTIVE);
}

export function setCameraActive(active: boolean): void {
  if (typeof window === "undefined") return;
  try {
    (window as any).__AFH_CAMERA_ACTIVE = Boolean(active);
    window.dispatchEvent(
      new CustomEvent(CAMERA_ACTIVE_EVENT, { detail: { active: Boolean(active) } })
    );
  } catch {
    // Ignore dispatch edge cases
  }
}

export function isCameraActive(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean((window as any).__AFH_CAMERA_ACTIVE);
}
