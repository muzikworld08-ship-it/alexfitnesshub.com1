import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateNutritionTargets,
  feetInchesToCm,
  lbsToKg
} from "../utils/nutritionTargets";

test("calculateNutritionTargets returns null for missing or incomplete biometrics", () => {
  assert.equal(calculateNutritionTargets(null), null);
  assert.equal(calculateNutritionTargets({}), null);
  assert.equal(
    calculateNutritionTargets({
      weightKg: 80,
      heightCm: 180,
      age: 30,
      gender: "Male"
      // missing activityLevel & goal
    }),
    null
  );
  assert.equal(
    calculateNutritionTargets({
      weightKg: 20, // below 30 kg bound
      heightCm: 180,
      age: 30,
      gender: "Male",
      activityLevel: "moderate",
      goal: "maintain"
    }),
    null
  );
});

test("Mifflin-St Jeor reference calculation matches male maintenance spec", () => {
  const res = calculateNutritionTargets({
    weightKg: 80,
    heightCm: 180,
    age: 30,
    gender: "Male",
    activityLevel: "moderate",
    goal: "maintain",
    pace: "steady"
  });
  assert.ok(res);
  assert.equal(res.bmr, 1780);
  assert.equal(res.tdee, 2759);
  assert.equal(res.calorieTarget, 2759);
  assert.equal(res.proteinTargetG, 144);
  assert.equal(res.fatTargetG, 77);
  assert.equal(res.waterTargetMl, 2800);
});

test("two distinct profiles yield distinct personalized calorie targets", () => {
  const athleteA = calculateNutritionTargets({
    weightKg: 92,
    heightCm: 188,
    age: 24,
    gender: "Male",
    activityLevel: "very_active",
    goal: "gain",
    pace: "steady"
  });
  const athleteB = calculateNutritionTargets({
    weightKg: 58,
    heightCm: 160,
    age: 34,
    gender: "Female",
    activityLevel: "light",
    goal: "lose",
    pace: "steady"
  });
  assert.ok(athleteA && athleteB);
  assert.notEqual(athleteA.calorieTarget, athleteB.calorieTarget);
  assert.ok(athleteA.calorieTarget > athleteB.calorieTarget + 1000);
});

test("calorie floors enforce 1200 kcal for female and 1500 kcal for male", () => {
  const female = calculateNutritionTargets({
    weightKg: 45,
    heightCm: 150,
    age: 55,
    gender: "Female",
    activityLevel: "sedentary",
    goal: "lose",
    pace: "focused"
  });
  const male = calculateNutritionTargets({
    weightKg: 52,
    heightCm: 160,
    age: 60,
    gender: "Male",
    activityLevel: "sedentary",
    goal: "lose",
    pace: "focused"
  });
  assert.ok(female && male);
  assert.equal(female.calorieTarget, 1200);
  assert.equal(male.calorieTarget, 1500);
});

test("imperial helpers convert accurately", () => {
  assert.equal(feetInchesToCm(5, 10), 178);
  assert.equal(Math.round(lbsToKg(176.4)), 80);
});
