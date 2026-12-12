import React, { useState } from "react";
import { useApp } from "../context/AppContext";
import { PopupTestimonial } from "../types";
import { uploadMediaToCloud } from "../utils/mediaStorageService";
import { 
  Plus, Edit2, Trash2, Check, X, ShieldAlert, Calendar, Star, Search, RotateCcw, HelpCircle 
} from "lucide-react";
import { samplePopupTestimonials } from "../data/sampleTestimonials";

export const TestimonialAdminManager: React.FC = () => {
  const { 
    popupTestimonials, 
    addPopupTestimonial, 
    updatePopupTestimonial, 
    deletePopupTestimonial 
  } = useApp();

  const [searchQuery, setSearchQuery] = useState("");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form State
  const [name, setName] = useState("");
  const [country, setCountry] = useState("United States");
  const [avatar, setAvatar] = useState("");
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState("");
  const [membershipPlan, setMembershipPlan] = useState("Premium Monthly");
  const [createdAt, setCreatedAt] = useState("");
  const [status, setStatus] = useState<"enabled" | "disabled">("enabled");

  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmBulkReseed, setConfirmBulkReseed] = useState(false);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setUploadProgress("Uploading avatar to permanent cloud storage...");

    try {
      const downloadURL = await uploadMediaToCloud(file, `testimonial_${Date.now()}`, "image", (pct, status) => {
        setUploadProgress(status);
      });
      
      if (downloadURL) {
        setAvatar(downloadURL);
        setUploadProgress("Upload successful!");
        setTimeout(() => setUploadProgress(""), 2000);
      }
    } catch (err) {
      console.error("Failed to upload testimonial avatar:", err);
      setErrorMsg("Failed to upload avatar image to cloud storage.");
    } finally {
      setUploading(false);
    }
  };

  const resetForm = () => {
    setName("");
    setCountry("United States");
    setAvatar("");
    setRating(5);
    setReview("");
    setMembershipPlan("Premium Monthly");
    setCreatedAt(new Date().toISOString().substring(0, 16)); // Current local ISO timestamp
    setStatus("enabled");
    setEditingId(null);
    setErrorMsg("");
  };

  const handleOpenAdd = () => {
    resetForm();
    setIsFormOpen(true);
  };

  const handleEdit = (item: PopupTestimonial) => {
    setEditingId(item.id);
    setName(item.name);
    setCountry(item.country);
    setAvatar(item.avatar);
    setRating(item.rating);
    setReview(item.review);
    setMembershipPlan(item.membership_plan);
    
    // Parse ISO date to datetime-local string
    try {
      const d = new Date(item.created_at);
      const offset = d.getTimezoneOffset();
      const localDate = new Date(d.getTime() - (offset * 60 * 1000));
      setCreatedAt(localDate.toISOString().substring(0, 16));
    } catch {
      setCreatedAt(new Date().toISOString().substring(0, 16));
    }

    setStatus(item.status);
    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (!name.trim()) {
      setErrorMsg("Customer name is required.");
      return;
    }
    if (!review.trim()) {
      setErrorMsg("Review content is required.");
      return;
    }

    const isoDate = createdAt ? new Date(createdAt).toISOString() : new Date().toISOString();

    const data: Omit<PopupTestimonial, "id"> = {
      name: name.trim(),
      country: country.trim(),
      avatar: avatar.trim() || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name)}`,
      rating,
      review: review.trim(),
      membership_plan: membershipPlan,
      created_at: isoDate,
      status
    };

    try {
      if (editingId) {
        await updatePopupTestimonial(editingId, { ...data, id: editingId });
        setSuccessMsg("Testimonial updated successfully!");
      } else {
        await addPopupTestimonial(data);
        setSuccessMsg("Testimonial added successfully!");
      }
      setIsFormOpen(false);
      resetForm();
      setTimeout(() => setSuccessMsg(""), 3000);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to save testimonial.");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deletePopupTestimonial(id);
      setConfirmDeleteId(null);
      setSuccessMsg("Review deleted successfully!");
      setTimeout(() => setSuccessMsg(""), 3000);
    } catch (err: any) {
      setErrorMsg("Failed to delete review.");
    }
  };

  const toggleStatus = async (item: PopupTestimonial) => {
    const nextStatus = item.status === "enabled" ? "disabled" : "enabled";
    try {
      await updatePopupTestimonial(item.id, { status: nextStatus });
    } catch (err) {
      console.error("Error toggling status", err);
    }
  };

  const handleBulkReseed = async () => {
    try {
      let count = 0;
      for (const item of samplePopupTestimonials) {
        if (!popupTestimonials.some(t => t.id === item.id)) {
          const { id, ...rest } = item;
          await addPopupTestimonial(rest);
          count++;
        }
      }
      setConfirmBulkReseed(false);
      setSuccessMsg(`Successfully re-seeded default testimonials! Added ${count} missing records.`);
      setTimeout(() => setSuccessMsg(""), 4000);
    } catch (err) {
      setErrorMsg("Reseeding failed.");
    }
  };

  // Filter list
  const filtered = popupTestimonials.filter(item => {
    const q = searchQuery.toLowerCase();
    return (
      item.name.toLowerCase().includes(q) ||
      item.country.toLowerCase().includes(q) ||
      item.review.toLowerCase().includes(q) ||
      item.membership_plan.toLowerCase().includes(q)
    );
  });

  return (
    <div id="testimonial-manager" className="bg-white dark:bg-[#121216] p-4 sm:p-6 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 space-y-6 w-full max-w-full overflow-hidden">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h3 className="text-base font-bold text-[#171717] dark:text-white tracking-tight flex flex-wrap items-center gap-2">
            Customer Reviews & Popup Testimonial Hub
            <span className="text-[10px] bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 px-2 py-0.5 rounded-full font-bold uppercase font-mono">
              Live Popups Enabled
            </span>
          </h3>
          <p className="text-[11px] text-[#555555] dark:text-neutral-400 leading-normal mt-0.5">
            Configure live customer testimonials, enable/disable popups, delete reviews, and schedule publication timestamps.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          {confirmBulkReseed ? (
            <div className="flex items-center gap-1.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 px-2.5 py-1 rounded-xl">
              <span className="text-[11px] font-bold text-[#171717] dark:text-neutral-200">Re-seed 30 defaults?</span>
              <button
                type="button"
                onClick={handleBulkReseed}
                className="min-h-[34px] px-2.5 py-1 bg-[#E53935] hover:bg-[#C62828] text-white text-[10px] font-bold uppercase rounded-lg cursor-pointer"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmBulkReseed(false)}
                className="min-h-[34px] px-2 py-1 bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-[#444444] dark:text-neutral-300 text-[10px] font-bold rounded-lg cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmBulkReseed(true)}
              className="flex-1 min-h-[40px] sm:flex-initial inline-flex items-center justify-center gap-1 text-[#333333] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-neutral-800 px-3 py-1.5 text-xs font-semibold rounded-xl transition cursor-pointer"
              title="Bulk reseed standard 30 reviews to the database"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore 30 Defaults
            </button>
          )}

          <button
            onClick={handleOpenAdd}
            className="flex-1 min-h-[40px] sm:flex-initial inline-flex items-center justify-center gap-1.5 bg-[#E53935] hover:bg-[#C62828] text-white px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider rounded-xl transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Testimonial
          </button>
        </div>
      </div>

      {/* Messages */}
      {successMsg && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-xs font-semibold flex items-center gap-2 animate-fade-in">
          <Check className="w-4 h-4 shrink-0" />
          {successMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 rounded-xl text-xs font-semibold flex items-center gap-2 animate-fade-in">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          {errorMsg}
        </div>
      )}

      {/* Search & Stats Bar */}
      <div className="grid sm:grid-cols-12 gap-4 items-center">
        <div className="sm:col-span-8 relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#777777] dark:text-neutral-500 w-4 h-4" />
          <input
            type="text"
            placeholder="Search reviews by name, country, review text, or membership..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="text-xs min-h-[42px] pl-10 pr-4 py-2.5 rounded-xl w-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#777777] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935] transition"
          />
        </div>

        <div className="sm:col-span-4 flex flex-wrap justify-between sm:justify-end gap-2 sm:gap-4 text-xs font-mono font-bold text-[#555555] dark:text-neutral-400 tabular-nums">
          <span>Total: {popupTestimonials.length}</span>
          <span>Enabled: {popupTestimonials.filter(t => t.status === "enabled").length}</span>
          <span>Disabled: {popupTestimonials.filter(t => t.status === "disabled").length}</span>
        </div>
      </div>

      {/* List / Table Grid */}
      <div className="border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl overflow-hidden bg-[#F7F7F7] dark:bg-[#18181D]">
        <div className="max-h-96 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="p-12 text-center text-[#777777] dark:text-neutral-500 text-xs">
              <Search className="w-8 h-8 text-[#999999] dark:text-neutral-600 mx-auto mb-2" />
              No testimonials match your filter criteria.
            </div>
          ) : (
            <div className="divide-y divide-[#EAEAEA] dark:divide-neutral-800/80">
              {filtered.map((item) => {
                const isScheduledFuture = new Date(item.created_at) > new Date();
                return (
                  <div key={item.id} className="p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:bg-white dark:hover:bg-[#1E1E24] transition">
                    <div className="flex items-start gap-3">
                      {/* Avatar */}
                      {item.avatar ? (
                        <img
                          src={item.avatar}
                          alt={item.name}
                          className="w-10 h-10 rounded-full object-cover border border-[#D4D4D4] dark:border-neutral-700 mt-1"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 mt-1 flex items-center justify-center font-bold text-[#333333] dark:text-neutral-300 text-xs">
                          {item.name ? item.name[0] : "A"}
                        </div>
                      )}

                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h5 className="font-bold text-xs text-[#171717] dark:text-white">
                            {item.name}
                          </h5>
                          <span className="text-[10px] text-[#555555] dark:text-neutral-400 font-mono">
                            ({item.country})
                          </span>
                          <span className="text-[9px] bg-white dark:bg-[#121216] text-[#333333] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-800 px-1.5 py-0.5 rounded font-mono font-bold">
                            {item.membership_plan}
                          </span>

                          {/* Future scheduled indicator */}
                          {isScheduledFuture && (
                            <span className="inline-flex items-center gap-0.5 text-[9px] bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 px-1.5 py-0.5 rounded font-sans font-bold uppercase tracking-wider">
                              <Calendar className="w-2.5 h-2.5" />
                              Scheduled
                            </span>
                          )}
                        </div>

                        {/* Stars */}
                        <div className="flex items-center gap-0.5 text-[#C9A227] dark:text-[#F4D06F]">
                          {[...Array(5)].map((_, i) => (
                            <Star 
                              key={i} 
                              className={`w-3 h-3 ${i < item.rating ? "fill-current" : "text-[#D4D4D4] dark:text-neutral-700"}`} 
                            />
                          ))}
                        </div>

                        {/* Review text */}
                        <p className="text-xs text-[#333333] dark:text-neutral-300 font-sans max-w-xl leading-relaxed italic">
                          "{item.review}"
                        </p>

                        <div className="text-[10px] text-[#666666] dark:text-neutral-500 font-mono">
                          Publish Time: {new Date(item.created_at).toLocaleString()}
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 w-full sm:w-auto justify-end shrink-0 border-t border-[#E5E5E5] dark:border-neutral-800 sm:border-0 pt-2 sm:pt-0">
                      {/* Enable/Disable button */}
                      <button
                        onClick={() => toggleStatus(item)}
                        className={`min-h-[36px] text-[10px] font-mono font-bold px-2.5 py-1 rounded-lg border cursor-pointer uppercase tracking-wider transition ${
                          item.status === "enabled"
                            ? "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950"
                            : "bg-white dark:bg-[#121216] border-[#D4D4D4] dark:border-neutral-700 text-[#555555] dark:text-neutral-400 hover:bg-[#EAEAEA] dark:hover:bg-neutral-800"
                        }`}
                      >
                        {item.status === "enabled" ? "Active" : "Disabled"}
                      </button>

                      {/* Edit button */}
                      <button
                        onClick={() => handleEdit(item)}
                        className="min-w-[36px] min-h-[36px] p-1.5 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#444444] dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white hover:border-[#C0C0C0] dark:hover:border-neutral-600 rounded-lg transition cursor-pointer flex items-center justify-center"
                        title="Edit testimonial"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      {/* Delete button */}
                      {confirmDeleteId === item.id ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id)}
                            className="min-h-[36px] px-2 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[10px] font-bold uppercase cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[36px] px-2 py-1 bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-[#333333] dark:text-neutral-300 rounded-lg text-[10px] font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="min-w-[36px] min-h-[36px] p-1.5 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#444444] dark:text-neutral-300 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-300 dark:hover:border-rose-500/40 rounded-lg transition cursor-pointer flex items-center justify-center"
                          title="Delete testimonial"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Form Dialog Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-black/70 dark:bg-black/80 flex items-center justify-center p-4 z-50 animate-fade-in backdrop-blur-md">
          <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 p-6 max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-2xl relative space-y-4">
            <button
              onClick={() => setIsFormOpen(false)}
              className="absolute top-4 right-4 text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white transition cursor-pointer p-1"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <h4 className="text-base font-bold text-[#171717] dark:text-white">
                {editingId ? "Edit Customer Testimonial" : "Add New Customer Testimonial"}
              </h4>
              <p className="text-[11px] text-[#555555] dark:text-neutral-400">
                Populate verified customer feedback fields below. Keep coordinates accurate to maintain premium trust signals.
              </p>
            </div>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-[#333333] dark:text-neutral-300">Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Sarah"
                    className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white placeholder-[#777777] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#333333] dark:text-neutral-300">Country/Region</label>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="e.g. United States"
                    className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white placeholder-[#777777] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-[#333333] dark:text-neutral-300">
                  Profile Photo URL <span className="font-normal text-[#666666] dark:text-neutral-500">(Direct image link or upload file)</span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={avatar}
                    onChange={(e) => setAvatar(e.target.value)}
                    placeholder="https://alexfitnesshub.com/media/avatar.jpg"
                    className="flex-1 min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white placeholder-[#777777] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
                  />
                  <label className="cursor-pointer min-h-[40px] bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-bold px-4 py-2.5 rounded-xl text-xs flex items-center justify-center shrink-0 transition-all active:scale-95">
                    {uploading ? (
                      <span className="animate-pulse">Uploading...</span>
                    ) : (
                      <span>Upload to Storage</span>
                    )}
                    <input
                      type="file"
                      accept="image/*,image/gif"
                      className="hidden"
                      onChange={handleAvatarUpload}
                      disabled={uploading}
                    />
                  </label>
                </div>
                {uploadProgress && (
                  <p className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 mt-1">{uploadProgress}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-[#333333] dark:text-neutral-300">Membership Tier Badge</label>
                  <select
                    value={membershipPlan}
                    onChange={(e) => setMembershipPlan(e.target.value)}
                    className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] font-medium"
                  >
                    <option value="Premium Monthly">Premium Monthly</option>
                    <option value="Premium Yearly">Premium Yearly</option>
                    <option value="VIP Club Elite">VIP Club Elite</option>
                    <option value="Core Clinic Trial">Core Clinic Trial</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#333333] dark:text-neutral-300">Star Rating</label>
                  <select
                    value={rating}
                    onChange={(e) => setRating(Number(e.target.value))}
                    className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#9A7B1C] dark:text-[#F4D06F] focus:outline-none focus:border-[#E53935] font-bold"
                  >
                    <option value="5">⭐⭐⭐⭐⭐ (5 Stars)</option>
                    <option value="4">⭐⭐⭐⭐ (4 Stars)</option>
                    <option value="3">⭐⭐⭐ (3 Stars)</option>
                    <option value="2">⭐⭐ (2 Stars)</option>
                    <option value="1">⭐ (1 Star)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-[#333333] dark:text-neutral-300 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[#9A7B1C] dark:text-[#F4D06F]" />
                    Schedule / Post Time
                  </label>
                  <input
                    type="datetime-local"
                    value={createdAt}
                    onChange={(e) => setCreatedAt(e.target.value)}
                    className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] font-mono"
                  />
                  <p className="text-[9px] text-[#666666] dark:text-neutral-500">
                    Specify future date to schedule publication (review is hidden until scheduled time is reached).
                  </p>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#333333] dark:text-neutral-300">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as any)}
                    className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] font-medium"
                  >
                    <option value="enabled">Enabled (Active in Popups)</option>
                    <option value="disabled">Disabled (Do Not Show)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-[#333333] dark:text-neutral-300">Review Message</label>
                <textarea
                  value={review}
                  onChange={(e) => setReview(e.target.value)}
                  placeholder="Type customer testimonial review here..."
                  rows={3}
                  className="w-full p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white placeholder-[#777777] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935] leading-normal"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E5E5] dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="min-h-[40px] px-4 py-2 border border-[#D4D4D4] dark:border-neutral-700 text-[#444444] dark:text-neutral-300 hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] font-semibold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 py-2 bg-[#E53935] hover:bg-[#C62828] text-white font-extrabold uppercase tracking-wider rounded-xl cursor-pointer"
                >
                  Save Testimonial
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
