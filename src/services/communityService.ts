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
  setDoc,
  updateDoc,
  where,
  startAfter,
  type DocumentSnapshot,
} from "firebase/firestore";
import { getDownloadURL, ref, uploadBytesResumable } from "firebase/storage";
import { db, storage, isMockFirebase, isQuotaErrorObject } from "../lib/firebase";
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

function sanitizeId(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 100);
}

const LOCAL_POSTS_CACHE_KEY = "afh_community_posts_cache_v2";
const LOCAL_FOLLOWING_CACHE_KEY = "afh_community_following_v2_";
const LOCAL_NOTIFS_CACHE_KEY = "afh_community_notifications_v2_";

// ============================================================================
// 1. Storage Media Upload Service
// ============================================================================

export async function uploadCommunityMedia(
  fileOrBlob: File | Blob,
  userId: string,
  postId: string,
  mediaType: "image" | "video" | "audio",
  onProgress?: (percentage: number, status: string) => void
): Promise<string> {
  const safeUid = sanitizeId(userId || "guest");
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

  // Derive file extension & MIME type
  let ext = mediaType === "audio" ? "webm" : mediaType === "video" ? "mp4" : "jpg";
  let mimeType = fileOrBlob.type || (mediaType === "audio" ? "audio/webm" : mediaType === "video" ? "video/mp4" : "image/jpeg");

  if (fileOrBlob instanceof File && fileOrBlob.name?.includes(".")) {
    ext = fileOrBlob.name.split(".").pop()?.toLowerCase() || ext;
  } else if (mimeType.includes("wav")) ext = "wav";
  else if (mimeType.includes("mp4") || mimeType.includes("m4a")) ext = mediaType === "audio" ? "m4a" : "mp4";
  else if (mimeType.includes("png")) ext = "png";
  else if (mimeType.includes("webp")) ext = "webp";
  else if (mimeType.includes("gif")) ext = "gif";

  const fileName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const storagePath = `community_media/${safeUid}/${safePostId}/${mediaType}s/${fileName}`;

  if (!storage) {
    throw new Error("Cloud Storage service is not initialized.");
  }

  onProgress?.(5, `Preparing ${mediaType} upload...`);
  const storageRef = ref(storage, storagePath);
  const uploadTask = uploadBytesResumable(storageRef, fileOrBlob, {
    contentType: mimeType,
    cacheControl: "public,max-age=31536000",
  });

  return new Promise((resolve, reject) => {
    uploadTask.on(
      "state_changed",
      (snapshot) => {
        const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
        onProgress?.(pct, `Uploading ${mediaType} (${pct}%)...`);
      },
      (error) => {
        console.error(`[CommunityMedia] Storage upload failed for ${storagePath}:`, error);
        reject(error);
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
          onProgress?.(100, "Upload complete!");
          resolve(downloadUrl);
        } catch (urlErr) {
          reject(urlErr);
        }
      }
    );
  });
}

// ============================================================================
// 2. Feed Queries & Post Management
// ============================================================================

export async function fetchCommunityFeed(params: {
  feedType: "discover" | "following";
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
  const limitNum = params.limitCount || 20;
  const blockedList = loadLocalBlockedUsers(params.currentUserId);
  const blockedSet = new Set(blockedList.map((b) => sanitizeId(b.blockedUserId)));

  // If mock mode or no db, return cached or seed posts
  if (!db || isMockFirebase) {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(LOCAL_POSTS_CACHE_KEY) : null;
    let list: CommunityPost[] = raw ? JSON.parse(raw) : [];
    if (params.category && params.category !== "All") {
      list = list.filter((p) => p.category === params.category);
    }
    if (params.searchQuery) {
      const q = params.searchQuery.toLowerCase();
      list = list.filter((p) =>
        p.content.toLowerCase().includes(q) ||
        p.userDisplayName.toLowerCase().includes(q) ||
        (p.userUsername && p.userUsername.toLowerCase().includes(q))
      );
    }
    return { posts: list.slice(0, limitNum), lastVisibleDoc: null, hasMore: false };
  }

  try {
    // If Following feed is requested, retrieve following list
    let followingIds: string[] = [];
    if (params.feedType === "following" && params.currentUserId) {
      followingIds = await fetchFollowingIds(params.currentUserId);
      if (followingIds.length === 0) {
        return { posts: [], lastVisibleDoc: null, hasMore: false };
      }
    }

    const postsRef = collection(db, "community_posts");
    let q = query(postsRef, orderBy("createdAt", "desc"), limit(limitNum + 5));

    if (params.startAfterDoc) {
      q = query(postsRef, orderBy("createdAt", "desc"), startAfter(params.startAfterDoc), limit(limitNum + 5));
    }

    const snap = await getDocs(q);
    recordFirestoreRead("community_posts", snap.size || 1);
    recordFirestoreSuccess();

    let fetchedPosts: CommunityPost[] = [];
    let lastDoc: DocumentSnapshot | null = null;

    snap.docs.forEach((docSnap) => {
      const data = docSnap.data() as CommunityPost;
      const post: CommunityPost = {
        ...data,
        id: docSnap.id,
        likeCount: typeof data.likeCount === "number" ? data.likeCount : (data.likes?.length || 0),
        commentCount: typeof data.commentCount === "number" ? data.commentCount : (data.comments?.length || 0),
        likes: Array.isArray(data.likes) ? data.likes : [],
        comments: Array.isArray(data.comments) ? data.comments : [],
      };

      // Filter blocked users and moderation hidden posts
      if (blockedSet.has(sanitizeId(post.userId))) return;
      if (post.status === "hidden") return;

      // Filter following feed
      if (params.feedType === "following" && !followingIds.includes(post.userId)) {
        return;
      }

      // Filter category
      if (params.category && params.category !== "All" && post.category !== params.category) {
        return;
      }

      // Filter search
      if (params.searchQuery) {
        const sq = params.searchQuery.toLowerCase();
        const matchesContent = post.content.toLowerCase().includes(sq);
        const matchesAuthor = post.userDisplayName.toLowerCase().includes(sq) || (post.userUsername && post.userUsername.toLowerCase().includes(sq));
        const matchesCategory = post.category.toLowerCase().includes(sq);
        if (!matchesContent && !matchesAuthor && !matchesCategory) return;
      }

      fetchedPosts.push(post);
      lastDoc = docSnap;
    });

    const hasMore = fetchedPosts.length >= limitNum;
    const finalPosts = fetchedPosts.slice(0, limitNum);

    // Cache locally for offline access
    if (params.feedType === "discover" && !params.startAfterDoc && typeof window !== "undefined") {
      try {
        window.localStorage.setItem(LOCAL_POSTS_CACHE_KEY, JSON.stringify(finalPosts));
      } catch {}
    }

    return { posts: finalPosts, lastVisibleDoc: lastDoc, hasMore };
  } catch (err: any) {
    recordFirestoreError("community_posts", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    console.error("[CommunityService] Failed to fetch feed:", err);
    throw err;
  }
}

export async function createCommunityPost(
  newPost: Omit<CommunityPost, "id" | "createdAt" | "status" | "likeCount" | "commentCount">
): Promise<CommunityPost> {
  const safePostId = sanitizeId(`post_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const nowIso = new Date().toISOString();

  const fullPost: CommunityPost = {
    ...newPost,
    id: safePostId,
    likeCount: 0,
    commentCount: 0,
    sharesCount: 0,
    likes: [],
    comments: [],
    reports: [],
    status: "active",
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  if (!db || isMockFirebase) {
    // Store in local storage
    if (typeof window !== "undefined") {
      const raw = window.localStorage.getItem(LOCAL_POSTS_CACHE_KEY);
      const list: CommunityPost[] = raw ? JSON.parse(raw) : [];
      window.localStorage.setItem(LOCAL_POSTS_CACHE_KEY, JSON.stringify([fullPost, ...list]));
    }
    return fullPost;
  }

  try {
    await setDoc(doc(db, "community_posts", safePostId), fullPost);
    recordFirestoreWrite("community_posts", 1);
    recordFirestoreSuccess();

    // Trigger community profile post counter update asynchronously
    incrementUserPostCount(newPost.userId).catch(() => {});

    return fullPost;
  } catch (err: any) {
    recordFirestoreError("community_posts", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

export async function deleteCommunityPost(postId: string, userId: string, isAdmin = false): Promise<void> {
  const safePostId = sanitizeId(postId);
  if (!db || isMockFirebase) {
    if (typeof window !== "undefined") {
      const raw = window.localStorage.getItem(LOCAL_POSTS_CACHE_KEY);
      if (raw) {
        const list: CommunityPost[] = JSON.parse(raw);
        window.localStorage.setItem(LOCAL_POSTS_CACHE_KEY, JSON.stringify(list.filter((p) => p.id !== safePostId)));
      }
    }
    return;
  }

  try {
    await deleteDoc(doc(db, "community_posts", safePostId));
    recordFirestoreWrite("community_posts", 1);
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError("community_posts", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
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
    return { isLiked: true, newCount: 1 };
  }

  const likeDocRef = doc(db, "community_posts", safePostId, "likes", safeUid);
  const postDocRef = doc(db, "community_posts", safePostId);

  try {
    const likeSnap = await getDoc(likeDocRef);
    recordFirestoreRead(`community_posts/${safePostId}/likes`, 1);

    if (likeSnap.exists()) {
      // Unlike: Delete like doc and decrement likeCount
      await deleteDoc(likeDocRef);
      await updateDoc(postDocRef, {
        likeCount: increment(-1),
        updatedAt: new Date().toISOString(),
      });
      recordFirestoreWrite(`community_posts/${safePostId}/likes`, 1);
      recordFirestoreWrite("community_posts", 1);
      recordFirestoreSuccess();
      return { isLiked: false, newCount: -1 };
    } else {
      // Like: Create like doc and increment likeCount
      await setDoc(likeDocRef, {
        userId: safeUid,
        userDisplayName: userMeta.displayName || "Athlete",
        ...(userMeta.username ? { userUsername: userMeta.username } : {}),
        ...(userMeta.photoURL ? { userPhotoUrl: userMeta.photoURL } : {}),
        createdAt: new Date().toISOString(),
      });
      await updateDoc(postDocRef, {
        likeCount: increment(1),
        updatedAt: new Date().toISOString(),
      });
      recordFirestoreWrite(`community_posts/${safePostId}/likes`, 1);
      recordFirestoreWrite("community_posts", 1);
      recordFirestoreSuccess();

      // Dispatch notification if not self-like
      if (postAuthorId && postAuthorId !== safeUid) {
        createInAppNotification({
          recipientId: postAuthorId,
          senderId: safeUid,
          senderName: userMeta.displayName || "Athlete",
          senderUsername: userMeta.username,
          senderPhotoUrl: userMeta.photoURL,
          type: "like",
          postId: safePostId,
          postSnippet: postSnippet?.slice(0, 80),
        }).catch((e) => console.warn("[CommunityService] Notification failed:", e));
      }

      return { isLiked: true, newCount: 1 };
    }
  } catch (err: any) {
    recordFirestoreError("community_posts", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
    throw err;
  }
}

export async function checkUserLikedPost(postId: string, userId: string): Promise<boolean> {
  if (!db || isMockFirebase || !userId) return false;
  const safePostId = sanitizeId(postId);
  const safeUid = sanitizeId(userId);
  try {
    const snap = await getDoc(doc(db, "community_posts", safePostId, "likes", safeUid));
    return snap.exists();
  } catch {
    return false;
  }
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

  const commentItem: CommunityCommentItem = {
    id: commentId,
    postId: safePostId,
    userId: safeUid,
    userDisplayName: params.userMeta.displayName || "Athlete",
    ...(params.userMeta.username ? { userUsername: params.userMeta.username } : {}),
    ...(params.userMeta.photoURL ? { userPhotoUrl: params.userMeta.photoURL } : {}),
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

    await setDoc(commentDocRef, commentItem);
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

  // Update local cache
  if (typeof window !== "undefined") {
    try {
      const cached = window.localStorage.getItem(`${LOCAL_FOLLOWING_CACHE_KEY}${safeCurrent}`);
      const list: string[] = cached ? JSON.parse(cached) : [];
      if (!list.includes(safeTarget)) {
        window.localStorage.setItem(`${LOCAL_FOLLOWING_CACHE_KEY}${safeCurrent}`, JSON.stringify([...list, safeTarget]));
      }
    } catch {}
  }

  if (!db || isMockFirebase) return;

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

    recordFirestoreWrite("community_followers", 2);
    recordFirestoreWrite("community_follows", 1);
    recordFirestoreSuccess();

    // Send follow notification to target user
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

  if (typeof window !== "undefined") {
    try {
      const cached = window.localStorage.getItem(`${LOCAL_FOLLOWING_CACHE_KEY}${safeCurrent}`);
      if (cached) {
        const list: string[] = JSON.parse(cached);
        window.localStorage.setItem(`${LOCAL_FOLLOWING_CACHE_KEY}${safeCurrent}`, JSON.stringify(list.filter((id) => id !== safeTarget)));
      }
    } catch {}
  }

  if (!db || isMockFirebase) return;

  try {
    await Promise.all([
      deleteDoc(doc(db, "community_followers", safeCurrent, "following", safeTarget)),
      deleteDoc(doc(db, "community_followers", safeTarget, "followers", safeCurrent)),
      deleteDoc(doc(db, "community_follows", `${safeCurrent}_${safeTarget}`)),
    ]);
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

  // Check local cache
  if (typeof window !== "undefined") {
    const raw = window.localStorage.getItem(`${LOCAL_FOLLOWING_CACHE_KEY}${safeUid}`);
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch {}
    }
  }

  if (!db || isMockFirebase) return [];

  try {
    const snap = await getDocs(query(collection(db, "community_followers", safeUid, "following"), limit(300)));
    recordFirestoreRead(`community_followers/${safeUid}/following`, snap.size || 1);
    recordFirestoreSuccess();

    const ids = snap.docs.map((d) => d.id);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(`${LOCAL_FOLLOWING_CACHE_KEY}${safeUid}`, JSON.stringify(ids));
    }
    return ids;
  } catch {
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
    await setDoc(doc(db, "community_profiles", safeUid), updatePayload, { merge: true });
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
  type: "like" | "comment" | "reply" | "follow";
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
    await setDoc(doc(db, "community_notifications", notifId), record);
    recordFirestoreWrite("community_notifications", 1);
    recordFirestoreSuccess();
  } catch (err: any) {
    recordFirestoreError("community_notifications", String(err?.code || "unknown"), String(err?.message || err), isQuotaErrorObject(err));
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
