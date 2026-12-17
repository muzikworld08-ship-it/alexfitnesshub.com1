import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  findExistingExerciseByGif,
  formatWorkoutExistsError,
  isActiveLibraryExercise,
  isPlaceholderOrDefaultGifUrl,
} from "../utils/exerciseHydration";
import type { Exercise } from "../data/exercises";

function makeEx(overrides: Partial<Exercise>): Exercise {
  return {
    id: "ex_1",
    name: "Incline Dumbbell Press",
    muscleGroups: ["Chest"],
    difficulty: "Intermediate",
    instructions: ["Press dumbbells upward."],
    equipment: ["Dumbbells"],
    category: "Chest",
    categories: ["Chest"],
    gifUrl: "",
    isPremium: true,
    ...overrides,
  };
}

describe("Section 2: Workout duplicate detection & active library rules", () => {
  it("allows adding a workout with the same name/id/slug when the GIF is different", () => {
    const existing = [
      makeEx({
        id: "incline-press",
        name: "Incline Dumbbell Press",
        gifUrl: "https://storage.googleapis.com/alex-project-777.appspot.com/workouts/incline_a.gif",
        gifHash: "aaa111",
      }),
    ];

    const match = findExistingExerciseByGif(
      existing,
      "https://storage.googleapis.com/alex-project-777.appspot.com/workouts/incline_b.gif",
      undefined,
      "bbb222"
    );

    assert.equal(match, null);
  });

  it("blocks adding a workout that reuses an active workout's real GIF URL or SHA-256 hash", () => {
    const existing = [
      makeEx({
        id: "ex_active",
        name: "Cable Fly",
        category: "Chest",
        customMediaUrl: "https://storage.googleapis.com/alex-project-777.appspot.com/workouts/cable_fly.gif?token=abc",
        gifHash: "hash_cable_fly_123",
      }),
    ];

    // Match by URL (ignoring token/query differences)
    const urlDup = findExistingExerciseByGif(
      existing,
      "http://storage.googleapis.com/alex-project-777.appspot.com/workouts/cable_fly.gif?token=xyz"
    );
    assert.ok(urlDup);
    assert.equal(formatWorkoutExistsError(urlDup), "Workout already exists: Cable Fly (Chest)");

    // Match by SHA-256 hash even under a different uploaded path
    const hashDup = findExistingExerciseByGif(
      existing,
      "https://storage.googleapis.com/alex-project-777.appspot.com/workouts/renamed_copy.gif",
      undefined,
      "hash_cable_fly_123"
    );
    assert.ok(hashDup);
    assert.equal(formatWorkoutExistsError(hashDup), "Workout already exists: Cable Fly (Chest)");
  });

  it("allows reusing the GIF when the prior workout is deleted, hidden, archived, or generated", () => {
    const inactiveWorkouts = [
      makeEx({ id: "del_1", name: "Old Deleted", isDeleted: true, gifUrl: "https://cdn.example.com/shared.gif", gifHash: "h_shared" }),
      makeEx({ id: "del_2", name: "Old Status Deleted", status: "deleted", gifUrl: "https://cdn.example.com/shared.gif", gifHash: "h_shared" }),
      makeEx({ id: "hid_1", name: "Old Hidden", isHidden: true, gifUrl: "https://cdn.example.com/shared.gif", gifHash: "h_shared" }),
      makeEx({ id: "arc_1", name: "Old Archived", isArchived: true, gifUrl: "https://cdn.example.com/shared.gif", gifHash: "h_shared" }),
      makeEx({ id: "arc_2", name: "Old Status Archived", status: "archived", gifUrl: "https://cdn.example.com/shared.gif", gifHash: "h_shared" }),
      makeEx({ id: "gen_1", name: "Generated Only", isGenerated: true, source: "generated", gifUrl: "https://cdn.example.com/shared.gif", gifHash: "h_shared" }),
    ];

    for (const item of inactiveWorkouts) {
      assert.equal(isActiveLibraryExercise(item), false);
    }

    const match = findExistingExerciseByGif(
      inactiveWorkouts,
      "https://cdn.example.com/shared.gif",
      undefined,
      "h_shared"
    );
    assert.equal(match, null);
  });

  it("allows editing the same exercise without flagging its own GIF as a duplicate", () => {
    const existing = [
      makeEx({
        id: "ex_self",
        name: "Barbell Row",
        gifUrl: "https://cdn.example.com/row.gif",
        gifHash: "row_hash_1",
      }),
    ];

    const match = findExistingExerciseByGif(
      existing,
      "https://cdn.example.com/row.gif",
      "ex_self",
      "row_hash_1"
    );
    assert.equal(match, null);
  });

  it("ignores blank, placeholder, default, or blob preview URLs for duplicate blocking", () => {
    const placeholders = [
      "",
      "none",
      "deleted",
      "blob:http://localhost:3000/1234-5678",
      "/assets/placeholder-exercise.png",
      "/assets/default_exercise.gif",
      "https://example.com/images/hero-gym-facility.jpg",
    ];

    for (const url of placeholders) {
      assert.equal(isPlaceholderOrDefaultGifUrl(url), true);
    }

    const existing = [
      makeEx({
        id: "ex_placeholder",
        name: "Placeholder Row",
        gifUrl: "/assets/default_exercise.gif",
      }),
    ];

    const match = findExistingExerciseByGif(existing, "/assets/default_exercise.gif");
    assert.equal(match, null);
  });
});
