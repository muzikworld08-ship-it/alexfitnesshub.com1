import { ref, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import { doc, collection, getDocs, query, limit } from "firebase/firestore";
import { ensureFirebaseStorage, db, isMockFirebase, logFirebaseError, safeFirestoreSetDoc, fetchWithFirebaseAuth, isQuotaErrorObject, waitForVerifiedFirebaseUid } from "../lib/firebase";
import { recordFirestoreRead, recordFirestoreSuccess, recordFirestoreError } from "../lib/firestoreDiagnostics";
import { AssetManifestService } from "../services/AssetManifestService";
import { isCustomExerciseId } from "./exerciseHydration";

export interface ExerciseMediaRecord {
  exerciseId: string;
  customMediaUrl: string | null;
  customMediaType: "image" | "video";
  updatedAt: string;
}

/**
 * Checks if an identical file (by SHA-256 hash) already exists in cloud storage/server index
 * so we never store duplicate GIF files across multiple custom exercises or repeated uploads.
 */
async function checkDuplicateMediaByHash(sha256: string): Promise<string> {
  if (!sha256) return "";
  const localHit = AssetManifestService.findExistingUrlByHash(sha256);
  if (localHit) return localHit;

  try {
    const res = await fetch(`/api/media/check-duplicate?hash=${encodeURIComponent(sha256)}`);
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data?.exists && data?.url) {
        AssetManifestService.recordHashMapping(sha256, data.url);
        return data.url;
      }
    }
  } catch {
    // Non-blocking deduplication lookup
  }
  return "";
}

/**
 * Uploads media file/blob directly to Firebase Storage (primary)
 * or backend /api/media/upload, with SHA-256 deduplication to prevent saving duplicate GIF files.
 */
export async function uploadMediaToCloud(
  input: File | Blob | string,
  exerciseId: string,
  mediaType: "image" | "video" = "image",
  onProgress?: (pct: number, status: string) => void
): Promise<string> {
  const res = await uploadMediaToCloudWithHash(input, exerciseId, mediaType, onProgress);
  return res.url;
}

export async function uploadMediaToCloudWithHash(
  input: File | Blob | string,
  exerciseId: string,
  mediaType: "image" | "video" = "image",
  onProgress?: (pct: number, status: string) => void
): Promise<{ url: string; sha256: string }> {
  if (typeof input === "string") {
    if (input.startsWith("http://") || input.startsWith("https://")) {
      return { url: input, sha256: "" };
    }
  }

  const cleanId = exerciseId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const timestamp = Date.now();

  let fileBlob: Blob | File | null = null;
  let ext = mediaType === "video" ? "mp4" : "png";

  if (typeof input === "string" && input.startsWith("data:")) {
    try {
      const arr = input.split(",");
      const mimeMatch = arr[0].match(/:(.*?);/);
      const mime = mimeMatch ? mimeMatch[1] : "image/png";
      const bstr = atob(arr[1]);
      let n = bstr.length;
      const u8arr = new Uint8Array(n);
      while (n--) {
        u8arr[n] = bstr.charCodeAt(n);
      }
      ext = mime.includes("video") ? "mp4" : mime.includes("gif") ? "gif" : "png";
      fileBlob = new Blob([u8arr], { type: mime });
    } catch (e) {
      console.warn("[MediaStorage] Failed to convert data URL to Blob:", e);
      return { url: input, sha256: "" };
    }
  } else if (input instanceof File || input instanceof Blob) {
    fileBlob = input;
    if (input instanceof File && input.name && input.name.includes(".")) {
      ext = (input.name.split(".").pop() || ext).toLowerCase();
    } else if (input.type.includes("gif")) {
      ext = "gif";
    } else if (input.type.includes("video")) {
      ext = "mp4";
    }
  }

  if (!fileBlob) {
    throw new Error("Invalid media payload supplied for upload.");
  }
  if (fileBlob.size <= 0) {
    throw new Error("Selected media file is empty.");
  }
  const maxAllowedBytes = mediaType === "video" ? 50 * 1024 * 1024 : 25 * 1024 * 1024;
  if (fileBlob.size > maxAllowedBytes) {
    throw new Error(`Media file is too large. Maximum allowed size for ${mediaType} is ${Math.round(maxAllowedBytes / (1024 * 1024))} MB.`);
  }

  // 0. SHA-256 Content Deduplication Check — reuse existing GIF/video if identical bytes already exist
  if (onProgress) onProgress(5, "Checking media deduplication index...");
  const sha256 = await AssetManifestService.computeBlobSha256(fileBlob);
  if (sha256) {
    const existingUrl = await checkDuplicateMediaByHash(sha256);
    if (existingUrl) {
      if (onProgress) onProgress(100, "Reusing existing deduplicated cloud media!");
      return { url: existingUrl, sha256 };
    }
  }

  const deterministicName = sha256
    ? `sha256_${sha256.slice(0, 24)}.${ext}`
    : `exercise_${cleanId}_${timestamp}.${ext}`;

  // 1. Primary Attempt: Direct Upload to Firebase Storage (deterministic content-addressed path avoids duplicates)
  const rawMime = String(fileBlob.type || "").split(";")[0].trim().toLowerCase();
  const lowerExt = ext.toLowerCase();
  const contentType =
    rawMime && rawMime !== "application/octet-stream"
      ? rawMime === "image/jpg" ? "image/jpeg" : rawMime
      : lowerExt === "gif"
        ? "image/gif"
        : lowerExt === "mp4"
          ? "video/mp4"
          : lowerExt === "webm"
            ? "video/webm"
            : lowerExt === "mov"
              ? "video/quicktime"
              : lowerExt === "jpg" || lowerExt === "jpeg"
                ? "image/jpeg"
                : lowerExt === "webp"
                  ? "image/webp"
                  : "image/png";

  const isAvatarUpload = cleanId.startsWith("avatar_");
  const storagePath = sha256
    ? isAvatarUpload
      ? `avatars/${cleanId.replace(/^avatar_/, "") || "athlete"}/${deterministicName}`
      : `exercises/shared/${deterministicName}`
    : isAvatarUpload
      ? `avatars/${cleanId.replace(/^avatar_/, "") || "athlete"}/${deterministicName}`
      : `exercises/${cleanId}/${deterministicName}`;

  const tryDirectStorageUpload = async (activeStorage: any, pathToUpload: string): Promise<string> => {
    const storageRef = ref(activeStorage, pathToUpload);
    const uploadTask = uploadBytesResumable(storageRef, fileBlob as Blob, {
      contentType,
      cacheControl: "public,max-age=31536000"
    });
    return new Promise<string>((resolve, reject) => {
      uploadTask.on(
        "state_changed",
        (snapshot) => {
          const total = snapshot.totalBytes || 1;
          const progress = Math.round((snapshot.bytesTransferred / total) * 100);
          if (onProgress) onProgress(progress, `Uploading to Firebase Storage (${progress}%)...`);
        },
        (error) => {
          logFirebaseError("storage", "uploadBytesResumable", pathToUpload, error);
          reject(error);
        },
        async () => {
          try {
            const url = await getDownloadURL(uploadTask.snapshot.ref);
            resolve(url);
          } catch (uErr) {
            reject(uErr);
          }
        }
      );
    });
  };

  let directStorageErr: any = null;
  const activeStorage = await ensureFirebaseStorage();
  if (activeStorage) {
    try {
      const { auth } = await import("../lib/firebase");
      const verifiedUid = await waitForVerifiedFirebaseUid(undefined, 3000);
      if (!verifiedUid || !auth?.currentUser) {
        throw Object.assign(new Error("Please sign in before uploading media."), { code: "storage/unauthenticated" });
      }
      await auth.currentUser.getIdToken(false).catch(() => {});
      if (onProgress) onProgress(10, "Uploading directly to Firebase Cloud Storage...");
      let downloadURL = "";
      try {
        downloadURL = await tryDirectStorageUpload(activeStorage, storagePath);
      } catch (firstErr: any) {
        const firstCode = String(firstErr?.code || "");
        const isAuthOrPerm = firstCode.includes("unauthorized") || firstCode.includes("unauthenticated");
        if (isAuthOrPerm && auth?.currentUser) {
          // Force-refresh ID token once in case custom claims or email_verified updated recently
          await auth.currentUser.getIdToken(true).catch(() => {});
          downloadURL = await tryDirectStorageUpload(activeStorage, storagePath);
        } else {
          throw firstErr;
        }
      }

      if (downloadURL) {
        if (sha256) {
          AssetManifestService.recordHashMapping(sha256, downloadURL);
          fetchWithFirebaseAuth("/api/media/register-hash", {
            method: "POST",
            body: JSON.stringify({ sha256, url: downloadURL, exerciseId: cleanId })
          }).catch(() => {});
        }
        return { url: downloadURL, sha256: sha256 || "" };
      }
    } catch (fbErr: any) {
      directStorageErr = fbErr;
      logFirebaseError("storage", "uploadBytesResumable", storagePath, fbErr);
    }
  }

  // 2. Secondary Attempt: Backend Server Firebase Storage Upload (/api/media/upload)
  let serverUploadError = "Server cloud upload failed.";
  try {
    if (onProgress) onProgress(60, "Uploading to Firebase Storage via server...");
    let dataUrl = "";
    try {
      const reader = new FileReader();
      dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = (e) => {
          const out = String(e.target?.result || "");
          if (out) resolve(out);
          else reject(new Error("Empty FileReader output."));
        };
        reader.onerror = () => reject(reader.error || new Error("Could not read media file."));
        reader.readAsDataURL(fileBlob as Blob);
      });
    } catch {
      // Fallback for mobile WebViews / detached handles: read raw bytes via arrayBuffer()
      const buf = await (fileBlob as Blob).arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = "";
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      }
      dataUrl = `data:${contentType};base64,${btoa(binary)}`;
    }

    const res = await fetchWithFirebaseAuth("/api/media/upload", {
      method: "POST",
      body: JSON.stringify({
        fileData: dataUrl,
        filename: `media_${cleanId}.${ext}`,
        mimeType: contentType,
        exerciseId: isAvatarUpload ? undefined : cleanId,
        folder: isAvatarUpload ? "avatars" : "exercises",
        requirePersistent: true,
        sha256
      })
    });

    const data = await res.json().catch(() => ({}));
    if (
      res.ok &&
      data.success &&
      data.storage === "firebase" &&
      typeof data.url === "string" &&
      /^https:\/\/firebasestorage\.googleapis\.com\//i.test(data.url)
    ) {
      if (sha256) AssetManifestService.recordHashMapping(sha256, data.url);
      return { url: data.url, sha256: sha256 || "" };
    }
    serverUploadError = data?.error || `Firebase Storage upload endpoint returned HTTP ${res.status}`;
  } catch (srvErr: any) {
    serverUploadError = srvErr?.message || serverUploadError;
    console.warn("[MediaStorage] Server Firebase Storage upload warning:", srvErr);
  }

  const directCode = String(directStorageErr?.code || "");
  const directMsg = directCode.includes("unauthenticated")
    ? "Sign in required before uploading media. "
    : directCode.includes("unauthorized")
      ? "Firebase Storage permission denied (HTTP 403). Verify you are signed in with the right account, storage.rules is published in Firebase Console, and App Check is not blocking uploads. "
      : "";
  throw new Error(`${directMsg}Firebase Storage upload failed: ${serverUploadError}`);
}

/**
 * Persists exercise media URL authoritatively to Cloud Firestore and verified Express endpoint.
 */
export async function saveExerciseMediaToDatabase(
  exerciseId: string,
  mediaUrl: string | null,
  mediaType: "image" | "video" = "image"
): Promise<{ success: boolean; finalUrl: string | null; error?: string }> {
  const timestamp = new Date().toISOString();
  let firestoreDirectOk = false;
  let serverOk = false;
  let serverFinalUrl: string | null = mediaUrl;
  let lastError = "";

  if (!isMockFirebase && db) {
    try {
      const mediaDocRef = doc(db, "exercise_media", exerciseId);
      const exDocRef = doc(db, "exercises", exerciseId);
      const trimmedMedia = mediaUrl ? mediaUrl.trim() : "";
      if (trimmedMedia.toLowerCase().startsWith("data:") || trimmedMedia.toLowerCase().startsWith("blob:")) {
        return { success: false, finalUrl: null, error: "Inline base64 or blob preview URLs cannot be stored directly in Firestore." };
      }
      const cleanMediaUrl = trimmedMedia && !["none", "deleted", "null"].includes(trimmedMedia.toLowerCase()) ? trimmedMedia : "";

      if (cleanMediaUrl) {
        const [mOk, eOk] = await Promise.all([
          safeFirestoreSetDoc(
            mediaDocRef,
            {
              exerciseId,
              customMediaUrl: cleanMediaUrl,
              gifUrl: cleanMediaUrl,
              imageUrl: cleanMediaUrl,
              originalUrlOrBase64: cleanMediaUrl,
              isMediaDeleted: false,
              customMediaType: mediaType,
              updatedAt: timestamp
            },
            { merge: true },
            true
          ),
          safeFirestoreSetDoc(
            exDocRef,
            {
              id: exerciseId,
              customMediaUrl: cleanMediaUrl,
              gifUrl: cleanMediaUrl,
              imageUrl: cleanMediaUrl,
              isMediaDeleted: false,
              customMediaType: mediaType,
              updatedAt: timestamp
            },
            { merge: true },
            true
          )
        ]);
        firestoreDirectOk = mOk && eOk;
      } else {
        const mOk = await safeFirestoreSetDoc(
          mediaDocRef,
          {
            exerciseId,
            customMediaUrl: "",
            originalUrlOrBase64: null,
            isMediaDeleted: false,
            customMediaType: mediaType,
            updatedAt: timestamp
          },
          { merge: true },
          true
        );
        firestoreDirectOk = mOk;
      }

      if (!firestoreDirectOk) {
        lastError = "Client Firestore write did not confirm.";
      }
    } catch (fErr: any) {
      lastError = fErr?.message || String(fErr);
      console.warn("[Firestore Media DB Error]:", fErr);
    }
  }

  try {
    const res = await fetchWithFirebaseAuth("/api/exercises/save-custom-media", {
      method: "POST",
      body: JSON.stringify({
        exerciseId,
        customMediaUrl: mediaUrl,
        customMediaType: mediaType
      })
    });

    const data = await res.json().catch(() => ({}));
    if (res.ok && data.success && data.firestoreOk !== false) {
      serverOk = true;
      if (data.customMediaUrl && !["none", "deleted", "null"].includes(String(data.customMediaUrl).trim().toLowerCase())) {
        serverFinalUrl = data.customMediaUrl;
      }
    } else {
      lastError = data.error || `Server returned HTTP ${res.status}`;
    }
  } catch (serverErr: any) {
    lastError = serverErr?.message || String(serverErr);
    console.warn("[Express Server Media Save Notice]:", serverErr);
  }

  const confirmed = firestoreDirectOk || serverOk;
  if (!confirmed) {
    console.error(`[MediaStorage FAILED] Could not confirm Firestore media save for ${exerciseId}: ${lastError}`);
    return { success: false, finalUrl: null, error: lastError || "Failed to confirm Firestore media persistence." };
  }

  invalidateExerciseMediaCache();
  return { success: true, finalUrl: serverFinalUrl };
}

const EXERCISE_MEDIA_CACHE_TTL_MS = 2 * 60 * 1000;
let cachedMediaOverrides: Record<string, { customMediaUrl: string; customMediaType: "image" | "video" }> | null = null;
let cachedMediaOverridesAt = 0;

/**
 * Clears the short-lived in-memory exercise media cache after an admin edit/upload.
 */
export function invalidateExerciseMediaCache(): void {
  cachedMediaOverrides = null;
  cachedMediaOverridesAt = 0;
}

/**
 * Fetches saved exercise custom media records authoritatively from Cloud Firestore.
 * Strictly includes ONLY custom exercises whose ID starts with "custom_ex_".
 * Cached in memory for 2 minutes and bounded with limit(300) per collection to protect daily quota.
 */
export async function fetchAllExerciseMediaFromDatabase(): Promise<Record<string, { customMediaUrl: string; customMediaType: "image" | "video" }>> {
  if (cachedMediaOverrides && Date.now() - cachedMediaOverridesAt < EXERCISE_MEDIA_CACHE_TTL_MS) {
    return { ...cachedMediaOverrides };
  }

  const result: Record<string, { customMediaUrl: string; customMediaType: "image" | "video" }> = {};

  const isUsableUrl = (u: any): u is string => {
    if (!u || typeof u !== "string") return false;
    const t = u.trim().toLowerCase();
    return Boolean(t && t !== "none" && t !== "deleted" && t !== "null");
  };

  const setCustomEntry = (id: string, url: string, type: "image" | "video") => {
    const cleanId = String(id || "").trim();
    if (!isCustomExerciseId(cleanId) || !isUsableUrl(url)) return;
    result[cleanId] = { customMediaUrl: url, customMediaType: type };
  };

  const recordFetchFailure = (colName: string, reason: any) => {
    const code = String(reason?.code || "unknown");
    const msg = String(reason?.message || reason || "Failed to read collection");
    recordFirestoreError(colName, code, msg, isQuotaErrorObject(reason));
  };

  if (!isMockFirebase && db) {
    const deletedSet = new Set<string>();
    const [delRes, mediaRes, exRes, genRes, manifestRes] = await Promise.allSettled([
      getDocs(query(collection(db, "deleted_exercises"), limit(300))),
      getDocs(query(collection(db, "exercise_media"), limit(300))),
      getDocs(query(collection(db, "exercises"), limit(300))),
      getDocs(query(collection(db, "generated_exercises"), limit(300))),
      getDocs(query(collection(db, "assets_manifest"), limit(300)))
    ]);

    let anySuccess = false;

    if (delRes.status === "fulfilled") {
      anySuccess = true;
      recordFirestoreRead("deleted_exercises", delRes.value.size || 1);
      delRes.value.forEach((d) => {
        deletedSet.add(d.id);
        const data = d.data();
        if (data?.id) deletedSet.add(String(data.id));
      });
    } else {
      recordFetchFailure("deleted_exercises", delRes.reason);
    }

    if (mediaRes.status === "fulfilled") {
      anySuccess = true;
      recordFirestoreRead("exercise_media", mediaRes.value.size || 1);
      mediaRes.value.forEach((docSnap) => {
        const d = docSnap.data();
        const canonicalId = isCustomExerciseId(d?.exerciseId) ? String(d.exerciseId).trim() : docSnap.id;
        if (!isCustomExerciseId(canonicalId) || deletedSet.has(canonicalId)) return;
        const candidates = [d.customMediaUrl, d.gifUrl, d.imageUrl, d.originalUrlOrBase64, d.url];
        const url = candidates.find(isUsableUrl);
        if (url) {
          setCustomEntry(canonicalId, url, d.customMediaType === "video" ? "video" : "image");
        }
      });
    } else {
      recordFetchFailure("exercise_media", mediaRes.reason);
      console.warn("[MediaStorage] Firestore exercise_media fetch notice:", mediaRes.reason);
    }

    for (const [colName, resItem] of [["exercises", exRes], ["generated_exercises", genRes]] as const) {
      if (resItem.status === "fulfilled") {
        anySuccess = true;
        recordFirestoreRead(colName, resItem.value.size || 1);
        resItem.value.forEach((docSnap) => {
          const d = docSnap.data();
          const canonicalId = isCustomExerciseId(d?.id) ? String(d.id).trim() : docSnap.id;
          if (!isCustomExerciseId(canonicalId) || d?.isDeleted || deletedSet.has(canonicalId)) return;
          const url = [d.customMediaUrl, d.gifUrl, d.imageUrl].find(isUsableUrl);
          if (url) {
            setCustomEntry(canonicalId, url, d.customMediaType === "video" ? "video" : "image");
          }
        });
      } else {
        recordFetchFailure(colName, resItem.reason);
        console.warn(`[MediaStorage] Firestore ${colName} fetch notice:`, resItem.reason);
      }
    }

    if (manifestRes.status === "fulfilled") {
      anySuccess = true;
      recordFirestoreRead("assets_manifest", manifestRes.value.size || 1);
      manifestRes.value.forEach((docSnap) => {
        const d = docSnap.data();
        const id = String(d.assetId || docSnap.id || "").trim();
        if (!isCustomExerciseId(id) || deletedSet.has(id)) return;
        const url = [d.mediaUrl, d.url].find(isUsableUrl);
        if (url) {
          setCustomEntry(id, url, d.mediaType === "video" ? "video" : "image");
        }
      });
    } else {
      recordFetchFailure("assets_manifest", manifestRes.reason);
      console.warn("[MediaStorage] Firestore assets_manifest fetch notice:", manifestRes.reason);
    }

    if (anySuccess) {
      recordFirestoreSuccess();
      cachedMediaOverrides = { ...result };
      cachedMediaOverridesAt = Date.now();
    }
  }

  return result;
}
