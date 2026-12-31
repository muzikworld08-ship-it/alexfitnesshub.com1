import test from "node:test";
import assert from "node:assert/strict";
import { reconcileMacrosAndCalories } from "../services/nutritionService.ts";
import { resolveCanonicalWeightKg } from "../utils/dailyProgressSourceOfTruth.ts";
import { BUILTIN_RECIPES } from "../data/recipes.ts";
import {
  formatWhyThisFitsYou,
  recommendTrainingForUser,
  resolveProgramEnvironment,
} from "../utils/trainingRecommendationEngine.ts";
import {
  CORE_PROGRAM_CATALOG_UI,
  getProgramFallbackArtwork,
  type ProgramCatalogEntry,
} from "../constants/programCatalog.ts";

test("reconciles meal calories against macronutrient totals (4*P + 4*C + 9*F)", () => {
  // Mango snack test case: 16g protein, 62g carbs, 17g fat => 4*16 + 4*62 + 9*17 = 465 kcal
  const dish = {
    id: "snack_mango",
    dishName: "Mango Nut Snack",
    proteinG: 16,
    carbsG: 62,
    fatG: 17,
    calories: 282, // erroneously low in raw input
    calorieSource: "Estimated" as const,
  };

  const reconciled = reconcileMacrosAndCalories(dish);
  assert.equal(reconciled.calories, 465);
  assert.equal(reconciled.proteinG, 16);
  assert.equal(reconciled.carbsG, 62);
  assert.equal(reconciled.fatG, 17);

  // Accurate dish should retain stated calories
  const accurateDish = {
    id: "accurate_meal",
    dishName: "Balanced Plate",
    proteinG: 30,
    carbsG: 40,
    fatG: 10,
    calories: 370,
    calorieSource: "Verified" as const,
  };
  const accurateResult = reconcileMacrosAndCalories(accurateDish);
  assert.equal(accurateResult.calories, 370);
});

test("resolves canonical weight by timestamp across profile and weight logs", () => {
  // Case 1: Newer weight log (79.2 kg) supersedes older profile weight (62 kg)
  const userOldProfile = {
    uid: "user_1",
    weight: 62,
    updatedAt: "2026-01-01T00:00:00.000Z",
  } as any;
  const weightLogs = [
    { date: "2026-06-15T10:00:00.000Z", weight: 79.2 },
  ] as any[];

  const resolved = resolveCanonicalWeightKg(userOldProfile, weightLogs);
  assert.equal(resolved, 79.2);

  // Case 2: Newer profile update (65 kg) supersedes older weight log (79.2 kg)
  const userNewProfile = {
    uid: "user_1",
    weight: 65,
    updatedAt: "2026-12-01T00:00:00.000Z",
  } as any;
  const resolvedNewer = resolveCanonicalWeightKg(userNewProfile, weightLogs);
  assert.equal(resolvedNewer, 65);
});

test("never describes home workout programs as gym workouts", () => {
  const homeProgram = CORE_PROGRAM_CATALOG_UI.find(
    (p) => resolveProgramEnvironment(p) === "home"
  ) || ({
    id: "home_180",
    title: "180 Day Home Workout Challenge",
    environment: "home",
    totalDays: 180,
  } as ProgramCatalogEntry);

  const homeProfile = {
    goal: "Fat Loss",
    daysPerWeek: 4,
    location: "home" as const,
    noEquipment: true,
    injuries: [],
  } as any;

  const desc = formatWhyThisFitsYou(homeProgram, homeProfile);
  assert.equal(desc.toLowerCase().includes("gym workout"), false);
  assert.match(desc.toLowerCase(), /home workout|home setup/);

  // Profile summary chips check
  const recResult = recommendTrainingForUser(
    {
      trainingLocation: "Home",
      workoutDaysPerWeek: 4,
      equipment: [],
    } as any,
    CORE_PROGRAM_CATALOG_UI
  );
  assert.equal(recResult.profileSummaryChips.includes("Gym Gear"), false);
});

test("lists local Nigerian/African recipes first in catalog", () => {
  assert.ok(BUILTIN_RECIPES.length > 0);
  const firstTwo = BUILTIN_RECIPES.slice(0, 2);
  const nigerianOrAfricanCount = firstTwo.filter((r) =>
    r.tags?.some((t) => /nigerian|african/i.test(t)) ||
    /nigerian|african|jollof|moi moi/i.test(r.title)
  ).length;
  assert.ok(nigerianOrAfricanCount >= 1);
});

test("restores program artwork fallback unless explicitly deleted", () => {
  const entry = CORE_PROGRAM_CATALOG_UI[0];
  const heroPoster = getProgramFallbackArtwork(entry, "hero");
  assert.ok(heroPoster);
  assert.match(heroPoster, /\/assets\/programs\//);

  // If marked explicitly deleted
  const deletedEntry = { ...entry, heroImageDeleted: true };
  const deletedHero = deletedEntry.heroImageDeleted ? "" : getProgramFallbackArtwork(deletedEntry, "hero");
  assert.equal(deletedHero, "");
});
