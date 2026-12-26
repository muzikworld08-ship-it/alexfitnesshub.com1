import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  computeLiveWorkoutTotals,
  evaluateSetPR,
} from "../services/workoutFeedbackService";
import {
  calculateAddedIngredientTotals,
  isAddedIngredientName,
} from "../components/nutrition/EditableEstimatedIngredients";
import { parseCoachStructuredWidgets } from "../utils/aiCoachContextBuilder";

const ROOT = process.cwd();

describe("Workout set logger: warm-up vs working sets & live totals", () => {
  it("excludes warm-up sets from triggering PRs or overwriting best records", () => {
    const prev = {
      exerciseId: "bench",
      exerciseName: "Bench Press",
      bestWeightKg: 80,
      bestRepsAtWeight: 8,
      bestDurationSec: 0,
      bestVolumeKg: 640,
      updatedAt: "2026-01-01T00:00:00.000Z",
    };

    const warmupRes = evaluateSetPR({
      previous: prev,
      weightKg: 100,
      reps: 10,
      durationSec: 0,
      isDurationMode: false,
      setType: "warmup",
    });

    assert.equal(warmupRes.isPR, false);
    assert.equal(warmupRes.nextRecord.bestWeightKg, 80);

    const workingRes = evaluateSetPR({
      previous: prev,
      weightKg: 85,
      reps: 8,
      durationSec: 0,
      isDurationMode: false,
      setType: "working",
    });

    assert.equal(workingRes.isPR, true);
    assert.equal(workingRes.nextRecord.bestWeightKg, 85);
  });

  it("separates warm-up and working set totals in computeLiveWorkoutTotals", () => {
    const totals = computeLiveWorkoutTotals([
      { setNumber: 1, setType: "warmup", weightKg: 40, reps: 10, durationSec: 0, completed: true },
      { setNumber: 2, setType: "working", weightKg: 80, reps: 8, durationSec: 0, completed: true },
      { setNumber: 3, setType: "working", weightKg: 80, reps: 6, durationSec: 0, completed: true },
      { setNumber: 4, setType: "working", weightKg: 80, reps: 6, durationSec: 0, completed: false },
    ]);

    assert.equal(totals.warmupSetsCompleted, 1);
    assert.equal(totals.workingSetsCompleted, 2);
    assert.equal(totals.totalSetsCompleted, 3);
    assert.equal(totals.workingVolumeKg, 1120);
    assert.equal(totals.totalVolumeKg, 1520);
  });
});

describe("Added ingredient flagging & macro totals", () => {
  it("flags cooking oil, butter, sauces, and sugar while leaving core whole foods unflagged", () => {
    assert.equal(isAddedIngredientName("Palm oil"), true);
    assert.equal(isAddedIngredientName("Cooking oil"), true);
    assert.equal(isAddedIngredientName("Mayonnaise"), true);
    assert.equal(isAddedIngredientName("Brown sugar"), true);
    assert.equal(isAddedIngredientName("Grilled chicken breast"), false);
    assert.equal(isAddedIngredientName("White rice"), false);
    assert.equal(isAddedIngredientName("Boiled egg"), false);
  });

  it("calculates added ingredient count and calorie totals accurately", () => {
    const result = calculateAddedIngredientTotals([
      { name: "Jollof rice", portion: "200g", calories: 280, proteinG: 6, carbsG: 50, fatG: 6 },
      { name: "Cooking oil", portion: "1 tbsp", calories: 120, proteinG: 0, carbsG: 0, fatG: 14 },
      { name: "Butter", portion: "1 tsp", calories: 35, proteinG: 0, carbsG: 0, fatG: 4 },
    ]);

    assert.equal(result.count, 2);
    assert.equal(result.calories, 155);
    assert.equal(result.fatG, 18);
  });
});

describe("Coach Aura [PROGRAM_CARD] structured parser", () => {
  it("extracts a program card cleanly from coach reply text", () => {
    const sample = [
      "Here is a balanced 3-day plan tailored to your recovery:",
      "[PROGRAM_CARD]",
      JSON.stringify({
        title: "3-Day Lean Strength",
        summary: "Full-body compound focus with manageable recovery.",
        daysPerWeek: 3,
        durationWeeks: 6,
        level: "Intermediate",
        days: [
          { dayLabel: "Day 1", focus: "Push + Core", exercises: ["Push-Ups 3×12", "Overhead Press 3×10"] },
        ],
      }),
      "[/PROGRAM_CARD]",
    ].join("\n");

    const parsed = parseCoachStructuredWidgets(sample);
    assert.ok(parsed.programCard, "Expected parsed.programCard to be extracted");
    assert.equal(parsed.programCard.title, "3-Day Lean Strength");
    assert.equal(parsed.programCard.days.length, 1);
    assert.ok(!parsed.cleanText.includes("[PROGRAM_CARD]"));
  });
});

describe("Global typography upgrade (Inter + Montserrat)", () => {
  it("loads Inter and Montserrat without legacy Roboto Condensed, Bebas Neue, or Space Grotesk", () => {
    const indexHtml = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    const indexCss = fs.readFileSync(path.join(ROOT, "src/index.css"), "utf8");

    assert.ok(indexHtml.includes("family=Inter"), "index.html should load Inter");
    assert.ok(indexHtml.includes("family=Montserrat"), "index.html should load Montserrat");
    assert.ok(indexCss.includes("Inter"), "src/index.css should configure Inter");
    assert.ok(indexCss.includes("Montserrat"), "src/index.css should configure Montserrat");

    for (const banned of ["Roboto Condensed", "Bebas Neue", "Space Grotesk"]) {
      assert.ok(!indexHtml.includes(banned), `index.html must not contain ${banned}`);
      assert.ok(!indexCss.includes(banned), `src/index.css must not contain ${banned}`);
    }
  });
});

describe("Firestore & Storage rules coverage", () => {
  it("grants full admin access and owner-scoped new subcollections in firestore.rules", () => {
    const rules = fs.readFileSync(path.join(ROOT, "firestore.rules"), "utf8");
    assert.ok(rules.includes("allow read, write: if isAdmin();"));
    for (const sub of ["workoutSetHistory", "savedDishes", "planChanges", "dailyMetrics"]) {
      assert.ok(rules.includes(sub), `firestore.rules should include ${sub}`);
    }
  });

  it("includes media and user upload paths in storage.rules", () => {
    const storageRules = fs.readFileSync(path.join(ROOT, "storage.rules"), "utf8");
    for (const p of ["product-images", "challenge-media", "workout-media", "meal-photos", "coach-uploads"]) {
      assert.ok(storageRules.includes(p), `storage.rules should include ${p}`);
    }
  });
});
