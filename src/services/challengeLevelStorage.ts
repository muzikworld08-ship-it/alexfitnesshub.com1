import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  writeBatch,
  type Unsubscribe
} from "firebase/firestore";
import { db, cleanFirestoreData, waitForVerifiedFirebaseUid, getVerifiedFirebaseUid } from "../lib/firebase";
import { getScheduleOverrides } from "../utils/scheduleOverridesStore";
import type { ChallengeExerciseItem } from "../types/challengeEngine";

export type DrillLevelId = "beginner" | "intermediate" | "advanced";

export const ALL_DRILL_LEVELS: DrillLevelId[] = ["beginner", "intermediate", "advanced"];

export const LEVEL_TITLES: Record<DrillLevelId, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced"
};

export interface LevelDrillEntry {
  entryId: string;
  exerciseId: string;
  exerciseName: string;
  name: string;
  sets: number | string;
  reps: string;
  restSec: number;
  restTime?: string;
  notes: string;
  required: boolean;
  // Preserved media/display fields so workout players render without extra joins
  gifUrl?: string;
  imageUrl?: string;
  customMediaUrl?: string;
  gifClearedByAdmin?: boolean;
  gifUpdatedAt?: string;
  category?: string;
  muscleGroup?: string | string[];
  equipment?: string | string[];
  duration?: string;
  instructions?: string[];
  formInstructions?: string;
  coachingCues?: string[];
  difficulty?: "Beginner" | "Intermediate" | "Advanced";
  addedByAdmin?: boolean;
  orderIndex?: number;
}

export interface LevelDayCardio {
  enabled: boolean;
  sport?: "run" | "walk" | "ride" | "indoor";
  targetMinutes?: number;
  targetDistanceKm?: number;
  notes?: string;
}

export interface LevelDayDoc {
  day: number;
  dayId: string;
  title: string;
  focus: string;
  category?: string;
  targetMuscles?: string[];
  activityType?: string;
  isRestDay?: boolean;
  isCardioOnly?: boolean;
  cardioDistance?: string;
  cardioType?: string;
  cardioGuidelines?: string;
  estimatedDuration?: number | string;
  estimatedCalories?: number;
  guidelines?: string[];
  coachingNotes?: string;
  exercises: LevelDrillEntry[];
  cardio: LevelDayCardio | null;
  updatedAt: string;
  updatedBy?: string;
  isOneOff?: boolean;
  cycleDay?: number;
}

export interface LevelMetaDoc {
  programId: string;
  levelId: DrillLevelId;
  title: string;
  durationDays: number;
  dayCount: number;
  drillCount: number;
  migratedAt?: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface MigrationReport {
  programs: number;
  levels: number;
  days: number;
  drillsCopied: number;
  skippedExisting: number;
  migratedAt: string;
  errors: string[];
}

export interface ExerciseUsageLocation {
  programId: string;
  levelId: DrillLevelId;
  dayId: string;
  day: number;
  entryId?: string;
  source: "level_storage" | "legacy";
}

export interface ExerciseUsageSummary {
  totalOccurrences: number;
  programLevelCount: number;
  locations: ExerciseUsageLocation[];
  programLevelLabels: string[];
}

// =========================================================================
// Pure Helpers (Deep Copy, UUID, Normalization, Completion Key)
// =========================================================================

export function cloneDeep<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== "object") {
    return value;
  }
  try {
    if (typeof structuredClone === "function") {
      return structuredClone(value);
    }
  } catch {}
  return JSON.parse(JSON.stringify(value));
}

export function generateEntryId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {}
  return `entry_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeDrillLevelId(raw?: string | null): DrillLevelId {
  const lower = String(raw || "").toLowerCase().trim();
  if (lower.includes("adv")) return "advanced";
  if (lower.includes("inter")) return "intermediate";
  return "beginner";
}

export function makeLevelDayId(dayNumber: number, isCycleSlot = false): string {
  const safeDay = Math.max(1, Math.floor(Number(dayNumber) || 1));
  if (isCycleSlot) {
    const cycleDay = ((safeDay - 1) % 7) + 1;
    return `cycle_${cycleDay}`;
  }
  return `day_${safeDay}`;
}

export function makeLevelDrillCompletionKey(
  programId: string,
  levelId: DrillLevelId | string,
  day: number,
  entryId: string
): string {
  const safeProg = String(programId || "program").replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeLevel = normalizeDrillLevelId(levelId);
  const safeDay = Math.max(1, Math.floor(Number(day) || 1));
  const safeEntry = String(entryId || "drill").replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${safeProg}_${safeLevel}_${safeDay}_${safeEntry}`;
}

function parseRestSeconds(rawRestTime?: string | number, rawRestSec?: number): number {
  if (typeof rawRestSec === "number" && Number.isFinite(rawRestSec) && rawRestSec > 0) {
    return Math.round(rawRestSec);
  }
  if (typeof rawRestTime === "number" && Number.isFinite(rawRestTime) && rawRestTime > 0) {
    return Math.round(rawRestTime);
  }
  const str = String(rawRestTime || "").trim().toLowerCase();
  const match = str.match(/(\d+(\.\d+)?)/);
  if (!match) return 60;
  const num = parseFloat(match[1]);
  if (!Number.isFinite(num) || num <= 0) return 60;
  if (str.includes("min") || str.endsWith("m")) return Math.round(num * 60);
  return Math.round(num);
}

export function toLevelDrillEntry(
  raw: any,
  levelId: DrillLevelId,
  orderIndex = 0,
  forceNewEntryId = false
): LevelDrillEntry {
  const src = cloneDeep(raw || {});
  const name = String(src.exerciseName || src.name || "Exercise").trim();
  const exerciseId = String(src.exerciseId || src.id || name.toLowerCase().replace(/[^a-z0-9]+/g, "_")).trim();
  const entryId =
    !forceNewEntryId && typeof src.entryId === "string" && src.entryId.trim().length > 0
      ? src.entryId.trim()
      : generateEntryId();
  const restSec = parseRestSeconds(src.restTime, src.restSec ?? src.restSeconds);
  const gifUrl = String(src.customMediaUrl || src.gifUrl || src.imageUrl || "").trim();

  return {
    entryId,
    exerciseId,
    exerciseName: name,
    name,
    sets: src.sets ?? (levelId === "advanced" ? 4 : 3),
    reps: String(src.reps ?? (levelId === "advanced" ? "6-8 heavy reps" : levelId === "intermediate" ? "8-10 reps" : "10-12 reps")),
    restSec,
    restTime: src.restTime ? String(src.restTime) : `${restSec}s`,
    notes: String(src.notes || src.formInstructions || "").trim(),
    required: src.required !== false,
    gifUrl,
    imageUrl: gifUrl,
    customMediaUrl: gifUrl,
    ...(src.gifClearedByAdmin ? { gifClearedByAdmin: true } : {}),
    ...(src.gifUpdatedAt ? { gifUpdatedAt: String(src.gifUpdatedAt) } : {}),
    ...(src.category ? { category: String(src.category) } : {}),
    ...(src.muscleGroup ? { muscleGroup: src.muscleGroup } : {}),
    ...(src.equipment ? { equipment: src.equipment } : {}),
    ...(src.duration ? { duration: String(src.duration) } : {}),
    ...(Array.isArray(src.instructions) ? { instructions: src.instructions } : {}),
    ...(src.formInstructions ? { formInstructions: String(src.formInstructions) } : {}),
    ...(Array.isArray(src.coachingCues) ? { coachingCues: src.coachingCues } : {}),
    difficulty: LEVEL_TITLES[levelId] as "Beginner" | "Intermediate" | "Advanced",
    addedByAdmin: true,
    orderIndex
  };
}

export function toChallengeExerciseItem(
  entry: LevelDrillEntry,
  programId: string,
  levelId: DrillLevelId,
  dayNumber: number
): ChallengeExerciseItem {
  const cloned = cloneDeep(entry);
  return {
    id: cloned.entryId,
    entryId: cloned.entryId,
    exerciseId: cloned.exerciseId,
    programId: programId as any,
    dayNumber,
    name: cloned.exerciseName || cloned.name,
    exerciseName: cloned.exerciseName || cloned.name,
    category: cloned.category || "Gym Workouts",
    muscleGroup: cloned.muscleGroup || ["Full Body"],
    equipment: cloned.equipment || ["Bodyweight"],
    difficulty: LEVEL_TITLES[levelId] as any,
    sets: cloned.sets,
    reps: cloned.reps,
    restTime: cloned.restTime || `${cloned.restSec || 60}s`,
    restSeconds: cloned.restSec || 60,
    duration: cloned.duration || "45s set",
    instructions: cloned.instructions || [],
    formInstructions: cloned.formInstructions || cloned.notes || "",
    coachingCues: cloned.coachingCues || [],
    gifUrl: cloned.gifUrl || "",
    imageUrl: cloned.imageUrl || cloned.gifUrl || "",
    customMediaUrl: cloned.customMediaUrl || cloned.gifUrl || "",
    ...(cloned.gifClearedByAdmin ? { gifClearedByAdmin: true } : {}),
    ...(cloned.gifUpdatedAt ? { gifUpdatedAt: cloned.gifUpdatedAt } : {}),
    addedByAdmin: true
  } as any;
}

// =========================================================================
// In-Memory Level-Scoped Cache + Reactive Subscribers
// Structure: cache[programId][levelId] = { meta, days: { [dayId]: LevelDayDoc } }
// =========================================================================

interface CachedLevelBucket {
  meta: LevelMetaDoc | null;
  days: Record<string, LevelDayDoc>;
  loaded: boolean;
}

const levelCache: Record<string, Partial<Record<DrillLevelId, CachedLevelBucket>>> = {};
type CacheListener = () => void;
const cacheListeners = new Set<CacheListener>();

function emitCacheChange() {
  cacheListeners.forEach((cb) => {
    try {
      cb();
    } catch {}
  });
}

export function subscribeLevelStorageCache(cb: CacheListener): () => void {
  cacheListeners.add(cb);
  return () => {
    cacheListeners.delete(cb);
  };
}

function ensureBucket(programId: string, levelId: DrillLevelId): CachedLevelBucket {
  if (!levelCache[programId]) levelCache[programId] = {};
  if (!levelCache[programId]![levelId]) {
    levelCache[programId]![levelId] = { meta: null, days: {}, loaded: false };
  }
  return levelCache[programId]![levelId]!;
}

/**
 * Returns true if the given program+level has ANY document loaded in the new level storage.
 */
export function hasLevelStorageDocs(programId: string, levelId: DrillLevelId): boolean {
  const bucket = levelCache[programId]?.[levelId];
  if (!bucket) return false;
  return Boolean(bucket.meta || Object.keys(bucket.days).length > 0);
}

/**
 * Strictly retrieves a single level's day document from the in-memory cache.
 * NEVER falls back to another level's documents.
 */
export function getCachedLevelDay(
  programId: string,
  levelId: DrillLevelId,
  dayNumber: number
): LevelDayDoc | null {
  const bucket = levelCache[programId]?.[levelId];
  if (!bucket) return null;
  const safeDay = Math.max(1, Math.floor(Number(dayNumber) || 1));
  const cycleDay = ((safeDay - 1) % 7) + 1;

  const exactDoc = bucket.days[`day_${safeDay}`];
  if (exactDoc) return cloneDeep(exactDoc);

  const cycleDoc = bucket.days[`cycle_${cycleDay}`];
  if (cycleDoc) return cloneDeep(cycleDoc);

  return null;
}

export function getCachedLevelSummary(programId: string, levelId: DrillLevelId): {
  hasDocs: boolean;
  dayCount: number;
  drillCount: number;
  migratedAt?: string;
} {
  const bucket = levelCache[programId]?.[levelId];
  if (!bucket) {
    return { hasDocs: false, dayCount: 0, drillCount: 0 };
  }
  const dayDocs = Object.values(bucket.days);
  const drillCount = dayDocs.reduce((acc, d) => acc + (Array.isArray(d.exercises) ? d.exercises.length : 0), 0);
  const dayCount = dayDocs.length;
  return {
    hasDocs: Boolean(bucket.meta || dayCount > 0),
    dayCount,
    drillCount,
    migratedAt: bucket.meta?.migratedAt
  };
}

export function getCachedLevelDays(programId: string, levelId: DrillLevelId): LevelDayDoc[] {
  const bucket = levelCache[programId]?.[levelId];
  if (!bucket) return [];
  return cloneDeep(Object.values(bucket.days)).sort((a, b) => a.day - b.day);
}

/**
 * Pure cache setter for unit tests and local optimistic updates.
 */
export function setCachedLevelDay(
  programId: string,
  levelId: DrillLevelId,
  dayDoc: LevelDayDoc,
  meta?: Partial<LevelMetaDoc>
): void {
  const bucket = ensureBucket(programId, levelId);
  bucket.days[dayDoc.dayId] = cloneDeep(dayDoc);
  bucket.loaded = true;
  const dayDocs = Object.values(bucket.days);
  const drillCount = dayDocs.reduce((sum, d) => sum + (Array.isArray(d.exercises) ? d.exercises.length : 0), 0);
  bucket.meta = {
    programId,
    levelId,
    title: meta?.title || bucket.meta?.title || LEVEL_TITLES[levelId],
    durationDays: meta?.durationDays || bucket.meta?.durationDays || 90,
    dayCount: dayDocs.length,
    drillCount,
    migratedAt: meta?.migratedAt || bucket.meta?.migratedAt,
    updatedAt: dayDoc.updatedAt || new Date().toISOString(),
    updatedBy: meta?.updatedBy || bucket.meta?.updatedBy
  };
  emitCacheChange();
}

export function clearLevelStorageCacheForTests(): void {
  for (const key of Object.keys(levelCache)) {
    delete levelCache[key];
  }
  emitCacheChange();
}

// =========================================================================
// Pure Level-Scoped Entry CRUD (Deep Copy, Targets entryId ONLY)
// =========================================================================

export function addEntryToDayDoc(
  existing: LevelDayDoc | null,
  levelId: DrillLevelId,
  dayNumber: number,
  dayId: string,
  newEntryInput: Partial<LevelDrillEntry> & { exerciseName?: string; name?: string },
  metaDefaults?: { title?: string; focus?: string }
): LevelDayDoc {
  const nowIso = new Date().toISOString();
  const base: LevelDayDoc = existing
    ? cloneDeep(existing)
    : {
        day: Math.max(1, Math.floor(Number(dayNumber) || 1)),
        dayId,
        title: metaDefaults?.title || `Day ${dayNumber} Workout`,
        focus: metaDefaults?.focus || "Custom Split",
        exercises: [],
        cardio: null,
        updatedAt: nowIso
      };

  const entry = toLevelDrillEntry(newEntryInput, levelId, base.exercises.length, true);
  base.exercises = [...cloneDeep(base.exercises), entry].map((item, idx) => ({
    ...item,
    orderIndex: idx
  }));
  base.updatedAt = nowIso;
  return base;
}

export function updateEntryInDayDoc(
  existing: LevelDayDoc,
  entryId: string,
  updates: Partial<LevelDrillEntry>
): LevelDayDoc {
  const next = cloneDeep(existing);
  next.exercises = next.exercises.map((item, idx) => {
    if (item.entryId !== entryId) return item;
    return {
      ...item,
      ...cloneDeep(updates),
      entryId: item.entryId,
      orderIndex: idx
    };
  });
  next.updatedAt = new Date().toISOString();
  return next;
}

export function reorderEntriesInDayDoc(
  existing: LevelDayDoc,
  orderedEntryIds: string[]
): LevelDayDoc {
  const next = cloneDeep(existing);
  const byId = new Map<string, LevelDrillEntry>();
  next.exercises.forEach((ex) => byId.set(ex.entryId, ex));
  const reordered: LevelDrillEntry[] = [];
  orderedEntryIds.forEach((id) => {
    const found = byId.get(id);
    if (found) {
      reordered.push(found);
      byId.delete(id);
    }
  });
  // Append any remaining untouched entries deterministically
  byId.forEach((found) => reordered.push(found));
  next.exercises = reordered.map((ex, idx) => ({ ...ex, orderIndex: idx }));
  next.updatedAt = new Date().toISOString();
  return next;
}

export function removeEntryFromDayDoc(existing: LevelDayDoc, entryId: string): LevelDayDoc {
  const next = cloneDeep(existing);
  next.exercises = next.exercises
    .filter((ex) => ex.entryId !== entryId)
    .map((ex, idx) => ({ ...ex, orderIndex: idx }));
  next.updatedAt = new Date().toISOString();
  return next;
}

// =========================================================================
// Firestore Read / Subscribe / Write Operations
// Paths:
//   challenge_programs/{programId}/levels/{levelId}
//   challenge_programs/{programId}/levels/{levelId}/days/{dayId}
// =========================================================================

export async function loadProgramLevelFromFirestore(
  programId: string,
  levelId: DrillLevelId
): Promise<{ meta: LevelMetaDoc | null; days: Record<string, LevelDayDoc> }> {
  if (!db || !programId || !getVerifiedFirebaseUid()) {
    const b = levelCache[programId]?.[levelId];
    return { meta: b?.meta ? cloneDeep(b.meta) : null, days: b?.days ? cloneDeep(b.days) : {} };
  }
  try {
    const levelRef = doc(db, "challenge_programs", programId, "levels", levelId);
    const daysCol = collection(db, "challenge_programs", programId, "levels", levelId, "days");
    const [metaSnap, daysSnap] = await Promise.all([getDoc(levelRef), getDocs(daysCol)]);
    const meta = metaSnap.exists() ? (metaSnap.data() as LevelMetaDoc) : null;
    const days: Record<string, LevelDayDoc> = {};
    daysSnap.forEach((d) => {
      const data = d.data() as LevelDayDoc;
      if (data && typeof data === "object") {
        days[d.id] = {
          ...data,
          dayId: data.dayId || d.id,
          exercises: Array.isArray(data.exercises) ? data.exercises : []
        };
      }
    });
    const bucket = ensureBucket(programId, levelId);
    bucket.meta = meta;
    bucket.days = days;
    bucket.loaded = true;
    emitCacheChange();
    return { meta: meta ? cloneDeep(meta) : null, days: cloneDeep(days) };
  } catch (err) {
    console.warn(`[challengeLevelStorage] Read failed for ${programId}/${levelId}:`, err);
    return { meta: null, days: {} };
  }
}

export async function loadAllLevelsForProgram(programId: string): Promise<void> {
  if (!programId) return;
  await Promise.all(ALL_DRILL_LEVELS.map((lvl) => loadProgramLevelFromFirestore(programId, lvl)));
}

export function subscribeProgramLevelDays(
  programId: string,
  levelId: DrillLevelId,
  onChange?: () => void
): Unsubscribe {
  if (!db || !programId || !getVerifiedFirebaseUid()) {
    return () => {};
  }
  try {
    const daysCol = collection(db, "challenge_programs", programId, "levels", levelId, "days");
    const metaRef = doc(db, "challenge_programs", programId, "levels", levelId);

    const unsubMeta = onSnapshot(
      metaRef,
      (snap) => {
        const bucket = ensureBucket(programId, levelId);
        bucket.meta = snap.exists() ? (snap.data() as LevelMetaDoc) : bucket.meta;
        bucket.loaded = true;
        emitCacheChange();
        onChange?.();
      },
      (err) => {
        console.warn(`[challengeLevelStorage] Meta listener notice (${programId}/${levelId}):`, err?.message || err);
      }
    );

    const unsubDays = onSnapshot(
      daysCol,
      (snap) => {
        const days: Record<string, LevelDayDoc> = {};
        snap.forEach((d) => {
          const data = d.data() as LevelDayDoc;
          if (data && typeof data === "object") {
            days[d.id] = {
              ...data,
              dayId: data.dayId || d.id,
              exercises: Array.isArray(data.exercises) ? data.exercises : []
            };
          }
        });
        const bucket = ensureBucket(programId, levelId);
        bucket.days = days;
        bucket.loaded = true;
        emitCacheChange();
        onChange?.();
      },
      (err) => {
        console.warn(`[challengeLevelStorage] Days listener notice (${programId}/${levelId}):`, err?.message || err);
      }
    );

    return () => {
      unsubMeta();
      unsubDays();
    };
  } catch (err) {
    console.warn(`[challengeLevelStorage] Failed subscribing (${programId}/${levelId}):`, err);
    return () => {};
  }
}

export async function saveLevelDayToFirestore(
  programId: string,
  levelId: DrillLevelId,
  dayDoc: LevelDayDoc,
  options?: { durationDays?: number; updatedBy?: string; migratedAt?: string }
): Promise<{ ok: boolean; error?: string }> {
  const safeDayDoc = cloneDeep({
    ...dayDoc,
    exercises: Array.isArray(dayDoc.exercises)
      ? dayDoc.exercises.map((ex, idx) => toLevelDrillEntry(ex, levelId, idx, false))
      : [],
    updatedAt: new Date().toISOString(),
    ...(options?.updatedBy ? { updatedBy: options.updatedBy } : {})
  });

  // Update local cache immediately for snappy UI
  setCachedLevelDay(programId, levelId, safeDayDoc, {
    title: LEVEL_TITLES[levelId],
    durationDays: options?.durationDays,
    updatedBy: options?.updatedBy,
    migratedAt: options?.migratedAt
  });

  if (!db) {
    return { ok: false, error: "Firestore is not initialized." };
  }
  const verifiedUid = await waitForVerifiedFirebaseUid(undefined, 2500);
  if (!verifiedUid) {
    return { ok: false, error: "Sign in required to save level drill storage." };
  }

  try {
    const bucket = ensureBucket(programId, levelId);
    const dayDocs = Object.values(bucket.days);
    const drillCount = dayDocs.reduce((sum, d) => sum + (Array.isArray(d.exercises) ? d.exercises.length : 0), 0);

    const metaPayload: LevelMetaDoc = {
      programId,
      levelId,
      title: LEVEL_TITLES[levelId],
      durationDays: options?.durationDays || bucket.meta?.durationDays || 90,
      dayCount: dayDocs.length,
      drillCount,
      ...(options?.migratedAt || bucket.meta?.migratedAt
        ? { migratedAt: options?.migratedAt || bucket.meta?.migratedAt }
        : {}),
      updatedAt: safeDayDoc.updatedAt,
      ...(options?.updatedBy ? { updatedBy: options.updatedBy } : {})
    };

    const batch = writeBatch(db);
    const levelRef = doc(db, "challenge_programs", programId, "levels", levelId);
    const dayRef = doc(db, "challenge_programs", programId, "levels", levelId, "days", safeDayDoc.dayId);
    batch.set(levelRef, cleanFirestoreData(metaPayload), { merge: true });
    batch.set(dayRef, cleanFirestoreData(safeDayDoc), { merge: false });
    await batch.commit();

    return { ok: true };
  } catch (err: any) {
    console.error(`[challengeLevelStorage] Write failed (${programId}/${levelId}/${safeDayDoc.dayId}):`, err?.code, err?.message || err);
    return { ok: false, error: err?.message || String(err) };
  }
}

// =========================================================================
// Explicit "Copy from another level" Actions (Day or Whole Level, Deep Copy)
// =========================================================================

export async function copyDayBetweenLevels(params: {
  programId: string;
  fromLevel: DrillLevelId;
  toLevel: DrillLevelId;
  dayNumber: number;
  dayId: string;
  sourceDayDoc: LevelDayDoc;
  durationDays?: number;
  updatedBy?: string;
}): Promise<{ ok: boolean; copiedDoc: LevelDayDoc; error?: string }> {
  const { programId, toLevel, dayNumber, dayId, sourceDayDoc } = params;
  const copiedDoc: LevelDayDoc = {
    ...cloneDeep(sourceDayDoc),
    day: dayNumber,
    dayId,
    exercises: (sourceDayDoc.exercises || []).map((ex, idx) =>
      toLevelDrillEntry(ex, toLevel, idx, true)
    ),
    updatedAt: new Date().toISOString(),
    ...(params.updatedBy ? { updatedBy: params.updatedBy } : {})
  };
  const res = await saveLevelDayToFirestore(programId, toLevel, copiedDoc, {
    durationDays: params.durationDays,
    updatedBy: params.updatedBy
  });
  return { ok: res.ok, copiedDoc, error: res.error };
}

export async function copyWholeLevel(params: {
  programId: string;
  fromLevel: DrillLevelId;
  toLevel: DrillLevelId;
  durationDays?: number;
  updatedBy?: string;
}): Promise<{ ok: boolean; daysCopied: number; drillsCopied: number; error?: string }> {
  const { programId, fromLevel, toLevel, durationDays, updatedBy } = params;
  const sourceDays = getCachedLevelDays(programId, fromLevel);
  if (sourceDays.length === 0) {
    return { ok: false, daysCopied: 0, drillsCopied: 0, error: `No saved days found in ${LEVEL_TITLES[fromLevel]} to copy.` };
  }

  let drillsCopied = 0;
  const nowIso = new Date().toISOString();
  const clonedDocs: LevelDayDoc[] = sourceDays.map((d) => {
    const newExercises = (d.exercises || []).map((ex, idx) => toLevelDrillEntry(ex, toLevel, idx, true));
    drillsCopied += newExercises.length;
    return {
      ...cloneDeep(d),
      exercises: newExercises,
      updatedAt: nowIso,
      ...(updatedBy ? { updatedBy } : {})
    };
  });

  // Optimistically update cache
  clonedDocs.forEach((docItem) => {
    setCachedLevelDay(programId, toLevel, docItem, {
      title: LEVEL_TITLES[toLevel],
      durationDays,
      updatedBy
    });
  });

  if (!db) {
    return { ok: true, daysCopied: clonedDocs.length, drillsCopied };
  }

  const verifiedUid = await waitForVerifiedFirebaseUid(undefined, 2500);
  if (!verifiedUid) {
    return { ok: false, daysCopied: 0, drillsCopied: 0, error: "Sign in required." };
  }

  try {
    const batch = writeBatch(db);
    const levelRef = doc(db, "challenge_programs", programId, "levels", toLevel);
    batch.set(
      levelRef,
      cleanFirestoreData({
        programId,
        levelId: toLevel,
        title: LEVEL_TITLES[toLevel],
        durationDays: durationDays || 90,
        dayCount: clonedDocs.length,
        drillCount: drillsCopied,
        updatedAt: nowIso,
        ...(updatedBy ? { updatedBy } : {})
      }),
      { merge: true }
    );
    clonedDocs.forEach((docItem) => {
      const ref = doc(db, "challenge_programs", programId, "levels", toLevel, "days", docItem.dayId);
      batch.set(ref, cleanFirestoreData(docItem), { merge: false });
    });
    await batch.commit();
    return { ok: true, daysCopied: clonedDocs.length, drillsCopied };
  } catch (err: any) {
    return { ok: false, daysCopied: 0, drillsCopied: 0, error: err?.message || String(err) };
  }
}

// =========================================================================
// Idempotent Legacy → Separate Level Storage Migration
// Keeps old program_schedules data untouched!
// =========================================================================

function extractLegacyTierDrills(dayObj: any, levelId: DrillLevelId): any[] {
  if (!dayObj || typeof dayObj !== "object") return [];
  const tierKey = `${levelId}Exercises`;
  if (dayObj.levels && typeof dayObj.levels === "object" && Array.isArray(dayObj.levels[levelId])) {
    return cloneDeep(dayObj.levels[levelId]);
  }
  if (Array.isArray(dayObj[tierKey])) {
    return cloneDeep(dayObj[tierKey]);
  }
  if (levelId === "beginner" && Array.isArray(dayObj.exercises)) {
    return cloneDeep(dayObj.exercises);
  }
  return [];
}

/**
 * Pure migration builder used by both live Firestore migration and unit tests.
 * Idempotent: skips any level that already has a migratedAt timestamp or existing day doc.
 */
export function buildMigrationPlanFromLegacy(
  legacyOverrides: Record<string, any>,
  existingCheck: (programId: string, levelId: DrillLevelId) => boolean,
  updatedBy = "admin",
  durationByProgram: Record<string, number> = {}
): {
  writes: Array<{ programId: string; levelId: DrillLevelId; meta: LevelMetaDoc; days: LevelDayDoc[] }>;
  report: MigrationReport;
} {
  const migratedAt = new Date().toISOString();
  const writes: Array<{ programId: string; levelId: DrillLevelId; meta: LevelMetaDoc; days: LevelDayDoc[] }> = [];
  const report: MigrationReport = {
    programs: 0,
    levels: 0,
    days: 0,
    drillsCopied: 0,
    skippedExisting: 0,
    migratedAt,
    errors: []
  };

  for (const [programId, rawProg] of Object.entries(legacyOverrides || {})) {
    if (!programId || !rawProg || typeof rawProg !== "object" || programId.startsWith("_")) continue;
    let progHadWrite = false;

    for (const levelId of ALL_DRILL_LEVELS) {
      if (existingCheck(programId, levelId)) {
        report.skippedExisting++;
        continue;
      }

      const dayDocs: LevelDayDoc[] = [];
      let levelDrillCount = 0;

      for (const [slotKey, rawDayVal] of Object.entries(rawProg)) {
        if (!rawDayVal || typeof rawDayVal !== "object") continue;
        const rawDay = rawDayVal as Record<string, any>;
        const isCycle = slotKey.startsWith("cycle_");
        const parsedDayNum = isCycle
          ? Math.max(1, parseInt(slotKey.replace("cycle_", ""), 10) || 1)
          : Math.max(1, parseInt(slotKey.replace(/^day_/, ""), 10) || 1);
        const dayId = isCycle ? `cycle_${parsedDayNum}` : `day_${parsedDayNum}`;

        const rawDrills = extractLegacyTierDrills(rawDay, levelId);
        const entries = rawDrills
          .filter((d) => d && typeof d === "object")
          .map((d, idx) => toLevelDrillEntry(d, levelId, idx, true));
        levelDrillCount += entries.length;

        const savedCardio = rawDay.cardio && typeof rawDay.cardio === "object"
          ? {
              enabled: Boolean(rawDay.cardio.enabled),
              sport: rawDay.cardio.sport,
              targetMinutes: Number(rawDay.cardio.targetMinutes) || undefined,
              targetDistanceKm: rawDay.cardio.targetDistanceKm ? Number(rawDay.cardio.targetDistanceKm) : undefined,
              notes: typeof rawDay.cardio.notes === "string" ? rawDay.cardio.notes : undefined
            }
          : null;

        dayDocs.push({
          day: parsedDayNum,
          dayId,
          title: String(rawDay.title || `Day ${parsedDayNum} Workout`),
          focus: String(rawDay.focus || rawDay.category || "Custom Split"),
          category: String(rawDay.category || rawDay.focus || "Custom Split"),
          targetMuscles: Array.isArray(rawDay.targetMuscles) ? cloneDeep(rawDay.targetMuscles) : [],
          activityType: rawDay.activityType || (rawDay.isRestDay ? "REST" : rawDay.isCardioOnly ? "CARDIO" : "WORKOUT"),
          isRestDay: Boolean(rawDay.isRestDay),
          isCardioOnly: Boolean(rawDay.isCardioOnly),
          ...(rawDay.cardioDistance ? { cardioDistance: String(rawDay.cardioDistance) } : {}),
          ...(rawDay.cardioType ? { cardioType: String(rawDay.cardioType) } : {}),
          ...(rawDay.cardioGuidelines ? { cardioGuidelines: String(rawDay.cardioGuidelines) } : {}),
          ...(rawDay.estimatedDuration !== undefined ? { estimatedDuration: rawDay.estimatedDuration } : {}),
          ...(rawDay.estimatedCalories !== undefined ? { estimatedCalories: Number(rawDay.estimatedCalories) } : {}),
          ...(Array.isArray(rawDay.guidelines) ? { guidelines: cloneDeep(rawDay.guidelines) } : {}),
          ...(rawDay.coachingNotes ? { coachingNotes: String(rawDay.coachingNotes) } : {}),
          exercises: entries,
          cardio: savedCardio,
          updatedAt: migratedAt,
          updatedBy,
          ...(isCycle ? { cycleDay: parsedDayNum } : { isOneOff: true })
        });
      }

      if (dayDocs.length === 0) continue;

      const meta: LevelMetaDoc = {
        programId,
        levelId,
        title: LEVEL_TITLES[levelId],
        durationDays: durationByProgram[programId] || 90,
        dayCount: dayDocs.length,
        drillCount: levelDrillCount,
        migratedAt,
        updatedAt: migratedAt,
        updatedBy
      };

      writes.push({ programId, levelId, meta, days: dayDocs });
      progHadWrite = true;
      report.levels++;
      report.days += dayDocs.length;
      report.drillsCopied += levelDrillCount;
    }

    if (progHadWrite) report.programs++;
  }

  return { writes, report };
}

export async function migrateLegacyProgramDrillStorage(
  updatedBy = "admin",
  durationByProgram: Record<string, number> = {}
): Promise<MigrationReport> {
  const legacyOverrides = getScheduleOverrides();
  const verifiedUid = await waitForVerifiedFirebaseUid(undefined, 2500);
  if (!db || !verifiedUid) {
    return {
      programs: 0,
      levels: 0,
      days: 0,
      drillsCopied: 0,
      skippedExisting: 0,
      migratedAt: new Date().toISOString(),
      errors: ["Sign in required to run Firestore drill storage migration."]
    };
  }

  // Also pull live program_schedules from Firestore so nothing is missed
  const combinedLegacy: Record<string, any> = cloneDeep(legacyOverrides || {});
  try {
    const legacySnap = await getDocs(collection(db, "program_schedules"));
    legacySnap.forEach((docSnap) => {
      const data = docSnap.data();
      if (data?.schedule && typeof data.schedule === "object") {
        combinedLegacy[docSnap.id] = data.schedule;
      }
    });
  } catch (err: any) {
    console.warn("[challengeLevelStorage] Could not fetch live program_schedules, using cached overrides:", err?.message);
  }

  // Check which levels are already migrated (idempotency guard)
  const alreadyMigrated = new Set<string>();
  const progKeys = Object.keys(combinedLegacy).filter((k) => !k.startsWith("_"));
  await Promise.all(
    progKeys.flatMap((programId) =>
      ALL_DRILL_LEVELS.map(async (levelId) => {
        try {
          const snap = await getDoc(doc(db, "challenge_programs", programId, "levels", levelId));
          if (snap.exists() && snap.data()?.migratedAt) {
            alreadyMigrated.add(`${programId}::${levelId}`);
          }
        } catch {}
      })
    )
  );

  const { writes, report } = buildMigrationPlanFromLegacy(
    combinedLegacy,
    (pid, lvl) => alreadyMigrated.has(`${pid}::${lvl}`),
    updatedBy,
    durationByProgram
  );

  // Commit in batches <= 400 operations (Firestore limit is 500)
  let ops: Array<() => void> = [];
  let currentBatch = writeBatch(db);
  let opCount = 0;

  const flushBatch = async () => {
    if (opCount === 0) return;
    await currentBatch.commit();
    currentBatch = writeBatch(db);
    opCount = 0;
  };

  for (const w of writes) {
    try {
      const levelRef = doc(db, "challenge_programs", w.programId, "levels", w.levelId);
      currentBatch.set(levelRef, cleanFirestoreData(w.meta), { merge: true });
      opCount++;
      if (opCount >= 400) await flushBatch();

      for (const dayDoc of w.days) {
        const dayRef = doc(db, "challenge_programs", w.programId, "levels", w.levelId, "days", dayDoc.dayId);
        currentBatch.set(dayRef, cleanFirestoreData(dayDoc), { merge: false });
        opCount++;
        setCachedLevelDay(w.programId, w.levelId, dayDoc, w.meta);
        if (opCount >= 400) await flushBatch();
      }
    } catch (err: any) {
      report.errors.push(`${w.programId}/${w.levelId}: ${err?.message || String(err)}`);
    }
  }

  try {
    await flushBatch();
  } catch (err: any) {
    report.errors.push(`Batch commit error: ${err?.message || String(err)}`);
  }

  void ops;
  emitCacheChange();
  return report;
}

// =========================================================================
// Drill Library Delete Impact Scanner ("Used in N programs/levels")
// =========================================================================

export function findExerciseUsageAcrossPrograms(
  exerciseId: string,
  exerciseName?: string
): ExerciseUsageSummary {
  const targetId = String(exerciseId || "").toLowerCase().trim();
  const targetName = String(exerciseName || "").toLowerCase().trim();
  const locations: ExerciseUsageLocation[] = [];
  const programLevelSet = new Set<string>();
  const seenKeys = new Set<string>();

  const isMatch = (ex: any) => {
    if (!ex) return false;
    const itemId = String(ex.exerciseId || ex.id || "").toLowerCase().trim();
    const itemName = String(ex.exerciseName || ex.name || "").toLowerCase().trim();
    if (targetId && (itemId === targetId || itemName === targetId)) return true;
    if (targetName && (itemId === targetName || itemName === targetName)) return true;
    return false;
  };

  // 1. Scan new level storage cache
  for (const [programId, levelsMap] of Object.entries(levelCache)) {
    if (!levelsMap) continue;
    for (const levelId of ALL_DRILL_LEVELS) {
      const bucket = levelsMap[levelId];
      if (!bucket) continue;
      for (const dayDoc of Object.values(bucket.days)) {
        for (const ex of dayDoc.exercises || []) {
          if (isMatch(ex)) {
            const key = `${programId}::${levelId}::${dayDoc.dayId}::${ex.entryId}`;
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              programLevelSet.add(`${programId} (${LEVEL_TITLES[levelId]})`);
              locations.push({
                programId,
                levelId,
                dayId: dayDoc.dayId,
                day: dayDoc.day,
                entryId: ex.entryId,
                source: "level_storage"
              });
            }
          }
        }
      }
    }
  }

  // 2. Scan legacy schedule overrides for any unmigrated programs
  const legacy = getScheduleOverrides();
  for (const [programId, rawProg] of Object.entries(legacy || {})) {
    if (!rawProg || typeof rawProg !== "object" || programId.startsWith("_")) continue;
    for (const [slotKey, rawDay] of Object.entries(rawProg)) {
      if (!rawDay || typeof rawDay !== "object") continue;
      const dayNum = slotKey.startsWith("cycle_")
        ? parseInt(slotKey.replace("cycle_", ""), 10) || 1
        : parseInt(slotKey.replace(/^day_/, ""), 10) || 1;
      for (const levelId of ALL_DRILL_LEVELS) {
        if (hasLevelStorageDocs(programId, levelId)) continue;
        const drills = extractLegacyTierDrills(rawDay, levelId);
        for (const ex of drills) {
          if (isMatch(ex)) {
            const key = `${programId}::${levelId}::${slotKey}::legacy`;
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              programLevelSet.add(`${programId} (${LEVEL_TITLES[levelId]})`);
              locations.push({
                programId,
                levelId,
                dayId: slotKey,
                day: dayNum,
                entryId: ex.entryId || ex.id,
                source: "legacy"
              });
            }
          }
        }
      }
    }
  }

  const programLevelLabels = Array.from(programLevelSet).sort();
  return {
    totalOccurrences: locations.length,
    programLevelCount: programLevelLabels.length,
    locations,
    programLevelLabels
  };
}

export async function removeExerciseFromAllLevelStorage(
  exerciseId: string,
  exerciseName?: string,
  updatedBy = "admin"
): Promise<number> {
  const usage = findExerciseUsageAcrossPrograms(exerciseId, exerciseName);
  let removed = 0;
  const affectedDayKeys = new Set<string>();

  for (const loc of usage.locations) {
    if (loc.source !== "level_storage" || !loc.entryId) continue;
    const bucket = levelCache[loc.programId]?.[loc.levelId];
    const dayDoc = bucket?.days?.[loc.dayId];
    if (!dayDoc) continue;
    const updated = removeEntryFromDayDoc(dayDoc, loc.entryId);
    if (updated.exercises.length !== dayDoc.exercises.length) {
      removed += dayDoc.exercises.length - updated.exercises.length;
      setCachedLevelDay(loc.programId, loc.levelId, updated, { updatedBy });
      affectedDayKeys.add(`${loc.programId}::${loc.levelId}::${loc.dayId}`);
    }
  }

  if (db && affectedDayKeys.size > 0 && getVerifiedFirebaseUid()) {
    try {
      const batch = writeBatch(db);
      for (const composite of affectedDayKeys) {
        const [programId, levelId, dayId] = composite.split("::") as [string, DrillLevelId, string];
        const dayDoc = levelCache[programId]?.[levelId]?.days?.[dayId];
        if (!dayDoc) continue;
        batch.set(
          doc(db, "challenge_programs", programId, "levels", levelId, "days", dayId),
          cleanFirestoreData(dayDoc),
          { merge: false }
        );
      }
      await batch.commit();
    } catch (err) {
      console.warn("[challengeLevelStorage] Failed syncing global removal to level docs:", err);
    }
  }

  return removed;
}
