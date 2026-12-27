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
  badgeLabel: string;
  headlineReason: string;
  reasons: string[];
}

export interface TrainingRecommendationResult {
  profile: NormalizedOnboardingProfile;
  profileSummaryChips: string[];
  primaryRecommendation: ProgramRecommendation | null;
  bestFreeOption: ProgramRecommendation | null;
  alternatives: ProgramRecommendation[];
  allRanked: ProgramRecommendation[];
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
    goalLower.includes("belly")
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
    user?.sessionLength || user?.workoutAvailability?.sessionLength || "30–40 min"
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

  const injuryText = injuries.join(" ").toLowerCase();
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
    injuries: injuries.filter((i) => !/^none$/i.test(String(i || "").trim())),
    hasPostureOrBackFocus,
  };
}

function buildProgramRecommendation(
  program: ProgramCatalogEntry,
  profile: NormalizedOnboardingProfile,
  isPaidMember: boolean
): ProgramRecommendation {
  const canonicalId = normalizeProgramCatalogKey(program.id || program.programId);
  const env = resolveProgramEnvironment(program);
  const isFree = isCatalogEntryFree(program);
  const isUnlocked = isFree || isPaidMember;
  const reasons: string[] = [];
  let score = 40;

  // 1. Training location compatibility (strong deterministic weight)
  if (env === profile.location) {
    score += 28;
    reasons.push(
      profile.location === "home"
        ? "Built specifically for your Home training preference"
        : "Designed around your Gym equipment preference"
    );
  } else if (env === "both") {
    score += 18;
    reasons.push(`Adapts smoothly to ${profile.locationLabel} workouts`);
  } else {
    score -= 22;
  }

  // 2. Experience level fit
  const diffLower = String(program.difficulty || "").toLowerCase();
  if (profile.experienceLevel === "beginner") {
    if (diffLower.includes("beginner") || canonicalId === "free_foundation_workout") {
      score += 20;
      reasons.push("Beginner-friendly pacing so you build confidence safely");
    } else if (diffLower.includes("all")) {
      score += 12;
      reasons.push("Scalable intensity that starts smoothly at a beginner level");
    } else if (diffLower.includes("advanced")) {
      score -= 18;
    }
  } else if (profile.experienceLevel === "intermediate") {
    if (diffLower.includes("intermediate") || diffLower.includes("all")) {
      score += 16;
      reasons.push("Matches your intermediate training experience and progression pace");
    }
  } else {
    if (
      canonicalId === "immortal_90" ||
      canonicalId === "hybrid_warrior_180" ||
      diffLower.includes("advanced")
    ) {
      score += 18;
      reasons.push("Delivers higher weekly volume suited for advanced athletes");
    } else if (canonicalId === "free_foundation_workout") {
      score -= 10;
    }
  }

  // 3. Fitness goal alignment
  if (profile.goalKey === "fat_loss") {
    if (canonicalId === "belly_fat_shred") {
      score += 24;
      reasons.push(`Directly targets your "${profile.goal}" goal with metabolic core & cardio circuits`);
    } else if (canonicalId === "home_180" || canonicalId === "free_foundation_workout") {
      score += 14;
      reasons.push(`Supports steady calorie burn aligned with "${profile.goal}"`);
    }
  } else if (profile.goalKey === "muscle") {
    if (canonicalId === "immortal_90") {
      score += 26;
      reasons.push(`Structured hypertrophy split aligned with your "${profile.goal}" goal`);
    } else if (canonicalId === "hybrid_warrior_180") {
      score += 18;
      reasons.push("Builds compound strength and athletic power");
    } else if (canonicalId === "home_180" && profile.location === "home") {
      score += 16;
      reasons.push("Progressive bodyweight strength cycle for lean muscle at home");
    }
  } else if (profile.goalKey === "tone") {
    if (canonicalId === "women_confidence") {
      score += 24;
      reasons.push(`Focuses on sculpting, lower-body strength & tone for "${profile.goal}"`);
    } else if (canonicalId === "home_180" || canonicalId === "belly_fat_shred") {
      score += 14;
      reasons.push("Tones full body while protecting posture and waist definition");
    }
  } else if (profile.goalKey === "mobility") {
    if (canonicalId === "posture_vitality" || canonicalId === "lifestyle_academy") {
      score += 26;
      reasons.push("Prioritizes spinal alignment, joint longevity & mobility");
    }
  } else if (profile.goalKey === "endurance") {
    if (canonicalId === "hybrid_warrior_180" || canonicalId === "belly_fat_shred") {
      score += 20;
      reasons.push("Elevates conditioning, stamina, and weekly work capacity");
    }
  }

  // 4. Equipment & schedule availability
  if (profile.location === "home" && profile.noEquipment) {
    if (canonicalId === "home_180" || canonicalId === "free_foundation_workout" || canonicalId === "posture_vitality") {
      score += 12;
      reasons.push("Zero equipment required — train right where you are");
    } else if (env === "gym") {
      score -= 12;
    }
  } else if (profile.equipment.length > 0 && env !== "home") {
    score += 6;
    reasons.push(`Uses available equipment (${profile.equipment.slice(0, 2).join(", ")})`);
  }

  if (profile.daysPerWeek <= 3) {
    if (canonicalId === "free_foundation_workout" || canonicalId === "posture_vitality" || canonicalId === "lifestyle_academy") {
      score += 8;
      reasons.push(`Fits cleanly into ${profile.daysPerWeek} training days/week`);
    }
  } else if (profile.daysPerWeek >= 5) {
    if (canonicalId === "immortal_90" || canonicalId === "home_180" || canonicalId === "belly_fat_shred" || canonicalId === "women_confidence") {
      score += 7;
      reasons.push(`Takes full advantage of your ${profile.daysPerWeek} days/week commitment`);
    }
  }

  if (profile.sessionMinutes <= 25 && (canonicalId === "free_foundation_workout" || canonicalId === "posture_vitality")) {
    score += 6;
    reasons.push(`Time-efficient sessions tailored to ${profile.sessionLength}`);
  }

  // 5. Female / glute track & target zones
  if (profile.genderTrack === "female" && canonicalId === "women_confidence") {
    score += 14;
    if (!reasons.some((r) => r.includes("women") || r.includes("sculpt"))) {
      reasons.push("Tailored for your Women's Strength & Confidence track");
    }
  } else if (profile.genderTrack === "male" && canonicalId === "women_confidence") {
    score -= 20;
  }

  const zonesJoined = profile.targetZones.join(" ").toLowerCase();
  if ((zonesJoined.includes("abs") || zonesJoined.includes("core") || zonesJoined.includes("belly")) && canonicalId === "belly_fat_shred") {
    score += 10;
    reasons.push("Matches your Abs & Core focus zone");
  }

  // 6. Injuries / posture considerations
  if (profile.hasPostureOrBackFocus) {
    if (canonicalId === "posture_vitality") {
      score += 18;
      reasons.push(
        profile.injuries.length > 0
          ? `Joint-friendly alignment tailored around ${profile.injuries.join(", ")}`
          : "Directly strengthens posture and back support"
      );
    } else if (canonicalId === "hybrid_warrior_180" && profile.injuries.length > 0) {
      score -= 10;
    }
  }

  // 7. Gentle starter bonus when Free user & beginner home
  if (!isPaidMember && isFree && profile.experienceLevel === "beginner") {
    score += 8;
  }

  // Ensure every card has at least 2 clear, factual reasons
  if (reasons.length === 0) {
    reasons.push(`${program.duration} structured ${program.category.toLowerCase()} track`);
  }
  if (reasons.length === 1) {
    reasons.push(`Fits your ${profile.daysPerWeek} days/week schedule (${profile.sessionLength})`);
  }

  const dedupedReasons = Array.from(new Set(reasons)).slice(0, 3);
  const clampedPct = Math.min(99, Math.max(58, Math.round(score)));

  let badgeLabel = `${clampedPct}% Match`;
  if (isFree) {
    badgeLabel = "Best Free Start";
  } else if (!isUnlocked) {
    badgeLabel = `Premium Match · ${clampedPct}%`;
  } else if (clampedPct >= 90) {
    badgeLabel = `Top Match · ${clampedPct}%`;
  }

  return {
    program,
    score,
    matchPercentage: clampedPct,
    isUnlocked,
    isFree,
    badgeLabel,
    headlineReason: dedupedReasons[0],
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

  const ranked = publishedPrograms
    .map((program) => buildProgramRecommendation(program, profile, isPaidMember))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (a.program.sortOrder || 999) - (b.program.sortOrder || 999);
    });

  // For free beginners at home, prefer highlighting an immediate start OR their top structured match clearly
  const bestFreeOption = ranked.find((r) => r.isFree) || null;
  const primaryRecommendation = ranked[0] || bestFreeOption || null;
  const alternatives = ranked.filter((r) => r.program.id !== primaryRecommendation?.program.id).slice(0, 3);

  const profileSummaryChips = [
    profile.goal,
    profile.experienceLabel,
    `${profile.locationLabel} Training`,
    `${profile.daysPerWeek} Days/Wk`,
    profile.noEquipment ? "No Equipment" : profile.equipment[0] || "Standard Gear",
  ];

  return {
    profile,
    profileSummaryChips,
    primaryRecommendation,
    bestFreeOption,
    alternatives,
    allRanked: ranked,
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
