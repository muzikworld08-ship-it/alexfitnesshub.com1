import { useEffect, useState } from "react";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { db, safeFirestoreSetDocWithResult } from "../lib/firebase";

export const DEFAULT_CARDIO_DAY_IMAGE_URL = "/assets/aistudio/cardio-day_2adb4ec9.jpg";
const SETTINGS_COLLECTION = "app_settings";
const SETTINGS_DOC_ID = "cardio_day_media";

function sanitizeCardioImageUrl(raw: unknown): string {
  if (typeof raw !== "string") return DEFAULT_CARDIO_DAY_IMAGE_URL;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_CARDIO_DAY_IMAGE_URL;
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // Fall back to default image
  }
  return DEFAULT_CARDIO_DAY_IMAGE_URL;
}

export async function getCardioDayImageUrl(): Promise<string> {
  if (!db) return DEFAULT_CARDIO_DAY_IMAGE_URL;
  try {
    const snap = await getDoc(doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID));
    if (!snap.exists()) return DEFAULT_CARDIO_DAY_IMAGE_URL;
    return sanitizeCardioImageUrl(snap.data()?.imageUrl);
  } catch {
    return DEFAULT_CARDIO_DAY_IMAGE_URL;
  }
}

export function subscribeCardioDayImageUrl(onChange: (url: string) => void): () => void {
  if (!db) {
    onChange(DEFAULT_CARDIO_DAY_IMAGE_URL);
    return () => {};
  }
  try {
    return onSnapshot(
      doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID),
      (snap) => {
        if (!snap.exists()) {
          onChange(DEFAULT_CARDIO_DAY_IMAGE_URL);
          return;
        }
        onChange(sanitizeCardioImageUrl(snap.data()?.imageUrl));
      },
      () => {
        onChange(DEFAULT_CARDIO_DAY_IMAGE_URL);
      }
    );
  } catch {
    onChange(DEFAULT_CARDIO_DAY_IMAGE_URL);
    return () => {};
  }
}

export async function saveCardioDayImageUrl(
  imageUrl: string,
  updatedBy?: string
): Promise<{ success: boolean; url: string; error?: string }> {
  const safeUrl = sanitizeCardioImageUrl(imageUrl);
  if (!db) {
    return { success: false, url: safeUrl, error: "Cloud Firestore is unavailable." };
  }
  const result = await safeFirestoreSetDocWithResult(
    doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID),
    {
      imageUrl: safeUrl,
      updatedAt: new Date().toISOString(),
      updatedBy: updatedBy || "admin",
    },
    { merge: true }
  );
  return {
    success: result.ok,
    url: safeUrl,
    error: result.error,
  };
}

export function useCardioDayImageUrl(): string {
  const [imageUrl, setImageUrl] = useState<string>(DEFAULT_CARDIO_DAY_IMAGE_URL);
  useEffect(() => {
    const unsub = subscribeCardioDayImageUrl(setImageUrl);
    return () => unsub();
  }, []);
  return imageUrl;
}

export function useCombinedCardioDone(programId: string, dayNumber: number) {
  const storageKey = `afh_combined_cardio_done_${programId}_day_${dayNumber}`;
  const [cardioDone, setCardioDone] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      setCardioDone(window.localStorage.getItem(storageKey) === "1");
    } catch {
      setCardioDone(false);
    }
  }, [storageKey]);

  const markCardioDone = () => {
    setCardioDone(true);
    try {
      window.localStorage.setItem(storageKey, "1");
    } catch {
      // ignore storage quota errors
    }
  };

  return { cardioDone, markCardioDone };
}

