import type { ProgramCatalogEntry, ProgramEnvironment } from "../constants/programCatalog";
import {
  FREE_FOUNDATION_PROGRAM,
  getCoreProgramCatalogEntry,
  normalizeProgramCatalogKey,
} from "../constants/programCatalog";
import type { CardioProgramme } from "../types/cardio";
import type { ProgramProgressItem, UserProfile } from "../types";
import { hasPaidAccess, isFreeProgramId } from "./accessControl";
import {
  isAudienceVisibleToUser,
  normalizeUserGender,
  resolveItemAudience,
  type UserGenderValue,
} from "./audienceFilter";

function resolveExplicitUserGender(user?: Partial<UserProfile> | null): UserGenderValue {
  if (!user) return "";
  const direct = normalizeUserGender(user.gender);
  if (direct) return direct;
  const track = normalizeUserGender(user.workoutTrack || user.trainingPreferences?.workoutTrack);
  return track;
}

export interface NormalizedOnboardingProfile {
  goal: string;
  goalKey: "fat_loss" | "muscle" | "tone" | "mobility" | "endurance" | "general";
  experienceLevel: "beginner" | "intermediate" | "advanced";
  experienceLabel: string;
  location: "home" | "gym";
  locationLabel: "Home" | "Gym";
  equipment: string[];
  noEquipment: boolean;
  daysPerWeek: number;
  sessionLength: string;
  sessionMinutes: number;
  preferredTime: string;
  genderTrack: "female" | "male";
  targetZones: string[];
  injuries: string[];
  hasPostureOrBackFocus: boolean;
}

export interface ProgramRecommendation {
  program: ProgramCatalogEntry;
  score: number;
  matchPercentage: number;
  isUnlocked: boolean;
  isFree: boolean;
  isSafeBeginnerFallback?: boolean;
  badgeLabel: string;
  headlineReason: string;
  whyThisFitsYou: string;
  reasons: string[];
}

export interface TrainingRecommendationResult {
  profile: NormalizedOnboardingProfile;
  profileSummaryChips: string[];
  primaryRecommendation: ProgramRecommendation | null;
  bestFreeOption: ProgramRecommendation | null;
  alternatives: ProgramRecommendation[];
  allRanked: ProgramRecommendation[];
  isSafeBeginnerFallback: boolean;
}

export interface TrainingHubCategorizedCatalog {
  homeWorkouts: ProgramCatalogEntry[];
  gymPrograms: ProgramCatalogEntry[];
  fitnessChallenges: ProgramCatalogEntry[];
  cardioTraining: ProgramCatalogEntry[];
  mobilityAndRecovery: ProgramCatalogEntry[];
}

export function isCatalogEntryFree(entry: Pick<ProgramCatalogEntry, "id" | "isPremium" | "routeView">): boolean {
  return (
    entry.isPremium === false ||
    isFreeProgramId(entry.id) ||
    entry.routeView === "free-workout"
  );
}

export function resolveProgramEnvironment(entry: ProgramCatalogEntry): ProgramEnvironment {
  if (isCatalogEntryFree(entry)) return "both";
  if (entry.environment === "home" || entry.environment === "gym" || entry.environment === "both") {
    return entry.environment;
  }
  const core = getCoreProgramCatalogEntry(entry.id);
  if (core && core.id === normalizeProgramCatalogKey(entry.id) && core.environment) {
    return core.environment;
  }
  const text = `${entry.id} ${entry.title} ${entry.category} ${entry.description}`.toLowerCase();
  if (text.includes("home") && !text.includes("gym")) return "home";
  if (text.includes("gym") && !text.includes("home")) return "gym";
  if (text.includes("immortal") || text.includes("hybrid")) return "gym";
  return "both";
}

function parseSessionMinutes(raw?: string): number {
  const s = String(raw || "").toLowerCase();
  const nums = s.match(/\d+/g)?.map(Number).filter((n) => Number.isFinite(n) && n > 0) || [];
  if (nums.length >= 2) return Math.round((nums[0] + nums[1]) / 2);
  if (nums.length === 1) return nums[0];
  return 30;
}

export function extractNormalizedOnboardingProfile(
  user?: Partial<UserProfile> | null
): NormalizedOnboardingProfile {
  const goalRaw = String(user?.fitnessGoals || "").trim();
  const goalLower = goalRaw.toLowerCase();

  let goalKey: NormalizedOnboardingProfile["goalKey"] = "general";
  if (
    goalLower.includes("lose") ||
    goalLower.includes("fat") ||
    goalLower.includes("shred") ||
    goalLower.includes("slim") ||
    goalLower.includes("belly") ||
    goalLower.includes("weight")
  ) {
    goalKey = "fat_loss";
  } else if (
    goalLower.includes("muscle") ||
    goalLower.includes("mass") ||
    goalLower.includes("gain") ||
    goalLower.includes("strength") ||
    goalLower.includes("bulk")
  ) {
    goalKey = "muscle";
  } else if (
    goalLower.includes("tone") ||
    goalLower.includes("sculpt") ||
    goalLower.includes("glute") ||
    goalLower.includes("shape") ||
    goalLower.includes("confidence")
  ) {
    goalKey = "tone";
  } else if (
    goalLower.includes("posture") ||
    goalLower.includes("flexib") ||
    goalLower.includes("mobility") ||
    goalLower.includes("back") ||
    goalLower.includes("recover")
  ) {
    goalKey = "mobility";
  } else if (
    goalLower.includes("stamina") ||
    goalLower.includes("endurance") ||
    goalLower.includes("cardio") ||
    goalLower.includes("run") ||
    goalLower.includes("energy")
  ) {
    goalKey = "endurance";
  }

  const expRaw = String(
    user?.workoutExperience || user?.fitnessLevel || user?.activityLevel || ""
  )
    .toLowerCase()
    .trim();

  let experienceLevel: NormalizedOnboardingProfile["experienceLevel"] = "beginner";
  let experienceLabel = "Beginner";
  if (
    expRaw.includes("adv") ||
    expRaw.includes("athlete") ||
    expRaw.includes("expert") ||
    expRaw.includes("very")
  ) {
    experienceLevel = "advanced";
    experienceLabel = "Advanced";
  } else if (
    expRaw.includes("inter") ||
    expRaw.includes("mod") ||
    expRaw.includes("some") ||
    expRaw.includes("regular")
  ) {
    experienceLevel = "intermediate";
    experienceLabel = "Intermediate";
  }

  const locRaw = String(
    user?.trainingLocation || user?.trainingPreferences?.trainingLocation || ""
  )
    .toLowerCase()
    .trim();
  const location: "home" | "gym" = locRaw.includes("gym") ? "gym" : "home";
  const locationLabel = location === "gym" ? "Gym" : "Home";

  const equipmentFromArr = Array.isArray(user?.equipment) ? user.equipment : [];
  const equipmentFromStr =
    typeof user?.availableEquipment === "string" && user.availableEquipment.trim()
      ? user.availableEquipment
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean)
      : [];
  const equipment = Array.from(new Set([...equipmentFromArr, ...equipmentFromStr])).filter(
    (item) => !/none|bodyweight/i.test(item)
  );
  const noEquipment =
    Boolean(user?.noEquipment) ||
    (location === "home" && equipment.length === 0);

  const daysRaw = Number(
    user?.daysPerWeek ??
      user?.preferredTrainingDays ??
      user?.availableDays ??
      user?.workoutAvailability?.daysPerWeek ??
      4
  );
  const daysPerWeek = Number.isFinite(daysRaw) && daysRaw > 0 ? Math.min(7, Math.max(1, Math.round(daysRaw))) : 4;

  const sessionLength = String(
    user?.sessionLength || user?.workoutAvailability?.sessionLength || "30 min"
  ).trim();
  const sessionMinutes = parseSessionMinutes(sessionLength);

  const preferredTime = String(
    user?.preferredTime || user?.workoutAvailability?.preferredTime || user?.dailySchedule || "Morning"
  ).trim();

  const trackRaw = String(
    user?.workoutTrack || user?.trainingPreferences?.workoutTrack || user?.gender || ""
  )
    .toLowerCase()
    .trim();
  const genderTrack: "female" | "male" =
    trackRaw === "female" || trackRaw === "women" || trackRaw === "woman" ? "female" : "male";

  const targetZones = Array.isArray(user?.targetZones)
    ? user.targetZones
    : Array.isArray(user?.trainingPreferences?.targetZones)
      ? user.trainingPreferences.targetZones
      : [];

  const injuries = Array.isArray(user?.injuries)
    ? user.injuries
    : Array.isArray(user?.trainingPreferences?.injuries)
      ? user.trainingPreferences.injuries
      : [];

  const cleanInjuries = injuries.filter((i) => !/^none$/i.test(String(i || "").trim()));
  const injuryText = cleanInjuries.join(" ").toLowerCase();
  const zoneText = targetZones.join(" ").toLowerCase();
  const hasPostureOrBackFocus =
    goalKey === "mobility" ||
    injuryText.includes("back") ||
    injuryText.includes("shoulder") ||
    injuryText.includes("neck") ||
    injuryText.includes("knee") ||
    zoneText.includes("posture") ||
    zoneText.includes("back");

  return {
    goal: goalRaw || "Overall Fitness",
    goalKey,
    experienceLevel,
    experienceLabel,
    location,
    locationLabel,
    equipment,
    noEquipment,
    daysPerWeek,
    sessionLength,
    sessionMinutes,
    preferredTime,
    genderTrack,
    targetZones,
    injuries: cleanInjuries,
    hasPostureOrBackFocus,
  };
}

/**
 * Hard safety, environment, gender, and goal disqualifier rules:
 * - Never give Gym plans to Home-only users.
 * - Never match against the user's goal.
 * - Never match high-impact/heavy-loading plans against user's injuries.
 * - Strictly filter gender-specific tracks.
 */
export function isProgramDisqualifiedForProfile(
  program: ProgramCatalogEntry,
  profile: NormalizedOnboardingProfile,
  explicitGender: UserGenderValue
): boolean {
  const canonicalId = normalizeProgramCatalogKey(program.id || program.programId);
  const env = resolveProgramEnvironment(program);

  // 1. Strict gender check
  if (explicitGender && !isAudienceVisibleToUser(resolveItemAudience(program), explicitGender, false)) {
    return true;
  }

  // 2. Safe beginner plan is always eligible as fallback
  if (canonicalId === "free_foundation_workout") {
    return false;
  }

  // 3. Home-only users NEVER receive gym-only programs
  if (profile.location === "home" && env === "gym") {
    return true;
  }

  // 4. Never match against user's primary goal
  if (profile.goalKey === "fat_loss") {
    if (canonicalId === "immortal_90") return true;
  } else if (profile.goalKey === "muscle") {
    if (canonicalId === "belly_fat_shred" || canonicalId === "posture_vitality") return true;
  } else if (profile.goalKey === "mobility") {
    if (
      canonicalId === "immortal_90" ||
      canonicalId === "hybrid_warrior_180" ||
      canonicalId === "belly_fat_shred"
    ) {
      return true;
    }
  } else if (profile.goalKey === "tone") {
    if (profile.location === "home" && (canonicalId === "immortal_90" || canonicalId === "hybrid_warrior_180")) return true;
  }

  // 5. Never match against user injuries (high-impact / explosive / heavy compound)
  if (profile.injuries.length > 0) {
    const injuryStr = profile.injuries.join(" ").toLowerCase();
    const hasLowerBodyPain = injuryStr.includes("knee") || injuryStr.includes("ankle");
    const hasBackOrJointPain =
      injuryStr.includes("back") ||
      injuryStr.includes("shoulder") ||
      injuryStr.includes("elbow") ||
      injuryStr.includes("neck") ||
      hasLowerBodyPain;

    if (hasBackOrJointPain) {
      if (
        canonicalId === "hybrid_warrior_180" ||
        canonicalId === "immortal_90" ||
        canonicalId === "belly_fat_shred"
      ) {
        return true;
      }
    }
    if (hasLowerBodyPain && canonicalId === "home_180") {
      return true;
    }
  }

  return false;
}

export function formatWhyThisFitsYou(
  program: ProgramCatalogEntry,
  profile: NormalizedOnboardingProfile,
  isSafeBeginnerFallback = false
): string {
  if (isSafeBeginnerFallback) {
    if (profile.injuries.length > 0) {
      return `Safe low-impact beginner plan tailored around your injuries for ${profile.locationLabel.toLowerCase()} training.`;
    }
    return `Safe beginner plan matched to your ${profile.locationLabel.toLowerCase()} setup (${profile.daysPerWeek} days/week).`;
  }

  const canonicalId = normalizeProgramCatalogKey(program.id || program.programId);
  const parts: string[] = [];

  if (canonicalId === "posture_vitality" && profile.injuries.length > 0) {
    parts.push("Joint-safe alignment built around your injury notes");
  } else {
    parts.push(`Matched to your ${profile.goal.toLowerCase()} goal`);
  }

  const progEnv = resolveProgramEnvironment(program);
  if (progEnv === "home" || profile.location === "home") {
    parts.push(
      profile.noEquipment || progEnv === "home"
        ? "zero-equipment home workouts"
        : "home setup"
    );
  } else if (progEnv === "both") {
    parts.push("flexible home or gym setup");
  } else {
    parts.push("gym workouts");
  }
  parts.push(`${profile.daysPerWeek} days/week`);

  return `${parts.join(", ")}.`;
}

function buildProgramRecommendation(
  program: ProgramCatalogEntry,
  profile: NormalizedOnboardingProfile,
  isPaidMember: boolean,
  isSafeBeginnerFallback = false
): ProgramRecommendation {
  const canonicalId = normalizeProgramCatalogKey(program.id || program.programId);
  const env = resolveProgramEnvironment(program);
  const isFree = isCatalogEntryFree(program);
  const isUnlocked = isFree || isPaidMember;
  const reasons: string[] = [];
  let score = 40;

  // 1. Training location compatibility
  if (env === profile.location) {
    score += 28;
    reasons.push(
      profile.location === "home"
        ? "Built specifically for home workouts"
        : "Built for gym equipment"
    );
  } else if (env === "both") {
    score += 18;
    reasons.push(`Fits your ${profile.locationLabel.toLowerCase()} workouts`);
  }

  // 2. Experience level fit
  const diffLower = String(program.difficulty || "").toLowerCase();
  if (profile.experienceLevel === "beginner") {
    if (diffLower.includes("beginner") || canonicalId === "free_foundation_workout") {
      score += 20;
      reasons.push("Safe beginner pacing");
    } else if (diffLower.includes("all")) {
      score += 12;
      reasons.push("Starts gently at beginner level");
    } else if (diffLower.includes("advanced")) {
      score -= 18;
    }
  } else if (profile.experienceLevel === "intermediate") {
    if (diffLower.includes("intermediate") || diffLower.includes("all")) {
      score += 16;
      reasons.push("Fits your intermediate level");
    }
  } else {
    if (
      canonicalId === "immortal_90" ||
      canonicalId === "hybrid_warrior_180" ||
      diffLower.includes("advanced")
    ) {
      score += 18;
      reasons.push("Challenging volume for advanced training");
    } else if (canonicalId === "free_foundation_workout") {
      score -= 10;
    }
  }

  // 3. Fitness goal alignment
  if (profile.goalKey === "fat_loss") {
    if (canonicalId === "belly_fat_shred") {
      score += 26;
      reasons.push(`Targets your ${profile.goal} goal`);
    } else if (canonicalId === "home_180" || canonicalId === "free_foundation_workout") {
      score += 14;
    }
  } else if (profile.goalKey === "muscle") {
    if (canonicalId === "immortal_90") {
      score += 26;
      reasons.push(`Structured muscle-building plan`);
    } else if (canonicalId === "hybrid_warrior_180") {
      score += 18;
    } else if (canonicalId === "home_180" && profile.location === "home") {
      score += 22;
      reasons.push("Progressive bodyweight strength at home");
    }
  } else if (profile.goalKey === "tone") {
    if (canonicalId === "women_confidence") {
      score += 24;
      reasons.push("Focused on sculpting and toning");
    } else if (canonicalId === "home_180" || canonicalId === "belly_fat_shred") {
      score += 14;
    }
  } else if (profile.goalKey === "mobility") {
    if (canonicalId === "posture_vitality" || canonicalId === "lifestyle_academy") {
      score += 26;
      reasons.push("Focused on posture and joint mobility");
    }
  } else if (profile.goalKey === "endurance") {
    if (canonicalId === "hybrid_warrior_180" || canonicalId === "belly_fat_shred" || canonicalId === "home_180") {
      score += 20;
      reasons.push("Builds stamina and conditioning");
    }
  }

  // 4. Equipment & schedule availability
  if (profile.location === "home" && profile.noEquipment) {
    if (canonicalId === "home_180" || canonicalId === "free_foundation_workout" || canonicalId === "posture_vitality") {
      score += 12;
      reasons.push("Zero equipment needed");
    }
  } else if (profile.equipment.length > 0 && env !== "home") {
    score += 6;
  }

  if (profile.daysPerWeek <= 3 && (canonicalId === "free_foundation_workout" || canonicalId === "posture_vitality" || canonicalId === "lifestyle_academy")) {
    score += 8;
  } else if (profile.daysPerWeek >= 5 && (canonicalId === "immortal_90" || canonicalId === "home_180" || canonicalId === "belly_fat_shred" || canonicalId === "women_confidence")) {
    score += 7;
  }

  if (profile.sessionMinutes <= 25 && (canonicalId === "free_foundation_workout" || canonicalId === "posture_vitality")) {
    score += 6;
  }

  // 5. Track preference
  if (profile.genderTrack === "female" && canonicalId === "women_confidence") {
    score += 14;
  } else if (profile.genderTrack === "male" && canonicalId === "women_confidence") {
    score -= 20;
  }

  // 6. Injuries / posture safe prioritization
  if (profile.hasPostureOrBackFocus && canonicalId === "posture_vitality") {
    score += 20;
  }

  // 7. Gentle beginner fallback adjustment so premium structured plans outrank free fallback only when safe & fitting
  if (!isFree && profile.experienceLevel !== "beginner") {
    score += 4;
  }

  const whyThisFitsYou = formatWhyThisFitsYou(program, profile, isSafeBeginnerFallback);
  if (reasons.length === 0) {
    reasons.push(whyThisFitsYou);
  }

  const dedupedReasons = Array.from(new Set(reasons)).slice(0, 3);
  const clampedPct = Math.min(99, Math.max(60, Math.round(score)));

  let badgeLabel = isSafeBeginnerFallback ? "Safe Beginner Plan" : `${clampedPct}% Match`;
  if (!isSafeBeginnerFallback && isFree) {
    badgeLabel = "Safe Starter Plan";
  }

  return {
    program,
    score,
    matchPercentage: clampedPct,
    isUnlocked,
    isFree,
    isSafeBeginnerFallback,
    badgeLabel,
    headlineReason: whyThisFitsYou,
    whyThisFitsYou,
    reasons: dedupedReasons,
  };
}

export function recommendTrainingForUser(
  user?: Partial<UserProfile> | null,
  programs: ProgramCatalogEntry[] = [],
  options?: { isPaidMember?: boolean }
): TrainingRecommendationResult {
  const isPaidMember =
    typeof options?.isPaidMember === "boolean"
      ? options.isPaidMember
      : hasPaidAccess((user as UserProfile) || null);

  const profile = extractNormalizedOnboardingProfile(user);

  const hasFree = programs.some((p) => isCatalogEntryFree(p));
  const explicitGender = resolveExplicitUserGender(user);
  const publishedPrograms = (hasFree ? programs : [FREE_FOUNDATION_PROGRAM, ...programs]).filter(
    (p) =>
      p &&
      p.published !== false &&
      (!explicitGender || isAudienceVisibleToUser(resolveItemAudience(p), explicitGender, false))
  );

  // Strict hard filtering: remove any plan violating location, goal, or injury rules
  const strictlyEligible = publishedPrograms.filter(
    (p) => !isProgramDisqualifiedForProfile(p, profile, explicitGender)
  );

  // Separate non-foundation candidates from the universal Safe Beginner Plan fallback
  const specializedMatches = strictlyEligible.filter(
    (p) => normalizeProgramCatalogKey(p.id || p.programId) !== "free_foundation_workout"
  );

  const useSafeBeginnerFallback = specializedMatches.length === 0;
  const candidatePool = useSafeBeginnerFallback
    ? [publishedPrograms.find((p) => normalizeProgramCatalogKey(p.id || p.programId) === "free_foundation_workout") || FREE_FOUNDATION_PROGRAM]
    : strictlyEligible;

  const ranked = candidatePool
    .map((program) =>
      buildProgramRecommendation(
        program,
        profile,
        isPaidMember,
        useSafeBeginnerFallback && normalizeProgramCatalogKey(program.id || program.programId) === "free_foundation_workout"
      )
    )
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (a.program.sortOrder || 999) - (b.program.sortOrder || 999);
    });

  const bestFreeOption = ranked.find((r) => r.isFree) || null;
  const primaryRecommendation = ranked[0] || bestFreeOption || null;
  const alternatives = ranked.filter((r) => r.program.id !== primaryRecommendation?.program.id).slice(0, 3);

  const profileSummaryChips = [
    profile.goal,
    profile.experienceLabel,
    profile.locationLabel,
    `${profile.daysPerWeek}d/wk`,
    profile.location === "home" || profile.noEquipment
      ? (profile.equipment[0] || "No Equipment")
      : (profile.equipment[0] || "Gym Gear"),
  ];

  return {
    profile,
    profileSummaryChips,
    primaryRecommendation,
    bestFreeOption,
    alternatives,
    allRanked: ranked,
    isSafeBeginnerFallback: useSafeBeginnerFallback || Boolean(primaryRecommendation?.isSafeBeginnerFallback),
  };
}

export interface ResolvedSingleActiveChallenge {
  program: ProgramCatalogEntry;
  whyThisFitsYou: string;
  isSafeBeginnerFallback: boolean;
  progress: ProgramProgressItem | null;
  otherJoinedCount: number;
}

export function resolveSingleActiveChallenge(params: {
  user?: Partial<UserProfile> | null;
  programs: ProgramCatalogEntry[];
  programProgress?: Record<string, ProgramProgressItem>;
  activeProgramId?: string | null;
  isPaidMember: boolean;
}): ResolvedSingleActiveChallenge {
  const { user, programs, programProgress = {}, activeProgramId, isPaidMember } = params;
  const profile = extractNormalizedOnboardingProfile(user);
  const explicitGender = resolveExplicitUserGender(user);

  const hasFree = programs.some((p) => isCatalogEntryFree(p));
  const pool = hasFree ? programs : [FREE_FOUNDATION_PROGRAM, ...programs];

  const allJoinedKeys = Object.values(programProgress).filter((p) =>
    Boolean(
      p &&
        (p.hasJoined ||
          p.enrolledByUser ||
          (p.completedWorkoutIds && p.completedWorkoutIds.length > 0) ||
          (p.progressPercent && p.progressPercent > 0))
    )
  );

  const explicitNorm = activeProgramId ? normalizeProgramCatalogKey(activeProgramId) : "";
  if (explicitNorm) {
    const matchedEntry = pool.find(
      (p) =>
        normalizeProgramCatalogKey(p.id || p.progressKey || p.programId) === explicitNorm &&
        !isProgramDisqualifiedForProfile(p, profile, explicitGender)
    );
    if (matchedEntry) {
      const key = matchedEntry.progressKey || matchedEntry.id;
      const progress = programProgress[key] || programProgress[matchedEntry.id] || null;
      return {
        program: matchedEntry,
        whyThisFitsYou: formatWhyThisFitsYou(matchedEntry, profile, false),
        isSafeBeginnerFallback: normalizeProgramCatalogKey(matchedEntry.id) === "free_foundation_workout",
        progress,
        otherJoinedCount: allJoinedKeys.filter(
          (item) => normalizeProgramCatalogKey(item.programId) !== explicitNorm
        ).length,
      };
    }
  }

  const recommendation = recommendTrainingForUser(user, pool, { isPaidMember });
  const chosenEntry = recommendation.primaryRecommendation?.program || FREE_FOUNDATION_PROGRAM;
  const chosenNorm = normalizeProgramCatalogKey(chosenEntry.id || chosenEntry.programId);
  const chosenKey = chosenEntry.progressKey || chosenEntry.id;
  const progress = programProgress[chosenKey] || programProgress[chosenEntry.id] || null;

  return {
    program: chosenEntry,
    whyThisFitsYou:
      recommendation.primaryRecommendation?.whyThisFitsYou ||
      formatWhyThisFitsYou(chosenEntry, profile, recommendation.isSafeBeginnerFallback),
    isSafeBeginnerFallback: recommendation.isSafeBeginnerFallback,
    progress,
    otherJoinedCount: allJoinedKeys.filter(
      (item) => normalizeProgramCatalogKey(item.programId) !== chosenNorm
    ).length,
  };
}

export function categorizeTrainingHubCatalog(
  programs: ProgramCatalogEntry[] = [],
  cardioProgrammes: CardioProgramme[] = [],
  user?: Partial<UserProfile> | null,
  isAdmin = false
): TrainingHubCategorizedCatalog {
  const explicitGender = resolveExplicitUserGender(user);
  const hasFree = programs.some((p) => isCatalogEntryFree(p));
  const visible = (hasFree ? programs : [FREE_FOUNDATION_PROGRAM, ...programs]).filter(
    (p) =>
      p &&
      p.published !== false &&
      (isAdmin || !explicitGender || isAudienceVisibleToUser(resolveItemAudience(p), explicitGender, false))
  );

  const homeWorkouts: ProgramCatalogEntry[] = [];
  const gymPrograms: ProgramCatalogEntry[] = [];
  const fitnessChallenges: ProgramCatalogEntry[] = [];
  const cardioTraining: ProgramCatalogEntry[] = [];
  const mobilityAndRecovery: ProgramCatalogEntry[] = [];

  for (const prog of visible) {
    const id = normalizeProgramCatalogKey(prog.id || prog.programId);
    const env = resolveProgramEnvironment(prog);
    const cat = String(prog.category || "").toLowerCase();
    const desc = `${prog.title} ${prog.shortDescription} ${prog.description}`.toLowerCase();

    if (env === "home" || env === "both") {
      homeWorkouts.push(prog);
    }
    if (env === "gym" || (env === "both" && id !== "posture_vitality")) {
      gymPrograms.push(prog);
    }
    if (prog.catalogGroup === "challenge" || cat.includes("challenge") || cat.includes("transformation") || cat.includes("combat")) {
      fitnessChallenges.push(prog);
    }
    if (
      cat.includes("cardio") ||
      cat.includes("conditioning") ||
      desc.includes("cardio") ||
      id === "belly_fat_shred" ||
      id === "hybrid_warrior_180"
    ) {
      cardioTraining.push(prog);
    }
    if (
      id === "posture_vitality" ||
      id === "lifestyle_academy" ||
      cat.includes("mobility") ||
      cat.includes("recovery") ||
      cat.includes("posture") ||
      desc.includes("posture") ||
      desc.includes("mobility")
    ) {
      mobilityAndRecovery.push(prog);
    }
  }

  // Convert live published CardioProgrammes from Firestore into catalog cards for Cardio Training
  for (const cp of cardioProgrammes) {
    if (cp.published === false) continue;
    const entryId = `cardio_prog_${cp.id}`;
    if (cardioTraining.some((c) => c.id === entryId)) continue;
    const mins = Math.max(5, Number(cp.durationMinutes) || 20);
    cardioTraining.push({
      id: entryId,
      programId: entryId,
      progressKey: entryId,
      title: cp.title,
      shortDescription: cp.description || `${cp.activityType.replace(/_/g, " ").toUpperCase()} structured cardio session.`,
      description: cp.description || `${cp.activityType.replace(/_/g, " ").toUpperCase()} structured cardio session.`,
      duration: `${mins} min`,
      totalDays: 1,
      difficulty: cp.difficulty || "All Levels",
      category: cp.category || "Cardio Training",
      environment: "both",
      isPremium: false,
      published: true,
      sortOrder: 200,
      thumbnailUrl: cp.coverUrl || "/assets/programs/belly-fat-shred.jpg",
      heroImageUrl: cp.coverUrl || "/assets/programs/belly-fat-shred.jpg",
      routeView: "cardio",
      isCoreFlagship: false,
      catalogGroup: "academy",
    });
  }

  return {
    homeWorkouts,
    gymPrograms,
    fitnessChallenges,
    cardioTraining,
    mobilityAndRecovery,
  };
}

/**
 * Resolves the safe post-upgrade view after server-verified payment.
 * Non-override placeholders like onboarding/pricing/home direct straight to Training Hub
 * without forcing users to repeat onboarding.
 */
export function resolvePostUpgradeDestination(attemptedView?: string | null): string {
  const clean = String(attemptedView || "").trim();
  const nonOverrideViews = new Set([
    "",
    "home",
    "login",
    "signin",
    "signup",
    "register",
    "auth",
    "pricing",
    "onboarding",
    "start",
    "payment-success",
    "challenges",
    "dashboard",
  ]);
  if (nonOverrideViews.has(clean)) {
    return "training-hub";
  }
  return clean;
}

/**
 * Returns the primary active structured program while respecting `activeProgramId`,
 * ensuring browsing another program never silently replaces the user's chosen program.
 */
export function resolvePrimaryActiveProgram(
  programProgress: Record<string, ProgramProgressItem> | undefined,
  explicitActiveProgramId?: string | null
): ProgramProgressItem | null {
  const entries = Object.values(programProgress || {}).filter((p) =>
    Boolean(
      p &&
        p.enrolled &&
        (p.hasJoined ||
          p.enrolledByUser ||
          (p.completedWorkoutIds && p.completedWorkoutIds.length > 0) ||
          (p.progressPercent && p.progressPercent > 0))
    )
  );
  if (entries.length === 0) return null;

  const targetNorm = explicitActiveProgramId
    ? normalizeProgramCatalogKey(explicitActiveProgramId)
    : "";

  if (targetNorm) {
    const matched = entries.find((item) => {
      const idNorm = normalizeProgramCatalogKey(item.programId);
      return item.programId === explicitActiveProgramId || idNorm === targetNorm;
    });
    if (matched) return matched;
  }

  return [...entries].sort(
    (a, b) => new Date(b?.lastStoppedAt || 0).getTime() - new Date(a?.lastStoppedAt || 0).getTime()
  )[0];
}
