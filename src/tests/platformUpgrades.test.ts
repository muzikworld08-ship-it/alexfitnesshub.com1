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

  const drawerSectionMatch = navbarSrc.match(/const drawerMenuItems:\s*DrawerMenuItem\[\]\s*=\s*useMemo\(\(\)\s*=>\s*\[([\s\S]*?)\],\s*\[isAdmin\]\);/);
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

test("GymBackgroundStage uses -z-10 behind App isolate root and never paints over SequentialWorkoutPlayer", () => {
  const brandingSrc = fs.readFileSync(path.join(process.cwd(), "src/constants/branding.ts"), "utf8");
  const stageSrc = fs.readFileSync(path.join(process.cwd(), "src/components/GymBackgroundStage.tsx"), "utf8");
  const appSrc = fs.readFileSync(path.join(process.cwd(), "src/App.tsx"), "utf8");
  const playerSrc = fs.readFileSync(path.join(process.cwd(), "src/components/SequentialWorkoutPlayer.tsx"), "utf8");
  const themeSrc = fs.readFileSync(path.join(process.cwd(), "src/utils/themeManager.ts"), "utf8");

  assert.match(brandingSrc, /OFFICIAL_LOGO_URL\s*=\s*"\/icon-192\.png"/);
  assert.match(brandingSrc, /IMG_20261209_125521_871_f7e3ffd0\.jpg/);
  assert.match(brandingSrc, /OFFICIAL_GYM_LANDSCAPE_FALLBACK_URL/);

  assert.match(stageSrc, /OFFICIAL_GYM_BG_URL/);
  assert.match(stageSrc, /OFFICIAL_GYM_LANDSCAPE_FALLBACK_URL/);
  assert.match(stageSrc, /tone\?: "adaptive" \| "obsidian"/);
  assert.match(stageSrc, /fixed inset-0 -z-10 pointer-events-none/);
  assert.doesNotMatch(stageSrc, /fixed inset-0 z-0/);

  assert.match(appSrc, /relative isolate min-h-screen/);
  assert.match(appSrc, /<AppLoader/);
  assert.match(playerSrc, /relative z-10[^\n]*dark:bg-neutral-950/);
  assert.match(themeSrc, /return "dark"/);

  const integratedViews = [
    "src/components/PageHero.tsx",
    "src/components/Premium90DayChallenge.tsx",
    "src/components/HomeWorkoutChallengeView.tsx",
    "src/components/WomenConfidenceProgram.tsx",
    "src/components/BellyFatShredView.tsx",
    "src/components/LifestyleFitnessAcademy.tsx",
    "src/components/DailyPlanView.tsx",
    "src/components/WorkoutLibrary.tsx",
    "src/components/WorkoutVideos.tsx",
    "src/components/HomeView.tsx",
    "src/components/PricingView.tsx"
  ];
  for (const file of integratedViews) {
    const content = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    assert.match(content, /Gym(Page|Hero)Backdrop/, `${file} integrates GymBackgroundStage`);
  }
});

test("TestimonialPopup anchors below header Navbar and above mobile bottom dock without z-9999 overlap", () => {
  const popupSrc = fs.readFileSync(path.join(process.cwd(), "src/components/TestimonialPopup.tsx"), "utf8");
  const playerSrc = fs.readFileSync(path.join(process.cwd(), "src/components/SequentialWorkoutPlayer.tsx"), "utf8");

  assert.doesNotMatch(popupSrc, /"top-5 /);
  assert.doesNotMatch(popupSrc, /"bottom-5 /);
  assert.doesNotMatch(popupSrc, /z-\[9999\]/);
  assert.match(popupSrc, /top-\[calc\(var\(--afh-header-h/);
  assert.match(popupSrc, /WORKOUT_FOCUS_EVENT/);
  assert.match(popupSrc, /bottom-24/);
  assert.match(popupSrc, /fixed z-30/);
  assert.match(playerSrc, /setWorkoutFocusActive/);
});

test("PricingView supports one-click SELECT PLAN Paystack checkout per tier card and storage rules/media endpoint are hardened", () => {
  const pricingSrc = fs.readFileSync(path.join(process.cwd(), "src/components/PricingView.tsx"), "utf8");
  const storageRules = fs.readFileSync(path.join(process.cwd(), "storage.rules"), "utf8");
  const serverSrc = fs.readFileSync(path.join(process.cwd(), "server.ts"), "utf8");

  assert.match(pricingSrc, /SELECT PLAN/);
  assert.match(pricingSrc, /handleInitiatePayment\("monthly", 1\)/);
  assert.match(pricingSrc, /handleInitiatePayment\("multi", selectedMonths\)/);
  assert.match(pricingSrc, /handleInitiatePayment\("yearly"\)/);

  assert.match(storageRules, /service firebase\.storage/);
  assert.match(storageRules, /allow read, write: if false;/);
  assert.match(storageRules, /isValidImageOrVideoPayload/);

  assert.match(serverSrc, /ALLOWED_MEDIA_MIME_TYPES/);
  assert.match(serverSrc, /MAX_MEDIA_UPLOAD_BYTES/);
  assert.match(serverSrc, /verifyFirebaseIdToken\(reqToken\)/);
});

test("SettingsView centralizes App Appearance and Workout Notifications and removes PersistentDashboardTabs from other pages", () => {
  const routesSrc = fs.readFileSync(path.join(process.cwd(), "src/constants/routes.ts"), "utf8");
  const appSrc = fs.readFileSync(path.join(process.cwd(), "src/App.tsx"), "utf8");
  const settingsSrc = fs.readFileSync(path.join(process.cwd(), "src/components/SettingsView.tsx"), "utf8");
  const navbarSrc = fs.readFileSync(path.join(process.cwd(), "src/components/Navbar.tsx"), "utf8");
  const dashSrc = fs.readFileSync(path.join(process.cwd(), "src/components/DashboardView.tsx"), "utf8");
  const dailySrc = fs.readFileSync(path.join(process.cwd(), "src/components/DailyPlanView.tsx"), "utf8");
  const p90Src = fs.readFileSync(path.join(process.cwd(), "src/components/Premium90DayChallenge.tsx"), "utf8");

  assert.match(routesSrc, /"\/settings":\s*"settings"/);
  assert.match(appSrc, /SettingsView/);

  assert.match(settingsSrc, /<ThemeModeSelector\b/);
  assert.match(settingsSrc, /<WorkoutReminderCard\b/);
  assert.match(settingsSrc, /Gym(Page|Hero)Backdrop/);

  assert.doesNotMatch(navbarSrc, /ThemeModeSelector/);
  assert.doesNotMatch(navbarSrc, /WorkoutReminderModal/);
  assert.match(navbarSrc, /id:\s*"settings"/);

  assert.doesNotMatch(dashSrc, /ThemeModeSelector/);
  assert.doesNotMatch(dashSrc, /PersistentDashboardTabs/);
  assert.doesNotMatch(dailySrc, /WorkoutReminderCard/);
  assert.doesNotMatch(dailySrc, /PersistentDashboardTabs/);
  assert.doesNotMatch(p90Src, /PersistentDashboardTabs/);
});

test("Firestore routine saves sanitize values, compact schedules, await verified auth, and preserve remove-drill results", () => {
  const firebaseSrc = fs.readFileSync(path.join(process.cwd(), "src/lib/firebase.ts"), "utf8");
  const serverSrc = fs.readFileSync(path.join(process.cwd(), "server.ts"), "utf8");
  const engineSrc = fs.readFileSync(path.join(process.cwd(), "src/components/admin/AdminWorkoutChallengeEngine.tsx"), "utf8");

  assert.match(firebaseSrc, /safeFirestoreSetDocWithResult/);
  assert.match(firebaseSrc, /waitForVerifiedFirebaseUid/);

  assert.match(serverSrc, /sanitizeFirestoreValue/);
  assert.match(serverSrc, /compactProgramScheduleForFirestore/);

  assert.match(engineSrc, /compactScheduleForClientFirestore/);
  assert.match(engineSrc, /safeFirestoreSetDocWithResult/);
});

test("MobileBottomNav and Navbar enforce 5-tab dock without center FAB and categorized searchable drawer with admin gate", () => {
  const bottomNavSrc = fs.readFileSync(path.join(process.cwd(), "src/components/MobileBottomNav.tsx"), "utf8");
  const navbarSrc = fs.readFileSync(path.join(process.cwd(), "src/components/Navbar.tsx"), "utf8");

  assert.match(bottomNavSrc, /grid-cols-5/);
  assert.match(bottomNavSrc, /Home/);
  assert.match(bottomNavSrc, /Workouts/);
  assert.match(bottomNavSrc, /Progress/);
  assert.match(bottomNavSrc, /Challenges/);
  assert.match(bottomNavSrc, /Profile/);
  assert.match(bottomNavSrc, /isQuickSheetOpen:\s*false/);
  assert.doesNotMatch(bottomNavSrc, /QuickActionModal|floatingAction|\brounded-full[^\n]*-top-/);

  assert.match(navbarSrc, /DRAWER_CATEGORIES/);
  assert.match(navbarSrc, /setMenuSearch/);
  assert.match(navbarSrc, /filteredItems/);
  assert.match(navbarSrc, /\.\.\.\(isAdmin/);
});

test("App and routes register /cardio and /profile with GymPageBackdrop integration", () => {
  const routesSrc = fs.readFileSync(path.join(process.cwd(), "src/constants/routes.ts"), "utf8");
  const appSrc = fs.readFileSync(path.join(process.cwd(), "src/App.tsx"), "utf8");
  const cardioSrc = fs.readFileSync(path.join(process.cwd(), "src/components/CardioView.tsx"), "utf8");
  const profileSrc = fs.readFileSync(path.join(process.cwd(), "src/components/ProfileView.tsx"), "utf8");

  assert.match(routesSrc, /cardio:\s*"\/cardio"/);
  assert.match(routesSrc, /profile:\s*"\/profile"/);
  assert.match(routesSrc, /"\/cardio":\s*"cardio"/);
  assert.match(routesSrc, /"\/profile":\s*"profile"/);

  assert.match(appSrc, /currentView === "cardio"/);
  assert.match(appSrc, /<CardioView/);
  assert.match(appSrc, /\["profile",\s*"account"\]\.includes\(currentView\)/);
  assert.match(appSrc, /<ProfileView/);

  assert.match(cardioSrc, /GymPageBackdrop/);
  assert.match(profileSrc, /GymPageBackdrop/);
});

test("SequentialWorkoutPlayer collapses secondary accordions on drill change and supports Fullscreen Focus Mode", () => {
  const playerSrc = fs.readFileSync(path.join(process.cwd(), "src/components/SequentialWorkoutPlayer.tsx"), "utf8");

  assert.match(playerSrc, /resetAccordionPanels/);
  assert.match(playerSrc, /setShowEquipmentPanel\(false\)/);
  assert.match(playerSrc, /setShowModificationsPanel\(false\)/);
  assert.match(playerSrc, /setShowExtraInfoPanel\(false\)/);
  assert.match(playerSrc, /Equipment/);
  assert.match(playerSrc, /Exercise Modifications/);
  assert.match(playerSrc, /Additional Coaching Information/);
  assert.match(playerSrc, /isFullscreenFocus/);
  assert.match(playerSrc, /setIsFullscreenFocus/);
});

test("ProgressTrackerView implements 8 real-data sections with zero hardcoded cardio_1 or meal_1 sample records", () => {
  const trackerSrc = fs.readFileSync(path.join(process.cwd(), "src/components/ProgressTrackerView.tsx"), "utf8");

  const expectedSections = [
    "overview",
    "activity",
    "streaks",
    "workouts",
    "cardio",
    "calendar",
    "measurements",
    "reports"
  ];
  for (const id of expectedSections) {
    assert.match(trackerSrc, new RegExp(`id:\\s*"${id}"`), `SECTION_TABS includes ${id}`);
  }

  assert.doesNotMatch(trackerSrc, /cardio_1/);
  assert.doesNotMatch(trackerSrc, /meal_1/);
});

test("Challenges Hub enforces 5 official square assets, horizontal matte-black/crimson rows, single bottom-nav Trophy entry, and isolated hero banners", () => {
  const catalogSrc = fs.readFileSync(path.join(process.cwd(), "src/constants/programCatalog.ts"), "utf8");
  const hubSrc = fs.readFileSync(path.join(process.cwd(), "src/components/ChallengesHubView.tsx"), "utf8");
  const thumbSrc = fs.readFileSync(path.join(process.cwd(), "src/components/ProgramThumbnailImage.tsx"), "utf8");
  const heroSrc = fs.readFileSync(path.join(process.cwd(), "src/components/ProgramHeroBanner.tsx"), "utf8");
  const bottomNavSrc = fs.readFileSync(path.join(process.cwd(), "src/components/MobileBottomNav.tsx"), "utf8");
  const navbarSrc = fs.readFileSync(path.join(process.cwd(), "src/components/Navbar.tsx"), "utf8");
  const homeSrc = fs.readFileSync(path.join(process.cwd(), "src/components/HomeView.tsx"), "utf8");
  const adminSrc = fs.readFileSync(path.join(process.cwd(), "src/components/AdminDashboard.tsx"), "utf8");
  const adminProgSrc = fs.readFileSync(path.join(process.cwd(), "src/components/admin/AdminProgramManager.tsx"), "utf8");
  const storageRules = fs.readFileSync(path.join(process.cwd(), "storage.rules"), "utf8");
  const firestoreRules = fs.readFileSync(path.join(process.cwd(), "firestore.rules"), "utf8");

  const expectedAssetFiles = [
    "immortal-90-day.jpg",
    "home-workout-180-day.jpg",
    "women-confidence.jpg",
    "belly-fat-shred.jpg",
    "programs-academy.jpg"
  ];
  for (const filename of expectedAssetFiles) {
    assert.ok(
      fs.existsSync(path.join(process.cwd(), "public/assets/programs", filename)),
      `Program asset ${filename} exists in public/assets/programs/`
    );
    assert.match(catalogSrc, new RegExp(`/assets/programs/${filename.replace(".", "\\.")}`));
  }

  assert.match(thumbSrc, /aspect-square/);
  assert.match(hubSrc, /flex-row/);
  assert.match(hubSrc, /#0A0A0A/);
  assert.match(hubSrc, /#E10600/);
  assert.match(hubSrc, /ChallengeListSkeleton/);

  assert.match(heroSrc, /Back to Challenges/);
  assert.match(heroSrc, /onPrimaryCta/);
  assert.match(heroSrc, /bg-gradient-to-t/);

  assert.match(bottomNavSrc, /#E10600/);
  assert.match(bottomNavSrc, /env\(safe-area-inset-bottom/);
  assert.match(bottomNavSrc, /Trophy/);

  assert.doesNotMatch(navbarSrc, /id:\s*"training-programs"/);
  assert.doesNotMatch(homeSrc, /academy-promo-advert|immortal-challenge-promo-advert/);

  assert.match(adminSrc, /AdminProgramManager/);
  assert.match(adminProgSrc, /cropSquareImageBlob/);
  assert.match(adminProgSrc, /uploadBytesResumable/);

  assert.match(storageRules, /match \/programs\/\{allPaths=\*\*\}/);
  assert.match(firestoreRules, /match \/programs\/\{programId\}/);

  const programViews = [
    "src/components/Premium90DayChallenge.tsx",
    "src/components/HomeWorkoutChallengeView.tsx",
    "src/components/WomenConfidenceProgram.tsx",
    "src/components/BellyFatShredView.tsx",
    "src/components/LifestyleFitnessAcademy.tsx",
    "src/components/CustomProgramDetailView.tsx"
  ];
  for (const file of programViews) {
    const content = fs.readFileSync(path.join(process.cwd(), file), "utf8");
    assert.match(content, /ProgramHeroBanner/, `${file} integrates ProgramHeroBanner`);
    assert.match(content, /setView\("challenges"\)/, `${file} wires Back to Challenges`);
  }
});


