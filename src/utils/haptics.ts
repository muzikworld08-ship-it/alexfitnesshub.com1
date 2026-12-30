import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

export async function triggerHapticImpact(style: ImpactStyle = ImpactStyle.Medium): Promise<void> {
  try {
    await Haptics.impact({ style });
  } catch {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(style === ImpactStyle.Heavy ? 40 : style === ImpactStyle.Light ? 15 : 25);
      } catch {}
    }
  }
}

export async function triggerHapticNotification(type: NotificationType = NotificationType.Success): Promise<void> {
  try {
    await Haptics.notification({ type });
  } catch {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(type === NotificationType.Success ? [30, 50, 30] : [50, 30, 50]);
      } catch {}
    }
  }
}

export async function triggerHapticSelection(): Promise<void> {
  try {
    await Haptics.selectionChanged();
  } catch {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate(10);
      } catch {}
    }
  }
}
