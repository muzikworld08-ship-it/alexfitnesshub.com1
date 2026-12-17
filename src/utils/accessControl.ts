import type { UserProfile } from "../types";
import { safeStorageGet, safeStorageSet } from "./iosCompat";

export const ADMIN_EMAILS = [
  "alexfitnesshub@gmail.com",
  "muzikworld08@gmail.com",
  "admin@alexfitnesshub.com",
  "admin@alexfitness.com",
  "coach@alexfitness.com"
];

export function isAdminEmailAddress(email?: string): boolean {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.toLowerCase().trim());
}

/**
 * Unified paid-membership gate.
 * Both Elite (monthly/multi-month) and VIP (annual) active plans grant full equal access,
 * as do admins. Expired or free accounts return false.
 */
export function hasPaidAccess(u?: UserProfile | null): boolean {
  if (!u) return false;
  if (u.role === "admin" || (u.email && isAdminEmailAddress(u.email))) return true;

  const record = u as unknown as Record<string, unknown>;
  const status = String(u.subscriptionStatus || "").toLowerCase().trim();
  const sub = String(u.subscription || "").toLowerCase().trim();
  const tier = String(record.membershipTier ?? u.subscriptionTier ?? "").toLowerCase().trim();
  const paymentStatus = String(record.paymentStatus ?? "")
    .toLowerCase()
    .trim();

  const isPremStatus =
    status === "premium" ||
    status === "active" ||
    status === "elite" ||
    status === "vip" ||
    sub === "premium" ||
    sub === "active" ||
    sub === "elite" ||
    sub === "vip" ||
    tier === "elite" ||
    tier === "vip" ||
    tier === "premium" ||
    u.isPremium === true ||
    u.premiumAccess === true ||
    paymentStatus === "paid";

  if (!isPremStatus) return false;

  if (u.subscriptionExpiry) {
    const expiryDate = new Date(u.subscriptionExpiry);
    if (!Number.isNaN(expiryDate.getTime()) && expiryDate < new Date()) {
      return false;
    }
  }
  return true;
}

export const PAID_GATED_PROGRAM_VIEWS: Record<string, string> = {
  "challenge-engine": "Challenge Engine Hub",
  "daily-plan": "My Daily Plan",
  "coach": "AI Fitness Coach",
  "dashboard": "Athlete Performance Desk",
  "weight-trajectory": "Weight Trajectory Logs",
  "daily-calibration-desk": "Biometric Calibration Desk",
  "saved-exercises": "Saved Drills & Workouts",
  "weekly-reports": "Weekly Progress Reports",
  "handbook": "Athlete Handbook",
  "workout-generator": "Workout Management Desk",
  "library": "Workout Library & Drills",
  "workout-videos": "Exercise Video Vault",
  "belly-fat-shred": "5-Month Belly Fat Shred",
  "women-confidence": "Women's Confidence & Glute 180",
  "custom-program": "Custom Training Program",
  "immortal-90": "90-Day Immortal Transformation",
  "immortal_90": "90-Day Immortal Transformation",
  "90-day-immortal": "90-Day Immortal Transformation",
  "90_day_immortal": "90-Day Immortal Transformation",
  "immortal": "90-Day Immortal Transformation",
  "immortal-challenge": "90-Day Immortal Transformation",
  "flagship-90": "90-Day Immortal Transformation",
  "posture-vitality": "Posture & Vitality Program",
  "posture_vitality": "Posture & Vitality Program",
  "posture-challenge": "Posture & Vitality Program",
  "posture-correction": "Posture & Vitality Program",
  "posture": "Posture & Vitality Program",
  "home-workout-challenge": "180-Day Home Workout Challenge",
  "180-day-challenge": "180-Day Home Workout Challenge",
  "home-challenge": "180-Day Home Workout Challenge",
  "hybrid-warrior-180": "180-Day Hybrid Warrior",
  "hybrid_warrior_180": "180-Day Hybrid Warrior",
  "hybrid-warrior": "180-Day Hybrid Warrior",
  "lifestyle-academy": "Programs & Lifestyle Academy"
};

export function getGatedFeatureName(view: string): string | null {
  return PAID_GATED_PROGRAM_VIEWS[view] || null;
}

export function setUpgradeNoticeReason(featureLabel: string): void {
  safeStorageSet("fit_upgrade_reason", featureLabel);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("afh:upgrade_reason_updated", { detail: featureLabel })
    );
  }
}

export function getUpgradeNoticeReason(): string | null {
  return safeStorageGet("fit_upgrade_reason");
}

export function redirectToUpgradePricing(
  featureLabel: string,
  setView: (view: string) => void
): void {
  setUpgradeNoticeReason(featureLabel);
  setView("pricing");
}
