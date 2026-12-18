import assert from "node:assert/strict";
import test from "node:test";
import {
  hasPaidAccess,
  getGatedFeatureName,
  isFreeProgramId,
  resolveGuardedNavigation,
  getPostOnboardingDestination
} from "../utils/accessControl";
import type { UserProfile } from "../types";

function baseUser(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: "u1",
    email: "athlete@example.com",
    displayName: "Athlete",
    role: "user",
    subscriptionStatus: "free",
    subscriptionTier: "none",
    isPremium: false,
    ...overrides
  };
}

test("hasPaidAccess denies guests and free accounts while granting Premium and Admin access", () => {
  assert.equal(hasPaidAccess(null), false);
  assert.equal(hasPaidAccess(baseUser()), false);
  assert.equal(hasPaidAccess(baseUser({ isFreeTrial: true })), false);

  assert.equal(
    hasPaidAccess(baseUser({ subscriptionStatus: "premium", subscriptionTier: "monthly" })),
    true
  );
  assert.equal(
    hasPaidAccess(baseUser({ subscriptionStatus: "premium", subscriptionTier: "yearly" })),
    true
  );
  assert.equal(
    hasPaidAccess(
      baseUser({ subscriptionStatus: "active" as unknown as UserProfile["subscriptionStatus"] })
    ),
    true
  );
  assert.equal(
    hasPaidAccess(baseUser({ role: "admin", subscriptionStatus: "free" })),
    true
  );
});

test("hasPaidAccess denies expired subscriptions", () => {
  const expired = new Date(Date.now() - 86_400_000).toISOString();
  const future = new Date(Date.now() + 86_400_000).toISOString();
  assert.equal(
    hasPaidAccess(baseUser({ subscriptionStatus: "premium", subscriptionExpiry: expired })),
    false
  );
  assert.equal(
    hasPaidAccess(baseUser({ subscriptionStatus: "premium", subscriptionExpiry: future })),
    true
  );
});

test("Stage 6 matrix: Free users access Free Workout, Cardio, Home, Progress, Profile, Settings, Store, PDFs and Paywall tabs; Premium routes redirect to pricing", () => {
  const freeUser = baseUser();
  const premiumUser = baseUser({ subscriptionStatus: "premium", isPremium: true });

  assert.equal(isFreeProgramId("free_foundation_workout"), true);
  assert.equal(isFreeProgramId("immortal_90"), false);

  assert.equal(getGatedFeatureName("free-workout"), null);
  assert.equal(getGatedFeatureName("custom-program", "free_foundation_workout"), null);
  assert.ok(getGatedFeatureName("custom-program", "immortal_90"));
  assert.ok(getGatedFeatureName("challenges"));
  assert.ok(getGatedFeatureName("nutrition"));
  assert.ok(getGatedFeatureName("coach"));
  assert.ok(getGatedFeatureName("library"));
  assert.ok(getGatedFeatureName("daily-plan"));

  // Free user allowed views
  for (const allowedView of [
    "home",
    "free-workout",
    "cardio",
    "progress-tracker",
    "profile",
    "settings",
    "store",
    "printable-pdfs"
  ]) {
    const decision = resolveGuardedNavigation(allowedView, freeUser);
    assert.equal(decision.allowed, true, `${allowedView} should be allowed for free user`);
    assert.equal(decision.targetView, allowedView);
  }

  // Paywall tab views open inline paywall when allowPaywallTab = true
  for (const tabView of ["challenges", "nutrition"]) {
    const tabDecision = resolveGuardedNavigation(tabView, freeUser, { allowPaywallTab: true });
    assert.equal(tabDecision.allowed, true);
    assert.equal(tabDecision.targetView, tabView);

    const strictDecision = resolveGuardedNavigation(tabView, freeUser, { allowPaywallTab: false });
    assert.equal(strictDecision.allowed, false);
    assert.equal(strictDecision.targetView, "pricing");
  }

  // Gated program / drill / daily plan / AI coach redirect free user to pricing
  for (const gatedView of [
    "library",
    "daily-plan",
    "coach",
    "belly-fat-shred",
    "immortal-90",
    "lifestyle-academy",
    "women-confidence",
    "home-workout-challenge"
  ]) {
    const decision = resolveGuardedNavigation(gatedView, freeUser);
    assert.equal(decision.allowed, false, `${gatedView} must be blocked for free user`);
    assert.equal(decision.redirectedToPricing, true);
    assert.equal(decision.targetView, "pricing");
    assert.equal(resolveGuardedNavigation(gatedView, premiumUser).allowed, true);
  }
});

test("Stage 6 post-onboarding destination routes Premium to nutrition and Free to free-workout", () => {
  assert.equal(getPostOnboardingDestination(baseUser()), "free-workout");
  assert.equal(
    getPostOnboardingDestination(baseUser({ subscriptionStatus: "premium", isPremium: true })),
    "nutrition"
  );
  assert.equal(getPostOnboardingDestination(baseUser({ role: "admin" })), "nutrition");
});
