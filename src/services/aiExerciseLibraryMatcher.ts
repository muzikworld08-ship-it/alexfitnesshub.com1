import { isMediaUrlConflictingWithExercise } from "../utils/exerciseMatching";
import type { AiChallengeConfig, AiChallengeLevel } from "../types/aiChallenge";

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
  locationSuitability?: string;
  gifUrl?: string;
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
}

export interface EligibleExerciseRecord {
  id: string;
  name: string;
  equipment: string;
  equipmentList: string[];
  muscleGroup: string;
  category: string;
  categories: string[];
  difficulty: AiChallengeLevel;
  gifUrl: string;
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
  userInjuries: string[];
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

const BODYWEIGHT_TOKENS = new Set([
  "",
  "none",
  "bodyweight",
  "body weight",
  "no equipment",
  "mat",
  "yoga mat",
  "floor",
]);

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
export function resolveVerifiedExerciseGif(record: RawLibraryExercise): {
  gifUrl: string;
  imageUrl: string;
  conflicting: boolean;
} {
  const name = String(record.name || record.exerciseName || "").trim();
  const candidates = [
    record.customMediaUrl,
    record.gifUrl,
    record.imageUrl,
    record.originalUrlOrBase64,
  ];
  const validUrl = candidates.find(isValidRealMediaUrl) || "";
  if (!validUrl) {
    return { gifUrl: "", imageUrl: "", conflicting: false };
  }
  if (name && isMediaUrlConflictingWithExercise(name, validUrl)) {
    return { gifUrl: "", imageUrl: "", conflicting: true };
  }
  const imageUrl = isValidRealMediaUrl(record.imageUrl) ? record.imageUrl : validUrl;
  return { gifUrl: validUrl, imageUrl, conflicting: false };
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

function isEquipmentCompatible(
  exEquipment: string[],
  userEquipment: string[],
  location: "home" | "gym" | "both"
): boolean {
  const normalizedEx = exEquipment.length > 0 ? exEquipment : ["bodyweight"];
  const isPureBodyweight = normalizedEx.every((eq) => BODYWEIGHT_TOKENS.has(eq));
  if (isPureBodyweight) return true;

  if (location === "gym") return true;

  const normalizedUser = userEquipment.map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (normalizedUser.length === 0) {
    // Home user with no equipment: allow only bodyweight/floor movements
    return false;
  }

  // Reject gym-only machines unless the user explicitly listed that machine
  for (const eq of normalizedEx) {
    const isGymOnly = GYM_ONLY_KEYWORDS.some((kw) => eq.includes(kw));
    if (isGymOnly) {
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
  };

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

    // 4. Real GIF / media validation (with anti-collision guard)
    const media = resolveVerifiedExerciseGif(raw);
    if (media.conflicting) {
      rejectedSummary.conflictingMedia += 1;
      continue;
    }
    if (!media.gifUrl) {
      rejectedSummary.missingGif += 1;
      continue;
    }

    // 5. Location compatibility
    const tagLocs = (approvedTag?.locations || []).map((l) => String(l || "").toLowerCase()).filter(Boolean);
    const exLoc = String(raw.locationSuitability || "").trim().toLowerCase();
    if (effectiveLocation !== "both") {
      if (tagLocs.length > 0 && !tagLocs.includes("both") && !tagLocs.includes(effectiveLocation)) {
        rejectedSummary.locationMismatch += 1;
        continue;
      }
      if (tagLocs.length === 0 && (exLoc === "home" || exLoc === "gym") && exLoc !== effectiveLocation) {
        rejectedSummary.locationMismatch += 1;
        continue;
      }
    }

    // 6. Level compatibility (conservative: beginners skip advanced-only exercises)
    const tagLevels = (approvedTag?.levels || []).map((l) => String(l || "").toLowerCase()).filter(Boolean);
    const exDifficulty = normalizeDifficulty(raw.difficulty);
    if (tagLevels.length > 0 && !tagLevels.includes(input.userLevel)) {
      rejectedSummary.levelMismatch += 1;
      continue;
    }
    if (tagLevels.length === 0 && input.userLevel === "beginner" && exDifficulty === "advanced") {
      rejectedSummary.levelMismatch += 1;
      continue;
    }

    // 7. Equipment compatibility
    const equipmentList = normalizeEquipmentList(approvedTag?.equipment || raw.equipment);
    if (!isEquipmentCompatible(equipmentList, effectiveEquipment, effectiveLocation)) {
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
      muscleGroup: muscleGroup.slice(0, 80),
      category: String(raw.category || categories[0] || "General").slice(0, 60),
      categories,
      difficulty: exDifficulty,
      gifUrl: media.gifUrl,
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
    difficulty: ex.difficulty,
  }));

  return { eligible, eligibleMap, promptCatalog, rejectedSummary };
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

