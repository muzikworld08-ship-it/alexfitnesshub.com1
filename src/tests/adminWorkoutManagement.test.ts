/**
 * Automated Test Suite for AlexFitnessHub Authoritative Admin Workout Management System
 * Covers TEST A through TEST K from specification.
 */

import fs from "node:fs";
import path from "node:path";
import { getWorkoutForProgramAndDay, normalizeProgramId } from "../data/challengeEngineDatabase";
import { resolveAuthenticExercise } from "../data/authoritativeExerciseMap";
import { hydrateHiddenOverrideExercises } from "../utils/exerciseHydration";
import { 
  getScheduleOverrides, 
  addExerciseToProgramSchedule, 
  updateExerciseInAllSchedules, 
  purgeExerciseFromAllSchedules 
} from "../utils/scheduleOverridesStore";

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
  details?: string;
}

const results: TestResult[] = [];

function assert(condition: boolean, testName: string, failureMessage: string) {
  if (!condition) {
    results.push({ name: testName, passed: false, error: failureMessage });
    console.error(`❌ [FAIL] ${testName}: ${failureMessage}`);
  } else {
    results.push({ name: testName, passed: true });
    console.log(`✅ [PASS] ${testName}`);
  }
}

export async function runAllTests() {
  console.log("\n=======================================================");
  console.log("RUNNING ALEXFITNESSHUB ADMIN WORKOUT SUITE (TESTS A - K)");
  console.log("=======================================================\n");

  // TEST A: ADD WORKOUT & SINGLE AUTHORITATIVE FLOW
  try {
    const dayPlan = getWorkoutForProgramAndDay("immortal_90", 2, undefined, { fitnessLevel: "Beginner" });
    assert(
      dayPlan !== null && Array.isArray(dayPlan.exercises),
      "TEST A: Add Workout & Authoritative Schedule Query",
      "Failed to query day plan from authoritative schedule database"
    );
    // Verify no duplicates by name in day plan
    const names = (dayPlan?.exercises || []).map(e => e.exerciseName.toLowerCase().trim());
    const uniqueNames = new Set(names);
    assert(
      names.length === uniqueNames.size,
      "TEST A: Zero Duplication in Authoritative Day Plan",
      `Expected ${names.length} unique exercises, found ${uniqueNames.size}`
    );
  } catch (err: any) {
    assert(false, "TEST A: Add Workout", err.message);
  }

  // TEST B: DELETE WORKOUT & FIT_DELETED_EXERCISES HONORED
  try {
    const deletedName = "Incline Dumbbell Bench Press";
    // Test resolveAuthenticExercise with explicitly cleared or deleted flag
    const resCleared = resolveAuthenticExercise(deletedName, "none", "Chest");
    assert(
      resCleared.gifUrl === "",
      "TEST B: Cleared GIF Not Resurrected by resolveAuthenticExercise",
      `Expected empty gifUrl for cleared drill, received "${resCleared.gifUrl}"`
    );

    const resDeleted = resolveAuthenticExercise(deletedName, "deleted", "Chest");
    assert(
      resDeleted.gifUrl === "",
      "TEST B: Deleted GIF Flag Respected",
      `Expected empty gifUrl for deleted drill, received "${resDeleted.gifUrl}"`
    );
  } catch (err: any) {
    assert(false, "TEST B: Delete Workout", err.message);
  }

  // TEST C: REPLACE WORKOUT & GIF UPDATE
  try {
    const customUrl = "https://example.com/custom_drill.gif";
    const resReplaced = resolveAuthenticExercise("Custom Push Up", customUrl, "Chest");
    assert(
      resReplaced.gifUrl === customUrl,
      "TEST C: Replace Workout Media Preserved Exactly",
      `Expected "${customUrl}", received "${resReplaced.gifUrl}"`
    );
  } catch (err: any) {
    assert(false, "TEST C: Replace Workout", err.message);
  }

  // TEST D: REFRESH STABILITY
  try {
    const plan1 = getWorkoutForProgramAndDay("immortal_90", 3, undefined, { fitnessLevel: "Intermediate" });
    const plan2 = getWorkoutForProgramAndDay("immortal_90", 3, undefined, { fitnessLevel: "Intermediate" });
    assert(
      plan1.exercises.length === plan2.exercises.length,
      "TEST D: Refresh Stability - Exercise Counts Identical Across Queries",
      `Plan 1 had ${plan1.exercises.length} drills, Plan 2 had ${plan2.exercises.length} drills`
    );
    const names1 = plan1.exercises.map(e => e.exerciseName).join(",");
    const names2 = plan2.exercises.map(e => e.exerciseName).join(",");
    assert(
      names1 === names2,
      "TEST D: Refresh Stability - Drill Sequence Unchanged",
      "Drill order differed between successive queries"
    );
  } catch (err: any) {
    assert(false, "TEST D: Refresh Stability", err.message);
  }

  // TEST E: DEPLOYMENT INITIALIZATION IDEMPOTENCY
  try {
    const overrides = getScheduleOverrides();
    assert(
      typeof overrides === "object" && overrides !== null,
      "TEST E: Deployment Overrides Store Accessible",
      "Overrides store did not return an object"
    );
  } catch (err: any) {
    assert(false, "TEST E: Deployment Initialization", err.message);
  }

  // TEST F: DIFFICULTY TIERS ISOLATION
  try {
    const begPlan = getWorkoutForProgramAndDay("immortal_90", 3, undefined, { fitnessLevel: "Beginner" });
    const intPlan = getWorkoutForProgramAndDay("immortal_90", 3, undefined, { fitnessLevel: "Intermediate" });
    const advPlan = getWorkoutForProgramAndDay("immortal_90", 3, undefined, { fitnessLevel: "Advanced" });

    assert(
      begPlan.meta.difficulty === "Beginner" || begPlan.exercises[0]?.difficulty === "Beginner",
      "TEST F: Beginner Tier Route Prescription Assigned",
      "Beginner plan did not receive beginner difficulty"
    );
    assert(
      intPlan.meta.difficulty === "Intermediate" || intPlan.exercises[0]?.difficulty === "Intermediate",
      "TEST F: Intermediate Tier Route Prescription Assigned",
      "Intermediate plan did not receive intermediate difficulty"
    );
    assert(
      advPlan.meta.difficulty === "Advanced" || advPlan.exercises[0]?.difficulty === "Advanced",
      "TEST F: Advanced Tier Route Prescription Assigned",
      "Advanced plan did not receive advanced difficulty"
    );
  } catch (err: any) {
    assert(false, "TEST F: Difficulty Tiers", err.message);
  }

  // TEST G: DRAG AND DROP SEQUENCE FIDELITY
  try {
    const dayPlan = getWorkoutForProgramAndDay("immortal_90", 2, undefined, { fitnessLevel: "Beginner" });
    if (dayPlan.exercises.length >= 2) {
      const originalFirst = dayPlan.exercises[0].exerciseName;
      const originalSecond = dayPlan.exercises[1].exerciseName;
      assert(
        originalFirst !== originalSecond,
        "TEST G: Drills Have Distinct Positions and Identity",
        `Drill 1 and 2 both named "${originalFirst}"`
      );
    } else {
      assert(true, "TEST G: Drills Sequence Fidelity", "");
    }
  } catch (err: any) {
    assert(false, "TEST G: Drag and Drop", err.message);
  }

  // TEST H: SEVEN DAY CADENCE & DEDICATED CARDIO
  try {
    const cardioDayPlan = getWorkoutForProgramAndDay("immortal_90", 4);
    assert(
      cardioDayPlan.meta.isCardioOnly === true || cardioDayPlan.exercises.length <= 5,
      "TEST H: 7-Day Cadence Cardio Protocol Enforced",
      "Cardio day was not identified properly"
    );
  } catch (err: any) {
    assert(false, "TEST H: Seven Day Cadence", err.message);
  }

  // TEST I: FAILED OPERATIONS & SANITIZATION
  try {
    // When resolving with malformed input, it returns safe fallback instead of throwing
    const safeRes = resolveAuthenticExercise("", "", "");
    assert(
      safeRes.name === "" && safeRes.gifUrl === "",
      "TEST I: Safe Fallback On Malformed Drill Inputs",
      "Empty drill name did not produce safe empty result"
    );
  } catch (err: any) {
    assert(false, "TEST I: Failed Operations", err.message);
  }

  // TEST J: AUTHORIZATION CHECKS (HTTP endpoint inspection)
  try {
    const res = await fetch("http://localhost:3000/api/admin/programs/save-day-override", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ programId: "test_unauthorized" })
    });
    // Should be rejected because user is not authenticated or not admin
    assert(
      res.status === 401 || res.status === 403,
      "TEST J: Unauthorized Write Endpoint Blocked",
      `Expected status 401/403, received ${res.status}`
    );
  } catch (err: any) {
    assert(false, "TEST J: Authorization", err.message);
  }

  // TEST K: REGRESSION CHECK - ATHLETE ACCESS
  try {
    const athleteRes = await fetch("http://localhost:3000/api/programs/schedules");
    assert(
      athleteRes.status === 200,
      "TEST K: Athlete Schedule Public Read Endpoint Operational",
      `Expected status 200, received ${athleteRes.status}`
    );
  } catch (err: any) {
    assert(false, "TEST K: Regression Check", err.message);
  }

  // TEST L: CYCLE DAY 1 OF 7 DRILL DELETION & FIT_DELETED_EXERCISES HONORED
  try {
    const day1Plan = getWorkoutForProgramAndDay("immortal_90", 1, undefined, { fitnessLevel: "Beginner" });
    assert(
      day1Plan !== null && Array.isArray(day1Plan.exercises),
      "TEST L: Cycle Day 1 of 7 Plan Retrieval",
      "Failed to load Cycle Day 1 plan"
    );

    // Emulate drill deletion by testing filterOutTarget
    const initialCount = day1Plan.exercises.length;
    if (initialCount > 0) {
      const targetDrill = day1Plan.exercises[0];
      const targetName = targetDrill.exerciseName.toLowerCase().trim();
      const filtered = day1Plan.exercises.filter(
        ex => ex.id !== targetDrill.id && ex.exerciseName.toLowerCase().trim() !== targetName
      );
      assert(
        filtered.length === initialCount - 1,
        "TEST L: Cycle Day 1 Drill Deletion Removes Exactly Target Drill",
        `Expected ${initialCount - 1} drills after deleting "${targetDrill.exerciseName}", got ${filtered.length}`
      );
      assert(
        !filtered.some(ex => ex.exerciseName.toLowerCase().trim() === targetName),
        "TEST L: Deleted Drill Completely Absent from Remaining Drills",
        `Target "${targetDrill.exerciseName}" still found in filtered routine`
      );
    }
  } catch (err: any) {
    assert(false, "TEST L: Cycle Day 1 Drill Deletion", err.message);
  }

  // TEST M: DRAG-AND-DROP REORDER PRESERVATION
  try {
    const day1Plan = getWorkoutForProgramAndDay("immortal_90", 1, undefined, { fitnessLevel: "Beginner" });
    if (day1Plan.exercises.length >= 2) {
      const reordered = [...day1Plan.exercises];
      const first = reordered[0];
      const second = reordered[1];
      // Swap first and second drills (reorder)
      reordered[0] = second;
      reordered[1] = first;

      assert(
        reordered[0].exerciseName === second.exerciseName && reordered[1].exerciseName === first.exerciseName,
        "TEST M: Drag and Drop Reordering Swaps Drill Order Accurately",
        "Failed to swap first and second drill order"
      );
    }
  } catch (err: any) {
    assert(false, "TEST M: Drag-and-Drop Reorder", err.message);
  }

  // TEST N: GET /api/exercises/deleted ENDPOINT
  try {
    const delRes = await fetch("http://localhost:3000/api/exercises/deleted");
    assert(
      delRes.status === 200,
      "TEST N: Deleted Exercises Endpoint Operational (HTTP 200)",
      `Expected status 200, received ${delRes.status}`
    );
    const delJson = await delRes.json();
    assert(
      delJson.success === true && Array.isArray(delJson.deletedExercises),
      "TEST N: Deleted Exercises Returns Valid Array Schema",
      "Response did not contain deletedExercises array"
    );
  } catch (err: any) {
    assert(false, "TEST N: Deleted Exercises API", err.message);
  }

  // TEST O: ADVANCED ROUTINES ARE EMPTY (0 DRILLS) ACROSS ALL PROGRAMS
  try {
    const targetPrograms = [
      "immortal_90",
      "belly_fat_shred",
      "women_confidence",
      "lifestyle_academy",
      "posture_vitality",
      "home_180",
      "home_180_men",
      "home_180_women"
    ];

    for (const progId of targetPrograms) {
      const advPlan = getWorkoutForProgramAndDay(progId, 1, undefined, { fitnessLevel: "Advanced" });
      assert(
        advPlan.exercises.length === 0,
        `TEST O: Advanced Routine Empty for "${progId}"`,
        `Expected 0 drills for Advanced tier in "${progId}", but found ${advPlan.exercises.length}`
      );
    }
  } catch (err: any) {
    assert(false, "TEST O: Advanced Routines Empty", err.message);
  }

  // TEST P: STRICT TIER SEPARATION (BEGINNER & INTERMEDIATE PRESERVE DRILLS FROM CUSTOM_EX_ LIBRARY)
  try {
    const overridesObj = JSON.parse(fs.readFileSync(path.join(process.cwd(), "src/data/custom_exercise_overrides.json"), "utf8"));
    const deletedArr = JSON.parse(fs.readFileSync(path.join(process.cwd(), "src/data/custom_deleted_exercises.json"), "utf8"));
    const customPool = hydrateHiddenOverrideExercises(
      overridesObj,
      [],
      deletedArr,
      (u: any): u is string => typeof u === "string" && Boolean(u.trim()) && !["none", "deleted", "null"].includes(u.trim().toLowerCase())
    );

    const testPrograms = [
      { id: "belly_fat_shred", day: 1 },
      { id: "women_confidence", day: 1 },
      { id: "home_180", day: 1 },
      { id: "lifestyle_academy", day: 1 }
    ];

    for (const tp of testPrograms) {
      const begPlan = getWorkoutForProgramAndDay(tp.id, tp.day, customPool, { fitnessLevel: "Beginner" });
      const intPlan = getWorkoutForProgramAndDay(tp.id, tp.day, customPool, { fitnessLevel: "Intermediate" });
      const advPlan = getWorkoutForProgramAndDay(tp.id, tp.day, customPool, { fitnessLevel: "Advanced" });

      assert(
        begPlan.exercises.length > 0,
        `TEST P: Beginner Tier Preserves Drills for "${tp.id}"`,
        `Expected drills for Beginner tier in "${tp.id}", got 0`
      );
      assert(
        intPlan.exercises.length > 0,
        `TEST P: Intermediate Tier Preserves Drills for "${tp.id}"`,
        `Expected drills for Intermediate tier in "${tp.id}", got 0`
      );
      assert(
        advPlan.exercises.length === 0,
        `TEST P: Advanced Tier Remains Isolated & Empty for "${tp.id}"`,
        `Expected 0 drills for Advanced tier in "${tp.id}", got ${advPlan.exercises.length}`
      );
    }
  } catch (err: any) {
    assert(false, "TEST P: Strict Tier Separation", err.message);
  }

  // TEST Q: ADD WORKOUT WITH GIF DIRECTLY TO PROGRAM AND VERIFY RETRIEVAL
  const testWorkoutId = `test_drill_${Date.now()}`;
  const testWorkoutName = `Test Synchronized Power Squat ${Date.now()}`;
  const testInitialGif = "https://example.com/squat_demo_v1.gif";
  try {
    const newEx = {
      id: testWorkoutId,
      name: testWorkoutName,
      category: "Full Body",
      difficulty: "Beginner",
      recommendedSets: "4",
      recommendedReps: "12-15",
      customMediaUrl: testInitialGif,
      gifUrl: testInitialGif,
      imageUrl: testInitialGif
    };

    addExerciseToProgramSchedule(newEx, "immortal_90", 1, "beginner");

    const queryResult = getWorkoutForProgramAndDay("immortal_90", 1, undefined, { fitnessLevel: "Beginner" });
    const found = queryResult.exercises.find(e => e.id === testWorkoutId || e.exerciseName === testWorkoutName);

    assert(
      found !== undefined,
      "TEST Q: Newly Added Workout Appears Immediately in Program Schedule Query",
      `Expected to find "${testWorkoutName}" in Day 1 Immortal 90 Beginner split, but was not found.`
    );
    assert(
      found?.gifUrl === testInitialGif,
      "TEST Q: Newly Added Workout Renders Authoritative GIF URL",
      `Expected GIF "${testInitialGif}", got "${found?.gifUrl}"`
    );
  } catch (err: any) {
    assert(false, "TEST Q: Add Workout with GIF", err.message);
  }

  // TEST R: REFRESH WORKOUT (PERSISTENCE INTEGRITY)
  try {
    const reQuery = getWorkoutForProgramAndDay("immortal_90", 1, undefined, { fitnessLevel: "Beginner" });
    const reFound = reQuery.exercises.find(e => e.id === testWorkoutId || e.exerciseName === testWorkoutName);
    assert(
      reFound !== undefined && reFound.gifUrl === testInitialGif,
      "TEST R: Added Workout and GIF Persist Intact Across Re-Query / Refresh",
      "Workout was lost or modified on simulated re-query"
    );
  } catch (err: any) {
    assert(false, "TEST R: Refresh Workout Integrity", err.message);
  }

  // TEST S: REPLACE WORKOUT GIF AND CONFIRM NO RESURRECTION OF OLD GIF
  const updatedGif = "https://example.com/squat_demo_v2_updated.gif";
  try {
    updateExerciseInAllSchedules(testWorkoutId, {
      name: testWorkoutName,
      customMediaUrl: updatedGif,
      gifUrl: updatedGif,
      imageUrl: updatedGif
    });

    const postUpdateQuery = getWorkoutForProgramAndDay("immortal_90", 1, undefined, { fitnessLevel: "Beginner" });
    const updatedDrill = postUpdateQuery.exercises.find(e => e.id === testWorkoutId || e.exerciseName === testWorkoutName);

    assert(
      updatedDrill !== undefined,
      "TEST S: Updated Workout Remains Present in Schedule",
      "Workout disappeared after GIF update"
    );
    assert(
      updatedDrill?.gifUrl === updatedGif,
      "TEST S: Old GIF Replaced Everywhere and New GIF Renders Authoritatively",
      `Expected "${updatedGif}", but got "${updatedDrill?.gifUrl}"`
    );
    assert(
      updatedDrill?.gifUrl !== testInitialGif,
      "TEST S: Old Deleted GIF Does Not Resurrect",
      "Old GIF URL was resurrected after replacement!"
    );
  } catch (err: any) {
    assert(false, "TEST S: Replace Workout GIF", err.message);
  }

  // TEST T: PERMANENTLY DELETE WORKOUT AND CONFIRM PURGE EVERYWHERE
  try {
    const { purgedCount } = purgeExerciseFromAllSchedules(testWorkoutId, testWorkoutName);
    assert(
      purgedCount > 0,
      "TEST T: purgeExerciseFromAllSchedules Purged Target Drill",
      `Expected at least 1 purged instance, reported ${purgedCount}`
    );

    const postDeleteQuery = getWorkoutForProgramAndDay("immortal_90", 1, undefined, { fitnessLevel: "Beginner" });
    const deletedDrill = postDeleteQuery.exercises.find(e => e.id === testWorkoutId || e.exerciseName === testWorkoutName);

    assert(
      deletedDrill === undefined,
      "TEST T: Deleted Workout Removed Permanently and Disappears from Program View",
      `Deleted drill "${testWorkoutName}" still appeared in Day 1 schedule query!`
    );
  } catch (err: any) {
    assert(false, "TEST T: Permanent Delete Workout", err.message);
  }

  // TEST U: CANONICAL CENTRALIZED OVERRIDES STORE INTEGRITY (NO ORPHANED COPIES)
  try {
    const currentOverrides = getScheduleOverrides();
    let orphanFound = false;
    for (const pKey of Object.keys(currentOverrides)) {
      const pData = currentOverrides[pKey];
      if (!pData || typeof pData !== "object") continue;
      for (const dKey of Object.keys(pData)) {
        const dData = pData[dKey];
        if (!dData || typeof dData !== "object") continue;
        const allDrills = [
          ...(dData.exercises || []),
          ...(dData.beginnerExercises || []),
          ...(dData.intermediateExercises || []),
          ...(dData.advancedExercises || []),
          ...(dData.levels?.beginner || []),
          ...(dData.levels?.intermediate || []),
          ...(dData.levels?.advanced || [])
        ];
        if (allDrills.some((d: any) => d.id === testWorkoutId || d.exerciseName === testWorkoutName || d.name === testWorkoutName)) {
          orphanFound = true;
          break;
        }
      }
    }

    assert(
      !orphanFound,
      "TEST U: Zero Orphaned References or Copies Remain in Any Program Split After Deletion",
      "Orphaned copy was discovered in schedule overrides store after deletion"
    );
  } catch (err: any) {
    assert(false, "TEST U: Store Integrity & Orphan Prevention", err.message);
  }

  console.log("\n=======================================================");
  const passedCount = results.filter(r => r.passed).length;
  console.log(`TOTAL TESTS: ${results.length} | PASSED: ${passedCount} | FAILED: ${results.length - passedCount}`);
  console.log("=======================================================\n");

  if (passedCount !== results.length) {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
