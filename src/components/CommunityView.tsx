import React, { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext";
import PageHero from "./PageHero";
import { uploadMediaToCloud } from "../utils/mediaStorageService";
import {
  blockCommunityUser,
  fetchBlockedUsers,
  REPORT_REASON_OPTIONS,
  submitCommunityReport,
  unblockCommunityUser,
  type BlockedUserDoc,
  type ReportReason,
} from "../services/communityModerationService";
import { 
  MessageSquare, Heart, AlertTriangle, Send, ShieldAlert,
  Sparkles, Filter, PlusCircle, CheckCircle, Upload, Loader2,
  Trophy, ChevronRight, Trash, UserX, X, ChevronDown, ChevronUp
} from "lucide-react";

function normalizeBlockKey(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 100);
}

export default function CommunityView() {
  const { 
    user, 
    communityPosts, 
    addCommunityPost, 
    likePost, 
    commentOnPost, 
    moderatePost,
    setView
  } = useApp();

  const [filter, setFilter] = useState<string>("All");
  const [newPostContent, setNewPostContent] = useState("");
  const [newPostCategory, setNewPostCategory] = useState<
    "Progress Picture" | "Workout Result" | "Transformation Story" | "Achievement" | "General Discussion" | "Challenge"
  >("General Discussion");
  const [newPostImage, setNewPostImage] = useState("");
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});

  const [successToast, setSuccessToast] = useState("");
  const [errorToast, setErrorToast] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);

  const [blockedUsers, setBlockedUsers] = useState<BlockedUserDoc[]>([]);
  const [showBlockedPanel, setShowBlockedPanel] = useState(false);
  const [confirmBlockPostId, setConfirmBlockPostId] = useState<string | null>(null);
  const [blockingBusyId, setBlockingBusyId] = useState<string | null>(null);

  const [reportingPost, setReportingPost] = useState<{
    id: string;
    authorId: string;
    authorName: string;
    snippet: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState<ReportReason>("inappropriate");
  const [reportNote, setReportNote] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportError, setReportError] = useState("");

  useEffect(() => {
    let active = true;
    fetchBlockedUsers(user?.uid)
      .then((list) => {
        if (active) setBlockedUsers(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.uid]);

  const blockedIdSet = useMemo(
    () => new Set(blockedUsers.map((b) => normalizeBlockKey(b.blockedUserId))),
    [blockedUsers]
  );

  const showNotice = (msg: string, isError = false) => {
    if (isError) {
      setErrorToast(msg);
      setTimeout(() => setErrorToast(""), 4000);
    } else {
      setSuccessToast(msg);
      setTimeout(() => setSuccessToast(""), 3500);
    }
  };

  const handleImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError("");
    setIsUploadingImage(true);
    try {
      const cloudUrl = await uploadMediaToCloud(file, `community_${user?.uid || "user"}_${Date.now()}`, "image");
      if (cloudUrl) {
        setNewPostImage(cloudUrl);
      }
    } catch (err) {
      console.error("Failed to upload community post image:", err);
      setUploadError("Failed to upload image. Please try again.");
    } finally {
      setIsUploadingImage(false);
    }
  };

  const categories = [
    "All", "Progress Picture", "Workout Result", "Transformation Story", "Achievement", "General Discussion", "Challenge"
  ];

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPostContent.trim()) return;

    try {
      await addCommunityPost(newPostContent, newPostCategory, newPostImage || undefined);
      setNewPostContent("");
      setNewPostImage("");
      setShowAddForm(false);
      showNotice("Post shared to the AlexFitnessHub Athlete Feed!");
    } catch (err) {
      console.error(err);
    }
  };

  const handleLike = (postId: string) => {
    likePost(postId);
  };

  const handleCommentSubmit = (postId: string, e: React.FormEvent) => {
    e.preventDefault();
    const commentText = commentInputs[postId];
    if (!commentText || !commentText.trim()) return;

    commentOnPost(postId, commentText);
    setCommentInputs(prev => ({ ...prev, [postId]: "" }));
  };

  const openReportDialog = (post: (typeof communityPosts)[number]) => {
    if (!user) {
      showNotice("Please sign in to report a community post.", true);
      return;
    }
    setReportReason("inappropriate");
    setReportNote("");
    setReportError("");
    setReportingPost({
      id: post.id,
      authorId: post.userId,
      authorName: post.userUsername ? `@${post.userUsername}` : post.userDisplayName,
      snippet: post.content.slice(0, 200),
    });
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingPost || !user) return;
    setReportError("");
    setSubmittingReport(true);
    try {
      await submitCommunityReport({
        postId: reportingPost.id,
        postAuthorId: reportingPost.authorId,
        postSnippet: reportingPost.snippet,
        reason: reportReason,
        note: reportNote,
        reporterId: user.uid,
        reporterName: user.username ? `@${user.username}` : user.displayName || user.email || "Member",
      });
      setReportingPost(null);
      setReportNote("");
      showNotice("Report sent to the admin moderation queue for review.");
    } catch (err: any) {
      setReportError(err?.message || "Could not submit report. Please try again.");
    } finally {
      setSubmittingReport(false);
    }
  };

  const handleConfirmBlock = async (post: (typeof communityPosts)[number]) => {
    if (!user) {
      showNotice("Please sign in to block a user.", true);
      return;
    }
    if (post.userId === user.uid) return;
    setBlockingBusyId(post.userId);
    try {
      const displayName = post.userUsername ? `@${post.userUsername}` : post.userDisplayName;
      const updated = await blockCommunityUser({
        uid: user.uid,
        blockedUserId: post.userId,
        displayName,
      });
      setBlockedUsers(updated);
      setConfirmBlockPostId(null);
      showNotice(`Blocked ${displayName}. Their posts are now hidden from your feed.`);
    } catch (err: any) {
      showNotice(err?.message || "Could not block this user right now.", true);
    } finally {
      setBlockingBusyId(null);
    }
  };

  const handleUnblock = async (blockedUserId: string, label?: string) => {
    if (!user) return;
    setBlockingBusyId(blockedUserId);
    try {
      const updated = await unblockCommunityUser({
        uid: user.uid,
        blockedUserId,
      });
      setBlockedUsers(updated);
      showNotice(`Unblocked ${label || "member"}.`);
    } catch (err: any) {
      showNotice(err?.message || "Could not unblock this user right now.", true);
    } finally {
      setBlockingBusyId(null);
    }
  };

  const filteredPosts = communityPosts.filter(post => {
    if (post.status !== "active") return false;
    if (blockedIdSet.has(normalizeBlockKey(post.userId))) return false;
    if (filter === "All") return true;
    return post.category === filter;
  });

  // Admin reported posts
  const reportedPosts = communityPosts.filter(post => post.status === "reported" || (post.reports && post.reports.length > 0));

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8 animate-fade-in w-full max-w-full overflow-x-hidden">
      
      {/* HEADER SECTION banner */}
      <PageHero
        title="Athlete Community Forum"
        subtitle="AlexFitnessHub Athle-Net"
        description="Discuss routines, share progress weights, motivate fellow warriors, and coordinate fitness challenges in real-time. Share your transformation journey with the world."
        imageUrl="https://domf5oio6qrcr.cloudfront.net/medialibrary/2293/conversions/l0908b16207233934035-thumb.jpg"
        category="COMMUNITY ARENA"
      />

      <button
        type="button"
        onClick={() => setView("strength")}
        className="w-full flex items-center justify-between gap-3 p-4 rounded-2xl bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)]/50 transition active:scale-[0.99] text-left cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--primary)] text-white flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-black uppercase tracking-tight text-[var(--fg)] truncate">
              Strength Rankings &amp; Competitions
            </p>
            <p className="text-xs text-[var(--fg-muted)] truncate">
              Verify lifts, climb global leaderboards, earn badges, and share PRs.
            </p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-[var(--fg-muted)] shrink-0" />
      </button>

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-[#1C1C1C] p-4 sm:px-5 sm:py-4 rounded-2xl border border-[#E5E5E5] dark:border-[#303030] w-full max-w-full shadow-xs">
        <div className="text-left">
          <h3 className="text-xs font-black uppercase text-[#171717] dark:text-white font-sans">Share your Progress</h3>
          <p className="text-[10px] text-[#666666] dark:text-[#BDBDBD] font-medium font-sans">Publish an update, post a lifting photo, or discuss training tips with elite athletes.</p>
        </div>
        <button
          onClick={() => setShowAddForm(!showAddForm)}
          className="py-3 px-5 bg-[#E10600] hover:bg-[#B80500] text-white rounded-xl text-xs font-black font-mono uppercase tracking-widest flex items-center gap-2 transition duration-200 shadow-md shadow-[#E10600]/20 shrink-0 cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          {showAddForm ? "CLOSE PUBLISHER" : "SHARE UPDATE"}
        </button>
      </div>

      {successToast && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{successToast}</span>
        </div>
      )}

      {errorToast && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
          <span>{errorToast}</span>
        </div>
      )}

      {blockedUsers.length > 0 && (
        <div className="rounded-2xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden">
          <button
            type="button"
            onClick={() => setShowBlockedPanel((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--fg)]">
              <UserX className="w-4 h-4 text-[var(--fg-muted)]" />
              <span>Blocked users ({blockedUsers.length})</span>
              <span className="text-[11px] font-normal text-[var(--fg-muted)]">
                Their posts are hidden from your feed
              </span>
            </div>
            {showBlockedPanel ? (
              <ChevronUp className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[var(--fg-muted)] shrink-0" />
            )}
          </button>
          {showBlockedPanel && (
            <div className="px-4 pb-3.5 pt-1 flex flex-wrap gap-2 border-t border-[var(--line)]">
              {blockedUsers.map((entry) => (
                <div
                  key={entry.blockedUserId}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-xs"
                >
                  <span className="font-semibold text-[var(--fg)]">
                    {entry.displayName || entry.blockedUserId}
                  </span>
                  <button
                    type="button"
                    disabled={blockingBusyId === entry.blockedUserId}
                    onClick={() => void handleUnblock(entry.blockedUserId, entry.displayName)}
                    className="text-[11px] font-bold text-[var(--primary)] hover:underline cursor-pointer disabled:opacity-50"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* NEW POST FORM DRAWER */}
      {showAddForm && (
        <form onSubmit={handleCreatePost} id="community_publisher_form" className="bg-white dark:bg-[#1C1C1C] p-6 rounded-3xl border border-[#D4AF37]/40 shadow-lg space-y-4 animate-slide-in">
          <h3 className="text-xs font-black uppercase font-mono tracking-wider text-[#171717] dark:text-white flex items-center gap-2 border-b border-[#E5E5E5] dark:border-[#303030] pb-3">
            <Sparkles className="w-4 h-4 text-[#D4AF37]" />
            Vibe or Metric Updates
          </h3>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-bold text-[#666666] dark:text-[#BDBDBD] uppercase mb-1.5">Posting Category</label>
              <select
                value={newPostCategory}
                onChange={(e) => setNewPostCategory(e.target.value as any)}
                className="w-full p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white focus:border-[#E10600] focus:outline-none"
              >
                <option value="General Discussion">General Discussion</option>
                <option value="Progress Picture">Progress Picture</option>
                <option value="Workout Result">Workout Result/Logged Set</option>
                <option value="Transformation Story">Transformation Journey</option>
                <option value="Achievement">Major Milestones/PRs</option>
                <option value="Challenge">Ecosystem Fitness Challenge</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#666666] dark:text-[#BDBDBD] uppercase mb-1.5">Attach Image File or URL (Optional)</label>
              <div className="flex gap-2 items-center">
                <label className="flex items-center gap-1.5 px-3 py-2.5 bg-[#F7F7F7] dark:bg-[#141414] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 text-[#171717] dark:text-neutral-200 rounded-xl text-xs font-bold cursor-pointer transition shrink-0 border border-[#E5E5E5] dark:border-[#303030]">
                  {isUploadingImage ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#E10600]" />
                  ) : (
                    <Upload className="w-4 h-4 text-[#D4AF37]" />
                  )}
                  <span>{isUploadingImage ? "UPLOADING..." : "UPLOAD FILE"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageFileUpload}
                    disabled={isUploadingImage}
                    className="hidden"
                  />
                </label>
                <input
                  type="url"
                  value={newPostImage}
                  onChange={(e) => setNewPostImage(e.target.value)}
                  placeholder="https://alexfitnesshub.com/media/photo.jpg"
                  className="w-full p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white placeholder:text-[#666666] dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E10600]"
                />
              </div>
              {newPostImage && (
                <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium mt-1 truncate">
                  Image attached: {newPostImage.substring(0, 50)}...
                </p>
              )}
              {uploadError && (
                <p className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold mt-1">
                  {uploadError}
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-[#666666] dark:text-[#BDBDBD] uppercase mb-1.5">Update Message Content</label>
            <textarea
              required
              rows={4}
              value={newPostContent}
              onChange={(e) => setNewPostContent(e.target.value)}
              placeholder="What compound lifts did you complete? Share raw thoughts or recovery protein smoothies recipes..."
              className="w-full p-3 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white placeholder:text-[#666666] dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E10600]"
            />
          </div>

          <button
            type="submit"
            className="w-full py-3 bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black font-mono uppercase tracking-widest rounded-xl transition cursor-pointer"
          >
            PUBLISH TO FEED
          </button>
        </form>
      )}

      {/* FILTER BUTTONS & MAIN FEED LAYOUT */}
      <div className="grid lg:grid-cols-12 gap-8 items-start">
        
        {/* FILTERS COLUMN */}
        <div className="lg:col-span-3 space-y-4">
          <div className="bg-white dark:bg-[#1C1C1C] p-4 rounded-3xl border border-[#E5E5E5] dark:border-[#303030] shadow-xs">
            <h3 className="text-[10px] font-black uppercase font-mono tracking-widest text-[#666666] dark:text-[#BDBDBD] mb-3 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-[#E10600]" /> Filter Category
            </h3>
            <div className="flex flex-row lg:flex-col flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setFilter(cat)}
                  className={`w-auto lg:w-full text-left px-3 py-2 text-xs rounded-xl transition font-mono cursor-pointer ${
                    filter === cat
                      ? "bg-[#E10600]/15 text-[#E10600] font-bold border border-[#E10600]/30"
                      : "text-[#666666] dark:text-[#BDBDBD] hover:bg-[#F7F7F7] dark:hover:bg-[#141414] hover:text-[#171717] dark:hover:text-white border border-transparent"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* SYSTEM GUIDELINES */}
          <div className="bg-white dark:bg-[#1C1C1C] p-4 rounded-3xl border border-[#E5E5E5] dark:border-[#303030] text-[10px] text-[#666666] dark:text-[#BDBDBD] space-y-2 leading-relaxed shadow-xs">
            <h4 className="font-bold text-[#171717] dark:text-neutral-200 uppercase font-mono tracking-wide flex items-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5 text-[#D4AF37]" />
              FEED GUIDELINES
            </h4>
            <p>1. Highly motivational attitude expected. Hostile commentary is auto-reported.</p>
            <p>2. Share realistic nutritional stats, weights, and routine benchmarks.</p>
          </div>
        </div>

        {/* FEED COLUMN */}
        <div className="lg:col-span-9 space-y-6">
          {filteredPosts.length === 0 ? (
            <div className="p-12 text-center bg-white dark:bg-[#1C1C1C] rounded-3xl border border-[#E5E5E5] dark:border-[#303030] text-[#666666] dark:text-[#BDBDBD] text-xs font-mono">
              No matching community posts found for "{filter}". Click share to make the very first statement!
            </div>
          ) : (
            filteredPosts.map((post) => {
              const hasLiked = user && post.likes.includes(user.uid);
              return (
                <div 
                  key={post.id} 
                  id={`community_feed_post_${post.id}`} 
                  className="bg-white dark:bg-[#1C1C1C] p-5 sm:p-6 rounded-3xl border border-[#E5E5E5] dark:border-[#303030] space-y-4 shadow-sm"
                >
                  {/* Poster header */}
                  <div className="flex justify-between items-start gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {(() => {
                        const isOwnPost = user && post.userId === user.uid;
                        const avatarSrc = isOwnPost ? (user.photoURL || post.userPhotoUrl) : post.userPhotoUrl;
                        const handle = isOwnPost
                          ? (user.username ? `@${user.username}` : post.userDisplayName)
                          : (post.userUsername ? `@${post.userUsername}` : post.userDisplayName);
                        const initial = (handle || "AT").replace(/^@+/, "").substring(0, 2).toUpperCase();
                        return (
                          <>
                            <div className="h-9 w-9 bg-[#E10600] text-white font-mono font-black rounded-full overflow-hidden flex items-center justify-center text-xs shrink-0">
                              {avatarSrc ? (
                                <img
                                  src={avatarSrc}
                                  alt={handle}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                initial
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#171717] dark:text-white flex items-center gap-1.5 leading-none flex-wrap">
                                <span className="truncate">{handle}</span>
                                <span className="text-[9px] font-mono uppercase bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] px-1.5 py-0.5 rounded text-[#9A7812] dark:text-[#F4D06F]">{post.category}</span>
                              </div>
                              <span className="text-[9px] text-[#666666] dark:text-neutral-500 font-mono mt-1 block">
                                {new Date(post.createdAt).toLocaleDateString(undefined, { hour: "2-digit", minute:"2-digit" })}
                              </span>
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {user && post.userId !== user.uid && (
                        confirmBlockPostId === post.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={blockingBusyId === post.userId}
                              onClick={() => void handleConfirmBlock(post)}
                              className="px-2.5 py-1 rounded-lg bg-[var(--primary)] text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              {blockingBusyId === post.userId ? "..." : "Confirm Block"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmBlockPostId(null)}
                              className="px-2 py-1 rounded-lg bg-[var(--bg)] border border-[var(--line)] text-[var(--fg)] text-[10px] font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmBlockPostId(post.id)}
                            className="p-1.5 text-[var(--fg-muted)] hover:text-[var(--primary)] hover:bg-[var(--bg)] rounded-lg transition cursor-pointer"
                            title="Block this user"
                            aria-label="Block this user"
                          >
                            <UserX className="w-4 h-4" />
                          </button>
                        )
                      )}

                      <button 
                        type="button"
                        onClick={() => openReportDialog(post)}
                        className="p-1.5 text-[#666666] dark:text-neutral-500 hover:text-amber-500 hover:bg-amber-500/10 rounded-lg transition cursor-pointer shrink-0"
                        title="Report Post for review"
                        aria-label="Report post"
                      >
                        <AlertTriangle className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Post Content */}
                  <div className="text-xs text-[#171717] dark:text-neutral-200 leading-relaxed font-sans whitespace-pre-wrap break-words">
                    {post.content}
                  </div>

                  {/* Post Image attachment */}
                  {post.imageUrl ? (
                    <div className="rounded-2xl overflow-hidden border border-[#E5E5E5] dark:border-[#303030] max-h-80 bg-[#F7F7F7] dark:bg-[#111]">
                      <img 
                        src={post.imageUrl} 
                        alt="Community upload Attachment" 
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain max-h-80 mx-auto" 
                      />
                    </div>
                  ) : null}

                  {/* Likes, Report Counters */}
                  <div className="flex items-center gap-6 border-t border-b border-[#E5E5E5] dark:border-[#303030] py-2.5 text-xs text-[#666666] dark:text-[#BDBDBD]">
                    <button 
                      onClick={() => handleLike(post.id)}
                      className={`flex items-center gap-1.5 hover:text-[#E10600] transition-colors cursor-pointer ${
                        hasLiked ? "text-[#E10600] font-bold" : ""
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${hasLiked ? "fill-[#E10600] text-[#E10600]" : ""}`} />
                      <span>{post.likes.length} Likes</span>
                    </button>

                    <span className="flex items-center gap-1.5 font-mono">
                      <MessageSquare className="w-4 h-4" />
                      <span>{post.comments.length} Comments</span>
                    </span>
                  </div>

                  {/* Comments Stack */}
                  <div className="space-y-2.5">
                    {post.comments.map((comm) => {
                      const isOwnComment = user && comm.userId === user.uid;
                      const commHandle = isOwnComment
                        ? (user.username ? `@${user.username}` : comm.userDisplayName)
                        : (comm.userUsername ? `@${comm.userUsername}` : comm.userDisplayName);
                      return (
                        <div key={comm.id} className="p-3 bg-[#F7F7F7] dark:bg-[#141414] rounded-xl border border-[#E5E5E5] dark:border-[#303030] text-xs">
                          <div className="flex justify-between items-center mb-1">
                            <strong className="text-[#171717] dark:text-white text-[11px]">{commHandle}</strong>
                            <span className="text-[8px] font-mono text-[#666666] dark:text-neutral-500">{new Date(comm.createdAt).toLocaleDateString()}</span>
                          </div>
                          <p className="text-[#171717] dark:text-neutral-300 font-sans break-words">{comm.content}</p>
                        </div>
                      );
                    })}

                    {/* Write comment input bar */}
                    <form 
                      onSubmit={(e) => handleCommentSubmit(post.id, e)}
                      className="flex gap-2 items-center pt-2"
                    >
                      <input
                        type="text"
                        value={commentInputs[post.id] || ""}
                        onChange={(e) => setCommentInputs(prev => ({ ...prev, [post.id]: e.target.value }))}
                        placeholder="Say something motivating to this athlete..."
                        className="flex-1 p-2.5 bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] rounded-xl text-xs text-[#171717] dark:text-white placeholder:text-[#666666] dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E10600] font-sans"
                      />
                      <button 
                        type="submit"
                        className="p-2.5 bg-[#E10600] text-white rounded-xl hover:bg-[#B80500] transition cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  </div>

                </div>
              );
            })
          )}

          {/* ADMIN MODERATION BAR ONLY SHOWN IF CONTENT IS FLAGGED */}
          {user && user.role === "admin" && reportedPosts.length > 0 && (
            <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/30 p-6 rounded-3xl space-y-4">
              <h3 className="text-xs font-black uppercase font-mono tracking-widest text-rose-700 dark:text-rose-400 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                Moderator Review Lab ({reportedPosts.length} Items)
              </h3>
              
              <div className="space-y-3">
                {reportedPosts.map(p => (
                  <div key={p.id} className="p-4 bg-white dark:bg-[#1C1C1C] border border-rose-200 dark:border-rose-500/30 rounded-2xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#171717] dark:text-white">{p.userDisplayName}</span>
                        <span className="text-[10px] bg-amber-500/20 text-amber-700 dark:text-amber-400 font-bold px-1.5 rounded">{p.reports?.length || 0} Flags</span>
                      </div>
                      <p className="text-[#666666] dark:text-neutral-400 font-sans italic">"{p.content.substring(0,80)}..."</p>
                    </div>

                    <div className="flex gap-2">
                      <button 
                        onClick={() => moderatePost(p.id, "approve")}
                        className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-[10px] font-bold font-mono tracking-wider hover:bg-emerald-500 transition cursor-pointer"
                      >
                        APPROVE
                      </button>
                      <button 
                        onClick={() => moderatePost(p.id, "delete")}
                        className="px-3 py-1.5 bg-[#E10600] text-white rounded-xl text-[10px] font-bold font-mono tracking-wider hover:bg-[#B80500] transition flex items-center gap-1 cursor-pointer"
                      >
                        <Trash className="w-3 h-3" />
                        PURGE
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>

      </div>

      {/* REPORT POST MODAL */}
      {reportingPost && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report_post_title"
        >
          <form
            onSubmit={handleSubmitReport}
            className="w-full max-w-md rounded-3xl bg-[var(--surface)] border border-[var(--line)] shadow-xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="report_post_title" className="text-sm font-black uppercase tracking-tight text-[var(--fg)] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                  Report Post
                </h3>
                <p className="text-xs text-[var(--fg-muted)] mt-0.5">
                  Flagged post by {reportingPost.authorName} will be sent to the moderation team.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportingPost(null)}
                className="p-1.5 rounded-xl text-[var(--fg-muted)] hover:text-[var(--fg)] hover:bg-[var(--bg)] cursor-pointer"
                aria-label="Close report dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {reportingPost.snippet && (
              <div className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-xs text-[var(--fg-muted)] italic line-clamp-3">
                “{reportingPost.snippet}”
              </div>
            )}

            <div className="space-y-2">
              <label className="block text-[11px] font-bold uppercase tracking-wide text-[var(--fg-muted)]">
                Reason
              </label>
              <div className="space-y-1.5">
                {REPORT_REASON_OPTIONS.map((opt) => (
                  <label
                    key={opt.value}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                      reportReason === opt.value
                        ? "border-[var(--primary)] bg-[var(--bg)] text-[var(--fg)] font-bold"
                        : "border-[var(--line)] text-[var(--fg-muted)] hover:bg-[var(--bg)]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="report-reason"
                      value={opt.value}
                      checked={reportReason === opt.value}
                      onChange={() => setReportReason(opt.value)}
                      className="accent-[var(--primary)]"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wide text-[var(--fg-muted)]">
                Optional note ({reportNote.length}/300)
              </label>
              <textarea
                rows={3}
                maxLength={300}
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                placeholder="Add helpful context for reviewers..."
                className="w-full p-2.5 rounded-xl text-xs bg-[var(--bg)] border border-[var(--line)] text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:outline-none focus:border-[var(--primary)]"
              />
            </div>

            {reportError && (
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                {reportError}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReportingPost(null)}
                className="min-h-[38px] px-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-xs font-bold text-[var(--fg)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReport}
                className="min-h-[38px] px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-60"
              >
                {submittingReport ? "Submitting..." : "Submit Report"}
              </button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
}
