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
  repostCommunityPost,
  togglePostBookmark,
  togglePostLike,
  unfollowCommunityUser,
} from "../../services/communityService";
import {
  blockCommunityUser,
  ReportReason,
  submitCommunityReport,
} from "../../services/communityModerationService";
import { GymPageBackdrop } from "../GymBackgroundStage";
import SocialStoriesBar from "./SocialStoriesBar";
import SocialPostCard, { ImageLightboxModal } from "./SocialPostCard";
import SocialCommentsModal from "./SocialCommentsModal";
import {
  COMMUNITY_CATEGORIES,
  OPEN_POST_COMPOSER_EVENT,
  POST_CREATED_EVENT,
  POST_UPDATED_EVENT,
} from "./SocialPostComposerModal";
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

  const [feedTab, setFeedTab] = useState<FeedTab>("discover");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearchBar, setShowSearchBar] = useState(false);

  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [lastVisibleDoc, setLastVisibleDoc] = useState<DocumentSnapshot | null>(null);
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
        setLoadingFeed(true);
      }
      setFeedError(null);

      try {
        const res = await fetchCommunityFeed({
          feedType: feedTab,
          currentUserId: user?.uid,
          category: selectedCategory,
          searchQuery: searchQuery.trim(),
          limitCount: 15,
          startAfterDoc: append ? lastVisibleDoc : null,
        });

        setLastVisibleDoc(res.lastVisibleDoc);
        setHasMore(res.hasMore);

        if (append) {
          setPosts((prev) => {
            const existing = new Set(prev.map((p) => p.id));
            return [...prev, ...res.posts.filter((p) => !existing.has(p.id))];
          });
        } else {
          setPosts(res.posts);
        }

        if (user?.uid && res.posts.length > 0) {
          setLikedPostIds((prev) => {
            const next = new Set(prev);
            for (const p of res.posts) {
              if (Array.isArray(p.likes) && p.likes.includes(user.uid)) {
                next.add(p.id);
              }
            }
            return next;
          });
        }
      } catch (err: any) {
        setFeedError(err?.message || "Could not load the community feed right now.");
      } finally {
        setLoadingFeed(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [feedTab, user?.uid, selectedCategory, searchQuery, lastVisibleDoc]
  );

  // Initial load + filter/tab changes
  useEffect(() => {
    setLastVisibleDoc(null);
    void loadFeed({ append: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feedTab, selectedCategory, user?.uid]);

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
    const onPostCreated = (e: Event) => {
      const post = (e as CustomEvent<{ post?: CommunityPost }>).detail?.post;
      if (post) {
        setPosts((prev) => [post, ...prev.filter((p) => p.id !== post.id)]);
        notify("Post shared to the ALEXFITNESSHUB feed!", "success");
      }
    };
    const onPostUpdated = (e: Event) => {
      const post = (e as CustomEvent<{ post?: CommunityPost }>).detail?.post;
      if (post) {
        setPosts((prev) => prev.map((p) => (p.id === post.id ? post : p)));
        notify("Post updated.", "success");
      }
    };
    const onPullRefresh = () => {
      setLastVisibleDoc(null);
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

  const openComposer = (initialMode: "photo" | "video" | "audio" | "text" = "text", postToEdit?: CommunityPost) => {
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
      await togglePostLike(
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
    } catch {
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
      notify("Could not save like. Please retry.", "error");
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
      await togglePostBookmark(post.id, user.uid, wasBookmarked);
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
      const list = await fetchPostComments(post.id);
      setCommentsList(list.length > 0 ? list : post.comments || []);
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
    if (!activeCommentPost) return;
    try {
      await deletePostComment(activeCommentPost.id, commentId);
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
      void incrementPostShareCount(post.id);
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
      await deleteCommunityPost(
        confirmDeletePost.id,
        user.uid,
        isAdmin,
        confirmDeletePost.mediaPaths
      );
      setPosts((prev) => prev.filter((p) => p.id !== confirmDeletePost.id));
      setConfirmDeletePost(null);
      notify("Post deleted.", "success");
    } catch {
      notify("Failed to delete post.", "error");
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

  return (
    <div
      id="home-view-root"
      className="min-h-screen w-full max-w-2xl mx-auto px-3 sm:px-4 py-3 sm:py-4 space-y-4 text-[var(--fg)] bg-[var(--background)]"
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

      {/* Feed Filter Controls: Tabs + Search + Refresh */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="grid grid-cols-3 gap-1 bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-1 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setFeedTab("discover")}
              className={`min-h-[38px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                feedTab === "discover"
                  ? "bg-[var(--primary)] text-white shadow-xs"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              <Compass className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Feed</span>
            </button>

            <button
              type="button"
              onClick={() => setFeedTab("following")}
              className={`min-h-[38px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                feedTab === "following"
                  ? "bg-[var(--primary)] text-white shadow-xs"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Following</span>
            </button>

            <button
              type="button"
              onClick={() => setFeedTab("bookmarks")}
              className={`min-h-[38px] px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                feedTab === "bookmarks"
                  ? "bg-[var(--primary)] text-white shadow-xs"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              <Bookmark className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Saved</span>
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
                setLastVisibleDoc(null);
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
              setLastVisibleDoc(null);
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
                    setLastVisibleDoc(null);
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

        {/* Horizontal Category Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {["All", ...COMMUNITY_CATEGORIES].map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap border transition cursor-pointer shrink-0 ${
                  active
                    ? "bg-[var(--fg)] text-[var(--bg)] border-[var(--fg)]"
                    : "bg-[var(--surface)] text-[var(--fg-muted)] border-[var(--line)] hover:text-[var(--fg)]"
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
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
        <div className="space-y-4">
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

      {/* Athlete Profile Quick Drawer/Modal */}
      {viewingProfileUid && (
        <div
          className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setViewingProfileUid(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--surface)] border border-[var(--line)] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
                Athlete Profile
              </h3>
              <button
                type="button"
                onClick={() => setViewingProfileUid(null)}
                aria-label="Close profile card"
                className="w-9 h-9 rounded-full bg-[var(--surface-2)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingProfile ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-[var(--fg-muted)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--primary)]" />
                <span>Loading athlete stats...</span>
              </div>
            ) : profileData ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3.5">
                  {profileData.photoURL ? (
                    <img
                      src={profileData.photoURL}
                      alt={profileData.displayName}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-full object-cover border-2 border-[var(--primary)] shrink-0"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-full bg-[var(--primary)] text-white font-black text-lg flex items-center justify-center shrink-0">
                      {(profileData.displayName || "A").charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-base font-bold text-[var(--fg)] truncate">
                        {profileData.displayName}
                      </h4>
                      <ShieldCheck className="w-4 h-4 text-[#D4AF37] shrink-0" />
                    </div>
                    {profileData.username && (
                      <p className="text-xs text-[var(--fg-muted)] truncate">
                        @{profileData.username}
                      </p>
                    )}
                    {profileData.primaryGoal && (
                      <p className="text-[11px] font-semibold text-[var(--primary)] mt-0.5 truncate">
                        Goal: {profileData.primaryGoal}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center bg-[var(--surface-2)] rounded-2xl p-3 border border-[var(--line)]">
                  <div>
                    <div className="text-base font-black text-[var(--fg)] tabular-nums">
                      {profileData.postsCount}
                    </div>
                    <div className="text-[10px] font-bold uppercase text-[var(--fg-muted)]">
                      Posts
                    </div>
                  </div>
                  <div>
                    <div className="text-base font-black text-[var(--fg)] tabular-nums">
                      {profileData.followersCount}
                    </div>
                    <div className="text-[10px] font-bold uppercase text-[var(--fg-muted)]">
                      Followers
                    </div>
                  </div>
                  <div>
                    <div className="text-base font-black text-[var(--fg)] tabular-nums">
                      {profileData.followingCount}
                    </div>
                    <div className="text-[10px] font-bold uppercase text-[var(--fg-muted)]">
                      Following
                    </div>
                  </div>
                </div>

                {profileData.bio && (
                  <p className="text-xs text-[var(--fg-muted)] leading-relaxed">
                    {profileData.bio}
                  </p>
                )}

                {user?.uid && viewingProfileUid !== user.uid && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleToggleFollow(viewingProfileUid, profileData.displayName)
                    }
                    className={`w-full min-h-[44px] rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer ${
                      followingIds.includes(viewingProfileUid)
                        ? "bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)]"
                        : "afh-btn-red-glow"
                    }`}
                  >
                    {followingIds.includes(viewingProfileUid) ? (
                      <>
                        <UserCheck className="w-4 h-4 text-emerald-500" />
                        <span>Following Athlete</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>Follow Athlete</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            ) : (
              <p className="text-xs text-[var(--fg-muted)] py-4 text-center">
                Athlete profile details are currently unavailable.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Full-Screen Photo Lightbox */}
      {lightboxState && (
        <ImageLightboxModal
          images={lightboxState.images}
          initialIndex={lightboxState.index}
          onClose={() => setLightboxState(null)}
        />
      )}
    </div>
  );
}

export default SocialFeedView;
