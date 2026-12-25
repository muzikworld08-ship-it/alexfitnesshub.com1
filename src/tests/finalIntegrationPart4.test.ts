import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { CORE_PROGRAM_CATALOG_UI } from "../constants/programCatalog";
import {
  PATH_TO_VIEW_MAP,
  VIEW_TO_PATH_MAP,
  resolveViewFromPath,
} from "../constants/routes";
import {
  getOnboardingState,
  markOnboardingComplete,
  type OnboardingPersistenceDeps,
} from "../services/onboardingService";
import {
  hasPremiumSubscriptionProfile,
  invalidateNutritionPremiumCache,
} from "../server/nutritionRoutes";
import {
  doesUserNeedOnboarding,
  hasPaidAccess,
  resolveGuardedNavigation,
} from "../utils/accessControl";
import {
  recommendTrainingForUser,
  resolvePostUpgradeDestination,
  resolvePrimaryActiveProgram,
} from "../utils/trainingRecommendationEngine";
import { buildAiCoachUserContext } from "../utils/aiCoachContextBuilder";
import type { ProgramProgressItem, UserProfile } from "../types";

function readSrc(relativePath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");
}

function makeUser(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: "part4_athlete_uid",
    email: "athlete@example.com",
    displayName: "Tunde Adeyemi",
    role: "user",
    subscriptionStatus: "free",
    subscriptionTier: "none",
    isPremium: false,
    onboardingCompleted: false,
    ...overrides,
  };
}

test("Part 4 Security: server-side premium helper denies free-trial accounts, cancelled accounts, and expired memberships", () => {
  const isAdmin = (email: string) => email.toLowerCase() === "alexfitnesshub@gmail.com";

  // New free user initialized with legacy free-trial flags must NOT bypass server-side premium checks
  const freeTrialUser = {
    subscription: "free",
    subscriptionStatus: "free",
    subscriptionTier: "trial",
    isFreeTrial: true,
    freeTrialStatus: "active",
    isPremium: false,
    premiumAccess: false,
  };
  assert.equal(hasPremiumSubscriptionProfile(freeTrialUser, "newuser@example.com", isAdmin), false);
  assert.equal(
    hasPaidAccess(makeUser({ isFreeTrial: true, freeTrialStatus: "active", subscriptionStatus: "free" })),
    false
  );

  // Cancelled user shape produced by AppContext.cancelSubscription() must deny both client & server gates
  const cancelledShape: Record<string, unknown> = {
    subscription: "free",
    subscriptionStatus: "free",
    subscriptionTier: "none",
    subscriptionPlan: "none",
    isPremium: false,
    premiumAccess: false,
    accountType: "Free Athlete",
    badge: "Free Athlete",
    isFreeTrial: false,
    freeTrialStatus: "expired",
    freeTrialDaysRemaining: 0,
    subscriptionExpiry: null,
    paymentStatus: "none",
  };
  assert.equal(hasPremiumSubscriptionProfile(cancelledShape, "cancelled@example.com", isAdmin), false);
  assert.equal(hasPaidAccess(makeUser(cancelledShape as unknown as Partial<UserProfile>)), false);

  // Expired premium membership must be denied on client and server
  const expiredPremium: Record<string, unknown> = {
    subscription: "premium",
    subscriptionStatus: "premium",
    subscriptionTier: "monthly",
    isPremium: true,
    premiumAccess: true,
    paymentStatus: "paid",
    subscriptionExpiry: new Date(Date.now() - 3600_000).toISOString(),
  };
  assert.equal(hasPremiumSubscriptionProfile(expiredPremium, "expired@example.com", isAdmin), false);
  assert.equal(hasPaidAccess(makeUser(expiredPremium as unknown as Partial<UserProfile>)), false);

  // Active paid membership & admin must succeed
  const activePremium: Record<string, unknown> = {
    subscription: "premium",
    subscriptionStatus: "premium",
    subscriptionTier: "yearly",
    isPremium: true,
    premiumAccess: true,
    paymentStatus: "paid",
    subscriptionExpiry: new Date(Date.now() + 86_400_000 * 30).toISOString(),
  };
  assert.equal(hasPremiumSubscriptionProfile(activePremium, "paid@example.com", isAdmin), true);
  assert.equal(hasPaidAccess(makeUser(activePremium as unknown as Partial<UserProfile>)), true);
  assert.equal(hasPremiumSubscriptionProfile({ role: "user" }, "alexfitnesshub@gmail.com", isAdmin), true);

  // Cache invalidator helper is callable safely for single UID or full reset
  assert.doesNotThrow(() => {
    invalidateNutritionPremiumCache("part4_athlete_uid");
    invalidateNutritionPremiumCache();
  });
});

test("Part 4 Navigation & UI QA: Nutrition sub-routes, ChatEdgeTab Coach exclusion, cancelSubscription cleanup, and Mobile AI Coach safe areas", () => {
  const nutritionSrc = readSrc("src/components/NutritionView.tsx");
  const chatEdgeSrc = readSrc("src/components/ChatEdgeTab.tsx");
  const coachPanelSrc = readSrc("src/components/nutrition/AiCoachChatPanel.tsx");
  const appCtxSrc = readSrc("src/context/AppContext.tsx");
  const serverSrc = readSrc("server.ts");

  // NutritionView handles /nutrition/coach, /nutrition/guide, and /nutrition/sugar cleanly
  assert.match(nutritionSrc, /normalized\.startsWith\("\/nutrition\/coach"\)/);
  assert.match(nutritionSrc, /normalized\.startsWith\("\/nutrition\/guide"\)/);
  assert.match(nutritionSrc, /normalized\.startsWith\("\/nutrition\/sugar"\)/);
  assert.match(nutritionSrc, /case "coach":\s*\n\s*return "\/nutrition\/coach"/);
  assert.match(nutritionSrc, /navigateNutritionTab\("guide"\)/);

  // ChatEdgeTab hides floating pill on "coach" view as well as onboarding/start
  assert.match(chatEdgeSrc, /AUTH_AND_HIDDEN_VIEWS[\s\S]*"coach"/);

  // AiCoachChatPanel mobile viewport sizing & notched safe-area insets
  assert.match(coachPanelSrc, /h-\[74dvh\]/);
  assert.match(coachPanelSrc, /safe-area-inset-top/);
  assert.match(coachPanelSrc, /safe-area-inset-bottom/);

  // AppContext.cancelSubscription clears isPremium, premiumAccess, and paymentStatus cleanly
  const cancelBlockMatch = appCtxSrc.match(/const cancelSubscription[\s\S]{0,1200}/);
  assert.ok(cancelBlockMatch, "Expected cancelSubscription in AppContext.tsx");
  assert.match(cancelBlockMatch[0], /isPremium:\s*false/);
  assert.match(cancelBlockMatch[0], /premiumAccess:\s*false/);
  assert.match(cancelBlockMatch[0], /paymentStatus:\s*"none"/);

  // Server checks paid access without free-trial bypass and invalidates cache on subscription mutations
  assert.doesNotMatch(serverSrc, /function checkPremiumStatus[\s\S]{0,800}isFreeTrial/);
  assert.doesNotMatch(serverSrc, /async function requirePremium[\s\S]{0,1100}isFreeTrial/);
  assert.match(serverSrc, /invalidateNutritionPremiumCache\(decoded\.uid\)/);
  assert.match(serverSrc, /invalidateNutritionPremiumCache\(targetUid\)/);
  assert.match(serverSrc, /invalidateNutritionPremiumCache\(appUserId\)/);
});

test("Part 4 Entry Points & Navigation Consistency: core existing views remain intact and AI Coach entry points route to unified coach", () => {
  const existingCoreViews = [
    "home",
    "store",
    "printable-pdfs",
    "education",
    "training-hub",
    "challenges",
    "coach",
    "nutrition",
    "free-workout",
    "progress-tracker",
  ];
  for (const view of existingCoreViews) {
    assert.ok(VIEW_TO_PATH_MAP[view], `Missing VIEW_TO_PATH_MAP route for ${view}`);
    assert.equal(resolveViewFromPath(VIEW_TO_PATH_MAP[view]), view);
  }
  assert.equal(PATH_TO_VIEW_MAP["/printable-pdfs"], "printable-pdfs");
  assert.equal(PATH_TO_VIEW_MAP["/store"], "store");
  assert.equal(PATH_TO_VIEW_MAP["/education"], "education");

  // Unified Coach entry points across Training Hub, Active Workout Player, Progress Tracker, Workouts Module, Nutrition View
  const trainingHubSrc = readSrc("src/components/TrainingHubView.tsx");
  const playerSrc = readSrc("src/components/SequentialWorkoutPlayer.tsx");
  const progressSrc = readSrc("src/components/ProgressTrackerView.tsx");
  const workoutsSrc = readSrc("src/components/WorkoutsModuleView.tsx");
  const coachViewSrc = readSrc("src/components/CoachView.tsx");

  assert.match(trainingHubSrc, /"coach"|ai-coach|AI Coach/i);
  assert.match(playerSrc, /onOpenAiCoach|"coach"|AI Coach/i);
  assert.match(progressSrc, /"coach"|AI Coach/i);
  assert.match(workoutsSrc, /"coach"|AI Coach/i);
  assert.match(coachViewSrc, /AiCoachChatPanel/);
});

test("Part 4 Firestore Security Audit: owner UID isolation, role escalation prevention, and global deny fallback remain intact", () => {
  const rules = readSrc("firestore.rules");

  // Owner & role protection on users collection
  assert.match(rules, /match \/users\/\{userId\}/);
  assert.match(rules, /!\('role' in request\.resource\.data\) \|\| request\.resource\.data\.role == 'user'/);
  assert.match(rules, /request\.resource\.data\.role == resource\.data\.role/);

  // Per-UID isolation on AI Coach, nutrition, enrollment, and progress collections
  assert.match(rules, /match \/coach_messages\/\{messageId\}[\s\S]{0,200}isOwner\(userId\)/);
  assert.match(rules, /match \/coach_usage\/\{dateKey\}[\s\S]{0,250}request\.resource\.data\.count <= 40/);
  assert.match(rules, /match \/meal_plans\/\{dateKey\}[\s\S]{0,200}isOwner\(userId\)/);
  assert.match(rules, /match \/enrollments\/\{programId\}[\s\S]{0,200}request\.resource\.data\.userId == userId/);
  assert.match(rules, /match \/user_program_progress\/\{userId\}[\s\S]{0,100}isOwner\(userId\)/);
  assert.match(rules, /match \/ai_coach_chats\/\{chatId\}[\s\S]{0,250}resource\.data\.userId == request\.auth\.uid/);
  assert.match(rules, /match \/progress_logs\/\{logId\}[\s\S]{0,250}resource\.data\.userId == request\.auth\.uid/);
  assert.match(rules, /match \/nutrition_entries\/\{entryId\}[\s\S]{0,250}resource\.data\.userId == request\.auth\.uid/);
  assert.match(rules, /match \/workout_sessions\/\{sessionId\}[\s\S]{0,250}resource\.data\.uid == request\.auth\.uid/);
  assert.match(rules, /match \/workout_progress\/\{progressId\}[\s\S]{0,250}resource\.data\.uid == request\.auth\.uid/);

  // Global default-deny fallback at bottom of rules
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
});

test("Part 4 End-to-End 15-Step User Journey: signup -> onboarding -> recommendation -> free workout -> verified upgrade -> program selection -> AI coach", async () => {
  // 1-2. Guest -> Signed up athlete needs onboarding
  assert.equal(resolveGuardedNavigation("home", null).allowed, true);
  assert.equal(resolveGuardedNavigation("training-hub", null).redirectedToAuth, true);

  let athlete = makeUser({ onboardingCompleted: false });
  assert.equal(doesUserNeedOnboarding(athlete, true), true);
  assert.equal(getOnboardingState(athlete, true).needsOnboarding, true);

  // 3-4. Athlete completes onboarding and saves personalization answers with server verification
  let persistedDoc: Record<string, unknown> = {};
  const deps: OnboardingPersistenceDeps = {
    getVerifiedUid: (uid) => uid,
    serverTimestampValue: () => new Date().toISOString(),
    writeUserDoc: async (_uid, payload) => {
      persistedDoc = { ...persistedDoc, ...payload };
    },
    verifyUserDocFromServer: async () => persistedDoc,
  };

  const onboardingAnswers: Partial<UserProfile> = {
    age: 27,
    height: 175,
    weight: 76,
    targetWeight: 70,
    fitnessGoals: "Lose Fat",
    workoutExperience: "Beginner",
    fitnessLevel: "Beginner",
    trainingLocation: "Home",
    equipment: ["Bodyweight"],
    noEquipment: true,
    daysPerWeek: 4,
    sessionLength: "20-30 min",
    preferredTime: "Morning",
  };

  const completion = await markOnboardingComplete(athlete.uid, onboardingAnswers, deps);
  assert.equal(completion.onboardingCompleted, true);
  athlete = {
    ...athlete,
    ...onboardingAnswers,
    onboardingCompleted: true,
  };
  assert.equal(doesUserNeedOnboarding(athlete, true), false);

  // 5-7. Personalized recommendation runs; free workout allowed; premium challenges & AI Coach gated for free member
  const freeRec = recommendTrainingForUser(athlete, CORE_PROGRAM_CATALOG_UI, { isPaidMember: false });
  assert.ok(freeRec.primaryRecommendation);
  assert.ok(freeRec.primaryRecommendation.reasons.length >= 2);
  assert.equal(freeRec.bestFreeOption?.program.id, "free_foundation_workout");
  assert.equal(resolveGuardedNavigation("free-workout", athlete).allowed, true);
  assert.equal(resolveGuardedNavigation("training-hub", athlete).allowed, true);
  assert.equal(resolveGuardedNavigation("home-workout-challenge", athlete).redirectedToPricing, true);
  assert.equal(resolveGuardedNavigation("coach", athlete).redirectedToPricing, true);

  // 8-10. Verified subscription upgrade preserves onboarding answers and unlocks premium library + AI Coach
  athlete = ({
    ...athlete,
    subscription: "premium",
    subscriptionStatus: "premium",
    subscriptionTier: "yearly",
    isPremium: true,
    premiumAccess: true,
    paymentStatus: "paid",
    subscriptionExpiry: new Date(Date.now() + 86_400_000 * 365).toISOString(),
  } as unknown) as UserProfile;
  assert.equal(hasPaidAccess(athlete), true);
  assert.equal(hasPremiumSubscriptionProfile(athlete), true);
  assert.equal(athlete.trainingLocation, "Home");
  assert.equal(athlete.daysPerWeek, 4);
  assert.equal(resolveGuardedNavigation("home-workout-challenge", athlete).allowed, true);
  assert.equal(resolveGuardedNavigation("coach", athlete).allowed, true);
  assert.equal(resolvePostUpgradeDestination("coach"), "coach");

  // 11-12. Athlete selects preferred challenge and sets active program cleanly
  const progressMap: Record<string, ProgramProgressItem> = {
    home_180: {
      programId: "home_180",
      programTitle: "180 Days Home Workout",
      enrolled: true,
      hasJoined: true,
      enrolledByUser: true,
      enrolledAt: new Date().toISOString(),
      currentDay: 4,
      currentWorkoutIndex: 3,
      lastStoppedWorkoutName: "Day 4: Full Body Conditioning",
      lastStoppedAt: new Date().toISOString(),
      completedWorkoutIds: ["d1", "d2", "d3"],
      totalWorkouts: 180,
      progressPercent: 10,
    },
  };
  const active = resolvePrimaryActiveProgram(progressMap, "home_180");
  assert.equal(active?.programId, "home_180");

  // 13-15. AI Coach receives authenticated athlete profile, onboarding answers, active program, and progress
  const coachCtx = buildAiCoachUserContext({
    user: athlete,
    activeProgramId: "home_180",
    programProgress: progressMap,
    activityLogs: [{ id: "a1", exerciseId: "pushup", exerciseName: "Push-Ups", date: new Date().toISOString() }],
    weightLogs: [{ id: "w1", date: "2026-12-25", weight: 75.2 }],
    vitalsLogs: [{ id: "v1", userId: athlete.uid, date: "2026-12-25", readinessScore: 88, sleepDuration: 7.5 }],
    nutritionEntries: [],
  });
  assert.equal(coachCtx.profile.displayName, "Tunde Adeyemi");
  assert.equal(coachCtx.onboarding.trainingLocation, "Home");
  assert.equal(coachCtx.activeProgram?.programId, "home_180");
  assert.equal(coachCtx.activeProgram?.currentDay, 4);
  assert.equal(coachCtx.completedSessions.totalCompletedProgramDays, 3);
  assert.equal(coachCtx.progressRecords.latestReadinessPct, 88);
  assert.equal(coachCtx.progressRecords.latestWeightKg, 75.2);
});
