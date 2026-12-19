import type { UserProfile, NutritionProfile } from "../types";

export const USERS_COLLECTION = "users";
export const ONBOARDING_COMPLETED_FIELD = "onboardingCompleted";
export const ONBOARDING_COMPLETED_AT_FIELD = "onboardingCompletedAt";
export const ONBOARDING_STEP_FIELD = "onboardingStep";
export const NUTRITION_PROFILE_FIELD = "nutritionProfile";

export interface OnboardingStateResult {
  onboardingCompleted: boolean;
  hasBodyStats: boolean;
  needsOnboarding: boolean;
  savedStep: number;
  shouldMigrateLegacyFlag: boolean;
}

export interface OnboardingPersistenceDeps {
  writeUserDoc: (uid: string, payload: Record<string, unknown>) => Promise<void>;
  verifyUserDocFromServer: (uid: string) => Promise<Record<string, unknown> | null>;
  serverTimestampValue: () => unknown;
  getVerifiedUid: (uid: string) => string | null;
  onError?: (operation: string, path: string, err: unknown) => void;
}

export function hasSavedBodyStats(profile?: Partial<UserProfile> | null): boolean {
  if (!profile) return false;
  const age = Number(profile.age);
  const height = Number(profile.height);
  const weight = Number(profile.weight);
  return (
    Number.isFinite(age) &&
    age > 0 &&
    Number.isFinite(height) &&
    height > 0 &&
    Number.isFinite(weight) &&
    weight > 0
  );
}

/**
 * Single source of truth for onboarding state.
 * Reads `onboardingCompleted` on the main user document `users/{uid}`
 * plus body stats (`age`, `height`, `weight`) so existing users are never blocked.
 */
export function getOnboardingState(
  profile?: Partial<UserProfile> | null,
  profileLoaded: boolean = true
): OnboardingStateResult {
  const raw = profile as Record<string, unknown> | null | undefined;
  const explicitCompleted = Boolean(raw && raw[ONBOARDING_COMPLETED_FIELD] === true);
  const legacyCompleted = Boolean(raw && raw[ONBOARDING_COMPLETED_FIELD] === undefined && raw.onboarded === true);
  const bodyStatsComplete = hasSavedBodyStats(profile);
  const rawStep = Number(raw?.[ONBOARDING_STEP_FIELD]);
  const savedStep = Number.isFinite(rawStep) && rawStep >= 1 && rawStep <= 5 ? Math.round(rawStep) : 1;

  if (!profile || !profileLoaded) {
    return {
      onboardingCompleted: explicitCompleted,
      hasBodyStats: bodyStatsComplete,
      needsOnboarding: false,
      savedStep,
      shouldMigrateLegacyFlag: legacyCompleted
    };
  }

  const completed = explicitCompleted;
  const needsOnboarding = !completed && !bodyStatsComplete;

  return {
    onboardingCompleted: completed,
    hasBodyStats: bodyStatsComplete,
    needsOnboarding,
    savedStep,
    shouldMigrateLegacyFlag: legacyCompleted
  };
}

function stripUndefinedFields<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;
    // Never allow client onboarding payloads to write or escalate `role`
    if (key === "role") continue;
    // Never write deprecated `onboarded` flag; `onboardingCompleted` is the sole source of truth
    if (key === "onboarded") continue;
    if (value !== null && typeof value === "object" && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype) {
      clean[key] = stripUndefinedFields(value as Record<string, unknown>);
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

async function getDefaultDeps(): Promise<OnboardingPersistenceDeps> {
  const [{ db, getVerifiedFirebaseUid, logFirebaseError }, firestore] = await Promise.all([
    import("../lib/firebase"),
    import("firebase/firestore")
  ]);

  return {
    getVerifiedUid: (uid: string) => getVerifiedFirebaseUid(uid),
    serverTimestampValue: () => firestore.serverTimestamp(),
    writeUserDoc: async (uid: string, payload: Record<string, unknown>) => {
      const ref = firestore.doc(db, USERS_COLLECTION, uid);
      await firestore.setDoc(ref, payload, { merge: true });
    },
    verifyUserDocFromServer: async (uid: string) => {
      const ref = firestore.doc(db, USERS_COLLECTION, uid);
      const snap = await firestore.getDocFromServer(ref);
      return snap.exists() ? (snap.data() as Record<string, unknown>) : null;
    },
    onError: (operation: string, path: string, err: unknown) => {
      logFirebaseError("firestore", operation, path, err);
    }
  };
}

export interface MarkOnboardingCompleteResult {
  uid: string;
  verifiedData: Record<string, unknown>;
  onboardingCompleted: true;
  nutritionProfile?: NutritionProfile;
}

/**
 * Persists onboarding answers, `onboardingCompleted: true`,
 * `onboardingCompletedAt: serverTimestamp()`, `onboardingStep: 5`, and `nutritionProfile`
 * to `users/{uid}` with `{ merge: true }`, then verifies with `getDocFromServer`.
 *
 * Throws on any failure so the UI stays on the final page with an error + Retry button.
 */
export async function markOnboardingComplete(
  uid: string,
  answers: Partial<UserProfile>,
  injectedDeps?: OnboardingPersistenceDeps
): Promise<MarkOnboardingCompleteResult> {
  const docPath = `${USERS_COLLECTION}/${uid}`;
  if (!uid) {
    throw new Error("You must be signed in to complete setup.");
  }

  const deps = injectedDeps || (await getDefaultDeps());
  const verifiedUid = deps.getVerifiedUid(uid);
  if (!verifiedUid || verifiedUid !== uid) {
    const authErr = new Error("Your session expired. Please sign in again and retry.");
    (authErr as { code?: string }).code = "auth/unauthenticated";
    deps.onError?.("write", docPath, authErr);
    throw authErr;
  }

  const sanitizedAnswers = stripUndefinedFields(answers as Record<string, unknown>);
  const payload: Record<string, unknown> = {
    ...sanitizedAnswers,
    [ONBOARDING_COMPLETED_FIELD]: true,
    [ONBOARDING_COMPLETED_AT_FIELD]: deps.serverTimestampValue(),
    [ONBOARDING_STEP_FIELD]: 5
  };

  if (answers.nutritionProfile) {
    payload[NUTRITION_PROFILE_FIELD] = stripUndefinedFields(
      answers.nutritionProfile as unknown as Record<string, unknown>
    );
  }

  try {
    await deps.writeUserDoc(uid, payload);
  } catch (err) {
    deps.onError?.("write", docPath, err);
    throw err;
  }

  let verifiedData: Record<string, unknown> | null = null;
  try {
    verifiedData = await deps.verifyUserDocFromServer(uid);
  } catch (err) {
    deps.onError?.("getFromServer", docPath, err);
    throw err;
  }

  if (!verifiedData || verifiedData[ONBOARDING_COMPLETED_FIELD] !== true) {
    const verifyErr = new Error("Could not verify your saved profile on the server. Please tap Retry.");
    (verifyErr as { code?: string }).code = "onboarding/verification-failed";
    deps.onError?.("verify", docPath, verifyErr);
    throw verifyErr;
  }

  return {
    uid,
    verifiedData,
    onboardingCompleted: true,
    nutritionProfile: (verifiedData[NUTRITION_PROFILE_FIELD] as NutritionProfile | undefined) || answers.nutritionProfile
  };
}

/**
 * Persists the current onboarding page number (`onboardingStep`) to `users/{uid}`
 * so a user who closes the app halfway resumes on the saved page.
 */
export async function saveOnboardingStep(
  uid: string,
  step: number,
  injectedDeps?: Pick<OnboardingPersistenceDeps, "writeUserDoc" | "getVerifiedUid" | "onError">
): Promise<void> {
  if (!uid) return;
  const clamped = Math.max(1, Math.min(5, Math.round(step)));
  const docPath = `${USERS_COLLECTION}/${uid}`;
  try {
    const deps = injectedDeps || (await getDefaultDeps());
    const verifiedUid = deps.getVerifiedUid(uid);
    if (!verifiedUid || verifiedUid !== uid) return;
    await deps.writeUserDoc(uid, { [ONBOARDING_STEP_FIELD]: clamped });
  } catch (err) {
    injectedDeps?.onError?.("updateStep", docPath, err);
    // Step persistence is best-effort; final completion strictly requires server verification.
  }
}

/**
 * One-time non-destructive migration from legacy `onboarded: true` to `onboardingCompleted: true`.
 * Uses `{ merge: true }` and never deletes existing fields.
 */
export async function migrateLegacyOnboardingFlag(
  uid: string,
  rawData: Record<string, unknown> | null | undefined,
  injectedDeps?: Pick<OnboardingPersistenceDeps, "writeUserDoc" | "getVerifiedUid" | "onError">
): Promise<boolean> {
  if (!uid || !rawData) return false;
  if (rawData[ONBOARDING_COMPLETED_FIELD] !== undefined) return false;
  if (rawData.onboarded !== true) return false;

  const docPath = `${USERS_COLLECTION}/${uid}`;
  try {
    const deps = injectedDeps || (await getDefaultDeps());
    const verifiedUid = deps.getVerifiedUid(uid);
    if (!verifiedUid || verifiedUid !== uid) return false;
    await deps.writeUserDoc(uid, {
      [ONBOARDING_COMPLETED_FIELD]: true
    });
    return true;
  } catch (err) {
    injectedDeps?.onError?.("migrateLegacyFlag", docPath, err);
    return false;
  }
}
