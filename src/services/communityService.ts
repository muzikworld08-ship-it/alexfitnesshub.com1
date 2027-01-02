import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  startAfter,
  type DocumentSnapshot,
} from "firebase/firestore";
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import { auth, db, ensureFirebaseStorage, isMockFirebase, isQuotaErrorObject } from "../lib/firebase";
import { resolveApiUrl } from "../platform/apiClient";
import { removeOfflineMediaUrl } from "./offlineMediaCache";
import {
  recordFirestoreError,
  recordFirestoreRead,
  recordFirestoreSuccess,
  recordFirestoreWrite,
} from "../lib/firestoreDiagnostics";
import {
  CommunityCategory,
  CommunityCommentItem,
  CommunityNotification,
  CommunityPost,
  CommunityUserProfile,
} from "../types";
import { loadLocalBlockedUsers } from "./communityModerationService";
import { loadPublicCardioFeed } from "./cardioService";

function sanitizeId(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 100);
}

/**
 * Recursively strips undefined keys from plain objects and undefined items from arrays
 * so Firestore setDoc/updateDoc never throws "Unsupported field value: undefined".
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (
    value !== null &&
    typeof value === "object" &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  ) {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val === undefined) continue;
      out[key] = stripUndefinedDeep(val);
    }
    return out as T;
  }
  return value;
}

/**
 * Prevents huge base64 data: URLs from being copied into community posts, likes,
 * or comments (keeps Firestore docs compact and avoids field-size rejections).
 */
export function sanitizeAvatarUrl(url?: string | null): string | undefined {
  if (!url || typeof url !== "string") return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("data:") && trimmed.length > 900) return undefined;
  return trimmed.slice(0, 1200);
}

const LOCAL_POSTS_CACHE_KEY = "afh_community_posts_cache_v2";
const LOCAL_FOLLOWING_CACHE_KEY = "afh_community_following_v2_";
const LOCAL_NOTIFS_CACHE_KEY = "afh_community_notifications_v2_";
const LOCAL_BOOKMARKS_CACHE_KEY = "afh_community_bookmarks_v1_";
const LIKED_STATUS_CACHE = new Map<string, { value: boolean; expiresAt: number }>();
const LIKED_CACHE_TTL_MS = 60_000;

export function loadCachedCommunityFeed(limitCount = 15): CommunityPost[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_POSTS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.id === "string" && p.status !== "hidden")
      .slice(0, limitCount) as CommunityPost[];
  } catch {
    return [];
  }
}

export interface CommunityStoryGroup {
  userId: string;
  displayName: string;
  username?: string;
  photoUrl?: string;
  authorVerified?: boolean;
  latestAt: string;
  posts: CommunityPost[];
}

// ============================================================================
// 1. Storage Media Upload Service (`posts/{userId}/{postId}/{images|videos|audio}`)
// ============================================================================

export function normalizeMediaMime(rawMime: string | undefined, mediaType: "image" | "video" | "audio", fileName?: string): string {
  const cleaned = String(rawMime || "").split(";")[0].trim().toLowerCase();
  if (cleaned === "image/jpg" || cleaned === "image/pjpeg") return "image/jpeg";
  if (cleaned === "image/x-png") return "image/png";
  if (cleaned === "audio/x-m4a") return "audio/mp4";
  if (cleaned && cleaned !== "application/octet-stream") return cleaned;
  const ext = String(fileName || "").split(".").pop()?.toLowerCase() || "";
  if (mediaType === "image") {
    if (ext === "png") return "image/png";
    if (ext === "webp") return "image/webp";
    if (ext === "gif") return "image/gif";
    return "image/jpeg";
  }
  if (mediaType === "video") {
    if (ext === "webm") return "video/webm";
    if (ext === "mov") return "video/quicktime";
    return "video/mp4";
  }
  if (ext === "mp3") return "audio/mpeg";
  if (ext === "m4a" || ext === "mp4") return "audio/mp4";
  if (ext === "wav") return "audio/wav";
  if (ext === "ogg") return "audio/ogg";
  return "audio/webm";
}

function uint8ToBase64Chunked(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function blobToDataUrl(blob: Blob, fallbackMime = "image/jpeg"): Promise<string> {
  if (!blob || typeof blob.size !== "number" || blob.size <= 0) {
    throw new Error("Selected media file is empty or could not be accessed. Please choose the image again.");
  }

  // Primary: FileReader.readAsDataURL
  try {
    const readerUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || "");
        if (res && res.startsWith("data:")) {
          resolve(res);
        } else {
          reject(new Error("Empty FileReader result."));
        }
      };
      reader.onerror = () => reject(reader.error || new Error("FileReader failed."));
      reader.readAsDataURL(blob);
    });
    if (readerUrl) return readerUrl;
  } catch {
    // Fall through to arrayBuffer() reader which works reliably on Android WebViews & detached blobs
  }

  // Fallback: raw ArrayBuffer -> chunked base64 data URL
  try {
    const buffer = await blob.arrayBuffer();
    if (!buffer || buffer.byteLength <= 0) {
      throw new Error("Empty arrayBuffer.");
    }
    const safeMime = String(blob.type || fallbackMime).split(";")[0].trim().toLowerCase() || fallbackMime;
    const base64 = uint8ToBase64Chunked(new Uint8Array(buffer));
    return `data:${safeMime};base64,${base64}`;
  } catch {
    throw new Error("Could not read media file. On mobile, please re-select the photo from your gallery and try again.");
  }
}

async function uploadCommunityMediaViaBackendFallback(params: {
  fileOrBlob: File | Blob;
  postId: string;
  mediaType: "image" | "video" | "audio";
  mimeType: string;
  ext: string;
  idToken: string;
}): Promise<{ url: string; path: string }> {
  const dataUrl = await blobToDataUrl(params.fileOrBlob, params.mimeType);
  const res = await fetch(resolveApiUrl("/api/media/upload"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({
      fileData: dataUrl,
      filename: `${Date.now()}.${params.ext}`,
      mimeType: params.mimeType,
      folder: "posts",
      postId: params.postId,
      mediaType: params.mediaType,
      requirePersistent: true,
    }),
  });
  const data = await res.json().catch(() => ({} as Record<string, any>));
  if (
    !res.ok ||
    !data?.success ||
    data?.storage !== "firebase" ||
    typeof data?.url !== "string" ||
    !/^https:\/\/firebasestorage\.googleapis\.com\//i.test(data.url)
  ) {
    throw new Error(data?.error || `Firebase Storage upload failed (HTTP ${res.status}).`);
  }
  return {
    url: String(data.url),
    path: String(data.storagePath || data.path || ""),
  };
}

export async function uploadCommunityMediaWithPath(
  fileOrBlob: File | Blob,
  userId: string,
  postId: string,
  mediaType: "image" | "video" | "audio",
  onProgress?: (percentage: number, status: string) => void
): Promise<{ url: string; path: string }> {
  const { waitForVerifiedFirebaseUid } = await import("../lib/firebase");
  await waitForVerifiedFirebaseUid(userId || undefined, 3000);
  const currentUser = auth?.currentUser || null;
  const authoritativeUid = currentUser?.uid ? sanitizeId(currentUser.uid) : "";
  const requestedUid = sanitizeId(userId || "");
  if (authoritativeUid && requestedUid && authoritativeUid !== requestedUid) {
    throw new Error("Signed-in session mismatch. Please refresh and sign in again.");
  }
  const safeUid = authoritativeUid || requestedUid;
  if (!safeUid || !currentUser) {
    throw new Error("Please sign in to upload media.");
  }
  const safePostId = sanitizeId(postId || `post_${Date.now()}`);

  // Size limit validation: photo <= 25MB, video <= 50MB, audio <= 15MB
  const maxBytes =
    mediaType === "audio"
      ? 15 * 1024 * 1024
      : mediaType === "video"
      ? 50 * 1024 * 1024
      : 25 * 1024 * 1024;

  if (fileOrBlob.size > maxBytes) {
    const mbLimit = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`File is too large. Maximum allowed size for ${mediaType} is ${mbLimit}MB.`);
  }

  // Derive normalized extension & lowercase MIME type
  let ext = mediaType === "audio" ? "webm" : mediaType === "video" ? "mp4" : "jpg";
  const fileNameHint = fileOrBlob instanceof File ? fileOrBlob.name : undefined;
  const mimeType = normalizeMediaMime(fileOrBlob.type, mediaType, fileNameHint);

  if (fileOrBlob instanceof File && fileOrBlob.name?.includes(".")) {
    const rawExt = fileOrBlob.name.split(".").pop()?.toLowerCase() || "";
    if (rawExt) ext = rawExt === "jpeg" ? "jpg" : rawExt;
  } else if (mimeType.includes("wav")) ext = "wav";
  else if (mimeType.includes("mp4") || mimeType.includes("m4a")) ext = mediaType === "audio" ? "m4a" : "mp4";
  else if (mimeType.includes("png")) ext = "png";
  else if (mimeType.includes("webp")) ext = "webp";
  else if (mimeType.includes("gif")) ext = "gif";

  const folder = mediaType === "image" ? "images" : mediaType === "video" ? "videos" : "audio";
  const fileName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const storagePath = `posts/${safeUid}/${safePostId}/${folder}/${fileName}`;

  let freshToken = "";
  if (currentUser) {
    try {
      freshToken = await currentUser.getIdToken(false);
    } catch {
      freshToken = "";
    }
  }

  const activeStorage = await ensureFirebaseStorage();
  if (!activeStorage) {
    if (freshToken && fileOrBlob.size <= 15 * 1024 * 1024) {
      onProgress?.(40, `Uploading ${mediaType} to Firebase Storage...`);
      const fallback = await uploadCommunityMediaViaBackendFallback({
        fileOrBlob,
        postId: safePostId,
        mediaType,
        mimeType,
        ext,
        idToken: freshToken,
      });
      onProgress?.(100, "Upload complete!");
      return fallback;
    }
    throw new Error("Firebase Storage service is not initialized.");
  }

  onProgress?.(5, `Preparing ${mediaType} upload...`);
  const storageRef = ref(activeStorage, storagePath);
  const uploadTask = uploadBytesResumable(storageRef, fileOrBlob, {
    contentType: mimeType,
    cacheControl: "public,max-age=31536000",
  });

  try {
    return await new Promise<{ url: string; path: string }>((resolve, reject) => {
      uploadTask.on(
        "state_changed",
        (snapshot) => {
          const total = snapshot.totalBytes || 1;
          const pct = Math.min(99, Math.round((snapshot.bytesTransferred / total) * 100));
          onProgress?.(pct, `Uploading ${mediaType} (${pct}%)...`);
        },
        (error) => {
          reject(error);
        },
        async () => {
          try {
            const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
            onProgress?.(100, "Upload complete!");
            resolve({ url: downloadUrl, path: storagePath });
          } catch (urlErr: any) {
            reject(urlErr);
          }
        }
      );
    });
  } catch (error: any) {
    const code = String(error?.code || "");
    const isPermissionIssue =
      code.includes("storage/unauthorized") ||
      code.includes("storage/unauthenticated") ||
      String(error?.message || "").toLowerCase().includes("permission");

    // Attempt shared signed-in-readable fallback (`community/{uid}/...` or `community_media/{uid}/...`)
    // NEVER fall back to owner-only `users/{uid}/...` paths for public feed posts.
    if (isPermissionIssue && currentUser) {
      for (const altPath of [
        `community/${safeUid}/${safePostId}/${folder}/${fileName}`,
        `community_media/${safeUid}/${safePostId}/${folder}/${fileName}`,
      ]) {
        try {
          await currentUser.getIdToken(true).catch(() => {});
          onProgress?.(20, `Uploading ${mediaType} via shared community storage...`);
          const altRef = ref(activeStorage, altPath);
          const altTask = uploadBytesResumable(altRef, fileOrBlob, {
            contentType: mimeType,
            cacheControl: "public,max-age=31536000",
          });
          const altResult = await new Promise<{ url: string; path: string }>((resolve, reject) => {
            altTask.on(
              "state_changed",
              (snapshot) => {
                const total = snapshot.totalBytes || 1;
                const pct = Math.min(99, Math.round((snapshot.bytesTransferred / total) * 100));
                onProgress?.(pct, `Uploading ${mediaType} (${pct}%)...`);
              },
              (err) => reject(err),
              async () => {
                try {
                  const downloadUrl = await getDownloadURL(altTask.snapshot.ref);
                  if (!/^https:\/\/firebasestorage\.googleapis\.com\//i.test(downloadUrl)) {
                    throw new Error("Invalid non-Firebase download URL returned.");
                  }
                  onProgress?.(100, "Upload complete!");
                  resolve({ url: downloadUrl, path: altPath });
                } catch (uErr) {
                  reject(uErr);
                }
              }
            );
          });
          return altResult;
        } catch (altErr: any) {
          console.warn(`[CommunityMedia] Alternate Storage path ${altPath} failed:`, altErr?.code || altErr?.message);
        }
      }
    }

    // Attempt authenticated server-side fallback scoped to the verified caller's UID
    let fallbackErrorMessage = "";
    if (isPermissionIssue && currentUser) {
      try {
        onProgress?.(35, `Retrying ${mediaType} upload securely...`);
        const renewedToken = await currentUser.getIdToken(true);
        const fallback = await uploadCommunityMediaViaBackendFallback({
          fileOrBlob,
          postId: safePostId,
          mediaType,
          mimeType,
          ext,
          idToken: renewedToken,
        });
        onProgress?.(100, "Upload complete!");
        return fallback;
      } catch (fallbackErr: any) {
        fallbackErrorMessage = String(fallbackErr?.message || "");
        console.warn(`[CommunityMedia] Fallback upload notice for ${storagePath}:`, fallbackErr?.message || fallbackErr);
      }
    }

    const realErr =
      fallbackErrorMessage ||
      (error?.code ? `${error.code}: ${error?.message || "Upload failed"}` : error?.message || "Firebase Storage upload failed.");
    throw new Error(`Could not upload ${mediaType} to Firebase Storage: ${realErr}`);
  }
}

export async function uploadCommunityMedia(
  fileOrBlob: File | Blob,
  userId: string,
  postId: string,
  mediaType: "image" | "video" | "audio",
  onProgress?: (percentage: number, status: string) => void
): Promise<string> {
  const res = await uploadCommunityMediaWithPath(fileOrBlob, userId, postId, mediaType, onProgress);
  return res.url;
}

export async function deleteStorageMediaPath(storagePath?: string | null): Promise<void> {
  const cleanPath = String(storagePath || "").trim();
  if (!cleanPath || isMockFirebase) return;

  try {
    const activeStorage = await ensureFirebaseStorage();
    if (activeStorage) {
      await deleteObject(ref(activeStorage, cleanPath));
      return;
    }
  } catch (clientErr: any) {
    const code = String(clientErr?.code || "").toLowerCase();
    if (code.includes("object-not-found")) return;
    console.warn("[CommunityMedia] Client Storage delete failed, trying server route:", clientErr?.message || clientErr);
  }

  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error("Sign in required to delete media from Firebase Storage.");
  }
  const token = await currentUser.getIdToken(false);
  const res = await fetch(resolveApiUrl("/api/media/object"), {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ storagePath: cleanPath }),
  });
  if (!res.ok && res.status !== 404) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data?.error || `Failed to delete media from Firebase Storage (HTTP ${res.status}).`);
  }
}

// ============================================================================
// 2. Feed Queries & Post Management
// ============================================================================

export async function fetchCommunityFeed(params: {
  feedType: "discover" | "following" | "bookmarks";
  currentUserId?: string;
  category?: string;
  searchQuery?: string;
  limitCount?: number;
  startAfterDoc?: DocumentSnapshot | null;
}): Promise<{
  posts: CommunityPost[];
  lastVisibleDoc: DocumentSnapshot | null;
  hasMore: boolean;
}> {
  const limitNum = params.limitCount || 15;
  const blockedList = loadLocalBlockedUsers(params.currentUserId);
  const blockedSet = new Set(blockedList.map((b) => sanitizeId(b.blockedUserId)));

  let bookmarkedSet: Set<string> | null = null;
  if (params.feedType === "bookmarks") {
    if (!params.currentUserId) {
      return { posts: [], lastVisibleDoc: null, hasMore: false };
    }
    const ids = await fetchUserBookmarkedPostIds(params.currentUserId);
    if (ids.length === 0) {
      return { posts: [], lastVisibleDoc: null, hasMore: false };
    }
    bookmarkedSet = new Set(ids);
  }

  // If mock mode or no db, return cached or seed posts
  if (!db || isMockFirebase) {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(LOCAL_POSTS_CACHE_KEY) : null;
    let list: CommunityPost[] = raw ? JSON.parse(raw) : [];
    if (bookmarkedSet) {
      list = list.filter((p) => bookmarkedSet!.has(p.id));
    }
    if (params.category && params.category !== "All") {
      list = list.filter((p) => p.category === params.category);
    }
    if (params.searchQuery) {
      const q = params.searchQuery.toLowerCase();
      list = list.filter(
        (p) =>
          p.content.toLowerCase().includes(q) ||
          p.userDisplayName.toLowerCase().includes(q) ||
          (p.userUsername && p.userUsername.toLowerCase().includes(q))
      );
    }
    return { posts: list.slice(0, limitNum), lastVisibleDoc: null, hasMore: false };
  }

  try {
    let followingIds: string[] = [];
    if (params.feedType === "following" && params.currentUserId) {
      followingIds = await fetchFollowingIds(params.currentUserId);
      if (followingIds.length === 0) {
        return { posts: [], lastVisibleDoc: null, hasMore: false };
      }
    }

    const postsRef = collection(db, "community_posts");
    const fetchBatchSize = bookmarkedSet ? Math.max(limitNum * 3, 40) : limitNum + 6;
    const q = params.startAfterDoc
      ? query(postsRef, orderBy("createdAt", "desc"), startAfter(params.startAfterDoc), limit(fetchBatchSize))
      : query(postsRef, orderBy("createdAt", "desc"), limit(fetchBatchSize));

    const snap = await getDocs(q);
    recordFirestoreRead("community_posts", snap.size || 1);
    recordFirestoreSuccess();

    const fetchedPosts: CommunityPost[] = [];
    let lastRawDoc: DocumentSnapshot | null = null;

    snap.docs.forEach((docSnap) => {
      lastRawDoc = docSnap;
      const data = docSnap.data() as CommunityPost;
      const mediaUrls = Array.isArray(data.mediaUrls) && data.mediaUrls.length > 0
        ? data.mediaUrls.filter(Boolean)
        : data.imageUrl
        ? [data.imageUrl]
        : [];
      const post: CommunityPost = {
        ...data,
        id: docSnap.id,
        mediaUrls,
        imageUrl: data.imageUrl || mediaUrls[0],
        likeCount: typeof data.likeCount === "number" ? data.likeCount : (data.likes?.length || 0),
        commentCount: typeof data.commentCount === "number" ? data.commentCount : (data.comments?.length || 0),
        likes: Array.isArray(data.likes) ? data.likes : [],
        comments: Array.isArray(data.comments) ? data.comments : [],
      };

      if (blockedSet.has(sanitizeId(post.userId))) return;
      if (post.status === "hidden") return;
      if (post.visibility === "private" && post.userId !== params.currentUserId) return;
      if (post.visibility === "followers" && post.userId !== params.currentUserId) {
        if (!followingIds.includes(post.userId)) return;
      }

      if (params.feedType === "following" && !followingIds.includes(post.userId) && post.userId !== params.currentUserId) {
        return;
      }
      if (bookmarkedSet && !bookmarkedSet.has(post.id)) {
        return;
      }

      if (params.category && params.category !== "All" && post.category !== params.category) {
        return;
      }

      if (params.searchQuery) {
        const sq = params.searchQuery.toLowerCase();
        const matchesContent = post.content.toLowerCase().includes(sq);
        const matchesAuthor =
          post.userDisplayName.toLowerCase().includes(sq) ||
          (post.userUsername && post.userUsername.toLowerCase().includes(sq));
        const matchesCategory = post.category.toLowerCase().includes(sq);
        const matchesChallenge = post.challengeTitle?.toLowerCase().includes(sq);
        if (!matchesContent && !matchesAuthor && !matchesCategory && !matchesChallenge) return;
      }

      fetchedPosts.push(post);
    });

    // Merge public cardio activities on first page for "discover" and "following" tabs
    if (
      !params.startAfterDoc &&
      params.feedType !== "bookmarks" &&
      (!params.category || params.category === "All" || params.category === "Cardio")
    ) {
      try {
        const cardioActivities = await loadPublicCardioFeed(12);
        const existingCardioIds = new Set(
          fetchedPosts.map((p) => p.cardioMeta?.activityId).filter(Boolean)
        );
        for (const act of cardioActivities) {
          if (!act?.id || existingCardioIds.has(act.id)) continue;
          if (blockedSet.has(sanitizeId(act.userId))) continue;
          if (
            params.feedType === "following" &&
            !followingIds.includes(act.userId) &&
            act.userId !== params.currentUserId
          ) {
            continue;
          }
          const createdAtIso = act.endTime || act.startTime || act.createdAt || new Date().toISOString();
          const distKm = Number(act.distanceKm || 0);
          const movingTimeSec = Number(act.movingTimeSec || 0);
          const calories = Number(act.caloriesBurned || 0);
          const activityLabel = String(act.activityType || "Cardio").replace(/_/g, " ");
          const caption = act.description || act.title || `Completed a ${distKm.toFixed(2)} km ${activityLabel} session!`;
          const actPhotos = Array.isArray(act.photos) ? act.photos.filter(Boolean) : [];
          const cardioPost: CommunityPost = {
            id: `cardio_${act.id}`,
            userId: act.userId,
            userDisplayName: act.userDisplayName || "Athlete",
            userPhotoUrl: act.userPhotoUrl,
            userEmail: "",
            content: caption,
            category: "Cardio" as CommunityCategory,
            mediaType: actPhotos.length > 0 ? "image" : "none",
            imageUrl: actPhotos[0],
            mediaUrls: actPhotos.length > 0 ? actPhotos : undefined,
            cardioMeta: {
              activityId: act.id,
              activityType: activityLabel,
              distanceKm: distKm,
              movingTimeSec,
              caloriesBurned: calories,
              avgPaceSecPerKm: act.avgPaceSecPerKm,
              ...(act.startTime ? { startTime: act.startTime } : {}),
              ...(act.endTime ? { endTime: act.endTime } : {}),
              ...(act.userTimeZone ? { userTimeZone: act.userTimeZone } : {}),
              ...(act.localStartTimeLabel ? { localStartTimeLabel: act.localStartTimeLabel } : {}),
              ...(act.localEndTimeLabel ? { localEndTimeLabel: act.localEndTimeLabel } : {}),
            },
            likeCount: act.kudosCount || 0,
            commentCount: act.commentCount || 0,
            sharesCount: 0,
            likes: [],
            comments: [],
            visibility: "public",
            status: "active",
            createdAt: createdAtIso,
          };

          if (params.searchQuery) {
            const sq = params.searchQuery.toLowerCase();
            if (
              !cardioPost.content.toLowerCase().includes(sq) &&
              !cardioPost.userDisplayName.toLowerCase().includes(sq) &&
              !activityLabel.toLowerCase().includes(sq)
            ) {
              continue;
            }
          }
          fetchedPosts.push(cardioPost);
        }
        fetchedPosts.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
      } catch {
        // Non-fatal: keep community posts even if public cardio feed cannot be loaded
      }
    }

    const hasMore = snap.docs.length >= fetchBatchSize;
    const finalPosts = fetchedPosts.slice(0, limitNum);

    if (params.feedType === "discover" && !params.startAfterDoc && !params.searchQuery && typeof window !== "undefined") {
      try {
        // Persist a compact copy without bulky embedded comments/arrays for fast hydration
        const compactCache = finalPosts.map((p) => ({
          ...p,
          comments: [],
          likes: [],
        }));
        window.localStorage.setItem(LOCAL_POSTS_CACHE_KEY, JSON.stringify(compactCache));
      } catch {}
    }

    return { posts: finalPosts, lastVisibleDoc: lastRawDoc, hasMore };
  } catch (err: any) {
    recordFirestoreError("community_posts", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    console.error("[CommunityService] Failed to fetch feed:", err);
    throw err;
  }
}

export async function createCommunityPost(
  newPost: Omit<CommunityPost, "id" | "createdAt" | "status" | "likeCount" | "commentCount"> & { id?: string }
): Promise<CommunityPost> {
  const safePostId = sanitizeId(newPost.id || `post_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const nowIso = new Date().toISOString();

  const safePhotoUrl = sanitizeAvatarUrl(newPost.userPhotoUrl);
  const fullPost: CommunityPost = stripUndefinedDeep({
    ...newPost,
    ...(safePhotoUrl ? { userPhotoUrl: safePhotoUrl } : { userPhotoUrl: undefined }),
    id: safePostId,
    likeCount: 0,
    commentCount: 0,
    sharesCount: 0,
    repostsCount: 0,
    likes: [],
    comments: [],
    reports: [],
    visibility: newPost.visibility || "public",
    isEdited: false,
    status: "active",
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  if (!db || isMockFirebase) {
    if (typeof window !== "undefined") {
      const raw = window.localStorage.getItem(LOCAL_POSTS_CACHE_KEY);
      const list: CommunityPost[] = raw ? JSON.parse(raw) : [];
      window.localStorage.setItem(LOCAL_POSTS_CACHE_KEY, JSON.stringify([fullPost, ...list]));
    }
    return fullPost;
  }

  try {
    await setDoc(doc(db, "community_posts", safePostId), stripUndefinedDeep(fullPost));
    recordFirestoreWrite("community_posts", 1);
    recordFirestoreSuccess();

    incrementUserPostCount(newPost.userId).catch(() => {});

    return fullPost;
  } catch (err: any) {
    recordFirestoreError("community_posts", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

export async function updateCommunityPost(
  postId: string,
  userId: string,
  updates: {
    title?: string;
    workoutType?: string;
    content?: string;
    category?: CommunityCategory;
    challengeId?: string;
    challengeTitle?: string;
    challengeDayNumber?: number;
    imageUrl?: string;
    mediaUrls?: string[];
    mediaPaths?: string[];
    mediaItems?: Array<{ url: string; type: "image" | "video"; thumbUrl?: string; posterUrl?: string }>;
    videoUrl?: string;
    audioUrl?: string;
    audioDurationSec?: number;
    mediaType?: "image" | "video" | "audio" | "none";
    manualStats?: {
      tonnageKg?: number;
      timeHours?: number;
      timeMinutes?: number;
      totalMinutes?: number;
      calories?: number;
    };
    manualPRs?: Array<{
      exerciseName: string;
      oneRmKg: number;
    }>;
  }
): Promise<Partial<CommunityPost>> {
  const safePostId = sanitizeId(postId);
  const nowIso = new Date().toISOString();
  const payload: Record<string, any> = stripUndefinedDeep({
    ...updates,
    isEdited: true,
    updatedAt: nowIso,
  });

  if (!db || isMockFirebase) {
    if (typeof window !== "undefined") {
      const raw = window.localStorage.getItem(LOCAL_POSTS_CACHE_KEY);
      if (raw) {
        const list: CommunityPost[] = JSON.parse(raw);
        window.localStorage.setItem(
          LOCAL_POSTS_CACHE_KEY,
          JSON.stringify(list.map((p) => (p.id === safePostId && p.userId === userId ? { ...p, ...payload } : p)))
        );
      }
    }
    return payload;
  }

  try {
    await updateDoc(doc(db, "community_posts", safePostId), payload);
    recordFirestoreWrite("community_posts", 1);
    recordFirestoreSuccess();
    return payload;
  } catch (err: any) {
    recordFirestoreError("community_posts", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

export async function deleteCommunityPost(
  postId: string,
  _userId: string,
  _isAdmin = false,
  mediaPaths?: string[],
  mediaUrls?: string[]
): Promise<void> {
  const safePostId = sanitizeId(postId);

  if (!db || isMockFirebase) {
    throw new Error("Cloud Firestore is unavailable. Cannot delete post.");
  }

  // 1. Delete Firestore record FIRST so if DB deletion fails, media stays intact
  try {
    await deleteDoc(doc(db, "community_posts", safePostId));
    recordFirestoreWrite("community_posts", 1);
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError("community_posts", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }

  // 2. Delete associated Firebase Storage files after DB confirms deletion
  const storageErrors: string[] = [];
  if (Array.isArray(mediaPaths) && mediaPaths.length > 0) {
    const results = await Promise.allSettled(mediaPaths.map((p) => deleteStorageMediaPath(p)));
    for (const r of results) {
      if (r.status === "rejected") {
        storageErrors.push(r.reason?.message || String(r.reason || "Storage delete failed"));
      }
    }
  }

  // 3. Remove cached URLs from offline media cache and local posts cache
  if (Array.isArray(mediaUrls) && mediaUrls.length > 0) {
    await Promise.all(mediaUrls.map((u) => removeOfflineMediaUrl(u).catch(() => {})));
  }
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(LOCAL_POSTS_CACHE_KEY);
      if (raw) {
        const list: CommunityPost[] = JSON.parse(raw);
        window.localStorage.setItem(LOCAL_POSTS_CACHE_KEY, JSON.stringify(list.filter((p) => p.id !== safePostId)));
      }
    } catch {}
  }

  if (storageErrors.length > 0) {
    console.warn("[CommunityService] Post deleted from Firestore, but some Storage files failed to remove:", storageErrors);
  }
}

export async function repostCommunityPost(
  originalPost: CommunityPost,
  currentUser: {
    uid: string;
    displayName: string;
    username?: string;
    photoURL?: string;
    email?: string;
    isPremium?: boolean;
    role?: string;
  }
): Promise<CommunityPost> {
  const safePostId = sanitizeId(`repost_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const nowIso = new Date().toISOString();
  const rootPost = originalPost.repostedFrom || {
    postId: originalPost.id,
    userId: originalPost.userId,
    userDisplayName: originalPost.userDisplayName,
    ...(originalPost.userUsername ? { userUsername: originalPost.userUsername } : {}),
    createdAt: originalPost.createdAt,
  };

  const safeRepostPhoto = sanitizeAvatarUrl(currentUser.photoURL);
  const repostDoc: CommunityPost = {
    id: safePostId,
    userId: currentUser.uid,
    userDisplayName: currentUser.displayName || currentUser.username || "Athlete",
    ...(currentUser.username ? { userUsername: currentUser.username } : {}),
    ...(safeRepostPhoto ? { userPhotoUrl: safeRepostPhoto } : {}),
    userEmail: currentUser.email || "",
    authorVerified: Boolean(currentUser.isPremium || currentUser.role === "admin"),
    authorTier: currentUser.role === "admin" ? "admin" : currentUser.isPremium ? "premium" : "free",
    content: originalPost.content,
    category: originalPost.category,
    ...(originalPost.imageUrl ? { imageUrl: originalPost.imageUrl } : {}),
    ...(originalPost.mediaUrls && originalPost.mediaUrls.length > 0 ? { mediaUrls: originalPost.mediaUrls } : {}),
    ...(originalPost.mediaItems && originalPost.mediaItems.length > 0 ? { mediaItems: originalPost.mediaItems } : {}),
    ...(originalPost.videoUrl ? { videoUrl: originalPost.videoUrl } : {}),
    ...(originalPost.audioUrl ? { audioUrl: originalPost.audioUrl } : {}),
    ...(originalPost.cardioMeta ? { cardioMeta: originalPost.cardioMeta } : {}),
    mediaType: originalPost.mediaType || "none",
    ...(originalPost.challengeId ? { challengeId: originalPost.challengeId } : {}),
    ...(originalPost.challengeTitle ? { challengeTitle: originalPost.challengeTitle } : {}),
    ...(originalPost.challengeDayNumber ? { challengeDayNumber: originalPost.challengeDayNumber } : {}),
    likeCount: 0,
    commentCount: 0,
    sharesCount: 0,
    repostsCount: 0,
    repostedFrom: rootPost,
    likes: [],
    comments: [],
    reports: [],
    visibility: "public",
    isEdited: false,
    status: "active",
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  if (!db || isMockFirebase) {
    if (typeof window !== "undefined") {
      const raw = window.localStorage.getItem(LOCAL_POSTS_CACHE_KEY);
      const list: CommunityPost[] = raw ? JSON.parse(raw) : [];
      window.localStorage.setItem(LOCAL_POSTS_CACHE_KEY, JSON.stringify([repostDoc, ...list]));
    }
    return repostDoc;
  }

  await setDoc(doc(db, "community_posts", safePostId), stripUndefinedDeep(repostDoc));
  recordFirestoreWrite("community_posts", 1);

  if (!originalPost.cardioMeta && !originalPost.id.startsWith("cardio_")) {
    try {
      await updateDoc(doc(db, "community_posts", sanitizeId(originalPost.id)), {
        repostsCount: increment(1),
        updatedAt: nowIso,
      });
    } catch {
      // Non-fatal counter bump
    }
  }

  // Notify original post author of repost
  const notifyTargetUid = originalPost.userId;
  if (notifyTargetUid && notifyTargetUid !== currentUser.uid) {
    createInAppNotification({
      recipientId: notifyTargetUid,
      senderId: currentUser.uid,
      senderName: currentUser.displayName || currentUser.username || "Athlete",
      senderUsername: currentUser.username,
      senderPhotoUrl: currentUser.photoURL,
      type: "repost",
      postId: originalPost.id,
      postSnippet: (originalPost.content || "").slice(0, 80),
    }).catch(() => {});
  }

  recordFirestoreSuccess();
  return repostDoc;
}

export async function incrementPostShareCount(
  postId: string,
  meta?: {
    senderId?: string;
    senderName?: string;
    senderUsername?: string;
    senderPhotoUrl?: string;
    postAuthorId?: string;
    postSnippet?: string;
  }
): Promise<void> {
  const safePostId = sanitizeId(postId);
  if (!safePostId || !db || isMockFirebase) return;
  try {
    if (!safePostId.startsWith("cardio_")) {
      await updateDoc(doc(db, "community_posts", safePostId), {
        sharesCount: increment(1),
        updatedAt: new Date().toISOString(),
      });
      recordFirestoreWrite("community_posts", 1);
    }
    if (meta?.senderId && meta?.postAuthorId && meta.postAuthorId !== meta.senderId) {
      createInAppNotification({
        recipientId: meta.postAuthorId,
        senderId: meta.senderId,
        senderName: meta.senderName || "Athlete",
        senderUsername: meta.senderUsername,
        senderPhotoUrl: meta.senderPhotoUrl,
        type: "share",
        postId: safePostId,
        postSnippet: meta.postSnippet?.slice(0, 80),
      }).catch(() => {});
    }
  } catch {
    // Non-blocking
  }
}

// ============================================================================
// 3. Likes Subcollection & Counter Protection
// ============================================================================

export async function togglePostLike(
  postId: string,
  userId: string,
  userMeta: { displayName: string; username?: string; photoURL?: string },
  postAuthorId?: string,
  postSnippet?: string
): Promise<{ isLiked: boolean; newCount: number }> {
  const safePostId = sanitizeId(postId);
  const safeUid = sanitizeId(userId);

  if (!db || isMockFirebase) {
    throw new Error("Cloud Firestore is unavailable. Could not save like.");
  }
  if (!safePostId || !safeUid) {
    throw new Error("Sign in to like posts.");
  }
  if (safePostId.startsWith("cardio_")) {
    throw new Error("Shared cardio runs use kudos on the run card rather than community post likes.");
  }
  if (safePostId.startsWith("sample_")) {
    throw new Error("Sample posts cannot be liked.");
  }

  const safePhotoUrl = sanitizeAvatarUrl(userMeta.photoURL);
  const likeDocRef = doc(db, "community_posts", safePostId, "likes", safeUid);
  const postDocRef = doc(db, "community_posts", safePostId);

  const runLikeTx = async () =>
    runTransaction(db!, async (tx) => {
      const postSnap = await tx.get(postDocRef);
      if (!postSnap.exists()) {
        throw new Error("This post no longer exists.");
      }
      const likeSnap = await tx.get(likeDocRef);
      const currentCount = Number(postSnap.data()?.likeCount ?? 0);
      const nowIso = new Date().toISOString();

      if (likeSnap.exists()) {
        const nextCount = Math.max(0, currentCount - 1);
        tx.delete(likeDocRef);
        tx.update(postDocRef, {
          likeCount: nextCount,
          updatedAt: nowIso,
        });
        return { isLiked: false, newCount: nextCount };
      } else {
        const nextCount = currentCount + 1;
        tx.set(
          likeDocRef,
          stripUndefinedDeep({
            userId: safeUid,
            userDisplayName: (userMeta.displayName || "Athlete").slice(0, 120),
            ...(userMeta.username ? { userUsername: userMeta.username.slice(0, 60) } : {}),
            ...(safePhotoUrl ? { userPhotoUrl: safePhotoUrl } : {}),
            createdAt: nowIso,
          })
        );
        tx.update(postDocRef, {
          likeCount: nextCount,
          updatedAt: nowIso,
        });
        return { isLiked: true, newCount: nextCount };
      }
    });

  try {
    let result: { isLiked: boolean; newCount: number };
    try {
      result = await runLikeTx();
    } catch (txErr: any) {
      const code = String(txErr?.code || "");
      if (code === "aborted" || code === "failed-precondition") {
        result = await runLikeTx();
      } else {
        throw txErr;
      }
    }

    LIKED_STATUS_CACHE.set(`${safeUid}:${safePostId}`, {
      value: result.isLiked,
      expiresAt: Date.now() + LIKED_CACHE_TTL_MS,
    });
    recordFirestoreRead(`community_posts/${safePostId}/likes`, 1);
    recordFirestoreWrite(`community_posts/${safePostId}/likes`, 1);
    recordFirestoreWrite("community_posts", 1);
    recordFirestoreSuccess();

    if (result.isLiked && postAuthorId && postAuthorId !== safeUid) {
      createInAppNotification({
        recipientId: postAuthorId,
        senderId: safeUid,
        senderName: userMeta.displayName || "Athlete",
        senderUsername: userMeta.username,
        senderPhotoUrl: safePhotoUrl,
        type: "like",
        postId: safePostId,
        postSnippet: postSnippet?.slice(0, 80),
      }).catch((e) => console.warn("[CommunityService] Notification failed:", e));
    }

    return result;
  } catch (err: any) {
    recordFirestoreError("community_posts", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

export async function checkUserLikedPost(postId: string, userId: string): Promise<boolean> {
  if (!db || isMockFirebase || !userId) return false;
  const safePostId = sanitizeId(postId);
  const safeUid = sanitizeId(userId);
  const cacheKey = `${safeUid}:${safePostId}`;
  const cached = LIKED_STATUS_CACHE.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  try {
    const snap = await getDoc(doc(db, "community_posts", safePostId, "likes", safeUid));
    const liked = snap.exists();
    LIKED_STATUS_CACHE.set(cacheKey, { value: liked, expiresAt: Date.now() + LIKED_CACHE_TTL_MS });
    return liked;
  } catch {
    return false;
  }
}

export async function batchCheckUserLikedPosts(posts: CommunityPost[], userId: string): Promise<Set<string>> {
  const likedSet = new Set<string>();
  if (!db || isMockFirebase || !userId || posts.length === 0) return likedSet;
  const safeUid = sanitizeId(userId);
  const toCheck: CommunityPost[] = [];
  const now = Date.now();

  for (const p of posts) {
    if (!p?.id || p.id.startsWith("cardio_") || p.id.startsWith("sample_")) continue;
    if (Array.isArray(p.likes) && p.likes.includes(userId)) {
      likedSet.add(p.id);
      LIKED_STATUS_CACHE.set(`${safeUid}:${sanitizeId(p.id)}`, { value: true, expiresAt: now + LIKED_CACHE_TTL_MS });
      continue;
    }
    const cached = LIKED_STATUS_CACHE.get(`${safeUid}:${sanitizeId(p.id)}`);
    if (cached && cached.expiresAt > now) {
      if (cached.value) likedSet.add(p.id);
      continue;
    }
    toCheck.push(p);
  }

  // Throttle concurrency to batches of 6 so scrolling never spikes Firestore connections
  const batchSize = 6;
  for (let i = 0; i < toCheck.length; i += batchSize) {
    const slice = toCheck.slice(i, i + batchSize);
    const results = await Promise.all(
      slice.map(async (p) => ({
        id: p.id,
        liked: await checkUserLikedPost(p.id, userId),
      }))
    );
    for (const r of results) {
      if (r.liked) likedSet.add(r.id);
    }
  }
  return likedSet;
}

// ============================================================================
// 4. Threaded Comments & Replies Subcollection
// ============================================================================

export async function fetchPostComments(postId: string): Promise<CommunityCommentItem[]> {
  const safePostId = sanitizeId(postId);
  if (!db || isMockFirebase) return [];

  try {
    const commentsRef = collection(db, "community_posts", safePostId, "comments");
    const q = query(commentsRef, orderBy("createdAt", "asc"), limit(100));
    const snap = await getDocs(q);
    recordFirestoreRead(`community_posts/${safePostId}/comments`, snap.size || 1);
    recordFirestoreSuccess();

    return snap.docs.map((d) => ({
      ...d.data(),
      id: d.id,
      postId: safePostId,
    })) as CommunityCommentItem[];
  } catch (err: any) {
    recordFirestoreError(`community_posts/${safePostId}/comments`, String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    return [];
  }
}

export async function addPostComment(params: {
  postId: string;
  userId: string;
  userMeta: { displayName: string; username?: string; photoURL?: string };
  content: string;
  parentId?: string;
  replyToDisplayName?: string;
  postAuthorId?: string;
  parentCommentAuthorId?: string;
}): Promise<CommunityCommentItem> {
  const safePostId = sanitizeId(params.postId);
  const safeUid = sanitizeId(params.userId);
  const commentId = sanitizeId(`cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const nowIso = new Date().toISOString();

  const safeCommentPhoto = sanitizeAvatarUrl(params.userMeta.photoURL);
  const commentItem: CommunityCommentItem = {
    id: commentId,
    postId: safePostId,
    userId: safeUid,
    userDisplayName: (params.userMeta.displayName || "Athlete").slice(0, 120),
    ...(params.userMeta.username ? { userUsername: params.userMeta.username.slice(0, 60) } : {}),
    ...(safeCommentPhoto ? { userPhotoUrl: safeCommentPhoto } : {}),
    content: params.content.trim().slice(0, 600),
    createdAt: nowIso,
    ...(params.parentId ? { parentId: params.parentId } : {}),
    ...(params.replyToDisplayName ? { replyToDisplayName: params.replyToDisplayName } : {}),
  };

  if (!db || isMockFirebase) {
    return commentItem;
  }

  try {
    const commentDocRef = doc(db, "community_posts", safePostId, "comments", commentId);
    const postDocRef = doc(db, "community_posts", safePostId);

    await setDoc(commentDocRef, stripUndefinedDeep(commentItem));
    await updateDoc(postDocRef, {
      commentCount: increment(1),
      updatedAt: nowIso,
    });

    recordFirestoreWrite(`community_posts/${safePostId}/comments`, 1);
    recordFirestoreWrite("community_posts", 1);
    recordFirestoreSuccess();

    // Trigger notification: notify parent author if reply, or post author if comment
    const notifyTargetUid = params.parentCommentAuthorId || params.postAuthorId;
    if (notifyTargetUid && notifyTargetUid !== safeUid) {
      createInAppNotification({
        recipientId: notifyTargetUid,
        senderId: safeUid,
        senderName: params.userMeta.displayName || "Athlete",
        senderUsername: params.userMeta.username,
        senderPhotoUrl: params.userMeta.photoURL,
        type: params.parentId ? "reply" : "comment",
        postId: safePostId,
        commentId,
        commentText: params.content.slice(0, 100),
      }).catch(() => {});
    }

    return commentItem;
  } catch (err: any) {
    recordFirestoreError(`community_posts/${safePostId}/comments`, String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

export async function deletePostComment(postId: string, commentId: string): Promise<void> {
  const safePostId = sanitizeId(postId);
  const safeCommentId = sanitizeId(commentId);
  if (!db || isMockFirebase) return;

  try {
    await deleteDoc(doc(db, "community_posts", safePostId, "comments", safeCommentId));
    await updateDoc(doc(db, "community_posts", safePostId), {
      commentCount: increment(-1),
      updatedAt: new Date().toISOString(),
    });
    recordFirestoreWrite(`community_posts/${safePostId}/comments`, 1);
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError(`community_posts/${safePostId}/comments`, String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

// ============================================================================
// 5. Follow / Unfollow System & Social Graph
// ============================================================================

export async function followCommunityUser(params: {
  currentUserId: string;
  currentUserMeta: { displayName: string; username?: string; photoURL?: string };
  targetUserId: string;
  targetUserMeta?: { displayName: string; username?: string; photoURL?: string };
}): Promise<void> {
  const safeCurrent = sanitizeId(params.currentUserId);
  const safeTarget = sanitizeId(params.targetUserId);
  if (!safeCurrent || !safeTarget || safeCurrent === safeTarget) return;

  const nowIso = new Date().toISOString();

  if (!db || isMockFirebase) {
    throw new Error("Cloud Firestore is unavailable. Cannot follow user.");
  }

  try {
    const followingDocRef = doc(db, "community_followers", safeCurrent, "following", safeTarget);
    const followersDocRef = doc(db, "community_followers", safeTarget, "followers", safeCurrent);
    const flatFollowRef = doc(db, "community_follows", `${safeCurrent}_${safeTarget}`);

    const payload = {
      followerId: safeCurrent,
      targetUserId: safeTarget,
      createdAt: nowIso,
    };

    await Promise.all([
      setDoc(followingDocRef, { ...payload, ...(params.targetUserMeta || {}) }),
      setDoc(followersDocRef, { ...payload, ...(params.currentUserMeta || {}) }),
      setDoc(flatFollowRef, payload),
    ]);

    // Update local cache ONLY after Firestore confirms writes
    if (typeof window !== "undefined") {
      try {
        const cached = window.localStorage.getItem(`${LOCAL_FOLLOWING_CACHE_KEY}${safeCurrent}`);
        const list: string[] = cached ? JSON.parse(cached) : [];
        if (!list.includes(safeTarget)) {
          window.localStorage.setItem(`${LOCAL_FOLLOWING_CACHE_KEY}${safeCurrent}`, JSON.stringify([...list, safeTarget]));
        }
      } catch {}
    }

    recordFirestoreWrite("community_followers", 2);
    recordFirestoreWrite("community_follows", 1);
    recordFirestoreSuccess();

    createInAppNotification({
      recipientId: safeTarget,
      senderId: safeCurrent,
      senderName: params.currentUserMeta.displayName || "Athlete",
      senderUsername: params.currentUserMeta.username,
      senderPhotoUrl: params.currentUserMeta.photoURL,
      type: "follow",
    }).catch(() => {});
  } catch (err: any) {
    recordFirestoreError("community_followers", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

export async function unfollowCommunityUser(currentUserId: string, targetUserId: string): Promise<void> {
  const safeCurrent = sanitizeId(currentUserId);
  const safeTarget = sanitizeId(targetUserId);
  if (!safeCurrent || !safeTarget) return;

  if (!db || isMockFirebase) {
    throw new Error("Cloud Firestore is unavailable. Cannot unfollow user.");
  }

  try {
    await Promise.all([
      deleteDoc(doc(db, "community_followers", safeCurrent, "following", safeTarget)),
      deleteDoc(doc(db, "community_followers", safeTarget, "followers", safeCurrent)),
      deleteDoc(doc(db, "community_follows", `${safeCurrent}_${safeTarget}`)),
    ]);

    if (typeof window !== "undefined") {
      try {
        const cached = window.localStorage.getItem(`${LOCAL_FOLLOWING_CACHE_KEY}${safeCurrent}`);
        if (cached) {
          const list: string[] = JSON.parse(cached);
          window.localStorage.setItem(`${LOCAL_FOLLOWING_CACHE_KEY}${safeCurrent}`, JSON.stringify(list.filter((id) => id !== safeTarget)));
        }
      } catch {}
    }

    recordFirestoreWrite("community_followers", 2);
    recordFirestoreWrite("community_follows", 1);
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError("community_followers", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

export async function fetchFollowingIds(userId: string): Promise<string[]> {
  const safeUid = sanitizeId(userId);
  if (!safeUid) return [];

  if (!db || isMockFirebase) {
    return [];
  }

  try {
    const snap = await getDocs(query(collection(db, "community_followers", safeUid, "following"), limit(300)));
    recordFirestoreRead(`community_followers/${safeUid}/following`, snap.size || 1);
    recordFirestoreSuccess();

    const ids = snap.docs.map((d) => d.id);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(`${LOCAL_FOLLOWING_CACHE_KEY}${safeUid}`, JSON.stringify(ids));
      } catch {}
    }
    return ids;
  } catch {
    // Only fall back to last-known cache when offline/network read fails
    if (typeof window !== "undefined") {
      const raw = window.localStorage.getItem(`${LOCAL_FOLLOWING_CACHE_KEY}${safeUid}`);
      if (raw) {
        try {
          return JSON.parse(raw);
        } catch {}
      }
    }
    return [];
  }
}

export async function checkIsFollowing(currentUserId: string, targetUserId: string): Promise<boolean> {
  const safeCurrent = sanitizeId(currentUserId);
  const safeTarget = sanitizeId(targetUserId);
  if (!safeCurrent || !safeTarget) return false;

  const list = await fetchFollowingIds(safeCurrent);
  return list.includes(safeTarget);
}

// ============================================================================
// 6. Community Profiles (Bio, Fitness Interests, Badges, Follower Counts)
// ============================================================================

export async function fetchCommunityProfile(targetUserId: string): Promise<CommunityUserProfile | null> {
  const safeUid = sanitizeId(targetUserId);
  if (!safeUid) return null;

  if (!db || isMockFirebase) {
    return {
      userId: safeUid,
      displayName: "Alex Fitness Athlete",
      bio: "Dedicated athlete crushing daily goals.",
      fitnessInterests: ["Strength", "Hypertrophy", "Cardio"],
      postsCount: 5,
      followersCount: 12,
      followingCount: 8,
    };
  }

  try {
    // 1. Check dedicated profile doc
    const profileSnap = await getDoc(doc(db, "community_profiles", safeUid));
    let baseProfile: Partial<CommunityUserProfile> = {};

    if (profileSnap.exists()) {
      baseProfile = profileSnap.data() as CommunityUserProfile;
    } else {
      // Fallback to users/{userId}
      const userSnap = await getDoc(doc(db, "users", safeUid));
      if (userSnap.exists()) {
        const u = userSnap.data();
        baseProfile = {
          userId: safeUid,
          displayName: u.displayName || u.username || "Athlete",
          username: u.username,
          photoURL: u.photoURL,
          bio: u.bio || "Crushing fitness goals daily at ALEXFITNESSHUB.",
          fitnessInterests: u.fitnessInterests || ["Strength", "Functional Fitness"],
          primaryGoal: u.fitnessGoals,
          joinedAt: u.createdAt,
        };
      }
    }

    // 2. Compute dynamic stats
    const [followersSnap, followingSnap, postsSnap] = await Promise.all([
      getDocs(query(collection(db, "community_followers", safeUid, "followers"), limit(500))).catch(() => null),
      getDocs(query(collection(db, "community_followers", safeUid, "following"), limit(500))).catch(() => null),
      getDocs(query(collection(db, "community_posts"), where("userId", "==", safeUid), limit(100))).catch(() => null),
    ]);

    return {
      userId: safeUid,
      displayName: baseProfile.displayName || "Athlete",
      username: baseProfile.username,
      photoURL: baseProfile.photoURL,
      bio: baseProfile.bio || "Crushing fitness goals daily at ALEXFITNESSHUB.",
      fitnessInterests: baseProfile.fitnessInterests || ["Strength", "Cardio"],
      primaryGoal: baseProfile.primaryGoal || "General Fitness",
      location: baseProfile.location,
      badge: baseProfile.badge || "Athlete",
      postsCount: postsSnap?.size || baseProfile.postsCount || 0,
      followersCount: followersSnap?.size || baseProfile.followersCount || 0,
      followingCount: followingSnap?.size || baseProfile.followingCount || 0,
      joinedAt: baseProfile.joinedAt,
      updatedAt: baseProfile.updatedAt,
    };
  } catch (err) {
    console.warn("[CommunityService] Profile fetch notice:", err);
    return null;
  }
}

export async function updateCommunityProfile(
  userId: string,
  data: Partial<CommunityUserProfile>
): Promise<void> {
  const safeUid = sanitizeId(userId);
  if (!safeUid || !db || isMockFirebase) return;

  const nowIso = new Date().toISOString();
  const updatePayload = {
    ...data,
    userId: safeUid,
    updatedAt: nowIso,
  };

  try {
    await setDoc(doc(db, "community_profiles", safeUid), stripUndefinedDeep(updatePayload), { merge: true });
    recordFirestoreWrite("community_profiles", 1);
    recordFirestoreSuccess();

    // Also sync bio and fitnessInterests to users/{userId}
    await updateDoc(doc(db, "users", safeUid), {
      ...(data.bio ? { bio: data.bio } : {}),
      ...(data.fitnessInterests ? { fitnessInterests: data.fitnessInterests } : {}),
      ...(data.location ? { location: data.location } : {}),
      updatedAt: nowIso,
    }).catch(() => {});
  } catch (err: any) {
    recordFirestoreError("community_profiles", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

async function incrementUserPostCount(userId: string): Promise<void> {
  const safeUid = sanitizeId(userId);
  if (!db || isMockFirebase || !safeUid) return;
  try {
    await setDoc(
      doc(db, "community_profiles", safeUid),
      { postsCount: increment(1), updatedAt: new Date().toISOString() },
      { merge: true }
    );
  } catch {}
}

// ============================================================================
// 7. In-App Real-Time Community Notifications
// ============================================================================

export async function createInAppNotification(params: {
  recipientId: string;
  senderId: string;
  senderName: string;
  senderUsername?: string;
  senderPhotoUrl?: string;
  type: "like" | "comment" | "reply" | "follow" | "repost" | "save" | "share" | "partner_ping" | "partner_ping_reply";
  postId?: string;
  postSnippet?: string;
  commentId?: string;
  commentText?: string;
}): Promise<void> {
  const safeRecipient = sanitizeId(params.recipientId);
  const safeSender = sanitizeId(params.senderId);
  if (!safeRecipient || !safeSender || safeRecipient === safeSender) return;

  const notifId = sanitizeId(`notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const nowIso = new Date().toISOString();

  const record: CommunityNotification = {
    id: notifId,
    recipientId: safeRecipient,
    senderId: safeSender,
    senderName: params.senderName || "Athlete",
    ...(params.senderUsername ? { senderUsername: params.senderUsername } : {}),
    ...(params.senderPhotoUrl ? { senderPhotoUrl: params.senderPhotoUrl } : {}),
    type: params.type,
    ...(params.postId ? { postId: params.postId } : {}),
    ...(params.postSnippet ? { postSnippet: params.postSnippet } : {}),
    ...(params.commentId ? { commentId: params.commentId } : {}),
    ...(params.commentText ? { commentText: params.commentText } : {}),
    read: false,
    createdAt: nowIso,
  };

  if (!db || isMockFirebase) return;

  try {
    await setDoc(doc(db, "community_notifications", notifId), stripUndefinedDeep(record));
    recordFirestoreWrite("community_notifications", 1);
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError("community_notifications", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
  }
}

export const PARTNER_PING_COOLDOWN_MS = 60 * 60 * 1000; // 1 hour per partner

export const PARTNER_PING_PRESETS = [
  "Time to train! Ready for today's check-in?",
  "Checking in — let's keep our streak alive today!",
  "Just finished my session. Your turn!",
] as const;

function getPartnerPingStorageKey(senderId: string, recipientId: string): string {
  return `afh_partner_ping_${sanitizeId(senderId)}_${sanitizeId(recipientId)}`;
}

export function getPartnerPingCooldownRemainingMs(
  senderId: string,
  recipientId: string,
  nowMs: number = Date.now()
): number {
  if (!senderId || !recipientId) return 0;
  try {
    const raw = localStorage.getItem(getPartnerPingStorageKey(senderId, recipientId));
    const lastMs = Number(raw || 0);
    if (!Number.isFinite(lastMs) || lastMs <= 0) return 0;
    return Math.max(0, lastMs + PARTNER_PING_COOLDOWN_MS - nowMs);
  } catch {
    return 0;
  }
}

export async function sendTrainingPartnerPing(params: {
  recipientId: string;
  senderId: string;
  senderName: string;
  senderUsername?: string;
  senderPhotoUrl?: string;
  message?: string;
  isReply?: boolean;
}): Promise<{ ok: true } | { ok: false; reason: "self" | "cooldown" | "invalid" | "offline"; waitMinutes?: number }> {
  const safeRecipient = sanitizeId(params.recipientId);
  const safeSender = sanitizeId(params.senderId);
  if (!safeRecipient || !safeSender) return { ok: false, reason: "invalid" };
  if (safeRecipient === safeSender) return { ok: false, reason: "self" };

  if (!params.isReply) {
    const remaining = getPartnerPingCooldownRemainingMs(safeSender, safeRecipient);
    if (remaining > 0) {
      return { ok: false, reason: "cooldown", waitMinutes: Math.max(1, Math.ceil(remaining / 60000)) };
    }
  }

  if (!db || isMockFirebase) {
    return { ok: false, reason: "offline" };
  }

  const pingText = (params.message || PARTNER_PING_PRESETS[0]).trim().slice(0, 140);
  const notifId = sanitizeId(`ping_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const record: CommunityNotification = {
    id: notifId,
    recipientId: safeRecipient,
    senderId: safeSender,
    senderName: params.senderName || "Athlete",
    ...(params.senderUsername ? { senderUsername: params.senderUsername } : {}),
    ...(params.senderPhotoUrl ? { senderPhotoUrl: params.senderPhotoUrl } : {}),
    type: params.isReply ? "partner_ping_reply" : "partner_ping",
    commentText: pingText,
    read: false,
    createdAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(db, "community_notifications", notifId), stripUndefinedDeep(record));
    recordFirestoreWrite("community_notifications", 1);
    recordFirestoreSuccess();
    try {
      if (!params.isReply) {
        localStorage.setItem(getPartnerPingStorageKey(safeSender, safeRecipient), String(Date.now()));
      }
    } catch {
      // Ignore storage quota errors
    }
    return { ok: true };
  } catch (err: any) {
    recordFirestoreError(
      "community_notifications",
      String(err?.code || "unknown"),
      String(err?.message || err),
      isQuotaErrorObject(err)
    );
    return { ok: false, reason: "offline" };
  }
}

export async function fetchUserNotifications(userId: string): Promise<CommunityNotification[]> {
  const safeUid = sanitizeId(userId);
  if (!safeUid || !db || isMockFirebase) return [];

  try {
    const notifsRef = collection(db, "community_notifications");
    const q = query(
      notifsRef,
      where("recipientId", "==", safeUid),
      orderBy("createdAt", "desc"),
      limit(50)
    );
    const snap = await getDocs(q);
    recordFirestoreRead("community_notifications", snap.size || 1);
    recordFirestoreSuccess();

    return snap.docs.map((d) => d.data() as CommunityNotification);
  } catch (err: any) {
    // If index is building or composite query fails, fallback without orderBy
    try {
      const fallbackQ = query(
        collection(db, "community_notifications"),
        where("recipientId", "==", safeUid),
        limit(50)
      );
      const snap = await getDocs(fallbackQ);
      const items = snap.docs.map((d) => d.data() as CommunityNotification);
      return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch {
      return [];
    }
  }
}

export async function markNotificationAsRead(notificationId: string): Promise<void> {
  const safeId = sanitizeId(notificationId);
  if (!db || isMockFirebase || !safeId) return;
  try {
    await updateDoc(doc(db, "community_notifications", safeId), { read: true });
    recordFirestoreWrite("community_notifications", 1);
    recordFirestoreSuccess();
  } catch {}
}

export async function markAllNotificationsAsRead(notifications: CommunityNotification[]): Promise<void> {
  if (!db || isMockFirebase || notifications.length === 0) return;
  try {
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(unread.map((n) => updateDoc(doc(db, "community_notifications", n.id), { read: true })));
  } catch {}
}

// ============================================================================
// 8. Bookmarks & Stories Strip Helpers
// ============================================================================

export async function fetchUserBookmarkedPostIds(userId: string): Promise<string[]> {
  const safeUid = sanitizeId(userId);
  if (!safeUid) return [];

  const cacheKey = `${LOCAL_BOOKMARKS_CACHE_KEY}${safeUid}`;
  let cachedIds: string[] = [];
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(cacheKey);
      if (raw) cachedIds = JSON.parse(raw);
    } catch {}
  }

  if (!db || isMockFirebase) {
    return Array.isArray(cachedIds) ? cachedIds : [];
  }

  try {
    const snap = await getDocs(query(collection(db, "users", safeUid, "bookmarks"), limit(200)));
    recordFirestoreRead(`users/${safeUid}/bookmarks`, snap.size || 1);
    recordFirestoreSuccess();
    const ids = snap.docs.map((d) => d.id);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(cacheKey, JSON.stringify(ids));
      } catch {}
    }
    return ids;
  } catch {
    return Array.isArray(cachedIds) ? cachedIds : [];
  }
}

export async function togglePostBookmark(
  postId: string,
  userId: string,
  currentlyBookmarked: boolean,
  meta?: {
    senderName?: string;
    senderUsername?: string;
    senderPhotoUrl?: string;
    postAuthorId?: string;
    postSnippet?: string;
  }
): Promise<boolean> {
  const safePostId = sanitizeId(postId);
  const safeUid = sanitizeId(userId);
  if (!safePostId || !safeUid) return currentlyBookmarked;

  const cacheKey = `${LOCAL_BOOKMARKS_CACHE_KEY}${safeUid}`;
  const nextState = !currentlyBookmarked;

  if (!db || isMockFirebase) {
    throw new Error("Cloud Firestore is unavailable. Cannot save bookmark.");
  }

  const bookmarkRef = doc(db, "users", safeUid, "bookmarks", safePostId);
  try {
    if (nextState) {
      await setDoc(bookmarkRef, {
        userId: safeUid,
        postId: safePostId,
        createdAt: new Date().toISOString(),
      });
      if (meta?.postAuthorId && meta.postAuthorId !== safeUid) {
        createInAppNotification({
          recipientId: meta.postAuthorId,
          senderId: safeUid,
          senderName: meta.senderName || "Athlete",
          senderUsername: meta.senderUsername,
          senderPhotoUrl: meta.senderPhotoUrl,
          type: "save",
          postId: safePostId,
          postSnippet: meta.postSnippet?.slice(0, 80),
        }).catch(() => {});
      }
    } else {
      await deleteDoc(bookmarkRef);
    }

    // Update local cache ONLY after Firestore confirms write
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(cacheKey);
        const list: string[] = raw ? JSON.parse(raw) : [];
        const next = nextState
          ? Array.from(new Set([safePostId, ...list]))
          : list.filter((id) => id !== safePostId);
        window.localStorage.setItem(cacheKey, JSON.stringify(next));
      } catch {}
    }

    recordFirestoreWrite(`users/${safeUid}/bookmarks`, 1);
    recordFirestoreSuccess();
    return nextState;
  } catch (err: any) {
    recordFirestoreError(`users/${safeUid}/bookmarks`, String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

/**
 * Fetches posts authored by a specific user (for TikTok-style 3-column profile grids).
 * Includes public cardio activities shared by that user, sorted newest first.
 */
export async function fetchUserPosts(targetUserId: string, maxPosts = 60): Promise<CommunityPost[]> {
  const safeUid = sanitizeId(targetUserId);
  if (!safeUid) return [];

  const localFallback = (): CommunityPost[] => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(LOCAL_POSTS_CACHE_KEY);
      if (!raw) return [];
      const list = JSON.parse(raw) as CommunityPost[];
      return Array.isArray(list)
        ? list
            .filter((p) => p && p.userId === safeUid && p.status !== "hidden")
            .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
            .slice(0, maxPosts)
        : [];
    } catch {
      return [];
    }
  };

  if (!db || isMockFirebase) return localFallback();

  try {
    const snap = await getDocs(
      query(collection(db, "community_posts"), where("userId", "==", safeUid), limit(maxPosts))
    );
    recordFirestoreRead("community_posts", snap.size || 1);
    recordFirestoreSuccess();
    const posts = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityPost, "id">) } as CommunityPost))
      .filter((p) => p.status !== "hidden");

    // Also include public cardio activities by this user so profile grids stay rich
    try {
      const cardioActs = await loadPublicCardioFeed(30);
      const existingCardioIds = new Set(posts.map((p) => p.cardioMeta?.activityId).filter(Boolean));
      for (const act of cardioActs) {
        if (act.userId !== safeUid || existingCardioIds.has(act.id)) continue;
        const activityLabel = String(act.activityType || "Cardio").replace(/_/g, " ");
        const actPhotos = Array.isArray(act.photos) ? act.photos.filter(Boolean) : [];
        posts.push({
          id: `cardio_${act.id}`,
          userId: act.userId,
          userDisplayName: act.userDisplayName || "Athlete",
          userPhotoUrl: act.userPhotoUrl,
          userEmail: "",
          content: act.description || act.title || `Completed a ${Number(act.distanceKm || 0).toFixed(2)} km ${activityLabel} session!`,
          category: "Cardio" as CommunityCategory,
          mediaType: actPhotos.length > 0 ? "image" : "none",
          imageUrl: actPhotos[0],
          mediaUrls: actPhotos.length > 0 ? actPhotos : undefined,
          cardioMeta: {
            activityId: act.id,
            activityType: activityLabel,
            distanceKm: Number(act.distanceKm || 0),
            movingTimeSec: Number(act.movingTimeSec || 0),
            caloriesBurned: Number(act.caloriesBurned || 0),
            avgPaceSecPerKm: act.avgPaceSecPerKm,
            ...(act.startTime ? { startTime: act.startTime } : {}),
            ...(act.endTime ? { endTime: act.endTime } : {}),
            ...(act.userTimeZone ? { userTimeZone: act.userTimeZone } : {}),
            ...(act.localStartTimeLabel ? { localStartTimeLabel: act.localStartTimeLabel } : {}),
            ...(act.localEndTimeLabel ? { localEndTimeLabel: act.localEndTimeLabel } : {}),
          },
          likeCount: act.kudosCount || 0,
          commentCount: act.commentCount || 0,
          sharesCount: 0,
          likes: [],
          comments: [],
          visibility: "public",
          status: "active",
          createdAt: act.date || act.createdAt || new Date().toISOString(),
        });
      }
    } catch {
      // Non-fatal
    }

    return posts
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
      .slice(0, maxPosts);
  } catch (err) {
    console.warn("[CommunityService] fetchUserPosts fallback:", err);
    return localFallback();
  }
}

export function groupPostsIntoStories(
  posts: CommunityPost[],
  currentUserId?: string,
  maxGroups = 12
): CommunityStoryGroup[] {
  const blockedSet = new Set(loadLocalBlockedUsers(currentUserId).map((b) => sanitizeId(b.blockedUserId)));
  const cutoffMs = Date.now() - 72 * 60 * 60 * 1000;
  const groups = new Map<string, CommunityStoryGroup>();

  for (const post of posts) {
    if (!post || !post.userId || post.status === "hidden") continue;
    if (blockedSet.has(sanitizeId(post.userId))) continue;
    const createdMs = new Date(post.createdAt || "").getTime();
    if (Number.isFinite(createdMs) && groups.size >= 4 && createdMs < cutoffMs) continue;

    const existing = groups.get(post.userId);
    if (!existing) {
      groups.set(post.userId, {
        userId: post.userId,
        displayName: post.userDisplayName || post.userUsername || "Athlete",
        username: post.userUsername,
        photoUrl: post.userPhotoUrl,
        authorVerified: post.authorVerified,
        latestAt: post.createdAt,
        posts: [post],
      });
    } else if (existing.posts.length < 5) {
      existing.posts.push(post);
    }
    if (groups.size >= maxGroups) break;
  }

  return Array.from(groups.values());
}
