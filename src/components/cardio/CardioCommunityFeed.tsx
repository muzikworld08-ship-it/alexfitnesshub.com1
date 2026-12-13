import React, { useEffect, useState } from "react";
import {
  Flame,
  Loader2,
  MessageCircle,
  Send,
  ThumbsUp,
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
  joinCardioChallenge,
  loadCardioChallenges,
  loadCardioComments,
  loadFollowedAthleteIds,
  loadPublicAthleteProfileAndActivities,
  loadPublicCardioFeed,
  loadUserKudoedActivityIds,
  toggleCardioKudo,
  toggleFollowAthlete
} from "../../services/cardioService";
import { formatDurationClock, formatPace, getActivityConfig } from "../../utils/cardioAnalytics";
import CardioRouteMap from "./CardioRouteMap";

interface CardioCommunityFeedProps {
  uid?: string | null;
  userDisplayName: string;
  userPhotoUrl?: string;
  onInspectActivity: (activity: CardioActivityRecord) => void;
}

export default function CardioCommunityFeed({
  uid,
  userDisplayName,
  userPhotoUrl,
  onInspectActivity
}: CardioCommunityFeedProps) {
  const [feed, setFeed] = useState<CardioActivityRecord[]>([]);
  const [challenges, setChallenges] = useState<CardioChallengeItem[]>([]);
  const [joinedChallengeIds, setJoinedChallengeIds] = useState<Set<string>>(new Set());
  const [kudoedIds, setKudoedIds] = useState<Set<string>>(new Set());
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState<boolean>(true);

  // Comments Drawer
  const [expandedCommentsId, setExpandedCommentsId] = useState<string | null>(null);
  const [commentsMap, setCommentsMap] = useState<Record<string, CardioComment[]>>({});
  const [commentInput, setCommentInput] = useState<string>("");
  const [postingComment, setPostingComment] = useState<boolean>(false);

  // Public Athlete Profile Modal
  const [athleteModal, setAthleteModal] = useState<{
    loading: boolean;
    profile: CardioPublicProfile | null;
    activities: CardioActivityRecord[];
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      loadPublicCardioFeed(30),
      loadCardioChallenges(),
      uid ? loadUserKudoedActivityIds(uid) : Promise.resolve(new Set<string>()),
      uid ? loadFollowedAthleteIds(uid) : Promise.resolve(new Set<string>())
    ])
      .then(([pubFeed, chList, kudosSet, followSet]) => {
        if (!active) return;
        setFeed(pubFeed);
        setChallenges(chList);
        setKudoedIds(kudosSet);
        setFollowedIds(followSet);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [uid]);

  const handleToggleKudo = async (act: CardioActivityRecord) => {
    if (!uid) return;
    const res = await toggleCardioKudo(act, uid, userDisplayName);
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
    if (!uid || !commentInput.trim()) return;
    setPostingComment(true);
    try {
      const added = await addCardioComment(
        act,
        uid,
        userDisplayName,
        userPhotoUrl,
        commentInput.trim()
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
        setCommentInput("");
      }
    } finally {
      setPostingComment(false);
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
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black uppercase tracking-tight flex items-center gap-2">
            <Users className="w-4 h-4 text-[#E10600]" />
            <span>Public Athlete Activities</span>
          </h3>
          <span className="text-[11px] font-mono text-[#666666] dark:text-neutral-400">
            Private activities remain 100% hidden
          </span>
        </div>

        {feed.length === 0 ? (
          <div className="p-8 text-center rounded-3xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] space-y-2">
            <p className="text-sm font-bold">No public cardio activities shared yet</p>
            <p className="text-xs text-[#666666] dark:text-neutral-400">
              Complete a run, ride, or walk and set visibility to Public Feed to motivate fellow ALEXFITNESSHUB athletes.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {feed.map((act) => {
              const cfg = getActivityConfig(act.activityType);
              const isSelf = act.userId === uid;
              const isFollowing = followedIds.has(act.userId);
              const hasKudo = kudoedIds.has(act.id);
              const comments = commentsMap[act.id] || [];

              return (
                <article
                  key={act.id}
                  className="rounded-3xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] p-4 sm:p-5 space-y-4"
                >
                  {/* Author Row */}
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => void handleOpenAthleteProfile(act.userId)}
                      className="flex items-center gap-3 text-left cursor-pointer group"
                    >
                      <div className="w-10 h-10 rounded-full bg-[#E10600] text-white font-black flex items-center justify-center overflow-hidden shrink-0">
                        {act.userPhotoUrl ? (
                          <img
                            src={act.userPhotoUrl}
                            alt={act.userDisplayName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          (act.userDisplayName || "A").charAt(0).toUpperCase()
                        )}
                      </div>
                      <div>
                        <div className="text-sm font-black group-hover:text-[#E10600] transition-colors">
                          {act.userDisplayName || "ALEXFITNESSHUB Athlete"}
                        </div>
                        <div className="text-[11px] font-mono text-[#666666] dark:text-neutral-400">
                          {cfg.label} · {new Date(act.date).toLocaleDateString()}
                        </div>
                      </div>
                    </button>

                    {!isSelf && uid && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleToggleFollow(act.userId, act.userDisplayName || "Athlete")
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
                  </div>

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

                    <div className="grid grid-cols-4 gap-2 text-center p-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030]">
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
                      <CardioRouteMap
                        points={act.routePreview}
                        liveTracking={false}
                        heightClassName="h-44"
                        showSplitsPins={false}
                      />
                    )}
                  </div>

                  {/* Kudos & Comments Bar */}
                  <div className="flex items-center justify-between pt-2 border-t border-[#E5E5E5] dark:border-[#303030]">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={!uid}
                        onClick={() => void handleToggleKudo(act)}
                        className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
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
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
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
                          comments.map((c) => (
                            <div
                              key={c.id}
                              className="p-2.5 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] text-xs space-y-0.5"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-bold">{c.userDisplayName}</span>
                                <span className="text-[10px] font-mono text-neutral-400">
                                  {new Date(c.createdAt).toLocaleDateString()}
                                </span>
                              </div>
                              <p className="text-[#525252] dark:text-neutral-300">{c.text}</p>
                            </div>
                          ))
                        )}
                      </div>

                      {uid && (
                        <div className="flex gap-2">
                          <input
                            type="text"
                            maxLength={500}
                            value={commentInput}
                            onChange={(e) => setCommentInput(e.target.value)}
                            placeholder="Write encouraging feedback..."
                            className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-xs"
                          />
                          <button
                            type="button"
                            disabled={postingComment || !commentInput.trim()}
                            onClick={() => void handlePostComment(act)}
                            className="min-h-[40px] px-4 rounded-xl bg-[#E10600] text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Post</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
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
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-[#E10600] text-white font-black flex items-center justify-center overflow-hidden">
                      {athleteModal.profile.photoURL ? (
                        <img
                          src={athleteModal.profile.photoURL}
                          alt={athleteModal.profile.displayName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        athleteModal.profile.displayName.charAt(0).toUpperCase()
                      )}
                    </div>
                    <div>
                      <div className="text-base font-black">
                        {athleteModal.profile.displayName}
                      </div>
                      <div className="text-xs font-mono text-[#666666] dark:text-neutral-400">
                        {athleteModal.profile.totalPublicDistanceKm.toFixed(1)} KM ·{" "}
                        {athleteModal.profile.totalPublicSessions} Public Sessions
                      </div>
                    </div>
                  </div>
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
