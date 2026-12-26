import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
} from "firebase/firestore";
import { db, isMockFirebase, isQuotaErrorObject } from "../lib/firebase";
import {
  recordFirestoreError,
  recordFirestoreRead,
  recordFirestoreSuccess,
  recordFirestoreWrite,
} from "../lib/firestoreDiagnostics";
import type { MealSlot } from "./nutritionService";

export interface SavedDishRecord {
  id: string;
  name: string;
  mealSlot: MealSlot;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  servingLabel?: string;
  savedAt: string;
}

const STORAGE_PREFIX = "afh_saved_dishes_v1_";

function sanitizeId(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
}

function getStorageKey(userId?: string): string {
  return `${STORAGE_PREFIX}${sanitizeId(userId || "guest") || "guest"}`;
}

export function loadLocalSavedDishes(userId?: string): SavedDishRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistLocalSavedDishes(userId: string | undefined, dishes: SavedDishRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(dishes.slice(0, 60)));
  } catch {
    // Ignore storage quota errors
  }
}

export async function saveDishRecord(
  userId: string | undefined,
  dish: Omit<SavedDishRecord, "id" | "savedAt"> & { id?: string }
): Promise<SavedDishRecord> {
  const safeName = String(dish.name || "Saved Meal").trim().slice(0, 100);
  const stableId =
    sanitizeId(dish.id || "") ||
    sanitizeId(`dish_${safeName.toLowerCase().replace(/\s+/g, "_")}`) ||
    `dish_${Date.now()}`;

  const record: SavedDishRecord = {
    id: stableId,
    name: safeName,
    mealSlot: dish.mealSlot || "Lunch",
    calories: Math.max(0, Math.round(Number(dish.calories) || 0)),
    proteinG: Math.max(0, Math.round((Number(dish.proteinG) || 0) * 10) / 10),
    carbsG: Math.max(0, Math.round((Number(dish.carbsG) || 0) * 10) / 10),
    fatG: Math.max(0, Math.round((Number(dish.fatG) || 0) * 10) / 10),
    ...(dish.servingLabel ? { servingLabel: String(dish.servingLabel).slice(0, 60) } : {}),
    savedAt: new Date().toISOString(),
  };

  const existing = loadLocalSavedDishes(userId);
  const next = [record, ...existing.filter((d) => d.id !== record.id)].slice(0, 60);
  persistLocalSavedDishes(userId, next);

  if (userId && userId !== "guest" && db && !isMockFirebase) {
    const safeUserId = sanitizeId(userId);
    if (safeUserId) {
      try {
        await setDoc(doc(db, "users", safeUserId, "savedDishes", stableId), record);
        recordFirestoreWrite(`users/${safeUserId}/savedDishes`, 1);
        recordFirestoreSuccess();
      } catch (err: any) {
        recordFirestoreError(
          `users/${safeUserId}/savedDishes`,
          String(err?.code || "unknown"),
          String(err?.message || err),
          isQuotaErrorObject(err)
        );
      }
    }
  }

  return record;
}

export async function deleteSavedDish(userId: string | undefined, dishId: string): Promise<void> {
  const safeId = sanitizeId(dishId);
  if (!safeId) return;
  const next = loadLocalSavedDishes(userId).filter((d) => d.id !== safeId);
  persistLocalSavedDishes(userId, next);

  if (userId && userId !== "guest" && db && !isMockFirebase) {
    const safeUserId = sanitizeId(userId);
    if (safeUserId) {
      try {
        await deleteDoc(doc(db, "users", safeUserId, "savedDishes", safeId));
        recordFirestoreWrite(`users/${safeUserId}/savedDishes`, 1);
        recordFirestoreSuccess();
      } catch (err: any) {
        recordFirestoreError(
          `users/${safeUserId}/savedDishes`,
          String(err?.code || "unknown"),
          String(err?.message || err),
          isQuotaErrorObject(err)
        );
      }
    }
  }
}

export async function fetchSavedDishesRemote(userId: string | undefined): Promise<SavedDishRecord[]> {
  const local = loadLocalSavedDishes(userId);
  if (!userId || userId === "guest" || !db || isMockFirebase) return local;
  const safeUserId = sanitizeId(userId);
  if (!safeUserId) return local;

  try {
    const snap = await getDocs(
      query(collection(db, "users", safeUserId, "savedDishes"), orderBy("savedAt", "desc"), limit(40))
    );
    recordFirestoreRead(`users/${safeUserId}/savedDishes`, snap.size || 1);
    recordFirestoreSuccess();
    const remote = snap.docs.map((d) => d.data() as SavedDishRecord);
    const mergedMap = new Map<string, SavedDishRecord>();
    for (const item of [...remote, ...local]) {
      if (item?.id && !mergedMap.has(item.id)) {
        mergedMap.set(item.id, item);
      }
    }
    const merged = Array.from(mergedMap.values()).sort((a, b) =>
      String(b.savedAt).localeCompare(String(a.savedAt))
    );
    persistLocalSavedDishes(userId, merged);
    return merged;
  } catch (err: any) {
    recordFirestoreError(
      `users/${safeUserId}/savedDishes`,
      String(err?.code || "unknown"),
      String(err?.message || err),
      isQuotaErrorObject(err)
    );
    return local;
  }
}
