import type { UserProfile } from "../types";

export interface BodySafetyAssessment {
  restrictDeficit: boolean;
  reasons: string[];
  ageYears: number | null;
  bmi: number | null;
  guidanceText: string;
}

function getAgeYears(user?: UserProfile | null): number | null {
  if (!user) return null;
  const rawAge = Number((user as unknown as Record<string, unknown>).age);
  if (Number.isFinite(rawAge) && rawAge > 0 && rawAge < 120) {
    return rawAge;
  }
  const dob = String((user as unknown as Record<string, unknown>).dateOfBirth || (user as unknown as Record<string, unknown>).dob || "").trim();
  if (dob) {
    const parsed = new Date(dob);
    if (!Number.isNaN(parsed.getTime())) {
      const diffMs = Date.now() - parsed.getTime();
      return Math.floor(diffMs / (365.25 * 24 * 60 * 60 * 1000));
    }
  }
  return null;
}

function getBmiValue(user?: UserProfile | null): number | null {
  if (!user) return null;
  const r = user as unknown as Record<string, unknown>;
  const direct = Number(r.bmi);
  if (Number.isFinite(direct) && direct > 8 && direct < 80) return Number(direct.toFixed(1));
  const weightKg = Number(r.weightKg ?? r.currentWeight ?? r.weight);
  const heightCm = Number(r.heightCm ?? r.height);
  if (Number.isFinite(weightKg) && weightKg > 20 && Number.isFinite(heightCm) && heightCm > 80) {
    const m = heightCm / 100;
    return Number((weightKg / (m * m)).toFixed(1));
  }
  return null;
}

function hasHealthCondition(user?: UserProfile | null): boolean {
  if (!user) return false;
  const r = user as unknown as Record<string, unknown>;
  const raw = r.healthConditions ?? r.medicalConditions ?? r.healthCondition ?? r.conditions;
  if (Array.isArray(raw)) {
    return raw.some((item) => {
      const s = String(item || "").trim().toLowerCase();
      return s.length > 0 && s !== "none" && s !== "no" && s !== "n/a";
    });
  }
  if (typeof raw === "string") {
    const s = raw.trim().toLowerCase();
    return s.length > 0 && s !== "none" && s !== "no" && s !== "n/a";
  }
  return Boolean(r.hasHealthCondition === true);
}

/**
 * Shared safety rule for Part 2 & Part 3:
 * Under-18 users, users with a health condition on their profile, and adults with BMI < 18.5
 * never receive calorie-deficit targets or weight-loss projections.
 */
export function assessBodySafety(user?: UserProfile | null): BodySafetyAssessment {
  const ageYears = getAgeYears(user);
  const bmi = getBmiValue(user);
  const reasons: string[] = [];

  if (ageYears !== null && ageYears < 18) {
    reasons.push("under 18");
  }
  if (hasHealthCondition(user)) {
    reasons.push("health condition listed on profile");
  }
  if (ageYears === null || ageYears >= 18) {
    if (bmi !== null && bmi < 18.5) {
      reasons.push("BMI under 18.5");
    }
  }

  const restrictDeficit = reasons.length > 0;
  const guidanceText = restrictDeficit
    ? "Focus on balanced whole-food meals, steady energy, hydration, and regular movement rather than calorie restriction. Consider a professional (doctor or registered dietitian) for personalized targets."
    : "Use your estimated targets as a flexible guide alongside balanced whole foods, sleep, and consistent training.";

  return {
    restrictDeficit,
    reasons,
    ageYears,
    bmi,
    guidanceText,
  };
}
