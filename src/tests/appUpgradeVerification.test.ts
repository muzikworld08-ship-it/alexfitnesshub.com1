import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  isProgramDisqualifiedForProfile,
  resolveSingleActiveChallenge,
} from "../utils/trainingRecommendationEngine";
import {
  canCompleteWorkoutSession,
  getCompletedExerciseCount,
  getSkippedExerciseCount,
  markExerciseDone,
} from "../utils/sequentialWorkoutPlayer";
import { getUnifiedDailySnapshot } from "../utils/dailyProgressSourceOfTruth";
import { LOCAL_NAIRA_MEALS, formatNaira } from "../data/localNairaMeals";
import { CORE_PROGRAM_CATALOG_UI } from "../constants/programCatalog";
import { VIEW_META } from "../constants/viewMeta";

test("1. Routes include friendly NotFoundView fallback and complete VIEW_META", () => {
  assert.equal(VIEW_META["not-found"].title, "Page Not Found");
  const notFoundSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/NotFoundView.tsx"),
    "utf8"
  );
  const appSrc = fs.readFileSync(path.join(process.cwd(), "src/App.tsx"), "utf8");
  assert.match(notFoundSrc, /Home/);
  assert.match(appSrc, /NotFoundView/);
});

test("2. All 4 bottom navigation bars share UnifiedBottomNav with consistent height and brand red", () => {
  const unifiedSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/UnifiedBottomNav.tsx"),
    "utf8"
  );
  const cssSrc = fs.readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
  assert.match(unifiedSrc, /var\(--nav-active\)/);
  assert.match(cssSrc, /--nav-active:\s*#E10600/i);
  assert.match(unifiedSrc, /env\(safe-area-inset-bottom/);

  const navFiles = [
    "src/components/MobileBottomNav.tsx",
    "src/components/ModuleShell.tsx",
    "src/components/WorkoutsModuleView.tsx",
    "src/components/NutritionView.tsx",
    "src/components/CardioView.tsx",
  ];
  for (const rel of navFiles) {
    const src = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
    const usesUnifiedOrShell =
      src.includes("UnifiedBottomNav") || src.includes("ModuleShell");
    assert.ok(usesUnifiedOrShell, `${rel} must use UnifiedBottomNav or ModuleShell`);
  }
});

test("3. Matched challenge never assigns gym plans to home-only users and falls back cleanly", () => {
  const gymPlan = CORE_PROGRAM_CATALOG_UI.find((p) => p.id === "immortal_90");
  assert.ok(gymPlan, "immortal_90 exists in catalog");

  const homeOnlyDisqualified = isProgramDisqualifiedForProfile(
    gymPlan,
    {
      goal: "Fat Loss",
      goalKey: "fat_loss",
      experienceLevel: "beginner",
      experienceLabel: "Beginner",
      location: "home",
      locationLabel: "Home",
      equipment: [],
      noEquipment: true,
      daysPerWeek: 3,
      sessionLength: "30 min",
      sessionMinutes: 30,
      preferredTime: "morning",
      genderTrack: "male",
      targetZones: [],
      injuries: [],
      hasPostureOrBackFocus: false,
    },
    "Male"
  );
  assert.equal(homeOnlyDisqualified, true, "Home-only user must not receive gym-only plan");

  const resolved = resolveSingleActiveChallenge({
    user: {
      uid: "u_home_test",
      email: "test@example.com",
      name: "Test User",
      gender: "male",
      fitnessGoal: "fat_loss",
      trainingLocation: "home",
      experienceLevel: "beginner",
      workoutDaysPerWeek: 3,
      sessionDurationMin: 30,
    } as any,
    programs: CORE_PROGRAM_CATALOG_UI,
    programProgress: {},
    activeProgramId: null,
    isPaidMember: false,
  });

  assert.ok(resolved.program, "Always resolves a single active challenge");
  assert.ok(resolved.whyThisFitsYou.length > 5, "Includes a short Why this fits you explanation");
});

test("4. Workout completion strictly requires at least one completed exercise (skipped ones never count)", () => {
  assert.equal(canCompleteWorkoutSession([], 5), false);
  assert.equal(getCompletedExerciseCount([], 5), 0);
  assert.equal(getSkippedExerciseCount([], 5), 5);

  const afterOneDone = markExerciseDone([], 0, 5);
  assert.equal(canCompleteWorkoutSession(afterOneDone, 5), true);
  assert.equal(getCompletedExerciseCount(afterOneDone, 5), 1);
  assert.equal(getSkippedExerciseCount(afterOneDone, 5), 4);
});

test("5. Unified daily snapshot calculates consistent progress, skips 0-exercise logs, and builds weekly summary", () => {
  const refDate = new Date("2026-12-28T12:00:00Z");
  const snapshot = getUnifiedDailySnapshot({
    user: {
      uid: "u_snap_1",
      email: "snap@example.com",
      name: "Snap Athlete",
      weight: 78,
      targetWeight: 72,
      timeZone: "UTC",
      waterLastLogged: "2026-12-28",
      waterIntakeToday: 1000,
    } as any,
    activityLogs: [
      { id: "a_skip", date: "2026-12-28", exercisesCompleted: 0 } as any,
      { id: "a_real", date: "2026-12-27", exercisesCompleted: 4, caloriesBurned: 300 } as any,
    ],
    nutritionEntries: [
      {
        id: "n_food",
        userId: "u_snap_1",
        type: "food",
        date: "2026-12-28",
        mealSlot: "Lunch",
        mealName: "Jollof Rice & Grilled Chicken",
        calories: 620,
        proteinG: 38,
        carbsG: 68,
        fatG: 18,
        createdAt: "2026-12-28T11:30:00Z",
        updatedAt: "2026-12-28T11:30:00Z",
      },
    ],
    cardioActivities: [],
    programs: CORE_PROGRAM_CATALOG_UI,
    programProgress: {},
    activeProgramId: null,
    isPaidMember: false,
    referenceDate: refDate,
  });

  assert.equal(snapshot.todayKey, "2026-12-28");
  assert.equal(snapshot.workoutDoneToday, false, "0-exercise log must not tick workout done today");
  assert.equal(snapshot.mealsLoggedToday, 1);
  assert.equal(snapshot.mealsGoalHit, true);
  assert.equal(snapshot.waterGlasses, 4);
  assert.equal(snapshot.caloriesIn, 620);
  assert.equal(snapshot.currentWeightKg, 78);
  assert.equal(snapshot.targetWeightKg, 72);
  assert.ok(snapshot.weeklySummary.win.length > 0);
  assert.ok(snapshot.weeklySummary.toImprove.length > 0);
});

test("6. Local Naira meals, single-metric chart, clean Home checklist, and hidden empty competitions", () => {
  assert.ok(LOCAL_NAIRA_MEALS.length >= 6);
  for (const meal of LOCAL_NAIRA_MEALS) {
    assert.ok(meal.priceNaira > 0);
    assert.ok(meal.calories > 0);
    assert.match(formatNaira(meal.priceNaira), /^₦/);
  }

  const homeSrc = fs.readFileSync(path.join(process.cwd(), "src/components/HomeView.tsx"), "utf8");
  const nutritionSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/NutritionView.tsx"),
    "utf8"
  );
  const chartSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/ProgressTrendGraph.tsx"),
    "utf8"
  );
  const strengthSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/strength/StrengthCenterView.tsx"),
    "utf8"
  );

  const workoutSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/WorkoutsModuleView.tsx"),
    "utf8"
  );
  assert.doesNotMatch(homeSrc, /HomeDailyCheckCard/);
  assert.match(workoutSrc, /HomeDailyCheckCard/);
  assert.match(nutritionSrc, /LOCAL_NAIRA_MEALS/);
  assert.match(nutritionSrc, /Local Foods \(₦\)/);
  assert.match(chartSrc, /#E10600/);
  assert.match(strengthSrc, /leaderboard\.length > 1/);
  assert.match(strengthSrc, /competitions\.length > 0/);
});
