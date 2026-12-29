import { Exercise, resolveGenderExerciseMedia } from "../data/exercises";
import { getWorkoutForProgramAndDay, resolveProgramOverridesObject } from "../data/challengeEngineDatabase";
import { ChallengeExerciseItem } from "../types/challengeEngine";
import { buildDynamicDayPlan, PROGRAM_SPLIT_DEFINITIONS } from "../utils/dynamicWorkoutEngine";
import { sanitizeFormInstructions } from "../utils/formInstructions";
import { resolveUserTimeZone } from "../utils/timezone";
import {
  ActivityType,
  MemberEnrollmentDoc,
  MemberWeeklyScheduleDoc,
  normalizeActivityType,
  ProgramScheduleSlotDoc,
  WEEKDAY_ORDER,
  WeekdayKey
} from "./firestoreScheduleSync";

export interface CoreProgramCatalogEntry {
  id: string;
  aliases: string[];
  name: string;
  shortName: string;
  totalDays: number;
  audience: string;
  defaultDaysPerWeek: number;
  supportsTracks?: string[];
}

export const CORE_PROGRAM_CATALOG: CoreProgramCatalogEntry[] = [
  {
    id: "immortal_90",
    aliases: ["immortal_90_day", "90_immortal", "immortal90"],
    name: "Immortal 90-Day Challenge",
    shortName: "Immortal 90",
    totalDays: 90,
    audience: "Men",
    defaultDaysPerWeek: 6
  },
  {
    id: "home_180",
    aliases: ["home_180_challenge", "home_180_men", "home_180_women", "180_home"],
    name: "180-Day Home Workout Challenge",
    shortName: "180 Home Workout",
    totalDays: 180,
    audience: "Men & Women",
    defaultDaysPerWeek: 6,
    supportsTracks: ["men", "women"]
  },
  {
    id: "women_confidence",
    aliases: ["women_confidence_180", "180_women_confidence"],
    name: "Women Confidence Program",
    shortName: "Women Confidence",
    totalDays: 180,
    audience: "Women",
    defaultDaysPerWeek: 6
  },
  {
    id: "belly_fat_shred",
    aliases: ["belly_fat_shred_system", "belly_shred"],
    name: "Belly Fat Shred System",
    shortName: "Belly Fat Shred",
    totalDays: 140,
    audience: "Men & Women",
    defaultDaysPerWeek: 6,
    supportsTracks: ["men", "women"]
  },
  {
    id: "posture_vitality",
    aliases: ["posture_correction", "posture_60"],
    name: "Posture Correction Challenge",
    shortName: "Posture Correction",
    totalDays: 60,
    audience: "Men & Women",
    defaultDaysPerWeek: 5,
    supportsTracks: ["men", "women"]
  },
  {
    id: "hybrid_warrior_180",
    aliases: ["hybrid-warrior-180", "hybrid_warrior", "hybrid_180"],
    name: "Hybrid Warrior 180",
    shortName: "Hybrid Warrior 180",
    totalDays: 180,
    audience: "Men & Women",
    defaultDaysPerWeek: 6
  },
  {
    id: "challenge_slot_6",
    aliases: ["slot_6", "custom_slot_6"],
    name: "Challenge Slot 6",
    shortName: "Challenge Slot 6",
    totalDays: 30,
    audience: "All Levels",
    defaultDaysPerWeek: 5
  },
  {
    id: "lifestyle_academy",
    aliases: ["programs_academy", "academy", "alexfitnesshub_academy"],
    name: "AlexFitnessHub Academy",
    shortName: "Lifestyle Academy",
    totalDays: 90,
    audience: "Men & Women",
    defaultDaysPerWeek: 6,
    supportsTracks: ["men", "women"]
  }
];

export const CORE_PROGRAM_IDS = CORE_PROGRAM_CATALOG.map((p) => p.id);

export const WEEKDAY_LABELS: Record<WeekdayKey, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday"
};

export const WEEKDAY_SHORT_LABELS: Record<WeekdayKey, string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun"
};

export function normalizeCoreProgramId(rawProgramId?: string): string {
  const clean = String(rawProgramId || "immortal_90")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_");
  if (clean === "home_180_women") return "home_180_women";
  for (const entry of CORE_PROGRAM_CATALOG) {
    if (entry.id === clean || entry.aliases.includes(clean)) {
      return entry.id;
    }
  }
  return clean || "immortal_90";
}

export function getBrowserTimeZone(): string {
  return resolveUserTimeZone();
}

/**
 * Formats a Date (or YYYY-MM-DD key) into a timezone-accurate YYYY-MM-DD local date key.
 */
export function toLocalDateKey(input: Date | string = new Date(), timeZone?: string): string {
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const dateObj = input instanceof Date ? input : new Date(input);
  if (isNaN(dateObj.getTime())) {
    return toLocalDateKey(new Date(), timeZone);
  }
  const tz = timeZone || getBrowserTimeZone();
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(dateObj);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {}
  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseDateKeyToUTC(dateKey: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || "").trim());
  if (!match) return new Date();
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  // Anchor at 12:00 UTC so calendar math never slips on DST transitions
  return new Date(Date.UTC(year, month, day, 12, 0, 0, 0));
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const base = parseDateKeyToUTC(dateKey);
  base.setUTCDate(base.getUTCDate() + Math.trunc(deltaDays));
  const y = base.getUTCFullYear();
  const m = String(base.getUTCMonth() + 1).padStart(2, "0");
  const d = String(base.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function daysBetweenLocalDates(startKey: string, targetKey: string): number {
  const startUtc = parseDateKeyToUTC(startKey);
  const targetUtc = parseDateKeyToUTC(targetKey);
  const diffMs = targetUtc.getTime() - startUtc.getTime();
  return Math.round(diffMs / (24 * 60 * 60 * 1000));
}

export function getWeekdayInfoForDate(
  input: Date | string = new Date(),
  timeZone?: string
): {
  dateKey: string;
  weekdayKey: WeekdayKey;
  weekdayLabel: string;
  shortLabel: string;
  weekdayIndex: number; // 1 = Monday .. 7 = Sunday
} {
  const dateKey = toLocalDateKey(input, timeZone);
  const utcMid = parseDateKeyToUTC(dateKey);
  const jsDay = utcMid.getUTCDay(); // 0 = Sun, 1 = Mon .. 6 = Sat
  const weekdayIndex = jsDay === 0 ? 7 : jsDay;
  const weekdayKey = WEEKDAY_ORDER[weekdayIndex - 1];
  return {
    dateKey,
    weekdayKey,
    weekdayLabel: WEEKDAY_LABELS[weekdayKey],
    shortLabel: WEEKDAY_SHORT_LABELS[weekdayKey],
    weekdayIndex
  };
}

export interface ProgramDateResolution {
  enrollmentDateKey: string;
  targetDateKey: string;
  dayNumber: number;
  weekNumber: number;
  cycleDay: number;
  weekdayKey: WeekdayKey;
  weekdayLabel: string;
}

/**
 * Pure timezone-aware calendar date recurrence resolver.
 * Correctly crosses month ends, year ends, and leap years (e.g., Feb 28 -> Feb 29 -> Mar 1),
 * mapping any target date onto the continuous repeating 7-day cycle without resetting history.
 */
export function resolveProgramDayForDate(params: {
  enrollmentDate: Date | string;
  targetDate?: Date | string;
  timeZone?: string;
  totalDays?: number;
}): ProgramDateResolution {
  const tz = params.timeZone || getBrowserTimeZone();
  const enrollmentDateKey = toLocalDateKey(params.enrollmentDate, tz);
  const targetDateKey = toLocalDateKey(params.targetDate || new Date(), tz);
  const elapsed = Math.max(0, daysBetweenLocalDates(enrollmentDateKey, targetDateKey));
  const rawMaxDays = Number(params.totalDays);
  const dayNumber = rawMaxDays > 0 ? Math.min(Math.max(1, rawMaxDays), elapsed + 1) : elapsed + 1;
  const weekNumber = Math.floor((dayNumber - 1) / 7) + 1;
  const weekday = getWeekdayInfoForDate(targetDateKey, tz);
  const cycleDay = weekday.weekdayIndex;

  return {
    enrollmentDateKey,
    targetDateKey,
    dayNumber,
    weekNumber,
    cycleDay,
    weekdayKey: weekday.weekdayKey,
    weekdayLabel: weekday.weekdayLabel
  };
}

export interface CardioPrescription {
  title: string;
  distance: string;
  distanceKm?: number;
  durationMinutes: number;
  instructions: string;
  notes?: string;
  targetZone?: string;
  modality?: string;
}

export interface ResolvedDailySchedule {
  programId: string;
  dateKey: string;
  dayNumber: number;
  totalDays: number;
  hasEnrollmentStartDate: boolean;
  weekNumber: number;
  cycleDay: number;
  weekdayKey: WeekdayKey;
  weekdayLabel: string;
  activityType: ActivityType;
  title: string;
  category: string;
  targetMuscles: string[];
  isRestDay: boolean;
  isCardioOnly: boolean;
  isUnassigned: boolean;
  isCombined: boolean;
  isMemberCustomized: boolean;
  exercises: ChallengeExerciseItem[];
  workoutExercises: ChallengeExerciseItem[];
  cardioPlan: CardioPrescription | null;
  restNotes: string;
  notes?: string;
  nextTrainingDateKey: string | null;
  nextTrainingWeekdayLabel: string | null;
  source: "member_date_override" | "member_weekly_schedule" | "admin_week_slot" | "admin_cycle_slot" | "admin_override_store" | "program_default";
}

function normalizeExercisesList(
  rawList: any[],
  programId: string,
  dayNumber: number,
  deletedExerciseIds?: Set<string>,
  track?: string
): ChallengeExerciseItem[] {
  if (!Array.isArray(rawList)) return [];
  const genderHint = track === "women" || track === "female" ? "female" : track === "men" || track === "male" ? "male" : "";
  return rawList
    .filter((item) => {
      if (!item || typeof item !== "object") return false;
      const id = String(item.id || item.exerciseId || "").trim().toLowerCase();
      if (deletedExerciseIds && id && deletedExerciseIds.has(id)) return false;
      return Boolean(item.name || item.exerciseName);
    })
    .map((item, idx) => {
      const name = String(item.exerciseName || item.name || `Exercise ${idx + 1}`).trim();
      const resolvedMedia = resolveGenderExerciseMedia(item, genderHint);
      const mediaUrl = resolvedMedia.url || item.customMediaUrl || item.gifUrl || item.imageUrl || "";
      return {
        ...item,
        id: String(item.id || item.exerciseId || `${programId}_d${dayNumber}_ex_${idx}`),
        exerciseId: String(item.exerciseId || item.id || `${programId}_d${dayNumber}_ex_${idx}`),
        programId: programId as any,
        dayNumber,
        exerciseName: name,
        name,
        category: item.category || "Targeted Training",
        muscleGroup: Array.isArray(item.muscleGroup)
          ? item.muscleGroup
          : Array.isArray(item.muscleGroups)
          ? item.muscleGroups
          : [String(item.muscleGroup || item.category || "Full Body")],
        equipment: Array.isArray(item.equipment)
          ? item.equipment
          : [String(item.equipment || "Bodyweight")],
        difficulty: item.difficulty || "Intermediate",
        sets: item.sets ?? 3,
        reps: String(item.reps || "10-12 reps"),
        restTime: String(item.restTime || "60s"),
        ...(typeof item.restSeconds === "number" && item.restSeconds > 0
          ? { restSeconds: item.restSeconds }
          : {}),
        gifUrl: mediaUrl,
        imageUrl: mediaUrl,
        customMediaUrl: mediaUrl,
        formInstructions: sanitizeFormInstructions(item.formInstructions)
      } as ChallengeExerciseItem;
    });
}

function extractTierExercisesFromOverride(
  dayObj: any,
  tier: "beginner" | "intermediate" | "advanced"
): { list: any[]; hasExplicitEmptyTier: boolean } {
  if (!dayObj || typeof dayObj !== "object") {
    return { list: [], hasExplicitEmptyTier: false };
  }
  const tierKey = `${tier}Exercises`;
  if (dayObj.levels && typeof dayObj.levels === "object" && Array.isArray(dayObj.levels[tier])) {
    return {
      list: dayObj.levels[tier].map((item: any) => ({ ...item })),
      hasExplicitEmptyTier: dayObj.levels[tier].length === 0
    };
  }
  if (Array.isArray(dayObj[tierKey])) {
    return {
      list: dayObj[tierKey].map((item: any) => ({ ...item })),
      hasExplicitEmptyTier: dayObj[tierKey].length === 0
    };
  }
  // Only beginner may fall back to legacy top-level exercises array
  if (tier === "beginner" && Array.isArray(dayObj.exercises)) {
    return {
      list: dayObj.exercises.map((item: any) => ({ ...item })),
      hasExplicitEmptyTier: dayObj.exercises.length === 0
    };
  }
  return { list: [], hasExplicitEmptyTier: true };
}

function inferActivityFromSlot(slot: any, fallbackSplit: any): ActivityType {
  if (slot && typeof slot === "object") {
    if (slot.activityType) {
      return normalizeActivityType(slot.activityType);
    }
    if (slot.isRestDay === true) return "REST";
    if (slot.isCardioOnly === true) {
      const hasLifts = Array.isArray(slot.exercises) && slot.exercises.length > 0;
      return hasLifts ? "COMBINED" : "CARDIO";
    }
    const cat = String(slot.category || slot.title || "").toLowerCase();
    if (cat.includes("rest day") || cat.includes(": recovery")) return "REST";
    if (cat.includes("unassigned")) return "UNASSIGNED";
  }
  if (fallbackSplit?.isRestDay) return "REST";
  if (fallbackSplit?.isCardioOnly) return "CARDIO";
  return "WORKOUT";
}

function computeNextTrainingDay(params: {
  startDateKey: string;
  timeZone?: string;
  memberWeeklySchedule?: MemberWeeklyScheduleDoc | null;
  programSlots?: Record<string, ProgramScheduleSlotDoc>;
  legacyProgOverrides?: Record<string, any>;
  splitKey: string;
  track?: string;
}): { dateKey: string | null; weekdayLabel: string | null } {
  const { startDateKey, timeZone, memberWeeklySchedule, programSlots, legacyProgOverrides, splitKey, track } = params;
  const splitResolver = PROGRAM_SPLIT_DEFINITIONS[splitKey] || PROGRAM_SPLIT_DEFINITIONS.immortal_90;

  for (let offset = 1; offset <= 7; offset++) {
    const candidateDateKey = addDaysToDateKey(startDateKey, offset);
    const wd = getWeekdayInfoForDate(candidateDateKey, timeZone);
    const dateOverride = memberWeeklySchedule?.dateOverrides?.[candidateDateKey];
    if (dateOverride) {
      const act = normalizeActivityType(dateOverride.activityType);
      if (act === "WORKOUT" || act === "CARDIO" || act === "COMBINED") {
        return { dateKey: candidateDateKey, weekdayLabel: wd.weekdayLabel };
      }
      continue;
    }

    const weekdayOverride = memberWeeklySchedule?.weekdayOverrides?.[wd.weekdayKey];
    if (weekdayOverride) {
      const act = normalizeActivityType(weekdayOverride.activityType);
      if (act === "WORKOUT" || act === "CARDIO" || act === "COMBINED") {
        return { dateKey: candidateDateKey, weekdayLabel: wd.weekdayLabel };
      }
      continue;
    }

    if (
      memberWeeklySchedule &&
      Array.isArray(memberWeeklySchedule.selectedTrainingDays) &&
      memberWeeklySchedule.selectedTrainingDays.length > 0
    ) {
      if (memberWeeklySchedule.selectedTrainingDays.includes(wd.weekdayKey)) {
        return { dateKey: candidateDateKey, weekdayLabel: wd.weekdayLabel };
      }
      continue;
    }

    const slot =
      programSlots?.[`cycle_${wd.weekdayIndex}`] ||
      legacyProgOverrides?.[`cycle_${wd.weekdayIndex}`];
    const act = inferActivityFromSlot(slot, splitResolver(wd.weekdayIndex, track));
    if (act === "WORKOUT" || act === "CARDIO" || act === "COMBINED") {
      return { dateKey: candidateDateKey, weekdayLabel: wd.weekdayLabel };
    }
  }

  return { dateKey: null, weekdayLabel: null };
}

export interface ResolveDailyScheduleParams {
  programId: string;
  dayNumber?: number;
  targetDate?: Date | string;
  timeZone?: string;
  track?: string; // e.g., "men" | "women"
  tier?: "beginner" | "intermediate" | "advanced";
  allExercises?: Exercise[];
  scheduleOverrides?: Record<string, any>;
  programSlots?: Record<string, ProgramScheduleSlotDoc>;
  memberWeeklySchedule?: MemberWeeklyScheduleDoc | null;
  enrollment?: MemberEnrollmentDoc | null;
  deletedExerciseIds?: string[];
  allowFallbackDynamicExercises?: boolean;
}

/**
 * Single authoritative daily schedule resolver shared by all 6 core programs,
 * DailyPlanView, Member Dashboard, and Admin Preview.
 */
export function resolveDailySchedule(params: ResolveDailyScheduleParams): ResolvedDailySchedule {
  const canonicalProgramId = normalizeCoreProgramId(params.programId);
  const track = (params.track || params.enrollment?.track || "").toLowerCase().trim();
  const tier: "beginner" | "intermediate" | "advanced" =
    params.tier === "advanced" || params.tier === "intermediate" ? params.tier : "beginner";
  const tz = params.timeZone || params.memberWeeklySchedule?.timeZone || params.enrollment?.timeZone || getBrowserTimeZone();

  const splitKey =
    canonicalProgramId === "home_180" && track === "women"
      ? "home_180_women"
      : canonicalProgramId;

  const catalogEntry = CORE_PROGRAM_CATALOG.find((p) => p.id === canonicalProgramId);
  const totalDays = Number(params.enrollment?.totalDays) > 0
    ? Number(params.enrollment?.totalDays)
    : Number(catalogEntry?.totalDays) > 0
    ? Number(catalogEntry?.totalDays)
    : 0;
  const hasEnrollmentStartDate = Boolean(
    params.enrollment?.startDateKey && /^\d{4}-\d{2}-\d{2}$/.test(params.enrollment.startDateKey.trim())
  );

  let dayNumber = Math.max(1, Number(params.dayNumber) || 1);
  let dateKey = toLocalDateKey(params.targetDate || new Date(), tz);
  let weekNumber = Math.floor((dayNumber - 1) / 7) + 1;
  let weekdayInfo = getWeekdayInfoForDate(dateKey, tz);

  if (hasEnrollmentStartDate && params.dayNumber === undefined) {
    const progDate = resolveProgramDayForDate({
      enrollmentDate: params.enrollment!.startDateKey!,
      targetDate: params.targetDate || new Date(),
      timeZone: tz,
      totalDays: totalDays > 0 ? totalDays : undefined
    });
    dayNumber = progDate.dayNumber;
    dateKey = progDate.targetDateKey;
    weekNumber = progDate.weekNumber;
    weekdayInfo = getWeekdayInfoForDate(dateKey, tz);
  } else if (params.targetDate === undefined && hasEnrollmentStartDate) {
    dateKey = addDaysToDateKey(params.enrollment!.startDateKey!, dayNumber - 1);
    weekdayInfo = getWeekdayInfoForDate(dateKey, tz);
  }

  // Always map cycleDay to the real local calendar weekday when a real date or enrollment exists.
  const cycleDay =
    params.dayNumber !== undefined && !params.targetDate && !hasEnrollmentStartDate
      ? ((dayNumber - 1) % 7) + 1
      : weekdayInfo.weekdayIndex;
  const effectiveWeekdayKey = WEEKDAY_ORDER[cycleDay - 1];
  const effectiveWeekdayLabel = WEEKDAY_LABELS[effectiveWeekdayKey];

  const splitResolver = PROGRAM_SPLIT_DEFINITIONS[splitKey] || PROGRAM_SPLIT_DEFINITIONS.immortal_90;
  const fallbackSplit = splitResolver(cycleDay, track);

  // Locate admin slot across granular Firestore slots & track-isolated scheduleOverrides
  const resolvedTrackOverrides = resolveProgramOverridesObject(
    params.scheduleOverrides,
    canonicalProgramId,
    track,
    dayNumber
  );
  const overrideProgKeys =
    canonicalProgramId === "home_180" && track === "women"
      ? ["home_180", "home_180_women"]
      : track === "women" || track === "men"
      ? [canonicalProgramId, `${canonicalProgramId}_${track}`]
      : [canonicalProgramId];

  let legacyProgOverrides: Record<string, any> = resolvedTrackOverrides ? { ...resolvedTrackOverrides } : {};
  if (!resolvedTrackOverrides) {
    for (const k of overrideProgKeys) {
      if (params.scheduleOverrides?.[k] && typeof params.scheduleOverrides[k] === "object") {
        legacyProgOverrides = { ...legacyProgOverrides, ...params.scheduleOverrides[k] };
      }
    }
  }

  const weekDaySlotKey = `week_${weekNumber}_day_${cycleDay}`;
  const weekWeekdaySlotKey = `w${weekNumber}_${effectiveWeekdayKey}`;
  const numericDayKey = String(dayNumber);
  const cycleKey = `cycle_${cycleDay}`;

  const adminWeekSlot =
    params.programSlots?.[weekDaySlotKey] ||
    params.programSlots?.[weekWeekdaySlotKey] ||
    params.programSlots?.[`day_${dayNumber}`] ||
    legacyProgOverrides?.[weekDaySlotKey] ||
    (legacyProgOverrides?.[numericDayKey]?.isOneOff ? legacyProgOverrides[numericDayKey] : null);

  const adminCycleSlot =
    params.programSlots?.[cycleKey] ||
    legacyProgOverrides?.[cycleKey] ||
    legacyProgOverrides?.[numericDayKey] ||
    null;

  const activeAdminSlot = adminWeekSlot || adminCycleSlot;

  // Determine activityType + source following strict Member -> Admin -> Default precedence
  let source: ResolvedDailySchedule["source"] = adminWeekSlot
    ? "admin_week_slot"
    : adminCycleSlot
    ? (params.programSlots?.[cycleKey] ? "admin_cycle_slot" : "admin_override_store")
    : "program_default";

  let isMemberCustomized = false;
  let resolvedActivityType = inferActivityFromSlot(activeAdminSlot, fallbackSplit);
  let customTitle = activeAdminSlot?.title || fallbackSplit.categoryTitle;
  let customNote = "";

  const memberSched = params.memberWeeklySchedule;
  const dateOverride = memberSched?.dateOverrides?.[dateKey];
  const weekdayOverride = memberSched?.weekdayOverrides?.[effectiveWeekdayKey];

  if (dateOverride) {
    resolvedActivityType = normalizeActivityType(dateOverride.activityType);
    if (dateOverride.title) customTitle = dateOverride.title;
    if (dateOverride.note) customNote = dateOverride.note;
    source = "member_date_override";
    isMemberCustomized = true;
  } else if (weekdayOverride) {
    resolvedActivityType = normalizeActivityType(weekdayOverride.activityType);
    if (weekdayOverride.title) customTitle = weekdayOverride.title;
    if (weekdayOverride.note) customNote = weekdayOverride.note;
    source = "member_weekly_schedule";
    isMemberCustomized = true;
  } else if (
    memberSched &&
    Array.isArray(memberSched.selectedTrainingDays) &&
    memberSched.selectedTrainingDays.length > 0
  ) {
    isMemberCustomized = true;
    source = "member_weekly_schedule";
    if (!memberSched.selectedTrainingDays.includes(effectiveWeekdayKey)) {
      resolvedActivityType = "REST";
      customTitle = `${effectiveWeekdayLabel}: Scheduled Recovery & Rest`;
    } else if (resolvedActivityType === "REST") {
      // User explicitly picked Sunday (or another default rest day) as a training day!
      resolvedActivityType = "WORKOUT";
      customTitle = `${effectiveWeekdayLabel}: Custom Training Session`;
    }
  }

  const nextTraining = computeNextTrainingDay({
    startDateKey: dateKey,
    timeZone: tz,
    memberWeeklySchedule: memberSched,
    programSlots: params.programSlots,
    legacyProgOverrides,
    splitKey,
    track
  });

  // 1. REST DAY — zero lifting drills, clear return date & recovery notes
  if (resolvedActivityType === "REST") {
    const resolvedRestNote =
      customNote ||
      activeAdminSlot?.restNotes ||
      "Prioritize 7–9 hours of sleep, 3L hydration, and gentle joint mobility before your next session.";
    return {
      programId: canonicalProgramId,
      dateKey,
      dayNumber,
      totalDays,
      hasEnrollmentStartDate,
      weekNumber,
      cycleDay,
      weekdayKey: effectiveWeekdayKey,
      weekdayLabel: effectiveWeekdayLabel,
      activityType: "REST",
      title: customTitle || `${effectiveWeekdayLabel}: Active Recovery & Rest`,
      category: "Recovery & Rest",
      targetMuscles: ["Recovery", "Mobility", "Sleep"],
      isRestDay: true,
      isCardioOnly: false,
      isUnassigned: false,
      isCombined: false,
      isMemberCustomized,
      exercises: [],
      workoutExercises: [],
      cardioPlan: null,
      restNotes: resolvedRestNote,
      notes: resolvedRestNote,
      nextTrainingDateKey: nextTraining.dateKey,
      nextTrainingWeekdayLabel: nextTraining.weekdayLabel,
      source
    };
  }

  // 2. UNASSIGNED — honest empty state, ZERO invented workouts!
  if (resolvedActivityType === "UNASSIGNED") {
    const unassignedNote = customNote || "No workout has been assigned to this calendar day yet.";
    return {
      programId: canonicalProgramId,
      dateKey,
      dayNumber,
      totalDays,
      hasEnrollmentStartDate,
      weekNumber,
      cycleDay,
      weekdayKey: effectiveWeekdayKey,
      weekdayLabel: effectiveWeekdayLabel,
      activityType: "UNASSIGNED",
      title: customTitle || `${effectiveWeekdayLabel}: Schedule Unassigned`,
      category: "Unassigned",
      targetMuscles: [],
      isRestDay: false,
      isCardioOnly: false,
      isUnassigned: true,
      isCombined: false,
      isMemberCustomized,
      exercises: [],
      workoutExercises: [],
      cardioPlan: null,
      restNotes: unassignedNote,
      notes: unassignedNote,
      nextTrainingDateKey: nextTraining.dateKey,
      nextTrainingWeekdayLabel: nextTraining.weekdayLabel,
      source
    };
  }

  // Build cardio prescription if CARDIO or COMBINED
  const resolvedCardioDistance =
    activeAdminSlot?.cardioDistance ||
    fallbackSplit.cardioDistance ||
    "5 to 10 KM";
  const parsedDistanceNum = parseFloat(String(resolvedCardioDistance).replace(/[^0-9.]/g, ""));
  const resolvedCardioNotes =
    customNote ||
    activeAdminSlot?.cardioInstructions ||
    "Maintain steady aerobic Zone 2–3 output or complete the prescribed interval blocks with controlled breathing.";

  const cardioPlan: CardioPrescription | null =
    resolvedActivityType === "CARDIO" || resolvedActivityType === "COMBINED"
      ? {
          title:
            activeAdminSlot?.category ||
            customTitle ||
            `${effectiveWeekdayLabel}: Cardio & Conditioning`,
          distance: resolvedCardioDistance,
          distanceKm: Number(activeAdminSlot?.cardioDistanceKm) || (isNaN(parsedDistanceNum) ? 5 : parsedDistanceNum),
          durationMinutes: Number(activeAdminSlot?.cardioDurationMinutes) || 45,
          instructions: resolvedCardioNotes,
          notes: resolvedCardioNotes,
          targetZone: activeAdminSlot?.cardioTargetZone || "Zone 2–3 Aerobic",
          modality: activeAdminSlot?.cardioModality || "Outdoor Run / Brisk Walk / Conditioning"
        }
      : null;

  // 3. CARDIO ONLY — strict separation from lifting drills
  if (resolvedActivityType === "CARDIO") {
    return {
      programId: canonicalProgramId,
      dateKey,
      dayNumber,
      totalDays,
      hasEnrollmentStartDate,
      weekNumber,
      cycleDay,
      weekdayKey: effectiveWeekdayKey,
      weekdayLabel: effectiveWeekdayLabel,
      activityType: "CARDIO",
      title: customTitle || `${effectiveWeekdayLabel}: Cardio Conditioning`,
      category: activeAdminSlot?.category || "Cardio Conditioning",
      targetMuscles: activeAdminSlot?.targetMuscles || ["Cardio", "Endurance", "Mobility"],
      isRestDay: false,
      isCardioOnly: true,
      isUnassigned: false,
      isCombined: false,
      isMemberCustomized,
      exercises: [],
      workoutExercises: [],
      cardioPlan,
      restNotes: "",
      notes: customNote || cardioPlan?.instructions || "",
      nextTrainingDateKey: nextTraining.dateKey,
      nextTrainingWeekdayLabel: nextTraining.weekdayLabel,
      source
    };
  }

  // 4. WORKOUT or COMBINED — resolve exercises without contaminating or inventing fake ones
  const deletedSet = new Set((params.deletedExerciseIds || []).map((id) => id.toLowerCase().trim()));
  let rawExercises: any[] = [];
  let explicitEmptyTier = false;

  if (activeAdminSlot) {
    const extracted = extractTierExercisesFromOverride(activeAdminSlot, tier);
    rawExercises = extracted.list;
    explicitEmptyTier = extracted.hasExplicitEmptyTier;
  }

  const isStrictEmptyProgram =
    canonicalProgramId === "hybrid_warrior_180" || canonicalProgramId === "challenge_slot_6";

  // If member selected a custom workout day on what was a default rest day (e.g. Sunday) and slot had 0 drills,
  // pick from that program's Monday (cycleDay 1) or canonical split if fallback is enabled (skip for strict-empty slots)
  if (rawExercises.length === 0 && !explicitEmptyTier && !isStrictEmptyProgram) {
    const effectiveDayForPool = fallbackSplit.isRestDay ? 1 : cycleDay;
    const canonicalDay = getWorkoutForProgramAndDay(
      splitKey === "home_180_women" ? "home_180_women" : canonicalProgramId,
      effectiveDayForPool,
      params.allExercises,
      { fitnessLevel: tier, track: track || undefined }
    );
    if (canonicalDay?.exercises && canonicalDay.exercises.length > 0) {
      rawExercises = canonicalDay.exercises;
    } else if (params.allowFallbackDynamicExercises !== false && Array.isArray(params.allExercises) && params.allExercises.length > 0) {
      const dynamicPlan = buildDynamicDayPlan(canonicalProgramId, effectiveDayForPool, params.allExercises, track);
      rawExercises = dynamicPlan.exercises || [];
    }
  }

  const normalizedExercises = normalizeExercisesList(
    rawExercises,
    canonicalProgramId,
    dayNumber,
    deletedSet,
    track
  );

  // Strict 3-state rule: a WORKOUT day with zero assigned exercises is UNASSIGNED (never fake data)
  const isWorkoutUnassigned = resolvedActivityType === "WORKOUT" && normalizedExercises.length === 0;

  return {
    programId: canonicalProgramId,
    dateKey,
    dayNumber,
    totalDays,
    hasEnrollmentStartDate,
    weekNumber,
    cycleDay,
    weekdayKey: effectiveWeekdayKey,
    weekdayLabel: effectiveWeekdayLabel,
    activityType: isWorkoutUnassigned ? "UNASSIGNED" : resolvedActivityType,
    title: isWorkoutUnassigned
      ? `${effectiveWeekdayLabel}: No Workout Assigned`
      : customTitle || fallbackSplit.categoryTitle,
    category: isWorkoutUnassigned
      ? "Unassigned"
      : activeAdminSlot?.category || fallbackSplit.categoryTitle,
    targetMuscles: isWorkoutUnassigned
      ? []
      : Array.isArray(activeAdminSlot?.targetMuscles) && activeAdminSlot.targetMuscles.length > 0
      ? activeAdminSlot.targetMuscles
      : fallbackSplit.targetMuscles,
    isRestDay: false,
    isCardioOnly: false,
    isUnassigned: isWorkoutUnassigned,
    isCombined: resolvedActivityType === "COMBINED",
    isMemberCustomized,
    exercises: normalizedExercises,
    workoutExercises: normalizedExercises,
    cardioPlan,
    restNotes: customNote || (isWorkoutUnassigned ? "No workout has been assigned to this training day yet." : ""),
    notes: customNote || (isWorkoutUnassigned ? "No workout has been assigned to this training day yet." : ""),
    nextTrainingDateKey: nextTraining.dateKey,
    nextTrainingWeekdayLabel: nextTraining.weekdayLabel,
    source
  };
}
