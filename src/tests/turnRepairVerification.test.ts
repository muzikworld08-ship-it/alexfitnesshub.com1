import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { stripUndefinedDeep } from "../services/communityService";
import {
  buildLocalLifestyleInsights,
  formatLifestyleHabitsSummary,
  isLifestyleHabitsComplete,
  normalizeLifestyleHabits,
} from "../constants/lifestyleHabits";
import {
  ONBOARDING_STEPS,
  ONBOARDING_TOTAL_STEPS,
} from "../components/onboarding/onboardingConfig";
import {
  buildWorkoutSessionStats,
  computeElapsedSessionSeconds,
  getUnfinishedWorkoutDraftKey,
} from "../utils/sequentialWorkoutPlayer";

describe("Community Post undefined field repair", () => {
  it("strips undefined videoUrl and nested undefined values cleanly", () => {
    const raw = {
      id: "post_1798468145710_b3426",
      content: "Leg day done!",
      videoUrl: undefined,
      imageUrl: undefined,
      audioUrl: undefined,
      mediaUrls: ["https://example.com/a.jpg", undefined as unknown as string],
      cardioMeta: {
        distanceKm: 5,
        avgPaceSecPerKm: undefined,
      },
    };
    const cleaned = stripUndefinedDeep(raw) as Record<string, any>;
    assert.equal("videoUrl" in cleaned, false);
    assert.equal("imageUrl" in cleaned, false);
    assert.equal("audioUrl" in cleaned, false);
    assert.deepEqual(cleaned.mediaUrls, ["https://example.com/a.jpg"]);
    assert.equal("avgPaceSecPerKm" in cleaned.cardioMeta, false);
    assert.equal(cleaned.cardioMeta.distanceKm, 5);
  });
});

describe("Lifestyle & Daily Habits onboarding + AI coaching", () => {
  it("keeps existing onboarding steps 1-15 intact and adds Lifestyle & Daily Habits as step 16", () => {
    assert.equal(ONBOARDING_TOTAL_STEPS, 18);
    assert.equal(ONBOARDING_STEPS.length, 18);
    const step16 = ONBOARDING_STEPS.find((s) => s.id === 16);
    assert.equal(step16?.key, "lifestyle_habits");
    assert.equal(step16?.title, "Lifestyle & Daily Habits");
    assert.equal(ONBOARDING_STEPS.find((s) => s.id === 17)?.key, "building_plan");
    assert.equal(ONBOARDING_STEPS.find((s) => s.id === 18)?.key, "create_account");
  });

  it("validates all 5 required questions including Other text", () => {
    assert.equal(isLifestyleHabitsComplete({}), false);
    const complete = normalizeLifestyleHabits({
      regularFoods: ["Rice & grains", "Other"],
      regularFoodsOther: "Moi moi",
      cravedFoods: ["Sweets & chocolate"],
      substanceUse: "neither",
      boredomHabits: ["Scroll on my phone"],
      afterMealHabits: ["Sit at a desk or couch"],
    });
    assert.equal(isLifestyleHabitsComplete(complete), true);

    const summary = formatLifestyleHabitsSummary(complete);
    assert.match(summary, /Moi moi/);
    assert.match(summary, /Sweets & chocolate/);
    assert.match(summary, /Alcohol\/Smoke: neither/);
    assert.match(summary, /Scroll on my phone/);
    assert.match(summary, /Sit at a desk or couch/);

    const insights = buildLocalLifestyleInsights(complete, "Lose Fat");
    assert.ok(insights.length >= 2);
    assert.ok(insights.some((i) => i.title.toLowerCase().includes("walk")));
  });

  it("handles alcohol/smoke answers with supportive non-judgmental insights", () => {
    const insights = buildLocalLifestyleInsights(
      {
        regularFoods: ["Fast food / fried meals"],
        cravedFoods: ["Salty snacks / chips"],
        substanceUse: "both",
        boredomHabits: ["Snack or eat"],
        afterMealHabits: ["Lie down or nap"],
      },
      "Lose Weight"
    );
    assert.ok(insights.length >= 3);
    assert.ok(insights.some((i) => i.category === "Habit Upgrade"));
  });
});

describe("Workout player timer, stats, and unfinished resume helpers", () => {
  it("computes wall-clock elapsed duration accurately across backgrounding", () => {
    const start = 1_000_000;
    const now = start + 125_400;
    assert.equal(computeElapsedSessionSeconds(start, 30_000, now), 155);
    assert.equal(computeElapsedSessionSeconds(null, 45_000, now), 45);
  });

  it("tracks completed, skipped, and remaining separately without double counting", () => {
    const stats = buildWorkoutSessionStats([0, 2, 2], [2, 3], 6, 180);
    assert.equal(stats.completed, 2);
    assert.equal(stats.skipped, 1); // index 2 is already completed so not double-counted as skipped
    assert.equal(stats.remaining, 3);
    assert.equal(stats.completed + stats.skipped + stats.remaining, 6);
    assert.equal(stats.elapsedSeconds, 180);
  });

  it("scopes unfinished workout draft keys per user and workout", () => {
    const k1 = getUnfinishedWorkoutDraftKey("uidA", "prog1_day1");
    const k2 = getUnfinishedWorkoutDraftKey("uidB", "prog1_day1");
    const k3 = getUnfinishedWorkoutDraftKey("uidA", "prog1_day2");
    assert.notEqual(k1, k2);
    assert.notEqual(k1, k3);
  });
});

describe("Rules, server storage diagnostics, and UI wiring checks", () => {
  it("firestore.rules covers admin wildcard, timer settings, and user lifestyleHabits", () => {
    const rules = fs.readFileSync(path.resolve("firestore.rules"), "utf8");
    assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if isAdmin\(\);/);
    assert.match(rules, /match \/timer_settings\/\{settingId\}/);
    assert.match(rules, /match \/workout_timer_settings\/\{settingId\}/);
    assert.match(rules, /lifestyleHabits/);
  });

  it("SequentialWorkoutPlayer includes leave confirmation, resume prompt, and duplicate-submit lock", () => {
    const src = fs.readFileSync(path.resolve("src/components/SequentialWorkoutPlayer.tsx"), "utf8");
    assert.match(src, /completionSubmitLockRef/);
    assert.match(src, /Continue where you stopped\?/);
    assert.match(src, /Leave this workout\?/);
    assert.match(src, /Finish & Return/);
  });

  it("server.ts exposes clean MIME normalization and verified-email hint on Storage 403", () => {
    const serverSrc = fs.readFileSync(path.resolve("server.ts"), "utf8");
    assert.match(serverSrc, /cleanMimeType/);
    assert.match(serverSrc, /emailVerified/);
    assert.match(serverSrc, /firebase deploy --only storage/);
  });

  it("App.tsx persists active route and stabilizes single back/popstate listener via refs", () => {
    const appSrc = fs.readFileSync(path.resolve("src/App.tsx"), "utf8");
    assert.match(appSrc, /afh_last_active_view/);
    assert.match(appSrc, /handleAppBackRef\.current\(\)/);
    assert.match(appSrc, /currentViewRef\.current/);
  });
});
