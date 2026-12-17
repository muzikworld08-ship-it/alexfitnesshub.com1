import assert from "node:assert/strict";
import test from "node:test";
import { hasPaidAccess, getGatedFeatureName } from "../utils/accessControl";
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

test("hasPaidAccess denies guests and free accounts while granting Elite, VIP, and Admin equal full access", () => {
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

test("workout, challenge, drill, and daily plan views are gated while Cardio, Nutrition, Profile, and Store stay accessible", () => {
  assert.ok(getGatedFeatureName("belly-fat-shred"));
  assert.ok(getGatedFeatureName("library"));
  assert.ok(getGatedFeatureName("daily-plan"));
  assert.ok(getGatedFeatureName("lifestyle-academy"));
  assert.ok(getGatedFeatureName("immortal-90"));

  assert.equal(getGatedFeatureName("cardio"), null);
  assert.equal(getGatedFeatureName("nutrition"), null);
  assert.equal(getGatedFeatureName("profile"), null);
  assert.equal(getGatedFeatureName("store"), null);
  assert.equal(getGatedFeatureName("challenges"), null);
});
