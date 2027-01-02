import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Ban,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Edit3,
  Flame,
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
  Utensils,
  Zap,
} from "lucide-react";
import { formatLocalDate, formatLocalTime } from "../../services/dateTimeService";
import { formatCardioTimeRange } from "../../utils/cardioAnalytics";
import {
  formatFeedRelativeDate,
  formatManualTimeLabel,
  formatStatWithCommas,
  isSamplePost,
} from "../../utils/socialPostStats";
import type { CommunityPost } from "../../types";

interface SocialPostCardProps {
  post: CommunityPost;
  currentUserId?: string;
  isAdmin?: boolean;
  isLiked: boolean;
  isBookmarked: boolean;
  isFollowingAuthor: boolean;
  likePending?: boolean;
  previewMode?: boolean;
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
  onOpenReels?: (post: CommunityPost) => void;
}

function getWorkoutTypeIcon(workoutType?: string) {
  const lower = String(workoutType || "").toLowerCase();
  if (lower.includes("cardio") || lower.includes("run") || lower.includes("walk") || lower.includes("cycl")) {
    return <Activity className="w-3 h-3 text-[#8E8E93] shrink-0" />;
  }
  if (lower.includes("hiit") || lower.includes("cross")) {
    return <Zap className="w-3 h-3 text-[#8E8E93] shrink-0" />;
  }
  if (lower.includes("nutrit") || lower.includes("meal")) {
    return <Utensils className="w-3 h-3 text-[#8E8E93] shrink-0" />;
  }
  return <Dumbbell className="w-3 h-3 text-[#8E8E93] shrink-0" />;
}

function formatSecondsDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return "";
  const totalMin = Math.round(sec / 60);
  if (totalMin < 60) return `${Math.max(1, totalMin)}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatPace(secPerKm?: number): string {
  if (!secPerKm || !Number.isFinite(secPerKm) || secPerKm <= 0) return "";
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}:${String(s).padStart(2, "0")}/km`;
}

function formatVoiceDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec)) return "Voice Note";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function isVideoUrl(url: string): boolean {
  return (
    /\.(mp4|webm|mov|m4v|3gp|ogg|ogv|mpeg)(\?|$)/i.test(url) ||
    /\/videos(%2F|\/)/i.test(url) ||
    url.startsWith("data:video/")
  );
}

export const SocialPostCard = React.memo(function SocialPostCard({
  post,
  currentUserId,
  isAdmin = false,
  isLiked,
  isBookmarked,
  isFollowingAuthor,
  likePending = false,
  previewMode = false,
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
  onOpenReels,
}: SocialPostCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedText, setExpandedText] = useState(false);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const [failedMediaUrls, setFailedMediaUrls] = useState<Set<string>>(() => new Set());
  const [retryNonceMap, setRetryNonceMap] = useState<Record<string, number>>({});

  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const mediaContainerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const lastTapRef = useRef<number>(0);
  const singleClickTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (singleClickTimerRef.current) window.clearTimeout(singleClickTimerRef.current);
    };
  }, []);

  const sample = isSamplePost(post);
  const isCardioAutoPost = Boolean(post.cardioMeta);
  const isOwner = Boolean(!sample && currentUserId && post.userId === currentUserId);
  const canEdit = isOwner && !isCardioAutoPost && !previewMode;
  const canDelete = (isOwner || isAdmin) && !isCardioAutoPost && !sample && !previewMode;

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (ev: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(ev.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [menuOpen]);

  // Build unified mixed media list (supports up to 8 reorderable photos/videos with optional thumbnails/posters)
  const mediaList = useMemo<
    Array<{ url: string; type: "image" | "video"; thumbUrl?: string; posterUrl?: string }>
  >(() => {
    if (Array.isArray(post.mediaItems) && post.mediaItems.length > 0) {
      return post.mediaItems.filter((m) => m && m.url).slice(0, 8);
    }
    const items: Array<{ url: string; type: "image" | "video"; thumbUrl?: string; posterUrl?: string }> = [];
    if (Array.isArray(post.mediaUrls) && post.mediaUrls.length > 0) {
      post.mediaUrls.forEach((u) => {
        if (u) items.push({ url: u, type: isVideoUrl(u) ? "video" : "image" });
      });
    } else if (post.imageUrl) {
      items.push({ url: post.imageUrl, type: isVideoUrl(post.imageUrl) ? "video" : "image" });
    }
    if (post.videoUrl && !items.some((i) => i.url === post.videoUrl)) {
      items.push({ url: post.videoUrl, type: "video" });
    }
    return items.slice(0, 8);
  }, [post.mediaItems, post.mediaUrls, post.imageUrl, post.videoUrl]);

  const safeSlideIdx = Math.min(activeSlideIdx, Math.max(0, mediaList.length - 1));
  const currentMedia = mediaList[safeSlideIdx];

  // Auto-pause feed video when scrolled out of the viewport to save bandwidth & battery
  useEffect(() => {
    if (currentMedia?.type !== "video") return;
    const container = mediaContainerRef.current;
    const videoEl = videoRef.current;
    if (!container || !videoEl || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting && !videoEl.paused) {
          try {
            videoEl.pause();
          } catch {}
        }
      },
      { threshold: 0.2 }
    );
    obs.observe(container);
    return () => obs.disconnect();
  }, [currentMedia?.type, currentMedia?.url]);

  const markMediaFailed = (url: string) => {
    setFailedMediaUrls((prev) => {
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  };

  const retryFailedMedia = (url: string) => {
    setFailedMediaUrls((prev) => {
      const next = new Set(prev);
      next.delete(url);
      return next;
    });
    setRetryNonceMap((prev) => ({ ...prev, [url]: (prev[url] || 0) + 1 }));
  };

  // Resolve PRs (prefer manual user-entered PRs verbatim; fallback to verified strength/workout PRs)
  const prList = useMemo<Array<{ exerciseName: string; oneRmLabel: string }>>(() => {
    if (Array.isArray(post.manualPRs) && post.manualPRs.length > 0) {
      return post.manualPRs
        .filter((p) => p && p.exerciseName && p.oneRmKg > 0)
        .map((p) => ({
          exerciseName: p.exerciseName,
          oneRmLabel: formatStatWithCommas(p.oneRmKg),
        }));
    }
    if (post.strengthResult?.prBadge && post.strengthResult?.exerciseName) {
      return [
        {
          exerciseName: post.strengthResult.exerciseName,
          oneRmLabel: post.strengthResult.weightLiftedKg
            ? formatStatWithCommas(post.strengthResult.weightLiftedKg)
            : "",
        },
      ];
    }
    if (Array.isArray(post.workoutMeta?.personalRecords) && post.workoutMeta.personalRecords.length > 0) {
      return post.workoutMeta.personalRecords
        .filter((p) => p && p.exerciseName)
        .map((p) => ({
          exerciseName: p.exerciseName,
          oneRmLabel: String(p.valueDisplay || "").replace(/\s*kg$/i, ""),
        }));
    }
    return [];
  }, [post.manualPRs, post.strengthResult, post.workoutMeta?.personalRecords]);

  // Active PR shown in top overlay (cycles smoothly if multiple PRs match carousel slide)
  const activePr = prList.length > 0 ? prList[safeSlideIdx % prList.length] : null;
  const hasPrOverlay = prList.length > 0;

  // Bottom 3 stat columns — strictly show only entered/verified non-empty values
  const bottomStats = useMemo<Array<{ label: string; value: string; unit: string }>>(() => {
    const out: Array<{ label: string; value: string; unit: string }> = [];
    const ms = post.manualStats;

    if (ms) {
      if (typeof ms.tonnageKg === "number" && Number.isFinite(ms.tonnageKg) && ms.tonnageKg > 0) {
        out.push({ label: "TONNAGE", value: formatStatWithCommas(ms.tonnageKg), unit: "kg" });
      }
      const timeStr = formatManualTimeLabel(ms);
      if (timeStr) {
        out.push({ label: "TIME", value: timeStr, unit: "" });
      }
      if (typeof ms.calories === "number" && Number.isFinite(ms.calories) && ms.calories > 0) {
        out.push({ label: "CALORIES", value: formatStatWithCommas(Math.round(ms.calories)), unit: "kcal" });
      }
      return out;
    }

    if (post.cardioMeta) {
      const distKm = Number(post.cardioMeta.distanceKm);
      if (Number.isFinite(distKm) && distKm > 0) {
        out.push({ label: "DISTANCE", value: distKm.toFixed(2), unit: "km" });
      }
      const dur = formatSecondsDuration(post.cardioMeta.movingTimeSec);
      if (dur) out.push({ label: "TIME", value: dur, unit: "" });
      const pace = formatPace(post.cardioMeta.avgPaceSecPerKm);
      if (pace) out.push({ label: "PACE", value: pace, unit: "" });
      else if (Number(post.cardioMeta.caloriesBurned) > 0) {
        out.push({ label: "CALORIES", value: formatStatWithCommas(Math.round(Number(post.cardioMeta.caloriesBurned))), unit: "kcal" });
      }
      return out;
    }

    const sr = post.strengthResult;
    const wm = post.workoutMeta;
    const ton = sr?.tonnageKg ?? wm?.tonnageKg;
    const durSec = sr?.durationSec ?? wm?.durationSec;
    const cal = sr?.caloriesBurned ?? wm?.caloriesBurned;
    if (typeof ton === "number" && ton > 0) {
      out.push({ label: "TONNAGE", value: formatStatWithCommas(ton), unit: "kg" });
    }
    const durStr = formatSecondsDuration(durSec);
    if (durStr) out.push({ label: "TIME", value: durStr, unit: "" });
    if (typeof cal === "number" && cal > 0) {
      out.push({ label: "CALORIES", value: formatStatWithCommas(Math.round(cal)), unit: "kcal" });
    }
    return out;
  }, [post.manualStats, post.cardioMeta, post.strengthResult, post.workoutMeta]);

  const hasBottomOverlay = bottomStats.length > 0;
  const hasAnyOverlay = hasPrOverlay || hasBottomOverlay || mediaList.length > 1;

  const usernameHandle = post.userUsername
    ? `@${post.userUsername.replace(/^@/, "")}`
    : `@${String(post.userDisplayName || "athlete").toLowerCase().replace(/[^a-z0-9_]+/g, "_")}`;

  const workoutTypeLabel =
    post.workoutType ||
    (post.cardioMeta
      ? "Cardio"
      : post.category && post.category !== "General Discussion"
      ? post.category
      : "Strength");

  const relativeDateLabel = formatFeedRelativeDate(post.createdAt);
  const fullLocalTime = post.createdAt ? `${formatLocalDate(post.createdAt)} · ${formatLocalTime(post.createdAt)}` : "";

  const badgeTitle =
    post.authorBadgeTitle ||
    (post.authorTier === "admin"
      ? "COACH"
      : post.authorTier === "premium" || post.authorVerified
      ? "PRO ATHLETE"
      : "");
  const badgeVariant: "silver" | "gold" =
    post.authorBadgeVariant || (post.authorTier === "admin" || post.authorTier === "premium" ? "gold" : "silver");

  const likeCount = Math.max(0, Number(post.likeCount) || 0);
  const commentCount = Math.max(0, Number(post.commentCount) || 0);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStartXRef.current;
    const dy = e.changedTouches[0].clientY - touchStartYRef.current;
    touchStartXRef.current = null;
    touchStartYRef.current = null;

    if (mediaList.length > 1 && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) {
        setActiveSlideIdx((prev) => Math.min(mediaList.length - 1, prev + 1));
      } else {
        setActiveSlideIdx((prev) => Math.max(0, prev - 1));
      }
      return;
    }

    // Double-tap to like
    const now = Date.now();
    if (now - lastTapRef.current < 280 && !previewMode && !sample) {
      if (singleClickTimerRef.current) {
        window.clearTimeout(singleClickTimerRef.current);
        singleClickTimerRef.current = null;
      }
      if (!isLiked) onToggleLike(post);
      setHeartBurst(true);
      window.setTimeout(() => setHeartBurst(false), 680);
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;
  };

  const triggerDoubleTapLike = () => {
    if (previewMode || sample) return;
    if (singleClickTimerRef.current) {
      window.clearTimeout(singleClickTimerRef.current);
      singleClickTimerRef.current = null;
    }
    if (!isLiked) onToggleLike(post);
    setHeartBurst(true);
    window.setTimeout(() => setHeartBurst(false), 680);
  };

  const handleCopyLink = () => {
    try {
      const shareUrl = `${window.location.origin}/?view=community&post=${encodeURIComponent(post.id)}`;
      void navigator.clipboard?.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {}
    setMenuOpen(false);
  };

  const likedPreview = Array.isArray(post.likedByPreview) ? post.likedByPreview.slice(0, 3) : [];
  const captionText = String(post.content || "").trim();
  const isLongCaption = captionText.length > 125;

  const cardioTimeRange = post.cardioMeta
    ? formatCardioTimeRange(
        post.cardioMeta.startTime,
        post.cardioMeta.endTime,
        post.cardioMeta.userTimeZone
      )
    : "";

  return (
    <article
      id={`social-post-${post.id}`}
      style={{ contentVisibility: "auto", containIntrinsicSize: "0 540px" }}
      className="w-full bg-[#1E1E20] text-white border-b border-white/10"
    >
      {/* Repost Attribution */}
      {post.repostedFrom && (
        <div className="px-4 pt-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#8E8E93]">
          <Repeat2 className="w-3.5 h-3.5 text-[#F5A623]" />
          <span>Reposted from {post.repostedFrom.userDisplayName}</span>
        </div>
      )}

      {/* 1. HEADER */}
      <div className="px-4 pt-3.5 pb-2.5 flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {/* Avatar + Trophy Badge + Optional Streak */}
          <button
            type="button"
            onClick={() => !previewMode && !sample && onOpenAuthorProfile(post.userId)}
            className="relative shrink-0 cursor-pointer"
          >
            {post.userPhotoUrl ? (
              <img
                src={post.userPhotoUrl}
                alt={post.userDisplayName}
                className="w-11 h-11 rounded-full object-cover border border-white/15 bg-[#121214]"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-[#2C2C2E] border border-white/15 flex items-center justify-center text-sm font-black text-white">
                {String(post.userDisplayName || "A").slice(0, 1).toUpperCase()}
              </div>
            )}
            {(hasPrOverlay || post.authorVerified || post.authorTier === "premium" || post.authorTier === "admin") && (
              <span
                title="Achievement"
                className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#1E1E20] border border-[#F5A623]/70 flex items-center justify-center shadow"
              >
                <Trophy className="w-2.5 h-2.5 text-[#F5A623]" />
              </span>
            )}
            {typeof post.authorStreakDays === "number" && post.authorStreakDays >= 3 && (
              <span
                title={`${post.authorStreakDays}-day streak`}
                className="absolute -top-1 -right-1.5 px-1 py-0.2 rounded-full bg-[#E10600] text-white text-[8px] font-black flex items-center gap-0.5 leading-tight border border-[#1E1E20]"
              >
                <Flame className="w-2 h-2 fill-current" />
                {post.authorStreakDays}
              </span>
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center flex-wrap gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => !previewMode && !sample && onOpenAuthorProfile(post.userId)}
                className="text-[14px] font-bold text-white truncate hover:underline cursor-pointer"
              >
                {usernameHandle}
              </button>
              {badgeTitle && (
                <span
                  className={
                    badgeVariant === "gold"
                      ? "px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-[#141416] text-[#F5A623] border border-[#F5A623]/55 shadow-[0_0_10px_rgba(245,166,35,0.28)] shrink-0"
                      : "px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-[#D1D5DB]/15 text-[#E5E7EB] border border-white/25 shrink-0"
                  }
                >
                  {badgeTitle}
                </span>
              )}
              {post.isEdited && (
                <span className="text-[10px] text-[#8E8E93] font-medium">· edited</span>
              )}
            </div>
            <div
              className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-[12px] text-[#A1A1AA] mt-0.5"
              title={relativeDateLabel ? `${fullLocalTime} (${relativeDateLabel})` : fullLocalTime}
            >
              {getWorkoutTypeIcon(workoutTypeLabel)}
              <span className="font-medium">{workoutTypeLabel}</span>
              {fullLocalTime ? (
                <>
                  <span>·</span>
                  <time
                    dateTime={(() => {
                      if (!post.createdAt) return undefined;
                      const raw = post.createdAt as unknown;
                      const d =
                        typeof raw === "object" && raw !== null && typeof (raw as { toDate?: () => Date }).toDate === "function"
                          ? (raw as { toDate: () => Date }).toDate()
                          : typeof raw === "object" && raw !== null && typeof (raw as { seconds?: number }).seconds === "number"
                            ? new Date((raw as { seconds: number }).seconds * 1000)
                            : new Date(raw as string | number | Date);
                      return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
                    })()}
                    className="tabular-nums text-[#B4B4BC]"
                  >
                    {fullLocalTime}
                  </time>
                </>
              ) : relativeDateLabel ? (
                <>
                  <span>·</span>
                  <span>{relativeDateLabel}</span>
                </>
              ) : null}
              {cardioTimeRange && (
                <>
                  <span>·</span>
                  <span className="tabular-nums">{cardioTimeRange}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Overflow menu */}
        {!previewMode && (
          <div className="relative shrink-0" ref={menuContainerRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Post options"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#8E8E93] hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-9 z-30 w-48 rounded-2xl bg-[#2C2C2E] border border-white/12 shadow-2xl py-1.5 text-xs font-semibold text-white overflow-hidden">
                {!isOwner && !sample && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onToggleFollow(post.userId, post.userDisplayName);
                    }}
                    className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 hover:bg-white/10 cursor-pointer"
                  >
                    {isFollowingAuthor ? <UserCheck className="w-4 h-4 text-[#F5A623]" /> : <UserPlus className="w-4 h-4" />}
                    <span>{isFollowingAuthor ? "Following" : "Follow"}</span>
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onEditPost(post);
                    }}
                    className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 hover:bg-white/10 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4 text-[#F5A623]" />
                    <span>Edit Post &amp; Stats</span>
                  </button>
                )}
                {!sample && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onToggleBookmark(post);
                    }}
                    className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 hover:bg-white/10 cursor-pointer"
                  >
                    <Bookmark className={`w-4 h-4 ${isBookmarked ? "fill-[#F5A623] text-[#F5A623]" : ""}`} />
                    <span>{isBookmarked ? "Saved" : "Save Post"}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 hover:bg-white/10 cursor-pointer"
                >
                  {copiedLink ? <Check className="w-4 h-4 text-emerald-400" /> : <LinkIcon className="w-4 h-4" />}
                  <span>{copiedLink ? "Link Copied" : "Copy Link"}</span>
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onDeletePost(post);
                    }}
                    className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[#E10600] hover:bg-white/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete Post</span>
                  </button>
                )}
                {!isOwner && !sample && (
                  <>
                    <div className="my-1 border-t border-white/10" />
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onReportPost(post);
                      }}
                      className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[#8E8E93] hover:text-white hover:bg-white/10 cursor-pointer"
                    >
                      <Flag className="w-4 h-4" />
                      <span>Report</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onBlockAuthor(post.userId, post.userDisplayName);
                      }}
                      className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-[#E10600] hover:bg-white/10 cursor-pointer"
                    >
                      <Ban className="w-4 h-4" />
                      <span>Block User</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. BOLD TITLE + 1–2 LINE CAPTION */}
      {(post.title || captionText) && (
        <div className="px-4 pb-3 space-y-1">
          {post.title && (
            <h3 className="text-[17px] sm:text-[18px] font-extrabold text-white leading-snug tracking-tight">
              {post.title}
            </h3>
          )}
          {captionText && (
            <p className="text-[14px] text-[#E5E5EA] leading-snug break-words">
              {isLongCaption && !expandedText ? `${captionText.slice(0, 125)}... ` : `${captionText} `}
              {isLongCaption && (
                <button
                  type="button"
                  onClick={() => setExpandedText((v) => !v)}
                  className="text-[#8E8E93] font-semibold cursor-pointer hover:text-white"
                >
                  {expandedText ? "less" : "more"}
                </button>
              )}
            </p>
          )}
          {post.challengeTitle && onOpenChallenge && post.challengeId && (
            <button
              type="button"
              onClick={() => onOpenChallenge(post.challengeId!)}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F5A623] hover:underline cursor-pointer pt-0.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {post.challengeTitle}
                {post.challengeDayNumber ? ` · Day ${post.challengeDayNumber}` : ""}
              </span>
            </button>
          )}
        </div>
      )}

      {/* 3. MEDIA CAROUSEL (~3:4) WITH SOFT TOP/BOTTOM GRADIENTS & OVERLAYS */}
      {mediaList.length > 0 && currentMedia && (
        <div
          ref={mediaContainerRef}
          className="relative w-full aspect-[3/4] max-h-[620px] bg-[#0A0A0C] overflow-hidden select-none"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onDoubleClick={triggerDoubleTapLike}
        >
          {failedMediaUrls.has(currentMedia.url) ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2.5 bg-[#121216] text-center px-6">
              <p className="text-xs font-bold text-white/85">
                {currentMedia.type === "video" ? "Video unavailable" : "Image unavailable"}
              </p>
              <p className="text-[11px] text-[#8E8E93] max-w-xs">
                This file could not be loaded right now. Check your connection or tap Retry.
              </p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  retryFailedMedia(currentMedia.url);
                }}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : currentMedia.type === "video" ? (
            <>
              <video
                ref={videoRef}
                key={`${currentMedia.url}_${retryNonceMap[currentMedia.url] || 0}`}
                src={currentMedia.url}
                poster={currentMedia.posterUrl || undefined}
                controls
                playsInline
                preload={currentMedia.posterUrl ? "none" : "metadata"}
                onError={() => markMediaFailed(currentMedia.url)}
                className="w-full h-full object-cover"
              />
              {onOpenReels && !previewMode && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenReels(post);
                  }}
                  aria-label="Open in vertical Reels view"
                  className="absolute top-3 right-3 z-10 min-h-[34px] px-3 rounded-xl bg-black/65 hover:bg-black/80 border border-white/20 backdrop-blur-xs text-[11px] font-bold text-white tracking-wide cursor-pointer"
                >
                  Open Reel
                </button>
              )}
            </>
          ) : (
            <img
              key={`${currentMedia.url}_${retryNonceMap[currentMedia.url] || 0}`}
              src={currentMedia.thumbUrl || currentMedia.url}
              alt={post.title || post.userDisplayName}
              onClick={() => {
                if (previewMode || !onOpenImageLightbox) return;
                if (singleClickTimerRef.current) window.clearTimeout(singleClickTimerRef.current);
                singleClickTimerRef.current = window.setTimeout(() => {
                  onOpenImageLightbox(
                    mediaList.filter((m) => m.type === "image").map((m) => m.url),
                    Math.min(safeSlideIdx, mediaList.filter((m) => m.type === "image").length - 1)
                  );
                  singleClickTimerRef.current = null;
                }, 230);
              }}
              onError={() => markMediaFailed(currentMedia.url)}
              className="w-full h-full object-cover cursor-pointer"
              loading="lazy"
              decoding="async"
            />
          )}

          {/* Soft Dark Top Gradient (for PR overlay legibility) */}
          {hasPrOverlay && (
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[36%] bg-gradient-to-b from-black/80 via-black/35 to-transparent" />
          )}

          {/* Soft Dark Bottom Gradient (for Stats + Carousel Dots legibility) */}
          {(hasBottomOverlay || mediaList.length > 1) && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[36%] bg-gradient-to-t from-black/90 via-black/45 to-transparent" />
          )}

          {/* Double-tap heart burst */}
          {heartBurst && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <Heart className="w-24 h-24 text-[#E10600] fill-[#E10600] drop-shadow-2xl animate-ping" />
            </div>
          )}

          {/* TOP OVERLAY: Left = PR badge + Exercise Name | Right = 1RM + large amber kg */}
          {hasPrOverlay && activePr && (
            <div className="pointer-events-none absolute inset-x-0 top-0 p-3.5 sm:p-4 flex items-start justify-between gap-2 min-w-0">
              <div className="min-w-0 flex-1 pr-2">
                <div className="inline-flex items-center gap-1.5 text-[#F5A623]">
                  <Trophy className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 fill-[#F5A623]/20" />
                  <span className="text-[11px] sm:text-xs font-extrabold uppercase tracking-wider drop-shadow">
                    {prList.length > 1 ? `${prList.length} New PRs` : "New PR"}
                  </span>
                </div>
                <p
                  className="font-black text-white leading-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] mt-0.5 truncate"
                  style={{ fontSize: "clamp(0.95rem, 4.2vw, 1.25rem)" }}
                >
                  {activePr.exerciseName}
                </p>
              </div>
              {activePr.oneRmLabel && (
                <div className="text-right shrink-0">
                  <span className="block text-[9px] sm:text-[10px] font-bold uppercase tracking-widest text-white/80 drop-shadow">
                    1RM
                  </span>
                  <div className="flex items-baseline justify-end gap-0.5 leading-none">
                    <span
                      className="font-black text-[#F5A623] tabular-nums drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]"
                      style={{ fontSize: "clamp(1.35rem, 6vw, 1.9rem)" }}
                    >
                      {activePr.oneRmLabel}
                    </span>
                    <span className="text-[11px] sm:text-xs font-bold text-[#F5A623]/90 drop-shadow">
                      kg
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Desktop Carousel Chevrons */}
          {mediaList.length > 1 && (
            <>
              {safeSlideIdx > 0 && (
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveSlideIdx((i) => Math.max(0, i - 1));
                  }}
                  className="hidden sm:flex absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 hover:bg-black/75 text-white items-center justify-center backdrop-blur-xs cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              {safeSlideIdx < mediaList.length - 1 && (
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveSlideIdx((i) => Math.min(mediaList.length - 1, i + 1));
                  }}
                  className="hidden sm:flex absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 hover:bg-black/75 text-white items-center justify-center backdrop-blur-xs cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </>
          )}

          {/* BOTTOM OVERLAY: Equal-spaced stat columns + centered carousel dots below */}
          {hasAnyOverlay && (hasBottomOverlay || mediaList.length > 1) && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 px-3 sm:px-4 pb-3 pt-4 flex flex-col gap-2.5">
              {hasBottomOverlay && (
                <div
                  className="grid gap-2 items-end text-center"
                  style={{
                    gridTemplateColumns: `repeat(${bottomStats.length}, minmax(0, 1fr))`,
                  }}
                >
                  {bottomStats.map((stat) => (
                    <div key={stat.label} className="min-w-0">
                      <div className="flex items-baseline justify-center gap-0.5 leading-none">
                        <span
                          className="font-black text-white tabular-nums tracking-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] truncate"
                          style={{ fontSize: "clamp(1.1rem, 4.9vw, 1.65rem)" }}
                        >
                          {stat.value}
                        </span>
                        {stat.unit && (
                          <span className="text-[10px] sm:text-xs font-bold text-white/85 drop-shadow shrink-0">
                            {stat.unit}
                          </span>
                        )}
                      </div>
                      <span className="block text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.12em] text-white/70 mt-1 drop-shadow">
                        {stat.label}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {mediaList.length > 1 && (
                <div className="flex items-center justify-center gap-1.5 pointer-events-auto">
                  {mediaList.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      aria-label={`View slide ${idx + 1}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveSlideIdx(idx);
                      }}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        idx === safeSlideIdx
                          ? "w-4 bg-white"
                          : "w-1.5 bg-white/45 hover:bg-white/70"
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Voice Note Player */}
      {post.mediaType === "audio" && post.audioUrl && (
        <div className="px-4 py-3">
          <div className="rounded-2xl bg-[#141416] border border-white/10 p-3.5 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#E10600]/15 border border-[#E10600]/35 text-[#E10600] flex items-center justify-center shrink-0">
              <Mic className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-bold text-[#8E8E93] mb-1">
                {formatVoiceDuration(post.audioDurationSec)}
              </p>
              <audio controls src={post.audioUrl} className="w-full h-8" preload="metadata" />
            </div>
          </div>
        </div>
      )}

      {/* Text-only / Cardio without photo stat strip */}
      {mediaList.length === 0 && hasBottomOverlay && (
        <div className="px-4 pb-3">
          <div
            className="rounded-2xl bg-[#141416] border border-white/10 py-3 px-2 grid gap-2 text-center"
            style={{
              gridTemplateColumns: `repeat(${bottomStats.length}, minmax(0, 1fr))`,
            }}
          >
            {bottomStats.map((stat) => (
              <div key={stat.label} className="min-w-0">
                <div className="flex items-baseline justify-center gap-0.5 leading-none">
                  <span className="text-lg font-black text-white tabular-nums">{stat.value}</span>
                  {stat.unit && (
                    <span className="text-[11px] font-bold text-[#8E8E93]">{stat.unit}</span>
                  )}
                </div>
                <span className="block text-[9px] font-bold uppercase tracking-[0.12em] text-[#8E8E93] mt-1">
                  {stat.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. ACTIONS ROW */}
      <div className="px-4 pt-3 pb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-5">
          <button
            type="button"
            disabled={likePending || previewMode}
            onClick={() => !previewMode && onToggleLike(post)}
            aria-label={isLiked ? "Unlike post" : "Like post"}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-white cursor-pointer disabled:opacity-60 active:scale-95 transition"
          >
            <Heart
              className={`w-6 h-6 transition ${
                isLiked ? "text-[#E10600] fill-[#E10600]" : "text-white hover:text-[#E10600]"
              }`}
            />
            <span className="tabular-nums text-[14px]">{formatStatWithCommas(likeCount) || "0"}</span>
          </button>

          <button
            type="button"
            disabled={previewMode}
            onClick={() => !previewMode && onOpenComments(post)}
            aria-label="Open comments"
            className="inline-flex items-center gap-1.5 text-sm font-bold text-white cursor-pointer disabled:opacity-60 active:scale-95 transition"
          >
            <MessageCircle className="w-6 h-6 text-white hover:text-[#8E8E93]" />
            <span className="tabular-nums text-[14px]">{formatStatWithCommas(commentCount) || "0"}</span>
          </button>
        </div>

        <div className="flex items-center gap-3 text-[#8E8E93]">
          {onRepostPost && !previewMode && !sample && (
            <button
              type="button"
              onClick={() => onRepostPost(post)}
              aria-label="Repost"
              className="hover:text-white cursor-pointer"
            >
              <Repeat2 className="w-5 h-5" />
            </button>
          )}
          {!previewMode && (
            <button
              type="button"
              onClick={() => onSharePost(post)}
              aria-label="Share"
              className="hover:text-white cursor-pointer"
            >
              <Share2 className="w-5 h-5" />
            </button>
          )}
          {!previewMode && !sample && (
            <button
              type="button"
              onClick={() => onToggleBookmark(post)}
              aria-label={isBookmarked ? "Remove bookmark" : "Bookmark"}
              className="hover:text-white cursor-pointer"
            >
              <Bookmark className={`w-5 h-5 ${isBookmarked ? "fill-[#F5A623] text-[#F5A623]" : ""}`} />
            </button>
          )}
        </div>
      </div>

      {/* 5. OVERLAPPING AVATARS + "Liked by [name] and [n] others" */}
      {likeCount > 0 && (
        <div className="px-4 pb-3.5 flex items-center gap-2 text-[12px] text-[#8E8E93]">
          {likedPreview.length > 0 && (
            <div className="flex items-center -space-x-2 shrink-0">
              {likedPreview.slice(0, 3).map((liker, idx) =>
                liker.avatarUrl ? (
                  <img
                    key={idx}
                    src={liker.avatarUrl}
                    alt={liker.name}
                    className="w-5 h-5 rounded-full object-cover border-[1.5px] border-[#1E1E20]"
                  />
                ) : (
                  <span
                    key={idx}
                    className="w-5 h-5 rounded-full bg-[#3A3A3C] border-[1.5px] border-[#1E1E20] text-[9px] font-bold text-white flex items-center justify-center"
                  >
                    {String(liker.name || "A").slice(0, 1).toUpperCase()}
                  </span>
                )
              )}
            </div>
          )}
          <p className="truncate">
            Liked by{" "}
            <span className="font-bold text-white">
              {likedPreview[0]?.name || (isLiked ? "you" : "athletes")}
            </span>
            {likeCount > 1 && (
              <>
                {" "}and{" "}
                <span className="font-bold text-white tabular-nums">
                  {formatStatWithCommas(likeCount - 1)} others
                </span>
              </>
            )}
          </p>
        </div>
      )}
    </article>
  );
});

export function ImageLightboxModal({
  images,
  initialIndex = 0,
  onClose,
}: {
  images: string[];
  initialIndex?: number;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(initialIndex);
  const safeImages = Array.isArray(images) ? images.filter(Boolean) : [];
  const safeIdx = Math.min(Math.max(0, idx), Math.max(0, safeImages.length - 1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") setIdx((i) => Math.max(0, i - 1));
      else if (e.key === "ArrowRight") setIdx((i) => Math.min(safeImages.length - 1, i + 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, safeImages.length]);

  if (safeImages.length === 0) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[110] bg-black/95 flex items-center justify-center p-2 sm:p-6"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close image"
        className="absolute top-4 right-4 z-10 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
      >
        <span className="text-lg font-bold leading-none">×</span>
      </button>

      {safeImages.length > 1 && safeIdx > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIdx((i) => Math.max(0, i - 1));
          }}
          aria-label="Previous image"
          className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
      )}

      <img
        src={safeImages[safeIdx]}
        alt=""
        onClick={(e) => e.stopPropagation()}
        className="max-w-full max-h-[90dvh] object-contain rounded-xl"
      />

      {safeImages.length > 1 && safeIdx < safeImages.length - 1 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIdx((i) => Math.min(safeImages.length - 1, i + 1));
          }}
          aria-label="Next image"
          className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      )}
    </div>
  );
}

export default SocialPostCard;
