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
  OperationType
} from "../lib/firebase";
import type { NutritionGoalKey } from "../types";

export type NutritionEntryType = "food" | "water" | "exercise" | "weight" | "targets";
export type MealSlot = "Breakfast" | "Lunch" | "Dinner" | "Snack";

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

export function getLocalDateKey(input: Date = new Date()): string {
  const y = input.getFullYear();
  const m = String(input.getMonth() + 1).padStart(2, "0");
  const d = String(input.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysToDateKey(dateKey: string, offsetDays: number): string {
  const [y, m, d] = dateKey.split("-").map((n) => Number(n));
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0, 0);
  dt.setDate(dt.getDate() + offsetDays);
  return getLocalDateKey(dt);
}

export function getWeekStartMonday(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map((n) => Number(n));
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0, 0);
  const day = dt.getDay(); // 0=Sun..6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMonday);
  return getLocalDateKey(dt);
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

  try {
    const q = query(
      collection(db, "nutrition_entries"),
      where("userId", "==", uid),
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

  try {
    const constraints: any[] = [
      where("userId", "==", uid),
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

  try {
    const payload = sanitizeEntryForFirestore(entry);
    await setDoc(doc(db, "nutrition_entries", id), payload);
    return { entry, synced: true };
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

  try {
    const payload = sanitizeEntryForFirestore(updated);
    await setDoc(doc(db, "nutrition_entries", updated.id), payload, { merge: true });
    return { entry: updated, synced: true };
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
}): Promise<{ ok: boolean; result?: MealAnalysisResult; fallback?: boolean; error?: string }> {
  try {
    const res = await fetchWithFirebaseAuth("/api/nutrition/analyze", {
      method: "POST",
      body: JSON.stringify({
        imageBase64: payload.imageBase64 || "",
        notes: payload.notes || ""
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
    if (e.type === "food" || e.type === "water" || e.type === "exercise" || e.type === "weight") {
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
