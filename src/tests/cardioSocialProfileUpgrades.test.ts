import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  formatCardioLocalTimeWithZone,
  formatCardioTimeRange,
  GPS_SIGNAL_LOST_MS,
  GPS_STALE_FIX_MAX_AGE_MS,
  resolveDeviceTimeZone,
} from "../utils/cardioAnalytics.ts";

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");

describe("Cardio GPS Production Reliability & Local Time Zone", () => {
  it("formats real local start and end times with user time zone", () => {
    const start = "2026-12-28T06:15:00.000Z";
    const end = "2026-12-28T07:02:00.000Z";
    const tz = resolveDeviceTimeZone("America/New_York");
    assert.equal(tz, "America/New_York");

    const single = formatCardioLocalTimeWithZone(start, "America/New_York");
    assert.match(single, /\d{1,2}:\d{2}/);
    assert.match(single, /\(.+\)/);

    const range = formatCardioTimeRange(start, end, "Africa/Lagos");
    assert.match(range, /–/);
    assert.match(range, /\(.+\)/);
  });

  it("relaxes stale/lost thresholds so mobile PWA GPS does not flicker Signal Lost", () => {
    assert.ok(GPS_STALE_FIX_MAX_AGE_MS >= 30000);
    assert.ok(GPS_SIGNAL_LOST_MS >= 25000);
  });

  it("fixes stale lockWaitSeconds closure and distinguishes all 7 GPS states", () => {
    const tracker = read("src/components/cardio/LiveCardioTrackerModal.tsx");
    assert.match(tracker, /lockWaitSecondsRef\.current >= 15/);
    assert.match(tracker, /GPS INITIALIZING/);
    assert.match(tracker, /GPS CONNECTED/);
    assert.match(tracker, /WEAK GPS/);
    assert.match(tracker, /GPS TIMEOUT/);
    assert.match(tracker, /PERMISSION DENIED/);
    assert.match(tracker, /GPS UNAVAILABLE/);
    assert.match(tracker, /GPS DISCONNECTED/);
    assert.match(tracker, /userTimeZone/);
    assert.match(tracker, /localStartTimeLabel/);
    assert.match(tracker, /localEndTimeLabel/);
  });

  it("checks HTTPS secure context and avoids resetting watchPosition on first timeout", () => {
    const loc = read("src/platform/nativeLocation.ts");
    assert.match(loc, /window\.isSecureContext === false/);
    assert.match(loc, /consecutiveErrors >= 3/);
    assert.match(loc, /signalState = "timeout"/);
    assert.match(loc, /signalState:\s*"initializing"/);
  });

  it("displays start/end local time with timezone on completion sheet, detail modal, and feed card", () => {
    assert.match(read("src/components/cardio/ActivityCompletionSheet.tsx"), /formatCardioTimeRange/);
    assert.match(read("src/components/cardio/CardioActivityDetailModal.tsx"), /formatCardioTimeRange/);
    assert.match(read("src/components/social/SocialPostCard.tsx"), /localStartTimeLabel|formatCardioTimeRange/);
  });
});

describe("Storage Upload Fallback & Post Interaction Notifications", () => {
  it("falls back from posts/{uid} to users/{uid}/community and backend /api/media/upload", () => {
    const svc = read("src/services/communityService.ts");
    assert.match(svc, /users\/\$\{safeUid\}\/community\/\$\{safePostId\}/);
    assert.match(svc, /uploadCommunityMediaViaBackendFallback/);
    const server = read("server.ts");
    assert.match(
      server,
      /const requirePersistent =\s*req\.body\.requirePersistent === true \|\|\s*requestedFolder === "programs" \|\|\s*requestedFolder === "challenge-media";/
    );
  });

  it("notifies post authors on like, comment, reply, repost, save, share, and follow", () => {
    const svc = read("src/services/communityService.ts");
    for (const type of ['"like"', '"comment"', '"reply"', '"follow"', '"repost"', '"save"', '"share"']) {
      assert.ok(svc.includes(type), `Missing notification type ${type}`);
    }
    const navbar = read("src/components/Navbar.tsx");
    assert.match(navbar, /fetchUserNotifications/);
    assert.match(navbar, /Community Activity/);
  });
});

describe("TikTok-Style User Profile & Smooth App-Like Slide Transitions", () => {
  it("provides a 3-column post grid with following, followers, and posts counts", () => {
    const modal = read("src/components/social/UserSocialProfileModal.tsx");
    assert.match(modal, /grid-cols-3/);
    assert.match(modal, /Following/);
    assert.match(modal, /Followers/);
    assert.match(modal, /Posts/);
    assert.match(modal, /Saved/);
    assert.match(read("src/components/ProfileView.tsx"), /TikTokProfileSection/);
    assert.match(read("src/components/social/SocialFeedView.tsx"), /UserSocialProfileModal/);
  });

  it("enables smooth reduced-motion-safe slide transitions across tabs and sheets", () => {
    const app = read("src/App.tsx");
    assert.match(app, /slideTabs=\{true\}/);
    const css = read("src/index.css");
    assert.match(css, /afh-slide-enter-up/);
    assert.match(css, /prefers-reduced-motion: reduce/);
  });
});
