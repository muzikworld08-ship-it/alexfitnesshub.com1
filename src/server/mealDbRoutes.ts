import type { Express, Request, Response } from "express";

const THEMEALDB_BASE = "https://www.themealdb.com/api/json/v1";
const ALLOWED_ENDPOINTS = new Set([
  "search.php",
  "lookup.php",
  "filter.php",
  "list.php",
  "categories.php",
  "random.php",
]);

const CACHE_TTL_MS = 30 * 60 * 1000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface MealDbIngredient {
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
  ingredients: MealDbIngredient[];
  isSummaryOnly: boolean;
}

export interface MealDbCategoryDTO {
  idCategory: string;
  name: string;
  thumb: string | null;
  description: string;
}

let categoriesCache: CacheEntry<MealDbCategoryDTO[]> | null = null;
let areasCache: CacheEntry<string[]> | null = null;

function getThemealdbApiKey(): string {
  return String(process.env.THEMEALDB_API_KEY || "1").trim() || "1";
}

function safeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function safeStr(raw: unknown, maxLen = 8000): string {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, maxLen);
}

function normalizeTags(raw: unknown): string[] {
  if (typeof raw !== "string") return [];
  return raw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 12);
}

function normalizeFullMeal(raw: Record<string, unknown>): MealDbMealDTO | null {
  const idMeal = safeStr(raw.idMeal, 24);
  const title = safeStr(raw.strMeal, 240);
  if (!idMeal || !/^\d+$/.test(idMeal) || !title) return null;

  const ingredients: MealDbIngredient[] = [];
  for (let i = 1; i <= 20; i++) {
    const ingName = safeStr(raw[`strIngredient${i}`], 160);
    if (!ingName) continue;
    const measure = safeStr(raw[`strMeasure${i}`], 120);
    ingredients.push({ name: ingName, measure: measure || "to taste" });
  }

  return {
    idMeal,
    title,
    category: safeStr(raw.strCategory, 80),
    area: safeStr(raw.strArea, 80) || safeStr(raw.strCountry, 80),
    instructions: safeStr(raw.strInstructions, 12000),
    thumb: safeExternalUrl(raw.strMealThumb),
    tags: normalizeTags(raw.strTags),
    youtubeUrl: safeExternalUrl(raw.strYoutube),
    sourceUrl: safeExternalUrl(raw.strSource),
    ingredients,
    isSummaryOnly: false,
  };
}

function normalizeSummaryMeal(raw: Record<string, unknown>): MealDbMealDTO | null {
  const idMeal = safeStr(raw.idMeal, 24);
  const title = safeStr(raw.strMeal, 240);
  if (!idMeal || !/^\d+$/.test(idMeal) || !title) return null;

  return {
    idMeal,
    title,
    category: safeStr(raw.strCategory, 80),
    area: safeStr(raw.strArea, 80) || safeStr(raw.strCountry, 80),
    instructions: "",
    thumb: safeExternalUrl(raw.strMealThumb),
    tags: [],
    youtubeUrl: null,
    sourceUrl: null,
    ingredients: [],
    isSummaryOnly: true,
  };
}

function extractMealsArray(
  payload: unknown,
  normalizer: (raw: Record<string, unknown>) => MealDbMealDTO | null
): { meals: MealDbMealDTO[]; message?: string } {
  if (!payload || typeof payload !== "object") {
    return { meals: [] };
  }
  const rawMeals = (payload as Record<string, unknown>).meals;
  if (Array.isArray(rawMeals)) {
    const meals: MealDbMealDTO[] = [];
    for (const entry of rawMeals) {
      if (entry && typeof entry === "object") {
        const normalized = normalizer(entry as Record<string, unknown>);
        if (normalized) meals.push(normalized);
      }
    }
    return { meals };
  }
  if (typeof rawMeals === "string") {
    const cleaned = rawMeals.trim();
    if (!cleaned || cleaned.toLowerCase() === "no data found") {
      return { meals: [] };
    }
    return { meals: [], message: "No matching recipes returned for this query." };
  }
  if (rawMeals && typeof rawMeals === "object") {
    return {
      meals: [],
      message: "This TheMealDB query requires a different API key tier.",
    };
  }
  return { meals: [] };
}

function sendUnconfigured(res: Response): void {
  res.status(503).json({
    configured: false,
    error: "TheMealDB API key is not configured on the server yet.",
  });
}

async function fetchMealDbJson(
  endpoint: string,
  params?: Record<string, string>
): Promise<{ ok: boolean; status: number; data?: unknown; error?: string }> {
  if (!ALLOWED_ENDPOINTS.has(endpoint)) {
    return { ok: false, status: 400, error: "Invalid recipe endpoint." };
  }

  const apiKey = getThemealdbApiKey();
  if (!apiKey) {
    return { ok: false, status: 503, error: "TheMealDB API key is not configured on the server yet." };
  }

  const url = new URL(`${THEMEALDB_BASE}/${encodeURIComponent(apiKey)}/${endpoint}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      url.searchParams.set(k, v);
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const apiRes = await fetch(url.toString(), {
      method: "GET",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": "AlexFitnessHub/1.0",
      },
    });
    if (!apiRes.ok) {
      return {
        ok: false,
        status: 502,
        error: "Recipe database is temporarily unavailable. Please try again shortly.",
      };
    }
    const data = await apiRes.json();
    return { ok: true, status: 200, data };
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      status: isAbort ? 504 : 502,
      error: isAbort
        ? "Recipe database timed out. Please try again."
        : "Could not reach the recipe database right now.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

function validateQueryText(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80) return null;
  return trimmed;
}

export function registerMealDbRoutes(app: Express): void {
  // GET /api/mealdb/status — reports whether server API key is present without exposing it
  app.get("/api/mealdb/status", (_req: Request, res: Response) => {
    res.json({ configured: Boolean(getThemealdbApiKey()) });
  });

  // GET /api/mealdb/search?s=<name> | ?f=<single letter>
  app.get("/api/mealdb/search", async (req: Request, res: Response) => {
    if (!getThemealdbApiKey()) return sendUnconfigured(res);

    const hasS = req.query.s !== undefined;
    const hasF = req.query.f !== undefined;
    if (hasS === hasF) {
      return res.status(400).json({ error: "Provide exactly one of 's' (name) or 'f' (single letter)." });
    }

    let params: Record<string, string>;
    if (hasS) {
      const s = validateQueryText(req.query.s);
      if (!s) {
        return res.status(400).json({ error: "Search term must be between 1 and 80 characters." });
      }
      params = { s };
    } else {
      const f = typeof req.query.f === "string" ? req.query.f.trim() : "";
      if (!/^[A-Za-z]$/.test(f)) {
        return res.status(400).json({ error: "First-letter filter must be a single letter (A-Z)." });
      }
      params = { f };
    }

    const result = await fetchMealDbJson("search.php", params);
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    const extracted = extractMealsArray(result.data, normalizeFullMeal);
    return res.json({ configured: true, ...extracted });
  });

  // GET /api/mealdb/filter?c=<category> | ?a=<area> | ?i=<ingredient>
  app.get("/api/mealdb/filter", async (req: Request, res: Response) => {
    if (!getThemealdbApiKey()) return sendUnconfigured(res);

    const active = (["c", "a", "i"] as const).filter((k) => req.query[k] !== undefined);
    if (active.length !== 1) {
      return res.status(400).json({ error: "Provide exactly one of 'c' (category), 'a' (area), or 'i' (ingredient)." });
    }

    const key = active[0];
    const value = validateQueryText(req.query[key]);
    if (!value) {
      return res.status(400).json({ error: "Filter value must be between 1 and 80 characters." });
    }

    const result = await fetchMealDbJson("filter.php", { [key]: value });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    const extracted = extractMealsArray(result.data, normalizeSummaryMeal);
    return res.json({ configured: true, ...extracted });
  });

  // GET /api/mealdb/lookup/:id
  app.get("/api/mealdb/lookup/:id", async (req: Request, res: Response) => {
    if (!getThemealdbApiKey()) return sendUnconfigured(res);

    const id = String(req.params.id || "").trim();
    if (!/^\d{1,12}$/.test(id)) {
      return res.status(400).json({ error: "Meal ID must be a valid numeric identifier." });
    }

    const result = await fetchMealDbJson("lookup.php", { i: id });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    const extracted = extractMealsArray(result.data, normalizeFullMeal);
    const meal = extracted.meals[0] || null;
    if (!meal) {
      return res.status(404).json({ configured: true, meal: null, error: "Recipe not found." });
    }
    return res.json({ configured: true, meal });
  });

  // GET /api/mealdb/categories
  app.get("/api/mealdb/categories", async (_req: Request, res: Response) => {
    if (!getThemealdbApiKey()) return sendUnconfigured(res);

    if (categoriesCache && categoriesCache.expiresAt > Date.now()) {
      return res.json({ configured: true, categories: categoriesCache.value });
    }

    const result = await fetchMealDbJson("categories.php");
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    const rawList =
      result.data && typeof result.data === "object"
        ? (result.data as Record<string, unknown>).categories
        : null;

    const categories: MealDbCategoryDTO[] = Array.isArray(rawList)
      ? rawList
          .map((item) => {
            if (!item || typeof item !== "object") return null;
            const rec = item as Record<string, unknown>;
            const name = safeStr(rec.strCategory, 80);
            if (!name) return null;
            return {
              idCategory: safeStr(rec.idCategory, 24) || name,
              name,
              thumb: safeExternalUrl(rec.strCategoryThumb),
              description: safeStr(rec.strCategoryDescription, 600),
            };
          })
          .filter((item): item is MealDbCategoryDTO => Boolean(item))
      : [];

    categoriesCache = { value: categories, expiresAt: Date.now() + CACHE_TTL_MS };
    return res.json({ configured: true, categories });
  });

  // GET /api/mealdb/areas
  app.get("/api/mealdb/areas", async (_req: Request, res: Response) => {
    if (!getThemealdbApiKey()) return sendUnconfigured(res);

    if (areasCache && areasCache.expiresAt > Date.now()) {
      return res.json({ configured: true, areas: areasCache.value });
    }

    const result = await fetchMealDbJson("list.php", { a: "list" });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }

    const rawList =
      result.data && typeof result.data === "object"
        ? (result.data as Record<string, unknown>).meals
        : null;

    const areas: string[] = Array.isArray(rawList)
      ? Array.from(
          new Set(
            rawList
              .map((item) => {
                if (!item || typeof item !== "object") return "";
                const rec = item as Record<string, unknown>;
                return safeStr(rec.strArea, 80) || safeStr(rec.strCountry, 80);
              })
              .filter(Boolean)
          )
        ).sort((a, b) => a.localeCompare(b))
      : [];

    areasCache = { value: areas, expiresAt: Date.now() + CACHE_TTL_MS };
    return res.json({ configured: true, areas });
  });

  // GET /api/mealdb/random
  app.get("/api/mealdb/random", async (_req: Request, res: Response) => {
    if (!getThemealdbApiKey()) return sendUnconfigured(res);

    const result = await fetchMealDbJson("random.php");
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    const extracted = extractMealsArray(result.data, normalizeFullMeal);
    const meal = extracted.meals[0] || null;
    if (!meal) {
      return res.status(404).json({
        configured: true,
        meal: null,
        error: extracted.message || "Could not load a random recipe right now.",
      });
    }
    return res.json({ configured: true, meal });
  });
}
