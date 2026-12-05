import { describe, it } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  FORM_INSTRUCTIONS_LABEL,
  FORM_INSTRUCTIONS_PLACEHOLDER,
  FORM_INSTRUCTIONS_MAX_LENGTH,
  PUBLIC_INSTRUCTIONS_HEADING,
  clampFormInstructionsInput,
  formatFormInstructionsCounter,
  resolveExerciseFormInstructions,
  sanitizeFormInstructions
} from "../utils/formInstructions";
import {
  createWorkoutPlayerState,
  goToNextWorkoutExercise,
  goToPreviousWorkoutExercise,
  SequentialWorkoutExercise
} from "../utils/sequentialWorkoutPlayer";
import { hydrateHiddenOverrideExercises } from "../utils/exerciseHydration";
import { setScheduleOverridesFromAdmin, updateExerciseInAllSchedules } from "../utils/scheduleOverridesStore";
import { Exercise } from "../data/exercises";

describe("Admin-Managed Exercise Form & Equipment Instructions", () => {
  it("1 & 2. Adds instructions to existing exercise, preserves wording verbatim, and updates on re-edit without duplicates", () => {
    const existingCatalog: Exercise[] = [
      {
        id: "custom_ex_barbell_row",
        name: "Barbell Bent-Over Row",
        muscleGroups: ["Back"],
        difficulty: "Intermediate",
        instructions: ["Pull bar toward lower ribs."],
        equipment: ["Barbell"],
        category: "Back",
        categories: ["Back"],
        isPremium: false,
        gifUrl: "https://example.com/barbell-row.gif"
      }
    ];

    // Existing exercise without instructions defaults cleanly to ""
    assert.strictEqual(resolveExerciseFormInstructions({ id: "custom_ex_barbell_row" }, existingCatalog), "");

    // Add instructions to existing exercise
    const firstWording = "Grip barbell just outside shoulder width, hinge hips back 45 degrees, and pull bar to lower ribcage.";
    const updatedOnce: Exercise[] = existingCatalog.map((ex) =>
      ex.id === "custom_ex_barbell_row"
        ? { ...ex, formInstructions: sanitizeFormInstructions(firstWording) }
        : ex
    );
    assert.strictEqual(updatedOnce.length, 1);
    assert.strictEqual(
      resolveExerciseFormInstructions({ id: "custom_ex_barbell_row", name: "Barbell Bent-Over Row" }, updatedOnce),
      firstWording
    );

    // Edit/replace previously saved instructions
    const editedWording = "Use overhand grip on barbell, brace lats, pull elbows back cleanly without jerking torso.";
    const updatedTwice: Exercise[] = updatedOnce.map((ex) =>
      ex.id === "custom_ex_barbell_row"
        ? { ...ex, formInstructions: sanitizeFormInstructions(editedWording) }
        : ex
    );
    assert.strictEqual(updatedTwice.length, 1);
    assert.strictEqual(
      resolveExerciseFormInstructions({ id: "custom_ex_barbell_row" }, updatedTwice),
      editedWording
    );
  });

  it("3. New exercises support optional form instructions and preserve blank state when omitted", () => {
    const newWithInstructions: Exercise = {
      id: "custom_ex_cable_fly_1",
      name: "Cable Chest Fly",
      muscleGroups: ["Chest"],
      difficulty: "Intermediate",
      instructions: ["Bring handles together."],
      formInstructions: sanitizeFormInstructions(
        "Set cable pulleys to chest height, stagger stance, maintain soft elbow bend, and sweep hands forward."
      ),
      equipment: ["Cable Machine"],
      category: "Chest",
      categories: ["Chest"],
      isPremium: true,
      gifUrl: "https://example.com/cable-fly.gif"
    };

    const newWithoutInstructions: Exercise = {
      id: "custom_ex_plank_1",
      name: "Forearm Plank",
      muscleGroups: ["Core"],
      difficulty: "Beginner",
      instructions: ["Hold body straight."],
      formInstructions: sanitizeFormInstructions(undefined),
      equipment: ["Bodyweight"],
      category: "Core",
      categories: ["Core"],
      isPremium: false,
      gifUrl: "https://example.com/plank.gif"
    };

    assert.strictEqual(
      resolveExerciseFormInstructions({ id: "custom_ex_cable_fly_1" }, [newWithInstructions, newWithoutInstructions]),
      "Set cable pulleys to chest height, stagger stance, maintain soft elbow bend, and sweep hands forward."
    );
    assert.strictEqual(
      resolveExerciseFormInstructions({ id: "custom_ex_plank_1" }, [newWithInstructions, newWithoutInstructions]),
      ""
    );
  });

  it("4. Accepts >150 characters up to 200 characters while strictly blocking/capping input above 200 chars", () => {
    const valid180 = "Sit tall on the weight bench, plant heels flat, grip dumbbells evenly at shoulder level, brace your core, and press overhead without locking elbows or arching your lower lumbar area.";
    assert.ok(valid180.length > 150 && valid180.length <= FORM_INSTRUCTIONS_MAX_LENGTH);
    assert.strictEqual(clampFormInstructionsInput(valid180), valid180);
    assert.strictEqual(sanitizeFormInstructions(valid180), valid180);
    assert.strictEqual(formatFormInstructionsCounter(valid180), `${valid180.length}/200`);

    const over240 =
      "Anchor resistance band firmly under mid-foot, keep wrists stacked directly over elbows, retract shoulder blades before initiating pull, maintain upright torso throughout each repetition, exhale steadily during effort, and control the negative phase cleanly.";
    assert.ok(over240.length > 200);

    const clamped = clampFormInstructionsInput(over240);
    const sanitized = sanitizeFormInstructions(over240);
    assert.strictEqual(clamped.length, 200);
    assert.strictEqual(sanitized.length, 200);
    assert.strictEqual(formatFormInstructionsCounter(over240), "200/200");
    assert.strictEqual(formatFormInstructionsCounter(""), "0/200");
  });

  it("5. Persists formInstructions across hydration reloads and schedule updates while preserving instructions during name/GIF edits", () => {
    const savedInstr = "Keep bench at 30-degree incline and lower dumbbells wide toward upper chest.";
    const customId = "custom_ex_incline_db_press";

    const hydrated = hydrateHiddenOverrideExercises(
      {
        [customId]: {
          id: customId,
          name: "Incline Dumbbell Press",
          category: "Chest",
          muscleGroups: ["Chest"],
          equipment: ["Dumbbells", "Weight Bench"],
          difficulty: "Intermediate",
          instructions: ["Press dumbbells up."],
          formInstructions: savedInstr,
          gifUrl: "https://example.com/incline-press.gif",
          isCustom: true
        }
      },
      [],
      new Set<string>(),
      (u: any): u is string => typeof u === "string" && u.trim().length > 0
    );

    const hydratedEx = hydrated.find((e) => e.id === customId);
    assert.ok(hydratedEx, "Custom exercise must hydrate after reload");
    assert.strictEqual(hydratedEx.formInstructions, savedInstr);

    // Sync into schedule overrides store and simulate updating name + GIF only
    setScheduleOverridesFromAdmin({
      immortal_90: {
        cycle_1: {
          levels: {
            beginner: [
              {
                id: customId,
                exerciseId: customId,
                name: "Incline Dumbbell Press",
                exerciseName: "Incline Dumbbell Press",
                gifUrl: "https://example.com/incline-press.gif",
                formInstructions: savedInstr
              }
            ]
          }
        }
      }
    });

    const schedRes = updateExerciseInAllSchedules(customId, {
      name: "30-Degree Incline Dumbbell Press",
      gifUrl: "https://example.com/incline-press-v2.gif"
    });
    assert.strictEqual(schedRes.updatedCount, 1);
    const updatedItem = schedRes.updatedOverrides.immortal_90.cycle_1.levels.beginner[0];
    assert.strictEqual(updatedItem.name, "30-Degree Incline Dumbbell Press");
    assert.strictEqual(updatedItem.formInstructions, savedInstr);
  });

  it("6 & 7 & 8. Navigates with NEXT WORKOUT / PREVIOUS, keeps each exercise ID independent, and handles empty states", () => {
    const library: Exercise[] = [
      {
        id: "ex_barbell_squat",
        name: "Barbell Back Squat",
        muscleGroups: ["Quadriceps"],
        difficulty: "Intermediate",
        instructions: ["Squat down."],
        formInstructions: "Rest barbell across upper traps, grip bar tight, descend until thighs break parallel.",
        equipment: ["Barbell"],
        category: "Legs",
        categories: ["Legs"],
        isPremium: true,
        gifUrl: "https://example.com/squat.gif"
      },
      {
        id: "ex_machine_leg_press",
        name: "Seated Leg Press Machine",
        muscleGroups: ["Quadriceps"],
        difficulty: "Beginner",
        instructions: ["Push sled."],
        formInstructions: "Adjust backrest pad, place feet shoulder-width on sled, unlock safety handles before pressing.",
        equipment: ["Resistance Machine"],
        category: "Legs",
        categories: ["Legs"],
        isPremium: false,
        gifUrl: "https://example.com/leg-press.gif"
      },
      {
        id: "ex_band_walk",
        name: "Lateral Band Walk",
        muscleGroups: ["Glutes"],
        difficulty: "Beginner",
        instructions: ["Step sideways."],
        formInstructions: "",
        equipment: ["Resistance Band"],
        category: "Glutes",
        categories: ["Glutes"],
        isPremium: false,
        gifUrl: "https://example.com/band-walk.gif"
      }
    ];

    const playerQueue: SequentialWorkoutExercise[] = library.map((ex) => ({
      id: ex.id,
      name: ex.name,
      mediaUrl: ex.gifUrl,
      formInstructions: resolveExerciseFormInstructions(ex, library)
    }));

    let state = createWorkoutPlayerState(playerQueue.length);
    assert.strictEqual(
      sanitizeFormInstructions(playerQueue[state.currentIndex].formInstructions),
      "Rest barbell across upper traps, grip bar tight, descend until thighs break parallel."
    );

    // NEXT WORKOUT -> Exercise 2 (independent machine instruction)
    state = goToNextWorkoutExercise(state);
    assert.strictEqual(
      sanitizeFormInstructions(playerQueue[state.currentIndex].formInstructions),
      "Adjust backrest pad, place feet shoulder-width on sled, unlock safety handles before pressing."
    );

    // NEXT WORKOUT -> Exercise 3 (no instructions -> clean empty string)
    state = goToNextWorkoutExercise(state);
    assert.strictEqual(sanitizeFormInstructions(playerQueue[state.currentIndex].formInstructions), "");

    // PREVIOUS -> back to Exercise 2
    state = goToPreviousWorkoutExercise(state);
    assert.strictEqual(
      sanitizeFormInstructions(playerQueue[state.currentIndex].formInstructions),
      "Adjust backrest pad, place feet shoulder-width on sled, unlock safety handles before pressing."
    );
  });

  it("9 & 10. Verifies exact Admin labels/placeholders/counters and Public display headings across all views", () => {
    assert.strictEqual(FORM_INSTRUCTIONS_LABEL, "EXERCISE FORM & EQUIPMENT INSTRUCTIONS");
    assert.strictEqual(
      FORM_INSTRUCTIONS_PLACEHOLDER,
      "Enter instructions explaining the correct exercise form, equipment handling and movement technique..."
    );
    assert.strictEqual(FORM_INSTRUCTIONS_MAX_LENGTH, 200);
    assert.strictEqual(PUBLIC_INSTRUCTIONS_HEADING, "HOW TO PERFORM THIS EXERCISE");

    const adminFiles = [
      "src/components/AdminDashboard.tsx",
      "src/components/admin/AdminWorkoutEditor.tsx",
      "src/components/admin/EditWorkoutDrillModal.tsx",
      "src/components/admin/AddWorkoutModal.tsx"
    ];

    for (const relPath of adminFiles) {
      const content = fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
      assert.ok(content.includes("FORM_INSTRUCTIONS_LABEL"), `${relPath} must use FORM_INSTRUCTIONS_LABEL`);
      assert.ok(content.includes("FORM_INSTRUCTIONS_PLACEHOLDER"), `${relPath} must use FORM_INSTRUCTIONS_PLACEHOLDER`);
      assert.ok(content.includes("FORM_INSTRUCTIONS_MAX_LENGTH"), `${relPath} must enforce 200-char limit`);
      assert.ok(content.includes("formatFormInstructionsCounter"), `${relPath} must show live 0/200 counter`);
      assert.ok(!content.includes("window.alert(") && !content.includes("window.confirm("), `${relPath} must avoid window.alert/confirm`);
    }

    const publicDisplayFiles = [
      "src/components/SequentialWorkoutPlayer.tsx",
      "src/components/WorkoutLibrary.tsx",
      "src/components/WorkoutPlayer.tsx"
    ];

    for (const relPath of publicDisplayFiles) {
      const content = fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
      assert.ok(content.includes("PUBLIC_INSTRUCTIONS_HEADING"), `${relPath} must display HOW TO PERFORM THIS EXERCISE`);
      assert.ok(content.includes("whitespace-pre-line break-words"), `${relPath} must render multi-word admin text cleanly without clipping`);
    }

    const programIntegrationFiles = [
      "src/components/HomeWorkoutChallengeView.tsx",
      "src/components/Premium90DayChallenge.tsx",
      "src/components/WomenConfidenceProgram.tsx",
      "src/components/BellyFatShredView.tsx",
      "src/components/LifestyleFitnessAcademy.tsx",
      "src/components/WorkoutLibrary.tsx"
    ];

    for (const relPath of programIntegrationFiles) {
      const content = fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
      assert.ok(content.includes("resolveExerciseFormInstructions"), `${relPath} must resolve formInstructions from catalog/exercise`);
    }
  });
});
