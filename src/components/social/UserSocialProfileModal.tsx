import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bookmark,
  Grid3X3,
  Heart,
  Loader2,
  Mic,
  Play,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import {
  fetchCommunityFeed,
  fetchCommunityProfile,
  fetchUserBookmarkedPostIds,
  fetchUserPosts,
} from "../../services/communityService";
import type { CommunityPost, CommunityUserProfile } from "../../types";

interface TikTokProfileSectionProps {
  targetUserId: string;
  currentUserId?: string;
  initialProfile?: Partial<CommunityUserProfile> | null;
  isFollowing?: boolean;
  onToggleFollow?: (userId: string, displayName: string) => void;
  onSelectPost?: (post: CommunityPost) => void;
  showHeaderIdentity?: boolean;
  onClose?: () => void;
}

export function TikTokProfileSection({
  targetUserId,
  currentUserId,
  initialProfile,
  isFollowing = false,
  onToggleFollow,
  onSelectPost,
  showHeaderIdentity = true,
  onClose,
}: TikTokProfileSectionProps) {
  const isOwnProfile = Boolean(currentUserId && targetUserId === currentUserId);
  const [profile, setProfile] = useState<CommunityUserProfile | null>(() =>
    initialProfile
      ? {
          userId: targetUserId,
          displayName: initialProfile.displayName || "Athlete",
          username: initialProfile.username,
          photoURL: initialProfile.photoURL,
          bio: initialProfile.bio,
          primaryGoal: initialProfile.primaryGoal,
          badge: initialProfile.badge,
          postsCount: initialProfile.postsCount ?? 0,
          followersCount: initialProfile.followersCount ?? 0,
          followingCount: initialProfile.followingCount ?? 0,
        }
      : null
  );
  const [userPosts, setUserPosts] = useState<CommunityPost[]>([]);
  const [savedPosts, setSavedPosts] = useState<CommunityPost[]>([]);
  const [activeTab, setActiveTab] = useState<"posts" | "saved">("posts");
  const [loading, setLoading] = useState(true);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [previewPost, setPreviewPost] = useState<CommunityPost | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setActiveTab("posts");

    Promise.all([
      fetchCommunityProfile(targetUserId).catch(() => null),
      fetchUserPosts(targetUserId, 60).catch(() => [] as CommunityPost[]),
    ]).then(([prof, posts]) => {
      if (!active) return;
      if (prof) {
        setProfile({
          ...prof,
          postsCount: Math.max(prof.postsCount || 0, posts.length),
        });
      } else if (initialProfile) {
        setProfile({
          userId: targetUserId,
          displayName: initialProfile.displayName || "Athlete",
          username: initialProfile.username,
          photoURL: initialProfile.photoURL,
          bio: initialProfile.bio || "",
          primaryGoal: initialProfile.primaryGoal,
          postsCount: posts.length,
          followersCount: initialProfile.followersCount ?? 0,
          followingCount: initialProfile.followingCount ?? 0,
        });
      }
      setUserPosts(posts);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [targetUserId]);

  useEffect(() => {
    if (!isOwnProfile || activeTab !== "saved" || savedPosts.length > 0) return;
    let active = true;
    setLoadingSaved(true);
    Promise.all([
      fetchUserBookmarkedPostIds(targetUserId).catch(() => [] as string[]),
      fetchCommunityFeed({ feedType: "discover", limitCount: 60 }).catch(() => ({ posts: [] as CommunityPost[] })),
    ]).then(([ids, feedRes]) => {
      if (!active) return;
      const idSet = new Set(ids);
      setSavedPosts((feedRes.posts || []).filter((p) => idSet.has(p.id)));
      setLoadingSaved(false);
    });
    return () => {
      active = false;
    };
  }, [activeTab, isOwnProfile, targetUserId, savedPosts.length]);

  const displayPosts = activeTab === "saved" ? savedPosts : userPosts;
  const totalLikes = useMemo(
    () => userPosts.reduce((sum, p) => sum + Math.max(0, p.likeCount ?? p.likes?.length ?? 0), 0),
    [userPosts]
  );

  const handleTileClick = (post: CommunityPost) => {
    if (onSelectPost) {
      onSelectPost(post);
    } else {
      setPreviewPost(post);
    }
  };

  const renderTile = (post: CommunityPost) => {
    const thumb =
      (Array.isArray(post.mediaUrls) && post.mediaUrls[0]) || post.imageUrl || "";
    const isVideo = post.mediaType === "video" || Boolean(post.videoUrl);
    const isAudio = post.mediaType === "audio" || Boolean(post.audioUrl);
    const likes = Math.max(0, post.likeCount ?? post.likes?.length ?? 0);

    return (
      <button
        key={post.id}
        type="button"
        onClick={() => handleTileClick(post)}
        className="relative aspect-square w-full overflow-hidden rounded-lg bg-[var(--surface-2)] border border-[var(--line)] group cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#E10600]"
      >
        {thumb ? (
          <img
            src={thumb}
            alt={post.content || "User post"}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
          />
        ) : isVideo ? (
          <div className="w-full h-full bg-[#111114] flex flex-col items-center justify-center gap-1 p-2 text-white">
            <Play className="w-6 h-6 text-[#E10600] fill-[#E10600]" />
            <span className="text-[10px] font-bold uppercase tracking-wider line-clamp-2 text-center">
              {post.content || "Workout Video"}
            </span>
          </div>
        ) : post.cardioMeta ? (
          <div className="w-full h-full bg-gradient-to-br from-[#1B0707] via-[#111114] to-[#0A0A0C] flex flex-col items-center justify-center gap-1 p-2 text-white">
            <Activity className="w-5 h-5 text-[#E10600]" />
            <span className="text-xs font-black tabular-nums">
              {(Number.isFinite(Number(post.cardioMeta.distanceKm)) ? Number(post.cardioMeta.distanceKm) : 0).toFixed(2)} km
            </span>
            <span className="text-[9px] font-mono uppercase text-neutral-300 truncate max-w-full">
              {post.cardioMeta.activityType}
            </span>
          </div>
        ) : isAudio ? (
          <div className="w-full h-full bg-[#141418] flex flex-col items-center justify-center gap-1 p-2 text-white">
            <Mic className="w-5 h-5 text-amber-400" />
            <span className="text-[10px] font-bold line-clamp-2 text-center text-neutral-200">
              {post.content || "Voice Note"}
            </span>
          </div>
        ) : (
          <div className="w-full h-full p-2.5 flex items-center justify-center text-center bg-[var(--surface-2)]">
            <p className="text-[11px] font-semibold text-[var(--fg)] line-clamp-4 leading-snug">
              {post.content}
            </p>
          </div>
        )}

        {isVideo && thumb && (
          <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-black/65 flex items-center justify-center">
            <Play className="w-2.5 h-2.5 text-white fill-white" />
          </span>
        )}

        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent px-1.5 py-1 flex items-center gap-1 text-white text-[10px] font-bold tabular-nums">
          <Heart className="w-2.5 h-2.5 fill-white" />
          <span>{likes}</span>
        </div>
      </button>
    );
  };

  if (loading && !profile) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-xs text-[var(--fg-muted)]">
        <Loader2 className="w-4 h-4 animate-spin text-[#E10600]" />
        <span>Loading profile...</span>
      </div>
    );
  }

  return (
    <div className="w-full space-y-4">
      {showHeaderIdentity && profile && (
        <div className="flex flex-col items-center text-center space-y-3 pt-1">
          {profile.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-24 h-24 rounded-full object-cover border-[3px] border-[#E10600] shadow-md"
            />
          ) : (
            <div className="w-24 h-24 rounded-full bg-[#E10600] text-white font-black text-3xl flex items-center justify-center border-[3px] border-white/15 shadow-md">
              {(profile.displayName || "A").charAt(0).toUpperCase()}
            </div>
          )}

          <div className="space-y-0.5 max-w-full px-2">
            <div className="flex items-center justify-center gap-1.5">
              <h3 className="text-lg font-black text-[var(--fg)] truncate">
                {profile.displayName}
              </h3>
              <ShieldCheck className="w-4 h-4 text-[#D4AF37] shrink-0" />
            </div>
            {profile.username && (
              <p className="text-xs font-semibold text-[var(--fg-muted)]">
                @{profile.username.replace(/^@+/, "")}
              </p>
            )}
          </div>

          {/* TikTok-style 3-column stats bar */}
          <div className="grid grid-cols-3 gap-4 w-full max-w-xs mx-auto pt-1">
            <div>
              <div className="text-lg font-black text-[var(--fg)] tabular-nums leading-tight">
                {profile.followingCount}
              </div>
              <div className="text-[11px] font-medium text-[var(--fg-muted)]">
                Following
              </div>
            </div>
            <div className="border-x border-[var(--line)]">
              <div className="text-lg font-black text-[var(--fg)] tabular-nums leading-tight">
                {profile.followersCount}
              </div>
              <div className="text-[11px] font-medium text-[var(--fg-muted)]">
                Followers
              </div>
            </div>
            <div>
              <div className="text-lg font-black text-[var(--fg)] tabular-nums leading-tight">
                {userPosts.length || profile.postsCount}
              </div>
              <div className="text-[11px] font-medium text-[var(--fg-muted)]">
                Posts
              </div>
            </div>
          </div>

          {!isOwnProfile && onToggleFollow && (
            <button
              type="button"
              onClick={() => onToggleFollow(targetUserId, profile.displayName)}
              className={`min-h-[42px] px-8 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition ${
                isFollowing
                  ? "bg-[var(--surface-2)] border border-[var(--line)] text-[var(--fg)]"
                  : "afh-btn-red-glow"
              }`}
            >
              {isFollowing ? (
                <>
                  <UserCheck className="w-4 h-4 text-emerald-500" />
                  <span>Following</span>
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  <span>Follow</span>
                </>
              )}
            </button>
          )}

          {profile.bio && (
            <p className="text-xs text-[var(--fg-muted)] leading-relaxed max-w-sm px-2">
              {profile.bio}
            </p>
          )}

          <p className="text-[11px] font-mono text-[var(--fg-muted)]">
            {totalLikes} total likes
            {profile.primaryGoal ? ` · ${profile.primaryGoal}` : ""}
          </p>
        </div>
      )}

      {!showHeaderIdentity && profile && (
        <div className="grid grid-cols-3 gap-2 text-center bg-[var(--surface-2)] rounded-2xl p-3 border border-[var(--line)]">
          <div>
            <div className="text-base font-black text-[var(--fg)] tabular-nums">
              {profile.followingCount}
            </div>
            <div className="text-[10px] font-bold uppercase text-[var(--fg-muted)]">
              Following
            </div>
          </div>
          <div className="border-x border-[var(--line)]">
            <div className="text-base font-black text-[var(--fg)] tabular-nums">
              {profile.followersCount}
            </div>
            <div className="text-[10px] font-bold uppercase text-[var(--fg-muted)]">
              Followers
            </div>
          </div>
          <div>
            <div className="text-base font-black text-[var(--fg)] tabular-nums">
              {userPosts.length || profile.postsCount}
            </div>
            <div className="text-[10px] font-bold uppercase text-[var(--fg-muted)]">
              Posts
            </div>
          </div>
        </div>
      )}

      {/* TikTok-style Grid Tabs */}
      <div className="flex border-b border-[var(--line)]">
        <button
          type="button"
          onClick={() => setActiveTab("posts")}
          className={`flex-1 py-2.5 flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider border-b-2 transition cursor-pointer ${
            activeTab === "posts"
              ? "border-[#E10600] text-[var(--fg)]"
              : "border-transparent text-[var(--fg-muted)]"
          }`}
        >
          <Grid3X3 className="w-4 h-4" />
          <span>Posts</span>
        </button>
        {isOwnProfile && (
          <button
            type="button"
            onClick={() => setActiveTab("saved")}
            className={`flex-1 py-2.5 flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider border-b-2 transition cursor-pointer ${
              activeTab === "saved"
                ? "border-[#E10600] text-[var(--fg)]"
                : "border-transparent text-[var(--fg-muted)]"
            }`}
          >
            <Bookmark className="w-4 h-4" />
            <span>Saved</span>
          </button>
        )}
      </div>

      {/* 3-Column Posts Grid */}
      {loading || (activeTab === "saved" && loadingSaved) ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-[var(--fg-muted)]">
          <Loader2 className="w-4 h-4 animate-spin text-[#E10600]" />
          <span>Loading posts...</span>
        </div>
      ) : displayPosts.length === 0 ? (
        <div className="py-10 text-center text-xs text-[var(--fg-muted)]">
          {activeTab === "saved"
            ? "No saved posts yet. Bookmark any post from the feed to find it here."
            : "No posts published yet."}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
          {displayPosts.map(renderTile)}
        </div>
      )}

      {/* Lightweight Post Preview Modal */}
      {previewPost && (
        <div
          className="fixed inset-0 z-[95] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewPost(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden shadow-2xl max-h-[88dvh] flex flex-col"
          >
            <div className="px-4 py-3 border-b border-[var(--line)] flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-sm font-bold text-[var(--fg)] truncate">
                  {previewPost.userDisplayName}
                </p>
                <p className="text-[11px] text-[var(--fg-muted)]">
                  {previewPost.category}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPost(null)}
                aria-label="Close post preview"
                className="w-8 h-8 rounded-full bg-[var(--surface-2)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-4 space-y-3">
              {(previewPost.mediaUrls?.[0] || previewPost.imageUrl) && (
                <img
                  src={previewPost.mediaUrls?.[0] || previewPost.imageUrl}
                  alt={previewPost.content}
                  className="w-full rounded-2xl object-contain max-h-[50dvh] bg-black/20"
                />
              )}
              {previewPost.videoUrl && (
                <video
                  src={previewPost.videoUrl}
                  controls
                  playsInline
                  className="w-full rounded-2xl max-h-[50dvh] bg-black"
                />
              )}
              {previewPost.cardioMeta && (
                <div className="p-3 rounded-2xl bg-[#E10600]/10 border border-[#E10600]/30 flex items-center justify-between text-xs font-bold">
                  <span className="uppercase text-[#E10600]">
                    {previewPost.cardioMeta.activityType}
                  </span>
                  <span className="tabular-nums">
                    {(Number.isFinite(Number(previewPost.cardioMeta.distanceKm)) ? Number(previewPost.cardioMeta.distanceKm) : 0).toFixed(2)} km
                  </span>
                </div>
              )}
              <p className="text-sm text-[var(--fg)] whitespace-pre-wrap leading-relaxed">
                {previewPost.content}
              </p>
              <div className="flex items-center gap-4 text-xs font-bold text-[var(--fg-muted)] pt-1">
                <span>{previewPost.likeCount ?? 0} likes</span>
                <span>{previewPost.commentCount ?? 0} comments</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {onClose && <div className="h-2" />}
    </div>
  );
}

interface UserSocialProfileModalProps {
  targetUserId: string;
  currentUserId?: string;
  initialProfile?: Partial<CommunityUserProfile> | null;
  isFollowing?: boolean;
  onToggleFollow?: (userId: string, displayName: string) => void;
  onSelectPost?: (post: CommunityPost) => void;
  onClose: () => void;
}

export default function UserSocialProfileModal({
  targetUserId,
  currentUserId,
  initialProfile,
  isFollowing,
  onToggleFollow,
  onSelectPost,
  onClose,
}: UserSocialProfileModalProps) {
  return (
    <div
      className="fixed inset-0 z-[85] bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[90dvh] rounded-t-3xl sm:rounded-3xl bg-[var(--surface)] border border-[var(--line)] shadow-2xl flex flex-col overflow-hidden afh-slide-enter-up"
      >
        <div className="px-4 py-3 border-b border-[var(--line)] flex items-center justify-between shrink-0">
          <h3 className="text-sm font-black uppercase tracking-tight text-[var(--fg)]">
            Profile
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile"
            className="w-9 h-9 rounded-full bg-[var(--surface-2)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <TikTokProfileSection
            targetUserId={targetUserId}
            currentUserId={currentUserId}
            initialProfile={initialProfile}
            isFollowing={isFollowing}
            onToggleFollow={onToggleFollow}
            onSelectPost={onSelectPost}
            showHeaderIdentity
            onClose={onClose}
          />
        </div>
      </div>
    </div>
  );
}
