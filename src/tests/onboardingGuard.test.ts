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

test("18-step onboarding validates step progression and builds full training personalization payload", async () => {
  const {
    DEFAULT_ONBOARDING_DRAFT,
    ONBOARDING_STEPS,
    parseStartStepFromPath,
    validateTargetWeight
  } = await import("../components/onboarding/onboardingConfig");
  const { buildCompletedOnboardingProfilePayload } = await import(
    "../components/onboarding/onboardingPersistence"
  );

  assert.equal(ONBOARDING_STEPS.length, 18);
  assert.equal(parseStartStepFromPath("/start/4"), 4);
  assert.equal(parseStartStepFromPath("/start/99"), 18);

  // Answers persist across steps and pass validation for every interactive step
  const completedDraft = {
    ...DEFAULT_ONBOARDING_DRAFT,
    currentStep: 16,
    highestStep: 16,
    gender: "male" as const,
    workoutTrack: "male" as const,
    goal: "gain_muscle" as const,
    fitnessLevel: "Intermediate" as const,
    targetZones: ["chest", "back", "legs"] as const,
    injuries: ["none"] as const,
    sessionLength: "30-40" as const,
    units: "metric" as const,
    heightCm: 178,
    weightKg: 74,
    targetWeightKg: 79,
    waterIntake: "2_to_3" as const,
    waterReminders: "2h" as const,
    diet: "General" as const,
    daysPerWeek: 4 as const,
    preferredTime: "Morning" as const,
    trainingLocation: "Home" as const,
    equipment: ["Dumbbells", "Pull-up bar"],
    noEquipment: false,
    name: "David",
    dateOfBirth: "1996-05-12",
    age: 30,
    notificationsChoice: "enabled" as const,
    marketingOptIn: false,
    lifestyleHabits: {
      regularFoods: ["Rice & grains", "Chicken or turkey"],
      regularFoodsOther: "",
      cravedFoods: ["Sweets & chocolate"],
      cravedFoodsOther: "",
      substanceUse: "neither" as const,
      boredomHabits: ["Scroll on my phone"],
      boredomHabitsOther: "",
      afterMealHabits: ["Take a short walk"],
      afterMealHabitsOther: ""
    }
  };

  assert.equal(validateTargetWeight(completedDraft as any).valid, true);
  for (const s of ONBOARDING_STEPS) {
    assert.equal(s.validate(completedDraft as any), true, `Step ${s.id} should validate`);
  }

  // Invalid under-target weight for lose_weight fails cleanly
  assert.equal(
    validateTargetWeight({
      ...completedDraft,
      goal: "lose_weight",
      weightKg: 75,
      targetWeightKg: 78
    } as any).valid,
    false
  );

  const payload = buildCompletedOnboardingProfilePayload(completedDraft as any, {
    name: "Existing Athlete Name",
    displayName: "Existing Athlete"
  });

  // Never replaces existing custom profile names, and populates every Part 1.C personalization field
  assert.equal(payload.name, "Existing Athlete Name");
  assert.equal(payload.displayName, "Existing Athlete");
  assert.equal(payload.fitnessGoals, "Muscle Gain");
  assert.equal(payload.workoutExperience, "Intermediate");
  assert.equal(payload.fitnessLevel, "Intermediate");
  assert.equal(payload.trainingLocation, "Home");
  assert.deepEqual(payload.equipment, ["Dumbbells", "Pull-up bar"]);
  assert.equal(payload.availableEquipment, "Dumbbells, Pull-up bar");
  assert.equal(payload.daysPerWeek, 4);
  assert.equal(payload.availableDays, 4);
  assert.equal(payload.preferredTrainingDays, 4);
  assert.deepEqual(payload.workoutAvailability, {
    daysPerWeek: 4,
    sessionLength: "30-40",
    preferredTime: "Morning"
  });
  assert.deepEqual(payload.targetZones, ["chest", "back", "legs"]);
  const savedHabits = payload.lifestyleHabits as { regularFoods?: string[]; substanceUse?: string } | undefined;
  assert.deepEqual(savedHabits?.regularFoods, ["Rice & grains", "Chicken or turkey"]);
  assert.equal(savedHabits?.substanceUse, "neither");
  assert.equal(payload.onboardingCompleted, true);
});

test("bottom navigation and floating chat edge tab are completely removed during onboarding", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");

  const mobileNavSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/MobileBottomNav.tsx"),
    "utf8"
  );
  const chatEdgeSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/ChatEdgeTab.tsx"),
    "utf8"
  );
  const appSrc = fs.readFileSync(path.join(process.cwd(), "src/App.tsx"), "utf8");
  const flowSrc = fs.readFileSync(
    path.join(process.cwd(), "src/components/onboarding/OnboardingFlow.tsx"),
    "utf8"
  );

  // MobileBottomNav explicitly excludes both "onboarding" and "start" plus /start/* paths
  assert.match(mobileNavSrc, /"onboarding"/);
  assert.match(mobileNavSrc, /"start"/);
  assert.match(mobileNavSrc, /startsWith\("\/start"\)/);

  // ChatEdgeTab explicitly excludes both "onboarding" and "start" plus /start/* paths
  assert.match(chatEdgeSrc, /"onboarding"/);
  assert.match(chatEdgeSrc, /"start"/);
  assert.match(chatEdgeSrc, /startsWith\("\/start"\)/);

  // App.tsx does not mount MobileBottomNav or ChatEdgeTab during start/onboarding
  assert.match(
    appSrc,
    /!isStartFlowView\s*&&[\s\S]*?currentView\s*!==\s*"onboarding"[\s\S]*?<MobileBottomNav/
  );
  assert.match(
    appSrc,
    /!isStartFlowView\s*&&[\s\S]*?currentView\s*!==\s*"onboarding"[\s\S]*?<ChatEdgeTab/
  );

  // OnboardingFlow sticky header and footer use opaque bg-[var(--bg)] and block tab swipe
  assert.match(flowSrc, /data-no-tab-swipe="true"/);
  assert.doesNotMatch(flowSrc, /bg-\[var\(--bg\)\]\/95/);
});


