import test from "node:test";
import assert from "node:assert/strict";
import {
  filterEligibleExercisesForChallenge,
  hydrateVerifiedAiDrills,
  isValidRealMediaUrl,
  resolveVerifiedExerciseGif,
  type RawLibraryExercise,
  type SafetyTagSnapshot,
} from "../services/aiExerciseLibraryMatcher";

const SAMPLE_LIBRARY: RawLibraryExercise[] = [
  {
    id: "custom_ex_pushup",
    name: "Push-Ups",
    equipment: ["bodyweight"],
    muscleGroups: ["Chest", "Triceps"],
    category: "Strength",
    difficulty: "Beginner",
    gifUrl: "https://firebasestorage.googleapis.com/v0/b/app/o/pushup.gif?alt=media",
  },
  {
    id: "custom_ex_db_row",
    name: "Dumbbell Row",
    equipment: ["dumbbells"],
    muscleGroups: ["Back"],
    category: "Strength",
    difficulty: "Intermediate",
    gifUrl: "https://firebasestorage.googleapis.com/v0/b/app/o/db_row.gif?alt=media",
  },
  {
    id: "custom_ex_leg_press",
    name: "Leg Press",
    equipment: ["leg press machine"],
    muscleGroups: ["Legs"],
    category: "Strength",
    difficulty: "Intermediate",
    gifUrl: "https://firebasestorage.googleapis.com/v0/b/app/o/leg_press.gif?alt=media",
  },
  {
    id: "custom_ex_no_gif",
    name: "Plank Hold",
    equipment: ["bodyweight"],
    category: "Core",
    difficulty: "Beginner",
    gifUrl: "",
  },
  {
    id: "custom_ex_bad_media",
    name: "Barbell Back Squat",
    equipment: ["barbell"],
    category: "Strength",
    difficulty: "Intermediate",
    // Conflicting bench press URL paired with squat name
    gifUrl: "https://example.com/bench-press.gif",
  },
  {
    id: "custom_ex_admin_disabled",
    name: "Burpees",
    equipment: ["bodyweight"],
    category: "Cardio",
    difficulty: "Intermediate",
    gifUrl: "https://firebasestorage.googleapis.com/v0/b/app/o/burpees.gif?alt=media",
  },
  {
    id: "custom_ex_deleted",
    name: "Jumping Jacks",
    equipment: ["bodyweight"],
    category: "Cardio",
    difficulty: "Beginner",
    isDeleted: true,
    gifUrl: "https://firebasestorage.googleapis.com/v0/b/app/o/jj.gif?alt=media",
  },
];

test("isValidRealMediaUrl rejects empty, placeholder, and invented values", () => {
  assert.equal(isValidRealMediaUrl(""), false);
  assert.equal(isValidRealMediaUrl("none"), false);
  assert.equal(isValidRealMediaUrl("https://cdn.site/placeholder.gif"), false);
  assert.equal(isValidRealMediaUrl("data:image/svg+xml;utf8,<svg></svg>"), false);
  assert.equal(isValidRealMediaUrl("https://firebasestorage.googleapis.com/v0/b/app/o/ex.gif"), true);
  assert.equal(isValidRealMediaUrl("/assets/exercise_custom_ex_1.gif"), true);
});

test("resolveVerifiedExerciseGif rejects conflicting media pairings", () => {
  const conflict = resolveVerifiedExerciseGif(SAMPLE_LIBRARY[4]);
  assert.equal(conflict.conflicting, true);
  assert.equal(conflict.gifUrl, "");
});

test("filterEligibleExercisesForChallenge separates home-bodyweight vs home-dumbbells vs gym users", () => {
  const tags = new Map<string, SafetyTagSnapshot>([
    [
      "custom_ex_admin_disabled",
      { exerciseId: "custom_ex_admin_disabled", status: "approved", aiEnabled: false },
    ],
  ]);

  const homeNoEq = filterEligibleExercisesForChallenge({
    library: SAMPLE_LIBRARY,
    safetyTagsMap: tags,
    challengeEnvironment: "both",
    userLocation: "home",
    userEquipment: [],
    userLevel: "beginner",
    userInjuries: [],
  });
  assert.deepEqual(homeNoEq.eligible.map((e) => e.id), ["custom_ex_pushup"]);
  assert.equal(homeNoEq.rejectedSummary.deletedOrHidden, 1);
  assert.equal(homeNoEq.rejectedSummary.missingGif, 1);
  assert.equal(homeNoEq.rejectedSummary.conflictingMedia, 1);
  assert.equal(homeNoEq.rejectedSummary.disabledByAdmin, 1);

  const homeDb = filterEligibleExercisesForChallenge({
    library: SAMPLE_LIBRARY,
    safetyTagsMap: tags,
    challengeEnvironment: "both",
    userLocation: "home",
    userEquipment: ["dumbbells"],
    userLevel: "intermediate",
    userInjuries: [],
  });
  assert.deepEqual(
    homeDb.eligible.map((e) => e.id).sort(),
    ["custom_ex_db_row", "custom_ex_pushup"]
  );

  const gymUser = filterEligibleExercisesForChallenge({
    library: SAMPLE_LIBRARY,
    safetyTagsMap: tags,
    challengeEnvironment: "both",
    userLocation: "gym",
    userEquipment: [],
    userLevel: "intermediate",
    userInjuries: [],
  });
  assert.deepEqual(
    gymUser.eligible.map((e) => e.id).sort(),
    ["custom_ex_db_row", "custom_ex_leg_press", "custom_ex_pushup"]
  );
});

test("filterEligibleExercisesForChallenge enforces allowlist_only, exclusions, and approved injury flags", () => {
  const tags = new Map<string, SafetyTagSnapshot>([
    [
      "custom_ex_admin_disabled",
      { exerciseId: "custom_ex_admin_disabled", status: "approved", aiEnabled: false },
    ],
    [
      "custom_ex_pushup",
      {
        exerciseId: "custom_ex_pushup",
        status: "approved",
        aiEnabled: true,
        injuryFlags: ["shoulder"],
        locations: ["home", "gym"],
        levels: ["beginner", "intermediate"],
      },
    ],
  ]);

  const injuryFiltered = filterEligibleExercisesForChallenge({
    library: SAMPLE_LIBRARY,
    safetyTagsMap: tags,
    userLocation: "home",
    userEquipment: ["dumbbells"],
    userLevel: "intermediate",
    userInjuries: ["shoulder"],
  });
  assert.equal(injuryFiltered.rejectedSummary.injuryFlagged, 1);
  assert.deepEqual(injuryFiltered.eligible.map((e) => e.id), ["custom_ex_db_row"]);

  const allowlistFiltered = filterEligibleExercisesForChallenge({
    library: SAMPLE_LIBRARY,
    challengeConfig: {
      exerciseSelectionMode: "allowlist_only",
      approvedExerciseIds: ["custom_ex_db_row"],
    },
    userLocation: "gym",
    userEquipment: ["dumbbells"],
    userLevel: "intermediate",
    userInjuries: [],
  });
  assert.deepEqual(allowlistFiltered.eligible.map((e) => e.id), ["custom_ex_db_row"]);
});

test("hydrateVerifiedAiDrills rejects unknown/disabled/duplicate IDs and attaches authentic GIF URLs", () => {
  const pool = filterEligibleExercisesForChallenge({
    library: SAMPLE_LIBRARY,
    userLocation: "home",
    userEquipment: ["dumbbells"],
    userLevel: "intermediate",
    userInjuries: [],
  });

  // Ensure prompt catalog does NOT leak GIF URLs to Gemini
  assert.equal("gifUrl" in (pool.promptCatalog[0] || {}), false);

  const hydrated = hydrateVerifiedAiDrills(
    [
      { exerciseId: "custom_ex_pushup", sets: 3, reps: "12", restSeconds: 60 },
      { exerciseId: "custom_ex_pushup", sets: 3, reps: "12", restSeconds: 60 }, // duplicate
      { exerciseId: "fake_invented_id", sets: 4, reps: "10", restSeconds: 60 }, // fake
      { exerciseId: "custom_ex_leg_press", sets: 3, reps: "10", restSeconds: 90 }, // incompatible
      { exerciseId: "custom_ex_db_row", sets: 4, reps: "10", restSeconds: 75 },
    ],
    pool.eligibleMap
  );

  assert.equal(hydrated.drills.length, 2);
  assert.equal(hydrated.drills[0].gifUrl, SAMPLE_LIBRARY[0].gifUrl);
  assert.equal(hydrated.drills[1].gifUrl, SAMPLE_LIBRARY[1].gifUrl);
  assert.deepEqual(hydrated.droppedIds, [
    "custom_ex_pushup:duplicate",
    "fake_invented_id",
    "custom_ex_leg_press",
  ]);
});
