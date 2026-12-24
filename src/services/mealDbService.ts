import type { RecipeItem } from "../data/recipes";
import { apiFetch } from "../platform/apiClient";

export interface MealDbIngredientDTO {
  name: string;
  measure: string;
}

export interface MealDbMealDTO {
  idMeal: string;
  title: string;
  category: string;
  area: string;
  instructions: string;
  thumb: string | null;
  tags: string[];
  youtubeUrl: string | null;
  sourceUrl: string | null;
  ingredients: MealDbIngredientDTO[];
  isSummaryOnly: boolean;
}

export interface MealDbCategoryDTO {
  idCategory: string;
  name: string;
  thumb: string | null;
  description: string;
}

export class MealDbServiceError extends Error {
  status: number;
  configured: boolean;
  constructor(message: string, status = 500, configured = true) {
    super(message);
    this.name = "MealDbServiceError";
    this.status = status;
    this.configured = configured;
  }
}

function mapMealDbCategory(raw?: string): RecipeItem["category"] {
  const lower = (raw || "").trim().toLowerCase();
  if (lower === "breakfast") return "breakfast";
  if (lower === "dessert" || lower === "side" || lower === "starter") return "snack";
  if (lower === "salad" || lower === "vegetarian" || lower === "vegan") return "lunch";
  return "dinner";
}

function splitInstructions(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(/\r?\n+/)
    .map((line) => line.replace(/^\s*(step\s*\d+[:.)\-]?\s*)/i, "").trim())
    .filter((line) => line.length > 1);
}

export function mapMealDbToRecipeItem(meal: MealDbMealDTO): RecipeItem {
  const dietary: string[] = [];
  const lowerCat = (meal.category || "").toLowerCase();
  if (lowerCat === "vegetarian") dietary.push("Vegetarian");
  if (lowerCat === "vegan") dietary.push("Vegan");
  if (meal.area) dietary.push(meal.area);

  return {
    id: `mealdb_${meal.idMeal}`,
    externalId: meal.idMeal,
    source: "themealdb",
    title: meal.title,
    category: mapMealDbCategory(meal.category),
    mealCategoryLabel: meal.category || undefined,
    area: meal.area || undefined,
    dietary: dietary.length > 0 ? dietary : meal.category ? [meal.category] : [],
    prepMinutes: 0,
    servings: 0,
    tags: meal.tags,
    ingredients: meal.ingredients.map((ing) => ({
      name: ing.name,
      quantity: ing.measure || "to taste",
      group: meal.category || "Pantry",
    })),
    steps: splitInstructions(meal.instructions),
    estimatedCaloriesPerServing: 0,
    estimatedProteinG: 0,
    estimatedCarbsG: 0,
    estimatedFatG: 0,
    photos: meal.thumb ? [meal.thumb] : undefined,
    nutritionLabel: "Estimated",
    hasNutritionData: false,
    youtubeUrl: meal.youtubeUrl || undefined,
    sourceUrl: meal.sourceUrl || undefined,
    isSummaryOnly: Boolean(meal.isSummaryOnly),
  };
}

async function requestJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await apiFetch(path, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal,
  });
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  if (!res.ok) {
    const configured = body.configured !== false && res.status !== 503;
    const message =
      typeof body.error === "string" && body.error.trim()
        ? body.error
        : "Could not load online recipes right now.";
    throw new MealDbServiceError(message, res.status, configured);
  }
  return body as T;
}

export async function getMealDbStatus(signal?: AbortSignal): Promise<{ configured: boolean }> {
  const data = await requestJson<{ configured?: boolean }>("/api/mealdb/status", signal);
  return { configured: Boolean(data.configured) };
}

export async function searchMealDb(
  query: string,
  signal?: AbortSignal
): Promise<{ recipes: RecipeItem[]; message?: string }> {
  const trimmed = query.trim();
  if (!trimmed) return { recipes: [] };
  const params = new URLSearchParams({ s: trimmed });
  const data = await requestJson<{ meals?: MealDbMealDTO[]; message?: string }>(
    `/api/mealdb/search?${params.toString()}`,
    signal
  );
  return {
    recipes: (data.meals || []).map(mapMealDbToRecipeItem),
    message: data.message,
  };
}

export async function filterMealDb(
  filter: { category?: string; area?: string; ingredient?: string },
  signal?: AbortSignal
): Promise<{ recipes: RecipeItem[]; message?: string }> {
  const params = new URLSearchParams();
  if (filter.category) params.set("c", filter.category);
  else if (filter.area) params.set("a", filter.area);
  else if (filter.ingredient) params.set("i", filter.ingredient);
  else return { recipes: [] };

  const data = await requestJson<{ meals?: MealDbMealDTO[]; message?: string }>(
    `/api/mealdb/filter?${params.toString()}`,
    signal
  );
  return {
    recipes: (data.meals || []).map(mapMealDbToRecipeItem),
    message: data.message,
  };
}

export async function lookupMealDbById(
  id: string,
  signal?: AbortSignal
): Promise<RecipeItem | null> {
  const cleanId = id.trim();
  if (!/^\d+$/.test(cleanId)) return null;
  const data = await requestJson<{ meal?: MealDbMealDTO | null }>(
    `/api/mealdb/lookup/${encodeURIComponent(cleanId)}`,
    signal
  );
  return data.meal ? mapMealDbToRecipeItem(data.meal) : null;
}

export async function getMealDbCategories(
  signal?: AbortSignal
): Promise<MealDbCategoryDTO[]> {
  const data = await requestJson<{ categories?: MealDbCategoryDTO[] }>(
    "/api/mealdb/categories",
    signal
  );
  return data.categories || [];
}

export async function getMealDbAreas(signal?: AbortSignal): Promise<string[]> {
  const data = await requestJson<{ areas?: string[] }>("/api/mealdb/areas", signal);
  return data.areas || [];
}

export async function getRandomMealDbRecipe(
  signal?: AbortSignal
): Promise<RecipeItem | null> {
  const data = await requestJson<{ meal?: MealDbMealDTO | null }>(
    "/api/mealdb/random",
    signal
  );
  return data.meal ? mapMealDbToRecipeItem(data.meal) : null;
}
