import { resolveApiUrl } from "../platform/apiClient";

export type SpoonacularGoalKey = "weight_loss" | "muscle_building" | "both";
export type SpoonacularMealSlot = "breakfast" | "lunch" | "dinner";

export interface SpoonacularIngredient {
  name: string;
  amount: number;
  unit: string;
  original: string;
}

export interface SpoonacularMealItem {
  id: number;
  source: "spoonacular";
  mealType: SpoonacularMealSlot;
  title: string;
  image: string | null;
  readyInMinutes: number;
  servings: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  summary: string;
  ingredients: SpoonacularIngredient[];
  steps: string[];
  sourceUrl: string | null;
  spoonacularSourceUrl: string | null;
  dishTypes: string[];
  diets: string[];
}

export interface SpoonacularDailyMealsResponse {
  success: boolean;
  goal: SpoonacularGoalKey;
  dateKey: string;
  fromCache: boolean;
  cachedAt: string;
  meals: SpoonacularMealItem[];
  quotaLeft: string | null;
  errorCode?: string;
  error?: string;
}

export class SpoonacularClientError extends Error {
  status: number;
  errorCode: string;
  constructor(status: number, errorCode: string, message: string) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
  }
}

export function mapUserGoalToSpoonacularGoal(rawGoal?: string | null): SpoonacularGoalKey {
  const s = String(rawGoal || "").trim().toLowerCase();
  if (
    s.includes("loss") ||
    s.includes("lose") ||
    s.includes("cut") ||
    s.includes("shred") ||
    s.includes("slim") ||
    s.includes("fat")
  ) {
    return "weight_loss";
  }
  if (
    s.includes("gain") ||
    s.includes("bulk") ||
    s.includes("muscle") ||
    s.includes("build") ||
    s.includes("strength") ||
    s.includes("hypertrophy")
  ) {
    return "muscle_building";
  }
  return "both";
}

export async function fetchDailySpoonacularMeals(params: {
  goal: SpoonacularGoalKey;
  dateKey?: string;
  refresh?: boolean;
}): Promise<SpoonacularDailyMealsResponse> {
  const query = new URLSearchParams({ goal: params.goal });
  if (params.dateKey) query.set("date", params.dateKey);
  if (params.refresh) query.set("refresh", "1");

  const res = await fetch(resolveApiUrl(`/api/spoonacular/daily-meals?${query.toString()}`), {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok || !data?.success) {
    const errorCode =
      data?.errorCode || (res.status === 402 ? "QUOTA_EXCEEDED" : "UPSTREAM_ERROR");
    const message =
      data?.error ||
      (res.status === 402
        ? "Spoonacular's daily API limit has been reached. Quota resets daily at midnight UTC."
        : "Could not load today's meals right now. Please try again.");
    throw new SpoonacularClientError(res.status, errorCode, message);
  }

  return data as SpoonacularDailyMealsResponse;
}

export async function fetchSpoonacularRecipeDetail(
  id: number,
  mealType: SpoonacularMealSlot = "lunch"
): Promise<SpoonacularMealItem> {
  const res = await fetch(
    resolveApiUrl(`/api/spoonacular/recipes/${encodeURIComponent(String(id))}?mealType=${encodeURIComponent(mealType)}`),
    {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
    }
  );
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success || !data?.recipe) {
    throw new SpoonacularClientError(
      res.status,
      data?.errorCode || "UPSTREAM_ERROR",
      data?.error || "Could not load recipe details. Please try again."
    );
  }
  return data.recipe as SpoonacularMealItem;
}

export function isSafeHttpUrl(raw?: string | null): raw is string {
  if (!raw || typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
