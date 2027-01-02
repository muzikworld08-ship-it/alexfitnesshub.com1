import assert from "node:assert/strict";
import test from "node:test";
import {
  getPostOnboardingDestination,
  hasPaidAccess,
  isFreeProgramId,
  resolveGuardedNavigation
} from "../utils/accessControl";
import { NATURAL_FOODS_CATALOG } from "../data/naturalFoods";
import { calculateNutritionTargets } from "../utils/nutritionTargets";
import {
  COACH_DAILY_MESSAGE_LIMIT,
  filterPlanMealsForSafety,
  hasPremiumSubscriptionProfile,
  type PlannedMealItem
} from "../server/nutritionRoutes";
import {
  computeDailySugarBudgetG,
  getSugarSwapSuggestions
} from "../components/nutrition/SugarTrackerTab";
import { COACH_SUGGESTED_PROMPTS } from "../components/nutrition/AiCoachChatPanel";
import {
  DEFAULT_ONBOARDING_DRAFT,
  ONBOARDING_DRAFT_KEY,
  clearOnboardingDraft,
  loadOnboardingDraft,
  saveOnboardingDraft
} from "../components/onboarding/onboardingConfig";
import type { UserProfile } from "../types";

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: "user_stage_test",
    email: "athlete@example.com",
    displayName: "Athlete",
    role: "user",
    subscriptionStatus: "free",
    subscriptionTier: "none",
    isPremium: false,
    ...overrides
  };
}

// ---------------- STAGE 6 ----------------
test("Stage 6: Free vs Premium routing, Free Workout prefix, and post-onboarding destination", () => {
  const freeUser = makeProfile();
  const premiumUser = makeProfile({ subscriptionStatus: "premium", isPremium: true });
  const adminUser = makeProfile({ role: "admin", subscriptionStatus: "free" });

  assert.equal(hasPaidAccess(freeUser), false);
  assert.equal(hasPaidAccess(premiumUser), true);
  assert.equal(hasPaidAccess(adminUser), true);

  assert.equal(isFreeProgramId("free_foundation_workout"), true);
  assert.equal(isFreeProgramId("immortal_90"), false);

  assert.equal(resolveGuardedNavigation("free-workout", freeUser).allowed, true);
  assert.equal(resolveGuardedNavigation("cardio", freeUser).allowed, true);
  assert.equal(resolveGuardedNavigation("settings", freeUser).allowed, true);
  assert.equal(resolveGuardedNavigation("store", freeUser).allowed, true);
  assert.equal(resolveGuardedNavigation("printable-pdfs", freeUser).allowed, true);

  // Paywall tabs stay open inline for free users so PremiumPaywall renders
  assert.equal(resolveGuardedNavigation("challenges", freeUser).allowed, true);
  assert.equal(resolveGuardedNavigation("nutrition", freeUser).allowed, true);

  // Direct premium feature views bounce free users to pricing
  const coachDecision = resolveGuardedNavigation("coach", freeUser);
  assert.equal(coachDecision.allowed, false);
  assert.equal(coachDecision.targetView, "pricing");

  assert.equal(resolveGuardedNavigation("coach", premiumUser).allowed, true);
  assert.equal(getPostOnboardingDestination(freeUser), "free-workout");
  assert.equal(getPostOnboardingDestination(premiumUser), "nutrition");
});

// ---------------- STAGE 7 ----------------
test("Stage 7: Natural foods catalog meets counts (>=15 seeds+nuts, >=25 fruits) and required fields", () => {
  const seeds = NATURAL_FOODS_CATALOG.filter((f) => f.category === "seeds");
  const nuts = NATURAL_FOODS_CATALOG.filter((f) => f.category === "nuts");
  const fruits = NATURAL_FOODS_CATALOG.filter((f) => f.category === "fruits");

  assert.ok(seeds.length + nuts.length >= 15, `Expected >=15 seeds+nuts, got ${seeds.length + nuts.length}`);
  assert.ok(fruits.length >= 25, `Expected >=25 fruits, got ${fruits.length}`);

  for (const item of NATURAL_FOODS_CATALOG) {
    assert.ok(item.id && item.name);
    assert.ok(Array.isArray(item.localNames));
    assert.ok(item.serving.length > 0);
    assert.ok(item.estimatedKcal > 0);
    assert.ok(item.benefits.length > 5);
    assert.ok(item.allergyCaution.length > 5);
    assert.ok(item.bestTimeToEat.length > 5);
  }
});

test("Stage 7: calculateNutritionTargets returns null for incomplete profiles (no fake 2000 kcal)", () => {
  assert.equal(calculateNutritionTargets({ weight: 70 }), null);
  assert.equal(calculateNutritionTargets({ weight: 70, height: 175 }), null);
  const full = calculateNutritionTargets({
    weight: 72,
    height: 176,
    age: 28,
    gender: "Male",
    activityLevel: "moderate",
    fitnessGoals: "Lose Fat",
    goalPace: "steady"
  });
  assert.ok(full !== null && full.calorieTarget > 1200);
});

test("Stage 7: filterPlanMealsForSafety catches allergens/synonyms and dislikes", () => {
  const sampleMeals: PlannedMealItem[] = [
    {
      id: "m1",
      slot: "Breakfast",
      dishName: "Moi-Moi & Pap",
      localNote: "Beans pudding",
      ingredients: ["Black-eyed beans", "Pap", "Bell pepper"],
      estimatedCost: "₦900",
      prepMinutes: 20,
      calories: 420,
      proteinG: 20,
      carbsG: 65,
      fatG: 8,
      calorieSource: "Estimated"
    },
    {
      id: "m2",
      slot: "Lunch",
      dishName: "Groundnut Stew with Rice",
      localNote: "Rich epa sauce",
      ingredients: ["Roasted groundnuts", "Rice", "Chicken"],
      estimatedCost: "₦1500",
      prepMinutes: 25,
      calories: 610,
      proteinG: 34,
      carbsG: 62,
      fatG: 24,
      calorieSource: "Estimated"
    },
    {
      id: "m3",
      slot: "Dinner",
      dishName: "Okra Soup & Eba",
      localNote: "Traditional stew",
      ingredients: ["Fresh okra", "Grilled mackerel", "Garri"],
      estimatedCost: "₦1400",
      prepMinutes: 20,
      calories: 520,
      proteinG: 28,
      carbsG: 64,
      fatG: 14,
      calorieSource: "Estimated"
    }
  ];

  const filtered = filterPlanMealsForSafety(sampleMeals, {
    allergies: "peanut",
    dislikes: "okra"
  });
  assert.equal(filtered.safeMeals.length, 1);
  assert.equal(filtered.safeMeals[0].id, "m1");
  assert.equal(filtered.flaggedMeals.length, 2);
});

test("Stage 7: Sugar tracker budgets and natural swaps handle adult & under-18 rules", () => {
  const femaleLimit = computeDailySugarBudgetG("limit", "Female", 29);
  assert.equal(femaleLimit.budgetG, 25);
  assert.equal(femaleLimit.isMinorMode, false);

  const maleLimit = computeDailySugarBudgetG("limit", "Male", 31);
  assert.equal(maleLimit.budgetG, 36);

  const cutMode = computeDailySugarBudgetG("cut", "Male", 31);
  assert.equal(cutMode.budgetG, 0);

  const minorMode = computeDailySugarBudgetG("cut", "Female", 16);
  assert.equal(minorMode.budgetG, null);
  assert.equal(minorMode.isMinorMode, true);

  const swaps = getSugarSwapSuggestions("stressed");
  assert.equal(swaps.length, 3);
});

// ---------------- STAGE 8 ----------------
test("Stage 8: Server subscription guard, exact 4 suggested prompts, and 40/day limit", () => {
  const isAdmin = (email: string) => email.toLowerCase() === "alexfitnesshub@gmail.com";

  assert.equal(hasPremiumSubscriptionProfile({ subscriptionStatus: "free" }, "free@example.com", isAdmin), false);
  assert.equal(
    hasPremiumSubscriptionProfile(
      { subscriptionStatus: "premium", subscriptionExpiry: "2020-01-01T00:00:00.000Z" },
      "expired@example.com",
      isAdmin
    ),
    false
  );
  assert.equal(
    hasPremiumSubscriptionProfile({ subscriptionStatus: "premium", isPremium: true }, "pro@example.com", isAdmin),
    true
  );
  assert.equal(
    hasPremiumSubscriptionProfile({ subscriptionStatus: "free" }, "alexfitnesshub@gmail.com", isAdmin),
    true
  );

  assert.equal(COACH_DAILY_MESSAGE_LIMIT, 40);
  assert.deepEqual(COACH_SUGGESTED_PROMPTS, [
    "Plan my meals today",
    "Swap a food I dislike",
    "Fix my sugar cravings",
    "Adjust my workout"
  ]);
});

// ---------------- STAGE 9 ----------------
test("Stage 9: OnboardingFlow draft persists and clears cleanly", () => {
  const store = new Map<string, string>();
  const prevWindow = (globalThis as any).window;
  (globalThis as any).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      }
    }
  };

  try {
    assert.ok(ONBOARDING_DRAFT_KEY.length > 0);
    saveOnboardingDraft({
      ...DEFAULT_ONBOARDING_DRAFT,
      currentStep: 4,
      highestStep: 4,
      goal: "lose_weight",
      fitnessLevel: "Intermediate"
    });
    const loaded = loadOnboardingDraft();
    assert.equal(loaded.currentStep, 4);
    assert.equal(loaded.goal, "lose_weight");
    assert.equal(loaded.fitnessLevel, "Intermediate");

    clearOnboardingDraft();
    const afterClear = loadOnboardingDraft();
    assert.equal(afterClear.currentStep, 1);
    assert.equal(afterClear.goal, undefined);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as any).window;
    } else {
      (globalThis as any).window = prevWindow;
    }
  }
});
