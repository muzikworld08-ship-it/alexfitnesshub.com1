import type { Exercise } from "../data/exercises";

export const LEGACY_NON_CUSTOM_EX_GIF_CUTOFF_ISO = "2026-11-19T15:30:00.000Z";

export function isCustomExerciseId(id?: string | null): boolean {
  return String(id || "").trim().startsWith("custom_ex_");
}

export function hasCustomExPrefix(keyOrId?: string | null, obj?: any): boolean {
  if (isCustomExerciseId(keyOrId)) return true;
  if (obj && typeof obj === "object") {
    if (isCustomExerciseId(obj.id) || isCustomExerciseId(obj.exerciseId)) return true;
  }
  return false;
}

export function isImportedExerciseId(keyOrId?: string | null, obj?: any): boolean {
  return !hasCustomExPrefix(keyOrId, obj);
}

export function isLegacyNonCustomExGifEntry(keyOrId?: string | null, obj?: any): boolean {
  if (!obj || typeof obj !== "object") return false;
  if (hasCustomExPrefix(keyOrId, obj)) return false;
  const updatedAt = typeof obj.updatedAt === "string" ? obj.updatedAt.trim() : "";
  return !updatedAt || updatedAt <= LEGACY_NON_CUSTOM_EX_GIF_CUTOFF_ISO;
}

export function stripMediaFields<T extends Record<string, any>>(obj: T): T {
  if (!obj || typeof obj !== "object") return obj;
  const copy: any = { ...obj };
  delete copy.customMediaUrl;
  delete copy.gifUrl;
  delete copy.imageUrl;
  delete copy.originalUrlOrBase64;
  return copy;
}

export function stripLegacyNonCustomExGifsFromSchedule(
  scheduleMap: Record<string, any>,
  ignoreTimestamp = false
): Record<string, any> {
  if (!scheduleMap || typeof scheduleMap !== "object") return scheduleMap;
  const cleanDrillList = (list: any[], dayUpdatedAt: string) => {
    if (!Array.isArray(list)) return list;
    const isLegacyDay = ignoreTimestamp || !dayUpdatedAt || dayUpdatedAt <= LEGACY_NON_CUSTOM_EX_GIF_CUTOFF_ISO;
    return list.map((d: any) => {
      if (!d || typeof d !== "object") return d;
      if (hasCustomExPrefix(d.id, d)) return d;
      const drillUpdatedAt = typeof d.updatedAt === "string" ? d.updatedAt.trim() : "";
      const isLegacy = ignoreTimestamp || (drillUpdatedAt ? drillUpdatedAt <= LEGACY_NON_CUSTOM_EX_GIF_CUTOFF_ISO : isLegacyDay);
      if (!isLegacy) return d;
      return stripMediaFields(d);
    });
  };

  const cleaned: Record<string, any> = {};
  for (const [progKey, progData] of Object.entries<any>(scheduleMap)) {
    if (!progData || typeof progData !== "object") {
      cleaned[progKey] = progData;
      continue;
    }
    const nextProg: Record<string, any> = {};
    for (const [dayKey, dayData] of Object.entries<any>(progData)) {
      if (!dayData || typeof dayData !== "object") {
        nextProg[dayKey] = dayData;
        continue;
      }
      const dayUpdatedAt = typeof dayData.updatedAt === "string" ? dayData.updatedAt.trim() : "";
      const nextDay: Record<string, any> = { ...dayData };
      if (Array.isArray(nextDay.exercises)) nextDay.exercises = cleanDrillList(nextDay.exercises, dayUpdatedAt);
      if (Array.isArray(nextDay.beginnerExercises)) nextDay.beginnerExercises = cleanDrillList(nextDay.beginnerExercises, dayUpdatedAt);
      if (Array.isArray(nextDay.intermediateExercises)) nextDay.intermediateExercises = cleanDrillList(nextDay.intermediateExercises, dayUpdatedAt);
      if (Array.isArray(nextDay.advancedExercises)) nextDay.advancedExercises = cleanDrillList(nextDay.advancedExercises, dayUpdatedAt);
      if (nextDay.levels && typeof nextDay.levels === "object") {
        const levels = { ...nextDay.levels };
        if (Array.isArray(levels.beginner)) levels.beginner = cleanDrillList(levels.beginner, dayUpdatedAt);
        if (Array.isArray(levels.intermediate)) levels.intermediate = cleanDrillList(levels.intermediate, dayUpdatedAt);
        if (Array.isArray(levels.advanced)) levels.advanced = cleanDrillList(levels.advanced, dayUpdatedAt);
        nextDay.levels = levels;
      }
      nextProg[dayKey] = nextDay;
    }
    cleaned[progKey] = nextProg;
  }
  return cleaned;
}

export interface DerivedExerciseMetadata {
  name: string;
  category: string;
  categories: string[];
  muscleGroups: string[];
  equipment: string[];
}

const UPPERCASE_WORDS = new Set(["rdl", "hiit", "ez", "db", "bb", "kb", "t"]);

export function formatExerciseTitleFromSlug(slugOrId: string): string {
  const cleaned = String(slugOrId || "")
    .trim()
    .replace(/^exercise[-_]/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";

  return cleaned
    .split(" ")
    .map((word) => {
      const lower = word.toLowerCase();
      if (UPPERCASE_WORDS.has(lower)) return lower.toUpperCase();
      if (/^\d+$/.test(word)) return word;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

export function deriveExerciseNameFromEntry(key: string, val: Record<string, any>): string {
  if (!val || typeof val !== "object") return "";
  const explicit = String(val.name || val.exerciseName || "").trim();
  if (explicit) return explicit;

  const idOrKey = String(val.id || val.exerciseId || key || "").trim();
  if (/^exercise[-_]/i.test(idOrKey)) {
    return formatExerciseTitleFromSlug(idOrKey);
  }
  return "";
}

export function inferExerciseMetadataFromName(name: string, val?: Record<string, any>): DerivedExerciseMetadata {
  const cleanName = String(name || "").trim();
  const l = cleanName.toLowerCase();

  let category = String(val?.category || "").trim();
  let muscleGroups: string[] = Array.isArray(val?.muscleGroups) && val!.muscleGroups.length > 0
    ? val!.muscleGroups
    : (Array.isArray(val?.muscleGroup) && val!.muscleGroup.length > 0 ? val!.muscleGroup : []);
  let equipment: string[] = Array.isArray(val?.equipment) && val!.equipment.length > 0
    ? val!.equipment
    : (typeof val?.equipment === "string" && val.equipment.trim() ? [val.equipment.trim()] : []);

  if (!category) {
    if (/(stretch|mobility|yoga|pose|flow|warm-up|warmup|90 90)/.test(l)) {
      category = "Mobility & Stretching";
    } else if (/(treadmill|cardio|burpee|jumping|jump rope|sprint|run|jog|bear crawl|high knees|cycling|bike|rowing|skipping)/.test(l)) {
      category = "Cardio";
    } else if (/(bicep|hammer curl|preacher curl|concentration curl|bayesian|spider curl|wrist curl)/.test(l)) {
      category = "Biceps";
    } else if (/(tricep|skull crusher|pushdown|kickback|dip|overhead extension|close grip bench)/.test(l)) {
      category = "Triceps";
    } else if (/(shoulder|deltoid|lateral raise|front raise|rear delt|arnold press|overhead press|military press|upright row|face pull|6 way raise|shrug)/.test(l)) {
      category = "Shoulders";
    } else if (/(squat|lunge|deadlift|leg press|leg curl|leg extension|calf|glute|hip thrust|bridge|step up|bulgarian|rdl|stiff leg|good morning)/.test(l)) {
      category = "Legs";
    } else if (/(pull up|pull-up|chin up|chin-up|lat pulldown|row|back extension|hyperextension|pullover)/.test(l)) {
      category = "Back";
    } else if (/(bench press|chest|pec|fly|flye|push up|push-up|pushup|decline press|incline press)/.test(l)) {
      category = "Chest";
    } else if (/(crunch|plank|ab wheel|rollout|leg raise|russian twist|dead bug|sit up|sit-up|core|oblique|v-up|mountain climber|hollow)/.test(l)) {
      category = "Core";
    } else {
      category = "Gym Workouts";
    }
  }

  if (muscleGroups.length === 0) {
    const mapMuscles: Record<string, string[]> = {
      "Chest": ["Chest", "Triceps"],
      "Back": ["Back", "Lats"],
      "Shoulders": ["Shoulders", "Deltoids"],
      "Biceps": ["Biceps", "Forearms"],
      "Triceps": ["Triceps"],
      "Legs": ["Legs", "Glutes", "Quads"],
      "Core": ["Core", "Abs"],
      "Cardio": ["Cardio", "Full Body"],
      "Mobility & Stretching": ["Flexibility", "Full Body"],
      "Gym Workouts": ["Full Body"]
    };
    muscleGroups = mapMuscles[category] || [category];
  }

  if (equipment.length === 0) {
    if (/(barbell|ez-bar|ez bar|smith)/.test(l)) {
      equipment = ["Barbell"];
    } else if (/(dumbbell|arnold|6 way|lateral raise)/.test(l)) {
      equipment = ["Dumbbells"];
    } else if (/(cable|pulldown|pushdown|face pull|bayesian)/.test(l)) {
      equipment = ["Cable"];
    } else if (/(kettlebell)/.test(l)) {
      equipment = ["Kettlebell"];
    } else if (/(machine|pec deck|leg press|treadmill|hack squat)/.test(l)) {
      equipment = ["Machine"];
    } else if (/(band|resistance band)/.test(l)) {
      equipment = ["Resistance Band"];
    } else {
      equipment = ["Bodyweight"];
    }
  }

  const rawCategories = Array.isArray(val?.categories) && val!.categories.length > 0 ? val!.categories : [category];
  const categories = Array.from(new Set([category, ...rawCategories]));

  return {
    name: cleanName,
    category,
    categories,
    muscleGroups,
    equipment
  };
}

export function buildTombstoneMatcher(deletedIds: Iterable<string>) {
  const exactSet = new Set<string>();
  const cleanSet = new Set<string>();

  for (const raw of deletedIds) {
    const s = String(raw || "").trim().toLowerCase();
    if (!s) continue;
    exactSet.add(s);
    const cleaned = s.replace(/^exercise[-_]/i, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
    if (cleaned) {
      cleanSet.add(cleaned);
    }
  }

  return (idOrKey?: string | null, name?: string | null): boolean => {
    const candidates = [idOrKey, name].filter((v): v is string => typeof v === "string" && v.trim().length > 0);
    for (const c of candidates) {
      const lower = c.trim().toLowerCase();
      if (exactSet.has(lower)) return true;

      const cleaned = lower.replace(/^exercise[-_]/i, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
      if (!cleaned) continue;
      if (cleanSet.has(cleaned)) return true;
      // Match simple singular/plural tombstones (e.g. "bicycle crunch" vs "bicycle crunches")
      if (cleanSet.has(cleaned + "s") || cleanSet.has(cleaned + "es")) return true;
      if (cleaned.endsWith("s") && cleanSet.has(cleaned.slice(0, -1))) return true;
      if (cleaned.endsWith("es") && cleanSet.has(cleaned.slice(0, -2))) return true;
    }
    return false;
  };
}

export function isPlaceholderOrDefaultGifUrl(url?: string | null): boolean {
  if (!url || typeof url !== "string") return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  if (
    lower === "none" ||
    lower === "deleted" ||
    lower === "null" ||
    lower === "undefined" ||
    lower.startsWith("blob:") ||
    lower.startsWith("data:image/svg+xml")
  ) {
    return true;
  }
  return (
    lower.includes("placeholder") ||
    lower.includes("/sample") ||
    lower.includes("sample.") ||
    lower.includes("default-exercise") ||
    lower.includes("default_exercise") ||
    lower.includes("hero-gym-facility") ||
    lower.includes("exercise-placeholder") ||
    lower.includes("no-image") ||
    lower.includes("no_image")
  );
}

export function isActiveLibraryExercise(ex: any): boolean {
  if (!ex || typeof ex !== "object") return false;
  const statusLower = String(ex.status || "").trim().toLowerCase();
  const sourceLower = String(ex.source || "").trim().toLowerCase();
  if (
    ex.isDeleted === true ||
    ex.deleted === true ||
    statusLower === "deleted" ||
    ex.isHidden === true ||
    ex.hidden === true ||
    ex.isArchived === true ||
    ex.archived === true ||
    statusLower === "archived" ||
    ex.isGenerated === true ||
    ex.generated === true ||
    sourceLower === "generated"
  ) {
    return false;
  }
  return true;
}

export function formatWorkoutExistsError(ex?: Record<string, any> | null): string {
  const name = String(ex?.name || ex?.exerciseName || ex?.id || "Existing Workout").trim();
  const category = String(ex?.category || "Library").trim();
  return `Workout already exists: ${name} (${category})`;
}

export function normalizeGifUrlForComparison(url?: string | null): string {
  if (!url || typeof url !== "string") return "";
  let trimmed = url.trim();
  if (!trimmed || isPlaceholderOrDefaultGifUrl(trimmed)) return "";
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("data:")) {
    return trimmed;
  }
  if (trimmed.startsWith("assets/")) {
    trimmed = `/${trimmed}`;
  }
  if (trimmed.startsWith("http://")) {
    trimmed = `https://${trimmed.slice(7)}`;
  }

  try {
    const isAbsolute = /^https?:\/\//i.test(trimmed);
    const parsed = new URL(trimmed, isAbsolute ? undefined : "https://alexfitnesshub.local");
    // Strip transient cachebuster parameters while preserving meaningful non-Firebase params
    const cacheKeys = ["_cb", "cb", "t", "ts", "cachebuster", "v"];
    for (const k of cacheKeys) {
      if (k === "v" || k === "t") {
        const val = parsed.searchParams.get(k);
        if (val && /^\d{8,}$/.test(val)) {
          parsed.searchParams.delete(k);
        }
      } else {
        parsed.searchParams.delete(k);
      }
    }
    // Strip Firebase Storage ephemeral access tokens so same object path compares equal
    if (
      parsed.hostname.toLowerCase().includes("firebasestorage") ||
      parsed.hostname.toLowerCase().includes("storage.googleapis")
    ) {
      parsed.searchParams.delete("token");
      parsed.searchParams.delete("alt");
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, "") || "/";
    const search = parsed.searchParams.toString();
    const suffix = search ? `?${search}` : "";
    if (!isAbsolute) {
      return `${cleanPath}${suffix}`.toLowerCase();
    }
    return `https://${parsed.hostname.toLowerCase()}${parsed.port ? `:${parsed.port}` : ""}${cleanPath.toLowerCase()}${suffix}`;
  } catch {
    return trimmed
      .replace(/^http:\/\//i, "https://")
      .replace(/[?&](?:_cb|cb|ts|cachebuster|token)=[^&]*/gi, "")
      .replace(/[?&]+$/, "")
      .replace(/\/+$/, "")
      .toLowerCase();
  }
}

export function findExistingExerciseByGif<T extends Record<string, any>>(
  exercises: Iterable<T> | Record<string, T> | null | undefined,
  candidateGifUrl?: string | null,
  excludeExerciseId?: string | null,
  candidateGifHash?: string | null
): T | null {
  const targetNorm = normalizeGifUrlForComparison(candidateGifUrl);
  const targetHash = typeof candidateGifHash === "string" ? candidateGifHash.trim().toLowerCase() : "";
  if ((!targetNorm && !targetHash) || !exercises) return null;

  const excludeNorm = excludeExerciseId ? String(excludeExerciseId).trim().toLowerCase() : "";
  const list: Iterable<T> = Array.isArray(exercises)
    ? exercises
    : typeof (exercises as any)[Symbol.iterator] === "function"
    ? (exercises as Iterable<T>)
    : Object.values(exercises as Record<string, T>);

  for (const ex of list) {
    if (!isActiveLibraryExercise(ex)) continue;
    const exId = String((ex as any).id || (ex as any).exerciseId || "").trim();
    if (excludeNorm && exId.toLowerCase() === excludeNorm) continue;

    if (targetHash) {
      const existingHashes = [(ex as any).gifHash, (ex as any).sha256, (ex as any).mediaHash];
      for (const h of existingHashes) {
        if (typeof h === "string" && h.trim().toLowerCase() === targetHash) {
          return ex;
        }
      }
    }

    if (targetNorm) {
      const candidates = [
        (ex as any).customMediaUrl,
        (ex as any).gifUrl,
        (ex as any).imageUrl,
        (ex as any).originalUrlOrBase64
      ];
      for (const c of candidates) {
        const cNorm = normalizeGifUrlForComparison(c);
        if (cNorm && cNorm === targetNorm) {
          return ex;
        }
      }
    }
  }

  return null;
}

export function hydrateHiddenOverrideExercises(
  mergedOverrides: Record<string, any>,
  baseExercises: Exercise[],
  deletedIds: Iterable<string>,
  isUsableMedia: (u: any) => u is string,
  _getExactCanonicalGif?: (name: string, category?: string) => string
): Exercise[] {
  const isTombstoned = buildTombstoneMatcher(deletedIds);
  const baseList = baseExercises.filter((e) => isCustomExerciseId(e.id) && !isTombstoned(e.id, e.name));
  const baseIdSet = new Set<string>(baseList.map((b) => b.id).filter(Boolean));
  const customMap = new Map<string, Exercise>();
  const seenNameGifKeys = new Set<string>(
    baseList
      .map((b) => {
        const n = (b.name || "").toLowerCase().trim();
        const g = normalizeGifUrlForComparison(b.customMediaUrl || b.gifUrl || b.imageUrl);
        return n ? `${n}::${g}` : "";
      })
      .filter(Boolean)
  );

  // Process primary custom_ex_* keys first, then alias entries that explicitly reference a custom_ex_* ID
  const keys = Object.keys(mergedOverrides || {});
  const orderedKeys = [
    ...keys.filter((k) => isCustomExerciseId(k)),
    ...keys.filter((k) => !isCustomExerciseId(k) && (mergedOverrides[k]?.name || mergedOverrides[k]?.exerciseName)),
    ...keys.filter((k) => !isCustomExerciseId(k) && !mergedOverrides[k]?.name && !mergedOverrides[k]?.exerciseName)
  ];

  for (const key of orderedKeys) {
    const val = mergedOverrides[key];
    if (!val || typeof val !== "object" || val.isDeleted === true) continue;

    const canonicalId =
      val.id && typeof val.id === "string" && isCustomExerciseId(val.id)
        ? val.id.trim()
        : val.exerciseId && typeof val.exerciseId === "string" && isCustomExerciseId(val.exerciseId)
        ? val.exerciseId.trim()
        : isCustomExerciseId(key)
        ? key.trim()
        : "";

    // STRICT RULE: Only custom exercises starting with "custom_ex_" may remain in the exercise library
    if (!isCustomExerciseId(canonicalId)) continue;

    const derivedName = deriveExerciseNameFromEntry(canonicalId, val) || deriveExerciseNameFromEntry(key, val);
    if (!derivedName) continue;

    const normName = derivedName.toLowerCase().trim();

    if (isTombstoned(canonicalId, derivedName)) continue;

    // Skip if this exact ID is already in active base exercises
    if (baseIdSet.has(canonicalId)) continue;

    const usableCustomMedia = [val.customMediaUrl].find(isUsableMedia) || "";
    const explicitMedia = [val.customMediaUrl, val.gifUrl, val.imageUrl, val.originalUrlOrBase64].find(isUsableMedia) || "";
    const resolvedGif = explicitMedia || "";
    const normGif = normalizeGifUrlForComparison(resolvedGif);
    const dedupKey = `${normName}::${normGif}`;

    const meta = inferExerciseMetadataFromName(derivedName, val);

    if (!seenNameGifKeys.has(dedupKey) && !customMap.has(canonicalId)) {
      seenNameGifKeys.add(dedupKey);
      customMap.set(canonicalId, {
        difficulty: val.difficulty || "Intermediate",
        recommendedSets: val.recommendedSets || "3-4",
        recommendedReps: val.recommendedReps || "10-12",
        recommendedSetsReps: val.recommendedSetsReps || `${val.recommendedSets || "3-4"} Sets x ${val.recommendedReps || "10-12"} Reps`,
        instructions: Array.isArray(val.instructions) && val.instructions.length > 0
          ? val.instructions
          : [`Perform ${meta.name} through a full, controlled range of motion.`],
        ...val,
        id: canonicalId,
        name: meta.name,
        category: meta.category,
        categories: meta.categories,
        muscleGroups: meta.muscleGroups,
        equipment: meta.equipment,
        gifUrl: resolvedGif,
        imageUrl: resolvedGif,
        customMediaUrl: usableCustomMedia,
        isCustom: true
      } as Exercise);
    } else if (customMap.has(canonicalId)) {
      const existing = customMap.get(canonicalId)!;
      const mergedGif =
        [val.customMediaUrl, val.gifUrl, val.imageUrl, val.originalUrlOrBase64].find(isUsableMedia) ||
        existing.gifUrl ||
        resolvedGif;
      const mergedCustomMedia = usableCustomMedia || existing.customMediaUrl || "";
      customMap.set(canonicalId, {
        ...existing,
        ...val,
        id: canonicalId,
        name: meta.name,
        category: meta.category,
        categories: meta.categories,
        muscleGroups: meta.muscleGroups,
        equipment: meta.equipment,
        gifUrl: mergedGif,
        imageUrl: mergedGif,
        customMediaUrl: mergedCustomMedia,
        isCustom: true
      });
    }
  }

  return Array.from(customMap.values());
}
