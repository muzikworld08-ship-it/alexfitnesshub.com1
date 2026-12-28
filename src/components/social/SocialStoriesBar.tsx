import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, ShieldCheck, X } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { CommunityStoryGroup } from "../../services/communityService";
import { registerOverlayBackHandler } from "../../utils/backNavigation";
import { formatLocalTime } from "../../services/dateTimeService";
import { formatAthleteHandle } from "../../utils/username";

interface SocialStoriesBarProps {
  stories: CommunityStoryGroup[];
  onCreateStoryClick: () => void;
  onSelectPost?: (postId: string) => void;
}

export function SocialStoriesBar({
  stories,
  onCreateStoryClick,
  onSelectPost,
}: SocialStoriesBarProps) {
  const { user } = useApp();
  const [viewedStoryIds, setViewedStoryIds] = useState<Set<string>>(() => {
    try {
      const raw = sessionStorage.getItem("afh_viewed_stories");
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  });

  const [activeGroupIdx, setActiveGroupIdx] = useState<number | null>(null);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);

  const activeGroup = activeGroupIdx !== null ? stories[activeGroupIdx] || null : null;
  const activeSlide = activeGroup ? activeGroup.posts[activeSlideIdx] || null : null;

  useEffect(() => {
    if (activeGroupIdx === null) return;
    return registerOverlayBackHandler("social-story-viewer", () => {
      setActiveGroupIdx(null);
      return true;
    });
  }, [activeGroupIdx]);

  const markGroupViewed = (userId: string) => {
    setViewedStoryIds((prev) => {
      const next = new Set(prev);
      next.add(userId);
      try {
        sessionStorage.setItem("afh_viewed_stories", JSON.stringify(Array.from(next)));
      } catch {}
      return next;
    });
  };

  const openStoryGroup = (idx: number) => {
    const group = stories[idx];
    if (!group) return;
    markGroupViewed(group.userId);
    setActiveGroupIdx(idx);
    setActiveSlideIdx(0);
  };

  const handleNextSlide = () => {
    if (!activeGroup || activeGroupIdx === null) return;
    if (activeSlideIdx < activeGroup.posts.length - 1) {
      setActiveSlideIdx((s) => s + 1);
      return;
    }
    if (activeGroupIdx < stories.length - 1) {
      const nextIdx = activeGroupIdx + 1;
      markGroupViewed(stories[nextIdx].userId);
      setActiveGroupIdx(nextIdx);
      setActiveSlideIdx(0);
    } else {
      setActiveGroupIdx(null);
    }
  };

  const handlePrevSlide = () => {
    if (!activeGroup || activeGroupIdx === null) return;
    if (activeSlideIdx > 0) {
      setActiveSlideIdx((s) => s - 1);
      return;
    }
    if (activeGroupIdx > 0) {
      const prevIdx = activeGroupIdx - 1;
      setActiveGroupIdx(prevIdx);
      setActiveSlideIdx(Math.max(0, stories[prevIdx].posts.length - 1));
    }
  };

  const userInitial = (user?.displayName || user?.username || "A").charAt(0).toUpperCase();

  return (
    <>
      <section
        aria-label="Recent athlete updates"
        className="w-full overflow-x-auto no-scrollbar pb-1"
      >
        <div className="flex items-start gap-3 px-0.5 min-w-max">
          {/* Your Update CTA */}
          <button
            type="button"
            onClick={onCreateStoryClick}
            className="w-[68px] flex flex-col items-center gap-1.5 text-center group cursor-pointer shrink-0"
          >
            <div className="relative w-14 h-14 rounded-full p-[2px] border-2 border-dashed border-[var(--primary)]/70 group-hover:border-[var(--primary)] transition">
              {user?.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={formatAthleteHandle(user, "You")}
                  referrerPolicy="no-referrer"
                  className="w-full h-full rounded-full object-cover"
                />
              ) : (
                <div className="w-full h-full rounded-full bg-[var(--surface-2)] text-[var(--fg)] font-black text-base flex items-center justify-center">
                  {userInitial}
                </div>
              )}
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[var(--primary)] text-white border-2 border-[var(--bg)] flex items-center justify-center shadow">
                <Plus className="w-3 h-3 stroke-[3]" />
              </span>
            </div>
            <span className="text-[11px] font-semibold text-[var(--fg)] truncate max-w-[66px] leading-tight">
              Share
            </span>
          </button>

          {/* Athlete Story Rings */}
          {stories.map((group, idx) => {
            const seen = viewedStoryIds.has(group.userId);
            const initial = (group.displayName || group.username || "A").charAt(0).toUpperCase();
            const shortName = group.username
              ? `@${group.username}`
              : group.displayName.split(" ")[0] || "Athlete";

            return (
              <button
                key={group.userId}
                type="button"
                onClick={() => openStoryGroup(idx)}
                className="w-[68px] flex flex-col items-center gap-1.5 text-center cursor-pointer shrink-0"
              >
                <div
                  className={`w-14 h-14 rounded-full p-[2.5px] transition ${
                    seen
                      ? "bg-[var(--line)]"
                      : "bg-gradient-to-tr from-[#E10600] via-[#FF5722] to-[#D4AF37]"
                  }`}
                >
                  <div className="w-full h-full rounded-full p-[2px] bg-[var(--bg)]">
                    {group.photoUrl ? (
                      <img
                        src={group.photoUrl}
                        alt={group.displayName}
                        referrerPolicy="no-referrer"
                        className="w-full h-full rounded-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full rounded-full bg-[var(--surface-2)] text-[var(--fg)] font-black text-sm flex items-center justify-center">
                        {initial}
                      </div>
                    )}
                  </div>
                </div>
                <span className="text-[11px] font-medium text-[var(--fg-muted)] truncate max-w-[66px] leading-tight">
                  {shortName}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Story Lightbox Viewer */}
      {activeGroup && activeSlide && (
        <div
          className="fixed inset-0 z-[80] bg-black/95 text-white flex flex-col justify-between"
          style={{
            paddingTop: "env(safe-area-inset-top, 0px)",
            paddingBottom: "env(safe-area-inset-bottom, 0px)",
          }}
        >
          {/* Progress bars + Header */}
          <div className="px-4 pt-3 pb-2 space-y-3 z-20 bg-gradient-to-b from-black/80 to-transparent">
            <div className="flex items-center gap-1">
              {activeGroup.posts.map((p, i) => (
                <div key={p.id} className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden">
                  <div
                    className={`h-full bg-white transition-all ${
                      i < activeSlideIdx ? "w-full" : i === activeSlideIdx ? "w-full" : "w-0"
                    }`}
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                {activeGroup.photoUrl ? (
                  <img
                    src={activeGroup.photoUrl}
                    alt={activeGroup.displayName}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover border border-white/30 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[#E10600] text-white font-black text-xs flex items-center justify-center shrink-0">
                    {(activeGroup.displayName || "A").charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold truncate">{activeGroup.displayName}</span>
                    {activeGroup.authorVerified && (
                      <ShieldCheck className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                    )}
                  </div>
                  <span className="text-[10px] text-white/70 block">
                    {activeSlide.category} • {formatLocalTime(activeSlide.createdAt)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveGroupIdx(null)}
                aria-label="Close story viewer"
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Center Content */}
          <div className="relative flex-1 min-h-0 flex items-center justify-center px-4 overflow-hidden">
            {/* Left/Right Tap Navigation */}
            <button
              type="button"
              onClick={handlePrevSlide}
              aria-label="Previous update"
              className="hidden sm:flex absolute left-4 z-20 w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="w-full max-w-md max-h-full flex flex-col items-center justify-center gap-4 text-center">
              {(() => {
                const imgUrl = activeSlide.mediaUrls?.[0] || activeSlide.imageUrl;
                if (imgUrl) {
                  return (
                    <img
                      src={imgUrl}
                      alt={activeSlide.category}
                      className="max-h-[55dvh] w-auto max-w-full rounded-2xl object-contain shadow-2xl"
                    />
                  );
                }
                if (activeSlide.videoUrl) {
                  return (
                    <video
                      src={activeSlide.videoUrl}
                      controls
                      playsInline
                      className="max-h-[55dvh] w-full rounded-2xl bg-black"
                    />
                  );
                }
                if (activeSlide.audioUrl) {
                  return (
                    <div className="w-full p-4 rounded-2xl bg-white/10 border border-white/15">
                      <audio src={activeSlide.audioUrl} controls className="w-full" />
                    </div>
                  );
                }
                return null;
              })()}

              {activeSlide.content && (
                <p className="text-sm sm:text-base font-medium text-white/95 max-w-md leading-relaxed line-clamp-6">
                  {activeSlide.content}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={handleNextSlide}
              aria-label="Next update"
              className="hidden sm:flex absolute right-4 z-20 w-10 h-10 rounded-full bg-black/50 hover:bg-black/80 items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Bottom Controls */}
          <div className="px-4 py-4 flex items-center justify-between gap-3 z-20 bg-gradient-to-t from-black/85 to-transparent">
            <button
              type="button"
              onClick={handlePrevSlide}
              className="min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
            >
              Previous
            </button>
            {onSelectPost && (
              <button
                type="button"
                onClick={() => {
                  const id = activeSlide.id;
                  setActiveGroupIdx(null);
                  onSelectPost(id);
                }}
                className="min-h-[42px] px-4 rounded-xl bg-[#E10600] text-white text-xs font-black uppercase tracking-wider cursor-pointer"
              >
                View Post
              </button>
            )}
            <button
              type="button"
              onClick={handleNextSlide}
              className="min-h-[42px] px-4 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default SocialStoriesBar;
