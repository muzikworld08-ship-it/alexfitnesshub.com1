import React, { useState, useEffect, useMemo, useRef } from "react";
import { useApp, isEmailAdmin } from "../context/AppContext";
import { triggerAppBack } from "../utils/backNavigation";
import { resolveAthleteTier } from "../utils/athleteContext";
import { 
  Sparkles, Heart, Trophy, Crown, Flame, Shield, Award, Calendar, 
  Check, CheckCircle2, ChevronRight, ChevronLeft, ArrowRight, Play, 
  RotateCcw, Clock, Droplets, Footprints, Moon, Apple, Activity, 
  BookOpen, Star, Dumbbell, AlertCircle, RefreshCw, BarChart3, 
  Layers, Smile, Compass, Send, CheckSquare, Plus, Minus, Info, 
  Lock, Zap, Users, MessageSquare, ExternalLink, HelpCircle
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { scrollToGifPlayer } from "../utils/scrollToGifPlayer";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { doc, getDoc } from "firebase/firestore";
import { db, isMockFirebase, safeFirestoreSetDoc, getVerifiedFirebaseUid, waitForVerifiedFirebaseUid } from "../lib/firebase";
import { 
  WomenOnboardingProfile, 
  WomenDailyWorkout, 
  WomenDailyLifestyle, 
  WomenDailyExercise, 
  PROGRAM_PHASES, 
  MILESTONE_ACHIEVEMENTS, 
  getDailyWorkoutForDay, 
  getDailyLifestyleForDay,
  WOMEN_EXERCISE_CATALOG
} from "../data/womenConfidenceProgramData";
import { SequentialWorkoutPlayer } from "./SequentialWorkoutPlayer";
import { resolveAuthenticExercise } from "../data/authoritativeExerciseMap";
import { getLocalDateKey } from "../utils/timezone";
import { subscribeScheduleOverrides } from "../utils/scheduleOverridesStore";
import WorkoutCelebrationModal from "./WorkoutCelebrationModal";
import RestDayCard from "./RestDayCard";
import CardioDayCard from "./CardioDayCard";
import UnassignedDayCard from "./UnassignedDayCard";
import { useCombinedCardioDone } from "../services/cardioDayMediaService";
import { MemberScheduleCustomizer } from "./MemberScheduleCustomizer";
import { CloudSyncStatusBadge } from "./CloudSyncStatusBadge";
import { useUniversalProgramSchedule } from "../hooks/useUniversalProgramSchedule";
import ProgramCooldownWaitingScreen from "./ProgramCooldownWaitingScreen";
import ProgramTodayStage from "./ProgramTodayStage";
import { recordDailyWorkoutCompletion, getProgramWaitState } from "../utils/programWaitManager";
import { cleanFirestoreData } from "../lib/firebase";
import { resolveExerciseFormInstructions } from "../utils/formInstructions";
import { GymPageBackdrop } from "./GymBackgroundStage";
import { ProgramHeroBanner } from "./ProgramHeroBanner";
import { useProgramCatalog } from "../hooks/useProgramCatalog";
import { formatDisplayDate } from "../utils/dateFormat";

interface WomenConfidenceProgressState {
  userId: string;
  onboarding: WomenOnboardingProfile | null;
  startDate?: string;
  dayCompletedTimestamps?: Record<number, string>; // dayNumber -> ISO timestamp
  currentDay: number;
  currentPhase: number;
  completedDays: number[];
  completedWorkouts: string[]; // e.g. "wc_day_1"
  completedExercises: Record<string, string[]>; // dayStr -> [exerciseIds]
  dailyChecklist: Record<string, {
    workout: boolean;
    steps: boolean;
    water: boolean;
    protein: boolean;
    sleep: boolean;
    confidenceChallenge: boolean;
  }>;
  dailyWaterIntake: Record<string, number>; // dateStr -> ml
  dailySteps: Record<string, number>; // dateStr -> steps
  weightLogs: { date: string; weight: number }[];
  bodyMeasurements: {
    date: string;
    waist?: number;
    hips?: number;
    thighs?: number;
    arms?: number;
  }[];
  journalEntries: {
    id: string;
    dayNumber: number;
    date: string;
    prompt: string;
    response: string;
    confidenceScore: number; // 1-10
  }[];
  achievements: string[]; // unlocked milestone ids
  streaks: {
    currentStreak: number;
    bestStreak: number;
    lastActiveDate: string;
  };
  lastStoppedWorkout: {
    dayNumber: number;
    workoutTitle: string;
    exerciseIndex: number;
    exerciseName: string;
    timestamp: string;
  };
}

const DEFAULT_CONFIDENCE_STATE: WomenConfidenceProgressState = {
  userId: "",
  onboarding: null,
  startDate: new Date().toISOString(),
  dayCompletedTimestamps: {},
  currentDay: 1,
  currentPhase: 1,
  completedDays: [],
  completedWorkouts: [],
  completedExercises: {},
  dailyChecklist: {},
  dailyWaterIntake: {},
  dailySteps: {},
  weightLogs: [],
  bodyMeasurements: [],
  journalEntries: [],
  achievements: [],
  streaks: {
    currentStreak: 0,
    bestStreak: 0,
    lastActiveDate: ""
  },
  lastStoppedWorkout: {
    dayNumber: 1,
    workoutTitle: "Day 1: Glute & Posterior Kinetic Awakening",
    exerciseIndex: 0,
    exerciseName: "Glute Bridge & Isometric Hold",
    timestamp: new Date().toISOString()
  }
};

export default function WomenConfidenceProgram() {
  const { user, setView, programProgress, updateProgramProgress, recordProgramStopPoint, markProgramWorkoutComplete, exercises } = useApp();
  const { programs: catalogPrograms } = useProgramCatalog(false);
  const womenCatalogEntry = catalogPrograms.find((p) => p.id === "women_confidence");
  
  // Program tabs
  const [activeTab, setActiveTab] = useState<
    "dashboard" | "workout" | "journey" | "lifestyle" | "nutrition" | 
    "recovery" | "reviews" | "achievements" | "measurements" | "history" | "journal"
  >("workout");

  // State Management
  const [progState, setProgState] = useState<WomenConfidenceProgressState>(DEFAULT_CONFIDENCE_STATE);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [selectedDayNumber, setSelectedDayNumber] = useState<number>(1);
  const [activeExerciseIndex, setActiveExerciseIndex] = useState<number>(0);
  const hasAutoLedRef = useRef<boolean>(false);
  const [customizerOpenTrigger, setCustomizerOpenTrigger] = useState<number>(0);
  const [isWorkoutExecutionMode, setIsWorkoutExecutionMode] = useState<boolean>(false);

  const {
    resolvedSchedule,
    memberState,
    isDayCompleted: isUniversalDayCompleted,
    completedExerciseIdSet,
    savingPreferences,
    saveWeeklySchedulePreferences,
    recordCompletedDay,
    recordCompletedExercise
  } = useUniversalProgramSchedule({
    programId: "women_confidence",
    dayNumber: selectedDayNumber,
    track: "women",
    tier: progState.onboarding?.fitnessLevel
  });
  const { cardioDone: combinedCardioDone, markCardioDone: markCombinedCardioDone } =
    useCombinedCardioDone("women_confidence", selectedDayNumber);
  
  // Workout execution state
  const [timerSeconds, setTimerSeconds] = useState<number>(45);
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(false);
  const [timerInitial, setTimerInitial] = useState<number>(45);

  // Journal state
  const [journalInput, setJournalInput] = useState<string>("");
  const [journalConfidenceScore, setJournalConfidenceScore] = useState<number>(8);
  const [journalSaveStatus, setJournalSaveStatus] = useState<string>("");

  // Measurement state
  const [inputWeight, setInputWeight] = useState<string>("");
  const [inputWaist, setInputWaist] = useState<string>("");
  const [inputHips, setInputHips] = useState<string>("");
  const [inputThighs, setInputThighs] = useState<string>("");
  const [measurementStatus, setMeasurementStatus] = useState<string>("");

  // Completion Celebration Modal
  const [showCompletionModal, setShowCompletionModal] = useState<boolean>(false);
  const [celebrationModalData, setCelebrationModalData] = useState<{
    isOpen: boolean;
    completedDay: number;
    totalDays: number;
    streakCount: number;
    caloriesBurned: number;
    exercisesCount: number;
  } | null>(null);

  // Onboarding Form State (Step 1 of 8)
  const [onboardingStep, setOnboardingStep] = useState<number>(1);
  const [onbAge, setOnbAge] = useState<number>(28);
  const [onbHeight, setOnbHeight] = useState<number>(165);
  const [onbWeight, setOnbWeight] = useState<number>(64);
  const [onbTargetWeight, setOnbTargetWeight] = useState<number>(59);
  const [onbGoal, setOnbGoal] = useState<WomenOnboardingProfile["mainGoal"]>("tone_shape");
  const [onbFocusAreas, setOnbFocusAreas] = useState<string[]>(["glutes", "core", "posture"]);
  const [onbLevel, setOnbLevel] = useState<WomenOnboardingProfile["fitnessLevel"]>("beginner");
  const [onbLocation, setOnbLocation] = useState<WomenOnboardingProfile["workoutLocation"]>("home");
  const [onbEquipment, setOnbEquipment] = useState<string[]>(["bodyweight", "bands", "dumbbells"]);
  const [onbDaysPerWeek, setOnbDaysPerWeek] = useState<number>(5);
  const [onbDuration, setOnbDuration] = useState<WomenOnboardingProfile["preferredDuration"]>("30-45");
  const [onbExperience, setOnbExperience] = useState<WomenOnboardingProfile["previousExperience"]>("occasional");
  const [onbActivity, setOnbActivity] = useState<WomenOnboardingProfile["dailyActivityLevel"]>("moderately_active");
  const [onbDiet, setOnbDiet] = useState<WomenOnboardingProfile["dietaryPreference"]>("balanced");
  const [onbSleep, setOnbSleep] = useState<number>(8);
  const [onbWater, setOnbWater] = useState<number>(2.5);
  const [onbRoutine, setOnbRoutine] = useState<WomenOnboardingProfile["lifestyleRoutine"]>("desk_job");
  const [onbLimitations, setOnbLimitations] = useState<string>("None");
  const [onbMotivation, setOnbMotivation] = useState<string>("I want to feel genuinely strong, energized, and confident in my body and mind every single day.");

  const uid = user?.uid || "guest_woman_athlete";
  const storageKey = `fit_women_confidence_${uid}`;

  // Load progress from Firestore and LocalStorage
  useEffect(() => {
    let isMounted = true;
    const loadProgress = async () => {
      let loadedState: WomenConfidenceProgressState | null = null;
      let releasedFromCache = false;
      try {
        // 1. Try local storage first for 0ms boot
        const local = localStorage.getItem(storageKey);
        if (local) {
          try {
            loadedState = JSON.parse(local);
            if (loadedState && loadedState.onboarding && isMounted) {
              setProgState(loadedState);
              setSelectedDayNumber(loadedState.lastStoppedWorkout?.dayNumber || loadedState.currentDay || 1);
              setActiveExerciseIndex(Math.max(0, loadedState.lastStoppedWorkout?.exerciseIndex || 0));
              setIsLoading(false);
              releasedFromCache = true;
            }
          } catch (e) {}
        }
        if (!releasedFromCache && isMounted) {
          setIsLoading(true);
        }

        // 2. Try Firestore if logged in (capped at 1500ms so startup never hangs)
        const authUid = !isMockFirebase ? await waitForVerifiedFirebaseUid(user?.uid) : null;
        if (authUid) {
          try {
            const docRef = doc(db, "users", authUid, "programs", "women_confidence");
            const docSnap = await Promise.race([
              getDoc(docRef),
              new Promise<null>(resolve => setTimeout(() => resolve(null), 1500))
            ]);
            if (docSnap && docSnap.exists()) {
              const remoteData = docSnap.data() as WomenConfidenceProgressState;
              loadedState = { ...DEFAULT_CONFIDENCE_STATE, ...loadedState, ...remoteData };
            }
          } catch (err) {
            console.warn("Could not fetch remote women confidence progress:", err);
          }
        }

        if (isMounted) {
          if (loadedState && loadedState.onboarding) {
            setProgState(loadedState);
            setSelectedDayNumber(loadedState.lastStoppedWorkout?.dayNumber || loadedState.currentDay || 1);
            setActiveExerciseIndex(Math.max(0, loadedState.lastStoppedWorkout?.exerciseIndex || 0));
            if (loadedState.currentDay >= 180 && loadedState.completedDays.includes(180)) {
              setShowCompletionModal(true);
            }
          } else {
            const isCompletedLocally =
              user?.uid ? localStorage.getItem(`fit_onboarding_completed_${user.uid}`) === "true" : false;
            const isUserAdmin = Boolean(user?.role === "admin" || (user?.email && isEmailAdmin(user.email)));
            const hasStats = Boolean(user && Number(user.age) > 0 && Number(user.height) > 0 && Number(user.weight) > 0);
            if (user && (user.onboardingCompleted === true || hasStats || isCompletedLocally || isUserAdmin)) {
              const tier = resolveAthleteTier(user, loadedState);
              const autoProfile: WomenOnboardingProfile = {
                age: Number((user as any).age) || onbAge,
                height: Number((user as any).height) || onbHeight,
                currentWeight: Number((user as any).weight) || onbWeight,
                targetWeight: Number((user as any).targetWeight) || onbTargetWeight,
                mainGoal: onbGoal,
                focusAreas: onbFocusAreas,
                fitnessLevel: tier === "advanced" ? "advanced" : tier === "intermediate" ? "intermediate" : "beginner",
                workoutLocation: onbLocation,
                availableEquipment: onbEquipment,
                trainingDaysPerWeek: onbDaysPerWeek,
                preferredDuration: onbDuration,
                previousExperience: onbExperience,
                dailyActivityLevel: onbActivity,
                dietaryPreference: onbDiet,
                sleepScheduleHours: onbSleep,
                currentWaterIntakeLiters: onbWater,
                lifestyleRoutine: onbRoutine,
                exerciseLimitations: onbLimitations,
                motivation: onbMotivation,
                completedAt: new Date().toISOString()
              };
              const autoState: WomenConfidenceProgressState = {
                ...DEFAULT_CONFIDENCE_STATE,
                ...(loadedState || {}),
                userId: uid,
                onboarding: autoProfile,
                startDate: loadedState?.startDate || new Date().toISOString(),
                currentDay: loadedState?.currentDay || 1,
              };
              setProgState(autoState);
              setSelectedDayNumber(autoState.lastStoppedWorkout?.dayNumber || autoState.currentDay || 1);
              setActiveExerciseIndex(Math.max(0, autoState.lastStoppedWorkout?.exerciseIndex || 0));
              persistState(autoState).catch(() => {});
            } else {
              // Brand-new user, trigger onboarding once
              setProgState({ ...DEFAULT_CONFIDENCE_STATE, userId: uid });
            }
          }
          setIsLoading(false);
        }
      } catch (err) {
        console.error("Error loading Women Confidence Program:", err);
        if (isMounted) setIsLoading(false);
      }
    };

    loadProgress();
    return () => { isMounted = false; };
  }, [uid, storageKey]);

  // Auto-lead straight to saved stopped exercise / Start Workout GIF player on open
  useEffect(() => {
    if (hasAutoLedRef.current) return;
    if (isLoading || !progState.onboarding) return;
    hasAutoLedRef.current = true;
    setActiveTab("workout");
    try {
      window.sessionStorage.removeItem("afh_focus_gif_player");
    } catch {}
    scrollToGifPlayer("women-gif-player-stage");
  }, [isLoading, progState.onboarding]);

  // Sync state to local storage and remote Firestore
  const persistState = async (newState: WomenConfidenceProgressState) => {
    setProgState(newState);
    try {
      localStorage.setItem(storageKey, JSON.stringify(newState));
      
      // Update global context programProgress
      if (updateProgramProgress) {
        updateProgramProgress("women_confidence", {
          currentDay: newState.currentDay,
          currentWeek: Math.ceil(newState.currentDay / 7),
          completedWorkoutIds: newState.completedWorkouts,
          progressPercent: Math.min(100, Math.round((newState.completedDays.length / 180) * 100)),
          lastStoppedWorkoutName: newState.lastStoppedWorkout.workoutTitle,
          lastStoppedWorkoutId: `wc-d${newState.lastStoppedWorkout.dayNumber}-ex${newState.lastStoppedWorkout.exerciseIndex + 1}`,
          lastStoppedAt: new Date().toISOString()
        });
      }

      const authUid = !isMockFirebase ? getVerifiedFirebaseUid(user?.uid) : null;
      if (authUid) {
        const docRef = doc(db, "users", authUid, "programs", "women_confidence");
        await safeFirestoreSetDoc(docRef, cleanFirestoreData(newState), { merge: true });
      }
    } catch (err) {
      console.warn("Failed to persist Women Confidence progress:", err);
    }
  };

  // Compute Today's Date String
  const todayStr = useMemo(() => getLocalDateKey(Date.now(), user?.timeZone), [user?.timeZone]);

  const [scheduleOverridesTick, setScheduleOverridesTick] = useState<number>(0);

  useEffect(() => {
    const unsub = subscribeScheduleOverrides(() => {
      setScheduleOverridesTick(t => t + 1);
    });
    return () => {
      unsub();
    };
  }, []);

  // Compute Current Workout & Lifestyle based on selectedDayNumber and profile
  const currentWorkout: WomenDailyWorkout = useMemo(() => {
    return getDailyWorkoutForDay(selectedDayNumber, progState.onboarding, exercises);
  }, [selectedDayNumber, progState.onboarding, exercises, scheduleOverridesTick]);

  const currentLifestyle: WomenDailyLifestyle = useMemo(() => {
    return getDailyLifestyleForDay(selectedDayNumber, progState.onboarding);
  }, [selectedDayNumber, progState.onboarding]);

  const activePhase = useMemo(() => {
    return PROGRAM_PHASES.find(p => selectedDayNumber >= p.startDay && selectedDayNumber <= p.endDay) || PROGRAM_PHASES[0];
  }, [selectedDayNumber]);

  // Handle Onboarding Completion
  const handleCompleteOnboarding = () => {
    const profile: WomenOnboardingProfile = {
      age: onbAge,
      height: onbHeight,
      currentWeight: onbWeight,
      targetWeight: onbTargetWeight,
      mainGoal: onbGoal,
      focusAreas: onbFocusAreas,
      fitnessLevel: onbLevel,
      workoutLocation: onbLocation,
      availableEquipment: onbEquipment,
      trainingDaysPerWeek: onbDaysPerWeek,
      preferredDuration: onbDuration,
      previousExperience: onbExperience,
      dailyActivityLevel: onbActivity,
      dietaryPreference: onbDiet,
      sleepScheduleHours: onbSleep,
      currentWaterIntakeLiters: onbWater,
      lifestyleRoutine: onbRoutine,
      exerciseLimitations: onbLimitations,
      motivation: onbMotivation,
      completedAt: new Date().toISOString()
    };

    const initialWorkout = getDailyWorkoutForDay(1, profile);

    const newState: WomenConfidenceProgressState = {
      ...DEFAULT_CONFIDENCE_STATE,
      userId: uid,
      onboarding: profile,
      currentDay: 1,
      currentPhase: 1,
      lastStoppedWorkout: {
        dayNumber: 1,
        workoutTitle: initialWorkout.title,
        exerciseIndex: 0,
        exerciseName: initialWorkout.exercises[0]?.name || "Warmup",
        timestamp: new Date().toISOString()
      },
      weightLogs: [{ date: todayStr, weight: onbWeight }]
    };

    persistState(newState);
    setSelectedDayNumber(1);
    setActiveExerciseIndex(0);
    setActiveTab("workout");
    scrollToGifPlayer("women-gif-player-stage");
  };

  // Timer Handlers
  useEffect(() => {
    let interval: any = null;
    if (isTimerRunning && timerSeconds > 0) {
      interval = setInterval(() => {
        setTimerSeconds(s => s - 1);
      }, 1000);
    } else if (timerSeconds === 0 && isTimerRunning) {
      setIsTimerRunning(false);
      // Play subtle chime if allowed
      try {
        const audio = new Audio("https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3");
        audio.volume = 0.3;
        audio.play().catch(() => {});
      } catch (e) {}
    }
    return () => clearInterval(interval);
  }, [isTimerRunning, timerSeconds]);

  const startRestTimer = (seconds: number = 45) => {
    setTimerInitial(seconds);
    setTimerSeconds(seconds);
    setIsTimerRunning(true);
  };

  // Toggle Exercise Completion
  const handleToggleExercise = (exerciseId: string) => {
    const dayKey = `day_${selectedDayNumber}`;
    const currentList = progState.completedExercises[dayKey] || [];
    const isCompleted = currentList.includes(exerciseId);

    const updatedList = isCompleted
      ? currentList.filter(id => id !== exerciseId)
      : [...currentList, exerciseId];

    const newCompletedMap = {
      ...progState.completedExercises,
      [dayKey]: updatedList
    };

    // Update last stopped exercise
    const exerciseIdx = currentWorkout.exercises.findIndex(e => e.id === exerciseId);
    const lastStopped = {
      dayNumber: selectedDayNumber,
      workoutTitle: currentWorkout.title,
      exerciseIndex: Math.max(0, exerciseIdx),
      exerciseName: currentWorkout.exercises[exerciseIdx]?.name || "Exercise",
      timestamp: new Date().toISOString()
    };

    if (recordProgramStopPoint) {
      recordProgramStopPoint("women_confidence", currentWorkout.title, `wc-d${selectedDayNumber}-ex${exerciseIdx + 1}`, selectedDayNumber);
    }

    persistState({
      ...progState,
      completedExercises: newCompletedMap,
      lastStoppedWorkout: lastStopped
    });

    if (!isCompleted) {
      recordCompletedExercise({
        id: exerciseId,
        name: currentWorkout.exercises[exerciseIdx]?.name || exerciseId,
        dayNumber: selectedDayNumber
      });
    }
  };

  // Live ticker for 24-hour progressive unlocks (runs only when dashboard & cooldown timestamps exist)
  const [nowTime, setNowTime] = useState<number>(Date.now());
  const hasActiveUnlockCooldowns = activeTab === "dashboard" && Object.keys(progState.dayCompletedTimestamps || {}).length > 0;
  useEffect(() => {
    if (!hasActiveUnlockCooldowns) return;
    const timer = setInterval(() => {
      setNowTime(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [hasActiveUnlockCooldowns]);

  // Helper to check if a specific day is unlocked
  const getDayUnlockStatus = (dayNum: number) => {
    if (dayNum <= 1) return { unlocked: true, remainingSeconds: 0, reason: "available" };
    const prevDay = dayNum - 1;
    const isPrevDone = progState.completedDays.includes(prevDay);
    if (!isPrevDone) {
      return { unlocked: false, remainingSeconds: -1, reason: "prev_incomplete" };
    }

    const prevCompletedTime = progState.dayCompletedTimestamps?.[prevDay];
    if (prevCompletedTime) {
      const unlockTargetMs = new Date(prevCompletedTime).getTime() + 24 * 60 * 60 * 1000;
      const diffMs = unlockTargetMs - nowTime;
      if (diffMs <= 0) {
        return { unlocked: true, remainingSeconds: 0, reason: "available" };
      }
      return { 
        unlocked: false, 
        remainingSeconds: Math.ceil(diffMs / 1000), 
        unlockTime: new Date(unlockTargetMs),
        reason: "timer_active" 
      };
    }

    if (progState.startDate) {
      const unlockTargetMs = new Date(progState.startDate).getTime() + (dayNum - 1) * 24 * 60 * 60 * 1000;
      const diffMs = unlockTargetMs - nowTime;
      if (diffMs <= 0) {
        return { unlocked: true, remainingSeconds: 0, reason: "available" };
      }
      return { 
        unlocked: false, 
        remainingSeconds: Math.ceil(diffMs / 1000), 
        unlockTime: new Date(unlockTargetMs),
        reason: "timer_active" 
      };
    }

    return { unlocked: true, remainingSeconds: 0, reason: "available" };
  };

  const selectedDayStatus = getDayUnlockStatus(selectedDayNumber);

  const formatCountdown = (totalSec: number) => {
    if (totalSec <= 0) return "00:00:00";
    const hours = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return `${String(hours).padStart(2, "0")}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  };

  // Complete Full Day Workout
  const handleCompleteFullDay = (dayNum: number, skipCelebrationModal = false) => {
    const workoutKey = `wc_day_${dayNum}`;
    const allExIds = currentWorkout.exercises.map(e => e.id);
    const dayKey = `day_${dayNum}`;
    const nowIso = new Date().toISOString();

    const updatedCompletedDays = Array.from(new Set([...progState.completedDays, dayNum]));
    const updatedWorkouts = Array.from(new Set([...progState.completedWorkouts, workoutKey]));
    const updatedTimestamps = {
      ...(progState.dayCompletedTimestamps || {}),
      [dayNum]: nowIso
    };
    const nextDay = Math.min(180, dayNum + 1);

    // Calculate streaks
    const currentStreak = progState.streaks.currentStreak + 1;
    const bestStreak = Math.max(progState.streaks.bestStreak, currentStreak);

    // Check Milestones
    const newAchievements = [...progState.achievements];
    MILESTONE_ACHIEVEMENTS.forEach(m => {
      if (dayNum >= m.day && !newAchievements.includes(m.id)) {
        newAchievements.push(m.id);
      }
    });

    const newState: WomenConfidenceProgressState = {
      ...progState,
      startDate: progState.startDate || nowIso,
      dayCompletedTimestamps: updatedTimestamps,
      currentDay: nextDay,
      currentPhase: Math.ceil(nextDay / 30),
      completedDays: updatedCompletedDays,
      completedWorkouts: updatedWorkouts,
      completedExercises: {
        ...progState.completedExercises,
        [dayKey]: allExIds
      },
      achievements: newAchievements,
      streaks: {
        currentStreak,
        bestStreak,
        lastActiveDate: todayStr
      },
      lastStoppedWorkout: {
        dayNumber: nextDay,
        workoutTitle: `Day ${nextDay}: Next Progression`,
        exerciseIndex: 0,
        exerciseName: "Start Workout",
        timestamp: nowIso
      }
    };

    if (markProgramWorkoutComplete) {
      markProgramWorkoutComplete("women_confidence", workoutKey, `Day ${nextDay}: Next Progression`, nextDay);
    }

    persistState(newState);

    recordDailyWorkoutCompletion("women_confidence", dayNum);
    recordCompletedDay({
      dayNumber: dayNum,
      title: resolvedSchedule.title || currentWorkout.title,
      activityType: resolvedSchedule.activityType,
      completedExerciseIds: allExIds
    });

    if (!skipCelebrationModal) {
      setCelebrationModalData({
        isOpen: true,
        completedDay: dayNum,
        totalDays: 180,
        streakCount: currentStreak,
        caloriesBurned: 320,
        exercisesCount: currentWorkout.exercises?.length || 6
      });
    }

    if (dayNum === 180) {
      setShowCompletionModal(true);
    } else {
      setSelectedDayNumber(nextDay);
    }
  };

  // Toggle Daily Checklist Item
  const handleToggleDailyHabit = (habitKey: "workout" | "steps" | "water" | "protein" | "sleep" | "confidenceChallenge") => {
    const current = progState.dailyChecklist[todayStr] || {
      workout: false,
      steps: false,
      water: false,
      protein: false,
      sleep: false,
      confidenceChallenge: false
    };

    const updated = {
      ...current,
      [habitKey]: !current[habitKey]
    };

    persistState({
      ...progState,
      dailyChecklist: {
        ...progState.dailyChecklist,
        [todayStr]: updated
      }
    });
  };

  // Water Hydration Logger
  const handleAdjustWater = (deltaMl: number) => {
    const current = progState.dailyWaterIntake[todayStr] || 0;
    const nextVal = Math.max(0, current + deltaMl);
    const targetMl = (currentLifestyle.waterTargetLiters || 2.5) * 1000;

    const checklist = progState.dailyChecklist[todayStr] || {
      workout: false,
      steps: false,
      water: false,
      protein: false,
      sleep: false,
      confidenceChallenge: false
    };

    persistState({
      ...progState,
      dailyWaterIntake: {
        ...progState.dailyWaterIntake,
        [todayStr]: nextVal
      },
      dailyChecklist: {
        ...progState.dailyChecklist,
        [todayStr]: {
          ...checklist,
          water: nextVal >= targetMl
        }
      }
    });
  };

  // Save Confidence Journal Entry
  const handleSaveJournalEntry = () => {
    if (!journalInput.trim()) return;
    const entry = {
      id: `journal_${Date.now()}`,
      dayNumber: selectedDayNumber,
      date: todayStr,
      prompt: currentLifestyle.journalPrompt,
      response: journalInput.trim(),
      confidenceScore: journalConfidenceScore
    };

    const updatedEntries = [entry, ...progState.journalEntries];
    persistState({
      ...progState,
      journalEntries: updatedEntries
    });

    setJournalInput("");
    setJournalSaveStatus("Saved to your personal confidence journal!");
    setTimeout(() => setJournalSaveStatus(""), 3000);
  };

  // Save Body Measurement
  const handleSaveMeasurement = () => {
    const w = parseFloat(inputWeight);
    const waist = parseFloat(inputWaist);
    const hips = parseFloat(inputHips);
    const thighs = parseFloat(inputThighs);

    if (isNaN(w) && isNaN(waist) && isNaN(hips) && isNaN(thighs)) return;

    let updatedWeightLogs = [...progState.weightLogs];
    if (!isNaN(w)) {
      updatedWeightLogs.push({ date: todayStr, weight: w });
    }

    const measurementEntry = {
      date: todayStr,
      waist: isNaN(waist) ? undefined : waist,
      hips: isNaN(hips) ? undefined : hips,
      thighs: isNaN(thighs) ? undefined : thighs
    };

    const updatedMeasurements = [measurementEntry, ...progState.bodyMeasurements];

    persistState({
      ...progState,
      weightLogs: updatedWeightLogs,
      bodyMeasurements: updatedMeasurements
    });

    setInputWeight("");
    setInputWaist("");
    setInputHips("");
    setInputThighs("");
    setMeasurementStatus("Measurements recorded successfully!");
    setTimeout(() => setMeasurementStatus(""), 3000);
  };

  // ----------------------------------------------------
  // ONBOARDING WIZARD RENDERER
  // ----------------------------------------------------
  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F7F7F7] dark:bg-black flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-full border-4 border-[#E5E5E5] dark:border-neutral-800 border-t-[#E53935] animate-spin mb-4" />
        <h2 className="text-xl font-bold text-[#171717] dark:text-white">Loading Women Confidence Program...</h2>
        <p className="text-sm text-[#555555] dark:text-neutral-400 mt-1">Calibrating your 180-day personalized coaching journey...</p>
      </div>
    );
  }

  if (!progState.onboarding) {
    return (
      <div className="min-h-screen bg-[#F7F7F7] dark:bg-[#0A0A0A] text-[#171717] dark:text-white py-6 sm:py-8 px-3 sm:px-6">
        <div className="max-w-4xl mx-auto space-y-6">
          <ProgramHeroBanner
            title={womenCatalogEntry?.title || "Women Confidence Program"}
            shortDescription={
              womenCatalogEntry?.shortDescription ||
              "Progressive strength and fitness training for women."
            }
            heroImageUrl={womenCatalogEntry?.heroImageUrl || "/assets/programs/women-confidence.jpg"}
            fallbackImageUrl="/assets/programs/women-confidence.jpg"
            duration={womenCatalogEntry?.duration || "180 Days"}
            difficulty={womenCatalogEntry?.difficulty || "All Levels"}
            isPremium={Boolean(womenCatalogEntry?.isPremium)}
            enrolled={false}
            onBackToChallenges={() => triggerAppBack()}
            onPrimaryCta={() => document.getElementById("women-onboarding-card")?.scrollIntoView({ behavior: "smooth", block: "start" })}
            primaryCtaLabel="Start Setup"
          />

          {/* Step Progress Indicator */}
          <div className="max-w-md mx-auto">
            <div className="flex items-center justify-between text-xs font-bold text-[#8A6D12] dark:text-[#F4D06F] mb-2">
              <span>STEP {onboardingStep} OF 8</span>
              <span>{Math.round((onboardingStep / 8) * 100)}% COMPLETE</span>
            </div>
            <div className="w-full h-2.5 bg-[#E5E5E5] dark:bg-neutral-900 border border-[#D4D4D4] dark:border-neutral-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#E10600] to-[#D4AF37] transition-all duration-300 rounded-full"
                style={{ width: `${(onboardingStep / 8) * 100}%` }}
              />
            </div>
          </div>

          {/* Onboarding Card */}
          <div id="women-onboarding-card" className="bg-white dark:bg-[#141414] rounded-3xl shadow-sm border border-black/10 dark:border-[#242424] p-6 sm:p-8">
            <AnimatePresence mode="wait">
              {/* STEP 1: Biometrics & Target */}
              {onboardingStep === 1 && (
                <motion.div
                  key="step1"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="text-2xl font-bold text-[#171717] dark:text-white">Your Biometrics & Target</h2>
                    <p className="text-sm text-[#555555] dark:text-neutral-400 mt-1">This calibrates your baseline hydration, calorie expenditure, and training volume.</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-1">Age</label>
                      <input 
                        type="number"
                        min="16"
                        max="85"
                        value={onbAge}
                        onChange={e => setOnbAge(Number(e.target.value))}
                        className="w-full min-h-[44px] px-4 py-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935] focus:outline-none font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-1">Height (cm)</label>
                      <input 
                        type="number"
                        min="120"
                        max="220"
                        value={onbHeight}
                        onChange={e => setOnbHeight(Number(e.target.value))}
                        className="w-full min-h-[44px] px-4 py-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935] focus:outline-none font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-1">Current Weight (kg)</label>
                      <input 
                        type="number"
                        min="35"
                        max="200"
                        step="0.5"
                        value={onbWeight}
                        onChange={e => setOnbWeight(Number(e.target.value))}
                        className="w-full min-h-[44px] px-4 py-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935] focus:outline-none font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-1">Target Weight (kg, optional)</label>
                      <input 
                        type="number"
                        min="35"
                        max="200"
                        step="0.5"
                        value={onbTargetWeight}
                        onChange={e => setOnbTargetWeight(Number(e.target.value))}
                        className="w-full min-h-[44px] px-4 py-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935] focus:outline-none font-semibold"
                      />
                    </div>
                  </div>
                </motion.div>
              )}

              {/* STEP 2: Primary Goal */}
              {onboardingStep === 2 && (
                <motion.div
                  key="step2"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="text-2xl font-bold text-[#171717] dark:text-white">What is your primary goal?</h2>
                    <p className="text-sm text-[#555555] dark:text-neutral-400 mt-1">Select the main outcome you want to accomplish in this 180-day transformation.</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { id: "tone_shape", label: "Tone & Shape", desc: "Sculpt lean athletic contours", icon: Sparkles },
                      { id: "burn_fat", label: "Burn Fat & Lean Out", desc: "Accelerate fat oxidation safely", icon: Flame },
                      { id: "build_curves", label: "Build Curves & Glutes", desc: "Posterior chain hypertrophy", icon: Heart },
                      { id: "increase_strength", label: "Increase Strength", desc: "Lift heavier with confidence", icon: Dumbbell },
                      { id: "lose_weight", label: "Lose Weight", desc: "Gradual, sustainable loss", icon: Activity },
                      { id: "improve_fitness", label: "Improve Stamina & Fit", desc: "Cardiovascular energy", icon: Zap },
                      { id: "build_muscle", label: "Build Lean Muscle", desc: "Increase lean body mass", icon: Shield },
                      { id: "maintain_weight", label: "Maintain & Rebalance", desc: "Body recomposition", icon: CheckCircle2 },
                      { id: "improve_health", label: "Improve Overall Health", desc: "Vitality, posture & sleep", icon: Star }
                    ].map(g => {
                      const Icon = g.icon;
                      const isSelected = onbGoal === g.id;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setOnbGoal(g.id as any)}
                          className={`p-4 rounded-xl border text-left transition-all flex flex-col justify-between cursor-pointer ${
                            isSelected 
                              ? "border-[#E53935] bg-[#E53935]/10 dark:bg-[#E53935]/15 ring-2 ring-[#E53935]/50" 
                              : "border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600 bg-[#F7F7F7] dark:bg-[#18181D]"
                          }`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <Icon className={`w-5 h-5 ${isSelected ? "text-[#E53935]" : "text-[#555555] dark:text-neutral-400"}`} />
                            {isSelected && <Check className="w-4 h-4 text-[#E53935]" />}
                          </div>
                          <div>
                            <div className="font-bold text-sm text-[#171717] dark:text-white">{g.label}</div>
                            <div className="text-xs text-[#555555] dark:text-neutral-400 mt-0.5">{g.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}

              {/* STEP 3: Focus Areas */}
              {onboardingStep === 3 && (
                <motion.div
                  key="step3"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="text-2xl font-bold text-[#171717] dark:text-white">Which body areas do you want to emphasize?</h2>
                    <p className="text-sm text-[#555555] dark:text-neutral-400 mt-1">Select all that apply. (Fat loss is whole-body, but resistance training sculpts target muscles).</p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {[
                      { id: "glutes", label: "Glutes & Hips" },
                      { id: "core", label: "Core & Waistline" },
                      { id: "legs", label: "Legs & Thighs" },
                      { id: "posture", label: "Posture & Spine" },
                      { id: "back", label: "Upper & Mid Back" },
                      { id: "shoulders", label: "Shoulders" },
                      { id: "arms", label: "Arms & Triceps" },
                      { id: "full_body", label: "Full Body Balance" }
                    ].map(area => {
                      const isSelected = onbFocusAreas.includes(area.id);
                      return (
                        <button
                          key={area.id}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setOnbFocusAreas(onbFocusAreas.filter(a => a !== area.id));
                            } else {
                              setOnbFocusAreas([...onbFocusAreas, area.id]);
                            }
                          }}
                          className={`min-h-[48px] p-4 rounded-xl border text-center font-bold text-sm transition-all cursor-pointer ${
                            isSelected 
                              ? "border-[#E53935] bg-[#E53935]/15 text-[#171717] dark:text-white ring-2 ring-[#E53935]/50" 
                              : "border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600 text-[#333333] dark:text-neutral-300 bg-[#F7F7F7] dark:bg-[#18181D]"
                          }`}
                        >
                          {area.label}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}

              {/* STEP 4: Fitness Level */}
              {onboardingStep === 4 && (
                <motion.div
                  key="step4"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="text-2xl font-bold text-[#171717] dark:text-white">Your Current Fitness Level</h2>
                    <p className="text-sm text-[#555555] dark:text-neutral-400 mt-1">This sets your starting volume, modification tiers, and rest pacing.</p>
                  </div>

                  <div className="space-y-3">
                    {[
                      {
                        id: "beginner",
                        title: "Beginner",
                        desc: "New to lifting or returning after a long break. Focus on mastering form, kinetic cues, and fundamental mobility."
                      },
                      {
                        id: "intermediate",
                        title: "Intermediate",
                        desc: "Comfortable with basic dumbbell exercises and squat/hinge patterns. Ready for moderate progressive overload."
                      },
                      {
                        id: "advanced",
                        title: "Advanced",
                        desc: "Consistent strength trainer looking for high-density sculpting, tempo variations, and peak physical conditioning."
                      }
                    ].map(lvl => {
                      const isSelected = onbLevel === lvl.id;
                      return (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => setOnbLevel(lvl.id as any)}
                          className={`w-full p-4 rounded-xl border text-left transition-all cursor-pointer ${
                            isSelected 
                              ? "border-[#E53935] bg-[#E53935]/10 dark:bg-[#E53935]/15 ring-2 ring-[#E53935]/50" 
                              : "border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600 bg-[#F7F7F7] dark:bg-[#18181D]"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-base text-[#171717] dark:text-white">{lvl.title}</span>
                            {isSelected && <Check className="w-5 h-5 text-[#E53935]" />}
                          </div>
                          <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1">{lvl.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}

              {/* STEP 5: Location & Equipment */}
              {onboardingStep === 5 && (
                <motion.div
                  key="step5"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="text-2xl font-bold text-[#171717] dark:text-white">Workout Location & Available Equipment</h2>
                    <p className="text-sm text-[#555555] dark:text-neutral-400 mt-1">We will only assign exercises using equipment you actually have.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-2">Where will you train?</label>
                    <div className="grid grid-cols-3 gap-3">
                      {[
                        { id: "home", label: "Home" },
                        { id: "gym", label: "Gym" },
                        { id: "both", label: "Both" }
                      ].map(loc => (
                        <button
                          key={loc.id}
                          type="button"
                          onClick={() => setOnbLocation(loc.id as any)}
                          className={`min-h-[44px] p-3 rounded-xl border text-center font-bold text-sm cursor-pointer ${
                            onbLocation === loc.id 
                              ? "border-[#E53935] bg-[#E53935]/15 text-[#171717] dark:text-white ring-2 ring-[#E53935]/50" 
                              : "border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300"
                          }`}
                        >
                          {loc.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-2">Available Equipment (Select all that apply)</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {[
                        { id: "bodyweight", label: "Bodyweight / Mat" },
                        { id: "bands", label: "Resistance Bands" },
                        { id: "dumbbells", label: "Dumbbells" },
                        { id: "kettlebells", label: "Kettlebells" },
                        { id: "barbell", label: "Barbell & Plates" },
                        { id: "gym_machines", label: "Gym Machines & Cables" }
                      ].map(eq => {
                        const isSelected = onbEquipment.includes(eq.id);
                        return (
                          <button
                            key={eq.id}
                            type="button"
                            onClick={() => {
                              if (isSelected) {
                                setOnbEquipment(onbEquipment.filter(e => e !== eq.id));
                              } else {
                                setOnbEquipment([...onbEquipment, eq.id]);
                              }
                            }}
                            className={`min-h-[44px] p-3 rounded-xl border text-center text-xs font-bold cursor-pointer ${
                              isSelected 
                                ? "border-[#E53935] bg-[#E53935]/15 text-[#171717] dark:text-white" 
                                : "border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300"
                            }`}
                          >
                            {eq.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </motion.div>
              )}

              {/* STEP 6: Schedule & Duration */}
              {onboardingStep === 6 && (
                <motion.div
                  key="step6"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="text-2xl font-bold text-[#171717] dark:text-white">Training Schedule & Duration</h2>
                    <p className="text-sm text-[#555555] dark:text-neutral-400 mt-1">Realistic consistency beats short-lived extremes every time.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-2">
                      Training Days Per Week: <span className="text-[#8A6D12] dark:text-[#D4AF37] font-extrabold">{onbDaysPerWeek} Days</span>
                    </label>
                    <div className="grid grid-cols-4 gap-3">
                      {[3, 4, 5, 6].map(days => (
                        <button
                          key={days}
                          type="button"
                          onClick={() => setOnbDaysPerWeek(days)}
                          className={`min-h-[44px] p-3 rounded-xl border text-center font-bold text-sm cursor-pointer ${
                            onbDaysPerWeek === days 
                              ? "border-[#E53935] bg-[#E53935]/15 text-[#171717] dark:text-white ring-2 ring-[#E53935]/50" 
                              : "border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300"
                          }`}
                        >
                          {days} Days
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-2">Preferred Workout Duration</label>
                    <div className="grid grid-cols-3 gap-3">
                      {[
                        { id: "20-30", label: "20 - 30 min", desc: "High efficiency" },
                        { id: "30-45", label: "30 - 45 min", desc: "Optimal balance" },
                        { id: "45-60", label: "45 - 60 min", desc: "Comprehensive" }
                      ].map(dur => (
                        <button
                          key={dur.id}
                          type="button"
                          onClick={() => setOnbDuration(dur.id as any)}
                          className={`min-h-[48px] p-3 rounded-xl border text-center cursor-pointer ${
                            onbDuration === dur.id 
                              ? "border-[#E53935] bg-[#E53935]/15 text-[#171717] dark:text-white ring-2 ring-[#E53935]/50" 
                              : "border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300"
                          }`}
                        >
                          <div className="font-bold text-sm">{dur.label}</div>
                          <div className="text-xs text-[#555555] dark:text-neutral-400">{dur.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}

              {/* STEP 7: Lifestyle, Sleep & Hydration */}
              {onboardingStep === 7 && (
                <motion.div
                  key="step7"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="text-2xl font-bold text-[#171717] dark:text-white">Lifestyle, Sleep & Hydration Baseline</h2>
                    <p className="text-sm text-[#555555] dark:text-neutral-400 mt-1">Recovery and daily habits account for over 70% of long-term body recomposition.</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-1">Daily Activity Level</label>
                      <select
                        value={onbActivity}
                        onChange={e => setOnbActivity(e.target.value as any)}
                        className="w-full min-h-[44px] px-4 py-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935] font-semibold"
                      >
                        <option value="sedentary">Sedentary (Desk Job / Mostly Sitting)</option>
                        <option value="lightly_active">Lightly Active (Some walking)</option>
                        <option value="moderately_active">Moderately Active (Active during day)</option>
                        <option value="very_active">Very Active (Physical work / High steps)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-1">Dietary Preference</label>
                      <select
                        value={onbDiet}
                        onChange={e => setOnbDiet(e.target.value as any)}
                        className="w-full min-h-[44px] px-4 py-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935] font-semibold"
                      >
                        <option value="balanced">Balanced Whole Foods</option>
                        <option value="high_protein">High Protein Focus</option>
                        <option value="plant_based">Plant-Based / Vegetarian</option>
                        <option value="pescatarian">Pescatarian</option>
                        <option value="intermittent_fasting">Intermittent Fasting (16:8)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-1">Average Sleep (Hours/night)</label>
                      <input 
                        type="number"
                        min="4"
                        max="12"
                        value={onbSleep}
                        onChange={e => setOnbSleep(Number(e.target.value))}
                        className="w-full min-h-[44px] px-4 py-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white font-semibold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-1">Current Water Intake (Liters/day)</label>
                      <input 
                        type="number"
                        step="0.5"
                        min="0.5"
                        max="6"
                        value={onbWater}
                        onChange={e => setOnbWater(Number(e.target.value))}
                        className="w-full min-h-[44px] px-4 py-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white font-semibold"
                      />
                    </div>
                  </div>
                </motion.div>
              )}

              {/* STEP 8: Limitations & Motivation */}
              {onboardingStep === 8 && (
                <motion.div
                  key="step8"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="text-2xl font-bold text-[#171717] dark:text-white">Safety, Limitations & Deep Motivation</h2>
                    <p className="text-sm text-[#555555] dark:text-neutral-400 mt-1">We tailor exercise modifications around your joints and personal reasons for joining.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-1">Any injuries or joint limitations? (Optional)</label>
                    <input 
                      type="text"
                      placeholder="e.g. Mild lower back sensitivity, sensitive left knee, or None"
                      value={onbLimitations}
                      onChange={e => setOnbLimitations(e.target.value)}
                      className="w-full min-h-[44px] px-4 py-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white font-semibold focus:ring-2 focus:ring-[#E53935]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-1">Your Deep Motivation (Why are you doing this 180-day journey?)</label>
                    <textarea 
                      rows={3}
                      value={onbMotivation}
                      onChange={e => setOnbMotivation(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white font-semibold focus:ring-2 focus:ring-[#E53935] text-sm"
                      placeholder="e.g. I want to build true physical strength, stand with radiant confidence, and prove to myself what I am capable of."
                    />
                  </div>

                  {/* Safety & Medical Notice */}
                  <div className="p-4 rounded-xl bg-[#E53935]/10 border border-[#E53935]/30 text-xs text-[#333333] dark:text-neutral-300 space-y-1">
                    <div className="font-bold text-[#8A6D12] dark:text-[#F4D06F] flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 text-[#E53935]" /> Responsible Coaching & Medical Guidance Notice
                    </div>
                    <p>
                      The Women Confidence Program promotes balanced, progressive training without extreme calorie starvation or unsafe deficits. Women with medical conditions, pregnancy, postpartum recovery, or injuries should obtain professional medical clearance before following physical exercise routines.
                    </p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Stepper Navigation Buttons */}
            <div className="mt-8 pt-6 border-t border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between">
              {onboardingStep > 1 ? (
                <button
                  type="button"
                  onClick={() => setOnboardingStep(s => s - 1)}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl border border-[#D4D4D4] dark:border-neutral-700 bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-neutral-200 font-bold text-sm hover:bg-[#E5E5E5] dark:hover:bg-neutral-800 flex items-center gap-2 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" /> Back
                </button>
              ) : <div />}

              {onboardingStep < 8 ? (
                <button
                  type="button"
                  onClick={() => setOnboardingStep(s => s + 1)}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white font-bold text-sm shadow-md flex items-center gap-2 cursor-pointer"
                >
                  Continue <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCompleteOnboarding}
                  className="min-h-[44px] px-8 py-3 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white font-extrabold text-sm shadow-lg flex items-center gap-2 hover:scale-[1.02] transition-transform cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" /> Launch My 180-Day Program
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // RETURNING USER EXPERIENCE: MAIN PROGRAM DASHBOARD
  // ----------------------------------------------------
  const completedPercent = Math.min(100, Math.round((progState.completedDays.length / 180) * 100));
  const isSelectedDayCompleted = progState.completedDays.includes(selectedDayNumber);
  const currentDayWaterMl = progState.dailyWaterIntake[todayStr] || 0;
  const currentDaySteps = progState.dailySteps[todayStr] || (progState.dailyChecklist[todayStr]?.steps ? currentLifestyle.stepTarget : 0);

  const showExecutionMode = isWorkoutExecutionMode && activeTab === "workout";
  const shouldShowWomenStage = (): boolean => !showExecutionMode;

  if (shouldShowWomenStage()) {
    const wcWait = getProgramWaitState("women_confidence", user?.timeZone);
    const isWcStrictLocked = Boolean(
      wcWait.isWaiting && wcWait.completedDay > 0
    );
    const isLegacyRestDay =
      currentWorkout.dayType === "rest" ||
      currentWorkout.dayType === "active_recovery" ||
      currentWorkout.title.toLowerCase().includes("rest") ||
      currentWorkout.title.toLowerCase().includes("recovery") ||
      currentWorkout.focus.toLowerCase().includes("rest");
    const isLegacyCardioDay =
      currentWorkout.dayType === "walking" ||
      currentWorkout.title.toLowerCase().includes("cardio") ||
      currentWorkout.focus.toLowerCase().includes("cardio") ||
      currentWorkout.title.toLowerCase().includes("walk") ||
      currentWorkout.title.toLowerCase().includes("run");
    const wcExercises =
      resolvedSchedule.isMemberCustomized && resolvedSchedule.workoutExercises.length > 0
        ? resolvedSchedule.workoutExercises
        : currentWorkout.exercises;
    return (
      <div className="min-h-[calc(100dvh-var(--header-h,3.75rem)-var(--nav-h,3.75rem)-var(--safe-top,0px)-var(--safe-bottom,0px))] w-full flex flex-col justify-center bg-transparent">
        <GymPageBackdrop tone="obsidian" />
        <ProgramTodayStage
          programId="women_confidence"
          programName={womenCatalogEntry?.title || "Women Confidence Program"}
          dayNumber={selectedDayNumber}
          totalDays={180}
          weekdayLabel={resolvedSchedule.weekdayLabel}
          dateKey={resolvedSchedule.dateKey}
          exerciseCount={wcExercises.length}
          isCompleted={isSelectedDayCompleted || isUniversalDayCompleted}
          isLockedCooldown={isWcStrictLocked}
          completedDay={wcWait.completedDay}
          nextDay={wcWait.nextDay}
          nextUnlockAt={wcWait.nextUnlockAt}
          onUnlocked={() => setSelectedDayNumber(wcWait.nextDay)}
          isRestDay={resolvedSchedule.isRestDay || (!resolvedSchedule.isMemberCustomized && isLegacyRestDay)}
          restNotes={resolvedSchedule.restNotes}
          isCardioOnly={resolvedSchedule.isCardioOnly || (!resolvedSchedule.isMemberCustomized && isLegacyCardioDay)}
          cardioDistanceKm={5}
          cardioNotes={resolvedSchedule.cardioPlan?.notes}
          isCombined={Boolean(resolvedSchedule.isCombined)}
          combinedCardioDone={combinedCardioDone}
          onFinishCardio={markCombinedCardioDone}
          onCompleteSpecialDay={() => handleCompleteFullDay(selectedDayNumber)}
          onCustomizeSchedule={() => setCustomizerOpenTrigger((c) => c + 1)}
          nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
          nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
          onStartWorkout={() => {
            setActiveTab("workout");
            setIsWorkoutExecutionMode(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onChatWithCoach={() => setView("coach")}
          coachDescription="Need a modification, macro advice, or confidence coaching for today's session? Chat with your AI coach using your progress metrics."
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-transparent text-white pb-20 pt-3 sm:pt-6 px-2 sm:px-6 max-w-5xl mx-auto w-full overflow-x-hidden space-y-5 sm:space-y-6">
      <GymPageBackdrop tone="obsidian" />

      {!showExecutionMode && (
        <>
      {/* Unobstructed Program Hero Banner */}
      <ProgramHeroBanner
        title={womenCatalogEntry?.title || "Women Confidence Program"}
        shortDescription={
          womenCatalogEntry?.shortDescription ||
          "Progressive strength and fitness training for women."
        }
        heroImageUrl={womenCatalogEntry?.heroImageUrl || "/assets/programs/women-confidence.jpg"}
        fallbackImageUrl="/assets/programs/women-confidence.jpg"
        duration={womenCatalogEntry?.duration || "180 Days"}
        difficulty={womenCatalogEntry?.difficulty || "All Levels"}
        isPremium={Boolean(womenCatalogEntry?.isPremium)}
        enrolled={true}
        currentDay={progState.currentDay}
        progressPercent={completedPercent}
        onBackToChallenges={() => triggerAppBack()}
        onPrimaryCta={() => {
          setActiveTab("workout");
          setIsWorkoutExecutionMode(true);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        primaryCtaLabel={`Start Workout • Day ${selectedDayNumber}`}
      />

      {/* Compact Stats & Phase Strip */}
      <div className="rounded-2xl border border-[var(--border)] dark:border-[#242424] bg-[var(--surface)] dark:bg-[#141414] p-3.5 sm:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-black uppercase tracking-wider text-[#E10600]">
            Phase {activePhase.phaseNumber} of 6 · {activePhase.title}
          </span>
          <CloudSyncStatusBadge compact />
        </div>

        <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-4 w-full md:w-auto">
          <div className="text-center px-2 sm:px-3 border-r border-[var(--border)] dark:border-neutral-800">
            <div className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 font-medium">Progress</div>
            <div className="text-base sm:text-lg font-black text-white">{completedPercent}%</div>
          </div>
          <div className="text-center px-2 sm:px-3 border-r border-[var(--border)] dark:border-neutral-800">
            <div className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 font-medium">Streak</div>
            <div className="text-base sm:text-lg font-black text-[#D4AF37] flex items-center justify-center gap-1">
              <Flame className="w-3.5 h-3.5 fill-[#D4AF37] shrink-0" /> {progState.streaks.currentStreak}d
            </div>
          </div>
          <div className="text-center px-2 sm:px-3">
            <div className="text-[11px] text-[var(--text-muted)] dark:text-neutral-400 font-medium">Days Done</div>
            <div className="text-base sm:text-lg font-black text-white">{progState.completedDays.length}/180</div>
          </div>
        </div>
      </div>

      {/* Program Navigation Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-4 sm:mb-6 scrollbar-none border-b border-[var(--border)] dark:border-neutral-800 w-full max-w-full touch-pan-x">
        {[
          { id: "dashboard", label: "Daily Dashboard", icon: Sparkles },
          { id: "workout", label: `Day ${selectedDayNumber} Workout`, icon: Dumbbell },
          { id: "journey", label: "180 Day Journey", icon: Layers },
          { id: "lifestyle", label: "Daily Lifestyle", icon: Heart },
          { id: "nutrition", label: "Nutrition Matrix", icon: Apple },
          { id: "recovery", label: "Recovery & Sleep", icon: Moon },
          { id: "reviews", label: "Progress Reports", icon: BarChart3 },
          { id: "achievements", label: "Achievements", icon: Trophy },
          { id: "measurements", label: "Measurements", icon: Activity },
          { id: "journal", label: "Confidence Journal", icon: BookOpen }
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id as any);
                if (tab.id === "workout") {
                  scrollToGifPlayer("women-gif-player-stage");
                }
              }}
              className={`min-h-[44px] flex items-center gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm whitespace-nowrap transition-all flex-shrink-0 cursor-pointer ${
                isActive 
                  ? "bg-[#E53935] text-white shadow-sm" 
                  : "bg-[var(--surface)] dark:bg-[#121216] text-neutral-400 hover:text-white border border-[var(--border)] dark:border-neutral-800 hover:border-neutral-700"
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? "text-white" : "text-[var(--text-muted)] dark:text-neutral-400"}`} />
              {tab.label}
            </button>
          );
        })}
      </div>
        </>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 1: DAILY DASHBOARD */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === "dashboard" && (
        <div className="space-y-6 w-full min-w-0">
          {/* Continue Journey Hero Action */}
          <div className="bg-white dark:bg-[#121216] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 p-4 sm:p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm dark:shadow-lg w-full">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#8A6D12] dark:text-[#D4AF37] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 flex-shrink-0" /> Resume Where You Stopped
              </div>
              <h2 className="text-lg sm:text-xl md:text-2xl font-black text-[#171717] dark:text-white break-words">
                DAY {String(selectedDayNumber).padStart(2, "0")} / 180: {resolvedSchedule.isMemberCustomized && resolvedSchedule.title ? resolvedSchedule.title : currentWorkout.title}
              </h2>
              <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400 break-words">
                Focus: <span className="font-bold text-[#171717] dark:text-white">{currentWorkout.focus}</span> • {currentWorkout.estimatedMinutes} Mins • {resolvedSchedule.isMemberCustomized ? resolvedSchedule.activityType : `${currentWorkout.exercises.length} Drills`}
              </p>
            </div>

            <div className="flex items-center gap-3 w-full md:w-auto flex-shrink-0">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("workout");
                  setIsWorkoutExecutionMode(true);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="w-full md:w-auto min-h-[44px] px-6 py-3 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 hover:scale-[1.02] transition-transform cursor-pointer"
              >
                <Play className="w-4 h-4 fill-white" /> Start Today's Workout
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 w-full">
            {/* Left 2 Cols: Today's Workout & Lifestyle Checklist */}
            <div className="lg:col-span-2 space-y-6 w-full min-w-0">
              {/* Daily Checklist */}
              <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-base sm:text-lg font-extrabold text-[#171717] dark:text-white flex items-center gap-2">
                    <CheckSquare className="w-5 h-5 text-[#E53935] flex-shrink-0" /> Today's Confidence Checklist
                  </h3>
                  <span className="text-xs font-semibold text-[#555555] dark:text-neutral-400">{todayStr}</span>
                </div>

                <div className="space-y-2.5 sm:space-y-3">
                  {[
                    { key: "workout", label: `Complete Day ${selectedDayNumber} Workout (${currentWorkout.focus})`, icon: Dumbbell },
                    { key: "steps", label: `Hit ${currentLifestyle.stepTarget.toLocaleString()} Daily Steps`, icon: Footprints },
                    { key: "water", label: `Drink ${currentLifestyle.waterTargetLiters}L Hydration Target`, icon: Droplets },
                    { key: "protein", label: `25g+ Protein per meal & Colorful Greens`, icon: Apple },
                    { key: "sleep", label: `${currentLifestyle.sleepTargetHours} Hours Restorative Sleep & Night Wind-down`, icon: Moon },
                    { key: "confidenceChallenge", label: `Daily Confidence Challenge: ${currentLifestyle.confidenceChallenge.title}`, icon: Sparkles }
                  ].map(item => {
                    const habitKey = item.key as "workout" | "steps" | "water" | "protein" | "sleep" | "confidenceChallenge";
                    const isChecked = Boolean(progState.dailyChecklist[todayStr]?.[habitKey]);
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.key}
                        onClick={() => handleToggleDailyHabit(habitKey)}
                        className={`flex items-center justify-between p-3 sm:p-3.5 min-h-[48px] rounded-xl border cursor-pointer transition-all gap-3 ${
                          isChecked 
                            ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-500/40 text-emerald-800 dark:text-emerald-200" 
                            : "bg-[#F7F7F7] dark:bg-[#18181D] border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-700 text-[#171717] dark:text-neutral-200"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <div className={`w-5 h-5 sm:w-6 sm:h-6 rounded-lg flex items-center justify-center border transition-all flex-shrink-0 ${
                            isChecked ? "bg-emerald-600 border-emerald-500 text-white" : "border-[#D4D4D4] dark:border-neutral-700 bg-white dark:bg-black text-transparent"
                          }`}>
                            <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                          </div>
                          <span className={`text-xs sm:text-sm font-semibold break-words ${isChecked ? "line-through text-[#737373] dark:text-neutral-500" : ""}`}>
                            {item.label}
                          </span>
                        </div>
                        <Icon className={`w-4 h-4 flex-shrink-0 ${isChecked ? "text-emerald-600 dark:text-emerald-400" : "text-[#555555] dark:text-neutral-400"}`} />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Confidence Challenge of the Day */}
              <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#D4AF37]/40 dark:border-[#D4AF37]/30 shadow-sm dark:shadow-lg w-full">
                <div className="flex items-center gap-2 text-[#8A6D12] dark:text-[#D4AF37] text-xs font-bold uppercase tracking-wider mb-2">
                  <Star className="w-4 h-4 fill-[#D4AF37] text-[#D4AF37] flex-shrink-0" /> Daily Mindset & Confidence Challenge
                </div>
                <h3 className="text-lg sm:text-xl font-bold text-[#171717] dark:text-white mb-2 break-words">
                  {currentLifestyle.confidenceChallenge.title}
                </h3>
                <p className="text-xs sm:text-sm text-[#333333] dark:text-neutral-300 leading-relaxed mb-4 break-words">
                  "{currentLifestyle.confidenceChallenge.prompt}"
                </p>
                <div className="p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs text-[#171717] dark:text-neutral-200 font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#E53935] flex-shrink-0" />
                  <span className="break-words">Action Step: {currentLifestyle.confidenceChallenge.action}</span>
                </div>
              </div>
            </div>

            {/* Right Col: Hydration, Steps, and Quick Coaching */}
            <div className="space-y-6 w-full min-w-0">
              {/* Hydration Tracker */}
              <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="font-bold text-[#171717] dark:text-white text-sm flex items-center gap-2">
                    <Droplets className="w-4 h-4 text-cyan-600 dark:text-cyan-400 flex-shrink-0" /> Hydration Tracker
                  </h4>
                  <span className="text-xs font-bold text-cyan-700 dark:text-cyan-400">
                    {(currentDayWaterMl / 1000).toFixed(1)} / {currentLifestyle.waterTargetLiters} L
                  </span>
                </div>

                {/* Visual Water Gauge */}
                <div className="w-full h-3 bg-[#E5E5E5] dark:bg-black rounded-full overflow-hidden mb-4 border border-[#D4D4D4] dark:border-neutral-800">
                  <div 
                    className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, (currentDayWaterMl / (currentLifestyle.waterTargetLiters * 1000)) * 100)}%` }}
                  />
                </div>

                <div className="grid grid-cols-3 gap-2 w-full">
                  <button
                    type="button"
                    onClick={() => handleAdjustWater(-250)}
                    className="min-h-[44px] py-2 px-2 rounded-xl border border-[#D4D4D4] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-xs font-bold text-[#171717] dark:text-neutral-300 hover:bg-[#E5E5E5] dark:hover:bg-neutral-800 flex items-center justify-center gap-1 min-w-0 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5 flex-shrink-0" /> 250ml
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdjustWater(250)}
                    className="min-h-[44px] py-2 px-2 rounded-xl bg-cyan-50 dark:bg-cyan-950/50 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30 text-xs font-bold hover:bg-cyan-100 dark:hover:bg-cyan-900/50 flex items-center justify-center gap-1 min-w-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 flex-shrink-0" /> 250ml
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAdjustWater(500)}
                    className="min-h-[44px] py-2 px-2 rounded-xl bg-[#E53935] text-white text-xs font-bold hover:bg-[#C62828] flex items-center justify-center gap-1 shadow-sm min-w-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 flex-shrink-0" /> 500ml
                  </button>
                </div>
              </div>

              {/* Coaching Cue */}
              <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-3 w-full">
                <div className="flex items-center gap-2 text-xs font-bold uppercase text-[#8A6D12] dark:text-[#D4AF37]">
                  <Sparkles className="w-4 h-4 text-[#D4AF37] flex-shrink-0" /> Coach Alex's Tip for Today
                </div>
                <p className="text-xs sm:text-sm text-[#333333] dark:text-neutral-300 italic leading-relaxed break-words">
                  "{currentWorkout.coachingCue}"
                </p>
                <div className="pt-2 border-t border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between text-xs text-[#555555] dark:text-neutral-400">
                  <span>Phase {activePhase.phaseNumber}: {activePhase.title}</span>
                  <span className="font-semibold text-[#E53935]">{currentWorkout.intensity} Intensity</span>
                </div>
              </div>

              {/* Quick Jump to Milestone */}
              <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
                <h4 className="font-bold text-[#171717] dark:text-white text-sm mb-3 flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-[#D4AF37] flex-shrink-0" /> Next Milestone Unlocked
                </h4>
                {(() => {
                  const nextMilestone = MILESTONE_ACHIEVEMENTS.find(m => m.day > progState.currentDay) || MILESTONE_ACHIEVEMENTS[MILESTONE_ACHIEVEMENTS.length - 1];
                  const daysLeft = Math.max(0, nextMilestone.day - progState.currentDay);
                  return (
                    <div className="p-3.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4AF37]/30 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs text-[#8A6D12] dark:text-[#F4D06F]">{nextMilestone.badgeName}</span>
                        <span className="text-[11px] font-extrabold text-[#8A6D12] dark:text-[#D4AF37]">Day {nextMilestone.day}</span>
                      </div>
                      <p className="text-xs text-[#333333] dark:text-neutral-300 break-words">{nextMilestone.description}</p>
                      <div className="text-[11px] font-semibold text-[#555555] dark:text-neutral-400 pt-1">
                        {daysLeft === 0 ? "Unlocked!" : `${daysLeft} days to unlock`}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 2: TODAY'S WORKOUT */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === "workout" && (
        <div className="space-y-5 w-full min-w-0">
          {!showExecutionMode && (
          <>
          {/* Member Weekly Schedule Customizer */}
          <MemberScheduleCustomizer
            programName="Women Confidence Program (180 Days)"
            weeklySchedule={memberState.weeklySchedule}
            enrollment={memberState.enrollment}
            saving={savingPreferences}
            externalOpenTrigger={customizerOpenTrigger}
            onSavePreferences={saveWeeklySchedulePreferences}
          />
          </>
          )}

          {/* 5-Hour Cooldown Recovery Guard */}
          {(() => {
            const waitState = getProgramWaitState("women_confidence");
            if (waitState.isWaiting && selectedDayNumber > waitState.completedDay) {
              return (
                <div className="space-y-3">
                  {showExecutionMode && (
                    <button
                      type="button"
                      onClick={() => setIsWorkoutExecutionMode(false)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-xs font-bold text-[#171717] dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Back to Program</span>
                    </button>
                  )}
                  <ProgramCooldownWaitingScreen
                    programId="women_confidence"
                    programName="Women 180-Day Confidence & Glute Sculpt"
                    completedDay={waitState.completedDay}
                    nextDay={waitState.nextDay}
                    nextUnlockAt={waitState.nextUnlockAt}
                    onReviewTodayWorkout={() => setSelectedDayNumber(waitState.completedDay)}
                    onUnlocked={() => setSelectedDayNumber(waitState.nextDay)}
                  />
                </div>
              );
            }
            return null;
          })()}

          {/* Workout Header Bar */}
          {!showExecutionMode && (
          <div className="bg-white dark:bg-[#121216] rounded-2xl p-4 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-4 w-full">
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-full px-1.5 py-0.5">
                  <button
                    type="button"
                    disabled={selectedDayNumber <= 1}
                    onClick={() => setSelectedDayNumber(prev => Math.max(1, prev - 1))}
                    className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-full text-[#333333] dark:text-neutral-300 hover:bg-[#E5E5E5] dark:hover:bg-neutral-800 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                    title="Previous Day"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-black text-[#8A6D12] dark:text-[#F4D06F] uppercase px-2">
                    Day {selectedDayNumber} of 180
                  </span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#333333] dark:text-neutral-300 text-xs font-mono font-bold">
                  {formatDisplayDate(resolvedSchedule.dateKey)}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#E53935]/15 border border-[#E53935]/30 text-[#C62828] dark:text-[#FF8A80] text-xs font-bold uppercase">
                  {resolvedSchedule.isMemberCustomized ? resolvedSchedule.activityType : currentWorkout.dayType.toUpperCase()}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-[#8A6D12] dark:text-[#F4D06F] text-xs font-medium">
                  {currentWorkout.intensity} Intensity
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white break-words">
                {resolvedSchedule.isMemberCustomized && resolvedSchedule.title ? resolvedSchedule.title : currentWorkout.title}
              </h2>
              <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400 break-words">{currentWorkout.subtitle}</p>
            </div>

            {/* Quick Rest Timer Bar + Start Workout */}
            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto flex-shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsWorkoutExecutionMode(true);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E10600] hover:bg-[#C40500] text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm cursor-pointer transition"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Start Workout</span>
              </button>
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 bg-[#F7F7F7] dark:bg-[#18181D] p-3 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 w-full sm:w-auto flex-shrink-0">
              <div className="text-center pr-3 border-r border-[#E5E5E5] dark:border-neutral-800">
                <div className="text-[10px] uppercase font-bold text-[#555555] dark:text-neutral-400">Rest Timer</div>
                <div className={`text-lg font-black ${isTimerRunning ? "text-[#E53935] animate-pulse" : "text-[#171717] dark:text-white"}`}>
                  {Math.floor(timerSeconds / 60)}:{String(timerSeconds % 60).padStart(2, "0")}
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => startRestTimer(30)}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-black border border-[#D4D4D4] dark:border-neutral-800 text-xs font-bold text-[#171717] dark:text-neutral-200 hover:border-[#E53935] cursor-pointer"
                >
                  30s
                </button>
                <button
                  type="button"
                  onClick={() => startRestTimer(45)}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-black border border-[#D4D4D4] dark:border-neutral-800 text-xs font-bold text-[#171717] dark:text-neutral-200 hover:border-[#E53935] cursor-pointer"
                >
                  45s
                </button>
                <button
                  type="button"
                  onClick={() => startRestTimer(60)}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-black border border-[#D4D4D4] dark:border-neutral-800 text-xs font-bold text-[#171717] dark:text-neutral-200 hover:border-[#E53935] cursor-pointer"
                >
                  60s
                </button>
                {isTimerRunning && (
                  <button
                    type="button"
                    onClick={() => setIsTimerRunning(false)}
                    className="min-h-[38px] p-1.5 rounded-lg bg-[#E53935]/20 text-[#E53935] hover:bg-[#E53935]/30 cursor-pointer"
                    title="Stop timer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
            </div>
          </div>
          )}

          {/* 24-HOUR PROGRESSIVE UNLOCK NOTICE IF LOCKED */}
          {!selectedDayStatus.unlocked && !progState.completedDays.includes(selectedDayNumber) && (
            <div className="bg-white dark:bg-[#121216] border border-[#D4AF37]/40 dark:border-[#D4AF37]/30 rounded-2xl p-5 sm:p-6 text-center space-y-4 shadow-sm dark:shadow-lg w-full">
              <div className="w-12 h-12 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4AF37]/35 text-[#8A6D12] dark:text-[#D4AF37] mx-auto flex items-center justify-center flex-shrink-0">
                <Lock className="w-6 h-6" />
              </div>
              
              <div className="space-y-1 max-w-lg mx-auto min-w-0">
                <h3 className="text-base sm:text-lg md:text-xl font-black text-[#171717] dark:text-white break-words">
                  {selectedDayStatus.reason === "timer_active" 
                    ? `Day ${selectedDayNumber} Unlocks in 24 Hours` 
                    : `Day ${selectedDayNumber} Locked`}
                </h3>
                <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400 leading-relaxed break-words">
                  {selectedDayStatus.reason === "timer_active"
                    ? "Workouts unlock sequentially one after the other every 24 hours. This ensures scientific recovery, muscle protein synthesis, and hormone optimization."
                    : `Please complete Day ${selectedDayNumber - 1} before proceeding to this training session.`}
                </p>
              </div>

              {selectedDayStatus.reason === "timer_active" && (
                <div className="inline-flex flex-col items-center justify-center p-4 bg-[#F7F7F7] dark:bg-[#18181D] rounded-2xl border border-[#D4AF37]/30 shadow-sm min-w-[200px]">
                  <span className="text-[10px] font-mono font-bold text-[#8A6D12] dark:text-[#D4AF37] uppercase tracking-widest">
                    Next Unlock Countdown
                  </span>
                  <span className="text-2xl sm:text-3xl font-black text-[#E53935] font-mono tracking-tight mt-1">
                    {formatCountdown(selectedDayStatus.remainingSeconds)}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDayNumber(progState.currentDay);
                  }}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white font-bold text-xs shadow-md cursor-pointer"
                >
                  Go to Active Day {progState.currentDay}
                </button>
              </div>
            </div>
          )}

          {/* Universal Activity Branching (UNASSIGNED / REST / CARDIO / WORKOUT / COMBINED) */}
          {(() => {
            const isLegacyRestDay = (currentWorkout.dayType === "rest" || currentWorkout.dayType === "active_recovery" || currentWorkout.title.toLowerCase().includes("rest") || currentWorkout.title.toLowerCase().includes("recovery") || currentWorkout.focus.toLowerCase().includes("rest"));
            const isLegacyCardioDay = (currentWorkout.dayType === "walking" || currentWorkout.title.toLowerCase().includes("cardio") || currentWorkout.focus.toLowerCase().includes("cardio") || currentWorkout.title.toLowerCase().includes("walk") || currentWorkout.title.toLowerCase().includes("run"));

            if (resolvedSchedule.isUnassigned) {
              return (
                <div className="py-2 w-full">
                  <UnassignedDayCard
                    programName="Women Confidence Program"
                    dayNumber={selectedDayNumber}
                    totalDays={180}
                    weekdayLabel={resolvedSchedule.weekdayLabel}
                    dateKey={resolvedSchedule.dateKey}
                    nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
                    nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
                    onCustomizeSchedule={() => setCustomizerOpenTrigger((c) => c + 1)}
                  />
                </div>
              );
            }

            if (resolvedSchedule.isRestDay || (!resolvedSchedule.isMemberCustomized && isLegacyRestDay)) {
              return (
                <div className="py-2 w-full">
                  <RestDayCard
                    programId="women_confidence"
                    programName="Women Confidence Program"
                    dayNumber={selectedDayNumber}
                    totalDays={180}
                    weekdayLabel={resolvedSchedule.weekdayLabel}
                    dateKey={resolvedSchedule.dateKey}
                    restNotes={resolvedSchedule.restNotes}
                    nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
                    nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
                    isCompleted={isSelectedDayCompleted || isUniversalDayCompleted}
                    onComplete={() => handleCompleteFullDay(selectedDayNumber)}
                  />
                </div>
              );
            }

            if (resolvedSchedule.isCardioOnly || (!resolvedSchedule.isMemberCustomized && isLegacyCardioDay)) {
              return (
                <div className="py-2 w-full">
                  <CardioDayCard
                    programId="women_confidence"
                    programName="Women Confidence Program"
                    dayNumber={selectedDayNumber}
                    totalDays={180}
                    distanceKm={5}
                    notes={resolvedSchedule.cardioPlan?.notes}
                    isCompleted={isSelectedDayCompleted || isUniversalDayCompleted}
                    onComplete={() => handleCompleteFullDay(selectedDayNumber)}
                  />
                </div>
              );
            }

            const dayKey = `day_${selectedDayNumber}`;
            const sourceList =
              resolvedSchedule.isMemberCustomized && resolvedSchedule.workoutExercises.length > 0
                ? resolvedSchedule.workoutExercises.map((ex: any, i: number) => ({
                    id: ex.id || `wc_sched_${selectedDayNumber}_${i}`,
                    name: ex.exerciseName || ex.name || `Exercise ${i + 1}`,
                    gifUrl: ex.customMediaUrl ?? ex.gifUrl ?? "",
                    targetMuscles: Array.isArray(ex.muscleGroup)
                      ? ex.muscleGroup
                      : [ex.muscleGroup || "Glutes & Core"],
                    sets: ex.sets || 3,
                    reps: ex.reps || "12 reps",
                    restPeriod: ex.restTime || "45s",
                    instructions: ex.instructions || ["Execute with controlled posture and steady breathing."],
                    formTips: ex.formTips || [],
                    formInstructions: ex.formInstructions || "",
                    equipment: ex.equipment || "Mat / Dumbbells",
                    beginnerModification: ex.beginnerModification || "Adjust tempo and range for joint comfort."
                  }))
                : currentWorkout.exercises;

            const playerExercises = sourceList.map((ex: any) => {
              const auth = resolveAuthenticExercise(ex.name, ex.gifUrl);
              const firstFormTip =
                Array.isArray(ex.formTips) && ex.formTips[0]
                  ? ex.formTips[0]
                  : typeof ex.formTips === "string" && ex.formTips
                    ? ex.formTips
                    : undefined;
              return {
                ...ex,
                rawExercise: ex,
                name: auth.name || ex.name,
                mediaUrl: ex.gifUrl !== undefined ? ex.gifUrl : auth.gifUrl,
                targetMuscles: ex.targetMuscles,
                sets: ex.sets ? `${ex.sets} Sets` : undefined,
                reps: ex.reps,
                rest: ex.restPeriod,
                instructions: ex.instructions,
                formInstructions: resolveExerciseFormInstructions(ex as any, exercises),
                tip: firstFormTip
              };
            });

            return (
              <>
                <div className="space-y-4 w-full">
                  {!showExecutionMode && (
                  <div className="flex items-center justify-between pt-2">
                    <h3 className="text-base sm:text-lg font-black text-[#171717] dark:text-white uppercase tracking-tight flex items-center gap-2">
                      <Dumbbell className="w-4 h-4 text-[#E53935]" />
                      <span>Today's Sculpt &amp; Confidence Player</span>
                      <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-[#E53935]/15 border border-[#E53935]/30 text-[#C62828] dark:text-[#FF8A80] font-bold">
                        {playerExercises.length} Drills
                      </span>
                    </h3>
                  </div>
                  )}

                  {showExecutionMode ? (
                  <div id="women-gif-player-stage" className="max-w-6xl mx-auto w-full scroll-mt-20">
                  <SequentialWorkoutPlayer
                    exercises={playerExercises}
                    workoutTitle={resolvedSchedule.isMemberCustomized && resolvedSchedule.title ? resolvedSchedule.title : currentWorkout.title}
                    subtitle={`Day ${selectedDayNumber} of 180`}
                    workoutKey={`women-${selectedDayNumber}`}
                    programId="women_confidence"
                    timerCategory="calisthenics"
                    dayNumber={selectedDayNumber}
                    onBackToChallenge={() => setIsWorkoutExecutionMode(false)}
                    backToChallengeLabel="Back to Program"
                    phaseLabel={`Phase ${activePhase.phaseNumber} · ${activePhase.title}`}
                    dayLabel={`Day ${selectedDayNumber} of 180`}
                    workoutFocus={currentWorkout.focus}
                    workoutDescription={currentWorkout.subtitle}
                    nextWorkoutLabel={selectedDayNumber < 180 ? `Day ${selectedDayNumber + 1} of 180` : undefined}
                    estimatedDuration={`${currentWorkout.estimatedMinutes} min`}
                    caloriesBurned={Math.round((currentWorkout.estimatedMinutes || 35) * 6.5)}
                    exercisesCompletedCount={playerExercises.length}
                    streakCount={progState.streaks.currentStreak + (isSelectedDayCompleted ? 0 : 1)}
                    activeIndex={activeExerciseIndex}
                    onActiveIndexChange={(idx) => {
                      setActiveExerciseIndex(idx);
                      if (recordProgramStopPoint) {
                        recordProgramStopPoint(
                          "women_confidence",
                          currentWorkout.title,
                          `wc-d${selectedDayNumber}-ex${idx + 1}`,
                          selectedDayNumber,
                          Math.ceil(selectedDayNumber / 7),
                          { currentWorkoutIndex: idx }
                        );
                      }
                    }}
                    onCompleteWorkout={(meta) => {
                      if (meta && typeof meta.exercisesCompleted === "number" && meta.exercisesCompleted <= 0) {
                        return;
                      }
                      setIsWorkoutExecutionMode(false);
                      handleCompleteFullDay(selectedDayNumber, true);
                    }}
                    completeWorkoutLabel={`Mark Day ${selectedDayNumber} Complete`}
                    isWorkoutCompleted={isSelectedDayCompleted || isUniversalDayCompleted}
                    dayId={dayKey}
                    onCardioExerciseCompleted={(item) => {
                      const exId = String(item.rawExercise?.id || item.name || "cardio_ex");
                      const alreadyDone =
                        (progState.completedExercises[dayKey] || []).includes(exId) ||
                        completedExerciseIdSet.has(exId);
                      if (!alreadyDone) {
                        handleToggleExercise(exId);
                      }
                    }}
                    onReturnToSummary={() => {
                      setActiveExerciseIndex(0);
                      setIsWorkoutExecutionMode(false);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    renderHeaderActions={(item) => {
                      const exId = String(item.rawExercise.id);
                      const isCompleted =
                        (progState.completedExercises[dayKey] || []).includes(exId) ||
                        completedExerciseIdSet.has(exId);
                      return (
                        <button
                          type="button"
                          onClick={() => handleToggleExercise(exId)}
                          className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer touch-manipulation border ${
                            isCompleted
                              ? "bg-emerald-600 border-emerald-500 text-white"
                              : "bg-[var(--surface)] dark:bg-[#1A1A20] border-[var(--border)] dark:border-neutral-700 text-neutral-100 hover:border-neutral-500"
                          }`}
                        >
                          <Check className="w-4 h-4" />
                          <span>{isCompleted ? "Completed" : "Mark Done"}</span>
                        </button>
                      );
                    }}
                  />
                  </div>
                  ) : resolvedSchedule.isCombined ? (
                    <CardioDayCard
                      programId="women_confidence"
                      programName="Women Confidence Program"
                      dayNumber={selectedDayNumber}
                      totalDays={180}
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
                    <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                          Day {selectedDayNumber} of 180 · {resolvedSchedule.weekdayLabel}
                        </p>
                        <h4 className="text-base font-black text-[var(--fg)]">
                          {resolvedSchedule.isMemberCustomized && resolvedSchedule.title ? resolvedSchedule.title : currentWorkout.title}
                        </h4>
                        <p className="text-xs text-[var(--fg-muted)]">
                          {playerExercises.length} {playerExercises.length === 1 ? "exercise" : "exercises"} ready in full-screen workout view.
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
                        <span>{isSelectedDayCompleted || isUniversalDayCompleted ? "Replay Workout" : "Start Workout"}</span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 3: 180 DAY JOURNEY MAP */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === "journey" && (
        <div className="space-y-6 sm:space-y-8 w-full min-w-0">
          <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
            <h2 className="text-lg sm:text-xl font-bold text-[#171717] dark:text-white mb-1">180-Day Progressive Curriculum Map</h2>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400">
              Workouts unlock one after the other after each 24-hour cycle. Select any day to view details and progression.
            </p>
          </div>

          {PROGRAM_PHASES.map(phase => {
            const isPhaseActive = progState.currentDay >= phase.startDay && progState.currentDay <= phase.endDay;
            const daysInPhase = Array.from({ length: phase.endDay - phase.startDay + 1 }, (_, i) => phase.startDay + i);

            return (
              <div key={phase.phaseNumber} className="bg-white dark:bg-[#121216] rounded-2xl p-4 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-4 w-full min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E5E5E5] dark:border-neutral-800 pb-3">
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-[#E53935] uppercase tracking-wider">
                      Phase {phase.phaseNumber} • Days {phase.startDay} - {phase.endDay}
                    </span>
                    <h3 className="text-base sm:text-lg font-extrabold text-[#171717] dark:text-white">{phase.title}</h3>
                    <p className="text-xs text-[#555555] dark:text-neutral-400">{phase.tagline}</p>
                  </div>
                  {isPhaseActive && (
                    <span className="px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/30 text-[#8A6D12] dark:text-[#F4D06F] text-xs font-extrabold w-fit flex-shrink-0">
                      CURRENT ACTIVE PHASE
                    </span>
                  )}
                </div>

                {/* Days Grid */}
                <div className="grid grid-cols-5 sm:grid-cols-6 md:grid-cols-10 gap-1.5 sm:gap-2 w-full">
                  {daysInPhase.map(dayNum => {
                    const isDone = progState.completedDays.includes(dayNum);
                    const isCurrent = progState.currentDay === dayNum;
                    const isSelected = selectedDayNumber === dayNum;
                    const dayStatus = getDayUnlockStatus(dayNum);
                    const isLocked = !dayStatus.unlocked && !isDone;

                    return (
                      <button
                        key={dayNum}
                        type="button"
                        onClick={() => {
                          setSelectedDayNumber(dayNum);
                          setActiveTab("workout");
                          scrollToGifPlayer("women-gif-player-stage");
                        }}
                        className={`min-h-[44px] p-2 sm:p-2.5 rounded-xl border text-center font-bold text-xs transition-all flex flex-col items-center justify-center gap-1 min-w-0 w-full cursor-pointer ${
                          isDone 
                            ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500/40 text-emerald-700 dark:text-emerald-300" 
                            : isCurrent 
                              ? "bg-[#E53935]/15 dark:bg-[#E53935]/20 border-[#E53935] text-[#171717] dark:text-white ring-2 ring-[#E53935]/40" 
                              : isSelected 
                                ? "border-[#D4AF37] bg-[#D4AF37]/15 text-[#8A6D12] dark:text-[#F4D06F]" 
                                : isLocked
                                  ? "border-[#E5E5E5] dark:border-neutral-800 text-[#999999] dark:text-neutral-600 bg-[#F7F7F7] dark:bg-[#0B0B0F]"
                                  : "border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-600 bg-white dark:bg-[#18181D]"
                        }`}
                      >
                        <span>{dayNum}</span>
                        {isDone ? (
                          <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                        ) : isCurrent ? (
                          <Flame className="w-3 h-3 text-[#E53935] fill-[#E53935] flex-shrink-0" />
                        ) : isLocked ? (
                          <Lock className="w-3 h-3 text-[#999999] dark:text-neutral-600 flex-shrink-0" />
                        ) : (
                          <span className="w-1.5 h-1.5 rounded-full bg-neutral-400 dark:bg-neutral-600 flex-shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 4: DAILY LIFESTYLE */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === "lifestyle" && (
        <div className="space-y-6 w-full min-w-0">
          <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
            <h2 className="text-lg sm:text-xl font-bold text-[#171717] dark:text-white mb-1">Day {selectedDayNumber} Lifestyle Matrix</h2>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400">Personalized daily habits, hydration, nutrition habits, and routines.</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 w-full">
            {/* Morning & Evening Routine */}
            <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-4 w-full">
              <h3 className="font-bold text-[#171717] dark:text-white text-sm sm:text-base flex items-center gap-2">
                <Clock className="w-5 h-5 text-[#D4AF37] flex-shrink-0" /> Daily Empowering Routines
              </h3>

              <div className="p-4 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-1">
                <div className="font-bold text-xs text-[#8A6D12] dark:text-[#F4D06F] uppercase">Morning Awakening Routine</div>
                <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed break-words">{currentLifestyle.morningRoutine}</p>
              </div>

              <div className="p-4 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-1">
                <div className="font-bold text-xs text-[#E53935] uppercase">Evening Rest & Wind-Down</div>
                <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed break-words">{currentLifestyle.eveningRoutine}</p>
              </div>

              <div className="p-4 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-1">
                <div className="font-bold text-xs text-emerald-700 dark:text-emerald-400 uppercase">Stress Management Reset</div>
                <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed break-words">{currentLifestyle.stressManagementTip}</p>
              </div>
            </div>

            {/* Nutrition & Protein Guidance */}
            <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-4 w-full">
              <h3 className="font-bold text-[#171717] dark:text-white text-sm sm:text-base flex items-center gap-2">
                <Apple className="w-5 h-5 text-[#E53935] flex-shrink-0" /> Daily Nourishment Focus
              </h3>

              <div className="p-4 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-1">
                <div className="font-bold text-xs text-[#E53935] uppercase">{currentLifestyle.mealGuidance.focus}</div>
                <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed break-words">{currentLifestyle.mealGuidance.proteinTip}</p>
              </div>

              <div className="p-4 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-1">
                <div className="font-bold text-xs text-emerald-700 dark:text-emerald-400 uppercase">Colorful Produce Tip</div>
                <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed break-words">{currentLifestyle.mealGuidance.produceTip}</p>
              </div>

              <div className="p-4 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-1">
                <div className="font-bold text-xs text-cyan-700 dark:text-cyan-400 uppercase">Sample Meal Suggestion</div>
                <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed break-words">{currentLifestyle.mealGuidance.sampleMealIdea}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 5: NUTRITION MATRIX */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === "nutrition" && (
        <div className="space-y-6 w-full min-w-0">
          <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
            <h2 className="text-lg sm:text-xl font-bold text-[#171717] dark:text-white mb-1">Women's Sustainable Nutrition Guide</h2>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400">
              No starvation, no extreme deficits. We fuel your metabolism with protein, micronutrients, and balanced energy.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6 w-full">
            <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-2 w-full">
              <div className="text-[#E53935] font-extrabold text-2xl">25 - 35g</div>
              <h3 className="font-bold text-[#171717] dark:text-white text-sm">Protein per Meal</h3>
              <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                Chicken breast, wild salmon, Greek yogurt, tofu, eggs, edamame, and collagen peptides to support muscle recovery.
              </p>
            </div>

            <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-2 w-full">
              <div className="text-emerald-600 dark:text-emerald-400 font-extrabold text-2xl">50% Plate</div>
              <h3 className="font-bold text-[#171717] dark:text-white text-sm">Vibrant Vegetables</h3>
              <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                Spinach, broccoli, zucchini, bell peppers, asparagus, and leafy greens to provide fiber and antioxidant defense.
              </p>
            </div>

            <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-2 w-full">
              <div className="text-cyan-600 dark:text-cyan-400 font-extrabold text-2xl">{currentLifestyle.waterTargetLiters} Liters</div>
              <h3 className="font-bold text-[#171717] dark:text-white text-sm">Pure Hydration</h3>
              <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                Water with lemon, herbal teas, and mineral electrolytes to maintain cellular energy and glowing skin.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 6: RECOVERY & SLEEP */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === "recovery" && (
        <div className="space-y-6 w-full min-w-0">
          <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
            <h2 className="text-lg sm:text-xl font-bold text-[#171717] dark:text-white mb-1">Restorative Recovery & Sleep Matrix</h2>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400">Your body transforms during sleep and recovery, not while training.</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 w-full">
            <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-3 w-full">
              <h3 className="font-bold text-[#171717] dark:text-white text-sm flex items-center gap-2">
                <Moon className="w-4 h-4 text-[#D4AF37] flex-shrink-0" /> Sleep Hygiene Protocol
              </h3>
              <ul className="space-y-2 text-xs text-[#333333] dark:text-neutral-300">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#D4AF37] flex-shrink-0" />
                  <span>Aim for 7.5 to 9 hours of uninterrupted sleep in a dark, cool room (65-68°F).</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#D4AF37] flex-shrink-0" />
                  <span>Cut off caffeine 8 hours before your target bedtime.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#D4AF37] flex-shrink-0" />
                  <span>Switch screens to night shift / warm color spectrum 1 hour before sleep.</span>
                </li>
              </ul>
            </div>

            <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-3 w-full">
              <h3 className="font-bold text-[#171717] dark:text-white text-sm flex items-center gap-2">
                <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" /> Active Recovery Stretches
              </h3>
              <ul className="space-y-2 text-xs text-[#333333] dark:text-neutral-300">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                  <span><strong>90/90 Hip Flow:</strong> 2 minutes per side to loosen tight hip capsules.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                  <span><strong>Cat-Cow & Thoracic Rotations:</strong> 10 slow reps to decompress spinal disks.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                  <span><strong>Elevated Legs Up the Wall:</strong> 5 minutes before bed to drain venous pool.</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 7: WEEKLY REPORTS */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === "reviews" && (
        <div className="space-y-6 w-full min-w-0">
          <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
            <h2 className="text-lg sm:text-xl font-bold text-[#171717] dark:text-white mb-1">Day-by-Day Transformation Reviews</h2>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400">Track your daily consistency trends, completion scores, and strength progression.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 w-full">
            <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
              <div className="text-xs text-[#555555] dark:text-neutral-400 font-semibold">Total Workouts Completed</div>
              <div className="text-2xl font-black text-[#E53935] mt-1">{progState.completedWorkouts.length}</div>
            </div>
            <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
              <div className="text-xs text-[#555555] dark:text-neutral-400 font-semibold">Current Discipline Streak</div>
              <div className="text-2xl font-black text-[#8A6D12] dark:text-[#D4AF37] mt-1">{progState.streaks.currentStreak} Days</div>
            </div>
            <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
              <div className="text-xs text-[#555555] dark:text-neutral-400 font-semibold">Achievements Unlocked</div>
              <div className="text-2xl font-black text-[#171717] dark:text-white mt-1">{progState.achievements.length} / 7</div>
            </div>
            <div className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
              <div className="text-xs text-[#555555] dark:text-neutral-400 font-semibold">Journal Reflections</div>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{progState.journalEntries.length}</div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 8: ACHIEVEMENTS & BADGES */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === "achievements" && (
        <div className="space-y-6 w-full min-w-0">
          <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
            <h2 className="text-lg sm:text-xl font-bold text-[#171717] dark:text-white mb-1">Milestones & Confidence Badges</h2>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400">Celebrate every 30-day phase, consistency streak, and physical breakthrough.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 w-full">
            {MILESTONE_ACHIEVEMENTS.map(m => {
              const isUnlocked = progState.achievements.includes(m.id) || progState.completedDays.length >= m.day;
              return (
                <div 
                  key={m.id}
                  className={`p-5 rounded-2xl border transition-all w-full ${
                    isUnlocked ? "bg-white dark:bg-[#121216] border-[#D4AF37]/50 shadow-sm dark:shadow-md" : "bg-[#F7F7F7] dark:bg-[#0B0B0F] border-[#E5E5E5] dark:border-neutral-800 opacity-70 dark:opacity-60"
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className={`p-2.5 rounded-xl ${isUnlocked ? "bg-[#D4AF37]/20 text-[#8A6D12] dark:text-[#D4AF37] border border-[#D4AF37]/40" : "bg-[#E5E5E5] dark:bg-[#18181D] text-[#555555] dark:text-neutral-500"}`}>
                      <Crown className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold text-[#555555] dark:text-neutral-400">Day {m.day}</span>
                  </div>
                  <h3 className="font-bold text-[#171717] dark:text-white text-base">{m.title}</h3>
                  <div className="text-xs font-extrabold text-[#8A6D12] dark:text-[#D4AF37] mt-0.5">{m.badgeName}</div>
                  <p className="text-xs text-[#555555] dark:text-neutral-400 mt-2 leading-relaxed break-words">{m.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 9: MEASUREMENTS & BODY COMPOSITION */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === "measurements" && (
        <div className="space-y-6 w-full min-w-0">
          <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
            <h2 className="text-lg sm:text-xl font-bold text-[#171717] dark:text-white mb-1">Body Measurements & Weight History</h2>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400">Track circumference trends over the 180 days rather than obsessing over daily scale fluctuations.</p>
          </div>

          {/* Measurement Input Form */}
          <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-4 w-full">
            <h3 className="font-bold text-[#171717] dark:text-white text-sm">Log New Checkpoint</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 w-full">
              <div>
                <label className="block text-xs font-bold text-[#555555] dark:text-neutral-400 mb-1">Weight (kg)</label>
                <input 
                  type="number" 
                  step="0.1" 
                  placeholder="e.g. 62.5" 
                  value={inputWeight}
                  onChange={e => setInputWeight(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white text-sm font-semibold focus:border-[#E53935] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#555555] dark:text-neutral-400 mb-1">Waist (cm)</label>
                <input 
                  type="number" 
                  step="0.5" 
                  placeholder="e.g. 70" 
                  value={inputWaist}
                  onChange={e => setInputWaist(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white text-sm font-semibold focus:border-[#E53935] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#555555] dark:text-neutral-400 mb-1">Hips (cm)</label>
                <input 
                  type="number" 
                  step="0.5" 
                  placeholder="e.g. 96" 
                  value={inputHips}
                  onChange={e => setInputHips(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white text-sm font-semibold focus:border-[#E53935] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#555555] dark:text-neutral-400 mb-1">Thighs (cm)</label>
                <input 
                  type="number" 
                  step="0.5" 
                  placeholder="e.g. 54" 
                  value={inputThighs}
                  onChange={e => setInputThighs(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white text-sm font-semibold focus:border-[#E53935] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1">
              {measurementStatus && <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{measurementStatus}</span>}
              <button
                type="button"
                onClick={handleSaveMeasurement}
                className="w-full sm:w-auto sm:ml-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E53935] text-white font-bold text-xs hover:bg-[#C62828] shadow-sm cursor-pointer"
              >
                Save Measurements
              </button>
            </div>
          </div>

          {/* Weight Chart */}
          {progState.weightLogs.length > 0 && (
            <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full min-w-0 overflow-hidden">
              <h3 className="font-bold text-[#171717] dark:text-white text-sm mb-4">Weight Trend Over Time</h3>
              <div className="h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={progState.weightLogs}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#525252" opacity={0.25} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#737373" }} stroke="#737373" />
                    <YAxis domain={["auto", "auto"]} tick={{ fontSize: 11, fill: "#737373" }} stroke="#737373" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--surface)",
                        border: "1px solid var(--border)",
                        borderRadius: "12px",
                        color: "var(--text)"
                      }}
                    />
                    <Line type="monotone" dataKey="weight" stroke="#E53935" strokeWidth={3} dot={{ r: 4, fill: "#D4AF37" }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* TAB 10: CONFIDENCE JOURNAL */}
      {/* ------------------------------------------------------------------ */}
      {activeTab === "journal" && (
        <div className="space-y-6 w-full min-w-0">
          <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg w-full">
            <h2 className="text-lg sm:text-xl font-bold text-[#171717] dark:text-white mb-1">Daily Confidence & Mindset Journal</h2>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400">
              Reflect on your mental breakthroughs, gratitude, and feelings of growing inner strength.
            </p>
          </div>

          {/* Journal Entry Box */}
          <div className="bg-white dark:bg-[#121216] rounded-2xl p-5 sm:p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-4 w-full">
            <div className="p-4 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#8A6D12] dark:text-[#F4D06F] text-xs font-semibold break-words">
              Today's Prompt: "{currentLifestyle.journalPrompt}"
            </div>

            <div>
              <label className="block text-xs font-bold text-[#333333] dark:text-neutral-300 uppercase mb-1">
                Your Confidence Score Today (1 to 10): <span className="text-[#E53935] font-extrabold">{journalConfidenceScore}/10</span>
              </label>
              <input 
                type="range"
                min="1"
                max="10"
                value={journalConfidenceScore}
                onChange={e => setJournalConfidenceScore(Number(e.target.value))}
                className="w-full accent-[#E53935]"
              />
            </div>

            <textarea 
              rows={4}
              value={journalInput}
              onChange={e => setJournalInput(e.target.value)}
              placeholder="Write your honest reflection, wins, or breakthroughs here..."
              className="w-full p-4 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935] text-sm font-normal"
            />

            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              {journalSaveStatus && <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{journalSaveStatus}</span>}
              <button
                type="button"
                onClick={handleSaveJournalEntry}
                className="w-full sm:w-auto sm:ml-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-[#E53935] text-white font-bold text-xs hover:bg-[#C62828] shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Save Reflection
              </button>
            </div>
          </div>

          {/* Past Entries */}
          <div className="space-y-3 w-full">
            <h3 className="font-bold text-[#171717] dark:text-white text-sm">Past Journal Reflections ({progState.journalEntries.length})</h3>
            {progState.journalEntries.map(entry => (
              <div key={entry.id} className="p-4 sm:p-5 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-1.5 w-full">
                <div className="flex items-center justify-between text-xs text-[#555555] dark:text-neutral-400">
                  <span className="font-bold text-[#E53935]">Day {entry.dayNumber} • {entry.date}</span>
                  <span className="font-semibold text-[#8A6D12] dark:text-[#D4AF37]">Score: {entry.confidenceScore}/10</span>
                </div>
                <p className="text-xs text-[#333333] dark:text-neutral-300 italic break-words">"{entry.prompt}"</p>
                <p className="text-xs text-[#555555] dark:text-neutral-400 pt-1 leading-relaxed break-words">{entry.response}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Medical Safety Notice Footer */}
      <div className="mt-12 p-4 rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-center text-xs text-[#555555] dark:text-neutral-400 max-w-2xl mx-auto shadow-sm dark:shadow-lg">
        <p className="leading-relaxed">
          <span className="font-bold text-[#171717] dark:text-white">Medical Safety Notice:</span> The Women Confidence Program promotes balanced, progressive training without extreme calorie starvation or unsafe deficits. Women with medical conditions, pregnancy, postpartum recovery, or injuries should obtain professional medical clearance before following physical exercise routines.
        </p>
      </div>

      {/* Completion Modal */}
      <AnimatePresence>
        {showCompletionModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div 
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.9, y: 20 }}
              className="bg-white dark:bg-[#121216] rounded-3xl p-8 max-w-lg w-full text-center space-y-4 shadow-2xl border border-[#D4AF37]/40"
            >
              <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-[#D4AF37] to-[#E53935] mx-auto flex items-center justify-center text-white shadow-lg">
                <Crown className="w-10 h-10" />
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-[#171717] dark:text-white">
                WOMEN CONFIDENCE COMPLETE!
              </h2>
              <p className="text-xs font-bold uppercase tracking-wider text-[#8A6D12] dark:text-[#D4AF37]">
                180 Days to Become Stronger, Fitter and More Confident
              </p>
              <p className="text-sm text-[#333333] dark:text-neutral-300 leading-relaxed">
                Congratulations, <span className="font-bold text-[#171717] dark:text-white">{user?.displayName || "Athlete"}</span>! You have successfully completed the entire 180-day curriculum across all 6 progressive phases. You have cultivated genuine physical power, posture elegance, discipline, and lifelong confidence.
              </p>

              <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 grid grid-cols-3 gap-2 text-center text-xs">
                <div>
                  <div className="text-[#555555] dark:text-neutral-400">Total Days</div>
                  <div className="font-extrabold text-base text-[#171717] dark:text-white">180</div>
                </div>
                <div>
                  <div className="text-[#555555] dark:text-neutral-400">Workouts</div>
                  <div className="font-extrabold text-base text-[#E53935]">{progState.completedWorkouts.length}</div>
                </div>
                <div>
                  <div className="text-[#555555] dark:text-neutral-400">Badges</div>
                  <div className="font-extrabold text-base text-[#8A6D12] dark:text-[#D4AF37]">{progState.achievements.length}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowCompletionModal(false)}
                className="w-full min-h-[44px] py-3.5 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white font-extrabold text-sm shadow-lg cursor-pointer"
              >
                View My Dashboard & Certificate
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Celebratory Completion Modal */}
      {celebrationModalData && (
        <WorkoutCelebrationModal
          isOpen={celebrationModalData.isOpen}
          onClose={() => setCelebrationModalData(null)}
          programId="women_confidence"
          programName="Women 180-Day Confidence & Glute Sculpt"
          completedDay={celebrationModalData.completedDay}
          totalDays={celebrationModalData.totalDays}
          streakCount={celebrationModalData.streakCount}
          caloriesBurned={celebrationModalData.caloriesBurned}
          exercisesCompletedCount={celebrationModalData.exercisesCount}
          onContinue={() => {
            setCelebrationModalData(null);
            setActiveTab("dashboard");
          }}
        />
      )}
    </div>
  );
}
