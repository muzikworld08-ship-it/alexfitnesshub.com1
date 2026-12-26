import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function readFile(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

test("firestore.rules hardens isAdmin(), puts default-deny first, and grants full verified admin access", () => {
  const rules = readFile("firestore.rules");

  // Must not contain the broken placeholder `function isAdmin() { return isSignedIn(); }`
  assert.equal(
    /function\s+isAdmin\s*\(\)\s*\{\s*return\s+isSignedIn\s*\(\)\s*;\s*\}/.test(rules),
    false,
    "isAdmin() must never fall back to isSignedIn()"
  );

  // Global default-deny must appear before any collection match block
  const defaultDenyIdx = rules.indexOf("match /{document=**} {\n      allow read, write: if false;\n    }");
  const firstCollectionMatchIdx = rules.indexOf("match /admins/{adminId}");
  assert.ok(defaultDenyIdx > 0, "Global default-deny rule must exist");
  assert.ok(firstCollectionMatchIdx > defaultDenyIdx, "Global default-deny must precede collection rules");

  // Verified admins have full read/write access across all collections (never open to non-admins)
  assert.equal(
    /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+isAdmin\(\)\s*;\s*\}/.test(rules),
    true,
    "Verified isAdmin() catch-all rule must exist for full admin Firestore access"
  );

  // Must verify email_verified == true inside hasVerifiedEmail() and isVerifiedAdminEmail()
  assert.match(rules, /function\s+hasVerifiedEmail\s*\(\)/);
  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rules, /function\s+isVerifiedAdminEmail\s*\(\)/);
  assert.match(rules, /exists\(\/databases\/\$\(database\)\/documents\/admins\/\$\(request\.auth\.uid\)\)/);
  assert.match(rules, /get\(\/databases\/\$\(database\)\/documents\/users\/\$\(request\.auth\.uid\)\)\.data\.role\s*==\s*'admin'/);

  // Non-admins cannot self-elevate role on users/{userId}
  assert.match(rules, /!\('role' in request\.resource\.data\) \|\| request\.resource\.data\.role == 'user'/);

  // Key collections for uploading workouts, creating challenges, and editing workout drills must be present
  const requiredMatches = [
    "match /admins/{adminId}",
    "match /exercises/{exerciseId}",
    "match /generated_exercises/{exerciseId}",
    "match /exercise_media/{mediaId}",
    "match /programs/{programId}",
    "match /schedules/{scheduleId}",
    "match /program_schedules/{programId}",
    "match /challenge_programs/{programId}",
    "match /levels/{levelId}",
    "match /days/{dayId}",
    "match /challenges/{challengeId}",
  ];
  for (const m of requiredMatches) {
    assert.ok(rules.includes(m), `Missing required rules block: ${m}`);
  }

  // Only one isValidId function definition in root scope
  const validIdDefs = rules.match(/function\s+isValidId\s*\(/g) || [];
  assert.equal(validIdDefs.length, 1, "isValidId must be defined exactly once");
});

test("server.ts requireAdmin rejects unauthenticated/non-admin requests and removes admin_override", () => {
  const serverSrc = readFile("server.ts");
  assert.equal(
    serverSrc.includes("admin_override"),
    false,
    "Insecure unauthenticated admin_override must be removed from server.ts"
  );

  const fnStart = serverSrc.indexOf("async function requireAdmin(");
  assert.ok(fnStart > 0);
  const fnSlice = serverSrc.slice(fnStart, fnStart + 1800);
  assert.match(fnSlice, /res\.status\(401\)/);
  assert.match(fnSlice, /res\.status\(403\)/);
  assert.match(fnSlice, /req\.authToken\s*=\s*token/);
  assert.match(fnSlice, /isServerAdminEmail/);
  assert.match(fnSlice, /getServerFirestoreDoc\("admins"/);
});

test("AppContext.tsx syncs admins/{uid} on verified admin login and blocks unauthenticated admin cache restore", () => {
  const appCtx = readFile("src/context/AppContext.tsx");
  assert.match(appCtx, /doc\(db,\s*"admins",\s*uid\)/);
  assert.match(appCtx, /doc\(db,\s*"admins",\s*firebaseUser\.uid\)/);
  assert.match(appCtx, /isCachedAdmin/);
});

test("firebase-blueprint.json includes admin, challenge, drill, and notification collections", () => {
  const bp = JSON.parse(readFile("firebase-blueprint.json"));
  assert.ok(bp.entities && bp.firestore);
  const expectedCollections = [
    "admins/{adminId}",
    "exercises/{exerciseId}",
    "programs/{programId}",
    "programs/{programId}/schedules/{scheduleId}",
    "program_schedules/{programId}",
    "challenge_programs/{programId}",
    "challenge_programs/{programId}/levels/{levelId}",
    "challenge_programs/{programId}/levels/{levelId}/days/{dayId}",
    "challenges/{challengeId}",
    "user_notification_settings/{userId}",
    "user_device_tokens/{tokenHash}",
    "notification_history/{notifId}",
  ];
  for (const col of expectedCollections) {
    assert.ok(bp.firestore[col], `firebase-blueprint.json missing collection: ${col}`);
  }
});
