import test from "node:test";
import assert from "node:assert/strict";
import {
  getLocalDateKey,
  getLocalTimeParts,
  getMsUntilLocalMidnight,
  getNextLocalMidnightMs,
  hasLocalMidnightPassed,
  isValidTimeZone,
  resolveUserTimeZone
} from "../utils/timezone.ts";

test("isValidTimeZone validates IANA zones and rejects invalid strings", () => {
  assert.equal(isValidTimeZone("America/Los_Angeles"), true);
  assert.equal(isValidTimeZone("Africa/Lagos"), true);
  assert.equal(isValidTimeZone("Asia/Tokyo"), true);
  assert.equal(isValidTimeZone("Invalid/Mars_City"), false);
  assert.equal(isValidTimeZone("auto"), false);
  assert.equal(isValidTimeZone(""), false);
});

test("getLocalDateKey computes accurate YYYY-MM-DD across divergent timezones", () => {
  // 2026-12-19T02:30:00Z ->
  //   UTC: 2026-12-19
  //   America/Los_Angeles (UTC-8): 2026-12-18 18:30
  //   Africa/Lagos (UTC+1): 2026-12-19 03:30
  //   Asia/Tokyo (UTC+9): 2026-12-19 11:30
  const utcInstant = Date.UTC(2026, 11, 19, 2, 30, 0);
  assert.equal(getLocalDateKey(utcInstant, "UTC"), "2026-12-19");
  assert.equal(getLocalDateKey(utcInstant, "America/Los_Angeles"), "2026-12-18");
  assert.equal(getLocalDateKey(utcInstant, "Africa/Lagos"), "2026-12-19");
  assert.equal(getLocalDateKey(utcInstant, "Asia/Tokyo"), "2026-12-19");
});

test("getNextLocalMidnightMs targets exact 00:00:00 local midnight across timezones and half-hour offsets", () => {
  // 2026-06-15 23:45:00 in America/New_York (EDT = UTC-4 -> 2026-06-16T03:45:00Z)
  const nyBeforeMidnight = Date.UTC(2026, 5, 16, 3, 45, 0);
  const nextNyMidnight = getNextLocalMidnightMs(nyBeforeMidnight, "America/New_York");
  const nyParts = getLocalTimeParts(nextNyMidnight, "America/New_York");
  assert.equal(nyParts.dateKey, "2026-06-16");
  assert.equal(nyParts.hour, 0);
  assert.equal(nyParts.minute, 0);
  assert.equal(nyParts.second, 0);
  // Exactly 15 minutes remaining
  assert.equal(getMsUntilLocalMidnight(nyBeforeMidnight, "America/New_York"), 15 * 60 * 1000);

  // Fractional offset timezone: Asia/Kolkata (+05:30)
  // 2026-06-15 23:50:00 IST -> 18:20:00 UTC
  const kolkataBeforeMidnight = Date.UTC(2026, 5, 15, 18, 20, 0);
  const nextKolkataMidnight = getNextLocalMidnightMs(kolkataBeforeMidnight, "Asia/Kolkata");
  const kolkataParts = getLocalTimeParts(nextKolkataMidnight, "Asia/Kolkata");
  assert.equal(kolkataParts.dateKey, "2026-06-16");
  assert.equal(kolkataParts.hour, 0);
  assert.equal(kolkataParts.minute, 0);
  assert.equal(getMsUntilLocalMidnight(kolkataBeforeMidnight, "Asia/Kolkata"), 10 * 60 * 1000);
});

test("hasLocalMidnightPassed locks until 23:59:59 and unlocks immediately at 00:00:00 local time", () => {
  // Completed at 23:45 in Africa/Lagos (UTC+1 -> 22:45 UTC on Dec 18)
  const completedAt = Date.UTC(2026, 11, 18, 22, 45, 0);

  // At 23:59:59 Lagos (22:59:59 UTC): still same local day (Dec 18), locked
  const oneSecBeforeMidnight = Date.UTC(2026, 11, 18, 22, 59, 59);
  assert.equal(hasLocalMidnightPassed(completedAt, oneSecBeforeMidnight, "Africa/Lagos"), false);

  // At 00:00:00 Lagos (23:00:00 UTC): new local day (Dec 19), unlocked automatically!
  const atMidnight = Date.UTC(2026, 11, 18, 23, 0, 0);
  assert.equal(hasLocalMidnightPassed(completedAt, atMidnight, "Africa/Lagos"), true);

  // Meanwhile at that exact instant (23:00 UTC), Los Angeles (UTC-8) is still Dec 18 15:00
  const completedMorningLA = Date.UTC(2026, 11, 18, 17, 0, 0); // 9:00 AM LA on Dec 18
  assert.equal(hasLocalMidnightPassed(completedMorningLA, atMidnight, "America/Los_Angeles"), false);
});

test("resolveUserTimeZone prefers explicit valid IANA zone or falls back safely", () => {
  assert.equal(resolveUserTimeZone("Europe/London"), "Europe/London");
  const fallback = resolveUserTimeZone("Not/Valid");
  assert.ok(isValidTimeZone(fallback));
});
