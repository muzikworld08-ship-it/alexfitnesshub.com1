import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Flag,
  Flame,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  ThumbsUp,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X
} from "lucide-react";
import {
  CardioActivityRecord,
  CardioChallengeItem,
  CardioComment,
  CardioPublicProfile
} from "../../types/cardio";
import {
  addCardioComment,
  deleteCardioComment,
  joinCardioChallenge,
  loadCardioChallenges,
  loadCardioComments,
  loadFollowedAthleteIds,
  loadPublicAthleteProfileAndActivities,
  loadPublicCardioFeed,
  loadUserKudoedActivityIds,
  reportCardioActivity,
  toggleCardioKudo,
  toggleFollowAthlete
} from "../../services/cardioService";
import { formatDurationClock, formatPace, getActivityConfig } from "../../utils/cardioAnalytics";

function CardioRouteSvgThumb({ points }: { points: Array<{ lat: number; lng: number }> }) {
  const pathData = useMemo(() => {
    const valid = (points || []).filter(
      (p) => typeof p?.lat === "number" && typeof p?.lng === "number" && Number.isFinite(p.lat) && Number.isFinite(p.lng)
    );
    if (valid.length < 2) return null;
    const W = 320;
    const H = 140;
    const pad = 18;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLng = Infinity;
    let maxLng = -Infinity;
    for (const p of valid) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lng < minLng) minLng = p.lng;
      if (p.lng > maxLng) maxLng = p.lng;
    }
    const spanLat = Math.max(0.0004, maxLat - minLat);
    const spanLng = Math.max(0.0004, maxLng - minLng);
    const scale = Math.min((W - pad * 2) / spanLng, (H - pad * 2) / spanLat);
    const ox = (W - spanLng * scale) / 2;
    const oy = (H - spanLat * scale) / 2;
    const coords = valid.map((p) => ({
      x: Number((ox + (p.lng - minLng) * scale).toFixed(1)),
      y: Number((H - (oy + (p.lat - minLat) * scale)).toFixed(1)),
    }));
    return {
      W,
      H,
      pts: coords.map((c) => `${c.x},${c.y}`).join(" "),
      start: coords[0],
      end: coords[coords.length - 1],
    };
  }, [points]);

  if (!pathData) return null;

  return (
    <div className="relative h-44 w-full overflow-hidden rounded-2xl border border-[#E5E5E5] dark:border-[#303030] bg-[#0B0B0D]">
      <div
        className="absolute inset-0 opacity-25 pointer-events-none"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      />
      <svg
        viewBox={`0 0 ${pathData.W} ${pathData.H}`}
        preserveAspectRatio="xMidYMid meet"
        className="relative w-full h-full"
        aria-label="Route track preview"
      >
        <polyline
          fill="none"
          stroke="#E10600"
          strokeOpacity="0.28"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pathData.pts}
        />
        <polyline
          fill="none"
          stroke="#E10600"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={pathData.pts}
        />
        <circle cx={pathData.start.x} cy={pathData.start.y} r="4.5" fill="#10B981" stroke="#FFFFFF" strokeWidth="1.5" />
        <circle cx={pathData.end.x} cy={pathData.end.y} r="4.5" fill="#E10600" stroke="#FFFFFF" strokeWidth="1.5" />
      </svg>
      <span className="absolute bottom-2 right-2.5 px-2 py-0.5 rounded-md bg-black/75 border border-white/10 text-[9px] font-mono font-bold uppercase text-neutral-300">
        Tap for full map
      </span>
    </div>
  );
}

interface CardioCommunityFeedProps {
  uid?: string | null;
  userDisplayName: string;
  userUsername?: string;
  userPhotoUrl?: string;
  onInspectActivity: (activity: CardioActivityRecord) => void;
}

type FeedScope = "all" | "following";
type SportFilter = "all" | "run" | "walk" | "ride" | "other";

function matchesSportFilter(type: CardioActivityRecord["activityType"], filter: SportFilter): boolean {
  if (filter === "all") return true;
  if (filter === "run") {
    return type === "running" || type === "trail_running" || type === "indoor_running";
  }
  if (filter === "walk") {
    return type === "walking" || type === "hiking";
  }
  if (filter === "ride") {
    return type === "cycling" || type === "indoor_cycling";
  }
  return type === "jump_rope" || type === "cardio_intervals" || type === "other_cardio";
}

function AvatarBadge({
  photoUrl,
  label,
  sizeClass = "w-10 h-10"
}: {
  photoUrl?: string;
  label: string;
  sizeClass?: string;
}) {
  const [broken, setBroken] = useState(false);
  const initial = (label || "A").replace(/^@/, "").charAt(0).toUpperCase() || "A";

  return (
    <div
      className={`${sizeClass} rounded-full bg-[#E10600] text-white font-black flex items-center justify-center overflow-hidden shrink-0`}
    >
      {photoUrl && !broken ? (
        <img
          src={photoUrl}
          alt={label}
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        initial
      )}
    </div>
  );
}

export default function CardioCommunityFeed({
  uid,
  userDisplayName,
  userUsername,
  userPhotoUrl,
  onInspectActivity
}: CardioCommunityFeedProps) {
  const [feed, setFeed] = useState<CardioActivityRecord[]>([]);
  const [challenges, setChallenges] = useState<CardioChallengeItem[]>([]);
  const [joinedChallengeIds, setJoinedChallengeIds] = useState<Set<string>>(new Set());
  const [kudoedIds, setKudoedIds] = useState<Set<string>>(new Set());
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [feedNotice, setFeedNotice] = useState<string | null>(null);

  // Pagination & Filters
  const [feedFetchLimit, setFeedFetchLimit] = useState<number>(15);
  const [scope, setScope] = useState<FeedScope>("all");
  const [sportFilter, setSportFilter] = useState<SportFilter>("all");

  // Comments Drawer (per-activity input state)
  const [expandedCommentsId, setExpandedCommentsId] = useState<string | null>(null);
  const [commentsMap, setCommentsMap] = useState<Record<string, CardioComment[]>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [postingCommentId, setPostingCommentId] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);

  // Moderation / Report confirmation state
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [submittingReportId, setSubmittingReportId] = useState<string | null>(null);

  // Public Athlete Profile Modal
  const [athleteModal, setAthleteModal] = useState<{
    loading: boolean;
    profile: CardioPublicProfile | null;
    activities: CardioActivityRecord[];
  } | null>(null);

  const fetchFeedData = useCallback(
    async (isManualRefresh: boolean = false, limitOverride?: number) => {
      if (isManualRefresh) setRefreshing(true);
      else setLoading(true);
      setFeedError(null);
      const effectiveLimit = limitOverride ?? feedFetchLimit;
      try {
        const [pubFeed, chList, kudosSet, followSet] = await Promise.all([
          loadPublicCardioFeed(effectiveLimit),
          loadCardioChallenges(),
          uid ? loadUserKudoedActivityIds(uid) : Promise.resolve(new Set<string>()),
          uid ? loadFollowedAthleteIds(uid) : Promise.resolve(new Set<string>())
        ]);
        setFeed(pubFeed);
        setChallenges(chList);
        setKudoedIds(kudosSet);
        setFollowedIds(followSet);
      } catch (err: any) {
        setFeedError(err?.message || "Could not load public cardio feed.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [uid, feedFetchLimit]
  );

  useEffect(() => {
    void fetchFeedData(false);
  }, [fetchFeedData]);

  const filteredFeed = useMemo(() => {
    return feed.filter((act) => {
      if (scope === "following" && act.userId !== uid && !followedIds.has(act.userId)) {
        return false;
      }
      return matchesSportFilter(act.activityType, sportFilter);
    });
  }, [feed, scope, sportFilter, uid, followedIds]);

  const handleToggleKudo = async (act: CardioActivityRecord) => {
    if (!uid) {
      setFeedError("Sign in to give kudos to fellow athletes.");
      return;
    }
    setFeedError(null);
    const wasKudoed = kudoedIds.has(act.id);
    const prevCount = act.kudosCount || 0;
    const optimisticCount = wasKudoed ? Math.max(0, prevCount - 1) : prevCount + 1;

    // Optimistic update
    setKudoedIds((prev) => {
      const next = new Set(prev);
      if (wasKudoed) next.delete(act.id);
      else next.add(act.id);
      return next;
    });
    setFeed((prev) =>
      prev.map((item) => (item.id === act.id ? { ...item, kudosCount: optimisticCount } : item))
    );

    const res = await toggleCardioKudo(act, uid, userDisplayName);
    if (!res.ok) {
      // Rollback optimistic change on failure
      setKudoedIds((prev) => {
        const next = new Set(prev);
        if (wasKudoed) next.add(act.id);
        else next.delete(act.id);
        return next;
      });
      setFeed((prev) =>
        prev.map((item) => (item.id === act.id ? { ...item, kudosCount: prevCount } : item))
      );
      if (res.error) setFeedError(res.error);
      return;
    }

    setKudoedIds((prev) => {
      const next = new Set(prev);
      if (res.hasKudo) next.add(act.id);
      else next.delete(act.id);
      return next;
    });
    setFeed((prev) =>
      prev.map((item) => (item.id === act.id ? { ...item, kudosCount: res.newCount } : item))
    );
  };

  const handleToggleFollow = async (targetUserId: string, targetName: string) => {
    if (!uid || targetUserId === uid) return;
    setFeedError(null);
    const nowFollowing = await toggleFollowAthlete(uid, userDisplayName, targetUserId, targetName);
    setFollowedIds((prev) => {
      const next = new Set(prev);
      if (nowFollowing) next.add(targetUserId);
      else next.delete(targetUserId);
      return next;
    });
  };

  const handleOpenComments = async (activityId: string) => {
    if (expandedCommentsId === activityId) {
      setExpandedCommentsId(null);
      return;
    }
    setExpandedCommentsId(activityId);
    if (!commentsMap[activityId]) {
      const loaded = await loadCardioComments(activityId);
      setCommentsMap((prev) => ({ ...prev, [activityId]: loaded }));
    }
  };

  const handlePostComment = async (act: CardioActivityRecord) => {
    const draft = (commentDrafts[act.id] || "").trim();
    if (!uid || !draft) return;
    setPostingCommentId(act.id);
    setFeedError(null);
    try {
      const added = await addCardioComment(
        act,
        uid,
        userDisplayName,
        userPhotoUrl,
        draft,
        userUsername
      );
      if (added) {
        setCommentsMap((prev) => ({
          ...prev,
          [act.id]: [...(prev[act.id] || []), added]
        }));
        setFeed((prev) =>
          prev.map((item) =>
            item.id === act.id
              ? { ...item, commentCount: (item.commentCount || 0) + 1 }
              : item
          )
        );
        setCommentDrafts((prev) => ({ ...prev, [act.id]: "" }));
      } else {
        setFeedError("Could not post comment. Please try again.");
      }
    } finally {
      setPostingCommentId(null);
    }
  };

  const handleDeleteComment = async (act: CardioActivityRecord, commentId: string) => {
    if (!uid) return;
    setDeletingCommentId(commentId);
    setFeedError(null);
    try {
      const res = await deleteCardioComment(act, commentId, uid);
      if (res.ok) {
        setCommentsMap((prev) => ({
          ...prev,
          [act.id]: (prev[act.id] || []).filter((c) => c.id !== commentId)
        }));
        setFeed((prev) =>
          prev.map((item) =>
            item.id === act.id ? { ...item, commentCount: res.newCount } : item
          )
        );
      } else if (res.error) {
        setFeedError(res.error);
      }
    } finally {
      setDeletingCommentId(null);
    }
  };

  const handleConfirmReport = async (activityId: string) => {
    setSubmittingReportId(activityId);
    setFeedError(null);
    try {
      const res = await reportCardioActivity(activityId);
      if (res.ok) {
        setFeed((prev) => prev.filter((item) => item.id !== activityId));
        setReportingId(null);
        setFeedNotice("Activity reported to moderators and removed from your feed.");
      } else {
        setFeedError(res.error || "Could not submit report.");
      }
    } finally {
      setSubmittingReportId(null);
    }
  };

  const handleOpenAthleteProfile = async (targetUserId: string) => {
    setAthleteModal({ loading: true, profile: null, activities: [] });
    const data = await loadPublicAthleteProfileAndActivities(targetUserId);
    setAthleteModal({
      loading: false,
      profile: data.profile,
      activities: data.publicActivities
    });
  };

  const handleJoinChallenge = async (challengeId: string) => {
    if (!uid) return;
    const ok = await joinCardioChallenge(challengeId, uid, userDisplayName);
    if (ok) {
      setJoinedChallengeIds((prev) => new Set(prev).add(challengeId));
      setFeedNotice("Joined challenge! Your public workouts count toward your distance goal.");
    } else {
      setFeedError("Unable to join challenge right now.");
    }
  };

  if (loading) {
    return (
      <div className="p-10 rounded-3xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] flex flex-col items-center gap-3">
        <Loader2 className="w-6 h-6 animate-spin text-[#E10600]" />
        <span className="text-xs font-mono uppercase text-[#666666] dark:text-neutral-400">
          Loading ALEXFITNESSHUB Public Cardio Arena...
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {feedError && (
        <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/40 text-red-500 text-xs font-bold flex items-center justify-between gap-2">
          <span>{feedError}</span>
          <button
            type="button"
            onClick={() => setFeedError(null)}
            className="p-1 hover:opacity-75 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {feedNotice && (
        <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/40 text-emerald-500 text-xs font-bold flex items-center justify-between gap-2">
          <span>{feedNotice}</span>
          <button
            type="button"
            onClick={() => setFeedNotice(null)}
            className="p-1 hover:opacity-75 cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Platform Cardio Challenges */}
      {challenges.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-black uppercase tracking-tight flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#D4AF37]" />
            <span>Active Platform Cardio Challenges</span>
          </h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {challenges.map((ch) => {
              const joined = joinedChallengeIds.has(ch.id);
              return (
                <div
                  key={ch.id}
                  className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1">
                    <span className="text-[10px] font-mono font-bold uppercase text-[#E10600]">
                      Target: {ch.targetDistanceKm} KM
                    </span>
                    <h4 className="text-sm font-black">{ch.title}</h4>
                    <p className="text-xs text-[#666666] dark:text-neutral-400 line-clamp-2">
                      {ch.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!uid || joined}
                    onClick={() => void handleJoinChallenge(ch.id)}
                    className={`min-h-[40px] px-4 rounded-xl text-xs font-black uppercase cursor-pointer ${
                      joined
                        ? "bg-emerald-600 text-white"
                        : "bg-[#E10600] hover:bg-[#B80500] text-white"
                    }`}
                  >
                    {joined ? "Joined Challenge ✓" : "Join Challenge"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Public Athlete Activities Feed */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black uppercase tracking-tight flex items-center gap-2">
              <Users className="w-4 h-4 text-[#E10600]" />
              <span>Public Athlete Activities</span>
            </h3>
            <span className="text-[11px] font-mono text-[#666666] dark:text-neutral-400">
              Private activities &amp; home route endpoints stay hidden
            </span>
          </div>

          <button
            type="button"
            onClick={() => void fetchFeedData(true)}
            disabled={refreshing}
            className="min-h-[36px] px-3 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold flex items-center gap-1.5 cursor-pointer hover:border-[#E10600]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin text-[#E10600]" : ""}`} />
            <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>

        {/* Scope & Sport Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030]">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "all", label: "All Public" },
                { id: "following", label: "Following" }
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScope(tab.id)}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-black uppercase cursor-pointer transition-colors ${
                  scope === tab.id
                    ? "bg-[#E10600] text-white"
                    : "bg-[#F7F7F7] dark:bg-[#141414] text-[#525252] dark:text-neutral-300"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: "All Sports" },
                { id: "run", label: "Run" },
                { id: "walk", label: "Walk" },
                { id: "ride", label: "Ride" },
                { id: "other", label: "Other" }
              ] as const
            ).map((sf) => (
              <button
                key={sf.id}
                type="button"
                onClick={() => setSportFilter(sf.id)}
                className={`min-h-[32px] px-2.5 rounded-lg text-[11px] font-bold cursor-pointer border ${
                  sportFilter === sf.id
                    ? "border-[#E10600] bg-[#E10600]/15 text-[#E10600]"
                    : "border-transparent bg-[#F7F7F7] dark:bg-[#141414] text-[#666666] dark:text-neutral-400"
                }`}
              >
                {sf.label}
              </button>
            ))}
          </div>
        </div>

        {filteredFeed.length === 0 ? (
          <div className="p-8 text-center rounded-3xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] space-y-2">
            <p className="text-sm font-bold">
              {scope === "following"
                ? "No activities from followed athletes yet"
                : "No public cardio activities match this filter"}
            </p>
            <p className="text-xs text-[#666666] dark:text-neutral-400">
              {scope === "following"
                ? "Follow athletes on the All Public tab to curate your training circle."
                : "Complete a run, ride, or walk and set visibility to Public Feed to motivate fellow ALEXFITNESSHUB athletes."}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredFeed.map((act) => {
              const cfg = getActivityConfig(act.activityType);
              const isSelf = act.userId === uid;
              const isFollowing = followedIds.has(act.userId);
              const hasKudo = kudoedIds.has(act.id);
              const comments = commentsMap[act.id] || [];
              const handleLabel = act.userUsername
                ? `@${act.userUsername.replace(/^@+/, "")}`
                : null;
              const primaryName = handleLabel || act.userDisplayName || "ALEXFITNESSHUB Athlete";
              const commentText = commentDrafts[act.id] || "";

              return (
                <article
                  key={act.id}
                  className="rounded-3xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] p-4 sm:p-5 space-y-4"
                >
                  {/* Author Row */}
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleOpenAthleteProfile(act.userId)}
                      className="flex items-center gap-3 text-left cursor-pointer group min-w-0"
                    >
                      <AvatarBadge
                        photoUrl={act.userPhotoUrl}
                        label={primaryName}
                        sizeClass="w-10 h-10"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-black group-hover:text-[#E10600] transition-colors truncate flex items-center gap-1.5">
                          <span className="truncate">{primaryName}</span>
                          {handleLabel &&
                            act.userDisplayName &&
                            act.userDisplayName !== handleLabel && (
                              <span className="text-[11px] font-medium text-[#666666] dark:text-neutral-400 truncate">
                                · {act.userDisplayName}
                              </span>
                            )}
                        </div>
                        <div className="text-[11px] font-mono text-[#666666] dark:text-neutral-400">
                          {cfg.label} · {new Date(act.date).toLocaleDateString()}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!isSelf && uid && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleToggleFollow(act.userId, primaryName)
                          }
                          className={`min-h-[36px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer ${
                            isFollowing
                              ? "bg-emerald-600/15 border-emerald-500/40 text-emerald-500"
                              : "bg-[#F7F7F7] dark:bg-[#141414] border-[#E5E5E5] dark:border-[#303030]"
                          }`}
                        >
                          {isFollowing ? (
                            <UserCheck className="w-3.5 h-3.5" />
                          ) : (
                            <UserPlus className="w-3.5 h-3.5" />
                          )}
                          <span>{isFollowing ? "Following" : "Follow"}</span>
                        </button>
                      )}

                      {!isSelf && uid && (
                        <button
                          type="button"
                          onClick={() =>
                            setReportingId((prev) => (prev === act.id ? null : act.id))
                          }
                          aria-label="Report activity"
                          title="Report activity"
                          className="w-9 h-9 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] flex items-center justify-center text-[#666666] dark:text-neutral-400 hover:text-amber-500 cursor-pointer"
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Inline Report Confirmation */}
                  {reportingId === act.id && (
                    <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-500">
                        Report this post for moderator review?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setReportingId(null)}
                          className="px-3 py-1.5 rounded-lg bg-[#F7F7F7] dark:bg-[#141414] text-xs font-bold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={submittingReportId === act.id}
                          onClick={() => void handleConfirmReport(act.id)}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {submittingReportId === act.id ? "Reporting..." : "Confirm Report"}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Title & Metrics */}
                  <div
                    onClick={() => onInspectActivity(act)}
                    className="cursor-pointer space-y-3"
                  >
                    <div>
                      <h4 className="text-base sm:text-lg font-black">{act.title}</h4>
                      {act.description && (
                        <p className="text-xs text-[#666666] dark:text-neutral-400 mt-0.5 line-clamp-2">
                          {act.description}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030]">
                      <div>
                        <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                          Dist
                        </span>
                        <span className="text-sm font-black font-mono tabular-nums">
                          {act.distanceKm.toFixed(2)} km
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                          Time
                        </span>
                        <span className="text-sm font-black font-mono tabular-nums">
                          {formatDurationClock(act.movingTimeSec)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                          Pace
                        </span>
                        <span className="text-sm font-black font-mono tabular-nums text-[#E10600]">
                          {formatPace(act.avgPaceSecPerKm)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-mono uppercase text-[#666666] dark:text-neutral-400 block">
                          Burn
                        </span>
                        <span className="text-sm font-black font-mono tabular-nums flex items-center justify-center gap-0.5">
                          <Flame className="w-3 h-3 text-[#E10600]" />
                          {act.caloriesBurned}
                        </span>
                      </div>
                    </div>

                    {act.routePreview && act.routePreview.length >= 2 && (
                      <CardioRouteSvgThumb points={act.routePreview} />
                    )}
                  </div>

                  {/* Kudos & Comments Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E5E5] dark:border-[#303030]">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!uid}
                        onClick={() => void handleToggleKudo(act)}
                        className={`min-h-[38px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                          hasKudo
                            ? "bg-[#E10600] text-white"
                            : "bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030]"
                        }`}
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        <span>Kudos ({act.kudosCount || 0})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleOpenComments(act.id)}
                        className="min-h-[38px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Comments ({act.commentCount || 0})</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onInspectActivity(act)}
                      className="text-xs font-bold text-[#E10600] hover:underline cursor-pointer"
                    >
                      Inspect Splits →
                    </button>
                  </div>

                  {/* Expandable Comments Section */}
                  {expandedCommentsId === act.id && (
                    <div className="pt-3 border-t border-[#E5E5E5] dark:border-[#303030] space-y-3">
                      <div className="space-y-2 max-h-48 overflow-y-auto">
                        {comments.length === 0 ? (
                          <p className="text-xs text-[#666666] dark:text-neutral-400">
                            No comments yet. Drop encouragement below!
                          </p>
                        ) : (
                          comments.map((c) => {
                            const cAuthor = c.userUsername
                              ? `@${c.userUsername.replace(/^@+/, "")}`
                              : c.userDisplayName;
                            return (
                              <div
                                key={c.id}
                                className="p-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] text-xs space-y-0.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-bold truncate">{cAuthor}</span>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="text-[10px] font-mono text-[var(--text-muted)] dark:text-neutral-400">
                                      {new Date(c.createdAt).toLocaleDateString()}
                                    </span>
                                    {uid && c.userId === uid && (
                                      <button
                                        type="button"
                                        disabled={deletingCommentId === c.id}
                                        onClick={() => void handleDeleteComment(act, c.id)}
                                        aria-label="Delete comment"
                                        className="text-[var(--text-muted)] dark:text-neutral-400 hover:text-red-500 cursor-pointer disabled:opacity-40"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <p className="text-[#525252] dark:text-neutral-300 break-words">
                                  {c.text}
                                </p>
                              </div>
                            );
                          })
                        )}
                      </div>

                      {uid && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handlePostComment(act);
                          }}
                          className="flex gap-2"
                        >
                          <input
                            type="text"
                            maxLength={500}
                            value={commentText}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({ ...prev, [act.id]: e.target.value }))
                            }
                            placeholder="Write encouraging feedback..."
                            className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-xs"
                          />
                          <button
                            type="submit"
                            disabled={postingCommentId === act.id || !commentText.trim()}
                            className="min-h-[40px] px-4 rounded-xl bg-[#E10600] text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Post</span>
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
            {feed.length >= feedFetchLimit && feedFetchLimit < 60 && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={() => {
                    const nextLimit = Math.min(60, feedFetchLimit + 15);
                    setFeedFetchLimit(nextLimit);
                    void fetchFeedData(true, nextLimit);
                  }}
                  className="min-h-[40px] px-5 rounded-xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-xs font-black uppercase tracking-wider hover:border-[#E10600] cursor-pointer disabled:opacity-50"
                >
                  {refreshing ? "Loading..." : "Load More Activities"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Public Athlete Profile Modal (strictly non-PII) */}
      {athleteModal && (
        <div className="fixed inset-0 z-[135] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-[#141416] border border-[#E5E5E5] dark:border-[#303030] p-5 space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black uppercase">Public Athlete Profile</h3>
              <button
                type="button"
                onClick={() => setAthleteModal(null)}
                className="w-9 h-9 rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1F] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {athleteModal.loading ? (
              <div className="py-8 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#E10600]" />
              </div>
            ) : athleteModal.profile ? (
              <>
                <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#1C1C1F] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarBadge
                      photoUrl={athleteModal.profile.photoURL || athleteModal.profile.avatarUrl}
                      label={athleteModal.profile.username ? `@${athleteModal.profile.username}` : athleteModal.profile.displayName}
                      sizeClass="w-12 h-12"
                    />
                    <div className="min-w-0">
                      <div className="text-base font-black truncate">
                        {athleteModal.profile.username
                          ? `@${athleteModal.profile.username.replace(/^@+/, "")}`
                          : athleteModal.profile.displayName}
                      </div>
                      <div className="text-xs font-mono text-[#666666] dark:text-neutral-400">
                        {athleteModal.profile.totalPublicDistanceKm.toFixed(1)} KM ·{" "}
                        {athleteModal.profile.totalPublicSessions} Public Sessions
                      </div>
                    </div>
                  </div>

                  {uid && athleteModal.profile.userId !== uid && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleToggleFollow(
                          athleteModal.profile!.userId,
                          athleteModal.profile!.displayName
                        )
                      }
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer shrink-0 ${
                        followedIds.has(athleteModal.profile.userId)
                          ? "bg-emerald-600/15 border-emerald-500/40 text-emerald-500"
                          : "bg-white dark:bg-[#141414] border-[#E5E5E5] dark:border-[#303030]"
                      }`}
                    >
                      {followedIds.has(athleteModal.profile.userId) ? (
                        <UserCheck className="w-3.5 h-3.5" />
                      ) : (
                        <UserPlus className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {followedIds.has(athleteModal.profile.userId) ? "Following" : "Follow"}
                      </span>
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-mono font-bold uppercase text-[#666666] dark:text-neutral-400">
                    Public Activities
                  </h4>
                  {athleteModal.activities.map((a) => (
                    <div
                      key={a.id}
                      onClick={() => {
                        setAthleteModal(null);
                        onInspectActivity(a);
                      }}
                      className="p-3 rounded-xl bg-[#F7F7F7] dark:bg-[#1C1C1F] border border-[#E5E5E5] dark:border-[#303030] flex items-center justify-between cursor-pointer hover:border-[#E10600]"
                    >
                      <div>
                        <div className="text-sm font-bold">{a.title}</div>
                        <div className="text-[11px] font-mono text-[#666666] dark:text-neutral-400">
                          {new Date(a.date).toLocaleDateString()} ·{" "}
                          {formatDurationClock(a.movingTimeSec)}
                        </div>
                      </div>
                      <span className="font-mono font-black text-sm text-[#E10600]">
                        {a.distanceKm.toFixed(2)} km
                      </span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-xs text-[#666666] dark:text-neutral-400 py-4 text-center">
                No public athlete stats available.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
