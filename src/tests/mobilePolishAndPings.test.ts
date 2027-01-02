import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), "utf8");

test("CommunityView replaces browser confirm/alert popups with an in-app modal", () => {
  const communityView = read("src/components/CommunityView.tsx");
  assert.doesNotMatch(communityView, /\bwindow\.confirm\s*\(/);
  assert.doesNotMatch(communityView, /\bwindow\.alert\s*\(/);
  assert.match(communityView, /confirmAction/);
  assert.match(communityView, /handleConfirmModalAction/);
  assert.match(communityView, /role="dialog"/);
});

test("CommunityView uses tap-to-toggle post menu instead of hover-only dropdown", () => {
  const communityView = read("src/components/CommunityView.tsx");
  assert.match(communityView, /openPostMenuId/);
  assert.doesNotMatch(communityView, /group-hover:block/);
});

test("Training Partner Check-In pings are wired in types, service, and UI with cooldown", () => {
  const types = read("src/types.ts");
  const service = read("src/services/communityService.ts");
  const communityView = read("src/components/CommunityView.tsx");

  assert.match(types, /"partner_ping"/);
  assert.match(types, /"partner_ping_reply"/);
  assert.match(service, /PARTNER_PING_COOLDOWN_MS/);
  assert.match(service, /PARTNER_PING_PRESETS/);
  assert.match(service, /export async function sendTrainingPartnerPing/);
  assert.match(service, /getPartnerPingCooldownRemainingMs/);

  assert.match(communityView, /Check-In Pings/);
  assert.match(communityView, /Training Partner Check-In Pings/);
  assert.match(communityView, /sendTrainingPartnerPing/);
  assert.match(communityView, /Check In Back/);
  assert.doesNotMatch(communityView, /Real-time partner matching is not enabled yet\./);
});

test("Groq AI and Spoonacular fallbacks hide internal env/key errors and offer retry", () => {
  const groqService = read("src/services/aiWorkoutPrescriptionService.ts");
  const player = read("src/components/SequentialWorkoutPlayer.tsx");
  const mealsPanel = read("src/components/nutrition/HealthyMealsPanel.tsx");

  assert.match(groqService, /Smart AI tuning is taking a breather right now/);
  assert.match(groqService, /groq_api_key/i);
  assert.match(player, /Standard Targets Active/);
  assert.match(player, /Retry AI/);

  assert.doesNotMatch(mealsPanel, /Spoonacular Key Missing/);
  assert.match(mealsPanel, /Plate Guide/);
  assert.match(mealsPanel, /Try again/);
});

test("Home Install button stays visible in mobile web/standalone previews and opens red-header sheet", () => {
  const homeView = read("src/components/HomeView.tsx");
  const installSheet = read("src/components/InstallAppSheet.tsx");

  assert.match(homeView, /id="home-install-app-btn"/);
  assert.doesNotMatch(homeView, /isStandalonePWA/);
  assert.match(homeView, /forceShow:\s*true/);
  assert.match(installSheet, /id="install-sheet-red-header"/);
  assert.match(installSheet, /detail\?\.showSheetFirst\s*\|\|\s*detail\?\.forceShow/);
});
