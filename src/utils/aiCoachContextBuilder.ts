import type {
  ActivityLog,
  ProgramProgressItem,
  UserProfile,
  VitalsLog,
  WeightGoalLog,
} from "../types";
import {
  getCoreProgramCatalogEntry,
  normalizeProgramCatalogKey,
  type ProgramCatalogEntry,
} from "../constants/programCatalog";
import { resolvePrimaryActiveProgram } from "./trainingRecommendationEngine";
import type { DailyCheckInSnapshot } from "./bodyNeedsEngine";
import {
  addDaysToLocalDateKey,
  extractLocalDateKey,
  getLocalDateKey,
  getNowTimeContext,
  resolveUserTimeZone,
} from "./timezone";
import {
  formatLifestyleHabitsSummary,
  hasAnyLifestyleHabitsData,
  normalizeLifestyleHabits,
  type LifestyleHabits,
} from "../constants/lifestyleHabits";

export interface NutritionEntryLite {
  id?: string;
  type: string;
  date?: string;
  mealName?: string;
  mealSlot?: string;
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  waterMl?: number;
}

export interface CardioLogLite {
  id?: string;
  type?: string;
  durationMinutes?: number;
  distanceKm?: number;
  caloriesBurned?: number;
  date?: string;
}

export interface CoachWorkoutTweakWidget {
  title?: string;
  badge?: string;
  replaceExercise: string;
  withExercise: string;
  prescription: string;
  cue?: string;
}

export interface CoachMealCardWidget {
  dishName: string;
  subtitle?: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  mealSlot?: "Breakfast" | "Lunch" | "Dinner" | "Snack";
}

export interface CoachProgramDayWidget {
  day: string;
  focus: string;
  exercises: Array<{
    name: string;
    sets: number;
    reps: string;
  }>;
}

export interface CoachProgramCardWidget {
  title: string;
  goal: string;
  level: string;
  daysPerWeek: number;
  durationWeeks: number;
  why?: string;
  days: CoachProgramDayWidget[];
}

export interface AiCoachUserContextSnapshot {
  // 1. User profile
  profile: {
    displayName: string;
    initials: string;
    age: number | null;
    gender: string | null;
    weightKg: number | null;
    heightCm: number | null;
    targetWeightKg: number | null;
    country: string | null;
    currency: string | null;
    foodBudget: string | null;
    workoutTrack: string | null;
  };
  // 2. Onboarding answers
  onboarding: {
    completed: boolean;
    trainingLocation: "Home" | "Gym" | null;
    equipment: string[];
    noEquipment: boolean;
    daysPerWeek: number | null;
    sessionLength: string | null;
    preferredTime: string | null;
    targetZones: string[];
    healthRestrictions: string | null;
    dietaryPreference: string | null;
    foodAllergies: string | null;
    foodDislikes: string | null;
    cravings: string[];
    lifestyleHabits?: LifestyleHabits | null;
  };
  // 3. Fitness goals
  fitnessGoals: {
    primaryGoal: string | null;
    goalPace: string | null;
    targetWeightKg: number | null;
  };
  // 4. Training experience
  trainingExperience: {
    workoutExperience: string | null;
    fitnessLevel: string | null;
    activityLevel: string | null;
  };
  // 5. Selected active program
  activeProgram: {
    programId: string;
    programTitle: string;
    category: string;
    duration: string;
    currentDay: number;
    currentWeek: number | null;
    progressPercent: number;
    lastStoppedWorkoutName: string | null;
    totalWorkouts: number;
    completedWorkoutsCount: number;
    nextViewName: string;
  } | null;
  // 6. Workout history
  workoutHistory: {
    totalLoggedSetsOrExercises: number;
    recentExercisesLast7Days: number;
    recentExerciseNames: string[];
    cardioSessionsCount: number;
    cardioMinutesTotal: number;
  };
  // 7. Completed training sessions
  completedSessions: {
    totalCompletedProgramDays: number;
    enrolledProgramsCount: number;
    currentStreakDays: number;
  };
  // 8. Progress records
  progressRecords: {
    latestWeightKg: number | null;
    weightDeltaKg: number | null;
    latestReadinessPct: number | null;
    latestSleepHours: number | null;
    latestRestingHr: number | null;
    checkInEnergy: string | null;
    checkInSoreness: string | null;
    checkInSleep: string | null;
    checkInMood: string | null;
  };
  // 9. Nutrition information
  nutritionInfo: {
    hasTargets: boolean;
    calorieTarget: number | null;
    proteinTargetG: number | null;
    carbsTargetG: number | null;
    fatTargetG: number | null;
    waterTargetMl: number;
    todayConsumedKcal: number;
    todayRemainingKcal: number | null;
    todayProteinG: number;
    todayCarbsG: number;
    todayFatG: number;
    todayWaterMl: number;
    todayMealsLogged: number;
    todayMealNames: string[];
  };
  // 10. Relevant user preferences
  preferences: {
    timeZone: string | null;
    absWorkoutPreference: string | null;
    cardioPreference: string | null;
    preferredUnits: "kg" | "lb";
    injuryNotes: string[];
  };
}

function getLocalTodayKey(timeZone?: string | null): string {
  return getLocalDateKey(Date.now(), resolveUserTimeZone(timeZone));
}

function computeInitials(name?: string | null): string {
  const clean = String(name || "").trim();
  if (!clean) return "AF";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[parts.length - 1][0] || ""}`.toUpperCase();
}

function computeStreakDaysFromLogs(
  activityLogs: ActivityLog[],
  cardioLogs: CardioLogLite[],
  timeZone?: string | null
): number {
  const tz = resolveUserTimeZone(timeZone);
  const activeDates = new Set<string>();
  for (const log of activityLogs || []) {
    const dk = extractLocalDateKey(log?.date, tz);
    if (dk) activeDates.add(dk);
  }
  for (const c of cardioLogs || []) {
    const dk = extractLocalDateKey(c?.date, tz);
    if (dk) activeDates.add(dk);
  }
  if (activeDates.size === 0) return 0;

  let streak = 0;
  let cursorKey = getLocalTodayKey(tz);
  if (!activeDates.has(cursorKey)) {
    cursorKey = addDaysToLocalDateKey(cursorKey, -1);
  }
  while (activeDates.has(cursorKey)) {
    streak++;
    cursorKey = addDaysToLocalDateKey(cursorKey, -1);
  }
  return streak;
}

export function buildAiCoachUserContext(params: {
  user: UserProfile | null;
  activeProgramId?: string | null;
  programProgress?: Record<string, ProgramProgressItem>;
  activityLogs?: ActivityLog[];
  weightLogs?: WeightGoalLog[];
  vitalsLogs?: VitalsLog[];
  nutritionEntries?: NutritionEntryLite[];
  cardioLogs?: CardioLogLite[];
  checkIn?: DailyCheckInSnapshot | null;
  injuryNotes?: string[];
  catalogPrograms?: ProgramCatalogEntry[];
  todayDateKey?: string;
  preferredUnits?: "kg" | "lb";
}): AiCoachUserContextSnapshot {
  const {
    user,
    activeProgramId,
    programProgress = {},
    activityLogs = [],
    weightLogs = [],
    vitalsLogs = [],
    nutritionEntries = [],
    cardioLogs = [],
    checkIn = null,
    injuryNotes = [],
    catalogPrograms = [],
    preferredUnits = "kg",
  } = params;

  const activeTz = resolveUserTimeZone(user?.timeZone);
  const todayKey = params.todayDateKey || getLocalTodayKey(activeTz);

  // Resolve equipment cleanly
  const eqSet = new Set<string>();
  if (Array.isArray(user?.equipment)) {
    user.equipment.forEach((item) => {
      if (typeof item === "string" && item.trim()) eqSet.add(item.trim());
    });
  }
  if (typeof user?.availableEquipment === "string" && user.availableEquipment.trim()) {
    user.availableEquipment
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((item) => eqSet.add(item));
  }

  // Active program resolution (real progress + catalog lookup)
  const primaryActive = resolvePrimaryActiveProgram(programProgress, activeProgramId);
  let activeProgram: AiCoachUserContextSnapshot["activeProgram"] = null;
  if (primaryActive) {
    const normActive = normalizeProgramCatalogKey(primaryActive.programId);
    const catalogMatch =
      catalogPrograms.find(
        (p) =>
          p.progressKey === primaryActive.programId ||
          p.id === primaryActive.programId ||
          normalizeProgramCatalogKey(p.id) === normActive
      ) || getCoreProgramCatalogEntry(primaryActive.programId);

    const completedCount = Array.isArray(primaryActive.completedWorkoutIds)
      ? primaryActive.completedWorkoutIds.length
      : Number(primaryActive.completedCount || 0) || 0;

    activeProgram = {
      programId: primaryActive.programId,
      programTitle:
        primaryActive.programTitle || catalogMatch?.title || "Active Program",
      category: primaryActive.category || catalogMatch?.category || "Training",
      duration:
        catalogMatch?.duration ||
        `${primaryActive.totalWorkouts || catalogMatch?.totalDays || 30} Days`,
      currentDay: Math.max(1, Number(primaryActive.currentDay) || 1),
      currentWeek:
        typeof primaryActive.currentWeek === "number"
          ? primaryActive.currentWeek
          : null,
      progressPercent: Math.min(
        100,
        Math.max(0, Math.round(Number(primaryActive.progressPercent) || 0))
      ),
      lastStoppedWorkoutName:
        primaryActive.lastStoppedWorkoutName &&
        primaryActive.lastStoppedWorkoutName !== "Start Workout"
          ? primaryActive.lastStoppedWorkoutName
          : null,
      totalWorkouts:
        Number(primaryActive.totalWorkouts) || catalogMatch?.totalDays || 30,
      completedWorkoutsCount: completedCount,
      nextViewName:
        primaryActive.viewName || catalogMatch?.routeView || "challenges",
    };
  }

  // Completed sessions & history
  const progressEntries = Object.values(programProgress || {}).filter(Boolean);
  const enrolledProgramsCount = progressEntries.filter(
    (p) => p.enrolled || p.hasJoined || (p.completedWorkoutIds?.length || 0) > 0
  ).length;
  const totalCompletedProgramDays = progressEntries.reduce(
    (acc, p) =>
      acc +
      (Array.isArray(p.completedWorkoutIds)
        ? p.completedWorkoutIds.length
        : Number(p.completedCount || 0) || 0),
    0
  );

  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recentLogs = (activityLogs || []).filter((l) => {
    const t = Date.parse(l?.date || "");
    return !Number.isNaN(t) && t >= sevenDaysAgoMs;
  });
  const recentNames: string[] = [];
  for (const log of [...(activityLogs || [])].reverse()) {
    if (log?.exerciseName && !recentNames.includes(log.exerciseName)) {
      recentNames.push(log.exerciseName);
    }
    if (recentNames.length >= 6) break;
  }

  const cardioMinutesTotal = (cardioLogs || []).reduce(
    (sum, c) => sum + (Number(c.durationMinutes) || 0),
    0
  );

  // Weight & vitals progress records
  const sortedWeights = [...(weightLogs || [])]
    .filter((w) => typeof w?.weight === "number" && w.weight > 0)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const latestWeightKg =
    sortedWeights.length > 0
      ? sortedWeights[sortedWeights.length - 1].weight
      : typeof user?.weight === "number" && user.weight > 0
        ? user.weight
        : null;
  const weightDeltaKg =
    sortedWeights.length >= 2
      ? Number(
          (
            sortedWeights[sortedWeights.length - 1].weight -
            sortedWeights[0].weight
          ).toFixed(1)
        )
      : null;

  const sortedVitals = [...(vitalsLogs || [])].sort((a, b) =>
    String(a.date || "").localeCompare(String(b.date || ""))
  );
  const latestVital =
    sortedVitals.length > 0 ? sortedVitals[sortedVitals.length - 1] : null;

  const checkInReadinessEstimate = checkIn
    ? Math.max(
        35,
        Math.min(
          100,
          Math.round(
            70 +
              (typeof checkIn.energyLevel === "number" ? (checkIn.energyLevel - 3) * 8 : 0) +
              (typeof checkIn.sleepHours === "number"
                ? checkIn.sleepHours >= 7
                  ? 8
                  : checkIn.sleepHours < 6
                    ? -10
                    : 0
                : 0) +
              (typeof checkIn.sorenessLevel === "number" ? (3 - checkIn.sorenessLevel) * 5 : 0) +
              (typeof checkIn.stressLevel === "number" ? (3 - checkIn.stressLevel) * 3 : 0)
          )
        )
      )
    : null;

  // Nutrition metrics strictly for today
  const todaysNutrition = (nutritionEntries || []).filter((e) => {
    if (!e.date) return true;
    const entryKey = extractLocalDateKey(e.date, activeTz);
    return !entryKey || entryKey === todayKey;
  });
  let todayConsumedKcal = 0;
  let todayProteinG = 0;
  let todayCarbsG = 0;
  let todayFatG = 0;
  let todayWaterMl = 0;
  let todayMealsLogged = 0;
  const todayMealNames: string[] = [];

  for (const entry of todaysNutrition) {
    if (entry.type === "food") {
      todayMealsLogged++;
      todayConsumedKcal += Math.max(0, Math.round(Number(entry.calories) || 0));
      todayProteinG += Math.max(0, Math.round(Number(entry.proteinG) || 0));
      todayCarbsG += Math.max(0, Math.round(Number(entry.carbsG) || 0));
      todayFatG += Math.max(0, Math.round(Number(entry.fatG) || 0));
      if (entry.mealName && todayMealNames.length < 6) {
        todayMealNames.push(entry.mealName);
      }
    } else if (entry.type === "water") {
      todayWaterMl += Math.max(0, Math.round(Number(entry.waterMl) || 0));
    }
  }

  // Fallback to today's synced user.waterIntakeToday if greater than food diary entries
  if (user?.waterLastLogged === todayKey && typeof user.waterIntakeToday === "number") {
    todayWaterMl = Math.max(todayWaterMl, Math.round(user.waterIntakeToday));
  }

  const np = user?.nutritionProfile;
  const hasTargets = Boolean(np && typeof np.calorieTarget === "number" && np.calorieTarget > 0);
  const calorieTarget = hasTargets ? Math.round(np!.calorieTarget) : null;
  const proteinTargetG = hasTargets && np?.proteinTargetG ? Math.round(np.proteinTargetG) : null;
  const carbsTargetG = hasTargets && np?.carbsTargetG ? Math.round(np.carbsTargetG) : null;
  const fatTargetG = hasTargets && np?.fatTargetG ? Math.round(np.fatTargetG) : null;
  const waterTargetMl =
    (np?.waterTargetMl && np.waterTargetMl > 0 ? Math.round(np.waterTargetMl) : null) ||
    (user?.waterGoal && user.waterGoal > 0 ? Math.round(user.waterGoal) : null) ||
    2500;

  const mergedInjuries = Array.from(
    new Set(
      [...(user?.injuries || []), ...(injuryNotes || [])].filter(
        (s) => typeof s === "string" && s.trim().length > 0 && s.toLowerCase() !== "none"
      )
    )
  );

  const displayName = user?.displayName?.trim() || "Athlete";

  return {
    profile: {
      displayName,
      initials: computeInitials(displayName),
      age: typeof user?.age === "number" && user.age > 0 ? user.age : null,
      gender: user?.gender || null,
      weightKg: typeof user?.weight === "number" && user.weight > 0 ? user.weight : null,
      heightCm: typeof user?.height === "number" && user.height > 0 ? user.height : null,
      targetWeightKg:
        typeof user?.targetWeight === "number" && user.targetWeight > 0
          ? user.targetWeight
          : null,
      country: user?.country || user?.countryRegion || null,
      currency: user?.currency || null,
      foodBudget: user?.foodBudget || null,
      workoutTrack:
        user?.workoutTrack || user?.trainingPreferences?.workoutTrack || null,
    },
    onboarding: {
      completed: Boolean(user?.onboardingCompleted || user?.onboarded),
      trainingLocation:
        user?.trainingLocation || user?.trainingPreferences?.trainingLocation || null,
      equipment: Array.from(eqSet),
      noEquipment: Boolean(user?.noEquipment),
      daysPerWeek:
        user?.daysPerWeek ||
        user?.preferredTrainingDays ||
        user?.availableDays ||
        user?.workoutAvailability?.daysPerWeek ||
        null,
      sessionLength:
        user?.sessionLength ||
        user?.workoutAvailability?.sessionLength ||
        user?.trainingPreferences?.sessionLength ||
        null,
      preferredTime:
        user?.preferredTime ||
        user?.workoutAvailability?.preferredTime ||
        user?.trainingPreferences?.preferredTime ||
        null,
      targetZones: user?.targetZones || user?.trainingPreferences?.targetZones || [],
      healthRestrictions: user?.healthRestrictions || null,
      dietaryPreference: user?.dietaryPreference || null,
      foodAllergies: user?.foodAllergies || null,
      foodDislikes: user?.foodDislikes || null,
      cravings: Array.isArray(user?.cravings) ? user!.cravings : [],
      lifestyleHabits: hasAnyLifestyleHabitsData(user?.lifestyleHabits)
        ? normalizeLifestyleHabits(user!.lifestyleHabits)
        : null,
    },
    fitnessGoals: {
      primaryGoal: user?.fitnessGoals || null,
      goalPace: user?.goalPace || null,
      targetWeightKg:
        typeof user?.targetWeight === "number" && user.targetWeight > 0
          ? user.targetWeight
          : null,
    },
    trainingExperience: {
      workoutExperience: user?.workoutExperience || null,
      fitnessLevel: user?.fitnessLevel || null,
      activityLevel: user?.activityLevel || null,
    },
    activeProgram,
    workoutHistory: {
      totalLoggedSetsOrExercises: (activityLogs || []).length,
      recentExercisesLast7Days: recentLogs.length,
      recentExerciseNames: recentNames,
      cardioSessionsCount: (cardioLogs || []).length,
      cardioMinutesTotal,
    },
    completedSessions: {
      totalCompletedProgramDays,
      enrolledProgramsCount,
      currentStreakDays: computeStreakDaysFromLogs(activityLogs, cardioLogs, activeTz),
    },
    progressRecords: {
      latestWeightKg,
      weightDeltaKg,
      latestReadinessPct:
        typeof latestVital?.readinessScore === "number"
          ? Math.round(latestVital.readinessScore)
          : checkInReadinessEstimate,
      latestSleepHours:
        typeof latestVital?.sleepDuration === "number"
          ? latestVital.sleepDuration
          : typeof checkIn?.sleepHours === "number"
            ? checkIn.sleepHours
            : null,
      latestRestingHr:
        typeof latestVital?.restingHeartRate === "number"
          ? latestVital.restingHeartRate
          : null,
      checkInEnergy:
        typeof checkIn?.energyLevel === "number" ? `${checkIn.energyLevel}/5` : null,
      checkInSoreness:
        typeof checkIn?.sorenessLevel === "number" ? `${checkIn.sorenessLevel}/5` : null,
      checkInSleep:
        typeof checkIn?.sleepHours === "number" ? `${checkIn.sleepHours}h` : null,
      checkInMood:
        typeof checkIn?.stressLevel === "number" ? `stress ${checkIn.stressLevel}/5` : null,
    },
    nutritionInfo: {
      hasTargets,
      calorieTarget,
      proteinTargetG,
      carbsTargetG,
      fatTargetG,
      waterTargetMl,
      todayConsumedKcal,
      todayRemainingKcal:
        calorieTarget !== null ? Math.max(0, calorieTarget - todayConsumedKcal) : null,
      todayProteinG,
      todayCarbsG,
      todayFatG,
      todayWaterMl,
      todayMealsLogged,
      todayMealNames,
    },
    preferences: {
      timeZone: activeTz,
      absWorkoutPreference: user?.absWorkoutPreference || null,
      cardioPreference: user?.cardioPreference || null,
      preferredUnits,
      injuryNotes: mergedInjuries,
    },
  };
}

export function formatAiCoachContextSummary(ctx: AiCoachUserContextSnapshot): string {
  const lines: string[] = [];
  const liveClock = getNowTimeContext(ctx.preferences.timeZone);
  lines.push(
    `LIVE LOCAL CLOCK: ${liveClock.localDate} (${liveClock.dayName}) ${liveClock.localTime} [${liveClock.timeOfDayPeriod}, next meal: ${liveClock.suggestedMealSlot}, tz: ${liveClock.timeZone} ${liveClock.utcOffsetLabel}]`
  );

  const profileBits = [
    ctx.profile.displayName ? `Name: ${ctx.profile.displayName}` : "",
    ctx.profile.age ? `Age: ${ctx.profile.age}` : "",
    ctx.profile.gender ? `Gender: ${ctx.profile.gender}` : "",
    ctx.profile.weightKg ? `Weight: ${ctx.profile.weightKg}kg` : "",
    ctx.profile.heightCm ? `Height: ${ctx.profile.heightCm}cm` : "",
    ctx.profile.country ? `Country: ${ctx.profile.country}` : "",
    ctx.profile.foodBudget ? `FoodBudget: ${ctx.profile.foodBudget}` : "",
  ].filter(Boolean);
  if (profileBits.length) lines.push(`PROFILE: ${profileBits.join(" | ")}`);

  const goalBits = [
    ctx.fitnessGoals.primaryGoal ? `Goal: ${ctx.fitnessGoals.primaryGoal}` : "",
    ctx.fitnessGoals.goalPace ? `Pace: ${ctx.fitnessGoals.goalPace}` : "",
    ctx.fitnessGoals.targetWeightKg ? `TargetWeight: ${ctx.fitnessGoals.targetWeightKg}kg` : "",
    ctx.trainingExperience.fitnessLevel || ctx.trainingExperience.workoutExperience
      ? `Level: ${ctx.trainingExperience.fitnessLevel || ctx.trainingExperience.workoutExperience}`
      : "",
    ctx.trainingExperience.activityLevel ? `Activity: ${ctx.trainingExperience.activityLevel}` : "",
  ].filter(Boolean);
  if (goalBits.length) lines.push(`GOALS & EXPERIENCE: ${goalBits.join(" | ")}`);

  const obBits = [
    ctx.onboarding.trainingLocation ? `Location: ${ctx.onboarding.trainingLocation}` : "",
    ctx.onboarding.noEquipment
      ? "Equipment: Bodyweight only (no equipment)"
      : ctx.onboarding.equipment.length > 0
        ? `Equipment: ${ctx.onboarding.equipment.join(", ")}`
        : "",
    ctx.onboarding.daysPerWeek ? `Days/wk: ${ctx.onboarding.daysPerWeek}` : "",
    ctx.onboarding.sessionLength ? `SessionLength: ${ctx.onboarding.sessionLength}` : "",
    ctx.onboarding.preferredTime ? `PreferredTime: ${ctx.onboarding.preferredTime}` : "",
    ctx.onboarding.targetZones.length > 0 ? `FocusZones: ${ctx.onboarding.targetZones.join(", ")}` : "",
    ctx.onboarding.dietaryPreference ? `Diet: ${ctx.onboarding.dietaryPreference}` : "",
    ctx.onboarding.foodAllergies ? `Allergies: ${ctx.onboarding.foodAllergies}` : "",
    ctx.onboarding.foodDislikes ? `Dislikes: ${ctx.onboarding.foodDislikes}` : "",
    ctx.onboarding.cravings.length > 0 ? `Cravings: ${ctx.onboarding.cravings.join(", ")}` : "",
    ctx.onboarding.healthRestrictions ? `HealthNotes: ${ctx.onboarding.healthRestrictions}` : "",
  ].filter(Boolean);
  if (obBits.length) lines.push(`ONBOARDING: ${obBits.join(" | ")}`);

  const lifestyleSummary = formatLifestyleHabitsSummary(ctx.onboarding.lifestyleHabits);
  if (lifestyleSummary) {
    lines.push(`LIFESTYLE & DAILY HABITS: ${lifestyleSummary}`);
  }

  if (ctx.activeProgram) {
    const ap = ctx.activeProgram;
    lines.push(
      `ACTIVE PROGRAM: ${ap.programTitle} (${ap.category}, ${ap.duration}) — Day ${ap.currentDay}${
        ap.currentWeek ? `, Week ${ap.currentWeek}` : ""
      }, ${ap.progressPercent}% complete, ${ap.completedWorkoutsCount} workouts completed${
        ap.lastStoppedWorkoutName ? `, Last/Next: ${ap.lastStoppedWorkoutName}` : ""
      }`
    );
  } else {
    lines.push("ACTIVE PROGRAM: None selected yet.");
  }

  lines.push(
    `TRAINING HISTORY: ${ctx.completedSessions.totalCompletedProgramDays} program days completed across ${ctx.completedSessions.enrolledProgramsCount} program(s), ${ctx.workoutHistory.recentExercisesLast7Days} exercises logged last 7d (total ${ctx.workoutHistory.totalLoggedSetsOrExercises}), ${ctx.workoutHistory.cardioSessionsCount} cardio sessions (${ctx.workoutHistory.cardioMinutesTotal} mins), ${ctx.completedSessions.currentStreakDays}d streak.${
      ctx.workoutHistory.recentExerciseNames.length > 0
        ? ` Recent drills: ${ctx.workoutHistory.recentExerciseNames.join(", ")}.`
        : ""
    }`
  );

  const progBits = [
    ctx.progressRecords.latestWeightKg ? `CurrentWeight: ${ctx.progressRecords.latestWeightKg}kg` : "",
    ctx.progressRecords.weightDeltaKg !== null ? `WeightDelta: ${ctx.progressRecords.weightDeltaKg > 0 ? "+" : ""}${ctx.progressRecords.weightDeltaKg}kg` : "",
    ctx.progressRecords.latestReadinessPct !== null ? `Readiness: ${ctx.progressRecords.latestReadinessPct}%` : "",
    ctx.progressRecords.latestSleepHours !== null ? `Sleep: ${ctx.progressRecords.latestSleepHours}h` : "",
    ctx.progressRecords.checkInEnergy ? `TodayCheckIn: energy=${ctx.progressRecords.checkInEnergy}, soreness=${ctx.progressRecords.checkInSoreness}, sleep=${ctx.progressRecords.checkInSleep}, mood=${ctx.progressRecords.checkInMood}` : "",
  ].filter(Boolean);
  if (progBits.length) lines.push(`PROGRESS & CHECK-IN: ${progBits.join(" | ")}`);

  const n = ctx.nutritionInfo;
  lines.push(
    `TODAY NUTRITION: ${
      n.hasTargets
        ? `Targets ${n.calorieTarget}kcal (${n.proteinTargetG}P/${n.carbsTargetG}C/${n.fatTargetG}F)`
        : "Targets not configured yet"
    }; Consumed today ${n.todayConsumedKcal}kcal (${n.todayProteinG}P/${n.todayCarbsG}C/${n.todayFatG}F) across ${n.todayMealsLogged} meal(s)${
      n.todayMealNames.length ? ` [${n.todayMealNames.join(", ")}]` : ""
    }; Water ${(n.todayWaterMl / 1000).toFixed(2)}L / ${(n.waterTargetMl / 1000).toFixed(2)}L.`
  );

  const prefBits = [
    ctx.preferences.absWorkoutPreference ? `AbsSplit: ${ctx.preferences.absWorkoutPreference}` : "",
    ctx.preferences.cardioPreference ? `CardioPref: ${ctx.preferences.cardioPreference}` : "",
    ctx.preferences.injuryNotes.length > 0 ? `Injuries/Caution: ${ctx.preferences.injuryNotes.join(", ")}` : "",
  ].filter(Boolean);
  if (prefBits.length) lines.push(`PREFERENCES: ${prefBits.join(" | ")}`);

  return lines.join("\n").slice(0, 2200);
}

export function parseCoachStructuredWidgets(rawText: string): {
  cleanText: string;
  workoutTweak: CoachWorkoutTweakWidget | null;
  mealCard: CoachMealCardWidget | null;
  programCard: CoachProgramCardWidget | null;
} {
  let cleanText = String(rawText || "");
  let workoutTweak: CoachWorkoutTweakWidget | null = null;
  let mealCard: CoachMealCardWidget | null = null;
  let programCard: CoachProgramCardWidget | null = null;

  const tweakMatch = cleanText.match(/\[WORKOUT_TWEAK\]([\s\S]*?)\[\/WORKOUT_TWEAK\]/i);
  if (tweakMatch) {
    cleanText = cleanText.replace(tweakMatch[0], "").trim();
    try {
      const parsed = JSON.parse(tweakMatch[1].trim());
      if (parsed && typeof parsed.replaceExercise === "string" && typeof parsed.withExercise === "string") {
        workoutTweak = {
          title: typeof parsed.title === "string" ? parsed.title.slice(0, 60) : "Workout Tweak",
          badge: typeof parsed.badge === "string" ? parsed.badge.slice(0, 40) : "Form-Safe",
          replaceExercise: parsed.replaceExercise.slice(0, 100),
          withExercise: parsed.withExercise.slice(0, 100),
          prescription:
            typeof parsed.prescription === "string"
              ? parsed.prescription.slice(0, 80)
              : "3 sets × 10 reps • Controlled tempo",
          cue: typeof parsed.cue === "string" ? parsed.cue.slice(0, 180) : undefined,
        };
      }
    } catch {
      // Ignore invalid JSON widget safely
    }
  }

  const mealMatch = cleanText.match(/\[MEAL_CARD\]([\s\S]*?)\[\/MEAL_CARD\]/i);
  if (mealMatch) {
    cleanText = cleanText.replace(mealMatch[0], "").trim();
    try {
      const parsed = JSON.parse(mealMatch[1].trim());
      if (parsed && typeof parsed.dishName === "string" && Number.isFinite(Number(parsed.calories))) {
        const slot = String(parsed.mealSlot || "").toLowerCase();
        const normalizedSlot: "Breakfast" | "Lunch" | "Dinner" | "Snack" = slot.includes("break")
          ? "Breakfast"
          : slot.includes("din")
            ? "Dinner"
            : slot.includes("snack")
              ? "Snack"
              : "Lunch";
        mealCard = {
          dishName: parsed.dishName.slice(0, 110),
          subtitle:
            typeof parsed.subtitle === "string"
              ? parsed.subtitle.slice(0, 90)
              : "Coach Recommended Meal",
          calories: Math.max(20, Math.min(2500, Math.round(Number(parsed.calories) || 0))),
          proteinG: Math.max(0, Math.min(250, Math.round(Number(parsed.proteinG) || 0))),
          carbsG: Math.max(0, Math.min(350, Math.round(Number(parsed.carbsG) || 0))),
          fatG: Math.max(0, Math.min(180, Math.round(Number(parsed.fatG) || 0))),
          mealSlot: normalizedSlot,
        };
      }
    } catch {
      // Ignore invalid JSON widget safely
    }
  }

  const programMatch = cleanText.match(/\[PROGRAM_CARD\]([\s\S]*?)\[\/PROGRAM_CARD\]/i);
  if (programMatch) {
    cleanText = cleanText.replace(programMatch[0], "").trim();
    try {
      const parsed = JSON.parse(programMatch[1].trim());
      if (parsed && typeof parsed.title === "string" && Array.isArray(parsed.days) && parsed.days.length > 0) {
        const cleanDays: CoachProgramDayWidget[] = parsed.days
          .slice(0, 7)
          .map((d: any, idx: number) => ({
            day: typeof d?.day === "string" ? d.day.slice(0, 24) : `Day ${idx + 1}`,
            focus: typeof d?.focus === "string" ? d.focus.slice(0, 60) : "Full Body",
            exercises: Array.isArray(d?.exercises)
              ? d.exercises.slice(0, 10).map((ex: any) => ({
                  name: String(ex?.name || "Exercise").slice(0, 80),
                  sets: Math.max(1, Math.min(10, Math.round(Number(ex?.sets) || 3))),
                  reps: String(ex?.reps || "10-12").slice(0, 24),
                }))
              : [],
          }))
          .filter((d: CoachProgramDayWidget) => d.exercises.length > 0);
        if (cleanDays.length > 0) {
          programCard = {
            title: parsed.title.slice(0, 90),
            goal: typeof parsed.goal === "string" ? parsed.goal.slice(0, 60) : "General Fitness",
            level: typeof parsed.level === "string" ? parsed.level.slice(0, 30) : "Intermediate",
            daysPerWeek: Math.max(1, Math.min(7, Math.round(Number(parsed.daysPerWeek) || cleanDays.length))),
            durationWeeks: Math.max(1, Math.min(24, Math.round(Number(parsed.durationWeeks) || 4))),
            why: typeof parsed.why === "string" ? parsed.why.slice(0, 200) : undefined,
            days: cleanDays,
          };
        }
      }
    } catch {
      // Ignore invalid JSON widget safely
    }
  }

  return {
    cleanText,
    workoutTweak,
    mealCard,
    programCard,
  };
}

export function getCoachUserStorageKey(prefix: string, uid: string): string {
  const safeUid = String(uid || "guest").replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${prefix}_${safeUid}`;
}
