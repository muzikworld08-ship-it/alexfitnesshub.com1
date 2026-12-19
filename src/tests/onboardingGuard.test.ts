import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getOnboardingState,
  markOnboardingComplete,
  type OnboardingPersistenceDeps
} from "../services/onboardingService";
import type { UserProfile } from "../types";

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: "user_123",
    email: "athlete@example.com",
    displayName: "Athlete",
    role: "user",
    subscriptionStatus: "free",
    subscriptionTier: "none",
    ...overrides
  };
}

test("new user with no onboardingCompleted and no stats needs onboarding", () => {
  const state = getOnboardingState(makeProfile({ onboardingCompleted: false }), true);
  assert.equal(state.onboardingCompleted, false);
  assert.equal(state.hasBodyStats, false);
  assert.equal(state.needsOnboarding, true);
  assert.equal(state.savedStep, 1);
});

test("guard waits when profile is not yet loaded", () => {
  const state = getOnboardingState(makeProfile({ onboardingCompleted: false }), false);
  assert.equal(state.needsOnboarding, false);
});

test("halfway user resumes on saved onboardingStep and still needs onboarding", () => {
  const state = getOnboardingState(
    makeProfile({ onboardingCompleted: false, onboardingStep: 3 }),
    true
  );
  assert.equal(state.needsOnboarding, true);
  assert.equal(state.savedStep, 3);
});

test("completed user never sees onboarding again", () => {
  const state = getOnboardingState(
    makeProfile({ onboardingCompleted: true, onboardingStep: 5 }),
    true
  );
  assert.equal(state.onboardingCompleted, true);
  assert.equal(state.needsOnboarding, false);
});

test("existing user with saved age, height, and weight never sees onboarding", () => {
  const state = getOnboardingState(
    makeProfile({ age: 29, height: 178, weight: 76, onboardingCompleted: false }),
    true
  );
  assert.equal(state.hasBodyStats, true);
  assert.equal(state.needsOnboarding, false);
});

test("markOnboardingComplete writes with merge fields and verifies via getDocFromServer", async () => {
  let writtenPayload: Record<string, unknown> | null = null;
  const deps: OnboardingPersistenceDeps = {
    getVerifiedUid: (uid) => uid,
    serverTimestampValue: () => ({ __type: "serverTimestamp" }),
    writeUserDoc: async (_uid, payload) => {
      writtenPayload = payload;
    },
    verifyUserDocFromServer: async () => ({
      ...(writtenPayload || {}),
      onboardingCompleted: true
    })
  };

  const result = await markOnboardingComplete(
    "user_123",
    {
      age: 30,
      height: 180,
      weight: 80,
      role: "admin" as "user",
      onboarded: true,
      nutritionProfile: {
        goal: "lose",
        calorieTarget: 2100,
        proteinTargetG: 160,
        carbsTargetG: 200,
        fatTargetG: 70,
        waterTargetMl: 2800,
        waterTargetGlasses: 11,
        stapleFoods: ["rice"],
        mealsPerDay: 3,
        bmr: 1750,
        tdee: 2600,
        updatedAt: new Date().toISOString()
      }
    },
    deps
  );

  assert.equal(result.onboardingCompleted, true);
  assert.equal(writtenPayload?.onboardingCompleted, true);
  assert.equal(writtenPayload?.onboardingStep, 5);
  assert.ok(writtenPayload?.onboardingCompletedAt);
  assert.ok(writtenPayload?.nutritionProfile);
  assert.equal("role" in (writtenPayload || {}), false);
  assert.equal("onboarded" in (writtenPayload || {}), false);
});

test("markOnboardingComplete rejects when write fails so UI stays on last page", async () => {
  const deps: OnboardingPersistenceDeps = {
    getVerifiedUid: (uid) => uid,
    serverTimestampValue: () => "TS",
    writeUserDoc: async () => {
      const err = new Error("permission-denied") as Error & { code?: string };
      err.code = "permission-denied";
      throw err;
    },
    verifyUserDocFromServer: async () => {
      throw new Error("Should not verify after failed write");
    }
  };

  await assert.rejects(
    () => markOnboardingComplete("user_123", { age: 28, height: 175, weight: 72 }, deps),
    /permission-denied/
  );
});

test("markOnboardingComplete rejects when server verification does not confirm onboardingCompleted", async () => {
  const deps: OnboardingPersistenceDeps = {
    getVerifiedUid: (uid) => uid,
    serverTimestampValue: () => "TS",
    writeUserDoc: async () => {},
    verifyUserDocFromServer: async () => ({ onboardingCompleted: false })
  };

  await assert.rejects(
    () => markOnboardingComplete("user_123", { age: 28, height: 175, weight: 72 }, deps),
    /Could not verify your saved profile/
  );
});
