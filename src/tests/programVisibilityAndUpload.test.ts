import assert from "node:assert/strict";
import test from "node:test";
import {
  CORE_PROGRAM_CATALOG_UI,
  getProgramFallbackArtwork,
  isEphemeralServerAssetUrl,
  type ProgramCatalogEntry,
} from "../constants/programCatalog";
import {
  isAudienceVisibleToUser,
  resolveItemAudience,
} from "../utils/audienceFilter";
import {
  categorizeTrainingHubCatalog,
  recommendTrainingForUser,
} from "../utils/trainingRecommendationEngine";
import { isExplicitlyMarkedWomenWorkout } from "../data/womenConfidenceProgramData";
import { resolveGuardedNavigation } from "../utils/accessControl";
import type { UserProfile } from "../types";

function makeUser(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: "test_user_visibility",
    email: "member@example.com",
    displayName: "Member",
    role: "user",
    subscriptionStatus: "premium",
    subscriptionTier: "yearly",
    isPremium: true,
    onboardingCompleted: true,
    ...overrides,
  };
}

test("Male user registered for Gym sees ONLY men-compatible Home & Gym challenges and NEVER female gym workouts", () => {
  const maleGymUser = makeUser({
    gender: "Male",
    workoutTrack: "male",
    trainingLocation: "Gym",
    fitnessGoals: "Tone & Sculpt Glutes",
    workoutExperience: "Intermediate",
    equipment: ["Dumbbells", "Barbell", "Cables"],
    daysPerWeek: 5,
  });

  // Include a synthetic admin challenge without explicit audience field that targets women's gym glutes
  const syntheticFemaleGymChallenge: ProgramCatalogEntry = {
    id: "custom_female_gym_sculpt",
    programId: "custom_female_gym_sculpt",
    progressKey: "custom_female_gym_sculpt",
    title: "Hourglass Gym Glute Challenge for Women",
    shortDescription: "Female lower-body gym sculpting program",
    description: "Designed for women training in the gym with barbells and cables.",
    category: "Gym Workouts",
    environment: "gym",
    duration: "12 Weeks",
    totalDays: 84,
    difficulty: "Intermediate",
    isPremium: true,
    published: true,
    sortOrder: 10,
    thumbnailUrl: "",
    heroImageUrl: "",
    routeView: "custom-program:custom_female_gym_sculpt",
    isCoreFlagship: false,
  };

  const fullCatalog = [...CORE_PROGRAM_CATALOG_UI, syntheticFemaleGymChallenge];

  const recs = recommendTrainingForUser(maleGymUser, fullCatalog, { isPaidMember: true });
  const categorized = categorizeTrainingHubCatalog(fullCatalog, [], maleGymUser, false);

  const recommendedIds = recs.allRanked.map((r) => r.program.id);
  assert.equal(recommendedIds.includes("women_confidence"), false);
  assert.equal(recommendedIds.includes("custom_female_gym_sculpt"), false);
  assert.ok(recommendedIds.includes("immortal_90"));
  assert.ok(recommendedIds.includes("home_180"));

  const allCategorizedIds = [
    ...categorized.gymPrograms,
    ...categorized.homeWorkouts,
    ...categorized.fitnessChallenges,
    ...categorized.cardioTraining,
    ...categorized.mobilityAndRecovery,
  ].map((p) => p.id);

  assert.equal(
    allCategorizedIds.includes("women_confidence"),
    false,
    "Male Gym user must never see women_confidence in any Training Hub category"
  );
  assert.equal(
    allCategorizedIds.includes("custom_female_gym_sculpt"),
    false,
    "Male Gym user must never see female gym challenges even when audience field was omitted"
  );
  assert.ok(categorized.gymPrograms.some((p) => p.id === "immortal_90"));
  assert.ok(categorized.homeWorkouts.some((p) => p.id === "home_180"));

  // Direct route navigation attempt to women-confidence redirects male user cleanly to training-hub
  const nav = resolveGuardedNavigation("women-confidence", maleGymUser);
  assert.equal(nav.targetView, "training-hub");
});

test("Co-ed Men & Women programs stay visible to Everyone while female workouts stay strictly Female", () => {
  const coedProgram = {
    id: "free_foundation_workout",
    title: "Free Foundation Workout",
    description: "Beginner home & gym plan for Men & Women.",
  };
  assert.equal(resolveItemAudience(coedProgram), "Everyone");
  assert.equal(isAudienceVisibleToUser("Everyone", "Male", false), true);
  assert.equal(isAudienceVisibleToUser("Everyone", "Female", false), true);

  const femaleExerciseWithAudienceOnly = {
    id: "ex_female_gym_1",
    name: "Cable Glute Kickback",
    audience: "Female",
    category: "Gym Workouts",
  };
  assert.equal(isExplicitlyMarkedWomenWorkout(femaleExerciseWithAudienceOnly), true);
  assert.equal(resolveItemAudience(femaleExerciseWithAudienceOnly), "Female");
  assert.equal(isAudienceVisibleToUser("Female", "Male", false), false);
  assert.equal(isAudienceVisibleToUser("Female", "Female", false), true);
});

test("Ephemeral /assets/sha256 backup URLs are detected and static fallback artwork is always resolved", () => {
  assert.equal(isEphemeralServerAssetUrl("/assets/sha256_deadbeef1234.jpg"), true);
  assert.equal(isEphemeralServerAssetUrl("/assets/programs/immortal-thumb.jpg"), false);
  assert.equal(
    isEphemeralServerAssetUrl("https://firebasestorage.googleapis.com/v0/b/alex-project-777.firebasestorage.app/o/programs%2Fcover.jpg?alt=media"),
    false
  );

  const fallback = getProgramFallbackArtwork(
    { id: "immortal_90", programId: "immortal_90", category: "Gym", title: "Immortal 90" },
    "hero"
  );
  assert.equal(typeof fallback, "string");
  assert.ok(fallback.startsWith("/assets/programs/"));
});
