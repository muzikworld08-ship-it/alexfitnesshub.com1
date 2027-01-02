import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  Heart,
  MessageCircle,
  Pause,
  Play,
  Share2,
  UserCheck,
  UserPlus,
  Video as VideoIcon,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { formatLocalDate, formatLocalTime } from "../../services/dateTimeService";
import { formatStatWithCommas } from "../../utils/socialPostStats";
import type { CommunityPost } from "../../types";

export function isCommunityVideoUrl(url?: string | null): boolean {
  if (!url) return false;
  return (
    /\.(mp4|webm|mov|m4v|3gp|ogg|ogv|mpeg)(\?|$)/i.test(url) ||
    /\/videos(%2F|\/)/i.test(url) ||
    url.startsWith("data:video/")
  );
}

export function getPrimaryVideoFromPost(
  post: CommunityPost
): { url: string; posterUrl?: string } | null {
  if (Array.isArray(post.mediaItems) && post.mediaItems.length > 0) {
    const found = post.mediaItems.find(
      (m) => m && m.url && (m.type === "video" || isCommunityVideoUrl(m.url))
    );
    if (found) return { url: found.url, posterUrl: found.posterUrl || found.thumbUrl };
  }
  if (post.videoUrl && isCommunityVideoUrl(post.videoUrl)) {
    return { url: post.videoUrl };
  }
  if (post.videoUrl) {
    return { url: post.videoUrl };
  }
  if (Array.isArray(post.mediaUrls)) {
    const found = post.mediaUrls.find((u) => isCommunityVideoUrl(u));
    if (found) return { url: found };
  }
  if (post.imageUrl && isCommunityVideoUrl(post.imageUrl)) {
    return { url: post.imageUrl };
  }
  return null;
}

interface SocialVideoReelsModalProps {
  posts: CommunityPost[];
  initialPostId?: string | null;
  currentUserId?: string;
  likedPostIds: Set<string>;
  bookmarkedPostIds: Set<string>;
  followingIds: string[];
  pendingLikeIds: Set<string>;
  onClose: () => void;
  onToggleLike: (post: CommunityPost) => void;
  onOpenComments: (post: CommunityPost) => void;
  onSharePost: (post: CommunityPost) => void;
  onToggleBookmark: (post: CommunityPost) => void;
  onToggleFollow: (authorId: string, authorName: string) => void;
  onOpenAuthorProfile: (authorId: string) => void;
  onCreateVideoPost: () => void;
}

interface ReelSlideProps {
  post: CommunityPost;
  videoUrl: string;
  posterUrl?: string;
  isActive: boolean;
  isMuted: boolean;
  isLiked: boolean;
  isBookmarked: boolean;
  isFollowing: boolean;
  isOwner: boolean;
  likePending: boolean;
  onToggleMute: () => void;
  onToggleLike: (post: CommunityPost) => void;
  onOpenComments: (post: CommunityPost) => void;
  onSharePost: (post: CommunityPost) => void;
  onToggleBookmark: (post: CommunityPost) => void;
  onToggleFollow: (authorId: string, authorName: string) => void;
  onOpenAuthorProfile: (authorId: string) => void;
}

function ReelSlide({
  post,
  videoUrl,
  posterUrl,
  isActive,
  isMuted,
  isLiked,
  isBookmarked,
  isFollowing,
  isOwner,
  likePending,
  onToggleMute,
  onToggleLike,
  onOpenComments,
  onSharePost,
  onToggleBookmark,
  onToggleFollow,
  onOpenAuthorProfile,
}: ReelSlideProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastTapRef = useRef<number>(0);
  const singleTapTimerRef = useRef<number | null>(null);

  const [paused, setPaused] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const [expandedCaption, setExpandedCaption] = useState(false);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = isMuted;
  }, [isMuted]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || videoError) return;
    if (isActive) {
      el.currentTime = 0;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise
          .then(() => setPaused(false))
          .catch(() => setPaused(true));
      } else {
        setPaused(false);
      }
    } else {
      el.pause();
      setPaused(true);
    }
  }, [isActive, videoError]);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) window.clearTimeout(singleTapTimerRef.current);
    };
  }, []);

  const triggerHeartBurstLike = () => {
    if (!isLiked && !likePending) {
      onToggleLike(post);
    }
    setHeartBurst(true);
    window.setTimeout(() => setHeartBurst(false), 680);
  };

  const togglePlayPause = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play().then(() => setPaused(false)).catch(() => {});
    } else {
      el.pause();
      setPaused(true);
    }
  };

  const handleTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 270) {
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      triggerHeartBurstLike();
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;
    singleTapTimerRef.current = window.setTimeout(() => {
      togglePlayPause();
      singleTapTimerRef.current = null;
    }, 260);
  };

  const usernameHandle = post.userUsername
    ? `@${post.userUsername.replace(/^@/, "")}`
    : `@${String(post.userDisplayName || "athlete").toLowerCase().replace(/[^a-z0-9_]+/g, "_")}`;

  const fullDateTime = post.createdAt
    ? `${formatLocalDate(post.createdAt)} · ${formatLocalTime(post.createdAt)}`
    : "";

  const caption = String(post.content || "").trim();
  const isLongCaption = caption.length > 100;
  const likeCount = Math.max(0, Number(post.likeCount) || 0);
  const commentCount = Math.max(0, Number(post.commentCount) || 0);

  return (
    <div
      data-reel-post-id={post.id}
      className="relative w-full h-[100dvh] snap-start snap-always bg-black flex items-center justify-center overflow-hidden select-none"
    >
      {videoError ? (
        <div className="flex flex-col items-center justify-center gap-3 px-6 text-center">
          <VideoIcon className="w-10 h-10 text-white/40" />
          <p className="text-sm font-bold text-white/90">Video unavailable</p>
          <p className="text-xs text-white/60 max-w-xs">
            This video could not be played right now. Check your connection and try again.
          </p>
          <button
            type="button"
            onClick={() => setVideoError(false)}
            className="min-h-[40px] px-4 rounded-xl bg-white/15 border border-white/20 text-xs font-bold text-white cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <video
          ref={videoRef}
          src={videoUrl}
          poster={posterUrl}
          playsInline
          loop
          muted={isMuted}
          preload={isActive ? "auto" : "metadata"}
          onClick={handleTap}
          onDoubleClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            triggerHeartBurstLike();
          }}
          onError={() => setVideoError(true)}
          className="w-full h-full max-w-[520px] object-cover sm:object-contain cursor-pointer bg-black"
        />
      )}

      {/* Subtle readability gradients */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/70 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/88 via-black/40 to-transparent" />

      {/* Center play indicator when paused */}
      {paused && !videoError && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="w-16 h-16 rounded-full bg-black/55 border border-white/20 backdrop-blur-xs flex items-center justify-center">
            <Play className="w-7 h-7 text-white fill-white ml-0.5" />
          </div>
        </div>
      )}

      {/* Double-tap heart burst */}
      {heartBurst && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Heart className="w-28 h-28 text-[#E10600] fill-[#E10600] drop-shadow-[0_6px_28px_rgba(225,6,0,0.65)] scale-110 animate-ping" />
        </div>
      )}

      {/* Right vertical action rail */}
      <div className="absolute right-3 bottom-24 sm:bottom-16 z-20 flex flex-col items-center gap-4">
        <div className="relative">
          <button
            type="button"
            onClick={() => onOpenAuthorProfile(post.userId)}
            aria-label={`View ${post.userDisplayName} profile`}
            className="w-11 h-11 rounded-full overflow-hidden border-2 border-white bg-[#1E1E20] flex items-center justify-center cursor-pointer"
          >
            {post.userPhotoUrl ? (
              <img
                src={post.userPhotoUrl}
                alt={post.userDisplayName}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-sm font-black text-white">
                {String(post.userDisplayName || "A").slice(0, 1).toUpperCase()}
              </span>
            )}
          </button>
          {!isOwner && (
            <button
              type="button"
              onClick={() => onToggleFollow(post.userId, post.userDisplayName)}
              aria-label={isFollowing ? "Unfollow author" : "Follow author"}
              className={`absolute -bottom-2 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full flex items-center justify-center border border-black cursor-pointer ${
                isFollowing ? "bg-emerald-500 text-white" : "bg-[#E10600] text-white"
              }`}
            >
              {isFollowing ? (
                <UserCheck className="w-3 h-3" />
              ) : (
                <UserPlus className="w-3 h-3" />
              )}
            </button>
          )}
        </div>

        <button
          type="button"
          disabled={likePending}
          onClick={() => onToggleLike(post)}
          aria-label={isLiked ? "Unlike reel" : "Like reel"}
          className="flex flex-col items-center gap-1 text-white cursor-pointer active:scale-90 transition disabled:opacity-60"
        >
          <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-xs flex items-center justify-center">
            <Heart
              className={`w-6 h-6 transition ${
                isLiked ? "text-[#E10600] fill-[#E10600]" : "text-white"
              }`}
            />
          </span>
          <span className="text-[11px] font-bold tabular-nums drop-shadow">
            {formatStatWithCommas(likeCount) || "0"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenComments(post)}
          aria-label="Open reel comments"
          className="flex flex-col items-center gap-1 text-white cursor-pointer active:scale-90 transition"
        >
          <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-xs flex items-center justify-center">
            <MessageCircle className="w-6 h-6 text-white" />
          </span>
          <span className="text-[11px] font-bold tabular-nums drop-shadow">
            {formatStatWithCommas(commentCount) || "0"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onToggleBookmark(post)}
          aria-label={isBookmarked ? "Remove saved reel" : "Save reel"}
          className="flex flex-col items-center gap-1 text-white cursor-pointer active:scale-90 transition"
        >
          <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-xs flex items-center justify-center">
            <Bookmark
              className={`w-5 h-5 ${
                isBookmarked ? "fill-[#F5A623] text-[#F5A623]" : "text-white"
              }`}
            />
          </span>
          <span className="text-[10px] font-bold drop-shadow">
            {isBookmarked ? "Saved" : "Save"}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSharePost(post)}
          aria-label="Share reel"
          className="flex flex-col items-center gap-1 text-white cursor-pointer active:scale-90 transition"
        >
          <span className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-xs flex items-center justify-center">
            <Share2 className="w-5 h-5 text-white" />
          </span>
          <span className="text-[10px] font-bold drop-shadow">Share</span>
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? "Unmute video" : "Mute video"}
          className="w-10 h-10 rounded-full bg-black/50 border border-white/15 backdrop-blur-xs flex items-center justify-center text-white cursor-pointer"
        >
          {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={togglePlayPause}
          aria-label={paused ? "Play video" : "Pause video"}
          className="w-10 h-10 rounded-full bg-black/50 border border-white/15 backdrop-blur-xs flex items-center justify-center text-white cursor-pointer sm:hidden"
        >
          {paused ? <Play className="w-4 h-4 ml-0.5" /> : <Pause className="w-4 h-4" />}
        </button>
      </div>

      {/* Bottom-left metadata & caption */}
      <div className="absolute left-4 right-20 bottom-6 sm:bottom-10 z-20 space-y-1.5 text-white">
        <div className="flex items-center flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onOpenAuthorProfile(post.userId)}
            className="text-sm font-black tracking-tight hover:underline cursor-pointer drop-shadow"
          >
            {usernameHandle}
          </button>
          {fullDateTime && (
            <span className="text-[11px] font-medium text-white/75 tabular-nums drop-shadow">
              {fullDateTime}
            </span>
          )}
        </div>

        {post.title && (
          <p className="text-[15px] font-extrabold leading-snug drop-shadow">
            {post.title}
          </p>
        )}

        {caption && (
          <p className="text-[13px] text-white/90 leading-snug drop-shadow break-words">
            {isLongCaption && !expandedCaption ? `${caption.slice(0, 100)}… ` : `${caption} `}
            {isLongCaption && (
              <button
                type="button"
                onClick={() => setExpandedCaption((v) => !v)}
                className="font-bold text-white/75 hover:text-white cursor-pointer"
              >
                {expandedCaption ? "less" : "more"}
              </button>
            )}
          </p>
        )}

        <p className="text-[10px] font-semibold uppercase tracking-wider text-white/60">
          Swipe up for next · Double-tap to like
        </p>
      </div>
    </div>
  );
}

export function SocialVideoReelsModal({
  posts,
  initialPostId,
  currentUserId,
  likedPostIds,
  bookmarkedPostIds,
  followingIds,
  pendingLikeIds,
  onClose,
  onToggleLike,
  onOpenComments,
  onSharePost,
  onToggleBookmark,
  onToggleFollow,
  onOpenAuthorProfile,
  onCreateVideoPost,
}: SocialVideoReelsModalProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [isMuted, setIsMuted] = useState(true);

  const videoEntries = useMemo(() => {
    const out: Array<{ post: CommunityPost; videoUrl: string; posterUrl?: string }> = [];
    for (const post of posts) {
      const video = getPrimaryVideoFromPost(post);
      if (video) {
        out.push({ post, videoUrl: video.url, posterUrl: video.posterUrl });
      }
    }
    return out;
  }, [posts]);

  const [activePostId, setActivePostId] = useState<string | null>(() => {
    if (initialPostId && videoEntries.some((v) => v.post.id === initialPostId)) {
      return initialPostId;
    }
    return videoEntries[0]?.post.id ?? null;
  });

  // Scroll to initial reel on open
  useEffect(() => {
    if (!initialPostId || !scrollContainerRef.current) return;
    const target = scrollContainerRef.current.querySelector(
      `[data-reel-post-id="${CSS.escape(initialPostId)}"]`
    );
    if (target) {
      target.scrollIntoView({ behavior: "auto" });
      setActivePostId(initialPostId);
    }
  }, [initialPostId]);

  // Escape closes reels
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Track active reel via IntersectionObserver
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || videoEntries.length === 0 || typeof IntersectionObserver === "undefined") return;
    const slides = Array.from(container.querySelectorAll<HTMLElement>("[data-reel-post-id]"));
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const id = (entry.target as HTMLElement).getAttribute("data-reel-post-id");
            if (id) setActivePostId(id);
          }
        }
      },
      { root: container, threshold: [0.6] }
    );
    slides.forEach((s) => obs.observe(s));
    return () => obs.disconnect();
  }, [videoEntries]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workout Video Reels"
      className="fixed inset-0 z-[70] bg-black text-white flex flex-col"
    >
      {/* Top overlay header */}
      <div className="absolute inset-x-0 top-0 z-30 flex items-center justify-between px-4 pt-4 pb-2 pointer-events-none">
        <div className="flex items-center gap-2 pointer-events-auto">
          <span className="text-sm font-black uppercase tracking-wider text-white drop-shadow">
            Reels
          </span>
          {videoEntries.length > 0 && (
            <span className="text-[11px] font-bold text-white/70 tabular-nums drop-shadow">
              {videoEntries.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close reels"
          className="pointer-events-auto w-10 h-10 rounded-full bg-black/55 border border-white/20 backdrop-blur-xs flex items-center justify-center text-white hover:bg-black/75 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {videoEntries.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#E10600]/20 border border-[#E10600]/40 flex items-center justify-center">
            <VideoIcon className="w-7 h-7 text-[#E10600]" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-black text-white">No video reels yet</h2>
            <p className="text-xs text-white/70 max-w-xs">
              Share your first workout or form video to kick off vertical swipe reels for the community.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white cursor-pointer"
            >
              Back to Feed
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onCreateVideoPost();
              }}
              className="min-h-[44px] px-5 rounded-xl bg-[#E10600] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
            >
              Post Video
            </button>
          </div>
        </div>
      ) : (
        <div
          ref={scrollContainerRef}
          className="flex-1 w-full overflow-y-auto snap-y snap-mandatory no-scrollbar"
        >
          {videoEntries.map(({ post, videoUrl, posterUrl }) => (
            <ReelSlide
              key={post.id}
              post={post}
              videoUrl={videoUrl}
              posterUrl={posterUrl}
              isActive={activePostId === post.id}
              isMuted={isMuted}
              isLiked={likedPostIds.has(post.id)}
              isBookmarked={bookmarkedPostIds.has(post.id)}
              isFollowing={followingIds.includes(post.userId)}
              isOwner={Boolean(currentUserId && post.userId === currentUserId)}
              likePending={pendingLikeIds.has(post.id)}
              onToggleMute={() => setIsMuted((m) => !m)}
              onToggleLike={onToggleLike}
              onOpenComments={onOpenComments}
              onSharePost={onSharePost}
              onToggleBookmark={onToggleBookmark}
              onToggleFollow={onToggleFollow}
              onOpenAuthorProfile={(uid) => {
                onClose();
                onOpenAuthorProfile(uid);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default SocialVideoReelsModal;
