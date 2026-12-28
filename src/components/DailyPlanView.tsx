import { useState, useEffect } from "react";
import { useApp } from "../context/AppContext";
import { auth } from "../lib/firebase";
import { 
  Sparkles, Check, CheckCircle2, Dumbbell, Droplet, 
  Clock, Coffee, Utensils, Moon, Activity, Award, Scale, RefreshCw, 
  Trash2, Bell, ArrowUpRight, ShieldAlert, Footprints, Play, AlertCircle
} from "lucide-react";
import ProgramCooldownWaitingScreen from "./ProgramCooldownWaitingScreen";
import ProgramTodayStage from "./ProgramTodayStage";
import { 
  getProgramWaitState, 
  recordDailyWorkoutCompletion, 
  recordDailyWorkoutCompletionAsync,
  syncCooldownWithBackend,
  clearProgramWaitState
} from "../utils/programWaitManager";
import { sendEmail } from "../services/emailNotificationService";
import { SectionErrorBoundary } from "./ErrorBoundary";
import { resolveActiveProgramId } from "../utils/athleteContext";
import { useUniversalProgramSchedule } from "../hooks/useUniversalProgramSchedule";
import { CloudSyncStatusBadge } from "./CloudSyncStatusBadge";
import { MemberScheduleCustomizer } from "./MemberScheduleCustomizer";
import RestDayCard from "./RestDayCard";
import CardioDayCard from "./CardioDayCard";
import UnassignedDayCard from "./UnassignedDayCard";
import { useCombinedCardioDone } from "../services/cardioDayMediaService";
import { CORE_PROGRAM_CATALOG } from "../services/universalSchedulingEngine";
import { SequentialWorkoutPlayer } from "./SequentialWorkoutPlayer";
import { resolveExerciseFormInstructions } from "../utils/formInstructions";
import { scrollToGifPlayer } from "../utils/scrollToGifPlayer";
import { GymPageBackdrop } from "./GymBackgroundStage";
import {
  buildClientTimeContextPayload,
  daysBetweenLocalDateKeys,
  extractLocalDateKey,
  getNowTimeContext,
  resolveUserTimeZone,
} from "../services/dateTimeService";

interface DailyPlanSchema {
  wakeUpTime: string;
  bedTime: string;
  morningRoutine: string;
  breakfastRecommendation: string;
  waterIntakeSchedule: string;
  workoutRecommendation: string;
  lunchRecommendation: string;
  snackRecommendation: string;
  dinnerRecommendation: string;
  eveningRoutine: string;
  sleepReminder: string;
  dailyCalories: number;
  proteinTarget: number;
  carbohydrateTarget: number;
  fatTarget: number;
  fiberTarget: number;
  waterTargetMl: number;
  recommendedFruits: string[];
  recommendedVegetables: string[];
  cardioRecommendation: string;
  injuryRestoration: string;
  workoutExercises: {
    name: string;
    sets: number;
    reps: number;
    rest: number;
    desc: string;
  }[];
  workoutDurationMinutes: number;
  dailyStepGoal: number;
  recoveryActivities: string;
  weeklyGoal: string;
  monthlyGoal: string;
}

// Local Meal Item Logged by User
interface LoggedMeal {
  id: string;
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export default function DailyPlanView() {
  const { user, setView, exercises, activityLogs, logWorkoutCompletion, updateWaterIntake, addWeightLogAction } = useApp();
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<DailyPlanSchema | null>(null);
  const [method, setMethod] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [scaleDaysState, setScaleDaysState] = useState<"Normal" | "Easier Alternative" | "Intensify Training">("Normal");
  
  // Tracking inputs
  const [newWeight, setNewWeight] = useState("");
  const [completedExercises, setCompletedExercises] = useState<Record<string, boolean>>({});
  const [loggedCalories, setLoggedCalories] = useState<number>(0);
  const [loggedMeals, setLoggedMeals] = useState<LoggedMeal[]>([]);
  const [mealName, setMealName] = useState("");
  const [mealCals, setMealCals] = useState("");
  const [mealProt, setMealProt] = useState("");
  const [mealCarbs, setMealCarbs] = useState("");
  const [mealFat, setMealFat] = useState("");

  const [waterAmount, setWaterAmount] = useState<number>(0);
  const [weightLogsCount, setWeightLogsCount] = useState<number>(0);
  
  // Interactive notifications state
  const [activeNotification, setActiveNotification] = useState<string | null>(null);
  const [notificationType, setNotificationType] = useState<string>("");

  // Local-midnight unlock cooldown manager for Daily Plan
  const [cooldownState, setCooldownState] = useState(() => getProgramWaitState("daily_plan", user?.timeZone));
  const [currentPlanDay, setCurrentPlanDay] = useState<number>(() => {
    const saved = localStorage.getItem("fit_daily_plan_current_day");
    return saved ? parseInt(saved, 10) : 1;
  });
  const [customizerOpenTrigger, setCustomizerOpenTrigger] = useState<number>(0);
  const [isWorkoutExecutionMode, setIsWorkoutExecutionMode] = useState<boolean>(false);

  const activeProgId = resolveActiveProgramId(user);
  const activeProgramMeta =
    CORE_PROGRAM_CATALOG.find((p) => p.id === activeProgId) || CORE_PROGRAM_CATALOG[0];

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
    programId: activeProgId,
    dayNumber: currentPlanDay
  });
  const { cardioDone: combinedCardioDone, markCardioDone: markCombinedCardioDone } =
    useCombinedCardioDone(activeProgId, currentPlanDay);

  useEffect(() => {
    syncCooldownWithBackend("daily_plan", user?.email || undefined, user?.timeZone)
      .then((synced) => {
        setCooldownState(synced);
      })
      .catch(() => {});
  }, [user?.email, user?.timeZone]);

  useEffect(() => {
    if (!plan || cooldownState.isWaiting) return;
    try {
      window.sessionStorage.removeItem("afh_focus_gif_player");
    } catch {}
    scrollToGifPlayer("daily-plan-gif-player");
  }, [Boolean(plan), cooldownState.isWaiting]);

  useEffect(() => {
    if (!cooldownState.isWaiting) return;
    const interval = setInterval(() => {
      const nextState = getProgramWaitState("daily_plan", user?.timeZone);
      setCooldownState(nextState);
      if (!nextState.isWaiting) {
        const nextDay = currentPlanDay + 1;
        setCurrentPlanDay(nextDay);
        localStorage.setItem("fit_daily_plan_current_day", nextDay.toString());
        setCompletedExercises({});
        setTimeout(() => fetchDailyPlan(), 0);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [cooldownState.isWaiting, currentPlanDay, user?.timeZone]);

  const handleFinishDailyWorkout = async () => {
    const completedIds = Object.entries(completedExercises)
      .filter(([, done]) => done)
      .map(([id]) => id);

    // Explicitly persist completion to Firestore `users/{uid}/dailyRoutines` (transactionally protected)
    await recordCompletedDay({
      caloriesBurned: 320,
      durationMinutes: plan?.workoutDurationMinutes || 45,
      completedExerciseIds: completedIds,
      dayNumber: resolvedSchedule.dayNumber
    });

    try {
      await recordDailyWorkoutCompletionAsync({
        programId: "daily_plan",
        completedDay: currentPlanDay,
        caloriesBurned: 320,
        userEmail: user?.email || undefined,
        timeZone: user?.timeZone
      });
      setCooldownState(getProgramWaitState("daily_plan", user?.timeZone));
    } catch (e) {
      recordDailyWorkoutCompletion("daily_plan", currentPlanDay, user?.timeZone);
      setCooldownState(getProgramWaitState("daily_plan", user?.timeZone));
    }

    if (user?.email) {
      sendEmail({
        to: user.email,
        recipientName: user.displayName || undefined,
        programName: activeProgramMeta.name,
        dayNumber: currentPlanDay,
        caloriesBurned: 320,
        exercisesCompleted: resolvedSchedule.workoutExercises.map((e) => e.exerciseName || e.name),
        subject: `🎉 Congratulations on Completing Day ${currentPlanDay} - ${activeProgramMeta.shortName}!`
      }).catch(err => console.warn("[DailyPlan] Failed to trigger email:", err));
    }
  };

  const handleBypassDailyCooldown = () => {
    clearProgramWaitState("daily_plan");
    setCooldownState(getProgramWaitState("daily_plan", user?.timeZone));
    const nextDay = currentPlanDay + 1;
    setCurrentPlanDay(nextDay);
    localStorage.setItem("fit_daily_plan_current_day", nextDay.toString());
    setCompletedExercises({});
    fetchDailyPlan();
  };

  // Sync initial daily hydration from authenticated profile
  useEffect(() => {
    if (user?.waterIntakeToday) {
      setWaterAmount(user.waterIntakeToday);
    }
  }, [user?.waterIntakeToday, user?.uid]);

  // Load / Generate actual plan
  const fetchDailyPlan = async (intensityOverride?: "Normal" | "Easier Alternative" | "Intensify Training") => {
    if (!user) return;
    setLoading(true);
    const mode = intensityOverride || scaleDaysState;

    const buildClientFallbackPlan = (): DailyPlanSchema => {
      const age = Number(user?.age) || 25;
      const weight = Number(user?.weight) || 70;
      const height = Number(user?.height) || 170;
      const gender = user?.gender || "Unisex";
      const goal = user?.fitnessGoals || "Weight Loss";
      const activity = user?.activityLevel || "Moderately Active";
      const preference = user?.dietaryPreference || "Nigerian/African";
      const restrictions = user?.healthRestrictions || "None";
      const wakeUp = user?.wakeUpTime || "06:00 AM";
      const bed = user?.bedTime || "10:00 PM";
      const exp = user?.workoutExperience || "Beginner";

      let bmr = 10 * weight + 6.25 * height - 5 * age;
      if (gender.toLowerCase() === "male") bmr += 5;
      else if (gender.toLowerCase() === "female") bmr -= 161;
      else bmr -= 78;

      let multiplier = 1.375;
      if (activity.toLowerCase().includes("sedentary")) multiplier = 1.2;
      else if (activity.toLowerCase().includes("moderat")) multiplier = 1.55;
      else if (activity.toLowerCase().includes("very")) multiplier = 1.725;

      let calories = bmr * multiplier;
      if (goal.includes("Loss") || goal.includes("Fat")) calories -= 450;
      else if (goal.includes("Gain") || goal.includes("Muscle")) calories += 350;

      if (mode === "Easier Alternative") calories += 150;
      else if (mode === "Intensify Training") calories -= 80;

      calories = Math.max(1200, Math.round(calories));
      const protein = Math.round(weight * 1.8);
      const fat = Math.round((calories * 0.25) / 9);
      const carbs = Math.round(Math.max(70, (calories - (protein * 4) - (fat * 9)) / 4));
      const fiber = Math.round(weight * 0.35);
      const waterMl = Math.round(weight * 35 + 500);

      let breakfast = "Oatmeal with protein isolate & seeds";
      let lunch = "Grilled chicken breast with brown rice & steamed greens";
      let snack = "Greek yogurt with mixed berries & sliced almonds";
      let dinner = "Baked fish fillet with sweet potato & steamed asparagus";
      let veggies = ["Spinach", "Broccoli", "Bell Peppers"];
      let fruits = ["Apple", "Blueberries", "Banana"];

      if (preference.includes("Nigerian") || preference.includes("African")) {
        breakfast = "Steamed Moi Moi bean pudding with warm light custard or oat porridge (26g protein)";
        lunch = "Jollof brown rice paired with oven-baked spiced chicken breast and fresh garden salad";
        snack = "A portion of roasted cashew nuts with sliced cucumber";
        dinner = "Nutrient-dense Efo Riro vegetable soup cooked with lean beef and flaked fish";
        veggies = ["Ugwu (Pumpkin leaves)", "Waterleaf", "Garden Egg", "Shoko"];
        fruits = ["Papaya", "Watermelon", "Mango", "Banana"];
      }

      const tz = resolveUserTimeZone(user?.timeZone);
      const nowCtx = getNowTimeContext(tz);
      const sortedLogs = [...(activityLogs || [])]
        .filter((l) => Boolean(l?.date))
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      const latestLog = sortedLogs[0];
      const latestLogDateKey = latestLog ? extractLocalDateKey(latestLog.date, tz) : "";
      const lastWorkoutDaysAgo = latestLogDateKey ? daysBetweenLocalDateKeys(latestLogDateKey, nowCtx.dateKey) : null;
      const workoutWindowLabel =
        nowCtx.timeOfDayPeriod === "morning"
          ? "Morning Session"
          : nowCtx.timeOfDayPeriod === "afternoon"
          ? "Afternoon Session"
          : nowCtx.timeOfDayPeriod === "evening"
          ? "Evening Session (controlled CNS intensity)"
          : "Night Recovery / Light Session";

      return {
        wakeUpTime: wakeUp,
        bedTime: bed,
        morningRoutine: "500ml warm water with lemon, cucumber & pinch of salt upon waking followed by 10 minutes of active dynamic joint mobility.",
        breakfastRecommendation: breakfast,
        waterIntakeSchedule: "500ml upon waking, 500ml with lunch, 500ml pre-workout, 500ml with dinner, 500ml evening.",
        workoutRecommendation: resolvedSchedule.isRestDay
          ? `Today (${nowCtx.dayName}, ${nowCtx.localTime}) is a Scheduled Rest Day — skip heavy lifting, recover, hydrate, and keep steps light.`
          : `Today's ${workoutWindowLabel} (${nowCtx.dayName}): ${exp} ${goal} protocol${latestLog?.exerciseName && lastWorkoutDaysAgo !== null ? ` (Last trained: ${latestLog.exerciseName}, ${lastWorkoutDaysAgo === 0 ? "earlier today" : `${lastWorkoutDaysAgo}d ago`})` : ""} (Duration: 45 mins)`,
        lunchRecommendation: lunch,
        snackRecommendation: snack,
        dinnerRecommendation: dinner,
        eveningRoutine: "Limit screen exposure 30 minutes before sleep. Practice slow nasal breathing.",
        sleepReminder: "Aim for 7-8 hours of continuous sleep to support metabolic recovery and tissue repair.",
        dailyCalories: calories,
        proteinTarget: protein,
        carbohydrateTarget: carbs,
        fatTarget: fat,
        fiberTarget: fiber,
        waterTargetMl: waterMl,
        recommendedFruits: fruits,
        recommendedVegetables: veggies,
        cardioRecommendation: resolvedSchedule.isCombined && resolvedSchedule.cardioPlan
          ? `${resolvedSchedule.cardioPlan.title} (${resolvedSchedule.cardioPlan.distance}, ${resolvedSchedule.cardioPlan.durationMinutes} min)`
          : resolvedSchedule.isCardioOnly && resolvedSchedule.cardioPlan
          ? `${resolvedSchedule.cardioPlan.title} — ${resolvedSchedule.cardioPlan.distance}`
          : resolvedSchedule.isRestDay
          ? "Scheduled Recovery Day — prioritize sleep, hydration, and light walking."
          : resolvedSchedule.isUnassigned
          ? "Unassigned Calendar Slot — choose an activity in My Training Week."
          : "Strength & Resistance Session — focus on lifting quality without unplanned cardio.",
        injuryRestoration: restrictions !== "None" ? `Injury precaution: Avoid overloading joints affected by ${restrictions}. Focus on controlled tempo.` : "Engage core and stabilize joints through warm-up mobility sets.",
        workoutExercises: resolvedSchedule.workoutExercises.map((ex: any) => ({
          name: ex.exerciseName || ex.name,
          sets: typeof ex.sets === "number" ? ex.sets : parseInt(String(ex.sets || "3"), 10) || 3,
          reps: typeof ex.reps === "number" ? ex.reps : parseInt(String(ex.reps || "10"), 10) || 10,
          rest: typeof ex.restTime === "number" ? ex.restTime : parseInt(String(ex.restTime || "60"), 10) || 60,
          desc: ex.formInstructions || ex.coachingCues?.[0] || ex.instructions?.[0] || `${ex.exerciseName || ex.name} - execute with strict form.`
        })),
        workoutDurationMinutes: 45,
        dailyStepGoal: goal.includes("Loss") ? 10000 : 8000,
        recoveryActivities: "Foam rolling, gentle hip openers, and hamstring stretches.",
        weeklyGoal: `Hit ${calories} daily calories target and complete planned training days.`,
        monthlyGoal: `Progress consistently toward target weight of ${user?.targetWeight || 65} kg.`
      };
    };

    const abortCtrl = new AbortController();
    const fetchTimer = setTimeout(() => abortCtrl.abort(), 20000);
    try {
      const token = auth?.currentUser
        ? await auth.currentUser.getIdToken()
        : "";
      if (!token) {
        throw new Error("Please sign in to generate your personalized AI daily plan.");
      }
      const tz = resolveUserTimeZone(user?.timeZone);
      const clientTimeContext = buildClientTimeContextPayload(tz);
      const latestLog = [...(activityLogs || [])]
        .filter((l) => Boolean(l?.date))
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];
      const latestLogDateKey = latestLog ? extractLocalDateKey(latestLog.date, tz) : "";
      const response = await fetch("/api/gemini/generate-plan", {
        method: "POST",
        signal: abortCtrl.signal,
        headers: {
          "Content-Type": "application/json",
          "X-User-Timezone": tz,
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          profile: user,
          scaleDaysState: mode,
          clientTimeContext,
          todayScheduleContext: {
            dateKey: clientTimeContext.dateKey,
            weekdayName: clientTimeContext.dayName,
            timeOfDayPeriod: clientTimeContext.timeOfDayPeriod,
            programId: activeProgId,
            programTitle: activeProgramMeta?.name || activeProgId,
            dayNumber: currentPlanDay,
            isRestDay: resolvedSchedule.isRestDay,
            isCardioOnly: resolvedSchedule.isCardioOnly,
            isCombined: resolvedSchedule.isCombined,
            isUnassigned: resolvedSchedule.isUnassigned,
            isDayCompleted,
            scheduledExercisesCount: resolvedSchedule.workoutExercises.length,
          },
          lastWorkout: latestLog
            ? {
                dateKey: latestLogDateKey,
                daysAgo: latestLogDateKey ? daysBetweenLocalDateKeys(latestLogDateKey, clientTimeContext.dateKey) : null,
                exerciseName: latestLog.exerciseName || "",
              }
            : null
        })
      });

      const responseText = await response.text();
      let data: any = null;
      if (responseText && responseText.trim().length > 0) {
        try {
          data = JSON.parse(responseText);
        } catch {
          throw new Error("Server returned an unexpected response while generating your daily plan.");
        }
      }

      if (!response.ok || !data?.success || !data?.plan) {
        throw new Error(data?.error || `Could not generate daily plan (HTTP ${response.status}).`);
      }

      const clientPlan = buildClientFallbackPlan();
      // Ground workout exercises strictly in authoritative admin drills when present
      const mergedPlan = {
        ...data.plan,
        workoutExercises: clientPlan.workoutExercises.length > 0 ? clientPlan.workoutExercises : data.plan.workoutExercises
      };
      setPlan(mergedPlan);
      setMethod(data.method || "gemini-helium");
    } catch (err: any) {
      const msg =
        err?.name === "AbortError"
          ? "AI daily plan request timed out. Please tap Retry."
          : err?.message || "Could not reach the AI daily plan service. Please tap Retry.";
      setError(msg);
      setPlan(null);
      setMethod("");
    } finally {
      clearTimeout(fetchTimer);
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDailyPlan();
  }, [user?.uid, user?.subscriptionStatus, currentPlanDay, resolvedSchedule.activityType, resolvedSchedule.dateKey]);

  // Handle Water increment
  const handleAddHydration = async (amount: number) => {
    setWaterAmount(prev => prev + amount);
    await updateWaterIntake(amount);
    triggerGoalNotification("Water Reminder");
  };

  // Handle weight change submission
  const handleWeightSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const wt = parseFloat(newWeight);
    if (!wt || isNaN(wt)) return;
    await addWeightLogAction(wt);
    setWeightLogsCount(prev => prev + 1);
    setNewWeight("");
    setNotificationType("Biometric Update");
    setActiveNotification(`Weight logged successfully: ${wt} kg! Your plan balances have been recalibrated.`);
    setTimeout(() => setActiveNotification(null), 5000);
    fetchDailyPlan();
  };

  // Custom User Meal Logger
  const handleAddMeal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mealName) return;
    const c = parseInt(mealCals) || 0;
    const p = parseInt(mealProt) || 0;
    const cb = parseInt(mealCarbs) || 0;
    const f = parseInt(mealFat) || 0;

    const newItem: LoggedMeal = {
      id: Math.random().toString(36).substring(7),
      name: mealName,
      calories: c,
      protein: p,
      carbs: cb,
      fat: f
    };

    setLoggedMeals(prev => [...prev, newItem]);
    setLoggedCalories(prev => prev + c);
    setMealName("");
    setMealCals("");
    setMealProt("");
    setMealCarbs("");
    setMealFat("");
    triggerGoalNotification("Meal Reminder");
  };

  const handleRemoveMeal = (id: string, calories: number) => {
    setLoggedMeals(prev => prev.filter(m => m.id !== id));
    setLoggedCalories(prev => Math.max(0, prev - calories));
  };

  // Completing routine exercises (explicit user tap only — never triggered automatically)
  const toggleExerciseCheck = (exerciseId: string, name: string, index: number) => {
    const currentDone = !!completedExercises[name] || completedExerciseIdSet.has(exerciseId);
    const nextDone = !currentDone;
    setCompletedExercises((prev) => ({ ...prev, [name]: nextDone }));

    if (nextDone) {
      const targetEx = resolvedSchedule.workoutExercises[index];
      recordCompletedExercise({
        id: exerciseId,
        name,
        setsCompleted: Number(targetEx?.sets) || 3,
        repsCompleted: String(targetEx?.reps || "10"),
        dayNumber: resolvedSchedule.dayNumber
      }).catch(() => {});

      logWorkoutCompletion(
        exerciseId || `ex_sub_${index}`,
        parseInt(String(targetEx?.reps || "10"), 10) || 10,
        user?.weight ? Math.round(user.weight * 0.5) : 35,
        `Completed during daily dynamic plan checklist`
      );
    }
  };

  // Smart personalized notifications scheduler based on goals
  const triggerGoalNotification = (triggerName: string) => {
    setNotificationType(triggerName);
    const goal = user?.fitnessGoals || "General Fitness";
    const userName = user?.displayName || "Athlete";
    
    let text = "";

    switch (triggerName) {
      case "Morning Motivation":
        if (goal.includes("Fat") || goal.includes("Loss")) {
          text = `Good morning ${userName}! Today's goal is 10,000 steps, ${plan?.waterTargetMl ? (plan.waterTargetMl/1000).toFixed(1) : "3.0"} liters of clean water, and a 45-minute high density fat burning push protocol. Let's shred!`;
        } else if (goal.includes("Gain") || goal.includes("Muscle")) {
          text = `Good morning ${userName}! Focus on hitting your protein target of ${plan?.proteinTarget || "150"}g today and complete your hyper-trophic compound lifts! Progressive overload is king.`;
        } else {
          text = `Good morning ${userName}! Today is about supreme premium consistency. Stretch well, stay hydrated, and complete your cardiovascular threshold protocol.`;
        }
        break;
      case "Water Reminder":
        text = `💧 Pure Hydration Check: Keep drinking! Aim for 500ml now to support metabolic rate and optimal muscle density.`;
        break;
      case "Meal Reminder":
        text = `🍗 Nutrition Adherence Check: Stick to regional whole-foods, keeping food allergens fully out! Try incorporating fruits: ${plan?.recommendedFruits?.join(", ") || "Apples"}.`;
        break;
      case "Workout Reminder":
        text = `🏋️‍♂️ Focus Window: Standardized duration is ${plan?.workoutDurationMinutes || "45"} minutes. Remember to take care post-injury to safeguard: ${user?.healthRestrictions || "joints"}.`;
        break;
      case "Sleep Reminder":
        text = `🌙 Circadian Winddown: Establish complete solid rest. Sleep targets: ${plan?.bedTime || "10:00 PM"}. This optimizes cell repair and muscle recovery.`;
        break;
      default:
        text = `Consistency is our superpower today! Let's crush our goals.`;
    }

    setActiveNotification(text);
    // Auto-dim after 7 seconds
    setTimeout(() => {
      setActiveNotification(null);
    }, 8500);
  };

  // Adaptive adjustments triggers
  const executeAdherenceRegeneration = (mode: "Normal" | "Easier Alternative" | "Intensify Training") => {
    setScaleDaysState(mode);
    fetchDailyPlan(mode);
    setNotificationType("Coach Recalibration");
    setActiveNotification(`AI Coach has recalibrated! Recalculating targets to: "${mode}".`);
    setTimeout(() => setActiveNotification(null), 5000);
  };

  // Helper macro sum
  const sumMacros = () => {
    return loggedMeals.reduce((acc, current) => {
      return {
        protein: acc.protein + current.protein,
        carbs: acc.carbs + current.carbs,
        fat: acc.fat + current.fat
      };
    }, { protein: 0, carbs: 0, fat: 0 });
  };

  const currentMacros = sumMacros();

  if (!isWorkoutExecutionMode) {
    return (
      <SectionErrorBoundary fallbackTitle="My Daily Plan Engine">
        <div className="min-h-[calc(100dvh-var(--header-h,3.75rem)-var(--nav-h,3.75rem)-var(--safe-top,0px)-var(--safe-bottom,0px))] w-full flex flex-col justify-center bg-[var(--background)] text-[var(--fg)]">
          <GymPageBackdrop tone="obsidian" />
          <ProgramTodayStage
            programId={resolvedSchedule.programId}
            programName={activeProgramMeta.name}
            dayNumber={resolvedSchedule.dayNumber}
            totalDays={activeProgramMeta.totalDays}
            weekdayLabel={resolvedSchedule.weekdayLabel}
            dateKey={resolvedSchedule.dateKey}
            exerciseCount={resolvedSchedule.workoutExercises.length}
            isCompleted={isDayCompleted}
            isLockedCooldown={Boolean(cooldownState.isWaiting)}
            completedDay={cooldownState.completedDay}
            nextDay={cooldownState.nextDay}
            nextUnlockAt={cooldownState.nextUnlockAt}
            onUnlocked={handleBypassDailyCooldown}
            isRestDay={resolvedSchedule.isRestDay}
            restNotes={resolvedSchedule.restNotes}
            isCardioOnly={resolvedSchedule.isCardioOnly}
            cardioDistanceKm={resolvedSchedule.cardioPlan?.distanceKm || 5}
            cardioNotes={resolvedSchedule.cardioPlan?.instructions}
            isCombined={Boolean(resolvedSchedule.isCombined)}
            combinedCardioDone={combinedCardioDone}
            onFinishCardio={markCombinedCardioDone}
            onCompleteSpecialDay={() => {
              if (resolvedSchedule.isRestDay) {
                recordCompletedDay({ caloriesBurned: 80, durationMinutes: 20 });
              } else {
                recordCompletedDay({
                  caloriesBurned: 380,
                  durationMinutes: resolvedSchedule.cardioPlan?.durationMinutes || 45
                });
              }
            }}
            onCustomizeSchedule={() => setCustomizerOpenTrigger((c) => c + 1)}
            nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
            nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
            onStartWorkout={() => {
              setIsWorkoutExecutionMode(true);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onChatWithCoach={() => setView("coach")}
            coachDescription="Need a modification, macro advice, or custom guidance for today's workout? Launch your AI coach with your real progress metrics."
          />
        </div>
      </SectionErrorBoundary>
    );
  }

  return (
    <SectionErrorBoundary fallbackTitle="My Daily Plan Engine">
      <div className="max-w-5xl mx-auto px-4 py-4 font-sans transition-all text-left w-full max-w-full overflow-x-hidden bg-[var(--background)] dark:bg-[#050505] text-[var(--text)] dark:text-white space-y-3">
        <GymPageBackdrop tone="obsidian" />

      {/* Dynamic Alerts Banner */}
      {activeNotification && (
        <div id="alert_notification_bar" className="fixed top-24 left-4 right-4 md:left-auto md:right-10 max-w-[calc(100vw-2rem)] md:w-[420px] z-50 p-4 bg-[var(--surface)] dark:bg-[#121216] border-2 border-[#D4AF37] text-[var(--text)] dark:text-white rounded-2xl shadow-2xl flex gap-3 items-start">
          <Bell className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
          <div className="text-xs">
            <span className="font-mono text-[#D4AF37] uppercase font-black tracking-widest block mb-1">
              AI SMART ALERT: {notificationType}
            </span>
            <p className="font-bold leading-normal text-neutral-200">
              {activeNotification}
            </p>
          </div>
        </div>
      )}

      {/* Greeting Header */}
      <div id="plan_header_block" className="bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-[20px] font-bold text-[var(--text)] dark:text-white tracking-tight truncate">
              My Daily Plan
            </h1>
            <CloudSyncStatusBadge compact />
          </div>
          <p className="text-xs text-[var(--text-muted)] dark:text-[#A3A3A3] mt-1 truncate">
            {activeProgramMeta.name} &bull; {resolvedSchedule.weekdayLabel} ({resolvedSchedule.dateKey})
          </p>
        </div>

        <div className="flex flex-wrap gap-2 items-center">
          <button
            type="button"
            onClick={() => scrollToGifPlayer("daily-plan-gif-player")}
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#C62828] font-mono text-[10px] font-black text-white flex items-center gap-1.5 transition-all cursor-pointer shadow-lg"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            START GIF WORKOUT
          </button>

          <button
            onClick={() => triggerGoalNotification("Morning Motivation")}
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#121216] border border-[var(--border)] dark:border-neutral-800 hover:border-neutral-600 font-mono text-[10px] font-bold text-neutral-200 flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5 text-[#D4AF37]" />
            TEST MORNING ALARM
          </button>

          <button
            onClick={() => fetchDailyPlan()}
            disabled={loading}
            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[var(--surface)] dark:bg-[#18181D] hover:bg-neutral-800 border border-[var(--border)] dark:border-neutral-700 font-mono text-[10px] font-black text-[var(--text)] dark:text-white flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            REFRESH AI PLAN
          </button>
        </div>
      </div>

      {/* Member Personalized Training Week Customizer */}
      <div className="mb-6">
        <MemberScheduleCustomizer
          programName={activeProgramMeta.name}
          weeklySchedule={memberState.weeklySchedule}
          enrollment={memberState.enrollment}
          saving={savingPreferences}
          externalOpenTrigger={customizerOpenTrigger}
          onSavePreferences={saveWeeklySchedulePreferences}
        />
      </div>

      {/* BENTO GRID LAYOUT */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* LEFT COLUMN: THE MASTER PLAN & WORKOUT SESSION */}
        <div className="lg:col-span-2 space-y-6">
          {/* TODAY'S PLAN TIMELINE ROUTINE */}
          <div id="todays_plan_card" className="bg-[var(--surface)] dark:bg-[#121216] border border-[var(--border)] dark:border-neutral-800 rounded-2xl p-6 relative overflow-hidden transition-all shadow-xl">
            
            {loading ? (
              <div className="min-h-[400px] flex flex-col justify-center items-center">
                <div className="w-10 h-10 border-4 border-[#E53935] border-t-transparent rounded-full animate-spin mb-3" />
                <span className="text-xs font-bold text-[#666666] dark:text-neutral-400 animate-pulse uppercase tracking-wider font-mono">
                  Formulating personalized circadian plan...
                </span>
              </div>
            ) : error ? (
              <div className="min-h-[260px] flex flex-col justify-center items-center text-center px-6 py-10 gap-4">
                <div className="w-12 h-12 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center">
                  <AlertCircle className="w-6 h-6 text-[#E53935]" />
                </div>
                <div className="space-y-1.5 max-w-md">
                  <h2 className="text-sm font-black uppercase tracking-wider text-[#171717] dark:text-white">
                    AI Daily Plan Unavailable
                  </h2>
                  <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed">
                    {error}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fetchDailyPlan()}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry AI Plan
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap justify-between items-center gap-2 mb-6">
                  <div className="flex items-center gap-2">
                    <Clock className="w-5 h-5 text-[#9A7B1C] dark:text-[#D4AF37]" />
                    <h2 className="text-base font-black text-[#171717] dark:text-white uppercase tracking-tight">
                      Today's Circular Schedule
                    </h2>
                  </div>
                  <span className="text-[10px] bg-[#F7F7F7] dark:bg-[#18181D] text-[#9A7B1C] dark:text-[#F4D06F] font-mono font-bold px-2.5 py-1 rounded-full border border-[#D4AF37]/30">
                    {method || "Adaptive Baseline Engine"}
                  </span>
                </div>

                <div className="space-y-4 relative before:absolute before:left-3.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-[#E5E5E5] dark:before:bg-neutral-800">
                  
                  {/* Wake up */}
                  <div className="flex gap-4 relative">
                    <div className="w-7.5 h-7.5 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4AF37]/40 flex items-center justify-center shrink-0 z-10">
                      <Clock className="w-3.5 h-3.5 text-[#9A7B1C] dark:text-[#D4AF37]" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black font-mono text-[#666666] dark:text-neutral-400">
                          {plan?.wakeUpTime || "06:00 AM"}
                        </span>
                        <strong className="text-xs font-bold text-[#171717] dark:text-white">Wake Up &amp; Reset</strong>
                      </div>
                      <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1">{plan?.morningRoutine || "Hydrate, perform 5 minutes dynamic joint activation stretching."}</p>
                    </div>
                  </div>

                  {/* Breakfast */}
                  <div className="flex gap-4 relative">
                    <div className="w-7.5 h-7.5 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-emerald-500/40 flex items-center justify-center shrink-0 z-10">
                      <Coffee className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black font-mono text-[#666666] dark:text-neutral-400">BREAKFAST</span>
                        <strong className="text-xs font-bold text-[#171717] dark:text-white">Fulfilling Nutritional Intake</strong>
                      </div>
                      <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1 italic font-medium">
                        "{plan?.breakfastRecommendation || "High-protein egg white scramble & whole grains."}"
                      </p>
                    </div>
                  </div>

                  {/* Hydration */}
                  <div className="flex gap-4 relative">
                    <div className="w-7.5 h-7.5 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-sky-500/40 flex items-center justify-center shrink-0 z-10">
                      <Droplet className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black font-mono text-[#666666] dark:text-neutral-400">HYDRATION</span>
                        <strong className="text-xs font-bold text-[#171717] dark:text-white">Fluid Balance Reminders</strong>
                      </div>
                      <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1">{plan?.waterIntakeSchedule || "Drink 500ml upon arising, 1L during activity."}</p>
                    </div>
                  </div>

                  {/* Workout */}
                  <div className="flex gap-4 relative">
                    <div className="w-7.5 h-7.5 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E53935]/50 flex items-center justify-center shrink-0 z-10">
                      <Dumbbell className="w-3.5 h-3.5 text-[#E53935]" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black font-mono text-[#666666] dark:text-neutral-400">
                          {resolvedSchedule.activityType}
                        </span>
                        <strong className="text-xs font-bold text-[#171717] dark:text-white">Physical Drill Focus</strong>
                      </div>
                      <p className="text-xs mt-1 font-semibold text-[#E53935] dark:text-[#FF8A80]">
                        {resolvedSchedule.title}
                      </p>
                    </div>
                  </div>

                  {/* Lunch */}
                  <div className="flex gap-4 relative">
                    <div className="w-7.5 h-7.5 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-emerald-500/40 flex items-center justify-center shrink-0 z-10">
                      <Utensils className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black font-mono text-[#666666] dark:text-neutral-400">LUNCH</span>
                        <strong className="text-xs font-bold text-[#171717] dark:text-white">Anabolic Energy Midpoint</strong>
                      </div>
                      <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1 italic">
                        "{plan?.lunchRecommendation || "Oven roasted chicken breast with brown rice & spinach."}"
                      </p>
                    </div>
                  </div>

                  {/* Snack */}
                  <div className="flex gap-4 relative">
                    <div className="w-7.5 h-7.5 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4AF37]/40 flex items-center justify-center shrink-0 z-10">
                      <Coffee className="w-3.5 h-3.5 text-[#9A7B1C] dark:text-[#D4AF37]" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black font-mono text-[#666666] dark:text-neutral-400">MID-DAY SNACK</span>
                        <strong className="text-xs font-bold text-[#171717] dark:text-white">Metabolism Replenishment</strong>
                      </div>
                      <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1">
                        "{plan?.snackRecommendation || "High-protein Greek yogurt blended with berries."}"
                      </p>
                    </div>
                  </div>

                  {/* Dinner */}
                  <div className="flex gap-4 relative">
                    <div className="w-7.5 h-7.5 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-emerald-500/40 flex items-center justify-center shrink-0 z-10">
                      <Utensils className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black font-mono text-[#666666] dark:text-neutral-400">DINNER</span>
                        <strong className="text-xs font-bold text-[#171717] dark:text-white">Nighttime Re-synthesis Food</strong>
                      </div>
                      <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1 italic">
                        "{plan?.dinnerRecommendation || "Flaked white fish with baked yam wedges and avocado."}"
                      </p>
                    </div>
                  </div>

                  {/* Evening Routine */}
                  <div className="flex gap-4 relative">
                    <div className="w-7.5 h-7.5 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-700 flex items-center justify-center shrink-0 z-10">
                      <Moon className="w-3.5 h-3.5 text-[#666666] dark:text-neutral-400" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black font-mono text-[#666666] dark:text-neutral-400">WINDDOWN</span>
                        <strong className="text-xs font-bold text-[#171717] dark:text-white">Parasympathetic Activation</strong>
                      </div>
                      <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1">{plan?.eveningRoutine || "Dim artificial lights, cease screen exposure."}</p>
                    </div>
                  </div>

                  {/* Sleep */}
                  <div className="flex gap-4 relative">
                    <div className="w-7.5 h-7.5 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] border border-indigo-500/40 flex items-center justify-center shrink-0 z-10">
                      <Moon className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black font-mono text-[#666666] dark:text-neutral-400">
                          {plan?.bedTime || "10:00 PM"}
                        </span>
                        <strong className="text-xs font-bold text-[#171717] dark:text-white">Sleep Activation &amp; Healing</strong>
                      </div>
                      <p className="text-xs text-[#E53935] dark:text-[#FF8A80] font-bold mt-1">
                        Sleep reminder: {plan?.sleepReminder || "Sleep at least 8 hours for maximum muscle cell repair cycles."}
                      </p>
                    </div>
                  </div>

                </div>
              </>
            )}
          </div>

          {/* WORKOUT / REST / CARDIO / UNASSIGNED SESSION SECTION */}
          <div id="exercise_list_card" className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-3 sm:p-6 transition-all shadow-xl">
            <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
              <div className="flex items-center gap-2">
                <Dumbbell className="w-5 h-5 text-[#E53935]" />
                <div>
                  <h2 className="text-base font-black text-[#171717] dark:text-white uppercase tracking-tight">
                    Day {resolvedSchedule.dayNumber}: {resolvedSchedule.title}
                  </h2>
                  <p className="text-[10px] font-mono text-[#666666] dark:text-neutral-400 uppercase tracking-wider">
                    {resolvedSchedule.weekdayLabel} &bull; {resolvedSchedule.activityType}
                    {isDayCompleted ? " • COMPLETED ✓" : ""}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-bold text-[#666666] dark:text-neutral-400 font-mono block">EST. TIME</span>
                <span className="text-xs font-black text-[#9A7B1C] dark:text-[#D4AF37] font-mono">{plan?.workoutDurationMinutes || "45"} MINS</span>
              </div>
            </div>

            {cooldownState.isWaiting ? (
              <div className="mt-2 mb-4">
                <ProgramCooldownWaitingScreen
                  programId="daily_plan"
                  programName={activeProgramMeta.name}
                  completedDay={cooldownState.completedDay}
                  nextDay={cooldownState.nextDay}
                  nextUnlockAt={cooldownState.nextUnlockAt}
                  onReviewTodayWorkout={() => {}}
                  onUnlocked={handleBypassDailyCooldown}
                />
              </div>
            ) : resolvedSchedule.isUnassigned ? (
              <UnassignedDayCard
                programName={activeProgramMeta.name}
                dayNumber={resolvedSchedule.dayNumber}
                totalDays={activeProgramMeta.totalDays}
                weekdayLabel={resolvedSchedule.weekdayLabel}
                dateKey={resolvedSchedule.dateKey}
                nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
                nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
                onCustomizeSchedule={() => setCustomizerOpenTrigger((c) => c + 1)}
              />
            ) : resolvedSchedule.isRestDay ? (
              <RestDayCard
                programId={resolvedSchedule.programId}
                programName={activeProgramMeta.name}
                dayNumber={resolvedSchedule.dayNumber}
                totalDays={activeProgramMeta.totalDays}
                isCompleted={isDayCompleted}
                weekdayLabel={resolvedSchedule.weekdayLabel}
                dateKey={resolvedSchedule.dateKey}
                restNotes={resolvedSchedule.restNotes}
                nextTrainingWeekdayLabel={resolvedSchedule.nextTrainingWeekdayLabel}
                nextTrainingDateKey={resolvedSchedule.nextTrainingDateKey}
                onComplete={() => {
                  recordCompletedDay({ caloriesBurned: 80, durationMinutes: 20 });
                }}
              />
            ) : resolvedSchedule.isCardioOnly ? (
              <CardioDayCard
                programId={resolvedSchedule.programId}
                programName={activeProgramMeta.name}
                dayNumber={resolvedSchedule.dayNumber}
                totalDays={activeProgramMeta.totalDays}
                isCompleted={isDayCompleted}
                notes={resolvedSchedule.cardioPlan?.instructions}
                onComplete={() => {
                  recordCompletedDay({
                    caloriesBurned: 380,
                    durationMinutes: resolvedSchedule.cardioPlan?.durationMinutes || 45
                  });
                }}
              />
            ) : (
              <>
                {/* Health restrictions note */}
                {user?.healthRestrictions && user.healthRestrictions !== "None" && (
                  <div className="p-3 bg-[#E53935]/10 border border-[#E53935]/30 rounded-xl mb-4 flex gap-2 items-start">
                    <ShieldAlert className="w-4 h-4 text-[#E53935] shrink-0 mt-0.5" />
                    <div className="text-[11px] text-[#333333] dark:text-neutral-200">
                      <span className="font-extrabold text-[#E53935] dark:text-[#FF8A80] block">Health restrictions adaptation:</span>
                      {plan?.injuryRestoration || `Bypassing biomechanical stresses that trigger your ${user?.healthRestrictions || "health condition"}. Monitor strain levels carefully.`}
                    </div>
                  </div>
                )}

                {resolvedSchedule.workoutExercises.length > 0 ? (
                  isWorkoutExecutionMode ? (
                  <div id="daily-plan-gif-player" className="mb-6 scroll-mt-20">
                    <SequentialWorkoutPlayer
                      workoutKey={`daily-plan-${resolvedSchedule.programId}-day-${resolvedSchedule.dayNumber}`}
                      programId={resolvedSchedule.programId}
                      timerCategory="bodybuilding"
                      dayNumber={resolvedSchedule.dayNumber}
                      onBackToChallenge={() => setIsWorkoutExecutionMode(false)}
                      backToChallengeLabel="Back to Daily Plan"
                      phaseLabel={activeProgramMeta.name}
                      dayLabel={`Day ${resolvedSchedule.dayNumber} · ${resolvedSchedule.weekdayLabel}`}
                      workoutFocus={resolvedSchedule.title}
                      nextWorkoutLabel={
                        resolvedSchedule.dayNumber < activeProgramMeta.totalDays
                          ? `Day ${resolvedSchedule.dayNumber + 1} of ${activeProgramMeta.totalDays} · ${activeProgramMeta.shortName}`
                          : undefined
                      }
                      estimatedDuration={plan?.workoutDurationMinutes ? `${plan.workoutDurationMinutes} min` : "45 min"}
                      workoutTitle={`Day ${resolvedSchedule.dayNumber}: ${resolvedSchedule.title}`}
                      subtitle={resolvedSchedule.weekdayLabel}
                      exercises={resolvedSchedule.workoutExercises.map((ex, index) => {
                        const exId = String(ex.id || ex.exerciseId || `ex_${index}`);
                        const exName = ex.exerciseName || ex.name;
                        return {
                          id: exId,
                          rawIndex: index,
                          name: exName,
                          mediaUrl: ex.mediaUrl || ex.gifUrl,
                          muscleGroups: ex.muscleGroups,
                          sets: ex.sets ? `${ex.sets} Sets` : undefined,
                          reps: ex.reps,
                          rest: ex.restTime || "60s",
                          instructions: ex.instructions?.[0],
                          formInstructions: resolveExerciseFormInstructions(ex as any, exercises)
                        };
                      })}
                      onCompleteWorkout={(meta) => {
                        if (meta && typeof meta.exercisesCompleted === "number" && meta.exercisesCompleted <= 0) {
                          return;
                        }
                        setIsWorkoutExecutionMode(false);
                        handleFinishDailyWorkout();
                      }}
                      onReturnToSummary={() => {
                        setIsWorkoutExecutionMode(false);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      completeWorkoutLabel={`Finish Day ${resolvedSchedule.dayNumber} Workout`}
                      isWorkoutCompleted={isDayCompleted}
                      dayId={`day_${resolvedSchedule.dayNumber}`}
                      onCardioExerciseCompleted={(item, idx) => {
                        const isChecked =
                          !!completedExercises[item.name] ||
                          completedExerciseIdSet.has(String(item.id));
                        if (!isChecked) {
                          toggleExerciseCheck(String(item.id), item.name, idx);
                        }
                      }}
                      renderHeaderActions={(item, idx) => {
                        const isChecked = !!completedExercises[item.name] || completedExerciseIdSet.has(String(item.id));
                        return (
                          <button
                            type="button"
                            onClick={() => toggleExerciseCheck(String(item.id), item.name, idx)}
                            className={`min-h-[44px] px-3.5 py-2 rounded-xl text-[11px] font-mono font-bold uppercase transition flex items-center justify-center gap-1.5 cursor-pointer touch-manipulation border ${
                              isChecked
                                ? "bg-emerald-600 border-emerald-500 text-white hover:bg-emerald-700"
                                : "bg-[var(--surface)] dark:bg-[#1A1A20] border-[var(--border)] dark:border-neutral-700 text-neutral-100 hover:bg-[#E53935] hover:border-[#E53935] hover:text-white"
                            }`}
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                            <span>{isChecked ? "Done" : "Mark Done"}</span>
                          </button>
                        );
                      }}
                    />
                  </div>
                  ) : resolvedSchedule.isCombined ? (
                    <div className="mb-6">
                      <CardioDayCard
                        programId={resolvedSchedule.programId}
                        programName={activeProgramMeta.name}
                        dayNumber={resolvedSchedule.dayNumber}
                        totalDays={activeProgramMeta.totalDays}
                        mode="combined"
                        cardioDone={combinedCardioDone}
                        onFinishCardio={markCombinedCardioDone}
                        onStartWorkout={() => {
                          setIsWorkoutExecutionMode(true);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        startWorkoutLabel="Start Workout"
                      />
                    </div>
                  ) : (
                    <div className="mb-6 rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--fg-muted)]">
                          Day {resolvedSchedule.dayNumber} · {resolvedSchedule.weekdayLabel}
                        </p>
                        <h4 className="text-base font-black text-[var(--fg)]">
                          {resolvedSchedule.title}
                        </h4>
                        <p className="text-xs text-[var(--fg-muted)]">
                          {resolvedSchedule.workoutExercises.length}{" "}
                          {resolvedSchedule.workoutExercises.length === 1 ? "exercise" : "exercises"} ready in full-screen workout view.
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
                        <span>{isDayCompleted ? "Replay Workout" : "Start Workout"}</span>
                      </button>
                    </div>
                  )
                ) : (
                  <div className="col-span-2 text-center py-10 px-4 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl mb-6">
                    <ShieldAlert className="w-8 h-8 text-[#9A7B1C] dark:text-[#D4AF37] mx-auto mb-2" />
                    <h4 className="text-sm font-bold text-[#171717] dark:text-white">No Approved Movements Scheduled</h4>
                    <p className="text-xs text-[#666666] dark:text-neutral-400 max-w-md mx-auto mt-1">
                      Movement drills must be assigned to this slot before they are displayed. Adjust your schedule in My Training Week if needed.
                    </p>
                  </div>
                )}

                {/* Strict separation: show Cardio block ONLY when activityType === COMBINED */}
                {resolvedSchedule.isCombined && resolvedSchedule.cardioPlan && (
                  <div className="p-4 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-emerald-500/35 text-xs mb-4 flex items-start gap-3">
                    <Footprints className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400 font-black uppercase tracking-widest block mb-1">
                        COMBINED DAY CARDIO BLOCK: {resolvedSchedule.cardioPlan.distance} &bull; {resolvedSchedule.cardioPlan.durationMinutes} MIN
                      </span>
                      <p className="font-semibold text-[#333333] dark:text-neutral-200 leading-relaxed">
                        {resolvedSchedule.cardioPlan.instructions}
                      </p>
                    </div>
                  </div>
                )}

                {/* Workout Finish & 5-Hour Recovery Activation Bar */}
                <div className="mt-6 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-tight text-[#171717] dark:text-white">
                      Day {resolvedSchedule.dayNumber} Routine Progress
                    </h4>
                    <p className="text-[11px] text-[#666666] dark:text-neutral-400">
                      {resolvedSchedule.workoutExercises.filter((ex, idx) => {
                        const exId = String(ex.id || ex.exerciseId || `ex_${idx}`);
                        return !!completedExercises[ex.exerciseName || ex.name] || completedExerciseIdSet.has(exId);
                      }).length} of {resolvedSchedule.workoutExercises.length} drills completed.
                    </p>
                  </div>

                  <button
                    onClick={handleFinishDailyWorkout}
                    disabled={resolvedSchedule.workoutExercises.length === 0 || isDayCompleted}
                    className="w-full sm:w-auto min-h-[44px] px-6 py-3 rounded-xl bg-[#E53935] hover:bg-[#C62828] disabled:opacity-50 disabled:cursor-not-allowed text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-red-600/20 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>
                      {isDayCompleted
                        ? `Day ${resolvedSchedule.dayNumber} Saved to Cloud ✓`
                        : `Complete Day ${resolvedSchedule.dayNumber} & Start Recovery`}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>

          {/* DYNAMIC MEAL CALCULATOR & TRACKER */}
          <div id="meal_tracker_card" className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-6 transition-all shadow-xl">
            <div className="flex justify-between items-center mb-6">
              <div className="flex items-center gap-2">
                <Utensils className="w-5 h-5 text-[#9A7B1C] dark:text-[#D4AF37]" />
                <h2 className="text-base font-black text-[#171717] dark:text-white uppercase tracking-tight">
                  Daily Meal Tracker &amp; Log
                </h2>
              </div>
              <span className="text-[10px] font-black font-mono text-[#9A7B1C] dark:text-[#D4AF37]">
                {user?.dietaryPreference || "Standard"} ARCHE-TYPE
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              
              {/* Form log a custom meal */}
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-[#666666] dark:text-neutral-400 mb-3">
                  Log What You Ate Today
                </h3>
                <form onSubmit={handleAddMeal} className="space-y-2.5">
                  <input
                    type="text"
                    required
                    value={mealName}
                    onChange={(e) => setMealName(e.target.value)}
                    className="w-full p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#777777] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                    placeholder="Meal Name e.g. Oatmeal Swallow & Fish"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      value={mealCals}
                      onChange={(e) => setMealCals(e.target.value)}
                      className="p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#777777] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                      placeholder="Cals (kcal)"
                    />
                    <input
                      type="number"
                      value={mealProt}
                      onChange={(e) => setMealProt(e.target.value)}
                      className="p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#777777] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                      placeholder="Protein (g)"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      value={mealCarbs}
                      onChange={(e) => setMealCarbs(e.target.value)}
                      className="p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#777777] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                      placeholder="Carbs (g)"
                    />
                    <input
                      type="number"
                      value={mealFat}
                      onChange={(e) => setMealFat(e.target.value)}
                      className="p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#777777] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                      placeholder="Fat (g)"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full min-h-[44px] py-2.5 bg-[#E53935] hover:bg-[#C62828] text-white font-mono font-black text-[10px] uppercase rounded-xl tracking-widest transition-all shadow cursor-pointer"
                  >
                    ADD MEAL TO LOGS
                  </button>
                </form>
              </div>

              {/* Logged meals list */}
              <div className="flex flex-col">
                <h3 className="text-xs font-black uppercase tracking-wider text-[#666666] dark:text-neutral-400 mb-3 block">
                  Logged Food List ({loggedMeals.length})
                </h3>
                <div className="flex-1 max-h-[175px] overflow-y-auto pr-1 space-y-1.5 border border-[#E5E5E5] dark:border-neutral-800 rounded-xl p-2.5 bg-[#F7F7F7] dark:bg-[#0B0B0F]">
                  {loggedMeals.length === 0 ? (
                    <div className="text-center py-10 text-[10px] text-[#777777] dark:text-neutral-500 font-mono">
                      No foods logged yet. Fill out the form above.
                    </div>
                  ) : (
                    loggedMeals.map(m => (
                      <div key={m.id} className="flex justify-between items-center p-2 rounded-lg bg-white dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
                        <div className="max-w-[70%] text-left">
                          <span className="text-xs font-bold text-[#171717] dark:text-white block truncate">
                            {m.name}
                          </span>
                          <span className="text-[9px] font-mono text-[#666666] dark:text-neutral-400">
                            {m.calories} kcal &bull; P: {m.protein}g F: {m.fat}g
                          </span>
                        </div>
                        <button
                          onClick={() => handleRemoveMeal(m.id, m.calories)}
                          className="p-1 hover:text-[#E53935] text-[#777777] dark:text-neutral-500 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

            </div>
          </div>

        </div>

        {/* RIGHT COLUMN: CORE METRICS TRACKING, ADHERENCE ENGINE, PREMIUM STATS */}
        <div className="space-y-6">

          {/* DYNAMIC NUTRITION TARGETS AND METABOLIC BALANCES */}
          <div id="nutrition_balances_card" className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-6 transition-all shadow-xl text-left">
            <h2 className="text-base font-black text-[#171717] dark:text-white uppercase tracking-tight mb-4 flex items-center gap-2">
              <Activity className="w-5 h-5 text-[#E53935]" /> Target Calorie Balance
            </h2>

            <div className="relative p-6 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl mb-6 text-center">
              <span className="text-[10px] font-black font-mono text-[#666666] dark:text-neutral-400 uppercase tracking-widest block mb-1">
                CALORIES ALLOWED TODAY
              </span>
              <div className="text-4xl font-mono font-black text-[#171717] dark:text-white tabular-nums">
                {loggedCalories} <span className="text-xs text-[#666666] dark:text-neutral-400">/ {plan?.dailyCalories || "2200"}</span>
              </div>
              <p className="text-[10px] text-[#9A7B1C] dark:text-[#D4AF37] font-bold mt-2">
                Goal calibration is: <span className="uppercase">{user?.fitnessGoals || "Body Recomposition"}</span>
              </p>
              
              {/* Simple progress metric */}
              <div className="w-full h-1.5 bg-[#E5E5E5] dark:bg-neutral-800 rounded-full mt-4 overflow-hidden">
                <div 
                  className="h-full bg-[#E53935] transition-all duration-300"
                  style={{ width: `${Math.min(100, (loggedCalories / (plan?.dailyCalories || 2200)) * 100)}%` }}
                />
              </div>
            </div>

            {/* Macros Subdivision grid */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-2.5 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                <span className="text-[9px] font-black text-[#666666] dark:text-neutral-400 block font-mono">PROTEIN GOAL</span>
                <span className="text-sm font-mono font-black text-[#171717] dark:text-white">
                  {currentMacros.protein}g / {plan?.proteinTarget || "150"}g
                </span>
              </div>
              <div className="p-2.5 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                <span className="text-[9px] font-black text-[#666666] dark:text-neutral-400 block font-mono">CARBOHYDRATE GOAL</span>
                <span className="text-sm font-mono font-black text-[#171717] dark:text-white">
                  {currentMacros.carbs}g / {plan?.carbohydrateTarget || "220"}g
                </span>
              </div>
              <div className="p-2.5 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                <span className="text-[9px] font-black text-[#666666] dark:text-neutral-400 block font-mono">FAT GOAL</span>
                <span className="text-sm font-mono font-black text-[#171717] dark:text-white">
                  {currentMacros.fat}g / {plan?.fatTarget || "65"}g
                </span>
              </div>
              <div className="p-2.5 bg-[#F7F7F7] dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800">
                <span className="text-[9px] font-black text-[#666666] dark:text-neutral-400 block font-mono">FIBER TARGET</span>
                <span className="text-sm font-mono font-black text-[#171717] dark:text-white">
                  {plan?.fiberTarget || "25"}g
                </span>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 text-xs text-[#666666] dark:text-neutral-400 space-y-2">
              <div className="flex justify-between gap-2 text-[11px]">
                <span className="font-mono shrink-0">FRUITS:</span>
                <strong className="text-[#171717] dark:text-white text-right">{plan?.recommendedFruits?.join(", ") || "Apples, Papaya"}</strong>
              </div>
              <div className="flex justify-between gap-2 text-[11px]">
                <span className="font-mono shrink-0">VEGGIES:</span>
                <strong className="text-[#171717] dark:text-white text-right">{plan?.recommendedVegetables?.join(", ") || "Broccoli, Spinach"}</strong>
              </div>
            </div>
          </div>

          {/* DYNAMIC REGENERATION DECISION ENGINE & ACTIVE FEEDBACK */}
          <div id="dynamic_regeneration_card" className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-6 transition-all shadow-xl text-left">
            <h2 className="text-base font-black text-[#171717] dark:text-white uppercase tracking-tight mb-2 flex items-center gap-2">
              <RefreshCw className="w-5 h-5 text-[#9A7B1C] dark:text-[#D4AF37]" /> Adaptive Regeneration
            </h2>
            <p className="text-[11px] text-[#666666] dark:text-neutral-400 mb-4 leading-normal">
              If things are too difficult today, or if you logged massive completions, trigger an immediate AI adaptation.
            </p>

            <div className="space-y-2 text-xs">
              <button
                onClick={() => executeAdherenceRegeneration("Easier Alternative")}
                className="w-full text-left p-3 rounded-xl border border-[#D4AF37]/30 hover:border-[#D4AF37] bg-[#D4AF37]/10 text-[#9A7B1C] dark:text-[#F4D06F] transition-all flex justify-between items-center cursor-pointer"
              >
                <div>
                  <span className="font-extrabold block uppercase tracking-wide font-mono text-[10px]">
                    I'm Missing Goals
                  </span>
                  <span className="text-[10px] text-[#444444] dark:text-neutral-300">Provide easier alternatives &amp; reduce workload.</span>
                </div>
                <ArrowUpRight className="w-4 h-4 text-[#9A7B1C] dark:text-[#D4AF37] shrink-0 rotate-90" />
              </button>

              <button
                onClick={() => executeAdherenceRegeneration("Intensify Training")}
                className="w-full text-left p-3 rounded-xl border border-emerald-500/30 hover:border-emerald-400 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 transition-all flex justify-between items-center cursor-pointer"
              >
                <div>
                  <span className="font-extrabold block uppercase tracking-wide font-mono text-[10px]">
                    Progressing Fast
                  </span>
                  <span className="text-[10px] text-[#444444] dark:text-neutral-300">Increase training load &amp; nutritional targets.</span>
                </div>
                <ArrowUpRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              </button>
            </div>
          </div>

          {/* LOG BODY WEIGHT WEIGHT LOG ATOM */}
          <div id="body_weight_logs_card" className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-6 transition-all shadow-xl text-left">
            <h2 className="text-base font-black text-[#171717] dark:text-white uppercase tracking-tight mb-2 flex items-center gap-2">
              <Scale className="w-5 h-5 text-[#9A7B1C] dark:text-[#D4AF37]" /> Biometrics Progress
            </h2>
            <p className="text-[11px] text-[#666666] dark:text-neutral-400 mb-4 leading-normal">
              Report your bodyweight metrics today to track weight progress and update structural coefficients.
            </p>

            <form onSubmit={handleWeightSubmit} className="flex gap-2">
              <input
                type="number"
                step="0.1"
                required
                value={newWeight}
                onChange={(e) => setNewWeight(e.target.value)}
                className="flex-1 p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#0B0B0F] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#777777] dark:placeholder-neutral-500 font-mono focus:outline-none focus:border-[#E53935]"
                placeholder="Weight today (KG) (e.g. 78.5)"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 bg-[#E53935] hover:bg-[#C62828] text-white font-mono font-black text-[10px] uppercase rounded-xl tracking-widest transition-all shadow cursor-pointer"
              >
                LOG WEIGHT
              </button>
            </form>
          </div>

          {/* GUIDANCE HUB: HOW TO USE THE HUB */}
          <div id="premium_guidance_card" className="bg-white dark:bg-[#121216] text-[#171717] dark:text-neutral-100 rounded-3xl p-6 transition-all relative overflow-hidden text-left border border-[#E5E5E5] dark:border-neutral-800">
            <div className="absolute -top-16 -right-16 w-32 h-32 bg-[#D4AF37]/10 rounded-full blur-2xl pointer-events-none" />

            <div className="flex items-center gap-2 mb-3">
              <Award className="w-5 h-5 text-[#9A7B1C] dark:text-[#D4AF37]" />
              <h3 className="text-xs font-black uppercase tracking-widest text-[#9A7B1C] dark:text-[#D4AF37] font-mono">
                Alex's Premium Insights
              </h3>
            </div>

            <p className="text-[11px] text-[#555555] dark:text-neutral-300 leading-normal mb-4">
              Welcome to the premium hub! Here are high-fidelity capabilities designed exclusively for you:
            </p>

            <div className="space-y-3.5 text-xs text-[#444444] dark:text-neutral-200">
              <div className="flex gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0 mt-2" />
                <p className="text-[11px] leading-snug">
                  <span className="font-extrabold text-[#171717] dark:text-white block">520+ Exercise Database</span>
                  Access video-guided movement tutorials on the main library segment with absolute target sets.
                </p>
              </div>

              <div className="flex gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-[#E53935] shrink-0 mt-2" />
                <p className="text-[11px] leading-snug">
                  <span className="font-extrabold text-[#171717] dark:text-white block">Dynamic AI Regeneration Daily</span>
                  Utilize feedback triggers to automatically loosen or tighten calories parameters and target protocols.
                </p>
              </div>
            </div>
          </div>

        </div>

      </div>

    </div>
    </SectionErrorBoundary>
  );
}
