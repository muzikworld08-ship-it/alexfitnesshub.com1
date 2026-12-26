import test from "node:test";
import assert from "node:assert/strict";
import {
  buildWeeklyBlockPlanId,
  computeTotalWeeks,
  deriveUserChallengePreferences,
  isWeekGenerationNeeded,
  validateAndNormalizeWeekPlanResponse,
} from "../services/aiChallengePrefUtils";
import {
  filterEligibleExercisesForChallenge,
  type RawLibraryExercise,
} from "../services/aiExerciseLibraryMatcher";

const LIB: RawLibraryExercise[] = [
  {
    id: "custom_ex_squat",
    name: "Air Squat",
    equipment: ["bodyweight"],
    category: "Legs",
    difficulty: "Beginner",
    gifUrl: "https://firebasestorage.googleapis.com/v0/b/app/o/squat.gif?alt=media",
  },
  {
    id: "custom_ex_pushup",
    name: "Push-Up",
    equipment: ["bodyweight"],
    category: "Chest",
    difficulty: "Beginner",
    gifUrl: "https://firebasestorage.googleapis.com/v0/b/app/o/pushup.gif?alt=media",
  },
];

test("deriveUserChallengePreferences reuses profile fields, lists missing items, and enforces admin constraints", () => {
  const result = deriveUserChallengePreferences(
    {
      fitnessLevel: "Advanced",
      trainingLocation: "Gym",
      equipment: ["dumbbells", "barbell"],
      daysPerWeek: 6,
      sessionLength: "45 min",
      fitnessGoals: "Lose fat and keep strength",
      injuries: ["knee"],
    },
    "home", // admin locks challenge to Home
    {
      supportedLevels: ["beginner", "intermediate"],
      allowedEquipment: ["bodyweight", "dumbbells"],
      weeklyFrequencyMin: 3,
      weeklyFrequencyMax: 4,
    }
  );

  assert.equal(result.preferences.location, "home");
  assert.equal(result.preferences.level, "beginner");
  assert.deepEqual(result.preferences.equipment, ["dumbbells"]);
  assert.equal(result.preferences.daysPerWeek, 4);
  assert.equal(result.preferences.sessionDurationMinutes, 45);
  assert.deepEqual(result.preferences.injuries, ["knee"]);
  assert.equal(result.missingFields.length, 0);
  assert.ok(result.constraintsApplied.length >= 3);

  const sparse = deriveUserChallengePreferences({}, "both", {});
  assert.ok(sparse.missingFields.includes("level"));
  assert.ok(sparse.missingFields.includes("location"));
  assert.ok(sparse.missingFields.includes("daysPerWeek"));
  assert.ok(sparse.missingFields.includes("goal"));
});

test("buildWeeklyBlockPlanId, computeTotalWeeks, and isWeekGenerationNeeded guard completed weeks", () => {
  assert.equal(buildWeeklyBlockPlanId("Immortal 90!", "beginner", 1), "aich_immortal_90_beginner_w1");
  assert.equal(buildWeeklyBlockPlanId("Immortal 90!", "beginner", 1), "aich_immortal_90_beginner_w1");
  assert.equal(computeTotalWeeks(90), 13);
  assert.equal(computeTotalWeeks(180), 26);
  assert.equal(isWeekGenerationNeeded(1, [1, 2]), false);
  assert.equal(isWeekGenerationNeeded(3, [1, 2]), true);
});

test("validateAndNormalizeWeekPlanResponse hydrates real GIFs, preserves recovery days, and rejects invalid plans", () => {
  const pool = filterEligibleExercisesForChallenge({
    library: LIB,
    userLocation: "home",
    userEquipment: [],
    userLevel: "beginner",
    userInjuries: [],
  });

  const valid = validateAndNormalizeWeekPlanResponse(
    {
      title: "Week 1 Foundation",
      summary: "Controlled full-body start.",
      days: [
        {
          dayOfWeek: 1,
          title: "Full Body A",
          focus: "Strength",
          isRecoveryDay: false,
          drills: [
            { exerciseId: "custom_ex_squat", sets: 3, reps: "12", restSeconds: 60 },
            { exerciseId: "hallucinated_id", sets: 3, reps: "10", restSeconds: 60 },
          ],
        },
        {
          dayOfWeek: 2,
          title: "Recovery",
          focus: "Rest & Mobility",
          isRecoveryDay: true,
          drills: [],
        },
      ],
    },
    {
      weekNumber: 2,
      totalDays: 9, // week 2 only has days 8 and 9
      programTitle: "9-Day Starter",
      level: "beginner",
      eligibleMap: pool.eligibleMap,
    }
  );

  assert.equal(valid.ok, true);
  assert.equal(valid.trainingDayCount, 1);
  assert.equal(valid.recoveryDayCount, 1);
  assert.equal(valid.droppedUnverifiedCount, 1);
  assert.equal(valid.days[0].dayNumber, 8);
  assert.equal(valid.days[0].drills[0].gifUrl, LIB[0].gifUrl);
  assert.equal(valid.days[1].isRecoveryDay, true);

  const invalid = validateAndNormalizeWeekPlanResponse(
    {
      title: "Bad Plan",
      summary: "",
      days: [
        {
          dayOfWeek: 1,
          title: "Fake Day",
          focus: "Strength",
          isRecoveryDay: false,
          drills: [{ exerciseId: "does_not_exist", sets: 3, reps: "10", restSeconds: 60 }],
        },
      ],
    },
    {
      weekNumber: 1,
      totalDays: 7,
      programTitle: "Test",
      level: "beginner",
      eligibleMap: pool.eligibleMap,
    }
  );
  assert.equal(invalid.ok, false);
});
