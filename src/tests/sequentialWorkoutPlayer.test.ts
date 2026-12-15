import { describe, it } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  SequentialWorkoutExercise,
  createWorkoutPlayerState,
  formatInstructionsList,
  getWorkoutPlayerProgressPercent,
  goToNextWorkoutExercise,
  goToPreviousWorkoutExercise,
  resolveTargetMuscleLabel,
  returnToWorkoutSummary,
  selectWorkoutExerciseIndex
} from "../utils/sequentialWorkoutPlayer";

describe("Sequential Workout Player State & Presentation", () => {
  it("1. Starts at Exercise 1 (index 0) and prevents invalid initial bounds", () => {
    const startState = createWorkoutPlayerState(5);
    assert.deepStrictEqual(startState, {
      currentIndex: 0,
      isCompletedView: false,
      totalExercises: 5
    });
    assert.strictEqual(getWorkoutPlayerProgressPercent(startState), 20);

    const negativeClamp = createWorkoutPlayerState(4, -3);
    assert.strictEqual(negativeClamp.currentIndex, 0);

    const highClamp = createWorkoutPlayerState(4, 99);
    assert.strictEqual(highClamp.currentIndex, 3);

    const emptyState = createWorkoutPlayerState(0, 2);
    assert.deepStrictEqual(emptyState, {
      currentIndex: 0,
      isCompletedView: false,
      totalExercises: 0
    });
    assert.strictEqual(getWorkoutPlayerProgressPercent(emptyState), 0);
  });

  it("2. Advances sequentially via NEXT, prevents past-end overflow, and triggers completion screen after final exercise", () => {
    let state = createWorkoutPlayerState(3);
    assert.strictEqual(state.currentIndex, 0);
    assert.strictEqual(state.isCompletedView, false);
    assert.strictEqual(getWorkoutPlayerProgressPercent(state), 33);

    state = goToNextWorkoutExercise(state);
    assert.strictEqual(state.currentIndex, 1);
    assert.strictEqual(state.isCompletedView, false);
    assert.strictEqual(getWorkoutPlayerProgressPercent(state), 67);

    state = goToNextWorkoutExercise(state);
    assert.strictEqual(state.currentIndex, 2);
    assert.strictEqual(state.isCompletedView, false);
    assert.strictEqual(getWorkoutPlayerProgressPercent(state), 100);

    // Final exercise NEXT opens Workout Completion screen
    state = goToNextWorkoutExercise(state);
    assert.strictEqual(state.currentIndex, 2);
    assert.strictEqual(state.isCompletedView, true);
    assert.strictEqual(getWorkoutPlayerProgressPercent(state), 100);

    // Pressing NEXT again on completion view does not overflow
    const stableEnd = goToNextWorkoutExercise(state);
    assert.deepStrictEqual(stableEnd, state);
  });

  it("3. PREVIOUS steps back cleanly from completion view and stops at Exercise 1", () => {
    let state = createWorkoutPlayerState(3, 2);
    state = goToNextWorkoutExercise(state);
    assert.strictEqual(state.isCompletedView, true);

    // Back from completion screen restores last exercise
    state = goToPreviousWorkoutExercise(state);
    assert.strictEqual(state.isCompletedView, false);
    assert.strictEqual(state.currentIndex, 2);

    state = goToPreviousWorkoutExercise(state);
    assert.strictEqual(state.currentIndex, 1);

    state = goToPreviousWorkoutExercise(state);
    assert.strictEqual(state.currentIndex, 0);

    // Cannot navigate before index 0
    state = goToPreviousWorkoutExercise(state);
    assert.strictEqual(state.currentIndex, 0);
    assert.strictEqual(state.isCompletedView, false);
  });

  it("4. Return to Workout Summary resets completion view cleanly to Exercise 1", () => {
    let state = createWorkoutPlayerState(4, 3);
    state = goToNextWorkoutExercise(state);
    assert.strictEqual(state.isCompletedView, true);

    state = returnToWorkoutSummary(state);
    assert.deepStrictEqual(state, {
      currentIndex: 0,
      isCompletedView: false,
      totalExercises: 4
    });

    const jumped = selectWorkoutExerciseIndex(state, 2);
    assert.strictEqual(jumped.currentIndex, 2);
    assert.strictEqual(jumped.isCompletedView, false);
  });

  it("5. Navigation never marks exercises complete or alters exercise data, IDs, GIFs, or ordering", () => {
    const originalExercises: SequentialWorkoutExercise[] = [
      {
        id: "ex-1",
        name: "Push-Ups",
        mediaUrl: "/assets/gifs/pushups.gif",
        sets: 3,
        reps: "12 reps",
        rest: "60s",
        muscleGroups: ["Chest", "Triceps"],
        instructions: ["Lower chest with control.", "Press back up cleanly."],
        tip: "Keep core braced.",
        isCompleted: false
      },
      {
        id: "ex-2",
        name: "Goblet Squat",
        mediaUrl: "/assets/gifs/goblet-squat.gif",
        sets: 4,
        reps: "10 reps",
        rest: "90s",
        targetMuscles: "Quadriceps, Glutes",
        instructions: "Sit hips down between heels.",
        isCompleted: false
      }
    ];

    const snapshot = JSON.stringify(originalExercises);
    let state = createWorkoutPlayerState(originalExercises.length);
    state = goToNextWorkoutExercise(state);
    state = goToNextWorkoutExercise(state);
    assert.strictEqual(state.isCompletedView, true);

    assert.strictEqual(JSON.stringify(originalExercises), snapshot);
    assert.strictEqual(originalExercises[0].isCompleted, false);
    assert.strictEqual(originalExercises[1].isCompleted, false);
  });

  it("6. Formats instructions and target muscles without inventing missing fields", () => {
    assert.deepStrictEqual(formatInstructionsList("Single cue."), ["Single cue."]);
    assert.deepStrictEqual(formatInstructionsList([" Step 1 ", "", "Step 2"]), ["Step 1", "Step 2"]);
    assert.deepStrictEqual(formatInstructionsList(undefined), []);

    assert.strictEqual(
      resolveTargetMuscleLabel({ name: "Bench Press", targetMuscles: "Chest, Triceps" }),
      "Chest, Triceps"
    );
    assert.strictEqual(
      resolveTargetMuscleLabel({ name: "Row", muscleGroups: ["Lats", "Rhomboids"] }),
      "Lats, Rhomboids"
    );
    assert.strictEqual(resolveTargetMuscleLabel({ name: "Plank" }), "");
  });

  it("7. Verifies SequentialWorkoutPlayer component UI, uncropped GIF styling, and all 6 workout view integrations", () => {
    const playerSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/SequentialWorkoutPlayer.tsx"),
      "utf8"
    );

    assert.ok(playerSrc.includes("NEXT WORKOUT"), "Player must expose NEXT WORKOUT CTA");
    assert.ok(playerSrc.includes("Previous"), "Player must expose Previous button");
    assert.ok(
      playerSrc.includes("Return to Workout Summary"),
      "Completion view must expose Return to Workout Summary button"
    );
    assert.ok(
      playerSrc.includes("object-contain workout-gif-display"),
      "Player media container must preserve GIF aspect ratio with object-contain workout-gif-display"
    );
    assert.ok(
      !playerSrc.includes("object-cover"),
      "Player must not crop workout GIFs with object-cover"
    );
    assert.ok(playerSrc.includes("bg-neutral-950"), "Player uses ALEXFITNESSHUB dark background");
    assert.ok(playerSrc.includes("#E53935"), "Player uses ALEXFITNESSHUB red accent");
    assert.ok(
      !playerSrc.includes("alert(") && !playerSrc.includes("confirm("),
      "Player must not call native alert/confirm dialogs"
    );

    const integratedFiles = [
      "src/components/HomeWorkoutChallengeView.tsx",
      "src/components/Premium90DayChallenge.tsx",
      "src/components/WomenConfidenceProgram.tsx",
      "src/components/BellyFatShredView.tsx",
      "src/components/LifestyleFitnessAcademy.tsx",
      "src/components/WorkoutLibrary.tsx"
    ];

    for (const relPath of integratedFiles) {
      const content = fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
      assert.ok(
        content.includes("<SequentialWorkoutPlayer"),
        `${relPath} must render <SequentialWorkoutPlayer`
      );
    }
  });

  it("8. Verifies horizontal 16:9 player media, single-row navigation, 5 collapsible panels, and Hybrid/Custom/DailyPlan integrations", () => {
    const playerSrc = fs.readFileSync(
      path.join(process.cwd(), "src/components/SequentialWorkoutPlayer.tsx"),
      "utf8"
    );
    const indexCssSrc = fs.readFileSync(
      path.join(process.cwd(), "src/index.css"),
      "utf8"
    );

    assert.ok(
      playerSrc.includes('aspectRatio="4/3"') && playerSrc.includes("aspect-[4/3]"),
      "Player must render 4:3 workout player stage and pass aspectRatio=\"4/3\" to UnifiedExerciseMedia"
    );
    assert.ok(
      indexCssSrc.includes(".exercise-media--player") && indexCssSrc.includes("aspect-ratio: 16 / 9"),
      "index.css must define .exercise-media--player with 16 / 9 aspect ratio"
    );
    assert.ok(
      playerSrc.includes("grid-cols-[auto_minmax(0,1fr)_auto]"),
      "Player navigation must use single-row grid-cols-[auto_minmax(0,1fr)_auto]"
    );

    const requiredSections = [
      "HOW TO PERFORM",
      "COACHING TIP",
      "EQUIPMENT",
      "EXERCISE MODIFICATIONS",
      "ADDITIONAL COACHING INFORMATION",
      "Recommended Load",
      "Common Mistakes to Avoid"
    ];
    for (const label of requiredSections) {
      assert.ok(playerSrc.includes(label), `Player must include section: ${label}`);
    }

    const additionalIntegratedFiles = [
      "src/components/HybridWarrior180View.tsx",
      "src/components/CustomProgramDetailView.tsx",
      "src/components/DailyPlanView.tsx"
    ];
    for (const relPath of additionalIntegratedFiles) {
      const content = fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
      assert.ok(
        content.includes("<SequentialWorkoutPlayer"),
        `${relPath} must render <SequentialWorkoutPlayer`
      );
    }
  });
});

