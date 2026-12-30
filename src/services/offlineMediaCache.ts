/**
 * Offline Workout GIF & Exercise Media Cache Engine
 * Stores user-selected custom exercise GIFs/videos locally in Capacitor Filesystem
 * (Directory.Data on iOS/Android) or Browser Cache Storage on Web/PWA.
 * Never auto-downloads legacy/unwanted exercise libraries.
 */
import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { isCapacitorNative, resolveApiUrl } from "../platform/apiClient";

export interface OfflineMediaManifestEntry {
  url: string;
  fileName: string;
  ext: string;
  bytes: number;
  cachedAt: string;
  exerciseId?: string;
  exerciseName?: string;
}

export interface OfflineCacheStats {
  fileCount: number;
  totalBytes: number;
  cachedUrls: string[];
}

export interface OfflineDownloadProgress {
  completed: number;
  total: number;
  failed: number;
  totalBytes: number;
  currentLabel?: string;
}

export interface OfflineMediaItemInput {
  url: string;
  exerciseId?: string;
  exerciseName?: string;
}

const MANIFEST_STORAGE_KEY = "afh_offline_media_manifest_v1";
const NATIVE_CACHE_DIR = "afh_media_cache";
const WEB_CACHE_NAME = "afh-workout-media-v1";
const MAX_SINGLE_FILE_BYTES = 20 * 1024 * 1024; // 20 MB per clip
const MAX_TOTAL_CACHE_BYTES = 250 * 1024 * 1024; // 250 MB local media cap
export const OFFLINE_MEDIA_UPDATED_EVENT = "afh_offline_media_updated";

const RESOLVED_URI_MEMORY_CACHE = new Map<string, string>();
const IN_FLIGHT_CACHE_JOBS = new Map<string, Promise<string | null>>();

function readManifest(): Record<string, OfflineMediaManifestEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(MANIFEST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeManifest(manifest: Record<string, OfflineMediaManifestEntry>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MANIFEST_STORAGE_KEY, JSON.stringify(manifest));
    window.dispatchEvent(new CustomEvent(OFFLINE_MEDIA_UPDATED_EVENT, { detail: getOfflineCacheStatsFromManifest(manifest) }));
  } catch (err) {
    console.warn("[OfflineMediaCache] Unable to persist manifest:", err);
  }
}

function getOfflineCacheStatsFromManifest(manifest: Record<string, OfflineMediaManifestEntry>): OfflineCacheStats {
  const entries = Object.values(manifest);
  const totalBytes = entries.reduce((sum, entry) => sum + (Number(entry?.bytes) || 0), 0);
  return {
    fileCount: entries.length,
    totalBytes,
    cachedUrls: entries.map((e) => e.url)
  };
}

export function getOfflineCacheStats(): OfflineCacheStats {
  return getOfflineCacheStatsFromManifest(readManifest());
}

function normalizeCacheKey(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return "";
  if (trimmed.startsWith("http://")) {
    return "https://" + trimmed.slice(7);
  }
  return trimmed;
}

export function isOfflineMediaCached(url?: string | null): boolean {
  const key = normalizeCacheKey(url);
  if (!key) return false;
  if (RESOLVED_URI_MEMORY_CACHE.has(key)) return true;
  const manifest = readManifest();
  return Boolean(manifest[key]);
}

export function getCachedOfflineMediaSrcSync(url?: string | null): string | null {
  const key = normalizeCacheKey(url);
  if (!key) return null;
  return RESOLVED_URI_MEMORY_CACHE.get(key) || null;
}

function sanitizeExtension(url: string, mimeType?: string): string {
  const lowerMime = (mimeType || "").toLowerCase();
  if (lowerMime.includes("gif")) return "gif";
  if (lowerMime.includes("webp")) return "webp";
  if (lowerMime.includes("png")) return "png";
  if (lowerMime.includes("jpeg") || lowerMime.includes("jpg")) return "jpg";
  if (lowerMime.includes("mp4")) return "mp4";
  if (lowerMime.includes("webm")) return "webm";

  const cleanUrl = url.split("?")[0].split("#")[0].toLowerCase();
  const match = cleanUrl.match(/\.(gif|webp|png|jpe?g|mp4|webm|mov)$/);
  if (match && match[1]) {
    return match[1] === "jpeg" ? "jpg" : match[1];
  }
  return "gif";
}

function hashUrlToFileName(url: string, ext: string): string {
  // Deterministic dual FNV-1a 32-bit hash for collision-safe filenames without path characters
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < url.length; i++) {
    const code = url.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, "0");
  const part2 = (h2 >>> 0).toString(16).padStart(8, "0");
  return `afh_${part1}${part2}.${ext}`;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    chunks.push(String.fromCharCode(...sub));
  }
  return btoa(chunks.join(""));
}

async function ensureNativeCacheDir(): Promise<void> {
  try {
    await Filesystem.mkdir({
      path: NATIVE_CACHE_DIR,
      directory: Directory.Data,
      recursive: true
    });
  } catch {
    // Directory already exists
  }
}

function resolveFetchUrl(rawUrl: string): string {
  const normalized = normalizeCacheKey(rawUrl);
  if (!normalized) return "";
  return normalized.startsWith("/") ? resolveApiUrl(normalized) : normalized;
}

/**
 * Resolves a locally cached file/blob URL if present on disk or Browser Cache Storage.
 * Returns null if the asset has not been downloaded offline yet.
 */
export async function resolveOfflineMediaUri(rawUrl?: string | null): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const trimmed = normalizeCacheKey(rawUrl);
  if (!trimmed) return null;

  const mem = RESOLVED_URI_MEMORY_CACHE.get(trimmed);
  if (mem) return mem;

  const manifest = readManifest();
  const entry = manifest[trimmed];
  if (!entry) return null;

  if (isCapacitorNative()) {
    try {
      const nativePath = `${NATIVE_CACHE_DIR}/${entry.fileName}`;
      await Filesystem.stat({
        path: nativePath,
        directory: Directory.Data
      });
      const uriRes = await Filesystem.getUri({
        path: nativePath,
        directory: Directory.Data
      });
      const webViewSrc = Capacitor.convertFileSrc(uriRes.uri);
      RESOLVED_URI_MEMORY_CACHE.set(trimmed, webViewSrc);
      return webViewSrc;
    } catch {
      // File missing on native disk; clean stale manifest entry
      delete manifest[trimmed];
      writeManifest(manifest);
      return null;
    }
  }

  // Web / PWA Cache Storage lookup
  if (typeof caches !== "undefined") {
    try {
      const cache = await caches.open(WEB_CACHE_NAME);
      const matched = await cache.match(resolveFetchUrl(trimmed));
      if (!matched) {
        delete manifest[trimmed];
        writeManifest(manifest);
        return null;
      }
      const blob = await matched.blob();
      if (blob.size === 0) return null;
      const objUrl = URL.createObjectURL(blob);
      RESOLVED_URI_MEMORY_CACHE.set(trimmed, objUrl);
      return objUrl;
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Downloads and stores a single workout GIF/video locally for offline playback.
 */
export async function cacheMediaUrl(
  rawUrl: string,
  meta?: { exerciseId?: string; exerciseName?: string },
  signal?: AbortSignal
): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const trimmed = normalizeCacheKey(rawUrl);
  if (!trimmed) return null;

  const existingLocal = await resolveOfflineMediaUri(trimmed);
  if (existingLocal) return existingLocal;

  const activeJob = IN_FLIGHT_CACHE_JOBS.get(trimmed);
  if (activeJob) return activeJob;

  const job = (async (): Promise<string | null> => {
    try {
      const manifest = readManifest();
      const stats = getOfflineCacheStatsFromManifest(manifest);
      if (stats.totalBytes >= MAX_TOTAL_CACHE_BYTES) {
        return null;
      }

      const fetchTarget = resolveFetchUrl(trimmed);
      const response = await fetch(fetchTarget, {
        mode: "cors",
        credentials: "omit",
        signal
      });

      if (!response.ok) return null;

      const contentType = response.headers.get("content-type") || "";
      const lowerMime = contentType.toLowerCase();
      if (lowerMime.includes("text/html") || lowerMime.includes("application/json")) {
        return null;
      }
      const buffer = await response.arrayBuffer();
      if (!buffer || buffer.byteLength === 0 || buffer.byteLength > MAX_SINGLE_FILE_BYTES) {
        return null;
      }

      const ext = sanitizeExtension(trimmed, contentType);
      const fileName = hashUrlToFileName(trimmed, ext);

      let localUri: string | null = null;

      if (isCapacitorNative()) {
        await ensureNativeCacheDir();
        const nativePath = `${NATIVE_CACHE_DIR}/${fileName}`;
        const base64Data = arrayBufferToBase64(buffer);
        await Filesystem.writeFile({
          path: nativePath,
          data: base64Data,
          directory: Directory.Data
        });
        const uriRes = await Filesystem.getUri({
          path: nativePath,
          directory: Directory.Data
        });
        localUri = Capacitor.convertFileSrc(uriRes.uri);
      } else if (typeof caches !== "undefined") {
        const cache = await caches.open(WEB_CACHE_NAME);
        const blob = new Blob([buffer], { type: contentType || `image/${ext}` });
        await cache.put(
          fetchTarget,
          new Response(blob, {
            headers: {
              "Content-Type": contentType || `image/${ext}`,
              "X-AFH-Offline-Cached": "1"
            }
          })
        );
        localUri = URL.createObjectURL(blob);
      }

      if (!localUri) return null;

      const latestManifest = readManifest();
      latestManifest[trimmed] = {
        url: trimmed,
        fileName,
        ext,
        bytes: buffer.byteLength,
        cachedAt: new Date().toISOString(),
        exerciseId: meta?.exerciseId,
        exerciseName: meta?.exerciseName
      };
      writeManifest(latestManifest);
      RESOLVED_URI_MEMORY_CACHE.set(trimmed, localUri);
      return localUri;
    } catch (err) {
      if ((err as any)?.name !== "AbortError") {
        console.warn("[OfflineMediaCache] Failed caching media:", trimmed, err);
      }
      return null;
    } finally {
      IN_FLIGHT_CACHE_JOBS.delete(trimmed);
    }
  })();

  IN_FLIGHT_CACHE_JOBS.set(trimmed, job);
  return job;
}

/**
 * Downloads an explicit list of custom workout media items with progress reporting.
 */
export async function downloadWorkoutMediaPack(
  items: OfflineMediaItemInput[],
  onProgress?: (progress: OfflineDownloadProgress) => void,
  signal?: AbortSignal
): Promise<OfflineDownloadProgress> {
  const uniqueMap = new Map<string, OfflineMediaItemInput>();
  for (const item of items) {
    const cleanUrl = (item?.url || "").trim();
    if (!cleanUrl || cleanUrl.startsWith("data:") || cleanUrl.startsWith("blob:")) continue;
    if (!uniqueMap.has(cleanUrl)) {
      uniqueMap.set(cleanUrl, { ...item, url: cleanUrl });
    }
  }

  const queue = Array.from(uniqueMap.values());
  const progress: OfflineDownloadProgress = {
    completed: 0,
    total: queue.length,
    failed: 0,
    totalBytes: getOfflineCacheStats().totalBytes
  };

  onProgress?.({ ...progress });
  if (queue.length === 0) return progress;

  const CONCURRENCY = 3;
  let cursor = 0;

  const worker = async () => {
    while (cursor < queue.length) {
      if (signal?.aborted) break;
      const idx = cursor++;
      const current = queue[idx];
      progress.currentLabel = current.exerciseName || "Workout Drill";
      const result = await cacheMediaUrl(
        current.url,
        { exerciseId: current.exerciseId, exerciseName: current.exerciseName },
        signal
      );
      if (result) {
        progress.completed += 1;
      } else if (!signal?.aborted) {
        progress.failed += 1;
      }
      progress.totalBytes = getOfflineCacheStats().totalBytes;
      onProgress?.({ ...progress });
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()));
  return progress;
}

/**
 * Clears all locally cached workout GIFs/videos without affecting user data or workouts.
 */
export async function clearOfflineMediaCache(): Promise<void> {
  for (const uri of RESOLVED_URI_MEMORY_CACHE.values()) {
    if (uri.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(uri);
      } catch {}
    }
  }
  RESOLVED_URI_MEMORY_CACHE.clear();

  if (isCapacitorNative()) {
    try {
      await Filesystem.rmdir({
        path: NATIVE_CACHE_DIR,
        directory: Directory.Data,
        recursive: true
      });
    } catch {
      // Directory may not exist yet
    }
  }

  if (typeof caches !== "undefined") {
    try {
      await caches.delete(WEB_CACHE_NAME);
    } catch {}
  }

  writeManifest({});
}

/**
 * Removes a single media URL from memory, Web Cache API, Capacitor Filesystem,
 * and the offline manifest so deleted/replaced assets never resurrect from cache.
 */
export async function removeOfflineMediaUrl(url: string): Promise<void> {
  const cleanUrl = (url || "").trim();
  if (!cleanUrl) return;

  const cachedUri = RESOLVED_URI_MEMORY_CACHE.get(cleanUrl);
  if (cachedUri && cachedUri.startsWith("blob:")) {
    try {
      URL.revokeObjectURL(cachedUri);
    } catch {}
  }
  RESOLVED_URI_MEMORY_CACHE.delete(cleanUrl);

  const manifest = readManifest();
  const entry = manifest[cleanUrl];
  if (entry) {
    if (isCapacitorNative() && entry.fileName) {
      try {
        await Filesystem.deleteFile({
          path: `${NATIVE_CACHE_DIR}/${entry.fileName}`,
          directory: Directory.Data,
        });
      } catch {}
    }
    delete manifest[cleanUrl];
    writeManifest(manifest);
  }

  if (typeof caches !== "undefined") {
    try {
      const cache = await caches.open(WEB_CACHE_NAME);
      await cache.delete(cleanUrl);
    } catch {}
  }
}
