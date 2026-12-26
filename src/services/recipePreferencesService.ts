import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../lib/firebase";
import type { RecipeItem } from "../data/recipes";
import { safeStorageGet, safeStorageSet } from "../utils/iosCompat";

export interface RecipePreferences {
  favoriteIds: string[];
  savedIds: string[];
  recentRecipes: RecipeItem[];
  dietaryFilter?: string;
  preferredCategory?: string;
}

const COLLECTION_NAME = "recipe_preferences";

export async function loadRecipePreferences(userId: string): Promise<RecipePreferences> {
  if (!userId) return { favoriteIds: [], savedIds: [], recentRecipes: [] };
  const localKey = `afh_recipe_prefs_${userId}`;
  try {
    const docRef = doc(db, COLLECTION_NAME, userId);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as RecipePreferences;
      const prefs: RecipePreferences = {
        favoriteIds: Array.isArray(data.favoriteIds) ? data.favoriteIds : [],
        savedIds: Array.isArray(data.savedIds) ? data.savedIds : [],
        recentRecipes: Array.isArray(data.recentRecipes) ? data.recentRecipes : [],
        dietaryFilter: data.dietaryFilter,
        preferredCategory: data.preferredCategory,
      };
      safeStorageSet(localKey, JSON.stringify(prefs));
      return prefs;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `${COLLECTION_NAME}/${userId}`);
  }
  try {
    const cached = safeStorageGet(localKey);
    if (cached) return JSON.parse(cached) as RecipePreferences;
  } catch {}
  return { favoriteIds: [], savedIds: [], recentRecipes: [] };
}

export async function saveRecipePreferences(userId: string, prefs: Partial<RecipePreferences>): Promise<void> {
  if (!userId) return;
  const localKey = `afh_recipe_prefs_${userId}`;
  try {
    const docRef = doc(db, COLLECTION_NAME, userId);
    await setDoc(
      docRef,
      {
        ...prefs,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${COLLECTION_NAME}/${userId}`);
  }
  try {
    const cached = safeStorageGet(localKey);
    const parsed = cached ? (JSON.parse(cached) as RecipePreferences) : { favoriteIds: [], savedIds: [], recentRecipes: [] };
    const updated = { ...parsed, ...prefs };
    safeStorageSet(localKey, JSON.stringify(updated));
  } catch {}
}
