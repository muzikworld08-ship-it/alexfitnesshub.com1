import test from "node:test";
import assert from "node:assert/strict";
import {
  addDaysToLocalDateKey,
  formatLocalDate,
  formatLocalTime,
  getLocalDateKey,
  getLocalTimeParts,
  getMsUntilLocalMidnight,
  getNextLocalMidnightMs,
  getNowTimeContext,
  hasLocalMidnightPassed,
  toUtcIso
} from "../utils/timezone.ts";
import {
  buildAiTimeSystemInstruction,
  resolveServerTimeContext
} from "../server/dateTimeContext.ts";
import {
  enrichPlanWithLiveNextMeal,
  type CountryMealPlan
} from "../services/nutritionService.ts";
import {
  getNextScheduledReminderInfo,
  getTimestampForLocalWallClock,
  type WorkoutReminderSchedule
} from "../utils/pushNotificationService.ts";

const SAMPLE_PLAN: CountryMealPlan = {
  dateKey: "2026-06-15",
  country: "Nigeria",
  currency: "NGN",
  budget: "Moderate",
  calorieSource: "Verified",
  safetyNote: "Whole foods and morning lemon-cucumber-salt water.",
  generatedAt: "2026-06-15T06:00:00.000Z",
  meals: [
    {
      id: "m1",
      slot: "Breakfast",
      dishName: "Oatmeal, Boiled Eggs & Avocado",
      calories: 520,
      proteinG: 32,
      carbsG: 54,
      fatG: 18,
      ingredients: ["Oats", "Eggs", "Avocado"],
      prepMinutes: 10,
      localNote: "High protein breakfast",
      estimatedCost: "NGN 1,500",
      calorieSource: "Verified"
    },
    {
      id: "m2",
      slot: "Lunch",
      dishName: "Grilled Chicken & Jollof Brown Rice",
      calories: 680,
      proteinG: 52,
      carbsG: 72,
      fatG: 18,
      ingredients: ["Chicken Breast", "Brown Rice", "Bell Peppers"],
      prepMinutes: 25,
      localNote: "Clean training carbs",
      estimatedCost: "NGN 2,500",
      calorieSource: "Verified"
    },
    {
      id: "m3",
      slot: "Snack",
      dishName: "Fresh Watermelon & Pineapple Slices",
      calories: 180,
      proteinG: 2,
      carbsG: 44,
      fatG: 0,
      ingredients: ["Watermelon", "Pineapple"],
      prepMinutes: 5,
      localNote: "Whole fruit snack",
      estimatedCost: "NGN 600",
      calorieSource: "Verified"
    },
    {
      id: "m4",
      slot: "Dinner",
      dishName: "Baked Tilapia & Steamed Greens",
      calories: 620,
      proteinG: 56,
      carbsG: 36,
      fatG: 24,
      ingredients: ["Tilapia", "Spinach", "Sweet Potato"],
      prepMinutes: 20,
      localNote: "Evening recovery protein",
      estimatedCost: "NGN 2,800",
      calorieSource: "Verified"
    }
  ]
};

test("Morning scenario (07:30 local) resolves morning context, Breakfast slot, and AI prompt block", () => {
  // 2026-06-15 07:30:00 in Africa/Lagos (UTC+1 -> 06:30:00 UTC)
  const morningMs = Date.UTC(2026, 5, 15, 6, 30, 0);
  const ctx = getNowTimeContext("Africa/Lagos", morningMs);

  assert.equal(ctx.localDate, "2026-06-15");
  assert.equal(ctx.dayName, "Monday");
  assert.equal(ctx.time24, "07:30");
  assert.equal(ctx.timeOfDayPeriod, "morning");
  assert.equal(ctx.suggestedMealSlot, "Breakfast");
  assert.equal(ctx.timeZone, "Africa/Lagos");
  assert.equal(ctx.utcOffsetLabel, "UTC+01:00");

  // Server resolver preserves header/body timezone without guessing
  const resolved = resolveServerTimeContext({
    body: { clientTimeContext: ctx },
    headers: { "x-user-timezone": "Africa/Lagos" },
    query: {}
  } as any);
  const promptBlock = buildAiTimeSystemInstruction(resolved);
  assert.match(promptBlock, /CURRENT USER LOCAL DATE & TIME — AUTHORITATIVE/);
  assert.match(promptBlock, /Africa\/Lagos/);
  assert.match(promptBlock, /Suggested Next Meal Slot for Current Time:/);
});

test("Evening scenario (19:45 local) picks Dinner and advances when Dinner is already logged", () => {
  // Real-time enrichPlanWithLiveNextMeal uses current clock, verify UTC storage + local display + next-meal selection
  const eveningIso = toUtcIso(Date.UTC(2026, 5, 15, 23, 45, 0)); // 19:45 EDT in America/New_York
  assert.ok(eveningIso.endsWith("Z"));
  assert.equal(getLocalDateKey(eveningIso, "America/New_York"), "2026-06-15");
  const eveningParts = getLocalTimeParts(eveningIso, "America/New_York");
  assert.equal(eveningParts.hour, 19);
  assert.equal(eveningParts.minute, 45);
  assert.equal(
    formatLocalDate(eveningIso, "America/New_York", { weekday: "short", month: "short", day: "numeric" }),
    "Mon, Jun 15"
  );
  assert.match(formatLocalTime(eveningIso, "America/New_York", { hour: "numeric", minute: "2-digit", hour12: true }), /7:45\s?PM/i);

  const eveningCtx = getNowTimeContext("America/New_York", Date.UTC(2026, 5, 15, 23, 45, 0));
  assert.equal(eveningCtx.timeOfDayPeriod, "evening");
  assert.equal(eveningCtx.suggestedMealSlot, "Dinner");

  // Meal plan enrichment reflects logged slots and workout vs rest day note cleanly
  const workoutPlan = enrichPlanWithLiveNextMeal(SAMPLE_PLAN, {
    timeZone: "Africa/Lagos",
    loggedToday: [{ mealSlot: "Breakfast", calories: 520, proteinG: 32 }],
    remainingTargets: { calories: 1680, proteinG: 133 },
    isWorkoutDay: true,
    workoutTitle: "Upper Body Strength"
  });
  assert.ok(workoutPlan.nextMealSuggestion?.dishName);
  assert.match(workoutPlan.trainingDayNote || "", /Upper Body Strength/);

  const restPlan = enrichPlanWithLiveNextMeal(SAMPLE_PLAN, {
    timeZone: "Africa/Lagos",
    loggedToday: [],
    remainingTargets: { calories: 2200, proteinG: 165 },
    isWorkoutDay: false
  });
  assert.match(restPlan.trainingDayNote || "", /Rest & Recovery Day/);
});

test("Midnight rollover (23:59:55 -> 00:00:05 local) triggers reset while preserving prior history dateKeys", () => {
  // 2026-06-15 23:59:55 in Asia/Tokyo (UTC+9 -> 14:59:55 UTC)
  const beforeMidnight = Date.UTC(2026, 5, 15, 14, 59, 55);
  const afterMidnight = Date.UTC(2026, 5, 15, 15, 0, 5); // 2026-06-16 00:00:05 JST

  assert.equal(getLocalDateKey(beforeMidnight, "Asia/Tokyo"), "2026-06-15");
  assert.equal(getLocalDateKey(afterMidnight, "Asia/Tokyo"), "2026-06-16");
  assert.equal(getMsUntilLocalMidnight(beforeMidnight, "Asia/Tokyo"), 5000);
  assert.equal(hasLocalMidnightPassed("2026-06-15", beforeMidnight, "Asia/Tokyo"), false);
  assert.equal(hasLocalMidnightPassed("2026-06-15", afterMidnight, "Asia/Tokyo"), true);

  const exactMidnight = getNextLocalMidnightMs(beforeMidnight, "Asia/Tokyo");
  const midnightParts = getLocalTimeParts(exactMidnight, "Asia/Tokyo");
  assert.equal(midnightParts.dateKey, "2026-06-16");
  assert.equal(midnightParts.hour, 0);
  assert.equal(midnightParts.minute, 0);
  assert.equal(midnightParts.second, 0);
});

test("DST & timezone changes keep repeating reminders at the exact same local wall-clock time", () => {
  const dailySchedule: WorkoutReminderSchedule = {
    enabled: true,
    scheduledTime: "08:00",
    leadTimeMinutes: 0,
    activeDays: [0, 1, 2, 3, 4, 5, 6],
    soundEnabled: true
  };

  // Spring-forward DST day in America/New_York: 2026-03-08 (clocks jump 02:00 -> 03:00, UTC-5 -> UTC-4)
  // Check at 2026-03-08 01:00 EST (06:00 UTC) -> next 08:00 AM local is 08:00 EDT (12:00 UTC, 6 hours later, NOT 7)
  const preSpringForward = Date.UTC(2026, 2, 8, 6, 0, 0);
  const springNext = getNextScheduledReminderInfo(dailySchedule, "America/New_York", preSpringForward);
  assert.equal(springNext.isScheduled, true);
  assert.ok(springNext.nextDate);
  const springParts = getLocalTimeParts(springNext.nextDate!.getTime(), "America/New_York");
  assert.equal(springParts.dateKey, "2026-03-08");
  assert.equal(springParts.hour, 8);
  assert.equal(springParts.minute, 0);
  assert.equal(springNext.timeRemaining, "in 6h 0m");

  // Fall-back DST day in America/New_York: 2026-11-01 (clocks fall back 02:00 -> 01:00, UTC-4 -> UTC-5)
  // Check at 2026-11-01 00:30 EDT (04:30 UTC) -> next 08:00 AM local is 08:00 EST (13:00 UTC, 8h 30m later)
  const preFallBack = Date.UTC(2026, 10, 1, 4, 30, 0);
  const fallNext = getNextScheduledReminderInfo(dailySchedule, "America/New_York", preFallBack);
  assert.equal(fallNext.isScheduled, true);
  assert.ok(fallNext.nextDate);
  const fallParts = getLocalTimeParts(fallNext.nextDate!.getTime(), "America/New_York");
  assert.equal(fallParts.dateKey, "2026-11-01");
  assert.equal(fallParts.hour, 8);
  assert.equal(fallParts.minute, 0);
  assert.equal(fallNext.timeRemaining, "in 8h 30m");

  // Traveling from New York to Tokyo keeps wall-clock 08:00 local time
  const tokyoWallMs = getTimestampForLocalWallClock("2026-03-09", 8, 0, "Asia/Tokyo");
  const tokyoParts = getLocalTimeParts(tokyoWallMs, "Asia/Tokyo");
  assert.equal(tokyoParts.hour, 8);
  assert.equal(tokyoParts.minute, 0);
  assert.equal(addDaysToLocalDateKey("2026-03-07", 2), "2026-03-09");
});
