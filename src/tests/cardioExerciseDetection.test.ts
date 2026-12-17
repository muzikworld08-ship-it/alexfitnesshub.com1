import { describe, it } from "node:test";
import assert from "node:assert";
import { isCardioExercise, inferCardioLaunchConfig } from "../utils/cardioExerciseDetection";

describe("Cardio Exercise Detection Inside Workouts", () => {
  it("detects explicit cardio categories and cardio movement names while skipping pure strength lifts", () => {
    assert.strictEqual(isCardioExercise({ name: "Barbell Bench Press", category: "Strength" }), false);
    assert.strictEqual(isCardioExercise({ name: "Goblet Squat", muscleGroups: ["Quads", "Glutes"] }), false);
    assert.strictEqual(isCardioExercise({ name: "Forearm Plank", category: "Core" }), false);

    assert.strictEqual(isCardioExercise({ name: "Outdoor Brisk Walk", reps: "30 mins" }), true);
    assert.strictEqual(isCardioExercise({ name: "12-3-30 Incline Treadmill Walk" }), true);
    assert.strictEqual(isCardioExercise({ name: "Jump Rope Finisher", reps: "10 mins" }), true);
    assert.strictEqual(isCardioExercise({ name: "Metabolic HIIT Intervals" }), true);
    assert.strictEqual(isCardioExercise({ name: "Boxer Footwork", category: "Cardio" }), true);
  });

  it("maps cardio drills to accurate GPS vs Indoor activity modalities and parses targets", () => {
    const walk = inferCardioLaunchConfig({ name: "Power Walk", reps: "35 mins", notes: "3.5 km goal" });
    assert.strictEqual(walk.activityType, "walking");
    assert.strictEqual(walk.modeLabel, "Outdoor GPS");
    assert.strictEqual(walk.plannedMinutes, 35);
    assert.strictEqual(walk.plannedDistanceKm, 3.5);

    const treadmill = inferCardioLaunchConfig({ name: "Treadmill 12-3-30", reps: "30 minutes" });
    assert.strictEqual(treadmill.activityType, "indoor_running");
    assert.strictEqual(treadmill.modeLabel, "Indoor Timer");
    assert.strictEqual(treadmill.plannedMinutes, 30);

    const rope = inferCardioLaunchConfig({ name: "Weighted Jump Rope", reps: "15 mins" });
    assert.strictEqual(rope.activityType, "jump_rope");
    assert.strictEqual(rope.modeLabel, "Indoor Timer");
    assert.strictEqual(rope.plannedMinutes, 15);

    const bike = inferCardioLaunchConfig({ name: "Outdoor Cycling Tempo", reps: "45 min • 18km" });
    assert.strictEqual(bike.activityType, "cycling");
    assert.strictEqual(bike.modeLabel, "Outdoor GPS");
    assert.strictEqual(bike.plannedMinutes, 45);
    assert.strictEqual(bike.plannedDistanceKm, 18);
  });
});
