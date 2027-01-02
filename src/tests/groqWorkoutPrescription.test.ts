import test from "node:test";
import assert from "node:assert/strict";
import {
  formatHoldDurationLabel,
  isLikelyTimeBasedExercise,
  normalizeAiWorkoutLevel,
  validatePrescriptionPayload,
} from "../server/groqWorkoutPrescription";
import {
  buildSafePrescriptionDocId,
  resolveTargetMuscleGroups,
} from "../services/aiWorkoutPrescriptionService";

test("Groq workout prescription formats minute-based plank holds and normalizes levels", () => {
  assert.equal(normalizeAiWorkoutLevel("Beginner"), "beginner");
  assert.equal(normalizeAiWorkoutLevel("Intermediate"), "intermediate");
  assert.equal(normalizeAiWorkoutLevel("Advanced Athlete"), "advanced");

  assert.equal(formatHoldDurationLabel(45), "45 sec");
  assert.equal(formatHoldDurationLabel(60), "1 min");
  assert.equal(formatHoldDurationLabel(90), "1 min 30 sec");
  assert.equal(formatHoldDurationLabel(120), "2 min");

  assert.equal(isLikelyTimeBasedExercise("Forearm Plank"), true);
  assert.equal(isLikelyTimeBasedExercise("Barbell Bench Press"), false);
});

test("Groq workout prescription validator enforces complete AI output without silent defaults", () => {
  const input = [
    { id: "bench_press", name: "Barbell Bench Press", muscleGroups: ["Chest", "Triceps"] },
    { id: "forearm_plank", name: "Forearm Plank", muscleGroups: ["Core"] },
  ];

  const valid = validatePrescriptionPayload(
    {
      exercises: [
        {
          exerciseKey: "bench_press",
          name: "Barbell Bench Press",
          sets: 4,
          reps: "8-10 reps",
          restSeconds: 75,
          timerSeconds: null,
          coachingCue: "Control the lowering phase for 2 seconds.",
        },
        {
          exerciseKey: "forearm_plank",
          name: "Forearm Plank",
          sets: 3,
          reps: "2 min",
          restSeconds: 45,
          timerSeconds: 120,
          coachingCue: "Brace glutes and keep ribs tucked.",
        },
      ],
    },
    input,
    { workoutDayKey: "push_day_1", workoutTitle: "Chest & Triceps", level: "advanced", model: "openai/gpt-oss-120b" }
  );

  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.plan.exercises[0].sets, 4);
    assert.equal(valid.plan.exercises[1].durationLabel, "2 min");
    assert.equal(valid.plan.exercises[1].reps, "2 min");
  }

  const incomplete = validatePrescriptionPayload(
    {
      exercises: [
        { exerciseKey: "bench_press", name: "Barbell Bench Press", sets: 3, reps: "10 reps", restSeconds: 60 },
      ],
    },
    input,
    { workoutDayKey: "push_day_1", workoutTitle: "Chest & Triceps", level: "beginner", model: "groq" }
  );
  assert.equal(incomplete.ok, false);
});

test("Target muscle resolver surfaces explicit or inferred muscles and builds stable day doc IDs", () => {
  assert.deepEqual(
    resolveTargetMuscleGroups({ muscleGroups: ["chest", "triceps"] }),
    ["Chest", "Triceps"]
  );
  const inferred = resolveTargetMuscleGroups({
    name: "Incline Push-Up",
    workoutTitle: "Chest and Triceps Builder",
  });
  assert.ok(inferred.includes("Chest"));
  assert.ok(inferred.includes("Triceps"));

  assert.equal(
    buildSafePrescriptionDocId("Push Day / Day 1", "intermediate"),
    "push_day_day_1__intermediate"
  );
});
