import React, { useState } from "react";
import { useApp } from "../context/AppContext";
import { 
  Star, MessageSquare, Plus, Award, Shield, Check, Image, Trash,
  TrendingDown, TrendingUp, Sparkles, Filter, ShieldCheck, Heart
} from "lucide-react";

export default function SuccessView() {
  const { 
    user, 
    testimonials, 
    submitTestimonial, 
    approveTestimonial, 
    deleteTestimonial 
  } = useApp();

  const [activeCategoryFilter, setActiveCategoryFilter] = useState<string>("All");
  const [showSubmitModal, setShowSubmitModal] = useState(false);

  // New Testimonial Form variables
  const [category, setCategory] = useState<"Weight Loss" | "Muscle Building" | "General Journey" | "Transformation Story">("Weight Loss");
  const [rating, setRating] = useState(5);
  const [content, setContent] = useState("");
  const [beforeImage, setBeforeImage] = useState("");
  const [afterImage, setAfterImage] = useState("");

  const [toastMessage, setToastMessage] = useState("");

  const handleTestimonialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;

    try {
      await submitTestimonial(category, rating, content, beforeImage || undefined, afterImage || undefined);
      setContent("");
      setBeforeImage("");
      setAfterImage("");
      setShowSubmitModal(false);
      setToastMessage("Story submitted successfully! To maintain pristine authentic guidelines, it is currently in admin queue.");
      setTimeout(() => setToastMessage(""), 4500);
    } catch (err) {
      console.error(err);
    }
  };

  // Only show approved stories to public
  const publicStories = testimonials.filter(t => {
    const isApproved = t.approved;
    if (activeCategoryFilter === "All") return isApproved;
    return isApproved && t.category === activeCategoryFilter;
  });

  // Admin pending queue
  const adminPendingQueue = testimonials.filter(t => !t.approved);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8 animate-fade-in">
      
      {/* EXQUISITE HEADER HERO */}
      <div className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-6 relative overflow-hidden flex flex-col sm:flex-row items-center justify-between gap-6 shadow-xs">
        <div className="absolute top-0 right-0 h-40 w-40 bg-radial-[circle_at_center,_rgba(212,175,55,0.08)_15%,_transparent_60%]" />
        
        <div>
          <span className="text-[10px] font-bold text-[#B58F1D] dark:text-[#F4D06F] font-mono uppercase tracking-widest bg-[#D4AF37]/15 border border-[#D4AF37]/30 px-2.5 py-1 rounded-full">
            ALEXFITNESSHUB HALL OF FAME
          </span>
          <h1 className="text-2xl font-black text-[#171717] dark:text-white mt-3 leading-none tracking-tight">
            Success Stories & Transformations
          </h1>
          <p className="text-xs text-[#666666] dark:text-[#BDBDBD] mt-2 max-w-lg leading-relaxed">
            Real athlete results with verified before & after indices and rating logs. True results from AlexFitnessHub program schedules.
          </p>
        </div>

        <button
          onClick={() => setShowSubmitModal(!showSubmitModal)}
          className="py-3 px-5 bg-[#E10600] hover:bg-[#B80500] text-white rounded-xl text-xs font-black font-mono uppercase tracking-widest flex items-center gap-2 transition duration-200 shadow-md shadow-[#E10600]/20 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          {showSubmitModal ? "CLOSE SUBMISSION" : "WRITE MY STORY"}
        </button>
      </div>

      {toastMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          {toastMessage}
        </div>
      )}

      {/* BEFORE / AFTER SUBMISSION BOX */}
      {showSubmitModal && (
        <form onSubmit={handleTestimonialSubmit} className="bg-white dark:bg-[#1C1C1C] p-6 rounded-3xl border border-[#D4AF37]/35 shadow-lg space-y-4 animate-slide-in">
          <h3 className="text-xs font-black uppercase font-mono tracking-wider text-[#171717] dark:text-white flex items-center gap-2 border-b border-[#E5E5E5] dark:border-[#303030] pb-3">
            <Award className="w-4 h-4 text-[#D4AF37]" />
            File Testimonial Log Form
          </h3>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[10px] font-bold text-[#666666] dark:text-[#BDBDBD] uppercase mb-1.5">Focus Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as any)}
                className="w-full p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white focus:border-[#E10600] focus:outline-none"
              >
                <option value="Weight Loss">Weight Loss & Shred</option>
                <option value="Muscle Building">Muscle Building Bulking</option>
                <option value="General Journey">General Journey</option>
                <option value="Transformation Story">Transformation Story</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#666666] dark:text-[#BDBDBD] uppercase mb-1.5">Star Rating Metric</label>
              <div className="flex gap-1 py-1">
                {[1, 2, 3, 4, 5].map(num => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setRating(num)}
                    className="p-1 hover:scale-110 transition cursor-pointer"
                  >
                    <Star className={`w-5 h-5 ${num <= rating ? "fill-[#D4AF37] text-[#D4AF37]" : "text-neutral-300 dark:text-neutral-700"}`} />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#666666] dark:text-[#BDBDBD] uppercase mb-1.5">Before Picture URL (Optional)</label>
              <input
                type="url"
                value={beforeImage}
                onChange={(e) => setBeforeImage(e.target.value)}
                placeholder="https://alexfitnesshub.com/media/before.jpg"
                className="w-full p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white placeholder-[#888888] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E10600]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-bold text-[#666666] dark:text-[#BDBDBD] uppercase mb-1.5">After Picture URL (Optional)</label>
              <input
                type="url"
                value={afterImage}
                onChange={(e) => setAfterImage(e.target.value)}
                placeholder="https://alexfitnesshub.com/media/after.jpg"
                className="w-full p-2.5 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white placeholder-[#888888] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E10600]"
              />
            </div>

            <div className="flex flex-col justify-end">
              <span className="text-[9px] text-[#666666] dark:text-neutral-400 mb-1 font-mono">Note: Accurate descriptions provide immense motivation to the ecosystem.</span>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold text-[#666666] dark:text-[#BDBDBD] uppercase mb-1.5">My Comprehensive Journey Feedback</label>
            <textarea
              required
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="What specifically changed? Address meals, strength increases, weight shifts, and AI coach interactions..."
              className="w-full p-3 rounded-xl text-xs bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-[#171717] dark:text-white placeholder-[#888888] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E10600]"
            />
          </div>

          <button
            type="submit"
            className="w-full py-3 bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black font-mono uppercase tracking-widest rounded-xl transition cursor-pointer"
          >
            SUBMIT TO PENDING QUEUE
          </button>
        </form>
      )}

      {/* FILTER BUTTONS & STORY FEED */}
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5E5E5] dark:border-[#303030] pb-3">
          <span className="text-xs font-bold text-[#666666] dark:text-[#BDBDBD] font-mono uppercase">Verified Testimonial Feeds</span>
          
          <div className="flex gap-1.5 bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] p-1 rounded-xl overflow-x-auto max-w-full shrink-0 no-scrollbar">
            {["All", "Weight Loss", "Muscle Building", "General Journey", "Transformation Story"].map(tFilter => (
              <button
                key={tFilter}
                onClick={() => setActiveCategoryFilter(tFilter)}
                className={`px-3 py-1.5 rounded-lg text-[9px] font-mono uppercase font-black transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                  activeCategoryFilter === tFilter
                    ? "bg-[#E10600] text-white font-bold shadow-sm"
                    : "text-[#666666] dark:text-[#BDBDBD] hover:text-[#171717] dark:hover:text-white"
                }`}
              >
                {tFilter}
              </button>
            ))}
          </div>
        </div>

        {/* STORIES GRID */}
        {publicStories.length === 0 ? (
          <div className="p-12 text-center bg-white dark:bg-[#1C1C1C] rounded-3xl border border-[#E5E5E5] dark:border-[#303030] text-[#666666] dark:text-[#BDBDBD] text-xs font-mono">
            No verified success stories available in this category. Be the first to share your glorious progress!
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-6">
            {publicStories.map((story) => (
              <div key={story.id} className="bg-white dark:bg-[#1C1C1C] p-6 rounded-3xl border border-[#E5E5E5] dark:border-[#303030] space-y-4 flex flex-col justify-between shadow-sm min-w-0">
                <div className="space-y-3 min-w-0">
                  
                  {/* Rating Stars Header */}
                  <div className="flex justify-between items-start gap-2">
                    <div className="flex gap-0.5 shrink-0">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star key={i} className={`w-4 h-4 ${i < story.rating ? "fill-[#D4AF37] text-[#D4AF37]" : "text-neutral-300 dark:text-neutral-700"}`} />
                      ))}
                    </div>

                    <span className="text-[9px] font-black uppercase font-mono text-[#B58F1D] dark:text-[#F4D06F] bg-[#D4AF37]/15 px-2 py-0.5 rounded-full border border-[#D4AF37]/30 shrink-0">
                      {story.category}
                    </span>
                  </div>

                  {/* Body Content */}
                  <div className="text-xs text-[#171717] dark:text-neutral-200 leading-relaxed italic font-sans whitespace-pre-line break-words">
                    "{story.content}"
                  </div>

                  {/* Before & After Image Attachment Side-by-Side if available */}
                  {Boolean(story.beforeImageUrl || story.afterImageUrl) ? (
                    <div className="grid grid-cols-2 gap-2 pt-2">
                      {story.beforeImageUrl ? (
                        <div className="relative rounded-xl overflow-hidden border border-[#E5E5E5] dark:border-[#303030] bg-[#F7F7F7] dark:bg-[#141414] h-36 sm:h-44 w-full flex flex-col">
                          <img 
                            src={story.beforeImageUrl} 
                            alt="Before program" 
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain" 
                          />
                          <span className="absolute bottom-1.5 left-1.5 bg-black/80 text-white font-mono text-[8px] font-black uppercase px-2 py-0.5 rounded backdrop-blur-xs">BEFORE</span>
                        </div>
                      ) : null}
                      {story.afterImageUrl ? (
                        <div className="relative rounded-xl overflow-hidden border border-emerald-500/30 bg-[#F7F7F7] dark:bg-[#141414] h-36 sm:h-44 w-full flex flex-col">
                          <img 
                            src={story.afterImageUrl} 
                            alt="After program peak form" 
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain" 
                          />
                          <span className="absolute bottom-1.5 left-1.5 bg-emerald-600 text-white font-mono text-[8px] font-black uppercase px-2 py-0.5 rounded shadow-sm">AFTER</span>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                </div>

                {/* Author profile tag */}
                <div className="flex justify-between items-center border-t border-[#E5E5E5] dark:border-[#303030] pt-3 mt-4 text-[10px] text-[#666666] dark:text-[#BDBDBD] font-mono">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className="h-6 w-6 bg-[#E10600] text-white font-bold rounded-lg flex items-center justify-center text-[10px] shrink-0">
                      {story.userDisplayName ? story.userDisplayName[0].toUpperCase() : "A"}
                    </div>
                    <strong className="truncate text-[#171717] dark:text-white">{story.userDisplayName}</strong>
                  </div>
                  <span className="shrink-0 text-[#666666] dark:text-neutral-400">{new Date(story.createdAt).toLocaleDateString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ADMIN LEVEL TESTIMONIAL APPROVALS QUEUE */}
      {user && user.role === "admin" && adminPendingQueue.length > 0 && (
        <div className="bg-white dark:bg-[#1C1C1C] border border-[#D4AF37]/35 p-6 rounded-3xl space-y-4">
          <h3 className="text-xs font-black uppercase font-mono tracking-widest text-[#B58F1D] dark:text-[#F4D06F] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#D4AF37]" />
            Admin Pending Testimonials Hub ({adminPendingQueue.length} Queue Logs)
          </h3>

          <div className="grid md:grid-cols-2 gap-4">
            {adminPendingQueue.map(item => (
              <div key={item.id} className="p-4 bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] rounded-2xl space-y-3 text-xs">
                <div className="flex justify-between items-center">
                  <strong className="text-[#171717] dark:text-white font-bold">{item.userDisplayName} ({item.userEmail})</strong>
                  <span className="text-[10px] bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] text-[#B58F1D] dark:text-[#F4D06F] font-mono font-bold px-1.5 rounded">{item.category}</span>
                </div>

                <p className="text-[#171717] dark:text-neutral-200 font-sans italic">"{item.content}"</p>

                <div className="flex gap-2 justify-end pt-2">
                  <button
                    onClick={() => approveTestimonial(item.id)}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black font-mono uppercase tracking-wider rounded-lg transition cursor-pointer"
                  >
                    APPROVE STORY
                  </button>
                  <button
                    onClick={() => deleteTestimonial(item.id)}
                    className="px-3.5 py-1.5 bg-[#E10600] hover:bg-[#B80500] text-white text-[10px] font-black font-mono uppercase tracking-wider rounded-lg transition cursor-pointer"
                  >
                    PURGE
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  );
}
