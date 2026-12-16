import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateNutritionProfile,
  recalculateNutritionProfileForUser
} from "../utils/nutritionCalculator";
import { sanitizeMealAnalysisOutput } from "../server/nutritionRoutes";
import { computeLoggingStreak } from "../services/nutritionService";

test("calculateNutritionProfile computes Mifflin-St Jeor targets and 35 ml/kg water accurately", () => {
  const profile = calculateNutritionProfile({
    weightKg: 80,
    heightCm: 180,
    age: 30,
    gender: "Male",
    activityLevel: "Moderately Active",
    goal: "lose",
    stapleFoods: ["rice", "chicken", "eggs"],
    mealsPerDay: 4
  });

  // BMR = 10*80 + 6.25*180 - 5*30 + 5 = 800 + 1125 - 150 + 5 = 1780
  assert.equal(profile.bmr, 1780);
  // TDEE = 1780 * 1.55 = 2759
  assert.equal(profile.tdee, 2759);
  // Lose fat offset (-500) = 2259
  assert.equal(profile.calorieTarget, 2259);
  // Protein = 1.8 * 80 = 144g
  assert.equal(profile.proteinTargetG, 144);
  // Water = 80 * 35 = 2800 ml => 11 glasses
  assert.equal(profile.waterTargetMl, 2800);
  assert.equal(profile.waterTargetGlasses, 11);
  assert.equal(profile.mealsPerDay, 4);
});

test("recalculateNutritionProfileForUser updates targets when weight changes", () => {
  const updated = recalculateNutritionProfileForUser(
    {
      weight: 80,
      height: 170,
      age: 28,
      gender: "Female",
      activityLevel: "Lightly Active",
      nutritionProfile: {
        goal: "maintain",
        calorieTarget: 2000,
        proteinTargetG: 140,
        carbsTargetG: 200,
        fatTargetG: 55,
        waterTargetMl: 2800,
        waterTargetGlasses: 11,
        stapleFoods: ["beans", "plantain"],
        mealsPerDay: 3,
        bmr: 1500,
        tdee: 2000,
        updatedAt: "2026-01-01T00:00:00.000Z"
      }
    },
    70
  );

  assert.equal(updated.proteinTargetG, 126); // 1.8 * 70
  assert.equal(updated.waterTargetMl, 2450); // 35 * 70
  assert.deepEqual(updated.stapleFoods, ["beans", "plantain"]);
});

test("sanitizeMealAnalysisOutput clamps outliers and truncates oversized strings", () => {
  const sanitized = sanitizeMealAnalysisOutput({
    mealName: "A".repeat(200),
    ingredients: Array.from({ length: 25 }, (_, i) => `item_${i}`),
    calories: 99999,
    proteinG: -12,
    carbsG: 650,
    fatG: 42.6,
    fiberG: 15.2,
    confidence: 2.5
  });

  assert.equal(sanitized.mealName.length, 120);
  assert.equal(sanitized.ingredients.length, 20);
  assert.equal(sanitized.calories, 5000);
  assert.equal(sanitized.proteinG, 0);
  assert.equal(sanitized.carbsG, 500);
  assert.equal(sanitized.fatG, 43);
  assert.equal(sanitized.fiberG, 15);
  assert.equal(sanitized.confidence, 1);
});

test("computeLoggingStreak counts consecutive logged dates", () => {
  const streak = computeLoggingStreak(
    [
      { id: "1", userId: "u1", type: "food", date: "2026-12-16", createdAt: "", updatedAt: "" },
      { id: "2", userId: "u1", type: "water", date: "2026-12-15", createdAt: "", updatedAt: "" },
      { id: "3", userId: "u1", type: "food", date: "2026-12-14", createdAt: "", updatedAt: "" },
      { id: "4", userId: "u1", type: "food", date: "2026-12-12", createdAt: "", updatedAt: "" }
    ],
    "2026-12-16"
  );
  assert.equal(streak, 3);
});
