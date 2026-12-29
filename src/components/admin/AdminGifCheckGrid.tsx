import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  ImageOff,
  Loader2,
  RefreshCw,
  Upload,
  X,
} from "lucide-react";
import {
  clampFormInstructionsInput,
  FORM_INSTRUCTIONS_MAX_LENGTH,
} from "../../utils/formInstructions";

import { resolveConvertedExerciseMedia } from "../../utils/convertedMedia";

export interface GifCheckExercise {
  id: string;
  name: string;
  category?: string;
  customMediaUrl?: string;
  gifUrl?: string;
  imageUrl?: string;
  formInstructions?: string;
}

type TileStatus = "loading" | "ok" | "broken" | "missing";

interface AdminGifCheckGridProps {
  exercises: GifCheckExercise[];
  uploadingId: string | null;
  onUploadFile: (exerciseId: string, e: React.ChangeEvent<HTMLInputElement>) => void;
  onSaveUrl: (exerciseId: string, url: string) => Promise<void> | void;
  onEditExercise: (exerciseId: string, updates: { name: string; formInstructions: string }) => Promise<void> | void;
}

function getEffectiveUrl(ex: GifCheckExercise): string {
  return String(ex.customMediaUrl || ex.gifUrl || ex.imageUrl || "").trim();
}

function isVideoUrl(url: string): boolean {
  return /\.(mp4|webm|mov)(\?|$)/i.test(url);
}

export default function AdminGifCheckGrid({
  exercises,
  uploadingId,
  onUploadFile,
  onSaveUrl,
  onEditExercise,
}: AdminGifCheckGridProps) {
  const [statusMap, setStatusMap] = useState<Record<string, TileStatus>>({});
  const [filterMode, setFilterMode] = useState<"all" | "broken" | "missing" | "ok">("all");
  const [visibleCount, setVisibleCount] = useState(24);
  const [editingExercise, setEditingExercise] = useState<GifCheckExercise | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftUrl, setDraftUrl] = useState("");
  const [draftInstructions, setDraftInstructions] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const getTileStatus = (ex: GifCheckExercise): TileStatus => {
    const url = getEffectiveUrl(ex);
    if (!url) return "missing";
    return statusMap[ex.id] || "loading";
  };

  const counts = useMemo(() => {
    let ok = 0;
    let broken = 0;
    let missing = 0;
    for (const ex of exercises) {
      const s = getTileStatus(ex);
      if (s === "ok") ok += 1;
      else if (s === "broken") broken += 1;
      else if (s === "missing") missing += 1;
    }
    return { ok, broken, missing };
  }, [exercises, statusMap]);

  const filtered = useMemo(() => {
    if (filterMode === "all") return exercises;
    return exercises.filter((ex) => {
      const s = getTileStatus(ex);
      if (filterMode === "broken") return s === "broken";
      if (filterMode === "missing") return s === "missing";
      return s === "ok";
    });
  }, [exercises, filterMode, statusMap]);

  const visible = filtered.slice(0, visibleCount);

  const openQuickEdit = (ex: GifCheckExercise) => {
    setEditingExercise(ex);
    setDraftName(ex.name || "");
    setDraftUrl(getEffectiveUrl(ex));
    setDraftInstructions(clampFormInstructionsInput(ex.formInstructions || ""));
    setEditError(null);
  };

  const handleSaveQuickEdit = async () => {
    if (!editingExercise) return;
    const cleanName = draftName.trim();
    if (!cleanName) {
      setEditError("Exercise name cannot be empty.");
      return;
    }
    setSavingEdit(true);
    setEditError(null);
    try {
      await onEditExercise(editingExercise.id, {
        name: cleanName,
        formInstructions: clampFormInstructionsInput(draftInstructions),
      });
      const prevUrl = getEffectiveUrl(editingExercise);
      const nextUrl = draftUrl.trim();
      if (nextUrl && nextUrl !== prevUrl) {
        await onSaveUrl(editingExercise.id, nextUrl);
        setStatusMap((prev) => ({ ...prev, [editingExercise.id]: "loading" }));
      }
      setEditingExercise(null);
    } catch (err: any) {
      setEditError(err?.message || "Could not save changes.");
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Status filter strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilterMode("all")}
            className={`min-h-[34px] px-3 rounded-xl text-xs font-bold cursor-pointer transition ${
              filterMode === "all"
                ? "bg-[#171717] dark:bg-white text-white dark:text-black"
                : "bg-[#F7F7F7] dark:bg-[#18181D] text-[#525252] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-800"
            }`}
          >
            All ({exercises.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("broken")}
            className={`min-h-[34px] px-3 rounded-xl text-xs font-bold cursor-pointer transition flex items-center gap-1 ${
              filterMode === "broken"
                ? "bg-rose-600 text-white"
                : "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-500/30"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Broken ({counts.broken})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("missing")}
            className={`min-h-[34px] px-3 rounded-xl text-xs font-bold cursor-pointer transition flex items-center gap-1 ${
              filterMode === "missing"
                ? "bg-amber-600 text-white"
                : "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30"
            }`}
          >
            <ImageOff className="w-3.5 h-3.5" />
            Missing ({counts.missing})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("ok")}
            className={`min-h-[34px] px-3 rounded-xl text-xs font-bold cursor-pointer transition flex items-center gap-1 ${
              filterMode === "ok"
                ? "bg-emerald-600 text-white"
                : "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30"
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Loaded ({counts.ok})
          </button>
        </div>

        <button
          type="button"
          onClick={() => setStatusMap({})}
          className="min-h-[34px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-white flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Recheck Status
        </button>
      </div>

      {/* Dense Visual Check Grid */}
      {visible.length === 0 ? (
        <div className="p-10 text-center rounded-2xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-xs font-bold text-[#525252] dark:text-neutral-400">
          No exercises match this status filter.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
          {visible.map((ex) => {
            const url = getEffectiveUrl(ex);
            const converted = resolveConvertedExerciseMedia(url);
            const previewUrl = converted?.posterUrl || url;
            const status = getTileStatus(ex);
            const isUploading = uploadingId === ex.id;

            return (
              <div
                key={ex.id}
                className={`rounded-2xl border bg-white dark:bg-[#121216] overflow-hidden flex flex-col ${
                  status === "broken"
                    ? "border-rose-500 ring-1 ring-rose-500/30"
                    : status === "missing"
                      ? "border-amber-500/70"
                      : "border-[#E5E5E5] dark:border-neutral-800"
                }`}
              >
                <div className="relative aspect-square bg-white dark:bg-[#0D0D11] flex items-center justify-center overflow-hidden">
                  {previewUrl ? (
                    !converted && isVideoUrl(previewUrl) ? (
                      <video
                        src={previewUrl}
                        muted
                        loop
                        playsInline
                        preload="none"
                        onLoadedData={() =>
                          setStatusMap((prev) =>
                            prev[ex.id] === "ok" ? prev : { ...prev, [ex.id]: "ok" }
                          )
                        }
                        onError={() =>
                          setStatusMap((prev) =>
                            prev[ex.id] === "broken" ? prev : { ...prev, [ex.id]: "broken" }
                          )
                        }
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <img
                        src={previewUrl}
                        alt={ex.name}
                        loading="lazy"
                        decoding="async"
                        onLoad={() =>
                          setStatusMap((prev) =>
                            prev[ex.id] === "ok" ? prev : { ...prev, [ex.id]: "ok" }
                          )
                        }
                        onError={() =>
                          setStatusMap((prev) =>
                            prev[ex.id] === "broken" ? prev : { ...prev, [ex.id]: "broken" }
                          )
                        }
                        className="w-full h-full object-contain"
                      />
                    )
                  ) : (
                    <ImageOff className="w-7 h-7 text-amber-500/80" />
                  )}

                  {/* Status dot */}
                  <span
                    className={`absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase ${
                      status === "ok"
                        ? "bg-emerald-600 text-white"
                        : status === "broken"
                          ? "bg-rose-600 text-white"
                          : status === "missing"
                            ? "bg-amber-500 text-black"
                            : "bg-neutral-800/80 text-white"
                    }`}
                  >
                    {status === "ok"
                      ? "OK"
                      : status === "broken"
                        ? "Broken"
                        : status === "missing"
                          ? "Missing"
                          : "..."}
                  </span>

                  {isUploading && (
                    <div className="absolute inset-0 bg-black/75 flex items-center justify-center text-white">
                      <Loader2 className="w-5 h-5 animate-spin" />
                    </div>
                  )}
                </div>

                <div className="p-2 flex-1 flex flex-col justify-between gap-1.5 border-t border-[#E5E5E5] dark:border-neutral-800">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold text-[#171717] dark:text-white leading-tight line-clamp-2">
                      {ex.name}
                    </p>
                    <p className="text-[9px] font-mono text-[#737373] dark:text-neutral-500 truncate mt-0.5">
                      {ex.category || "Uncategorized"}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => openQuickEdit(ex)}
                    className="w-full min-h-[30px] rounded-lg bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 border border-[#D4D4D4] dark:border-neutral-700 text-[10px] font-black uppercase text-[#171717] dark:text-white flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" />
                    Quick Edit
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {filtered.length > visibleCount && (
        <div className="text-center">
          <button
            type="button"
            onClick={() => setVisibleCount((c) => c + 60)}
            className="min-h-[40px] px-5 rounded-xl bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-black uppercase text-[#171717] dark:text-white cursor-pointer"
          >
            Load More ({filtered.length - visibleCount} remaining)
          </button>
        </div>
      )}

      {/* Quick Edit Modal */}
      {editingExercise && (
        <div className="fixed inset-0 z-[150] bg-black/75 backdrop-blur-xs p-4 flex items-center justify-center">
          <div className="relative w-full max-w-md rounded-3xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 p-5 space-y-4 shadow-2xl">
            <button
              type="button"
              onClick={() => setEditingExercise(null)}
              aria-label="Close quick edit"
              className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-[#F7F7F7] dark:bg-[#18181D] flex items-center justify-center text-[#525252] dark:text-neutral-400 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="pr-8">
              <h3 className="text-sm font-black uppercase text-[#171717] dark:text-white">
                Quick Edit Exercise
              </h3>
              <p className="text-[11px] font-mono text-[#737373] dark:text-neutral-400 truncate">
                ID: {editingExercise.id}
              </p>
            </div>

            <div className="h-36 rounded-2xl bg-white dark:bg-[#0D0D11] border border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-center overflow-hidden">
              {draftUrl.trim() ? (
                isVideoUrl(draftUrl.trim()) ? (
                  <video src={draftUrl.trim()} muted loop autoPlay playsInline className="w-full h-full object-contain" />
                ) : (
                  <img src={draftUrl.trim()} alt={draftName} className="w-full h-full object-contain" />
                )
              ) : (
                <ImageOff className="w-8 h-8 text-amber-500" />
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-black uppercase text-[#525252] dark:text-neutral-400 mb-1">
                  Exercise Name
                </label>
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-[#525252] dark:text-neutral-400 mb-1">
                  GIF / Video URL
                </label>
                <input
                  type="text"
                  value={draftUrl}
                  onChange={(e) => setDraftUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full min-h-[40px] px-3 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-medium text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935]"
                />
              </div>

              <div>
                <label className="w-full min-h-[40px] px-3 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-black uppercase flex items-center justify-center gap-2 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Replacement GIF / Video</span>
                  <input
                    type="file"
                    accept="image/gif,image/jpeg,image/png,image/webp,video/mp4,video/webm"
                    onChange={(e) => onUploadFile(editingExercise.id, e)}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-[#525252] dark:text-neutral-400 mb-1">
                  Form Instructions (max {FORM_INSTRUCTIONS_MAX_LENGTH})
                </label>
                <textarea
                  rows={2}
                  maxLength={FORM_INSTRUCTIONS_MAX_LENGTH}
                  value={draftInstructions}
                  onChange={(e) =>
                    setDraftInstructions(clampFormInstructionsInput(e.target.value))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-xs text-[#171717] dark:text-white focus:outline-none focus:border-[#E53935] resize-none"
                />
              </div>
            </div>

            {editError && (
              <p className="text-xs font-bold text-rose-600">{editError}</p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingExercise(null)}
                className="flex-1 min-h-[42px] rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold text-[#171717] dark:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => void handleSaveQuickEdit()}
                className="flex-1 min-h-[42px] rounded-xl bg-[#E53935] hover:bg-[#C62828] disabled:opacity-50 text-white text-xs font-black uppercase cursor-pointer"
              >
                {savingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
