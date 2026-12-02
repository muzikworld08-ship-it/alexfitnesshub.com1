import { describe, it } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { EXERCISES, AUTHENTIC_STRETCH_EXERCISES, getExerciseGifUrl } from "../data/exercises";
import { resolveAuthenticExercise } from "../data/authoritativeExerciseMap";
import { isExplicitlyMarkedWomenWorkout } from "../data/womenConfidenceProgramData";
import { isExerciseMatch } from "../utils/exerciseMatching";
import { hydrateHiddenOverrideExercises, buildTombstoneMatcher } from "../utils/exerciseHydration";

import { CANONICAL_EXERCISES } from "../data/canonicalExercises";

const readSrc = (relPath: string) =>
  fs.readFileSync(path.join(process.cwd(), relPath), "utf-8");

describe("Exercise Visibility, Duplicate Prevention & GIF Integrity Suite", () => {
  it("1. getExerciseGifUrl never assigns Bench Press or another exercise's GIF to unknown/new exercises", () => {
    const customNames = [
      ["Bulgarian Split Press XYZ", "Chest"],
      ["Cable Pallof Iso Hold 999", "Core"],
      ["Weighted Diamond Push Up Custom", "Chest"],
      ["Unilateral Kettlebell Z Press", "Shoulders"]
    ] as const;

    for (const [name, cat] of customNames) {
      const gif = getExerciseGifUrl(name, cat);
      assert.strictEqual(gif, "", `Expected empty GIF for non-canonical "${name}", got "${gif}"`);
    }
  });

  it("2. resolveAuthenticExercise honors explicit fallbackGifUrl instead of substring-matching another exercise", () => {
    const customUrl = "https://example.com/weighted-diamond-pushup.gif";
    const resolved = resolveAuthenticExercise("Weighted Diamond Push Up", customUrl, "Chest");
    assert.strictEqual(resolved.gifUrl, customUrl);

    assert.strictEqual(
      isExerciseMatch("Face Pull", "Triceps Cable Rope Pushdown"),
      false,
      "Face Pull must never alias to Triceps Cable Rope Pushdown"
    );
    assert.strictEqual(
      isExerciseMatch("Dead Bug", "Bicycle Crunches"),
      false,
      "Dead Bug must never alias to Bicycle Crunches"
    );
  });

  it("3. isExplicitlyMarkedWomenWorkout does not hide Unisex/general workouts from public library", () => {
    assert.strictEqual(
      isExplicitlyMarkedWomenWorkout({
        name: "T BAR ROW",
        category: "Back",
        genderSuitability: "Unisex",
        womenCategories: ["Tone & Posture"]
      }),
      false
    );
    assert.strictEqual(
      isExplicitlyMarkedWomenWorkout({
        name: "Sumo Deadlift",
        category: "Legs",
        womenCategories: ["Glute & Lower Body Shaping"],
        programAssignments: ["Women Confidence Program"]
      }),
      false
    );
    assert.strictEqual(
      isExplicitlyMarkedWomenWorkout({
        name: "Sculpting Glute Kickback",
        category: "Women Glutes",
        genderSuitability: "Women"
      }),
      true
    );
  });

  it("4. Static imported catalogs are empty, disk JSON contains strictly custom_ex_ records, and hydrateHiddenOverrideExercises drops imported slugs while preserving custom_ex_ exercises", () => {
    assert.strictEqual(CANONICAL_EXERCISES.length, 0, "CANONICAL_EXERCISES must be empty");
    assert.strictEqual(EXERCISES.length, 0, "EXERCISES must be empty");
    assert.strictEqual(AUTHENTIC_STRETCH_EXERCISES.length, 0, "AUTHENTIC_STRETCH_EXERCISES must be empty");

    const overridesObj = JSON.parse(readSrc("src/data/custom_exercise_overrides.json"));
    const deletedArr: string[] = JSON.parse(readSrc("src/data/custom_deleted_exercises.json"));

    const overrideKeys = Object.keys(overridesObj);
    assert.ok(overrideKeys.length >= 350, `Expected 350+ preserved custom_ex_ entries, found ${overrideKeys.length}`);
    const nonCustomKeys = overrideKeys.filter((k) => !k.startsWith("custom_ex_"));
    assert.strictEqual(nonCustomKeys.length, 0, `Expected 0 non-custom_ex_ override keys on disk, found: ${nonCustomKeys.slice(0, 5).join(", ")}`);

    const nonCustomDeleted = deletedArr.filter((id) => !String(id).startsWith("custom_ex_"));
    assert.strictEqual(nonCustomDeleted.length, 0, `Expected 0 non-custom_ex_ deleted tombstones, found: ${nonCustomDeleted.join(", ")}`);

    const isUsableMedia = (u: any): u is string => {
      if (!u || typeof u !== "string") return false;
      const t = u.trim().toLowerCase();
      return Boolean(t && t !== "none" && t !== "deleted" && t !== "null");
    };

    // Pass both real custom overrides and synthetic imported exercise-* overrides to verify strict filtering
    const testInputOverrides = {
      ...overridesObj,
      "exercise-imported-synthetic-xyz": {
        id: "exercise-imported-synthetic-xyz",
        name: "Imported Synthetic Exercise XYZ",
        category: "Chest",
        gifUrl: "https://example.com/imported-archer.gif"
      },
      "exercise-barbell-bench-press": {
        id: "exercise-barbell-bench-press",
        name: "Imported Bench Press",
        category: "Chest",
        gifUrl: "https://example.com/imported-bench.gif"
      }
    };

    const hydrated = hydrateHiddenOverrideExercises(
      testInputOverrides,
      [...EXERCISES, ...AUTHENTIC_STRETCH_EXERCISES],
      deletedArr,
      isUsableMedia,
      getExerciseGifUrl
    );

    const byName = new Map(hydrated.map((ex) => [ex.name.toLowerCase().trim(), ex]));
    const tombstoneMatcher = buildTombstoneMatcher(deletedArr);

    // Every hydrated exercise MUST start with custom_ex_
    const nonCustomHydrated = hydrated.filter((ex) => !ex.id.startsWith("custom_ex_"));
    assert.strictEqual(nonCustomHydrated.length, 0, `Expected 0 non-custom_ex_ hydrated exercises, found ${nonCustomHydrated.length}`);
    assert.strictEqual(byName.has("imported synthetic exercise xyz"), false, "Imported exercise-imported-synthetic-xyz must never hydrate");
    assert.ok(byName.has("archer push-up"), "Preserved custom_ex_ Archer Push-Up must remain hydrated");

    // Representative custom_ex_* exercises MUST retain their exact GIF URLs
    for (const expectedName of [
      "face pull",
      "push up",
      "dumbbell 6 way raise",
      "leaning single arm dumbbell lateral raise",
      "seated rear lateral dumbbell raise",
      "dead bug",
      "flat barbell bench press"
    ]) {
      const found = byName.get(expectedName);
      assert.ok(found, `Custom exercise "${expectedName}" must hydrate into active library`);
      assert.ok(found.id.startsWith("custom_ex_"), `Expected "${expectedName}" to have custom_ex_ ID, got "${found.id}"`);
      assert.ok(isUsableMedia(found.gifUrl), `Custom exercise "${expectedName}" must retain its GIF URL`);
    }

    // Tombstoned custom_ex_* exercises MUST remain deleted
    for (const ex of hydrated) {
      assert.strictEqual(
        tombstoneMatcher(ex.id, ex.name),
        false,
        `Tombstoned exercise "${ex.name}" (${ex.id}) must stay hidden`
      );
    }
  });

  it("5. Admin & Server creation paths, SHA-256 deduplication, and imported-exercise purge guards stay wired", () => {
    const appCtxSrc = readSrc("src/context/AppContext.tsx");
    const serverSrc = readSrc("server.ts");
    const addModalSrc = readSrc("src/components/admin/AddWorkoutModal.tsx");
    const editorSrc = readSrc("src/components/admin/AdminWorkoutEditor.tsx");
    const engineSrc = readSrc("src/components/admin/AdminWorkoutChallengeEngine.tsx");
    const mediaSvcSrc = readSrc("src/utils/mediaStorageService.ts");

    assert.ok(appCtxSrc.includes("hydrateHiddenOverrideExercises"), "AppContext must use shared hidden override hydration");
    assert.ok(appCtxSrc.includes('onSnapshot(collection(db, "generated_exercises")'), "AppContext must listen to generated_exercises in real time");
    assert.ok(appCtxSrc.includes("purgeImportedExercises"), "AppContext must expose purgeImportedExercises");
    assert.ok(serverSrc.includes("deriveExerciseNameFromEntry"), "server.ts must normalize custom exercise metadata");
    assert.ok(serverSrc.includes("hasExerciseFields"), "server.ts /api/exercises/create must ignore bare media stubs when checking duplicates");
    assert.ok(serverSrc.includes("/api/admin/exercises/purge-imported"), "server.ts must expose imported exercise & GIF purge endpoint");
    assert.ok(serverSrc.includes("/api/media/check-duplicate"), "server.ts must check SHA-256 media duplicates before uploading");
    assert.ok(mediaSvcSrc.includes("computeBlobSha256"), "mediaStorageService must deduplicate GIF uploads via SHA-256");
    assert.ok(!addModalSrc.includes("customGifUrl.trim() || getExerciseGifUrl"), "AddWorkoutModal must not auto-substitute fallback GIF URLs on blank input");
    assert.ok(editorSrc.includes("handleCloseAddModal"), "AdminWorkoutEditor must reset modal state on close so previous GIF URLs never leak");
    assert.ok(!engineSrc.includes("usedGifsInRoutine.has(assignedGif)"), "ChallengeEngine must not overwrite an exercise's own GIF on usedGifsInRoutine collision");
  });
});
