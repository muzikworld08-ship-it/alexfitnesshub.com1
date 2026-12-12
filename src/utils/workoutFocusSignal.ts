export const WORKOUT_FOCUS_EVENT = "afh:workout-focus-change";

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
