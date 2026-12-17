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

test("supports all 6 achievement goals and slow/steady/fast pace deltas", () => {
  const base = {
    weightKg: 80,
    heightCm: 180,
    age: 30,
    gender: "Male",
    activityLevel: "moderate",
  };
  const loseSlow = calculateNutritionTargets({ ...base, fitnessGoals: "Lose fat", pace: "slow" });
  const loseSteady = calculateNutritionTargets({ ...base, fitnessGoals: "Lose fat", pace: "steady" });
  const loseFast = calculateNutritionTargets({ ...base, fitnessGoals: "Lose fat", pace: "fast" });
  assert.ok(loseSlow && loseSteady && loseFast);
  assert.equal(loseSlow.goal, "lose");
  assert.equal(loseSlow.calorieTarget, 2759 - 250);
  assert.equal(loseSteady.calorieTarget, 2759 - 500);
  assert.equal(loseFast.calorieTarget, 2759 - 750);

  const gainSlow = calculateNutritionTargets({ ...base, fitnessGoals: "Build muscle", pace: "slow" });
  const gainFast = calculateNutritionTargets({ ...base, fitnessGoals: "Build muscle", pace: "fast" });
  assert.ok(gainSlow && gainFast);
  assert.equal(gainSlow.goal, "gain");
  assert.equal(gainSlow.calorieTarget, 2759 + 200);
  assert.equal(gainFast.calorieTarget, 2759 + 450);

  for (const label of ["Maintain", "Endurance and Cardio", "Posture", "General Health"]) {
    const res = calculateNutritionTargets({ ...base, fitnessGoals: label, pace: "steady" });
    assert.ok(res, `Expected targets for goal ${label}`);
    assert.equal(res.goal, "maintain");
    assert.equal(res.calorieTarget, 2759);
  }
});

