import React, { useState, useEffect, useRef } from "react";
import { useApp, isEmailAdmin } from "../context/AppContext";
import { triggerAppBack } from "../utils/backNavigation";
import WorkoutVisual from "./WorkoutVisual";
import { db, safeFirestoreSetDoc, getVerifiedFirebaseUid, waitForVerifiedFirebaseUid } from "../lib/firebase";
import { doc, getDoc } from "firebase/firestore";
import { motion, AnimatePresence } from "motion/react";
import { 
  Trophy, Flame, Zap, Award, CheckCircle2, Lock, Calendar, 
  ChevronRight, TrendingUp, Sparkles, Clock, Dumbbell, Droplet, 
  Info, Medal, RefreshCw, Crown, Shield, Eye, Heart, Camera, 
  Download, Share2, Clipboard, ChevronDown, Check, AlertTriangle, 
  MessageSquare, UserCheck, ChevronLeft, Target, ArrowRight, ExternalLink,
  Layers, X, ArrowRightLeft, Play
} from "lucide-react";
import { scrollToGifPlayer } from "../utils/scrollToGifPlayer";
import UniversalExerciseSwapperModal from "./UniversalExerciseSwapperModal";
import { detectWorkoutType, getPreWorkoutStretchesForDay } from "../utils/dynamicWorkoutEngine";
import { isExplicitlyMarkedWomenWorkout } from "../data/womenConfidenceProgramData";
import { Exercise } from "../data/exercises";
import { 
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, 
  Tooltip, ResponsiveContainer, Legend 
} from "recharts";
import { getChallengeWorkouts } from "../data/challenges";
import { getScheduleOverrides, subscribeScheduleOverrides } from "../utils/scheduleOverridesStore";
import { resolveAthleteTier } from "../utils/athleteContext";
import { SequentialWorkoutPlayer } from "./SequentialWorkoutPlayer";
import { 
  getWorkoutForProgramAndDay,
  normalizeProgramId,
  resolveProgramOverridesObject,
  IMMORTAL_CHEST_TRICEPS,
  IMMORTAL_BACK_BICEPS,
  IMMORTAL_LEGS_SHOULDERS,
  IMMORTAL_CARDIO_RECOVERY,
  IMMORTAL_BACK_BICEPS_FOREARMS,
  IMMORTAL_LEGS_SHOULDERS_ABS,
  IMMORTAL_PURE_LOWER_BODY
} from "../data/challengeEngineDatabase";
import WorkoutCelebrationModal from "./WorkoutCelebrationModal";
import RestDayCard from "./RestDayCard";
import CardioDayCard from "./CardioDayCard";
import UnassignedDayCard from "./UnassignedDayCard";
import { useCombinedCardioDone } from "../services/cardioDayMediaService";
import { MemberScheduleCustomizer } from "./MemberScheduleCustomizer";
import { GymPageBackdrop } from "./GymBackgroundStage";
import { ProgramHeroBanner } from "./ProgramHeroBanner";
import { useProgramCatalog } from "../hooks/useProgramCatalog";
import { CloudSyncStatusBadge } from "./CloudSyncStatusBadge";
import { useUniversalProgramSchedule } from "../hooks/useUniversalProgramSchedule";
import ProgramCooldownWaitingScreen from "./ProgramCooldownWaitingScreen";
import ProgramTodayStage from "./ProgramTodayStage";
import {
  recordDailyWorkoutCompletion,
  recordDailyWorkoutCompletionAsync,
  getProgramWaitState
} from "../utils/programWaitManager";
import { cleanFirestoreData } from "../lib/firebase";
import { resolveExerciseFormInstructions, sanitizeFormInstructions } from "../utils/formInstructions";
import { addDaysToLocalDateKey, getLocalDateKey } from "../utils/timezone";
import { calculateCurrentChallengeDay } from "../utils/programDates";
import { CORE_PROGRAM_CATALOG } from "../services/universalSchedulingEngine";


// 1. Definition of the 7 Flagship Premium Challenges
export interface PremiumChallenge {
  id: string;
  title: string;
  description: string;
  category: string;
  goal: string;
  image: string;
  badgeId: string;
  badgeName: string;
  badgeColor: string;
}

export const PREMIUM_CHALLENGES: PremiumChallenge[] = [
  {
    id: "immortal_90",
    title: "Immortal 90 Day Challenge",
    description: "The Flagship Hypertrophy & Longevity Protocol. Progressive overload targeting Chest, Triceps, Back, Biceps, Legs, Shoulders, Abs, Forearm, and Neck with scheduled 5-10 KM cardio active recovery.",
    category: "Hypertrophy & Longevity",
    goal: "Command chest, triceps, back, biceps, legs, shoulders, abs, forearms, and neck with progressive overload and active cardio recovery.",
    image: "https://awtsuprints.com/cdn/shop/articles/90-day-challenge-how-can-i-transform-my-body-in-90-days_cf19eda2-ffc8-4ba0-9f5b-55139f77908a.jpg?v=1746016037",
    badgeId: "badge_immortal_conqueror",
    badgeName: "Immortal Titan",
    badgeColor: "from-red-600 to-amber-600"
  },
  {
    id: "lean_muscle",
    title: "90 Day Lean Muscle Challenge",
    description: "Build premium lean muscle definition, optimize progressive load, and improve baseline metabolic body composition.",
    category: "Hypertrophy",
    goal: "Build lean muscle, increase strength, and improve body composition.",
    image: "/assets/programs/immortal-90-day.jpg",
    badgeId: "badge_muscle_champion",
    badgeName: "Lean Muscle Overlord",
    badgeColor: "from-red-500 to-amber-600"
  },
  {
    id: "fat_burning",
    title: "90 Day Fat Burning Challenge",
    description: "Intense cardiorespiratory conditioning designed to burn stubborn adipose tissue while locking in lean muscle preservation.",
    category: "Conditioning",
    goal: "Burn body fat while preserving muscle.",
    image: "/images/belly-fat-shred-hero.webp",
    badgeId: "badge_fat_burner",
    badgeName: "Adipose Vaporizer",
    badgeColor: "from-orange-500 to-red-600"
  },
  {
    id: "body_transformation",
    title: "90 Day Body Transformation Challenge",
    description: "The ultimate recomposition blueprint. Simultaneously stimulate local muscular development and systemic body fat depletion.",
    category: "Recomposition",
    goal: "Lose fat while gaining muscle.",
    image: "/images/hero-athlete-shred.webp",
    badgeId: "badge_transformation_master",
    badgeName: "Aesthetic Shapeshifter",
    badgeColor: "from-purple-500 to-indigo-600"
  },
  {
    id: "athletic_performance",
    title: "90 Day Athletic Performance Challenge",
    description: "Enhance rate of force development, rotational power, agility vectors, and structural endurance for competitive dominance.",
    category: "Athleticism",
    goal: "Improve speed, power, endurance, and athletic ability.",
    image: "/assets/programs/hybrid-warrior-180.jpg",
    badgeId: "badge_apex_athlete",
    badgeName: "Apex Predator Rank",
    badgeColor: "from-cyan-500 to-blue-600"
  },
  {
    id: "strength_challenge",
    title: "90 Day Strength Challenge",
    description: "Command major barbell compound movements. Systematically overload neurological pathways to claim high personal records.",
    category: "Powerlifting",
    goal: "Increase overall strength and lifting performance.",
    image: "/images/hero-gym-facility.webp",
    badgeId: "badge_strength_titan",
    badgeName: "Titanium Leviathan",
    badgeColor: "from-yellow-600 to-amber-700"
  },
  {
    id: "home_fitness",
    title: "90 Day Home Fitness Challenge",
    description: "Maximal mechanical tension utilizing advanced bodyweight progressions and minimal load setups. Zero excuses.",
    category: "Calisthenics",
    goal: "Train effectively at home using bodyweight or minimal equipment.",
    image: "/assets/programs/home-workout-180-day.jpg",
    badgeId: "badge_home_elite",
    badgeName: "Sovereign Domestic Warrior",
    badgeColor: "from-emerald-500 to-teal-600"
  },
  {
    id: "six_pack_core",
    title: "90 Day Six Pack & Core Challenge",
    description: "Build deep anterior and posterior core stability, define the rectus abdominis, and strengthen vital bracing systems.",
    category: "Core Force",
    goal: "Build a stronger core and visible abdominal muscles.",
    image: "/assets/programs/belly-fat-shred.jpg",
    badgeId: "badge_core_citadel",
    badgeName: "Citadel Core Overlord",
    badgeColor: "from-pink-500 to-rose-600"
  },
  {
    id: "posture_vitality",
    title: "Posture Correction Challenge",
    description: "Continuous 7-Day Spinal Alignment & Joint Mobility. Reverses slouching, thoracic kyphosis, and rounded shoulders with clinically verified spinal mechanics.",
    category: "Posture & Joint Longevity",
    goal: "Reverse slouching, anterior shoulder rounding, and lower back tightness with clinical mobility.",
    image: "/images/lifestyle-academy-stretch.webp",
    badgeId: "badge_posture_master",
    badgeName: "Postural Radiance",
    badgeColor: "from-cyan-500 to-blue-600"
  }
];

// Presets for splits - matching Admin Program Schedule Architect canonical 7-day cyclical splits
const CHALLENGE_SPLITS: Record<string, string[]> = {
  immortal_90: [
    "Monday: Push (Chest, Shoulders & Triceps)",
    "Tuesday: Pull (Back, Rear Delts & Biceps)",
    "Wednesday: Legs + Core",
    "Thursday: 5 to 10 KM Cardio + Mobility",
    "Friday: Upper Body",
    "Saturday: Athletic Conditioning + Core",
    "Sunday: Recovery & System Reset"
  ],
  "90_day_immortal": [
    "Monday: Push (Chest, Shoulders & Triceps)",
    "Tuesday: Pull (Back, Rear Delts & Biceps)",
    "Wednesday: Legs + Core",
    "Thursday: 5 to 10 KM Cardio + Mobility",
    "Friday: Upper Body",
    "Saturday: Athletic Conditioning + Core",
    "Sunday: Recovery & System Reset"
  ],
  "90-days-immortal": [
    "Monday: Push (Chest, Shoulders & Triceps)",
    "Tuesday: Pull (Back, Rear Delts & Biceps)",
    "Wednesday: Legs + Core",
    "Thursday: 5 to 10 KM Cardio + Mobility",
    "Friday: Upper Body",
    "Saturday: Athletic Conditioning + Core",
    "Sunday: Recovery & System Reset"
  ],
  posture_vitality: [
    "Monday: Upper Back + Shoulder Mobility",
    "Tuesday: Core Stability + Hip Mobility",
    "Wednesday: Full Body Posture Training",
    "Thursday: Recovery Mobility",
    "Friday: Upper Back + Core",
    "Saturday: Full Body Mobility + Stability",
    "Sunday: Recovery & System Reset"
  ],
  lean_muscle: [
    "Monday: Push (Chest, Shoulders & Triceps)",
    "Tuesday: Pull (Back, Rear Delts & Biceps)",
    "Wednesday: Legs + Core",
    "Thursday: 5 to 10 KM Cardio + Mobility",
    "Friday: Upper Body",
    "Saturday: Athletic Conditioning + Core",
    "Sunday: Recovery & System Reset"
  ],
  fat_burning: ["HIIT Cardio", "Lower Body Conditioning", "5-10 KM Cardio & Complete Rest", "Upper Body Circuit", "Full Body Shred", "HIIT Endurance", "5-10 KM Running or Walking"],
  body_transformation: ["Upper Body Strength", "Lower Body Strength", "5-10 KM Cardio & Complete Rest", "Full Body Hypertrophy", "HIIT Cardio", "Core + Conditioning", "Recovery"],
  athletic_performance: ["Plyometrics & Speed", "Lower Body Power", "5-10 KM Cardio & Complete Rest", "Upper Body Power", "Agility + Core", "Endurance Running", "Recovery"],
  strength_challenge: ["Squats & Legs", "Bench Press & Chest", "5-10 KM Cardio & Complete Rest", "Deadlifts & Back", "Overhead Press & Shoulders", "Heavy Bracing Core", "Recovery"],
  home_fitness: ["Bodyweight Full Body", "Core & Mobility", "5-10 KM Cardio & Complete Rest", "Bodyweight Upper Body", "Bodyweight Lower Body", "Home Conditioning", "Recovery"],
  six_pack_core: ["Upper Abs + Obliques", "Lower Abs + Deep Core", "5-10 KM Cardio & Complete Rest", "Planks & Isometrics", "Rotational Core Strength", "Full Core Circuit", "Recovery"]
};

// 2. Types for challenge persistence state
interface ChallengeOnboarding {
  age: number;
  gender: string;
  height: number;
  currentWeight: number;
  goalWeight: number;
  fitnessGoal: string;
  fitnessLevel: "Beginner" | "Intermediate" | "Advanced";
  gymOrHome: "Gym" | "Home";
  availableEquipment: string;
  trainingDays: number;
  preferredWorkoutTime: string;
  injuries: string;
  medicalRestrictions: string;
}

interface CompletedWorkoutLog {
  dayNum: number;
  date: string;
  durationMinutes: number;
  caloriesBurned: number;
}

interface MeasurementLog {
  date: string;
  weight: number;
  bodyFat?: number;
  chest?: number;
  waist?: number;
  hip?: number;
  arm?: number;
  leg?: number;
}

interface PRLog {
  id: string;
  exerciseName: string;
  weight: number;
  reps: number;
  date: string;
}

interface Premium90DayState {
  userId: string;
  challengeId: string;
  currentDay: number;
  onboarding: ChallengeOnboarding;
  completedDays: number[]; // e.g., [1, 2, 3]
  workoutHistory: CompletedWorkoutLog[];
  bodyMeasurements: MeasurementLog[];
  personalRecords: PRLog[];
  streaks: {
    currentStreak: number;
    longestStreak: number;
    lastCompletedDate?: string;
  };
  achievements: string[]; // unlocked badge ids
  notificationsSettings: {
    workoutTime: boolean;
    hydration: boolean;
    recovery: boolean;
    stretching: boolean;
    restDay: boolean;
    weeklyProgress: boolean;
    monthlyReport: boolean;
  };
  updatedAt: string;
  assignedCoach?: string;
}

export default function Premium90DayChallenge({ initialChallengeId }: { initialChallengeId?: string } = {}) {
  const { 
    user, 
    exercises, 
    allChallenges, 
    theme, 
    allSystemUsers, 
    setView,
    recordProgramStopPoint,
    markProgramWorkoutComplete
  } = useApp();
  const isPremiumUser = user?.subscriptionStatus === "premium" || user?.role === "admin";
  const effectiveChallenges = allChallenges && allChallenges.length > 0 ? allChallenges : PREMIUM_CHALLENGES;
  const { programs: catalogPrograms } = useProgramCatalog(false);
  const heroCatalogEntry = catalogPrograms.find(
    (p) => p.id === (initialChallengeId === "posture_vitality" ? "lifestyle_academy" : "immortal_90")
  );

  const [activeSubTab, setActiveSubTab] = useState<"workout" | "analytics" | "badges" | "measurements" | "certificate">("workout");
  const [isWorkoutExecutionMode, setIsWorkoutExecutionMode] = useState(false);
  const [activeExerciseIndex, setActiveExerciseIndex] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(`fit_p90_ex_idx_${user?.uid || "guest"}`);
      const parsed = saved ? parseInt(saved, 10) : NaN;
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    } catch {
      return 0;
    }
  });
  const hasAutoLedRef = useRef<boolean>(false);
  const [scheduleOverridesVersion, setScheduleOverridesVersion] = useState(0);

  useEffect(() => {
    const handleOverridesChanged = () => {
      setScheduleOverridesVersion(v => v + 1);
    };
    const unsub = subscribeScheduleOverrides(() => {
      setScheduleOverridesVersion(v => v + 1);
    });
    window.addEventListener("fit_schedule_overrides_updated", handleOverridesChanged);
    window.addEventListener("fit_program_schedule_overrides_updated", handleOverridesChanged);
    return () => {
      unsub();
      window.removeEventListener("fit_schedule_overrides_updated", handleOverridesChanged);
      window.removeEventListener("fit_program_schedule_overrides_updated", handleOverridesChanged);
    };
  }, []);


  // Keep scroll position on activeSubTab change

  const [loadingDb, setLoadingDb] = useState(Boolean(user && isPremiumUser));
  const [dbState, setDbState] = useState<Premium90DayState | null>(null);
  const [celebrationModalData, setCelebrationModalData] = useState<{
    isOpen: boolean;
    completedDay: number;
    totalDays: number;
    streakCount: number;
    caloriesBurned: number;
    exercisesCount: number;
  } | null>(null);

  // Admin Coach Assignment State
  const [selectedAdminUserUid, setSelectedAdminUserUid] = useState<string>("");
  const [adminCoachName, setAdminCoachName] = useState<string>("");
  const [adminCustomCoachName, setAdminCustomCoachName] = useState<string>("");
  const [adminStatusMessage, setAdminStatusMessage] = useState<string>("");
  const [adminLoading, setAdminLoading] = useState<boolean>(false);
  const [showSwitchChallengeModal, setShowSwitchChallengeModal] = useState<boolean>(false);
  const [premiumNotice, setPremiumNotice] = useState<string | null>(null);

  // Local storage fallback helper functions for robust offline / quota-limited access
  const getLocalChallengeKey = (uid: string) => `premium_90_day_challenge_${uid}`;

  const handleSwitchChallenge = async (newChallengeId: string) => {
    if (!user || !dbState) return;
    const updated: Premium90DayState = {
      ...dbState,
      challengeId: newChallengeId,
      updatedAt: new Date().toISOString()
    };
    setDbState(updated);
    await saveChallengeData(user.uid, updated);
    setShowSwitchChallengeModal(false);
  };

  useEffect(() => {
    if (initialChallengeId && dbState && dbState.challengeId !== initialChallengeId) {
      handleSwitchChallenge(initialChallengeId);
    }
  }, [initialChallengeId, dbState?.challengeId]);

  const loadChallengeData = async (uid: string): Promise<Premium90DayState | null> => {
    if (!uid || typeof uid !== "string" || !uid.trim()) return null;
    try {
      const authUid = await waitForVerifiedFirebaseUid(uid);
      if (authUid) {
        const docRef = doc(db, "user_premium_challenges", authUid);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data() as Premium90DayState;
          if (!data.challengeId) {
            data.challengeId = initialChallengeId || "immortal_90";
          }
          localStorage.setItem(getLocalChallengeKey(uid), JSON.stringify(data));
          return data;
        }
      }
    } catch (err) {
      console.warn("Firestore read failed, falling back to localStorage:", err);
    }
    const cached = localStorage.getItem(getLocalChallengeKey(uid));
    if (cached) {
      try {
        const data = JSON.parse(cached);
        if (!data.challengeId) {
          data.challengeId = initialChallengeId || "immortal_90";
        }
        return data;
      } catch (e) {
        console.error("Local storage parse error:", e);
      }
    }
    return null;
  };

  const saveChallengeData = async (uid: string, data: Premium90DayState): Promise<boolean> => {
    if (!uid || typeof uid !== "string" || !uid.trim()) return false;
    localStorage.setItem(getLocalChallengeKey(uid), JSON.stringify(data));
    const authUid = getVerifiedFirebaseUid(uid);
    if (!authUid) return true;
    try {
      const docRef = doc(db, "user_premium_challenges", authUid);
      await safeFirestoreSetDoc(docRef, cleanFirestoreData(data), { merge: true });
      return true;
    } catch (err) {
      console.warn("Firestore write failed, saved to localStorage fallback successfully:", err);
      return false;
    }
  };

  const handleAdminAssignCoach = async () => {
    if (!selectedAdminUserUid) {
      setAdminStatusMessage("Please select a user first.");
      return;
    }
    const finalCoachName = adminCoachName === "Custom" ? adminCustomCoachName.trim() : adminCoachName;
    if (!finalCoachName) {
      setAdminStatusMessage("Please enter or select a coach name.");
      return;
    }

    setAdminLoading(true);
    setAdminStatusMessage("");

    try {
      const existingData = await loadChallengeData(selectedAdminUserUid);
      
      let updatedData: any;
      if (existingData) {
        updatedData = {
          ...existingData,
          assignedCoach: finalCoachName,
          updatedAt: new Date().toISOString()
        };
      } else {
        // Create initial skeleton for the user who hasn't enrolled yet
        updatedData = {
          userId: selectedAdminUserUid,
          assignedCoach: finalCoachName,
          currentDay: 1,
          completedDays: [],
          workoutHistory: [],
          bodyMeasurements: [],
          personalRecords: [],
          streaks: { currentStreak: 0, longestStreak: 0 },
          achievements: [],
          notificationsSettings: {
            workoutTime: true,
            hydration: true,
            recovery: true,
            stretching: true,
            restDay: true,
            weeklyProgress: true,
            monthlyReport: true
          },
          updatedAt: new Date().toISOString()
        };
      }

      await saveChallengeData(selectedAdminUserUid, updatedData);
      
      // If the admin assigned the coach to themselves, update local state immediately
      if (selectedAdminUserUid === user?.uid) {
        setDbState(updatedData);
      }

      setAdminStatusMessage(`Successfully assigned ${finalCoachName} to user!`);
      setAdminCustomCoachName("");
    } catch (err) {
      console.error("Error assigning coach:", err);
      setAdminStatusMessage("Error assigning coach: " + (err instanceof Error ? err.message : String(err)));
    } finally {
      setAdminLoading(false);
    }
  };

  // Onboarding Form State (populated strictly from real user profile — no hardcoded fake biometrics)
  const [onboardingForm, setOnboardingForm] = useState<ChallengeOnboarding>({
    age: Number((user as any)?.age) || 0,
    gender: (user as any)?.gender || "",
    height: Number((user as any)?.height) || 0,
    currentWeight: Number((user as any)?.weight) || 0,
    goalWeight: Number((user as any)?.targetWeight || (user as any)?.goalWeight) || 0,
    fitnessGoal: (user as any)?.goal || "",
    fitnessLevel: (user as any)?.fitnessLevel || "Beginner",
    gymOrHome: (user as any)?.workoutLocation || "Gym",
    availableEquipment: "",
    trainingDays: Number((user as any)?.workoutDaysPerWeek) || 0,
    preferredWorkoutTime: "",
    injuries: "",
    medicalRestrictions: ""
  });

  // Log Form states
  const [logWeight, setLogWeight] = useState<string>("");
  const [logBodyFat, setLogBodyFat] = useState<string>("");
  const [logChest, setLogChest] = useState<string>("");
  const [logWaist, setLogWaist] = useState<string>("");
  const [logHip, setLogHip] = useState<string>("");
  const [logArm, setLogArm] = useState<string>("");
  const [logLeg, setLogLeg] = useState<string>("");

  // PR Form States
  const [prExercise, setPrExercise] = useState<string>("");
  const [prWeight, setPrWeight] = useState<string>("");
  const [prReps, setPrReps] = useState<string>("");

  // Certificate Sharing
  const [certificateShared, setCertificateShared] = useState(false);

  // Track Selector for multi-gender programs/challenges (e.g. Posture Correction)
  const [selectedTrack, setSelectedTrack] = useState<"Men" | "Women">(() => (
    String((user as any)?.gender || "").toLowerCase() === "female" ? "Women" : "Men"
  ));

  // Load state from Firestore
  useEffect(() => {
    if (!user || !isPremiumUser) return;
    loadProgress();
  }, [user, isPremiumUser]);

  const loadProgress = async () => {
    if (!user) return;
    setLoadingDb(true);
    try {
      const data = await loadChallengeData(user.uid);
      if (data && data.onboarding) {
        setDbState(data);
      } else {
        const isCompletedLocally = localStorage.getItem(`fit_onboarding_completed_${user.uid}`) === "true";
        const isUserAdmin = Boolean(user.role === "admin" || (user.email && isEmailAdmin(user.email)));
        const hasStats = Boolean(Number(user.age) > 0 && Number(user.height) > 0 && Number(user.weight) > 0);
        if (user.onboardingCompleted === true || hasStats || isCompletedLocally || isUserAdmin) {
          const resolvedTier = resolveAthleteTier(user, data);
          const tierLabel = resolvedTier === "advanced" ? "Advanced" : resolvedTier === "intermediate" ? "Intermediate" : "Beginner";
          const derivedOnboarding: ChallengeOnboarding = {
            ...onboardingForm,
            age: Number((user as any).age) || onboardingForm.age,
            gender: (user as any).gender || onboardingForm.gender,
            height: Number((user as any).height) || onboardingForm.height,
            currentWeight: Number((user as any).weight) || onboardingForm.currentWeight,
            fitnessLevel: tierLabel,
          };
          const autoEnrolled: Premium90DayState = {
            userId: user.uid,
            challengeId: data?.challengeId || initialChallengeId || "immortal_90",
            currentDay: data?.currentDay || 1,
            onboarding: derivedOnboarding,
            completedDays: data?.completedDays || [],
            workoutHistory: data?.workoutHistory || [],
            bodyMeasurements: data?.bodyMeasurements || (
              derivedOnboarding.currentWeight > 0
                ? [{ date: getLocalDateKey(Date.now(), user?.timeZone), weight: derivedOnboarding.currentWeight }]
                : []
            ),
            personalRecords: data?.personalRecords || [],
            streaks: data?.streaks || { currentStreak: 0, longestStreak: 0 },
            achievements: data?.achievements || [],
            notificationsSettings: data?.notificationsSettings || {
              workoutTime: true,
              hydration: true,
              recovery: true,
              stretching: true,
              restDay: true,
              weeklyProgress: true,
              monthlyReport: true
            },
            updatedAt: new Date().toISOString(),
            assignedCoach: data?.assignedCoach || ""
          };
          setDbState(autoEnrolled);
          saveChallengeData(user.uid, autoEnrolled).catch(() => {});
        } else {
          setDbState(data);
        }
      }
    } catch (error) {
      console.error("Error loading premium 90 progress:", error);
    } finally {
      setLoadingDb(false);
    }
  };

  const handleEnroll = async (challengeId: string) => {
    if (!user) return;
    setLoadingDb(true);
    
    const preassignedCoach = dbState?.assignedCoach || "";
    
    const initialProgress: Premium90DayState = {
      userId: user.uid,
      challengeId,
      currentDay: 1,
      onboarding: onboardingForm,
      completedDays: [],
      workoutHistory: [],
      bodyMeasurements: onboardingForm.currentWeight > 0
        ? [
            {
              date: getLocalDateKey(Date.now(), user?.timeZone),
              weight: onboardingForm.currentWeight
            }
          ]
        : [],
      personalRecords: [],
      streaks: {
        currentStreak: 0,
        longestStreak: 0
      },
      achievements: [],
      notificationsSettings: {
        workoutTime: true,
        hydration: true,
        recovery: true,
        stretching: true,
        restDay: true,
        weeklyProgress: true,
        monthlyReport: true
      },
      updatedAt: new Date().toISOString(),
      assignedCoach: preassignedCoach
    };

    try {
      await saveChallengeData(user.uid, initialProgress);
      setDbState(initialProgress);
      setActiveSubTab("workout");
      scrollToGifPlayer("p90-gif-player-stage");
    } catch (err) {
      console.error("Error enrolling in premium 90 day challenge:", err);
    } finally {
      setLoadingDb(false);
    }
  };

  // 3. Daily Workout Generator Logic
  const getDailyWorkoutDetail = (dayNum: number, challengeId: string, explicitTrack?: string) => {
    const weekNum = Math.ceil(dayNum / 7);
    const dayOfWeekIdx = (dayNum - 1) % 7;
    const isRecoveryDay = dayOfWeekIdx === 6; // Sunday/7th day is Recovery

    let phase = "Foundation Phase";
    let phaseDesc = "Establish structural endurance, target base neuromuscular patterns, and prepare connective tissues.";
    let setsMultiplier = 3;
    let repScheme = "12-15 repetitions";
    let restTime = "60 seconds";
    let intensityLabel = "Moderate (65% of max)";

    if (weekNum >= 5 && weekNum <= 8) {
      phase = "Progressive Overload Phase";
      phaseDesc = "Saturate mechanical tension, scale load coefficients, and stimulate maximum fiber recruitment.";
      setsMultiplier = 4;
      repScheme = "8-12 repetitions";
      restTime = "90 seconds";
      intensityLabel = "High (75-80% of max)";
    } else if (weekNum >= 9 && weekNum <= 12) {
      phase = "Peak Performance Phase";
      phaseDesc = "Neuro-peak training. High velocity force, advanced supersets, and maximal systemic output.";
      setsMultiplier = 4;
      repScheme = "6-8 repetitions";
      restTime = "120-180 seconds";
      intensityLabel = "Peak Intensity (85-90% of max)";
    } else if (weekNum === 13) {
      phase = "Championship Overload & Peak";
      phaseDesc = "Unlocking pure athletic potential. Ultimate testing, high volume deloading, and final body composition peak.";
      setsMultiplier = 5;
      repScheme = "5-6 repetitions";
      restTime = "180 seconds";
      intensityLabel = "Absolute Maximum Effort (90-95%)";
    }

    const normChallenge = normalizeProgramId(challengeId || "immortal_90");
    const trackToUse =
      normChallenge === "women_confidence"
        ? "women"
        : normChallenge === "immortal_90"
        ? "men"
        : (explicitTrack || selectedTrack.toLowerCase());

    // Check if an admin override exists for this challenge & track
    const allOverrides = getScheduleOverrides();
    const pOverrides = resolveProgramOverridesObject(allOverrides, challengeId, trackToUse, dayNum);
    const hasProgramOverride = Boolean(pOverrides && (pOverrides[String(dayNum)] || pOverrides[`cycle_${((dayNum - 1) % 7) + 1}`]));

    // Delegate directly to the authoritative Admin Dashboard Challenge Engine for ALL programs
    const progToQuery = challengeId || "immortal_90";
    const athleteLevel = resolveAthleteTier(user, dbState);
    const enginePlan = getWorkoutForProgramAndDay(progToQuery, dayNum, undefined, {
      fitnessLevel: athleteLevel,
      gender: (user as any)?.gender,
      track: trackToUse
    });
    const isCardioDay = !!enginePlan.meta.isCardioOnly;

    const exercisesWithDetails = (enginePlan.exercises || []).map((ex, idx) => {
      const isCardio = isCardioDay || ex.muscleGroup?.includes("Cardio") || ex.category?.includes("Cardio") || ex.category?.includes("Running") || ex.category?.includes("Walking");
      const calBurn = isCardio ? 460 : Math.round(setsMultiplier * 75);

      const eqStr = Array.isArray(ex.equipment) ? ex.equipment.join(" ").toLowerCase() : String(ex.equipment || "").toLowerCase();
      let weightRec = "Moderate Load";
      if (eqStr.includes("bodyweight") || eqStr.includes("shoes")) {
        weightRec = "Bodyweight load";
      } else if (eqStr.includes("barbell")) {
        weightRec = "65%-80% of 1RM";
      } else if (eqStr.includes("machine") || eqStr.includes("cable")) {
        weightRec = "Standard machine stack";
      } else if (eqStr.includes("dumbbell")) {
        weightRec = "Moderate Dumbbells";
      }

      const mediaUrl = (ex as any).customMediaUrl !== undefined ? (ex as any).customMediaUrl : (ex.gifUrl !== undefined ? ex.gifUrl : "");

      return {
        id: ex.id || `${progToQuery}_d${dayNum}_ex_${idx + 1}`,
        exerciseId: (ex as any).exerciseId || ex.id,
        name: ex.exerciseName || (ex as any).name,
        category: ex.category,
        muscleGroups: ex.muscleGroup,
        gifUrl: mediaUrl,
        customMediaUrl: mediaUrl,
        equipment: Array.isArray(ex.equipment) ? ex.equipment : (ex.equipment ? [ex.equipment] : ["Bodyweight"]),
        sets: isCardio ? 1 : (ex.sets || setsMultiplier),
        reps: ex.reps || repScheme,
        weight: weightRec,
        rest: isCardio ? "Full Rest Post-Cardio" : (ex.restTime || restTime),
        calories: calBurn,
        instruction: ex.instructions?.[0] || "Execute with strict posture, full range of motion, and controlled tempo.",
        formInstructions: sanitizeFormInstructions((ex as any).formInstructions),
        mistake: ex.coachingCues?.[0] || "Avoid relying on momentum; maintain muscular control.",
        safety: "Keep core braced. Maintain neutral spine and joint alignment throughout."
      };
    });

    const hasConfiguredDrills = hasProgramOverride || exercisesWithDetails.length > 0;
    const isRestDayFlag = !!enginePlan.meta.isRestDay;

    return {
      dayNum,
      weekNum,
      phase,
      phaseDesc: isCardioDay 
        ? "5 to 10 KM Aerobic Engine & Total Muscular Rest. Strict protocol: No weight training or resistance drills today. After cardio, take complete rest."
        : phaseDesc,
      focus: enginePlan.meta.category || enginePlan.meta.title,
      isRecoveryDay: isCardioDay || isRestDayFlag,
      isRestDay: isRestDayFlag,
      isCardioDay,
      hasConfiguredDrills,
      restTime: isCardioDay ? "Full Rest Post-Cardio" : restTime,
      intensityLabel: isCardioDay ? "Aerobic Zone 2 (Conversational Pace)" : intensityLabel,
      exercises: exercisesWithDetails,
      estTime: isCardioDay ? 55 : (isRestDayFlag ? 25 : 75),
      estCalories: enginePlan.meta.estimatedCalories || 520,
      warmUp: hasConfiguredDrills ? [] : (isCardioDay ? [
        { name: "Ankle, Hip & Knee Joint Mobilizations", duration: "3 Mins", desc: "Dynamic joint lubrication before 5-10 KM cardio." },
        { name: "Light Aerobic Walking Warm-Up", duration: "3 Mins", desc: "Gradual elevation of heart rate and core temperature." }
      ] : [
        { name: "Dynamic Warm-up Jumps", duration: "3 Mins", desc: "Light impact baseline dynamic hopping." },
        { name: "Dynamic Rotational Swings", duration: "3 Mins", desc: "Full range axial mobility pivots." },
        { name: "Target Joint Articulations", duration: "4 Mins", desc: "Lubricate target joints specifically for today's muscle groups." }
      ]),
      coolDown: hasConfiguredDrills ? [] : (isCardioDay ? [
        { name: "Deep Diaphragmatic Box Breathing", duration: "4 Mins", desc: "Lower heart rate and initiate parasympathetic nervous recovery." },
        { name: "Complete Post-Cardio Rest & Rehydration", duration: "Full Rest", desc: "Rest muscles completely; zero weight training." }
      ] : [
        { name: "Systemic Decompression Breathing", duration: "4 Mins", desc: "Deep diaphragmatic nasal inhalation cycles." },
        { name: "Target Muscle Static Lengthening", duration: "4 Mins", desc: "Release tension in worked muscle groups." }
      ])
    };
  };

  // Land on the Challenge Overview page on open unless explicitly resuming straight to the GIF player
  useEffect(() => {
    if (hasAutoLedRef.current) return;
    if (!isPremiumUser || loadingDb || !dbState?.onboarding) return;
    hasAutoLedRef.current = true;
    setActiveSubTab("workout");
    let shouldFocusPlayer = false;
    try {
      shouldFocusPlayer = window.sessionStorage.getItem("afh_focus_gif_player") === "1";
      window.sessionStorage.removeItem("afh_focus_gif_player");
    } catch {}
    if (shouldFocusPlayer) {
      scrollToGifPlayer("p90-gif-player-stage");
    }
  }, [isPremiumUser, loadingDb, dbState?.onboarding]);

  // Sync stop point to central AppContext whenever currentDay, challengeId, or exercise index updates
  useEffect(() => {
    try {
      localStorage.setItem(`fit_p90_ex_idx_${user?.uid || "guest"}`, String(activeExerciseIndex));
    } catch {}
    if (dbState && recordProgramStopPoint) {
      const workoutDetail = getDailyWorkoutDetail(dbState.currentDay, dbState.challengeId);
      const challengeInfo = effectiveChallenges.find(c => c.id === dbState.challengeId);
      recordProgramStopPoint(
        "90_day_immortal",
        `Day ${dbState.currentDay}: ${workoutDetail.focus}`,
        `90day-d${dbState.currentDay}`,
        dbState.currentDay,
        workoutDetail.weekNum,
        {
          challengeId: dbState.challengeId,
          challengeTitle: challengeInfo?.title || "90 Day Immortal Challenge",
          completedDaysCount: dbState.completedDays.length,
          currentWorkoutIndex: activeExerciseIndex
        }
      );
    }
  }, [dbState?.currentDay, dbState?.challengeId, dbState?.completedDays?.length, activeExerciseIndex]);

  // Mark Today's Workout completed
  const handleCompleteWorkout = async (skipCelebrationModal = false) => {
    if (!dbState || !user) return;
    const currentDay = dbState.currentDay;
    const completedWorkout = getDailyWorkoutDetail(currentDay, dbState.challengeId);

    // Save logs
    const todayStr = getLocalDateKey(Date.now(), user?.timeZone);
    const newHistoryLog: CompletedWorkoutLog = {
      dayNum: currentDay,
      date: todayStr,
      durationMinutes: completedWorkout.estTime,
      caloriesBurned: completedWorkout.estCalories
    };

    const nextCompletedDays = [...dbState.completedDays];
    if (!nextCompletedDays.includes(currentDay)) {
      nextCompletedDays.push(currentDay);
    }

    // Calculate streaks using user's real local timezone date key
    let newStreak = dbState.streaks.currentStreak;
    const lastDate = dbState.streaks.lastCompletedDate;

    if (!lastDate) {
      newStreak = 1;
    } else {
      const yesterdayStr = addDaysToLocalDateKey(todayStr, -1);

      if (lastDate === yesterdayStr) {
        newStreak += 1;
      } else if (lastDate !== todayStr) {
        newStreak = 1; // broken streak
      }
    }

    const newLongestStreak = Math.max(dbState.streaks.longestStreak, newStreak);

    // Badges / Achievements check
    const newAchievements = [...dbState.achievements];
    const totalDone = nextCompletedDays.length;

    const badgeThresholds = [
      { id: "streak_7", limit: 7, name: "7 Day Warrior" },
      { id: "streak_14", limit: 14, name: "14 Day Gladiator" },
      { id: "streak_30", limit: 30, name: "30 Day Centurion" },
      { id: "streak_45", limit: 45, name: "45 Day Elite Force" },
      { id: "streak_60", limit: 60, name: "60 Day Iron Fortress" },
      { id: "streak_75", limit: 75, name: "75 Day Titan Overlord" },
      { id: "streak_90", limit: 90, name: "90 Day Immortal Champion" }
    ];

    if (totalDone === 1 && !newAchievements.includes("first_workout")) {
      newAchievements.push("first_workout");
    }
    badgeThresholds.forEach(badge => {
      if (totalDone >= badge.limit && !newAchievements.includes(badge.id)) {
        newAchievements.push(badge.id);
      }
    });

    const isChallengeFinished = totalDone >= 90;
    if (isChallengeFinished && !newAchievements.includes("challenge_champion")) {
      newAchievements.push("challenge_champion");
    }

    const updatedState: Premium90DayState = {
      ...dbState,
      completedDays: nextCompletedDays,
      workoutHistory: [...dbState.workoutHistory, newHistoryLog],
      currentDay: Math.min(90, currentDay + 1), // unlocks next day, cap at 90
      streaks: {
        currentStreak: newStreak,
        longestStreak: newLongestStreak,
        lastCompletedDate: todayStr
      },
      achievements: newAchievements,
      updatedAt: new Date().toISOString()
    };

    setLoadingDb(true);
    try {
      await saveChallengeData(user.uid, updatedState);
      setDbState(updatedState);
      const nextDayUnclocked = Math.min(90, currentDay + 1);
      setBrowsingDay(nextDayUnclocked);
      if (markProgramWorkoutComplete) {
        markProgramWorkoutComplete(
          "90_day_immortal",
          `90day-d${currentDay}`,
          currentDay,
          currentDay,
          Math.ceil(currentDay / 7)
        );
      }

      // Record local-midnight cooldown locally + on server (tamper-resistant)
      recordDailyWorkoutCompletion("90_day_immortal", currentDay, user?.timeZone);
      if (dbState?.challengeId) {
        recordDailyWorkoutCompletion(dbState.challengeId, currentDay, user?.timeZone);
      }
      recordDailyWorkoutCompletionAsync({
        programId: "90_day_immortal",
        completedDay: currentDay,
        caloriesBurned: completedWorkout.estCalories || 360,
        durationMinutes: completedWorkout.estTime || 45,
        userEmail: user?.email || undefined,
        timeZone: user?.timeZone
      }).catch(() => {});
      recordCompletedDay({
        caloriesBurned: completedWorkout.estCalories || 360,
        durationMinutes: completedWorkout.estTime || 45,
        dayNumber: currentDay
      }).catch(() => {});

      // Only open WorkoutCelebrationModal for non-player completions (avoid double congrats pop-up)
      if (!skipCelebrationModal) {
        setCelebrationModalData({
          isOpen: true,
          completedDay: currentDay,
          totalDays: 90,
          streakCount: newStreak,
          caloriesBurned: completedWorkout.estCalories || 360,
          exercisesCount: completedWorkout.exercises?.length || 8
        });
      }
    } catch (err) {
      console.error("Error logging workout completion:", err);
    } finally {
      setLoadingDb(false);
    }
  };

  // Add Progress Measurements
  const handleAddMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dbState || !user) return;

    const numWeight = parseFloat(logWeight);
    if (isNaN(numWeight)) return;

    const newLog: MeasurementLog = {
      date: getLocalDateKey(Date.now(), user?.timeZone),
      weight: numWeight,
      bodyFat: logBodyFat ? parseFloat(logBodyFat) : undefined,
      chest: logChest ? parseFloat(logChest) : undefined,
      waist: logWaist ? parseFloat(logWaist) : undefined,
      hip: logHip ? parseFloat(logHip) : undefined,
      arm: logArm ? parseFloat(logArm) : undefined,
      leg: logLeg ? parseFloat(logLeg) : undefined
    };

    // Check for "personal_records" badge if they logged strength improvements
    const newAchievements = [...dbState.achievements];
    if (!newAchievements.includes("personal_records")) {
      newAchievements.push("personal_records");
    }

    const updatedState: Premium90DayState = {
      ...dbState,
      achievements: newAchievements,
      bodyMeasurements: [...dbState.bodyMeasurements, newLog],
      updatedAt: new Date().toISOString()
    };

    setLoadingDb(true);
    try {
      await saveChallengeData(user.uid, updatedState);
      setDbState(updatedState);
      // Reset
      setLogWeight("");
      setLogBodyFat("");
      setLogChest("");
      setLogWaist("");
      setLogHip("");
      setLogArm("");
      setLogLeg("");
    } catch (err) {
      console.error("Error adding body measurement:", err);
    } finally {
      setLoadingDb(false);
    }
  };

  // Add Personal Record
  const handleAddPR = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dbState || !user || !prExercise || !prWeight || !prReps) return;

    const newPR: PRLog = {
      id: Math.random().toString(36).substring(7),
      exerciseName: prExercise,
      weight: parseFloat(prWeight),
      reps: parseInt(prReps),
      date: getLocalDateKey(Date.now(), user?.timeZone)
    };

    const updatedState: Premium90DayState = {
      ...dbState,
      personalRecords: [...dbState.personalRecords, newPR],
      updatedAt: new Date().toISOString()
    };

    setLoadingDb(true);
    try {
      await saveChallengeData(user.uid, updatedState);
      setDbState(updatedState);
      setPrExercise("");
      setPrWeight("");
      setPrReps("");
    } catch (err) {
      console.error("Error adding PR:", err);
    } finally {
      setLoadingDb(false);
    }
  };

  // Share certificate
  const shareCertificate = () => {
    setCertificateShared(true);
    setTimeout(() => setCertificateShared(false), 3000);
  };

  // Clean formatted date helper
  const formatDate = (iso: string) => {
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  };

  // Cadence browsing and preview states
  const [browsingDay, setBrowsingDay] = useState<number | null>(null);
  const [previewDay, setPreviewDay] = useState<number>(1);
  const [selectedWeek, setSelectedWeek] = useState<number>(1);
  const [previewModeUnlocked, setPreviewModeUnlocked] = useState(false);

  const activeDisplayDay = browsingDay ?? (dbState?.currentDay || 1);
  const isViewingToday = !browsingDay || browsingDay === dbState?.currentDay;

  // Active workout object calculations (re-evaluates automatically on admin schedule override edits)
  const currentChallengeKey = initialChallengeId || dbState?.challengeId || "immortal_90";
  const normCurrentChallengeKey = normalizeProgramId(currentChallengeKey);
  const catalogMetaForCurrent = CORE_PROGRAM_CATALOG.find((c) => c.id === normCurrentChallengeKey);
  const realTotalDays = catalogMetaForCurrent?.totalDays || 90;
  const isMultiTrackChallenge = normCurrentChallengeKey !== "immortal_90" && normCurrentChallengeKey !== "women_confidence";
  const resolvedTierDep = resolveAthleteTier(user, dbState);

  const [customizerOpenTrigger, setCustomizerOpenTrigger] = useState(0);
  const {
    resolvedSchedule,
    memberState,
    isDayCompleted,
    completedExerciseIdSet,
    savingPreferences,
    hasConfiguredSchedule,
    currentDateKey,
    saveWeeklySchedulePreferences,
    recordCompletedDay,
    recordCompletedExercise
  } = useUniversalProgramSchedule({
    programId: currentChallengeKey,
    // Drive day number from real enrollment.startDateKey when browsing today (never drift into future dates!)
    dayNumber: browsingDay ?? undefined,
    targetDate: browsingDay ? undefined : undefined,
    track: isMultiTrackChallenge ? selectedTrack.toLowerCase() : (normCurrentChallengeKey === "women_confidence" ? "women" : "men")
  });

  // Compute effective displayed day strictly from real enrollment date when available
  const effectiveTodayDay = React.useMemo(() => {
    if (memberState.enrollment?.startDateKey) {
      return calculateCurrentChallengeDay(
        memberState.enrollment.startDateKey,
        user?.timeZone,
        Date.now(),
        memberState.enrollment.totalDays || realTotalDays
      );
    }
    return resolvedSchedule.dayNumber || 1;
  }, [memberState.enrollment?.startDateKey, memberState.enrollment?.totalDays, user?.timeZone, realTotalDays, resolvedSchedule.dayNumber, currentDateKey]);

  const effectiveDisplayDay = browsingDay ?? effectiveTodayDay;
  const effectiveProgramTotalDays = memberState.enrollment?.totalDays || resolvedSchedule.totalDays || realTotalDays;
  const { cardioDone: combinedCardioDone, markCardioDone: markCombinedCardioDone } =
    useCombinedCardioDone(currentChallengeKey, effectiveDisplayDay);

  const todayWorkoutDetail = React.useMemo(() => {
    return getDailyWorkoutDetail(activeDisplayDay, currentChallengeKey, isMultiTrackChallenge ? selectedTrack.toLowerCase() : undefined);
  }, [currentChallengeKey, activeDisplayDay, scheduleOverridesVersion, resolvedTierDep, selectedTrack, isMultiTrackChallenge]);

  const previewWorkoutDetail = React.useMemo(() => {
    return getDailyWorkoutDetail(previewDay, currentChallengeKey, isMultiTrackChallenge ? selectedTrack.toLowerCase() : undefined);
  }, [previewDay, scheduleOverridesVersion, currentChallengeKey, resolvedTierDep, selectedTrack, isMultiTrackChallenge]);

  // User Exercise Swapper State (when users lack equipment or want an alternative from the same category)
  const [swappingExerciseItem, setSwappingExerciseItem] = useState<{ exercise: any; index: number } | null>(null);
  const [userSwappedExercises, setUserSwappedExercises] = useState<Record<string, any>>(() => {
    try {
      const saved = localStorage.getItem("fit_premium_user_swaps");
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });

  const handleSwapExercise = (newEx: Exercise) => {
    if (!swappingExerciseItem) return;
    const { index } = swappingExerciseItem;
    const key = `${activeDisplayDay}_${index}`;
    const current = todayWorkoutDetail.exercises[index] || swappingExerciseItem.exercise;
    const updated = {
      ...current,
      id: newEx.id,
      name: newEx.name,
      category: newEx.category,
      muscleGroups: newEx.muscleGroups,
      gifUrl: newEx.gifUrl,
      customMediaUrl: newEx.customMediaUrl || newEx.gifUrl,
      instruction: newEx.instructions?.[0] || current?.instruction || "Execute with strict posture and control.",
      mistake: newEx.commonMistakes?.[0] || current?.mistake || "Avoid rushing reps; maintain constant muscular tension.",
      safety: newEx.safetyTips?.[0] || current?.safety || "Keep joints aligned and core braced throughout."
    };

    const nextSwaps = {
      ...userSwappedExercises,
      [key]: updated
    };
    setUserSwappedExercises(nextSwaps);
    try {
      localStorage.setItem("fit_premium_user_swaps", JSON.stringify(nextSwaps));
    } catch (e) {}
    setSwappingExerciseItem(null);
  };

  // Switch current active day for athlete
  const handleSetCurrentDay = async (targetDay: number) => {
    if (!dbState || !user) return;
    const updatedState: Premium90DayState = {
      ...dbState,
      currentDay: targetDay
    };
    setLoadingDb(true);
    try {
      await saveChallengeData(user.uid, updatedState);
      setDbState(updatedState);
      setBrowsingDay(null);
    } catch (err) {
      console.error("Error setting current day:", err);
    } finally {
      setLoadingDb(false);
    }
  };

  // Calculations for total progress metrics
  const totalCompletedCount = dbState?.completedDays?.length || 0;
  const overallProgressPercentage = effectiveProgramTotalDays > 0
    ? Math.round((totalCompletedCount / effectiveProgramTotalDays) * 100)
    : 0;
  const totalCaloriesBurned = dbState?.workoutHistory?.reduce((acc, curr) => acc + curr.caloriesBurned, 0) || 0;
  const totalMinutesTrained = dbState?.workoutHistory?.reduce((acc, curr) => acc + curr.durationMinutes, 0) || 0;
  const activeChallengeName =
    PREMIUM_CHALLENGES.find(c => c.id === currentChallengeKey)?.title ||
    catalogMetaForCurrent?.name ||
    heroCatalogEntry?.title ||
    "Training Challenge";

  // Recharts formatted data
  const chartData = dbState?.bodyMeasurements?.map(m => ({
    date: m.date,
    weight: m.weight,
    bodyFat: m.bodyFat || 0,
    waist: m.waist || 0
  })) || [];

  return (
    <div id="premium_90_day_root" className="min-h-screen bg-transparent text-white font-sans pb-[calc(var(--nav-h,60px)+28px+env(safe-area-inset-bottom,0px))] overflow-x-hidden">
      <GymPageBackdrop tone="obsidian" />

      {/* 1. Unobstructed Program Hero Banner (hidden for enrolled users so screen stays pure & no-scroll) */}
      {!(isPremiumUser && dbState?.onboarding) && (
      <div className="max-w-5xl mx-auto px-2 sm:px-6 pt-3 sm:pt-6">
        <ProgramHeroBanner
          title={heroCatalogEntry?.title || "Immortal 90-Day Challenge"}
          shortDescription={
            heroCatalogEntry?.shortDescription ||
            "Flagship 90-day hypertrophy, strength and performance challenge."
          }
          heroImageUrl={heroCatalogEntry?.heroImageUrl || "/assets/programs/immortal-90-day.jpg"}
          fallbackImageUrl="/assets/programs/immortal-90-day.jpg"
          duration={heroCatalogEntry?.duration || "90 Days"}
          difficulty={heroCatalogEntry?.difficulty || "All Levels"}
          isPremium={heroCatalogEntry?.isPremium ?? true}
          enrolled={Boolean(dbState?.onboarding)}
          currentDay={dbState?.currentDay || 1}
          progressPercent={overallProgressPercentage}
          onBackToChallenges={() => triggerAppBack()}
          primaryCtaLabel={dbState?.onboarding ? "Start Workout" : undefined}
          onPrimaryCta={() => {
            if (!user) {
              setView("login");
              return;
            }
            if (!isPremiumUser) {
              setView("pricing");
              return;
            }
            if (!dbState || !dbState.onboarding) {
              document.getElementById("p90-onboarding-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
              return;
            }
            setActiveSubTab("workout");
            setIsWorkoutExecutionMode(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      </div>
      )}

      {/* FREE USER EXPERIENCE */}
      {!isPremiumUser && (
        <div className="max-w-5xl mx-auto px-4 mt-12 space-y-12">
          {/* Promotional Locked Info Card */}
          <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-8 shadow-md dark:shadow-2xl text-center relative overflow-hidden">
            <div className="absolute -top-10 -right-10 w-40 h-40 bg-[#E53935]/10 rounded-full blur-2xl" />
            <div className="absolute -bottom-10 -left-10 w-40 h-40 bg-[#D4AF37]/10 rounded-full blur-2xl" />
            <div className="max-w-2xl mx-auto space-y-6 relative z-10">
              <div className="mx-auto h-14 w-14 bg-[#E53935]/15 border border-[#E53935]/30 text-[#E53935] rounded-2xl flex items-center justify-center">
                <Lock className="w-7 h-7" />
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold uppercase tracking-tight text-[#171717] dark:text-white">
                Exclusive Premium Masterclass
              </h2>
              <p className="text-[#555555] dark:text-neutral-300 text-sm leading-relaxed font-medium">
                The fully personalized 90-Day Challenge requires an active <strong className="text-[#9A7B1C] dark:text-[#D4AF37]">AlexFitnessHub Premium Elite Subscription</strong>. Upgrade your account to instantly personalize your splits, activate daily locked lessons, unlock visual progress graphing, and earn your verified Champion's PDF Certificate.
              </p>
              <div className="flex flex-col sm:flex-row gap-4 justify-center pt-2">
                <button 
                  onClick={() => setView("pricing")}
                  className="min-h-[44px] bg-[#E53935] hover:bg-[#C62828] text-white font-black uppercase tracking-wider text-xs px-6 py-3.5 rounded-xl transition-all shadow-md active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                >
                  <Crown className="w-4 h-4 text-[#D4AF37]" />
                  Upgrade to Premium Elite
                </button>
                <a 
                  href="#sample_preview" 
                  className="min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 text-[#171717] dark:text-neutral-200 font-bold uppercase text-xs px-6 py-3.5 rounded-xl transition-all flex items-center justify-center gap-1.5 border border-[#E5E5E5] dark:border-neutral-800"
                >
                  <Eye className="w-4 h-4" />
                  Sample Day 1 Preview
                </a>
              </div>
            </div>
          </div>

          {/* Benefits Grid */}
          <div className="space-y-6 text-center">
            <h3 className="text-xl font-black uppercase tracking-tight text-[#171717] dark:text-white">
              Premium Flagship Blueprints
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 text-left">
              {PREMIUM_CHALLENGES.map((challenge) => (
                <div key={challenge.id} className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl overflow-hidden shadow-md dark:shadow-lg flex flex-col justify-between min-h-[400px] group hover:border-[#E53935]/50 transition-all">
                  <div className="relative h-44 overflow-hidden bg-[var(--surface)] dark:bg-neutral-900">
                    {challenge.image && challenge.image.trim() !== "" ? (
                      <img src={challenge.image} alt={challenge.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" referrerPolicy="no-referrer" />
                    ) : null}
                    <div className="absolute top-3 left-3 bg-[#E53935] text-white font-mono font-black text-[9px] uppercase px-2.5 py-1 rounded-full shadow-md">
                      {challenge.category}
                    </div>
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div className="space-y-2">
                      <h4 className="font-extrabold text-sm sm:text-base text-[#171717] dark:text-white group-hover:text-[#E53935] transition-colors leading-tight">
                        {challenge.title}
                      </h4>
                      <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed font-medium">
                        {challenge.description}
                      </p>
                    </div>
                    <div className="bg-[#F7F7F7] dark:bg-[#18181D] p-3 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 flex items-center gap-3 mt-4">
                      <div className={`h-8 w-8 rounded-lg bg-gradient-to-tr ${challenge.badgeColor} flex items-center justify-center text-white`}>
                        <Award className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[8px] font-black uppercase text-[#9A7B1C] dark:text-[#D4AF37] tracking-wider">Completer Badge</span>
                        <span className="block text-xs font-bold text-[#171717] dark:text-neutral-200 truncate">{challenge.badgeName}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Single Active Day Teaser Preview */}
          <div id="sample_preview" className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-4 sm:p-6 shadow-md dark:shadow-lg text-left space-y-4">
            <div className="border-b border-[#E5E5E5] dark:border-neutral-800 pb-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
              <div>
                <span className="text-[10px] text-[#E53935] font-mono font-black uppercase tracking-widest">
                  Immortal 90-Day Challenge · {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][(previewDay - 1) % 7]}
                </span>
                <h3 className="text-lg sm:text-2xl font-black text-[#171717] dark:text-white uppercase mt-0.5">
                  Day {previewDay}: {previewWorkoutDetail.focus}
                </h3>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setPreviewDay((d) => (d <= 1 ? 7 : d - 1))}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs font-bold text-[#333333] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white cursor-pointer"
                >
                  ← Prev Day
                </button>
                <span className="bg-[#D4AF37]/15 text-[#8A6D12] dark:text-[#F4D06F] font-bold text-xs px-3 py-1.5 rounded-xl border border-[#D4AF37]/30 flex items-center gap-1 tabular-nums">
                  <Crown className="w-3.5 h-3.5" /> Day {previewDay}
                </span>
              </div>
            </div>

            {/* Dynamic Teaser Workout details */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-center">
              <div className="bg-[#F7F7F7] dark:bg-[#18181D] p-4 rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                <span className="text-[10px] text-[#666666] dark:text-neutral-400 uppercase font-mono">Splits Focus</span>
                <p className="text-base font-black text-[#171717] dark:text-white mt-1">{previewWorkoutDetail.focus}</p>
              </div>
              <div className="bg-[#F7F7F7] dark:bg-[#18181D] p-4 rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                <span className="text-[10px] text-[#666666] dark:text-neutral-400 uppercase font-mono">Calories Expected</span>
                <p className="text-base font-black text-[#171717] dark:text-white mt-1">~{previewWorkoutDetail.estCalories} kcal</p>
              </div>
              <div className="bg-[#F7F7F7] dark:bg-[#18181D] p-4 rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                <span className="text-[10px] text-[#666666] dark:text-neutral-400 uppercase font-mono">Time Investment</span>
                <p className="text-base font-black text-[#171717] dark:text-white mt-1">{previewWorkoutDetail.estTime} Minutes</p>
              </div>
            </div>

            {/* Check if preview day is Rest or Cardio Day */}
            {(previewWorkoutDetail.isRestDay || previewWorkoutDetail.focus.toLowerCase().includes("rest") || previewWorkoutDetail.focus.toLowerCase().includes("recovery")) ? (
              <div className="py-2">
                <RestDayCard
                  programId={dbState?.challengeId || currentChallengeKey || "immortal_90"}
                  programName="90-Day Immortal Challenge"
                  dayNumber={previewDay}
                  totalDays={90}
                  isCompleted={dbState?.completedDays?.includes(previewDay)}
                />
              </div>
            ) : (previewWorkoutDetail.isCardioDay || previewWorkoutDetail.focus.toLowerCase().includes("cardio") || previewWorkoutDetail.focus.toLowerCase().includes("running") || previewWorkoutDetail.focus.toLowerCase().includes("walking")) ? (
              <div className="py-2">
                <CardioDayCard
                  programId={dbState?.challengeId || currentChallengeKey || "immortal_90"}
                  programName="90-Day Immortal Challenge"
                  dayNumber={previewDay}
                  totalDays={90}
                  distanceKm={5}
                  isCompleted={dbState?.completedDays?.includes(previewDay)}
                />
              </div>
            ) : (
              <div className="space-y-4">
                <h4 className="font-extrabold text-sm uppercase text-[#555555] dark:text-neutral-400">
                  Day {previewDay} Exercises ({previewWorkoutDetail.exercises.length} Prescribed)
                </h4>
                <div className="divide-y divide-[#E5E5E5] dark:divide-neutral-800">
                  {previewWorkoutDetail.exercises.map((ex, idx) => (
                    <div key={ex.id || idx} className="py-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                      <div>
                        <h5 className="font-bold text-[#171717] dark:text-white text-sm">{ex.name}</h5>
                        <p className="text-xs text-[#555555] dark:text-neutral-400">{ex.instruction}</p>
                      </div>
                      <div className="flex flex-wrap gap-2 text-[10px] font-bold font-mono shrink-0">
                        <span className="bg-[#E53935]/10 dark:bg-[#E53935]/15 text-[#C62828] dark:text-[#FF8A80] px-2 py-0.5 rounded border border-[#E53935]/30">
                          {typeof ex.sets === "number" ? `${ex.sets} Sets` : ex.sets}
                        </span>
                        <span className="bg-[#D4AF37]/15 text-[#8A6D12] dark:text-[#F4D06F] px-2 py-0.5 rounded border border-[#D4AF37]/30">
                          {ex.reps}
                        </span>
                        <span className="bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 px-2 py-0.5 rounded border border-[#E5E5E5] dark:border-neutral-800">
                          {ex.rest}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PREMIUM LOGGED USER EXPERIENCE */}
      {isPremiumUser && (
        <div className={`mx-auto ${isWorkoutExecutionMode && dbState?.onboarding ? "max-w-6xl px-2 sm:px-6 mt-3 sm:mt-5" : "max-w-5xl px-2 sm:px-6 mt-6 sm:mt-8"}`}>
          
          {/* A. LOADING OR NOT YET ENROLLED */}
          {loadingDb ? (
            <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-12 shadow-md dark:shadow-xl flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-12 h-12 rounded-full border-4 border-[#E5E5E5] dark:border-neutral-800 border-t-[#E53935] animate-spin" />
              <p className="text-sm font-bold text-[#444444] dark:text-neutral-300">Loading your training plan...</p>
            </div>
          ) : !dbState || !dbState.onboarding ? (
            <div id="p90-onboarding-section" className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-6 sm:p-8 shadow-md dark:shadow-xl text-left space-y-8">
              <div>
                <span className="text-[10px] text-[#9A7B1C] dark:text-[#D4AF37] font-mono font-black uppercase tracking-widest">Enrollment Protocol</span>
                <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white uppercase mt-1">
                  Activate Premium 90-Day Blueprint
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1 leading-relaxed max-w-xl">
                  Provide your baseline physiological metrics and preferences. Our personal training engine will adapt and progressive-overload all 90 daily workouts specifically for your bio-profile.
                </p>
              </div>

              {/* Questionnaire Form */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                <div>
                  <label className="block text-xs font-black uppercase text-[#333333] dark:text-neutral-300 mb-2">Age</label>
                  <input 
                    type="number"
                    value={onboardingForm.age}
                    onChange={(e) => setOnboardingForm({...onboardingForm, age: parseInt(e.target.value) || 28})}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-3 px-4 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-black uppercase text-[#333333] dark:text-neutral-300 mb-2">Gender</label>
                  <select 
                    value={onboardingForm.gender}
                    onChange={(e) => setOnboardingForm({...onboardingForm, gender: e.target.value})}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-3 px-4 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  >
                    <option>Male</option>
                    <option>Female</option>
                    <option>Non-Binary</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black uppercase text-[#333333] dark:text-neutral-300 mb-2">Height (cm)</label>
                  <input 
                    type="number"
                    value={onboardingForm.height}
                    onChange={(e) => setOnboardingForm({...onboardingForm, height: parseInt(e.target.value) || 175})}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-3 px-4 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-black uppercase text-[#333333] dark:text-neutral-300 mb-2">Current Weight (kg)</label>
                  <input 
                    type="number"
                    value={onboardingForm.currentWeight}
                    onChange={(e) => setOnboardingForm({...onboardingForm, currentWeight: parseInt(e.target.value) || 80})}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-3 px-4 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-black uppercase text-[#333333] dark:text-neutral-300 mb-2">Goal Weight (kg)</label>
                  <input 
                    type="number"
                    value={onboardingForm.goalWeight}
                    onChange={(e) => setOnboardingForm({...onboardingForm, goalWeight: parseInt(e.target.value) || 75})}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-3 px-4 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-black uppercase text-[#333333] dark:text-neutral-300 mb-2">Experience level</label>
                  <select 
                    value={onboardingForm.fitnessLevel}
                    onChange={(e) => setOnboardingForm({...onboardingForm, fitnessLevel: e.target.value as any})}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-3 px-4 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  >
                    <option>Beginner</option>
                    <option>Intermediate</option>
                    <option>Advanced</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black uppercase text-[#333333] dark:text-neutral-300 mb-2">Workout Environment</label>
                  <select 
                    value={onboardingForm.gymOrHome}
                    onChange={(e) => setOnboardingForm({...onboardingForm, gymOrHome: e.target.value as any})}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-3 px-4 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  >
                    <option value="Gym">Commercial Gym Setup</option>
                    <option value="Home">Home Workout Setup</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-black uppercase text-[#333333] dark:text-neutral-300 mb-2">Available Equipment</label>
                  <input 
                    type="text"
                    value={onboardingForm.availableEquipment}
                    placeholder="e.g., Dumbbells, Barbell, None"
                    onChange={(e) => setOnboardingForm({...onboardingForm, availableEquipment: e.target.value})}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-3 px-4 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-black uppercase text-[#333333] dark:text-neutral-300 mb-2">Weekly Frequency</label>
                  <select 
                    value={onboardingForm.trainingDays}
                    onChange={(e) => setOnboardingForm({...onboardingForm, trainingDays: parseInt(e.target.value) || 5})}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-3 px-4 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  >
                    <option value="3">3 Days per week</option>
                    <option value="4">4 Days per week</option>
                    <option value="5">5 Days per week</option>
                    <option value="6">6 Days per week</option>
                  </select>
                </div>
                <div className="lg:col-span-3">
                  <label className="block text-xs font-black uppercase text-[#333333] dark:text-neutral-300 mb-2">Active Injuries / Structural Precautions</label>
                  <input 
                    type="text"
                    placeholder="e.g., Left knee patellar tendonitis, Lower back herniation (Leave empty if none)"
                    value={onboardingForm.injuries}
                    onChange={(e) => setOnboardingForm({...onboardingForm, injuries: e.target.value})}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-3 px-4 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  />
                </div>
              </div>

              {/* Challenge Selector */}
              <div className="space-y-6 pt-6 border-t border-[#E5E5E5] dark:border-neutral-800">
                <h3 className="text-xl font-black uppercase tracking-tight text-[#171717] dark:text-white">
                  Step 2: Choose Your 90-Day Blueprint
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {PREMIUM_CHALLENGES.map((challenge) => (
                    <div key={challenge.id} className="bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-5 flex flex-col justify-between min-h-[280px] hover:border-[#E53935] hover:shadow-lg transition-all text-left">
                      <div className="space-y-2">
                        <span className="bg-[#E53935]/10 dark:bg-[#E53935]/15 text-[#C62828] dark:text-[#FF8A80] border border-[#E53935]/30 text-[9px] font-mono font-black uppercase px-2.5 py-1 rounded-full">{challenge.category}</span>
                        <h4 className="font-extrabold text-sm sm:text-base text-[#171717] dark:text-white leading-tight">{challenge.title}</h4>
                        <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed font-medium line-clamp-3">{challenge.description}</p>
                      </div>
                      <button 
                        onClick={() => handleEnroll(challenge.id)}
                        className="w-full min-h-[44px] mt-4 bg-[#E53935] hover:bg-[#C62828] text-white font-black uppercase tracking-wider text-xs py-3 rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        Select &amp; Begin Day 1
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            // B. ACTIVE ENROLLED USER DASHBOARD
            (() => {
              const waitState = getProgramWaitState("90_day_immortal", user?.timeZone);
              const isStrictLocked =
                !previewModeUnlocked &&
                !isWorkoutExecutionMode &&
                waitState.isWaiting &&
                waitState.completedDay > 0;

              if (isStrictLocked) {
                return (
                  <ProgramTodayStage
                    programId="90_day_immortal"
                    programName={activeChallengeName}
                    dayNumber={effectiveDisplayDay}
                    totalDays={effectiveProgramTotalDays}
                    exerciseCount={0}
                    isLockedCooldown={true}
                    completedDay={waitState.completedDay}
                    nextDay={waitState.nextDay}
                    nextUnlockAt={waitState.nextUnlockAt}
                    onUnlocked={() => {
                      setPreviewModeUnlocked(true);
                      setBrowsingDay(waitState.nextDay);
                    }}
                  />
                );
              }

              // Single-screen no-scroll launcher matching uploaded app design
              if (!isWorkoutExecutionMode && activeSubTab === "workout") {
                const sourceList =
                  resolvedSchedule.isMemberCustomized && resolvedSchedule.workoutExercises.length > 0
                    ? resolvedSchedule.workoutExercises
                    : resolvedSchedule.isUnassigned
                    ? []
                    : resolvedSchedule.workoutExercises.length > 0
                    ? resolvedSchedule.workoutExercises
                    : todayWorkoutDetail.exercises;
                const isRestDayResolved = resolvedSchedule.isRestDay;
                const isCardioOnlyResolved = resolvedSchedule.isCardioOnly;
                return (
                  <ProgramTodayStage
                    programId={dbState?.challengeId || "immortal_90"}
                    programName={activeChallengeName}
                    dayNumber={effectiveDisplayDay}
                    totalDays={effectiveProgramTotalDays}
                    weekdayLabel={resolvedSchedule.weekdayLabel}
                    dateKey={resolvedSchedule.dateKey}
                    exerciseCount={isRestDayResolved || isCardioOnlyResolved ? 0 : sourceList.length}
                    isCompleted={dbState?.completedDays?.includes(effectiveDisplayDay) || isDayCompleted}
                    track={isMultiTrackChallenge ? selectedTrack : undefined}
                    onTrackChange={isMultiTrackChallenge ? setSelectedTrack : undefined}
                    isRestDay={isRestDayResolved}
                    restNotes={resolvedSchedule.restNotes}
                    isCardioOnly={isCardioOnlyResolved}
                    cardioDistanceKm={resolvedSchedule.cardioPlan?.distanceKm || 5}
                    cardioNotes={resolvedSchedule.cardioPlan?.notes}
                    isCombined={Boolean(resolvedSchedule.isCombined)}
                    combinedCardioDone={combinedCardioDone}
                    onFinishCardio={markCombinedCardioDone}
                    onCompleteSpecialDay={handleCompleteWorkout}
                    nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
                    nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
                    onCustomizeSchedule={() => {
                      setCustomizerOpenTrigger((n) => n + 1);
                    }}
                    onStartWorkout={() => {
                      setIsWorkoutExecutionMode(true);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    onChatWithCoach={() => setView?.("coach")}
                    coachDescription={`Need a modification, macro advice, or custom advice for today's focus? Launch your AI coach with your ${activeChallengeName} progress metrics.`}
                  />
                );
              }

              return (
            <div className="space-y-6">
              {!isWorkoutExecutionMode && !isStrictLocked && (
                <>
              {/* Stats Overview */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 text-left">
                <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm dark:shadow-lg relative overflow-hidden">
                  <div className="absolute top-3 right-3 text-neutral-300 dark:text-neutral-700"><Target className="w-6 h-6 sm:w-8 sm:h-8" /></div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] text-[#666666] dark:text-neutral-400 font-mono uppercase font-bold">Enrolled Challenge</span>
                  </div>
                  <p className="text-xs sm:text-sm font-black text-[#171717] dark:text-white mt-2 uppercase truncate leading-tight">{activeChallengeName}</p>
                  <p className="text-xs text-[#E53935] font-bold mt-1">
                    {hasConfiguredSchedule
                      ? `Day ${effectiveTodayDay} of ${effectiveProgramTotalDays}`
                      : "Schedule not set"}
                  </p>
                </div>
                <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm dark:shadow-lg relative overflow-hidden">
                  <div className="absolute top-3 right-3 text-neutral-300 dark:text-neutral-700"><Flame className="w-6 h-6 sm:w-8 sm:h-8" /></div>
                  <span className="text-[10px] text-[#666666] dark:text-neutral-400 font-mono uppercase font-bold">Overall Progress</span>
                  <p className="text-xl sm:text-2xl font-black text-[#E53935] mt-1">{overallProgressPercentage}%</p>
                  <div className="w-full bg-[#EFEFEF] dark:bg-neutral-800 h-1.5 rounded-full overflow-hidden mt-2">
                    <div className="bg-gradient-to-r from-[#E53935] to-[#D4AF37] h-full transition-all" style={{ width: `${overallProgressPercentage}%` }} />
                  </div>
                </div>
                <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm dark:shadow-lg relative overflow-hidden">
                  <div className="absolute top-3 right-3 text-neutral-300 dark:text-neutral-700"><Zap className="w-6 h-6 sm:w-8 sm:h-8" /></div>
                  <span className="text-[10px] text-[#666666] dark:text-neutral-400 font-mono uppercase font-bold">Total Workouts Done</span>
                  <p className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white mt-1">{totalCompletedCount} <span className="text-xs text-[#666666] dark:text-neutral-400 font-medium">Completed</span></p>
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold mt-1">~{totalCaloriesBurned} kcal burned</p>
                </div>
                <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-4 sm:p-5 shadow-sm dark:shadow-lg relative overflow-hidden">
                  <div className="absolute top-3 right-3 text-neutral-300 dark:text-neutral-700"><Award className="w-6 h-6 sm:w-8 sm:h-8" /></div>
                  <span className="text-[10px] text-[#666666] dark:text-neutral-400 font-mono uppercase font-bold">Current Streak</span>
                  <p className="text-xl sm:text-2xl font-black text-[#9A7B1C] dark:text-[#D4AF37] mt-1">{dbState.streaks.currentStreak} Days</p>
                  <p className="text-xs text-[#666666] dark:text-neutral-400 font-medium mt-1">Longest: {dbState.streaks.longestStreak} Days</p>
                </div>
              </div>

              {/* Assigned Personal Coach Banner */}
              <div className="bg-white dark:bg-[#121216] border border-[#D4AF37]/40 dark:border-[#D4AF37]/30 rounded-2xl sm:rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4 text-left shadow-sm dark:shadow-none">
                <div className="flex items-center gap-4">
                  <div className="h-12 w-12 bg-gradient-to-br from-[#D4AF37] to-amber-600 rounded-2xl flex items-center justify-center text-black shadow-md shrink-0">
                    <Crown className="w-6 h-6 text-black shrink-0" />
                  </div>
                  <div>
                    <span className="text-[9px] font-mono font-black text-[#8A6D12] dark:text-[#D4AF37] uppercase tracking-widest bg-[#D4AF37]/15 px-2 py-0.5 rounded border border-[#D4AF37]/25">
                      Assigned Personal Head Coach
                    </span>
                    <h4 className="text-base font-black text-[#171717] dark:text-white mt-1 uppercase tracking-tight">
                      {dbState.assignedCoach || "No Coach Assigned"}
                    </h4>
                    <p className="text-xs text-[#555555] dark:text-neutral-400 font-medium mt-0.5">
                      Your progressive overloads, bio-mechanics, and daily progress metric reports are directly supervised.
                    </p>
                  </div>
                </div>
                <div className="shrink-0 flex flex-wrap items-center gap-2">
                  {isMultiTrackChallenge && (
                    <div className="flex items-center gap-1 p-1 bg-[#F7F7F7] dark:bg-black rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                      <button
                        type="button"
                        onClick={() => setSelectedTrack("Men")}
                        className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                          selectedTrack === "Men"
                            ? "bg-[#E53935] text-white shadow-xs"
                            : "text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        Men Track
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedTrack("Women")}
                        className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                          selectedTrack === "Women"
                            ? "bg-rose-600 text-white shadow-xs"
                            : "text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                        }`}
                      >
                        Women Track
                      </button>
                    </div>
                  )}
                  <CloudSyncStatusBadge compact />
                </div>
              </div>

              {/* Sub tabs Bar */}
              <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl p-1.5 flex flex-wrap gap-2 shadow-sm dark:shadow-lg">
                {[
                  { id: "workout", label: "Today's Workout", icon: Dumbbell },
                  { id: "analytics", label: "Analytics & History", icon: TrendingUp },
                  { id: "measurements", label: "Log PRs & Body", icon: Clipboard },
                  { id: "badges", label: "Trophy Case", icon: Medal },
                  { id: "certificate", label: "Certificate", icon: Crown }
                ].map((subTab) => {
                  const Icon = subTab.icon;
                  const isActive = activeSubTab === subTab.id;
                  const isCertLocked = subTab.id === "certificate" && totalCompletedCount < 90;

                  return (
                    <button
                      key={subTab.id}
                      onClick={() => {
                        if (isCertLocked) return;
                        setActiveSubTab(subTab.id as any);
                        if (subTab.id === "workout") {
                          scrollToGifPlayer("p90-gif-player-stage");
                        }
                      }}
                      className={`flex-1 min-h-[44px] py-2.5 px-4 text-xs font-black uppercase tracking-wider rounded-lg transition-all flex items-center justify-center gap-2 ${
                        isCertLocked ? "opacity-40 cursor-not-allowed" : "cursor-pointer"
                      } ${
                        isActive 
                          ? "bg-[#E53935] text-white shadow-sm" 
                          : "text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{subTab.label}</span>
                      {isCertLocked && <Lock className="w-3 h-3 shrink-0" />}
                    </button>
                  );
                })}
              </div>
                </>
              )}

              {/* TAB CONTENTS */}
              <div className="transition-all duration-300">
                {/* 1. Workout Day Tab */}
                {activeSubTab === "workout" && (() => {
                  const isChallengeAdmin = user?.role === "admin" || isEmailAdmin(user?.email);
                  const waitState = getProgramWaitState("90_day_immortal", user?.timeZone);
                  const isStrictLocked =
                    !previewModeUnlocked &&
                    !isWorkoutExecutionMode &&
                    waitState.isWaiting &&
                    waitState.completedDay > 0;

                  if (isStrictLocked) {
                    return (
                      <div className="py-4">
                        <ProgramCooldownWaitingScreen
                          programId="90_day_immortal"
                          programName={PREMIUM_CHALLENGES.find(c => c.id === dbState?.challengeId)?.title || "90 Day Immortal Challenge"}
                          completedDay={waitState.completedDay}
                          nextDay={waitState.nextDay}
                          nextUnlockAt={waitState.nextUnlockAt}
                          onUnlocked={() => {
                            setPreviewModeUnlocked(true);
                            setBrowsingDay(waitState.nextDay);
                          }}
                        />
                      </div>
                    );
                  }

                  const isResolvedRestDay =
                    resolvedSchedule.isRestDay ||
                    (!resolvedSchedule.isMemberCustomized &&
                      (todayWorkoutDetail.isRestDay ||
                        todayWorkoutDetail.focus.toLowerCase().includes("rest") ||
                        todayWorkoutDetail.focus.toLowerCase().includes("recovery")));
                  const isResolvedCardioOnly =
                    resolvedSchedule.isCardioOnly ||
                    (!resolvedSchedule.isMemberCustomized &&
                      (todayWorkoutDetail.isCardioDay ||
                        todayWorkoutDetail.focus.toLowerCase().includes("cardio") ||
                        todayWorkoutDetail.focus.toLowerCase().includes("running") ||
                        todayWorkoutDetail.focus.toLowerCase().includes("walking")));

                  return (
                  <div className="space-y-5">
                    {/* Member Weekly Schedule Customizer */}
                    {!isWorkoutExecutionMode && isChallengeAdmin && (
                    <MemberScheduleCustomizer
                      programName={activeChallengeName}
                      weeklySchedule={memberState.weeklySchedule}
                      enrollment={memberState.enrollment}
                      saving={savingPreferences}
                      externalOpenTrigger={customizerOpenTrigger}
                      onSavePreferences={saveWeeklySchedulePreferences}
                    />
                    )}

                    {/* Single Active Day Navigator */}
                    {!isWorkoutExecutionMode && (
                    <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-3.5 sm:p-5 shadow-sm dark:shadow-lg space-y-3">
                      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Calendar className="w-3.5 h-3.5 text-[#E53935] shrink-0" />
                            <span className="text-[10px] font-mono font-black uppercase tracking-wider text-[#9A7B1C] dark:text-[#D4AF37]">
                              {resolvedSchedule.weekdayLabel} · {hasConfiguredSchedule && effectiveProgramTotalDays > 0 ? `Day ${activeDisplayDay} of ${effectiveProgramTotalDays}` : "Schedule not set"} · {resolvedSchedule.dateKey}
                            </span>
                          </div>
                          <h4 className="text-base sm:text-lg font-black text-[#171717] dark:text-white mt-0.5 truncate">
                            {resolvedSchedule.weekdayLabel}: {resolvedSchedule.isMemberCustomized && resolvedSchedule.title ? resolvedSchedule.title : todayWorkoutDetail.focus}
                          </h4>
                        </div>

                        {/* Compact Day selection controls (previous/future day browsing is admin-only) */}
                        <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto">
                          {isChallengeAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              const newDay = Math.max(1, activeDisplayDay - 1);
                              setBrowsingDay(newDay);
                            }}
                            disabled={activeDisplayDay <= 1}
                            className="min-h-[40px] px-3 py-1 text-xs font-bold rounded-lg border border-[#E5E5E5] dark:border-neutral-700 bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1"
                          >
                            ← Prev Day
                          </button>
                          )}
                          <span className="text-xs font-mono font-bold text-[#9A7B1C] dark:text-[#D4AF37] bg-[#F7F7F7] dark:bg-black border border-[#E5E5E5] dark:border-neutral-800 px-2.5 py-1.5 rounded-lg tabular-nums">
                            Day {activeDisplayDay} / 90
                          </span>
                        </div>
                      </div>

                      {/* Single Active Day Card (7-day repeat hidden on public view) */}
                      {(() => {
                        const isTrackedToday = dbState.currentDay === activeDisplayDay;
                        const computedBadge = todayWorkoutDetail.isRestDay
                          ? "Recovery"
                          : todayWorkoutDetail.isCardioDay || todayWorkoutDetail.focus?.toLowerCase().includes("cardio") || todayWorkoutDetail.focus?.toLowerCase().includes("walk") || todayWorkoutDetail.focus?.toLowerCase().includes("run")
                          ? "Cardio"
                          : todayWorkoutDetail.focus?.toLowerCase().includes("chest") || todayWorkoutDetail.focus?.toLowerCase().includes("push")
                          ? "Push"
                          : todayWorkoutDetail.focus?.toLowerCase().includes("back") || todayWorkoutDetail.focus?.toLowerCase().includes("pull")
                          ? "Pull"
                          : todayWorkoutDetail.focus?.toLowerCase().includes("leg") || todayWorkoutDetail.focus?.toLowerCase().includes("lower")
                          ? "Legs/Core"
                          : todayWorkoutDetail.focus?.toLowerCase().includes("core") || todayWorkoutDetail.focus?.toLowerCase().includes("abs") || todayWorkoutDetail.focus?.toLowerCase().includes("mobility")
                          ? "Core"
                          : "Strength";

                        return (
                          <div className="p-3 rounded-2xl bg-[#E53935] text-white border border-[#E53935] ring-1 ring-[#D4AF37]/45 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-[10px] font-mono font-black uppercase text-red-100">
                                Day {activeDisplayDay} · {resolvedSchedule.weekdayLabel} · {computedBadge}
                              </div>
                              <div className="text-sm font-black truncate mt-0.5">
                                {resolvedSchedule.isMemberCustomized && resolvedSchedule.title
                                  ? resolvedSchedule.title
                                  : todayWorkoutDetail.focus || `Day ${activeDisplayDay}`}
                              </div>
                            </div>
                            {isTrackedToday && (
                              <span className="shrink-0 text-[9px] font-mono font-black uppercase px-2 py-0.5 rounded bg-black text-[#D4AF37]">
                                TODAY
                              </span>
                            )}
                          </div>
                        );
                      })()}

                      {/* Not viewing today notice + Action to switch active training day */}
                      {!isViewingToday && (
                        <div className="p-3 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4AF37]/30 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-xs text-[#333333] dark:text-neutral-200">
                          <div className="flex items-center gap-2">
                            <Calendar className="w-4 h-4 text-[#9A7B1C] dark:text-[#D4AF37] shrink-0" />
                            <span>
                              Viewing <strong>Day {activeDisplayDay}</strong> ({todayWorkoutDetail.focus}). Active tracked day: <strong>Day {dbState.currentDay}</strong>.
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleSetCurrentDay(activeDisplayDay)}
                              className="min-h-[40px] px-3 py-1.5 bg-[#E53935] hover:bg-[#C62828] text-white font-bold rounded-xl text-xs transition-all shadow-xs cursor-pointer"
                            >
                              Train Day {activeDisplayDay} Today
                            </button>
                            <button
                              type="button"
                              onClick={() => setBrowsingDay(null)}
                              className="min-h-[40px] px-3 py-1.5 bg-white dark:bg-black hover:bg-[#EFEFEF] dark:hover:bg-neutral-900 text-[#171717] dark:text-neutral-300 font-bold rounded-xl text-xs border border-[#E5E5E5] dark:border-neutral-800 transition-all cursor-pointer"
                            >
                              Back to Day {dbState.currentDay}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                    )}

                    <div className={isWorkoutExecutionMode ? "text-left" : "grid grid-cols-1 lg:grid-cols-3 gap-6 text-left"}>
                      {/* Left: Active Workout Info */}
                      <div className={isWorkoutExecutionMode ? "space-y-4" : "lg:col-span-2 space-y-5"}>
                        
                        {/* Active Workout Goal block */}
                        <div className={isWorkoutExecutionMode ? "space-y-4" : "bg-[var(--surface)] dark:bg-[#121216] border border-[var(--border)] dark:border-neutral-800 rounded-2xl sm:rounded-3xl p-3.5 sm:p-6 shadow-lg space-y-4"}>

                          {!isWorkoutExecutionMode && !resolvedSchedule.isUnassigned && !isResolvedRestDay && !isResolvedCardioOnly && (
                          <div className="flex flex-wrap justify-between items-start gap-4 border-b border-[var(--border)] dark:border-neutral-800 pb-5">
                            <div>
                              <span className="text-[10px] text-[#D4AF37] font-mono font-black uppercase tracking-widest">
                                {resolvedSchedule.isMemberCustomized ? resolvedSchedule.activityType : todayWorkoutDetail.phase}
                              </span>
                              <h3 className="text-xl sm:text-2xl font-black text-[var(--text)] dark:text-white uppercase mt-0.5">
                                Day {activeDisplayDay} Focus: {resolvedSchedule.isMemberCustomized && resolvedSchedule.title ? resolvedSchedule.title : todayWorkoutDetail.focus}
                              </h3>
                              <p className="text-xs text-[var(--text-muted)] dark:text-neutral-400 leading-relaxed font-medium mt-1">{todayWorkoutDetail.phaseDesc}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono font-bold">
                              <span className="bg-[#E53935]/15 text-[#FF8A80] px-3 py-1.5 rounded-full border border-[#E53935]/30">Day {activeDisplayDay}</span>
                              <span className="bg-[var(--surface)] dark:bg-[#18181D] text-neutral-300 px-3 py-1.5 rounded-full border border-[var(--border)] dark:border-neutral-800">{todayWorkoutDetail.estTime} Mins</span>
                              <span className="bg-[#D4AF37]/15 text-[#F4D06F] px-3 py-1.5 rounded-full border border-[#D4AF37]/30">~{todayWorkoutDetail.estCalories} kcal expected</span>
                            </div>
                          </div>
                          )}

                          {/* Check resolved weekly schedule activity type first */}
                          {resolvedSchedule.isUnassigned ? (
                            <div className="py-4">
                              <UnassignedDayCard
                                programName={activeChallengeName}
                                dayNumber={activeDisplayDay}
                                totalDays={90}
                                weekdayLabel={resolvedSchedule.weekdayLabel}
                                dateKey={resolvedSchedule.dateKey}
                                nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
                                nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
                                onCustomizeSchedule={() => setCustomizerOpenTrigger((c) => c + 1)}
                              />
                            </div>
                          ) : resolvedSchedule.isRestDay || (!resolvedSchedule.isMemberCustomized && (todayWorkoutDetail.isRestDay || todayWorkoutDetail.focus.toLowerCase().includes("rest") || todayWorkoutDetail.focus.toLowerCase().includes("recovery"))) ? (
                            <div className="py-4">
                              <RestDayCard
                                programId={dbState?.challengeId || "immortal_90"}
                                programName={activeChallengeName}
                                dayNumber={activeDisplayDay}
                                totalDays={90}
                                weekdayLabel={resolvedSchedule.weekdayLabel}
                                dateKey={resolvedSchedule.dateKey}
                                restNotes={resolvedSchedule.restNotes}
                                nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
                                nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
                                isCompleted={dbState?.completedDays?.includes(activeDisplayDay) || isDayCompleted}
                                onComplete={handleCompleteWorkout}
                              />
                            </div>
                          ) : resolvedSchedule.isCardioOnly || (!resolvedSchedule.isMemberCustomized && (todayWorkoutDetail.isCardioDay || todayWorkoutDetail.focus.toLowerCase().includes("cardio") || todayWorkoutDetail.focus.toLowerCase().includes("running") || todayWorkoutDetail.focus.toLowerCase().includes("walking"))) ? (
                            <div className="py-4">
                              <CardioDayCard
                                programId={dbState?.challengeId || "immortal_90"}
                                programName={activeChallengeName}
                                dayNumber={activeDisplayDay}
                                totalDays={90}
                                distanceKm={5}
                                notes={resolvedSchedule.cardioPlan?.notes}
                                isCompleted={dbState?.completedDays?.includes(activeDisplayDay) || isDayCompleted}
                                onComplete={handleCompleteWorkout}
                              />
                            </div>
                          ) : (
                            <>
                              {/* Injury warnings if onboarding filled */}
                              {!isWorkoutExecutionMode && dbState.onboarding.injuries && (
                                <div className="p-4 bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-[#8A6D12] dark:text-[#F4D06F] text-xs font-medium rounded-2xl flex items-start gap-3">
                                  <AlertTriangle className="w-5 h-5 shrink-0 text-[#9A7B1C] dark:text-[#D4AF37] mt-0.5" />
                                  <div>
                                    <p className="font-bold">Athlete Injury Precaution Flagged:</p>
                                    <p className="text-[#444444] dark:text-neutral-300">Personal Trainer advice: Be careful with: "{dbState.onboarding.injuries}". Keep reps slow, respect mechanical structural alignments, and modify load levels instantly if pain occurs.</p>
                                  </div>
                                </div>
                              )}

                              {/* Warm Up List */}
                              {!isWorkoutExecutionMode && todayWorkoutDetail.warmUp.length > 0 && (
                              <div className="space-y-4">
                                <h4 className="font-black text-xs uppercase tracking-wider text-[#555555] dark:text-neutral-400 flex items-center gap-2">
                                  <Droplet className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                                  Warm-up Routine (10-15 Minutes)
                                </h4>
                                <div className="flex flex-col space-y-3 w-full">
                                  {todayWorkoutDetail.warmUp.map((wu, idx) => (
                                    <div key={idx} className="bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 p-4 rounded-2xl text-left space-y-1">
                                      <span className="text-[9px] text-cyan-600 dark:text-cyan-400 font-mono font-bold uppercase">{wu.duration}</span>
                                      <h5 className="font-extrabold text-xs text-[#171717] dark:text-white">{wu.name}</h5>
                                      <p className="text-[11px] text-[#555555] dark:text-neutral-400 font-medium leading-tight">{wu.desc}</p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                              )}

                              {/* Main Exercises — Single-Exercise Workout Player */}
                              <div className={isWorkoutExecutionMode ? "space-y-3" : "space-y-4 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800"}>
                                {!isWorkoutExecutionMode && (
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <h4 className="font-black text-xs uppercase tracking-wider text-[#555555] dark:text-neutral-400 flex items-center gap-2">
                                    <Dumbbell className="w-4 h-4 text-[#E53935]" />
                                    Guided Workout Player ({(resolvedSchedule.isMemberCustomized && resolvedSchedule.workoutExercises.length > 0 ? resolvedSchedule.workoutExercises : todayWorkoutDetail.exercises).length} Exercises)
                                  </h4>
                                </div>
                                )}

                                {(() => {
                                  const sourceList =
                                    resolvedSchedule.isMemberCustomized && resolvedSchedule.workoutExercises.length > 0
                                      ? resolvedSchedule.workoutExercises.map((ex: any, i: number) => ({
                                          id: ex.id || `p90_sched_${activeDisplayDay}_${i}`,
                                          name: ex.exerciseName || ex.name || `Exercise ${i + 1}`,
                                          gifUrl: ex.customMediaUrl ?? ex.gifUrl ?? "",
                                          customMediaUrl: ex.customMediaUrl ?? ex.gifUrl ?? "",
                                          muscleGroups: ex.muscleGroup || "Full Body",
                                          sets: ex.sets || 3,
                                          reps: ex.reps || "10-12 reps",
                                          rest: ex.restTime || "60s",
                                          instruction: ex.instructions?.[0] || "Execute with strict posture and controlled tempo.",
                                          formInstructions: ex.formInstructions || "",
                                          safety: "Keep core braced and joints aligned.",
                                          difficulty: "Intermediate"
                                        }))
                                      : todayWorkoutDetail.exercises;

                                  const playerExercises = sourceList.map((rawEx: any, idx: number) => {
                                    const ex = userSwappedExercises[`${activeDisplayDay}_${idx}`] || rawEx;
                                    return {
                                      ...ex,
                                      rawExercise: ex,
                                      name: ex.name,
                                      mediaUrl:
                                        (ex as any).customMediaUrl !== undefined
                                          ? (ex as any).customMediaUrl
                                          : ((ex as any).gifUrl !== undefined ? (ex as any).gifUrl : undefined),
                                      muscleGroups: ex.muscleGroups,
                                      sets: ex.sets ? (typeof ex.sets === "number" ? `${ex.sets} Sets` : ex.sets) : undefined,
                                      reps: ex.reps,
                                      rest: ex.rest,
                                      instructions: ex.instruction,
                                      formInstructions: resolveExerciseFormInstructions(ex as any, exercises),
                                      tip: ex.safety || undefined,
                                      recommendedLoad: ex.weight || undefined,
                                      commonMistakes: ex.mistake ? [ex.mistake] : undefined,
                                      sectionLabel: (ex as any).difficulty || "Intermediate"
                                    };
                                  });

                                  return isWorkoutExecutionMode ? (
                                    <div id="p90-gif-player-stage" className="scroll-mt-20">
                                      <SequentialWorkoutPlayer
                                        exercises={playerExercises}
                                        workoutTitle={String(
                                          (resolvedSchedule.isMemberCustomized && resolvedSchedule.title) ||
                                          todayWorkoutDetail.focus ||
                                          todayWorkoutDetail.phase ||
                                          `Day ${activeDisplayDay}`
                                        )}
                                        subtitle={isMultiTrackChallenge ? `Day ${activeDisplayDay} • ${selectedTrack} Track` : `Day ${activeDisplayDay}`}
                                        workoutKey={`p90-${dbState?.challengeId || "immortal_90"}-day-${activeDisplayDay}-${selectedTrack}`}
                                        programId={dbState?.challengeId || "immortal_90"}
                                        timerCategory={dbState?.challengeId === "posture_vitality" ? "mobility" : "bodybuilding"}
                                        dayNumber={activeDisplayDay}
                                        onBackToChallenge={() => setIsWorkoutExecutionMode(false)}
                                        backToChallengeLabel="Back to Challenge"
                                        phaseLabel={resolvedSchedule.isMemberCustomized ? resolvedSchedule.activityType : todayWorkoutDetail.phase}
                                        dayLabel={hasConfiguredSchedule && effectiveProgramTotalDays > 0 ? `Day ${activeDisplayDay} of ${effectiveProgramTotalDays}` : `Day ${activeDisplayDay}`}
                                        workoutFocus={`Day ${activeDisplayDay} Focus: ${resolvedSchedule.isMemberCustomized && resolvedSchedule.title ? resolvedSchedule.title : todayWorkoutDetail.focus}`}
                                        workoutDescription={todayWorkoutDetail.phaseDesc}
                                        nextWorkoutLabel={effectiveProgramTotalDays > 0 && activeDisplayDay < effectiveProgramTotalDays ? `Day ${activeDisplayDay + 1} of ${effectiveProgramTotalDays}` : undefined}
                                        caloriesBurned={todayWorkoutDetail.estCalories || 360}
                                        exercisesCompletedCount={playerExercises.length}
                                        streakCount={(dbState?.streaks?.currentStreak || 0) + (dbState?.completedDays?.includes(activeDisplayDay) ? 0 : 1)}
                                        estimatedDuration={`${todayWorkoutDetail.estTime} min`}
                                        estimatedCalories={`~${todayWorkoutDetail.estCalories} kcal`}
                                        activeIndex={activeExerciseIndex}
                                        onActiveIndexChange={setActiveExerciseIndex}
                                        onCompleteWorkout={(meta) => {
                                          if (meta && typeof meta.exercisesCompleted === "number" && meta.exercisesCompleted <= 0) {
                                            return;
                                          }
                                          setIsWorkoutExecutionMode(false);
                                          handleCompleteWorkout(true);
                                        }}
                                        completeWorkoutLabel={`Finish Day ${activeDisplayDay} Workout`}
                                        isWorkoutCompleted={dbState?.completedDays?.includes(activeDisplayDay) || isDayCompleted}
                                        dayId={`day_${activeDisplayDay}`}
                                        onCardioExerciseCompleted={(item) => {
                                          const exId = String(item.rawExercise?.id || item.name || "cardio_ex");
                                          if (!completedExerciseIdSet.has(exId)) {
                                            recordCompletedExercise({
                                              id: exId,
                                              name: item.name,
                                              dayNumber: activeDisplayDay
                                            });
                                          }
                                        }}
                                        onReturnToSummary={() => {
                                          setIsWorkoutExecutionMode(false);
                                          window.scrollTo({ top: 0, behavior: "smooth" });
                                        }}
                                        renderHeaderActions={(item, idx) => {
                                          const exId = String(item.rawExercise?.id || item.name || `ex_${idx}`);
                                          const isExDone = completedExerciseIdSet.has(exId);
                                          return (
                                              <>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setSwappingExerciseItem({
                                                      exercise: item.rawExercise,
                                                      index: idx
                                                    })
                                                  }
                                                  className="min-h-[44px] px-3 py-2 rounded-xl bg-[var(--surface)] dark:bg-[#1A1A20] hover:bg-[#23232C] text-neutral-100 border border-[var(--border)] dark:border-neutral-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition touch-manipulation"
                                                  title="Swap workout: get another drill in the same category"
                                                >
                                                  <ArrowRightLeft className="w-3.5 h-3.5 text-[#E53935]" />
                                                  <span>Swap Drill</span>
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    recordCompletedExercise({
                                                      id: exId,
                                                      name: item.name,
                                                      dayNumber: activeDisplayDay
                                                    })
                                                  }
                                                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition touch-manipulation border ${
                                                    isExDone
                                                      ? "bg-emerald-600 border-emerald-500 text-white"
                                                      : "bg-[var(--surface)] dark:bg-[#1A1A20] border-[var(--border)] dark:border-neutral-700 text-neutral-100 hover:border-neutral-500"
                                                  }`}
                                                >
                                                  <CheckCircle2 className="w-4 h-4" />
                                                  <span>{isExDone ? "Done" : "Mark Done"}</span>
                                                </button>
                                              </>
                                            );
                                          }}
                                        />
                                      </div>
                                    ) : resolvedSchedule.isCombined ? (
                                      <CardioDayCard
                                        programId={dbState?.challengeId || "immortal_90"}
                                        programName={activeChallengeName}
                                        dayNumber={activeDisplayDay}
                                        totalDays={90}
                                        mode="combined"
                                        cardioDone={combinedCardioDone}
                                        onFinishCardio={markCombinedCardioDone}
                                        onStartWorkout={() => {
                                          setIsWorkoutExecutionMode(true);
                                          window.scrollTo({ top: 0, behavior: "smooth" });
                                        }}
                                        startWorkoutLabel="Start Workout"
                                      />
                                    ) : (
                                      <div className="rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                        <div className="space-y-1 min-w-0">
                                          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                                            Day {activeDisplayDay} · {resolvedSchedule.weekdayLabel}
                                          </p>
                                          <p className="text-sm font-black text-[var(--fg)]">
                                            {playerExercises.length} {playerExercises.length === 1 ? "exercise" : "exercises"} ready in full-screen view.
                                          </p>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setIsWorkoutExecutionMode(true);
                                            window.scrollTo({ top: 0, behavior: "smooth" });
                                          }}
                                          className="min-h-[48px] px-6 py-3 rounded-xl bg-[var(--primary)] hover:opacity-90 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                                        >
                                          <Play className="w-4 h-4 fill-current" />
                                          <span>{(dbState?.completedDays?.includes(activeDisplayDay) || isDayCompleted) ? "Replay Workout" : "Start Workout"}</span>
                                        </button>
                                      </div>
                                    );
                                  })()}
                                </div>

                                {/* Cool down */}
                                {!isWorkoutExecutionMode && todayWorkoutDetail.coolDown.length > 0 && (
                                <div className="space-y-4 pt-6 border-t border-[#E5E5E5] dark:border-neutral-800">
                                  <h4 className="font-black text-xs uppercase tracking-wider text-[#555555] dark:text-neutral-400 flex items-center gap-2">
                                    <Clock className="w-4 h-4 text-[#9A7B1C] dark:text-[#D4AF37]" />
                                    Cool Down &amp; Stretching (5-10 Minutes)
                                  </h4>
                                  <div className="flex flex-col space-y-3 w-full">
                                    {todayWorkoutDetail.coolDown.map((cd, idx) => (
                                      <div key={idx} className="bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 p-4 rounded-2xl text-left space-y-1">
                                        <span className="text-[9px] text-[#9A7B1C] dark:text-[#D4AF37] font-mono font-bold uppercase">{cd.duration}</span>
                                        <h5 className="font-extrabold text-xs text-[#171717] dark:text-white">{cd.name}</h5>
                                        <p className="text-[11px] text-[#555555] dark:text-neutral-400 font-medium leading-tight">{cd.desc}</p>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                                )}


                              </>
                            )}
                        </div>
                      </div>

                      {/* Right: Personal Trainer Notification Settings & AI coaching */}
                      {!isWorkoutExecutionMode && (
                      <div className="space-y-6">
                        
                        {/* Personal AI Coach Assist */}
                        <div className="bg-white dark:bg-[#121216] text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-6 shadow-sm dark:shadow-lg relative overflow-hidden">
                          <div className="space-y-4 relative">
                            <div className="h-10 w-10 bg-[#D4AF37]/15 text-[#9A7B1C] dark:text-[#D4AF37] rounded-xl flex items-center justify-center border border-[#D4AF37]/30">
                              <Sparkles className="w-5 h-5" />
                            </div>
                            <div>
                              <h4 className="font-extrabold text-base uppercase tracking-tight text-[#171717] dark:text-white">AI Personal Trainer Assist</h4>
                              <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed font-medium mt-1">
                                Need a modification, macro advice, or custom advice for today's focus? Launch our live neural AI coach configured with your 90-day progress metrics.
                              </p>
                            </div>
                            <button
                              onClick={() => setView?.("coach")}
                              className="w-full min-h-[44px] bg-[#E53935] hover:bg-[#C62828] text-white font-black uppercase text-xs py-3 rounded-xl shadow-md transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <MessageSquare className="w-4 h-4" />
                              Chat with AI Coach
                            </button>
                          </div>
                        </div>

                        {/* Daily Reminders / Automated Notifications */}
                        <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-6 shadow-sm dark:shadow-lg space-y-4">
                          <h4 className="font-black text-sm uppercase text-[#171717] dark:text-white border-b border-[#E5E5E5] dark:border-neutral-800 pb-3">Automated Reminders</h4>
                          <p className="text-[11px] text-[#555555] dark:text-neutral-400 leading-relaxed font-medium">Activate real-time browser triggers to notify your physical tracking routines.</p>
                          
                          <div className="space-y-3 pt-2">
                            {[
                              { key: "workoutTime", label: "Workout Time Reminder" },
                              { key: "hydration", label: "Water & Hydration Alarm" },
                              { key: "recovery", label: "Recovery Windows advice" },
                              { key: "stretching", label: "Static stretching triggers" },
                              { key: "restDay", label: "Active Rest-day guidelines" }
                            ].map((item) => (
                              <label key={item.key} className="flex items-center justify-between cursor-pointer group text-xs text-[#333333] dark:text-neutral-300 font-extrabold">
                                <span>{item.label}</span>
                                <input 
                                  type="checkbox"
                                  checked={(dbState.notificationsSettings as any)[item.key]}
                                  onChange={async () => {
                                    const updatedSettings = {
                                      ...dbState.notificationsSettings,
                                      [item.key]: !(dbState.notificationsSettings as any)[item.key]
                                    };
                                    const updatedState = { ...dbState, notificationsSettings: updatedSettings };
                                    setDbState(updatedState);
                                    await saveChallengeData(user.uid, updatedState);
                                  }}
                                  className="w-4 h-4 accent-[#E53935] bg-white dark:bg-black border-[#D4D4D4] dark:border-neutral-700 rounded focus:ring-[#E53935]"
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      </div>
                      )}
                    </div>
                  </div>
                  );
                })()}

                {/* 2. Analytics & History */}
                {activeSubTab === "analytics" && (
                    <div className="space-y-8 text-left">
                      {/* Charts block */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                        {/* Weight progress chart */}
                        <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-6 shadow-sm dark:shadow-lg space-y-4">
                          <div>
                            <h4 className="font-extrabold text-sm uppercase text-[#171717] dark:text-white">Weight Progress Trajectory</h4>
                            <p className="text-xs text-[#555555] dark:text-neutral-400 font-medium">Tracks logged changes across the 90-day cycle.</p>
                          </div>
                          <div className="h-[280px] w-full pt-4">
                            {chartData.length > 0 ? (
                              <ResponsiveContainer width="100%" height="100%">
                                <LineChart data={chartData}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="#525252" opacity={0.25} />
                                  <XAxis dataKey="date" stroke="#737373" fontSize={10} />
                                  <YAxis stroke="#737373" fontSize={10} domain={['auto', 'auto']} />
                                  <Tooltip contentStyle={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)', fontSize: 11, fontWeight: 'bold' }} />
                                  <Legend />
                                  <Line type="monotone" dataKey="weight" name="Weight (kg)" stroke="#E53935" strokeWidth={3} activeDot={{ r: 8 }} />
                                </LineChart>
                              </ResponsiveContainer>
                            ) : (
                              <div className="flex items-center justify-center h-full text-[#737373] dark:text-neutral-500 font-mono text-xs">No logs recorded yet.</div>
                            )}
                          </div>
                        </div>

                        {/* Bodyfat progress chart */}
                        <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-6 shadow-sm dark:shadow-lg space-y-4">
                          <div>
                            <h4 className="font-extrabold text-sm uppercase text-[#171717] dark:text-white">Waist &amp; Composition Measurements</h4>
                            <p className="text-xs text-[#555555] dark:text-neutral-400 font-medium font-sans">Visual metrics reflecting progressive narrowing.</p>
                          </div>
                          <div className="h-[280px] w-full pt-4">
                            {chartData.length > 0 ? (
                              <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={chartData}>
                                  <CartesianGrid strokeDasharray="3 3" stroke="#525252" opacity={0.25} />
                                  <XAxis dataKey="date" stroke="#737373" fontSize={10} />
                                  <YAxis stroke="#737373" fontSize={10} />
                                  <Tooltip contentStyle={{ backgroundColor: 'var(--surface)', borderColor: 'var(--border)', color: 'var(--text)', fontSize: 11, fontWeight: 'bold' }} />
                                  <Legend />
                                  <Bar dataKey="waist" name="Waist Circumference (cm)" fill="#D4AF37" radius={[4, 4, 0, 0]} />
                                </BarChart>
                              </ResponsiveContainer>
                            ) : (
                              <div className="flex items-center justify-center h-full text-[#737373] dark:text-neutral-500 font-mono text-xs">No measurements logged yet.</div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Workout logs listing */}
                      <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-6 shadow-sm dark:shadow-lg space-y-4">
                        <div>
                          <h4 className="font-extrabold text-base uppercase text-[#171717] dark:text-white">Active Logs History</h4>
                          <p className="text-xs text-[#555555] dark:text-neutral-400 font-medium">Historical audit trails for completed workout sessions.</p>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs font-medium">
                            <thead>
                              <tr className="border-b border-[#E5E5E5] dark:border-neutral-800 text-[#666666] dark:text-neutral-400 font-black uppercase text-[10px]">
                                <th className="pb-3">Completed Day</th>
                                <th className="pb-3">Completed Date</th>
                                <th className="pb-3">Invested Time</th>
                                <th className="pb-3">Calories Expended</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E5E5E5] dark:divide-neutral-800/60">
                              {dbState.workoutHistory.length > 0 ? (
                                dbState.workoutHistory.map((item, idx) => (
                                  <tr key={idx} className="text-[#171717] dark:text-neutral-200 font-bold">
                                    <td className="py-3 text-[#E53935]">Day {item.dayNum}</td>
                                    <td className="py-3">{item.date}</td>
                                    <td className="py-3">{item.durationMinutes} Minutes</td>
                                    <td className="py-3 text-emerald-600 dark:text-emerald-400">~{item.caloriesBurned} kcal</td>
                                  </tr>
                                ))
                              ) : (
                                <tr>
                                  <td colSpan={4} className="py-8 text-center text-[#737373] dark:text-neutral-500 font-mono">No logged active days recorded yet. Completed days automatically register here.</td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}

                {/* 3. Log measurements and PRs */}
                {activeSubTab === "measurements" && (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 text-left">
                    {/* Left: Log Measurements Form */}
                    <div className="lg:col-span-2 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-6 sm:p-8 shadow-sm dark:shadow-lg space-y-6">
                      <div>
                        <h4 className="font-black text-lg uppercase text-[#171717] dark:text-white">Log Dynamic Body metrics</h4>
                        <p className="text-xs text-[#555555] dark:text-neutral-400 font-medium">Keep your structural progress graphs updated. Measuring weekly is recommended.</p>
                      </div>

                      <form onSubmit={handleAddMeasurement} className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          <div>
                            <label className="block text-[10px] font-black uppercase text-[#555555] dark:text-neutral-400 mb-1.5">Weight (kg) *</label>
                            <input 
                              type="number"
                              step="any"
                              required
                              value={logWeight}
                              onChange={(e) => setLogWeight(e.target.value)}
                              placeholder="e.g. 78.5"
                              className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-2.5 px-3.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-black uppercase text-[#555555] dark:text-neutral-400 mb-1.5">Body Fat (%)</label>
                            <input 
                              type="number"
                              step="any"
                              value={logBodyFat}
                              onChange={(e) => setLogBodyFat(e.target.value)}
                              placeholder="e.g. 14.2"
                              className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-2.5 px-3.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-black uppercase text-[#555555] dark:text-neutral-400 mb-1.5">Chest Circumference (cm)</label>
                            <input 
                              type="number"
                              step="any"
                              value={logChest}
                              onChange={(e) => setLogChest(e.target.value)}
                              placeholder="e.g. 102"
                              className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-2.5 px-3.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-black uppercase text-[#555555] dark:text-neutral-400 mb-1.5">Waist Circumference (cm)</label>
                            <input 
                              type="number"
                              step="any"
                              value={logWaist}
                              onChange={(e) => setLogWaist(e.target.value)}
                              placeholder="e.g. 84"
                              className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-2.5 px-3.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-black uppercase text-[#555555] dark:text-neutral-400 mb-1.5">Hips Circumference (cm)</label>
                            <input 
                              type="number"
                              step="any"
                              value={logHip}
                              onChange={(e) => setLogHip(e.target.value)}
                              placeholder="e.g. 96"
                              className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-2.5 px-3.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-black uppercase text-[#555555] dark:text-neutral-400 mb-1.5">Arm (cm)</label>
                            <input 
                              type="number"
                              step="any"
                              value={logArm}
                              onChange={(e) => setLogArm(e.target.value)}
                              placeholder="e.g. 38"
                              className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-2.5 px-3.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-black uppercase text-[#555555] dark:text-neutral-400 mb-1.5">Leg (cm)</label>
                            <input 
                              type="number"
                              step="any"
                              value={logLeg}
                              onChange={(e) => setLogLeg(e.target.value)}
                              placeholder="e.g. 58"
                              className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-2.5 px-3.5 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          className="min-h-[44px] bg-[#E53935] hover:bg-[#C62828] text-white font-black uppercase text-xs py-3 px-6 rounded-xl shadow-sm transition-all active:scale-95 cursor-pointer"
                        >
                          Save Metrics Log
                        </button>
                      </form>
                    </div>

                    {/* Right: Personal Records Form & Log */}
                    <div className="space-y-6">
                      <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-6 shadow-sm dark:shadow-lg space-y-4">
                        <h4 className="font-black text-sm uppercase text-[#171717] dark:text-white border-b border-[#E5E5E5] dark:border-neutral-800 pb-3">Record Lifter PRs</h4>
                        
                        <form onSubmit={handleAddPR} className="space-y-3">
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-[#555555] dark:text-neutral-400 mb-1">Exercise Name</label>
                            <input 
                              type="text"
                              required
                              placeholder="e.g. Barbell Squat"
                              value={prExercise}
                              onChange={(e) => setPrExercise(e.target.value)}
                              className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-lg py-2 px-3 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-[#555555] dark:text-neutral-400 mb-1">Max Weight (kg)</label>
                            <input 
                              type="number"
                              required
                              placeholder="e.g. 140"
                              value={prWeight}
                              onChange={(e) => setPrWeight(e.target.value)}
                              className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-lg py-2 px-3 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold uppercase text-[#555555] dark:text-neutral-400 mb-1">Repetitions</label>
                            <input 
                              type="number"
                              required
                              placeholder="e.g. 5"
                              value={prReps}
                              onChange={(e) => setPrReps(e.target.value)}
                              className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-lg py-2 px-3 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                            />
                          </div>
                          <button
                            type="submit"
                            className="w-full min-h-[44px] bg-[#E53935] hover:bg-[#C62828] text-white font-black uppercase text-xs py-2.5 rounded-lg transition-all cursor-pointer"
                          >
                            Add Personal Record
                          </button>
                        </form>
                      </div>

                      {/* Display PR list */}
                      <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-6 shadow-sm dark:shadow-lg space-y-4">
                        <h4 className="font-black text-sm uppercase text-[#171717] dark:text-white border-b border-[#E5E5E5] dark:border-neutral-800 pb-3">Hall of Personal Records</h4>
                        <div className="space-y-3 max-h-[220px] overflow-y-auto">
                          {dbState.personalRecords.length > 0 ? (
                            dbState.personalRecords.map((pr) => (
                              <div key={pr.id} className="p-3 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl flex items-center justify-between text-xs">
                                <div>
                                  <p className="font-extrabold text-[#171717] dark:text-white">{pr.exerciseName}</p>
                                  <p className="text-[10px] text-[#666666] dark:text-neutral-400 mt-0.5">{pr.date}</p>
                                </div>
                                <div className="text-right">
                                  <p className="font-black text-[#E53935]">{pr.weight} kg</p>
                                  <p className="text-[10px] text-[#666666] dark:text-neutral-400 font-bold font-mono">{pr.reps} Reps</p>
                                </div>
                              </div>
                            ))
                          ) : (
                            <p className="text-center text-[#737373] dark:text-neutral-500 font-mono text-xs py-4">No PRs recorded yet.</p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* 4. Badges / Achievements Tab */}
                {activeSubTab === "badges" && (
                  <div className="space-y-6 text-left">
                    <div>
                      <h4 className="font-black text-xl uppercase text-[#171717] dark:text-white">Flagship Digital Medals Cabinet</h4>
                      <p className="text-xs text-[#555555] dark:text-neutral-400 font-medium font-sans">Accumulate specific streaks and completion thresholds to unlock elite rewards.</p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-6">
                      {[
                        { id: "first_workout", title: "First Blood Initiation", desc: "Successfully completed Day 1's progressive overload.", color: "from-blue-400 to-indigo-600" },
                        { id: "streak_7", title: "7 Day Gladiator", desc: "Maintained complete consistency for 7 days.", color: "from-green-400 to-emerald-600" },
                        { id: "streak_14", title: "14 Day Legionnaire", desc: "Forged neuromuscular resilience for 14 continuous days.", color: "from-teal-400 to-cyan-600" },
                        { id: "streak_30", title: "30 Day Iron Fortification", desc: "Completed 30 entire progressive overload days.", color: "from-pink-400 to-rose-600" },
                        { id: "streak_45", title: "45 Day Masterclass Knight", desc: "Crossed the midway threshold of complete execution.", color: "from-purple-400 to-fuchsia-600" },
                        { id: "streak_60", title: "60 Day Core Overlord", desc: "Completed 60 entire personalized workout plans.", color: "from-amber-400 to-orange-600" },
                        { id: "streak_75", title: "75 Day Kinetic Titan", desc: "Claimed mechanical absolute mastery for 75 workouts.", color: "from-yellow-400 to-red-600" },
                        { id: "streak_90", title: "90 Day Champion Elite", desc: "Absolute peak completion. Master of the AlexFitnessHub blueprint.", color: "from-amber-400 to-yellow-600", special: true }
                      ].map((badge) => {
                        const isUnlocked = dbState.achievements.includes(badge.id);

                        return (
                          <div 
                            key={badge.id}
                            className={`border rounded-2xl p-6 text-center flex flex-col items-center justify-between transition-all ${
                              isUnlocked 
                                ? "bg-white dark:bg-[#121216] border-[#D4AF37]/50 shadow-md dark:shadow-lg scale-100" 
                                : "bg-[#F7F7F7] dark:bg-[#0B0B0F] border-[#E5E5E5] dark:border-neutral-800 opacity-60"
                            }`}
                          >
                            <div className="relative mb-3">
                              <div className={`h-16 w-16 rounded-full flex items-center justify-center shadow-md ${
                                isUnlocked 
                                  ? `bg-gradient-to-tr ${badge.color} text-white` 
                                  : "bg-[#E5E5E5] dark:bg-neutral-800 text-[#737373] dark:text-neutral-500"
                              }`}>
                                {isUnlocked ? (
                                  <Award className="w-8 h-8" />
                                ) : (
                                  <Lock className="w-6 h-6 text-[#737373] dark:text-neutral-500" />
                                )}
                              </div>
                              {isUnlocked && badge.special && (
                                <div className="absolute -top-1.5 -right-1.5 bg-[#D4AF37] text-black rounded-full p-0.5 border-2 border-white dark:border-[#121216] shadow-xs">
                                  <Crown className="w-3 h-3" />
                                </div>
                              )}
                            </div>

                            <div className="space-y-1">
                              <h5 className="font-extrabold text-xs sm:text-sm text-[#171717] dark:text-white leading-tight">{badge.title}</h5>
                              <p className="text-[10px] text-[#555555] dark:text-neutral-400 max-w-[140px] mx-auto leading-relaxed font-medium">{badge.desc}</p>
                            </div>

                            <span className={`block mt-3 text-[8px] font-black uppercase px-2 py-0.5 rounded-full ${
                              isUnlocked ? "bg-[#D4AF37]/15 text-[#8A6D12] dark:text-[#F4D06F] border border-[#D4AF37]/30" : "bg-[#E5E5E5] dark:bg-neutral-800 text-[#666666] dark:text-neutral-400"
                            }`}>
                              {isUnlocked ? "Unlocked Medal" : "Locked"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 5. Completion Certificate Tab (Unlocked only at Day 90 completion) */}
                {activeSubTab === "certificate" && (
                  <div className="max-w-3xl mx-auto space-y-8">
                    
                    {/* Certificate Board Render */}
                    <div className="bg-[var(--surface)] dark:bg-[#121216] text-[var(--text)] dark:text-white border-4 border-[#D4AF37] rounded-3xl p-6 sm:p-12 shadow-2xl relative text-center space-y-8 overflow-hidden font-sans">
                      <div className="absolute top-0 bottom-0 left-4 w-px bg-[#D4AF37]/25 pointer-events-none" />
                      <div className="absolute top-0 bottom-0 right-4 w-px bg-[#D4AF37]/25 pointer-events-none" />

                      {/* Certificate Header */}
                      <div className="space-y-2 relative">
                        <div className="flex justify-center mb-2">
                          <Crown className="w-12 h-12 text-[#D4AF37]" />
                        </div>
                        <h4 className="text-[10px] font-black tracking-[0.25em] text-[#D4AF37] uppercase font-mono">Official AlexFitnessHub Board</h4>
                        <h3 className="text-3xl font-black uppercase tracking-tight text-[var(--text)] dark:text-white">Certificate of Completion</h3>
                        <div className="w-24 h-1 bg-[#E53935] mx-auto mt-2" />
                      </div>

                      {/* Certificate core body */}
                      <div className="space-y-4 relative">
                        <p className="text-xs font-medium text-[var(--text-muted)] dark:text-neutral-400 italic">This authentic accolade is proudly bestowed upon</p>
                        <h2 className="text-3xl sm:text-4xl font-serif font-bold text-[#8A6508] dark:text-[#F4D06F] underline decoration-[#E53935] decoration-2 underline-offset-8">
                          {user?.displayName || "Athlete Champion"}
                        </h2>
                        <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 max-w-lg mx-auto leading-relaxed">
                          For demonstrating exceptional physical resilience, complete mental discipline, and continuous progressive overload output by completing the comprehensive <strong className="text-white">{activeChallengeName}</strong> over 90 consecutive days.
                        </p>
                      </div>

                      {/* Audit Metrics */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-b border-[var(--border)] dark:border-neutral-800 py-6 text-center relative">
                        <div>
                          <span className="block text-[8px] text-[var(--text-muted)] dark:text-neutral-400 font-bold uppercase tracking-wider">Total Workouts</span>
                          <span className="block text-base font-black text-white mt-0.5">90 Sessions</span>
                        </div>
                        <div>
                          <span className="block text-[8px] text-[var(--text-muted)] dark:text-neutral-400 font-bold uppercase tracking-wider">Time Invested</span>
                          <span className="block text-base font-black text-white mt-0.5">~{totalMinutesTrained || 6750} Mins</span>
                        </div>
                        <div>
                          <span className="block text-[8px] text-[var(--text-muted)] dark:text-neutral-400 font-bold uppercase tracking-wider">Estimated Burn</span>
                          <span className="block text-base font-black text-white mt-0.5">~{totalCaloriesBurned || 57600} kcal</span>
                        </div>
                        <div>
                          <span className="block text-[8px] text-[var(--text-muted)] dark:text-neutral-400 font-bold uppercase tracking-wider">Verification ID</span>
                          <span className="block text-xs font-mono font-bold text-[#D4AF37] mt-1 truncate">CERT-AFH-{user?.uid?.substring(0, 8)?.toUpperCase()}</span>
                        </div>
                      </div>

                      {/* Signatures */}
                      <div className="flex flex-col sm:flex-row justify-between items-center gap-8 relative pt-4">
                        <div className="text-left">
                          <p className="font-serif font-bold italic text-[var(--text)] dark:text-white text-sm">Alex Admin</p>
                          <div className="w-32 border-b border-[var(--border)] dark:border-neutral-700 my-1" />
                          <p className="text-[9px] font-bold text-[var(--text-muted)] dark:text-neutral-400 uppercase tracking-wider">AlexFitnessHub Founder</p>
                        </div>

                        <div className="h-16 w-16 bg-white border border-[var(--border)] dark:border-neutral-700 p-1 rounded shadow-sm flex items-center justify-center">
                          <div className="bg-black h-full w-full [background-image:linear-gradient(45deg,#000_25%,transparent_25%,transparent_75%,#000_75%,#000),linear-gradient(45deg,#000_25%,transparent_25%,transparent_75%,#000_75%,#000)] [background-size:8px_8px] [background-position:0_0,4px_4px]" />
                        </div>

                        <div className="text-right">
                          <p className="text-xs text-[var(--text-muted)] dark:text-neutral-300 font-mono">Issued: {formatDate(new Date().toISOString())}</p>
                          <p className="text-[9px] font-bold text-[#D4AF37] uppercase tracking-wider mt-1">Authentic Verification</p>
                        </div>
                      </div>
                    </div>

                    {premiumNotice && (
                      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center justify-between gap-2 max-w-md mx-auto">
                        <span>{premiumNotice}</span>
                        <button
                          type="button"
                          onClick={() => setPremiumNotice(null)}
                          className="text-[10px] font-mono uppercase underline cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}

                    {/* Certificate Action Controls */}
                    <div className="flex flex-col sm:flex-row justify-center gap-4">
                      <button
                        onClick={shareCertificate}
                        className="bg-[#E53935] hover:bg-[#C62828] text-white font-black uppercase text-xs px-6 py-3.5 rounded-xl transition-all shadow-md active:scale-95 cursor-pointer flex items-center justify-center gap-2"
                      >
                        <Share2 className="w-4 h-4 text-white" />
                        {certificateShared ? "Copied URL to Clipboard!" : "Share Certificate"}
                      </button>
                      <button
                        onClick={() => setPremiumNotice("Certificate & PDF summary prepared for your account metrics.")}
                        className="bg-[var(--surface)] dark:bg-[#18181D] hover:bg-neutral-800 text-[var(--text)] dark:text-white font-bold uppercase text-xs px-6 py-3.5 rounded-xl transition-all flex items-center justify-center gap-1.5 border border-[var(--border)] dark:border-neutral-800 cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        Download PDF Plan
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
              );
            })()
          )}
          
          {/* Admin Coach Assignment Console */}
          {user?.role === "admin" && (
            <div className="mt-12 mb-16 bg-white dark:bg-[#121216] border-2 border-[#D4AF37]/40 dark:border-[#D4AF37]/30 rounded-3xl p-6 sm:p-8 shadow-md dark:shadow-xl text-left max-w-5xl mx-auto">
              <div className="flex items-center gap-2 mb-4">
                <Crown className="w-6 h-6 text-[#9A7B1C] dark:text-[#D4AF37]" />
                <h3 className="text-xl font-black text-[#171717] dark:text-white uppercase tracking-tight">
                  Admin 1-on-1 Personal Coach Assignment Console
                </h3>
              </div>
              <p className="text-xs text-[#555555] dark:text-neutral-400 mb-6 font-semibold max-w-2xl">
                As an Administrator, you can manually assign a specialized coach (kinesiologist / physiotherapist) to any premium member's Immortal 90-Day Challenge program. This will instantly override or initialize their personalized coaching desk.
              </p>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-end">
                {/* Select User */}
                <div>
                  <label className="block text-xs font-black uppercase text-[#333333] dark:text-neutral-300 mb-2">
                    Select Member
                  </label>
                  <select
                    value={selectedAdminUserUid}
                    onChange={(e) => setSelectedAdminUserUid(e.target.value)}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-3 px-4 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#D4AF37]"
                  >
                    <option value="">-- Choose a Member --</option>
                    {allSystemUsers?.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName || u.email} ({u.subscriptionStatus === "premium" ? "Premium" : "Free"})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Select Coach */}
                <div>
                  <label className="block text-xs font-black uppercase text-[#333333] dark:text-neutral-300 mb-2">
                    Coach Name
                  </label>
                  <select
                    value={adminCoachName}
                    onChange={(e) => setAdminCoachName(e.target.value)}
                    className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-3 px-4 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#D4AF37]"
                  >
                    <option value="Coach Marcus">Coach Marcus (Default)</option>
                    <option value="Coach Stephanie">Coach Stephanie (Physiotherapist)</option>
                    <option value="Coach Sarah">Coach Sarah (Nutritional Kinesiologist)</option>
                    <option value="Coach Alex">Coach Alex (Strength Specialist)</option>
                    <option value="Custom">-- Custom Type Name --</option>
                  </select>
                </div>

                {/* Custom Coach Input */}
                <div>
                  {adminCoachName === "Custom" ? (
                    <div className="space-y-2">
                      <label className="block text-xs font-black uppercase text-[#333333] dark:text-neutral-300">
                        Enter Custom Coach Name
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Coach David"
                        value={adminCustomCoachName}
                        onChange={(e) => setAdminCustomCoachName(e.target.value)}
                        className="w-full min-h-[44px] bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-xl py-3 px-4 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                  ) : (
                    <div className="h-10 invisible" />
                  )}
                </div>
              </div>

              <div className="mt-6 flex flex-col sm:flex-row items-center gap-4 justify-between">
                <button
                  onClick={handleAdminAssignCoach}
                  disabled={adminLoading}
                  className="w-full sm:w-auto min-h-[44px] px-8 py-3.5 bg-[#D4AF37] hover:bg-[#F4D06F] disabled:bg-neutral-300 dark:disabled:bg-neutral-700 text-black font-sans font-black text-xs uppercase rounded-xl shadow-md transition duration-150 cursor-pointer text-center inline-flex items-center justify-center gap-2"
                >
                  {adminLoading ? "Assigning..." : "Assign Personal Coach"}
                </button>

                {adminStatusMessage && (
                  <p className={`text-xs font-bold ${adminStatusMessage.includes("Error") ? "text-[#C62828] dark:text-[#FF8A80]" : "text-emerald-600 dark:text-emerald-400"}`}>
                    {adminStatusMessage}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Isolated Program View — Cross-program switchers removed cleanly */}

      {/* Celebratory Completion Modal */}
      {celebrationModalData && (
        <WorkoutCelebrationModal
          isOpen={celebrationModalData.isOpen}
          onClose={() => {
            const nextDayNumber = Math.min(90, (celebrationModalData.completedDay || dbState?.currentDay || 1) + 1);
            setCelebrationModalData(null);
            setBrowsingDay(nextDayNumber);
          }}
          programId="90_day_immortal"
          programName={PREMIUM_CHALLENGES.find(c => c.id === dbState?.challengeId)?.title || "90 Day Immortal Challenge"}
          completedDay={celebrationModalData.completedDay}
          totalDays={celebrationModalData.totalDays}
          streakCount={celebrationModalData.streakCount}
          caloriesBurned={celebrationModalData.caloriesBurned}
          exercisesCompletedCount={celebrationModalData.exercisesCount}
          onContinue={() => {
            const nextDayNumber = Math.min(90, (celebrationModalData.completedDay || dbState?.currentDay || 1) + 1);
            setCelebrationModalData(null);
            setBrowsingDay(nextDayNumber);
            setActiveSubTab("workout");
          }}
        />
      )}
      {/* User Exercise Swapper Modal */}
      {swappingExerciseItem && (
        <UniversalExerciseSwapperModal
          isOpen={!!swappingExerciseItem}
          onClose={() => setSwappingExerciseItem(null)}
          currentExercise={swappingExerciseItem.exercise}
          onSelectSwap={handleSwapExercise}
        />
      )}
    </div>
  );
}
