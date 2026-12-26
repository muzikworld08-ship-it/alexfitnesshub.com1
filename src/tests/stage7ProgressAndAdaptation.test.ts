import test from "node:test";
import assert from "node:assert/strict";
import type { AiWorkoutPlanDoc } from "../services/aiWorkoutRulesService";
import {
  rankExerciseSubstitutes,
  type EligibleExerciseRecord,
} from "../services/aiExerciseLibraryMatcher";
import {
  applyDrillSubstitutionToWeekPlan,
  computeWeeklyCompletionStats,
  mergeAdaptedWeekPreservingCompletedDays,
} from "../services/aiChallengeAdaptation";

const ELIGIBLE_POOL: EligibleExerciseRecord[] = [
  {
    id: "ex_pushup",
    name: "Push-Up",
    equipment: "bodyweight",
    equipmentList: ["bodyweight"],
    muscleGroup: "Chest",
    category: "strength",
    categories: ["strength", "upper"],
    difficulty: "beginner",
    gifUrl: "https://cdn.example.com/pushup.gif",
    imageUrl: "https://cdn.example.com/pushup.gif",
  },
  {
    id: "ex_incline_pushup",
    name: "Incline Push-Up",
    equipment: "bodyweight",
    equipmentList: ["bodyweight"],
    muscleGroup: "Chest",
    category: "strength",
    categories: ["strength", "upper"],
    difficulty: "beginner",
    gifUrl: "https://cdn.example.com/incline.gif",
    imageUrl: "https://cdn.example.com/incline.gif",
  },
  {
    id: "ex_db_press",
    name: "Dumbbell Bench Press",
    equipment: "dumbbells",
    equipmentList: ["dumbbells"],
    muscleGroup: "Chest",
    category: "strength",
    categories: ["strength", "upper"],
    difficulty: "intermediate",
    gifUrl: "https://cdn.example.com/dbpress.gif",
    imageUrl: "https://cdn.example.com/dbpress.gif",
  },
  {
    id: "ex_squat",
    name: "Air Squat",
    equipment: "bodyweight",
    equipmentList: ["bodyweight"],
    muscleGroup: "Legs",
    category: "strength",
    categories: ["strength", "lower"],
    difficulty: "beginner",
    gifUrl: "https://cdn.example.com/squat.gif",
    imageUrl: "https://cdn.example.com/squat.gif",
  },
];

function makeWeek(weekNumber = 1): AiWorkoutPlanDoc {
  return {
    planId: `aich_demo_beginner_w${weekNumber}`,
    userId: "u1",
    programId: "demo",
    challengeMode: "ai_personalized",
    weekNumber,
    totalWeeks: 4,
    level: "beginner",
    location: "home",
    equipment: [],
    hasInjuries: false,
    injuries: [],
    status: "approved",
    generationStatus: "ready",
    version: 1,
    isTestCopy: false,
    published: true,
    title: `Week ${weekNumber}`,
    summary: "Original",
    safetyNotice: "Verified",
    droppedUnverifiedCount: 0,
    days: [
      {
        dayNumber: 1,
        title: "Push Day",
        focus: "Chest",
        isRecoveryDay: false,
        drills: [
          {
            exerciseId: "ex_pushup",
            exerciseName: "Push-Up",
            equipment: "bodyweight",
            muscleGroup: "Chest",
            sets: 3,
            reps: "10",
            restSeconds: 60,
            note: "Controlled",
            gifUrl: "https://cdn.example.com/pushup.gif",
          },
        ],
      },
      {
        dayNumber: 2,
        title: "Rest & Walk",
        focus: "Recovery",
        isRecoveryDay: true,
        drills: [],
      },
      {
        dayNumber: 3,
        title: "Lower Day",
        focus: "Legs",
        isRecoveryDay: false,
        drills: [
          {
            exerciseId: "ex_squat",
            exerciseName: "Air Squat",
            equipment: "bodyweight",
            muscleGroup: "Legs",
            sets: 3,
            reps: "12",
            restSeconds: 60,
            note: "Knees out",
            gifUrl: "https://cdn.example.com/squat.gif",
          },
        ],
      },
    ],
    createdAt: "2026-12-26T00:00:00.000Z",
    updatedAt: "2026-12-26T00:00:00.000Z",
    createdBy: "ai_challenge_engine",
  };
}

test("rankExerciseSubstitutes ranks matching muscle/equipment/difficulty first and excludes existing IDs", () => {
  const candidates = rankExerciseSubstitutes(
    {
      exerciseId: "ex_pushup",
      muscleGroup: "Chest",
      category: "strength",
      equipment: "bodyweight",
      difficulty: "beginner",
    },
    ELIGIBLE_POOL,
    ["ex_squat"],
    6
  );

  assert.equal(candidates.length, 2);
  assert.equal(candidates[0].id, "ex_incline_pushup");
  assert.equal(candidates[1].id, "ex_db_press");
  assert.ok(candidates.every((c) => c.id !== "ex_pushup" && c.id !== "ex_squat"));
});

test("computeWeeklyCompletionStats excludes recovery days and calculates accurate percentages", () => {
  const week1 = makeWeek(1);
  const stats = computeWeeklyCompletionStats([week1], ["aich_demo_w1_d1"]);

  assert.equal(stats.totalTrainingDays, 2);
  assert.equal(stats.completedTrainingDays, 1);
  assert.equal(stats.overallPercent, 50);
  assert.equal(stats.perWeek[0].isComplete, false);

  const doneAll = computeWeeklyCompletionStats([week1], ["aich_demo_w1_d1", "aich_demo_w1_d3"]);
  assert.equal(doneAll.overallPercent, 100);
  assert.equal(doneAll.perWeek[0].isComplete, true);
});

test("applyDrillSubstitutionToWeekPlan swaps one drill, keeps real GIF, increments version, and records history", () => {
  const week1 = makeWeek(1);
  const res = applyDrillSubstitutionToWeekPlan({
    weekPlan: week1,
    dayNumber: 1,
    oldExerciseId: "ex_pushup",
    replacement: ELIGIBLE_POOL[1],
    updatedBy: "u1",
  });

  assert.equal(res.ok, true);
  assert.equal(res.oldExerciseName, "Push-Up");
  assert.equal(res.updatedPlan!.version, 2);
  assert.equal(res.updatedPlan!.days[0].drills[0].exerciseId, "ex_incline_pushup");
  assert.equal(res.updatedPlan!.days[0].drills[0].gifUrl, "https://cdn.example.com/incline.gif");
  assert.equal(res.updatedPlan!.days[2].drills[0].exerciseId, "ex_squat");
  assert.equal(res.updatedPlan!.versionHistory?.length, 1);
  assert.ok(res.updatedPlan!.versionHistory![0].summary.includes("Incline Push-Up"));
});

test("mergeAdaptedWeekPreservingCompletedDays keeps completed day verbatim and adapts only future days", () => {
  const existing = makeWeek(1);
  const adapted = makeWeek(1);
  adapted.days[0] = {
    ...adapted.days[0],
    title: "Adapted Push Day",
    drills: [
      {
        exerciseId: "ex_db_press",
        exerciseName: "Dumbbell Bench Press",
        equipment: "dumbbells",
        muscleGroup: "Chest",
        sets: 4,
        reps: "8",
        restSeconds: 90,
        note: "Heavy",
        gifUrl: "https://cdn.example.com/dbpress.gif",
      },
    ],
  };
  adapted.days[2] = {
    ...adapted.days[2],
    title: "Adapted Lower Day",
  };

  const merged = mergeAdaptedWeekPreservingCompletedDays({
    existingWeek: existing,
    adaptedWeek: adapted,
    completedIds: ["aich_demo_w1_d1"],
    updatedBy: "u1",
    adaptationSummary: "Switched to dumbbells",
  });

  assert.equal(merged.version, 2);
  assert.equal(merged.days[0].title, "Push Day");
  assert.equal(merged.days[0].drills[0].exerciseId, "ex_pushup");
  assert.equal(merged.days[2].title, "Adapted Lower Day");
  assert.equal(merged.versionHistory?.[0].note, "Preserved 1 completed day(s) unchanged.");
});
