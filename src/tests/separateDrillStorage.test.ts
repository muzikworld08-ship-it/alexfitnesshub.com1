import assert from "node:assert/strict";
import {
  addEntryToDayDoc,
  buildMigrationPlanFromLegacy,
  clearLevelStorageCacheForTests,
  findExerciseUsageAcrossPrograms,
  getCachedLevelDay,
  makeLevelDrillCompletionKey,
  removeEntryFromDayDoc,
  reorderEntriesInDayDoc,
  setCachedLevelDay,
  updateEntryInDayDoc,
  type DrillLevelId
} from "../services/challengeLevelStorage";
import { getWorkoutForProgramAndDay } from "../data/challengeEngineDatabase";
import { setScheduleOverridesFromAdmin } from "../utils/scheduleOverridesStore";

const prog = "test_isolation_90";

clearLevelStorageCacheForTests();

// 1. Add drill to Beginner -> Intermediate & Advanced stay unchanged (empty)
const begDay1 = addEntryToDayDoc(null, "beginner", 1, "cycle_1", {
  exerciseId: "ex_pushup",
  exerciseName: "Push-Up",
  sets: 3,
  reps: "10-12"
});
setCachedLevelDay(prog, "beginner", begDay1);

const begDay1b = addEntryToDayDoc(getCachedLevelDay(prog, "beginner", 1), "beginner", 1, "cycle_1", {
  exerciseId: "ex_dip",
  exerciseName: "Bench Dip",
  sets: 3,
  reps: "12"
});
setCachedLevelDay(prog, "beginner", begDay1b);

assert.equal(getCachedLevelDay(prog, "beginner", 1)?.exercises.length, 2, "Beginner should have 2 drills");
assert.equal(getCachedLevelDay(prog, "intermediate", 1), null, "Intermediate must NOT receive Beginner drills");
assert.equal(getCachedLevelDay(prog, "advanced", 1), null, "Advanced must NOT receive Beginner drills");

// Seed Intermediate and Advanced independently with the SAME exerciseId to prove entryId isolation
const intDay1 = addEntryToDayDoc(null, "intermediate", 1, "cycle_1", {
  exerciseId: "ex_pushup",
  exerciseName: "Push-Up",
  sets: 4,
  reps: "12-15"
});
setCachedLevelDay(prog, "intermediate", intDay1);

const advDay1 = addEntryToDayDoc(null, "advanced", 1, "cycle_1", {
  exerciseId: "ex_pushup",
  exerciseName: "Push-Up",
  sets: 5,
  reps: "20"
});
setCachedLevelDay(prog, "advanced", advDay1);

// 2. Delete in Beginner by entryId -> Intermediate & Advanced unchanged
const begEntryToDelete = getCachedLevelDay(prog, "beginner", 1)!.exercises[0].entryId;
const begAfterDelete = removeEntryFromDayDoc(getCachedLevelDay(prog, "beginner", 1)!, begEntryToDelete);
setCachedLevelDay(prog, "beginner", begAfterDelete);

assert.equal(getCachedLevelDay(prog, "beginner", 1)?.exercises.length, 1, "Beginner should now have 1 drill");
assert.equal(getCachedLevelDay(prog, "intermediate", 1)?.exercises.length, 1, "Intermediate MUST stay unchanged");
assert.equal(getCachedLevelDay(prog, "advanced", 1)?.exercises.length, 1, "Advanced MUST stay unchanged");

// 3. Edit & Reorder in Beginner -> Intermediate & Advanced unchanged
const begWithTwo = addEntryToDayDoc(getCachedLevelDay(prog, "beginner", 1), "beginner", 1, "cycle_1", {
  exerciseId: "ex_plank",
  exerciseName: "Plank",
  sets: 3,
  reps: "45s"
});
const firstEntryId = begWithTwo.exercises[0].entryId;
const secondEntryId = begWithTwo.exercises[1].entryId;
const begEdited = updateEntryInDayDoc(begWithTwo, firstEntryId, { sets: 9, notes: "Slow eccentric" });
const begReordered = reorderEntriesInDayDoc(begEdited, [secondEntryId, firstEntryId]);
setCachedLevelDay(prog, "beginner", begReordered);

assert.equal(getCachedLevelDay(prog, "beginner", 1)?.exercises[0].exerciseId, "ex_plank");
assert.equal(getCachedLevelDay(prog, "beginner", 1)?.exercises[1].sets, 9);
assert.equal(getCachedLevelDay(prog, "intermediate", 1)?.exercises[0].sets, 4, "Intermediate sets untouched");
assert.equal(getCachedLevelDay(prog, "advanced", 1)?.exercises[0].sets, 5, "Advanced sets untouched");

// 4. User-side getWorkoutForProgramAndDay reads only current level
const begPlan = getWorkoutForProgramAndDay(prog, 1, undefined, { fitnessLevel: "Beginner" });
const intPlan = getWorkoutForProgramAndDay(prog, 1, undefined, { fitnessLevel: "Intermediate" });
const advPlan = getWorkoutForProgramAndDay(prog, 1, undefined, { fitnessLevel: "Advanced" });
assert.equal(begPlan.exercises.length, 2);
assert.equal(begPlan.exercises[0].exerciseName, "Plank");
assert.equal(intPlan.exercises.length, 1);
assert.equal(intPlan.exercises[0].sets, 4);
assert.equal(advPlan.exercises.length, 1);
assert.equal(advPlan.exercises[0].sets, 5);

// 5. Legacy fallback isolation (Intermediate MUST NOT inherit Beginner from legacy override!)
const legacyProg = "legacy_only_test";
setScheduleOverridesFromAdmin({
  [legacyProg]: {
    cycle_1: {
      title: "Day 1 Legacy",
      exercises: [{ id: "leg_1", name: "Legacy Bench", addedByAdmin: true }],
      levels: {
        beginner: [{ id: "leg_1", name: "Legacy Bench", addedByAdmin: true }]
      }
    }
  }
});
const legBeg = getWorkoutForProgramAndDay(legacyProg, 1, undefined, { fitnessLevel: "Beginner" });
const legInt = getWorkoutForProgramAndDay(legacyProg, 1, undefined, { fitnessLevel: "Intermediate" });
const legAdv = getWorkoutForProgramAndDay(legacyProg, 1, undefined, { fitnessLevel: "Advanced" });
assert.equal(legBeg.exercises.length, 1, "Legacy beginner has 1 drill");
assert.equal(legInt.exercises.length, 0, "Legacy intermediate MUST NOT inherit beginner drills");
assert.equal(legAdv.exercises.length, 0, "Legacy advanced MUST NOT inherit beginner drills");

// 6. Completion keys separate per level
const begKey = makeLevelDrillCompletionKey(prog, "beginner", 1, "entry_abc");
const intKey = makeLevelDrillCompletionKey(prog, "intermediate", 1, "entry_abc");
const advKey = makeLevelDrillCompletionKey(prog, "advanced", 1, "entry_abc");
assert.notEqual(begKey, intKey);
assert.notEqual(intKey, advKey);
assert.equal(begKey, `${prog}_beginner_1_entry_abc`);
assert.equal(intKey, `${prog}_intermediate_1_entry_abc`);

// 7. Usage scanner detects "Used in N programs/levels"
const usage = findExerciseUsageAcrossPrograms("ex_pushup", "Push-Up");
assert.equal(usage.programLevelCount, 2, "Push-Up remains in Intermediate and Advanced only");

// 8. Idempotent migration plan
const migratedSet = new Set<string>();
const legacySample = {
  prog_a: {
    cycle_1: {
      title: "Chest Day",
      focus: "Chest",
      exercises: [{ id: "bench", name: "Bench Press", sets: 3, reps: "10" }],
      levels: {
        beginner: [{ id: "bench", name: "Bench Press", sets: 3, reps: "10" }],
        intermediate: [{ id: "incline", name: "Incline Press", sets: 4, reps: "8" }],
        advanced: [{ id: "weighted_dip", name: "Weighted Dip", sets: 5, reps: "6" }]
      }
    }
  }
};
const firstRun = buildMigrationPlanFromLegacy(
  legacySample,
  (p: string, l: DrillLevelId) => migratedSet.has(`${p}::${l}`)
);
firstRun.writes.forEach((w) => migratedSet.add(`${w.programId}::${w.levelId}`));
const secondRun = buildMigrationPlanFromLegacy(
  legacySample,
  (p: string, l: DrillLevelId) => migratedSet.has(`${p}::${l}`)
);

assert.equal(firstRun.report.programs, 1);
assert.equal(firstRun.report.levels, 3);
assert.equal(firstRun.report.days, 3);
assert.equal(firstRun.report.drillsCopied, 3);
assert.equal(secondRun.report.levels, 0, "Second migration run must be idempotent");
assert.equal(secondRun.report.skippedExisting, 3, "Second run skips all 3 already-migrated levels");

console.log("SEPARATE_DRILL_STORAGE_TEST_PASS", {
  firstMigration: firstRun.report,
  secondMigration: secondRun.report,
  usageForPushUp: usage.programLevelLabels
});
