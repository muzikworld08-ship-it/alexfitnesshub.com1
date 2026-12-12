import React, { useState, useEffect, useRef, useMemo } from "react";
import { useApp, isEmailAdmin } from "../context/AppContext";
import { useCentralizedExercises } from "../hooks/useCentralizedExercises";
import { db, storage, handleFirestoreError, OperationType } from "../lib/firebase";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { ref, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import { 
  Upload, Image as ImageIcon, Video, CheckCircle2, AlertTriangle, Search, 
  Dumbbell, RefreshCw, ShieldCheck, Film, Sparkles, FileType, Check, X, ArrowRight, Trash2 
} from "lucide-react";
import UnifiedExerciseMedia from "./UnifiedExerciseMedia";
import { Exercise } from "../data/exercises";
import { AssetManifestService } from "../services/AssetManifestService";
import { uploadMediaToCloud, saveExerciseMediaToDatabase } from "../utils/mediaStorageService";
import { uploadAdminMedia, getAdminMediaUrl, resolveAdminMediaUrl } from "../lib/mediaStorage";
import { findExistingExerciseByGif } from "../utils/exerciseHydration";

export const AdminAssetManager: React.FC = () => {
  const { user, uploadExerciseMedia } = useApp();
  const { exercises, loading: exercisesLoading } = useCentralizedExercises();

  // Search & Selected Exercise State
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedExercise, setSelectedExercise] = useState<Exercise | null>(null);

  // Drag & Drop / File State
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const [isFileTypeValid, setIsFileTypeValid] = useState<boolean>(true);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Upload Progress & Feedback State
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadStatusPhase, setUploadStatusPhase] = useState<string>("");
  const [uploadSuccessMsg, setUploadSuccessMsg] = useState<string | null>(null);
  const [uploadErrorMsg, setUploadErrorMsg] = useState<string | null>(null);

  // Manual URL Option
  const [manualUrlInput, setManualUrlInput] = useState<string>("");

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Verification: Restricted to alexfitnesshub@gmail.com and system admins
  const isAdminAuthorized = isEmailAdmin(user?.email) || user?.email === "alexfitnesshub@gmail.com" || user?.role === "admin";

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      if (filePreviewUrl && filePreviewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(filePreviewUrl);
      }
    };
  }, [filePreviewUrl]);

  // Handle Drag Events
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const validateAndSetFile = (file: File) => {
    setValidationError(null);
    setUploadErrorMsg(null);
    setUploadSuccessMsg(null);

    // Validate size (e.g. 25MB limit)
    const MAX_SIZE_MB = 25;
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      setValidationError(`File size (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds the ${MAX_SIZE_MB} MB limit.`);
      setIsFileTypeValid(false);
      setSelectedFile(null);
      setFilePreviewUrl(null);
      return;
    }

    // Validate mime type: GIF, Video (mp4, webm, mov) or Image (png, jpg, jpeg, webp)
    const validMimeTypes = [
      "image/gif", 
      "image/png", 
      "image/jpeg", 
      "image/jpg", 
      "image/webp",
      "video/mp4", 
      "video/webm", 
      "video/quicktime"
    ];

    const isExtensionValid = /\.(gif|mp4|webm|mov|png|jpe?g|webp)$/i.test(file.name);

    if (!validMimeTypes.includes(file.type) && !isExtensionValid) {
      setValidationError("Invalid file format. Please upload an exercise GIF, MP4/WEBM video, or PNG/JPEG image.");
      setIsFileTypeValid(false);
      setSelectedFile(null);
      setFilePreviewUrl(null);
      return;
    }

    setIsFileTypeValid(true);
    setSelectedFile(file);

    // Create instant local object URL for previewing
    const preview = URL.createObjectURL(file);
    setFilePreviewUrl(preview);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndSetFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      validateAndSetFile(e.target.files[0]);
      e.target.value = ""; // reset value for re-selection
    }
  };

  // Execute Upload Process to Firebase Storage & Update Firestore Document
  const handleStartUpload = async () => {
    if (!selectedExercise) {
      setUploadErrorMsg("Please select a target exercise from the database first.");
      return;
    }

    if (!selectedFile && !manualUrlInput.trim()) {
      setUploadErrorMsg("Please choose a file or enter a valid media URL.");
      return;
    }

    setIsUploading(true);
    setUploadProgress(0);
    setUploadErrorMsg(null);
    setUploadSuccessMsg(null);

    const exerciseId = selectedExercise.id;
    const isVideo = selectedFile
      ? selectedFile.type.startsWith("video/") || /\.(mp4|webm|mov)$/i.test(selectedFile.name)
      : (manualUrlInput.toLowerCase().endsWith(".mp4") || manualUrlInput.toLowerCase().endsWith(".webm"));

    const mediaType = isVideo ? "video" : "image";

    try {
      let finalMediaUrl = "";

      if (selectedFile) {
        setUploadStatusPhase("Phase 1: Validating file integrity...");
        await new Promise((r) => setTimeout(r, 200));

        // Upload to Firebase Storage persistent cloud storage
        finalMediaUrl = await uploadMediaToCloud(
          selectedFile, 
          exerciseId, 
          mediaType,
          (pct, statusMsg) => {
            setUploadProgress(pct);
            setUploadStatusPhase(statusMsg);
          }
        );
      } else {
        finalMediaUrl = manualUrlInput.trim();
        setUploadProgress(50);
      }

      const dupMatch = findExistingExerciseByGif(exercises, finalMediaUrl, exerciseId);
      if (dupMatch) {
        setUploadErrorMsg(`Duplicate Workout GIF: That GIF is already assigned to "${dupMatch.name}" (${dupMatch.category}).`);
        return;
      }

      // Phase 3: Persist URL to Cloud Firestore + App State
      setUploadStatusPhase("Phase 3: Deploying asset & syncing database records...");
      setUploadProgress(85);

      await saveExerciseMediaToDatabase(exerciseId, finalMediaUrl, mediaType);
      await uploadExerciseMedia(exerciseId, finalMediaUrl, mediaType);
      AssetManifestService.recordUploadedAssetSignature(exerciseId, finalMediaUrl, mediaType);

      setUploadProgress(100);
      setUploadStatusPhase("Upload Complete!");
      setUploadSuccessMsg(`Successfully deployed ${mediaType.toUpperCase()} asset for exercise "${selectedExercise.name}"!`);

      // Update selected exercise in local state to immediately show updated media
      setSelectedExercise({
        ...selectedExercise,
        customMediaUrl: finalMediaUrl,
        customMediaType: mediaType
      });

      // Reset file selection
      setSelectedFile(null);
      setFilePreviewUrl(null);
      setManualUrlInput("");

    } catch (err: any) {
      console.error("AdminAssetManager upload error:", err);
      setUploadErrorMsg(err?.message || "Failed to complete asset upload. Please check network connection and try again.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleRemoveCustomGif = async () => {
    if (!selectedExercise) return;
    setIsUploading(true);
    setUploadErrorMsg(null);
    setUploadSuccessMsg(null);
    try {
      await uploadExerciseMedia(selectedExercise.id, null);
      AssetManifestService.clearManifestCache(selectedExercise.id);
      setSelectedExercise({
        ...selectedExercise,
        customMediaUrl: "",
        customMediaType: undefined
      });
      setUploadSuccessMsg(`Removed custom GIF for "${selectedExercise.name}" and reset to default.`);
    } catch (err: any) {
      setUploadErrorMsg(err?.message || "Failed to remove custom GIF.");
    } finally {
      setIsUploading(false);
    }
  };

  const [statusFilter, setStatusFilter] = useState<"all" | "uploaded" | "missing">("all");

  const uploadedCount = exercises.filter((e) => !!e.customMediaUrl).length;
  const remainingToUploadCount = Math.max(0, exercises.length - uploadedCount);
  const uploadPercentage = exercises.length > 0 ? Math.round((uploadedCount / exercises.length) * 100) : 0;

  // Filter exercises list for target exercise picker
  const allCategoryTags = Array.from(
    new Set([
      "Women Confidence Program",
      "Gym Workouts",
      "Home Workouts",
      "Cardio Workouts",
      "Calisthenics Workouts",
      "Military Style Fitness",
      "Chest",
      "Back",
      "Shoulders",
      "Biceps",
      "Triceps",
      "Glutes",
      "Abs",
      "HIIT",
      "Mobility",
      ...exercises.map((e) => e.category).filter(Boolean),
      ...exercises.flatMap((e) => e.categories || [])
    ])
  ).filter(Boolean);

  const categories = ["all", ...allCategoryTags];

  const filteredExercises = useMemo(() => {
    const seen = new Set<string>();
    return exercises.filter((ex) => {
      const cleanName = ex.name.toLowerCase().trim();
      if (seen.has(cleanName) || seen.has(ex.id)) return false;
      seen.add(cleanName);
      seen.add(ex.id);

      const matchesSearch =
        ex.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        ex.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        ex.muscleGroups.some((m) => m.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (ex.categories && ex.categories.some((c) => c.toLowerCase().includes(searchQuery.toLowerCase())));
      const matchesCategory = 
        selectedCategory === "all" || 
        ex.category === selectedCategory || 
        (ex.categories && ex.categories.includes(selectedCategory));
      const matchesStatus =
        statusFilter === "all" ? true :
        statusFilter === "uploaded" ? !!ex.customMediaUrl :
        !ex.customMediaUrl;
      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [exercises, searchQuery, selectedCategory, statusFilter]);

  if (!isAdminAuthorized) {
    return (
      <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-500/30 p-8 rounded-3xl text-center space-y-4 max-w-2xl mx-auto my-8">
        <ShieldCheck className="w-12 h-12 text-rose-600 dark:text-rose-400 mx-auto" />
        <h3 className="text-lg font-black text-rose-700 dark:text-rose-400 uppercase font-mono tracking-wide">
          Admin Access Restricted
        </h3>
        <p className="text-xs text-[#444444] dark:text-neutral-300 leading-relaxed max-w-md mx-auto">
          The <code className="bg-[#F7F7F7] dark:bg-[#18181D] px-2 py-0.5 rounded border border-[#E5E5E5] dark:border-neutral-800 text-rose-700 dark:text-rose-300 font-bold font-mono">AdminAssetManager</code> module is strictly restricted to authorized administrators (<code className="bg-[#F7F7F7] dark:bg-[#18181D] px-2 py-0.5 rounded border border-[#E5E5E5] dark:border-neutral-800 text-rose-700 dark:text-rose-300 font-bold font-mono">alexfitnesshub@gmail.com</code>).
        </p>
      </div>
    );
  }

  return (
    <div id="admin-asset-manager" className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-5 sm:p-8 space-y-8 shadow-sm">
      
      {/* HEADER SECTION */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#E5E5E5] dark:border-neutral-800 pb-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-black font-mono uppercase bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ADMINISTRATIVE ASSET ENGINE
            </span>
            <span className="text-[10px] font-mono text-[#555555] dark:text-neutral-400">
              [Authorized: Admin Account]
            </span>
          </div>
          <h2 className="text-xl font-black text-[#171717] dark:text-white mt-2 tracking-tight flex items-center gap-2">
            <Film className="w-6 h-6 text-[#9A7B1C] dark:text-[#F4D06F]" />
            Exercise Asset Manager & Storage Hub
          </h2>
          <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1 max-w-xl">
            Upload custom exercise GIFs, videos, or images directly to Firebase Storage. Automatically update Firestore database documents and sync live workout cards.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-[#F7F7F7] dark:bg-[#18181D] p-2.5 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 text-xs font-mono font-bold text-[#333333] dark:text-neutral-300">
          <Dumbbell className="w-4 h-4 text-[#E53935] shrink-0" />
          <span className="tabular-nums">Catalog Exercises: {exercises.length}</span>
        </div>
      </div>

      {/* FEEDBACK MESSAGES */}
      {uploadSuccessMsg && (
        <div className="p-4 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/30 rounded-2xl text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-3 animate-fade-in">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <div className="flex-1 min-w-0">{uploadSuccessMsg}</div>
          <button onClick={() => setUploadSuccessMsg(null)} className="text-emerald-600 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-200 cursor-pointer p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {uploadErrorMsg && (
        <div className="p-4 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/30 rounded-2xl text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-3 animate-fade-in">
          <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
          <div className="flex-1 min-w-0">{uploadErrorMsg}</div>
          <button onClick={() => setUploadErrorMsg(null)} className="text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-200 cursor-pointer p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TWO-COLUMN GRID: EXERCISE SELECTOR (LEFT) & DRAG-AND-DROP UPLOADER (RIGHT) */}
      <div className="grid lg:grid-cols-12 gap-8 items-start">
        
        {/* LEFT COLUMN: TARGET EXERCISE SELECTOR */}
        <div className="lg:col-span-5 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E5E5] dark:border-neutral-800 pb-3">
            <h3 className="text-xs font-black uppercase font-mono tracking-wider text-[#171717] dark:text-white flex items-center gap-2">
              <Dumbbell className="w-4 h-4 text-[#E53935]" />
              1. Select Target Exercise
            </h3>
            {selectedExercise && (
              <span className="text-[9px] bg-emerald-600 text-white font-mono font-black px-2 py-0.5 rounded">
                SELECTED
              </span>
            )}
          </div>

          {/* Search & Category & Status Filter */}
          <div className="space-y-2.5">
            {/* Exact GIF Count Progress */}
            <div className="bg-white dark:bg-[#121216] p-2.5 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 text-xs space-y-1.5">
              <div className="flex justify-between items-center text-[10px] font-mono tabular-nums">
                <span className="text-[#333333] dark:text-neutral-300 font-bold">GIFs Uploaded: <strong className="text-emerald-600 dark:text-emerald-400">{uploadedCount}</strong> / {exercises.length}</span>
                <span className="text-amber-700 dark:text-amber-300 font-black bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-500/30 px-1.5 py-0.5 rounded">
                  {remainingToUploadCount} To Upload
                </span>
              </div>
              <div className="w-full bg-[#E5E5E5] dark:bg-neutral-800 h-1.5 rounded-full overflow-hidden">
                <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${uploadPercentage}%` }} />
              </div>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#777777] dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search exercise name or muscle..."
                className="w-full min-h-[40px] pl-9 pr-3 py-2 text-xs bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-800 rounded-xl text-[#171717] dark:text-white placeholder-[#777777] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935]"
              />
            </div>

            {/* Quick Status Filter Tabs */}
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => setStatusFilter("all")}
                className={`min-h-[34px] py-1 text-[9px] font-mono font-bold uppercase rounded-lg transition text-center cursor-pointer tabular-nums ${
                  statusFilter === "all"
                    ? "bg-[#E53935] text-white"
                    : "bg-white dark:bg-[#121216] text-[#555555] dark:text-neutral-400 hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 hover:text-[#171717] dark:hover:text-white border border-[#E5E5E5] dark:border-neutral-800"
                }`}
              >
                All ({exercises.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter("uploaded")}
                className={`min-h-[34px] py-1 text-[9px] font-mono font-bold uppercase rounded-lg transition text-center cursor-pointer tabular-nums ${
                  statusFilter === "uploaded"
                    ? "bg-emerald-600 text-white"
                    : "bg-white dark:bg-[#121216] text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-500/30"
                }`}
              >
                Done ({uploadedCount})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter("missing")}
                className={`min-h-[34px] py-1 text-[9px] font-mono font-bold uppercase rounded-lg transition text-center cursor-pointer tabular-nums ${
                  statusFilter === "missing"
                    ? "bg-amber-600 text-white"
                    : "bg-white dark:bg-[#121216] text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/60 border border-amber-200 dark:border-amber-500/30"
                }`}
              >
                Need GIF ({remainingToUploadCount})
              </button>
            </div>

            <div className="flex gap-1 overflow-x-auto pb-1 max-w-full no-scrollbar">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[32px] px-2.5 py-1 text-[9px] font-mono font-bold uppercase rounded-lg shrink-0 transition cursor-pointer ${
                    selectedCategory === cat
                      ? "bg-[#E53935] text-white"
                      : "bg-white dark:bg-[#121216] text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-neutral-800"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Exercises List Box */}
          <div className="border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl overflow-hidden bg-white dark:bg-[#121216] max-h-72 overflow-y-auto divide-y divide-[#EAEAEA] dark:divide-neutral-800/80">
            {exercisesLoading ? (
              <div className="p-8 text-center text-xs font-mono text-[#555555] dark:text-neutral-400 flex flex-col items-center gap-2">
                <RefreshCw className="w-5 h-5 animate-spin text-[#E53935]" />
                Fetching Exercises...
              </div>
            ) : filteredExercises.length === 0 ? (
              <div className="p-8 text-center text-xs font-mono text-[#777777] dark:text-neutral-500">
                No exercises found matching criteria.
              </div>
            ) : (
              filteredExercises.map((ex) => {
                const isSelected = selectedExercise?.id === ex.id;
                const hasCustomMedia = Boolean(ex.customMediaUrl);
                return (
                  <button
                    key={ex.id}
                    onClick={() => setSelectedExercise(ex)}
                    className={`w-full text-left p-3 flex items-center justify-between gap-3 transition cursor-pointer ${
                      isSelected
                        ? "bg-emerald-50 dark:bg-emerald-950/40 ring-1 ring-inset ring-emerald-500/50 font-bold"
                        : "hover:bg-[#F7F7F7] dark:hover:bg-[#18181D]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[#111] border border-[#E5E5E5] dark:border-neutral-800 shrink-0 overflow-hidden">
                        <UnifiedExerciseMedia
                          exerciseId={ex.id}
                          exerciseName={ex.name}
                          mediaUrl={ex.customMediaUrl || ex.gifUrl || ex.imageUrl}
                          fitContainer={true}
                          priority={true}
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold text-[#171717] dark:text-white truncate">{ex.name}</h4>
                        <span className="text-[9px] text-[#555555] dark:text-neutral-400 font-mono block truncate">
                          {ex.category} • {ex.muscleGroups.join(", ") || "General"}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {hasCustomMedia ? (
                        <span className="inline-flex items-center gap-1 text-[8px] bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-mono font-bold px-1.5 py-0.5 rounded">
                          <Check className="w-2.5 h-2.5" /> CUSTOM GIF
                        </span>
                      ) : (
                        <span className="text-[8px] text-[#555555] dark:text-neutral-400 font-mono bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 px-1.5 py-0.5 rounded">
                          DEFAULT
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Selected Exercise Preview Card */}
          {selectedExercise ? (
            <div className="p-4 bg-white dark:bg-[#121216] border border-emerald-300 dark:border-emerald-500/30 rounded-2xl space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-[9px] font-mono font-black text-emerald-700 dark:text-emerald-400 uppercase">
                  ACTIVE TARGET SELECTION
                </span>
                <span className="text-[9px] font-mono text-[#555555] dark:text-neutral-400">ID: {selectedExercise.id}</span>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-16 h-16 rounded-2xl overflow-hidden border border-[#E5E5E5] dark:border-neutral-800 shrink-0 bg-[#111]">
                  <UnifiedExerciseMedia 
                    exerciseId={selectedExercise.id} 
                    exerciseName={selectedExercise.name} 
                    mediaUrl={selectedExercise.customMediaUrl || selectedExercise.gifUrl || selectedExercise.imageUrl}
                    fitContainer={true}
                    priority={true}
                    className="w-full h-full object-contain"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <h4 className="text-xs font-black text-[#171717] dark:text-white leading-tight">{selectedExercise.name}</h4>
                  <p className="text-[10px] text-[#555555] dark:text-neutral-400 font-mono">
                    Category: {selectedExercise.category}
                  </p>
                  <p className="text-[9px] text-[#666666] dark:text-neutral-500 font-mono truncate">
                    Current URL: {selectedExercise.customMediaUrl || selectedExercise.gifUrl || "None"}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-500/30 rounded-2xl text-[10px] text-amber-800 dark:text-amber-300 font-mono flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>Select an exercise above to attach your uploaded GIF/video.</span>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: DRAG-AND-DROP FILE UPLOADER & REAL-TIME FEEDBACK */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5E5E5] dark:border-neutral-800 pb-3">
              <h3 className="text-xs font-black uppercase font-mono tracking-wider text-[#171717] dark:text-white flex items-center gap-2">
                <Upload className="w-4 h-4 text-[#E53935]" />
                2. Drag & Drop Exercise GIF / Video
              </h3>
              <span className="text-[9px] text-[#555555] dark:text-neutral-400 font-mono uppercase">
                Firebase Storage Protected
              </span>
            </div>

            {/* DRAG AND DROP ZONE */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`relative border-2 border-dashed rounded-3xl p-8 text-center cursor-pointer transition-all duration-200 flex flex-col items-center justify-center space-y-3 ${
                isDragging
                  ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 scale-[1.01]"
                  : selectedFile
                  ? "border-emerald-500/50 bg-white dark:bg-[#121216]"
                  : "border-[#D4D4D4] dark:border-neutral-700 bg-white dark:bg-[#121216] hover:border-[#E53935] hover:bg-[#FAFAFA] dark:hover:bg-[#16161B]"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/gif,video/mp4,video/webm,video/quicktime,image/png,image/jpeg,image/webp"
                onChange={handleFileSelect}
                className="hidden"
                disabled={isUploading}
              />

              {filePreviewUrl ? (
                <div className="space-y-3 w-full flex flex-col items-center">
                  <div className="relative w-44 h-44 rounded-2xl overflow-hidden border border-[#E5E5E5] dark:border-neutral-800 shadow-md bg-[#111] flex items-center justify-center">
                    {selectedFile?.type.startsWith("video/") || /\.(mp4|webm|mov)$/i.test(selectedFile?.name || "") ? (
                      <video
                        src={filePreviewUrl}
                        autoPlay
                        loop
                        muted
                        playsInline
                        {...({ "webkit-playsinline": "true" } as any)}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <img
                        src={filePreviewUrl}
                        alt="Preview"
                        className="w-full h-full object-contain"
                      />
                    )}
                    <span className="absolute bottom-1 right-1 bg-black/80 text-white text-[8px] font-mono px-1.5 py-0.5 rounded uppercase border border-neutral-700">
                      LOCAL PREVIEW
                    </span>
                  </div>

                  <div className="space-y-1">
                    <p className="text-xs font-bold text-[#171717] dark:text-white font-mono truncate max-w-xs">
                      {selectedFile?.name}
                    </p>
                    <p className="text-[10px] text-[#555555] dark:text-neutral-400 font-mono">
                      Size: {selectedFile ? (selectedFile.size / (1024 * 1024)).toFixed(2) : "0"} MB • Format: {selectedFile?.type || "GIF/Video"}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedFile(null);
                      setFilePreviewUrl(null);
                    }}
                    className="text-[10px] text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 font-mono uppercase font-bold underline cursor-pointer"
                  >
                    Remove & Select Different File
                  </button>
                </div>
              ) : (
                <>
                  <div className="w-14 h-14 rounded-full bg-[#E53935]/10 dark:bg-[#E53935]/15 text-[#E53935] flex items-center justify-center border border-[#E53935]/30">
                    <Upload className="w-6 h-6 animate-bounce" />
                  </div>

                  <div className="space-y-1">
                    <p className="text-xs font-bold text-[#171717] dark:text-white">
                      Drag & Drop your Exercise GIF or Video file here
                    </p>
                    <p className="text-[10px] text-[#555555] dark:text-neutral-400 font-mono">
                      or <span className="text-[#9A7B1C] dark:text-[#F4D06F] underline font-bold">click to browse from computer</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap justify-center gap-1.5 pt-2">
                    <span className="text-[9px] bg-[#F7F7F7] dark:bg-[#18181D] text-[#444444] dark:text-neutral-300 font-mono px-2 py-0.5 rounded border border-[#D4D4D4] dark:border-neutral-700">
                      .GIF
                    </span>
                    <span className="text-[9px] bg-[#F7F7F7] dark:bg-[#18181D] text-[#444444] dark:text-neutral-300 font-mono px-2 py-0.5 rounded border border-[#D4D4D4] dark:border-neutral-700">
                      .MP4 / .WEBM
                    </span>
                    <span className="text-[9px] bg-[#F7F7F7] dark:bg-[#18181D] text-[#444444] dark:text-neutral-300 font-mono px-2 py-0.5 rounded border border-[#D4D4D4] dark:border-neutral-700">
                      .PNG / .JPG
                    </span>
                    <span className="text-[9px] bg-[#F7F7F7] dark:bg-[#18181D] text-[#444444] dark:text-neutral-300 font-mono px-2 py-0.5 rounded border border-[#D4D4D4] dark:border-neutral-700">
                      Max 25 MB
                    </span>
                  </div>
                </>
              )}
            </div>

            {validationError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-[10px] font-mono font-bold rounded-xl flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                {validationError}
              </div>
            )}

            {/* OR MANUAL URL INPUT OPTION */}
            <div className="pt-2 border-t border-[#E5E5E5] dark:border-neutral-800 space-y-2">
              <label className="block text-[10px] font-bold text-[#555555] dark:text-neutral-400 uppercase font-mono">
                Or Provide External GIF / Storage URL directly
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={manualUrlInput}
                  onChange={(e) => {
                    setManualUrlInput(e.target.value);
                    if (e.target.value.trim()) {
                      setSelectedFile(null);
                      setFilePreviewUrl(null);
                    }
                  }}
                  placeholder="https://firebasestorage.googleapis.com/... or https://media.giphy.com/..."
                  className="flex-1 min-h-[42px] p-2.5 rounded-xl text-xs bg-white dark:bg-[#121216] border border-[#D4D4D4] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#777777] dark:placeholder-neutral-500 focus:outline-none focus:border-[#E53935] font-mono"
                />
              </div>
            </div>

            {/* REAL-TIME PROGRESS BAR & STATUS PHASE */}
            {isUploading && (
              <div className="p-4 bg-white dark:bg-[#121216] border border-emerald-300 dark:border-emerald-500/30 rounded-2xl space-y-3 animate-fade-in">
                <div className="flex justify-between items-center text-xs font-mono font-bold text-[#171717] dark:text-neutral-200">
                  <span className="flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 text-emerald-600 dark:text-emerald-400 animate-spin" />
                    {uploadStatusPhase || "Uploading media..."}
                  </span>
                  <span className="text-emerald-600 dark:text-emerald-400 tabular-nums">{uploadProgress}%</span>
                </div>

                <div className="w-full bg-[#EAEAEA] dark:bg-neutral-800 rounded-full h-3 overflow-hidden border border-[#D4D4D4] dark:border-neutral-700 p-0.5">
                  <div
                    className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full rounded-full transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {/* ACTION SUBMIT BUTTON */}
            <button
              type="button"
              onClick={handleStartUpload}
              disabled={isUploading || (!selectedFile && !manualUrlInput.trim()) || !selectedExercise}
              className={`w-full min-h-[48px] py-4 rounded-2xl text-xs font-black font-mono uppercase tracking-widest flex items-center justify-center gap-2 transition-all ${
                isUploading || (!selectedFile && !manualUrlInput.trim()) || !selectedExercise
                  ? "bg-[#E5E5E5] dark:bg-neutral-800 text-[#888888] dark:text-neutral-500 cursor-not-allowed border border-[#D4D4D4] dark:border-neutral-700"
                  : "bg-[#E53935] hover:bg-[#C62828] text-white cursor-pointer shadow-lg shadow-[#E53935]/20 active:scale-[0.99]"
              }`}
            >
              {isUploading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  DEPLOYING TO FIRESTORE & STORAGE...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  UPLOAD & COMMIT ASSET TO EXERCISE
                </>
              )}
            </button>

            {selectedExercise?.customMediaUrl && (
              <button
                type="button"
                onClick={handleRemoveCustomGif}
                disabled={isUploading}
                className="w-full min-h-[44px] py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove Custom GIF & Reset Default</span>
              </button>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};

export default AdminAssetManager;
