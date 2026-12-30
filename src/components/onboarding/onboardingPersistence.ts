import { doc, getDocFromServer, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db, waitForVerifiedFirebaseUid } from "../../lib/firebase";
import { assessBodySafety } from "../../utils/bodySafetyRules";
import { calculateNutritionTargets } from "../../utils/nutritionTargets";
import { normalizeUserInjuries } from "../../utils/injuryFilter";
import { CORE_PROGRAM_CATALOG_UI, normalizeProgramCatalogKey } from "../../constants/programCatalog";
import { hasAnyLifestyleHabitsData, normalizeLifestyleHabits } from "../../constants/lifestyleHabits";
import { recommendTrainingForUser } from "../../utils/trainingRecommendationEngine";
import {
  ONBOARDING_GOAL_OPTIONS,
  calculateFitnessAgeEstimate,
  clearOnboardingDraft,
  mapLevelToProgramLevel,
  resolveOnboardingTrack,
  type OnboardingDraft,
} from "./onboardingConfig";

export interface SaveOnboardingResult {
  saved: boolean;
  alreadyCompleted: boolean;
  error?: string;
}

/**
 * Strips undefined keys recursively so Firestore setDoc({ merge: true }) never throws.
 */
function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (v && typeof v === "object" && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype) {
      out[k] = stripUndefined(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out as Partial<T>;
}

/**
 * Builds a clean Firestore merge payload reusing existing `users/{uid}` profile fields.
 */
export function buildCompletedOnboardingProfilePayload(
  draft: OnboardingDraft,
  existingData?: Record<string, unknown> | null
): Record<string, unknown> {
  const goalOpt = ONBOARDING_GOAL_OPTIONS.find((g) => g.id === draft.goal);
  const track = resolveOnboardingTrack(draft);
  const programLevel = mapLevelToProgramLevel(draft.fitnessLevel);
  const injuries = normalizeUserInjuries(draft.injuries);
  const isAdult = typeof draft.age === "number" && draft.age >= 18;

  const activityLevel =
    draft.daysPerWeek === 5
      ? "very_active"
      : draft.daysPerWeek === 4
        ? "moderate"
        : "light";

  const nutritionGoal =
    draft.goal === "lose_weight"
      ? "lose"
      : draft.goal === "gain_muscle" || draft.goal === "increase_strength"
        ? "gain"
        : "maintain";

  const safety = assessBodySafety({
    age: draft.age,
    dateOfBirth: draft.dateOfBirth,
    weightKg: draft.weightKg,
    heightCm: draft.heightCm,
  } as any);

  const calculatedTargets = calculateNutritionTargets({
    weightKg: draft.weightKg,
    heightCm: draft.heightCm,
    age: draft.age,
    dateOfBirth: draft.dateOfBirth,
    gender: draft.gender === "prefer_not_to_say" ? "other" : draft.gender,
    activityLevel,
    goal: safety.restrictDeficit ? "maintain" : nutritionGoal,
    pace: "steady",
  });

  const fitnessAgeVal = isAdult
    ? calculateFitnessAgeEstimate(draft.age!, draft.fitnessLevel, draft.daysPerWeek).fitnessAge
    : undefined;

  const nutritionProfileMap = calculatedTargets
    ? {
        goal: calculatedTargets.goal,
        calorieTarget: calculatedTargets.calorieTarget,
        proteinTargetG: calculatedTargets.proteinTargetG,
        carbsTargetG: calculatedTargets.carbsTargetG,
        fatTargetG: calculatedTargets.fatTargetG,
        waterTargetMl: calculatedTargets.waterTargetMl,
        waterTargetGlasses: calculatedTargets.waterTargetGlasses,
        stapleFoods: calculatedTargets.stapleFoods,
        mealsPerDay: calculatedTargets.mealsPerDay,
        bmr: calculatedTargets.bmr,
        tdee: calculatedTargets.tdee,
        pace: calculatedTargets.pace,
        updatedAt: new Date().toISOString(),
      }
    : undefined;

  const equipmentList = draft.noEquipment ? [] : draft.equipment;
  const availableEquipmentSummary = draft.noEquipment
    ? "Bodyweight Only"
    : equipmentList.length > 0
      ? equipmentList.join(", ")
      : draft.trainingLocation === "Gym"
        ? "Full Gym"
        : "Bodyweight Only";

  const cleanInjuries = injuries.length > 0 ? injuries : ["none"];
  const trimmedName = draft.name?.trim();
  const existingName =
    typeof existingData?.name === "string" && existingData.name.trim()
      ? existingData.name.trim()
      : undefined;
  const existingDisplayName =
    typeof existingData?.displayName === "string" &&
    existingData.displayName.trim() &&
    existingData.displayName.trim() !== "Athlete"
      ? existingData.displayName.trim()
      : undefined;

  const normalizedGender =
    draft.gender === "female"
      ? "Female"
      : draft.gender === "male"
        ? "Male"
        : "";

  const draftForMatching = {
    fitnessGoals: goalOpt?.fitnessGoalLabel || undefined,
    gender: normalizedGender,
    workoutTrack: track,
    fitnessLevel: draft.fitnessLevel,
    workoutExperience: programLevel,
    trainingLocation: draft.trainingLocation,
    equipment: equipmentList,
    availableEquipment: availableEquipmentSummary,
    noEquipment: Boolean(draft.noEquipment),
    daysPerWeek: draft.daysPerWeek,
    sessionLength: draft.sessionLength,
    injuries: cleanInjuries,
  };
  const matchedRec = recommendTrainingForUser(draftForMatching, CORE_PROGRAM_CATALOG_UI, {
    isPaidMember: Boolean(existingData?.isPremium || existingData?.subscriptionStatus === "premium"),
  });
  const matchedProgram = matchedRec.primaryRecommendation?.program;
  const matchedProgramId = matchedProgram
    ? normalizeProgramCatalogKey(matchedProgram.progressKey || matchedProgram.id)
    : "free_foundation_workout";

  const payload = stripUndefined({
    name: existingName || trimmedName || undefined,
    displayName: existingDisplayName || trimmedName || undefined,
    gender: normalizedGender,
    workoutTrack: track,
    goal: draft.goal,
    fitnessGoals: goalOpt?.fitnessGoalLabel || undefined,
    fitnessLevel: draft.fitnessLevel,
    workoutExperience: programLevel,
    experienceLevel: programLevel,
    programLevel,
    targetZones: draft.targetZones,
    injuries: cleanInjuries,
    healthRestrictions: injuries.length > 0 ? injuries.join(", ") : "None",
    sessionLength: draft.sessionLength,
    units: draft.units,
    preferredUnits: draft.units,
    heightCm: draft.heightCm,
    height: draft.heightCm,
    weightKg: draft.weightKg,
    weight: draft.weightKg,
    currentWeight: draft.weightKg,
    targetWeightKg: draft.targetWeightKg,
    targetWeight: draft.targetWeightKg,
    waterIntake: draft.waterIntake,
    waterReminders: draft.waterReminders,
    waterGoal: calculatedTargets?.waterTargetMl,
    diet: draft.diet,
    dietPreference: draft.diet,
    dietaryPreference: draft.diet,
    daysPerWeek: draft.daysPerWeek,
    availableDays: draft.daysPerWeek,
    preferredTrainingDays: draft.daysPerWeek,
    preferredTime: draft.preferredTime,
    dailySchedule: draft.preferredTime,
    workoutAvailability: {
      daysPerWeek: draft.daysPerWeek,
      sessionLength: draft.sessionLength,
      preferredTime: draft.preferredTime,
    },
    trainingLocation: draft.trainingLocation,
    workoutLocation: draft.trainingLocation,
    equipment: equipmentList,
    availableEquipment: availableEquipmentSummary,
    noEquipment: Boolean(draft.noEquipment),
    trainingPreferences: {
      workoutTrack: track,
      targetZones: draft.targetZones,
      injuries: cleanInjuries,
      trainingLocation: draft.trainingLocation,
      sessionLength: draft.sessionLength,
      preferredTime: draft.preferredTime,
    },
    activeProgramId:
      typeof existingData?.activeProgramId === "string" && existingData.activeProgramId.trim()
        ? existingData.activeProgramId.trim()
        : matchedProgramId,
    activeProgramUpdatedAt: new Date().toISOString(),
    dateOfBirth: draft.dateOfBirth,
    age: draft.age,
    fitnessAge: fitnessAgeVal,
    activityLevel,
    notificationsChoice: draft.notificationsChoice,
    marketingOptIn: Boolean(draft.marketingOptIn),
    nutritionProfile: nutritionProfileMap,
    ...(hasAnyLifestyleHabitsData(draft.lifestyleHabits)
      ? {
          lifestyleHabits: normalizeLifestyleHabits({
            ...draft.lifestyleHabits,
            updatedAt: new Date().toISOString(),
          }),
          cravings: [
            ...(draft.lifestyleHabits.cravedFoods || []).filter((c) => c !== "Other"),
            ...(draft.lifestyleHabits.cravedFoodsOther?.trim()
              ? [draft.lifestyleHabits.cravedFoodsOther.trim()]
              : []),
          ].slice(0, 12),
        }
      : {}),
    bodySafetyRestricted: safety.restrictDeficit,
    onboardingCompleted: true,
    onboardingStep: 5,
    onboardingFlowVersion: 2,
    updatedAt: new Date().toISOString(),
  });
  delete (payload as Record<string, unknown>).role;
  delete (payload as Record<string, unknown>).isAdmin;
  delete (payload as Record<string, unknown>).admin;
  delete (payload as Record<string, unknown>).isPremium;
  delete (payload as Record<string, unknown>).subscriptionStatus;
  return payload;
}

/**
 * Persists the completed pre-signup onboarding draft into `users/{uid}` with merge write
 * and verifies persistence with `getDocFromServer`.
 * Never overwrites an already completed profile (`onboardingCompleted === true`).
 */
export async function saveCompletedOnboardingDraft(
  uid: string,
  draft: OnboardingDraft
): Promise<SaveOnboardingResult> {
  if (!uid) {
    return { saved: false, alreadyCompleted: false, error: "User is not signed in." };
  }

  // Wait for Firebase Auth session hydration so Firestore never sees request.auth == null right after sign-up
  const verifiedUid = await waitForVerifiedFirebaseUid(uid, 5000);
  if (!verifiedUid || verifiedUid !== uid) {
    return {
      saved: false,
      alreadyCompleted: false,
      error: "Your sign-in session is still finishing. Please wait a second and tap Retry Save.",
    };
  }

  const userRef = doc(db, "users", verifiedUid);

  try {
    if (auth?.currentUser) {
      await auth.currentUser.getIdToken(false).catch(() => {});
    }

    // Check server first so an existing completed athlete profile is never overwritten
    const existingSnap = await getDocFromServer(userRef).catch(() => null);
    const existingData = existingSnap?.exists() ? existingSnap.data() : null;
    if (existingData?.onboardingCompleted === true) {
      clearOnboardingDraft();
      return { saved: false, alreadyCompleted: true };
    }

    const track = resolveOnboardingTrack(draft);
    const payload = {
      ...buildCompletedOnboardingProfilePayload(draft, existingData),
      uid: verifiedUid,
      onboardingCompletedAt: serverTimestamp(),
    };

    try {
      await setDoc(userRef, payload, { merge: true });
    } catch (writeErr: any) {
      const code = String(writeErr?.code || "").toLowerCase();
      const msg = String(writeErr?.message || "").toLowerCase();
      if (code === "permission-denied" || msg.includes("insufficient permissions")) {
        // Force-refresh auth token once right after account creation and retry
        if (auth?.currentUser) {
          await auth.currentUser.getIdToken(true).catch(() => {});
        }
        await setDoc(userRef, payload, { merge: true });
      } else {
        throw writeErr;
      }
    }

    // Confirm server persisted the completion flag before clearing device draft
    const verifySnap = await getDocFromServer(userRef).catch(() => null);
    const verified = verifySnap ? verifySnap.exists() && verifySnap.data()?.onboardingCompleted === true : true;
    if (!verified) {
      return {
        saved: false,
        alreadyCompleted: false,
        error: "Could not confirm your profile was saved. Please check your connection and try again.",
      };
    }

    // Store preferred free workout track locally so free users land on the matching session
    try {
      const env = draft.trainingLocation === "Gym" ? "gym" : "home";
      const trackKey = `${track === "female" ? "women" : "men"}_${env}`;
      window.localStorage.setItem("afh_preferred_workout_track", trackKey);
      window.localStorage.setItem(`fit_onboarding_completed_${verifiedUid}`, "true");
    } catch {
      // Ignore storage errors
    }

    clearOnboardingDraft();
    return { saved: true, alreadyCompleted: false };
  } catch (err) {
    const code = String((err as { code?: string })?.code || "").toLowerCase();
    const rawMessage = String((err as { message?: string })?.message || "");
    if (code === "permission-denied" || rawMessage.toLowerCase().includes("insufficient permissions")) {
      return {
        saved: false,
        alreadyCompleted: false,
        error: "Permission denied while saving your profile. Please tap Retry Save, or sign out and sign back in.",
      };
    }
    return {
      saved: false,
      alreadyCompleted: false,
      error: rawMessage || "Unable to save your onboarding answers right now.",
    };
  }
}

/**
 * Records that the signed-in user viewed the post-signup pricing screen.
 */
export async function markOnboardingPricingSeen(uid: string): Promise<void> {
  if (!uid) return;
  try {
    const userRef = doc(db, "users", uid);
    await setDoc(
      userRef,
      {
        pricingSeenAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch {
    // Non-blocking: never trap the user on the pricing screen if offline
  }
}
