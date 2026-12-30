import { useEffect, useState } from "react";
import { doc, getDoc, onSnapshot } from "firebase/firestore";
import { db, safeFirestoreSetDocWithResult } from "../lib/firebase";

export const DEFAULT_CARDIO_DAY_IMAGE_URL = "";
const SETTINGS_COLLECTION = "app_settings";
const SETTINGS_DOC_ID = "cardio_day_media";

function sanitizeCardioImageUrl(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return "";
  if (trimmed.startsWith("/")) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return "";
  }
  return "";
}

export async function getCardioDayImageUrl(): Promise<string> {
  if (!db) return "";
  try {
    const snap = await getDoc(doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID));
    if (!snap.exists()) return "";
    return sanitizeCardioImageUrl(snap.data()?.imageUrl);
  } catch {
    return "";
  }
}

export function subscribeCardioDayImageUrl(onChange: (url: string) => void): () => void {
  if (!db) {
    onChange("");
    return () => {};
  }
  try {
    return onSnapshot(
      doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID),
      (snap) => {
        if (!snap.exists()) {
          onChange("");
          return;
        }
        onChange(sanitizeCardioImageUrl(snap.data()?.imageUrl));
      },
      () => {
        onChange("");
      }
    );
  } catch {
    onChange("");
    return () => {};
  }
}

export async function saveCardioDayImageUrl(
  imageUrl: string,
  updatedBy?: string,
  storagePath?: string
): Promise<{ success: boolean; url: string; error?: string }> {
  const cleanRaw = String(imageUrl || "").trim();
  const safeUrl = cleanRaw ? sanitizeCardioImageUrl(cleanRaw) : "";
  if (cleanRaw && !safeUrl) {
    return {
      success: false,
      url: "",
      error: "Cardio Day image must be a confirmed HTTPS Firebase Storage URL.",
    };
  }
  if (!db) {
    return { success: false, url: safeUrl, error: "Cloud Firestore is unavailable." };
  }
  const result = await safeFirestoreSetDocWithResult(
    doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID),
    {
      imageUrl: safeUrl,
      storagePath: safeUrl ? String(storagePath || "").trim() : "",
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
  const [imageUrl, setImageUrl] = useState<string>("");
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

