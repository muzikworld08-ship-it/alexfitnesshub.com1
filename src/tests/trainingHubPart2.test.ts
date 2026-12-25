import assert from "node:assert/strict";
import test from "node:test";
import { CORE_PROGRAM_CATALOG_UI } from "../constants/programCatalog";
import { resolveViewFromPath, VIEW_TO_PATH_MAP } from "../constants/routes";
import { hasPaidAccess, resolveGuardedNavigation } from "../utils/accessControl";
import {
  categorizeTrainingHubCatalog,
  recommendTrainingForUser,
  resolvePostUpgradeDestination,
  resolvePrimaryActiveProgram,
} from "../utils/trainingRecommendationEngine";
import type { ProgramProgressItem, UserProfile } from "../types";

function makeUser(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: "test_athlete_1",
    email: "athlete@example.com",
    displayName: "Athlete",
    role: "user",
    subscriptionStatus: "free",
    subscriptionTier: "none",
    isPremium: false,
    onboardingCompleted: true,
    ...overrides,
  };
}

test("Part 2.A: Deterministic personalized recommendation engine matches beginner home vs intermediate/advanced gym scenarios with explanations", () => {
  const beginnerHomeUser = makeUser({
    fitnessGoals: "Lose Fat",
    workoutExperience: "Beginner",
    trainingLocation: "Home",
    noEquipment: true,
    daysPerWeek: 3,
    sessionLength: "20-30 min",
    subscriptionStatus: "free",
  });

  const homeRec = recommendTrainingForUser(beginnerHomeUser, CORE_PROGRAM_CATALOG_UI, {
    isPaidMember: false,
  });

  assert.ok(homeRec.primaryRecommendation, "Expected primary recommendation for beginner home user");
  assert.equal(homeRec.bestFreeOption?.program.id, "free_foundation_workout");
  assert.ok(
    homeRec.primaryRecommendation.program.id === "free_foundation_workout" ||
      homeRec.primaryRecommendation.program.id === "home_180",
    `Expected beginner home match, got ${homeRec.primaryRecommendation.program.id}`
  );
  assert.ok(homeRec.primaryRecommendation.reasons.length >= 2);
  assert.ok(
    homeRec.primaryRecommendation.reasons.some((r) => /home|beginner|equipment/i.test(r)),
    "Recommendation reasons should cite saved onboarding answers"
  );
  assert.ok(homeRec.allRanked.length >= 6, "Users should be able to explore all other catalog options");

  const intermediateGymUser = makeUser({
    fitnessGoals: "Build Muscle & Strength",
    workoutExperience: "Intermediate",
    trainingLocation: "Gym",
    equipment: ["Dumbbells", "Barbell", "Cables"],
    noEquipment: false,
    daysPerWeek: 5,
    sessionLength: "45-60 min",
    subscriptionStatus: "premium",
    isPremium: true,
  });

  const gymRec = recommendTrainingForUser(intermediateGymUser, CORE_PROGRAM_CATALOG_UI, {
    isPaidMember: true,
  });

  assert.equal(gymRec.primaryRecommendation?.program.id, "immortal_90");
  assert.equal(gymRec.primaryRecommendation?.isUnlocked, true);
  assert.ok(
    gymRec.primaryRecommendation?.reasons.some((r) => /gym|muscle|strength|intermediate/i.test(r))
  );

  // Posture / lower back sensitivity boosts Posture Correction Challenge
  const postureUser = makeUser({
    fitnessGoals: "Posture & Mobility",
    workoutExperience: "Beginner",
    trainingLocation: "Home",
    injuries: ["Lower back"],
    daysPerWeek: 3,
    subscriptionStatus: "premium",
    isPremium: true,
  });
  const postureRec = recommendTrainingForUser(postureUser, CORE_PROGRAM_CATALOG_UI, {
    isPaidMember: true,
  });
  assert.equal(postureRec.primaryRecommendation?.program.id, "posture_vitality");
});

test("Part 2.B & 2.D: Training Hub integrates existing challenges/programs and groups all required categories", () => {
  const categorized = categorizeTrainingHubCatalog(CORE_PROGRAM_CATALOG_UI, []);

  assert.ok(categorized.homeWorkouts.some((p) => p.id === "free_foundation_workout"));
  assert.ok(categorized.homeWorkouts.some((p) => p.id === "home_180"));
  assert.ok(categorized.gymPrograms.some((p) => p.id === "immortal_90"));
  assert.ok(categorized.gymPrograms.some((p) => p.id === "women_confidence"));
  assert.ok(categorized.gymPrograms.some((p) => p.id === "hybrid_warrior_180"));
  assert.ok(categorized.fitnessChallenges.some((p) => p.id === "belly_fat_shred"));
  assert.ok(categorized.cardioTraining.some((p) => p.id === "belly_fat_shred"));
  assert.ok(categorized.mobilityAndRecovery.some((p) => p.id === "posture_vitality"));
  assert.ok(categorized.mobilityAndRecovery.some((p) => p.id === "lifestyle_academy"));

  // Training hub route resolves cleanly in router
  assert.equal(VIEW_TO_PATH_MAP["training-hub"], "/training-hub");
  assert.equal(resolveViewFromPath("/training-hub"), "training-hub");
});

test("Part 2.C & 2.E: Free membership keeps Training Hub, Free Workout, Cardio accessible while Premium programs lock cleanly and unlock after verified upgrade without losing onboarding answers", () => {
  const freeUser = makeUser({
    fitnessGoals: "Lose Fat",
    trainingLocation: "Home",
    workoutExperience: "Beginner",
    daysPerWeek: 4,
    equipment: ["Bodyweight"],
    onboardingCompleted: true,
  });

  // Free user can enter Training Hub & Free Workout & Cardio, but direct Premium challenges redirect to pricing
  assert.equal(resolveGuardedNavigation("training-hub", freeUser).allowed, true);
  assert.equal(resolveGuardedNavigation("free-workout", freeUser).allowed, true);
  assert.equal(resolveGuardedNavigation("cardio", freeUser).allowed, true);
  assert.equal(resolveGuardedNavigation("immortal-90", freeUser).redirectedToPricing, true);
  assert.equal(resolveGuardedNavigation("home-workout-challenge", freeUser).redirectedToPricing, true);
  assert.equal(resolveGuardedNavigation("belly-fat-shred", freeUser).redirectedToPricing, true);
  assert.equal(resolveGuardedNavigation("posture-vitality", freeUser).redirectedToPricing, true);

  // Simulate merging verified payment response while preserving onboarding data
  const upgradedUser: UserProfile = {
    ...freeUser,
    subscription: "premium",
    subscriptionStatus: "premium",
    subscriptionTier: "yearly",
    isPremium: true,
    premiumAccess: true,
    paymentReference: "paystack_ref_verified_123",
  };

  assert.equal(hasPaidAccess(upgradedUser), true);
  assert.equal(upgradedUser.onboardingCompleted, true);
  assert.equal(upgradedUser.fitnessGoals, "Lose Fat");
  assert.equal(upgradedUser.trainingLocation, "Home");
  assert.equal(upgradedUser.daysPerWeek, 4);

  assert.equal(resolveGuardedNavigation("immortal-90", upgradedUser).allowed, true);
  assert.equal(resolveGuardedNavigation("home-workout-challenge", upgradedUser).allowed, true);
  assert.equal(resolveGuardedNavigation("belly-fat-shred", upgradedUser).allowed, true);
  assert.equal(resolveGuardedNavigation("posture-vitality", upgradedUser).allowed, true);

  assert.equal(resolvePostUpgradeDestination(null), "training-hub");
  assert.equal(resolvePostUpgradeDestination("pricing"), "training-hub");
  assert.equal(resolvePostUpgradeDestination("onboarding"), "training-hub");
  assert.equal(resolvePostUpgradeDestination("immortal-90"), "immortal-90");
});

test("Part 2.F: Primary active program resists silent overwrites from browsing while explicit switch preserves previous history", () => {
  const progressMap: Record<string, ProgramProgressItem> = {
    home_180: {
      programId: "home_180",
      programTitle: "180 Day Home Workout Challenge",
      enrolled: true,
      hasJoined: true,
      enrolledByUser: true,
      enrolledAt: "2026-01-01T08:00:00.000Z",
      currentDay: 14,
      currentWorkoutIndex: 0,
      lastStoppedWorkoutName: "Day 14: Lower Body Circuit",
      lastStoppedAt: "2026-01-14T08:00:00.000Z",
      completedWorkoutIds: ["d1", "d2", "d3"],
      totalWorkouts: 180,
      progressPercent: 18,
    },
    immortal_90: {
      programId: "immortal_90",
      programTitle: "Immortal 90-Day Challenge",
      enrolled: true,
      hasJoined: true,
      enrolledByUser: true,
      enrolledAt: "2026-01-10T08:00:00.000Z",
      currentDay: 5,
      currentWorkoutIndex: 0,
      lastStoppedWorkoutName: "Day 5: Push Power",
      lastStoppedAt: "2026-02-01T08:00:00.000Z", // newer timestamp from browsing!
      completedWorkoutIds: ["90d_1", "90d_2"],
      totalWorkouts: 90,
      progressPercent: 5,
    },
  };

  // Explicit activeProgramId keeps home_180 as primary even when immortal_90 has a newer lastStoppedAt
  const primary = resolvePrimaryActiveProgram(progressMap, "home_180");
  assert.equal(primary?.programId, "home_180");
  assert.equal(primary?.currentDay, 14);

  // Explicit switch to immortal_90 promotes immortal_90 while keeping home_180 history intact
  const switchedPrimary = resolvePrimaryActiveProgram(progressMap, "immortal_90");
  assert.equal(switchedPrimary?.programId, "immortal_90");
  assert.equal(progressMap.home_180.completedWorkoutIds.length, 3);
  assert.equal(progressMap.home_180.progressPercent, 18);
});
