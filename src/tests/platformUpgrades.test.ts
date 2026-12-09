import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { BRAND_CONTACTS } from "../constants/socialLinks";
import { resolveProgramOverridesObject } from "../data/challengeEngineDatabase";
import { CORE_PROGRAM_CATALOG } from "../services/universalSchedulingEngine";

test("BRAND_CONTACTS includes exact verified official social handles", () => {
  const byId = Object.fromEntries(BRAND_CONTACTS.socials.map((s) => [s.id, s]));

  assert.equal(byId.instagram?.handle, "@alex.fitnesshub");
  assert.match(byId.instagram?.url || "", /instagram\.com\/alex\.fitnesshub/);

  assert.equal(byId.tiktok?.handle, "@alexfitnesshub1");
  assert.match(byId.tiktok?.url || "", /tiktok\.com\/@alexfitnesshub1/);

  assert.equal(byId.facebook?.handle, "alexfitness hub");
  assert.match(byId.facebook?.url || "", /facebook\.com\/alexfitnesshub/);

  assert.equal(byId.threads?.handle, "@alex.fitnesshub");
  assert.match(byId.threads?.url || "", /threads\.net\/@alex\.fitnesshub/);

  assert.equal(byId.x?.handle, "@alexfitnesshub");
  assert.match(byId.x?.url || "", /x\.com\/alexfitnesshub/);
});

test("resolveProgramOverridesObject prioritizes gender-specific admin overrides across multi-track programs", () => {
  const multiTrackIds = ["home_180", "belly_fat_shred", "posture_vitality", "lifestyle_academy"];

  for (const id of multiTrackIds) {
    const entry = CORE_PROGRAM_CATALOG.find((p) => p.id === id);
    assert.ok(entry?.supportsTracks?.includes("men"), `${id} supports men track`);
    assert.ok(entry?.supportsTracks?.includes("women"), `${id} supports women track`);

    const mockOverrides = {
      [id]: {
        "1": { title: "Default Legacy Day 1", exercises: [{ name: "Default Squat" }] }
      },
      [`${id}_men`]: {
        "1": { title: `${id} Men Day 1`, exercises: [{ name: "Men Power Push" }] }
      },
      [`${id}_women`]: {
        "1": { title: `${id} Women Day 1`, exercises: [{ name: "Women Glute Sculpt" }] }
      }
    };

    const menResolved = resolveProgramOverridesObject(mockOverrides, id, "men", 1);
    const womenResolved = resolveProgramOverridesObject(mockOverrides, id, "women", 1);

    assert.equal(menResolved?.["1"]?.title, `${id} Men Day 1`);
    assert.equal(womenResolved?.["1"]?.title, `${id} Women Day 1`);
  }
});

test("BellyFatShredView enforces zero warm-ups policy across daily generator and guided steps", () => {
  const src = fs.readFileSync(
    path.join(process.cwd(), "src/components/BellyFatShredView.tsx"),
    "utf8"
  );
  assert.match(src, /warmup:\s*\[\]\s*as\s*string\[\]/);
  assert.match(src, /\[\s*"Core",\s*"HIIT",\s*"Strength",\s*"Finisher",\s*"Cooldown"\s*\]/);
  assert.doesNotMatch(src, /intensity = "Mobility Warm-Up"/);
  assert.doesNotMatch(src, /"Warmup"/);
});

test("Server and AdminDashboard preserve Render health check and admin athlete status/membership controls", () => {
  const serverSrc = fs.readFileSync(path.join(process.cwd(), "server.ts"), "utf8");
  const adminSrc = fs.readFileSync(path.join(process.cwd(), "src/components/AdminDashboard.tsx"), "utf8");

  assert.match(serverSrc, /\/api\/health/);
  assert.match(serverSrc, /\/api\/admin\/users\/:uid/);
  assert.match(serverSrc, /isActive/);
  assert.match(serverSrc, /isPremium/);

  assert.match(adminSrc, /Suspend Athlete|Activate/);
  assert.match(adminSrc, /Make Premium|Grant Premium|isPremium/);
});

test("Navbar removes Posture Correction Challenge menu link while keeping 90-Day challenge posture tab", () => {
  const navbarSrc = fs.readFileSync(path.join(process.cwd(), "src/components/Navbar.tsx"), "utf8");
  const p90Src = fs.readFileSync(path.join(process.cwd(), "src/components/Premium90DayChallenge.tsx"), "utf8");

  const drawerSectionMatch = navbarSrc.match(/const drawerMenuItems = \[([\s\S]*?)\];/);
  assert.ok(drawerSectionMatch, "drawerMenuItems exists in Navbar.tsx");
  const drawerSection = drawerSectionMatch[1];

  assert.doesNotMatch(drawerSection, /Posture Correction Challenge/);
  assert.doesNotMatch(drawerSection, /Spinal decompression, core bracing & structural realignment/);
  assert.doesNotMatch(drawerSection, /id:\s*"posture-vitality"/);
  assert.match(p90Src, /posture_vitality/);
});

test("Admin GIF containers use fitContainer/priority and non-blank dark loader instead of min-height 170px white flash", () => {
  const cssSrc = fs.readFileSync(path.join(process.cwd(), "src/index.css"), "utf8");
  const optImgSrc = fs.readFileSync(path.join(process.cwd(), "src/components/OptimizedImage.tsx"), "utf8");
  const unifiedSrc = fs.readFileSync(path.join(process.cwd(), "src/components/UnifiedExerciseMedia.tsx"), "utf8");

  assert.match(cssSrc, /\.exercise-media--fit\s*\{/);
  assert.match(cssSrc, /min-height:\s*0;/);
  assert.match(optImgSrc, /naturalWidth === 0/);
  assert.match(unifiedSrc, /fitContainer\?: boolean/);
  assert.match(unifiedSrc, /exercise-media--fit/);
  assert.match(unifiedSrc, /#141419/);

  const adminFiles = [
    "src/components/AdminDashboard.tsx",
    "src/components/admin/AdminWorkoutEditor.tsx",
    "src/components/admin/AdminWorkoutChallengeEngine.tsx",
    "src/components/admin/AddWorkoutModal.tsx",
    "src/components/admin/EditWorkoutDrillModal.tsx",
    "src/components/admin/ExerciseReplacementModal.tsx",
    "src/components/AdminAssetManager.tsx"
  ];

  for (const file of adminFiles) {
    const content = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    assert.match(content, /UnifiedExerciseMedia/, `${file} uses UnifiedExerciseMedia`);
    assert.match(content, /fitContainer/, `${file} enables fitContainer`);
  }
});

test("Workout challenges and programs auto-focus and scroll directly to stopped exercise or Start Workout player", () => {
  const challengeFiles = [
    "src/components/HomeWorkoutChallengeView.tsx",
    "src/components/Premium90DayChallenge.tsx",
    "src/components/BellyFatShredView.tsx",
    "src/components/WomenConfidenceProgram.tsx",
    "src/components/LifestyleFitnessAcademy.tsx",
    "src/components/DailyPlanView.tsx"
  ];

  for (const file of challengeFiles) {
    const content = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    assert.match(content, /scrollToGifPlayer/, `${file} invokes scrollToGifPlayer`);
  }

  const appCtxSrc = fs.readFileSync(path.join(process.cwd(), "src/context/AppContext.tsx"), "utf8");
  assert.match(appCtxSrc, /afh_focus_gif_player/);
});

test("Uploaded ALEXFITNESSHUB gym background is present and integrated across every public challenge and program page", () => {
  const assetPath = path.join(process.cwd(), "public/assets/aistudio/IMG_20261209_125521_871_f7e3ffd0.jpg");
  assert.ok(fs.existsSync(assetPath), "Uploaded gym image exists in public/assets/aistudio/");

  const stageSrc = fs.readFileSync(path.join(process.cwd(), "src/components/GymBackgroundStage.tsx"), "utf8");
  assert.match(stageSrc, /\/assets\/aistudio\/IMG_20261209_125521_871_f7e3ffd0\.jpg/);

  const targetPages = [
    "src/components/Premium90DayChallenge.tsx",
    "src/components/FitnessChallenges.tsx",
    "src/components/HomeWorkoutChallengeView.tsx",
    "src/components/WomenConfidenceProgram.tsx",
    "src/components/BellyFatShredView.tsx",
    "src/components/LifestyleFitnessAcademy.tsx",
    "src/components/DailyPlanView.tsx",
    "src/components/WorkoutLibrary.tsx",
    "src/components/WorkoutVideos.tsx",
    "src/components/PageHero.tsx",
    "src/components/HomeView.tsx",
    "src/components/PricingView.tsx"
  ];

  for (const file of targetPages) {
    const src = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    assert.match(src, /GymBackgroundStage/, `${file} imports GymBackgroundStage`);
    assert.match(src, /GymPageBackdrop|GymHeroBackdrop|GYM_BACKGROUND_IMAGE_URL/, `${file} renders brand gym backdrop`);
  }
});

test("PricingView triggers direct one-click SELECT PLAN Paystack checkout without 2-step Billing Summary", () => {
  const pricingSrc = fs.readFileSync(path.join(process.cwd(), "src/components/PricingView.tsx"), "utf8");

  const selectPlanMatches = pricingSrc.match(/<span>SELECT PLAN<\/span>/g) || [];
  assert.equal(selectPlanMatches.length, 3, "All 3 membership tier cards expose a direct SELECT PLAN CTA");

  assert.match(pricingSrc, /handleInitiatePayment\("monthly", 1\)/);
  assert.match(pricingSrc, /handleInitiatePayment\("multi", selectedMonths\)/);
  assert.match(pricingSrc, /handleInitiatePayment\("yearly"\)/);

  assert.doesNotMatch(pricingSrc, /Billing Summary/);
  assert.doesNotMatch(pricingSrc, /ACTIVATE PREMIUM ACCESS NOW/);
});

test("Firebase Storage rules and server /api/media/upload enforce default-deny, admin catalog writes, and user authentication", () => {
  const storageRules = fs.readFileSync(path.join(process.cwd(), "storage.rules"), "utf8");
  assert.match(storageRules, /allow read, write: if false;/);
  assert.match(storageRules, /match \/exercises\/\{allPaths=\*\*\}/);
  assert.match(storageRules, /match \/exercise_media\/\{allPaths=\*\*\}/);
  assert.match(storageRules, /match \/users\/\{userId\}\/\{allPaths=\*\*\}/);
  assert.match(storageRules, /allow create, update: if isAdmin\(\)/);

  const serverSrc = fs.readFileSync(path.join(process.cwd(), "server.ts"), "utf8");
  const uploadSection = serverSrc.slice(
    serverSrc.indexOf('app.post("/api/media/upload"'),
    serverSrc.indexOf('app.post("/api/exercises/save-custom-media"')
  );
  assert.match(uploadSection, /verifyFirebaseIdToken/);
  assert.match(uploadSection, /isServerAdminEmail/);
});


