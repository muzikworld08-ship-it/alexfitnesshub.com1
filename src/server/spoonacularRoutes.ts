import type { Express, Request, Response } from "express";

export type SpoonacularGoalKey = "weight_loss" | "muscle_building" | "both";
export type SpoonacularMealSlot = "breakfast" | "lunch" | "dinner";

export interface SpoonacularIngredientDTO {
  name: string;
  amount: number;
  unit: string;
  original: string;
}

export interface SpoonacularRecipeDTO {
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
  ingredients: SpoonacularIngredientDTO[];
  steps: string[];
  sourceUrl: string | null;
  spoonacularSourceUrl: string | null;
  dishTypes: string[];
  diets: string[];
}

export interface SpoonacularDailyPickIds {
  dateKey: string;
  goal: SpoonacularGoalKey;
  breakfastId: number | null;
  lunchId: number | null;
  dinnerId: number | null;
  updatedAt: string;
}

export interface GoalSlotFilter {
  type: "breakfast" | "main course";
  minCalories: number;
  maxCalories: number;
  minProtein: number;
  sort: "healthiness" | "protein" | "popularity";
}

export const SPOONACULAR_MAX_CACHE_TTL_MS = 55 * 60 * 1000; // Strictly <= 1 hour
const SPOONACULAR_BASE_URL = "https://api.spoonacular.com";
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const dailyMealsCache = new Map<
  string,
  CacheEntry<{ meals: SpoonacularRecipeDTO[]; pickIds: SpoonacularDailyPickIds; cachedAt: string }>
>();
const recipeDetailCache = new Map<number, CacheEntry<SpoonacularRecipeDTO>>();

// Optional pluggable ID-only persistence store (wired from server.ts to Firestore or kept in-memory in tests)
export interface DailyPickIdStore {
  get: (dateKey: string, goal: SpoonacularGoalKey) => Promise<SpoonacularDailyPickIds | null>;
  set: (picks: SpoonacularDailyPickIds) => Promise<void>;
}

const inMemoryPickIds = new Map<string, SpoonacularDailyPickIds>();
let pickIdStore: DailyPickIdStore = {
  async get(dateKey, goal) {
    return inMemoryPickIds.get(`${dateKey}_${goal}`) || null;
  },
  async set(picks) {
    inMemoryPickIds.set(`${picks.dateKey}_${picks.goal}`, picks);
  },
};

export function setSpoonacularPickIdStore(store: DailyPickIdStore): void {
  pickIdStore = store;
}

export function clearSpoonacularCachesForTest(): void {
  dailyMealsCache.clear();
  recipeDetailCache.clear();
  inMemoryPickIds.clear();
}

export function normalizeSpoonacularGoal(raw?: unknown): SpoonacularGoalKey {
  const s = String(raw || "").trim().toLowerCase();
  if (
    s === "weight_loss" ||
    s === "weight loss" ||
    s === "lose" ||
    s === "cut" ||
    s === "fat_loss" ||
    s === "belly_fat"
  ) {
    return "weight_loss";
  }
  if (
    s === "muscle_building" ||
    s === "muscle building" ||
    s === "gain" ||
    s === "bulk" ||
    s === "muscle" ||
    s === "strength"
  ) {
    return "muscle_building";
  }
  return "both";
}

export function getGoalMealFilters(goal: SpoonacularGoalKey): Record<SpoonacularMealSlot, GoalSlotFilter> {
  if (goal === "weight_loss") {
    return {
      breakfast: { type: "breakfast", minCalories: 180, maxCalories: 420, minProtein: 14, sort: "healthiness" },
      lunch: { type: "main course", minCalories: 280, maxCalories: 500, minProtein: 24, sort: "healthiness" },
      dinner: { type: "main course", minCalories: 260, maxCalories: 480, minProtein: 24, sort: "healthiness" },
    };
  }
  if (goal === "muscle_building") {
    return {
      breakfast: { type: "breakfast", minCalories: 350, maxCalories: 680, minProtein: 24, sort: "protein" },
      lunch: { type: "main course", minCalories: 480, maxCalories: 820, minProtein: 36, sort: "protein" },
      dinner: { type: "main course", minCalories: 440, maxCalories: 780, minProtein: 36, sort: "protein" },
    };
  }
  return {
    breakfast: { type: "breakfast", minCalories: 260, maxCalories: 520, minProtein: 18, sort: "healthiness" },
    lunch: { type: "main course", minCalories: 360, maxCalories: 640, minProtein: 28, sort: "healthiness" },
    dinner: { type: "main course", minCalories: 340, maxCalories: 600, minProtein: 28, sort: "healthiness" },
  };
}

function getSpoonacularApiKey(): string {
  return String(process.env.SPOONACULAR_API_KEY || "").trim();
}

function safeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function stripHtmlToPlainText(raw: unknown, maxLen = 400): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function getNutrientAmount(raw: Record<string, any>, name: string): number {
  const nutrients: any[] = Array.isArray(raw?.nutrition?.nutrients)
    ? raw.nutrition.nutrients
    : [];
  const lower = name.toLowerCase();
  const found = nutrients.find(
    (n) => typeof n?.name === "string" && n.name.toLowerCase() === lower
  );
  const val = Number(found?.amount);
  return Number.isFinite(val) && val >= 0 ? Math.round(val) : 0;
}

export function normalizeSpoonacularRecipe(
  raw: Record<string, any>,
  mealType: SpoonacularMealSlot
): SpoonacularRecipeDTO | null {
  const id = Number(raw?.id);
  const title = typeof raw?.title === "string" ? raw.title.trim().slice(0, 180) : "";
  if (!Number.isInteger(id) || id <= 0 || !title) return null;

  const ingredients: SpoonacularIngredientDTO[] = [];
  const rawIngredients: any[] = Array.isArray(raw?.extendedIngredients)
    ? raw.extendedIngredients
    : Array.isArray(raw?.nutrition?.ingredients)
      ? raw.nutrition.ingredients
      : [];
  for (const ing of rawIngredients.slice(0, 40)) {
    const name = String(ing?.nameClean || ing?.name || "").trim();
    const original = String(ing?.original || "").trim();
    if (!name && !original) continue;
    ingredients.push({
      name: (name || original).slice(0, 160),
      amount: Number.isFinite(Number(ing?.amount)) ? Math.round(Number(ing.amount) * 100) / 100 : 0,
      unit: String(ing?.unit || "").trim().slice(0, 40),
      original: (original || `${ing?.amount || ""} ${ing?.unit || ""} ${name}`.trim()).slice(0, 220),
    });
  }

  const steps: string[] = [];
  if (Array.isArray(raw?.analyzedInstructions) && raw.analyzedInstructions.length > 0) {
    for (const block of raw.analyzedInstructions) {
      if (!Array.isArray(block?.steps)) continue;
      for (const s of block.steps) {
        const text = stripHtmlToPlainText(s?.step, 600);
        if (text) steps.push(text);
        if (steps.length >= 30) break;
      }
      if (steps.length >= 30) break;
    }
  }
  if (steps.length === 0 && typeof raw?.instructions === "string" && raw.instructions.trim()) {
    const cleaned = stripHtmlToPlainText(raw.instructions, 3000);
    cleaned
      .split(/\.\s+|\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 6)
      .slice(0, 25)
      .forEach((s) => steps.push(s.endsWith(".") ? s : `${s}.`));
  }

  return {
    id,
    source: "spoonacular",
    mealType,
    title,
    image: safeExternalUrl(raw?.image),
    readyInMinutes: Number.isFinite(Number(raw?.readyInMinutes))
      ? Math.max(0, Math.round(Number(raw.readyInMinutes)))
      : 0,
    servings: Number.isFinite(Number(raw?.servings)) && Number(raw.servings) > 0
      ? Math.round(Number(raw.servings))
      : 1,
    calories: getNutrientAmount(raw, "Calories"),
    proteinG: getNutrientAmount(raw, "Protein"),
    carbsG: getNutrientAmount(raw, "Carbohydrates"),
    fatG: getNutrientAmount(raw, "Fat"),
    fiberG: getNutrientAmount(raw, "Fiber"),
    summary: stripHtmlToPlainText(raw?.summary, 320),
    ingredients,
    steps,
    sourceUrl: safeExternalUrl(raw?.sourceUrl),
    spoonacularSourceUrl: safeExternalUrl(raw?.spoonacularSourceUrl),
    dishTypes: Array.isArray(raw?.dishTypes)
      ? raw.dishTypes.map((d: any) => String(d).trim()).filter(Boolean).slice(0, 8)
      : [],
    diets: Array.isArray(raw?.diets)
      ? raw.diets.map((d: any) => String(d).trim()).filter(Boolean).slice(0, 8)
      : [],
  };
}

class SpoonacularHttpError extends Error {
  status: number;
  errorCode: string;
  quotaLeft?: string | null;
  constructor(status: number, errorCode: string, message: string, quotaLeft?: string | null) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
    this.quotaLeft = quotaLeft;
  }
}

let lastQuotaMeta: { used?: string | null; left?: string | null; requestCost?: string | null } = {};

async function fetchSpoonacularJson(
  endpointPath: string,
  params: Record<string, string | number | boolean>,
  fetchImpl: typeof fetch = fetch
): Promise<any> {
  const apiKey = getSpoonacularApiKey();
  if (!apiKey) {
    throw new SpoonacularHttpError(
      503,
      "NOT_CONFIGURED",
      "Spoonacular API is not configured on the server yet. Add SPOONACULAR_API_KEY in server secrets and try again."
    );
  }

  const url = new URL(`${SPOONACULAR_BASE_URL}${endpointPath}`);
  url.searchParams.set("apiKey", apiKey);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v));
  }

  let res: globalThis.Response;
  try {
    res = await fetchImpl(url.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(12000),
    });
  } catch (err: any) {
    throw new SpoonacularHttpError(
      502,
      "UPSTREAM_ERROR",
      "Could not reach Spoonacular right now. Please try again."
    );
  }

  lastQuotaMeta = {
    requestCost: res.headers?.get?.("x-api-quota-request") ?? null,
    used: res.headers?.get?.("x-api-quota-used") ?? null,
    left: res.headers?.get?.("x-api-quota-left") ?? null,
  };

  if (res.status === 402) {
    throw new SpoonacularHttpError(
      402,
      "QUOTA_EXCEEDED",
      "Spoonacular's daily API limit has been reached. Quota resets daily at midnight UTC—please try again later.",
      lastQuotaMeta.left
    );
  }
  if (res.status === 401 || res.status === 403) {
    throw new SpoonacularHttpError(
      502,
      "INVALID_KEY",
      "Spoonacular rejected the server API key. Please verify SPOONACULAR_API_KEY and try again."
    );
  }
  if (res.status === 429) {
    throw new SpoonacularHttpError(
      429,
      "RATE_LIMITED",
      "Too many requests to Spoonacular right now. Wait a moment and tap Try again."
    );
  }
  if (!res.ok) {
    throw new SpoonacularHttpError(
      502,
      "UPSTREAM_ERROR",
      `Spoonacular returned an unexpected error (HTTP ${res.status}). Please try again.`
    );
  }

  return res.json();
}

function deterministicPickIndex(seed: string, length: number, offset = 0): number {
  if (length <= 1) return 0;
  let hash = 0;
  const full = `${seed}:${offset}`;
  for (let i = 0; i < full.length; i++) {
    hash = (hash * 31 + full.charCodeAt(i)) >>> 0;
  }
  return hash % length;
}

function resolveDateKey(raw?: unknown): string {
  const s = String(raw || "").trim();
  if (DATE_KEY_RE.test(s)) return s;
  return new Date().toISOString().slice(0, 10);
}

export async function getDailySpoonacularMeals(options: {
  goal: SpoonacularGoalKey;
  dateKey?: string;
  forceRefresh?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<{
  meals: SpoonacularRecipeDTO[];
  pickIds: SpoonacularDailyPickIds;
  goal: SpoonacularGoalKey;
  dateKey: string;
  fromCache: boolean;
  cachedAt: string;
}> {
  const goal = normalizeSpoonacularGoal(options.goal);
  const dateKey = resolveDateKey(options.dateKey);
  const cacheKey = `${dateKey}_${goal}`;
  const now = Date.now();

  if (!options.forceRefresh) {
    const cached = dailyMealsCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return {
        meals: cached.value.meals,
        pickIds: cached.value.pickIds,
        goal,
        dateKey,
        fromCache: true,
        cachedAt: cached.value.cachedAt,
      };
    }
  }

  const fetchImpl = options.fetchImpl || fetch;

  // Step 1: Check persisted ID-only picks for this day + goal
  let storedPicks: SpoonacularDailyPickIds | null = null;
  if (!options.forceRefresh) {
    try {
      storedPicks = await pickIdStore.get(dateKey, goal);
    } catch {
      storedPicks = null;
    }
  }

  const idsToHydrate: Array<{ id: number; slot: SpoonacularMealSlot }> = [];
  if (storedPicks) {
    if (storedPicks.breakfastId) idsToHydrate.push({ id: storedPicks.breakfastId, slot: "breakfast" });
    if (storedPicks.lunchId) idsToHydrate.push({ id: storedPicks.lunchId, slot: "lunch" });
    if (storedPicks.dinnerId) idsToHydrate.push({ id: storedPicks.dinnerId, slot: "dinner" });
  }

  if (idsToHydrate.length === 3 && !options.forceRefresh) {
    try {
      const bulkData = await fetchSpoonacularJson(
        "/recipes/informationBulk",
        {
          ids: idsToHydrate.map((x) => x.id).join(","),
          includeNutrition: true,
        },
        fetchImpl
      );
      if (Array.isArray(bulkData)) {
        const byId = new Map<number, Record<string, any>>();
        for (const item of bulkData) {
          const itemId = Number(item?.id);
          if (Number.isInteger(itemId) && itemId > 0) byId.set(itemId, item);
        }
        const hydrated: SpoonacularRecipeDTO[] = [];
        for (const entry of idsToHydrate) {
          const raw = byId.get(entry.id);
          if (!raw) continue;
          const dto = normalizeSpoonacularRecipe(raw, entry.slot);
          if (dto) {
            hydrated.push(dto);
            recipeDetailCache.set(dto.id, { value: dto, expiresAt: now + SPOONACULAR_MAX_CACHE_TTL_MS });
          }
        }
        if (hydrated.length === 3) {
          const cachedAt = new Date(now).toISOString();
          dailyMealsCache.set(cacheKey, {
            value: { meals: hydrated, pickIds: storedPicks!, cachedAt },
            expiresAt: now + SPOONACULAR_MAX_CACHE_TTL_MS,
          });
          return {
            meals: hydrated,
            pickIds: storedPicks!,
            goal,
            dateKey,
            fromCache: false,
            cachedAt,
          };
        }
      }
    } catch (err) {
      // If quota exceeded or API key missing, surface immediately instead of double-charging
      if (err instanceof SpoonacularHttpError && (err.status === 402 || err.status === 503 || err.status === 429)) {
        throw err;
      }
    }
  }

  // Step 2: Query Spoonacular complexSearch with goal-specific calorie & protein filters
  // Only 2 API calls total (breakfast + main courses for lunch & dinner) to conserve quota points!
  const filters = getGoalMealFilters(goal);

  const [breakfastData, mainData] = await Promise.all([
    fetchSpoonacularJson(
      "/recipes/complexSearch",
      {
        type: filters.breakfast.type,
        minCalories: filters.breakfast.minCalories,
        maxCalories: filters.breakfast.maxCalories,
        minProtein: filters.breakfast.minProtein,
        sort: filters.breakfast.sort,
        instructionsRequired: true,
        fillIngredients: true,
        addRecipeInformation: true,
        addRecipeNutrition: true,
        number: 6,
      },
      fetchImpl
    ),
    fetchSpoonacularJson(
      "/recipes/complexSearch",
      {
        type: filters.lunch.type,
        minCalories: Math.min(filters.lunch.minCalories, filters.dinner.minCalories),
        maxCalories: Math.max(filters.lunch.maxCalories, filters.dinner.maxCalories),
        minProtein: Math.min(filters.lunch.minProtein, filters.dinner.minProtein),
        sort: filters.lunch.sort,
        instructionsRequired: true,
        fillIngredients: true,
        addRecipeInformation: true,
        addRecipeNutrition: true,
        number: 10,
      },
      fetchImpl
    ),
  ]);

  const rawBreakfasts: any[] = Array.isArray(breakfastData?.results) ? breakfastData.results : [];
  const rawMains: any[] = Array.isArray(mainData?.results) ? mainData.results : [];

  const breakfastPool = rawBreakfasts
    .map((r) => normalizeSpoonacularRecipe(r, "breakfast"))
    .filter((r): r is SpoonacularRecipeDTO => r !== null);

  const mainPool = rawMains
    .map((r) => normalizeSpoonacularRecipe(r, "lunch"))
    .filter((r): r is SpoonacularRecipeDTO => r !== null);

  const seed = `${dateKey}_${goal}_${options.forceRefresh ? now : "daily"}`;
  const meals: SpoonacularRecipeDTO[] = [];

  let breakfastPick: SpoonacularRecipeDTO | null = null;
  if (breakfastPool.length > 0) {
    breakfastPick = breakfastPool[deterministicPickIndex(seed, breakfastPool.length, 1)];
    meals.push(breakfastPick);
  }

  let lunchPick: SpoonacularRecipeDTO | null = null;
  let dinnerPick: SpoonacularRecipeDTO | null = null;

  if (mainPool.length > 0) {
    const lunchIdx = deterministicPickIndex(seed, mainPool.length, 2);
    lunchPick = { ...mainPool[lunchIdx], mealType: "lunch" };
    meals.push(lunchPick);

    const remainingMains = mainPool.filter((m) => m.id !== lunchPick!.id);
    if (remainingMains.length > 0) {
      const dinnerIdx = deterministicPickIndex(seed, remainingMains.length, 3);
      dinnerPick = { ...remainingMains[dinnerIdx], mealType: "dinner" };
      meals.push(dinnerPick);
    }
  }

  const pickIds: SpoonacularDailyPickIds = {
    dateKey,
    goal,
    breakfastId: breakfastPick?.id ?? null,
    lunchId: lunchPick?.id ?? null,
    dinnerId: dinnerPick?.id ?? null,
    updatedAt: new Date(now).toISOString(),
  };

  for (const m of meals) {
    recipeDetailCache.set(m.id, { value: m, expiresAt: now + SPOONACULAR_MAX_CACHE_TTL_MS });
  }

  if (meals.length > 0) {
    const cachedAt = new Date(now).toISOString();
    dailyMealsCache.set(cacheKey, {
      value: { meals, pickIds, cachedAt },
      expiresAt: now + SPOONACULAR_MAX_CACHE_TTL_MS,
    });
    // Persist ONLY the recipe IDs for the day's picks — never full recipe data
    void pickIdStore.set(pickIds).catch(() => {});
  }

  return {
    meals,
    pickIds,
    goal,
    dateKey,
    fromCache: false,
    cachedAt: new Date(now).toISOString(),
  };
}

export async function getSpoonacularRecipeDetail(
  id: number,
  mealType: SpoonacularMealSlot = "lunch",
  fetchImpl: typeof fetch = fetch
): Promise<SpoonacularRecipeDTO> {
  const now = Date.now();
  const cached = recipeDetailCache.get(id);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  const raw = await fetchSpoonacularJson(
    `/recipes/${id}/information`,
    { includeNutrition: true },
    fetchImpl
  );
  const dto = normalizeSpoonacularRecipe(raw, mealType);
  if (!dto) {
    throw new SpoonacularHttpError(404, "NOT_FOUND", "Recipe details were not found.");
  }
  recipeDetailCache.set(id, { value: dto, expiresAt: now + SPOONACULAR_MAX_CACHE_TTL_MS });
  return dto;
}

export function registerSpoonacularRoutes(app: Express): void {
  app.get("/api/spoonacular/daily-meals", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      const goal = normalizeSpoonacularGoal(req.query.goal);
      const dateKey = resolveDateKey(req.query.date);
      const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";

      const result = await getDailySpoonacularMeals({
        goal,
        dateKey,
        forceRefresh,
      });

      return res.status(200).json({
        success: true,
        goal: result.goal,
        dateKey: result.dateKey,
        fromCache: result.fromCache,
        cachedAt: result.cachedAt,
        pickIds: result.pickIds,
        meals: result.meals,
        quotaLeft: lastQuotaMeta.left ?? null,
      });
    } catch (err: any) {
      if (err instanceof SpoonacularHttpError) {
        return res.status(err.status).json({
          success: false,
          errorCode: err.errorCode,
          error: err.message,
          quotaLeft: err.quotaLeft ?? null,
        });
      }
      return res.status(502).json({
        success: false,
        errorCode: "UPSTREAM_ERROR",
        error: "Could not load today's meals right now. Please try again.",
      });
    }
  });

  app.get("/api/spoonacular/recipes/:id", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        errorCode: "INVALID_ID",
        error: "Invalid Spoonacular recipe ID.",
      });
    }
    const mealTypeRaw = String(req.query.mealType || "lunch").toLowerCase();
    const mealType: SpoonacularMealSlot =
      mealTypeRaw === "breakfast" || mealTypeRaw === "dinner" ? mealTypeRaw : "lunch";

    try {
      const recipe = await getSpoonacularRecipeDetail(id, mealType);
      return res.status(200).json({ success: true, recipe });
    } catch (err: any) {
      if (err instanceof SpoonacularHttpError) {
        return res.status(err.status).json({
          success: false,
          errorCode: err.errorCode,
          error: err.message,
        });
      }
      return res.status(502).json({
        success: false,
        errorCode: "UPSTREAM_ERROR",
        error: "Could not load recipe details. Please try again.",
      });
    }
  });
}
