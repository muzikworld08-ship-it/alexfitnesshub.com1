import React, { useEffect, useRef, useState } from "react";
import {
  Ban,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Flag,
  Heart,
  Link as LinkIcon,
  MessageCircle,
  Mic,
  MoreHorizontal,
  Repeat2,
  Share2,
  ShieldCheck,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  X,
  Activity,
} from "lucide-react";
import {
  formatLocalDate,
  formatLocalTime,
} from "../../services/dateTimeService";
import { formatCardioTimeRange } from "../../utils/cardioAnalytics";
import type { CommunityPost } from "../../types";

interface SocialPostCardProps {
  post: CommunityPost;
  currentUserId?: string;
  isAdmin?: boolean;
  isLiked: boolean;
  isBookmarked: boolean;
  isFollowingAuthor: boolean;
  likePending?: boolean;
  onToggleLike: (post: CommunityPost) => void;
  onOpenComments: (post: CommunityPost) => void;
  onSharePost: (post: CommunityPost) => void;
  onRepostPost?: (post: CommunityPost) => void;
  onToggleBookmark: (post: CommunityPost) => void;
  onEditPost: (post: CommunityPost) => void;
  onDeletePost: (post: CommunityPost) => void;
  onToggleFollow: (authorId: string, authorName: string) => void;
  onReportPost: (post: CommunityPost) => void;
  onBlockAuthor: (authorId: string, authorName: string) => void;
  onOpenAuthorProfile: (authorId: string) => void;
  onOpenChallenge?: (challengeId: string) => void;
  onOpenImageLightbox?: (urls: string[], index: number) => void;
}

function formatPostTimestamp(iso?: string): string {
  if (!iso) return "";
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return "";
    const diffMs = Date.now() - dt.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return "Just now";
    if (diffMin < 60) return `${diffMin}m ago • ${formatLocalTime(iso)}`;
    const diffHrs = Math.floor(diffMin / 60);
    if (diffHrs < 24) return `${diffHrs}h ago • ${formatLocalTime(iso)}`;
    return `${formatLocalDate(iso)} • ${formatLocalTime(iso)}`;
  } catch {
    return "";
  }
}

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec)) return "Voice Note";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export const SocialPostCard = React.memo(function SocialPostCard({
  post,
  currentUserId,
  isAdmin = false,
  isLiked,
  isBookmarked,
  isFollowingAuthor,
  likePending = false,
  onToggleLike,
  onOpenComments,
  onSharePost,
  onRepostPost,
  onToggleBookmark,
  onEditPost,
  onDeletePost,
  onToggleFollow,
  onReportPost,
  onBlockAuthor,
  onOpenAuthorProfile,
  onOpenChallenge,
  onOpenImageLightbox,
}: SocialPostCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedText, setExpandedText] = useState(false);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const lastTapRef = useRef<number>(0);
  const singleTapTimerRef = useRef<number | null>(null);

  const isCardioAutoPost = Boolean(post.cardioMeta);
  const isOwner = Boolean(currentUserId && post.userId === currentUserId);
  const canEdit = isOwner && !isCardioAutoPost;
  const canDelete = (isOwner || isAdmin) && !isCardioAutoPost;

  const images =
    Array.isArray(post.mediaUrls) && post.mediaUrls.length > 0
      ? post.mediaUrls.filter(Boolean)
      : post.imageUrl
      ? [post.imageUrl]
      : [];

  useEffect(() => {
    if (activeImageIdx >= images.length) {
      setActiveImageIdx(0);
    }
  }, [images.length, activeImageIdx]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [menuOpen]);

  const initial = (post.userDisplayName || post.userUsername || "A").charAt(0).toUpperCase();
  const handle = post.userUsername ? `@${post.userUsername.replace(/^@+/, "")}` : null;
  const likeCount = Math.max(0, post.likeCount ?? post.likes?.length ?? 0);
  const commentCount = Math.max(0, post.commentCount ?? post.comments?.length ?? 0);
  const shareCount = Math.max(0, post.sharesCount ?? 0);
  const repostCount = Math.max(0, post.repostsCount ?? 0);
  const isLongCaption = (post.content || "").length > 260;

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
      }
    };
  }, []);

  const triggerDoubleTapLike = () => {
    if (isCardioAutoPost) return;
    setHeartBurst(true);
    window.setTimeout(() => setHeartBurst(false), 750);
    if (!isLiked && !likePending) {
      onToggleLike(post);
    }
  };

  const handleMediaTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      if (singleTapTimerRef.current) {
        window.clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastTapRef.current = 0;
      triggerDoubleTapLike();
      return;
    }
    lastTapRef.current = now;
    if (singleTapTimerRef.current) {
      window.clearTimeout(singleTapTimerRef.current);
    }
    singleTapTimerRef.current = window.setTimeout(() => {
      singleTapTimerRef.current = null;
      onOpenImageLightbox?.(images, activeImageIdx);
    }, 260);
  };

  const formatCardioDuration = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (hrs > 0) return `${hrs}h ${mins}m`;
    return `${mins}:${String(rem).padStart(2, "0")}`;
  };

  const formatPace = (secPerKm?: number) => {
    if (!secPerKm || !Number.isFinite(secPerKm) || secPerKm <= 0) return "--";
    const m = Math.floor(secPerKm / 60);
    const s = Math.floor(secPerKm % 60);
    return `${m}:${String(s).padStart(2, "0")}/km`;
  };

  const handleCopyPostLink = async () => {
    const url = `${window.location.origin}/?view=home&post=${post.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {}
    setMenuOpen(false);
  };

  return (
    <article
      id={`social-post-${post.id}`}
      onDoubleClick={() => {
        if (images.length === 0) triggerDoubleTapLike();
      }}
      className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl shadow-xs overflow-visible transition-colors relative"
    >
      {/* Reposted Banner */}
      {post.repostedFrom && (
        <div className="px-4 pt-3 pb-0 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--fg-muted)]">
          <Repeat2 className="w-3.5 h-3.5 text-[#E10600]" />
          <span>
            Reposted from{" "}
            <strong className="text-[var(--fg)]">{post.repostedFrom.userDisplayName}</strong>
          </span>
        </div>
      )}

      {/* Post Header */}
      <div className="px-4 pt-4 pb-2.5 flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onOpenAuthorProfile(post.userId)}
            aria-label={`View ${post.userDisplayName}'s profile`}
            className="shrink-0 rounded-full focus:outline-none focus:ring-2 focus:ring-[var(--primary)] cursor-pointer"
          >
            {post.userPhotoUrl ? (
              <img
                src={post.userPhotoUrl}
                alt={post.userDisplayName}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover border border-[var(--line)]"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-[var(--primary)] text-white font-black text-sm flex items-center justify-center">
                {initial}
              </div>
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onOpenAuthorProfile(post.userId)}
                className="text-sm font-bold text-[var(--fg)] hover:underline truncate max-w-full text-left cursor-pointer"
              >
                {post.userDisplayName || "Athlete"}
              </button>
              {(post.authorVerified || post.authorTier === "premium" || post.authorTier === "admin") && (
                <ShieldCheck
                  aria-label="Verified athlete"
                  className="w-3.5 h-3.5 text-[#D4AF37] shrink-0"
                />
              )}
              {handle && (
                <span className="text-xs font-medium text-[var(--fg-muted)] truncate">
                  {handle}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-[var(--fg-muted)] mt-0.5 flex-wrap">
              <time dateTime={post.createdAt}>{formatPostTimestamp(post.createdAt)}</time>
              {post.isEdited && <span>(edited)</span>}
              <span>•</span>
              <span className="font-semibold text-[var(--primary)]">{post.category}</span>
            </div>
          </div>
        </div>

        {/* Inline Quick Follow + More Menu */}
        <div className="flex items-center gap-1 shrink-0 relative" ref={menuContainerRef}>
          {currentUserId && !isOwner && !isFollowingAuthor && (
            <button
              type="button"
              onClick={() => onToggleFollow(post.userId, post.userDisplayName)}
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-xl bg-[var(--primary)]/10 hover:bg-[var(--primary)]/20 text-[var(--primary)] text-xs font-bold cursor-pointer transition whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>Follow</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Post options"
            aria-expanded={menuOpen}
            className="w-10 h-10 rounded-full hover:bg-[var(--surface-2)] text-[var(--fg-muted)] hover:text-[var(--fg)] flex items-center justify-center transition cursor-pointer"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-11 z-40 w-52 max-w-[calc(100vw-2rem)] rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-2xl py-1.5 overflow-hidden"
            >
              {canEdit && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onEditPost(post);
                  }}
                  className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-2)] flex items-center gap-2.5 cursor-pointer"
                >
                  <Edit3 className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
                  <span>Edit Post</span>
                </button>
              )}

              {canDelete && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onDeletePost(post);
                  }}
                  className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-[#E10600] hover:bg-red-500/10 flex items-center gap-2.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Delete Post</span>
                </button>
              )}

              {currentUserId && !isOwner && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onToggleFollow(post.userId, post.userDisplayName);
                  }}
                  className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-2)] flex items-center gap-2.5 cursor-pointer"
                >
                  {isFollowingAuthor ? (
                    <>
                      <UserCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span>Unfollow Athlete</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4 text-[var(--primary)] shrink-0" />
                      <span>Follow Athlete</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  onToggleBookmark(post);
                }}
                className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-2)] flex items-center gap-2.5 cursor-pointer"
              >
                <Bookmark className={`w-4 h-4 shrink-0 ${isBookmarked ? "text-amber-500 fill-amber-500" : "text-[var(--fg-muted)]"}`} />
                <span>{isBookmarked ? "Remove Bookmark" : "Bookmark Post"}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => void handleCopyPostLink()}
                className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-2)] flex items-center gap-2.5 cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>Link Copied</span>
                  </>
                ) : (
                  <>
                    <LinkIcon className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
                    <span>Copy Link</span>
                  </>
                )}
              </button>

              {!isOwner && (
                <>
                  <div className="my-1 border-t border-[var(--line)]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onReportPost(post);
                    }}
                    className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Flag className="w-4 h-4 shrink-0" />
                    <span>Report Post</span>
                  </button>

                  {currentUserId && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onBlockAuthor(post.userId, post.userDisplayName);
                      }}
                      className="w-full min-h-[42px] px-3.5 py-2 text-left text-xs font-semibold text-[#E10600] hover:bg-red-500/10 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Ban className="w-4 h-4 shrink-0" />
                      <span>Block Athlete</span>
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Linked Challenge Row */}
      {post.challengeTitle && (
        <div className="px-4 pb-2">
          <button
            type="button"
            onClick={() => {
              if (post.challengeId && onOpenChallenge) {
                onOpenChallenge(post.challengeId);
              }
            }}
            className="w-full px-3 py-2 rounded-xl bg-[var(--surface-2)] border border-[var(--line)] hover:border-[var(--primary)]/45 flex items-center justify-between gap-2 text-left transition cursor-pointer"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Trophy className="w-4 h-4 text-amber-500 shrink-0" />
              <span className="text-xs font-bold text-[var(--fg)] truncate">
                {post.challengeTitle}
              </span>
            </span>
            {post.challengeDayNumber ? (
              <span className="text-[11px] font-mono font-bold text-[var(--primary)] shrink-0">
                Day {post.challengeDayNumber}
              </span>
            ) : null}
          </button>
        </div>
      )}

      {/* Caption */}
      {post.content && (
        <div className="px-4 pb-3">
          <p className="text-[14.5px] leading-relaxed text-[var(--fg)] whitespace-pre-wrap break-words afh-selectable">
            {isLongCaption && !expandedText
              ? `${post.content.slice(0, 260).trimEnd()}...`
              : post.content}
          </p>
          {isLongCaption && (
            <button
              type="button"
              onClick={() => setExpandedText((v) => !v)}
              className="mt-1 text-xs font-bold text-[var(--fg-muted)] hover:text-[var(--fg)] cursor-pointer"
            >
              {expandedText ? "Show less" : "Read more"}
            </button>
          )}
        </div>
      )}

      {/* Strength Workout Result Card (TORVA Style) */}
      {(post.strengthResult || post.workoutMeta || (post.category === "Workout Result" && !post.cardioMeta)) && (
        <div className="px-4 pb-3">
          <div className="rounded-2xl border border-[var(--primary)]/30 bg-gradient-to-br from-[#18181D] to-[#0E0E12] p-4 text-white shadow-lg space-y-3">
            {/* PR Badge & Exercise Name */}
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#E10600]/15 text-[#E10600] text-[10px] font-black uppercase tracking-wider mb-1.5">
                  <Trophy className="w-3 h-3 text-amber-400 fill-amber-400" />
                  <span>{post.strengthResult?.prBadge || "New PR"}</span>
                </span>
                <h4 className="text-base sm:text-lg font-black tracking-tight text-white">
                  {post.strengthResult?.exerciseName || post.workoutMeta?.exerciseName || "Strength Workout"}
                </h4>
              </div>
              {(post.strengthResult?.prText || post.strengthResult?.weightLiftedKg) && (
                <div className="text-right">
                  <span className="block text-[10px] font-mono text-neutral-400 uppercase">1RM / Weight</span>
                  <span className="text-base sm:text-lg font-black text-amber-400 tabular-nums">
                    {post.strengthResult?.prText || `${post.strengthResult?.weightLiftedKg} kg`}
                  </span>
                </div>
              )}
            </div>

            {/* Metrics Grid: Tonnage, Time, Calories */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">Tonnage</p>
                <p className="text-sm sm:text-base font-black text-white tabular-nums mt-0.5">
                  {post.strengthResult?.tonnageKg || post.workoutMeta?.tonnageKg
                    ? `${(post.strengthResult?.tonnageKg || post.workoutMeta?.tonnageKg || 0).toLocaleString()} kg`
                    : "12,450 kg"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">Time</p>
                <p className="text-sm sm:text-base font-black text-white tabular-nums mt-0.5">
                  {post.strengthResult?.durationSec || post.workoutMeta?.durationSec
                    ? formatCardioDuration(post.strengthResult?.durationSec || post.workoutMeta?.durationSec || 0)
                    : "1h 05m"}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-neutral-400">Calories</p>
                <p className="text-sm sm:text-base font-black text-white tabular-nums mt-0.5">
                  ~{post.strengthResult?.caloriesBurned || post.workoutMeta?.caloriesBurned || 380} kcal
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cardio Activity Stats Bar */}
      {post.cardioMeta && (
        <div className="px-4 pb-3">
          <div className="rounded-2xl border border-[#E10600]/25 bg-[#E10600]/5 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#E10600] mb-2">
              <Activity className="w-3.5 h-3.5" />
              <span>{post.cardioMeta.activityType}</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <p className="text-[10px] uppercase tracking-wide text-[var(--fg-muted)]">Distance</p>
                <p className="text-sm font-black text-[var(--fg)] tabular-nums">
                  {post.cardioMeta.distanceKm.toFixed(2)} km
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wide text-[var(--fg-muted)]">Time</p>
                <p className="text-sm font-black text-[var(--fg)] tabular-nums">
                  {formatCardioDuration(post.cardioMeta.movingTimeSec)}
                </p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wide text-[var(--fg-muted)]">
                  {post.cardioMeta.avgPaceSecPerKm ? "Pace" : "Burn"}
                </p>
                <p className="text-sm font-black text-[var(--fg)] tabular-nums">
                  {post.cardioMeta.avgPaceSecPerKm
                    ? formatPace(post.cardioMeta.avgPaceSecPerKm)
                    : `${Math.round(post.cardioMeta.caloriesBurned)} kcal`}
                </p>
              </div>
            </div>
            {(post.cardioMeta.localStartTimeLabel || post.cardioMeta.startTime) && (
              <p className="mt-2 pt-2 border-t border-[#E10600]/15 text-[10px] font-mono text-[var(--fg-muted)]">
                {post.cardioMeta.localStartTimeLabel && post.cardioMeta.localEndTimeLabel
                  ? `${post.cardioMeta.localStartTimeLabel.replace(/\s*\([^)]+\)\s*$/, "")} – ${post.cardioMeta.localEndTimeLabel}`
                  : formatCardioTimeRange(
                      post.cardioMeta.startTime,
                      post.cardioMeta.endTime,
                      post.cardioMeta.userTimeZone
                    )}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Media: Multi-Photo Carousel or Single Aspect-Safe Image (Double-tap to Like) */}
      {images.length > 0 && (
        <div className="px-4 pb-3">
          <div className="relative w-full rounded-2xl overflow-hidden border border-[var(--line)] bg-black/5 dark:bg-black/40 select-none">
            <button
              type="button"
              onClick={handleMediaTap}
              onDoubleClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                triggerDoubleTapLike();
              }}
              className="block w-full cursor-pointer focus:outline-none relative"
              aria-label={`View photo ${activeImageIdx + 1} of ${images.length}. Double tap to like`}
            >
              <img
                src={images[activeImageIdx]}
                alt={`${post.userDisplayName} workout post media ${activeImageIdx + 1}`}
                loading="lazy"
                decoding="async"
                className="w-full max-h-[480px] object-contain mx-auto bg-black/5 dark:bg-black/50"
              />
              {heartBurst && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/10"
                >
                  <Heart className="w-24 h-24 text-[#E10600] fill-[#E10600] drop-shadow-2xl animate-ping" />
                </div>
              )}
            </button>

            {images.length > 1 && (
              <>
                <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/70 text-white text-[11px] font-mono font-bold pointer-events-none">
                  {activeImageIdx + 1}/{images.length}
                </span>

                {activeImageIdx > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveImageIdx((i) => Math.max(0, i - 1))}
                    aria-label="Previous photo"
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/70 hover:bg-black/90 text-white flex items-center justify-center cursor-pointer shadow"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}

                {activeImageIdx < images.length - 1 && (
                  <button
                    type="button"
                    onClick={() => setActiveImageIdx((i) => Math.min(images.length - 1, i + 1))}
                    aria-label="Next photo"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/70 hover:bg-black/90 text-white flex items-center justify-center cursor-pointer shadow"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                )}

                <div className="flex items-center justify-center gap-1.5 py-2 bg-[var(--surface-2)]">
                  {images.map((url, idx) => (
                    <button
                      key={`${url}_${idx}`}
                      type="button"
                      onClick={() => setActiveImageIdx(idx)}
                      aria-label={`Show image ${idx + 1}`}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        idx === activeImageIdx
                          ? "w-5 bg-[var(--primary)]"
                          : "w-1.5 bg-[var(--fg-muted)]/40"
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Media: Short Video */}
      {post.videoUrl && (
        <div className="px-4 pb-3">
          <div className="rounded-2xl overflow-hidden border border-[var(--line)] bg-black">
            <video
              src={post.videoUrl}
              controls
              playsInline
              preload="metadata"
              className="w-full max-h-[460px] object-contain"
            />
          </div>
        </div>
      )}

      {/* Media: Voice Note */}
      {post.audioUrl && (
        <div className="px-4 pb-3">
          <div className="p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--line)] space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-[var(--fg)]">
              <span className="flex items-center gap-1.5">
                <Mic className="w-3.5 h-3.5 text-amber-500" />
                <span>Athlete Voice Note</span>
              </span>
              <span className="font-mono text-[11px] text-[var(--fg-muted)]">
                {formatDuration(post.audioDurationSec)}
              </span>
            </div>
            <audio src={post.audioUrl} controls preload="metadata" className="w-full h-10" />
          </div>
        </div>
      )}

      {/* Footer Engagement Bar */}
      <div className="px-3 sm:px-4 py-2 border-t border-[var(--line)] flex items-center justify-between gap-1">
        <div className="flex items-center gap-0.5 sm:gap-1.5 min-w-0">
          {!isCardioAutoPost && (
            <button
              type="button"
              onClick={() => onToggleLike(post)}
              disabled={likePending}
              aria-pressed={isLiked}
              aria-label={isLiked ? "Unlike post" : "Like post"}
              className={`min-h-[44px] px-2 sm:px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-bold transition cursor-pointer disabled:opacity-70 ${
                isLiked
                  ? "text-[#E10600] bg-[#E10600]/10"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface-2)]"
              }`}
            >
              <Heart className={`w-4 h-4 shrink-0 ${isLiked ? "fill-[#E10600]" : ""}`} />
              <span className="tabular-nums">{likeCount}</span>
            </button>
          )}

          {!isCardioAutoPost && (
            <button
              type="button"
              onClick={() => onOpenComments(post)}
              aria-label={`Comments (${commentCount})`}
              className="min-h-[44px] px-2 sm:px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-bold text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface-2)] transition cursor-pointer"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span className="tabular-nums">{commentCount}</span>
            </button>
          )}

          {onRepostPost && (
            <button
              type="button"
              onClick={() => onRepostPost(post)}
              aria-label={`Repost (${repostCount})`}
              className="min-h-[44px] px-2 sm:px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-bold text-[var(--fg-muted)] hover:text-[#E10600] hover:bg-[#E10600]/10 transition cursor-pointer"
            >
              <Repeat2 className="w-4 h-4 shrink-0" />
              {repostCount > 0 && <span className="tabular-nums">{repostCount}</span>}
            </button>
          )}

          <button
            type="button"
            onClick={() => onSharePost(post)}
            aria-label="Share post"
            className="min-h-[44px] px-2 sm:px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-bold text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface-2)] transition cursor-pointer"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            {shareCount > 0 && <span className="tabular-nums">{shareCount}</span>}
          </button>
        </div>

        <button
          type="button"
          onClick={() => onToggleBookmark(post)}
          aria-pressed={isBookmarked}
          aria-label={isBookmarked ? "Remove bookmark" : "Bookmark post"}
          className={`min-h-[44px] min-w-[44px] px-2.5 rounded-xl flex items-center justify-center transition cursor-pointer ${
            isBookmarked
              ? "text-amber-500 bg-amber-500/12"
              : "text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--surface-2)]"
          }`}
        >
          <Bookmark className={`w-4 h-4 ${isBookmarked ? "fill-amber-500" : ""}`} />
        </button>
      </div>
    </article>
  );
});

export function ImageLightboxModal({
  images,
  initialIndex,
  onClose,
}: {
  images: string[];
  initialIndex: number;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(initialIndex);

  useEffect(() => {
    setIdx(initialIndex);
  }, [initialIndex]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") setIdx((i) => Math.max(0, i - 1));
      if (e.key === "ArrowRight") setIdx((i) => Math.min(images.length - 1, i + 1));
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [images.length, onClose]);

  if (images.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/95 flex flex-col justify-between p-4"
      onClick={onClose}
    >
      <div className="flex items-center justify-between text-white">
        <span className="text-xs font-mono font-bold">
          {idx + 1} / {images.length}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close image viewer"
          className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div
        className="flex-1 min-h-0 flex items-center justify-center relative"
        onClick={(e) => e.stopPropagation()}
      >
        {images.length > 1 && idx > 0 && (
          <button
            type="button"
            onClick={() => setIdx((i) => Math.max(0, i - 1))}
            aria-label="Previous image"
            className="absolute left-2 w-10 h-10 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <img
          src={images[idx]}
          alt={`Photo ${idx + 1}`}
          className="max-h-[82dvh] max-w-full rounded-xl object-contain"
        />

        {images.length > 1 && idx < images.length - 1 && (
          <button
            type="button"
            onClick={() => setIdx((i) => Math.min(images.length - 1, i + 1))}
            aria-label="Next image"
            className="absolute right-2 w-10 h-10 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      <div />
    </div>
  );
}

export default SocialPostCard;
