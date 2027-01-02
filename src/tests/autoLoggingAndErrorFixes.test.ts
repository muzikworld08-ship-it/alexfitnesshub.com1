import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  autoLogProgramActivity,
  buildAutoActivityDocId,
  buildAutoActivityKey,
  clearAutoActivityMemoryCacheForTests,
  isScheduledDateArrived,
} from "../utils/autoActivityLogger";

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), "utf8");

test("autoLogProgramActivity logs workout, cardio, and rest days once and blocks duplicates", () => {
  clearAutoActivityMemoryCacheForTests();
  const contextWrites: string[] = [];

  const restFirst = autoLogProgramActivity({
    userId: "user_1",
    programId: "immortal_90",
    programName: "Immortal 90",
    activityType: "rest",
    dayNumber: 4,
    dateKey: "2027-01-02",
    timeZone: "UTC",
    onLogToAppContext: (rec) => {
      contextWrites.push(rec.docId);
    },
  });
  const restSecond = autoLogProgramActivity({
    userId: "user_1",
    programId: "immortal_90",
    programName: "Immortal 90",
    activityType: "rest",
    dayNumber: 4,
    dateKey: "2027-01-02",
    timeZone: "UTC",
    onLogToAppContext: (rec) => {
      contextWrites.push(rec.docId);
    },
  });

  assert.equal(restFirst.logged, true);
  assert.equal(restFirst.duplicate, false);
  assert.equal(restSecond.logged, false);
  assert.equal(restSecond.duplicate, true);
  assert.equal(restFirst.key, restSecond.key);
  assert.equal(restFirst.docId, restSecond.docId);
  assert.equal(contextWrites.length, 1);

  const cardioFirst = autoLogProgramActivity({
    userId: "user_1",
    programId: "immortal_90",
    programName: "Immortal 90",
    activityType: "cardio",
    dayNumber: 5,
    dateKey: "2027-01-02",
    timeZone: "UTC",
    durationMinutes: 20,
    caloriesBurned: 180,
  });
  const cardioSecond = autoLogProgramActivity({
    userId: "user_1",
    programId: "immortal_90",
    programName: "Immortal 90",
    activityType: "cardio",
    dayNumber: 5,
    dateKey: "2027-01-02",
    timeZone: "UTC",
    durationMinutes: 20,
    caloriesBurned: 180,
  });
  assert.equal(cardioFirst.logged, true);
  assert.equal(cardioSecond.duplicate, true);

  const workoutFirst = autoLogProgramActivity({
    userId: "user_1",
    programId: "immortal_90",
    programName: "Immortal 90",
    activityType: "workout",
    dayNumber: 6,
    dateKey: "2027-01-02",
    timeZone: "UTC",
  });
  const workoutSecond = autoLogProgramActivity({
    userId: "user_1",
    programId: "immortal_90",
    programName: "Immortal 90",
    activityType: "workout",
    dayNumber: 6,
    dateKey: "2027-01-02",
    timeZone: "UTC",
  });
  assert.equal(workoutFirst.logged, true);
  assert.equal(workoutSecond.duplicate, true);
});

test("deterministic auto-activity keys and Firestore doc IDs are sanitized and stable", () => {
  const key = buildAutoActivityKey({
    userId: "uid/with spaces",
    programId: "Custom Plan #1",
    activityType: "cardio",
    dayNumber: 3,
    dateKey: "2027-01-02",
  });
  const docId = buildAutoActivityDocId({
    userId: "uid/with spaces",
    programId: "Custom Plan #1",
    activityType: "cardio",
    dayNumber: 3,
    dateKey: "2027-01-02",
  });
  assert.match(key, /^uid_with_spaces::custom_plan_1::cardio::day_3::2027-01-02$/);
  assert.match(docId, /^[a-z0-9_-]+$/);
  assert.doesNotMatch(docId, /[\/\s]/);
});

test("isScheduledDateArrived blocks future dates and allows today/past dates", () => {
  assert.equal(isScheduledDateArrived("2020-01-01", "UTC"), true);
  assert.equal(isScheduledDateArrived("2099-12-31", "UTC"), false);
  assert.equal(isScheduledDateArrived(undefined, "UTC"), true);
});

test("RestDayCard, CardioDayCard, ProgramCooldownWaitingScreen, and AppContext wire auto-logging and next workout prep", () => {
  const restCard = read("src/components/RestDayCard.tsx");
  const cardioCard = read("src/components/CardioDayCard.tsx");
  const cooldown = read("src/components/ProgramCooldownWaitingScreen.tsx");
  const workoutsView = read("src/components/WorkoutsModuleView.tsx");
  const appCtx = read("src/context/AppContext.tsx");
  const adminSchedule = read("src/components/admin/AdminMemberScheduleManager.tsx");
  const adminEngine = read("src/components/admin/AdminWorkoutChallengeEngine.tsx");

  assert.match(restCard, /autoLogProgramActivity/);
  assert.match(restCard, /isScheduledDateArrived/);
  assert.match(restCard, /disableAutoLog/);
  assert.match(restCard, /Rest Day Logged Automatically/);
  assert.doesNotMatch(restCard, /Log Recovery Day/);
  assert.match(adminSchedule, /disableAutoLog=\{true\}/);
  assert.match(adminEngine, /disableAutoLog=\{true\}/);

  assert.match(cardioCard, /cardio-countdown-display/);
  assert.match(cardioCard, /autoLogProgramActivity/);
  assert.match(cardioCard, /prepareNextProgramWorkout/);
  assert.match(cardioCard, /dispatchNextWorkoutPrepared/);

  assert.match(cooldown, /autoLogProgramActivity/);
  assert.match(cooldown, /prepareNextProgramWorkout/);
  assert.match(cooldown, /dispatchNextWorkoutPrepared/);

  assert.match(workoutsView, /NEXT_WORKOUT_READY_EVENT/);
  assert.match(appCtx, /prepareNextProgramWorkout/);
});

test("root-cause fixes for Something went wrong crashes are in place", () => {
  const appScreen = read("src/components/AppScreen.tsx");
  const sw = read("public/service-worker.js");
  const socialCard = read("src/components/social/SocialPostCard.tsx");
  const userModal = read("src/components/social/UserSocialProfileModal.tsx");
  const cardioDetail = read("src/components/cardio/CardioActivityDetailModal.tsx");
  const cardioShare = read("src/components/cardio/CardioShareModal.tsx");
  const profileView = read("src/components/ProfileView.tsx");
  const checkInModal = read("src/components/PostWorkoutCheckInModal.tsx");

  assert.match(appScreen, /React\.forwardRef/);
  assert.match(sw, /const CACHE_VERSION = "v12";/);
  assert.match(sw, /ais-dev-/);
  assert.match(socialCard, /toDate\?:/);
  assert.match(socialCard, /Number\.isFinite\(distKm\)/);
  assert.match(userModal, /Number\.isFinite\(Number\(post\.cardioMeta\.distanceKm\)\)/);
  assert.match(cardioDetail, /Number\.isFinite\(Number\(activity\.distanceKm\)\)/);
  assert.match(cardioShare, /safeDistanceKm/);
  assert.match(profileView, /typeof user\.subscriptionPlan === "string"/);
  assert.match(checkInModal, /Number\.isFinite\(effectiveUnlockMs\)/);
});

test("loadActivityRoutePoints guards route_chunks queries against unauthenticated and local-only reads", () => {
  const cardioService = read("src/services/cardioService.ts");
  const cardioView = read("src/components/CardioView.tsx");
  const cardioDetail = read("src/components/cardio/CardioActivityDetailModal.tsx");

  const fnStart = cardioService.indexOf("export async function loadActivityRoutePoints");
  assert.ok(fnStart >= 0, "loadActivityRoutePoints must exist");
  const fnSlice = cardioService.slice(fnStart, fnStart + 1800);

  assert.match(fnSlice, /options\?\.skipRemote/);
  assert.match(fnSlice, /isMockFirebase/);
  assert.match(fnSlice, /const verifiedUid = getVerifiedFirebaseUid\(\)/);
  assert.match(fnSlice, /if \(!verifiedUid\)[\s\S]*?return local;/);
  assert.match(fnSlice, /code === "permission-denied"/);

  assert.match(cardioView, /\[activeTab, selectedMapActivityId, activities, user\?\.uid\]/);
  assert.match(cardioView, /loadActivityRoutePoints\(candidate\.id, \{ skipRemote \}\)/);
  assert.match(cardioView, /loadActivityRoutePoints\(act\.id, \{ skipRemote \}\)/);
  assert.match(cardioDetail, /loadActivityRoutePoints\(activity\.id, \{ skipRemote \}\)/);
});
