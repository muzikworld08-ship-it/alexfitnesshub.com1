import { ref, uploadBytes, getDownloadURL, deleteObject, listAll } from "firebase/storage";
import { ensureFirebaseStorage, fetchWithFirebaseAuth, logFirebaseError, waitForVerifiedFirebaseUid } from "../lib/firebase";
import { getMediaCdnUrl, MediaImageOptions } from "../utils/mediaCdn";

export const MEDIA_BUCKET_NAME = "exercise_media";

/**
 * Uploads media (images, gifs, videos) directly to Firebase Storage,
 * with server /api/media/upload fallback returning a permanent asset URL.
 */
export async function uploadAdminMedia(
  file: File | Blob,
  pathName: string
): Promise<string> {
  const { AssetManifestService } = await import("../services/AssetManifestService");
  const cleanPath = pathName.startsWith("/") ? pathName.slice(1) : pathName;
  const lowerPath = cleanPath.toLowerCase();
  const rawType = (file.type || "").toLowerCase();
  const contentType =
    rawType && rawType !== "application/octet-stream"
      ? rawType
      : lowerPath.endsWith(".mp4")
        ? "video/mp4"
        : lowerPath.endsWith(".webm")
          ? "video/webm"
          : lowerPath.endsWith(".mov")
            ? "video/quicktime"
            : lowerPath.endsWith(".gif")
              ? "image/gif"
              : lowerPath.endsWith(".jpg") || lowerPath.endsWith(".jpeg")
                ? "image/jpeg"
                : lowerPath.endsWith(".webp")
                  ? "image/webp"
                  : lowerPath.endsWith(".pdf")
                    ? "application/pdf"
                    : "image/png";

  if (!file || file.size <= 0) {
    throw new Error("Selected media file is empty.");
  }
  const maxBytes = contentType.startsWith("video/") ? 50 * 1024 * 1024 : 25 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(`File exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB upload limit.`);
  }
  if (!/^(image\/|video\/|application\/pdf$)/i.test(contentType)) {
    throw new Error(`Unsupported file type (${contentType}). Upload an image, video, or PDF.`);
  }

  const sha256 = await AssetManifestService.computeBlobSha256(file);
  if (sha256) {
    const localHit = AssetManifestService.findExistingUrlByHash(sha256);
    if (localHit) return localHit;
    try {
      const dupRes = await fetch(`/api/media/check-duplicate?hash=${encodeURIComponent(sha256)}`);
      if (dupRes.ok) {
        const dupData = await dupRes.json().catch(() => ({}));
        if (dupData?.exists && dupData?.url) {
          AssetManifestService.recordHashMapping(sha256, dupData.url);
          return dupData.url;
        }
      }
    } catch {}
  }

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
      const ext = cleanPath.includes(".") ? cleanPath.split(".").pop() : (contentType.includes("gif") ? "gif" : "png");
      const storageKey = sha256 ? `${MEDIA_BUCKET_NAME}/shared/sha256_${sha256.slice(0, 24)}.${ext}` : `${MEDIA_BUCKET_NAME}/${cleanPath}`;
      const storageRef = ref(activeStorage, storageKey);
      try {
        await uploadBytes(storageRef, file, { contentType, cacheControl: "public,max-age=31536000" });
      } catch (firstErr: any) {
        const code = String(firstErr?.code || "");
        if ((code.includes("unauthorized") || code.includes("unauthenticated")) && auth?.currentUser) {
          await auth.currentUser.getIdToken(true).catch(() => {});
          await uploadBytes(storageRef, file, { contentType, cacheControl: "public,max-age=31536000" });
        } else {
          throw firstErr;
        }
      }
      const url = await getDownloadURL(storageRef);
      if (sha256 && url) {
        AssetManifestService.recordHashMapping(sha256, url);
      }
      return url;
    } catch (fbErr: any) {
      directStorageErr = fbErr;
      logFirebaseError("storage", "uploadBytes", `${MEDIA_BUCKET_NAME}/${cleanPath}`, fbErr);
    }
  }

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
      reader.readAsDataURL(file);
    });
  } catch {
    const buf = await file.arrayBuffer();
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
      filename: cleanPath.split("/").pop() || `media_${Date.now()}`,
      mimeType: contentType,
      folder: MEDIA_BUCKET_NAME,
      requirePersistent: true,
      sha256
    })
  });

  const data = await res.json().catch(() => ({}));
  if (
    !res.ok ||
    !data.success ||
    data.storage !== "firebase" ||
    typeof data.url !== "string" ||
    !/^https:\/\/firebasestorage\.googleapis\.com\//i.test(data.url)
  ) {
    const directCode = String(directStorageErr?.code || "");
    const hint = directCode.includes("unauthenticated")
      ? "Sign in required before uploading media. "
      : directCode.includes("unauthorized")
        ? "Permission denied by Firebase Storage rules (check admin access, published storage.rules, and App Check). "
        : "";
    throw new Error(`${hint}${data.error || "Failed to upload media to Firebase Storage. Please try again."}`);
  }
  if (sha256) AssetManifestService.recordHashMapping(sha256, data.url);
  return data.url;
}

export const uploadMedia = uploadAdminMedia;

export function getAdminMediaUrl(pathName: string): string {
  const cleanPath = pathName.startsWith("/") ? pathName.slice(1) : pathName;
  if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://") || cleanPath.startsWith("assets/")) {
    return cleanPath.startsWith("assets/") ? `/${cleanPath}` : cleanPath;
  }
  return getMediaCdnUrl(cleanPath);
}

export const getPublicMediaUrl = getAdminMediaUrl;

export function getOptimizedMediaUrl(rawUrl?: string, options: MediaImageOptions = {}): string {
  if (!rawUrl) return "";
  const resolved = resolveAdminMediaUrl(rawUrl);
  return getMediaCdnUrl(resolved, options);
}

export function resolveAdminMediaUrl(rawUrl?: string, options?: MediaImageOptions): string {
  if (!rawUrl) return "";
  const trimmed = rawUrl.trim();
  let baseResolved = trimmed;

  if (
    !trimmed.startsWith("http://") &&
    !trimmed.startsWith("https://") &&
    !trimmed.startsWith("data:") &&
    !trimmed.startsWith("blob:") &&
    !trimmed.startsWith("/")
  ) {
    if (trimmed.startsWith("assets/")) {
      baseResolved = `/${trimmed}`;
    } else {
      baseResolved = getAdminMediaUrl(trimmed);
    }
  }

  if (options && Object.keys(options).length > 0) {
    return getMediaCdnUrl(baseResolved, options);
  }
  return baseResolved;
}

export async function downloadMedia(pathName: string): Promise<Blob | null> {
  try {
    const activeStorage = await ensureFirebaseStorage();
    if (activeStorage) {
      const url = await getDownloadURL(ref(activeStorage, `${MEDIA_BUCKET_NAME}/${pathName.replace(/^\/+/, "")}`));
      const res = await fetch(url);
      if (res.ok) return await res.blob();
    }
  } catch (err: any) {
    logFirebaseError("storage", "getDownloadURL", `${MEDIA_BUCKET_NAME}/${pathName.replace(/^\/+/, "")}`, err);
  }
  return null;
}

export async function deleteAdminMedia(pathName: string): Promise<boolean> {
  try {
    const activeStorage = await ensureFirebaseStorage();
    if (activeStorage) {
      await deleteObject(ref(activeStorage, `${MEDIA_BUCKET_NAME}/${pathName.replace(/^\/+/, "")}`));
      return true;
    }
  } catch (err: any) {
    logFirebaseError("storage", "deleteObject", `${MEDIA_BUCKET_NAME}/${pathName.replace(/^\/+/, "")}`, err);
  }
  return false;
}

export const deleteMedia = deleteAdminMedia;

export async function listAdminMedia(folder: string = ""): Promise<any[]> {
  try {
    const activeStorage = await ensureFirebaseStorage();
    if (activeStorage) {
      const listRef = ref(activeStorage, `${MEDIA_BUCKET_NAME}/${folder.replace(/^\/+/, "")}`);
      const res = await listAll(listRef);
      return res.items.map((item) => ({ name: item.name, fullPath: item.fullPath }));
    }
  } catch (err: any) {
    logFirebaseError("storage", "listAll", `${MEDIA_BUCKET_NAME}/${folder.replace(/^\/+/, "")}`, err);
  }
  return [];
}

export const listMedia = listAdminMedia;

export default {
  uploadAdminMedia,
  uploadMedia,
  getAdminMediaUrl,
  getPublicMediaUrl,
  resolveAdminMediaUrl,
  downloadMedia,
  deleteAdminMedia,
  deleteMedia,
  listAdminMedia,
  listMedia,
  MEDIA_BUCKET_NAME
};
