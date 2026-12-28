import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("System Repair & Feed Separation Verification", () => {
  it("HomeView renders only SocialFeedView for signed-in users without plan/checklist cards", () => {
    const src = read("src/components/HomeView.tsx");
    assert.match(src, /if\s*\(user\)\s*\{\s*return\s*<SocialFeedView\s+setView=\{setView\}\s*\/>;\s*\}/);
    assert.doesNotMatch(src, /HomeMatchedPlanCard/);
    assert.doesNotMatch(src, /HomeDailyCheckCard/);
    assert.doesNotMatch(src, /MorningWorkoutBanner/);
  });

  it("WorkoutsModuleView hosts HomeDailyCheckCard", () => {
    const src = read("src/components/WorkoutsModuleView.tsx");
    assert.match(src, /HomeDailyCheckCard/);
  });

  it("SocialPostCard supports double-tap like, repost, cardio stats, and always-visible mobile Follow button", () => {
    const src = read("src/components/social/SocialPostCard.tsx");
    assert.match(src, /triggerDoubleTapLike/);
    assert.match(src, /heartBurst/);
    assert.match(src, /onRepostPost/);
    assert.match(src, /Repeat2/);
    assert.match(src, /post\.cardioMeta/);
    assert.doesNotMatch(src, /hidden min-\[380px\]:inline-flex/);
  });

  it("communityService merges public cardio activities, supports reposts, and has authenticated upload fallback", () => {
    const src = read("src/services/communityService.ts");
    assert.match(src, /loadPublicCardioFeed/);
    assert.match(src, /export async function repostCommunityPost/);
    assert.match(src, /uploadCommunityMediaViaBackendFallback/);
    assert.match(src, /folder:\s*"posts"/);
    assert.match(src, /fileData:\s*dataUrl/);
  });

  it("firestore.rules allows onboardingStep up to 25, auto-approved AI plans, repostsCount, and TheMealDB recipe fields", () => {
    const rules = read("firestore.rules");
    assert.match(rules, /onboardingStep <= 25/);
    assert.doesNotMatch(rules, /onboardingStep <= 5/);
    assert.match(rules, /'repostsCount'/);
    assert.match(rules, /'externalId'/);
    assert.match(rules, /'featured'/);
    assert.match(rules, /'sourceUrl'/);
    // Ensure owner cannot self-assign admin role
    assert.match(rules, /request\.resource\.data\.role == 'user'/);
    // Ensure default-deny or admin-only fallback exists
    assert.match(rules, /allow read, write: if isAdmin\(\);/);
  });

  it("storage.rules uses case-insensitive MIME matching and covers posts/{userId}/{allPaths=**}", () => {
    const rules = read("storage.rules");
    assert.match(rules, /contentType\.lower\(\)\.matches/);
    assert.match(rules, /match \/posts\/\{userId\}\/\{allPaths=\*\*\}/);
    assert.match(rules, /allow read, write: if false;/);
  });

  it("AppContext preserves verified Firestore role=admin and admins/{uid} without trusting unverified localStorage", () => {
    const src = read("src/context/AppContext.tsx");
    assert.match(src, /verifiedDbAdminUidRef/);
    assert.match(src, /getDoc\(doc\(db, "admins", firebaseUser\.uid\)\)/);
    assert.match(src, /verifiedDbAdminUidRef\.current = null;/);
  });

  it("server.ts configures Groq as primary for AI week generation with deterministic fallback and auto-approval", () => {
    const src = read("server.ts");
    assert.match(src, /isGroqConfigured\(\)/);
    assert.match(src, /PRIMARY: Groq AI/);
    assert.match(src, /SECONDARY FALLBACK: Gemini/);
    assert.match(src, /verified-pool-assembler/);
    assert.match(src, /status:\s*"approved"/);
    assert.match(src, /published:\s*true/);
    assert.doesNotMatch(src, /const requiresReview = Boolean\(aiConfig\?\.requireAdminReview === true \|\| userInjuries\.length > 0\)/);
  });

  it("server.ts handles Day 1 fallback and /api/media/upload posts folder scoped to decodedUser.uid", () => {
    const src = read("server.ts");
    assert.match(src, /programs\/\$\{safeProg\}\/schedules/);
    assert.match(src, /program_schedules/);
    assert.match(src, /Day 1: Starter Mobility & Full Body/);
    assert.match(src, /posts\/\$\{decodedUser\.uid\}\/\$\{safePostId\}\/\$\{postMediaSubfolder\}/);
    assert.match(src, /"audio\/webm"/);
  });

  it("TheMealDB defaults to public v1 key '1' and AdminNutritionCatalogManager includes TheMealDB import and featured toggle", () => {
    const mealDb = read("src/server/mealDbRoutes.ts");
    assert.match(mealDb, /process\.env\.THEMEALDB_API_KEY \|\| "1"/);
    const admin = read("src/components/admin/AdminNutritionCatalogManager.tsx");
    assert.match(admin, /AdminMealDbImportPanel/);
    assert.match(admin, /TheMealDB Import/);
    assert.match(admin, /handleToggleRecipeFeatured/);
    const importer = read("src/components/admin/AdminMealDbImportPanel.tsx");
    assert.match(importer, /importedExternalIds\.has\(externalId\)/);
    assert.match(importer, /calories:\s*0/);
  });

  it("aiChallengeService auto-approves generated plans instead of blocking on injuries", () => {
    const src = read("src/services/aiChallengeService.ts");
    assert.match(src, /Auto-approve generated workouts immediately/);
    assert.doesNotMatch(src, /if \(hasInjuries \|\| options\?\.previousStatus === "rejected"\)/);
  });
});
