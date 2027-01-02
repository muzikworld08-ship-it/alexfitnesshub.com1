import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  CheckCircle2,
  Compass,
  ImagePlus,
  Loader2,
  Mic,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  Video as VideoIcon,
  X,
} from "lucide-react";
import type { DocumentSnapshot } from "firebase/firestore";
import { useApp, isEmailAdmin } from "../../context/AppContext";
import {
  addPostComment,
  batchCheckUserLikedPosts,
  deleteCommunityPost,
  deletePostComment,
  fetchCommunityFeed,
  fetchCommunityProfile,
  fetchFollowingIds,
  fetchPostComments,
  fetchUserBookmarkedPostIds,
  followCommunityUser,
  groupPostsIntoStories,
  incrementPostShareCount,
  loadCachedCommunityFeed,
  repostCommunityPost,
  togglePostBookmark,
  togglePostLike,
  unfollowCommunityUser,
} from "../../services/communityService";
import {
  addCardioComment,
  deleteCardioComment,
  loadCardioComments,
  loadUserKudoedActivityIds,
  toggleCardioKudo,
} from "../../services/cardioService";
import { hasPaidAccess, redirectToUpgradePricing } from "../../utils/accessControl";
import PremiumPaywall from "../PremiumPaywall";
import {
  blockCommunityUser,
  ReportReason,
  submitCommunityReport,
} from "../../services/communityModerationService";
import { GymPageBackdrop } from "../GymBackgroundStage";
import SocialStoriesBar from "./SocialStoriesBar";
import SocialPostCard, { ImageLightboxModal } from "./SocialPostCard";
import SocialCommentsModal from "./SocialCommentsModal";
import UserSocialProfileModal from "./UserSocialProfileModal";
import SocialVideoReelsModal, { getPrimaryVideoFromPost } from "./SocialVideoReelsModal";
import {
  COMMUNITY_CATEGORIES,
  OPEN_POST_COMPOSER_EVENT,
  POST_CREATED_EVENT,
  POST_UPDATED_EVENT,
} from "./SocialPostComposerModal";
import { isSamplePost } from "../../utils/socialPostStats";
import type {
  CommunityCommentItem,
  CommunityPost,
  CommunityUserProfile,
} from "../../types";

interface SocialFeedViewProps {
  setView: (view: string) => void;
}

type FeedTab = "discover" | "following" | "bookmarks";

export function SocialFeedView({ setView }: SocialFeedViewProps) {
  const { user, customChallenges } = useApp();
  const isAdmin = Boolean(user?.role === "admin" || (user?.email && isEmailAdmin(user.email)));
  const isPaidMember = hasPaidAccess(user);

  const [feedTab, setFeedTab] = useState<FeedTab>("discover");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearchBar, setShowSearchBar] = useState(false);

  const [posts, setPosts] = useState<CommunityPost[]>(() =>
    hasPaidAccess(user) ? loadCachedCommunityFeed(15).filter((p) => !isSamplePost(p)) : []
  );
  const [loadingFeed, setLoadingFeed] = useState(() =>
    hasPaidAccess(user) ? loadCachedCommunityFeed(15).filter((p) => !isSamplePost(p)).length === 0 : false
  );
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const lastVisibleDocRef = useRef<DocumentSnapshot | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);

  // Interactive User State
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());
  const [bookmarkedPostIds, setBookmarkedPostIds] = useState<Set<string>>(new Set());
  const [pendingLikeIds, setPendingLikeIds] = useState<Set<string>>(new Set());

  // Modals State
  const [activeCommentPost, setActiveCommentPost] = useState<CommunityPost | null>(null);
  const [commentsList, setCommentsList] = useState<CommunityCommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [submittingComment, setSubmittingComment] = useState(false);

  const [reportingPost, setReportingPost] = useState<CommunityPost | null>(null);
  const [reportReason, setReportReason] = useState<ReportReason>("inappropriate");
  const [reportNote, setReportNote] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);

  const [confirmDeletePost, setConfirmDeletePost] = useState<CommunityPost | null>(null);
  const [deletingPost, setDeletingPost] = useState(false);

  const [viewingProfileUid, setViewingProfileUid] = useState<string | null>(null);
  const [profileData, setProfileData] = useState<CommunityUserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  const [lightboxState, setLightboxState] = useState<{ images: string[]; index: number } | null>(null);
  const [reelsOpen, setReelsOpen] = useState(false);
  const [reelsInitialPostId, setReelsInitialPostId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: "success" | "error" | "info" } | null>(null);

  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((text: string, tone: "success" | "error" | "info" = "info") => {
    setToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const loadFeed = useCallback(
    async (opts?: { append?: boolean; silent?: boolean }) => {
      const append = Boolean(opts?.append);
      const silent = Boolean(opts?.silent);
      if (append) {
        setLoadingMore(true);
      } else if (silent) {
        setRefreshing(true);
      } else {
        setLoadingFeed((prev) => prev || posts.length === 0);
      }
      setFeedError(null);

      try {
        const res = await fetchCommunityFeed({
          feedType: feedTab,
          currentUserId: user?.uid,
          category: selectedCategory,
          searchQuery: searchQuery.trim(),
          limitCount: 15,
          startAfterDoc: append ? lastVisibleDocRef.current : null,
        });

        lastVisibleDocRef.current = res.lastVisibleDoc;
        setHasMore(res.hasMore);

        const realPosts = res.posts.filter((p) => !isSamplePost(p));
        if (append) {
          setPosts((prev) => {
            const existing = new Set(prev.map((p) => p.id));
            return [...prev, ...realPosts.filter((p) => !existing.has(p.id))];
          });
        } else {
          setPosts(realPosts);
        }

        if (user?.uid && res.posts.length > 0) {
          const hasCardioPosts = res.posts.some((p) => p.id.startsWith("cardio_") || Boolean(p.cardioMeta?.activityId));
          const [batchLiked, kudoedIds] = await Promise.all([
            batchCheckUserLikedPosts(res.posts, user.uid),
            hasCardioPosts ? loadUserKudoedActivityIds(user.uid) : Promise.resolve(new Set<string>()),
          ]);
          setLikedPostIds((prev) => {
            const next = append ? new Set(prev) : new Set<string>();
            for (const id of batchLiked) next.add(id);
            for (const actId of kudoedIds) {
              if (actId) next.add(`cardio_${actId}`);
            }
            return next;
          });
        } else if (!append) {
          setLikedPostIds(new Set());
        }
      } catch (err: any) {
        setFeedError(err?.message || "Could not load the community feed right now.");
      } finally {
        setLoadingFeed(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [feedTab, user?.uid, selectedCategory, searchQuery]
  );

  // Initial load + filter/tab changes (paid/admin only)
  useEffect(() => {
    if (!isPaidMember) {
      setLoadingFeed(false);
      return;
    }
    lastVisibleDocRef.current = null;
    void loadFeed({ append: false, silent: posts.length > 0 && feedTab === "discover" && selectedCategory === "All" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedTab, selectedCategory, user?.uid, isPaidMember]);

  // Load bookmarks + following graph
  useEffect(() => {
    if (!user?.uid) {
      setFollowingIds([]);
      setBookmarkedPostIds(new Set());
      return;
    }
    let active = true;
    void fetchFollowingIds(user.uid).then((ids) => {
      if (active) setFollowingIds(ids);
    });
    void fetchUserBookmarkedPostIds(user.uid).then((ids) => {
      if (active) setBookmarkedPostIds(new Set(ids));
    });
    return () => {
      active = false;
    };
  }, [user?.uid]);

  // Listen to global composer post-created / post-updated events & pull-to-refresh
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem("afh_open_create_post_from_workout")) {
        window.dispatchEvent(
          new CustomEvent(OPEN_POST_COMPOSER_EVENT, { detail: { initialMode: "photo" } })
        );
      }
    } catch {}

    const onPostCreated = (e: Event) => {
      const detail = (e as CustomEvent<any>).detail;
      const post: CommunityPost | undefined = detail?.post || (detail?.id ? detail : undefined);
      if (post) {
        setPosts((prev) => [
          post,
          ...prev.filter((p) => p.id !== post.id && !isSamplePost(p)),
        ]);
        notify("Post shared to the ALEXFITNESSHUB feed!", "success");
      }
    };
    const onPostUpdated = (e: Event) => {
      const detail = (e as CustomEvent<any>).detail;
      const post: CommunityPost | undefined = detail?.post || (detail?.id ? detail : undefined);
      if (post) {
        setPosts((prev) => prev.map((p) => (p.id === post.id ? post : p)));
        notify("Post updated.", "success");
      }
    };
    const onPullRefresh = () => {
      lastVisibleDocRef.current = null;
      void loadFeed({ append: false, silent: true });
    };

    window.addEventListener(POST_CREATED_EVENT, onPostCreated);
    window.addEventListener(POST_UPDATED_EVENT, onPostUpdated);
    window.addEventListener("afh:pull-refresh", onPullRefresh);
    return () => {
      window.removeEventListener(POST_CREATED_EVENT, onPostCreated);
      window.removeEventListener(POST_UPDATED_EVENT, onPostUpdated);
      window.removeEventListener("afh:pull-refresh", onPullRefresh);
    };
  }, [loadFeed, notify]);

  // Infinite scroll sentinel
  useEffect(() => {
    const el = loadMoreSentinelRef.current;
    if (!el || !hasMore || loadingMore || loadingFeed) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadFeed({ append: true });
        }
      },
      { rootMargin: "220px 0px" }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loadingMore, loadingFeed, loadFeed]);

  const stories = useMemo(() => groupPostsIntoStories(posts, user?.uid, 12), [posts, user?.uid]);
  const videoPostsCount = useMemo(
    () => posts.filter((p) => Boolean(getPrimaryVideoFromPost(p))).length,
    [posts]
  );

  const openComposer = (initialMode: "photo" | "video" | "audio" | "text" = "text", postToEdit?: CommunityPost) => {
    if (!isPaidMember) {
      redirectToUpgradePricing("Community Feed & Posting", setView);
      return;
    }
    if (!user?.uid) {
      notify("Please sign in to share a post.", "info");
      return;
    }
    window.dispatchEvent(
      new CustomEvent(OPEN_POST_COMPOSER_EVENT, {
        detail: { initialMode, postToEdit },
      })
    );
  };

  // Interactions
  const handleToggleLike = async (post: CommunityPost) => {
    if (!user) {
      notify("Sign in to like athlete updates.", "error");
      return;
    }
    if (pendingLikeIds.has(post.id)) return;

    const wasLiked = likedPostIds.has(post.id);
    const delta = wasLiked ? -1 : 1;

    if (isSamplePost(post)) {
      setLikedPostIds((prev) => {
        const next = new Set(prev);
        if (wasLiked) next.delete(post.id);
        else next.add(post.id);
        return next;
      });
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? { ...p, likeCount: Math.max(0, (p.likeCount ?? 0) + delta) }
            : p
        )
      );
      return;
    }

    setPendingLikeIds((prev) => new Set(prev).add(post.id));
    setLikedPostIds((prev) => {
      const next = new Set(prev);
      if (wasLiked) next.delete(post.id);
      else next.add(post.id);
      return next;
    });
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, likeCount: Math.max(0, (p.likeCount ?? p.likes?.length ?? 0) + delta) }
          : p
      )
    );

    try {
      const isCardioPost = post.id.startsWith("cardio_") || Boolean(post.cardioMeta?.activityId);
      if (isCardioPost) {
        const activityId = post.cardioMeta?.activityId || post.id.replace(/^cardio_/, "");
        const kudoRes = await toggleCardioKudo(
          {
            id: activityId,
            userId: post.userId,
            userDisplayName: post.userDisplayName || "Athlete",
            kudosCount: post.likeCount ?? 0,
            commentCount: post.commentCount ?? 0,
          } as any,
          user.uid,
          user.displayName || user.username || "Athlete"
        );
        if (!kudoRes.ok) {
          throw new Error(kudoRes.error || "Could not update kudos right now.");
        }
        setLikedPostIds((prev) => {
          const next = new Set(prev);
          if (kudoRes.hasKudo) next.add(post.id);
          else next.delete(post.id);
          return next;
        });
        setPosts((prev) =>
          prev.map((p) => (p.id === post.id ? { ...p, likeCount: kudoRes.newCount } : p))
        );
      } else {
        const res = await togglePostLike(
          post.id,
          user.uid,
          {
            displayName: user.displayName || user.username || "Athlete",
            username: user.username,
            photoURL: user.photoURL,
          },
          post.userId,
          post.content
        );
        setLikedPostIds((prev) => {
          const next = new Set(prev);
          if (res.isLiked) next.add(post.id);
          else next.delete(post.id);
          return next;
        });
        setPosts((prev) =>
          prev.map((p) => (p.id === post.id ? { ...p, likeCount: res.newCount } : p))
        );
      }
    } catch (err: any) {
      // Revert optimistic state
      setLikedPostIds((prev) => {
        const next = new Set(prev);
        if (wasLiked) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? { ...p, likeCount: Math.max(0, (p.likeCount ?? p.likes?.length ?? 0) - delta) }
            : p
        )
      );
      const errMsg = err?.message || err?.code || "Could not save like. Please retry.";
      notify(String(errMsg), "error");
    } finally {
      setPendingLikeIds((prev) => {
        const next = new Set(prev);
        next.delete(post.id);
        return next;
      });
    }
  };

  const handleToggleBookmark = async (post: CommunityPost) => {
    if (!user) {
      notify("Sign in to bookmark posts.", "error");
      return;
    }
    const wasBookmarked = bookmarkedPostIds.has(post.id);
    setBookmarkedPostIds((prev) => {
      const next = new Set(prev);
      if (wasBookmarked) next.delete(post.id);
      else next.add(post.id);
      return next;
    });

    try {
      await togglePostBookmark(post.id, user.uid, wasBookmarked, {
        senderName: user.displayName || user.username || "Athlete",
        senderUsername: user.username,
        senderPhotoUrl: user.photoURL,
        postAuthorId: post.userId,
        postSnippet: post.content,
      });
      notify(wasBookmarked ? "Removed from Saved." : "Saved to Bookmarks.", "success");
      if (feedTab === "bookmarks" && wasBookmarked) {
        setPosts((prev) => prev.filter((p) => p.id !== post.id));
      }
    } catch {
      setBookmarkedPostIds((prev) => {
        const next = new Set(prev);
        if (wasBookmarked) next.add(post.id);
        else next.delete(post.id);
        return next;
      });
      notify("Could not update bookmark.", "error");
    }
  };

  const handleOpenComments = async (post: CommunityPost) => {
    setActiveCommentPost(post);
    setLoadingComments(true);
    try {
      if (post.id.startsWith("cardio_") || post.cardioMeta?.activityId) {
        const activityId = post.cardioMeta?.activityId || post.id.replace(/^cardio_/, "");
        const cardioComments = await loadCardioComments(activityId);
        setCommentsList(
          cardioComments.map((c) => ({
            id: c.id,
            postId: post.id,
            userId: c.userId,
            userDisplayName: c.userDisplayName,
            userUsername: c.userUsername,
            userPhotoUrl: c.userPhotoUrl,
            content: c.text,
            createdAt: c.createdAt,
          }))
        );
      } else {
        const list = await fetchPostComments(post.id);
        setCommentsList(list.length > 0 ? list : post.comments || []);
      }
    } catch {
      setCommentsList(post.comments || []);
    } finally {
      setLoadingComments(false);
    }
  };

  const handleAddComment = async (
    content: string,
    replyTo?: { id: string; name: string; userId?: string }
  ) => {
    if (!user || !activeCommentPost) return;
    setSubmittingComment(true);
    try {
      const isCardioPost =
        activeCommentPost.id.startsWith("cardio_") || Boolean(activeCommentPost.cardioMeta?.activityId);
      if (isCardioPost) {
        const activityId = activeCommentPost.cardioMeta?.activityId || activeCommentPost.id.replace(/^cardio_/, "");
        const cardioCreated = await addCardioComment(
          {
            id: activityId,
            userId: activeCommentPost.userId,
            userDisplayName: activeCommentPost.userDisplayName || "Athlete",
            commentCount: activeCommentPost.commentCount ?? 0,
          } as any,
          user.uid,
          user.displayName || user.username || "Athlete",
          user.photoURL,
          content,
          user.username
        );
        if (!cardioCreated) throw new Error("Failed to add comment.");
        setCommentsList((prev) => [
          ...prev,
          {
            id: cardioCreated.id,
            postId: activeCommentPost.id,
            userId: cardioCreated.userId,
            userDisplayName: cardioCreated.userDisplayName,
            userUsername: cardioCreated.userUsername,
            userPhotoUrl: cardioCreated.userPhotoUrl,
            content: cardioCreated.text,
            createdAt: cardioCreated.createdAt,
          },
        ]);
      } else {
        const created = await addPostComment({
          postId: activeCommentPost.id,
          userId: user.uid,
          userMeta: {
            displayName: user.displayName || user.username || "Athlete",
            username: user.username,
            photoURL: user.photoURL,
          },
          content,
          parentId: replyTo?.id,
          replyToDisplayName: replyTo?.name,
          postAuthorId: activeCommentPost.userId,
          parentCommentAuthorId: replyTo?.userId,
        });
        setCommentsList((prev) => [...prev, created]);
      }
      setPosts((prev) =>
        prev.map((p) =>
          p.id === activeCommentPost.id
            ? { ...p, commentCount: (p.commentCount ?? 0) + 1 }
            : p
        )
      );
    } catch {
      notify("Failed to add comment.", "error");
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!activeCommentPost || !user) return;
    try {
      const isCardioPost =
        activeCommentPost.id.startsWith("cardio_") || Boolean(activeCommentPost.cardioMeta?.activityId);
      if (isCardioPost) {
        const activityId = activeCommentPost.cardioMeta?.activityId || activeCommentPost.id.replace(/^cardio_/, "");
        const res = await deleteCardioComment(
          {
            id: activityId,
            commentCount: activeCommentPost.commentCount ?? commentsList.length,
          } as any,
          commentId,
          user.uid
        );
        if (!res.ok) throw new Error(res.error || "Could not delete comment.");
      } else {
        await deletePostComment(activeCommentPost.id, commentId);
      }
      setCommentsList((prev) => prev.filter((c) => c.id !== commentId));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === activeCommentPost.id
            ? { ...p, commentCount: Math.max(0, (p.commentCount ?? 1) - 1) }
            : p
        )
      );
      notify("Comment deleted.", "info");
    } catch {
      notify("Could not delete comment.", "error");
    }
  };

  const handleSharePost = async (post: CommunityPost) => {
    const shareUrl = `${window.location.origin}/?view=home&post=${post.id}`;
    const shareText = `${post.userDisplayName} shared a workout update on ALEXFITNESSHUB`;

    let shared = false;
    if (navigator.share) {
      try {
        await navigator.share({
          title: "ALEXFITNESSHUB Community",
          text: shareText,
          url: shareUrl,
        });
        shared = true;
      } catch {
        // User dismissed or share unavailable
      }
    }

    if (!shared) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        notify("Post link copied to clipboard!", "success");
        shared = true;
      } catch {
        notify("Share link ready: " + shareUrl, "info");
      }
    }

    if (shared) {
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, sharesCount: (p.sharesCount ?? 0) + 1 } : p))
      );
      void incrementPostShareCount(post.id, {
        senderId: user?.uid,
        senderName: user?.displayName || user?.username || "Athlete",
        senderUsername: user?.username,
        senderPhotoUrl: user?.photoURL,
        postAuthorId: post.userId,
        postSnippet: post.content,
      });
    }
  };

  const handleRepostPost = async (post: CommunityPost) => {
    if (!user) {
      notify("Sign in to repost updates.", "error");
      return;
    }
    try {
      const reposted = await repostCommunityPost(post, {
        uid: user.uid,
        displayName: user.displayName || user.username || "Athlete",
        username: user.username,
        photoURL: user.photoURL,
        email: user.email,
        isPremium: Boolean(user.isPremium),
        role: user.role,
      });
      setPosts((prev) => [
        reposted,
        ...prev.map((p) => (p.id === post.id ? { ...p, repostsCount: (p.repostsCount ?? 0) + 1 } : p)),
      ]);
      notify("Reposted to the community feed!", "success");
    } catch (err: any) {
      notify(err?.message || "Could not repost right now.", "error");
    }
  };

  const handleConfirmDeletePost = async () => {
    if (!confirmDeletePost || !user) return;
    if (confirmDeletePost.userId !== user.uid && !isAdmin) {
      notify("You can only delete your own posts.", "error");
      setConfirmDeletePost(null);
      return;
    }

    setDeletingPost(true);
    try {
      const mediaUrls = [
        ...(Array.isArray(confirmDeletePost.mediaUrls) ? confirmDeletePost.mediaUrls : []),
        ...(confirmDeletePost.imageUrl ? [confirmDeletePost.imageUrl] : []),
        ...(confirmDeletePost.videoUrl ? [confirmDeletePost.videoUrl] : []),
        ...(confirmDeletePost.audioUrl ? [confirmDeletePost.audioUrl] : []),
      ];
      await deleteCommunityPost(
        confirmDeletePost.id,
        user.uid,
        isAdmin,
        confirmDeletePost.mediaPaths,
        mediaUrls
      );
      setPosts((prev) => prev.filter((p) => p.id !== confirmDeletePost.id));
      setConfirmDeletePost(null);
      notify("Post deleted.", "success");
    } catch (err: any) {
      notify(err?.message || "Failed to delete post.", "error");
    } finally {
      setDeletingPost(false);
    }
  };

  const handleToggleFollow = async (targetUserId: string, targetName: string) => {
    if (!user) {
      notify("Sign in to follow athletes.", "error");
      return;
    }
    const wasFollowing = followingIds.includes(targetUserId);
    setFollowingIds((prev) =>
      wasFollowing ? prev.filter((id) => id !== targetUserId) : [...prev, targetUserId]
    );
    try {
      if (wasFollowing) {
        await unfollowCommunityUser(user.uid, targetUserId);
        notify(`Unfollowed ${targetName}.`, "info");
      } else {
        await followCommunityUser({
          currentUserId: user.uid,
          currentUserMeta: {
            displayName: user.displayName || user.username || "Athlete",
            username: user.username,
            photoURL: user.photoURL,
          },
          targetUserId,
        });
        notify(`Now following ${targetName}!`, "success");
      }
    } catch {
      setFollowingIds((prev) =>
        wasFollowing ? [...prev, targetUserId] : prev.filter((id) => id !== targetUserId)
      );
      notify("Could not update follow status.", "error");
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingPost || !user) return;
    setSubmittingReport(true);
    try {
      await submitCommunityReport({
        postId: reportingPost.id,
        postAuthorId: reportingPost.userId,
        postSnippet: reportingPost.content.slice(0, 160),
        reason: reportReason,
        note: reportNote,
        reporterId: user.uid,
        reporterName: user.displayName || user.username || "Athlete",
      });
      setReportingPost(null);
      setReportNote("");
      notify("Report submitted. Thank you for keeping the community safe.", "success");
    } catch (err: any) {
      notify(err?.message || "Failed to submit report.", "error");
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleBlockAuthor = async (authorId: string, authorName: string) => {
    if (!user) return;
    try {
      await blockCommunityUser({
        uid: user.uid,
        blockedUserId: authorId,
        displayName: authorName,
      });
      setPosts((prev) => prev.filter((p) => p.userId !== authorId));
      notify(`Blocked ${authorName}. You won't see their posts anymore.`, "info");
    } catch {
      notify("Could not block athlete.", "error");
    }
  };

  const handleOpenAuthorProfile = async (authorId: string) => {
    setViewingProfileUid(authorId);
    setLoadingProfile(true);
    try {
      const profile = await fetchCommunityProfile(authorId);
      setProfileData(profile);
    } catch {
      setProfileData(null);
    } finally {
      setLoadingProfile(false);
    }
  };

  const handleOpenChallenge = (challengeId: string) => {
    const matched = (customChallenges || []).find((c) => c.id === challengeId);
    if (matched) {
      try {
        window.sessionStorage.setItem("afh_selected_custom_program_id", challengeId);
        window.localStorage.setItem("afh_selected_custom_program_id", challengeId);
      } catch {}
      setView("custom-program");
      return;
    }
    setView("challenges");
  };

  const userInitial = (user?.displayName || user?.username || "A").charAt(0).toUpperCase();

  if (!isPaidMember) {
    return (
      <div className="min-h-screen w-full max-w-2xl mx-auto px-4 py-6">
        <PremiumPaywall
          title="Unlock Community Feed & Posting"
          subtitle="Subscribe from ₦6,999/month to view the athlete feed, post photos and videos, like, comment, and connect. Cardio Center remains free for everyone."
          badge="Premium Members Only"
          benefits={[
            "Share workout photos, videos & voice notes permanently",
            "Discover & follow verified athletes and coaches",
            "Like, comment, repost & bookmark real athlete updates",
            "Full access to workouts, challenges & Nutrition Hub"
          ]}
          onSubscribe={() => redirectToUpgradePricing("Community Feed & Posting", setView)}
          onMaybeLater={() => setView("cardio")}
          secondaryAction={{
            label: "Open Free Cardio Center",
            onClick: () => setView("cardio")
          }}
        />
      </div>
    );
  }

  return (
    <div
      id="home-view-root"
      className="min-h-screen w-full max-w-2xl mx-auto px-0 sm:px-0 py-2 sm:py-3 space-y-3 text-white bg-[#121214]"
    >
      <GymPageBackdrop tone="obsidian" />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-16 right-4 z-[85] max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-2xl border shadow-2xl text-xs font-bold flex items-center gap-2 ${
            toast.tone === "success"
              ? "bg-[var(--surface)] border-emerald-500/45 text-emerald-600 dark:text-emerald-300"
              : toast.tone === "error"
              ? "bg-[var(--surface)] border-[#E10600]/45 text-[#E10600]"
              : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg)]"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="truncate">{toast.text}</span>
        </div>
      )}

      {/* Stories Strip */}
      <SocialStoriesBar
        stories={stories}
        onCreateStoryClick={() => openComposer("photo")}
        onSelectPost={(postId) => {
          const el = document.getElementById(`social-post-${postId}`);
          el?.scrollIntoView({ behavior: "smooth", block: "center" });
        }}
      />

      {/* Quick Create Post Card */}
      <section className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="flex items-center gap-3">
          {user?.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || "Athlete"}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-full object-cover border border-[var(--line)] shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-[var(--primary)] text-white font-black text-sm flex items-center justify-center shrink-0">
              {userInitial}
            </div>
          )}

          <button
            type="button"
            onClick={() => openComposer("text")}
            className="flex-1 min-w-0 min-h-[44px] px-4 rounded-full bg-[var(--surface-2)] hover:bg-[var(--line)]/60 border border-[var(--line)] text-left text-xs sm:text-sm text-[var(--fg-muted)] truncate transition cursor-pointer"
          >
            What did you train today, {(user?.displayName || user?.username || "Athlete").split(" ")[0]}?
          </button>

          <button
            type="button"
            onClick={() => openComposer("text")}
            aria-label="Create new post"
            className="afh-btn-red-glow w-11 h-11 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Plus className="w-5 h-5 stroke-[2.5]" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--line)]">
          <button
            type="button"
            onClick={() => openComposer("photo")}
            className="min-h-[40px] px-2 rounded-xl hover:bg-[var(--surface-2)] text-xs font-bold text-[var(--fg)] flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <ImagePlus className="w-4 h-4 text-[var(--primary)] shrink-0" />
            <span>Photo</span>
          </button>
          <button
            type="button"
            onClick={() => openComposer("video")}
            className="min-h-[40px] px-2 rounded-xl hover:bg-[var(--surface-2)] text-xs font-bold text-[var(--fg)] flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <VideoIcon className="w-4 h-4 text-sky-500 shrink-0" />
            <span>Video</span>
          </button>
          <button
            type="button"
            onClick={() => openComposer("audio")}
            className="min-h-[40px] px-2 rounded-xl hover:bg-[var(--surface-2)] text-xs font-bold text-[var(--fg)] flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            <Mic className="w-4 h-4 text-amber-500 shrink-0" />
            <span>Voice</span>
          </button>
        </div>
      </section>

      {/* Feed Filter Navigation Tabs & Search */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 flex-1 min-w-0">
            {[
              { id: "for-you", label: "For You", tab: "discover" as FeedTab, cat: "All" },
              { id: "following", label: "Following", tab: "following" as FeedTab, cat: "All" },
              { id: "all", label: "All", tab: "discover" as FeedTab, cat: "All" },
              { id: "workout-results", label: "Workout Results", tab: "discover" as FeedTab, cat: "Workout Result" },
              { id: "progress-pictures", label: "Progress Pictures", tab: "discover" as FeedTab, cat: "Progress Picture" },
              { id: "challenges", label: "Challenges", tab: "discover" as FeedTab, cat: "Challenge" },
              { id: "saved", label: "Saved", tab: "bookmarks" as FeedTab, cat: "All" },
            ].map((item) => {
              const active =
                (item.tab === "bookmarks" && feedTab === "bookmarks") ||
                (feedTab === item.tab && selectedCategory === item.cat);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setFeedTab(item.tab);
                    setSelectedCategory(item.cat);
                  }}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap border transition cursor-pointer shrink-0 ${
                    active
                      ? "bg-[var(--primary)] text-white border-[var(--primary)] shadow-xs"
                      : "bg-[var(--surface)] text-[var(--fg-muted)] border-[var(--line)] hover:text-[var(--fg)]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                setReelsInitialPostId(null);
                setReelsOpen(true);
              }}
              className="min-h-[38px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap border bg-[var(--surface)] text-[var(--fg)] border-[var(--primary)]/45 hover:bg-[var(--primary)]/10 flex items-center gap-1.5 transition cursor-pointer shrink-0"
            >
              <VideoIcon className="w-3.5 h-3.5 text-[var(--primary)]" />
              <span>Reels</span>
              {videoPostsCount > 0 && (
                <span className="text-[10px] text-[var(--fg-muted)] tabular-nums">
                  {videoPostsCount}
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowSearchBar((v) => !v)}
              aria-label="Search community posts"
              className={`w-10 h-10 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                showSearchBar || searchQuery
                  ? "bg-[var(--primary)]/12 border-[var(--primary)] text-[var(--primary)]"
                  : "bg-[var(--surface)] border-[var(--line)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              <Search className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                lastVisibleDocRef.current = null;
                void loadFeed({ append: false, silent: true });
              }}
              aria-label="Refresh feed"
              className="w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-[var(--fg-muted)] hover:text-[var(--fg)] flex items-center justify-center transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin text-[var(--primary)]" : ""}`} />
            </button>
          </div>
        </div>

        {/* Expandable Search Input */}
        {showSearchBar && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              lastVisibleDocRef.current = null;
              void loadFeed({ append: false });
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[var(--fg-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search workouts, athletes, PRs..."
                className="w-full min-h-[42px] pl-9 pr-8 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs sm:text-sm text-[var(--fg)] focus:border-[var(--primary)] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    lastVisibleDocRef.current = null;
                    window.setTimeout(() => void loadFeed({ append: false }), 10);
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="min-h-[42px] px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-bold cursor-pointer shrink-0"
            >
              Search
            </button>
          </form>
        )}
      </section>

      {/* Main Feed List */}
      {loadingFeed ? (
        <div className="space-y-4" aria-label="Loading community feed">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 space-y-3 animate-pulse"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-[var(--surface-2)]" />
                <div className="space-y-1.5 flex-1">
                  <div className="h-3.5 w-32 rounded bg-[var(--surface-2)]" />
                  <div className="h-2.5 w-24 rounded bg-[var(--surface-2)]" />
                </div>
              </div>
              <div className="h-3 w-full rounded bg-[var(--surface-2)]" />
              <div className="h-3 w-3/4 rounded bg-[var(--surface-2)]" />
              <div className="h-44 w-full rounded-xl bg-[var(--surface-2)]" />
            </div>
          ))}
        </div>
      ) : feedError ? (
        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-6 text-center space-y-3">
          <p className="text-sm font-bold text-[var(--fg)]">Unable to load community feed</p>
          <p className="text-xs text-[var(--fg-muted)]">{feedError}</p>
          <button
            type="button"
            onClick={() => void loadFeed({ append: false })}
            className="min-h-[42px] px-5 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : posts.length === 0 ? (
        <div className="bg-[var(--surface)] border border-dashed border-[var(--line)] rounded-2xl p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[var(--primary)]/12 text-[var(--primary)] mx-auto flex items-center justify-center">
            <Sparkles className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[var(--fg)]">
              {feedTab === "following"
                ? "No updates from followed athletes yet"
                : feedTab === "bookmarks"
                ? "No bookmarked posts yet"
                : "No community posts match your filter"}
            </h2>
            <p className="text-xs text-[var(--fg-muted)] max-w-sm mx-auto">
              {feedTab === "following"
                ? "Follow athletes in the main feed to build your personal training circle."
                : feedTab === "bookmarks"
                ? "Tap the bookmark icon on any post to save workouts, tips, and transformations here."
                : "Start the conversation by sharing today's training session, meal, or milestone."}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            {feedTab !== "discover" && (
              <button
                type="button"
                onClick={() => {
                  setFeedTab("discover");
                  setSelectedCategory("All");
                }}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer"
              >
                Explore Feed
              </button>
            )}
            <button
              type="button"
              onClick={() => openComposer("text")}
              className="afh-btn-red-glow min-h-[42px] px-5 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              Create First Post
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col divide-y divide-white/10">
          {posts.map((post) => (
            <SocialPostCard
              key={post.id}
              post={post}
              currentUserId={user?.uid}
              isAdmin={isAdmin}
              isLiked={likedPostIds.has(post.id)}
              isBookmarked={bookmarkedPostIds.has(post.id)}
              isFollowingAuthor={followingIds.includes(post.userId)}
              likePending={pendingLikeIds.has(post.id)}
              onToggleLike={handleToggleLike}
              onOpenComments={handleOpenComments}
              onSharePost={handleSharePost}
              onRepostPost={handleRepostPost}
              onToggleBookmark={handleToggleBookmark}
              onEditPost={(p) => openComposer("text", p)}
              onDeletePost={(p) => setConfirmDeletePost(p)}
              onToggleFollow={handleToggleFollow}
              onReportPost={(p) => setReportingPost(p)}
              onBlockAuthor={handleBlockAuthor}
              onOpenAuthorProfile={handleOpenAuthorProfile}
              onOpenChallenge={handleOpenChallenge}
              onOpenImageLightbox={(images, index) => setLightboxState({ images, index })}
              onOpenReels={(p) => {
                setReelsInitialPostId(p.id);
                setReelsOpen(true);
              }}
            />
          ))}

          {/* Infinite Scroll Sentinel + Manual Fallback */}
          <div ref={loadMoreSentinelRef} className="pt-1 pb-4 flex justify-center">
            {loadingMore ? (
              <div className="flex items-center gap-2 text-xs text-[var(--fg-muted)] py-2">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--primary)]" />
                <span>Loading older updates...</span>
              </div>
            ) : hasMore ? (
              <button
                type="button"
                onClick={() => void loadFeed({ append: true })}
                className="min-h-[42px] px-5 rounded-xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] text-xs font-bold text-[var(--fg)] cursor-pointer"
              >
                Load More Posts
              </button>
            ) : (
              <p className="text-[11px] text-[var(--fg-muted)] py-2">
                You&apos;re all caught up on athlete updates.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Comments Sheet */}
      <SocialCommentsModal
        post={activeCommentPost}
        comments={commentsList}
        loading={loadingComments}
        currentUserId={user?.uid}
        isAdmin={isAdmin}
        submitting={submittingComment}
        onClose={() => setActiveCommentPost(null)}
        onSubmitComment={handleAddComment}
        onDeleteComment={handleDeleteComment}
      />

      {/* Delete Post Confirmation Modal */}
      {confirmDeletePost && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !deletingPost && setConfirmDeletePost(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--surface)] border border-[var(--line)] p-5 space-y-4 shadow-2xl"
          >
            <div className="space-y-1">
              <h3 className="text-base font-black text-[var(--fg)]">Delete Post?</h3>
              <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
                This will permanently remove your post and its uploaded media from the community feed.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingPost}
                onClick={() => setConfirmDeletePost(null)}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingPost}
                onClick={() => void handleConfirmDeletePost()}
                className="min-h-[42px] px-4 rounded-xl bg-[#E10600] text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {deletingPost && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportingPost && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !submittingReport && setReportingPost(null)}
        >
          <form
            onSubmit={handleSubmitReport}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--surface)] border border-[var(--line)] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[var(--fg)]">Report Post</h3>
              <button
                type="button"
                onClick={() => setReportingPost(null)}
                className="w-9 h-9 rounded-full bg-[var(--surface-2)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[var(--fg-muted)] block">Reason</label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value as ReportReason)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs font-semibold text-[var(--fg)]"
              >
                <option value="inappropriate">Inappropriate Content</option>
                <option value="spam">Spam or Self-Promotion</option>
                <option value="harassment">Harassment or Abuse</option>
                <option value="misinformation">Unsafe / Misleading Fitness Advice</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[var(--fg-muted)] block">
                Additional Details (Optional)
              </label>
              <textarea
                rows={3}
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                placeholder="Share anything moderators should know..."
                className="w-full p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--fg)] resize-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportingPost(null)}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--surface-2)] text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="min-h-[42px] px-5 rounded-xl bg-[#E10600] text-white text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                {submittingReport ? "Submitting..." : "Submit Report"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TikTok-Style User Profile Modal with Followers / Following / 3-Column Posts Grid */}
      {viewingProfileUid && (
        <UserSocialProfileModal
          targetUserId={viewingProfileUid}
          currentUserId={user?.uid}
          initialProfile={profileData}
          isFollowing={followingIds.includes(viewingProfileUid)}
          onToggleFollow={(uid, name) => void handleToggleFollow(uid, name)}
          onClose={() => setViewingProfileUid(null)}
        />
      )}

      {/* Full-Screen Photo Lightbox */}
      {lightboxState && (
        <ImageLightboxModal
          images={lightboxState.images}
          initialIndex={lightboxState.index}
          onClose={() => setLightboxState(null)}
        />
      )}

      {/* TikTok-Style Vertical Swipe Video Reels */}
      {reelsOpen && (
        <SocialVideoReelsModal
          posts={posts}
          initialPostId={reelsInitialPostId}
          currentUserId={user?.uid}
          likedPostIds={likedPostIds}
          bookmarkedPostIds={bookmarkedPostIds}
          followingIds={followingIds}
          pendingLikeIds={pendingLikeIds}
          onClose={() => setReelsOpen(false)}
          onToggleLike={handleToggleLike}
          onOpenComments={handleOpenComments}
          onSharePost={handleSharePost}
          onToggleBookmark={handleToggleBookmark}
          onToggleFollow={handleToggleFollow}
          onOpenAuthorProfile={handleOpenAuthorProfile}
          onCreateVideoPost={() => openComposer("video")}
        />
      )}
    </div>
  );
}

export default SocialFeedView;
