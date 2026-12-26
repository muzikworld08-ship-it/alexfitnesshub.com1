import { ref, uploadBytes, getDownloadURL, deleteObject, listAll } from "firebase/storage";
import { storage, fetchWithFirebaseAuth, logFirebaseError } from "../lib/firebase";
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

  if (storage) {
    try {
      const ext = cleanPath.includes(".") ? cleanPath.split(".").pop() : (contentType.includes("gif") ? "gif" : "png");
      const storageKey = sha256 ? `${MEDIA_BUCKET_NAME}/shared/sha256_${sha256.slice(0, 24)}.${ext}` : `${MEDIA_BUCKET_NAME}/${cleanPath}`;
      const storageRef = ref(storage, storageKey);
      await uploadBytes(storageRef, file, { contentType, cacheControl: "public,max-age=31536000" });
      const url = await getDownloadURL(storageRef);
      if (sha256 && url) {
        AssetManifestService.recordHashMapping(sha256, url);
      }
      return url;
    } catch (fbErr: any) {
      logFirebaseError("storage", "uploadBytes", `${MEDIA_BUCKET_NAME}/${cleanPath}`, fbErr);
    }
  }

  const reader = new FileReader();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    reader.onload = (e) => resolve(String(e.target?.result || ""));
    reader.onerror = (e) => reject(e);
    reader.readAsDataURL(file);
  });

  const res = await fetchWithFirebaseAuth("/api/media/upload", {
    method: "POST",
    body: JSON.stringify({
      fileData: dataUrl,
      filename: cleanPath.split("/").pop() || `media_${Date.now()}`,
      mimeType: contentType,
      sha256
    })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success || !data.url) {
    throw new Error(data.error || "Failed to upload media to Firebase Storage / server");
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
    if (storage) {
      const url = await getDownloadURL(ref(storage, `${MEDIA_BUCKET_NAME}/${pathName.replace(/^\/+/, "")}`));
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
    if (storage) {
      await deleteObject(ref(storage, `${MEDIA_BUCKET_NAME}/${pathName.replace(/^\/+/, "")}`));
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
    if (storage) {
      const listRef = ref(storage, `${MEDIA_BUCKET_NAME}/${folder.replace(/^\/+/, "")}`);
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
