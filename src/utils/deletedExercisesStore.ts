// Shared client-side store accessor and subscriber for deleted exercise IDs

const DELETED_EXERCISES_KEY = "fit_deleted_exercises";

export function getDeletedExerciseIds(): string[] {
  if (typeof window === "undefined" || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(DELETED_EXERCISES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim())
          .filter(Boolean)
      )
    );
  } catch {
    return [];
  }
}

export function subscribeDeletedExerciseIds(
  cb: (ids: string[]) => void
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const notify = () => {
    try {
      cb(getDeletedExerciseIds());
    } catch {
      // Ignore subscriber errors
    }
  };

  const onStorage = (e: StorageEvent) => {
    if (e.key === DELETED_EXERCISES_KEY || e.key === null) {
      notify();
    }
  };

  const onCustomUpdate = () => {
    notify();
  };

  window.addEventListener("storage", onStorage);
  window.addEventListener("fit_deleted_exercises_updated", onCustomUpdate);
  window.addEventListener("fit_schedule_overrides_updated", onCustomUpdate);

  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("fit_deleted_exercises_updated", onCustomUpdate);
    window.removeEventListener("fit_schedule_overrides_updated", onCustomUpdate);
  };
}
