import React, { useState } from "react";
import { useApp } from "../context/AppContext";
import PageHero from "./PageHero";
import { uploadMediaToCloud } from "../utils/mediaStorageService";
import { 
  MessageSquare, Heart, AlertTriangle, Send, ShieldAlert, Check,
  Sparkles, Filter, PlusCircle, CheckCircle, Tag, Image, Trash, Upload, Loader2,
  Trophy, ChevronRight
} from "lucide-react";

export default function CommunityView() {
  const { 
    user, 
    communityPosts, 
    addCommunityPost, 
    likePost, 
    commentOnPost, 
    reportPost, 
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
  const [uploadError, setUploadError] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);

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
      setSuccessToast("Post shared to the AlexFitnessHub Athlete Feed!");
      setTimeout(() => setSuccessToast(""), 3500);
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

  const handleReport = (postId: string) => {
    reportPost(postId);
    setSuccessToast("Content reported to administrators for strict review.");
    setTimeout(() => setSuccessToast(""), 3000);
  };

  const filteredPosts = communityPosts.filter(post => {
    if (filter === "All") return post.status === "active";
    return post.category === filter && post.status === "active";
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
          <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          {successToast}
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

                    <button 
                      onClick={() => handleReport(post.id)}
                      className="p-1.5 text-[#666666] dark:text-neutral-500 hover:text-amber-500 hover:bg-amber-500/10 rounded-lg transition cursor-pointer shrink-0"
                      title="Report Post for review"
                    >
                      <AlertTriangle className="w-4 h-4" />
                    </button>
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

    </div>
  );
}
