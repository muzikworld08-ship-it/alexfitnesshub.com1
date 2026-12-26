import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { AiWorkoutPlanDoc } from "../services/aiWorkoutRulesService";
import {
  convertAiWeekDaysToSessions,
  findNextAiChallengeSession,
  getCompletedWeekNumbers,
  makeAiChallengeSessionId,
} from "../components/challenges/AiPersonalizedChallengeView";

function makeMockWeek(overrides: Partial<AiWorkoutPlanDoc> = {}): AiWorkoutPlanDoc {
  return {
    planId: "aich_90_day_immortal_intermediate_w1",
    userId: "u1",
    programId: "90-day-immortal",
    challengeMode: "ai_personalized",
    weekNumber: 1,
    totalWeeks: 4,
    level: "intermediate",
    location: "home",
    equipment: ["dumbbells"],
    hasInjuries: false,
    injuries: [],
    status: "approved",
    generationStatus: "ready",
    version: 1,
    isTestCopy: false,
    published: true,
    title: "Week 1",
    summary: "Test week",
    safetyNotice: "Verified",
    droppedUnverifiedCount: 0,
    days: [
      {
        dayNumber: 1,
        title: "Upper Push",
        focus: "Chest",
        isRecoveryDay: false,
        drills: [
          {
            exerciseId: "ex_pushup",
            exerciseName: "Push-Up",
            equipment: "bodyweight",
            muscleGroup: "Chest",
            sets: 3,
            reps: "12",
            restSeconds: 60,
            note: "Controlled tempo",
            gifUrl: "https://storage.googleapis.com/demo/pushup.gif",
          },
        ],
      },
      {
        dayNumber: 2,
        title: "Mobility & Walk",
        focus: "Active Recovery",
        isRecoveryDay: true,
        drills: [],
      },
      {
        dayNumber: 3,
        title: "Lower Strength",
        focus: "Legs",
        isRecoveryDay: false,
        drills: [
          {
            exerciseId: "ex_squat",
            exerciseName: "Goblet Squat",
            equipment: "dumbbells",
            muscleGroup: "Legs",
            sets: 4,
            reps: "10",
            restSeconds: 75,
            note: "Deep chest up",
            gifUrl: "https://storage.googleapis.com/demo/squat.gif",
          },
        ],
      },
    ],
    createdAt: "2026-12-26T00:00:00.000Z",
    updatedAt: "2026-12-26T00:00:00.000Z",
    createdBy: "ai_challenge_engine",
    ...overrides,
  };
}

test("convertAiWeekDaysToSessions preserves recovery days, order, and real GIF URLs", () => {
  const week = makeMockWeek();
  const sessions = convertAiWeekDaysToSessions(week);

  assert.equal(sessions.length, 3);
  assert.equal(sessions[0].dayNumber, 1);
  assert.equal(sessions[0].isRecoveryDay, false);
  assert.equal(sessions[0].drills[0].gifUrl, "https://storage.googleapis.com/demo/pushup.gif");
  assert.equal(sessions[1].dayNumber, 2);
  assert.equal(sessions[1].isRecoveryDay, true);
  assert.equal(sessions[1].drills.length, 0);
  assert.equal(sessions[2].dayNumber, 3);
  assert.equal(sessions[2].isApproved, true);
});

test("findNextAiChallengeSession skips completed days, recovery days, and unapproved weeks", () => {
  const week1 = makeMockWeek({ weekNumber: 1, status: "approved", published: true });
  const week2Pending = makeMockWeek({
    planId: "aich_90_day_immortal_intermediate_w2",
    weekNumber: 2,
    status: "awaiting_review",
    published: false,
    days: [
      {
        dayNumber: 8,
        title: "Pending Day",
        focus: "Full Body",
        isRecoveryDay: false,
        drills: week1.days[0].drills,
      },
    ],
  });

  // Fresh start -> Day 1
  const first = findNextAiChallengeSession([week1, week2Pending], []);
  assert.equal(first?.dayNumber, 1);

  // After finishing Day 1 -> skips recovery Day 2 and selects Day 3
  const d1Id = makeAiChallengeSessionId("90-day-immortal", 1, 1);
  const next = findNextAiChallengeSession([week1, week2Pending], [d1Id]);
  assert.equal(next?.dayNumber, 3);

  // After finishing all Week 1 training days -> does NOT launch unapproved Week 2
  const d3Id = makeAiChallengeSessionId("90-day-immortal", 1, 3);
  const noneApproved = findNextAiChallengeSession([week1, week2Pending], [d1Id, d3Id]);
  assert.equal(noneApproved, null);
});

test("getCompletedWeekNumbers identifies fully completed weeks to block regeneration", () => {
  const week1 = makeMockWeek({ weekNumber: 1 });
  const d1Id = makeAiChallengeSessionId("90-day-immortal", 1, 1);
  const d3Id = makeAiChallengeSessionId("90-day-immortal", 1, 3);

  assert.deepEqual(getCompletedWeekNumbers([week1], []), []);
  assert.deepEqual(getCompletedWeekNumbers([week1], [d1Id]), []);
  assert.deepEqual(getCompletedWeekNumbers([week1], [d1Id, d3Id]), [1]);
});

test("CustomProgramDetailView delegates only ai_personalized mode and leaves manual mode untouched", () => {
  const src = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/CustomProgramDetailView.tsx"),
    "utf8"
  );
  assert.ok(src.includes('if (entry.challengeMode === "ai_personalized")'));
  assert.ok(src.includes("<AiPersonalizedChallengeView"));
  // Verify manual schedule/player flow remains intact below the gate
  assert.ok(src.includes('id="custom-program-schedule"'));
  assert.ok(src.includes("FREE_FOUNDATION_TRACK_WORKOUTS"));
});
