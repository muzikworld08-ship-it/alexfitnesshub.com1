import { isKnownView } from "../constants/routes";
import type { UserProfile } from "../types";
import { safeStorageGet, safeStorageRemove, safeStorageSet } from "./iosCompat";
import { getOnboardingState, hasSavedBodyStats } from "../services/onboardingService";
import { normalizeUserGender } from "./audienceFilter";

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
 * Returns true if user has active paid subscription OR is an admin.
 * Expired or free accounts return false.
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

/** Free-access program IDs always start with `free_`. */
export function isFreeProgramId(programId?: string | null): boolean {
  return String(programId || "").trim().toLowerCase().startsWith("free_");
}

export const GUEST_ALLOWED_VIEWS = new Set([
  "home",
  "login",
  "signin",
  "signup",
  "register",
  "auth",
  "education",
  "store",
  "product-detail",
  "printable-pdfs",
  "printable",
  "printables",
  "pdf",
  "pdfs",
  "journals",
  "printable-pdf-detail",
  "printable-pdf-success",
  "printable-pdfs/success",
  "payment-success",
  "start",
  "install",
  "not-found"
]);

/**
 * Free content pages available to signed-in users without an active subscription.
 * Only Cardio Center is free; account, billing, and auth routes stay open so users
 * can subscribe, manage settings, or sign out.
 */
export const FREE_AUTHENTICATED_VIEWS = new Set([
  "cardio",
  "pricing",
  "payment-success",
  "profile",
  "account",
  "settings",
  "preferences",
  "install",
  "onboarding",
  "start",
  "login",
  "signin",
  "signup",
  "register",
  "auth",
  "not-found"
]);

/**
 * Top-level tabs that render an inline PremiumPaywall screen inside the tab
 * (instead of redirecting away to /pricing) for free signed-in users.
 */
export const PAYWALL_TAB_VIEWS = new Set<string>([
  "home",
  "community",
  "challenges",
  "training-hub",
  "nutrition"
]);

export const PAID_GATED_PROGRAM_VIEWS: Record<string, string> = {
  "home": "Community Feed & Full App Access",
  "community": "Community Feed & Posting",
  "free-workout": "Training Programs",
  "challenge-engine": "Challenge Engine Hub",
  "daily-plan": "My Daily Plan",
  "coach": "24/7 AI Nutrition & Fitness Coach",
  "nutrition": "Premium Nutrition Hub",
  "challenges": "Challenge Hub & Programs",
  "training-hub": "Training Hub & Programs",
  "dashboard": "Athlete Performance Desk",
  "weight-trajectory": "Weight Trajectory Logs",
  "daily-calibration-desk": "Biometric Calibration Desk",
  "saved-exercises": "Saved Drills & Workouts",
  "weekly-reports": "Weekly Progress Reports",
  "handbook": "Athlete Handbook",
  "workout-generator": "Workout Management Desk",
  "library": "Workout Library & Drills",
  "workout-videos": "Workout Videos Library",
  "progress-tracker": "Progress Tracker",
  "tracker": "Progress Tracker",
  "activity-tracker": "Activity Tracker",
  "daily-habit-tracker": "Daily Habit Tracker",
  "strength": "Strength Center",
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
  "lifestyle-academy": "Programs & Lifestyle Academy",
  "education": "Fitness Education Library",
  "success-stories": "Success Stories",
  "bmiCalculator": "Body Stats Calculator",
  "calculator": "Body Stats Calculator",
  "body-calculator": "Body Stats Calculator",
  "macro-calculator": "Macro Calculator",
  "body-stats": "Body Stats Calculator",
  "body-stats-calculator": "Body Stats Calculator",
  "bmi-calculator": "Body Stats Calculator",
  "assessment": "Physique Assessment",
  "physique-assessment": "Physique Assessment"
};

export function getGatedFeatureName(view: string, _selectedProgramId?: string | null): string | null {
  if (FREE_AUTHENTICATED_VIEWS.has(view)) return null;
  return PAID_GATED_PROGRAM_VIEWS[view] || "Premium Membership";
}

export function getSelectedCustomProgramId(): string {
  try {
    if (typeof window !== "undefined") {
      const fromUrl = new URLSearchParams(window.location.search).get("id");
      if (fromUrl && fromUrl.trim()) return fromUrl.trim();
      return (
        window.sessionStorage.getItem("afh_selected_custom_program_id") ||
        safeStorageGet("afh_selected_custom_program_id") ||
        ""
      );
    }
  } catch {
    // ignore storage errors
  }
  return "";
}

export interface GuardDecision {
  allowed: boolean;
  targetView: string;
  redirectedToAuth: boolean;
  redirectedToPricing: boolean;
  gatedFeatureLabel: string | null;
}

/**
 * Single shared navigation & route guard used by App.tsx, buttons,
 * saved attempted views, and notification links.
 */
export function resolveGuardedNavigation(
  rawTargetView: string,
  user?: UserProfile | null,
  options?: { selectedProgramId?: string | null; allowPaywallTab?: boolean }
): GuardDecision {
  const view = String(rawTargetView || "home").trim() || "home";

  if (!isKnownView(view)) {
    return {
      allowed: true,
      targetView: "not-found",
      redirectedToAuth: false,
      redirectedToPricing: false,
      gatedFeatureLabel: null
    };
  }

  if (!user) {
    if (GUEST_ALLOWED_VIEWS.has(view) || view === "cardio") {
      return {
        allowed: true,
        targetView: view,
        redirectedToAuth: false,
        redirectedToPricing: false,
        gatedFeatureLabel: null
      };
    }
    return {
      allowed: false,
      targetView: "home",
      redirectedToAuth: true,
      redirectedToPricing: false,
      gatedFeatureLabel: null
    };
  }

  const isAdminUser = Boolean(
    user.role === "admin" || (user.email && isAdminEmailAddress(user.email))
  );

  // Strictly block non-admin users from admin views regardless of subscription
  if (view === "admin" && !isAdminUser) {
    return {
      allowed: false,
      targetView: "home",
      redirectedToAuth: false,
      redirectedToPricing: false,
      gatedFeatureLabel: "Admin Access Required"
    };
  }

  const explicitGender = normalizeUserGender(
    user.gender || user.workoutTrack || user.trainingPreferences?.workoutTrack
  );
  if (!isAdminUser && explicitGender === "Male" && view === "women-confidence") {
    return {
      allowed: true,
      targetView: "training-hub",
      redirectedToAuth: false,
      redirectedToPricing: false,
      gatedFeatureLabel: null
    };
  }

  if (hasPaidAccess(user)) {
    return {
      allowed: true,
      targetView: view,
      redirectedToAuth: false,
      redirectedToPricing: false,
      gatedFeatureLabel: null
    };
  }

  if (FREE_AUTHENTICATED_VIEWS.has(view)) {
    return {
      allowed: true,
      targetView: view,
      redirectedToAuth: false,
      redirectedToPricing: false,
      gatedFeatureLabel: null
    };
  }

  const progId = options?.selectedProgramId ?? getSelectedCustomProgramId();
  const featureLabel = getGatedFeatureName(view, progId) || "Premium Membership";

  if (options?.allowPaywallTab && PAYWALL_TAB_VIEWS.has(view)) {
    return {
      allowed: true,
      targetView: view,
      redirectedToAuth: false,
      redirectedToPricing: false,
      gatedFeatureLabel: featureLabel
    };
  }

  return {
    allowed: false,
    targetView: "pricing",
    redirectedToAuth: false,
    redirectedToPricing: true,
    gatedFeatureLabel: featureLabel
  };
}

export function hasCompletedBodyStats(user?: UserProfile | null): boolean {
  return hasSavedBodyStats(user);
}

/**
 * Single source of truth for whether an authenticated athlete must complete
 * the global full-screen onboarding flow before viewing the rest of the app.
 */
export function doesUserNeedOnboarding(
  user?: UserProfile | null,
  profileLoaded: boolean = true
): boolean {
  return getOnboardingState(user, profileLoaded).needsOnboarding;
}

export function getPostOnboardingDestination(user?: UserProfile | null): "nutrition" | "cardio" {
  return hasPaidAccess(user) ? "nutrition" : "cardio";
}

/**
 * Consume saved `fit_attempted_view` safely through the shared guard.
 */
export function resolveAndConsumeAttemptedView(
  user?: UserProfile | null,
  fallbackView: string = "home"
): string {
  const attempted = safeStorageGet("fit_attempted_view");
  if (
    !attempted ||
    attempted === "home" ||
    attempted === "login" ||
    attempted === "signin" ||
    attempted === "signup" ||
    attempted === "register" ||
    attempted === "auth"
  ) {
    if (attempted) safeStorageRemove("fit_attempted_view");
    return fallbackView;
  }

  safeStorageRemove("fit_attempted_view");
  const decision = resolveGuardedNavigation(attempted, user, { allowPaywallTab: true });
  if (decision.redirectedToPricing && decision.gatedFeatureLabel) {
    setUpgradeNoticeReason(decision.gatedFeatureLabel);
  }
  return decision.targetView;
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
