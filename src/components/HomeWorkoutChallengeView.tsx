import React, { useState, useEffect, useMemo, useRef } from "react";
import { useApp, isEmailAdmin, checkIsUserPremium } from "../context/AppContext";
import { triggerAppBack } from "../utils/backNavigation";
import { 
  Trophy, Flame, Zap, Award, CheckCircle2, Lock, Calendar, 
  ChevronRight, ChevronLeft, TrendingUp, Sparkles, Clock, Dumbbell, 
  Droplets, Footprints, Moon, Apple, Activity, BookOpen, Star, 
  AlertCircle, RefreshCw, BarChart3, Layers, Smile, Compass, Send, 
  CheckSquare, Plus, Minus, Info, Shield, Play, RotateCcw, Heart, 
  Camera, Upload, Eye, Check, X, ArrowRight, Share2, Crown, Coffee,
  Target, AlertTriangle, Video, Image as ImageIcon, ArrowRightLeft
} from "lucide-react";
import UniversalExerciseSwapperModal from "./UniversalExerciseSwapperModal";
import { Exercise } from "../data/exercises";
import { detectWorkoutType } from "../utils/dynamicWorkoutEngine";
import { motion, AnimatePresence } from "motion/react";
import { scrollToGifPlayer } from "../utils/scrollToGifPlayer";
import { doc, getDoc } from "firebase/firestore";
import { db, isMockFirebase, safeFirestoreSetDoc, getVerifiedFirebaseUid, waitForVerifiedFirebaseUid } from "../lib/firebase";
import { 
  HomeOnboardingProfile, 
  HomeDailyWorkout, 
  HomeExercise,
  HOME_PROGRAM_PHASES, 
  HOME_EXERCISES_CATALOG, 
  HOME_MILESTONE_BADGES,
  getHomeWorkoutForDay 
} from "../data/homeWorkoutChallengeData";
import { SequentialWorkoutPlayer } from "./SequentialWorkoutPlayer";
import { resolveAuthenticExercise } from "../data/authoritativeExerciseMap";
import { getLocalDateKey } from "../utils/timezone";
import { saveExerciseMediaToDatabase } from "../utils/mediaStorageService";
import { subscribeScheduleOverrides } from "../utils/scheduleOverridesStore";
import { resolveAthleteTier } from "../utils/athleteContext";
import { DailyLifestyleChecklist, DailyLifestyleHabits } from "./DailyLifestyleChecklist";
import { getExerciseGifUrl } from "../data/exercises";
import { resolveAdminMediaUrl } from "../lib/mediaStorage";
import { preloadImage } from "../utils/imageCache";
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
import { GymPageBackdrop } from "./GymBackgroundStage";
import { ProgramHeroBanner } from "./ProgramHeroBanner";
import { useProgramCatalog } from "../hooks/useProgramCatalog";
import { recordDailyWorkoutCompletion, getProgramWaitState } from "../utils/programWaitManager";
import { cleanFirestoreData } from "../lib/firebase";
import { resolveExerciseFormInstructions } from "../utils/formInstructions";

interface HomeChallengeState {
  userId: string;
  onboarding: HomeOnboardingProfile | null;
  currentDay: number;
  completedDays: number[]; // e.g. [1, 2, 3]
  completedCardioDays: number[]; // days where 5km was logged
  cardioLogs: {
    dayNumber: number;
    type: "5 KM Run" | "5 KM Walk";
    durationMinutes: number;
    date: string;
    notes?: string;
  }[];
  lifestyleChecklist: Record<string, DailyLifestyleHabits>;
  weightLogs: { date: string; weight: number }[];
  streaks: {
    currentStreak: number;
    longestStreak: number;
    lastActiveDate: string;
  };
  achievements: string[]; // unlocked badge ids
  updatedAt: string;
}

const DEFAULT_CHALLENGE_STATE: HomeChallengeState = {
  userId: "",
  onboarding: null,
  currentDay: 1,
  completedDays: [],
  completedCardioDays: [],
  cardioLogs: [],
  lifestyleChecklist: {},
  weightLogs: [],
  streaks: {
    currentStreak: 0,
    longestStreak: 0,
    lastActiveDate: ""
  },
  achievements: [],
  updatedAt: new Date().toISOString()
};

export default function HomeWorkoutChallengeView() {
  const { user, setView, exercises, programProgress, recordProgramStopPoint } = useApp();
  const isPremium = checkIsUserPremium(user);
  const isAdmin = user && (user.role === "admin" || (user.email && isEmailAdmin(user.email)));

  const [state, setState] = useState<HomeChallengeState>(DEFAULT_CHALLENGE_STATE);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedDayNumber, setSelectedDayNumber] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<
    "workout" | "cardio" | "calendar" | "lifestyle" | "nutrition" | "progress" | "admin"
  >("workout");

  // Onboarding form state
  const [onboardingStep, setOnboardingStep] = useState<number>(1);
  const [formData, setFormData] = useState<Partial<HomeOnboardingProfile>>({
    gender: "Male",
    age: 28,
    currentWeight: 75,
    height: 175,
    fitnessLevel: "Beginner",
    mainGoal: "Lose body fat",
    trainingDaysPerWeek: 5,
    currentAbilityLevel: "Complete Beginner",
    workoutTimePreference: "Morning"
  });
  const [photoPreview, setPhotoPreview] = useState<string>("");

  // Workout player / timer state
  const [activeExerciseIndex, setActiveExerciseIndex] = useState<number>(() => {
    try {
      const saved = localStorage.getItem(`fit_home_ex_idx_${user?.uid || "guest"}`);
      const parsed = saved ? parseInt(saved, 10) : NaN;
      if (Number.isFinite(parsed) && parsed >= 0) return parsed;
    } catch {}
    const progIdx = programProgress?.home_180?.currentWorkoutIndex;
    return typeof progIdx === "number" && progIdx >= 0 ? progIdx : 0;
  });
  const hasAutoLedRef = useRef<boolean>(false);
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(false);
  const [timerSeconds, setTimerSeconds] = useState<number>(45);
  const [timerInitial, setTimerInitial] = useState<number>(45);

  // Track selection state: Men Track vs Women Track
  const [selectedTrack, setSelectedTrack] = useState<"Men" | "Women">(() => (
    state.onboarding?.gender === "Female" ? "Women" : "Men"
  ));

  // Sync track when onboarding profile gender changes
  useEffect(() => {
    if (state.onboarding?.gender === "Female") {
      setSelectedTrack("Women");
    }
  }, [state.onboarding?.gender]);

  // Universal 7-day scheduling engine & Firestore sync (always before early returns)
  const [customizerOpenTrigger, setCustomizerOpenTrigger] = useState(0);
  const [isWorkoutExecutionMode, setIsWorkoutExecutionMode] = useState<boolean>(false);
  const {
    resolvedSchedule,
    memberState,
    isDayCompleted,
    completedExerciseIdSet,
    savingPreferences,
    saveWeeklySchedulePreferences,
    recordCompletedDay,
    recordCompletedExercise
  } = useUniversalProgramSchedule({
    programId: "home_180",
    dayNumber: selectedDayNumber,
    track: selectedTrack.toLowerCase()
  });
  const { cardioDone: combinedCardioDone, markCardioDone: markCombinedCardioDone } =
    useCombinedCardioDone("home_180", selectedDayNumber);

  // Drill completed state for workouts in straight line
  const [completedDrills, setCompletedDrills] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem("fit_home_completed_drills");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const toggleDrillComplete = (drillKey: string, exerciseMeta?: { id?: string; name: string }) => {
    const wasDone = !!completedDrills[drillKey];
    setCompletedDrills(prev => {
      const next = { ...prev, [drillKey]: !prev[drillKey] };
      try {
        localStorage.setItem("fit_home_completed_drills", JSON.stringify(next));
      } catch {}
      return next;
    });
    if (!wasDone && exerciseMeta?.name) {
      recordCompletedExercise({
        id: String(exerciseMeta.id || drillKey),
        name: exerciseMeta.name,
        dayNumber: selectedDayNumber
      }).catch(() => {});
    }
  };

  const parseRestSeconds = (restStr: string): number => {
    const match = (restStr || "").match(/(\d+)/);
    return match ? parseInt(match[1], 10) : 45;
  };

  // Cardio logging modal
  const [cardioType, setCardioType] = useState<"5 KM Run" | "5 KM Walk">("5 KM Walk");
  const [cardioDuration, setCardioDuration] = useState<number>(40);
  const [cardioNotes, setCardioNotes] = useState<string>("");
  const [cardioSuccessMsg, setCardioSuccessMsg] = useState<string>("");

  // Weight log input
  const [newWeightInput, setNewWeightInput] = useState<string>("");

  // Admin Custom Media state
  const [adminSelectedExerciseKey, setAdminSelectedExerciseKey] = useState<string>("push_ups");
  const [adminMediaUrl, setAdminMediaUrl] = useState<string>("");
  const [adminMediaType, setAdminMediaType] = useState<"image" | "video">("image");
  const [adminUploadStatus, setAdminUploadStatus] = useState<string>("");
  const [celebrationModalData, setCelebrationModalData] = useState<{
    isOpen: boolean;
    completedDay: number;
    totalDays: number;
    streakCount: number;
    caloriesBurned: number;
    exercisesCount: number;
  } | null>(null);

  const todayDateStr = useMemo(() => getLocalDateKey(Date.now(), user?.timeZone), [user?.timeZone]);

  // 1. Fetch user state on mount
  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      let loadedState: HomeChallengeState | null = null;
      if (!user || !user.uid) {
        // Check localStorage for offline/guest persistence
        const cached = localStorage.getItem("fit_home_challenge_state");
        if (cached) {
          try {
            loadedState = JSON.parse(cached);
          } catch (e) {}
        }
        if (loadedState && isMounted) {
          setState(loadedState);
          setSelectedDayNumber(loadedState.currentDay || 1);
        }
        if (isMounted) setLoading(false);
        return;
      }

      const uidKey = user.uid ? user.uid.trim() : "guest";
      const local = localStorage.getItem(`fit_home_challenge_${uidKey}`);
      if (local) {
        try {
          loadedState = JSON.parse(local);
          if (loadedState && loadedState.onboarding && isMounted) {
            setState(loadedState);
            setSelectedDayNumber(loadedState.currentDay || 1);
            setLoading(false);
          }
        } catch (e) {}
      }

      try {
        const authUid = !isMockFirebase ? await waitForVerifiedFirebaseUid(user.uid) : null;
        if (authUid) {
          const docRef = doc(db, "home_workout_challenge", authUid);
          const snap = await Promise.race([
            getDoc(docRef),
            new Promise<null>(resolve => setTimeout(() => resolve(null), 1500))
          ]);
          if (snap && snap.exists()) {
            loadedState = snap.data() as HomeChallengeState;
          }
        }
      } catch (e) {
        console.warn("[HomeChallenge] Firestore fetch fallback:", e);
      }

      if (isMounted) {
        if (loadedState && loadedState.onboarding) {
          setState(loadedState);
          setSelectedDayNumber(loadedState.currentDay || 1);
        } else {
          const isCompletedLocally = localStorage.getItem(`fit_onboarding_completed_${user.uid}`) === "true";
          const hasStats = Boolean(Number(user.age) > 0 && Number(user.height) > 0 && Number(user.weight) > 0);
          if (user.onboardingCompleted === true || hasStats || isCompletedLocally || isAdmin) {
            const tier = resolveAthleteTier(user, loadedState);
            const tierLabel: HomeOnboardingProfile["fitnessLevel"] =
              tier === "advanced" ? "Advanced" : tier === "intermediate" ? "Intermediate" : "Beginner";
            const autoProfile: HomeOnboardingProfile = {
              gender: String((user as any).gender || "").toLowerCase() === "female" ? "Female" : "Male",
              age: Number((user as any).age) || 28,
              currentWeight: Number((user as any).weight) || 75,
              height: Number((user as any).height) || 175,
              fitnessLevel: tierLabel,
              mainGoal: "Lose body fat",
              trainingDaysPerWeek: 5,
              currentAbilityLevel: tier === "advanced" ? "Advanced" : tier === "intermediate" ? "Some Experience" : "Complete Beginner",
              workoutTimePreference: "Morning",
              startDate: new Date().toISOString()
            };
            const autoState: HomeChallengeState = {
              ...(loadedState || DEFAULT_CHALLENGE_STATE),
              userId: user.uid,
              onboarding: autoProfile,
              currentDay: loadedState?.currentDay || 1,
              updatedAt: new Date().toISOString()
            };
            setState(autoState);
            setSelectedDayNumber(autoState.currentDay || 1);
            saveState(autoState).catch(() => {});
          } else if (loadedState) {
            setState(loadedState);
            setSelectedDayNumber(loadedState.currentDay || 1);
          }
        }
        setLoading(false);
      }
    }

    loadData();
    return () => { isMounted = false; };
  }, [user?.uid]);

  // Land on the Challenge Overview page on open unless explicitly resuming straight to the GIF player
  useEffect(() => {
    if (hasAutoLedRef.current) return;
    if (!isPremium || loading || !state.onboarding) return;
    hasAutoLedRef.current = true;
    setActiveTab("workout");
    let shouldFocusPlayer = false;
    try {
      shouldFocusPlayer = window.sessionStorage.getItem("afh_focus_gif_player") === "1";
      window.sessionStorage.removeItem("afh_focus_gif_player");
    } catch {}
    if (shouldFocusPlayer) {
      scrollToGifPlayer("home-workout-player-section");
    }
  }, [isPremium, loading, state.onboarding]);

  // Persist stop point whenever day or active exercise index changes
  useEffect(() => {
    if (loading || !state.onboarding) return;
    try {
      localStorage.setItem(`fit_home_ex_idx_${user?.uid || "guest"}`, String(activeExerciseIndex));
    } catch {}
    if (recordProgramStopPoint) {
      recordProgramStopPoint(
        "home_180",
        `Day ${selectedDayNumber}: ${currentWorkout?.title || "Home Workout"}`,
        `hw-d${selectedDayNumber}-ex${activeExerciseIndex + 1}`,
        selectedDayNumber,
        Math.ceil(selectedDayNumber / 7),
        { currentWorkoutIndex: activeExerciseIndex }
      );
    }
  }, [selectedDayNumber, activeExerciseIndex, loading]);

  // Sync state to local and Firestore
  const saveState = async (newState: HomeChallengeState) => {
    setState(newState);
    const uidKey = user?.uid ? user.uid.trim() : "guest";
    const storageKey = user?.uid ? `fit_home_challenge_${uidKey}` : "fit_home_challenge_state";
    localStorage.setItem(storageKey, JSON.stringify(newState));

    const authUid = !isMockFirebase ? getVerifiedFirebaseUid(user?.uid) : null;
    if (authUid) {
      try {
        const docRef = doc(db, "home_workout_challenge", authUid);
        await safeFirestoreSetDoc(docRef, cleanFirestoreData({ ...newState, updatedAt: new Date().toISOString() }), { merge: true });
      } catch (e) {
        console.warn("[HomeChallenge] Firestore sync notice:", e);
      }
    }
  };

  // Timer interval
  useEffect(() => {
    let interval: any = null;
    if (isTimerRunning && timerSeconds > 0) {
      interval = setInterval(() => {
        setTimerSeconds((prev) => prev - 1);
      }, 1000);
    } else if (timerSeconds === 0 && isTimerRunning) {
      setIsTimerRunning(false);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isTimerRunning, timerSeconds]);

  const startTimer = (seconds: number) => {
    setTimerInitial(seconds);
    setTimerSeconds(seconds);
    setIsTimerRunning(true);
  };

  const stopTimer = () => {
    setIsTimerRunning(false);
  };

  const resetTimer = () => {
    setIsTimerRunning(false);
    setTimerSeconds(timerInitial);
  };

  // Listen for admin schedule overrides updates
  const [overrideTick, setOverrideTick] = useState(0);
  useEffect(() => {
    const unsub = subscribeScheduleOverrides(() => setOverrideTick(t => t + 1));
    return () => {
      unsub();
    };
  }, []);

  // Get current selected day workout
  const currentWorkout: HomeDailyWorkout = useMemo(() => {
    const resolvedTier = resolveAthleteTier(user, state);
    const athleteLvl = (resolvedTier.charAt(0).toUpperCase() + resolvedTier.slice(1)) as "Beginner" | "Intermediate" | "Advanced";
    return getHomeWorkoutForDay(selectedDayNumber, athleteLvl, state.onboarding, exercises, selectedTrack);
  }, [selectedDayNumber, state, exercises, selectedTrack, overrideTick, user]);

  // Resolved workout exercises honoring member weekly customization and admin overrides
  const effectiveHomeExercises = useMemo(() => {
    if (resolvedSchedule.isUnassigned || resolvedSchedule.isRestDay || resolvedSchedule.isCardioOnly) {
      return [];
    }
    if (resolvedSchedule.isMemberCustomized && resolvedSchedule.workoutExercises.length > 0) {
      return resolvedSchedule.workoutExercises.map((ex: any, i: number) => ({
        id: ex.id || `home_sched_${selectedDayNumber}_${i}`,
        name: ex.exerciseName || ex.name || `Exercise ${i + 1}`,
        gifUrl: ex.customMediaUrl ?? ex.gifUrl ?? "",
        repsOrDuration: ex.reps || (ex.sets ? `${ex.sets} sets` : "12 reps"),
        restPeriod: ex.restTime || "45s",
        workoutType: ex.workoutType || "Strength",
        targetMuscles: Array.isArray(ex.muscleGroup)
          ? ex.muscleGroup
          : ex.muscleGroup
          ? [ex.muscleGroup]
          : ["Full Body"],
        beginnerModification: ex.instructions?.[0] || ex.formInstructions || "",
        formInstructions: ex.formInstructions || ""
      }));
    }
    if (currentWorkout.exercises.length > 0) {
      return currentWorkout.exercises;
    }
    return resolvedSchedule.workoutExercises.map((ex: any, i: number) => ({
      id: ex.id || `home_res_${selectedDayNumber}_${i}`,
      name: ex.exerciseName || ex.name || `Exercise ${i + 1}`,
      gifUrl: ex.customMediaUrl ?? ex.gifUrl ?? "",
      repsOrDuration: ex.reps || "12 reps",
      restPeriod: ex.restTime || "45s",
      workoutType: ex.workoutType || "Strength",
      targetMuscles: [ex.muscleGroup || "Full Body"],
      beginnerModification: ex.instructions?.[0] || ex.formInstructions || "",
      formInstructions: ex.formInstructions || ""
    }));
  }, [resolvedSchedule, currentWorkout.exercises, selectedDayNumber]);

  // Exercise Swapper State (when users lack equipment or want an alternative from the same category)
  const [swappingExerciseItem, setSwappingExerciseItem] = useState<{ exercise: any; index: number } | null>(null);
  const [userSwappedDrills, setUserSwappedDrills] = useState<Record<string, any>>(() => {
    try {
      const saved = localStorage.getItem("fit_home_user_swaps");
      return saved ? JSON.parse(saved) : {};
    } catch (e) {
      return {};
    }
  });

  const handleSwapHomeDrill = (newEx: Exercise) => {
    if (!swappingExerciseItem) return;
    const { index } = swappingExerciseItem;
    const key = `${selectedDayNumber}_${index}`;
    const raw = currentWorkout.exercises[index] || swappingExerciseItem.exercise;
    const wType = detectWorkoutType(newEx.name, raw?.repsOrDuration || "");
    const updated: HomeExercise = {
      ...raw,
      id: newEx.id,
      name: newEx.name,
      gifUrl: newEx.gifUrl || (newEx as any).customMediaUrl || raw.gifUrl,
      workoutType: wType,
      targetMuscles: newEx.muscleGroups || raw.targetMuscles,
      beginnerModification: newEx.trainerTips || raw.beginnerModification
    };
    const nextSwaps = {
      ...userSwappedDrills,
      [key]: updated
    };
    setUserSwappedDrills(nextSwaps);
    try {
      localStorage.setItem("fit_home_user_swaps", JSON.stringify(nextSwaps));
    } catch (e) {}
    setSwappingExerciseItem(null);
  };

  // Reset active exercise index when user switches day
  useEffect(() => {
    setActiveExerciseIndex(0);
  }, [selectedDayNumber]);

  // Preload next exercise GIFs in the background for instant transitions
  useEffect(() => {
    if (!currentWorkout || !currentWorkout.exercises || currentWorkout.exercises.length === 0) return;

    // 1. Immediately preload the active and next exercise with high priority
    const currentEx = currentWorkout.exercises[activeExerciseIndex];
    const nextEx = currentWorkout.exercises[activeExerciseIndex + 1];

    if (currentEx) {
      const url = currentEx.gifUrl || getExerciseGifUrl(currentEx.name);
      if (url) {
        const resolved = resolveAdminMediaUrl(url);
        if (resolved) preloadImage(resolved, true);
      }
    }

    if (nextEx) {
      const url = nextEx.gifUrl || getExerciseGifUrl(nextEx.name);
      if (url) {
        const resolved = resolveAdminMediaUrl(url);
        if (resolved) preloadImage(resolved, true);
      }
    }

    // 2. Preload the next-next exercise and remaining exercises in background on idle
    const timer = setTimeout(() => {
      const nextNextEx = currentWorkout.exercises[activeExerciseIndex + 2];
      if (nextNextEx) {
        const url = nextNextEx.gifUrl || getExerciseGifUrl(nextNextEx.name);
        if (url) {
          const resolved = resolveAdminMediaUrl(url);
          if (resolved) preloadImage(resolved, false);
        }
      }

      // Preload the rest of the daily workout exercises
      currentWorkout.exercises.forEach((ex, idx) => {
        if (idx !== activeExerciseIndex && idx !== activeExerciseIndex + 1 && idx !== activeExerciseIndex + 2) {
          const url = ex.gifUrl || getExerciseGifUrl(ex.name);
          if (url) {
            const resolved = resolveAdminMediaUrl(url);
            if (resolved) preloadImage(resolved, false);
          }
        }
      });
    }, 150);

    return () => clearTimeout(timer);
  }, [currentWorkout, activeExerciseIndex]);

  // Onboarding completion
  const handleCompleteOnboarding = () => {
    const profile: HomeOnboardingProfile = {
      gender: formData.gender as any || "Male",
      age: Number(formData.age) || 28,
      currentWeight: Number(formData.currentWeight) || 75,
      height: Number(formData.height) || 175,
      fitnessLevel: formData.fitnessLevel as any || "Beginner",
      mainGoal: formData.mainGoal as any || "Lose body fat",
      trainingDaysPerWeek: Number(formData.trainingDaysPerWeek) || 5,
      currentAbilityLevel: formData.currentAbilityLevel as any || "Complete Beginner",
      workoutTimePreference: formData.workoutTimePreference as any || "Morning",
      startingPhotoUrl: photoPreview || undefined,
      startDate: new Date().toISOString()
    };

    const newState: HomeChallengeState = {
      ...state,
      userId: user?.uid || "guest",
      onboarding: profile,
      currentDay: 1,
      completedDays: [],
      weightLogs: [{ date: todayDateStr, weight: profile.currentWeight }],
      streaks: { currentStreak: 1, longestStreak: 1, lastActiveDate: todayDateStr },
      achievements: ["badge_first_step"],
      updatedAt: new Date().toISOString()
    };

    saveState(newState);
    setActiveTab("workout");
    scrollToGifPlayer("home-workout-player-section");
  };

  // Toggle workout completion
  const handleToggleWorkoutComplete = (dayNum: number, skipCelebrationModal = false) => {
    const isCompleted = state.completedDays.includes(dayNum);
    let newCompletedDays: number[];
    let newAchievements = [...state.achievements];

    if (isCompleted) {
      newCompletedDays = state.completedDays.filter((d) => d !== dayNum);
    } else {
      newCompletedDays = [...state.completedDays, dayNum];

      // Check milestones
      if (newCompletedDays.length >= 1 && !newAchievements.includes("badge_first_step")) {
        newAchievements.push("badge_first_step");
      }
      if (newCompletedDays.length >= 7 && !newAchievements.includes("badge_week_1")) {
        newAchievements.push("badge_week_1");
      }
      if (dayNum >= 30 && !newAchievements.includes("badge_phase_1")) {
        newAchievements.push("badge_phase_1");
      }
      if (newCompletedDays.length >= 60 && !newAchievements.includes("badge_day_60")) {
        newAchievements.push("badge_day_60");
      }
      if (dayNum >= 75 && !newAchievements.includes("badge_phase_2")) {
        newAchievements.push("badge_phase_2");
      }
      if (dayNum >= 90 && !newAchievements.includes("badge_day_90")) {
        newAchievements.push("badge_day_90");
      }
      if (dayNum >= 130 && !newAchievements.includes("badge_phase_3")) {
        newAchievements.push("badge_phase_3");
      }
      if (dayNum >= 180 && !newAchievements.includes("badge_phase_4")) {
        newAchievements.push("badge_phase_4");
      }
    }

    const nextDay = !isCompleted && dayNum === state.currentDay && dayNum < 180 
      ? dayNum + 1 
      : state.currentDay;

    const newStreak = !isCompleted 
      ? state.streaks.currentStreak + 1 
      : Math.max(0, state.streaks.currentStreak - 1);

    const newState: HomeChallengeState = {
      ...state,
      currentDay: nextDay,
      completedDays: newCompletedDays,
      achievements: newAchievements,
      streaks: {
        currentStreak: newStreak,
        longestStreak: Math.max(state.streaks.longestStreak, newStreak),
        lastActiveDate: todayDateStr
      },
      updatedAt: new Date().toISOString()
    };

    saveState(newState);

    if (!isCompleted) {
      recordDailyWorkoutCompletion("home_180_challenge", dayNum);
      recordCompletedDay({
        caloriesBurned: 350,
        durationMinutes: currentWorkout.estimatedMinutes || 35,
        dayNumber: dayNum
      }).catch(() => {});
      if (!skipCelebrationModal) {
        setCelebrationModalData({
          isOpen: true,
          completedDay: dayNum,
          totalDays: 180,
          streakCount: newStreak,
          caloriesBurned: 350,
          exercisesCount: effectiveHomeExercises.length || currentWorkout.exercises?.length || 12
        });
      }
    }
  };

  // Cardio Logging
  const handleLogCardio = () => {
    const newLog = {
      dayNumber: selectedDayNumber,
      type: cardioType,
      durationMinutes: Number(cardioDuration) || 40,
      date: todayDateStr,
      notes: cardioNotes
    };

    const newCardioDays = Array.from(new Set([...state.completedCardioDays, selectedDayNumber]));
    const newState: HomeChallengeState = {
      ...state,
      completedCardioDays: newCardioDays,
      cardioLogs: [newLog, ...state.cardioLogs],
      updatedAt: new Date().toISOString()
    };

    saveState(newState);
    setCardioSuccessMsg(`Great job! Logged 5 KM ${cardioType.includes("Run") ? "Run" : "Walk"} for Day ${selectedDayNumber}.`);
    setTimeout(() => setCardioSuccessMsg(""), 4000);
  };

  // Lifestyle checklist toggle
  const handleToggleLifestyle = (key: keyof DailyLifestyleHabits, customValue?: any) => {
    const currentToday: DailyLifestyleHabits = state.lifestyleChecklist[todayDateStr] || {
      walkAfterMeals: false,
      noEatingAfter730PM: false,
      water3Liters: false,
      sleep8Hours: false,
      waterAmountMl: 0,
      walkMinutes: 0
    };

    const nextValue = customValue !== undefined ? customValue : !currentToday[key];
    const updatedToday: DailyLifestyleHabits = {
      ...currentToday,
      [key]: nextValue
    };

    const newState: HomeChallengeState = {
      ...state,
      lifestyleChecklist: {
        ...state.lifestyleChecklist,
        [todayDateStr]: updatedToday
      },
      updatedAt: new Date().toISOString()
    };

    saveState(newState);
  };

  // Add weight log
  const handleAddWeightLog = () => {
    const val = parseFloat(newWeightInput);
    if (isNaN(val) || val <= 30 || val >= 300) return;

    const updatedLogs = [{ date: todayDateStr, weight: val }, ...state.weightLogs];
    const newState: HomeChallengeState = {
      ...state,
      weightLogs: updatedLogs,
      updatedAt: new Date().toISOString()
    };

    saveState(newState);
    setNewWeightInput("");
  };

  // Admin Media Upload handler
  const handleAdminSaveMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminMediaUrl.trim()) return;

    setAdminUploadStatus("Uploading & syncing to Firebase Storage / Firestore...");
    try {
      const res = await saveExerciseMediaToDatabase(
        adminSelectedExerciseKey,
        adminMediaUrl.trim(),
        adminMediaType
      );

      if (res.success) {
        setAdminUploadStatus("✅ Successfully saved custom GIF across the entire platform!");
        setTimeout(() => setAdminUploadStatus(""), 4000);
      } else {
        setAdminUploadStatus("⚠️ Stored in active session / fallback cache");
      }
    } catch (err: any) {
      setAdminUploadStatus(`Error: ${err.message}`);
    }
  };

  // Calculated metrics
  const totalCompletedWorkouts = state.completedDays.length;
  const totalCompletedCardio = state.completedCardioDays.length;
  const progressPercent = Math.round((totalCompletedWorkouts / 180) * 100);

  const todayLifestyle = state.lifestyleChecklist[todayDateStr] || {
    walkAfterMeals: false,
    noEatingAfter730PM: false,
    water3Liters: false,
    sleep8Hours: false
  };

  const { programs: catalogPrograms } = useProgramCatalog(false);
  const homeCatalogEntry = catalogPrograms.find((p) => p.id === "home_180");

  // ----------------------------------------------------
  // GUEST / FREE PREVIEW (NON-PREMIUM)
  // ----------------------------------------------------
  if (!isPremium) {
    return (
      <div className="min-h-screen bg-transparent text-[#171717] dark:text-white py-6 sm:py-8 px-3 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full overflow-x-hidden space-y-6">
        <GymPageBackdrop tone="obsidian" />

        <ProgramHeroBanner
          title={homeCatalogEntry?.title || "180 Day Home Workout Challenge"}
          shortDescription={
            homeCatalogEntry?.shortDescription ||
            "Structured bodyweight training and home fitness progression."
          }
          heroImageUrl={homeCatalogEntry?.heroImageUrl || "/assets/programs/home-workout-180-day.jpg"}
          fallbackImageUrl="/assets/programs/home-workout-180-day.jpg"
          duration={homeCatalogEntry?.duration || "180 Days"}
          difficulty={homeCatalogEntry?.difficulty || "Beginner–Advanced"}
          isPremium={Boolean(homeCatalogEntry?.isPremium)}
          enrolled={false}
          onBackToChallenges={() => triggerAppBack()}
          onPrimaryCta={() => setView(user ? "pricing" : "login")}
          primaryCtaLabel={user ? "Start Program" : "Sign In to Start"}
        />

        <div className="bg-white dark:bg-[#141414] rounded-3xl border border-black/10 dark:border-[#242424] shadow-sm p-5 sm:p-8 space-y-8">
          <div className="flex flex-wrap justify-center gap-2">
              <span className="px-3 py-1 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#333333] dark:text-neutral-300 text-xs font-bold font-mono">
                Men &amp; Women
              </span>
              <span className="px-3 py-1 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#333333] dark:text-neutral-300 text-xs font-bold font-mono">
                100% Zero Equipment
              </span>
              <span className="px-3 py-1 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#333333] dark:text-neutral-300 text-xs font-bold font-mono">
                Scheduled 5 KM Run/Walk Days
              </span>
              <span className="px-3 py-1 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#333333] dark:text-neutral-300 text-xs font-bold font-mono">
                7:30 PM Lifestyle Protocol
              </span>
            </div>

          {/* 4 Phases Overview Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {HOME_PROGRAM_PHASES.map((phase) => (
              <div 
                key={phase.phaseNumber} 
                className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase font-mono text-[#E53935]">
                      Phase {phase.phaseNumber}
                    </span>
                    <span className="text-[10px] font-mono text-[#8A6D12] dark:text-[#D4AF37] bg-white dark:bg-black px-2 py-0.5 rounded-full border border-[#E5E5E5] dark:border-neutral-800">
                      {phase.dayRange}
                    </span>
                  </div>
                  <h3 className="text-sm font-black text-[#171717] dark:text-white leading-snug">
                    {phase.name}
                  </h3>
                  <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                    {phase.description}
                  </p>
                </div>
                <div className="pt-2 border-t border-[#E5E5E5] dark:border-neutral-800 text-[10px] font-mono text-[#555555] dark:text-neutral-400 font-bold">
                  {phase.dayRange}
                </div>
              </div>
            ))}
          </div>

          {/* Key Features Callout */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-white rounded-3xl p-6 sm:p-8">
            <div className="space-y-2">
              <div className="h-10 w-10 rounded-xl bg-[#E53935]/10 dark:bg-[#E53935]/15 text-[#E53935] border border-[#E53935]/25 dark:border-[#E53935]/30 flex items-center justify-center font-bold">
                <Dumbbell className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-sm text-[#171717] dark:text-white">Progressive Bodyweight Architecture</h4>
              <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                Step-by-step progressions from beginner variations (knee push-ups, chair squats) to master-level calisthenics.
              </p>
            </div>

            <div className="space-y-2">
              <div className="h-10 w-10 rounded-xl bg-[#D4AF37]/15 text-[#8A6D12] dark:text-[#D4AF37] border border-[#D4AF37]/30 flex items-center justify-center font-bold">
                <Footprints className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-sm text-[#171717] dark:text-white">Scheduled 5 KM Run or Walk</h4>
              <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                Built-in aerobic run and walk days with personal logging and milestones to maximize cardiovascular vitality.
              </p>
            </div>

            <div className="space-y-2">
              <div className="h-10 w-10 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-bold">
                <Apple className="w-5 h-5" />
              </div>
              <h4 className="font-bold text-sm text-[#171717] dark:text-white">Nutrition Matrix &amp; 7:30 PM Target</h4>
              <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                Whole food protein blueprints (eggs, fish, beans, yam, oats) and actionable lifestyle habits to prevent late-night eating.
              </p>
            </div>
          </div>

          {/* Program Structure Overview (No sample workouts until Admin assigns routines) */}
          <div className="bg-[#F7F7F7] dark:bg-[#151515] rounded-2xl border border-[#E5E5E5] dark:border-[#2A2A2A] p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-mono font-bold text-[#E10600] uppercase">Admin-Configured Schedule</span>
                <h3 className="text-lg font-black text-[#171717] dark:text-white">Day 1 to Day 180 Progressive Progression</h3>
              </div>
              <span className="px-3 py-1 bg-[#D4AF37]/15 text-[#8A6D12] dark:text-[#F4D06F] border border-[#D4AF37]/30 text-xs font-bold rounded-full font-mono">
                Zero Equipment • Home Track
              </span>
            </div>
            <p className="text-xs text-[#555555] dark:text-[#BDBDBD] leading-relaxed">
              Daily workouts, movement demonstrations, and timed circuits are populated dynamically by the coaching admin for each training day upon enrollment.
            </p>
          </div>

          {/* CTA Banner */}
          <div className="text-center space-y-4 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800">
            <div className="space-y-1">
              <h3 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white">
                Ready to transform your physique from home?
              </h3>
              <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400 max-w-xl mx-auto">
                Join thousands of athletes who transformed their stamina, strength, and health without stepping into a gym.
              </p>
            </div>

            <button
              onClick={() => setView("pricing")}
              className="min-h-[48px] inline-flex items-center gap-2 px-8 py-4 bg-[#E53935] hover:bg-[#C62828] text-white rounded-2xl font-black text-sm uppercase tracking-wider shadow-lg hover:shadow-[#E53935]/25 transition cursor-pointer"
            >
              <Crown className="w-5 h-5 text-[#D4AF37]" />
              <span>Unlock 180 Day Home Challenge with Premium</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-transparent text-[#171717] dark:text-white flex flex-col items-center justify-center p-6 text-center">
        <GymPageBackdrop tone="obsidian" />
        <div className="w-14 h-14 rounded-full border-4 border-[#E5E5E5] dark:border-neutral-800 border-t-[#E53935] animate-spin mb-4" />
        <h2 className="text-lg font-black text-[#171717] dark:text-white uppercase">Loading 180 Day Home Challenge...</h2>
        <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1">Synchronizing your daily bodyweight schedule...</p>
      </div>
    );
  }

  // ----------------------------------------------------
  // ONBOARDING WIZARD FOR FIRST TIME USERS
  // ----------------------------------------------------
  if (!state.onboarding) {
    return (
      <div className="min-h-screen bg-transparent text-[#171717] dark:text-white py-6 sm:py-8 px-3 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full space-y-6">
        <GymPageBackdrop tone="obsidian" />
        <ProgramHeroBanner
          title={homeCatalogEntry?.title || "180 Day Home Workout Challenge"}
          shortDescription={
            homeCatalogEntry?.shortDescription ||
            "Structured bodyweight training and home fitness progression."
          }
          heroImageUrl={homeCatalogEntry?.heroImageUrl || "/assets/programs/home-workout-180-day.jpg"}
          fallbackImageUrl="/assets/programs/home-workout-180-day.jpg"
          duration={homeCatalogEntry?.duration || "180 Days"}
          difficulty={homeCatalogEntry?.difficulty || "Beginner–Advanced"}
          isPremium={Boolean(homeCatalogEntry?.isPremium)}
          enrolled={false}
          onBackToChallenges={() => triggerAppBack()}
          onPrimaryCta={() => document.getElementById("home-onboarding-wizard")?.scrollIntoView({ behavior: "smooth", block: "start" })}
          primaryCtaLabel="Complete Quick Setup"
        />
        <div id="home-onboarding-wizard" className="bg-white dark:bg-[#141414] rounded-3xl border border-black/10 dark:border-[#242424] shadow-sm p-6 sm:p-10 space-y-8">
          
          {/* Header */}
          <div className="space-y-2 text-center">
            <span className="text-xs font-mono font-black uppercase text-[#8A6D12] dark:text-[#D4AF37] tracking-wider">
              Step {onboardingStep} of 4 • Personalized Setup
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-[#171717] dark:text-white uppercase">
              180 Day Home Workout Challenge Onboarding
            </h1>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400 max-w-xl mx-auto">
              Tell us about yourself so we can calibrate your 180-day bodyweight journey for optimal progress and safety.
            </p>
          </div>

          {/* Progress Bar */}
          <div className="w-full bg-[#E5E5E5] dark:bg-neutral-800 h-2 rounded-full overflow-hidden">
            <div 
              className="bg-[#E53935] h-full transition-all duration-300 rounded-full" 
              style={{ width: `${(onboardingStep / 4) * 100}%` }}
            />
          </div>

          {/* Step 1: Basic Biometrics */}
          {onboardingStep === 1 && (
            <div className="space-y-6">
              <h3 className="text-base font-black text-[#171717] dark:text-white uppercase">1. Gender &amp; Core Biometrics</h3>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-[#333333] dark:text-neutral-300">Gender</label>
                  <div className="grid grid-cols-2 gap-2">
                    {["Male", "Female"].map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setFormData({ ...formData, gender: g as any })}
                        className={`min-h-[44px] p-3 rounded-xl border text-xs font-bold cursor-pointer transition ${
                          formData.gender === g 
                            ? "bg-[#E53935] text-white border-[#E53935] shadow-sm" 
                            : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-[#333333] dark:text-neutral-300">Age (Years)</label>
                  <input
                    type="number"
                    min={14}
                    max={95}
                    value={formData.age || ""}
                    onChange={(e) => setFormData({ ...formData, age: parseInt(e.target.value) || 0 })}
                    className="min-h-[44px] w-full p-3 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#0B0B0F] text-[#171717] dark:text-white text-xs font-bold focus:ring-2 focus:ring-[#E53935] outline-none"
                    placeholder="e.g. 28"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-[#333333] dark:text-neutral-300">Current Weight (kg)</label>
                  <input
                    type="number"
                    min={35}
                    max={250}
                    value={formData.currentWeight || ""}
                    onChange={(e) => setFormData({ ...formData, currentWeight: parseFloat(e.target.value) || 0 })}
                    className="min-h-[44px] w-full p-3 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#0B0B0F] text-[#171717] dark:text-white text-xs font-bold focus:ring-2 focus:ring-[#E53935] outline-none"
                    placeholder="e.g. 75"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-[#333333] dark:text-neutral-300">Height (cm)</label>
                  <input
                    type="number"
                    min={120}
                    max={230}
                    value={formData.height || ""}
                    onChange={(e) => setFormData({ ...formData, height: parseInt(e.target.value) || 0 })}
                    className="min-h-[44px] w-full p-3 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#0B0B0F] text-[#171717] dark:text-white text-xs font-bold focus:ring-2 focus:ring-[#E53935] outline-none"
                    placeholder="e.g. 175"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-4">
                <button
                  type="button"
                  onClick={() => setOnboardingStep(2)}
                  className="min-h-[44px] px-6 py-3 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer"
                >
                  <span>Next: Goals &amp; Experience</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 2: Goal & Fitness Level */}
          {onboardingStep === 2 && (
            <div className="space-y-6">
              <h3 className="text-base font-black text-[#171717] dark:text-white uppercase">2. Main Goal &amp; Experience Level</h3>

              <div className="space-y-2">
                <label className="text-xs font-bold text-[#333333] dark:text-neutral-300">Primary Goal</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    "Build muscle",
                    "Lose body fat",
                    "Improve fitness",
                    "Build strength",
                    "Improve endurance",
                    "General fitness"
                  ].map((goal) => (
                    <button
                      key={goal}
                      type="button"
                      onClick={() => setFormData({ ...formData, mainGoal: goal as any })}
                      className={`min-h-[44px] p-3 rounded-xl border text-xs font-bold cursor-pointer transition text-left ${
                        formData.mainGoal === goal 
                          ? "bg-[#E53935] text-white border-[#E53935] shadow-sm" 
                          : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
                      }`}
                    >
                      {goal}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-[#333333] dark:text-neutral-300">Fitness Level</label>
                <div className="grid grid-cols-3 gap-2">
                  {["Beginner", "Intermediate", "Advanced"].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setFormData({ ...formData, fitnessLevel: lvl as any })}
                      className={`min-h-[44px] p-3 rounded-xl border text-xs font-bold cursor-pointer transition ${
                        formData.fitnessLevel === lvl 
                          ? "bg-[#D4AF37] text-black border-[#D4AF37] shadow-sm" 
                          : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-[#333333] dark:text-neutral-300">Current Ability Level</label>
                <div className="grid grid-cols-2 gap-2">
                  {["Complete Beginner", "Some Experience", "Consistent", "Advanced"].map((ab) => (
                    <button
                      key={ab}
                      type="button"
                      onClick={() => setFormData({ ...formData, currentAbilityLevel: ab as any })}
                      className={`min-h-[44px] p-3 rounded-xl border text-xs font-bold cursor-pointer transition ${
                        formData.currentAbilityLevel === ab 
                          ? "bg-[#E53935]/10 dark:bg-[#E53935]/15 text-[#C62828] dark:text-[#FF8A80] border-[#E53935]/50 font-extrabold" 
                          : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
                      }`}
                    >
                      {ab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-between pt-4">
                <button
                  type="button"
                  onClick={() => setOnboardingStep(1)}
                  className="min-h-[44px] px-5 py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#333333] dark:text-neutral-300 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setOnboardingStep(3)}
                  className="min-h-[44px] px-6 py-3 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer"
                >
                  <span>Next: Schedule &amp; Preference</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 3: Schedule & Preference */}
          {onboardingStep === 3 && (
            <div className="space-y-6">
              <h3 className="text-base font-black text-[#171717] dark:text-white uppercase">3. Training Frequency &amp; Preferred Time</h3>

              <div className="space-y-2">
                <label className="text-xs font-bold text-[#333333] dark:text-neutral-300">
                  How many days per week can you train at home?
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {[3, 4, 5, 6, 7].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => setFormData({ ...formData, trainingDaysPerWeek: num })}
                      className={`min-h-[44px] p-3 rounded-xl border text-xs font-bold cursor-pointer transition text-center ${
                        formData.trainingDaysPerWeek === num 
                          ? "bg-[#E53935] text-white border-[#E53935] shadow-sm" 
                          : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
                      }`}
                    >
                      {num} Days
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-[#333333] dark:text-neutral-300">Preferred Workout Time</label>
                <div className="grid grid-cols-3 gap-2">
                  {["Morning", "Evening", "Flexible"].map((time) => (
                    <button
                      key={time}
                      type="button"
                      onClick={() => setFormData({ ...formData, workoutTimePreference: time as any })}
                      className={`min-h-[44px] p-3 rounded-xl border text-xs font-bold cursor-pointer transition ${
                        formData.workoutTimePreference === time 
                          ? "bg-[#D4AF37] text-black border-[#D4AF37] shadow-sm" 
                          : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
                      }`}
                    >
                      {time}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-between pt-4">
                <button
                  type="button"
                  onClick={() => setOnboardingStep(2)}
                  className="min-h-[44px] px-5 py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#333333] dark:text-neutral-300 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setOnboardingStep(4)}
                  className="min-h-[44px] px-6 py-3 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer"
                >
                  <span>Next: Starting Photo (Optional)</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Step 4: Optional Starting Photo & Launch */}
          {onboardingStep === 4 && (
            <div className="space-y-6">
              <h3 className="text-base font-black text-[#171717] dark:text-white uppercase">4. Starting Progress Checkpoint</h3>
              
              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-[#E53935]/10 dark:bg-[#E53935]/15 text-[#E53935] border border-[#E53935]/25 dark:border-[#E53935]/30 flex items-center justify-center shrink-0">
                    <Camera className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-[#171717] dark:text-white">Starting Progress Photo (Optional)</h4>
                    <p className="text-[11px] text-[#555555] dark:text-neutral-400">Upload a Day 1 photo to compare when you conquer Day 180.</p>
                  </div>
                </div>

                <div className="pt-2">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const reader = new FileReader();
                        reader.onloadend = () => {
                          setPhotoPreview(reader.result as string);
                        };
                        reader.readAsDataURL(file);
                      }
                    }}
                    className="text-xs text-[#333333] dark:text-neutral-300 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#E53935] file:text-white hover:file:bg-[#C62828] cursor-pointer"
                  />
                </div>

                {photoPreview && (
                  <div className="pt-2">
                    <img 
                      src={photoPreview} 
                      alt="Day 1 starting checkpoint" 
                      className="h-32 w-32 object-cover rounded-xl border border-[#E5E5E5] dark:border-neutral-700"
                    />
                  </div>
                )}
              </div>

              <div className="bg-[#F7F7F7] dark:bg-[#18181D] p-4 rounded-2xl border border-[#D4AF37]/30 text-xs space-y-1 text-[#222222] dark:text-neutral-200">
                <p className="font-bold flex items-center gap-1.5 text-[#8A6D12] dark:text-[#D4AF37]">
                  <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                  <span>180 Day Transformation Ready</span>
                </p>
                <p className="text-[#555555] dark:text-neutral-400 text-[11px] leading-relaxed">
                  Your customized zero-equipment program is assembled. Prepare for progressive daily workouts, scheduled 5 KM cardio days, and the 7:30 PM nutrition guideline.
                </p>
              </div>

              <div className="flex justify-between pt-4">
                <button
                  type="button"
                  onClick={() => setOnboardingStep(3)}
                  className="min-h-[44px] px-5 py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#333333] dark:text-neutral-300 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleCompleteOnboarding}
                  className="min-h-[44px] px-8 py-3.5 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg cursor-pointer"
                >
                  <Trophy className="w-4 h-4 text-[#D4AF37]" />
                  <span>Launch 180 Day Challenge</span>
                </button>
              </div>
            </div>
          )}

        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // MAIN ACTIVE 180-DAY CHALLENGE DASHBOARD
  // ----------------------------------------------------
  const hasRunnableHomeWorkout =
    !resolvedSchedule.isUnassigned &&
    !resolvedSchedule.isRestDay &&
    !resolvedSchedule.isCardioOnly &&
    (resolvedSchedule.isMemberCustomized || (!currentWorkout.isRestDay && !currentWorkout.is5KmCardioDay)) &&
    effectiveHomeExercises.length > 0;
  const showFocusedPlayer = isWorkoutExecutionMode && activeTab === "workout" && hasRunnableHomeWorkout;
  const shouldShowHomeStage = (): boolean => !showFocusedPlayer;

  if (shouldShowHomeStage()) {
    const homeWait = getProgramWaitState("home_180_challenge", user?.timeZone);
    const isHomeStrictLocked = Boolean(
      homeWait.isWaiting && homeWait.completedDay > 0
    );
    const isRestResolved =
      resolvedSchedule.isRestDay ||
      (!resolvedSchedule.isMemberCustomized && currentWorkout.isRestDay);
    const isCardioOnlyResolved =
      resolvedSchedule.isCardioOnly ||
      (!resolvedSchedule.isMemberCustomized && currentWorkout.is5KmCardioDay);
    return (
      <div className="min-h-[calc(100dvh-var(--header-h,3.75rem)-var(--nav-h,3.75rem)-var(--safe-top,0px)-var(--safe-bottom,0px))] w-full flex flex-col justify-center bg-transparent">
        <GymPageBackdrop tone="obsidian" />
        <ProgramTodayStage
          programId="home_180_challenge"
          programName={homeCatalogEntry?.title || "180 Day Home Workout Challenge"}
          dayNumber={selectedDayNumber}
          totalDays={180}
          weekdayLabel={resolvedSchedule.weekdayLabel}
          dateKey={resolvedSchedule.dateKey}
          exerciseCount={effectiveHomeExercises.length}
          isCompleted={state.completedDays.includes(selectedDayNumber) || isDayCompleted}
          track={selectedTrack}
          onTrackChange={setSelectedTrack}
          isLockedCooldown={isHomeStrictLocked}
          completedDay={homeWait.completedDay}
          nextDay={homeWait.nextDay}
          nextUnlockAt={homeWait.nextUnlockAt}
          onUnlocked={() => setSelectedDayNumber(homeWait.nextDay)}
          isRestDay={isRestResolved}
          restNotes={resolvedSchedule.restNotes}
          isCardioOnly={isCardioOnlyResolved}
          cardioDistanceKm={5}
          cardioNotes={resolvedSchedule.cardioPlan?.notes}
          isCombined={Boolean(resolvedSchedule.isCombined)}
          combinedCardioDone={combinedCardioDone}
          onFinishCardio={markCombinedCardioDone}
          onCompleteSpecialDay={() => handleToggleWorkoutComplete(selectedDayNumber)}
          onCustomizeSchedule={() => setCustomizerOpenTrigger((c) => c + 1)}
          nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
          nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
          onStartWorkout={() => {
            setActiveTab("workout");
            setIsWorkoutExecutionMode(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onChatWithCoach={() => setView("coach")}
          coachDescription="Need a modification, macro advice, or custom guidance for today's home workout? Launch your AI coach with your 180-day progress metrics."
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-transparent text-white py-4 sm:py-8 px-2 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full space-y-5 sm:space-y-6 overflow-x-hidden">
      <GymPageBackdrop tone="obsidian" />

      {!showFocusedPlayer && (
        <>
      <ProgramHeroBanner
        title={homeCatalogEntry?.title || "180 Day Home Workout Challenge"}
        shortDescription={
          homeCatalogEntry?.shortDescription ||
          "Structured bodyweight training and home fitness progression."
        }
        heroImageUrl={homeCatalogEntry?.heroImageUrl || "/assets/programs/home-workout-180-day.jpg"}
        fallbackImageUrl="/assets/programs/home-workout-180-day.jpg"
        duration={homeCatalogEntry?.duration || "180 Days"}
        difficulty={homeCatalogEntry?.difficulty || "Beginner–Advanced"}
        isPremium={Boolean(homeCatalogEntry?.isPremium)}
        enrolled={true}
        currentDay={selectedDayNumber}
        progressPercent={progressPercent}
        onBackToChallenges={() => triggerAppBack()}
        onPrimaryCta={() => {
          setActiveTab("workout");
          if (hasRunnableHomeWorkout) {
            setIsWorkoutExecutionMode(true);
            window.scrollTo({ top: 0, behavior: "smooth" });
          } else {
            scrollToGifPlayer("home-workout-player-section");
          }
        }}
        primaryCtaLabel={`Start Workout • Day ${selectedDayNumber}`}
      />

      {/* Compact Controls, Track Switcher & Phase Summary */}
      <div className="bg-[var(--surface)] dark:bg-[#141414] text-[var(--text)] dark:text-white rounded-3xl border border-[var(--border)] dark:border-[#242424] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-mono font-black uppercase text-[#E10600]">
              Phase {currentWorkout.phaseNumber} · {currentWorkout.phaseName.split(":")[1] || currentWorkout.phaseName}
            </span>
            <span className="text-xs font-mono text-[#D4AF37] font-bold">
              · Zero Equipment
            </span>
            <CloudSyncStatusBadge compact />
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {/* Track Switcher: Men vs Women */}
            <div className="flex items-center gap-1 p-1 bg-[var(--surface-2)] dark:bg-black rounded-2xl border border-[var(--border)] dark:border-neutral-800">
              <button
                type="button"
                onClick={() => setSelectedTrack("Men")}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                  selectedTrack === "Men"
                    ? "bg-[#E10600] text-white shadow-xs"
                    : "text-[var(--text-muted)] dark:text-neutral-400 hover:text-white"
                }`}
              >
                Men Track
              </button>
              <button
                type="button"
                onClick={() => setSelectedTrack("Women")}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                  selectedTrack === "Women"
                    ? "bg-rose-600 text-white shadow-xs"
                    : "text-[var(--text-muted)] dark:text-neutral-400 hover:text-white"
                }`}
              >
                Women Track
              </button>
            </div>

            {isAdmin && (
              <button
                onClick={() => setActiveTab("admin")}
                className="min-h-[44px] px-3.5 py-2 bg-[var(--surface)] dark:bg-[#18181D] hover:bg-neutral-800 border border-[var(--border)] dark:border-neutral-700 text-[var(--text)] dark:text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Admin GIF Manager</span>
              </button>
            )}
          </div>
        </div>

        {/* Motivational Dynamic Quote */}
        <div className="bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-4 flex items-center gap-3">
          <div className="h-8 w-8 rounded-xl bg-[#E10600]/15 text-[#E10600] border border-[#E10600]/30 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <p className="text-xs text-[#333333] dark:text-neutral-300 font-bold leading-relaxed">
            <strong className="text-[#9A7B1C] dark:text-[#D4AF37] font-mono">Day {selectedDayNumber} of 180:</strong> {currentWorkout.motivationalQuote}
          </p>
        </div>

        {/* Core Stats 5-Column Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
            <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400 uppercase font-bold block">Current Challenge Day</span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-xl font-black text-[#171717] dark:text-white font-mono">Day {selectedDayNumber}</span>
              <span className="text-[10px] font-mono text-neutral-500">/ 180</span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
            <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400 uppercase font-bold block">Completed Workouts</span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-xl font-black text-emerald-500 font-mono">{totalCompletedWorkouts}</span>
              <span className="text-[10px] font-mono text-neutral-500">days</span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
            <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400 uppercase font-bold block">5 KM Cardio Logs</span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-xl font-black text-sky-400 font-mono">{totalCompletedCardio}</span>
              <span className="text-[10px] font-mono text-neutral-500">sessions</span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
            <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400 uppercase font-bold block">Current Active Streak</span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="text-xl font-black text-[#8A6D12] dark:text-[#D4AF37] font-mono">{state.streaks.currentStreak}</span>
              <span className="text-[10px] font-mono text-neutral-500">streak days</span>
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 col-span-2 sm:col-span-1">
            <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400 uppercase font-bold block">7:30 PM Cut-Off Today</span>
            <div className="flex items-center gap-2 mt-1">
              <span className={`text-xs font-bold px-2 py-0.5 rounded-md font-mono ${
                todayLifestyle.noEatingAfter730PM 
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30" 
                  : "bg-[#D4AF37]/15 text-[#8A6D12] dark:text-[#F4D06F] border border-[#D4AF37]/30"
              }`}>
                {todayLifestyle.noEatingAfter730PM ? "Completed" : "Pending Target"}
              </span>
            </div>
          </div>
        </div>

        {/* Global Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px] font-mono font-bold text-[#666666] dark:text-neutral-400">
            <span>Overall 180 Day Progression</span>
            <span>{totalCompletedWorkouts} of 180 Days ({progressPercent}%)</span>
          </div>
          <div className="w-full bg-[#E5E5E5] dark:bg-neutral-800 h-2.5 rounded-full overflow-hidden">
            <div 
              className="bg-gradient-to-r from-[#E53935] to-[#D4AF37] h-full rounded-full transition-all duration-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Interactive Navigation Tabs */}
        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar border-t border-[var(--border)] dark:border-neutral-800 pt-4">
          {[
            { id: "workout", label: "Today's Workout", icon: Dumbbell },
            { id: "cardio", label: "5 KM Run / Walk", icon: Footprints },
            { id: "calendar", label: "Daily Schedule", icon: Calendar },
            { id: "lifestyle", label: "Lifestyle & 7:30 PM", icon: Clock },
            { id: "nutrition", label: "Nutrition & Foods", icon: Apple },
            { id: "progress", label: "Milestones & Metrics", icon: Trophy },
            ...(isAdmin ? [{ id: "admin", label: "Admin GIF Vault", icon: Shield }] : [])
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id as any);
                  if (tab.id === "workout") {
                    scrollToGifPlayer("home-workout-player-section");
                  }
                }}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 shrink-0 cursor-pointer ${
                  isActive
                    ? "bg-[#E53935] text-white shadow-xs"
                    : "bg-[var(--surface)] dark:bg-[#18181D] border border-[var(--border)] dark:border-neutral-800 text-neutral-300 hover:text-white hover:border-neutral-600"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

      </div>
        </>
      )}

      {/* ---------------------------------------------------- */}
      {/* TAB 1: TODAY'S WORKOUT */}
      {/* ---------------------------------------------------- */}
      {activeTab === "workout" && (
        <div className="space-y-6">
          
          {/* Day Selector Ribbon */}
          {!showFocusedPlayer && (
          <>
          <div className="bg-white dark:bg-[#121216] p-3.5 sm:p-4 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg flex items-center justify-between gap-3">
            <button
              onClick={() => setSelectedDayNumber((p) => Math.max(1, p - 1))}
              disabled={selectedDayNumber <= 1}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 text-[#171717] dark:text-white" />
            </button>

            <div className="text-center">
              <span className="text-[10px] font-mono text-[#8A6D12] dark:text-[#D4AF37] uppercase font-bold block">
                {resolvedSchedule.weekdayLabel} • {resolvedSchedule.dateKey}
              </span>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <span className="text-base sm:text-lg font-black text-[#171717] dark:text-white font-mono">
                  Day {selectedDayNumber} of 180
                </span>
                {(state.completedDays.includes(selectedDayNumber) || isDayCompleted) && (
                  <span className="px-2 py-0.5 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 text-[10px] font-bold rounded-full font-mono flex items-center gap-1">
                    <Check className="w-3 h-3" /> Completed
                  </span>
                )}
              </div>
            </div>

            <button
              onClick={() => setSelectedDayNumber((p) => Math.min(180, p + 1))}
              disabled={selectedDayNumber >= 180}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4 text-[#171717] dark:text-white" />
            </button>
          </div>

          {/* Member Weekly Schedule Customizer */}
          <MemberScheduleCustomizer
            programName="180 Day Home Workout Challenge"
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
            const homeWait = getProgramWaitState("home_180_challenge");
            if (homeWait.isWaiting && selectedDayNumber > homeWait.completedDay) {
              return (
                <ProgramCooldownWaitingScreen
                  programId="home_180_challenge"
                  programName="180 Day Home Workout Challenge"
                  completedDay={homeWait.completedDay}
                  nextDay={homeWait.nextDay}
                  nextUnlockAt={homeWait.nextUnlockAt}
                  onReviewTodayWorkout={() => setSelectedDayNumber(homeWait.completedDay)}
                  onUnlocked={() => setSelectedDayNumber(homeWait.nextDay)}
                />
              );
            }
            return null;
          })()}

          {/* Workout Header Info */}
          {!showFocusedPlayer && (
          <div className="bg-[var(--surface)] dark:bg-[#121216] p-4 sm:p-8 rounded-3xl border border-[var(--border)] dark:border-neutral-800 shadow-lg space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
              <div>
                <span className="text-xs font-mono font-bold text-[#D4AF37] uppercase">
                  {resolvedSchedule.isMemberCustomized ? resolvedSchedule.activityType : currentWorkout.focus}
                </span>
                <h2 className="text-xl sm:text-2xl font-black text-[var(--text)] dark:text-white uppercase">
                  {resolvedSchedule.isMemberCustomized && resolvedSchedule.title
                    ? resolvedSchedule.title
                    : currentWorkout.title}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1 bg-[var(--surface)] dark:bg-[#18181D] border border-[var(--border)] dark:border-neutral-800 text-neutral-300 font-mono text-xs font-bold rounded-full">
                  ~{currentWorkout.estimatedMinutes} Minutes
                </span>
                {hasRunnableHomeWorkout && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsWorkoutExecutionMode(true);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E10600] hover:bg-[#C40500] text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm cursor-pointer transition"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Start Workout</span>
                  </button>
                )}
                <button
                  onClick={() => handleToggleWorkoutComplete(selectedDayNumber)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer ${
                    state.completedDays.includes(selectedDayNumber) || isDayCompleted
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "bg-[var(--surface)] dark:bg-[#18181D] border border-[var(--border)] dark:border-neutral-800 text-[var(--text)] dark:text-white hover:border-[#E53935]"
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {state.completedDays.includes(selectedDayNumber) || isDayCompleted
                      ? "Workout Completed"
                      : "Mark Day Complete"}
                  </span>
                </button>
              </div>
            </div>

            {resolvedSchedule.isUnassigned ? (
              <div className="py-4">
                <UnassignedDayCard
                  programName="180 Day Home Workout Challenge"
                  dayNumber={selectedDayNumber}
                  totalDays={180}
                  weekdayLabel={resolvedSchedule.weekdayLabel}
                  dateKey={resolvedSchedule.dateKey}
                  nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
                  nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
                  onCustomizeSchedule={() => setCustomizerOpenTrigger((c) => c + 1)}
                />
              </div>
            ) : resolvedSchedule.isRestDay || (!resolvedSchedule.isMemberCustomized && currentWorkout.isRestDay) ? (
              <div className="py-4">
                <RestDayCard
                  programId="home_180"
                  programName="180 Day Home Workout Challenge"
                  dayNumber={selectedDayNumber}
                  totalDays={180}
                  weekdayLabel={resolvedSchedule.weekdayLabel}
                  dateKey={resolvedSchedule.dateKey}
                  restNotes={resolvedSchedule.restNotes}
                  nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
                  nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
                  isCompleted={state.completedDays.includes(selectedDayNumber) || isDayCompleted}
                  onComplete={() => handleToggleWorkoutComplete(selectedDayNumber)}
                />
              </div>
            ) : resolvedSchedule.isCardioOnly || (!resolvedSchedule.isMemberCustomized && currentWorkout.is5KmCardioDay) ? (
              <div className="py-4">
                <CardioDayCard
                  programId="home_180"
                  programName="180 Day Home Workout Challenge"
                  dayNumber={selectedDayNumber}
                  totalDays={180}
                  distanceKm={5}
                  notes={resolvedSchedule.cardioPlan?.notes}
                  isCompleted={state.completedDays.includes(selectedDayNumber) || isDayCompleted}
                  onComplete={() => handleToggleWorkoutComplete(selectedDayNumber)}
                />
              </div>
            ) : null}
          </div>
          )}

          {/* Interactive Workout Timer & Single-Exercise Feed */}
          {!resolvedSchedule.isUnassigned &&
            !resolvedSchedule.isRestDay &&
            !resolvedSchedule.isCardioOnly &&
            (resolvedSchedule.isMemberCustomized || (!currentWorkout.isRestDay && !currentWorkout.is5KmCardioDay)) &&
            effectiveHomeExercises.length > 0 && (
            <div className="space-y-5">
              
              {/* Section Navigation Ribbon with Active Jump & Progress */}
              {!showFocusedPlayer && currentWorkout.sections && currentWorkout.sections.length > 0 && !resolvedSchedule.isMemberCustomized && (
                <div className="bg-white dark:bg-[#121216] p-3.5 sm:p-4 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#333333] dark:text-neutral-300 flex items-center gap-1.5">
                      <Layers className="w-4 h-4 text-[#E53935]" />
                      Workout Flow ({effectiveHomeExercises.length} Guided Movements)
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-[#555555] dark:text-neutral-400">
                        {effectiveHomeExercises.filter((ex: any, i: number) => completedDrills[`${selectedDayNumber}_${ex.id || ex.name}_${i}`] || completedExerciseIdSet.has(String(ex.id || ""))).length} of {effectiveHomeExercises.length} Completed
                      </span>
                      <div className="w-24 h-2 bg-[#E5E5E5] dark:bg-neutral-800 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                          style={{
                            width: `${(effectiveHomeExercises.filter((ex: any, i: number) => completedDrills[`${selectedDayNumber}_${ex.id || ex.name}_${i}`] || completedExerciseIdSet.has(String(ex.id || ""))).length / Math.max(1, effectiveHomeExercises.length)) * 100}%`
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Section Jump Controls */}
                  <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
                    {currentWorkout.sections.map((sec, secIdx) => {
                      const completedCountInSec = sec.exerciseIndices.filter(idx => {
                        const ex = effectiveHomeExercises[idx];
                        return ex && (completedDrills[`${selectedDayNumber}_${ex.id || ex.name}_${idx}`] || completedExerciseIdSet.has(String(ex.id || "")));
                      }).length;
                      const isCurrentSection = sec.exerciseIndices.includes(activeExerciseIndex);

                      return (
                        <button
                          key={sec.id || secIdx}
                          type="button"
                          onClick={() => {
                            if (sec.exerciseIndices.length > 0) {
                              setActiveExerciseIndex(sec.exerciseIndices[0]);
                            }
                          }}
                          className={`min-h-[40px] px-3.5 py-2 rounded-2xl text-xs font-bold whitespace-nowrap transition cursor-pointer flex items-center gap-2 border ${
                            isCurrentSection
                              ? "bg-[#E53935]/10 dark:bg-[#E53935]/15 border-[#E53935]/50 text-[#C62828] dark:text-[#FF8A80]"
                              : "bg-[#F7F7F7] dark:bg-[#18181D] border-[#E5E5E5] dark:border-neutral-800 text-[#333333] dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-600"
                          }`}
                        >
                          <span className={`px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold ${
                            isCurrentSection ? "bg-[#E53935] text-white" : "bg-white dark:bg-black text-[#555555] dark:text-neutral-400"
                          }`}>
                            SEC {secIdx + 1}
                          </span>
                          <span>{sec.title || sec.name}</span>
                          <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400">
                            ({completedCountInSec}/{sec.exerciseIndices.length})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Single-Exercise Workout Player (full-screen only when started) */}
              {showFocusedPlayer ? (
              <div id="home-workout-player-section" className="max-w-6xl mx-auto w-full pt-1 scroll-mt-20">
                {(() => {
                  const playerExercises = effectiveHomeExercises.map((rawEx: any, exIdx: number) => {
                    const ex = userSwappedDrills[`${selectedDayNumber}_${exIdx}`] || rawEx;
                    const auth = resolveAuthenticExercise(ex.name, ex.gifUrl, ex.workoutType);
                    const currentSecIdx = currentWorkout.sections?.findIndex(s => s.exerciseIndices.includes(exIdx)) ?? -1;
                    const currentSec = currentSecIdx >= 0 && currentWorkout.sections ? currentWorkout.sections[currentSecIdx] : null;
                    return {
                      ...ex,
                      rawExercise: ex,
                      name: ex.name || auth.name,
                      mediaUrl: ex.gifUrl !== undefined ? ex.gifUrl : auth.gifUrl,
                      targetMuscles: Array.isArray((ex as any).targetMuscles)
                        ? (ex as any).targetMuscles.join(", ")
                        : ((ex as any).targetMuscles || undefined),
                      reps: ex.repsOrDuration,
                      rest: ex.restPeriod,
                      formInstructions: resolveExerciseFormInstructions(ex as any, exercises),
                      tip: ex.beginnerModification || undefined,
                      sectionLabel: currentSec ? (currentSec.title || currentSec.name) : undefined
                    };
                  });

                  return (
                    <SequentialWorkoutPlayer
                      exercises={playerExercises}
                      workoutTitle={resolvedSchedule.isMemberCustomized && resolvedSchedule.title ? resolvedSchedule.title : currentWorkout.title}
                      subtitle={`Day ${selectedDayNumber} of 180`}
                      workoutKey={`home-${selectedDayNumber}-${selectedTrack}`}
                      programId="home_180"
                      timerCategory="calisthenics"
                      dayNumber={selectedDayNumber}
                      onBackToChallenge={() => setIsWorkoutExecutionMode(false)}
                      backToChallengeLabel="Back to Challenge"
                      phaseLabel={`Phase ${currentWorkout.phaseNumber} · ${currentWorkout.phaseName.split(":")[1]?.trim() || currentWorkout.phaseName}`}
                      dayLabel={`Day ${selectedDayNumber} of 180`}
                      workoutFocus={resolvedSchedule.isMemberCustomized && resolvedSchedule.title ? resolvedSchedule.title : currentWorkout.focus}
                      workoutDescription={currentWorkout.motivationalQuote}
                      nextWorkoutLabel={selectedDayNumber < 180 ? `Day ${selectedDayNumber + 1} of 180` : undefined}
                      estimatedDuration={`~${currentWorkout.estimatedMinutes} min`}
                      caloriesBurned={Math.round((currentWorkout.estimatedMinutes || 35) * 7)}
                      exercisesCompletedCount={playerExercises.length}
                      streakCount={(state.streaks.currentStreak || 0) + (state.completedDays.includes(selectedDayNumber) ? 0 : 1)}
                      activeIndex={activeExerciseIndex}
                      onActiveIndexChange={setActiveExerciseIndex}
                      onCompleteWorkout={(meta) => {
                        if (meta && typeof meta.exercisesCompleted === "number" && meta.exercisesCompleted <= 0) {
                          return;
                        }
                        setIsWorkoutExecutionMode(false);
                        handleToggleWorkoutComplete(selectedDayNumber, true);
                      }}
                      completeWorkoutLabel={`Finish Day ${selectedDayNumber} Workout`}
                      isWorkoutCompleted={state.completedDays.includes(selectedDayNumber) || isDayCompleted}
                      dayId={`day_${selectedDayNumber}`}
                      onCardioExerciseCompleted={(item, exIdx) => {
                        const rawEx = item.rawExercise;
                        const drillKey = `${selectedDayNumber}_${rawEx.id || rawEx.name}_${exIdx}`;
                        const isDone = !!completedDrills[drillKey] || completedExerciseIdSet.has(String(rawEx.id || drillKey));
                        if (!isDone) {
                          toggleDrillComplete(drillKey, { id: rawEx.id || drillKey, name: rawEx.name });
                        }
                      }}
                      onReturnToSummary={() => {
                        setActiveExerciseIndex(0);
                        setIsWorkoutExecutionMode(false);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      renderHeaderActions={(item, exIdx) => {
                        const rawEx = item.rawExercise;
                        const drillKey = `${selectedDayNumber}_${rawEx.id || rawEx.name}_${exIdx}`;
                        const isCompleted = !!completedDrills[drillKey] || completedExerciseIdSet.has(String(rawEx.id || drillKey));
                        return (
                          <>
                            <button
                              type="button"
                              onClick={() => setSwappingExerciseItem({ exercise: rawEx, index: exIdx })}
                              className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold bg-[var(--surface)] dark:bg-[#1A1A20] hover:bg-[#23232C] text-neutral-100 border border-[var(--border)] dark:border-neutral-700 flex items-center justify-center gap-1.5 transition cursor-pointer touch-manipulation"
                              title="Swap this workout for another home workout in the same category"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5 text-[#E53935]" />
                              <span>Swap Drill</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleDrillComplete(drillKey, { id: rawEx.id || drillKey, name: rawEx.name })}
                              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer touch-manipulation border ${
                                isCompleted
                                  ? "bg-emerald-600 border-emerald-500 text-white"
                                  : "bg-[var(--surface)] dark:bg-[#1A1A20] border-[var(--border)] dark:border-neutral-700 text-neutral-100 hover:border-neutral-500"
                              }`}
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>{isCompleted ? "Done" : "Mark Done"}</span>
                            </button>
                          </>
                        );
                      }}
                    />
                  );
                })()}
              </div>
              ) : resolvedSchedule.isCombined ? (
                <CardioDayCard
                  programId="home_180"
                  programName="180 Day Home Workout Challenge"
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
                      Day {selectedDayNumber} of 180
                    </p>
                    <h3 className="text-base font-black text-[var(--fg)]">
                      {resolvedSchedule.isMemberCustomized && resolvedSchedule.title ? resolvedSchedule.title : currentWorkout.title}
                    </h3>
                    <p className="text-xs text-[var(--fg-muted)]">
                      {effectiveHomeExercises.length} {effectiveHomeExercises.length === 1 ? "exercise" : "exercises"} ready in full-screen workout view.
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
                    <span>{state.completedDays.includes(selectedDayNumber) || isDayCompleted ? "Replay Workout" : "Start Workout"}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Daily Lifestyle Checklist Section */}
          {!showFocusedPlayer && (
          <DailyLifestyleChecklist
            dateStr={todayDateStr}
            data={todayLifestyle}
            onToggle={handleToggleLifestyle}
          />
          )}

        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* TAB 2: 5 KM RUN / WALK TRACKER */}
      {/* ---------------------------------------------------- */}
      {activeTab === "cardio" && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#121216] p-6 sm:p-8 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
              <div>
                <span className="text-xs font-mono font-bold text-[#8A6D12] dark:text-[#D4AF37] uppercase">
                  Aerobic Cardio Pillar
                </span>
                <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white uppercase">
                  5 Kilometer Run or Walk Tracker
                </h2>
                <p className="text-xs text-[#555555] dark:text-neutral-400 max-w-xl font-medium mt-1">
                  Complete a 5 KM session on your scheduled cardio days. Choose either a brisk walk or an aerobic run according to your current stamina.
                </p>
              </div>

              <div className="p-3 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl text-center">
                <span className="text-[10px] font-mono font-bold text-[#8A6D12] dark:text-[#D4AF37] uppercase block">Total Distance Logged</span>
                <span className="text-xl font-black text-[#171717] dark:text-white font-mono">
                  {totalCompletedCardio * 5} KM
                </span>
              </div>
            </div>

            {/* Log Cardio Form */}
            <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-4">
              <h3 className="text-xs font-black uppercase text-[#171717] dark:text-white">
                Log 5 KM Session for Day {selectedDayNumber}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#333333] dark:text-neutral-300">Cardio Modality</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(["5 KM Walk", "5 KM Run"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setCardioType(t)}
                        className={`min-h-[44px] p-2.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                          cardioType === t 
                            ? "bg-[#E53935] text-white border-[#E53935]" 
                            : "bg-white dark:bg-[#0B0B0F] text-[#333333] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#333333] dark:text-neutral-300">Duration (Minutes)</label>
                  <input
                    type="number"
                    min={15}
                    max={120}
                    value={cardioDuration || ""}
                    onChange={(e) => setCardioDuration(parseInt(e.target.value) || 0)}
                    className="min-h-[44px] w-full p-2.5 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#0B0B0F] text-[#171717] dark:text-white text-xs font-bold focus:ring-2 focus:ring-[#E53935] outline-none"
                    placeholder="e.g. 42"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[#333333] dark:text-neutral-300">Notes / Elevation</label>
                  <input
                    type="text"
                    value={cardioNotes}
                    onChange={(e) => setCardioNotes(e.target.value)}
                    className="min-h-[44px] w-full p-2.5 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#0B0B0F] text-[#171717] dark:text-white text-xs font-bold focus:ring-2 focus:ring-[#E53935] outline-none"
                    placeholder="e.g. Felt great, outdoor brisk pace"
                  />
                </div>
              </div>

              {cardioSuccessMsg && (
                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 p-2.5 rounded-xl border border-emerald-500/30">
                  {cardioSuccessMsg}
                </p>
              )}

              <button
                type="button"
                onClick={handleLogCardio}
                className="min-h-[44px] px-6 py-3 bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Save 5 KM Completion</span>
              </button>
            </div>

            {/* Previous Cardio Logs List */}
            <div className="space-y-3">
              <span className="text-xs font-extrabold text-[#171717] dark:text-white uppercase">
                Completed 5 KM Sessions ({state.cardioLogs.length})
              </span>

              {state.cardioLogs.length === 0 ? (
                <p className="text-xs text-[#666666] dark:text-neutral-500 italic">No cardio sessions logged yet. Complete your first 5 KM walk or run today!</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {state.cardioLogs.map((log, idx) => (
                    <div key={idx} className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#8A6D12] dark:text-[#D4AF37] font-mono">{log.type}</span>
                        <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400">{log.date}</span>
                      </div>
                      <p className="text-xs text-[#171717] dark:text-white font-bold">
                        Day {log.dayNumber} • {log.durationMinutes} Minutes
                      </p>
                      {log.notes && (
                        <p className="text-[11px] text-[#555555] dark:text-neutral-400 italic leading-snug">"{log.notes}"</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* TAB 3: WEEKLY CALENDAR & SCHEDULE */}
      {/* ---------------------------------------------------- */}
      {activeTab === "calendar" && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#121216] p-6 sm:p-8 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#E53935]">
                  {resolvedSchedule.weekdayLabel} · Active Day Schedule
                </span>
                <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white uppercase">
                  Day {selectedDayNumber}: {resolvedSchedule.title || currentWorkout.title}
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => setSelectedDayNumber((d) => Math.max(1, d - 1))}
                  disabled={selectedDayNumber <= 1}
                  className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-xs font-bold text-[#222222] dark:text-neutral-200 disabled:opacity-40 cursor-pointer"
                >
                  ← Prev Day
                </button>
                <span className="min-h-[40px] flex items-center px-3 py-1.5 rounded-xl bg-[#F7F7F7] dark:bg-black border border-[#D4AF37]/40 text-[#8A6D12] dark:text-[#D4AF37] text-xs font-mono font-black tabular-nums">
                  Day {selectedDayNumber} / 180
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl border border-[#E53935]/40 bg-[#F7F7F7] dark:bg-[#18181D] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="text-[10px] font-mono font-extrabold uppercase text-[#8A6D12] dark:text-[#D4AF37] block">
                  {resolvedSchedule.weekdayLabel} · Day {selectedDayNumber}
                </span>
                <h4 className="text-sm font-black text-[#171717] dark:text-white mt-0.5">
                  {resolvedSchedule.title || currentWorkout.focus}
                </h4>
              </div>
              <span className="text-xs font-mono uppercase font-bold text-[#C62828] dark:text-[#FF8A80]">
                {resolvedSchedule.activityType}
              </span>
            </div>

            {/* Quick 180-Day Grid Navigator */}
            <div className="space-y-3 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#171717] dark:text-white uppercase">
                  Quick Day Jumper (1 to 180)
                </span>
                <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400">Click any day to inspect</span>
              </div>

              <div className="grid grid-cols-6 sm:grid-cols-10 md:grid-cols-15 lg:grid-cols-20 gap-1.5 max-h-64 overflow-y-auto p-2 bg-[#F7F7F7] dark:bg-[#0B0B0F] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800">
                {Array.from({ length: 180 }, (_, i) => i + 1).map((d) => {
                  const isDone = state.completedDays.includes(d);
                  const isSelected = selectedDayNumber === d;
                  return (
                    <button
                      key={d}
                      onClick={() => {
                        setSelectedDayNumber(d);
                        setActiveTab("workout");
                        scrollToGifPlayer("home-workout-player-section");
                      }}
                      className={`h-9 min-w-[36px] rounded-lg text-[10px] font-mono font-bold transition flex items-center justify-center cursor-pointer ${
                        isSelected
                          ? "bg-[#E53935] text-white ring-2 ring-[#D4AF37]"
                          : isDone
                          ? "bg-emerald-600 text-white"
                          : "bg-white dark:bg-[#18181D] text-[#333333] dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-neutral-800"
                      }`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* TAB 4: LIFESTYLE & 7:30 PM TARGET */}
      {/* ---------------------------------------------------- */}
      {activeTab === "lifestyle" && (
        <div className="space-y-6">
          
          {/* Dedicated Interactive Daily Checklist */}
          <DailyLifestyleChecklist
            dateStr={todayDateStr}
            data={todayLifestyle}
            onToggle={handleToggleLifestyle}
          />

          <div className="bg-white dark:bg-[#121216] p-6 sm:p-8 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-6">
            <div>
              <span className="text-xs font-mono font-bold text-[#8A6D12] dark:text-[#D4AF37] uppercase">
                Lifestyle Discipline Desk
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white uppercase">
                The Science of the 7:30 PM Cut-off &amp; Daily Protocols
              </h2>
              <p className="text-xs text-[#555555] dark:text-neutral-400 max-w-xl font-medium mt-1">
                Exercise alone is not enough. Locking in simple, actionable daily lifestyle routines accelerates metabolic recovery, digestion, and fat oxidation.
              </p>
            </div>

            {/* In-Depth Educational Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                <div className="flex items-center gap-2 text-[#171717] dark:text-white font-black text-xs uppercase">
                  <Clock className="w-4 h-4 text-[#D4AF37]" />
                  <span>Why Stop Eating by 7:30 PM?</span>
                </div>
                <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                  Digesting large meals requires significant blood flow and elevates core body temperature. By cutting off calories at 7:30 PM, your digestive system rests before sleep, allowing the pituitary gland to release maximum Human Growth Hormone (HGH) for cellular repair and fat mobilization.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                <div className="flex items-center gap-2 text-[#171717] dark:text-white font-black text-xs uppercase">
                  <Footprints className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>The 15-Minute Post-Meal Thermal Walk</span>
                </div>
                <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                  Walking lightly immediately after dinner activates GLUT-4 glucose transporters in muscle tissue independently of insulin. This prevents sharp blood sugar spikes, clears post-dinner lethargy, and naturally burns an additional 80-120 kcal per day.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                <div className="flex items-center gap-2 text-[#171717] dark:text-white font-black text-xs uppercase">
                  <Droplets className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                  <span>3 Liters Clean Hydration Protocol</span>
                </div>
                <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                  Muscles are approximately 75% water. Proper daily hydration lubricates articular cartilage, improves electrolyte conduction for bodyweight strength sets, and enhances kidney filtration of metabolic waste.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                <div className="flex items-center gap-2 text-[#171717] dark:text-white font-black text-xs uppercase">
                  <Moon className="w-4 h-4 text-[#D4AF37]" />
                  <span>7 to 8 Hours Dark Room Recovery</span>
                </div>
                <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                  Central nervous system (CNS) fatigue from daily push-ups and cardio accumulates without deep sleep. Keep your room dark, minimize blue light 60 minutes prior to bed, and let sleep handle the physical transformation.
                </p>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* TAB 5: NUTRITION & FOOD MATRIX */}
      {/* ---------------------------------------------------- */}
      {activeTab === "nutrition" && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#121216] p-6 sm:p-8 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-8">
            <div>
              <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 uppercase">
                Fuel &amp; Recovery Nutrition
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white uppercase">
                Home Challenge Nutrition Guide
              </h2>
              <p className="text-xs text-[#555555] dark:text-neutral-400 max-w-xl font-medium mt-1">
                Prioritize nutrient-dense whole foods and adequate protein rather than crash diets.
              </p>
            </div>

            {/* Whole Foods Priority Showcase */}
            <div className="space-y-3">
              <h3 className="text-xs font-black uppercase text-[#171717] dark:text-white tracking-wider">
                What to Prioritize (Whole Food Staples):
              </h3>
              
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { name: "Eggs & Egg Whites", role: "Complete Amino Acids", icon: "🥚" },
                  { name: "Chicken & Turkey", role: "Lean Protein", icon: "🍗" },
                  { name: "Fish & Seafood", role: "Omega-3s & Protein", icon: "🐟" },
                  { name: "Beans & Lentils", role: "Fiber & Plant Protein", icon: "🫘" },
                  { name: "Rice, Yam & Potatoes", role: "Clean Carbohydrates", icon: "🍠" },
                  { name: "Plantain & Oats", role: "Complex Glycogen", icon: "🥣" },
                  { name: "Green Vegetables", role: "Micronutrients & Fiber", icon: "🥦" },
                  { name: "Fresh Fruits & Water", role: "Hydration & Antioxidants", icon: "🍎" }
                ].map((item, idx) => (
                  <div key={idx} className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-1">
                    <span className="text-xl">{item.icon}</span>
                    <p className="text-xs font-bold text-[#171717] dark:text-white">{item.name}</p>
                    <span className="text-[10px] font-mono text-[#555555] dark:text-neutral-400 block">{item.role}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Goal-Specific Nutrition Matrix */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                <span className="text-xs font-black uppercase text-[#E53935] font-mono">Fat Loss Protocol</span>
                <h4 className="text-sm font-bold text-[#171717] dark:text-white">Moderate Deficit + High Protein</h4>
                <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                  Focus on high-volume fibrous vegetables, lean poultry/fish, and cut all liquid sugars. Stop eating at 7:30 PM.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                <span className="text-xs font-black uppercase text-[#8A6D12] dark:text-[#D4AF37] font-mono">Muscle Building Protocol</span>
                <h4 className="text-sm font-bold text-[#171717] dark:text-white">Slight Surplus + Nutrient Density</h4>
                <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                  Add clean energy sources like oats, yam, plantain, and whole eggs. Ensure at least 1.6g protein per kg of bodyweight.
                </p>
              </div>

              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                <span className="text-xs font-black uppercase text-emerald-700 dark:text-emerald-400 font-mono">General Fitness Protocol</span>
                <h4 className="text-sm font-bold text-[#171717] dark:text-white">Balanced Home Plate Ratio</h4>
                <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                  Plate breakdown: 1/2 vegetables and salad, 1/4 quality protein, 1/4 complex carbohydrate. Drink 3L water daily.
                </p>
              </div>
            </div>

            {/* Things to Limit / Avoid Section */}
            <div className="bg-[#E53935]/5 dark:bg-[#E53935]/10 border border-[#E53935]/25 dark:border-[#E53935]/30 rounded-3xl p-6 space-y-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-[#E53935]" />
                <h3 className="text-sm font-black uppercase text-[#171717] dark:text-white tracking-tight">
                  Things To Limit (General Lifestyle Guidance)
                </h3>
              </div>
              <p className="text-xs text-[#333333] dark:text-neutral-300 leading-relaxed">
                Rather than extreme medical restrictions, we recommend systematically minimizing these items to maximize your 180-day transformation:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                {[
                  "Excessive sugary sodas, juices & energy drinks",
                  "Excessive alcohol intake",
                  "Ultra-processed snack foods & trans fats",
                  "Frequent deep-fried fast foods",
                  "Excessive sweets & refined pastries",
                  "Constant mindless grazing / snacking",
                  "Very large, heavy meals late at night",
                  "Extremely restrictive or unsustainable crash diets"
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center gap-2 bg-white dark:bg-[#0B0B0F] p-2.5 rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                    <X className="w-3.5 h-3.5 text-[#E53935] shrink-0" />
                    <span className="font-medium text-xs text-[#222222] dark:text-neutral-200">{item}</span>
                  </div>
                ))}
              </div>
            </div>

          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* TAB 6: PROGRESS, MILESTONES & WEIGH-IN */}
      {/* ---------------------------------------------------- */}
      {activeTab === "progress" && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#121216] p-6 sm:p-8 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-8">
            <div>
              <span className="text-xs font-mono font-bold text-[#8A6D12] dark:text-[#D4AF37] uppercase">
                Trajectory &amp; Badges
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white uppercase">
                Milestone Achievements &amp; Checkpoints
              </h2>
            </div>

            {/* Badges Grid */}
            <div className="space-y-3">
              <h3 className="text-xs font-black uppercase text-[#171717] dark:text-white">Challenge Milestone Badges:</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {HOME_MILESTONE_BADGES.map((b) => {
                  const isUnlocked = state.achievements.includes(b.id);
                  return (
                    <div 
                      key={b.id} 
                      className={`p-4 rounded-2xl border space-y-2 text-center transition ${
                        isUnlocked 
                          ? "bg-[#F7F7F7] dark:bg-[#18181D] border-[#D4AF37]/50 text-[#171717] dark:text-white shadow-xs" 
                          : "bg-white dark:bg-[#0B0B0F] border-[#E5E5E5] dark:border-neutral-800 text-[#666666] dark:text-neutral-500 opacity-60"
                      }`}
                    >
                      <div className={`h-10 w-10 mx-auto rounded-xl flex items-center justify-center font-bold ${
                        isUnlocked ? "bg-[#D4AF37] text-black" : "bg-[#E5E5E5] dark:bg-neutral-800 text-[#666666] dark:text-neutral-500"
                      }`}>
                        <Trophy className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-xs font-black">{b.name}</h4>
                        <span className="text-[10px] font-mono text-[#666666] dark:text-neutral-400">{b.requirement}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Weigh-in Tracker */}
            <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-4">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div>
                  <h3 className="text-xs font-black uppercase text-[#171717] dark:text-white">Log Current Bodyweight</h3>
                  <span className="text-[11px] text-[#555555] dark:text-neutral-400">Record a weekly weigh-in to monitor body composition changes.</span>
                </div>

                <div className="flex gap-2 w-full sm:w-auto">
                  <input
                    type="number"
                    step="0.1"
                    value={newWeightInput}
                    onChange={(e) => setNewWeightInput(e.target.value)}
                    className="min-h-[44px] p-2.5 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#0B0B0F] text-[#171717] dark:text-white text-xs font-bold w-28 focus:ring-2 focus:ring-[#E53935] outline-none"
                    placeholder="Weight (kg)"
                  />
                  <button
                    onClick={handleAddWeightLog}
                    className="min-h-[44px] px-4 py-2 bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    Log Weight
                  </button>
                </div>
              </div>

              {state.weightLogs.length > 0 && (
                <div className="space-y-1 pt-2">
                  <span className="text-[10px] font-mono text-[#555555] dark:text-neutral-400 uppercase font-bold">Recent Weigh-Ins:</span>
                  <div className="flex flex-wrap gap-2">
                    {state.weightLogs.slice(0, 8).map((log, i) => (
                      <span key={i} className="px-2.5 py-1 bg-white dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 rounded-lg text-xs font-mono font-bold text-[#222222] dark:text-neutral-200">
                        {log.date}: <strong className="text-[#E53935]">{log.weight} kg</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Day 180 Final Completion Congratulatory Screen */}
            {totalCompletedWorkouts >= 180 && (
              <div className="p-8 rounded-3xl bg-gradient-to-br from-[#D4AF37] via-amber-500 to-[#E53935] text-black shadow-xl space-y-4 text-center">
                <Trophy className="w-16 h-16 mx-auto text-black drop-shadow-md" />
                <h3 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-black">
                  180 Day Transformation Conquered!
                </h3>
                <p className="text-sm font-medium text-neutral-900 max-w-xl mx-auto leading-relaxed">
                  Congratulations! You have completed all 180 days of the Sovereign Home Workout Challenge. You have built enduring strength, cardiovascular stamina, and unbreakable daily lifestyle habits.
                </p>
                <div className="inline-flex gap-4 bg-black/90 text-white p-4 rounded-2xl font-mono text-xs font-black">
                  <span>180 Workouts</span>
                  <span>•</span>
                  <span>{totalCompletedCardio * 5} KM Logged</span>
                  <span>•</span>
                  <span>{state.streaks.longestStreak} Day Peak Streak</span>
                </div>
              </div>
            )}

          </div>
        </div>
      )}

      {/* ---------------------------------------------------- */}
      {/* TAB 7: ADMIN GIF & EXERCISE DESK (ADMIN ONLY) */}
      {/* ---------------------------------------------------- */}
      {activeTab === "admin" && isAdmin && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-[#121216] p-6 sm:p-8 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-sm dark:shadow-lg space-y-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-2xl bg-[#E53935]/10 dark:bg-[#E53935]/15 text-[#E53935] border border-[#E53935]/25 dark:border-[#E53935]/30 flex items-center justify-center font-bold">
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <span className="text-xs font-mono font-bold text-[#8A6D12] dark:text-[#D4AF37] uppercase">Administrator Operations</span>
                <h2 className="text-xl font-black text-[#171717] dark:text-white uppercase">
                  Home Workout GIF &amp; Exercise Asset Manager
                </h2>
              </div>
            </div>

            <form onSubmit={handleAdminSaveMedia} className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#333333] dark:text-neutral-300">Target Home Movement</label>
                  <select
                    value={adminSelectedExerciseKey}
                    onChange={(e) => setAdminSelectedExerciseKey(e.target.value)}
                    className="min-h-[44px] w-full p-2.5 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#0B0B0F] text-[#171717] dark:text-white text-xs font-bold focus:ring-2 focus:ring-[#E53935] outline-none cursor-pointer"
                  >
                    {Object.values(HOME_EXERCISES_CATALOG).map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.name} ({ex.targetMuscles.join(", ")})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#333333] dark:text-neutral-300">Media Type</label>
                  <div className="grid grid-cols-2 gap-2">
                    {(["image", "video"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setAdminMediaType(t)}
                        className={`min-h-[44px] p-2.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                          adminMediaType === t 
                            ? "bg-[#E53935] text-white border-[#E53935]" 
                            : "bg-white dark:bg-[#0B0B0F] text-[#333333] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600"
                        }`}
                      >
                        {t === "image" ? "Animated GIF / Image" : "MP4 Video"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[#333333] dark:text-neutral-300">Media URL (Giphy / Cloud Storage / CDN)</label>
                <input
                  type="url"
                  value={adminMediaUrl}
                  onChange={(e) => setAdminMediaUrl(e.target.value)}
                  className="min-h-[44px] w-full p-2.5 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#0B0B0F] text-[#171717] dark:text-white text-xs font-mono font-medium focus:ring-2 focus:ring-[#E53935] outline-none"
                  placeholder="https://media.giphy.com/media/.../giphy.gif"
                />
              </div>

              {adminUploadStatus && (
                <p className="text-xs font-bold text-[#8A6D12] dark:text-[#F4D06F] bg-[#D4AF37]/10 p-2.5 rounded-xl border border-[#D4AF37]/30">
                  {adminUploadStatus}
                </p>
              )}

              <button
                type="submit"
                className="min-h-[44px] px-6 py-3 bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                <Upload className="w-4 h-4" />
                <span>Save &amp; Broadcast GIF Site-Wide</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Celebratory Completion Modal */}
      {celebrationModalData && (
        <WorkoutCelebrationModal
          isOpen={celebrationModalData.isOpen}
          onClose={() => setCelebrationModalData(null)}
          programId="home_180"
          programName="180 Day Home Workout Challenge"
          completedDay={celebrationModalData.completedDay}
          totalDays={celebrationModalData.totalDays}
          streakCount={celebrationModalData.streakCount}
          caloriesBurned={celebrationModalData.caloriesBurned}
          exercisesCompletedCount={celebrationModalData.exercisesCount}
          onContinue={() => {
            setCelebrationModalData(null);
            setActiveTab("workout");
          }}
        />
      )}

      {/* User Exercise Swapper Modal */}
      {swappingExerciseItem && (
        <UniversalExerciseSwapperModal
          isOpen={!!swappingExerciseItem}
          onClose={() => setSwappingExerciseItem(null)}
          currentExercise={swappingExerciseItem.exercise}
          onSelectSwap={handleSwapHomeDrill}
        />
      )}

    </div>
  );
}
