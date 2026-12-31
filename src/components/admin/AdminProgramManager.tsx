import React, { useMemo, useState } from "react";
import { doc } from "firebase/firestore";
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import {
  AlertCircle,
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  Crown,
  Dumbbell,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  X,
} from "lucide-react";
import {
  db,
  ensureFirebaseStorage,
  fetchWithFirebaseAuth,
  getFirebaseIdToken,
  logFirebaseError,
  safeFirestoreSetDocWithResult,
  waitForVerifiedFirebaseUid,
} from "../../lib/firebase";
import { invalidateProgramCatalogCache, useProgramCatalog } from "../../hooks/useProgramCatalog";
import {
  isEphemeralServerAssetUrl,
  ProgramCatalogEntry,
  type ProgramEnvironment,
} from "../../constants/programCatalog";
import { ProgramThumbnailImage } from "../ProgramThumbnailImage";
import { removeOfflineMediaUrl } from "../../services/offlineMediaCache";
import type { DayCardioAssignment, CardioAssignmentSport } from "../../types/challengeEngine";
import {
  saveCardioDayImageUrl,
  useCardioDayImageUrl,
} from "../../services/cardioDayMediaService";
import { AdminAiChallengeConfigSection } from "./AdminAiChallengeConfigSection";
import {
  createDefaultAiChallengeConfig,
  normalizeAiChallengeConfig,
  normalizeChallengeMode,
  type AiChallengeConfig,
  type ChallengeMode,
} from "../../types/aiChallenge";
import {
  CONTENT_AUDIENCE_OPTIONS,
  resolveItemAudience,
  type ContentAudience,
} from "../../utils/audienceFilter";
import { softDeleteFirestoreDocument } from "../../utils/softDeleteService";

interface AdminProgramManagerProps {
  onEditSchedule?: (programId: string) => void;
}

interface CustomWorkoutDraft {
  id: string;
  dayNumber: number;
  title: string;
  focus: string;
  duration: string;
  notes: string;
  cardio?: DayCardioAssignment;
}

interface ProgramFormDraft {
  id: string;
  title: string;
  shortDescription: string;
  description: string;
  duration: string;
  totalDays: number;
  difficulty: string;
  category: string;
  environment: ProgramEnvironment;
  audience: ContentAudience;
  audienceNeedsReview?: boolean;
  isPremium: boolean;
  published: boolean;
  sortOrder: number;
  thumbnailUrl: string;
  heroImageUrl: string;
  thumbnailStoragePath: string;
  heroImageStoragePath: string;
  routeView: string;
  isCoreFlagship: boolean;
  aiRulesEnabled: boolean;
  challengeMode: ChallengeMode;
  aiConfig: AiChallengeConfig;
  customWorkouts: CustomWorkoutDraft[];
}

function slugifyProgramId(value: string): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
}

const IMAGE_EXT_TO_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  bmp: "image/bmp",
  heic: "image/heic",
  heif: "image/heif",
  svg: "image/svg+xml",
};

const MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/pjpeg": "jpg",
  "image/png": "png",
  "image/x-png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/bmp": "bmp",
  "image/heic": "heic",
  "image/heif": "heif",
};

function normalizeImageFileMeta(file: File): {
  isImage: boolean;
  contentType: string;
  extension: string;
  canCrop: boolean;
} {
  const rawType = String(file.type || "").toLowerCase().trim();
  const normalizedType =
    rawType === "image/jpg" || rawType === "image/pjpeg"
      ? "image/jpeg"
      : rawType === "image/x-png"
      ? "image/png"
      : rawType;

  const name = String(file.name || "");
  const dotIdx = name.lastIndexOf(".");
  const rawExt = dotIdx >= 0 ? name.slice(dotIdx + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  const inferredMime = normalizedType || IMAGE_EXT_TO_MIME[rawExt] || "";
  const isImage = inferredMime.startsWith("image/") || Boolean(IMAGE_EXT_TO_MIME[rawExt]);
  const contentType = inferredMime || "image/jpeg";
  const extension = MIME_TO_EXT[contentType] || (IMAGE_EXT_TO_MIME[rawExt] ? rawExt : "jpg");
  const canCrop = isImage && contentType !== "image/gif" && contentType !== "image/heic" && contentType !== "image/heif";
  return { isImage, contentType, extension, canCrop };
}

function formatStorageUploadError(err: unknown): string {
  const e = err as { code?: string; message?: string } | null;
  const code = String(e?.code || "").toLowerCase();
  if (code.includes("unauthorized")) {
    return "Firebase Storage permission denied. Ensure you are signed in as a verified admin and storage.rules is published.";
  }
  if (code.includes("unauthenticated")) {
    return "Your sign-in session expired. Please refresh or sign in again.";
  }
  if (code.includes("bucket-not-found") || code.includes("project-not-found")) {
    return "Firebase Storage bucket was not found. Check your Firebase project configuration.";
  }
  if (code.includes("retry-limit-exceeded") || code.includes("canceled")) {
    return "Firebase Storage upload timed out.";
  }
  return e?.message || "Image upload failed.";
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read image data."));
    reader.readAsDataURL(blob);
  });
}

function extractFirebaseStoragePathFromUrl(url?: string | null): string {
  const raw = String(url || "").trim();
  if (!raw) return "";
  const match = raw.match(/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/([^?]+)/i);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return "";
    }
  }
  return "";
}

async function deleteProgramStorageObject(storagePath?: string | null, fallbackUrl?: string | null): Promise<void> {
  const resolvedPath = String(storagePath || "").trim() || extractFirebaseStoragePathFromUrl(fallbackUrl);
  if (fallbackUrl) {
    await removeOfflineMediaUrl(fallbackUrl).catch(() => {});
  }
  if (!resolvedPath) return;

  try {
    const activeStorage = await ensureFirebaseStorage();
    if (activeStorage) {
      await deleteObject(ref(activeStorage, resolvedPath));
      return;
    }
  } catch (clientErr: any) {
    const code = String(clientErr?.code || "").toLowerCase();
    if (code.includes("object-not-found")) return;
    console.warn("[AdminProgramManager] Client Storage delete failed, trying server route:", clientErr?.message || clientErr);
  }

  const res = await fetchWithFirebaseAuth("/api/media/object", {
    method: "DELETE",
    body: JSON.stringify({ storagePath: resolvedPath }),
  });
  if (!res.ok && res.status !== 404) {
    const data = await res.json().catch(() => ({}));
    console.warn("[AdminProgramManager] Server Storage delete failed:", data?.error || `HTTP ${res.status}`);
  }
}

async function uploadBlobToStorageWithTimeout(
  storagePath: string,
  payload: Blob | File,
  contentType: string,
  onProgress?: (pct: number) => void,
  timeoutMs = 15000
): Promise<string> {
  const activeStorage = await ensureFirebaseStorage();
  if (!activeStorage) {
    throw new Error("Firebase Storage is not initialized.");
  }
  return new Promise<string>((resolve, reject) => {
    let settled = false;
    let lastActivityAt = Date.now();
    const storageRef = ref(activeStorage, storagePath);
    const task = uploadBytesResumable(storageRef, payload, {
      contentType,
      cacheControl: "public,max-age=31536000",
    });

    const stallTimer = setInterval(() => {
      if (settled) return;
      if (Date.now() - lastActivityAt > timeoutMs) {
        settled = true;
        clearInterval(stallTimer);
        try {
          task.cancel();
        } catch {}
        reject(new Error("Firebase Storage upload timed out or bucket is unreachable."));
      }
    }, 2000);

    task.on(
      "state_changed",
      (snap) => {
        lastActivityAt = Date.now();
        const pct = Math.round((snap.bytesTransferred / Math.max(snap.totalBytes, 1)) * 100);
        onProgress?.(pct);
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearInterval(stallTimer);
        reject(err);
      },
      async () => {
        if (settled) return;
        settled = true;
        clearInterval(stallTimer);
        try {
          resolve(await getDownloadURL(task.snapshot.ref));
        } catch (urlErr: any) {
          reject(urlErr);
        }
      }
    );
  });
}

async function uploadProgramImageViaServer(
  payload: Blob | File,
  filename: string,
  contentType: string
): Promise<{ url: string; storagePath: string }> {
  const dataUrl = await blobToDataUrl(payload);
  const res = await fetchWithFirebaseAuth("/api/media/upload", {
    method: "POST",
    body: JSON.stringify({
      fileData: dataUrl,
      filename,
      mimeType: contentType,
      folder: "programs",
      requirePersistent: true,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (
    !res.ok ||
    !data?.success ||
    data?.storage !== "firebase" ||
    typeof data?.url !== "string" ||
    !/^https:\/\/firebasestorage\.googleapis\.com\//i.test(data.url)
  ) {
    throw new Error(
      data?.error ||
        `Firebase Storage upload failed (HTTP ${res.status}). Base64 and local disk fallbacks are disabled.`
    );
  }
  return {
    url: data.url,
    storagePath: String(data.storagePath || data.path || extractFirebaseStoragePathFromUrl(data.url)),
  };
}

async function uploadProgramImageResilient(params: {
  primaryPath: string;
  fallbackStoragePath: string;
  userScopedPathPrefix?: string;
  payload: Blob | File;
  filename: string;
  contentType: string;
  onProgress?: (pct: number) => void;
}): Promise<{ url: string; storagePath: string; source: "storage" | "storage_uploads" | "server" }> {
  const { primaryPath, fallbackStoragePath, payload, filename, contentType, onProgress } = params;
  let lastError: unknown = null;

  // 1. Primary: Direct client upload straight to Firebase Storage
  const activeStorage = await ensureFirebaseStorage();
  if (activeStorage) {
    try {
      const { auth, waitForVerifiedFirebaseUid } = await import("../../lib/firebase");
      const verifiedUid = await waitForVerifiedFirebaseUid(undefined, 3000);
      if (!verifiedUid || !auth?.currentUser) {
        throw Object.assign(new Error("Please sign in as an admin before uploading program media."), { code: "storage/unauthenticated" });
      }
      await auth.currentUser.getIdToken(false).catch(() => {});
      onProgress?.(15);
      const url = await uploadBlobToStorageWithTimeout(
        primaryPath,
        payload,
        contentType,
        onProgress,
        15000
      );
      return { url, storagePath: primaryPath, source: "storage" };
    } catch (err: any) {
      lastError = err;
      const errCode = String(err?.code || "");
      const isAuthOrPerm = errCode.includes("unauthorized") || errCode.includes("unauthenticated");
      if (isAuthOrPerm) {
        try {
          const { auth } = await import("../../lib/firebase");
          if (auth?.currentUser) {
            await auth.currentUser.getIdToken(true).catch(() => {});
            const retryPrimaryUrl = await uploadBlobToStorageWithTimeout(
              primaryPath,
              payload,
              contentType,
              onProgress,
              15000
            );
            return { url: retryPrimaryUrl, storagePath: primaryPath, source: "storage" };
          }
        } catch (retryErr: any) {
          lastError = retryErr;
        }
      }
      try {
        const fallbackUrl = await uploadBlobToStorageWithTimeout(
          fallbackStoragePath,
          payload,
          contentType,
          onProgress,
          15000
        );
        return { url: fallbackUrl, storagePath: fallbackStoragePath, source: "storage_uploads" };
      } catch (fbErr: any) {
        lastError = fbErr;
      }
    }
  }

  // 2. Secondary fallback: Authenticated backend upload strictly to Firebase Storage (NO local disk, NO base64)
  try {
    onProgress?.(45);
    const serverRes = await uploadProgramImageViaServer(payload, filename, contentType);
    onProgress?.(100);
    return { url: serverRes.url, storagePath: serverRes.storagePath, source: "server" };
  } catch (serverErr: any) {
    lastError = serverErr || lastError;
  }

  throw new Error(formatStorageUploadError(lastError));
}

async function cropSquareImageBlob(file: File, targetSize = 640): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const minSide = Math.min(img.width, img.height);
        const sx = Math.max(0, Math.floor((img.width - minSide) / 2));
        const sy = Math.max(0, Math.floor((img.height - minSide) / 2));
        const canvas = document.createElement("canvas");
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error("Canvas context unavailable"));
          return;
        }
        ctx.fillStyle = "#0B0B10";
        ctx.fillRect(0, 0, targetSize, targetSize);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (blob) {
              resolve(blob);
            } else {
              reject(new Error("Failed to encode cropped square image"));
            }
          },
          "image/jpeg",
          0.9
        );
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode selected image"));
    };
    img.src = objectUrl;
  });
}

async function compressHeroImageBlob(file: File, maxDimension = 1600): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const ratio = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error("Canvas context unavailable"));
          return;
        }
        ctx.fillStyle = "#0B0B10";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (blob) resolve(blob);
            else reject(new Error("Failed to compress image"));
          },
          "image/jpeg",
          0.86
        );
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode selected image"));
    };
    img.src = objectUrl;
  });
}

function toDraft(entry: ProgramCatalogEntry): ProgramFormDraft {
  return {
    id: entry.id,
    title: entry.title,
    shortDescription: entry.shortDescription,
    description: entry.description,
    duration: entry.duration,
    totalDays: entry.totalDays || 30,
    difficulty: entry.difficulty || "All Levels",
    category: entry.category || "Home Workout",
    environment:
      entry.environment === "both" ||
      entry.id === "free_foundation_workout"
        ? "both"
        : entry.id === "women_confidence"
        ? "gym"
        : entry.environment === "gym"
        ? "gym"
        : entry.environment === "home"
        ? "home"
        : `${entry.id} ${entry.title} ${entry.category}`.toLowerCase().includes("gym") &&
          !`${entry.id} ${entry.title} ${entry.category}`.toLowerCase().includes("home")
        ? "gym"
        : `${entry.id}`.includes("immortal") || `${entry.id}`.includes("hybrid")
        ? "gym"
        : "home",
    audience: resolveItemAudience({ audience: entry.audience, category: entry.category }),
    audienceNeedsReview: Boolean(entry.audienceNeedsReview || !entry.audience),
    isPremium: Boolean(entry.isPremium),
    published: entry.published !== false,
    sortOrder: typeof entry.sortOrder === "number" ? entry.sortOrder : 10,
    thumbnailUrl: entry.thumbnailUrl || "",
    heroImageUrl: entry.heroImageUrl || "",
    thumbnailStoragePath: entry.thumbnailStoragePath || extractFirebaseStoragePathFromUrl(entry.thumbnailUrl),
    heroImageStoragePath: entry.heroImageStoragePath || extractFirebaseStoragePathFromUrl(entry.heroImageUrl),
    routeView: entry.routeView || `custom-program:${entry.id}`,
    isCoreFlagship: Boolean(entry.isCoreFlagship),
    aiRulesEnabled: entry.aiRulesEnabled === true,
    challengeMode: normalizeChallengeMode(entry.challengeMode),
    aiConfig: normalizeAiChallengeConfig(entry.aiConfig),
    customWorkouts: Array.isArray(entry.customWorkouts)
      ? entry.customWorkouts.map((w: any, idx: number) => ({
          id: String(w.id || `${entry.id}_day_${idx + 1}`),
          dayNumber: Number(w.dayNumber || idx + 1),
          title: String(w.title || w.name || `Day ${idx + 1} Session`),
          focus: String(w.focus || entry.category || "Full Body"),
          duration: String(w.duration || "35 min"),
          notes: String(w.notes || w.description || ""),
          cardio: w.cardio && typeof w.cardio === "object"
            ? {
                enabled: w.cardio.enabled === true,
                sport: (w.cardio.sport || "walk") as CardioAssignmentSport,
                targetMinutes: Number(w.cardio.targetMinutes) || 20,
                ...(w.cardio.targetDistanceKm != null && Number(w.cardio.targetDistanceKm) > 0
                  ? { targetDistanceKm: Number(w.cardio.targetDistanceKm) }
                  : {}),
                notes: typeof w.cardio.notes === "string" ? w.cardio.notes : "",
              }
            : { enabled: false, sport: "walk", targetMinutes: 20, notes: "" },
        }))
      : [],
  };
}

export const AdminProgramManager: React.FC<AdminProgramManagerProps> = ({ onEditSchedule }) => {
  const { allProgramsIncludingHidden, loading, error, retry } = useProgramCatalog(true);

  const [editingDraft, setEditingDraft] = useState<ProgramFormDraft | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [autoSquareCrop, setAutoSquareCrop] = useState(true);
  const [uploadingSlot, setUploadingSlot] = useState<"thumbnail" | "hero" | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [migratingAudience, setMigratingAudience] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [slotFeedback, setSlotFeedback] = useState<
    Partial<Record<"thumbnail" | "hero", { type: "success" | "error"; text: string }>>
  >({});
  const currentCardioImageUrl = useCardioDayImageUrl();
  const [cardioImageDraft, setCardioImageDraft] = useState("");
  const [uploadingCardioImage, setUploadingCardioImage] = useState(false);
  const [savingCardioImage, setSavingCardioImage] = useState(false);

  const handleUploadCardioDayImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const meta = normalizeImageFileMeta(file);
    if (!meta.isImage) {
      setFeedback({ type: "error", text: "Please select a valid image file." });
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setFeedback({ type: "error", text: "Cardio image must be 15 MB or smaller." });
      return;
    }
    setUploadingCardioImage(true);
    setFeedback(null);
    try {
      let uploadPayload: Blob | File = file;
      let ext = meta.extension;
      let contentType = meta.contentType;
      if (meta.canCrop && (file.size > 3 * 1024 * 1024 || contentType === "image/svg+xml")) {
        try {
          uploadPayload = await compressHeroImageBlob(file, 1600);
          ext = "jpg";
          contentType = "image/jpeg";
        } catch {}
      }
      const ts = Date.now();
      const uploaded = await uploadProgramImageResilient({
        primaryPath: `programs/cardio/cardio_day_${ts}.${ext}`,
        fallbackStoragePath: `uploads/programs/cardio_day_${ts}.${ext}`,
        userScopedPathPrefix: "cardio",
        payload: uploadPayload,
        filename: `cardio_day_${ts}.${ext}`,
        contentType,
      });
      const previousCardioImageUrl = currentCardioImageUrl;
      const saveRes = await saveCardioDayImageUrl(uploaded.url, "admin", uploaded.storagePath);
      if (!saveRes.success) {
        // DB failed — clean up newly uploaded orphan and keep old saved image
        await deleteProgramStorageObject(uploaded.storagePath, uploaded.url);
        setFeedback({ type: "error", text: saveRes.error || "Image uploaded, but saving setting failed." });
      } else {
        if (previousCardioImageUrl && previousCardioImageUrl !== uploaded.url) {
          await deleteProgramStorageObject(undefined, previousCardioImageUrl);
        }
        setCardioImageDraft(uploaded.url);
        invalidateProgramCatalogCache();
        setFeedback({
          type: "success",
          text: "Global Cardio Day image updated in Firebase Storage for all programs.",
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Failed to upload cardio image. Verify Storage rules or paste an image URL.",
      });
    } finally {
      setUploadingCardioImage(false);
    }
  };

  const handleSaveCardioImageUrl = async () => {
    const candidate = cardioImageDraft.trim() || currentCardioImageUrl;
    setSavingCardioImage(true);
    setFeedback(null);
    try {
      const res = await saveCardioDayImageUrl(candidate, "admin");
      if (res.success) {
        setCardioImageDraft("");
        invalidateProgramCatalogCache();
        setFeedback({ type: "success", text: "Global Cardio Day image saved." });
      } else {
        setFeedback({ type: "error", text: res.error || "Could not save Cardio Day image URL." });
      }
    } finally {
      setSavingCardioImage(false);
    }
  };

  const handleResetCardioImage = async () => {
    setSavingCardioImage(true);
    setFeedback(null);
    try {
      const previousUrl = currentCardioImageUrl;
      const res = await saveCardioDayImageUrl("", "admin", "");
      if (res.success) {
        if (previousUrl) {
          await deleteProgramStorageObject(undefined, previousUrl);
        }
        setCardioImageDraft("");
        setFeedback({ type: "success", text: "Global Cardio Day image removed." });
      } else {
        setFeedback({ type: "error", text: res.error || "Could not remove Cardio Day image." });
      }
    } finally {
      setSavingCardioImage(false);
    }
  };

  const nextDefaultOrder = useMemo(
    () => allProgramsIncludingHidden.reduce((max, p) => Math.max(max, p.sortOrder || 0), 0) + 1,
    [allProgramsIncludingHidden]
  );

  const openNewProgramForm = (prefillSlot6 = false) => {
    setFeedback(null);
    setSlotFeedback({});
    setIsCreatingNew(true);
    setEditingDraft({
      id: prefillSlot6 ? "challenge_slot_6" : "",
      title: prefillSlot6 ? "Challenge Slot 6" : "",
      shortDescription: "",
      description: "",
      duration: "30 Days",
      totalDays: 30,
      difficulty: "All Levels",
      category: "Home Workout",
      environment: "home",
      audience: "Everyone",
      audienceNeedsReview: false,
      isPremium: false,
      published: !prefillSlot6,
      aiRulesEnabled: false,
      sortOrder: prefillSlot6 ? 6 : nextDefaultOrder,
      thumbnailUrl: "",
      heroImageUrl: "",
      thumbnailStoragePath: "",
      heroImageStoragePath: "",
      routeView: "",
      isCoreFlagship: false,
      challengeMode: "manual",
      aiConfig: createDefaultAiChallengeConfig(),
      customWorkouts: [],
    });
  };

  const openEditProgramForm = (entry: ProgramCatalogEntry) => {
    setFeedback(null);
    setSlotFeedback({});
    setIsCreatingNew(false);
    setEditingDraft(toDraft(entry));
  };

  const handleImageUpload = async (
    slot: "thumbnail" | "hero",
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !editingDraft) return;

    const meta = normalizeImageFileMeta(file);
    if (!meta.isImage) {
      const msg = "Please select a valid image file (JPG, PNG, WebP, GIF, AVIF, or HEIC).";
      setSlotFeedback((prev) => ({ ...prev, [slot]: { type: "error", text: msg } }));
      setFeedback({ type: "error", text: msg });
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      const msg = "Image exceeds 15 MB limit. Please pick a compressed image.";
      setSlotFeedback((prev) => ({ ...prev, [slot]: { type: "error", text: msg } }));
      setFeedback({ type: "error", text: msg });
      return;
    }

    const effectiveId =
      editingDraft.id.trim() || slugifyProgramId(editingDraft.title) || `program_${Date.now()}`;

    setFeedback(null);
    setSlotFeedback((prev) => {
      const next = { ...prev };
      delete next[slot];
      return next;
    });
    setUploadingSlot(slot);
    setUploadProgress(5);

    try {
      let uploadPayload: Blob | File = file;
      let extension = meta.extension;
      let contentType = meta.contentType;

      if (slot === "thumbnail" && autoSquareCrop && meta.canCrop) {
        try {
          uploadPayload = await cropSquareImageBlob(file, 640);
          extension = "jpg";
          contentType = "image/jpeg";
        } catch (cropErr) {
          console.warn("[AdminProgramManager] Square crop fallback to original image:", cropErr);
          if (contentType === "image/svg+xml") {
            throw new Error("Could not convert SVG thumbnail. Please upload a PNG or JPG image.");
          }
        }
      } else if (meta.canCrop && (file.size > 3 * 1024 * 1024 || contentType === "image/svg+xml")) {
        try {
          uploadPayload = await compressHeroImageBlob(file, 1600);
          extension = "jpg";
          contentType = "image/jpeg";
        } catch (compErr) {
          console.warn("[AdminProgramManager] Image compression fallback to original file:", compErr);
          if (contentType === "image/svg+xml") {
            throw new Error("Could not convert SVG image. Please upload a PNG or JPG image.");
          }
        }
      }

      const ts = Date.now();
      const uploaded = await uploadProgramImageResilient({
        primaryPath: `programs/${effectiveId}/${slot}_${ts}.${extension}`,
        fallbackStoragePath: `uploads/programs/${effectiveId}_${slot}_${ts}.${extension}`,
        userScopedPathPrefix: effectiveId,
        payload: uploadPayload,
        filename: `${effectiveId}_${slot}_${ts}.${extension}`,
        contentType,
        onProgress: (pct) => setUploadProgress(pct),
      });

      const downloadUrl = uploaded.url;
      const newStoragePath = uploaded.storagePath;
      const previousUrl = slot === "thumbnail" ? editingDraft.thumbnailUrl : editingDraft.heroImageUrl;
      const previousStoragePath =
        slot === "thumbnail" ? editingDraft.thumbnailStoragePath : editingDraft.heroImageStoragePath;
      const shouldFillHeroFromThumb =
        slot === "thumbnail" &&
        (!editingDraft.heroImageUrl.trim() || isEphemeralServerAssetUrl(editingDraft.heroImageUrl));

      // Save-new-first: persist to Cloud Firestore BEFORE deleting old Storage file or showing success
      let publishedImmediately = false;
      if (!isCreatingNew && db && effectiveId) {
        const nowIso = new Date().toISOString();
        const imagePatch: Record<string, any> = {
          id: effectiveId,
          programId: effectiveId,
          updatedAt: nowIso,
          ...(slot === "thumbnail"
            ? {
                thumbnailUrl: downloadUrl,
                thumbnailStoragePath: newStoragePath,
                ...(shouldFillHeroFromThumb
                  ? { heroImageUrl: downloadUrl, heroImageStoragePath: newStoragePath }
                  : {}),
              }
            : { heroImageUrl: downloadUrl, heroImageStoragePath: newStoragePath }),
        };
        const [progRes, chalRes] = await Promise.all([
          safeFirestoreSetDocWithResult(doc(db, "programs", effectiveId), imagePatch, { merge: true }, true),
          safeFirestoreSetDocWithResult(doc(db, "challenges", effectiveId), imagePatch, { merge: true }, true),
        ]);
        if (!progRes.ok) {
          // Database write failed — remove the newly uploaded orphan file and keep the previous image intact
          await deleteProgramStorageObject(newStoragePath, downloadUrl);
          throw new Error(progRes.error || "Image uploaded, but saving it to Firestore failed. Old image was kept.");
        }
        if (!chalRes.ok) {
          console.warn("[AdminProgramManager] Mirror challenges update warning:", chalRes.error);
        }
        publishedImmediately = true;
        invalidateProgramCatalogCache();

        // Only AFTER Firestore confirms the new URL + path, delete the replaced Storage object and clear cache
        if (previousUrl && previousUrl !== downloadUrl && previousUrl !== editingDraft.heroImageUrl && previousUrl !== editingDraft.thumbnailUrl) {
          await deleteProgramStorageObject(previousStoragePath, previousUrl);
        } else if (previousStoragePath && previousStoragePath !== newStoragePath && !(slot === "thumbnail" && editingDraft.heroImageStoragePath === previousStoragePath) && !(slot === "hero" && editingDraft.thumbnailStoragePath === previousStoragePath)) {
          await deleteProgramStorageObject(previousStoragePath, previousUrl);
        }
      }

      setEditingDraft((prev) => {
        if (!prev) return prev;
        const resolvedId = prev.id.trim() || effectiveId;
        if (slot === "thumbnail") {
          return {
            ...prev,
            id: resolvedId,
            thumbnailUrl: downloadUrl,
            thumbnailStoragePath: newStoragePath,
            heroImageUrl:
              !prev.heroImageUrl.trim() || isEphemeralServerAssetUrl(prev.heroImageUrl)
                ? downloadUrl
                : prev.heroImageUrl,
            heroImageStoragePath:
              !prev.heroImageUrl.trim() || isEphemeralServerAssetUrl(prev.heroImageUrl)
                ? newStoragePath
                : prev.heroImageStoragePath,
          };
        }
        return {
          ...prev,
          id: resolvedId,
          heroImageUrl: downloadUrl,
          heroImageStoragePath: newStoragePath,
        };
      });

      const slotLabel = slot === "thumbnail" ? "1:1 Thumbnail" : "Hero Banner";
      const successMsg = publishedImmediately
        ? `${slotLabel} saved to Firebase Storage and published live.`
        : `${slotLabel} uploaded to Firebase Storage. Click "Save Program" to publish.`;

      setSlotFeedback((prev) => ({ ...prev, [slot]: { type: "success", text: successMsg } }));
      setFeedback({ type: "success", text: successMsg });
    } catch (err: any) {
      const errMsg = err?.message || "Failed to upload image to Firebase Storage.";
      setSlotFeedback((prev) => ({ ...prev, [slot]: { type: "error", text: errMsg } }));
      setFeedback({ type: "error", text: errMsg });
    } finally {
      setUploadingSlot(null);
      setUploadProgress(0);
    }
  };

  const handleRemoveImage = async (slot: "thumbnail" | "hero") => {
    if (!editingDraft) return;
    const targetUrl = slot === "thumbnail" ? editingDraft.thumbnailUrl : editingDraft.heroImageUrl;
    const targetPath = slot === "thumbnail" ? editingDraft.thumbnailStoragePath : editingDraft.heroImageStoragePath;
    const otherUrl = slot === "thumbnail" ? editingDraft.heroImageUrl : editingDraft.thumbnailUrl;
    const otherPath = slot === "thumbnail" ? editingDraft.heroImageStoragePath : editingDraft.thumbnailStoragePath;
    const effectiveId = editingDraft.id.trim();

    setUploadingSlot(slot);
    setFeedback(null);
    try {
      if (!isCreatingNew && db && effectiveId) {
        const patch: Record<string, any> =
          slot === "thumbnail"
            ? { thumbnailUrl: "", thumbnailStoragePath: "", updatedAt: new Date().toISOString() }
            : { heroImageUrl: "", heroImageStoragePath: "", updatedAt: new Date().toISOString() };
        const [progRes] = await Promise.all([
          safeFirestoreSetDocWithResult(doc(db, "programs", effectiveId), patch, { merge: true }, true),
          safeFirestoreSetDocWithResult(doc(db, "challenges", effectiveId), patch, { merge: true }, true),
        ]);
        if (!progRes.ok) {
          throw new Error(progRes.error || "Could not clear image in Firestore.");
        }
        invalidateProgramCatalogCache();
      }

      if (targetUrl && targetUrl !== otherUrl) {
        await deleteProgramStorageObject(
          targetPath && targetPath !== otherPath ? targetPath : undefined,
          targetUrl
        );
      }

      setEditingDraft((prev) => {
        if (!prev) return prev;
        return slot === "thumbnail"
          ? { ...prev, thumbnailUrl: "", thumbnailStoragePath: "" }
          : { ...prev, heroImageUrl: "", heroImageStoragePath: "" };
      });
      const slotLabel = slot === "thumbnail" ? "1:1 Thumbnail" : "Hero Banner";
      setSlotFeedback((prev) => ({ ...prev, [slot]: { type: "success", text: `${slotLabel} removed.` } }));
      setFeedback({ type: "success", text: `${slotLabel} removed from database and storage.` });
    } catch (err: any) {
      const errMsg = err?.message || "Failed to remove image.";
      setSlotFeedback((prev) => ({ ...prev, [slot]: { type: "error", text: errMsg } }));
      setFeedback({ type: "error", text: errMsg });
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDraft) return;
    if (!db) {
      setFeedback({ type: "error", text: "Cloud Firestore is unavailable." });
      return;
    }

    const cleanTitle = editingDraft.title.trim();
    if (!cleanTitle) {
      setFeedback({ type: "error", text: "Program title is required." });
      return;
    }

    const cleanId = editingDraft.id.trim() || slugifyProgramId(cleanTitle);
    if (!cleanId) {
      setFeedback({ type: "error", text: "Program ID could not be derived from title." });
      return;
    }

    setSaving(true);
    setFeedback(null);

    try {
      const verifiedUid = await waitForVerifiedFirebaseUid(undefined, 2500);
      if (!verifiedUid) {
        throw new Error("Active Firebase authentication is required to save to Firestore. Please sign in again.");
      }

      const nowIso = new Date().toISOString();
      const routeView = editingDraft.isCoreFlagship
        ? editingDraft.routeView
        : `custom-program:${cleanId}`;

      const resolvedEnv: ProgramEnvironment =
        editingDraft.environment === "both"
          ? "both"
          : editingDraft.environment === "gym"
          ? "gym"
          : "home";
      const resolvedCategoryLabel =
        cleanId === "free_foundation_workout" && resolvedEnv === "both"
          ? "Free Foundation"
          : resolvedEnv === "both"
          ? "Both"
          : resolvedEnv === "gym"
          ? "Gym"
          : "Home Workout";

      const payload: Record<string, any> = {
        id: cleanId,
        programId: cleanId,
        title: cleanTitle,
        shortDescription:
          editingDraft.shortDescription.trim() ||
          editingDraft.description.trim() ||
          "Structured fitness training challenge.",
        description:
          editingDraft.description.trim() ||
          editingDraft.shortDescription.trim() ||
          "Structured fitness training challenge.",
        duration: editingDraft.duration.trim() || `${Math.max(1, editingDraft.totalDays || 30)} Days`,
        totalDays: Math.max(1, Number(editingDraft.totalDays) || 30),
        difficulty: editingDraft.difficulty.trim() || "All Levels",
        category: resolvedCategoryLabel,
        environment: resolvedEnv,
        audience: editingDraft.audience,
        audienceNeedsReview: false,
        isPremium: Boolean(editingDraft.isPremium),
        published: Boolean(editingDraft.published),
        sortOrder: Number(editingDraft.sortOrder) || 10,
        thumbnailUrl: editingDraft.thumbnailUrl.trim(),
        thumbnailStoragePath: editingDraft.thumbnailUrl.trim() ? editingDraft.thumbnailStoragePath.trim() : "",
        heroImageUrl: editingDraft.heroImageUrl.trim(),
        heroImageStoragePath: editingDraft.heroImageUrl.trim() ? editingDraft.heroImageStoragePath.trim() : "",
        routeView,
        isCoreFlagship: Boolean(editingDraft.isCoreFlagship),
        challengeMode: normalizeChallengeMode(editingDraft.challengeMode),
        aiRulesEnabled:
          editingDraft.challengeMode === "ai_personalized"
            ? editingDraft.aiConfig.enabled === true
            : editingDraft.aiRulesEnabled === true,
        ...(editingDraft.challengeMode === "ai_personalized"
          ? {
              aiConfig: {
                ...normalizeAiChallengeConfig(editingDraft.aiConfig),
                updatedAt: nowIso,
              },
            }
          : {}),
        updatedAt: nowIso,
      };

      if (!editingDraft.isCoreFlagship && editingDraft.challengeMode !== "ai_personalized") {
        payload.customWorkouts = editingDraft.customWorkouts.map((w, idx) => ({
          id: w.id || `${cleanId}_day_${idx + 1}`,
          dayNumber: Number(w.dayNumber || idx + 1),
          title: w.title.trim() || `Day ${idx + 1} Session`,
          focus: w.focus.trim() || editingDraft.category || "Full Body",
          duration: w.duration.trim() || "35 min",
          notes: w.notes.trim(),
          cardio: w.cardio
            ? {
                enabled: w.cardio.enabled === true,
                sport: w.cardio.sport || "walk",
                targetMinutes: Number(w.cardio.targetMinutes) || 20,
                ...(w.cardio.targetDistanceKm && Number(w.cardio.targetDistanceKm) > 0
                  ? { targetDistanceKm: Number(w.cardio.targetDistanceKm) }
                  : {}),
                notes: (w.cardio.notes || "").trim(),
              }
            : { enabled: false, sport: "walk", targetMinutes: 20, notes: "" },
        }));
      }

      const programResult = await safeFirestoreSetDocWithResult(
        doc(db, "programs", cleanId),
        payload,
        { merge: true },
        true
      );

      if (!programResult.ok) {
        throw new Error(programResult.error || "Could not save program to Cloud Firestore.");
      }

      // Keep secondary challenges mirror aligned for legacy listeners
      await safeFirestoreSetDocWithResult(
        doc(db, "challenges", cleanId),
        {
          id: cleanId,
          title: payload.title,
          shortDescription: payload.shortDescription,
          description: payload.description,
          duration: payload.duration,
          totalDays: payload.totalDays,
          difficulty: payload.difficulty,
          category: payload.category,
          environment: payload.environment,
          audience: payload.audience,
          audienceNeedsReview: false,
          isPremium: payload.isPremium,
          published: payload.published,
          sortOrder: payload.sortOrder,
          thumbnailUrl: payload.thumbnailUrl,
          thumbnailStoragePath: payload.thumbnailStoragePath,
          heroImageUrl: payload.heroImageUrl,
          heroImageStoragePath: payload.heroImageStoragePath,
          aiRulesEnabled: payload.aiRulesEnabled,
          challengeMode: payload.challengeMode,
          ...(payload.aiConfig ? { aiConfig: payload.aiConfig } : {}),
          updatedAt: nowIso,
        },
        { merge: true },
        true
      );

      invalidateProgramCatalogCache();
      setFeedback({
        type: "success",
        text: `Saved "${cleanTitle}" cleanly to Cloud Firestore.`,
      });
      setEditingDraft(null);
      setIsCreatingNew(false);
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Failed to persist program changes. Check admin permissions and retry.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublished = async (entry: ProgramCatalogEntry) => {
    if (!db) return;
    setTogglingId(entry.id);
    setFeedback(null);
    try {
      const verifiedUid = await waitForVerifiedFirebaseUid(undefined, 2500);
      if (!verifiedUid) {
        throw new Error("Active Firebase authentication is required to update publish status. Please sign in again.");
      }
      const nextPublished = entry.published === false;
      const res = await safeFirestoreSetDocWithResult(
        doc(db, "programs", entry.id),
        {
          id: entry.id,
          programId: entry.programId,
          title: entry.title,
          published: nextPublished,
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
        true
      );
      if (!res.ok) {
        throw new Error(res.error || "Failed to update visibility status.");
      }
      invalidateProgramCatalogCache();
      setFeedback({
        type: "success",
        text: `"${entry.title}" is now ${nextPublished ? "Published" : "Hidden"} in Challenges Hub.`,
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Could not update publish status.",
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleFlagMissingAudiences = async () => {
    if (!db) return;
    const missing = allProgramsIncludingHidden.filter((p) => !p.audience);
    if (missing.length === 0) {
      setFeedback({ type: "success", text: "All programs already have an Audience assigned." });
      return;
    }
    setMigratingAudience(true);
    setFeedback(null);
    try {
      const verifiedUid = await waitForVerifiedFirebaseUid(undefined, 2500);
      if (!verifiedUid) {
        throw new Error("Active Firebase authentication is required. Please sign in again.");
      }
      const nowIso = new Date().toISOString();
      let updated = 0;
      for (const entry of missing) {
        const res = await safeFirestoreSetDocWithResult(
          doc(db, "programs", entry.id),
          {
            id: entry.id,
            programId: entry.programId,
            audience: "Everyone",
            audienceNeedsReview: true,
            updatedAt: nowIso,
          },
          { merge: true },
          true
        );
        if (!res.ok) {
          throw new Error(res.error || `Failed updating "${entry.title}".`);
        }
        await safeFirestoreSetDocWithResult(
          doc(db, "challenges", entry.id),
          {
            id: entry.id,
            audience: "Everyone",
            audienceNeedsReview: true,
            updatedAt: nowIso,
          },
          { merge: true },
          true
        ).catch(() => {});
        updated += 1;
      }
      setFeedback({
        type: "success",
        text: `Set ${updated} program${updated === 1 ? "" : "s"} to "Everyone" and flagged for review.`,
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Failed to update missing audience fields.",
      });
    } finally {
      setMigratingAudience(false);
    }
  };

  const handleDeleteCustomProgram = async (entry: ProgramCatalogEntry) => {
    if (!db || entry.isCoreFlagship) return;
    setDeletingId(entry.id);
    setFeedback(null);
    try {
      const verifiedUid = await waitForVerifiedFirebaseUid(undefined, 2500);
      if (!verifiedUid) {
        throw new Error("Active Firebase authentication is required to delete programs. Please sign in again.");
      }
      const deleteResult = await softDeleteFirestoreDocument({
        collectionName: "programs",
        docId: entry.id,
        title: entry.title,
        deletedByEmail: verifiedUid,
        alsoDeleteMirrorCollection: "challenges",
      });
      if (!deleteResult.ok) {
        throw new Error(deleteResult.error || "Could not delete program document.");
      }
      // After Firestore confirms delete, remove associated Firebase Storage files and local caches
      const uniqueDeletes = new Map<string, string>();
      if (entry.thumbnailUrl) uniqueDeletes.set(entry.thumbnailUrl, entry.thumbnailStoragePath || "");
      if (entry.heroImageUrl) uniqueDeletes.set(entry.heroImageUrl, entry.heroImageStoragePath || "");
      await Promise.all(
        Array.from(uniqueDeletes.entries()).map(([url, sPath]) =>
          deleteProgramStorageObject(sPath || undefined, url)
        )
      );
      invalidateProgramCatalogCache();
      setConfirmDeleteId(null);
      setFeedback({
        type: "success",
        text: `Deleted "${entry.title}" and cleaned up its stored images.`,
      });
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Could not archive and delete program document.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="p-5 sm:p-6 bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-[#E10600]">
            <Trophy className="w-3.5 h-3.5" />
            <span>Challenges Hub Catalog & Artworks</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-black text-[#171717] dark:text-white tracking-tight mt-0.5">
            Programs &amp; Challenges Manager
          </h2>
          <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1 max-w-2xl">
            Manage all 6 Challenge Slots (including Hybrid Warrior 180 and Slot 6) and custom Admin challenges, upload 1:1 square thumbnails or unobstructed hero banners to Firebase Storage, and control publish visibility.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onEditSchedule && (
            <button
              type="button"
              onClick={() => onEditSchedule("immortal_90")}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-white hover:border-[#E10600] inline-flex items-center gap-2 cursor-pointer"
            >
              <Calendar className="w-4 h-4 text-[#D4AF37]" />
              <span>Edit Schedules &amp; GIFs</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openNewProgramForm(true)}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-white hover:border-[#E10600] inline-flex items-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-[#E10600]" />
            <span>Init Empty Slot 6</span>
          </button>
          <button
            type="button"
            disabled={migratingAudience}
            onClick={handleFlagMissingAudiences}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-xs font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
          >
            <AlertCircle className="w-4 h-4" />
            <span>{migratingAudience ? "Flagging..." : "Set Missing Audience → Everyone"}</span>
          </button>
          <button
            type="button"
            onClick={() => openNewProgramForm(false)}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Challenge</span>
          </button>
        </div>
      </div>

      {/* Inline Feedback Alert */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 text-xs font-bold ${
            feedback.type === "error"
              ? "bg-red-50 dark:bg-red-950/40 border-red-300 dark:border-red-500/40 text-red-700 dark:text-red-300"
              : "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-2xl border border-red-500/35 bg-red-950/30 flex items-center justify-between gap-3">
          <p className="text-xs text-red-300 font-medium">{error}</p>
          <button
            type="button"
            onClick={retry}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#E10600] text-white text-xs font-bold inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Global Cardio Day Image Control */}
      <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#E10600]" />
            <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-[#171717] dark:text-white">
              Global Cardio Day Image
            </h3>
          </div>
          <button
            type="button"
            disabled={savingCardioImage || uploadingCardioImage}
            onClick={() => void handleResetCardioImage()}
            className="text-[11px] font-bold text-[#555555] dark:text-neutral-400 hover:text-[#E10600] cursor-pointer disabled:opacity-50"
          >
            Reset to Default
          </button>
        </div>
        <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center">
          <div className="w-full sm:w-44 rounded-xl overflow-hidden border border-[#E5E5E5] dark:border-neutral-800 bg-black/10 shrink-0">
            <img
              src={cardioImageDraft.trim() || currentCardioImageUrl}
              alt="Global Cardio Day preview"
              className="w-full h-auto block object-cover"
            />
          </div>
          <div className="flex-1 w-full min-w-0 space-y-2.5">
            <p className="text-xs text-[#555555] dark:text-neutral-400">
              Displayed cleanly with no text overlay on all Cardio Days across every challenge.
            </p>
            <div className="flex flex-wrap gap-2">
              <label className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingCardioImage ? "Uploading..." : "Replace Image"}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingCardioImage || savingCardioImage}
                  onChange={(e) => void handleUploadCardioDayImage(e)}
                  className="hidden"
                />
              </label>
              {cardioImageDraft.trim() && (
                <button
                  type="button"
                  disabled={savingCardioImage || uploadingCardioImage}
                  onClick={() => void handleSaveCardioImageUrl()}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#171717] dark:bg-white text-white dark:text-black text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingCardioImage ? "Saving..." : "Save URL"}
                </button>
              )}
            </div>
            <input
              type="text"
              value={cardioImageDraft}
              onChange={(e) => setCardioImageDraft(e.target.value)}
              placeholder={currentCardioImageUrl}
              aria-label="Global Cardio Day image URL"
              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[11px] font-mono text-[#171717] dark:text-neutral-200"
            />
          </div>
        </div>
      </div>

      {/* Editor Panel */}
      {editingDraft && (
        <form
          onSubmit={handleSaveProgram}
          className="p-5 sm:p-7 bg-white dark:bg-[#121216] rounded-3xl border border-[#E10600]/40 space-y-6 shadow-md"
        >
          <div className="flex items-center justify-between border-b border-[#E5E5E5] dark:border-neutral-800 pb-4">
            <div className="flex items-center gap-2.5">
              <Sparkles className="w-5 h-5 text-[#E10600]" />
              <h3 className="text-base sm:text-lg font-black uppercase text-[#171717] dark:text-white">
                {isCreatingNew ? "Create New Challenge / Program" : `Edit "${editingDraft.title}"`}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingDraft(null);
                setIsCreatingNew(false);
              }}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] flex items-center justify-center text-[#555555] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Challenge Creation Mode Selector (Option A: Manual | Option B: AI Personalized) */}
          <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-2.5">
            <span className="block text-[11px] font-black uppercase tracking-wider text-[#555555] dark:text-neutral-400">
              Challenge Creation Mode
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setEditingDraft((prev) =>
                    prev ? { ...prev, challengeMode: "manual" } : prev
                  )
                }
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  editingDraft.challengeMode !== "ai_personalized"
                    ? "bg-[#171717] dark:bg-white text-white dark:text-[#171717] border-[#171717] dark:border-white"
                    : "bg-white dark:bg-[#121216] text-[#171717] dark:text-neutral-200 border-[#D4D4D4] dark:border-neutral-700"
                }`}
              >
                <div className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                  <Dumbbell className="w-3.5 h-3.5" />
                  Option A: Manual Challenge
                </div>
                <p className="text-[11px] opacity-80 mt-0.5">
                  Keep manual day-by-day workout and GIF assignment exactly as it works today.
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  setEditingDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          challengeMode: "ai_personalized",
                          aiConfig: normalizeAiChallengeConfig(prev.aiConfig),
                        }
                      : prev
                  )
                }
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  editingDraft.challengeMode === "ai_personalized"
                    ? "bg-[#E10600] text-white border-[#E10600]"
                    : "bg-white dark:bg-[#121216] text-[#171717] dark:text-neutral-200 border-[#D4D4D4] dark:border-neutral-700"
                }`}
              >
                <div className="text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  Option B: AI Personalized Challenge
                </div>
                <p className="text-[11px] opacity-85 mt-0.5">
                  Configure rules once. AI builds individualized weekly plans from your existing GIF library.
                </p>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
                Program Title *
              </label>
              <input
                type="text"
                required
                value={editingDraft.title}
                onChange={(e) => {
                  const val = e.target.value;
                  setEditingDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          title: val,
                          id: isCreatingNew ? slugifyProgramId(val) : prev.id,
                        }
                      : prev
                  );
                }}
                placeholder="e.g. 60 Day Athletic Shred"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-sm font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E10600]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
                Program ID
              </label>
              <input
                type="text"
                readOnly={!isCreatingNew}
                value={editingDraft.id}
                onChange={(e) =>
                  setEditingDraft((prev) =>
                    prev ? { ...prev, id: slugifyProgramId(e.target.value) } : prev
                  )
                }
                placeholder="auto_generated_id"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#EFEFEF] dark:bg-black/60 border border-[#D4D4D4] dark:border-neutral-800 text-xs font-mono font-bold text-[#555555] dark:text-neutral-300"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
                Short Hub Description (2 lines max on Challenges Hub)
              </label>
              <input
                type="text"
                value={editingDraft.shortDescription}
                onChange={(e) =>
                  setEditingDraft((prev) =>
                    prev ? { ...prev, shortDescription: e.target.value } : prev
                  )
                }
                placeholder="Crisp 1-sentence value proposition for the Challenges Hub row"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-sm text-[#171717] dark:text-white focus:outline-none focus:border-[#E10600]"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
                Full Overview Description
              </label>
              <textarea
                rows={3}
                value={editingDraft.description}
                onChange={(e) =>
                  setEditingDraft((prev) =>
                    prev ? { ...prev, description: e.target.value } : prev
                  )
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-sm text-[#171717] dark:text-white focus:outline-none focus:border-[#E10600]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
                Duration Label
              </label>
              <input
                type="text"
                value={editingDraft.duration}
                onChange={(e) =>
                  setEditingDraft((prev) => (prev ? { ...prev, duration: e.target.value } : prev))
                }
                placeholder="e.g. 90 Days or 12 Weeks"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-sm font-semibold text-[#171717] dark:text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
                  Total Days
                </label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={editingDraft.totalDays}
                  onChange={(e) =>
                    setEditingDraft((prev) =>
                      prev ? { ...prev, totalDays: Math.max(1, Number(e.target.value) || 30) } : prev
                    )
                  }
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-sm font-semibold text-[#171717] dark:text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <ArrowUpDown className="w-3 h-3" /> Sort Order
                  </span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={editingDraft.sortOrder}
                  onChange={(e) =>
                    setEditingDraft((prev) =>
                      prev ? { ...prev, sortOrder: Number(e.target.value) || 1 } : prev
                    )
                  }
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-sm font-semibold text-[#171717] dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
                Difficulty
              </label>
              <select
                value={editingDraft.difficulty}
                onChange={(e) =>
                  setEditingDraft((prev) => (prev ? { ...prev, difficulty: e.target.value } : prev))
                }
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-sm font-semibold text-[#171717] dark:text-white"
              >
                <option value="All Levels">All Levels</option>
                <option value="Beginner">Beginner</option>
                <option value="Beginner–Advanced">Beginner–Advanced</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
                Challenge Category
              </label>
              <select
                value={
                  editingDraft.environment === "both"
                    ? "both"
                    : editingDraft.environment === "gym"
                    ? "gym"
                    : "home"
                }
                onChange={(e) => {
                  const val = e.target.value;
                  const nextEnv: ProgramEnvironment =
                    val === "both" ? "both" : val === "gym" ? "gym" : "home";
                  setEditingDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          environment: nextEnv,
                          category:
                            nextEnv === "both"
                              ? prev.id === "free_foundation_workout"
                                ? "Free Foundation"
                                : "Both"
                              : nextEnv === "gym"
                              ? "Gym"
                              : "Home Workout",
                        }
                      : prev
                  );
                }}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-sm font-semibold text-[#171717] dark:text-white"
              >
                <option value="gym">Gym</option>
                <option value="home">Home Workout</option>
                <option value="both">Both (Gym &amp; Home Workout)</option>
              </select>
              {editingDraft.environment === "both" && (
                <p className="text-[11px] text-[#555555] dark:text-neutral-400 mt-1">
                  Appears in both Gym and Home Workout tabs.
                </p>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#555555] dark:text-neutral-400 mb-1">
                Audience (Required) *
              </label>
              <select
                required
                value={editingDraft.audience}
                onChange={(e) => {
                  const val = e.target.value as ContentAudience;
                  setEditingDraft((prev) =>
                    prev ? { ...prev, audience: val, audienceNeedsReview: false } : prev
                  );
                }}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-sm font-semibold text-[#171717] dark:text-white"
              >
                {CONTENT_AUDIENCE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt === "Everyone" ? "Everyone (Female & Male)" : opt}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[#555555] dark:text-neutral-400 mt-1">
                Female users see Female + Everyone. Male users see Male + Everyone.
              </p>
            </div>

            {/* Access & Publish Flags */}
            <div className="md:col-span-2 flex flex-wrap items-center gap-5 pt-1">
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none min-h-[44px]">
                <input
                  type="checkbox"
                  checked={editingDraft.isPremium}
                  onChange={(e) =>
                    setEditingDraft((prev) =>
                      prev ? { ...prev, isPremium: e.target.checked } : prev
                    )
                  }
                  className="w-4 h-4 accent-[#E10600]"
                />
                <span className="text-xs font-bold text-[#171717] dark:text-white inline-flex items-center gap-1">
                  <Crown className="w-3.5 h-3.5 text-[#D4AF37]" />
                  Premium Membership Required
                </span>
              </label>

              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none min-h-[44px]">
                <input
                  type="checkbox"
                  checked={editingDraft.published}
                  onChange={(e) =>
                    setEditingDraft((prev) =>
                      prev ? { ...prev, published: e.target.checked } : prev
                    )
                  }
                  className="w-4 h-4 accent-[#E10600]"
                />
                <span className="text-xs font-bold text-[#171717] dark:text-white">
                  Published in Challenges Hub
                </span>
              </label>

              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none min-h-[44px]">
                <input
                  type="checkbox"
                  checked={editingDraft.aiRulesEnabled}
                  onChange={(e) =>
                    setEditingDraft((prev) =>
                      prev ? { ...prev, aiRulesEnabled: e.target.checked } : prev
                    )
                  }
                  className="w-4 h-4 accent-[#E10600]"
                />
                <span className="text-xs font-bold text-[#171717] dark:text-white inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-[#E10600]" />
                  AI Workout Rules Enabled (Off by default)
                </span>
              </label>
            </div>
          </div>

          {/* Thumbnail (1:1) & Hero Artwork Uploads */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-3 border-t border-[#E5E5E5] dark:border-neutral-800">
            {/* 1:1 Thumbnail Uploader */}
            <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-[#E10600]" />
                  1:1 Hub Thumbnail Image
                </span>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#555555] dark:text-neutral-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSquareCrop}
                    onChange={(e) => setAutoSquareCrop(e.target.checked)}
                    className="accent-[#E10600]"
                  />
                  Auto Square-Crop
                </label>
              </div>

              <div className="flex items-center gap-4">
                <ProgramThumbnailImage
                  src={editingDraft.thumbnailUrl}
                  alt={editingDraft.title || "Thumbnail preview"}
                  className="w-20 h-20"
                />
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={`min-h-[42px] px-3.5 py-2 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-bold inline-flex items-center gap-2 ${
                        uploadingSlot !== null ? "opacity-70 cursor-not-allowed pointer-events-none" : "cursor-pointer"
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingSlot === "thumbnail"
                          ? `Uploading ${uploadProgress}%...`
                          : "Upload 1:1 Thumbnail"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingSlot !== null}
                        onChange={(e) => handleImageUpload("thumbnail", e)}
                        className="hidden"
                      />
                    </label>
                    {editingDraft.thumbnailUrl && (
                      <button
                        type="button"
                        disabled={uploadingSlot !== null}
                        onClick={() => handleRemoveImage("thumbnail")}
                        className="min-h-[42px] px-3 py-2 rounded-xl border border-red-500/30 text-red-500 hover:bg-red-500/10 text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={editingDraft.thumbnailUrl}
                    onChange={(e) =>
                      setEditingDraft((prev) =>
                        prev ? { ...prev, thumbnailUrl: e.target.value } : prev
                      )
                    }
                    placeholder="https://firebasestorage.googleapis.com/..."
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-black border border-[#D4D4D4] dark:border-neutral-800 text-[11px] font-mono text-[#171717] dark:text-neutral-200"
                  />
                </div>
              </div>
              {slotFeedback.thumbnail && (
                <p
                  role="alert"
                  className={`text-[11px] font-bold flex items-start gap-1.5 ${
                    slotFeedback.thumbnail.type === "error"
                      ? "text-red-600 dark:text-red-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {slotFeedback.thumbnail.type === "error" ? (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  )}
                  <span>{slotFeedback.thumbnail.text}</span>
                </p>
              )}
            </div>

            {/* Hero Banner Uploader */}
            <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-[#D4AF37]" />
                  Program Hero Artwork
                </span>
              </div>

              <div className="flex items-center gap-4">
                <div className="w-28 h-20 rounded-xl overflow-hidden bg-black/20 border border-black/10 dark:border-white/10 shrink-0 flex items-center justify-center">
                  {(editingDraft.heroImageUrl || editingDraft.thumbnailUrl) ? (
                    <img
                      src={editingDraft.heroImageUrl || editingDraft.thumbnailUrl}
                      alt="Hero preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <ImageIcon className="w-5 h-5 text-neutral-500" />
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      className={`min-h-[42px] px-3.5 py-2 rounded-xl bg-neutral-900 dark:bg-[#242424] hover:bg-black dark:hover:bg-[#303030] text-white text-xs font-bold inline-flex items-center gap-2 border border-[var(--border)] dark:border-white/10 ${
                        uploadingSlot !== null ? "opacity-70 cursor-not-allowed pointer-events-none" : "cursor-pointer"
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5 text-[#E10600]" />
                      <span>
                        {uploadingSlot === "hero"
                          ? `Uploading ${uploadProgress}%...`
                          : "Upload Hero Banner"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingSlot !== null}
                        onChange={(e) => handleImageUpload("hero", e)}
                        className="hidden"
                      />
                    </label>
                    {editingDraft.heroImageUrl && (
                      <button
                        type="button"
                        disabled={uploadingSlot !== null}
                        onClick={() => handleRemoveImage("hero")}
                        className="min-h-[42px] px-3 py-2 rounded-xl border border-red-500/30 text-red-500 hover:bg-red-500/10 text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={editingDraft.heroImageUrl}
                    onChange={(e) =>
                      setEditingDraft((prev) =>
                        prev ? { ...prev, heroImageUrl: e.target.value } : prev
                      )
                    }
                    placeholder="https://firebasestorage.googleapis.com/..."
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-white dark:bg-black border border-[#D4D4D4] dark:border-neutral-800 text-[11px] font-mono text-[#171717] dark:text-neutral-200"
                  />
                </div>
              </div>
              {slotFeedback.hero && (
                <p
                  role="alert"
                  className={`text-[11px] font-bold flex items-start gap-1.5 ${
                    slotFeedback.hero.type === "error"
                      ? "text-red-600 dark:text-red-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {slotFeedback.hero.type === "error" ? (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  )}
                  <span>{slotFeedback.hero.text}</span>
                </p>
              )}
            </div>
          </div>

          {/* Option B: AI Personalized Challenge Framework Config */}
          {editingDraft.challengeMode === "ai_personalized" && (
            <AdminAiChallengeConfigSection
              title={editingDraft.title}
              description={editingDraft.description || editingDraft.shortDescription}
              totalDays={editingDraft.totalDays}
              environment={editingDraft.environment}
              config={editingDraft.aiConfig}
              onChange={(nextConfig) =>
                setEditingDraft((prev) =>
                  prev
                    ? {
                        ...prev,
                        aiConfig: nextConfig,
                        aiRulesEnabled: nextConfig.enabled,
                      }
                    : prev
                )
              }
            />
          )}

          {/* Custom Program Daily Sessions Builder (Option A: Manual Challenge only) */}
          {!editingDraft.isCoreFlagship && editingDraft.challengeMode !== "ai_personalized" && (
            <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-1.5">
                  <Dumbbell className="w-4 h-4 text-[#E10600]" />
                  Custom Challenge Daily Sessions ({editingDraft.customWorkouts.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setEditingDraft((prev) =>
                      prev
                        ? {
                            ...prev,
                            customWorkouts: [
                              ...prev.customWorkouts,
                              {
                                id: `day_${prev.customWorkouts.length + 1}_${Date.now()}`,
                                dayNumber: prev.customWorkouts.length + 1,
                                title: `Day ${prev.customWorkouts.length + 1}: Progressive Session`,
                                focus: prev.category || "Full Body",
                                duration: "35 min",
                                notes: "",
                                cardio: { enabled: false, sport: "walk", targetMinutes: 20, notes: "" },
                              },
                            ],
                          }
                        : prev
                    )
                  }
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#E10600] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Day
                </button>
              </div>

              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {editingDraft.customWorkouts.map((session, idx) => (
                  <div
                    key={session.id}
                    className="p-3 rounded-xl bg-white dark:bg-black/60 border border-[#E5E5E5] dark:border-neutral-800 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center"
                  >
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        min={1}
                        value={session.dayNumber}
                        onChange={(e) => {
                          const dayVal = Math.max(1, Number(e.target.value) || 1);
                          setEditingDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  customWorkouts: prev.customWorkouts.map((item, i) =>
                                    i === idx ? { ...item, dayNumber: dayVal } : item
                                  ),
                                }
                              : prev
                          );
                        }}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#F7F7F7] dark:bg-[#141414] border border-[#D4D4D4] dark:border-neutral-800 text-xs font-bold"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <input
                        type="text"
                        value={session.title}
                        placeholder="Session Title"
                        onChange={(e) => {
                          const titleVal = e.target.value;
                          setEditingDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  customWorkouts: prev.customWorkouts.map((item, i) =>
                                    i === idx ? { ...item, title: titleVal } : item
                                  ),
                                }
                              : prev
                          );
                        }}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#F7F7F7] dark:bg-[#141414] border border-[#D4D4D4] dark:border-neutral-800 text-xs font-semibold"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="text"
                        value={session.focus}
                        placeholder="Focus"
                        onChange={(e) => {
                          const focusVal = e.target.value;
                          setEditingDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  customWorkouts: prev.customWorkouts.map((item, i) =>
                                    i === idx ? { ...item, focus: focusVal } : item
                                  ),
                                }
                              : prev
                          );
                        }}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#F7F7F7] dark:bg-[#141414] border border-[#D4D4D4] dark:border-neutral-800 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        value={session.duration}
                        placeholder="35 min"
                        onChange={(e) => {
                          const durVal = e.target.value;
                          setEditingDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  customWorkouts: prev.customWorkouts.map((item, i) =>
                                    i === idx ? { ...item, duration: durVal } : item
                                  ),
                                }
                              : prev
                          );
                        }}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#F7F7F7] dark:bg-[#141414] border border-[#D4D4D4] dark:border-neutral-800 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() =>
                          setEditingDraft((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  customWorkouts: prev.customWorkouts.filter((_, i) => i !== idx),
                                }
                              : prev
                          )
                        }
                        className="p-2 rounded-lg text-red-500 hover:bg-red-500/10"
                        title="Remove day"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="sm:col-span-12 pt-2 mt-1 border-t border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                      <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={session.cardio?.enabled === true}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setEditingDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    customWorkouts: prev.customWorkouts.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            cardio: {
                                              enabled: checked,
                                              sport: item.cardio?.sport || "walk",
                                              targetMinutes: item.cardio?.targetMinutes || 20,
                                              targetDistanceKm: item.cardio?.targetDistanceKm,
                                              notes: item.cardio?.notes || "",
                                            },
                                          }
                                        : item
                                    ),
                                  }
                                : prev
                            );
                          }}
                          className="accent-[#E10600]"
                        />
                        <span>Cardio assigned for Day {session.dayNumber}</span>
                      </label>
                      {session.cardio?.enabled === true && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <select
                            value={session.cardio.sport}
                            onChange={(e) => {
                              const sport = e.target.value as CardioAssignmentSport;
                              setEditingDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      customWorkouts: prev.customWorkouts.map((item, i) =>
                                        i === idx && item.cardio
                                          ? { ...item, cardio: { ...item.cardio, sport } }
                                          : item
                                      ),
                                    }
                                  : prev
                              );
                            }}
                            className="min-h-[36px] px-2 rounded-lg bg-[#F7F7F7] dark:bg-[#141414] border border-[#D4D4D4] dark:border-neutral-800 text-xs"
                          >
                            <option value="run">Run</option>
                            <option value="walk">Walk</option>
                            <option value="ride">Ride</option>
                            <option value="indoor">Indoor</option>
                          </select>
                          <input
                            type="number"
                            min={1}
                            value={session.cardio.targetMinutes}
                            placeholder="Minutes"
                            onChange={(e) => {
                              const targetMinutes = Math.max(1, Number(e.target.value) || 20);
                              setEditingDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      customWorkouts: prev.customWorkouts.map((item, i) =>
                                        i === idx && item.cardio
                                          ? { ...item, cardio: { ...item.cardio, targetMinutes } }
                                          : item
                                      ),
                                    }
                                  : prev
                              );
                            }}
                            className="min-h-[36px] px-2 rounded-lg bg-[#F7F7F7] dark:bg-[#141414] border border-[#D4D4D4] dark:border-neutral-800 text-xs"
                          />
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            value={session.cardio.targetDistanceKm ?? ""}
                            placeholder="km (optional)"
                            onChange={(e) => {
                              const val = e.target.value;
                              const targetDistanceKm = val === "" ? undefined : Number(val);
                              setEditingDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      customWorkouts: prev.customWorkouts.map((item, i) =>
                                        i === idx && item.cardio
                                          ? { ...item, cardio: { ...item.cardio, targetDistanceKm } }
                                          : item
                                      ),
                                    }
                                  : prev
                              );
                            }}
                            className="min-h-[36px] px-2 rounded-lg bg-[#F7F7F7] dark:bg-[#141414] border border-[#D4D4D4] dark:border-neutral-800 text-xs"
                          />
                          <input
                            type="text"
                            value={session.cardio.notes || ""}
                            placeholder="Cardio notes"
                            onChange={(e) => {
                              const notes = e.target.value;
                              setEditingDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      customWorkouts: prev.customWorkouts.map((item, i) =>
                                        i === idx && item.cardio
                                          ? { ...item, cardio: { ...item.cardio, notes } }
                                          : item
                                      ),
                                    }
                                  : prev
                              );
                            }}
                            className="min-h-[36px] px-2 rounded-lg bg-[#F7F7F7] dark:bg-[#141414] border border-[#D4D4D4] dark:border-neutral-800 text-xs"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setEditingDraft(null);
                setIsCreatingNew(false);
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#333333] dark:text-neutral-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || uploadingSlot !== null}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#E10600] hover:bg-[#c50500] disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? "Saving to Firestore..." : "Save Program"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Program Rows List */}
      <div className="space-y-3">
        {loading && allProgramsIncludingHidden.length === 0 ? (
          <div className="p-8 rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-center text-xs text-[#555555] dark:text-neutral-400">
            Loading Challenges Hub catalog...
          </div>
        ) : (
          allProgramsIncludingHidden.map((entry) => {
            const isPublished = entry.published !== false;
            return (
              <div
                key={entry.id}
                className="p-4 rounded-2xl bg-white dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#242424] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <ProgramThumbnailImage
                    src={entry.thumbnailUrl}
                    alt={entry.title}
                    className="w-[76px] h-[76px] sm:w-[84px] sm:h-[84px]"
                  />

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider">
                      <span className="text-[#E10600]">#{entry.sortOrder}</span>
                      <span className="text-[#555555] dark:text-neutral-400">{entry.duration}</span>
                      <span className="text-[#555555] dark:text-neutral-400">· {entry.difficulty}</span>
                      <span className={entry.isPremium ? "text-[#D4AF37]" : "text-emerald-500"}>
                        · {entry.isPremium ? "Premium" : "Free"}
                      </span>
                      <span className="text-[#555555] dark:text-neutral-400">
                        · {entry.id === "free_foundation_workout" || entry.environment === "both"
                          ? "Home & Gym"
                          : entry.environment === "gym"
                          ? "Gym"
                          : entry.environment === "home"
                          ? "Home Workout"
                          : entry.category}
                      </span>
                      <span className={isPublished ? "text-emerald-500" : "text-amber-500"}>
                        · {isPublished ? "Published" : "Hidden"}
                      </span>
                      <span className="text-sky-600 dark:text-sky-400">
                        · {entry.audience || "Everyone"}
                      </span>
                      {(entry.audienceNeedsReview || !entry.audience) && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                          Needs Review
                        </span>
                      )}
                      {(isEphemeralServerAssetUrl(entry.thumbnailUrl) || isEphemeralServerAssetUrl(entry.heroImageUrl)) && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                          Legacy Cover — Re-upload Recommended
                        </span>
                      )}
                      {entry.challengeMode === "ai_personalized" && (
                        <span className="text-[#E10600]">
                          · AI Personalized{entry.aiConfig?.enabled ? "" : " (Paused)"}
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-black text-[#171717] dark:text-white truncate">
                      {entry.title}
                    </h3>
                    <p className="text-xs text-[#555555] dark:text-neutral-400 line-clamp-1">
                      {entry.shortDescription}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditProgramForm(entry)}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#E10600] hover:bg-[#c50500] text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit &amp; Images</span>
                  </button>

                  {onEditSchedule && (
                    <button
                      type="button"
                      onClick={() => onEditSchedule(entry.id)}
                      className="min-h-[42px] px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1C] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Dumbbell className="w-3.5 h-3.5 text-[#D4AF37]" />
                      <span>Schedule</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={togglingId === entry.id}
                    onClick={() => handleTogglePublished(entry)}
                    className="min-h-[42px] px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1C] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-neutral-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {isPublished ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5 text-amber-500" />
                        <span>Unpublish</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Publish</span>
                      </>
                    )}
                  </button>

                  {!entry.isCoreFlagship &&
                    (confirmDeleteId === entry.id ? (
                      <div className="flex items-center gap-1.5 bg-red-950/70 border border-red-500/40 px-2.5 py-1.5 rounded-xl">
                        <button
                          type="button"
                          disabled={deletingId === entry.id}
                          onClick={() => handleDeleteCustomProgram(entry)}
                          className="px-2.5 py-1 rounded-lg bg-[#E10600] text-white text-[11px] font-black uppercase"
                        >
                          {deletingId === entry.id ? "Deleting..." : "Confirm"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded-lg bg-neutral-800 text-[var(--text-muted)] dark:text-neutral-300 text-[11px] font-bold"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(entry.id)}
                        className="min-h-[42px] min-w-[42px] px-2.5 py-2 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 hover:bg-red-500/20 inline-flex items-center justify-center cursor-pointer"
                        title="Delete custom challenge"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default AdminProgramManager;
