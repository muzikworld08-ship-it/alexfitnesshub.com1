import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  createDefaultAiChallengeConfig,
  normalizeAiChallengeConfig,
  normalizeChallengeMode,
} from "../types/aiChallenge";

test("normalizeChallengeMode defaults unknown values to manual", () => {
  assert.equal(normalizeChallengeMode(undefined), "manual");
  assert.equal(normalizeChallengeMode("manual"), "manual");
  assert.equal(normalizeChallengeMode("something_else"), "manual");
  assert.equal(normalizeChallengeMode("ai_personalized"), "ai_personalized");
});

test("normalizeAiChallengeConfig clamps frequency, duration, levels, and deduplicates IDs", () => {
  const normalized = normalizeAiChallengeConfig({
    enabled: true,
    supportedLevels: ["beginner", "INVALID" as any, "beginner", "advanced"],
    allowedEquipment: ["Dumbbells", "dumbbells", "Barbell"],
    exerciseCategories: ["Strength", "strength", "Core"],
    weeklyFrequencyMin: 5,
    weeklyFrequencyMax: 2, // should clamp up to min (5)
    sessionDurationMinutes: 999, // should clamp to 180
    exerciseSelectionMode: "allowlist_only",
    approvedExerciseIds: ["ex_1", "ex_1", "ex_2"],
    excludedExerciseIds: ["ex_9"],
    requireAdminReview: true,
  });

  assert.equal(normalized.enabled, true);
  assert.deepEqual(normalized.supportedLevels, ["beginner", "advanced"]);
  assert.deepEqual(normalized.allowedEquipment, ["dumbbells", "barbell"]);
  assert.deepEqual(normalized.exerciseCategories, ["Strength", "Core"]);
  assert.equal(normalized.weeklyFrequencyMin, 5);
  assert.equal(normalized.weeklyFrequencyMax, 5);
  assert.equal(normalized.sessionDurationMinutes, 180);
  assert.equal(normalized.exerciseSelectionMode, "allowlist_only");
  assert.deepEqual(normalized.approvedExerciseIds, ["ex_1", "ex_2"]);
  assert.deepEqual(normalized.excludedExerciseIds, ["ex_9"]);
  assert.equal(normalized.requireAdminReview, true);
});

test("createDefaultAiChallengeConfig keeps AI disabled until explicitly enabled by admin", () => {
  const defaults = createDefaultAiChallengeConfig();
  assert.equal(defaults.enabled, false);
  assert.equal(defaults.exerciseSelectionMode, "all_approved");
  assert.ok(defaults.supportedLevels.includes("beginner"));
  assert.ok(defaults.weeklyFrequencyMin >= 1 && defaults.weeklyFrequencyMax <= 7);
});

test("AdminProgramManager preserves Option A Manual Challenge and wires Option B AI Personalized Challenge", () => {
  const managerSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/admin/AdminProgramManager.tsx"),
    "utf8"
  );
  assert.ok(managerSrc.includes("Option A: Manual Challenge"));
  assert.ok(managerSrc.includes("Option B: AI Personalized Challenge"));
  assert.ok(managerSrc.includes("AdminAiChallengeConfigSection"));
  assert.ok(managerSrc.includes("challengeMode: normalizeChallengeMode"));
});

test("AdminAiWorkoutRulesPanel exposes Participants status, Preview/Edit, and AI enable/disable toggle", () => {
  const panelSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/admin/AdminAiWorkoutRulesPanel.tsx"),
    "utf8"
  );
  assert.ok(panelSrc.includes("Participants"));
  assert.ok(panelSrc.includes("Preview / Edit"));
  assert.ok(panelSrc.includes("handleToggleExerciseAiEnabled"));
  assert.ok(panelSrc.includes("Save New Version"));
});
