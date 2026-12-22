import React, { useState, useMemo } from "react";
import { Plus, Search, X, Dumbbell, Check, Filter, Sparkles, Layers, AlertCircle, Heart, Upload, Loader2 } from "lucide-react";
import { Exercise, getExerciseGifUrl } from "../../data/exercises";
import { ChallengeExerciseItem } from "../../types/challengeEngine";
import UnifiedExerciseMedia from "../UnifiedExerciseMedia";
import { uploadAdminMedia } from "../../lib/mediaStorage";
import { findExistingExerciseByGif, formatWorkoutExistsError } from "../../utils/exerciseHydration";
import {
  FORM_INSTRUCTIONS_LABEL,
  FORM_INSTRUCTIONS_PLACEHOLDER,
  FORM_INSTRUCTIONS_MAX_LENGTH,
  clampFormInstructionsInput,
  formatFormInstructionsCounter,
  sanitizeFormInstructions
} from "../../utils/formInstructions";

interface AddWorkoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddExercise: (newExercise: ChallengeExerciseItem, targetTier?: "Beginner" | "Intermediate" | "Advanced") => void;
  libraryExercises: Exercise[];
  programId: string;
  dayNumber: number;
  currentExercises?: ChallengeExerciseItem[];
  targetDifficulty?: "Beginner" | "Intermediate" | "Advanced";
}

const CATEGORY_FILTERS = [
  "All",
  "Chest",
  "Back",
  "Biceps",
  "Triceps",
  "Legs",
  "Glutes",
  "Shoulders",
  "Arms",
  "Core",
  "Cardio",
  "HIIT",
  "Fat Burning",
  "Strength",
  "Bodyweight",
  "Calisthenics",
  "Stretching & Mobility",
  "Full Body",
  "Gym Workouts",
  "Home Workouts"
];

const WOMEN_CATEGORY_FILTERS = [
  "All",
  "Glutes",
  "Core",
  "Shoulders",
  "Arms",
  "Legs",
  "Back",
  "Cardio",
  "Bodyweight",
  "Stretching & Mobility",
  "Full Body"
];

export default function AddWorkoutModal({
  isOpen,
  onClose,
  onAddExercise,
  libraryExercises,
  programId,
  dayNumber,
  currentExercises = [],
  targetDifficulty = "Beginner"
}: AddWorkoutModalProps) {
  const [activeTab, setActiveTab] = useState<"library" | "custom">("library");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [activeTier, setActiveTier] = useState<"Beginner" | "Intermediate" | "Advanced">(
    targetDifficulty || "Beginner"
  );
  const [difficultyFilter, setDifficultyFilter] = useState<string>("All");

  const isHomeProgram = useMemo(() => {
    return (programId || "").toLowerCase().includes("home");
  }, [programId]);

  const isWomenProgram = useMemo(() => {
    const pid = (programId || "").toLowerCase();
    return pid.includes("women") || pid.includes("female");
  }, [programId]);

  // Sync activeTier and reset stale custom creation fields when modal opens
  React.useEffect(() => {
    if (targetDifficulty) {
      setActiveTier(targetDifficulty);
      setCustomDifficulty(targetDifficulty);
    }
    if (isOpen) {
      setFormNotice(null);
      setCustomName("");
      setCustomInstructions("");
      setCustomFormInstructions("");
      setCustomGifUrl("");
    }
  }, [targetDifficulty, isOpen]);

  // Inline Notice State (replaces window.alert inside iframes)
  const [formNotice, setFormNotice] = useState<{ type: "error" | "info"; text: string; existingExercise?: Exercise } | null>(null);

  // Custom Form State
  const [customName, setCustomName] = useState("");
  const [customCategory, setCustomCategory] = useState(isWomenProgram ? "Glute & Lower Body Shaping" : "Chest");
  const [customMuscleGroup, setCustomMuscleGroup] = useState(isWomenProgram ? "Glutes, Hamstrings" : "");
  const [customEquipment, setCustomEquipment] = useState(isWomenProgram ? "Bodyweight / Dumbbells" : "Dumbbells");
  const [customDifficulty, setCustomDifficulty] = useState<"Beginner" | "Intermediate" | "Advanced">(
    targetDifficulty || "Intermediate"
  );
  const [customSets, setCustomSets] = useState("3");
  const [customReps, setCustomReps] = useState("10-12 reps");
  const [customDuration, setCustomDuration] = useState("45s set");
  const [customRestSeconds, setCustomRestSeconds] = useState("");
  const [customInstructions, setCustomInstructions] = useState("");
  const [customFormInstructions, setCustomFormInstructions] = useState("");
  const [customGifUrl, setCustomGifUrl] = useState("");
  const [isUploadingCustomGif, setIsUploadingCustomGif] = useState(false);
  const [customGifUploadError, setCustomGifUploadError] = useState<string | null>(null);
  const [targetAudience, setTargetAudience] = useState<"Women" | "Unisex" | "Men">(
    isWomenProgram ? "Women" : "Unisex"
  );
  const [targetEnvironment, setTargetEnvironment] = useState<"Home" | "Gym" | "Both">(
    isHomeProgram ? "Home" : "Both"
  );

  const filteredExercises = useMemo(() => {
    const seen = new Set<string>();
    return libraryExercises.filter(ex => {
      if (!ex || !ex.name) return false;
      const cleanName = ex.name.toLowerCase().trim();
      if (seen.has(cleanName) || seen.has(ex.id)) return false;
      seen.add(cleanName);
      seen.add(ex.id);

      if (selectedCategory !== "All") {
        const cat = (ex.category || "").toLowerCase();
        const cats = (ex.categories || []).map(c => c.toLowerCase());
        const wCats = (ex.womenCategories || []).map(c => c.toLowerCase());
        const muscles = (ex.muscleGroups || []).map(m => m.toLowerCase());
        const eqs = (ex.equipment || []).map(eq => eq.toLowerCase());
        const sel = selectedCategory.toLowerCase();
        const matchCat =
          cat.includes(sel) ||
          cats.some(c => c.includes(sel)) ||
          wCats.some(c => c.includes(sel)) ||
          muscles.some(m => m.includes(sel)) ||
          eqs.some(eq => eq.includes(sel));
        if (!matchCat) return false;
      }

      if (difficultyFilter !== "All") {
        const diff = (ex.difficulty || "").toLowerCase();
        if (!diff.includes(difficultyFilter.toLowerCase())) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = ex.name.toLowerCase().includes(q);
        const matchMuscle = (ex.muscleGroups || []).some(m => m.toLowerCase().includes(q));
        const matchEquip = (ex.equipment || []).some(eq => eq.toLowerCase().includes(q));
        const matchCat = (ex.category || "").toLowerCase().includes(q);
        const matchCats = (ex.categories || []).some(c => c.toLowerCase().includes(q));
        const matchWomenCat = (ex.womenCategories || []).some(c => c.toLowerCase().includes(q));
        const matchDiff = (ex.difficulty || "").toLowerCase().includes(q);
        if (!matchName && !matchMuscle && !matchEquip && !matchCat && !matchCats && !matchWomenCat && !matchDiff) return false;
      }

      return true;
    });
  }, [libraryExercises, selectedCategory, difficultyFilter, searchQuery]);

  if (!isOpen) return null;

  const handleSelectFromLibrary = (ex: Exercise) => {
    setFormNotice(null);
    const cleanName = ex.name.toLowerCase().trim();
    if (currentExercises && currentExercises.some(ce => (ce.exerciseName || (ce as any).name || "").toLowerCase().trim() === cleanName)) {
      setFormNotice({
        type: "info",
        text: `"${ex.name}" is already included in Day ${dayNumber} of this workout routine.`
      });
      return;
    }

    const assignedDifficulty = activeTier || (ex.difficulty || "Intermediate");

    const defaultSets = assignedDifficulty === "Beginner" ? 3 : (assignedDifficulty === "Advanced" ? 4 : 3);
    const defaultReps = assignedDifficulty === "Beginner" ? "10-12 reps" : (assignedDifficulty === "Advanced" ? "6-8 heavy reps" : "8-10 reps");
    const defaultRest = assignedDifficulty === "Beginner" ? "60s" : (assignedDifficulty === "Advanced" ? "90s" : "45s");

    const selectedLibGif = [ex.customMediaUrl, ex.gifUrl, ex.imageUrl].find(
      (u) => typeof u === "string" && u.trim() && !["none", "deleted", "null"].includes(u.trim().toLowerCase())
    ) || getExerciseGifUrl(ex.name, ex.category);

    const newEx: ChallengeExerciseItem = {
      id: `ex_${programId}_d${dayNumber}_${Date.now()}`,
      exerciseId: ex.id,
      programId: programId as any,
      programName: programId,
      dayNumber: Number(dayNumber),
      category: ex.category || (isWomenProgram ? "Women Sculpt" : "Chest"),
      muscleGroup: ex.muscleGroups || ["Full Body"],
      exerciseName: ex.name,
      equipment: Array.isArray(ex.equipment) ? ex.equipment : (ex.equipment ? [String(ex.equipment)] : ["Bodyweight"]),
      difficulty: assignedDifficulty,
      sets: defaultSets,
      reps: defaultReps,
      duration: "45s set",
      instructions: ex.instructions && ex.instructions.length > 0 
        ? ex.instructions 
        : ["Execute controlled biomechanics through full active range of motion."],
      formInstructions: sanitizeFormInstructions(ex.formInstructions),
      restTime: ex.restTime || defaultRest,
      ...(typeof ex.restSeconds === "number" && ex.restSeconds > 0
        ? { restSeconds: ex.restSeconds }
        : {}),
      gifUrl: selectedLibGif,
      imageUrl: selectedLibGif,
      customMediaUrl: selectedLibGif,
      gifUpdatedAt: new Date().toISOString(),
      addedByAdmin: true,
      coachingCues: ex.movementExecution ? [ex.movementExecution] : ["Maintain rigid core stability and steady breathing."],
      genderSuitability: isWomenProgram || ex.genderSuitability === "Women" ? "Women" : (targetAudience || ex.genderSuitability || "Unisex"),
      womenCategories: isWomenProgram ? (ex.womenCategories?.length ? ex.womenCategories : ["Full Body Tone"]) : ex.womenCategories,
      environment: targetEnvironment,
      trainingLocation: targetEnvironment
    } as ChallengeExerciseItem;
    onAddExercise(newEx, activeTier);
    onClose();
  };

  const handleCustomGifFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    if (file.size > 25 * 1024 * 1024) {
      setCustomGifUploadError("File exceeds 25MB limit.");
      return;
    }
    setCustomGifUploadError(null);
    setIsUploadingCustomGif(true);
    try {
      const extMatch = file.name.match(/\.[a-zA-Z0-9]+$/);
      const ext = extMatch ? extMatch[0].toLowerCase() : (file.type.includes("video") ? ".mp4" : ".gif");
      const safeSlug = (customName.trim() || "custom_drill").toLowerCase().replace(/[^a-z0-9_-]/g, "_");
      const cloudUrl = await uploadAdminMedia(file, `drill_custom_${safeSlug}_${Date.now()}${ext}`);
      const dupGifMatch = findExistingExerciseByGif(libraryExercises, cloudUrl);
      if (dupGifMatch) {
        setCustomGifUploadError(formatWorkoutExistsError(dupGifMatch));
        return;
      }
      setCustomGifUrl(cloudUrl);
    } catch (err: any) {
      setCustomGifUploadError(err?.message || "Failed to upload GIF/video file.");
    } finally {
      setIsUploadingCustomGif(false);
    }
  };

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    setFormNotice(null);
    const cleanCustom = customName.trim();
    if (!cleanCustom) return;

    const suppliedGif = customGifUrl.trim();
    // Enforce non-duplicate workout GIF in the active library (never block on name if GIF does not exist)
    const duplicateGifLib = findExistingExerciseByGif(libraryExercises, suppliedGif);
    if (duplicateGifLib) {
      setFormNotice({
        type: "info",
        text: `${formatWorkoutExistsError(duplicateGifLib)}. Add that workout directly to Day ${dayNumber} or use a new GIF.`,
        existingExercise: duplicateGifLib
      });
      return;
    }

    const duplicateDayGif = findExistingExerciseByGif(currentExercises || [], suppliedGif);
    if (duplicateDayGif) {
      setFormNotice({
        type: "info",
        text: `This GIF is already used in Day ${dayNumber} of this routine (${(duplicateDayGif as any).exerciseName || (duplicateDayGif as any).name || "existing drill"}).`
      });
      return;
    }

    const muscles = customMuscleGroup
      .split(",")
      .map(m => m.trim())
      .filter(Boolean);

    const parsedCustomRest = Number(customRestSeconds);
    const defaultCustomRestStr =
      Number.isFinite(parsedCustomRest) && parsedCustomRest >= 5
        ? `${Math.round(Math.min(600, parsedCustomRest))}s`
        : activeTier === "Beginner"
        ? "60s"
        : activeTier === "Advanced"
        ? "90s"
        : "45s";

    const newEx: ChallengeExerciseItem = {
      id: `custom_${programId}_d${dayNumber}_${Date.now()}`,
      programId: programId as any,
      programName: programId,
      dayNumber: Number(dayNumber),
      category: customCategory || (isWomenProgram ? "Women Sculpt" : "Custom Workout"),
      muscleGroup: muscles.length > 0 ? muscles : (isWomenProgram ? ["Glutes", "Core"] : ["Full Body"]),
      exerciseName: customName.trim(),
      equipment: [customEquipment],
      difficulty: activeTier,
      sets: parseInt(customSets) || 3,
      reps: customReps.trim() || "10-12 reps",
      duration: customDuration.trim() || "45s set",
      instructions: customInstructions.trim() 
        ? [customInstructions.trim()] 
        : ["Execute controlled movement with strict posture and tempo."],
      formInstructions: sanitizeFormInstructions(customFormInstructions),
      restTime: defaultCustomRestStr,
      ...(Number.isFinite(parsedCustomRest) && parsedCustomRest >= 5
        ? { restSeconds: Math.round(Math.min(600, parsedCustomRest)) }
        : {}),
      gifUrl: suppliedGif,
      imageUrl: suppliedGif,
      customMediaUrl: suppliedGif,
      gifUpdatedAt: new Date().toISOString(),
      addedByAdmin: true,
      coachingCues: ["Maintain core tension and controlled eccentric phase."],
      genderSuitability: isWomenProgram || targetAudience === "Women" ? "Women" : targetAudience,
      womenCategories: (isWomenProgram || targetAudience === "Women") ? [customCategory] : undefined,
      environment: targetEnvironment,
      trainingLocation: targetEnvironment
    } as ChallengeExerciseItem;

    onAddExercise(newEx, activeTier);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/75 dark:bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150">
      <div 
        className="bg-white dark:bg-neutral-900 border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl text-[#171717] dark:text-neutral-100 overflow-hidden"
        role="dialog"
        aria-modal="true"
      >
        {/* Header */}
        <div className={`p-5 sm:p-6 border-b ${isWomenProgram ? "border-rose-200 dark:border-rose-950/60 bg-gradient-to-r from-rose-50 via-white to-rose-50 dark:from-neutral-950 dark:via-rose-950/20 dark:to-neutral-950" : "border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-neutral-950/60"} shrink-0`}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                isWomenProgram 
                  ? "bg-rose-500/15 border border-rose-500/30 text-rose-500 dark:text-rose-400" 
                  : "bg-red-600/10 border border-red-500/30 text-red-600 dark:text-red-500"
              }`}>
                {isWomenProgram ? <Heart className="w-5 h-5 fill-rose-500/20" /> : <Plus className="w-5 h-5" />}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg font-black text-[#171717] dark:text-white tracking-tight">
                    Add Workout Exercise
                  </h3>
                  {isWomenProgram && (
                    <span className="bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-[10px] font-mono font-black uppercase tracking-wider px-2 py-0.5 rounded-full border border-rose-300 dark:border-rose-500/30">
                      Women Confidence (180 Days)
                    </span>
                  )}
                  <span className={`text-[10px] font-mono font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                    activeTier === "Beginner"
                      ? "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/30"
                      : activeTier === "Advanced"
                      ? "bg-rose-100 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-500/30"
                      : "bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-500/30"
                  }`}>
                    Adding to: {activeTier} Tier
                  </span>
                </div>
                <p className="text-xs text-[#737373] dark:text-neutral-400 mt-0.5">
                  All {libraryExercises.length} library workouts are available. Append any drill to Day {dayNumber} of {programId}.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#737373] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white rounded-xl hover:bg-[#E5E5E5]/60 dark:hover:bg-neutral-800 transition cursor-pointer shrink-0"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Dedicated Category / Tier Selector Bar (Beginner, Intermediate, Advanced) */}
          <div className="mt-4 p-2.5 rounded-2xl bg-white dark:bg-neutral-950/80 border border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between gap-2.5 flex-wrap">
            <div className="flex items-center gap-2 text-xs font-bold text-[#525252] dark:text-neutral-300">
              <Layers className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
              <span>Target Tier:</span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setActiveTier("Beginner");
                  setCustomDifficulty("Beginner");
                  setCustomSets("3");
                  setCustomReps("10-12 reps");
                }}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                  activeTier === "Beginner"
                    ? "bg-emerald-600 dark:bg-emerald-950 text-white dark:text-emerald-200 border border-emerald-500 shadow-md shadow-emerald-950/20"
                    : "bg-[#F7F7F7] dark:bg-neutral-900 text-[#525252] dark:text-neutral-400 hover:text-emerald-700 dark:hover:text-emerald-300 border border-[#E5E5E5] dark:border-neutral-800"
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span>Beginner</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTier("Intermediate");
                  setCustomDifficulty("Intermediate");
                  setCustomSets("3");
                  setCustomReps("8-10 reps");
                }}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                  activeTier === "Intermediate"
                    ? "bg-amber-600 dark:bg-amber-950 text-white dark:text-amber-200 border border-amber-500 shadow-md shadow-amber-950/20"
                    : "bg-[#F7F7F7] dark:bg-neutral-900 text-[#525252] dark:text-neutral-400 hover:text-amber-700 dark:hover:text-amber-300 border border-[#E5E5E5] dark:border-neutral-800"
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-amber-400" />
                <span>Intermediate</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTier("Advanced");
                  setCustomDifficulty("Advanced");
                  setCustomSets("4");
                  setCustomReps("6-8 heavy reps");
                }}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                  activeTier === "Advanced"
                    ? "bg-rose-600 dark:bg-rose-950 text-white dark:text-rose-200 border border-rose-500 shadow-md shadow-rose-950/20"
                    : "bg-[#F7F7F7] dark:bg-neutral-900 text-[#525252] dark:text-neutral-400 hover:text-rose-700 dark:hover:text-rose-300 border border-[#E5E5E5] dark:border-neutral-800"
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-rose-400" />
                <span>Advanced</span>
              </button>
            </div>
          </div>

          {/* Mode Switcher Tabs */}
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTab("library")}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer ${
                activeTab === "library"
                  ? isWomenProgram ? "bg-rose-600 text-white shadow-xs" : "bg-red-600 text-white shadow-xs"
                  : "bg-white dark:bg-neutral-800/80 text-[#525252] dark:text-neutral-400 border border-[#E5E5E5] dark:border-neutral-700 hover:text-[#171717] dark:hover:text-white dark:hover:bg-neutral-800"
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Browse {isWomenProgram ? "Women's" : "Exercise"} Library ({filteredExercises.length})</span>
            </button>

            <button
              type="button"
              onClick={() => { setActiveTab("custom"); setFormNotice(null); }}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer ${
                activeTab === "custom"
                  ? isWomenProgram ? "bg-rose-600 text-white shadow-xs" : "bg-red-600 text-white shadow-xs"
                  : "bg-white dark:bg-neutral-800/80 text-[#525252] dark:text-neutral-400 border border-[#E5E5E5] dark:border-neutral-700 hover:text-[#171717] dark:hover:text-white dark:hover:bg-neutral-800"
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isWomenProgram ? "Create Custom Women Workout" : "Create Custom Workout Drill"}</span>
            </button>
          </div>

          {formNotice && (
            <div className={`mt-3 p-3 rounded-2xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
              formNotice.type === "error"
                ? "bg-red-50 dark:bg-red-950/60 border-red-200 dark:border-red-700/60 text-red-700 dark:text-red-200"
                : "bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-700/60 text-amber-800 dark:text-amber-200"
            }`}>
              <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formNotice.text}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {formNotice.existingExercise && (
                  <button
                    type="button"
                    onClick={() => handleSelectFromLibrary(formNotice.existingExercise!)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold transition cursor-pointer"
                  >
                    + Add Existing to {activeTier}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFormNotice(null)}
                  className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[#525252] dark:text-neutral-300 cursor-pointer"
                  aria-label="Dismiss notice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Tab 1: Library Browser */}
        {activeTab === "library" && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="bg-[#F7F7F7] dark:bg-neutral-950/50 border-b border-[#E5E5E5] dark:border-neutral-800 px-5 py-2 flex items-center gap-2 text-xs text-[#525252] dark:text-neutral-300">
              <Sparkles className="w-4 h-4 text-emerald-500 dark:text-emerald-400 shrink-0" />
              <span>
                <strong>Full Library Access:</strong> Showing all {libraryExercises.length} workout library exercises across every category for unrestricted Admin assignment.
              </span>
            </div>

            {/* Filters */}
            <div className="p-4 sm:px-6 border-b border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-neutral-900/50 space-y-2.5 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#737373] dark:text-neutral-400" />
                <input
                  type="text"
                  placeholder={isWomenProgram ? "Search women exercises by name, glutes, core, posture, hips..." : "Search exercise by name, muscle, or equipment..."}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-neutral-950 border border-[#D4D4D4] dark:border-neutral-800 text-sm text-[#171717] dark:text-white placeholder-[#737373] dark:placeholder-neutral-500 focus:outline-none focus:border-red-500 transition"
                />
              </div>

              {/* Difficulty Tier Filters */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                <span className="text-[11px] font-bold text-[#737373] dark:text-neutral-400 uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1">
                  <Filter className="w-3 h-3 text-[#737373] dark:text-neutral-500" />
                  Level:
                </span>
                {["All", "Beginner", "Intermediate", "Advanced"].map(diff => (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => setDifficultyFilter(diff)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer shrink-0 ${
                      difficultyFilter === diff
                        ? diff === "Beginner"
                          ? "bg-emerald-600 dark:bg-emerald-950 text-white dark:text-emerald-200 border border-emerald-500"
                          : diff === "Advanced"
                          ? "bg-rose-600 dark:bg-rose-950 text-white dark:text-rose-200 border border-rose-500"
                          : diff === "Intermediate"
                          ? "bg-amber-600 dark:bg-amber-950 text-white dark:text-amber-200 border border-amber-500"
                          : "bg-red-600 text-white shadow-xs"
                        : "bg-[#F7F7F7] dark:bg-neutral-950 border border-[#E5E5E5] dark:border-neutral-800 text-[#525252] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white hover:border-[#D4D4D4] dark:hover:border-neutral-700"
                    }`}
                  >
                    {diff === "All" ? "All Difficulties" : diff}
                  </button>
                ))}
              </div>

              {/* Category / Muscle Filters */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
                <span className="text-[11px] font-bold text-[#737373] dark:text-neutral-400 uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1">
                  Muscle:
                </span>
                {(isWomenProgram ? WOMEN_CATEGORY_FILTERS : CATEGORY_FILTERS).map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`min-h-[34px] px-3 py-1 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer shrink-0 ${
                      selectedCategory === cat
                        ? isWomenProgram ? "bg-rose-600 text-white shadow-xs" : "bg-red-600 text-white shadow-xs"
                        : "bg-[#F7F7F7] dark:bg-neutral-800/80 border border-[#E5E5E5] dark:border-transparent text-[#525252] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white dark:hover:bg-neutral-800"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-2.5 bg-[#FAFAFA] dark:bg-transparent">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredExercises.map((ex, index) => {
                  return (
                    <div
                      key={ex.id}
                      className="bg-white dark:bg-neutral-950/70 border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#D4D4D4] dark:hover:border-neutral-700 rounded-2xl p-3 flex flex-col justify-between gap-3 group transition shadow-2xs"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-14 h-14 rounded-xl bg-[#111] border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden shrink-0">
                          <UnifiedExerciseMedia
                            exerciseId={ex.id}
                            exerciseName={ex.name}
                            mediaUrl={ex.customMediaUrl || ex.gifUrl || ex.imageUrl}
                            fitContainer={true}
                            priority={index < 6}
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h4 className="text-xs sm:text-sm font-black text-[#171717] dark:text-white truncate group-hover:text-red-500 dark:group-hover:text-red-400 transition">
                              {ex.name}
                            </h4>
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <p className="text-[11px] text-[#737373] dark:text-neutral-400 truncate">
                              {ex.category}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {ex.difficulty && (
                              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                                ex.difficulty.toLowerCase().includes("beg")
                                  ? "bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/40"
                                  : ex.difficulty.toLowerCase().includes("adv")
                                  ? "bg-rose-50 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-500/40"
                                  : "bg-amber-50 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/40"
                              }`}>
                                {ex.difficulty}
                              </span>
                            )}
                            {(ex.muscleGroups || []).slice(0, 2).map(m => (
                              <span key={m} className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#F7F7F7] dark:bg-neutral-900 text-[#525252] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-800">
                                {m}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-[#E5E5E5] dark:border-neutral-800/80 flex items-center justify-between gap-2">
                        <span className="text-[10px] text-[#737373] dark:text-neutral-500 font-mono">
                          {ex.equipment?.[0] || "Standard"}
                        </span>
                        {(() => {
                          const isAlreadyAdded = currentExercises && currentExercises.some(
                            ce => (ce.exerciseName || (ce as any).name || "").toLowerCase().trim() === ex.name.toLowerCase().trim()
                          );
                          if (isAlreadyAdded) {
                            return (
                              <button
                                type="button"
                                onClick={() => setFormNotice({
                                  type: "info",
                                  text: `"${ex.name}" is already included in Day ${dayNumber} of this workout routine.`
                                })}
                                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#F7F7F7] dark:bg-neutral-800 text-[#737373] dark:text-neutral-400 text-xs font-bold flex items-center gap-1.5 border border-[#D4D4D4] dark:border-neutral-700 cursor-pointer"
                                title="This workout is already in this routine"
                              >
                                <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                                <span>Already in {activeTier}</span>
                              </button>
                            );
                          }
                          return (
                            <button
                              type="button"
                              onClick={() => handleSelectFromLibrary(ex)}
                              className={`min-h-[36px] px-3 py-1.5 rounded-xl ${
                                isWomenProgram 
                                  ? "bg-rose-600 hover:bg-rose-500" 
                                  : activeTier === "Beginner"
                                  ? "bg-emerald-600 hover:bg-emerald-500"
                                  : activeTier === "Advanced"
                                  ? "bg-rose-600 hover:bg-rose-500"
                                  : "bg-red-600 hover:bg-red-500"
                              } text-white text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-xs`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>+ Add to {activeTier}</span>
                            </button>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Create Custom Workout */}
        {activeTab === "custom" && (
          <form onSubmit={handleCreateCustom} className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-4">
            {/* Category / Difficulty Tier Presets */}
            <div className="bg-[#F7F7F7] dark:bg-neutral-950 p-4 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 block">
                  Difficulty Category & Prescribed Volume
                </label>
                <span className="text-[11px] text-[#737373] dark:text-neutral-400 font-mono">
                  Currently targeted for: <strong className="text-[#171717] dark:text-white">{activeTier}</strong>
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCustomDifficulty("Beginner");
                    setCustomSets("3");
                    setCustomReps("10-12 reps");
                  }}
                  className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                    customDifficulty === "Beginner"
                      ? "bg-emerald-600 dark:bg-emerald-950 text-white dark:text-emerald-200 border-emerald-500 shadow-xs"
                      : "bg-white dark:bg-neutral-900 text-[#525252] dark:text-neutral-400 border-[#E5E5E5] dark:border-neutral-800 hover:text-[#171717] dark:hover:text-white"
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>Beginner (3×10-12)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomDifficulty("Intermediate");
                    setCustomSets("3");
                    setCustomReps("8-10 reps");
                  }}
                  className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                    customDifficulty === "Intermediate"
                      ? "bg-amber-600 dark:bg-amber-950 text-white dark:text-amber-200 border-amber-500 shadow-xs"
                      : "bg-white dark:bg-neutral-900 text-[#525252] dark:text-neutral-400 border-[#E5E5E5] dark:border-neutral-800 hover:text-[#171717] dark:hover:text-white"
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  <span>Intermediate (3-4×8-10)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomDifficulty("Advanced");
                    setCustomSets("4");
                    setCustomReps("6-8 heavy reps");
                  }}
                  className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                    customDifficulty === "Advanced"
                      ? "bg-rose-600 dark:bg-rose-950 text-white dark:text-rose-200 border-rose-500 shadow-xs"
                      : "bg-white dark:bg-neutral-900 text-[#525252] dark:text-neutral-400 border-[#E5E5E5] dark:border-neutral-800 hover:text-[#171717] dark:hover:text-white"
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-rose-400" />
                  <span>Advanced (4×6-8)</span>
                </button>
              </div>
            </div>

            {/* Target Audience Selector */}
            <div className="bg-[#F7F7F7] dark:bg-neutral-950 p-4 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
              <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 block">
                Target Audience & Program Alignment
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setTargetAudience("Unisex")}
                  className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                    targetAudience === "Unisex"
                      ? "bg-[#171717] dark:bg-neutral-800 text-white border-[#171717] dark:border-neutral-700 shadow-xs"
                      : "bg-white dark:bg-neutral-900 text-[#525252] dark:text-neutral-400 border-[#E5E5E5] dark:border-neutral-800 hover:text-[#171717] dark:hover:text-white"
                  }`}
                >
                  <Dumbbell className="w-3.5 h-3.5" />
                  <span>👥 Unisex / All</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTargetAudience("Men")}
                  className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                    targetAudience === "Men"
                      ? "bg-amber-600 text-white border-amber-500 shadow-xs"
                      : "bg-white dark:bg-neutral-900 text-[#525252] dark:text-neutral-400 border-[#E5E5E5] dark:border-neutral-800 hover:text-[#171717] dark:hover:text-white"
                  }`}
                >
                  <Dumbbell className="w-3.5 h-3.5" />
                  <span>⚡ Men / Heavy</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTargetAudience("Women");
                    if (!customCategory || customCategory === "Strength") {
                      setCustomCategory("Glute & Lower Body Shaping");
                      setCustomMuscleGroup("Glutes, Hamstrings");
                    }
                  }}
                  className={`min-h-[40px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                    targetAudience === "Women"
                      ? "bg-rose-600 text-white border-rose-500 shadow-xs"
                      : "bg-white dark:bg-neutral-900 text-[#525252] dark:text-neutral-400 border-[#E5E5E5] dark:border-neutral-800 hover:text-[#171717] dark:hover:text-white"
                  }`}
                >
                  <Heart className="w-3.5 h-3.5" />
                  <span>🌸 Women</span>
                </button>
              </div>
              <div className="pt-2 border-t border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 block">
                  Training Environment (Home vs Gym)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["Home", "Gym", "Both"] as const).map((envOption) => (
                    <button
                      key={envOption}
                      type="button"
                      onClick={() => setTargetEnvironment(envOption)}
                      className={`min-h-[38px] py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                        targetEnvironment === envOption
                          ? "bg-[#E10600] text-white border-[#E10600] shadow-xs"
                          : "bg-white dark:bg-neutral-900 text-[#525252] dark:text-neutral-400 border-[#E5E5E5] dark:border-neutral-800 hover:text-[#171717] dark:hover:text-white"
                      }`}
                    >
                      <span>{envOption === "Home" ? "🏠 Home" : envOption === "Gym" ? "🏋️ Gym" : "🌐 Both"}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 mb-1 block">Exercise Name *</label>
                <input
                  type="text"
                  required
                  placeholder={isWomenProgram || targetAudience === "Women" ? "e.g. Banded Hip Thrust with 2s Glute Pause" : "e.g. Incline Dumbbell Squeeze Press"}
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-neutral-950 border border-[#D4D4D4] dark:border-neutral-800 text-sm text-[#171717] dark:text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 mb-1 block">Category / Focus</label>
                <input
                  type="text"
                  placeholder={isWomenProgram || targetAudience === "Women" ? "e.g. Glute & Lower Body Shaping" : "e.g. Biceps, Triceps, Chest, Back"}
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-neutral-950 border border-[#D4D4D4] dark:border-neutral-800 text-sm text-[#171717] dark:text-white focus:outline-none focus:border-rose-500"
                />
                
                {/* Fast Category Presets */}
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {(isWomenProgram || targetAudience === "Women" ? [
                    { label: "Glute Sculpt", cat: "Glute & Lower Body Shaping", muscles: "Glutes, Hamstrings" },
                    { label: "Posture Back", cat: "Upper Body Posture & Sculpt", muscles: "Upper Back, Scapulars, Shoulders" },
                    { label: "Core & Waist", cat: "Core & Waist Compression", muscles: "Transverse Abdominis, Obliques" },
                    { label: "Full Body", cat: "Full Body Tone", muscles: "Full Body, Glutes, Core" },
                    { label: "Hip Mobility", cat: "Restorative Mobility", muscles: "Hips, Pelvic Floor, Spine" },
                    { label: "Zone 2 Steps", cat: "Cardio & Walking", muscles: "Cardiovascular, Legs" }
                  ] : [
                    { label: "Chest", cat: "Chest", muscles: "Chest" },
                    { label: "Back", cat: "Back", muscles: "Back, Lats" },
                    { label: "Biceps", cat: "Biceps", muscles: "Biceps" },
                    { label: "Triceps", cat: "Triceps", muscles: "Triceps" },
                    { label: "Legs", cat: "Legs", muscles: "Quads, Hamstrings" },
                    { label: "Shoulders", cat: "Shoulders", muscles: "Deltoids" },
                    { label: "Core", cat: "Core", muscles: "Abs, Core" }
                  ]).map(preset => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setCustomCategory(preset.cat);
                        setCustomMuscleGroup(preset.muscles);
                      }}
                      className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                        customCategory === preset.cat
                          ? isWomenProgram || targetAudience === "Women" ? "bg-rose-600 text-white border-rose-600" : "bg-red-600 text-white border-red-600"
                          : "bg-[#F7F7F7] dark:bg-neutral-900 text-[#525252] dark:text-neutral-400 border-[#E5E5E5] dark:border-neutral-800 hover:text-[#171717] dark:hover:text-white"
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 mb-1 block">Target Muscles (comma separated)</label>
                <input
                  type="text"
                  placeholder={isWomenProgram || targetAudience === "Women" ? "e.g. Gluteus Maximus, Glute Medius, Upper Hamstrings" : "e.g. Upper Chest, Triceps, Anterior Deltoids"}
                  value={customMuscleGroup}
                  onChange={(e) => setCustomMuscleGroup(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-neutral-950 border border-[#D4D4D4] dark:border-neutral-800 text-sm text-[#171717] dark:text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 mb-1 block">Equipment</label>
                <input
                  type="text"
                  placeholder={isWomenProgram || targetAudience === "Women" ? "e.g. Resistance Band, Dumbbells, Bench" : "e.g. Dumbbells, Adjustable Bench"}
                  value={customEquipment}
                  onChange={(e) => setCustomEquipment(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-neutral-950 border border-[#D4D4D4] dark:border-neutral-800 text-sm text-[#171717] dark:text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 mb-1 block">Sets</label>
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={customSets}
                  onChange={(e) => setCustomSets(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-neutral-950 border border-[#D4D4D4] dark:border-neutral-800 text-sm text-[#171717] dark:text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 mb-1 block">Reps / Scheme</label>
                <input
                  type="text"
                  placeholder="e.g. 12-15 reps (glute focus) or 45s continuous"
                  value={customReps}
                  onChange={(e) => setCustomReps(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-neutral-950 border border-[#D4D4D4] dark:border-neutral-800 text-sm text-[#171717] dark:text-white focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 mb-1 block">Rest Timer Override (sec, optional)</label>
                <input
                  type="number"
                  min={5}
                  max={600}
                  placeholder="Auto from category default (e.g. 45)"
                  value={customRestSeconds}
                  onChange={(e) => setCustomRestSeconds(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-neutral-950 border border-[#D4D4D4] dark:border-neutral-800 text-sm font-mono text-[#171717] dark:text-white focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-neutral-950 border border-[#E5E5E5] dark:border-neutral-800 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="add-modal-form-instructions"
                  className="text-[11px] font-black uppercase tracking-wider text-[#171717] dark:text-white flex items-center gap-1.5"
                >
                  <span className="w-1.5 h-3.5 rounded-full bg-red-600 inline-block shrink-0" />
                  {FORM_INSTRUCTIONS_LABEL}
                </label>
                <span
                  className={`text-[11px] font-mono font-bold tabular-nums shrink-0 ${
                    customFormInstructions.length >= FORM_INSTRUCTIONS_MAX_LENGTH
                      ? "text-red-500 dark:text-red-400"
                      : customFormInstructions.length >= 175
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-[#737373] dark:text-neutral-400"
                  }`}
                >
                  {formatFormInstructionsCounter(customFormInstructions)}
                </span>
              </div>
              <textarea
                id="add-modal-form-instructions"
                rows={3}
                maxLength={FORM_INSTRUCTIONS_MAX_LENGTH}
                placeholder={FORM_INSTRUCTIONS_PLACEHOLDER}
                value={customFormInstructions}
                onChange={(e) => setCustomFormInstructions(clampFormInstructionsInput(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-black border border-[#D4D4D4] dark:border-neutral-700 text-xs text-[#171717] dark:text-white placeholder:text-[#737373] dark:placeholder:text-neutral-500 focus:outline-none focus:border-red-500 resize-none leading-relaxed"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 mb-1 block">Instructions / Coaching Cue</label>
              <textarea
                rows={2}
                placeholder="Key coaching execution cues, tempo, breathing..."
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-neutral-950 border border-[#D4D4D4] dark:border-neutral-800 text-sm text-[#171717] dark:text-white focus:outline-none focus:border-red-500"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label className="text-xs font-bold text-[#525252] dark:text-neutral-300 block">GIF / Video Demo (Upload File or Paste URL)</label>
                <label className="min-h-[36px] text-[11px] font-bold text-white bg-red-600 hover:bg-red-500 px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition cursor-pointer">
                  {isUploadingCustomGif ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  <span>{isUploadingCustomGif ? "Uploading..." : "Upload GIF / MP4"}</span>
                  <input
                    type="file"
                    accept="image/gif,image/png,image/jpeg,image/webp,video/mp4,video/webm"
                    onChange={handleCustomGifFileUpload}
                    disabled={isUploadingCustomGif}
                    className="hidden"
                  />
                </label>
              </div>
              <input
                type="url"
                placeholder="https://... (or upload GIF/video above)"
                value={customGifUrl}
                onChange={(e) => setCustomGifUrl(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-neutral-950 border border-[#D4D4D4] dark:border-neutral-800 text-sm text-[#171717] dark:text-white focus:outline-none focus:border-red-500"
              />
              {customGifUploadError && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400 font-semibold">{customGifUploadError}</p>
              )}
              {customGifUrl && (
                <div className="h-24 w-36 rounded-xl overflow-hidden bg-[#111] border border-[#E5E5E5] dark:border-neutral-800">
                  <UnifiedExerciseMedia
                    exerciseName={customName || "Preview"}
                    mediaUrl={customGifUrl}
                    fitContainer={true}
                    priority={true}
                    className="w-full h-full object-contain"
                  />
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[#E5E5E5] dark:border-neutral-800 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-neutral-800 hover:bg-[#E5E5E5] dark:hover:bg-neutral-700 text-[#171717] dark:text-white border border-[#D4D4D4] dark:border-neutral-700 text-xs font-bold transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black transition flex items-center gap-2 cursor-pointer shadow-lg shadow-red-600/20"
              >
                <Plus className="w-4 h-4" />
                <span>Add Custom Workout to Routine</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
