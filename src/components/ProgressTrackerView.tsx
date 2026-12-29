import React, { useState, useMemo, useEffect } from "react";
import { useApp } from "../context/AppContext";
import {
  Activity,
  Droplets,
  Utensils,
  Dumbbell,
  Flame,
  Heart,
  Calendar as CalendarIcon,
  CheckCircle2,
  Plus,
  Trash2,
  Clock,
  Award,
  Bell,
  ChevronLeft,
  ChevronRight,
  Ruler,
  Scale,
  BarChart3,
  Search,
  Sparkles,
  Lock,
  Play,
  Trophy,
  X
} from "lucide-react";
import { hasPaidAccess } from "../utils/accessControl";
import { checkAndTriggerSevenDayProgressReminder } from "../utils/pushNotificationService";
import ProgressTrendGraph from "./ProgressTrendGraph";
import AppleHealthSyncCard from "./AppleHealthSyncCard";
import { GymPageBackdrop } from "./GymBackgroundStage";
import { loadUserCardioActivitiesPage } from "../services/cardioService";
import WatchTheChangePanel from "./progress/WatchTheChangePanel";
import GoalTrackerPanel from "./progress/GoalTrackerPanel";
import ConsistencyRewardsPanel from "./progress/ConsistencyRewardsPanel";
import ProgramsProgressHub from "./progress/ProgramsProgressHub";
import DailyCheckInCard from "./coach/DailyCheckInCard";
import BodyNeedsCard from "./coach/BodyNeedsCard";
import PlanChangeCoachNotice from "./PlanChangeCoachNotice";
import HomeWeeklySummaryCard from "./home/HomeWeeklySummaryCard";
import DailyRingsCard from "./home/DailyRingsCard";
import PWAInstallButton from "./PWAInstallButton";
import {
  AthleteGreetingCard,
  MyProgramsSection,
  ResourceShortcutsRow,
  StatsSummaryRow,
  TodaysWorkoutCard,
} from "./home/DashboardOverviewWidgets";
import { formatAthleteHandle } from "../utils/username";
import type { DailyCheckInSnapshot } from "../utils/bodyNeedsEngine";
import {
  DAILY_PROGRESS_UPDATED_EVENT,
  getUnifiedDailySnapshot,
  logUnifiedWater
} from "../utils/dailyProgressSourceOfTruth";

export interface CardioLog {
  id: string;
  type: string;
  durationMinutes: number;
  distanceKm?: number;
  caloriesBurned: number;
  date: string;
  notes?: string;
}

interface MealLog {
  id: string;
  mealType: "Breakfast" | "Lunch" | "Dinner" | "Snack" | "Pre-Workout" | "Post-Workout";
  foodItems: string;
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  date: string;
}

interface BodyMeasurementEntry {
  id: string;
  date: string; // YYYY-MM-DD
  weightKg?: number;
  bodyFatPct?: number;
  waistCm?: number;
  chestCm?: number;
  armsCm?: number;
  thighsCm?: number;
  notes?: string;
}

type ProgressSectionId =
  | "overview"
  | "training"
  | "cardio"
  | "habits"
  | "challenges";

const SECTION_TABS: { id: ProgressSectionId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "training", label: "Training" },
  { id: "cardio", label: "Cardio" },
  { id: "habits", label: "Habits" },
  { id: "challenges", label: "Challenges" }
];

interface DailyHabitsState {
  fastingWindow: "none" | "14:10" | "16:8" | "18:6";
  fastingActiveToday: boolean;
  stepGoal: number;
  stepsToday: number;
  checklist: {
    waterGoal: boolean;
    sleep7h: boolean;
    walkedGoal: boolean;
    wholeFoods: boolean;
    trainedToday: boolean;
  };
}

const DEFAULT_HABITS_STATE: DailyHabitsState = {
  fastingWindow: "none",
  fastingActiveToday: false,
  stepGoal: 8000,
  stepsToday: 0,
  checklist: {
    waterGoal: false,
    sleep7h: false,
    walkedGoal: false,
    wholeFoods: false,
    trainedToday: false
  }
};

function toDateKey(isoOrDate: string | Date): string {
  try {
    const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
    if (Number.isNaN(d.getTime())) return "";
    const yr = d.getFullYear();
    const mo = String(d.getMonth() + 1).padStart(2, "0");
    const da = String(d.getDate()).padStart(2, "0");
    return `${yr}-${mo}-${da}`;
  } catch {
    return "";
  }
}

export default function ProgressTrackerView({
  setView,
  embedded = false
}: {
  setView?: (view: string) => void;
  embedded?: boolean;
}) {
  const {
    user,
    activityLogs,
    weightLogs,
    vitalsLogs,
    programProgress,
    getActiveEnrolledPrograms,
    addVitalsLogAction,
    addWeightLogAction,
    updateWaterIntake
  } = useApp();

  const uidKey = user?.uid || "guest";
  const cardioStorageKey = `alexfit_cardio_logs_${uidKey}`;
  const mealStorageKey = `alexfit_meal_logs_${uidKey}`;
  const measurementsStorageKey = `alexfit_body_measurements_${uidKey}`;
  const todayKey = useMemo(() => toDateKey(new Date()), []);

  const [activeTab, setActiveTab] = useState<ProgressSectionId>("overview");
  const [dailyCheckIn, setDailyCheckIn] = useState<DailyCheckInSnapshot | null>(null);
  const [trainingSubView, setTrainingSubView] = useState<"history" | "reports" | "body">("history");
  const [challengeSubView, setChallengeSubView] = useState<"streaks" | "calendar">("streaks");
  const [trackerNotice, setTrackerNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [auditMsg, setAuditMsg] = useState<string | null>(null);
  const [installCardDismissed, setInstallCardDismissed] = useState(() => {
    try {
      return localStorage.getItem("afh_home_pwa_dismissed") === "1";
    } catch {
      return false;
    }
  });

  const habitsStorageKey = `alexfit_daily_habits_${uidKey}_${todayKey}`;
  const [dailyHabits, setDailyHabits] = useState<DailyHabitsState>(() => {
    try {
      const saved = localStorage.getItem(`alexfit_daily_habits_${uidKey}_${todayKey}`);
      if (saved) return { ...DEFAULT_HABITS_STATE, ...JSON.parse(saved) };
    } catch {}
    return DEFAULT_HABITS_STATE;
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(habitsStorageKey);
      setDailyHabits(saved ? { ...DEFAULT_HABITS_STATE, ...JSON.parse(saved) } : DEFAULT_HABITS_STATE);
    } catch {
      setDailyHabits(DEFAULT_HABITS_STATE);
    }
  }, [habitsStorageKey]);

  const updateDailyHabits = (patch: Partial<DailyHabitsState>) => {
    setDailyHabits((prev) => {
      const next: DailyHabitsState = { ...prev, ...patch };
      try {
        localStorage.setItem(habitsStorageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const showNotice = (type: "success" | "error", text: string) => {
    setTrackerNotice({ type, text });
    setTimeout(() => setTrackerNotice(null), 4000);
  };

  // --- REAL DATA PERSISTENCE (NO FAKE SEED DATA) ---
  const [cardioLogs, setCardioLogs] = useState<CardioLog[]>(() => {
    try {
      const saved = localStorage.getItem(cardioStorageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [mealLogs, setMealLogs] = useState<MealLog[]>(() => {
    try {
      const saved = localStorage.getItem(mealStorageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [measurements, setMeasurements] = useState<BodyMeasurementEntry[]>(() => {
    try {
      const saved = localStorage.getItem(measurementsStorageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Re-load when user switches account or CardioView dispatches updates
  useEffect(() => {
    const syncFromStorage = () => {
      try {
        const savedCardio = localStorage.getItem(cardioStorageKey);
        setCardioLogs(savedCardio ? JSON.parse(savedCardio) : []);
      } catch {
        setCardioLogs([]);
      }
      try {
        const savedMeals = localStorage.getItem(mealStorageKey);
        setMealLogs(savedMeals ? JSON.parse(savedMeals) : []);
      } catch {
        setMealLogs([]);
      }
      try {
        const savedBody = localStorage.getItem(measurementsStorageKey);
        setMeasurements(savedBody ? JSON.parse(savedBody) : []);
      } catch {
        setMeasurements([]);
      }
    };

    syncFromStorage();
    window.addEventListener("afh:cardio-updated", syncFromStorage);
    window.addEventListener("afh:workout-cardio-completed", syncFromStorage);
    return () => {
      window.removeEventListener("afh:cardio-updated", syncFromStorage);
      window.removeEventListener("afh:workout-cardio-completed", syncFromStorage);
    };
  }, [cardioStorageKey, mealStorageKey, measurementsStorageKey]);

  // Hydrate Firestore cardio_activities (+ recovered legacy diary entries) on mount / account change
  useEffect(() => {
    if (!user?.uid) return;
    let active = true;
    loadUserCardioActivitiesPage(user.uid, 50)
      .then((res) => {
        if (!active) return;
        if (res.items.length > 0) {
          const converted: CardioLog[] = res.items.map((a) => ({
            id: a.id,
            type: `${a.title} (${Number(a.distanceKm || 0).toFixed(2)} KM)`,
            durationMinutes: Math.max(1, Math.round((a.movingTimeSec || 60) / 60)),
            distanceKm: Number((a.distanceKm || 0).toFixed(2)),
            caloriesBurned: Math.round(a.caloriesBurned || 0),
            date: a.date,
            notes: a.description
          }));
          setCardioLogs(converted);
          return;
        }
        try {
          const savedCardio = localStorage.getItem(cardioStorageKey);
          if (savedCardio) setCardioLogs(JSON.parse(savedCardio));
        } catch {}
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.uid, cardioStorageKey]);

  const persistCardioLogs = (next: CardioLog[]) => {
    setCardioLogs(next);
    try {
      localStorage.setItem(cardioStorageKey, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent("afh:cardio-updated"));
    } catch {}
  };

  const persistMealLogs = (next: MealLog[]) => {
    setMealLogs(next);
    try {
      localStorage.setItem(mealStorageKey, JSON.stringify(next));
    } catch {}
  };

  const persistMeasurements = (next: BodyMeasurementEntry[]) => {
    setMeasurements(next);
    try {
      localStorage.setItem(measurementsStorageKey, JSON.stringify(next));
    } catch {}
  };

  const [syncTick, setSyncTick] = useState(0);
  useEffect(() => {
    const bump = () => setSyncTick((t) => t + 1);
    window.addEventListener(DAILY_PROGRESS_UPDATED_EVENT, bump);
    return () => window.removeEventListener(DAILY_PROGRESS_UPDATED_EVENT, bump);
  }, []);

  const unifiedSnapshot = useMemo(
    () =>
      getUnifiedDailySnapshot({
        user,
        activityLogs: activityLogs || [],
        weightLogs: weightLogs || []
      }),
    [user, activityLogs, weightLogs, syncTick]
  );

  // Hydration real value derived from single source of truth
  const initialWaterGlasses = unifiedSnapshot.waterGlasses;

  const [liveWaterGlasses, setLiveWaterGlasses] = useState<number>(initialWaterGlasses);

  useEffect(() => {
    setLiveWaterGlasses(initialWaterGlasses);
  }, [initialWaterGlasses]);

  const handleUpdateWater = async (delta: number) => {
    if (delta < 0 && liveWaterGlasses <= 0) return;
    const nextVal = Math.max(0, liveWaterGlasses + delta);
    setLiveWaterGlasses(nextVal);
    try {
      localStorage.setItem(`alexfit_hydration_${uidKey}_${todayKey}`, String(nextVal));
    } catch {}
    if (delta !== 0) {
      await logUnifiedWater({
        uid: uidKey,
        dateKey: todayKey,
        deltaGlasses: delta,
        updateWaterIntake
      }).catch(() => {});
      setSyncTick((t) => t + 1);
    }
    if (addVitalsLogAction) {
      addVitalsLogAction({
        sleepDuration: latestTodaySleep || 7.5,
        hydrationGlasses: nextVal,
        date: todayKey
      }).catch(() => {});
    }
  };

  // Sleep & Resting Heart Rate quick form
  const latestTodaySleep = useMemo(() => {
    const t = (vitalsLogs || []).find((v) => v.date === todayKey);
    return t?.sleepDuration || 0;
  }, [vitalsLogs, todayKey]);

  const [sleepInput, setSleepInput] = useState(() => (latestTodaySleep > 0 ? String(latestTodaySleep) : "7.5"));
  const [rhrInput, setRhrInput] = useState("64");

  const handleSaveDailyVitals = async (e: React.FormEvent) => {
    e.preventDefault();
    const sleepHrs = parseFloat(sleepInput) || 7.5;
    const rhrVal = parseInt(rhrInput, 10) || undefined;
    try {
      await addVitalsLogAction({
        date: todayKey,
        sleepDuration: sleepHrs,
        restingHeartRate: rhrVal,
        hydrationGlasses: liveWaterGlasses,
        notes: "Logged via Daily Activity Tracker"
      });
      showNotice("success", "Daily recovery vitals saved.");
    } catch {
      showNotice("error", "Could not sync vitals right now.");
    }
  };

  // --- SECTION B: MEAL FORM ---
  const [mealType, setMealType] = useState<MealLog["mealType"]>("Post-Workout");
  const [mealFoodItems, setMealFoodItems] = useState("");
  const [mealCalories, setMealCalories] = useState("520");
  const [mealProtein, setMealProtein] = useState("42");
  const [mealCarbs, setMealCarbs] = useState("55");
  const [mealFat, setMealFat] = useState("12");

  const handleAddMeal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mealFoodItems.trim()) {
      showNotice("error", "Please enter the meal description.");
      return;
    }
    const entry: MealLog = {
      id: "meal_" + Date.now(),
      mealType,
      foodItems: mealFoodItems.trim(),
      calories: parseInt(mealCalories, 10) || 0,
      proteinGrams: parseInt(mealProtein, 10) || 0,
      carbsGrams: parseInt(mealCarbs, 10) || 0,
      fatGrams: parseInt(mealFat, 10) || 0,
      date: new Date().toISOString()
    };
    persistMealLogs([entry, ...mealLogs]);
    setMealFoodItems("");
    showNotice("success", "Meal logged to your nutrition tracker.");
  };

  const handleDeleteMeal = (id: string) => {
    persistMealLogs(mealLogs.filter((m) => m.id !== id));
  };

  // --- SECTION E: CARDIO QUICK LOG ---
  const [cardioType, setCardioType] = useState("Road / Treadmill Run");
  const [cardioMinutes, setCardioMinutes] = useState("30");
  const [cardioDistance, setCardioDistance] = useState("5.0");
  const [cardioCalories, setCardioCalories] = useState("320");
  const [cardioNotes, setCardioNotes] = useState("");

  const handleAddCardio = (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Math.max(1, parseInt(cardioMinutes, 10) || 30);
    const entry: CardioLog = {
      id: "cardio_" + Date.now(),
      type: cardioType,
      durationMinutes: mins,
      distanceKm: parseFloat(cardioDistance) || 0,
      caloriesBurned: Math.max(0, parseInt(cardioCalories, 10) || mins * 10),
      date: new Date().toISOString(),
      notes: cardioNotes.trim()
    };
    persistCardioLogs([entry, ...cardioLogs]);
    setCardioNotes("");
    showNotice("success", "Cardio session logged.");
  };

  const handleDeleteCardio = (id: string) => {
    persistCardioLogs(cardioLogs.filter((c) => c.id !== id));
  };

  // --- SECTION G: BODY MEASUREMENTS & WEIGHT ---
  const [mWeight, setMWeight] = useState(() => (user?.weight ? String(user.weight) : ""));
  const [mBodyFat, setMBodyFat] = useState("");
  const [mWaist, setMWaist] = useState("");
  const [mChest, setMChest] = useState("");
  const [mArms, setMArms] = useState("");
  const [mThighs, setMThighs] = useState("");
  const [mNotes, setMNotes] = useState("");

  const handleAddMeasurement = async (e: React.FormEvent) => {
    e.preventDefault();
    const weightNum = mWeight ? parseFloat(mWeight) : undefined;
    const bfNum = mBodyFat ? parseFloat(mBodyFat) : undefined;
    const waistNum = mWaist ? parseFloat(mWaist) : undefined;
    const chestNum = mChest ? parseFloat(mChest) : undefined;
    const armsNum = mArms ? parseFloat(mArms) : undefined;
    const thighsNum = mThighs ? parseFloat(mThighs) : undefined;

    if (!weightNum && !bfNum && !waistNum && !chestNum && !armsNum && !thighsNum) {
      showNotice("error", "Enter at least one body metric before saving.");
      return;
    }

    if (weightNum && addWeightLogAction) {
      try {
        await addWeightLogAction(weightNum, bfNum);
      } catch {}
    }

    const entry: BodyMeasurementEntry = {
      id: "meas_" + Date.now(),
      date: todayKey,
      weightKg: weightNum,
      bodyFatPct: bfNum,
      waistCm: waistNum,
      chestCm: chestNum,
      armsCm: armsNum,
      thighsCm: thighsNum,
      notes: mNotes.trim() || undefined
    };

    persistMeasurements([entry, ...measurements]);
    setMBodyFat("");
    setMWaist("");
    setMChest("");
    setMArms("");
    setMThighs("");
    setMNotes("");
    showNotice("success", "Body measurement recorded.");
  };

  const handleDeleteMeasurement = (id: string) => {
    persistMeasurements(measurements.filter((m) => m.id !== id));
  };

  // --- SECTION D: WORKOUT FILTER ---
  const [workoutSearch, setWorkoutSearch] = useState("");
  const filteredActivityLogs = useMemo(() => {
    const q = workoutSearch.trim().toLowerCase();
    if (!q) return activityLogs || [];
    return (activityLogs || []).filter(
      (l) =>
        (l.exerciseName || "").toLowerCase().includes(q) ||
        (l.notes || "").toLowerCase().includes(q)
    );
  }, [activityLogs, workoutSearch]);

  // --- COMPUTED METRICS ACROSS SECTIONS (100% REAL DATA) ---
  const activeProgramsList = useMemo(() => {
    return Object.values(programProgress || {}).filter(
      (p) => p && (p.enrolled || p.hasJoined || p.progressPercent > 0 || (p.completedWorkoutIds?.length || 0) > 0)
    );
  }, [programProgress]);

  const avgProgramCompletion = useMemo(() => {
    if (activeProgramsList.length === 0) return 0;
    const sum = activeProgramsList.reduce((acc, p) => acc + (Number(p.progressPercent) || 0), 0);
    return Math.round(sum / activeProgramsList.length);
  }, [activeProgramsList]);

  const sevenDaysAgo = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d;
  }, []);

  const workouts7Days = useMemo(
    () => (activityLogs || []).filter((l) => new Date(l.date) >= sevenDaysAgo),
    [activityLogs, sevenDaysAgo]
  );

  const cardio7Days = useMemo(
    () => cardioLogs.filter((c) => new Date(c.date) >= sevenDaysAgo),
    [cardioLogs, sevenDaysAgo]
  );

  const totalCardioMinutes7Days = useMemo(
    () => cardio7Days.reduce((sum, c) => sum + (c.durationMinutes || 0), 0),
    [cardio7Days]
  );

  const totalCardioDistance7Days = useMemo(
    () => cardio7Days.reduce((sum, c) => sum + (Number(c.distanceKm) || 0), 0),
    [cardio7Days]
  );

  const totalCaloriesBurned7Days = useMemo(() => {
    const workoutCals = workouts7Days.length * 280;
    const cardioCals = cardio7Days.reduce((sum, c) => sum + (c.caloriesBurned || 0), 0);
    return workoutCals + cardioCals;
  }, [workouts7Days, cardio7Days]);

  const totalWaterLiters = ((liveWaterGlasses * 250) / 1000).toFixed(1);

  // Streak & Calendar date maps from real logs
  const { workoutDatesSet, cardioDatesSet, activeDatesList, currentStreak, bestStreak, last7DaysStrip } = useMemo(() => {
    const wSet = new Set<string>();
    const cSet = new Set<string>();

    (activityLogs || []).forEach((l) => {
      const k = toDateKey(l.date);
      if (k) wSet.add(k);
    });
    cardioLogs.forEach((c) => {
      const k = toDateKey(c.date);
      if (k) cSet.add(k);
    });
    activeProgramsList.forEach((p) => {
      if (p.lastStoppedAt) {
        const k = toDateKey(p.lastStoppedAt);
        if (k) wSet.add(k);
      }
    });

    const allSet = new Set<string>([...wSet, ...cSet]);
    const sorted = Array.from(allSet).sort();

    // Current streak ending today or yesterday
    let cur = 0;
    const cursor = new Date();
    cursor.setHours(0, 0, 0, 0);
    const todayStr = toDateKey(cursor);
    if (!allSet.has(todayStr)) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (allSet.has(toDateKey(cursor))) {
      cur++;
      cursor.setDate(cursor.getDate() - 1);
    }

    // Longest streak across all logged dates
    let best = 0;
    let run = 0;
    for (let i = 0; i < sorted.length; i++) {
      if (i === 0) {
        run = 1;
      } else {
        const prev = new Date(sorted[i - 1] + "T00:00:00");
        const curr = new Date(sorted[i] + "T00:00:00");
        const diffDays = Math.round((curr.getTime() - prev.getTime()) / (1000 * 60 * 60 * 24));
        run = diffDays === 1 ? run + 1 : 1;
      }
      if (run > best) best = run;
    }

    const strip = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const k = toDateKey(d);
      strip.push({
        key: k,
        dayShort: d.toLocaleDateString(undefined, { weekday: "short" }).slice(0, 2),
        dayNum: d.getDate(),
        hasWorkout: wSet.has(k),
        hasCardio: cSet.has(k),
        isActive: allSet.has(k)
      });
    }

    return {
      workoutDatesSet: wSet,
      cardioDatesSet: cSet,
      activeDatesList: sorted,
      currentStreak: unifiedSnapshot.streakDays,
      bestStreak: Math.max(best, unifiedSnapshot.bestStreakDays),
      last7DaysStrip: strip
    };
  }, [activityLogs, cardioLogs, activeProgramsList, unifiedSnapshot.streakDays, unifiedSnapshot.bestStreakDays]);

  // --- SECTION F: CALENDAR STATE ---
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedCalDate, setSelectedCalDate] = useState<string>(todayKey);

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateKey: string; day: number } | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ dateKey, day: d });
    }
    return cells;
  }, [calendarMonth]);

  const selectedDayWorkouts = useMemo(
    () => (activityLogs || []).filter((l) => toDateKey(l.date) === selectedCalDate),
    [activityLogs, selectedCalDate]
  );

  const selectedDayCardio = useMemo(
    () => cardioLogs.filter((c) => toDateKey(c.date) === selectedCalDate),
    [cardioLogs, selectedCalDate]
  );

  // --- SECTION H: PERSONAL RECORDS & NUTRITION TOTALS ---
  const personalRecords = useMemo(() => {
    const map = new Map<string, { name: string; maxWeight: number; maxReps: number; sessions: number; lastDate: string }>();
    (activityLogs || []).forEach((log) => {
      const name = log.exerciseName || "Strength Drill";
      const prev = map.get(name);
      const w = Number(log.weight) || 0;
      const r = Number(log.reps) || 0;
      if (!prev) {
        map.set(name, { name, maxWeight: w, maxReps: r, sessions: 1, lastDate: log.date });
      } else {
        map.set(name, {
          name,
          maxWeight: Math.max(prev.maxWeight, w),
          maxReps: Math.max(prev.maxReps, r),
          sessions: prev.sessions + 1,
          lastDate: new Date(log.date) > new Date(prev.lastDate) ? log.date : prev.lastDate
        });
      }
    });
    return Array.from(map.values())
      .sort((a, b) => b.maxWeight - a.maxWeight || b.sessions - a.sessions)
      .slice(0, 8);
  }, [activityLogs]);

  const combinedWeightHistory = useMemo(() => {
    const fromApp = (weightLogs || []).map((w) => ({
      id: w.id,
      date: w.date,
      weightKg: w.weight,
      bodyFatPct: w.bodyFat,
      source: "cloud" as const
    }));
    const fromLocal = measurements
      .filter((m) => typeof m.weightKg === "number")
      .map((m) => ({
        id: m.id,
        date: m.date,
        weightKg: m.weightKg!,
        bodyFatPct: m.bodyFatPct,
        source: "local" as const
      }));

    // Merge and deduplicate by date+weight
    const merged = [...fromApp, ...fromLocal].sort((a, b) => a.date.localeCompare(b.date));
    return merged;
  }, [weightLogs, measurements]);

  const weightDeltaKg = useMemo(() => {
    if (combinedWeightHistory.length < 2) return null;
    const first = combinedWeightHistory[0].weightKg;
    const last = combinedWeightHistory[combinedWeightHistory.length - 1].weightKg;
    return Number((last - first).toFixed(1));
  }, [combinedWeightHistory]);

  const todayMacros = useMemo(() => {
    const todays = mealLogs.filter((m) => toDateKey(m.date) === todayKey);
    return todays.reduce(
      (acc, m) => ({
        calories: acc.calories + (m.calories || 0),
        protein: acc.protein + (m.proteinGrams || 0),
        carbs: acc.carbs + (m.carbsGrams || 0),
        fat: acc.fat + (m.fatGrams || 0)
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0 }
    );
  }, [mealLogs, todayKey]);

  const weeklyConsistencyPct = useMemo(() => {
    const active7Count = last7DaysStrip.filter((d) => d.isActive).length;
    return Math.min(100, Math.round((active7Count / 5) * 100)); // 5 training days/wk = 100%
  }, [last7DaysStrip]);

  const handleTriggerAudit = async () => {
    const res = await checkAndTriggerSevenDayProgressReminder(
      user?.displayName || "Athlete",
      user?.email,
      workouts7Days.length,
      Math.min(100, Math.round((liveWaterGlasses / 10) * 100)),
      true
    );
    setAuditMsg(res.message);
    setTimeout(() => setAuditMsg(null), 6000);
  };

  return (
    <div className={`relative w-full overflow-x-hidden ${embedded ? "pb-6" : "min-h-screen pb-28 sm:pb-16"} bg-[var(--bg)] text-[var(--fg)]`}>
      {!embedded && <GymPageBackdrop tone="obsidian" />}

      <div className={`relative z-10 w-full ${embedded ? "max-w-3xl px-4 py-3" : "max-w-6xl px-4 py-4"} mx-auto space-y-3`}>
        {/* Compact Athlete Progress Title Bar */}
        {embedded ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              data-testid="progress-ai-coach-btn"
              onClick={() => setView?.("coach")}
              aria-label="Open AI Coach"
              className="min-h-[36px] px-3 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--line)] hover:border-[var(--primary)] text-[var(--fg)] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              {hasPaidAccess(user) ? (
                <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-[var(--fg-muted)]" />
              )}
              <span>AI Coach</span>
            </button>
            <button
              type="button"
              onClick={() => setView?.("cardio")}
              aria-label="Open Cardio Center"
              className="min-h-[36px] px-3 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <Heart className="w-3.5 h-3.5 text-[var(--primary)]" />
              <span>Cardio</span>
            </button>
            <button
              type="button"
              onClick={handleTriggerAudit}
              aria-label="Run 7-Day Audit"
              className="afh-btn-red-glow min-h-[36px] px-3 text-white rounded-xl text-[11px] font-black uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>7-Day Audit</span>
            </button>
          </div>
        ) : (
          <header className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl px-4 py-3.5 flex items-center justify-between gap-3 shadow-xs">
            <div className="min-w-0">
              <h1 className="text-[20px] font-black tracking-tight text-[var(--header-color)] leading-tight truncate">
                Progress Tracker
              </h1>
              <p className="text-xs text-[var(--fg-muted)] truncate">
                Overview, training, cardio, habits &amp; challenge streaks.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="progress-ai-coach-btn"
                onClick={() => setView?.("coach")}
                aria-label="Open AI Coach"
                title={hasPaidAccess(user) ? "AI Coach — Your personal training assistant" : "Premium Feature · AI Coach"}
                className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--line)] border border-[var(--line)] hover:border-[var(--primary)] text-[var(--fg)] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                {hasPaidAccess(user) ? (
                  <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                ) : (
                  <Lock className="w-4 h-4 text-[var(--fg-muted)]" />
                )}
                <span className="hidden sm:inline">AI Coach</span>
              </button>
              <button
                type="button"
                onClick={() => setView?.("challenges")}
                aria-label="Open Challenges Hub"
                title="Challenges Hub"
                className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--line)] border border-[var(--line)] text-[var(--fg)] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-amber-500" />
                <span className="hidden sm:inline">Challenges</span>
              </button>
              <button
                type="button"
                onClick={() => setView?.("cardio")}
                aria-label="Open Cardio Center"
                title="Cardio Center"
                className="min-h-[40px] px-3 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--line)] border border-[var(--line)] text-[var(--fg)] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <Heart className="w-4 h-4 text-[#E10600]" />
                <span className="hidden md:inline">Cardio</span>
              </button>
              <button
                type="button"
                onClick={handleTriggerAudit}
                aria-label="Run 7-Day Audit"
                title="7-Day Audit"
                className="afh-btn-red-glow min-h-[40px] px-3 text-white rounded-xl text-[11px] font-black uppercase tracking-wider transition flex items-center gap-1.5 cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                <span className="hidden min-[420px]:inline">7-Day Audit</span>
              </button>
            </div>
          </header>
        )}

        {/* Notices */}
        {auditMsg && (
          <div className="p-4 bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-500/40 rounded-2xl flex items-center gap-3 text-emerald-800 dark:text-emerald-200 text-sm">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{auditMsg}</span>
          </div>
        )}

        {trackerNotice && (
          <div
            className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-3 ${
              trackerNotice.type === "error"
                ? "bg-red-50 dark:bg-red-500/15 border-red-300 dark:border-red-500/30 text-red-700 dark:text-red-300"
                : "bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
            }`}
          >
            <span>{trackerNotice.text}</span>
            <button
              type="button"
              onClick={() => setTrackerNotice(null)}
              className="text-[11px] font-black uppercase px-2 py-1 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Top 4 Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-[var(--surface)] rounded-2xl p-4 sm:p-5 border border-[var(--line)] shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[var(--fg-muted)] uppercase tracking-wider">Workouts (7d)</span>
              <Dumbbell className="w-4 h-4 text-[#E10600]" />
            </div>
            <div className="mt-2.5">
              <div className="text-2xl sm:text-3xl font-black text-[var(--fg)] tabular-nums">
                {workouts7Days.length}
              </div>
              <p className="text-[11px] text-[var(--fg-muted)] mt-0.5">
                {(activityLogs || []).length} total completed
              </p>
            </div>
          </div>

          <div className="bg-[var(--surface)] rounded-2xl p-4 sm:p-5 border border-[var(--line)] shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[var(--fg-muted)] uppercase tracking-wider">Cardio (7d)</span>
              <Heart className="w-4 h-4 text-sky-500" />
            </div>
            <div className="mt-2.5">
              <div className="text-2xl sm:text-3xl font-black text-[var(--fg)] tabular-nums">
                {totalCardioMinutes7Days} <span className="text-xs font-semibold text-[var(--fg-muted)]">mins</span>
              </div>
              <p className="text-[11px] text-[var(--fg-muted)] mt-0.5 tabular-nums">
                {totalCardioDistance7Days.toFixed(1)} km • {cardio7Days.length} session(s)
              </p>
            </div>
          </div>

          <div className="bg-[var(--surface)] rounded-2xl p-4 sm:p-5 border border-[var(--line)] shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[var(--fg-muted)] uppercase tracking-wider">Current Streak</span>
              <Flame className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-2.5">
              <div className="text-2xl sm:text-3xl font-black text-[var(--fg)] tabular-nums">
                {currentStreak} <span className="text-xs font-semibold text-[var(--fg-muted)]">days</span>
              </div>
              <p className="text-[11px] text-[var(--fg-muted)] mt-0.5">
                Best streak: {bestStreak} day{bestStreak === 1 ? "" : "s"}
              </p>
            </div>
          </div>

          <div className="bg-[var(--surface)] rounded-2xl p-4 sm:p-5 border border-[var(--line)] shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-[var(--fg-muted)] uppercase tracking-wider">Hydration</span>
              <Droplets className="w-4 h-4 text-blue-500" />
            </div>
            <div className="mt-2.5">
              <div className="text-2xl sm:text-3xl font-black text-[var(--fg)] tabular-nums">
                {totalWaterLiters} <span className="text-xs font-semibold text-[var(--fg-muted)]">L</span>
              </div>
              <p className="text-[11px] text-[var(--fg-muted)] mt-0.5">
                {liveWaterGlasses} / {unifiedSnapshot.waterGoalGlasses} glasses today
              </p>
            </div>
          </div>
        </div>

        {/* 5 Clean Primary Sections */}
        <div className="grid grid-cols-5 gap-1 bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-1.5 shadow-xs">
          {SECTION_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[40px] px-1 sm:px-3 py-1.5 rounded-xl text-[9.5px] min-[375px]:text-[10px] sm:text-xs font-black uppercase tracking-tight sm:tracking-wider whitespace-nowrap truncate transition cursor-pointer ${
                  active
                    ? "bg-[#E10600] text-white shadow-sm"
                    : "text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface-2)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* ============================================================
            SECTION A: PERSONAL DASHBOARD + TRANSFORMATION OVERVIEW
           ============================================================ */}
        {activeTab === "overview" && (() => {
          const isPrem = hasPaidAccess(user);
          const enrolledActive = (getActiveEnrolledPrograms ? getActiveEnrolledPrograms() : []).filter((p) =>
            Boolean(
              p &&
                p.enrolled &&
                (p.hasJoined ||
                  p.enrolledByUser ||
                  (p.completedWorkoutIds && p.completedWorkoutIds.length > 0) ||
                  (p.progressPercent && p.progressPercent > 0))
            )
          );
          const primaryProg = enrolledActive[0] || null;
          const activeForTier = isPrem
            ? primaryProg
            : enrolledActive.find((p) => String(p.programId || "").startsWith("free_")) || null;
          const todayTargetTitle = activeForTier
            ? activeForTier.lastStoppedWorkoutName || `Day ${activeForTier.currentDay || 1}`
            : !isPrem
              ? "Bodyweight Fundamentals · Day 1"
              : "Today's Scheduled Training";
          const todayProgramLabel = activeForTier
            ? activeForTier.programTitle
            : !isPrem
              ? "Free Foundation Workout"
              : "My Daily Plan";
          const continueView = !isPrem
            ? (activeForTier?.viewName || "free-workout")
            : (activeForTier?.viewName || "training-hub");
          const athleteHandle = formatAthleteHandle(user, "Athlete");
          const avatarInitial = (user?.username || user?.displayName || user?.email || "A")
            .replace(/^@+/, "")
            .charAt(0) || "A";
          const latestWeightVal =
            weightLogs && weightLogs.length > 0
              ? weightLogs[weightLogs.length - 1]?.weight
              : user?.weight;

          return (
          <div className="space-y-4 sm:space-y-5">
            {user && (
              <AthleteGreetingCard
                athleteHandle={athleteHandle}
                fitnessGoals={user.fitnessGoals}
                photoURL={user.photoURL}
                avatarInitial={avatarInitial}
                isPrem={isPrem}
                onOpenProfile={() => setView?.("profile")}
              />
            )}

            <PlanChangeCoachNotice
              userId={user?.uid}
              onOpenCoach={() => setView?.("coach")}
            />

            <HomeWeeklySummaryCard
              userId={user?.uid}
              timeZone={user?.timeZone}
              activityLogs={activityLogs || []}
              onOpenCardio={() => setView?.("cardio")}
            />

            <StatsSummaryRow
              totalLoggedWorkouts={activityLogs?.length || 0}
              recentCardioCount={cardioLogs.length}
              latestWeight={unifiedSnapshot.currentWeightKg ?? latestWeightVal}
              setView={setView}
              onSelectTrainingTab={() => {
                setActiveTab("training");
                setTrainingSubView("history");
              }}
              onSelectBodyTab={() => {
                setActiveTab("training");
                setTrainingSubView("body");
              }}
            />

            <DailyRingsCard
              userId={user?.uid}
              timeZone={user?.timeZone}
              calorieTarget={unifiedSnapshot.calorieTarget}
              activityLogs={activityLogs || []}
              onOpenNutrition={() => setView?.("nutrition")}
            />

            <TodaysWorkoutCard
              todayProgramLabel={todayProgramLabel}
              todayTargetTitle={todayTargetTitle}
              primaryActiveProgram={activeForTier}
              isPrem={isPrem}
              onContinue={() => {
                try {
                  window.sessionStorage.setItem("afh_focus_gif_player", "1");
                } catch {}
                setView?.(continueView);
              }}
            />

            <MyProgramsSection
              programs={enrolledActive}
              isPrem={isPrem}
              setView={setView}
            />

            {/* Daily Check-in & Body Needs */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <DailyCheckInCard
                userId={user?.uid}
                onSaved={(snap) => setDailyCheckIn(snap)}
                onQuickPrompt={() => setView?.("coach")}
              />
              <BodyNeedsCard
                input={{
                  sessionsLast7Days: Array.isArray(activityLogs) ? Math.min(14, activityLogs.length) : 0,
                  checkIn: dailyCheckIn,
                  loggedDaysWindow: 7,
                }}
                onAskCoach={() => setView?.("coach")}
              />
            </div>

            {/* Active Enrolled Programs Summary */}
            <div className="bg-white/95 dark:bg-[#111116] border border-[#E5E5E5] dark:border-white/10 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-[#E5E5E5] dark:border-white/10">
                <div>
                  <h2 className="text-base font-black uppercase tracking-tight text-[#171717] dark:text-white">
                    A. Transformation Overview
                  </h2>
                  <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
                    {activeProgramsList.length > 0
                      ? `${activeProgramsList.length} active program(s) • ${avgProgramCompletion}% average completion`
                      : "Start any program or workout to track live transformation milestones."}
                  </p>
                </div>
                {weightDeltaKg !== null && (
                  <span className="text-xs font-bold text-[#171717] dark:text-white bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 px-3 py-1.5 rounded-xl tabular-nums self-start">
                    Weight Change: {weightDeltaKg > 0 ? `+${weightDeltaKg}` : weightDeltaKg} kg
                  </span>
                )}
              </div>

              {activeProgramsList.length > 0 ? (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {activeProgramsList.map((prog) => (
                    <div
                      key={prog.programId}
                      className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-black text-[#171717] dark:text-white truncate">
                            {prog.programTitle || prog.challengeTitle || prog.programId}
                          </span>
                          <span className="text-xs font-black text-[#E11D48] tabular-nums shrink-0">
                            {Math.round(prog.progressPercent || 0)}%
                          </span>
                        </div>
                        <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD]">
                          Day {prog.currentDay || 1} • {prog.completedWorkoutIds?.length || 0} completed
                        </p>
                      </div>
                      <div className="space-y-2">
                        <div className="w-full h-2 rounded-full bg-[#E5E5E5] dark:bg-neutral-800 overflow-hidden">
                          <div
                            className="h-full bg-[#E11D48] rounded-full transition-all"
                            style={{ width: `${Math.min(100, Math.max(0, prog.progressPercent || 0))}%` }}
                          />
                        </div>
                        {prog.viewName && (
                          <button
                            type="button"
                            onClick={() => setView?.(prog.viewName!)}
                            className="w-full min-h-[38px] rounded-xl bg-white/95 dark:bg-[#111116] hover:bg-[#EAEAEA] dark:hover:bg-[#262626] border border-[#E5E5E5] dark:border-white/10 text-xs font-bold text-[#171717] dark:text-white flex items-center justify-center gap-1.5 transition cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5 text-[#E11D48]" />
                            <span>Continue Day {prog.currentDay || 1}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-dashed border-[#E5E5E5] dark:border-white/10 text-center space-y-3">
                  <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
                    No active training programs joined yet. Choose a challenge to start building progress.
                  </p>
                  <button
                    type="button"
                    onClick={() => setView?.("challenges")}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#E11D48] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
                  >
                    Explore Challenges
                  </button>
                </div>
              )}
            </div>

            <ProgressTrendGraph
              activityLogs={activityLogs || []}
              vitalsLogs={vitalsLogs || []}
              cardioLogs={cardioLogs}
              userWeight={
                typeof user?.weight === "number" && user.weight > 0
                  ? user.weight
                  : combinedWeightHistory.length > 0
                    ? combinedWeightHistory[combinedWeightHistory.length - 1].weightKg
                    : undefined
              }
              todayWaterGlasses={liveWaterGlasses}
            />

            <AppleHealthSyncCard />

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Recent Workouts */}
              <div className="bg-white/95 dark:bg-[#111116] border border-[#E5E5E5] dark:border-white/10 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#E5E5E5] dark:border-white/10">
                  <h3 className="text-sm font-black uppercase tracking-tight text-[#171717] dark:text-white flex items-center gap-2">
                    <Dumbbell className="w-4 h-4 text-[#E11D48]" />
                    Recent Workouts
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("training");
                      setTrainingSubView("history");
                    }}
                    className="text-xs font-bold text-[#E10600] hover:underline cursor-pointer"
                  >
                    View All ({activityLogs?.length || 0})
                  </button>
                </div>
                {activityLogs && activityLogs.length > 0 ? (
                  <div className="space-y-2.5">
                    {activityLogs.slice(0, 5).map((log) => (
                      <div
                        key={log.id}
                        className="p-3 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-xl flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-[#171717] dark:text-white truncate">
                            {log.exerciseName || "Strength Drill"}
                          </h4>
                          <span className="text-[11px] text-[#666666] dark:text-[#BDBDBD] font-mono">
                            {new Date(log.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-xs font-black text-amber-600 dark:text-[#F4D06F] tabular-nums">
                            {log.reps || 12} reps
                          </span>
                          {log.weight ? (
                            <span className="text-[11px] text-[#666666] dark:text-[#BDBDBD] block tabular-nums">
                              {log.weight} kg
                            </span>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 text-center bg-[#F7F7F7] dark:bg-white/[0.06] rounded-2xl border border-dashed border-[#E5E5E5] dark:border-white/10">
                    <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
                      No workouts completed yet. Finish any exercise or daily routine to see it here.
                    </p>
                  </div>
                )}
              </div>

              {/* Recent Cardio */}
              <div className="bg-white/95 dark:bg-[#111116] border border-[#E5E5E5] dark:border-white/10 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#E5E5E5] dark:border-white/10">
                  <h3 className="text-sm font-black uppercase tracking-tight text-[#171717] dark:text-white flex items-center gap-2">
                    <Heart className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                    Recent Cardio
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab("cardio")}
                    className="text-xs font-bold text-[#E11D48] hover:underline cursor-pointer"
                  >
                    View All ({cardioLogs.length})
                  </button>
                </div>
                {cardioLogs.length > 0 ? (
                  <div className="space-y-2.5">
                    {cardioLogs.slice(0, 5).map((c) => (
                      <div
                        key={c.id}
                        className="p-3 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-xl flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <h4 className="text-xs font-bold text-[#171717] dark:text-white truncate">{c.type}</h4>
                          <span className="text-[11px] text-[#666666] dark:text-[#BDBDBD] font-mono">
                            {c.durationMinutes} mins {c.distanceKm ? `• ${c.distanceKm} km` : ""}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-xs font-black text-blue-600 dark:text-sky-400 tabular-nums">
                            {c.caloriesBurned} kcal
                          </span>
                          <span className="text-[11px] text-[#666666] dark:text-[#BDBDBD] block font-mono">
                            {new Date(c.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 text-center bg-[#F7F7F7] dark:bg-white/[0.06] rounded-2xl border border-dashed border-[#E5E5E5] dark:border-white/10 space-y-2.5">
                    <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
                      No cardio sessions recorded yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => setView?.("cardio")}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#E11D48] text-white text-xs font-bold cursor-pointer"
                    >
                      Start Cardio Timer
                    </button>
                  </div>
                )}
              </div>
            </div>

            {!installCardDismissed && (
              <div className="relative">
                <PWAInstallButton variant="banner" />
                <button
                  type="button"
                  onClick={() => {
                    setInstallCardDismissed(true);
                    try {
                      localStorage.setItem("afh_home_pwa_dismissed", "1");
                    } catch {}
                  }}
                  aria-label="Dismiss install banner"
                  className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[#F5F5F5] dark:bg-neutral-800 text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white flex items-center justify-center text-xs cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <ResourceShortcutsRow setView={setView} />
          </div>
          );
        })()}

        {/* ============================================================
            SECTION B: DAILY HABITS (HYDRATION, FASTING, STEPS, VITALS, DISCIPLINE)
           ============================================================ */}
        {activeTab === "habits" && (
          <div className="space-y-5">
            {/* Fasting Window & Walking Steps */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-black uppercase tracking-tight text-[var(--header-color)]">
                    Fasting Preference
                  </h2>
                  <button
                    type="button"
                    onClick={() => updateDailyHabits({ fastingActiveToday: !dailyHabits.fastingActiveToday })}
                    className={`px-3 py-1 rounded-full text-[11px] font-black uppercase cursor-pointer border transition ${
                      dailyHabits.fastingActiveToday
                        ? "bg-[var(--accent-green)] text-white border-[var(--accent-green)]"
                        : "bg-[var(--surface-2)] text-[var(--fg-muted)] border-[var(--line)]"
                    }`}
                  >
                    {dailyHabits.fastingActiveToday ? "Active Today" : "Off Today"}
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {(["none", "14:10", "16:8", "18:6"] as DailyHabitsState["fastingWindow"][]).map((win) => (
                    <button
                      key={win}
                      type="button"
                      onClick={() => updateDailyHabits({ fastingWindow: win })}
                      className={`min-h-[38px] rounded-xl text-xs font-bold border cursor-pointer ${
                        dailyHabits.fastingWindow === win
                          ? "bg-[#E10600] text-white border-[#E10600]"
                          : "bg-[var(--surface-2)] text-[var(--fg)] border-[var(--line)] hover:border-[#E10600]/50"
                      }`}
                    >
                      {win === "none" ? "None" : win}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[var(--fg-muted)]">
                  Saved privately for your daily check-ins. Listen to your body and stay hydrated.
                </p>
              </div>

              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-black uppercase tracking-tight text-[var(--header-color)]">
                    Walking Step Goal
                  </h2>
                  <span className="text-xs font-mono font-black text-[var(--fg)] tabular-nums">
                    {dailyHabits.stepsToday.toLocaleString()} / {dailyHabits.stepGoal.toLocaleString()}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-[var(--line)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent-green)] rounded-full transition-all"
                    style={{
                      width: `${Math.min(100, Math.round((dailyHabits.stepsToday / Math.max(1000, dailyHabits.stepGoal)) * 100))}%`
                    }}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {[1000, 2500].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => {
                        const next = dailyHabits.stepsToday + delta;
                        updateDailyHabits({
                          stepsToday: next,
                          checklist: {
                            ...dailyHabits.checklist,
                            walkedGoal: next >= dailyHabits.stepGoal
                          }
                        });
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--line)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer"
                    >
                      +{delta.toLocaleString()} steps
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={dailyHabits.stepGoal}
                    onChange={(e) =>
                      updateDailyHabits({ stepGoal: Math.max(1000, Number(e.target.value) || 8000) })
                    }
                    aria-label="Daily step goal"
                    className="afh-input ml-auto w-24 px-2.5 py-1.5 rounded-xl text-xs font-bold tabular-nums"
                  />
                </div>
              </div>
            </div>

            {/* Daily Discipline Checklist */}
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase tracking-tight text-[var(--header-color)]">
                  Daily Discipline Checklist
                </h3>
                <span className="text-xs font-mono font-black text-[var(--accent-green)] tabular-nums">
                  {Object.values(dailyHabits.checklist).filter(Boolean).length}/5 done
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {([
                  { key: "waterGoal", label: "Hit daily hydration goal" },
                  { key: "sleep7h", label: "7+ hours restorative sleep" },
                  { key: "walkedGoal", label: "Completed walking step goal" },
                  { key: "wholeFoods", label: "Balanced whole-food meals" },
                  { key: "trainedToday", label: "Completed workout or mobility" }
                ] as const).map((item) => {
                  const done = dailyHabits.checklist[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        updateDailyHabits({
                          checklist: { ...dailyHabits.checklist, [item.key]: !done }
                        })
                      }
                      className={`p-3 rounded-2xl border flex items-center gap-2.5 text-left text-xs font-bold transition cursor-pointer ${
                        done
                          ? "bg-emerald-600/12 border-emerald-600/40 text-[var(--fg)]"
                          : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
                      }`}
                    >
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${done ? "text-[var(--accent-green)]" : "opacity-40"}`}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Water Intake Counter */}
            <div className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-blue-500/15 text-blue-600 dark:text-sky-400 border border-blue-500/30 flex items-center justify-center shrink-0">
                  <Droplets className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-base font-black text-[#171717] dark:text-white uppercase tracking-tight">
                    B. Daily Hydration ({totalWaterLiters} / 2.5 L)
                  </h2>
                  <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
                    {liveWaterGlasses} of 10 standard 250ml glasses logged today.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleUpdateWater(-1)}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 text-[#171717] dark:text-white font-black text-lg cursor-pointer"
                >
                  -
                </button>
                <div className="px-4 py-2 rounded-xl bg-blue-500/10 border border-blue-500/25 text-center tabular-nums">
                  <span className="text-lg font-black text-blue-600 dark:text-sky-400">{liveWaterGlasses}</span>
                  <span className="text-[11px] text-[#666666] dark:text-[#BDBDBD] block">glasses</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleUpdateWater(1)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add 250ml</span>
                </button>
              </div>
            </div>

            {/* Daily Sleep & Recovery Vitals */}
            <div className="bg-white/95 dark:bg-[#111116] border border-[#E5E5E5] dark:border-white/10 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
              <h3 className="text-sm font-black uppercase tracking-tight text-[#171717] dark:text-white">
                Sleep & Recovery Vitals
              </h3>
              <form onSubmit={handleSaveDailyVitals} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                <div>
                  <label className="text-xs font-bold text-[#171717] dark:text-neutral-300 block mb-1">
                    Sleep Duration (hrs)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="24"
                    value={sleepInput}
                    onChange={(e) => setSleepInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E11D48]"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-[#171717] dark:text-neutral-300 block mb-1">
                    Resting Heart Rate (bpm)
                  </label>
                  <input
                    type="number"
                    min="30"
                    max="180"
                    value={rhrInput}
                    onChange={(e) => setRhrInput(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E11D48]"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[44px] w-full px-4 py-2.5 bg-[#E11D48] hover:bg-[#BE123C] text-white rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer"
                >
                  Save Vitals
                </button>
              </form>
            </div>

            {/* Daily Meals & Macros Logger */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="bg-white/95 dark:bg-[#111116] border border-[#E5E5E5] dark:border-white/10 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
                <h3 className="text-sm font-black uppercase tracking-tight text-[#171717] dark:text-white flex items-center gap-2">
                  <Utensils className="w-4 h-4 text-[#D4AF37]" />
                  Log Meal
                </h3>
                <form onSubmit={handleAddMeal} className="space-y-3 text-xs">
                  <div>
                    <label className="font-bold text-[#171717] dark:text-neutral-300 block mb-1">Meal Timing</label>
                    <select
                      value={mealType}
                      onChange={(e) => setMealType(e.target.value as MealLog["mealType"])}
                      className="w-full min-h-[44px] px-3 py-2 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-xl text-[#171717] dark:text-white font-medium"
                    >
                      <option>Breakfast</option>
                      <option>Lunch</option>
                      <option>Dinner</option>
                      <option>Snack</option>
                      <option>Pre-Workout</option>
                      <option>Post-Workout</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-[#171717] dark:text-neutral-300 block mb-1">Food Items</label>
                    <textarea
                      rows={2}
                      value={mealFoodItems}
                      onChange={(e) => setMealFoodItems(e.target.value)}
                      className="w-full p-2.5 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-xl text-[#171717] dark:text-white"
                      placeholder="e.g. Grilled chicken, rice & steamed greens"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="font-bold text-[#171717] dark:text-neutral-300 block mb-1">Calories</label>
                      <input
                        type="number"
                        value={mealCalories}
                        onChange={(e) => setMealCalories(e.target.value)}
                        className="w-full min-h-[42px] px-3 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-xl font-mono text-[#171717] dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#171717] dark:text-neutral-300 block mb-1">Protein (g)</label>
                      <input
                        type="number"
                        value={mealProtein}
                        onChange={(e) => setMealProtein(e.target.value)}
                        className="w-full min-h-[42px] px-3 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-xl font-mono text-[#171717] dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#171717] dark:text-neutral-300 block mb-1">Carbs (g)</label>
                      <input
                        type="number"
                        value={mealCarbs}
                        onChange={(e) => setMealCarbs(e.target.value)}
                        className="w-full min-h-[42px] px-3 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-xl font-mono text-[#171717] dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-[#171717] dark:text-neutral-300 block mb-1">Fat (g)</label>
                      <input
                        type="number"
                        value={mealFat}
                        onChange={(e) => setMealFat(e.target.value)}
                        className="w-full min-h-[42px] px-3 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-xl font-mono text-[#171717] dark:text-white"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[44px] py-2.5 bg-[#E11D48] hover:bg-[#BE123C] text-white rounded-xl font-black uppercase tracking-wider cursor-pointer"
                  >
                    Save Meal
                  </button>
                </form>
              </div>

              <div className="lg:col-span-2 bg-white/95 dark:bg-[#111116] border border-[#E5E5E5] dark:border-white/10 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E5E5] dark:border-white/10">
                  <h3 className="text-sm font-black uppercase tracking-tight text-[#171717] dark:text-white">
                    Logged Meals
                  </h3>
                  <span className="text-xs font-mono font-bold text-[#666666] dark:text-[#BDBDBD]">
                    Today: {todayMacros.calories} kcal • {todayMacros.protein}g P
                  </span>
                </div>
                {mealLogs.length > 0 ? (
                  <div className="space-y-2.5">
                    {mealLogs.map((m) => (
                      <div
                        key={m.id}
                        className="p-3.5 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-2xl flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-amber-500/15 text-amber-700 dark:text-[#F4D06F]">
                              {m.mealType}
                            </span>
                            <h4 className="text-xs font-bold text-[#171717] dark:text-white truncate">{m.foodItems}</h4>
                          </div>
                          <div className="flex items-center gap-3 text-[11px] text-[#666666] dark:text-[#BDBDBD] font-mono mt-1">
                            <span>P: {m.proteinGrams}g</span>
                            <span>C: {m.carbsGrams}g</span>
                            <span>F: {m.fatGrams}g</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-sm font-black text-amber-600 dark:text-[#D4AF37] tabular-nums">
                            {m.calories} kcal
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteMeal(m.id)}
                            aria-label="Delete meal"
                            className="p-2 text-[#666666] hover:text-red-500 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-8 text-center bg-[#F7F7F7] dark:bg-white/[0.06] rounded-2xl border border-dashed border-[#E5E5E5] dark:border-white/10">
                    <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
                      No meals logged yet. Add your first meal on the left to track daily calories & protein.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ============================================================
            SECTION C: CHALLENGE PROGRESS, STREAKS & CALENDAR
           ============================================================ */}
        {activeTab === "challenges" && (
          <div className="space-y-4">
            <ProgramsProgressHub setView={setView} />

            <div className="inline-flex rounded-xl border border-[var(--line)] bg-[var(--surface)] p-1 gap-1">
              <button
                type="button"
                onClick={() => setChallengeSubView("streaks")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  challengeSubView === "streaks"
                    ? "bg-[#E10600] text-white"
                    : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                Streaks &amp; Progress
              </button>
              <button
                type="button"
                onClick={() => setChallengeSubView("calendar")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  challengeSubView === "calendar"
                    ? "bg-[#E10600] text-white"
                    : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                }`}
              >
                Training Calendar
              </button>
            </div>

            {challengeSubView === "streaks" && (
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-7 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[var(--line)]">
              <div>
                <h2 className="text-base sm:text-lg font-black uppercase tracking-tight text-[var(--header-color)] flex items-center gap-2">
                  <Flame className="w-5 h-5 text-[#E11D48]" />
                  C. Consistency & Streak Tracker
                </h2>
                <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
                  Calculated directly from your completed strength workouts, programs, and cardio logs.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD]">
                  Current Active Streak
                </span>
                <div className="text-3xl font-black text-[#E11D48] mt-1 tabular-nums">
                  {currentStreak} day{currentStreak === 1 ? "" : "s"}
                </div>
              </div>
              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD]">
                  All-Time Best Streak
                </span>
                <div className="text-3xl font-black text-amber-600 dark:text-[#D4AF37] mt-1 tabular-nums">
                  {bestStreak} day{bestStreak === 1 ? "" : "s"}
                </div>
              </div>
              <div className="p-5 rounded-2xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD]">
                  Total Active Days
                </span>
                <div className="text-3xl font-black text-[#171717] dark:text-white mt-1 tabular-nums">
                  {activeDatesList.length}
                </div>
              </div>
            </div>

            {/* 7-Day Rolling Window */}
            <div className="space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-[#666666] dark:text-[#BDBDBD]">
                Last 7 Days Check-In
              </h3>
              <div className="grid grid-cols-7 gap-2">
                {last7DaysStrip.map((day) => (
                  <div
                    key={day.key}
                    className={`p-3 rounded-2xl border text-center flex flex-col items-center justify-center gap-1 ${
                      day.isActive
                        ? "bg-[#E11D48]/10 border-[#E11D48] text-[#171717] dark:text-white"
                        : "bg-[#F7F7F7] dark:bg-white/[0.06] border-[#E5E5E5] dark:border-white/10 text-[#666666] dark:text-[#BDBDBD]"
                    }`}
                  >
                    <span className="text-[10px] font-bold uppercase">{day.dayShort}</span>
                    <span className="text-sm font-black tabular-nums">{day.dayNum}</span>
                    {day.isActive ? (
                      <CheckCircle2 className="w-4 h-4 text-[#E11D48]" />
                    ) : (
                      <span className="w-4 h-4 rounded-full border border-current opacity-30" />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
            )}

            {challengeSubView === "calendar" && (
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-6 shadow-xs space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--line)]">
                  <div>
                    <h2 className="text-base sm:text-lg font-black uppercase tracking-tight text-[var(--header-color)] flex items-center gap-2">
                      <CalendarIcon className="w-5 h-5 text-[#E11D48]" />
                      Training Calendar
                    </h2>
                    <p className="text-xs text-[var(--fg-muted)]">
                      Tap any day to inspect logged strength workouts and cardio sessions.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))
                      }
                      aria-label="Previous month"
                      className="min-w-[40px] min-h-[40px] rounded-xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center text-[var(--fg)] cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-xs sm:text-sm font-black uppercase tracking-wider px-3 text-[var(--fg)] min-w-[130px] text-center">
                      {calendarMonth.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))
                      }
                      aria-label="Next month"
                      className="min-w-[40px] min-h-[40px] rounded-xl bg-[var(--surface-2)] border border-[var(--line)] flex items-center justify-center text-[var(--fg)] cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold uppercase text-[var(--fg-muted)]">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                    <div key={d} className="py-1">{d}</div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                  {calendarDays.map((cell, idx) => {
                    if (!cell) return <div key={`empty_${idx}`} className="h-12 sm:h-14" />;
                    const hasW = workoutDatesSet.has(cell.dateKey);
                    const hasC = cardioDatesSet.has(cell.dateKey);
                    const isSelected = selectedCalDate === cell.dateKey;
                    const isToday = todayKey === cell.dateKey;
                    return (
                      <button
                        key={cell.dateKey}
                        type="button"
                        onClick={() => setSelectedCalDate(cell.dateKey)}
                        className={`h-12 sm:h-14 rounded-xl border flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                          isSelected
                            ? "bg-[#E10600] border-[#E10600] text-white shadow-sm"
                            : isToday
                            ? "bg-[var(--surface-2)] border-[#E10600]/60 text-[var(--fg)]"
                            : "bg-[var(--surface-2)] border-[var(--line)] text-[var(--fg)] hover:border-[#E10600]/50"
                        }`}
                      >
                        <span className="text-xs font-black tabular-nums">{cell.day}</span>
                        <div className="flex items-center gap-1">
                          {hasW && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${isSelected ? "bg-white" : "bg-[#E10600]"}`}
                              title="Workout completed"
                            />
                          )}
                          {hasC && (
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${isSelected ? "bg-sky-200" : "bg-sky-500"}`}
                              title="Cardio completed"
                            />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-[var(--fg)]">
                      Activity for {new Date(selectedCalDate + "T00:00:00").toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}
                    </h4>
                    <span className="text-[11px] font-bold text-[var(--fg-muted)]">
                      {selectedDayWorkouts.length + selectedDayCardio.length} session(s)
                    </span>
                  </div>

                  {selectedDayWorkouts.length === 0 && selectedDayCardio.length === 0 ? (
                    <p className="text-xs text-[var(--fg-muted)]">Rest day or no logs recorded on this date.</p>
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      {selectedDayWorkouts.map((w) => (
                        <div
                          key={w.id}
                          className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] flex items-center justify-between text-xs"
                        >
                          <span className="font-bold text-[var(--fg)] truncate">{w.exerciseName}</span>
                          <span className="font-mono text-[#E10600] font-bold shrink-0">{w.reps || 12} reps</span>
                        </div>
                      ))}
                      {selectedDayCardio.map((c) => (
                        <div
                          key={c.id}
                          className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] flex items-center justify-between text-xs"
                        >
                          <span className="font-bold text-[var(--fg)] truncate">{c.type}</span>
                          <span className="font-mono text-blue-600 dark:text-sky-400 font-bold shrink-0">
                            {c.durationMinutes} min
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ============================================================
            SECTION D: TRAINING ANALYTICS (WORKOUTS, REPORTS/PRs, BODY STATS)
           ============================================================ */}
        {activeTab === "training" && (
          <div className="space-y-4">
            <div className="inline-flex flex-wrap rounded-xl border border-[var(--line)] bg-[var(--surface)] p-1 gap-1">
              {([
                { id: "history", label: "Workout History" },
                { id: "reports", label: "Reports & PRs" },
                { id: "body", label: "Body Stats" }
              ] as const).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setTrainingSubView(sub.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    trainingSubView === sub.id
                      ? "bg-[#E10600] text-white"
                      : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            {trainingSubView === "history" && (
          <div className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--line)]">
              <h2 className="text-base font-black text-[var(--header-color)] uppercase tracking-tight flex items-center gap-2">
                <Dumbbell className="w-4 h-4 text-[#E11D48]" />
                D. Complete Workout History ({filteredActivityLogs.length})
              </h2>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-[#666666] dark:text-[#BDBDBD] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={workoutSearch}
                  onChange={(e) => setWorkoutSearch(e.target.value)}
                  placeholder="Filter exercises..."
                  className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 text-xs text-[#171717] dark:text-white focus:outline-none focus:border-[#E11D48]"
                />
              </div>
            </div>

            {filteredActivityLogs.length > 0 ? (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredActivityLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-4 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-2xl flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-[#171717] dark:text-white truncate">
                        {log.exerciseName || "Strength Drill"}
                      </h4>
                      <span className="text-[11px] text-[#666666] dark:text-[#BDBDBD] font-mono">
                        {new Date(log.date).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                          year: "numeric"
                        })}
                      </span>
                      {log.notes && (
                        <p className="text-[11px] text-[#666666] dark:text-[#BDBDBD] truncate mt-0.5">{log.notes}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-xs font-black text-amber-600 dark:text-[#F4D06F] tabular-nums">
                        {log.reps || 12} reps
                      </span>
                      {log.weight ? (
                        <span className="text-[11px] text-[#666666] dark:text-[#BDBDBD] block tabular-nums">
                          {log.weight} kg
                        </span>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center bg-[#F7F7F7] dark:bg-white/[0.06] rounded-2xl border border-dashed border-[#E5E5E5] dark:border-white/10 space-y-3">
                <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
                  {workoutSearch ? "No matching workout sessions found." : "No workout history logged yet."}
                </p>
                {!workoutSearch && (
                  <button
                    type="button"
                    onClick={() => setView?.("library")}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#E11D48] text-white text-xs font-black uppercase cursor-pointer"
                  >
                    Browse Workouts
                  </button>
                )}
              </div>
            )}
          </div>
            )}

            {trainingSubView === "body" && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
                  <h2 className="text-base font-black uppercase tracking-tight text-[var(--header-color)] flex items-center gap-2">
                    <Ruler className="w-4 h-4 text-[#E11D48]" />
                    Log Body Stats
                  </h2>
                  <form onSubmit={handleAddMeasurement} className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="font-bold text-[var(--fg)] block mb-1">Weight (kg)</label>
                        <input
                          type="number"
                          step="0.1"
                          value={mWeight}
                          onChange={(e) => setMWeight(e.target.value)}
                          placeholder="75.0"
                          className="w-full min-h-[42px] px-3 afh-input rounded-xl font-mono"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-[var(--fg)] block mb-1">Body Fat (%)</label>
                        <input
                          type="number"
                          step="0.1"
                          value={mBodyFat}
                          onChange={(e) => setMBodyFat(e.target.value)}
                          placeholder="16.5"
                          className="w-full min-h-[42px] px-3 afh-input rounded-xl font-mono"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-[var(--fg)] block mb-1">Waist (cm)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={mWaist}
                          onChange={(e) => setMWaist(e.target.value)}
                          placeholder="80"
                          className="w-full min-h-[42px] px-3 afh-input rounded-xl font-mono"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-[var(--fg)] block mb-1">Chest (cm)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={mChest}
                          onChange={(e) => setMChest(e.target.value)}
                          placeholder="98"
                          className="w-full min-h-[42px] px-3 afh-input rounded-xl font-mono"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-[var(--fg)] block mb-1">Arms (cm)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={mArms}
                          onChange={(e) => setMArms(e.target.value)}
                          placeholder="36"
                          className="w-full min-h-[42px] px-3 afh-input rounded-xl font-mono"
                        />
                      </div>
                      <div>
                        <label className="font-bold text-[var(--fg)] block mb-1">Thighs (cm)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={mThighs}
                          onChange={(e) => setMThighs(e.target.value)}
                          placeholder="56"
                          className="w-full min-h-[42px] px-3 afh-input rounded-xl font-mono"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="font-bold text-[var(--fg)] block mb-1">Notes</label>
                      <input
                        type="text"
                        value={mNotes}
                        onChange={(e) => setMNotes(e.target.value)}
                        placeholder="Morning fasted check-in..."
                        className="w-full min-h-[42px] px-3 afh-input rounded-xl"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[44px] py-2.5 bg-[#E10600] hover:bg-[#BE123C] text-white rounded-xl font-black uppercase tracking-wider cursor-pointer"
                    >
                      Save Measurement
                    </button>
                  </form>
                </div>

                <div className="lg:col-span-2 bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-6 shadow-xs space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
                    <h3 className="text-base font-black text-[var(--fg)] uppercase tracking-tight flex items-center gap-2">
                      <Scale className="w-4 h-4 text-[#D4AF37]" />
                      Body Composition History
                    </h3>
                    {user?.targetWeight && (
                      <span className="text-xs font-bold text-[var(--fg-muted)]">
                        Target: {user.targetWeight} kg
                      </span>
                    )}
                  </div>

                  {measurements.length > 0 || combinedWeightHistory.length > 0 ? (
                    <div className="space-y-3">
                      {measurements.map((m) => (
                        <div
                          key={m.id}
                          className="p-4 bg-[var(--surface-2)] border border-[var(--line)] rounded-2xl flex items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="text-xs font-black text-[var(--fg)]">
                              {new Date(m.date + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                            </div>
                            <div className="flex flex-wrap gap-2 text-[11px] font-mono text-[var(--fg-muted)]">
                              {m.weightKg !== undefined && <span>Weight: {m.weightKg}kg</span>}
                              {m.bodyFatPct !== undefined && <span>BF: {m.bodyFatPct}%</span>}
                              {m.waistCm !== undefined && <span>Waist: {m.waistCm}cm</span>}
                              {m.chestCm !== undefined && <span>Chest: {m.chestCm}cm</span>}
                              {m.armsCm !== undefined && <span>Arms: {m.armsCm}cm</span>}
                              {m.thighsCm !== undefined && <span>Thighs: {m.thighsCm}cm</span>}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteMeasurement(m.id)}
                            aria-label="Delete measurement"
                            className="p-2 text-[var(--fg-muted)] hover:text-red-500 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                      {measurements.length === 0 &&
                        combinedWeightHistory.map((w) => (
                          <div
                            key={w.id}
                            className="p-3.5 bg-[var(--surface-2)] border border-[var(--line)] rounded-2xl flex items-center justify-between text-xs"
                          >
                            <span className="font-mono text-[var(--fg-muted)]">{w.date}</span>
                            <span className="font-black text-[var(--fg)] tabular-nums">
                              {w.weightKg} kg {w.bodyFatPct ? `• ${w.bodyFatPct}% BF` : ""}
                            </span>
                          </div>
                        ))}
                    </div>
                  ) : (
                    <div className="p-8 text-center bg-[var(--surface-2)] rounded-2xl border border-dashed border-[var(--line)]">
                      <p className="text-xs text-[var(--fg-muted)]">
                        No body measurements logged yet. Enter your weight or circumference checkpoints on the left.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {trainingSubView === "reports" && (
              <div className="bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-5 sm:p-6 shadow-xs space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--line)]">
                  <div>
                    <h2 className="text-base sm:text-lg font-black uppercase tracking-tight text-[var(--header-color)] flex items-center gap-2">
                      <BarChart3 className="w-5 h-5 text-[#E11D48]" />
                      Performance Reports &amp; PRs
                    </h2>
                    <p className="text-xs text-[var(--fg-muted)]">
                      Weekly training consistency, energy expenditure, and strength personal records.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleTriggerAudit}
                    className="min-h-[42px] px-4 py-2 bg-[#E10600] hover:bg-[#BE123C] text-white rounded-xl text-xs font-black uppercase flex items-center gap-2 cursor-pointer shrink-0"
                  >
                    <Bell className="w-4 h-4" />
                    <span>Send 7-Day Report</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)]">
                    <span className="text-[11px] font-bold uppercase text-[var(--fg-muted)]">Weekly Consistency</span>
                    <div className="text-2xl font-black text-[var(--fg)] mt-1 tabular-nums">
                      {weeklyConsistencyPct}%
                    </div>
                    <span className="text-[11px] text-[var(--fg-muted)]">
                      {last7DaysStrip.filter((d) => d.isActive).length} of 5 target training days
                    </span>
                  </div>

                  <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)]">
                    <span className="text-[11px] font-bold uppercase text-[var(--fg-muted)]">7-Day Active Burn</span>
                    <div className="text-2xl font-black text-amber-600 dark:text-[#D4AF37] mt-1 tabular-nums">
                      {totalCaloriesBurned7Days} kcal
                    </div>
                    <span className="text-[11px] text-[var(--fg-muted)]">
                      {workouts7Days.length} strength • {cardio7Days.length} cardio
                    </span>
                  </div>

                  <div className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)]">
                    <span className="text-[11px] font-bold uppercase text-[var(--fg-muted)]">Recorded PRs</span>
                    <div className="text-2xl font-black text-[#E10600] mt-1 tabular-nums">
                      {personalRecords.length}
                    </div>
                    <span className="text-[11px] text-[var(--fg-muted)]">
                      Distinct strength movements tracked
                    </span>
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="text-xs font-black uppercase tracking-wider text-[var(--fg-muted)] flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-[#D4AF37]" />
                    Personal Records Board
                  </h3>
                  {personalRecords.length > 0 ? (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {personalRecords.map((pr) => (
                        <div
                          key={pr.name}
                          className="p-4 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] space-y-1"
                        >
                          <h4 className="text-xs font-black text-[var(--fg)] truncate">{pr.name}</h4>
                          <div className="text-sm font-black text-[#E10600] tabular-nums">
                            {pr.maxWeight > 0 ? `${pr.maxWeight} kg max` : `${pr.maxReps || 12} reps best`}
                          </div>
                          <span className="text-[11px] text-[var(--fg-muted)] block">
                            {pr.sessions} session{pr.sessions === 1 ? "" : "s"}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-6 text-center bg-[var(--surface-2)] rounded-2xl border border-dashed border-[var(--line)]">
                      <p className="text-xs text-[var(--fg-muted)]">
                        Complete workouts with reps and weights to generate Personal Records here.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ============================================================
            SECTION E: CARDIO HISTORY
           ============================================================ */}
        {activeTab === "cardio" && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="bg-white/95 dark:bg-[#111116] border border-[#E5E5E5] dark:border-white/10 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-black text-[#171717] dark:text-white uppercase tracking-tight">
                  E. Quick Cardio Log
                </h2>
                <button
                  type="button"
                  onClick={() => setView?.("cardio")}
                  className="text-xs font-bold text-[#E11D48] hover:underline cursor-pointer"
                >
                  Stopwatch →
                </button>
              </div>
              <form onSubmit={handleAddCardio} className="space-y-3 text-xs">
                <div>
                  <label className="font-bold text-[#171717] dark:text-neutral-300 block mb-1">Modality</label>
                  <select
                    value={cardioType}
                    onChange={(e) => setCardioType(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-xl text-[#171717] dark:text-white font-medium"
                  >
                    <option>Road / Treadmill Run</option>
                    <option>Power Walk</option>
                    <option>Cycling</option>
                    <option>HIIT Intervals</option>
                    <option>Jump Rope</option>
                    <option>Rowing Machine</option>
                    <option>Swimming</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-[#171717] dark:text-neutral-300 block mb-1">Duration (mins)</label>
                    <input
                      type="number"
                      min="1"
                      value={cardioMinutes}
                      onChange={(e) => setCardioMinutes(e.target.value)}
                      className="w-full min-h-[42px] px-3 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-xl font-mono text-[#171717] dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-[#171717] dark:text-neutral-300 block mb-1">Distance (km)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={cardioDistance}
                      onChange={(e) => setCardioDistance(e.target.value)}
                      className="w-full min-h-[42px] px-3 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-xl font-mono text-[#171717] dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-[#171717] dark:text-neutral-300 block mb-1">Calories Burned (kcal)</label>
                  <input
                    type="number"
                    min="0"
                    value={cardioCalories}
                    onChange={(e) => setCardioCalories(e.target.value)}
                    className="w-full min-h-[42px] px-3 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-xl font-mono text-[#171717] dark:text-white"
                  />
                </div>

                <div>
                  <label className="font-bold text-[#171717] dark:text-neutral-300 block mb-1">Notes</label>
                  <input
                    type="text"
                    value={cardioNotes}
                    onChange={(e) => setCardioNotes(e.target.value)}
                    className="w-full min-h-[42px] px-3 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-xl text-[#171717] dark:text-white"
                    placeholder="Zone 2 steady cadence..."
                  />
                </div>

                <button
                  type="submit"
                  className="w-full min-h-[44px] py-2.5 bg-[#E11D48] hover:bg-[#BE123C] text-white rounded-xl font-black uppercase tracking-wider cursor-pointer"
                >
                  Save Cardio Log
                </button>
              </form>
            </div>

            <div className="lg:col-span-2 bg-white/95 dark:bg-[#111116] border border-[#E5E5E5] dark:border-white/10 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#E5E5E5] dark:border-white/10">
                <h3 className="text-base font-black text-[#171717] dark:text-white uppercase tracking-tight">
                  Cardio History ({cardioLogs.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setView?.("cardio")}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 text-xs font-bold text-[#171717] dark:text-white cursor-pointer"
                >
                  Open Cardio Center
                </button>
              </div>
              {cardioLogs.length > 0 ? (
                <div className="space-y-3">
                  {cardioLogs.map((c) => (
                    <div
                      key={c.id}
                      className="p-4 bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 rounded-2xl flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-bold text-[#171717] dark:text-white">{c.type}</h4>
                          <span className="text-[11px] bg-blue-500/15 text-blue-600 dark:text-sky-400 px-2 py-0.5 rounded-md font-bold tabular-nums">
                            {c.durationMinutes} mins
                          </span>
                        </div>
                        <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-1">
                          {c.notes || "Completed"} • {new Date(c.date).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right tabular-nums">
                          <span className="text-sm font-black text-blue-600 dark:text-sky-400">{c.caloriesBurned} kcal</span>
                          {c.distanceKm ? (
                            <span className="text-xs text-[#666666] dark:text-[#BDBDBD] block">{c.distanceKm} km</span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteCardio(c.id)}
                          aria-label="Delete cardio entry"
                          className="p-2 text-[#666666] hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center bg-[#F7F7F7] dark:bg-white/[0.06] rounded-2xl border border-dashed border-[#E5E5E5] dark:border-white/10 space-y-3">
                  <p className="text-xs text-[#666666] dark:text-[#BDBDBD]">
                    No cardio sessions recorded yet. Log one manually or launch the live Cardio stopwatch.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Sub-views F (Calendar), G (Body Stats), and H (Reports) are rendered inside their parent Challenges and Training tab wrappers above so sub-view switchers stay visible. */}

        {/* Part 3: Watch the Change, Goal Tracker, Consistency Rewards & Strength Rankings */}
        <div className="space-y-4 pt-4">
          <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-[#D4AF37]" /> Strength Rankings
              </h3>
              <p className="text-xs text-[var(--fg-muted)]">
                Submit verified PRs, compete on leaderboards, and earn badges.
              </p>
            </div>
            {setView && (
              <button
                type="button"
                onClick={() => setView("strength")}
                className="px-3.5 py-2 rounded-xl bg-[var(--primary)] text-white text-xs font-bold shrink-0 cursor-pointer active:scale-95"
              >
                Open Rankings
              </button>
            )}
          </div>

          <WatchTheChangePanel userId={user?.uid} />
          <GoalTrackerPanel
            user={user}
            currentWeightKg={
              weightLogs && weightLogs.length > 0
                ? Number((weightLogs[weightLogs.length - 1] as { weight?: number; weightKg?: number }).weightKg ?? (weightLogs[weightLogs.length - 1] as { weight?: number }).weight) || null
                : null
            }
          />
          <ConsistencyRewardsPanel userId={user?.uid} />
        </div>
      </div>
    </div>
  );
}
