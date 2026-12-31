import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  startAfter,
  where,
  type QueryDocumentSnapshot
} from "firebase/firestore";
import {
  classifyFirestoreError,
  cleanFirestoreData,
  db,
  fetchWithFirebaseAuth,
  handleFirestoreError,
  isFirestoreQuotaExhausted,
  markFirestoreQuotaExhausted,
  OperationType,
  waitForVerifiedFirebaseUid
} from "../lib/firebase";
import type { NutritionGoalKey } from "../types";
import {
  addDaysToLocalDateKey,
  buildClientTimeContextPayload,
  getLocalDateKey as tzGetLocalDateKey,
  getNowTimeContext,
  getWeekStartMondayKey,
  resolveUserTimeZone,
} from "../utils/timezone";

export type NutritionEntryType =
  | "food"
  | "water"
  | "exercise"
  | "weight"
  | "sugar"
  | "challenge"
  | "targets";
export type MealSlot = "Breakfast" | "Lunch" | "Dinner" | "Snack";

export function reconcileMacrosAndCalories<T extends { calories?: number; proteinG?: number; carbsG?: number; fatG?: number }>(item: T): T {
  const p = Math.max(0, Number(item.proteinG) || 0);
  const c = Math.max(0, Number(item.carbsG) || 0);
  const f = Math.max(0, Number(item.fatG) || 0);
  const stated = Math.round(Number(item.calories) || 0);
  const macroCal = Math.round(p * 4 + c * 4 + f * 9);
  if (macroCal > 0) {
    if (stated <= 0 || (Math.abs(stated - macroCal) > 35 && Math.abs(stated - macroCal) / macroCal > 0.15)) {
      return { ...item, calories: macroCal };
    }
  }
  return item;
}

export interface NutritionEntry {
  id: string;
  userId: string;
  type: NutritionEntryType;
  date: string; // YYYY-MM-DD local date
  createdAt: string;
  updatedAt: string;
  // Food fields
  mealSlot?: MealSlot;
  mealName?: string;
  ingredients?: string[];
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  fiberG?: number;
  photoDataUrl?: string;
  confidence?: number;
  // Water fields
  waterGlasses?: number;
  waterMl?: number;
  // Exercise fields
  exerciseName?: string;
  durationMin?: number;
  // Weight fields
  weightKg?: number;
  // Sugar tracker fields
  sugarGrams?: number;
  sugarCategory?: string;
  sugarMode?: "limit" | "cut";
  cravingTrigger?: string;
  swapChosen?: string;
  // Challenge check-in fields
  challengeId?: string;
  challengeTitle?: string;
  dayCompleted?: number;
  taskChecked?: string;
  // Targets snapshot fields
  calorieTarget?: number;
  proteinTargetG?: number;
  carbsTargetG?: number;
  fatTargetG?: number;
  waterTargetGlasses?: number;
  goal?: NutritionGoalKey;
  // Shared optional note
  notes?: string;
}

export interface NutritionChallengeDef {
  id: string;
  title: string;
  durationDays: number;
  subtitle: string;
  dailyTasks: string[];
  badge: string;
}

export interface PlannedMealItem {
  id: string;
  slot: MealSlot;
  dishName: string;
  localNote: string;
  ingredients: string[];
  estimatedCost: string;
  prepMinutes: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  calorieSource: "Estimated" | "Verified";
}

export interface NextMealRecommendation {
  slot: MealSlot;
  dishName: string;
  reason: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  ingredients: string[];
  prepMinutes: number;
  estimatedCost?: string;
  isWorkoutDay?: boolean;
  remainingCaloriesBeforeMeal?: number;
}

export interface CountryMealPlan {
  dateKey: string;
  country: string;
  currency: string;
  budget: string;
  calorieSource: "Estimated" | "Verified";
  safetyNote: string;
  generatedAt: string;
  suggestedMealSlot?: MealSlot;
  trainingDayNote?: string;
  nextMealSuggestion?: NextMealRecommendation;
  meals: PlannedMealItem[];
}

export const NUTRITION_CHALLENGES_SEED: NutritionChallengeDef[] = [
  {
    id: "7-day-sugar-reset",
    title: "7-Day Sugar Reset",
    durationDays: 7,
    subtitle: "Eliminate sugary drinks and replace sweets with whole fruit swaps for 7 days.",
    badge: "Zero Added Drink",
    dailyTasks: [
      "Replace any soda or packaged juice with water + lime/mint",
      "Pair afternoon craving with whole fruit or nuts",
      "Log your added sugar status in the Sugar tab"
    ]
  },
  {
    id: "14-day-natural-foods",
    title: "14-Day Natural Foods",
    durationDays: 14,
    subtitle: "Build 80%+ of meals from unrefined grains, tubers, beans, eggs, fish, seeds, and fresh produce.",
    badge: "Whole-Food Pro",
    dailyTasks: [
      "Eat 2 servings of colorful vegetables today",
      "Choose whole tuber or unrefined grain over pastry",
      "Snap or log your main whole-food meal"
    ]
  },
  {
    id: "7-day-hydration",
    title: "7-Day Hydration",
    durationDays: 7,
    subtitle: "Hit your daily water bottle goal consistently to sharpen recovery and appetite control.",
    badge: "Hydration Streak",
    dailyTasks: [
      "Drink 1 glass (250 ml) immediately upon waking",
      "Drink 1 glass 20 mins before lunch & dinner",
      "Hit 100% of your daily water glass target"
    ]
  },
  {
    id: "nuts-and-seeds-week",
    title: "Nuts and Seeds Week",
    durationDays: 7,
    subtitle: "Add a daily portion-controlled serving of mineral-rich seeds or safe nuts.",
    badge: "Mineral Boost",
    dailyTasks: [
      "Include 1 measured serving (28 g / 2 tbsp) of seeds or safe nuts",
      "Choose roasted/raw unsweetened instead of glazed snacks"
    ]
  },
  {
    id: "21-day-fruit-variety",
    title: "21-Day Fruit Variety",
    durationDays: 21,
    subtitle: "Rotate seasonal fruits across colors to boost potassium, enzymes, and gut diversity.",
    badge: "Rainbow Fuel",
    dailyTasks: [
      "Eat at least 2 different whole fruits today",
      "Choose whole fruit instead of strained juice"
    ]
  }
];

export interface MealAnalysisResult {
  mealName: string;
  ingredients: string[];
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  confidence: number;
}

export interface ResizedJpegResult {
  dataUrl: string;
  base64: string;
  byteLength: number;
  width: number;
  height: number;
}

const LOCAL_CACHE_PREFIX = "afh_nutrition_entries_v1_";

export function getLocalDateKey(input: Date = new Date(), timeZone?: string | null): string {
  return tzGetLocalDateKey(input, resolveUserTimeZone(timeZone));
}

export function addDaysToDateKey(dateKey: string, offsetDays: number): string {
  return addDaysToLocalDateKey(dateKey, offsetDays);
}

export function getWeekStartMonday(dateKey: string): string {
  return getWeekStartMondayKey(dateKey);
}

export function computeBase64ByteLength(base64: string): number {
  const clean = base64.replace(/\s+/g, "");
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

/**
 * Resizes a File/Blob or active <video> frame on Canvas to maxDim (default 720px)
 * and compresses JPEG quality until decoded byte length <= maxBytes (default 150 KB).
 */
export async function resizeImageToJpegBase64(
  source: File | Blob | HTMLVideoElement,
  maxDim: number = 720,
  maxBytes: number = 150 * 1024
): Promise<ResizedJpegResult> {
  if (typeof document === "undefined") {
    throw new Error("Canvas image processing requires a browser environment.");
  }

  let srcWidth = 0;
  let srcHeight = 0;
  let drawSource: CanvasImageSource;

  if (typeof HTMLVideoElement !== "undefined" && source instanceof HTMLVideoElement) {
    srcWidth = source.videoWidth || 1280;
    srcHeight = source.videoHeight || 720;
    drawSource = source;
  } else {
    const blob = source as Blob;
    const rawDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Could not read selected image."));
      reader.readAsDataURL(blob);
    });

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Failed to decode meal image."));
      el.src = rawDataUrl;
    });

    srcWidth = img.naturalWidth || img.width || 720;
    srcHeight = img.naturalHeight || img.height || 720;
    drawSource = img;
  }

  let currentMaxDim = Math.max(120, maxDim);
  let lastResult: ResizedJpegResult | null = null;

  for (let dimPass = 0; dimPass < 3; dimPass++) {
    const scale = Math.min(1, currentMaxDim / Math.max(srcWidth, srcHeight, 1));
    const width = Math.max(1, Math.round(srcWidth * scale));
    const height = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not initialize 2D canvas context.");
    }
    ctx.drawImage(drawSource, 0, 0, width, height);

    const qualities = [0.82, 0.72, 0.62, 0.52, 0.42];
    for (const q of qualities) {
      const dataUrl = canvas.toDataURL("image/jpeg", q);
      const base64 = dataUrl.split(",")[1] || "";
      const byteLength = computeBase64ByteLength(base64);
      lastResult = { dataUrl, base64, byteLength, width, height };
      if (byteLength <= maxBytes) {
        return lastResult;
      }
    }
    currentMaxDim = Math.round(currentMaxDim * 0.72);
  }

  if (!lastResult) {
    throw new Error("Unable to compress meal image.");
  }
  return lastResult;
}

function readLocalCache(uid: string): NutritionEntry[] {
  if (typeof window === "undefined" || !uid) return [];
  try {
    const raw = localStorage.getItem(`${LOCAL_CACHE_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function readLocalNutritionEntries(uid: string): NutritionEntry[] {
  return readLocalCache(uid);
}

function writeLocalCache(uid: string, entries: NutritionEntry[]): void {
  if (typeof window === "undefined" || !uid) return;
  try {
    const sorted = [...entries]
      .sort((a, b) => (b.createdAt || b.date).localeCompare(a.createdAt || a.date))
      .slice(0, 250);
    localStorage.setItem(`${LOCAL_CACHE_PREFIX}${uid}`, JSON.stringify(sorted));
  } catch {
    // Ignore storage quota warnings on large photo sets by pruning oldest photos
    try {
      const stripped = entries.slice(0, 100).map((e, idx) =>
        idx > 25 && e.photoDataUrl ? { ...e, photoDataUrl: undefined } : e
      );
      localStorage.setItem(`${LOCAL_CACHE_PREFIX}${uid}`, JSON.stringify(stripped));
    } catch {}
  }
}

function upsertLocalEntry(uid: string, entry: NutritionEntry): void {
  const existing = readLocalCache(uid);
  const idx = existing.findIndex((item) => item.id === entry.id);
  if (idx >= 0) {
    existing[idx] = entry;
  } else {
    existing.unshift(entry);
  }
  writeLocalCache(uid, existing);
}

function removeLocalEntry(uid: string, entryId: string): void {
  const filtered = readLocalCache(uid).filter((item) => item.id !== entryId);
  writeLocalCache(uid, filtered);
}

/**
 * Strips any extraneous or undefined fields so every nutrition_entries document
 * stays strictly within the <= 20-key Firestore security rule limit.
 */
function sanitizeEntryForFirestore(entry: NutritionEntry): Record<string, any> {
  const allowedBase: Record<string, any> = {
    id: entry.id,
    userId: entry.userId,
    type: entry.type,
    date: entry.date,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt
  };

  if (entry.type === "food") {
    if (entry.mealSlot) allowedBase.mealSlot = entry.mealSlot;
    if (entry.mealName !== undefined) allowedBase.mealName = String(entry.mealName).slice(0, 120);
    if (Array.isArray(entry.ingredients)) {
      allowedBase.ingredients = entry.ingredients.slice(0, 15).map((s) => String(s).slice(0, 80));
    }
    if (entry.calories !== undefined) allowedBase.calories = Math.max(0, Math.min(5000, Math.round(Number(entry.calories) || 0)));
    if (entry.proteinG !== undefined) allowedBase.proteinG = Math.max(0, Math.min(500, Math.round(Number(entry.proteinG) || 0)));
    if (entry.carbsG !== undefined) allowedBase.carbsG = Math.max(0, Math.min(500, Math.round(Number(entry.carbsG) || 0)));
    if (entry.fatG !== undefined) allowedBase.fatG = Math.max(0, Math.min(500, Math.round(Number(entry.fatG) || 0)));
    if (entry.fiberG !== undefined) allowedBase.fiberG = Math.max(0, Math.min(200, Math.round(Number(entry.fiberG) || 0)));
    if (entry.photoDataUrl) allowedBase.photoDataUrl = entry.photoDataUrl;
    if (typeof entry.confidence === "number") allowedBase.confidence = Math.max(0, Math.min(1, entry.confidence));
    if (entry.notes) allowedBase.notes = String(entry.notes).slice(0, 400);
  } else if (entry.type === "water") {
    allowedBase.waterGlasses = Math.round(Number(entry.waterGlasses) || 1);
    allowedBase.waterMl = Math.round(Number(entry.waterMl) || allowedBase.waterGlasses * 250);
  } else if (entry.type === "exercise") {
    allowedBase.exerciseName = String(entry.exerciseName || "Cardio / Workout").slice(0, 120);
    allowedBase.calories = Math.max(0, Math.min(5000, Math.round(Number(entry.calories) || 0)));
    if (entry.durationMin !== undefined) allowedBase.durationMin = Math.max(0, Math.min(600, Math.round(Number(entry.durationMin) || 0)));
    if (entry.notes) allowedBase.notes = String(entry.notes).slice(0, 400);
  } else if (entry.type === "weight") {
    allowedBase.weightKg = Math.round((Number(entry.weightKg) || 0) * 10) / 10;
    if (entry.notes) allowedBase.notes = String(entry.notes).slice(0, 400);
  } else if (entry.type === "sugar") {
    allowedBase.sugarGrams = Math.max(0, Math.min(400, Math.round(Number(entry.sugarGrams) || 0)));
    if (entry.sugarCategory) allowedBase.sugarCategory = String(entry.sugarCategory).slice(0, 60);
    if (entry.sugarMode) allowedBase.sugarMode = entry.sugarMode === "cut" ? "cut" : "limit";
    if (entry.cravingTrigger) allowedBase.cravingTrigger = String(entry.cravingTrigger).slice(0, 60);
    if (entry.swapChosen) allowedBase.swapChosen = String(entry.swapChosen).slice(0, 80);
    if (entry.notes) allowedBase.notes = String(entry.notes).slice(0, 400);
  } else if (entry.type === "challenge") {
    if (entry.challengeId) allowedBase.challengeId = String(entry.challengeId).slice(0, 80);
    if (entry.challengeTitle) allowedBase.challengeTitle = String(entry.challengeTitle).slice(0, 100);
    if (entry.dayCompleted !== undefined) allowedBase.dayCompleted = Math.max(1, Math.round(Number(entry.dayCompleted) || 1));
    if (entry.taskChecked) allowedBase.taskChecked = String(entry.taskChecked).slice(0, 140);
    if (entry.notes) allowedBase.notes = String(entry.notes).slice(0, 400);
  } else if (entry.type === "targets") {
    if (entry.calorieTarget !== undefined) allowedBase.calorieTarget = Math.round(Number(entry.calorieTarget) || 2000);
    if (entry.proteinTargetG !== undefined) allowedBase.proteinTargetG = Math.round(Number(entry.proteinTargetG) || 120);
    if (entry.carbsTargetG !== undefined) allowedBase.carbsTargetG = Math.round(Number(entry.carbsTargetG) || 200);
    if (entry.fatTargetG !== undefined) allowedBase.fatTargetG = Math.round(Number(entry.fatTargetG) || 60);
    if (entry.waterTargetGlasses !== undefined) allowedBase.waterTargetGlasses = Math.round(Number(entry.waterTargetGlasses) || 8);
    if (entry.goal) allowedBase.goal = entry.goal;
  }

  return cleanFirestoreData(allowedBase);
}

const inFlightRangeQueries = new Map<string, Promise<{ entries: NutritionEntry[]; syncWarning?: string }>>();

export async function loadNutritionEntriesRange(
  uid: string,
  startDate: string,
  endDate: string,
  limitCount: number = 220
): Promise<{ entries: NutritionEntry[]; syncWarning?: string }> {
  const cached = readLocalCache(uid).filter((e) => e.date >= startDate && e.date <= endDate);

  if (!db || !uid || isFirestoreQuotaExhausted()) {
    return { entries: cached };
  }

  const dedupeKey = `${uid}::${startDate}::${endDate}::${limitCount}`;
  const existingReq = inFlightRangeQueries.get(dedupeKey);
  if (existingReq) return existingReq;

  const task = (async (): Promise<{ entries: NutritionEntry[]; syncWarning?: string }> => {
    const verifiedUid = await waitForVerifiedFirebaseUid(uid, 2000);
    if (!verifiedUid) {
      return { entries: cached };
    }

    try {
      const q = query(
        collection(db, "nutrition_entries"),
        where("userId", "==", verifiedUid),
        where("date", ">=", startDate),
        where("date", "<=", endDate),
        orderBy("date", "desc"),
        limit(limitCount)
      );
      const snap = await getDocs(q);
      const remote: NutritionEntry[] = [];
      snap.forEach((d) => {
        const data = d.data() as NutritionEntry;
        remote.push({ ...data, id: data.id || d.id });
      });

      // Merge remote + any unsynced local cache items cleanly
      const map = new Map<string, NutritionEntry>();
      cached.forEach((e) => map.set(e.id, e));
      remote.forEach((e) => map.set(e.id, e));
      const merged = Array.from(map.values()).sort((a, b) =>
        (b.createdAt || b.date).localeCompare(a.createdAt || a.date)
      );

      // Update whole local cache gently
      const allLocal = readLocalCache(uid);
      const allMap = new Map<string, NutritionEntry>();
      allLocal.forEach((e) => allMap.set(e.id, e));
      remote.forEach((e) => allMap.set(e.id, e));
      writeLocalCache(uid, Array.from(allMap.values()));

      return { entries: merged };
    } catch (err: any) {
      const classified = classifyFirestoreError(err, "nutrition_entries");
      if (classified.isQuota) markFirestoreQuotaExhausted();
      handleFirestoreError(err, OperationType.LIST, "nutrition_entries");
      return {
        entries: cached,
        syncWarning: classified.code === "permission-denied"
          ? "Using device cache until Firestore rules are published."
          : classified.message
      };
    }
  })().finally(() => {
    inFlightRangeQueries.delete(dedupeKey);
  });

  inFlightRangeQueries.set(dedupeKey, task);
  return task;
}

export interface DiaryPageResult {
  entries: NutritionEntry[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
  syncWarning?: string;
}

export async function loadNutritionDiaryPage(
  uid: string,
  pageSize: number = 10,
  cursor?: QueryDocumentSnapshot | null
): Promise<DiaryPageResult> {
  const localAll = readLocalCache(uid).sort((a, b) =>
    (b.createdAt || b.date).localeCompare(a.createdAt || a.date)
  );

  if (!db || !uid || isFirestoreQuotaExhausted()) {
    return {
      entries: localAll.slice(0, pageSize),
      lastDoc: null,
      hasMore: localAll.length > pageSize
    };
  }

  const verifiedUid = await waitForVerifiedFirebaseUid(uid, 2000);
  if (!verifiedUid) {
    return {
      entries: localAll.slice(0, pageSize),
      lastDoc: null,
      hasMore: localAll.length > pageSize
    };
  }

  try {
    const constraints: any[] = [
      where("userId", "==", verifiedUid),
      orderBy("date", "desc"),
      limit(pageSize + 1)
    ];
    if (cursor) {
      constraints.push(startAfter(cursor));
    }
    const q = query(collection(db, "nutrition_entries"), ...constraints);
    const snap = await getDocs(q);
    const docs = snap.docs;
    const hasMore = docs.length > pageSize;
    const pageDocs = hasMore ? docs.slice(0, pageSize) : docs;
    const entries: NutritionEntry[] = pageDocs.map((d) => {
      const data = d.data() as NutritionEntry;
      return { ...data, id: data.id || d.id };
    });

    if (!cursor && entries.length === 0 && localAll.length > 0) {
      return { entries: localAll.slice(0, pageSize), lastDoc: null, hasMore: localAll.length > pageSize };
    }

    return {
      entries,
      lastDoc: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
      hasMore
    };
  } catch (err: any) {
    const classified = classifyFirestoreError(err, "nutrition_entries");
    if (classified.isQuota) markFirestoreQuotaExhausted();
    handleFirestoreError(err, OperationType.LIST, "nutrition_entries");
    return {
      entries: localAll.slice(0, pageSize),
      lastDoc: null,
      hasMore: localAll.length > pageSize,
      syncWarning: classified.message
    };
  }
}

export async function saveNutritionEntry(
  uid: string,
  draft: Omit<NutritionEntry, "id" | "userId" | "createdAt" | "updatedAt"> & { id?: string }
): Promise<{ entry: NutritionEntry; synced: boolean; error?: string }> {
  const nowIso = new Date().toISOString();
  const id = draft.id || `nut_${draft.type}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const entry: NutritionEntry = {
    ...draft,
    id,
    userId: uid || "guest",
    date: draft.date || getLocalDateKey(),
    createdAt: nowIso,
    updatedAt: nowIso
  };

  upsertLocalEntry(uid || "guest", entry);

  if (!db || !uid || isFirestoreQuotaExhausted()) {
    return { entry, synced: false };
  }

  const verifiedUid = await waitForVerifiedFirebaseUid(uid, 2500);
  if (!verifiedUid || verifiedUid !== uid) {
    return {
      entry,
      synced: false,
      error: "Saved on this device. Please sign in to sync calorie targets and entries to the cloud."
    };
  }

  try {
    const payload = sanitizeEntryForFirestore({ ...entry, userId: verifiedUid });
    await setDoc(doc(db, "nutrition_entries", id), payload);
    return { entry: { ...entry, userId: verifiedUid }, synced: true };
  } catch (err: any) {
    const classified = classifyFirestoreError(err, `nutrition_entries/${id}`);
    if (classified.isQuota) markFirestoreQuotaExhausted();
    handleFirestoreError(err, OperationType.CREATE, `nutrition_entries/${id}`);
    return { entry, synced: false, error: classified.message };
  }
}

export async function updateNutritionEntry(
  uid: string,
  entry: NutritionEntry
): Promise<{ entry: NutritionEntry; synced: boolean; error?: string }> {
  const updated: NutritionEntry = {
    ...entry,
    userId: uid || entry.userId,
    updatedAt: new Date().toISOString()
  };

  upsertLocalEntry(uid || "guest", updated);

  if (!db || !uid || isFirestoreQuotaExhausted()) {
    return { entry: updated, synced: false };
  }

  const verifiedUid = await waitForVerifiedFirebaseUid(uid, 2500);
  if (!verifiedUid || verifiedUid !== uid) {
    return {
      entry: updated,
      synced: false,
      error: "Updated on this device. Please sign in to sync changes to the cloud."
    };
  }

  try {
    const payload = sanitizeEntryForFirestore({ ...updated, userId: verifiedUid });
    await setDoc(doc(db, "nutrition_entries", updated.id), payload, { merge: true });
    return { entry: { ...updated, userId: verifiedUid }, synced: true };
  } catch (err: any) {
    const classified = classifyFirestoreError(err, `nutrition_entries/${updated.id}`);
    if (classified.isQuota) markFirestoreQuotaExhausted();
    handleFirestoreError(err, OperationType.UPDATE, `nutrition_entries/${updated.id}`);
    return { entry: updated, synced: false, error: classified.message };
  }
}

export async function deleteNutritionEntry(
  uid: string,
  entryId: string
): Promise<{ synced: boolean; error?: string }> {
  removeLocalEntry(uid || "guest", entryId);

  if (!db || !uid || isFirestoreQuotaExhausted()) {
    return { synced: false };
  }

  const verifiedUid = await waitForVerifiedFirebaseUid(uid, 2500);
  if (!verifiedUid || verifiedUid !== uid) {
    return {
      synced: false,
      error: "Removed on this device. Please sign in to sync deletion to the cloud."
    };
  }

  try {
    await deleteDoc(doc(db, "nutrition_entries", entryId));
    return { synced: true };
  } catch (err: any) {
    const classified = classifyFirestoreError(err, `nutrition_entries/${entryId}`);
    if (classified.isQuota) markFirestoreQuotaExhausted();
    handleFirestoreError(err, OperationType.DELETE, `nutrition_entries/${entryId}`);
    return { synced: false, error: classified.message };
  }
}

export async function analyzeMealPhotoWithServer(payload: {
  imageBase64?: string;
  notes?: string;
  timeZone?: string | null;
}): Promise<{ ok: boolean; result?: MealAnalysisResult; fallback?: boolean; error?: string }> {
  try {
    const res = await fetchWithFirebaseAuth("/api/nutrition/analyze", {
      method: "POST",
      body: JSON.stringify({
        imageBase64: payload.imageBase64 || "",
        notes: payload.notes || "",
        clientTimeContext: buildClientTimeContextPayload(payload.timeZone)
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        fallback: Boolean(data?.fallback) || res.status === 503 || res.status === 502,
        error: data?.error || `Meal analysis unavailable (${res.status}). Enter values manually.`
      };
    }

    if (data?.result) {
      return { ok: true, result: data.result as MealAnalysisResult };
    }
    return {
      ok: false,
      fallback: true,
      error: data?.error || "Could not extract meal nutrition. Enter values manually."
    };
  } catch (err: any) {
    return {
      ok: false,
      fallback: true,
      error: err?.message || "Network unavailable. Enter meal macros manually."
    };
  }
}

export function computeLoggingStreak(entries: NutritionEntry[], referenceDateKey: string = getLocalDateKey()): number {
  const loggedDates = new Set<string>();
  entries.forEach((e) => {
    if (
      e.type === "food" ||
      e.type === "water" ||
      e.type === "exercise" ||
      e.type === "weight" ||
      e.type === "sugar" ||
      e.type === "challenge"
    ) {
      loggedDates.add(e.date);
    }
  });
  if (loggedDates.size === 0) return 0;

  let streak = 0;
  let cursor = loggedDates.has(referenceDateKey)
    ? referenceDateKey
    : addDaysToDateKey(referenceDateKey, -1);

  while (loggedDates.has(cursor) && streak < 365) {
    streak += 1;
    cursor = addDaysToDateKey(cursor, -1);
  }
  return streak;
}

export async function loadNutritionChallenges(): Promise<NutritionChallengeDef[]> {
  if (!db) return NUTRITION_CHALLENGES_SEED;
  const authUid = await waitForVerifiedFirebaseUid(undefined, 2000);
  if (!authUid) return NUTRITION_CHALLENGES_SEED;
  try {
    const q = query(collection(db, "nutrition_challenges"), limit(20));
    const snap = await getDocs(q);
    if (snap.empty) return NUTRITION_CHALLENGES_SEED;
    const map = new Map<string, NutritionChallengeDef>();
    NUTRITION_CHALLENGES_SEED.forEach((c) => map.set(c.id, c));
    snap.forEach((d) => {
      const data = d.data() as any;
      if (data?.id || d.id) {
        const id = String(data.id || d.id);
        map.set(id, {
          id,
          title: String(data.title || "Nutrition Challenge"),
          durationDays: Number(data.durationDays) || 7,
          subtitle: String(data.subtitle || ""),
          dailyTasks: Array.isArray(data.dailyTasks) ? data.dailyTasks.map(String) : [],
          badge: String(data.badge || "Habit Streak")
        });
      }
    });
    return Array.from(map.values());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "nutrition_challenges");
    return NUTRITION_CHALLENGES_SEED;
  }
}

const MEAL_PLAN_CACHE_PREFIX = "afh_meal_plan_v1_";

export function readCachedMealPlanLocal(uid: string, dateKey: string): CountryMealPlan | null {
  try {
    if (typeof localStorage === "undefined" || !uid) return null;
    const raw = localStorage.getItem(`${MEAL_PLAN_CACHE_PREFIX}${uid}_${dateKey}`);
    if (!raw) return null;
    return JSON.parse(raw) as CountryMealPlan;
  } catch {
    return null;
  }
}

export const MEAL_PLAN_UPDATED_EVENT = "afh:meal-plan-updated";

export function writeCachedMealPlanLocal(uid: string, plan: CountryMealPlan): void {
  try {
    if (typeof localStorage === "undefined" || !uid || !plan?.dateKey) return;
    localStorage.setItem(`${MEAL_PLAN_CACHE_PREFIX}${uid}_${plan.dateKey}`, JSON.stringify(plan));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(MEAL_PLAN_UPDATED_EVENT, { detail: { uid, plan } }));
    }
  } catch {}
}

export interface LoggedMealBrief {
  mealSlot?: string;
  mealName?: string;
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
}

export interface RemainingTargetsBrief {
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
}

export function enrichPlanWithLiveNextMeal(
  plan: CountryMealPlan,
  opts: {
    timeZone?: string | null;
    loggedToday?: LoggedMealBrief[];
    remainingTargets?: RemainingTargetsBrief;
    isWorkoutDay?: boolean;
    workoutTitle?: string;
  }
): CountryMealPlan {
  const nowCtx = getNowTimeContext(opts.timeZone);
  const slot = nowCtx.suggestedMealSlot as MealSlot;
  const loggedSlots = new Set(
    (opts.loggedToday || []).map((m) => String(m.mealSlot || "").toLowerCase())
  );
  const rawMeals = Array.isArray(plan.meals) ? plan.meals : [];
  const meals = rawMeals.map(reconcileMacrosAndCalories);
  const exactSlotMeal = meals.find((m) => m.slot.toLowerCase() === slot.toLowerCase());
  const firstUnloggedMeal = meals.find((m) => !loggedSlots.has(m.slot.toLowerCase()));
  const chosen = (!loggedSlots.has(slot.toLowerCase()) && exactSlotMeal) || exactSlotMeal || firstUnloggedMeal || meals[0];

  const remCal = Math.max(0, Math.round(Number(opts.remainingTargets?.calories) || 0));
  const remProt = Math.max(0, Math.round(Number(opts.remainingTargets?.proteinG) || 0));
  const isWorkout = Boolean(opts.isWorkoutDay);
  const trainingDayNote = isWorkout
    ? `Training Day${opts.workoutTitle ? ` (${opts.workoutTitle})` : ""}: prioritize lean protein + clean carbohydrates for energy & recovery.`
    : "Rest & Recovery Day: focus on whole-food protein, micronutrient vegetables, fruit snacks, and steady hydration.";

  if (!chosen) {
    return {
      ...plan,
      suggestedMealSlot: slot,
      trainingDayNote,
    };
  }

  const slotAlreadyLogged = loggedSlots.has(slot.toLowerCase());
  const reasonParts = [
    slotAlreadyLogged
      ? `${slot} already logged — next up is ${chosen.slot}`
      : `Best fit for right now (${nowCtx.localTime} · ${slot})`,
    remCal > 0
      ? `${remCal} kcal${remProt > 0 ? ` & ${remProt}g protein` : ""} left today`
      : "Targets nearly met — keep portions light & clean",
    isWorkout ? "workout fuel priority" : "rest-day recovery balance"
  ];

  return {
    ...plan,
    suggestedMealSlot: slot,
    trainingDayNote,
    nextMealSuggestion: {
      slot: chosen.slot,
      dishName: chosen.dishName,
      reason: reasonParts.join(" · "),
      calories: chosen.calories,
      proteinG: chosen.proteinG,
      carbsG: chosen.carbsG,
      fatG: chosen.fatG,
      ingredients: chosen.ingredients,
      prepMinutes: chosen.prepMinutes,
      estimatedCost: chosen.estimatedCost,
      isWorkoutDay: isWorkout,
      remainingCaloriesBeforeMeal: remCal || undefined,
    }
  };
}

const inFlightMealPlanRequests = new Map<string, Promise<{ ok: boolean; plan?: CountryMealPlan; premiumRequired?: boolean; error?: string }>>();

export async function requestCountryMealPlan(
  uid: string,
  payload: {
    country?: string;
    currency?: string;
    budget?: string;
    availableFoods?: string[];
    dislikes?: string;
    allergies?: string;
    targets?: Record<string, any> | null;
    mealsPerDay?: number;
    cookingTime?: number;
    cravings?: string[];
    dietaryRestrictions?: string;
    dateKey?: string;
    forceRegenerate?: boolean;
    timeZone?: string | null;
    loggedToday?: LoggedMealBrief[];
    remainingTargets?: RemainingTargetsBrief;
    isWorkoutDay?: boolean;
    workoutTitle?: string;
  }
): Promise<{ ok: boolean; plan?: CountryMealPlan; premiumRequired?: boolean; error?: string }> {
  const tz = resolveUserTimeZone(payload.timeZone);
  const dateKey = payload.dateKey || tzGetLocalDateKey(Date.now(), tz);
  if (!payload.forceRegenerate) {
    const localHit = readCachedMealPlanLocal(uid, dateKey);
    if (localHit && Array.isArray(localHit.meals) && localHit.meals.length > 0) {
      const enriched = enrichPlanWithLiveNextMeal(localHit, {
        timeZone: tz,
        loggedToday: payload.loggedToday,
        remainingTargets: payload.remainingTargets,
        isWorkoutDay: payload.isWorkoutDay,
        workoutTitle: payload.workoutTitle
      });
      return { ok: true, plan: enriched };
    }
  }

  const dedupeKey = `${uid}::${dateKey}::${payload.forceRegenerate ? "regen" : "load"}`;
  const existingReq = inFlightMealPlanRequests.get(dedupeKey);
  if (existingReq) return existingReq;

  const task = (async (): Promise<{ ok: boolean; plan?: CountryMealPlan; premiumRequired?: boolean; error?: string }> => {
    try {
      const res = await fetchWithFirebaseAuth("/api/nutrition/meal-plan", {
        method: "POST",
        body: JSON.stringify({
          ...payload,
          dateKey,
          clientTimeContext: buildClientTimeContextPayload(tz)
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 403 && data?.premiumRequired) {
        return { ok: false, premiumRequired: true, error: data?.error || "Premium subscription required." };
      }
      if (!res.ok || !data?.plan) {
        return { ok: false, error: data?.error || "Could not load today's meal plan." };
      }
      const enriched = enrichPlanWithLiveNextMeal(data.plan as CountryMealPlan, {
        timeZone: tz,
        loggedToday: payload.loggedToday,
        remainingTargets: payload.remainingTargets,
        isWorkoutDay: payload.isWorkoutDay,
        workoutTitle: payload.workoutTitle
      });
      writeCachedMealPlanLocal(uid, enriched);
      return { ok: true, plan: enriched };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Network unavailable while loading meal plan." };
    }
  })().finally(() => {
    inFlightMealPlanRequests.delete(dedupeKey);
  });

  inFlightMealPlanRequests.set(dedupeKey, task);
  return task;
}

export interface MacroMealFitCandidate {
  id: string;
  name: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  defaultSlot?: MealSlot;
  priceNaira?: number;
  serving?: string;
}

export function pickBestMacroFitMeal<T extends MacroMealFitCandidate>(
  meals: T[],
  remainingTargets: RemainingTargetsBrief,
  preferredSlot: MealSlot,
  excludeNames: string[] = []
): { meal: T | null; fitLabel: string } {
  if (!Array.isArray(meals) || meals.length === 0) {
    return { meal: null, fitLabel: "" };
  }

  const excludedLower = new Set(excludeNames.map((n) => String(n || "").trim().toLowerCase()).filter(Boolean));
  const remCal = Math.max(0, Math.round(Number(remainingTargets?.calories) || 0));
  const remProt = Math.max(0, Math.round(Number(remainingTargets?.proteinG) || 0));
  const targetMealCal = remCal > 0 ? Math.min(Math.max(220, remCal), remCal > 1000 ? Math.round(remCal * 0.48) : remCal) : 450;

  let best: T | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const item of meals) {
    let score = 0;
    const isExcluded = excludedLower.has(item.name.trim().toLowerCase());
    if (isExcluded) score -= 250;

    if (item.defaultSlot && item.defaultSlot.toLowerCase() === preferredSlot.toLowerCase()) {
      score += 40;
    }

    if (remCal > 0) {
      const calDiff = item.calories - remCal;
      if (calDiff <= 40) {
        score += 65 - Math.abs(targetMealCal - item.calories) * 0.08;
      } else {
        score -= calDiff * 0.32;
      }
    } else {
      score -= item.calories * 0.12;
    }

    if (remProt > 0) {
      const proteinCoverage = Math.min(item.proteinG, remProt) / Math.max(12, remProt);
      score += proteinCoverage * 48;
    } else {
      score += item.proteinG * 0.4;
    }

    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  const chosen = reconcileMacrosAndCalories(best || meals[0]);
  let fitLabel = "";
  if (remCal > 0) {
    if (chosen.calories <= remCal + 40 && remProt > 0) {
      fitLabel = `Fits ${remCal} kcal left · ${chosen.proteinG}g/${remProt}g protein`;
    } else if (chosen.calories <= remCal + 40) {
      fitLabel = `Fits within ${remCal} kcal left`;
    } else {
      fitLabel = `${remCal} kcal left · tap Swap for lighter fit`;
    }
  } else {
    fitLabel = "Daily calorie budget reached · swap for lighter pick";
  }

  return { meal: chosen, fitLabel };
}

export async function requestMacroMealSwaps(payload: {
  mealSlot: MealSlot;
  currentDishName?: string;
  preferenceNote?: string;
  remainingTargets: RemainingTargetsBrief;
  loggedToday?: LoggedMealBrief[];
  isWorkoutDay?: boolean;
  workoutTitle?: string;
  country?: string;
  currency?: string;
  budget?: string;
  allergies?: string;
  dislikes?: string;
  dietaryRestrictions?: string;
  timeZone?: string | null;
}): Promise<{
  ok: boolean;
  swaps?: PlannedMealItem[];
  safetyNote?: string;
  premiumRequired?: boolean;
  error?: string;
}> {
  const tz = resolveUserTimeZone(payload.timeZone);
  try {
    const res = await fetchWithFirebaseAuth("/api/nutrition/meal-swaps", {
      method: "POST",
      body: JSON.stringify({
        ...payload,
        clientTimeContext: buildClientTimeContextPayload(tz)
      })
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 403 && data?.premiumRequired) {
      return { ok: false, premiumRequired: true, error: data?.error || "Premium subscription required." };
    }
    if (!res.ok || !Array.isArray(data?.swaps)) {
      return { ok: false, error: data?.error || "Could not load macro-calibrated meal swaps." };
    }
    return {
      ok: true,
      swaps: data.swaps as PlannedMealItem[],
      safetyNote: typeof data?.safetyNote === "string" ? data.safetyNote : undefined
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Network unavailable while loading meal swaps." };
  }
}

export interface CoachChatMessageRecord {
  id: string;
  role: "user" | "assistant";
  message: string;
  createdAt: string;
  threadId?: string;
  threadTitle?: string;
}

const COACH_LOCAL_MSGS_PREFIX = "afh_coach_msgs_v1_";
const COACH_LOCAL_QUOTA_PREFIX = "afh_coach_quota_v1_";

export function readCoachLocalMessages(uid: string): CoachChatMessageRecord[] {
  try {
    if (typeof localStorage === "undefined" || !uid) return [];
    const raw = localStorage.getItem(`${COACH_LOCAL_MSGS_PREFIX}${uid}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeCoachLocalMessages(uid: string, msgs: CoachChatMessageRecord[]): void {
  try {
    if (typeof localStorage === "undefined" || !uid) return;
    localStorage.setItem(`${COACH_LOCAL_MSGS_PREFIX}${uid}`, JSON.stringify(msgs.slice(-100)));
  } catch {}
}

export async function loadCoachMessages(uid: string): Promise<CoachChatMessageRecord[]> {
  const cached = readCoachLocalMessages(uid);
  if (!db || !uid || isFirestoreQuotaExhausted()) return cached;
  try {
    const q = query(
      collection(db, "users", uid, "coach_messages"),
      orderBy("createdAt", "asc"),
      limit(100)
    );
    const snap = await getDocs(q);
    if (snap.empty) return cached;
    const remote: CoachChatMessageRecord[] = snap.docs.map((d) => {
      const data = d.data() as any;
      return {
        id: String(data.id || d.id),
        role: data.role === "user" ? "user" : "assistant",
        message: String(data.message || ""),
        createdAt: String(data.createdAt || new Date().toISOString()),
        ...(typeof data.threadId === "string" && data.threadId ? { threadId: data.threadId } : {}),
        ...(typeof data.threadTitle === "string" && data.threadTitle ? { threadTitle: data.threadTitle } : {}),
      };
    });
    writeCoachLocalMessages(uid, remote);
    return remote;
  } catch {
    return cached;
  }
}

export async function saveCoachMessageRecord(
  uid: string,
  msg: CoachChatMessageRecord
): Promise<void> {
  const existing = readCoachLocalMessages(uid);
  const next = [...existing.filter((m) => m.id !== msg.id), msg].slice(-100);
  writeCoachLocalMessages(uid, next);
  if (!db || !uid || isFirestoreQuotaExhausted()) return;
  try {
    await setDoc(
      doc(db, "users", uid, "coach_messages", msg.id),
      cleanFirestoreData({
        id: msg.id,
        userId: uid,
        role: msg.role,
        message: msg.message.slice(0, 6000),
        createdAt: msg.createdAt,
        ...(msg.threadId ? { threadId: msg.threadId.slice(0, 64) } : {}),
        ...(msg.threadTitle ? { threadTitle: msg.threadTitle.slice(0, 80) } : {}),
      })
    );
  } catch (err: any) {
    const classified = classifyFirestoreError(err, `users/${uid}/coach_messages`);
    if (classified.isQuota) markFirestoreQuotaExhausted();
  }
}

export async function clearCoachMessagesRemote(uid: string, threadId?: string): Promise<void> {
  if (threadId) {
    const existing = readCoachLocalMessages(uid);
    const remaining = existing.filter((m) => (m.threadId || "default") !== threadId);
    writeCoachLocalMessages(uid, remaining);
    if (!db || !uid || isFirestoreQuotaExhausted()) return;
    try {
      const snap = await getDocs(query(collection(db, "users", uid, "coach_messages"), limit(100)));
      await Promise.all(
        snap.docs
          .filter((d) => {
            const tid = (d.data() as any)?.threadId || "default";
            return tid === threadId;
          })
          .map((d) => deleteDoc(d.ref).catch(() => {}))
      );
    } catch {}
    return;
  }

  writeCoachLocalMessages(uid, []);
  if (!db || !uid || isFirestoreQuotaExhausted()) return;
  try {
    const snap = await getDocs(query(collection(db, "users", uid, "coach_messages"), limit(100)));
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
  } catch {}
}

export function getLocalCoachQuota(uid: string, dateKey: string = getLocalDateKey()): number {
  try {
    if (typeof localStorage === "undefined" || !uid) return 0;
    const raw = localStorage.getItem(`${COACH_LOCAL_QUOTA_PREFIX}${uid}_${dateKey}`);
    return Math.max(0, Math.min(40, Math.round(Number(raw) || 0)));
  } catch {
    return 0;
  }
}

export function setLocalCoachQuota(uid: string, count: number, dateKey: string = getLocalDateKey()): void {
  try {
    if (typeof localStorage === "undefined" || !uid) return;
    localStorage.setItem(`${COACH_LOCAL_QUOTA_PREFIX}${uid}_${dateKey}`, String(Math.max(0, Math.min(40, count))));
  } catch {}
}

export async function sendCoachChatMessage(params: {
  uid: string;
  message: string;
  history: CoachChatMessageRecord[];
  userProfile?: Record<string, any> | null;
  coachContextSummary?: string;
  dateKey?: string;
  signal?: AbortSignal;
  onDelta?: (delta: string, fullText: string) => void;
}): Promise<{
  ok: boolean;
  reply?: string;
  used?: number;
  remaining?: number;
  limit?: number;
  limitReached?: boolean;
  premiumRequired?: boolean;
  aborted?: boolean;
  error?: string;
}> {
  const tz = resolveUserTimeZone(params.userProfile?.timeZone);
  const dateKey = params.dateKey || tzGetLocalDateKey(Date.now(), tz);
  const timeoutController = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, 30000);
  const onExternalAbort = () => timeoutController.abort();
  if (params.signal) {
    if (params.signal.aborted) {
      clearTimeout(timeoutId);
      return { ok: false, aborted: true };
    }
    params.signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const res = await fetchWithFirebaseAuth("/api/coach/chat", {
      method: "POST",
      headers: {
        Accept: "text/event-stream",
        "X-User-Timezone": tz
      },
      signal: timeoutController.signal,
      body: JSON.stringify({
        stream: true,
        message: params.message,
        history: params.history.slice(-8),
        userProfile: params.userProfile || undefined,
        coachContextSummary: params.coachContextSummary || undefined,
        dateKey,
        clientTimeContext: buildClientTimeContextPayload(tz)
      })
    });

    const contentType = res.headers.get("content-type") || "";
    if (res.ok && contentType.includes("text/event-stream") && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullText = "";
      let finalMeta: any = null;

      const processChunk = (chunk: string): string | null => {
        const line = chunk.trim();
        if (!line.startsWith("data:")) return null;
        const jsonText = line.slice(5).trim();
        if (!jsonText) return null;
        try {
          const evt = JSON.parse(jsonText);
          if (evt.error) return String(evt.error);
          if (typeof evt.delta === "string" && evt.delta) {
            fullText += evt.delta;
            params.onDelta?.(evt.delta, fullText);
          }
          if (evt.done) {
            finalMeta = evt;
          }
        } catch {}
        return null;
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";

        for (const chunk of parts) {
          const errMsg = processChunk(chunk);
          if (errMsg) return { ok: false, error: errMsg };
        }
      }
      if (buffer.trim()) {
        const errMsg = processChunk(buffer);
        if (errMsg) return { ok: false, error: errMsg };
      }

      const finalReply = (finalMeta?.reply || fullText).trim();
      const used = Number(finalMeta?.used ?? 1);
      if (typeof finalMeta?.used === "number") {
        setLocalCoachQuota(params.uid, finalMeta.used, dateKey);
      }
      if (!finalReply) {
        return { ok: false, error: "Coach response was empty. Tap Retry." };
      }
      return {
        ok: true,
        reply: finalReply,
        used,
        remaining: Number(finalMeta?.remaining ?? Math.max(0, 40 - used)),
        limit: Number(finalMeta?.limit ?? 40)
      };
    }

    const data = await res.json().catch(() => ({}));
    if (typeof data?.used === "number") {
      setLocalCoachQuota(params.uid, data.used, dateKey);
    }
    if (res.status === 403 && data?.premiumRequired) {
      return { ok: false, premiumRequired: true, error: data?.error || "Premium subscription required." };
    }
    if (res.status === 429 || data?.limitReached) {
      setLocalCoachQuota(params.uid, 40, dateKey);
      return {
        ok: false,
        limitReached: true,
        used: 40,
        remaining: 0,
        limit: 40,
        error: data?.error || "Daily AI coach limit reached (40/40 messages)."
      };
    }
    if (!res.ok || !data?.reply) {
      return { ok: false, error: data?.error || "Coach response failed. Tap Retry." };
    }
    return {
      ok: true,
      reply: String(data.reply),
      used: Number(data.used ?? 1),
      remaining: Number(data.remaining ?? 39),
      limit: Number(data.limit ?? 40)
    };
  } catch (err: any) {
    if (err?.name === "AbortError") {
      if (timedOut) {
        return { ok: false, error: "Coach Aura took too long to respond. Tap Retry." };
      }
      return { ok: false, aborted: true };
    }
    return { ok: false, error: err?.message || "Connection lost. Tap Retry." };
  } finally {
    clearTimeout(timeoutId);
    if (params.signal) {
      params.signal.removeEventListener("abort", onExternalAbort);
    }
  }
}
