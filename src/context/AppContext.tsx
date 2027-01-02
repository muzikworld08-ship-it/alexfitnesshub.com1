import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { 
  signOut, 
  onAuthStateChanged,
  onIdTokenChanged,
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithPopup,
  updateProfile,
  signInWithRedirect,
  getRedirectResult,
  getAdditionalUserInfo
} from "firebase/auth";
import { doc, getDoc, setDoc, updateDoc, collection, addDoc, getDocs, query, where, deleteDoc, onSnapshot, limit, runTransaction } from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import { auth, db, isMockFirebase, handleFirestoreError, OperationType, cleanFirestoreData, isFirestoreQuotaExhausted, isQuotaErrorObject, safeFirestoreSetDoc, safeFirestoreDeleteDoc, getFirebaseIdToken, clearFirebaseIdToken, getVerifiedFirebaseUid } from "../lib/firebase";
import { recordFirestoreError, recordFirestoreRead, recordFirestoreSuccess, registerFirestoreListener } from "../lib/firestoreDiagnostics";
import { AssetManifestService } from "../services/AssetManifestService";
import { resolveAthleteTier, persistAthleteTier } from "../utils/athleteContext";
import { safeScrollToTop, safeStorageGet, safeStorageSet, safeStorageRemove, isIOSDevice, isStandalonePWA, isInCrossOriginFrame } from "../utils/iosCompat";
import { isCapacitorNative, getNativePlatform, resolveApiUrl } from "../platform/apiClient";
import type { NativeBillingPlan } from "../platform/nativeBilling";
import { markNextNavigationReplace, triggerAppBack } from "../utils/backNavigation";
import {
  doesUserNeedOnboarding,
  hasPaidAccess,
  isAdminEmailAddress,
  resolveAndConsumeAttemptedView,
  resolveGuardedNavigation,
} from "../utils/accessControl";
import {
  getOnboardingState,
  hasSavedBodyStats,
  markOnboardingComplete,
  migrateLegacyOnboardingFlag,
} from "../services/onboardingService";
import { resolveViewFromPath } from "../constants/routes";
import {
  ThemePreference,
  ResolvedTheme,
  getStoredThemePreference,
  getSystemResolvedTheme,
  resolveTheme,
  applyResolvedThemeToDocument,
  isValidThemePreference
} from "../utils/themeManager";
import { 
  UserProfile, 
  SavedWorkout, 
  ActivityLog, 
  WeightGoalLog, 
  PaystackTransaction,
  ChatMessage,
  CommunityPost,
  Testimonial,
  CustomProgram,
  PopupTestimonial,
  VitalsLog,
  CalibrationGoals,
  WorkoutLibraryFilters,
  ChallengeWorkout,
  ChallengeItem,
  ProgramProgressItem,
  NutritionProfile
} from "../types";
import { calculateReadinessScore } from "../utils/readiness";
import { calculateNutritionProfile, recalculateNutritionProfileForUser } from "../utils/nutritionCalculator";
import { EXERCISES, Exercise, getExerciseGifUrl, AUTHENTIC_STRETCH_EXERCISES } from "../data/exercises";
import { PremiumChallenge, FLAGSHIP_CHALLENGES, getChallengeWorkouts } from "../data/challenges";
import { 
  setScheduleOverridesFromRemote, 
  purgeExerciseFromAllSchedules, 
  updateExerciseInAllSchedules, 
  addExerciseToProgramSchedule, 
  getScheduleOverrides 
} from "../utils/scheduleOverridesStore";
import { isExerciseMatch } from "../utils/exerciseMatching";
import {
  hydrateHiddenOverrideExercises,
  buildTombstoneMatcher,
  deriveExerciseNameFromEntry,
  inferExerciseMetadataFromName,
  isCustomExerciseId,
  hasCustomExPrefix,
  stripMediaFields,
  stripLegacyNonCustomExGifsFromSchedule,
  findExistingExerciseByGif,
  formatWorkoutExistsError,
  normalizeGifUrlForComparison
} from "../utils/exerciseHydration";
import { isRestrictedHomeWorkout } from "../utils/adminWorkoutCleaner";
import { sanitizeFormInstructions } from "../utils/formInstructions";
import {
  buildClientTimeContextPayload,
  getLocalDateKey,
  resolveUserTimeZone,
  setStoredTimeZone,
  subscribeLocalMidnightRollover
} from "../utils/timezone";
import { normalizeProgramCatalogKey } from "../constants/programCatalog";

export const NO_ACCOUNT_FOUND_MESSAGE = "No account found. Tap Get Started to join.";

export interface AuthFlowOptions {
  allowCreateAccount?: boolean;
}

export const DEFAULT_PROGRAM_PROGRESS: Record<string, ProgramProgressItem> = {
  "90_day_immortal": {
    programId: "90_day_immortal",
    programTitle: "Immortal 90-Day Challenge",
    category: "Elite Transformation",
    imageUrl: "/assets/programs/immortal-90-day.jpg",
    viewName: "immortal-90",
    enrolled: false,
    hasJoined: false,
    enrolledByUser: false,
    enrolledAt: new Date().toISOString(),
    currentDay: 1,
    currentWeek: 1,
    currentWorkoutIndex: 0,
    lastStoppedWorkoutName: "Day 1: Upper Body Power Split",
    lastStoppedWorkoutId: "90day-d1-ex1",
    lastStoppedAt: new Date().toISOString(),
    completedWorkoutIds: [],
    totalWorkouts: 90,
    progressPercent: 0
  },
  "belly_fat_shred": {
    programId: "belly_fat_shred",
    programTitle: "Belly Fat Shred System",
    category: "Core & Conditioning",
    imageUrl: "/assets/programs/belly-fat-shred.jpg",
    viewName: "belly-fat-shred",
    enrolled: false,
    hasJoined: false,
    enrolledByUser: false,
    enrolledAt: new Date().toISOString(),
    currentDay: 1,
    currentWeek: 1,
    currentWorkoutIndex: 0,
    lastStoppedWorkoutName: "Week 1 Day 1: HIIT Intervals & Midsection Stability",
    lastStoppedWorkoutId: "bf-w1-d1-ex1",
    lastStoppedAt: new Date().toISOString(),
    completedWorkoutIds: [],
    totalWorkouts: 150,
    progressPercent: 0
  },
  "lifestyle_academy": {
    programId: "lifestyle_academy",
    programTitle: "Programs & Academy",
    category: "Education & Technique",
    imageUrl: "/assets/programs/programs-academy.jpg",
    viewName: "lifestyle-academy",
    enrolled: false,
    hasJoined: false,
    enrolledByUser: false,
    enrolledAt: new Date().toISOString(),
    currentDay: 1,
    currentWeek: 1,
    currentWorkoutIndex: 0,
    lastStoppedWorkoutName: "Day 1: Posterior Chain & Back Restoration",
    lastStoppedWorkoutId: "lfa-d1-ex1",
    lastStoppedAt: new Date().toISOString(),
    completedWorkoutIds: [],
    totalWorkouts: 84,
    progressPercent: 0
  },
  "women_confidence": {
    programId: "women_confidence",
    programTitle: "Women Confidence Program",
    category: "Strength & Tone",
    imageUrl: "/assets/programs/women-confidence.jpg",
    viewName: "women-confidence",
    enrolled: false,
    hasJoined: false,
    enrolledByUser: false,
    enrolledAt: new Date().toISOString(),
    currentDay: 1,
    currentWeek: 1,
    currentWorkoutIndex: 0,
    lastStoppedWorkoutName: "Day 1: Glute & Posterior Kinetic Awakening",
    lastStoppedWorkoutId: "wc-d1-ex1",
    lastStoppedAt: new Date().toISOString(),
    completedWorkoutIds: [],
    totalWorkouts: 180,
    progressPercent: 0
  },
  "home_180": {
    programId: "home_180",
    programTitle: "180 Day Home Workout Challenge",
    category: "Home Bodyweight",
    imageUrl: "/assets/programs/home-workout-180-day.jpg",
    viewName: "home-workout-challenge",
    enrolled: false,
    hasJoined: false,
    enrolledByUser: false,
    enrolledAt: new Date().toISOString(),
    currentDay: 1,
    currentWeek: 1,
    currentWorkoutIndex: 0,
    lastStoppedWorkoutName: "Day 1: Upper Kinetic Foundation & Core Stability",
    lastStoppedWorkoutId: "hw-d1-ex1",
    lastStoppedAt: new Date().toISOString(),
    completedWorkoutIds: [],
    totalWorkouts: 180,
    progressPercent: 0
  },
  "posture_vitality": {
    programId: "posture_vitality",
    programTitle: "Posture Correction Challenge",
    category: "Biomechanics & Decompression",
    imageUrl: "/assets/programs/programs-academy.jpg",
    viewName: "posture-vitality",
    enrolled: false,
    hasJoined: false,
    enrolledByUser: false,
    enrolledAt: new Date().toISOString(),
    currentDay: 1,
    currentWeek: 1,
    currentWorkoutIndex: 0,
    lastStoppedWorkoutName: "Day 1: Spinal Decompression & Upper Thoracic Opening",
    lastStoppedWorkoutId: "pv-d1-ex1",
    lastStoppedAt: new Date().toISOString(),
    completedWorkoutIds: [],
    totalWorkouts: 30,
    progressPercent: 0
  }
};

// Structured info describing why a sign-in / login attempt failed, surfaced to the UI
// so users (and support) can see a specific, human-readable reason instead of a silent
// fallback to another screen.
export interface AuthErrorInfo {
  code: string;
  message: string;
  provider?: "google" | "apple" | "email";
  timestamp: string;
}

interface AppContextType {
  user: UserProfile | null;
  loading: boolean;
  profileLoaded: boolean;
  theme: "light" | "dark";
  themeMode: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (t: "light" | "dark" | ThemePreference) => void;
  setThemeMode: (mode: ThemePreference) => void;
  savedWorkouts: string[];
  activityLogs: ActivityLog[];
  weightLogs: WeightGoalLog[];
  transactions: PaystackTransaction[];
  chatMessages: ChatMessage[];
  exercises: Exercise[];
  isBlockedUser: boolean;
  authDatabaseError: string | null;
  setAuthDatabaseError: (err: string | null) => void;
  authError: AuthErrorInfo | null;
  clearAuthError: () => void;
  
  // Custom interactive models
  communityPosts: CommunityPost[];
  testimonials: Testimonial[];
  
  // Auth Functions
  loginWithGoogle: (opts?: AuthFlowOptions) => Promise<void>;
  loginWithApple: (opts?: AuthFlowOptions) => Promise<void>;
  signUpEmail: (email: string, pass: string, name: string, remember?: boolean, username?: string) => Promise<void>;
  loginEmail: (email: string, pass: string, remember?: boolean) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  
  // Profile Update Functions
  updateProfileDetails: (details: Partial<UserProfile>) => Promise<void>;
  completeOnboarding: (onboardingData: Partial<UserProfile>) => Promise<UserProfile>;
  updateAbsWorkoutPreference: (pref: "dedicated_day" | "cardio_abs" | "leg_day" | "smart_adaptive") => Promise<void>;
  
  // Workout Interactions
  toggleSaveWorkout: (exerciseId: string) => Promise<void>;
  logWorkoutCompletion: (
    exerciseId: string,
    reps: number,
    weight: number,
    notes?: string,
    options?: {
      id?: string;
      skipEmail?: boolean;
      exerciseName?: string;
      date?: string;
    }
  ) => Promise<void>;
  
  // Progress
  addWeightLogAction: (weight: number, bodyFat?: number) => Promise<void>;
  updateWaterIntake: (amountMl: number) => Promise<void>;
  
  // Subscriptions & Payments
  upgradeWithPaystack: (reference: string, plan?: "monthly" | "yearly" | "multi") => Promise<UserProfile | void>;
  syncNativeIapSubscription: (opts: { plan?: "monthly" | "yearly" | "multi"; restoreOnly?: boolean }) => Promise<{ cancelled?: boolean; restored: boolean; profile?: UserProfile }>;
  cancelSubscription: () => Promise<void>;
  
  // AI Coach Chat
  sendCoachMessage: (message: string, options?: { includeWarmup?: boolean }) => Promise<void>;
  clearCoachChat: () => void;
  
  // Community Forum & Testimonials
  addCommunityPost: (content: string, category: "Progress Picture" | "Workout Result" | "Transformation Story" | "Achievement" | "General Discussion" | "Challenge", imageUrl?: string) => Promise<void>;
  likePost: (postId: string) => Promise<void>;
  commentOnPost: (postId: string, commentContent: string) => Promise<void>;
  reportPost: (postId: string) => Promise<void>;
  moderatePost: (postId: string, action: "approve" | "delete") => Promise<void>;
  submitTestimonial: (category: "Weight Loss" | "Muscle Building" | "General Journey" | "Transformation Story", rating: number, content: string, beforeImageUrl?: string, afterImageUrl?: string) => Promise<void>;
  approveTestimonial: (testimonialId: string) => Promise<void>;
  deleteTestimonial: (testimonialId: string) => Promise<void>;

  // Custom Programs Context Fields
  customPrograms: CustomProgram[];
  saveCustomProgram: (program: Omit<CustomProgram, "userId" | "id" | "createdAt">) => Promise<void>;
  updateCustomProgram: (program: CustomProgram) => Promise<void>;
  deleteCustomProgram: (id: string) => Promise<void>;
  
  // Testimonial Popup & Management
  popupTestimonials: PopupTestimonial[];
  addPopupTestimonial: (t: Omit<PopupTestimonial, "id" | "created_at">) => Promise<void>;
  updatePopupTestimonial: (id: string, t: Partial<PopupTestimonial>) => Promise<void>;
  deletePopupTestimonial: (id: string) => Promise<void>;
  
  // Admin Workout & Media Operations
  adminTogglePremium: (exerciseId: string) => void;
  adminUpdateUserTier: (uid: string, level: "free" | "premium", tier: "monthly" | "yearly" | "none") => void;
  adminModifySubscription: (uid: string, action: "activate" | "extend" | "suspend" | "cancel" | "make_premium" | "make_free") => Promise<void>;
  adminSetUserAccountStatus: (uid: string, status: "active" | "deactivated") => Promise<void>;
  refreshAllSystemUsers: () => Promise<void>;
  allSystemUsers: UserProfile[];
  uploadExerciseMedia: (exerciseId: string, mediaUrl: string | null, mediaType?: "image" | "video") => Promise<void>;
  bulkDeleteExerciseMedia: (exerciseIds: string[]) => Promise<{ success: boolean; clearedCount: number }>;
  addExerciseToLibrary: (workout: Exercise) => Promise<void>;
  editExercise: (exerciseId: string, updates: Partial<Exercise>) => Promise<boolean>;
  addWorkout: (workout: Partial<Exercise> & { reuseIfExists?: boolean }) => Promise<Exercise>;
  setOptimisticExercise: (exercise: Exercise) => void;
  removeOptimisticExercise: (exerciseId: string) => void;
  deleteWorkout: (exerciseId: string, optionalName?: string) => Promise<boolean>;
  restoreDeletedExercise: (exerciseIdOrDocId: string, optionalName?: string) => Promise<{ success: boolean; exercise?: Exercise; error?: string }>;
  purgeImportedExercises: () => Promise<{ success: boolean; removedOverrides: number; deletedFirestoreDocs: number; deletedStorageFiles: number; preservedCustomCount: number; error?: string }>;

  // Challenges Management
  customChallenges: PremiumChallenge[];
  allChallenges: PremiumChallenge[];
  addCustomChallenge: (challenge: Partial<PremiumChallenge>) => Promise<PremiumChallenge>;
  updateCustomChallenge: (challengeId: string, updates: Partial<PremiumChallenge>) => Promise<boolean>;
  deleteCustomChallenge: (challengeId: string) => Promise<boolean>;
  
  // Weekly Reports
  weeklyReports: any[];
  loadWeeklyReports: () => Promise<void>;
  triggerWeeklyReportGeneration: () => Promise<void>;

  // Vitals Logs & Profile uploads
  vitalsLogs: VitalsLog[];
  calibrationGoals: CalibrationGoals;
  updateCalibrationGoalsAction: (goals: Partial<CalibrationGoals>) => Promise<void>;
  addVitalsLogAction: (
    vitalsDataOrRhr: number | {
      sleepDuration: number;
      hydrationGlasses?: number;
      restingHeartRate?: number;
      energyLevel?: number;
      notes?: string;
      date?: string;
    },
    sleepDuration?: number,
    date?: string
  ) => Promise<void>;
  deleteVitalsLogAction: (logId: string) => Promise<void>;
  updateProfilePicture: (photoURL: string) => Promise<void>;

  // Program Progress & Resume Tracking
  programProgress: Record<string, ProgramProgressItem>;
  activeProgramId: string | null;
  setActiveTrainingProgram: (programId: string, details?: Partial<ProgramProgressItem>) => Promise<void>;
  enrollProgram: (programId: string, details?: Partial<ProgramProgressItem>) => Promise<void>;
  updateProgramProgress: (programId: string, updates: Partial<ProgramProgressItem>) => Promise<void>;
  recordProgramStopPoint: (programId: string, workoutName: string, workoutId?: string, day?: number, week?: number, extra?: Partial<ProgramProgressItem>) => Promise<void>;
  markProgramWorkoutComplete: (programId: string, workoutId: string, nextWorkoutNameOrDay?: string | number, day?: number, week?: number) => Promise<void>;
  prepareNextProgramWorkout: (programId: string, completedDay: number, totalDays?: number) => void;
  resumeProgram: (programId: string) => void;
  getActiveEnrolledPrograms: () => ProgramProgressItem[];

  // Navigation / Switchboard State
  currentView: string;
  setView: (view: string) => void;
  replaceView: (view: string) => void;
  goBack: () => void;

  // Workout Library Filters & Centralized Search State
  workoutFilters: WorkoutLibraryFilters;
  setWorkoutFilters: (filters: Partial<WorkoutLibraryFilters>) => void;

  // Admin Request Helper
  getAdminHeaders: (forceRefresh?: boolean) => Promise<Record<string, string>>;

  // Settings Management
  resetAllSettings: () => Promise<boolean>;
}

const GLOBAL_APP_CONTEXT_KEY = "__AFH_APP_CONTEXT__";
const AppContext: React.Context<AppContextType | undefined> =
  (globalThis as any)[GLOBAL_APP_CONTEXT_KEY] ||
  ((globalThis as any)[GLOBAL_APP_CONTEXT_KEY] = createContext<AppContextType | undefined>(undefined));

interface AppAuthContextValue {
  user: UserProfile | null;
  loading: boolean;
}
const GLOBAL_APP_AUTH_KEY = "__AFH_APP_AUTH_CONTEXT__";
const AppAuthContext: React.Context<AppAuthContextValue | undefined> =
  (globalThis as any)[GLOBAL_APP_AUTH_KEY] ||
  ((globalThis as any)[GLOBAL_APP_AUTH_KEY] = createContext<AppAuthContextValue | undefined>(undefined));

interface AppNavContextValue {
  currentView: string;
  setView: (view: string) => void;
  replaceView: (view: string, direction?: 1 | -1) => void;
  goBack: () => void;
  theme: "light" | "dark";
  themeMode: ThemePreference;
  resolvedTheme: ResolvedTheme;
}
const GLOBAL_APP_NAV_KEY = "__AFH_APP_NAV_CONTEXT__";
const AppNavContext: React.Context<AppNavContextValue | undefined> =
  (globalThis as any)[GLOBAL_APP_NAV_KEY] ||
  ((globalThis as any)[GLOBAL_APP_NAV_KEY] = createContext<AppNavContextValue | undefined>(undefined));

const safeSetItem = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.warn(`localStorage Quota Exceeded for key "${key}". Gracefully falling back without crashing.`, error);
    try {
      // Clear a potentially huge element that is not absolutely critical to active user profile session
      if (key !== "fit_exercises") {
        localStorage.removeItem("fit_exercises");
        localStorage.setItem(key, value);
      }
    } catch (retryError) {
      console.warn("Critical: Retrying localStorage setItem after freeing space still failed:", retryError);
    }
  }
};

const extractLeanStoredExercises = (list: Exercise[]): Exercise[] =>
  (Array.isArray(list) ? list : []).filter(
    (ex) => Boolean(ex && ex.id && isCustomExerciseId(ex.id))
  );
const persistLeanExercises = (list: Exercise[]): void => {
  safeSetItem("fit_exercises", JSON.stringify(extractLeanStoredExercises(list)));
};

let exercisesPersistTimer: ReturnType<typeof setTimeout> | null = null;
const scheduleIdleExercisesPersist = (list: Exercise[]): void => {
  if (typeof window === "undefined") return;
  if (exercisesPersistTimer) clearTimeout(exercisesPersistTimer);
  exercisesPersistTimer = setTimeout(() => {
    exercisesPersistTimer = null;
    const writeNow = () => {
      persistLeanExercises(list);
    };
    if (typeof (window as any).requestIdleCallback === "function") {
      (window as any).requestIdleCallback(writeNow, { timeout: 1500 });
    } else {
      writeNow();
    }
  }, 350);
};

const ADMIN_EMAILS = [
  "alexfitnesshub@gmail.com",
  "muzikworld08@gmail.com",
  "admin@alexfitnesshub.com",
  "admin@alexfitness.com",
  "coach@alexfitness.com"
];

export const isEmailAdmin = (email?: string) => isAdminEmailAddress(email);

export { hasPaidAccess };

export const checkIsUserPremium = (u?: UserProfile | null): boolean => hasPaidAccess(u);

export const normalizeExerciseId = (id: string): string => {
  if (!id) return id;
  const cleaned = id.toLowerCase().trim();
  if (!cleaned.startsWith("exercise-")) return id;
  
  const prefixes = [
    "chest-", "back-", "shoulders-", "legs-", "biceps-", "triceps-", "forearms-", "abs-", "core-", "glutes-", "calves-",
    "cardio-", "hiit-", "calisthenics-", "home-workouts-", "gym-workouts-", "mobility-", "stretching-", "recovery-",
    "warm-up-", "cool-down-", "yoga-", "pilates-", "functional-training-", "military-style-fitness-"
  ];
  
  let stripped = cleaned.slice("exercise-".length);
  for (const prefix of prefixes) {
    if (stripped.startsWith(prefix)) {
      const remainder = stripped.slice(prefix.length);
      if (remainder) {
        stripped = remainder;
      }
    }
  }
  
  return `exercise-${stripped}`;
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [currentView, setViewInternal] = useState<string>(() => {
    const pathname = window.location.pathname;
    const searchParams = new URLSearchParams(window.location.search);
    const queryViewRaw = (searchParams.get("view") || "").trim();
    const isExplicitLogout = localStorage.getItem("fit_explicitly_logged_out") === "true";

    // Always honor explicit URL paths or ?view= deep links (e.g., from push notification clicks or PWA shortcuts)
    const resolvedQueryView =
      queryViewRaw && queryViewRaw !== "home"
        ? resolveViewFromPath(`/${queryViewRaw.replace(/^\/+/, "")}`)
        : "";
    const resolvedFromUrl =
      resolvedQueryView && resolvedQueryView !== "home"
        ? resolvedQueryView
        : resolveViewFromPath(pathname);

    const isExplicitAuthEntryPath =
      pathname === "/login" ||
      pathname === "/signin" ||
      pathname === "/signup" ||
      pathname === "/register" ||
      pathname === "/auth";

    if (!isExplicitAuthEntryPath && resolvedFromUrl !== "home") {
      return resolvedFromUrl;
    }

    // Returning signed-in user opening root, /home, or explicit auth route preserves Home Social Feed (or onboarding / attempted deep link)
    if (!isExplicitLogout) {
      const activeUid = localStorage.getItem("fit_active_uid");
      const lastUserStr = activeUid ? localStorage.getItem(`fit_user_${activeUid}`) : null;
      if (lastUserStr) {
        try {
          const parsed = JSON.parse(lastUserStr);
          if (parsed && parsed.uid) {
            const attempted = localStorage.getItem("fit_attempted_view");
            if (attempted && attempted !== "home" && attempted !== "login" && attempted !== "signin" && attempted !== "signup" && attempted !== "register" && attempted !== "auth") {
              return resolveGuardedNavigation(attempted, parsed, { allowPaywallTab: true }).targetView;
            }
            if (doesUserNeedOnboarding(parsed, true)) {
              return "start";
            }
            return isExplicitAuthEntryPath ? "home" : resolvedFromUrl;
          }
        } catch (e) {}
      }
    }

    return resolvedFromUrl;
  });

  const setView = useCallback((nextView: string) => {
    setViewInternal(nextView);
  }, []);

  const replaceView = useCallback((nextView: string, direction: 1 | -1 = 1) => {
    markNextNavigationReplace(direction);
    setViewInternal(nextView);
  }, []);

  const goBack = useCallback(() => {
    triggerAppBack();
  }, []);

  const [userState, setUserState] = useState<UserProfile | null>(() => {
    try {
      const isExplicitLogout = localStorage.getItem("fit_explicitly_logged_out") === "true";
      if (isExplicitLogout) return null;

      let activeUid = localStorage.getItem("fit_active_uid");
      let cachedUserStr = activeUid ? localStorage.getItem(`fit_user_${activeUid}`) : null;
      if (!cachedUserStr) {
        cachedUserStr = localStorage.getItem("fit_last_known_user") || localStorage.getItem("fit_active_user");
      }

      if (cachedUserStr) {
        const parsed = JSON.parse(cachedUserStr);
        if (parsed && (parsed.uid || parsed.email)) {
          if (!activeUid && parsed.uid) {
            localStorage.setItem("fit_active_uid", parsed.uid);
          }
          if (parsed.email) {
            localStorage.setItem("fit_saved_email", parsed.email);
          }
          const isAdmin = isEmailAdmin(parsed.email);
          const isPremium = isAdmin || checkIsUserPremium(parsed);
          return {
            ...parsed,
            role: isAdmin ? "admin" : (parsed.role === "admin" && !isAdmin ? "user" : (parsed.role || "user")),
            subscription: isPremium ? "premium" : "free",
            subscriptionStatus: isPremium ? "premium" : "free",
            isPremium: isPremium,
            premiumAccess: isPremium,
            subscriptionTier: isAdmin ? "yearly" : (parsed.subscriptionTier || "none")
          };
        }
      }
    } catch (e) {
      console.warn("Error parsing cached user profile on initial load:", e);
    }
    return null;
  });

  const verifiedDbAdminUidRef = useRef<string | null>(null);

  const setUser = (profileOrFn: UserProfile | null | ((prev: UserProfile | null) => UserProfile | null)) => {
    const applyAdminOverride = (profile: UserProfile | null): UserProfile | null => {
      if (!profile) return null;
      const isDbVerifiedAdmin = Boolean(profile.uid && verifiedDbAdminUidRef.current === profile.uid);
      const isAdmin = isEmailAdmin(profile.email) || isDbVerifiedAdmin;
      const isPremium = isAdmin || checkIsUserPremium(profile);
      return {
        ...profile,
        role: isAdmin ? "admin" : (profile.role === "admin" ? "user" : (profile.role || "user")),
        subscription: isPremium ? "premium" : "free",
        subscriptionStatus: isPremium ? "premium" : "free",
        isPremium: isPremium,
        premiumAccess: isPremium,
        accountType: isPremium ? (isAdmin ? "Admin Athlete" : "Premium Athlete") : (profile.accountType || "Free Athlete"),
        badge: isPremium ? (isAdmin ? "Admin Athlete" : "Premium Athlete") : (profile.badge || "Free Athlete"),
        subscriptionTier: isAdmin 
          ? "yearly" 
          : (profile.subscriptionTier === "none" || !profile.subscriptionTier ? (isPremium ? "monthly" : "none") : profile.subscriptionTier),
        subscriptionPlan: isPremium ? (profile.subscriptionPlan && profile.subscriptionPlan !== "none" ? profile.subscriptionPlan : "monthly") : "none"
      };
    };

    if (typeof profileOrFn === "function") {
      setUserState(prev => applyAdminOverride(profileOrFn(prev)));
    } else {
      const next = applyAdminOverride(profileOrFn);
      setUserState(next);
    }
  };

  // Sync active UID to localStorage outside React state updaters
  useEffect(() => {
    try {
      if (userState?.uid) {
        localStorage.setItem("fit_active_uid", userState.uid);
      } else {
        localStorage.removeItem("fit_active_uid");
      }
    } catch {}
  }, [userState?.uid]);

  const user = userState;
  const [loading, setLoading] = useState(false);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [themeMode, setThemeModeState] = useState<ThemePreference>(() => getStoredThemePreference());
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => getSystemResolvedTheme());
  const resolvedTheme: ResolvedTheme = resolveTheme(themeMode, systemTheme);
  const theme = resolvedTheme;
  const hasExplicitThemeChangeRef = React.useRef(false);
  const verifyingExistingAccountRef = React.useRef(false);
  const [savedWorkouts, setSavedWorkouts] = useState<string[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [weightLogs, setWeightLogs] = useState<WeightGoalLog[]>([]);
  const [vitalsLogs, setVitalsLogs] = useState<VitalsLog[]>([]);
  const [calibrationGoals, setCalibrationGoals] = useState<CalibrationGoals>(() => {
    const defaults: CalibrationGoals = {
      userId: "guest",
      dailyHydrationGoal: 10,
      dailySleepGoal: 8.0,
      targetReadinessScore: 85,
      targetRestingHeartRate: 60
    };
    try {
      const activeUid = localStorage.getItem("fit_active_uid");
      const key = activeUid ? `fit_calibration_goals_${activeUid}` : "fit_calibration_goals_guest";
      const stored = localStorage.getItem(key);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === "object") {
          return { ...defaults, ...parsed };
        }
      }
    } catch (e) {}
    return defaults;
  });
  const [transactions, setTransactions] = useState<PaystackTransaction[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [exercises, setExercisesState] = useState<Exercise[]>(() => {
    try {
      // One-time local cache sanitization: strip all imported non-custom_ex_ exercises & GIF caches
      try {
        if (typeof window !== "undefined" && window.localStorage && !localStorage.getItem("afh_purged_imported_exercises_v2")) {
          const rawEx = localStorage.getItem("fit_exercises");
          if (rawEx) {
            const parsedEx = JSON.parse(rawEx);
            if (Array.isArray(parsedEx)) {
              const onlyCustom = parsedEx.filter((ex: any) => ex && isCustomExerciseId(ex.id));
              localStorage.setItem("fit_exercises", JSON.stringify(onlyCustom));
            }
          }
          const rawOv = localStorage.getItem("fit_custom_exercise_overrides");
          if (rawOv) {
            const parsedOv = JSON.parse(rawOv);
            if (parsedOv && typeof parsedOv === "object") {
              const onlyCustomOv: Record<string, any> = {};
              for (const [k, v] of Object.entries<any>(parsedOv)) {
                if (isCustomExerciseId(k) && v && typeof v === "object") {
                  onlyCustomOv[k] = { ...v, id: v.id || k };
                }
              }
              localStorage.setItem("fit_custom_exercise_overrides", JSON.stringify(onlyCustomOv));
            }
          }
          const rawDel = localStorage.getItem("fit_deleted_exercises");
          if (rawDel) {
            const parsedDel = JSON.parse(rawDel);
            if (Array.isArray(parsedDel)) {
              const onlyCustomDel = parsedDel.filter((d: any) => typeof d === "string" && isCustomExerciseId(d));
              localStorage.setItem("fit_deleted_exercises", JSON.stringify(onlyCustomDel));
            }
          }
          AssetManifestService.pruneNonCustomEntries();
          localStorage.setItem("afh_purged_imported_exercises_v2", new Date().toISOString());
        }
      } catch {}

      let deletedSet = new Set<string>();
      try {
        const storedDel = localStorage.getItem("fit_deleted_exercises");
        if (storedDel) {
          const parsedDel = JSON.parse(storedDel);
          if (Array.isArray(parsedDel)) {
            parsedDel.forEach((d: string) => {
              if (d && isCustomExerciseId(d)) {
                deletedSet.add(d);
                deletedSet.add(d.toLowerCase().trim());
              }
            });
          }
        }
      } catch {}

      let cachedOverrides: Record<string, any> = {};
      try {
        const storedOverrides = localStorage.getItem("fit_custom_exercise_overrides");
        if (storedOverrides) {
          const rawOv = JSON.parse(storedOverrides);
          if (rawOv && typeof rawOv === "object") {
            for (const [k, v] of Object.entries<any>(rawOv)) {
              if (hasCustomExPrefix(k, v)) {
                const cid = isCustomExerciseId(v?.id) ? String(v.id).trim() : (isCustomExerciseId(v?.exerciseId) ? String(v.exerciseId).trim() : k);
                if (isCustomExerciseId(cid)) cachedOverrides[cid] = { ...v, id: cid };
              }
            }
          }
        }
      } catch {}

      const initialMap = new Map<string, Exercise>();
      const initialNameGifSet = new Set<string>();

      // 1. Merge custom_ex_* workouts from cached fit_exercises
      try {
        const cached = localStorage.getItem("fit_exercises");
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) {
            parsed.forEach((ex: any) => {
              if (!ex || !isCustomExerciseId(ex.id) || !ex.name) return;
              const exName = (ex.name || "").toLowerCase().trim();
              const normGif = normalizeGifUrlForComparison(ex.customMediaUrl || ex.gifUrl || ex.imageUrl);
              if (deletedSet.has(ex.id) || deletedSet.has(ex.id.toLowerCase())) return;
              if (!initialMap.has(ex.id)) {
                initialMap.set(ex.id, { ...ex, isCustom: true });
                if (exName) initialNameGifSet.add(`${exName}::${normGif}`);
              }
            });
          }
        }
      } catch {}

      // 2. Merge custom_ex_* exercises from cachedOverrides
      Object.keys(cachedOverrides).forEach(key => {
        if (!isCustomExerciseId(key)) return;
        const val = cachedOverrides[key];
        if (val && typeof val === "object" && val.name && !deletedSet.has(key) && val.isDeleted !== true) {
          const valName = (val.name || "").toLowerCase().trim();
          const normGif = normalizeGifUrlForComparison(val.customMediaUrl || val.gifUrl || val.imageUrl);
          if (!initialMap.has(key)) {
            initialMap.set(key, {
              id: key,
              category: "Gym Workouts",
              difficulty: "Intermediate",
              muscleGroups: ["Chest"],
              equipment: ["Dumbbells"],
              recommendedSets: "3-4",
              recommendedReps: "10-12",
              recommendedSetsReps: "3-4 Sets x 10-12 Reps",
              isCustom: true,
              ...val
            } as Exercise);
            if (valName) initialNameGifSet.add(`${valName}::${normGif}`);
          }
        }
      });

      // 3. Hydrate any custom_ex_* override records lacking full metadata
      const isInitUsableMedia = (u: any): u is string => {
        if (!u || typeof u !== "string") return false;
        const t = u.trim().toLowerCase();
        return Boolean(t && t !== "none" && t !== "deleted" && t !== "null");
      };
      const hydratedCustom = hydrateHiddenOverrideExercises(
        cachedOverrides,
        [],
        deletedSet,
        isInitUsableMedia,
        getExerciseGifUrl
      );
      hydratedCustom.forEach(hydratedEx => {
        if (!isCustomExerciseId(hydratedEx.id)) return;
        const hName = (hydratedEx.name || "").toLowerCase().trim();
        const hGif = normalizeGifUrlForComparison(hydratedEx.customMediaUrl || hydratedEx.gifUrl || hydratedEx.imageUrl);
        const key = `${hName}::${hGif}`;
        if (!initialMap.has(hydratedEx.id) && (!hName || !initialNameGifSet.has(key))) {
          initialMap.set(hydratedEx.id, hydratedEx);
          if (hName) initialNameGifSet.add(key);
        }
      });

      return Array.from(initialMap.values());
    } catch (e) {
      return [];
    }
  });
  const [customPrograms, setCustomPrograms] = useState<CustomProgram[]>([]);
  const [isBlockedUser, setIsBlockedUser] = useState(false);
  const [authDatabaseError, setAuthDatabaseError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<AuthErrorInfo | null>(null);
  const clearAuthError = () => setAuthError(null);

  // Builds a structured, user-facing explanation for any Firebase Auth (or generic) error.
  const describeAuthError = (err: any, provider: "google" | "apple" | "email"): AuthErrorInfo => {
    const code = err?.code || "unknown";
    let message = "An authentication error occurred. Please try again.";
    switch (code) {
      case "auth/unauthorized-domain": {
        const host = typeof window !== "undefined" ? window.location.hostname : "this domain";
        message = `Preview domain "${host}" isn't authorized for Google/Apple sign-in yet. Add "${host}" in Firebase Authentication → Settings → Authorized domains, or sign in with Email/Password.`;
        break;
      }
      case "auth/operation-not-allowed":
        message = `${provider === "google" ? "Google" : provider === "apple" ? "Apple" : "This"} sign-in isn't enabled for this app yet. Please contact support.`;
        break;
      case "auth/account-exists-with-different-credential":
        message = "An account already exists with this email using a different sign-in method. Try signing in with Email/Password instead.";
        break;
      case "auth/popup-blocked":
      case "auth/popup-closed-by-user":
      case "auth/cancelled-popup-request":
        message = "The sign-in window was closed or blocked before it could finish. Please try again.";
        break;
      case "auth/web-storage-unsupported":
      case "auth/operation-not-supported-in-this-environment":
        message = "Your browser is blocking the storage this sign-in method needs (common in Safari with 'Prevent Cross-Site Tracking' or Private Browsing). Please disable that setting for this site, or use Email/Password.";
        break;
      case "auth/network-request-failed":
        message = "Network connection failed while signing in. Please check your internet connection and try again.";
        break;
      case "auth/user-disabled":
        message = "This account has been disabled. Please contact support.";
        break;
      case "auth/invalid-credential":
        message = "Your sign-in session expired or was invalid. Please try again.";
        break;
      case "auth/account-not-found":
      case "auth/user-not-found":
        message = NO_ACCOUNT_FOUND_MESSAGE;
        break;
      case "auth/too-many-requests":
        message = "Too many attempts. Please wait a few minutes before trying again.";
        break;
      default:
        message = err?.message || message;
    }
    console.warn(`[Auth Failure][${provider}] code=${code}`, err);
    return { code, message, provider, timestamp: new Date().toISOString() };
  };

  const [workoutFilters, setWorkoutFiltersState] = useState<WorkoutLibraryFilters>(() => {
    const defaults = {
      searchQuery: "",
      selectedCategory: "All",
      selectedDifficulty: "All",
      selectedMuscleGroup: "All",
      selectedEquipment: "All",
      selectedExerciseType: "All",
      selectedTrainingGoal: "All",
      activeBrowseTab: "all" as const,
      selectedEnvironment: "all" as const
    };
    try {
      const activeUid = localStorage.getItem("fit_active_uid");
      const key = activeUid ? `fit_workout_filters_${activeUid}` : "fit_workout_filters_guest";
      const stored = localStorage.getItem(key);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === "object") {
          return {
            searchQuery: typeof parsed.searchQuery === "string" ? parsed.searchQuery : defaults.searchQuery,
            selectedCategory: typeof parsed.selectedCategory === "string" ? parsed.selectedCategory : defaults.selectedCategory,
            selectedDifficulty: typeof parsed.selectedDifficulty === "string" ? parsed.selectedDifficulty : defaults.selectedDifficulty,
            selectedMuscleGroup: typeof parsed.selectedMuscleGroup === "string" ? parsed.selectedMuscleGroup : defaults.selectedMuscleGroup,
            selectedEquipment: typeof parsed.selectedEquipment === "string" ? parsed.selectedEquipment : defaults.selectedEquipment,
            selectedExerciseType: typeof parsed.selectedExerciseType === "string" ? parsed.selectedExerciseType : defaults.selectedExerciseType,
            selectedTrainingGoal: typeof parsed.selectedTrainingGoal === "string" ? parsed.selectedTrainingGoal : defaults.selectedTrainingGoal,
            activeBrowseTab: (parsed.activeBrowseTab === "bodyparts" || parsed.activeBrowseTab === "cardio" || parsed.activeBrowseTab === "mobility" || parsed.activeBrowseTab === "programs" || parsed.activeBrowseTab === "all") ? parsed.activeBrowseTab : defaults.activeBrowseTab,
            selectedEnvironment: (parsed.selectedEnvironment === "home" || parsed.selectedEnvironment === "gym") ? parsed.selectedEnvironment : defaults.selectedEnvironment
          };
        }
      }
    } catch (e) {}
    return defaults;
  });

  // Admin view datasets (fallback analytics)
  const [allSystemUsers, setAllSystemUsers] = useState<UserProfile[]>(() => {
    try {
      const stored = localStorage.getItem("all_system_users");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return [];
  });
  const [weeklyReports, setWeeklyReports] = useState<any[]>([]);

  // Community & Testimonial states
  const [communityPosts, setCommunityPosts] = useState<CommunityPost[]>([]);
  const [testimonials, setTestimonials] = useState<Testimonial[]>([]);
  const [popupTestimonials, setPopupTestimonials] = useState<PopupTestimonial[]>([]);

  // Challenges state (7 Flagship + Admin Custom Created)
  const [customChallenges, setCustomChallenges] = useState<PremiumChallenge[]>(() => {
    try {
      const stored = localStorage.getItem("fit_custom_challenges");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  });

  // Program Progress & Resume Tracking state
  const [programProgress, setProgramProgressState] = useState<Record<string, ProgramProgressItem>>(() => {
    try {
      const activeUid = localStorage.getItem("fit_active_uid");
      const key = activeUid ? `fit_program_progress_${activeUid}` : "fit_program_progress_guest";
      const stored = localStorage.getItem(key);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === "object") {
          return { ...DEFAULT_PROGRAM_PROGRESS, ...parsed };
        }
      }
    } catch (e) {}
    return DEFAULT_PROGRAM_PROGRESS;
  });

  const allChallenges = React.useMemo(() => {
    const map = new Map<string, PremiumChallenge>();
    FLAGSHIP_CHALLENGES.forEach(fc => map.set(fc.id, fc));
    customChallenges.forEach(cc => {
      if (cc && cc.id) {
        map.set(cc.id, cc);
      }
    });
    return Array.from(map.values());
  }, [customChallenges]);

  // Reliable admin request headers helper
  const getAdminHeaders = useCallback(async (forceRefresh: boolean = false): Promise<Record<string, string>> => {
    const token = await getFirebaseIdToken(forceRefresh);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    return headers;
  }, []);

  // Synchronize registered user accounts from Backend Admin API + Firestore (admins only)
  const refreshAllSystemUsers = async () => {
    const isAdminUser = user?.role === "admin" || (user?.email ? isEmailAdmin(user.email) : false);
    if (!isAdminUser) return;

    const mergedByUid = new Map<string, UserProfile>();
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/admin/users", { headers });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        if (Array.isArray(data?.users)) {
          for (const u of data.users) {
            if (u && u.uid) mergedByUid.set(u.uid, u as UserProfile);
          }
        }
      }
    } catch (apiErr) {
      console.warn("Could not fetch users from Admin API:", apiErr);
    }

    const authUid = !isMockFirebase ? getVerifiedFirebaseUid(user?.uid) : null;
    if (!isMockFirebase && authUid) {
      try {
        const snap = await getDocs(query(collection(db, "users"), limit(500)));
        recordFirestoreRead("users", snap.size || 1);
        recordFirestoreSuccess();
        if (!snap.empty) {
          snap.forEach(d => {
            const u = d.data() as UserProfile;
            if (u && (u.uid || d.id)) {
              const uid = u.uid || d.id;
              const existing = mergedByUid.get(uid);
              if (!existing) {
                mergedByUid.set(uid, { ...u, uid });
              } else {
                const existingTs = String((existing as any).updatedAt || (existing as any).createdAt || "");
                const incomingTs = String((u as any).updatedAt || (u as any).createdAt || "");
                mergedByUid.set(
                  uid,
                  incomingTs >= existingTs
                    ? { ...existing, ...u, uid }
                    : { ...u, ...existing, uid }
                );
              }
            }
          });
        }
      } catch (err: any) {
        recordFirestoreError("users", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
        console.warn("Could not fetch users from Firestore:", err);
      }
    }

    if (mergedByUid.size > 0) {
      const list = Array.from(mergedByUid.values()).sort((a, b) => {
        const tsA = String((a as any).createdAt || (a as any).updatedAt || (a as any).onboardingCompletedAt || "");
        const tsB = String((b as any).createdAt || (b as any).updatedAt || (b as any).onboardingCompletedAt || "");
        return tsB.localeCompare(tsA);
      });
      setAllSystemUsers(list);
      safeSetItem("all_system_users", JSON.stringify(list));
    }
  };

  useEffect(() => {
    refreshAllSystemUsers();
  }, [user?.role, user?.email]);


  // Live OS prefers-color-scheme listener & DOM theme synchronization
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handleMediaChange = (e?: MediaQueryListEvent) => {
      const nextSys: ResolvedTheme = (e ? e.matches : mq.matches) ? "dark" : "light";
      setSystemTheme(nextSys);
    };
    handleMediaChange();
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", handleMediaChange);
      return () => mq.removeEventListener("change", handleMediaChange);
    }
    if (typeof (mq as any).addListener === "function") {
      (mq as any).addListener(handleMediaChange);
      return () => (mq as any).removeListener(handleMediaChange);
    }
  }, []);

  useEffect(() => {
    applyResolvedThemeToDocument(resolvedTheme, themeMode);
  }, [resolvedTheme, themeMode]);

  // Hydrate themePreference from authenticated user's Firestore profile when available
  useEffect(() => {
    const cloudPref = user?.themePreference;
    if (user?.uid && isValidThemePreference(cloudPref) && !hasExplicitThemeChangeRef.current) {
      setThemeModeState(cloudPref);
    }
  }, [user?.uid, user?.themePreference]);

  // Fetch and sync custom exercise overrides from Firestore and local Express server JSON file
  useEffect(() => {
    const fetchCustomDatabaseOverrides = async () => {
      try {
        // 0a. One-time client localStorage cleanup: delete all legacy non-custom_ex_ GIFs
        try {
          if (!localStorage.getItem("afh_purged_non_custom_ex_gifs_v1")) {
            const rawOvr = localStorage.getItem("fit_custom_exercise_overrides");
            if (rawOvr) {
              const parsedOvr = JSON.parse(rawOvr);
              if (parsedOvr && typeof parsedOvr === "object") {
                const cleanedOvr: Record<string, any> = {};
                for (const [k, v] of Object.entries<any>(parsedOvr)) {
                  if (!v || typeof v !== "object") continue;
                  const id = String(v.id || v.exerciseId || "");
                  if (k.startsWith("custom_ex_") || id.startsWith("custom_ex_")) {
                    cleanedOvr[k] = v;
                  } else {
                    cleanedOvr[k] = stripMediaFields(v);
                  }
                }
                localStorage.setItem("fit_custom_exercise_overrides", JSON.stringify(cleanedOvr));
              }
            }
            const rawEx = localStorage.getItem("fit_exercises");
            if (rawEx) {
              const parsedEx = JSON.parse(rawEx);
              if (Array.isArray(parsedEx)) {
                const cleanedEx = parsedEx.map((ex: any) =>
                  ex && typeof ex === "object" && !String(ex.id || "").startsWith("custom_ex_")
                    ? { ...stripMediaFields(ex), gifUrl: "", imageUrl: "", customMediaUrl: "" }
                    : ex
                );
                localStorage.setItem("fit_exercises", JSON.stringify(cleanedEx));
              }
            }
            const rawSched = localStorage.getItem("fit_program_schedule_overrides");
            if (rawSched) {
              const parsedSched = JSON.parse(rawSched);
              if (parsedSched && typeof parsedSched === "object") {
                const cleanedSched = stripLegacyNonCustomExGifsFromSchedule(parsedSched, true);
                localStorage.setItem("fit_program_schedule_overrides", JSON.stringify(cleanedSched));
              }
            }
            localStorage.setItem("afh_purged_non_custom_ex_gifs_v1", "1");
          }
        } catch {}

        // 0b. Load cached localStorage overrides
        let localOverrides: Record<string, any> = {};
        try {
          const stored = localStorage.getItem("fit_custom_exercise_overrides");
          if (stored) localOverrides = JSON.parse(stored);
        } catch {}

        // 1. Query cached Express custom-media endpoint first (already cloud-hydrated in RAM);
        // fall back to direct Firestore reads only if server endpoint returns empty or fails
        let serverOverrides: Record<string, any> = {};
        let serverDeletedIds: string[] = [];
        let persistentMediaOverrides: Record<string, any> = {};
        const firestoreOverrides: Record<string, any> = {};
        const firestoreDeletedIds: string[] = [];
        let serverSuccess = false;

        try {
          const mediaCtrl = new AbortController();
          const mediaTimer = setTimeout(() => mediaCtrl.abort(), 1600);
          try {
            const apiRes = await fetch("/api/exercises/custom-media", { signal: mediaCtrl.signal });
            const apiData = await apiRes.json();
            if (apiData.success && apiData.overrides) {
              serverOverrides = apiData.overrides;
              serverSuccess = Object.keys(serverOverrides).length > 0;
            }
            if (apiData.success && Array.isArray(apiData.deletedExerciseIds)) {
              serverDeletedIds = apiData.deletedExerciseIds;
            }
          } finally {
            clearTimeout(mediaTimer);
          }
        } catch (sErr) {
          console.warn("Server overrides fetch warning:", sErr);
        }

        if (!serverSuccess && !isMockFirebase) {
          try {
            persistentMediaOverrides = await Promise.race([
              import("../utils/mediaStorageService").then(({ fetchAllExerciseMediaFromDatabase }) =>
                fetchAllExerciseMediaFromDatabase()
              ),
              new Promise<Record<string, any>>(resolve => setTimeout(() => resolve({}), 1500))
            ]);
          } catch (pErr) {
            console.warn("Persistent media fetch warning:", pErr);
          }
          try {
            const FALLBACK_CACHE_KEY = "afh_ex_fallback_ts";
            let shouldQueryFallback = true;
            try {
              const lastTs = Number(sessionStorage.getItem(FALLBACK_CACHE_KEY) || "0");
              if (lastTs > 0 && Date.now() - lastTs < 3 * 60 * 1000) {
                shouldQueryFallback = false;
              }
            } catch {}

            if (shouldQueryFallback) {
              try {
                sessionStorage.setItem(FALLBACK_CACHE_KEY, String(Date.now()));
              } catch {}
              for (const colName of ["exercises", "generated_exercises"]) {
                const colSnap = await Promise.race([
                  getDocs(query(collection(db, colName), limit(300))),
                  new Promise<null>(resolve => setTimeout(() => resolve(null), 1500))
                ]);
                if (colSnap) {
                  recordFirestoreRead(colName, colSnap.size || 1);
                  recordFirestoreSuccess();
                  colSnap.forEach((docSnap: any) => {
                    const docData = docSnap.data();
                    const canonicalDocId = isCustomExerciseId(docData?.id)
                      ? String(docData.id).trim()
                      : docSnap.id;
                    if (docData?.isDeleted) {
                      if (isCustomExerciseId(canonicalDocId)) firestoreDeletedIds.push(canonicalDocId);
                    } else if (isCustomExerciseId(canonicalDocId) && docData && (docData.name || docData.customMediaUrl || docData.gifUrl)) {
                      firestoreOverrides[canonicalDocId] = { ...docData, id: canonicalDocId };
                    }
                  });
                }
              }
            }
          } catch (fsErr: any) {
            recordFirestoreError("exercises", String(fsErr?.code || "unknown"), String(fsErr?.message || fsErr), isQuotaErrorObject(fsErr));
            console.warn("Firestore exercises fallback notice:", fsErr);
          }
        }

        const isUsableMedia = (u: any): u is string => {
          if (!u || typeof u !== "string") return false;
          const t = u.trim().toLowerCase();
          return Boolean(t && t !== "none" && t !== "deleted" && t !== "null");
        };
        const stripPlaceholderMedia = (obj: Record<string, any>) => {
          const cleaned = { ...obj };
          delete cleaned.isMediaDeleted;
          const valid = [cleaned.customMediaUrl, cleaned.gifUrl, cleaned.imageUrl].find(isUsableMedia);
          if (valid) {
            cleaned.customMediaUrl = valid;
            cleaned.gifUrl = valid;
            cleaned.imageUrl = valid;
          } else {
            for (const f of ["customMediaUrl", "gifUrl", "imageUrl", "originalUrlOrBase64"]) {
              if (f in cleaned && !isUsableMedia(cleaned[f])) {
                delete cleaned[f];
              }
            }
          }
          return cleaned;
        };

        // Deep merge strictly for custom_ex_* records: imported non-custom keys are ignored and purged
        const normalizeCustomMap = (rawMap: Record<string, any>): Record<string, any> => {
          const out: Record<string, any> = {};
          for (const [k, v] of Object.entries<any>(rawMap || {})) {
            if (!v || typeof v !== "object") continue;
            const cid = isCustomExerciseId(v.id)
              ? String(v.id).trim()
              : isCustomExerciseId(v.exerciseId)
              ? String(v.exerciseId).trim()
              : isCustomExerciseId(k)
              ? k.trim()
              : "";
            if (!isCustomExerciseId(cid)) continue;
            out[cid] = { ...(out[cid] || {}), ...v, id: cid };
          }
          return out;
        };

        const safeLocalMap = normalizeCustomMap(localOverrides);
        const safePersistentMap = normalizeCustomMap(persistentMediaOverrides);
        const safeServerMap = normalizeCustomMap(serverOverrides);
        const safeFirestoreMap = normalizeCustomMap(firestoreOverrides);

        const allOverrideKeys = new Set([
          ...Object.keys(safeLocalMap),
          ...Object.keys(safePersistentMap),
          ...Object.keys(safeServerMap),
          ...Object.keys(safeFirestoreMap)
        ]);
        const mergedOverrides: Record<string, any> = {};
        allOverrideKeys.forEach(k => {
          if (!isCustomExerciseId(k)) return;
          const localEntry = stripPlaceholderMedia(safeLocalMap[k] || {});
          const persistentEntry = stripPlaceholderMedia(safePersistentMap[k] || {});
          const serverEntry = stripPlaceholderMedia(safeServerMap[k] || {});
          const firestoreEntry = stripPlaceholderMedia(safeFirestoreMap[k] || {});

          const safeLocalEntry =
            (k in safeServerMap && !isUsableMedia(serverEntry.gifUrl) && !isUsableMedia(serverEntry.customMediaUrl))
              ? stripMediaFields(localEntry)
              : localEntry;

          mergedOverrides[k] = stripPlaceholderMedia({
            ...safeLocalEntry,
            ...persistentEntry,
            ...serverEntry,
            ...firestoreEntry,
            id: k
          });
        });

        // Persist combined custom_ex_* overrides cleanly off the critical frame
        setTimeout(() => {
          try {
            localStorage.setItem("fit_custom_exercise_overrides", JSON.stringify(mergedOverrides));
          } catch {}
        }, 150);

        let localDeleted: string[] = [];
        try {
          const raw = localStorage.getItem("fit_deleted_exercises");
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              localDeleted = parsed.filter((d: any) => typeof d === "string" && isCustomExerciseId(d));
            }
          }
        } catch {}

        const activeDeletedIds = new Set<string>(
          [...serverDeletedIds, ...firestoreDeletedIds, ...localDeleted].filter((id) => isCustomExerciseId(id))
        );
        const isTombstoned = buildTombstoneMatcher(activeDeletedIds);

        setExercisesState(prev => {
          // STRICT RULE: Only custom exercises starting with "custom_ex_" remain in the library
          const customMap = new Map<string, Exercise>();
          const seenNameGif = new Set<string>();
          const hydratedCustoms = hydrateHiddenOverrideExercises(
            mergedOverrides,
            [],
            activeDeletedIds,
            isUsableMedia,
            getExerciseGifUrl
          );
          for (const exItem of hydratedCustoms) {
            if (!isCustomExerciseId(exItem.id)) continue;
            const normName = (exItem.name || "").toLowerCase().trim();
            const normGif = normalizeGifUrlForComparison(exItem.customMediaUrl || exItem.gifUrl || exItem.imageUrl);
            const key = `${normName}::${normGif}`;
            if (!normName || seenNameGif.has(key) || customMap.has(exItem.id)) continue;
            seenNameGif.add(key);
            customMap.set(exItem.id, exItem);
          }

          // Retain genuine admin-added custom_ex_* exercises from in-memory state
          prev.forEach(p => {
            if (!p || !isCustomExerciseId(p.id) || !p.name) return;
            const normName = (p.name || "").toLowerCase().trim();
            if (isTombstoned(p.id, p.name)) return;
            const normGif = normalizeGifUrlForComparison(p.customMediaUrl || p.gifUrl || p.imageUrl);
            const key = `${normName}::${normGif}`;

            if (!seenNameGif.has(key) && !customMap.has(p.id)) {
              seenNameGif.add(key);
              customMap.set(p.id, { ...p, name: p.name.trim(), isCustom: true });
            } else if (customMap.has(p.id)) {
              const existing = customMap.get(p.id)!;
              customMap.set(p.id, { ...p, ...existing, isCustom: true });
            }
          });

          // Recover genuine admin-added custom_ex_* exercises from localStorage
          try {
            const rawStored = localStorage.getItem("fit_exercises");
            if (rawStored) {
              const parsedRaw = JSON.parse(rawStored) as Exercise[];
              if (Array.isArray(parsedRaw)) {
                parsedRaw.forEach(p => {
                  if (!p || !isCustomExerciseId(p.id) || !p.name) return;
                  const normName = (p.name || "").toLowerCase().trim();
                  if (isTombstoned(p.id, p.name)) return;
                  const normGif = normalizeGifUrlForComparison(p.customMediaUrl || p.gifUrl || p.imageUrl);
                  const key = `${normName}::${normGif}`;

                  if (!seenNameGif.has(key) && !customMap.has(p.id)) {
                    seenNameGif.add(key);
                    customMap.set(p.id, { ...p, isCustom: true });
                  }
                });
              }
            }
          } catch {}

          const finalExercises = Array.from(customMap.values());
          scheduleIdleExercisesPersist(finalExercises);
          return finalExercises;
        });

      } catch (err) {
        console.warn("Error loading customized exercises overrides (falling back):", err);
      }
    };

    let cancelled = false;
    let idleId: number | null = null;
    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      const run = () => {
        if (!cancelled) void fetchCustomDatabaseOverrides();
      };
      if (typeof (window as any).requestIdleCallback === "function") {
        idleId = (window as any).requestIdleCallback(run, { timeout: 1500 });
      } else {
        run();
      }
    }, 600);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (idleId !== null && typeof (window as any).cancelIdleCallback === "function") {
        (window as any).cancelIdleCallback(idleId);
      }
    };
  }, [isMockFirebase]);

  // Real-time listener for Firestore custom exercise overrides & challenges
  useEffect(() => {
    let cancelled = false;
    // Initial fetch for challenges from server API
    const fetchServerChallenges = async () => {
      try {
        const res = await fetch("/api/challenges");
        if (res.ok && !cancelled) {
          const data = await res.json();
          if (data.success && Array.isArray(data.challenges) && data.challenges.length > 0) {
            setCustomChallenges(data.challenges);
            safeSetItem("fit_custom_challenges", JSON.stringify(data.challenges));
          }
        }
      } catch (e) {
        console.warn("Could not fetch server challenges:", e);
      }
    };
    void fetchServerChallenges();

    if (isMockFirebase || isFirestoreQuotaExhausted()) {
      return () => {
        cancelled = true;
      };
    }

    const isAdminCatalogLive =
      Boolean(user && (user.role === "admin" || (user.email && isEmailAdmin(user.email)))) ||
      currentView === "admin" ||
      currentView === "workout-generator";

    let cleanupListeners: (() => void) | null = null;
    const attachTimer = setTimeout(() => {
      if (cancelled || isFirestoreQuotaExhausted()) return;
      try {
      // 1. Exercise & generated_exercises snapshot processor
      const handleCollectionSnapshot = (snap: any, _forceCustom = false) => {
        if (snap.empty) return;
        const firestoreMap: Record<string, Partial<Exercise>> = {};
        const deletedInSnap = new Set<string>();
        const newExercises: Exercise[] = [];

        snap.docs.forEach((docSnap: any) => {
          const d = docSnap.data() as any;
          const canonicalDocId = isCustomExerciseId(d?.id) ? String(d.id).trim() : docSnap.id;
          // Ignore all imported/non-custom_ex_ documents so they never re-populate the library
          if (!isCustomExerciseId(canonicalDocId)) return;

          if (d?.isDeleted === true) {
            deletedInSnap.add(canonicalDocId);
            if (d.name) deletedInSnap.add(String(d.name).toLowerCase().trim());
            if (d.exerciseName) deletedInSnap.add(String(d.exerciseName).toLowerCase().trim());
            return;
          }
          if (d) {
            const derivedName = deriveExerciseNameFromEntry(canonicalDocId, d);
            firestoreMap[canonicalDocId] = d;
            if (derivedName) {
              const meta = inferExerciseMetadataFromName(derivedName, d);
              const explicitMedia = [d.customMediaUrl, d.gifUrl, d.imageUrl].find(
                (u: any) => typeof u === "string" && u.trim() && !["none", "deleted", "null"].includes(u.trim().toLowerCase())
              ) || "";
              const resolvedGif = explicitMedia || "";
              newExercises.push({
                id: canonicalDocId,
                name: meta.name,
                muscleGroups: meta.muscleGroups,
                difficulty: d.difficulty || "Intermediate",
                instructions: d.instructions || ["Perform with proper form."],
                equipment: meta.equipment,
                category: meta.category,
                categories: meta.categories,
                commonMistakes: d.commonMistakes || [],
                safetyTips: d.safetyTips || [],
                alternativeExercises: d.alternativeExercises || [],
                progressionVariations: d.progressionVariations || [],
                isPremium: d.isPremium !== undefined ? Boolean(d.isPremium) : true,
                startingPosition: d.startingPosition || "",
                movementExecution: d.movementExecution || "",
                finishingPosition: d.finishingPosition || "",
                regressionVariations: d.regressionVariations || [],
                musclesWorked: d.musclesWorked || meta.muscleGroups,
                gifUrl: resolvedGif,
                imageUrl: resolvedGif,
                customMediaUrl: typeof d.customMediaUrl === "string" && d.customMediaUrl.trim() && !["none", "deleted", "null"].includes(d.customMediaUrl.trim().toLowerCase()) ? d.customMediaUrl : "",
                customMediaType: d.customMediaType || "image",
                description: d.description || "",
                duration: d.duration || "45s",
                recommendedSets: d.recommendedSets || "3",
                recommendedReps: d.recommendedReps || "10-12",
                recommendedSetsReps: d.recommendedSetsReps || `${d.recommendedSets || '3'} Sets x ${d.recommendedReps || '10-12'} Reps`,
                restTime: d.restTime || "60s",
                caloriesBurned: d.caloriesBurned || 110,
                benefits: d.benefits || [],
                trainerTips: d.trainerTips || "",
                safetyNotes: d.safetyNotes || "",
                isCustom: true
              });
            }
          }
        });

        setExercisesState(prev => {
          let changed = deletedInSnap.size > 0;
          const filteredPrev = prev.filter(
            ex => isCustomExerciseId(ex.id) && !deletedInSnap.has(ex.id) && !deletedInSnap.has((ex.name || "").toLowerCase().trim())
          );
          if (filteredPrev.length !== prev.length) changed = true;

          const updatedIdSet = new Set<string>();
          const updatedNameGifSet = new Set<string>();

          const updated = filteredPrev.map(ex => {
            if (ex.id) updatedIdSet.add(ex.id);
            const exNorm = (ex.name || "").toLowerCase().trim();
            const exGifNorm = normalizeGifUrlForComparison(ex.customMediaUrl || ex.gifUrl || ex.imageUrl);
            if (exNorm) updatedNameGifSet.add(`${exNorm}::${exGifNorm}`);

            const override = firestoreMap[ex.id];
            if (override) {
              const nextSetsReps = override.recommendedSetsReps ||
                (override.recommendedSets || override.recommendedReps ? `${override.recommendedSets || ex.recommendedSets || '3'} Sets x ${override.recommendedReps || ex.recommendedReps || '10-12'} Reps` : ex.recommendedSetsReps);
              const exAny = ex as Record<string, any>;
              let differs = nextSetsReps !== ex.recommendedSetsReps;
              if (!differs) {
                for (const k of Object.keys(override)) {
                  if (k === "updatedAt" || k === "createdAt") continue;
                  const ov = (override as any)[k];
                  if (typeof ov !== "object" && exAny[k] !== ov) {
                    differs = true;
                    break;
                  }
                }
              }
              if (!differs) return ex;
              changed = true;
              return {
                ...ex,
                ...override,
                recommendedSetsReps: nextSetsReps
              };
            }
            return ex;
          });

          for (const newEx of newExercises) {
            const newNorm = newEx.name.toLowerCase().trim();
            const newGifNorm = normalizeGifUrlForComparison(newEx.customMediaUrl || newEx.gifUrl || newEx.imageUrl);
            const key = `${newNorm}::${newGifNorm}`;
            if (!deletedInSnap.has(newEx.id) && !deletedInSnap.has(newNorm) && !updatedIdSet.has(newEx.id) && !updatedNameGifSet.has(key)) {
              updated.unshift(newEx);
              updatedIdSet.add(newEx.id);
              updatedNameGifSet.add(key);
              changed = true;
            }
          }

          if (changed) {
            scheduleIdleExercisesPersist(updated);
            return updated;
          }
          return prev;
        });
      };

      const applyAssetsManifestSnap = (snap: any) => {
        if (snap.empty) return;
        const manifestMap: Record<string, { mediaUrl: string; mediaType: "image" | "video" }> = {};
        snap.docs.forEach((docSnap: any) => {
          const d = docSnap.data();
          const assetId = String(d.assetId || docSnap.id || "").trim();
          if (!isCustomExerciseId(assetId)) return;
          const mediaUrl = d.mediaUrl || d.url;
          if (mediaUrl) {
            manifestMap[assetId] = {
              mediaUrl,
              mediaType: d.mediaType || "image"
            };
          }
        });

        if (Object.keys(manifestMap).length > 0) {
          setExercisesState(prev => {
            let changed = false;
            const updated = prev.map(ex => {
              const override = manifestMap[ex.id];
              if (override && (ex.customMediaUrl !== override.mediaUrl || ex.customMediaType !== override.mediaType)) {
                changed = true;
                return {
                  ...ex,
                  customMediaUrl: override.mediaUrl,
                  gifUrl: override.mediaUrl,
                  imageUrl: override.mediaUrl,
                  customMediaType: override.mediaType
                };
              }
              return ex;
            });
            if (changed) {
              scheduleIdleExercisesPersist(updated);
              return updated;
            }
            return prev;
          });
        }
      };

      const applyChallengesSnap = (snap: any) => {
        if (snap.empty) return;
        const loaded: PremiumChallenge[] = [];
        snap.docs.forEach((docSnap: any) => {
          const d = docSnap.data();
          if (d && !d.isDeleted) {
            loaded.push({
              id: d.id || docSnap.id,
              title: d.title || "Custom Challenge",
              description: d.description || "",
              category: d.category || "Hypertrophy",
              goal: d.goal || d.description || "",
              image: d.image || getExerciseGifUrl("Barbell Bench Press", "Gym Workouts"),
              badgeId: d.badgeId || `badge_${docSnap.id}`,
              badgeName: d.badgeName || `${d.title} Champion`,
              badgeColor: d.badgeColor || "from-red-500 to-amber-600",
              durationDays: Number(d.durationDays) || 30,
              isPremium: d.isPremium !== undefined ? Boolean(d.isPremium) : true,
              workouts: Array.isArray(d.workouts) ? d.workouts : [],
              createdAt: d.createdAt,
              createdBy: d.createdBy,
              isCustom: true
            });
          }
        });
        if (loaded.length > 0) {
          setCustomChallenges(loaded);
          safeSetItem("fit_custom_challenges", JSON.stringify(loaded));
        }
      };

      const applyDeletedSnap = (delSnap: any) => {
        if (delSnap.empty) return;
        const delSet = new Set<string>();
        delSnap.docs.forEach((d: any) => {
          const data = d.data();
          if (data?.id) {
            delSet.add(data.id);
            delSet.add(data.id.toLowerCase().trim());
          }
          if (data?.name) {
            delSet.add(data.name.toLowerCase().trim());
          }
          delSet.add(d.id);
          delSet.add(d.id.toLowerCase().trim());
        });

        if (delSet.size > 0) {
          setExercisesState(prev => {
            const next = prev.filter(e => !delSet.has(e.id) && !delSet.has(e.name?.toLowerCase().trim()));
            if (next.length !== prev.length) {
              scheduleIdleExercisesPersist(next);
              return next;
            }
            return prev;
          });

          setCustomChallenges(prev => {
            let changed = false;
            const updated = prev.map(c => {
              if (c.workouts && c.workouts.some(w => delSet.has(w.id) || delSet.has(w.name?.toLowerCase().trim()))) {
                changed = true;
                return {
                  ...c,
                  workouts: c.workouts.filter(w => !delSet.has(w.id) && !delSet.has(w.name?.toLowerCase().trim()))
                };
              }
              return c;
            });
            if (changed) {
              safeSetItem("fit_custom_challenges", JSON.stringify(updated));
              return updated;
            }
            return prev;
          });

          try {
            const cached = localStorage.getItem("fit_deleted_exercises");
            const arr: string[] = cached ? JSON.parse(cached) : [];
            const merged = Array.from(new Set([...arr, ...Array.from(delSet)]));
            localStorage.setItem("fit_deleted_exercises", JSON.stringify(merged));
          } catch {}
        }
      };

      const applyProgramSchedulesSnap = (snap: any) => {
        if (snap.empty) return;
        const cloudOverrides: Record<string, any> = {};
        snap.docs.forEach((docSnap: any) => {
          if (docSnap.id === "overrides") return;
          const data = docSnap.data();
          if (data && data.schedule && typeof data.schedule === "object") {
            cloudOverrides[docSnap.id] = data.schedule;
          } else if (data && typeof data === "object") {
            const { updatedAt, updatedBy, programId, ...cleanSchedule } = data;
            if (Object.keys(cleanSchedule).length > 0) {
              cloudOverrides[docSnap.id] = cleanSchedule;
            }
          }
        });
        if (Object.keys(cloudOverrides).length > 0) {
          setScheduleOverridesFromRemote(stripLegacyNonCustomExGifsFromSchedule(cloudOverrides, false));
        }
      };

      const applySysSettingsSnap = (snap: any) => {
        if (snap.exists()) {
          const data = snap.data();
          if (data && typeof data === "object") {
            const { _updatedAt, _updatedBy, ...rest } = data;
            const payload = rest.overrides && typeof rest.overrides === "object" ? rest.overrides : rest;
            setScheduleOverridesFromRemote(stripLegacyNonCustomExGifsFromSchedule(payload, false), _updatedAt);
          }
        }
      };

      if (isAdminCatalogLive) {
        const recordSnapErr = (colName: string) => (err: any) => {
          recordFirestoreError(colName, String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
          console.warn(`Real-time ${colName} listener notice:`, err?.message || err);
        };

        const unregEx = registerFirestoreListener("exercises");
        const unsub = onSnapshot(collection(db, "exercises"), (snap) => {
          recordFirestoreRead("exercises", snap.docChanges().length || snap.size || 1);
          recordFirestoreSuccess();
          handleCollectionSnapshot(snap, false);
        }, recordSnapErr("exercises"));

        const unregGen = registerFirestoreListener("generated_exercises");
        const unsubGenerated = onSnapshot(collection(db, "generated_exercises"), (snap) => {
          recordFirestoreRead("generated_exercises", snap.docChanges().length || snap.size || 1);
          recordFirestoreSuccess();
          handleCollectionSnapshot(snap, true);
        }, recordSnapErr("generated_exercises"));

        const unregManifest = registerFirestoreListener("assets_manifest");
        const manifestUnsub = onSnapshot(collection(db, "assets_manifest"), (snap) => {
          recordFirestoreRead("assets_manifest", snap.docChanges().length || snap.size || 1);
          recordFirestoreSuccess();
          applyAssetsManifestSnap(snap);
        }, recordSnapErr("assets_manifest"));

        const unregChallenges = registerFirestoreListener("challenges");
        const challengesUnsub = onSnapshot(collection(db, "challenges"), (snap) => {
          recordFirestoreRead("challenges", snap.docChanges().length || snap.size || 1);
          recordFirestoreSuccess();
          applyChallengesSnap(snap);
        }, recordSnapErr("challenges"));

        const unregDeleted = registerFirestoreListener("deleted_exercises");
        const deletedUnsub = onSnapshot(collection(db, "deleted_exercises"), (snap) => {
          recordFirestoreRead("deleted_exercises", snap.docChanges().length || snap.size || 1);
          recordFirestoreSuccess();
          applyDeletedSnap(snap);
        }, recordSnapErr("deleted_exercises"));

        const unregProgSchedules = registerFirestoreListener("program_schedules");
        const progSchedulesUnsub = onSnapshot(collection(db, "program_schedules"), (snap) => {
          recordFirestoreRead("program_schedules", snap.docChanges().length || snap.size || 1);
          recordFirestoreSuccess();
          applyProgramSchedulesSnap(snap);
        }, recordSnapErr("program_schedules"));

        const unregSysSettings = registerFirestoreListener("system_settings");
        const sysSettingsUnsub = onSnapshot(doc(db, "system_settings", "program_schedule_overrides"), (snap) => {
          recordFirestoreRead("system_settings", 1);
          recordFirestoreSuccess();
          applySysSettingsSnap(snap);
        }, recordSnapErr("system_settings"));

        cleanupListeners = () => {
          unsub(); unregEx();
          unsubGenerated(); unregGen();
          manifestUnsub(); unregManifest();
          challengesUnsub(); unregChallenges();
          deletedUnsub(); unregDeleted();
          progSchedulesUnsub(); unregProgSchedules();
          sysSettingsUnsub(); unregSysSettings();
        };
      } else {
        // Non-admin / guest members: single bounded cached fetch (3-min TTL) instead of 7 open real-time listeners
        const CATALOG_SYNC_TS_KEY = "afh_catalog_one_shot_ts";
        let shouldSync = true;
        try {
          const lastSync = Number(sessionStorage.getItem(CATALOG_SYNC_TS_KEY) || "0");
          if (lastSync > 0 && Date.now() - lastSync < 3 * 60 * 1000) {
            shouldSync = false;
          }
        } catch {}

        if (shouldSync) {
          try {
            sessionStorage.setItem(CATALOG_SYNC_TS_KEY, String(Date.now()));
          } catch {}
          const trackedErr = (colName: string) => (err: any) => {
            recordFirestoreError(colName, String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
          };
          void Promise.allSettled([
            getDocs(query(collection(db, "exercises"), limit(300))).then((snap) => {
              recordFirestoreRead("exercises", snap.size || 1);
              recordFirestoreSuccess();
              if (!cancelled) handleCollectionSnapshot(snap, false);
            }).catch(trackedErr("exercises")),
            getDocs(query(collection(db, "generated_exercises"), limit(300))).then((snap) => {
              recordFirestoreRead("generated_exercises", snap.size || 1);
              recordFirestoreSuccess();
              if (!cancelled) handleCollectionSnapshot(snap, true);
            }).catch(trackedErr("generated_exercises")),
            getDocs(query(collection(db, "assets_manifest"), limit(300))).then((snap) => {
              recordFirestoreRead("assets_manifest", snap.size || 1);
              recordFirestoreSuccess();
              if (!cancelled) applyAssetsManifestSnap(snap);
            }).catch(trackedErr("assets_manifest")),
            getDocs(query(collection(db, "challenges"), limit(60))).then((snap) => {
              recordFirestoreRead("challenges", snap.size || 1);
              recordFirestoreSuccess();
              if (!cancelled) applyChallengesSnap(snap);
            }).catch(trackedErr("challenges")),
            getDocs(query(collection(db, "deleted_exercises"), limit(300))).then((snap) => {
              recordFirestoreRead("deleted_exercises", snap.size || 1);
              recordFirestoreSuccess();
              if (!cancelled) applyDeletedSnap(snap);
            }).catch(trackedErr("deleted_exercises")),
            getDocs(query(collection(db, "program_schedules"), limit(40))).then((snap) => {
              recordFirestoreRead("program_schedules", snap.size || 1);
              recordFirestoreSuccess();
              if (!cancelled) applyProgramSchedulesSnap(snap);
            }).catch(trackedErr("program_schedules")),
            getDoc(doc(db, "system_settings", "program_schedule_overrides")).then((snap) => {
              recordFirestoreRead("system_settings", 1);
              recordFirestoreSuccess();
              if (!cancelled) applySysSettingsSnap(snap);
            }).catch(trackedErr("system_settings"))
          ]);
        }
      }
    } catch (e) {
      console.warn("Could not set up exercise/asset/challenge sync:", e);
    }
    }, 1200);

    return () => {
      cancelled = true;
      clearTimeout(attachTimer);
      if (cleanupListeners) cleanupListeners();
    };
  }, [isMockFirebase, user?.role, user?.email, currentView === "admin" || currentView === "workout-generator"]);

  // --- UNIFIED AUTHENTICATION SERVICES AND UTILITIES ---

  const handleAuthError = (err: any): Error => {
    console.warn("[Auth Form Notice]:", err?.code || err?.message || err);
    let message = "An authentication error occurred. Please try again.";
    if (err && err.code) {
      switch (err.code) {
        case "auth/invalid-email":
          message = "The email address format is invalid. Please check your spelling (e.g. athlete@example.com).";
          break;
        case "auth/missing-email":
          message = "Email address is required.";
          break;
        case "auth/missing-password":
          message = "Password is required.";
          break;
        case "auth/user-disabled":
          message = "This user account has been disabled. Please contact customer support.";
          break;
        case "auth/account-not-found":
        case "auth/user-not-found":
          message = NO_ACCOUNT_FOUND_MESSAGE;
          break;
        case "auth/wrong-password":
          message = "Incorrect password. Please verify your password and try again, or click 'Forgot Password?' to reset it.";
          break;
        case "auth/invalid-credential":
          message = "Incorrect credentials. The password you entered is incorrect, or no account exists with this email address.";
          break;
        case "auth/email-already-in-use":
          message = "An account with this email address already exists. Please sign in with your password instead.";
          break;
        case "auth/weak-password":
          message = "Password does not meet security requirements. It must be at least 6 characters long.";
          break;
        case "auth/too-many-requests":
          message = "Access temporarily locked due to multiple failed login attempts. Please wait a few minutes or reset your password.";
          break;
        case "auth/popup-blocked":
        case "auth/cancelled-popup-request":
          message = "The sign-in window was closed or blocked by your browser. Please allow popups or use Email/Password sign in.";
          break;
        case "auth/operation-not-allowed":
          message = "This sign-in method is not enabled. Please contact support.";
          break;
        case "auth/network-request-failed":
          message = "Network connection failed. Please check your internet connection and try again.";
          break;
        case "auth/iframe-directory-not-supported":
          message = "Google Sign-In is blocked inside this preview iframe. Please click 'Open in New Tab' at the top right of the application preview or use Email/Password login.";
          break;
        case "auth/unauthorized-domain": {
          const host = typeof window !== "undefined" ? window.location.hostname : "this domain";
          message = `Preview domain "${host}" is not listed in Firebase Authentication → Settings → Authorized domains. Add it in Firebase Console or use Email/Password sign-in.`;
          break;
        }
        default:
          message = err.message || message;
      }
    } else if (err && err.message) {
      message = err.message;
    }
    const errorObj = new Error(message);
    (errorObj as any).code = err?.code;
    setAuthError({ code: err?.code || "unknown", message, provider: "email", timestamp: new Date().toISOString() });
    return errorObj;
  };

  const validateEmailAndPassword = (email: string, password?: string, name?: string, isSignUp: boolean = false) => {
    const cleanEmail = (email || "").trim().toLowerCase();
    if (!cleanEmail) {
      throw new Error("Email address is required.");
    }
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(cleanEmail)) {
      throw new Error("Please enter a valid email address (e.g. athlete@example.com).");
    }
    if (password !== undefined) {
      if (!password) {
        throw new Error("Password is required.");
      }
      if (password.length < 6) {
        throw new Error("Password does not meet requirement: must be at least 6 characters long.");
      }
    }
    if (isSignUp) {
      const cleanName = (name || "").trim();
      if (!cleanName) {
        throw new Error("Please enter your athlete name.");
      }
      if (cleanName.length < 2) {
        throw new Error("Athlete name must be at least 2 characters long.");
      }
    }
  };

  /**
   * Central Unified Auth Success Handler
   * Standardizes session persistence, Firestore synchronization, cached profiles,
   * admin analytics registration, and immediate redirection across ALL authentication methods.
   */
  const processAuthSuccess = async (
    firebaseUser: any,
    additionalData?: { displayName?: string; username?: string; usernameLower?: string },
    remember: boolean = true,
    isNewSignUp: boolean = false
  ): Promise<UserProfile> => {
    const uid = firebaseUser.uid;
    const email = firebaseUser.email || "";
    localStorage.setItem("fit_active_uid", uid);

    // Clean session flags
    if (remember && firebaseUser.email) {
      localStorage.setItem("fit_saved_email", email);
      localStorage.removeItem("fit_explicitly_logged_out");
    } else {
      localStorage.removeItem("fit_saved_email");
      localStorage.removeItem("fit_explicitly_logged_out");
    }

    // Attempt to load existing local profile first for near-instant UI reactivity
    let profile: UserProfile | null = null;
    const cached = localStorage.getItem(`fit_user_${uid}`);
    if (cached) {
      try {
        profile = JSON.parse(cached);
      } catch (e) {
        profile = null;
      }
    }

    const isAdmin = isEmailAdmin(email);

    // Standardize default profile fields — onboardingCompleted is the sole source of truth
    const cachedOnboardingState = getOnboardingState(profile, true);
    const isNewUser = isNewSignUp || (profile ? cachedOnboardingState.onboardingCompleted !== true && !cachedOnboardingState.hasBodyStats : true);

    const savedFitnessLvl = (typeof window !== "undefined" ? (localStorage.getItem("fit_athlete_fitness_level") || localStorage.getItem("fit_user_fitness_level")) : null) || "beginner";
    const initialFitnessLevel = (profile?.fitnessLevel || (profile as any)?.workoutExperience || (savedFitnessLvl.includes("adv") ? "Advanced" : savedFitnessLvl.includes("inter") ? "Intermediate" : "Beginner")) as any;

    const cleanUsername = additionalData?.username?.trim().replace(/^@+/, "");
    const baseProfile: UserProfile = {
      uid,
      email,
      displayName: additionalData?.displayName || firebaseUser.displayName || email.split("@")[0] || "Athlete",
      ...(cleanUsername ? { username: cleanUsername, usernameLower: cleanUsername.toLowerCase() } : {}),
      photoURL: firebaseUser.photoURL || undefined,
      role: isAdmin ? "admin" : "user",
      subscriptionStatus: isAdmin ? "premium" : "free",
      subscriptionTier: isAdmin ? "yearly" : "none",
      accountType: isAdmin ? "Admin Athlete" : "Free Trial",
      badge: isAdmin ? "Admin Athlete" : "Free Trial",
      isFreeTrial: !isAdmin,
      freeTrialStatus: isAdmin ? "none" : "active",
      freeTrialDaysRemaining: isAdmin ? 0 : 7,
      createdAt: new Date().toISOString(),
      onboardingCompleted: cachedOnboardingState.onboardingCompleted,
      fitnessLevel: initialFitnessLevel,
      workoutExperience: initialFitnessLevel,
      ...profile, // overlay cached attributes if any
    };

    if (isNewSignUp && !cachedOnboardingState.onboardingCompleted) {
      baseProfile.onboardingCompleted = false;
    }

    // Keep state updated immediately while awaiting authoritative Firestore profile
    setProfileLoaded(false);
    setUser(baseProfile);
    setAuthDatabaseError(null);
    setIsBlockedUser(false);

    if (!isMockFirebase) {
      try {
        const userDocRef = doc(db, "users", uid);
        // Fast Firestore read with 3.5s timeout safeguard; NEVER write if read timed out
        const userSnapPromise = getDoc(userDocRef);
        const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500));
        const userSnap = await Promise.race([userSnapPromise, timeoutPromise]) as any;

        if (userSnap && typeof userSnap.exists === "function" && userSnap.exists()) {
          const fetchedData = userSnap.data() as UserProfile;
          const userIsAdmin = isEmailAdmin(email);
          const hasActiveExpiry = fetchedData.subscriptionExpiry ? (new Date(fetchedData.subscriptionExpiry) > new Date()) : true;
          const isUserPremium = userIsAdmin || ((fetchedData.subscriptionStatus === "premium" || fetchedData.subscription === "premium" || fetchedData.isPremium === true) && hasActiveExpiry);
          const fetchedState = getOnboardingState(fetchedData, true);
          const resolvedCompleted = fetchedState.onboardingCompleted || fetchedState.shouldMigrateLegacyFlag;

          if (fetchedState.shouldMigrateLegacyFlag) {
            migrateLegacyOnboardingFlag(uid, fetchedData as unknown as Record<string, unknown>).catch(() => {});
          }

          profile = {
            ...baseProfile,
            ...fetchedData,
            role: userIsAdmin ? "admin" : "user",
            subscription: isUserPremium ? "premium" : "free",
            subscriptionStatus: isUserPremium ? "premium" : "free",
            isPremium: isUserPremium,
            premiumAccess: isUserPremium,
            accountType: isUserPremium ? (userIsAdmin ? "Admin Athlete" : "Premium Athlete") : "Free Athlete",
            badge: isUserPremium ? (userIsAdmin ? "Admin Athlete" : "Premium Athlete") : "Free Athlete",
            onboardingCompleted: resolvedCompleted
          };

          if (userIsAdmin && (firebaseUser.emailVerified || fetchedData.role === "admin")) {
            if (fetchedData.role !== "admin") {
              safeFirestoreSetDoc(userDocRef, {
                role: "admin",
                subscriptionStatus: "premium",
                isPremium: true,
                premiumAccess: true
              }, { merge: true }).catch(() => {});
            }
            safeFirestoreSetDoc(doc(db, "admins", uid), {
              uid,
              email: email.toLowerCase().trim(),
              role: "admin",
              updatedAt: new Date().toISOString()
            }, { merge: true }).catch(() => {});
          }
        } else if (userSnap && typeof userSnap.exists === "function" && !userSnap.exists()) {
          // Document confirmed absent — create strictly via transaction so existing docs are never overwritten
          profile = {
            ...baseProfile,
            onboardingCompleted: false
          };
          const canAssignAdminAtCreate = Boolean(isAdmin && firebaseUser.emailVerified);
          const createPayload = cleanFirestoreData({
            ...profile,
            role: canAssignAdminAtCreate ? "admin" : "user",
            subscriptionStatus: canAssignAdminAtCreate ? "premium" : "free",
            subscriptionTier: canAssignAdminAtCreate ? "yearly" : "none",
            isPremium: canAssignAdminAtCreate,
          });
          delete (createPayload as any).onboarded;
          await runTransaction(db, async (tx) => {
            const txSnap = await tx.get(userDocRef);
            if (!txSnap.exists()) {
              tx.set(userDocRef, createPayload);
            } else {
              const existing = txSnap.data() as UserProfile;
              const existingState = getOnboardingState(existing, true);
              profile = {
                ...baseProfile,
                ...existing,
                onboardingCompleted: existingState.onboardingCompleted || existingState.shouldMigrateLegacyFlag
              };
            }
          }).catch((err) => {
            console.warn("Firestore initial profile transaction notice:", err);
          });
          if (isAdmin && firebaseUser.emailVerified) {
            safeFirestoreSetDoc(doc(db, "admins", uid), {
              uid,
              email: email.toLowerCase().trim(),
              role: "admin",
              updatedAt: new Date().toISOString()
            }, { merge: true }).catch(() => {});
          }
        } else {
          // Timeout occurred: keep local state without overwriting Firestore
          profile = baseProfile;
        }
        
        // Handle Welcome email trigger for new sign-ups
        if (additionalData?.displayName) {
          import("../lib/mailTriggers")
            .then(({ queueWelcomeEmail }) => queueWelcomeEmail(email, additionalData.displayName))
            .catch(err => {
              console.warn("Could not queue welcome email:", err);
            });
        }
      } catch (dbErr: any) {
        console.warn("Firestore error during unified profile load/sync:", dbErr);
        profile = baseProfile;
      }
    } else {
      profile = baseProfile;
    }

    // Filter and update admin lists
    if (profile) {
      safeSetItem(`fit_user_${uid}`, JSON.stringify(profile));
      safeSetItem("fit_last_known_user", JSON.stringify(profile));
      safeSetItem("fit_active_uid", uid);
      if (profile.email) {
        safeSetItem("fit_saved_email", profile.email);
      }
      if (profile.onboardingCompleted === true) {
        safeSetItem(`fit_onboarding_completed_${uid}`, "true");
      } else {
        safeStorageRemove(`fit_onboarding_completed_${uid}`);
      }
      localStorage.removeItem("fit_explicitly_logged_out");
      setUser(profile);
      setProfileLoaded(true);

      const isExplicitAuthRoute =
        currentView === "login" ||
        currentView === "signin" ||
        currentView === "signup" ||
        currentView === "register" ||
        currentView === "auth" ||
        !currentView;

      if (doesUserNeedOnboarding(profile, true)) {
        if (isExplicitAuthRoute || currentView === "home") {
          replaceView("start");
        }
      } else if (isExplicitAuthRoute) {
        replaceView(resolveAndConsumeAttemptedView(profile, "home"));
      }

      // Update admin analytics active users
      setAllSystemUsers(prev => {
        const filtered = prev.filter(u => u.uid !== uid);
        const nextList = [...filtered, profile!];
        safeSetItem("all_system_users", JSON.stringify(nextList));
        return nextList;
      });

      // Persist fresh ID token immediately and log admin activity
      if (profile.role === "admin") {
        try {
          const token = await firebaseUser.getIdToken(true);
          if (token) safeSetItem("fit_id_token", token);
          await fetch("/api/admin/log-activity", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${token}`
            },
            body: JSON.stringify({
              actionType: "ADMIN_LOGIN",
              description: `Admin ${profile.displayName} authenticated successfully.`
            })
          }).catch(() => {});
        } catch (e) {}
      }
    }

    // Load any user data (saved workouts, activity logs, etc.)
    loadUserData(uid);

    return profile || baseProfile;
  };

  // Sync state data on Auth State Transitions
  useEffect(() => {
    // Clean up any legacy saved passwords if present
    safeStorageRemove("fit_saved_password");

    // Check if user has returned from an OAuth redirect (always check safely in case Safari cleared storage)
    const pendingProvider = safeStorageGet("fit_pending_oauth_provider") as "google" | "apple" | null;
    const pendingIntent = safeStorageGet("fit_pending_oauth_intent");
    if (auth && (pendingProvider || !isInCrossOriginFrame())) {
      getRedirectResult(auth)
        .then(async (result) => {
          safeStorageRemove("fit_pending_oauth_provider");
          safeStorageRemove("fit_pending_oauth_intent");
          if (result?.user) {
            console.log("[Redirect Auth Sync] Successfully retrieved redirect login results:", result.user);
            setAuthError(null);
            const allowCreateAccount = pendingIntent === "get_started";
            if (!allowCreateAccount) {
              const isNewAuthUser = Boolean(getAdditionalUserInfo(result)?.isNewUser);
              verifyingExistingAccountRef.current = true;
              try {
                await verifyExistingAccountOrReject(
                  result.user,
                  isNewAuthUser,
                  pendingProvider || "google"
                );
              } catch (verifyErr: any) {
                setAuthError(describeAuthError(verifyErr, pendingProvider || "google"));
                return;
              } finally {
                verifyingExistingAccountRef.current = false;
              }
            }
            let isNewSignUp = false;
            try {
              const isCompletedLocally = safeStorageGet(`fit_onboarding_completed_${result.user.uid}`) === "true";
              const isRedirectAdmin = isEmailAdmin(result.user.email || undefined);
              if (!isCompletedLocally && !isRedirectAdmin) {
                const snap = await getDoc(doc(db, "users", result.user.uid));
                if (!snap.exists() || getOnboardingState(snap.data() as UserProfile, true).needsOnboarding) {
                  isNewSignUp = true;
                }
              }
            } catch (e) {}
            await processAuthSuccess(result.user, undefined, true, isNewSignUp);
          }
        })
        .catch((err) => {
          safeStorageRemove("fit_pending_oauth_provider");
          safeStorageRemove("fit_pending_oauth_intent");
          if (pendingProvider && err?.code !== "auth/null-user") {
            setAuthError(describeAuthError(err, pendingProvider || "email"));
          }
        });
    } else if (pendingProvider && !auth) {
      safeStorageRemove("fit_pending_oauth_provider");
      safeStorageRemove("fit_pending_oauth_intent");
    }
    
    // Primary Firebase Session Management
    let userDocUnsubscribe: (() => void) | null = null;
    let lastLoadedUid: string | null = null;
    const loadUserDataOnce = (uid: string) => {
      if (lastLoadedUid === uid) return;
      lastLoadedUid = uid;
      loadUserData(uid);
    };

    if (!auth) {
      setLoading(false);
      setProfileLoaded(true);
      return () => {
        if (userDocUnsubscribe) userDocUnsubscribe();
      };
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (userDocUnsubscribe) {
        userDocUnsubscribe();
        userDocUnsubscribe = null;
      }

      if (firebaseUser) {
        if (verifyingExistingAccountRef.current) {
          return;
        }
        localStorage.setItem("fit_active_uid", firebaseUser.uid);
        if (firebaseUser.email) {
          localStorage.setItem("fit_saved_email", firebaseUser.email);
        }
        localStorage.removeItem("fit_explicitly_logged_out");
        
        // SPEED UP: Load strictly THIS user's local cache (never bleed across accounts)
        const localCachedUser = localStorage.getItem(`fit_user_${firebaseUser.uid}`);
        let hydratedFromCache = false;
        if (localCachedUser) {
          try {
            let cachedProfile = JSON.parse(localCachedUser);
            if (cachedProfile && cachedProfile.uid === firebaseUser.uid) {
              if (cachedProfile.subscriptionStatus === "premium" && cachedProfile.subscriptionExpiry) {
                const expiryDate = new Date(cachedProfile.subscriptionExpiry);
                if (expiryDate < new Date()) {
                  console.log(`[Subscription Expired] Automatically expiring cached premium access for user ${cachedProfile.uid}.`);
                  cachedProfile = {
                    ...cachedProfile,
                    subscriptionStatus: "free",
                    subscriptionTier: "none"
                  };
                  safeSetItem(`fit_user_${cachedProfile.uid}`, JSON.stringify(cachedProfile));
                  safeSetItem("fit_last_known_user", JSON.stringify(cachedProfile));
                }
              }
              setUser(cachedProfile);
              setLoading(false); // Disable spinner since we have the cached user
              if (cachedProfile.onboardingCompleted === true) {
                setProfileLoaded(true);
                hydratedFromCache = true;
              }
              loadUserDataOnce(firebaseUser.uid);
            }
          } catch (e) {}
        }
        if (!hydratedFromCache) {
          setProfileLoaded(false);
        }

        // Attach Real-Time Firestore Snapshot Listener: Webhook updates to users/{uid} flip UI immediately
        if (!isMockFirebase) {
          try {
            const userDocRef = doc(db, "users", firebaseUser.uid);
            userDocUnsubscribe = onSnapshot(
              userDocRef,
              (docSnap) => {
                if (docSnap.exists()) {
                  const snapData = docSnap.data() as UserProfile;
                  const isDbAdminRole = snapData.role === "admin";
                  if (isDbAdminRole) {
                    verifiedDbAdminUidRef.current = firebaseUser.uid;
                  }
                  const isAdmin = isEmailAdmin(firebaseUser.email || undefined) || isDbAdminRole || verifiedDbAdminUidRef.current === firebaseUser.uid;
                  const hasActiveExpiry = snapData.subscriptionExpiry ? (new Date(snapData.subscriptionExpiry) > new Date()) : true;
                  const isPremium = isAdmin || ((snapData.subscriptionStatus === "premium" || snapData.subscription === "premium" || snapData.isPremium === true) && hasActiveExpiry);

                  const snapState = getOnboardingState(snapData, true);
                  const resolvedCompleted = snapState.onboardingCompleted || snapState.shouldMigrateLegacyFlag;
                  if (snapState.shouldMigrateLegacyFlag) {
                    migrateLegacyOnboardingFlag(firebaseUser.uid, snapData as unknown as Record<string, unknown>).catch(() => {});
                  }

                  const isFromCache = docSnap.metadata?.fromCache === true;
                  setUser((prevUser) => {
                    const preserveCompleted =
                      isFromCache && prevUser?.uid === firebaseUser.uid && prevUser?.onboardingCompleted === true;
                    const merged: UserProfile = {
                      ...(prevUser || {}),
                      ...snapData,
                      uid: firebaseUser.uid,
                      email: firebaseUser.email || snapData.email || "",
                      displayName: snapData.displayName || prevUser?.displayName || firebaseUser.displayName || "Athlete",
                      role: isAdmin ? "admin" : "user",
                      subscription: isPremium ? "premium" : "free",
                      subscriptionStatus: isPremium ? "premium" : "free",
                      isPremium: isPremium,
                      premiumAccess: isPremium,
                      subscriptionTier: isPremium ? (snapData.subscriptionTier === "none" || !snapData.subscriptionTier ? "monthly" : snapData.subscriptionTier) : "none",
                      subscriptionPlan: isPremium ? (snapData.subscriptionPlan || "monthly") : "none",
                      accountType: isPremium ? (isAdmin ? "Admin Athlete" : "Premium Athlete") : "Free Athlete",
                      badge: isPremium ? (isAdmin ? "Admin Athlete" : "Premium Athlete") : "Free Athlete",
                      isFreeTrial: false,
                      freeTrialStatus: isPremium ? "none" : "expired",
                      freeTrialDaysRemaining: 0,
                      onboardingCompleted: preserveCompleted ? true : resolvedCompleted
                    };
                    safeSetItem(`fit_user_${firebaseUser.uid}`, JSON.stringify(merged));
                    safeSetItem("fit_last_known_user", JSON.stringify(merged));
                    safeSetItem("fit_active_uid", firebaseUser.uid);
                    if (merged.onboardingCompleted === true) {
                      safeSetItem(`fit_onboarding_completed_${firebaseUser.uid}`, "true");
                    } else if (!isFromCache) {
                      safeStorageRemove(`fit_onboarding_completed_${firebaseUser.uid}`);
                    }
                    localStorage.removeItem("fit_explicitly_logged_out");
                    return merged;
                  });
                  if (!isFromCache || resolvedCompleted) {
                    setProfileLoaded(true);
                  }
                }
              },
              (snapErr) => {
                console.warn("Realtime user snapshot notice:", snapErr?.message || snapErr);
              }
            );
          } catch (listenerErr) {
            console.warn("Failed to attach user snapshot listener:", listenerErr);
          }
        }

        let profile: UserProfile | null = null;
        let dbErrorOccurred = false;
        let dbErrorMessage = "";

        try {
          // Attempt profile fetch from Firestore
          if (!isMockFirebase) {
            try {
              const userDocRef = doc(db, "users", firebaseUser.uid);
              const [userSnap, adminSnap]: any[] = await Promise.race([
                Promise.all([
                  getDoc(userDocRef),
                  getDoc(doc(db, "admins", firebaseUser.uid)).catch(() => null),
                ]),
                new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Firestore profile read timeout")), 3500))
              ]);
              
              if (userSnap.exists()) {
                const fetched = userSnap.data() as UserProfile;
                const hasDbAdmin = Boolean(adminSnap?.exists?.() || fetched.role === "admin");
                if (hasDbAdmin) {
                  verifiedDbAdminUidRef.current = firebaseUser.uid;
                } else {
                  verifiedDbAdminUidRef.current = null;
                }
                const isAdmin = isEmailAdmin(firebaseUser.email || undefined) || hasDbAdmin;
                const hasActiveExpiry = fetched.subscriptionExpiry ? (new Date(fetched.subscriptionExpiry) > new Date()) : true;
                const isPremium = isAdmin || ((fetched.subscriptionStatus === "premium" || fetched.subscription === "premium" || fetched.isPremium === true) && hasActiveExpiry);
                const fetchedState = getOnboardingState(fetched, true);
                const resolvedCompleted = fetchedState.onboardingCompleted || fetchedState.shouldMigrateLegacyFlag;
                if (fetchedState.shouldMigrateLegacyFlag) {
                  migrateLegacyOnboardingFlag(firebaseUser.uid, fetched as unknown as Record<string, unknown>).catch(() => {});
                }
                profile = {
                  ...fetched,
                  uid: firebaseUser.uid,
                  email: firebaseUser.email || fetched.email || "",
                  displayName: fetched.displayName || firebaseUser.displayName || firebaseUser.email?.split("@")[0] || "Athlete",
                  photoURL: firebaseUser.photoURL || fetched.photoURL,
                  role: isAdmin ? "admin" : "user",
                  subscription: isPremium ? "premium" : "free",
                  subscriptionStatus: isPremium ? "premium" : "free",
                  isPremium: isPremium,
                  premiumAccess: isPremium,
                  subscriptionTier: isPremium ? (fetched.subscriptionTier === "none" || !fetched.subscriptionTier ? "monthly" : fetched.subscriptionTier) : "none",
                  subscriptionPlan: isPremium ? (fetched.subscriptionPlan || "monthly") : "none",
                  accountType: isPremium ? (isAdmin ? "Admin Athlete" : "Premium Athlete") : "Free Athlete",
                  badge: isPremium ? (isAdmin ? "Admin Athlete" : "Premium Athlete") : "Free Athlete",
                  isFreeTrial: false,
                  freeTrialStatus: isPremium ? "none" : "expired",
                  freeTrialDaysRemaining: 0,
                  onboardingCompleted: resolvedCompleted
                };
                // Ensure authorized admin emails always have role: "admin" and admins/{uid} synced in Firestore
                if (isEmailAdmin(firebaseUser.email || undefined) && (firebaseUser.emailVerified || fetched.role === "admin")) {
                  if (fetched.role !== "admin") {
                    safeFirestoreSetDoc(userDocRef, {
                      role: "admin",
                      subscriptionStatus: "premium",
                      isPremium: true,
                      premiumAccess: true
                    }, { merge: true }).catch(() => {});
                  }
                  safeFirestoreSetDoc(doc(db, "admins", firebaseUser.uid), {
                    uid: firebaseUser.uid,
                    email: (firebaseUser.email || fetched.email || "").toLowerCase().trim(),
                    role: "admin",
                    updatedAt: new Date().toISOString()
                  }, { merge: true }).catch(() => {});
                }
                // Cache in local storage for subsequent offline loads
                safeSetItem(`fit_user_${profile.uid}`, JSON.stringify(profile));
                safeSetItem("fit_last_known_user", JSON.stringify(profile));
                safeSetItem("fit_active_uid", profile.uid);
                if (profile.onboardingCompleted === true) {
                  safeSetItem(`fit_onboarding_completed_${profile.uid}`, "true");
                } else {
                  safeStorageRemove(`fit_onboarding_completed_${profile.uid}`);
                }
                localStorage.removeItem("fit_explicitly_logged_out");
              } else {
                // Brand new user confirmed absent: create strictly via transaction so we never overwrite an existing doc
                const pendingName = localStorage.getItem("fit_pending_name");
                localStorage.removeItem("fit_pending_name");
                const isAdmin = isEmailAdmin(firebaseUser.email || undefined) && firebaseUser.emailVerified === true;

                const newProfile: UserProfile = {
                  uid: firebaseUser.uid,
                  email: firebaseUser.email || "",
                  displayName: firebaseUser.displayName || pendingName || firebaseUser.email?.split("@")[0] || "Athlete",
                  photoURL: firebaseUser.photoURL || undefined,
                  role: isAdmin ? "admin" : "user",
                  subscriptionStatus: isAdmin ? "premium" : "free",
                  subscriptionTier: isAdmin ? "yearly" : "none",
                  isPremium: isAdmin,
                  accountType: isAdmin ? "Admin Athlete" : "Free Athlete",
                  badge: isAdmin ? "Admin Athlete" : "Free Athlete",
                  isFreeTrial: false,
                  freeTrialStatus: isAdmin ? "none" : "expired",
                  freeTrialDaysRemaining: 0,
                  onboardingCompleted: false,
                  createdAt: new Date().toISOString(),
                };
                profile = newProfile;
                await runTransaction(db, async (tx) => {
                  const txSnap = await tx.get(userDocRef);
                  if (!txSnap.exists()) {
                    tx.set(userDocRef, cleanFirestoreData(newProfile));
                  } else {
                    const existing = txSnap.data() as UserProfile;
                    const existingState = getOnboardingState(existing, true);
                    profile = {
                      ...newProfile,
                      ...existing,
                      onboardingCompleted: existingState.onboardingCompleted || existingState.shouldMigrateLegacyFlag
                    };
                  }
                });
                if (isAdmin && firebaseUser.emailVerified) {
                  safeFirestoreSetDoc(doc(db, "admins", firebaseUser.uid), {
                    uid: firebaseUser.uid,
                    email: (firebaseUser.email || "").toLowerCase().trim(),
                    role: "admin",
                    updatedAt: new Date().toISOString()
                  }, { merge: true }).catch(() => {});
                }
                // Cache in local storage
                safeSetItem(`fit_user_${profile.uid}`, JSON.stringify(profile));
                safeSetItem("fit_last_known_user", JSON.stringify(profile));
                safeSetItem("fit_active_uid", profile.uid);
                if (profile.onboardingCompleted === true) {
                  safeSetItem(`fit_onboarding_completed_${profile.uid}`, "true");
                }
                localStorage.removeItem("fit_explicitly_logged_out");
              }
            } catch (dbErr: any) {
              console.warn("Database error during user profile fetch (quota exceeded / network offline). Resolving to local storage cache:", dbErr);
              const cachedStr = localStorage.getItem(`fit_user_${firebaseUser.uid}`);
              if (cachedStr) {
                try {
                  const parsed = JSON.parse(cachedStr);
                  profile = parsed?.uid === firebaseUser.uid ? parsed : null;
                } catch (parseErr) {
                  profile = null;
                }
              }
              
              if (!profile) {
                const cachedOnboardingDone =
                  localStorage.getItem(`fit_onboarding_completed_${firebaseUser.uid}`) === "true";
                profile = {
                  uid: firebaseUser.uid,
                  email: firebaseUser.email || "",
                  displayName: firebaseUser.displayName || firebaseUser.email?.split("@")[0] || "Athlete",
                  role: isEmailAdmin(firebaseUser.email || undefined) ? "admin" : "user",
                  subscriptionStatus: "free",
                  subscriptionTier: "none",
                  createdAt: new Date().toISOString(),
                  onboardingCompleted: cachedOnboardingDone,
                };
                safeSetItem(`fit_user_${firebaseUser.uid}`, JSON.stringify(profile));
                safeSetItem("fit_last_known_user", JSON.stringify(profile));
                safeSetItem("fit_active_uid", firebaseUser.uid);
                localStorage.removeItem("fit_explicitly_logged_out");
              }
              dbErrorOccurred = false;
            }
          } else {
            // Local fallback extraction
            const localUser = localStorage.getItem(`fit_user_${firebaseUser.uid}`);
            if (localUser) {
              profile = JSON.parse(localUser);
            } else {
              profile = {
                uid: firebaseUser.uid,
                email: firebaseUser.email || "",
                displayName: firebaseUser.displayName || "Fallback User",
                role: isEmailAdmin(firebaseUser.email || undefined) ? "admin" : "user",
                subscriptionStatus: "free",
                subscriptionTier: "none",
                createdAt: new Date().toISOString()
              };
              safeSetItem(`fit_user_${firebaseUser.uid}`, JSON.stringify(profile));
              safeSetItem("fit_last_known_user", JSON.stringify(profile));
              safeSetItem("fit_active_uid", firebaseUser.uid);
              localStorage.removeItem("fit_explicitly_logged_out");
            }
          }

          if (dbErrorOccurred) {
            setAuthDatabaseError(`Could not verify your account status due to a database connection error. Please refresh and try again. [Details: ${dbErrorMessage}]`);
            setUser(null);
            setLoading(false);
            setProfileLoaded(true);
            return;
          }

          setAuthDatabaseError(null);

          // Verify if blocked or deactivated by admin
          const isBlocked = Boolean(
            profile &&
            !isEmailAdmin(profile.email) &&
            (profile.status === "blocked" || profile.status === "deactivated" || profile.isBlocked === true || profile.isActive === false)
          );
          if (isBlocked) {
            console.warn(`Blocked or deactivated user detected: ${profile?.email}`);
            setIsBlockedUser(true);
            setUser(null);
            setLoading(false);
            setProfileLoaded(true);
            if (auth) signOut(auth);
            return;
          }

          setIsBlockedUser(false);

          if (profile && profile.subscriptionStatus === "premium" && profile.subscriptionExpiry) {
            const expiryDate = new Date(profile.subscriptionExpiry);
            if (expiryDate < new Date()) {
              console.log(`[Subscription Expired] Automatically expiring premium access for user ${profile.uid}.`);
              profile = {
                ...profile,
                subscriptionStatus: "free",
                subscriptionTier: "none"
              };
              if (!isMockFirebase) {
                const { updateDoc, doc } = await import("firebase/firestore");
                await updateDoc(doc(db, "users", profile.uid), {
                  subscriptionStatus: "free",
                  subscriptionTier: "none"
                }).catch(err => console.warn("Firestore subscription expiration background update failed:", err));
              }
              safeSetItem(`fit_user_${profile.uid}`, JSON.stringify(profile));
            }
          }

          setUser(profile);
          
          // Background verification with backend profile-status (triggers auto-healing for paid users)
          firebaseUser.getIdToken().then(token => {
            fetch("/api/user/profile-status", {
              headers: { Authorization: `Bearer ${token}` }
            })
            .then(r => r.json())
            .then(data => {
              if (data && data.profile) {
                console.log(`[Profile Status Sync] Backend returned profile status: ${data.profile.subscriptionStatus}`);
                setUser((prevUser) => {
                  const preserveCompleted =
                    prevUser?.uid === firebaseUser.uid && prevUser?.onboardingCompleted === true;
                  const merged: UserProfile = {
                    ...(prevUser || {}),
                    ...data.profile,
                    uid: firebaseUser.uid,
                    onboardingCompleted: preserveCompleted
                      ? true
                      : (data.profile.onboardingCompleted === true)
                  };
                  safeSetItem(`fit_user_${firebaseUser.uid}`, JSON.stringify(merged));
                  return merged;
                });
              }
            })
            .catch(e => console.warn("Background profile status check failed:", e));
          }).catch(() => {});

          // Load User metadata records (saved Workouts, logs) if not already hydrated from cache
          loadUserDataOnce(firebaseUser.uid);
          
        } catch (err: any) {
          console.warn("Firestore profile read failed, resolving to local backup cache:", err);
          
          // Fallback to local cache if present
          const localUser = localStorage.getItem(`fit_user_${firebaseUser.uid}`);
          let backupProfile: UserProfile;
          
          if (localUser) {
            try {
              backupProfile = JSON.parse(localUser);
            } catch (parseErr) {
              backupProfile = {
                uid: firebaseUser.uid,
                email: firebaseUser.email || "local@alexfitness.com",
                displayName: firebaseUser.displayName || firebaseUser.email?.split("@")[0] || "Athlete",
                role: isEmailAdmin(firebaseUser.email || undefined) ? "admin" : "user",
                subscriptionStatus: "free",
                subscriptionTier: "none",
                createdAt: new Date().toISOString()
              };
            }
          } else {
            backupProfile = {
              uid: firebaseUser.uid,
              email: firebaseUser.email || "local@alexfitness.com",
              displayName: firebaseUser.displayName || firebaseUser.email?.split("@")[0] || "Athlete",
              role: isEmailAdmin(firebaseUser.email || undefined) ? "admin" : "user",
              subscriptionStatus: "free",
              subscriptionTier: "none",
              createdAt: new Date().toISOString()
            };
            safeSetItem(`fit_user_${firebaseUser.uid}`, JSON.stringify(backupProfile));
          }
          
          setUser(backupProfile);
          loadUserDataOnce(firebaseUser.uid);
        }
      } else {
        lastLoadedUid = null;
        // User is not signed into Firebase SDK
        const isExplicitLogout = localStorage.getItem("fit_explicitly_logged_out") === "true";
        let activeUid = localStorage.getItem("fit_active_uid");
        let cachedUserStr = activeUid ? localStorage.getItem(`fit_user_${activeUid}`) : null;
        if (!cachedUserStr && !isExplicitLogout) {
          cachedUserStr = localStorage.getItem("fit_last_known_user") || localStorage.getItem("fit_active_user");
        }
        
        if (isExplicitLogout || !cachedUserStr) {
          setUser(null);
          localStorage.removeItem("fit_active_uid");
          setSavedWorkouts([]);
          setActivityLogs([]);
          setWeightLogs([]);
          setVitalsLogs([]);
          setTransactions([]);
          setChatMessages([]);
          setCustomPrograms([]);
          setWeeklyReports([]);
        } else {
          // Never restore cached admin UI sessions without live Firebase Auth (writes/uploads require request.auth)
          try {
            const parsed = JSON.parse(cachedUserStr);
            const isCachedAdmin = Boolean(
              parsed && (parsed.role === "admin" || isEmailAdmin(parsed.email))
            );
            if (!isCachedAdmin && parsed && (parsed.uid || parsed.email)) {
              const effectiveUid = parsed.uid || activeUid || "athlete";
              localStorage.setItem("fit_active_uid", effectiveUid);
              if (parsed.email) localStorage.setItem("fit_saved_email", parsed.email);
              setUser(parsed);
              loadUserDataOnce(effectiveUid);
            } else {
              localStorage.removeItem("fit_active_uid");
              setUser(null);
            }
          } catch (e) {
            setUser(null);
          }
        }
      }
      setLoading(false);
      setProfileLoaded(true);
    });

    const unsubscribeToken = onIdTokenChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        try {
          const token = await firebaseUser.getIdToken();
          if (token) {
            safeSetItem("fit_id_token", token);
          }
        } catch {}
      } else {
        clearFirebaseIdToken();
      }
    });

    const popupTestimonialsTimer = setTimeout(() => {
      loadPopupTestimonials();
    }, 1500);

    return () => {
      clearTimeout(popupTestimonialsTimer);
      unsubscribe();
      unsubscribeToken();
      if (userDocUnsubscribe) userDocUnsubscribe();
    };
  }, []);

  // Periodic and visibility-based subscription expiration monitor (active only for paid non-admin members)
  useEffect(() => {
    if (!user || user.role === "admin" || user.subscriptionStatus !== "premium" || !user.subscriptionExpiry) {
      return;
    }

    const checkExpiration = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      const expiryDate = new Date(user.subscriptionExpiry!);
      if (!isNaN(expiryDate.getTime()) && expiryDate < new Date()) {
        console.log(`[Subscription Monitor] Premium subscription for ${user.uid} expired on ${user.subscriptionExpiry}. Transitioning to Free Athlete.`);
        const expiredUser: UserProfile = {
          ...user,
          subscriptionStatus: "free",
          subscriptionTier: "none",
          subscriptionPlan: "none",
          accountType: "Free Athlete",
          badge: "Free Athlete",
          isFreeTrial: false,
          freeTrialStatus: "expired",
          freeTrialDaysRemaining: 0
        };
        await syncUserToStorageAndPlatform(expiredUser);
      }
    };

    const interval = setInterval(checkExpiration, 30000); // Check every 30 seconds while visible
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        checkExpiration();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", checkExpiration);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", checkExpiration);
    };
  }, [user?.uid, user?.subscriptionStatus, user?.subscriptionExpiry, user?.role]);

  // Keep athlete fitness tier mirrored in localStorage whenever Firestore user/onboarding loads or updates
  useEffect(() => {
    if (user) {
      persistAthleteTier(resolveAthleteTier(user));
    }
  }, [user?.uid, user?.fitnessLevel, (user as any)?.workoutExperience]);

  const filterSaveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveWorkoutFiltersToFirebase = (uid: string, filters: WorkoutLibraryFilters) => {
    if (isMockFirebase) return;
    const authUid = getVerifiedFirebaseUid(uid);
    if (!authUid) return;
    if (filterSaveTimerRef.current) clearTimeout(filterSaveTimerRef.current);
    filterSaveTimerRef.current = setTimeout(async () => {
      const currentAuthUid = getVerifiedFirebaseUid(uid);
      if (!currentAuthUid) return;
      try {
        await safeFirestoreSetDoc(doc(db, "workout_library_filters", currentAuthUid), {
          userId: currentAuthUid,
          ...filters,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch (error) {
        console.warn("Error saving workout filters to Firestore:", error);
      }
    }, 600);
  };

  const loadWorkoutFilters = async (uid: string) => {
    const defaults = {
      searchQuery: "",
      selectedCategory: "All",
      selectedDifficulty: "All",
      selectedMuscleGroup: "All",
      selectedEquipment: "All",
      selectedExerciseType: "All",
      selectedTrainingGoal: "All",
      activeBrowseTab: "all" as const,
      selectedEnvironment: "all" as const
    };

    const pFilters = localStorage.getItem(`fit_workout_filters_${uid}`);
    if (pFilters) {
      try {
        const parsed = JSON.parse(pFilters);
        if (parsed && typeof parsed === "object") {
          const loaded: WorkoutLibraryFilters = {
            searchQuery: "",
            selectedCategory: typeof parsed.selectedCategory === "string" ? parsed.selectedCategory : defaults.selectedCategory,
            selectedDifficulty: typeof parsed.selectedDifficulty === "string" ? parsed.selectedDifficulty : defaults.selectedDifficulty,
            selectedMuscleGroup: typeof parsed.selectedMuscleGroup === "string" ? parsed.selectedMuscleGroup : defaults.selectedMuscleGroup,
            selectedEquipment: typeof parsed.selectedEquipment === "string" ? parsed.selectedEquipment : defaults.selectedEquipment,
            selectedExerciseType: typeof parsed.selectedExerciseType === "string" ? parsed.selectedExerciseType : defaults.selectedExerciseType,
            selectedTrainingGoal: typeof parsed.selectedTrainingGoal === "string" ? parsed.selectedTrainingGoal : defaults.selectedTrainingGoal,
            activeBrowseTab: (parsed.activeBrowseTab === "bodyparts" || parsed.activeBrowseTab === "cardio" || parsed.activeBrowseTab === "mobility" || parsed.activeBrowseTab === "programs" || parsed.activeBrowseTab === "all") ? parsed.activeBrowseTab : defaults.activeBrowseTab,
            selectedEnvironment: (parsed.selectedEnvironment === "home" || parsed.selectedEnvironment === "gym") ? parsed.selectedEnvironment : defaults.selectedEnvironment
          };
          setWorkoutFiltersState(loaded);
        }
      } catch (e) {}
    }
    const authUid = !isMockFirebase ? getVerifiedFirebaseUid(uid) : null;
    if (authUid) {
      try {
        const snap = await getDoc(doc(db, "workout_library_filters", authUid));
        if (snap.exists()) {
          const data = snap.data();
          const loadedFilters: WorkoutLibraryFilters = {
            searchQuery: "",
            selectedCategory: typeof data.selectedCategory === "string" ? data.selectedCategory : defaults.selectedCategory,
            selectedDifficulty: typeof data.selectedDifficulty === "string" ? data.selectedDifficulty : defaults.selectedDifficulty,
            selectedMuscleGroup: typeof data.selectedMuscleGroup === "string" ? data.selectedMuscleGroup : defaults.selectedMuscleGroup,
            selectedEquipment: typeof data.selectedEquipment === "string" ? data.selectedEquipment : defaults.selectedEquipment,
            selectedExerciseType: typeof data.selectedExerciseType === "string" ? data.selectedExerciseType : defaults.selectedExerciseType,
            selectedTrainingGoal: typeof data.selectedTrainingGoal === "string" ? data.selectedTrainingGoal : defaults.selectedTrainingGoal,
            activeBrowseTab: (data.activeBrowseTab === "bodyparts" || data.activeBrowseTab === "cardio" || data.activeBrowseTab === "mobility" || data.activeBrowseTab === "programs" || data.activeBrowseTab === "all") ? data.activeBrowseTab : defaults.activeBrowseTab,
            selectedEnvironment: (data.selectedEnvironment === "home" || data.selectedEnvironment === "gym") ? data.selectedEnvironment : defaults.selectedEnvironment
          };
          setWorkoutFiltersState(loadedFilters);
          safeSetItem(`fit_workout_filters_${uid}`, JSON.stringify(loadedFilters));
        }
      } catch (error) {
        console.warn("Failed to fetch workout filters from Firestore:", error);
      }
    }
  };

  const saveProgramProgressToFirebase = async (uid: string, progress: Record<string, ProgramProgressItem>) => {
    const authUid = !isMockFirebase ? getVerifiedFirebaseUid(uid) : null;
    if (!authUid) return;
    try {
      await safeFirestoreSetDoc(doc(db, "user_program_progress", authUid), {
        userId: authUid,
        progress,
        updatedAt: new Date().toISOString()
      }, { merge: true });
    } catch (error) {
      console.warn("Error saving program progress to Firestore:", error);
    }
  };

  const loadProgramProgress = async (uid: string) => {
    const key = `fit_program_progress_${uid}`;
    const stored = localStorage.getItem(key);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === "object") {
          setProgramProgressState(prev => ({ ...DEFAULT_PROGRAM_PROGRESS, ...prev, ...parsed }));
        }
      } catch (e) {}
    }
    const authUid = !isMockFirebase ? getVerifiedFirebaseUid(uid) : null;
    if (authUid) {
      try {
        const snap = await getDoc(doc(db, "user_program_progress", authUid));
        if (snap.exists()) {
          const data = snap.data();
          if (data && data.progress && typeof data.progress === "object") {
            setProgramProgressState(prev => {
              const merged = { ...DEFAULT_PROGRAM_PROGRESS, ...prev, ...data.progress };
              safeSetItem(key, JSON.stringify(merged));
              return merged;
            });
          }
        }
      } catch (err) {
        console.warn("Failed to fetch program progress from Firestore:", err);
      }
    }
  };

  const enrollProgram = useCallback(async (programId: string, details?: Partial<ProgramProgressItem>) => {
    const now = new Date().toISOString();
    setProgramProgressState(prev => {
      const existing = prev[programId] || DEFAULT_PROGRAM_PROGRESS[programId] || {
        programId,
        programTitle: details?.programTitle || programId.replace(/_/g, " ").toUpperCase(),
        category: details?.category || "Fitness Program",
        imageUrl: details?.imageUrl || "/assets/programs/immortal-90-day.jpg",
        viewName: details?.viewName || "challenges",
        enrolled: true,
        hasJoined: true,
        enrolledByUser: true,
        enrolledAt: now,
        currentDay: 1,
        currentWeek: 1,
        currentWorkoutIndex: 0,
        lastStoppedWorkoutName: details?.lastStoppedWorkoutName || "Day 1 Workout",
        lastStoppedWorkoutId: details?.lastStoppedWorkoutId || `${programId}_d1_w0`,
        lastStoppedAt: now,
        completedWorkoutIds: [],
        totalWorkouts: details?.totalWorkouts || 10,
        progressPercent: 0
      };

      const updated: ProgramProgressItem = {
        ...existing,
        ...details,
        enrolled: true,
        hasJoined: true,
        enrolledByUser: true,
        enrolledAt: existing.enrolled ? existing.enrolledAt : now,
        lastStoppedAt: now
      };

      const next: Record<string, ProgramProgressItem> = {};
      for (const [k, item] of Object.entries(prev)) {
        if (!item) continue;
        if (k === programId) continue;
        const normK = normalizeProgramCatalogKey(k);
        const normTarget = normalizeProgramCatalogKey(programId);
        if (normK === normTarget) {
          next[k] = item;
        } else if (item.enrolled) {
          // Archive previous active plan while preserving all workout completion history
          next[k] = {
            ...item,
            enrolled: false,
            isArchived: true,
            archivedAt: now,
          };
        } else {
          next[k] = item;
        }
      }
      next[programId] = {
        ...updated,
        isArchived: false,
        archivedAt: undefined,
      };
      try {
        const uid = auth?.currentUser?.uid;
        safeSetItem("fit_program_progress_guest", JSON.stringify(next));
        if (uid) {
          safeSetItem(`fit_program_progress_${uid}`, JSON.stringify(next));
          saveProgramProgressToFirebase(uid, next);
        }
      } catch (e) {}
      return next;
    });
  }, []);

  const updateProgramProgress = useCallback(async (programId: string, updates: Partial<ProgramProgressItem>) => {
    setProgramProgressState(prev => {
      const existing = prev[programId] || DEFAULT_PROGRAM_PROGRESS[programId];
      if (!existing) return prev;

      const updated: ProgramProgressItem = {
        ...existing,
        ...updates,
        enrolled: updates.enrolled ?? existing.enrolled,
        hasJoined: updates.hasJoined ?? existing.hasJoined ?? true,
        enrolledByUser: updates.enrolledByUser ?? existing.enrolledByUser ?? true,
        lastStoppedAt: updates.lastStoppedAt || new Date().toISOString()
      };

      const next = { ...prev, [programId]: updated };
      try {
        const uid = auth?.currentUser?.uid;
        safeSetItem("fit_program_progress_guest", JSON.stringify(next));
        if (uid) {
          safeSetItem(`fit_program_progress_${uid}`, JSON.stringify(next));
          saveProgramProgressToFirebase(uid, next);
        }
      } catch (e) {}
      return next;
    });
  }, []);

  const recordProgramStopPoint = useCallback(async (
    programId: string,
    workoutName: string,
    workoutId?: string,
    day?: number,
    week?: number,
    extra?: Partial<ProgramProgressItem>
  ) => {
    setProgramProgressState(prev => {
      const existing = prev[programId] || DEFAULT_PROGRAM_PROGRESS[programId];
      if (
        existing &&
        existing.lastStoppedWorkoutName === workoutName &&
        existing.lastStoppedWorkoutId === (workoutId || existing.lastStoppedWorkoutId) &&
        (day === undefined || existing.currentDay === day) &&
        (week === undefined || existing.currentWeek === week)
      ) {
        return prev;
      }

      const now = new Date().toISOString();
      const base = existing || {
        programId,
        programTitle: extra?.programTitle || programId.replace(/_/g, " ").toUpperCase(),
        category: extra?.category || "Fitness Program",
        imageUrl: extra?.imageUrl || "/assets/programs/immortal-90-day.jpg",
        viewName: extra?.viewName || "challenges",
        enrolled: true,
        hasJoined: true,
        enrolledByUser: true,
        enrolledAt: now,
        currentDay: day || 1,
        currentWeek: week || 1,
        currentWorkoutIndex: 0,
        lastStoppedWorkoutName: workoutName,
        lastStoppedWorkoutId: workoutId,
        lastStoppedAt: now,
        completedWorkoutIds: [],
        totalWorkouts: extra?.totalWorkouts || 10,
        progressPercent: 0
      };

      const updated: ProgramProgressItem = {
        ...base,
        ...extra,
        enrolled: true,
        hasJoined: true,
        enrolledByUser: true,
        currentDay: day !== undefined ? day : base.currentDay,
        currentWeek: week !== undefined ? week : base.currentWeek,
        lastStoppedWorkoutName: workoutName,
        lastStoppedWorkoutId: workoutId || base.lastStoppedWorkoutId,
        lastStoppedAt: now
      };

      const next = { ...prev, [programId]: updated };
      try {
        const uid = auth?.currentUser?.uid;
        safeSetItem("fit_program_progress_guest", JSON.stringify(next));
        if (uid) {
          safeSetItem(`fit_program_progress_${uid}`, JSON.stringify(next));
          saveProgramProgressToFirebase(uid, next);
        }
      } catch (e) {}
      return next;
    });
  }, []);

  const markProgramWorkoutComplete = useCallback(async (
    programId: string,
    workoutId: string,
    nextWorkoutNameOrDay?: string | number,
    day?: number,
    week?: number
  ) => {
    const now = new Date().toISOString();
    setProgramProgressState(prev => {
      const existing: ProgramProgressItem = prev[programId] || DEFAULT_PROGRAM_PROGRESS[programId] || {
        programId,
        programTitle: typeof nextWorkoutNameOrDay === "string" ? nextWorkoutNameOrDay : programId,
        enrolled: true,
        hasJoined: true,
        enrolledByUser: true,
        enrolledAt: now,
        currentDay: 1,
        currentWeek: 1,
        currentWorkoutIndex: 0,
        lastStoppedWorkoutName: `Day 1`,
        lastStoppedAt: now,
        completedWorkoutIds: [],
        totalWorkouts: 30,
        progressPercent: 0
      };

      const completed = Array.from(new Set([...(existing.completedWorkoutIds || []), workoutId]));
      const total = existing.totalWorkouts || 10;
      const progressPercent = Math.min(100, Math.round((completed.length / total) * 100));

      const nextName = typeof nextWorkoutNameOrDay === "string" ? nextWorkoutNameOrDay : existing.lastStoppedWorkoutName;
      const resolvedDay = day !== undefined ? day : (typeof nextWorkoutNameOrDay === "number" ? nextWorkoutNameOrDay : existing.currentDay);

      const updated: ProgramProgressItem = {
        ...existing,
        enrolled: true,
        hasJoined: true,
        enrolledByUser: true,
        completedWorkoutIds: completed,
        progressPercent,
        currentDay: resolvedDay,
        currentWeek: week !== undefined ? week : existing.currentWeek,
        lastStoppedWorkoutName: nextName,
        lastStoppedWorkoutId: workoutId,
        lastStoppedAt: now
      };

      const next = { ...prev, [programId]: updated };
      try {
        const uid = auth?.currentUser?.uid;
        safeSetItem("fit_program_progress_guest", JSON.stringify(next));
        if (uid) {
          safeSetItem(`fit_program_progress_${uid}`, JSON.stringify(next));
          saveProgramProgressToFirebase(uid, next);
        }
      } catch (e) {}
      return next;
    });
  }, []);

  const prepareNextProgramWorkout = useCallback((
    programId: string,
    completedDay: number,
    totalDays?: number
  ) => {
    const cleanId = String(programId || "").trim();
    if (!cleanId) return;
    const safeCompleted = Math.max(1, Math.floor(Number(completedDay) || 1));
    const now = new Date().toISOString();

    setProgramProgressState((prev) => {
      const existing: ProgramProgressItem = prev[cleanId] || DEFAULT_PROGRAM_PROGRESS[cleanId] || {
        programId: cleanId,
        programTitle: cleanId,
        enrolled: true,
        hasJoined: true,
        enrolledByUser: true,
        enrolledAt: now,
        currentDay: safeCompleted,
        currentWeek: Math.ceil(safeCompleted / 7),
        currentWorkoutIndex: Math.max(0, safeCompleted - 1),
        lastStoppedWorkoutName: `Day ${safeCompleted}`,
        lastStoppedAt: now,
        completedWorkoutIds: [],
        totalWorkouts: totalDays && totalDays > 0 ? totalDays : 30,
        progressPercent: 0
      };

      const total = Math.max(
        1,
        Number(totalDays && totalDays > 0 ? totalDays : existing.totalWorkouts) || 30
      );
      const targetNextDay = Math.min(total, safeCompleted + 1);
      const currentDay = Math.max(Number(existing.currentDay) || 1, targetNextDay);
      const completedKey = `day_${safeCompleted}`;
      const alreadyHasDay = (existing.completedWorkoutIds || []).some(
        (id) => id === completedKey || id.endsWith(`_day_${safeCompleted}`)
      );
      const completedIds = alreadyHasDay
        ? existing.completedWorkoutIds || []
        : Array.from(new Set([...(existing.completedWorkoutIds || []), completedKey]));

      // Skip redundant state/Firestore writes when already prepared for this day
      if (existing.currentDay >= currentDay && alreadyHasDay) {
        return prev;
      }

      const updated: ProgramProgressItem = {
        ...existing,
        enrolled: true,
        hasJoined: true,
        enrolledByUser: true,
        currentDay,
        currentWeek: Math.ceil(currentDay / 7),
        currentWorkoutIndex: Math.max(0, currentDay - 1),
        completedWorkoutIds: completedIds,
        totalWorkouts: total,
        progressPercent: Math.min(100, Math.round((completedIds.length / total) * 100)),
        lastStoppedWorkoutName: `Day ${currentDay} Ready`,
        lastStoppedAt: now
      };

      const next = { ...prev, [cleanId]: updated };
      try {
        const uid = auth?.currentUser?.uid;
        safeSetItem("fit_program_progress_guest", JSON.stringify(next));
        if (uid) {
          safeSetItem(`fit_program_progress_${uid}`, JSON.stringify(next));
          saveProgramProgressToFirebase(uid, next);
        }
      } catch {}
      return next;
    });
  }, []);

  const resumeProgram = useCallback((programId: string) => {
    try {
      window.sessionStorage.setItem("afh_focus_gif_player", "1");
    } catch {}
    const item = programProgress[programId] || DEFAULT_PROGRAM_PROGRESS[programId];
    if (!item) {
      setView("challenges");
      return;
    }
    if (item.viewName) {
      setView(item.viewName === "challenges" && (programId === "90_day_immortal" || programId === "immortal_90") ? "immortal-90" : item.viewName);
    } else if (programId === "90_day_immortal" || programId === "immortal_90") {
      setView("immortal-90");
    } else if (programId === "women_confidence") {
      setView("women-confidence");
    } else if (programId === "belly_fat_shred") {
      setView("belly-fat-shred");
    } else if (programId.includes("home_180") || programId === "home_workout_challenge") {
      setView("home-workout-challenge");
    } else if (programId === "posture_vitality") {
      setView("posture-vitality");
    } else if (programId === "lifestyle_academy") {
      setView("lifestyle-academy");
    } else {
      setView("challenges");
    }
  }, [programProgress]);

  const activeProgramId = user?.activeProgramId || null;

  const setActiveTrainingProgram = useCallback(async (
    programId: string,
    details?: Partial<ProgramProgressItem>
  ) => {
    const cleanId = String(programId || "").trim();
    if (!cleanId) return;
    const now = new Date().toISOString();

    await enrollProgram(cleanId, details);

    setUser((prev) => {
      if (!prev) return prev;
      const updatedUser: UserProfile = {
        ...prev,
        activeProgramId: cleanId,
        activeProgramUpdatedAt: now,
      };
      try {
        if (updatedUser.uid) {
          safeSetItem(`fit_user_${updatedUser.uid}`, JSON.stringify(updatedUser));
          safeSetItem("fit_active_user", JSON.stringify(updatedUser));
          safeSetItem("fit_last_known_user", JSON.stringify(updatedUser));
        }
      } catch {}
      return updatedUser;
    });

    const authUid = !isMockFirebase ? getVerifiedFirebaseUid(user?.uid) : null;
    if (authUid) {
      safeFirestoreSetDoc(
        doc(db, "users", authUid),
        {
          activeProgramId: cleanId,
          activeProgramUpdatedAt: now,
        },
        { merge: true }
      ).catch((err) => {
        console.warn("Could not persist activeProgramId to Firestore:", err);
      });
    }
  }, [enrollProgram, user?.uid]);

  const getActiveEnrolledPrograms = useCallback((): ProgramProgressItem[] => {
    const explicitId = user?.activeProgramId ? String(user.activeProgramId).trim() : "";
    const explicitNorm = explicitId ? normalizeProgramCatalogKey(explicitId) : "";

    const sorted = Object.values(programProgress || {})
      .filter(p => Boolean(p && !p.isArchived && p.enrolled && (p.hasJoined || p.enrolledByUser || (p.completedWorkoutIds && p.completedWorkoutIds.length > 0) || (p.progressPercent && p.progressPercent > 0))))
      .sort((a, b) => {
        if (explicitNorm) {
          const aMatch = a.programId === explicitId || normalizeProgramCatalogKey(a.programId) === explicitNorm;
          const bMatch = b.programId === explicitId || normalizeProgramCatalogKey(b.programId) === explicitNorm;
          if (aMatch && !bMatch) return -1;
          if (!aMatch && bMatch) return 1;
        }
        return new Date(b?.lastStoppedAt || 0).getTime() - new Date(a?.lastStoppedAt || 0).getTime();
      });

    // Enforce strictly one active plan per user
    return sorted.slice(0, 1);
  }, [programProgress, user?.activeProgramId]);

  const setWorkoutFilters = useCallback((filters: Partial<WorkoutLibraryFilters>) => {
    setWorkoutFiltersState(prev => {
      const updated = { ...prev, ...filters };
      try {
        // Always save to guest key as fallback
        safeSetItem("fit_workout_filters_guest", JSON.stringify(updated));
        if (auth?.currentUser?.uid) {
          safeSetItem(`fit_workout_filters_${auth.currentUser.uid}`, JSON.stringify(updated));
          saveWorkoutFiltersToFirebase(auth.currentUser.uid, updated);
        }
      } catch (e) {}
      return updated;
    });
  }, []);

  const resetAllSettings = useCallback(async (): Promise<boolean> => {
    try {
      console.log("[AppContext] Executing comprehensive settings reset while strictly preserving user data and history...");
      
      // 1. Reset theme back to automatic System Default
      try {
        hasExplicitThemeChangeRef.current = true;
        setThemeModeState("system");
        applyResolvedThemeToDocument(resolveTheme("system", getSystemResolvedTheme()), "system");
        if (auth?.currentUser?.uid && !isMockFirebase) {
          safeFirestoreSetDoc(doc(db, "users", auth.currentUser.uid), { themePreference: "system" }, { merge: true });
        }
      } catch (e) {}

      // 2. Reset workout library search filters to fresh defaults
      const defaultFilters: WorkoutLibraryFilters = {
        searchQuery: "",
        selectedCategory: "All",
        selectedDifficulty: "All",
        selectedMuscleGroup: "All",
        selectedEquipment: "All",
        selectedExerciseType: "All",
        selectedTrainingGoal: "All",
        activeBrowseTab: "all",
        selectedEnvironment: "all"
      };
      setWorkoutFiltersState(defaultFilters);
      try {
        if (auth?.currentUser?.uid) {
          localStorage.setItem(`fit_workout_filters_${auth.currentUser.uid}`, JSON.stringify(defaultFilters));
          saveWorkoutFiltersToFirebase(auth.currentUser.uid, defaultFilters);
        }
        localStorage.setItem("fit_workout_filters_guest", JSON.stringify(defaultFilters));
      } catch (e) {}

      // 3. Reset calibration goals to standard optimal fitness targets
      const defaultCalibration: CalibrationGoals = {
        userId: auth?.currentUser?.uid || "guest",
        dailyHydrationGoal: 10,
        dailySleepGoal: 8.0,
        targetReadinessScore: 85,
        targetRestingHeartRate: 60,
        updatedAt: new Date().toISOString()
      };
      setCalibrationGoals(defaultCalibration);
      if (auth?.currentUser?.uid && !isMockFirebase) {
        try {
          const calibRef = doc(db, "users", auth.currentUser.uid, "calibrationGoals", "current");
          await safeFirestoreSetDoc(calibRef, defaultCalibration, { merge: true });
        } catch (e) {
          console.warn("Could not sync default calibration goals to Firestore:", e);
        }
      }

      // 4. Reset Program Progress tracking indicators back to Day 1 start
      setProgramProgressState(DEFAULT_PROGRAM_PROGRESS);
      try {
        if (auth?.currentUser?.uid) {
          localStorage.setItem(`fit_program_progress_${auth.currentUser.uid}`, JSON.stringify(DEFAULT_PROGRAM_PROGRESS));
          saveProgramProgressToFirebase(auth.currentUser.uid, DEFAULT_PROGRAM_PROGRESS);
        }
        localStorage.setItem("fit_program_progress_guest", JSON.stringify(DEFAULT_PROGRAM_PROGRESS));
      } catch (e) {}

      // 5. Reset all Challenge Engine states, workout cooldown timers, and active challenge progress across all workouts
      try {
        const uid = auth?.currentUser?.uid || "guest";
        const challengeKeysToRemove = [
          `alex_challenge_engine_state_v3_${uid}`,
          `alex_challenge_engine_state_v3_guest`,
          `alex_challenge_engine_state_v3_null`,
          `alex_challenge_wait_state_${uid}`,
          `alex_challenge_wait_state_guest`,
          `premium_90_day_challenge_${uid}`,
          `premium_90_day_challenge_guest`,
          `fit_women_confidence_${uid}`,
          `fit_women_confidence_guest`,
          `fit_challenge_progress_${uid}`,
          `fit_challenge_progress_guest`,
          `fit_lifestyle_progress_${uid}`,
          `fit_lifestyle_progress_guest`
        ];

        challengeKeysToRemove.forEach(k => {
          try { localStorage.removeItem(k); } catch (e) {}
        });

        // Also clean any program_wait_state keys in localStorage
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && (k.startsWith("program_wait_state_") || k.startsWith("alex_challenge_") || k.startsWith("fit_program_timer_"))) {
            try { localStorage.removeItem(k); } catch (e) {}
          }
        }
      } catch (e) {
        console.warn("Could not reset all workout engine storage keys:", e);
      }

      // 6. Clean up temporary routing, attempt, and cache flags in localStorage
      const keysToRemove = [
        "fit_attempted_view",
        "fit_upgrade_reason",
        "fit_pending_oauth_provider",
        "fit_pending_name",
        "fit_video_query",
        "fit_search_term",
        "fit_active_tab"
      ];
      keysToRemove.forEach(k => {
        try { localStorage.removeItem(k); } catch (e) {}
      });

      // Notify any active components to re-synchronize clean defaults
      try {
        window.dispatchEvent(new Event("storage"));
        window.dispatchEvent(new CustomEvent("fit_settings_reset"));
      } catch (e) {}

      // 7. Reset view to "home" to start new on this website
      replaceView("home", -1);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return true;
    } catch (err) {
      console.error("Error resetting settings:", err);
      return false;
    }
  }, [replaceView]);

  const loadUserData = (uid: string) => {
    // Load Workout Library Search and Filters from local/cloud
    loadWorkoutFilters(uid);
    loadProgramProgress(uid);

    // Custom programs loading
    const pCustomProgs = localStorage.getItem(`fit_custom_programs_${uid}`);
    if (pCustomProgs) {
      try {
        const parsed = JSON.parse(pCustomProgs) as CustomProgram[];
        const normalized = parsed.map(prog => ({
          ...prog,
          schedule: (prog.schedule || []).map(item => ({
            ...item,
            exercises: (item.exercises || []).map(ex => ({
              ...ex,
              id: normalizeExerciseId(ex.id)
            }))
          }))
        }));
        setCustomPrograms(normalized);
      } catch (e) {
        setCustomPrograms([]);
      }
    }

    const verifiedAuthUid = !isMockFirebase ? getVerifiedFirebaseUid(uid) : null;

    if (verifiedAuthUid) {
      const q = query(collection(db, "custom_programs"), where("userId", "==", verifiedAuthUid));
      getDocs(q)
        .then((snapshot) => {
          const list: CustomProgram[] = [];
          snapshot.forEach((d) => {
            const rawProg = d.data() as CustomProgram;
            const normalizedProg: CustomProgram = {
              ...rawProg,
              schedule: (rawProg.schedule || []).map(item => ({
                ...item,
                exercises: (item.exercises || []).map(ex => ({
                  ...ex,
                  id: normalizeExerciseId(ex.id)
                }))
              }))
            };
            list.push(normalizedProg);
          });
          list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          setCustomPrograms(list);
          safeSetItem(`fit_custom_programs_${uid}`, JSON.stringify(list));
        })
        .catch((err) => {
          console.warn("Error fetching custom programs from firestore: ", err);
        });
    }

    // Standard Local Storage keys mapped to specific users so we survive any Firestore quotas/permissions
    const pSaves = localStorage.getItem(`fit_saves_${uid}`);
    if (pSaves) {
      try {
        const parsed = JSON.parse(pSaves) as string[];
        const normalized = Array.from(new Set(parsed.map(normalizeExerciseId)));
        setSavedWorkouts(normalized);
      } catch (e) {
        setSavedWorkouts([]);
      }
    }

    // Hydrate saved workouts from Firestore
    if (verifiedAuthUid) {
      getDoc(doc(db, "saved_workouts", verifiedAuthUid))
        .then((snapshot) => {
          if (snapshot.exists()) {
            const data = snapshot.data();
            if (Array.isArray(data?.workoutIds)) {
              const normalized: string[] = Array.from(new Set(data.workoutIds.map((id: any) => normalizeExerciseId(String(id)))));
              setSavedWorkouts(normalized);
              safeSetItem(`fit_saves_${uid}`, JSON.stringify(normalized));
            }
          }
        })
        .catch((err) => console.warn("Failed to fetch saved_workouts from firestore:", err));
    }

    const pLogs = localStorage.getItem(`fit_activity_${uid}`);
    if (pLogs) {
      try {
        const parsed = JSON.parse(pLogs) as ActivityLog[];
        const normalized = parsed.map(log => ({
          ...log,
          exerciseId: normalizeExerciseId(log.exerciseId)
        }));
        setActivityLogs(normalized);
      } catch (e) {
        setActivityLogs([]);
      }
    }

    // Load completed activity logs from Firestore if active
    if (verifiedAuthUid) {
      const qActivity = query(collection(db, "user_workout_actions"), where("userId", "==", verifiedAuthUid));
      getDocs(qActivity)
        .then((snapshot) => {
          const list: ActivityLog[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            if (data.completed) {
              const normId = normalizeExerciseId(data.workoutId);
              list.push({
                id: data.id,
                exerciseId: normId,
                exerciseName: data.workoutId, // Fallback, resolved dynamically
                date: data.loggedAt || new Date().toISOString(),
                notes: data.notes
              });
            }
          });
          list.sort((a, b) => b.date.localeCompare(a.date));
          if (list.length > 0) {
            setActivityLogs(list);
            safeSetItem(`fit_activity_${uid}`, JSON.stringify(list));
          }
        })
        .catch((err) => console.warn("Failed to fetch user_workout_actions from firestore:", err));
    }

    const pWeights = localStorage.getItem(`fit_weights_${uid}`);
    if (pWeights) {
      try {
        setWeightLogs(JSON.parse(pWeights));
      } catch (e) {
        // Fallback in case of parse error
        setWeightLogs([]);
      }
    } else {
      setWeightLogs([]);
    }

    // Load progress logs from Firestore if active
    if (verifiedAuthUid) {
      const qProgress = query(collection(db, "progress_logs"), where("userId", "==", verifiedAuthUid));
      getDocs(qProgress)
        .then((snapshot) => {
          const list: WeightGoalLog[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            list.push({
              id: data.id,
              date: data.date,
              weight: data.weight,
              bodyFat: data.bodyFat || undefined
            });
          });
          list.sort((a, b) => a.date.localeCompare(b.date));
          if (list.length > 0) {
            setWeightLogs(list);
            safeSetItem(`fit_weights_${uid}`, JSON.stringify(list));
          }
        })
        .catch((err) => console.warn("Failed to fetch progress_logs from firestore:", err));
    }

    const pVitals = localStorage.getItem(`fit_vitals_${uid}`);
    if (pVitals) {
      try {
        setVitalsLogs(JSON.parse(pVitals));
      } catch (e) {
        setVitalsLogs([]);
      }
    } else {
      setVitalsLogs([]);
    }

    if (verifiedAuthUid) {
      const qVitals = query(collection(db, "vitals_logs"), where("userId", "==", verifiedAuthUid));
      getDocs(qVitals)
        .then((snapshot) => {
          const list: VitalsLog[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            const sleep = typeof data.sleepDuration === "number" ? data.sleepDuration : 7.5;
            const hyd = typeof data.hydrationGlasses === "number" ? data.hydrationGlasses : 8;
            const rhr = typeof data.restingHeartRate === "number" ? data.restingHeartRate : undefined;
            const energy = typeof data.energyLevel === "number" ? data.energyLevel : undefined;
            const calcScore = typeof data.readinessScore === "number" ? data.readinessScore : calculateReadinessScore(sleep, hyd, rhr, energy).score;

            list.push({
              id: data.id || docSnap.id,
              userId: data.userId || uid,
              date: data.date,
              restingHeartRate: rhr,
              sleepDuration: sleep,
              hydrationGlasses: hyd,
              readinessScore: calcScore,
              energyLevel: energy,
              notes: data.notes || undefined,
              createdAt: data.createdAt || undefined
            });
          });
          list.sort((a, b) => a.date.localeCompare(b.date));
          if (list.length > 0) {
            setVitalsLogs(list);
            safeSetItem(`fit_vitals_${uid}`, JSON.stringify(list));
          }
        })
        .catch((err) => console.warn("Failed to fetch vitals_logs from firestore:", err));

      // Fetch calibration goals for user
      getDoc(doc(db, "calibration_goals", verifiedAuthUid))
        .then((docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            const loadedGoals: CalibrationGoals = {
              userId: uid,
              dailyHydrationGoal: typeof data.dailyHydrationGoal === "number" ? data.dailyHydrationGoal : 10,
              dailySleepGoal: typeof data.dailySleepGoal === "number" ? data.dailySleepGoal : 8.0,
              targetReadinessScore: typeof data.targetReadinessScore === "number" ? data.targetReadinessScore : 85,
              targetRestingHeartRate: typeof data.targetRestingHeartRate === "number" ? data.targetRestingHeartRate : 60,
              updatedAt: data.updatedAt || undefined
            };
            setCalibrationGoals(loadedGoals);
            safeSetItem(`fit_calibration_goals_${uid}`, JSON.stringify(loadedGoals));
          }
        })
        .catch((err) => console.warn("Failed to fetch calibration_goals from firestore:", err));
    }

    // Sync weekly progress reports
    loadWeeklyReports(uid);

    const pTrans = localStorage.getItem(`fit_trans_${uid}`);
    if (pTrans) {
      try {
        setTransactions(JSON.parse(pTrans));
      } catch (e) {
        setTransactions([]);
      }
    }

    const pChats = localStorage.getItem(`fit_chats_${uid}`);
    if (pChats) {
      try {
        setChatMessages(JSON.parse(pChats));
      } catch (e) {
        setChatMessages([]);
      }
    }

    // Load community posts
    if (!isMockFirebase && verifiedAuthUid) {
      getDocs(query(collection(db, "community_posts"), limit(100)))
        .then((snapshot) => {
          recordFirestoreRead("community_posts", snapshot.size || 1);
          recordFirestoreSuccess();
          const list: CommunityPost[] = [];
          snapshot.forEach((d) => list.push(d.data() as CommunityPost));
          list.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
          if (list.length > 0) {
            setCommunityPosts(list);
            safeSetItem("fit_community_posts", JSON.stringify(list));
          } else {
            loadLocalCommunitySeed();
          }
        })
        .catch((err: any) => {
          recordFirestoreError("community_posts", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
          loadLocalCommunitySeed();
        });
    } else {
      loadLocalCommunitySeed();
    }

    // Load testimonials
    if (!isMockFirebase) {
      getDocs(query(collection(db, "testimonials"), limit(100)))
        .then((snapshot) => {
          recordFirestoreRead("testimonials", snapshot.size || 1);
          recordFirestoreSuccess();
          const list: Testimonial[] = [];
          snapshot.forEach((d) => list.push(d.data() as Testimonial));
          list.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
          if (list.length > 0) {
            setTestimonials(list);
            safeSetItem("fit_testimonials", JSON.stringify(list));
          } else {
            loadLocalTestimonialSeed();
          }
        })
        .catch((err: any) => {
          recordFirestoreError("testimonials", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
          loadLocalTestimonialSeed();
        });
    } else {
      loadLocalTestimonialSeed();
    }

    // Gather overall admin analytics dataset safely
    const adminSavedUsers = localStorage.getItem("all_system_users");

    let parsedUsers: UserProfile[] | null = null;
    if (adminSavedUsers) {
      try {
        parsedUsers = JSON.parse(adminSavedUsers);
      } catch (e) {}
    }

    if (parsedUsers) {
      setAllSystemUsers(parsedUsers);
    } else {
      setAllSystemUsers([]);
    }
  };

  const syncUserToStorageAndPlatform = async (updated: UserProfile) => {
    setStoredTimeZone(updated.timeZone);
    setUser(updated);
    if (updated.uid) {
      safeSetItem(`fit_user_${updated.uid}`, JSON.stringify(updated));
      safeSetItem("fit_active_user", JSON.stringify(updated));
      safeSetItem("fit_last_known_user", JSON.stringify(updated));
      safeSetItem("fit_active_uid", updated.uid);
      if (updated.email) {
        safeSetItem("fit_saved_email", updated.email);
      }
      localStorage.removeItem("fit_explicitly_logged_out");
    }
    
    // Update admin analytics list
    setAllSystemUsers(prev => {
      const filtered = prev.filter(u => u.uid !== updated.uid);
      const nextList = [...filtered, updated];
      safeSetItem("all_system_users", JSON.stringify(nextList));
      return nextList;
    });

    const authUid = !isMockFirebase ? getVerifiedFirebaseUid(updated.uid) : null;
    if (authUid) {
      const syncPayload = cleanFirestoreData({ ...updated });
      delete (syncPayload as any).role;
      delete (syncPayload as any).isAdmin;
      delete (syncPayload as any).admin;
      delete (syncPayload as any).onboarded;
      if ("onboardingStep" in syncPayload) {
        const step = Number((syncPayload as any).onboardingStep);
        if (!Number.isFinite(step) || step < 1 || step > 5) {
          delete (syncPayload as any).onboardingStep;
        }
      }
      if (
        "nutritionProfile" in syncPayload &&
        ((syncPayload as any).nutritionProfile === null ||
          typeof (syncPayload as any).nutritionProfile !== "object" ||
          Array.isArray((syncPayload as any).nutritionProfile))
      ) {
        delete (syncPayload as any).nutritionProfile;
      }
      // Fire-and-forget background synchronization to prevent UI main-thread latency or blockage from TCP offline retries
      setDoc(doc(db, "users", authUid), syncPayload, { merge: true })
        .catch(err => {
          console.warn("Firestore background sync failed, relying on local state:", err);
        });
    }
  };

  // --- AUTH SERVICES ---
  
  const verifyExistingAccountOrReject = async (
    firebaseUser: any,
    isNewAuthUser: boolean,
    provider: "google" | "apple" | "email"
  ): Promise<void> => {
    if (!auth) return;
    let idToken = "";
    try {
      idToken = await firebaseUser.getIdToken(false);
    } catch {
      await signOut(auth).catch(() => {});
      const err: any = new Error("Unable to verify your sign-in session. Please try again.");
      err.code = "auth/verification-failed";
      throw err;
    }

    let response: Response;
    try {
      response = await fetch(resolveApiUrl("/api/auth/verify-existing-account"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ isNewAuthUser, provider }),
      });
    } catch {
      await signOut(auth).catch(() => {});
      const err: any = new Error("Could not verify your account right now. Please check your connection and try again.");
      err.code = "auth/verification-failed";
      throw err;
    }

    let payload: any = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok || !payload?.allowed) {
      if (response.status === 403 && isNewAuthUser) {
        await firebaseUser.delete().catch(() => {});
      }
      await signOut(auth).catch(() => {});
      const isNotFound =
        response.status === 403 || payload?.code === "ACCOUNT_NOT_FOUND";
      const err: any = new Error(
        isNotFound
          ? NO_ACCOUNT_FOUND_MESSAGE
          : payload?.error || "Could not verify your account right now. Please try again."
      );
      err.code = isNotFound ? "auth/account-not-found" : "auth/verification-failed";
      throw err;
    }
  };

  const loginWithGoogle = async (opts?: AuthFlowOptions) => {
    const allowCreateAccount = Boolean(opts?.allowCreateAccount);
    setAuthError(null);
    if (!auth) {
      throw new Error("Authentication service is not configured yet.");
    }
    if (isCapacitorNative()) {
      try {
        localStorage.removeItem("fit_explicitly_logged_out");
        const { signInWithNativeGoogle } = await import("../platform/nativeAuth");
        if (!allowCreateAccount) {
          verifyingExistingAccountRef.current = true;
        }
        try {
          const nativeCred = await signInWithNativeGoogle(auth);
          if (nativeCred && nativeCred.user) {
            if (!allowCreateAccount) {
              const isNewAuthUser = Boolean(
                (nativeCred as any)?.additionalUserInfo?.isNewUser ||
                  getAdditionalUserInfo(nativeCred as any)?.isNewUser
              );
              await verifyExistingAccountOrReject(nativeCred.user, isNewAuthUser, "google");
            }
            let isNewSignUp = false;
            try {
              const userDocRef = doc(db, "users", nativeCred.user.uid);
              const snap = await getDoc(userDocRef);
              if (!snap.exists() || getOnboardingState(snap.data() as UserProfile, true).needsOnboarding) {
                isNewSignUp = true;
              }
            } catch (e) {
              console.warn("Could not check user doc during native Google login:", e);
            }
            verifyingExistingAccountRef.current = false;
            await processAuthSuccess(nativeCred.user, undefined, true, isNewSignUp);
            return;
          }
        } finally {
          verifyingExistingAccountRef.current = false;
        }
      } catch (err: any) {
        const info = describeAuthError(err, "google");
        setAuthError(info);
        const wrapped: any = new Error(info.message);
        wrapped.code = err?.code || info.code;
        throw wrapped;
      }
    }
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({
      prompt: 'select_account'
    });
    const useDirectRedirect = isIOSDevice() && isStandalonePWA() && !isInCrossOriginFrame();
    if (useDirectRedirect) {
      try {
        safeStorageSet("fit_pending_oauth_provider", "google");
        safeStorageSet("fit_pending_oauth_intent", allowCreateAccount ? "get_started" : "login_only");
        await signInWithRedirect(auth, provider);
        return;
      } catch (redirectErr: any) {
        console.warn("[iOS PWA Google Redirect Notice]:", redirectErr?.code, redirectErr?.message);
      }
    }
    let popupResult: any = null;
    try {
      if (!allowCreateAccount) {
        verifyingExistingAccountRef.current = true;
      }
      popupResult = await signInWithPopup(auth, provider);
    } catch (err: any) {
      verifyingExistingAccountRef.current = false;
      console.warn("[Google Auth Warning]:", err?.code, err?.message);
      if (
        err?.code === "auth/popup-blocked" ||
        err?.code === "auth/cancelled-popup-request" ||
        (err?.code === "auth/operation-not-supported-in-this-environment" && !isInCrossOriginFrame())
      ) {
        try {
          safeStorageSet("fit_pending_oauth_provider", "google");
          safeStorageSet("fit_pending_oauth_intent", allowCreateAccount ? "get_started" : "login_only");
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirectErr) {
          console.warn("Redirect fallback failed:", redirectErr);
        }
      }
      const info = describeAuthError(err, "google");
      setAuthError(info);
      const wrapped: any = new Error(info.message);
      wrapped.code = err?.code || info.code;
      throw wrapped;
    }

    if (popupResult && popupResult.user) {
      try {
        if (!allowCreateAccount) {
          const isNewAuthUser = Boolean(getAdditionalUserInfo(popupResult)?.isNewUser);
          await verifyExistingAccountOrReject(popupResult.user, isNewAuthUser, "google");
        }
        let isNewSignUp = false;
        try {
          const userDocRef = doc(db, "users", popupResult.user.uid);
          const snap = await getDoc(userDocRef);
          if (!snap.exists() || getOnboardingState(snap.data() as UserProfile, true).needsOnboarding) {
            isNewSignUp = true;
          }
        } catch (e) {
          console.warn("Could not check user doc during Google login:", e);
        }
        verifyingExistingAccountRef.current = false;
        await processAuthSuccess(popupResult.user, undefined, true, isNewSignUp);
        return;
      } catch (err: any) {
        const info = describeAuthError(err, "google");
        setAuthError(info);
        const wrapped: any = new Error(info.message);
        wrapped.code = err?.code || info.code;
        throw wrapped;
      } finally {
        verifyingExistingAccountRef.current = false;
      }
    }
    verifyingExistingAccountRef.current = false;
  };

  const loginWithApple = async (opts?: AuthFlowOptions) => {
    const allowCreateAccount = Boolean(opts?.allowCreateAccount);
    setAuthError(null);
    if (!auth) {
      throw new Error("Authentication service is not configured yet.");
    }
    if (isCapacitorNative()) {
      try {
        localStorage.removeItem("fit_explicitly_logged_out");
        const { signInWithNativeApple } = await import("../platform/nativeAuth");
        if (!allowCreateAccount) {
          verifyingExistingAccountRef.current = true;
        }
        try {
          const nativeCred = await signInWithNativeApple(auth);
          if (nativeCred && nativeCred.user) {
            if (!allowCreateAccount) {
              const isNewAuthUser = Boolean(
                (nativeCred as any)?.additionalUserInfo?.isNewUser ||
                  getAdditionalUserInfo(nativeCred as any)?.isNewUser
              );
              await verifyExistingAccountOrReject(nativeCred.user, isNewAuthUser, "apple");
            }
            let isNewSignUp = false;
            try {
              const userDocRef = doc(db, "users", nativeCred.user.uid);
              const snap = await getDoc(userDocRef);
              if (!snap.exists() || getOnboardingState(snap.data() as UserProfile, true).needsOnboarding) {
                isNewSignUp = true;
              }
            } catch (e) {
              console.warn("Could not check user doc during native Apple login:", e);
            }
            verifyingExistingAccountRef.current = false;
            await processAuthSuccess(nativeCred.user, undefined, true, isNewSignUp);
            return;
          }
        } finally {
          verifyingExistingAccountRef.current = false;
        }
      } catch (err: any) {
        const info = describeAuthError(err, "apple");
        setAuthError(info);
        const wrapped: any = new Error(info.message);
        wrapped.code = err?.code || info.code;
        throw wrapped;
      }
    }
    const provider = new OAuthProvider('apple.com');
    provider.addScope('email');
    provider.addScope('name');
    const useDirectRedirect = isIOSDevice() && isStandalonePWA() && !isInCrossOriginFrame();
    if (useDirectRedirect) {
      try {
        safeStorageSet("fit_pending_oauth_provider", "apple");
        safeStorageSet("fit_pending_oauth_intent", allowCreateAccount ? "get_started" : "login_only");
        await signInWithRedirect(auth, provider);
        return;
      } catch (redirectErr: any) {
        console.warn("[iOS PWA Apple Redirect Notice]:", redirectErr?.code, redirectErr?.message);
      }
    }
    let popupResult: any = null;
    try {
      if (!allowCreateAccount) {
        verifyingExistingAccountRef.current = true;
      }
      popupResult = await signInWithPopup(auth, provider);
    } catch (err: any) {
      verifyingExistingAccountRef.current = false;
      if (
        err?.code === "auth/popup-blocked" ||
        err?.code === "auth/cancelled-popup-request" ||
        (err?.code === "auth/operation-not-supported-in-this-environment" && !isInCrossOriginFrame())
      ) {
        try {
          safeStorageSet("fit_pending_oauth_provider", "apple");
          safeStorageSet("fit_pending_oauth_intent", allowCreateAccount ? "get_started" : "login_only");
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirectErr) {
          console.warn("Apple redirect fallback failed:", redirectErr);
        }
      }
      const info = describeAuthError(err, "apple");
      setAuthError(info);
      const wrapped: any = new Error(info.message);
      wrapped.code = err?.code || info.code;
      throw wrapped;
    }

    if (popupResult && popupResult.user) {
      try {
        if (!allowCreateAccount) {
          const isNewAuthUser = Boolean(getAdditionalUserInfo(popupResult)?.isNewUser);
          await verifyExistingAccountOrReject(popupResult.user, isNewAuthUser, "apple");
        }
        let isNewSignUp = false;
        try {
          const userDocRef = doc(db, "users", popupResult.user.uid);
          const snap = await getDoc(userDocRef);
          if (!snap.exists() || getOnboardingState(snap.data() as UserProfile, true).needsOnboarding) {
            isNewSignUp = true;
          }
        } catch (e) {
          console.warn("Could not check user doc during Apple login:", e);
        }
        verifyingExistingAccountRef.current = false;
        await processAuthSuccess(popupResult.user, undefined, true, isNewSignUp);
        return;
      } catch (err: any) {
        const info = describeAuthError(err, "apple");
        setAuthError(info);
        const wrapped: any = new Error(info.message);
        wrapped.code = err?.code || info.code;
        throw wrapped;
      } finally {
        verifyingExistingAccountRef.current = false;
      }
    }
    verifyingExistingAccountRef.current = false;
  };

  const signUpEmail = async (email: string, pass: string, name: string, remember: boolean = true, username?: string) => {
    if (!auth) {
      throw new Error("Authentication service is not configured yet.");
    }
    setLoading(true);
    localStorage.removeItem("fit_explicitly_logged_out");
    try {
      const normalizedEmail = (email || "").trim().toLowerCase();
      validateEmailAndPassword(normalizedEmail, pass, name, true);
      const cleanUsername = (username || "").trim().replace(/^@+/, "");
      const cleanUsernameLower = cleanUsername.toLowerCase();

      if (cleanUsernameLower && db) {
        try {
          const existingUname = await getDoc(doc(db, "usernames", cleanUsernameLower));
          if (existingUname.exists()) {
            throw new Error(`Username @${cleanUsername} is already taken. Please choose another.`);
          }
        } catch (uErr: any) {
          if (String(uErr?.message || "").includes("already taken")) throw uErr;
        }
      }

      const cred = await createUserWithEmailAndPassword(auth, normalizedEmail, pass);
      
      try {
        await updateProfile(cred.user, { displayName: name.trim() });
      } catch (profileErr) {
        console.warn("Could not update Firebase displayName:", profileErr);
      }

      if (cleanUsernameLower && db) {
        await setDoc(doc(db, "usernames", cleanUsernameLower), {
          uid: cred.user.uid,
          username: cleanUsernameLower,
          createdAt: new Date().toISOString()
        }).catch((e) => console.warn("[Usernames] Failed to reserve username:", e));
      }

      await processAuthSuccess(
        cred.user,
        {
          displayName: name.trim(),
          ...(cleanUsername ? { username: cleanUsername, usernameLower: cleanUsernameLower } : {}),
        },
        remember,
        true
      );
    } catch (err: any) {
      throw handleAuthError(err);
    } finally {
      setLoading(false);
    }
  };

  const loginEmail = async (email: string, pass: string, remember: boolean = true) => {
    if (!auth) {
      throw new Error("Authentication service is not configured yet.");
    }
    setLoading(true);
    localStorage.removeItem("fit_explicitly_logged_out");
    verifyingExistingAccountRef.current = true;
    try {
      const normalizedEmail = (email || "").trim().toLowerCase();
      validateEmailAndPassword(normalizedEmail, pass);
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, pass);

      await verifyExistingAccountOrReject(cred.user, false, "email");

      let isNewSignUp = false;
      try {
        const userDocRef = doc(db, "users", cred.user.uid);
        const snap = await getDoc(userDocRef);
        if (!snap.exists() || getOnboardingState(snap.data() as UserProfile, true).needsOnboarding) {
          isNewSignUp = true;
        }
      } catch (e) {
        // ignore
      }

      verifyingExistingAccountRef.current = false;
      await processAuthSuccess(cred.user, undefined, remember, isNewSignUp);
    } catch (err: any) {
      throw handleAuthError(err);
    } finally {
      verifyingExistingAccountRef.current = false;
      setLoading(false);
    }
  };

  const sendPasswordReset = async (email: string) => {
    try {
      if (!auth) {
        throw new Error("Authentication service is not configured yet.");
      }
      const cleanEmail = (email || "").trim().toLowerCase();
      if (!cleanEmail) {
        throw new Error("Email address is required.");
      }
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (err: any) {
      throw handleAuthError(err);
    }
  };

  const logout = async () => {
    const activeUid = user?.uid;
    // Clear session flags & cached user synchronously FIRST so a single click logs out instantly
    localStorage.setItem("fit_explicitly_logged_out", "true");
    localStorage.removeItem("fit_saved_email");
    localStorage.removeItem("fit_active_uid");
    localStorage.removeItem("fit_active_user");
    localStorage.removeItem("fit_last_known_user");
    localStorage.removeItem("fit_attempted_view");
    if (activeUid) {
      localStorage.removeItem(`fit_user_${activeUid}`);
    }
    clearFirebaseIdToken();
    verifiedDbAdminUidRef.current = null;

    setUser(null);
    setSavedWorkouts([]);
    setActivityLogs([]);
    setWeightLogs([]);
    setVitalsLogs([]);
    setTransactions([]);
    setChatMessages([]);
    setCustomPrograms([]);
    setWeeklyReports([]);
    setLoading(false);
    replaceView("home", -1);

    try {
      if (activeUid) {
        const { disableWebPushForUser } = await import("../services/fcmNotificationService");
        await Promise.race([
          disableWebPushForUser(activeUid),
          new Promise<void>((resolve) => setTimeout(resolve, 1500))
        ]);
      }
    } catch (err) {
      console.warn("Push token cleanup notice:", err);
    }
    try {
      if (isCapacitorNative()) {
        const { signOutNative } = await import("../platform/nativeAuth");
        await signOutNative();
      }
      if (auth) await signOut(auth);
    } catch (e) {
      console.warn("SignOut notice:", e);
    }
  };

  // --- WORKOUT LOGIC ---

  const toggleSaveWorkout = async (exerciseId: string) => {
    if (!user) return;
    const normId = normalizeExerciseId(exerciseId);
    const isSaved = savedWorkouts.includes(normId);
    let nextSaves: string[];
    if (isSaved) {
      nextSaves = savedWorkouts.filter(id => id !== normId);
    } else {
      nextSaves = [...savedWorkouts, normId];
    }
    setSavedWorkouts(nextSaves);
    safeSetItem(`fit_saves_${user.uid}`, JSON.stringify(nextSaves));

    const authUid = !isMockFirebase ? getVerifiedFirebaseUid(user.uid) : null;
    if (authUid) {
      safeFirestoreSetDoc(doc(db, "saved_workouts", authUid), {
        userId: authUid,
        workoutIds: nextSaves,
        updatedAt: new Date().toISOString()
      }, { merge: true }).catch(() => {});
    }
  };

  const logWorkoutCompletion = async (
    exerciseId: string,
    reps: number,
    weight: number,
    notes?: string,
    options?: {
      id?: string;
      skipEmail?: boolean;
      exerciseName?: string;
      date?: string;
    }
  ) => {
    if (!user) return;
    const normId = normalizeExerciseId(exerciseId);
    const targetEx = exercises.find(e => e.id === normId);
    const deterministicId = options?.id ? String(options.id).trim().replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) : "";
    const resolvedId = deterministicId || ("act_" + Math.random().toString(36).substring(7));

    // Prevent duplicate entries when a deterministic ID is provided (e.g. automatic activity logging)
    if (deterministicId && activityLogs.some((l) => l.id === deterministicId)) {
      return;
    }

    const newLog: ActivityLog = {
      id: resolvedId,
      exerciseId: normId,
      exerciseName: options?.exerciseName || targetEx?.name || exerciseId,
      date: options?.date || new Date().toISOString(),
      weight,
      reps,
      notes
    };
    const nextLogs = deterministicId
      ? [newLog, ...activityLogs.filter((l) => l.id !== deterministicId)]
      : [newLog, ...activityLogs];
    setActivityLogs(nextLogs);
    safeSetItem(`fit_activity_${user.uid}`, JSON.stringify(nextLogs));

    // Save to Firestore user_workout_actions if real connection
    const authUid = !isMockFirebase ? getVerifiedFirebaseUid(user.uid) : null;
    if (authUid) {
      setDoc(doc(db, "user_workout_actions", newLog.id), {
        id: newLog.id,
        userId: authUid,
        workoutId: normId,
        completed: true,
        loggedAt: newLog.date,
        notes: notes || ""
      }, { merge: true }).catch(err => handleFirestoreError(err, OperationType.WRITE, `user_workout_actions/${newLog.id}`));
    }

    // Trigger Congratulations Email after user finishes their exercise (skipped for silent/auto rest day logs)
    if (user.email && !options?.skipEmail) {
      import("../services/emailNotificationService")
        .then(({ sendEmail }) =>
          sendEmail({
            to: user.email,
            recipientName: user.displayName || undefined,
            programName: "AlexFitnessHub Training Session",
            dayNumber: 1,
            caloriesBurned: Math.round((weight || 60) * 0.4 + (reps || 10) * 3),
            exercisesCompleted: [options?.exerciseName || targetEx?.name || exerciseId],
            subject: `🎉 Congratulations on Crushing Your ${options?.exerciseName || targetEx?.name || "Workout Drill"}!`
          })
        )
        .catch(err => console.warn("[AppContext] Failed to trigger exercise congrats email:", err));
    }
  };

  const addWeightLogAction = async (weight: number, bodyFat?: number) => {
    if (!user) return;
    const newLog: WeightGoalLog = {
      id: "wgt_" + Math.random().toString(36).substring(7),
      date: getLocalDateKey(new Date(), resolveUserTimeZone(user.timeZone)),
      weight,
      bodyFat
    };
    const nextLogs = [...weightLogs, newLog].sort((a,b) => a.date.localeCompare(b.date));
    setWeightLogs(nextLogs);
    safeSetItem(`fit_weights_${user.uid}`, JSON.stringify(nextLogs));

    // Save to Firestore progress_logs if real connection
    const authUid = !isMockFirebase ? getVerifiedFirebaseUid(user.uid) : null;
    if (authUid) {
      setDoc(doc(db, "progress_logs", newLog.id), {
        id: newLog.id,
        userId: authUid,
        weight,
        bodyFat: bodyFat || null,
        date: newLog.date,
        notes: ""
      }).catch(err => handleFirestoreError(err, OperationType.WRITE, `progress_logs/${newLog.id}`));
    }

    // Recalculate personalized nutrition & hydration targets when logged weight changes
    if (Number.isFinite(weight) && weight >= 30 && weight <= 250) {
      const nextNutrition = recalculateNutritionProfileForUser(user, weight);
      const updatedUser: UserProfile = {
        ...user,
        weight,
        waterGoal: nextNutrition.waterTargetMl,
        nutritionProfile: nextNutrition
      };
      await syncUserToStorageAndPlatform(updatedUser).catch(() => {});
    }
  };

  const addVitalsLogAction = async (
    vitalsDataOrRhr: number | {
      sleepDuration: number;
      hydrationGlasses?: number;
      restingHeartRate?: number;
      energyLevel?: number;
      notes?: string;
      date?: string;
    },
    legacySleep?: number,
    legacyDate?: string
  ) => {
    if (!user) return;
    let sleepDuration = 7.5;
    let hydrationGlasses = 8;
    let restingHeartRate: number | undefined = undefined;
    let energyLevel: number | undefined = undefined;
    let notes: string | undefined = undefined;
    let logDate = getLocalDateKey(new Date(), resolveUserTimeZone(user.timeZone));

    if (typeof vitalsDataOrRhr === "object" && vitalsDataOrRhr !== null) {
      sleepDuration = vitalsDataOrRhr.sleepDuration;
      hydrationGlasses = typeof vitalsDataOrRhr.hydrationGlasses === "number" ? vitalsDataOrRhr.hydrationGlasses : 8;
      restingHeartRate = vitalsDataOrRhr.restingHeartRate;
      energyLevel = vitalsDataOrRhr.energyLevel;
      notes = vitalsDataOrRhr.notes;
      if (vitalsDataOrRhr.date) logDate = vitalsDataOrRhr.date;
    } else {
      restingHeartRate = typeof vitalsDataOrRhr === "number" ? vitalsDataOrRhr : undefined;
      sleepDuration = typeof legacySleep === "number" ? legacySleep : 7.5;
      if (legacyDate) logDate = legacyDate;
    }

    const calcResult = calculateReadinessScore(sleepDuration, hydrationGlasses, restingHeartRate, energyLevel);

    const newLog: VitalsLog = {
      id: "vit_" + Math.random().toString(36).substring(2, 9) + Date.now().toString(36),
      userId: user.uid,
      date: logDate,
      restingHeartRate: restingHeartRate || undefined,
      sleepDuration,
      hydrationGlasses,
      readinessScore: calcResult.score,
      energyLevel: energyLevel || undefined,
      notes: notes || undefined,
      createdAt: new Date().toISOString()
    };

    // Filter out existing log for same date if updating, or append
    const existingFiltered = vitalsLogs.filter(l => l.date !== newLog.date);
    const nextLogs = [...existingFiltered, newLog].sort((a,b) => a.date.localeCompare(b.date));
    setVitalsLogs(nextLogs);
    safeSetItem(`fit_vitals_${user.uid}`, JSON.stringify(nextLogs));

    const authUid = !isMockFirebase ? getVerifiedFirebaseUid(user.uid) : null;
    if (authUid) {
      setDoc(doc(db, "vitals_logs", newLog.id), {
        id: newLog.id,
        userId: authUid,
        restingHeartRate: newLog.restingHeartRate || null,
        sleepDuration: newLog.sleepDuration,
        hydrationGlasses: newLog.hydrationGlasses,
        readinessScore: newLog.readinessScore,
        energyLevel: newLog.energyLevel || null,
        notes: newLog.notes || null,
        date: newLog.date,
        createdAt: newLog.createdAt || new Date().toISOString()
      }).catch(err => handleFirestoreError(err, OperationType.WRITE, `vitals_logs/${newLog.id}`));
    }
  };

  const deleteVitalsLogAction = async (logId: string) => {
    if (!user) return;
    const nextLogs = vitalsLogs.filter(l => l.id !== logId);
    setVitalsLogs(nextLogs);
    safeSetItem(`fit_vitals_${user.uid}`, JSON.stringify(nextLogs));

    const authUid = !isMockFirebase ? getVerifiedFirebaseUid(user.uid) : null;
    if (authUid) {
      deleteDoc(doc(db, "vitals_logs", logId))
        .catch(err => handleFirestoreError(err, OperationType.DELETE, `vitals_logs/${logId}`));
    }
  };

  const updateCalibrationGoalsAction = async (goalsUpdate: Partial<CalibrationGoals>) => {
    const activeUid = user ? user.uid : "guest";
    const updated: CalibrationGoals = {
      ...calibrationGoals,
      ...goalsUpdate,
      userId: activeUid,
      updatedAt: new Date().toISOString()
    };
    setCalibrationGoals(updated);
    safeSetItem(`fit_calibration_goals_${activeUid}`, JSON.stringify(updated));

    const authUid = !isMockFirebase && user ? getVerifiedFirebaseUid(user.uid) : null;
    if (authUid) {
      setDoc(doc(db, "calibration_goals", authUid), {
        userId: authUid,
        dailyHydrationGoal: updated.dailyHydrationGoal,
        dailySleepGoal: updated.dailySleepGoal,
        targetReadinessScore: updated.targetReadinessScore || 85,
        targetRestingHeartRate: updated.targetRestingHeartRate || 60,
        updatedAt: updated.updatedAt
      }, { merge: true }).catch(err => handleFirestoreError(err, OperationType.WRITE, `calibration_goals/${authUid}`));
    }
  };

  const updateProfilePicture = async (photoURL: string) => {
    if (!user) return;
    const updated: UserProfile = {
      ...user,
      photoURL
    };
    await syncUserToStorageAndPlatform(updated);
    import("../services/cardioService")
      .then(({ updatePublicAthleteProfileSummary }) =>
        updatePublicAthleteProfileSummary(
          updated.uid,
          updated.displayName,
          updated.photoURL,
          updated.username
        )
      )
      .catch(() => {});
  };

  // --- WEEKLY REPORTS HANDLERS ---

  const loadWeeklyReports = useCallback(async (targetUid?: string) => {
    const uid = targetUid || user?.uid;
    if (!uid) return;

    // Load from cache first
    const cached = localStorage.getItem(`fit_weekly_reports_${uid}`);
    if (cached) {
      try {
        setWeeklyReports(JSON.parse(cached));
      } catch (e) {}
    }

    const authUid = !isMockFirebase ? getVerifiedFirebaseUid(uid) : null;
    if (authUid) {
      try {
        const q = query(collection(db, "weekly_reports"), where("userId", "==", authUid));
        const snapshot = await getDocs(q);
        const list: any[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() });
        });
        list.sort((a, b) => (b.sentAt || "").localeCompare(a.sentAt || ""));
        setWeeklyReports(list);
        safeSetItem(`fit_weekly_reports_${uid}`, JSON.stringify(list));
      } catch (err) {
        console.warn("Error fetching weekly reports from Firestore/client: ", err);
      }
    } else {
      if (!cached) {
        setWeeklyReports([]);
      }
    }
  }, [user?.uid, user?.email, user?.displayName, user?.weight]);

  const triggerWeeklyReportGeneration = async () => {
    if (!user) return;
    setLoading(true);
    try {
      if (!isMockFirebase) {
        const response = await fetch("/api/weekly-reports/trigger", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: user.uid,
            userEmail: user.email,
            displayName: user.displayName,
            activityLogs,
            weightLogs
          })
        });
        const resData = await response.json();
        if (resData.success && resData.report) {
          const nextReports = [resData.report, ...weeklyReports.filter(r => r.id !== resData.report.id)];
          setWeeklyReports(nextReports);
          safeSetItem(`fit_weekly_reports_${user.uid}`, JSON.stringify(nextReports));

          // Automatically trigger and queue Workout Summary email via Firebase Trigger Email Extension
          import("../lib/mailTriggers")
            .then(({ queueWorkoutSummaryEmail }) =>
              queueWorkoutSummaryEmail(
                user.email,
                user.displayName || "Athlete",
                resData.report.totalWorkouts || 0,
                resData.report.totalWorkoutTimeMinutes || 0,
                resData.report.milestones || [],
                ""
              )
            )
            .catch(err => {
              console.warn("Could not queue weekly report summary email:", err);
            });
        } else {
          throw new Error(resData.error || "Failed to generate weekly progress report.");
        }
      } else {
        // Compute local weekly summary from athlete's workout and weight logs
        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        const recentLogs = activityLogs.filter(l => new Date(l.date) >= sevenDaysAgo);
        const totalWorkouts = recentLogs.length;
        const totalWorkoutTimeMinutes = recentLogs.reduce((acc, log) => {
          if (log.duration) {
            const m = log.duration.match(/\d+/);
            return acc + (m ? parseInt(m[0]) : 15);
          }
          return acc + 15;
        }, 0);

        const initialWeight = weightLogs[0]?.weight || user.weight || 80;
        const latestWeight = weightLogs[weightLogs.length - 1]?.weight || initialWeight;
        const weightDiff = parseFloat((latestWeight - initialWeight).toFixed(1));

        const milestones: string[] = [];
        if (totalWorkouts >= 1) milestones.push(`Logged ${totalWorkouts} workout sessions this week!`);
        if (totalWorkouts >= 4) milestones.push("Achieved 'Consistent Athlete' streak status (4+ exercises)!");
        if (weightDiff < 0) milestones.push(`Successfully lost ${Math.abs(weightDiff)} kg from starting point!`);
        else if (weightDiff === 0 && weightLogs.length > 1) milestones.push("Successfully maintained a stable target body weight!");
        else if (weightDiff > 0) milestones.push(`Gained ${weightDiff} kg of potential lean muscle tissue!`);
        if (weightLogs.length >= 3) milestones.push("Superb biometric logging frequency (3+ weight checkpoints)!");
        if (milestones.length === 0) milestones.push("Laid the foundation for a life-changing fitness journey!");

        const localWeeklyReport = {
          id: "rep_" + Math.random().toString(36).substring(7),
          userId: user.uid,
          email: user.email,
          subject: `AlexFitnessHub Weekly Progress Report: Keep Pushing, ${user.displayName || 'Athlete'}!`,
          totalWorkouts,
          totalWorkoutTimeMinutes,
          milestones,
          sentAt: new Date().toISOString(),
          reportContent: `
# AlexFitnessHub Premium Weekly Performance Review
Hello **${user.displayName || 'Athlete'}**,

Congratulations on wrapping up another elite training week! Consistency is the bedrock of athletic transformation, and your efforts are starting to yield measurable metabolic adaptations.

## 📊 Weekly Performance Metrics
*   **Total Exercises Logged**: ${totalWorkouts} actions
*   **Estimated Training Volume**: ${totalWorkoutTimeMinutes} active minutes
*   **Starting Biometric Weight**: ${initialWeight} kg
*   **Latest Biometric Weight**: ${latestWeight} kg (${weightDiff < 0 ? 'Lost' : 'Gained'} ${Math.abs(weightDiff)} kg)

## 🏆 Progress Milestones Achieved
${milestones.map(m => `*   **${m}**`).join("\n")}

---

## 💡 Alex's Custom Sports Science Advice
1.  **Biomechanical Eccentrics**: To maximize myofibrillar hypertrophy, ensure a controlled 3-second negative (eccentric) phase on all compound lifts. This increases micro-tears and accelerates metabolic conditioning.
2.  **Nutrition Calibration**: Prioritize 1.6g to 2.2g of protein per kilogram of bodyweight. Lean proteins such as egg whites, grilled chicken breast, and locally sourced beans/lentils are excellent for recovery.
3.  **Lemon Water & Cucumber protocol**: Hydrate actively with our signature formula (ambient water infused with fresh lemon and sliced cucumber rounds) to optimize cellular volume and liver detoxification post-workout.

## 🎯 Next Week's Battle Strategy
*   **Goal**: Target a 10% increase in estimated active minutes or add 1 additional logging checkpoint.
*   **Action**: Try loading one of our custom programs or search the video library for an active recovery routine!

*In health and strength,*  
**Alex**  
*Lead Sports Scientist & AI Head Coach, AlexFitnessHub*
`
        };

        const nextReports = [localWeeklyReport, ...weeklyReports];
        setWeeklyReports(nextReports);
        safeSetItem(`fit_weekly_reports_${user.uid}`, JSON.stringify(nextReports));

        import("../lib/mailTriggers")
          .then(({ queueWorkoutSummaryEmail }) =>
            queueWorkoutSummaryEmail(
              user.email,
              user.displayName || "Athlete",
              totalWorkouts,
              totalWorkoutTimeMinutes,
              milestones,
              ""
            )
          )
          .catch(err => {
            console.warn("Could not queue weekly report summary email:", err);
          });
      }
    } finally {
      setLoading(false);
    }
  };

  // --- ACTIONS & PAYMENTS HANDLERS ---

  const upgradeWithPaystack = async (reference: string, plan?: "monthly" | "yearly" | "multi") => {
    setLoading(true);
    try {
      let token = auth?.currentUser ? await auth.currentUser.getIdToken() : null;
      if (!token) {
        await new Promise(resolve => setTimeout(resolve, 800));
        token = auth?.currentUser ? await auth.currentUser.getIdToken() : null;
      }

      const currentEmail = user?.email || auth?.currentUser?.email || "";
      const currentUid = user?.uid || auth?.currentUser?.uid || "";

      const res = await fetch("/api/payments/verify", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          ...(token ? { "Authorization": `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ reference, email: currentEmail, plan, userId: currentUid })
      });
      const verifyRes = await res.json();
      
      if (verifyRes.success) {
        const verifiedProfile = verifyRes.profile;
        let resolvedUser: UserProfile;

        if (verifiedProfile) {
          resolvedUser = {
            ...(user || {}),
            ...verifiedProfile,
            onboardingCompleted: Boolean(verifiedProfile.onboardingCompleted ?? user?.onboardingCompleted ?? true),
          };
        } else {
          let resolvedPlan: "monthly" | "yearly" | "multi" = plan || "monthly";
          let txMetadata = verifyRes.data?.metadata;
          if (typeof txMetadata === "string") {
            try { txMetadata = JSON.parse(txMetadata); } catch (e) {}
          }
          if (txMetadata && txMetadata.plan) {
            resolvedPlan = txMetadata.plan;
          }

          const baseUser = user || {
            uid: currentUid,
            email: currentEmail,
            displayName: currentEmail ? currentEmail.split("@")[0] : "Athlete",
            role: "user"
          };

          resolvedUser = {
            ...baseUser,
            subscriptionStatus: "premium",
            subscriptionTier: resolvedPlan === "multi" ? "monthly" : resolvedPlan,
            subscriptionPlan: resolvedPlan,
            paymentReference: reference,
            subscriptionExpiry: verifyRes.data?.subscriptionExpiry || new Date(Date.now() + (resolvedPlan === "yearly" ? 365 : 30) * 86400000).toISOString()
          } as UserProfile;
        }

        // Guarantee premium normalization across all fields
        const isAdmin = isEmailAdmin(resolvedUser.email);
        resolvedUser = {
          ...resolvedUser,
          role: isAdmin ? "admin" : "user", // Normal subscribers never receive admin role
          subscription: "premium",
          subscriptionStatus: "premium",
          isPremium: true,
          premiumAccess: true,
          accountType: isAdmin ? "Admin Athlete" : "Premium Athlete",
          badge: isAdmin ? "Admin Athlete" : "Premium Athlete",
          isFreeTrial: false,
          freeTrialStatus: "none",
          freeTrialDaysRemaining: 0,
          subscriptionTier: resolvedUser.subscriptionTier && resolvedUser.subscriptionTier !== "none" ? resolvedUser.subscriptionTier : "monthly"
        };

        await syncUserToStorageAndPlatform(resolvedUser);
        
        const activePlan = (resolvedUser.subscriptionPlan && resolvedUser.subscriptionPlan !== "none" ? resolvedUser.subscriptionPlan : "monthly") as "monthly" | "yearly" | "multi";
        const transaction: PaystackTransaction = {
          id: reference,
          reference,
          amount: verifyRes.data?.amount ? (verifyRes.data.amount / 100) : (activePlan === "yearly" ? 75589.2 : 6999),
          plan: activePlan,
          status: "success",
          paidAt: new Date().toISOString()
        };
        const nextTrans = [transaction, ...transactions];
        setTransactions(nextTrans);
        if (currentUid) {
          safeSetItem(`fit_trans_${currentUid}`, JSON.stringify(nextTrans));
        }
        return resolvedUser;
      } else {
        throw new Error(verifyRes.error || "Payment verification declined.");
      }
    } catch (err: any) {
      console.warn("Paystack verification issue:", err?.message || err);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const syncNativeIapSubscription = async (opts: { plan?: "monthly" | "yearly" | "multi"; restoreOnly?: boolean }): Promise<{ cancelled?: boolean; restored: boolean; profile?: UserProfile }> => {
    const currentUid = user?.uid || auth?.currentUser?.uid;
    if (!currentUid) {
      throw new Error("Please sign in to complete or restore your membership.");
    }

    setLoading(true);
    try {
      const { restoreNativeIapPurchases, purchaseNativePlan } = await import("../platform/nativeBilling");
      let productIdentifier: string | undefined;
      if (opts.restoreOnly) {
        const restoreRes = await restoreNativeIapPurchases(currentUid);
        if (!restoreRes.hasActiveEntitlement) {
          return { restored: false };
        }
        productIdentifier = restoreRes.productIdentifier;
      } else {
        const chosenPlan: NativeBillingPlan = opts.plan || "monthly";
        const purchaseRes = await purchaseNativePlan(chosenPlan, currentUid);
        if (purchaseRes.cancelled) {
          return { cancelled: true, restored: false };
        }
        productIdentifier = purchaseRes.productIdentifier;
      }

      const idToken = await getFirebaseIdToken();
      if (!idToken) {
        throw new Error("Authentication session expired. Please sign in again.");
      }

      const verifyRes = await fetch("/api/payments/iap/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`
        },
        body: JSON.stringify({
          plan: opts.plan || "monthly",
          productIdentifier,
          platform: getNativePlatform()
        })
      });
      const payload = await verifyRes.json();
      if (!verifyRes.ok || !payload.success) {
        throw new Error(payload.error || "Unable to verify App Store / Google Play subscription.");
      }
      if (!payload.hasActiveSubscription || !payload.profile) {
        return { restored: false };
      }

      const verifiedProfile: UserProfile = {
        ...(user || {}),
        ...payload.profile,
        onboardingCompleted: Boolean(payload.profile?.onboardingCompleted ?? user?.onboardingCompleted ?? true),
      };
      await syncUserToStorageAndPlatform(verifiedProfile);
      return { restored: true, profile: verifiedProfile };
    } finally {
      setLoading(false);
    }
  };

  const cancelSubscription = async () => {
    if (!user) return;
    const updated: UserProfile = {
      ...user,
      subscription: "free",
      subscriptionStatus: "free",
      subscriptionTier: "none",
      subscriptionPlan: "none",
      isPremium: false,
      premiumAccess: false,
      accountType: "Free Athlete",
      badge: "Free Athlete",
      isFreeTrial: false,
      freeTrialStatus: "expired",
      freeTrialDaysRemaining: 0,
      subscriptionExpiry: null,
      ...( { paymentStatus: "none" } as Record<string, unknown> )
    };
    await syncUserToStorageAndPlatform(updated);
  };

  const updateProfileDetails = async (details: Partial<UserProfile>) => {
    if (!user) return;
    const cleanUsername = details.username !== undefined ? details.username.trim().replace(/^@+/, "") : undefined;
    const nextLower = cleanUsername !== undefined ? (details.usernameLower || cleanUsername).toLowerCase() : undefined;
    const prevLower = user.usernameLower || (user.username ? user.username.trim().replace(/^@+/, "").toLowerCase() : undefined);

    if (nextLower && nextLower !== prevLower && db && getVerifiedFirebaseUid(user.uid)) {
      const targetRef = doc(db, "usernames", nextLower);
      const existingSnap = await getDoc(targetRef);
      if (existingSnap.exists() && existingSnap.data()?.uid !== user.uid) {
        throw new Error(`Username @${cleanUsername} is already taken.`);
      }
      await setDoc(targetRef, {
        uid: user.uid,
        username: nextLower,
        createdAt: new Date().toISOString()
      });
      if (prevLower) {
        const oldRef = doc(db, "usernames", prevLower);
        const oldSnap = await getDoc(oldRef).catch(() => null);
        if (oldSnap?.exists() && oldSnap.data()?.uid === user.uid) {
          await deleteDoc(oldRef).catch(() => {});
        }
      }
    }

    const biometricsChanged =
      details.weight !== undefined ||
      details.height !== undefined ||
      details.age !== undefined ||
      details.dateOfBirth !== undefined ||
      details.gender !== undefined ||
      details.activityLevel !== undefined ||
      details.goalPace !== undefined ||
      details.fitnessGoals !== undefined;
    const computedNutrition =
      details.nutritionProfile ||
      (biometricsChanged
        ? recalculateNutritionProfileForUser(
            {
              ...user,
              age: details.age ?? user.age,
              dateOfBirth: details.dateOfBirth ?? user.dateOfBirth,
              activityLevel: details.activityLevel ?? user.activityLevel,
              goalPace: details.goalPace ?? user.goalPace,
            },
            details.weight ?? user.weight,
            {
              heightCm: details.height,
              age: details.age,
              gender: details.gender,
              activityLevel: details.activityLevel,
              fitnessGoals: details.fitnessGoals,
              pace: details.goalPace,
            }
          )
        : user.nutritionProfile);

    const normalizedNextGender =
      details.gender !== undefined
        ? (() => {
            const raw = String(details.gender || "").trim().toLowerCase();
            if (raw === "female" || raw === "woman" || raw === "women" || raw === "f") return "Female";
            if (raw === "male" || raw === "man" || raw === "men" || raw === "m") return "Male";
            return details.gender;
          })()
        : undefined;
    const syncedTrack: "male" | "female" | undefined =
      normalizedNextGender === "Female"
        ? "female"
        : normalizedNextGender === "Male"
        ? "male"
        : details.workoutTrack;

    const updated: UserProfile = {
      ...user,
      ...details,
      ...(normalizedNextGender !== undefined ? { gender: normalizedNextGender } : {}),
      ...(syncedTrack
        ? {
            workoutTrack: syncedTrack,
            ...(user.trainingPreferences
              ? { trainingPreferences: { ...user.trainingPreferences, workoutTrack: syncedTrack } }
              : {})
          }
        : {}),
      ...(computedNutrition
        ? {
            nutritionProfile: computedNutrition,
            waterGoal: computedNutrition.waterTargetMl
          }
        : {}),
      ...(cleanUsername !== undefined
        ? { username: cleanUsername, usernameLower: nextLower }
        : {})
    };
    await syncUserToStorageAndPlatform(updated);
    if (
      cleanUsername !== undefined ||
      details.displayName !== undefined ||
      details.photoURL !== undefined
    ) {
      import("../services/cardioService")
        .then(({ updatePublicAthleteProfileSummary }) =>
          updatePublicAthleteProfileSummary(
            updated.uid,
            updated.displayName,
            updated.photoURL,
            updated.username
          )
        )
        .catch(() => {});
    }
  };

  // --- COACH AI ASSISTANT CHAT LINK ---

  const sendCoachMessage = async (messageText: string, options?: { includeWarmup?: boolean }) => {
    if (!user) return;
    
    // 1. Save user query node
    const userMsg: ChatMessage = {
      id: Math.random().toString(36).substring(7),
      role: "user",
      message: messageText,
      timestamp: new Date().toISOString()
    };
    
    const draftChats = [...chatMessages, userMsg];
    setChatMessages(draftChats);
    safeSetItem(`fit_chats_${user.uid}`, JSON.stringify(draftChats));

    try {
      // 2. Query Gemini-certified proxy
      const token = await auth?.currentUser?.getIdToken();
      const tz = resolveUserTimeZone(user.timeZone);
      const clientTimeContext = buildClientTimeContextPayload(tz);
      const response = await fetch("/api/gemini/coach", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "X-User-Timezone": tz,
          ...(token ? { "Authorization": `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          goal: user.fitnessGoals || "General body improvement",
          currentWeight: user.weight,
          targetWeight: user.height ? Number(user.height) - 105 : undefined,
          query: messageText,
          history: chatMessages.slice(-8), // send last 8 turns of context
          userEmail: user.email,
          includeWarmup: options?.includeWarmup ?? false,
          clientTimeContext,
          coachContextSummary: [
            `LocalClock: ${clientTimeContext.localDate} ${clientTimeContext.localTime} (${clientTimeContext.dayName}, ${clientTimeContext.timeOfDayPeriod}, TZ: ${clientTimeContext.timeZone})`,
            user.gender ? `Gender: ${user.gender}` : "",
            user.fitnessLevel || user.workoutExperience ? `Level: ${user.fitnessLevel || user.workoutExperience}` : "",
            user.trainingLocation ? `Location: ${user.trainingLocation}` : "",
            user.availableEquipment ? `Equipment: ${user.availableEquipment}` : "",
            user.activeProgramId ? `ActiveProgram: ${user.activeProgramId}` : "",
          ].filter(Boolean).join(" | ")
        })
      });

      const resText = await response.json().catch(() => ({}));
      
      const errDetail = typeof resText?.error === "object"
        ? (resText.error.message || JSON.stringify(resText.error))
        : (typeof resText?.error === "string" ? resText.error : (resText?.message || "Failed to communicate with the AI engine."));

      let finalMessage = "";
      if (!response.ok) {
        finalMessage = `### ⚠️ Could Not Reach Coach Aura (Status ${response.status})\n\n${errDetail}\n\nPlease tap Retry or send your message again.`;
      } else if (resText.error) {
        finalMessage = `### ⚠️ AI Coach Error\n\n${errDetail}\n\nPlease try again.`;
      } else if (!resText.text || !String(resText.text).trim()) {
        finalMessage = "### ⚠️ Empty Response\n\nCoach Aura returned an empty response. Please send your message again.";
      } else {
        finalMessage = String(resText.text).trim();
      }
      
      const coachMsg: ChatMessage = {
        id: Math.random().toString(36).substring(7),
        role: "model",
        message: finalMessage,
        timestamp: new Date().toISOString()
      };

      const finalChats = [...draftChats, coachMsg];
      setChatMessages(finalChats);
      safeSetItem(`fit_chats_${user.uid}`, JSON.stringify(finalChats));

    } catch (err: any) {
      console.warn("Coach chat notice:", err?.message || err);
      const errMessage: ChatMessage = {
        id: Math.random().toString(36).substring(7),
        role: "model",
        message: `### ⚠️ Connection Error\n\nCould not reach Coach Aura right now (${err?.message || "network error"}). Please check your connection and try sending your message again.`,
        timestamp: new Date().toISOString()
      };
      const finalChats = [...draftChats, errMessage];
      setChatMessages(finalChats);
      safeSetItem(`fit_chats_${user.uid}`, JSON.stringify(finalChats));
    }
  };

  const clearCoachChat = () => {
    if (!user) return;
    setChatMessages([]);
    localStorage.removeItem(`fit_chats_${user.uid}`);
  };

  // --- ADMIN CUSTOMIZERS ---

  const logAdminAction = async (actionType: string, description: string, details?: any) => {
    if (!user || (!isEmailAdmin(user.email) && user.role !== "admin")) return;
    try {
      const token = await auth?.currentUser?.getIdToken();
      if (!token) return;
      await fetch("/api/admin/log-activity", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({ actionType, description, details })
      });
      console.log(`[Admin Front Log] Registered admin action: ${actionType}`);
    } catch (err) {
      console.warn("Failed to log admin action on server:", err);
    }
  };

  const adminTogglePremium = async (exerciseId: string) => {
    let nextPremium = false;
    const updatedExercises = exercises.map(ex => {
      if (ex.id === exerciseId) {
        nextPremium = !ex.isPremium;
        return { ...ex, isPremium: nextPremium };
      }
      return ex;
    });
    setExercisesState(updatedExercises);
    persistLeanExercises(updatedExercises);

    try {
      const stored = localStorage.getItem("fit_custom_exercise_overrides");
      const overrides = stored ? JSON.parse(stored) : {};
      overrides[exerciseId] = {
        ...(overrides[exerciseId] || {}),
        isPremium: nextPremium
      };
      safeSetItem("fit_custom_exercise_overrides", JSON.stringify(overrides));
    } catch {}

    // Persist to server API
    try {
      const headers = await getAdminHeaders();
      await fetch("/api/exercises/update", {
        method: "POST",
        headers,
        body: JSON.stringify({ exerciseId, updates: { isPremium: nextPremium } })
      });
    } catch (e) {}

    // Persist to Firestore
    if (!isMockFirebase) {
      try {
        await setDoc(doc(db, "exercises", exerciseId), { id: exerciseId, isPremium: nextPremium }, { merge: true });
      } catch (e) {}
    }

    logAdminAction("TOGGLE_PREMIUM_EXERCISE", `Toggled premium status for exercise ID ${exerciseId} to ${nextPremium}`, { exerciseId, isPremium: nextPremium });
  };

  const uploadExerciseMedia = async (exerciseId: string, mediaUrl: string | null, mediaType?: "image" | "video") => {
    let finalMediaUrl = mediaUrl;
    let serverMediaOk = false;
    let firestoreMediaOk = false;

    if (finalMediaUrl && (finalMediaUrl.startsWith("data:") || finalMediaUrl.startsWith("blob:"))) {
      throw new Error("Large inline data URLs or temporary blob URLs cannot be saved directly to Firestore. Upload the GIF/video file to cloud storage first.");
    }

    const isInputCleared = !finalMediaUrl || ["none", "deleted", "null"].includes(finalMediaUrl.trim().toLowerCase());
    if (!isInputCleared) {
      const dupMatch = findExistingExerciseByGif(exercises, finalMediaUrl, exerciseId);
      if (dupMatch) {
        throw new Error(formatWorkoutExistsError(dupMatch));
      }
    }

    // 1. Persist to server and Firebase Storage/Firestore via authenticated endpoint
    try {
      const headers = await getAdminHeaders();

      const res = await fetch("/api/exercises/save-custom-media", {
        method: "POST",
        headers,
        body: JSON.stringify({
          exerciseId,
          customMediaUrl: mediaUrl,
          customMediaType: mediaType
        })
      });
      let data: any = {};
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        data = await res.json();
      } else {
        const textErr = await res.text();
        data = { success: false, error: textErr || `Server returned status ${res.status}` };
      }
      if (res.status === 409 || data?.duplicateGif) {
        throw new Error(data.error || formatWorkoutExistsError(data?.existingExercise));
      }
      if (!res.ok || !data.success) {
        console.warn("Server custom media save notice:", data.error);
      } else {
        serverMediaOk = true;
        firestoreMediaOk = data.firestoreOk !== false;
        if (data.customMediaUrl) {
          finalMediaUrl = data.customMediaUrl;
        }
      }
    } catch (err: any) {
      if (err?.message && (err.message.includes("Workout already exists:") || err.message.includes("Duplicate Workout GIF"))) {
        throw err;
      }
      console.warn("Notice: custom media server save:", err);
    }

    // 2. Update React Local Client State and LocalStorage cleanly without touching other workouts
    const isCleared = !finalMediaUrl || ["none", "deleted", "null"].includes(finalMediaUrl.trim().toLowerCase());
    const targetEx = exercises.find(e => e.id === exerciseId);
    const restoredDefaultGif = getExerciseGifUrl(targetEx?.name || exerciseId, targetEx?.category);
    const mediaValue = isCleared ? restoredDefaultGif : finalMediaUrl!;

    const updatedExercises = exercises.map(ex => {
      if (ex.id === exerciseId) {
        const nextGif = isCleared ? (getExerciseGifUrl(ex.name, ex.category) || "") : finalMediaUrl!;
        return { 
          ...ex, 
          customMediaUrl: isCleared ? "" : finalMediaUrl!,
          gifUrl: nextGif,
          imageUrl: nextGif,
          customMediaType: mediaType || undefined 
        };
      }
      return ex;
    });
    setExercisesState(updatedExercises);
    persistLeanExercises(updatedExercises);

    // Save to fit_custom_exercise_overrides in localStorage cleanly
    try {
      const storedOverridesStr = localStorage.getItem("fit_custom_exercise_overrides");
      let currentOverrides: Record<string, any> = {};
      if (storedOverridesStr) {
        try { currentOverrides = JSON.parse(storedOverridesStr); } catch {}
      }
      if (isCleared) {
        if (currentOverrides[exerciseId]) {
          delete currentOverrides[exerciseId].customMediaUrl;
          delete currentOverrides[exerciseId].isMediaDeleted;
        }
      } else {
        const overrideData = {
          customMediaUrl: mediaValue,
          gifUrl: mediaValue,
          imageUrl: mediaValue,
          customMediaType: mediaType || "image",
          isMediaDeleted: false
        };
        currentOverrides[exerciseId] = {
          ...(currentOverrides[exerciseId] || {}),
          ...overrideData
        };
      }
      safeSetItem("fit_custom_exercise_overrides", JSON.stringify(currentOverrides));
    } catch (oErr) {
      console.warn("Could not save to fit_custom_exercise_overrides:", oErr);
    }

    // 3. Persist directly via client Firestore SDK ONLY if server did not already confirm Firestore write
    if (!isMockFirebase && (!serverMediaOk || !firestoreMediaOk)) {
      try {
        if (mediaValue && mediaValue.startsWith("data:") && mediaValue.length > 500000) {
          throw new Error("Media payload exceeds Firestore limit. Upload via Cloud Storage.");
        }

        const safeDocId = exerciseId.replace(/[^a-zA-Z0-9_-]/g, "_");
        let allWritten = true;
        if (!isCleared) {
          const ok = await safeFirestoreSetDoc(doc(db, "exercises", safeDocId), {
            id: safeDocId,
            customMediaUrl: mediaValue,
            gifUrl: mediaValue,
            imageUrl: mediaValue,
            isMediaDeleted: false,
            customMediaType: mediaType || null,
            updatedAt: new Date().toISOString()
          }, { merge: true }, true);
          if (!ok) allWritten = false;
        }

        const safeMediaDocId = exerciseId.replace(/[^a-zA-Z0-9_-]/g, "_");
        const mediaDocOk = await safeFirestoreSetDoc(doc(db, "exercise_media", safeMediaDocId), {
          exerciseId: safeMediaDocId,
          exerciseName: targetEx?.name || exerciseId,
          customMediaUrl: isCleared ? "" : mediaValue,
          gifUrl: mediaValue,
          imageUrl: mediaValue,
          isMediaDeleted: false,
          customMediaType: mediaType || "image",
          updatedAt: new Date().toISOString()
        }, { merge: true }, true);

        firestoreMediaOk = Boolean(allWritten && mediaDocOk);
        console.log(`Saved custom exercise media to Cloud Firestore for ${safeDocId}.`);
      } catch (err) {
        console.warn("Notice saving custom media to Cloud Firestore:", err);
      }
    }

    if (!serverMediaOk && !firestoreMediaOk) {
      console.warn(`[Media Sync Warning] Could not confirm Firestore media persistence for ${exerciseId}.`);
    }

    // 4. Update GIF URL across all program schedules immediately so live program pages synchronize
    try {
      updateExerciseInAllSchedules(exerciseId, {
        customMediaUrl: isCleared ? "" : mediaValue,
        gifUrl: mediaValue,
        imageUrl: mediaValue,
        name: targetEx?.name
      });
    } catch (schedErr) {
      console.warn("Notice updating exercise media across schedules:", schedErr);
    }
  };

  const bulkDeleteExerciseMedia = async (exerciseIds: string[]): Promise<{ success: boolean; clearedCount: number }> => {
    const cleanIds = Array.from(new Set((exerciseIds || []).map((id) => String(id || "").trim()).filter(Boolean)));
    if (cleanIds.length === 0) return { success: false, clearedCount: 0 };

    const headers = await getAdminHeaders();
    const res = await fetch("/api/exercises/bulk-delete-media", {
      method: "POST",
      headers,
      body: JSON.stringify({ exerciseIds: cleanIds, resetProgramScheduleGifs: true })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success) {
      throw new Error(data?.error || "Failed to delete selected GIF media.");
    }

    const idSet = new Set(cleanIds.map((id) => id.toLowerCase()));
    const matchedNames = new Set<string>();

    const updatedExercises = exercises.map((ex) => {
      const exIdLower = (ex.id || "").toLowerCase();
      const exNameLower = (ex.name || "").toLowerCase().trim();
      if (idSet.has(exIdLower) || (exNameLower && matchedNames.has(exNameLower))) {
        if (exNameLower) matchedNames.add(exNameLower);
        const restoredDefault = getExerciseGifUrl(ex.name, ex.category) || "";
        return {
          ...ex,
          customMediaUrl: "",
          gifUrl: restoredDefault,
          imageUrl: restoredDefault,
          customMediaType: undefined
        };
      }
      return ex;
    });

    setExercisesState(updatedExercises);
    persistLeanExercises(updatedExercises);

    try {
      const storedOverridesStr = localStorage.getItem("fit_custom_exercise_overrides");
      if (storedOverridesStr) {
        const currentOverrides: Record<string, any> = JSON.parse(storedOverridesStr) || {};
        for (const id of cleanIds) {
          if (currentOverrides[id]) {
            delete currentOverrides[id].customMediaUrl;
            delete currentOverrides[id].isMediaDeleted;
            delete currentOverrides[id].gifUrl;
            delete currentOverrides[id].imageUrl;
          }
        }
        for (const name of matchedNames) {
          if (currentOverrides[name]) {
            delete currentOverrides[name].customMediaUrl;
            delete currentOverrides[name].isMediaDeleted;
            delete currentOverrides[name].gifUrl;
            delete currentOverrides[name].imageUrl;
          }
        }
        safeSetItem("fit_custom_exercise_overrides", JSON.stringify(currentOverrides));
      }
    } catch {}

    for (const id of cleanIds) {
      AssetManifestService.clearManifestCache(id);
      const targetEx = exercises.find((e) => e.id === id);
      try {
        updateExerciseInAllSchedules(id, {
          customMediaUrl: "",
          gifUrl: "",
          imageUrl: "",
          name: targetEx?.name
        });
      } catch {}
    }

    return { success: true, clearedCount: data.clearedCount || cleanIds.length };
  };

  const adminUpdateUserTier = async (uid: string, level: "free" | "premium", tier: "monthly" | "yearly" | "none") => {
    const editIndex = allSystemUsers.findIndex(u => u.uid === uid);
    if (editIndex !== -1) {
      const list = [...allSystemUsers];
      const targetUser = list[editIndex];
      const isAdmin = isEmailAdmin(targetUser.email);
      const isPrem = level === "premium";
      const now = new Date();
      const updatedUser: UserProfile = {
        ...targetUser,
        subscriptionStatus: level,
        subscription: level,
        subscriptionTier: tier,
        subscriptionPlan: tier,
        isPremium: isPrem,
        premiumAccess: isPrem,
        accountType: isAdmin ? "Admin Athlete" : (isPrem ? "Premium Athlete" : "Free Athlete"),
        badge: isAdmin ? "Admin Athlete" : (isPrem ? "Premium Athlete" : "Free Athlete"),
        isFreeTrial: false,
        freeTrialStatus: isPrem ? "none" : "expired",
        freeTrialDaysRemaining: 0,
        subscriptionExpiry: isPrem ? (targetUser.subscriptionExpiry || new Date(now.getTime() + (tier === "yearly" ? 365 : 30) * 86400000).toISOString()) : null
      };
      list[editIndex] = updatedUser;
      setAllSystemUsers(list);
      safeSetItem("all_system_users", JSON.stringify(list));
      
      logAdminAction("UPDATE_USER_TIER", `Updated user ${uid} tier to status: ${level}, tier: ${tier}`, { targetUid: uid, level, tier });

      // If editing current user, sync immediately
      if (user && user.uid === uid) {
        await syncUserToStorageAndPlatform(updatedUser);
      } else {
        safeSetItem(`fit_user_${uid}`, JSON.stringify(updatedUser));
        if (!isMockFirebase) {
          try {
            await setDoc(doc(db, "users", uid), {
              subscriptionStatus: updatedUser.subscriptionStatus,
              subscription: updatedUser.subscription,
              subscriptionTier: updatedUser.subscriptionTier,
              subscriptionPlan: updatedUser.subscriptionPlan,
              isPremium: updatedUser.isPremium,
              premiumAccess: updatedUser.premiumAccess,
              accountType: updatedUser.accountType,
              badge: updatedUser.badge,
              isFreeTrial: updatedUser.isFreeTrial,
              freeTrialStatus: updatedUser.freeTrialStatus,
              freeTrialDaysRemaining: updatedUser.freeTrialDaysRemaining,
              subscriptionExpiry: updatedUser.subscriptionExpiry
            }, { merge: true });
          } catch (err) {
            console.warn("Firestore admin tier update sync notice:", err);
          }
        }
      }
    }
  };

  const adminModifySubscription = async (uid: string, action: "activate" | "extend" | "suspend" | "cancel" | "make_premium" | "make_free") => {
    const editIndex = allSystemUsers.findIndex(u => u.uid === uid);
    const list = [...allSystemUsers];
    const targetUser = editIndex !== -1 ? list[editIndex] : ({ uid, email: "" } as UserProfile);
    let updatedUser = { ...targetUser };
    const isAdmin = isEmailAdmin(targetUser.email);

    const normalizedAction =
      action === "make_premium" ? "activate" : action === "make_free" ? "cancel" : action;

    const now = new Date();
    if (normalizedAction === "activate") {
      const expiry = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
      updatedUser = {
        ...updatedUser,
        subscriptionStatus: "premium",
        subscription: "premium",
        subscriptionTier: "monthly",
        subscriptionPlan: "monthly",
        isPremium: true,
        premiumAccess: true,
        accountType: isAdmin ? "Admin Athlete" : "Premium Athlete",
        badge: isAdmin ? "Admin Athlete" : "Premium Athlete",
        isFreeTrial: false,
        freeTrialStatus: "none",
        freeTrialDaysRemaining: 0,
        subscriptionActivationDate: now.toISOString(),
        subscriptionExpiry: expiry,
        paymentReference: "ADMIN_OVERRIDE_ACTIVATE_" + Math.random().toString(36).substring(2, 8).toUpperCase()
      };
    } else if (normalizedAction === "extend") {
      let currentExpiry = updatedUser.subscriptionExpiry ? new Date(updatedUser.subscriptionExpiry) : now;
      if (isNaN(currentExpiry.getTime()) || currentExpiry < now) currentExpiry = now;
      const extended = new Date(currentExpiry.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const resolvedTier = updatedUser.subscriptionTier === "none" || !updatedUser.subscriptionTier ? "monthly" : updatedUser.subscriptionTier;
      updatedUser = {
        ...updatedUser,
        subscriptionStatus: "premium",
        subscription: "premium",
        subscriptionTier: resolvedTier,
        subscriptionPlan: updatedUser.subscriptionPlan || resolvedTier,
        isPremium: true,
        premiumAccess: true,
        accountType: isAdmin ? "Admin Athlete" : "Premium Athlete",
        badge: isAdmin ? "Admin Athlete" : "Premium Athlete",
        isFreeTrial: false,
        freeTrialStatus: "none",
        freeTrialDaysRemaining: 0,
        subscriptionExpiry: extended,
        subscriptionActivationDate: updatedUser.subscriptionActivationDate || now.toISOString()
      };
    } else if (normalizedAction === "suspend") {
      updatedUser = {
        ...updatedUser,
        subscriptionStatus: "free",
        subscription: "free",
        subscriptionTier: "none",
        subscriptionPlan: "none",
        isPremium: false,
        premiumAccess: false,
        accountType: isAdmin ? "Admin Athlete" : "Free Athlete",
        badge: isAdmin ? "Admin Athlete" : "Free Athlete",
        isFreeTrial: false,
        freeTrialStatus: "expired",
        freeTrialDaysRemaining: 0,
        subscriptionExpiry: now.toISOString()
      };
    } else if (normalizedAction === "cancel") {
      updatedUser = {
        ...updatedUser,
        subscriptionStatus: "free",
        subscription: "free",
        subscriptionTier: "none",
        subscriptionPlan: "none",
        isPremium: false,
        premiumAccess: false,
        accountType: isAdmin ? "Admin Athlete" : "Free Athlete",
        badge: isAdmin ? "Admin Athlete" : "Free Athlete",
        isFreeTrial: false,
        freeTrialStatus: "expired",
        freeTrialDaysRemaining: 0,
        subscriptionExpiry: null
      };
    }

    if (editIndex !== -1) {
      list[editIndex] = updatedUser;
      setAllSystemUsers(list);
      safeSetItem("all_system_users", JSON.stringify(list));
    }

    try {
      const headers = await getAdminHeaders();
      await fetch(`/api/admin/users/${encodeURIComponent(uid)}/manage`, {
        method: "POST",
        headers,
        body: JSON.stringify({ action, email: targetUser.email })
      });
    } catch (apiErr) {
      console.warn("Admin manage subscription API notice:", apiErr);
    }

    logAdminAction("MODIFY_USER_SUBSCRIPTION", `Modified subscription of user ${uid} to status: ${updatedUser.subscriptionStatus}, tier: ${updatedUser.subscriptionTier} (Action: ${action})`, { targetUid: uid, action, email: updatedUser.email });

    if (user && user.uid === uid) {
      await syncUserToStorageAndPlatform(updatedUser);
    } else {
      safeSetItem(`fit_user_${uid}`, JSON.stringify(updatedUser));
      if (!isMockFirebase) {
        try {
          await setDoc(doc(db, "users", uid), {
            subscriptionStatus: updatedUser.subscriptionStatus,
            subscription: updatedUser.subscription,
            subscriptionTier: updatedUser.subscriptionTier,
            subscriptionPlan: updatedUser.subscriptionPlan || null,
            isPremium: updatedUser.isPremium,
            premiumAccess: updatedUser.premiumAccess,
            accountType: updatedUser.accountType,
            badge: updatedUser.badge,
            isFreeTrial: updatedUser.isFreeTrial,
            freeTrialStatus: updatedUser.freeTrialStatus,
            freeTrialDaysRemaining: updatedUser.freeTrialDaysRemaining,
            subscriptionActivationDate: updatedUser.subscriptionActivationDate || null,
            subscriptionExpiry: updatedUser.subscriptionExpiry || null,
            paymentReference: updatedUser.paymentReference || null
          }, { merge: true });
        } catch (err) {
          console.warn("Firestore admin modify subscription sync notice:", err);
        }
      }
    }
  };

  const adminSetUserAccountStatus = async (uid: string, targetStatus: "active" | "deactivated") => {
    const editIndex = allSystemUsers.findIndex(u => u.uid === uid);
    const list = [...allSystemUsers];
    const targetUser = editIndex !== -1 ? list[editIndex] : ({ uid, email: "" } as UserProfile);
    if (isEmailAdmin(targetUser.email) && targetStatus === "deactivated") return;

    const isActive = targetStatus === "active";
    const patch = {
      status: targetStatus,
      isActive,
      isBlocked: !isActive
    };
    const updatedUser: UserProfile = {
      ...targetUser,
      ...patch
    } as UserProfile;

    if (editIndex !== -1) {
      list[editIndex] = updatedUser;
      setAllSystemUsers(list);
      safeSetItem("all_system_users", JSON.stringify(list));
    }

    try {
      const headers = await getAdminHeaders();
      await fetch(`/api/admin/users/${encodeURIComponent(uid)}/manage`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: isActive ? "activate_account" : "deactivate_account",
          email: targetUser.email
        })
      });
    } catch (apiErr) {
      console.warn("Admin manage account status API notice:", apiErr);
    }

    logAdminAction(
      isActive ? "ACTIVATE_USER_ACCOUNT" : "DEACTIVATE_USER_ACCOUNT",
      `${isActive ? "Activated" : "Deactivated"} athlete account ${targetUser.email || uid}`,
      { targetUid: uid, status: targetStatus, email: targetUser.email }
    );

    safeSetItem(`fit_user_${uid}`, JSON.stringify(updatedUser));
    if (!isMockFirebase) {
      try {
        await setDoc(doc(db, "users", uid), patch, { merge: true });
      } catch (err) {
        console.warn("Firestore admin account status sync notice:", err);
      }
    }
  };

  const setThemeModeAction = useCallback((nextMode: ThemePreference) => {
    const normalized: ThemePreference = isValidThemePreference(nextMode) ? nextMode : "system";
    hasExplicitThemeChangeRef.current = true;
    setThemeModeState(normalized);
    const nextResolved = resolveTheme(normalized, getSystemResolvedTheme());
    applyResolvedThemeToDocument(nextResolved, normalized);

    if (auth?.currentUser?.uid && !isMockFirebase) {
      safeFirestoreSetDoc(
        doc(db, "users", auth.currentUser.uid),
        { themePreference: normalized },
        { merge: true }
      ).catch(() => {});
    }
  }, []);

  const setThemeAction = useCallback((t: "light" | "dark" | ThemePreference) => {
    setThemeModeAction(isValidThemePreference(t) ? t : "system");
  }, [setThemeModeAction]);

  // --- SEED SECTIONS ---
  const loadLocalCommunitySeed = () => {
    const cached = localStorage.getItem("fit_community_posts");
    if (cached) {
      try {
        setCommunityPosts(JSON.parse(cached));
      } catch (e) {
        setCommunityPosts([]);
      }
    } else {
      const seedPosts: CommunityPost[] = [
        {
          id: "seed_post_1",
          userId: "user1",
          userDisplayName: "David Beck",
          userEmail: "david.beck@gmail.com",
          content: "Just completed my second week of the Gladiator Powerbuilding routine. Down to 80.5kg and muscle definition is peaking! The customized training tips are so authentic.",
          category: "Transformation Story",
          likes: ["user2", "user3"],
          comments: [
            { id: "c1", userId: "user2", userDisplayName: "Clara Oswald", content: "Super proud of your consistency, David! Keep squeezing those traps!", createdAt: new Date(Date.now() - 3600000).toISOString() }
          ],
          status: "active",
          createdAt: new Date(Date.now() - 86400000).toISOString()
        },
        {
          id: "seed_post_2",
          userId: "user3",
          userDisplayName: "Sam Muscles",
          userEmail: "samuel.strong@gmail.com",
          content: "First time hitting a solid 140kg barbell back squat squat bench series today! Absolute landmark performance. Let's conquer the weekend warriors!",
          category: "Achievement",
          likes: ["user1"],
          comments: [],
          status: "active",
          createdAt: new Date(Date.now() - 172800000).toISOString()
        }
      ];
      setCommunityPosts(seedPosts);
      safeSetItem("fit_community_posts", JSON.stringify(seedPosts));
    }
  };

  const loadLocalTestimonialSeed = () => {
    const cached = localStorage.getItem("fit_testimonials");
    if (cached) {
      try {
        setTestimonials(JSON.parse(cached));
      } catch (e) {
        setTestimonials([]);
      }
    } else {
      const seedStories: Testimonial[] = [
        {
          id: "story_1",
          userId: "user1",
          userDisplayName: "David Beck",
          userEmail: "david.beck@gmail.com",
          category: "Weight Loss",
          rating: 5,
          content: "AlexFitnessHub has revolutionized my approach to diet. As an African fitness enthusiast, getting macros calibrated around plantains, egusi soup, and sweet potatoes with accurate counts was impossible until this platform. The AI Coach recommendations are incredibly precise!",
          approved: true,
          createdAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString()
        },
        {
          id: "story_2",
          userId: "user3",
          userDisplayName: "Sam Muscles",
          userEmail: "samuel.strong@gmail.com",
          category: "Muscle Building",
          rating: 5,
          content: "The custom exercise database is unmatched. Detailed instructions, alternative plans, and common error checklists kept me completely injury-free as I bulked to 90kg. Premium is gold standard!",
          approved: true,
          createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
        }
      ];
      setTestimonials(seedStories);
      safeSetItem("fit_testimonials", JSON.stringify(seedStories));
    }
  };

  const loadPopupTestimonials = async () => {
    const cached = localStorage.getItem("fit_popup_testimonials");
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setPopupTestimonials(parsed);
        }
      } catch (err) {
        console.warn("Error parsing cached popup testimonials", err);
      }
    }

    if (!isMockFirebase) {
      try {
        const querySnapshot = await getDocs(query(collection(db, "popup_testimonials"), limit(50)));
        recordFirestoreRead("popup_testimonials", querySnapshot.size || 1);
        recordFirestoreSuccess();
        const list: PopupTestimonial[] = [];
        querySnapshot.forEach((doc) => {
          list.push({ ...doc.data() as PopupTestimonial, id: doc.id });
        });
        
        if (list.length > 0) {
          setPopupTestimonials(list);
          safeSetItem("fit_popup_testimonials", JSON.stringify(list));
        } else {
          // Only seed Firestore if popup_testimonials collection is completely empty
          await seedFirestorePopupTestimonials();
        }
      } catch (error: any) {
        recordFirestoreError("popup_testimonials", String(error?.code || "unknown"), String(error?.message || error), isQuotaErrorObject(error));
        console.warn("Error reading popup_testimonials from Firestore, falling back to seed:", error);
        await seedLocalPopupTestimonials();
      }
    } else {
      await seedLocalPopupTestimonials();
    }
  };

  const seedLocalPopupTestimonials = async () => {
    try {
      const { samplePopupTestimonials } = await import("../data/sampleTestimonials");
      setPopupTestimonials(samplePopupTestimonials);
      safeSetItem("fit_popup_testimonials", JSON.stringify(samplePopupTestimonials));
    } catch {}
  };

  const seedFirestorePopupTestimonials = async () => {
    try {
      const { samplePopupTestimonials } = await import("../data/sampleTestimonials");
      const promises = samplePopupTestimonials.map(async (item) => {
        const docRef = doc(db, "popup_testimonials", item.id);
        await setDoc(docRef, item);
      });
      await Promise.all(promises);
      setPopupTestimonials(samplePopupTestimonials);
      safeSetItem("fit_popup_testimonials", JSON.stringify(samplePopupTestimonials));
    } catch (err) {
      console.warn("Failed to seed firestore popup testimonials (quota limits may apply):", err);
      await seedLocalPopupTestimonials();
    }
  };

  // --- ACTIONS ---
  const completeOnboarding = async (onboardingData: Partial<UserProfile>): Promise<UserProfile> => {
    const safeUser = user;
    const authUid = !isMockFirebase
      ? getVerifiedFirebaseUid(safeUser?.uid || auth?.currentUser?.uid || "")
      : (safeUser?.uid || auth?.currentUser?.uid || null);

    if (!safeUser || !authUid) {
      const err = new Error("Please sign in again before finishing setup.");
      (err as any).code = "auth/unauthenticated";
      throw err;
    }

    const rawUsername = onboardingData.username !== undefined ? onboardingData.username.trim().replace(/^@+/, "") : safeUser.username;
    const nextLower = rawUsername ? (onboardingData.usernameLower || rawUsername).toLowerCase() : undefined;
    const prevLower = safeUser.usernameLower || (safeUser.username ? safeUser.username.trim().replace(/^@+/, "").toLowerCase() : undefined);

    if (nextLower && db && !isMockFirebase) {
      const targetRef = doc(db, "usernames", nextLower);
      const existingSnap = await getDoc(targetRef);
      if (existingSnap.exists() && existingSnap.data()?.uid !== authUid) {
        throw new Error(`Username @${rawUsername} is already taken.`);
      }
      if (!existingSnap.exists()) {
        await setDoc(targetRef, {
          uid: authUid,
          username: nextLower,
          createdAt: new Date().toISOString()
        });
      }
      if (prevLower && prevLower !== nextLower) {
        const oldRef = doc(db, "usernames", prevLower);
        const oldSnap = await getDoc(oldRef).catch(() => null);
        if (oldSnap?.exists() && oldSnap.data()?.uid === authUid) {
          await deleteDoc(oldRef).catch(() => {});
        }
      }
    }

    const userWeight = Number(onboardingData.weight ?? safeUser.weight ?? 0);
    const userHeight = Number(onboardingData.height ?? safeUser.height ?? 0);
    const userAge = Number(onboardingData.age ?? safeUser.age ?? 0);
    let baseGoal = userWeight > 0 ? userWeight * 35 : 2200;
    if (onboardingData.activityLevel?.includes("Very") || onboardingData.activityLevel?.includes("Super") || onboardingData.activityLevel?.includes("Extra")) {
      baseGoal += 500;
    }
    const hasFullBiometrics = hasSavedBodyStats({ age: userAge, height: userHeight, weight: userWeight });
    const resolvedNutritionProfile =
      onboardingData.nutritionProfile ||
      (hasFullBiometrics
        ? calculateNutritionProfile({
            weightKg: userWeight,
            heightCm: userHeight,
            age: userAge,
            gender: onboardingData.gender || safeUser.gender || "",
            activityLevel: onboardingData.activityLevel ?? safeUser.activityLevel,
            fitnessGoals: onboardingData.fitnessGoals ?? safeUser.fitnessGoals,
            pace: onboardingData.goalPace ?? safeUser.goalPace
          })
        : safeUser.nutritionProfile);
    const finalWaterGoal = resolvedNutritionProfile?.waterTargetMl || Math.round(baseGoal);
    const resolvedLevel = onboardingData.workoutExperience || (onboardingData as any).fitnessLevel || safeUser.fitnessLevel || "Beginner";
    const resolvedTimeZone = resolveUserTimeZone(safeUser.timeZone || onboardingData.timeZone);
    const waterLastLogged = getLocalDateKey(new Date(), resolvedTimeZone);

    // Build payload strictly for `users/{uid}` (no `role`, no deprecated `onboarded`)
    const answersPayload: Partial<UserProfile> = {
      ...onboardingData,
      ...(rawUsername ? { username: rawUsername, usernameLower: nextLower } : {}),
      nutritionProfile: resolvedNutritionProfile,
      fitnessLevel: resolvedLevel,
      workoutExperience: resolvedLevel,
      timeZone: resolvedTimeZone,
      waterGoal: finalWaterGoal,
      waterIntakeToday: 0,
      waterLastLogged
    };
    delete (answersPayload as any).role;
    delete (answersPayload as any).onboarded;

    // Await Firestore write + getDocFromServer verification BEFORE mutating local state or cache
    const result = await markOnboardingComplete(authUid, answersPayload);

    persistAthleteTier(resolveAthleteTier({ fitnessLevel: resolvedLevel }));

    const updated: UserProfile = {
      ...safeUser,
      ...answersPayload,
      ...(result.verifiedData as Partial<UserProfile>),
      uid: authUid,
      role: safeUser.role,
      onboardingCompleted: true,
      onboardingStep: 5,
      nutritionProfile: result.nutritionProfile || resolvedNutritionProfile
    };

    setUser(updated);
    setProfileLoaded(true);
    setStoredTimeZone(updated.timeZone);
    safeSetItem(`fit_user_${authUid}`, JSON.stringify(updated));
    safeSetItem("fit_active_user", JSON.stringify(updated));
    safeSetItem("fit_last_known_user", JSON.stringify(updated));
    safeSetItem("fit_onboarding_completed_" + authUid, "true");
    safeSetItem("fit_active_uid", authUid);
    localStorage.removeItem("fit_explicitly_logged_out");

    setAllSystemUsers(prev => {
      const filtered = prev.filter(u => u.uid !== authUid);
      const nextList = [...filtered, updated];
      safeSetItem("all_system_users", JSON.stringify(nextList));
      return nextList;
    });

    return updated;
  };

  const updateAbsWorkoutPreference = async (pref: "dedicated_day" | "cardio_abs" | "leg_day" | "smart_adaptive") => {
    localStorage.setItem("fit_abs_preference", pref);
    if (user) {
      const updated: UserProfile = { ...user, absWorkoutPreference: pref };
      setUser(updated);
      localStorage.setItem(`fit_user_${updated.uid}`, JSON.stringify(updated));
      await syncUserToStorageAndPlatform(updated).catch(e => console.warn(e));
    }
  };

  const updateWaterIntake = async (amountMl: number) => {
    if (!user) return;
    const today = getLocalDateKey(new Date(), resolveUserTimeZone(user.timeZone));
    const isNewDay = user.waterLastLogged !== today;
    
    const currIntake = isNewDay ? 0 : (user.waterIntakeToday || 0);
    const updated: UserProfile = {
      ...user,
      waterIntakeToday: Math.max(0, currIntake + amountMl),
      waterLastLogged: today
    };
    await syncUserToStorageAndPlatform(updated);
  };

  useEffect(() => {
    if (!user?.uid) return;
    const tz = resolveUserTimeZone(user.timeZone);
    const checkDailyHydrationReset = (dateKey: string) => {
      if (user.waterLastLogged && user.waterLastLogged !== dateKey) {
        const rolled: UserProfile = {
          ...user,
          waterIntakeToday: 0,
          waterLastLogged: dateKey,
        };
        setUser(rolled);
        safeSetItem(`fit_user_${user.uid}`, JSON.stringify(rolled));
        safeSetItem("fit_active_user", JSON.stringify(rolled));
        void syncUserToStorageAndPlatform(rolled).catch(() => {});
      }
    };
    checkDailyHydrationReset(getLocalDateKey(Date.now(), tz));
    return subscribeLocalMidnightRollover(
      () => tz,
      (detail) => {
        checkDailyHydrationReset(detail.currentDateKey);
      }
    );
  }, [user?.uid, user?.timeZone, user?.waterLastLogged]);

  const addCommunityPost = async (content: string, category: "Progress Picture" | "Workout Result" | "Transformation Story" | "Achievement" | "General Discussion" | "Challenge", imageUrl?: string) => {
    if (!user) return;
    const newPost: CommunityPost = {
      id: Math.random().toString(36).substring(7),
      userId: user.uid,
      userDisplayName: user.displayName,
      ...(user.username ? { userUsername: user.username } : {}),
      ...(user.photoURL ? { userPhotoUrl: user.photoURL } : {}),
      userEmail: user.email,
      content,
      category,
      imageUrl,
      likes: [],
      comments: [],
      reports: [],
      status: "active",
      createdAt: new Date().toISOString()
    };

    const nextPosts = [newPost, ...communityPosts];
    setCommunityPosts(nextPosts);
    safeSetItem("fit_community_posts", JSON.stringify(nextPosts));

    if (!isMockFirebase) {
      try {
        await setDoc(doc(db, "community_posts", newPost.id), newPost);
      } catch (err) {
        console.warn("Firestore sync failed, relying on local:", err);
      }
    }
  };

  const likePost = async (postId: string) => {
    if (!user) return;
    const nextPosts = communityPosts.map(post => {
      if (post.id === postId) {
        const isLiked = post.likes.includes(user.uid);
        const nextLikes = isLiked
          ? post.likes.filter(id => id !== user.uid)
          : [...post.likes, user.uid];
        const nextPost = { ...post, likes: nextLikes };

        if (!isMockFirebase) {
          updateDoc(doc(db, "community_posts", postId), { likes: nextLikes })
            .catch(err => console.warn(err));
        }
        return nextPost;
      }
      return post;
    });
    setCommunityPosts(nextPosts);
    safeSetItem("fit_community_posts", JSON.stringify(nextPosts));
  };

  const commentOnPost = async (postId: string, commentContent: string) => {
    if (!user) return;
    const nextComment = {
      id: Math.random().toString(36).substring(7),
      userId: user.uid,
      userDisplayName: user.displayName,
      ...(user.username ? { userUsername: user.username } : {}),
      ...(user.photoURL ? { userPhotoUrl: user.photoURL } : {}),
      content: commentContent,
      createdAt: new Date().toISOString()
    };

    const nextPosts = communityPosts.map(post => {
      if (post.id === postId) {
        const nextComments = [...post.comments, nextComment];
        const nextPost = { ...post, comments: nextComments };

        if (!isMockFirebase) {
          updateDoc(doc(db, "community_posts", postId), { comments: nextComments })
            .catch(err => console.warn(err));
        }
        return nextPost;
      }
      return post;
    });
    setCommunityPosts(nextPosts);
    safeSetItem("fit_community_posts", JSON.stringify(nextPosts));
  };

  const reportPost = async (postId: string) => {
    if (!user) return;
    const nextPosts = communityPosts.map(post => {
      if (post.id === postId) {
        const reportsList = post.reports || [];
        const nextReports = reportsList.includes(user.uid) ? reportsList : [...reportsList, user.uid];
        const autoMod = nextReports.length >= 3;
        const nextStatus = autoMod ? ("reported" as "active" | "moderated" | "reported") : post.status;
        const nextPost = { ...post, reports: nextReports, status: nextStatus };

        if (!isMockFirebase) {
          updateDoc(doc(db, "community_posts", postId), { reports: nextReports, status: nextStatus })
            .catch(err => console.warn(err));
        }
        return nextPost;
      }
      return post;
    });
    setCommunityPosts(nextPosts);
    safeSetItem("fit_community_posts", JSON.stringify(nextPosts));
  };

  const moderatePost = async (postId: string, action: "approve" | "delete") => {
    if (!user || user.role !== "admin") return;
    let nextPosts: CommunityPost[];
    if (action === "delete") {
      nextPosts = communityPosts.filter(p => p.id !== postId);
      if (!isMockFirebase) {
        deleteDoc(doc(db, "community_posts", postId)).catch(err => console.warn(err));
      }
    } else {
      nextPosts = communityPosts.map(post => {
        if (post.id === postId) {
          const nextPost: CommunityPost = { ...post, status: "active", reports: [] };
          if (!isMockFirebase) {
            updateDoc(doc(db, "community_posts", postId), { status: "active", reports: [] })
              .catch(err => console.warn(err));
          }
          return nextPost;
        }
        return post;
      });
    }
    setCommunityPosts(nextPosts);
    safeSetItem("fit_community_posts", JSON.stringify(nextPosts));
  };

  const submitTestimonial = async (category: "Weight Loss" | "Muscle Building" | "General Journey" | "Transformation Story", rating: number, content: string, beforeImageUrl?: string, afterImageUrl?: string) => {
    if (!user) return;
    const newTestimonial: Testimonial = {
      id: Math.random().toString(36).substring(7),
      userId: user.uid,
      userDisplayName: user.displayName,
      userEmail: user.email,
      category,
      rating,
      content,
      beforeImageUrl,
      afterImageUrl,
      approved: false,
      createdAt: new Date().toISOString()
    };

    const nextStories = [newTestimonial, ...testimonials];
    setTestimonials(nextStories);
    safeSetItem("fit_testimonials", JSON.stringify(nextStories));

    if (!isMockFirebase) {
      try {
        await setDoc(doc(db, "testimonials", newTestimonial.id), newTestimonial);
      } catch (err) {
        console.warn(err);
      }
    }
  };

  const approveTestimonial = async (testimonialId: string) => {
    if (!user || user.role !== "admin") return;
    const nextStories = testimonials.map(t => {
      if (t.id === testimonialId) {
        const nextT = { ...t, approved: true };
        if (!isMockFirebase) {
          updateDoc(doc(db, "testimonials", testimonialId), { approved: true })
            .catch(err => console.warn(err));
        }
        return nextT;
      }
      return t;
    });
    setTestimonials(nextStories);
    safeSetItem("fit_testimonials", JSON.stringify(nextStories));
  };

  const deleteTestimonial = async (testimonialId: string) => {
    if (!user || user.role !== "admin") return;
    const nextStories = testimonials.filter(t => t.id !== testimonialId);
    setTestimonials(nextStories);
    safeSetItem("fit_testimonials", JSON.stringify(nextStories));
    if (!isMockFirebase) {
      deleteDoc(doc(db, "testimonials", testimonialId)).catch(err => console.warn(err));
    }
  };

  const addPopupTestimonial = async (t: Omit<PopupTestimonial, "id" | "created_at">) => {
    const id = "testimonial-" + Date.now();
    const newTestimonial: PopupTestimonial = {
      ...t,
      id,
      created_at: new Date().toISOString()
    };

    const nextList = [newTestimonial, ...popupTestimonials];
    setPopupTestimonials(nextList);
    safeSetItem("fit_popup_testimonials", JSON.stringify(nextList));

    if (!isMockFirebase) {
      try {
        await setDoc(doc(db, "popup_testimonials", id), newTestimonial);
      } catch (err) {
        console.warn("Error saving testimonial to firestore: ", err);
      }
    }
  };

  const updatePopupTestimonial = async (id: string, updatedFields: Partial<PopupTestimonial>) => {
    const nextList = popupTestimonials.map((item) => {
      if (item.id === id) {
        return { ...item, ...updatedFields };
      }
      return item;
    });

    setPopupTestimonials(nextList);
    safeSetItem("fit_popup_testimonials", JSON.stringify(nextList));

    if (!isMockFirebase) {
      try {
        const docRef = doc(db, "popup_testimonials", id);
        await updateDoc(docRef, updatedFields as any);
      } catch (err) {
        console.warn("Error updating testimonial in firestore: ", err);
      }
    }
  };

  const deletePopupTestimonial = async (id: string) => {
    const nextList = popupTestimonials.filter((item) => item.id !== id);
    setPopupTestimonials(nextList);
    safeSetItem("fit_popup_testimonials", JSON.stringify(nextList));

    if (!isMockFirebase) {
      try {
        await deleteDoc(doc(db, "popup_testimonials", id));
      } catch (err) {
        console.warn("Error deleting testimonial from firestore: ", err);
      }
    }
  };

  const saveCustomProgram = async (programData: Omit<CustomProgram, "userId" | "id" | "createdAt">) => {
    if (!user) throw new Error("Please sign in to build a custom program.");
    if (user.subscriptionStatus !== "premium") {
      throw new Error("Custom Workout Program Builder is exclusive to Premium Elite Athletes. Please upgrade your tier.");
    }

    const newProgram: CustomProgram = {
      ...programData,
      id: "cust_prog_" + Math.random().toString(36).substring(7),
      userId: user.uid,
      createdAt: new Date().toISOString()
    };

    const nextPrograms = [newProgram, ...customPrograms];
    setCustomPrograms(nextPrograms);
    safeSetItem(`fit_custom_programs_${user.uid}`, JSON.stringify(nextPrograms));

    if (!isMockFirebase) {
      try {
        await setDoc(doc(db, "custom_programs", newProgram.id), newProgram);
      } catch (err) {
        console.warn("Firestore error saving custom program, relying on local cache:", err);
      }
    }
  };

  const updateCustomProgram = async (updatedProgram: CustomProgram) => {
    if (!user) return;
    const nextPrograms = customPrograms.map(p => p.id === updatedProgram.id ? updatedProgram : p);
    setCustomPrograms(nextPrograms);
    safeSetItem(`fit_custom_programs_${user.uid}`, JSON.stringify(nextPrograms));

    if (!isMockFirebase) {
      try {
        await setDoc(doc(db, "custom_programs", updatedProgram.id), updatedProgram);
      } catch (err) {
        console.warn("Firestore error updating custom program:", err);
      }
    }
  };

  const deleteCustomProgram = async (id: string) => {
    if (!user) return;
    const nextPrograms = customPrograms.filter(p => p.id !== id);
    setCustomPrograms(nextPrograms);
    safeSetItem(`fit_custom_programs_${user.uid}`, JSON.stringify(nextPrograms));

    if (!isMockFirebase) {
      try {
        await deleteDoc(doc(db, "custom_programs", id));
      } catch (err) {
        console.warn("Firestore error deleting custom program:", err);
      }
    }
  };

  const addExerciseToLibrary = async (newEx: Exercise) => {
    setExercisesState(prev => {
      if (prev.some(e => e.name.toLowerCase() === newEx.name.toLowerCase())) {
        return prev;
      }
      const updated = [newEx, ...prev];
      persistLeanExercises(updated);
      return updated;
    });

    if (!isMockFirebase) {
      try {
        await setDoc(doc(db, "generated_exercises", newEx.id), newEx);
      } catch (err) {
        console.warn("Firestore error saving generated exercise:", err);
      }
    }
  };

  const editExercise = async (exerciseId: string, updates: Partial<Exercise>): Promise<boolean> => {
    try {
      const mediaVal = updates.customMediaUrl || updates.gifUrl || updates.imageUrl;
      if (typeof mediaVal === "string" && (mediaVal.trim().toLowerCase().startsWith("data:") || mediaVal.trim().toLowerCase().startsWith("blob:"))) {
        throw new Error("Inline base64 or blob URLs cannot be saved directly to Firestore. Upload the file to Cloud Storage first.");
      }
      const candidateHash = updates.gifHash || updates.sha256;
      const normalizedUpdates: Partial<Exercise> = {
        ...updates,
        ...(updates.formInstructions !== undefined
          ? { formInstructions: sanitizeFormInstructions(updates.formInstructions) }
          : {}),
        ...(mediaVal ? { customMediaUrl: mediaVal, gifUrl: mediaVal, imageUrl: mediaVal } : {}),
        isSaving: false
      };

      const targetNameLower = (normalizedUpdates.name || "").toLowerCase().trim();
      const targetEx =
        exercises.find(e => e.id === exerciseId) ||
        (targetNameLower ? exercises.find(e => (e.name || "").toLowerCase().trim() === targetNameLower) : undefined);
      const resolvedId = targetEx?.id || exerciseId;

      if (mediaVal || candidateHash) {
        const dupGifMatch = findExistingExerciseByGif(exercises, mediaVal, resolvedId, candidateHash);
        if (dupGifMatch) {
          throw new Error(formatWorkoutExistsError(dupGifMatch));
        }
      }

      let foundTargetInState = false;
      const updatedExercises = exercises.map(ex => {
        if (ex.id === resolvedId) {
          foundTargetInState = true;
          const next = { ...ex, ...normalizedUpdates };
          if (normalizedUpdates.recommendedSets || normalizedUpdates.recommendedReps) {
            const nextSets = normalizedUpdates.recommendedSets || ex.recommendedSets || '3';
            const nextReps = normalizedUpdates.recommendedReps || ex.recommendedReps || '10-12';
            next.recommendedSets = nextSets;
            next.recommendedReps = nextReps;
            next.recommendedSetsReps = `${nextSets} Sets x ${nextReps} Reps`;
          }
          return next;
        }
        return ex;
      });
      if (!foundTargetInState && resolvedId) {
        const nextSets = normalizedUpdates.recommendedSets || "3";
        const nextReps = normalizedUpdates.recommendedReps || "10-12";
        updatedExercises.unshift({
          id: resolvedId,
          name: normalizedUpdates.name || resolvedId,
          muscleGroups: normalizedUpdates.muscleGroups || [normalizedUpdates.category || "Gym Workouts"],
          difficulty: normalizedUpdates.difficulty || "Intermediate",
          instructions: normalizedUpdates.instructions || ["Perform with strict technique."],
          equipment: normalizedUpdates.equipment || ["Dumbbells"],
          category: normalizedUpdates.category || "Gym Workouts",
          commonMistakes: normalizedUpdates.commonMistakes || [],
          safetyTips: normalizedUpdates.safetyTips || [],
          alternativeExercises: normalizedUpdates.alternativeExercises || [],
          progressionVariations: normalizedUpdates.progressionVariations || [],
          isPremium: normalizedUpdates.isPremium !== undefined ? normalizedUpdates.isPremium : true,
          gifUrl: mediaVal || getExerciseGifUrl(normalizedUpdates.name || resolvedId, normalizedUpdates.category || "") || "",
          imageUrl: mediaVal || getExerciseGifUrl(normalizedUpdates.name || resolvedId, normalizedUpdates.category || "") || "",
          customMediaUrl: mediaVal || "",
          recommendedSets: nextSets,
          recommendedReps: nextReps,
          recommendedSetsReps: `${nextSets} Sets x ${nextReps} Reps`,
          isCustom: true,
          ...normalizedUpdates
        } as Exercise);
      }
      setExercisesState(updatedExercises);
      persistLeanExercises(updatedExercises);

      // Cache override permanently in localStorage under canonical ID only
      try {
        const storedOverrides = localStorage.getItem("fit_custom_exercise_overrides");
        const currentOverrides = storedOverrides ? JSON.parse(storedOverrides) : {};
        currentOverrides[resolvedId] = {
          ...(currentOverrides[resolvedId] || {}),
          ...normalizedUpdates
        };
        safeSetItem("fit_custom_exercise_overrides", JSON.stringify(currentOverrides));
      } catch (oErr) {
        console.warn("Could not cache exercise override locally:", oErr);
      }

      // Persist to server API with confirmation (retry once on 401 with refreshed Firebase token)
      let serverOk = false;
      let firestoreOk = false;
      let serverErrorMsg = "";
      try {
        let headers = await getAdminHeaders(false);
        let res = await fetch("/api/exercises/update", {
          method: "POST",
          headers,
          body: JSON.stringify({ exerciseId: resolvedId, updates: normalizedUpdates })
        });
        if (res.status === 401) {
          headers = await getAdminHeaders(true);
          res = await fetch("/api/exercises/update", {
            method: "POST",
            headers,
            body: JSON.stringify({ exerciseId: resolvedId, updates: normalizedUpdates })
          });
        }
        const resData = await res.json().catch(() => ({}));
        if (res.status === 409 || resData?.duplicateGif) {
          throw new Error(resData?.error || formatWorkoutExistsError(resData?.existingExercise));
        }
        if (res.ok && resData?.success) {
          serverOk = true;
          if (resData.firestoreOk !== false) {
            firestoreOk = true;
          }
        } else {
          serverErrorMsg = resData?.error || "";
        }
      } catch (e: any) {
        if (e?.message && (e.message.includes("Workout already exists:") || e.message.includes("Duplicate Workout GIF"))) {
          throw e;
        }
        console.warn("Server exercise update notice:", e);
      }

      // Client Firestore SDK fallback ONLY if backend did not already confirm Firestore write
      if (!isMockFirebase && !firestoreOk) {
        try {
          const safeDocId = (resolvedId || "").replace(/[^a-zA-Z0-9_-]/g, "_");
          if (safeDocId) {
            const sanitizedUpdates = cleanFirestoreData({ id: safeDocId, ...normalizedUpdates });
            const writes: Promise<boolean>[] = [
              safeFirestoreSetDoc(doc(db, "exercises", safeDocId), sanitizedUpdates, { merge: true }, true)
            ];
            if (targetEx?.isCustom) {
              writes.push(safeFirestoreSetDoc(doc(db, "generated_exercises", safeDocId), sanitizedUpdates, { merge: true }, true));
            }
            if (mediaVal) {
              writes.push(safeFirestoreSetDoc(doc(db, "exercise_media", safeDocId), {
                exerciseId: safeDocId,
                customMediaUrl: mediaVal,
                gifUrl: mediaVal,
                imageUrl: mediaVal,
                customMediaType: normalizedUpdates.customMediaType || "image",
                updatedAt: new Date().toISOString()
              }, { merge: true }, true));
            }
            const results = await Promise.all(writes);
            firestoreOk = Boolean(results[0]);
          }
        } catch (dbErr) {
          console.warn("Firestore exercise update notice:", dbErr);
        }
      }

      // Update across all program schedules immediately so live program pages synchronize
      try {
        updateExerciseInAllSchedules(resolvedId, normalizedUpdates);
        if (exerciseId !== resolvedId) {
          updateExerciseInAllSchedules(exerciseId, normalizedUpdates);
        }
      } catch (schedErr) {
        console.warn("Notice updating exercise across program schedules:", schedErr);
      }

      if (!serverOk && !firestoreOk) {
        console.error("[Firestore Edit Error] Exercise edit could not be confirmed in Firestore or backend.", serverErrorMsg);
        return false;
      }

      void logAdminAction("EDIT_WORKOUT", `Edited workout ${resolvedId} (Name: ${updates.name || 'same'}, Sets: ${updates.recommendedSets || 'same'}, Reps: ${updates.recommendedReps || 'same'})`, { exerciseId: resolvedId, updates });
      return true;
    } catch (err: any) {
      if (err?.message && (err.message.includes("Workout already exists:") || err.message.includes("Duplicate Workout GIF"))) {
        throw err;
      }
      console.warn("Notice: Failed to edit exercise:", err);
      return false;
    }
  };

  const setOptimisticExercise = useCallback((exercise: Exercise) => {
    setExercisesState(prev => [exercise, ...prev.filter(e => e.id !== exercise.id)]);
  }, []);

  const removeOptimisticExercise = useCallback((exerciseId: string) => {
    setExercisesState(prev => prev.filter(e => e.id !== exerciseId));
  }, []);

  const addWorkout = async (workoutData: Partial<Exercise> & { reuseIfExists?: boolean }): Promise<Exercise> => {
    const workoutName = (workoutData.name || "").trim();
    const cleanInputMedia = [workoutData.customMediaUrl, workoutData.gifUrl, workoutData.imageUrl].find(
      u => typeof u === "string" && u.trim() && !["none", "deleted", "null"].includes(u.trim().toLowerCase())
    ) || "";

    if (cleanInputMedia && (cleanInputMedia.trim().toLowerCase().startsWith("data:") || cleanInputMedia.trim().toLowerCase().startsWith("blob:"))) {
      throw new Error("Upload the GIF/video file to Cloud Storage first. Base64 data URLs cannot be stored in Firestore.");
    }

    const rawId = workoutData.id || `custom_ex_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, "_");
    const candidateHash = workoutData.gifHash || workoutData.sha256;

    // Enforce non-duplicate workout GIF against active library items (exclude own optimistic placeholder ID)
    if (cleanInputMedia || candidateHash) {
      const duplicateGifEx = findExistingExerciseByGif(
        exercises.filter(e => !e.isSaving),
        cleanInputMedia,
        safeId,
        candidateHash
      );
      if (duplicateGifEx) {
        if (workoutData.reuseIfExists) {
          return duplicateGifEx;
        }
        throw new Error(formatWorkoutExistsError(duplicateGifEx));
      }
    }
    const sets = workoutData.recommendedSets || "3";
    const reps = workoutData.recommendedReps || "10-12";
    const setsReps = workoutData.recommendedSetsReps || `${sets} Sets x ${reps} Reps`;
    const exactCanonicalGif = cleanInputMedia || (workoutName ? getExerciseGifUrl(workoutName, workoutData.category || "") : "");

    const { reuseIfExists: _ignoreReuse, ...cleanWorkoutPayload } = workoutData;
    const resolvedCategory = cleanWorkoutPayload.category || "Gym Workouts";
    const resolvedCategories = cleanWorkoutPayload.categories && cleanWorkoutPayload.categories.length > 0
      ? Array.from(new Set([resolvedCategory, ...cleanWorkoutPayload.categories]))
      : [resolvedCategory];

    const fullExercise: Exercise = {
      ...cleanWorkoutPayload,
      id: safeId,
      name: workoutName || "Custom Workout",
      muscleGroups: cleanWorkoutPayload.muscleGroups && cleanWorkoutPayload.muscleGroups.length > 0 ? cleanWorkoutPayload.muscleGroups : [resolvedCategory],
      difficulty: cleanWorkoutPayload.difficulty || "Intermediate",
      instructions: cleanWorkoutPayload.instructions && cleanWorkoutPayload.instructions.length > 0 ? cleanWorkoutPayload.instructions : [
        `Set up your starting position and brace your core tightly.`,
        `Execute ${workoutName || "the exercise"} through the full range of motion.`,
        `Hold contraction at peak for 1 second, then lower under control.`
      ],
      formInstructions: sanitizeFormInstructions(cleanWorkoutPayload.formInstructions),
      equipment: cleanWorkoutPayload.equipment && cleanWorkoutPayload.equipment.length > 0 ? cleanWorkoutPayload.equipment : ["Bodyweight"],
      commonMistakes: cleanWorkoutPayload.commonMistakes || ["Rushing the movement or using excessive momentum."],
      safetyTips: cleanWorkoutPayload.safetyTips || ["Maintain a neutral spine and controlled breathing."],
      alternativeExercises: cleanWorkoutPayload.alternativeExercises || ["Standard Pushups"],
      progressionVariations: cleanWorkoutPayload.progressionVariations || ["Increase resistance or hold eccentric count for 3 seconds."],
      isPremium: cleanWorkoutPayload.isPremium !== undefined ? cleanWorkoutPayload.isPremium : true,
      startingPosition: cleanWorkoutPayload.startingPosition || `Assume stable starting stance with core braced.`,
      movementExecution: cleanWorkoutPayload.movementExecution || `Execute deliberate contraction through target muscle group.`,
      finishingPosition: cleanWorkoutPayload.finishingPosition || `Return smoothly to starting position.`,
      regressionVariations: cleanWorkoutPayload.regressionVariations || ["Perform with lighter load or bodyweight assistance."],
      musclesWorked: cleanWorkoutPayload.musclesWorked || [resolvedCategory],
      customMediaType: cleanWorkoutPayload.customMediaType || "image",
      description: cleanWorkoutPayload.description || `${workoutName || "Custom Workout"} targets key muscular chains to build strength and hypertrophy.`,
      duration: cleanWorkoutPayload.duration || "45s",
      recommendedSets: sets,
      recommendedReps: reps,
      recommendedSetsReps: setsReps,
      restTime: cleanWorkoutPayload.restTime || "60s",
      caloriesBurned: cleanWorkoutPayload.caloriesBurned || 110,
      benefits: cleanWorkoutPayload.benefits || ["Increases functional power and muscular endurance."],
      trainerTips: cleanWorkoutPayload.trainerTips || "Focus on intense mind-muscle connection and controlled tempo.",
      safetyNotes: cleanWorkoutPayload.safetyNotes || "Warm up thoroughly before working sets.",
      category: resolvedCategory,
      categories: resolvedCategories,
      gifUrl: exactCanonicalGif,
      imageUrl: exactCanonicalGif,
      customMediaUrl: cleanInputMedia,
      ...(candidateHash ? { gifHash: candidateHash } : {}),
      isSaving: false,
      isCustom: true
    };

    const sanitizedExercise = cleanFirestoreData(fullExercise);
    const cleanName = (sanitizedExercise.name || "").toLowerCase().trim();
    const cleanNameDoc = cleanName.replace(/[^a-z0-9_-]/g, "_");

    // Snapshot previous overrides cache for clean rollback if cloud write fails
    let previousOverridesRaw: string | null = null;
    try {
      previousOverridesRaw = localStorage.getItem("fit_custom_exercise_overrides");
    } catch {}

    setExercisesState(prev => {
      const next = [sanitizedExercise, ...prev.filter(e => e.id !== safeId)];
      persistLeanExercises(next);
      return next;
    });

    try {
      const currentOverrides = previousOverridesRaw ? JSON.parse(previousOverridesRaw) : {};
      currentOverrides[safeId] = sanitizedExercise;
      safeSetItem("fit_custom_exercise_overrides", JSON.stringify(currentOverrides));
    } catch {}

    // Clear matching ID from local deleted tombstones before saving
    try {
      const storedDel = localStorage.getItem("fit_deleted_exercises");
      if (storedDel) {
        const parsedDel = JSON.parse(storedDel);
        if (Array.isArray(parsedDel)) {
          const filteredDel = parsedDel.filter((d: string) => {
            const c = String(d || "").toLowerCase().trim();
            return c !== safeId.toLowerCase();
          });
          safeSetItem("fit_deleted_exercises", JSON.stringify(filteredDel));
        }
      }
    } catch {}

    // Save to server with confirmation (retrying once on 401 with refreshed Firebase token)
    let serverOk = false;
    let firestoreOk = false;
    let persistError = "";
    try {
      let headers = await getAdminHeaders(false);
      let res = await fetch("/api/exercises/create", {
        method: "POST",
        headers,
        body: JSON.stringify({ workout: sanitizedExercise })
      });
      if (res.status === 401) {
        headers = await getAdminHeaders(true);
        res = await fetch("/api/exercises/create", {
          method: "POST",
          headers,
          body: JSON.stringify({ workout: sanitizedExercise })
        });
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        serverOk = true;
        firestoreOk = data.firestoreOk !== false;
      } else {
        persistError = data.error || `Server create failed (HTTP ${res.status})`;
      }
    } catch (e: any) {
      persistError = e?.message || "Server create notice";
      console.warn("Server workout creation notice:", e);
    }

    // Confirm single authoritative document write directly via client Firestore SDK ONLY if server did not confirm Firestore persistence
    if (!isMockFirebase && !firestoreOk) {
      try {
        const exOk = await Promise.race([
          safeFirestoreSetDoc(doc(db, "exercises", safeId), sanitizedExercise, { merge: false }, true),
          new Promise<boolean>((_, reject) => setTimeout(() => reject(new Error("Firestore write timeout")), 10000))
        ]);
        void Promise.all([
          safeFirestoreDeleteDoc(doc(db, "deleted_exercises", safeId)).catch(() => {}),
          cleanNameDoc && cleanNameDoc !== safeId
            ? safeFirestoreDeleteDoc(doc(db, "deleted_exercises", cleanNameDoc)).catch(() => {})
            : Promise.resolve()
        ]);
        firestoreOk = Boolean(exOk);
      } catch (dbErr: any) {
        persistError = persistError || dbErr?.message || "Firestore write failed";
        console.warn("Firestore workout creation notice:", dbErr);
      }
    }

    if (!serverOk && !firestoreOk) {
      // Roll back optimistic state & overrides cache cleanly so unpersisted ghost exercises never stick
      setExercisesState(prev => {
        const rolledBack = prev.filter(e => e.id !== safeId);
        persistLeanExercises(rolledBack);
        return rolledBack;
      });
      try {
        if (previousOverridesRaw !== null) {
          safeSetItem("fit_custom_exercise_overrides", previousOverridesRaw);
        } else {
          localStorage.removeItem("fit_custom_exercise_overrides");
        }
      } catch {}
      throw new Error(persistError || "Failed to confirm exercise creation in Cloud Firestore.");
    }

    // Only synchronize to target program schedules once exercise creation is confirmed
    try {
      if (Array.isArray(sanitizedExercise.programAssignments) && sanitizedExercise.programAssignments.length > 0) {
        const mapProg = (str: string) => {
          const raw = str.trim();
          const l = raw.toLowerCase();
          if (l.includes("90") && l.includes("immortal")) return "immortal_90";
          if (l.includes("immortal")) return "immortal_90";
          if (l.includes("home") && (l.includes("women") || l.includes("female"))) return "home_180_women";
          if (l.includes("home fitness") || l.includes("home_fitness")) return "home_fitness";
          if (l.includes("180") && l.includes("home")) return "home_180";
          if (l.includes("home_180") || l.includes("home")) return "home_180";
          if (l.includes("women") || l.includes("confidence")) return "women_confidence";
          if (l.includes("belly") || l.includes("shred")) return "belly_fat_shred";
          if (l.includes("posture")) return "posture_vitality";
          if (l.includes("hypertrophy") || l.includes("gym")) return "gym_hypertrophy";
          if (l.includes("lean muscle") || l.includes("lean_muscle")) return "lean_muscle";
          if (l.includes("fat burning") || l.includes("fat_burning")) return "fat_burning";
          if (l.includes("transformation") || l.includes("body_transformation")) return "body_transformation";
          if (l.includes("athletic") || l.includes("athletic_performance")) return "athletic_performance";
          if (l.includes("strength") || l.includes("strength_challenge")) return "strength_challenge";
          if (l.includes("six pack") || l.includes("six_pack")) return "six_pack_core";
          if (l.includes("calisthenics") || l.includes("military") || l.includes("cardio_calisthenics")) return "cardio_calisthenics";
          if (l.includes("lifestyle")) return "lifestyle_academy";
          const matchedCustom = allChallenges.find(
            (c: any) => c.id === raw || (c.title && c.title.toLowerCase().trim() === l)
          );
          if (matchedCustom?.id) return matchedCustom.id;
          return raw;
        };
        const tier = (sanitizedExercise.difficulty || "Beginner").toLowerCase();
        const targetTier = (tier.includes("adv") ? "advanced" : (tier.includes("inter") ? "intermediate" : "beginner")) as "beginner" | "intermediate" | "advanced";

        sanitizedExercise.programAssignments.forEach((pName: string) => {
          const progId = mapProg(pName);
          if (progId) {
            addExerciseToProgramSchedule(sanitizedExercise, progId, 1, targetTier);
          }
        });
      }
    } catch (schedErr) {
      console.warn("Notice adding exercise to program schedules:", schedErr);
    }

    void logAdminAction("ADD_WORKOUT", `Created new workout "${sanitizedExercise.name}" with Sets: ${sets}, Reps: ${reps}`, { workout: sanitizedExercise });
    return sanitizedExercise;
  };

  const deleteWorkout = async (exerciseId: string, optionalName?: string): Promise<boolean> => {
    // 1. Identify exercise to be deleted
    const targetExercise = exercises.find(e => e.id === exerciseId || (optionalName && e.name?.toLowerCase().trim() === optionalName.toLowerCase().trim()));
    const targetName = (optionalName || targetExercise?.name || "").toLowerCase().trim();

    // 2. Immediately persist to localStorage "fit_deleted_exercises"
    try {
      let deletedList: string[] = [];
      const storedDel = localStorage.getItem("fit_deleted_exercises");
      if (storedDel) {
        try {
          const parsed = JSON.parse(storedDel);
          if (Array.isArray(parsed)) deletedList = parsed;
        } catch {}
      }
      if (exerciseId && !deletedList.includes(exerciseId)) deletedList.push(exerciseId);
      if (targetName && !deletedList.includes(targetName)) deletedList.push(targetName);
      if (optionalName) {
        const cleanOpt = optionalName.toLowerCase().trim();
        if (!deletedList.includes(cleanOpt)) deletedList.push(cleanOpt);
      }
      safeSetItem("fit_deleted_exercises", JSON.stringify(deletedList));
    } catch {}

    // 3. Clear overrides locally
    try {
      const storedOverrides = localStorage.getItem("fit_custom_exercise_overrides");
      if (storedOverrides) {
        const overrides = JSON.parse(storedOverrides);
        if (exerciseId) delete overrides[exerciseId];
        if (targetName) delete overrides[targetName];
        if (optionalName) delete overrides[optionalName.toLowerCase().trim()];
        localStorage.setItem("fit_custom_exercise_overrides", JSON.stringify(overrides));
      }
    } catch {}

    // 4. Immediately remove from active exercises state and localStorage
    setExercisesState(prev => {
      const next = prev.filter(e => {
        if (exerciseId && e.id === exerciseId) return false;
        const eName = (e.name || "").toLowerCase().trim();
        if (targetName && eName === targetName) return false;
        if (optionalName && eName === optionalName.toLowerCase().trim()) return false;
        return true;
      });
      persistLeanExercises(next);
      return next;
    });

    // 5. Remove deleted workout from custom challenges
    setCustomChallenges(prev => {
      let changed = false;
      const updated = prev.map(c => {
        if (c.workouts && c.workouts.some(w => (exerciseId && w.id === exerciseId) || (targetName && w.name?.toLowerCase().trim() === targetName))) {
          changed = true;
          return {
            ...c,
            workouts: c.workouts.filter(w => (!exerciseId || w.id !== exerciseId) && (!targetName || w.name?.toLowerCase().trim() !== targetName))
          };
        }
        return c;
      });
      if (changed) {
        safeSetItem("fit_custom_challenges", JSON.stringify(updated));
      }
      return updated;
    });

    // 5b. Purge deleted exercise permanently from all program schedules
    try {
      purgeExerciseFromAllSchedules(exerciseId, targetName || optionalName);
    } catch (schedErr) {
      console.warn("Notice purging exercise from program schedules:", schedErr);
    }

    // 6. Confirm deletion with Express API and Cloud Firestore
    let serverDeleted = false;
    let firestoreDeleted = false;
    const archivedSnapshot = targetExercise ? cleanFirestoreData(targetExercise) : undefined;
    try {
      let headers = await getAdminHeaders(false);
      let delRes = await fetch("/api/exercises/delete", {
        method: "POST",
        headers,
        body: JSON.stringify({
          exerciseId,
          exerciseName: targetExercise?.name || targetName || optionalName,
          exerciseSnapshot: archivedSnapshot
        })
      });
      if (delRes.status === 401) {
        headers = await getAdminHeaders(true);
        delRes = await fetch("/api/exercises/delete", {
          method: "POST",
          headers,
          body: JSON.stringify({
            exerciseId,
            exerciseName: targetExercise?.name || targetName || optionalName,
            exerciseSnapshot: archivedSnapshot
          })
        });
      }
      const delJson = await delRes.json().catch(() => ({}));
      if (delRes.ok && delJson.success) {
        serverDeleted = true;
      }
    } catch (e) {}

    if (!isMockFirebase) {
      try {
        const safeDocId = (exerciseId || "").replace(/[^a-zA-Z0-9_-]/g, "_");
        const docsToDelete: Promise<any>[] = [];
        if (safeDocId) {
          docsToDelete.push(safeFirestoreDeleteDoc(doc(db, "exercises", safeDocId)));
          docsToDelete.push(safeFirestoreDeleteDoc(doc(db, "generated_exercises", safeDocId)));
          docsToDelete.push(safeFirestoreDeleteDoc(doc(db, "exercise_media", safeDocId)));
          docsToDelete.push(safeFirestoreSetDoc(doc(db, "deleted_exercises", safeDocId), cleanFirestoreData({
            id: exerciseId,
            name: targetExercise?.name || targetName || exerciseId,
            archivedExercise: archivedSnapshot,
            isDeleted: true,
            deletedAt: new Date().toISOString(),
            deletedBy: user?.email || "admin"
          }), { merge: true }, true));
        }
        if (targetName) {
          const safeNameDoc = targetName.replace(/[^a-zA-Z0-9_-]/g, "_");
          if (safeNameDoc && safeNameDoc !== safeDocId) {
            docsToDelete.push(safeFirestoreDeleteDoc(doc(db, "exercises", safeNameDoc)));
            docsToDelete.push(safeFirestoreDeleteDoc(doc(db, "exercise_media", safeNameDoc)));
          }
        }
        const results = await Promise.all(docsToDelete);
        firestoreDeleted = results.some(Boolean);
      } catch (e) {}
    }

    return serverDeleted || firestoreDeleted;
  };

  const restoreDeletedExercise = async (
    exerciseIdOrDocId: string,
    optionalName?: string
  ): Promise<{ success: boolean; exercise?: Exercise; error?: string }> => {
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/exercises/restore", {
        method: "POST",
        headers,
        body: JSON.stringify({ docId: exerciseIdOrDocId, exerciseId: exerciseIdOrDocId, exerciseName: optionalName })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        return { success: false, error: data?.error || `Failed to restore exercise (HTTP ${res.status})` };
      }

      const restored: Exercise | undefined = data.exercise || data.restoredExercise;
      const restoredId = restored?.id || exerciseIdOrDocId;
      const restoredName = (restored?.name || optionalName || "").toLowerCase().trim();

      // Remove from fit_deleted_exercises cache
      try {
        const rawDel = localStorage.getItem("fit_deleted_exercises");
        if (rawDel) {
          const arr = JSON.parse(rawDel);
          if (Array.isArray(arr)) {
            const cleaned = arr.filter((d: string) => {
              const c = String(d || "").toLowerCase().trim();
              return c !== String(restoredId).toLowerCase() &&
                c !== String(exerciseIdOrDocId).toLowerCase() &&
                (!restoredName || c !== restoredName);
            });
            safeSetItem("fit_deleted_exercises", JSON.stringify(cleaned));
          }
        }
      } catch {}

      // Add restored exercise back to catalog state
      if (restored) {
        setExercisesState(prev => {
          const next = [restored, ...prev.filter(e => e.id !== restored.id)];
          persistLeanExercises(next);
          return next;
        });
      }

      if (!isMockFirebase) {
        const safeDocId = String(exerciseIdOrDocId || "").replace(/[^a-zA-Z0-9_-]/g, "_");
        if (safeDocId) {
          await safeFirestoreDeleteDoc(doc(db, "deleted_exercises", safeDocId)).catch(() => {});
        }
      }

      logAdminAction("RESTORE_WORKOUT", `Restored archived exercise "${restored?.name || exerciseIdOrDocId}"`, { exerciseId: restoredId });
      return { success: true, exercise: restored };
    } catch (err: any) {
      return { success: false, error: err?.message || "Failed to restore exercise." };
    }
  };

  const purgeImportedExercises = useCallback(async (): Promise<{
    success: boolean;
    removedOverrides: number;
    deletedFirestoreDocs: number;
    deletedStorageFiles: number;
    preservedCustomCount: number;
    error?: string;
  }> => {
    try {
      // 1. Clean client localStorage + AssetManifestService + Browser Cache API
      setExercisesState(prev => {
        const onlyCustom = prev.filter(e => e && isCustomExerciseId(e.id));
        persistLeanExercises(onlyCustom);
        return onlyCustom;
      });
      try {
        const rawOv = localStorage.getItem("fit_custom_exercise_overrides");
        if (rawOv) {
          const parsedOv = JSON.parse(rawOv);
          const cleanOv: Record<string, any> = {};
          for (const [k, v] of Object.entries<any>(parsedOv || {})) {
            if (isCustomExerciseId(k) && v && typeof v === "object") {
              cleanOv[k] = { ...v, id: v.id || k };
            }
          }
          safeSetItem("fit_custom_exercise_overrides", JSON.stringify(cleanOv));
        }
        const rawDel = localStorage.getItem("fit_deleted_exercises");
        if (rawDel) {
          const parsedDel = JSON.parse(rawDel);
          if (Array.isArray(parsedDel)) {
            safeSetItem("fit_deleted_exercises", JSON.stringify(parsedDel.filter((d: any) => typeof d === "string" && isCustomExerciseId(d))));
          }
        }
        AssetManifestService.pruneNonCustomEntries();
      } catch {}

      if (typeof window !== "undefined" && "caches" in window) {
        try {
          const cacheNames = await window.caches.keys();
          for (const name of cacheNames) {
            if (name.toLowerCase().includes("gif") || name.toLowerCase().includes("exercise")) {
              await window.caches.delete(name);
            }
          }
        } catch {}
      }

      // 2. Execute server-side + Firestore + Storage permanent cleanup
      let headers = await getAdminHeaders(false);
      let res = await fetch("/api/admin/exercises/purge-imported", {
        method: "POST",
        headers,
        body: JSON.stringify({})
      });
      if (res.status === 401) {
        headers = await getAdminHeaders(true);
        res = await fetch("/api/admin/exercises/purge-imported", {
          method: "POST",
          headers,
          body: JSON.stringify({})
        });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        return {
          success: false,
          removedOverrides: 0,
          deletedFirestoreDocs: 0,
          deletedStorageFiles: 0,
          preservedCustomCount: exercises.filter(e => isCustomExerciseId(e.id)).length,
          error: data?.error || `Server purge failed (HTTP ${res.status})`
        };
      }

      localStorage.setItem("afh_cloud_imported_purge_v2", new Date().toISOString());
      return {
        success: true,
        removedOverrides: Number(data.removedOverrides || 0),
        deletedFirestoreDocs: Number(data.deletedFirestoreDocs || 0),
        deletedStorageFiles: Number(data.deletedStorageFiles || 0),
        preservedCustomCount: Number(data.preservedCustomCount || exercises.filter(e => isCustomExerciseId(e.id)).length)
      };
    } catch (err: any) {
      return {
        success: false,
        removedOverrides: 0,
        deletedFirestoreDocs: 0,
        deletedStorageFiles: 0,
        preservedCustomCount: exercises.filter(e => isCustomExerciseId(e.id)).length,
        error: err?.message || "Failed to purge imported exercises."
      };
    }
  }, [exercises]);

  // Automatically trigger cloud cleanup once when an authenticated Admin logs in
  useEffect(() => {
    if (!userState?.email || !isEmailAdmin(userState.email)) return;
    try {
      if (localStorage.getItem("afh_cloud_imported_purge_v2")) return;
    } catch {}
    const t = setTimeout(() => {
      purgeImportedExercises().catch(() => {});
    }, 2500);
    return () => clearTimeout(t);
  }, [userState?.email, purgeImportedExercises]);

  // Challenges CRUD Operations
  const addCustomChallenge = async (challengeData: Partial<PremiumChallenge>): Promise<PremiumChallenge> => {
    const newId = challengeData.id || `chal_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const fullChallenge: PremiumChallenge = {
      id: newId,
      title: challengeData.title || "Elite Fitness Challenge",
      description: challengeData.description || "Comprehensive multi-phase workout challenge designed for peak performance.",
      category: challengeData.category || "Hypertrophy",
      goal: challengeData.goal || challengeData.description || "Build strength and transform body composition.",
      image: challengeData.image || getExerciseGifUrl("Barbell Bench Press", "Gym Workouts"),
      badgeId: challengeData.badgeId || `badge_${newId}`,
      badgeName: challengeData.badgeName || `${challengeData.title || 'Challenge'} Champion`,
      badgeColor: challengeData.badgeColor || "from-amber-500 to-red-600",
      durationDays: Number(challengeData.durationDays) || 30,
      isPremium: challengeData.isPremium !== undefined ? Boolean(challengeData.isPremium) : true,
      workouts: Array.isArray(challengeData.workouts) ? challengeData.workouts : [],
      createdAt: new Date().toISOString(),
      createdBy: user?.email || "admin",
      isCustom: true,
      ...challengeData
    };

    setCustomChallenges(prev => {
      const next = [fullChallenge, ...prev.filter(c => c.id !== newId)];
      safeSetItem("fit_custom_challenges", JSON.stringify(next));
      return next;
    });

    // Save to server with confirmation
    let serverOk = false;
    let firestoreOk = false;
    let errMsg = "";
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/challenges/save", {
        method: "POST",
        headers,
        body: JSON.stringify({ challenge: fullChallenge })
      });
      const resData = await res.json().catch(() => ({}));
      if (res.ok && resData?.success && resData?.firestoreOk !== false) {
        serverOk = true;
      } else {
        errMsg = resData?.error || `Server save returned ${res.status}`;
      }
    } catch (e: any) {
      errMsg = e?.message || "Server challenge save error";
      console.warn("Server challenge save notice:", e);
    }

    // Save to Firestore
    if (!isMockFirebase) {
      try {
        firestoreOk = await safeFirestoreSetDoc(doc(db, "challenges", newId), cleanFirestoreData(fullChallenge), { merge: true }, true);
      } catch (dbErr: any) {
        errMsg = errMsg || dbErr?.message || "Firestore challenge save error";
        console.warn("Firestore challenge save notice:", dbErr);
      }
    }

    if (!serverOk && !firestoreOk) {
      throw new Error(errMsg || "Failed to confirm challenge persistence in Cloud Firestore.");
    }

    logAdminAction("CREATE_CHALLENGE", `Created challenge "${fullChallenge.title}" with ${fullChallenge.workouts?.length || 0} workouts`, { challenge: fullChallenge });
    return fullChallenge;
  };

  const updateCustomChallenge = async (challengeId: string, updates: Partial<PremiumChallenge>): Promise<boolean> => {
    let updatedObj: PremiumChallenge | null = null;
    setCustomChallenges(prev => {
      const next = prev.map(c => {
        if (c.id === challengeId) {
          updatedObj = { ...c, ...updates };
          return updatedObj;
        }
        return c;
      });
      safeSetItem("fit_custom_challenges", JSON.stringify(next));
      return next;
    });

    if (!updatedObj) return false;

    let serverOk = false;
    let firestoreOk = false;
    try {
      const headers = await getAdminHeaders();
      const res = await fetch("/api/challenges/save", {
        method: "POST",
        headers,
        body: JSON.stringify({ challenge: updatedObj })
      });
      const resData = await res.json().catch(() => ({}));
      if (res.ok && resData?.success && resData?.firestoreOk !== false) {
        serverOk = true;
      }
    } catch (e) {}

    if (!isMockFirebase) {
      try {
        firestoreOk = await safeFirestoreSetDoc(doc(db, "challenges", challengeId), cleanFirestoreData(updatedObj), { merge: true }, true);
      } catch (e) {}
    }

    return serverOk || firestoreOk;
  };

  const deleteCustomChallenge = async (challengeId: string): Promise<boolean> => {
    setCustomChallenges(prev => {
      const next = prev.filter(c => c.id !== challengeId);
      safeSetItem("fit_custom_challenges", JSON.stringify(next));
      return next;
    });

    let serverOk = false;
    let firestoreOk = false;
    try {
      const headers = await getAdminHeaders();
      const res = await fetch(`/api/challenges/${encodeURIComponent(challengeId)}`, {
        method: "DELETE",
        headers
      });
      const resData = await res.json().catch(() => ({}));
      if (res.ok && resData?.success && resData?.firestoreOk !== false) {
        serverOk = true;
      }
    } catch (e) {}

    if (!isMockFirebase) {
      try {
        await deleteDoc(doc(db, "challenges", challengeId));
        firestoreOk = true;
      } catch (e) {}
    }
    return serverOk || firestoreOk;
  };

  const contextValue = React.useMemo(() => ({
    user,
    loading,
    profileLoaded,
    theme,
    themeMode,
    resolvedTheme,
    setTheme: setThemeAction,
    setThemeMode: setThemeModeAction,
    currentView,
    setView,
    replaceView,
    goBack,
    savedWorkouts,
    activityLogs,
    weightLogs,
    transactions,
    chatMessages,
    exercises,
    isBlockedUser,
    authDatabaseError,
    setAuthDatabaseError,
    authError,
    clearAuthError,
    
    communityPosts,
    testimonials,
    
    loginWithGoogle,
    loginWithApple,
    signUpEmail,
    loginEmail,
    sendPasswordReset,
    logout,
    
    updateProfileDetails,
    completeOnboarding,
    updateAbsWorkoutPreference,
    toggleSaveWorkout,
    logWorkoutCompletion,
    addWeightLogAction,
    updateWaterIntake,
    
    vitalsLogs,
    calibrationGoals,
    updateCalibrationGoalsAction,
    addVitalsLogAction,
    deleteVitalsLogAction,
    updateProfilePicture,
    
    upgradeWithPaystack,
    syncNativeIapSubscription,
    cancelSubscription,
    
    sendCoachMessage,
    clearCoachChat,
    
    addCommunityPost,
    likePost,
    commentOnPost,
    reportPost,
    moderatePost,
    submitTestimonial,
    approveTestimonial,
    deleteTestimonial,

    customPrograms,
    saveCustomProgram,
    updateCustomProgram,
    deleteCustomProgram,

    popupTestimonials,
    addPopupTestimonial,
    updatePopupTestimonial,
    deletePopupTestimonial,
    
    adminTogglePremium,
    adminUpdateUserTier,
    adminModifySubscription,
    adminSetUserAccountStatus,
    refreshAllSystemUsers,
    allSystemUsers,
    uploadExerciseMedia,
    bulkDeleteExerciseMedia,
    addExerciseToLibrary,
    editExercise,
    addWorkout,
    setOptimisticExercise,
    removeOptimisticExercise,
    deleteWorkout,
    restoreDeletedExercise,
    purgeImportedExercises,

    customChallenges,
    allChallenges,
    addCustomChallenge,
    updateCustomChallenge,
    deleteCustomChallenge,
    
    weeklyReports,
    loadWeeklyReports,
    triggerWeeklyReportGeneration,
    workoutFilters,
    setWorkoutFilters,
    getAdminHeaders,
    programProgress,
    activeProgramId,
    setActiveTrainingProgram,
    enrollProgram,
    updateProgramProgress,
    recordProgramStopPoint,
    markProgramWorkoutComplete,
    prepareNextProgramWorkout,
    resumeProgram,
    getActiveEnrolledPrograms,
    resetAllSettings
  }), [
    user,
    loading,
    profileLoaded,
    theme,
    themeMode,
    resolvedTheme,
    setThemeAction,
    setThemeModeAction,
    currentView,
    setView,
    replaceView,
    goBack,
    savedWorkouts,
    activityLogs,
    weightLogs,
    transactions,
    chatMessages,
    exercises,
    isBlockedUser,
    authDatabaseError,
    setAuthDatabaseError,
    authError,
    clearAuthError,
    communityPosts,
    testimonials,
    loginWithGoogle,
    loginWithApple,
    signUpEmail,
    loginEmail,
    sendPasswordReset,
    logout,
    updateProfileDetails,
    completeOnboarding,
    updateAbsWorkoutPreference,
    toggleSaveWorkout,
    logWorkoutCompletion,
    addWeightLogAction,
    updateWaterIntake,
    vitalsLogs,
    calibrationGoals,
    updateCalibrationGoalsAction,
    addVitalsLogAction,
    deleteVitalsLogAction,
    updateProfilePicture,
    upgradeWithPaystack,
    syncNativeIapSubscription,
    cancelSubscription,
    sendCoachMessage,
    clearCoachChat,
    addCommunityPost,
    likePost,
    commentOnPost,
    reportPost,
    moderatePost,
    submitTestimonial,
    approveTestimonial,
    deleteTestimonial,
    customPrograms,
    saveCustomProgram,
    updateCustomProgram,
    deleteCustomProgram,
    popupTestimonials,
    addPopupTestimonial,
    updatePopupTestimonial,
    deletePopupTestimonial,
    adminTogglePremium,
    adminUpdateUserTier,
    adminModifySubscription,
    adminSetUserAccountStatus,
    refreshAllSystemUsers,
    allSystemUsers,
    uploadExerciseMedia,
    bulkDeleteExerciseMedia,
    addExerciseToLibrary,
    editExercise,
    addWorkout,
    setOptimisticExercise,
    removeOptimisticExercise,
    deleteWorkout,
    restoreDeletedExercise,
    purgeImportedExercises,
    customChallenges,
    allChallenges,
    addCustomChallenge,
    updateCustomChallenge,
    deleteCustomChallenge,
    weeklyReports,
    loadWeeklyReports,
    triggerWeeklyReportGeneration,
    workoutFilters,
    setWorkoutFilters,
    getAdminHeaders,
    programProgress,
    activeProgramId,
    setActiveTrainingProgram,
    enrollProgram,
    updateProgramProgress,
    recordProgramStopPoint,
    markProgramWorkoutComplete,
    prepareNextProgramWorkout,
    resumeProgram,
    getActiveEnrolledPrograms,
    resetAllSettings
  ]);

  const authContextValue = React.useMemo<AppAuthContextValue>(() => ({
    user,
    loading
  }), [user, loading]);

  const navContextValue = React.useMemo<AppNavContextValue>(() => ({
    currentView,
    setView,
    replaceView,
    goBack,
    theme,
    themeMode,
    resolvedTheme
  }), [currentView, setView, replaceView, goBack, theme, themeMode, resolvedTheme]);

  return (
    <AppAuthContext.Provider value={authContextValue}>
      <AppNavContext.Provider value={navContextValue}>
        <AppContext.Provider value={contextValue}>
          {children}
        </AppContext.Provider>
      </AppNavContext.Provider>
    </AppAuthContext.Provider>
  );
}

export function useAuthUser(): AppAuthContextValue {
  const ctx = useContext(AppAuthContext);
  if (ctx) return ctx;
  const full = useContext(AppContext);
  if (!full) throw new Error("useAuthUser must be inside AppProvider");
  return { user: full.user, loading: full.loading };
}

export function useAppNavigation(): AppNavContextValue {
  const ctx = useContext(AppNavContext);
  if (ctx) return ctx;
  const full = useContext(AppContext);
  if (!full) throw new Error("useAppNavigation must be inside AppProvider");
  return {
    currentView: full.currentView,
    setView: full.setView,
    replaceView: full.replaceView,
    goBack: full.goBack,
    theme: full.theme,
    themeMode: full.themeMode,
    resolvedTheme: full.resolvedTheme
  };
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be inside AppProvider");
  return context;
}
