import type { Express, Request, Response } from "express";
import { GoogleGenAI } from "@google/genai";
import { callGroqAiChat } from "./groqService";
import {
  buildAiTimeSystemInstruction,
  getLocalDateKey,
  resolveServerTimeContext,
  type ServerResolvedTimeContext
} from "./dateTimeContext";

export interface NutritionRouteDeps {
  verifyFirebaseIdToken: (
    token: string
  ) => Promise<{ uid: string; email?: string; email_verified?: boolean; premium?: boolean } | null>;
  getServerFirestoreDoc?: (
    collectionName: string,
    docId: string,
    userToken?: string
  ) => Promise<{ exists: boolean; data: () => any }>;
  setServerFirestoreDoc?: (
    collectionName: string,
    docId: string,
    data: any,
    merge?: boolean,
    userToken?: string
  ) => Promise<{ success: boolean; error?: string; status?: number }>;
  isServerAdminEmail?: (email: string) => boolean;
}

export interface SanitizedMealAnalysis {
  mealName: string;
  ingredients: string[];
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  confidence: number;
}

export interface PlannedMealItem {
  id: string;
  slot: "Breakfast" | "Lunch" | "Dinner" | "Snack";
  dishName: string;
  localNote: string;
  ingredients: string[];
  estimatedCost: string;
  prepMinutes: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  calorieSource: "Estimated" | "Verified";
}

export interface NextMealSuggestionResult {
  slot: "Breakfast" | "Lunch" | "Dinner" | "Snack";
  dishName: string;
  reason: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  ingredients: string[];
  prepMinutes: number;
  estimatedCost?: string;
  isWorkoutDay?: boolean;
  remainingCaloriesBeforeMeal?: number;
}

export interface CountryMealPlanResult {
  dateKey: string;
  country: string;
  currency: string;
  budget: string;
  calorieSource: "Estimated" | "Verified";
  safetyNote: string;
  generatedAt: string;
  suggestedMealSlot?: "Breakfast" | "Lunch" | "Dinner" | "Snack";
  trainingDayNote?: string;
  nextMealSuggestion?: NextMealSuggestionResult;
  meals: PlannedMealItem[];
}

export const COACH_DAILY_MESSAGE_LIMIT = 40;
const coachDailyUsageMemory = new Map<string, number>();
const PREMIUM_CACHE_TTL_MS = 60_000;
const premiumProfileCache = new Map<string, { expiresAt: number; isPaid: boolean; profile: any }>();

export function invalidateNutritionPremiumCache(uid?: string): void {
  if (uid && uid.trim()) {
    premiumProfileCache.delete(uid.trim());
    return;
  }
  premiumProfileCache.clear();
}

const MAX_IMAGE_BYTES = 400 * 1024;
const MAX_NOTES_LENGTH = 400;

const ALLERGY_SYNONYMS: Record<string, string[]> = {
  peanut: ["peanut", "peanuts", "groundnut", "groundnuts", "epa", "gyada"],
  groundnut: ["peanut", "peanuts", "groundnut", "groundnuts", "epa", "gyada"],
  treenut: ["almond", "almonds", "cashew", "cashews", "walnut", "walnuts", "brazil nut", "pistachio", "hazelnut", "pecan", "macadamia"],
  nut: ["peanut", "peanuts", "groundnut", "groundnuts", "almond", "cashew", "walnut", "pistachio", "brazil nut", "tiger nut", "tigernut"],
  dairy: ["milk", "cheese", "yoghurt", "yogurt", "butter", "cream", "whey", "casein", "ghee", "wara"],
  milk: ["milk", "cheese", "yoghurt", "yogurt", "butter", "cream", "whey", "casein", "wara"],
  shellfish: ["shellfish", "shrimp", "prawn", "prawns", "crab", "lobster", "crayfish", "oyster", "clam", "mussel"],
  crayfish: ["crayfish", "shrimp", "prawn", "shellfish"],
  egg: ["egg", "eggs", "omelette", "frittata"],
  soy: ["soy", "soya", "soybean", "soybeans", "tofu", "edamame", "tempeh", "awara"],
  fish: ["fish", "salmon", "tuna", "tilapia", "mackerel", "titus", "catfish", "croaker", "sardine", "cod", "stockfish"],
  gluten: ["wheat", "bread", "pasta", "spaghetti", "couscous", "semolina", "flour", "barley", "rye", "noodles"],
  sesame: ["sesame", "benne", "tahini", "ridi"],
};

export function hasPremiumSubscriptionProfile(
  profile: any,
  email?: string,
  isAdminEmailFn?: (email: string) => boolean
): boolean {
  if (email && isAdminEmailFn?.(email)) return true;
  if (!profile || typeof profile !== "object") return false;
  if (profile.role === "admin") return true;

  const status = String(profile.subscriptionStatus || "").toLowerCase().trim();
  const sub = String(profile.subscription || "").toLowerCase().trim();
  const tier = String(profile.membershipTier ?? profile.subscriptionTier ?? "").toLowerCase().trim();
  const paymentStatus = String(profile.paymentStatus ?? "").toLowerCase().trim();

  const isPremiumStatus =
    status === "premium" ||
    status === "active" ||
    status === "elite" ||
    status === "vip" ||
    sub === "premium" ||
    sub === "active" ||
    sub === "elite" ||
    sub === "vip" ||
    tier === "elite" ||
    tier === "vip" ||
    tier === "premium" ||
    profile.isPremium === true ||
    profile.premiumAccess === true ||
    paymentStatus === "paid";

  if (!isPremiumStatus) return false;
  if (profile.subscriptionExpiry) {
    const expiryDate = new Date(profile.subscriptionExpiry);
    if (!Number.isNaN(expiryDate.getTime()) && expiryDate < new Date()) {
      return false;
    }
  }
  return true;
}

function parseExclusionTerms(raw?: string): string[] {
  if (!raw || typeof raw !== "string") return [];
  return raw
    .split(/[,;\n/|]+|\band\b/i)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length >= 2 && s !== "none" && s !== "n/a" && s !== "nil" && s !== "no");
}

function expandSafetyTokens(terms: string[]): string[] {
  const expanded = new Set<string>();
  for (const term of terms) {
    expanded.add(term);
    if (term.endsWith("s") && term.length > 3) {
      expanded.add(term.slice(0, -1));
    }
    const compact = term.replace(/\s+/g, "");
    for (const [key, list] of Object.entries(ALLERGY_SYNONYMS)) {
      if (term.includes(key) || compact.includes(key)) {
        list.forEach((syn) => expanded.add(syn));
      }
    }
  }
  return Array.from(expanded);
}

function matchesSafetyToken(haystack: string, token: string): boolean {
  const normalized = haystack.toLowerCase();
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const boundaryRe = new RegExp(`(^|[^a-z0-9])${escaped}s?($|[^a-z0-9])`, "i");
  return boundaryRe.test(normalized) || normalized.includes(token);
}

export function filterPlanMealsForSafety(
  meals: PlannedMealItem[],
  opts: { allergies?: string; dislikes?: string }
): {
  safeMeals: PlannedMealItem[];
  flaggedMeals: PlannedMealItem[];
  flaggedReasons: string[];
} {
  const allergyTerms = parseExclusionTerms(opts.allergies);
  const dislikeTerms = parseExclusionTerms(opts.dislikes);
  const forbiddenTokens = expandSafetyTokens([...allergyTerms, ...dislikeTerms]);

  if (forbiddenTokens.length === 0) {
    return { safeMeals: meals, flaggedMeals: [], flaggedReasons: [] };
  }

  const safeMeals: PlannedMealItem[] = [];
  const flaggedMeals: PlannedMealItem[] = [];
  const flaggedReasons: string[] = [];

  for (const meal of meals) {
    const searchable = [meal.dishName, meal.localNote, ...(meal.ingredients || [])].join(" | ");
    const hit = forbiddenTokens.find((tok) => matchesSafetyToken(searchable, tok));
    if (hit) {
      flaggedMeals.push(meal);
      flaggedReasons.push(`${meal.dishName} matched "${hit}"`);
    } else {
      safeMeals.push(meal);
    }
  }

  return { safeMeals, flaggedMeals, flaggedReasons };
}

function stripDataUrlPrefix(raw: string): string {
  return raw.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/i, "").replace(/\s+/g, "");
}

function estimateBase64Bytes(cleanBase64: string): number {
  const padding = cleanBase64.endsWith("==") ? 2 : cleanBase64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((cleanBase64.length * 3) / 4) - padding);
}

function clampInt(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampConfidence(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0.75;
  return Math.round(Math.max(0, Math.min(1, n)) * 100) / 100;
}

export function sanitizeMealAnalysisOutput(raw: any): SanitizedMealAnalysis {
  const mealName =
    typeof raw?.mealName === "string" && raw.mealName.trim().length > 0
      ? raw.mealName.trim().slice(0, 120)
      : "Analyzed Meal";

  const ingredients = Array.isArray(raw?.ingredients)
    ? raw.ingredients
        .map((item: unknown) => (typeof item === "string" ? item.trim().slice(0, 60) : ""))
        .filter((s: string) => s.length > 0)
        .slice(0, 20)
    : [];

  return {
    mealName,
    ingredients,
    calories: clampInt(raw?.calories, 0, 5000, 0),
    proteinG: clampInt(raw?.proteinG, 0, 500, 0),
    carbsG: clampInt(raw?.carbsG, 0, 500, 0),
    fatG: clampInt(raw?.fatG, 0, 500, 0),
    fiberG: clampInt(raw?.fiberG, 0, 200, 0),
    confidence: clampConfidence(raw?.confidence)
  };
}

function normalizePlannedSlot(slot: unknown, idx: number): "Breakfast" | "Lunch" | "Dinner" | "Snack" {
  const s = String(slot || "").toLowerCase();
  if (s.includes("break") || s.includes("morn")) return "Breakfast";
  if (s.includes("lunch") || s.includes("after")) return "Lunch";
  if (s.includes("din") || s.includes("even") || s.includes("night")) return "Dinner";
  if (s.includes("snack")) return "Snack";
  return idx === 0 ? "Breakfast" : idx === 1 ? "Lunch" : idx === 2 ? "Dinner" : "Snack";
}

function buildNextMealSuggestionForPlan(
  meals: PlannedMealItem[],
  timeCtx: ServerResolvedTimeContext,
  opts: {
    loggedToday?: Array<{ mealSlot?: string; mealName?: string; calories?: number }>;
    remainingTargets?: { calories?: number; proteinG?: number; carbsG?: number; fatG?: number };
    isWorkoutDay?: boolean;
    workoutTitle?: string;
  }
): {
  suggestedMealSlot: "Breakfast" | "Lunch" | "Dinner" | "Snack";
  trainingDayNote: string;
  nextMealSuggestion?: NextMealSuggestionResult;
} {
  const slot = (timeCtx.suggestedMealSlot || "Lunch") as "Breakfast" | "Lunch" | "Dinner" | "Snack";
  const loggedSlots = new Set(
    (opts.loggedToday || []).map((m) => String(m?.mealSlot || "").toLowerCase())
  );
  const exactMatch = meals.find((m) => m.slot.toLowerCase() === slot.toLowerCase());
  const firstUnlogged = meals.find((m) => !loggedSlots.has(m.slot.toLowerCase()));
  const chosen = (!loggedSlots.has(slot.toLowerCase()) && exactMatch) || exactMatch || firstUnlogged || meals[0];
  const isWorkout = opts.isWorkoutDay !== false;
  const remCal = Math.max(0, Math.round(Number(opts.remainingTargets?.calories) || 0));
  const remProt = Math.max(0, Math.round(Number(opts.remainingTargets?.proteinG) || 0));
  const trainingDayNote = isWorkout
    ? `Training Day${opts.workoutTitle ? ` (${opts.workoutTitle})` : ""}: prioritize protein & clean energy carbs around your workout.`
    : "Rest Day: focus on steady protein, micronutrient vegetables, fruit-only snacks & hydration.";

  if (!chosen) {
    return { suggestedMealSlot: slot, trainingDayNote };
  }

  const slotLogged = loggedSlots.has(slot.toLowerCase());
  const reasonParts = [
    slotLogged ? `${slot} already logged — next recommended: ${chosen.slot}` : `Ideal for ${timeCtx.localTime} (${slot})`,
    remCal > 0
      ? `${remCal} kcal${remProt > 0 ? ` & ${remProt}g protein` : ""} remaining today`
      : "Daily macro balance nearly complete",
    isWorkout ? "workout fuel calibration" : "rest-day recovery balance"
  ];

  return {
    suggestedMealSlot: slot,
    trainingDayNote,
    nextMealSuggestion: {
      slot: chosen.slot,
      dishName: chosen.dishName,
      reason: reasonParts.join(" · "),
      calories: chosen.calories,
      proteinG: chosen.proteinG,
      carbsG: chosen.carbsG,
      fatG: chosen.fatG,
      ingredients: chosen.ingredients,
      prepMinutes: chosen.prepMinutes,
      estimatedCost: chosen.estimatedCost,
      isWorkoutDay: isWorkout,
      remainingCaloriesBeforeMeal: remCal || undefined,
    }
  };
}

function sanitizePlannedMeals(rawMeals: any[]): PlannedMealItem[] {
  if (!Array.isArray(rawMeals)) return [];
  return rawMeals.slice(0, 6).map((m, idx) => ({
    id: `plan_meal_${Date.now()}_${idx}`,
    slot: normalizePlannedSlot(m?.slot, idx),
    dishName: String(m?.dishName || `Whole-Food Meal ${idx + 1}`).trim().slice(0, 120),
    localNote: String(m?.localNote || "Balanced whole-food preparation").trim().slice(0, 200),
    ingredients: Array.isArray(m?.ingredients)
      ? m.ingredients.map((i: unknown) => String(i || "").trim().slice(0, 60)).filter(Boolean).slice(0, 12)
      : [],
    estimatedCost: String(m?.estimatedCost || "Budget friendly").trim().slice(0, 48),
    prepMinutes: clampInt(m?.prepMinutes, 5, 120, 25),
    calories: clampInt(m?.calories, 80, 2000, 450),
    proteinG: clampInt(m?.proteinG, 2, 180, 25),
    carbsG: clampInt(m?.carbsG, 2, 250, 45),
    fatG: clampInt(m?.fatG, 1, 120, 14),
    calorieSource: "Estimated"
  }));
}

export function buildFallbackCountryMealPlan(params: {
  country: string;
  currency: string;
  budget?: string;
  mealsPerDay?: number;
  allergies?: string;
  dislikes?: string;
  targetCalories?: number;
}): CountryMealPlanResult {
  const isNigeria = /nigeria|ngn|lagos|abuja/i.test(`${params.country} ${params.currency}`);
  const mealsCount = Math.max(2, Math.min(5, Math.round(Number(params.mealsPerDay) || 3)));
  const scale = params.targetCalories && params.targetCalories > 0 ? params.targetCalories / 2100 : 1;

  const baseCandidates: PlannedMealItem[] = isNigeria
    ? [
        {
          id: "fb_ng_1",
          slot: "Breakfast",
          dishName: "Boiled Honey Beans with Roasted Plantain (Boli)",
          localNote: "Slow-burning Nigerian protein & potassium combo using zero refined sugar",
          ingredients: ["honey beans", "ripe plantain", "onions", "bell pepper", "palm oil glaze"],
          estimatedCost: "1,200 NGN",
          prepMinutes: 25,
          calories: Math.round(520 * scale),
          proteinG: Math.round(24 * scale),
          carbsG: Math.round(78 * scale),
          fatG: Math.round(11 * scale),
          calorieSource: "Estimated"
        },
        {
          id: "fb_ng_2",
          slot: "Lunch",
          dishName: "Ofada Rice with Steamed Ugwu & Grilled Chicken Breast",
          localNote: "Unpolished whole-grain rice with iron-rich leafy greens",
          ingredients: ["ofada brown rice", "chicken breast", "ugwu leaves", "tomatoes", "ginger"],
          estimatedCost: "2,200 NGN",
          prepMinutes: 30,
          calories: Math.round(640 * scale),
          proteinG: Math.round(46 * scale),
          carbsG: Math.round(68 * scale),
          fatG: Math.round(16 * scale),
          calorieSource: "Estimated"
        },
        {
          id: "fb_ng_3",
          slot: "Dinner",
          dishName: "Peppered Titus Mackerel with Boiled Sweet Potato & Okra",
          localNote: "Omega-3 rich grilled fish paired with clean root carbs and okra fiber",
          ingredients: ["mackerel fish", "sweet potato", "fresh okra", "garlic", "scotch bonnet"],
          estimatedCost: "1,900 NGN",
          prepMinutes: 25,
          calories: Math.round(560 * scale),
          proteinG: Math.round(38 * scale),
          carbsG: Math.round(54 * scale),
          fatG: Math.round(18 * scale),
          calorieSource: "Estimated"
        },
        {
          id: "fb_ng_4",
          slot: "Snack",
          dishName: "Fresh Pawpaw & Cucumber Bowl with Tiger Nuts",
          localNote: "Hydrating vitamin-C enzymes and natural fiber crunch",
          ingredients: ["pawpaw", "cucumber", "soaked tiger nuts", "fresh lime"],
          estimatedCost: "700 NGN",
          prepMinutes: 5,
          calories: Math.round(240 * scale),
          proteinG: Math.round(4 * scale),
          carbsG: Math.round(36 * scale),
          fatG: Math.round(8 * scale),
          calorieSource: "Estimated"
        },
        {
          id: "fb_ng_5",
          slot: "Snack",
          dishName: "Garden Eggs & Roasted Sunflower Seed Dip",
          localNote: "Light crunchy fruit-veggie snack rich in vitamin E",
          ingredients: ["garden eggs", "sunflower seeds", "tomato", "lemon juice"],
          estimatedCost: "600 NGN",
          prepMinutes: 5,
          calories: Math.round(190 * scale),
          proteinG: Math.round(7 * scale),
          carbsG: Math.round(14 * scale),
          fatG: Math.round(12 * scale),
          calorieSource: "Estimated"
        }
      ]
    : [
        {
          id: "fb_gen_1",
          slot: "Breakfast",
          dishName: "Rolled Oats with Chia Seeds, Strawberries & Warm Cinnamon",
          localNote: "Soluble beta-glucan fiber porridge without added white sugar",
          ingredients: ["rolled oats", "chia seeds", "strawberries", "cinnamon", "water"],
          estimatedCost: `3.00 ${params.currency || "USD"}`,
          prepMinutes: 10,
          calories: Math.round(440 * scale),
          proteinG: Math.round(16 * scale),
          carbsG: Math.round(64 * scale),
          fatG: Math.round(12 * scale),
          calorieSource: "Estimated"
        },
        {
          id: "fb_gen_2",
          slot: "Lunch",
          dishName: "Herb Grilled Chicken Breast, Quinoa & Steamed Broccoli Bowl",
          localNote: "High-protein satiety lunch with clean whole grain fuel",
          ingredients: ["chicken breast", "quinoa", "broccoli", "olive oil", "lemon"],
          estimatedCost: `5.50 ${params.currency || "USD"}`,
          prepMinutes: 25,
          calories: Math.round(620 * scale),
          proteinG: Math.round(48 * scale),
          carbsG: Math.round(52 * scale),
          fatG: Math.round(20 * scale),
          calorieSource: "Estimated"
        },
        {
          id: "fb_gen_3",
          slot: "Dinner",
          dishName: "Baked Herb Sweet Potato, Brown Lentils & Spinach Stew",
          localNote: "Plant-powered recovery dinner with high magnesium and iron",
          ingredients: ["sweet potato", "brown lentils", "spinach", "garlic", "olive oil"],
          estimatedCost: `4.50 ${params.currency || "USD"}`,
          prepMinutes: 25,
          calories: Math.round(560 * scale),
          proteinG: Math.round(26 * scale),
          carbsG: Math.round(86 * scale),
          fatG: Math.round(10 * scale),
          calorieSource: "Estimated"
        },
        {
          id: "fb_gen_4",
          slot: "Snack",
          dishName: "Crisp Apple & Roasted Pumpkin Seeds",
          localNote: "Balanced sweet-and-crunchy snack free of nut & dairy allergens",
          ingredients: ["apple", "pumpkin seeds", "cinnamon"],
          estimatedCost: `1.80 ${params.currency || "USD"}`,
          prepMinutes: 5,
          calories: Math.round(240 * scale),
          proteinG: Math.round(9 * scale),
          carbsG: Math.round(27 * scale),
          fatG: Math.round(12 * scale),
          calorieSource: "Estimated"
        },
        {
          id: "fb_gen_5",
          slot: "Snack",
          dishName: "Fresh Mango, Watermelon & Lime Mint Cooler",
          localNote: "Natural potassium hydration bowl with zero added sugar",
          ingredients: ["mango", "watermelon", "fresh lime", "mint leaves"],
          estimatedCost: `2.00 ${params.currency || "USD"}`,
          prepMinutes: 5,
          calories: Math.round(180 * scale),
          proteinG: Math.round(3 * scale),
          carbsG: Math.round(44 * scale),
          fatG: Math.round(1 * scale),
          calorieSource: "Estimated"
        }
      ];

  const { safeMeals } = filterPlanMealsForSafety(baseCandidates, {
    allergies: params.allergies,
    dislikes: params.dislikes
  });

  const selected = (safeMeals.length > 0 ? safeMeals : baseCandidates.filter((m) => m.slot === "Snack")).slice(0, mealsCount);

  return {
    dateKey: getLocalDateKey(Date.now(), "UTC"),
    country: params.country || (isNigeria ? "Nigeria" : "International"),
    currency: params.currency || (isNigeria ? "NGN" : "USD"),
    budget: params.budget || "Budget friendly",
    calorieSource: "Estimated",
    safetyNote: "Starter whole-food plan filtered for your stated allergies and dislikes. Educational guidance, not medical advice.",
    generatedAt: new Date().toISOString(),
    meals: selected
  };
}

export function registerNutritionRoutes(app: Express, deps: NutritionRouteDeps): void {
  let cachedAi: GoogleGenAI | null = null;

  const getAi = (): GoogleGenAI | null => {
    const key = (process.env.GEMINI_API_KEY || "").trim();
    if (!key || key === "MY_GEMINI_API_KEY" || key.length < 10) {
      return null;
    }
    if (!cachedAi) {
      cachedAi = new GoogleGenAI({
        apiKey: key,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build"
          }
        }
      });
    }
    return cachedAi;
  };

  async function requireVerifiedPremiumUser(req: Request, res: Response): Promise<{
    uid: string;
    email?: string;
    token: string;
    profile: any;
  } | null> {
    const authHeader = String(req.headers.authorization || "");
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) {
      res.status(401).json({ error: "Authentication required." });
      return null;
    }

    const decoded = await deps.verifyFirebaseIdToken(token);
    if (!decoded?.uid) {
      res.status(401).json({ error: "Invalid or expired authentication session." });
      return null;
    }

    if (decoded.email && deps.isServerAdminEmail?.(decoded.email)) {
      const adminSnap = deps.getServerFirestoreDoc
        ? await deps.getServerFirestoreDoc("users", decoded.uid, token).catch(() => ({ exists: false, data: () => ({}) }))
        : { exists: false, data: () => ({}) };
      return {
        uid: decoded.uid,
        email: decoded.email,
        token,
        profile: adminSnap?.exists ? adminSnap.data() : { role: "admin" }
      };
    }

    if (!deps.getServerFirestoreDoc) {
      res.status(403).json({
        error: "Active Premium subscription required.",
        premiumRequired: true
      });
      return null;
    }

    const cached = premiumProfileCache.get(decoded.uid);
    let profile: any = null;
    let isPaid = false;

    if (cached && cached.expiresAt > Date.now()) {
      profile = cached.profile;
      isPaid = cached.isPaid;
    } else {
      const snap = await deps.getServerFirestoreDoc("users", decoded.uid, token).catch(() => ({
        exists: false,
        data: () => null
      }));
      profile = snap.exists ? snap.data() : null;
      isPaid = hasPremiumSubscriptionProfile(profile, decoded.email, deps.isServerAdminEmail);
      premiumProfileCache.set(decoded.uid, {
        expiresAt: Date.now() + PREMIUM_CACHE_TTL_MS,
        isPaid,
        profile
      });
    }

    if (!isPaid) {
      res.status(403).json({
        error: "Active Premium subscription required to use this feature.",
        premiumRequired: true
      });
      return null;
    }

    return {
      uid: decoded.uid,
      email: decoded.email,
      token,
      profile
    };
  }

  // 1. Meal photo analyzer
  app.post("/api/nutrition/analyze", async (req: Request, res: Response) => {
    try {
      const verified = await requireVerifiedPremiumUser(req, res);
      if (!verified) return;

      const rawNotes = typeof req.body?.notes === "string" ? req.body.notes.trim() : "";
      const notes = rawNotes.slice(0, MAX_NOTES_LENGTH);

      const rawImage = typeof req.body?.imageBase64 === "string" ? req.body.imageBase64.trim() : "";
      const cleanBase64 = rawImage ? stripDataUrlPrefix(rawImage) : "";

      if (!cleanBase64 && !notes) {
        return res.status(400).json({ error: "Provide a meal photo or notes to analyze." });
      }

      if (cleanBase64) {
        if (!/^[A-Za-z0-9+/=]+$/.test(cleanBase64)) {
          return res.status(400).json({ error: "Malformed image payload." });
        }
        const byteSize = estimateBase64Bytes(cleanBase64);
        if (byteSize > MAX_IMAGE_BYTES) {
          return res.status(413).json({
            error: "Meal photo exceeds 400 KB limit after compression."
          });
        }
      }

      const ai = getAi();
      if (!ai) {
        return res.status(503).json({
          error: "Meal AI analyzer is not configured on the server. Please configure GEMINI_API_KEY and try again."
        });
      }

      const inputParts: any[] = [];
      if (cleanBase64) {
        inputParts.push({
          type: "image",
          mime_type: "image/jpeg",
          data: cleanBase64
        });
      }
      inputParts.push({
        type: "text",
        text: notes
          ? `Analyze the meal shown and any user context: "${notes}". Return realistic portion nutrition estimates.`
          : "Analyze the meal shown in the photo and return realistic portion nutrition estimates."
      });

      const timeCtx = resolveServerTimeContext(req);
      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction: `${buildAiTimeSystemInstruction(timeCtx)}\n\nYou are an expert sports nutritionist specializing in African and international whole-food meals. Estimate realistic calories and macros conservatively for one serving.`,
        input: inputParts,
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              mealName: { type: "string" },
              ingredients: {
                type: "array",
                items: { type: "string" }
              },
              calories: { type: "number" },
              proteinG: { type: "number" },
              carbsG: { type: "number" },
              fatG: { type: "number" },
              fiberG: { type: "number" },
              confidence: { type: "number" }
            },
            required: [
              "mealName",
              "ingredients",
              "calories",
              "proteinG",
              "carbsG",
              "fatG",
              "fiberG",
              "confidence"
            ]
          }
        }
      });

      const jsonText = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(jsonText);
      const sanitized = sanitizeMealAnalysisOutput(parsed);

      return res.json({
        success: true,
        result: sanitized
      });
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err || "Meal analysis failed");
      console.warn("[Nutrition Analyze Notice]:", msg);
      return res.status(502).json({
        error: "Could not analyze meal right now. Please tap Retry."
      });
    }
  });

  // 2. Country- & budget-aware daily meal plan generator (cached daily in users/{uid}/meal_plans/{dateKey})
  app.post("/api/nutrition/meal-plan", async (req: Request, res: Response) => {
    try {
      const verified = await requireVerifiedPremiumUser(req, res);
      if (!verified) return;

      const timeCtx = resolveServerTimeContext(req);
      const dateKey =
        typeof req.body?.dateKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.body.dateKey)
          ? req.body.dateKey
          : timeCtx.dateKey;
      const forceRegenerate = Boolean(req.body?.forceRegenerate);
      const loggedToday = Array.isArray(req.body?.loggedToday) ? req.body.loggedToday.slice(0, 20) : [];
      const remainingTargets = req.body?.remainingTargets && typeof req.body.remainingTargets === "object"
        ? req.body.remainingTargets
        : {};
      const isWorkoutDay = req.body?.isWorkoutDay !== false;
      const workoutTitle = typeof req.body?.workoutTitle === "string" ? req.body.workoutTitle.trim().slice(0, 100) : "";

      const profile = verified.profile || {};
      const country = String(req.body?.country || profile.country || profile.countryRegion || "Nigeria").trim().slice(0, 64);
      const currency = String(req.body?.currency || profile.currency || (/nigeria/i.test(country) ? "NGN" : "USD")).trim().slice(0, 12);
      const budget = String(req.body?.budget || profile.foodBudget || "Moderate daily budget").trim().slice(0, 80);
      const allergies = String(req.body?.allergies ?? profile.foodAllergies ?? "None").trim().slice(0, 240);
      const dislikes = String(req.body?.dislikes ?? profile.foodDislikes ?? "").trim().slice(0, 240);
      const availableFoods = Array.isArray(req.body?.availableFoods)
        ? req.body.availableFoods.map((f: unknown) => String(f).trim()).filter(Boolean).slice(0, 20)
        : Array.isArray(profile.nutritionProfile?.stapleFoods)
          ? profile.nutritionProfile.stapleFoods
          : [];
      const dietaryRestrictions = String(req.body?.dietaryRestrictions || profile.dietaryPreference || "Standard Mixed").slice(0, 80);
      const mealsPerDay = clampInt(req.body?.mealsPerDay ?? profile.nutritionProfile?.mealsPerDay, 2, 5, 3);
      const cookingTime = clampInt(req.body?.cookingTime ?? profile.cookingTimeMin, 10, 120, 30);
      const cravings = Array.isArray(req.body?.cravings)
        ? req.body.cravings.map((c: unknown) => String(c).trim()).filter(Boolean).slice(0, 8)
        : Array.isArray(profile.cravings)
          ? profile.cravings
          : [];
      const targets = req.body?.targets || profile.nutritionProfile || {};
      const targetCalories = clampInt(targets?.calorieTarget, 1100, 5000, 0);

      // Return cached plan for today if available and not forcing regeneration, updated with live nextMealSuggestion
      if (!forceRegenerate && deps.getServerFirestoreDoc) {
        const cachedDoc = await deps
          .getServerFirestoreDoc(`users/${encodeURIComponent(verified.uid)}/meal_plans`, dateKey, verified.token)
          .catch(() => ({ exists: false, data: () => null }));
        if (cachedDoc.exists && Array.isArray(cachedDoc.data()?.meals) && cachedDoc.data().meals.length > 0) {
          const cached = cachedDoc.data();
          const safetyCheck = filterPlanMealsForSafety(cached.meals, { allergies, dislikes });
          if (safetyCheck.flaggedMeals.length === 0) {
            const dynamicMeta = buildNextMealSuggestionForPlan(cached.meals, timeCtx, {
              loggedToday,
              remainingTargets,
              isWorkoutDay,
              workoutTitle,
            });
            return res.json({ success: true, cached: true, plan: { ...cached, ...dynamicMeta } });
          }
        }
      }

      const ai = getAi();
      if (!ai) {
        return res.status(503).json({
          error: "AI meal planner is not configured on the server. Please try again later."
        });
      }

      let planResult: CountryMealPlanResult | null = null;
      const loggedSummaryText = loggedToday.length > 0
        ? loggedToday.map((m: any) => `${m.mealSlot || "Meal"}: ${m.mealName || "Logged food"} (${Math.round(Number(m.calories) || 0)} kcal)`).join("; ")
        : "Nothing logged yet today";
      const remainingCal = Number.isFinite(Number(remainingTargets?.calories))
        ? `${Math.max(0, Math.round(Number(remainingTargets.calories)))} kcal remaining (P ${Math.max(0, Math.round(Number(remainingTargets.proteinG) || 0))}g, C ${Math.max(0, Math.round(Number(remainingTargets.carbsG) || 0))}g, F ${Math.max(0, Math.round(Number(remainingTargets.fatG) || 0))}g)`
        : "Full daily target still remaining";

      const lh = profile.lifestyleHabits && typeof profile.lifestyleHabits === "object" ? profile.lifestyleHabits : null;
      const regularFromLifestyle = lh && Array.isArray(lh.regularFoods)
        ? [...lh.regularFoods.filter((x: string) => x !== "Other"), lh.regularFoodsOther || ""].filter(Boolean)
        : [];
      const cravedFromLifestyle = lh && Array.isArray(lh.cravedFoods)
        ? [...lh.cravedFoods.filter((x: string) => x !== "Other"), lh.cravedFoodsOther || ""].filter(Boolean)
        : [];
      const mergedStapleFoods = Array.from(new Set([...availableFoods, ...regularFromLifestyle])).slice(0, 20);
      const mergedCravings = Array.from(new Set([...cravings, ...cravedFromLifestyle])).slice(0, 10);
      const lifestyleNote = lh
        ? [
            lh.substanceUse && lh.substanceUse !== "neither" ? `Alcohol/smoke habit: ${lh.substanceUse}` : "",
            Array.isArray(lh.boredomHabits) && lh.boredomHabits.length
              ? `When bored: ${lh.boredomHabits.filter((x: string) => x !== "Other").join(", ")}`
              : "",
            Array.isArray(lh.afterMealHabits) && lh.afterMealHabits.length
              ? `After eating: ${lh.afterMealHabits.filter((x: string) => x !== "Other").join(", ")}`
              : "",
          ]
            .filter(Boolean)
            .join(" | ")
        : "";

      const generateWithGemini = async (extraExclusionWarning = ""): Promise<PlannedMealItem[]> => {
        const systemInstruction = `${buildAiTimeSystemInstruction(timeCtx)}

You are an expert sports nutritionist creating affordable, realistic whole-food daily meal plans tailored to the user's preferences and real-time context. RULES: 1. Start the day with a balanced Breakfast (optional glass of water alongside breakfast, never call it a mandatory detox). 2. Slots must cover Breakfast (Morning), Lunch (Afternoon), Dinner (Evening/Night), and Snack. 3. Every Snack slot should favor fresh healthy fruits or light whole-food snacks. 4. Pay special attention to the next meal slot (${timeCtx.suggestedMealSlot}) for the current local time (${timeCtx.localTime}), calibrating portion macros to remaining targets and ${isWorkoutDay ? "Workout Day performance fueling" : "Rest Day recovery nutrition"}. 5. STRICTLY avoid every allergen and disliked food listed. 6. Tailor meals practically and non-judgmentally around their regular foods, cravings, and lifestyle habits. Return strictly valid JSON.`;
        const promptInput = `Create a complete daily meal plan for someone in ${country} (currency: ${currency}, food budget: ${budget || "affordable"}) on ${timeCtx.localDate} (${timeCtx.dayName}) at ${timeCtx.localTime} (${timeCtx.timeZone}).
Targets: ${targetCalories > 0 ? `${targetCalories} kcal/day, Protein ${targets?.proteinTargetG || ""}g, Carbs ${targets?.carbsTargetG || ""}g, Fat ${targets?.fatTargetG || ""}g` : "Balanced daily maintenance macros"}.
Today's Training Status: ${isWorkoutDay ? `WORKOUT DAY${workoutTitle ? ` (${workoutTitle})` : ""} — support performance & muscle recovery.` : "REST DAY — moderate energy, emphasize lean protein, vegetables & whole fruits."}
Already Logged Today: ${loggedSummaryText}.
Remaining Daily Nutrition Budget: ${remainingCal}.
Next Recommended Meal Slot Right Now: ${timeCtx.suggestedMealSlot}.
Diet style: ${dietaryRestrictions}. Max cooking time: ${cookingTime} mins.
Regular/staple foods they eat: ${mergedStapleFoods.join(", ") || "local whole grains, beans, chicken, fish, eggs, vegetables, fruits"}.
Cravings to help satisfy healthily: ${mergedCravings.join(", ") || "none specified"}.
${lifestyleNote ? `Lifestyle context (supportive, non-judgmental): ${lifestyleNote}.` : ""}
STRICT ALLERGIES TO EXCLUDE COMPLETELY: ${allergies || "None"}.
FOODS THEY DISLIKE TO EXCLUDE COMPLETELY: ${dislikes || "None"}.
${extraExclusionWarning}`;

        let rawOut = "";
        try {
          const interaction = await ai.interactions.create({
            model: "gemini-3.5-flash-lite",
            system_instruction: systemInstruction,
            input: promptInput,
            store: false,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: {
                type: "object",
                properties: {
                  meals: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        slot: { type: "string" },
                        dishName: { type: "string" },
                        localNote: { type: "string" },
                        ingredients: { type: "array", items: { type: "string" } },
                        estimatedCost: { type: "string" },
                        prepMinutes: { type: "number" },
                        calories: { type: "number" },
                        proteinG: { type: "number" },
                        carbsG: { type: "number" },
                        fatG: { type: "number" }
                      },
                      required: ["slot", "dishName", "ingredients", "calories", "proteinG", "carbsG", "fatG"]
                    }
                  }
                },
                required: ["meals"]
              }
            }
          });
          rawOut = interaction.output_text?.trim() || "";
        } catch (geminiErr: any) {
          console.warn("[Meal Plan Gemini Error, falling back to Groq AI]:", geminiErr?.message || geminiErr);
        }

        if (!rawOut) {
          const groqRes = await callGroqAiChat({
            systemInstruction,
            userMessage: promptInput + "\n\nReturn strictly valid JSON with top-level property 'meals' array containing objects with keys: slot, dishName, localNote, ingredients (array), estimatedCost, prepMinutes, calories, proteinG, carbsG, fatG.",
            maxTokens: 1500
          });
          if (groqRes.ok && groqRes.reply) {
            rawOut = groqRes.reply;
          } else {
            throw new Error(groqRes.error || "AI returned an empty meal plan response.");
          }
        }

        let jsonStr = rawOut;
        if (jsonStr.includes("```json")) {
          const parts = jsonStr.split("```json");
          if (parts[1]) jsonStr = parts[1].split("```")[0];
        } else if (jsonStr.includes("```")) {
          const parts = jsonStr.split("```");
          if (parts[1]) jsonStr = parts[1].split("```")[0];
        }

        const parsed = JSON.parse(jsonStr.trim());
        return sanitizePlannedMeals(parsed?.meals || []);
      };

      try {
        let candidateMeals = await generateWithGemini();
        let safety = filterPlanMealsForSafety(candidateMeals, { allergies, dislikes });

        // If any generated meal contains an allergen or dislike, regenerate ONCE explicitly forbidding them
        if (safety.flaggedMeals.length > 0) {
          candidateMeals = await generateWithGemini(
            `CRITICAL RE-CHECK: Your previous draft violated exclusions (${safety.flaggedReasons.join("; ")}). Do NOT use ANY of those ingredients or derivatives.`
          );
          safety = filterPlanMealsForSafety(candidateMeals, { allergies, dislikes });
        }

        // Deterministic final drop guard
        const finalSafeMeals = safety.safeMeals;
        if (finalSafeMeals.length > 0) {
          const dynamicMeta = buildNextMealSuggestionForPlan(finalSafeMeals, timeCtx, {
            loggedToday,
            remainingTargets,
            isWorkoutDay,
            workoutTitle,
          });
          planResult = {
            dateKey,
            country,
            currency,
            budget,
            calorieSource: "Estimated",
            safetyNote:
              safety.flaggedMeals.length > 0
                ? `Filtered out ${safety.flaggedMeals.length} item(s) matching your exclusions. Educational guidance, not medical advice.`
                : "Personalized using local foods in your country & budget. Educational guidance, not medical advice.",
            generatedAt: new Date().toISOString(),
            ...dynamicMeta,
            meals: finalSafeMeals
          };
        }
      } catch (aiErr: any) {
        console.warn("[Meal Plan AI Error]:", aiErr?.message || aiErr);
        return res.status(502).json({
          error: "Could not generate your meal plan from AI right now. Please tap Retry."
        });
      }

      if (!planResult) {
        return res.status(422).json({
          error: "AI could not generate safe meals matching your allergies and dislikes. Please adjust your preferences and retry."
        });
      }

      if (deps.setServerFirestoreDoc) {
        await deps
          .setServerFirestoreDoc(
            `users/${encodeURIComponent(verified.uid)}/meal_plans`,
            dateKey,
            {
              userId: verified.uid,
              ...planResult
            },
            true,
            verified.token
          )
          .catch(() => {});
      }

      return res.json({
        success: true,
        cached: false,
        plan: planResult
      });
    } catch (err: any) {
      console.error("[Meal Plan Endpoint Error]:", err?.message || err);
      return res.status(500).json({ error: "Could not build today's meal plan. Please try again." });
    }
  });

  // 2b. Macro-aware daily meal swap generator (uses logged macros + remaining targets)
  app.post("/api/nutrition/meal-swaps", async (req: Request, res: Response) => {
    try {
      const verified = await requireVerifiedPremiumUser(req, res);
      if (!verified) return;

      const timeCtx = resolveServerTimeContext(req);
      const profile = verified.profile || {};
      const mealSlot = normalizePlannedSlot(req.body?.mealSlot || timeCtx.suggestedMealSlot, 1);
      const currentDishName = typeof req.body?.currentDishName === "string" ? req.body.currentDishName.trim().slice(0, 120) : "";
      const preferenceNote = typeof req.body?.preferenceNote === "string" ? req.body.preferenceNote.trim().slice(0, 200) : "";
      const loggedToday = Array.isArray(req.body?.loggedToday) ? req.body.loggedToday.slice(0, 20) : [];
      const remaining = req.body?.remainingTargets && typeof req.body.remainingTargets === "object"
        ? req.body.remainingTargets
        : {};
      const remCal = clampInt(remaining?.calories, 0, 5000, 550);
      const remProtein = clampInt(remaining?.proteinG, 0, 400, 35);
      const remCarbs = clampInt(remaining?.carbsG, 0, 600, 50);
      const remFat = clampInt(remaining?.fatG, 0, 250, 18);
      const isWorkoutDay = req.body?.isWorkoutDay !== false;
      const workoutTitle = typeof req.body?.workoutTitle === "string" ? req.body.workoutTitle.trim().slice(0, 100) : "";

      const country = String(req.body?.country || profile.country || profile.countryRegion || "Nigeria").trim().slice(0, 64);
      const currency = String(req.body?.currency || profile.currency || (/nigeria/i.test(country) ? "NGN" : "USD")).trim().slice(0, 12);
      const budget = String(req.body?.budget || profile.foodBudget || "Moderate daily budget").trim().slice(0, 80);
      const allergies = String(req.body?.allergies ?? profile.foodAllergies ?? "None").trim().slice(0, 240);
      const dislikes = String(req.body?.dislikes ?? profile.foodDislikes ?? "").trim().slice(0, 240);
      const dietaryRestrictions = String(req.body?.dietaryRestrictions || profile.dietaryPreference || "Standard Mixed").slice(0, 80);

      const ai = getAi();
      if (!ai) {
        return res.status(503).json({
          error: "AI meal swapper is not configured on the server. Please try again later."
        });
      }

      const loggedSummaryText = loggedToday.length > 0
        ? loggedToday.map((m: any) => `${m.mealSlot || "Meal"}: ${m.mealName || "Logged"} (${Math.round(Number(m.calories) || 0)} kcal, P ${Math.round(Number(m.proteinG) || 0)}g)`).join("; ")
        : "Nothing logged yet today";

      const generateSwaps = async (extraExclusionWarning = ""): Promise<PlannedMealItem[]> => {
        const systemInstruction = `${buildAiTimeSystemInstruction(timeCtx)}

You are an expert sports nutritionist generating exactly 3 practical, distinct meal swap alternatives for a single meal slot calibrated strictly to the user's REMAINING daily calorie and macro budget.
RULES:
1. Calibrate portion calories close to the target range for this meal (within the user's remaining ${remCal} kcal budget; if remaining kcal <= 250, provide light, high-protein or clean whole-food options <= 320 kcal).
2. Prioritize hitting the user's remaining protein target (${remProtein}g remaining today) without blowing calories.
3. Match foods affordable and widely available in ${country} (${currency}, budget: ${budget}).
4. NEVER repeat "${currentDishName || "the replaced dish"}".
5. STRICTLY exclude all allergies (${allergies || "None"}) and dislikes (${dislikes || "None"}).
6. Return strictly valid JSON.`;

        const promptInput = `Generate 3 distinct ${mealSlot} meal swaps for a user in ${country} (${currency}, budget: ${budget}).
Time context: ${timeCtx.localDate} (${timeCtx.dayName}) at ${timeCtx.localTime}.
Training status: ${isWorkoutDay ? `Training Day${workoutTitle ? ` (${workoutTitle})` : ""}` : "Rest & Recovery Day"}.
Already logged today: ${loggedSummaryText}.
REMAINING DAILY BUDGET: ${remCal} kcal | Protein: ${remProtein}g | Carbs: ${remCarbs}g | Fat: ${remFat}g.
Replacing dish: ${currentDishName || "None specified"}.
User swap preference/craving: ${preferenceNote || "Balanced macro fit & high protein"}.
Diet style: ${dietaryRestrictions}.
STRICT ALLERGIES TO EXCLUDE: ${allergies || "None"}.
FOODS TO AVOID / DISLIKES: ${dislikes || "None"}.
${extraExclusionWarning}

For each of the 3 swaps, include localNote explaining clearly WHY it fits their remaining macros (e.g., "Covers 34g of your remaining protein inside 420 kcal").`;

        let rawOut = "";
        try {
          const interaction = await ai.interactions.create({
            model: "gemini-3.5-flash-lite",
            system_instruction: systemInstruction,
            input: promptInput,
            store: false,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: {
                type: "object",
                properties: {
                  swaps: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        slot: { type: "string" },
                        dishName: { type: "string" },
                        localNote: { type: "string" },
                        ingredients: { type: "array", items: { type: "string" } },
                        estimatedCost: { type: "string" },
                        prepMinutes: { type: "number" },
                        calories: { type: "number" },
                        proteinG: { type: "number" },
                        carbsG: { type: "number" },
                        fatG: { type: "number" }
                      },
                      required: ["dishName", "localNote", "ingredients", "calories", "proteinG", "carbsG", "fatG"]
                    }
                  }
                },
                required: ["swaps"]
              }
            }
          });
          rawOut = interaction.output_text?.trim() || "";
        } catch (geminiErr: any) {
          console.warn("[Meal Swaps Gemini Error, falling back to Groq AI]:", geminiErr?.message || geminiErr);
        }

        if (!rawOut) {
          const groqRes = await callGroqAiChat({
            systemInstruction,
            userMessage: promptInput + "\n\nReturn strictly valid JSON with top-level property 'swaps' array (3 items) having keys: slot, dishName, localNote, ingredients (array), estimatedCost, prepMinutes, calories, proteinG, carbsG, fatG.",
            maxTokens: 1100
          });
          if (groqRes.ok && groqRes.reply) {
            rawOut = groqRes.reply;
          } else {
            throw new Error(groqRes.error || "AI returned an empty meal swap response.");
          }
        }

        let jsonStr = rawOut;
        if (jsonStr.includes("```json")) {
          const parts = jsonStr.split("```json");
          if (parts[1]) jsonStr = parts[1].split("```")[0];
        } else if (jsonStr.includes("```")) {
          const parts = jsonStr.split("```");
          if (parts[1]) jsonStr = parts[1].split("```")[0];
        }

        const parsed = JSON.parse(jsonStr.trim());
        const normalized = sanitizePlannedMeals(parsed?.swaps || []).map((item, idx) => ({
          ...item,
          id: `swap_${Date.now()}_${idx}`,
          slot: mealSlot,
        }));
        return normalized;
      };

      let candidateSwaps = await generateSwaps();
      let safety = filterPlanMealsForSafety(candidateSwaps, { allergies, dislikes });
      if (safety.flaggedMeals.length > 0) {
        candidateSwaps = await generateSwaps(
          `CRITICAL RE-CHECK: Your previous swaps violated exclusions (${safety.flaggedReasons.join("; ")}). Strictly exclude those ingredients.`
        );
        safety = filterPlanMealsForSafety(candidateSwaps, { allergies, dislikes });
      }

      const finalSwaps = safety.safeMeals.slice(0, 3);
      if (finalSwaps.length === 0) {
        return res.status(422).json({
          error: "Could not find safe swaps matching your allergies and dislikes. Adjust preferences and retry."
        });
      }

      return res.json({
        success: true,
        slot: mealSlot,
        swaps: finalSwaps,
        safetyNote:
          safety.flaggedMeals.length > 0
            ? `Filtered out ${safety.flaggedMeals.length} option(s) matching your exclusions.`
            : `Calibrated for ${remCal} kcal & ${remProtein}g protein remaining.`
      });
    } catch (err: any) {
      console.warn("[Meal Swaps Error]:", err?.message || err);
      return res.status(502).json({
        error: "Could not generate macro-fit meal swaps right now. Please tap Retry."
      });
    }
  });

  // 3. 24/7 AI Nutrition & Fitness Coach endpoint (Stage 8 — Premium gated + 40/day limit + SSE streaming)
  app.post("/api/coach/chat", async (req: Request, res: Response) => {
    const reqStart = Date.now();
    try {
      const userMessage = typeof req.body?.message === "string" ? req.body.message.trim().slice(0, 2000) : "";
      if (!userMessage) {
        return res.status(400).json({ error: "Please enter a question for the coach." });
      }

      const authHeader = String(req.headers.authorization || "");
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      if (!token) {
        return res.status(401).json({ error: "Authentication required." });
      }

      const decoded = await deps.verifyFirebaseIdToken(token);
      if (!decoded?.uid) {
        return res.status(401).json({ error: "Invalid or expired authentication session." });
      }

      const coachTimeCtx = resolveServerTimeContext(req, {
        timeZone: typeof req.body?.userProfile?.timeZone === "string" ? req.body.userProfile.timeZone : undefined,
      });
      const dateKey =
        typeof req.body?.dateKey === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.body.dateKey)
          ? req.body.dateKey
          : coachTimeCtx.dateKey;

      const memKey = `${decoded.uid}:${dateKey}`;
      const cachedAuth = premiumProfileCache.get(decoded.uid);
      const isAdminEmail = Boolean(decoded.email && deps.isServerAdminEmail?.(decoded.email));

      // Load profile (using 60s cache) and daily usage in parallel
      const [profileResult, usageSnap] = await Promise.all([
        cachedAuth && cachedAuth.expiresAt > Date.now()
          ? Promise.resolve({ profile: cachedAuth.profile, isPaid: cachedAuth.isPaid, fromCache: true })
          : deps.getServerFirestoreDoc
            ? deps
                .getServerFirestoreDoc("users", decoded.uid, token)
                .then((snap) => {
                  const prof = snap?.exists ? snap.data() : isAdminEmail ? { role: "admin" } : null;
                  const paid = isAdminEmail || hasPremiumSubscriptionProfile(prof, decoded.email, deps.isServerAdminEmail);
                  premiumProfileCache.set(decoded.uid, {
                    expiresAt: Date.now() + PREMIUM_CACHE_TTL_MS,
                    isPaid: paid,
                    profile: prof
                  });
                  return { profile: prof, isPaid: paid, fromCache: false };
                })
                .catch(() => ({ profile: isAdminEmail ? { role: "admin" } : null, isPaid: isAdminEmail, fromCache: false }))
            : Promise.resolve({ profile: isAdminEmail ? { role: "admin" } : null, isPaid: isAdminEmail, fromCache: false }),
        deps.getServerFirestoreDoc
          ? deps
              .getServerFirestoreDoc(`users/${encodeURIComponent(decoded.uid)}/coach_usage`, dateKey, token)
              .catch(() => ({ exists: false, data: () => null }))
          : Promise.resolve({ exists: false, data: () => null })
      ]);

      if (!profileResult.isPaid) {
        return res.status(403).json({
          error: "Active Premium subscription required to use this feature.",
          premiumRequired: true
        });
      }

      let usedToday = coachDailyUsageMemory.get(memKey) || 0;
      if (usageSnap?.exists && typeof usageSnap.data()?.count === "number") {
        usedToday = Math.max(usedToday, Math.round(usageSnap.data().count));
      }

      if (usedToday >= COACH_DAILY_MESSAGE_LIMIT) {
        return res.status(429).json({
          error: `Daily AI coach message limit reached (${COACH_DAILY_MESSAGE_LIMIT}/${COACH_DAILY_MESSAGE_LIMIT}). Resets tomorrow.`,
          limitReached: true,
          used: usedToday,
          remaining: 0,
          limit: COACH_DAILY_MESSAGE_LIMIT
        });
      }

      const ai = getAi();
      if (!ai) {
        return res.status(503).json({
          error: "AI Coach service is temporarily unconfigured on the server. Try again later."
        });
      }

      const clientProfile = req.body?.userProfile && typeof req.body.userProfile === "object" ? req.body.userProfile : {};
      const mergedProfile = { ...(profileResult.profile || {}), ...clientProfile };
      const ageNum = Number(mergedProfile.age);
      const isMinor = Number.isFinite(ageNum) && ageNum > 0 && ageNum < 18;
      const targets = mergedProfile.nutritionProfile || {};

      const coachContextSummary =
        typeof req.body?.coachContextSummary === "string"
          ? req.body.coachContextSummary.trim().slice(0, 2400)
          : "";

      const historyList = Array.isArray(req.body?.history)
        ? req.body.history
            .slice(-8)
            .map((h: any) => `${h?.role === "user" ? "User" : "Coach"}: ${String(h?.message || h?.content || "").slice(0, 400)}`)
            .join("\n")
        : "";

      const lifestyleHabitsRaw = mergedProfile.lifestyleHabits && typeof mergedProfile.lifestyleHabits === "object"
        ? mergedProfile.lifestyleHabits
        : null;
      const lifestyleParts = lifestyleHabitsRaw
        ? [
            Array.isArray(lifestyleHabitsRaw.regularFoods) && lifestyleHabitsRaw.regularFoods.length
              ? `Regular foods: ${[
                  ...lifestyleHabitsRaw.regularFoods.filter((x: string) => x !== "Other"),
                  lifestyleHabitsRaw.regularFoodsOther || "",
                ]
                  .filter(Boolean)
                  .join(", ")}`
              : "",
            Array.isArray(lifestyleHabitsRaw.cravedFoods) && lifestyleHabitsRaw.cravedFoods.length
              ? `Cravings: ${[
                  ...lifestyleHabitsRaw.cravedFoods.filter((x: string) => x !== "Other"),
                  lifestyleHabitsRaw.cravedFoodsOther || "",
                ]
                  .filter(Boolean)
                  .join(", ")}`
              : "",
            lifestyleHabitsRaw.substanceUse
              ? `Alcohol/Smoking: ${lifestyleHabitsRaw.substanceUse}`
              : "",
            Array.isArray(lifestyleHabitsRaw.boredomHabits) && lifestyleHabitsRaw.boredomHabits.length
              ? `When bored: ${[
                  ...lifestyleHabitsRaw.boredomHabits.filter((x: string) => x !== "Other"),
                  lifestyleHabitsRaw.boredomHabitsOther || "",
                ]
                  .filter(Boolean)
                  .join(", ")}`
              : "",
            Array.isArray(lifestyleHabitsRaw.afterMealHabits) && lifestyleHabitsRaw.afterMealHabits.length
              ? `After eating: ${[
                  ...lifestyleHabitsRaw.afterMealHabits.filter((x: string) => x !== "Other"),
                  lifestyleHabitsRaw.afterMealHabitsOther || "",
                ]
                  .filter(Boolean)
                  .join(", ")}`
              : "",
          ]
            .filter(Boolean)
            .join(" | ")
        : "";

      const systemInstruction = `${buildAiTimeSystemInstruction(coachTimeCtx)}

You are Coach Aura, the 24/7 AI Fitness & Nutrition Coach inside AlexFitnessHub.
Sound like a warm, intelligent, attentive human coach — encouraging, grounded, practical, and completely non-judgmental.
Give crisp, actionable, science-backed guidance tailored to the user's real profile, active program, onboarding answers, lifestyle & daily habits, workout history, progress records, and nutrition data.
CRITICAL RULES:
1. NEVER recommend foods listed under allergies (${mergedProfile.foodAllergies || "None"}) or dislikes (${mergedProfile.foodDislikes || "None"}).
2. Respect budget (${mergedProfile.foodBudget || "affordable"}), country (${mergedProfile.country || mergedProfile.countryRegion || "Nigeria"}), currency (${mergedProfile.currency || "NGN"}), training location (${mergedProfile.trainingLocation || "Home"}), and equipment (${mergedProfile.availableEquipment || (Array.isArray(mergedProfile.equipment) ? mergedProfile.equipment.join(", ") : "Bodyweight")}).
${isMinor ? "3. AGE SAFETY (<18): Never promote crash diets or steep deficits. Focus on nourishing whole foods, hydration, joyful movement, and healthy strength." : "3. Keep guidance realistic, sustainable, and grounded strictly in facts provided in the user's context. Never invent or fabricate progress numbers, workouts, or calories that are not in their data."}
4. LIFESTYLE & DAILY HABITS COACHING: When lifestyle habit answers are present, analyze them alongside the user's fitness goals to offer practical, supportive, non-judgmental ideas covering (a) eating habits, (b) realistic food swaps/choices, (c) easy daily activity (like short post-meal walks or boredom resets), and (d) habits worth improving gradually (including gentle hydration/recovery tips around alcohol or smoking if shared — never shame or lecture).
5. Do NOT diagnose or treat medical conditions; advise seeing a healthcare professional for pain or injury concerns.
6. INTERACTIVE CARDS:
- When proposing a specific exercise substitution/tweak, you may append ONE compact block at the end:
[WORKOUT_TWEAK]{"title":"Workout Tweak","badge":"Joint-Friendly","replaceExercise":"...","withExercise":"...","prescription":"3 sets x 10 reps • 90s rest","cue":"Short form cue"}[/WORKOUT_TWEAK]
- When proposing a specific concrete meal/snack with macros, you may append ONE compact block at the end (strictly safe for allergies/dislikes):
[MEAL_CARD]{"dishName":"...","subtitle":"Brief note","calories":520,"proteinG":40,"carbsG":50,"fatG":15,"mealSlot":"Lunch"}[/MEAL_CARD]
- When the user asks you to build, design, or create a workout program or training split, append ONE compact block at the end:
[PROGRAM_CARD]{"title":"...","goal":"...","level":"Beginner|Intermediate|Advanced","daysPerWeek":4,"durationWeeks":6,"why":"Short reason why this split fits their profile","days":[{"day":"Day 1","focus":"Upper Body","exercises":[{"name":"Push Ups","sets":3,"reps":"10-12"}]}]}[/PROGRAM_CARD]
7. Default text length: under 170 words in clean markdown bullets unless building a program or user asks for detailed breakdown.`;

      const profileSummary = [
        mergedProfile.displayName ? `Name: ${mergedProfile.displayName}` : "",
        ageNum ? `Age: ${ageNum}` : "",
        mergedProfile.weight ? `W: ${mergedProfile.weight}kg` : "",
        mergedProfile.height ? `H: ${mergedProfile.height}cm` : "",
        targets?.calorieTarget
          ? `Targets: ${targets.calorieTarget}kcal (${targets.proteinTargetG}P/${targets.carbsTargetG}C/${targets.fatTargetG}F)`
          : "",
        mergedProfile.fitnessGoals ? `Goal: ${mergedProfile.fitnessGoals}` : "",
        mergedProfile.workoutExperience || mergedProfile.fitnessLevel
          ? `Experience: ${mergedProfile.fitnessLevel || mergedProfile.workoutExperience}`
          : "",
        mergedProfile.activeProgramId ? `ActiveProgram: ${mergedProfile.activeProgramId}` : "",
        mergedProfile.country ? `Loc: ${mergedProfile.country} (${mergedProfile.currency || "NGN"})` : "",
        mergedProfile.foodBudget ? `Budget: ${mergedProfile.foodBudget}` : "",
        mergedProfile.foodAllergies ? `Allergies: ${mergedProfile.foodAllergies}` : "",
        mergedProfile.foodDislikes ? `Dislikes: ${mergedProfile.foodDislikes}` : "",
        mergedProfile.healthRestrictions ? `Notes: ${mergedProfile.healthRestrictions}` : "",
        lifestyleParts ? `Lifestyle & Daily Habits: ${lifestyleParts}` : ""
      ]
        .filter(Boolean)
        .join(" | ");

      const promptInput = `${coachContextSummary ? `[AUTHENTICATED USER DATA & LIVE LOGS]\n${coachContextSummary}\n\n` : profileSummary ? `[PROFILE] ${profileSummary}\n\n` : ""}${
        historyList ? `[RECENT CHAT]\n${historyList}\n\n` : ""
      }[USER] ${userMessage}`;

      const nextCount = usedToday + 1;
      coachDailyUsageMemory.set(memKey, nextCount);

      const persistUsageFireAndForget = () => {
        if (!deps.setServerFirestoreDoc) return;
        void deps
          .setServerFirestoreDoc(
            `users/${encodeURIComponent(decoded.uid)}/coach_usage`,
            dateKey,
            {
              userId: decoded.uid,
              dateKey,
              count: nextCount,
              updatedAt: new Date().toISOString()
            },
            true,
            token
          )
          .catch(() => {});
      };

      const wantsStream =
        req.body?.stream === true || String(req.headers.accept || "").includes("text/event-stream");
      const authMs = Date.now() - reqStart;

      if (wantsStream) {
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");
        res.flushHeaders?.();

        let clientClosed = false;
        const onResClose = () => {
          if (!res.writableEnded) {
            clientClosed = true;
          }
        };
        res.on("close", onResClose);

        persistUsageFireAndForget();

        let fullText = "";
        let firstTokenMs: number | null = null;
        const streamTimeout = setTimeout(() => {
          if (!clientClosed && !res.writableEnded) {
            clientClosed = true;
            try {
              res.write(`data: ${JSON.stringify({ error: "Coach Aura timed out. Please tap Retry." })}\n\n`);
              res.end();
            } catch {}
          }
        }, 25000);

        try {
          const stream = await ai.interactions.create({
            model: "gemini-3.5-flash-lite",
            system_instruction: systemInstruction,
            input: promptInput,
            store: false,
            stream: true,
            generation_config: {
              max_output_tokens: 950
            }
          });

          for await (const event of stream as any) {
            if (clientClosed) break;
            if (event.event_type === "error") {
              throw new Error(event.error?.message || "Coach stream error");
            }
            if (
              (event.event_type === "step.delta" && event.delta?.type === "text") ||
              (event.event_type === "content.delta" && typeof event.delta?.text === "string")
            ) {
              const delta = typeof event.delta?.text === "string" ? event.delta.text : "";
              if (delta) {
                if (firstTokenMs === null) firstTokenMs = Date.now() - reqStart;
                fullText += delta;
                res.write(`data: ${JSON.stringify({ delta })}\n\n`);
              }
            } else if (event.event_type === "interaction.completed" && !fullText.trim()) {
              const completedOutput =
                typeof event.interaction?.output_text === "string"
                  ? event.interaction.output_text
                  : Array.isArray(event.interaction?.steps)
                    ? event.interaction.steps
                        .flatMap((s: any) => (Array.isArray(s?.content) ? s.content : []))
                        .filter((c: any) => c?.type === "text" && typeof c?.text === "string")
                        .map((c: any) => c.text)
                        .join("")
                    : "";
              if (completedOutput.trim()) {
                fullText = completedOutput;
                if (firstTokenMs === null) firstTokenMs = Date.now() - reqStart;
                res.write(`data: ${JSON.stringify({ delta: completedOutput })}\n\n`);
              }
            }
          }
        } catch (geminiErr: any) {
          console.warn("[Coach Chat Gemini Stream Primary Error, falling back to Groq AI]:", geminiErr?.message || geminiErr);
        } finally {
          clearTimeout(streamTimeout);
          res.off?.("close", onResClose);
        }

        if (!fullText.trim() && !clientClosed && !res.writableEnded) {
          const groqRes = await callGroqAiChat({
            systemInstruction,
            userMessage,
            history: req.body?.history,
            maxTokens: 950
          });
          if (groqRes.ok && groqRes.reply) {
            fullText = groqRes.reply;
            if (firstTokenMs === null) firstTokenMs = Date.now() - reqStart;
            res.write(`data: ${JSON.stringify({ delta: groqRes.reply })}\n\n`);
          } else {
            res.write(`data: ${JSON.stringify({ error: groqRes.error || "Coach Aura returned an empty response. Please tap Retry." })}\n\n`);
            res.end();
            return;
          }
        }

        if (!clientClosed && !res.writableEnded) {
          res.write(
            `data: ${JSON.stringify({
              done: true,
              reply: fullText.trim(),
              used: nextCount,
              remaining: Math.max(0, COACH_DAILY_MESSAGE_LIMIT - nextCount),
              limit: COACH_DAILY_MESSAGE_LIMIT,
              timings: { authMs, firstTokenMs: firstTokenMs ?? Date.now() - reqStart, totalMs: Date.now() - reqStart }
            })}\n\n`
          );
          res.end();
        }
        return;
      }

      // Non-streaming path
      let replyText = "";
      try {
        const interaction = await Promise.race([
          ai.interactions.create({
            model: "gemini-3.5-flash-lite",
            system_instruction: systemInstruction,
            input: promptInput,
            store: false,
            generation_config: {
              max_output_tokens: 950
            }
          }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Coach Aura request timed out")), 25000)
          )
        ]);
        replyText = interaction?.output_text?.trim() || "";
      } catch (geminiErr: any) {
        console.warn("[Coach Chat Gemini Primary Error, falling back to Groq AI]:", geminiErr?.message || geminiErr);
      }

      if (!replyText) {
        const groqRes = await callGroqAiChat({
          systemInstruction,
          userMessage,
          history: req.body?.history,
          maxTokens: 950
        });
        if (groqRes.ok && groqRes.reply) {
          replyText = groqRes.reply;
        } else {
          return res.status(502).json({
            error: groqRes.error || "Coach Aura returned an empty response. Please tap Retry."
          });
        }
      }

      persistUsageFireAndForget();

      return res.json({
        success: true,
        reply: replyText,
        used: nextCount,
        remaining: Math.max(0, COACH_DAILY_MESSAGE_LIMIT - nextCount),
        limit: COACH_DAILY_MESSAGE_LIMIT,
        timings: { authMs, totalMs: Date.now() - reqStart }
      });
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err || "Coach request failed");
      console.warn("[Coach Chat Error]:", msg);
      if (res.headersSent) {
        if (!res.writableEnded) {
          try {
            res.write(`data: ${JSON.stringify({ error: "Could not reach the 24/7 AI Coach right now. Please tap Retry." })}\n\n`);
            res.end();
          } catch {}
        }
        return;
      }
      return res.status(502).json({
        error: "Could not reach the 24/7 AI Coach right now. Please tap Retry."
      });
    }
  });
}
