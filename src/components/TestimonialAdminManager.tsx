import React, { useMemo, useState } from "react";
import { useApp } from "../context/AppContext";
import { PopupMessageType, PopupTestimonial } from "../types";
import { uploadMediaToCloud } from "../utils/mediaStorageService";
import {
  Plus,
  Edit2,
  Trash2,
  Check,
  X,
  ShieldAlert,
  Calendar,
  Star,
  Search,
  RotateCcw,
  Eye,
  Upload,
  Power,
  PowerOff,
  Sparkles
} from "lucide-react";
import { samplePopupTestimonials } from "../data/sampleTestimonials";

const MESSAGE_TYPE_OPTIONS: Array<{ value: PopupMessageType; label: string }> = [
  { value: "joined", label: "Member Joined" },
  { value: "workout_completed", label: "Workout Completed" },
  { value: "milestone", label: "Milestone / PR" },
  { value: "upgrade", label: "Membership Upgrade" },
  { value: "review", label: "Verified Review" }
];

function getTypeLabel(type?: PopupMessageType): string {
  const found = MESSAGE_TYPE_OPTIONS.find((m) => m.value === type);
  return found ? found.label : "Verified Review";
}

export const TestimonialAdminManager: React.FC = () => {
  const {
    popupTestimonials,
    addPopupTestimonial,
    updatePopupTestimonial,
    deletePopupTestimonial
  } = useApp();

  const [activeTab, setActiveTab] = useState<"messages" | "preview">("messages");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "enabled" | "disabled">("all");
  const [typeFilter, setTypeFilter] = useState<"all" | PopupMessageType>("all");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form State
  const [name, setName] = useState("");
  const [country, setCountry] = useState("United States");
  const [avatar, setAvatar] = useState("");
  const [rating, setRating] = useState(5);
  const [actionText, setActionText] = useState("");
  const [review, setReview] = useState("");
  const [messageType, setMessageType] = useState<PopupMessageType>("review");
  const [membershipPlan, setMembershipPlan] = useState("Premium Monthly");
  const [timeText, setTimeText] = useState("4 minutes ago");
  const [createdAt, setCreatedAt] = useState("");
  const [status, setStatus] = useState<"enabled" | "disabled">("enabled");

  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmBulkReseed, setConfirmBulkReseed] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setUploadProgress("Uploading avatar to cloud storage...");

    try {
      const downloadURL = await uploadMediaToCloud(
        file,
        `testimonial_${Date.now()}`,
        "image",
        (_pct, statusLabel) => {
          setUploadProgress(statusLabel);
        }
      );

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
      e.target.value = "";
    }
  };

  const resetForm = () => {
    setName("");
    setCountry("United States");
    setAvatar("");
    setRating(5);
    setActionText("completed today's workout session");
    setReview("");
    setMessageType("review");
    setMembershipPlan("Premium Monthly");
    setTimeText("5 minutes ago");
    setCreatedAt(new Date().toISOString().substring(0, 16));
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
    setAvatar(item.avatar || "");
    setRating(item.rating);
    setActionText(item.action || "");
    setReview(item.review || "");
    setMessageType(item.messageType || "review");
    setMembershipPlan(item.membership_plan);
    setTimeText(item.timeText || "5 minutes ago");

    try {
      const d = new Date(item.created_at);
      const offset = d.getTimezoneOffset();
      const localDate = new Date(d.getTime() - offset * 60 * 1000);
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
      setErrorMsg("Member name is required.");
      return;
    }
    if (!review.trim() && !actionText.trim()) {
      setErrorMsg("Enter either an activity line or review message.");
      return;
    }

    const isoDate = createdAt ? new Date(createdAt).toISOString() : new Date().toISOString();

    const data: Omit<PopupTestimonial, "id"> = {
      name: name.trim(),
      country: country.trim() || "Worldwide",
      avatar: avatar.trim(),
      rating,
      action: actionText.trim() || "completed today's training session",
      review: review.trim(),
      messageType,
      membership_plan: membershipPlan,
      timeText: timeText.trim() || "5 minutes ago",
      created_at: isoDate,
      status
    };

    try {
      if (editingId) {
        await updatePopupTestimonial(editingId, { ...data, id: editingId });
        setSuccessMsg("Popup message updated.");
      } else {
        await addPopupTestimonial(data);
        setSuccessMsg("Popup message added.");
      }
      setIsFormOpen(false);
      resetForm();
      setTimeout(() => setSuccessMsg(""), 3000);
    } catch (err: any) {
      setErrorMsg(err.message || "Failed to save popup message.");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deletePopupTestimonial(id);
      setConfirmDeleteId(null);
      setSuccessMsg("Popup message deleted.");
      setTimeout(() => setSuccessMsg(""), 3000);
    } catch {
      setErrorMsg("Failed to delete popup message.");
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

  const handleBulkStatus = async (nextStatus: "enabled" | "disabled") => {
    if (popupTestimonials.length === 0) return;
    setBulkBusy(true);
    setErrorMsg("");
    try {
      const targets = popupTestimonials.filter((t) => t.status !== nextStatus);
      for (const item of targets) {
        await updatePopupTestimonial(item.id, { status: nextStatus });
      }
      setSuccessMsg(
        `Updated ${targets.length} popup message(s) to ${
          nextStatus === "enabled" ? "Enabled" : "Disabled"
        }.`
      );
      setTimeout(() => setSuccessMsg(""), 3500);
    } catch {
      setErrorMsg("Bulk status update failed.");
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkReseed = async () => {
    setBulkBusy(true);
    try {
      let count = 0;
      for (const item of samplePopupTestimonials) {
        if (!popupTestimonials.some((t) => t.id === item.id)) {
          const { id: _id, ...rest } = item;
          await addPopupTestimonial(rest);
          count++;
        }
      }
      setConfirmBulkReseed(false);
      setSuccessMsg(`Added ${count} sample popup messages to your catalog.`);
      setTimeout(() => setSuccessMsg(""), 4000);
    } catch {
      setErrorMsg("Adding sample messages failed.");
    } finally {
      setBulkBusy(false);
    }
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return popupTestimonials.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (typeFilter !== "all" && (item.messageType || "review") !== typeFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.country.toLowerCase().includes(q) ||
        (item.review || "").toLowerCase().includes(q) ||
        (item.action || "").toLowerCase().includes(q) ||
        item.membership_plan.toLowerCase().includes(q)
      );
    });
  }, [popupTestimonials, searchQuery, statusFilter, typeFilter]);

  const enabledCount = popupTestimonials.filter((t) => t.status === "enabled").length;
  const previewItem: PopupTestimonial =
    popupTestimonials.find((t) => t.status === "enabled") || samplePopupTestimonials[0];

  return (
    <div
      id="testimonial-manager"
      className="bg-white dark:bg-[#121216] p-4 sm:p-6 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 space-y-5 w-full max-w-full overflow-hidden"
    >
      {/* Header & Tabs */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h3 className="text-base font-bold text-[#171717] dark:text-white tracking-tight flex flex-wrap items-center gap-2">
            Popup Messages &amp; Social Proof Hub
            <span className="text-[10px] bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 px-2 py-0.5 rounded-full font-bold uppercase font-mono">
              {enabledCount} Active · 30–60s Cycle
            </span>
          </h3>
          <p className="text-[11px] text-[#555555] dark:text-neutral-400 leading-normal mt-0.5">
            Manage live popup notifications shown to members (automatically paused during workouts, cardio GPS, camera, and onboarding).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <div className="inline-flex rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] p-1 border border-[#E5E5E5] dark:border-neutral-800">
            <button
              type="button"
              onClick={() => setActiveTab("messages")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                activeTab === "messages"
                  ? "bg-[#E53935] text-white"
                  : "text-[#555555] dark:text-neutral-300"
              }`}
            >
              Popup Messages
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("preview")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition flex items-center gap-1 ${
                activeTab === "preview"
                  ? "bg-[#E53935] text-white"
                  : "text-[#555555] dark:text-neutral-300"
              }`}
            >
              <Eye className="w-3.5 h-3.5" /> Live Preview
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 bg-[#E53935] hover:bg-[#C62828] text-white px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider rounded-xl transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Message
          </button>
        </div>
      </div>

      {/* Feedback Alerts */}
      {successMsg && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 rounded-xl text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          {successMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30 rounded-xl text-xs font-semibold flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          {errorMsg}
        </div>
      )}

      {activeTab === "preview" ? (
        <div className="rounded-2xl bg-[var(--background)] dark:bg-[#0B0B0D] border border-[var(--border)] dark:border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-bold text-[var(--text)] dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#E53935]" />
                Live Toast Card Preview
              </h4>
              <p className="text-xs text-[var(--text-muted)] dark:text-neutral-400">
                Sample appearance using an active popup message from your rotation pool.
              </p>
            </div>
          </div>

          <div className="w-[240px] bg-[var(--surface)] dark:bg-[#191919] rounded-xl shadow-2xl border border-[var(--border)] dark:border-[#303030] p-2.5">
            <div className="flex items-start gap-2.5">
              <div className="relative shrink-0">
                {previewItem.avatar ? (
                  <img
                    src={previewItem.avatar}
                    alt={previewItem.name}
                    className="w-8 h-8 rounded-full object-cover"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center font-black text-[9px] uppercase">
                    {(previewItem.name || "AF").slice(0, 2)}
                  </div>
                )}
                <span className="absolute bottom-0 right-0 w-2 h-2 bg-emerald-500 rounded-full border border-[var(--border)] dark:border-[#191919]" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between mb-0.5">
                  <div className="flex items-center gap-[1px] text-[#D4AF37]">
                    {[...Array(5)].map((_, i) => (
                      <Star key={i} className="w-2.5 h-2.5 fill-current" />
                    ))}
                  </div>
                  <span className="text-[7.5px] font-black font-mono uppercase text-emerald-300 bg-emerald-950/60 border border-emerald-500/30 px-1 py-0.5 rounded">
                    ✓ {getTypeLabel(previewItem.messageType)}
                  </span>
                </div>
                <p className="text-[10.5px] text-neutral-200 leading-snug">
                  <strong className="text-white mr-1">{previewItem.name}</strong>
                  {previewItem.action || "completed today's workout"}
                </p>
                <span className="text-[8.5px] text-[var(--text-muted)] dark:text-neutral-400 font-mono block mt-0.5">
                  7 minutes ago
                </span>
                {previewItem.review && (
                  <p className="text-[9.5px] text-[var(--text-muted)] dark:text-neutral-300 italic mt-1 border-l-2 border-[#D4AF37]/50 pl-1.5">
                    “{previewItem.review}”
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Bulk Actions + Filters */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkStatus("enabled")}
                className="min-h-[36px] px-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Power className="w-3.5 h-3.5" /> Enable All
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkStatus("disabled")}
                className="min-h-[36px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#444444] dark:text-neutral-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <PowerOff className="w-3.5 h-3.5" /> Disable All
              </button>

              {confirmBulkReseed ? (
                <div className="flex items-center gap-1.5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 px-2.5 py-1 rounded-xl">
                  <span className="text-[11px] font-bold text-[#171717] dark:text-neutral-200">
                    Add default samples?
                  </span>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => void handleBulkReseed()}
                    className="min-h-[30px] px-2.5 bg-[#E53935] text-white text-[10px] font-bold uppercase rounded-lg cursor-pointer"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBulkReseed(false)}
                    className="min-h-[30px] px-2 bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmBulkReseed(true)}
                  className="min-h-[36px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#333333] dark:text-neutral-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Add Samples
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-3 text-xs font-mono font-bold text-[#555555] dark:text-neutral-400 tabular-nums">
              <span>Total: {popupTestimonials.length}</span>
              <span>Enabled: {enabledCount}</span>
              <span>Disabled: {popupTestimonials.length - enabledCount}</span>
            </div>
          </div>

          {/* Search & Category Filters */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-6 relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#777777] dark:text-neutral-500 w-4 h-4" />
              <input
                type="text"
                placeholder="Search by name, activity, review, country, or plan..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="text-xs min-h-[42px] pl-10 pr-4 py-2 rounded-xl w-full bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
              />
            </div>

            <div className="md:col-span-3">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as any)}
                className="w-full min-h-[42px] px-3 rounded-xl text-xs font-semibold bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white"
              >
                <option value="all">All Message Types</option>
                {MESSAGE_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="w-full min-h-[42px] px-3 rounded-xl text-xs font-semibold bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white"
              >
                <option value="all">All Statuses</option>
                <option value="enabled">Enabled Only</option>
                <option value="disabled">Disabled Only</option>
              </select>
            </div>
          </div>

          {/* List */}
          <div className="border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl overflow-hidden bg-[#F7F7F7] dark:bg-[#18181D]">
            <div className="max-h-[420px] overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="p-12 text-center text-[#777777] dark:text-neutral-500 text-xs">
                  <Search className="w-8 h-8 mx-auto mb-2 opacity-60" />
                  No popup messages match your current filters.
                </div>
              ) : (
                <div className="divide-y divide-[#EAEAEA] dark:divide-neutral-800/80">
                  {filtered.map((item) => {
                    const isScheduledFuture = new Date(item.created_at) > new Date();
                    return (
                      <div
                        key={item.id}
                        className="p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:bg-white dark:hover:bg-[#1E1E24] transition"
                      >
                        <div className="flex items-start gap-3">
                          {item.avatar ? (
                            <img
                              src={item.avatar}
                              alt={item.name}
                              loading="lazy"
                              decoding="async"
                              className="w-10 h-10 rounded-full object-cover border border-[#D4D4D4] dark:border-neutral-700 mt-1"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 mt-1 flex items-center justify-center font-bold text-[#333333] dark:text-neutral-300 text-xs uppercase">
                              {(item.name || "A").slice(0, 2)}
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
                              <span className="text-[9px] bg-rose-500/10 text-rose-600 dark:text-rose-300 border border-rose-500/25 px-1.5 py-0.5 rounded font-mono font-bold uppercase">
                                {getTypeLabel(item.messageType)}
                              </span>
                              {isScheduledFuture && (
                                <span className="inline-flex items-center gap-0.5 text-[9px] bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 px-1.5 py-0.5 rounded font-bold uppercase">
                                  <Calendar className="w-2.5 h-2.5" /> Scheduled
                                </span>
                              )}
                            </div>

                            {item.action && (
                              <p className="text-xs font-medium text-[#222222] dark:text-neutral-200">
                                {item.action}
                              </p>
                            )}

                            <div className="flex items-center gap-0.5 text-[#C9A227] dark:text-[#F4D06F]">
                              {[...Array(5)].map((_, i) => (
                                <Star
                                  key={i}
                                  className={`w-3 h-3 ${
                                    i < item.rating
                                      ? "fill-current"
                                      : "text-[#D4D4D4] dark:text-neutral-700"
                                  }`}
                                />
                              ))}
                            </div>

                            {item.review && (
                              <p className="text-xs text-[#333333] dark:text-neutral-300 max-w-xl leading-relaxed italic">
                                “{item.review}”
                              </p>
                            )}

                            <div className="text-[10px] text-[#666666] dark:text-neutral-500 font-mono">
                              Publish Time: {new Date(item.created_at).toLocaleString()}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 w-full sm:w-auto justify-end shrink-0 border-t border-[#E5E5E5] dark:border-neutral-800 sm:border-0 pt-2 sm:pt-0">
                          <button
                            type="button"
                            onClick={() => void toggleStatus(item)}
                            className={`min-h-[36px] text-[10px] font-mono font-bold px-2.5 py-1 rounded-lg border cursor-pointer uppercase tracking-wider transition ${
                              item.status === "enabled"
                                ? "bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                                : "bg-white dark:bg-[#121216] border-[#D4D4D4] dark:border-neutral-700 text-[#555555] dark:text-neutral-400"
                            }`}
                          >
                            {item.status === "enabled" ? "Active" : "Disabled"}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleEdit(item)}
                            className="min-w-[36px] min-h-[36px] p-1.5 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#444444] dark:text-neutral-300 rounded-lg cursor-pointer flex items-center justify-center"
                            title="Edit popup message"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          {confirmDeleteId === item.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDelete(item.id)}
                                className="min-h-[36px] px-2 py-1 bg-rose-600 text-white rounded-lg text-[10px] font-bold uppercase cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[36px] px-2 py-1 bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 rounded-lg text-[10px] font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="min-w-[36px] min-h-[36px] p-1.5 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#444444] dark:text-neutral-300 hover:text-rose-500 rounded-lg cursor-pointer flex items-center justify-center"
                              title="Delete popup message"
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
        </>
      )}

      {/* Add / Edit Modal (Device file image upload only — zero external image URL input) */}
      {isFormOpen && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50 backdrop-blur-md">
          <div className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 p-6 max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-2xl relative space-y-4">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="absolute top-4 right-4 text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white cursor-pointer p-1"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <h4 className="text-base font-bold text-[#171717] dark:text-white">
                {editingId ? "Edit Popup Message" : "Add Popup Message"}
              </h4>
              <p className="text-[11px] text-[#555555] dark:text-neutral-400">
                Upload an optional avatar image from your device or leave empty for automatic athlete initials.
              </p>
            </div>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-[#333333] dark:text-neutral-300">Member Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Sarah"
                    className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#333333] dark:text-neutral-300">Country / Region</label>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="e.g. United States"
                    className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                  />
                </div>
              </div>

              {/* Device Upload Only */}
              <div className="space-y-1.5">
                <label className="font-bold text-[#333333] dark:text-neutral-300 block">
                  Member Avatar <span className="font-normal text-[#666666] dark:text-neutral-500">(Upload from device)</span>
                </label>
                <div className="flex items-center gap-3">
                  {avatar ? (
                    <img
                      src={avatar}
                      alt="Uploaded avatar preview"
                      className="w-11 h-11 rounded-full object-cover border border-[var(--border)] dark:border-white/20 shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-emerald-600 text-white flex items-center justify-center font-black text-xs uppercase shrink-0">
                      {(name || "AF").slice(0, 2)}
                    </div>
                  )}
                  <label className="cursor-pointer min-h-[40px] bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-bold px-4 py-2 rounded-xl text-xs inline-flex items-center gap-2 transition">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploading ? "Uploading..." : "Upload Image"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleAvatarUpload}
                      disabled={uploading}
                    />
                  </label>
                  {avatar && (
                    <button
                      type="button"
                      onClick={() => setAvatar("")}
                      className="min-h-[36px] px-3 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-semibold cursor-pointer"
                    >
                      Use Initials
                    </button>
                  )}
                </div>
                {uploadProgress && (
                  <p className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                    {uploadProgress}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-[#333333] dark:text-neutral-300">Message Type</label>
                  <select
                    value={messageType}
                    onChange={(e) => setMessageType(e.target.value as PopupMessageType)}
                    className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white font-medium"
                  >
                    {MESSAGE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#333333] dark:text-neutral-300">Membership Badge</label>
                  <select
                    value={membershipPlan}
                    onChange={(e) => setMembershipPlan(e.target.value)}
                    className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white font-medium"
                  >
                    <option value="Premium Monthly">Premium Monthly</option>
                    <option value="Premium Yearly">Premium Yearly</option>
                    <option value="VIP Club Elite">VIP Club Elite</option>
                    <option value="Verified Athlete">Verified Athlete</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-[#333333] dark:text-neutral-300">Star Rating</label>
                  <select
                    value={rating}
                    onChange={(e) => setRating(Number(e.target.value))}
                    className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#9A7B1C] dark:text-[#F4D06F] font-bold"
                  >
                    <option value="5">⭐⭐⭐⭐⭐ (5 Stars)</option>
                    <option value="4">⭐⭐⭐⭐ (4 Stars)</option>
                    <option value="3">⭐⭐⭐ (3 Stars)</option>
                    <option value="2">⭐⭐ (2 Stars)</option>
                    <option value="1">⭐ (1 Star)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#333333] dark:text-neutral-300">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as any)}
                    className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white font-medium"
                  >
                    <option value="enabled">Enabled (Active in Popups)</option>
                    <option value="disabled">Disabled (Hidden)</option>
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
                    className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-[#333333] dark:text-neutral-300">Time Label</label>
                  <input
                    type="text"
                    value={timeText}
                    onChange={(e) => setTimeText(e.target.value)}
                    placeholder="e.g. 6 minutes ago"
                    className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-[#333333] dark:text-neutral-300">Headline Activity</label>
                <input
                  type="text"
                  value={actionText}
                  onChange={(e) => setActionText(e.target.value)}
                  placeholder="e.g. completed Day 14 of the Shred Challenge"
                  className="w-full min-h-[40px] p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-[#333333] dark:text-neutral-300">
                  Quote / Review Note <span className="font-normal text-[#666666] dark:text-neutral-500">(Optional)</span>
                </label>
                <textarea
                  value={review}
                  onChange={(e) => setReview(e.target.value)}
                  placeholder="Type verified quote here..."
                  rows={2}
                  className="w-full p-2.5 border border-[#D4D4D4] dark:border-neutral-800 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E5E5] dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="min-h-[40px] px-4 py-2 border border-[#D4D4D4] dark:border-neutral-700 text-[#444444] dark:text-neutral-300 rounded-xl font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 py-2 bg-[#E53935] hover:bg-[#C62828] text-white font-extrabold uppercase tracking-wider rounded-xl cursor-pointer"
                >
                  Save Message
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
