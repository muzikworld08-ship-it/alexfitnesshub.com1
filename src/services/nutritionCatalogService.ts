import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import { db, ensureFirebaseStorage } from "../lib/firebase";
import type { RecipeItem } from "../data/recipes";

export interface HealthyMealIdea {
  id: string;
  name: string;
  date?: string;
  region: "African" | "International";
  mealType: "breakfast" | "lunch" | "dinner" | "snack";
  prepMinutes: number;
  cookMinutes?: number;
  servings?: number;
  tags: string[];
  summary: string;
  estimatedCalories: number;
  estimatedProteinG: number;
  estimatedCarbsG: number;
  estimatedFatG: number;
  estimatedFiberG?: number;
  ingredients: string[];
  steps?: string[];
  photos?: string[];
  isAdminCatalog?: boolean;
  source?: "admin" | "themealdb" | "spoonacular";
  sourceUrl?: string;
  nutritionLabel: "Estimated" | "Spoonacular";
}

export type NutritionCatalogSource = "admin" | "themealdb" | "spoonacular";

export function isReadOnlyExternalNutritionSource(source?: unknown): boolean {
  const s = String(source || "").trim().toLowerCase();
  return s === "themealdb" || s === "spoonacular";
}

export const ADMIN_RECIPES_COLLECTION = "recipes";
export const ADMIN_DAILY_MEALS_COLLECTION = "daily_meals";
export const MAX_NUTRITION_PHOTOS = 3;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB

export type RecipeCategory = "breakfast" | "lunch" | "dinner" | "snack" | "smoothie";
export type DailyMealType = "breakfast" | "lunch" | "dinner" | "snack";
export type DailyMealRegion = "African" | "International";

export interface RecipeIngredient {
  name: string;
  quantity: string;
  group: string;
}

export interface AdminRecipeDoc {
  id: string;
  title: string;
  description: string;
  category: RecipeCategory;
  dietary: string[];
  prepMinutes: number;
  cookMinutes: number;
  servings: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  tags: string[];
  ingredients: RecipeIngredient[];
  steps: string[];
  photos: string[];
  published: boolean;
  featured?: boolean;
  source?: NutritionCatalogSource;
  externalId?: string;
  sourceUrl?: string;
  youtubeUrl?: string;
  area?: string;
  nutritionVerified?: boolean;
  createdBy: string;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export interface AdminDailyMealDoc {
  id: string;
  title: string;
  description: string;
  date: string;
  region: DailyMealRegion;
  mealType: DailyMealType;
  prepMinutes: number;
  cookMinutes: number;
  servings: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  tags: string[];
  ingredients: string[];
  steps: string[];
  photos: string[];
  published: boolean;
  source?: NutritionCatalogSource;
  sourceUrl?: string;
  createdBy: string;
  createdAt?: Timestamp | string | null;
  updatedAt?: Timestamp | string | null;
}

export const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatCatalogDateLabel(dateKey?: string): string {
  const clean = String(dateKey || "").trim();
  if (!DATE_KEY_PATTERN.test(clean)) return "";
  const [y, m, d] = clean.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return clean;
  return dt.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function toSafeDateKey(val: unknown): string {
  const clean = String(val ?? "").trim();
  return DATE_KEY_PATTERN.test(clean) ? clean : "";
}

export function slugifyCatalogId(value: string, prefix: string): string {
  const base = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  const stamp = Date.now().toString(36).slice(-5);
  return base ? `${prefix}_${base}_${stamp}` : `${prefix}_${Date.now()}`;
}

function toSafeNumber(val: unknown, fallback = 0, min = 0, max = 50000): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 10) / 10));
}

function toSafeStringArray(val: unknown, maxLen: number, maxItemLen = 200): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => String(item ?? "").trim().slice(0, maxItemLen))
    .filter(Boolean)
    .slice(0, maxLen);
}

function toSafePhotoArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((url) => String(url ?? "").trim())
    .filter((url) => /^https?:\/\//i.test(url))
    .slice(0, MAX_NUTRITION_PHOTOS);
}

function toSafeIngredients(val: unknown): RecipeIngredient[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item: any) => {
      if (typeof item === "string") {
        const clean = item.trim().slice(0, 160);
        return clean ? { name: clean, quantity: "as needed", group: "General" } : null;
      }
      if (!item || typeof item !== "object") return null;
      const name = String(item.name ?? "").trim().slice(0, 160);
      if (!name) return null;
      return {
        name,
        quantity: String(item.quantity ?? "").trim().slice(0, 60) || "as needed",
        group: String(item.group ?? "").trim().slice(0, 40) || "General",
      };
    })
    .filter((x): x is RecipeIngredient => x !== null)
    .slice(0, 60);
}

function sortTimeMs(val: Timestamp | string | null | undefined): number {
  if (!val) return 0;
  if (typeof val === "object" && "toMillis" in val && typeof val.toMillis === "function") {
    return val.toMillis();
  }
  const parsed = Date.parse(String(val));
  return Number.isFinite(parsed) ? parsed : 0;
}

function mapDocToAdminRecipe(id: string, data: Record<string, any>): AdminRecipeDoc {
  const validCategories: RecipeCategory[] = ["breakfast", "lunch", "dinner", "snack", "smoothie"];
  const category: RecipeCategory = validCategories.includes(data.category)
    ? data.category
    : "lunch";
  return {
    id,
    title: String(data.title || "Untitled Recipe").slice(0, 160),
    description: String(data.description || "").slice(0, 1200),
    category,
    dietary: toSafeStringArray(data.dietary, 12, 40),
    prepMinutes: toSafeNumber(data.prepMinutes, 0, 0, 1440),
    cookMinutes: toSafeNumber(data.cookMinutes, 0, 0, 1440),
    servings: Math.max(1, toSafeNumber(data.servings, 1, 1, 100)),
    calories: toSafeNumber(data.calories, 0, 0, 20000),
    proteinG: toSafeNumber(data.proteinG, 0, 0, 2000),
    carbsG: toSafeNumber(data.carbsG, 0, 0, 2000),
    fatG: toSafeNumber(data.fatG, 0, 0, 2000),
    fiberG: toSafeNumber(data.fiberG, 0, 0, 500),
    tags: toSafeStringArray(data.tags, 15, 40),
    ingredients: toSafeIngredients(data.ingredients),
    steps: toSafeStringArray(data.steps, 40, 800),
    photos: toSafePhotoArray(data.photos),
    published: data.published === true,
    ...(typeof data.featured === "boolean" ? { featured: data.featured } : {}),
    ...(data.source === "themealdb" || data.source === "spoonacular" || data.source === "admin"
      ? { source: data.source as NutritionCatalogSource }
      : {}),
    ...(typeof data.externalId === "string" && data.externalId ? { externalId: data.externalId } : {}),
    ...(typeof data.sourceUrl === "string" && /^https?:\/\//i.test(data.sourceUrl) ? { sourceUrl: data.sourceUrl } : {}),
    ...(typeof data.youtubeUrl === "string" && /^https?:\/\//i.test(data.youtubeUrl) ? { youtubeUrl: data.youtubeUrl } : {}),
    ...(typeof data.area === "string" && data.area ? { area: data.area } : {}),
    ...(typeof data.nutritionVerified === "boolean" ? { nutritionVerified: data.nutritionVerified } : {}),
    createdBy: String(data.createdBy || ""),
    createdAt: data.createdAt || null,
    updatedAt: data.updatedAt || null,
  };
}

function mapDocToAdminDailyMeal(id: string, data: Record<string, any>): AdminDailyMealDoc {
  const validTypes: DailyMealType[] = ["breakfast", "lunch", "dinner", "snack"];
  const mealType: DailyMealType = validTypes.includes(data.mealType) ? data.mealType : "lunch";
  const region: DailyMealRegion = data.region === "International" ? "International" : "African";
  return {
    id,
    title: String(data.title || "Untitled Meal").slice(0, 160),
    description: String(data.description || "").slice(0, 1200),
    date: toSafeDateKey(data.date),
    region,
    mealType,
    prepMinutes: toSafeNumber(data.prepMinutes, 0, 0, 1440),
    cookMinutes: toSafeNumber(data.cookMinutes, 0, 0, 1440),
    servings: Math.max(1, toSafeNumber(data.servings, 1, 1, 100)),
    calories: toSafeNumber(data.calories, 0, 0, 20000),
    proteinG: toSafeNumber(data.proteinG, 0, 0, 2000),
    carbsG: toSafeNumber(data.carbsG, 0, 0, 2000),
    fatG: toSafeNumber(data.fatG, 0, 0, 2000),
    fiberG: toSafeNumber(data.fiberG, 0, 0, 500),
    tags: toSafeStringArray(data.tags, 15, 40),
    ingredients: toSafeStringArray(data.ingredients, 60, 200),
    steps: toSafeStringArray(data.steps, 40, 800),
    photos: toSafePhotoArray(data.photos),
    published: data.published === true,
    ...(data.source === "themealdb" || data.source === "spoonacular" || data.source === "admin"
      ? { source: data.source as NutritionCatalogSource }
      : {}),
    ...(typeof data.sourceUrl === "string" && /^https?:\/\//i.test(data.sourceUrl) ? { sourceUrl: data.sourceUrl } : {}),
    createdBy: String(data.createdBy || ""),
    createdAt: data.createdAt || null,
    updatedAt: data.updatedAt || null,
  };
}

export function adminRecipeToRecipeItem(r: AdminRecipeDoc): RecipeItem {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    category: r.category,
    dietary: r.dietary.length > 0 ? r.dietary : r.tags.slice(0, 3),
    prepMinutes: r.prepMinutes,
    cookMinutes: r.cookMinutes,
    servings: r.servings,
    tags: r.tags,
    ingredients: r.ingredients,
    steps: r.steps,
    estimatedCaloriesPerServing: r.calories,
    estimatedProteinG: r.proteinG,
    estimatedCarbsG: r.carbsG,
    estimatedFatG: r.fatG,
    estimatedFiberG: r.fiberG,
    photos: r.photos,
    nutritionLabel: "Estimated",
    isAdminCatalog: true,
  };
}

export function adminMealToHealthyMealIdea(m: AdminDailyMealDoc): HealthyMealIdea {
  return {
    id: m.id,
    name: m.title,
    date: m.date || undefined,
    region: m.region,
    mealType: m.mealType,
    prepMinutes: m.prepMinutes,
    cookMinutes: m.cookMinutes,
    servings: m.servings,
    tags: m.tags,
    summary: m.description,
    estimatedCalories: m.calories,
    estimatedProteinG: m.proteinG,
    estimatedCarbsG: m.carbsG,
    estimatedFatG: m.fatG,
    estimatedFiberG: m.fiberG,
    ingredients: m.ingredients,
    steps: m.steps,
    photos: m.photos,
    isAdminCatalog: true,
    nutritionLabel: "Estimated",
  };
}

export async function listPublishedRecipes(): Promise<RecipeItem[]> {
  const q = query(
    collection(db, ADMIN_RECIPES_COLLECTION),
    where("published", "==", true),
    limit(150)
  );
  const snap = await getDocs(q);
  const docs = snap.docs
    .map((d) => mapDocToAdminRecipe(d.id, d.data() as Record<string, any>))
    .sort((a, b) => sortTimeMs(b.updatedAt) - sortTimeMs(a.updatedAt));
  return docs.map(adminRecipeToRecipeItem);
}

export async function listAllAdminRecipes(): Promise<AdminRecipeDoc[]> {
  const q = query(collection(db, ADMIN_RECIPES_COLLECTION), limit(200));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => mapDocToAdminRecipe(d.id, d.data() as Record<string, any>))
    .sort((a, b) => sortTimeMs(b.updatedAt) - sortTimeMs(a.updatedAt));
}

export async function saveAdminRecipe(
  input: Omit<AdminRecipeDoc, "id" | "createdBy" | "createdAt" | "updatedAt">,
  options: { existingId?: string; existingCreatedBy?: string; existingCreatedAt?: any; uid: string }
): Promise<AdminRecipeDoc> {
  const id = options.existingId?.trim() || slugifyCatalogId(input.title, "rcp");
  const isNew = !options.existingId;
  const payload = {
    id,
    title: input.title.trim().slice(0, 160),
    description: input.description.trim().slice(0, 1200),
    category: input.category,
    dietary: toSafeStringArray(input.dietary, 12, 40),
    prepMinutes: toSafeNumber(input.prepMinutes, 0, 0, 1440),
    cookMinutes: toSafeNumber(input.cookMinutes, 0, 0, 1440),
    servings: Math.max(1, toSafeNumber(input.servings, 1, 1, 100)),
    calories: toSafeNumber(input.calories, 0, 0, 20000),
    proteinG: toSafeNumber(input.proteinG, 0, 0, 2000),
    carbsG: toSafeNumber(input.carbsG, 0, 0, 2000),
    fatG: toSafeNumber(input.fatG, 0, 0, 2000),
    fiberG: toSafeNumber(input.fiberG, 0, 0, 500),
    tags: toSafeStringArray(input.tags, 15, 40),
    ingredients: toSafeIngredients(input.ingredients),
    steps: toSafeStringArray(input.steps, 40, 800),
    photos: toSafePhotoArray(input.photos),
    published: input.published === true,
    ...(typeof input.featured === "boolean" ? { featured: input.featured } : {}),
    ...(input.source ? { source: input.source } : {}),
    ...(input.externalId ? { externalId: String(input.externalId).slice(0, 80) } : {}),
    ...(input.sourceUrl ? { sourceUrl: String(input.sourceUrl).slice(0, 400) } : {}),
    ...(input.youtubeUrl ? { youtubeUrl: String(input.youtubeUrl).slice(0, 400) } : {}),
    ...(input.area ? { area: String(input.area).slice(0, 80) } : {}),
    ...(typeof input.nutritionVerified === "boolean" ? { nutritionVerified: input.nutritionVerified } : {}),
    createdBy: isNew ? options.uid : (options.existingCreatedBy || options.uid),
    createdAt: isNew ? serverTimestamp() : (options.existingCreatedAt || serverTimestamp()),
    updatedAt: serverTimestamp(),
  };

  if (!isNew && isReadOnlyExternalNutritionSource(input.source)) {
    throw new Error("Spoonacular and TheMealDB recipes are read-only and cannot be edited.");
  }

  if (isNew) {
    await setDoc(doc(db, ADMIN_RECIPES_COLLECTION, id), payload);
  } else {
    const updatePayload: Record<string, any> = {
      title: payload.title,
      description: payload.description,
      category: payload.category,
      dietary: payload.dietary,
      prepMinutes: payload.prepMinutes,
      cookMinutes: payload.cookMinutes,
      servings: payload.servings,
      calories: payload.calories,
      proteinG: payload.proteinG,
      carbsG: payload.carbsG,
      fatG: payload.fatG,
      fiberG: payload.fiberG,
      tags: payload.tags,
      ingredients: payload.ingredients,
      steps: payload.steps,
      photos: payload.photos,
      published: payload.published,
      updatedAt: serverTimestamp(),
    };
    if (typeof input.featured === "boolean") updatePayload.featured = input.featured;
    if (input.source) updatePayload.source = input.source;
    if (input.externalId) updatePayload.externalId = String(input.externalId).slice(0, 80);
    if (input.sourceUrl) updatePayload.sourceUrl = String(input.sourceUrl).slice(0, 400);
    if (input.youtubeUrl) updatePayload.youtubeUrl = String(input.youtubeUrl).slice(0, 400);
    if (input.area) updatePayload.area = String(input.area).slice(0, 80);
    if (typeof input.nutritionVerified === "boolean") updatePayload.nutritionVerified = input.nutritionVerified;
    await updateDoc(doc(db, ADMIN_RECIPES_COLLECTION, id), updatePayload);
  }

  return {
    ...payload,
    createdAt: isNew ? new Date().toISOString() : options.existingCreatedAt,
    updatedAt: new Date().toISOString(),
  };
}

export async function toggleAdminRecipePublished(id: string, published: boolean): Promise<void> {
  await updateDoc(doc(db, ADMIN_RECIPES_COLLECTION, id), {
    published,
    updatedAt: serverTimestamp(),
  });
}

export async function toggleAdminRecipeFeatured(id: string, featured: boolean): Promise<void> {
  await updateDoc(doc(db, ADMIN_RECIPES_COLLECTION, id), {
    featured,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteAdminRecipe(id: string): Promise<void> {
  await deleteDoc(doc(db, ADMIN_RECIPES_COLLECTION, id));
}

function sortDailyMeals(a: AdminDailyMealDoc, b: AdminDailyMealDoc): number {
  if (a.date !== b.date) {
    if (!a.date) return 1;
    if (!b.date) return -1;
    return b.date.localeCompare(a.date);
  }
  return sortTimeMs(b.updatedAt) - sortTimeMs(a.updatedAt);
}

export async function listPublishedDailyMeals(): Promise<HealthyMealIdea[]> {
  const q = query(
    collection(db, ADMIN_DAILY_MEALS_COLLECTION),
    where("published", "==", true),
    limit(150)
  );
  const snap = await getDocs(q);
  const docs = snap.docs
    .map((d) => mapDocToAdminDailyMeal(d.id, d.data() as Record<string, any>))
    .sort(sortDailyMeals);
  return docs.map(adminMealToHealthyMealIdea);
}

export async function listAllAdminDailyMeals(): Promise<AdminDailyMealDoc[]> {
  const q = query(collection(db, ADMIN_DAILY_MEALS_COLLECTION), limit(200));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => mapDocToAdminDailyMeal(d.id, d.data() as Record<string, any>))
    .sort(sortDailyMeals);
}

export async function saveAdminDailyMeal(
  input: Omit<AdminDailyMealDoc, "id" | "createdBy" | "createdAt" | "updatedAt">,
  options: { existingId?: string; existingCreatedBy?: string; existingCreatedAt?: any; uid: string }
): Promise<AdminDailyMealDoc> {
  const id = options.existingId?.trim() || slugifyCatalogId(input.title, "meal");
  const isNew = !options.existingId;
  const cleanDate = toSafeDateKey(input.date);
  const basePayload = {
    id,
    title: input.title.trim().slice(0, 160),
    description: input.description.trim().slice(0, 1200),
    ...(cleanDate ? { date: cleanDate } : {}),
    region: input.region,
    mealType: input.mealType,
    prepMinutes: toSafeNumber(input.prepMinutes, 0, 0, 1440),
    cookMinutes: toSafeNumber(input.cookMinutes, 0, 0, 1440),
    servings: Math.max(1, toSafeNumber(input.servings, 1, 1, 100)),
    calories: toSafeNumber(input.calories, 0, 0, 20000),
    proteinG: toSafeNumber(input.proteinG, 0, 0, 2000),
    carbsG: toSafeNumber(input.carbsG, 0, 0, 2000),
    fatG: toSafeNumber(input.fatG, 0, 0, 2000),
    fiberG: toSafeNumber(input.fiberG, 0, 0, 500),
    tags: toSafeStringArray(input.tags, 15, 40),
    ingredients: toSafeStringArray(input.ingredients, 60, 200),
    steps: toSafeStringArray(input.steps, 40, 800),
    photos: toSafePhotoArray(input.photos),
    published: input.published === true,
    createdBy: isNew ? options.uid : (options.existingCreatedBy || options.uid),
    createdAt: isNew ? serverTimestamp() : (options.existingCreatedAt || serverTimestamp()),
    updatedAt: serverTimestamp(),
  };

  if (!isNew && isReadOnlyExternalNutritionSource(input.source)) {
    throw new Error("Spoonacular and TheMealDB meals are read-only and cannot be edited.");
  }

  if (isNew) {
    await setDoc(doc(db, ADMIN_DAILY_MEALS_COLLECTION, id), basePayload);
  } else {
    const updatePayload = {
      title: basePayload.title,
      description: basePayload.description,
      ...(cleanDate ? { date: cleanDate } : {}),
      region: basePayload.region,
      mealType: basePayload.mealType,
      prepMinutes: basePayload.prepMinutes,
      cookMinutes: basePayload.cookMinutes,
      servings: basePayload.servings,
      calories: basePayload.calories,
      proteinG: basePayload.proteinG,
      carbsG: basePayload.carbsG,
      fatG: basePayload.fatG,
      fiberG: basePayload.fiberG,
      tags: basePayload.tags,
      ingredients: basePayload.ingredients,
      steps: basePayload.steps,
      photos: basePayload.photos,
      published: basePayload.published,
      updatedAt: serverTimestamp(),
    };
    await updateDoc(doc(db, ADMIN_DAILY_MEALS_COLLECTION, id), updatePayload);
  }

  return {
    ...basePayload,
    date: cleanDate,
    createdAt: isNew ? new Date().toISOString() : options.existingCreatedAt,
    updatedAt: new Date().toISOString(),
  };
}

export async function toggleAdminDailyMealPublished(id: string, published: boolean): Promise<void> {
  await updateDoc(doc(db, ADMIN_DAILY_MEALS_COLLECTION, id), {
    published,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteAdminDailyMeal(id: string): Promise<void> {
  await deleteDoc(doc(db, ADMIN_DAILY_MEALS_COLLECTION, id));
}

export async function uploadNutritionPhoto(
  kind: "recipes" | "daily-meals",
  itemId: string,
  file: File,
  slotIndex: number,
  onProgress?: (pct: number) => void
): Promise<string> {
  const { waitForVerifiedFirebaseUid } = await import("../lib/firebase");
  const verifiedUid = await waitForVerifiedFirebaseUid(undefined, 3000);
  if (!verifiedUid) {
    throw new Error("Please sign in as an admin before uploading recipe or daily meal photos.");
  }
  const rawExt = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
  const ext = ["jpg", "jpeg", "png", "webp", "gif"].includes(rawExt) ? rawExt : "jpg";
  const rawMime = String(file.type || "").split(";")[0].trim().toLowerCase();
  const contentType =
    rawMime && rawMime !== "application/octet-stream" && rawMime.startsWith("image/")
      ? (rawMime === "image/jpg" ? "image/jpeg" : rawMime)
      : ext === "png"
        ? "image/png"
        : ext === "webp"
          ? "image/webp"
          : ext === "gif"
            ? "image/gif"
            : "image/jpeg";
  if (!/^image\/(jpeg|jpg|png|webp|gif|heic|heif|avif|bmp)$/i.test(contentType)) {
    throw new Error("Only image files (JPG, PNG, WebP, GIF) are allowed.");
  }
  if (file.size <= 0 || file.size > MAX_PHOTO_BYTES) {
    throw new Error("Image must be larger than 0 bytes and 10 MB or smaller.");
  }

  const safeId =
    String(itemId || "")
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 64) || `item_${Date.now()}`;
  const safeSlot = Math.min(MAX_NUTRITION_PHOTOS, Math.max(1, Math.floor(slotIndex) + 1));
  const storagePath = `${kind}/${safeId}/photo_${safeSlot}_${Date.now()}.${ext}`;
  const activeStorage = await ensureFirebaseStorage();
  if (!activeStorage) {
    throw new Error("Firebase Storage is not initialized.");
  }
  const storageRef = ref(activeStorage, storagePath);
  const task = uploadBytesResumable(storageRef, file, {
    contentType,
    cacheControl: "public,max-age=31536000",
  });

  return new Promise<string>((resolve, reject) => {
    task.on(
      "state_changed",
      (snap) => {
        if (onProgress) {
          onProgress(Math.round((snap.bytesTransferred / Math.max(snap.totalBytes, 1)) * 100));
        }
      },
      (err: any) => {
        const code = String(err?.code || "").toLowerCase();
        if (code.includes("unauthorized")) {
          reject(new Error("Upload blocked by Firebase Storage rules (HTTP 403). Sign in as a verified admin and publish storage.rules in Firebase Console."));
          return;
        }
        reject(err);
      },
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (urlErr) {
          reject(urlErr);
        }
      }
    );
  });
}
