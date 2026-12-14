import { describe, it } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  CORE_PROGRAM_CATALOG,
  CORE_PROGRAM_IDS,
  resolveDailySchedule,
  resolveProgramDayForDate
} from "../services/universalSchedulingEngine";
import {
  makeDailyRoutineDocId,
  makeExerciseCompletionDocId
} from "../lib/firebase";
import { MemberWeeklyScheduleDoc } from "../services/firestoreScheduleSync";

describe("Universal 7-Day Scheduling Engine & Firestore Architecture Verification", () => {
  it("TEST 1: Member assigned 3 workout days receives exactly 3 workout sessions and 4 rest days across 7-day cycle", () => {
    const memberSchedule: MemberWeeklyScheduleDoc = {
      userId: "member_a",
      programId: "immortal_90",
      trainingDaysPerWeek: 3,
      selectedTrainingDays: ["mon", "wed", "fri"],
      timeZone: "UTC",
      weekdayOverrides: {
        mon: { activityType: "WORKOUT", title: "Monday Push" },
        tue: { activityType: "REST" },
        wed: { activityType: "WORKOUT", title: "Wednesday Pull" },
        thu: { activityType: "REST" },
        fri: { activityType: "WORKOUT", title: "Friday Legs" },
        sat: { activityType: "REST" },
        sun: { activityType: "REST" }
      }
    };

    // 2026-12-07 is a Monday
    const weekDates = [
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
      "2026-12-13"
    ];

    const resolvedWeek = weekDates.map((d) =>
      resolveDailySchedule({
        programId: "immortal_90",
        targetDate: d,
        timeZone: "UTC",
        memberWeeklySchedule: memberSchedule
      })
    );

    const workoutDays = resolvedWeek.filter((r) => r.activityType === "WORKOUT");
    const restDays = resolvedWeek.filter((r) => r.activityType === "REST");

    assert.strictEqual(workoutDays.length, 3, "Must receive exactly 3 workouts");
    assert.strictEqual(restDays.length, 4, "Must receive exactly 4 rest days");
    assert.deepStrictEqual(
      workoutDays.map((r) => r.weekdayKey),
      ["mon", "wed", "fri"]
    );
  });

  it("TEST 2 & 3 & 4: Thursday Cardio vs Thursday Rest vs Sunday Rest resolve without leaking lifting drills", () => {
    const cardioThursday = resolveDailySchedule({
      programId: "home_180",
      targetDate: "2026-12-10", // Thursday
      timeZone: "UTC",
      memberWeeklySchedule: {
        userId: "member_b",
        programId: "home_180",
        trainingDaysPerWeek: 4,
        selectedTrainingDays: ["mon", "tue", "thu", "fri"],
        weekdayOverrides: {
          thu: { activityType: "CARDIO", title: "Thursday Conditioning" },
          sun: { activityType: "REST" }
        }
      }
    });

    assert.strictEqual(cardioThursday.activityType, "CARDIO");
    assert.strictEqual(cardioThursday.isCardioOnly, true);
    assert.strictEqual(cardioThursday.isRestDay, false);
    assert.ok(cardioThursday.cardioPlan && cardioThursday.cardioPlan.durationMinutes > 0);
    assert.strictEqual(cardioThursday.workoutExercises.length, 0);

    const restThursday = resolveDailySchedule({
      programId: "immortal_90",
      targetDate: "2026-12-10", // Thursday
      timeZone: "UTC",
      memberWeeklySchedule: {
        userId: "member_c",
        programId: "immortal_90",
        trainingDaysPerWeek: 3,
        selectedTrainingDays: ["mon", "wed", "fri"],
        weekdayOverrides: {
          thu: { activityType: "REST", note: "Thursday Mobility & Sleep" }
        }
      }
    });

    assert.strictEqual(restThursday.activityType, "REST");
    assert.strictEqual(restThursday.isRestDay, true);
    assert.strictEqual(restThursday.exercises.length, 0);
    assert.strictEqual(restThursday.restNotes, "Thursday Mobility & Sleep");

    const restSunday = resolveDailySchedule({
      programId: "immortal_90",
      targetDate: "2026-12-13", // Sunday
      timeZone: "UTC",
      memberWeeklySchedule: {
        userId: "member_c",
        programId: "immortal_90",
        trainingDaysPerWeek: 3,
        selectedTrainingDays: ["mon", "wed", "fri"]
      }
    });
    assert.strictEqual(restSunday.activityType, "REST");
    assert.strictEqual(restSunday.isRestDay, true);
  });

  it("TEST 5 & 6: Combined Workout + Cardio returns both; Unassigned returns empty without invented workouts", () => {
    const sampleCatalog = [
      {
        id: "ex_pushup_1",
        name: "Push-Up",
        muscleGroups: ["Chest"],
        difficulty: "Beginner" as const,
        instructions: ["Lower chest cleanly."],
        equipment: ["Bodyweight"],
        category: "Chest",
        categories: ["Chest"],
        isPremium: false,
        gifUrl: "https://example.com/pushup.gif"
      }
    ];

    const combined = resolveDailySchedule({
      programId: "belly_fat_shred",
      targetDate: "2026-12-11", // Friday (cycle_5)
      timeZone: "UTC",
      allExercises: sampleCatalog,
      scheduleOverrides: {
        belly_fat_shred: {
          cycle_5: {
            activityType: "COMBINED",
            title: "Friday Strength + Zone 2",
            levels: {
              beginner: [
                {
                  id: "ex_pushup_1",
                  name: "Push-Up",
                  sets: 3,
                  reps: "12 reps",
                  gifUrl: "https://example.com/pushup.gif"
                }
              ]
            }
          }
        }
      },
      memberWeeklySchedule: {
        userId: "member_combo",
        programId: "belly_fat_shred",
        trainingDaysPerWeek: 1,
        selectedTrainingDays: ["fri"],
        weekdayOverrides: {
          fri: { activityType: "COMBINED", title: "Friday Strength + Zone 2" }
        }
      }
    });

    assert.strictEqual(combined.activityType, "COMBINED");
    assert.strictEqual(combined.isCombined, true);
    assert.ok(combined.workoutExercises.length > 0, "Combined day includes exercises");
    assert.ok(combined.cardioPlan !== null, "Combined day includes cardio plan");

    const unassigned = resolveDailySchedule({
      programId: "women_confidence",
      targetDate: "2026-12-12", // Saturday
      timeZone: "UTC",
      allExercises: sampleCatalog,
      memberWeeklySchedule: {
        userId: "member_unassigned",
        programId: "women_confidence",
        trainingDaysPerWeek: 1,
        selectedTrainingDays: ["mon"],
        dateOverrides: {
          "2026-12-12": { activityType: "UNASSIGNED" }
        }
      }
    });

    assert.strictEqual(unassigned.activityType, "UNASSIGNED");
    assert.strictEqual(unassigned.isUnassigned, true);
    assert.strictEqual(unassigned.exercises.length, 0);
    assert.strictEqual(unassigned.workoutExercises.length, 0);
    assert.strictEqual(unassigned.cardioPlan, null);
  });

  it("TEST 9 (Recurrence): Date math preserves leap years, year transitions, and never resets week progress", () => {
    const leapDay = resolveProgramDayForDate({
      enrollmentDate: "2024-02-28",
      targetDate: "2024-03-01",
      timeZone: "UTC",
      totalDays: 90
    });
    // Feb 28 (Day 1), Feb 29 (Day 2), Mar 1 (Day 3)
    assert.strictEqual(leapDay.dayNumber, 3);
    assert.strictEqual(leapDay.weekNumber, 1);

    const newYear = resolveProgramDayForDate({
      enrollmentDate: "2026-12-28",
      targetDate: "2027-01-04",
      timeZone: "UTC",
      totalDays: 90
    });
    // Dec 28 = Day 1, Jan 4 = Day 8 (Week 2)
    assert.strictEqual(newYear.dayNumber, 8);
    assert.strictEqual(newYear.weekNumber, 2);
  });

  it("TEST 11 & 12: Deterministic cloud doc IDs, all 8 programs in shared catalog, and role-isolated Firestore rules", () => {
    assert.deepStrictEqual(CORE_PROGRAM_IDS, [
      "immortal_90",
      "home_180",
      "women_confidence",
      "belly_fat_shred",
      "posture_vitality",
      "hybrid_warrior_180",
      "challenge_slot_6",
      "lifestyle_academy"
    ]);
    assert.strictEqual(CORE_PROGRAM_CATALOG.length, 8);

    for (const progId of CORE_PROGRAM_IDS) {
      const res = resolveDailySchedule({
        programId: progId,
        dayNumber: 1,
        timeZone: "UTC"
      });
      assert.strictEqual(res.programId, progId);
      assert.strictEqual(res.dayNumber, 1);
    }

    assert.strictEqual(
      makeDailyRoutineDocId("immortal_90", "2026-12-07", 1),
      "immortal_90_2026-12-07_d1"
    );
    assert.strictEqual(
      makeExerciseCompletionDocId("home_180", "2026-12-07", "Bench Press"),
      "home_180_2026-12-07_bench_press"
    );

    const rulesSrc = fs.readFileSync(path.join(process.cwd(), "firestore.rules"), "utf8");
    assert.ok(rulesSrc.includes("allow read, write: if false;"), "Default-deny safety net present");
    assert.ok(rulesSrc.includes("match /dailyRoutines/{routineId}"), "Private user dailyRoutines rule present");
    assert.ok(rulesSrc.includes("allow read: if isOwner(userId) || isAdmin();"), "Owner-only member routine isolation enforced");
  });
});
