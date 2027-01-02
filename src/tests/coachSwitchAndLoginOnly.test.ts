import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  evaluateExistingAccountLogin,
  NO_ACCOUNT_FOUND_MESSAGE,
  type AuthGuardDeps,
} from "../server/authGuardRoutes.js";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

function makeDeps(overrides: Partial<AuthGuardDeps> = {}): AuthGuardDeps {
  return {
    verifyFirebaseIdToken: async (token) =>
      token === "valid-token"
        ? { uid: "uid-existing", email: "athlete@example.com", email_verified: true }
        : token === "admin-token"
          ? { uid: "uid-admin", email: "admin@example.com", email_verified: true }
          : null,
    getUserDoc: async (uid) =>
      uid === "uid-existing"
        ? { exists: true, data: () => ({ uid, email: "athlete@example.com" }) }
        : { exists: false, data: () => null },
    isServerAdminEmail: (email) => email === "admin@example.com",
    ...overrides,
  };
}

test("server auth guard rejects missing or malformed Bearer token with 401", async () => {
  const missing = await evaluateExistingAccountLogin({}, makeDeps());
  assert.equal(missing.status, 401);
  assert.equal(missing.body.allowed, false);

  const empty = await evaluateExistingAccountLogin({ authHeader: "Bearer   " }, makeDeps());
  assert.equal(empty.status, 401);
  assert.equal(empty.body.allowed, false);
});

test("server auth guard rejects invalid Firebase ID token with 401", async () => {
  const result = await evaluateExistingAccountLogin(
    { authHeader: "Bearer bad-token" },
    makeDeps()
  );
  assert.equal(result.status, 401);
  assert.equal(result.body.allowed, false);
  if (!result.body.allowed) {
    assert.equal(result.body.code, "INVALID_TOKEN");
  }
});

test("server auth guard blocks newly created OAuth accounts with 403 and exact message", async () => {
  const result = await evaluateExistingAccountLogin(
    { authHeader: "Bearer valid-token", isNewAuthUser: true },
    makeDeps()
  );
  assert.equal(result.status, 403);
  assert.equal(result.body.allowed, false);
  if (!result.body.allowed) {
    assert.equal(result.body.code, "ACCOUNT_NOT_FOUND");
    assert.equal(result.body.error, "No account found. Tap Get Started to join.");
    assert.equal(result.body.error, NO_ACCOUNT_FOUND_MESSAGE);
  }
});

test("server auth guard blocks Auth users without a Firestore profile doc with 403", async () => {
  const result = await evaluateExistingAccountLogin(
    { authHeader: "Bearer valid-token", isNewAuthUser: false },
    makeDeps({
      getUserDoc: async () => ({ exists: false, data: () => null }),
    })
  );
  assert.equal(result.status, 403);
  assert.equal(result.body.allowed, false);
  if (!result.body.allowed) {
    assert.equal(result.body.code, "ACCOUNT_NOT_FOUND");
    assert.equal(result.body.error, NO_ACCOUNT_FOUND_MESSAGE);
  }
});

test("server auth guard returns 503 on transient Firestore error without bypassing", async () => {
  const result = await evaluateExistingAccountLogin(
    { authHeader: "Bearer valid-token", isNewAuthUser: false },
    makeDeps({
      getUserDoc: async () => {
        throw new Error("Firestore temporarily unavailable");
      },
    })
  );
  assert.equal(result.status, 503);
  assert.equal(result.body.allowed, false);
  if (!result.body.allowed) {
    assert.equal(result.body.code, "ACCOUNT_CHECK_UNAVAILABLE");
  }
});

test("server auth guard allows existing registered user and verified admin", async () => {
  const existing = await evaluateExistingAccountLogin(
    { authHeader: "Bearer valid-token", isNewAuthUser: false },
    makeDeps()
  );
  assert.equal(existing.status, 200);
  assert.equal(existing.body.allowed, true);

  const admin = await evaluateExistingAccountLogin(
    { authHeader: "Bearer admin-token", isNewAuthUser: false },
    makeDeps({ getUserDoc: async () => ({ exists: false, data: () => null }) })
  );
  assert.equal(admin.status, 200);
  assert.equal(admin.body.allowed, true);
});

test("server.ts registers the existing-account guard route", () => {
  const serverSrc = readRepoFile("server.ts");
  assert.match(serverSrc, /registerAuthGuardRoutes\(/);
  const guardSrc = readRepoFile("src/server/authGuardRoutes.ts");
  assert.match(guardSrc, /\/api\/auth\/verify-existing-account/);
});

test("Sign In popups are Log In only and cannot create accounts", () => {
  const signInFiles = [
    "src/components/auth/AuthSlideUpSheet.tsx",
    "src/components/AuthModal.tsx",
    "src/components/AuthView.tsx",
  ];
  for (const file of signInFiles) {
    const src = readRepoFile(file);
    assert.doesNotMatch(src, /Create Account Now/i, `${file} must not contain 'Create Account Now'`);
    assert.doesNotMatch(src, />\s*Create Account\s*</i, `${file} must not render Create Account tab/button`);
    assert.doesNotMatch(src, /\bsignUpEmail\b/, `${file} must not call or import signUpEmail`);
    assert.match(src, /loginWithGoogle\(\{\s*allowCreateAccount:\s*false\s*\}\)/, `${file} Google must be login-only`);
    assert.match(src, /loginWithApple\(\{\s*allowCreateAccount:\s*false\s*\}\)/, `${file} Apple must be login-only`);
    assert.match(src, /NO_ACCOUNT_FOUND_MESSAGE/, `${file} must show exact no-account message`);
    assert.match(src, /Get Started/, `${file} must direct missing accounts to Get Started`);
  }

  const appSrc = readRepoFile("src/App.tsx");
  assert.match(appSrc, /<AuthView\s+initialMode="signin"\s*\/>/);

  const homeSrc = readRepoFile("src/components/HomeView.tsx");
  assert.match(homeSrc, /if\s*\(detail\?\.mode === "signup"\)\s*\{\s*setView\("start"\);/);
});

test("Get Started onboarding supports Email, Google, and Apple account creation", () => {
  const src = readRepoFile("src/components/onboarding/steps/StepCreateAccount.tsx");
  assert.match(src, /loginWithGoogle\(\{\s*allowCreateAccount:\s*true\s*\}\)/);
  assert.match(src, /loginWithApple\(\{\s*allowCreateAccount:\s*true\s*\}\)/);
  assert.match(src, /signUpEmail\(/);
  assert.match(src, /Continue with Google/);
  assert.match(src, /Continue with Apple/);
});

test("Today view defaults to My Plan, hides switch without coach plan, and isolates coach progress", () => {
  const workoutsSrc = readRepoFile("src/components/WorkoutsModuleView.tsx");
  assert.match(workoutsSrc, /"my_plan"/);
  assert.match(workoutsSrc, /"coach_plan"/);
  assert.match(workoutsSrc, /My Plan/);
  assert.match(workoutsSrc, /Coach Plan/);
  assert.match(workoutsSrc, /coachPlans\.length > 0/);
  assert.match(workoutsSrc, /effectivePlanMode === "coach_plan"/);
  assert.match(workoutsSrc, /AssignedAiPlanCard/);

  const cardSrc = readRepoFile("src/components/workouts/AssignedAiPlanCard.tsx");
  assert.doesNotMatch(cardSrc, /\baddActivityLog\b/, "AssignedAiPlanCard must not reference nonexistent addActivityLog");
  assert.match(cardSrc, /\blogWorkoutCompletion\b/, "AssignedAiPlanCard must log completed days toward the shared streak");
  assert.match(cardSrc, /afh_coach_plan_progress_/);
  assert.match(cardSrc, /afh_coach_selected_plan_/);
});
