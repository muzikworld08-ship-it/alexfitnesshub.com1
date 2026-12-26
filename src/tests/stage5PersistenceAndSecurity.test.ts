import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  AI_PLAN_REVIEW_MAX_KEYS,
  AI_WORKOUT_PLAN_MAX_KEYS,
  buildAiChallengeEnrollmentPayload,
  buildAiPlanReviewIndex,
  sanitizeAiChallengePlanForFirestore,
} from "../services/aiChallengeService";

const BASE_STAGE4_PAYLOAD = {
  planId: "aich_90_day_immortal_intermediate_w1",
  userId: "user_abc_123",
  userEmail: "athlete@example.com",
  userName: "Alex Athlete",
  programId: "90-day-immortal",
  challengeMode: "ai_personalized" as const,
  weekNumber: 1,
  totalWeeks: 13,
  level: "intermediate" as const,
  location: "home" as const,
  equipment: ["dumbbells", "mat"],
  daysPerWeek: 4,
  sessionDurationMinutes: 40,
  goal: "Build lean strength",
  hasInjuries: false,
  injuries: [],
  status: "approved" as const,
  generationStatus: "ready" as const,
  version: 1,
  isTestCopy: false,
  published: true,
  title: "90-Day Immortal — Week 1 (intermediate)",
  summary: "Balanced 4-day dumbbell hypertrophy and conditioning block.",
  safetyNotice: "Generated strictly from verified exercises.",
  droppedUnverifiedCount: 0,
  trainingDayCount: 1,
  recoveryDayCount: 1,
  days: [
    {
      dayNumber: 1,
      title: "Upper Body Push",
      focus: "Chest & Shoulders",
      isRecoveryDay: false,
      drills: [
        {
          exerciseId: "ex_pushup_1",
          exerciseName: "Push-Up",
          equipment: "bodyweight",
          muscleGroup: "Chest",
          sets: 3,
          reps: "12-15",
          restSeconds: 60,
          note: "Keep core braced.",
          gifUrl: "https://storage.googleapis.com/example/pushup.gif",
        },
      ],
    },
    {
      dayNumber: 2,
      title: "Active Recovery",
      focus: "Mobility",
      isRecoveryDay: true,
      drills: [],
    },
  ],
  createdAt: "2026-12-26T10:00:00.000Z",
  updatedAt: "2026-12-26T10:00:00.000Z",
  createdBy: "ai_challenge_engine",
};

test("sanitizeAiChallengePlanForFirestore fits within Firestore rules key limits and strips coach fields for members", () => {
  const sanitized = sanitizeAiChallengePlanForFirestore(
    {
      ...BASE_STAGE4_PAYLOAD,
      // Attempt spoofing coach-only fields & test copy flag as a member
      reviewedBy: "muzikworld08@gmail.com",
      reviewedAt: "2026-12-26T11:00:00.000Z",
      reviewNote: "Fake self-approval",
      isTestCopy: true,
      createdBy: "spoofed_admin",
    },
    { isMemberWrite: true }
  );

  const keyCount = Object.keys(sanitized).length;
  assert.ok(keyCount <= AI_WORKOUT_PLAN_MAX_KEYS, `Expected <= ${AI_WORKOUT_PLAN_MAX_KEYS} keys, got ${keyCount}`);
  assert.equal(sanitized.isTestCopy, false);
  assert.equal(sanitized.createdBy, "ai_challenge_engine");
  assert.equal("reviewedBy" in sanitized, false);
  assert.equal("reviewedAt" in sanitized, false);
  assert.equal("reviewNote" in sanitized, false);
  assert.equal(sanitized.days[0].drills[0].gifUrl, "https://storage.googleapis.com/example/pushup.gif");
});

test("sanitizeAiChallengePlanForFirestore blocks self-approval of injury-flagged or rejected plans", () => {
  const injured = sanitizeAiChallengePlanForFirestore(
    {
      ...BASE_STAGE4_PAYLOAD,
      hasInjuries: false, // Spoofed false despite non-empty injuries array
      injuries: ["knee pain"],
      status: "approved",
      published: true,
    },
    { isMemberWrite: true }
  );

  assert.equal(injured.hasInjuries, true);
  assert.equal(injured.status, "awaiting_review");
  assert.equal(injured.published, false);

  const previouslyRejected = sanitizeAiChallengePlanForFirestore(
    {
      ...BASE_STAGE4_PAYLOAD,
      hasInjuries: false,
      injuries: [],
      status: "approved",
      published: true,
      version: 1,
    },
    { isMemberWrite: true, previousStatus: "rejected", previousVersion: 2 }
  );

  assert.equal(previouslyRejected.status, "awaiting_review");
  assert.equal(previouslyRejected.published, false);
  assert.equal(previouslyRejected.version, 2);
});

test("sanitizeAiChallengePlanForFirestore enforces volumetric bounds (max 7 days, max 8 drills, non-https GIFs stripped)", () => {
  const hugeDays = Array.from({ length: 12 }, (_, idx) => ({
    dayNumber: idx + 1,
    title: "T".repeat(200),
    focus: "F".repeat(200),
    isRecoveryDay: false,
    drills: Array.from({ length: 15 }, (__, dIdx) => ({
      exerciseId: `ex_${dIdx}`,
      exerciseName: `Exercise ${dIdx}`,
      equipment: "bodyweight",
      muscleGroup: "core",
      sets: 99,
      reps: "10",
      restSeconds: 9999,
      note: "N".repeat(500),
      gifUrl: dIdx === 0 ? "javascript:alert(1)" : "https://cdn.example.com/ok.gif",
    })),
  }));

  const sanitized = sanitizeAiChallengePlanForFirestore(
    { ...BASE_STAGE4_PAYLOAD, days: hugeDays },
    { isMemberWrite: true }
  );

  assert.equal(sanitized.days.length, 7);
  assert.equal(sanitized.days[0].title.length, 80);
  assert.equal(sanitized.days[0].drills.length, 8);
  assert.equal(sanitized.days[0].drills[0].sets, 12);
  assert.equal(sanitized.days[0].drills[0].restSeconds, 600);
  assert.equal(sanitized.days[0].drills[0].note.length, 240);
  assert.equal(sanitized.days[0].drills[0].gifUrl, undefined);
  assert.equal(sanitized.days[0].drills[1].gifUrl, "https://cdn.example.com/ok.gif");
});

test("buildAiPlanReviewIndex stays compact and excludes heavy days/drills arrays", () => {
  const sanitized = sanitizeAiChallengePlanForFirestore(BASE_STAGE4_PAYLOAD, { isMemberWrite: true });
  const indexDoc = buildAiPlanReviewIndex(sanitized);

  assert.ok(Object.keys(indexDoc).length <= AI_PLAN_REVIEW_MAX_KEYS);
  assert.equal("days" in indexDoc, false);
  assert.equal(indexDoc.challengeMode, "ai_personalized");
  assert.equal(indexDoc.weekNumber, 1);
  assert.equal(indexDoc.isTestCopy, false);
});

test("buildAiChallengeEnrollmentPayload reuses MemberEnrollmentDoc schema cleanly", () => {
  const enroll = buildAiChallengeEnrollmentPayload({
    programId: "90 day immortal!",
    level: "intermediate",
    totalDays: 90,
    startDateKey: "2026-12-26",
    timeZone: "Africa/Lagos",
  });

  assert.equal(enroll.programId, "90_day_immortal");
  assert.equal(enroll.track, "intermediate");
  assert.equal(enroll.totalDays, 90);
  assert.equal(enroll.startDateKey, "2026-12-26");
  assert.equal(enroll.timeZone, "Africa/Lagos");
  assert.equal(enroll.status, "active");
});

test("firestore.rules contract protects aiWorkoutPlans and ai_plan_reviews without unsupported ternary syntax", () => {
  const rulesPath = path.resolve(process.cwd(), "firestore.rules");
  const rules = fs.readFileSync(rulesPath, "utf8");

  assert.ok(rules.includes("function isValidAiPlanCoreFields("));
  assert.ok(rules.includes("function isValidAiChallengeOwnerCreate("));
  assert.ok(rules.includes("function isValidAiChallengeOwnerUpdate("));
  assert.ok(rules.includes("data.keys().size() <= 40"));
  assert.ok(rules.includes("data.keys().size() <= 22"));
  assert.ok(rules.includes("allow delete: if isAdmin() && isValidId(planId);"));
  assert.ok(rules.includes("match /ai_plan_reviews/{planId}"));
  assert.ok(rules.includes("allow read: if isAdmin();"));
  assert.ok(rules.includes("!('reviewedBy' in data)"));
  assert.ok(rules.includes("affectedKeys().hasAny(["));

  // Ensure no unsupported ternary operator slipped into our new AI plan helper sections
  const aiPlanSectionStart = rules.indexOf("function isValidAiPlanCoreFields(");
  const aiPlanSectionEnd = rules.indexOf("// Per-user exercise personal records");
  const aiPlanSection = rules.slice(aiPlanSectionStart, aiPlanSectionEnd);
  assert.ok(aiPlanSection.length > 100);
  assert.equal(aiPlanSection.includes(" ? "), false, "aiWorkoutPlans rules must not use unsupported ternary syntax");

  const reviewSectionStart = rules.indexOf("function isValidAiPlanReviewCore(");
  const reviewSectionEnd = rules.indexOf("// Compact coach-review queue");
  const reviewSection = rules.slice(reviewSectionStart, reviewSectionEnd);
  assert.ok(reviewSection.length > 100);
  assert.equal(reviewSection.includes(" ? "), false, "ai_plan_reviews rules must not use unsupported ternary syntax");
});
