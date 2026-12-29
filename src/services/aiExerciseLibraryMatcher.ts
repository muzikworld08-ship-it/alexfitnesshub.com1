import { isMediaUrlConflictingWithExercise } from "../utils/exerciseMatching";
import {
  isAudienceVisibleToUser,
  normalizeContentAudience,
  resolveItemAudience,
  type ContentAudience,
} from "../utils/audienceFilter";
import type { AiChallengeConfig, AiChallengeLevel } from "../types/aiChallenge";

export const EXACT_WORKOUT_COACH_SYSTEM_INSTRUCTION =
  "You are a fitness coach. Use ONLY exercises from the provided list. Never add or substitute equipment. Match the user's location, equipment, gender audience, goal, level, duration and injuries. If the list cannot satisfy the request, say so instead of inventing exercises.";

export interface RawLibraryExercise {
  id: string;
  exerciseId?: string;
  name?: string;
  exerciseName?: string;
  equipment?: string | string[];
  muscleGroups?: string[];
  muscleGroup?: string;
  category?: string;
  categories?: string[];
  difficulty?: string;
  level?: string;
  locationSuitability?: string;
  location?: string | string[];
  audience?: string;
  genderSuitability?: string;
  womenCategories?: string[];
  gifUrl?: string;
  maleGifUrl?: string;
  femaleGifUrl?: string;
  maleMediaType?: "image" | "video";
  femaleMediaType?: "image" | "video";
  customMediaUrl?: string;
  imageUrl?: string;
  originalUrlOrBase64?: string;
  instructions?: string[];
  recommendedSets?: string;
  recommendedReps?: string;
  restSeconds?: number;
  isDeleted?: boolean;
  deleted?: boolean;
  isArchived?: boolean;
  archived?: boolean;
  isHidden?: boolean;
  hidden?: boolean;
}

export interface SafetyTagSnapshot {
  exerciseId: string;
  locations?: string[];
  levels?: string[];
  injuryFlags?: string[];
  status?: "pending" | "approved" | "rejected";
  aiEnabled?: boolean;
  equipment?: string;
  audience?: string;
}

export interface EligibleExerciseRecord {
  id: string;
  name: string;
  equipment: string;
  equipmentList: string[];
  location?: "home" | "gym" | "both";
  audience?: ContentAudience;
  muscleGroup: string;
  category: string;
  categories: string[];
  difficulty: AiChallengeLevel;
  level?: AiChallengeLevel;
  gifUrl: string;
  maleGifUrl?: string;
  femaleGifUrl?: string;
  imageUrl: string;
  recommendedSets?: string;
  recommendedReps?: string;
  restSeconds?: number;
}

export interface CompactPromptExercise {
  id: string;
  name: string;
  muscleGroup: string;
  category: string;
  equipment: string;
  location: "home" | "gym" | "both";
  audience: ContentAudience;
  level: AiChallengeLevel;
  difficulty: AiChallengeLevel;
}

export interface ExerciseFilterRejectionSummary {
  deletedOrHidden: number;
  missingGif: number;
  conflictingMedia: number;
  disabledByAdmin: number;
  notInAllowlist: number;
  excludedByChallenge: number;
  injuryFlagged: number;
  locationMismatch: number;
  equipmentMismatch: number;
  levelMismatch: number;
  audienceMismatch: number;
}

export interface FilterEligibleExercisesInput {
  library: RawLibraryExercise[];
  deletedIds?: string[];
  safetyTagsMap?: Map<string, SafetyTagSnapshot>;
  challengeConfig?: Partial<AiChallengeConfig> | null;
  challengeEnvironment?: "home" | "gym" | "both";
  userLocation: "home" | "gym" | "both";
  userEquipment: string[];
  userLevel: AiChallengeLevel;
  userGender?: string;
  userInjuries: string[];
  requireGif?: boolean;
  maxPromptExercises?: number;
}

export interface FilterEligibleExercisesResult {
  eligible: EligibleExerciseRecord[];
  eligibleMap: Map<string, EligibleExerciseRecord>;
  promptCatalog: CompactPromptExercise[];
  rejectedSummary: ExerciseFilterRejectionSummary;
}

export interface RawAiSelectedDrill {
  exerciseId?: unknown;
  sets?: unknown;
  reps?: unknown;
  restSeconds?: unknown;
  note?: unknown;
}

export interface HydratedAiDrill {
  exerciseId: string;
  exerciseName: string;
  equipment: string;
  muscleGroup: string;
  gifUrl: string;
  imageUrl: string;
  sets: number;
  reps: string;
  restSeconds: number;
  note: string;
}

const GYM_ONLY_KEYWORDS = [
  "cable",
  "smith machine",
  "leg press",
  "lat pulldown",
  "hack squat",
  "pec deck",
  "chest press machine",
  "seated row machine",
  "leg extension",
  "leg curl machine",
  "calf raise machine",
  "assisted pull-up",
  "preacher curl machine",
];

const DISALLOWED_FOR_NO_EQUIPMENT_KEYWORDS = [
  "dumbbell",
  "barbell",
  "kettlebell",
  "band",
  "resistance band",
  "loop band",
  "mini band",
  "machine",
  "bench",
  "pull-up bar",
  "pullup bar",
  "chin-up bar",
  "bar",
  "cable",
  "smith",
  "leg press",
  "lat pulldown",
  "hack squat",
  "pec deck",
  "trx",
  "suspension",
  "ring",
  "medicine ball",
  "stability ball",
  "swiss ball",
  "bosu",
  "plate",
  "weight",
  "rack",
  "box",
  "step",
  "chair",
  "table",
  "rope",
  "jump rope",
  "sled",
  "foam roller",
  "erg",
  "rower",
  "treadmill",
  "bike",
  "elliptical",
];

const BODYWEIGHT_TOKENS = new Set([
  "",
  "none",
  "no equipment",
  "bodyweight",
  "body weight",
  "bodyweight only",
  "mat",
  "yoga mat",
  "floor",
  "floor mat",
]);

/**
 * Checks whether an exercise name or equipment list actually requires equipment.
 * Strict: used to guarantee "No equipment" plans never leak dumbbells, bands, machines, bench, or pull-up bar.
 */
export function isStrictlyBodyweightOnly(
  equipmentList: string[],
  exerciseName: string = ""
): boolean {
  const normalizedEq = (equipmentList.length > 0 ? equipmentList : ["bodyweight"]).map((e) =>
    String(e || "").trim().toLowerCase()
  );
  for (const eq of normalizedEq) {
    if (BODYWEIGHT_TOKENS.has(eq)) continue;
    return false;
  }
  const lowerName = exerciseName.toLowerCase();
  const NAME_EQUIPMENT_TERMS = [
    "dumbbell",
    "barbell",
    "kettlebell",
    "cable",
    "smith machine",
    "leg press",
    "lat pulldown",
    "pec deck",
    "resistance band",
    "banded",
    "pull-up",
    "pullup",
    "chin-up",
    "chinup",
    "hanging",
    "bench press",
    "incline bench",
    "decline bench",
    "ez bar",
    "trap bar",
    "trx",
    "suspension",
    "medicine ball",
    "swiss ball",
    "stability ball",
    "jump rope",
    "treadmill",
    "stationary bike",
    "elliptical",
    "rowing machine",
    "preacher curl",
    "machine",
    "table inverted row",
    "seated row",
  ];
  if (NAME_EQUIPMENT_TERMS.some((term) => lowerName.includes(term))) {
    // Allow explicit floor/bodyweight push-up variants or bodyweight exercises mentioning nothing external
    if (!lowerName.includes("bodyweight") && !lowerName.includes("wall ")) {
      return false;
    }
    if (
      ["dumbbell", "barbell", "kettlebell", "cable", "machine", "band", "bench", "pull-up", "pullup"].some((hard) =>
        lowerName.includes(hard)
      )
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Validates that a media URL is a genuine stored asset or HTTPS/HTTP URL (never placeholder or invented).
 */
export function isValidRealMediaUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower === "none" ||
    lower === "null" ||
    lower === "undefined" ||
    lower === "deleted" ||
    lower.includes("placeholder") ||
    lower.startsWith("data:image/svg")
  ) {
    return false;
  }
  return (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("http://") ||
    trimmed.startsWith("/assets/") ||
    trimmed.startsWith("/api/cdn-image")
  );
}

/**
 * Extracts the authoritative existing GIF/media URL for an exercise record and rejects conflicting pairings.
 */
export function resolveVerifiedExerciseGif(
  record: RawLibraryExercise,
  userGender?: string | null
): {
  gifUrl: string;
  maleGifUrl?: string;
  femaleGifUrl?: string;
  imageUrl: string;
  conflicting: boolean;
} {
  const name = String(record.name || record.exerciseName || "").trim();
  const maleGifUrl = isValidRealMediaUrl(record.maleGifUrl) ? record.maleGifUrl.trim() : undefined;
  const femaleGifUrl = isValidRealMediaUrl(record.femaleGifUrl) ? record.femaleGifUrl.trim() : undefined;
  const normGender = String(userGender || "").trim().toLowerCase();
  const preferredGenderUrl =
    (normGender === "female" || normGender === "woman" || normGender === "women") && femaleGifUrl
      ? femaleGifUrl
      : (normGender === "male" || normGender === "man" || normGender === "men") && maleGifUrl
      ? maleGifUrl
      : undefined;

  const candidates = [
    preferredGenderUrl,
    record.customMediaUrl,
    record.gifUrl,
    maleGifUrl,
    femaleGifUrl,
    record.imageUrl,
    record.originalUrlOrBase64,
  ];
  const validUrl = candidates.find(isValidRealMediaUrl) || "";
  if (!validUrl) {
    return { gifUrl: "", maleGifUrl, femaleGifUrl, imageUrl: "", conflicting: false };
  }
  if (name && isMediaUrlConflictingWithExercise(name, validUrl)) {
    return { gifUrl: "", maleGifUrl, femaleGifUrl, imageUrl: "", conflicting: true };
  }
  const imageUrl = isValidRealMediaUrl(record.imageUrl) ? record.imageUrl : validUrl;
  return { gifUrl: validUrl, maleGifUrl, femaleGifUrl, imageUrl, conflicting: false };
}

function normalizeEquipmentList(raw: string | string[] | undefined): string[] {
  if (Array.isArray(raw)) {
    return raw.map((e) => String(e || "").trim().toLowerCase()).filter(Boolean);
  }
  if (typeof raw === "string" && raw.trim()) {
    return raw
      .split(/[,;/]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
  }
  return ["bodyweight"];
}

function normalizeDifficulty(raw?: string): AiChallengeLevel {
  const lower = String(raw || "").trim().toLowerCase();
  if (lower.includes("adv")) return "advanced";
  if (lower.includes("int")) return "intermediate";
  return "beginner";
}

export function isEquipmentCompatible(
  exEquipment: string[],
  userEquipment: string[],
  location: "home" | "gym" | "both",
  exerciseName: string = ""
): boolean {
  const normalizedEx = exEquipment.length > 0 ? exEquipment : ["bodyweight"];
  const normalizedUser = userEquipment
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e && e !== "none" && e !== "no equipment" && e !== "bodyweight" && e !== "bodyweight only");

  const userSelectedNoEquipment = normalizedUser.length === 0;
  if (userSelectedNoEquipment && location !== "gym") {
    return isStrictlyBodyweightOnly(normalizedEx, exerciseName);
  }
  if (
    userEquipment.some((e) => {
      const low = e.trim().toLowerCase();
      return low === "none" || low === "no equipment" || low === "bodyweight only";
    }) &&
    userSelectedNoEquipment
  ) {
    return isStrictlyBodyweightOnly(normalizedEx, exerciseName);
  }

  const isPureBodyweight = isStrictlyBodyweightOnly(normalizedEx, exerciseName);
  if (isPureBodyweight) return true;

  if (location === "gym" && userSelectedNoEquipment) return true;

  // Reject any gym-only machine or disallowed equipment unless the user explicitly selected it
  for (const eq of normalizedEx) {
    if (BODYWEIGHT_TOKENS.has(eq)) continue;
    const isGymOnly = GYM_ONLY_KEYWORDS.some((kw) => eq.includes(kw));
    if (isGymOnly) {
      const userHasIt = normalizedUser.some((ue) => eq.includes(ue) || ue.includes(eq));
      if (!userHasIt) return false;
    }
    const isDisallowed = DISALLOWED_FOR_NO_EQUIPMENT_KEYWORDS.some((kw) => eq.includes(kw));
    if (isDisallowed) {
      const userHasIt = normalizedUser.some((ue) => eq.includes(ue) || ue.includes(eq));
      if (!userHasIt) return false;
    }
  }

  // Every required non-bodyweight piece must match user's available equipment
  return normalizedEx.every((eq) => {
    if (BODYWEIGHT_TOKENS.has(eq)) return true;
    return normalizedUser.some((ue) => eq.includes(ue) || ue.includes(eq));
  });
}

function intersectEquipmentAllowance(
  userEquipment: string[],
  adminAllowedEquipment: string[] | undefined,
  location: "home" | "gym" | "both"
): string[] {
  const cleanUser = userEquipment.map((e) => e.trim().toLowerCase()).filter(Boolean);
  const cleanAdmin = (adminAllowedEquipment || []).map((e) => e.trim().toLowerCase()).filter(Boolean);

  if (cleanAdmin.length === 0) return cleanUser;
  if (location === "gym" && cleanUser.length === 0) return cleanAdmin;
  if (cleanUser.length === 0) return [];

  return cleanUser.filter((ue) =>
    cleanAdmin.some((ae) => ae === ue || ae.includes(ue) || ue.includes(ae))
  );
}

/**
 * Filters the existing exercise library strictly according to admin challenge rules,
 * admin safety tags (including aiEnabled), real verified GIF presence, and user preferences.
 */
export function filterEligibleExercisesForChallenge(
  input: FilterEligibleExercisesInput
): FilterEligibleExercisesResult {
  const rejectedSummary: ExerciseFilterRejectionSummary = {
    deletedOrHidden: 0,
    missingGif: 0,
    conflictingMedia: 0,
    disabledByAdmin: 0,
    notInAllowlist: 0,
    excludedByChallenge: 0,
    injuryFlagged: 0,
    locationMismatch: 0,
    equipmentMismatch: 0,
    levelMismatch: 0,
    audienceMismatch: 0,
  };
  const requireGif = input.requireGif !== false;

  const deletedSet = new Set((input.deletedIds || []).map((id) => String(id || "").trim().toLowerCase()));
  const allowlistOnly = input.challengeConfig?.exerciseSelectionMode === "allowlist_only";
  const allowlistSet = new Set(
    (input.challengeConfig?.approvedExerciseIds || []).map((id) => String(id || "").trim())
  );
  const excludedSet = new Set(
    (input.challengeConfig?.excludedExerciseIds || []).map((id) => String(id || "").trim())
  );
  const injurySet = new Set(
    (input.userInjuries || [])
      .map((i) => String(i || "").trim().toLowerCase())
      .filter((i) => i && i !== "none")
  );
  const preferredCategories = (input.challengeConfig?.exerciseCategories || [])
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);

  // Admin environment constrains user location if admin restricted challenge to home-only or gym-only
  const effectiveLocation: "home" | "gym" | "both" =
    input.challengeEnvironment === "home"
      ? "home"
      : input.challengeEnvironment === "gym"
      ? "gym"
      : input.userLocation;

  const effectiveEquipment = intersectEquipmentAllowance(
    input.userEquipment,
    input.challengeConfig?.allowedEquipment,
    effectiveLocation
  );

  const eligible: EligibleExerciseRecord[] = [];
  const eligibleMap = new Map<string, EligibleExerciseRecord>();
  const seenIds = new Set<string>();

  for (const raw of input.library || []) {
    if (!raw || typeof raw !== "object") continue;
    const id = String(raw.id || raw.exerciseId || "").trim();
    const name = String(raw.name || raw.exerciseName || "").trim();
    if (!id || !name || seenIds.has(id)) continue;
    seenIds.add(id);

    // 1. Deleted / archived / hidden check
    if (
      deletedSet.has(id.toLowerCase()) ||
      raw.isDeleted === true ||
      raw.deleted === true ||
      raw.isArchived === true ||
      raw.archived === true ||
      raw.isHidden === true ||
      raw.hidden === true
    ) {
      rejectedSummary.deletedOrHidden += 1;
      continue;
    }

    // 2. Admin challenge pool rules
    if (allowlistOnly && !allowlistSet.has(id)) {
      rejectedSummary.notInAllowlist += 1;
      continue;
    }
    if (excludedSet.has(id)) {
      rejectedSummary.excludedByChallenge += 1;
      continue;
    }

    // 3. Admin safety tag checks (aiEnabled=false, rejected status, injuryFlags)
    const tag = input.safetyTagsMap?.get(id);
    if (tag && (tag.aiEnabled === false || tag.status === "rejected")) {
      rejectedSummary.disabledByAdmin += 1;
      continue;
    }

    const approvedTag = tag && tag.status === "approved" ? tag : undefined;
    if (approvedTag && injurySet.size > 0) {
      const flags = (approvedTag.injuryFlags || []).map((f) => String(f || "").trim().toLowerCase());
      if (flags.some((f) => injurySet.has(f))) {
        rejectedSummary.injuryFlagged += 1;
        continue;
      }
    }

    // 4. Real GIF / media validation (with anti-collision guard & gender GIF resolution)
    const media = resolveVerifiedExerciseGif(raw, input.userGender);
    if (media.conflicting) {
      rejectedSummary.conflictingMedia += 1;
      continue;
    }
    if (requireGif && !media.gifUrl) {
      rejectedSummary.missingGif += 1;
      continue;
    }

    // 4b. Gender audience compatibility (Female sees Female+Everyone; Male sees Male+Everyone)
    const exAudience: ContentAudience = approvedTag?.audience
      ? normalizeContentAudience(approvedTag.audience)
      : resolveItemAudience(raw);
    if (input.userGender && !isAudienceVisibleToUser(exAudience, input.userGender, false)) {
      rejectedSummary.audienceMismatch += 1;
      continue;
    }

    // 5. Location compatibility
    const tagLocs = (approvedTag?.locations || []).map((l) => String(l || "").toLowerCase()).filter(Boolean);
    const rawLocVal = Array.isArray(raw.location)
      ? raw.location.join(",")
      : String(raw.locationSuitability || raw.location || "");
    const exLocRaw = rawLocVal.trim().toLowerCase();
    const resolvedLocation: "home" | "gym" | "both" =
      tagLocs.includes("both") || (tagLocs.includes("home") && tagLocs.includes("gym")) || exLocRaw.includes("both")
        ? "both"
        : tagLocs.includes("gym") || exLocRaw === "gym"
        ? "gym"
        : tagLocs.includes("home") || exLocRaw === "home"
        ? "home"
        : "both";
    if (effectiveLocation !== "both") {
      if (tagLocs.length > 0 && !tagLocs.includes("both") && !tagLocs.includes(effectiveLocation)) {
        rejectedSummary.locationMismatch += 1;
        continue;
      }
      if (tagLocs.length === 0 && (resolvedLocation === "home" || resolvedLocation === "gym") && resolvedLocation !== effectiveLocation) {
        rejectedSummary.locationMismatch += 1;
        continue;
      }
    }

    // 6. Level compatibility (conservative: beginners skip advanced-only exercises)
    const tagLevels = (approvedTag?.levels || []).map((l) => String(l || "").toLowerCase()).filter(Boolean);
    const exDifficulty = normalizeDifficulty(raw.difficulty || raw.level);
    if (tagLevels.length > 0 && !tagLevels.includes(input.userLevel)) {
      rejectedSummary.levelMismatch += 1;
      continue;
    }
    if (tagLevels.length === 0 && input.userLevel === "beginner" && exDifficulty === "advanced") {
      rejectedSummary.levelMismatch += 1;
      continue;
    }

    // 7. Strict Equipment compatibility (no-equipment = bodyweight only)
    const equipmentList = normalizeEquipmentList(approvedTag?.equipment || raw.equipment);
    if (!isEquipmentCompatible(equipmentList, effectiveEquipment, effectiveLocation, name)) {
      rejectedSummary.equipmentMismatch += 1;
      continue;
    }

    const categories = Array.isArray(raw.categories) && raw.categories.length > 0
      ? raw.categories.map((c) => String(c || "").trim()).filter(Boolean)
      : raw.category
      ? [String(raw.category).trim()]
      : ["General"];
    const muscleGroup = Array.isArray(raw.muscleGroups) && raw.muscleGroups.length > 0
      ? raw.muscleGroups.join(", ")
      : String(raw.muscleGroup || raw.category || "Full Body").trim();

    const record: EligibleExerciseRecord = {
      id,
      name: name.slice(0, 120),
      equipment: equipmentList.join(", ").slice(0, 80),
      equipmentList,
      location: resolvedLocation,
      audience: exAudience,
      muscleGroup: muscleGroup.slice(0, 80),
      category: String(raw.category || categories[0] || "General").slice(0, 60),
      categories,
      difficulty: exDifficulty,
      level: exDifficulty,
      gifUrl: media.gifUrl,
      ...(media.maleGifUrl ? { maleGifUrl: media.maleGifUrl } : {}),
      ...(media.femaleGifUrl ? { femaleGifUrl: media.femaleGifUrl } : {}),
      imageUrl: media.imageUrl,
      ...(raw.recommendedSets ? { recommendedSets: String(raw.recommendedSets).slice(0, 24) } : {}),
      ...(raw.recommendedReps ? { recommendedReps: String(raw.recommendedReps).slice(0, 32) } : {}),
      ...(typeof raw.restSeconds === "number" ? { restSeconds: raw.restSeconds } : {}),
    };

    eligible.push(record);
    eligibleMap.set(id, record);
  }

  // Prioritize exercises matching challenge categories when sending the compact prompt catalog
  const sortedForPrompt = [...eligible].sort((a, b) => {
    if (preferredCategories.length === 0) return 0;
    const aMatch = a.categories.some((c) => preferredCategories.includes(c.toLowerCase())) ||
      preferredCategories.includes(a.category.toLowerCase()) ||
      preferredCategories.some((pc) => a.muscleGroup.toLowerCase().includes(pc));
    const bMatch = b.categories.some((c) => preferredCategories.includes(c.toLowerCase())) ||
      preferredCategories.includes(b.category.toLowerCase()) ||
      preferredCategories.some((pc) => b.muscleGroup.toLowerCase().includes(pc));
    if (aMatch === bMatch) return 0;
    return aMatch ? -1 : 1;
  });

  const cap = Math.max(10, Math.min(200, input.maxPromptExercises || 140));
  const promptCatalog: CompactPromptExercise[] = sortedForPrompt.slice(0, cap).map((ex) => ({
    id: ex.id,
    name: ex.name,
    muscleGroup: ex.muscleGroup,
    category: ex.category,
    equipment: ex.equipment,
    location: ex.location,
    audience: ex.audience,
    level: ex.level,
    difficulty: ex.difficulty,
  }));

  return { eligible, eligibleMap, promptCatalog, rejectedSummary };
}

export interface PlanValidationResult {
  valid: boolean;
  cannotSatisfy?: boolean;
  reason?: string;
  errors: string[];
  invalidIds: string[];
  equipmentViolations: string[];
}

/**
 * Post-generation validator: rejects ANY AI-generated plan containing unknown exercise IDs,
 * exercises outside the filtered allowlist, or equipment violations (e.g., non-bodyweight drills
 * when user chose no equipment).
 */
export function validateGeneratedPlanStrictly(params: {
  parsed: any;
  eligibleMap: Map<string, EligibleExerciseRecord>;
  userEquipment: string[];
  userLocation: "home" | "gym" | "both";
  minTrainingDays?: number;
}): PlanValidationResult {
  const errors: string[] = [];
  const invalidIds: string[] = [];
  const equipmentViolations: string[] = [];

  if (!params.parsed || typeof params.parsed !== "object") {
    return { valid: false, errors: ["Response was not a valid JSON object."], invalidIds, equipmentViolations };
  }

  if (params.parsed.cannotSatisfy === true) {
    return {
      valid: false,
      cannotSatisfy: true,
      reason: String(params.parsed.reason || "The available exercise list cannot satisfy this request."),
      errors: [String(params.parsed.reason || "Exercise list cannot satisfy request.")],
      invalidIds,
      equipmentViolations,
    };
  }

  const rawDays = Array.isArray(params.parsed.days) ? params.parsed.days : [];
  if (rawDays.length === 0) {
    return { valid: false, errors: ["Plan returned zero days."], invalidIds, equipmentViolations };
  }

  let trainingDays = 0;
  for (let dIdx = 0; dIdx < rawDays.length; dIdx++) {
    const day = rawDays[dIdx];
    const isRecovery = day?.isRecoveryDay === true;
    const drills = Array.isArray(day?.drills) ? day.drills : [];
    if (isRecovery) continue;
    if (drills.length === 0) {
      errors.push(`Day ${dIdx + 1} is marked as a training day but has zero exercises.`);
      continue;
    }
    trainingDays += 1;
    const seenInDay = new Set<string>();
    for (const dr of drills) {
      const eid = String(dr?.exerciseId || "").trim();
      if (!eid) {
        invalidIds.push(`day${dIdx + 1}:(empty)`);
        errors.push(`Day ${dIdx + 1} contains a drill with a missing exerciseId.`);
        continue;
      }
      if (seenInDay.has(eid)) {
        errors.push(`Day ${dIdx + 1} duplicates exerciseId "${eid}".`);
        continue;
      }
      seenInDay.add(eid);
      const match = params.eligibleMap.get(eid);
      if (!match) {
        invalidIds.push(eid);
        errors.push(`Exercise ID "${eid}" is not in the provided verified exercise list.`);
        continue;
      }
      if (!isEquipmentCompatible(match.equipmentList, params.userEquipment, params.userLocation, match.name)) {
        equipmentViolations.push(`${match.name} (${match.equipment})`);
        errors.push(`Exercise "${match.name}" requires disallowed equipment (${match.equipment}).`);
      }
    }
  }

  if (trainingDays < (params.minTrainingDays ?? 1)) {
    errors.push(`Expected at least ${params.minTrainingDays ?? 1} valid training day(s), got ${trainingDays}.`);
  }

  return {
    valid: errors.length === 0 && invalidIds.length === 0 && equipmentViolations.length === 0,
    errors,
    invalidIds,
    equipmentViolations,
  };
}

/**
 * Validates Gemini-selected exercise IDs strictly against the eligible backend allowlist
 * and hydrates each valid drill with its authentic existing GIF URL from the database record.
 */
export function hydrateVerifiedAiDrills(
  rawDrills: RawAiSelectedDrill[],
  eligibleMap: Map<string, EligibleExerciseRecord>,
  maxDrillsPerDay = 10
): { drills: HydratedAiDrill[]; droppedIds: string[] } {
  const drills: HydratedAiDrill[] = [];
  const droppedIds: string[] = [];
  const seenDayIds = new Set<string>();

  for (const raw of (rawDrills || []).slice(0, maxDrillsPerDay + 6)) {
    if (drills.length >= maxDrillsPerDay) break;
    const eid = String(raw?.exerciseId || "").trim();
    if (!eid) {
      droppedIds.push("(empty)");
      continue;
    }
    if (seenDayIds.has(eid)) {
      droppedIds.push(`${eid}:duplicate`);
      continue;
    }
    const match = eligibleMap.get(eid);
    if (!match || !isValidRealMediaUrl(match.gifUrl)) {
      droppedIds.push(eid);
      continue;
    }
    seenDayIds.add(eid);
    drills.push({
      exerciseId: match.id,
      exerciseName: match.name,
      equipment: match.equipment,
      muscleGroup: match.muscleGroup,
      gifUrl: match.gifUrl,
      imageUrl: match.imageUrl,
      sets: Math.max(1, Math.min(8, Math.round(Number(raw?.sets) || 3))),
      reps: String(raw?.reps || match.recommendedReps || "10-12").slice(0, 32),
      restSeconds: Math.max(15, Math.min(300, Math.round(Number(raw?.restSeconds) || match.restSeconds || 60))),
      note: String(raw?.note || "").slice(0, 180),
    });
  }

  return { drills, droppedIds };
}

export interface SubstituteCandidateTarget {
  exerciseId: string;
  muscleGroup?: string;
  category?: string;
  equipment?: string;
  difficulty?: AiChallengeLevel;
}

/**
 * Deterministically ranks real-GIF replacement exercises strictly from an already-filtered Stage 3 eligible pool.
 * Excludes the current exercise and any IDs already present in the workout day.
 */
export function rankExerciseSubstitutes(
  target: SubstituteCandidateTarget,
  eligible: EligibleExerciseRecord[],
  excludeIds: string[] = [],
  maxResults = 6
): EligibleExerciseRecord[] {
  const targetId = String(target.exerciseId || "").trim().toLowerCase();
  const excluded = new Set([
    targetId,
    ...excludeIds.map((id) => String(id || "").trim().toLowerCase()).filter(Boolean),
  ]);
  const targetMuscle = String(target.muscleGroup || "").trim().toLowerCase();
  const targetCat = String(target.category || "").trim().toLowerCase();
  const targetEq = String(target.equipment || "").trim().toLowerCase();
  const targetDiff = target.difficulty;

  const scored: Array<{ rec: EligibleExerciseRecord; score: number }> = [];

  for (const rec of eligible) {
    if (excluded.has(rec.id.trim().toLowerCase())) continue;
    let score = 0;
    const recMuscle = String(rec.muscleGroup || "").toLowerCase();
    const recCat = String(rec.category || "").toLowerCase();
    const recEq = String(rec.equipment || "").toLowerCase();

    if (targetMuscle && recMuscle && (recMuscle === targetMuscle || recMuscle.includes(targetMuscle) || targetMuscle.includes(recMuscle))) {
      score += 50;
    }
    if (targetCat && (recCat === targetCat || rec.categories.some((c) => c.toLowerCase() === targetCat))) {
      score += 25;
    }
    if (targetDiff && rec.difficulty === targetDiff) {
      score += 15;
    }
    if (targetEq && recEq === targetEq) {
      score += 10;
    }
    if (rec.gifUrl && /^https?:\/\//i.test(rec.gifUrl)) {
      score += 1;
    }
    scored.push({ rec, score });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.rec.name.localeCompare(b.rec.name))
    .slice(0, Math.max(1, maxResults))
    .map((entry) => entry.rec);
}

