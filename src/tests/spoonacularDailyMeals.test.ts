import test from "node:test";
import assert from "node:assert/strict";
import {
  clearSpoonacularCachesForTest,
  getDailySpoonacularMeals,
  getGoalMealFilters,
  normalizeSpoonacularGoal,
  normalizeSpoonacularRecipe,
  setSpoonacularPickIdStore,
  SPOONACULAR_MAX_CACHE_TTL_MS,
  type SpoonacularDailyPickIds,
} from "../server/spoonacularRoutes";
import { isReadOnlyExternalNutritionSource } from "../services/nutritionCatalogService";

function mockRecipe(id: number, title: string, calories: number, protein: number) {
  return {
    id,
    title,
    image: `https://img.spoonacular.com/recipes/${id}-556x370.jpg`,
    readyInMinutes: 20,
    servings: 1,
    summary: `<p>Healthy <b>${title}</b> bowl.</p>`,
    sourceUrl: `https://example.com/recipes/${id}`,
    spoonacularSourceUrl: `https://spoonacular.com/recipes/${id}`,
    extendedIngredients: [{ name: "chicken breast", amount: 150, unit: "g", original: "150g chicken breast" }],
    analyzedInstructions: [{ steps: [{ step: "Cook thoroughly and serve warm." }] }],
    nutrition: {
      nutrients: [
        { name: "Calories", amount: calories },
        { name: "Protein", amount: protein },
        { name: "Carbohydrates", amount: 32 },
        { name: "Fat", amount: 10 },
        { name: "Fiber", amount: 6 },
      ],
    },
  };
}

test("Spoonacular cache TTL is strictly <= 1 hour and goal filters apply meal type, calorie, and protein bounds", () => {
  assert.ok(SPOONACULAR_MAX_CACHE_TTL_MS <= 60 * 60 * 1000);
  assert.equal(normalizeSpoonacularGoal("Weight Loss"), "weight_loss");
  assert.equal(normalizeSpoonacularGoal("muscle building"), "muscle_building");
  assert.equal(normalizeSpoonacularGoal("maintain"), "both");

  const wl = getGoalMealFilters("weight_loss");
  const mb = getGoalMealFilters("muscle_building");
  assert.equal(wl.breakfast.type, "breakfast");
  assert.equal(wl.lunch.type, "main course");
  assert.ok(wl.lunch.maxCalories < mb.lunch.maxCalories);
  assert.ok(mb.dinner.minProtein > wl.dinner.minProtein);
});

test("Spoonacular normalization keeps title, photo, and nutrition strictly from the same recipe", () => {
  const raw = mockRecipe(101, "Grilled Salmon Salad", 410, 36);
  const dto = normalizeSpoonacularRecipe(raw, "lunch");
  assert.ok(dto);
  assert.equal(dto.source, "spoonacular");
  assert.equal(dto.title, "Grilled Salmon Salad");
  assert.equal(dto.image, "https://img.spoonacular.com/recipes/101-556x370.jpg");
  assert.equal(dto.calories, 410);
  assert.equal(dto.proteinG, 36);
  assert.equal(dto.sourceUrl, "https://example.com/recipes/101");
  assert.equal(dto.ingredients.length, 1);
  assert.equal(dto.steps[0], "Cook thoroughly and serve warm.");
});

test("Spoonacular daily picks persist IDs only and share <=1h cache across users with the same goal", async () => {
  clearSpoonacularCachesForTest();
  process.env.SPOONACULAR_API_KEY = "test_key_for_unit_test";

  let savedPickDoc: SpoonacularDailyPickIds | null = null;
  setSpoonacularPickIdStore({
    async get() {
      return savedPickDoc;
    },
    async set(picks) {
      savedPickDoc = picks;
    },
  });

  let callCount = 0;
  const mockFetch = (async (input: any) => {
    callCount++;
    const u = String(input);
    if (u.includes("type=breakfast")) {
      return new Response(
        JSON.stringify({ results: [mockRecipe(1, "Greek Yogurt Bowl", 320, 22)] }),
        { status: 200, headers: { "x-api-quota-left": "140" } }
      );
    }
    return new Response(
      JSON.stringify({
        results: [
          mockRecipe(2, "Turkey Quinoa Plate", 450, 38),
          mockRecipe(3, "Herb Chicken & Greens", 430, 42),
        ],
      }),
      { status: 200, headers: { "x-api-quota-left": "138" } }
    );
  }) as typeof fetch;

  const first = await getDailySpoonacularMeals({
    goal: "weight_loss",
    dateKey: "2027-01-01",
    fetchImpl: mockFetch,
  });
  assert.equal(first.fromCache, false);
  assert.equal(first.meals.length, 3);
  assert.equal(callCount, 2);
  assert.ok(first.meals.some((m) => m.mealType === "breakfast"));
  assert.ok(first.meals.some((m) => m.mealType === "lunch"));
  assert.ok(first.meals.some((m) => m.mealType === "dinner"));
  // Ensure lunch and dinner are distinct recipes
  const lunch = first.meals.find((m) => m.mealType === "lunch")!;
  const dinner = first.meals.find((m) => m.mealType === "dinner")!;
  assert.notEqual(lunch.id, dinner.id);

  // Verify ONLY recipe IDs were persisted (no titles, images, steps, or nutrition)
  assert.ok(savedPickDoc);
  const persistedKeys = Object.keys(savedPickDoc!).sort();
  assert.deepEqual(persistedKeys, [
    "breakfastId",
    "dateKey",
    "dinnerId",
    "goal",
    "lunchId",
    "updatedAt",
  ]);

  // Second request for the same day & goal hits shared cache (0 extra API calls)
  const second = await getDailySpoonacularMeals({
    goal: "weight_loss",
    dateKey: "2027-01-01",
    fetchImpl: mockFetch,
  });
  assert.equal(second.fromCache, true);
  assert.equal(callCount, 2);
});

test("Spoonacular HTTP 402 surfaces daily quota exceeded cleanly", async () => {
  clearSpoonacularCachesForTest();
  process.env.SPOONACULAR_API_KEY = "test_key_for_unit_test";

  const quotaFetch = (async () =>
    new Response(JSON.stringify({ status: "failure", code: 402 }), {
      status: 402,
      headers: { "x-api-quota-left": "0" },
    })) as typeof fetch;

  await assert.rejects(
    () =>
      getDailySpoonacularMeals({
        goal: "both",
        dateKey: "2027-01-02",
        fetchImpl: quotaFetch,
      }),
    (err: any) => err?.status === 402 && err?.errorCode === "QUOTA_EXCEEDED"
  );
});

test("Admin edit guard strictly blocks Spoonacular and TheMealDB sources", () => {
  assert.equal(isReadOnlyExternalNutritionSource("spoonacular"), true);
  assert.equal(isReadOnlyExternalNutritionSource("themealdb"), true);
  assert.equal(isReadOnlyExternalNutritionSource("admin"), false);
  assert.equal(isReadOnlyExternalNutritionSource(undefined), false);
});
