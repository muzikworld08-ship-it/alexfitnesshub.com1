import assert from "node:assert/strict";
import test from "node:test";
import {
  buildAiCoachUserContext,
  formatAiCoachContextSummary,
  getCoachUserStorageKey,
  parseCoachStructuredWidgets,
} from "../utils/aiCoachContextBuilder";
import {
  hasPaidAccess,
  resolveGuardedNavigation,
} from "../utils/accessControl";
import { hasPremiumSubscriptionProfile } from "../server/nutritionRoutes";
import { getLocalDateKey } from "../services/nutritionService";
import type { UserProfile } from "../types";

function makeUser(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: "user_1",
    email: "athlete@alexfitnesshub.com",
    displayName: "Chidi Okafor",
    role: "user",
    subscriptionStatus: "free",
    subscriptionTier: "none",
    isPremium: false,
    ...overrides,
  };
}

test("Part 3 Access Protection: blocks free & expired users while allowing verified active premium & admin accounts", () => {
  const freeUser = makeUser();
  const expiredUser = makeUser({
    subscriptionStatus: "premium",
    isPremium: true,
    subscriptionExpiry: new Date(Date.now() - 86_400_000).toISOString(),
  });
  const activePremium = makeUser({
    subscriptionStatus: "premium",
    subscriptionTier: "monthly",
    isPremium: true,
    subscriptionExpiry: new Date(Date.now() + 86_400_000).toISOString(),
  });
  const adminUser = makeUser({ role: "admin", subscriptionStatus: "free" });

  assert.equal(hasPaidAccess(null), false);
  assert.equal(hasPaidAccess(freeUser), false);
  assert.equal(hasPaidAccess(expiredUser), false);
  assert.equal(hasPaidAccess(activePremium), true);
  assert.equal(hasPaidAccess(adminUser), true);

  // Navigation guard enforcement for coach route
  const freeNav = resolveGuardedNavigation("coach", freeUser);
  assert.equal(freeNav.allowed, false);
  assert.equal(freeNav.redirectedToPricing, true);
  assert.equal(freeNav.targetView, "pricing");

  const expiredNav = resolveGuardedNavigation("coach", expiredUser);
  assert.equal(expiredNav.allowed, false);
  assert.equal(expiredNav.redirectedToPricing, true);

  const premiumNav = resolveGuardedNavigation("coach", activePremium);
  assert.equal(premiumNav.allowed, true);
  assert.equal(premiumNav.targetView, "coach");

  // Server-side Firestore subscription profile check
  assert.equal(hasPremiumSubscriptionProfile(undefined), false);
  assert.equal(hasPremiumSubscriptionProfile({ subscriptionStatus: "free" }), false);
  assert.equal(
    hasPremiumSubscriptionProfile({
      subscriptionStatus: "premium",
      isPremium: true,
      subscriptionExpiry: new Date(Date.now() - 60_000).toISOString(),
    }),
    false
  );
  assert.equal(
    hasPremiumSubscriptionProfile({
      subscriptionStatus: "premium",
      isPremium: true,
      subscriptionExpiry: new Date(Date.now() + 86_400_000).toISOString(),
    }),
    true
  );
  assert.equal(hasPremiumSubscriptionProfile({ role: "admin" }), true);
});

test("Part 3 Context Builder: never fabricates nutrition, workout, or readiness data for brand-new users", () => {
  const newUser = makeUser({ uid: "fresh_user" });
  const ctx = buildAiCoachUserContext({
    user: newUser,
    activeProgramId: null,
    programProgress: {},
    activityLogs: [],
    weightLogs: [],
    vitalsLogs: [],
    nutritionEntries: [],
  });

  assert.equal(ctx.activeProgram, null);
  assert.equal(ctx.workoutHistory.totalLoggedSetsOrExercises, 0);
  assert.equal(ctx.completedSessions.totalCompletedProgramDays, 0);
  assert.equal(ctx.progressRecords.latestReadinessPct, null);
  assert.equal(ctx.progressRecords.latestWeightKg, null);
  assert.equal(ctx.nutritionInfo.todayConsumedKcal, 0);
  assert.equal(ctx.nutritionInfo.todayWaterMl, 0);
  assert.equal(ctx.nutritionInfo.todayMealsLogged, 0);

  const summary = formatAiCoachContextSummary(ctx);
  assert.ok(summary.includes("ACTIVE PROGRAM: None selected yet."));
  assert.ok(summary.includes("Consumed today 0kcal"));
});

test("Part 3 Context Builder: integrates all 10 user context categories including active 180 Days Home Workout & today's meals", () => {
  const today = getLocalDateKey();
  const user = makeUser({
    uid: "pro_athlete_99",
    displayName: "Amara Nwosu",
    age: 29,
    gender: "Female",
    weight: 68,
    height: 168,
    targetWeight: 62,
    country: "Nigeria",
    currency: "NGN",
    foodBudget: "moderate",
    fitnessGoals: "Lose belly fat safely",
    goalPace: "steady",
    workoutExperience: "Intermediate",
    fitnessLevel: "Intermediate",
    activityLevel: "moderate",
    absWorkoutPreference: "dedicated_day",
    onboardingCompleted: true,
    trainingLocation: "Home",
    equipment: ["Dumbbells", "Resistance Bands"],
    noEquipment: false,
    daysPerWeek: 5,
    sessionLength: "45 min",
    preferredTime: "Morning",
    targetZones: ["Core", "Glutes"],
    healthRestrictions: "Mild left knee sensitivity",
    dietaryPreference: "High Protein Nigerian",
    foodAllergies: "Peanuts",
    foodDislikes: "Mushrooms",
    cravings: ["Sweets"],
    nutritionProfile: {
      goal: "lose",
      calorieTarget: 1750,
      proteinTargetG: 135,
      carbsTargetG: 165,
      fatTargetG: 55,
      waterTargetMl: 2750,
      waterTargetGlasses: 11,
      stapleFoods: ["Chicken Breast", "Sweet Potatoes"],
      mealsPerDay: 3,
      bmr: 1450,
      tdee: 2150,
      updatedAt: "2026-12-20T08:00:00.000Z",
    },
  });

  const ctx = buildAiCoachUserContext({
    user,
    activeProgramId: "home_workout",
    programProgress: {
      home_workout: {
        programId: "home_workout",
        programTitle: "180 Days Home Workout",
        enrolled: true,
        hasJoined: true,
        enrolledByUser: true,
        enrolledAt: "2026-12-01T08:00:00.000Z",
        currentDay: 14,
        currentWeek: 2,
        currentWorkoutIndex: 13,
        lastStoppedWorkoutName: "Upper Body Burnout",
        lastStoppedAt: "2026-12-24T08:00:00.000Z",
        progressPercent: 18,
        completedWorkoutIds: ["day_1", "day_2", "day_3"],
        totalWorkouts: 180,
      },
    },
    activityLogs: [
      { id: "a1", exerciseId: "db_press", date: new Date().toISOString(), exerciseName: "Dumbbell Press", reps: 12 },
    ],
    weightLogs: [
      { id: "w1", date: "2026-12-01", weight: 70 },
      { id: "w2", date: today, weight: 68 },
    ],
    vitalsLogs: [
      { id: "v1", userId: "pro_athlete_99", date: today, readinessScore: 86, sleepDuration: 7.5, restingHeartRate: 60 },
    ],
    cardioLogs: [{ id: "c1", type: "Brisk Walk", durationMinutes: 35, caloriesBurned: 240, date: today }],
    nutritionEntries: [
      {
        id: "m1",
        type: "food",
        date: today,
        mealSlot: "Breakfast",
        mealName: "Moi Moi & Boiled Eggs",
        calories: 420,
        proteinG: 32,
        carbsG: 38,
        fatG: 14,
      },
      {
        id: "wtr1",
        type: "water",
        date: today,
        waterMl: 750,
      },
    ],
    injuryNotes: ["Left knee sensitivity on deep jumps"],
  });

  assert.equal(ctx.profile.displayName, "Amara Nwosu");
  assert.equal(ctx.onboarding.trainingLocation, "Home");
  assert.equal(ctx.onboarding.foodAllergies, "Peanuts");
  assert.equal(ctx.fitnessGoals.primaryGoal, "Lose belly fat safely");
  assert.equal(ctx.trainingExperience.workoutExperience, "Intermediate");
  assert.ok(ctx.activeProgram);
  assert.match(ctx.activeProgram.programTitle, /180 Days Home Workout/i);
  assert.equal(ctx.activeProgram.currentDay, 14);
  assert.equal(ctx.workoutHistory.totalLoggedSetsOrExercises, 1);
  assert.equal(ctx.workoutHistory.cardioSessionsCount, 1);
  assert.equal(ctx.completedSessions.totalCompletedProgramDays, 3);
  assert.equal(ctx.progressRecords.latestWeightKg, 68);
  assert.equal(ctx.progressRecords.weightDeltaKg, -2);
  assert.equal(ctx.progressRecords.latestReadinessPct, 86);
  assert.equal(ctx.nutritionInfo.todayConsumedKcal, 420);
  assert.equal(ctx.nutritionInfo.todayProteinG, 32);
  assert.equal(ctx.nutritionInfo.todayWaterMl, 750);
  assert.equal(ctx.preferences.absWorkoutPreference, "dedicated_day");
  assert.equal(ctx.preferences.injuryNotes.length, 1);

  const summary = formatAiCoachContextSummary(ctx);
  assert.ok(summary.includes("180 Days Home Workout"));
  assert.ok(summary.includes("Moi Moi & Boiled Eggs"));
  assert.ok(summary.includes("Allergies: Peanuts"));
  assert.ok(summary.length <= 2200);
});

test("Part 3 Structured Widgets: parses Workout Tweak & Meal Card blocks cleanly and ignores malformed JSON", () => {
  const sample = [
    "Since your left knee is sensitive today, swap jumping lunges for step-back lunges:",
    "[WORKOUT_TWEAK]",
    '{"title":"Knee-Safe Swap","badge":"Form-Safe","replaceExercise":"Jumping Lunges","withExercise":"Reverse Step-Back Lunges","prescription":"3 sets x 10 reps per leg • 60s rest","cue":"Keep front shin vertical."}',
    "[/WORKOUT_TWEAK]",
    "",
    "And hit your protein target after training:",
    "[MEAL_CARD]",
    '{"dishName":"Grilled Tilapia & Brown Rice","subtitle":"High-protein Nigerian recovery plate","calories":540,"proteinG":44,"carbsG":56,"fatG":12,"mealSlot":"Dinner"}',
    "[/MEAL_CARD]",
  ].join("\n");

  const parsed = parseCoachStructuredWidgets(sample);
  assert.ok(parsed.workoutTweak);
  assert.equal(parsed.workoutTweak.replaceExercise, "Jumping Lunges");
  assert.equal(parsed.workoutTweak.withExercise, "Reverse Step-Back Lunges");
  assert.ok(parsed.mealCard);
  assert.equal(parsed.mealCard.dishName, "Grilled Tilapia & Brown Rice");
  assert.equal(parsed.mealCard.proteinG, 44);
  assert.equal(parsed.mealCard.mealSlot, "Dinner");
  assert.ok(!parsed.cleanText.includes("[WORKOUT_TWEAK]"));
  assert.ok(!parsed.cleanText.includes("[MEAL_CARD]"));

  const broken = parseCoachStructuredWidgets("Hello [WORKOUT_TWEAK]{bad json}[/WORKOUT_TWEAK]");
  assert.equal(broken.workoutTweak, null);
  assert.equal(broken.cleanText, "Hello");
});

test("Part 3 Conversation Isolation: local coach keys stay strictly scoped per user UID", () => {
  const keyA = getCoachUserStorageKey("afh_coach_threads", "uid_alpha");
  const keyB = getCoachUserStorageKey("afh_coach_threads", "uid_beta");
  assert.notEqual(keyA, keyB);
  assert.equal(keyA, "afh_coach_threads_uid_alpha");
  assert.equal(keyB, "afh_coach_threads_uid_beta");
});
