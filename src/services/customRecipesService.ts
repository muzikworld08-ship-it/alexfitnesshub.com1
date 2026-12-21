import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../lib/firebase";
import type { RecipeItem } from "../data/recipes";
import { safeStorageGet, safeStorageSet } from "../utils/iosCompat";

const COLLECTION_NAME = "custom_recipes";
const LOCAL_PREFIX = "afh_custom_recipes_";

export async function listCustomRecipes(userId: string): Promise<RecipeItem[]> {
  if (!userId) return [];
  try {
    const q = query(
      collection(db, COLLECTION_NAME),
      where("userId", "==", userId),
      orderBy("createdAt", "desc"),
      limit(50)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      ...(d.data() as Omit<RecipeItem, "id">),
      id: d.id,
      isCustom: true,
      userId,
    }));
    safeStorageSet(`${LOCAL_PREFIX}${userId}`, JSON.stringify(items));
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `${COLLECTION_NAME}?userId=${userId}`);
    try {
      const cached = safeStorageGet(`${LOCAL_PREFIX}${userId}`);
      if (cached) return JSON.parse(cached) as RecipeItem[];
    } catch {
      // ignore
    }
    return [];
  }
}

export async function createCustomRecipe(
  userId: string,
  recipe: Omit<RecipeItem, "id" | "isCustom" | "userId" | "nutritionLabel">
): Promise<RecipeItem> {
  const payload = {
    ...recipe,
    nutritionLabel: "Estimated" as const,
    isCustom: true,
    userId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  const ref = await addDoc(collection(db, COLLECTION_NAME), payload);
  return {
    ...recipe,
    id: ref.id,
    nutritionLabel: "Estimated",
    isCustom: true,
    userId,
  };
}

export async function updateCustomRecipe(
  recipeId: string,
  patch: Partial<Omit<RecipeItem, "id" | "userId">>
): Promise<void> {
  await updateDoc(doc(db, COLLECTION_NAME, recipeId), {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteCustomRecipe(recipeId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTION_NAME, recipeId));
}
