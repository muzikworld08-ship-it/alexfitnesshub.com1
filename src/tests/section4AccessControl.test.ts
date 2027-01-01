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

test("Cardio-only free access with inline paywall tabs for Home, Workouts, and Nutrition while Admin stays strictly restricted", () => {
  const freeUser = baseUser();
  const premiumUser = baseUser({ subscriptionStatus: "premium", isPremium: true });
  const adminUser = baseUser({ role: "admin", email: "admin@alexfitnesshub.com" });

  assert.equal(isFreeProgramId("free_foundation_workout"), true);
  assert.equal(isFreeProgramId("immortal_90"), false);

  // Free user allowed views (Cardio + account/billing/auth only)
  for (const allowedView of ["cardio", "pricing", "profile", "settings", "payment-success"]) {
    assert.equal(getGatedFeatureName(allowedView), null, `${allowedView} should be free`);
    const decision = resolveGuardedNavigation(allowedView, freeUser);
    assert.equal(decision.allowed, true, `${allowedView} should be allowed for free user`);
    assert.equal(decision.targetView, allowedView);
  }

  // Inline paywall tabs mount their tab so the inline PremiumPaywall renders cleanly
  for (const tabView of ["home", "community", "challenges", "training-hub", "nutrition"]) {
    const tabDecision = resolveGuardedNavigation(tabView, freeUser, { allowPaywallTab: true });
    assert.equal(tabDecision.allowed, true, `${tabView} should render inline paywall tab`);
    assert.equal(tabDecision.targetView, tabView);
    assert.equal(tabDecision.redirectedToPricing, false);

    const strictDecision = resolveGuardedNavigation(tabView, freeUser, { allowPaywallTab: false });
    assert.equal(strictDecision.allowed, false, `${tabView} must block free user strictly`);
    assert.equal(strictDecision.redirectedToPricing, true);
    assert.equal(strictDecision.targetView, "pricing");
  }

  // Non-tab premium routes always redirect free user to pricing
  for (const gatedView of ["library", "daily-plan", "coach", "immortal-90", "belly-fat-shred"]) {
    const decision = resolveGuardedNavigation(gatedView, freeUser, { allowPaywallTab: true });
    assert.equal(decision.allowed, false, `${gatedView} must stay gated`);
    assert.equal(decision.redirectedToPricing, true);
    assert.equal(decision.targetView, "pricing");
    assert.equal(resolveGuardedNavigation(gatedView, premiumUser).allowed, true);
  }

  // Admin view MUST stay strictly restricted to verified admins
  assert.equal(resolveGuardedNavigation("admin", freeUser).allowed, false);
  assert.equal(resolveGuardedNavigation("admin", premiumUser).allowed, false);
  assert.equal(resolveGuardedNavigation("admin", adminUser).allowed, true);
  assert.equal(resolveGuardedNavigation("admin", adminUser).targetView, "admin");
});

test("Post-onboarding destination routes Premium/Admin to nutrition and free users to cardio", () => {
  assert.equal(getPostOnboardingDestination(baseUser()), "cardio");
  assert.equal(
    getPostOnboardingDestination(baseUser({ subscriptionStatus: "premium", isPremium: true })),
    "nutrition"
  );
  assert.equal(getPostOnboardingDestination(baseUser({ role: "admin" })), "nutrition");
});
